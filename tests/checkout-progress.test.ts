import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutPollResult, checkoutRequestError } from '../src/lib/checkout-progress.ts'
import type { ServerOrder } from '../src/lib/use-store.ts'

const pending = { id: 'YMX-1', version: 1, status: 'pending', paymentStatus: 'unpaid', fulfillment: { canSubmit: false } } as ServerOrder
const stopped = { ...pending, fulfillment: { ...pending.fulfillment!, paymentCodeStopped: true } }

test('an older in-flight poll preserves only the intervening payment-code stop', () => {
  const response = { ...pending, fulfillment: { ...pending.fulfillment!, syncError: true } }
  const next = checkoutPollResult(pending, stopped, response)
  assert.equal(next.fulfillment?.paymentCodeStopped, true)
  assert.equal(next.fulfillment?.syncError, true)
  assert.equal(checkoutPollResult(stopped, stopped, response), response)
  for (const newer of [
    { ...pending, version: 2 }, { ...pending, status: 'session' as const, paymentStatus: 'paid' },
    { ...pending, fulfillment: { ...pending.fulfillment!, paymentExpired: true } },
    { ...pending, fulfillment: { ...pending.fulfillment!, paymentQr: 'https://qr.alipay.com/bax0123456789' } },
  ]) assert.equal(checkoutPollResult(pending, stopped, newer), newer)
})

test('confirmed completion supersedes stale network failures without hiding active checkout errors', () => {
  assert.equal(checkoutRequestError('success', false, 'submission', 'query', 'offline'), '')
  assert.equal(checkoutRequestError('processing', false, 'submission', 'query'), 'submission')
  assert.equal(checkoutRequestError('processing', true, 'submission', 'query'), 'query')
  assert.equal(checkoutRequestError('pending', false, '', '', 'offline'), 'offline')
})
