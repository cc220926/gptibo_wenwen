import { hash, type Database, type Env } from './platform.ts'
import { publicArticles } from '../shared/public-help.ts'
import { publicProducts, type PublicCatalog, type PublicProduct } from '../shared/public-storefront.ts'

type Snapshot = Record<string, string>
type Feed = { snapshot: string; pending: string; attempts: number; retry_at: number; checked: number }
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

export async function publishChanges(db: Database, origin: string, key: string, next: Snapshot, now: number, fetcher = fetch) {
  if (!validOrigin(origin) || !keyPattern.test(key)) return
  const row = await db.prepare('SELECT * FROM search_publications WHERE site=?').bind(origin).first<Feed>()
  if (row && row.checked >= now) return
  const old: Snapshot = row ? JSON.parse(row.snapshot) : {}
  const changes = Object.keys({ ...old, ...next }).filter(path => old[path] !== next[path])
  const pending = [...new Set<string>([...(row ? JSON.parse(row.pending) : []), ...changes])]
  if (pending.some(p => !/^\/[a-zA-Z0-9_\/-]*$/.test(p) || p.includes('//'))) throw new Error('Invalid path')
  const due = pending.length && (!row || row.retry_at <= now)
  const snapshot = JSON.stringify(next)
  // Atomically claim this scan; a crashed sender leaves a retryable queue.
  const claim = await db.prepare(`INSERT INTO search_publications(site,snapshot,pending,attempts,retry_at,checked) VALUES(?,?,?,0,?,?)
    ON CONFLICT(site) DO UPDATE SET snapshot=excluded.snapshot,pending=excluded.pending,retry_at=excluded.retry_at,checked=excluded.checked
    WHERE search_publications.checked=? RETURNING checked`)
    .bind(origin, snapshot, JSON.stringify(pending), due ? now + 5 * publishMinuteMs : row?.retry_at ?? 0, now, row?.checked ?? -1).first()
  if (!claim || !due) return
  let status = 0
  const batch = pending.slice(0, 1000)
  try {
    const result = await fetcher('https://api.indexnow.org/indexnow', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: origin + '/' + key + '.txt', urlList: batch.map(p => origin + p) }),
    })
    status = result.status
    await result.body?.cancel()
  } catch { /* Transport failures keep the same URLs queued. */ }
  const accepted = status === 200 || status === 202
  const attempts = accepted ? 0 : (row?.attempts ?? 0) + 1
  const delay = accepted ? 0 : Math.min(1440, (status === 429 ? 60 : 10) * 2 ** Math.min(10, attempts - 1))
  await db.prepare(`UPDATE search_publications SET pending=?,attempts=?,retry_at=?,last_status=?,last_sent=? WHERE site=? AND checked=?`)
    .bind(JSON.stringify(accepted ? pending.slice(batch.length) : pending), attempts, now + delay * publishMinuteMs, status, now, origin, now).run()
}

export async function syncShop(env: Env, now: number, getCatalog: (request: Request, env: Env) => Promise<Response>) {
  const origin = env.STOREFRONT_SEO_ORIGIN
  if (!origin || !validOrigin(origin)) return
  const res = await getCatalog(new Request(origin + '/api/catalog'), env)
  if (!res.ok) throw new Error('Catalog unavailable')
  const catalog = await res.json() as PublicCatalog
  if (!Array.isArray(catalog.plans) || !catalog.platformBranding) throw new Error('Incomplete catalog')
  if (catalog.checkoutEnabled) await recordPrices(env.INTEREST_DB, publicProducts(catalog), now)
  if (env.INDEXNOW_KEY) await publishChanges(env.INTEREST_DB, origin, env.INDEXNOW_KEY, await shopSnapshot(catalog), now)
}

export async function syncBlog(env: Env, now: number) {
  const origin = env.STOREFRONT_BLOG_ORIGIN
  if (origin && validOrigin(origin) && env.BLOG_INDEXNOW_KEY)
    await publishChanges(env.INTEREST_DB, origin, env.BLOG_INDEXNOW_KEY, await blogSnapshot(origin), now)
}
