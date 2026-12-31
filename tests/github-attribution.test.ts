import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { customerFixture } from './customer-fixture.ts'
import worker from '../worker/storefront-entry.ts'
import { searchSource } from '../worker/search-traffic.ts'

const shop = 'https://shop.example.invalid'
const tagged = '?utm_source=github&utm_medium=referral&utm_campaign=codex_guide_zh&utm_content='
const subscription = tagged.replace('codex_guide_zh', 'chatgpt_subscription_guide')
const id = () => crypto.randomUUID()
const referrer = (host: string) => new URL('https://' + host).origin

test('GitHub entry labels are bounded, no-referrer works and unrelated traffic keeps its own source', () => {
  const source = (query: string, host = '') => {
    const referer = host ? referrer(host) : ''
    return searchSource(new Request(shop + '/pricing' + query, { headers: { referer } }))
  }
  assert.equal(source(tagged + 'calculator'), 'github-calculator')
  assert.equal(source(tagged + 'readme', 'github.com'), 'github-readme')
  assert.equal(source('?utm_source=github'), 'github')
  assert.equal(source('', 'gist.github.com'), 'github')
  assert.equal(source('', 'cc220926.github.io'), 'github')
  assert.equal(source(tagged + 'private-value'), 'github')
  assert.equal(source(tagged + 'readme', 'www.google.com'), 'google')
  assert.equal(source(tagged + 'calculator', new URL(shop).hostname), undefined)
  assert.equal(source('?utm_source=github&utm_content=calculator'), 'github')
  for (const host of ['fakegithub.com', 'github.com.evil.test', 'else.github.io']) {
    assert.equal(source('', host), undefined)
  }
})

async function setup(t: import('node:test').TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const tasks: Promise<unknown>[] = []
  const metrics: object[] = []
  const env = Object.assign(s.env, {
    STOREFRONT_SEO_ORIGIN: shop, ORDER_TESTING_ENABLED: 'false',
    SEO_CATALOG_LIMITER: s.env.INTEREST_LIMITER,
    ASSETS: { fetch: async () => new Response(readFileSync('index.html', 'utf8')) },
    SEARCH_METRICS: { writeDataPoint: (point: object) => metrics.push(point) },
  })
  const fetch = async (path: string, init?: RequestInit) => {
    const response = await worker.fetch(new Request(shop + path, init), env, { waitUntil: p => tasks.push(p) })
    await Promise.all(tasks.splice(0))
    return response
  }
  const document = (path: string, extra: Record<string,string> = {}) =>
    fetch(path, { headers: { 'sec-fetch-dest': 'document', ...extra } })
  return { ...s, env, document, fetch, metrics }
}

test('GitHub visits honor opt-outs, skip monitoring and staff and do not recount a same-entry reload', async t => {
  const s = await setup(t)
  const url = '/pricing' + tagged + 'readme'
  const skip = [{ dnt: '1' }, { 'sec-gpc': '1' }, { 'user-agent': 'OwnerSeoReview' },
    { 'user-agent': 'Googlebot' }, { cookie: s.admin }, { 'sec-fetch-dest': 'iframe' }]
  for (const headers of skip) {
    const response = await s.document(url, headers as Record<string,string>)
    assert.equal(response.headers.get('set-cookie'), null)
  }
  assert.equal(s.metrics.length, 0)
  const response = await s.document(url, { referer: referrer('github.com') })
  assert.match(response.headers.get('set-cookie')!, /^__Host-ymx_search=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1800; Secure$/)
  const other = await s.document('/pricing?utm_source=chatgpt')
  assert.match(other.headers.get('set-cookie')!, /SameSite=Strict/)
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await s.document(url, { cookie })).headers.get('set-cookie'), null)
  assert.equal(s.db.prepare('SELECT count(*) n FROM search_visits WHERE source LIKE \'github%\'').get()!.n, 1)
  const changed = await s.document('/price-history' + tagged + 'calculator', { cookie })
  assert.ok(changed.headers.get('set-cookie'))
  assert.notEqual(changed.headers.get('set-cookie')!.split(';')[0], cookie)
  s.db.exec('UPDATE search_visits SET started=1')
  assert.ok((await s.document(url, { cookie })).headers.has('set-cookie'))
})

for (const [path, content, funnel, channel = 'github', campaign = tagged] of [
  ['/pricing', 'readme-top-price', 'unknown', 'github', subscription],
  ['/help/after-sales', 'after-sales', 'unknown', 'github', subscription],
  ['/product/chatgpt', 'plus', 'github', 'github', subscription],
  ['/price-history', 'calculator-result-history&utm_term=subscription-example', 'unknown'],
  ['/product/chatgpt', 'calculator-result-plus&utm_term=subscription-top', 'github'],
  ['/pricing', 'calculator-price&utm_term=blog-budget', 'unknown'],
  ['/pricing', 'blog-budget', 'unknown'],
  ['/pricing', 'blog-apple-web-renewal', 'unknown', 'blog'],
  ['/price-history', 'calculator-result-history&utm_term=blog-pro-plan-workload', 'unknown'],
  ['/pricing', 'blog-budget', 'unknown', 'blog'],
  ['/price-history', 'calculator', 'unknown'],
  ['/price-history', 'calculator-history', 'unknown'],
  ['/pricing', 'readme-shop-price', 'unknown'],
  ['/product/chatgpt', 'calculator-result-plus', 'github'],
  ['/product/chatgpt', 'guide-start', 'github'],
]) test(`${channel} ${content} → ${path} → order → paid → partial refund stays linked to both reports`, async t => {
  const s = await setup(t)
  Object.assign(s.env, {
    RECHARGE_CHECKOUT_ENABLED: 'true', RECHARGE_PARTNER_ID: 'fixture-account', RECHARGE_KEY_ID: 'fixture-key',
    RECHARGE_CLIENT_SECRET: id(), RECHARGE_WEBHOOK_SECRET: id(), RECHARGE_NOTIFY_URL: shop + '/api/recharge/webhook',
    RECHARGE_PRODUCT_MAP: '{"plus":"fixture_plus"}',
  })
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'recharge.example.invalid')
    if (url.pathname === '/v1/products') return Response.json({ data: [{
      product_code: 'fixture_plus', supply_price: '110.00', currency: 'CNY', max_quantity: 1,
      available: true, delivery_modes: ['auto_recharge'],
    }] })
    if (url.pathname === '/v1/payment-methods') return Response.json({ data: [{ code: 'alipay' }] })
    throw new Error('Unexpected supplier request')
  })
  const page = await s.document(path + campaign.replace('github', channel) + content + '&ignored=private-value')
  assert.equal(page.status, 200)
  let cookie = page.headers.get('set-cookie')!.split(';')[0]
  const product = await s.document('/product/chatgpt', { cookie })
  assert.equal(product.headers.has('set-cookie'), false)
  const visit = id(), attempt = id()
  const offer = { product: 'chatgpt', plan: 'plus', cents: 13900 }
  const events = [{ id: id(), kind: 'product', ...offer }, { id: id(), kind: 'buy', ...offer, attempt },
    ...['open', 'form', 'verify_skipped', 'submit'].map(kind => ({ id: id(), kind, attempt, round: 1 }))]
  assert.equal((await s.request('/api/visitors', { visitorId: id(), path: '/product/chatgpt' }, cookie)).status, 200)
  assert.equal((await s.request('/api/conversions', { visit, source: funnel, events }, cookie)).status, 204)
  const client = await s.request('/api/orders/client', {})
  cookie += '; ' + client.headers.get('set-cookie')!.split(';')[0]
  const orderRequest = {
    method: 'POST', headers: { Origin: shop, Cookie: cookie, 'Content-Type': 'application/json',
      'X-Conversion-Visit': visit, 'X-Conversion-Attempt': attempt },
    body: JSON.stringify({ plan: 'plus', expectedPrice: offer.cents, email: 'buyer@example.test', key: id() }),
  }
  const created = await s.fetch('/api/orders', orderRequest)
  assert.equal(created.status, 201)
  const order = (await created.json()).order
  assert.equal((await s.fetch('/api/orders', orderRequest)).status, 200)
  const search = async () => (await (await s.request('/api/admin/search-report?days=7', undefined, s.admin)).json()).rows
  const prefix = campaign === subscription ? 'github-subscription-' : channel === 'github' ? 'github-' : ''
  const base = { source:prefix + content.replace('&utm_term=', ':'), visits:1, products:1, orders:1 }
  assert.deepEqual(await search(), [{ ...base, paid:0, buyers:0, gross:0, refunds:0 }])
  s.db.prepare("UPDATE orders SET payment_status='paid',status='session' WHERE id=?").run(order.id)
  s.db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES(?,?,'payment','payment-confirmed','session',1,?)`).run(id(), order.id, Date.now())
  const paid = { ...base, paid:1, buyers:1, gross:13900, refunds:0 }
  assert.deepEqual(await search(), [paid])
  s.db.prepare('UPDATE orders SET refunded_cents=2500 WHERE id=?').run(order.id)
  assert.deepEqual(await search(), [{ ...paid, refunds:2500 }])
  const report = await (await s.request('/api/admin/conversions?period=7&source=' + channel, undefined, s.admin)).json()
  assert.equal(report.current.paidOrders, 1)
  assert.equal(report.current.paid, 1)
  s.db.prepare('UPDATE orders SET is_test=1 WHERE id=?').run(order.id)
  assert.deepEqual(await search(), [{ ...base, orders:0, paid:0, buyers:0, gross:0, refunds:0 }])
  assert.doesNotMatch(JSON.stringify([s.metrics, report, await search()]), /private-value|buyer@example|utm_|ymx_search/)
})

test('only the approved GitHub guide slots cross the attribution boundary', () => {
  const classify = (slot: string, referer = '') =>
    searchSource(new Request(shop + '/pricing' + tagged + slot, { headers: { referer } }))
  for (const name of [
    'readme-top-price', 'readme-top-history', 'readme-shop-price', 'readme-shop-history',
    'calculator-price', 'calculator-history', 'calculator-result-history', 'calculator-result-plus', 'calculator-result-pro-5x',
    'calculator-result-pro-20x', 'calculator-result-pro-25x', 'calculator-result-codex-credits-250',
    'calculator-result-codex-credits-500', 'guide-compare', 'guide-start', 'guide-limits',
    'guide-credits', 'guide-upgrade', 'guide-pro', 'guide-balance', 'guide-safety',
  ]) {
    assert.equal(classify(name), 'github-' + name)
    assert.equal(classify(name, referrer('github.com')), 'github-' + name)
    assert.equal(classify(name, referrer('www.google.com')), 'google')
    assert.equal(classify(name, shop), undefined)
  }
  for (const name of ['calculator-result-12345', 'readme-top-private', 'guide-unknown', 'constructor', '__proto__']) {
    assert.equal(classify(name), 'github')
  }
})

test('subscription guide accepts only its own slots and only calculator links carry a preceding slot', () => {
  const classify = (query: string, referer = '') =>
    searchSource(new Request(shop + '/pricing' + query, { headers: { referer } }))
  for (const slot of ['readme-top-price', 'readme-top-history', 'readme-shop-price', 'readme-shop-history',
    'plus', 'pro-5x', 'pro-20x', 'pro-25x', 'codex-credits-250', 'codex-credits-500',
    'after-sales', 'order-recovery', 'invoice']) {
    const expected = 'github-subscription-' + slot
    assert.equal(classify(subscription + slot), expected)
    assert.equal(classify(subscription + slot + '&utm_term=subscription-top', referrer('github.com')), expected)
    assert.equal(classify(subscription + slot, referrer('www.google.com')), 'google')
    assert.equal(classify(subscription + slot, referrer('else.github.io')), undefined)
    assert.equal(classify(subscription + slot, shop), undefined)
    assert.equal(classify(subscription + slot, referrer('blog.gptpay1688.com')), 'blog.gptpay1688.com')
    assert.equal(classify(subscription.replace('referral', 'other') + slot), 'github')
    assert.equal(classify(subscription.replace('github', 'blog') + slot), undefined)
  }
  for (const slot of ['__proto__', 'constructor', 'readme', 'guide-start', 'calculator-price', 'blog-budget', 'private-value']) {
    assert.equal(classify(subscription + slot), 'github')
  }
  assert.equal(classify(tagged + 'plus'), 'github')
  for (const term of ['subscription-top', 'subscription-example', 'subscription-tools']) {
    const query = tagged + 'calculator-result-plus&utm_term=' + term
    assert.equal(classify(query, referrer('cc220926.github.io')), 'github-calculator-result-plus:' + term)
    assert.equal(classify(query), 'github-calculator-result-plus:' + term)
    assert.equal(classify(tagged + 'readme-top-price&utm_term=' + term), 'github-readme-top-price')
  }
  assert.equal(classify(tagged + 'calculator-price&utm_term=subscription-secret'), 'github-calculator-price')
})

test('changing the link position on the same page starts a separate anonymous attribution', async t => {
  const s = await setup(t)
  const top = '/pricing' + tagged + 'readme-top-price'
  const later = '/pricing' + tagged + 'readme-shop-price'
  const cookie = (await s.document(top)).headers.get('set-cookie')!.split(';')[0]
  assert.equal((await s.document(top, { cookie })).headers.has('set-cookie'), false)
  assert.equal((await s.document(later, { cookie, 'sec-gpc': '1' })).headers.has('set-cookie'), false)
  assert.equal((await s.document(later, { cookie: s.admin })).headers.has('set-cookie'), false)
  assert.ok((await s.document(later, { cookie })).headers.has('set-cookie'))
  const newGuide = '/pricing' + subscription + 'readme-top-price'
  for (const headers of [{ dnt: '1' }, { 'sec-gpc': '1' }, { 'user-agent': 'Googlebot' }, { cookie: s.admin }]) {
    assert.equal((await s.document(newGuide, headers as Record<string,string>)).headers.has('set-cookie'), false)
  }
  const newCookie = (await s.document(newGuide, { cookie })).headers.get('set-cookie')!.split(';')[0]
  assert.notEqual(newCookie, cookie)
  assert.equal((await s.document(newGuide, { cookie: newCookie })).headers.has('set-cookie'), false)
  const rows = s.db.prepare('SELECT source FROM search_visits ORDER BY source').all()
  assert.deepEqual(rows.map(x => x.source), ['github-readme-shop-price', 'github-readme-top-price', 'github-subscription-readme-top-price'])
})

test('blog links and assisted calculator entries are bounded, including no-referrer landings', () => {
  const classify = (slot: string, from = 'github', referer = '') => {
    const url = shop + '/pricing' + tagged.replace('github', from) + slot
    return searchSource(new Request(url, { headers: { referer } }))
  }
  for (const from of ['blog', 'github']) {
    for (const slug of ['path','budget','duration','limits','usage','billing','tutorial',
      'home','topic-codex','topic-budget','topic-chatgpt',
      'pro-plan-workload','apple-web-renewal','subscription-seller-check','upgrade-plus-pro-bill',
      'plus-cost-rmb','choose-chatgpt-plan','chatgpt-subscription-steps','compare-ai-subscription-cost',
      'student-ai-budget','codex-cli-review','codex-first-project','codex-project-rules-and-handoff',
      'codex-best-skills-weekly-report','codex-obsidian-knowledge-base','ai-presentation-workflow','codex-video-production-workflow']) {
      const slot = 'blog-' + slug
      const expected = from === 'blog' ? slot : 'github-' + slot
      assert.equal(classify(slot, from), expected)
      assert.equal(classify(slot, from, referrer('blog.gptpay1688.com')), expected)
      assert.equal(classify(slot, from, referrer('www.google.com')), 'google')
      assert.equal(classify(slot, from, referrer('blog.gptpay1688.com.fake.invalid')), undefined)
    }
  }
  for (const term of ['readme-top','readme-example','readme-tools','pages-home','offline','guide-compare','blog-usage',
    'guide-plans','release','readme-faq','blog-codex-project-rules-and-handoff']) {
    assert.equal(classify('calculator-result-pro-5x&utm_term=' + term), 'github-calculator-result-pro-5x:' + term)
    assert.equal(classify('guide-pro&utm_term=' + term), 'github-guide-pro')
  }
  for (const term of ['__proto__','constructor','unknown','user@example.com']) {
    assert.equal(classify('calculator-price&utm_term=' + term), 'github-calculator-price')
    assert.equal(classify('blog-' + term, 'blog'), undefined)
  }
})

test('blog entries deduplicate reloads and respect privacy signals', async t => {
  const s = await setup(t)
  const url = '/pricing' + tagged.replace('github','blog') + 'blog-duration'
  assert.equal((await s.document(url, { dnt: '1' })).headers.has('set-cookie'), false)
  assert.equal((await s.document(url, { cookie: s.admin })).headers.has('set-cookie'), false)
  const marker = (await s.document(url)).headers.get('set-cookie')!
  assert.match(marker, /SameSite=Lax/)
  assert.equal((await s.document(url, { cookie: marker.split(';')[0] })).headers.has('set-cookie'), false)
  assert.equal(s.db.prepare('SELECT count(*) n FROM search_visits').get()!.n, 1)
})
