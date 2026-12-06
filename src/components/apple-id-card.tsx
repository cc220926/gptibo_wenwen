import { ArrowUpRight } from 'lucide-react'
import { appleIdPurchaseUrl } from '@/lib/apple-id'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import '@/styles/apple-id-card.css'

export function AppleIdCard() {
  const { locale } = useStorefrontI18n()
  const english = locale === 'en'
  return <a className="apple-id-card" href={appleIdPurchaseUrl}>
    <span className="apple-id-logo" aria-hidden="true" />
    <div className="apple-id-copy">
      <h3>{english ? 'Apple ID' : '苹果 ID'}</h3>
      <p>{english ? 'For downloading App Store apps' : '用于下载 App Store 应用'}</p>
      <span className="apple-id-action">{english ? 'Go to product' : '前往购买'}<ArrowUpRight size={16} aria-hidden="true" /></span>
    </div>
  </a>
}
