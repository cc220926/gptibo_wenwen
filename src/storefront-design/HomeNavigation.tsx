import { Headset, Menu, Moon, ReceiptText, Search, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStorefrontI18n } from '@/lib/storefront-i18n'
import './home-navigation.css'

type Props = {
  goHome?: (section: string) => void
  helpHref?: string; blogHref?: string; orders: number; dark: boolean; hasPlans: boolean; hasCodex: boolean; hasMore: boolean
  onSupport(): void; onHelp(): void; onSearch(): void; onOrders(): void; onTheme(): void; onLanguage(): void
}

function scrollToSection(id: string) {
  const section = document.getElementById('storefront-design')?.shadowRoot?.getElementById(id)
  section?.focus({ preventScroll: true })
  section?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

export function HomeNavigation(props: Props) {
  const { locale, t } = useStorefrontI18n()
  const jump = props.goHome ?? scrollToSection
  const theme = <button aria-label={t(props.dark ? '切换亮色模式' : '切换暗色模式')} onClick={props.onTheme}>
    {props.dark ? <Sun size={19}/> : <Moon size={19}/>}<span className="mobile-only">{t('切换主题')}</span>
  </button>
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  const openMenuSupport = () => {
    // The menu item disappears when the dialog opens. Give it a visible return target.
    toggle.current?.focus({ preventScroll: true })
    props.onSupport()
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      const target = event.target as Node
      if (!nav.current?.contains(target) && !toggle.current?.contains(target)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); toggle.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    nav.current?.querySelector<HTMLElement>('button, a')?.focus()
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return <>
    <nav id="shop-nav" aria-label={t('主导航')} data-open={open} ref={nav} onClick={() => setOpen(false)}>
      <button aria-current={!props.goHome ? 'page' : undefined} onClick={() => jump('home')}>{t('全部商品')}</button>
      {props.hasPlans && <button className="desktop-only category-nav" onClick={() => jump('chatgpt')}>{t('ChatGPT 订阅')}</button>}
      {props.hasCodex && <button className="category-nav" onClick={() => jump('codex')}>Codex</button>}
      {props.hasMore && <button className="category-nav" onClick={() => jump('more-products')}>{t('更多服务')}</button>}
      <button className="desktop-only nav-orders" onClick={props.onOrders}>{t('我的订单')}{props.orders > 0 && <span>{props.orders}</span>}</button>
      {props.helpHref ? <a href={props.helpHref}>{t('帮助中心')}</a> : <button onClick={props.onHelp}>{t('帮助中心')}</button>}
      {props.blogHref && <a href={props.blogHref}>{t('教程笔记')}</a>}
      {props.hasPlans && <button className="mobile-only" onClick={() => jump('home-plans')}>{t('套餐价格')}</button>}
      {!props.goHome && <button className="harbor-support" aria-haspopup="dialog" onClick={openMenuSupport}><Headset size={19}/>{t('联系客服')}</button>}
      <button className="header-search" aria-label={t('搜索商品')} aria-haspopup="dialog" onClick={props.onSearch}><Search size={20} /><span className="mobile-only">{t('搜索商品')}</span></button>
      {theme}
      <button className="language-button" lang={locale === 'en' ? 'zh-CN' : 'en'} aria-label={locale === 'en' ? '切换为简体中文' : 'Switch to English'} onClick={props.onLanguage}>{locale === 'en' ? '中文' : 'EN'}</button>
    </nav>
    <div className="shop-actions">
      <button className="shop-orders mobile-only" onClick={props.onOrders}><ReceiptText size={16} />{t('我的订单')}{props.orders > 0 && <span>{props.orders}</span>}</button>
      <button className="shop-support" aria-label={t('联系客服')} aria-haspopup="dialog" onClick={props.onSupport}><Headset size={20}/><span className="desktop-only">{t('联系客服')}</span></button>
      <button className="shop-menu" ref={toggle} aria-controls="shop-nav" aria-expanded={open} aria-label={t(open ? '关闭导航' : '打开导航')} onClick={() => setOpen(!open)}>
        {open ? <X size={22}/> : <Menu size={22}/>}
      </button>
    </div>
  </>
}
