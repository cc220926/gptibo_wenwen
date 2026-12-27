import { STOREFRONT_PRODUCTS } from './product-order.ts'
import { serviceProductRoute } from './service-presentation.ts'
import { smsDescription, storefrontOffer } from './storefront-sales.ts'
import { sessionSubmissionInstructions } from './storefront-order-copy.ts'

export type PublicOffer = {
  id: string; product_id: string; name: string; price_cents: number; enabled: number
  product_name?: string; description?: string; supply_kind?: string | null
  delisted?: number; delivery_type?: string; delivery_provider?: string | null; renewal_only?: number
}
export type PublicCatalog = {
  plans: PublicOffer[]; hiddenProductIds?: readonly string[]
  checkoutEnabled?: boolean
  platformBranding?: { name: string; pageTitle: string; headline: string; description: string } | null
}
export type PublicProduct = { id: string; path: string; name: string; description: string; offers: PublicOffer[] }
const descriptions: Record<string, string> = {
  chatgpt: '在自己的 ChatGPT 账号上开通或续费 Plus、Pro。' + sessionSubmissionInstructions + '充值进度可在「我的订单」查看。',
  'codex-credits': 'Codex 250 点或 500 点一次性点数包，直充到自己的 ChatGPT 账号。' + sessionSubmissionInstructions,
  'codex-sms': smsDescription,
}
export function publicProducts(catalog: PublicCatalog): PublicProduct[] {
  const hidden = new Set(catalog.hiddenProductIds ?? [])
  const groups = new Map<string, PublicProduct>()
  const offers = catalog.plans.filter(p => !hidden.has(p.product_id) && !p.delisted && /^[a-z0-9][a-z0-9_-]{0,95}$/i.test(p.product_id) && Number.isSafeInteger(p.price_cents) && p.price_cents >= 0)
  // Match the storefront's SMS card: mapped supply replaces its legacy spec.
  const sms = offers.some(p => p.supply_kind === 'codex-sms')
  for (const item of offers) {
    const offer = storefrontOffer(item)
    if (sms && offer.product_id === 'codex-sms' && offer.supply_kind !== 'codex-sms') continue
    const id = offer.supply_kind === 'codex-sms' ? 'codex-sms' : offer.product_id
    if (hidden.has(id)) continue
    const known = STOREFRONT_PRODUCTS.find(p => p.id === id)
    if (known && 'upcoming' in known) continue
    const custom = !known
    if (custom && !['stock', 'manual'].includes(offer.delivery_type ?? '')) continue
    const path = id === 'codex-sms' ? '/product/codex-sms' : custom ? '/' + serviceProductRoute(offer) : '/product/' + id
    if (hidden.has(path.slice('/product/'.length))) continue
    const name = known?.name ?? offer.product_name ?? '商品'
    const product = groups.get(path) ?? { id, path, name, description: descriptions[id] ?? offer.description ?? '选择规格前，请查看商品详情中的购买须知、交付方式和售后范围。', offers: [] }
    product.offers.push(offer)
    groups.set(path, product)
  }
  return [...groups.values()]
}
// A real product route wins over a raw supplier alias. A service product can
// contain a mix of normal options and options sold through another channel.
export function publicProductForPath(products: PublicProduct[], path: string) {
  return products.find(product => product.path === path) ?? products.find(product =>
    (product.path === '/product/gpt-plus' || product.path === '/product/codex-sms') &&
    product.offers.some(offer => '/product/' + offer.product_id === path))
}

// Search-facing titles for the main store; the storefront name stays unchanged.
const productTitles: Record<string, string> = {
  chatgpt: 'ChatGPT Plus / Pro 代充 · 支付宝付款',
  'codex-credits': 'Codex 点数充值 · 250 / 500 点',
  'codex-sms': 'Codex 接码',
}
export function publicProductTitle(product: PublicProduct, brand: string) { return (productTitles[product.id] ?? product.name) + ' · ' + brand }
export function publicPrice(cents: number) { return (cents / 100).toFixed(cents % 100 ? 2 : 0) }

export function publicPageMetadata(page: string, catalog: PublicCatalog, homeTitle: string, homeDescription: string): { title: string; description: string; path: string; product?: PublicProduct } | null {
  const brand = catalog.platformBranding?.name || '商店'
  if (page === 'store') return { title: homeTitle, description: homeDescription, path: '/' }
  const product = publicProducts(catalog).find(p => p.path === '/' + page)
  return product ? { title: publicProductTitle(product, brand), description: product.description, path: product.path, product } : null
}
