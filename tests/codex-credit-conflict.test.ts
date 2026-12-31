import test from 'node:test'
import assert from 'node:assert/strict'
import { approveRefund, setup, type Context } from './recharge-fixture.ts'
import { reconcileRechargeRefunds } from '../worker/refunds.ts'

async function creditOrder(t: Context, points: 150 | 1000, preparePayment = true) {
  const s = setup(t), buyer = await s.buyer()
  const plan = 'codex-credits-' + points
  const code = points === 150 ? 'fixture_channel2_small' : 'chatgpt_codex_1000_cdk'
  // Only the in-memory store has prices for the two unlisted packs.
  const expectedPrice = points === 150 ? 6012 : 40123
  s.db.prepare("INSERT INTO catalog_plans(id,product_id,name,price_cents,enabled,updated_at) VALUES (?,'codex-credits',?,?,1,0)")
    .run(plan, points + ' 点', expectedPrice)
  s.env.RECHARGE_CODEX_PRODUCT_MAP = JSON.stringify({ [plan]: code })
  Object.assign(s.products[0], { product_code: code, supply_price: points === 150 ? '42.00' : '312.95', product_type: 'credit', credits_quantity: points })
  s.faceToFace()
  const created = await s.call('/api/orders', { plan, expectedPrice, email: 'buyer@example.test', key: crypto.randomUUID() }, buyer)
  assert.ok(created.ok, await created.clone().text())
  const { id } = (await created.json()).order
  const read = async () => (await (await s.call('/api/orders/' + id, undefined, buyer)).json()).order
  const submit = () => s.submit(id, buyer)
  const posts = (path = '/v1/redemptions') => s.calls.filter(c => c.path === path).length
  const query = () => s.query(id, buyer)
  const report = async (metadata: Record<string, unknown>) => {
    let checked = false
    s.override(path => {
      if (path !== '/v1/orders/ord_test') return
      checked = true
      return Response.json({ data: { ...s.remoteOrder(), ...metadata } })
    })
    const response = await query()
    assert.ok(response.ok, 'return the updated order so the buyer can discard the old QR')
    assert.ok(checked, 'must recheck the original supplier order')
    return (await response.json()).order
  }
  const conflict = () => report(points === 150 ? { credits_quantity: 500 } : { product_type: 'subscription' })
  const recover = () => report({ product_type: 'credit', credits_quantity: points })
  const pay = async () => {
    s.setPayment('paid')
    assert.ok((await query()).ok)
    assert.equal((await read()).fulfillment.canSubmit, true)
  }
  if (preparePayment) assert.ok((await query()).ok)
  return { s, buyer, id, expectedPrice, read, submit, posts, query, report, conflict, recover, pay }
}

for (const points of [150, 1000] as const) {
  test(`Codex ${points}: contradictory creation pins the order without accepting payment or replaying the write`, async t => {
    const { s, id, expectedPrice, query, report, posts } = await creditOrder(t, points, false)
    const receipt = { merchant_order_no: id, sale_amount: (expectedPrice / 100).toFixed(2), merchant_margin: '0.00', payment_status: 'paid' }
    s.override(path => path === '/v1/orders' ? Response.json({ data: { ...s.remoteOrder(), ...receipt, credits_quantity: 500 } }) : undefined)
    const created = (await (await query()).json()).order
    assert.equal(created?.fulfillment.financialHold, true)
    assert.equal(created.paymentStatus, 'unpaid')
    assert.equal((await report(receipt)).fulfillment.canSubmit, false)
    assert.equal((await report({ ...receipt, product_type: 'credit', credits_quantity: points })).fulfillment.canSubmit, true)
    assert.equal(posts('/v1/orders'), 1)
  })

  test(`Codex ${points}: a conflicting order hides the issued QR until a matching read`, async t => {
    const { read, conflict, recover, posts } = await creditOrder(t, points)
    assert.ok((await read()).fulfillment.paymentQr)
    assert.equal((await conflict()).fulfillment.paymentQr, null)
    assert.ok((await recover()).fulfillment.paymentQr)
    assert.equal(posts('/v1/orders'), 1)
  })

  test(`Codex ${points}: a conflict after verified payment blocks first submission until the same order recovers`, async t => {
    const { pay, conflict, recover, submit, posts } = await creditOrder(t, points)
    await pay()
    const held = await conflict()
    const denied = await submit()
    assert.equal(posts(), 0)
    assert.equal(denied.ok, false)
    assert.equal(held.fulfillment.canSubmit, false)
    assert.equal((await recover()).fulfillment.canSubmit, true)
    assert.ok((await submit()).ok)
    assert.equal(posts(), 1)
  })

  test(`Codex ${points}: concurrent task success cannot complete a conflicting order`, async t => {
    const { s, pay, submit, conflict, recover, posts } = await creditOrder(t, points)
    await pay()
    assert.ok((await submit()).ok)
    s.setTask('succeeded')
    const held = await conflict()
    assert.notEqual(held.status, 'success')
    assert.equal(held.fulfillment.canSubmit, false)
    assert.equal((await recover()).status, 'success')
    assert.equal(posts(), 1)
  })
}

test('Codex: an unrelated response cannot freeze payment, but a simultaneous price and size mismatch on the same order must', async t => {
  const { s, pay, query, read, report, submit, posts, recover } = await creditOrder(t, 1000)
  await pay()
  s.override(path => path === '/v1/orders/ord_test' ? Response.json({ data: { ...s.remoteOrder(), merchant_order_no: 'different_order', credits_quantity: 500 } }) : undefined)
  assert.equal((await query()).ok, false)
  assert.equal((await read()).fulfillment.canSubmit, true)
  const held = await report({ credits_quantity: 500, sale_amount: '199.00' })
  assert.equal(held.fulfillment.canSubmit, false)
  assert.equal((await submit()).ok, false)
  assert.equal(posts(), 0)
  assert.equal((await recover()).fulfillment.canSubmit, true)
})

test('Codex: changed SKU or pack count blocks a paid order even when the declared size is unchanged', async t => {
  const { pay, report, submit, recover, posts } = await creditOrder(t, 150)
  await pay()
  for (const mismatch of [{ product_code: 'fixture_other_region' }, { quantity: 2 }]) {
    const held = await report({ product_type: 'credit', credits_quantity: 150, ...mismatch })
    assert.equal(held.fulfillment.canSubmit, false)
    assert.equal((await submit()).ok, false)
    assert.equal(posts(), 0)
    assert.equal((await recover()).fulfillment.canSubmit, true)
  }
})

test('Codex: an order read outage alone preserves the last verified QR and paid state', async t => {
  const { s, query, read, pay, submit, posts } = await creditOrder(t, 150)
  const outage = () => s.override(path => {
    if (path === '/v1/orders/ord_test') throw new TypeError('temporary outage')
  })
  const qr = (await read()).fulfillment.paymentQr
  outage()
  await query()
  assert.equal((await read()).fulfillment.paymentQr, qr)
  s.override(undefined)
  await pay()
  outage()
  await query()
  assert.equal((await read()).fulfillment.canSubmit, true)
  assert.ok((await submit()).ok)
  assert.equal(posts(), 1)
})

test('Codex: a corrected pack must not clear a pending refund or dispatch it twice', async t => {
  const { s, id, buyer, expectedPrice, pay, conflict, recover, submit, posts, read } = await creditOrder(t, 1000)
  await pay()
  const admin = await s.login()
  const refund = await approveRefund(s, id, buyer, admin, expectedPrice)
  const path = '/v1/orders/ord_test/refunds'
  await s.call('/api/admin/refunds/' + refund, { action: 'execute-refund', version: 1, note: '测试原路退款' }, admin)
  assert.equal(posts(path), 1)
  await conflict()
  assert.equal((await recover()).fulfillment.canSubmit, false)
  assert.equal((await submit()).ok, false)
  assert.equal(posts(), 0)
  s.setRefund('succeeded')
  s.setPayment('refunded')
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 1)
  assert.equal((await read()).refundedCents, expectedPrice)
  assert.equal(posts(path), 1)
})
