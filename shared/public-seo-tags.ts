import { publicPrice, type PublicProduct } from './public-storefront.ts'

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export type StructuredData = { jsonLd: string; ogTags: string }
// JSON-LD inside <script>: escape "<" so catalog text can never close the element.
export const jsonLdTags = (...items: object[]) => items.map(item => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...item }).replace(/</g, '\\u003c')}</script>`).join('')
// Default 1200×630 share card for the main store (public/images/og-default.png).
export const shareImagePath = '/images/og-default.png'
const shareImageUrl = (url: string) => new URL(shareImagePath, url).href
export const openGraphTags = (type: string, url: string, title: string, description: string, site: string) =>
  `<meta property="og:type" content="${type}"><meta property="og:url" content="${escapeHtml(url)}"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">${site ? `<meta property="og:site_name" content="${escapeHtml(site)}">` : ''}<meta property="og:locale" content="zh_CN"><meta property="og:image" content="${escapeHtml(shareImageUrl(url))}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="ChatGPT Plus / Pro 代充 · Codex 点数充值"><meta name="twitter:card" content="summary_large_image">`
function storeOrganization(origin: string, name: string) {
  return { '@type': 'Organization', '@id': origin + '/#organization', name, url: origin + '/' }
}
function structuredDataForHome(origin: string, brand: string, title: string, description: string, blogHome?: string): StructuredData {
  const shop = storeOrganization(origin, brand)
  return {
    jsonLd: jsonLdTags(
      { ...shop, mainEntityOfPage: origin + '/about', description, image: shareImageUrl(origin + '/'), ...(blogHome ? { sameAs: [blogHome] } : {}) },
      { '@type': 'WebSite', name: brand, url: origin + '/', inLanguage: 'zh-CN', publisher: { '@id': shop['@id'] } },
    ),
    ogTags: openGraphTags('website', origin + '/', title, description, brand),
  }
}
// Only offers currently purchasable on the storefront; no ratings or reviews.
function structuredDataForProduct(origin: string, brand: string, product: PublicProduct, title: string, purchasable: boolean): StructuredData {
  const url = origin + product.path
  const shop = storeOrganization(origin, brand)
  const offers = purchasable ? product.offers.filter(offer => offer.enabled).map(offer => ({
    '@type': 'Offer', name: offer.name, price: publicPrice(offer.price_cents), priceCurrency: 'CNY',
    availability: 'https://schema.org/InStock', url, seller: shop,
  })) : []
  const breadcrumb = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: brand, item: origin + '/' }, { '@type': 'ListItem', position: 2, name: product.name, item: url }] }
  const topUpName = product.id === 'chatgpt' ? 'ChatGPT 自有账号订阅代充' : product.id === 'codex-credits' ? 'Codex 点数充值' : undefined
  const entity = topUpName
    ? { '@type': 'Service', '@id': url + '#service', name: topUpName, provider: shop }
    : { '@type': 'Product', '@id': url + '#product', name: product.name }
  return {
    jsonLd: jsonLdTags({ ...entity, description: product.description, url, image: shareImageUrl(url), ...(offers.length ? { offers } : {}) }, breadcrumb),
    ogTags: openGraphTags('product', url, title, product.description, brand),
  }
}
export function storefrontHeadMarkup(origin: string, brand: string, title: string, description: string, product: PublicProduct | undefined, checkoutEnabled: boolean, blogHome?: string) {
  const tags = product ? structuredDataForProduct(origin, brand, product, title, checkoutEnabled) : structuredDataForHome(origin, brand, title, description, blogHome)
  // The standalone help and pricing documents retain their static tags.
  return (tags.jsonLd + tags.ogTags).replace(/<(script|meta) /g, '<$1 data-storefront-meta ')
}
