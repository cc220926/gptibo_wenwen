import { seedAdminEmailCode } from './admin-email-fixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import worker from '../worker/index.ts'
import { getOrder } from '../worker/order-state.ts'
import { totpCode } from '../worker/totp.ts'
import type { Env, Statement, Value } from '../worker/platform.ts'

export type Context = Parameters<Parameters<typeof test>[1]>[0]
export const secret = 'private-test-api-secret'
export const webhookSecret = 'private-test-webhook-secret'
export const session = JSON.stringify({ user: { email: 'target@example.test' }, accessToken: 'PRIVATE-TOKEN-NOT-FOR-STORAGE' })
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export const mac = (s: string, key = secret) => createHmac('sha256', key).update(s).digest('hex')
export function setup(t: Context) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close())
  for (const file of readdirSync(new URL('../migrations/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'))
  const bound = new WeakMap<Statement, { sql: string; values: Value[] }>()
  const env: Env = {
    ASSETS: { fetch: async () => new Response('asset') }, INTEREST_LIMITER: { limit: async () => ({ success: true }) }, API_LIMITER: { limit: async () => ({ success: true }) }, EXPENSIVE_LIMITER: { limit: async () => ({ success: true }) },
    ADMIN_EMAIL: 'admin@example.invalid', ADMIN_USERNAME: 'tester', ADMIN_TOTP_SECRET: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    RECHARGE_PARTNER_ID: 'pt_test', RECHARGE_KEY_ID: 'key_test', RECHARGE_CLIENT_SECRET: secret, RECHARGE_WEBHOOK_SECRET: webhookSecret, RECHARGE_NOTIFY_URL: 'https://shop.example.invalid/api/recharge/webhook', RECHARGE_PRODUCT_MAP: '{"plus":"demo_plus"}', RECHARGE_CHECKOUT_ENABLED: 'true',
    INTEREST_DB: {
      prepare(sql) {
        const state = { sql, values: [] as Value[] }
        const stmt: Statement = { bind(...values) { state.values = values; return this }, async first<T>() { return (db.prepare(sql).get(...state.values) ?? null) as T | null }, async all<T>() { return { results: db.prepare(sql).all(...state.values) as T[] } }, async run() { return db.prepare(sql).run(...state.values) } }
        bound.set(stmt, state); return stmt
      },
      async batch(statements) {
        db.exec('BEGIN')
        try { const results = statements.map(s => { const state = bound.get(s)!; const query = db.prepare(state.sql); return /^\s*SELECT\b/i.test(state.sql) ? { results: query.all(...state.values) } : query.run(...state.values) }); db.exec('COMMIT'); return results }
        catch (e) { db.exec('ROLLBACK'); throw e }
      },
    },
  }
  const call = (path: string, data?: unknown, cookie = '', origin = 'https://shop.example.invalid') => worker.fetch(new Request('https://shop.example.invalid' + path, { method: data === undefined ? 'GET' : 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }), env)
  const buyer = async () => (await call('/api/orders/client', {})).headers.get('Set-Cookie')!.split(';')[0]
  const create = async (cookie: string, key = crypto.randomUUID()) => {
    const response = await call('/api/orders', { plan: 'plus', expectedPrice: 13900, email: 'buyer@example.test', key }, cookie)
    assert.equal(response.status, 201, await response.clone().text()); return (await response.json()).order
  }
  const login = async () => (await call('/api/admin/login', { username: 'tester', code: await totpCode(env.ADMIN_TOTP_SECRET!), ...await seedAdminEmailCode(db, env) })).headers.get('Set-Cookie')!.split(';')[0]
  let merchant = ''; let retail = '139.00'; let payment = 'pending'; let taskStatus = 'queued'; let fallback = false; let refundStatus = 'requested'; let refundNo = ''; let refundAmount = '139.00'
  let redemptionId = 'ful_test'; const redemptionKeys = new Map<string, string>()
  let faceToFace = false; let qr: string | null = null
  let expiry = new Date(Date.now() + 900000).toISOString()
  let quotePatch: Record<string, unknown> = {}
  const calls: { path: string; body: string; key: string; nonce: string }[] = []
  const products = [{ product_code: 'demo_plus', supply_price: '110.00', max_sale_price: '159.00', currency: 'CNY', max_quantity: 1, available: true, delivery_modes: ['auto_recharge', 'cdk'] }]
  const remoteOrder = () => ({ order_id: 'ord_test', merchant_order_no: merchant, product_code: products[0].product_code, quantity: 1, sale_amount: retail, supply_amount: products[0].supply_price, merchant_margin: Math.max(0, Number(retail) - Number(products[0].supply_price) - (refundStatus === 'succeeded' ? Number(refundAmount) : 0)).toFixed(2), currency: 'CNY', collection_mode: 'platform_collect', payment_scope: 'retail', delivery_mode: 'auto_recharge', payment_status: payment, qr_payload: faceToFace ? 'https://recharge.example.invalid/payments/ord_test?token=public-test-token-123456' : 'https://recharge.example.invalid/pay/example', expires_at: expiry, refunded_amount: refundStatus === 'succeeded' ? refundAmount : '0.00' })
  const redemption = () => ({ redemption_id: redemptionId, attempt_no: Math.max(1, redemptionKeys.size), order_id: 'ord_test', status: taskStatus, failure_code: taskStatus === 'failed' ? 'session_invalid' : null, fallback_recharge_available: fallback, retry_allowed: fallback, next_action: fallback ? 'resubmit' : ['queued','running'].includes(taskStatus) ? 'wait' : 'none', account_email_masked: 't***@example.test', finished_at: ['succeeded','failed'].includes(taskStatus) ? new Date().toISOString() : null, message: 'PRIVATE-TOKEN-NOT-FOR-STORAGE' })
  const remoteRefund = () => ({ refund_id: 'rf_test', order_id: 'ord_test', merchant_refund_no: refundNo, amount: refundAmount, status: refundStatus })
  let override: ((path: string, raw: string) => Response | Promise<Response | undefined> | undefined) | undefined
  t.mock.method(globalThis, 'fetch', async (input: string, options: RequestInit) => {
    const url = new URL(input); const headers = new Headers(options.headers); const raw = String(options.body ?? '')
    assert.equal(url.origin, 'https://recharge.example.invalid'); assert.equal(options.redirect, 'manual')
    if (url.pathname.startsWith('/payments/')) {
      assert.equal(url.search, '?token=public-test-token-123456')
      assert.equal(headers.get('X-Signature'), null)
      calls.push({ path: url.pathname, body: raw, key: '', nonce: '' })
      const changed = await override?.(url.pathname, raw); if (changed) return changed
      if (url.pathname.endsWith('/start')) { assert.equal(options.method, 'POST'); qr = 'https://qr.alipay.com/bax01234567890' }
      else assert.equal(options.method, 'GET')
      return Response.json({ status: payment, amount: retail, expires_at: expiry, expired: false, can_start: true, qr_code: qr, delivery_mode: 'auto_recharge', ...quotePatch })
    }
    assert.equal(headers.get('X-Partner-Id'), env.RECHARGE_PARTNER_ID); assert.equal(headers.get('X-Key-Id'), env.RECHARGE_KEY_ID)
    const canonical = [options.method, url.pathname, '', headers.get('X-Timestamp'), headers.get('X-Nonce'), headers.get('X-Key-Id'), headers.get('Idempotency-Key') ?? '', digest(raw)].join('\n')
    assert.equal(headers.get('X-Signature'), mac(canonical))
    calls.push({ path: url.pathname, body: raw, key: headers.get('Idempotency-Key') ?? '', nonce: headers.get('X-Nonce')! })
    const changed = await override?.(url.pathname, raw); if (changed) return changed
    let data: unknown
    if (url.pathname === '/v1/products') data = products
    else if (url.pathname === '/v1/payment-methods') data = [{ code: 'alipay' }]
    else if (url.pathname === '/v1/orders' && options.method === 'POST') { const payload = JSON.parse(raw); merchant = payload.merchant_order_no; retail = payload.sale_amount; data = remoteOrder() }
    else if (url.pathname === '/v1/orders/ord_test') data = remoteOrder()
    else if (url.pathname === '/v1/redemptions' && options.method === 'POST') { const key = headers.get('Idempotency-Key')!; if (!redemptionKeys.has(key)) redemptionKeys.set(key, redemptionKeys.size === 0 ? 'ful_test' : 'ful_test_' + (redemptionKeys.size + 1)); redemptionId = redemptionKeys.get(key)!; data = redemption() }
    else if (url.pathname.startsWith('/v1/redemptions/ful_test')) data = redemption()
    else if (url.pathname === '/v1/orders/ord_test/refunds') { const value = JSON.parse(raw); refundNo = value.merchant_refund_no; refundAmount = value.amount; data = remoteRefund() }
    else if (url.pathname === '/v1/refunds/rf_test') data = remoteRefund()
    else throw new Error('Unexpected mocked endpoint')
    return Response.json({ data })
  })
  const query = (id: string, cookie: string) => call(`/api/orders/${id}/fulfillment`, { action: 'query' }, cookie)
  const submit = (id: string, cookie: string, key = crypto.randomUUID(), value = session) => call(`/api/orders/${id}/fulfillment`, { action: 'submit', key, customerConfirmedEmail: true, credential: { mode: 'session', session: value } }, cookie)
  const partner = () => {
    env.PARTNER_AUTH_SECRET = 'partner-auth-private-secret-of-at-least-32-characters'
    const token = 'a'.repeat(64); const now = Date.now()
    db.prepare('INSERT INTO partners(id,slug,name,email,created_at,updated_at) VALUES (?,?,?,?,?,?)').run('partner-test','partner-test','测试代理','partner@example.test',now,now)
    db.prepare('INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,?,?,?)').run('partner-test','plus',11000,15900)
    db.prepare('INSERT INTO partner_sessions(token_hash,partner_id,auth_version,credential_version,expires_at) VALUES (?,?,?,?,?)').run(digest(token),'partner-test',0,digest(env.PARTNER_AUTH_SECRET),now+3600000)
    return '__Host-ymx_partner=' + token
  }
  const notice = (id: string, details?: Record<string, unknown>) => {
    const stamp = String(Math.floor(Date.now()/1000)); const raw = JSON.stringify(details ? { event_id: id, event: 'refund.succeeded', data: { event: 'refund.succeeded', order_id: 'ord_test', ...details } } : { event_id: id, type: 'refund.succeeded', data: { order_id: 'ord_test' } })
    return worker.fetch(new Request('https://shop.example.invalid/api/recharge/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Quefa-Event': 'refund.succeeded', 'X-Quefa-Event-Id': id, 'X-Quefa-Delivery': 'dlv_'+id, 'X-Quefa-Timestamp': stamp, 'X-Quefa-Signature': `t=${stamp},v1=${mac(stamp+'.'+raw,webhookSecret)}` }, body: raw }), env)
  }
  return { db, env, call, buyer, create, query, submit, login, partner, notice, calls, products, remoteOrder, redemption, faceToFace: () => { faceToFace = true }, quote: (patch: Record<string, unknown>) => { quotePatch = patch }, setExpiry: (value: number) => { expiry = new Date(value).toISOString() }, setQr: (value: string | null) => { qr = value }, setPayment: (v: string) => { payment = v }, setTask: (v: string, retry = false) => { taskStatus = v; fallback = retry }, setRefund: (v: string) => { refundStatus = v }, override: (v: typeof override) => { override = v } }
}

export async function retainedSetup(t: Context, rawSession = session) {
  const s = setup(t)
  s.env.CDK_ENCRYPTION_KEY = Buffer.alloc(32, 51).toString('base64')
  s.env.RECHARGE_SAVED_CREDENTIALS_ENABLED = 'true'
  const buyer = await s.buyer(), order = await s.create(buyer)
  await s.query(order.id, buyer); s.setPayment('paid'); await s.query(order.id, buyer)
  const key = crypto.randomUUID()
  const submit = (raw: string, retain = true, attemptKey = crypto.randomUUID()) => s.call(`/api/orders/${order.id}/fulfillment`, { action: 'submit', key: attemptKey, customerConfirmedEmail: true, retentionConsent: 'opt-in-v1', retainCredential: retain, credential: { mode: 'session', session: raw } }, buyer)
  assert.equal((await submit(rawSession, true, key)).status, 200)
  const read = async () => (await (await s.call('/api/orders/' + order.id, undefined, buyer)).json()).order
  const failSubscription = async () => {
    s.setTask('failed', true)
    s.override(path => path.startsWith('/v1/redemptions/') ? Response.json({ data: { ...s.redemption(), failure_code: 'account_has_subscription' } }) : undefined)
    return (await (await s.query(order.id, buyer)).json()).order
  }
  const reuse = (source = key, attemptKey = crypto.randomUUID(), cookie = buyer) => s.call(`/api/orders/${order.id}/fulfillment`, { action: 'retry-saved', key: attemptKey, sourceAttemptId: source, customerConfirmedEmail: true }, cookie)
  return { ...s, buyer, order, key, submitSaved: submit, read, failSubscription, reuse }
}

export async function approveRefund(s: ReturnType<typeof setup>, id: string, buyer: string, admin: string, amount: number) {
  const current = await getOrder(s.env,id)
  assert.equal((await s.call(`/api/orders/${id}/refunds`, { key: crypto.randomUUID(), version: current.version, reason: '申请售后退款' }, buyer)).status,201)
  const refund = s.db.prepare('SELECT * FROM refund_cases WHERE order_id=? ORDER BY created_at DESC LIMIT 1').get(id)!
  assert.equal((await s.call('/api/admin/refunds/'+refund.id, { action: 'approve', version: 0, amountCents: amount, note: '同意退款' }, admin)).status,200)
  return refund.id
}

export async function partnerOrder(s: ReturnType<typeof setup>, buyer: string) {
  const response = await s.call('/api/orders',{ plan: 'plus', partner: 'partner-test', expectedPrice: 15900, email: 'buyer@example.test', key: crypto.randomUUID() },buyer)
  assert.equal(response.status,201,await response.clone().text())
  const order = (await response.json()).order
  await s.query(order.id,buyer); s.setPayment('paid'); await s.query(order.id,buyer); await s.submit(order.id,buyer); s.setTask('succeeded'); await s.query(order.id,buyer)
  return order
}

export async function signedStatusNotice(s: ReturnType<typeof setup>, event: 'order.paid' | 'fulfillment.succeeded', eventId: string) {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const data = event === 'order.paid'
    ? { event, order_id: 'ord_test', payment_status: 'paid' }
    : { event, order_id: 'ord_test', redemption_id: 'ful_test', attempt_no: 1, status: 'succeeded' }
  const raw = JSON.stringify({ event_id: eventId, event, data })
  const response = await worker.fetch(new Request('https://shop.example.invalid/api/recharge/webhook', {
    method: 'POST', body: raw, headers: {
      'Content-Type': 'application/json', 'X-Quefa-Event': event, 'X-Quefa-Event-Id': eventId,
      'X-Quefa-Delivery': 'dlv_' + eventId, 'X-Quefa-Timestamp': timestamp,
      'X-Quefa-Signature': 't=' + timestamp + ',v1=' + mac(timestamp + '.' + raw, webhookSecret),
    },
  }), s.env)
  assert.equal(response.status, 200)
}
