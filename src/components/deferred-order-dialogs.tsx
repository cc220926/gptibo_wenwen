import { lazy, Suspense, useState } from 'react'
import { preconnect } from 'react-dom'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'
import type { StorefrontOrderDialogsProps } from './storefront-order-dialogs'
import { useStorefrontI18n } from '@/lib/storefront-i18n'

function LoadingDialog({ purchase, recovery, failed = false }: StorefrontOrderDialogsProps & { failed?: boolean }) {
  const { t } = useStorefrontI18n()
  const close = () => {
    purchase.onOpenChange(false)
    purchase.onCloseComplete?.()
    recovery.onClose()
  }
  return <Dialog open={purchase.open || recovery.open} onOpenChange={open => { if (!open) close() }}>
    <DialogContent><DialogHeader>
      <DialogTitle>{t(failed ? '订单窗口暂时无法加载' : '正在打开订单窗口')}</DialogTitle>
      <DialogDescription>{t(failed ? '请重新加载页面后继续，已有订单可通过下单邮箱找回。' : '正在加载，请稍候。')}</DialogDescription>
    </DialogHeader>{failed && <a href="">{t('重新加载页面')}</a>}</DialogContent>
  </Dialog>
}

const OrderDialogs = lazy(() => import('./storefront-order-dialogs')
  .catch(() => ({ default: (props: StorefrontOrderDialogsProps) => <LoadingDialog {...props} failed /> })))

export function DeferredOrderDialogs(props: StorefrontOrderDialogsProps) {
  const open = props.purchase.open || props.recovery.open
  const [requested, setRequested] = useState(open)
  // Warm the connection while the lazy checkout code and verification configuration load.
  if (props.purchase.open && props.purchase.emailMode && !props.purchase.notice) preconnect('https://challenges.cloudflare.com')
  // Keep the loaded dialogs mounted for their existing closing transitions and steps.
  if (open && !requested) setRequested(true)
  if (!requested) return null
  return <Suspense fallback={<LoadingDialog {...props} />}><OrderDialogs {...props} /></Suspense>
}
