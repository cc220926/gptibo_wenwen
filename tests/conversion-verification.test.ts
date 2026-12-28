import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../worker/storefront-entry.ts'
import { conversionReport } from '../worker/conversion-report.ts'
import { customerFixture } from './customer-fixture.ts'

test('order verification outages and invalid proofs have separate counts and preserve checkout errors', async t => {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const origin = 'https://shop.example.invalid'
  Object.assign(s.env, {
    ORDER_TESTING_ENABLED: 'false', TURNSTILE_ENABLED: 'true', TURNSTILE_HOSTNAMES: new URL(origin).hostname,
    TURNSTILE_SITE_KEY: 'fixture', TURNSTILE_SECRET_KEY: crypto.randomUUID(),
  })
  const cookie = (await s.request('/api/orders/client', {})).headers.get('set-cookie')!.split(';')[0]
  const visit = crypto.randomUUID()
  assert.equal((await s.request('/api/conversions', {
    visit, source: 'unknown', events: [{ id: crypto.randomUUID(), kind: 'visit' }],
  })).status, 204)
  let unavailable = true
  t.mock.method(globalThis, 'fetch', async () => unavailable
    ? new Response(null, { status: 503 }) : Response.json({ success: false }))
  async function submit(status: number) {
    const tasks: Promise<unknown>[] = []
    const response = await worker.fetch(new Request(origin + '/api/orders', {
      method: 'POST', headers: {
        Origin: origin, Cookie: cookie, 'Content-Type': 'application/json',
        'X-Conversion-Visit': visit, 'X-Conversion-Attempt': crypto.randomUUID(),
      },
      body: JSON.stringify({ plan: 'plus', key: crypto.randomUUID(), email: 'buyer@example.test', turnstileToken: 'fixture' }),
    }), s.env, { waitUntil: task => tasks.push(task) })
    assert.equal(response.status, status)
    assert.match((await response.json()).error, status === 503 ? /暂时?不可用/ : /验证未通过/)
    await Promise.all(tasks)
    const { verification, current } = await conversionReport(s.env, new URL(origin + '/api/admin/conversions?period=7'))
    assert.equal(current.orders, 0)
    return [verification.serverRejected, verification.serverUnavailable]
  }
  assert.deepEqual(await submit(503), [0, 1])
  unavailable = false
  assert.deepEqual(await submit(400), [1, 1])
  // ALTCHA configuration failures also occur before there is a proof to reject.
  s.env.ALTCHA_ENABLED = 'true'
  assert.deepEqual(await submit(503), [1, 2])
  Object.defineProperty(s.env, 'ALTCHA_HMAC_KEY', { get() { throw new Error('fixture unavailable') } })
  assert.deepEqual(await submit(503), [1, 3])
  assert.deepEqual(s.db.prepare('SELECT verification_status FROM conversion_outcomes ORDER BY verification_status')
    .all().map(row => row.verification_status), [400, 503, 503, 503])
  assert.equal(s.db.prepare('SELECT count(*) n FROM orders').get()!.n, 0)
})
