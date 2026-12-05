import assert from 'node:assert/strict'
import test from 'node:test'
import { CARD_GROUP, filledCategoryGroups, visibleCategoryOptions } from '../src/lib/catalog-layout.ts'
import { DEFAULT_PRODUCT_ORDER } from '../shared/product-order.ts'

const options = [{ id: 'all' }, { id: 'ai' }, { id: 'learning' }, { id: 'mail' }, { id: 'tool' }, { id: 'service:账密交付' }]
const ids = (list: { id: string }[]) => list.map(option => option.id)

test('the main store as configured on 2026-11-29 drops the language and mail filters', () => {
  const filled = filledCategoryGroups({
    productIds: DEFAULT_PRODUCT_ORDER,
    hiddenProductIds: ['duolingo', 'x-premium', 'gmail', 'claude', 'gemini', 'grok'],
    services: [{ productId: 'custom-plus-account', group: 'ai' }, { productId: 'custom-muse', group: 'service:账密交付' }],
    mainStoreCards: true,
  })
  assert.deepEqual(ids(visibleCategoryOptions(options, filled, 'all', true)), ['all', 'ai', 'tool', 'service:账密交付'])
})

test('every built-in product keeps its filter when nothing is hidden', () => {
  const filled = filledCategoryGroups({ productIds: DEFAULT_PRODUCT_ORDER, hiddenProductIds: [], services: [], mainStoreCards: false })
  assert.deepEqual([...filled].sort(), ['ai', 'all', 'learning', 'mail', 'tool'])
  for (const id of DEFAULT_PRODUCT_ORDER) assert.ok(id in CARD_GROUP, `${id} needs a filter group`)
})

test('a partner store without the main-store cards loses a filter once its last product is hidden', () => {
  const base = { productIds: DEFAULT_PRODUCT_ORDER, services: [], mainStoreCards: false }
  assert.ok(filledCategoryGroups({ ...base, hiddenProductIds: ['codex-credits', 'codex-sms'] }).has('tool'), 'X Premium still fills tools')
  assert.ok(!filledCategoryGroups({ ...base, hiddenProductIds: ['codex-credits', 'codex-sms', 'x-premium'] }).has('tool'))
})

test('the main store shows Gemini as a contact card even when the Gemini product is hidden', () => {
  const filled = filledCategoryGroups({ productIds: ['gemini'], hiddenProductIds: ['gemini'], services: [], mainStoreCards: true })
  assert.ok(filled.has('ai'))
  assert.ok(filled.has('tool'), 'Claude API card')
})

test('hiding the Claude API card in search keeps Gemini and does not add an empty tools filter', () => {
  const search = { hiddenProductIds: [], services: [], mainStoreCards: true, includeClaudeApi: false }
  assert.deepEqual([...filledCategoryGroups({ ...search, productIds: [] })], ['all', 'ai'])
  assert.ok(filledCategoryGroups({ ...search, productIds: ['codex-credits'] }).has('tool'))
})

test('hidden service products do not keep their category', () => {
  const filled = filledCategoryGroups({ productIds: [], hiddenProductIds: ['custom-muse'], services: [{ productId: 'custom-muse', group: 'service:账密交付' }], mainStoreCards: false })
  assert.ok(!filled.has('service:账密交付'))
})

test('all filters stay while the catalog loads, and the active one is never removed', () => {
  const filled = new Set(['all', 'ai'])
  assert.deepEqual(ids(visibleCategoryOptions(options, filled, 'all', false)), ids(options))
  assert.deepEqual(ids(visibleCategoryOptions(options, filled, 'mail', true)), ['all', 'ai', 'mail'])
})
