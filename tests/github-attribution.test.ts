import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { customerFixture } from './customer-fixture.ts'
import worker from '../worker/storefront-entry.ts'
import { searchSource } from '../worker/search-traffic.ts'

const shop = 'https://shop.example.invalid'
const tagged = '?utm_source=github&utm_medium=referral&utm_campaign=codex_guide_zh&utm_content='
const id = () => crypto.randomUUID()

test('GitHub entry labels are bounded, no-referrer works and unrelated traffic keeps its own source', () => {
  const source = (query: string, host = '') => {
    const referer = host ? new URL('https://' + host).origin : ''
    return searchSource(new Request(shop + '/pricing' + query, { headers: { referer } }))
  }
  assert.equal(source(tagged + 'calculator'), 'github-calculator')
  assert.equal(source(tagged + 'readme', 'github.com'), 'github-readme')
  assert.equal(source('?utm_source=github'), 'github')
  assert.equal(source('', 'gist.github.com'), 'github')
  assert.equal(source('', 'cc220926.github.io'), 'github')
  assert.equal(source(tagged + 'private-value'), 'github')
  assert.equal(source(tagged + 'readme', 'www.google.com'), 'google')
  assert.equal(source(tagged + 'calculator', new URL(shop).hostname), undefined)
  assert.equal(source('?utm_source=github&utm_content=calculator'), 'github')
  for (const host of ['fakegithub.com', 'github.com.evil.test', 'else.github.io']) {
    assert.equal(source('', host), undefined)
  }
})

async function setup(t: import('node:test').TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const tasks: Promise<unknown>[] = []
  const metrics: object[] = []
  const env = Object.assign(s.env, {
    STOREFRONT_SEO_ORIGIN: shop, ORDER_TESTING_ENABLED: 'false',
    SEO_CATALOG_LIMITER: s.env.INTEREST_LIMITER,
    ASSETS: { fetch: async () => new Response(readFileSync('index.html', 'utf8')) },
    SEARCH_METRICS: { writeDataPoint: (point: object) => metrics.push(point) },
  })
  const fetch = async (path: string, init?: RequestInit) => {
    const response = await worker.fetch(new Request(shop + path, init), env, { waitUntil: p => tasks.push(p) })
    await Promise.all(tasks.splice(0))
    return response
  }
  const document = (path: string, extra: Record<string,string> = {}) =>
    fetch(path, { headers: { 'sec-fetch-dest': 'document', ...extra } })
  return { ...s, env, document, fetch, metrics }
}

test('GitHub visits honor opt-outs, skip monitoring and staff and do not recount a same-entry reload', async t => {
  const s = await setup(t)
  const url = '/pricing' + tagged + 'readme'
  const skip = [{ dnt: '1' }, { 'sec-gpc': '1' }, { 'user-agent': 'OwnerSeoReview' },
    { 'user-agent': 'Googlebot' }, { cookie: s.admin }, { 'sec-fetch-dest': 'iframe' }]
  for (const headers of skip) {
    const response = await s.document(url, headers as Record<string,string>)
    assert.equal(response.headers.get('set-cookie'), null)
  }
  assert.equal(s.metrics.length, 0)
  const response = await s.document(url, { referer: 'https://github.com/' })
  assert.match(response.headers.get('set-cookie')!, /^__Host-ymx_search=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1800; Secure$/)
  const other = await s.document('/pricing?utm_source=chatgpt')
  assert.match(other.headers.get('set-cookie')!, /SameSite=Strict/)
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await s.document(url, { cookie })).headers.get('set-cookie'), null)
  assert.equal(s.db.prepare('SELECT count(*) n FROM search_visits WHERE source LIKE \'github%\'').get()!.n, 1)
  const changed = await s.document('/price-history' + tagged + 'calculator', { cookie })
  assert.ok(changed.headers.get('set-cookie'))
  assert.notEqual(changed.headers.get('set-cookie')!.split(';')[0], cookie)
  s.db.exec('UPDATE search_visits SET started=1')
  assert.ok((await s.document(url, { cookie })).headers.has('set-cookie'))
})

test('GitHub calculator → history → product → order → paid → partial refund stays linked to both reports', async t => {
  const s = await setup(t)
  Object.assign(s.env, {
    RECHARGE_CHECKOUT_ENABLED: 'true', RECHARGE_PARTNER_ID: 'fixture-account', RECHARGE_KEY_ID: 'fixture-key',
    RECHARGE_CLIENT_SECRET: id(), RECHARGE_WEBHOOK_SECRET: id(), RECHARGE_NOTIFY_URL: shop + '/api/recharge/webhook',
    RECHARGE_PRODUCT_MAP: '{"plus":"fixture_plus"}',
  })
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'recharge.example.invalid')
    if (url.pathname === '/v1/products') return Response.json({ data: [{
      product_code: 'fixture_plus', supply_price: '110.00', currency: 'CNY', max_quantity: 1,
      available: true, delivery_modes: ['auto_recharge'],
    }] })
    if (url.pathname === '/v1/payment-methods') return Response.json({ data: [{ code: 'alipay' }] })
    throw new Error('Unexpected supplier request')
  })
  const page = await s.document('/price-history' + tagged + 'calculator&ignored=private-value')
  assert.equal(page.status, 200)
  let cookie = page.headers.get('set-cookie')!.split(';')[0]
  const product = await s.document('/product/chatgpt', { cookie })
  assert.equal(product.headers.has('set-cookie'), false)
  const visit = id(), attempt = id()
  const offer = { product: 'chatgpt', plan: 'plus', cents: 13900 }
  const events = [{ id: id(), kind: 'product', ...offer }, { id: id(), kind: 'buy', ...offer, attempt },
    ...['open', 'form', 'verify_skipped', 'submit'].map(kind => ({ id: id(), kind, attempt, round: 1 }))]
  assert.equal((await s.request('/api/visitors', { visitorId: id(), path: '/product/chatgpt' }, cookie)).status, 200)
  assert.equal((await s.request('/api/conversions', { visit, source: 'unknown', events }, cookie)).status, 204)
  const client = await s.request('/api/orders/client', {})
  cookie += '; ' + client.headers.get('set-cookie')!.split(';')[0]
  const orderRequest = {
    method: 'POST', headers: { Origin: shop, Cookie: cookie, 'Content-Type': 'application/json',
      'X-Conversion-Visit': visit, 'X-Conversion-Attempt': attempt },
    body: JSON.stringify({ plan: 'plus', expectedPrice: offer.cents, email: 'buyer@example.test', key: id() }),
  }
  const created = await s.fetch('/api/orders', orderRequest)
  assert.equal(created.status, 201)
  const order = (await created.json()).order
  assert.equal((await s.fetch('/api/orders', orderRequest)).status, 200)
  const search = async () => (await (await s.request('/api/admin/search-report?days=7', undefined, s.admin)).json()).rows
  const base = { source:'github-calculator', visits:1, products:1, orders:1 }
  assert.deepEqual(await search(), [{ ...base, paid:0, buyers:0, gross:0, refunds:0 }])
  s.db.prepare("UPDATE orders SET payment_status='paid',status='session' WHERE id=?").run(order.id)
  s.db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES(?,?,'payment','payment-confirmed','session',1,?)`).run(id(), order.id, Date.now())
  const paid = { ...base, paid:1, buyers:1, gross:13900, refunds:0 }
  assert.deepEqual(await search(), [paid])
  s.db.prepare('UPDATE orders SET refunded_cents=2500 WHERE id=?').run(order.id)
  assert.deepEqual(await search(), [{ ...paid, refunds:2500 }])
  const report = await (await s.request('/api/admin/conversions?period=7&source=github', undefined, s.admin)).json()
  assert.equal(report.current.paidOrders, 1)
  assert.equal(report.current.paid, 1)
  assert.doesNotMatch(JSON.stringify([s.metrics, report, await search()]), /private-value|buyer@example|utm_|ymx_search/)
})
