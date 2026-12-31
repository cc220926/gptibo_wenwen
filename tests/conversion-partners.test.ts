import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { ConversionEvent, ConversionSource } from '../shared/conversion.ts'
import type { ConversionReport, ConversionSummary } from '../shared/conversion-report.ts'
import worker from '../worker/storefront-entry.ts'
import { customerFixture } from './customer-fixture.ts'

const origin = 'https://shop.example.invalid'
const id = () => crypto.randomUUID()
const platformPrice = 13900
const partnerPrice = 15900
type Fixture = Awaited<ReturnType<typeof customerFixture>>

async function setup(t: TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  s.env.ORDER_TESTING_ENABLED = 'false'
  const partner = await s.agent('转化统计测试分站')
  const { slug } = s.db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id) as { slug: string }
  s.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES(?,'plus',11000,?)").run(partner.id, partnerPrice)
  return { ...s, partner: { id: partner.id, slug } }
}

async function track(s: Fixture, visit: string, source: ConversionSource, events: ConversionEvent[], partner?: string) {
  const social = source === 'social' && partner ? { platform: 'wechat_channels', content: 'video_1' } : undefined
  const response = await s.request('/api/conversions', { visit, source, events, partner, social })
  assert.equal(response.status, 204, await response.text())
}

async function report(s: Fixture, filters: { shop?: string; source?: ConversionSource } = {}): Promise<ConversionReport> {
  const query = new URLSearchParams({ period: '7', ...filters })
  const response = await s.request('/api/admin/conversions?' + query, undefined, s.admin)
  assert.equal(response.status, 200)
  return response.json()
}

function enableFixtureCheckout(s: Fixture, t: TestContext) {
  Object.assign(s.env, {
    STOREFRONT_SEO_ORIGIN: origin,
    PARTNER_PRODUCT_IDS: 'chatgpt',
    RECHARGE_CHECKOUT_ENABLED: 'true',
    RECHARGE_PARTNER_ID: 'fixture-account',
    RECHARGE_KEY_ID: 'fixture-key',
    RECHARGE_CLIENT_SECRET: id(),
    RECHARGE_WEBHOOK_SECRET: id(),
    RECHARGE_NOTIFY_URL: origin + '/api/recharge/webhook',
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
    throw new Error('Unexpected supplier request in conversion test')
  })
}

function addPaymentEvent(s: Fixture, orderId: string, orderVersion: number, at: number) {
  s.db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES(?,?,'payment','payment-confirmed','session',?,?)`).run(id(), orderId, orderVersion, at)
}

const counts = (summary: ConversionSummary) => [summary.visits, summary.created, summary.paid, summary.orders, summary.paidOrders]
const prices = (data: ConversionReport) => data.products.filter(row => row.plan === 'plus' && row.cents !== null)
  .map(row => [row.cents, row.views, row.buy, row.orders, row.paidOrders]).sort((a, b) => a[0]! - b[0]!)

test('one browser visit stays separate across shops, and retries do not reattribute or double-count a paid order', async t => {
  const s = await setup(t)
  enableFixtureCheckout(s, t)
  const visit = id(), attempt = id(), viewId = id(), buyId = id()
  for (const [source, cents, partner] of [['bing', platformPrice, undefined], ['social', partnerPrice, s.partner.slug]] as const) {
    const offer = { product: 'chatgpt', plan: 'plus', cents }
    const events: ConversionEvent[] = [
      { id: viewId, kind: 'product', ...offer },
      { id: buyId, kind: 'buy', attempt, ...offer },
      { id: id(), kind: 'submit', attempt },
    ]
    await track(s, visit, source, events, partner)
    await track(s, visit, source === 'bing' ? 'social' : 'bing', events, partner)
  }

  const client = await s.request('/api/orders/client', {})
  assert.equal(client.status, 200)
  const cookie = client.headers.get('Set-Cookie')!.split(';')[0]
  const tasks: Promise<unknown>[] = []
  const context = { waitUntil: (task: Promise<unknown>) => { tasks.push(task) } }
  const params = { plan: 'plus', email: 'buyer@example.test' }
  const partnerOrder = { ...params, partner: s.partner.slug, expectedPrice: partnerPrice, key: id() }
  const platformOrder = { ...params, expectedPrice: platformPrice, key: id() }
  const create = (draft: typeof platformOrder, selectedAttempt = attempt) => worker.fetch(new Request(origin + '/api/orders', {
    method: 'POST', headers: {
      Origin: origin, Cookie: cookie, 'Content-Type': 'application/json',
      'X-Conversion-Visit': visit, 'X-Conversion-Attempt': selectedAttempt,
    }, body: JSON.stringify(draft),
  }), s.env, context)
  const shopOrder = await create(partnerOrder)
  assert.equal(shopOrder.status, 201, shopOrder.status !== 201 ? await shopOrder.clone().text() : '')
  const { order: partnerResult } = await shopOrder.json()
  const directOrder = await create(platformOrder)
  assert.equal(directOrder.status, 201, directOrder.status !== 201 ? await directOrder.clone().text() : '')
  const { order: platformResult } = await directOrder.json()

  const retryAttempt = id()
  const retry = await create(partnerOrder, retryAttempt)
  assert.equal(retry.status, 200)
  assert.equal((await retry.json()).order.id, partnerResult.id)
  await Promise.all(tasks)
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM conversion_outcomes WHERE order_id IS NOT NULL').get()!.n, 2)
  assert.equal(s.db.prepare('SELECT attempt FROM conversion_outcomes WHERE order_id=?').get(partnerResult.id)!.attempt, attempt)
  assert.deepEqual(counts((await report(s)).current), [2, 2, 0, 2, 0])

  const paidAt = Date.now()
  const markPaid = s.db.prepare("UPDATE orders SET payment_status='paid',status='session',updated_at=? WHERE id=?")
  markPaid.run(paidAt, platformResult.id)
  addPaymentEvent(s, platformResult.id, 1, paidAt)
  addPaymentEvent(s, platformResult.id, 2, paidAt)
  assert.deepEqual(counts((await report(s, { shop: s.partner.id })).current), [1, 1, 0, 1, 0])
  assert.deepEqual(counts((await report(s, { source: 'bing' })).current), [1, 1, 1, 1, 1])
  markPaid.run(paidAt, partnerResult.id)
  addPaymentEvent(s, partnerResult.id, 1, paidAt)
  addPaymentEvent(s, partnerResult.id, 2, paidAt)

  const all = await report(s)
  assert.deepEqual(all.socialPosts.map(p => [p.platform,p.content,p.visits,p.orders,p.paidOrders,p.grossCents]),
    [['wechat_channels','video_1',1,1,1,partnerPrice]])
  assert.deepEqual((await report(s, { shop: 'platform' })).socialPosts, [])
  assert.deepEqual((await report(s, { shop: s.partner.id, source: 'social' })).socialPosts, all.socialPosts)
  assert.deepEqual(counts(all.current), [2, 2, 2, 2, 2])
  assert.deepEqual(prices(all), [[platformPrice, 1, 1, 1, 1], [partnerPrice, 1, 1, 1, 1]])
  assert.deepEqual(prices(await report(s, { shop: 'platform' })), [[platformPrice, 1, 1, 1, 1]])
  assert.deepEqual(prices(await report(s, { shop: 'partners' })), [[partnerPrice, 1, 1, 1, 1]])
  assert.deepEqual(prices(await report(s, { shop: s.partner.id, source: 'social' })), [[partnerPrice, 1, 1, 1, 1]])
  assert.deepEqual(counts((await report(s, { shop: s.partner.id, source: 'bing' })).current), [0, 0, 0, 0, 0])
  assert.deepEqual(Object.fromEntries(all.sources.map(row => [row.key, [row.paid, row.paidOrders]])), { bing: [1, 1], social: [1, 1] })
})

test('a partner payment requires an attributed live non-test order and a confirmed receipt', async t => {
  const s = await setup(t), visit = id(), now = Date.now()
  await track(s, visit, 'bing', [{ id: id(), kind: 'visit' }], s.partner.slug)
  const addOrder = s.db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,
    mode,payment_status,status,created_at,updated_at,last_event_id,is_test,partner_id)
    VALUES(?,'fixture-owner',?,'plus','Plus',?,?,?,'pending',?,?,?,?,?)`)
  const addOutcome = s.db.prepare('INSERT INTO conversion_outcomes(id,shop,visit,attempt,observed,order_id) VALUES(?,?,?,?,?,?)')
  for (const order of [
    { price: partnerPrice, mode: 'live', payment: 'paid', confirmed: true, test: 0, partner: s.partner.id },
    { price: 15901, mode: 'live', payment: 'paid', confirmed: false, test: 0, partner: s.partner.id },
    { price: 15902, mode: 'live', payment: 'unpaid', confirmed: true, test: 0, partner: s.partner.id },
    { price: 15903, mode: 'live', payment: 'paid', confirmed: true, test: 1, partner: s.partner.id },
    { price: 15904, mode: 'demo', payment: 'simulated', confirmed: true, test: 0, partner: s.partner.id },
    { price: platformPrice, mode: 'live', payment: 'paid', confirmed: true, test: 0, partner: null },
  ]) {
    const orderId = id()
    addOrder.run(orderId, id(), order.price, order.mode, order.payment, now, now, id(), order.test, order.partner)
    if (order.confirmed) addPaymentEvent(s, orderId, 1, now)
    // Include stored outcomes that predate the report's live and shop guards.
    addOutcome.run(id(), s.partner.id, visit, id(), now, orderId)
  }
  const data = await report(s, { shop: s.partner.id })
  assert.deepEqual(counts(data.current), [1, 1, 1, 3, 1])
  assert.deepEqual(counts((await report(s, { shop: 'platform' })).current), [0, 0, 0, 0, 0])
  const plan = data.products.find(row => row.plan === 'plus' && row.cents === null)
  assert.deepEqual([plan?.orders, plan?.paidOrders], [3, 1])
  assert.equal(data.products.some(row => row.cents !== null), false)
})
