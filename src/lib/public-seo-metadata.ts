import { publicPageMetadata, type PublicCatalog } from '../../shared/public-storefront.ts'
import { storefrontHeadMarkup } from '../../shared/public-seo-tags.ts'

let previousShareMarkup: string | undefined
function syncShareMarkup(markup: string) {
  if (markup === previousShareMarkup) return
  document.head.querySelectorAll('[data-storefront-meta]').forEach(tag => tag.remove())
  if (markup) document.head.insertAdjacentHTML('beforeend', markup)
  previousShareMarkup = markup
}

// Metadata only: never touches routing, history, checkout, cookies or requests.
export function syncPublicPageMetadata(page: string, catalog: PublicCatalog, homeTitle: string, description: string, ready: boolean) {
  const root = document.documentElement
  const origin = root.dataset.publicOrigin
  if (root.dataset.publicSeo !== 'true' || origin !== location.origin) return
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  // Keep the server's metadata for its own route while the first catalog is pending.
  const publicPath = page === 'store' ? '/' : page.startsWith('product/') ? '/' + page : null
  if (!ready && publicPath && canonical?.href === origin + publicPath) return
  const metadata = ready ? publicPageMetadata(page, catalog, homeTitle, description) : null
  let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
  if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots) }
  robots.content = metadata ? 'index, follow' : 'noindex, nofollow'
  if (!metadata) {
    canonical?.remove()
    syncShareMarkup('')
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute('content', description)
    document.title = page === 'orders' ? '我的订单 · ' + (catalog.platformBranding?.name || homeTitle) : homeTitle
    return
  }
  document.title = metadata.title
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute('content', metadata.description)
  const link = canonical ?? document.createElement('link')
  link.rel = 'canonical'; link.href = origin + metadata.path
  if (!canonical) document.head.append(link)
  syncShareMarkup(storefrontHeadMarkup(origin, catalog.platformBranding?.name || '商店', metadata.title, metadata.description, metadata.product, catalog.checkoutEnabled === true, root.dataset.publicBlog))
}
