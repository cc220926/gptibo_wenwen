import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { platformPaymentLabel, priceAdjustmentText } from '../shared/platform-order-status.ts'
import { confirmedOrderRefund, confirmedPriceAdjustment, fullyRefunded, orderLabel, rechargePollingStopped } from '../src/lib/demo-orders.ts'
import { refundApprovalLimit } from '../src/lib/refunds.ts'
import { profitLabel } from '../src/partner/order-labels.ts'

const completed = {
  id: 'YMX-EXAMPLE', createdAt: 0, plan: 'pro-5x', price: 700, status: 'success',
  platformStatus: { paymentStatus: 'partially_refunded', checkedAt: 1, refundedCents: 0, priceAdjustmentCents: 4500, financialHold: false },
  fulfillment: { rechargeStatus: 'succeeded', confirmedRefundCents: 0, priceAdjustmentCents: 4500 },
} as const

test('an adjustment appears once beside a successful order, without a refund label or commission hold', () => {
  for (const order of [completed, { ...completed, platformStatus: undefined }, { ...completed, fulfillment: undefined }]) {
    assert.equal(confirmedOrderRefund(order), 0)
    assert.equal(confirmedPriceAdjustment(order), 4500)
    assert.equal(priceAdjustmentText(confirmedPriceAdjustment(order)), '已退差价 ¥45.00')
    assert.equal(orderLabel(order), '已完成')
    assert.equal(fullyRefunded(order), false)
  }
  assert.equal(platformPaymentLabel('partially_refunded', 0, 4500), '已退差价')
  const partner = { mode: 'live', status: 'success', payment_status: 'paid', price_cents: 70000, cost_cents: 65000, profit_cents: 5000, refunded_cents: 0, platform_price_adjustment_cents: 4500, payout_status: null }
  assert.equal(profitLabel(partner), '可结算')
})

test('mixed refunds retain the ordinary amount and include the adjustment only when checking for a full refund', () => {
  const partial = { ...completed, refundedCents: 1000, fulfillment: { ...completed.fulfillment, confirmedRefundCents: 1000 } }
  assert.equal(confirmedOrderRefund(partial), 1000)
  assert.equal(platformPaymentLabel('partially_refunded', 1000, 4500), '部分退款')
  assert.equal(orderLabel(partial), '部分退款')
  assert.equal(fullyRefunded(partial), false)
  const full = { ...partial, refundedCents: 65500 }
  assert.equal(orderLabel(full), '已退款')
  assert.equal(fullyRefunded(full), true)
  assert.equal(confirmedOrderRefund(full), 65500)
  assert.equal(orderLabel({ ...completed, refundHold: true }), '售后处理中')
})

test('old receipts remain compatible and missing adjustments do not produce a zero-value message', () => {
  for (const absent of [undefined, null, 0, -1, 1.5, Number.NaN]) assert.equal(priceAdjustmentText(absent), null)
  assert.equal(priceAdjustmentText(1), '已退差价 ¥0.01')
  assert.equal(platformPaymentLabel('partially_refunded'), '部分退款')
  assert.equal(platformPaymentLabel('paid'), '已收款')
  assert.equal(platformPaymentLabel('refunded'), '全额退款')
})

test('a late adjustment lowers the approval limit even if the customer requested the previous full amount', () => {
  const order = { price_cents: 70000, refunded_cents: 1000 }
  assert.equal(refundApprovalLimit(69000, order), 69000)
  assert.equal(refundApprovalLimit(69000, order, 4500), 64500)
  assert.equal(refundApprovalLimit(5000, order, 4500), 5000)
  assert.equal(refundApprovalLimit(69000, order, 69000), 0)
})

test('customer and admin automatic polling stops on supplier instructions or terminal states, without changing submission rights', () => {
  for (const status of ['pending', 'session', 'processing'] as const) {
    assert.equal(rechargePollingStopped({ status }), false)
    assert.equal(rechargePollingStopped({ status, fulfillment: { pollStop: true } }), true)
  }
  for (const status of ['success', 'failed', 'cancelled'] as const) assert.equal(rechargePollingStopped({ status }), true)
  const retry = { ...completed, status: 'failed' as const, platformStatus: undefined, fulfillment: { pollStop: true, rechargeStatus: 'failed', canSubmit: true } }
  assert.equal(rechargePollingStopped(retry), true)
  assert.equal(orderLabel(retry), '可重新提交')
})

test('order list and checkout render the confirmed adjustment once, with manual refresh still available on a stopped active order', async t => {
  // Vite resolves the production React components in memory, without listening on a port.
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: { '@': process.cwd() + '/src' } },
  })
  t.after(() => vite.close())
  const { OrdersWorkspace } = await vite.ssrLoadModule('/src/components/orders-workspace.tsx')
  const { LiveCheckout } = await vite.ssrLoadModule('/src/components/live-checkout.tsx')
  const { RechargeRecoveryPanel } = await vite.ssrLoadModule('/src/admin/RechargeRecoveryPanel.tsx')
  const order = { ...completed, mode: 'live', paymentStatus: 'paid', fulfillment: { ...completed.fulfillment, pollStop: true } }
  const list = renderToStaticMarkup(createElement(OrdersWorkspace, { orders: [order], filtered: [order], ready: true, query: '', filter: 'all' }))
  const checkout = renderToStaticMarkup(createElement(LiveCheckout, { order, open: true }))
  for (const markup of [list, checkout]) {
    assert.equal(markup.match(/已退差价 ¥45\.00/g)?.length, 1)
    assert.doesNotMatch(markup, /全额退款|部分退款|重新提交/)
  }
  assert.match(checkout, /充值已完成/)
  assert.doesNotMatch(checkout, /自动查单已暂停/)
  const active = { ...order, status: 'processing', platformStatus: undefined, fulfillment: { rechargeStatus: 'running', pollStop: true, syncError: true } }
  const pending = renderToStaticMarkup(createElement(LiveCheckout, { order: active, open: true }))
  assert.doesNotMatch(pending, /已退差价|正在核对原任务/)
  assert.match(pending, /自动查单已暂停/)
  assert.match(pending, /刷新进度<\/button>/)
  const paymentQr = 'https://qr.alipay.com/bax01234567890'
  const payment = (pollStop?: boolean, qr?: string, paymentCodeStopped?: boolean) => renderToStaticMarkup(createElement(LiveCheckout, {
    order: { ...active, createdAt: Date.now(), status: 'pending', paymentStatus: 'unpaid', fulfillment: { pollStop, paymentQr: qr, paymentCodeStopped } }, open: true,
  }))
  const stoppedQr = payment(true, paymentQr)
  assert.ok(stoppedQr.includes(`href="${paymentQr}"`))
  for (const markup of [stoppedQr, payment(true)]) {
    assert.match(markup, /自动查单已暂停/)
    assert.match(markup, /请勿重复支付/)
    assert.match(markup, /刷新进度<\/button>/)
    assert.doesNotMatch(markup, /自动更新进度|准备好后自动显示|正在生成支付二维码/)
  }
  assert.match(payment(undefined, paymentQr), /付款后自动更新进度/)
  assert.match(payment(false), /准备好后自动显示/)
  const codeStopped = payment(undefined, undefined, true)
  assert.match(codeStopped, /付款码获取已暂停/)
  assert.match(codeStopped, /已付款请勿重复支付/)
  assert.match(codeStopped, /刷新进度<\/button>/)
  assert.doesNotMatch(codeStopped, /自动查单已暂停|正在生成支付二维码|准备好后自动显示/)
  assert.match(payment(undefined, paymentQr, true), /付款后自动更新进度/)
  assert.match(renderToStaticMarkup(createElement(RechargeRecoveryPanel, { order: active })), /已停止自动查单/)
  const failed = { ...active, status: 'failed', platformStatus: { paymentStatus: 'paid', refundedCents: 0, financialHold: false, checkedAt: 123 } }
  for (const [manualCheckedAt, canSubmit, disabled] of [[null, true, true], [122, true, true], [123, false, true], [123, true, false]] as const) {
    const markup = renderToStaticMarkup(createElement(RechargeRecoveryPanel, {
      order: { ...failed, fulfillment: { pollStop: true, rechargeStatus: 'failed', canSubmit } },
      credential: { saved: true, mode: 'session' }, manualCheckedAt,
    }))
    const button = markup.match(/<button[^>]*>.*?<\/button>/g)?.find(item => item.includes('自动补发'))
    assert.ok(button)
    assert.equal(button.includes(' disabled='), disabled)
  }
})
