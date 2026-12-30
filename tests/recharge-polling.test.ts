import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import type { Env, Value } from '../worker/platform.ts'
import * as client from '../worker/recharge/client.ts'

const order = '/orders/QF_1'
const refund = '/refunds/rf_1'

function setup(t: TestContext) {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const migrate = (name: string) => db.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'))
  migrate('0044_recharge_api_read_backoff.sql')
  db.prepare('INSERT INTO recharge_api_reads VALUES (?,?,?)').run('https://recharge.example.invalid:account', '/orders/legacy', now + 12000)
  migrate('0077_recharge_poll_stop.sql')
  const env = {
    RECHARGE_PARTNER_ID: 'account', RECHARGE_KEY_ID: 'key', RECHARGE_CLIENT_SECRET: 'test-only',
    INTEREST_DB: {
      prepare(sql: string) {
        const stmt = db.prepare(sql)
        return { bind(...values: Value[]) { return { first: async () => stmt.get(...values), run: async () => stmt.run(...values) } } }
      },
    },
  } as unknown as Env
  const calls: string[] = []
  let reply = () => Response.json({ data: { order_id: 'QF_1' } })
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(options.method + ' ' + new URL(url).pathname)
    return reply()
  })
  return { db, env, calls, send: (fn: () => Response) => { reply = fn }, tick: (seconds: number) => { now += seconds * 1000 } }
}
const deferred = (seconds: number) => (e: unknown) => e instanceof client.RechargeReadDeferred && e.retryAfter === seconds
const stopped = (e: unknown) => e instanceof client.RechargeReadDeferred && e.pollStop && !e.retryable

test('migration keeps existing deadlines and does not mark them as stops', async t => {
  const s = setup(t)
  await assert.rejects(client.request(s.env, '/orders/legacy'), deferred(12))
  s.tick(12)
  await client.request(s.env, '/orders/legacy')
  assert.equal(s.calls.length, 1)
})

for (const [where, response] of [
  ['header', () => Response.json({ data: {} }, { headers: { 'X-Poll-Stop': 'true', 'X-Poll-After': '15' } })],
  ['meta', () => Response.json({ data: {}, meta: { poll_stop: true, poll_after: 15 } }, { headers: { 'X-Poll-Stop': 'false' } })],
  ['data', () => Response.json({ data: { poll_stop: true, poll_after: 15 }, meta: { poll_stop: false } })],
] as const) {
  test('200 ' + where + ' stops across key rotation until a new event, without blocking other resources', async t => {
    const s = setup(t)
    s.send(response)
    await client.request(s.env, order)
    s.tick(16)
    await assert.rejects(client.request({ ...s.env, RECHARGE_KEY_ID: 'rotated' }, order), stopped)
    await client.request(s.env, refund)
    await client.request({ ...s.env, RECHARGE_PARTNER_ID: 'other' }, order)
    assert.equal(s.calls.length, 3)
    s.send(() => Response.json({ data: { order_id: 'QF_1' }, meta: { poll_stop: false, poll_after: 10 } }))
    await client.readResource(s.env, order, 'event')
    assert.equal(await client.pollStopped(s.env, order), false)
    assert.equal(await client.pollStopped(s.env, refund), true)
    await assert.rejects(client.request(s.env, order), deferred(10))
    s.tick(10)
    await client.request(s.env, order)
    assert.equal(s.calls.length, 5)
  })
}

test('429 stop wins over all timing hints, including after the manual window opens', async t => {
  const s = setup(t)
  s.send(() => Response.json({
    error: { code: 'api_poll_too_frequent', retryable: true, poll_stop: true, poll_after: 300, retry_after: 296 },
    meta: { poll_after: 250, retry_after: 299 },
  }, { status: 429, headers: { 'Retry-After': '90', 'X-Poll-After': '100' } }))
  await assert.rejects(client.request(s.env, order), e => e instanceof client.RechargeError && e.pollStop && !e.retryable && e.retryAfter === 300)
  s.tick(299)
  for (const intent of ['event', 'manual', 'operation'] as const) await assert.rejects(client.readResource(s.env, order, intent), deferred(1))
  s.tick(1)
  await assert.rejects(client.request(s.env, order), stopped)
  assert.equal(s.calls.length, 1)
  s.send(() => Response.json({ data: { order_id: 'QF_1' } }))
  await client.readResource(s.env, order, 'manual')
  await assert.rejects(client.request(s.env, order), stopped)
  assert.equal(s.calls.length, 2)
})

test('non-retryable errors, explicit stop and malformed 429 with header stop persist', async t => {
  const s = setup(t)
  const cases = [
    () => Response.json({ error: { code: 'api_history_poll_too_frequent', retryable: false } }, { status: 429 }),
    () => Response.json({ error: { retryable: false } }, { status: 503 }),
    () => Response.json({ error: { retryable: true }, meta: { poll_stop: true } }, { status: 429 }),
    () => new Response('{', { status: 429, headers: { 'X-Poll-Stop': 'true' } }),
  ]
  for (const [i, send] of cases.entries()) {
    const path = '/redemptions/task' + i
    s.send(send)
    await assert.rejects(client.request(s.env, path), e => e instanceof client.RechargeError && !e.retryable && e.pollStop)
    s.tick(86400)
    await assert.rejects(client.request(s.env, path), stopped)
  }
  assert.equal(s.calls.length, cases.length)
})

test('429 without stop uses longest valid wait across headers, error, meta and local backoff', async t => {
  const s = setup(t)
  for (const [expected, headers, error, meta] of [
    [23, { 'Retry-After': '23' }, {}, {}],
    [20, { 'Retry-After': '3', 'X-Poll-After': '20' }, { retry_after: 7 }, { poll_after: 9 }],
    [40, { 'Retry-After': '30' }, { retry_after: 40 }, { poll_after: 29 }],
    [55, { 'Retry-After': '30' }, { poll_after: 40 }, { retry_after: 55 }],
    [5, { 'Retry-After': '2' }, { poll_after: -1 }, { retry_after: 'not seconds' }],
  ] as const) {
    s.send(() => Response.json({ error: { ...error, code: 'rate_limited' }, meta }, { status: 429, headers }))
    await assert.rejects(client.request(s.env, order), e => e instanceof client.RechargeError && e.retryable && e.retryAfter === expected)
    s.tick(expected - 1)
    await assert.rejects(client.request(s.env, order), deferred(1))
    s.tick(1)
  }
  assert.equal(s.calls.length, 5)
})

for (const endpoint of ['/orders/QF_1/refunds', '/refund-applications', '/redemptions']) {
  test(endpoint + ' successful write opens the original order, not an unrelated stop', async t => {
    const s = setup(t)
    s.send(() => Response.json({ data: {}, meta: { poll_stop: true, poll_after: 300 } }))
    await client.request(s.env, order)
    await client.request(s.env, '/orders/other')
    s.send(() => Response.json({ data: { order_id: 'QF_1', ...(
      endpoint === '/redemptions' ? { redemption_id: 'task_1' } : { refund_id: 'rf_1' }
    ) }, meta: { poll_stop: true, poll_after: 300 } }, { status: 202 }))
    await client.request(s.env, endpoint, JSON.stringify({ order_id: 'QF_1' }), 'test-business-write')
    s.send(() => Response.json({ data: { order_id: 'QF_1' } }))
    await client.request(s.env, order)
    await assert.rejects(client.request(s.env, '/orders/other'), stopped)
    await assert.rejects(client.request(s.env, endpoint === '/redemptions' ? '/redemptions/task_1' : refund), stopped)
    assert.equal(s.calls.length, 4)
  })
}

test('payment-code retrieval cannot inadvertently resume a stopped order', async t => {
  const s = setup(t)
  s.send(() => Response.json({ data: { order_id: 'QF_1' }, meta: { poll_stop: true } }))
  await client.request(s.env, order)
  s.send(() => Response.json({ data: { order_id: 'QF_1' } }))
  await client.request(s.env, order + '/payment-code', '{}', 'payment-code-key')
  s.tick(3600)
  await assert.rejects(client.request(s.env, order), stopped)
  assert.equal(s.calls.length, 2)
})

test('409 already refunded exposes only a safe original refund ID, never retries or reopens the order', async t => {
  const s = setup(t)
  s.send(() => Response.json({ data: { order_id: 'QF_1', poll_stop: true } }))
  await client.request(s.env, order)
  for (const [code, id, expected] of [
    ['order_already_refunded', 'rf_1', 'rf_1'],
    ['order_already_refunded', '../other', null],
    ['order_already_refunded', 'x'.repeat(129), null],
    ['idempotency_conflict', 'rf_1', null],
  ]) {
    s.send(() => Response.json({ error: { code, retryable: false, existing_refund_id: id, message: 'private test' } }, { status: 409 }))
    await assert.rejects(client.request(s.env, '/refund-applications', '{"order_id":"QF_1"}', 'same-request'), e =>
      e instanceof client.RechargeError && !e.retryable && e.existingRefundId === expected && !JSON.stringify(e).includes('private test'))
  }
  await assert.rejects(client.request(s.env, order), stopped)
  assert.equal(s.calls.length, 5)
})
