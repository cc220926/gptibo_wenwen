export const ORDER_ACTIVITY_LIMIT = 8
export const ORDER_ACTIVITY_RECENT_MINUTES = 2
export const ORDER_ACTIVITY_PRODUCT_LIMIT = 120
export const ORDER_ACTIVITY_WINDOW_DAYS = 7

export const ORDER_ACTIVITY_BRANDS = ['chatgpt', 'codex', 'claude', 'gemini', 'grok', 'x-premium', 'duolingo', 'gmail', 'muse', 'other'] as const
export type OrderActivityBrand = typeof ORDER_ACTIVITY_BRANDS[number]

export type OrderActivityEntry = { minutesAgo: number; product: string; brand: OrderActivityBrand }

// Muse plans are custom catalog entries delivered through muse_plans, so they are identified by fulfilment, not name.
export function orderActivityBrand(productId: string, muse: boolean): OrderActivityBrand {
  if (muse) return 'muse'
  if (productId === 'codex-credits' || productId === 'codex-sms') return 'codex'
  return ORDER_ACTIVITY_BRANDS.find(brand => brand !== 'muse' && brand !== 'other' && brand === productId) ?? 'other'
}
