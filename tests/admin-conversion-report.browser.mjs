import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'

const origin = 'https://storefront.test'
const dist = resolve(process.env.CONVERSION_TEST_DIST ?? 'dist') + sep
const html = await readFile(dist + 'index.html', 'utf8')
const mallVisitors = {
  days: 7, trend: [], visitors: 0, pageViews: 0, platform: { visitors: 0, pageViews: 0 },
  partners: [{ id: 'agent-1', name: '测试代理', slug: 'test-agent', active: 1, visitors: 0, pageViews: 0 }],
}
const notifiers = new Set(['/api/admin/tickets/notifications', '/api/admin/refunds/notifications', '/api/admin/inventory/manual/notifications'])
const day = offset => new Date(Date.now() + offset * 86400000 + 8 * 3600000).toISOString().slice(0, 10)
const summary = { visits: 52, product: 44, buy: 40, open: 42, form: 36, verified: 4, submit: 3, created: 2, paid: 2, orders: 3, paidOrders: 3 }
const funnel = { ...summary, open: 38, form: 34, verified: 3, submit: 2, created: 1, paid: 0, orders: 1, paidOrders: 0 }
const overview = { stats: { total: 0, paid_amount: 0 }, interest: { total: 0 }, recent: [] }
const start = Date.parse(day(0) + 'T00:00:00+08:00')
const hour = 3600000
const fixture = {
  from: day(0), to: day(0), asOf: start + 9 * hour, coverageStart: start - 4 * 86400000,
  current: summary, funnel, today: summary, yesterday: null, week: [null, { ...summary, visits: 20 }, { ...summary, visits: 40 }, null, null, null, null],
  verification: {
    warm: 39, warmOK: 33, warmError: 6, started: 36, challenges: 34, attempts: 42, firstPassed: 2, passed: 4,
    failed: 20, expired: 3, timeouts: 9, retries: 6, over3s: 16, over8s: 9, p50: 3450, p95: 9800,
    passedNoSubmit: 1, skipped: 0, serverRejected: 1, serverUnavailable: 2,
  },
  socialPosts: [
    { platform: 'threads', campaign: 'credits', medium: 'social', content: 'post_001', visits: 8, orders: 3, paid: 1, paidOrders: 2, grossCents: 29800 },
    { platform: 'threads', campaign: 'credits', medium: 'social', content: 'post_002', visits: 2, orders: 1, paid: 1, paidOrders: 1, grossCents: 9900 },
    { platform: 'wechat', campaign: null, medium: null, content: null, visits: 1, orders: 0, paid: 0, paidOrders: 0, grossCents: 0 },
    { platform: 'wechat_channels', campaign: null, medium: 'social', content: 'video_1', visits: 3, orders: 0, paid: 0, paidOrders: 0, grossCents: 0 },
  ],
  products: [
    { product: 'chatgpt', name: 'ChatGPT', plan: null, planName: null, cents: null, firstSeen: start + hour, lastSeen: start + 4 * hour, views: 44, buy: 40, created: 2, paid: 2, paidWithView: 1, orders: 3, paidOrders: 3 },
    { product: 'chatgpt', name: 'ChatGPT', plan: 'plus', planName: 'Plus', cents: 13800, firstSeen: start + hour, lastSeen: start + 4 * hour, views: 34, buy: 32, created: 1, paid: 1, paidWithView: 0, orders: 1, paidOrders: 1 },
    { product: 'chatgpt', name: 'ChatGPT', plan: 'plus', planName: 'Plus', cents: 13900, firstSeen: start + 2 * hour, lastSeen: start + 2 * hour, views: 10, buy: 8, created: 1, paid: 1, paidWithView: 1, orders: 1, paidOrders: 1 },
    { product: 'chatgpt', name: 'ChatGPT', plan: 'plus', planName: 'Plus', cents: null, firstSeen: null, lastSeen: null, views: 0, buy: 0, created: 1, paid: 1, paidWithView: 0, orders: 1, paidOrders: 1 },
  ],
  devices: [{ ...summary, key: 'mobile' }], sources: [{ ...summary, key: 'bing' }], audiences: [{ ...summary, key: 'returning' }],
}

test('管理员在手机上筛选转化数据并对比失败、来源和历史价格', async t => {
  const { CHROME_PATH } = process.env
  const browser = await chromium.launch({
    ...(CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: 'chrome' }),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  })
  t.after(() => browser.close())
  const context = await browser.newContext({
    locale: 'zh-CN', viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  })
  await context.routeWebSocket('**/*', socket => socket.close())
  const queries = []
  let failOnce = false
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/api/admin/session') return route.fulfill({ json: { authenticated: true, configured: true, mailReady: true } })
    if (url.pathname === '/api/admin/overview') return route.fulfill({ json: overview })
    if (url.pathname === '/api/admin/visitors') return route.fulfill({ json: mallVisitors })
    if (url.pathname === '/api/admin/search-report') return route.fulfill({ json: { rows: [], pages: [], feeds: [] } })
    if (url.pathname === '/api/catalog') return route.fulfill({ json: { plans: [], checkoutEnabled: false } })
    if (url.pathname.startsWith('/api/orders')) return route.fulfill({ json: { orders: [], recoveryEmail: null, total: null } })
    if (url.pathname === '/api/admin/conversions') {
      queries.push(Object.fromEntries(url.searchParams))
      if (failOnce) {
        failOnce = false
        return route.fulfill({ status: 503, json: { error: '本地测试服务暂不可用' } })
      }
      if (url.searchParams.get('source') === 'github') {
        return route.fulfill({ json: { ...fixture, sources: [{ ...summary, key: 'github' }] } })
      }
      return route.fulfill({ json: fixture })
    }
    if (notifiers.has(url.pathname)) return route.fulfill({ json: { available: false } })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: '本地测试服务暂不可用' } })
    if (route.request().isNavigationRequest()) return route.fulfill({ body: html, contentType: 'text/html' })
    const asset = resolve(dist, '.' + url.pathname)
    return asset.startsWith(dist) ? route.fulfill({ path: asset }).catch(() => route.abort()) : route.abort()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.goto(origin + '/admin')
  await page.getByRole('navigation', { name: '后台导航' }).getByRole('button', { name: '访客统计' }).click()
  const report = page.getByRole('region', { name: '转化分析' })
  await report.getByRole('heading', { name: '转化分析', exact: true }).waitFor()
  const bounds = await report.boundingBox()
  assert.ok(bounds && bounds.x + bounds.width <= 390)
  await report.getByRole('heading', { name: '转化漏斗' }).waitFor()
  assert.deepEqual(queries[0], { period: 'today', shop: 'platform', device: 'all', source: 'all', audience: 'all' })
  const copy = await report.innerText()
  assert.match(copy, /表单就绪.*验证通过.*少记录 31 次访问/)
  assert.match(copy, /打开下单\s*38\s*较上一步 95\.0%/)
  assert.match(copy, /付款\s*0\s*较上一步 0\.0%/)
  assert.match(copy, /实付订单\s*3\s*支付转化率\s*3\.8%/)
  assert.match(copy, /同一次结账尝试/)
  assert.match(copy, /上报缺失/)
  assert.match(copy, /下单和付款统计到所选日期结束/)
  assert.match(copy, /昨日同期\s*无可比数据/)
  assert.match(copy, /近 7 天同期日均\s*2 天有覆盖\s*访问\s*30/)
  assert.match(copy, /P50\s*3\.45 秒/)
  assert.match(copy, /预热成功率\s*84\.6%/)
  assert.match(copy, /最终通过率\s*11\.1%/)
  assert.match(copy, /超 8 秒\s*9/)
  assert.match(copy, /验证重试\s*6/)
  assert.match(copy, /下单时服务端拒绝验证\s*1/)
  assert.match(copy, /下单时验证服务异常\s*2/)
  assert.ok(await report.getByRole('row', { name: /ChatGPT Plus.*138\.00.*0\.0%.*01:00.*04:00/ }).isVisible())
  assert.ok(await report.getByRole('row', { name: /ChatGPT Plus.*139\.00.*10\.0%.*02:00/ }).isVisible())
  const unpriced = report.getByRole('row', { name: /ChatGPT Plus.*展示价未知.*—.*未知/ })
  assert.ok(await unpriced.isVisible())
  assert.equal(await unpriced.getByRole('cell').last().innerText(), '1')
  assert.ok(await report.getByRole('row', { name: /Bing/ }).isVisible())

  const posts = report.getByRole('region', { name: '社媒来源与帖子' })
  const threads = posts.getByRole('button', { name: 'Threads' })
  assert.match(await posts.getByRole('row').filter({ hasText: 'Threads' }).innerText(), /10\s+4\s+3\s+¥397.00\s+20.0%/)
  await threads.click()
  assert.match(await posts.getByText('post_001', { exact: false }).locator('..').innerText(), /298.00\s+12.5%/)
  await posts.getByRole('button', { name: '视频号' }).click()
  assert.ok(await posts.getByText('video_1', { exact: false }).isVisible())
  assert.ok(await posts.getByRole('button', { name: '微信', exact: true }).isVisible())
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

  const request = () => page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/conversions')
  async function select(name, value, key) {
    const response = request()
    await report.getByRole('combobox', { name, exact: true }).selectOption(value)
    await response
    assert.equal(queries.at(-1)[key], value)
  }
  await select('统计日期', 'yesterday', 'period')
  await select('统计日期', '7', 'period')
  await select('统计日期', '30', 'period')
  await select('商店', 'partners', 'shop')
  await select('商店', 'agent-1', 'shop')
  await select('设备', 'mobile', 'device')
  assert.equal(await report.getByRole('option', { name: 'GitHub', exact: true }).count(), 1)
  await select('来源', 'github', 'source')
  await report.getByRole('row', { name: /GitHub/ }).waitFor()
  await select('来源', 'bing', 'source')
  await select('访客类型', 'returning', 'audience')
  await report.getByRole('combobox', { name: '统计日期' }).selectOption('custom')
  await report.getByLabel('开始日期').fill(day(-3))
  await report.getByLabel('结束日期').fill(day(-1))
  failOnce = true
  const failed = request()
  await report.getByRole('button', { name: '应用日期' }).click()
  assert.equal((await failed).status(), 503)
  await report.getByText('本地测试服务暂不可用').waitFor()
  assert.deepEqual(queries.at(-1), { period: 'custom', from: day(-3), to: day(-1), shop: 'agent-1', device: 'mobile', source: 'bing', audience: 'returning' })
  const retried = request()
  await report.getByRole('button', { name: '重新加载' }).click()
  assert.equal((await retried).status(), 200)
  await report.getByRole('heading', { name: '转化漏斗' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  assert.deepEqual(errors, [])

  const storefront = await context.newPage()
  const storefrontRequests = []
  storefront.on('request', request => storefrontRequests.push(new URL(request.url()).pathname))
  await storefront.goto(origin)
  await storefront.waitForLoadState('networkidle')
  assert.ok(storefrontRequests.includes('/api/catalog'))
  assert.ok(!storefrontRequests.some(path => /^\/api\/admin\/|\/assets\/Admin-/.test(path)))
})
