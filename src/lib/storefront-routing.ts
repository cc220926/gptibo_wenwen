import { referralCodePattern } from '../../shared/partner-link.ts'
type StorefrontLocation = { pathname: string; search: string; hash: string }

export function storefrontShopSlug(pathname: string) {
  if (pathname.startsWith('/r/')) { const code = pathname.split('/')[2]; return referralCodePattern.test(code ?? '') ? code : '!' }
  return pathname.startsWith('/s/') ? pathname.split('/')[2] || '!' : undefined
}

function basePath(pathname: string) {
  const slug = storefrontShopSlug(pathname)
  return slug === undefined ? '' : `/${pathname.startsWith('/r/') ? 'r' : 's'}/${pathname.split('/')[2] ?? ''}`
}

export function storefrontHref(page: string, current: StorefrontLocation = location) {
  const suffix = page === 'store' ? '/' : page === 'orders' ? '/orders' : page === 'help' ? '/help/' : `/product/${encodeURIComponent(page.slice('product/'.length))}`
  const base = basePath(current.pathname)
  return (page === 'store' && base ? base : base + suffix) + current.search
}

function pathPage(current: StorefrontLocation) {
  const path = current.pathname.slice(basePath(current.pathname).length).replace(/\/$/, '')
  if (path === '/orders') return 'orders'
  const product = path.match(/^\/product\/([^/]+)$/)
  if (product) {
    try { return `product/${decodeURIComponent(product[1])}` } catch { return `product/${product[1]}` }
  }
  return 'store'
}

// Only the main shop's former information overlays have public product URLs.
function legacyAssistedPage({ pathname, hash }: StorefrontLocation) {
  if (pathname !== '/') return
  if (hash === '#info-gpt-plus') return 'product/gpt-plus'
  if (hash === '#info-codex-sms') return 'product/codex-sms'
}

export function readStorefrontPage(current: StorefrontLocation = location) {
  const assisted = legacyAssistedPage(current)
  if (assisted) return assisted
  const hash = current.hash.slice(1)
  if (hash === 'orders') return 'orders'
  if (['product', 'products'].includes(hash)) return 'store'
  if (/^product\/[a-z0-9_-]+$/i.test(hash)) return hash
  const page = pathPage(current)
  if (page === 'store' && ['help', 'subscriptions', 'how-it-works'].includes(hash)) return 'product/chatgpt'
  return page
}

// Replace known legacy routes while leaving ordinary section anchors intact.
export function canonicalStorefrontUrl(current: StorefrontLocation = location) {
  const assisted = legacyAssistedPage(current)
  if (assisted) return storefrontHref(assisted, current)
  const legacy = ['#product', '#products', '#orders'].includes(current.hash) || /^#product\/[a-z0-9_-]+$/i.test(current.hash)
  const section = ['#help', '#subscriptions', '#how-it-works'].includes(current.hash) && pathPage(current) === 'store'
  if (!legacy && !section) return null
  return storefrontHref(readStorefrontPage(current), current) + (section ? current.hash : '')
}

// Explicit shop selection accompanies buyer APIs; the server validates the
// relationship against the hostname, never trusting this header as authority.
export function storefrontScopeHeaders(current: Pick<StorefrontLocation, 'pathname'> = location): Record<string, string> {
  const slug = storefrontShopSlug(current.pathname)
  return slug === undefined ? {} : { 'X-Storefront-Shop': slug }
}

// Custom domains and referral stores retain their existing storefronts.
export function isClosedHomepage(current: Pick<Location, 'hostname' | 'pathname' | 'search' | 'hash'>) {
  const platform = ['shop.example.invalid', 'localhost', '127.0.0.1', '[::1]'].includes(current.hostname)
  return platform && current.pathname === '/' && readStorefrontPage(current) === 'store'
}
