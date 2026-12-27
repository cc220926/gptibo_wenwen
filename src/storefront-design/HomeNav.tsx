import { useState } from 'react'
import { BookOpen, CircleHelp, Ellipsis, Languages, Moon, Search, Sun } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { StoreBranding } from '../../shared/store-branding'

type Props = {
  name: string
  branding?: Partial<StoreBranding> | null
  orders: number
  helpHref?: string
  blogHref?: string
  dark: boolean
  supportOpen: boolean
  catalogOpen: boolean
  onOrders: () => void
  onHelp: () => void
  onSupport: () => void
  onSearch: () => void
  onLanguage: () => void
  onTheme: () => void
}

export function HomeNav(props: Props) {
  const [open, setOpen] = useState(false)
  const fromMenu = (action: () => void) => () => { setOpen(false); action() }
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(new Date()))
  const online = hour >= 9 && hour < 23
  const help = props.helpHref
    ? <a href={props.helpHref}><CircleHelp />帮助中心</a>
    : <button onClick={fromMenu(props.onHelp)}><CircleHelp />帮助中心</button>
  return <nav className="studio-nav" aria-label="主导航">
    <button onClick={props.onOrders}>我的订单{props.orders > 0 && <span className="nav-count">{props.orders}</span>}</button>
    <div className="studio-inline-links">
      {help}
      {props.blogHref && <a href={props.blogHref}>教程笔记</a>}
    </div>
    <button className="support-button" onClick={props.onSupport} aria-haspopup="dialog" aria-expanded={props.supportOpen}
      aria-label={online ? '联系客服，当前在线' : '联系客服，工作时间 9:00–23:00'}>
      <i data-online={online} />{online && <span>在线</span>}客服
    </button>
    <button className="header-search" aria-label="搜索商品" aria-expanded={props.catalogOpen} aria-haspopup="dialog" onClick={props.onSearch}><Search size={17} /></button>
    <button className="studio-more" aria-label="更多" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}><Ellipsis size={21} /></button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="studio-tools" data-storefront-polished="true">
        <DialogHeader>
          <DialogTitle>{props.branding?.headline || props.name}</DialogTitle>
          <DialogDescription>{props.branding?.description || '选购商品、查看帮助和调整显示偏好。'}</DialogDescription>
        </DialogHeader>
        <div className="studio-more-links">
          <button onClick={fromMenu(props.onSearch)}><Search />搜索商品</button>
          {help}
          {props.blogHref && <a href={props.blogHref}><BookOpen />教程笔记</a>}
          <button className="theme-button" onClick={fromMenu(props.onTheme)}>
            {props.dark ? <Sun /> : <Moon />}{props.dark ? '切换亮色模式' : '切换暗色模式'}
          </button>
          <button className="language-button" onClick={fromMenu(props.onLanguage)} lang="en"><Languages />Switch to English</button>
        </div>
      </DialogContent>
    </Dialog>
  </nav>
}
