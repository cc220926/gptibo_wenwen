import { isGuideReferral } from '../shared/github-source.ts'
import { cookie, randomToken, readCookie, type Env } from './platform.ts'

type Context = { waitUntil(p: Promise<unknown>): void }
export const searchLifetimeSeconds = 30 * 60
export async function attributeLanding(request: Request, response: Response, source: string, env: Env, context?: Context) {
  if (!context || request.method !== 'GET' || request.headers.get('sec-fetch-dest') !== 'document' ||
    request.headers.get('sec-gpc') === '1' || request.headers.get('dnt') === '1') return
  const path = new URL(request.url).pathname
  const now = Date.now()
  const previous = readCookie(request, 'search')
  // Reloading a tagged public URL should not restart the attribution window.
  // Only a returning guide landing can incur a lookup. A different entry starts a new visit.
  if (previous && isGuideReferral(source)) {
    const existing = await env.INTEREST_DB.prepare(
      'SELECT 1 FROM search_visits WHERE id=? AND source=? AND landing=? AND started>? AND started<=?'
    ).bind(previous, source, path, now - searchLifetimeSeconds * 1000, now).first()
    if (existing) return
  }
  const id = randomToken()
  // Browser sessions expire independently of the shopping identity.
  context.waitUntil(env.INTEREST_DB.prepare('INSERT INTO search_visits(id,source,landing,started,product_seen) VALUES(?,?,?,?,?)')
    .bind(id, source, path, now, Number(path.startsWith('/product/'))).run().catch(() => undefined))
  // Chrome can repeat the original cross-site navigation on reload. Let only
  // this anonymous, non-authorizing marker accompany those top-level GETs.
  const marker = cookie(request, 'search', id, searchLifetimeSeconds)
  response.headers.append('Set-Cookie', isGuideReferral(source) ? marker.replace('SameSite=Strict', 'SameSite=Lax') : marker)
}

export async function markProduct(request: Request, env: Env) {
  const id = readCookie(request, 'search')
  if (id) await env.INTEREST_DB.prepare('UPDATE search_visits SET product_seen=1 WHERE id=? AND started>=? AND product_seen=0')
    .bind(id, Date.now() - searchLifetimeSeconds * 1000).run()
}

export async function attributeOrder(request: Request, response: Response, env: Env) {
  const id = readCookie(request, 'search')
  if (!id) return
  const { order } = await response.clone().json() as { order?: { id: string } }
  if (!order?.id) return
  // Only a server-created order is eligible. Payment and refunds are read at report time.
  await env.INTEREST_DB.prepare(`INSERT OR IGNORE INTO search_orders(order_id,visit_id)
    SELECT o.id,v.id FROM orders o JOIN search_visits v ON v.id=?
    WHERE o.id=? AND o.partner_id IS NULL AND o.mode='live' AND o.is_test=0
    AND o.created_at BETWEEN v.started AND v.started+?`).bind(id, order.id, searchLifetimeSeconds * 1000).run()
}

export async function searchReport(env: Env, url: URL) {
  const days = Number(url.searchParams.get('days'))
  const period = [7, 30, 90].includes(days) ? days : 7
  const day = 86400000
  const since = Math.floor((Date.now() + 8 * 3600000) / day) * day - 8 * 3600000 - (period - 1) * day
  const db = env.INTEREST_DB
  const rows = await db.prepare(`SELECT v.source, count(DISTINCT v.id) visits,
    count(DISTINCT CASE WHEN product_seen THEN v.id END) products,
    count(o.id) orders, count(CASE WHEN o.payment_status='paid' THEN 1 END) paid,
    count(DISTINCT CASE WHEN o.payment_status='paid' THEN v.id END) buyers,
    sum(CASE WHEN o.payment_status='paid' THEN o.price_cents ELSE 0 END) gross,
    sum(CASE WHEN o.payment_status='paid' THEN max(o.refunded_cents,coalesce(r.refunded_cents,0)) ELSE 0 END) refunds
    FROM search_visits v LEFT JOIN search_orders s ON s.visit_id=v.id
    LEFT JOIN orders o ON o.id=s.order_id AND o.mode='live' AND o.partner_id IS NULL AND o.is_test=0
    LEFT JOIN recharge_orders r ON r.order_id=o.id WHERE v.started>=?
    GROUP BY v.source ORDER BY paid DESC, visits DESC`).bind(since).all()
  const pages = await db.prepare('SELECT landing,count(*) visits FROM search_visits WHERE started>=? GROUP BY landing ORDER BY visits DESC LIMIT 5').bind(since).all()
  const feeds = await db.prepare('SELECT site,checked,last_status,last_sent,attempts,retry_at,json_array_length(pending) pending FROM search_publications').all()
  return { generatedAt: Date.now(), rows: rows.results, pages: pages.results, feeds: feeds.results }
}
