import { ORDER_ACTIVITY_LIMIT, ORDER_ACTIVITY_RECENT_MINUTES } from '../../shared/order-activity.ts'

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

export function orderActivityTime(minutesAgo: number, locale: string) {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (minutesAgo === 0) return locale === 'en' ? 'Just now' : '刚刚'
  if (minutesAgo < 60) return relative.format(-minutesAgo, 'minute')
  if (minutesAgo < 1440) return relative.format(-Math.floor(minutesAgo / 60), 'hour')
  return relative.format(-Math.floor(minutesAgo / 1440), 'day')
}
