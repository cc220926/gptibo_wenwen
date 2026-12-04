// Dedicated Cloudflare for SaaS ingress. Only the exact pilot hostname is routed here.
// Management, payment notifications and scheduled reconciliation run on the platform Worker.
import { commerce } from './commerce.ts'
import { ApiError, json, type Env } from './platform.ts'
import type { BoundPartner } from './partner-domain.ts'
import { partnerProductIds } from './partner-product-policy.ts'
import { limitApi } from './rate-limit.ts'
import { requireSecureTransport, secureResponse } from './security.ts'
import { recordVisitor } from './visitors.ts'

const pilotProducts = new Set(['duolingo', 'gemini', 'x-premium'])
const pages = /^\/(?:orders\/?|product\/(?:duolingo|gemini|x-premium)\/?)?$/
const assets = /^\/(?:assets|brands|products|feedback)\/[\w./-]+\.(?:js|css|svg|webp|png|jpe?g|woff2?|mp4)$/i
const buyerApi = /^\/api\/(?:catalog|visitors|orders(?:\/(?:client|verification|recovery\/(?:session|send|verify|logout)|xgift\/eligibility|YMX-[A-F0-9]{32}(?:\/(?:payment|refunds))?))?)$/
const missing = () => json({ error: '该商店或页面暂不可用。' }, 404)

async function route(request: Request, env: Env) {
  const url = new URL(request.url), path = url.pathname
  if (!env.PILOT_PARTNER_ID || !env.PILOT_HOSTNAME || url.host !== env.PILOT_HOSTNAME) return missing()
  const transport = requireSecureTransport(request)
  if (transport) return transport
  const read = request.method === 'GET' || request.method === 'HEAD'
  if (read && path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } })
  if (read && (assets.test(path) || ['/favicon.svg','/icons.svg','/storefront-startup.css'].includes(path))) return env.ASSETS.fetch(request)
  if (!buyerApi.test(path) && !(read && pages.test(path))) return missing()
  const limited = await limitApi(request, env, path)
  if (limited) return limited
  const partner = await env.INTEREST_DB.prepare("SELECT p.*, d.challenge bindingChallenge FROM partner_domain_pilot d JOIN partners p ON p.id=d.partner_id WHERE d.hostname=? AND d.partner_id=? AND d.state='active' AND p.active=1")
    .bind(url.hostname, env.PILOT_PARTNER_ID).first<BoundPartner>()
  if (!partner) return missing()
  if (pages.test(path)) {
    const shell = await env.ASSETS.fetch(new Request(url.origin + '/', { method: request.method }))
    const headers = new Headers(shell.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(shell.body, { status: shell.status, headers })
  }
  if ([url.searchParams.get('partner'), request.headers.get('X-Storefront-Shop')].some(slug => slug !== null && slug !== partner.slug)) return missing()
  if (path === '/api/visitors') return recordVisitor(request, env, partner.id)
  const scoped: Env = {
    ...env, PARTNER_PRODUCT_IDS: partnerProductIds(env).filter(id => pilotProducts.has(id)).join(','),
  }
  return commerce(request, scoped, partner)
}

export default {
  async fetch(request: Request, env: Env) {
    let response: Response
    try { response = await route(request, env) }
    catch (e) { response = json({ error: e instanceof ApiError ? e.message : '商店暂时无法访问。' }, e instanceof ApiError ? e.status : 503) }
    const result = secureResponse(request, response)
    result.headers.set('X-Robots-Tag', 'noindex, nofollow')
    return result
  },
}
