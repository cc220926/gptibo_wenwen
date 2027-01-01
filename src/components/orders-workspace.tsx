import { ArrowRight, ChevronRight, Clock3, Mail, Monitor, Search, X } from 'lucide-react'
import { productForPlan } from '@/lib/products'
import { priceAdjustmentText } from '../../shared/platform-order-status'
import { confirmedPriceAdjustment, orderLabel, ORDER_PLANS } from '@/lib/demo-orders'
import type { ServerOrder } from '@/lib/use-store'
import { ProductMark } from './brand'
import { Button } from './ui/button'
import { Input } from './ui/input'

const filters = [
  ['all', '全部订单'],
  ['active', '进行中'],
  ['success', '已完成'],
  ['refund', '退款 / 售后'],
] as const

type Props = {
  orders: ServerOrder[]
  filtered: ServerOrder[]
  ready: boolean
  testingEnabled: boolean
  recoveryEmail: string | null
  query: string
  filter: string
  onQuery: (value: string) => void
  onFilter: (value: string) => void
  onInvoice?: () => void
  onSupport?: () => void
  onRecover: () => void
  onBrowse: () => void
  onOpen: (id: string) => void
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

function OrderRow({ order, testingEnabled, onOpen }: {
  order: ServerOrder
  testingEnabled: boolean
  onOpen: Props['onOpen']
}) {
  const product = productForPlan(order.plan)
  const plan = ORDER_PLANS.find(p => p.id === order.plan)
  const amount = order.paymentSummary ? order.paymentSummary.amountCents / 100 : order.price
  const status = order.mode === 'live' || testingEnabled ? orderLabel(order) : '已归档'
  const adjustment = priceAdjustmentText(confirmedPriceAdjustment(order))
  const date = new Date(order.createdAt)
  return <li>
    <button data-plan={order.plan} className="order-row" onClick={() => onOpen(order.id)}>
      <ProductMark small productId={product.id} />
      <span className="order-row-main">
        <strong>{order.serviceDelivery?.productName ?? product.name} {order.planName ?? plan?.name ?? '商品'}{plan?.renewalOnly && ' · 续费'}</strong>
        <span className="order-row-meta"><span>{order.id}</span>{Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>}{adjustment && <span>{adjustment}</span>}</span>
      </span>
      <span className={`status-pill status-${order.status}`}><span aria-hidden="true" />{status}</span>
      <strong className="order-row-price">¥{amount.toFixed(2)}</strong>
      <ChevronRight size={17} aria-hidden="true" />
    </button>
  </li>
}

export function OrdersWorkspace({
  orders, filtered, ready, testingEnabled, recoveryEmail, query, filter,
  onQuery, onFilter, onRecover, onBrowse, onOpen, onInvoice, onSupport,
}: Props) {
  const hasOrders = orders.length > 0
  return <section className="orders-page page-width" aria-labelledby="orders-title">
    <div className="orders-heading">
      <div>
        <h1 id="orders-title">我的订单</h1>
        <p>查看交付进度、领取商品，或处理售后。</p>
      </div>
      <div className="orders-heading-actions">
        <Button onClick={onRecover}><Mail size={16} />邮箱找回订单</Button>
        <Button variant="ghost" onClick={onBrowse}>浏览商品 <ArrowRight size={15} /></Button>
      </div>
    </div>
    {onInvoice && <div className="coast-order-tools">
      <button onClick={onInvoice}>加客服微信开票 <ChevronRight size={14}/></button>
      <button onClick={onSupport}>联系人工客服 <ChevronRight size={14}/></button>
    </div>}
    <div className="orders-toolbar">
      <div className="order-filters" role="group" aria-label="筛选订单">
        {filters.map(([value, label]) => <button key={value} aria-pressed={filter === value} className={filter === value ? 'active' : ''} onClick={() => onFilter(value)}>{label}</button>)}
      </div>
      <div className="order-search" role="search">
        <Search size={16} aria-hidden="true" />
        <Input type="search" aria-label="搜索订单号" placeholder="搜索订单号" value={query} onChange={e => onQuery(e.target.value)} />
        {query && <button onClick={() => onQuery('')} aria-label="清除搜索"><X size={16} /></button>}
      </div>
    </div>
    <p className="local-notice"><Monitor size={15} aria-hidden="true" />{recoveryEmail
      ? <span>已验证 {recoveryEmail} · 同时展示此浏览器与邮箱的最近 100 笔订单。</span>
      : <span>展示此浏览器最近 100 笔订单。换设备后，可通过下单邮箱验证找回。</span>}</p>
    {!ready ? <div className="empty-orders orders-panel" role="status">
      <h2>正在连接订单服务</h2><p>读取服务器记录后显示订单。</p>
    </div> : filtered.length ? <ul className="order-list orders-panel" aria-label="订单记录">
      {filtered.map(order => <OrderRow key={order.id} order={order} testingEnabled={testingEnabled} onOpen={onOpen} />)}
    </ul> : <div className="empty-orders orders-panel" data-empty={!hasOrders || undefined}>
      <div className="empty-icon"><Search size={26} strokeWidth={1.5} aria-hidden="true" /></div>
      <h2>{hasOrders ? '没有找到匹配的订单' : '还没有购买记录'}</h2>
      <p>{hasOrders ? '试试其他订单号，或切换订单状态。' : '下单后，可在这里查看进度与服务结果。'}</p>
      <Button variant="outline" onClick={() => {
        if (hasOrders) { onQuery(''); onFilter('all') } else onBrowse()
      }}>{hasOrders ? '查看全部订单' : '去看看商品'}<ArrowRight size={15} /></Button>
    </div>}
    <p className="order-help"><Clock3 size={15} aria-hidden="true" /><span>新订单可通过下单邮箱找回。未留邮箱的旧订单仍需保留原浏览器记录。</span></p>
  </section>
}
