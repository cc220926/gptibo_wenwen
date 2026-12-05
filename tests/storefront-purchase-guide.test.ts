import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const storefront = readFileSync(new URL('../src/storefront-design/storefront.html', import.meta.url), 'utf8')

test('Claude API uses the same customer contact action as Gemini', () => {
  const claude = storefront.match(/<section\b[^>]*\bid="claude"[^>]*>([\s\S]*?)<\/section>/)?.[1]
  assert.ok(claude)
  assert.match(claude, /<button[^>]*data-claude[^>]*data-copy-wx/)
  assert.match(claude, /联系客服/)
  assert.doesNotMatch(claude, /合作站点下单|前往了解/)
})

test('the pre-purchase guide is reachable and needs no account input', () => {
  const guide = storefront.match(/<section\b[^>]*\bid="steps"[^>]*>([\s\S]*?)<\/section>/)?.[1]
  assert.ok(guide, 'The purchase guide must keep its existing navigation target')
  assert.doesNotMatch(guide, /<(?:textarea|input|form)\b|\bcontenteditable\b/i, 'No editable account fields before purchase')
  assert.doesNotMatch(storefront, /\/api\/auth\/session|accessToken|sessionBox|data-sample=/i)
  assert.match(storefront, /data-scroll="steps"/)
  assert.match(guide, /<ol\b/)
  assert.equal(guide.match(/<li>/g)?.length, 3)
  assert.match(guide, /选择套餐/)
  assert.match(guide, /付款/)
  assert.match(guide, /我的订单/)
})
