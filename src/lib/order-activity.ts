import { ORDER_ACTIVITY_BRANDS, ORDER_ACTIVITY_LIMIT, ORDER_ACTIVITY_PRODUCT_LIMIT, ORDER_ACTIVITY_RECENT_MINUTES, type OrderActivityEntry } from '../../shared/order-activity.ts'
import type { StorefrontLocale } from './storefront-locale.ts'

function isEntry(value: unknown): value is OrderActivityEntry {
  if (!value || typeof value !== 'object' || !('minutesAgo' in value) || !('product' in value)) return false
  return typeof value.minutesAgo === 'number' && Number.isSafeInteger(value.minutesAgo) && value.minutesAgo >= 0 &&
    typeof value.product === 'string' && value.product.trim().length > 0 && value.product.length <= ORDER_ACTIVITY_PRODUCT_LIMIT &&
    'brand' in value && ORDER_ACTIVITY_BRANDS.some(brand => brand === value.brand)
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

const HOUR = 60, DAY = 24 * HOUR

// Orders are limited to the last seven days, so minutes, hours and days cover every case.
export function orderActivityTime(minutesAgo: number, locale: StorefrontLocale) {
  const english = locale === 'en'
  if (minutesAgo < 1) return english ? 'just now' : '刚刚'
  const [count, zh, en] = minutesAgo < HOUR ? [minutesAgo, '分钟', 'minute']
    : minutesAgo < DAY ? [Math.floor(minutesAgo / HOUR), '小时', 'hour']
      : [Math.floor(minutesAgo / DAY), '天', 'day']
  return english ? `${count} ${en}${count === 1 ? '' : 's'} ago` : `${count} ${zh}前`
}

export function orderActivityMessage(activity: { minutesAgo: number }, locale: StorefrontLocale) {
  const time = orderActivityTime(activity.minutesAgo, locale)
  return locale === 'en' ? `Bought ${time}` : `${time}有人购买`
}
