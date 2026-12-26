import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from '../worker/platform.ts'
import { scheduleSecurityEvent } from '../worker/security-events.ts'
import { customerFixture } from './customer-fixture.ts'

const origin = 'https://shop.example.invalid'
async function emit(env: Env, path: string, status: number, method = 'POST', ip = '192.0.2.17') {
  const tasks: Promise<unknown>[] = []
  scheduleSecurityEvent(new Request(origin + path, { method, headers: { 'CF-Connecting-IP': ip } }),
    new Response(null, { status }), env, { waitUntil: p => tasks.push(p) })
  await Promise.all(tasks)
  return tasks.length
}

test('security events classify login attempts, code failures, access denials and administrative changes', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  const partner = crypto.randomUUID()
  const cases = [
    ['POST', '/api/admin/login', 200, 'login', 'admin'],
    ['POST', '/api/admin/login', 401, 'login', 'guest'],
    ['POST', '/api/admin/login/email-code', 400, 'denied', 'guest'],
    ['POST', '/api/admin/login/email-code', 429, 'limited', 'unknown'],
    ['POST', '/api/admin/login', 503, 'failure', 'unknown'],
    ['POST', '/api/partner/auth/verify', 200, 'login', 'partner'],
    ['POST', '/api/partner/auth/verify', 401, 'login', 'guest'],
    ['POST', '/api/partner/auth/send', 503, 'failure', 'unknown'],
    ['GET', '/api/admin/security', 401, 'denied', 'guest'],
    ['GET', '/api/admin/overview', 403, 'denied', 'guest'],
    ['POST', '/api/admin/branding', 200, 'change', 'admin'],
    ['POST', '/api/admin/partners', 201, 'change', 'admin'],
    ['POST', '/api/admin/partners/' + partner, 200, 'change', 'admin'],
    ['POST', '/api/admin/partners/' + partner + '/invitation', 200, 'change', 'admin'],
  ] as const
  for (const [method, path, status] of cases) await emit(env, path, status, method)
  const rows = db.prepare('SELECT method,route,status,kind,role FROM security_events ORDER BY rowid').all()
  assert.deepEqual(rows.map(r => [r.method, r.route, r.status, r.kind, r.role]),
    cases.map(([method, path, ...rest]) => [method, path.replace(partner, ':id'), ...rest]))
})

test('security records use isolated source tags and fixed routes without consuming request or response data', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  const path = '/api/admin/plans/private-id?email=private@example.invalid'
  const request = new Request(origin + path, {
    method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.17', cookie: 'private-cookie' }, body: 'private-body',
  })
  const response = new Response('private-response')
  const tasks: Promise<unknown>[] = []
  scheduleSecurityEvent(request, response, env, { waitUntil: p => tasks.push(p) })
  await Promise.all(tasks)
  assert.equal(await request.text(), 'private-body')
  assert.equal(await response.text(), 'private-response')
  await emit(env, '/api/admin/login', 200)
  await emit(env, '/api/admin/login', 200, 'POST', '192.0.2.18')
  await emit({ ...env, PARTNER_AUTH_SECRET: 'a'.repeat(32) }, '/api/admin/login', 200)
  await emit({ ...env, PARTNER_AUTH_SECRET: undefined }, '/api/admin/login', 200)
  const rows = db.prepare('SELECT * FROM security_events ORDER BY rowid').all()
  assert.equal(rows.length, 5)
  assert.equal(rows[0].route, '/api/admin/plans/:id')
  assert.doesNotMatch(JSON.stringify(rows), /private|example\.invalid|192\.0\.2\.|local-fixture/)
  for (const row of rows) assert.match(String(row.source), /^[a-f0-9]{16}$/)
  assert.equal(rows[0].source, rows[1].source)
  assert.equal(new Set(rows.map(r => r.source)).size, 4)
  assert.equal(rows[4].source, '0000000000000000')
})

test('successful reads, polling, unmapped routes and all transaction paths bypass audit writes', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  for (const path of ['/api/admin/security', '/api/admin/plans', '/api/admin/overview', '/api/admin/session', '/api/partner/auth/session']) {
    assert.equal(await emit(env, path, 200, 'GET'), 0)
  }
  assert.equal(await emit(env, '/api/admin/session', 401, 'GET'), 0)
  assert.equal(await emit(env, '/api/admin/login/email-code', 200), 0)
  for (const path of ['/api/orders', '/api/orders/id/payment', '/api/payments/notify/alipay', '/api/recharge/webhook',
    '/api/admin/orders/id/delivery', '/api/admin/refunds', '/api/admin/inventory/orders/id', '/api/admin/unknown',
    '/api/admin/partners/' + crypto.randomUUID() + '/orders', '/api/admin/plans/one/anything', '/api/admin/login/anything']) {
    for (const status of [200, 401, 429, 503]) assert.equal(await emit(env, path, status), 0)
  }
  assert.equal(db.prepare('SELECT COUNT(*) n FROM security_events').get()?.n, 0)
})

test('security events aggregate by aligned window and preserve the latest time even for late writes', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  const span = 15 * 60000
  const start = Math.floor(Date.now() / span) * span
  let now = start + span - 1
  t.mock.method(Date, 'now', () => now)
  await emit(env, '/api/admin/login', 200)
  now = start + 1
  await emit(env, '/api/admin/login', 200)
  now = start + span
  await emit(env, '/api/admin/login', 200)
  const rows = db.prepare('SELECT window_start,last_at,hits FROM security_events ORDER BY window_start').all()
  assert.deepEqual(rows.map(r => [r.window_start, r.last_at, r.hits]),
    [[start, start + span - 1, 2], [start + span, start + span, 1]])
})

test('audit scheduling and database failures do not affect application responses', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  db.exec('DROP TABLE security_events')
  assert.equal(await emit(env, '/api/admin/login', 200), 1)
  const req = new Request(origin + '/api/admin/login', { method: 'POST' })
  const response = new Response('unchanged')
  scheduleSecurityEvent(req, response, env)
  scheduleSecurityEvent(req, response, env, { waitUntil() { throw new Error('context closed') } })
  assert.equal(await response.text(), 'unchanged')
})

test('failed-request sampling is bounded per source and isolate, without suppressing successful logins', async t => {
  const { db, env } = await customerFixture()
  t.after(() => db.close())
  let now = Date.now() + 60000
  t.mock.method(Date, 'now', () => now)
  for (let i = 0; i < 5; i++) {
    for (let n = 0; n < 31; n++) await emit(env, '/api/admin/login', 429, 'POST', '192.0.2.' + (i + 1))
  }
  const counts = () => db.prepare("SELECT SUM(hits) n, MAX(hits) peak FROM security_events WHERE kind='limited'").get()!
  assert.equal(counts().n, 120)
  assert.equal(counts().peak, 30)
  await emit(env, '/api/admin/login', 200)
  assert.equal(db.prepare("SELECT hits FROM security_events WHERE role='admin'").get()?.hits, 1)
  now += 60000
  await emit(env, '/api/admin/login', 429)
  assert.equal(counts().n, 121)
})
