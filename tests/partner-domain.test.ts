import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { generateKeyPairSync, sign } from 'node:crypto'
import { customerFixture } from './customer-fixture.ts'
import ingress from '../worker/partner-domain-entry.ts'
import platform from '../worker/storefront-entry.ts'
import { canonical } from '../worker/payments/alipay.ts'

const host = 'shop.pilot.example', origin = 'https://' + host
const primary = 'https://shop.example.invalid'
const domainPath = '/api/partner/domain'
async function fixture(t: TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const pilot = await s.agent('domain pilot'), other = await s.agent('other shop')
  Object.assign(s.env, { PILOT_PARTNER_ID: pilot.id, PILOT_HOSTNAME: host, PILOT_CNAME_TARGET: 'shops.platform.example', PILOT_CF_ZONE_ID: 'a'.repeat(32), PILOT_CF_HOSTNAME_ID: 'b'.repeat(32), PILOT_CF_READ_TOKEN: 'local-test-only' })
  const manage = (suffix: string, body?: object) => s.request(domainPath + suffix, body, pilot.cookie)
  const call = (path: string, data?: object, cookie = '', shop = origin) => ingress.fetch(new Request(shop + path, {
    method: data ? 'POST' : 'GET', headers: { Origin: shop, 'Content-Type': 'application/json', Cookie: cookie }, body: data && JSON.stringify(data),
  }), s.env)
  return { ...s, pilot, other, manage, call }
}

test('one authenticated shop can bind, verify TLS and ownership, and revoke the exact hostname', async t => {
  const s = await fixture(t)
  const dashboard = await (await s.request('/api/partner/dashboard', undefined, s.pilot.cookie)).json()
  assert.equal(dashboard.capabilities.customDomain, true)
  assert.equal((await s.request(domainPath)).status, 401)
  assert.equal((await s.request(domainPath, {}, s.other.cookie)).status, 404)
  assert.equal((await s.manage('', { hostname: 'other.example' })).status, 400)
  const bind = await s.manage('', { hostname: host })
  assert.equal(bind.status, 200)
  const { domain } = await bind.json()
  assert.equal(domain.state, 'pending_dns')
  assert.equal((await (await s.manage('', { hostname: host })).json()).domain.records[1].value, domain.records[1].value)
  let proof = '', ssl = 'pending_validation', target = ''
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    if (url.origin === 'https://api.cloudflare.com') {
      assert.equal(url.pathname, '/client/v4/zones/' + s.env.PILOT_CF_ZONE_ID + '/custom_hostnames/' + s.env.PILOT_CF_HOSTNAME_ID)
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer local-test-only')
      return Response.json({ success: true, result: { id: s.env.PILOT_CF_HOSTNAME_ID, hostname: host, status: 'active', ssl: { status: ssl } } })
    }
    assert.equal(url.origin, 'https://cloudflare-dns.com')
    assert.equal(new Headers(init.headers).has('Authorization'), false)
    if (url.searchParams.get('type') === 'CNAME') {
      assert.equal(url.searchParams.get('name'), host)
      return Response.json({ Status: 0, Answer: [{ type: 5, name: host, data: target }] })
    }
    assert.equal(url.searchParams.get('name'), domain.records[1].name)
    return Response.json({ Status: 0, Answer: [{ type: 16, name: domain.records[1].name, data: JSON.stringify(proof) }] })
  })
  assert.equal((await (await s.manage('/check', {})).json()).domain.state, 'pending_dns')
  proof = domain.records[1].value
  assert.equal((await (await s.manage('/check', {})).json()).domain.state, 'pending_dns')
  target = s.env.PILOT_CNAME_TARGET + '.'
  assert.equal((await (await s.manage('/check', {})).json()).domain.state, 'pending_certificate')
  assert.equal((await s.call('/')).status, 404)
  ssl = 'active'
  assert.equal((await (await s.manage('/check', {})).json()).domain.state, 'active')
  for (const path of ['/', '/orders', '/product/duolingo']) {
    const page = await s.call(path)
    assert.equal(page.status, 200); assert.equal(page.headers.get('X-Robots-Tag'), 'noindex, nofollow')
  }
  assert.equal((await s.call('/', undefined, '', 'https://unbound.example')).status, 404)
  for (const path of ['/api/admin/orders','/api/partner/dashboard','/api/payments/notify/alipay','/r/OTHER','/api/catalog?partner=other']) assert.equal((await s.call(path)).status, 404)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(s.pilot.id)
  assert.equal((await s.call('/api/catalog')).status, 404)
  s.db.prepare('UPDATE partners SET active=1 WHERE id=?').run(s.pilot.id)
  assert.equal((await (await s.manage('/remove', { hostname: host, bindingId: domain.bindingId })).json()).domain, null)
  assert.equal((await s.call('/orders')).status, 404)
  const next = (await (await s.manage('', { hostname: host })).json()).domain
  assert.equal((await s.manage('/remove', { hostname: host, bindingId: domain.bindingId })).status, 409)
  assert.notEqual(next.records[1].value, proof)
  assert.equal((await (await s.manage('/check', {})).json()).domain.state, 'pending_dns')
})

test('pilot checkout books its quoted price, receives signed platform callback once, and delivers once on the same host', async t => {
  const s = await fixture(t)
  await s.manage('', { hostname: host })
  s.db.exec("UPDATE partner_domain_pilot SET state='active'")
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const signText = (value: string) => sign('RSA-SHA256', Buffer.from(value), keys.privateKey).toString('base64')
  Object.assign(s.env, { ORDER_TESTING_ENABLED: 'false', PARTNER_PRODUCT_IDS: 'duolingo,chatgpt',
    EMAIL_PRODUCTS_ENABLED: 'true', MAIL_PUBLIC_ORIGIN: 'https://mail.platform.example', RESEND_API_KEY: 'fixture', RESEND_FROM: 'Store <test@platform.example>',
    PAYMENT_NOTIFY_ORIGIN: primary, ALIPAY_APP_ID: '2026000000000000', ALIPAY_SELLER_ID: '2088000000000000',
    ALIPAY_APP_PRIVATE_KEY: keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), ALIPAY_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    DELIVERY_SUPPLIER_API_KEY: 'fixture', DELIVERY_SUPPLIER_CHECKOUT_ENABLED: 'true', DELIVERY_SUPPLIER_CNY_PER_USD: '6.7' })
  const email = 'buyer@example.test', plan = 'duolingo-12m'
  s.db.prepare('UPDATE catalog_plans SET partner_enabled=1 WHERE id=?').run(plan)
  s.db.prepare('INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,?,?,?)').run(s.pilot.id, plan, 500, 2500)
  let bought = 0, mailed = 0, callback = '', unbindDuringQuote = false
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    if (url.origin === 'https://openapi.alipay.com') {
      const fields = new URLSearchParams(String(init.body)), biz = JSON.parse(fields.get('biz_content')!)
      assert.equal(fields.get('method'), 'alipay.trade.precreate'); assert.equal(biz.total_amount, '25.00')
      callback = fields.get('notify_url')!
      const result = { code: '10000', out_trade_no: biz.out_trade_no, qr_code: 'https://qr.alipay.com/pilot' }
      return Response.json({ alipay_trade_precreate_response: result, sign: signText(JSON.stringify(result)) })
    }
    if (url.origin === 'https://api.resend.com') {
      assert.deepEqual(JSON.parse(String(init.body)).to, [email]); mailed++; return Response.json({ id: 'fixture_mail' })
    }
    assert.equal(url.origin, 'https://delivery.example.invalid')
    if (url.pathname.endsWith('/products') && unbindDuringQuote) {
      s.db.exec("UPDATE partner_domain_pilot SET state='pending_dns',challenge='replacement'")
      unbindDuringQuote = false
    }
    if (url.pathname.endsWith('/products')) return Response.json({ services: [{ service_id: 'DEMO_PRODUCT_B', name: 'Pilot', price: 0.38, stock: 5 }] })
    if (url.pathname.endsWith('/me')) return Response.json({ wallet_balance: 5 })
    if (url.pathname.endsWith('/order')) { bought++; return Response.json({ order_id: 'PILOT_TEST', order_status: 'pending' }) }
    assert.ok(url.pathname.endsWith('/order/PILOT_TEST'))
    return Response.json({ order: { order_id: 'PILOT_TEST', service_id: 'DEMO_PRODUCT_B', order_status: 'success', requested_quantity: 1, delivered_quantity: 1, charged_amount: 0.38, refunded_amount: 0, net_charged_amount: 0.38, partial_delivery: false, delivered_products: ['PILOT-FIXTURE-CDK'] } })
  })
  const cookie = (await s.call('/api/orders/client', {})).headers.get('set-cookie')!.split(';')[0]
  const catalog = await (await s.call('/api/catalog')).json()
  assert.equal(catalog.partner.slug, s.pilot.id.slice(0, 6))
  assert.equal(catalog.plans.find((p: { id: string }) => p.id === plan).price_cents, 2500)
  assert.ok(catalog.hiddenProductIds.includes('chatgpt'))
  const data = { email, key: crypto.randomUUID(), expectedPrice: 2500, plan }
  assert.equal((await s.call('/api/orders', { ...data, expectedPrice: 1990 }, cookie)).status, 409)
  assert.equal((await s.call('/api/orders', { ...data, partner: 'other' }, cookie)).status, 409)
  unbindDuringQuote = true
  assert.equal((await s.call('/api/orders', data, cookie)).status, 409)
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM orders').get()!.n, 0)
  s.db.exec("UPDATE partner_domain_pilot SET state='active'")
  const created = await s.call('/api/orders', data, cookie)
  assert.equal(created.status, 201, await created.clone().text())
  const id = (await created.json()).order.id
  assert.equal((await (await s.call('/api/orders', data, cookie)).json()).order.id, id)
  assert.deepEqual({ ...s.db.prepare('SELECT partner_id,price_cents,cost_cents,storefront_hostname FROM orders WHERE id=?').get(id) }, { partner_id: s.pilot.id, price_cents: 2500, cost_cents: 500, storefront_hostname: host })
  assert.equal((await s.call('/api/orders/' + id + '/payment', { action: 'create' }, cookie)).status, 200)
  assert.equal(callback, primary + '/api/payments/notify/alipay')
  const fields = { app_id: s.env.ALIPAY_APP_ID!, seller_id: s.env.ALIPAY_SELLER_ID!, sign_type: 'RSA2', out_trade_no: id, trade_no: '202609270000000001', trade_status: 'TRADE_SUCCESS', total_amount: '25.00' }
  const notify = (sig: string) => platform.fetch(new Request(callback, { method: 'POST', body: new URLSearchParams({ ...fields, sign: sig }) }), s.env)
  assert.equal(await (await notify('invalid')).text(), 'failure')
  assert.equal(bought, 0)
  const signed = signText(canonical(fields, ['sign','sign_type']))
  for (let i = 0; i < 2; i++) assert.equal(await (await notify(signed)).text(), 'success')
  assert.equal(bought, 1); assert.equal(mailed, 1)
  const refreshed = (await (await s.call('/api/orders', undefined, cookie)).json()).orders
  assert.equal(refreshed.length, 1); assert.equal(refreshed[0].id, id); assert.equal(refreshed[0].paymentStatus, 'paid')
  assert.equal(refreshed[0].status, 'success'); assert.equal(refreshed[0].delivery.value, 'PILOT-FIXTURE-CDK')
  const otherBuyer = (await s.call('/api/orders/client', {})).headers.get('set-cookie')!.split(';')[0]
  assert.equal((await s.call('/api/orders/' + id, undefined, otherBuyer)).status, 404)
  assert.deepEqual((await (await s.request('/api/orders', undefined, cookie)).json()).orders, [])
})

test('a pilot recovery attempt cannot consume attempts on a primary-origin email challenge', async t => {
  const s = await fixture(t)
  await s.manage('', { hostname: host })
  s.db.exec("UPDATE partner_domain_pilot SET state='active'")
  Object.assign(s.env, { RESEND_API_KEY: 'fixture', RESEND_FROM: 'Store <mail@example.test>', MAIL_PUBLIC_ORIGIN: primary.replace('.invalid', '.test') })
  const id = crypto.randomUUID()
  s.db.prepare('INSERT INTO customer_login_codes(id,email,code_hash,expires_at) VALUES (?,?,?,?)').run(id, 'buyer@example.test', 'fixture-digest', Date.now() + 60000)
  assert.equal((await s.call('/api/orders/recovery/verify', { challenge: id, code: '123456' })).status, 401)
  assert.equal(s.db.prepare('SELECT attempts FROM customer_login_codes WHERE id=?').get(id)!.attempts, 0)
})

test('email recovery on a new browser lists only the original pilot shop and hostname', async t => {
  const s = await fixture(t)
  await s.manage('', { hostname: host })
  s.db.exec("UPDATE partner_domain_pilot SET state='active'")
  Object.assign(s.env, { RESEND_API_KEY: 'fixture', RESEND_FROM: 'Store <mail@example.test>', MAIL_PUBLIC_ORIGIN: 'https://platform.example' })
  const email = 'member@example.test'
  function order(partnerId: string, hostname: string | null) {
    const id = 'YMX-' + crypto.randomUUID().replaceAll('-', '').toUpperCase()
    s.db.prepare("INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,status,created_at,updated_at,last_event_id,customer_email,partner_id,storefront_hostname) VALUES (?,?,?,'duolingo-12m','Pilot',2500,'success',0,0,?,?,?,?)")
      .run(id, 'past-browser', id, crypto.randomUUID(), email, partnerId, hostname)
    return id
  }
  const wanted = order(s.pilot.id, host), mainOrder = order(s.pilot.id, null), otherOrder = order(s.other.id, host)
  let code: string | undefined
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    assert.equal(input, 'https://api.resend.com/emails')
    const mail = JSON.parse(String(init.body))
    assert.deepEqual(mail.to, [email])
    code = mail.text.match(/\b\d{6}\b/)?.[0]
    return Response.json({ id: 'fixture_code' })
  })
  const session = (await s.call('/api/orders/client', {})).headers.get('set-cookie')!.split(';')[0]
  const { challenge } = await (await s.call('/api/orders/recovery/send', { email }, session)).json()
  assert.ok(code)
  const verified = await s.call('/api/orders/recovery/verify', { challenge, code }, session)
  assert.equal(verified.status, 200)
  const cookies = session + '; ' + verified.headers.get('set-cookie')!.split(';')[0]
  assert.deepEqual((await (await s.call('/api/orders', undefined, cookies)).json()).orders.map((o: { id: string }) => o.id), [wanted])
  for (const id of [mainOrder, otherOrder]) assert.equal((await s.call('/api/orders/' + id, undefined, cookies)).status, 404)
  assert.deepEqual((await (await s.request('/api/orders', undefined, cookies)).json()).orders, [])
})
