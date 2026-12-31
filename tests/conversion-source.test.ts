import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { type TestContext } from 'node:test'
import { conversionSource } from '../src/lib/conversion-tracking.ts'
import { recordConversions } from '../worker/conversion-events.ts'
import { randomToken } from '../worker/platform.ts'
import worker from '../worker/storefront-entry.ts'
import { customerFixture } from './customer-fixture.ts'

const origin = 'https://shop.example.invalid'
const id = () => crypto.randomUUID()

async function setup(t: TestContext) {
  const s = await customerFixture()
  t.after(() => s.db.close())
  const env = {
    ...s.env, ORDER_TESTING_ENABLED: 'false', STOREFRONT_SEO_ORIGIN: origin,
    SEO_CATALOG_LIMITER: s.env.INTEREST_LIMITER,
    ASSETS: { fetch: async () => new Response(readFileSync('index.html', 'utf8')) },
  }
  const sourceOf = (visit: string, shop = 'platform') =>
    s.db.prepare('SELECT source FROM conversion_visits WHERE visit=? AND shop=?').get(visit, shop)?.source
  const track = async (cookie: string, options: { visit?: string; source?: string; partner?: string; now?: number; headers?: Record<string,string> } = {}) => {
    const { visit = id(), source = 'unknown', partner, now, headers } = options
    const response = await recordConversions(new Request(origin + '/api/conversions', {
      method: 'POST', headers: { origin, cookie, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ visit, source, partner, events: [{ kind: 'visit', id: id() }] }),
    }), env, now)
    assert.equal(response.status, 204)
    return visit
  }
  const seed = (source: string, started: number, landing = '/pricing') => {
    const token = randomToken()
    s.db.prepare('INSERT INTO search_visits(id,source,landing,started) VALUES(?,?,?,?)').run(token, source, landing, started)
    return '__Host-ymx_search=' + token
  }
  return { ...s, env, sourceOf, track, seed }
}

test('search landing on a price or help document survives same-origin navigation to the storefront', async t => {
  const s = await setup(t)
  for (const [path, hostname, expected] of [
    ['/pricing', 'cn.bing.com', 'bing'],
    ['/help/plus-vs-pro', 'www.google.com', 'google'],
    ['/pricing?utm_source=github&utm_medium=referral&utm_campaign=codex_guide_zh&utm_content=readme', 'github.com', 'github'],
    ['/price-history?utm_source=github&utm_medium=referral&utm_campaign=codex_guide_zh&utm_content=calculator', 'cc220926.github.io', 'github'],
  ]) {
    const referrer = new URL('https://referrer.example.test/search?q=private')
    referrer.hostname = hostname
    const tasks: Promise<unknown>[] = []
    const response = await worker.fetch(new Request(origin + path, {
      headers: { 'sec-fetch-dest': 'document', referer: referrer.href },
    }), s.env, { waitUntil: task => tasks.push(task) })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
    const cookie = response.headers.get('Set-Cookie')!.split(';')[0]
    await Promise.all(tasks)
    const source = conversionSource('', origin + '/product/chatgpt')
    assert.equal(source, 'unknown')
    const visit = await s.track(cookie, { source })
    assert.equal(s.sourceOf(visit), expected)
    const row = s.db.prepare('SELECT * FROM conversion_visits WHERE visit=?').get(visit)!
    assert.equal(JSON.stringify(row).includes(cookie.split('=')[1]), false)
    assert.doesNotMatch(JSON.stringify(row), /private|https:|pricing|plus-vs-pro|price-history|utm_|readme|calculator/)
  }
})

test('main store merges GitHub landings on standalone documents without changing first-touch or cookie scope', async t => {
  const { db, agent, sourceOf, seed, track } = await setup(t)
  const now = Date.now()
  const source = conversionSource(origin + '/pricing', origin + '/product/chatgpt')
  assert.equal(source, 'unknown')
  for (const landing of ['/pricing', '/price-history', '/about', '/help/', '/help/codex-reset']) {
    for (const search of ['github', 'github-readme', 'github-calculator', 'github-calculator-price', 'github-readme-top-history',
      'github-guide-credits', 'github-blog-budget', 'github-calculator-result-plus:guide-start',
      'github-subscription-readme-shop-history', 'github-subscription-invoice', 'github-calculator-price:subscription-tools']) {
      const visit = await track(seed(search, now, landing), { source, now })
      assert.equal(sourceOf(visit), 'github', landing + ' ' + search)
      await track('', { visit, source: 'other', now })
      assert.equal(sourceOf(visit), 'github')
    }
  }
  const cookie = seed('github-calculator', now)
  assert.equal(sourceOf(await track(cookie, { source: 'google', now })), 'google')
  assert.equal(sourceOf(await track(cookie, { now: now + 30 * 60_000 })), 'unknown')
  for (const invalid of ['github-private', 'github-guide-compare:blog-home', 'github-calculator-price:fake',
    'github-subscription-private', 'github-subscription-plus:subscription-top', 'github-calculator-price:subscription-unknown',
    'github-calculator-price:blog-home:blog-budget', 'github-calculator-price:']) {
    assert.equal(sourceOf(await track(seed(invalid, now), { now })), 'unknown', invalid)
  }
  assert.equal(sourceOf(await track(seed('github-readme', now, '/'), { now })), 'unknown')
  const partner = await agent('分站')
  const { slug } = db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id) as { slug: string }
  assert.equal(sourceOf(await track(cookie, { partner: slug, now }), partner.id), 'unknown')
})

test('a fresh cookie from a storefront page cannot reattribute a later direct visit', async t => {
  const { sourceOf, seed, track } = await setup(t)
  const now = Date.now()
  for (const landing of ['/', '/product/chatgpt', '/orders', '/s/abc/help/', '/r/ABC123/pricing', '/help/private/path']) {
    assert.equal(sourceOf(await track(seed('bing.com', now, landing), { now })), 'unknown', landing)
  }
  for (const landing of ['/pricing', '/price-history', '/about', '/help/', '/help/plus-vs-pro']) {
    const visit = await track(seed('bing.com', now - 30 * 60_000 + 1, landing), { now })
    await track(seed('google', now), { visit, now })
    assert.equal(sourceOf(visit), 'bing', landing)
  }
})

test('only recognized, recent, same-store search sources can fill a missing first source', async t => {
  const { db, agent, sourceOf, seed, track } = await setup(t)
  const now = Date.now()
  for (const [search, expected] of [
    ['baidu.com', 'baidu'], ['blog.gptpay1688.com', 'blog'], ['blog-duration', 'blog'], ['chatgpt.com', 'chatgpt'],
    ['chat.openai.com', 'chatgpt'], ['chatgpt-utm', 'chatgpt'], ['perplexity.ai', 'other_ai'],
    ['duckduckgo.com', 'other'], ['unrecognized', 'unknown'],
  ]) assert.equal(sourceOf(await track(seed(search, now), { now })), expected)
  for (const cookie of ['', '__Host-ymx_search=bad', '__Host-ymx_search=' + randomToken(),
    seed('bing.com', now - 30 * 60_000), seed('bing.com', now + 1)]) {
    assert.equal(sourceOf(await track(cookie, { now })), 'unknown')
  }
  const cookie = seed('bing.com', now)
  const visit = await track(cookie, { source: 'social', now })
  await track(cookie, { visit, now })
  assert.equal(sourceOf(visit), 'social')
  const direct = await track('', { now })
  await track(cookie, { visit: direct, now })
  assert.equal(sourceOf(direct), 'unknown')
  const partner = await agent('分站')
  const { slug } = db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id) as { slug: string }
  await track(cookie, { visit, partner: slug, now })
  assert.equal(sourceOf(visit, partner.id), 'unknown')
  for (const headers of [{ DNT: '1' }, { 'Sec-GPC': '1' }]) {
    assert.equal(sourceOf(await track(cookie, { now, headers })), undefined)
  }
})
