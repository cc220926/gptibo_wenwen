import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, type Context } from './recharge-fixture.ts'

const plan = 'codex-credits-1000'
const url = '/api/admin/plans/' + plan
const price = 40123
async function fixture(t: Context) {
  const s = setup(t), admin = await s.login(), buyer = await s.buyer()
  s.partner()
  s.env.PARTNER_PRODUCT_IDS = 'chatgpt,codex-credits'
  s.env.RECHARGE_CODEX_PRODUCT_MAP = JSON.stringify({ [plan]: 'chatgpt_codex_1000_cdk' })
  Object.assign(s.products[0], { product_code: 'chatgpt_codex_1000_cdk', product_type: 'credit', credits_quantity: 1000, supply_price: '312.95' })
  const save = (priceCents: unknown, enabled = false, version = -1) =>
    s.call(url, { priceCents, enabled, version, note: '调整点数报价' }, admin)
  const row = () => s.db.prepare('SELECT * FROM catalog_plans WHERE id=?').get(plan)
  return { ...s, admin, buyer, save, row }
}

test('only an administrator can initialize the 1000 pack with a valid price, once', async t => {
  const s = await fixture(t)
  const data = { priceCents: price, version: -1, enabled: false, note: '首次定价' }
  assert.equal((await s.call(url, data, s.buyer)).status, 401)
  assert.equal((await s.call('/api/admin/plans/codex-credits-150', data, s.admin)).status, 404)
  for (const invalid of [undefined, null, 0, -1, 0.5, '40123', 10000001]) {
    assert.equal((await s.save(invalid, true)).status, 400)
  }
  assert.equal(s.row(), undefined)
  assert.equal(s.calls.length, 0)
  const existing = () => s.db.prepare('SELECT * FROM catalog_plans WHERE id<>? ORDER BY id').all(plan)
  const original = existing()
  const results = await Promise.all([s.save(price), s.save(price + 1)])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  const first = s.row()!
  assert.equal(first.enabled, 0)
  assert.equal(first.version, 0)
  assert.equal(first.price_cents, results[0].ok ? price : price + 1)
  assert.equal((await s.save(50000, true)).status, 409)
  assert.deepEqual(s.row(), first)
  assert.deepEqual(existing(), original)
  assert.equal(s.db.prepare("SELECT count(*) n FROM admin_audit WHERE action='plan-update' AND target_id=?").get(plan)!.n, 1)
  assert.equal(s.db.prepare('SELECT cost_cents FROM partner_default_prices WHERE plan=?').get(plan)!.cost_cents, first.price_cents)
  assert.equal(s.db.prepare('SELECT price_cents FROM partner_prices WHERE plan=?').get(plan)!.price_cents, first.price_cents)
})

test('1000 listing requires a mapped and eligible quote, pausing never needs the supplier', async t => {
  const s = await fixture(t)
  const mapping = s.env.RECHARGE_CODEX_PRODUCT_MAP
  s.env.RECHARGE_CODEX_PRODUCT_MAP = '{}'
  assert.equal((await s.save(price, true)).status, 409)
  assert.equal(s.row(), undefined)
  assert.equal((await s.save(price)).status, 200)
  assert.equal((await s.save(price, true, 0)).status, 409)
  s.env.RECHARGE_CODEX_PRODUCT_MAP = mapping
  assert.equal((await s.save(31294, true, 0)).status, 409)
  assert.equal(s.row()!.enabled, 0)
  assert.equal((await s.save(price, true, 0)).status, 200)
  s.env.RECHARGE_CODEX_PRODUCT_MAP = '{}'
  assert.equal((await s.save(price, false, 1)).status, 200)
  assert.equal(s.row()!.enabled, 0)
})

for (const partner of [undefined, 'partner-test']) test('1000 price and pause preserve an in-flight recharge on ' + (partner ?? 'main'), async t => {
  const s = await fixture(t)
  const order = () => s.call('/api/orders', { plan, partner, expectedPrice: price, email: 'buyer@example.test', key: crypto.randomUUID() }, s.buyer)
  const catalog = async () => (await (await s.call('/api/catalog' + (partner ? '?partner=' + partner : ''))).json()).plans.find((p: { id: string }) => p.id === plan)
  assert.equal(await catalog(), undefined)
  assert.equal((await s.save(price, true)).status, 200)
  assert.equal((await catalog()).enabled, 1)
  const created = await order()
  assert.equal(created.status, 201, await created.clone().text())
  const { order: { id } } = await created.json()
  assert.equal((await s.save(price + 100, false, 0)).status, 200)
  assert.equal((await s.save(price, true, 0)).status, 409)
  assert.equal((await catalog()).enabled, 0)
  assert.equal((await order()).status, 409)
  assert.equal(s.db.prepare('SELECT price_cents FROM orders WHERE id=?').get(id)!.price_cents, price)
  await s.query(id, s.buyer)
  s.setPayment('paid')
  assert.equal((await (await s.query(id, s.buyer)).json()).order.status, 'session')
  assert.equal((await s.submit(id, s.buyer)).status, 200)
  s.setTask('succeeded')
  assert.equal((await (await s.query(id, s.buyer)).json()).order.status, 'success')
  assert.equal((await s.save(price, true, 1)).status, 200)
  assert.equal((await catalog()).enabled, 1)
})

test('wrong supplier quantity cannot list 1000 or alter an existing offer', async t => {
  const s = await fixture(t)
  Object.assign(s.products[0], { credits_quantity: 500 })
  assert.equal((await s.save(price, true)).status, 409)
  assert.equal(s.row(), undefined)
  const original = s.db.prepare("SELECT * FROM catalog_plans WHERE id='codex-credits-500'").get()!
  const saved = await s.call('/api/admin/plans/codex-credits-500', {
    version: original.version, priceCents: original.price_cents, enabled: true, note: '原档位正常保存',
  }, s.admin)
  assert.equal(saved.status, 200)
  assert.equal(s.calls.length, 1)
})

test('first price, partner prices and audit roll back together on failure', async t => {
  const s = await fixture(t)
  s.db.exec(`CREATE TRIGGER fail_price BEFORE INSERT ON partner_prices WHEN NEW.plan='codex-credits-1000'
    BEGIN SELECT RAISE(ABORT,'fixture'); END`)
  assert.equal((await s.save(price)).status, 503)
  assert.equal(s.row(), undefined)
  assert.equal(s.db.prepare('SELECT * FROM admin_audit WHERE target_id=?').get(plan), undefined)
  assert.equal(s.db.prepare('SELECT * FROM partner_default_prices WHERE plan=?').get(plan), undefined)
  s.db.exec('DROP TRIGGER fail_price')
  assert.equal((await s.save(price)).status, 200)
})

test('1000 cannot undercut the unified cost or block a subsequent 250 cost edit', async t => {
  const s = await fixture(t)
  const endpoint = '/api/admin/partners/default-prices'
  assert.equal((await s.save(42900)).status, 200)
  const before = s.row()
  for (const enabled of [false, true]) {
    const conflict = await s.save(39900, enabled, 0)
    assert.equal(conflict.status, 409)
    assert.match((await conflict.json()).error, /统一供货价/)
    assert.deepEqual(s.row(), before)
  }
  assert.equal(s.db.prepare('SELECT count(*) n FROM admin_audit WHERE target_id=?').get(plan)!.n, 1)
  const adjust = async (id: string, cost: number) => {
    const { plans, version } = await (await s.call(endpoint, undefined, s.admin)).json()
    const prices = plans.map((p: { id: string; cost_cents: number; catalog_version: number }) => ({
      plan: p.id, costCents: p.id === id ? cost : p.cost_cents, catalogVersion: p.catalog_version,
    }))
    assert.equal((await s.call(endpoint, { version, prices }, s.admin)).status, 200)
  }
  await adjust('codex-credits-250', 8200)
  await adjust(plan, 39900)
  assert.equal((await s.save(39900, true, 0)).status, 200)
  assert.equal(s.db.prepare('SELECT price_cents FROM partner_prices WHERE plan=?').get(plan)!.price_cents, 42900)
})

test('listing 1000 checks fresh availability even with a warm partner catalog', async t => {
  const s = await fixture(t)
  assert.equal((await s.save(price, true)).status, 200)
  const catalog = () => s.call('/api/catalog?partner=partner-test')
  assert.equal((await catalog()).status, 200)
  const calls = s.calls.length
  assert.equal((await s.save(price, false, 0)).status, 200)
  assert.equal(s.calls.length, calls)
  s.products[0] = { ...s.products[0], available: false }
  assert.equal((await s.save(price, true, 1)).status, 409)
  assert.equal(s.row()!.enabled, 0)
  assert.equal(s.calls.length, calls + 1)
  s.products[0] = { ...s.products[0], available: true }
  assert.equal((await s.save(price, true, 1)).status, 200)
  assert.equal((await catalog()).status, 200)
  assert.equal(s.calls.length, calls + 2)
})

test('1000 can list and recharge at 400 when the fixed SKU omits both credit fields', async t => {
  const s = await fixture(t)
  s.products[0] = {
    product_code: 'chatgpt_codex_1000_cdk', supply_price: '312.95', max_sale_price: '9999999.99',
    currency: 'CNY', max_quantity: 1, available: true, delivery_modes: ['auto_recharge', 'cdk'],
  }
  assert.equal((await s.save(40000)).status, 200)
  assert.equal((await s.save(40000, true, 0)).status, 200)
  const response = await s.call('/api/orders', { plan, expectedPrice: 40000, email: 'buyer@example.test', key: crypto.randomUUID() }, s.buyer)
  assert.equal(response.status, 201)
  const { order: { id } } = await response.json()
  await s.query(id, s.buyer)
  const sent = JSON.parse(s.calls.find(c => c.path === '/v1/orders')!.body)
  assert.equal(sent.product_code, 'chatgpt_codex_1000_cdk')
  assert.equal(sent.quantity, 1)
  assert.equal(sent.sale_amount, '400.00')
  s.setPayment('paid')
  assert.equal((await (await s.query(id, s.buyer)).json()).order.status, 'session')
  assert.equal((await s.submit(id, s.buyer)).status, 200)
  s.setTask('succeeded')
  assert.equal((await (await s.query(id, s.buyer)).json()).order.status, 'success')
})
