import { ORDER_ACTIVITY_LIMIT } from '../shared/order-activity.ts'
import { resolvePartner } from './partners.ts'
import { ApiError, json, type Env } from './platform.ts'

export async function orderActivity(request: Request, env: Env) {
  if (request.method !== 'GET') throw new ApiError('请求方式不支持。', 405)
  if (env.ORDER_TESTING_ENABLED === 'true') return json({ minutesAgo: [] })
  const { searchParams } = new URL(request.url)
  const partner = await resolvePartner(env, searchParams.get('partner'))
  const now = Date.now()
  const { results } = await env.INTEREST_DB.prepare(`SELECT o.created_at
    FROM orders o
    WHERE o.partner_id IS ? AND o.created_at BETWEEN 1 AND ?
      AND o.mode='live' AND o.payment_status='paid' AND o.is_test=0 AND o.refunded_cents=0
      AND o.refund_hold=0 AND o.status<>'cancelled'
      AND NOT EXISTS (SELECT 1 FROM recharge_orders r WHERE r.order_id=o.id AND (r.refunded_cents>0 OR r.financial_hold=1))
    ORDER BY o.created_at DESC LIMIT ?`)
    .bind(partner?.id ?? null, now, ORDER_ACTIVITY_LIMIT).all<{ created_at: number }>()
  // Publish only rounded ages. IDs, products and customer details stay private.
  return json({ minutesAgo: results.map(row => Math.floor((now - row.created_at) / 60_000)) })
}
