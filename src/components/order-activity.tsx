import { useEffect, useRef, useState } from 'react'
import { Bird, Mail, Package, Pause, Play } from 'lucide-react'
import { XLogoPath } from '@/components/brand'
import { orderActivityMessage, selectOrderActivity } from '@/lib/order-activity'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { visiblePolling } from '@/lib/visible-polling'
import '@/styles/order-activity.css'

const REFRESH_MS = 30_000
const MINUTE_MS = 60_000
const MASKED: Record<string, string> = { chatgpt: 'openai', codex: 'codex', claude: 'claude', grok: 'grok' }

function ActivityMark({ brand }: { brand: string }) {
  const mask = MASKED[brand] && `url(/brands/${MASKED[brand]}.svg)`
  const icon = mask ? <span className="order-activity-logo" style={{ maskImage: mask, WebkitMaskImage: mask }} />
    : brand === 'gemini' ? <svg viewBox="0 0 24 24"><path fill="#7e78ee" d="M12 1.5c.7 5.6 4.9 9.8 10.5 10.5-5.6.7-9.8 4.9-10.5 10.5C11.3 16.9 7.1 12.7 1.5 12 7.1 11.3 11.3 7.1 12 1.5Z" /></svg>
      : brand === 'muse' ? <svg viewBox="0 0 60 36" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 31C9 18 12 6 16 6s4 22 9 22 6-22 11-22 5 22 10 22c3 0 6-5 9-12" /></svg>
        : brand === 'x-premium' ? <svg viewBox="0 0 24 24"><XLogoPath /></svg>
          : brand === 'duolingo' ? <Bird />
            : brand === 'gmail' ? <Mail /> : <Package />
  return <span className="order-activity-mark" data-brand={brand} aria-hidden="true">{icon}</span>
}

export function OrderActivity({ partner }: { partner?: string }) {
  const { locale } = useStorefrontI18n()
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [notice, setNotice] = useState<ReturnType<typeof selectOrderActivity>>(null)
  const historyIndex = useRef(0)
  const hasShownOrder = useRef(false)
  const [shownAt, setShownAt] = useState(0)
  const [now, setNow] = useState(0)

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
        const fetchedAt = Date.now()
        setShownAt(fetchedAt)
        setNow(fetchedAt)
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

  // Keep the age accurate between refreshes, including while rotation is paused.
  useEffect(() => {
    if (!notice) return
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS)
    return () => clearInterval(timer)
  }, [notice])

  if (!notice) return null
  const english = locale === 'en'
  const toggleLabel = paused ? (english ? 'Resume order activity' : '继续订单轮播') : (english ? 'Pause order activity' : '暂停订单轮播')
  const minutesAgo = notice.minutesAgo + Math.max(0, Math.floor((now - shownAt) / MINUTE_MS))
  return <aside className="order-activity" aria-label={english ? 'Order activity' : '订单动态'}>
    <p className="order-activity-line" key={notice.product}>
      <ActivityMark brand={notice.brand} />
      <strong className="order-activity-product">{notice.product}</strong>
      <span className="order-activity-time">{orderActivityMessage({ minutesAgo }, locale)}</span>
    </p>
    <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={12} fill="currentColor" aria-hidden="true" /> : <Pause size={12} fill="currentColor" aria-hidden="true" />}
    </button>
  </aside>
}
