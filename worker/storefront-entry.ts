import { trackSearch, type SearchMetrics } from './search-traffic.ts'
import commerceWorker from './index.ts'
import { secureResponse } from './security.ts'
import { publicStorefront, noindexNavigationShell, invalidatePublicCatalog, type SeoEnv } from './public-seo.ts'

// API requests and scheduled work retain the original handler and Env identity.
// This wrapper is deliberately separate from payment / fulfillment routing.
export function withPublicStorefront(worker: typeof commerceWorker) {
  return {
    scheduled: worker.scheduled,
    async fetch(request: Request, env: SeoEnv & { SEARCH_METRICS?: SearchMetrics }): Promise<Response> {
      const path = new URL(request.url).pathname
      if (path.startsWith('/api/')) {
        const response = await worker.fetch(request, env)
        if (request.method !== 'GET' && request.method !== 'HEAD' && response.ok && /^\/api\/admin\/(?:catalog|plans|branding|announcement|product-visibility|marketing-metric|inventory|xgift|account_supplier)(?:\/|$)/.test(path)) {
          try { invalidatePublicCatalog(env) } catch { /* Cache maintenance cannot fail an admin operation. */ }
        }
        return response
      }
      try {
        const publicResponse = await publicStorefront(request, env)
        if (publicResponse) {
          if (publicResponse.status === 200 && publicResponse.headers.get('Content-Type')?.startsWith('text/html') &&
              !publicResponse.headers.get('X-Robots-Tag')?.includes('noindex') && /^\/(?:pricing|product\/[a-z0-9_-]+|help\/[a-z0-9-]*)?$/.test(path)) {
            trackSearch(request, env.SEARCH_METRICS, 'shop')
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
