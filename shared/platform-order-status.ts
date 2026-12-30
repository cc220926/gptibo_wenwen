export type PlatformOrderStatus = { remoteId?: string; paymentStatus: string; refundedCents: number; priceAdjustmentCents?: number; checkedAt: number | null; financialHold: boolean }

export function priceAdjustmentText(cents?: number | null) {
  return typeof cents === 'number' && Number.isSafeInteger(cents) && cents > 0 ? `已退差价 ¥${(cents / 100).toFixed(2)}` : null
}

export function isFullyRefunded(refundedCents: number, priceCents: number, priceAdjustmentCents = 0) {
  return refundedCents > 0 && refundedCents + priceAdjustmentCents >= priceCents
}

export function confirmedRefundLabel(refundedCents: number, priceCents: number, priceAdjustmentCents = 0) {
  if (refundedCents <= 0) return null
  return isFullyRefunded(refundedCents, priceCents, priceAdjustmentCents) ? '已退款' : '部分退款'
}
export function platformPaymentLabel(status: string | null | undefined, refundedCents?: number | null, priceAdjustmentCents?: number | null) {
  if ((status === 'partially_refunded' || status === 'refunded') && refundedCents === 0 && (priceAdjustmentCents ?? 0) > 0) return '已退差价'
  return ({ pending: '待付款', paid: '已收款', refunded: '全额退款', partially_refunded: '部分退款', expired: '已过期', closed: '已关闭' } as Record<string, string>)[status ?? ''] ?? '尚未查询'
}
