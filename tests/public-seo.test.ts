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
  s.db.prepare("UPDATE platform_branding SET name='测试充电站',page_title='测试充电站',headline='AI 订阅与数字工具服务',description='服务说明' WHERE id=1").run()
  s.db.prepare("UPDATE catalog_plans SET price_cents=12345 WHERE id='plus'").run()
  const response = await s.get('/')
  assert.equal(response.status, 200)
  assert.doesNotMatch(response.headers.get('X-Robots-Tag') ?? '', /noindex/)
  const html = await response.text()
  assert.match(html, /<title>测试充电站<\/title>/)
  const catalog = bootstrap(html)
  assert.equal(catalog.platformBranding.headline, 'AI 订阅与数字工具服务')
  assert.match(html, /<h1[^>]*>AI 订阅与数字工具服务<\/h1>/)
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
    assert.match(indexHtml, /远山 &amp; 星河/)
    assert.ok(indexHtml.includes(`action="${base}/help/"`))
    for (const guide of publicArticles) {
      const res = await s.get(base + '/help/' + guide.slug)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('Set-Cookie'), null)
      assert.match(res.headers.get('X-Robots-Tag') ?? '', /noindex/)
      const html = await res.text()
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
  assert.deepEqual([...related.matchAll(/<a href="([^"]+)">/g)].map(match => match[1]), ['/help/codex-credits', '/help/open-plus-in-china', '/help/plus-vs-pro', '/help/pro-200-ultrafast', '/help/renewal-before-expiry', '/help/codex-top-up-or-upgrade', '/help/seller-check', '/help/plus-rmb-price'])
  assert.equal((related.match(/aria-hidden="true">›<\/span>/g) ?? []).length, 8)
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
    assert.match(html, /在原订单点「联系客服」，提供订单号。有报错的话，把提示原文一并发给客服。/, article.slug)
    const sameCategory = publicArticles.filter(item => item.category === article.category)
    const position = sameCategory.indexOf(article)
    const previous = sameCategory[position - 1]
    const next = sameCategory[position + 1]
    assert.equal(html.includes('rel="prev"'), Boolean(previous), article.slug)
    assert.equal(html.includes('rel="next"'), Boolean(next), article.slug)
    if (previous) assert.ok(html.includes(`rel="prev" href="/help/${previous.slug}"`), article.slug)
    if (next) assert.ok(html.includes(`rel="next" href="/help/${next.slug}"`), article.slug)
    assert.deepEqual([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]), ['/storefront-appearance.js'], article.slug)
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

test('SEO errors do not prevent the legacy app and do not expose internal failures', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.env.INTEREST_DB = { prepare() { throw new Error('PRIVATE DATABASE DETAIL') }, batch() { throw new Error('write') } }
  const r = await s.get('/')
  assert.equal(r.status, 200); assert.match(r.headers.get('X-Robots-Tag')!, /noindex/)
  assert.equal(await r.text(), template.replace('<html', `<html data-public-help="true" data-public-origin="${origin}"`))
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
    assert.equal(response.status, 200)
    assert.match(html, /data-public-help="true" data-public-origin="https:\/\/shop.example.invalid"/)
    assert.match(response.headers.get('X-Robots-Tag')!, /noindex/)
    assert.doesNotMatch(html, /data-public-seo|rel="canonical"/)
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
  assert.match(response.headers.get('X-Robots-Tag')!, /noindex/)
  assert.equal(await response.text(), template.replace('<html', `<html data-public-help="true" data-public-origin="${origin}"`))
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
  assert.match(productHtml, /<title>ChatGPT Plus \/ Pro 代充 · 支付宝付款 · /)
  const service = jsonLd(productHtml).find(item => item['@type'] === 'Service')
  assert.match(service.description, /付款后，在原订单的「连接你的账号」里提交完整的 Session/)
  assert.equal(service.provider['@id'], shop['@id'])
  assert.equal(service.provider.name, shop.name)
  assert.equal(service.brand, undefined)
  assert.ok(service.offers.some((offer: { name: string; price: string; priceCurrency: string }) => offer.name === 'Plus' && offer.price === '123.45' && offer.priceCurrency === 'CNY'))
  for (const offer of service.offers) {
    assert.equal(offer.seller['@id'], shop['@id'])
    assert.equal(offer.url, origin + '/product/chatgpt')
  }
  const credits = jsonLd(await (await s.get('/product/codex-credits')).text()).find(item => item['@type'] === 'Service')
  assert.match(credits.description, /付款后，在原订单的「连接你的账号」里提交完整的 Session/)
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
  assert.match(articleCopy(credentials), /Session\s*是[^。<]{0,20}登录凭据/)
  const regions = new URL(supportedRegionsSource.href)
  assert.equal(regions.hostname, 'help.openai.com')
  assert.match(regions.pathname, /^\/en\/articles\/7947663-/)
  for (const page of [pricing, summary, safety]) assert.ok(page.includes(regions.href), 'Link regional eligibility to OpenAI')
  for (const page of [pricing, summary, safety, support]) {
    assert.ok(/支持质保.{0,30}Plus \/ Pro/.test(page), 'Warranty is limited to eligible personal subscription plans')
    assert.ok(page.includes('充值成功') && page.includes('30 天') && page.includes('封号'))
  }
  const alipayGuide = await read('/help/open-plus-in-china')
  assert.match(alipayGuide, /class="help-article-answer">可以。[^<]*支付宝付款[^<]*人民币[^<]*不需要海外信用卡/)
  assert.match(articleCopy(alipayGuide), /已付款，核对结果/)
  assert.ok(alipayGuide.includes('href="/help/after-payment"'))
  assert.ok(alipayGuide.includes('href="/product/chatgpt"'))
  assert.ok(alipayGuide.includes('datetime="2026-12-27"'))
  const sellerGuide = await read('/help/seller-check')
  assert.match(articleCopy(sellerGuide), /自有账号开通.*仅续费.*我的订单/)
  assert.ok(sellerGuide.includes('href="/product/chatgpt"'))
  assert.match(articleCopy(sellerGuide), /付款方式不会改变 ChatGPT 的地区限制/)
  assert.match(articleCopy(sellerGuide), /中国大陆目前未列入 OpenAI 的支持地区/)
  assert.ok(sellerGuide.includes(regions.href))
  assert.match(articleCopy(credentials), /禁止共享登录凭据/)
  const terms = publicArticles.find(a => a.slug === 'account-credentials')?.sources?.find(source => {
    const url = new URL(source.href)
    return url.hostname === 'openai.com' && url.pathname === '/policies/terms-of-use/'
  })
  assert.ok(terms && credentials.includes(terms.href))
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
  assert.match(guide, /在原订单的「连接你的账号」里提交完整的 Session/)
  assert.match(guide, /Session 是登录凭据[^。]*访问[^。]*ChatGPT 账号/)
  assert.match(guide, /找客服查单要提供什么？\s*在原订单点「联系客服」，提供订单号[^。]*。[^。]*提示原文/)
})

test('paid top-up help distinguishes connecting the account from an order already processing', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  for (const path of ['/help/after-payment', '/help/recharge-in-progress']) {
    const guide = articleCopy(await (await s.get(path)).text())
    assert.match(guide, /连接[^。<]{0,5}账号/, path)
    assert.match(guide, /在原订单[^。]*提交完整的 Session/, path)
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
  const response = await s.get('/pricing')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('X-Robots-Tag')!, /^index/)
  const html = await response.text()
  assert.match(html, /<h1[^>]*>ChatGPT 订阅与 Codex 点数价格表<\/h1>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/shop\.example\.invalid\/pricing">/)
  assert.match(html, /<link rel="stylesheet" href="\/pricing-v1\.css">/)
  assert.match(html, /<td>Plus<\/td><td>官方 Plus（\$20\/月）<\/td><td class="pricing-price">¥123\.45<\/td>/)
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
  assert.match(failed.headers.get('X-Robots-Tag')!, /noindex/)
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
    { slug: 'plus-vs-pro', product: 'chatgpt', detail: '先看最近一周的使用量', updated: '2026-12-27' },
    { slug: 'codex-credits', product: 'codex-credits', detail: '250 点还是 500 点', updated: '2026-12-27' },
  ]
  const sitemap = await (await s.get('/sitemap.xml')).text()
  for (const { slug, product, detail, updated } of guides) {
    const path = '/help/' + slug
    const res = await s.get(path)
    assert.equal(res.status, 200)
    const html = await res.text()
    assert.ok(html.includes(`<time datetime="${updated}">${updated}</time>`))
    assert.ok(html.includes('href="' + origin + path + '"'))
    assert.ok(html.includes('href="/product/' + product + '"'))
    assert.ok(html.includes(detail))
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc><lastmod>' + updated + '</lastmod>'))
  }
  assert.ok(sitemap.includes('<loc>' + origin + '/help/order-recovery</loc><lastmod>2026-12-27</lastmod>'))
})

test('subscription help has distinct canonical pages, official sources and current sitemap dates', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const sitemap = await (await s.get('/sitemap.xml')).text()
  const index = await (await s.get('/help/')).text()
  const guides = [
    'recharge-or-account', 'codex-credits', 'plus-vs-pro', 'renewal-before-expiry', 'completed-still-free',
    'codex-reset', 'codex-top-up-or-upgrade', 'seller-check', 'payment-declined', 'plus-to-pro',
    'duplicate-subscription', 'plus-rmb-price',
    'pro-200-ultrafast', 'codex-api-billing', 'apple-login', 'after-sales', 'is-it-safe', 'invoice',
  ]
  assert.ok(sitemap.includes('<loc>' + origin + '/help/</loc><lastmod>2027-01-01</lastmod>'))
  for (const slug of guides) {
    const path = '/help/' + slug
    assert.ok(index.includes('href="' + path + '"'), slug)
    const html = await (await s.get(path)).text()
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'), slug)
    assert.match(html, /id="help-article-sources"/, slug)
    assert.equal(sitemap.split('<loc>' + origin + path + '</loc><lastmod>2026-12-27</lastmod>').length, 2, slug)
  }
})

test('ChatGPT guides are discoverable from the help center and sitemap with official references', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const index = await (await s.get('/help/')).text()
  const sitemap = await (await s.get('/sitemap.xml')).text()
  for (const group of ['login', 'billing', 'usage']) {
    assert.ok(index.includes('id="help-' + group + '"'), group)
    const articles = publicArticles.filter(article => article.category === group)
    assert.ok(articles.length > 0, group)
    for (const article of articles) {
      const path = '/help/' + article.slug
      assert.ok(index.includes('href="' + path + '"'), path)
      assert.equal(sitemap.split('<loc>' + origin + path + '</loc><lastmod>' + article.updated + '</lastmod>').length, 2, path)
      const html = await (await s.get(path)).text()
      assert.match(html, /id="help-article-sources"[^]*?href="https:\/\/help\.openai\.com\//, path)
      assert.ok(html.includes('datetime="' + article.updated + '"'), path)
      if (article.nextHelp) assert.ok(html.includes('href="/help/' + article.nextHelp + '"'), path)
    }
  }
})

test('help questions have distinct answers and follow-up links lead to existing guides without loops', () => {
  const bySlug = new Map(publicArticles.map(a => [a.slug, a]))
  assert.equal(bySlug.size, publicArticles.length)
  assert.equal(new Set(publicArticles.map(a => a.title)).size, publicArticles.length)
  assert.equal(new Set(publicArticles.map(a => a.answer)).size, publicArticles.length)
  for (const article of publicArticles) {
    const seen = new Set([article.slug])
    let next = article.nextHelp
    while (next) {
      assert.ok(!seen.has(next), 'Circular nextHelp link to ' + next)
      seen.add(next)
      const guide = bySlug.get(next)
      assert.ok(guide, 'Missing nextHelp target ' + next)
      next = guide.nextHelp
    }
  }
})

test('help search finds buying, order and billing questions and the search snippet matches the answer', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const summary = await (await s.get('/llms.txt')).text()
  const queries = [
    ['ChatGPT两步验证', 'chatgpt-2fa', '已经登录的设备会保留会话'],
    ['2FA 换手机', 'chatgpt-authenticator-recovery', '一次性邮件恢复'],
    ['退出所有设备', 'chatgpt-active-sessions', '30 分钟'],
    ['Wrong authentication method', 'chatgpt-login', '隐私窗口'],
    ['收不到验证码', 'chatgpt-login-code', '最新一封'],
    ['关闭自动续费', 'chatgpt-cancel-subscription', 'Google Play'],
    ['苹果退款', 'chatgpt-refund', 'reportaproblem.apple.com'],
    ['不明扣款', 'chatgpt-unknown-charge', 'Billing history'],
    ['删除 记忆', 'chatgpt-memory', '自定义指令'],
    ['临时对话', 'chatgpt-temporary-chat', 'Unpersonalized'],
    ['项目指令', 'chatgpt-projects', '周报模板'],
    ['Network error', 'chatgpt-network-error', '停止生成'],
    ['Pro200 超快模式', 'pro-200-ultrafast', 'GPT-6.2 Sol Work'],
    ['Codex API账单', 'codex-api-billing', 'Responses API'],
    ['Codex Cloud 深度研究', 'plus-vs-pro', '工作区'],
    ['手动重置', 'codex-reset', '48 小时'],
    ['隐藏邮箱', 'apple-login', '转发地址'],
    ['电子收据', 'invoice', 'Google Play'],
    ['截图 打码', 'after-sales', '邮件标题'],
    ['邮箱找回订单', 'order-recovery', '验证并查看订单'],
    ['72小时', 'renewal-before-expiry', '北京时间'],
    ['取消保存', 'save-session', '30 天'],
    ['支付宝 海外信用卡', 'open-plus-in-china', '复制金额'],
    ['支付宝 地区限制', 'seller-check', '中国大陆'],
    ['提交待确认', 'retry-original-order', '核对原提交'],
    ['第一次 仅续费', 'seller-check', '购买须知'],
    ['Plus 人民币价格', 'plus-rmb-price', '实付金额'],
    ['Pro 10x 25x', 'plus-vs-pro', 'Pro 200'],
    ['Codex 250 点数包', 'codex-credits', '一次性点数包'],
    ['补点 月费', 'codex-top-up-or-upgrade', '当月的点数费'],
    ['会员失效 质保', 'is-it-safe', '30 天'],
    ['苹果账号代充', 'apple-login', '转发地址'],
    ['充值慢', 'recharge-in-progress', '刷新进度'],
    ['下单邮箱 Session', 'account-credentials', '充值目标账号'],
    ['待提交凭据 Session', 'after-payment', '连接你的账号'],
  ]
  for (const [query, slug, detail] of queries) {
    const path = '/help/' + slug
    const results = await (await s.get('/help/?q=' + encodeURIComponent(query))).text()
    const visible = [...results.matchAll(/<li data-help-article data-search="[^"]*"><a [^>]*href="([^"]+)"/g)]
    assert.ok(visible.some(match => match[1] === path), query)
    assert.ok((await (await s.get(path)).text()).includes(detail), slug)
  }
  for (const article of publicArticles) {
    const path = '/help/' + article.slug
    const html = await (await s.get(path)).text()
    assert.ok(summary.includes('[' + article.title + '](' + origin + path + ')'))
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'), article.slug)
    assert.doesNotMatch(articleCopy(html), /多数订单\s*3\s*分钟/, article.slug)
    assert.doesNotMatch(html, /(?:请勿|不要|别)[^。<]{0,35}(?:上传|发送|提供|发给)[^。<]{0,20}Session|(?:请勿|不要|别)把[^。<]{0,20}Session[^。<]{0,20}发|截图[^。<]{0,18}Session[^。<]{0,10}遮住|遮住\s*Session/i, article.slug)
    assert.ok(html.includes('<meta name="description" content="' + article.answer + '">'))
    assert.ok(html.includes('<meta property="og:description" content="' + article.answer + '">'))
    const question = jsonLd(html).find(item => item['@type'] === 'FAQPage').mainEntity[0]
    assert.equal(question.name, article.title)
    assert.equal(question.acceptedAnswer.text, article.answer)
  }
})

test('five buying and billing checklists render as accessible tables and keep the current shop', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const partner = await s.agent('Guides')
  s.db.prepare("UPDATE partners SET slug='ABC123' WHERE id=?").run(partner.id)
  const checklists = [
    ['codex-credits', 'codex-reset', '251 至 500 点'],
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
      assert.equal(table.match(/<th scope="row">/g)?.length, 4)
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

test('home startup keeps purchase facts and product startup lists live prices', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET price_cents=135000, enabled=1 WHERE id='pro-20x'").run()
  const home = await (await s.get('/')).text()
  const startup = home.match(/<div id="root">([^]*?)<\/main><\/div>/)?.[1] ?? ''
  assert.ok(startup, 'startup shell must render')
  assert.match(startup, /<h2 id="storefront-startup-facts-title">购买须知<\/h2>/)
  assert.match(startup, /多数订单 3 分钟内完成/)
  // The warranty line is the canonical text, exclusions included.
  for (const exclusion of ['封号', '多人共享', '反向代理', '违规使用', '主动拒付']) assert.ok(startup.includes(exclusion), exclusion)
  assert.match(startup, /30 天订阅质保/)
  assert.match(startup, /增值税普通发票/)
  assert.match(startup, /与 OpenAI 没有授权/)
  assert.doesNotMatch(startup, /¥|<table\b/, 'prices stay on /pricing, not in the loading view')
  // The loading status stays above the added facts.
  assert.ok(startup.indexOf('正在加载商店') < startup.indexOf('购买须知'))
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
  const startup = home.match(/<div id="root">([^]*?)<\/main><\/div>/)?.[1] ?? ''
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

test('prices and comparisons use current enabled offers, including fractional prices', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  s.db.exec(`UPDATE catalog_plans SET enabled=1, price_cents=CASE id
    WHEN 'codex-credits-250' THEN 9900 WHEN 'codex-credits-500' THEN 19750
    WHEN 'plus' THEN 12345 WHEN 'pro-20x' THEN 120000 END
    WHERE id IN ('codex-credits-250','codex-credits-500','plus','pro-20x')`)
  const pricing = await (await s.get('/pricing')).text()
  assert.match(pricing, /两份 250 点合计 ¥198。一份 500 点比两份 250 点便宜 ¥0\.50/)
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
