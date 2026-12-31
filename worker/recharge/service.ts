import { credentialRetentionEnabled, canRetainCredential, retainedCredential, retainedMetadata, retainedRequest, retainedStatement, type SavedCredential } from './saved-credentials.ts'
import { categoryMessages, failureMessages, issueMessages, maskedRechargeEmail, publicCode, rechargeIssue, resultStages, reviewMessage, subscriptionExpiryHint, subscriptionFailureMessage, type IssueCode } from './errors.ts'
import { CODEX_CREDITS, isCodexCreditsPlan } from '../../shared/codex-credits.ts'
import { credentialExpiryAt, credentialExpiryProblem } from '../../shared/credential-expiry.ts'
import { rechargeCredentialToken } from '../../shared/recharge-credential.ts'
import { ApiError, body, hash, json, type Env, type Statement } from '../platform.ts'
import { change, getOrder, type Order } from '../order-state.ts'
import { amountText } from '../payments/types.ts'
import { PAYMENT_WINDOW_MS, paymentDeadline } from '../../shared/payment-window.ts'
import { publicAlipayQr } from '../../shared/public-payment.ts'
import { needsRechargeReview, rechargeStage, type RechargeStage } from '../../shared/recharge-progress.ts'
import { readWindow, saveWindow } from './polling.ts'
import { receiptStatements, reconcileRefundReceipts, recheckStoppedRefund, verifiedRefund } from './refund-receipts.ts'
import { readResource, pollStopped, type ReadIntent, cashierLink, checkoutEnabled, config, notifyUrl, paymentLink, paymentQr, productMap, readRaw, request, hmac, marginCents, moneyCents as amountCents, RechargeError, RechargeReadDeferred, type CreditMetadata, type Product, type RemoteOrder, type PaymentOrder, type Redemption, type RemoteRefund } from './client.ts'

type SupplierOrder = { order_id: string; account: string; product_code: string; collection_mode: string; create_body: string; remote_id: string | null; payment_status: string; payment_url: string | null; payment_qr: string | null; expires_at: number | null; attempted_at: number | null; updated_at: number; lease_token: string | null; lease_until: number; supply_cents: number | null; merchant_margin_cents: number | null; refunded_cents: number; price_adjustment_cents: number; financial_hold: number; fulfillment_succeeded_at: number | null; order_retry_blocked: number; verified_at: number | null; notify_version: number; checked_notify_version: number; order_checked_notify_version: number; redemption_checked_notify_version: number }
type Attempt = { id: string; order_id: string; attempt_no: number; remote_attempt_no: number | null; request_hash: string; credential_mode: 'session' | 'access_token'; remote_id: string | null; status: string; fallback: number; failure_code: string | null; issue_code: IssueCode | null; subscription_expires_hint: string | null; error_category: string | null; result_code: string | null; account_email_masked: string | null; finished_at: number | null; created_at: number; progress_stage: RechargeStage | null; progress_version: number; progress_updated_at: number | null }
export const findRechargeOrder = (env: Env, id: string) => env.INTEREST_DB.prepare('SELECT * FROM recharge_orders WHERE order_id=?').bind(id).first<SupplierOrder>()
export async function expireRechargeOrder(env: Env, order: Order) {
  if (order.mode !== 'live' || order.is_test || order.status !== 'pending' || order.payment_status !== 'unpaid') return order
  const row = await findRechargeOrder(env, order.id)
  if (!row || row.payment_status !== 'pending' || paymentDeadline(order.created_at, row.expires_at) > Date.now()) return order
  try { order = await change(env, order, { status: 'cancelled' }, 'system', 'payment-expired', '订单付款有效期已结束，停止收款入口，继续核对已发生的付款') }
  catch (error) { if (!(error instanceof ApiError && error.status === 409)) throw error; order = await getOrder(env, order.id) }
  await env.INTEREST_DB.prepare("UPDATE recharge_orders SET payment_qr=NULL WHERE order_id=? AND EXISTS(SELECT 1 FROM orders WHERE id=recharge_orders.order_id AND status='cancelled' AND payment_status='unpaid')").bind(order.id).run()
  return order
}
const latestAttempt = (env: Env, id: string) => env.INTEREST_DB.prepare('SELECT * FROM recharge_redemptions WHERE order_id=? ORDER BY attempt_no DESC LIMIT 1').bind(id).first<Attempt>()
const terminal = (status: string) => ['succeeded', 'failed', 'cancelled', 'rejected'].includes(status)
const unknownExpired = (attempt: Attempt) => attempt.status === 'unknown' && Date.now() - attempt.created_at >= 7 * 86400000
function accountFor(env: Env, row: SupplierOrder) {
  if (row.account !== config(env).account) throw new ApiError('充值服务账号已变化，请恢复订单原账号后处理。', 503)
}
export async function supplierProducts(env: Env) {
  const data = await request<Product[]>(env, '/products')
  if (!Array.isArray(data)) throw new Error('Invalid products')
  return data
}
const isNewCreditPack = (plan: string) => plan === 'codex-credits-150' || plan === 'codex-credits-1000'
function matchesCreditPack(plan: string, data: CreditMetadata) {
  // An unfamiliar regional SKU may not be among our fixed credit codes.
  if (!isCodexCreditsPlan(plan)) return data.product_type !== 'credit' && !(Number(data.credits_quantity) > 0)
  if (!isNewCreditPack(plan)) return true
  // Order responses and fixed-SKU products may omit these fields.
  return (data.product_type === undefined || data.product_type === 'credit')
    && (data.credits_quantity === undefined || data.credits_quantity === CODEX_CREDITS[plan].points)
}
function eligible(plan: string, product: Product | undefined, price: number): product is Product {
  if (!product || !matchesCreditPack(plan, product)) return false
  // Channel two requires positive confirmation from the mapped catalog entry.
  if (plan === 'codex-credits-150' && (product.product_type === undefined || product.credits_quantity === undefined)) return false
  // Dynamic quotes require the separate account-preflight checkout workflow.
  // max_sale_price is a historical compatibility field, not a retail ceiling.
  return product.available === true && product.quote_required !== true && product.currency === 'CNY' && product.max_quantity >= 1 && Array.isArray(product.delivery_modes) && product.delivery_modes.includes('auto_recharge') && amountCents(product.supply_price) > 0 && price >= amountCents(product.supply_price)
}
// Catalog checks never authorize a payment: checkout still reads live supplier
// prices. Share one short-lived request per environment/isolate, and briefly
// cache failures to avoid turning a provider outage into a request storm.
const catalogProducts = new WeakMap<Env, { identity: string; expiresAt: number; result: Promise<Product[]> }>()
function cachedCatalogProducts(env: Env) {
  const c = config(env), identity = JSON.stringify([c.account, c.key, c.secret])
  const cached = catalogProducts.get(env)
  if (cached && cached.identity === identity && cached.expiresAt > Date.now()) return cached.result
  const entry = { identity, expiresAt: Date.now() + 60000, result: Promise.resolve([] as Product[]) }
  entry.result = supplierProducts(env).catch(error => { entry.expiresAt = Date.now() + 5000; throw error })
  catalogProducts.set(env, entry)
  return entry.result
}
export async function supplierCatalog<T extends { id: string; price_cents: number; enabled: number }>(env: Env, plans: T[], partnerId?: string): Promise<(T & { saleIssue?: string })[]> {
  const map = productMap(env)
  // Main-store subscriptions and the original packs do not depend on this read.
  const needsSupply = (plan: T) => plan.enabled && map[plan.id] && (partnerId || isNewCreditPack(plan.id))
  if (!plans.some(needsSupply)) return plans
  const costs = partnerId ? (await env.INTEREST_DB.prepare('SELECT plan,cost_cents FROM partner_prices WHERE partner_id=?').bind(partnerId).all<{ plan: string; cost_cents: number }>()).results : []
  let products: Product[] | null
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const supply = cachedCatalogProducts(env)
    // Keep the optional check within the 1.5s main storefront budget. The
    // shared request can still populate the cache for the next visitor.
    products = partnerId ? await supply : await Promise.race([
      supply, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 800) }),
    ])
  } catch { products = null }
  finally { clearTimeout(timer) }
  return plans.map(plan => {
    if (!needsSupply(plan)) return plan
    let saleIssue: string | undefined
    try {
      const product = products?.find(p => p?.product_code === map[plan.id])
      const cost = costs.find(c => c.plan === plan.id)?.cost_cents
      if (!products) saleIssue = '供货状态暂时无法核对，请稍后刷新；已有订单仍可处理。'
      else if (!eligible(plan.id, product, plan.price_cents)) saleIssue = '套餐供货状态或售价需核对，暂停售卖。'
      else if (partnerId && (cost === undefined || cost < amountCents(product.supply_price))) saleIssue = '代理供货价低于上游成本，请联系平台核对，暂停售卖。'
    } catch { saleIssue = '供货信息暂时无法核对，请联系平台。' }
    return { ...plan, enabled: saleIssue ? 0 : plan.enabled, ...(saleIssue ? { saleIssue } : {}) }
  })
}
// Only authorized, live orders get this immutable snapshot. No network write here.
export async function supplierSnapshot(env: Env, plan: string, price: number, partnerCost?: number) {
  if (!checkoutEnabled(env)) throw new ApiError('真实购买尚未开放。', 409)
  if (env.RECHARGE_COLLECTION_MODE && env.RECHARGE_COLLECTION_MODE !== 'platform_collect') throw new ApiError('当前接入仅支持平台代收。', 503)
  const code = productMap(env)[plan]
  const product = code ? (await supplierProducts(env)).find(p => p.product_code === code) : undefined
  if (!eligible(plan, product, price)) throw new ApiError('该套餐暂不可售或价格已更新，请刷新商品。', 409)
  if (partnerCost !== undefined && partnerCost < amountCents(product.supply_price)) throw new ApiError('该代理套餐供货价需重新核对，请联系平台支持。', 409)
  const methods = await request<{ code: string }[]>(env, '/payment-methods')
  if (!Array.isArray(methods) || !methods.some(m => m.code === 'alipay')) throw new ApiError('支付宝通道暂不可用，请稍后重试。', 409)
  return { account: config(env).account, product: product.product_code, notify: notifyUrl(env) }
}
export function snapshotStatement(env: Env, id: string, snapshot: Awaited<ReturnType<typeof supplierSnapshot>>, price: number): Statement {
  const raw = JSON.stringify({ merchant_order_no: id, product_code: snapshot.product, quantity: 1, sale_amount: amountText(price), collection_mode: 'platform_collect', delivery_mode: 'auto_recharge', payment_channel: 'alipay', notify_url: snapshot.notify })
  return env.INTEREST_DB.prepare("INSERT INTO recharge_orders(order_id,account,product_code,collection_mode,create_body,updated_at) SELECT id,?,?,'platform_collect',?,? FROM orders WHERE id=? AND mode='live' ON CONFLICT(order_id) DO NOTHING").bind(snapshot.account, snapshot.product, raw, Date.now(), id)
}
async function locked<T>(env: Env, row: SupplierOrder, run: (fresh: SupplierOrder) => Promise<T>) {
  accountFor(env, row)
  const token = crypto.randomUUID(); const now = Date.now()
  await env.INTEREST_DB.prepare('UPDATE recharge_orders SET lease_token=?,lease_until=? WHERE order_id=? AND lease_until<=?').bind(token, now + 45000, row.order_id, now).run()
  const fresh = await findRechargeOrder(env, row.order_id)
  if (fresh?.lease_token !== token) throw new ApiError('订单正在同步，请稍后刷新。', 409)
  try { return await run(fresh) }
  finally { await env.INTEREST_DB.prepare('UPDATE recharge_orders SET lease_token=NULL,lease_until=0,updated_at=CASE WHEN notify_version>checked_notify_version THEN 0 ELSE ? END WHERE order_id=? AND lease_token=?').bind(Date.now(), row.order_id, token).run() }
}
class CreditPackMismatch extends Error {}
// A pack hold changes what the buyer can do even if the payment status stays
// unchanged. Version it in the same batch so a late response cannot restore a QR.
function packVersion(env: Env, row: SupplierOrder, order: Order, now: number, verifiedAt: number | null) {
  return env.INTEREST_DB.prepare(`UPDATE orders SET version=version+1,updated_at=?
    WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=orders.id
      AND t.lease_token=? AND t.lease_until>? AND t.verified_at IS ?)`)
    .bind(now, order.id, order.version, row.lease_token, now, verifiedAt)
}
async function applyRemoteOrder(env: Env, row: SupplierOrder, remote: RemoteOrder, refreshCashier: ReadIntent | false = 'auto',
  { attempt, settledRefundCents }: { attempt?: Attempt | null; settledRefundCents?: number } = {}) {
  const order = await getOrder(env, row.order_id)
  if (!remote || typeof remote.order_id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(remote.order_id)
      || (row.remote_id && row.remote_id !== remote.order_id) || remote.merchant_order_no !== order.id) throw new Error('Supplier order mismatch')
  // A verified refund can be recorded without optional pack metadata. It
  // must cover exactly the confirmed total and can never authorize delivery.
  const wrongPack = remote.product_code !== row.product_code || remote.quantity !== 1
  const newPack = isNewCreditPack(order.plan)
  const recheckingPack = row.remote_id && row.financial_hold && row.verified_at === null
  const settling = settledRefundCents !== undefined && settledRefundCents > 0 && order.refund_hold
    && ['refunded', 'partially_refunded'].includes(remote.payment_status)
    && amountCents(remote.refunded_amount ?? '0.00') === settledRefundCents
  if (!matchesCreditPack(order.plan, remote) || (newPack
      && (wrongPack || (recheckingPack && remote.credits_quantity === undefined && !settling)))) {
    // Pin the original ID even on creation. Only a verified read of that order
    // may release the hold below, subject to the existing refund checks.
    const now = Date.now()
    const held = await env.INTEREST_DB.batch([
      env.INTEREST_DB.prepare(`UPDATE recharge_orders
        SET remote_id=COALESCE(remote_id,?),financial_hold=1,verified_at=NULL,payment_qr=NULL
        WHERE order_id=? AND lease_token=? AND lease_until>?`)
        .bind(remote.order_id, row.order_id, row.lease_token, now),
      ...(!recheckingPack ? [packVersion(env, row, order, now, null)] : []),
      env.INTEREST_DB.prepare('SELECT 1 FROM recharge_orders WHERE order_id=? AND lease_token=? AND lease_until>?')
        .bind(row.order_id, row.lease_token, now),
    ])
    if (!(held.at(-1) as { results: unknown[] }).results.length) throw new ApiError('本次操作已超时，请刷新原订单核对后再试。', 409)
    throw new CreditPackMismatch('Supplier credit pack mismatch')
  }
  if (wrongPack || remote.currency !== 'CNY' || remote.collection_mode !== 'platform_collect' || remote.payment_scope !== 'retail' || remote.delivery_mode !== 'auto_recharge' || amountCents(remote.sale_amount) !== order.price_cents || !['pending', 'paid', 'expired', 'closed', 'partially_refunded', 'refunded'].includes(remote.payment_status)) throw new Error('Supplier order mismatch')
  if (JSON.parse(row.create_body).payment_channel !== 'alipay' || (remote.payment_channel !== undefined && remote.payment_channel !== 'alipay')) throw new Error('Supplier payment channel mismatch')
  const expires = Date.parse(remote.expires_at)
  if (!Number.isFinite(expires)) throw new Error('Invalid expiry')
  let paymentUrl: string | null = null; let linkError: unknown
  try { if (remote.payment_status === 'pending' && env.RECHARGE_PAYMENT_CODE_ENABLED !== 'true') { const link = paymentLink(env, remote.qr_payload); cashierLink(env, link, remote.order_id); paymentUrl = link } }
  catch (error) { linkError = error }
  const supply = amountCents(remote.supply_amount); const margin = marginCents(remote.merchant_margin); const refunded = amountCents(remote.refunded_amount ?? '0.00')
  // A price adjustment consumes part of the original payment, but is funded
  // by the supplier. Only ordinary refunds affect our balance and commission.
  const adjustment = amountCents(remote.price_adjustment_amount === undefined ? '0.00' : remote.price_adjustment_amount)
  const returned = refunded + adjustment
  if (supply > order.price_cents || margin < -supply || margin > order.price_cents - refunded || returned > order.price_cents
    || (['pending','closed','expired','paid'].includes(remote.payment_status) && returned > 0)
    || (remote.payment_status === 'refunded' && returned !== order.price_cents)
    || (remote.payment_status === 'partially_refunded' && (returned === 0 || returned === order.price_cents))) throw new Error('Supplier financial mismatch')
  // A stale snapshot can still be displayed from cache, but can never
  // authorize a financial operation. Conflicting totals need another read.
  if (refunded < row.refunded_cents || adjustment < row.price_adjustment_cents ||
      (remote.fulfillment_resolution === 'refunded' && remote.payment_status !== 'refunded')) {
    if (refunded > row.refunded_cents || adjustment > row.price_adjustment_cents || remote.fulfillment_resolution === 'refunded') {
      await env.INTEREST_DB.prepare('UPDATE recharge_orders SET financial_hold=1 WHERE order_id=? AND lease_token=?')
        .bind(row.order_id, row.lease_token).run()
    }
    return false
  }
  if (row.payment_status !== 'pending' && remote.payment_status !== row.payment_status &&
      !['paid','partially_refunded','refunded'].includes(remote.payment_status)) return false
  const paid = ['paid', 'partially_refunded', 'refunded'].includes(remote.payment_status)
  const closed = ['closed', 'expired'].includes(remote.payment_status)
  const completed = remote.fulfillment_status === 'succeeded' && paid && refunded === 0
  // A task may finish and stop polling during a pack hold. A channel pause
  // can outlast the hold. Only reuse a verified result on a compatible read.
  const result = attempt?.status === 'succeeded' ? 'success'
    : attempt?.status === 'failed' || attempt?.status === 'cancelled' ? 'failed' : null
  const resumeTask = (newPack || !isCodexCreditsPlan(order.plan)) && attempt?.remote_id && result
    && (order.status === 'processing' || (order.status === 'failed' && result === 'success'))
    && remote.payment_status === 'paid' && !remote.fulfillment_resolution && !remote.fulfillment_paused
    && (result === 'success'
      ? remote.fulfillment_status == null && !remote.retry_allowed
        && (remote.fulfillment_next_action == null || remote.fulfillment_next_action === 'none')
      : remote.fulfillment_next_action !== 'wait' && (remote.fulfillment_status == null || remote.fulfillment_status === attempt.status))
  // The original order can withdraw permission while the task is cooling.
  // Unsubmitted orders often say retry_allowed=false: this is not a veto
  // on the first submission, nor on replay of an unknown original key.
  const busy = remote.fulfillment_paused === true || remote.fulfillment_resolution === 'manual'
    || remote.fulfillment_status === 'queued' || remote.fulfillment_status === 'running'
  const hasRetryAdvice = busy || remote.retry_allowed !== undefined || remote.fulfillment_next_action !== undefined
  const blockRetry = hasRetryAdvice ? Number(remote.retry_allowed !== true || remote.fulfillment_next_action !== 'resubmit'
    || busy) : null
  const deadline = paymentDeadline(order.created_at, expires)
  const payable = remote.payment_status === 'pending' && deadline > Date.now() && order.status === 'pending' && order.payment_status === 'unpaid' && !order.redemption_blocked && !order.refund_hold && !order.refunded_cents
  const event = crypto.randomUUID(); const now = Date.now()
  const confirmation = await env.INTEREST_DB.batch([
    env.INTEREST_DB.prepare(`UPDATE recharge_orders SET remote_id=?,payment_status=?,
      payment_qr=CASE WHEN ?=1 AND payment_url IS ? AND expires_at=? THEN payment_qr ELSE NULL END,payment_url=?,expires_at=?,
      supply_cents=?,merchant_margin_cents=?,reported_margin_cents=?,refunded_cents=?,price_adjustment_cents=?,verified_at=?,
      fulfillment_succeeded_at=COALESCE(fulfillment_succeeded_at,?),
      order_retry_blocked=CASE WHEN ? IS NOT NULL AND EXISTS(
        SELECT 1 FROM recharge_redemptions WHERE order_id=recharge_orders.order_id AND remote_id IS NOT NULL
      ) THEN ? ELSE order_retry_blocked END,
      financial_hold=CASE WHEN ?=(SELECT refunded_cents FROM orders WHERE id=?) THEN 0 ELSE 1 END
      WHERE order_id=? AND lease_token=? AND lease_until>? AND (remote_id IS NULL OR remote_id=?) AND refunded_cents<=? AND price_adjustment_cents<=?
        AND (payment_status='pending' OR (payment_status IN ('closed','expired') AND ? IN ('paid','partially_refunded','refunded'))
          OR (payment_status='paid' AND ? IN ('partially_refunded','refunded')) OR (payment_status='partially_refunded' AND ?='refunded') OR payment_status=?)`)
      .bind(remote.order_id, remote.payment_status, Number(payable), paymentUrl, expires, remote.payment_status === 'pending' ? paymentUrl : null, expires,
        supply, Math.max(0, margin), margin, refunded, adjustment, now, completed ? now : null, blockRetry, blockRetry,
        refunded, order.id, order.id, row.lease_token, now, remote.order_id, refunded, adjustment,
        remote.payment_status, remote.payment_status, remote.payment_status, remote.payment_status),
    env.INTEREST_DB.prepare("UPDATE recharge_api_reads SET verified_at=? WHERE account=? AND resource=? AND poll_stop=1 AND EXISTS(SELECT 1 FROM recharge_orders WHERE order_id=? AND lease_token=? AND lease_until>? AND verified_at=? AND payment_status=? AND refunded_cents=? AND price_adjustment_cents=?)")
      .bind(now, row.account, '/orders/' + remote.order_id, row.order_id, row.lease_token, now, now, remote.payment_status, refunded, adjustment),
    // Re-reading a closed or expired order must not create another closure
    // event. A later verified settlement still recovers a cancelled checkout.
    env.INTEREST_DB.prepare(`UPDATE orders SET payment_status=CASE WHEN ?=1 THEN 'paid' ELSE payment_status END,
      status=CASE WHEN ?=1 AND status IN ('pending','cancelled') THEN 'session' WHEN ?=1 AND status='pending' THEN 'cancelled' ELSE status END,
      updated_at=?,version=version+1,last_event_id=?
      WHERE id=? AND mode='live' AND payment_status='unpaid' AND (?=1 OR (?=1 AND status='pending'))
        AND EXISTS(SELECT 1 FROM recharge_orders WHERE order_id=orders.id AND remote_id=? AND lease_token=? AND lease_until>?
          AND verified_at=? AND payment_status=?)`)
      .bind(Number(paid), Number(paid), Number(closed), now, event, row.order_id, Number(paid), Number(closed),
        remote.order_id, row.lease_token, now, now, remote.payment_status),
    env.INTEREST_DB.prepare("INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at) SELECT ?,id,'system',?,?,status,?,version,? FROM orders WHERE id=? AND last_event_id=?")
      .bind(event, paid ? 'payment-confirmed' : 'payment-closed', order.status, paid ? '支付渠道已核验收款，等待提交充值资料' : '支付渠道已确认订单关闭', now, row.order_id, event),
    ...(resumeTask ? [
      env.INTEREST_DB.prepare(`UPDATE orders SET status=?,updated_at=?,version=version+1,last_event_id=?
        WHERE id=? AND mode='live' AND is_test=0 AND status=? AND payment_status='paid'
          AND redemption_blocked=0 AND refund_hold=0 AND refunded_cents=0
          AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=orders.id AND t.remote_id=? AND t.verified_at=?
            AND t.lease_token=? AND t.lease_until>? AND t.financial_hold=0 AND t.refunded_cents=0 AND t.payment_status='paid')
          AND EXISTS(SELECT 1 FROM recharge_redemptions a WHERE a.order_id=orders.id AND a.id=?
            AND a.remote_id=? AND a.status=? AND a.progress_version=?
            AND a.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=orders.id))`)
        .bind(result, now, event, order.id, order.status, remote.order_id, now, row.lease_token, now,
          attempt.id, attempt.remote_id, attempt.status, attempt.progress_version),
      env.INTEREST_DB.prepare(`INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at)
        SELECT ?,id,'system','recharge-status',?,status,'已核对原商品及充值任务结果',version,?
        FROM orders WHERE id=? AND last_event_id=? AND status=?`).bind(event, order.status, now, order.id, event, result),
    ] : []),
    // Pending refund accounting owns its version. Previously booked refunds
    // must not prevent a later pack release from advancing the version.
    ...(recheckingPack && refunded === order.refunded_cents ? [packVersion(env, row, order, now, now)] : []),
    // A new order starts frozen until its first signed snapshot. Check the
    // resulting hold, including any refund receipt that arrived during the read.
    ...(payable && refreshCashier ? [env.INTEREST_DB.prepare(`SELECT 1 FROM recharge_orders
      WHERE order_id=? AND remote_id=? AND payment_status='pending' AND financial_hold=0 AND lease_token=? AND lease_until>?`)
      .bind(row.order_id, remote.order_id, row.lease_token, now)] : []),
  ])
  if (linkError) throw linkError
  // Manual upstream fulfillment can complete the order while its historical
  // automatic attempts remain failed. Keep those attempts and the no-resubmit
  // marker intact; only the validated original order can confirm this success.
  if (completed) {
    const current = await getOrder(env, row.order_id)
    const completion = crypto.randomUUID()
    await env.INTEREST_DB.batch([
      env.INTEREST_DB.prepare("UPDATE orders SET status='success',updated_at=?,version=version+1,last_event_id=? WHERE id=? AND version=? AND mode='live' AND is_test=0 AND payment_status='paid' AND status<>'success' AND refund_hold=0 AND refunded_cents=0 AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=orders.id AND t.remote_id=? AND t.lease_token=? AND t.lease_until>? AND t.fulfillment_succeeded_at IS NOT NULL AND (t.payment_status='paid' OR t.price_adjustment_cents>0) AND t.financial_hold=0 AND t.refunded_cents=0)")
        .bind(now, completion, current.id, current.version, remote.order_id, row.lease_token, Date.now()),
      env.INTEREST_DB.prepare("INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at) SELECT ?,id,'system','platform-fulfillment-completed',?,'success','平台原订单已核验充值完成',version,? FROM orders WHERE id=? AND last_event_id=?")
        .bind(completion, current.status, now, current.id, completion),
    ])
  }
  // Commit the signed order identity before the optional cashier bridge. A QR
  // timeout must never force a second supplier create or erase verified payment.
  if (payable && refreshCashier && (confirmation.at(-1) as { results: unknown[] }).results.length) {
    await refreshPaymentQr(env, row, paymentUrl, remote, deadline, refreshCashier)
  }
  return true
}
async function refreshPaymentQr(env: Env, row: SupplierOrder, paymentUrl: string | null, remote: PaymentOrder, deadline: number, intent: ReadIntent) {
  let qr: string | null
  try { qr = await paymentQr(env, paymentUrl, remote, deadline, intent, row.lease_until) }
  catch (error) {
    // A rate limit does not revoke a previously validated QR. The order
    // update above already drops it if the identity or deadline changed.
    if (error instanceof RechargeReadDeferred || (error instanceof RechargeError && error.upstreamStatus === 429)) return
    if (!(error instanceof RechargeError) || !error.retryable || ['invalid_payment_response', 'invalid_response'].includes(error.code)) await env.INTEREST_DB.prepare('UPDATE recharge_orders SET payment_qr=NULL WHERE order_id=? AND remote_id=? AND lease_token=? AND lease_until>?').bind(row.order_id, remote.order_id, row.lease_token, Date.now()).run()
    throw error
  }
  await env.INTEREST_DB.prepare("UPDATE recharge_orders SET payment_qr=? WHERE order_id=? AND remote_id=? AND payment_status='pending' AND financial_hold=0 AND lease_token=? AND lease_until>? AND expires_at>? AND EXISTS(SELECT 1 FROM orders WHERE id=recharge_orders.order_id AND status='pending' AND payment_status='unpaid' AND redemption_blocked=0 AND refund_hold=0 AND refunded_cents=0 AND created_at>?)").bind(qr, row.order_id, remote.order_id, row.lease_token, Date.now(), Date.now(), Date.now() - PAYMENT_WINDOW_MS).run()
}
// A status poll can consume the order window just before a manual refresh.
// Only the independently signed payment-code endpoint revalidates all of
// these fields itself. Never use a cached legacy cashier URL for this.
async function recoverStoppedQr(env: Env, row: SupplierOrder, order: Order) {
  if (env.RECHARGE_PAYMENT_CODE_ENABLED !== 'true' || !row.remote_id || !row.verified_at || !row.expires_at ||
      row.payment_qr || row.payment_status !== 'pending' || order.status !== 'pending' || order.payment_status !== 'unpaid' ||
      row.financial_hold || order.refund_hold || order.refunded_cents || order.redemption_blocked) return
  const deadline = paymentDeadline(order.created_at, row.expires_at)
  if (deadline <= Date.now() || !await pollStopped(env, '/orders/' + row.remote_id + '/payment-code')) return
  await refreshPaymentQr(env, row, null, {
    order_id: row.remote_id, merchant_order_no: order.id, sale_amount: amountText(order.price_cents),
    payment_status: row.payment_status, delivery_mode: 'auto_recharge', expires_at: new Date(row.expires_at).toISOString(),
  }, deadline, 'manual')
}
const creationResource = (id: string) => '/order-creation/' + id
async function ensureRemote(env: Env, row: SupplierOrder, intent: ReadIntent) {
  if (row.remote_id) return row
  const order = await expireRechargeOrder(env, await getOrder(env, row.order_id))
  // Recover only an already attempted idempotent write after timeout; no new payment entrance.
  const recovering = !!row.attempted_at && order.status === 'cancelled' && paymentDeadline(order.created_at, row.expires_at) <= Date.now()
  if (order.mode !== 'live' || order.redemption_blocked || order.refund_hold || order.refunded_cents || (order.status !== 'pending' && !recovering)) throw new ApiError('当前订单不能创建支付。', 409)
  // Existing attempted writes may be recovered after the new-sales switch is disabled.
  if (!row.attempted_at && !checkoutEnabled(env)) throw new ApiError('真实购买尚未开放。', 409)
  // Until creation returns a remote ID, apply the supplier's backoff to
  // this one immutable idempotency key, never to unrelated checkouts.
  const resource = creationResource(row.order_id)
  const previous = row.attempted_at ? await readWindow(env, row.account, resource) : null
  if (previous) {
    const remaining = Math.ceil((previous.next_allowed_at - Date.now()) / 1000)
    if (remaining > 0 || (previous.poll_stop && intent === 'auto')) throw new RechargeReadDeferred(remaining > 0 ? remaining : null, !!previous.poll_stop)
  }
  await env.INTEREST_DB.prepare('UPDATE recharge_orders SET attempted_at=COALESCE(attempted_at,?) WHERE order_id=?').bind(Date.now(), row.order_id).run()
  let remote: RemoteOrder
  try { remote = await request<RemoteOrder>(env, '/orders', row.create_body, 'order:' + row.order_id, row.lease_until) }
  catch (error) {
    if (error instanceof RechargeError && (error.pollStop || error.retryAfter || !error.retryable)) {
      await saveWindow(env, row.account, resource, !!previous?.poll_stop || error.pollStop || !error.retryable, error.retryAfter ?? 0)
    }
    throw error
  }
  if (previous) await env.INTEREST_DB.prepare('DELETE FROM recharge_api_reads WHERE account=? AND resource=?').bind(row.account, resource).run()
  await applyRemoteOrder(env, row, remote, intent)
  return (await findRechargeOrder(env, row.order_id))!
}
function failureMessage(failure: string | null, category: string | null, expiryHint: string | null = null, canRetry = false) {
  if (failure === 'account_has_subscription') return subscriptionFailureMessage(expiryHint, canRetry)
  return failure && failure !== 'other' && Object.hasOwn(failureMessages, failure) ? failureMessages[failure] : category && Object.hasOwn(categoryMessages, category) ? categoryMessages[category] : failureMessages.other
}
async function revokeRetry(env: Env, attempt: Attempt, row: SupplierOrder) {
  if (attempt.fallback) await env.INTEREST_DB.prepare(`UPDATE recharge_redemptions SET fallback=0 WHERE id=? AND progress_version=?
    AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=recharge_redemptions.order_id AND t.lease_token=? AND t.lease_until>?)`)
    .bind(attempt.id, attempt.progress_version, row.lease_token, Date.now()).run()
}
async function applyRedemption(env: Env, row: SupplierOrder, attempt: Attempt, remote: Redemption) {
  if (!remote || !/^[A-Za-z0-9_-]{1,128}$/.test(remote.redemption_id) || remote.order_id !== row.remote_id || (attempt.remote_id && attempt.remote_id !== remote.redemption_id) || !['queued', 'running', 'succeeded', 'failed', 'cancelled'].includes(remote.status) || typeof remote.fallback_recharge_available !== 'boolean') throw new Error('Redemption mismatch')
  const remoteNumber = remote.attempt_no ?? attempt.remote_attempt_no
  if (remote.attempt_no !== undefined) {
    if (!Number.isSafeInteger(remote.attempt_no) || remote.attempt_no < 1 || (attempt.remote_attempt_no !== null && remote.attempt_no !== attempt.remote_attempt_no)) throw new Error('Redemption attempt mismatch')
    // Local rejected submissions never consumed a platform attempt. Bind the
    // number from this original-key response, but reject reusing an older task.
    const older = await env.INTEREST_DB.prepare('SELECT MAX(remote_attempt_no) number FROM recharge_redemptions WHERE order_id=? AND attempt_no<?').bind(attempt.order_id, attempt.attempt_no).first<{ number: number | null }>()
    if (older?.number != null && remote.attempt_no <= older.number) throw new Error('Stale redemption attempt')
  }
  const version = remote.progress_version ?? 0
  if (!Number.isSafeInteger(version) || version < 0) throw new Error('Invalid progress version')
  // An unchanged positive version may update retry permissions, but cannot
  // change the task state. A verified full refund can cancel a historical
  // review without advancing its progress. Unversioned suppliers use zero.
  const conflicting = version > 0 && version === attempt.progress_version && remote.status !== attempt.status
  const refundCancellation = conflicting && remote.status === 'cancelled'
    && (await findRechargeOrder(env, row.order_id))?.payment_status === 'refunded'
  if (version < attempt.progress_version || (conflicting && !refundCancellation) || (terminal(attempt.status) && remote.status !== attempt.status &&
      !(remote.status === 'succeeded' && version > attempt.progress_version))) {
    await revokeRetry(env, attempt, row)
    return false
  }
  // A historical task can retain its old failure flags even after a new
  // attempt or a full refund. It cannot grant another submission.
  const retryAllowed = remote.retry_allowed === true && remote.next_action === 'resubmit'
    && remote.recovery_action !== 'refund' && ['failed', 'cancelled'].includes(remote.status)
    && remote.paused !== true && remote.fulfillment_resolution !== 'manual'
    && remote.fulfillment_resolution !== 'refunded' && remote.payment_status !== 'refunded'
    && (remote.latest_redemption_id == null || remote.latest_redemption_id === remote.redemption_id)
    && (remote.latest_attempt_no == null || remote.latest_attempt_no === remoteNumber)
  const resultCode = publicCode(remote.result_code, resultStages) as keyof typeof resultStages | null
  const resultStage = resultCode ? resultStages[resultCode] : null
  // Contradictory terminal claims must not release a new attempt or mark success.
  if (resultStage && ((remote.status === 'succeeded' && resultStage !== 'completed') || (['failed', 'cancelled'].includes(remote.status) && !['failed', 'cancelled'].includes(resultStage)))) throw new Error('Redemption result mismatch')
  const stage = rechargeStage(remote.progress_stage) ?? (['queued', 'running'].includes(remote.status) && resultStage && ['completed', 'failed', 'cancelled'].includes(resultStage) ? null : resultStage)
  const category = publicCode(remote.error_category, categoryMessages)
  const progressTime = remote.progress_updated_at == null ? null : Date.parse(remote.progress_updated_at)
  if (progressTime !== null && !Number.isFinite(progressTime)) throw new Error('Invalid progress time')
  const acceptProgress = version > attempt.progress_version || (version === 0 && (attempt.progress_stage === null || remote.progress_version === undefined))
  const active = remote.status === 'queued' || remote.status === 'running'
  const reportedStage = acceptProgress ? stage : attempt.progress_stage
  const failure = publicCode(remote.failure_code, failureMessages) ?? (remote.failure_code == null ? null : 'other')
  const diagnosis = rechargeIssue(remote.message)
  const paused = remote.paused === true || (failure && failure !== 'other') || (!reportedStage && !resultStage && category === 'confirmation' && diagnosis)
  const publicStage = active && paused && reportedStage !== 'requires_action' ? 'review' : reportedStage
  const publicTime = acceptProgress ? progressTime : attempt.progress_updated_at
  const event = crypto.randomUUID(); const now = Date.now(); const order = await getOrder(env, row.order_id)
  const status = remote.status === 'succeeded' ? 'success' : ['failed', 'cancelled'].includes(remote.status) ? 'failed' : 'processing'
  const finished = remote.finished_at === null ? null : Date.parse(remote.finished_at)
  if (finished !== null && !Number.isFinite(finished)) throw new Error('Invalid completion time')
  const expiryHint = remote.status === 'failed' && failure === 'account_has_subscription' ? subscriptionExpiryHint(remote.message) ?? (remote.message === undefined && attempt.failure_code === failure ? attempt.subscription_expires_hint : null) : null
  const masked = maskedRechargeEmail(remote.account_email_masked)
  const review = needsRechargeReview(remote.status, publicStage)
  // A cancellation after review can omit the original diagnosis. Keep it on
  // this attempt only, never when charging resumes or a success is confirmed.
  const issue = review || remote.status === 'failed' || remote.status === 'cancelled'
    ? diagnosis ?? (remote.status === 'cancelled' || (review && remote.message == null) ? attempt.issue_code : null)
    : null
  await env.INTEREST_DB.batch([
    env.INTEREST_DB.prepare(`UPDATE recharge_redemptions SET remote_id=?,remote_attempt_no=COALESCE(?,remote_attempt_no),status=?,fallback=?,failure_code=?,issue_code=?,subscription_expires_hint=?,error_category=?,result_code=?,account_email_masked=?,finished_at=?,progress_stage=?,progress_version=?,progress_updated_at=?
      WHERE id=? AND order_id=? AND progress_version=? AND status=? AND remote_id IS ?
        AND attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=?)
        AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=recharge_redemptions.order_id AND t.lease_token=? AND t.lease_until>?)`)
      .bind(remote.redemption_id, remoteNumber, remote.status, Number(retryAllowed), failure, issue, expiryHint, category, resultCode, masked, finished, publicStage, version, publicTime,
        attempt.id, row.order_id, attempt.progress_version, attempt.status, attempt.remote_id, row.order_id, row.lease_token, now),
    env.INTEREST_DB.prepare(`UPDATE orders SET status=?,started_at=COALESCE(started_at,?),updated_at=?,version=version+1,last_event_id=?
      WHERE id=? AND mode='live' AND payment_status='paid' AND redemption_blocked=0 AND refund_hold=0 AND refunded_cents<price_cents AND status<>? AND status<>'success'
        AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=orders.id AND (t.payment_status='paid' OR (t.price_adjustment_cents>0 AND ?='success'))
          AND t.financial_hold=0 AND t.refunded_cents=0 AND t.lease_token=? AND t.lease_until>?)
        AND EXISTS(SELECT 1 FROM recharge_redemptions a WHERE a.id=? AND a.status=? AND a.progress_version=? AND a.remote_id=?
          AND a.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=orders.id))`)
      .bind(status, now, now, event, row.order_id, status, status, row.lease_token, now, attempt.id, remote.status, version, remote.redemption_id),
    env.INTEREST_DB.prepare("INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at) SELECT ?,id,'system','recharge-status',?,status,?,version,? FROM orders WHERE id=? AND last_event_id=?")
      .bind(event, order.status, status === 'success' ? '充值服务已确认完成' : status === 'failed' ? failureMessage(failure, category, expiryHint) : '充值任务已受理，等待完成', now, row.order_id, event),
  ])
  return true
}
// Once a verified refund is ahead of local accounting, reserve the next
// order read for a fresh verification + atomic import. A normal poll must
// neither extend the provider cooldown nor touch the reconciliation lease.
async function refundNeedsOrderRead(env: Env, row: SupplierOrder, order: Order) {
  if (!order.refund_hold) return row.financial_hold && row.refunded_cents > order.refunded_cents
  // A local refund can be confirmed before its matching order read is due.
  // Leave pending applications and unconfirmed manual refunds queryable.
  return Boolean(await env.INTEREST_DB.prepare(`SELECT 1 FROM refund_cases r JOIN recharge_refunds f ON f.case_id=r.id
    WHERE r.order_id=? AND r.status='approved' AND f.status='succeeded'`).bind(order.id).first())
}
const stoppedByServer = (e: unknown) => e instanceof RechargeError && !(e instanceof RechargeReadDeferred) && e.pollStop
async function acknowledgeNotice(env: Env, row: SupplierOrder, orderChecked: boolean, taskChecked: boolean) {
  if (row.notify_version <= row.checked_notify_version) return
  await env.INTEREST_DB.batch([
    env.INTEREST_DB.prepare('UPDATE recharge_orders SET order_checked_notify_version=MAX(order_checked_notify_version,?),redemption_checked_notify_version=MAX(redemption_checked_notify_version,?) WHERE order_id=? AND lease_token=?').bind(orderChecked ? row.notify_version : 0, taskChecked ? row.notify_version : 0, row.order_id, row.lease_token),
    env.INTEREST_DB.prepare('UPDATE recharge_orders SET checked_notify_version=MAX(checked_notify_version,MIN(order_checked_notify_version,redemption_checked_notify_version)) WHERE order_id=? AND lease_token=?').bind(row.order_id, row.lease_token),
  ])
}
async function syncUnlocked(env: Env, row: SupplierOrder, intent: ReadIntent = 'auto') {
  const strict = intent === 'operation'
  const current = await expireRechargeOrder(env, await getOrder(env, row.order_id))
  if (await refundNeedsOrderRead(env, row, current)) {
    if (strict) throw new ApiError('退款正在核对，不能再次提交充值。', 409)
    return current
  }
  if (!row.remote_id && !row.attempted_at && current.status === 'cancelled') return current
  const orderNotice = row.notify_version > row.order_checked_notify_version
  let ready: SupplierOrder
  try { ready = await ensureRemote(env, row, orderNotice ? 'event' : intent) }
  catch (error) {
    if (error instanceof RechargeError && !(error instanceof RechargeReadDeferred) && (error.pollStop || !error.retryable)) {
      await acknowledgeNotice(env, row, true, true)
    }
    if (intent === 'auto' && error instanceof RechargeError && error.pollStop) return current
    throw error
  }
  const attempt = await latestAttempt(env, row.order_id)
  const order = await getOrder(env, row.order_id)
  const needsTerminal = attempt && terminal(attempt.status) && order.status !== (attempt.status === 'succeeded' ? 'success' : 'failed') && !order.redemption_blocked && !order.refund_hold && order.refunded_cents < order.price_cents
  // Only a new notification can reopen a stopped resource from the queue.
  // Each resource consumes the notification separately, even across restarts.
  const taskNotice = row.notify_version > row.redemption_checked_notify_version
  const orderPath = '/orders/' + ready.remote_id
  const taskPath = attempt?.remote_id && (!terminal(attempt.status) || needsTerminal || ['failed', 'cancelled'].includes(attempt.status) || taskNotice)
    ? '/redemptions/' + attempt.remote_id : null
  // A saved retry must validate both resources together. Reading one early
  // can indefinitely push its next deadline past the other resource's.
  if (strict && taskPath && order.status === 'failed') {
    const windows = await Promise.all([orderPath, taskPath].map(path => readWindow(env, row.account, path)))
    const remaining = Math.ceil((Math.max(...windows.map(w => w?.next_allowed_at ?? 0)) - Date.now()) / 1000)
    if (remaining > 0) throw new RechargeReadDeferred(remaining)
  }
  const [remoteOrder, redemption] = await Promise.allSettled([
    row.remote_id || orderNotice ? readResource<RemoteOrder>(env, orderPath, orderNotice ? 'event' : intent, row.lease_until) : Promise.resolve(null),
    taskPath ? readResource<Redemption>(env, taskPath, taskNotice ? 'event' : intent, row.lease_until) : Promise.resolve(null),
  ])
  const failures: unknown[] = []
  let orderSynced = false; let redemptionSynced = false
  // Each successful read consumes its own upstream polling window. Save it even
  // when the other resource is deferred or unavailable, applying finance first.
  // A fresh 429 stop consumes this wake-up. A local cooldown has not made
  // any request yet and must leave its notice pending.
  if (remoteOrder.status === 'rejected') {
    if (intent === 'manual' && !orderNotice && remoteOrder.reason instanceof RechargeReadDeferred) {
      await recoverStoppedQr(env, ready, order)
    }
    orderSynced = stoppedByServer(remoteOrder.reason)
    failures.push(remoteOrder.reason)
  } else {
    try {
      orderSynced = !remoteOrder.value || await applyRemoteOrder(env, ready, remoteOrder.value, orderNotice ? 'event' : intent, { attempt })
      if (!orderSynced && strict) throw new ApiError('平台订单快照已过期，请重新核对。', 409)
      if (!orderSynced) orderSynced = await pollStopped(env, orderPath)
    } catch (error) {
      orderSynced = !!ready.remote_id && await pollStopped(env, '/orders/' + ready.remote_id)
      failures.push(error)
    }
  }
  if (redemption.status === 'rejected') {
    redemptionSynced = stoppedByServer(redemption.reason)
    if (redemptionSynced && attempt) await revokeRetry(env, attempt, ready)
    failures.push(redemption.reason)
  } else {
    try {
      redemptionSynced = !attempt || !redemption.value || await applyRedemption(env, ready, attempt, redemption.value)
      if (!redemptionSynced && strict) throw new ApiError('充值任务快照已过期，请重新核对。', 409)
      if (!redemptionSynced && taskPath) redemptionSynced = await pollStopped(env, taskPath)
    } catch (error) {
      redemptionSynced = !!taskPath && await pollStopped(env, taskPath)
      if (redemptionSynced && attempt) await revokeRetry(env, attempt, ready)
      failures.push(error)
    }
  }
  await acknowledgeNotice(env, row, orderSynced, redemptionSynced)
  if (strict && failures.length) throw failures[0]
  const failure = failures.find(error => !(error instanceof RechargeReadDeferred) && !(intent === 'auto' && stoppedByServer(error)))
  if (failure) throw failure
  return expireRechargeOrder(env, await getOrder(env, row.order_id))
}
export async function syncRechargeOrder(env: Env, order: Order, force = false) {
  if (order.mode !== 'live' || order.is_test) return order
  order = await expireRechargeOrder(env, order)
  const row = await findRechargeOrder(env, order.id)
  if (!row || await refundNeedsOrderRead(env, row, order) || (!force && (row.lease_until > Date.now() || Date.now() - row.updated_at < 3000))) return order
  // Idle input steps have no new task to poll. Avoid competing with a customer's
  // credential submission for the same lease; manual refresh/Cron still query.
  if (!force && row.remote_id && row.updated_at !== 0 && order.payment_status === 'paid') {
    if (['session', 'failed'].includes(order.status)) return order
    if (order.status === 'processing' && !(await latestAttempt(env, order.id))?.remote_id) return order
  }
  return locked(env, row, fresh => syncUnlocked(env, fresh, force ? 'operation' : 'auto'))
}
// Operator queries only an existing original order. Never create a payment,
// start a cashier, submit credentials or execute a refund from this endpoint.
export async function queryPlatformOrder(env: Env, order: Order, automatic = false) {
  const row = await findRechargeOrder(env, order.id)
  if (order.mode !== 'live' || order.is_test || !row?.remote_id) throw new ApiError('此订单没有可查询的平台订单。', 409)
  // Preserve explicit operator reads on suppliers without a polling budget.
  if (await refundNeedsOrderRead(env, row, order) && await env.INTEREST_DB.prepare('SELECT 1 FROM recharge_api_reads WHERE account=? AND resource=?').bind(row.account, '/orders/' + row.remote_id).first()) return order
  const intent = automatic ? 'auto' : 'manual'
  await locked(env, row, async fresh => {
    if (!automatic) await recheckStoppedRefund(env, fresh.account, fresh.remote_id!, fresh.lease_token!)
    const path = '/orders/' + fresh.remote_id
    const attempt = await latestAttempt(env, order.id)
    const taskPath = attempt?.remote_id ? '/redemptions/' + attempt.remote_id : null
    let orderChecked = false, taskChecked = !taskPath
    let completed = false, checkingTask = false
    try {
      if (!automatic || !await pollStopped(env, path)) {
        const remote = await readResource<RemoteOrder>(env, path, intent, fresh.lease_until)
        const applied = await applyRemoteOrder(env, fresh, remote, false, { attempt })
        completed = applied && remote.fulfillment_status === 'succeeded'
        // A still-unpaid check may precede settlement. Keep its wake-up
        // unless the supplier explicitly stopped further automatic reads.
        orderChecked = applied && (remote.payment_status !== 'pending' || await pollStopped(env, path))
      }
      if (!completed && attempt && taskPath && (!automatic || (!terminal(attempt.status) && !await pollStopped(env, taskPath)))) {
        checkingTask = true
        taskChecked = await applyRedemption(env, fresh, attempt, await readResource<Redemption>(env, taskPath, intent, fresh.lease_until))
        if (!taskChecked) taskChecked = await pollStopped(env, taskPath)
      }
    } catch (error) {
      if (stoppedByServer(error)) {
        if (checkingTask && attempt) {
          await revokeRetry(env, attempt, fresh)
          taskChecked = true
        } else orderChecked = true
      }
      throw error
    } finally {
      await acknowledgeNotice(env, fresh, orderChecked, taskChecked)
    }
  })
  return getOrder(env, order.id)
}
// Both refund queues share the order's notification watermark. A fresh stop
// consumes this wake-up, even when the provider returns 429. A local cooldown
// has made no request and leaves the notice available for a later check.
async function readRefundOrder(env: Env, fresh: SupplierOrder, automatic: boolean, minimum: number, confirmed = false) {
  const path = '/orders/' + fresh.remote_id
  const notice = fresh.notify_version > fresh.order_checked_notify_version
  const window = await readWindow(env, fresh.account, path)
  if (automatic && !notice && window?.poll_stop && fresh.verified_at && window.verified_at === fresh.verified_at && fresh.refunded_cents >= minimum) return fresh
  let consume = false
  try {
    const remote = await readResource<RemoteOrder>(env, path, notice ? 'event' : automatic ? 'auto' : 'manual', fresh.lease_until)
    await applyRemoteOrder(env, fresh, remote, false, { settledRefundCents: confirmed ? minimum : undefined })
    const verified = (await findRechargeOrder(env, fresh.order_id))!
    if (verified.payment_status !== remote.payment_status || verified.refunded_cents !== amountCents(remote.refunded_amount ?? '0.00')
      || verified.price_adjustment_cents !== amountCents(remote.price_adjustment_amount ?? '0.00')) throw new ApiError('平台退款快照已过期，请稍后重新核对。', 409)
    consume = true
    return verified
  } catch (error) {
    if (notice && !(error instanceof RechargeReadDeferred)) consume = error instanceof RechargeError ? error.pollStop : await pollStopped(env, path)
    throw error
  } finally {
    if (notice && consume) await env.INTEREST_DB.prepare(`UPDATE recharge_orders SET order_checked_notify_version=MAX(order_checked_notify_version,?)
      WHERE order_id=? AND lease_token=?`).bind(fresh.notify_version, fresh.order_id, fresh.lease_token).run()
  }
}
export async function verifyExternalRechargeRefund(env: Env, order: Order, automatic = false) {
  const row = await findRechargeOrder(env, order.id)
  if (order.mode !== 'live' || order.is_test || order.payment_status !== 'paid' || !row?.remote_id || row.collection_mode !== 'platform_collect') throw new ApiError('此订单没有可核对的平台付款记录。', 409)
  return locked(env, row, fresh => readRefundOrder(env, fresh, automatic, order.refunded_cents + 1))
}
export async function platformOrderStatus(env: Env, order: Order) {
  if (order.mode !== 'live' || order.is_test) return null
  const row = await env.INTEREST_DB.prepare('SELECT remote_id,payment_status,refunded_cents,price_adjustment_cents,financial_hold,verified_at FROM recharge_orders WHERE order_id=?').bind(order.id).first<{ remote_id: string | null; payment_status: string; refunded_cents: number; price_adjustment_cents: number; financial_hold: number; verified_at: number | null }>()
  if (!row?.remote_id) return null
  return { remoteId: row.remote_id, paymentStatus: row.payment_status, ...(row.price_adjustment_cents ? { priceAdjustmentCents: row.price_adjustment_cents } : {}), refundedCents: row.refunded_cents, checkedAt: row.verified_at, financialHold: !!row.financial_hold }
}
// A stopped read consumes its queue wake-up but cannot verify the previous
// failure. Require a validated original order before accepting another key.
function retryVerified(row: SupplierOrder, window: Awaited<ReturnType<typeof readWindow>>) {
  return !row.order_retry_blocked && row.notify_version === row.checked_notify_version &&
    (!window?.poll_stop || (window.verified_at !== null && window.verified_at === row.verified_at))
}
export async function rechargeSummary(env: Env, order: Order) {
  if (order.mode !== 'live' || order.is_test) return undefined
  const row = await findRechargeOrder(env, order.id); if (!row) return undefined
  const historicalAttempt = await latestAttempt(env, order.id)
  // Do not expose a failed historical automatic task as the result of a
  // subsequently completed manual fulfillment, or invent its completion time.
  const completed = order.status === 'success'
  const attempt = completed && historicalAttempt?.status !== 'succeeded' ? null : historicalAttempt
  const available = !order.redemption_blocked && !order.refund_hold && !order.refunded_cents && row.fulfillment_succeeded_at == null && !row.financial_hold && row.payment_status === 'paid' && order.payment_status === 'paid'
  const expiresAt = paymentDeadline(order.created_at, row.expires_at)
  const paymentExpired = order.payment_status === 'unpaid' && (row.payment_status === 'expired' || (row.payment_status === 'pending' && expiresAt <= Date.now()))
  const payable = order.status === 'pending' && order.payment_status === 'unpaid' && row.payment_status === 'pending' && (!row.remote_id || !row.financial_hold) && !order.redemption_blocked && !order.refund_hold && !order.refunded_cents && expiresAt > Date.now()
  // Never publish the supplier cashier URL/token, including legacy link orders.
  const paymentKind = payable ? 'qr' : null
  const publicQr = payable ? publicAlipayQr(row.payment_qr) : null
  const paymentCodeStopped = payable && !publicQr && row.remote_id && env.RECHARGE_PAYMENT_CODE_ENABLED === 'true'
    && await pollStopped(env, '/orders/' + row.remote_id + '/payment-code')
  const retentionReady = available && !completed && await canRetainCredential(env)
  const saved = !completed && credentialRetentionEnabled(env) ? await retainedMetadata(env, order.id) : null
  const orderWindow = row.remote_id ? await readWindow(env, row.account, '/orders/' + row.remote_id)
    : row.attempted_at ? await readWindow(env, row.account, creationResource(order.id)) : null
  const canSubmit = available && !completed && (!attempt || (attempt.status === 'unknown' && !unknownExpired(attempt))
    || ((attempt.status === 'rejected' || !!attempt.fallback) && retryVerified(row, orderWindow)))
  const pollStop = orderWindow?.poll_stop === 1 && (!attempt?.remote_id || terminal(attempt.status)
    || (await readWindow(env, row.account, '/redemptions/' + attempt.remote_id))?.poll_stop === 1)
  const savedCurrent = saved && saved.attempt_id === attempt?.id && saved.retain_until > Date.now()
  const savedExpired = savedCurrent && ((saved.credential_expires_at !== null && saved.credential_expires_at <= Date.now()) || attempt?.failure_code === 'session_invalid')
  const savedCredential = savedCurrent ? { attemptId: saved.attempt_id, savedAt: saved.saved_at, retainUntil: saved.retain_until, expired: Boolean(savedExpired), canReuse: Boolean(canSubmit && retentionReady && (attempt?.status === 'unknown' || (attempt?.status !== 'rejected' && !savedExpired))) } : null
  const issueReason = attempt?.issue_code && Object.hasOwn(issueMessages, attempt.issue_code) ? issueMessages[attempt.issue_code] : null
  const confirmedRefundCents = row.verified_at && ['refunded', 'partially_refunded'].includes(row.payment_status) ? row.refunded_cents : 0
  const financialHold = !!row.financial_hold && !!row.remote_id && (order.payment_status === 'paid' || order.status === 'pending')
  let message: string | null = null
  if (financialHold && row.verified_at === null) {
    message = '正在核对订单商品规格，请稍后刷新原订单。请勿重复付款或提交充值。'
  } else if (financialHold) {
    message = confirmedRefundCents > 0
      ? (confirmedRefundCents + row.price_adjustment_cents === order.price_cents ? '平台已确认全额退款，' : '平台已确认部分退款，') + '本站正在同步退款记录。实际到账时间以支付渠道为准。'
      : order.payment_status === 'unpaid' ? '付款和退款状态正在核对，请勿重复付款。' : '平台退款金额正在核对，请联系客服。'
  } else if (attempt && !completed && !order.refunded_cents) {
    if (unknownExpired(attempt)) message = '提交结果长期未确认，请联系客服核对原任务，不要重新付款或提交新任务。'
    else if (needsRechargeReview(attempt.status, attempt.progress_stage)) message = reviewMessage(attempt.issue_code, attempt.failure_code, attempt.error_category)
    else if (terminal(attempt.status)) {
      message = issueReason && (attempt.issue_code === 'ios_subscription' || attempt.failure_code !== 'account_has_subscription')
        ? issueReason + (canSubmit ? '可在原订单重新提交，无需重复付款。' : '请联系客服核对原订单。')
        : failureMessage(attempt.failure_code, attempt.error_category, attempt.subscription_expires_hint, canSubmit && !!attempt.fallback)
    }
  }
  return {
    ...(financialHold && row.verified_at === null ? { packMismatch: true } : {}),
    ...(pollStop ? { pollStop: true } : {}),
    ...(paymentCodeStopped ? { paymentCodeStopped: true } : {}),
    ...(row.price_adjustment_cents ? { priceAdjustmentCents: row.price_adjustment_cents } : {}),
    canRetainCredential: Boolean(retentionReady), savedCredential, financialHold, confirmedRefundCents, issueReason,
    paymentUrl: null, paymentQr: publicQr, paymentKind, expiresAt, paymentExpired,
    rechargeStatus: completed ? 'succeeded' : attempt?.status ?? null,
    failureCode: attempt?.failure_code ?? null, errorCategory: attempt?.error_category ?? null, resultCode: attempt?.result_code ?? null,
    progressStage: completed ? 'completed' : attempt?.progress_stage ?? null,
    progressVersion: attempt?.progress_version ?? 0, progressUpdatedAt: attempt?.progress_updated_at ?? null,
    attemptNo: attempt?.remote_attempt_no ?? null, retryKey: attempt?.status === 'unknown' ? attempt.id : null,
    retryMode: attempt?.status === 'unknown' ? attempt.credential_mode : null, canSubmit, message,
    accountEmailMasked: maskedRechargeEmail(attempt?.account_email_masked), finishedAt: attempt?.finished_at ?? null,
  }
}
async function rejectUnsentAttempt(env: Env, row: SupplierOrder, attemptId: string, failure: 'full_session_required' | 'request_rejected' | 'session_invalid') {
  const orderId = row.order_id, now = Date.now(), event = crypto.randomUUID()
  // A replay can already have bound this key to a task. Reject the latest
  // unknown attempt and update its order together, while still owning it.
  await env.INTEREST_DB.batch([
    env.INTEREST_DB.prepare(`UPDATE recharge_redemptions SET status='rejected',failure_code=?
      WHERE id=? AND order_id=? AND status='unknown' AND remote_id IS NULL
        AND attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=?)
        AND EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=recharge_redemptions.order_id AND t.lease_token=? AND t.lease_until>?)`)
      .bind(failure, attemptId, orderId, orderId, row.lease_token, now),
    env.INTEREST_DB.prepare(`UPDATE orders SET status='failed',updated_at=?,version=version+1,last_event_id=?
      WHERE id=? AND status='processing' AND refund_hold=0 AND refunded_cents=0
        AND EXISTS(SELECT 1 FROM recharge_redemptions a JOIN recharge_orders t ON t.order_id=a.order_id
          WHERE a.order_id=orders.id AND a.id=? AND a.status='rejected' AND t.lease_token=? AND t.lease_until>?
            AND a.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=orders.id))`)
      .bind(now, event, orderId, attemptId, row.lease_token, now),
    env.INTEREST_DB.prepare(`INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at)
      SELECT ?,id,'system','recharge-rejected','processing',status,?,version,? FROM orders WHERE id=? AND last_event_id=?`)
      .bind(event, failureMessages[failure], now, orderId, event),
    env.INTEREST_DB.prepare(`DELETE FROM recharge_saved_credentials WHERE order_id=? AND attempt_id=?
      AND EXISTS (SELECT 1 FROM recharge_redemptions a WHERE a.id=recharge_saved_credentials.attempt_id AND a.order_id=recharge_saved_credentials.order_id AND a.status='rejected')`).bind(orderId, attemptId),
  ])
}
export async function rechargeAction(requestMessage: Request, env: Env, order: Order) {
  if (requestMessage.method !== 'POST') throw new ApiError('请求方式不支持。', 405)
  const data = await body(requestMessage, 256 * 1024)
  const row = await findRechargeOrder(env, order.id)
  if (order.mode !== 'live' || !row) throw new ApiError('此订单没有充值通道。', 409)
  if (!(await env.INTEREST_LIMITER.limit({ key: 'recharge:' + order.owner_hash })).success) throw new ApiError('操作较频繁，请稍后重试。', 429)
  if (data.action === 'query' || data.action === 'poll') {
    if (await refundNeedsOrderRead(env, row, order)) return
    try { await locked(env, row, fresh => syncUnlocked(env, fresh, data.action === 'query' ? 'manual' : 'auto')) }
    catch (error) {
      // Return the frozen snapshot to remove an already displayed QR immediately.
      if (!(error instanceof CreditPackMismatch)) throw error
    }
    return
  }
  const reuse = data.action === 'retry-saved'
  if (reuse && !credentialRetentionEnabled(env)) throw new ApiError('原资料留存与重试已关闭，请重新提交 Session。', 409)
  if ((!reuse && data.action !== 'submit') || typeof data.key !== 'string' || !/^[a-f0-9-]{36}$/.test(data.key) || data.customerConfirmedEmail !== true) throw new ApiError('请确认账号并重新提交。')
  if (reuse && (typeof data.sourceAttemptId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.sourceAttemptId))) throw new ApiError('原资料编号无效，请刷新订单。')
  await locked(env, row, async fresh => {
    if (reuse) {
      if (!fresh.remote_id || fresh.payment_status !== 'paid') throw new ApiError('请先核对原订单付款状态。', 409)
      // Fresh signed reads must confirm the original paid order and retry right.
      await syncUnlocked(env, fresh, 'operation')
    }
    const current = await getOrder(env, order.id); const ready = await findRechargeOrder(env, order.id)
    if (!ready || ready.lease_token !== fresh.lease_token || ready.lease_until <= Date.now()) throw new ApiError('本次操作已超时，请刷新原订单核对后再试。', 409)
    if (current.redemption_blocked) throw new ApiError('本订单已禁止再次兑换，请联系支持。', 409)
    if (!ready?.remote_id || ready.fulfillment_succeeded_at != null || ready.financial_hold || ready.payment_status !== 'paid' || current.payment_status !== 'paid' || current.refund_hold || current.refunded_cents || current.status === 'success') throw new ApiError('当前订单不能提交充值，请先刷新付款和售后状态。', 409)
    let attempt = await latestAttempt(env, order.id)
    let saved: SavedCredential | null = null
    let raw: string
    let normalized: { mode: string; session?: string; access_token?: string }
    if (reuse) {
      saved = await retainedCredential(env, order.id)
      if (!saved || saved.attempt_id !== attempt?.id || (saved.attempt_id !== data.sourceAttemptId && attempt?.id !== data.key)) throw new ApiError('原资料已更新或未保存，请刷新订单或重新提交 Session。', 409)
      if (attempt.id !== data.key && attempt.status === 'rejected') throw new ApiError('上次提交的资料未被受理，请重新提交 Session。', 409)
      raw = await retainedRequest(env, saved, attempt.request_hash)
      let payload
      try { payload = JSON.parse(raw) } catch { throw new ApiError('原资料暂不可用，请重新提交 Session。', 409) }
      if (payload.mode !== 'auto_recharge' || payload.order_id !== ready.remote_id || payload.customer_confirmed_email !== true) throw new ApiError('原资料与本订单不匹配，请重新提交 Session。', 409)
      normalized = payload.credential
      if (attempt.id !== data.key && (attempt.failure_code === 'session_invalid' || (saved.credential_expires_at !== null && saved.credential_expires_at <= Date.now()))) throw new ApiError('原资料已失效，请重新提交新的 Session。', 409)
    } else {
      const credential = data.credential as Record<string, unknown> | undefined
      if (credential?.mode === 'session' && typeof credential.session === 'string') normalized = { mode: 'session', session: credential.session }
      else if (credential?.mode === 'access_token' && typeof credential.access_token === 'string') normalized = { mode: 'access_token', access_token: credential.access_token }
      else throw new ApiError('请选择 Session 或 Access Token，并填写有效凭据。')
      raw = JSON.stringify({ mode: 'auto_recharge', order_id: ready.remote_id, credential: normalized, customer_confirmed_email: true })
    }
    if (!normalized || !['session','access_token'].includes(normalized.mode)) throw new ApiError('登录资料不完整，请重新获取完整内容。')
    let extracted: ReturnType<typeof rechargeCredentialToken>
    try { extracted = rechargeCredentialToken(normalized.session ?? normalized.access_token!, normalized.mode as 'session' | 'access_token') }
    catch { throw new ApiError('登录资料不完整或令牌过长，请重新获取完整内容。') }
    // Old open pages may still opt in; disabling retention must not block a paid submission.
    const retain = credentialRetentionEnabled(env) && (reuse || data.retainCredential === true)
    if (new TextEncoder().encode(raw).byteLength > 256 * 1024) throw new ApiError('提交内容过长，请仅提交本次充值所需的账号资料。', 413)
    const digest = await hash(raw)
    const replay = attempt?.id === data.key
    const firstSubmission = !attempt
    if (attempt && replay) {
      if (unknownExpired(attempt)) throw new ApiError('原提交已超过幂等保护期，请联系客服核对，不能再次提交。', 409)
      if (attempt.request_hash !== digest) throw new ApiError('该提交编号已用于其他资料。结果未知时请重交原资料。', 409)
      if (attempt.remote_id || terminal(attempt.status)) return
      const window = await readWindow(env, ready.account, '/redemption-submission/' + attempt.id)
      if (window && window.next_allowed_at > Date.now()) throw new RechargeReadDeferred(Math.ceil((window.next_allowed_at - Date.now()) / 1000))
    } else {
      if (attempt && attempt.status !== 'rejected' && !attempt.fallback) throw new ApiError('原充值结果尚未确认，请查询原任务，勿重复提交。', 409)
      if (attempt && !retryVerified(ready, await readWindow(env, ready.account, '/orders/' + ready.remote_id))) {
        throw new ApiError('平台有新状态待核对，请刷新原订单后再试。', 409)
      }
      const expiryProblem = credentialExpiryProblem(extracted.token, extracted.expires)
      if (expiryProblem) throw new ApiError(expiryProblem)
      const now = Date.now(); const event = crypto.randomUUID()
      const number = (attempt?.attempt_no ?? 0) + 1
      const retained = retain ? await retainedStatement(env, order.id, String(data.key), raw, credentialExpiryAt(extracted.token, extracted.expires), event, saved ?? undefined) : null
      // An older attempt's key may arrive again after a newer failure. Only
      // this attempt number can start the order and replace its saved data.
      await env.INTEREST_DB.batch([
        env.INTEREST_DB.prepare(`INSERT INTO recharge_redemptions(id,order_id,attempt_no,request_hash,credential_mode,created_at)
          SELECT ?,id,?,?,?,? FROM orders WHERE id=? AND version=? AND redemption_blocked=0 AND refund_hold=0 AND refunded_cents=0 AND payment_status='paid'
            AND EXISTS(SELECT 1 FROM recharge_orders WHERE order_id=orders.id AND remote_id=? AND payment_status='paid'
              AND financial_hold=0 AND fulfillment_succeeded_at IS NULL AND lease_token=? AND lease_until>?
              AND (?=1 OR (order_retry_blocked=0 AND notify_version=?)))
          ON CONFLICT(id) DO NOTHING`)
          .bind(String(data.key), number, digest, normalized.mode, now, order.id, current.version, ready.remote_id, fresh.lease_token, now, Number(firstSubmission), ready.notify_version),
        env.INTEREST_DB.prepare(`UPDATE orders SET status='processing',started_at=?,updated_at=?,version=version+1,last_event_id=?
          WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM recharge_redemptions a JOIN recharge_orders t ON t.order_id=a.order_id
            WHERE a.id=? AND a.order_id=orders.id AND a.attempt_no=? AND a.status='unknown' AND t.lease_token=? AND t.lease_until>?)`)
          .bind(now, now, event, order.id, current.version, String(data.key), number, fresh.lease_token, now),
        env.INTEREST_DB.prepare("INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at) SELECT ?,id,'customer','recharge-submit',?,'processing','客户已授权提交充值资料',version,? FROM orders WHERE id=? AND last_event_id=?").bind(event, current.status, now, order.id, event),
        env.INTEREST_DB.prepare('DELETE FROM recharge_saved_credentials WHERE order_id=? AND EXISTS(SELECT 1 FROM orders WHERE id=? AND last_event_id=?)').bind(order.id, order.id, event),
        ...(retained ? [retained] : []),
      ])
      attempt = await latestAttempt(env, order.id)
      if (!attempt || attempt.id !== data.key) throw new ApiError('订单已更新，请刷新重试。', 409)
    }
    if (!attempt) throw new ApiError('未找到充值提交记录。', 409)
    // Queries, decryption and database writes may have consumed the lease.
    // Only its still-active owner may renew it before forwarding credentials.
    const beforeSend = Date.now()
    await env.INTEREST_DB.prepare('UPDATE recharge_orders SET lease_until=? WHERE order_id=? AND lease_token=? AND lease_until>?').bind(beforeSend + 45000, order.id, fresh.lease_token, beforeSend).run()
    const active = await findRechargeOrder(env, order.id)
    if (active?.lease_token !== fresh.lease_token || active.lease_until <= Date.now()) throw new ApiError('本次操作已超时，请刷新原订单核对后再试。', 409)
    // Late payment notices must not strand a first submission. A refund
    // hold always wins, even when it arrives after the local INSERT.
    if (active.financial_hold || active.payment_status !== 'paid' || (!firstSubmission && active.notify_version !== ready.notify_version)) {
      if (!replay) await rejectUnsentAttempt(env, active, attempt.id, 'request_rejected')
      throw new ApiError('订单有新状态，请先刷新原订单核对。', 409)
    }
    try { await applyRedemption(env, active, attempt, await request<Redemption>(env, '/redemptions', raw, 'recharge:' + attempt.id, active.lease_until)) }
    catch (e) {
      // A definitive API rejection permits a new attempt. A transport error,
      // conflict, or malformed reply remains unknown and retains the original key.
      if (e instanceof RechargeError && !e.retryable && (e.upstreamStatus === 400 || e.upstreamStatus === 422) && (['invalid_request', 'session_invalid', 'invalid_credential'].includes(e.code) || (e.code === 'full_session_required' && e.upstreamStatus === 422))) {
        const failure = e.code === 'full_session_required' ? e.code : e.code === 'invalid_request' ? 'request_rejected' : 'session_invalid'
        await rejectUnsentAttempt(env, active, attempt.id, failure)
      } else if (e instanceof RechargeError && e.retryAfter && active.lease_until > Date.now()) {
        await saveWindow(env, ready.account, '/redemption-submission/' + attempt.id, false, e.retryAfter)
      }
      throw e
    }
  })
}
export async function reconcileRecharge(env: Env, notificationsOnly = false) {
  await reconcileRefundReceipts(env)
  // Keep the financial fallback for legacy orders. Stopped orders yield
  // their queue slots to active work unless a new event or task is due.
  const now = Date.now()
  const due = notificationsOnly
    ? "t.notify_version>t.checked_notify_version AND t.remote_id IS NOT NULL AND o.refund_hold=0"
    : `(t.notify_version>t.checked_notify_version OR (o.refunded_cents+t.price_adjustment_cents<o.price_cents AND o.status IN ('pending','session','processing','failed','success'))
       OR (o.status='cancelled' AND (t.expires_at>=? OR (t.attempted_at>=?
         AND (t.remote_id IS NULL OR (t.expires_at IS NULL AND t.financial_hold=1 AND t.verified_at IS NULL)))))
       OR EXISTS(SELECT 1 FROM refund_cases r WHERE r.order_id=o.id AND r.status='approved'))`
  const rows = (await env.INTEREST_DB.prepare(`SELECT t.* FROM recharge_orders t JOIN orders o ON o.id=t.order_id
    WHERE t.lease_until<=? AND ${due}
      AND NOT (t.financial_hold=1 AND t.refunded_cents>o.refunded_cents AND o.refund_hold=0)
      AND (
        ((?=0 OR t.notify_version>t.order_checked_notify_version)
          AND NOT EXISTS (SELECT 1 FROM recharge_api_reads a WHERE a.account=t.account
            AND a.resource=COALESCE('/orders/'||t.remote_id,'/order-creation/'||t.order_id)
            AND (a.next_allowed_at>? OR (a.poll_stop=1 AND t.notify_version<=t.order_checked_notify_version))))
        OR EXISTS (SELECT 1 FROM recharge_redemptions r WHERE r.order_id=t.order_id AND r.remote_id IS NOT NULL
          AND r.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=t.order_id)
          AND (t.notify_version>t.redemption_checked_notify_version OR
            (?=0 AND r.status IN ('running','queued','unknown')))
          AND NOT EXISTS (SELECT 1 FROM recharge_api_reads a WHERE a.account=t.account AND a.resource='/redemptions/'||r.remote_id
            AND (a.next_allowed_at>? OR (a.poll_stop=1 AND t.notify_version<=t.redemption_checked_notify_version)))))
    ORDER BY t.updated_at LIMIT 10`).bind(now, ...(notificationsOnly ? [] : [now - 86400000, now - 86400000]), Number(notificationsOnly), now, Number(notificationsOnly), now).all<SupplierOrder>()).results
  let checked = 0; let failed = 0
  await Promise.all(rows.map(async row => {
    try {
      await locked(env, row, fresh => syncUnlocked(env, fresh))
      checked++
      if (row.notify_version <= row.checked_notify_version) return
    } catch { failed++ }
    // Rotate an attempted notification even if one resource is still cooling.
    // Versions keep it due and protect a newer wake-up's place at the front.
    const visited = Date.now()
    await env.INTEREST_DB.prepare('UPDATE recharge_orders SET updated_at=? WHERE order_id=? AND lease_until<=? AND notify_version=?')
      .bind(visited, row.order_id, visited, row.notify_version).run()
  }))
  return { checked, failed }
}
export async function rechargeWebhook(message: Request, env: Env) {
  try {
    if (message.method !== 'POST' || !env.RECHARGE_WEBHOOK_SECRET || !message.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw new Error()
    const timestamp = message.headers.get('X-Quefa-Timestamp') ?? ''; const signature = message.headers.get('X-Quefa-Signature') ?? ''
    const event = message.headers.get('X-Quefa-Event-Id') ?? ''; const type = message.headers.get('X-Quefa-Event') ?? ''; const delivery = message.headers.get('X-Quefa-Delivery') ?? ''
    if (!/^\d{10}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || !/^[A-Za-z0-9_-]{1,128}$/.test(event) || !/^[A-Za-z0-9_-]{1,128}$/.test(delivery) || !/^[a-z.]{1,64}$/.test(type)) throw new Error()
    const match = /^t=(\d{10}),v1=([a-f0-9]{64})$/.exec(signature)
    if (!match || match[1] !== timestamp) throw new Error()
    const raw = await readRaw(message, 64000)
    const expected = await hmac(env.RECHARGE_WEBHOOK_SECRET, timestamp + '.' + raw)
    let diff = 0; for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ match[2].charCodeAt(i)
    if (diff) throw new Error()
    const payload = JSON.parse(raw)
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || (payload.event_id !== undefined && payload.event_id !== event) || (payload.type !== undefined && payload.type !== type) || (payload.event !== undefined && payload.event !== type)) throw new Error()
    const data = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : null
    const remoteId = typeof data?.order_id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(data.order_id) ? data.order_id : null
    const merchantOrderNo = typeof data?.merchant_order_no === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(data.merchant_order_no) ? data.merchant_order_no : null
    if ((data?.order_id !== undefined && !remoteId) || (data?.merchant_order_no !== undefined && !merchantOrderNo)) throw new Error()
    const account = config(env).account; const digest = await hash(raw)
    if (data?.event !== undefined && data.event !== type) throw new Error()
    const receipts = type === 'refund.succeeded' ? receiptStatements(env, account, event, remoteId, data) : []
    const findEvent = () => env.INTEREST_DB.prepare('SELECT body_hash,event_type FROM recharge_webhooks WHERE account=? AND event_id=?')
      .bind(account, event).first<{ body_hash: string; event_type: string }>()
    // The unique event insert and its wake-up are a single transaction. A
    // concurrent duplicate rolls back before it can enqueue work twice.
    try {
      const previous = await findEvent()
      if (previous) {
        if (previous.body_hash !== digest || previous.event_type !== type) return json({ error: '通知编号冲突。' }, 400)
      } else {
        const wake = env.INTEREST_DB.prepare('UPDATE recharge_orders SET updated_at=0,notify_version=notify_version+1 WHERE account=? AND (remote_id=? OR (remote_id IS NULL AND order_id=?))').bind(account, remoteId, merchantOrderNo)
        await env.INTEREST_DB.batch([
          env.INTEREST_DB.prepare(`INSERT INTO recharge_webhooks(account,event_id,event_type,body_hash,received_at,unbound_order_id)
            VALUES (?,?,?,?,?,CASE WHEN NOT EXISTS (
              SELECT 1 FROM recharge_orders WHERE account=? AND (remote_id=? OR (remote_id IS NULL AND order_id=?))
            ) THEN ? END)`).bind(account, event, type, digest, Date.now(), account, remoteId, merchantOrderNo, receipts.length ? null : remoteId),
          ...(receipts.length ? receipts : [wake]),
        ])
      }
    } catch {
      const stored = await findEvent().catch(() => null)
      if (!stored) return json({ error: '通知尚未保存，请重试。' }, 503)
      if (stored.body_hash !== digest || stored.event_type !== type) return json({ error: '通知编号冲突。' }, 400)
    }
    return json({ ok: true })
  } catch { return json({ error: '通知未通过验证。' }, 400) }
}
// Explicit reconciliation only reads the original upstream order; never creates a refund.
export async function reconcilePlatformRefund(env: Env, order: Order, amount: number) {
  const row = await findRechargeOrder(env, order.id)
  if (order.mode !== 'live' || order.is_test || !row?.remote_id || order.payment_status !== 'paid' || !order.refund_hold) throw new ApiError('付款或售后状态不正确。', 409)
  return locked(env, row, async fresh => {
    const total = order.refunded_cents + amount
    const verified = await readRefundOrder(env, fresh, false, total)
    if (!['partially_refunded', 'refunded'].includes(verified.payment_status) || verified.refunded_cents !== total) throw new ApiError('平台已退金额与本次核准金额不一致，请核对后再处理。', 409)
    return 'recharge-order:' + fresh.remote_id + ':' + total
  })
}
export async function refundThroughRecharge(env: Env, order: Order, caseId: string, amount: number, automatic = false) {
  const row = await findRechargeOrder(env, order.id); if (!row) return null
  if (!row.remote_id || row.collection_mode !== 'platform_collect' || order.payment_status !== 'paid' || !order.refund_hold) throw new ApiError('付款或售后状态不正确。', 409)
  return locked(env, row, async fresh => {
    const db = env.INTEREST_DB
    type RefundRecord = { create_body: string; remote_id: string | null; status: string; submission_stopped: number; existing_refund_id: string | null }
    let record = await db.prepare('SELECT * FROM recharge_refunds WHERE case_id=?').bind(caseId).first<RefundRecord>()
    // A lost POST acknowledgement may be recovered from a uniquely matched,
    // verified receipt. Never use an unrelated refund number from a conflict.
    let recovered: RemoteRefund | null = null
    if (record && !record.remote_id && !record.existing_refund_id) {
      const matches = (await db.prepare(`SELECT refund_id FROM recharge_refund_receipts
        WHERE account=? AND remote_order_id=? AND merchant_refund_no=? AND status='succeeded' LIMIT 2`)
        .bind(fresh.account, fresh.remote_id, caseId).all<{ refund_id: string }>()).results
      if (matches.length > 1) throw new ApiError('原退款记录存在冲突，请人工核对。', 409)
      if (matches.length) recovered = await verifiedRefund(env, fresh.account, fresh.remote_id!, matches[0].refund_id)
    }
    const submitting = !record?.remote_id && !recovered
    if (submitting && (automatic || record?.submission_stopped)) throw new ApiError('本次申请需核对原平台订单，勿重复退款。', 409)
    // Also protect old refund holds created before the dispatch/refund gate was
    // atomic. Existing upstream refunds remain queryable for reconciliation.
    if (submitting) {
      const attempt = await latestAttempt(env, order.id)
      if (attempt && !terminal(attempt.status)) throw new ApiError('充值结果尚未确认，请先刷新原任务，确认完成或失败后再退款。', 409)
    }
    if (submitting && fresh.refunded_cents > order.refunded_cents) throw new ApiError('平台原订单已确认退款，请使用“核对上游已退款”完成记账。', 409)
    if (submitting && fresh.financial_hold) throw new ApiError('平台退款金额尚未核对，请先核对原订单。', 409)
    // A signed adjustment can precede both its verified amount and the new
    // order total. Pause new cash requests only, not an existing refund GET.
    if (submitting && await db.prepare(`SELECT 1 FROM recharge_receipt_totals a WHERE a.account=? AND a.remote_order_id=?
      AND (a.adjustments>? OR EXISTS(SELECT 1 FROM recharge_refund_receipts r
        WHERE r.account=a.account AND r.remote_order_id=a.remote_order_id
          AND r.type='price_adjustment' AND r.status IN ('pending','stopped')))`)
      .bind(fresh.account, fresh.remote_id, fresh.price_adjustment_cents).first()) throw new ApiError('正在核对已退差价，请先查询平台原订单。', 409)
    const available = order.price_cents - order.refunded_cents - fresh.price_adjustment_cents
    if (submitting && amount > available) throw new ApiError('已退差价或退款金额发生变化，请先核对原订单。', 409)
    if (!record) {
      const raw = JSON.stringify({ merchant_refund_no: caseId, type: amount === available ? 'full' : 'partial', amount: amountText(amount), reason: '本站售后审核通过' })
      record = await db.prepare(`INSERT INTO recharge_refunds(case_id,order_id,create_body)
        SELECT c.id,c.order_id,? FROM refund_cases c JOIN orders o ON o.id=c.order_id JOIN recharge_orders t ON t.order_id=o.id
        WHERE c.id=? AND c.status='approved' AND c.approved_cents=? AND o.id=? AND o.version=? AND o.refund_hold=1
          AND t.lease_token=? AND t.lease_until>? AND t.financial_hold=0 AND t.remote_id=?
          AND NOT EXISTS(SELECT 1 FROM recharge_refund_receipts r
            WHERE r.account=t.account AND r.remote_order_id=t.remote_id
              AND r.type='price_adjustment' AND r.status IN ('pending','stopped'))
        ON CONFLICT(case_id) DO NOTHING RETURNING *`)
        .bind(raw, caseId, amount, order.id, order.version, fresh.lease_token, Date.now(), fresh.remote_id).first<RefundRecord>()
      if (!record) throw new ApiError('退款审批或订单已更新，请重新核对。', 409)
    }
    // Never poll a finalized refund again after a partial bookkeeping failure.
    // Its identity, amount and type were checked before persisting that state.
    const terminalRefund = ['succeeded','rejected','cancelled']
    let status = record.status
    if (!record.remote_id || !terminalRefund.includes(status)) {
      let remote: RemoteRefund
      try {
        remote = recovered ?? (record.remote_id
          ? await verifiedRefund(env, fresh.account, fresh.remote_id!, record.remote_id)
            ?? await readResource<RemoteRefund>(env, '/refunds/' + record.remote_id, automatic ? 'auto' : 'manual', fresh.lease_until)
          : await request<RemoteRefund>(env, '/orders/' + fresh.remote_id + '/refunds', record.create_body, 'refund:' + caseId, fresh.lease_until))
        if (!remote || typeof remote.refund_id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(remote.refund_id) || (record.remote_id && remote.refund_id !== record.remote_id)
          || remote.order_id !== fresh.remote_id || remote.merchant_refund_no !== caseId || amountCents(remote.amount) !== amount
          || (remote.type !== undefined && remote.type !== JSON.parse(record.create_body).type)
          || !['requested','approved','processing','succeeded','failed','rejected','cancelled'].includes(remote.status)) throw new Error('Supplier refund mismatch')
      } catch (error) {
        if (fresh.lease_until <= Date.now()) throw error
        if (submitting && (!(error instanceof RechargeError) || error.code === 'order_already_refunded' || error.code === 'provider_refund_reconciliation_required' || error.pollStop || !error.retryable)) {
          // An existing refund can belong to a *different* application. Never
          // attach its ID to this case or send the same write from Cron again.
          await db.prepare(`UPDATE recharge_refunds SET submission_stopped=1,existing_refund_id=?,updated_at=?
            WHERE case_id=? AND remote_id IS NULL AND EXISTS (SELECT 1 FROM recharge_orders t
              WHERE t.order_id=recharge_refunds.order_id AND t.lease_token=? AND t.lease_until>?)`)
            .bind(error instanceof RechargeError ? error.existingRefundId : null, Date.now(), caseId, fresh.lease_token, Date.now()).run()
          throw new ApiError('平台已停止本次退款申请，请核对原订单和原退款记录。', 409)
        }
        throw error
      }
      status = remote.status
      const saved = await db.prepare(`UPDATE recharge_refunds SET remote_id=?,status=?,updated_at=?,submission_stopped=0
        WHERE case_id=? AND remote_id IS ? AND status=? AND EXISTS (SELECT 1 FROM recharge_orders t
          WHERE t.order_id=recharge_refunds.order_id AND t.lease_token=? AND t.lease_until>?) RETURNING case_id`)
        .bind(remote.refund_id, status, Date.now(), caseId, record.remote_id, record.status, fresh.lease_token, Date.now()).first()
      if (!saved) throw new ApiError('退款状态已更新，请重新核对。', 409)
    }
    if (!terminalRefund.includes(status)) throw new ApiError(status === 'failed' ? '平台退款尚未确认，请联系客服核对原退款单。' : '退款已提交平台审核，尚未确认退回；系统会继续核对同一退款单。', 409)
    const total = order.refunded_cents + amount
    const succeeded = status === 'succeeded'
    const verified = await readRefundOrder(env, fresh, automatic, succeeded ? total : 0, succeeded)
    if (!succeeded) throw new RechargeRefundRejected()
    if (verified.refunded_cents < total) throw new ApiError('退款金额尚未核对一致，请稍后重试。', 409)
    return 'recharge:' + caseId
  })
}
export class RechargeRefundRejected extends ApiError {
  constructor() { super('平台已明确拒绝或取消本次退款，本次申请已结束。', 409) }
}
