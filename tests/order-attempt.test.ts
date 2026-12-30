import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { RequestError } from '../src/lib/api.ts'
import { orderRequests } from '../src/lib/order-attempt.ts'
import { PAYMENT_WINDOW_MS } from '../shared/payment-window.ts'

const purchase = {
  plan: 'plus', priceCents: 12850, email: 'buyer@example.test', shop: 'local-store', username: 'demo-recipient',
  paymentMethod: 'alipay', feeBps: 50, couponCode: 'demo-code', supportsWarranty: true,
}
const ok = async (key: string) => ({ order: { id: key } })
const lost = async (key: string) => { throw new TypeError(key) }

function storage(t: TestContext) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw: string | null = null
  let denied = false
  const check = () => { if (denied) throw new Error('blocked') }
  const value = {
    getItem: () => { check(); return raw },
    setItem: (_: string, data: string) => { check(); raw = data },
    removeItem: () => { check(); raw = null },
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  return { data: () => raw, block: (blocked: boolean) => { denied = blocked }, corrupt: () => { raw = '{bad json' } }
}

async function lose(request = orderRequests(), intent = purchase) {
  let key = ''
  await assert.rejects(request(intent, async id => { key = id; return lost(id) }), TypeError)
  assert.match(key, /^[a-f0-9-]{36}$/)
  return key
}

test('an unconfirmed create survives reload, with no checkout fields in storage, then releases on confirmation', async t => {
  const store = storage(t)
  const key = await lose()
  for (const field of Object.values(purchase)) if (typeof field === 'string') assert.ok(!store.data()!.includes(field))
  const second = orderRequests()
  assert.equal((await second({ ...purchase, email: ' Buyer@example.test ' }, ok)).order.id, key)
  assert.equal(store.data(), null)
  assert.notEqual((await second(purchase, ok)).order.id, key)
})

test('different purchase details and expired attempts cannot select an earlier order', async t => {
  storage(t)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const request = orderRequests(), key = await lose(request)
  for (const change of [
    { email: 'other@example.test' }, { shop: undefined }, { shop: 'other-shop' }, { plan: 'pro-5x' },
    { priceCents: 12851 }, { username: 'another-recipient' }, { paymentMethod: 'other' },
    { feeBps: 99 }, { couponCode: 'other-coupon' }, { supportsWarranty: false },
  ]) assert.notEqual((await request({ ...purchase, ...change }, ok)).order.id, key)
  assert.equal(await lose(), key)
  now += PAYMENT_WINDOW_MS
  assert.notEqual((await request(purchase, ok)).order.id, key)
})

test('uncertain server errors retain a key, a definitive rejection releases it', async t => {
  storage(t)
  for (const status of [408, 425, 429, 500, 502, 503, 504, 400, 403, 409, 422]) {
    const request = orderRequests()
    let sent = ''
    await assert.rejects(request(purchase, async key => { sent = key; throw new RequestError('fixture', status) }))
    const retry = (await orderRequests()(purchase, ok)).order.id
    assert.equal(retry === sent, [408, 425, 429].includes(status) || status >= 500, 'HTTP ' + status)
  }
})

test('a later response from another tab cannot delete the key for a new purchase', async t => {
  storage(t)
  const first = orderRequests()
  const { promise, resolve } = Promise.withResolvers<string>()
  const done = Promise.withResolvers<void>()
  const preceding = first(purchase, async key => { resolve(key); await done.promise; return ok(key) })
  const key = await promise
  assert.equal((await orderRequests()(purchase, ok)).order.id, key)
  const next = await lose()
  assert.notEqual(next, key)
  done.resolve()
  await preceding
  assert.equal((await orderRequests()(purchase, ok)).order.id, next)
})

test('denied or malformed storage never blocks checkout or forgets a same-page retry', async t => {
  const store = storage(t)
  const request = orderRequests()
  store.block(true)
  const key = await lose(request)
  assert.equal((await request(purchase, ok)).order.id, key)
  store.block(false)
  store.corrupt()
  const next = await lose(request)
  assert.equal((await orderRequests()(purchase, ok)).order.id, next)
  const known = await lose(request)
  store.block(true)
  assert.equal((await request(purchase, ok)).order.id, known)
})

test('a key released in another tab is not reused by the tab that lost the response', async t => {
  storage(t)
  const first = orderRequests()
  const key = await lose(first)
  assert.equal((await orderRequests()(purchase, ok)).order.id, key)
  assert.notEqual((await first(purchase, ok)).order.id, key)
})

test('a missing order in a successful HTTP response still counts as an uncertain result', async t => {
  storage(t)
  let sent = ''
  await assert.rejects(orderRequests()(purchase, async key => { sent = key; return { order: { id: '' } } }), RequestError)
  assert.equal((await orderRequests()(purchase, ok)).order.id, sent)
})

test('unavailable hashing keeps retries in memory and never persists the raw identity', async t => {
  const store = storage(t)
  t.mock.method(crypto.subtle, 'digest', async () => { throw new Error('unavailable') })
  const request = orderRequests()
  const key = await lose(request)
  assert.equal(store.data(), null)
  assert.equal((await request(purchase, ok)).order.id, key)
  assert.equal(store.data(), null)
})
