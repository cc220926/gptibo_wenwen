import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogPlanName, subscriptionDeck, subscriptionSaleStatus, catalogStartingPrice, catalogSubscriptionPlans, formatCatalogPrice } from '../src/lib/catalog-display.ts'
import type { CatalogPlan } from '../src/lib/api.ts'

const offer = (id: string, price: number, enabled = 1): CatalogPlan => ({ id, price_cents: price, enabled, product_id: 'chatgpt', name: id, renewal_only: 0, version: 1 })
test('homepage uses shop prices, with stable IDs for every renamed tier', () => {
  const offers = [offer('plus', 15950), offer('pro-5x', 75000), offer('pro-20x', 145000), offer('pro-25x', 460000)]
  assert.deepEqual(catalogSubscriptionPlans(offers).map(p => p.price), [159.5, 750, 1450, 4600])
  assert.deepEqual(catalogSubscriptionPlans(offers).map(p => [p.id, p.name]), [
    ['plus', 'Plus'], ['pro-5x', 'Pro 10X'], ['pro-20x', 'Pro 20X'], ['pro-25x', 'Pro 50X'],
  ])
  assert.equal(catalogStartingPrice(offers), 159.5)
  assert.equal(formatCatalogPrice(159.5), '159.50')
})
test('starting price uses purchasable tiers, retains configured prices for paused shops and never invents a price', () => {
  assert.equal(catalogStartingPrice([offer('plus', 13900, 0), offer('pro-5x', 69900)]), 699)
  assert.equal(catalogStartingPrice([]), null)
  assert.equal(catalogStartingPrice([offer('plus', 13900, 0)]), 139)
  assert.equal(catalogStartingPrice([offer('plus', -1)]), null)
  assert.equal(catalogSubscriptionPlans([])[0].price, null)
})

test('subscription sale labels follow the checkout switch and individual SKU', () => {
  assert.equal(subscriptionSaleStatus(true, true), '')
  assert.equal(subscriptionSaleStatus(true, false), '暂停售卖')
  assert.equal(subscriptionSaleStatus(false, true), '暂未开放')
  assert.equal(subscriptionSaleStatus(false, false), '暂未开放')
})

test('partner deck shows only listed tiers and keeps the first available plan in front', () => {
  const paused = offer('plus', 15900, 0)
  const pro = offer('pro-20x', 146000)
  const tiers = catalogSubscriptionPlans([paused, pro])
  assert.deepEqual(subscriptionDeck(tiers, true), ['pro-20x', 'plus'])
  assert.deepEqual(tiers.map(tier => tier.id), ['plus', 'pro-5x', 'pro-20x', 'pro-25x'])
  assert.deepEqual(subscriptionDeck(catalogSubscriptionPlans([pro]), true), ['pro-20x'])
  assert.deepEqual(subscriptionDeck(catalogSubscriptionPlans([paused]), true), ['plus'])
  assert.deepEqual(subscriptionDeck(catalogSubscriptionPlans([]), true), [])
  assert.deepEqual(subscriptionDeck(catalogSubscriptionPlans([]), false), ['plus', 'pro-5x', 'pro-20x', 'pro-25x'])
})

test('partner pricing labels resolve legacy Pro names by product and stable plan ID', () => {
  assert.equal(catalogPlanName('chatgpt', 'pro-5x', 'Pro 5×'), 'Pro 10X')
  assert.equal(catalogPlanName('chatgpt', 'pro-20x', 'Pro 10×'), 'Pro 20X')
  assert.equal(catalogPlanName('chatgpt', 'pro-25x', 'Pro 25×'), 'Pro 50X')
  assert.equal(catalogPlanName('custom', 'pro-20x', 'Shop plan'), 'Shop plan')
  assert.equal(catalogPlanName('chatgpt', 'custom', 'Shop plan'), 'Shop plan')
})
