// Run against a finished dist/ with CHROME_BIN set to a Chrome or Chromium binary.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { encode } from 'fast-png'
import { customerFixture } from '../../tests/customer-fixture.ts'

const run = promisify(execFile)
const dist = resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }

// Chrome's DOM dump omits the shadow tree. Record the rendered fields after images settle.
function observeBranding() {
  const read = () => {
    const root = document.querySelector('#storefront-design')?.shadowRoot
    if (!root) return
    const nav = document.querySelector('.site-header .brand')
    const image = nav.querySelector('img')
    if (image?.getAttribute('src') && !image.complete) return
    const fields = {
      name: nav.innerText.trim(),
      title: root.querySelector('#home .store-head h2').innerText.trim(),
      heading: root.querySelector('#home h1').innerText.trim(),
      home: root.querySelector('#home').innerText,
      logo: image?.checkVisibility() && image.naturalWidth ? image.currentSrc : '',
      defaultMark: !!nav.querySelector('svg')?.checkVisibility(),
      navFits: document.querySelector('.site-header .header-actions').getBoundingClientRect().right <= document.documentElement.clientWidth,
    }
    const result = document.createElement('output')
    result.id = 'branding-observation'
    result.textContent = encodeURIComponent(JSON.stringify(fields))
    document.body.append(result)
    clearInterval(timer)
  }
  const timer = setInterval(read, 40)
}

test('saved, replaced and cleared branding reaches the visible storefront', async t => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to the installed browser')
  const fixture = await customerFixture()
  t.after(() => fixture.db.close())
  const profile = await mkdtemp(join(tmpdir(), 'storefront-branding-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const html = await readFile(join(dist, 'index.html'), 'utf8')
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    try {
      if (path === '/api/catalog') {
        res.setHeader('Content-Type', 'application/json')
        res.end(await (await fixture.request(path)).text())
      } else if (path.startsWith('/api/')) {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ orders: [], recoveryEmail: null }))
      } else if (path === '/') {
        res.setHeader('Content-Type', 'text/html')
        res.end(html.replace('</body>', () => '<script>localStorage.setItem("ymx-locale","zh-CN");(' + observeBranding.toString() + ')()</script></body>'))
      } else {
        const file = resolve(dist, '.' + path)
        assert.ok(file.startsWith(dist + sep))
        res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
        res.end(await readFile(file))
      }
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); return new Promise(done => server.close(done)) })
  const origin = 'http://127.0.0.1:' + server.address().port
  let version = 0
  for (const label of ['甲', '乙', 'W'.repeat(32), '']) {
    const logo = label && 'data:image/png;base64,' + Buffer.from(encode({
      width: 1, height: 1, data: Uint8Array.of(label === '甲' ? 10 : 20, 40, 90, 255),
    })).toString('base64')
    const headline = label && label + '首页标题'
    const description = label && label + '首页简介'
    const response = await fixture.request('/api/admin/branding', {
      name: label, logo, headline, description, pageTitle: label, version,
    }, fixture.admin)
    assert.equal(response.status, 200)
    const saved = await response.json()
    version = saved.version
    const { stdout } = await run(process.env.CHROME_BIN, [
      '--headless', '--dump-dom', '--window-size=500,844', '--virtual-time-budget=3500', '--disable-background-networking',
      '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--user-data-dir=' + profile, origin,
    ], { timeout: 20000, maxBuffer: 4 * 1024 * 1024 })
    const match = stdout.match(/<output id="branding-observation">([^<]+)<\/output>/)
    assert.ok(match, 'Expected a rendered storefront')
    const screen = JSON.parse(decodeURIComponent(match[1]))
    assert.equal(screen.name, label || 'Recharge AI')
    assert.equal(screen.heading, label || 'GPTibo')
    assert.equal(screen.title, headline || '商店。按品牌挑选。')
    if (description) assert.ok(screen.home.includes(description))
    else assert.ok(!screen.home.includes('乙首页简介'))
    assert.equal(screen.logo, saved.logo)
    assert.equal(screen.defaultMark, !label)
    assert.ok(screen.navFits, 'Store name must leave room for the navigation buttons')
  }
})
