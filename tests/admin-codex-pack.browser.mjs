import assert from 'node:assert/strict'
import { resolve, sep } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'

const origin = 'https://storefront.test'
const dist = resolve('dist') + sep
const offer = points => ({
  id: 'codex-credits-' + points, name: points + ' 点', product_id: 'codex-credits',
  price_cents: points === 250 ? 9900 : 19900, cost_cents: 8000, enabled: 1, version: 1,
})

test('1000 点仅作后台只读提示，真实套餐优先', async t => {
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  })
  t.after(() => browser.close())
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'block' })
  const plans = [offer(250), offer(500)]
  const errors = [], writes = []
  await context.routeWebSocket('**/*', socket => socket.close())
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname
    if (url.origin !== origin) return route.abort()
    if (req.method() !== 'GET') writes.push(path)
    if (path.endsWith('/session')) return route.fulfill({ json: { authenticated: true, configured: true, mailReady: true } })
    if (path === '/api/admin/overview') return route.fulfill({ json: { stats: { total: 0, paid_amount: 0 }, interest: { total: 0 }, recent: [] } })
    if (path === '/api/admin/partners') return route.fulfill({ json: { rows: [], total: 0 } })
    if (path === '/api/admin/partners/default-prices') return route.fulfill({ json: { plans, version: 1 } })
    if (path === '/api/admin/plans') return route.fulfill({ json: { plans } })
    if (path === '/api/partner/dashboard' || path.endsWith('/preview')) return route.fulfill({ json: {
      partner: { name: '示例', slug: 'demo' }, plans, stats: {}, totals: {}, payouts: [], capabilities: { multiStore: false },
    } })
    if (path.endsWith('/product-order')) return route.fulfill({ json: { version: 1, productIds: ['codex-credits'] } })
    if (path.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: '测试未启用' } })
    const file = req.isNavigationRequest() ? dist + 'index.html' : resolve(dist, '.' + path)
    return file.startsWith(dist) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(5000)
  async function admin() {
    await page.goto(origin + '/admin')
    await page.getByRole('navigation', { name: '后台导航' }).getByRole('button', { name: '商品与套餐' }).click()
    await page.getByRole('cell', { name: '250 点' }).waitFor()
  }
  const row = page.getByRole('row').filter({ hasText: '1000 点' })
  await admin()
  assert.equal(await row.count(), 1)
  assert.match(await row.innerText(), /待定价.*已下架/s)
  assert.doesNotMatch(await row.innerText(), /¥|￥|编辑/)
  assert.equal(await row.locator('button,input,a').count(), 0)
  assert.equal(await page.getByRole('button', { name: '编辑', exact: true }).count(), 2)
  assert.equal(await page.getByText('150 点', { exact: true }).count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const url of ['/partner', '/partner?preview=demo']) {
    await page.goto(origin + url)
    await page.getByRole('button', { name: '展开 Codex 点数 套餐定价' }).click()
    const panel = page.locator('.partner-product-details:visible').filter({ hasText: '250 点' })
    await panel.waitFor()
    assert.match(await panel.innerText(), /1000 点.*待定价.*已下架/s)
    assert.equal(await panel.locator('.partner-price-row').count(), 2)
  }
  assert.deepEqual(writes, [])
  await admin()
  await page.getByRole('navigation', { name: '后台导航' }).getByRole('button', { name: '代理管理' }).click()
  await page.getByRole('tab', { name: '统一供货价' }).click()
  const form = page.locator('.partner-default-form')
  assert.match(await form.innerText(), /1000 点.*待定价.*已下架/s)
  assert.equal(await form.locator('input').count(), 2)
  await form.locator('#default-cost-codex-credits-250').fill('81')
  const saving = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/default-prices'))
  await form.getByRole('button', { name: '保存并同步所有代理' }).click()
  assert.deepEqual((await saving).postDataJSON().prices.map(p => p.plan), plans.map(p => p.id))

  plans.push({ ...offer(1000), price_cents: 41234 })
  await admin()
  assert.equal(await row.count(), 1)
  assert.doesNotMatch(await row.innerText(), /待定价|已下架/)
  assert.equal(await row.getByRole('button', { name: '编辑' }).count(), 1)
  await page.goto(origin + '/partner')
  await page.getByRole('button', { name: '展开 Codex 点数 套餐定价' }).click()
  const pricing = page.locator('.partner-product-details:visible').filter({ hasText: '250 点' })
  await pricing.waitFor()
  assert.equal(await pricing.locator('.partner-price-row').count(), 3)
  assert.doesNotMatch(await pricing.innerText(), /待定价/)
  assert.deepEqual(writes, ['/api/admin/partners/default-prices'])
  assert.deepEqual(errors, [])
})
