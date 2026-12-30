import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.ts'
import { getOrder } from '../worker/order-state.ts'
import { queryPlatformOrder, reconcileRecharge } from '../worker/recharge/service.ts'
import { mac, setup, webhookSecret, type Context } from './recharge-fixture.ts'

type Shop = ReturnType<typeof setup>
const orderPath = '/v1/orders/ord_test'
const eventCount = (s: Shop, action: string) => s.db.prepare('SELECT COUNT(*) AS n FROM order_events WHERE action=?').get(action)!.n
const count = (s: Shop, path: string) => s.calls.filter(c => c.path === path).length
function notify(s: Shop, status: string, id: string, delivery: number, merchant?: string) {
  const stamp = String(Math.floor(Date.now() / 1000)), event = 'order.' + status
  const data = { event, order_id: 'ord_test', payment_status: status, merchant_order_no: merchant }
  const raw = JSON.stringify({ event_id: id, event, data })
  return worker.fetch(new Request('https://shop.example.invalid/api/recharge/webhook', {
    method: 'POST', body: raw, headers: {
      'Content-Type': 'application/json', 'X-Quefa-Event': event, 'X-Quefa-Event-Id': id,
      'X-Quefa-Delivery': 'dlv_' + id + '_' + delivery, 'X-Quefa-Timestamp': stamp,
      'X-Quefa-Signature': 't=' + stamp + ',v1=' + mac(stamp + '.' + raw, webhookSecret),
    },
  }), s.env)
}

function checkout(t: Context) {
  const s = setup(t)
  s.faceToFace()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const advance = (ms: number) => { now += ms }
  const create = async () => {
    const buyer = await s.buyer(), { id } = await s.create(buyer)
    return { id, buyer, query: () => s.query(id, buyer), read: () => getOrder(s.env, id) }
  }
  return { s, advance, create }
}

for (const partner of [false, true])
for (const concurrency of [2, 12])
for (const conflict of ['same', 'email', 'owner']) {
  test(`checkout collision partner=${partner} x${concurrency} ${conflict}`, async t => {
    const s = setup(t), buyer = await s.buyer(), other = await s.buyer()
    if (partner) s.partner()
    const data = { key: crypto.randomUUID(), plan: 'plus', expectedPrice: partner ? 15900 : 13900, partner: partner ? 'partner-test' : undefined }
    const attempts = Array.from({ length: concurrency }, (_, i) => ({
      email: conflict === 'email' && i % 2 ? 'other@example.test' : 'buyer@example.test',
      cookie: conflict === 'owner' && i % 2 ? other : buyer,
    }))
    const post = ({ email, cookie }: typeof attempts[number]) => s.call('/api/orders', { ...data, email }, cookie)
    const replies = await Promise.all(attempts.map(post))
    assert.equal(replies.filter(r => r.status === 409).length, conflict === 'email' ? concurrency / 2 : 0)
    const ids = new Map<string, string>()
    for (const [i, reply] of replies.entries()) {
      const { cookie, email } = attempts[i]
      if (reply.status === 409 && conflict === 'email') continue
      assert.ok([200, 201].includes(reply.status), await reply.clone().text())
      const { id } = (await reply.json()).order
      assert.equal((await getOrder(s.env, id)).customer_email, email)
      assert.equal(ids.get(cookie) ?? id, id)
      ids.set(cookie, id)
      assert.equal((await (await post(attempts[i])).json()).order.id, id)
    }
    const total = conflict === 'owner' ? 2 : 1
    assert.equal(new Set(ids.values()).size, total)
    assert.equal(eventCount(s, 'create'), total)
    assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM recharge_orders').get()!.n, total)
    assert.equal(count(s, '/v1/orders'), 0)
  })
}

for (const failure of ['price', 'disabled', 'snapshot', 'event', 'timeout']) {
  test('checkout rollback and same-key recovery on ' + failure, async t => {
    const s = setup(t), buyer = await s.buyer()
    const data = { key: crypto.randomUUID(), email: 'buyer@example.test', plan: 'plus', expectedPrice: 13900 }
    s.override(path => {
      if (path !== '/v1/products') return
      if (failure === 'timeout') throw new Error('lost')
      if (failure === 'price' || failure === 'disabled') {
        const value = failure === 'price' ? 'price_cents=14500' : 'enabled=0'
        s.db.exec("UPDATE catalog_plans SET " + value + ",version=version+1 WHERE id='plus'")
      }
    })
    if (failure === 'snapshot' || failure === 'event') {
      const table = failure === 'snapshot' ? 'recharge_orders' : 'order_events'
      s.db.exec("CREATE TRIGGER fail_once BEFORE INSERT ON " + table + " BEGIN SELECT RAISE(ABORT,'rollback'); END")
    }
    const res = await s.call('/api/orders', data, buyer)
    if (failure === 'price' || failure === 'disabled') assert.equal(res.status, 409)
    else assert.ok(res.status >= 400)
    for (const table of ['orders', 'recharge_orders', 'order_events']) {
      assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()!.n, 0)
    }
    s.override(undefined)
    s.db.exec("DROP TRIGGER IF EXISTS fail_once; UPDATE catalog_plans SET price_cents=13900,enabled=1,version=version+1 WHERE id='plus'")
    assert.equal((await s.call('/api/orders', data, buyer)).status, 201)
    assert.equal(eventCount(s, 'create'), 1)
  })
}

const payments = ['paid', 'expired', 'closed']
for (const first of payments)
for (const second of payments.filter(v => v !== first))
for (const duplicate of [false, true])
for (const expired of [false, true])
for (const disruption of ['none', 'timeout', 'rate-limit', 'bad-body']) {
  const sequence = [first, second, payments.find(v => v !== first && v !== second)!]
  test(`payment ${sequence.join('/')} duplicate=${duplicate} expired=${expired} ${disruption}`, async t => {
    const { s, advance, create } = checkout(t)
    const { id, buyer, query, read } = await create()
    await query()
    assert.ok(s.db.prepare('SELECT payment_qr FROM recharge_orders').get()!.payment_qr)
    if (expired) advance(901000)
    let confirmed = false
    for (const status of sequence) {
      s.setPayment(status)
      const before = (await read()).payment_status
      const results = await Promise.all((duplicate ? [1, 2] : [1]).map(n => notify(s, status, 'evt_' + status, n)))
      assert.ok(results.every(r => r.status === 200))
      assert.equal((await read()).payment_status, before)
      if (disruption !== 'none') {
        s.override(path => {
          if (path !== orderPath) return
          if (disruption === 'timeout') throw new Error('response lost')
          if (disruption === 'bad-body') return new Response('{')
          return Response.json({ error: { retryable: true } }, { status: 429, headers: { 'Retry-After': '5' } })
        })
        const n = count(s, orderPath)
        await reconcileRecharge(s.env, true)
        assert.equal(count(s, orderPath), n + 1)
        assert.equal((await read()).payment_status, before)
        if (disruption === 'rate-limit') {
          await reconcileRecharge(s.env, true)
          assert.equal(count(s, orderPath), n + 1)
        }
        advance(6000)
        s.override(undefined)
      }
      await reconcileRecharge(s.env, true)
      confirmed ||= status === 'paid'
      assert.equal((await read()).payment_status, confirmed ? 'paid' : 'unpaid')
      assert.equal((await read()).status, confirmed ? 'session' : 'cancelled')
      assert.equal(s.db.prepare('SELECT payment_qr FROM recharge_orders').get()!.payment_qr, null)
      assert.equal(eventCount(s, 'payment-confirmed'), Number(confirmed))
      assert.equal(count(s, '/v1/redemptions'), 0)
    }
    assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM recharge_webhooks').get()!.n, 3)
    s.setPayment('paid')
    assert.equal((await s.submit(id, buyer)).status, 200)
    s.setTask('succeeded')
    await query()
    assert.equal((await read()).status, 'success')
    assert.equal(count(s, '/v1/orders'), 1)
    assert.equal(count(s, '/payments/ord_test/start'), 1)
    assert.equal(count(s, '/v1/redemptions'), 1)
  })
}

// A signed notification is a reason to read, never a payment confirmation.
// The creation response can still be pending when the supplier has already sent it.
for (const timing of ['before', 'during', 'lost-response', 'after'])
for (const merchant of [true, false])
for (const stop of [true, false]) {
  test(`payment notice ${timing} merchant=${merchant} stop=${stop}`, async t => {
    const { s, create, advance } = checkout(t)
    const { id, query, read } = await create()
    const send = (n: number) => notify(s, 'paid', 'evt_early', n, merchant ? id : undefined)
    const deliver = async () => {
      const replies = await Promise.all([send(1), send(2)])
      assert.deepEqual(replies.map(r => r.status), [200, 200])
    }
    if (timing === 'before') {
      await deliver()
      await reconcileRecharge(s.env, true)
      assert.equal(count(s, '/v1/orders'), 0)
    }
    const remote = () => ({ ...s.remoteOrder(), merchant_order_no: id })
    s.override(async path => {
      if (path === '/v1/orders') {
        if (timing === 'during') await deliver()
        if (timing === 'lost-response' && count(s, path) === 1) throw new Error('timeout')
        return Response.json({ data: remote(), meta: { poll_stop: stop, poll_after: 5 } })
      }
      if (path === orderPath) return Response.json({ data: remote(), meta: { poll_stop: true, poll_after: 5 } })
    })
    await query()
    if (timing === 'lost-response') {
      await deliver()
      advance(11000)
      await query()
    }
    if (timing === 'after') await deliver()
    assert.equal((await read()).payment_status, 'unpaid')
    s.setPayment('paid')
    await reconcileRecharge(s.env, true)
    assert.equal(count(s, orderPath), 0)
    advance(6000)
    await reconcileRecharge(s.env, true)
    await reconcileRecharge(s.env)
    assert.equal((await read()).payment_status, 'paid')
    assert.equal(eventCount(s, 'payment-confirmed'), 1)
    assert.equal((await send(3)).status, 200)
    advance(6000)
    await reconcileRecharge(s.env)
    assert.equal(count(s, orderPath), 1)
    const creates = s.calls.filter(c => c.path === '/v1/orders')
    assert.equal(creates.length, timing === 'lost-response' ? 2 : 1)
    assert.equal(new Set(creates.map(c => c.key + ':' + c.body)).size, 1)
    assert.equal(count(s, '/payments/ord_test/start'), 1)
  })
}

for (const start of ['create', 'refresh'])
for (const response of ['pending', 'timeout', 'closed']) {
  test(`payment contention during ${start} returning ${response}`, { timeout: 5000 }, async t => {
    const { s, advance, create } = checkout(t)
    const { id, buyer, query, read } = await create()
    if (start === 'refresh') await query()
    advance(4000)
    const onWire = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    const target = start === 'create' ? '/v1/orders' : orderPath
    s.override(async path => {
      if (path !== target) return
      onWire.resolve()
      await finish.promise
      if (response === 'timeout') throw new Error('timeout')
      return Response.json({ data: { ...s.remoteOrder(), merchant_order_no: id, payment_status: response } })
    })
    const delayed = query()
    await onWire.promise
    try {
      await Promise.all([
        query(), s.call('/api/orders/' + id + '/fulfillment', { action: 'poll' }, buyer),
        s.call('/api/orders', undefined, buyer), s.call('/api/orders/' + id, undefined, buyer),
        s.submit(id, buyer), reconcileRecharge(s.env), queryPlatformOrder(s.env, await read()).catch(e => assert.equal(e.status, 409)),
      ])
      assert.equal(count(s, target), 1)
      assert.equal(count(s, '/v1/redemptions'), 0)
      assert.equal((await notify(s, 'paid', 'evt_mid', 1, id)).status, 200)
    } finally { finish.resolve() }
    await delayed
    s.setPayment('paid')
    s.override(path => path === orderPath ? Response.json({ data: { ...s.remoteOrder(), merchant_order_no: id } }) : undefined)
    advance(15000)
    await reconcileRecharge(s.env)
    await reconcileRecharge(s.env, true)
    assert.equal((await read()).status, 'session')
    assert.equal(eventCount(s, 'payment-confirmed'), 1)
    assert.equal(new Set(s.calls.filter(c => c.path === '/v1/orders').map(c => c.key)).size, 1)
    assert.ok(count(s, '/payments/ord_test/start') <= 1)
  })
}

for (const late of ['release', 'stale-success', 'stale-stop', 'stale-refund']) {
  test('replaced payment lease ignores ' + late, { timeout: 5000 }, async t => {
    const { s, advance, create } = checkout(t)
    const { id, buyer, query, read } = await create()
    await query()
    s.setPayment('paid')
    await query()
    assert.equal((await s.submit(id, buyer)).status, 200)
    s.setTask('failed', true)
    await query()
    const onWire = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    s.override(async path => {
      if (path !== orderPath) return
      onWire.resolve()
      await finish.promise
      const old = { ...s.remoteOrder(), retry_allowed: true, fulfillment_next_action: 'resubmit' }
      if (late === 'stale-success') Object.assign(old, { fulfillment_status: 'succeeded' })
      if (late === 'stale-refund') Object.assign(old, { payment_status: 'refunded', refunded_amount: '139.00', merchant_margin: '-110.00' })
      return Response.json({ data: old, meta: { poll_stop: late === 'stale-stop', poll_after: 5 } })
    })
    const slow = query()
    await onWire.promise
    try {
      advance(46000)
      s.override(path => path === orderPath ? Response.json({
        data: { ...s.remoteOrder(), retry_allowed: false, fulfillment_next_action: 'none' },
        meta: { poll_stop: late !== 'stale-stop', poll_after: 5 },
      }) : undefined)
      assert.equal((await query()).status, 200)
    } finally { finish.resolve() }
    await slow
    assert.equal((await read()).status, 'failed')
    const row = s.db.prepare('SELECT order_retry_blocked, financial_hold, refunded_cents FROM recharge_orders').get()!
    assert.deepEqual({ ...row }, { order_retry_blocked: 1, financial_hold: 0, refunded_cents: 0 })
    assert.equal(s.db.prepare("SELECT poll_stop FROM recharge_api_reads WHERE resource='/orders/ord_test'").get()!.poll_stop, Number(late !== 'stale-stop'))
    assert.equal(count(s, '/v1/redemptions'), 1)
  })
}

// Delivery ID, event ID and business transition have different lifetimes. A
// fresh event can wake the reader, but it cannot repeat a local transition.
for (const status of payments)
for (const replay of ['delivery', 'new-event', 'conflict', 'manual'])
for (const expireFirst of [false, true]) {
  test(`settled payment ${status} ${replay} expireFirst=${expireFirst}`, async t => {
    const { s, create, advance } = checkout(t)
    const { query, read } = await create()
    await query()
    if (expireFirst) {
      advance(901000)
      await query()
      assert.equal((await read()).status, 'cancelled')
    }
    s.setPayment(status)
    assert.equal((await notify(s, status, 'settled', 1)).status, 200)
    await reconcileRecharge(s.env, true)
    const stable = await read()
    assert.equal(stable.status, status === 'paid' ? 'session' : 'cancelled')
    const reads = count(s, orderPath)
    const transitions = eventCount(s, 'payment-closed')
    advance(6000)
    if (replay === 'manual') await query()
    else {
      const result = await notify(s, replay === 'conflict' ? (status === 'paid' ? 'expired' : 'paid') : status,
        replay === 'new-event' ? 'new_evt' : 'settled', 2)
      assert.equal(result.status, replay === 'conflict' ? 400 : 200)
      await reconcileRecharge(s.env, true)
    }
    assert.equal(count(s, orderPath), reads + Number(replay === 'manual' || replay === 'new-event'))
    assert.equal((await read()).version, stable.version)
    assert.equal(eventCount(s, 'payment-closed'), transitions)
    assert.equal(eventCount(s, 'payment-confirmed'), Number(status === 'paid'))
    assert.equal(s.db.prepare('SELECT payment_qr FROM recharge_orders').get()!.payment_qr, null)
    assert.equal(count(s, '/payments/ord_test/start'), 1)
    if (status !== 'paid') {
      s.setPayment('paid')
      await notify(s, 'paid', 'later_paid', 3)
      await reconcileRecharge(s.env, true)
      assert.equal((await read()).status, 'session')
      assert.equal(eventCount(s, 'payment-confirmed'), 1)
    }
  })
}

for (const signed of [true, false])
for (const late of ['invalid', 'timeout', 'stale'])
for (const paid of [true, false]) {
  test(`cashier late=${late} signed=${signed} paid=${paid}`, { timeout: 5000 }, async t => {
    const { s, advance, create } = checkout(t)
    if (signed) s.env.RECHARGE_PAYMENT_CODE_ENABLED = 'true'
    const { id, query, read } = await create()
    const onWire = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    const target = signed ? orderPath + '/payment-code' : '/payments/ord_test/status'
    const value = 'https://qr.alipay.com/bax01234567890'
    const code = (amount: string, qr: string | null) => signed
      ? Response.json({ data: { order_id: 'ord_test', merchant_order_no: id, currency: 'CNY', amount, expires_at: s.remoteOrder().expires_at,
        payment_status: 'pending', payment_code_type: 'alipay_precreate', payment_code: qr } })
      : Response.json({ status: 'pending', delivery_mode: 'auto_recharge', amount, expires_at: s.remoteOrder().expires_at,
        expired: false, can_start: true, qr_code: qr })
    s.override(async p => {
      if (p !== target) return
      onWire.resolve()
      await finish.promise
      if (late === 'timeout') throw new Error('late failure')
      return code(late === 'invalid' ? '50.00' : '139.00', signed ? value + '1' : null)
    })
    const first = query()
    await onWire.promise
    try {
      advance(46000)
      if (paid) s.setPayment('paid')
      s.override(p => p === target ? code('139.00', value) : undefined)
      assert.equal((await query()).status, 200)
    } finally { finish.resolve() }
    await first
    assert.equal((await read()).payment_status, paid ? 'paid' : 'unpaid')
    assert.equal(s.db.prepare('SELECT payment_qr FROM recharge_orders').get()!.payment_qr, paid ? null : value)
    assert.equal(count(s, '/payments/ord_test/start'), 0)
    assert.equal(count(s, '/v1/orders'), 1)
  })
}

for (const sameAccount of [true, false])
for (const burst of [1, 5]) {
  test(`early payment events share one check, same account=${sameAccount} count=${burst}`, async t => {
    const { s, advance, create } = checkout(t)
    const { query, read, id } = await create()
    const account = s.env.RECHARGE_PARTNER_ID
    if (!sameAccount) s.env.RECHARGE_PARTNER_ID = 'pt_other'
    const replies = await Promise.all(Array.from({ length: burst }, (_, i) => notify(s, 'paid', 'evt_burst_' + i, i)))
    assert.ok(replies.every(r => r.status === 200))
    s.env.RECHARGE_PARTNER_ID = account
    s.override(p => p === '/v1/orders' || p === orderPath
      ? Response.json({ data: { ...s.remoteOrder(), merchant_order_no: id }, meta: { poll_stop: true, poll_after: 5 } })
      : undefined)
    await query()
    assert.equal((await read()).payment_status, 'unpaid')
    assert.equal(s.db.prepare('SELECT notify_version FROM recharge_orders').get()!.notify_version, Number(sameAccount))
    s.setPayment('paid')
    advance(6000)
    await reconcileRecharge(s.env, true)
    advance(6000)
    await reconcileRecharge(s.env)
    assert.equal(count(s, orderPath), Number(sameAccount))
    assert.equal((await read()).payment_status, sameAccount ? 'paid' : 'unpaid')
    assert.equal(eventCount(s, 'payment-confirmed'), Number(sameAccount))
  })
}
