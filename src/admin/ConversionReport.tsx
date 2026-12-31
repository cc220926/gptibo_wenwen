import { Fragment, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Feedback } from '@/components/workspace-loading'
import { useResource } from '@/lib/use-resource'
import { socialPlatforms } from '../../shared/social-attribution.ts'
import type { ConversionSource } from '../../shared/conversion.ts'
import type { ConversionBreakdown, ConversionProduct, ConversionReport as Report, ConversionSummary, SocialPost, VerificationStats } from '../../shared/conversion-report.ts'
import './conversion-report.css'

const periods: [string, string][] = [['today', '今天'], ['yesterday', '昨天'], ['7', '近 7 天'], ['30', '近 30 天'], ['custom', '自定义']]
const devices = { mobile: '手机', tablet: '平板', desktop: '电脑' }
const sources: Record<ConversionSource, string> = {
  bing: 'Bing', google: 'Google', baidu: '百度', blog: '教程博客', github: 'GitHub',
  chatgpt: 'ChatGPT', other_ai: '其他 AI', social: '社交平台', other: '其他来源', unknown: '直接或未知',
}
const audiences = { new: '新访客', returning: '回访访客', unknown: '未知' }
const all = { all: '全部' }
const counts = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const currency = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' })
const localDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const localTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const formatRate = (part: number, total: number) => total > 0 ? (part / total * 100).toFixed(1) + '%' : '—'
const countsSeconds = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const seconds = (ms: number | null) => ms === null ? '—' : countsSeconds.format(ms / 1000) + ' 秒'
const stageLabels = [
  ['visits', '访问'], ['product', '浏览商品'], ['buy', '点购买'], ['open', '打开下单'],
  ['form', '表单就绪'], ['verified', '验证通过'], ['submit', '提交下单'], ['created', '创建订单'], ['paid', '付款'],
] as const

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (next: string) => void }) {
  return <label className="conversion-field">
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>
}

function Metrics({ items }: { items: [string, ReactNode][] }) {
  return <dl className="conversion-metrics">{items.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>)}</dl>
}

function Table({ title, headings, children }: { title: string; headings: string[]; children: ReactNode }) {
  return <div className="admin-table-scroll conversion-table" role="region" aria-label={title} tabIndex={0}>
    <table className="admin-table">
      <caption className="sr-only">{title}</caption>
      <thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}

function Funnel({ funnel }: { funnel: ConversionSummary }) {
  const steps = stageLabels.map(([key, label], index) => {
    const count = funnel[key]
    const previous = stageLabels[index - 1]
    const prior = previous ? funnel[previous[0]] : null
    return { label, count, from: previous?.[1], prior, lost: prior === null ? 0 : Math.max(0, prior - count) }
  })
  const worst = steps.reduce((max, step) => step.lost > max.lost ? step : max, steps[0])
  return <div className="conversion-section">
    <h3>转化漏斗</h3>
    {worst.lost > 0 && <p className="conversion-loss"><strong>观测流失最多</strong> {worst.from} → {worst.label}，少记录 {counts.format(worst.lost)} 次访问（{formatRate(worst.lost, worst.prior ?? 0)}）</p>}
    <ol className="conversion-funnel">
      {steps.map(step => <li key={step.label}>
        <span>{step.label}</span>
        <div className="conversion-funnel-track" aria-hidden="true"><i style={{ width: `${Math.min(100, funnel.visits ? step.count / funnel.visits * 100 : 0)}%` }} /></div>
        <strong>{counts.format(step.count)}</strong>
        <span className="conversion-step-rate">{step.prior === null ? '起点' : `较上一步 ${step.count > step.prior ? '—' : formatRate(step.count, step.prior)}`}</span>
      </li>)}
    </ol>
    <p className="conversion-note">漏斗按访问去重。下单各步须属于同一次结账尝试，验证通过含无需验证的放行。上报缺失也会中断漏斗记录，需结合实际结账流程核对用户是否退出。</p>
  </div>
}

function SameTime({ data }: { data: Report }) {
  const covered = data.week.filter(day => day !== null)
  const week = covered.reduce((total, day) => ({
    visits: total.visits + day.visits, created: total.created + day.created, paid: total.paid + day.paid,
  }), { visits: 0, created: 0, paid: 0 })
  const size = covered.length
  const average = size ? { visits: week.visits / size, created: week.created / size, paid: week.paid / size } : null
  const comparisons = [
    { label: '今日同期', summary: data.coverageStart === null ? null : data.today },
    { label: '昨日同期', summary: data.yesterday },
    { label: '近 7 天同期日均', summary: average, detail: `${size} 天有覆盖` },
  ]
  return <div className="conversion-section">
    <h3>同一时段对比</h3>
    <p className="conversion-note">同一筛选条件，以各日 00:00 至 {localTime.format(data.asOf)}（北京时间）比较。近 7 天从昨天起算，日均只统计有数据覆盖的日期。</p>
    <div className="conversion-comparisons">{comparisons.map(({ label, summary, detail }) => <div key={label}>
      <h4>{label}</h4>
      {detail && <small>{detail}</small>}
      {summary ? <Metrics items={[
        ['访问', counts.format(summary.visits)], ['下单访问', counts.format(summary.created)],
        ['付款访问', counts.format(summary.paid)], ['支付转化率', formatRate(summary.paid, summary.visits)],
      ]} /> : <p className="conversion-note">无可比数据</p>}
    </div>)}</div>
  </div>
}

function Verification({ stats }: { stats: VerificationStats }) {
  const groups: { title: string; items: [string, number | string][] }[] = [
    { title: '加载与开始', items: [['预热请求', stats.warm], ['预热成功', stats.warmOK], ['预热失败', stats.warmError], ['预热成功率', formatRate(stats.warmOK, stats.warm)], ['开始验证的结账', stats.started], ['实际启动挑战', stats.challenges], ['验证轮次', stats.attempts]] },
    { title: '通过与失败', items: [['首次通过的结账', stats.firstPassed], ['首次通过率', formatRate(stats.firstPassed, stats.started)], ['最终通过的结账', stats.passed], ['最终通过率', formatRate(stats.passed, stats.started)], ['验证失败', stats.failed], ['验证过期', stats.expired], ['验证超时', stats.timeouts], ['验证重试', stats.retries]] },
    { title: '等待与后续', items: [['P50', seconds(stats.p50)], ['P95', seconds(stats.p95)], ['超 3 秒', stats.over3s], ['超 8 秒', stats.over8s], ['通过后未提交的结账', stats.passedNoSubmit], ['无需验证的结账', stats.skipped], ['下单时服务端拒绝验证', stats.serverRejected], ['下单时验证服务异常', stats.serverUnavailable ?? '—']] },
  ]
  return <div className="conversion-section">
    <h3>人机验证</h3>
    <p className="conversion-note">预热成功率按成功请求除以预热请求计算，首次和最终通过率以开始验证的结账数为分母。P50、P95 是成功验证轮次等待时间的第 50 和 95 百分位，超过 3 秒和 8 秒按有等待时间记录的轮次统计。</p>
    <div className="conversion-verification">{groups.map(({ title, items }) => <div key={title}>
      <h4>{title}</h4>
      <Metrics items={items.map(([label, value]) => [label, typeof value === 'number' ? counts.format(value) : value])} />
    </div>)}</div>
  </div>
}

function ProductResults({ products }: { products: ConversionProduct[] }) {
  const totals = products.filter(row => row.plan === null).sort((a, b) => b.views - a.views)
  const tiers = products.filter(row => row.plan !== null).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')
    || (a.planName ?? a.plan ?? '').localeCompare(b.planName ?? b.plan ?? '', 'zh-CN')
    || Number(a.cents === null) - Number(b.cents === null)
    || (a.cents ?? 0) - (b.cents ?? 0))
  const countHeadings = ['浏览访问', '点购买', '下单访问', '付款访问', '创建订单', '实付订单']
  function countsCells(row: ConversionProduct) {
    return <><td>{counts.format(row.views)}</td><td>{counts.format(row.buy)}</td>
      <td>{counts.format(row.created)}</td><td>{counts.format(row.paid)}</td><td>{counts.format(row.orders)}</td><td>{counts.format(row.paidOrders)}</td></>
  }
  return <div className="conversion-section">
    <h3>商品与套餐转化</h3>
    {!totals.length && !tiers.length && <p className="conversion-note">所选范围内暂无商品浏览或下单记录。</p>}
    {totals.length > 0 && <>
      <p className="conversion-note">商品支付转化率按既浏览又付款的访问除以浏览访问计算。</p>
      <Table title="商品转化排名" headings={['商品', '支付转化率', ...countHeadings]}>
        {totals.map(row => <tr key={row.product}><th scope="row">{row.name}</th>
          <td>{formatRate(row.paidWithView, row.views)}</td>{countsCells(row)}
        </tr>)}
      </Table>
    </>}
    {tiers.length > 0 && <>
      <h4>套餐调价对比</h4>
      <p className="conversion-note">同一套餐按展示价分行。支付转化率只计看过该价且付款的访问。观测时间取该价最早和最晚的浏览记录，同一价格可能间断出现。</p>
      <Table title="套餐调价对比" headings={['商品与套餐', '浏览时标价', '支付转化率', '观测时间（北京时间）', ...countHeadings]}>
        {tiers.map(row => <tr key={JSON.stringify([row.product, row.plan, row.cents])}>
          <th scope="row">{row.name} {row.planName ?? row.plan}</th>
          <td>{row.cents === null ? '展示价未知' : currency.format(row.cents / 100)}</td>
          <td>{row.cents === null ? '—' : formatRate(row.paidWithView, row.views)}</td>
          <td><PriceObservation first={row.firstSeen} last={row.lastSeen} /></td>
          {countsCells(row)}
        </tr>)}
      </Table>
    </>}
  </div>
}

function PriceObservation({ first, last }: { first: number | null; last: number | null }) {
  if (first === null) return last === null ? '未知' : `截至 ${localDate.format(last)}`
  if (last === null) return `始于 ${localDate.format(first)}`
  if (first === last) return localDate.format(first)
  return <>{localDate.format(first)}<small>至 {localDate.format(last)}</small></>
}

function SocialPosts({ posts }: { posts: SocialPost[] }) {
  const [expanded, setExpanded] = useState<string>()
  const groups = new Map<string, SocialPost[]>()
  for (const post of posts) {
    const name = post.platform ? socialPlatforms[post.platform] : '未细分平台'
    const rows = groups.get(name) ?? []
    rows.push(post)
    groups.set(name, rows)
  }
  function cells(row: Pick<SocialPost, 'visits' | 'orders' | 'paidOrders' | 'grossCents' | 'paid'>) {
    return <>
      <td>{counts.format(row.visits)}</td><td>{counts.format(row.orders)}</td>
      <td>{counts.format(row.paidOrders)}</td><td>{currency.format(row.grossCents / 100)}</td>
      <td>{formatRate(row.paid, row.visits)}</td>
    </>
  }
  return <div className="conversion-section conversion-social">
    <h3>社媒来源与帖子</h3>
    <p className="conversion-note">展开平台查看帖子、活动和媒介。每篇帖子使用不同的 utm_content，例如 post_001。未标记的访问无法追溯到单篇帖子。</p>
    {posts.length ? <Table title="社媒来源与帖子" headings={['平台 / 帖子', '访问', '下单笔数', '支付笔数', '成交金额', '支付转化率']}>
      {[...groups].map(([name, rows]) => {
        const open = expanded === name
        const total = { visits: 0, orders: 0, paidOrders: 0, grossCents: 0, paid: 0 }
        for (const row of rows) {
          total.visits += row.visits
          total.orders += row.orders
          total.paidOrders += row.paidOrders
          total.grossCents += row.grossCents
          total.paid += row.paid
        }
        return <Fragment key={name}>
          <tr><th scope="row">
            <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setExpanded(open ? undefined : name)}>
              <span aria-hidden="true">{open ? '▾' : '▸'}</span>{name}
            </Button>
          </th>{cells(total)}</tr>
          {open && rows.map(row => <tr key={JSON.stringify([row.content,row.campaign,row.medium])}>
            <th scope="row">{row.content ?? '未标记帖子'}<small>{row.campaign ?? '无活动'} · {row.medium ?? '无媒介'}</small></th>
            {cells(row)}
          </tr>)}
        </Fragment>
      })}
    </Table> : <p className="conversion-note">所选范围内暂无社媒访问。</p>}
    <p className="conversion-note">按每次访问的首次来源统计。成交金额为已确认支付的订单原额，未扣退款。支付转化率为付款访问数除以访问数。</p>
  </div>
}

function Breakdown({ title, labels, rows }: { title: string; labels: Record<string, string>; rows: ConversionBreakdown[] }) {
  return <>
    <h4>{title}</h4>
    {rows.length ? <Table title={title} headings={['分组', '访问', '浏览商品', '下单访问', '付款访问', '支付转化率']}>
      {rows.map(row => <tr key={row.key}>
        <th scope="row">{labels[row.key] ?? row.key}</th><td>{counts.format(row.visits)}</td><td>{counts.format(row.product)}</td>
        <td>{counts.format(row.created)}</td><td>{counts.format(row.paid)}</td><td>{formatRate(row.paid, row.visits)}</td>
      </tr>)}
    </Table> : <p className="conversion-note">暂无分组数据。</p>}
  </>
}

export function ConversionReport({ revision, partners }: { revision: number; partners: { id: string; name: string }[] }) {
  const [dateTime, setDateTime] = useState(Date.now)
  const now = dateTime + 8 * 3600000
  const today = new Date(now).toISOString().slice(0, 10)
  const earliest = new Date(now - 29 * 86400000).toISOString().slice(0, 10)
  const [period, setPeriod] = useState('today')
  const [activePeriod, setActivePeriod] = useState('today')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [appliedDates, setAppliedDates] = useState({ from: today, to: today })
  const [shop, setShop] = useState('platform')
  const [device, setDevice] = useState('all')
  const [source, setSource] = useState('all')
  const [audience, setAudience] = useState('all')
  const [retry, setRetry] = useState(0)
  const query = new URLSearchParams({ period: activePeriod, shop, device, source, audience })
  if (activePeriod === 'custom') {
    query.set('from', appliedDates.from)
    query.set('to', appliedDates.to)
  }
  const { data, error, loading } = useResource<Report>(`/api/admin/conversions?${query}`, revision + retry)
  const shopOptions: [string, string][] = [['platform', '平台直营'], ['partners', '全部代理'], ['all', '直营与全部代理']]
  for (const partner of partners) shopOptions.push([partner.id, partner.name])
  if (!shopOptions.some(([id]) => id === shop)) shopOptions.push([shop, '指定代理'])
  const datesPending = period === 'custom' && (activePeriod !== 'custom' || appliedDates.from !== from || appliedDates.to !== to)

  function changePeriod(next: string) {
    setPeriod(next)
    if (next === 'custom') setDateTime(Date.now())
    else setActivePeriod(next)
  }

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAppliedDates({ from, to })
    setActivePeriod('custom')
  }

  return <section className="admin-panel conversion-report" aria-labelledby="conversion-report-title">
    <div className="admin-panel-title"><div>
      <h2 id="conversion-report-title">转化分析</h2>
      <p className="conversion-note">查看从商品浏览到付款的转化和各步进展。</p>
    </div></div>
    <div className="conversion-filters">
      <Filter label="统计日期" value={period} options={periods} onChange={changePeriod} />
      <Filter label="商店" value={shop} options={shopOptions} onChange={setShop} />
      <Filter label="设备" value={device} options={Object.entries({ ...all, ...devices })} onChange={setDevice} />
      <Filter label="来源" value={source} options={Object.entries({ ...all, ...sources })} onChange={setSource} />
      <Filter label="访客类型" value={audience} options={Object.entries({ ...all, ...audiences })} onChange={setAudience} />
    </div>
    {period === 'custom' && <form className="conversion-dates" onSubmit={applyDates}>
      <label className="conversion-field"><span>开始日期</span><input type="date" value={from} min={earliest} max={to || today} required onChange={event => setFrom(event.target.value)} /></label>
      <label className="conversion-field"><span>结束日期</span><input type="date" value={to} min={from || earliest} max={today} required onChange={event => setTo(event.target.value)} /></label>
      <Button type="submit" variant="outline">应用日期</Button>
      {datesPending && <p className="conversion-note">应用日期后更新报表。</p>}
    </form>}
    <Feedback error={error} loading={loading} data={data} shape="compact" />
    {error && <div className="conversion-section"><Button variant="outline" onClick={() => setRetry(value => value + 1)}>重新加载</Button></div>}
    {data && <>
      <div className="conversion-section conversion-summary">
        <p className="conversion-note">{data.from} 至 {data.to} · 报表生成于 {localDate.format(data.asOf)}（北京时间）</p>
        <p className="conversion-note">各商店分别按访问去重，归入首次进入日期。下单和付款统计到所选日期结束，若含今天则统计到报表生成时间。概览的各环节独立统计，订单按笔数统计。</p>
        {data.coverageStart === null ? <p className="conversion-note">尚无可用的转化记录。</p>
          : new Date(data.from + 'T00:00:00+08:00').getTime() < data.coverageStart && <p className="conversion-note">转化记录始于 {localDate.format(data.coverageStart)}。更早的访问没有数据覆盖。</p>}
        {data.coverageStart !== null && data.current.visits === 0 && <p className="conversion-note">所选范围内暂无可统计的访问。</p>}
        <Metrics items={[
          ['访问', counts.format(data.current.visits)], ['创建订单', counts.format(data.current.orders)],
          ['实付订单', counts.format(data.current.paidOrders)], ['支付转化率', formatRate(data.current.paid, data.current.visits)],
        ]} />
      </div>
      {(source === 'all' || source === 'social') && <SocialPosts posts={data.socialPosts ?? []} />}
      <Funnel funnel={data.funnel} />
      <SameTime data={data} />
      <Verification stats={data.verification} />
      <ProductResults products={data.products} />
      <div className="conversion-section">
        <h3>访客分布与转化</h3>
        <p className="conversion-note">同一浏览器在前 28 个自然日内访问过同一商店，计为回访。访客类型无法识别时归为未知。</p>
        <Breakdown title="按设备" labels={devices} rows={data.devices} />
        <Breakdown title="按来源" labels={sources} rows={data.sources} />
        <Breakdown title="按访客类型" labels={audiences} rows={data.audiences} />
      </div>
    </>}
  </section>
}
