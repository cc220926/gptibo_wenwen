import { ArrowUpRight, MessageSquare } from 'lucide-react'
import { GPT_ACCOUNT_PRICE_CENTS, SMS_PURCHASE_URL } from '../../shared/storefront-sales'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import { Button } from './ui/button'
import { buttonVariants } from './ui/button-variants'
import { GptAccountScene } from './gpt-account-scene'

// Preserve old bookmarks without mounting a checkout or exposing hidden offers.
export function AssistedProductPage({ mode, listed, ready, onNavigate, onContact }: {
  mode: 'contact' | 'external'; listed: boolean; ready: boolean
  onNavigate: (page: string) => void; onContact: () => void
}) {
  const { t } = useStorefrontI18n()
  const account = mode === 'contact'
  if (!ready || !listed) return <section className="empty-orders page-width">
    <h1>{t(ready ? '该商品已下架' : '正在读取商品')}</h1>
    {ready && <p>{t('商店暂不销售此商品，已有订单可在「我的订单」中继续处理。')}</p>}
    <Button onClick={() => onNavigate('store')}>{t('返回商店')}</Button>
  </section>

  return <section className={'page-width service-product-detail service-product-generic' + (account ? ' gpt-account-product' : '')}>
    <Button variant="ghost" onClick={() => onNavigate('store')}>‹ {t('全部商品')}</Button>
    <div className="service-product-layout">
      <div className="service-product-intro">
        {account ? <GptAccountScene large /> : <MessageSquare size={48} strokeWidth={1.2} />}
        <h1>{t(account ? 'ChatGPT Plus 成品号' : 'Codex 接码')}</h1>
        <p>{t(account ? '这是独立的新账号，原账号的聊天记录不会转入。' : '美国短信接码 · 由外站提供')}</p>
      </div>
      <div className="service-product-options">
        <h2>{account ? '¥' + GPT_ACCOUNT_PRICE_CENTS / 100 : t('本站缺货')}</h2>
        <div className="service-product-note"><p>{t(account ? '含 1 个月 Plus · 联系客服人工发货' : '请在外站确认价格和库存。交付和售后由外站负责。')}</p></div>
        {account
          ? <Button className="primary-action" data-action="account-support" aria-haspopup="dialog" onClick={onContact}>{t('联系客服')}</Button>
          : <a className={buttonVariants({ className: 'primary-action' })} data-sms-shortcut href={SMS_PURCHASE_URL} target="_blank" rel="noopener noreferrer">{t('前往外站购买')}<ArrowUpRight /></a>}
        <Button variant="ghost" onClick={() => onNavigate('orders')}>{t('查询已有订单')}</Button>
      </div>
    </div>
  </section>
}
