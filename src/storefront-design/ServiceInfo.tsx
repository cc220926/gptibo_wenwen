import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { GPT_ACCOUNT_PRICE_CENTS, SMS_PURCHASE_URL } from '../../shared/storefront-sales'
import { storefrontHref } from '@/lib/storefront-routing'
import { services, type InfoId } from './service-info-content'

type InfoProps = {
  id: InfoId
  onContact: () => void
  onOrders: () => void
}

export function ServiceInfo({ id, onContact, onOrders }: InfoProps) {
  const { t } = useStorefrontI18n()
  const service = services[id]
  const sms = id === 'codex-sms'
  const account = id === 'gpt-plus'
  const title = service.name + ' ' + t(service.accent)
  return <section className="shop-product service-info">
    <nav className="detail-crumb" aria-label="当前位置">
      <a href={storefrontHref('store')}>{t('首页')}</a><ChevronRight size={13}/><span aria-current="page">{title}</span>
    </nav>
    <div className="detail-hero">
      <div className="detail-copy">
        <h1>{service.name} <em>{t(service.accent)}</em></h1>
        <p className="detail-lead">{t(service.intro)}</p>
        <p className="detail-note">{t(service.note)}</p>
        <div className="detail-links">
          <button onClick={() => document.getElementById('service-steps')?.scrollIntoView()}>{t('了解办理流程 ↓')}</button>
          {account && <a href="/help/recharge-or-account">{t('与代充的区别 ↗')}</a>}
          <button onClick={onOrders}>{t('查询已有订单 →')}</button>
        </div>
      </div>
      <div className="detail-offer">
        <div className="info-quote">
          <div><h2>{t(service.plan)}</h2><span>{t(service.unit)}</span></div>
          {account ? <strong>¥{GPT_ACCOUNT_PRICE_CENTS / 100}</strong>
            : id === 'gemini-pro' ? <div className="info-cycles"><b>¥170 <small>/ 月</small></b><b>¥1,700 <small>/ 年</small></b></div>
              : <b>{t(sms ? '本站缺货' : '价格请咨询客服')}</b>}
        </div>
        {sms
          ? <a className="detail-primary" href={SMS_PURCHASE_URL} target="_blank" rel="noopener noreferrer" data-sms-shortcut>{t(service.action)}<ArrowUpRight size={17}/></a>
          : <button className="detail-primary" data-action={account ? 'account-support' : undefined} aria-haspopup="dialog" onClick={onContact}>{t(service.action)}<ArrowRight size={17}/></button>}
        <p className="info-caption">{t(service.caption)}</p>
        <a className="info-more" href={storefrontHref('store') + '#more-products'}>{t('查看其他商品 →')}</a>
      </div>
    </div>
    <section id="service-steps" className="detail-process">
      <h2>{t(sms ? '外站购买流程' : '办理流程')}</h2>
      <ol>{service.steps.map(([step, note]) => <li key={t(step)}><h3>{t(step)}</h3><p>{t(note)}</p></li>)}</ol>
    </section>
  </section>
}
