import { ORDER_ACTIVITY_PRODUCT_LIMIT, ORDER_ACTIVITY_WINDOW_MINUTES, orderActivityBrand, type OrderActivityEntry } from '../shared/order-activity.ts'
import { STOREFRONT_PRODUCTS } from '../shared/product-order.ts'
import { partnerProductIds } from './partner-product-policy.ts'
import { resolvePartner } from './partners.ts'
import { ApiError, json, type Env } from './platform.ts'

export async function orderActivity(request: Request, env: Env) {
  if (request.method !== 'GET') throw new ApiError('请求方式不支持。', 405)
  if (env.ORDER_TESTING_ENABLED === 'true') return json({ orders: [] })
  const { searchParams } = new URL(request.url)
  const partner = await resolvePartner(env, searchParams.get('partner'))
  const now = Date.now()
  const cutoff = now - ORDER_ACTIVITY_WINDOW_MINUTES * 60_000
  const row = await env.INTEREST_DB.prepare(`SELECT o.created_at, c.product_id, p.name product_name, o.plan_name,
      EXISTS (SELECT 1 FROM muse_plans m WHERE m.plan=c.id) is_muse
    FROM orders o JOIN catalog_plans c ON c.id=o.plan LEFT JOIN service_products p ON p.id=c.product_id
    WHERE o.partner_id IS ? AND o.created_at>? AND o.created_at<=?
      AND o.mode='live' AND o.payment_status='paid' AND o.is_test=0 AND o.refunded_cents=0
      AND o.refund_hold=0 AND o.status<>'cancelled'
      AND c.delisted=0 AND COALESCE(p.hidden,0)=0
      AND NOT EXISTS (SELECT 1 FROM platform_product_visibility v,json_each(v.hidden_product_ids) h WHERE v.id=1 AND h.value=c.product_id)
      AND (o.partner_id IS NULL OR (
        c.partner_enabled=1 AND c.product_id IN (SELECT value FROM json_each(?))
        AND EXISTS (SELECT 1 FROM partner_prices pp WHERE pp.partner_id=o.partner_id AND pp.plan=c.id)
        AND NOT EXISTS (SELECT 1 FROM partner_product_order po,json_each(po.hidden_product_ids) h WHERE po.partner_id=o.partner_id AND h.value=c.product_id)
      ))
      AND NOT EXISTS (SELECT 1 FROM recharge_orders r WHERE r.order_id=o.id AND (r.refunded_cents>0 OR r.financial_hold=1))
    ORDER BY o.created_at DESC LIMIT 1`)
    .bind(partner?.id ?? null, cutoff, now, partner ? JSON.stringify(partnerProductIds(env)) : '[]')
    .first<{ created_at: number; product_id: string; product_name: string | null; plan_name: string; is_muse: number }>()
  if (!row) return json({ orders: [] })

  const name = (row.product_name ?? STOREFRONT_PRODUCTS.find(product => product.id === row.product_id)?.name)?.trim()
  if (!name) return json({ orders: [] })
  const plan = row.plan_name.replace(/（测试价）$/, '').trim()
  const label = !plan || plan === name ? name : plan.startsWith(name + ' ') ? plan : `${name} ${plan}`
  const order: OrderActivityEntry = {
    minutesAgo: Math.floor((now - row.created_at) / 60_000),
    product: label.replace(/\s+/g, ' ').slice(0, ORDER_ACTIVITY_PRODUCT_LIMIT),
    brand: orderActivityBrand(row.product_id, row.is_muse === 1),
  }
  // The client can expire the notice between refreshes without exposing an exact order timestamp.
  return json({ orders: [order], expiresInSeconds: Math.floor((row.created_at - cutoff) / 1000) })
}
