import { ChevronDown, Headset, Menu, Moon, Search, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { announcementApplies, type Announcement } from '../../shared/announcements'
import './home-navigation.css'

export function HomeNotice({ notice }: { notice?: Announcement | null }) {
  if (!notice || !announcementApplies(notice, 'store')) return null
  return <details className="home-notice">
    <summary><span>{notice.title || '站点公告'}</span><ChevronDown size={16} /></summary>
    <p>{notice.content}</p>
  </details>
}

type Props = {
  goHome?: (section: string) => void
  helpHref?: string; blogHref?: string; orders: number; dark: boolean; hasPlans: boolean
  onSupport(): void; onHelp(): void; onSearch(): void; onOrders(): void; onTheme(): void; onEnglish(): void
}

function scrollToSection(id: string) {
  const section = document.getElementById('storefront-design')?.shadowRoot?.getElementById(id)
  section?.focus({ preventScroll: true })
  section?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

export function HomeNavigation(props: Props) {
  const jump = props.goHome ?? scrollToSection
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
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
    <nav id="shop-nav" aria-label="主导航" data-open={open} ref={nav} onClick={() => setOpen(false)}>
      {props.hasPlans && <button onClick={() => jump('flow')}>充值流程</button>}
      {props.hasPlans && <button onClick={() => jump('home-plans')}>套餐价格</button>}
      <button onClick={() => jump('more-products')}>全部商品</button>
      {props.helpHref ? <a href={props.helpHref}>帮助中心</a> : <button onClick={props.onHelp}>帮助中心</button>}
      {props.blogHref && <a href={props.blogHref}>教程笔记</a>}
      <button onClick={props.onSupport}>联系客服</button>
      <button className="header-search" aria-haspopup="dialog" onClick={props.onSearch}><Search size={16} />搜索商品</button>
      <button className="language-button" lang="en" aria-label="Switch to English" onClick={props.onEnglish}>EN</button>
    </nav>
    <div className="shop-actions">
      <button className="shop-orders" onClick={props.onOrders}><Search size={15} />订单查询{props.orders > 0 && <span>{props.orders}</span>}</button>
      <button className="shop-support support-button" aria-label="联系支持" aria-haspopup="dialog" onClick={props.onSupport}><Headset size={23} strokeWidth={2.2} /></button>
      <button aria-label={props.dark ? '切换亮色模式' : '切换暗色模式'} onClick={props.onTheme}>{props.dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
      <button className="shop-menu" ref={toggle} aria-controls="shop-nav" aria-expanded={open} aria-label={open ? '关闭导航' : '打开导航'} onClick={() => setOpen(!open)}>
        {open ? <X size={22}/> : <Menu size={22}/>}
      </button>
    </div>
  </>
}
