import { ApiError, body, json, type Env } from './platform.ts'
import { type Order } from './order-state.ts'
import { findPayment, refundThroughProvider } from './payments/service.ts'
import { amountText } from './payments/types.ts'
import { completeSentDelivery } from './email-delivery.ts'
import { findRechargeOrder, platformOrderStatus, reconcilePlatformRefund, refundThroughRecharge, verifyExternalRechargeRefund, RechargeRefundRejected } from './recharge/service.ts'

type Case = { id: string; order_id: string; status: string; requested_cents: number; approved_cents: number | null; version: number; reason: string; note: string; created_at: number; updated_at: number }
const text = (value: unknown, label: string, max = 500) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new ApiError(`请填写有效的${label}（最多 ${max} 字）。`)
  return value.trim()
}
const publicCase = (c: Case) => ({ id: c.id, status: c.status, requested_cents: c.requested_cents, approved_cents: c.approved_cents, version: c.version, reason: c.reason, note: c.note, created_at: c.created_at, updated_at: c.updated_at })
const event = (env: Env, id: string, caseId: string, actor: string, note: string) => env.INTEREST_DB.prepare('INSERT INTO refund_events(id,case_id,status,note,actor,created_at) SELECT ?,id,status,?,?,? FROM refund_cases WHERE id=? AND last_event_id=?').bind(id, note, actor, Date.now(), caseId, id)
async function checkWritten(env: Env, id: string, approvalOrderId?: string) {
  if (await env.INTEREST_DB.prepare('SELECT id FROM refund_events WHERE id=?').bind(id).first()) return
  if (approvalOrderId && await env.INTEREST_DB.prepare(`SELECT 1 FROM recharge_orders t
    JOIN recharge_refund_receipts r ON r.account=t.account AND r.remote_order_id=t.remote_id
    WHERE t.order_id=? AND r.type='price_adjustment' AND r.status IN ('pending','stopped')`)
    .bind(approvalOrderId).first()) throw new ApiError('差价退款尚未核实，请先到订单详情查询平台原订单，再审核可退金额。', 409)
  throw new ApiError('订单、售后或提现状态已更新，请刷新后重试。', 409)
}
// Release only this cancelled/rejected case. A signed success observed while
// frozen must survive a poll stop. Publish it in the same transaction, never
// by re-opening a failed attempt or sending a new recharge.
function releaseRefundHold(env: Env, orderId: string, caseId: string, eventId: string, now: number) {
  const db = env.INTEREST_DB, completion = crypto.randomUUID()
  return [
    db.prepare(`UPDATE orders SET refund_hold=0,updated_at=?,version=version+1 WHERE id=?
      AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND order_id=orders.id AND last_event_id=? AND status IN ('cancelled','rejected'))`)
      .bind(now, orderId, caseId, eventId),
    db.prepare(`INSERT INTO order_events(id,order_id,actor,action,from_status,to_status,note,order_version,created_at)
      SELECT ?,o.id,'system',CASE WHEN t.fulfillment_succeeded_at IS NOT NULL THEN 'platform-fulfillment-completed' ELSE 'recharge-status' END,
        o.status,'success','售后冻结已解除，平台已核验充值完成',o.version+1,?
      FROM orders o JOIN recharge_orders t ON t.order_id=o.id
      WHERE o.id=? AND o.mode='live' AND o.is_test=0 AND o.payment_status='paid' AND o.status<>'success' AND o.refund_hold=0 AND o.refunded_cents=0
        AND t.remote_id IS NOT NULL AND t.verified_at IS NOT NULL AND t.financial_hold=0 AND t.refunded_cents=0
        AND (t.payment_status='paid' OR (t.payment_status='partially_refunded' AND t.price_adjustment_cents>0))
        AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND order_id=o.id AND last_event_id=? AND status IN ('cancelled','rejected'))
        AND (t.fulfillment_succeeded_at IS NOT NULL OR (o.redemption_blocked=0 AND EXISTS(
          SELECT 1 FROM recharge_redemptions a WHERE a.order_id=o.id AND a.remote_id IS NOT NULL AND a.status='succeeded'
            AND a.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=o.id))))`)
      .bind(completion, now, orderId, caseId, eventId),
    db.prepare(`UPDATE orders SET status='success',version=version+1,last_event_id=? WHERE id=?
      AND EXISTS(SELECT 1 FROM order_events WHERE id=? AND order_id=orders.id AND order_version=orders.version+1)`)
      .bind(completion, orderId, completion),
  ]
}
// A verified receipt can arrive before the order total. Never add the two.
const adjustmentAhead = `EXISTS (SELECT 1 FROM recharge_receipt_totals a
  WHERE a.account=t.account AND a.remote_order_id=t.remote_id AND a.adjustments>t.price_adjustment_cents)`

export async function customerRefunds(request: Request, env: Env, order: Order) {
  const db = env.INTEREST_DB
  const supplier = order.mode === 'live' ? await db.prepare(`SELECT t.price_adjustment_cents,t.financial_hold,${adjustmentAhead} AS adjustment_pending
    FROM recharge_orders t WHERE t.order_id=?`).bind(order.id)
    .first<{ price_adjustment_cents: number; financial_hold: number; adjustment_pending: number }>() : null
  const adjustment = supplier?.price_adjustment_cents ?? 0
  const adjustmentPending = supplier?.adjustment_pending === 1
  const refundableCents = adjustmentPending ? 0 : Math.max(0, order.price_cents - order.refunded_cents - adjustment)
  if (request.method === 'GET') {
    const cases = (await db.prepare('SELECT * FROM refund_cases WHERE order_id=? ORDER BY created_at DESC').bind(order.id).all<Case>()).results
    const events = (await db.prepare('SELECT e.case_id,e.status,e.note,e.actor,e.created_at FROM refund_events e JOIN refund_cases r ON r.id=e.case_id WHERE r.order_id=? ORDER BY e.created_at,e.id').bind(order.id).all()).results
    return json({ cases: cases.map(publicCase), events, orderVersion: order.version, refundableCents, ...(adjustmentPending && { adjustmentPending }) })
  }
  const data = await body(request); const now = Date.now(); const eventId = crypto.randomUUID()
  if (order.mode === 'demo' && env.ORDER_TESTING_ENABLED !== 'true') throw new ApiError('此历史记录仅支持查看售后进度。', 409)
  if (data.action === 'cancel') {
    const row = await db.prepare('SELECT * FROM refund_cases WHERE id=? AND order_id=?').bind(String(data.id), order.id).first<Case>()
    if (!row || row.status !== 'pending' || row.version !== data.version) throw new ApiError('该申请已处理，不能撤回。', 409)
    await db.batch([
      db.prepare("UPDATE refund_cases SET status='cancelled',version=version+1,updated_at=?,last_event_id=?,note='客户撤回申请' WHERE id=? AND status='pending' AND version=?").bind(now, eventId, row.id, row.version),
      ...releaseRefundHold(env, order.id, row.id, eventId, now),
      event(env, eventId, row.id, 'customer', '客户撤回申请'),
    ])
    await checkWritten(env, eventId)
    // A delivery email accepted while the hold was active completes the order now.
    await completeSentDelivery(env, order.id).catch(() => { /* Retried by the delivery queue or the next admin action. */ })
    return json({ ok: true })
  }
  const reason = text(data.reason, '售后原因')
  if (typeof data.key !== 'string' || !/^[a-f0-9-]{36}$/.test(data.key)) throw new ApiError('申请编号无效。')
  const existing = await db.prepare('SELECT id FROM refund_cases WHERE order_id=? AND request_key=?').bind(order.id, data.key).first()
  if (existing) return json({ ok: true })
  if (adjustmentPending) throw new ApiError('退款金额核对中，请稍后刷新进度。', 409)
  if (supplier?.financial_hold) throw new ApiError('平台退款金额正在核对，请联系客服后再申请。', 409)
  if (order.payment_status === 'unpaid' || order.status === 'cancelled' || !refundableCents) throw new ApiError('这笔订单没有可申请的已付金额。', 409)
  if (data.version !== order.version || order.refund_hold) throw new ApiError('已有售后申请或订单已更新，请刷新查看。', 409)
  if (!(await env.INTEREST_LIMITER.limit({ key: 'refund:' + order.owner_hash })).success) throw new ApiError('申请过于频繁，请稍后重试。', 429)
  const id = crypto.randomUUID()
  // Share the recharge lease boundary: a dispatched or unknown task must resolve
  // before a refund can freeze the order, including after its lease expires.
  await db.batch([
    db.prepare(`INSERT INTO refund_cases(id,order_id,request_key,reason,requested_cents,created_at,updated_at,last_event_id)
      SELECT ?,id,?,?,price_cents-refunded_cents-?,?,?,? FROM orders WHERE id=? AND version=? AND refund_hold=0
        AND COALESCE((SELECT price_adjustment_cents FROM recharge_orders WHERE order_id=orders.id),0)=? AND payment_status<>'unpaid' AND refunded_cents<price_cents
        AND NOT EXISTS(SELECT 1 FROM email_deliveries d WHERE d.order_id=orders.id AND d.lease_until>?)
        AND NOT EXISTS(SELECT 1 FROM fulfillment_tasks f WHERE f.order_id=orders.id AND f.lease_until>?)
        AND NOT EXISTS(SELECT 1 FROM muse_orders m WHERE m.order_id=orders.id AND (m.lease_until>strftime('%s','now')*1000 OR (m.attempted=1 AND m.state NOT IN ('succeeded','failed'))))
        AND NOT EXISTS(SELECT 1 FROM account_supplier_orders k WHERE k.order_id=orders.id AND (k.lease_until>? OR k.state IN ('creating','unknown')))
        AND NOT EXISTS(SELECT 1 FROM delivery_supplier_orders n WHERE n.order_id=orders.id AND (n.lease_until>? OR n.state IN ('creating','unknown','pending')))
        AND NOT EXISTS(SELECT 1 FROM xgift_purchases x WHERE x.order_id=orders.id AND (x.lease_until>? OR x.state IN ('creating','unknown','pending')))
        AND NOT EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=orders.id AND (t.financial_hold=1 OR t.lease_until>? OR ${adjustmentAhead}))
        AND NOT EXISTS(SELECT 1 FROM recharge_redemptions a WHERE a.order_id=orders.id AND a.attempt_no=(SELECT MAX(attempt_no) FROM recharge_redemptions WHERE order_id=orders.id) AND a.status NOT IN ('succeeded','failed','cancelled','rejected'))
      ON CONFLICT DO NOTHING`)
      .bind(id, data.key, reason, adjustment, now, now, eventId, order.id, order.version, adjustment, now, now, now, now, now, now),
    db.prepare('UPDATE orders SET refund_hold=1,version=version+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM refund_cases WHERE id=?)').bind(now, order.id, id),
    // Unreviewed requests can safely be returned. Reviewed transfers must be reconciled explicitly.
    db.prepare("UPDATE partner_payouts SET status='rejected',note='关联订单申请售后，收益已重新核算，请稍后重新申请',handled_at=?,version=version+1 WHERE id=(SELECT payout_id FROM orders WHERE id=?) AND status='pending' AND reviewed_at IS NULL AND EXISTS(SELECT 1 FROM refund_cases WHERE id=?)").bind(now, order.id, id),
    db.prepare("UPDATE partner_debits SET payout_id=NULL WHERE payout_id IN (SELECT ps.id FROM partner_payouts ps JOIN orders o ON o.payout_id=ps.id WHERE o.id=? AND ps.status='rejected') AND EXISTS(SELECT 1 FROM refund_cases WHERE id=?)").bind(order.id, id),
    db.prepare("UPDATE orders SET payout_id=NULL WHERE payout_id IN (SELECT ps.id FROM partner_payouts ps JOIN orders o ON o.payout_id=ps.id WHERE o.id=? AND ps.status='rejected') AND EXISTS(SELECT 1 FROM refund_cases WHERE id=?)").bind(order.id, id),
    event(env, eventId, id, 'customer', reason),
  ])
  await checkWritten(env, eventId); return json({ ok: true }, 201)
}

// Tell the reviewer when goods were already handed over or bought, since a
// refund then cannot recover the delivered item or its procurement cost.
async function fulfillmentNotice(env: Env, id: string) {
  const row = await env.INTEREST_DB.prepare(`SELECT
    (SELECT state FROM fulfillment_tasks WHERE order_id=?) task,
    (SELECT status FROM email_deliveries WHERE order_id=?) mail,
    (SELECT state FROM account_supplier_orders WHERE order_id=?) gmail,
    (SELECT state FROM delivery_supplier_orders WHERE order_id=?) supplier,
    (SELECT state FROM muse_orders WHERE order_id=?) muse,
    (SELECT state FROM xgift_purchases WHERE order_id=?) xgift`).bind(id, id, id, id, id, id).first<Record<string, string | null>>()
  if (!row) return null
  if (row.task === 'delivered' || row.mail === 'sent' || row.muse === 'succeeded' || row.xgift === 'succeeded') return '商品已交付给客户，退款无法收回已交付内容，请核实后再审批。'
  if (row.gmail === 'purchased' || row.supplier === 'purchased') return '供应商采购已完成，商品可能已在订单页展示或正在发送邮件；退款不会退回采购成本，请核实后再审批。'
  if (row.task === 'running') return '人工交付已开始处理，请先与交付人员确认是否已交付。'
  return null
}
export async function adminRefunds(request: Request, env: Env, url: URL) {
  const db = env.INTEREST_DB; const path = url.pathname
  // Same contract as the Go backend: version grows with each customer request.
  if (path === '/api/admin/refunds/notifications' && request.method === 'GET') {
    const row = await db.prepare("SELECT COUNT(CASE WHEN request_key NOT LIKE 'external-refund:%' THEN 1 END) version,COUNT(CASE WHEN status IN ('pending','approved') THEN 1 END) pending FROM refund_cases").first<{ version: number; pending: number }>()
    return json({ version: row?.version ?? 0, pending: row?.pending ?? 0 })
  }
  if (path === '/api/admin/refunds/reconcile-external' && request.method === 'POST') { await body(request); return json(await reconcileExternalRechargeRefunds(env, 'admin')) }
  if (path === '/api/admin/refunds' && request.method === 'GET') {
    const page = Number(url.searchParams.get('page') ?? 1); const status = url.searchParams.get('status') ?? ''
    if (!Number.isInteger(page) || page < 1 || page > 10000 || (status && !['pending', 'approved', 'refunded', 'rejected', 'cancelled'].includes(status))) throw new ApiError('筛选条件无效。')
    const rows = (await db.prepare("SELECT r.*,o.plan_name,o.mode,o.customer_email,o.partner_name FROM refund_cases r JOIN orders o ON o.id=r.order_id WHERE (?='' OR r.status=?) ORDER BY CASE WHEN r.status IN ('pending','approved') THEN 0 ELSE 1 END,r.created_at DESC,r.id DESC LIMIT 20 OFFSET ?").bind(status, status, (page - 1) * 20).all()).results
    const count = await db.prepare("SELECT COUNT(*) total FROM refund_cases WHERE (?='' OR status=?)").bind(status, status).first<{ total: number }>()
    return json({ rows, total: count?.total ?? 0 })
  }
  const match = path.match(/^\/api\/admin\/refunds\/([a-f0-9-]{36})$/)
  if (!match) throw new ApiError('售后申请不存在。', 404)
  const row = await db.prepare('SELECT * FROM refund_cases WHERE id=?').bind(match[1]).first<Case>()
  if (!row) throw new ApiError('售后申请不存在。', 404)
  const order = await db.prepare('SELECT * FROM orders WHERE id=?').bind(row.order_id).first<Order & { payout_id: string | null }>()
  if (!order) throw new ApiError('订单不存在。', 404)
  const payout = order.payout_id ? await db.prepare('SELECT id,status,reviewed_at FROM partner_payouts WHERE id=?').bind(order.payout_id).first<{ id: string; status: string; reviewed_at: number | null }>() : null
  if (request.method === 'GET') {
    const events = (await db.prepare('SELECT * FROM refund_events WHERE case_id=? ORDER BY created_at,id').bind(row.id).all()).results
    const partnerDebit = await db.prepare('SELECT d.amount_cents,d.payout_id,p.status payout_status FROM partner_debits d LEFT JOIN partner_payouts p ON p.id=d.payout_id WHERE d.refund_id=?').bind(row.id).first()
    const channel = order.mode === 'live' ? (await findRechargeOrder(env, order.id) ? 'recharge' : (await findPayment(env, order.id))?.provider ?? null) : null
    const platformStatus = channel === 'recharge' ? await platformOrderStatus(env, order) : null
    const upstreamRefund = channel === 'recharge' ? await db.prepare('SELECT remote_id,status,updated_at,submission_stopped,existing_refund_id FROM recharge_refunds WHERE case_id=?').bind(row.id).first() : null
    return json({ refund: row, fulfillmentNotice: await fulfillmentNotice(env, order.id), upstreamRefund, hasPartner: order.partner_id !== null, partnerDebit, paymentProvider: channel, platformStatus: platformStatus ? { ...platformStatus, remote_id: platformStatus.remoteId } : null, order: { id: order.id, plan: order.plan_name, plan_id: order.plan, price_cents: order.price_cents, refunded_cents: order.refunded_cents, customer_email: order.customer_email, mode: order.mode, status: order.status, payment_status: order.payment_status, refund_hold: order.refund_hold, created_at: order.created_at, updated_at: order.updated_at, purchase_note: order.purchase_note, partner_name: order.partner_name }, payout, events })
  }
  const data = await body(request); const note = text(data.note, '处理说明'); const now = Date.now(); const eventId = crypto.randomUUID()
  if (row.version !== data.version) throw new ApiError('售后已更新，请刷新。', 409)
  const submitPlatform = data.action === 'approve-submit-platform'
  if ((data.action === 'approve' || submitPlatform) && row.status === 'pending') {
    const supplier = order.mode === 'live' ? await findRechargeOrder(env, order.id) : null
    const available = order.price_cents - order.refunded_cents - (supplier?.price_adjustment_cents ?? 0)
    if (submitPlatform) {
      if (order.mode !== 'live' || order.is_test || !supplier?.remote_id || supplier.collection_mode !== 'platform_collect' || await findPayment(env, order.id)) throw new ApiError('该订单不能提交上游退款。', 409)
    }
    const amount = Number(data.amountCents)
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > row.requested_cents || amount > available) throw new ApiError('退款金额超出可退范围。')
    if (order.status !== 'success' && amount !== available) throw new ApiError('未交付或交付失败的订单请按剩余已付金额全额退款。')
    await db.batch([
      // A receipt can arrive between the review screen and this transaction.
      // Do not approve from an older total or while a check holds the order.
      db.prepare(`UPDATE refund_cases SET status='approved',approved_cents=?,note=?,version=version+1,updated_at=?,last_event_id=?
        WHERE id=? AND status='pending' AND version=? AND EXISTS(
          SELECT 1 FROM orders o LEFT JOIN recharge_orders t ON t.order_id=o.id
          WHERE o.id=refund_cases.order_id AND o.refund_hold=1 AND o.version=?
            AND o.price_cents-o.refunded_cents-COALESCE(t.price_adjustment_cents,0)>=?
            AND COALESCE(t.lease_until,0)<=?
            AND ((?=0 AND t.refunded_cents=o.refunded_cents+?) OR (
              COALESCE(t.financial_hold,0)=0 AND NOT EXISTS(SELECT 1 FROM recharge_refund_receipts r
                WHERE r.account=t.account AND r.remote_order_id=t.remote_id
                  AND r.type='price_adjustment' AND r.status IN ('pending','stopped'))))
            AND NOT EXISTS(SELECT 1 FROM recharge_receipt_totals a
              WHERE a.account=t.account AND a.remote_order_id=t.remote_id AND a.adjustments>t.price_adjustment_cents))`)
        .bind(amount, note, now, eventId, row.id, row.version, order.version, amount, now, Number(submitPlatform), amount),
      event(env, eventId, row.id, 'admin', note),
    ])
  } else if (data.action === 'reject' && row.status === 'pending') {
    await db.batch([
      db.prepare("UPDATE refund_cases SET status='rejected',note=?,version=version+1,updated_at=?,last_event_id=? WHERE id=? AND status='pending' AND version=?").bind(note, now, eventId, row.id, row.version),
      ...releaseRefundHold(env, order.id, row.id, eventId, now),
      event(env, eventId, row.id, 'admin', note),
    ])
    if (await db.prepare('SELECT id FROM refund_events WHERE id=?').bind(eventId).first()) await completeSentDelivery(env, order.id).catch(() => { /* Never fail the recorded rejection. */ })
  } else if (data.action === 'reconcile-platform-refund' && row.status === 'approved') {
    await executeRefund(env, row, order, note, 'admin', undefined, true)
    return json({ ok: true })
  } else if ((data.action === 'complete' || data.action === 'execute-refund') && row.status === 'approved') {
    const channel = order.mode === 'live' ? await findRechargeOrder(env, order.id) ?? await findPayment(env, order.id) : null
    if ((channel && data.action !== 'execute-refund') || (!channel && data.action !== 'complete')) throw new ApiError('请刷新详情并使用该订单对应的退款方式。', 409)
    await executeRefund(env, row, order, note, 'admin', data.reference)
    return json({ ok: true })
  } else throw new ApiError('当前状态不支持此操作。', 409)
  await checkWritten(env, eventId, submitPlatform || data.action === 'approve' ? order.id : undefined)
  if (submitPlatform) {
    const approved = await db.prepare("SELECT * FROM refund_cases WHERE id=? AND status='approved' AND last_event_id=?").bind(row.id, eventId).first<Case>()
    if (!approved) throw new ApiError('售后已更新，请刷新。', 409)
    try { await executeRefund(env, approved, order, note, 'admin') }
    catch (error) {
      const upstream = await db.prepare('SELECT remote_id,status FROM recharge_refunds WHERE case_id=?').bind(row.id).first<{ remote_id: string | null; status: string }>()
      if (error instanceof ApiError && error.status === 409 && upstream?.remote_id && ['requested','approved','processing'].includes(upstream.status)) return json({ ok: true, pending: true }, 202)
      throw error
    }
  }
  return json({ ok: true })
}

// A confirmed upgrade credit may arrive after approval. Reopen only an
// oversized approval that never reached the dispatch journal. The original
// application and its hold stay in place for an explicit review.
async function reopenExcessApproval(env: Env, row: Case, order: Order) {
  const db = env.INTEREST_DB, id = crypto.randomUUID(), now = Date.now()
  const note = `平台已退差价，原核准金额 ¥${amountText(row.approved_cents!)} 超出剩余实付，尚未发起退款，已退回待审核。`
  await db.batch([
    db.prepare(`UPDATE refund_cases SET status='pending',approved_cents=NULL,note=?,version=version+1,updated_at=?,last_event_id=?
      WHERE id=? AND status='approved' AND version=? AND approved_cents=?
        AND NOT EXISTS(SELECT 1 FROM recharge_refunds WHERE case_id=refund_cases.id)
        AND NOT EXISTS(SELECT 1 FROM payments WHERE order_id=refund_cases.order_id)
        AND EXISTS(SELECT 1 FROM orders o JOIN recharge_orders t ON t.order_id=o.id
          WHERE o.id=refund_cases.order_id AND o.version=? AND o.refund_hold=1 AND o.payment_status='paid'
            AND t.collection_mode='platform_collect' AND t.verified_at IS NOT NULL AND t.lease_until<=?
            AND t.price_adjustment_cents>0 AND o.price_cents-o.refunded_cents-t.price_adjustment_cents<refund_cases.approved_cents)`)
      .bind(note, now, id, row.id, row.version, row.approved_cents, order.version, now),
    event(env, id, row.id, 'system', note),
  ])
  if (await db.prepare('SELECT 1 FROM refund_events WHERE id=?').bind(id).first()) throw new ApiError(note, 409)
}

async function executeRefund(env: Env, row: Case, order: Order & { payout_id: string | null }, note: string, actor: string, manualReference?: unknown, reconcilePlatform = false) {
  const db = env.INTEREST_DB; const now = Date.now(); const eventId = crypto.randomUUID()
  const payout = order.payout_id ? await db.prepare('SELECT status FROM partner_payouts WHERE id=?').bind(order.payout_id).first<{ status: string }>() : null
  if (payout?.status === 'pending') throw new ApiError('关联提现已进入审核转账流程，请先核对并完成或退回该提现，再登记退款。', 409)
  let reference: string
  try { reference = reconcilePlatform ? await reconcilePlatformRefund(env, order, row.approved_cents!) : order.mode === 'demo' ? 'DEMO-' + row.id : await refundThroughRecharge(env, order, row.id, row.approved_cents!, actor === 'system') ?? await refundThroughProvider(env, order, row.id, row.approved_cents!) ?? text(manualReference, '实际退款流水号', 100) }
  catch (e) {
    if (actor === 'admin' && order.mode === 'live' && !order.is_test && e instanceof ApiError && e.status === 409 && !(e instanceof RechargeRefundRejected)) {
      await reopenExcessApproval(env, row, order)
    }
    if (!(e instanceof RechargeRefundRejected)) throw e
    await db.batch([
      db.prepare("UPDATE refund_cases SET status='rejected',note=?,version=version+1,updated_at=?,last_event_id=? WHERE id=? AND status='approved' AND version=?").bind('平台已明确拒绝或取消本次退款：' + note, now, eventId, row.id, row.version),
      ...releaseRefundHold(env, order.id, row.id, eventId, now),
      event(env, eventId, row.id, actor, '平台已确认本次退款未执行，结束申请并解除本次售后冻结'),
    ])
    await checkWritten(env, eventId); return
  }
  const debit = await refundDebit(env, order, order.refunded_cents + row.approved_cents!, payout?.status)
  await db.batch([
    db.prepare("UPDATE refund_cases SET status='refunded',reference=?,note=?,version=version+1,updated_at=?,last_event_id=? WHERE id=? AND status='approved' AND version=? AND EXISTS(SELECT 1 FROM orders o WHERE o.id=order_id AND o.version=? AND o.refund_hold=1 AND o.refunded_cents+approved_cents<=o.price_cents AND NOT EXISTS(SELECT 1 FROM partner_payouts p WHERE p.id=o.payout_id AND p.status='pending')) AND (?=0 OR EXISTS(SELECT 1 FROM recharge_orders t WHERE t.order_id=refund_cases.order_id AND t.refunded_cents=(SELECT refunded_cents FROM orders WHERE id=refund_cases.order_id)+refund_cases.approved_cents AND t.payment_status IN ('partially_refunded','refunded')))").bind(reference, note, now, eventId, row.id, row.version, order.version, Number(reconcilePlatform)),
    db.prepare('UPDATE orders SET refunded_cents=refunded_cents+?,refund_hold=0,version=version+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)').bind(row.approved_cents!, now, order.id, row.id, eventId),
    db.prepare('UPDATE recharge_orders SET financial_hold=CASE WHEN refunded_cents=(SELECT refunded_cents FROM orders WHERE id=?) THEN 0 ELSE 1 END WHERE order_id=? AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)').bind(order.id, order.id, row.id, eventId),
    db.prepare("INSERT INTO partner_debits(id,partner_id,refund_id,amount_cents,created_at) SELECT ?,o.partner_id,?,?,? FROM orders o JOIN partner_payouts p ON p.id=o.payout_id WHERE o.id=? AND o.mode='live' AND p.status='paid' AND ?>0 AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)").bind(crypto.randomUUID(), row.id, debit, now, order.id, debit, row.id, eventId),
    event(env, eventId, row.id, actor, (reconcilePlatform ? '已核对平台原订单退款并完成记账：' : order.mode === 'demo' ? '历史售后记录已结束（无资金往来）：' : '已登记实际退款：') + note),
  ])
  await checkWritten(env, eventId)
}

// Poll only refunds already initiated by an administrator; never issue unreviewed refunds.
export async function reconcileRechargeRefunds(env: Env) {
  const rows = (await env.INTEREST_DB.prepare(`SELECT r.* FROM refund_cases r JOIN recharge_refunds t ON t.case_id=r.id
    JOIN recharge_orders o ON o.order_id=r.order_id WHERE r.status='approved'
      AND ((t.remote_id IS NOT NULL AND t.submission_stopped=0) OR (t.existing_refund_id IS NULL AND EXISTS (
        SELECT 1 FROM recharge_refund_receipts f WHERE f.account=o.account AND f.remote_order_id=o.remote_id
          AND f.merchant_refund_no=t.case_id AND f.status='succeeded')))
    ORDER BY t.updated_at LIMIT 10`).all<Case>()).results
  let completed = 0; let pending = 0
  for (const row of rows) {
    try {
      const order = await env.INTEREST_DB.prepare('SELECT * FROM orders WHERE id=?').bind(row.order_id).first<Order & { payout_id: string | null }>()
      if (!order) throw new Error()
      await executeRefund(env, row, order, '自动核对已发起的退款结果', 'system'); completed++
    } catch { pending++; await env.INTEREST_DB.prepare('UPDATE recharge_refunds SET updated_at=? WHERE case_id=?').bind(Date.now(), row.id).run() }
  }
  return { checked: rows.length, completed, pending }
}

async function refundDebit(env: Env, order: Order & { payout_id: string | null }, afterRefund: number, payoutStatus?: string) {
  const db = env.INTEREST_DB
  const margin = order.cost_cents === null ? 0 : order.price_cents - order.cost_cents
  let debit = Math.floor(margin * afterRefund / order.price_cents) - Math.floor(margin * order.refunded_cents / order.price_cents)
  const supplier = order.mode === 'live' ? await findRechargeOrder(env, order.id) : null
  const forfeit = order.plan === 'duolingo-12m'
  if ((supplier || forfeit) && payoutStatus === 'paid') {
    const paid = await db.prepare('SELECT profit_cents FROM partner_payout_items WHERE payout_id=? AND order_id=?').bind(order.payout_id, order.id).first<{ profit_cents: number }>()
    if (!paid || (supplier && supplier.merchant_margin_cents === null)) throw new ApiError('代理历史收益尚未核对，请联系管理员。', 409)
    const previous = await db.prepare('SELECT COALESCE(SUM(d.amount_cents),0) amount FROM partner_debits d JOIN refund_cases r ON r.id=d.refund_id WHERE r.order_id=?').bind(order.id).first<{ amount: number }>()
    const remaining = forfeit ? 0 : Math.max(0, Math.min(margin - Math.floor(margin * afterRefund / order.price_cents), supplier!.merchant_margin_cents!))
    debit = Math.max(0, paid.profit_cents - (previous?.amount ?? 0) - remaining)
  }
  return debit
}

// Import only money already confirmed refunded on the original upstream order.
// Existing cases keep their review flow; this path never sends a refund request.
export async function reconcileExternalRechargeRefunds(env: Env, actor = 'system') {
  const db = env.INTEREST_DB
  // Skip cooling resources before LIMIT so one deferred batch cannot starve
  // eligible refunds. The explicit admin action still reports pending counts.
  const now = Date.now()
  const due = actor === 'system' ? `AND NOT EXISTS(SELECT 1 FROM recharge_api_reads a
    WHERE a.account=t.account AND a.resource='/orders/'||t.remote_id AND (a.next_allowed_at>?
      OR (a.poll_stop=1 AND t.notify_version<=t.order_checked_notify_version AND a.verified_at IS NOT t.verified_at)))` : ''
  const candidates = (await db.prepare(`SELECT o.id FROM orders o JOIN recharge_orders t ON t.order_id=o.id
    WHERE o.mode='live' AND o.is_test=0 AND o.payment_status='paid' AND o.refund_hold=0
      AND t.collection_mode='platform_collect' AND t.remote_id IS NOT NULL AND t.financial_hold=1
      AND t.refunded_cents>0 AND t.refunded_cents>o.refunded_cents AND t.lease_until<=? ${due}
      AND NOT EXISTS(SELECT 1 FROM refund_cases r WHERE r.order_id=o.id AND r.status IN ('pending','approved'))
      AND NOT EXISTS(SELECT 1 FROM partner_payouts p WHERE p.id=o.payout_id AND p.status='pending')
      AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id)
    ORDER BY t.updated_at,t.order_id LIMIT 10`).bind(now, ...(due ? [now] : [])).all<{ id: string }>()).results
  let completed = 0; let pending = 0
  for (const candidate of candidates) {
    try {
      const initial = await db.prepare('SELECT * FROM orders WHERE id=?').bind(candidate.id).first<Order & { payout_id: string | null }>()
      if (!initial) throw new Error('Order missing')
      const verified = await verifyExternalRechargeRefund(env, initial, actor === 'system')
      const order = await db.prepare('SELECT * FROM orders WHERE id=?').bind(initial.id).first<Order & { payout_id: string | null }>()
      if (!order || !verified.remote_id || !['partially_refunded','refunded'].includes(verified.payment_status) || !Number.isSafeInteger(verified.refunded_cents) || verified.refunded_cents <= order.refunded_cents || verified.refunded_cents > order.price_cents) throw new ApiError('平台退款金额尚未核对一致。', 409)
      const payout = order.payout_id ? await db.prepare('SELECT status FROM partner_payouts WHERE id=?').bind(order.payout_id).first<{ status: string }>() : null
      if (payout?.status === 'pending') throw new ApiError('关联提现仍待核对。', 409)
      const debit = await refundDebit(env, order, verified.refunded_cents, payout?.status)
      const amount = verified.refunded_cents - order.refunded_cents
      const id = crypto.randomUUID(); const eventId = crypto.randomUUID(); const now = Date.now()
      const note = '平台原订单已确认退款，自动同步退款记录与代理收益'
      await db.batch([
        // Snapshot and financial locks are checked inside the same transaction
        // as the case, cumulative total, commission debit and immutable audit.
        db.prepare("INSERT INTO refund_cases(id,order_id,request_key,reason,status,requested_cents,approved_cents,note,reference,created_at,updated_at,last_event_id) SELECT ?,o.id,?,?,'refunded',?,?,?,?,?,?,? FROM orders o JOIN recharge_orders t ON t.order_id=o.id WHERE o.id=? AND o.version=? AND o.mode='live' AND o.is_test=0 AND o.payment_status='paid' AND o.refund_hold=0 AND o.refunded_cents=? AND o.price_cents>=? AND o.payout_id IS ? AND (SELECT status FROM partner_payouts WHERE id=o.payout_id) IS ? AND NOT EXISTS(SELECT 1 FROM refund_cases r WHERE r.order_id=o.id AND r.status IN ('pending','approved')) AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id) AND t.remote_id=? AND t.collection_mode='platform_collect' AND t.payment_status=? AND t.refunded_cents=? AND t.merchant_margin_cents IS ? AND t.financial_hold=1 AND t.verified_at=? AND t.price_adjustment_cents=? AND t.lease_until<=? AND t.lease_token IS NULL ON CONFLICT DO NOTHING")
          .bind(id, 'external-refund:' + verified.remote_id + ':' + verified.refunded_cents, note, amount, amount, note, 'recharge-order:' + verified.remote_id + ':' + verified.refunded_cents, now, now, eventId, order.id, order.version, order.refunded_cents, verified.refunded_cents, order.payout_id, payout?.status ?? null, verified.remote_id, verified.payment_status, verified.refunded_cents, verified.merchant_margin_cents, verified.verified_at, verified.price_adjustment_cents, now),
        db.prepare('UPDATE orders SET refunded_cents=?,refund_hold=0,version=version+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)').bind(verified.refunded_cents, now, order.id, id, eventId),
        db.prepare('UPDATE recharge_orders SET financial_hold=0 WHERE order_id=? AND refunded_cents=(SELECT refunded_cents FROM orders WHERE id=?) AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)').bind(order.id, order.id, id, eventId),
        db.prepare("INSERT INTO partner_debits(id,partner_id,refund_id,amount_cents,created_at) SELECT ?,o.partner_id,?,?,? FROM orders o JOIN partner_payouts p ON p.id=o.payout_id WHERE o.id=? AND o.mode='live' AND p.status='paid' AND ?>0 AND EXISTS(SELECT 1 FROM refund_cases WHERE id=? AND last_event_id=?)").bind(crypto.randomUUID(), id, debit, now, order.id, debit, id, eventId),
        event(env, eventId, id, actor, note),
      ])
      await checkWritten(env, eventId); completed++
    } catch { pending++ }
  }
  return { checked: candidates.length, completed, pending }
}
