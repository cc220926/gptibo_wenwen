import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { preloadVerification } from '@/lib/checkout-preload'
import type { WarmConversionKind } from '@/lib/conversion-tracking'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'
import type { StorefrontOrderDialogsProps } from './storefront-order-dialogs'
import { useStorefrontI18n } from '@/lib/storefront-i18n'

function LoadingDialog({ purchase, recovery, failed = false }: StorefrontOrderDialogsProps & { failed?: boolean }) {
  const { t } = useStorefrontI18n()
  const open = purchase.open || recovery.open
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!open || failed) return
    const timer = window.setTimeout(() => setSlow(true), 15000)
    return () => clearTimeout(timer)
  }, [open, failed])
  const close = () => {
    purchase.onOpenChange(false)
    purchase.onCloseComplete?.()
    recovery.onClose()
  }
  return <Dialog open={open} onOpenChange={open => { if (!open) close() }}>
    <DialogContent><DialogHeader>
      <DialogTitle>{t(failed ? '订单窗口暂时无法加载' : '正在打开订单窗口')}</DialogTitle>
      <DialogDescription>{t(failed ? '请重新加载页面后继续，已有订单可通过下单邮箱找回。'
        : slow ? '加载时间较长，可以继续等待或重新加载页面。' : '正在加载，请稍候。')}</DialogDescription>
    </DialogHeader>
    {(failed || slow) && <Button type="button" onClick={() => window.location.reload()}>{t('重新加载页面')}</Button>}
    </DialogContent>
  </Dialog>
}

// Share the full import result, including stylesheet failures. Repeating a
// failed dynamic import can skip its CSS dependencies in the production build.
const importDialogs = () => import('./storefront-order-dialogs')
  .catch(() => ({ default: (props: StorefrontOrderDialogsProps) => <LoadingDialog {...props} failed /> }))
let dialogs: ReturnType<typeof importDialogs> | undefined
const loadDialogs = () => dialogs ??= importDialogs()
const OrderDialogs = lazy(loadDialogs)

export function DeferredOrderDialogs({ preload, onWarm, ...props }: StorefrontOrderDialogsProps & { preload: boolean; onWarm?: (kind: WarmConversionKind, ms?: number) => void }) {
  const open = props.purchase.open || props.recovery.open
  const [requested, setRequested] = useState(open)
  const [Loaded, setLoaded] = useState<typeof import('./storefront-order-dialogs').default>()
  const warmReporter = useRef(onWarm)
  useEffect(() => { warmReporter.current = onWarm }, [onWarm])
  useEffect(() => {
    if (!preload || requested || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    const controller = new AbortController()
    // Give product rendering priority and skip short visits. Loading the module
    // early avoids suspending on the first click without mounting any dialogs.
    let timer: number | undefined
    const warm = () => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', schedule)
      const report = warmReporter.current, start = performance.now()
      report?.('warm_start')
      // An interrupted preload still leaves the live checkout free to load or retry.
      void preloadVerification(controller.signal).then(() => {
        if (!controller.signal.aborted) report?.('warm_ok', Math.round(performance.now() - start))
      }, () => {
        if (!controller.signal.aborted) report?.('warm_error', Math.round(performance.now() - start))
      })
      void loadDialogs().then(module => {
        if (!controller.signal.aborted) setLoaded(() => module.default)
      })
    }
    const schedule = () => {
      clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(warm, 250)
    }
    document.addEventListener('visibilitychange', schedule, { signal: controller.signal })
    schedule()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [preload, requested])
  // Keep the loaded dialogs mounted for their existing closing transitions and steps.
  if (open && !requested) setRequested(true)
  if (!requested) return null
  if (Loaded) return <Loaded {...props} />
  return <Suspense fallback={<LoadingDialog {...props} />}><OrderDialogs {...props} /></Suspense>
}
