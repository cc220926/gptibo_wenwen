import { useEffect, useRef, useState } from 'react'
import { ShoppingBag, X } from 'lucide-react'
import { orderActivityTime, selectOrderActivity } from '@/lib/order-activity'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { visiblePolling } from '@/lib/visible-polling'
import '@/styles/order-activity.css'

const REFRESH_MS = 30_000
const DISPLAY_MS = 6000

export function OrderActivity({ enabled, partner }: { enabled: boolean; partner?: string }) {
  const { locale } = useStorefrontI18n()
  const [dismissed, setDismissed] = useState(false)
  const [notice, setNotice] = useState<ReturnType<typeof selectOrderActivity>>(null)
  const historyIndex = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!enabled || dismissed) return
    const controller = new AbortController()
    const query = partner ? '?' + new URLSearchParams({ partner }) : ''
    const hideWhenBackgrounded = () => {
      if (document.hidden) { clearTimeout(timer.current); setNotice(null) }
    }
    document.addEventListener('visibilitychange', hideWhenBackgrounded)
    const stop = visiblePolling(async () => {
      const response = await fetch('/api/order-activity' + query, {
        credentials: 'omit',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      })
      const activity = response.ok ? selectOrderActivity(await response.json(), historyIndex.current) : null
      if (controller.signal.aborted || document.hidden) return
      if (!activity) { setNotice(null); return }
      historyIndex.current = activity.nextIndex
      setNotice(activity)
      clearTimeout(timer.current)
      if (document.activeElement !== close.current) timer.current = setTimeout(() => setNotice(null), DISPLAY_MS)
    }, REFRESH_MS)
    return () => {
      controller.abort()
      stop()
      clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', hideWhenBackgrounded)
      setNotice(null)
    }
  }, [enabled, dismissed, partner])

  if (!enabled || dismissed || !notice) return null
  const english = locale === 'en'
  const time = orderActivityTime(notice.minutesAgo, locale)
  const dismissLabel = english ? 'Dismiss order activity' : '关闭订单动态'
  return <aside className="order-activity" aria-label={english ? 'Order activity' : '订单动态'}>
    <ShoppingBag size={17} aria-hidden="true" />
    <span>{notice.historical && <small>{english ? 'Past order' : '历史订单'}</small>}
      {english ? (notice.minutesAgo === 0 ? 'Someone just placed an order' : `Someone placed an order ${time}`) : `${time}有人下单`}
    </span>
    <button ref={close} type="button" aria-label={dismissLabel} title={dismissLabel}
      onFocus={() => clearTimeout(timer.current)}
      onBlur={() => { timer.current = setTimeout(() => setNotice(null), DISPLAY_MS) }}
      onClick={() => setDismissed(true)}><X size={15} aria-hidden="true" /></button>
  </aside>
}
