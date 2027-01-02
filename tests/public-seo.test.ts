import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { customerFixture } from './customer-fixture.ts'
import type { Env } from '../worker/platform.ts'
import { publicArticles, supportedRegionsSource } from '../shared/public-help.ts'
import { storefrontHeadMarkup } from '../shared/public-seo-tags.ts'
import { SMS_PURCHASE_URL } from '../shared/storefront-sales.ts'

// Resolve the configured production entry rather than testing an unused helper.
const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
const worker = (await import('../' + config.main)).default
const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const origin = 'https://shop.example.invalid'
async function fixture() {
  const s = await customerFixture()
  const env = { ...s.env, STOREFRONT_SEO_ORIGIN: origin, SEO_CATALOG_LIMITER: { limit: async () => ({ success: true }) } }
  env.ASSETS = { fetch: async () => new Response(template, { headers: { 'Content-Type': 'text/html', 'X-Robots-Tag': 'noindex, nofollow' } }) }
  return { ...s, env, get: (path: string, method = 'GET') => worker.fetch(new Request(origin + path, { method }), env) }
}

function bootstrap(html: string) {
  const json = html.match(/<script id="storefront-public-catalog" type="application\/json">([^]*?)<\/script>/)?.[1]
  assert.ok(json, 'Fresh public catalog must be available to the real application')
  return JSON.parse(json).catalog
}

test('configured public homepage keeps metadata and supplies fresh prices to the real storefront', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE platform_branding SET name='测试充电站',page_title='测试充电站',headline='AI 服务',description='服务说明' WHERE id=1").run()
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  const response = await s.get('/')
  assert.equal(response.status, 200)
  assert.doesNotMatch(response.headers.get('X-Robots-Tag') ?? '', /noindex/)
  const html = await response.text()
  assert.match(html, /<title>测试充电站<\/title>/)
  const catalog = bootstrap(html)
  assert.equal(catalog.platformBranding.headline, 'AI 服务')
  assert.equal(catalog.plans.find((plan: { id: string }) => plan.id === 'plus').price_cents, 12345)
  assert.match(html, /rel="canonical" href="https:\/\/shop.example.invalid\/"/)
  assert.match(html, /href="\/help\/"/)
  assert.doesNotMatch(html, /name="robots" content="noindex/)
})

test('robots and sitemap expose only explicitly public main-store URLs', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const robots = await s.get('/robots.txt')
  assert.match(robots.headers.get('Content-Type')!, /text\/plain/)
  assert.match(await robots.text(), /Sitemap: https:\/\/shop.example.invalid\/sitemap.xml/)
  const sitemap = await s.get('/sitemap.xml')
  assert.match(sitemap.headers.get('Content-Type')!, /application\/xml/)
  const xml = await sitemap.text()
  assert.match(xml, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/)
  assert.match(xml, /<loc>https:\/\/shop.example.invalid\/help\/<\/loc>/)
  assert.match(xml, /<loc>https:\/\/shop.example.invalid\/help\/session-expired<\/loc>/)
  assert.doesNotMatch(xml, /\/orders|\/admin|\/api\/|\/partner|\/r\/|\/s\//)
})

test('public content never changes any database row or creates buyer cookies', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const tables = s.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => String(r.name))
  const snapshot = () => tables.map(name => [name, s.db.prepare('SELECT * FROM "' + name + '" ORDER BY rowid').all()])
  const before = snapshot()
  for (const path of ['/', '/product/chatgpt', '/help/', '/help/order-recovery', '/help/session-expired', '/help/completed-still-free', '/help/renewal-before-expiry', '/robots.txt', '/sitemap.xml']) {
    const r = await s.get(path)
    assert.equal(r.status, 200, path)
    assert.equal(r.headers.get('Set-Cookie'), null)
  }
  assert.deepEqual(snapshot(), before)
})

test('unknown and hidden public content is a real noindex 404', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const path of ['/product/nonexistent', '/help/nonexistent', '/not-a-real-page']) {
    const r = await s.get(path)
    assert.equal(r.status, 404, path)
    assert.match(r.headers.get('X-Robots-Tag')!, /noindex/)
  }
})

test('about identifies the seller, sources, quote timing and public correction route', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE platform_branding SET name='甲 & 乙' WHERE id=1").run()
  const plain = await (await s.get('/about')).text()
  assert.doesNotMatch(plain, /pages\/about|教程笔记/)
  s.env.STOREFRONT_BLOG_ORIGIN = 'https://blog.example.invalid'
  const html = await (await s.get('/about')).text()
  assert.ok(html.includes('甲 &amp; 乙是独立第三方服务商'))
  assert.ok(html.includes('href="https://blog.example.invalid/pages/about"'))
  assert.match(html, /同一方运营/)
  assert.match(html, /内容核对日期/)
  assert.match(html, /采集时间/)
  for (const href of ['/help/', '/pricing', '/price-history', '/orders', '/#store-help']) {
    assert.ok(html.includes('href="' + href + '"'), href)
  }
  assert.doesNotMatch(html, /pricing-primary/)
  const [about] = jsonLd(html)
  assert.equal(about.mainEntity.name, '甲 & 乙')
  for (const [property, anchor] of [['publishingPrinciples', 'editorial'], ['correctionsPolicy', 'corrections']]) {
    assert.equal(about.mainEntity[property], origin + '/about#' + anchor)
    assert.ok(html.includes('id="' + anchor + '"'))
  }
})

test('help pages provide standalone answers and no transactional scripts', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const r = await s.get('/help/order-recovery')
  const html = await r.text()
  assert.match(html, /<h1[^>]*>.*找回订单/)
  assert.match(html, /下单邮箱/)
  assert.match(html, /<link rel="stylesheet" href="\/help-article-v2\.css">/)
  assert.match(html, /<article class="help-article" aria-labelledby="help-article-title">/)
  assert.match(html, /<a class="help-article-primary" href="\/orders">查看或找回订单/)
  assert.deepEqual([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]), ['/storefront-appearance.js'])
  assert.doesNotMatch(html, /aggregateRating|ratingValue/)
})

test('partner help uses the shared guides with scoped search, product, and order links', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  Object.assign(s.env, { STOREFRONT_SEO_BRAND_NAME: '仅用于主站' })
  const partner = await s.agent('Scoped Shop')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  s.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,'plus',11500,15900)").run(partner.id)
  s.env.PARTNER_PRODUCT_IDS = 'chatgpt,codex-credits'
  assert.match(await (await s.get('/r/ABC123/help/')).text(), /Scoped Shop/)
  const settings = { name: '远山 & 星河', pageTitle: '', logo: '', description: '', version: 0 }
  assert.equal((await s.request('/api/partner/branding', settings, partner.cookie)).status, 200)
  for (const base of ['/r/ABC123', '/s/ABC123']) {
    const shop = await s.get(base)
    assert.match(await shop.text(), /data-scoped-help="true"/)
    const help = await s.get(base + '/help')
    assert.equal(help.status, 308)
    assert.equal(help.headers.get('Location'), base + '/help/')
    const index = await s.get(base + '/help/?q=Session')
    assert.equal(index.status, 200)
    assert.match(index.headers.get('X-Robots-Tag') ?? '', /noindex/)
    assert.match(index.headers.get('Content-Security-Policy') ?? '', /form-action 'self'/)
    const indexHtml = await index.text()
    assert.doesNotMatch(indexHtml, /about#|CollectionPage/)
    assert.match(indexHtml, /远山 &amp; 星河/)
    assert.ok(indexHtml.includes(`action="${base}/help/"`))
    for (const guide of publicArticles) {
      const res = await s.get(base + '/help/' + guide.slug)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('Set-Cookie'), null)
      assert.match(res.headers.get('X-Robots-Tag') ?? '', /noindex/)
      const html = await res.text()
      assert.doesNotMatch(html, /about#|FAQPage|仅用于主站/)
      assert.ok(html.includes(`href="${base}/orders">查看或找回订单`))
      assert.ok(html.includes(`class="public-store-brand" href="${base}">远山 &amp; 星河</a>`))
      assert.ok(html.includes(`href="${base}/help/" aria-current="location"`))
      assert.ok(html.includes(`href="${base}/help/#help-${guide.category}"`))
      assert.doesNotMatch(html, /href="\/(?:orders|product\/|help\/)|storefront-public-catalog|rel="canonical"/)
      assert.ok(!html.includes(SMS_PURCHASE_URL))
      assert.doesNotMatch(html, /90 元|\/product\/(gpt-plus|codex-sms)/)
      if (guide.related === '/product/chatgpt') assert.ok(html.includes(`href="${base}/product/chatgpt">查看商品与教程`))
      else assert.doesNotMatch(html, /查看商品与教程/)
      assert.ok(indexHtml.includes(`href="${base}/help/${guide.slug}"`))
    }
  }
  const unknown = await s.get('/r/ZZZ999/help/')
  assert.equal(unknown.status, 404)
  assert.match(unknown.headers.get('X-Robots-Tag') ?? '', /noindex/)
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM orders').get()!.n, 0)
  const client = await worker.fetch(new Request(origin + '/api/orders/client', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' }), s.env)
  const cookie = client.headers.get('Set-Cookie')!.split(';')[0]
  const order = await worker.fetch(new Request(origin + '/api/orders', {
    method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan: 'plus', partner: 'ABC123', expectedPrice: 15900, email: 'scoped-buyer@example.test', key: crypto.randomUUID() }),
  }), s.env)
  assert.equal(order.status, 201, await order.clone().text())
  const stored = s.db.prepare('SELECT partner_id, price_cents FROM orders').get()
  assert.equal(stored?.partner_id, partner.id)
  assert.equal(stored?.price_cents, 15900)

  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(partner.id)
  assert.equal((await s.get('/r/ABC123/help/session-expired')).status, 404)
})

test('related questions reuse help-center rows and only link to other articles in the category', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const html = await (await s.get('/help/recharge-or-account')).text()
  const related = html.match(/<section class="help-topic" aria-labelledby="related-help-title"[^>]*>([^]*?)<\/section>/)?.[1]
  assert.ok(related)
  assert.deepEqual([...related.matchAll(/<a href="([^"]+)">/g)].map(match => match[1]), ['/help/codex-credits', '/help/open-plus-in-china', '/help/plus-vs-pro', '/help/renewal-before-expiry', '/help/codex-top-up-or-upgrade', '/help/seller-check', '/help/plus-rmb-price'])
  assert.equal((related.match(/aria-hidden="true">›<\/span>/g) ?? []).length, 7)
})

test('every help article has category navigation, reading time and existing order support', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const article of publicArticles) {
    const response = await s.get('/help/' + article.slug)
    assert.equal(response.status, 200, article.slug)
    const html = await response.text()
    assert.ok(html.includes('href="/help/#help-' + article.category + '"'), article.slug)
    assert.match(html, /约 \d+ 分钟读完/, article.slug)
    assert.match(html, /aria-label="浏览帮助分类"/, article.slug)
    assert.match(html, /<section[^>]*aria-labelledby="help-article-support-title"/, article.slug)
    assert.match(html, /href="\/orders">查看或找回订单/, article.slug)
    assert.ok(html.includes('href="/about#editorial"'), article.slug)
    assert.equal(jsonLd(html)[0].publisher['@id'], origin + '/#organization', article.slug)
    const priceGuide = ['plus-rmb-price', 'plus-vs-pro', 'codex-credits', 'codex-top-up-or-upgrade'].includes(article.slug)
    assert.equal(html.includes('<p><a href="/pricing">'), priceGuide, article.slug)
    const sameCategory = publicArticles.filter(item => item.category === article.category)
    const position = sameCategory.indexOf(article)
    const previous = sameCategory[position - 1]
    const next = sameCategory[position + 1]
    assert.equal(html.includes('rel="prev"'), Boolean(previous), article.slug)
    assert.equal(html.includes('rel="next"'), Boolean(next), article.slug)
    if (previous) assert.ok(html.includes(`rel="prev" href="/help/${previous.slug}"`), article.slug)
    if (next) assert.ok(html.includes(`rel="next" href="/help/${next.slug}"`), article.slug)
    assert.deepEqual([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]), ['/storefront-appearance.js', ...(html.includes('class="guide-shot"') ? ['/guide-viewer.js'] : []), ...(html.includes('class="guide-example"') ? ['/guide-copy.js'] : [])], article.slug)
    assert.doesNotMatch(html, /payforchat\.com/, article.slug)
  }
})

test('Session troubleshooting distinguishes an empty response from JSON boundaries', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const html = await (await s.get('/help/session-expired')).text()
  assert.match(html, /只显示 <code>\{\}<\/code>/)
  assert.match(html, /从开头的 <code>\{<\/code> 到结尾的 <code>\}<\/code>/)
})

test('help center renders category headings and direct article links before search script runs', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const response = await s.get('/help/')
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.match(html, /<h1>ChatGPT 代充帮助中心<\/h1>/)
  assert.ok(html.includes('href="/about#corrections"'))
  const [collection] = jsonLd(html)
  assert.equal(collection['@type'], 'CollectionPage')
  assert.equal(collection.name, 'ChatGPT 代充帮助中心')
  assert.equal(collection.url, origin + '/help/')
  assert.equal(collection.publisher['@id'], origin + '/#organization')
  assert.match(html, /href="\/help-center-v2.css"/)
  assert.doesNotMatch(html, /help-article-v2\.css/)
  assert.match(html, /<form class="help-search" action="\/help\/" method="get" data-help-search role="search">/)
  assert.match(html, /id="help-activation">充值与到账/)
  assert.match(html, /href="\/help\/completed-still-free"/)
  assert.match(html, /id="help-account">账号与安全/)
  assert.match(html, /href="\/help\/save-session"/)
  assert.match(html, /href="\/help\/retry-original-order"/)
  assert.match(html, /<script src="\/help-search.js" defer><\/script>/)
  assert.doesNotMatch(html, /data-help-(?:article|group)[^>]*\bhidden\b/)
  assert.equal(response.headers.get('Set-Cookie'), null)
})

test('help search submits on the same site and filters results without JavaScript', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const query = encodeURIComponent('显示 Free')
  const response = await s.get('/help/?q=' + query)
  const html = await response.text()
  assert.match(response.headers.get('Content-Security-Policy')!, /form-action 'self'/)
  assert.match(response.headers.get('X-Robots-Tag')!, /noindex/)
  assert.match(html, /rel="canonical" href="https:\/\/shop.example.invalid\/help\/"/)
  assert.doesNotMatch(html, /CollectionPage/)
  assert.match(html, /role="status">找到 1 个相关问题/)
  assert.match(html, /data-help-article data-search="充值与到账 订单已完成/)
  assert.match(html, /aria-labelledby="help-buying" hidden>/)
  const article = await s.get('/help/completed-still-free')
  assert.match(article.headers.get('Content-Security-Policy')!, /form-action 'none'/)
  assert.equal(response.headers.get('Set-Cookie'), null)
  const empty = await s.get('/help/?q=' + encodeURIComponent('“<b>未知</b>”'))
  const emptyHtml = await empty.text()
  assert.match(emptyHtml, /没找到相关问题/)
  assert.doesNotMatch(emptyHtml, /<b>未知<\/b>/)
})

test('disabled SEO and unrelated hosts preserve the original asset response', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const env of [{ ...s.env, STOREFRONT_SEO_ORIGIN: undefined }, { ...s.env, STOREFRONT_SEO_ORIGIN: 'https://other.invalid' }]) {
    const r = await worker.fetch(new Request(origin + '/'), env as Env)
    assert.equal(await r.text(), template)
    assert.match(r.headers.get('X-Robots-Tag')!, /noindex/)
  }
})

test('canonical addresses normalize variants without forwarding tracking parameters into content', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const [path, target] of [['/index.html?source=friend', '/?source=friend'], ['/help', '/help/'], ['/product/chatgpt/', '/product/chatgpt']]) {
    const r = await s.get(path)
    assert.equal(r.status, 308, path); assert.equal(r.headers.get('Location'), target)
  }
  const r = await s.get('/product/chatgpt?email=private@example.invalid&partner=foreign')
  const html = await r.text()
  assert.match(html, /rel="canonical" href="https:\/\/shop.example.invalid\/product\/chatgpt"/)
  assert.doesNotMatch(html, /private@example.invalid|partner=foreign/)
  const head = await s.get('/product/chatgpt', 'HEAD')
  assert.equal(head.status, 200); assert.equal(await head.text(), '')
})

test('current price and paused state reach bootstrap; visibility changes invalidate public routes and sitemap', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=33333,enabled=0 WHERE product_id='chatgpt'").run()
  const paused = await (await s.get('/product/chatgpt')).text()
  const plans = bootstrap(paused).plans.filter((plan: { product_id: string }) => plan.product_id === 'chatgpt')
  assert.ok(plans.length > 0)
  for (const plan of plans) { assert.equal(plan.price_cents, 33333); assert.equal(plan.enabled, 0) }
  // Use the actual public visibility API so the fixture follows real storage rules.
  const settings = await (await s.request('/api/admin/product-visibility', undefined, s.admin)).json()
  assert.ok(settings.hiddenProductIds)
  const saved = await worker.fetch(new Request(origin + '/api/admin/product-visibility', { method: 'POST', headers: { Origin: origin, Cookie: s.admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ hiddenProductIds: ['chatgpt'], version: settings.version, note: '本地 SEO 验收下架测试' }) }), s.env)
  assert.equal(saved.status, 200, await saved.clone().text())
  const coldGuide = await (await s.get('/help/recharge-or-account')).text()
  const productLink = coldGuide.match(/<a href="([^"]+)">查看商品与教程<\/a>/)?.[1]
  assert.ok(productLink)
  assert.ok(bootstrap(await (await s.get('/')).text()).hiddenProductIds.includes('chatgpt'))
  assert.equal((await s.get('/product/chatgpt')).status, 404)
  const sitemap = await (await s.get('/sitemap.xml')).text()
  assert.doesNotMatch(sitemap, /\/product\/chatgpt</)
  const hiddenProductJump = await s.get(productLink + '&next=https://external.example.invalid')
  assert.equal(hiddenProductJump.status, 302)
  assert.equal(hiddenProductJump.headers.get('Location'), '/')
  assert.equal(hiddenProductJump.headers.get('Cache-Control'), 'no-store')
  assert.equal((await s.get('/product/nonexistent?from=help')).status, 404)
  assert.doesNotMatch(await (await s.get('/help/recharge-or-account')).text(), /查看商品与教程/)
})

function isolatedCatalogEditor(s: Awaited<ReturnType<typeof fixture>>) {
  const env = { ...s.env, INTEREST_DB: { ...s.env.INTEREST_DB } }
  return async (path: string, update: Record<string, unknown>) => {
    const response = await worker.fetch(new Request(origin + '/api/admin/' + path, {
      method: 'POST', headers: { Origin: origin, Cookie: s.admin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...update, note: '跨实例 SEO 回归测试' }),
    }), env)
    assert.equal(response.status, 200, await response.clone().text())
    return response.json()
  }
}

test('even a warm guide link redirects safely after another Worker hides the product', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  await s.get('/product/codex-credits')
  const version = Number(s.db.prepare('SELECT version FROM platform_product_visibility WHERE id=1').get()!.version)
  await isolatedCatalogEditor(s)('product-visibility', { hiddenProductIds: ['codex-credits'], version })
  const html = await (await s.get('/help/codex-credits')).text()
  const link = html.match(/<a href="([^"]+)">查看商品与教程<\/a>/)?.[1]
  assert.ok(link)
  const response = await s.get(link)
  assert.equal(response.status, 302)
  assert.equal(response.headers.get('Location'), '/')
  assert.equal((await s.get('/product/codex-credits')).status, 404)
  assert.doesNotMatch(await (await s.get('/help/codex-credits')).text(), /查看商品与教程/)
})

test('independent Worker caches never use obsolete product visibility during refresh failures', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const edit = isolatedCatalogEditor(s)
  const version = Number(s.db.prepare('SELECT version FROM platform_product_visibility WHERE id=1').get()!.version)
  const product = '/product/chatgpt'
  let clock = Date.now(), refreshAllowed = true
  t.mock.method(Date, 'now', () => clock)
  s.env.SEO_CATALOG_LIMITER.limit = async () => ({ success: refreshAllowed })
  assert.equal((await s.get(product)).status, 200)
  assert.ok((await (await s.get('/sitemap.xml')).text()).includes(origin + product))

  const hidden = await edit('product-visibility', { hiddenProductIds: ['chatgpt'], version })
  refreshAllowed = false
  const unavailable = await s.get(product)
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.headers.get('X-Robots-Tag'), null)
  assert.doesNotMatch(await unavailable.text(), /InStock|¥|storefront-public-catalog/)
  assert.equal((await s.get('/sitemap.xml')).status, 503)
  const head = await s.get(product, 'HEAD')
  assert.equal(head.status, 503)
  assert.equal(head.headers.get('Retry-After'), '30')
  assert.equal(await head.text(), '')

  clock += 5001
  refreshAllowed = true
  assert.equal((await s.get(product)).status, 404)
  assert.ok(!(await (await s.get('/sitemap.xml')).text()).includes(origin + product))

  await edit('product-visibility', { hiddenProductIds: [], version: hidden.version })
  refreshAllowed = false
  assert.equal((await s.get(product)).status, 503, 'a warm hidden snapshot must never cause a relisting 404')
  assert.equal((await s.get('/sitemap.xml')).status, 503)

  clock += 5001
  refreshAllowed = true
  assert.equal((await s.get(product)).status, 200)
  assert.ok((await (await s.get('/sitemap.xml')).text()).includes(origin + product))
})

test('price changes in another Worker withdraw every cached quote until the catalog can refresh', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const edit = isolatedCatalogEditor(s)
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  let clock = Date.now(), refreshAllowed = true
  t.mock.method(Date, 'now', () => clock)
  s.env.SEO_CATALOG_LIMITER.limit = async () => ({ success: refreshAllowed })
  const pricePaths = ['/product/chatgpt', '/pricing', '/llms.txt']
  for (const path of pricePaths) assert.match(await (await s.get(path)).text(), /123[.]45/, path)

  const version = s.db.prepare("SELECT version FROM catalog_plans WHERE id='plus'").get()!.version
  await edit('plans/plus', { priceCents: 14179, enabled: true, version })
  refreshAllowed = false
  for (const path of pricePaths) {
    const response = await s.get(path)
    assert.equal(response.status, 503, path)
    assert.equal(response.headers.get('X-Robots-Tag'), null, path)
    assert.doesNotMatch(await response.text(), /123[.]45|141[.]79|InStock|实时|storefront-public-catalog/, path)
  }
  const home = await s.get('/')
  assert.equal(home.status, 200)
  assert.equal(home.headers.get('X-Robots-Tag'), 'index, follow')
  assert.doesNotMatch(await home.text(), /123[.]45|141[.]79|storefront-public-catalog/)

  clock += 5001
  refreshAllowed = true
  for (const path of pricePaths) {
    const html = await (await s.get(path)).text()
    assert.match(html, /141[.]79/, path)
    assert.doesNotMatch(html, /123[.]45/, path)
  }
})

test('a mutation during an in-flight refresh cannot publish a mixed catalog', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const edit = isolatedCatalogEditor(s)
  const db = s.env.INTEREST_DB
  const reachedCatalog = Promise.withResolvers<void>()
  const resumeCatalog = Promise.withResolvers<void>()
  s.env.INTEREST_DB = { ...db, prepare(sql) {
    const statement = db.prepare(sql)
    if (!sql.includes('FROM catalog_plans c JOIN service_products')) return statement
    return { ...statement, async all<T>() {
      reachedCatalog.resolve()
      await resumeCatalog.promise
      return statement.all<T>()
    } }
  } }
  const response = s.get('/product/chatgpt')
  await reachedCatalog.promise
  try {
    const version = s.db.prepare("SELECT version FROM catalog_plans WHERE id='plus'").get()!.version
    await edit('plans/plus', { priceCents: 14179, enabled: true, version })
  } finally { resumeCatalog.resolve() }
  const result = await response
  assert.equal(result.status, 503)
  assert.doesNotMatch(await result.text(), /storefront-public-catalog|InStock|141[.]79/)
})

test('SEO errors do not prevent the legacy app and do not expose internal failures', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.INTEREST_DB = { prepare() { throw new Error('PRIVATE DATABASE DETAIL') }, batch() { throw new Error('write') } }
  const r = await s.get('/')
  assert.equal(r.status, 200); assert.equal(r.headers.get('X-Robots-Tag'), 'index, follow')
  const html = await r.text()
  assert.match(html, /<h1>[^<]+<\/h1>|data-storefront-startup/)
  assert.match(html, /<script type="module"/)
  assert.doesNotMatch(html, /PRIVATE DATABASE DETAIL|noindex|storefront-public-catalog/)
})

test('direct order shell remains private but can restore public metadata when navigating home', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const r = await s.get('/orders')
  assert.match(r.headers.get('X-Robots-Tag')!, /noindex/)
  const html = await r.text()
  assert.match(html, /data-public-seo="true"/)
  assert.match(html, /name="robots" content="noindex/)
  assert.doesNotMatch(html, /rel="canonical"|public-seo-fallback/)
})

test('public help stays discoverable on the main shop when the catalog cannot render', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.SEO_CATALOG_LIMITER = { limit: async () => ({ success: false }) }
  for (const path of ['/', '/product/chatgpt']) {
    const response = await s.get(path)
    const html = await response.text()
    assert.equal(response.status, path === '/' ? 200 : 503)
    assert.match(html, /data-public-help="true" data-public-origin="https:\/\/shop.example.invalid"/)
    assert.doesNotMatch(html, /noindex|data-public-seo|storefront-public-catalog/)
    if (path === '/') {
      assert.equal(response.headers.get('X-Robots-Tag'), 'index, follow')
      assert.ok(html.includes(`rel="canonical" href="${origin}/"`))
    } else {
      assert.equal(response.headers.get('X-Robots-Tag'), null)
      assert.equal(response.headers.get('Retry-After'), '30')
      assert.doesNotMatch(html, /rel="canonical"/)
    }
  }
  const partner = await s.get('/r/ABC123')
  assert.doesNotMatch(await partner.text(), /data-public-help|data-public-seo/)
  const help = await s.get('/help/')
  assert.match(await help.text(), /<h1>ChatGPT 代充帮助中心<\/h1>/)
})

test('discovery failures are retryable errors, never a successful HTML sitemap', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.INTEREST_DB = { prepare() { throw new Error('PRIVATE FAILURE') }, batch() { throw new Error('write') } }
  const r = await s.get('/sitemap.xml')
  assert.equal(r.status, 503); assert.equal(r.headers.get('Retry-After'), '120')
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.doesNotMatch(await r.text(), /<html|PRIVATE FAILURE/)
})

test('public GETs never call external suppliers, payment services or mail providers', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; throw new Error('External network forbidden in SEO') })
  for (const path of ['/', '/product/chatgpt', '/help/', '/help/after-sales', '/sitemap.xml']) assert.equal((await s.get(path)).status, 200)
  assert.equal(calls, 0)
})

test('a stalled public catalog falls back within its deadline while buyer initialization still works', { timeout: 4500 }, async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.INTEREST_DB = {
    prepare() { return { bind() { return this }, first: async () => new Promise<never>(() => {}), all: async () => new Promise<never>(() => {}), run: async () => { throw new Error('write forbidden') } } },
    batch: async () => { throw new Error('batch forbidden') },
  }
  const pending = s.get('/')
  const client = await worker.fetch(new Request(origin + '/api/orders/client', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' }), s.env)
  assert.equal(client.status, 200)
  assert.match(client.headers.get('Set-Cookie')!, /HttpOnly/)
  const response = await pending
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('X-Robots-Tag'), 'index, follow')
  assert.match(await response.text(), /data-public-help="true"[^]*<h1>[^<]+<\/h1>/)
})

const jsonLd = (html: string) => [...html.matchAll(/<script (?:data-storefront-meta )?type="application\/ld\+json">([^]*?)<\/script>/g)].map(match => JSON.parse(match[1]))

test('public pages carry structured data and share tags without ratings', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  s.db.prepare("UPDATE catalog_plans SET enabled=0 WHERE product_id='codex-sms'").run()
  const home = await (await s.get('/')).text()
  assert.deepEqual(jsonLd(home).map(item => item['@type']), ['Organization', 'WebSite'])
  const [shop, site] = jsonLd(home)
  assert.equal(shop['@id'], origin + '/#organization')
  assert.equal(site.publisher['@id'], shop['@id'])
  assert.match(home, /<meta data-storefront-meta property="og:url" content="https:\/\/shop\.example\.invalid\/">/)
  const productHtml = await (await s.get('/product/chatgpt')).text()
  const productTitle = 'ChatGPT Plus / Pro 代充与续费 · 套餐价格对比及支付宝付款指南 · ' + shop.name
  assert.ok(productHtml.includes('<title>' + productTitle + '</title>'))
  assert.ok(productHtml.includes('property="og:title" content="' + productTitle + '"'))
  const service = jsonLd(productHtml).find(item => item['@type'] === 'Service')
  assert.equal(service.provider['@id'], shop['@id'])
  assert.equal(service.provider.name, shop.name)
  assert.equal(service.brand, undefined)
  assert.ok(service.offers.some((offer: { name: string; price: string; priceCurrency: string }) => offer.name === 'Plus' && offer.price === '123.45' && offer.priceCurrency === 'CNY'))
  for (const offer of service.offers) {
    assert.equal(offer.seller['@id'], shop['@id'])
    assert.equal(offer.url, origin + '/product/chatgpt')
  }
  const credits = jsonLd(await (await s.get('/product/codex-credits')).text()).find(item => item['@type'] === 'Service')
  assert.equal(credits.provider['@id'], shop['@id'])
  assert.equal(credits.url, origin + '/product/codex-credits')
  const sms = jsonLd(await (await s.get('/product/codex-sms')).text()).find(item => item['@type'] === 'Product')
  assert.equal(sms.name, 'Codex 接码')
  assert.equal(sms.brand, undefined)
  assert.equal(sms.offers, undefined, 'The disabled SMS plan must not have a price or availability claim')
  const article = await (await s.get('/help/plus-vs-pro')).text()
  assert.deepEqual(jsonLd(article).map(item => item['@type']), ['FAQPage', 'BreadcrumbList'])
  for (const html of [home, productHtml, article]) assert.doesNotMatch(html, /aggregateRating|ratingValue|"review"/i)
})

test('structured data cannot be closed by catalog text', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE platform_branding SET name='A</script><b>x' WHERE id=1").run()
  const html = await (await s.get('/')).text()
  for (const block of html.matchAll(/<script (?:data-storefront-meta )?type="application\/ld\+json">([^]*?)<\/script>/g)) assert.doesNotMatch(block[1], /</)
  assert.equal(jsonLd(html)[0].name, 'A</script><b>x')
})

test('other digital product quotes identify the shop as seller and follow the enabled price', () => {
  const path = '/product/custom-aaa'
  const url = origin + path
  const markup = storefrontHeadMarkup(origin, '商店', '数字商品', '站内商品', {
    id: 'custom-aaa', name: '数字商品', path, description: '站内商品',
    offers: [{ id: 'custom-abc', product_id: 'custom-aaa', name: '单次使用', price_cents: 865, enabled: 1 }],
  }, true)
  const product = jsonLd(markup).find(item => item['@type'] === 'Product')
  assert.equal(product.url, url)
  assert.equal(product.brand, undefined)
  const offer = product.offers.find((entry: { name: string }) => entry.name === '单次使用')
  assert.equal(offer.price, '8.65')
  assert.equal(offer.priceCurrency, 'CNY')
  assert.equal(offer.seller['@id'], origin + '/#organization')
})

test('public account and SMS pages describe the new purchase channels without old offers', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec(`
    UPDATE catalog_plans SET price_cents=865, enabled=1 WHERE id='codex-sms-once';
    INSERT INTO service_products(id,name,category) VALUES ('custom-a11','ChatGPT Plus 成品号','账号');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,delivery_type,updated_at)
      VALUES ('custom-a12','custom-a11','旧自动发货规格',8534,'stock',0);
  `)
  for (const [path, description] of [
    ['/product/gpt-plus', /90 元.*联系客服.*人工发货/],
    ['/product/codex-sms', /本站缺货.*外站/],
  ] as const) {
    const html = await (await s.get(path)).text()
    const product = jsonLd(html).find(item => item['@type'] === 'Product')
    assert.equal(product.url, origin + path)
    assert.equal(product.offers, undefined)
    assert.match(product.description, description)
    assert.doesNotMatch(html, /InStock|¥8\.65|¥85\.34|Codex 接码 CDK/)
  }
  for (const path of ['/pricing', '/llms.txt']) {
    const text = await (await s.get(path)).text()
    assert.match(text, /90 元.*联系客服.*人工发货/)
    assert.match(text, /本站缺货.*外站/)
    assert.doesNotMatch(text, /旧自动发货规格|¥8\.65|¥85\.34|InStock/)
    if (path === '/pricing') {
      assert.ok(text.includes(`href="${SMS_PURCHASE_URL}" target="_blank" rel="noopener noreferrer"`))
      assert.doesNotMatch(text, /href="\/product\/(?:codex-sms|gpt-plus)">查看详情与购买/)
    }
  }
  const help = async (slug: string) => articleCopy(await (await s.get('/help/' + slug)).text())
  assert.match(await help('recharge-or-account'), /人工发货.*联系客服购买/)
  assert.match(await help('codex-credits'), /本站缺货.*外站/)
  assert.match(await help('after-payment'), /历史订单.*接码 CDK.*原订单.*外站/)
})

test('old custom product IDs redirect only to visible local pages and strip the query', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const [id, code, slug] of [
    ['a11', 'gpt-plus-account', 'gpt-plus'], ['b22', 'codex-sms-once', 'codex-sms'], ['c33', 'muse-basic', 'muse'],
  ]) {
    s.db.prepare('INSERT INTO service_products(id,name,category) VALUES(?,?,?)').run('custom-' + id, slug, '服务')
    s.db.prepare('INSERT INTO catalog_plans(id,product_id,name,price_cents,delivery_type,updated_at) VALUES(?,?,?,1000,?,0)').run('custom-' + id, 'custom-' + id, '旧规格', 'stock')
    s.db.prepare('INSERT INTO muse_plans(plan,product_code,max_cost_cents) VALUES(?,?,1000)').run('custom-' + id, code)
  }
  for (const [id, canonical] of [['a11', '/product/gpt-plus'], ['b22', '/product/codex-sms']]) {
    for (const method of ['GET', 'HEAD']) {
      const res = await s.get('/product/custom-' + id + '/?source=discard', method)
      assert.equal(res.status, 302)
      assert.equal(res.headers.get('Location'), canonical)
      assert.match(res.headers.get('Cache-Control')!, /no-store/)
      assert.match(res.headers.get('X-Robots-Tag')!, /noindex/)
      assert.equal(res.headers.get('Set-Cookie'), null)
    }
  }
  assert.equal((await s.get('/product/custom-c33')).status, 404)
  assert.equal((await s.get('/product/custom-unknown')).status, 404)
  s.db.exec(`
    UPDATE service_products SET hidden=1 WHERE id='custom-a11';
    UPDATE platform_product_visibility SET hidden_product_ids='["codex-sms"]' WHERE id=1;
  `)
  s.env.INTEREST_DB = { ...s.env.INTEREST_DB }
  for (const path of ['/api/catalog', '/']) {
    const text = await (await s.get(path)).text()
    assert.doesNotMatch(text, /custom-a11|custom-b22|本站缺货/)
  }
  for (const slug of ['custom-a11', 'custom-b22', 'gpt-plus', 'codex-sms']) {
    assert.equal((await s.get('/product/' + slug)).status, 404)
  }
  for (const path of ['/pricing', '/llms.txt', '/sitemap.xml']) {
    const text = await (await s.get(path)).text()
    assert.ok(!text.includes(SMS_PURCHASE_URL))
    assert.doesNotMatch(text, /90 元|本站缺货|\/product\/(?:codex-sms|gpt-plus)/)
  }
})

test('public buying guidance distinguishes payment, fulfilment, warranty, location and credentials', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const read = async (path: string) => (await s.get(path)).text()
  const pricing = await read('/pricing')
  const summary = await read('/llms.txt')
  const progress = await read('/help/recharge-in-progress')
  const safety = await read('/help/is-it-safe')
  const credentials = await read('/help/account-credentials')
  const support = await read('/help/after-sales')
  for (const page of [pricing, summary, progress]) {
    assert.ok(!/3\s*分钟/.test(page), 'No unsupported delivery time is promised')
    assert.ok(page.includes('正在充值'), 'The order status explains where to check progress')
  }
  const payment = await read('/help/after-payment')
  const genericWarning = /部分自有账号充值套餐涉及\s*Session|持有者[^。<]{0,18}访问[^。<]{0,8}账号|个人账号由创建者本人使用|请勿向他人分享登录凭据/
  for (const [path, page] of [
    ['/pricing', pricing], ['/llms.txt', summary], ['/help/after-payment', payment],
    ['/help/recharge-in-progress', progress], ['/help/account-credentials', credentials],
    ['/help/is-it-safe', safety], ['/help/after-sales', support],
  ]) {
    assert.ok(!genericWarning.test(page), path + ' should answer the buying question without the generic warning')
  }
  assert.match(articleCopy(credentials), /Session 用于核对账号和办理本次充值/)
  const regions = new URL(supportedRegionsSource.href)
  assert.equal(regions.hostname, 'help.openai.com')
  assert.match(regions.pathname, /^\/en\/articles\/7947663-/)
  for (const page of [pricing, summary, safety]) assert.ok(page.includes(regions.href), 'Link regional eligibility to OpenAI')
  for (const page of [pricing, summary, safety, support]) {
    assert.ok(/支持质保.{0,30}Plus \/ Pro/.test(page), 'Warranty is limited to eligible personal subscription plans')
    assert.ok(page.includes('充值成功') && page.includes('30 天') && page.includes('封号'))
  }
  const domesticGuide = await read('/help/open-plus-in-china')
  assert.match(domesticGuide, /class="help-article-answer">[^<]*支付宝[^<]*支持地区/)
  assert.ok(domesticGuide.includes(regions.href))
  assert.doesNotMatch(domesticGuide, /3 分钟/)
  assert.ok(domesticGuide.includes('datetime="2027-01-01"'))
})

function articleCopy(html: string) {
  const answer = html.match(/<p class="help-article-answer">([^]*?)<\/p>/)?.[1]
  const body = html.match(/<div class="help-article-body">([^]*?)<\/div>/)?.[1]
  assert.ok(answer && body, 'Expected a visible article answer and body')
  return (answer + ' ' + body).replace(/<[^>]+>/g, ' ')
}

test('public Session disclosures distinguish account top-ups from delivered goods', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const pricing = await (await s.get('/pricing')).text()
  const faq = jsonLd(pricing).find(item => item['@type'] === 'FAQPage')
  const question = faq.mainEntity.find((item: { name: string }) => /密码|凭据|Session/.test(item.name))
  assert.ok(question, 'Pricing FAQ addresses the credential requirement')
  const answer: string = question.acceptedAnswer.text
  assert.ok(pricing.includes('<h3>' + question.name + '</h3><p>' + answer + '</p>'))
  const guide = articleCopy(await (await s.get('/help/account-credentials')).text())
  const summary = await (await s.get('/llms.txt')).text()
  const guidance = summary.split('## 常用页面')[0]
  for (const [source, text] of [['pricing FAQ', answer], ['credential guide', guide], ['AI summary', guidance]]) {
    assert.match(text, /ChatGPT/, source)
    assert.match(text, /Codex\s*点数/, source)
    assert.match(text, /(?<![不无])(?:需要|须|需在|都要|必须|付款后[^。\n]{0,20}提交)[^。\n]{0,45}Session/, source)
    assert.doesNotMatch(text, /部分自有账号充值套餐涉及 Session/, source)
  }
  assert.match(guide, /成品[号账]/)
  assert.match(guide, /接码/)
  assert.match(guide, /(?:无需|不需(?:要)?|不用)[^。<]{0,30}Session/)
})

test('paid top-up help distinguishes connecting the account from an order already processing', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const path of ['/help/after-payment', '/help/recharge-in-progress']) {
    const guide = articleCopy(await (await s.get(path)).text())
    assert.match(guide, /连接[^。<]{0,5}账号/, path)
    assert.match(guide, /Session/, path)
    if (path.endsWith('/recharge-in-progress')) assert.match(guide, /正在充值[^。]{0,60}(?:处理|等待|稍后)/)
  }
})

test('llms.txt summarises live prices, help pages and the service boundary', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  const response = await s.get('/llms.txt')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Content-Type')!, /text\/plain/)
  const text = await response.text()
  assert.match(text, /ChatGPT Plus：¥123\.45/)
  assert.match(text, /与 OpenAI 没有授权/)
  assert.match(text, /\/help\/invoice/)
  assert.doesNotMatch(text, /\/orders|\/admin|\/api\//)
  assert.doesNotMatch(await (await s.get('/r/ABC123/llms.txt')).text(), /与 OpenAI 没有授权/)
})

test('sitemap dates help articles and lists the new guides', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const xml = await (await s.get('/sitemap.xml')).text()
  for (const slug of ['open-plus-in-china', 'plus-vs-pro', 'is-it-safe', 'invoice']) assert.match(xml, new RegExp(`/help/${slug}</loc><lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>`))
})

test('product offers are withheld from structured data while checkout is closed', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const key of ['ORDER_TESTING_ENABLED', 'PAYMENT_CHECKOUT_ENABLED', 'EMAIL_PRODUCTS_ENABLED', 'XGIFT_CHECKOUT_ENABLED', 'RECHARGE_CHECKOUT_ENABLED']) (s.env as Record<string, unknown>)[key] = 'false'
  const html = await (await s.get('/product/chatgpt')).text()
  const catalog = bootstrap(html)
  assert.equal(catalog.checkoutEnabled, false, 'fixture must close checkout')
  const service = jsonLd(html).find(item => item['@type'] === 'Service')
  assert.ok(service)
  assert.equal(service.offers, undefined)
  assert.ok(jsonLd(html).some(item => item['@type'] === 'BreadcrumbList'))
})

test('pricing page is a standalone server-rendered price list from the live catalog', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  s.db.prepare("UPDATE catalog_plans SET enabled=1 WHERE product_id IN ('chatgpt','codex-credits')").run()
  const response = await s.get('/pricing')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('X-Robots-Tag')!, /^index/)
  const html = await response.text()
  assert.match(html, /<h1[^>]*>ChatGPT 订阅与 Codex 点数价格表<\/h1>/)
  assert.match(html, /人民币标价来自本站商品目录.*最终金额和可用支付方式以结算页为准/)
  assert.match(html, /<link rel="canonical" href="https:\/\/shop\.example\.invalid\/pricing">/)
  assert.match(html, /<link rel="stylesheet" href="\/pricing-v1\.css">/)
  for (const id of ['plus', 'pro-5x', 'pro-20x', 'pro-25x', 'codex-credits-250', 'codex-credits-500']) {
    const path = id.startsWith('codex-') ? 'codex-credits' : 'chatgpt'
    assert.ok(html.includes(`href="/product/${path}#plan-${id}"`), id)
  }
  assert.match(html, /<td><a href="\/product\/chatgpt#plan-plus">Plus ↗<\/a><\/td><td>官方 Plus（\$20\/月）<\/td><td class="pricing-price">¥123\.45<\/td>/)
  assert.match(html, /官方 Pro 200/)
  assert.match(html, /href="\/product\/chatgpt">查看详情与购买/)
  const jumpLinks = [...html.matchAll(/href="#(pricing-[a-z0-9_-]+)"/g)].map(([, id]) => id)
  assert.ok(jumpLinks.includes('pricing-chatgpt'))
  for (const id of jumpLinks) assert.ok(html.includes(`id="${id}"`), `Missing pricing section for ${id}`)
  assert.deepEqual([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]), ['/storefront-appearance.js'])
  assert.doesNotMatch(html, /storefront-public-catalog|aggregateRating|ratingValue/)
  const types = jsonLd(html).map(item => item['@type'])
  assert.deepEqual(types.slice(0, 2), ['BreadcrumbList', 'FAQPage'])
  assert.ok(!types.includes('Product') && !types.includes('Service'))
  const faq = jsonLd(html).find(item => item['@type'] === 'FAQPage')
  for (const question of faq.mainEntity) {
    assert.ok(html.includes('<h3>' + question.name + '</h3><p>' + question.acceptedAnswer.text + '</p>'))
  }
  const listedLinks = [...html.matchAll(/class="pricing-product"[^]*?<h2[^>]*>[^<]*<a href="([^"]+)"/g)].map(match => origin + match[1])
  assert.ok(listedLinks.includes(origin + '/product/chatgpt'))
  assert.deepEqual(jsonLd(html).find(item => item['@type'] === 'ItemList').itemListElement.map((entry: { url: string }) => entry.url), listedLinks)
  assert.equal((await s.get('/pricing/')).status, 308)
  assert.equal((await s.get('/pricing/', 'HEAD')).headers.get('Location'), '/pricing')
  assert.match(await (await s.get('/sitemap.xml')).text(), /<loc>https:\/\/shop\.example\.invalid\/pricing<\/loc>/)
  assert.match(await (await s.get('/help/')).text(), /<a href="\/pricing">价格表<\/a>/)
  assert.match(await (await s.get('/llms.txt')).text(), /\[价格表\]\(https:\/\/shop\.example\.invalid\/pricing\)/)
})

test('pricing page withholds offers while checkout is closed and fails closed without a catalog', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const key of ['ORDER_TESTING_ENABLED', 'PAYMENT_CHECKOUT_ENABLED', 'EMAIL_PRODUCTS_ENABLED', 'XGIFT_CHECKOUT_ENABLED', 'RECHARGE_CHECKOUT_ENABLED']) (s.env as Record<string, unknown>)[key] = 'false'
  const closed = await (await s.get('/pricing')).text()
  assert.match(closed, /商店当前暂停下单/)
  assert.equal(jsonLd(closed).some(item => item['@type'] === 'Product'), false)
  const s2 = await fixture(); t.after(() => s2.db.close())
  s2.env.SEO_CATALOG_LIMITER = { limit: async () => ({ success: false }) }
  const failed = await s2.get('/pricing')
  assert.equal(failed.status, 503)
  assert.equal(failed.headers.get('X-Robots-Tag'), null)
  assert.equal(failed.headers.get('Retry-After'), '30')
  assert.doesNotMatch(await failed.text(), /<html/)
})

test('partner storefronts do not get the main-store pricing document', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const partner = await s.agent('Scoped Shop')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  s.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,'plus',11500,15900)").run(partner.id)
  s.env.PARTNER_PRODUCT_IDS = 'chatgpt,codex-credits'
  const scopedHelp = await s.get('/r/ABC123/help/')
  assert.equal(scopedHelp.status, 200)
  assert.match(await scopedHelp.clone().text(), /help-quick-links/)
  for (const path of ['/r/ABC123/pricing', '/s/ABC123/pricing']) assert.doesNotMatch(await (await s.get(path)).text(), /代充价格表|pricing-v1\.css/)
  assert.doesNotMatch(await scopedHelp.text(), /href="\/pricing"/)
})

test('IndexNow ownership file exists only with a valid configured key on the main store', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const key = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
  assert.doesNotMatch(await (await s.get('/' + key + '.txt')).text(), new RegExp('^' + key + '$'))
  s.env.INDEXNOW_KEY = key
  const response = await s.get('/' + key + '.txt')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Content-Type')!, /text\/plain/)
  assert.match(response.headers.get('X-Robots-Tag')!, /noindex/)
  assert.equal(await response.text(), key)
  assert.equal(await (await s.get('/' + key + '.txt', 'HEAD')).text(), '')
  assert.notEqual(await (await s.get('/wrongkey123.txt')).text(), key)
  assert.notEqual(await (await s.get('/r/ABC123/' + key + '.txt')).text(), key)
  s.env.INDEXNOW_KEY = 'bad key!'
  assert.notEqual(await (await s.get('/bad key!.txt')).text(), 'bad key!')
})

test('blog links appear only on the main store and only when a valid blog origin is configured', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const partner = await s.agent('Scoped Shop')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  s.env.PARTNER_PRODUCT_IDS = 'chatgpt,codex-credits'
  const pages = ['/', '/help/', '/help/plus-vs-pro', '/help/invoice', '/pricing', '/llms.txt']
  for (const path of pages) assert.doesNotMatch(await (await s.get(path)).text(), /blog\.example\.invalid|教程笔记|延伸教程/, path)

  s.env.STOREFRONT_BLOG_ORIGIN = 'https://blog.example.invalid'
  s.env.STOREFRONT_BLOG_GUIDES = JSON.stringify({
    'plus-vs-pro': ['/posts/choose-plan', '套餐 <怎样> 选'],
    invoice: ['//evil.example.invalid/x', '外部地址'],
    'after-sales': ['/posts/support', ''],
    'no-such-article': ['/posts/x', '不存在的文章'],
  })
  assert.match(await (await s.get('/help/')).text(), /<a href="https:\/\/blog\.example\.invalid\/">看教程笔记<\/a>/)
  const article = await (await s.get('/help/plus-vs-pro')).text()
  assert.match(article, /延伸教程<\/h2><ul><li><a href="https:\/\/blog\.example\.invalid\/posts\/choose-plan">套餐 &lt;怎样&gt; 选</)
  for (const path of ['/help/invoice', '/help/after-sales', '/help/order-recovery']) assert.doesNotMatch(await (await s.get(path)).text(), /延伸教程|blog\.example\.invalid/, path)
  assert.match(await (await s.get('/pricing')).text(), /<a href="https:\/\/blog\.example\.invalid\/">教程笔记<\/a>/)
  assert.match(await (await s.get('/llms.txt')).text(), /\[教程笔记\]\(https:\/\/blog\.example\.invalid\/\)/)
  const home = await (await s.get('/')).text()
  assert.match(home, /<html data-public-seo="true" data-public-origin="https:\/\/shop\.example\.invalid" data-public-blog="https:\/\/blog\.example\.invalid\/"/)
  assert.match(await (await s.get('/product/chatgpt')).text(), /data-public-blog="https:\/\/blog\.example\.invalid\/"/)
  assert.doesNotMatch(await (await s.get('/orders')).text(), /data-public-blog/)
  const organization = jsonLd(home).find(item => item['@type'] === 'Organization')
  assert.deepEqual(organization.sameAs, ['https://blog.example.invalid/'])
  for (const path of ['/r/ABC123/help/', '/s/ABC123/help/', '/r/ABC123/help/plus-vs-pro']) {
    const scoped = await s.get(path)
    assert.equal(scoped.status, 200, path)
    assert.doesNotMatch(await scoped.text(), /blog\.example\.invalid|教程笔记|延伸教程/, path)
  }
  for (const path of ['/r/ABC123', '/s/ABC123']) assert.doesNotMatch(await (await s.get(path)).text(), /data-public-blog|blog\.example\.invalid/, path)

  s.env.STOREFRONT_BLOG_GUIDES = '{not json'
  assert.match(await (await s.get('/help/')).text(), /看教程笔记/)
  assert.doesNotMatch(await (await s.get('/help/plus-vs-pro')).text(), /延伸教程/)
  for (const bad of ['http://blog.example.invalid', 'https://blog.example.invalid/path', 'javascript:alert(1)', 'not a url']) {
    s.env.STOREFRONT_BLOG_ORIGIN = bad
    for (const path of pages) assert.doesNotMatch(await (await s.get(path)).text(), /blog\.example\.invalid|教程笔记|延伸教程/, bad + ' ' + path)
  }
})

test('revised buying guides preserve canonical URLs and report their own review dates', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const guides = [
    { slug: 'plus-vs-pro', product: 'chatgpt', detail: 'Pro 200（本站 Pro 20X）', updated: '2027-01-01' },
    { slug: 'codex-credits', product: 'codex-credits', detail: '按重置前的点数缺口选规格', updated: '2027-01-01' },
  ]
  const sitemap = await (await s.get('/sitemap.xml')).text()
  for (const { slug, product, detail, updated } of guides) {
    const path = '/help/' + slug
    const res = await s.get(path)
    assert.equal(res.status, 200)
    const html = await res.text()
    assert.ok(html.includes(`<time datetime="${updated}">${updated}</time>`))
    assert.ok(html.includes('href="' + origin + path + '"'))
    assert.ok(html.includes('href="/product/' + product + '?from=help"'))
    assert.ok(html.includes(detail))
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc><lastmod>' + updated + '</lastmod>'))
  }
  assert.ok(sitemap.includes('<loc>' + origin + '/help/invoice</loc><lastmod>2026-11-24</lastmod>'))
})

test('subscription help has distinct canonical pages, official sources and current sitemap dates', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const sitemap = await (await s.get('/sitemap.xml')).text()
  const index = await (await s.get('/help/')).text()
  const guides = [
    'recharge-or-account', 'codex-credits', 'plus-vs-pro', 'renewal-before-expiry', 'completed-still-free',
    'codex-reset', 'codex-top-up-or-upgrade', 'seller-check', 'payment-declined', 'plus-to-pro',
    'duplicate-subscription', 'plus-rmb-price',
  ]
  assert.ok(sitemap.includes('<loc>' + origin + '/help/</loc><lastmod>2027-01-02</lastmod>'))
  for (const slug of guides) {
    const path = '/help/' + slug
    assert.ok(index.includes('href="' + path + '"'), slug)
    const html = await (await s.get(path)).text()
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'), slug)
    assert.match(html, /id="help-article-sources"/, slug)
    const updated = ['plus-to-pro', 'codex-top-up-or-upgrade'].includes(slug) ? '2027-01-02' : ['codex-credits', 'plus-vs-pro'].includes(slug) ? '2027-01-01' : '2026-12-27'
    assert.equal(sitemap.split('<loc>' + origin + path + '</loc><lastmod>' + updated + '</lastmod>').length, 2, slug)
  }
})

test('buying and billing checklists render as accessible tables and keep the current shop', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const partner = await s.agent('Guides')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  const checklists = [
    ['codex-credits', 'codex-reset', '缺口超过当前最大规格'],
    ['codex-top-up-or-upgrade', 'codex-credits', '周额度恢复日期'],
    ['plus-rmb-price', 'duplicate-subscription', '银行最终入账'],
    ['plus-to-pro', 'renewal-before-expiry', '旧套餐抵扣'],
    ['seller-check', 'order-recovery', '凭证和报销'],
  ]
  for (const [slug, next, detail] of checklists) {
    const target = publicArticles.find(item => item.slug === next)!
    for (const base of ['', '/r/ABC123', '/s/ABC123']) {
      const response = await s.get(base + '/help/' + slug)
      assert.equal(response.status, 200)
      const html = await response.text()
      const table = html.match(/<table class="help-checklist" aria-label="[^"]+">([^]*?)<\/table>/)?.[1]
      assert.ok(table && table.includes(detail), slug)
      assert.equal(table.match(/<th scope="col">/g)?.length, 2)
      assert.equal(table.match(/<th scope="row">/g)?.length, slug === 'codex-credits' ? 5 : 4)
      assert.ok(html.includes(`href="${base}/help/${next}">${target.title}</a>`), slug)
      if (base) assert.doesNotMatch(html, /href="\/(pricing|help\/|product\/)/)
      else assert.equal(jsonLd(html).find(data => data['@type'] === 'FAQPage').mainEntity[0].acceptedAnswer.text,
        publicArticles.find(item => item.slug === slug)!.answer)
    }
  }
})

test('robots.txt allows search and answer crawlers on public pages and opts out of model training', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const text = await (await s.get('/robots.txt')).text()
  const groups = text.split(/\n\n+/).filter(block => /User-agent:/.test(block))
  const groupFor = (agent: string) => groups.find(block => block.split('\n').includes('User-agent: ' + agent))
  for (const agent of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Perplexity-User', 'Claude-SearchBot', 'Claude-User', '*']) {
    const group = groupFor(agent)
    assert.ok(group, agent + ' must have a group')
    assert.match(group, /^Allow: \/$/m)
    // A named group replaces "*", so each one must keep every private path closed.
    for (const path of ['/api/', '/admin', '/orders', '/partner', '/join', '/r/', '/s/', '/__preview/']) assert.ok(group.split('\n').includes('Disallow: ' + path), agent + ' ' + path)
  }
  for (const agent of ['GPTBot', 'ClaudeBot', 'Applebot-Extended', 'CCBot']) {
    const group = groupFor(agent)
    assert.ok(group, agent + ' must have a group')
    assert.match(group, /^Disallow: \/$/m)
    assert.doesNotMatch(group, /^Allow:/m)
  }
  assert.equal(groups.filter(block => block.includes('User-agent: OAI-SearchBot')).length, 1)
  // Google-Extended also controls grounding in Gemini answers, so it must stay allowed (via "*").
  assert.equal(groupFor('Google-Extended'), undefined)
  assert.doesNotMatch(text, /does not affect search or AI answer/)
  assert.match(text, /Sitemap: https:\/\/shop.example.invalid\/sitemap.xml\n$/)
})

test('public pages share the default large image card', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const path of ['/', '/product/chatgpt', '/pricing', '/help/', '/help/plus-vs-pro']) {
    const html = await (await s.get(path)).text()
    assert.match(html, /property="og:image" content="https:\/\/shop\.example\.invalid\/images\/og-default\.png"/, path)
    assert.match(html, /name="twitter:card" content="summary_large_image"/, path)
  }
  const organization = jsonLd(await (await s.get('/')).text()).find(item => item['@type'] === 'Organization')
  assert.equal(organization.image, origin + '/images/og-default.png')
  const help = await (await s.get('/help/')).text()
  assert.match(help, /<title>ChatGPT 代充帮助中心：[^<]+<\/title>/)
  assert.match(help, /property="og:url" content="https:\/\/shop\.example\.invalid\/help\/"/)
  // Partner help keeps its short title and never receives main-store share tags.
  const partner = await s.agent('Scoped Shop')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  const scoped = await (await s.get('/r/ABC123/help/')).text()
  assert.match(scoped, /<h1>帮助中心<\/h1>/)
  assert.doesNotMatch(scoped, /og:image|ChatGPT 代充帮助中心/)
})

test('main help index shows the shop name with a cold or expired catalog', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const updateName = s.db.prepare('UPDATE platform_branding SET name=? WHERE id=1')
  updateName.run('冷缓存商店')
  const cold = await s.get('/help/')
  assert.equal(cold.status, 200)
  assert.match(await cold.text(), /<title>ChatGPT 代充帮助中心：付款、Session、到账与售后 · 冷缓存商店<\/title>/)

  assert.equal((await s.get('/')).status, 200)
  updateName.run('更新后的商店')
  const expiredAt = Date.now() + 16_000
  t.mock.method(Date, 'now', () => expiredAt)
  s.env.SEO_CATALOG_LIMITER.limit = async () => ({ success: false })
  const expired = await s.get('/help/')
  assert.equal(expired.status, 200)
  assert.match(await expired.text(), /<title>ChatGPT 代充帮助中心：付款、Session、到账与售后 · 更新后的商店<\/title>/)
})

test('main help articles use the public brand on a cold or expired catalog and prefer a warm catalog without reads', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  Object.assign(s.env, { STOREFRONT_SEO_BRAND_NAME: ' 甲 & 乙 ', MAIL_BRAND_NAME: '仅用于邮件' })
  s.db.prepare("UPDATE platform_branding SET name='当前店名' WHERE id=1").run()
  const prepare = t.mock.method(s.env.INTEREST_DB, 'prepare')
  async function check(name: string) {
    prepare.mock.resetCalls()
    const response = await s.get('/help/order-recovery')
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.ok(html.includes(' · ' + name + '</title>'))
    assert.ok(html.includes('property="og:site_name" content="' + name + '"'))
    assert.ok(html.includes('class="public-store-brand" href="/">' + name + '</a>'))
    assert.ok(html.includes('class="public-document-footer">' + name + ' · 独立服务商'))
    assert.doesNotMatch(html, /仅用于邮件/)
    assert.equal(prepare.mock.callCount(), 0)
  }
  await check('甲 &amp; 乙')
  assert.equal((await s.get('/')).status, 200)
  await check('当前店名')
  const expiredAt = Date.now() + 16_000
  t.mock.method(Date, 'now', () => expiredAt)
  await check('甲 &amp; 乙')
})

test('help articles stay available without a configured name or database', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.INTEREST_DB = { prepare() { throw new Error('PRIVATE FAILURE') }, batch() { throw new Error('write') } }
  const response = await s.get('/help/order-recovery')
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.ok(html.includes('class="public-store-brand" href="/">商店</a>'))
  assert.match(html, /下单邮箱/)
  assert.ok(html.includes('href="/orders">查看或找回订单'))
  assert.doesNotMatch(html, /PRIVATE FAILURE|public-seo-fallback/)
  Object.assign(s.env, { STOREFRONT_SEO_BRAND_NAME: '  ' })
  assert.equal(await (await s.get('/help/order-recovery')).text(), html)
})

test('home startup keeps purchase facts and product startup lists live prices', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=135000, enabled=1 WHERE id='pro-20x'").run()
  const home = await (await s.get('/')).text()
  const startup = home.match(/<div id="root">([^]*?)<\/main>/)?.[1] ?? ''
  assert.ok(startup, 'startup shell must render')
  assert.match(startup, /<h2 id="storefront-startup-facts-title">购买须知<\/h2>/)
  assert.doesNotMatch(startup, /3 分钟/)
  assert.match(startup, /在「我的订单」查看进度/)
  // The warranty line is the canonical text, exclusions included.
  for (const exclusion of ['封号', '多人共享', '反向代理', '违规使用', '主动拒付']) assert.ok(startup.includes(exclusion), exclusion)
  assert.match(startup, /30 天订阅质保/)
  assert.match(startup, /增值税普通发票/)
  assert.match(startup, /与 OpenAI 没有授权/)
  assert.match(startup, /<em>¥1,350<small>\/月<\/small><\/em>/)
  assert.doesNotMatch(startup, /正在加载商店|<table\b/)
  const product = await (await s.get('/product/chatgpt')).text()
  assert.match(product, /<li>[^<¥]*（官方 Pro 200） · ¥1350<\/li>/)
  assert.match(await (await s.get('/llms.txt')).text(), /（官方 Pro 200）：¥1350/)
})

test('startup HTML lists no Pro tiers while checkout is closed', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET enabled=1 WHERE id='pro-20x'").run()
  for (const key of ['ORDER_TESTING_ENABLED', 'PAYMENT_CHECKOUT_ENABLED', 'EMAIL_PRODUCTS_ENABLED', 'XGIFT_CHECKOUT_ENABLED', 'RECHARGE_CHECKOUT_ENABLED']) (s.env as Record<string, unknown>)[key] = 'false'
  const closed = await (await s.get('/product/chatgpt')).text()
  assert.equal(bootstrap(closed).checkoutEnabled, false)
  assert.doesNotMatch(closed, /官方 Pro 200）<\/li>/)
})

test('home startup facts omit the subscription warranty when ChatGPT subscriptions are not listed', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE platform_product_visibility SET hidden_product_ids=? WHERE id=1").run(JSON.stringify(['chatgpt']))
  const home = await (await s.get('/')).text()
  const startup = home.match(/<div id="root">([^]*?)<\/main>/)?.[1] ?? ''
  assert.doesNotMatch(startup, /href="\/product\/chatgpt"/, 'fixture must hide the ChatGPT subscription')
  assert.match(startup, /购买须知/)
  assert.doesNotMatch(startup, /30 天订阅质保/)
})

test('price list and search names share one official tier source', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET enabled=1 WHERE id IN ('plus','pro-20x')").run()
  const pricing = await (await s.get('/pricing')).text()
  assert.match(pricing, /<td>官方 Pro 200（\$200\/月）<\/td>/)
  assert.match(pricing, /<td>官方 Plus（\$20\/月）<\/td>/)
  const llms = await (await s.get('/llms.txt')).text()
  assert.match(llms, /（官方 Pro 200）：¥/)
  assert.doesNotMatch(llms, /Plus（官方 Plus）/, 'a spec already named after its official plan is not repeated')
})

test('Codex titles, share metadata and unit prices follow the available packs', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec(`UPDATE catalog_plans SET enabled=1, price_cents=CASE id WHEN 'codex-credits-250' THEN 9900 ELSE 19900 END
    WHERE id IN ('codex-credits-250','codex-credits-500');
    INSERT INTO catalog_plans(id,product_id,name,price_cents,enabled,updated_at) VALUES
      ('codex-credits-1000','codex-credits','1000 点',40000,1,0),
      ('codex-credits-150','codex-credits','150 点',6012,0,0)`)
  const read = async (path: string) => (await s.get(path)).text()
  const product = await read('/product/codex-credits')
  const title = product.match(/<title>(.*?)<\/title>/)?.[1]
  assert.ok(title?.startsWith('Codex 点数充值价格 · 250 / 500 / 1000 点 · '))
  assert.ok(product.includes(`property="og:title" content="${title}"`))
  assert.match(product, /<li>1000 点 · ¥400<\/li>/)
  const pricing = await read('/pricing')
  assert.match(pricing, /<th scope="col">每 100 点<\/th>/)
  for (const [points, unit] of [[250, '39.60'], [500, '39.80'], [1000, '40']]) {
    const row = pricing.split('<tr>').find(row => row.includes('#plan-codex-credits-' + points))
    assert.ok(row?.split('</tr>')[0].includes('¥' + unit + '</td>'), String(points))
  }
  assert.doesNotMatch(pricing, /#plan-codex-credits-150|¥40[.]08/)
  assert.doesNotMatch(pricing, /两份 (250|500) 点|比两份|拆单/)
  assert.match(pricing, /每 100 点.*不是单独售价/)
  const guide = await read('/help/codex-credits')
  assert.match(guide, /<title>Codex 点数包怎么选？按用量估算需要补多少点/)
  assert.doesNotMatch(guide, /两份 (250|500) 点|四份 250 点|500 点加 250 点/)
  assert.match(guide, /缺口就是 700 点/)
  assert.match(guide, /当前在售/)
  assert.match(pricing, /href="\/help\/codex-top-up-or-upgrade"/)

  s.db.exec("UPDATE catalog_plans SET enabled=(id='codex-credits-150') WHERE product_id='codex-credits'")
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 16000)
  assert.match(await read('/product/codex-credits'), /<title>Codex 点数充值价格 · 150 点 · /)
  const changed = await read('/pricing')
  assert.match(changed, /¥40[.]08<\/td>/)
  const changedGuide = await read('/help/codex-credits')
  assert.doesNotMatch(changedGuide.match(/<title>.*?<\/title>|<h1[^>]*>.*?<\/h1>|<meta property="og:title"[^>]+>/g)!.join(' '), /250|500|1000/)
  assert.ok(changedGuide.includes('按用量估算需要补多少点'))
  assert.doesNotMatch(changed, /两份 500 点|两份 250 点|#plan-codex-credits-1000/)
  assert.match(changed, /href="\/help\/codex-credits"/)
})

test('prices and comparisons use current enabled offers, including fractional prices', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec(`UPDATE catalog_plans SET enabled=1, price_cents=CASE id
    WHEN 'codex-credits-250' THEN 9900 WHEN 'codex-credits-500' THEN 19750
    WHEN 'plus' THEN 12345 WHEN 'pro-20x' THEN 120000 END
    WHERE id IN ('codex-credits-250','codex-credits-500','plus','pro-20x')`)
  const pricing = await (await s.get('/pricing')).text()
  assert.match(pricing, /#plan-codex-credits-500[^<]*<\/a><\/td><td class="pricing-price">¥197\.50<\/td><td class="pricing-price">¥39\.50<\/td>/)
  assert.doesNotMatch(pricing, /比两份|合计 ¥198/)
  assert.match(pricing, /比 Plus 多 ¥1076\.55/)
  assert.match(await (await s.get('/product/chatgpt')).text(), /<li>Plus · ¥123\.45<\/li>/)
})

test('search reporting keeps only source and canonical public path and fails open', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const events: unknown[] = []
  const env = { ...s.env, SEARCH_METRICS: { writeDataPoint(point: unknown) { events.push(point); throw new Error('unavailable') } } }
  const visit = (path: string, referer: string) => worker.fetch(new Request(origin + path, { headers: { referer } }), env)
  assert.equal((await visit('/pricing?email=private','https://chatgpt.com/c/private')).status, 200)
  await visit('/help/?q=private','https://chatgpt.com/')
  await visit('/orders','https://chatgpt.com/')
  await visit('/','https://fakegoogle.invalid/')
  await visit('/','https://chatgpt.com.example.com/')
  await visit('/help/invoice?utm_source=chatgpt.com','')
  assert.deepEqual(events, [
    { indexes: ['shop'], blobs: ['chatgpt.com','/pricing'] },
    { indexes: ['shop'], blobs: ['chatgpt-utm','/help/invoice'] },
  ])
})

test('illustrated guides render local screenshots, keyboard-accessible links and steps before JS', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const index = await (await s.get('/help/')).text()
  const sitemap = await (await s.get('/sitemap.xml')).text()
  const media = new Set<string>()
  let shots = 0, cards = 0
  const guides = publicArticles.filter(article => ['billing', 'login', 'usage'].includes(article.category))
  assert.equal(guides.length, 12)
  for (const article of guides) {
    const path = '/help/' + article.slug
    const html = await (await s.get(path)).text()
    assert.ok(index.includes('href="' + path + '"'))
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc><lastmod>' + article.updated + '</lastmod>'))
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'))
    assert.match(html, /id="help-article-sources"/)
    assert.match(html, /href="\/guide-illustrations.css"/)
    assert.doesNotMatch(html, /prodclub|图源|data:image/i)
    if (article.steps) {
      cards++
      assert.ok(html.includes('class="guide-steps"'))
      for (const item of article.steps.items) assert.ok(html.includes('<li>' + item + '</li>'))
    }
    for (const shot of html.matchAll(/<figure class="guide-shot">([^]*?)<\/figure>/g)) {
      const path = shot[1].match(/<img src="(\/images\/guides\/[a-z]+\.webp)" alt="[^"]+" width="\d+" height="\d+"/)?.[1]
      assert.ok(path)
      assert.ok(shot[1].includes('href="' + path + '"'))
      assert.match(shot[1], /<figcaption>[^<]+<\/figcaption>/)
      assert.equal(readFileSync(new URL('../public' + path, import.meta.url)).toString('ascii', 8, 12), 'WEBP')
      media.add(path)
      shots++
    }
  }
  assert.deepEqual([cards, shots, media.size], [8, 8, 6])
  const result = await (await s.get('/help/?q=' + encodeURIComponent('ChatGPT两步验证'))).text()
  assert.match(result, /<li data-help-article data-search="[^"]*"><a href="\/help\/chatgpt-2fa"/)
})

test('Codex tutorials expose searchable examples, topic links, local illustrations and article metadata', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const guides = publicArticles.filter(item => item.category.startsWith('codex-'))
  const hub = await (await s.get('/help/codex-start')).text()
  const images = new Set<string>()
  assert.equal(guides.length, 29)
  for (const key of ['slug', 'title', 'answer'] as const) {
    assert.equal(new Set(guides.map(item => item[key])).size, guides.length)
  }
  for (const guide of guides) {
    const path = '/help/' + guide.slug
    if (guide.slug !== 'codex-start') assert.ok(hub.includes('href="' + path + '"'), path)
    const html = await (await s.get(path)).text()
    assert.ok(guide.example?.code && guide.sources?.length && guide.steps?.items.length === 3)
    assert.ok(publicArticles.some(item => item.slug === guide.nextHelp), path)
    assert.match(html, /class="guide-example"/)
    assert.match(html, /<script src="\/guide-copy.js" defer>/)
    const data = jsonLd(html).find(item => item['@type'] === 'TechArticle')
    assert.equal(data.url, origin + path)
    assert.equal(data.headline, guide.title)
    assert.equal(data.description, guide.answer)
    for (const shot of data.image ?? []) {
      assert.ok(shot.startsWith(origin + '/images/guides/codex-'))
      const src = new URL(shot).pathname
      assert.ok(html.includes('src="' + src + '"'))
      assert.ok(readFileSync('public' + src).length > 0)
      images.add(src)
    }
  }
  assert.equal(images.size, 8)
})

test('public Pro labels distinguish shop aliases from official tiers without renaming stored plans', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const rows = [
    ['pro-5x', 'Pro 5×', 'Pro 10X', 'Pro 100', 699],
    ['pro-20x', 'Pro 10×', 'Pro 20X', 'Pro 200', 1200],
    ['pro-25x', 'Pro 25×', 'Pro 50X', 'Pro 500', 3350],
  ] as const
  for (const [id, old, , , price] of rows) {
    s.db.prepare('UPDATE catalog_plans SET name=?,enabled=1,price_cents=? WHERE id=?').run(old, price * 100, id)
  }
  const product = await (await s.get('/product/chatgpt')).text()
  const pricing = await (await s.get('/pricing')).text()
  const help = await (await s.get('/help/plus-vs-pro')).text()
  for (const [id, old, name, official, price] of rows) {
    assert.ok(product.includes(name + '（官方 ' + official + '） · ¥' + price), name)
    assert.ok(pricing.includes('#plan-' + id + '">' + name + ' ↗'), id)
    assert.ok(help.includes(official + '（本站 ' + name + '）'))
    assert.equal(bootstrap(product).plans.find((p: {id: string}) => p.id === id).name, old)
  }
  assert.ok(product.includes('旧订单'))
})

test('credit facts show only current public unit prices and explain variable usage without scripts', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec("UPDATE catalog_plans SET enabled=1,price_cents=CASE id WHEN 'codex-credits-250' THEN 9900 ELSE 19750 END WHERE id IN ('codex-credits-250','codex-credits-500')")
  const read = async () => (await (await s.get('/product/codex-credits')).text()).split('<main ')[1].split('</main>')[0]
  const html = await read()
  assert.ok(html.includes('250 点 · 每 100 点 ¥39.60'))
  assert.ok(html.includes('500 点 · 每 100 点 ¥39.50'))
  assert.ok(html.includes('API 余额') && html.includes('任务次数'))
  assert.ok(!html.includes('1000 点 · 每 100 点'))
  const closed = await fixture(); t.after(() => closed.db.close())
  closed.db.exec("UPDATE catalog_plans SET enabled=0 WHERE product_id='codex-credits'")
  const paused = await (await closed.get('/product/codex-credits')).text()
  assert.ok(!paused.includes('每 100 点 ¥'))
})

test('product reading links use only the validated public blog and stay on topic', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const read = async (id: string) => (await (await s.get('/product/' + id)).text()).split('<main ')[1].split('</main>')[0]
  assert.doesNotMatch(await read('chatgpt'), /\/posts\//)
  s.env.STOREFRONT_BLOG_ORIGIN = 'https://blog.example.invalid'
  const chat = await read('chatgpt')
  const credits = await read('codex-credits')
  assert.ok(chat.includes('href="https://blog.example.invalid/posts/choose-chatgpt-plan"'))
  assert.ok(credits.includes('href="https://blog.example.invalid/posts/codex-credit-duration"'))
  assert.ok(credits.includes('href="https://blog.example.invalid/posts/subscription-or-api"'))
  assert.doesNotMatch(chat, /posts\/codex-credit-duration/)
  s.env.STOREFRONT_BLOG_ORIGIN = 'https://bad.example/path'
  assert.doesNotMatch(await read('codex-credits'), /\/posts\//)
})

test('purchase decision guides link to the original detail with its plan selected', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const up = await (await s.get('/help/plus-to-pro')).text()
  const compare = await (await s.get('/help/codex-top-up-or-upgrade')).text()
  for (const id of ['pro-5x', 'pro-20x', 'pro-25x']) assert.ok(up.includes('/product/chatgpt?from=help#plan-' + id))
  for (const size of [250, 500]) assert.ok(compare.includes('/product/codex-credits?from=help#plan-codex-credits-' + size))
  assert.ok(compare.includes('/product/chatgpt?from=help#plan-pro-5x'))
  const extraPack = '/product/codex-credits?from=help#plan-codex-credits-1000'
  assert.ok(!compare.includes(extraPack))
  s.db.exec("INSERT INTO catalog_plans(id,product_id,name,price_cents,enabled,updated_at) VALUES ('codex-credits-1000','codex-credits','1000 点',40000,1,0)")
  await s.get('/pricing')
  assert.ok((await (await s.get('/help/codex-top-up-or-upgrade')).text()).includes(extraPack))
  s.db.exec("UPDATE catalog_plans SET enabled=0 WHERE id='codex-credits-1000'")
  await s.get('/pricing')
  assert.ok(!(await (await s.get('/help/codex-top-up-or-upgrade')).text()).includes(extraPack))
})

test('shop guide choices reflect that shop catalog and platform visibility', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const partner = await s.agent('Guide choices')
  s.env.PARTNER_PRODUCT_IDS = 'chatgpt,codex-credits'
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  s.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,'pro-5x',69900,70000)").run(partner.id)
  const path = '/s/ABC123/help/plus-to-pro'
  const link = '/s/ABC123/product/chatgpt?from=help#plan-'
  const html = await (await s.get(path)).text()
  assert.ok(html.includes(link + 'pro-5x'))
  assert.ok(!html.includes(link + 'pro-20x'))
  s.db.exec("UPDATE platform_product_visibility SET hidden_product_ids='[\"chatgpt\"]' WHERE id=1")
  assert.ok(!(await (await s.get(path)).text()).includes(link))
})

test('original product headings and metadata reflect current eligible offers and buying decisions', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec("UPDATE catalog_plans SET enabled=1,price_cents=12345 WHERE id='codex-credits-250'; UPDATE catalog_plans SET enabled=0 WHERE id='codex-credits-500'")
  const html = async (id: string) => (await (await s.get('/product/' + id)).text())
  let page = await html('chatgpt')
  assert.match(page, /class="tier-benefits"/)
  assert.match(page, /权益适用条件与官方说明/)
  assert.match(page, /Instant 纯文字对话不占共享额度/)
  assert.match(page, /<h1[^>]*>ChatGPT Plus 与 Pro 档位怎么选<\/h1>/)
  const description = (doc: string) => doc.match(/<meta name="description" content="([^"]*)"/)![1]
  assert.match(description(page), /Pro 10X/)
  assert.match(description(page), /续费/)
  page = await html('codex-credits')
  assert.doesNotMatch(page, /class="tier-benefits"/)
  assert.match(page, /<h1[^>]*>Codex 点数包价格与选购<\/h1>/)
  assert.match(description(page), /250 点 ¥123\.45/)
  assert.doesNotMatch(description(page), /500 点|1000 点/)
  assert.match(description(page), /余额/)
  assert.equal(jsonLd(page).find(data => data['@type'] === 'Service').description, description(page))
  assert.ok(page.includes('property="og:description" content="' + description(page) + '"'))
  s.db.exec("UPDATE catalog_plans SET enabled=0 WHERE id='codex-credits-250'")
  assert.doesNotMatch(description(await html('codex-credits')), /¥|250 点/)
})
