import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

const base = new URL('../services/reference/', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, base), 'utf8')

test('reference site publishes only standalone documents and styles', () => {
  const config = JSON.parse(read('wrangler.json'))
  assert.deepEqual(config, {
    name: 'wenwen-public-reference-0102',
    compatibility_date: '2026-09-26',
    workers_dev: true,
    preview_urls: false,
    assets: { directory: './site' },
  })
  assert.deepEqual(readdirSync(new URL('site/', base), { recursive: true }).sort(),
    ['_headers', 'codex-credits', 'codex-credits/index.html', 'index.html', 'reference.css'])
  assert.match(read('site/_headers'), /default-src 'none'/)
  for (const page of ['site/index.html', 'site/codex-credits/index.html']) {
    const html = read(page)
    assert.doesNotMatch(html, /<(?:script|form|input|iframe|video)\b|\/api\/|\/orders\b/i)
    assert.match(html, /href="\/codex-credits\/"/)
    assert.match(html, /href="\/"/)
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) {
      assert.match(href, /^(?:\/|\/reference\.css|\/codex-credits\/)$/)
    }
  }
})

test('reference distinguishes the old 10× label from the new 10X alias', () => {
  const pro = read('site/index.html')
  for (const [alias, official] of [[10, 100], [20, 200], [50, 500]]) {
    assert.ok(pro.includes(`<th scope="row">Pro ${alias}X</th><td>Pro ${official}</td><td>$${official}</td>`))
  }
  assert.match(pro, /旧版 Pro 10× 对应 Pro 200/)
})

test('Codex examples give the cost per hundred and an illustrative usage estimate', () => {
  const credits = read('site/codex-credits/index.html')
  for (const [points, total] of [[250, 99], [500, 199], [1000, 400]]) {
    const unit = (100 * total / points).toFixed(2)
    assert.ok(credits.includes(`<th scope="row">${points} 点</th><td>¥${total}</td><td>¥${unit}</td>`))
  }
  assert.match(credits, /250 ÷ 50 = 5 天/)
})
