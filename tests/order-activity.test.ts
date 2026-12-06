import assert from 'node:assert/strict'
import test from 'node:test'
import { orderActivityMessage, orderActivityTime, selectOrderActivity } from '../src/lib/order-activity.ts'
import { ORDER_ACTIVITY_LIMIT, orderActivityBrand } from '../shared/order-activity.ts'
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

test('order activity returns only product labels, brand marks and rounded times for eligible orders in the selected shop', async t => {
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

  assert.deepEqual(await s.read(), { orders: [entry(1), entry(8, 'Codex 点数 500 点', 'codex')] })
  assert.deepEqual(await s.read(partner.id.slice(0, 6)), { orders: [entry(0), entry(12)] })
  assert.deepEqual(await s.read(other.id.slice(0, 6)), { orders: [] })
  assert.equal((await s.request(path + '?partner=missing')).status, 404)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(partner.id)
  assert.equal((await s.request(path + '?partner=' + partner.id.slice(0, 6))).status, 404)
})

test('order activity only includes orders from the last seven days', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  const day = 24 * 60 * minute
  s.seed('inside-window', s.now - 7 * day)
  s.seed('outside-window', s.now - 7 * day - 1)
  assert.deepEqual(await s.read(), { orders: [entry(7 * 24 * 60)] })
  s.db.prepare('DELETE FROM orders WHERE id=?').run('inside-window')
  assert.deepEqual(await s.read(), { orders: [] })
})

test('order activity reads custom product names from the catalog and skips hidden products and delisted plans', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  s.db.exec(`INSERT INTO service_products(id,name,category) VALUES ('custom-muse','Muse AI','account');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,updated_at,delivery_type) VALUES ('custom-muse-plan','custom-muse','基础版',13900,0,'manual');`)
  s.seed('custom-history', s.now - 5 * minute, { plan: 'custom-muse-plan', planName: '基础版' })
  s.seed('hidden-history', s.now - 7 * minute, { plan: 'gemini-pro-18m', planName: '18 个月会员' })
  s.seed('delisted-history', s.now - 9 * minute, { plan: 'codex-credits-250', planName: '250 点' })
  s.db.exec(`UPDATE platform_product_visibility SET hidden_product_ids='["gemini"]' WHERE id=1;
    UPDATE catalog_plans SET delisted=1 WHERE id='codex-credits-250';`)

  assert.deepEqual(await s.read(), { orders: [entry(5, 'Muse AI 基础版', 'other')] })
  s.db.exec("UPDATE service_products SET hidden=1 WHERE id='custom-muse'")
  assert.deepEqual(await s.read(), { orders: [] })
})

test('order activity is bounded, read only, and empty in test mode or with no orders', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  assert.deepEqual(await s.read(), { orders: [] })
  for (let i = 0; i < ORDER_ACTIVITY_LIMIT + 2; i++) s.seed(`paid-${i}`, s.now - i * minute)
  assert.deepEqual(await s.read(), { orders: Array.from({ length: ORDER_ACTIVITY_LIMIT }, (_, i) => entry(i)) })
  assert.equal((await s.request(path, {})).status, 405)
  s.env.ORDER_TESTING_ENABLED = 'true'
  assert.deepEqual(await s.read(), { orders: [] })
  s.env.ORDER_TESTING_ENABLED = 'false'
  t.mock.method(s.env.INTEREST_DB, 'prepare', () => { throw new Error('database unavailable') })
  assert.equal((await s.request(path)).status, 503)
})

test('storefront prioritizes recent orders and loops newest history first with real relative times', () => {
  const recent = selectOrderActivity({ orders: [entry(1), entry(8), entry(10)] }, 1)
  assert.deepEqual(recent, { ...entry(1), historical: false, nextIndex: 0 })
  assert.equal(orderActivityMessage(recent!, 'zh-CN'), '1 分钟前有人购买')
  assert.equal(orderActivityMessage(recent!, 'en'), 'Bought 1 minute ago')
  const justNow = selectOrderActivity({ orders: [entry(0), entry(8), entry(10)] }, 1)!
  assert.equal(orderActivityMessage(justNow, 'zh-CN'), '刚刚有人购买')
  assert.equal(orderActivityMessage(justNow, 'en'), 'Bought just now')
  const historicalData = { orders: [entry(2), entry(121, 'Codex 点数 500 点'), entry(2880, 'Muse AI 基础版')] }
  let index = recent!.nextIndex
  const displayed = Array.from({ length: 4 }, () => {
    const notice = selectOrderActivity(historicalData, index)!
    assert.equal(notice.historical, true)
    index = notice.nextIndex
    return [notice.product, orderActivityMessage(notice, 'zh-CN')]
  })
  assert.deepEqual(displayed, [
    ['ChatGPT Plus', '2 分钟前有人购买'],
    ['Codex 点数 500 点', '2 小时前有人购买'],
    ['Muse AI 基础版', '2 天前有人购买'],
    ['ChatGPT Plus', '2 分钟前有人购买'],
  ])
  assert.deepEqual([59, 60, 1439, 1440, 10080].map(m => orderActivityTime(m, 'zh-CN')),
    ['59 分钟前', '1 小时前', '23 小时前', '1 天前', '7 天前'])
  assert.deepEqual([1, 5, 60, 1440, 2880].map(m => orderActivityTime(m, 'en')),
    ['1 minute ago', '5 minutes ago', '1 hour ago', '1 day ago', '2 days ago'])
  assert.equal(selectOrderActivity({ orders: [entry(120)] }, 0)?.nextIndex, 0)
  for (const invalid of [null, {}, { orders: [] }, { orders: [entry(1), entry(0)] }, { orders: [entry(-1)] }, { orders: [entry(1, '')] }, { orders: [{ minutesAgo: 2 }] }]) {
    assert.equal(selectOrderActivity(invalid, 0), null)
  }
})

test('order activity marks Muse plans by fulfilment and validates brands on the storefront', async t => {
  assert.deepEqual([['chatgpt', false], ['codex-credits', false], ['codex-sms', false], ['gemini', false], ['custom-muse', true], ['custom-other', false], ['muse', false], ['other', false]]
    .map(([id, muse]) => orderActivityBrand(id as string, muse as boolean)), ['chatgpt', 'codex', 'codex', 'gemini', 'muse', 'other', 'other', 'other'])
  assert.equal(selectOrderActivity({ orders: [{ minutesAgo: 0, product: 'ChatGPT Plus' }] }, 0), null)
  assert.equal(selectOrderActivity({ orders: [entry(0, 'ChatGPT Plus', 'unknown')] }, 0), null)

  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  s.db.exec(`INSERT INTO service_products(id,name,category) VALUES ('custom-ai','Muse AI','account');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,updated_at,delivery_type) VALUES ('custom-ai-plan','custom-ai','基础版',13900,0,'manual');
    INSERT INTO muse_plans(plan,product_code,max_cost_cents) VALUES ('custom-ai-plan','muse-basic',10000);`)
  s.seed('muse-order', s.now - 3 * minute, { plan: 'custom-ai-plan', planName: '基础版' })
  assert.deepEqual(await s.read(), { orders: [entry(3, 'Muse AI 基础版', 'muse')] })
})
