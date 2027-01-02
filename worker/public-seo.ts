import { proMapping, proTiers } from '../shared/subscription-catalog.ts'
import { privacyBody } from './privacy.ts'
import { purchaseGuideMarkup } from '../shared/purchase-guides.ts'
import { subscriptionBenefits, subscriptionConditions } from '../shared/subscription-benefits.ts'
import { escapeHtml as escape, jsonLdTags as ld, openGraphTags as og, storefrontHeadMarkup, type StructuredData } from '../shared/public-seo-tags.ts'
import { serializePublicBootstrap } from '../shared/public-bootstrap.ts'
import { commerce } from './commerce.ts'
import { secureResponse } from './security.ts'
import type { Database, Env, Statement } from './platform.ts'
import { ApiError } from './platform.ts'
import { partnerCatalog, resolvePartner } from './partners.ts'
import { platformProductVisibility } from './platform-product-visibility.ts'
import { referralCodePattern } from '../shared/partner-link.ts'
import { creditPacksHeading, subscriptionHeading, productSearchDescription, creditUnitPrice, publicPrice, publicProductForPath, publicProductTitle, publicProducts, type PublicCatalog, type PublicProduct } from '../shared/public-storefront.ts'
import { publicArticles, publicHelpCategories, publicHelpUpdated, purchaseGuidance, subscriptionWarranty, supportedRegionsSource, type HelpParagraph, type HelpScreenshot, type PublicArticle } from '../shared/public-help.ts'
import { musePromoPath } from '../shared/storefront-media.ts'
import { SMS_PURCHASE_URL } from '../shared/storefront-sales.ts'
import { searchPage } from './search-pages.ts'
import { harborHomeCopy, harborShopHref, renderHarborCodex, renderHarborHomeFold, renderHarborHomeSections } from '../shared/harbor-home-fold.ts'
import { partnerHarborSections, renderPartnerMoreProducts } from '../shared/harbor-partner-catalog.ts'
import { publicHomeHeader } from './public-home-header.ts'

export type SeoEnv = Env & {
  STOREFRONT_BLOG_GUIDES?: string
  STOREFRONT_SEO_BRAND_NAME?: string
  SEO_CATALOG_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
  SEO_CATALOG_VERIFY_LIMITER?: SeoEnv['SEO_CATALOG_LIMITER']
}
function structuredDataForHelpArticle(origin: string, brand: string, article: PublicArticle): StructuredData {
  const url = origin + '/help/' + article.slug
  const images = article.sections.flatMap(section => section.paragraphs.filter(isScreenshot).map(shot =>
    origin + '/images/guides/' + shot.image + '.' + (shot.format ?? 'webp')))
  const category = publicHelpCategories.find(group => group.id === article.category)!
  return {
    jsonLd: ld(
      { '@type': 'FAQPage', url, publisher: { '@id': origin + '/#organization' },
        mainEntity: [{ '@type': 'Question', name: article.title, acceptedAnswer: { '@type': 'Answer', text: article.answer } }] },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: '帮助中心', item: origin + '/help/' },
        { '@type': 'ListItem', position: 2, name: category.title, item: origin + '/help/#help-' + category.id },
        { '@type': 'ListItem', position: 3, name: article.title, item: url },
      ] },
      ...(article.example ? [{
        '@type': 'TechArticle', url, headline: article.title, description: article.answer, inLanguage: 'zh-CN',
        dateModified: article.updated, articleSection: category.title, publisher: { '@id': origin + '/#organization' },
        image: images.length ? images : undefined,
      }] : []),
    ),
    ogTags: og('article', url, brand ? article.title + ' · ' + brand : article.title, article.answer, brand),
  }
}
const officialPlans: Record<string, { name: string; usd: number }> = {
  plus: { name: 'Plus', usd: 20 },
  ...Object.fromEntries(proTiers.map(tier => [tier.id, { name: tier.official, usd: tier.usd }])),
}
const officialTier = (id: string) => officialPlans[id] ? `官方 ${officialPlans[id].name}（$${officialPlans[id].usd}/月）` : undefined
export const offerSearchName = (offer: { id: string; name: string }) => {
  const plan = officialPlans[offer.id]
  return plan && plan.name !== offer.name ? `${offer.name}（官方 ${plan.name}）` : offer.name
}

// Keep the public detail pages discoverable, without advertising a local checkout.
function purchaseNote(product: PublicProduct) {
  if (product.path === '/product/gpt-plus') return '联系客服购买，人工发货'
  if (product.path === '/product/codex-sms') return '本站缺货，可前往外站'
}
function smsLink(product: PublicProduct) {
  return product.path === '/product/codex-sms'
    ? `<p><a href="${escape(SMS_PURCHASE_URL)}" target="_blank" rel="noopener noreferrer">前往外站购买接码 ↗</a></p>`
    : ''
}

// Plain-text summary for AI search engines, generated from the live catalog.
function llmsText(origin: string, catalog: PublicCatalog, products: PublicProduct[], blogHome?: string) {
  const brand = catalog.platformBranding?.name || '商店'
  const lines = products.flatMap(product => purchaseNote(product)
    ? [`- ${product.name}：${product.description}`]
    : product.offers.filter(offer => offer.enabled).map(offer => `- ${product.name} ${offerSearchName(offer)}：¥${publicPrice(offer.price_cents)}`))
  return `# ${brand}（${new URL(origin).host}）

> ${[catalog.platformBranding?.description, '本站是独立服务商，与 OpenAI 没有授权、代理或合作关系。'].filter(Boolean).join(' ')}

## 商品与价格（人民币，实时）

${lines.join('\n')}

ChatGPT Pro 档位对应：${proMapping}

## 购买与售后

- 站内订单按人民币标价，最终金额和可用支付方式以结算页为准。
- ${purchaseGuidance.progress}
- ${purchaseGuidance.credentials}
- ${purchaseGuidance.region} [${supportedRegionsSource.title}](${supportedRegionsSource.href})
- 账号当前有未到期订阅时可能无法充值。
- ${purchaseGuidance.warranty}
- 可开增值税普通发票，从原订单联系客服申请。

## 常用页面

- [关于我们](${origin}/about)
- [历史报价](${origin}/price-history)
- [价格表](${origin}${pricingPath})
${products.map(product => `- [${product.name}](${origin}${product.path})`).join('\n')}
${publicArticles.map(article => `- [${article.title}](${origin}/help/${article.slug})`).join('\n')}
${blogHome ? `- [教程笔记](${blogHome})\n` : ''}`
}

// Standalone, server-rendered price list for crawlers that do not run the
// storefront bundle. Prices and availability come from the same read-only
// catalog snapshot. Products sold elsewhere only show their purchase instructions.
const pricingFaq = [
  { q: '哪些商品需要提供 ChatGPT Session？', a: purchaseGuidance.credentials },
  { q: '付款后多久到账？', a: purchaseGuidance.progress },
  { q: '哪些套餐有 30 天订阅质保？', a: purchaseGuidance.warranty },
  { q: '能在本站付款，是否就能在当地使用 ChatGPT？', a: purchaseGuidance.region },
  { q: '可以开发票吗？', a: '可以开增值税普通发票，从原订单联系客服申请。' },
  { q: '本站 Pro 各档对应官方哪一档？', a: proMapping + '各档额度由 OpenAI 决定，以官方说明为准。' },
] as const
export const pricingPath = '/pricing'
// IndexNow ownership file. The key is a production variable, never committed;
// without a valid value the route does not exist. Submissions are sent by
// scripts/seo/push-indexing.mjs, never by the Worker.
export const indexNowKey = (value?: string) => value && /^[A-Za-z0-9-]{8,128}$/.test(value) ? value : null
// Compare like-for-like quantities using enabled offers in this catalog snapshot.
function priceComparison(product: PublicProduct, offers: PublicProduct['offers']) {
  if (product.path === '/product/codex-credits') {
    return `<h3>Codex 点数包怎么比价？</h3>
      <p>先按预计用量选择合适的规格，再看整包总价。每 100 点的成本按整包标价折算，四舍五入到分，不是单独售价。可购买的规格和数量以商品页为准。</p>
      <p><a href="/help/codex-credits">怎样根据最近的用量估算点数</a> · <a href="/help/codex-top-up-or-upgrade">补点还是升级订阅</a></p>`
  }
  if (product.path !== '/product/chatgpt') return ''
  const plus = offers.find(offer => offer.id === 'plus')
  if (!plus) return ''
  const differences = offers.filter(offer => officialTier(offer.id) && offer !== plus).map(offer => {
    const delta = offer.price_cents - plus.price_cents
    return `<li>${escape(offer.name)}${delta === 0 ? '与 Plus 同价' : `比 Plus ${delta > 0 ? '多' : '少'} ¥${publicPrice(Math.abs(delta))}`}</li>`
  })
  if (!differences.length) return ''
  return `<h3>ChatGPT Pro 各档和 Plus 相差多少钱？</h3>
    <ul>${differences.join('')}</ul><p>差价按上表人民币标价计算，不能用作现有订阅的升级补款报价。</p>
    <p><a href="/help/plus-vs-pro">按使用场景选套餐</a> · <a href="/help/renewal-before-expiry">续费前核对到期时间</a></p>`
}

export function pricingPage(origin: string, catalog: PublicCatalog, products: PublicProduct[], blogHome?: string) {
  const brand = catalog.platformBranding?.name || '商店'
  const purchasable = (catalog as { checkoutEnabled?: boolean }).checkoutEnabled !== false
  const listed = products.map(product => ({ product, note: purchaseNote(product), offers: product.offers.filter(offer => offer.enabled) })).filter(item => item.offers.length || item.note)
  const productLinks = listed.map(({ product }) => `<a href="#pricing-${escape(product.id)}">${escape(product.name)}</a>`).join('')
  const tables = listed.map(({ product, offers, note }) => {
    if (note) return `<section class="pricing-product" aria-labelledby="pricing-${escape(product.id)}">
      <h2 id="pricing-${escape(product.id)}">${escape(product.name)}<a href="${escape(product.path)}">查看购买说明 ›</a></h2>
      <p>${escape(product.description)}</p>${smsLink(product)}
    </section>`
    const tier = offers.some(offer => officialTier(offer.id))
    const credits = product.path === '/product/codex-credits'
    const linkPlan = product.path === '/product/chatgpt' || credits
    const tierHeader = tier ? '<th scope="col">对应档位</th>' : ''
    const unitHeader = credits ? '<th scope="col">每 100 点</th>' : ''
    const rows = offers.map(offer => {
      const name = linkPlan ? `<a href="${escape(product.path)}#plan-${escape(offer.id)}">${escape(offer.name)} ↗</a>` : escape(offer.name)
      const unitPrice = credits ? creditUnitPrice(offer)?.unit ?? '—' : ''
      const tierCell = tier ? `<td>${escape(officialTier(offer.id) ?? '—')}</td>` : ''
      const unitCell = credits ? `<td class="pricing-price">${unitPrice}</td>` : ''
      return `<tr><td>${name}</td>${tierCell}<td class="pricing-price">¥${publicPrice(offer.price_cents)}</td>${unitCell}</tr>`
    }).join('')
    return `<section class="pricing-product" aria-labelledby="pricing-${escape(product.id)}">
      <h2 id="pricing-${escape(product.id)}">${escape(product.name)}<a href="${escape(product.path)}">查看详情与购买 ›</a></h2>
      <p>${escape(product.description)}</p>
      <div class="pricing-table-wrap"><table class="pricing-table"><thead><tr><th scope="col">规格</th>${tierHeader}<th scope="col">价格（人民币）</th>${unitHeader}</tr></thead><tbody>${rows}</tbody></table></div>
      ${purchasable ? priceComparison(product, offers) : ''}
    </section>`
  }).join('')
  const body = `<div class="help-article pricing-page">
    <nav class="help-article-breadcrumb" aria-label="当前位置"><a href="/">${escape(brand)}</a><span aria-hidden="true">›</span><span aria-current="page">价格表</span></nav>
    <h1 id="pricing-title">ChatGPT 订阅与 Codex 点数价格表</h1>
    <p class="pricing-lead">人民币标价来自本站商品目录。美元月费是 OpenAI 公布的订阅标价，方便核对档位。站内订单的最终金额和可用支付方式以结算页为准。</p>
    ${purchasable ? '' : '<p class="pricing-notice" role="status">商店当前暂停下单，价格仅供参考。</p>'}
    ${listed.length > 1 ? `<nav class="pricing-index" aria-label="按商品查看价格">${productLinks}</nav>` : ''}
    ${tables || '<p class="pricing-notice">当前没有在售商品。</p>'}
    <section aria-labelledby="pricing-facts-title"><h2 id="pricing-facts-title">购买说明</h2><ul class="pricing-facts">
      <li>购买自有账号充值前，请核对账号当前套餐和到期时间，并确认所选规格的购买须知。</li>
      <li>购买 ChatGPT 订阅前，请确认使用地点在 <a href="${supportedRegionsSource.href}">OpenAI 支持的国家和地区</a>内。</li>
      <li>付款后从原订单查看进度。遇到订阅中断，可以查看<a href="/help/after-sales">售后申请和质保范围</a>。</li>
    </ul></section>
    <section class="pricing-faq" aria-labelledby="pricing-faq-title"><h2 id="pricing-faq-title">常见问题</h2>${pricingFaq.map(item => `<h3>${escape(item.q)}</h3><p>${escape(item.a)}</p>`).join('')}</section>
    <div class="pricing-actions"><a class="pricing-primary" href="/">去商店选购</a><a href="/price-history">历史报价</a><a href="/about">关于我们</a><a href="/help/plus-vs-pro">Plus 和 Pro 怎么选</a><a href="/help/">帮助中心</a>${blogHome ? `<a href="${escape(blogHome)}">教程笔记</a>` : ''}</div>
    <p class="public-date">标价以打开本页时的商品目录为准 · 本站是独立服务商，与 OpenAI 没有授权、代理或合作关系。</p>
  </div>`
  const url = origin + pricingPath
  const items: object[] = [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: brand, item: origin + '/' }, { '@type': 'ListItem', position: 2, name: '价格表', item: url }] },
    { '@type': 'FAQPage', mainEntity: pricingFaq.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) },
  ]
  if (listed.length) items.push({
    '@type': 'ItemList',
    itemListElement: listed.map(({ product }, index) => ({
      '@type': 'ListItem', position: index + 1, name: product.name, url: origin + product.path,
    })),
  })
  const title = 'ChatGPT Plus / Pro 代充价格表 · Codex 点数价格 · ' + brand
  const quotes = listed.flatMap(({ product, offers, note }) => note ? [] : offers.slice(0, 2).map(offer => `${product.name} ${offer.name} ¥${publicPrice(offer.price_cents)}`)).slice(0, 4)
  const creditHint = listed.some(item => item.product.id === 'codex-credits') ? '比较 Codex 点数包总价和每 100 点的成本。' : ''
  const description = (quotes.length ? '本站报价：' + quotes.join('，') + '。' : '') + creditHint + '查看各规格人民币价格、充值进度查询方式、账号凭据要求、适用地区和订阅质保范围。'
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
type CatalogSnapshot = { catalog: PublicCatalog; fetchedAt: number; revision: number }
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
async function catalogRevision(db: Database) {
  // Use the primary D1 binding, without a replica session.
  const row = await db.prepare('SELECT revision FROM public_catalog_revision WHERE id=1').first<{ revision: number }>()
  if (!row || !Number.isSafeInteger(row.revision)) throw new Error('Public catalog revision unavailable')
  return row.revision
}
type VerificationLane = 'general' | 'product' | 'sitemap'
type VerificationQueue = { pending?: Promise<number>; reading?: Promise<number> }
const verificationQueues = new WeakMap<CatalogSnapshot, Partial<Record<VerificationLane, VerificationQueue>>>()

function verifySnapshot(env: SeoEnv, origin: string, snapshot: CatalogSnapshot, lane: VerificationLane) {
  let lanes = verificationQueues.get(snapshot)
  if (!lanes) { lanes = {}; verificationQueues.set(snapshot, lanes) }
  const queue: VerificationQueue = lanes[lane] ??= {}
  if (queue.pending) return queue.pending

  // Group callers waiting for admission. Once SELECT starts, later callers must
  // get a new result: an edit in another isolate may already have committed.
  const prior = queue.reading
  const queued = (async () => {
    if (prior) await prior
    if (!env.SEO_CATALOG_VERIFY_LIMITER) throw new Error('Public catalog verification unavailable')
    const key = 'public-catalog:' + origin
    const { success } = await env.SEO_CATALOG_VERIFY_LIMITER.limit({ key })
    if (!success) {
      // Two fixed, small reserves for primary-key checks only. Neither spends
      // the full-refresh key or buyer quota. Paths and query strings never form keys.
      if (lane === 'general' || !env.SEO_CATALOG_LIMITER ||
        !(await env.SEO_CATALOG_LIMITER.limit({ key: key + ':verify:' + lane })).success) {
        throw new Error('Public catalog verification budget exhausted')
      }
    }
    queue.pending = undefined
    const reading = catalogRevision(env.INTEREST_DB)
    queue.reading = reading
    try { return await reading } finally { queue.reading = undefined }
  })()
  queue.pending = queued
  void queued.catch(() => { if (queue.pending === queued) queue.pending = undefined })
  return queued
}

async function catalogForRequest(env: SeoEnv, origin: string, path: string): Promise<CatalogSnapshot & { fresh: boolean }> {
  const state = catalogState(env, origin)
  const snapshot = state.snapshot
  if (snapshot && Date.now() - snapshot.fetchedAt < catalogTtlMs) {
    const lane = path === '/sitemap.xml' ? 'sitemap'
      : path.startsWith('/product/') && publicProductForPath(publicProducts(snapshot.catalog), path) ? 'product' : 'general'
    const revision = await verifySnapshot(env, origin, snapshot, lane)
    if (state.snapshot === snapshot) {
      if (snapshot.revision === revision && Date.now() - snapshot.fetchedAt < catalogTtlMs) return { ...snapshot, fresh: false }
      state.snapshot = undefined
    }
  }
  if (!state.inFlight) {
    if (Date.now() < state.retryAt || !env.SEO_CATALOG_LIMITER) throw new Error('Public catalog budget unavailable')
    const generation = state.generation
    const operation = (async () => {
      if (!(await env.SEO_CATALOG_LIMITER!.limit({ key: 'public-catalog:' + origin })).success) throw new Error('Public catalog budget exhausted')
      const db = readOnlyDatabase(env.INTEREST_DB)
      const revision = await catalogRevision(db)
      const response = await commerce(new Request(origin + '/api/catalog'), { ...env, INTEREST_DB: db })
      if (!response.ok) throw new Error('Public catalog unavailable')
      const catalog = await response.json() as PublicCatalog
      if (!Array.isArray(catalog.plans) || !catalog.platformBranding) throw new Error('Public catalog incomplete')
      if (await catalogRevision(db) !== revision || generation !== state.generation) throw new Error('Public catalog changed during refresh')
      const snapshot = { catalog, fetchedAt: Date.now(), revision }
      state.snapshot = snapshot
      return snapshot
    })()
    state.inFlight = operation
    // Keep the in-flight read until D1 actually settles, even after a response deadline.
    void operation.then(() => { state.inFlight = undefined }, () => { state.inFlight = undefined; state.retryAt = Date.now() + retryDelayMs })
  }
  return { ...await state.inFlight, fresh: true }
}
async function publicCatalog(env: SeoEnv, origin: string, path = '') {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    catalogForRequest(env, origin, path),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Public catalog deadline')), 1500) }),
  ]).finally(() => clearTimeout(timer))
}
// A crawler with its own group ignores "User-agent: *", so every named search
// group repeats the private-path rules. Search and user-initiated fetchers are
// allowed (they decide inclusion in ChatGPT / Claude / Perplexity / Copilot /
// Google answers); model-training-only crawlers are opted out.
// Google-Extended is deliberately NOT listed: besides Gemini training it also
// controls grounding in Gemini Apps / Vertex AI, so blocking it would remove the
// store from Gemini answers. It falls under "*".
const robotsPrivateRules = ['/api/', '/admin', '/orders', '/partner', '/join', '/r/', '/s/', '/__preview/'].map(path => 'Disallow: ' + path).join('\n')
export const robotsSearchAgents = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Perplexity-User', 'Claude-SearchBot', 'Claude-User', 'Applebot', 'DuckDuckBot', 'Baiduspider'] as const
export const robotsTrainingAgents = ['GPTBot', 'ClaudeBot', 'Applebot-Extended', 'CCBot'] as const
export function robotsText(origin: string) {
  const group = (agents: readonly string[], rules: string) => agents.map(agent => 'User-agent: ' + agent).join('\n') + '\n' + rules
  return [
    '# Search and AI answer crawlers: public pages only.',
    group(robotsSearchAgents, 'Allow: /\n' + robotsPrivateRules),
    '# Model-training crawlers: opted out. Search and AI answer crawlers are allowed above.',
    group(robotsTrainingAgents, 'Disallow: /'),
    group(['*'], 'Allow: /\n' + robotsPrivateRules),
    `Sitemap: ${origin}/sitemap.xml`,
  ].join('\n\n') + '\n'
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
const startupRecovery = '<p class="storefront-startup-recovery"><a href="' + pricingPath + '">价格表</a> · <a href="/help/">购买指南</a> · <a href="/about">关于我们</a> · <a href="/privacy">隐私政策</a> · <a href="/help/after-sales">售后与退款说明</a>。页面加载遇到问题时，可以<a href="">重新加载</a>。</p><noscript><p>当前浏览器未启用 JavaScript，启用后可查看完整商店。</p></noscript>'
const startupShell = (brand: string) => `<main class="storefront-startup" data-storefront-startup aria-labelledby="storefront-startup-title"><p class="storefront-startup-brand">${escape(brand)}</p><p id="storefront-startup-title" class="storefront-startup-title" role="status">正在加载页面…</p><div class="storefront-startup-skeleton" aria-hidden="true"><span></span><div><i></i><i></i><i></i><i></i></div></div>${startupRecovery}</main>`
const harborAssets = '<link rel="preload" as="image" href="/harbor/watercolor-mobile.webp" media="(max-width: 760px)" fetchpriority="high"><link rel="preload" as="image" href="/harbor/watercolor.webp" media="(min-width: 761px)" fetchpriority="high"><link rel="stylesheet" href="/storefront-home-first-paint.css"><script src="/storefront-home-appearance.js"></script>'
const withHarborAssets = (html: string) => html.replace(/<script type="module"(?=[^]*<\/head>)|<\/head>/, match => harborAssets + match)

function homeStartupShell(branding: NonNullable<PublicCatalog['platformBranding']>, products: PublicProduct[], checkoutEnabled: boolean, blogHome?: string) {
  const subscription = products.find(product => product.path === '/product/chatgpt')
  const hasSubscription = Boolean(subscription)
  const hasCredits = products.some(product => product.path === '/product/codex-credits')
  const hasCodex = hasCredits || products.some(product => product.path === '/product/codex-sms')
  const subjects = [hasSubscription && 'ChatGPT 订阅', hasCredits && 'Codex 点数'].filter(Boolean).join('与 ')
  const summary = [
    hasSubscription && 'ChatGPT 订阅按所选套餐开通到你自己的账号。',
    hasCredits && 'Codex 点数包用于一次性补充账号的 Codex 用量。',
    (hasSubscription || hasCredits) && '上述自有账号充值需要目标 ChatGPT 账号的完整 Session。',
  ].filter(Boolean).join('') || '选择商品可查看对应规格的交付内容、价格和售后条件。'
  const links = products.map(product => {
    const available = checkoutEnabled && product.offers.some(offer => offer.enabled)
    const status = purchaseNote(product) ?? (available ? '' : '暂不可购买')
    return `<li><a href="${escape(product.path)}">${escape(product.name)}</a>${status ? '（' + status + '）' : ''}</li>`
  }).join('')
  return `<div class="store-layout store-polished shop-home harbor-home" data-harbor="true" data-storefront-startup data-storefront-home>
    ${publicHomeHeader(branding, { hasPlans: hasSubscription, hasCodex, blog: blogHome })}
    <main id="main-content" tabindex="-1" class="surface home-polished">
      <div id="home"><div class="tiles">
        ${renderHarborHomeFold({ ...harborHomeCopy(products, branding), offers: subscription?.offers ?? [], checkoutEnabled })}
        ${renderHarborCodex(products)}
        <section id="more-products" aria-labelledby="t-services" tabindex="-1">
          <h2 class="harbor-heading" id="t-services">更多服务</h2>
          ${links ? `<nav aria-label="商品目录"><ul class="storefront-startup-offers">${links}</ul></nav>` : '<p>目前没有已上架的商品。</p>'}
        </section>
        <section id="home-directory" aria-labelledby="home-directory-title">
          <h2 class="harbor-heading" id="home-directory-title">${subjects ? subjects + '服务' : '数字商品与服务'}</h2>
          <p class="storefront-startup-summary">${summary}</p>
          ${startupRecovery}
          ${homeStartupFacts(hasSubscription, hasSubscription || hasCredits)}
        </section>
      </div></div>
    </main>
  </div>`
}

// Server-rendered purchase facts for crawlers that do not run the storefront
// bundle. Only commitments the store already states elsewhere are repeated.
function homeStartupFacts(subscription: boolean, topUp: boolean) {
  const facts = [
    '人民币标价，支付宝付款，最终金额以结算页为准。',
    topUp && '自有账号充值：付款后在原订单提交该账号的完整 Session，不需要账号密码或短信验证码。可在「我的订单」查看进度。',
    subscription && subscriptionWarranty,
    '可开增值税普通发票，从原订单联系客服申请。',
    '本站是独立第三方服务商，与 OpenAI 没有授权、代理或合作关系。',
  ].filter((fact): fact is string => Boolean(fact))
  return `<section class="storefront-startup-facts" aria-labelledby="storefront-startup-facts-title">
      <h2 id="storefront-startup-facts-title">购买须知</h2>
      <ul>${facts.map(fact => `<li>${escape(fact)}</li>`).join('')}</ul>
    </section>`
}

const productStartupCopy: Record<string, { title?: string; summary?: string; guide: string; guideTitle: string }> = {
  '/product/chatgpt': {
    title: subscriptionHeading,
    guide: '/help/plus-vs-pro',
    guideTitle: 'Plus 和 Pro 怎么选',
  },
  '/product/codex-credits': {
    title: creditPacksHeading,
    guide: '/help/codex-credits',
    guideTitle: 'Codex 点数怎么选',
  },
  '/product/codex-sms': {
    title: 'Codex 接码',
    guide: '/help/codex-credits',
    guideTitle: '接码和点数有什么区别',
  },
  '/product/gpt-plus': {
    guide: '/help/recharge-or-account',
    guideTitle: '充值和成品账号有什么区别',
  },
  '/product/muse': {
    summary: 'Muse 成品账号资料按所选规格交付，无需提供你已有账号的 Session。购买前先核对规格额度、交付说明和售后范围，付款后回到原订单查看进度。',
    guide: '/help/after-payment',
    guideTitle: '付款后如何查看交付',
  },
}

function productStartupShell(brand: string, product: PublicProduct, checkoutEnabled: boolean, blog?: string) {
  const copy = productStartupCopy[product.path]
  if (!copy) return startupShell(brand)
  const offers = checkoutEnabled ? product.offers.filter(offer => offer.enabled) : []
  const options = purchaseNote(product) ? smsLink(product)
    : offers.length ? `<ul class="storefront-startup-offers" aria-label="可选规格">${offers.map(offer => `<li>${escape(offerSearchName(offer))} · ¥${publicPrice(offer.price_cents)}</li>`).join('')}</ul>` : '<p>此商品当前暂不可购买。</p>'
  return `<main class="storefront-startup storefront-product-startup" data-storefront-startup aria-labelledby="storefront-startup-title">
    <p class="storefront-startup-brand">${escape(brand)}</p>
    <h1 class="storefront-startup-title" id="storefront-startup-title">${escape(copy.title ?? product.name)}</h1>
    <p class="storefront-startup-summary">${escape(copy.summary ?? product.description)}</p>
    ${options}
    ${product.path === '/product/chatgpt' && offers.length ? offers.map(offer => {
      const benefits = subscriptionBenefits(offer.id)
      return benefits ? '<details><summary>' + escape(offerSearchName(offer)) + ' 套餐权益</summary>' + benefits + '</details>' : ''
    }).join('') + subscriptionConditions() : ''}
    ${purchaseGuideMarkup(product.path, offers, blog)}
    <p class="storefront-startup-guide"><a href="${copy.guide}">${copy.guideTitle}</a></p>
    <p class="storefront-startup-status" role="status">正在加载商品详情…</p>
    ${startupRecovery}
  </main>`
}
const helpArticleLink = ({ slug, title }: PublicArticle, base: string) => `<a href="${base}/help/${slug}">${escape(title)}<span aria-hidden="true">›</span></a>`
function isScreenshot(item: HelpParagraph | HelpScreenshot): item is HelpScreenshot {
  return typeof item === 'object' && 'image' in item
}
function paragraphText(paragraph: HelpParagraph) {
  const spans = typeof paragraph === 'string' ? [paragraph] : paragraph
  return spans.map(span => typeof span === 'string' ? escape(span) : `<code>${escape(span.code)}</code>`).join('')
}
function helpParagraph(paragraph: HelpParagraph | HelpScreenshot) {
  if (isScreenshot(paragraph)) {
    const path = '/images/guides/' + escape(paragraph.image) + '.' + (paragraph.format ?? 'webp')
    return `<figure class="guide-shot">
      <a href="${path}" aria-label="放大查看${escape(paragraph.alt)}">
        <img src="${path}" alt="${escape(paragraph.alt)}" width="${paragraph.width}" height="${paragraph.height}" loading="lazy" decoding="async">
        <span aria-hidden="true">＋ 放大</span>
      </a>
      <figcaption>${escape(paragraph.caption)}</figcaption>
    </figure>`
  }
  return `<p>${paragraphText(paragraph)}</p>`
}
function helpChecklist(section: PublicArticle['sections'][number]) {
  const list = section.checklist
  if (!list) return ''
  return `<table class="help-checklist" aria-label="${escape(section.title)}">
    <thead><tr>${list.columns.map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
    <tbody>${list.rows.map(([label, action]) => `<tr><th scope="row">${escape(label)}</th><td>${escape(action)}</td></tr>`).join('')}</tbody>
  </table>`
}
const priceGuideLinks: Record<string, string> = {
  'plus-rmb-price': '核对本站 Plus 人民币标价',
  'plus-vs-pro': '比较 Plus 和各档 Pro 的差价',
  'codex-credits': '查看各规格总价和每 100 点的价格',
  'codex-top-up-or-upgrade': '对照点数包价格和订阅差价',
}
function codexIndex(base: string) {
  const groups = publicHelpCategories.filter(group => group.id.startsWith('codex-'))
  return `<section class="guide-index"><h2>Codex 图文教程目录</h2>${groups.map(group => {
    const articles = publicArticles.filter(item => item.category === group.id && item.slug !== 'codex-start')
    return `<details><summary>${escape(group.title)} · ${articles.length} 篇</summary><ul>${articles.map(item =>
      `<li><a href="${base}/help/${item.slug}">${escape(item.title)}</a></li>`).join('')}</ul></details>`
  }).join('')}</section>`
}
const buyingLinks = new Map([
  ['recharge-or-account', ['/product/gpt-plus', '查看 ChatGPT Plus 成品号的交付说明']],
  ['codex-subscription', ['/product/codex-credits', '比较 Codex 点数包']],
  ['codex-reset', ['/product/codex-credits', '查看 Codex 补点规格']],
  ['codex-top-up-or-upgrade', ['/product/chatgpt', '比较 ChatGPT 订阅套餐']],
  ['duplicate-subscription', ['/product/chatgpt', '核对 ChatGPT 续费条件']],
])

type GuideOffer = { id: string; product_id: string; enabled: number; delisted?: number }

function purchaseChoices(slug: string, base: string, available?: readonly GuideOffer[], hidden: readonly string[] = []) {
  if (slug !== 'plus-to-pro' && slug !== 'codex-top-up-or-upgrade') return ''
  function links(product: string, options: readonly { id: string; label: string }[]) {
    if (hidden.includes(product)) return ''
    // Built-in tiers have stable detail links. Catalog-only packs need a confirmed listing.
    return options.filter(({ id }) => available
      ? available.some(p => p.product_id === product && p.id === id && p.enabled && !p.delisted)
      : id !== 'codex-credits-1000')
      .map(({ id, label }) => `<a href="${base}/product/${product}?from=help#plan-${id}">${escape(label)}</a>`).join(' · ')
  }
  const upgrade = slug === 'plus-to-pro'
  const tiers = upgrade ? proTiers : proTiers.slice(0, 1)
  const pro = links('chatgpt', tiers.map(t => ({ id: t.id, label: t.name + '（' + t.official + '）' })))
  const packs = upgrade ? '' : links('codex-credits', [250, 500, 1000].map(n => ({ id: 'codex-credits-' + n, label: n + ' 点' })))
  if (!packs && !pro) return ''
  return `<section><h2>${upgrade ? '确认升级条件后，查看对应 Pro 档位' : '按这次的用量缺口选择'}</h2>
    ${packs ? `<p>临时赶工时，先扣除现有余额，再选能覆盖缺口的点数包。查看当前报价：${packs}。</p>` : ''}
    ${pro ? `<p>${upgrade ? '核对生效日期和本期应付后，按目标档位查看本站整月报价与适用条件' : '如果每月都要补点，先比较升级后的月费和可能仍需购买的点数。查看入门 Pro 档'}：${pro}。</p>` : ''}
  </section>`
}

function helpArticle(article: PublicArticle, base: string, productHref?: string, guide?: BlogGuide, buyingLink?: string[], choices = '') {
  const priceLink = !base && priceGuideLinks[article.slug]
  const category = publicHelpCategories.find(group => group.id === article.category)!
  const updated = article.updated ?? publicHelpUpdated
  const categoryArticles = publicArticles.filter(item => item.category === article.category)
  const position = categoryArticles.indexOf(article)
  const related = categoryArticles.filter(item => item !== article)
  const previous = categoryArticles[position - 1]
  const next = categoryArticles[position + 1]
  const nextHelp = article.nextHelp && publicArticles.find(item => item.slug === article.nextHelp)
  const { steps, example } = article
  const characterCount = article.answer.length + (example?.code.length ?? 0) + (steps?.items.join('').length ?? 0) + article.sections.reduce((total, section) =>
    total + section.paragraphs.reduce((sum, p) => sum + (isScreenshot(p) ? p.caption.length : paragraphText(p).length), 0)
    + (section.checklist?.rows.flat().join('').length ?? 0), 0)
  const readingMinutes = Math.ceil(characterCount / 350)
  const sections = article.sections.map(section =>
    `<section><h2>${escape(section.title)}</h2>${section.paragraphs.map(helpParagraph).join('')}${helpChecklist(section)}</section>`,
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
      ${steps ? `<aside class="guide-steps" ${example ? 'data-flow="true" ' : ''}aria-label="${escape(steps.title)}"><strong>${escape(steps.title)}</strong><ol>${steps.items.map(item => `<li>${escape(item)}</li>`).join('')}</ol></aside>` : ''}
      ${example ? `<figure class="guide-example">
        <figcaption><strong>${escape(example.title)}</strong><span role="status"></span><button type="button" hidden>复制示例</button></figcaption>
        <pre><code>${escape(example.code)}</code></pre>
      </figure>` : ''}
      <div class="help-article-body">${sections}${choices}
        ${article.slug === 'codex-start' ? codexIndex(base) : example ? `<p><a href="${base}/help/codex-start">查看 Codex 图文教程目录</a></p>` : ''}
        ${nextHelp ? `<p><a href="${base}/help/${nextHelp.slug}">${escape(nextHelp.title)}</a></p>` : ''}
        ${buyingLink ? `<p><a href="${buyingLink[0]}?from=help">${buyingLink[1]}</a></p>` : ''}
        ${priceLink ? `<p><a href="/pricing">${escape(priceLink)}</a></p>` : ''}
        ${article.sources?.length ? `<section aria-labelledby="help-article-sources"><h2 id="help-article-sources">官方参考</h2><ul>${article.sources.map(source => `<li><a href="${escape(source.href)}">${escape(source.title)}</a></li>`).join('')}</ul></section>` : ''}
      </div>
      ${previous || next ? `<nav class="help-article-pagination" aria-label="同分类文章翻页">
        ${previous ? `<a rel="prev" href="${base}/help/${previous.slug}"><small>‹ 上一篇</small>${escape(previous.title)}</a>` : ''}
        ${next ? `<a rel="next" href="${base}/help/${next.slug}"><small>下一篇 ›</small>${escape(next.title)}</a>` : ''}
      </nav>` : ''}
      <section class="help-article-support" aria-labelledby="help-article-support-title">
        <h2 id="help-article-support-title">本站订单问题还没解决？</h2>
        <p>打开原订单，按页面提示联系支持或查看售后进度。联系客服时请提供订单号和报错文字。</p>
        <div class="help-article-actions">
          <a class="help-article-primary" href="${base}/orders">查看或找回订单 <span aria-hidden="true">→</span></a>
          ${productHref ? `<a href="${escape(productHref)}">查看商品与教程</a>` : ''}
        </div>
      </section>
      <p class="public-date">内容核对日期 <time datetime="${updated}">${updated}</time>${base ? '' : ' · <a href="/about#editorial">本站编辑与纠错说明</a> · <a href="/privacy">隐私政策</a>'}</p>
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

const mainHelpHeading = 'ChatGPT 代充帮助中心'
export const mainHelpTitle = mainHelpHeading + '：付款、Session、到账与售后'
export const mainHelpDescription = 'ChatGPT Plus 和 Pro 代充怎么选？Codex 点数买多少合适？查看付款、Session、到账、开票和售后说明，以及两步验证、登录排查、取消续费和退款的图文教程。另有 Codex 安装、配置与排错指南。'
function helpCenter(query: string, base: string, blogHome?: string) {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
  const terms = normalize(query).split(/[\s,，、。？！?!：:]+/).filter(Boolean)
  let count = 0
  const groups = publicHelpCategories.map(category => {
    const articles = publicArticles.filter(article => article.category === category.id).map(article => {
      const search = [category.title, article.title, article.answer, article.keywords ?? ''].join(' ')
      const text = normalize(search).replace(/\s+/g, '')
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
      <h1>${base ? '帮助中心' : mainHelpHeading}</h1>
      <form class="help-search" action="${base}/help/" method="get" data-help-search role="search">
        <label class="help-visually-hidden" for="help-search-input">搜索帮助</label>
        <input type="search" id="help-search-input" name="q" value="${escape(query)}" maxlength="120" autocomplete="off" placeholder="搜索问题，例如 Session 过期" aria-controls="help-topics">
        <button type="submit">搜索</button>
      </form>
    </div>
    <nav class="help-quick-links" aria-label="常用问题">${base ? '' : `<a href="${pricingPath}">价格表</a>`}<a href="${base}/help/order-recovery">找回订单</a><a href="${base}/help/session-expired">Session 过期</a><a href="${base}/help/completed-still-free">已完成但未显示会员</a><a href="${base}/help/chatgpt-2fa">两步验证</a><a href="${base}/help/chatgpt-cancel-subscription">取消续费</a><a href="${base}/help/codex-start">Codex 教程</a></nav>
    <p class="help-results" data-help-results role="status"${terms.length ? '' : ' hidden'}>${terms.length ? result : ''}</p>
    <div class="help-topics" id="help-topics">${groups}</div>
    <p class="help-order-action">已经下单？ <a href="${base}/orders">回到我的订单</a></p>
    ${base ? '' : '<p class="help-order-action">说明有误？ <a href="/about#corrections">反馈内容问题</a></p>'}
    ${blogHome ? `<p class="help-order-action">想先弄清怎么选、怎么用？ <a href="${escape(blogHome)}">看教程笔记</a></p>` : ''}
  </div><script src="/help-search.js" defer></script>`
}
function htmlResponse(request: Request, body: string, status = 200, index: boolean | null = true) {
  const pathname = new URL(request.url).pathname
  const formAction = (shopScope(pathname)?.path ?? pathname) === '/help/' ? 'self' : 'none'
  const response = new Response(request.method === 'HEAD' ? null : body, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    ...(index === null ? {} : { 'X-Robots-Tag': index ? 'index, follow' : 'noindex, nofollow' }),
    ...(status === 503 ? { 'Retry-After': '30' } : {}),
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
  if (!scope && path === '/privacy') {
    const brand = env.STOREFRONT_SEO_BRAND_NAME?.trim() || '商店'
    return htmlResponse(request, document('隐私政策 · ' + brand, '订单资料、登录凭据的使用、保存与删除。', '', privacyBody, brand, false, true, ''), 200, false)
  }
  if (path === '/robots.txt') {
    const body = robotsText(origin)
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }))
  }
  if (path === '/llms.txt') {
    let text: string
    try {
      const { catalog } = await publicCatalog(env, origin)
      text = llmsText(origin, catalog, publicProducts(catalog), blog?.home)
    } catch {
      return temporaryCatalogResponse(request)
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
  const validRoute = ['/', '/index.html', '/help', '/sitemap.xml', pricingPath, '/about', '/price-history'].includes(normalized) || article || /^\/product\/[a-z0-9_-]+$/i.test(normalized)
  if (!validRoute) return notFound(request, base)
  if (isHelp) {
    const canonicalPath = base + (article ? '/help/' + article.slug : '/help/')
    if (url.pathname !== canonicalPath) return secureResponse(request, new Response(null, { status: 308, headers: { Location: canonicalPath + url.search, 'Cache-Control': 'no-store' } }))
    const query = article ? '' : (url.searchParams.get('q') ?? '').trim().slice(0, 120)
    const index = !scope && !query
    const related = article?.related
    let choices = '', brand = '', productHref: string | undefined, buyingLink: string[] | undefined
    if (scope) {
      const readEnv = { ...env, INTEREST_DB: readOnlyDatabase(env.INTEREST_DB) }
      try {
        const partner = await resolvePartner(readEnv, scope.slug)
        if (!partner) return notFound(request, base)
        if (related) {
          const [catalog, platform] = await Promise.all([partnerCatalog(readEnv, partner), platformProductVisibility(readEnv)])
          brand = catalog.partner.name
          if (article?.slug === 'plus-to-pro' || article?.slug === 'codex-top-up-or-upgrade') {
            const offers = await scopedHomeCatalog(env, origin, partner.slug)
            if (offers?.checkoutEnabled) choices = purchaseChoices(article.slug, base, offers.plans, offers.hiddenProductIds)
          }
          const product = catalog.plans.find(plan => '/product/' + plan.product_id === related)
          if (product && !platform.hiddenProductIds.some(id => id === product.product_id)) productHref = base + related
        } else {
          const settings = await readEnv.INTEREST_DB.prepare('SELECT name FROM partner_branding WHERE partner_id=?')
            .bind(partner.id).first<{ name: string }>()
          brand = settings?.name || partner.name
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return notFound(request, base)
        throw error
      }
    } else {
      const cached = cachedCatalog(env, origin)
      brand = cached?.platformBranding?.name ?? ''
      // Direct article visits must not read the database or consume a catalog request.
      if (article && !brand) brand = env.STOREFRONT_SEO_BRAND_NAME?.trim() ?? ''
      if (!article && !brand) {
        try {
          const branding = await readOnlyDatabase(env.INTEREST_DB)
            .prepare('SELECT name FROM platform_branding WHERE id=1')
            .first<{ name: string }>()
          brand = branding?.name ?? ''
        } catch {
          // Help stays readable when branding storage is unavailable.
        }
      }
      // The main-store help page remains available without loading a catalog.
      // A warm snapshot can predate a delisting in another isolate. Let the
      // destination recheck visibility, including for links already in a browser.
      const visible = (path: string) => !cached || publicProducts(cached).some(product => product.path === path)
      if (article && cached?.checkoutEnabled !== false) choices = purchaseChoices(article.slug, base, cached?.plans, cached?.hiddenProductIds)
      const extra = article && buyingLinks.get(article.slug)
      if (extra && visible(extra[0])) buyingLink = extra
      if (related && visible(related)) {
        productHref = related + '?from=help'
      }
    }
    const body = article ? helpArticle(article, base, productHref, blog?.guides.get(article.slug), buyingLink, choices) : helpCenter(query, base, blog?.home)
    // The main-store help index carries a descriptive, search-facing title; partner copies keep the short one.
    const title = article?.title ?? (scope ? '帮助中心' : mainHelpTitle)
    const description = article?.answer ?? (scope ? '商品选择、付款后操作、订单找回及售后说明。' : mainHelpDescription)
    const structured = scope ? undefined : article ? structuredDataForHelpArticle(origin, brand, article)
      : {
        jsonLd: index ? ld({ '@type': 'CollectionPage', name: mainHelpHeading, url: origin + '/help/', inLanguage: 'zh-CN', publisher: { '@id': origin + '/#organization' } }) : '',
        ogTags: og('website', origin + '/help/', brand ? title + ' · ' + brand : title, description, brand),
      }
    const hasImages = article?.sections.some(section => section.paragraphs.some(isScreenshot))
    const viewer = hasImages ? '<script src="/guide-viewer.js" defer></script>' : ''
    const copy = article?.example ? '<script src="/guide-copy.js" defer></script>' : ''
    const stylesheet = hasImages || article?.steps ? '/guide-illustrations.css' : undefined
    return htmlResponse(request, document(brand ? title + ' · ' + brand : title, description, origin + canonicalPath, body + viewer + copy, brand, index, Boolean(article), base, structured, stylesheet), 200, index)
  }
  if (normalized === pricingPath && path !== pricingPath) return secureResponse(request, new Response(null, { status: 308, headers: { Location: pricingPath + url.search, 'Cache-Control': 'no-store' } }))
  if (path === pricingPath) {
    let page: ReturnType<typeof pricingPage>
    try {
      const { catalog } = await publicCatalog(env, origin)
      page = pricingPage(origin, catalog, publicProducts(catalog), blog?.home)
    } catch {
      return temporaryCatalogResponse(request, '价格表暂时无法读取，请稍后再试。')
    }
    return htmlResponse(request, document(page.title, page.description, origin + pricingPath, page.body, page.brand, true, true, '', page.structured, '/pricing-v1.css'))
  }
  const { catalog, fetchedAt, fresh } = await publicCatalog(env, origin, normalized)
  const branding = catalog.platformBranding!, products = publicProducts(catalog)
  const brand = branding.name || '商店'
  if (normalized === '/about' || normalized === '/price-history') {
    if (normalized !== path) return secureResponse(request, new Response(null, { status: 308, headers: { Location: normalized + url.search } }))
    const page = await searchPage(path, origin, brand, catalog.checkoutEnabled ? products : [], readOnlyDatabase(env.INTEREST_DB), blog?.home)
    return htmlResponse(request, document(page.title, page.description, origin + path, page.body, brand, true, true, '', page.structured, '/pricing-v1.css'))
  }
  const product = publicProductForPath(products, normalized)
  if (product && product.path !== normalized) {
    // Old custom listings used the underlying product ID. Only redirect known
    // visible aliases, and never forward the request query to the destination.
    return secureResponse(request, new Response(null, {
      status: 302,
      headers: { Location: product.path, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    }))
  }
  if (normalized.startsWith('/product/') && !product) {
    if (url.searchParams.get('from') === 'help' && publicArticles.some(item => item.related === normalized || buyingLinks.get(item.slug)?.[0] === normalized)) {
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
      { path: '/' }, { path: pricingPath }, { path: '/about' }, { path: '/price-history' }, ...products.map(product => ({ path: product.path })),
      { path: '/help/', updated: publicArticles.reduce((latest, article) => article.updated && article.updated > latest ? article.updated : latest, publicHelpUpdated) },
      ...publicArticles.map(article => ({ path: '/help/' + article.slug, updated: article.updated ?? publicHelpUpdated })),
    ]
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.map(({ path, updated }) => {
      const lastmod = updated ? `<lastmod>${escape(updated)}</lastmod>` : ''
      return `<url><loc>${escape(origin + path)}</loc>${lastmod}</url>`
    }).join('') + '</urlset>'
    return secureResponse(request, new Response(request.method === 'HEAD' ? null : xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } }))
  }
  const checkoutEnabled = catalog.checkoutEnabled === true
  const title = product ? publicProductTitle(product, brand, checkoutEnabled) : branding.pageTitle || brand
  const description = product ? productSearchDescription(product, checkoutEnabled) : branding.description
  const shareTags = storefrontHeadMarkup(origin, brand, title, description, product, checkoutEnabled, blog?.home)
  const imagePreload = product?.path === '/product/muse' ? `<link rel="preload" as="image" href="${musePromoPath}" type="image/svg+xml" fetchpriority="high">` : ''
  const bootstrap = fresh ? `<script id="storefront-public-catalog" type="application/json">${serializePublicBootstrap(catalog, origin, fetchedAt)}</script>` : ''
  const asset = await env.ASSETS.fetch(new Request(origin + '/', { method: 'GET' }))
  if (!asset.ok) throw new Error('Storefront asset unavailable')
  let html = await asset.text()
  if (!/<div id="root"><\/div>/.test(html)) throw new Error('Unexpected storefront shell')
  const critical = html.includes('<style data-storefront-critical>')
  // Only matching builds know how to activate the preloaded app styles.
  const earlyProduct = critical && product?.path === '/product/chatgpt'
  if (earlyProduct) {
    html = html.replace(/<link rel="stylesheet" crossorigin href="(\/assets\/[\w.-]+\.css)">/g,
      '<link rel="preload" as="style" crossorigin href="$1" data-app-style>')
  }
  const startupStyle = critical ? '' : '<link rel="stylesheet" href="/storefront-startup.css">'
  html = (product ? html : withHarborAssets(html))
    .replace(/<html\b/, `<html data-public-seo="true" data-public-origin="${escape(origin)}"${blog ? ` data-public-blog="${escape(blog.home)}"` : ''}`)
    .replace(/<title>[^]*?<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escape(description)}">`)
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="index, follow">')
    .replace('</head>', () => `${imagePreload}<link rel="canonical" href="${escape(origin + canonicalPath)}">${shareTags}${startupStyle}${earlyProduct ? '' : bootstrap}</head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${product ? productStartupShell(brand, product, checkoutEnabled, blog?.home) : homeStartupShell(branding, products, checkoutEnabled, blog?.home)}</div>${earlyProduct ? bootstrap : ''}`)
  return htmlResponse(request, html)
}

type ScopedPublicCatalog = PublicCatalog & {
  partner?: { slug: string; name: string; logo?: string; pageTitle?: string; headline?: string; description?: string }
  productOrder?: string[]
}

const scopedFirstPaintDeadlineMs = 2500
const scopedCatalogEnvironments = new WeakMap<SeoEnv, SeoEnv>()
async function scopedHomeCatalog(env: SeoEnv, origin: string, slug: string): Promise<ScopedPublicCatalog | undefined> {
  // No tenant catalog is cached or serialized to the browser. The shopper
  // still makes the normal scoped catalog request when the app starts.
  const limiter = env.SEO_CATALOG_LIMITER
  if (!limiter) return
  const source = new URL('/api/catalog', origin)
  source.searchParams.set('partner', slug)
  let cancelDeadline: (() => void) | undefined
  const read = async () => {
    if (!(await limiter.limit({ key: 'partner-first-paint:' + slug })).success) return
    // Retain the existing per-environment supplier cache across scoped renders.
    let readEnv = scopedCatalogEnvironments.get(env)
    if (!readEnv) {
      readEnv = { ...env, INTEREST_DB: readOnlyDatabase(env.INTEREST_DB) }
      scopedCatalogEnvironments.set(env, readEnv)
    }
    const response = await commerce(new Request(source), readEnv)
    if (!response.ok) return
    const catalog = await response.json() as ScopedPublicCatalog
    return catalog.partner?.slug === slug && Array.isArray(catalog.plans) ? catalog : undefined
  }
  try {
    const deadline = new Promise<undefined>(resolve => {
      const timer = setTimeout(() => resolve(undefined), scopedFirstPaintDeadlineMs)
      cancelDeadline = () => clearTimeout(timer)
    })
    return await Promise.race([read(), deadline])
  } catch { return undefined }
  finally { cancelDeadline?.() }
}

function partnerHomeShell(html: string, catalog: ScopedPublicCatalog, scope: { base: string; query: string }) {
  const brand = catalog.partner!
  const products = publicProducts(catalog)
  const chat = products.find(product => product.path === '/product/chatgpt')
  const hasCodex = products.some(product => ['/product/codex-credits', '/product/codex-sms'].includes(product.path))
  const checkoutEnabled = catalog.checkoutEnabled === true
  const order = catalog.productOrder ?? []
  const more = renderPartnerMoreProducts(products, order, { scope, checkoutEnabled })
  const { hero, subscription } = renderHarborHomeSections({
    ...harborHomeCopy(products, brand, brand.name), offers: chat?.offers ?? [], checkoutEnabled, scope,
  })
  const sections: Record<string, string> = {
    chatgpt: subscription,
    codex: renderHarborCodex(products, scope),
    'more-products': more.visible ? `<section id="more-products" aria-labelledby="t-services" tabindex="-1">${more.content}</section>` : '',
  }
  const home = `<div class="store-layout store-polished shop-home harbor-home" data-harbor="true" data-storefront-startup data-storefront-home>
    ${publicHomeHeader(brand, { hasPlans: Boolean(chat), hasCodex, hasMore: more.visible, scope })}
    <main id="main-content" tabindex="-1" class="surface home-polished">
      <div id="home"><div class="tiles" data-partner-catalog>
        ${hero}${partnerHarborSections(products, order).map(id => sections[id]).join('')}
        <nav class="harbor-scoped-links" aria-label="帮助与订单"><a href="${escape(harborShopHref(scope, '/help/'))}">帮助中心</a> · <a href="${escape(harborShopHref(scope, '/orders'))}">我的订单</a></nav>
      </div></div>
    </main>
  </div>`
  return withHarborAssets(html)
    .replace(/<title>[^]*?<\/title>/, () => `<title>${escape(brand.pageTitle || brand.name)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escape(brand.description || 'AI 订阅、语言学习与工具服务，在这里按需选择。')}">`)
    .replace('<div id="root"></div>', () => `<div id="root">${home}</div>`)
}

function temporaryCatalogResponse(request: Request, body = '商品目录暂时无法读取，请稍后再试。', retryAfter = '30') {
  return secureResponse(request, new Response(request.method === 'HEAD' ? null : body, {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': retryAfter },
  }))
}

export async function publicStorefrontFallback(request: Request, env: SeoEnv) {
  const url = new URL(request.url)
  if (url.origin !== seoOrigin(env.STOREFRONT_SEO_ORIGIN) || !['GET', 'HEAD'].includes(request.method)) return null
  if (url.pathname === '/index.html') {
    return secureResponse(request, new Response(null, { status: 308, headers: { Location: '/' + url.search, 'Cache-Control': 'no-store' } }))
  }
  const home = url.pathname === '/'
  const product = /^\/product\/[a-z0-9_-]+\/?$/i.test(url.pathname)
  if (!home && !product) {
    const path = url.pathname.replace(/\/$/, '')
    if (path === '/sitemap.xml' || path === '/robots.txt') return temporaryCatalogResponse(request, undefined, '120')
    return ['/llms.txt', '/pricing', '/about', '/price-history'].includes(path) ? temporaryCatalogResponse(request) : null
  }
  const brand = env.STOREFRONT_SEO_BRAND_NAME?.trim() || '商店'
  const title = home ? brand + ' · 数字商品与服务' : '商品详情暂时无法读取'
  const summary = home
    ? '本站是独立第三方服务商。帮助中心提供购买流程、订单查询、交付和售后说明。商品规格与价格以目录恢复后的页面为准。'
    : '当前无法确认商品是否在售或获取报价，请稍后重试。'
  const body = `<main class="storefront-startup" data-storefront-startup><h1>${escape(title)}</h1><p class="storefront-startup-summary">${summary}</p>
    <nav aria-label="商店帮助"><a href="/help/">购买与售后指南</a> · <a href="/help/order-recovery">找回订单</a> · <a href="/orders">我的订单</a></nav></main>`
  let shell: string | undefined
  if (request.method === 'GET') {
    try {
      const asset = await env.ASSETS.fetch(new Request(url.origin + '/', { method: 'GET' }))
      if (asset.ok) {
        const html = await asset.text()
        if (html.includes('<div id="root"></div>')) {
          shell = html
            .replace(/<html\b/, `<html data-public-help="true" data-public-origin="${escape(url.origin)}"`)
            .replace(/<title>[^]*?<\/title>/, () => `<title>${escape(title)}</title>`)
            .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escape(summary)}">`)
            .replace(/<meta name="robots"[^>]*>/, '')
            .replace('</head>', () => `${home ? `<link rel="canonical" href="${escape(url.origin + '/')}">` : ''}<link rel="stylesheet" href="/storefront-startup.css"></head>`)
            .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
        }
      }
    } catch { /* Keep a readable response even if the app assets are unavailable. */ }
  }
  if (home) return htmlResponse(request, shell ?? document(title, summary, url.origin + '/', body, brand, true, false, ''))
  return htmlResponse(request, shell ?? body, 503, null)
}

// Orders can restore public metadata when navigating back to the shop.
export async function noindexNavigationShell(request: Request, env: SeoEnv, response: Response) {
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== seoOrigin(env.STOREFRONT_SEO_ORIGIN) || response.status !== 200 || !response.headers.get('Content-Type')?.includes('text/html')) return response
  const scope = shopScope(url.pathname)
  const marker = scope && /^(?:\/|\/orders\/?|\/product\/[a-z0-9_-]+\/?)$/i.test(scope.path) ? 'data-scoped-help'
    : /^\/orders\/?$/.test(url.pathname) ? 'data-public-seo' : null
  if (!marker) return response
  let html = (await response.text()).replace(/<html\b/, `<html ${marker}="true" data-public-origin="${escape(url.origin)}"`)
  if (scope?.path === '/' && html.includes('<div id="root"></div>')) {
    const catalog = await scopedHomeCatalog(env, url.origin, scope.slug)
    if (catalog?.partner) html = partnerHomeShell(html, catalog, { base: scope.base, query: url.search })
  }
  const headers = new Headers(response.headers)
  for (const key of ['ETag', 'Content-Length', 'Last-Modified', 'Content-Encoding']) headers.delete(key)
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  return new Response(html, { status: response.status, statusText: response.statusText, headers })
}
