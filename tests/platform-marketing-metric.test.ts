import assert from 'node:assert/strict'
import test from 'node:test'
import { customerFixture } from './customer-fixture.ts'

const endpoint = '/api/admin/marketing-metric'

test('custom storefront metric is admin-only, validated, versioned and audited', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const initial = { enabled: false, displayText: '活动展示数：{count}', displayCount: 0, baseCount: 0,
    newCompletedCount: 0, automatic: false, autoCountSince: null, version: 0 }
  assert.deepEqual(await (await s.request(endpoint, undefined, s.admin)).json(), initial)
  assert.equal((await s.request(endpoint)).status, 401)
  const update = { enabled: true, displayText: '活动展示数：{count}', displayCount: 12, version: 0 }
  assert.equal((await s.request(endpoint, update)).status, 401)
  assert.equal((await s.request(endpoint, update, s.admin, 'https://other.example.invalid')).status, 403)
  for (const invalid of [
    { ...update, enabled: 1 }, { ...update, displayText: '活动展示数' },
    { ...update, displayText: '{count} {count}' }, { ...update, displayText: '<b>{count}</b>' },
    { ...update, displayText: 'x'.repeat(121) + '{count}' },
    { ...update, displayCount: -1 }, { ...update, displayCount: 1.5 },
    { ...update, displayCount: 1000000 }, { ...update, displayCount: '12' },
    { ...update, automatic: 'yes' },
    { ...update, version: -1 },
  ]) assert.equal((await s.request(endpoint, invalid, s.admin)).status, 400)
  assert.deepEqual(await (await s.request(endpoint, undefined, s.admin)).json(), initial)
  const saved = await s.request(endpoint, update, s.admin)
  assert.equal(saved.status, 200, await saved.clone().text())
  assert.deepEqual(await saved.json(), { ...update, baseCount: 12, newCompletedCount: 0, automatic: false, autoCountSince: null, version: 1 })
  assert.equal((await s.request(endpoint, update, s.admin)).status, 409)
  assert.equal(s.db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action='platform-marketing-metric'").get()!.n, 1)
})

test('automatic total starts at the configured base and counts only new eligible successful ChatGPT orders', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const template = { enabled: true, displayText: '历史记录及新增完成订单 {count} 单', displayCount: 476 }
  const enabled = await (await s.request(endpoint, { ...template, automatic: true, version: 0 }, s.admin)).json()
  assert.equal(enabled.baseCount, 476)
  assert.equal(enabled.displayCount, 476)
  assert.equal(enabled.newCompletedCount, 0)
  assert.equal(enabled.automatic, true)
  assert.ok(enabled.autoCountSince > 0)
  const since = enabled.autoCountSince as number
  const insert = (name: string, options: { createdAt?: number; plan?: string; status?: string; payment?: string; refund?: number; hold?: number; test?: number; partnerId?: string } = {}) => {
    const id = crypto.randomUUID()
    s.db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,mode,payment_status,status,created_at,updated_at,last_event_id,refunded_cents,refund_hold,is_test,partner_id)
      VALUES (?,?,?,?,?,13900,'live',?,?,?,?,?,?,?,?,?)`).run(id, name, id, options.plan ?? 'plus', 'Plus', options.payment ?? 'paid', options.status ?? 'success', options.createdAt ?? since + 1, since + 1, id, options.refund ?? 0, options.hold ?? 0, options.test ?? 0, options.partnerId ?? null)
    return id
  }
  let clock = since
  t.mock.method(Date, 'now', () => clock)
  insert('old-success', { createdAt: since - 1 })
  const pending = insert('new-pending', { status: 'pending', payment: 'unpaid' })
  insert('new-failed', { status: 'failed' })
  insert('new-other-product', { plan: 'codex-sms-once' })
  insert('new-refunded', { refund: 13900 })
  insert('new-hold', { hold: 1 })
  insert('new-test', { test: 1 })
  const partner = await s.agent('independent-shop')
  insert('partner-success', { partnerId: partner.id })
  const publicCount = async (slug?: string) => (await (await s.request('/api/catalog' + (slug ? '?partner=' + slug : ''))).json()).marketingMetric?.displayCount
  assert.equal(await publicCount(), 476)
  assert.equal(await publicCount(partner.id.slice(0, 6)), 476)
  s.db.prepare("UPDATE orders SET status='success',payment_status='paid' WHERE id=?").run(pending)
  clock += 119_999
  assert.equal(await publicCount(), 476)
  assert.equal(await publicCount(partner.id.slice(0, 6)), 476)
  const current = await (await s.request(endpoint, undefined, s.admin)).json()
  assert.equal(current.baseCount, 476)
  assert.equal(current.newCompletedCount, 1)
  assert.equal(current.displayCount, 477)
  clock += 1
  assert.equal(await publicCount(), 477)
  assert.equal(await publicCount(partner.id.slice(0, 6)), 477)
  const edited = await (await s.request(endpoint, { ...template, displayText: '累计完成 {count} 单', version: 1 }, s.admin)).json()
  assert.equal(edited.automatic, true)
  assert.equal(edited.autoCountSince, since)
  assert.equal(edited.displayCount, 477)
  s.env.ORDER_TESTING_ENABLED = 'false'
  const detailSales = async () => (await (await s.request('/api/chatgpt-sales')).json()).total
  const beforeStop = await detailSales()
  assert.equal(beforeStop, 479)
  const stopped = await (await s.request(endpoint, { ...template, automatic: false, displayCount: 477, version: 2 }, s.admin)).json()
  assert.equal(stopped.displayCount, 477)
  assert.equal(stopped.autoCountSince, null)
  assert.equal(await detailSales(), beforeStop)
  assert.equal(stopped.baseCount, 476)
  insert('after-stop', { createdAt: Date.now() })
  assert.equal((await (await s.request('/api/catalog')).json()).marketingMetric.displayCount, 477)
  const restarted = await (await s.request(endpoint, { ...template, baseCount: 476, automatic: true, version: 3 }, s.admin)).json()
  assert.equal(restarted.displayCount, 477)
  insert('after-restart', { createdAt: restarted.autoCountSince + 1 })
  const stoppedAgain = await (await s.request(endpoint, { ...template, baseCount: 476, automatic: false, version: 4 }, s.admin)).json()
  assert.equal(stoppedAgain.displayCount, 478)
  assert.equal(stoppedAgain.baseCount, 476)
  const adjusted = await (await s.request(endpoint, { ...template, displayCount: 500, baseCount: 500, version: 5 }, s.admin)).json()
  assert.equal(adjusted.displayCount, 500)
  assert.equal(await detailSales(), beforeStop + 24)
})

test('public catalogs share platform metric settings, disabled by default', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  assert.deepEqual((await (await s.request('/api/catalog')).json()).marketingMetric, { enabled: false, displayText: '活动展示数：{count}', displayCount: 0 })
  const partner = await s.agent('independent-shop')
  const slug = String(s.db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id)!.slug)
  const catalog = async (slug?: string) => (await (await s.request('/api/catalog' + (slug ? '?partner=' + slug : ''))).json()).marketingMetric
  assert.deepEqual(await catalog(slug), await catalog())
  const update = { enabled: true, displayText: '活动展示数：{count}', displayCount: 12, version: 0 }
  assert.equal((await s.request(endpoint, update, s.admin)).status, 200)
  assert.deepEqual((await (await s.request('/api/catalog')).json()).marketingMetric, { enabled: true, displayText: '活动展示数：{count}', displayCount: 12 })
  assert.deepEqual(await catalog(slug), await catalog())
})

test('ChatGPT detail sales add the raw admin base to all qualifying paid platform orders', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const path = '/api/chatgpt-sales'
  const partner = await s.agent('partner shop')
  const now = Date.now()
  let clock = now
  t.mock.method(Date, 'now', () => clock)
  s.env.ORDER_TESTING_ENABLED = 'false'
  const read = async () => {
    const response = await s.request(path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    return response.json()
  }
  assert.deepEqual(await read(), { total: null })
  const seed = (id: string, options: { createdAt?: number; plan?: string; mode?: string; payment?: string; status?: string; refund?: number; hold?: number; test?: number; partnerId?: string } = {}) =>
    s.db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,mode,payment_status,status,created_at,updated_at,last_event_id,refunded_cents,refund_hold,is_test,partner_id)
      VALUES (?,?,?,?,?,13900,?,?,?,?,?,?,?,?,?,?)`).run(id, 'owner', id, options.plan ?? 'plus', 'Plus', options.mode ?? 'live', options.payment ?? 'paid', options.status ?? 'success', options.createdAt ?? now + 1, now + 1, id, options.refund ?? 0, options.hold ?? 0, options.test ?? 0, options.partnerId ?? null)
  seed('before-auto', { createdAt: now - 1 })
  seed('paid-waiting', { status: 'session' })
  seed('paid-partial', { refund: 1000 })
  seed('upstream-partial')
  seed('upstream-full')
  seed('upstream-hold')
  seed('unpaid', { payment: 'unpaid', status: 'pending' })
  seed('cancelled', { status: 'cancelled' })
  seed('local-full', { refund: 13900 })
  seed('refund-hold', { hold: 1 })
  seed('test', { test: 1 })
  seed('demo', { mode: 'demo', payment: 'simulated' })
  seed('other-product', { plan: 'codex-credits-500' })
  seed('partner', { partnerId: partner.id })
  const upstream = s.db.prepare(`INSERT INTO recharge_orders(order_id,account,product_code,collection_mode,create_body,updated_at,refunded_cents,financial_hold)
    VALUES (?,'fixture','plus','platform_collect','{}',?,?,?)`)
  upstream.run('upstream-partial', now, 1000, 0)
  upstream.run('upstream-full', now, 13900, 0)
  upstream.run('upstream-hold', now, 0, 1)

  s.db.prepare('UPDATE platform_marketing_metric SET enabled=1,display_count=476,auto_count_since=? WHERE id=1').run(now)
  assert.deepEqual(await read(), { total: 480 })
  s.db.exec('UPDATE platform_marketing_metric SET display_count=500,auto_count_since=NULL WHERE id=1')
  assert.deepEqual(await read(), { total: 504 })
  seed('new-capture')
  assert.deepEqual(await read(), { total: 504 })
  clock += 60_000
  assert.deepEqual(await read(), { total: 505 })
  s.db.exec(`UPDATE platform_product_visibility SET hidden_product_ids='["chatgpt"]' WHERE id=1`)
  assert.deepEqual(await read(), { total: null })
  s.env.ORDER_TESTING_ENABLED = 'true'
  t.mock.method(s.env.INTEREST_DB, 'prepare', () => { throw new Error('Database unavailable') })
  assert.deepEqual(await read(), { total: null })
  s.env.ORDER_TESTING_ENABLED = 'false'
  assert.equal((await s.request(path)).status, 503)
  assert.equal((await s.request(path, {})).status, 405)
})
