import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { formatCatalogPrice, subscriptionSaleStatus, type DisplaySubscriptionPlan } from '@/lib/catalog-display'
import { DECK_CYCLE_MS, deckFrame, deckPlayback, deckTimeline, fanFrame, mixPose } from '@/lib/subscription-motion'

const motionPreference = '(prefers-reduced-motion: reduce)'
const prefersReducedMotion = () => matchMedia(motionPreference).matches
function watchMotionPreference(update: () => void) {
  const media = matchMedia(motionPreference)
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}

export function SubscriptionDeck({ plans, checkoutEnabled }: { plans: DisplaySubscriptionPlan[]; checkoutEnabled: boolean }) {
  const { t, locale } = useStorefrontI18n()
  const deck = useRef<HTMLDivElement>(null)
  const hovered = useRef(false)
  const reduced = useSyncExternalStore(watchMotionPreference, prefersReducedMotion, () => true)
  const { tiers, first, rotate } = deckPlayback(plans, reduced)
  useLayoutEffect(() => {
    const element = deck.current
    if (!element) { hovered.current = false; return }
    const cards = Array.from(element.querySelectorAll<HTMLDivElement>('[data-tier]'))
    const count = cards.length
    if (!count) return
    const paint = (layout: ReturnType<typeof deckFrame>, phase: string) => {
      element.dataset.phase = phase
      cards.forEach((card, i) => {
        const { position: p, scale, z, visible } = layout[i]
        card.style.transform = `translate(calc(-50% + ${p[0]}px),calc(-50% + ${p[1]}px)) rotate(${p[2]}deg) scale(${scale})`
        card.style.setProperty('--tier-z', String(z))
        card.dataset.copyVisible = String(visible)
      })
    }
    const expand = () => fanFrame(element.clientWidth, cards[0].offsetWidth, element.clientHeight, count)
    if (!rotate) {
      const showAll = () => paint(expand(), 'static')
      showAll()
      if (count === 1) return
      const resize = new ResizeObserver(showAll)
      resize.observe(element)
      return () => resize.disconnect()
    }
    let index = first, elapsed = 0, last: number | null = null, frame = 0
    let expanded = false, settling = 0
    let current = deckFrame(index, 0, cards[0].offsetWidth, 'hold', count)
    paint(current, 'hold')
    const tick = (now: number) => {
      const delta = last === null ? 0 : now - last
      last = now
      if (!document.hidden) {
        const open = hovered.current || document.activeElement === element
        if (open !== expanded) {
          if (!open) elapsed = 0
          expanded = open
          settling = 600
        }
        if (!open && settling === 0) elapsed += delta
        if (elapsed >= DECK_CYCLE_MS) { index = (index + Math.floor(elapsed / DECK_CYCLE_MS)) % count; elapsed %= DECK_CYCLE_MS }
        const { progress, phase } = deckTimeline(elapsed)
        const target = open ? expand() : deckFrame(index, progress, cards[0].offsetWidth, phase, count)
        const blend = settling === 0 ? 1 : 1 - Math.exp(-delta / 80)
        current = target.map((pose, i) => ({ ...pose, position: mixPose(current[i].position, pose.position, blend), scale: current[i].scale + (pose.scale - current[i].scale) * blend }))
        settling = Math.max(0, settling - delta)
        paint(current, open ? 'inspect' : phase)
      }
      frame = requestAnimationFrame(tick)
    }
    const resetClock = () => { last = null }
    document.addEventListener('visibilitychange', resetClock)
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', resetClock) }
  }, [tiers, first, rotate])
  if (!plans.length) return null
  const label = locale === 'en'
    ? `${plans.length} monthly ChatGPT ${plans.length === 1 ? 'plan' : 'plans'}.` + (rotate ? ' Hover or focus to expand all.' : '')
    : `ChatGPT ${plans.length} 档月度套餐` + (rotate ? '，悬停或聚焦展开全部' : '')
  return <div className="store-deck" ref={deck} role="group" tabIndex={rotate ? 0 : undefined} aria-label={label}
    onPointerEnter={event => { if (event.pointerType === 'mouse') hovered.current = true }}
    onPointerLeave={() => { hovered.current = false }}>
    {plans.map((plan, i) => <div className="store-tier" data-tier={i} key={plan.id}>
      <div className="store-tier-face">
      <span className="store-tier-copy"><span className="store-tier-brand">ChatGPT</span><strong className="store-tier-name">{plan.name}</strong></span>
      <span className="store-tier-price">{plan.price === null ? <small>{t('价格待加载')}</small> : <>¥{formatCatalogPrice(plan.price)}<small>{t(subscriptionSaleStatus(checkoutEnabled, plan.enabled) || '/ 月')}</small></>}</span>
      </div>
    </div>)}
  </div>
}
