import test from 'node:test'
import assert from 'node:assert/strict'
import { customerFixture } from './customer-fixture.ts'
import { runSecurityAlerts, securityEmailReady, securityAlertLifetimeMs } from '../worker/security-alerts.ts'

const now = Date.UTC(2026, 0, 1, 16)
const minute = 60_000
const quarter = 15 * minute

async function fixture(t: Parameters<Parameters<typeof test>[1]>[0]) {
  const { env, db } = await customerFixture()
  t.after(() => db.close())
  Object.assign(env, {
    SECURITY_ALERT_EMAIL_ENABLED: 'true', OPS_NOTIFY_EMAIL: 'false',
    RESEND_FROM: 'Store <security@example.test>', RESEND_API_KEY: 'fixture-only',
  })
  const calls: { url: string; body: string; key: string | null }[] = []
  let failing = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body), key: new Headers(init.headers).get('Idempotency-Key') })
    return failing ? new Response('provider unavailable', { status: 503 }) : Response.json({ id: 'alert_example' })
  })
  const add = (kind: string, status: number, hits: number, start = now - quarter) =>
    db.prepare(`INSERT INTO security_events(id,window_start,last_at,kind,source,route,method,status,role,hits)
      VALUES (?,?,?,?,'1234abcd1234abcd','/api/admin/login','POST',?,'guest',?)
      ON CONFLICT(window_start,kind,source,route,method,status,role) DO UPDATE SET hits=hits+excluded.hits`)
      .run(crypto.randomUUID(), start, start, kind, status, hits)
  return { db, env, add, calls, fail: () => { failing = true }, run: (at = now) => runSecurityAlerts(env, at) }
}

test('security mail requires its own switch and valid sender and recipient, retention runs even when off', async t => {
  const { db, env, add, calls, run } = await fixture(t)
  assert.equal(securityEmailReady(env), true)
  for (const override of [
    { SECURITY_ALERT_EMAIL_ENABLED: '1' }, { RESEND_API_KEY: '' }, { RESEND_FROM: 'bad' },
    { ADMIN_EMAIL: 'broken' }, { RESEND_FROM: 'sender@example.test\nother' },
  ]) assert.equal(securityEmailReady({ ...env, ...override }), false)
  const cutoff = now - 30 * 24 * 60 * minute
  add('denied', 403, 10, cutoff - quarter)
  add('denied', 403, 10, cutoff)
  add('denied', 403, 10)
  db.prepare('INSERT INTO security_alerts(window_start,event_count) VALUES (?,10)').run(cutoff - quarter)
  delete env.SECURITY_ALERT_EMAIL_ENABLED
  env.OPS_NOTIFY_EMAIL = 'true'
  await run()
  assert.equal(db.prepare('SELECT COUNT(*) n FROM security_events').get()!.n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM security_alerts').get()!.n, 0)
  assert.equal(calls.length, 0)
})

test('security mail aggregates closed windows, redacts event data and claims once under concurrent ticks', async t => {
  const { add, calls, run } = await fixture(t)
  add('login', 200, 20)
  add('login', 401, 3)
  add('limited', 429, 4)
  add('denied', 403, 2)
  add('failure', 503, 4)
  add('failure', 503, 5, now)
  add('failure', 503, 5, now - 3 * quarter)
  await run()
  assert.equal(calls.length, 0)
  add('denied', 403, 1)
  await Promise.all([run(), run()])
  await run(now + 5 * minute)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  const mail = JSON.parse(calls[0].body)
  assert.deepEqual(mail.to, ['admin@example.invalid'])
  assert.match(mail.text, /北京时间 2026-01-01 23:45 至 2026-01-02 00:00，.*14 次/)
  assert.doesNotMatch(calls[0].body, /1234abcd1234abcd|admin\/login|guest|fixture-only/)
  await run(now + quarter)
  assert.equal(calls.length, 2)
  assert.match(JSON.parse(calls[1].body).text, /5 次/)
  assert.ok(calls[0].key)
  assert.notEqual(calls[1].key, calls[0].key)
})

test('security email retries a frozen summary with backoff and stops after five attempts', async t => {
  const { add, calls, fail, run } = await fixture(t)
  add('failure', 500, 5)
  fail()
  let at = now
  await assert.rejects(run(at), /delivery failed/)
  add('limited', 429, 13)
  for (const delay of [5, 10, 20, 40]) {
    at += delay * minute
    await run(at - 1)
    await assert.rejects(run(at), /delivery failed/)
  }
  await run(at + 90 * minute)
  assert.equal(calls.length, 5)
  for (const call of calls) assert.deepEqual(call, calls[0])
})

test('a security tick sends at most one window and never sends expired pending alerts', async t => {
  const { db, calls, run } = await fixture(t)
  const queue = db.prepare('INSERT INTO security_alerts(window_start,event_count) VALUES (?,?)')
  queue.run(now - securityAlertLifetimeMs - quarter, 99)
  queue.run(now - 2 * quarter, 10)
  queue.run(now - quarter, 20)
  await run()
  assert.equal(calls.length, 1)
  await run(now + 5 * minute)
  await run(now + 10 * minute)
  assert.equal(calls.length, 2)
  for (const call of calls) assert.doesNotMatch(call.body, /99 次/)
})
