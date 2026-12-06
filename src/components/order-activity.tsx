import { useEffect, useState } from 'react'
import { Bird, Mail, Package } from 'lucide-react'
import { XLogoPath } from '@/components/brand'
import { orderActivityMessage, readLatestOrderActivity } from '@/lib/order-activity'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { visiblePolling } from '@/lib/visible-polling'
import type { OrderActivityEntry } from '../../shared/order-activity'
import '@/styles/order-activity.css'

const REFRESH_MS = 30_000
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
  const [notice, setNotice] = useState<OrderActivityEntry | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const query = partner ? '?' + new URLSearchParams({ partner }) : ''
    let expiration: ReturnType<typeof setTimeout> | undefined
    const stop = visiblePolling(async () => {
      const startedAt = performance.now()
      let activity: ReturnType<typeof readLatestOrderActivity> = null
      try {
        const response = await fetch('/api/order-activity' + query, {
          credentials: 'omit',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        if (response.ok) activity = readLatestOrderActivity(await response.json())
      } catch { /* Hide unavailable activity and retry on the next refresh. */ }
      if (controller.signal.aborted || document.hidden) return
      clearTimeout(expiration)
      const remaining = (activity?.expiresInMs ?? 0) - (performance.now() - startedAt)
      if (!activity || remaining <= 0) {
        setNotice(null)
        return
      }
      setNotice(activity.order)
      expiration = setTimeout(() => setNotice(null), remaining)
    }, REFRESH_MS)
    return () => {
      controller.abort()
      stop()
      clearTimeout(expiration)
    }
  }, [partner])

  if (!notice) return null
  return <aside className="order-activity" aria-label={locale === 'en' ? 'Order activity' : '订单动态'}>
    <p className="order-activity-line">
      <ActivityMark brand={notice.brand} />
      <strong className="order-activity-product">{notice.product}</strong>
      <span className="order-activity-time">{orderActivityMessage(notice, locale)}</span>
    </p>
  </aside>
}
