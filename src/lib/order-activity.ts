import { ORDER_ACTIVITY_BRANDS, ORDER_ACTIVITY_PRODUCT_LIMIT, ORDER_ACTIVITY_WINDOW_MINUTES, type OrderActivityEntry } from '../../shared/order-activity.ts'
import type { StorefrontLocale } from './storefront-locale.ts'

function isEntry(value: unknown): value is OrderActivityEntry {
  if (!value || typeof value !== 'object' || !('minutesAgo' in value) || !('product' in value)) return false
  return typeof value.minutesAgo === 'number' && Number.isSafeInteger(value.minutesAgo) && value.minutesAgo >= 0 && value.minutesAgo < ORDER_ACTIVITY_WINDOW_MINUTES &&
    typeof value.product === 'string' && value.product.trim().length > 0 && value.product.length <= ORDER_ACTIVITY_PRODUCT_LIMIT &&
    'brand' in value && ORDER_ACTIVITY_BRANDS.some(brand => brand === value.brand)
}

export function readLatestOrderActivity(data: unknown) {
  if (!data || typeof data !== 'object' || !('orders' in data) || !Array.isArray(data.orders)) return null
  const order: unknown = data.orders[0]
  if (!isEntry(order)) return null
  const maximumSeconds = (ORDER_ACTIVITY_WINDOW_MINUTES - order.minutesAgo) * 60
  const seconds = 'expiresInSeconds' in data ? data.expiresInSeconds : maximumSeconds
  if (typeof seconds !== 'number' || !Number.isSafeInteger(seconds) || seconds <= 0 || seconds > maximumSeconds) return null
  return { order, expiresInMs: seconds * 1000 }
}

export function orderActivityMessage(activity: { minutesAgo: number }, locale: StorefrontLocale) {
  const { minutesAgo } = activity
  if (minutesAgo === 0) return locale === 'en' ? 'Ordered just now' : '刚刚有人下单'
  return locale === 'en' ? `Ordered ${minutesAgo} minute${minutesAgo === 1 ? '' : 's'} ago` : `${minutesAgo} 分钟前有人下单`
}
