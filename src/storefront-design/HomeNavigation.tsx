import { Headset, Menu, Moon, ReceiptText, Search, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './home-navigation.css'

type Props = {
  goHome?: (section: string) => void
  helpHref?: string; blogHref?: string; orders: number; dark: boolean; hasPlans: boolean; hasCodex: boolean; hasMore: boolean
  onSupport(): void; onHelp(): void; onSearch(): void; onOrders(): void; onTheme(): void; onEnglish(): void
}

function scrollToSection(id: string) {
  const section = document.getElementById('storefront-design')?.shadowRoot?.getElementById(id)
  section?.focus({ preventScroll: true })
  section?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

export function HomeNavigation(props: Props) {
  const jump = props.goHome ?? scrollToSection
  const theme = <button aria-label={props.dark ? '切换亮色模式' : '切换暗色模式'} onClick={props.onTheme}>
    {props.dark ? <Sun size={19}/> : <Moon size={19}/>}<span className="mobile-only">切换主题</span>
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
    <nav id="shop-nav" aria-label="主导航" data-open={open} ref={nav} onClick={() => setOpen(false)}>
      <button aria-current={!props.goHome ? 'page' : undefined} onClick={() => jump('home')}>全部商品</button>
      {props.hasPlans && <button className="desktop-only category-nav" onClick={() => jump('chatgpt')}>ChatGPT 订阅</button>}
      {props.hasCodex && <button className="category-nav" onClick={() => jump('codex')}>Codex</button>}
      {props.hasMore && <button className="category-nav" onClick={() => jump('more-products')}>更多服务</button>}
      <button className="desktop-only nav-orders" onClick={props.onOrders}>我的订单{props.orders > 0 && <span>{props.orders}</span>}</button>
      {props.helpHref ? <a href={props.helpHref}>帮助中心</a> : <button onClick={props.onHelp}>帮助中心</button>}
      {props.blogHref && <a href={props.blogHref}>教程笔记</a>}
      {props.hasPlans && <button className="mobile-only" onClick={() => jump('home-plans')}>套餐价格</button>}
      {!props.goHome && <button className="harbor-support" aria-haspopup="dialog" onClick={openMenuSupport}><Headset size={19}/>联系客服</button>}
      <button className="header-search" aria-label="搜索商品" aria-haspopup="dialog" onClick={props.onSearch}><Search size={20} /><span className="mobile-only">搜索商品</span></button>
      {theme}
      <button className="language-button" lang="en" aria-label="Switch to English" onClick={props.onEnglish}>EN</button>
    </nav>
    <div className="shop-actions">
      <button className="shop-orders mobile-only" onClick={props.onOrders}><ReceiptText size={16} />我的订单{props.orders > 0 && <span>{props.orders}</span>}</button>
      <button className="shop-support" aria-label="联系客服" aria-haspopup="dialog" onClick={props.onSupport}><Headset size={20}/><span className="desktop-only">联系客服</span></button>
      <button className="shop-menu" ref={toggle} aria-controls="shop-nav" aria-expanded={open} aria-label={open ? '关闭导航' : '打开导航'} onClick={() => setOpen(!open)}>
        {open ? <X size={22}/> : <Menu size={22}/>}
      </button>
    </div>
  </>
}
