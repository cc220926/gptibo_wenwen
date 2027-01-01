import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

// Simulate a warm document (no catalog bootstrap) served before a delayed API response.
function slowCatalog() {
  const fetchAsset = window.fetch.bind(window)
  window.fetch = async (resource, options) => {
    const url = new URL(resource instanceof Request ? resource.url : resource, location.href)
    if (!url.pathname.startsWith('/api/')) return fetchAsset(resource, options)
    if (url.pathname === '/api/orders/client') document.body.dataset.buyerStarted = 'yes'
    if (url.pathname !== '/api/catalog') return Response.json({ orders: [] })
    await new Promise(resolve => setTimeout(resolve, 300))
    if (!('waitingHeading' in document.body.dataset)) {
      document.body.dataset.waitingHeading = document.querySelector('h1')?.textContent || ''
      document.body.dataset.waitingButtons = String(document.querySelectorAll('#root button').length)
      if (location.search === '?navigate') {
        location.hash = 'orders'
        await new Promise(resolve => setTimeout(resolve, 100))
        document.body.dataset.openedOrders = String(Boolean(document.getElementById('orders-title')))
      }
      if (location.search === '?offline') return Response.json({}, { status: 503 })
      if (location.search === '?retry') {
        const observer = new MutationObserver(() => {
          const retry = document.querySelector('[role="alert"] button')
          if (!retry) return
          observer.disconnect()
          document.body.dataset.retried = 'yes'
          retry.click()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        return Response.json({ error: '目录读取失败' }, { status: 503 })
      }
    }
    return Response.json({
      platformBranding: { name: '测试店' }, supportContacts: {}, checkoutEnabled: false,
      plans: [{ id: 'custom-aa', product_id: 'custom-bb', name: 'Muse 账号', product_name: 'Muse 新名称',
        delivery_type: 'stock', price_cents: 1000, enabled: 0 }],
    })
  }
}

test('public product keeps its read-only heading until catalog success or a recoverable error', async t => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to the installed browser')
  const dist = resolve(process.env.STOREFRONT_TEST_DIST || 'dist')
  const profile = await mkdtemp(join(tmpdir(), 'storefront-handoff-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const startup = '<main data-storefront-startup><h1>Muse 商品说明</h1><ul class="storefront-startup-offers"><li>¥12345</li></ul><a href="/help/">购买指南</a></main>'
  const html = (await readFile(join(dist, 'index.html'), 'utf8'))
    .replace('<div id="root"></div>', '<div id="root">' + startup + '</div>')
    .replace('<head>', '<head><script src="/slow-catalog.js"></script>')
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname === '/product/muse') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html)
    if (pathname === '/slow-catalog.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('(' + slowCatalog.toString() + ')()')
    const asset = resolve(dist, '.' + pathname)
    const mime = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
    try {
      assert.ok(asset.startsWith(dist + sep))
      const bytes = await readFile(asset)
      res.writeHead(200, { 'Content-Type': mime[extname(asset)] || 'application/octet-stream' }).end(bytes)
    } catch { res.writeHead(404).end() }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); return new Promise(done => server.close(done)) })
  const origin = 'http://127.0.0.1:' + server.address().port
  for (const query of ['', '?retry', '?navigate', '?offline']) {
    const { stdout } = await promisify(execFile)(process.env.CHROME_BIN, [
      '--headless', '--dump-dom', '--virtual-time-budget=1500', '--disable-background-networking',
      '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--user-data-dir=' + profile, origin + '/product/muse' + query,
    ], { timeout: 15000, maxBuffer: 3 * 1024 * 1024 })
    assert.match(stdout, /data-buyer-started="yes"/)
    assert.match(stdout, /data-waiting-heading="Muse 商品说明"/)
    assert.match(stdout, /data-waiting-buttons="0"/)
    if (query === '?offline') {
      assert.match(stdout, /data-catalog-unavailable[^]*<h1>Muse 商品说明<\/h1>/)
      assert.match(stdout, /href="\/orders"/)
      assert.match(stdout, /href="\/help\/"/)
      assert.doesNotMatch(stdout, /¥12345|立即购买/)
      continue
    }
    assert.doesNotMatch(stdout, /<main data-storefront-startup/)
    if (query === '?retry') assert.match(stdout, /data-retried="yes"/)
    if (query === '?navigate') assert.match(stdout, /data-opened-orders="true"/)
    else assert.match(stdout, /<h1>Muse 新名称(?: <em>成品账号<\/em>)?<\/h1>/)
  }
})
