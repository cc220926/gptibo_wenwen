import test from 'node:test'
import assert from 'node:assert/strict'
import { approveRefund, setup, type Context } from './recharge-fixture.ts'
import { reconcileRechargeRefunds } from '../worker/refunds.ts'
import { reconcileRecharge } from '../worker/recharge/service.ts'
import { getOrder } from '../worker/order-state.ts'

const subscriptions = {
  plus: 'chatgpt_plus_cdk_1m', 'pro-5x': 'chatgpt_pro_5x_cdk_1m',
  'pro-20x': 'chatgpt_pro_20x_cdk_1m', 'pro-25x': 'chatgpt_pro_50x_cdk_1m',
}
const tiers = [150, 1000, 'plus', 'pro-5x', 'pro-20x', 'pro-25x'] as const

async function orderFixture(t: Context, tier: typeof tiers[number], preparePayment = true) {
  const s = setup(t), buyer = await s.buyer()
  const plan = typeof tier === 'number' ? 'codex-credits-' + tier : tier
  if (typeof tier === 'number') {
    const code = tier === 150 ? 'fixture_channel2_small' : 'chatgpt_codex_1000_cdk'
    // Only the in-memory store has prices for the two unlisted packs.
    s.db.prepare("INSERT INTO catalog_plans(id,product_id,name,price_cents,enabled,updated_at) VALUES (?,'codex-credits',?,?,1,0)")
      .run(plan, tier + ' 点', tier === 150 ? 6012 : 40123)
    s.env.RECHARGE_CODEX_PRODUCT_MAP = JSON.stringify({ [plan]: code })
    Object.assign(s.products[0], { product_code: code, supply_price: tier === 150 ? '42.00' : '312.95', product_type: 'credit', credits_quantity: tier })
  } else {
    s.env.RECHARGE_PRODUCT_MAP = JSON.stringify(subscriptions)
    s.products[0].product_code = subscriptions[tier]
  }
  const expectedPrice = Number(s.db.prepare('SELECT price_cents FROM catalog_plans WHERE id=?').get(plan)!.price_cents)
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
  const mismatch = typeof tier === 'string' ? { product_type: 'credit' } : tier === 150 ? { credits_quantity: 500 } : { product_type: 'subscription' }
  const corrected = typeof tier === 'string' ? {} : { product_type: 'credit', credits_quantity: tier }
  const conflict = () => report(mismatch)
  const recover = () => report(corrected)
  const pay = async () => {
    s.setPayment('paid')
    assert.ok((await query()).ok)
    assert.equal((await read()).fulfillment.canSubmit, true)
  }
  if (preparePayment) assert.ok((await query()).ok)
  return { s, buyer, id, expectedPrice, read, submit, posts, query, report, conflict, recover, pay, mismatch, corrected }
}

for (const points of [150, 1000] as const) {
  test(`Codex ${points}: contradictory creation pins the order without accepting payment or replaying the write`, async t => {
    const { s, id, expectedPrice, query, report, posts } = await orderFixture(t, points, false)
    const receipt = { merchant_order_no: id, sale_amount: (expectedPrice / 100).toFixed(2), merchant_margin: '0.00', payment_status: 'paid' }
    s.override(path => path === '/v1/orders' ? Response.json({ data: { ...s.remoteOrder(), ...receipt, credits_quantity: 500 } }) : undefined)
    const created = (await (await query()).json()).order
    assert.equal(created?.fulfillment.financialHold, true)
    assert.equal(created.paymentStatus, 'unpaid')
    assert.equal((await report(receipt)).fulfillment.canSubmit, false)
    assert.equal((await report({ ...receipt, product_type: 'credit', credits_quantity: points })).fulfillment.canSubmit, true)
    assert.equal(posts('/v1/orders'), 1)
  })

  test(`Codex ${points}: Cron recovers a paid creation conflict after local expiry without notification or replay`, async t => {
    const { s, id, expectedPrice, query, posts } = await orderFixture(t, points, false)
    let size = 500
    s.override(path => path === '/v1/orders' || path === '/v1/orders/ord_test' ? Response.json({ data: {
      ...s.remoteOrder(), merchant_order_no: id, sale_amount: (expectedPrice / 100).toFixed(2),
      merchant_margin: '0.00', payment_status: 'paid', credits_quantity: size,
    } }) : undefined)
    assert.equal((await (await query()).json()).order.fulfillment.financialHold, true)
    const later = Date.now() + 16 * 60_000
    t.mock.method(Date, 'now', () => later)
    await reconcileRecharge(s.env)
    assert.equal((await getOrder(s.env, id)).status, 'cancelled')
    size = points
    await reconcileRecharge(s.env)
    assert.equal((await getOrder(s.env, id)).status, 'session')
    assert.equal(posts('/v1/orders'), 1)
    assert.equal(posts(), 0)
  })

  test(`Codex ${points}: a conflict after verified payment blocks first submission until the same order recovers`, async t => {
    const { pay, conflict, recover, submit, posts } = await orderFixture(t, points)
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
    const { s, pay, submit, conflict, recover, posts } = await orderFixture(t, points)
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

for (const tier of tiers) {
  const label = typeof tier === 'string' ? tier : 'Codex ' + tier
  test(`${label}: a conflicting order hides the issued QR until a matching read`, async t => {
    const { read, conflict, recover, posts } = await orderFixture(t, tier)
    const issued = await read()
    assert.ok(issued.fulfillment.paymentQr)
    const held = await conflict()
    assert.equal(held.fulfillment.paymentQr, null)
    assert.equal(held.fulfillment.packMismatch, true)
    assert.ok(held.version > issued.version)
    assert.equal((await conflict()).version, held.version)
    const corrected = await recover()
    assert.ok(corrected.version > held.version)
    assert.ok(!corrected.fulfillment.packMismatch)
    assert.ok(corrected.fulfillment.paymentQr)
    assert.equal((await recover()).version, corrected.version)
    assert.equal(posts('/v1/orders'), 1)
  })

  for (const outcome of ['succeeded', 'failed', 'cancelled', 'late success', 'refunded']) {
    test(`${label}: reconcile a stopped task after a pack correction (${outcome})`, async t => {
      const { s, id, pay, submit, query, read, posts, mismatch, corrected } = await orderFixture(t, tier)
      await pay()
      assert.ok((await submit()).ok)
      const task = '/v1/redemptions/ful_test'
      const late = outcome === 'late success'
      if (late) {
        s.setTask('failed')
        s.override(path => path === task ? Response.json({ data: { ...s.redemption(), progress_version: 2 } }) : undefined)
        assert.equal((await (await query()).json()).order.status, 'failed')
      }
      const failed = outcome === 'failed' || outcome === 'cancelled'
      s.setTask(failed ? outcome : 'succeeded')
      let fields: Record<string, unknown> = mismatch
      s.override(path => {
        if (path === task) return Response.json({ data: { ...s.redemption(), progress_version: 3, poll_stop: true } })
        if (path === '/v1/orders/ord_test') return Response.json({ data: { ...s.remoteOrder(), ...fields } })
      })
      const held = (await (await query()).json()).order
      assert.equal(held.fulfillment.financialHold, true)
      assert.equal(held.status, late ? 'failed' : 'processing')
      assert.equal(posts(task), late ? 2 : 1)
      const later = Date.now() + 301_000
      t.mock.method(Date, 'now', () => later)
      const refunded = outcome === 'refunded'
      fields = {
        ...corrected,
        ...(failed && { fulfillment_status: outcome }),
        ...(refunded && { payment_status: 'refunded', refunded_amount: s.remoteOrder().sale_amount, merchant_margin: '0.00' }),
      }
      await reconcileRecharge(s.env)
      const current = await getOrder(s.env, id)
      assert.equal(current.status, refunded ? 'processing' : failed ? 'failed' : 'success')
      const snapshot = s.db.prepare('SELECT financial_hold,verified_at FROM recharge_orders WHERE order_id=?').get(id)!
      assert.ok(snapshot.verified_at)
      assert.equal(snapshot.financial_hold, Number(refunded))
      assert.equal((await read()).fulfillment.canSubmit, false)
      assert.equal(posts(task), late ? 2 : 1)
      assert.equal(posts(), 1)
    })
  }

  test(`${label}: a completed order exposes a pack check for manual refresh without another redemption`, async t => {
    const { s, pay, submit, query, report, recover, posts, mismatch } = await orderFixture(t, tier)
    await pay()
    assert.ok((await submit()).ok)
    s.setTask('succeeded')
    const completed = (await (await query()).json()).order
    assert.equal(completed.status, 'success')
    const held = await report({ ...mismatch, poll_stop: true })
    assert.equal(held.status, 'success')
    assert.equal(held.fulfillment.pollStop, true)
    assert.equal(held.fulfillment.packMismatch, true)
    assert.equal(held.fulfillment.canSubmit, false)
    assert.ok(held.version > completed.version)
    const later = Date.now() + 301_000
    t.mock.method(Date, 'now', () => later)
    const restored = await recover()
    assert.equal(restored.status, 'success')
    assert.ok(!restored.fulfillment.packMismatch)
    assert.equal(restored.fulfillment.financialHold, false)
    assert.ok(restored.version > held.version)
    assert.equal(posts(), 1)
  })

  test(`${label}: a stopped success waits for a clear order read even after pack correction`, async t => {
    const { s, id, pay, submit, query, posts, mismatch, corrected } = await orderFixture(t, tier)
    await pay()
    assert.ok((await submit()).ok)
    s.setTask('succeeded')
    const task = '/v1/redemptions/ful_test'
    let fields: Record<string, unknown> = mismatch
    s.override(path => {
      if (path === task) return Response.json({ data: { ...s.redemption(), poll_stop: true } })
      if (path === '/v1/orders/ord_test') return Response.json({ data: { ...s.remoteOrder(), ...fields } })
    })
    assert.equal((await (await query()).json()).order.fulfillment.financialHold, true)
    let now = Date.now()
    t.mock.method(Date, 'now', () => now)
    const reconcile = async (snapshot: Record<string, unknown>) => {
      fields = { ...corrected, ...snapshot }
      now += 301_000
      await reconcileRecharge(s.env)
      return (await getOrder(s.env, id)).status
    }
    assert.equal(await reconcile({ fulfillment_paused: true }), 'processing')
    assert.equal(await reconcile({ fulfillment_next_action: 'wait' }), 'processing')
    assert.equal(await reconcile({ fulfillment_status: 'running' }), 'processing')
    assert.equal(await reconcile({ fulfillment_resolution: 'manual' }), 'processing')
    assert.equal(await reconcile({ fulfillment_next_action: 'none' }), 'success')
    assert.equal(posts(task), 1)
    assert.equal(posts(), 1)
  })
}

for (const pause of ['order', 'manual', 'task'] as const) {
  test(`pack correction cannot bypass a retry block (${pause})`, async t => {
    const { s, query, pay, submit, read, posts, mismatch, corrected } = await orderFixture(t, pause === 'order' ? 'plus' : 150)
    await pay()
    assert.ok((await submit()).ok)
    s.setTask('failed', true)
    let frozen = true
    const gate = pause === 'order' ? { fulfillment_paused: true } : pause === 'manual' ? { fulfillment_resolution: 'manual' } : {}
    s.override(path => {
      if (path === '/v1/redemptions/ful_test') return Response.json({ data: { ...s.redemption(), paused: pause === 'task', poll_stop: true } })
      if (path === '/v1/orders/ord_test') return Response.json({ data: { ...s.remoteOrder(), ...(frozen ? mismatch : { ...corrected, ...gate }) } })
    })
    assert.equal((await (await query()).json()).order.fulfillment.packMismatch, true)
    frozen = false
    const later = Date.now() + 301_000
    t.mock.method(Date, 'now', () => later)
    await reconcileRecharge(s.env)
    const restored = await read()
    assert.equal(restored.fulfillment.financialHold, false)
    assert.equal((await submit()).status, 409)
    assert.equal(restored.fulfillment.canSubmit, false)
    assert.equal(posts(), 1)
  })
}

for (const list of [true, false]) {
  test(`a ${list ? 'list' : 'detail'} sync returns the version of the pack hold it just discovered`, async t => {
    const { s, id, buyer, read, mismatch } = await orderFixture(t, list ? 'plus' : 1000)
    const issued = await read()
    assert.ok(issued.fulfillment.paymentQr)
    s.override(path => path === '/v1/orders/ord_test' ? Response.json({ data: { ...s.remoteOrder(), ...mismatch } }) : undefined)
    const later = Date.now() + 6000
    t.mock.method(Date, 'now', () => later)
    const held = list ? (await (await s.call('/api/orders', undefined, buyer)).json()).orders[0] : await read()
    assert.equal(held.fulfillment.packMismatch, true)
    assert.equal(held.fulfillment.paymentQr, null)
    assert.ok(held.version > issued.version)
    assert.equal(held.version, (await getOrder(s.env, id)).version)
  })
}

test('an already accounted partial refund must not hide a later pack release', async t => {
  const { s, id, buyer, pay, submit, query, conflict, recover, posts } = await orderFixture(t, 'plus')
  await pay()
  assert.ok((await submit()).ok)
  s.setTask('succeeded')
  assert.equal((await (await query()).json()).order.status, 'success')
  const admin = await s.login()
  const refund = await approveRefund(s, id, buyer, admin, 100)
  await s.call('/api/admin/refunds/' + refund, { action: 'execute-refund', version: 1, note: '测试原路退款' }, admin)
  s.setRefund('succeeded')
  s.setPayment('partially_refunded')
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 1)
  const held = await conflict()
  assert.equal(held.fulfillment.packMismatch, true)
  const released = await recover()
  assert.equal(released.refundedCents, 100)
  assert.equal(released.fulfillment.financialHold, false)
  assert.ok(released.version > held.version)
  assert.equal(released.fulfillment.canSubmit, false)
  assert.equal(posts(), 1)
})

test('Codex: an unrelated response cannot freeze payment, but a simultaneous price and size mismatch on the same order must', async t => {
  const { s, pay, query, read, report, submit, posts, recover } = await orderFixture(t, 1000)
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
  const { pay, report, submit, recover, posts } = await orderFixture(t, 150)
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
  const { s, query, read, pay, submit, posts } = await orderFixture(t, 150)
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

async function pendingRefund(t: Context) {
  const order = await orderFixture(t, 1000)
  const { s, id, buyer, expectedPrice, pay, conflict, posts } = order
  await pay()
  const admin = await s.login()
  const refund = await approveRefund(s, id, buyer, admin, expectedPrice)
  const path = '/v1/orders/ord_test/refunds'
  await s.call('/api/admin/refunds/' + refund, { action: 'execute-refund', version: 1, note: '测试原路退款' }, admin)
  assert.equal(posts(path), 1)
  assert.equal((await conflict()).fulfillment.financialHold, true)
  return { ...order, path }
}

test('Codex: a corrected pack must not clear a pending refund or dispatch it twice', async t => {
  const { s, recover, submit, posts, read, expectedPrice, path } = await pendingRefund(t)
  assert.equal((await recover()).fulfillment.canSubmit, false)
  assert.equal((await submit()).ok, false)
  assert.equal(posts(), 0)
  s.setRefund('succeeded')
  s.setPayment('refunded')
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 1)
  assert.equal((await read()).refundedCents, expectedPrice)
  assert.equal(posts(path), 1)
})

test('Codex: an in-flight refund can settle without optional pack metadata only after its full amount matches', async t => {
  const { s, expectedPrice, read, submit, posts, path } = await pendingRefund(t)
  s.setRefund('succeeded')
  s.setPayment('refunded')
  s.override(url => url === '/v1/orders/ord_test' ? Response.json({ data: {
    ...s.remoteOrder(), payment_status: 'partially_refunded', refunded_amount: ((expectedPrice - 1) / 100).toFixed(2),
  } }) : undefined)
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 0)
  assert.equal((await read()).refundedCents, 0)
  assert.equal((await submit()).ok, false)
  // A confirmed amount cannot override an explicitly contradictory pack.
  s.override(url => url === '/v1/orders/ord_test' ? Response.json({ data: { ...s.remoteOrder(), credits_quantity: 500 } }) : undefined)
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 0)
  assert.equal((await read()).refundedCents, 0)
  s.override(undefined)
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 1)
  assert.equal((await reconcileRechargeRefunds(s.env)).completed, 0)
  assert.equal((await read()).refundedCents, expectedPrice)
  assert.equal((await submit()).ok, false)
  assert.equal(posts(), 0)
  assert.equal(posts(path), 1)
})
