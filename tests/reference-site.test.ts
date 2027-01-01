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
    workers_dev: false,
    preview_urls: false,
    assets: { directory: './site' },
  })
  const files = readdirSync(new URL('site/', base), { recursive: true }).sort()
  assert.deepEqual(files, [
    '_headers',
    'reference',
    'reference/codex-credits',
    'reference/codex-credits/index.html',
    'reference/pro',
    'reference/pro/index.html',
    'reference/reference.css',
  ])
  assert.match(read('site/_headers'), /default-src 'none'/)
  assert.match(read('site/_headers'), /Cache-Control: public, no-transform\b/)
  for (const page of ['site/reference/pro/index.html', 'site/reference/codex-credits/index.html']) {
    const html = read(page)
    assert.doesNotMatch(html, /<(?:script|form|input|iframe|video)\b|\/api\/|\/orders\b/i)
    const destinations = [...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]).sort()
    assert.deepEqual(destinations, ['/reference/codex-credits/', '/reference/pro/', '/reference/reference.css'])
    for (const href of destinations) {
      const target = href.endsWith('/') ? href + 'index.html' : href
      assert.ok(files.includes(target.slice(1)), target)
    }
  }
})

test('reference distinguishes the old 10× label from the new 10X alias', () => {
  const pro = read('site/reference/pro/index.html')
  for (const [alias, official] of [[10, 100], [20, 200], [50, 500]]) {
    assert.ok(pro.includes(`<th scope="row">Pro ${alias}X</th><td>Pro ${official}</td><td>$${official}</td>`))
  }
  assert.match(pro, /旧版 Pro 10× 对应 Pro 200/)
})

test('Codex examples give the cost per hundred and an illustrative usage estimate', () => {
  const credits = read('site/reference/codex-credits/index.html')
  for (const [points, total] of [[250, 99], [500, 199], [1000, 400]]) {
    const unit = (100 * total / points).toFixed(2)
    assert.ok(credits.includes(`<th scope="row">${points} 点</th><td>¥${total}</td><td>¥${unit}</td>`))
  }
  assert.match(credits, /250 ÷ 50 = 5 天/)
})
