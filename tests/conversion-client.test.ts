import assert from 'node:assert/strict'
import test from 'node:test'
import { createConversionTracker, conversionOffer, conversionSource } from '../src/lib/conversion-tracking.ts'
import type { ConversionEvent } from '../shared/conversion.ts'
import { api, RequestError } from '../src/lib/api.ts'

const priorVisitorId = '69dc357d-9fb4-4c0d-956d-452d384f6203'
const product = { product: 'chatgpt', plan: 'plus', cents: 13800 }
const live = { enabled: true, testing: false }

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

function fixture() {
  let time = 65536
  const sent: Array<{ body: { visit: string; visitorId?: string; partner?: string; source: string; social?: unknown; events: ConversionEvent[] }; init: RequestInit }> = []
  const page = new EventTarget()
  const browser = {
    addEventListener: page.addEventListener.bind(page),
    document: { referrer: referringPage('www.bing.com') },
    location: new URL('https://shop.example.test/product/chatgpt?arbitrary=do-not-keep'),
    navigator: { doNotTrack: null as string | null, globalPrivacyControl: false, webdriver: false },
    localStorage: storage({ 'ymx-visitor-id': priorVisitorId }),
    sessionStorage: storage(),
    crypto,
    fetch: async (url: string, init: RequestInit) => {
      assert.equal(url, '/api/conversions')
      sent.push({ body: JSON.parse(String(init.body)), init })
      return new Response(null, { status: 204 })
    },
  }
  const create = () => createConversionTracker(browser, () => time)
  return { browser, create, page, sent, advance: (ms: number) => { time += ms } }
}

// Hostnames are test data only. The fixture never requests these URLs.
function referringPage(host: string) {
  const url = new URL('https://referrer.example.test/search?q=do-not-keep')
  url.hostname = host
  return url.href
}

test('source classification keeps only known categories, never full URLs', () => {
  const url = 'https://shop.example.test/product/chatgpt'
  for (const [host, source] of [
    ['cn.bing.com', 'bing'], ['www.google.co.uk', 'google'], ['blog.gptpay1688.com', 'blog'],
    ['www.perplexity.ai', 'other_ai'], ['www.threads.com', 'social'], ['www.threads.net', 'social'],
    ['www.bing.com.evil.test', 'other'],
  ]) assert.equal(conversionSource(referringPage(host), url), source)
  assert.equal(conversionSource('', url + '?utm_source=chatgpt.com'), 'chatgpt')
  assert.equal(conversionSource('', url + '?utm_source=private-input'), 'unknown')
  assert.equal(conversionSource('https://shop.example.test/', url), 'unknown')
})

test('GitHub referrers and guide links produce one anonymous source without overriding search or internal navigation', () => {
  const url = 'https://shop.example.test/product/codex-credits'
  const tagged = url + '?utm_source=github&utm_medium=referral&utm_campaign=codex_guide_zh&utm_content='
  for (const host of ['github.com', 'gist.github.com']) {
    assert.equal(conversionSource(referringPage(host), url), 'github')
  }
  assert.equal(conversionSource('', url + '?utm_source=github'), 'github')
  assert.equal(conversionSource('', tagged + 'calculator'), 'github')
  const subscription = tagged.replace('codex_guide_zh', 'chatgpt_subscription_guide') + 'codex-credits-250'
  assert.equal(conversionSource('', subscription), 'github')
  assert.equal(conversionSource(referringPage('www.google.com'), subscription), 'google')
  assert.equal(conversionSource(referringPage('cc220926.github.io'), tagged + 'calculator-result-plus&utm_term=subscription-top'), 'github')
  const blog = referringPage('blog.gptpay1688.com')
  assert.equal(conversionSource(blog, tagged + 'blog-tutorial'), 'github')
  assert.equal(conversionSource(blog, tagged + 'calculator-price'), 'blog')
  const blogLink = tagged.replace('github', 'blog')
  assert.equal(conversionSource('', blogLink + 'blog-tutorial'), 'blog')
  assert.equal(conversionSource('', blogLink + 'blog-unknown'), 'unknown')
  assert.equal(conversionSource(referringPage('unrelated.test'), blogLink + 'blog-tutorial'), 'other')
  assert.equal(conversionSource('', tagged + 'calculator-result-plus&utm_term=blog-budget'), 'github')
  assert.equal(conversionSource(referringPage('google.com'), tagged + 'blog-tutorial'), 'google')
  assert.equal(conversionSource(referringPage('cc220926.github.io'), tagged + 'readme'), 'github')
  assert.equal(conversionSource(referringPage('www.google.com'), tagged + 'readme'), 'google')
  assert.equal(conversionSource('https://shop.example.test/pricing', tagged + 'calculator'), 'unknown')
  for (const host of ['notgithub.com', 'github.com.evil.test', 'someone-else.github.io']) {
    assert.equal(conversionSource(referringPage(host), url), 'other')
    assert.equal(conversionSource(referringPage(host), tagged + 'readme'), 'other')
  }
  assert.equal(conversionSource('', url + '?utm_content=calculator'), 'unknown')

  const { browser, create, sent } = fixture()
  browser.document.referrer = referringPage('github.com')
  browser.location.href = tagged + 'readme&arbitrary=do-not-keep'
  const tracker = create()
  tracker.event(live, { kind: 'visit' })
  tracker.flush()
  assert.equal(sent[0]!.body.source, 'github')
  browser.document.referrer = referringPage('www.bing.com')
  browser.location.href = url
  const restored = create()
  restored.event(live, { kind: 'product', ...product })
  restored.flush()
  assert.equal(sent[1]!.body.visit, sent[0]!.body.visit)
  assert.equal(sent[1]!.body.source, 'github')
  assert.doesNotMatch(JSON.stringify(sent[0]!.body), /readme|utm_|github\.com|do-not-keep/)
})

test('a visit survives a reload per shop, expires after 30 idle minutes, and retains its original source', () => {
  const f = fixture(), first = f.create()
  first.event(live, { ...product, kind: 'product' })
  first.flush()
  assert.deepEqual(f.sent[0]!.body.events.map(e => e.kind), ['visit', 'product'])
  const firstVisit = f.sent[0]!.body.visit
  assert.equal(f.sent[0]!.body.visitorId, priorVisitorId)
  assert.equal(f.sent[0]!.body.source, 'bing')
  f.advance(29 * 60_000)
  f.browser.document.referrer = 'https://shop.example.test/'
  const restored = f.create()
  restored.event(live, { ...product, kind: 'plan' })
  restored.event({ ...live, partner: 'ABC123' }, { ...product, kind: 'product' })
  restored.flush()
  assert.equal(f.sent[1]!.body.visit, firstVisit)
  assert.equal(f.sent[1]!.body.source, 'bing')
  assert.deepEqual(f.sent[1]!.body.events.map(e => e.kind), ['plan'])
  assert.notEqual(f.sent[2]!.body.visit, firstVisit)
  assert.equal(f.sent[2]!.body.partner, 'ABC123')
  f.advance(30 * 60_000)
  restored.event(live, { kind: 'visit' })
  restored.flush()
  assert.notEqual(f.sent[3]!.body.visit, firstVisit)
  assert.equal(f.sent[3]!.body.source, 'unknown')
})

test('a purchase after 30 idle minutes records its still-displayed offer once in the new visit', () => {
  const f = fixture(), tracker = f.create()
  tracker.event(live, { kind: 'product', ...product })
  tracker.flush()
  f.advance(30 * 60_000)
  const attempt = tracker.begin(live, product)!
  attempt.record('open')
  tracker.begin(live, product)
  tracker.flush()
  const fresh = f.sent[1]!.body
  assert.notEqual(fresh.visit, f.sent[0]!.body.visit)
  assert.equal(fresh.visit, attempt.headers!['X-Conversion-Visit'])
  assert.deepEqual(fresh.events.map(e => e.kind), ['visit', 'product', 'buy', 'open', 'buy'])
  assert.deepEqual(fresh.events[1], { id: fresh.events[1]!.id, kind: 'product', ...product })
  assert.equal(fresh.events[2]!.attempt, attempt.headers!['X-Conversion-Attempt'])
})

test('a warm-up can start the new visit before checkout, without reviving an old attempt or stale price', () => {
  const f = fixture(), tracker = f.create(), partner = { ...live, partner: 'ABC123' }
  const offer = { product: 'custom-muse', plan: 'custom-100', cents: 4900 }
  tracker.event(partner, { kind: 'product', ...offer, cents: 3900 })
  tracker.event(partner, { kind: 'product', ...offer })
  const previous = tracker.begin(partner, offer)!
  tracker.flush()
  f.advance(31 * 60_000)
  tracker.event(partner, { kind: 'warm_start' })
  tracker.flush()
  previous.record('close')
  const current = tracker.begin(partner, offer)!
  tracker.flush()
  const fresh = f.sent[1]!.body
  assert.notEqual(fresh.visit, f.sent[0]!.body.visit)
  assert.equal(fresh.visit, current.headers!['X-Conversion-Visit'])
  assert.deepEqual(f.sent[2]!.body.events.map(e => e.kind), ['close'])
  assert.equal(f.sent[2]!.body.visit, f.sent[0]!.body.visit)
  const checkout = f.sent[3]!.body
  assert.equal(checkout.visit, fresh.visit)
  assert.equal(checkout.partner, partner.partner)
  assert.deepEqual(checkout.events.map(e => e.kind), ['product', 'buy'])
  assert.deepEqual(checkout.events[0], { id: checkout.events[0]!.id, kind: 'product', ...offer })
})

test('checkout does not invent a view across shops, different prices, selections or page loads', () => {
  const f = fixture(), tracker = f.create()
  tracker.event(live, { kind: 'product', ...product })
  tracker.flush()
  f.advance(31 * 60_000)
  tracker.begin({ ...live, partner: 'ABC123' }, product)
  tracker.begin(live, { ...product, cents: product.cents + 1 })
  tracker.begin(live, { ...product, plan: 'other' })
  tracker.begin(live, { ...product, product: 'other' })
  tracker.flush()
  const reload = f.create()
  reload.begin(live, product)
  reload.flush()
  assert.equal(f.sent.slice(1).flatMap(s => s.body.events).filter(e => e.kind === 'product').length, 0)
  tracker.event(live, { kind: 'plan', ...product })
  tracker.begin(live, product)
  tracker.flush()
  assert.deepEqual(f.sent.at(-1)!.body.events.map(e => e.kind), ['plan', 'buy'])
})

test('external SMS pages report the visible product without a hidden catalogue SKU or price', () => {
  const legacy = { id: 'codex-sms-once', product_id: 'codex-sms', price_cents: 1000 }
  const mapped = { id: 'custom-1', product_id: 'custom-supplier', supply_kind: 'codex-sms', price_cents: 1299 }
  for (const offer of [legacy, mapped]) {
    assert.deepEqual(conversionOffer(offer), { product: 'codex-sms' })
  }
  assert.deepEqual(conversionOffer({ product_id: 'chatgpt', id: 'plus', price_cents: 13800 }), product)
})

test('only scoped private-free events are sent in bounded batches; checkout headers carry visit and attempt only', () => {
  const f = fixture(), tracker = f.create()
  tracker.event(live, { ...product, kind: 'warm_start', email: 'private@example.test' } as never)
  tracker.event(live, { ...product, kind: 'warm_ok' })
  const attempt = tracker.begin(live, product)!
  attempt.record('open'); attempt.record('open'); attempt.record('form')
  const firstRound = attempt.round(), secondRound = attempt.round()
  attempt.record('verify_start', { round: firstRound })
  attempt.record('verify_interactive', { round: firstRound, provider: 'turnstile' })
  attempt.record('verify_ok', { round: firstRound, provider: 'turnstile' })
  attempt.record('verify_start', { round: secondRound })
  for (let i = 0; i < 25; i++) tracker.event(live, { ...product, kind: 'plan' })
  tracker.flush()
  assert.ok(f.sent.every(({ body, init }) => body.events.length <= 20 && init.keepalive === true && init.priority === 'low' && init.credentials === 'same-origin'))
  const events = f.sent.flatMap(({ body }) => body.events)
  assert.deepEqual(events.slice(0, 6).map(e => e.kind), ['visit', 'warm_start', 'warm_ok', 'buy', 'open', 'form'])
  assert.ok(events.slice(0, 3).every(e => e.attempt === undefined))
  assert.equal(attempt.headers['X-Conversion-Visit'], f.sent[0]!.body.visit)
  assert.equal(attempt.headers['X-Conversion-Attempt'], events[3]!.attempt)
  assert.equal(firstRound, 1)
  assert.equal(secondRound, 2)
  assert.ok(events.slice(3, 10).every(e => e.attempt === events[3]!.attempt))
  assert.equal(new Set(events.map(e => e.id)).size, events.length)
  assert.doesNotMatch(JSON.stringify(f.sent), /private@example|do-not-keep/)
  assert.notEqual(tracker.begin(live, product)!.headers['X-Conversion-Attempt'], attempt.headers['X-Conversion-Attempt'])
  tracker.flush()
})

test('privacy, test mode and automation suppress recording, with a localhost-only test override', () => {
  const f = fixture(), tracker = f.create()
  assert.equal(tracker.begin({ ...live, testing: true }, product), undefined)
  f.browser.navigator.webdriver = true
  f.browser.sessionStorage.setItem('conversion-test', '1')
  assert.equal(tracker.begin(live, product), undefined)
  f.browser.location = new URL('http://localhost:5173/product/chatgpt')
  assert.ok(tracker.begin({ ...live, testing: true }, product))
  f.browser.navigator.doNotTrack = '1'
  assert.equal(tracker.begin(live, product), undefined)
  tracker.flush()
  assert.deepEqual(f.sent, [])
  f.browser.navigator.doNotTrack = null
  f.browser.navigator.globalPrivacyControl = true
  assert.equal(tracker.begin(live, product), undefined)
})

test('blocked storage and failed analytics transport never prevent checkout', () => {
  const f = fixture()
  Object.defineProperty(f.browser, 'sessionStorage', { get() { throw Error('unavailable') } })
  Object.defineProperty(f.browser, 'localStorage', { get() { throw Error('unavailable') } })
  const tracker = f.create(), first = tracker.begin(live, product)!
  tracker.flush()
  assert.equal(f.sent[0]!.body.visitorId, undefined)
  assert.equal(tracker.begin(live, product)!.headers['X-Conversion-Visit'], first.headers['X-Conversion-Visit'])
  f.browser.fetch = () => { throw Error('transport unavailable') }
  assert.doesNotThrow(() => tracker.flush())
  f.browser.fetch = async () => { throw Error('transport unavailable') }
  tracker.event(live, { kind: 'product', ...product })
  assert.doesNotThrow(() => tracker.flush())
})

test('checkout and verification writes are deferred until the next analytics flush', () => {
  const f = fixture(), tracker = f.create()
  let writes = 0
  const original = f.browser.sessionStorage.setItem
  f.browser.sessionStorage.setItem = (key, value) => { writes++; original(key, value) }
  const attempt = tracker.begin(live, product)!
  const round = attempt.round()
  attempt.record('verify_start', { round })
  attempt.record('submit')
  assert.equal(writes, 0)
  f.page.dispatchEvent(new Event('pagehide'))
  assert.equal(writes, 1)
  assert.equal(f.sent.length, 1)
})

test('order attribution headers attach to new order requests without changing the request body', async t => {
  const f = fixture(), tracker = f.create(), attempt = tracker.begin(live, product)!
  const calls: RequestInit[] = []
  t.mock.method(globalThis, 'fetch', async (_path: string, init: RequestInit) => {
    calls.push(init)
    return Response.json({ ok: true })
  })
  const orderBody = { plan: 'plus', email: 'buyer@example.test', expectedPrice: 13800 }
  await api('/api/orders', orderBody, undefined, attempt.headers)
  await api('/api/orders', undefined, undefined, attempt.headers)
  await api('/api/orders/verification', { okay: true }, undefined, attempt.headers)
  assert.deepEqual(JSON.parse(String(calls[0]!.body)), orderBody)
  assert.equal(new Headers(calls[0]!.headers).get('X-Conversion-Attempt'), attempt.headers['X-Conversion-Attempt'])
  assert.equal(new Headers(calls[0]!.headers).get('X-Conversion-Visit'), attempt.headers['X-Conversion-Visit'])
  for (const init of calls.slice(1)) assert.equal(new Headers(init.headers).get('X-Conversion-Visit'), null)
  tracker.flush()
})

test('verification body timeouts preserve HTTP errors used for cookie recovery', async t => {
  const path = '/api/orders/verification?challenge=altcha'
  let status = 200
  t.mock.method(globalThis, 'fetch', async () => {
    const response = new Response(null, { status })
    response.json = async () => { throw new DOMException('Timed out', 'TimeoutError') }
    return response
  })
  await assert.rejects(api(path), { name: 'TimeoutError' })
  for (status of [401, 403, 503]) {
    await assert.rejects(api(path), error => error instanceof RequestError && error.status === status)
  }
})

test('social links distinguish platforms, keep the first post and send only bounded labels', () => {
  for (const [tag, platform] of Object.entries({
    threads: 'threads', xhs: 'xhs', xiaohongshu: 'xhs', X: 'x', twitter: 'x',
    wechat: 'wechat', weixin: 'wechat', wechat_channels: 'wechat_channels', shipinhao: 'wechat_channels',
    douyin: 'douyin', bilibili: 'bilibili', zhihu: 'zhihu', telegram: 'telegram',
  })) {
    const { browser, create, sent } = fixture()
    browser.document.referrer = ''
    browser.location.search = '?utm_source=' + tag + '&utm_medium=social&utm_campaign=codex&utm_content=post_01&email=private'
    const tracker = create()
    tracker.event(live, { kind: 'visit' })
    tracker.flush()
    browser.location.search = '?utm_source=x&utm_content=post_02'
    const next = create()
    next.event(live, { kind: 'product', ...product })
    next.flush()
    assert.equal(sent.length, 2)
    for (const { body } of sent) {
      assert.equal(body.source, 'social')
      assert.equal(body.visit, sent[0].body.visit)
      assert.deepEqual(body.social, { platform, medium: 'social', campaign: 'codex', content: 'post_01' })
      assert.doesNotMatch(JSON.stringify(body), /private|post_02|https:/)
    }
  }
})

test('social attribution ignores invalid labels and distinguishes WeChat Channels from WeChat', () => {
  for (const [host, search, expected] of [
    ['www.threads.net', '', { platform: 'threads' }],
    ['xhslink.com', '', { platform: 'xhs' }],
    ['t.co', '', { platform: 'x' }],
    ['mp.weixin.qq.com', '?utm_source=wechat_channels&utm_content=v3', { platform: 'wechat_channels', content: 'v3' }],
    ['mp.weixin.qq.com', '?utm_source=threads&utm_content=reshared', { platform: 'threads', content: 'reshared' }],
    ['mp.weixin.qq.com', '?utm_source=wechat&utm_medium=wechat_channels', { platform: 'wechat_channels', medium: 'wechat_channels' }],
    ['channels.weixin.qq.com', '', { platform: 'wechat_channels' }],
    ['mp.weixin.qq.com', '?utm_source=wechat&utm_medium=channels', { platform: 'wechat_channels', medium: 'channels' }],
    ['mp.weixin.qq.com', '?utm_campaign=a@b.test&utm_content=https://secret.invalid&utm_medium=' + 'z'.repeat(100), { platform: 'wechat' }],
    ['www.bing.com', '?utm_content=post_01', undefined],
  ] as const) {
    const { browser, create, sent } = fixture()
    browser.document.referrer = referringPage(host)
    browser.location.search = search
    const tracker = create()
    tracker.event(live, { kind: 'visit' })
    tracker.flush()
    assert.deepEqual(sent[0].body.social, expected)
  }
})

test('only a valid explicit social post overrides a known or same-site referrer on a new visit', () => {
  for (const [host, original] of [
    ['www.google.com', 'google'], ['www.bing.com', 'bing'], ['github.com', 'github'], ['shop.example.test', 'unknown'],
  ]) {
    const referrer = referringPage(host)
    const url = 'https://shop.example.test/?utm_source='
    for (const tag of ['threads', 'xhs', 'x', 'wechat', 'wechat_channels']) {
      const { browser, create, sent } = fixture()
      browser.document.referrer = referrer
      browser.location.search = '?utm_source=' + tag + '&utm_content=post_01'
      const tracker = create()
      tracker.event(live, { kind: 'visit' })
      tracker.flush()
      assert.equal(sent[0].body.source, 'social', host)
      assert.deepEqual(sent[0].body.social, { platform: tag, content: 'post_01' })
    }
    for (const query of ['threads', 'threads&utm_content=', 'threads&utm_content=user@example.test',
      'x&utm_content=' + 'a'.repeat(65), 'social&utm_content=p1', 'unknown&utm_content=p1']) {
      assert.equal(conversionSource(referrer, url + query), original)
    }
  }
})
