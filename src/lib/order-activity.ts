import { ORDER_ACTIVITY_LIMIT, ORDER_ACTIVITY_RECENT_MINUTES } from '../../shared/order-activity.ts'
import type { StorefrontLocale } from './storefront-locale.ts'

export function selectOrderActivity(data: unknown, historyIndex: number) {
  if (!data || typeof data !== 'object' || !('minutesAgo' in data)) return null
  const ages = data.minutesAgo
  if (!Array.isArray(ages) || !ages.length || ages.length > ORDER_ACTIVITY_LIMIT ||
    ages.some((age, i) => !Number.isSafeInteger(age) || age < 0 || (i > 0 && age < ages[i - 1]))) return null

  if (ages[0] < ORDER_ACTIVITY_RECENT_MINUTES) {
    return { minutesAgo: ages[0] as number, historical: false, nextIndex: 0 }
  }
  const index = historyIndex % ages.length
  return { minutesAgo: ages[index] as number, historical: true, nextIndex: (index + 1) % ages.length }
}

export function orderActivityMessage(activity: { minutesAgo: number; historical: boolean }, locale: StorefrontLocale) {
  const english = locale === 'en'
  if (!activity.historical && activity.minutesAgo === 0) return english ? 'Someone just placed an order' : '刚刚有人下单'
  return english ? 'Someone placed an order one minute ago' : '一分钟前有人下单'
}
