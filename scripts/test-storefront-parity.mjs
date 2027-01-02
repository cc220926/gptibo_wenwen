// Run against an existing dist with node scripts/test-storefront-parity.mjs.
// CHROME_PATH overrides the system Chrome executable.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { appleIdPurchaseUrl } from '../src/lib/apple-id.ts'
import { SMS_PURCHASE_URL } from '../shared/storefront-sales.ts'
import { customerFixture } from '../tests/customer-fixture.ts'
import worker from '../worker/storefront-entry.ts'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const html = await readFile(path.join(dist, 'index.html'), 'utf8')
const origin = 'https://storefront.test'
const { CHROME_PATH } = process.env
const browser = await chromium.launch({
  ...(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' }),
  // Route mocks intercept HTTP requests but not browser preconnections.
  args: ['--host-resolver-rules=MAP challenges.cloudflare.com ~NOTFOUND'],
})
after(() => browser.close())

test('Built storefront discovers all initial styles before application modules', () => {
  const firstModule = html.search(/<script type="module"|<link rel="modulepreload"/)
  const lastStyle = html.lastIndexOf('<link rel="stylesheet"')
  assert.ok(lastStyle >= 0 && lastStyle < firstModule)
})

for (const [width, height, colorScheme, shopPath, slug] of [
  [390, 844, 'dark', '/', ''], [1440, 900, 'light', '/', ''],
  [390, 844, 'dark', '/r/ABC123', 'ABC123'], [1440, 900, 'light', '/s/harbor-test', 'harbor-test'],
]) {
  test(`Home at ${shopPath} matches the harbor layout before and after app startup at ${width}px`, { timeout: 20000 }, async t => {
    const fixture = await customerFixture()
    t.after(() => fixture.db.close())
    fixture.db.exec("UPDATE platform_branding SET name='文文的AI充电站', headline='给你的 AI 充个电', description='ChatGPT 订阅与 Codex 点数服务' WHERE id=1")
    fixture.db.exec("UPDATE catalog_plans SET enabled=1 WHERE product_id='chatgpt'")
    if (slug) {
      const { id, cookie } = await fixture.agent('水彩子站')
      fixture.db.prepare('UPDATE partners SET slug=? WHERE id=?').run(slug, id)
      fixture.db.prepare("INSERT INTO partner_prices(partner_id,plan,cost_cents,price_cents) VALUES (?,'pro-5x',30000,56789)").run(id)
      const branding = await fixture.request('/api/partner/branding', {
        name: '水彩子站', pageTitle: '专属报价', description: '第一行选购说明\n第二行店铺介绍', logo: '', version: 0,
      }, cookie)
      assert.equal(branding.status, 200)
    }
    const env = {
      ...fixture.env, STOREFRONT_SEO_ORIGIN: origin, SEO_CATALOG_LIMITER: { limit: async () => ({ success: true }) },
      ASSETS: { fetch: async () => new Response(html, { headers: { 'Content-Type': 'text/html' } }) },
    }
    const get = pathname => worker.fetch(new Request(origin + pathname), env)
    assert.equal((await get(shopPath)).status, 200)
    const response = await get(shopPath)
    const firstPaint = await response.text()
    assert.doesNotMatch(firstPaint, /id="storefront-public-catalog"/, 'exercise the warm HTML cache without embedded data')
    const catalog = await (await get('/api/catalog' + (slug ? '?partner=' + slug : ''))).json()
    const entry = firstPaint.match(/<script type="module"[^>]*src="([^"]+)"/)?.[1]
    assert.ok(entry)
    const context = await browser.newContext({
      locale: 'zh-CN', viewport: { width, height }, colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block',
    })
    t.after(() => context.close())
    const script = Promise.withResolvers()
    try {
      await context.route('**/*', async route => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.origin !== origin) return route.abort()
        if (request.isNavigationRequest()) return route.fulfill({ body: firstPaint, headers: Object.fromEntries(response.headers) })
        if (url.pathname.startsWith('/api/')) return route.fulfill({
          json: url.pathname === '/api/catalog' ? catalog : { orders: [], recoveryEmail: null, total: null },
        })
        if (url.pathname === entry) await script.promise
        const file = path.resolve(dist, '.' + url.pathname)
        if (!file.startsWith(dist)) return route.abort()
        return route.fulfill({ path: file }).catch(() => route.abort())
      })
      const page = await context.newPage()
      page.setDefaultTimeout(8000)
      await page.goto(origin + shopPath, { waitUntil: 'commit' })
      const first = page.locator('[data-storefront-home]')
      const live = page.locator('#storefront-design')
      const plan = slug ? `a[href="${shopPath}/product/chatgpt#plan-pro-5x"]` : 'a[href="/product/chatgpt#plan-plus"]'
      const selectors = ['.harbor-hero', '#harbor-title', '.coast-trust', plan]
      const geometry = scope => Promise.all(selectors.map(selector => scope.locator(selector).boundingBox()))
      const backdrop = scope => scope.locator('.harbor-scene').evaluate(node => getComputedStyle(node).backgroundImage)
      await first.locator(plan).waitFor()
      assert.equal(await page.locator('html').getAttribute('data-storefront-theme'), colorScheme)
      assert.equal(await page.getByText('正在加载商店…').count(), 0)
      if (slug) {
        assert.equal(await first.locator('#harbor-title').innerText(), '水彩子站')
        assert.equal(await first.locator('a[href="/pricing"], a[href="/orders"], a[href="/help/"]').count(), 0)
        assert.match(response.headers.get('X-Robots-Tag'), /noindex, nofollow/)
      } else assert.equal(await first.locator('a[href="/pricing"]').count(), 1)
      const initial = await geometry(first)
      assert.equal(await first.getByRole('link', { name: '如何购买' }).getAttribute('href'), (shopPath === '/' ? '' : shopPath) + '/product/chatgpt#steps')
      const initialArt = await backdrop(first)
      assert.match(initialArt, width < 761 ? /watercolor-mobile\.webp/ : /watercolor\.webp/)
      const initialPrice = await first.locator(plan + ' em').innerText()
      script.resolve()
      await live.locator(plan).waitFor()
      assert.equal(await first.count(), 0)
      assert.equal(await live.locator(plan + ' em').innerText(), initialPrice)
      assert.equal(await backdrop(live), initialArt)
      const ready = await geometry(live)
      for (const [index, selector] of selectors.entries()) {
        assert.ok(initial[index] && ready[index], selector)
        for (const axis of ['x', 'y', 'width', 'height']) {
          assert.ok(Math.abs(ready[index][axis] - initial[index][axis]) <= 2, `${selector} ${axis}: ${initial[index][axis]} → ${ready[index][axis]}`)
        }
      }
    } finally {
      script.resolve()
    }
  })
}

function offer(id, name, price_cents) {
  const product_id = id.startsWith('codex-') ? 'codex-credits' : 'chatgpt'
  return { id, name, product_id, price_cents, enabled: 1, renewal_only: 0, version: 1 }
}
const tiers = [
  offer('plus', 'Plus', 12850), offer('pro-5x', 'Pro 5×', 62300),
  offer('pro-20x', 'Pro 10×', 123400), offer('pro-25x', 'Pro 25×', 320000),
]
const credits = [offer('codex-credits-250', '250 点', 9850), offer('codex-credits-500', '500 点', 18600)]
const notice = { enabled: true, placement: 'home', version: 1, title: 'Test shop update', content: 'Local announcement.' }

function check(name, { locale = 'zh-CN', publicSeo = false, partner = true, plans = tiers, announcement, platformBranding, route = '', hiddenProductIds = [], supportContacts = {} }, verify) {
  test(name, async t => {
    const catalog = {
      plans: structuredClone(plans), checkoutEnabled: true, announcement, platformBranding, hiddenProductIds, supportContacts,
      partner: partner ? { slug: 'demo', name: 'Demo' } : undefined,
    }
    const context = await browser.newContext({
      locale, viewport: { width: 1200, height: 940 }, reducedMotion: 'reduce', serviceWorkers: 'block',
    })
    t.after(() => context.close())
    // No request falls through to a real server, including requests from popups.
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== origin) return route.abort()
      if (url.pathname.startsWith('/api/')) {
        const json = url.pathname === '/api/catalog' ? catalog : { orders: [], recoveryEmail: null, total: null }
        return route.fulfill({ json })
      }
      if (request.isNavigationRequest()) return route.fulfill({ body: publicSeo ? html.replace('<html ', '<html data-public-seo="true" data-public-origin="' + origin + '" ') : html, contentType: 'text/html' })
      const file = path.resolve(dist, '.' + url.pathname)
      if (!file.startsWith(dist)) return route.abort()
      return route.fulfill({ path: file }).catch(() => route.abort())
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(4000)
    await page.goto(origin + (partner ? '/s/demo' : '') + (route || '/'))
    const refresh = async () => {
      // Wait for the previous order/catalog read to finish or the store coalesces this refresh.
      await page.waitForLoadState('networkidle')
      const response = page.waitForResponse(res => new URL(res.url()).pathname === '/api/catalog')
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await response
    }
    await verify(page, catalog, refresh)
    assert.deepEqual(errors, [])
  })
}

for (const { id, product_id } of [...tiers, ...credits]) {
  const route = `/product/${product_id}?utm_source=github&utm_content=calculator-result-${id}#plan-${id}`
  check('Calculator links select the requested platform plan ' + id,
    { partner: false, route, plans: [...tiers, ...credits] }, async page => {
      const selected = product_id === 'chatgpt' ? `#opts input:checked[value="${id}"]` : `.plan-option.is-selected #plan-${id}`
      await page.locator(selected).waitFor({ state: 'attached' })
      assert.equal(await page.locator('[role=dialog]:visible').count(), 0)
      if (id === 'codex-credits-500') {
        await page.locator('.plan-option').filter({ has: page.locator('#plan-codex-credits-250') }).click()
        assert.equal(new URL(page.url()).hash, '#plan-codex-credits-250')
        await page.reload()
        await page.locator('.plan-option.is-selected #plan-codex-credits-250').waitFor()
      }
    })
}

for (const points of [150, 1000]) {
  const id = 'codex-credits-' + points
  const route = '/product/codex-credits#plan-' + id
  for (const partner of [false, true]) {
    check(`Unlisted ${id} cannot select another pack on ${partner ? 'partner' : 'platform'}`,
      { partner, plans: credits, route }, async page => {
        await page.locator('.unavailable-plan').waitFor()
        assert.equal(await page.locator('.summary-cta:visible, .mobile-purchase-bar:visible').count(), 0)
      })
  }
  check('Only a catalog quote makes the new pack selectable ' + id,
    { partner: false, plans: [...credits, offer(id, points + ' 点', 12345)], route }, async page => {
      await page.locator('.plan-option.is-selected #plan-' + id).waitFor()
      assert.equal(await page.locator('.summary-total .total-price').innerText(), '¥123.45')
    })
}

check('A removed platform credit link never falls back to the other pack',
  { partner: false, plans: [credits[0]], route: '/product/codex-credits#plan-codex-credits-500' }, async page => {
    await page.locator('.unavailable-plan').waitFor()
    assert.equal(await page.locator('.summary-cta:visible, .mobile-purchase-bar:visible').count(), 0)
  })

for (const scenario of [
  {
    route: '/product/chatgpt#plan-plus', plans: tiers, selected: '#opts input:checked[value="plus"]',
    price: '#bagPrice', amount: '¥128.5/月', buy: '.lnav [data-buy]',
  },
  {
    route: '/product/codex-credits', plans: credits, selected: '.plan-option.is-selected #plan-codex-credits-250',
    price: '.summary-total .total-price', amount: '¥98.5', buy: '.summary-cta',
  },
]) {
  check('Pausing a selected offer keeps its price and disables checkout ' + scenario.route, scenario,
    async (page, catalog, refresh) => {
      const { selected, price, amount, buy } = scenario
      async function assertSelection() {
        await page.locator(selected).waitFor()
        assert.equal((await page.locator(price).textContent()).replace(/\s/g, ''), amount)
      }
      await page.locator(buy + ':enabled').waitFor()
      await assertSelection()
      catalog.plans[0].enabled = 0
      await refresh()
      await page.locator(buy + ':disabled').waitFor()
      await assertSelection()
    })
}

check('A main-store Plus link never switches to Pro on refresh, even across language changes',
  { partner: false }, async (page, catalog, refresh) => {
    await page.locator('#home-plans a[href$="#plan-plus"]').click()
    await page.locator('#opts input[value=plus]:checked').waitFor()
    catalog.plans[0].enabled = 0
    await refresh()
    await page.locator('.lnav [data-buy]:disabled').waitFor()
    await page.locator('#opts input[value=plus]:checked').waitFor()
    await page.locator('#opts input[value=pro-5x]').click()
    await page.locator('.lnav [data-buy]:enabled').waitFor()
    await page.locator('.language-button').click()
    await page.getByRole('button', { name: '切换为简体中文' }).first().waitFor()
    await assertProDetail(page)
    await page.locator('.language-button').click()
    await assertProDetail(page)
  })

for (const locale of ['zh-CN', 'en']) {
  check('Partner home shows its announcement once in a dialog ' + locale, { locale, announcement: notice }, async page => {
    const dialog = page.getByRole('dialog', { name: notice.title })
    await dialog.waitFor()
    assert.equal(await dialog.locator('.announcement-content').textContent(), notice.content)
    assert.equal(await page.locator('.home-notice:visible').count(), 0)
    await dialog.locator('.announcement-footer button').last().click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.announcement-dialog:visible').count(), 0)
  })
}
check('Main Chinese home opens the configured notice only on request', { partner: false, announcement: notice }, async page => {
  const dialog = page.getByRole('dialog', { name: notice.title })
  await page.locator('#home-plans').waitFor()
  assert.equal(await dialog.count(), 0)
  await page.locator('.harbor-help [data-action=notice]').click()
  assert.equal(await dialog.locator('.announcement-content').innerText(), notice.content)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
})

check('Public Pro aliases preserve original plan IDs and prices with a legacy catalog', {
  partner: false, route: '/product/chatgpt#plan-pro-20x',
}, async page => {
  const options = page.locator('#detail #opts label.opt')
  await options.first().waitFor()
  for (const [id, alias, price] of [['pro-5x', 'Pro 10X', '623'], ['pro-20x', 'Pro 20X', '1,234'], ['pro-25x', 'Pro 50X', '3,200']]) {
    const option = options.filter({ has: page.locator('input[value="' + id + '"]') })
    assert.equal((await option.locator('b').innerText()).trim(), alias)
    assert.ok((await option.locator('.p').innerText()).replaceAll(',', '').includes(price.replaceAll(',', '')))
  }
  assert.ok(await page.locator('#detail #opts input[value="pro-20x"]').isChecked())
  const visibleBenefits = page.locator('#detail #opts .tier-benefits:visible')
  assert.equal(await visibleBenefits.count(), 1)
  assert.match(await visibleBenefits.innerText(), /GPT-6.2 Sol 可开启 Ultrafast/)
  const compare = page.locator('#detail .benefits-toggle')
  await compare.click()
  assert.equal(await visibleBenefits.count(), await options.filter({ visible: true }).count())
  assert.equal(await compare.getAttribute('aria-expanded'), 'true')
  await compare.click()
  assert.equal(await visibleBenefits.count(), 1)
  assert.match(await page.locator('#bagName').textContent(), /Pro 20X/)
  assert.match(await page.locator('#steps .purchase-reading').textContent(), /Pro 20X 对应官方 Pro 200/)
})

check('Order summary follows the selected membership and keeps refund help available on mobile', {
  partner: false, route: '/product/chatgpt#plan-pro-20x',
}, async page => {
  await page.setViewportSize({ width: 360, height: 800 })
  const receipt = page.locator('#detail .coast-summary')
  const membership = receipt.locator('details').first()
  const refund = receipt.locator('details').last()
  await membership.locator('summary').click()
  for (const id of ['pro-20x', 'plus', 'pro-5x', 'pro-25x', 'plus']) {
    const radio = page.locator('#opts input[value="' + id + '"]')
    if (id === 'pro-20x') assert.ok(await radio.isChecked())
    else await radio.check()
    const plus = id === 'plus'
    assert.match(await membership.locator('summary small:visible').innerText(), plus ? /不能直接叠加/ : /核对原订阅和生效时间/)
    const guide = membership.locator('a:visible')
    assert.equal(await guide.getAttribute('href'), plus ? '/help/renewal-before-expiry' : '/help/plus-to-pro')
    assert.match(await membership.locator('p:visible').innerText(), plus ? /查看到期日/ : /剩余天数能否抵扣/)
    assert.match(await refund.locator('summary').innerText(), /未交付或交付失败，可在原订单申请全额退款/)
  }
  await refund.locator('summary').focus()
  await page.keyboard.press('Enter')
  assert.match(await refund.innerText(), /无需再次付款/)
  assert.equal(await refund.locator('a:visible').getAttribute('href'), '/help/after-sales')
  assert.ok(await receipt.evaluate(el => el.scrollWidth <= el.clientWidth))
})

check('English subscription summary localizes renewal, upgrade and refund details', {
  partner: false, locale: 'en', route: '/product/chatgpt#plan-plus',
}, async page => {
  const help = page.locator('#detail .summary-questions')
  await help.waitFor()
  for (const summary of await help.locator('summary').all()) await summary.click()
  await help.getByRole('link', { name: /renewal guide/i }).waitFor()
  await page.locator('#opts input[value="pro-5x"]').check()
  await help.getByRole('link', { name: /upgrade guide/i }).waitFor()
  await help.getByRole('link', { name: /after-sales guide/i }).waitFor()
  assert.doesNotMatch(await help.innerText(), /[\p{Script=Han}]/u)
})

check('Credit cost explanation follows the current quote after a refresh', {
  partner: false, plans: credits, route: '/product/codex-credits',
}, async (page, catalog, refresh) => {
  const reading = page.locator('.purchase-reading:visible')
  await reading.waitFor()
  assert.match(await reading.innerText(), /250 点 · 每 100 点 ¥39\.40/)
  assert.match(await reading.innerText(), /500 点 · 每 100 点 ¥37\.20/)
  catalog.plans[0].price_cents = 9900
  catalog.plans[1].enabled = 0
  await refresh()
  await reading.getByText(/250 点 · 每 100 点 ¥39\.60/).waitFor()
  assert.doesNotMatch(await reading.innerText(), /500 点 · 每 100 点/)
})

check('Main shop aligns the four live prices, and keeps the purchase notice when plans disappear',
  { partner: false, announcement: { ...notice, title: '购前须知｜下单前请仔细阅读' }, plans: [...tiers, ...credits] },
  async (page, catalog, refresh) => {
    const offers = page.locator('#home-plans a:visible')
    const noticeToggle = page.locator('#home [data-action=notice]:visible')
    await offers.first().waitFor()
    const introduction = page.locator('.harbor-hero [data-description]')
    assert.equal(await introduction.innerText(), 'ChatGPT 订阅与 Codex 点数服务')
    assert.equal(await page.locator('#home .plan-stage, #home .terminal').count(), 0)
    const positions = () => offers.locator('em').evaluateAll(nodes => nodes.map(node => {
      const { y, left } = node.getBoundingClientRect()
      return { y, left }
    }))
    const desktop = await positions()
    assert.equal(desktop.length, 4)
    assert.ok(desktop[0].y < desktop[1].y)
    assert.equal(new Set(desktop.slice(1).map(p => p.y)).size, 1)
    assert.equal(new Set(desktop.slice(1).map(p => p.left)).size, 3)
    await page.setViewportSize({ width: 390, height: 844 })
    const mobile = await positions()
    assert.ok(mobile[0].y < mobile[1].y)
    assert.equal(new Set(mobile.slice(1).map(p => p.y)).size, 1)
    assert.equal(new Set(mobile.slice(1).map(p => p.left)).size, 3)
    const plus = offers.first()
    await plus.focus()
    catalog.plans[0].price_cents = 13200
    catalog.plans[1].enabled = 0
    catalog.plans[2].delisted = 1
    await refresh()
    await page.locator('#home-plans a[data-unavailable]:visible').waitFor()
    assert.equal(await offers.count(), 3)
    assert.equal(await plus.locator('em').textContent(), '¥132/月')
    assert.ok(await plus.evaluate(el => el.matches(':focus')))
    assert.equal(await offers.nth(1).locator('strong').textContent(), '暂停售卖')
    const dialog = page.getByRole('dialog', { name: catalog.announcement.title })
    await noticeToggle.click()
    assert.equal(await dialog.locator('.announcement-content').innerText(), notice.content)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    catalog.plans = credits
    await refresh()
    await page.locator('#chatgpt').waitFor({ state: 'hidden' })
    assert.equal(await offers.count(), 0)
    assert.equal(await introduction.innerText(), 'Codex 点数服务')
    await noticeToggle.click()
    assert.equal(await dialog.locator('.announcement-content').innerText(), notice.content)
    await page.keyboard.press('Escape')
    await page.locator('#codex .codex-item:visible').waitFor()
  })

check('Mobile navigation, support and plan selection', { partner: false, supportContacts: { email: 'shop@example.test' } }, async page => {
  await page.setViewportSize({ width: 390, height: 844 })
  const menu = page.locator('.shop-menu')
  await menu.click()
  const nav = page.locator('#shop-nav')
  await nav.waitFor()
  await page.keyboard.press('Escape')
  await nav.waitFor({ state: 'hidden' })
  assert.ok(await menu.evaluate(node => node === document.activeElement))
  await menu.click()
  await nav.getByRole('button', { name: '联系客服' }).press('Enter')
  await nav.waitFor({ state: 'hidden' })
  const support = page.locator('.support-contacts-dialog')
  assert.equal(await support.locator('dd').innerText(), 'shop@example.test')
  await page.keyboard.press('Escape')
  await support.waitFor({ state: 'hidden' })
  await page.locator('.shop-menu:focus').waitFor()
  await menu.click()
  await nav.getByText('套餐价格').click()
  await nav.waitFor({ state: 'hidden' })
  assert.ok(await page.locator('#home-plans').evaluate(node => node.matches(':focus')))
  await page.locator('.plan-guide').click()
  await page.locator('#plan-tips a[href="/help/plus-vs-pro"]').waitFor()
  const compare = page.locator('#home-plans')
  const rows = await compare.locator('em').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().y))
  assert.equal(new Set(rows).size, 2)
  await compare.locator('a[href$="#plan-pro-25x"]').click()
  await page.locator('#opts input[value="pro-25x"]:checked').waitFor({ state: 'attached' })
})

check('Checkout preloads on a purchasable product without starting a challenge before purchase',
  { partner: false }, async (page, catalog) => {
    await page.setViewportSize({ width: 393, height: 852 })
    const configurations = []
    const scripts = []
    const chunks = []
    page.on('request', request => {
      if (/\/assets\/storefront-order-dialogs-.*\.js$/.test(request.url())) chunks.push(request.url())
    })
    await page.route('**/api/orders/verification*', route => {
      configurations.push(route.request().url())
      return route.fulfill({ json: { enabled: true, purpose: 'order_create', siteKey: 'fixture-key' } })
    })
    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', route => {
      scripts.push(route.request().url())
      return route.fulfill({ contentType: 'text/javascript', body: `
        window.turnstile = {
          render(_, options) {
            window.renderCount = (window.renderCount || 0) + 1
            options.callback('test-token')
            return 'fixture'
          },
          remove() {},
        }` })
    })
    await page.waitForLoadState('networkidle')
    assert.equal(configurations.length + scripts.length + chunks.length, 0, 'no checkout preload on home')
    catalog.plans[0].enabled = 0
    await page.goto(origin + '/product/chatgpt#plan-plus')
    const buy = page.locator('#detail .lnav [data-buy]')
    await page.locator('#detail .lnav [data-buy]:disabled').waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(configurations.length + scripts.length + chunks.length, 0, 'no preload for a paused plan')
    catalog.plans[0].enabled = 1
    await page.reload()
    await page.waitForFunction(() => !!window.turnstile)
    await page.waitForLoadState('networkidle')
    assert.equal(chunks.length, 1)
    assert.equal(configurations.length, 1)
    assert.equal(new URL(configurations[0]).search, '?preload=1')
    assert.equal(await page.locator('.purchase-email-form').count(), 0)
    assert.equal(await page.evaluate(() => window.renderCount ?? 0), 0)
    await buy.click()
    await page.getByText(/验证已通过/).waitFor()
    assert.equal(configurations.length, 2)
    assert.equal(new URL(configurations[1]).search, '', 'checkout checks the current provider')
    assert.equal(scripts.length, 1)
    assert.equal(chunks.length, 1)
    assert.equal(await page.evaluate(() => window.renderCount), 1)
  })

check('Checkout waits for a visible product and respects data saver',
  { partner: false }, async page => {
    const requests = []
    page.on('request', request => {
      if (/storefront-order-dialogs-.*\.js$|\/api\/orders\/verification/.test(request.url())) requests.push(request.url())
    })
    await page.addInitScript(() => {
      const saveData = location.search === '?save'
      Object.defineProperty(navigator, 'connection', { value: { saveData } })
      Object.defineProperty(document, 'hidden', { value: !saveData, configurable: true })
    })
    const product = origin + '/product/chatgpt'
    await page.goto(product + '?save#plan-plus')
    const buy = page.locator('#detail .lnav [data-buy]:enabled')
    await buy.waitFor()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(requests, [])
    await page.goto(product + '#plan-plus')
    await buy.waitFor()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(requests, [])
    const warm = page.waitForResponse('**/api/orders/verification?preload=1')
    await page.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await warm
    await page.waitForLoadState('networkidle')
    assert.equal(requests.length, 2)
  })

check('Checkout reloads the current verification settings after a failed, disabled or stale preload',
  { partner: false }, async page => {
    await page.setViewportSize({ width: 393, height: 852 })
    const active = { enabled: true, siteKey: 'live-fixture' }
    let config = { enabled: false }
    let warmups = 0
    let opens = 0
    let scripts = 0
    await page.route('**/api/orders/verification*', route => {
      if (new URL(route.request().url()).searchParams.has('preload')) {
        warmups++
        return config ? route.fulfill({ json: config }) : route.abort()
      }
      opens++
      return route.fulfill({ json: active })
    })
    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', route => {
      scripts++
      return route.fulfill({ contentType: 'text/javascript', body: `
        window.turnstile = {
          render(_, options) {
            window.activeSiteKey = options.sitekey
            options.callback('fresh')
            return 'fixture'
          },
          remove() {},
        }` })
    })
    for (const preset of [{ enabled: false }, null, { enabled: true, siteKey: 'stale-fixture' }]) {
      config = preset
      await page.goto(origin + '/product/chatgpt?fixture=' + warmups + '#plan-plus')
      await page.locator('#detail .lnav [data-buy]:enabled').waitFor()
      await page.waitForLoadState('networkidle')
      assert.equal(warmups, opens + 1)
      if (preset?.siteKey) {
        await page.waitForFunction(() => !!window.turnstile)
      } else assert.equal(scripts, opens, 'a disabled or failed prefetch must not contact Cloudflare')
      await page.locator('#detail .lnav [data-buy]').click()
      await page.getByText(/验证已通过/).waitFor()
      assert.equal(await page.evaluate(() => window.activeSiteKey), active.siteKey)
      assert.equal(opens, warmups)
      assert.equal(scripts, opens)
    }
  })

check('A failed checkout stylesheet blocks the form and reloading preserves the selected Pro plan',
  { partner: false }, async page => {
    const stylesheet = '**/assets/purchase-flow-*.css'
    await page.route(stylesheet, route => route.abort())
    const failed = page.waitForEvent('requestfailed', req => /purchase-flow-.*\.css/.test(req.url()))
    await page.goto(origin + '/product/chatgpt#plan-pro-5x')
    await failed
    await assertProDetail(page)
    await page.locator('#detail .lnav [data-buy]').click()
    await page.getByText('订单窗口暂时无法加载').waitFor()
    assert.equal(await page.locator('.purchase-email-form').count(), 0)
    await page.unroute(stylesheet)
    const [response] = await Promise.all([
      page.waitForResponse(stylesheet),
      page.getByRole('button', { name: '重新加载页面' }).click(),
    ])
    assert.ok(response.ok())
    await assertProDetail(page)
  })

check('Mobile checkout shares one stalled verification download and recovers when it arrives late',
  { partner: false, route: '/product/chatgpt#plan-plus' }, async page => {
    await page.setViewportSize({ width: 393, height: 852 })
    await page.clock.install()
    const config = Promise.withResolvers()
    await page.route('**/api/orders/verification', async route => {
      await config.promise
      await route.fulfill({ json: { enabled: true, siteKey: 'fixture-public-key' } })
    })
    const sdk = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    const scripts = page.locator('script[src="' + sdk + '"]')
    const download = Promise.withResolvers()
    let requests = 0
    await page.route(sdk, async route => {
      requests++
      await download.promise
      await route.fulfill({
        contentType: 'text/javascript',
        body: `
          window.scriptRuns = (window.scriptRuns ?? 0) + 1;
          window.turnstile = {
            render(_, options) {
              window.renders = (window.renders ?? 0) + 1;
              options.callback('late-download');
              return 'fixture';
            },
            remove() {},
          };`,
      })
    })
    const buy = page.locator('#detail .lnav [data-buy]')
    const widget = page.getByRole('group', { name: '安全验证' })
    const retry = widget.getByRole('button', { name: '重新验证' })
    const reload = widget.getByRole('button', { name: '刷新页面' })
    const pay = page.getByRole('button', { name: '继续付款' })
    try {
      const configStarted = page.waitForRequest('**/api/orders/verification')
      const started = page.waitForRequest(sdk)
      await buy.click()
      await configStarted
      await page.clock.fastForward(5000)
      config.resolve()
      await started
      const firstScript = await scripts.elementHandle()
      // Waiting for config and SDK counts towards one eight-second hint.
      await page.clock.fastForward(3000)
      await widget.getByText(/加载较慢/).waitFor()
      assert.ok(await retry.isHidden())
      assert.ok(await reload.isHidden())
      await page.clock.fastForward(5000)
      assert.ok(await reload.isHidden())
      // Closing a dialog cannot cancel a browser's pending script execution.
      await page.getByRole('button', { name: '关闭下单窗口' }).click()
      await widget.waitFor({ state: 'hidden' })
      await buy.click()
      await widget.waitFor()
      await page.getByRole('combobox', { name: /下单邮箱/ }).fill('checkout-fixture@qq.com')
      await page.getByText('我已确认套餐、金额及下单须知。', { exact: true }).click()
      await page.clock.fastForward(7000)
      await reload.waitFor()
      assert.ok(await firstScript.evaluate(node => node.isConnected))
      assert.equal(await scripts.count(), 1)
      assert.ok(await retry.isHidden())
      assert.ok(await pay.isDisabled())
      assert.match(await widget.innerText(), /重新填写/)
    } finally {
      config.resolve()
      download.resolve()
    }
    await widget.getByText(/验证已通过/).waitFor()
    assert.ok(await pay.isEnabled())
    assert.ok(await reload.isHidden())
    assert.equal(requests, 1)
    assert.deepEqual(await page.evaluate(() => [window.scriptRuns, window.renders]), [1, 1])
  })

check('Mobile ChatGPT checkout explains a slow or failed verification and keeps payment gated through retries',
  { partner: false, route: '/product/chatgpt#plan-plus' }, async page => {
    await page.setViewportSize({ width: 393, height: 852 })
    await page.clock.install()
    await page.route('**/api/orders/verification', route => route.fulfill({
      json: { enabled: true, purpose: 'order_create', siteKey: 'fixture-public-key' },
    }))
    let scriptRequests = 0
    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', route => {
      if (++scriptRequests === 1) return route.abort()
      return route.fulfill({
        contentType: 'text/javascript',
        body: `window.testChallenges = []; window.turnstile = {
          render(container, options) {
            const index = window.testChallenges.length;
            const element = document.createElement('div');
            element.style.height = '65px';
            element.dataset.testChallenge = String(index);
            element.textContent = 'Fixture verification';
            container.append(element);
            window.testChallenges.push({ options, element });
            return String(index + 1);
          },
          remove(id) {
            const attempt = window.testChallenges[Number(id) - 1];
            attempt.element.remove();
            attempt.removed = true;
          },
        };`,
      })
    })
    let submissions = 0
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/orders') submissions++
    })
    await page.locator('#detail .lnav [data-buy]').click()
    const form = page.locator('.purchase-email-form')
    const widget = form.getByRole('group', { name: '安全验证' })
    const pay = form.getByRole('button', { name: '继续付款' })
    const retry = widget.getByRole('button', { name: '重新验证' })
    const slowHint = widget.getByText(/等待时间较长/)
    const interactiveHint = widget.getByText(/请勾选.*真人/)
    const email = form.getByRole('combobox', { name: /下单邮箱/ })
    const address = 'checkout-fixture@qq.com'
    const terms = form.getByRole('checkbox', { name: /确认套餐/ })
    const waitForAttempt = count => page.waitForFunction(expected => window.testChallenges?.length === expected, count)
    const challenge = (index, callback, value) => page.evaluate(({ index, callback, value }) => {
      window.testChallenges[index].options[callback](value)
    }, { index, callback, value })
    const expectTerminalAttempt = async (index, callback, message) => {
      const frame = widget.locator(`[data-test-challenge="${index}"]`)
      assert.ok(await frame.isVisible())
      await challenge(index, callback)
      const alert = widget.getByRole('alert').filter({ hasText: message })
      await alert.waitFor()
      await frame.waitFor({ state: 'hidden' })
      await challenge(index, 'callback', 'late-terminal-challenge')
      await page.clock.runFor(32)
      assert.ok(await pay.isDisabled())
      assert.ok(await alert.isVisible())
      assert.equal(await page.evaluate(() => window.testChallenges.length), index + 1)
      await retry.click()
      await waitForAttempt(index + 2)
    }

    await widget.waitFor()
    assert.ok((await widget.boundingBox()).y < (await pay.boundingBox()).y)
    await widget.getByRole('alert').filter({ hasText: /检查网络.*重新验证/ }).waitFor()
    await email.fill(address)
    await email.blur()
    await form.getByText('我已确认套餐、金额及下单须知。', { exact: true }).click()
    assert.ok(await terms.isChecked())
    assert.ok(await pay.isDisabled())
    await retry.click()
    await waitForAttempt(1)
    assert.deepEqual(await page.evaluate(() => {
      const { options } = window.testChallenges[0]
      return [options['refresh-expired'], options['refresh-timeout']]
    }), ['never', 'never'])

    await page.clock.fastForward(8000)
    await slowHint.waitFor()
    await retry.click()
    await waitForAttempt(2)
    await slowHint.waitFor({ state: 'hidden' })
    assert.ok(await page.evaluate(() => window.testChallenges[0].removed))
    await challenge(0, 'callback', 'stale-challenge')
    await challenge(1, 'before-interactive-callback')
    await interactiveHint.waitFor()
    assert.ok(await pay.isDisabled())

    await challenge(1, 'error-callback', '300010')
    await widget.getByRole('alert').filter({ hasText: /重新验证/ }).waitFor()
    await retry.click()
    await waitForAttempt(3)
    assert.equal(await email.inputValue(), address)
    assert.ok(await terms.isChecked())

    await challenge(2, 'before-interactive-callback')
    await interactiveHint.waitFor()
    await expectTerminalAttempt(2, 'timeout-callback', /超时.*重新验证/)

    await challenge(3, 'before-interactive-callback')
    await interactiveHint.waitFor()
    await page.clock.fastForward(8000)
    await retry.waitFor()
    assert.ok(await interactiveHint.isVisible())
    assert.ok(await retry.isEnabled())
    assert.ok(await pay.isDisabled())
    await retry.click()
    await waitForAttempt(5)
    await challenge(3, 'callback', 'stale-interactive-challenge')
    await challenge(4, 'before-interactive-callback')
    await interactiveHint.waitFor()
    assert.ok(await pay.isDisabled())
    await challenge(4, 'after-interactive-callback')
    await interactiveHint.waitFor({ state: 'hidden' })
    await page.clock.fastForward(8000)
    await slowHint.waitFor()
    await challenge(4, 'callback', 'current-challenge')
    await form.locator('button[type="submit"]:enabled').waitFor()
    await slowHint.waitFor({ state: 'hidden' })

    await expectTerminalAttempt(4, 'expired-callback', /过期.*重新验证/)
    await challenge(5, 'callback', 'fresh-challenge-after-expiry')
    await form.locator('button[type="submit"]:enabled').waitFor()
    assert.equal(scriptRequests, 2, 'a failed script is fetched again and then reused')
    assert.equal(submissions, 0)
    // Inspect the actual submission after expiry without creating an order.
    const submitted = page.waitForRequest(request =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/orders')
    await page.route('**/api/orders', route => route.fulfill({ status: 409, json: { error: 'Fixture complete' } }))
    await pay.click()
    const payload = (await submitted).postDataJSON()
    assert.equal(payload.turnstileToken, 'fresh-challenge-after-expiry')
    assert.equal(payload.email, address)
    assert.equal(submissions, 1)
  })

const altchaConfig = { enabled: true, provider: 'altcha', purpose: 'order_create' }

async function altchaFixture(page) {
  const { customerFixture } = await import('../tests/customer-fixture.ts')
  const { db, env, request } = await customerFixture()
  page.once('close', () => db.close())
  Object.assign(env, {
    ALTCHA_ENABLED: 'true', ALTCHA_HOSTNAMES: 'shop.example.invalid', ALTCHA_HMAC_KEY: randomBytes(32).toString('hex'),
  })
  return request
}

for (const [asset, button] of [['storefront-order-dialogs', '重新加载页面'], ['altcha', '刷新页面']]) {
  check('Mobile checkout recovers after the ' + asset + ' preload stalls across the first click',
    { partner: false }, async page => {
      const request = await altchaFixture(page)
      const buyer = (await request('/api/orders/client', {})).headers.get('Set-Cookie').split(';')[0]
      const queries = []
      await page.route('**/api/orders/verification*', async route => {
        const url = new URL(route.request().url())
        queries.push(url.search)
        const res = await request(url.pathname + url.search, undefined, buyer)
        return route.fulfill({ status: res.status, json: await res.json() })
      })
      const chunk = '**/assets/' + asset + '-*.js'
      const release = Promise.withResolvers()
      let downloads = 0
      await page.route(chunk, async route => {
        downloads++
        await release.promise
        return route.fallback()
      })
      await page.setViewportSize({ width: 393, height: 852 })
      await page.clock.install()
      const reload = page.getByRole('button', { name: button, exact: true })
      try {
        await Promise.all([
          page.waitForRequest(chunk),
          page.waitForResponse('**/api/orders/verification?preload=1'),
          page.goto(origin + '/product/chatgpt#plan-plus', { waitUntil: 'domcontentloaded' }),
        ])
        assert.deepEqual(queries, ['?preload=1'])
        await page.locator('#detail .lnav [data-buy]').click()
        if (asset === 'altcha') {
          await page.locator('.order-verification-body[data-phase=downloading]').waitFor({ state: 'attached' })
        } else {
          await page.getByText('正在打开订单窗口').waitFor()
        }
        await page.clock.fastForward(8000)
        assert.ok(await reload.isHidden())
        await page.clock.fastForward(7001)
        await reload.waitFor()
        assert.ok(!queries.includes('?challenge=altcha'))
      } finally {
        release.resolve()
      }
      await page.locator('.purchase-email-form altcha-widget').getByText('已验证', { exact: true }).waitFor({ timeout: 15000 })
      assert.ok(await reload.isHidden())
      assert.deepEqual(queries, ['?preload=1', '', '?challenge=altcha'])
      assert.equal(downloads, 1)
    })
}

for (const extension of ['js', 'css']) {
  check('Mobile ALTCHA checkout offers a reload after a failed ' + extension + ' preload',
    { partner: false }, async page => {
      await page.setViewportSize({ width: 393, height: 852 })
      await page.route('**/api/orders/verification*', route => route.fulfill({ json: altchaConfig }))
      const asset = '**/assets/altcha-*.' + extension
      await page.route(asset, route => route.fulfill({ status: 404, body: 'Missing release asset' }))
      const missing = page.waitForResponse(asset)
      await page.goto(origin + '/product/chatgpt#plan-plus')
      assert.equal((await missing).status(), 404)
      await page.waitForLoadState('networkidle')
      await page.locator('#detail .lnav [data-buy]').click()
      const widget = page.getByRole('group', { name: '安全验证' })
      await widget.getByRole('alert').filter({ hasText: /加载失败.*刷新页面.*重新填写/ }).waitFor()
      assert.ok(await widget.getByRole('button', { name: '重新验证' }).isHidden())
      assert.ok(await page.getByRole('button', { name: '继续付款' }).isDisabled())
      await page.unroute(asset)
      await Promise.all([
        page.waitForEvent('framenavigated', frame => frame === page.mainFrame()),
        widget.getByRole('button', { name: '刷新页面' }).click(),
      ])
      await page.waitForFunction(() => !!customElements.get('altcha-widget'))
    })
}

check('Mobile ALTCHA checkout stops after one buyer refresh when the browser rejects cookies',
  { partner: false, route: '/product/chatgpt#plan-plus' }, async page => {
    await page.setViewportSize({ width: 393, height: 852 })
    const buy = page.locator('#detail .lnav [data-buy]:enabled')
    await buy.waitFor()
    const calls = []
    await page.route('**/api/orders/verification', route => route.fulfill({ json: altchaConfig }))
    await page.route('**/api/orders/verification?challenge=altcha', route => {
      calls.push('challenge')
      return route.fulfill({ status: 401, json: { error: 'Missing buyer' } })
    })
    await page.route('**/api/orders/client', route => {
      calls.push('refresh')
      return route.fulfill({ json: { ok: true } })
    })
    await buy.click()
    const widget = page.getByRole('group', { name: '安全验证' })
    await widget.getByRole('alert').filter({ hasText: /启用本站 Cookie.*重新验证/ }).waitFor()
    assert.deepEqual(calls, ['challenge', 'refresh', 'challenge'])
    assert.ok(await widget.getByRole('button', { name: '重新验证' }).isEnabled())
    assert.ok(await page.getByRole('button', { name: '继续付款' }).isDisabled())
  })

check('Mobile ALTCHA checkout recovers a missing buyer cookie and submits a fresh proof under the storefront CSP',
  { partner: false, route: '/product/chatgpt#plan-plus', plans: [offer('plus', 'Plus', 13900)] }, async page => {
    const request = await altchaFixture(page)
    await page.locator('#detail .lnav [data-buy]:enabled').waitFor()
    const cookie = async req => await req.headerValue('cookie') ?? ''
    let clients = 0
    await page.route('**/api/orders/client', async route => {
      clients++
      const res = await request('/api/orders/client', {}, await cookie(route.request()))
      return route.fulfill({ headers: { 'Set-Cookie': res.headers.get('Set-Cookie') }, json: await res.json() })
    })
    const headers = await readFile(path.join(dist, '_headers'), 'utf8')
    const csp = headers.match(/Content-Security-Policy: (.+)/)[1]
    await page.route(url => url.origin === origin && url.pathname === '/product/chatgpt', route => route.fulfill({
      body: html, contentType: 'text/html', headers: { 'Content-Security-Policy': csp },
    }))
    let turnstileRequests = 0
    page.on('request', req => { if (new URL(req.url()).hostname === 'challenges.cloudflare.com') turnstileRequests++ })
    const challenges = []
    await page.route('**/api/orders/verification*', async route => {
      const url = new URL(route.request().url())
      const challenge = url.searchParams.get('challenge') === 'altcha'
      if (challenge && !challenges.length) {
        challenges.push(503)
        return route.fulfill({ status: 503, json: { error: 'Fixture unavailable' } })
      }
      const res = await request(url.pathname + url.search, undefined, await cookie(route.request()))
      if (challenge) challenges.push(res.status)
      return route.fulfill({ status: res.status, json: await res.json() })
    })
    await page.setViewportSize({ width: 393, height: 852 })
    await page.clock.install()
    assert.equal((await page.reload()).headers()['content-security-policy'], csp)
    await page.waitForFunction(() => !!customElements.get('altcha-widget'))
    assert.deepEqual(challenges, [], 'preparing the local widget must not request a challenge')
    assert.equal(await page.locator('altcha-widget').count(), 0)
    await page.locator('#detail .lnav [data-buy]').click()
    const form = page.locator('.purchase-email-form')
    const widget = form.getByRole('group', { name: '安全验证' })
    const pay = form.getByRole('button', { name: '继续付款' })
    const passed = widget.locator('altcha-widget').getByText('已验证', { exact: true })
    await widget.getByRole('alert').waitFor()
    await form.getByRole('combobox', { name: /下单邮箱/ }).fill('checkout-fixture@qq.com')
    await form.getByText('我已确认套餐、金额及下单须知。', { exact: true }).click()
    assert.ok(await pay.isDisabled())
    assert.equal(clients, 1)
    assert.ok((await page.context().cookies(origin)).some(item => item.name === '__Host-ymx_buyer'))
    await page.context().clearCookies()
    await widget.getByRole('button', { name: '重新验证' }).click()
    await passed.waitFor({ timeout: 15000 })
    assert.equal(clients, 2)
    assert.deepEqual(challenges, [503, 401, 200])
    assert.ok(await pay.isEnabled())
    assert.ok(await widget.evaluate(el => el.scrollWidth <= el.clientWidth))

    // Verify the browser's exact payload on the local Worker. A simulated conflict
    // keeps the dialog open so we can also check that it obtains another proof.
    await page.route('**/api/orders', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { error: 'Fixture conflict' } }) : route.fallback())
    const [submitted] = await Promise.all([
      page.waitForRequest(req => req.method() === 'POST' && req.url() === origin + '/api/orders'),
      page.waitForRequest(origin + '/api/orders/verification?challenge=altcha'),
      pay.click(),
    ])
    const payload = submitted.postDataJSON()
    assert.ok(payload.altcha)
    assert.ok(!('turnstileToken' in payload))
    assert.equal((await request('/api/orders', payload, await cookie(submitted))).status, 201)
    await passed.waitFor({ timeout: 15000 })
    assert.ok(await pay.isEnabled())
    assert.deepEqual(challenges, [503, 401, 200, 200])
    assert.equal(turnstileRequests, 0)
    assert.equal(await page.locator('link[rel=preconnect][href*="challenges.cloudflare.com"]').count(), 0)
    await page.clock.fastForward(301000)
    await widget.getByText(/过期.*重新验证/).waitFor()
    assert.ok(await pay.isDisabled())
  })

check('English partner cards follow added and removed offers', { locale: 'en', plans: [tiers[0]] },
  async (page, catalog, refresh) => {
    const cards = page.locator('#home-plans a:visible')
    for (const plans of [[tiers[0]], tiers, [tiers[1]]]) {
      catalog.plans = plans
      await refresh()
      // The catalog response can arrive before React commits the refreshed cards.
      await cards.nth(plans.length - 1).waitFor({ state: 'visible' })
      await cards.nth(plans.length).waitFor({ state: 'hidden' })
      assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(n => n.dataset.tier)), plans.map(p => p.id))
      for (const p of plans) {
        const card = page.locator('#home-plans a[data-tier="' + p.id + '"]')
        assert.ok((await card.innerText()).includes('¥' + (p.price_cents / 100).toLocaleString('en-US')))
      }
    }
  })

async function assertProDetail(page) {
  await page.locator('#detail input[value="pro-5x"]:checked').waitFor()
  assert.equal(new URL(page.url()).hash, '#plan-pro-5x')
}

check('Partner keyboard selection opens the scoped harbor subscription detail', {}, async page => {
  await page.locator('#home-plans a[href$="#plan-plus"]').focus()
  await page.keyboard.press('Tab')
  const pro = page.locator('#home-plans a[href$="#plan-pro-5x"]')
  await page.mouse.move(2, 2)
  assert.ok(await pro.evaluate(node => node.matches(':focus-visible')))
  await page.keyboard.press('Enter')
  await assertProDetail(page)
  assert.equal(new URL(page.url()).pathname, '/s/demo/product/chatgpt')
})

check('The first available card stays visible and clickable without CSS :has()', { plans: [tiers[1]] }, async page => {
  await page.locator('#storefront-design').evaluate(host => {
    // Invalidating the pseudo-class also exercises @supports not selector(:has(...)).
    for (const style of host.shadowRoot.querySelectorAll('style')) {
      style.textContent = style.textContent.replaceAll(':has(', ':unsupported-has(')
    }
  })
  const card = page.locator('#home-plans a[data-tier=pro-5x]')
  await card.click()
  await assertProDetail(page)
})

const branding = {
  headline: 'AI 订阅与数字工具服务',
  description: '为个人和团队提供 ChatGPT Plus、Pro 及其他数字工具，可随时查看订单进度。',
}
check('Main shop keeps one visible catalog heading and the merchant meta description across refreshes',
  { partner: false, platformBranding: branding }, async (page, catalog, refresh) => {
    const hero = page.locator('#home h1')
    async function checkHeading() {
      await hero.waitFor()
      assert.equal(await page.locator('h1:visible').count(), 1)
      assert.equal(await hero.innerText(), branding.headline)
      assert.equal(await page.locator('.harbor-hero [data-description]').innerText(), branding.description)
      assert.equal(await page.locator('meta[name=description]').getAttribute('content'), branding.description)
      assert.equal(await page.locator('.store-head, .harbor-extra, .trust, .footer, .site-footer').count(), 0)
      assert.equal(await page.getByText(branding.headline, { exact: true }).count(), 1)
      assert.equal(await page.locator('footer.harbor-footer').count(), 1)
      const heading = await hero.boundingBox()
      const nav = await page.locator('.coast-trust').boundingBox()
      assert.ok(heading.y + heading.height <= nav.y)
    }
    await checkHeading()
    await page.setViewportSize({ width: 390, height: 844 })
    await checkHeading()
    for (const plans of [credits, tiers]) {
      catalog.plans = plans
      await refresh()
      await page.locator('#chatgpt').waitFor({ state: plans === tiers ? 'visible' : 'hidden' })
      await checkHeading()
    }
  })

check('Main shop keeps feedback, policy and public links available without the previous footer',
  { partner: false, plans: [...tiers, ...credits] }, async page => {
    const footer = page.locator('.harbor-footer')
    await footer.waitFor()
    for (const path of ['/help/', '/help/plus-vs-pro', '/pricing', '/about', '/orders']) {
      await footer.locator('a[href="' + path + '"]:visible').first().waitFor()
    }
    assert.equal(await page.locator('.feedback-card').count(), 6)
    assert.equal(await page.locator('#shotImg').getAttribute('src'), null)
    await page.locator('.feedback-card').first().click()
    await page.locator('#shot[open]').waitFor()
    assert.ok(await page.locator('#shotImg').evaluate(img => img.decode().then(() => img.naturalWidth > 0)))
    await page.keyboard.press('Escape')
    await footer.locator('[data-terms]:visible').click()
    await page.locator('#service-terms[open]').waitFor()
    assert.match(await page.locator('#service-terms').innerText(), /30 天质保/)
    await page.keyboard.press('Escape')
    await page.locator('#home-plans a').first().click()
    await page.locator('#detail').waitFor()
    assert.equal(await page.locator('footer:visible').count(), 1)
    await page.locator('.detail-crumb a').click()
    await page.locator('#home').waitFor()
    assert.equal(await page.locator('footer:visible').count(), 1)
  })

async function assertNoExtraSections(page) {
  assert.equal(await page.locator('#examples, .use-cases, [data-jump="examples"]').count(), 0)
  assert.equal(await page.getByText(/看看 ChatGPT 能做什么|看使用示例/).count(), 0)
  assert.equal(await page.locator('.home-hero-links, #chatgpt nav[aria-label="套餐与售后"], #chatgpt [data-store-contact]').count(), 0)
}

check('Mobile lighthouse and boats respect reduced motion, pause and resume', { partner: false }, async page => {
  await page.setViewportSize({ width: 390, height: 844 })
  const control = page.locator('.motion-switch')
  await page.locator('#home-plans').waitFor()
  assert.ok(await control.isHidden())
  const animations = () => page.locator('#home').evaluate(home =>
    home.getAnimations({ subtree: true })
      .filter(animation => ['lamp-light', 'lamp-sweep', 'harbor-float', 'harbor-drift', 'glimmer'].includes(animation.animationName))
      .map(animation => [animation.animationName, animation.playState]))
  assert.deepEqual(await animations(), [])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await control.waitFor()
  const active = await animations()
  assert.equal(active.filter(([name]) => name === 'harbor-float').length, 5)
  assert.deepEqual(new Set(active.map(([name]) => name)), new Set(['lamp-light', 'lamp-sweep', 'harbor-float', 'harbor-drift', 'glimmer']))
  await control.click()
  assert.deepEqual((await animations()).map(([, state]) => state), active.map(() => 'paused'))
  await control.click()
  assert.deepEqual((await animations()).map(([, state]) => state), active.map(() => 'running'))
})

check('Mobile purchase video opens on demand and links to the product guide with the home logo',
  { partner: false, platformBranding: { ...branding, logo: '/brands/shop.svg' } }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const guide = page.locator('.mobile-actions [data-scroll=steps]')
    const colors = () => guide.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor])
    const logo = () => page.locator('.shop-header .brand').evaluate(el => getComputedStyle(el, '::before').backgroundImage)
    await guide.waitFor()
    const homeLogo = await logo()
    assert.match(homeLogo, /sunrise\.svg/)
    const normal = await colors()
    await guide.hover()
    assert.deepEqual(await colors(), normal)
    const dialog = page.getByRole('dialog', { name: '如何购买' })
    const video = page.locator('#purchase-guide video')
    assert.equal(await video.getAttribute('src'), null)
    await guide.click()
    await dialog.waitFor()
    assert.equal(page.url(), origin + '/')
    await page.waitForFunction(() => {
      const player = document.querySelector('#storefront-design').shadowRoot.querySelector('#purchase-guide video')
      return player.currentTime > 0 && !player.paused && player.playsInline && player.muted
    })
    const playback = await video.evaluate(player => ({
      width: player.videoWidth, height: player.videoHeight, display: player.clientWidth,
    }))
    assert.ok(playback.width >= 1920 && playback.height >= 1600)
    assert.ok(playback.display >= 360 && playback.display <= 390)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('#purchase-guide video:not([src])').waitFor({ state: 'attached' })
    assert.ok(await video.evaluate(player => player.paused && player.currentTime === 0))
    await guide.click()
    await dialog.getByRole('link', { name: /文字版购买流程/ }).click()
    await page.locator('#detail').waitFor()
    assert.equal(new URL(page.url()).hash, '#steps')
    assert.equal(await logo(), homeLogo)
    assert.ok(await page.locator('.shop-header .shop-brand-avatar').isHidden())
    await page.setViewportSize({ width: 1200, height: 940 })
    await page.locator('.shop-header .shop-brand-avatar').waitFor()
    assert.equal(await logo(), 'none')
  })

check('Partner video errors preserve scoped instructions and allow a retry', { partner: true }, async page => {
  const guide = page.getByRole('link', { name: '如何购买' })
  const dialog = page.getByRole('dialog', { name: '如何购买' })
  await page.route('**/harbor/purchase-guide.mp4', route => route.abort())
  await guide.click()
  await dialog.getByRole('status').waitFor()
  assert.equal(await dialog.locator('a').getAttribute('href'), '/s/demo/product/chatgpt#steps')
  await dialog.getByRole('button', { name: '关闭购买视频' }).click()
  await page.unroute('**/harbor/purchase-guide.mp4')
  await guide.click()
  await dialog.locator('video').evaluate(player => player.play())
  assert.ok(await dialog.getByRole('status').isHidden())
  await page.mouse.click(2, 2)
  await dialog.waitFor({ state: 'hidden' })
})

check('Mobile harbor shortcuts share FAQ answers and retain feedback, footer and order navigation',
  { partner: false, plans: [...tiers, ...credits], platformBranding: branding }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const dock = page.locator('.harbor-dock')
    await page.locator('#home-plans').waitFor()
    assert.ok(await dock.isHidden())
    const services = page.locator('.harbor-services a:visible')
    await services.first().scrollIntoViewIfNeeded()
    assert.ok(await services.evaluateAll(links => links.every(link => link.offsetHeight >= 52)))
    await page.locator('.coast-trust [data-action=invoice]').click()
    const support = page.locator('.support-contacts-dialog')
    await support.waitFor()
    assert.match(await support.innerText(), /开票/)
    await page.keyboard.press('Escape')
    await support.waitFor({ state: 'hidden' })
    await page.locator('.harbor-question[aria-controls=invoice-tips]').click()
    await page.locator('#invoice-tips').waitFor()
    const faq = page.locator('.harbor-question[aria-controls=invoice-tips]')
    assert.equal(await faq.getAttribute('aria-expanded'), 'true')
    await faq.click()
    assert.ok(await page.locator('#invoice-tips').isHidden())
    await page.locator('[aria-controls=home-feedback]').click()
    await page.locator('.feedback-card').first().waitFor()
    assert.equal(await page.locator('.feedback-controls button svg:visible').count(), 2)
    await page.getByRole('button', { name: '下一条反馈' }).click()
    await page.waitForFunction(() => document.querySelector('#storefront-design').shadowRoot.getElementById('why').scrollLeft > 0)
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    await dock.waitFor()
    await page.locator('[aria-controls=harbor-links]').click()
    await page.locator('.harbor-footer a[href="/pricing"]').waitFor()
    const dockTop = (await dock.boundingBox()).y
    const footerItems = page.locator('.harbor-links :is(a,button):visible, .harbor-signature a:visible')
    assert.ok(await footerItems.evaluateAll((items, limit) => items.every(item => {
      const rect = item.getBoundingClientRect()
      return rect.bottom <= limit && item.contains(item.getRootNode().elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    }), dockTop), 'all expanded footer links should be reachable above the dock without another scroll')
    await dock.locator('[aria-current]').click()
    await dock.waitFor({ state: 'hidden' })
    await page.locator('.harbor-quick').scrollIntoViewIfNeeded()
    await dock.locator('[data-action=orders]').click()
    await page.waitForURL(origin + '/orders')
    await dock.waitFor({ state: 'hidden' })
  })

check('Mobile shop keeps all four plan shortcuts without the secondary links',
  { partner: false, announcement: notice, platformBranding: branding }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const plans = page.locator('#home-plans')
    await plans.waitFor()
    assert.deepEqual(await plans.locator('em').allTextContents(), ['¥128.5/月', '¥623/月', '¥1,234/月', '¥3,200/月'])
    const bounds = await plans.boundingBox()
    assert.ok(bounds.y > 0 && bounds.y + bounds.height <= 844)
    await assertNoExtraSections(page)
    assert.deepEqual(await plans.locator('a:visible').evaluateAll(links => links.map(link => link.pathname + link.hash)),
      tiers.map(tier => '/product/chatgpt#plan-' + tier.id))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await plans.locator('a[href$="#plan-pro-20x"]').click()
    const selectedPrice = page.locator('#opts .opt:has(input[value="pro-20x"]:checked) .p')
    await selectedPrice.waitFor()
    assert.match(await selectedPrice.innerText(), /¥1,234\s*\/月/)
  })

check('Workers partner edits branding on mobile and sees it on the original shop link', {}, async page => {
  const { customerFixture } = await import('../tests/customer-fixture.ts')
  const { encode } = await import('fast-png')
  const s = await customerFixture()
  try {
    const agent = await s.agent('原店名')
    const slug = agent.id.slice(0, 6)
    await page.route(origin + '/api/**', async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (!url.pathname.startsWith('/api/partner/') && url.pathname !== '/api/catalog') return route.fallback()
      const response = await s.request(url.pathname + url.search, req.postData() ? req.postDataJSON() : undefined, agent.cookie)
      return route.fulfill({ status: response.status, json: await response.json() })
    })
    await page.setViewportSize({ width: 375, height: 812 })
    const openSettings = async () => {
      await page.goto(origin + '/partner')
      await page.getByRole('tab', { name: '店铺形象' }).click()
      await page.locator('#shop-brand-name').waitFor()
    }
    await openSettings()
    const description = '欢迎来到远山商店\n按需选择服务'
    await page.locator('#shop-brand-name').fill('远山商店')
    await page.locator('#shop-pageTitle').fill('远山 · 服务目录')
    await page.locator('#shop-description').fill(description)
    await page.getByLabel('选择店铺 Logo').setInputFiles({
      name: 'shop.png', mimeType: 'image/png',
      buffer: Buffer.from(encode({ width: 4, height: 4, data: new Uint8Array(64).fill(255) })),
    })
    await page.locator('.branding-preview .shop-brand-logo:visible').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const save = async () => {
      await page.getByRole('button', { name: '保存店铺形象' }).click()
      await page.getByText('店铺形象已更新').waitFor()
    }
    await save()
    await page.goto(origin + '/s/' + slug)
    await page.locator('.site-header .shop-brand-logo:visible').waitFor()
    assert.equal(await page.locator('.site-header .shop-brand-name').innerText(), '远山商店')
    assert.equal(await page.title(), '远山 · 服务目录')
    assert.equal(await page.locator('meta[name=description]').getAttribute('content'), description)
    assert.equal(await page.locator('.harbor-hero [data-description]:visible').innerText(), description)
    await page.setViewportSize({ width: 1280, height: 900 })
    await openSettings()
    assert.equal(await page.locator('#shop-description').inputValue(), description)
    await page.getByRole('button', { name: '移除' }).click()
    for (const field of ['brand-name', 'pageTitle', 'description']) await page.locator('#shop-' + field).fill('')
    await save()
    await page.goto(origin + '/s/' + slug)
    await page.locator('.site-header .shop-brand-name').filter({ hasText: '原店名' }).waitFor()
    assert.equal(await page.title(), '原店名')
    assert.equal(await page.locator('.shop-brand-logo').count(), 0)
  } finally {
    s.db.close()
  }
})

check('Partner header retains support and order access without the secondary links',
  { supportContacts: { email: 'partner@example.test' } }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('#home-plans').waitFor()
    assert.equal(await page.locator('#home .store-head').isVisible(), false)
    await assertNoExtraSections(page)
    await page.locator('.site-header .shop-menu').click()
    await page.locator('#shop-nav .harbor-support').click()
    const dialog = page.locator('.support-contacts-dialog')
    assert.equal(await dialog.locator('dd').innerText(), 'partner@example.test')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('.site-header').getByRole('button', { name: '我的订单' }).click()
    await page.locator('.orders-page').waitFor()
    assert.equal(new URL(page.url()).pathname, '/s/demo/orders')
  })

check('Partner price refresh keeps focus and relisting ChatGPT does not restore secondary links',
  { plans: [...tiers, ...credits] }, async (page, catalog, refresh) => {
    const plus = page.locator('#home-plans a[href$="#plan-plus"]')
    await plus.waitFor()
    await assertNoExtraSections(page)
    assert.ok(await page.locator('.site-header .shop-support').isVisible())
    assert.equal(await page.locator('#home h1').textContent(), 'Demo')
    await plus.focus()
    assert.ok(await plus.evaluate(node => node.matches(':focus')))
    catalog.plans[0].price_cents = 14100
    await refresh()
    await page.locator('#home-plans a[data-tier=plus] em').filter({ hasText: '¥141' }).waitFor()
    assert.ok(await plus.evaluate(node => node.matches(':focus')))
    catalog.plans = credits
    await refresh()
    await page.locator('#chatgpt').waitFor({ state: 'hidden' })
    assert.ok(await page.locator('.harbor-hero').isVisible())
    assert.ok(await page.locator('#codex').isVisible())
    catalog.plans = [tiers[1], ...credits]
    await refresh()
    await page.locator('#home-plans').waitFor()
    await assertNoExtraSections(page)
    assert.equal(await page.locator('#home-plans a:visible').count(), 1)
    await page.locator('#home-plans a[data-tier=pro-5x]:visible').waitFor()
  })

check('A paused single-plan partner keeps the actual price and sale status on its harbor card',
  { plans: [tiers[3]] }, async (page, catalog, refresh) => {
    await page.setViewportSize({ width: 320, height: 740 })
    const card = page.locator('#home-plans a:visible')
    await card.waitFor()
    catalog.checkoutEnabled = false
    await refresh()
    await card.getByText('暂未开放', { exact: true }).waitFor()
    assert.equal(await card.locator('em').textContent(), '¥3,200/月')
    await card.click()
    await page.locator('#opts input[value="pro-25x"]:checked').waitFor()
    assert.ok(await page.locator('.lnav [data-buy]').isDisabled())
  })

for (const scenario of [
  { route: '/product/chatgpt#plan-plus', plans: [tiers[1]], next: '#plan-pro-5x', amount: '¥623' },
  { route: '/product/codex-credits#plan-codex-credits-250', plans: [credits[1]], next: '#plan-codex-credits-500', amount: '¥186' },
]) {
  check('A stale shop link requires a new choice ' + scenario.route, scenario, async page => {
    await page.locator('.site-header .shop-brand-name').waitFor()
    const stale = page.locator('.unavailable-plan')
    assert.equal(await page.locator('[data-buy]:visible, .summary-cta:visible, .mobile-purchase-bar:visible').count(), 0)
    await stale.waitFor()
    assert.equal(await stale.locator('h1').innerText(), '该套餐已下架')
    assert.ok(!(await stale.innerText()).includes('上次报价'))
    const option = stale.getByRole('button').filter({ hasText: scenario.amount })
    await option.click()
    assert.equal(new URL(page.url()).hash, scenario.next)
    await page.locator('#detail .lnav [data-buy]:enabled, .summary-cta:enabled').first().waitFor()
    assert.ok((await page.locator('#bagPrice:visible, .summary-total .total-price:visible').first().innerText()).includes(scenario.amount))
  })
}

check('Removing the selected plan shows its last shop quote and requires an explicit replacement',
  { route: '/product/chatgpt#plan-plus' }, async (page, catalog, refresh) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('#detail .lnav [data-buy]:enabled').waitFor()
    catalog.plans[0].delisted = 1
    await refresh()
    await page.waitForFunction(() => !document.querySelector('#storefront-design')?.shadowRoot.querySelector('#detail [data-buy]:enabled'))
    const stale = page.locator('.unavailable-plan')
    assert.equal(await stale.count(), 1)
    assert.equal(await page.locator('[data-buy]:visible, .mobile-purchase-bar:visible').count(), 0)
    assert.match(await stale.innerText(), /Plus.*¥128\.5/)
    await stale.getByRole('button').filter({ hasText: 'Pro 10X' }).click()
    await assertProDetail(page)
  })

check('A new plan fragment updates the selection on the same English detail page',
  { locale: 'en', route: '/product/chatgpt#plan-plus' }, async page => {
    await page.locator('#opts input[value=plus]:checked').waitFor()
    assert.equal(await page.locator('#detail .summary-questions').count(), 0)
    await page.evaluate(() => { location.hash = 'plan-pro-5x' })
    await page.locator('#opts input[value=pro-5x]:checked').waitFor()
    assert.ok((await page.locator('#detail .summary-total .total-price').innerText()).includes('623'))
  })

// Deliberately emulate a stale catalog. None of these old stock prices should
// revive the former checkout, even on a bookmarked supplier product route.
const stock = { delivery_type: 'stock', stock_available: 3, description: '付款后自动发货' }
const account = { ...offer('custom-account', 'Plus 1 个月', 8500), ...stock,
  product_name: 'ChatGPT Plus 成品号', product_id: 'custom-gpt', supply_kind: 'gpt-account' }
const sms = { ...offer('custom-sms-once', '单次接码', 800), ...stock,
  product_name: 'Codex 接码', product_id: 'custom-sms', supply_kind: 'codex-sms' }
const legacySms = { ...offer('codex-sms-once', 'Codex 接码', 1000), product_id: 'codex-sms' }
const muse = { ...offer('custom-muse-1', 'Muse 1 亿', 16900), ...stock,
  product_name: 'MuseAI', product_id: 'custom-muse', delivery_provider: 'muse' }
const assistedPlans = [...tiers, ...credits, muse, account, sms, legacySms]
const mainShop = { partner: false, plans: assistedPlans, supportContacts: { email: 'main@example.test' } }
const partnerShop = { partner: true, plans: assistedPlans, supportContacts: { email: 'partner@example.test' } }
const contactAction = 'button[data-action="account-support"]'
const externalAction = 'a[data-sms-shortcut]'
const oldProductIds = ['gpt-plus', 'custom-gpt', 'codex-sms', 'custom-sms']
const retiredLinks = oldProductIds.map(id => 'a[href*="/product/' + id + '"]').join(', ')

test('SMS shortcut uses the intended product destination', () => {
  const target = new URL(SMS_PURCHASE_URL)
  assert.equal(target.protocol, 'https:')
  assert.equal(target.host, 'aisvip1688.com')
  assert.equal(target.pathname, '/products/us-sms-verification')
  assert.equal(target.search + target.hash, '')
})

async function checkAccount(page, scope, locale, contacts) {
  const button = scope.locator(contactAction)
  await button.waitFor()
  const copy = await scope.innerText()
  assert.match(copy, /¥90\b/)
  assert.match(copy, locale === 'en' ? /manual delivery/i : /人工发货/)
  assert.doesNotMatch(copy, /¥85\b|自动发货|自动交付|automatic delivery/i)
  assert.equal(await button.innerText(), locale === 'zh-CN' ? '联系客服' : 'Contact support')
  assert.equal(await scope.locator(retiredLinks).count(), 0)
  const before = page.url()
  await button.click()
  const dialog = page.locator('.support-contacts-dialog')
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /¥90\b/)
  assert.equal(await dialog.locator('dd').innerText(), contacts.email)
  assert.equal(page.url(), before)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
}

async function checkSms(scope, locale) {
  const link = scope.locator(externalAction)
  await link.waitFor()
  assert.equal(await link.getAttribute('href'), SMS_PURCHASE_URL)
  assert.equal(await link.getAttribute('target'), '_blank')
  assert.deepEqual((await link.getAttribute('rel')).split(/\s+/).sort(), ['noopener', 'noreferrer'])
  const copy = await scope.innerText()
  assert.ok(copy.includes(locale === 'en' ? 'Out of stock here' : '本站缺货'), copy)
  assert.doesNotMatch(copy, /¥(?:8|10)\b|自动发货|自动交付|automatic delivery/i)
}

async function openSearch(page) {
  const button = page.locator('.header-search')
  if (!(await button.isVisible())) await page.locator('.site-header .shop-menu').click()
  await button.click()
  const search = page.locator('.design-catalog-dialog')
  await search.locator('.store-search input').waitFor()
  return search
}

for (const [shop, locale, width] of [[mainShop, 'zh-CN', 1200], [mainShop, 'en', 390], [partnerShop, 'zh-CN', 390]]) {
  check('Account support and external SMS on home and search ' + locale + ' ' + width,
    { ...shop, locale }, async page => {
      await page.setViewportSize({ width, height: 844 })
      const home = page.locator('#home')
      const accountCard = '.harbor-partner-card:has(' + contactAction + ')'
      const smsCard = '.harbor-tools:has(' + externalAction + ')'
      if (!shop.partner) {
        // The primary catalog links to detail pages. The other layouts use inline controls.
        await home.locator('.account-link').click()
        await page.waitForURL(origin + '/product/gpt-plus')
        await checkAccount(page, page.locator('.service-info .detail-offer'), locale, shop.supportContacts)
        await page.locator('.info-more').click()
        const direct = home.locator('a[data-sms-shortcut]')
        await direct.waitFor()
        assert.equal(await direct.getAttribute('href'), SMS_PURCHASE_URL)
        assert.equal(await direct.getAttribute('target'), '_blank')
        assert.deepEqual((await direct.getAttribute('rel')).split(/\s+/).sort(), ['noopener', 'noreferrer'])
        await page.goto(origin + '/#info-codex-sms')
        await page.waitForURL(origin + '/product/codex-sms')
        await checkSms(page.locator('.service-info .detail-offer'), locale)
        await page.locator('.info-more').click()
        await home.waitFor()
      } else {
        await checkAccount(page, home.locator(accountCard), locale, shop.supportContacts)
        await checkSms(home.locator(smsCard), locale)
      }
      // The only allowed product link here is the main shop's contact-only page.
      const assistedLinks = home.locator(retiredLinks)
      if (!shop.partner) {
        assert.equal(await assistedLinks.count(), 1)
        assert.equal(await assistedLinks.getAttribute('href'), '/product/gpt-plus')
      } else assert.equal(await assistedLinks.count(), 0)
      for (const id of ['codex-credits', 'muse']) {
        assert.ok(await home.locator('a[href*="/product/' + id + '"]').first().isVisible(), id)
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const search = await openSearch(page)
      const query = search.locator('.store-search input')
      await query.fill(locale === 'zh-CN' ? '美国短信接码' : 'US SMS verification')
      await checkSms(search.locator('.store-product:has(' + externalAction + ')'), locale)
      assert.equal(await search.locator(retiredLinks).count(), 0)
      await query.fill(locale === 'zh-CN' ? 'ChatGPT Plus 成品号' : 'ChatGPT Plus account')
      await checkAccount(page, search.locator('.store-product:has(' + contactAction + ')'), locale, shop.supportContacts)
      await search.waitFor({ state: 'hidden' })
    })
}

check('Main product cards open matching details and return to the catalog', mainShop, async page => {
  const grid = page.locator('#more-products')
  const hero = page.locator('.shop-product .detail-hero:visible')
  await grid.waitFor()
  assert.equal(await grid.locator('.harbor-services a:visible').count(), 5)
  assert.equal(await page.locator('.harbor-tools a:visible').count(), 2)
  await page.locator('.shop-support').click()
  const support = page.locator('.support-contacts-dialog')
  await support.waitFor()
  await page.keyboard.press('Escape')
  await support.waitFor({ state: 'hidden' })
  for (const [path, title] of [
    ['/product/gpt-plus', 'ChatGPT Plus 成品号'],
    ['#info-claude-api', 'Claude API'], ['#info-gemini-pro', 'Gemini Pro'],
    ['/product/codex-credits', 'Codex 点数'], ['/product/muse', 'MuseAI'],
  ]) {
    const info = path.startsWith('#') || path === '/product/gpt-plus'
    // The entire card opens details, including the space around the price.
    await page.locator('#home :is(.harbor-tools, .harbor-services) a[href$="' + path + '"]').click()
    await hero.waitFor()
    assert.ok((await hero.locator('h1').innerText()).includes(title))
    assert.ok(await hero.locator('.detail-offer .detail-primary').isVisible())
    assert.ok(await hero.evaluate(el => el.getBoundingClientRect().top < innerHeight))
    if (info) {
      assert.equal(await page.locator('.purchase-workspace,.service-summary-buy,.mobile-purchase-bar').count(), 0)
      await hero.locator('.info-more').click()
    } else await page.locator('#shop-nav').getByText('全部商品').click()
    await grid.waitFor()
    if (!info) {
      await page.waitForFunction(() => window.scrollY < 2)
      continue
    }
    await page.waitForFunction(() => {
      const card = document.querySelector('#storefront-design')?.shadowRoot?.querySelector('#more-products a')
      const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom
      const sectionTop = card?.closest('#more-products').getBoundingClientRect().top
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 1
      return card && card.getBoundingClientRect().bottom <= innerHeight &&
        sectionTop >= headerBottom - 1 && (atEnd || sectionTop <= headerBottom + 16)
    })
  }
})

check('Assisted detail links respect a hidden catalog entry', { ...mainShop, hiddenProductIds: ['custom-gpt'], route: '/#info-gpt-plus' }, async page => {
  await page.locator('.empty-orders h1').filter({ hasText: '已下架' }).waitFor()
  assert.equal(await page.locator('.service-info, .purchase-workspace, .mobile-purchase-bar').count(), 0)
})

for (const [id, locale] of [['gpt-plus', 'zh-CN'], ['custom-gpt', 'en'], ['codex-sms', 'en'], ['custom-sms', 'zh-CN']]) {
  check('Old bookmark cannot reopen local checkout ' + id, { ...mainShop, locale, route: '/product/' + id }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const detail = page.locator('main#main-content')
    if (id.includes('sms')) await checkSms(detail, locale)
    else await checkAccount(page, detail, locale, mainShop.supportContacts)
    assert.equal(await page.locator('.purchase-workspace, .summary-cta, .service-summary-buy, .mobile-purchase-bar').count(), 0)
    assert.equal(await detail.locator(retiredLinks).count(), 0)
  })
}

for (const [scope, options] of [
  ['hidden main-store products', { ...mainShop, hiddenProductIds: ['custom-gpt', 'codex-sms'] }],
  ['unlisted partner products', { ...partnerShop, plans: [...tiers, ...credits, muse] }],
]) {
  check('No assisted purchase shortcuts for ' + scope, options, async page => {
    await page.locator('#home #codex').waitFor()
    assert.equal(await page.locator('.tile-wide:visible, #codex .codex-item:has([data-sms-shortcut]):visible').count(), 0)
    assert.ok(await page.locator('#codex a[data-action="product/codex-credits"]').isVisible())
    const search = await openSearch(page)
    await search.locator('a[href*="/product/codex-credits"]').waitFor()
    assert.equal(await search.locator([contactAction, externalAction, retiredLinks].join(', ')).count(), 0)
    for (const id of oldProductIds) {
      await page.goto(origin + (options.partner ? '/s/demo' : '') + '/product/' + id)
      await page.locator('.empty-orders h1').filter({ hasText: '已下架' }).waitFor()
      assert.equal(await page.locator([contactAction, externalAction, '.mobile-purchase-bar'].join(', ')).count(), 0)
    }
  })
}

for (const isolated of [sms, account]) {
  const regular = { ...stock, ...offer('custom-normal', '普通规格', 1800), product_name: '普通服务', product_id: 'custom-mixed' }
  const mapped = { ...isolated, product_id: regular.product_id, product_name: regular.product_name }
  check('Mixed service keeps independent checkout alongside ' + isolated.supply_kind,
    { ...mainShop, plans: [mapped, regular], locale: 'en' }, async page => {
      const home = page.locator('#home')
      await home.locator(isolated === sms ? externalAction : '.account-link').waitFor()
      await home.locator('a[href="/product/custom-mixed"]').click()
      const options = page.locator('.service-product-options')
      await options.waitFor()
      assert.equal(await options.locator('.service-specs button').count(), 1)
      assert.match(await options.innerText(), /普通规格/)
      assert.match(await options.innerText(), /¥18/)
      assert.ok(await options.locator('.primary-action').isEnabled())
      assert.equal(await options.locator([contactAction, externalAction].join(', ')).count(), 0)
    })
}

check('Main catalog uses the external Apple store and configured invoice support without an invoice form',
  { partner: false, supportContacts: { wechat: 'demo-shop', email: 'orders@example.test' } }, async page => {
    const apple = page.locator('.harbor-services [data-apple-id-shortcut]')
    await apple.waitFor()
    assert.equal(await apple.getAttribute('href'), appleIdPurchaseUrl)
    assert.equal(await apple.getAttribute('target'), '_blank')
    assert.deepEqual((await apple.getAttribute('rel')).split(/\s+/).sort(), ['noopener', 'noreferrer'])
    const dialog = page.locator('.support-contacts-dialog')
    for (const trigger of ['.harbor-assurances [data-action=invoice]', '.coast-order-tools button:first-child']) {
      await page.locator(trigger).click()
      await dialog.waitFor()
      assert.equal(await dialog.locator('.coast-wx-banner strong').innerText(), 'demo-shop')
      assert.equal(await dialog.locator('input, form').count(), 0)
      assert.ok(await dialog.getByRole('button', { name: '复制微信号' }).isVisible())
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      if (trigger.startsWith('.harbor')) await page.locator('.nav-orders').click()
    }
  })

for (const [product, inline, dock] of [
  ['chatgpt', '#detail .lnav [data-buy]', '#detail .bag:not([inert]) [data-buy]'],
  ['codex-credits', '.purchase-workspace .summary-cta', '.mobile-purchase-bar:not([inert]) button'],
  ['muse', '.service-summary-buy', '.service-mobile-purchase button'],
]) {
  check('Mobile purchase bar stays accessible when the header clips ' + product,
    { ...mainShop, route: '/product/' + product }, async page => {
      await page.setViewportSize({ width: 390, height: 740 })
      const button = page.locator(inline)
      const sticky = page.locator(dock)
      await button.waitFor()
      const reveal = async pixels => {
        await button.evaluate(async (element, visible) => {
          await document.fonts.ready
          // A late catalog refresh can change the height of the note above the button.
          for (let frame = 0; frame < 10; frame++) {
            const header = document.querySelector('.site-header').getBoundingClientRect().bottom
            const delta = element.getBoundingClientRect().bottom - header - visible
            if (Math.abs(delta) < 1) break
            window.scrollBy({ top: delta, behavior: 'instant' })
            await new Promise(resolve => requestAnimationFrame(resolve))
          }
        }, pixels)
        const header = await page.locator('.site-header').boundingBox()
        const box = await button.boundingBox()
        assert.ok(Math.abs(box.y + box.height - header.y - header.height - pixels) < 1, JSON.stringify({ box, header, pixels }))
      }
      const { height } = await button.boundingBox()
      await reveal(height + 20)
      await sticky.waitFor({ state: 'hidden' })
      await reveal(1)
      await sticky.waitFor()
      await reveal(Math.floor(height * 0.75))
      assert.ok(await sticky.isVisible())
      await reveal(Math.ceil(height * 0.85))
      await sticky.waitFor({ state: 'hidden' })
      await reveal(4)
      await sticky.waitFor()
      await page.setViewportSize({ width: 1200, height: 740 })
      await sticky.waitFor({ state: 'hidden' })
    })
}

check('Mobile catalog exposes buying guides before expanding the footer and requests only the small painting',
  { partner: false, plans: [...tiers, ...credits] }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    const footer = page.locator('.harbor-footer')
    await footer.waitFor()
    assert.equal(await footer.locator('[aria-controls=harbor-links]').getAttribute('aria-expanded'), 'false')
    for (const href of ['/pricing', '/about', '/help/recharge-or-account', '/help/plus-vs-pro']) {
      assert.equal(await footer.locator('a[href="' + href + '"]:visible').count(), 1, href)
    }
    const artwork = () => page.evaluate(() => performance.getEntriesByType('resource')
      .map(r => new URL(r.name).pathname).filter(p => p.startsWith('/harbor/watercolor')))
    await page.waitForLoadState('networkidle')
    assert.deepEqual(await artwork(), ['/harbor/watercolor-mobile.webp'])
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/harbor/watercolor.webp')))
    assert.equal(await footer.locator('a[href="/help/recharge-or-account"]:visible').count(), 1)
  })

for (const trigger of ['catalog', 'conflict']) {
  check('Checkout requires a new confirmation after price change via ' + trigger,
    { partner: false, route: '/product/chatgpt#plan-pro-5x' }, async (page, catalog, refresh) => {
      await page.setViewportSize({ width: trigger === 'catalog' ? 1440 : 390, height: 844 })
      const attempts = []
      await page.route('**/api/orders/verification*', r => r.fulfill({ json: { enabled: false, purpose: 'order_create' } }))
      await page.route('**/api/orders', r => {
        if (r.request().method() !== 'POST') return r.fallback()
        const { plan, expectedPrice } = r.request().postDataJSON()
        attempts.push([plan, expectedPrice])
        return r.fulfill({ status: 409, json: { error: '套餐价格已更新，请刷新后重新确认。' } })
      })
      const buy = page.locator('#detail .lnav [data-buy]')
      const form = page.locator('.purchase-email-form')
      const pay = form.getByRole('button', { name: '继续付款' })
      async function openAndConfirm() {
        await buy.click()
        await form.getByRole('combobox', { name: /下单邮箱/ }).fill('checkout-fixture@qq.com')
        assert.ok(await pay.isDisabled())
        await form.getByText('我已确认套餐、金额及下单须知。', { exact: true }).click()
      }
      await openAndConfirm()
      const expected = []
      if (trigger === 'conflict') {
        await pay.click()
        expected.push(['pro-5x', 62300])
        await page.locator('.quote-change').waitFor()
        await refresh()
        assert.equal(await pay.count(), 0)
        await page.getByRole('button', { name: '返回重新确认' }).click()
        await page.locator('.purchase-flow').waitFor({ state: 'hidden' })
        await buy.click()
        await page.locator('.quote-change').waitFor()
        assert.equal(await pay.count(), 0)
      }
      catalog.plans.find(p => p.id === 'pro-5x').price_cents = 70500
      await refresh()
      await page.locator('.quote-change').filter({ hasText: '705.00' }).waitFor()
      assert.equal(await pay.count(), 0)
      assert.deepEqual(attempts, expected)
      await page.getByRole('button', { name: '返回重新确认' }).click()
      await page.locator('.purchase-flow').waitFor({ state: 'hidden' })
      await openAndConfirm()
      assert.equal(await page.locator('.flow-price').textContent(), '¥705.00')
      await pay.click()
      await page.locator('.quote-change').waitFor()
      assert.deepEqual(attempts, [...expected, ['pro-5x', 70500]])
    })
}

check('Mobile V10 defers search assets, focuses the delayed input and reuses it on reopen',
  { partner: false }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const assets = []
    page.on('request', request => {
      const path = new URL(request.url()).pathname
      if (/\/assets\/(product-catalog|home-guidance)-.*\.(js|css)$/.test(path)) assets.push(path)
    })
    await page.reload()
    await page.locator('#home-plans').waitFor()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(assets, [])

    let release
    const loading = new Promise(resolve => { release = resolve })
    await page.route('**/assets/product-catalog-*.js', async route => {
      await loading
      await route.fallback()
    })
    const dialog = page.locator('.design-catalog-dialog')
    try {
      await page.locator('.shop-menu').click()
      await page.locator('.header-search').click()
      await dialog.getByRole('status').waitFor()
    } finally {
      release()
    }
    const input = dialog.locator('.store-search input')
    await input.waitFor()
    assert.ok(await input.evaluate(node => node.matches(':focus')))
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('.shop-menu').click()
    await openSearch(page)
    assert.equal(assets.filter(path => path.endsWith('.js')).length, 1)
    assert.ok(assets.every(path => path.includes('product-catalog')))
  })

check('A failed search download leaves the selected plan and checkout usable',
  { partner: false }, async page => {
    await page.route('**/assets/product-catalog-*.js', route => route.abort())
    await page.locator('#home-plans').waitFor()
    await page.locator('.header-search').click()
    const dialog = page.locator('.design-catalog-dialog')
    await dialog.getByRole('alert').getByRole('button', { name: '重新加载页面' }).waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('#home-plans a[href$="#plan-plus"]').click()
    await page.locator('#opts input[value=plus]:checked').waitFor()
    await page.locator('#detail .lnav [data-buy]:enabled').click()
    await page.locator('.purchase-email-form').waitFor()
  })

for (const partner of [false, true]) {
  check('Language switch preserves the storefront layout, active quote and product links ' + partner,
    { partner, plans: [...tiers, ...credits] }, async page => {
      const card = page.locator('#home-plans a[data-tier="pro-20x"]')
      await card.waitFor()
      const href = await card.getAttribute('href')
      await page.locator('.language-button').click()
      await page.locator('.language-button[lang="zh-CN"]').waitFor()
      assert.equal(await card.getAttribute('href'), href)
      assert.match(await card.innerText(), /Pro 20X/)
      await card.click()
      await page.locator('#opts input[value="pro-20x"]:checked').waitFor()
      assert.match(await page.locator('#steps .purchase-reading').innerText(), /Pro 200/)
      assert.equal(await page.locator('#bagPrice').innerText(), '¥1,234 /mo')
      await page.locator('.language-button').click()
      assert.match(await page.locator('#bagName').innerText(), /Pro 20X/)
      assert.equal(new URL(page.url()).hash, '#plan-pro-20x')
    })
}

check('Partner credit guide uses its own pack prices in both languages on mobile',
  { plans: credits, route: '/product/codex-credits#plan-codex-credits-500' }, async page => {
    await page.setViewportSize({ width: 390, height: 844 })
    const guide = page.locator('.purchase-reading')
    assert.match(await guide.innerText(), /每 100 点 ¥37\.20/)
    await page.locator('.shop-menu').click()
    await page.locator('.language-button').click()
    assert.match(await guide.innerText(), /¥37\.20 per 100 credits/)
    assert.equal(await guide.locator('a[href="/pricing"], a[href^="/help/"]').count(), 0)
    await page.locator('.plan-option.is-selected #plan-codex-credits-500').waitFor()
    assert.match(await page.locator('.pack-offer .summary-total').innerText(), /¥186/)
    assert.equal(new URL(page.url()).pathname, '/s/demo/product/codex-credits')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  })

check('ChatGPT detail and checkout share the catalog activation count, language and visibility',
  { partner: false, route: '/product/chatgpt' }, async (page, catalog, refresh) => {
    const detail = page.locator('#detail [data-sales]')
    const buy = page.locator('#detail .lnav [data-buy]')
    const popup = page.getByRole('dialog')
    await buy.waitFor()
    assert.equal(await detail.isVisible(), false)
    const paidReads = []
    await page.route('**/api/chatgpt-sales', route => {
      paidReads.push(route.request().url())
      return route.fulfill({ json: { total: 3000 } })
    })
    catalog.marketingMetric = { enabled: true, displayText: '累计开通成功 {count}  单', displayCount: 1729 }
    await refresh()
    for (const [language, expected] of [['zh-CN', '累计开通成功 1,729 单'], ['en', 'Successful activations: 1,729']]) {
      if (language === 'en') await page.locator('.language-button').click()
      await detail.filter({ hasText: expected }).waitFor()
      await buy.click()
      const inside = popup.locator('.checkout-presence')
      await inside.filter({ hasText: expected }).waitFor()
      assert.equal(await inside.innerText(), await detail.innerText())
      await page.keyboard.press('Escape')
      await popup.waitFor({state: 'hidden'})
    }
    catalog.marketingMetric.displayCount = 0
    await refresh()
    await detail.filter({ hasText: 'Successful activations: 0' }).waitFor()
    await buy.click()
    await popup.locator('.checkout-presence').filter({ hasText: 'Successful activations: 0' }).waitFor()
    catalog.marketingMetric.enabled = false
    await refresh()
    await detail.waitFor({state: 'hidden'})
    await popup.locator('.checkout-presence').filter({ hasText: 'Successful activations' }).waitFor({state: 'hidden'})
    assert.deepEqual(paidReads, [])
  })

for (const [id, zh, en] of [
  ['chatgpt', 'ChatGPT Plus 与 Pro 档位怎么选', 'How to choose between ChatGPT Plus and Pro'],
  ['codex-credits', 'Codex 点数包价格与选购', 'Codex credit pack prices and how to choose'],
]) {
  check('Product decision heading and summary survive language and page changes: ' + id,
    { partner: false, publicSeo: true, route: '/product/' + id, plans: [...tiers, ...credits], platformBranding: branding }, async page => {
      await page.setViewportSize({ width: 390, height: 844 })
      const description = page.locator('meta[name=description]')
      const quote = id === 'chatgpt' ? 'Pro 10X ¥623' : '250 点 ¥98.50'
      for (const heading of [zh, en, zh]) {
        const h1 = page.getByRole('heading', { level: 1, name: heading, exact: true })
        await h1.waitFor()
        assert.equal(await page.locator('h1:visible').count(), 1)
        assert.ok(await h1.evaluate(el => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return Array.from(range.getClientRects()).every(rect => rect.left >= -1 && rect.right <= innerWidth + 1)
        }))
        const summary = await description.getAttribute('content')
        assert.ok(summary.includes(quote), summary)
        assert.equal(await page.locator('meta[property="og:description"]').getAttribute('content'), summary)
        if (!await page.locator('.language-button').isVisible()) await page.locator('.shop-menu').click()
        await page.locator('.language-button').click()
      }
      await page.setViewportSize({ width: 1200, height: 900 })
      await page.locator('a[href="/"]:visible').first().click()
      await page.waitForFunction(text => document.querySelector('meta[name=description]')?.content === text, branding.description)
      await page.goBack()
      await page.waitForFunction(text => document.querySelector('meta[name=description]')?.content.includes(text), quote)
    })
}
