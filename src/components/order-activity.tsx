import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { orderActivityMessage, selectOrderActivity } from '@/lib/order-activity'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { visiblePolling } from '@/lib/visible-polling'
import '@/styles/order-activity.css'

const REFRESH_MS = 30_000
export function OrderActivity({ partner }: { partner?: string }) {
  const { locale } = useStorefrontI18n()
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [notice, setNotice] = useState<ReturnType<typeof selectOrderActivity>>(null)
  const historyIndex = useRef(0)
  const hasShownOrder = useRef(false)

  useEffect(() => {
    if (paused && hasShownOrder.current) return
    const controller = new AbortController()
    const query = partner ? '?' + new URLSearchParams({ partner }) : ''
    const stop = visiblePolling(async () => {
      if (paused && hasShownOrder.current) return
      try {
        const response = await fetch('/api/order-activity' + query, {
          credentials: 'omit',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        const activity = response.ok ? selectOrderActivity(await response.json(), historyIndex.current) : null
        if (controller.signal.aborted || document.hidden) return
        hasShownOrder.current = Boolean(activity)
        if (activity) historyIndex.current = activity.nextIndex
        setNotice(activity)
      } catch {
        if (!controller.signal.aborted) setNotice(null)
      }
    }, REFRESH_MS)
    return () => {
      controller.abort()
      stop()
    }
  }, [paused, partner])

  if (!notice) return null
  const english = locale === 'en'
  const label = notice.historical ? (english ? 'Order replay' : '历史订单回放') : (english ? 'Recent order' : '最新订单')
  const toggleLabel = paused ? (english ? 'Resume order activity' : '继续订单轮播') : (english ? 'Pause order activity' : '暂停订单轮播')
  const message = orderActivityMessage(notice, locale)
  return <aside className="order-activity" aria-label={english ? 'Order activity' : '订单动态'}>
    <span className="order-activity-content" key={JSON.stringify([label, message, notice.product])}>
      <span className="order-activity-label">{label}</span>
      <span className="order-activity-message">{message}</span>
      <strong className="order-activity-product">{notice.product}</strong>
    </span>
    <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
    </button>
  </aside>
}
