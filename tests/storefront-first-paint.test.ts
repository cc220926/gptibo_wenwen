import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { customerFixture } from './customer-fixture.ts'
import type { Env } from '../worker/platform.ts'
import { SMS_PURCHASE_URL } from '../shared/storefront-sales.ts'

const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
const worker = (await import('../' + config.main)).default
const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const origin = 'https://shop.example.invalid'

function storefrontEnv(env: Env) {
  return { ...env, STOREFRONT_SEO_ORIGIN: origin, SEO_CATALOG_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response(template, { headers: { 'Content-Type': 'text/html' } }) } }
}

function initialRoot(html: string) {
  const root = html.match(/<div id="root">([\s\S]*)<\/div>\s*<script/)?.[1]
  assert.ok(root, 'The initial HTML must retain the real application mount point')
  return root
}

function addServiceFixtures(s: Awaited<ReturnType<typeof customerFixture>>) {
  for (const [id, name] of [['a11', 'ChatGPT Plus 成品账号'], ['b22', 'MuseAI 成品账号']]) {
    s.db.prepare('INSERT INTO service_products(id,name,category) VALUES(?,?,?)').run(id, name, '账号')
    s.db.prepare('INSERT INTO catalog_plans(id,product_id,name,price_cents,delivery_type,updated_at) VALUES(?,?,?,1000,?,0)').run('custom-' + id, id, '内部测试规格', 'stock')
  }
}

test('home first paint uses the live harbor hero and subscription cards without a loading message', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  s.db.exec("UPDATE platform_branding SET headline='实际首页标题', description='实际首页简介' WHERE id=1")
  s.db.exec("UPDATE catalog_plans SET price_cents=12345,enabled=1 WHERE id='plus'")
  const html = await (await worker.fetch(new Request(origin + '/'), storefrontEnv(s.env))).text()
  const root = initialRoot(html)
  assert.match(root, /class="[^"]*harbor-home/)
  assert.match(root, /class="harbor-hero"/)
  assert.match(root, /<h1[^>]+>实际首页标题<\/h1>/)
  assert.match(root, /<p data-description>实际首页简介<\/p>/)
  assert.match(root, /href="\/product\/chatgpt#plan-plus"[^>]*>[\s\S]*?<em>¥123\.45<small>\/月<\/small><\/em>/)
  assert.doesNotMatch(root, /正在加载商店|role="status"/)
})

test('partner first paint keeps the harbor design and each shop catalog isolated and noindex', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const a = await s.agent('甲店'), b = await s.agent('乙店')
  const assign = s.db.prepare('UPDATE partners SET slug=? WHERE id=?')
  assign.run('ABC123', a.id); assign.run('demo-b', b.id)
  const quote = s.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,'plus',11111,?)")
  quote.run(a.id, 15678); quote.run(b.id, 23456)
  const brand = await s.request('/api/partner/branding', {
    name: '甲店 <新>', pageTitle: '甲站标题', description: '第一行\n第二行', logo: '', version: 0,
  }, a.cookie)
  assert.equal(brand.status, 200)
  const env = storefrontEnv(s.env)
  for (const [base, name, price, excluded] of [
    ['/r/ABC123', '甲店 &lt;新&gt;', '156.78', '234.56'],
    ['/s/demo-b', '乙店', '234.56', '156.78'],
  ]) {
    const response = await worker.fetch(new Request(origin + base + '?utm_source=fixture'), env)
    const html = await response.text()
    assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex, nofollow/)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.doesNotMatch(html, /rel="canonical"|storefront-public-catalog|11111|111\.11|正在加载商店/)
    const root = initialRoot(html)
    assert.ok(root.includes(`<h1 id="harbor-title">${name}</h1>`))
    assert.ok(root.includes(`href="${base}/product/chatgpt?utm_source=fixture#plan-plus"`))
    assert.ok(root.includes(`href="${base}/orders?utm_source=fixture"`))
    assert.ok(root.includes(`href="${base}/help/?utm_source=fixture"`))
    assert.ok(root.includes('¥' + price))
    assert.ok(!root.includes(excluded))
  }
  const denied = await worker.fetch(new Request(origin + '/r/ABC123'), {
    ...env, SEO_CATALOG_LIMITER: { limit: async () => ({ success: false }) },
  })
  assert.equal(denied.status, 200)
  assert.match(denied.headers.get('X-Robots-Tag') ?? '', /noindex/)
  assert.doesNotMatch(await denied.text(), /data-storefront-home|156\.78|234\.56/)
  const delayed = await worker.fetch(new Request(origin + '/r/ABC123'), {
    ...env, SEO_CATALOG_LIMITER: { limit: async () => {
      await new Promise(resolve => setTimeout(resolve, 900))
      return { success: true }
    } },
  })
  assert.match(await delayed.text(), /<h1 id="harbor-title">甲店 &lt;新&gt;<\/h1>/)
  s.db.prepare('UPDATE partners SET active=0 WHERE id=?').run(b.id)
  const inactive = await worker.fetch(new Request(origin + '/s/demo-b'), env)
  assert.doesNotMatch(await inactive.text(), /data-storefront-home|234\.56/)
})

test('Muse advertises its hero image before application scripts and catalog refreshes', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  addServiceFixtures(s)
  const env = storefrontEnv(s.env)
  const html = await (await worker.fetch(new Request(origin + '/product/muse'), env)).text()
  const head = html.split('</head>')[0]
  assert.match(head, /<link rel="preload" as="image" href="\/images\/muse-ai-promo\.svg"[^>]*fetchpriority="high"/)
  const artwork = readFileSync(new URL('../public/images/muse-ai-promo.svg', import.meta.url), 'utf8')
  assert.match(artwork, /viewBox="0 0 1200 900"/)
  for (const path of ['/', '/product/chatgpt', '/product/gpt-plus', '/product/codex-sms', '/product/unknown']) {
    const other = await (await worker.fetch(new Request(origin + path), env)).text()
    assert.doesNotMatch(other, /rel="preload" as="image" href="\/images\/muse-ai-promo\.svg"/, path)
  }
})

const pages = [
  { path: '/' },
  { path: '/product/chatgpt', title: 'ChatGPT Plus 与 Pro 档位怎么选', guide: 'plus-vs-pro', offer: 'Plus' },
  { path: '/product/codex-credits', title: 'Codex 点数包价格与选购', guide: 'codex-credits', offer: '250 点' },
  { path: '/product/codex-sms', title: 'Codex 接码', guide: 'codex-credits', summary: /本站缺货.*外站/ },
  { path: '/product/gpt-plus', title: 'ChatGPT Plus 成品账号', guide: 'recharge-or-account', summary: /90 元.*联系客服.*人工发货/ },
  { path: '/product/muse', title: 'MuseAI 成品账号', guide: 'after-payment', summary: /Muse.*账号资料/ },
]
for (const { path, title, guide, offer, summary } of pages) {
  test(`first paint at ${path} has a recoverable loading view, never a second product table`, async t => {
    const s = await customerFixture(); t.after(() => s.db.close())
    addServiceFixtures(s)
    s.db.exec("UPDATE catalog_plans SET enabled=1 WHERE id IN ('plus','codex-credits-250')")
    const env = storefrontEnv(s.env)
    const roots: string[] = []
    for (const agent of ['Mozilla/5.0', 'Googlebot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot']) {
      const response = await worker.fetch(new Request(origin + path, { headers: { 'User-Agent': agent } }), env)
      assert.equal(response.status, 200)
      const html = await response.text()
      const root = initialRoot(html)
      assert.doesNotMatch(root, /<table\b|public-seo-fallback|<th\b|>可选购<|>暂停售卖</, 'A visible product table before the application loads is a regression')
      assert.match(root, /data-storefront-startup/)
      if (title) {
        assert.match(root, /role="status"/)
        assert.deepEqual([...root.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map(match => match[1]), [title])
        assert.ok(root.includes('href="/help/' + guide + '"'))
        if (offer) assert.ok(root.includes('<li>' + offer + ' · ¥'))
        else assert.doesNotMatch(root, /¥/)
        if (summary) assert.match(root, summary)
        if (path === '/product/muse') {
          assert.match(root, /暂不可购/)
          assert.doesNotMatch(root, /内部测试规格/)
        }
        if (path === '/product/gpt-plus' || path === '/product/codex-sms') {
          assert.doesNotMatch(root, /暂不可购|内部测试规格|可选规格|CDK|自动交付/)
          assert.equal(root.includes(`href="${SMS_PURCHASE_URL}" target="_blank" rel="noopener noreferrer"`), path === '/product/codex-sms')
        }
      } else {
        assert.deepEqual([...root.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map(match => match[1]), ['给你的 AI 充个电'])
        assert.match(root, /id="home-directory-title">ChatGPT 订阅与 Codex 点数服务<\/h2>/)
        assert.doesNotMatch(root, /正在加载商店|role="status"/)
        assert.match(root, /ChatGPT 订阅[^。]*自己的账号/)
        assert.match(root, /Codex 点数包[^。]*一次性[^。]*用量/)
        assert.match(root, /独立.*服务/)
        assert.match(root, /href="\/help\/after-sales"/)
        for (const page of pages.slice(1)) assert.ok(root.includes('href="' + page.path + '"'), page.path)
        assert.match(root, /Codex 接码<\/a>（本站缺货，可前往外站）/)
        assert.match(root, /ChatGPT Plus 成品账号<\/a>（联系客服购买，人工发货）/)
      }
      assert.doesNotMatch(root, /<form\b|<button\b(?![^>]*\bdisabled\b)/)
      assert.match(root, /href=""[^>]*>重新加载<\/a>/, 'Reload works even when the application script fails')
      assert.match(root, /href="\/help\/"/)
      assert.match(root, /<a href="\/pricing">价格表<\/a>/, 'Crawlers can reach the server-rendered price list from the loading view')
      assert.match(root, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/)
      assert.doesNotMatch(root, /<script\b|on(?:click|load|error)=|style="[^"]*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i)
      assert.match(html, /rel="canonical"/)
      assert.match(html, /<script type="module" src="\/src\/main.tsx"/)
      roots.push(root)
    }
    assert.equal(new Set(roots).size, 1, 'People and crawlers must receive the same loading view')
  })
}

test('first paint only names enabled specs and escapes catalog text', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  s.db.prepare("UPDATE catalog_plans SET name=?,enabled=1 WHERE id='codex-credits-250'").run('250 <img onerror="bad"> 点')
  s.db.prepare("UPDATE catalog_plans SET name=?,enabled=0 WHERE id='codex-credits-500'").run('未开放的测试规格')
  const env = storefrontEnv(s.env)
  const html = await (await worker.fetch(new Request(origin + '/product/codex-credits'), env)).text()
  const root = initialRoot(html)
  assert.ok(root.includes('<li>250 &lt;img onerror=&quot;bad&quot;&gt; 点 · ¥'))
  assert.doesNotMatch(root, /<img\b|未开放的测试规格/)
})

for (const [hidden, heading, excluded] of [
  [['chatgpt'], 'Codex 点数服务', 'ChatGPT 订阅'],
  [['codex-credits'], 'ChatGPT 订阅服务', 'Codex 点数'],
  [['chatgpt','codex-credits'], '数字商品与服务', 'ChatGPT 订阅|Codex 点数'],
] as const) {
  test('homepage describes only listed services when hiding ' + hidden.join(', '), async t => {
    const s = await customerFixture(); t.after(() => s.db.close())
    s.db.prepare('UPDATE platform_product_visibility SET hidden_product_ids=? WHERE id=1').run(JSON.stringify(hidden))
    const root = initialRoot(await (await worker.fetch(new Request(origin + '/'), storefrontEnv(s.env))).text())
    assert.ok(root.includes('id="home-directory-title">' + heading + '</h2>'))
    assert.doesNotMatch(root, new RegExp(excluded))
    assert.match(root, /独立.*服务/)
  })
}

test('available stock does not turn a support-only account into an automatic checkout', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  addServiceFixtures(s)
  s.db.prepare('UPDATE service_products SET name=? WHERE id=?').run('ChatGPT Plus 成品账号 <测试>', 'a11')
  s.db.exec("INSERT INTO cdk_stock(id,plan,fingerprint,encrypted_value,created_at) VALUES('unit','custom-a11','test','test',0)")
  const env = storefrontEnv({ ...s.env, ORDER_TESTING_ENABLED: 'false', SERVICE_CHECKOUT_ENABLED: 'true',
    CDK_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), SERVICE_PAYMENT_PROVIDER: 'zpay', ZPAY_PID: 'TEST01', ZPAY_KEY: 'fixture-key-for-tests',
    MAIL_PUBLIC_ORIGIN: 'https://shop.example.test', PAYMENT_NOTIFY_ORIGIN: origin, RESEND_API_KEY: 'test', RESEND_FROM: 'Shop <shop@example.test>' })
  const get = async (path: string) => initialRoot(await (await worker.fetch(new Request(origin + path), env)).text())
  const home = await get('/')
  assert.match(home, /<a href="\/product\/gpt-plus">ChatGPT Plus 成品账号 &lt;测试&gt;<\/a>（联系客服购买，人工发货）<\/li>/)
  assert.match(home, /<a href="\/product\/muse">MuseAI 成品账号<\/a>（暂不可购买）/)
  const product = await get('/product/gpt-plus')
  assert.match(product, /ChatGPT Plus 成品账号 &lt;测试&gt;<\/h1>/)
  assert.match(product, /90 元.*联系客服.*人工发货/)
  assert.doesNotMatch(product, /<测试>|暂不可购|内部测试规格|自动交付/)
})

test('first paint omits hidden, delisted and upcoming products and stays off scoped or failed responses', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  addServiceFixtures(s)
  s.db.exec("UPDATE service_products SET hidden=1 WHERE id='a11'")
  s.db.exec("UPDATE catalog_plans SET delisted=1 WHERE id='custom-b22'")
  s.db.prepare('UPDATE platform_product_visibility SET hidden_product_ids=? WHERE id=1').run('["codex-sms"]')
  const env = storefrontEnv(s.env)
  const get = (path: string) => worker.fetch(new Request(origin + path), env)
  const home = initialRoot(await (await get('/')).text())
  assert.match(home, /href="\/product\/chatgpt"/)
  for (const id of ['gpt-plus', 'muse', 'codex-sms', 'claude']) {
    assert.ok(!home.includes('href="/product/' + id + '"'))
    assert.equal((await get('/product/' + id)).status, 404)
  }
  assert.doesNotMatch(home, /前往外站|客服购买|人工发货/)
  assert.equal((await get('/product/a11')).status, 404)
  for (const path of ['/r/ABC123', '/s/ABC123/product/gpt-plus']) {
    const scoped = await get(path)
    assert.match(scoped.headers.get('X-Robots-Tag')!, /noindex/)
    assert.doesNotMatch(await scoped.text(), /data-storefront-startup|storefront-startup-summary/)
  }
  const cold = storefrontEnv({ ...s.env, INTEREST_DB: { ...s.env.INTEREST_DB } })
  cold.SEO_CATALOG_LIMITER.limit = async () => ({ success: false })
  const failed = await worker.fetch(new Request(origin + '/'), cold)
  assert.equal(failed.headers.get('X-Robots-Tag'), 'index, follow')
  const fallback = await failed.text()
  assert.match(fallback, /data-storefront-startup/)
  assert.doesNotMatch(fallback, /href="\/product\/|storefront-public-catalog|¥/)
})

test('only compatible ChatGPT shells preload app styles and put public prices ahead of bootstrap data', async t => {
  const s = await customerFixture(); t.after(() => s.db.close())
  const env = storefrontEnv(s.env)
  const built = template.replace('</head>', '<style data-storefront-critical></style><link rel="stylesheet" crossorigin href="/assets/index-Ab123.css"></head>')
  env.ASSETS.fetch = async () => new Response(built)
  const get = async (path: string) => (await worker.fetch(new Request(origin + path), env)).text()
  const html = await get('/product/chatgpt')
  assert.match(html, /rel="preload" as="style" crossorigin href="\/assets\/index-Ab123.css" data-app-style/)
  assert.doesNotMatch(html, /storefront-startup\.css/)
  assert.match(html, /storefront-startup-offers[^]*storefront-public-catalog/)
  const home = await get('/')
  assert.doesNotMatch(home, /data-app-style/)
  assert.match(home, /rel="stylesheet" crossorigin/)
  env.ASSETS.fetch = async () => new Response(built.replace(' data-storefront-critical', ''))
  const legacy = await get('/product/chatgpt')
  assert.doesNotMatch(legacy, /data-app-style/)
  assert.match(legacy, /storefront-startup\.css/)
})
