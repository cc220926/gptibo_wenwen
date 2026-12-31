// Usage: node --import tsx scripts/test-mobile-conversion.mjs <build-dir> <output-dir> <baseline|candidate>
// Uses a local-only browser, an in-memory ALTCHA/analytics fixture, and simulated payments.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, devices } from 'playwright-core'

const [buildDir, outputDir, version] = process.argv.slice(2)
assert.ok(buildDir && outputDir && ['baseline', 'candidate'].includes(version),
  'Usage: node --import tsx scripts/test-mobile-conversion.mjs <build-dir> <output-dir> <baseline|candidate>')
const dist = path.resolve(buildDir)
const output = path.resolve(outputDir)
const html = await readFile(path.join(dist, 'index.html'), 'utf8')
const headers = await readFile(path.join(dist, '_headers'), 'utf8')
const csp = headers.match(/Content-Security-Policy: (.+)/)?.[1]
assert.ok(csp, 'the build has storefront CSP headers')
await mkdir(output, { recursive: true })

const origin = 'http://localhost:43939'
const fixtureOrigin = 'https://shop.example.invalid'
const provider = 'https://challenges.cloudflare.com'
const conversionPath = '/api/conversions'
// An allowed domain is needed for the form. All order and delivery calls are intercepted.
const email = 'mobile-conversion-local-fixture@qq.com'
const orderId = 'YMX-MOBILE-FIXTURE'
const proof = 'mobile-turnstile-fixture-proof'
const plans = [
  { id: 'plus', name: 'Plus', price_cents: 12850 },
  { id: 'pro-5x', name: 'Pro 5×', price_cents: 62300 },
].map(plan => ({ ...plan, product_id: 'chatgpt', enabled: 1, renewal_only: 0, version: 1 }))
const viewport = { width: 390, height: 844 }
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
})

const verificationSdk = `window.turnstile = {
  render(container, options) {
    window.fixtureWidgetCount = (window.fixtureWidgetCount ?? 0) + 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '通过模拟验证';
    button.style.cssText = 'min-height:44px;padding:0 12px;line-height:1.4;border:1px solid #788;display:block';
    button.addEventListener('click', () => {
      button.remove();
      options.callback('${proof}');
    });
    container.append(button);
    options['before-interactive-callback']?.();
    return 'fixture-widget';
  },
  remove() { document.querySelectorAll('.order-verification-widget button').forEach(button => {
    if (button.textContent === '通过模拟验证') button.remove();
  }); }
};`

function checkoutOrder(paid) {
  const now = Date.now()
  return {
    id: orderId, plan: 'plus', planName: 'Plus', price: 128.5, mode: 'live',
    isTest: false, createdAt: now, updatedAt: now, version: paid ? 2 : 1,
    customerEmail: email, status: paid ? 'session' : 'pending', paymentStatus: paid ? 'paid' : 'unpaid',
    fulfillment: {
      paymentUrl: null, paymentQr: paid ? null : 'https://qr.alipay.com/localfixture',
      expiresAt: now + 600_000, rechargeStatus: null, retryMode: null,
      canSubmit: paid, message: null, accountEmailMasked: null, finishedAt: null,
    },
  }
}

async function geometry(page, fields) {
  // Collect coordinates after fonts, popup transitions and the initial
  // checkout height measurement have settled, including the fast-tap case.
  await page.evaluate(async selectors => {
    await document.fonts.ready
    let last = '', stable = 0
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const layout = JSON.stringify(selectors.map(selector => document.querySelector(selector)?.getBoundingClientRect()))
      stable = layout === last ? stable + 1 : 0
      if (stable === 6) return
      last = layout
    }
    throw new Error('Mobile layout did not settle')
  }, Object.values(fields))
  const dimensions = await page.evaluate(() => ({
    viewport: { width: window.innerWidth, height: window.innerHeight },
    scrollWidth: document.documentElement.scrollWidth,
  }))
  const boxes = await Promise.all(Object.entries(fields).map(async ([name, selector]) => {
    const rect = await page.locator(selector).boundingBox()
    if (rect) rect.bottom = rect.y + rect.height
    return [name, rect && Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, Math.round(value * 10) / 10]))]
  }))
  return { ...dimensions, bounds: Object.fromEntries(boxes) }
}

async function check(transport, verificationProvider = 'turnstile') {
  const context = await browser.newContext({
    ...devices['iPhone 13'], viewport, deviceScaleFactor: 1,
    locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'block',
  })
  const events = []
  const batches = []
  const orderRequests = []
  const configurationRequests = []
  const pageErrors = []
  let order = null
  let verifiedSdkRequests = 0
  let paymentQueries = 0
  let blockedCount = 0
  let fixture
  let worker
  let workerVerification = false
  const { promise: releaseBlocked, resolve: unblock } = Promise.withResolvers()

  try {
    const isAltcha = verificationProvider === 'altcha'
    if (isAltcha) {
      const { customerFixture } = await import('../tests/customer-fixture.ts')
      fixture = await customerFixture()
      worker = (await import('../worker/index.ts')).default
      Object.assign(fixture.env, {
        ORDER_TESTING_ENABLED: 'false', ALTCHA_ENABLED: 'true',
        ALTCHA_HOSTNAMES: new URL(fixtureOrigin).hostname, ALTCHA_HMAC_KEY: randomBytes(32).toString('hex'),
      })
    }

    async function requestWorker(request) {
      const url = new URL(request.url())
      const headers = new Headers(await request.allHeaders())
      headers.set('Origin', fixtureOrigin)
      headers.delete('host')
      return worker.fetch(new Request(fixtureOrigin + url.pathname + url.search, {
        method: request.method(), headers, body: request.postData() ?? undefined,
      }), fixture.env)
    }

    async function fulfillWorker(route, request) {
      const result = await requestWorker(request)
      const body = result.status === 204 ? undefined : await result.text()
      return route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body })
    }

    await context.addInitScript(() => sessionStorage.setItem('conversion-test', '1'))
    if (transport === 'timeouts') {
      // Fail the config request, then the challenge body. A real browser timeout
      // can surface at either await. The third attempt gets an ordinary 503.
      await context.addInitScript(() => {
        const original = window.fetch.bind(window)
        let config = true, challenge = 0
        window.fetch = async (input, init) => {
          if (input === '/api/orders/verification' && config) {
            config = false
            throw new DOMException('config timeout', 'TimeoutError')
          }
          if (input === '/api/orders/verification?challenge=altcha') {
            challenge++
            if (challenge === 1) return new Response(new ReadableStream({
              start(controller) {
                init.signal.addEventListener('abort', () => controller.error(init.signal.reason), { once: true })
              },
            }))
            if (challenge === 2) return Response.json({ error: '暂不可用' }, { status: 503 })
          }
          return original(input, init)
        }
      })
    }
    if (transport === 'idle') {
      // Keep verification pending through dismissal. Closing a checkout must
      // not add a failed or timed-out verification to the next visit.
      await context.addInitScript(() => {
        const original = window.fetch.bind(window)
        window.fetch = (input, init) => {
          if (input !== '/api/orders/verification') return original(input, init)
          return new Promise((_, reject) => {
            init.signal.addEventListener('abort', () => {
              window.fixtureCancelled = true
              reject(init.signal.reason)
            }, { once: true })
          })
        }
      })
    }
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === provider && url.pathname === '/turnstile/v0/api.js') {
        verifiedSdkRequests++
        return route.fulfill({ contentType: 'application/javascript', body: verificationSdk })
      }
      if (url.origin !== origin) return route.abort()

      switch (url.pathname) {
        case '/api/catalog':
          return route.fulfill({ json: { plans: transport === 'idle' ? [...plans, {
            id: 'codex-sms-once', product_id: 'codex-sms', name: '接码', price_cents: 1000, enabled: 0,
          }] : plans, checkoutEnabled: true, supportContacts: {}, hiddenProductIds: [] } })
        case '/api/orders/client':
          return isAltcha ? fulfillWorker(route, request) : route.fulfill({ json: {} })
        case '/api/orders/verification':
          configurationRequests.push(url.search)
          if (isAltcha) return fulfillWorker(route, request)
          return route.fulfill({ json: { enabled: true, purpose: 'order_create', siteKey: 'fixture-key', provider: 'turnstile' } })
        case '/api/orders':
          if (request.method() !== 'POST') return route.fulfill({ json: { orders: order ? [order] : [], recoveryEmail: null } })
          orderRequests.push({ body: request.postDataJSON(), headers: await request.allHeaders() })
          if (isAltcha) {
            // The real worker must redeem the proof before reaching the closed sales gate.
            // Only the fake order and its payment are supplied by this script.
            const response = await requestWorker(request)
            const result = await response.json()
            const accepted = fixture.db.prepare('SELECT count(*) AS n FROM altcha_redemptions').get().n
            workerVerification = response.status === 409 && /暂未开放购买/.test(result.error ?? '') && accepted === 1
            if (!workerVerification) return route.fulfill({ status: response.status, json: result })
          }
          order = checkoutOrder(false)
          return route.fulfill({ status: 201, json: { order } })
        case `/api/orders/${orderId}`:
          return route.fulfill({ json: { order } })
        case `/api/orders/${orderId}/fulfillment`:
          if (request.postDataJSON()?.action === 'query') {
            paymentQueries++
            order = checkoutOrder(true)
          }
          return route.fulfill({ json: { order } })
        case conversionPath: {
          const batch = request.postDataJSON()
          batches.push(batch)
          events.push(...(batch.events ?? []))
          if (transport === 'lost') return route.abort('failed')
          if (transport === 'blocked') {
            blockedCount++
            await releaseBlocked
            await route.abort('failed').catch(() => {})
            blockedCount--
            return
          }
          return isAltcha ? fulfillWorker(route, request) : route.fulfill({ status: 204 })
        }
      }

      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { orders: [], total: null } })
      if (request.isNavigationRequest()) {
        return route.fulfill({ body: html, contentType: 'text/html', headers: { 'Content-Security-Policy': csp } })
      }
      const file = path.resolve(dist, '.' + decodeURIComponent(url.pathname))
      if (!file.startsWith(dist + path.sep)) return route.abort()
      return route.fulfill({ path: file }).catch(() => route.abort())
    })

    const page = await context.newPage()
    if (transport === 'idle') await page.clock.setFixedTime(new Date())
    page.on('pageerror', error => pageErrors.push(error.message))
    page.setDefaultTimeout(8000)
    const isCandidate = version === 'candidate'
    const shot = label => page.screenshot({ path: path.join(output, `browser-${version}-${isAltcha ? 'altcha-' : ''}${label}.png`), animations: 'disabled' })
    const social = isCandidate && isAltcha && transport === 'ok'
    const tags = social ? '?utm_source=threads&utm_medium=social&utm_campaign=shop&utm_content=post_001' : ''
    await page.goto(origin + '/product/chatgpt' + tags + '#plan-plus')
    const buy = page.locator('#detail .lnav [data-buy]:enabled')
    await buy.waitFor()
    if (isAltcha) await page.waitForFunction(() => !!customElements.get('altcha-widget'))
    else await page.waitForFunction(() => Boolean(window.turnstile))
    if (isCandidate && transport === 'ok') await waitFor(() => events.some(e => e.kind === 'warm_ok'), 'verification warm-up event')
    assert.ok(configurationRequests.includes('?preload=1'), 'purchasable product fetched warm-up config')
    assert.ok(!configurationRequests.includes('?challenge=altcha'), 'ALTCHA warm-up requested no signed challenge')
    assert.equal(await page.evaluate(() => window.fixtureWidgetCount ?? 0), 0, 'warm-up did not render a challenge')
    assert.equal(await page.locator('altcha-widget').count(), 0, 'warm-up did not mount ALTCHA')
    assert.ok(events.every(e => !e.kind.startsWith('verify_')), 'no validation events before the dialog opens')
    const before = await geometry(page, { buy: '#detail .lnav [data-buy]', selected: '#detail #opts label:has(input:checked)' })
    assert.equal(before.viewport.width, 390)
    assert.ok(before.scrollWidth <= viewport.width, 'product fits the mobile viewport')
    assert.ok(before.bounds.buy.width > 0 && before.bounds.selected.width > 0, 'purchase and plan controls are visible')
    if (transport === 'ok') await shot('product')

    if (transport === 'idle') {
      await waitFor(() => events.some(e => e.kind === 'warm_ok'), 'first visit')
      await page.clock.setFixedTime(new Date(Date.now() + 31 * 60_000))
      await buy.click()
      await waitFor(() => events.some(e => e.kind === 'buy'), 'order after 31 idle minutes')
      const purchase = batches.find(batch => batch.events.some(e => e.kind === 'buy'))
      assert.notEqual(purchase.visit, batches[0].visit)
      assert.deepEqual(purchase.events.slice(0, 3).map(e => e.kind), ['visit', 'product', 'buy'])
      assert.equal(purchase.events[1].cents, plans[0].price_cents)
      await waitFor(() => events.some(e => e.kind === 'verify_start'), 'verification started')
      await page.getByRole('button', { name: '关闭下单窗口' }).click()
      await page.waitForFunction(() => window.fixtureCancelled === true)
      await waitFor(() => events.some(e => e.kind === 'close'), 'checkout dismissed')
      await page.goto(origin + '/product/codex-sms')
      await page.getByText('本站缺货', { exact: true }).first().waitFor()
      const sms = () => events.find(e => e.kind === 'product' && e.product === 'codex-sms')
      await waitFor(sms, 'external SMS page view')
      assert.equal('plan' in sms() || 'cents' in sms(), false)
      assert.ok(!events.some(e => e.kind === 'verify_error' || e.kind === 'verify_timeout'))
      assert.deepEqual(pageErrors, [])
      console.log('PASS: new visit after idle, verification cancelled, external SMS has no price')
      return
    }
    await page.locator('#opts input[value="pro-5x"]').click()
    await page.locator('#opts input[value="plus"]').click()
    await buy.click()
    const form = page.locator('.purchase-email-form')
    const verification = form.getByRole('group', { name: '安全验证' })
    await verification.waitFor()
    const pay = form.getByRole('button', { name: '继续付款' })
    const pass = verification.getByRole('button', { name: '通过模拟验证' })
    if (transport === 'timeouts') {
      const retry = verification.getByRole('button', { name: '重新验证' })
      for (let round = 1; round <= 3; round++) {
        // A slow request offers retry at 8 s, before the 15 s request deadline.
        await waitFor(() => events.some(e => e.round === round && ['verify_timeout', 'verify_error'].includes(e.kind)), 'failed round ' + round, 20000)
        await retry.click()
      }
      await waitFor(() => events.some(e => e.kind === 'verify_ok'), 'verification recovered')
      const failures = events.filter(e => ['verify_timeout', 'verify_error'].includes(e.kind))
      assert.deepEqual(failures.map(e => [e.round, e.kind]), [[1, 'verify_timeout'], [2, 'verify_timeout'], [3, 'verify_error']])
      await waitFor(() => fixture.db.prepare("SELECT count(*) n FROM conversion_events WHERE kind='verify_ok'").get().n === 1, 'stored verification')
      const result = await fixture.request('/api/admin/conversions?period=7', undefined, fixture.admin)
      const { verification: stats } = await result.json()
      assert.deepEqual([stats.timeouts, stats.failed, stats.retries, stats.passed], [2, 1, 3, 1])
      assert.deepEqual(pageErrors, [])
      console.log('PASS: config timeout, challenge body timeout, HTTP 503 and recovery', stats)
      return
    }
    if (isAltcha) await verification.locator('altcha-widget').getByText('已验证', { exact: true }).waitFor({ timeout: 15000 })
    else await pass.waitFor()
    const checkout = await geometry(page, {
      dialog: '.purchase-email-form', email: '#purchase-email',
      verification: '.purchase-email-form [role="group"]', payment: '.purchase-email-form button[type="submit"]',
    })
    assert.ok(checkout.bounds.verification.bottom <= checkout.bounds.payment.y, 'verification sits above the payment button')
    assert.ok(checkout.scrollWidth <= viewport.width, 'checkout fits the mobile viewport')
    if (transport === 'ok') await shot('checkout')

    await form.locator('#purchase-email').fill(email)
    await form.getByText('我已确认套餐、金额及下单须知。', { exact: true }).click()
    if (!isAltcha) {
      assert.ok(await pay.isDisabled(), 'payment remains gated until verification passes')
      await pass.click()
    }
    await form.locator('button[type="submit"]:enabled').waitFor()
    if (isCandidate) {
      await waitFor(() => transport === 'blocked' ? blockedCount > 0 : batches.length > 0, 'analytics request')
    }
    await pay.click()

    await page.getByRole('img', { name: /付款二维码|支付二维码/ }).waitFor()
    if (transport === 'ok') await shot('payment')
    await page.getByRole('button', { name: '刷新进度' }).click()
    await page.getByText('付款已确认，请连接要充值的账号。', { exact: true }).waitFor()
    assert.equal(paymentQueries, 1)
    assert.equal(orderRequests.length, 1)
    assert.equal(orderRequests[0].body.email, email)
    if (isAltcha) {
      assert.ok(workerVerification, 'the real local worker accepted the ALTCHA proof')
      assert.equal(typeof orderRequests[0].body.altcha, 'string')
      assert.ok(!('turnstileToken' in orderRequests[0].body))
    } else assert.equal(orderRequests[0].body.turnstileToken, proof)
    assert.equal(orderRequests[0].body.plan, 'plus')
    assert.equal(orderRequests[0].body.expectedPrice, 12850)
    assert.equal(verifiedSdkRequests, isAltcha ? 0 : 1, 'the cached provider SDK is reused only for its provider')
    assert.deepEqual(configurationRequests, isAltcha ? ['?preload=1', '', '?challenge=altcha'] : ['?preload=1', ''],
      'actual validation reads the current provider once')
    assert.deepEqual(pageErrors, [])
    if (isCandidate && transport === 'blocked') assert.ok(blockedCount > 0, 'checkout completed with stats still pending')
    if (isCandidate && transport === 'ok') {
      await waitFor(() => events.some(e => e.kind === 'submit'), 'checkout submit analytics')
      const kinds = events.map(event => event.kind)
      for (const kind of ['visit', 'product', 'plan', 'buy', 'open', 'form', 'warm_start', 'warm_ok', 'verify_start', 'verify_challenge', 'verify_ok', 'submit']) {
        assert.ok(kinds.includes(kind), `missing analytics event: ${kind}`)
      }
      const start = events.find(event => event.kind === 'verify_start')
      const passed = events.find(event => event.kind === 'verify_ok')
      assert.equal(passed.provider, verificationProvider)
      assert.equal(start.attempt, passed.attempt)
      assert.equal(start.round, passed.round)
      assert.equal(orderRequests[0].headers['x-conversion-attempt'], start.attempt)
      assert.equal(orderRequests[0].headers['x-conversion-visit'], batches[0].visit)
      const sent = JSON.stringify(batches)
      assert.ok(!sent.includes(email) && !sent.includes(proof) && !sent.includes(orderId), 'analytics contain no email, verification proof or order ID')
      if (isAltcha) assert.ok(!sent.includes(orderRequests[0].body.altcha), 'analytics contain no ALTCHA proof')
      const batchFields = new Set(['visit', 'visitorId', 'partner', 'source', 'events'])
      if (social) {
        batchFields.add('social')
        for (const batch of batches) assert.deepEqual(batch.social, {platform:'threads', medium:'social', campaign:'shop', content:'post_001'})
        assert.doesNotMatch(JSON.stringify(orderRequests[0].body), /post_001|utm_|threads/)
      }
      const eventFields = new Set(['id', 'kind', 'product', 'plan', 'cents', 'attempt', 'round', 'provider', 'ms'])
      assert.ok(batches.every(batch => Object.keys(batch).every(key => batchFields.has(key))))
      assert.ok(events.every(event => Object.keys(event).every(key => eventFields.has(key))))
    }
    let storedAnalytics
    if (isAltcha && isCandidate) {
      const stored = fixture.db.prepare("SELECT kind,provider FROM conversion_events WHERE kind IN ('submit','verify_ok')")
      await waitFor(() => stored.all().length === 2, 'analytics to reach the local Worker')
      const response = await fixture.request('/api/admin/conversions?period=today&device=mobile', undefined, fixture.admin)
      assert.equal(response.status, 200)
      const { current, funnel, verification, socialPosts } = await response.json()
      assert.deepEqual(socialPosts.map(p => [p.platform, p.content, p.visits]), [['threads', 'post_001', 1]])
      assert.deepEqual([funnel.product, funnel.buy, funnel.open, funnel.form, funnel.verified, funnel.submit], [1, 1, 1, 1, 1, 1])
      assert.deepEqual([current.visits, current.submit, current.verified], [1, 1, 1])
      assert.deepEqual([verification.warm, verification.started, verification.challenges, verification.passed], [1, 1, 1, 1])
      assert.equal(stored.all().find(item => item.kind === 'verify_ok')?.provider, 'altcha')
      storedAnalytics = { visits: current.visits, verified: current.verified, submissions: current.submit, warmups: verification.warm }
    }
    console.log(JSON.stringify({ build: version, verificationProvider, analyticsTransport: transport, before, checkout,
      configurationRequests, eventKinds: events.map(event => event.kind), batchCount: batches.length,
      blockedCount, createdOrders: orderRequests.length, paymentQueries, workerVerification, storedAnalytics, confirmed: true }, null, 2))
  } finally {
    unblock()
    await context.close()
    fixture?.db.close()
  }
}

async function waitFor(predicate, label, timeout = 8000) {
  const deadline = Date.now() + timeout
  while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 40))
  assert.ok(predicate(), `timed out waiting for ${label}`)
}

const fetch = globalThis.fetch
globalThis.fetch = () => { throw new Error('Unexpected external network call in local fixture') }
try {
  if (version === 'candidate') {
    await check('timeouts', 'altcha')
    await check('idle')
  }
  for (const transport of ['ok', 'lost', 'blocked']) await check(transport)
  await check('ok', 'altcha')
} finally {
  globalThis.fetch = fetch
  await browser.close()
}
