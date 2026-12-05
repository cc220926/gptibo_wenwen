import { lazy, Suspense } from 'react'
import type { CatalogPlan } from '@/lib/api'
import { storefrontHref } from '@/lib/storefront-routing'
import { useStorefrontI18n } from '@/lib/storefront-i18n'

function GuideFallback() {
  const { t } = useStorefrontI18n()
  return <section className="page-width" id="how-it-works"><a href={storefrontHref('help')}>{t('查看购买指南')}</a></section>
}

const RechargeGuide = lazy(() => import('./recharge-guide')
  .then(module => ({ default: module.RechargeGuide }))
  .catch(() => ({ default: GuideFallback })))

export function DeferredRechargeGuide({ offers }: { offers: CatalogPlan[] }) {
  return <Suspense fallback={<GuideFallback />}><RechargeGuide offers={offers} /></Suspense>
}
