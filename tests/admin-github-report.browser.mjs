import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'

const origin = 'https://storefront.test'
const dist = resolve(process.env.CONVERSION_TEST_DIST ?? 'dist') + sep
const html = await readFile(dist + 'index.html', 'utf8')
const readme = { source: 'github-readme', visits: 12, products: 9, orders: 6, paid: 4, buyers: 3, gross: 10090, refunds: 2590 }
const top = { ...readme, source: 'github-readme-top-price' }
const result = { ...readme, visits: 11, source: 'github-calculator-result-codex-credits-500:blog-budget' }
const unassisted = { source: 'github-calculator-result-codex-credits-500', visits: 1, products: 0, orders: 0, paid: 0, buyers: 0, gross: 0, refunds: 0 }
const guide = { ...readme, source: 'github-guide-credits' }
const subscriptionTop = { ...readme, source: 'github-subscription-readme-top-price' }
const subscriptionResult = { ...readme, source: 'github-calculator-result-codex-credits-500:subscription-example' }
const calculator = { source: 'github-calculator', visits: 7, products: 4, orders: 3, paid: 3, buyers: 1, gross: 12345, refunds: 45 }
const other = { source: 'github', visits: 1, products: 0, orders: 0, paid: 0, buyers: 0, gross: 0, refunds: 0 }
const google = { source: 'google', visits: 10, products: 5, orders: 2, paid: 1, buyers: 1, gross: 5000, refunds: 0 }

test('GitHub 合计只计一次，按付款访问算转化，可在手机展开和横向核对来源位置', async t => {
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  })
  t.after(() => browser.close())
  const context = await browser.newContext({
    locale: 'zh-CN', viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  })
  await context.routeWebSocket('**/*', socket => socket.close())
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    const days = Number(url.searchParams.get('days'))
    const json = body => route.fulfill({ json: body })
    if (url.pathname === '/api/admin/session') return json({ authenticated: true, configured: true, mailReady: true })
    if (url.pathname === '/api/admin/overview') return json({ stats: { total: 0, paid_amount: 0 }, interest: { total: 0 }, recent: [] })
    if (url.pathname === '/api/admin/visitors') return json({ days, trend: [], visitors: 0, pageViews: 0, partners: [], platform: { visitors: 0, pageViews: 0 } })
    if (url.pathname === '/api/admin/search-report') {
      const rows = {
        7: [readme, google, calculator, other],
        30: [readme, top, result, unassisted, guide, calculator, subscriptionTop, subscriptionResult,
          { ...other, source: 'blog-budget' }, { ...other, source: 'blog-codex-project-rules-and-handoff' }],
        90: [],
      }[days]
      return json({ rows, pages: rows.length ? [{ landing: '/pricing', visits: 5 }] : [], feeds: [] })
    }
    if (url.pathname.endsWith('/notifications')) return json({ available: false })
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: '未使用的测试接口' } })
    if (route.request().isNavigationRequest()) return route.fulfill({ body: html, contentType: 'text/html' })
    const asset = resolve(dist, '.' + url.pathname)
    return asset.startsWith(dist) ? route.fulfill({ path: asset }).catch(() => route.abort()) : route.abort()
  })

  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/admin')
  await page.getByRole('navigation', { name: '后台导航' }).getByRole('button', { name: '访客统计' }).click()
  const report = page.getByRole('region', { name: 'SEO 与 GEO' })
  await report.getByText('/pricing', { exact: true }).waitFor()
  const toggle = report.getByRole('button', { name: 'GitHub 合计' })
  const metrics = async label => report.getByRole('row').filter({ has: page.getByText(label, { exact: true }) })
    .locator('td').evaluateAll(cells => cells.map(cell => cell.textContent.replace(/[¥￥]/g, '')))
  const totals = () => report.locator('dd').allTextContents()

  assert.deepEqual(await metrics('GitHub 合计'), ['20', '13', '9', '7', '224.35', '26.35', '198.00', '20.0%'])
  assert.deepEqual(await metrics('README'), ['12', '9', '6', '4', '100.90', '25.90', '75.00', '25.0%'])
  assert.deepEqual(await metrics('计算器'), ['7', '4', '3', '3', '123.45', '0.45', '123.00', '14.3%'])
  assert.deepEqual(await metrics('其他'), ['1', '0', '0', '0', '0.00', '0.00', '0.00', '0.0%'])
  assert.deepEqual(await totals(), ['30', '11', '8', '¥248.00'])
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  assert.equal(await report.getByText('Google', { exact: true }).count(), 1)
  assert.equal(await report.getByText('等待首次扫描。').count(), 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  const scroll = report.locator('.admin-table-scroll')
  await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth })
  const visible = await toggle.boundingBox()
  assert.ok(visible && visible.x >= 0 && visible.x + visible.width <= 390)
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await report.getByText('README', { exact: true }).isVisible(), false)
  assert.deepEqual(await totals(), ['30', '11', '8', '¥248.00'])

  await page.getByRole('button', { name: '30 天', exact: true }).click()
  await report.getByText('24.1%', { exact: true }).first().waitFor()
  assert.deepEqual(await metrics('GitHub 合计'), ['79', '58', '39', '27', '728.85', '155.85', '573.00', '24.1%'])
  assert.deepEqual(await metrics('README'), ['24', '18', '12', '8', '201.80', '51.80', '150.00', '25.0%'])
  assert.deepEqual(await metrics('计算器'), ['19', '13', '9', '7', '224.35', '26.35', '198.00', '21.1%'])
  assert.deepEqual(await metrics('ChatGPT 订阅指南'), ['24', '18', '12', '8', '201.80', '51.80', '150.00', '25.0%'])
  assert.deepEqual(await totals(), ['81', '39', '27', '¥573.00'])
  assert.deepEqual(await metrics('教程博客合计'), ['2','0','0','0','0.00','0.00','0.00','0.0%'])
  await report.getByRole('button', { name: '教程博客合计' }).click()
  assert.equal((await metrics('补点还是升级'))[0], '1')
  assert.equal((await metrics('项目交接'))[0], '1')
  const noVisits = ['0', '0', '0', '0', '0.00', '0.00', '0.00', '—']
  const paid = ['12', '9', '6', '4', '100.90', '25.90', '75.00', '25.0%']
  for (const [name, slot] of [['README', '首屏 · 现价'], ['计算器', '结果 · 500 点'], ['订阅指南', '点数规格']]) {
    const button = report.getByRole('button', { name, exact: true })
    await button.click()
    assert.deepEqual(await metrics(slot), paid)
    if (name === '计算器') {
      await report.getByRole('button', { name: slot }).click()
      assert.deepEqual(await metrics('博客 · 补点还是升级'), ['11', '9', '6', '4', '100.90', '25.90', '75.00', '27.3%'])
      assert.deepEqual(await metrics('未标记前序入口'), ['1', '0', '0', '0', '0.00', '0.00', '0.00', '0.0%'])
    }
    if (name === 'README') {
      assert.deepEqual(await metrics('首屏 · 历史'), noVisits)
      assert.deepEqual(await metrics('旧版 README'), paid)
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    await button.click()
    assert.equal(await report.getByText(slot, { exact: true }).count(), 0)
  }
  await report.getByRole('button', { name: 'ChatGPT 订阅指南', exact: true }).click()
  assert.deepEqual(await metrics('首屏 · 现价'), paid)
  assert.deepEqual(await metrics('发票与报销'), noVisits)
  assert.deepEqual(await metrics('计算器 · 示例表'), paid)
  await report.getByRole('button', { name: '计算器 · 示例表' }).click()
  assert.deepEqual(await metrics('结果 · 500 点'), paid)
  assert.deepEqual(await metrics('结果 · Plus'), noVisits)
  assert.deepEqual(await totals(), ['81', '39', '27', '¥573.00'])
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  assert.equal(await report.getByText('Google', { exact: true }).count(), 0)
  await page.getByRole('button', { name: '90 天', exact: true }).click()
  await report.getByText(/所选期间暂无可识别/).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.deepEqual(await metrics('GitHub 合计'), noVisits)
  await toggle.click()
  for (const label of ['README', '计算器', 'ChatGPT 订阅指南', '其他']) assert.deepEqual(await metrics(label), noVisits)
  assert.doesNotMatch(await report.innerText(), /NaN|Infinity/)
  assert.deepEqual(errors, [])
})
