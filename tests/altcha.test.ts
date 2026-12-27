import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { solveChallenge, type Challenge } from 'altcha-lib'
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2'
import worker from '../worker/index.ts'
import { customerFixture } from './customer-fixture.ts'

const configPath = '/api/orders/verification'
const challengePath = configPath + '?challenge=altcha'
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64')
const order = () => ({ plan: 'plus', expectedPrice: 13900, key: crypto.randomUUID(), email: 'buyer@example.test' })

async function setup(t: TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const env = Object.assign(s.env, {
    ALTCHA_ENABLED: 'true',
    ALTCHA_HMAC_KEY: randomBytes(32).toString('hex'),
    ALTCHA_HOSTNAMES: 'another.example.invalid,shop.example.invalid',
  })
  const newBuyer = async () => (await s.request('/api/orders/client', {})).headers.get('Set-Cookie')!.split(';')[0]
  const buyer = await newBuyer()
  async function solve() {
    const response = await s.request(challengePath, undefined, buyer)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    const challenge: Challenge = await response.json()
    assert.equal(JSON.stringify(challenge).includes(env.ALTCHA_HMAC_KEY), false)
    const solution = await solveChallenge({ challenge, deriveKey })
    assert.ok(solution)
    return { challenge, solution }
  }
  return { ...s, env, buyer, newBuyer, solve }
}

test('ALTCHA takes precedence for checkout and never falls back on a configuration error', async t => {
  const { env, request, buyer } = await setup(t)
  Object.assign(env, {
    TURNSTILE_ENABLED: 'true', TURNSTILE_SITE_KEY: 'fixture-public-key',
    TURNSTILE_SECRET_KEY: 'fixture-private-key', TURNSTILE_HOSTNAMES: 'shop.example.invalid',
  })
  assert.deepEqual(await (await request(configPath)).json(), { enabled: true, provider: 'altcha', purpose: 'order_create' })
  assert.deepEqual(await (await request(configPath + '?purpose=auth')).json(), { enabled: false, purpose: 'auth' })
  assert.equal((await request(challengePath)).status, 401)
  const original = { ...env }
  for (const invalid of [
    { ALTCHA_ENABLED: 'typo' }, { ALTCHA_HMAC_KEY: '' }, { ALTCHA_HMAC_KEY: 'short' },
    { ALTCHA_HOSTNAMES: '' }, { ALTCHA_HOSTNAMES: 'other.example.invalid' },
  ]) {
    Object.assign(env, original, invalid)
    assert.equal((await request(configPath)).status, 503)
    assert.equal((await request(challengePath, undefined, buyer)).status, 503)
    assert.equal((await request('/api/orders', order(), buyer)).status, 503)
  }
  env.ALTCHA_ENABLED = 'false'
  assert.equal((await (await request(configPath)).json()).siteKey, env.TURNSTILE_SITE_KEY)
  assert.equal((await request(challengePath, undefined, buyer)).status, 409)
})

test('ALTCHA rejects missing, malformed and unrelated verification payloads before creating any orders', async t => {
  const { request, buyer, db } = await setup(t)
  for (const altcha of [undefined, null, {}, '', 'invalid!', encode(null), encode({ challenge: {}, solution: {} })]) {
    assert.equal((await request('/api/orders', { ...order(), altcha, turnstileToken: 'other-provider' }, buyer)).status, 400)
  }
  assert.equal((await request('/api/orders', { ...order(), plan: 'custom-test' }, buyer)).status, 400)
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get()!.n, 0)
})

test('ALTCHA rejects tampering, a different buyer or hostname, and expired solutions', async t => {
  const { solve, request, buyer, newBuyer, db, env } = await setup(t)
  const { challenge, solution } = await solve()
  const proof = encode({ challenge, solution })
  const submit = (altcha: string, cookie = buyer) => request('/api/orders', { ...order(), altcha }, cookie)
  assert.equal((await submit(proof, await newBuyer())).status, 400)
  const otherHost = 'https://another.example.invalid'
  const crossHost = await worker.fetch(new Request(otherHost + '/api/orders', {
    method: 'POST', headers: { Cookie: buyer, Origin: otherHost, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...order(), altcha: proof }),
  }), env)
  assert.equal(crossHost.status, 400)
  assert.equal((await submit(encode({ challenge: { ...challenge, signature: '0'.repeat(64) }, solution }))).status, 400)
  assert.equal((await submit(encode({ challenge, solution: { ...solution, derivedKey: '0'.repeat(64) } }))).status, 400)
  const expired = Date.now() + 301_000
  t.mock.method(Date, 'now', () => expired)
  assert.equal((await submit(proof)).status, 400)
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get()!.n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM altcha_redemptions').get()!.n, 0)
})

test('one ALTCHA challenge admits one concurrent order while allowing an idempotent retry', async t => {
  const { solve, request, buyer, db } = await setup(t)
  const { challenge, solution } = await solve()
  // Different JSON serializations must still consume the same signed challenge.
  const drafts = [order(), order()]
  const responses = await Promise.all([
    request('/api/orders', { ...drafts[0], altcha: encode({ challenge, solution }) }, buyer),
    request('/api/orders', { ...drafts[1], altcha: encode({ solution, challenge }) }, buyer),
  ])
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 400])
  const winner = responses.findIndex(r => r.status === 201)
  const retry = await request('/api/orders', drafts[winner], buyer)
  assert.equal(retry.status, 200)
  assert.equal((await retry.json()).order.id, (await responses[winner].json()).order.id)
  assert.equal((await request('/api/orders', { ...order(), altcha: encode({ challenge, solution }) }, buyer)).status, 400)
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get()!.n, 1)
})

test('partner checkout requires an ALTCHA proof and a successful database claim', async t => {
  const { agent, db, request, buyer, solve } = await setup(t)
  const partner = await agent('independent-shop')
  const slug = db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id)!.slug
  db.prepare('INSERT INTO partner_prices(partner_id,plan,price_cents,cost_cents) VALUES(?,?,?,?)').run(partner.id, 'plus', 15000, 10000)
  const draft = { ...order(), partner: slug, expectedPrice: 15000 }
  assert.equal((await request('/api/orders', draft, buyer)).status, 400)
  const data = { ...draft, altcha: encode(await solve()) }
  db.exec("CREATE TRIGGER fail_claim BEFORE INSERT ON altcha_redemptions BEGIN SELECT RAISE(ABORT, 'write failed'); END")
  assert.equal((await request('/api/orders', data, buyer)).status, 503)
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get()!.n, 0)
  db.exec('DROP TRIGGER fail_claim')
  assert.equal((await request('/api/orders', data, buyer)).status, 201)
  assert.equal(db.prepare('SELECT partner_id FROM orders').get()!.partner_id, partner.id)
})

test('the five-minute sweep discards only expired ALTCHA redemptions', async t => {
  const { db, env } = await setup(t)
  db.exec("INSERT INTO altcha_redemptions(nonce,expires_at) VALUES('old',unixepoch()-1),('recent',unixepoch()+300)")
  await worker.scheduled({ scheduledTime: 4 * 60_000 }, env)
  assert.equal(db.prepare('SELECT count(*) n FROM altcha_redemptions').get()!.n, 2)
  await worker.scheduled({ scheduledTime: 5 * 60_000 }, env)
  assert.deepEqual(db.prepare('SELECT nonce FROM altcha_redemptions').all().map(row => row.nonce), ['recent'])
})
