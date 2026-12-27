import { hash, type Database, type Env } from './platform.ts'
import { publicArticles } from '../shared/public-help.ts'
import { publicProducts, type PublicCatalog, type PublicProduct } from '../shared/public-storefront.ts'

type Snapshot = Record<string, string>
type Feed = {
  snapshot: string; accepted_snapshot: string | null; pending: string; checked: number
  attempts: number; retry_at: number; last_status: number | null; lease_until: number
}
const publishMinuteMs = 60000
const keyPattern = /^[a-zA-Z0-9-]{8,128}$/
const validOrigin = (s?: string) => s && /^https:\/\/[a-z0-9.-]+$/.test(s) && new URL(s).origin === s
export const priceOffers = (product: PublicProduct) =>
  ['/product/gpt-plus', '/product/codex-sms'].includes(product.path) ? [] : product.offers.filter(o => o.enabled)

export async function recordPrices(db: Database, products: PublicProduct[], now: number) {
  const statements = products.filter(p => ['/product/chatgpt', '/product/codex-credits'].includes(p.path)).flatMap(priceOffers).map(o => db.prepare(`INSERT OR IGNORE INTO public_price_history(plan,observed,cents)
    SELECT ?,?,? WHERE (SELECT cents FROM public_price_history WHERE plan=? ORDER BY observed DESC LIMIT 1) IS NOT ?
    AND NOT EXISTS(SELECT 1 FROM public_price_history WHERE plan=? AND observed>=?)`)
    .bind(o.id, now, o.price_cents, o.id, o.price_cents, o.id, now))
  if (statements.length) await db.batch(statements)
}

export async function shopSnapshot(catalog: PublicCatalog) {
  const products = publicProducts(catalog)
  const snapshot: Snapshot = {}
  for (const p of products) {
    snapshot[p.path] = await hash(JSON.stringify([p.name, p.description, catalog.checkoutEnabled,
      priceOffers(p).map(o => [o.id, o.name, o.price_cents, o.renewal_only])]))
  }
  const listings = await hash(JSON.stringify(snapshot))
  snapshot['/'] = await hash(JSON.stringify([catalog.platformBranding, listings]))
  snapshot['/pricing'] = listings
  snapshot['/price-history'] = listings
  snapshot['/about'] = await hash(JSON.stringify(catalog.platformBranding))
  snapshot['/help/'] = await hash(JSON.stringify(publicArticles.map(a => [a.slug, a.title])))
  for (const article of publicArticles) snapshot['/help/' + article.slug] = await hash(JSON.stringify(article))
  return snapshot
}

// Reject incomplete responses instead of interpreting an outage as a mass removal.
export async function blogSnapshot(origin: string, fetcher = fetch) {
  const snapshot: Snapshot = {}
  for (const section of ['posts', 'pages', 'topics']) {
    const response = await fetcher(origin + '/sitemap-' + section + '.xml', { redirect: 'manual', signal: AbortSignal.timeout(6000) })
    if (!response.ok) throw new Error('Blog map unavailable')
    const xml = await response.text()
    const entries = [...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g)]
    if (!entries.length || !xml.includes('</urlset>')) throw new Error('Incomplete blog map')
    for (const [, url, detail] of entries) {
      const path = new URL(url).pathname
      if (url !== origin + path || !/^\/(?:(?:posts|pages|topics)\/[a-z0-9_-]+|learning-path\/)?$/i.test(path)) throw new Error('Unexpected blog URL')
      snapshot[path] = detail.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] || '1'
    }
  }
  snapshot['/'] = await hash(JSON.stringify(snapshot))
  return snapshot
}

// Legacy queues tracked observations even when a POST failed. Keep a null
// fingerprint for every unresolved URL, including already removed pages.
function deliveredSnapshot(row: Feed | null): Record<string, string | null> {
  if (!row) return {}
  if (row.accepted_snapshot !== null) return JSON.parse(row.accepted_snapshot)
  const known = JSON.parse(row.snapshot)
  for (const path of JSON.parse(row.pending)) known[path] = null
  return known
}

function indexNowRetryAt(status: number, header: string | null, previous: number | null, attempts: number, at: number) {
  const value = header?.trim() ?? ''
  let requested = 0
  if (/^\d+$/.test(value)) {
    const target = at + Number(value) * 1000
    if (Number.isSafeInteger(target) && target <= 8.64e15) requested = target
  } else if (/^[A-Za-z]{3}, \d\d [A-Za-z]{3} \d{4} \d\d:\d\d:\d\d GMT$/.test(value)) {
    const target = Date.parse(value)
    if (target > at) requested = target
  }
  if (status === 429) {
    if (previous === 429) return Math.max(requested, at + 24 * 60 * publishMinuteMs)
    return requested ? Math.max(requested, at + 10 * publishMinuteMs) : at + 60 * publishMinuteMs
  }
  if (requested) return requested
  return at + Math.min(1440, 10 * 2 ** Math.min(10, attempts - 1)) * publishMinuteMs
}

export async function publishChanges(db: Database, origin: string, key: string, next: Snapshot, now: number, fetcher = fetch, receivedAt = () => now) {
  if (!validOrigin(origin) || !keyPattern.test(key)) return
  const row = await db.prepare('SELECT * FROM search_publications WHERE site=?').bind(origin).first<Feed>()
  // Scheduled events may be delayed behind reconciliation. Lease from the
  // actual claim, but still reject older scheduled ticks by their event time.
  const claimTime = Math.max(now, receivedAt())
  if (row && (row.checked >= now || row.lease_until > claimTime)) return
  const delivered = deliveredSnapshot(row)
  // Recompute even while paused. Reverted edits drop out, repeated edits
  // collapse to their latest version and removed URLs stay in the diff.
  const pending = Object.keys({ ...delivered, ...next }).filter(path => delivered[path] !== next[path])
  if (pending.some(p => !/^\/[a-zA-Z0-9_/-]*$/.test(p) || p.includes('//'))) throw new Error('Invalid path')
  const due = pending.length > 0 && (!row || row.retry_at <= claimTime)
  // A nonzero retry_at on an accepted batch paces the remaining backlog.
  // If edits revert, only clear that pacing delay, never a server cooldown.
  const recovering = Boolean(row?.retry_at)
  const lease = due ? claimTime + publishMinuteMs : 0
  // Compare both fields: a prior sender may have completed between read and claim.
  const claim = await db.prepare(`INSERT INTO search_publications(site,snapshot,pending,attempts,retry_at,checked,accepted_snapshot,lease_until)
    VALUES(?,?,?,0,0,?,?,?)
    ON CONFLICT(site) DO UPDATE SET snapshot=excluded.snapshot,pending=excluded.pending,checked=excluded.checked,
      retry_at=CASE WHEN excluded.pending='[]' AND search_publications.last_status IN (200,202)
        THEN 0 ELSE search_publications.retry_at END,
      accepted_snapshot=excluded.accepted_snapshot,lease_until=excluded.lease_until
    WHERE search_publications.checked=? AND search_publications.lease_until=? RETURNING checked`)
    .bind(origin, JSON.stringify(next), JSON.stringify(pending), now, JSON.stringify(delivered), lease, row?.checked ?? -1, row?.lease_until ?? 0).first()
  if (!claim || !due) return
  let status = 0
  let retryAfter: string | null = null
  // Probe with one live article if possible. Keep it at the head so the
  // acknowledged prefix below still matches exactly what was sent.
  const probe = row?.last_status === 429 && row.attempts >= 2
  if (probe) {
    const article = pending.findIndex(path => next[path] !== undefined && /^\/(posts|help)\/[^/]/.test(path))
    if (article > 0) pending.unshift(...pending.splice(article, 1))
  }
  const batch = pending.slice(0, probe ? 1 : recovering ? 10 : 50)
  try {
    const result = await fetcher('https://api.indexnow.org/indexnow', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: origin + '/' + key + '.txt', urlList: batch.map(p => origin + p) }),
    })
    status = result.status
    retryAfter = result.headers.get('Retry-After')
    await result.body?.cancel()
  } catch { /* Transport failures keep the same URLs queued. */ }
  const at = Math.max(claimTime, receivedAt())
  const accepted = status === 200 || status === 202
  const attempts = accepted ? 0 : (row?.attempts ?? 0) + 1
  const delayNextBatch = recovering && pending.length > batch.length
  const retryAt = accepted
    ? (delayNextBatch ? at + 30 * publishMinuteMs : 0)
    : indexNowRetryAt(status, retryAfter, row?.last_status ?? null, attempts, at)
  if (accepted) {
    for (const path of batch) {
      if (next[path] === undefined) delete delivered[path]
      else delivered[path] = next[path]
    }
  }
  await db.prepare(`UPDATE search_publications SET accepted_snapshot=?,pending=?,attempts=?,retry_at=?,last_status=?,last_sent=?,lease_until=0
    WHERE site=? AND checked=? AND lease_until=?`)
    .bind(JSON.stringify(delivered), JSON.stringify(accepted ? pending.slice(batch.length) : pending), attempts, retryAt, status, at, origin, now, lease).run()
}

export async function syncShop(env: Env, now: number, getCatalog: (request: Request, env: Env) => Promise<Response>) {
  const origin = env.STOREFRONT_SEO_ORIGIN
  if (!origin || !validOrigin(origin)) return
  const res = await getCatalog(new Request(origin + '/api/catalog'), env)
  if (!res.ok) throw new Error('Catalog unavailable')
  const catalog = await res.json() as PublicCatalog
  if (!Array.isArray(catalog.plans) || !catalog.platformBranding) throw new Error('Incomplete catalog')
  if (catalog.checkoutEnabled) await recordPrices(env.INTEREST_DB, publicProducts(catalog), now)
  if (env.INDEXNOW_KEY) await publishChanges(env.INTEREST_DB, origin, env.INDEXNOW_KEY, await shopSnapshot(catalog), now, fetch, Date.now)
}

export async function syncBlog(env: Env, now: number) {
  const origin = env.STOREFRONT_BLOG_ORIGIN
  if (origin && validOrigin(origin) && env.BLOG_INDEXNOW_KEY)
    await publishChanges(env.INTEREST_DB, origin, env.BLOG_INDEXNOW_KEY, await blogSnapshot(origin), now, fetch, Date.now)
}
