import assert from 'node:assert/strict'
import test from 'node:test'
import { orderActivityMessage, readLatestOrderActivity } from '../src/lib/order-activity.ts'
import { ORDER_ACTIVITY_WINDOW_MINUTES, orderActivityBrand } from '../shared/order-activity.ts'
import { customerFixture } from './customer-fixture.ts'

const path = '/api/order-activity'
const minute = 60_000
const entry = (minutesAgo: number, product = 'ChatGPT Plus', brand = 'chatgpt') => ({ minutesAgo, product, brand })

async function setup() {
  const fixture = await customerFixture()
  fixture.env.ORDER_TESTING_ENABLED = 'false'
  const now = Date.now()
  const insert = fixture.db.prepare(`INSERT INTO orders
    (id,owner_hash,idempotency_key,plan,plan_name,price_cents,mode,payment_status,status,created_at,updated_at,
    last_event_id,customer_email,partner_id,is_test,refunded_cents,refund_hold)
    VALUES (?,'private-owner',?,?,?,13900,?,?,?,?,?,'private-event','buyer@example.invalid',?,?,?,?)`)
  function seed(id: string, createdAt: number, options: { plan?: string; planName?: string; mode?: string; payment?: string; status?: string; partner?: string; test?: number; refunded?: number; hold?: number } = {}) {
    insert.run(id, id, options.plan ?? 'plus', options.planName ?? 'Plus', options.mode ?? 'live', options.payment ?? 'paid', options.status ?? 'success', createdAt, now,
      options.partner ?? null, options.test ?? 0, options.refunded ?? 0, options.hold ?? 0)
  }
  const read = async (partner?: string) => {
    const response = await fixture.request(path + (partner ? '?partner=' + partner : ''))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Set-Cookie'), null)
    return response.json()
  }
  return { ...fixture, now, seed, read }
}

test('order activity returns the newest eligible order only in the selected shop', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  const partner = await s.agent('partner shop')
  const other = await s.agent('other shop')
  s.db.prepare("INSERT OR IGNORE INTO partner_prices(partner_id,plan,price_cents,cost_cents) VALUES (?,'plus',13900,12000)").run(partner.id)
  t.mock.method(Date, 'now', () => s.now)
  s.seed('direct-recent', s.now - minute - 123, { status: 'session' })
  s.seed('direct-history', s.now - 8 * minute, { plan: 'codex-credits-500', planName: '500 点' })
  s.seed('partner-recent', s.now - minute / 2, { partner: partner.id })
  s.seed('partner-history', s.now - 12 * minute, { partner: partner.id })
  s.seed('demo', s.now, { mode: 'demo', payment: 'simulated' })
  s.seed('unpaid', s.now, { payment: 'unpaid' })
  s.seed('test', s.now, { test: 1 })
  s.seed('refund', s.now, { refunded: 13900 })
  s.seed('hold', s.now, { hold: 1 })
  s.seed('cancelled', s.now, { status: 'cancelled' })
  s.seed('future', s.now + minute)
  s.seed('upstream-refund', s.now)
  s.db.prepare(`INSERT INTO recharge_orders(order_id,account,product_code,collection_mode,create_body,updated_at,refunded_cents)
    VALUES ('upstream-refund','account','plus','platform_collect','{}',?,13900)`).run(s.now)

  assert.deepEqual(await s.read(), { orders: [entry(1)], expiresInSeconds: 3539 })
  assert.deepEqual(await s.read(partner.id.slice(0, 6)), { orders: [entry(0)], expiresInSeconds: 3570 })
  assert.deepEqual(await s.read(other.id.slice(0, 6)), { orders: [] })
  assert.equal((await s.request(path + '?partner=missing')).status, 404)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(partner.id)
  assert.equal((await s.request(path + '?partner=' + partner.id.slice(0, 6))).status, 404)
})

test('order activity disappears when the latest eligible order reaches one hour old', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  let clock = s.now
  t.mock.method(Date, 'now', () => clock)
  const window = ORDER_ACTIVITY_WINDOW_MINUTES * minute
  s.seed('inside-window', s.now - window + 1000)
  s.seed('outside-window', s.now - window - 1)
  assert.deepEqual(await s.read(), { orders: [entry(59)], expiresInSeconds: 1 })
  clock += 1000
  assert.deepEqual(await s.read(), { orders: [] })
})

test('order activity reads custom product names from the catalog and skips hidden products and delisted plans', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  s.db.exec(`INSERT INTO service_products(id,name,category) VALUES ('custom-muse','Muse AI','account');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,updated_at,delivery_type) VALUES ('custom-muse-plan','custom-muse','基础版',13900,0,'manual');`)
  s.seed('custom-history', s.now - 5 * minute, { plan: 'custom-muse-plan', planName: '基础版' })
  s.seed('hidden-history', s.now - 2 * minute, { plan: 'gemini-pro-18m', planName: '18 个月会员' })
  s.seed('delisted-history', s.now - 3 * minute, { plan: 'codex-credits-250', planName: '250 点' })
  s.db.exec(`UPDATE platform_product_visibility SET hidden_product_ids='["gemini"]' WHERE id=1;
    UPDATE catalog_plans SET delisted=1 WHERE id='codex-credits-250';`)

  assert.deepEqual(await s.read(), { orders: [entry(5, 'Muse AI 基础版', 'other')], expiresInSeconds: 3300 })
  s.db.exec("UPDATE service_products SET hidden=1 WHERE id='custom-muse'")
  assert.deepEqual(await s.read(), { orders: [] })
})

test('order activity is bounded, read only, and empty in test mode or with no orders', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  assert.deepEqual(await s.read(), { orders: [] })
  for (let i = 0; i < 10; i++) s.seed(`paid-${i}`, s.now - i * minute)
  assert.deepEqual(await s.read(), { orders: [entry(0)], expiresInSeconds: 3600 })
  assert.equal((await s.request(path, {})).status, 405)
  s.env.ORDER_TESTING_ENABLED = 'true'
  assert.deepEqual(await s.read(), { orders: [] })
  s.env.ORDER_TESTING_ENABLED = 'false'
  t.mock.method(s.env.INTEREST_DB, 'prepare', () => { throw new Error('database unavailable') })
  assert.equal((await s.request(path)).status, 503)
})

test('storefront reads only the newest entry even from an old API and rejects expired or malformed notices', () => {
  const first = entry(1)
  const legacyFeed = { orders: [first, entry(8, 'Codex 点数 500 点', 'codex')] }
  assert.deepEqual(readLatestOrderActivity(legacyFeed), { order: first, expiresInMs: 3_540_000 })
  assert.deepEqual(readLatestOrderActivity({ orders: [entry(59)], expiresInSeconds: 1 }), { order: entry(59), expiresInMs: 1000 })
  assert.equal(orderActivityMessage(first, 'zh-CN'), '1 分钟前有人下单')
  assert.equal(orderActivityMessage(first, 'en'), 'Ordered 1 minute ago')
  assert.equal(orderActivityMessage(entry(0), 'zh-CN'), '刚刚有人下单')
  assert.equal(orderActivityMessage(entry(59), 'en'), 'Ordered 59 minutes ago')
  for (const invalid of [
    null, {}, { orders: [] }, { orders: [entry(60)] }, { orders: [entry(-1)] }, { orders: [entry(1, '')] },
    { orders: [{ minutesAgo: 2 }] }, { orders: [entry(1)], expiresInSeconds: 0 },
    { orders: [entry(59)], expiresInSeconds: 61 },
  ]) assert.equal(readLatestOrderActivity(invalid), null)
})

test('order activity marks Muse plans by fulfilment and validates brands on the storefront', async t => {
  assert.deepEqual([['chatgpt', false], ['codex-credits', false], ['codex-sms', false], ['gemini', false], ['custom-muse', true], ['custom-other', false], ['muse', false], ['other', false]]
    .map(([id, muse]) => orderActivityBrand(id as string, muse as boolean)), ['chatgpt', 'codex', 'codex', 'gemini', 'muse', 'other', 'other', 'other'])
  assert.equal(readLatestOrderActivity({ orders: [{ minutesAgo: 0, product: 'ChatGPT Plus' }] }), null)
  assert.equal(readLatestOrderActivity({ orders: [entry(0, 'ChatGPT Plus', 'unknown')] }), null)

  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  s.db.exec(`INSERT INTO service_products(id,name,category) VALUES ('custom-ai','Muse AI','account');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,updated_at,delivery_type) VALUES ('custom-ai-plan','custom-ai','基础版',13900,0,'manual');
    INSERT INTO muse_plans(plan,product_code,max_cost_cents) VALUES ('custom-ai-plan','muse-basic',10000);`)
  s.seed('muse-order', s.now - 3 * minute, { plan: 'custom-ai-plan', planName: '基础版' })
  assert.deepEqual(await s.read(), { orders: [entry(3, 'Muse AI 基础版', 'muse')], expiresInSeconds: 3420 })
})
