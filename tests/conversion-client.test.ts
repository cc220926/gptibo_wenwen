import assert from 'node:assert/strict'
import test from 'node:test'
import { createConversionTracker, conversionSource } from '../src/lib/conversion-tracking.ts'
import { api } from '../src/lib/api.ts'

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
  const sent: Array<{ body: { visit: string; visitorId?: string; partner?: string; source: string; events: Array<{ id: string; kind: string; attempt?: string; round?: number }> }; init: RequestInit }> = []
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
