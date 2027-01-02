import { proTier, proTiers } from './subscription-catalog.ts'
import { STOREFRONT_PRODUCTS } from './product-order.ts'
import { serviceProductRoute } from './service-presentation.ts'
import { smsDescription, storefrontOffer } from './storefront-sales.ts'

export type PublicOffer = {
  id: string; product_id: string; name: string; price_cents: number; enabled: number
  product_name?: string; description?: string; supply_kind?: string | null
  delisted?: number; delivery_type?: string; delivery_provider?: string | null; renewal_only?: number
}
export type PublicCatalog = {
  plans: PublicOffer[]; hiddenProductIds?: readonly string[]
  checkoutEnabled?: boolean
  platformBranding?: { name: string; logo?: string; pageTitle: string; headline: string; description: string } | null
}
export type PublicProduct = { id: string; path: string; name: string; description: string; offers: PublicOffer[] }
const descriptions: Record<string, string> = {
  chatgpt: '在自己的 ChatGPT 账号上开通或续费 Plus、Pro，需要该账号的完整 Session。付款后在原订单核对账号和充值进度。',
  'codex-credits': 'Codex 点数包一次性补充你账号的 Codex 用量。点数直充需要目标 ChatGPT 账号的完整 Session。',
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
    const tier = id === 'chatgpt' ? proTier(offer.id) : undefined
    product.offers.push(tier ? { ...offer, name: tier.name } : offer)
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
  chatgpt: 'ChatGPT Plus / Pro 代充与续费 · 套餐价格对比及支付宝付款指南',
  'codex-credits': 'Codex 点数充值',
  'codex-sms': 'Codex 接码',
}
export function creditPackPoints(id: string) {
  const points = Number(/^codex-credits-([1-9]\d*)$/.exec(id)?.[1])
  return Number.isSafeInteger(points) ? points : 0
}

export function creditUnitPrice(offer: Pick<PublicOffer, 'id' | 'price_cents' | 'enabled' | 'product_id' | 'delisted'>) {
  const points = creditPackPoints(offer.id)
  if (offer.product_id !== 'codex-credits' || !points || !offer.enabled || offer.delisted ||
      !Number.isSafeInteger(offer.price_cents * 100) || offer.price_cents < 0) return null
  return { points, unit: '¥' + publicPrice(Math.round(offer.price_cents * 100 / points)) }
}

export function enabledCreditSizes(offers: readonly Pick<PublicOffer, 'id' | 'enabled' | 'delisted'>[]) {
  const points = offers.filter(offer => offer.enabled && !offer.delisted).map(offer => creditPackPoints(offer.id))
  return [...new Set(points.filter(Boolean))].sort((a, b) => a - b)
}

export function publicProductTitle(product: PublicProduct, brand: string, checkoutEnabled: boolean) {
  if (product.id === 'codex-credits' && checkoutEnabled) {
    const sizes = enabledCreditSizes(product.offers)
    if (sizes.length) return `Codex 点数充值价格 · ${sizes.join(' / ')} 点 · ${brand}`
  }
  return (productTitles[product.id] ?? product.name) + ' · ' + brand
}
export function publicPrice(cents: number) { return (cents / 100).toFixed(cents % 100 ? 2 : 0) }

export const subscriptionHeading = 'ChatGPT Plus 与 Pro 档位怎么选'
export const creditPacksHeading = 'Codex 点数包价格与选购'

export function productSearchDescription(product: PublicProduct, checkoutEnabled: boolean) {
  const available = checkoutEnabled ? product.offers.filter(p => p.enabled && !p.delisted) : []
  if (product.id === 'chatgpt') {
    const quotes = [{ id: 'plus', name: 'Plus' }, ...proTiers].flatMap(tier => {
      const offer = available.find(p => p.id === tier.id)
      return offer ? [tier.name + ' ¥' + publicPrice(offer.price_cents)] : []
    })
    const prices = quotes.length ? '当前月费：' + quotes.join('、') + '。' : ''
    return '比较 ChatGPT Plus 与 Pro 订阅档位。' + prices + '日常使用可先看 Plus，经常遇到用量上限再比较 Pro。续费或升级前核对到期日与本期应付金额。'
  }
  if (product.id === 'codex-credits') {
    const quotes = available.map(offer => ({ points: creditPackPoints(offer.id), price: offer.price_cents }))
      .filter(pack => pack.points > 0).sort((a, b) => a.points - b.points)
      .map(pack => pack.points + ' 点 ¥' + publicPrice(pack.price))
    const prices = quotes.length ? '：' + quotes.join('、') : ''
    return 'Codex 点数包价格' + prices + '。用预计任务消耗减去现有余额，再比较每 100 点成本。如果任务能等，先查看额度重置时间。'
  }
  return product.description
}

export function publicPageMetadata(page: string, catalog: PublicCatalog, homeTitle: string, homeDescription: string): { title: string; description: string; path: string; product?: PublicProduct } | null {
  const brand = catalog.platformBranding?.name || '商店'
  if (page === 'store') return { title: homeTitle, description: homeDescription, path: '/' }
  const product = publicProducts(catalog).find(p => p.path === '/' + page)
  return product ? { title: publicProductTitle(product, brand, catalog.checkoutEnabled === true), description: productSearchDescription(product, catalog.checkoutEnabled === true), path: product.path, product } : null
}
