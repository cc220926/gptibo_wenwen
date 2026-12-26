import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/storefront-entry.ts'
import { customerFixture } from './customer-fixture.ts'

const origin = 'https://shop.example.invalid'
const path = '/api/admin/security'
const day = 86_400_000

test('security page only serves admins and filters aggregated redacted events without disclosing identity', async t => {
  const { db, env, admin, agent } = await customerFixture()
  t.after(() => db.close())
  const tasks: Promise<unknown>[] = []
  const get = (query = '', cookie = admin) => worker.fetch(new Request(origin + path + query, {
    headers: { cookie, 'CF-Connecting-IP': '192.0.2.3' },
  }), env, { waitUntil(p) { tasks.push(p) } })
  assert.equal((await get('', '')).status, 401)
  assert.equal((await get('?private=hidden', (await agent('shop')).cookie)).status, 401)
  await Promise.all(tasks)
  const response = await get()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const report = await response.json()
  assert.equal(report.enabled, true)
  assert.equal(report.retentionDays, 30)
  assert.deepEqual(report.alerts, { enabled: false, pending: 0, failed: 0, lastSent: null })
  assert.equal(report.events.reduce((total: number, row: {count: number}) => total + row.count, 0), 2)
  assert.equal(report.events[0].kind, 'denied')
  const source = report.events[0].ip
  assert.match(source, /^[0-9a-f]{16}$/)
  assert.doesNotMatch(JSON.stringify(report), /192\.0\.2|hidden|@|__Host|session|token|cookie/)
  assert.deepEqual((await (await get('?days=1&kind=denied&source=' + source)).json()).events, report.events)
  assert.deepEqual((await (await get('?source=0000000000000000')).json()).events, [])
  assert.deepEqual((await (await get('?kind=login')).json()).events, [])
  for (const q of ['?days=365', '?kind=bad', '?source=192.0.2.3']) assert.equal((await get(q)).status, 400)
  assert.equal(tasks.length, 2)
})

test('security report limits to 200 latest groups and shows global delivery health independently of filters', async t => {
  const { env, db, admin, request } = await customerFixture()
  t.after(() => db.close())
  const now = Date.now()
  Object.assign(env, { SECURITY_ALERT_EMAIL_ENABLED: 'true', RESEND_FROM: 'ops@example.invalid', RESEND_API_KEY: 'test-only' })
  const seed = db.prepare(`INSERT INTO security_events(id,last_at,window_start,kind,source,route,method,status,role)
    VALUES(?,?,?,'login','1234567890abcdef','/api/admin/login','POST',200,'admin')`)
  for (let i = 0; i < 210; i++) {
    const at = now - 1000 - i * 900000
    seed.run('row' + i, at, at - at % 900000)
  }
  seed.run('expired', now - 31 * day, now - 31 * day)
  const alert = db.prepare('INSERT INTO security_alerts(window_start,event_count,attempts,sent_at) VALUES(?,10,?,?)')
  alert.run(now - day, 1, now - day)
  alert.run(now - 900000, 1, null)
  alert.run(now - 1800000, 5, null)
  alert.run(now - 2 * day, 1, null)
  const get = async (query: string) => (await request(path + query, undefined, admin)).json()
  const report = await get('?days=30')
  assert.equal(report.events.length, 200)
  assert.equal(report.events[0].id, 'row0')
  assert.equal(report.events.at(-1).id, 'row199')
  assert.equal((await get('?days=1')).events.length, 96)
  assert.deepEqual((await get('?kind=failure')).alerts, { enabled: true, pending: 1, failed: 2, lastSent: now - day })
})

test('audit storage outage cannot change the order response, server pricing, replay or demo payment', async t => {
  const { env, db } = await customerFixture()
  t.after(() => db.close())
  db.exec('DROP TABLE security_alerts; DROP TABLE security_events')
  const tasks: Promise<unknown>[] = []
  const ctx = { waitUntil(p: Promise<unknown>) { tasks.push(p) } }
  const post = (route: string, data: object, cookie = '') => worker.fetch(new Request(origin + route, {
    method: 'POST', headers: { cookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }), env, ctx)
  const denied = await worker.fetch(new Request(origin + path), env, ctx)
  assert.equal(denied.status, 401)
  assert.equal(tasks.length, 1)
  await Promise.all(tasks)
  const cookie = (await post('/api/orders/client', {})).headers.get('set-cookie')!.split(';')[0]
  const data = { plan: 'plus', email: 'buyer@example.test', expectedPrice: 13900, key: crypto.randomUUID() }
  const created = await post('/api/orders', data, cookie)
  assert.equal(created.status, 201)
  const { order } = await created.json()
  const repeat = await post('/api/orders', data, cookie)
  assert.equal((await repeat.json()).order.id, order.id)
  assert.deepEqual({ ...db.prepare('SELECT count(*) AS n, MAX(price_cents) AS price FROM orders').get() }, { n: 1, price: 13900 })
  assert.equal((await post('/api/orders/' + order.id + '/demo-actions', { action: 'pay', version: 0 }, cookie)).status, 200)
  assert.equal(tasks.length, 1)
})
