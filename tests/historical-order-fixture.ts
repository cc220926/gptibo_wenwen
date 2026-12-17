import type { DatabaseSync } from 'node:sqlite'
import { hash, type Env } from '../worker/platform.ts'
import { museMapping, museSnapshot } from '../worker/muse/service.ts'

// Seed the purchase as it was recorded before the storefront changed its sales channel.
export async function historicalOrder(db: DatabaseSync, buyer: string, plan: string, mode: 'demo' | 'live') {
  const id = 'YMX-' + crypto.randomUUID().replaceAll('-', '').toUpperCase()
  const key = crypto.randomUUID(), event = crypto.randomUUID(), now = Date.now()
  db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,mode,status,created_at,updated_at,last_event_id,customer_email,purchase_note)
    SELECT ?,?,?,id,name,price_cents,?,'pending',?,?,?,'buyer@example.test',purchase_note FROM catalog_plans WHERE id=?`)
    .run(id, await hash(buyer.split('=')[1]), key, mode, now, now, event, plan)
  db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES (?,?,'customer','create','pending',0,?)`).run(event, id, now)
  return { id, key }
}

// Capture the original delivery reservation and quoted supplier cost without
// creating a new order through the storefront or contacting the supplier.
export async function historicalSupplierOrder(db: DatabaseSync, env: Env, buyer: string, plan: string, costCents: number) {
  const mapping = await museMapping(env, plan)
  if (!mapping) throw new Error('Missing supplier mapping for historical fixture')
  const order = await historicalOrder(db, buyer, plan, 'live')
  const now = Date.now()
  db.prepare(`INSERT INTO fulfillment_tasks(order_id,kind,state,product_id,product_name,instructions,expires_at,updated_at)
    SELECT ?,c.delivery_type,'reserved',c.product_id,p.name,c.delivery_instructions,?,?
    FROM catalog_plans c JOIN service_products p ON p.id=c.product_id WHERE c.id=?`).run(order.id, now + 900000, now, plan)
  await museSnapshot(env, order.id, mapping, costCents).run()
  return order
}
