import { serializePublicBootstrap } from '../shared/public-bootstrap.ts'
import { commerce } from './commerce.ts'
import { secureResponse } from './security.ts'
import type { Database, Env, Statement } from './platform.ts'
import { ApiError } from './platform.ts'
import { partnerCatalog, resolvePartner } from './partners.ts'
import { platformProductVisibility } from './platform-product-visibility.ts'
import { referralCodePattern } from '../shared/partner-link.ts'
import { publicPrice, publicProductTitle, publicProducts, type PublicCatalog, type PublicProduct } from '../shared/public-storefront.ts'
import { publicArticles, publicHelpCategories, publicHelpUpdated, type HelpParagraph, type PublicArticle } from '../shared/public-help.ts'

export type SeoEnv = Env & { STOREFRONT_SEO_ORIGIN?: string; STOREFRONT_BLOG_ORIGIN?: string; STOREFRONT_BLOG_GUIDES?: string; INDEXNOW_KEY?: string; SEO_CATALOG_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> } }
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

type StructuredData = { jsonLd: string; ogTags: string }
// JSON-LD inside <script>: escape "<" so catalog text can never close the element.
const ld = (...items: object[]) => items.map(item => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...item }).replace(/</g, '\\u003c')}</script>`).join('')
const og = (type: string, url: string, title: string, description: string, site: string) =>
  `<meta property="og:type" content="${type}"><meta property="og:url" content="${escape(url)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">${site ? `<meta property="og:site_name" content="${escape(site)}">` : ''}<meta property="og:locale" content="zh_CN"><meta name="twitter:card" content="summary">`
function structuredDataForHome(origin: string, brand: string, title: string, description: string, blogHome?: string): StructuredData {
  return {
    jsonLd: ld({ '@type': 'Organization', name: brand, url: origin + '/', description, ...(blogHome ? { sameAs: [blogHome] } : {}) }, { '@type': 'WebSite', name: brand, url: origin + '/', inLanguage: 'zh-CN' }),
    ogTags: og('website', origin + '/', title, description, brand),
  }
}
// Only offers currently purchasable on the storefront; no ratings or reviews.
function structuredDataForProduct(origin: string, brand: string, product: PublicProduct, title: string, purchasable: boolean): StructuredData {
  const url = origin + product.path
  const offers = purchasable ? product.offers.filter(offer => offer.enabled).map(offer => ({ '@type': 'Offer', name: offer.name, price: publicPrice(offer.price_cents), priceCurrency: 'CNY', availability: 'https://schema.org/InStock', url })) : []
  const breadcrumb = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: brand, item: origin + '/' }, { '@type': 'ListItem', position: 2, name: product.name, item: url }] }
  const items: object[] = [breadcrumb]
  if (offers.length) items.unshift({ '@type': 'Product', name: product.name, description: product.description, url, brand: { '@type': 'Brand', name: brand }, offers })
  return { jsonLd: ld(...items), ogTags: og('product', url, title, product.description, brand) }
}
function structuredDataForHelpArticle(origin: string, brand: string, article: PublicArticle): StructuredData {
  const url = origin + '/help/' + article.slug
  const category = publicHelpCategories.find(group => group.id === article.category)!
  return {
    jsonLd: ld(
      { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: article.title, acceptedAnswer: { '@type': 'Answer', text: article.answer } }] },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: '帮助中心', item: origin + '/help/' },
        { '@type': 'ListItem', position: 2, name: category.title, item: origin + '/help/#help-' + category.id },
        { '@type': 'ListItem', position: 3, name: article.title, item: url },
      ] },
    ),
    ogTags: og('article', url, brand ? article.title + ' · ' + brand : article.title, article.answer, brand),
  }
}
// Plain-text summary for AI search engines, generated from the live catalog.
function llmsText(origin: string, catalog: PublicCatalog, products: PublicProduct[], blogHome?: string) {
  const brand = catalog.platformBranding?.name || '商店'
  const lines = products.flatMap(product => product.offers.filter(offer => offer.enabled).map(offer => `- ${product.name} ${offer.name}：¥${publicPrice(offer.price_cents)}`))
  return `# ${brand}（${new URL(origin).host}）

> ${[catalog.platformBranding?.description, '本站是独立服务商，与 OpenAI 没有授权、代理或合作关系。'].filter(Boolean).join(' ')}

## 商品与价格（人民币，实时）

${lines.join('\n')}

ChatGPT Pro 档位对应：Pro 5× = 官方 Pro 100，Pro 10× = 官方 Pro 200，Pro 25× = 官方 Pro 500。

## 购买与售后

- ChatGPT 订阅充到用户自己的账号。付款后在原订单提交要充值账号的 Session，不需要密码或短信验证码。多数订单 3 分钟内完成。
- 账号当前有未到期订阅时可能无法充值。
- 充值到自己账号的 ChatGPT Plus / Pro 订阅质保 30 天，从订单显示充值成功时起算；质保订阅，不质保封号。多人共享、反向代理、违规使用和主动拒付不在质保范围内。
- 可开增值税普通发票，从原订单联系客服申请。

## 常用页面

- [价格表](${origin}${pricingPath})
${products.map(product => `- [${product.name}](${origin}${product.path})`).join('\n')}
${publicArticles.map(article => `- [${article.title}](${origin}/help/${article.slug})`).join('\n')}
${blogHome ? `- [教程笔记](${blogHome})\n` : ''}`
}

// Standalone, server-rendered price list for crawlers that do not run the
// storefront bundle. Prices and availability come from the same read-only
// catalog snapshot; ordering still happens on the unchanged product pages.
const officialTiers: Record<string, string> = { plus: '官方 Plus（$20/月）', 'pro-5x': '官方 Pro 100（$100/月）', 'pro-20x': '官方 Pro 200（$200/月）', 'pro-25x': '官方 Pro 500（$500/月）' }
const pricingFaq = [
  { q: '充值需要提供 ChatGPT 账号密码吗？', a: '不需要。付款后在原订单提交要充值账号的 Session 即可，不需要密码或短信验证码。' },
  { q: '付款后多久到账？', a: '多数订单 3 分钟内完成，进度可在原订单随时查看。' },
  { q: '有质保吗？', a: '充值到自己账号的 ChatGPT Plus / Pro 订阅享有 30 天质保，从订单显示充值成功时起算。质保订阅本身，不质保封号；多人共享、反向代理、违规使用和主动拒付不在质保范围内。' },
  { q: '可以开发票吗？', a: '可以开增值税普通发票，从原订单联系客服申请。' },
  { q: '本站 Pro 各档对应官方哪一档？', a: 'Pro 5× 对应官方 Pro 100，Pro 10× 对应官方 Pro 200，Pro 25× 对应官方 Pro 500。各档额度由 OpenAI 决定，以官方说明为准。' },
] as const
export const pricingPath = '/pricing'
// IndexNow ownership file. The key is a production variable, never committed;
// without a valid value the route does not exist. Submissions are sent by
// scripts/seo/push-indexing.mjs, never by the Worker.
export const indexNowKey = (value?: string) => value && /^[A-Za-z0-9-]{8,128}$/.test(value) ? value : null
export function pricingPage(origin: string, catalog: PublicCatalog, products: PublicProduct[], blogHome?: string) {
  const brand = catalog.platformBranding?.name || '商店'
  const purchasable = (catalog as { checkoutEnabled?: boolean }).checkoutEnabled !== false
  const listed = products.map(product => ({ product, offers: product.offers.filter(offer => offer.enabled) })).filter(item => item.offers.length)
  const productLinks = listed.map(({ product }) => `<a href="#pricing-${escape(product.id)}">${escape(product.name)}</a>`).join('')
  const tables = listed.map(({ product, offers }) => {
    const tier = offers.some(offer => officialTiers[offer.id])
    const rows = offers.map(offer => `<tr><td>${escape(offer.name)}</td>${tier ? `<td>${escape(officialTiers[offer.id] ?? '—')}</td>` : ''}<td class="pricing-price">¥${publicPrice(offer.price_cents)}</td></tr>`).join('')
    return `<section class="pricing-product" aria-labelledby="pricing-${escape(product.id)}">
      <h2 id="pricing-${escape(product.id)}">${escape(product.name)}<a href="${escape(product.path)}">查看详情与购买 ›</a></h2>
      <p>${escape(product.description)}</p>
      <div class="pricing-table-wrap"><table class="pricing-table"><thead><tr><th scope="col">规格</th>${tier ? '<th scope="col">对应档位</th>' : ''}<th scope="col">价格（人民币）</th></tr></thead><tbody>${rows}</tbody></table></div>
    </section>`
  }).join('')
  const body = `<div class="help-article pricing-page">
    <nav class="help-article-breadcrumb" aria-label="当前位置"><a href="/">${escape(brand)}</a><span aria-hidden="true">›</span><span aria-current="page">价格表</span></nav>
    <h1 id="pricing-title">ChatGPT Plus / Pro 代充价格表</h1>
    <p class="pricing-lead">以下为本站当前在售规格的实时价格，下单时以商品页显示的最终金额为准。</p>
    ${purchasable ? '' : '<p class="pricing-notice" role="status">商店当前暂停下单，价格仅供参考。</p>'}
    ${listed.length > 1 ? `<nav class="pricing-index" aria-label="按商品查看价格">${productLinks}</nav>` : ''}
    ${tables || '<p class="pricing-notice">当前没有在售商品。</p>'}
    <section aria-labelledby="pricing-facts-title"><h2 id="pricing-facts-title">购买说明</h2><ul class="pricing-facts">
      <li>会员充到你自己的 ChatGPT 账号，支付宝付款，不需要账号密码。</li>
      <li>多数订单 3 分钟内完成，进度可在原订单查看。</li>
      <li>充值到自己账号的 ChatGPT 订阅享有 30 天质保；质保订阅，不质保封号。成品号、Codex 点数和接码按各自商品的购买须知处理。</li>
      <li>可开增值税普通发票。</li>
    </ul></section>
    <section class="pricing-faq" aria-labelledby="pricing-faq-title"><h2 id="pricing-faq-title">常见问题</h2>${pricingFaq.map(item => `<h3>${escape(item.q)}</h3><p>${escape(item.a)}</p>`).join('')}</section>
    <div class="pricing-actions"><a class="pricing-primary" href="/">去商店选购</a><a href="/help/plus-vs-pro">Plus 和 Pro 怎么选</a><a href="/help/">帮助中心</a>${blogHome ? `<a href="${escape(blogHome)}">教程笔记</a>` : ''}</div>
    <p class="public-date">价格随商店实时更新 · 本站是独立服务商，与 OpenAI 没有授权、代理或合作关系。</p>
  </div>`
  const url = origin + pricingPath
  const items: object[] = [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: brand, item: origin + '/' }, { '@type': 'ListItem', position: 2, name: '价格表', item: url }] },
    { '@type': 'FAQPage', mainEntity: pricingFaq.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) },
  ]
  if (purchasable) items.push(...listed.map(({ product, offers }) => ({ '@type': 'Product', name: product.name, description: product.description, url: origin + product.path, brand: { '@type': 'Brand', name: brand }, offers: offers.map(offer => ({ '@type': 'Offer', name: offer.name, price: publicPrice(offer.price_cents), priceCurrency: 'CNY', availability: 'https://schema.org/InStock', url: origin + product.path })) })))
  const title = 'ChatGPT Plus / Pro 代充价格表 · Codex 点数价格 · ' + brand
  const description = (listed.length ? '实时价格：' + listed.flatMap(({ product, offers }) => offers.slice(0, 2).map(offer => `${product.name} ${offer.name} ¥${publicPrice(offer.price_cents)}`)).slice(0, 4).join('，') + '。' : '') + '支付宝付款，不需要密码，多数 3 分钟内到账，订阅质保 30 天，可开普票。'
  return { brand, title, description, body, structured: { jsonLd: ld(...items), ogTags: og('website', url, title, description, brand) } }
}

// Optional links to the operator's own tutorial site, shown on the main store
// only. Both values are deployment variables: without a valid origin nothing is
// rendered, and a malformed guide map only removes the per-article links.
type BlogGuide = { href: string; title: string }
export function blogLinks(env: SeoEnv) {
  const origin = seoOrigin(env.STOREFRONT_BLOG_ORIGIN)
  if (!origin) return null
  const guides = new Map<string, BlogGuide>()
  try {
    const parsed: unknown = JSON.parse(env.STOREFRONT_BLOG_GUIDES || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) for (const article of publicArticles) {
      const entry = (parsed as Record<string, unknown>)[article.slug]
      if (!Array.isArray(entry)) continue
      const [path, title] = entry as unknown[]
      if (typeof path !== 'string' || !/^\/[A-Za-z0-9/_-]{1,120}$/.test(path) || path.includes('//')) continue
      if (typeof title !== 'string' || !title.trim() || title.length > 80) continue
      guides.set(article.slug, { href: origin + path, title: title.trim() })
    }
  } catch { /* keep the blog home link */ }
  return { home: origin + '/', guides }
}

export function seoOrigin(value?: string) {
  if (!value) return null
  try {
    const url = new URL(value)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
    return url.origin
  } catch { return null }
}
export function readOnlyDatabase(database: Database): Database {
  return {
    prepare(sql) {
      if (!/^\s*SELECT\b/i.test(sql) || sql.includes(';')) throw new Error('Public catalog accepts a single SELECT only')
      const statement = database.prepare(sql)
      const wrap = (source: Statement): Statement => ({
        bind: (...values) => wrap(source.bind(...values)),
        first: () => source.first(), all: () => source.all(),
        run: async () => { throw new Error('Public catalog cannot execute writes') },
      })
      return wrap(statement)
    },
    batch: async () => { throw new Error('Public catalog cannot execute batches') },
  }
}
const catalogTtlMs = 15000
const retryDelayMs = 5000
type CatalogSnapshot = { catalog: PublicCatalog; fetchedAt: number }
type CatalogState = { snapshot?: CatalogSnapshot; inFlight?: Promise<CatalogSnapshot>; retryAt: number; generation: number }
const catalogStates = new WeakMap<Database, Map<string, CatalogState>>()
function catalogState(env: SeoEnv, origin: string) {
  let origins = catalogStates.get(env.INTEREST_DB)
  if (!origins) { origins = new Map(); catalogStates.set(env.INTEREST_DB, origins) }
  let state = origins.get(origin)
  if (!state) { state = { retryAt: 0, generation: 0 }; origins.set(origin, state) }
  return state
}
function cachedCatalog(env: SeoEnv, origin: string) {
  const snapshot = catalogStates.get(env.INTEREST_DB)?.get(origin)?.snapshot
  return snapshot && Date.now() - snapshot.fetchedAt < catalogTtlMs ? snapshot.catalog : null
}
// Memory invalidation only; never changes the already completed admin response.
export function invalidatePublicCatalog(env: Env) {
  for (const state of catalogStates.get(env.INTEREST_DB)?.values() ?? []) {
    state.snapshot = undefined; state.retryAt = 0; state.generation++
  }
}
async function publicCatalog(env: SeoEnv, origin: string): Promise<{ catalog: PublicCatalog; fetchedAt: number; fresh: boolean }> {
  const state = catalogState(env, origin)
  if (state.snapshot && Date.now() - state.snapshot.fetchedAt < catalogTtlMs) return { ...state.snapshot, fresh: false }
  if (!state.inFlight) {
    if (Date.now() < state.retryAt || !env.SEO_CATALOG_LIMITER) throw new Error('Public catalog budget unavailable')
    const generation = state.generation
    // One key across paths, query strings and clients; separate from buyer API quota.
    const operation = (async () => {
      if (!(await env.SEO_CATALOG_LIMITER!.limit({ key: 'public-catalog:' + origin })).success) throw new Error('Public catalog budget exhausted')
      const response = await commerce(new Request(origin + '/api/catalog'), { ...env, INTEREST_DB: readOnlyDatabase(env.INTEREST_DB) })
      if (!response.ok) throw new Error('Public catalog unavailable')
      const catalog = await response.json() as PublicCatalog
      if (!Array.isArray(catalog.plans) || !catalog.platformBranding) throw new Error('Public catalog incomplete')
      const snapshot = { catalog, fetchedAt: Date.now() }
      if (generation === state.generation) state.snapshot = snapshot
      return snapshot
    })()
    state.inFlight = operation
    // A response deadline does not cancel D1: keep the same in-flight operation
    // until it really settles, so stalled readers cannot start another batch.
    void operation.then(() => { state.inFlight = undefined }, () => { state.inFlight = undefined; state.retryAt = Date.now() + retryDelayMs })
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const snapshot = await Promise.race([
    state.inFlight,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Public catalog deadline')), 1500) }),
  ]).finally(() => clearTimeout(timer))
  return { ...snapshot, fresh: true }
}
const privatePath = (path: string) => /^\/(?:api|admin|orders|partner|join|r|s)(?:\/|$)/.test(path) || path.startsWith('/__preview/')
const assetPath = (path: string) => /^\/(?:assets|brands|fonts|images)\//.test(path) || /\.[a-z\d]{1,8}$/i.test(path)

function shopScope(pathname: string) {
  const match = pathname.match(/^\/(r|s)\/([a-zA-Z0-9-]{3,32})(\/.*)?$/)
  if (!match) return null
  const [, kind, slug, path = '/'] = match
  if (kind === 'r' ? !referralCodePattern.test(slug) : !referralCodePattern.test(slug) && !/^[a-z0-9][a-z0-9-]{2,31}$/.test(slug)) return null
  return { base: '/' + kind + '/' + slug, slug, path }
}
// React replaces the initial view for browsers. All clients receive the same HTML.
const startupRecovery = '<p class="storefront-startup-recovery">如果页面没有继续打开，可以<a href="">重新加载</a>，或查看<a href="/help/">购买指南</a>和<a href="' + pricingPath + '">价格表</a>。</p><noscript><p>当前浏览器未启用 JavaScript，启用后即可选购。</p></noscript>'
const startupShell = (brand: string) => `<main class="storefront-startup" data-storefront-startup aria-labelledby="storefront-startup-title"><p class="storefront-startup-brand">${escape(brand)}</p><p id="storefront-startup-title" class="storefront-startup-title" role="status">正在加载页面…</p><div class="storefront-startup-skeleton" aria-hidden="true"><span></span><div><i></i><i></i><i></i><i></i></div></div>${startupRecovery}</main>`

const productStartupCopy = {
  '/product/chatgpt': {
    title: 'ChatGPT 订阅',
    summary: '在自己的 ChatGPT 账号上开通 Plus 或 Pro。根据日常使用量选套餐，购买前核对账号的订阅状态。',
    guide: '/help/plus-vs-pro',
    guideTitle: 'Plus 和 Pro 怎么选',
  },
  '/product/codex-credits': {
    title: 'Codex 点数',
    summary: '给需要补充 Codex 用量的账号选择一次性点数包。可选规格以当前商品页为准。',
    guide: '/help/codex-credits',
    guideTitle: 'Codex 点数怎么选',
  },
} as const

function productStartupShell(brand: string, product?: PublicProduct) {
  const copy = product?.path === '/product/chatgpt' || product?.path === '/product/codex-credits'
    ? productStartupCopy[product.path] : null
  if (!copy || !product) return startupShell(brand)
  const names = [...new Set(product.offers.filter(offer => offer.enabled).map(offer => offer.name))]
  return `<main class="storefront-startup storefront-product-startup" data-storefront-startup aria-labelledby="storefront-startup-title">
    <p class="storefront-startup-brand">${escape(brand)}</p>
    <h1 class="storefront-startup-title" id="storefront-startup-title">${copy.title}</h1>
    <p class="storefront-startup-summary">${copy.summary}</p>
    ${names.length ? `<ul class="storefront-startup-offers" aria-label="套餐规格">${names.map(name => `<li>${escape(name)}</li>`).join('')}</ul>` : ''}
    <p class="storefront-startup-guide"><a href="${copy.guide}">${copy.guideTitle}</a></p>
    <p class="storefront-startup-status" role="status">正在加载商品详情…</p>
    ${startupRecovery}
  </main>`
}
const helpArticleLink = ({ slug, title }: PublicArticle, base: string) => `<a href="${base}/help/${slug}">${escape(title)}<span aria-hidden="true">›</span></a>`
function helpParagraph(paragraph: HelpParagraph) {
  const spans = typeof paragraph === 'string' ? [paragraph] : paragraph
  return spans.map(span => typeof span === 'string' ? escape(span) : `<code>${escape(span.code)}</code>`).join('')
}
function helpArticle(article: PublicArticle, base: string, productHref?: string, guide?: BlogGuide) {
  const category = publicHelpCategories.find(group => group.id === article.category)!
  const updated = article.updated ?? publicHelpUpdated
  const categoryArticles = publicArticles.filter(item => item.category === article.category)
  const position = categoryArticles.indexOf(article)
  const related = categoryArticles.filter(item => item !== article)
  const previous = categoryArticles[position - 1]
  const next = categoryArticles[position + 1]
  const characterCount = article.answer.length + article.sections.reduce((total, section) =>
    total + section.paragraphs.reduce((sum, paragraph) => sum + helpParagraph(paragraph).length, 0), 0)
  const readingMinutes = Math.ceil(characterCount / 350)
  const sections = article.sections.map(section =>
    `<section><h2>${escape(section.title)}</h2>${section.paragraphs.map(paragraph => `<p>${helpParagraph(paragraph)}</p>`).join('')}</section>`,
  ).join('')
  return `<div class="help-article-layout">
    <article class="help-article" aria-labelledby="help-article-title">
      <nav class="help-article-breadcrumb" aria-label="当前位置">
        <a href="${base}/help/">帮助中心</a><span aria-hidden="true">›</span>
        <a href="${base}/help/#help-${category.id}">${escape(category.title)}</a>
      </nav>
      <header>
        <h1 id="help-article-title">${escape(article.title)}</h1>
        <p class="help-article-reading-time">约 ${readingMinutes} 分钟读完</p>
        <p class="help-article-answer">${escape(article.answer)}</p>
      </header>
      <div class="help-article-body">${sections}
        ${article.sources?.length ? `<section aria-labelledby="help-article-sources"><h2 id="help-article-sources">官方参考</h2><ul>${article.sources.map(source => `<li><a href="${escape(source.href)}">${escape(source.title)}</a></li>`).join('')}</ul></section>` : ''}
      </div>
      ${previous || next ? `<nav class="help-article-pagination" aria-label="同分类文章翻页">
        ${previous ? `<a rel="prev" href="${base}/help/${previous.slug}"><small>‹ 上一篇</small>${escape(previous.title)}</a>` : ''}
        ${next ? `<a rel="next" href="${base}/help/${next.slug}"><small>下一篇 ›</small>${escape(next.title)}</a>` : ''}
      </nav>` : ''}
      <section class="help-article-support" aria-labelledby="help-article-support-title">
        <h2 id="help-article-support-title">订单问题还没解决？</h2>
        <p>打开原订单，按页面提示联系支持或查看售后进度。联系客服时请提供订单号和报错文字。</p>
        <div class="help-article-actions">
          <a class="help-article-primary" href="${base}/orders">查看或找回订单 <span aria-hidden="true">→</span></a>
          ${productHref ? `<a href="${escape(productHref)}">查看商品与教程</a>` : ''}
        </div>
      </section>
      <p class="public-date">内容核对日期 <time datetime="${updated}">${updated}</time></p>
    </article>
    <aside class="help-article-rail" aria-label="帮助导航">
      <nav class="help-topic" aria-label="浏览帮助分类">
        <h2>帮助分类</h2>
        <ul>${publicHelpCategories.map(group => `<li><a href="${base}/help/#help-${group.id}"${group.id === category.id ? ' aria-current="true"' : ''}>${escape(group.title)}<span aria-hidden="true">›</span></a></li>`).join('')}</ul>
      </nav>
      ${related.length ? `<section class="help-topic" aria-labelledby="related-help-title"><h2 id="related-help-title">相关问题</h2><ul>${related.map(item => `<li>${helpArticleLink(item, base)}</li>`).join('')}</ul></section>` : ''}
      ${guide ? `<section class="help-topic" aria-labelledby="blog-guide-title"><h2 id="blog-guide-title">延伸教程</h2><ul><li><a href="${escape(guide.href)}">${escape(guide.title)}<span aria-hidden="true">›</span></a></li></ul></section>` : ''}
    </aside>
  </div>`
}

function helpCenter(query: string, base: string, blogHome?: string) {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
  const terms = normalize(query).split(/[\s,，、。？！?!：:]+/).filter(Boolean)
  let count = 0
  const groups = publicHelpCategories.map(category => {
    const articles = publicArticles.filter(article => article.category === category.id).map(article => {
      const search = [category.title, article.title, article.answer, article.keywords ?? ''].join(' ')
      const text = normalize(search)
      return { article, search, visible: terms.every(term => text.includes(term)) }
    })
    const visibleCount = articles.filter(item => item.visible).length
    count += visibleCount
    return `<section class="help-topic" data-help-group aria-labelledby="help-${category.id}"${visibleCount ? '' : ' hidden'}>
      <h2 id="help-${category.id}">${escape(category.title)}</h2>
      <ul>${articles.map(({ article, search, visible }) => `<li data-help-article${visible ? '' : ' hidden'} data-search="${escape(search)}">${helpArticleLink(article, base)}</li>`).join('')}</ul>
    </section>`
  }).join('')
  const result = count ? `找到 ${count} 个相关问题` : '没找到相关问题。试试「查单」「付款」或「Session」。'
  return `<div class="help-center">
    <div class="help-intro">
      <h1>帮助中心</h1>
      <form class="help-search" action="${base}/help/" method="get" data-help-search role="search">
        <label class="help-visually-hidden" for="help-search-input">搜索帮助</label>
        <input type="search" id="help-search-input" name="q" value="${escape(query)}" maxlength="120" autocomplete="off" placeholder="搜索问题，例如 Session 过期" aria-controls="help-topics">
        <button type="submit">搜索</button>
      </form>
    </div>
    <nav class="help-quick-links" aria-label="常用问题">${base ? '' : `<a href="${pricingPath}">价格表</a>`}<a href="${base}/help/order-recovery">找回订单</a><a href="${base}/help/session-expired">Session 过期</a><a href="${base}/help/completed-still-free">已完成但未显示会员</a></nav>
    <p class="help-results" data-help-results role="status"${terms.length ? '' : ' hidden'}>${terms.length ? result : ''}</p>
    <div class="help-topics" id="help-topics">${groups}</div>
    <p class="help-order-action">已经下单？ <a href="${base}/orders">回到我的订单</a></p>
    ${blogHome ? `<p class="help-order-action">想先弄清怎么选、怎么用？ <a href="${escape(blogHome)}">看教程笔记</a></p>` : ''}
  </div><script src="/help-search.js" defer></script>`
}
function htmlResponse(request: Request, body: string, status = 200, index = true) {
  const pathname = new URL(request.url).pathname
  const formAction = (shopScope(pathname)?.path ?? pathname) === '/help/' ? 'self' : 'none'
  const response = new Response(request.method === 'HEAD' ? null : body, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Robots-Tag': index ? 'index, follow' : 'noindex, nofollow',
    'Content-Security-Policy': `default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action '${formAction}'`,
  } })
  return secureResponse(request, response)
}
function document(title: string, description: string, canonical: string, body: string, brand: string, index: boolean, articleLayout: boolean, base: string, structuredData?: StructuredData, stylesheet?: string) {
  const structured = structuredData ? structuredData.jsonLd + structuredData.ogTags : ''
  const home = base || '/'
  const helpCurrent = canonical && new URL(canonical).pathname.startsWith(base + '/help/') ? ' aria-current="location"' : ''
  return `<!doctype html><html lang="zh-CN" data-public-document><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${index ? 'index, follow' : 'noindex, nofollow'}">${base || !canonical ? '' : `<link rel="canonical" href="${escape(canonical)}">`}${structured}<link rel="icon" href="/brands/shop.svg"><script src="/storefront-appearance.js"></script><link rel="stylesheet" href="/storefront-theme.css"><link rel="stylesheet" href="/help-center-v2.css">${articleLayout ? '<link rel="stylesheet" href="/help-article-v2.css">' : ''}${stylesheet ? `<link rel="stylesheet" href="${stylesheet}">` : ''}</head><body><header class="public-document-header"><div class="public-header-inner"><a class="public-store-brand" href="${home}">${escape(brand || '商店')}</a><nav aria-label="主导航"><a href="${home}">全部商品</a><a href="${base}/orders">我的订单</a><a href="${base}/help/"${helpCurrent}>帮助中心</a></nav></div></header><main class="public-document">${body}</main>${brand ? `<footer class="public-document-footer">${escape(brand)} · 独立服务商</footer>` : ''}</body></html>`
}
function notFound(request: Request, base = '') {
  const title = '页面不存在'
  const description = '商品可能已下架，或链接有误。'
  const body = `<div class="public-not-found"><h1>${title}</h1><p>${description}</p><a href="${base}/orders">查询已有订单</a></div>`
  return htmlResponse(request, document(title, description, '', body, '', false, false, base), 404, false)
}
export async function publicStorefront(request: Request, env: SeoEnv): Promise<Response | null> {
  const origin = seoOrigin(env.STOREFRONT_SEO_ORIGIN), url = new URL(request.url)
  if (!origin || url.origin !== origin || !['GET', 'HEAD'].includes(request.method)) return null
  const scopedHelp = /^\/(?:r|s)\/[^/]+\/help(?:\/|$)/.test(url.pathname)
  if (!scopedHelp && privatePath(url.pathname)) return null
  const scope = scopedHelp ? shopScope(url.pathname) : null
  if (scopedHelp && !scope) return notFound(request)
  const base = scope?.base ?? ''
  const path = scope?.path ?? url.pathname
  const blog = scope ? null : blogLinks(env)
  if (path === '/robots.txt') {
    const body = `User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /orders\nDisallow: /partner\nDisallow: /join\nDisallow: /r/\nDisallow: /s/\nDisallow: /__preview/\n\nSitemap: ${origin}/sitemap.xml\n`
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }))
  }
  if (path === '/llms.txt') {
    let text: string
    try {
      const { catalog } = await publicCatalog(env, origin)
      text = llmsText(origin, catalog, publicProducts(catalog), blog?.home)
    } catch {
      return secureResponse(request, new Response('Temporarily unavailable', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' } }))
    }
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }))
  }
  const ownershipKey = indexNowKey(env.INDEXNOW_KEY)
  if (ownershipKey && !scope && path === '/' + ownershipKey + '.txt') {
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : ownershipKey, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } }))
  }
  if (path !== '/sitemap.xml' && path !== '/index.html' && assetPath(path)) return null
  const isHelp = path === '/help' || path.startsWith('/help/')
  const normalized = path.replace(/\/$/, '') || '/'
  const article = publicArticles.find(a => '/help/' + a.slug === normalized)
  const validRoute = ['/', '/index.html', '/help', '/sitemap.xml', pricingPath].includes(normalized) || article || /^\/product\/[a-z0-9_-]+$/i.test(normalized)
  if (!validRoute) return notFound(request, base)
  if (isHelp) {
    const canonicalPath = base + (article ? '/help/' + article.slug : '/help/')
    if (url.pathname !== canonicalPath) return secureResponse(request, new Response(null, { status: 308, headers: { Location: canonicalPath + url.search, 'Cache-Control': 'no-store' } }))
    const query = article ? '' : (url.searchParams.get('q') ?? '').trim().slice(0, 120)
    const index = !scope && !query
    const related = article?.related
    let brand = '', productHref: string | undefined
    if (scope) {
      const readEnv = { ...env, INTEREST_DB: readOnlyDatabase(env.INTEREST_DB) }
      try {
        const partner = await resolvePartner(readEnv, scope.slug)
        if (!partner) return notFound(request, base)
        brand = partner.name
        if (related) {
          const [catalog, platform] = await Promise.all([partnerCatalog(readEnv, partner), platformProductVisibility(readEnv)])
          const product = catalog.plans.find(plan => '/product/' + plan.product_id === related)
          if (product && !platform.hiddenProductIds.some(id => id === product.product_id)) productHref = base + related
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return notFound(request, base)
        throw error
      }
    } else {
      const cached = cachedCatalog(env, origin)
      brand = cached?.platformBranding?.name ?? ''
      // The main-store help page remains available without loading a catalog.
      if (related) productHref = cached ? publicProducts(cached).find(product => product.path === related)?.path : `${related}?from=help`
    }
    const body = article ? helpArticle(article, base, productHref, blog?.guides.get(article.slug)) : helpCenter(query, base, blog?.home)
    const title = article?.title ?? '帮助中心'
    const structured = article && !scope ? structuredDataForHelpArticle(origin, brand, article) : undefined
    return htmlResponse(request, document(brand ? title + ' · ' + brand : title, article?.answer ?? '商品选择、付款后操作、订单找回及售后说明。', origin + canonicalPath, body, brand, index, Boolean(article), base, structured), 200, index)
  }
  if (normalized === pricingPath && path !== pricingPath) return secureResponse(request, new Response(null, { status: 308, headers: { Location: pricingPath + url.search, 'Cache-Control': 'no-store' } }))
  if (path === pricingPath) {
    let page: ReturnType<typeof pricingPage>
    try {
      const { catalog } = await publicCatalog(env, origin)
      page = pricingPage(origin, catalog, publicProducts(catalog), blog?.home)
    } catch {
      return secureResponse(request, new Response(request.method === 'HEAD' ? null : '价格表暂时无法读取，请稍后再试。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Retry-After': '30' } }))
    }
    return htmlResponse(request, document(page.title, page.description, origin + pricingPath, page.body, page.brand, true, true, '', page.structured, '/pricing-v1.css'))
  }
  const { catalog, fetchedAt, fresh } = await publicCatalog(env, origin)
  const branding = catalog.platformBranding!, products = publicProducts(catalog)
  const brand = branding.name || '商店'
  const product = products.find(p => p.path === normalized)
  if (normalized.startsWith('/product/') && !product) {
    if (url.searchParams.get('from') === 'help' && publicArticles.some(item => item.related === normalized)) {
      return secureResponse(request, new Response(null, {
        status: 302,
        headers: { Location: '/', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      }))
    }
    return notFound(request)
  }
  const canonicalPath = normalized === '/index.html' ? '/' : normalized === '/help' ? '/help/' : normalized
  if (path !== canonicalPath) return secureResponse(request, new Response(null, { status: 308, headers: { Location: canonicalPath + url.search, 'Cache-Control': 'no-store' } }))
  if (path === '/sitemap.xml') {
    const entries = [
      { path: '/' }, { path: pricingPath }, ...products.map(product => ({ path: product.path })),
      { path: '/help/', updated: publicHelpUpdated },
      ...publicArticles.map(article => ({ path: '/help/' + article.slug, updated: article.updated ?? publicHelpUpdated })),
    ]
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.map(({ path, updated }) => {
      const lastmod = updated ? `<lastmod>${escape(updated)}</lastmod>` : ''
      return `<url><loc>${escape(origin + path)}</loc>${lastmod}</url>`
    }).join('') + '</urlset>'
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } }))
  }
  const title = product ? publicProductTitle(product, brand) : branding.pageTitle || brand
  const description = product?.description ?? branding.description
  const structuredData = product ? structuredDataForProduct(origin, brand, product, title, (catalog as { checkoutEnabled?: boolean }).checkoutEnabled !== false) : structuredDataForHome(origin, brand, title, description, blog?.home)
  const bootstrap = fresh ? `<script id="storefront-public-catalog" type="application/json">${serializePublicBootstrap(catalog, origin, fetchedAt)}</script>` : ''
  const asset = await env.ASSETS.fetch(new Request(origin + '/', { method: 'GET' }))
  if (!asset.ok) throw new Error('Storefront asset unavailable')
  let html = await asset.text()
  if (!/<div id="root"><\/div>/.test(html)) throw new Error('Unexpected storefront shell')
  html = html.replace(/<html\b/, `<html data-public-seo="true" data-public-origin="${escape(origin)}"${blog ? ` data-public-blog="${escape(blog.home)}"` : ''}`)
    .replace(/<title>[^]*?<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escape(description)}">`)
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="index, follow">')
    .replace('</head>', () => `<link rel="canonical" href="${escape(origin + canonicalPath)}">${structuredData ? structuredData.jsonLd + structuredData.ogTags : ''}<link rel="stylesheet" href="/storefront-startup.css">${bootstrap}</head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${productStartupShell(brand, product)}</div>`)
  return htmlResponse(request, html)
}

// Orders can restore public metadata when navigating back to the shop.
// A catalog fallback may link to standalone help without enabling SEO metadata.
export async function noindexNavigationShell(request: Request, env: SeoEnv, response: Response, catalogFallback = false) {
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== seoOrigin(env.STOREFRONT_SEO_ORIGIN) || response.status !== 200 || !response.headers.get('Content-Type')?.includes('text/html')) return response
  const scope = shopScope(url.pathname)
  const marker = scope && /^(?:\/|\/orders\/?|\/product\/[a-z0-9_-]+\/?)$/i.test(scope.path) ? 'data-scoped-help'
    : /^\/orders\/?$/.test(url.pathname) ? 'data-public-seo'
    : catalogFallback && (['/', '/index.html'].includes(url.pathname) || /^\/product\/[a-z0-9_-]+\/?$/i.test(url.pathname)) ? 'data-public-help'
    : null
  if (!marker) return response
  const html = (await response.text()).replace(/<html\b/, `<html ${marker}="true" data-public-origin="${escape(url.origin)}"`)
  const headers = new Headers(response.headers)
  for (const key of ['ETag', 'Content-Length', 'Last-Modified', 'Content-Encoding']) headers.delete(key)
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  return new Response(html, { status: response.status, statusText: response.statusText, headers })
}
