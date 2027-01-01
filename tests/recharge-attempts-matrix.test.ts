import test from 'node:test'
import assert from 'node:assert/strict'
import { type Context, setup, session, mac, webhookSecret, retainedSetup, signedStatusNotice } from './recharge-fixture.ts'
import worker from '../worker/index.ts'
import { getOrder } from '../worker/order-state.ts'
import { reconcileRecharge } from '../worker/recharge/service.ts'

// All orders and credentials are synthetic. The only fetch function is the local fixture mock.
async function matrixPaid(t: Context) {
  const s = setup(t),
    buyer = await s.buyer(),
    order = await s.create(buyer)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  assert.equal((await (await s.query(order.id, buyer)).json()).order.status, 'session')
  const read = () => s.call('/api/orders/' + order.id, undefined, buyer)
  const poll = () => s.call('/api/orders/' + order.id + '/fulfillment', { action: 'poll' }, buyer)
  const writes = () => s.calls.filter((c) => c.path === '/v1/redemptions')
  const attempts = () => s.db.prepare('SELECT id,status,remote_id,progress_version FROM recharge_redemptions ORDER BY attempt_no').all()
  const advance = (ms: number) => {
    now += ms
  }
  const key = crypto.randomUUID()
  return { s, buyer, order, read, poll, writes, attempts, advance, key }
}

const attemptsPermutations = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
] as const
const replacementSession = session.replace('PRIVATE-TOKEN', 'NEW-TOKEN')

// A. 3 payment views × 3 credential modes × 8 simultaneous actions × 2 first responses.
for (const payment of ['legacy', 'notice', 'unsubmitted'])
  for (const mode of ['session', 'access_token', 'retained'])
    for (const concurrent of ['same', 'changed', 'new', 'manual', 'poll', 'duplicate', 'cron', 'details'])
      for (const accepted of [true, false]) {
        test(['A', payment, mode, concurrent, accepted ? 'queued' : 'timeout'].join(' '), async (t) => {
          const { s, buyer, order, read, poll, writes, attempts, key } = await matrixPaid(t)
          if (payment === 'notice') await signedStatusNotice(s, 'order.paid', 'paid_before_submit')
          if (payment === 'unsubmitted') {
            s.override((p) =>
              p === '/v1/orders/ord_test'
                ? Response.json({
                    data: {
                      ...s.remoteOrder(),
                      retry_allowed: false,
                      fulfillment_status: null,
                      fulfillment_next_action: 'none',
                    },
                  })
                : undefined,
            )
            assert.equal((await (await s.query(order.id, buyer)).json()).order.fulfillment.canSubmit, true)
          }
          if (mode === 'retained') {
            s.env.CDK_ENCRYPTION_KEY = Buffer.alloc(32, 51).toString('base64')
            s.env.RECHARGE_SAVED_CREDENTIALS_ENABLED = 'true'
          }
          const submit = (id = key, input = session) =>
            s.call(
              '/api/orders/' + order.id + '/fulfillment',
              {
                action: 'submit',
                key: id,
                customerConfirmedEmail: true,
                retentionConsent: 'opt-in-v1', retainCredential: mode === 'retained',
                credential:
                  mode === 'access_token' ? { mode, access_token: JSON.parse(input).accessToken } : { mode: 'session', session: input },
              },
              buyer,
            )
          let entered!: () => void, unblock!: () => void
          const inside = new Promise<void>((r) => {
              entered = r
            }),
            waiting = new Promise<void>((r) => {
              unblock = r
            })
          s.override(async (p) => {
            if (p !== '/v1/redemptions' || writes().length > 1) return
            entered()
            await waiting
            if (!accepted) throw new Error('simulated lost response')
          })
          const first = submit()
          await Promise.race([
            inside,
            first.then((r) => {
              throw new Error('first submit did not dispatch: ' + r.status)
            }),
          ])
          let second: Response | undefined
          try {
            if (concurrent === 'same') second = await submit()
            if (concurrent === 'changed') second = await submit(key, replacementSession)
            if (concurrent === 'new') second = await submit(crypto.randomUUID())
            if (concurrent === 'manual') second = await s.query(order.id, buyer)
            if (concurrent === 'poll') second = await poll()
            if (concurrent === 'duplicate') await Promise.all([0, 1].map(() => signedStatusNotice(s, 'order.paid', 'late_paid')))
            if (concurrent === 'cron') await reconcileRecharge(s.env)
            if (concurrent === 'details') second = await read()
            if (second) assert.equal(second.status, concurrent === 'details' ? 200 : 409)
            assert.equal(writes().length, 1)
            assert.equal(attempts().length, 1)
          } finally {
            unblock()
          }
          assert.equal((await first).status, accepted ? 200 : 503)
          assert.equal(attempts()[0].status, accepted ? 'queued' : 'unknown')
          if (!accepted) {
            await reconcileRecharge(s.env)
            await read()
            assert.equal(writes().length, 1)
            assert.equal((await submit()).status, 200)
            assert.equal(writes()[0].key, writes()[1].key)
            assert.equal(writes()[0].body, writes()[1].body)
            assert.notEqual(writes()[0].nonce, writes()[1].nonce)
          }
          assert.equal((await submit()).status, 200)
          assert.equal(writes().length, accepted ? 1 : 2)
          assert.equal(attempts().length, 1)
          assert.equal(s.calls.filter((c) => c.path === '/v1/orders').length, 1)
        })
      }

// B. 10 ambiguous responses × 3 predecessor states × 2 sides of the deduplication boundary.
for (const failure of ['timeout', 'malformed', '202', '408', '409', '429', '429-stop', '502', '503', '504'])
  for (const prior of ['first', 'failed', 'rejected'])
    for (const expired of [false, true]) {
      test(['B', failure, prior, expired ? '7d' : '7d-1ms'].join(' '), async (t) => {
        const { s, buyer, order, writes, attempts, key, advance } = await matrixPaid(t)
        if (prior === 'failed') {
          await s.submit(order.id, buyer)
          s.setTask('failed', true)
          assert.equal((await (await s.query(order.id, buyer)).json()).order.fulfillment.canSubmit, true)
          s.setTask('queued')
        }
        if (prior === 'rejected') {
          s.override((p) =>
            p === '/v1/redemptions'
              ? Response.json({ error: { code: 'invalid_credential', retryable: false } }, { status: 400 })
              : undefined,
          )
          await s.submit(order.id, buyer)
          assert.equal(attempts()[0].status, 'rejected')
        }
        const n = writes().length
        s.override((p) => {
          if (p !== '/v1/redemptions') return
          if (failure === 'timeout') throw new Error('timeout')
          if (failure === 'malformed') return new Response('not json')
          const stop = failure === '429-stop'
          return Response.json(
            { error: { code: 'temporarily_unavailable', retryable: !stop, poll_stop: stop, retry_after: 20 } },
            { status: stop ? 429 : Number(failure), headers: { 'Retry-After': '60' } },
          )
        })
        assert.notEqual((await s.submit(order.id, buyer, key)).status, 200)
        assert.equal(attempts()[n].status, 'unknown')
        s.override(undefined)
        assert.equal((await s.submit(order.id, buyer, key, replacementSession)).status, 409)
        assert.equal((await s.submit(order.id, buyer)).status, 409)
        if (failure.startsWith('429')) assert.notEqual((await s.submit(order.id, buyer, key)).status, 200)
        await s.query(order.id, buyer)
        await reconcileRecharge(s.env)
        assert.equal(writes().length, n + 1)
        advance(7 * 86400000 - (expired ? 0 : 1))
        const result = await s.submit(order.id, buyer, key)
        assert.equal(result.status, expired ? 409 : 200)
        assert.equal(writes().length, n + (expired ? 1 : 2))
        assert.equal(attempts().length, n + 1)
        assert.equal(writes()[n].key, writes().at(-1)!.key)
        assert.equal(writes()[n].body, writes().at(-1)!.body)
        assert.equal(attempts()[n].status, expired ? 'unknown' : 'queued')
      })
    }

// C. 5 task states × 2 permissions × 2 actions × 5 order replies × 2 recovery paths × 2 task identities.
for (const state of ['queued', 'running', 'failed', 'cancelled', 'succeeded'])
  for (const allowed of [true, false])
    for (const action of ['resubmit', 'none'])
      for (const original of ['legacy', 'allow', 'veto', 'queued', 'running'])
        for (const recovery of ['retry', 'refund'])
          for (const current of [true, false]) {
            test(['C', state, allowed, action, original, recovery, current ? 'latest' : 'old'].join(' '), async (t) => {
              const { s, buyer, order, writes, attempts, key } = await matrixPaid(t)
              assert.equal((await s.submit(order.id, buyer, key)).status, 200)
              s.setTask(state, allowed)
              const advice =
                original === 'legacy'
                  ? {}
                  : ['queued', 'running'].includes(original)
                    ? { fulfillment_status: original }
                    : {
                        fulfillment_status: state,
                        retry_allowed: original === 'allow',
                        fulfillment_next_action: original === 'allow' ? 'resubmit' : 'none',
                      }
              s.override((p) => {
                if (p === '/v1/orders/ord_test') return Response.json({ data: { ...s.remoteOrder(), ...advice } })
                if (p === '/v1/redemptions/ful_test')
                  return Response.json({
                    data: {
                      ...s.redemption(),
                      progress_version: 2,
                      retry_allowed: allowed,
                      next_action: action,
                      recovery_action: recovery,
                      latest_redemption_id: current ? 'ful_test' : 'ful_new',
                      latest_attempt_no: current ? 1 : 2,
                    },
                  })
              })
              const summary = (await (await s.query(order.id, buyer)).json()).order
              const safe =
                ['failed', 'cancelled'].includes(state) &&
                current &&
                allowed &&
                action === 'resubmit' &&
                recovery === 'retry' &&
                ['legacy', 'allow'].includes(original)
              s.setTask('queued')
              const next = await s.submit(order.id, buyer, crypto.randomUUID(), replacementSession)
              assert.equal(writes().length, safe ? 2 : 1)
              assert.equal(next.status, safe ? 200 : 409)
              assert.equal(summary.fulfillment.canSubmit, safe)
              assert.equal(attempts().length, safe ? 2 : 1)
              if (safe) {
                assert.notEqual(writes()[1].key, writes()[0].key)
                assert.notEqual(writes()[1].body, writes()[0].body)
                assert.equal(attempts()[1].remote_id, 'ful_test_2')
              }
            })
          }

// D. Every ordering of 3 signed events × every ordering of 3 task reads × 2 histories × 2 duplicate schedules.
for (const seq of attemptsPermutations)
  for (const snapshots of attemptsPermutations)
    for (const replacement of [false, true])
      for (const overlap of [false, true]) {
        test(
          ['D', seq.join(''), snapshots.join(''), replacement ? 'attempt2' : 'attempt1', overlap ? 'parallel' : 'sequential'].join(' '),
          async (t) => {
            const { s, buyer, order, writes, attempts, key } = await matrixPaid(t)
            await s.submit(order.id, buyer, key)
            if (replacement) {
              s.setTask('failed', true)
              await s.query(order.id, buyer)
              s.setTask('queued')
              assert.equal((await s.submit(order.id, buyer, crypto.randomUUID(), replacementSession)).status, 200)
            }
            const count = replacement ? 2 : 1
            const events = ['order.paid', 'fulfillment.failed', 'fulfillment.succeeded']
            const notify = async (index: number, delivery: number) => {
              const event = events[index],
                eventId = 'attempt_evt_' + index
              const timestamp = String(Math.floor(Date.now() / 1000))
              const info =
                index === 0
                  ? { payment_status: 'paid' }
                  : {
                      redemption_id: index === 1 ? 'ful_test' : s.redemption().redemption_id,
                      attempt_no: index === 1 ? 1 : count,
                      status: index === 1 ? 'failed' : 'succeeded',
                      progress_version: index === 1 ? 1 : 4,
                    }
              const raw = JSON.stringify({ event_id: eventId, event, data: { event, order_id: 'ord_test', ...info } })
              const result = await worker.fetch(
                new Request('https://shop.example.invalid/api/recharge/webhook', {
                  method: 'POST',
                  body: raw,
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Quefa-Event': event,
                    'X-Quefa-Event-Id': eventId,
                    'X-Quefa-Delivery': 'delivery_' + index + '_' + delivery,
                    'X-Quefa-Timestamp': timestamp,
                    'X-Quefa-Signature': 't=' + timestamp + ',v1=' + mac(timestamp + '.' + raw, webhookSecret),
                  },
                }),
                s.env,
              )
              assert.equal(result.status, 200)
            }
            let highest = 0
            for (let step = 0; step < 3; step++) {
              const index = seq[step],
                version = snapshots[step] + 2
              if (overlap) await Promise.all([notify(index, 0), notify(index, 1)])
              else {
                await notify(index, 0)
                await notify(index, 1)
              }
              assert.equal(s.db.prepare('SELECT notify_version FROM recharge_orders').get()!.notify_version, step + 1)
              assert.equal(s.db.prepare('SELECT COUNT(*) n FROM recharge_webhooks').get()!.n, step + 1)
              assert.equal((await getOrder(s.env, order.id)).status, highest === 4 ? 'success' : 'processing')
              s.setTask(version === 4 ? 'succeeded' : 'running')
              s.override((p) =>
                p.startsWith('/v1/redemptions/') ? Response.json({ data: { ...s.redemption(), progress_version: version } }) : undefined,
              )
              await s.query(order.id, buyer)
              highest = Math.max(highest, version)
              assert.equal(attempts().at(-1)!.progress_version, highest)
              assert.equal((await getOrder(s.env, order.id)).status, highest === 4 ? 'success' : 'processing')
              assert.equal((await s.submit(order.id, buyer)).status, 409)
              assert.equal(writes().length, count)
            }
            assert.equal(attempts().length, count)
            if (replacement) assert.equal(attempts()[0].status, 'failed')
            assert.equal(attempts()[count - 1].status, 'succeeded')
            assert.equal(
              s.db.prepare("SELECT count(*) n FROM order_events WHERE action='recharge-status' AND to_status='success'").get()!.n,
              1,
            )
          },
        )
      }

// E. 3 competing keys or bodies × 2 lease boundaries × 3 responses after interleaving.
for (const claimant of ['same', 'new', 'changed'])
  for (const delay of [44999, 45001])
    for (const response of ['timeout', 'accepted', 'rejected']) {
      test(['E', claimant, delay, response].join(' '), async (t) => {
        const { s, buyer, order, writes, attempts, key, advance } = await matrixPaid(t)
        let second: number | undefined
        s.override(async (p) => {
          if (p !== '/v1/redemptions' || writes().length !== 1) return
          advance(delay)
          second = (
            await s.submit(
              order.id,
              buyer,
              claimant === 'new' ? crypto.randomUUID() : key,
              claimant === 'changed' ? replacementSession : session,
            )
          ).status
          if (response === 'timeout') throw new Error('delayed timeout')
          if (response === 'rejected') return Response.json({ error: { code: 'invalid_credential', retryable: false } }, { status: 422 })
        })
        await s.submit(order.id, buyer, key)
        const successor = claimant === 'same' && delay > 45000
        assert.equal(second, successor ? 200 : 409)
        assert.equal(attempts().length, 1)
        assert.equal(writes().length, successor ? 2 : 1)
        assert.equal(new Set(writes().map((c) => c.key)).size, 1)
        assert.equal(new Set(writes().map((c) => c.body)).size, 1)
        if (successor) {
          assert.equal(attempts()[0].status, 'queued')
          assert.equal((await getOrder(s.env, order.id)).status, 'processing')
        }
      })
    }

// F. Saved retry under 4 read conditions × 3 competing operations × 2 dispatch outcomes.
for (const availability of ['fresh', 'order-429', 'task-429', 'revoked'])
  for (const challenger of ['same', 'new', 'replacement'])
    for (const outcome of ['accepted', 'timeout']) {
      test(['F', availability, challenger, outcome].join(' '), async (t) => {
        const s = await retainedSetup(t)
        await s.failSubscription()
        const retry = crypto.randomUUID()
        const writes = () => s.calls.filter((c) => c.path === '/v1/redemptions')
        let firstRead = true
        let status = 0
        s.override(async (p) => {
          if (p === '/v1/orders/ord_test' && firstRead) {
            firstRead = false
            status = (
              await (challenger === 'replacement'
                ? s.submit(s.order.id, s.buyer, crypto.randomUUID(), replacementSession)
                : s.reuse(s.key, challenger === 'same' ? retry : crypto.randomUUID()))
            ).status
          }
          if (
            (p === '/v1/orders/ord_test' && availability === 'order-429') ||
            (p === '/v1/redemptions/ful_test' && availability === 'task-429')
          ) {
            return Response.json({ error: { code: 'rate_limited', retryable: true, retry_after: 60 } }, { status: 429 })
          }
          if (p === '/v1/redemptions/ful_test')
            return Response.json({
              data: {
                ...s.redemption(),
                failure_code: 'account_has_subscription',
                retry_allowed: availability !== 'revoked',
              },
            })
          if (p === '/v1/redemptions') {
            if (outcome === 'timeout') throw new Error('simulated dispatch timeout')
            s.setTask('queued')
          }
        })
        const result = await s.reuse(s.key, retry)
        assert.equal(status, 409)
        assert.equal(result.ok, availability === 'fresh' && outcome === 'accepted')
        assert.equal(writes().length, availability === 'fresh' ? 2 : 1)
        if (availability === 'fresh' && outcome === 'timeout') {
          s.override(undefined)
          s.setTask('queued')
          assert.equal((await s.reuse(s.key, retry)).status, 200)
          assert.equal(writes().length, 3)
          assert.equal(writes()[1].key, writes()[2].key)
          assert.equal(writes()[1].body, writes()[2].body)
        }
        assert.equal(s.calls.filter((c) => c.path === '/v1/orders').length, 1)
      })
    }

for (const state of ['failed', 'succeeded'] as const) {
  test('equal progress versions cannot convert an observed running task into ' + state, async (t) => {
    const s = setup(t),
      buyer = await s.buyer(),
      order = await s.create(buyer)
    await s.query(order.id, buyer)
    s.setPayment('paid')
    await s.query(order.id, buyer)
    await s.submit(order.id, buyer)
    s.setTask('running')
    let version = 4
    s.override((path) =>
      path === '/v1/redemptions/ful_test' ? Response.json({ data: { ...s.redemption(), progress_version: version } }) : undefined,
    )
    await s.query(order.id, buyer)
    s.setTask(state, state === 'failed')
    const stale = (await (await s.query(order.id, buyer)).json()).order
    assert.equal(stale.status, 'processing')
    assert.equal(stale.fulfillment.rechargeStatus, 'running')
    assert.equal(stale.fulfillment.canSubmit, false)
    assert.notEqual((await s.submit(order.id, buyer)).status, 200)
    assert.equal(s.calls.filter((c) => c.path === '/v1/redemptions').length, 1)
    version++
    const fresh = (await (await s.query(order.id, buyer)).json()).order
    assert.equal(fresh.status, state === 'failed' ? 'failed' : 'success')
    assert.equal(fresh.fulfillment.canSubmit, state === 'failed')
  })
}

test('a delayed rejection for an expired owner cannot fail a subsequently acknowledged same-key attempt', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    order = await s.create(buyer)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  const key = crypto.randomUUID()
  let first = true
  s.override(async (path) => {
    if (path !== '/v1/redemptions' || !first) return
    first = false
    now += 46000
    await s.submit(order.id, buyer, key)
    return Response.json({ error: { code: 'invalid_credential', retryable: false } }, { status: 422 })
  })
  await s.submit(order.id, buyer, key)
  const attempt = s.db.prepare('SELECT status,remote_id FROM recharge_redemptions').get()!
  assert.equal(attempt.remote_id, 'ful_test')
  assert.equal(attempt.status, 'queued')
  assert.equal((await getOrder(s.env, order.id)).status, 'processing')
  assert.equal(s.db.prepare("SELECT count(*) n FROM order_events WHERE action='recharge-rejected'").get()!.n, 0)
})

test('a 503 Retry-After delays even a manual replay of the same recharge key', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    order = await s.create(buyer)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  const key = crypto.randomUUID(),
    writes = () => s.calls.filter((c) => c.path === '/v1/redemptions')
  s.override((path) =>
    path === '/v1/redemptions'
      ? Response.json({ error: { code: 'temporarily_unavailable', retryable: true } }, { status: 503, headers: { 'Retry-After': '60' } })
      : undefined,
  )
  await s.submit(order.id, buyer, key)
  now += 25000
  await s.submit(order.id, buyer, key)
  assert.equal(writes().length, 1)
  now += 35000
  s.override(undefined)
  assert.equal((await s.submit(order.id, buyer, key)).status, 200)
  assert.equal(writes().length, 2)
  assert.equal(writes()[1].body, writes()[0].body)
  assert.equal(writes()[1].key, writes()[0].key)
})

for (const status of ['queued', 'running'] as const) {
  test('the current ' + status + ' order vetoes a historical retry even without advice fields', async (t) => {
    const s = setup(t),
      buyer = await s.buyer(),
      order = await s.create(buyer)
    await s.query(order.id, buyer)
    s.setPayment('paid')
    await s.query(order.id, buyer)
    await s.submit(order.id, buyer)
    s.setTask('failed', true)
    s.override((p) =>
      p === '/v1/orders/ord_test' ? Response.json({ data: { ...s.remoteOrder(), fulfillment_status: status } }) : undefined,
    )
    const current = (await (await s.query(order.id, buyer)).json()).order
    const retry = await s.submit(order.id, buyer)
    assert.equal(s.calls.filter((c) => c.path === '/v1/redemptions').length, 1)
    assert.equal(retry.status, 409)
    assert.equal(current.fulfillment.canSubmit, false)
  })
}

test('an expired submitter cannot replace the task bound by its same-key successor', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    order = await s.create(buyer)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  const key = crypto.randomUUID()
  let first = true
  s.override(async (p) => {
    if (p !== '/v1/redemptions' || !first) return
    first = false
    now += 46000
    await s.submit(order.id, buyer, key)
    return Response.json({
      data: {
        ...s.redemption(),
        redemption_id: 'ful_stale',
        status: 'failed',
        retry_allowed: true,
        next_action: 'resubmit',
        progress_version: 1,
      },
    })
  })
  await s.submit(order.id, buyer, key)
  const attempt = s.db.prepare('SELECT status,remote_id FROM recharge_redemptions').get()!
  assert.equal(attempt.remote_id, 'ful_test')
  assert.equal(attempt.status, 'queued')
  assert.equal((await getOrder(s.env, order.id)).status, 'processing')
  assert.equal((await s.submit(order.id, buyer)).status, 409)
  assert.equal(new Set(s.calls.filter((c) => c.path === '/v1/redemptions').map((c) => c.key)).size, 1)
})

test('a delayed replay of a previous attempt key cannot become a fresh retry or fail as a database error', async (t) => {
  const s = setup(t),
    buyer = await s.buyer(),
    order = await s.create(buyer)
  await s.query(order.id, buyer)
  s.setPayment('paid')
  await s.query(order.id, buyer)
  const first = crypto.randomUUID(),
    second = crypto.randomUUID()
  await s.submit(order.id, buyer, first)
  s.setTask('failed', true)
  await s.query(order.id, buyer)
  s.setTask('queued')
  await s.submit(order.id, buyer, second)
  s.setTask('failed', true)
  await s.query(order.id, buyer)
  const stale = await s.submit(order.id, buyer, first)
  assert.equal(stale.status, 409)
  assert.equal(s.calls.filter((c) => c.path === '/v1/redemptions').length, 2)
  assert.equal(s.db.prepare('SELECT count(*) n FROM recharge_redemptions').get()!.n, 2)
})

for (const retain of [false, true])
  test('a stale attempt key and concurrent notice preserve the latest credentials when retain=' + retain, async (t) => {
    const s = setup(t),
      buyer = await s.buyer(),
      order = await s.create(buyer)
    s.env.CDK_ENCRYPTION_KEY = Buffer.alloc(32, 51).toString('base64')
    s.env.RECHARGE_SAVED_CREDENTIALS_ENABLED = 'true'
    await s.query(order.id, buyer)
    s.setPayment('paid')
    await s.query(order.id, buyer)
    const first = crypto.randomUUID(),
      second = crypto.randomUUID()
    await s.submit(order.id, buyer, first)
    s.setTask('failed', true)
    await s.query(order.id, buyer)
    s.setTask('queued')
    const replacement = await s.call(
      '/api/orders/' + order.id + '/fulfillment',
      {
        action: 'submit',
        key: second,
        customerConfirmedEmail: true,
        retentionConsent: 'opt-in-v1', retainCredential: true,
        credential: { mode: 'session', session },
      },
      buyer,
    )
    assert.equal(replacement.status, 200)
    s.setTask('failed', true)
    await s.query(order.id, buyer)
    assert.equal(s.db.prepare('SELECT attempt_id FROM recharge_saved_credentials').get()!.attempt_id, second)
    const batch = s.env.INTEREST_DB.batch.bind(s.env.INTEREST_DB)
    let sent = false
    s.env.INTEREST_DB.batch = async (statements) => {
      if (!sent) {
        sent = true
        await signedStatusNotice(s, 'order.paid', 'stale_key_race')
      }
      return batch(statements)
    }
    const stale = await s.call(
      '/api/orders/' + order.id + '/fulfillment',
      {
        action: 'submit',
        key: first,
        customerConfirmedEmail: true,
        retentionConsent: 'opt-in-v1', retainCredential: retain,
        credential: { mode: 'session', session },
      },
      buyer,
    )
    assert.equal(stale.status, 409)
    const writes = s.calls.filter((c) => c.path === '/v1/redemptions')
    assert.equal(writes.length, 2)
    assert.equal(s.db.prepare("SELECT count(*) n FROM order_events WHERE action='recharge-submit'").get()!.n, 2)
    assert.equal((await getOrder(s.env, order.id)).status, 'failed')
    assert.equal(s.db.prepare('SELECT attempt_id FROM recharge_saved_credentials').get()!.attempt_id, second)
  })
