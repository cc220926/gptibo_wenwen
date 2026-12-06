import assert from 'node:assert/strict'
import test from 'node:test'
import { orderActivityMessage, selectOrderActivity } from '../src/lib/order-activity.ts'
import { ORDER_ACTIVITY_LIMIT } from '../shared/order-activity.ts'
import { customerFixture } from './customer-fixture.ts'

const path = '/api/order-activity'
const minute = 60_000

async function setup() {
  const fixture = await customerFixture()
  fixture.env.ORDER_TESTING_ENABLED = 'false'
  const now = Date.now()
  const insert = fixture.db.prepare(`INSERT INTO orders
    (id,owner_hash,idempotency_key,plan,plan_name,price_cents,mode,payment_status,status,created_at,updated_at,
    last_event_id,customer_email,partner_id,is_test,refunded_cents,refund_hold)
    VALUES (?,'private-owner',?,'plus','Plus',13900,?,?,?,?,?,'private-event','buyer@example.invalid',?,?,?,?)`)
  function seed(id: string, createdAt: number, options: { mode?: string; payment?: string; status?: string; partner?: string; test?: number; refunded?: number; hold?: number } = {}) {
    insert.run(id, id, options.mode ?? 'live', options.payment ?? 'paid', options.status ?? 'success', createdAt, now,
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

test('order activity returns only rounded times for eligible orders in the selected shop', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  const partner = await s.agent('partner shop')
  const other = await s.agent('other shop')
  t.mock.method(Date, 'now', () => s.now)
  s.seed('direct-recent', s.now - minute - 123, { status: 'session' })
  s.seed('direct-history', s.now - 8 * minute)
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

  assert.deepEqual(await s.read(), { minutesAgo: [1, 8] })
  assert.deepEqual(await s.read(partner.id.slice(0, 6)), { minutesAgo: [0, 12] })
  assert.deepEqual(await s.read(other.id.slice(0, 6)), { minutesAgo: [] })
  assert.equal((await s.request(path + '?partner=missing')).status, 404)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(partner.id)
  assert.equal((await s.request(path + '?partner=' + partner.id.slice(0, 6))).status, 404)
})

test('order activity is bounded, read only, and empty in test mode or with no orders', async t => {
  const s = await setup()
  t.after(() => s.db.close())
  t.mock.method(Date, 'now', () => s.now)
  assert.deepEqual(await s.read(), { minutesAgo: [] })
  for (let i = 0; i < ORDER_ACTIVITY_LIMIT + 2; i++) s.seed(`paid-${i}`, s.now - i * minute)
  assert.deepEqual(await s.read(), { minutesAgo: Array.from({ length: ORDER_ACTIVITY_LIMIT }, (_, i) => i) })
  assert.equal((await s.request(path, {})).status, 405)
  s.env.ORDER_TESTING_ENABLED = 'true'
  assert.deepEqual(await s.read(), { minutesAgo: [] })
  s.env.ORDER_TESTING_ENABLED = 'false'
  t.mock.method(s.env.INTEREST_DB, 'prepare', () => { throw new Error('database unavailable') })
  assert.equal((await s.request(path)).status, 503)
})

test('storefront prioritizes recent orders and loops newest history first with fixed copy', () => {
  const recent = selectOrderActivity({ minutesAgo: [1, 8, 10] }, 1)
  assert.deepEqual(recent, { minutesAgo: 1, historical: false, nextIndex: 0 })
  assert.equal(orderActivityMessage(recent!, 'zh-CN'), '一分钟前有人下单')
  const justNow = selectOrderActivity({ minutesAgo: [0, 8, 10] }, 1)!
  assert.equal(orderActivityMessage(justNow, 'zh-CN'), '刚刚有人下单')
  assert.equal(orderActivityMessage(justNow, 'en'), 'Someone just placed an order')
  const historicalData = { minutesAgo: [2, 121, 2880] }
  let index = recent!.nextIndex
  const displayed = Array.from({ length: 4 }, () => {
    const notice = selectOrderActivity(historicalData, index)!
    assert.equal(notice.historical, true)
    assert.equal(orderActivityMessage(notice, 'zh-CN'), '一分钟前有人下单')
    assert.equal(orderActivityMessage(notice, 'en'), 'Someone placed an order one minute ago')
    index = notice.nextIndex
    return notice.minutesAgo
  })
  assert.deepEqual(displayed, [2, 121, 2880, 2])
  assert.equal(selectOrderActivity({ minutesAgo: [120] }, 0)?.nextIndex, 0)
  for (const invalid of [null, {}, { minutesAgo: [] }, { minutesAgo: [1, 0] }, { minutesAgo: [-1] }, { minutesAgo: ['1'] }]) {
    assert.equal(selectOrderActivity(invalid, 0), null)
  }
})
