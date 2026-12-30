import type { Env, Statement } from '../platform.ts'
import { amountText } from '../payments/types.ts'
import { config, moneyCents, pollStopped, readResource, RechargeError, type RemoteRefund } from './client.ts'
import { resourceId } from './polling.ts'

type RefundType = 'full' | 'partial' | 'price_adjustment'
type Receipt = {
  account: string; refund_id: string; remote_order_id: string; event_id: string
  type: RefundType | null; next_check_at: number; price_cents: number
}
const isType = (v: unknown): v is RefundType => v === 'full' || v === 'partial' || v === 'price_adjustment'

// Run immediately after the signed webhook INSERT. An old notice without a refund
// identifier can only wake its original order. Never trust a webhook amount.
export function receiptStatements(env: Env, account: string, eventId: string, remoteId: string | null, data: Record<string, unknown> | null): Statement[] {
  if (data?.refund_id === undefined) return []
  const refundId = resourceId(data.refund_id)
  if (!refundId || !remoteId || !resourceId(remoteId) || data.order_id !== remoteId ||
      (data.event !== undefined && data.event !== 'refund.succeeded') ||
      (data.type !== undefined && !isType(data.type))) throw new Error('Invalid refund notice')
  return [env.INTEREST_DB.prepare(`INSERT INTO recharge_refund_receipts(account,refund_id,remote_order_id,event_id,type,received_at)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(account,refund_id) DO UPDATE SET event_id=excluded.event_id,received_at=excluded.received_at,
      type=COALESCE(type,excluded.type),status='pending',next_check_at=0
    WHERE (status IN ('pending','stopped') OR (status='legacy' AND excluded.type IS NOT NULL))
      AND event_id<>excluded.event_id AND remote_order_id=excluded.remote_order_id
      AND (type IS NULL OR excluded.type IS NULL OR type=excluded.type)`)
    .bind(account, refundId, remoteId, eventId, data.type ?? null, Date.now()),
    // A new signed event for an already verified refund can repair a lagging
    // order. Never re-read the terminal refund or add its amount a second time.
    env.INTEREST_DB.prepare(`UPDATE recharge_orders SET notify_version=notify_version+1,updated_at=0
      WHERE account=? AND remote_id=? AND EXISTS (
        SELECT 1 FROM recharge_refund_receipts r JOIN recharge_receipt_totals a
          ON a.account=r.account AND a.remote_order_id=r.remote_order_id
        WHERE r.account=? AND r.refund_id=? AND r.remote_order_id=? AND r.status='succeeded'
          AND (? IS NULL OR r.type=?) AND (a.ordinary>recharge_orders.refunded_cents OR a.adjustments>recharge_orders.price_adjustment_cents))`)
      .bind(account, remoteId, account, refundId, remoteId, data.type ?? null, data.type ?? null)]
}

// A refund application and the notification worker share one read window.
// Only return a verified receipt with an actual merchant reference for the
// caller to compare against its local case, amount and original request.
export async function verifiedRefund(env: Env, account: string, remoteId: string, refundId: string): Promise<RemoteRefund | null> {
  if (config(env).account !== account) return null
  const row = await env.INTEREST_DB.prepare(`SELECT type,merchant_refund_no,amount_cents FROM recharge_refund_receipts
    WHERE account=? AND remote_order_id=? AND refund_id=? AND status='succeeded' AND merchant_refund_no IS NOT NULL`)
    .bind(account, remoteId, refundId).first<{ type: RefundType; merchant_refund_no: string; amount_cents: number }>()
  return row && { refund_id: refundId, order_id: remoteId, merchant_refund_no: row.merchant_refund_no,
    type: row.type, amount: amountText(row.amount_cents), status: 'succeeded' }
}

type Result = { status: 'pending' | 'stopped' | 'legacy'; next?: number }
  | { status: 'succeeded'; type: RefundType; amount: number; merchant: string | null }

async function check(env: Env, row: Receipt, leaseUntil: number, manual = false): Promise<Result> {
  const path = '/refunds/' + row.refund_id
  let refund: RemoteRefund
  try {
    refund = await readResource<RemoteRefund>(env, path, manual ? 'manual' : row.next_check_at === 0 ? 'event' : 'auto', leaseUntil)
  } catch (error) {
    if (error instanceof RechargeError && (error.pollStop || !error.retryable)) return { status: 'stopped' }
    return { status: 'pending', next: error instanceof RechargeError ? error.retryAfter ?? 60 : 60 }
  }
  if (!refund || refund.refund_id !== row.refund_id || refund.order_id !== row.remote_order_id ||
      (refund.type !== undefined && !isType(refund.type)) || (row.type && row.type !== refund.type)) return { status: 'stopped' }
  if (refund.status !== 'succeeded') {
    if (!['requested','approved','processing','failed'].includes(refund.status) || await pollStopped(env, path)) return { status: 'stopped' }
    return { status: 'pending' }
  }
  if (!refund.type) return { status: 'legacy' }
  let amount: number
  try { amount = moneyCents(refund.amount) } catch { return { status: 'stopped' } }
  if (amount <= 0 || amount > row.price_cents) return { status: 'stopped' }
  const merchant = typeof refund.merchant_refund_no === 'string' && /^[A-Za-z0-9._:-]{1,64}$/.test(refund.merchant_refund_no)
    ? refund.merchant_refund_no : null
  return { status: 'succeeded', type: refund.type, amount, merchant }
}

// Only a manual admin check of this same order may revisit a stopped
// receipt. The caller holds the order lease and rechecks its totals next.
// Keep failures stopped and do not consume a newer notification.
export async function recheckStoppedRefund(env: Env, account: string, remoteId: string, token: string) {
  const db = env.INTEREST_DB
  const row = await db.prepare(`SELECT r.*,o.price_cents,t.lease_until FROM recharge_refund_receipts r
    JOIN recharge_orders t ON t.account=r.account AND t.remote_id=r.remote_order_id
    JOIN orders o ON o.id=t.order_id
    WHERE r.account=? AND r.remote_order_id=? AND t.lease_token=? AND t.lease_until>?
      AND r.status='stopped' AND (r.type='price_adjustment' OR (t.financial_hold=1 AND r.type IN ('full','partial')))
      AND NOT EXISTS(SELECT 1 FROM recharge_api_reads a WHERE a.account=r.account
        AND a.resource='/refunds/'||r.refund_id AND a.next_allowed_at>?)
    ORDER BY r.received_at LIMIT 1`).bind(account, remoteId, token, Date.now(), Date.now()).first<Receipt & { lease_until: number }>()
  if (!row) return
  const result = await check(env, row, row.lease_until, true)
  if (result.status !== 'succeeded') return
  await db.prepare(`UPDATE recharge_refund_receipts SET status='succeeded',merchant_refund_no=?,amount_cents=?,verified_at=?
    WHERE account=? AND refund_id=? AND event_id=? AND status='stopped'
      AND EXISTS(SELECT 1 FROM recharge_orders WHERE account=? AND remote_id=? AND lease_token=? AND lease_until>?)`)
    .bind(result.merchant, result.amount, Date.now(), account, row.refund_id, row.event_id, account, remoteId, token, Date.now()).run()
}

async function reconcileOne(env: Env, row: Receipt) {
  const db = env.INTEREST_DB
  const token = crypto.randomUUID(), now = Date.now()
  const identity = [row.account, row.refund_id, row.event_id]
  // Use the same order lease as the refund dispatcher. Claim this event once,
  // so a crash after a poll-stop response cannot grant a second event read.
  const claim = await db.batch([
    db.prepare(`UPDATE recharge_orders SET lease_token=?,lease_until=? WHERE account=? AND remote_id=? AND lease_until<=?
      AND EXISTS(SELECT 1 FROM recharge_refund_receipts WHERE account=? AND refund_id=? AND event_id=?
        AND status='pending' AND next_check_at=?)`).bind(token, now + 45000, row.account, row.remote_order_id, now, ...identity, row.next_check_at),
    db.prepare(`UPDATE recharge_refund_receipts SET next_check_at=? WHERE account=? AND refund_id=? AND event_id=?
      AND EXISTS(SELECT 1 FROM recharge_orders WHERE account=? AND remote_id=? AND lease_token=?)`)
      .bind(now + 45000, ...identity, row.account, row.remote_order_id, token),
    db.prepare('SELECT 1 FROM recharge_orders WHERE account=? AND remote_id=? AND lease_token=?')
      .bind(row.account, row.remote_order_id, token),
  ]) as { results: unknown[] }[]
  if (!claim[2].results.length) return
  const result = await check(env, row, now + 45000).catch((): Result => ({ status: 'pending' }))
  const finished = Date.now()
  const success = result.status === 'succeeded' ? result : null
  const next = result.status === 'pending' ? Math.min(Number.MAX_SAFE_INTEGER, finished + Math.max(5, result.next ?? 60) * 1000) : 0
  // A later notice for this same refund must survive an older failed read.
  // An actual success can satisfy both when their order and type agree.
  await db.batch([
    db.prepare(`UPDATE recharge_refund_receipts SET status=?,next_check_at=?,type=COALESCE(?,type),
      merchant_refund_no=?,amount_cents=?,verified_at=? WHERE account=? AND refund_id=? AND status='pending'
      AND (event_id=? OR (?='succeeded' AND (type IS NULL OR type=?))) AND remote_order_id=?
      AND EXISTS(SELECT 1 FROM recharge_orders WHERE account=? AND remote_id=? AND lease_token=? AND lease_until>?)`)
      .bind(result.status, next, success?.type ?? null, success?.merchant ?? null, success?.amount ?? null, success ? finished : null,
        ...identity, result.status, success?.type ?? null, row.remote_order_id, row.account, row.remote_order_id, token, finished),
    db.prepare('UPDATE recharge_orders SET lease_token=NULL,lease_until=0 WHERE account=? AND remote_id=? AND lease_token=?')
      .bind(row.account, row.remote_order_id, token),
  ])
}

export async function reconcileRefundReceipts(env: Env): Promise<void> {
  let account: string
  try { account = config(env).account } catch { return }
  const now = Date.now()
  let rows: Receipt[]
  try {
    rows = (await env.INTEREST_DB.prepare(`SELECT r.*,o.price_cents FROM recharge_refund_receipts r
    JOIN recharge_orders t ON t.account=r.account AND t.remote_id=r.remote_order_id
    JOIN orders o ON o.id=t.order_id
    WHERE r.account=? AND r.status='pending' AND r.next_check_at<=? AND t.lease_until<=?
      AND t.collection_mode='platform_collect' AND o.mode='live' AND o.is_test=0
      AND NOT EXISTS(SELECT 1 FROM recharge_api_reads a WHERE a.account=r.account
        AND a.resource='/refunds/'||r.refund_id AND a.next_allowed_at>?)
    ORDER BY r.next_check_at,r.received_at LIMIT 10`).bind(account, now, now, now).all<Receipt>()).results
  } catch {
    // An unavailable receipt queue must not stop ordinary order reconciliation.
    console.error('Recharge refund receipt queue temporarily unavailable')
    return
  }
  // Serialize multiple notices for one order; unrelated orders can proceed.
  const groups = new Map<string, Promise<void>>()
  for (const row of rows) {
    const previous = groups.get(row.remote_order_id) ?? Promise.resolve()
    groups.set(row.remote_order_id, previous.then(() => reconcileOne(env, row)).catch(() => { /* Lease expires for recovery. */ }))
  }
  await Promise.all(groups.values())
}
