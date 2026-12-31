import test from 'node:test'
import assert from 'node:assert/strict'
import { type Context, setup, approveRefund, partnerOrder, signedStatusNotice } from './recharge-fixture.ts'
import { getOrder } from '../worker/order-state.ts'
import { reconcileRechargeRefunds, reconcileExternalRechargeRefunds } from '../worker/refunds.ts'
import { reconcileRecharge } from '../worker/recharge/service.ts'

const cash = (cents: number) => (cents / 100).toFixed(2)
const matrixMeta = (stop: boolean) => (stop ? { poll_stop: true, poll_after: 300 } : {})
const charged = async (t: Context, status: 'session' | 'failed' | 'success' | 'running' = 'success') => {
  const s = setup(t),
    buyer = await s.buyer(),
    admin = await s.login(),
    order = await s.create(buyer)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  if (status !== 'session') {
    assert.equal((await s.submit(order.id, buyer)).status, 200)
    s.setTask(status === 'success' ? 'succeeded' : status, status === 'failed')
    await s.query(order.id, buyer)
  }
  const path = '/api/orders/' + order.id + '/refunds'
  const current = () => getOrder(s.env, order.id)
  assert.equal((await current()).status, status === 'running' ? 'processing' : status)
  const open = async () => {
    const result = await s.call(path, { key: crypto.randomUUID(), version: (await current()).version, reason: '申请售后退款' }, buyer)
    assert.equal(result.status, 201)
    return String(s.db.prepare('select id from refund_cases where order_id=? order by created_at desc limit 1').get(order.id)!.id)
  }
  const snapshot = (adjustment: number, ordinary: number, complete = true) => ({
    ...s.remoteOrder(),
    ...(complete ? { fulfillment_status: 'succeeded' } : {}),
    payment_status: ordinary + adjustment === 13900 ? 'refunded' : ordinary + adjustment > 0 ? 'partially_refunded' : 'paid',
    refunded_amount: cash(ordinary),
    price_adjustment_amount: cash(adjustment),
    merchant_margin: cash(2900 - ordinary),
  })
  const supplier = () => s.db.prepare('select * from recharge_orders').get()!
  const advance = () => {
    now += 301000
  }
  const count = (url: string) => s.calls.filter((c) => c.path === url).length
  const ends = async (ordinary: number, adjustment: number, attempts = 1, writes = 0, expected = 'success') => {
    const remote = supplier(),
      local = await current()
    assert.equal(remote.refunded_cents, ordinary)
    assert.equal(remote.price_adjustment_cents, adjustment)
    assert.equal(remote.financial_hold, 0)
    assert.equal(local.refund_hold, 0)
    assert.equal(local.refunded_cents, ordinary)
    assert.equal(local.status, expected)
    assert.equal((await (await s.call(path, undefined, buyer)).json()).refundableCents, 13900 - ordinary - adjustment)
    assert.equal((await s.submit(order.id, buyer)).status, 409)
    assert.equal(count('/v1/redemptions'), attempts)
    assert.equal(count('/v1/orders/ord_test/refunds'), writes)
    assert.equal(s.db.prepare("select count(*) n from order_events where action='payment-confirmed'").get()!.n, 1)
    assert.equal(s.db.prepare("select count(*) n from order_events where to_status='success'").get()!.n, Number(expected === 'success'))
    assert.equal(s.db.prepare("select coalesce(sum(approved_cents),0) n from refund_cases where status='refunded'").get()!.n, ordinary)
    assert.equal(s.db.prepare('select count(*) n from partner_debits').get()!.n, 0)
  }
  return { s, buyer, admin, order, current, open, snapshot, supplier, advance, count, ends, path }
}

// P payment, S completion, A adjustment, R ordinary refund. Omit nonexistent
// refunds before enumerating. Six pairs have four events and five have three.
// (6 × 24 + 5 × 6) × 2 read windows × 2 initial snapshots × 2 schedules.
function permutations(events: string): string[] {
  if (events.length < 2) return [events]
  return [...events].flatMap((next) => permutations(events.replace(next, '')).map((suffix) => next + suffix))
}
for (const adjustment of [0, 1, 4500])
  for (const ordinary of [0, 1, 1000, 13900 - adjustment]) {
    if (!adjustment && !ordinary) continue
    for (const sequence of permutations('PS' + (adjustment ? 'A' : '') + (ordinary ? 'R' : '')))
      for (const schedule of ['batch', 'between'])
        for (const stop of [false, true])
          for (const lag of [false, true]) {
            test(['finance-ledger', adjustment, ordinary, sequence, stop, lag, schedule].join('/'), async (t) => {
              const { s, order, buyer, snapshot, supplier, advance, count, ends } = await charged(t)
              const A = { refund_id: 'rf_credit', type: 'price_adjustment' }
              const R = { refund_id: 'rf_cash', type: ordinary + adjustment === 13900 ? 'full' : 'partial' }
              let stale = lag
              const meta = matrixMeta(stop)
              s.override((p) => {
                if (p === '/v1/orders/ord_test')
                  return Response.json({ data: stale ? snapshot(0, 0) : snapshot(adjustment, ordinary), meta })
                if (p === '/v1/refunds/rf_credit' || p === '/v1/refunds/rf_cash') {
                  const isA = p.endsWith('_credit')
                  return Response.json({
                    data: { ...(isA ? A : R), order_id: 'ord_test', status: 'succeeded', amount: cash(isA ? adjustment : ordinary) },
                    meta,
                  })
                }
                if (p === '/v1/redemptions/ful_test') return Response.json({ data: s.redemption(), meta })
              })
              for (const step of sequence) {
                if (step === 'S' || step === 'P')
                  await signedStatusNotice(s, step === 'S' ? 'fulfillment.succeeded' : 'order.paid', 'evt_' + step)
                else
                  for (const delivered of await Promise.all([0, 1].map(() => s.notice('evt_' + step, step === 'A' ? A : R))))
                    assert.equal(delivered.status, 200)
                if (schedule === 'between') {
                  await reconcileRecharge(s.env, true)
                  advance()
                }
              }
              await reconcileRecharge(s.env, true)
              if (stale) {
                assert.equal(supplier().financial_hold, Number(ordinary > 0))
                assert.equal(supplier().refunded_cents, 0)
                assert.equal(supplier().price_adjustment_cents, 0)
                stale = false
              }
              if (adjustment) await s.notice('evt_another_credit', A)
              if (ordinary) await s.notice('evt_another_cash', R)
              for (let i = 0; i < 3; i++) {
                advance()
                await reconcileRecharge(s.env, true)
                await reconcileExternalRechargeRefunds(s.env)
              }
              assert.equal(count('/v1/refunds/rf_credit'), Number(adjustment > 0))
              assert.equal(count('/v1/refunds/rf_cash'), Number(ordinary > 0))
              stale = true
              advance()
              await s.query(order.id, buyer)
              await ends(ordinary, adjustment)
              assert.equal(supplier().merchant_margin_cents, Math.max(0, 2900 - ordinary))
              assert.equal(s.db.prepare("select count(*) n from refund_cases where status='refunded'").get()!.n, Number(ordinary > 0))
            })
          }
  }

// 3 releases x 4 old/new sources of success x 2 adjustments x 2 poll modes x 2 notice timings = 96.
for (const release of ['cancel', 'reject', 'upstream'])
  for (const source of ['original', 'task', 'prior', 'session'])
    for (const adjustment of [0, 4500])
      for (const stop of [true, false])
        for (const before of [true, false]) {
          test(['finance-release', release, source, adjustment, stop, before].join('/'), async (t) => {
            const { s, buyer, admin, order, path, open, snapshot, advance, ends, current } = await charged(
              t,
              source === 'session' ? 'session' : source === 'prior' ? 'success' : 'failed',
            )
            const id = await open()
            const adminPath = '/api/admin/refunds/' + id
            const execute = () => s.call(adminPath, { action: 'execute-refund', version: 1, note: '执行原单' }, admin)
            if (release === 'upstream') {
              assert.equal(
                (await s.call(adminPath, { action: 'approve', version: 0, amountCents: 13900, note: '批准' }, admin)).status,
                200,
              )
              assert.equal((await execute()).status, 409)
              s.setRefund('rejected')
            }
            if (source === 'task') s.setTask('succeeded')
            const meta = matrixMeta(stop)
            const hint = { refund_id: 'rf_credit', type: 'price_adjustment' }
            s.override((p) => {
              if (p === '/v1/orders/ord_test') return Response.json({ data: snapshot(adjustment, 0, source !== 'task'), meta })
              if (p === '/v1/redemptions/ful_test') return Response.json({ data: { ...s.redemption(), progress_version: 2 }, meta })
              if (p === '/v1/refunds/rf_credit')
                return Response.json({ data: { ...hint, order_id: 'ord_test', status: 'succeeded', amount: cash(adjustment) }, meta })
            })
            const notice = async () => {
              if (adjustment) await s.notice('adjust', hint)
              await signedStatusNotice(s, 'fulfillment.succeeded', 'correct')
              await reconcileRecharge(s.env, true)
            }
            if (before) await notice()
            await s.query(order.id, buyer)
            assert.equal((await current()).refund_hold, 1)
            assert.equal((await s.submit(order.id, buyer)).status, 409)
            advance()
            const response =
              release === 'cancel'
                ? await s.call(path, { action: 'cancel', version: 0, id }, buyer)
                : release === 'reject'
                  ? await s.call(adminPath, { action: 'reject', version: 0, note: '驳回售后' }, admin)
                  : await execute()
            assert.equal(response.status, 200)
            assert.equal((await current()).status, 'success')
            if (!before) await notice()
            advance()
            await reconcileRecharge(s.env)
            await ends(0, adjustment, source === 'session' ? 0 : 1, release === 'upstream' ? 1 : 0)
          })
        }

// 3 response failures x 2 amounts x 2 adjustments x 2 read windows x 3 callback race timings = 72.
for (const failure of ['timeout', 'unreadable', 'accepted'])
  for (const size of ['partial', 'full'])
    for (const adjustment of [0, 4500])
      for (const stop of [false, true])
        for (const timing of ['inside', 'after', 'later']) {
          test(['finance-recover', failure, size, adjustment, stop, timing].join('/'), async (t) => {
            const { s, buyer, admin, order, snapshot, advance, count, ends, current } = await charged(t)
            const amount = size === 'full' ? 13900 - adjustment : 1000
            let received = false
            const hint = { refund_id: 'rf_original', type: size }
            const meta = matrixMeta(stop)
            let merchant = ''
            const receipt = () => s.notice('once', hint)
            s.override(async (p, raw) => {
              if (p === '/v1/orders/ord_test') return Response.json({ data: snapshot(adjustment, received ? amount : 0), meta })
              if (p === '/v1/refunds/rf_original')
                return Response.json({
                  data: {
                    ...hint,
                    order_id: 'ord_test',
                    merchant_refund_no: merchant,
                    amount: cash(amount),
                    status: received ? 'succeeded' : 'requested',
                  },
                  meta,
                })
              if (!p.endsWith('/refunds')) return
              const body = JSON.parse(raw)
              assert.equal(body.amount, cash(amount))
              assert.equal(body.type, size)
              merchant = body.merchant_refund_no
              if (timing === 'inside') {
                received = true
                await receipt()
              }
              if (failure === 'timeout') throw new Error('supplier timeout after acceptance')
              if (failure === 'unreadable') return new Response('not json', { status: 202 })
              return Response.json(
                { data: { ...hint, order_id: 'ord_test', merchant_refund_no: merchant, amount: cash(amount), status: 'requested' } },
                { status: 202 },
              )
            })
            await s.query(order.id, buyer)
            const id = await approveRefund(s, order.id, buyer, admin, amount)
            await s.call('/api/admin/refunds/' + id, { action: 'execute-refund', version: 1, note: '执行原单' }, admin)
            assert.equal(merchant, id)
            assert.equal((await current()).refund_hold, 1)
            assert.equal((await current()).refunded_cents, 0)
            if (timing === 'later') {
              advance()
              await reconcileRechargeRefunds(s.env)
              assert.equal(count('/v1/orders/ord_test/refunds'), 1)
              assert.equal((await current()).refund_hold, 1)
            }
            received = true
            await Promise.all([receipt(), receipt(), s.notice('again', hint)])
            for (let i = 0; i < 3; i++) {
              advance()
              await reconcileRecharge(s.env, true)
              await reconcileRechargeRefunds(s.env)
              await reconcileExternalRechargeRefunds(s.env)
            }
            await ends(amount, adjustment, 1, 1)
            assert.equal(count('/v1/refunds/rf_original'), 1 + Number(failure === 'accepted' && timing === 'later'))
            assert.equal(s.db.prepare("select count(*) n from refund_events where status='refunded'").get()!.n, 1)
          })
        }

// 5 distinct mismatches x 2 ordinary sizes x 2 adjustment totals x 2 windows = 40.
for (const field of ['amount', 'merchant_refund_no', 'type', 'order_id', 'refund_id'])
  for (const size of ['partial', 'full'])
    for (const adjustment of [0, 4500])
      for (const stop of [false, true]) {
        test(['finance-mismatch', field, size, adjustment, stop].join('/'), async (t) => {
          const { s, buyer, admin, order, snapshot, advance, count, current } = await charged(t)
          const amount = size === 'full' ? 13900 - adjustment : 1000
          const meta = matrixMeta(stop)
          let id = '',
            received = false
          const hint = { refund_id: 'rf_unknown', type: field === 'type' ? (size === 'full' ? 'partial' : 'full') : size }
          s.override((p) => {
            if (p === '/v1/orders/ord_test') return Response.json({ data: snapshot(adjustment, received ? amount : 0), meta })
            if (p.endsWith('/refunds')) throw new Error('request timeout')
            if (p === '/v1/refunds/rf_unknown')
              return Response.json({
                data: {
                  ...hint,
                  order_id: 'ord_test',
                  merchant_refund_no: id,
                  amount: cash(amount),
                  status: 'succeeded',
                  ...(field === 'type' ? {} : { [field]: field === 'amount' ? cash(amount - 1) : 'other' }),
                },
                meta,
              })
          })
          await s.query(order.id, buyer)
          id = String(await approveRefund(s, order.id, buyer, admin, amount))
          await s.call('/api/admin/refunds/' + id, { action: 'execute-refund', version: 1, note: '执行退款' }, admin)
          received = true
          await s.notice('ambiguous', hint)
          for (let i = 0; i < 3; i++) {
            advance()
            await reconcileRecharge(s.env, true)
            await reconcileRechargeRefunds(s.env)
            await reconcileExternalRechargeRefunds(s.env)
          }
          assert.equal((await current()).refund_hold, 1)
          assert.equal((await current()).refunded_cents, 0)
          assert.equal(s.db.prepare('select remote_id from recharge_refunds').get()!.remote_id, null)
          assert.equal(s.db.prepare('select status from refund_cases').get()!.status, 'approved')
          assert.equal(s.db.prepare("select count(*) n from refund_events where status='refunded'").get()!.n, 0)
          assert.equal((await s.submit(order.id, buyer)).status, 409)
          assert.equal(count('/v1/redemptions'), 1)
          assert.equal(count('/v1/orders/ord_test/refunds'), 1)
        })
      }

// 3 live pre-refund states x 2 ordinary amounts x 2 poll modes x 2 first read results = 24.
for (const start of ['session', 'running', 'failed'] as const)
  for (const amount of [1000, 13900])
    for (const stop of [true, false])
      for (const delayed of [false, true]) {
        test(['finance-before-success', start, amount, stop, delayed].join('/'), async (t) => {
          const { s, order, buyer, snapshot, supplier, advance, current, ends, count } = await charged(t, start)
          const hint = { refund_id: 'rf_external', type: amount === 13900 ? 'full' : 'partial' }
          let ready = !delayed
          const meta = matrixMeta(stop)
          s.override((p) => {
            if (p === '/v1/orders/ord_test') return Response.json({ data: snapshot(0, ready ? amount : 0, false), meta })
            if (p === '/v1/refunds/rf_external')
              return Response.json({ data: { ...hint, order_id: 'ord_test', status: 'succeeded', amount: cash(amount) }, meta })
            if (p === '/v1/redemptions/ful_test') return Response.json({ data: s.redemption(), meta })
          })
          await s.notice('external', hint)
          assert.equal(supplier().financial_hold, 1)
          assert.equal((await s.submit(order.id, buyer)).status, 409)
          await reconcileRecharge(s.env, true)
          assert.equal((await current()).refunded_cents, 0)
          assert.equal((await s.submit(order.id, buyer)).status, 409)
          ready = true
          await s.notice('external_again', hint)
          for (let i = 0; i < 3; i++) {
            advance()
            await reconcileRecharge(s.env, true)
            await reconcileExternalRechargeRefunds(s.env)
          }
          assert.equal(count('/v1/refunds/rf_external'), 1)
          await ends(amount, 0, start === 'session' ? 0 : 1, 0, start === 'running' ? 'processing' : start)
        })
      }

for (const timing of ['before-approval', 'after-approval'])
  test('an unverified signed adjustment cannot dispatch a stale full refund ' + timing, async (t) => {
    const s = setup(t),
      buyer = await s.buyer(),
      admin = await s.login(),
      order = await s.create(buyer)
    await s.query(order.id, buyer)
    s.setPayment('paid')
    await s.query(order.id, buyer)
    await s.submit(order.id, buyer)
    s.setTask('succeeded')
    await s.query(order.id, buyer)
    const current = await getOrder(s.env, order.id)
    assert.equal(
      (
        await s.call(
          '/api/orders/' + order.id + '/refunds',
          { key: crypto.randomUUID(), version: current.version, reason: '申请售后' },
          buyer,
        )
      ).status,
      201,
    )
    const path = '/api/admin/refunds/' + s.db.prepare('SELECT id FROM refund_cases').get()!.id
    if (timing === 'after-approval')
      assert.equal((await s.call(path, { action: 'approve', version: 0, amountCents: 13900, note: '原金额' }, admin)).status, 200)
    const hint = { refund_id: 'rf_late_credit', type: 'price_adjustment' }
    s.override((p) =>
      p === '/v1/refunds/rf_late_credit'
        ? Response.json({ data: { ...hint, order_id: 'ord_test', status: 'succeeded', amount: '45.00' } })
        : p === '/v1/orders/ord_test'
          ? Response.json({
              data: {
                ...s.remoteOrder(),
                payment_status: 'partially_refunded',
                fulfillment_status: 'succeeded',
                price_adjustment_amount: '45.00',
              },
            })
          : p.endsWith('/refunds')
            ? Response.json({ error: { code: 'invalid_request', retryable: false } }, { status: 422 })
            : undefined,
    )
    assert.equal((await s.notice('evt_credit', hint)).status, 200)
    const execute = () => s.call(path, { action: 'execute-refund', version: 1, note: '原金额' }, admin)
    const response =
      timing === 'after-approval'
        ? await execute()
        : await s.call(path, { action: 'approve-submit-platform', version: 0, amountCents: 13900, note: '原金额' }, admin)
    assert.equal(response.status, 409)
    await reconcileRecharge(s.env, true)
    await s.query(order.id, buyer)
    if (timing === 'after-approval') await execute()
    assert.equal(
      s.calls.some((c) => c.path.endsWith('/refunds')),
      false,
    )
    assert.equal(s.db.prepare('SELECT status FROM refund_cases').get()!.status, 'pending')
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM recharge_refunds').get()!.n, 0)
    assert.equal((await getOrder(s.env, order.id)).refunded_cents, 0)
    assert.equal(s.db.prepare('SELECT price_adjustment_cents FROM recharge_orders').get()!.price_adjustment_cents, 4500)
  })

test('an adjustment notice racing the first refund write cannot persist an obsolete application', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    admin = await s.login(),
    order = await s.create(buyer)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  const id = await approveRefund(s, order.id, buyer, admin, 13900)
  const db = s.env.INTEREST_DB,
    prepare = db.prepare.bind(db)
  let delivered = false
  db.prepare = (sql) => {
    const statement = prepare(sql)
    if (sql.includes('INSERT INTO recharge_refunds(')) {
      const first = statement.first.bind(statement)
      statement.first = async <T>() => {
        delivered = true
        assert.equal((await s.notice('racing_adjustment', { refund_id: 'rf_race', type: 'price_adjustment' })).status, 200)
        return first<T>()
      }
    }
    return statement
  }
  const response = await s.call('/api/admin/refunds/' + id, { action: 'execute-refund', version: 1, note: '执行已审批金额' }, admin)
  assert.equal(delivered, true)
  assert.equal(response.status, 409)
  assert.equal(
    s.calls.some((c) => c.path.endsWith('/refunds')),
    false,
  )
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM recharge_refunds').get()!.n, 0)
  assert.equal(s.db.prepare('SELECT financial_hold FROM recharge_orders').get()!.financial_hold, 0)
})

for (const timing of ['429', 'stale', 'during-apply', 'existing-case'])
  test('verified adjustment ahead of order / ' + timing, async (t) => {
    const { s, buyer, admin, path, order, current, snapshot, advance, supplier, count } = await charged(t)
    const request = { key: crypto.randomUUID(), version: (await current()).version, reason: '申请售后' }
    const apply = () => s.call(path, request, buyer)
    const read = async () => (await s.call(path, undefined, buyer)).json()
    if (timing === 'existing-case') assert.equal((await apply()).status, 201)
    advance()
    const hint = { refund_id: 'rf_adjust', type: 'price_adjustment' }
    const meta = matrixMeta(true)
    let caughtUp = false
    s.override((p) => {
      if (p === '/v1/refunds/rf_adjust')
        return Response.json({ data: { ...hint, order_id: 'ord_test', amount: '45.00', status: 'succeeded' }, meta })
      if (p === '/v1/orders/ord_test') {
        if (!caughtUp && timing !== 'stale')
          return Response.json({ error: { code: 'api_poll_too_frequent', retryable: false, retry_after: 296, ...meta } }, { status: 429 })
        return Response.json({ data: snapshot(caughtUp ? 4500 : 0, 0), meta })
      }
      if (p === '/v1/redemptions/ful_test') return Response.json({ data: s.redemption(), meta })
    })
    const verify = async () => {
      assert.equal((await s.notice('evt_adjust', hint)).status, 200)
      await reconcileRecharge(s.env)
      assert.equal(s.db.prepare('SELECT adjustments FROM recharge_receipt_totals').get()!.adjustments, 4500)
      assert.equal(supplier().price_adjustment_cents, 0)
      caughtUp = true
    }
    if (timing === 'during-apply') {
      // Verify the receipt after the customer checks, just before the INSERT.
      s.env.INTEREST_LIMITER.limit = async ({ key }) => {
        if (key.startsWith('refund:') && !caughtUp) await verify()
        return { success: true }
      }
      const result = await apply()
      assert.equal(caughtUp, true)
      assert.equal(result.status, 409)
    } else await verify()

    const calls = s.calls.length
    advance()
    assert.equal((await s.notice('evt_adjust', hint)).status, 200)
    await reconcileRecharge(s.env)
    const pending = await read()
    assert.equal(pending.refundableCents, 0)
    assert.equal(pending.adjustmentPending, true)
    if (timing === 'existing-case') {
      assert.equal((await apply()).status, 200)
      const [row] = pending.cases
      assert.equal((await s.call(path, { action: 'cancel', id: row.id, version: row.version }, buyer)).status, 200)
    } else {
      assert.equal((await apply()).status, 409)
      assert.equal(s.db.prepare('SELECT COUNT(*) n FROM refund_cases').get()!.n, 0)
    }
    assert.equal(s.calls.length, calls)
    assert.equal((await current()).refund_hold, 0)
    assert.equal((await current()).status, 'success')
    assert.equal(supplier().financial_hold, 0)
    assert.equal((await s.call('/api/admin/orders/' + order.id + '/platform-status', {}, admin)).status, 200)
    const restored = await read()
    assert.ok(!restored.adjustmentPending)
    assert.equal(restored.refundableCents, 9400)
    assert.equal((await s.call(path, { ...request, key: crypto.randomUUID(), version: restored.orderVersion }, buyer)).status, 201)
    assert.equal(s.db.prepare("SELECT requested_cents FROM refund_cases WHERE status='pending'").get()!.requested_cents, 9400)
    assert.equal(count('/v1/redemptions'), 1)
    assert.equal(count('/v1/orders/ord_test/refunds'), 0)
  })

test('a stopped adjustment stays off automatic timers and manual verification restores cash refunds without touching commission', async (t) => {
  const s = setup(t),
    agent = s.partner(),
    buyer = await s.buyer(),
    order = await partnerOrder(s, buyer),
    admin = await s.login()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const hint = { refund_id: 'rf_adjustment_stop', type: 'price_adjustment' }
  const check = '/api/admin/orders/' + order.id + '/platform-status'
  const reads = () => s.calls.filter((c) => c.path === '/v1/refunds/rf_adjustment_stop').length
  let limited = true
  s.override((p) => {
    if (p === '/v1/refunds/rf_adjustment_stop')
      return limited
        ? Response.json({ error: { poll_stop: true, retry_after: 300 } }, { status: 429 })
        : Response.json({ data: { ...hint, order_id: 'ord_test', status: 'succeeded', amount: '45.00' } })
    if (p === '/v1/orders/ord_test' && !limited)
      return Response.json({
        data: {
          ...s.remoteOrder(),
          payment_status: 'partially_refunded',
          fulfillment_status: 'succeeded',
          price_adjustment_amount: '45.00',
        },
      })
  })
  await s.notice('evt_adjustment_stop', hint)
  await reconcileRecharge(s.env, true)
  assert.equal(s.db.prepare('SELECT status FROM recharge_refund_receipts').get()!.status, 'stopped')
  assert.equal(s.db.prepare('SELECT financial_hold FROM recharge_orders').get()!.financial_hold, 0)
  assert.equal((await (await s.call('/api/partner/dashboard', undefined, agent)).json()).stats.available, 4900)
  const current = await getOrder(s.env, order.id)
  assert.equal(current.status, 'success')
  assert.equal(
    (
      await s.call(
        '/api/orders/' + order.id + '/refunds',
        { key: crypto.randomUUID(), version: current.version, reason: '售后申请' },
        buyer,
      )
    ).status,
    201,
  )
  const path = '/api/admin/refunds/' + s.db.prepare('SELECT id FROM refund_cases').get()!.id
  const approve = (amountCents: number) =>
    s.call(path, { action: 'approve-submit-platform', version: 0, amountCents, note: '核对剩余可退' }, admin)
  assert.equal((await approve(15900)).status, 409)
  await s.call(check, {}, admin)
  limited = false
  now += 301000
  await reconcileRecharge(s.env)
  await s.call(check + '?automatic=1', {}, admin)
  assert.equal(reads(), 1)
  assert.equal((await approve(11400)).status, 409)
  assert.equal(
    s.calls.some((c) => c.path.endsWith('/refunds')),
    false,
  )
  assert.equal((await s.call(check, {}, admin)).status, 200)
  assert.equal(reads(), 2)
  assert.equal((await approve(11400)).status, 202)
  const writes = s.calls.filter((c) => c.path.endsWith('/refunds'))
  assert.equal(writes.length, 1)
  assert.equal(JSON.parse(writes[0].body).amount, '114.00')
  assert.equal((await getOrder(s.env, order.id)).refunded_cents, 0)
})

test('an unconfirmed adjustment does not block manual reconciliation of an already confirmed ordinary refund', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    admin = await s.login(),
    order = await s.create(buyer)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  await s.submit(order.id, buyer)
  s.setTask('succeeded')
  await s.query(order.id, buyer)
  const current = await getOrder(s.env, order.id)
  assert.equal(
    (await s.call('/api/orders/' + order.id + '/refunds', { key: crypto.randomUUID(), version: current.version, reason: '售后' }, buyer))
      .status,
    201,
  )
  const path = '/api/admin/refunds/' + s.db.prepare('SELECT id FROM refund_cases').get()!.id
  await s.notice('evt_other_adjustment', { refund_id: 'rf_other_adjustment', type: 'price_adjustment' })
  s.override((p) =>
    p === '/v1/orders/ord_test'
      ? Response.json({
          data: {
            ...s.remoteOrder(),
            payment_status: 'partially_refunded',
            price_adjustment_amount: '45.00',
            refunded_amount: '10.00',
            merchant_margin: '19.00',
          },
        })
      : undefined,
  )
  await s.query(order.id, buyer)
  assert.equal((await s.call(path, { action: 'approve', version: 0, amountCents: 1000, note: '平台已经退款' }, admin)).status, 200)
  assert.equal((await s.call(path, { action: 'reconcile-platform-refund', version: 1, note: '按原单核对' }, admin)).status, 200)
  assert.equal((await getOrder(s.env, order.id)).refunded_cents, 1000)
  assert.equal(s.db.prepare('SELECT price_adjustment_cents FROM recharge_orders').get()!.price_adjustment_cents, 4500)
  assert.equal(
    s.calls.some((c) => c.path.endsWith('/refunds')),
    false,
  )
})

for (const stage of ['application', 'lookup']) {
  for (const stale of ['requested', 'approved', 'processing', 'failed', 'rejected', 'cancelled', 'succeeded', '429']) {
    test('late ' + stage + ' ' + stale + ' cannot overwrite a newer verified refund or its stopped reads', async (t) => {
      const s = setup(t),
        buyer = await s.buyer(),
        admin = await s.login(),
        order = await s.create(buyer)
      let now = Date.now()
      t.mock.method(Date, 'now', () => now)
      await s.query(order.id, buyer)
      s.setPayment('paid')
      await s.query(order.id, buyer)
      const id = await approveRefund(s, order.id, buyer, admin, 13900)
      const execute = () => s.call('/api/admin/refunds/' + id, { action: 'execute-refund', version: 1, note: '核对原申请' }, admin)
      if (stage === 'lookup') assert.equal((await execute()).status, 409)
      const hint = { refund_id: 'rf_test', type: 'full' }
      const refund = { ...hint, order_id: 'ord_test', merchant_refund_no: id, amount: '139.00', status: 'succeeded' }
      const meta = { poll_stop: true, poll_after: 300 }
      const resource = stage === 'application' ? '/v1/orders/ord_test/refunds' : '/v1/refunds/rf_test'
      const reads = () =>
        s.db.prepare("SELECT * FROM recharge_api_reads WHERE resource IN ('/refunds/rf_test','/orders/ord_test') ORDER BY resource").all()
      let newer: ReturnType<typeof reads> | undefined
      let delayed = false
      s.override(async (path) => {
        if (path === resource && !delayed) {
          delayed = true
          now += 46000
          // A distinct worker verifies the same merchant reference, even
          // when the older POST has not returned a refund ID yet.
          await s.notice('refund_after_expiry', hint)
          await reconcileRecharge(s.env, true)
          await reconcileRechargeRefunds(s.env)
          newer = reads()
          now += 1000
          return stale === '429'
            ? Response.json({ error: { code: 'rate_limited', retry_after: 900, poll_stop: false } }, { status: 429 })
            : Response.json({ data: { ...refund, status: stale }, meta: { poll_stop: false, poll_after: 10 } })
        }
        if (path === '/v1/refunds/rf_test') return Response.json({ data: refund, meta })
        if (path === '/v1/orders/ord_test')
          return Response.json({
            data: { ...s.remoteOrder(), payment_status: 'refunded', refunded_amount: '139.00', merchant_margin: '-110.00' },
            meta,
          })
      })
      await execute()
      assert.equal(delayed, true)
      assert.equal(newer?.length, 2)
      assert.equal(
        newer?.every((r) => r.poll_stop === 1),
        true,
      )
      assert.equal(s.db.prepare('SELECT status FROM recharge_refunds').get()!.status, 'succeeded')
      assert.deepEqual(reads(), newer)
      assert.equal(s.db.prepare('SELECT status FROM refund_cases').get()!.status, 'refunded')
      assert.equal(s.db.prepare("SELECT COUNT(*) n FROM refund_events WHERE status='refunded'").get()!.n, 1)
      assert.equal((await getOrder(s.env, order.id)).refunded_cents, 13900)
      assert.equal((await s.submit(order.id, buyer)).status, 409)
      assert.equal(s.calls.filter((c) => c.path.endsWith('/refunds')).length, 1)
      assert.equal(s.calls.filter((c) => c.path === '/v1/redemptions').length, 0)
    })
  }
}
