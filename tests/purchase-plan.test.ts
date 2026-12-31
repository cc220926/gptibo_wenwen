import test from 'node:test'
import assert from 'node:assert/strict'
import { makeOrder, PLANS, type PlanId } from '../src/lib/demo-orders.ts'
import { publicProducts, publicProductTitle } from '../shared/public-storefront.ts'
import { resolvePurchasePlan, type PlanSelection } from '../src/lib/purchase-plan.ts'

function offer(id: PlanId, price: number, enabled = true, listed = true) {
  return { id, price, enabled, listed }
}

const plus = offer('plus', 149)
const pro = offer('pro-5x', 709)
const small = offer('codex-credits-250', 109)
const large = offer('codex-credits-500', 209)
function subscription(plans: typeof plus[], selected?: PlanSelection, hash = '') {
  return resolvePurchasePlan(plans, selected, 'plus', true, hash)
}

test('a default or linked subscription stays selected after it is paused', () => {
  const paused = { ...plus, enabled: false }
  for (const hash of ['', '#plan-plus']) {
    const selected = subscription([plus, pro], undefined, hash)
    assert.equal(selected.id, plus.id)
    assert.deepEqual(subscription([paused, pro], selected, hash), paused)
  }
  assert.deepEqual(subscription([paused, pro]), pro)
  assert.deepEqual(subscription([paused, pro], undefined, '#plan-plus'), paused)
})

test('re-enabling an earlier offer does not displace the first available choice', () => {
  const selected = subscription([{ ...plus, enabled: false }, pro])
  assert.deepEqual(selected, pro)
  assert.deepEqual(subscription([plus, pro], selected), pro)
  assert.deepEqual(subscription([plus, pro]), plus)
})

test('direct plan links initialize the choice and allow a later manual selection', () => {
  assert.deepEqual(subscription([plus, pro], undefined, '#plan-pro-5x'), pro)
  assert.deepEqual(subscription([plus, pro], plus, '#plan-pro-5x'), plus)
  assert.deepEqual(subscription([plus, pro], undefined, '#help'), plus)
})

test('a removed offer remains disabled at its last shop price until a new choice', () => {
  const updated = subscription([{ ...plus, price: 159.5 }, pro], plus)
  const catalog = [offer('plus', 139, false, false), pro]
  assert.deepEqual(subscription(catalog, updated), offer('plus', 159.5, false, false))
  assert.deepEqual(subscription(catalog, pro), pro)
  assert.deepEqual(subscription(catalog), pro)
})

test('partner credit packs retain the selected size across pauses and removals', () => {
  const credits = (plans: typeof small[], selected?: PlanSelection) =>
    resolvePurchasePlan(plans, selected, small.id, true, '')
  const selected = credits([{ ...small, enabled: false }, large])
  assert.deepEqual(selected, large)
  assert.deepEqual(credits([small, { ...large, enabled: false }], selected), { ...large, enabled: false })
  const catalog = [small, offer(large.id, 199, false, false)]
  assert.deepEqual(credits(catalog, selected), offer(large.id, 209, false, false))
  assert.deepEqual(credits(catalog, small), small)
  assert.deepEqual(credits(catalog, pro), small)
})

test('products with a configured default keep that default when it is paused', () => {
  const paused = { ...small, enabled: false }
  assert.deepEqual(resolvePurchasePlan([paused, large], undefined, small.id, false, ''), paused)
})

test('a missing main-store default does not silently raise the selected pack to 500 points', () => {
  const missing = { ...small, enabled: false, listed: false }
  assert.deepEqual(resolvePurchasePlan([missing, large], undefined, small.id, false, ''), missing)
  assert.deepEqual(resolvePurchasePlan([missing, large], undefined, small.id, false, '#plan-' + large.id), large)
})

test('unpriced packs require a catalog quote and cannot create a demo order', () => {
  assert.deepEqual(PLANS.filter(p => p.productId === 'codex-credits').map(p => p.id), [small.id, large.id])
  for (const id of ['codex-credits-150', 'codex-credits-1000'] as const) {
    assert.throws(() => makeOrder(id), /no longer available/)
  }
})

test('Codex titles and storefront rows include only priced, listed packs in point order', () => {
  const credit = (points: number, price_cents: number, delisted = 0) => ({
    id: 'codex-credits-' + points, name: points + ' 点', product_id: 'codex-credits', enabled: 1, price_cents, delisted,
  })
  const current = [credit(500, 19900), credit(250, 9900)]
  const [original] = publicProducts({ plans: [...current, credit(150, 0), credit(1000, 35100, 1)] })
  assert.equal(publicProductTitle(original, 'Shop'), 'Codex 点数充值 · 250 / 500 点 · Shop')
  const [expanded] = publicProducts({ plans: [...current, credit(1000, 35100), credit(150, 6100)] })
  assert.deepEqual(expanded.offers.map(p => p.name), ['150 点', '250 点', '500 点', '1000 点'])
  assert.equal(publicProductTitle(expanded, 'Shop'), 'Codex 点数充值 · 150 / 250 / 500 / 1000 点 · Shop')
})

test('main and partner shops preserve the Codex default and respect explicit pack links', () => {
  const extra = [offer('codex-credits-150', 61), offer('codex-credits-1000', 351)]
  const options = [extra[0], small, large, extra[1]]
  for (const partner of [false, true]) {
    assert.deepEqual(resolvePurchasePlan(options, undefined, small.id, partner, ''), small)
    for (const pack of extra) {
      const link = '#plan-' + pack.id
      assert.deepEqual(resolvePurchasePlan(options, undefined, small.id, partner, link), pack)
      const removed = { ...pack, enabled: false, listed: false }
      assert.deepEqual(resolvePurchasePlan([small, removed], pack, small.id, partner, link), removed)
    }
  }
})

test('a link to a delisted plan cannot silently select an enabled replacement', () => {
  for (const [missing, alternative] of [[plus, pro], [small, large]]) {
    const removed = { ...missing, listed: false, enabled: false }
    const options = [removed, alternative]
    const choice = resolvePurchasePlan(options, undefined, missing.id, true, '#plan-' + missing.id)
    assert.equal(choice.id, missing.id)
    assert.equal(choice.enabled, false)
    assert.equal(resolvePurchasePlan(options, undefined, missing.id, true, '').id, alternative.id)
  }
})
