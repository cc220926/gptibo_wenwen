import { isGuideReferral } from '../shared/github-source.ts'
import { skipStorefrontMetrics } from './conversion-events.ts'
import { searchSource, trackSearch, type SearchMetrics } from './search-traffic.ts'
import commerceWorker from './index.ts'
import { secureResponse } from './security.ts'
import { publicStorefront, noindexNavigationShell, invalidatePublicCatalog, type SeoEnv } from './public-seo.ts'
import { publicProducts, type PublicCatalog } from '../shared/public-storefront.ts'
import { recordPrices } from './search-publishing.ts'
import { commerce } from './commerce.ts'
import { scheduleSecurityEvent } from './security-events.ts'
import { attributeLanding, attributeOrder } from './search-conversions.ts'

// API requests and scheduled work retain the original handler and Env identity.
// This wrapper is deliberately separate from payment / fulfillment routing.
async function captureRetailUpdate(env: SeoEnv) {
  const observed = Date.now()
  const res = await commerce(new Request(env.STOREFRONT_SEO_ORIGIN + '/api/catalog'), env)
  if (!res.ok) return
  const catalog = await res.json() as PublicCatalog
  if (catalog.checkoutEnabled) await recordPrices(env.INTEREST_DB, publicProducts(catalog), observed)
}

export function withPublicStorefront(worker: typeof commerceWorker) {
  return {
    scheduled: worker.scheduled,
    async fetch(request: Request, env: SeoEnv & { SEARCH_METRICS?: SearchMetrics }, context?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
      const path = new URL(request.url).pathname
      if (path.startsWith('/api/')) {
        const response = await worker.fetch(request, env, context)
        if (path.startsWith('/api/admin/') || path.startsWith('/api/partner/auth/')) {
          scheduleSecurityEvent(request, response, env, context)
        }
        if (context && path === '/api/orders' && request.method === 'POST' && response.status === 201 && new URL(request.url).origin === env.STOREFRONT_SEO_ORIGIN) {
          context.waitUntil(attributeOrder(request, response, env).catch(() => undefined))
        }
        if (request.method !== 'GET' && request.method !== 'HEAD' && response.ok && /^\/api\/admin\/(?:catalog|plans|branding|announcement|product-visibility|marketing-metric|inventory|xgift|account_supplier)(?:\/|$)/.test(path)) {
          if (context && env.STOREFRONT_SEO_ORIGIN && /^\/api\/admin\/(?:catalog|plans|product-visibility|inventory)(?:\/|$)/.test(path)) {
            context.waitUntil(captureRetailUpdate(env).catch(() => undefined))
          }
          try { invalidatePublicCatalog(env) } catch { /* Cache maintenance cannot fail an admin operation. */ }
        }
        return response
      }
      try {
        const publicResponse = await publicStorefront(request, env)
        if (publicResponse) {
          if (publicResponse.status === 200 && publicResponse.headers.get('Content-Type')?.startsWith('text/html') &&
              !publicResponse.headers.get('X-Robots-Tag')?.includes('noindex') && /^\/(?:pricing|about|price-history|product\/[a-z0-9_-]+|help\/[a-z0-9-]*)?$/.test(path)) {
            try {
              const source = searchSource(request)
              const skipReferral = source && isGuideReferral(source) &&
                (request.headers.get('sec-fetch-dest') !== 'document' || skipStorefrontMetrics(request, env))
              if (source && !skipReferral) {
                trackSearch(request, env.SEARCH_METRICS, 'shop', source)
                await attributeLanding(request, publicResponse, source, env, context)
              }
            } catch { /* Analytics is optional. */ }
          }
          return publicResponse
        }
        return await noindexNavigationShell(request, env, await worker.fetch(request, env))
      } catch {
        // SEO must fail closed for indexing, without blocking the original app.
        if (['/sitemap.xml', '/robots.txt'].includes(new URL(request.url).pathname)) {
          return secureResponse(request, new Response(request.method === 'HEAD' ? null : 'Public discovery temporarily unavailable', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Retry-After': '120' } }))
        }
        const response = await worker.fetch(request, env)
        const headers = new Headers(response.headers)
        headers.set('X-Robots-Tag', 'noindex, nofollow')
        headers.set('Cache-Control', 'no-store')
        const fallback = new Response(response.body, { status: response.status, statusText: response.statusText, headers })
        return noindexNavigationShell(request, env, fallback, true)
      }
    },
  }
}
export default withPublicStorefront(commerceWorker)
