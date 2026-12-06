import { ORDER_ACTIVITY_LIMIT, ORDER_ACTIVITY_PRODUCT_LIMIT, ORDER_ACTIVITY_RECENT_MINUTES, type OrderActivityEntry } from '../../shared/order-activity.ts'
import type { StorefrontLocale } from './storefront-locale.ts'

function isEntry(value: unknown): value is OrderActivityEntry {
  if (!value || typeof value !== 'object' || !('minutesAgo' in value) || !('product' in value)) return false
  return typeof value.minutesAgo === 'number' && Number.isSafeInteger(value.minutesAgo) && value.minutesAgo >= 0 &&
    typeof value.product === 'string' && value.product.trim().length > 0 && value.product.length <= ORDER_ACTIVITY_PRODUCT_LIMIT
}

export function selectOrderActivity(data: unknown, historyIndex: number) {
  if (!data || typeof data !== 'object' || !('orders' in data)) return null
  const rows = data.orders
  if (!Array.isArray(rows) || !rows.length || rows.length > ORDER_ACTIVITY_LIMIT || !rows.every(isEntry) ||
    rows.some((row, i) => i > 0 && row.minutesAgo < rows[i - 1].minutesAgo)) return null

  if (rows[0].minutesAgo < ORDER_ACTIVITY_RECENT_MINUTES) {
    return { ...rows[0], historical: false, nextIndex: 0 }
  }
  const index = historyIndex % rows.length
  return { ...rows[index], historical: true, nextIndex: (index + 1) % rows.length }
}

export function orderActivityMessage(activity: { minutesAgo: number; historical: boolean }, locale: StorefrontLocale) {
  const english = locale === 'en'
  if (!activity.historical && activity.minutesAgo === 0) return english ? 'Someone just placed an order' : '刚刚有人下单'
  return english ? 'Someone placed an order one minute ago' : '一分钟前有人下单'
}
