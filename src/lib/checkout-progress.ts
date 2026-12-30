import type { ServerOrder } from './use-store.ts'

// A list refresh can receive a payment-code stop while an older poll is in
// flight. The stop has no order version of its own. Carry only this flag over;
// a QR, payment, expiry, later poll or manual query can supersede it.
export function checkoutPollResult(start: ServerOrder, current: ServerOrder, result: ServerOrder): ServerOrder {
  const info = result.fulfillment
  if (current.id !== result.id || current.version !== result.version || start.fulfillment?.paymentCodeStopped
    || !current.fulfillment?.paymentCodeStopped || result.status !== 'pending' || result.paymentStatus !== 'unpaid'
    || !info || info.paymentCodeStopped || info.paymentQr || info.paymentExpired) return result
  return { ...result, fulfillment: { ...info, paymentCodeStopped: true } }
}

export function checkoutRequestError(status: ServerOrder['status'], unknown: boolean, submission: string, refresh: string, error?: string) {
  if (status === 'success') return ''
  return (!unknown && submission) || refresh || error
}
