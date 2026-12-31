import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useResource } from '@/lib/use-resource'
import { Feedback } from '@/components/workspace-loading'
import { blogDomain, blogEntries, calculatorAssists, calculatorEntries, guideEntries,
  readmeEntries, subscriptionAssists, subscriptionEntries } from '../../shared/github-source.ts'
import './search-report.css'

type Row = { source: string; visits: number; products: number; orders: number; paid: number; buyers: number; gross: number; refunds: number }
type Report = {
  generatedAt: number
  rows: Row[]
  pages: { landing: string; visits: number }[]
  feeds: { site: string; pending: number; retry_at: number; last_status: number | null; checked: number; last_sent: number | null; attempts: number }[]
}
const money = (cents: number) => (cents / 100).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' })
const date = (time: number) => new Date(time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
const labels: Record<string, string> = {
  google: 'Google', 'bing.com': 'Bing', 'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT 旧域名',
  'chatgpt-utm': 'ChatGPT 推广参数', 'perplexity.ai': 'Perplexity',
  'claude.ai': 'Claude', 'gemini.google.com': 'Gemini', 'copilot.microsoft.com': 'Copilot',
}

function aggregate(rows: Row[], source: string): Row {
  const sum = (key: Exclude<keyof Row, 'source'>) => rows.reduce((n, row) => n + row[key], 0)
  return {
    source, visits: sum('visits'), products: sum('products'), orders: sum('orders'),
    paid: sum('paid'), buyers: sum('buyers'), gross: sum('gross'), refunds: sum('refunds'),
  }
}

function Metrics({ row }: { row: Row }) {
  return <>
    <td>{row.visits}</td><td>{row.products}</td><td>{row.orders}</td><td>{row.paid}</td>
    <td>{money(row.gross)}</td><td>{money(row.refunds)}</td><td>{money(row.gross - row.refunds)}</td>
    <td>{row.visits ? (100 * row.buyers / row.visits).toFixed(1) + '%' : '—'}</td>
  </>
}

type Entry = { row: Row; label: string; children?: Entry[] }

function group(source: string, label: string, children: Entry[]): Entry {
  return { label, row: aggregate(children.map(entry => entry.row), source), children }
}

function sourceGroups(rows: Row[]) {
  // Consume each API row once. The bare github and legacy buckets are raw
  // traffic, never subtotals. The page summary still uses only the API rows.
  const remaining = new Map(rows.map(row => [row.source, row]))
  function take(source: string, label: string): Entry {
    const row = remaining.get(source) ?? aggregate([], source)
    remaining.delete(source)
    return { row, label }
  }
  const slots = (entries: Record<string, string>, prefix = 'github-') =>
    Object.entries(entries).map(([key, label]) => take(prefix + key, label))
  const legacy = (source: string, label: string) => remaining.has(source) ? [take(source, label)] : []
  const calculator = slots(calculatorEntries).map(slot => {
    const assists = slots(calculatorAssists, slot.row.source + ':').filter(entry => entry.row.visits)
    if (!assists.length) return slot
    if (slot.row.visits) assists.unshift({ ...slot, label: '未标记前序入口' })
    return group(slot.row.source + '-total', slot.label, assists)
  })
  // These calculator visits belong only to the subscription guide, grouped by its referring links.
  const subscriptionCalculator = Object.entries(subscriptionAssists).map(([term, label]) =>
    group(term, label, Object.entries(calculatorEntries).map(([key, result]) => take('github-' + key + ':' + term, result))))
  // A long tail of unused article links would otherwise obscure the pages with visits.
  const blogPages = (prefix: string) => slots(blogEntries, prefix).sort((a, b) =>
    b.row.paid - a.row.paid || b.row.visits - a.row.visits)
  const github = group('github-total', 'GitHub 合计', [
    group('readme-total', 'README', [...slots(readmeEntries), ...legacy('github-readme', '旧版 README')]),
    group('calculator-total', '计算器', [...calculator, ...legacy('github-calculator', '旧版计算器')]),
    group('guide-total', '订阅指南', slots(guideEntries)),
    group('subscription-total', 'ChatGPT 订阅指南', [...slots(subscriptionEntries, 'github-subscription-'), ...subscriptionCalculator]),
    group('via-blog-total', '经博客', blogPages('github-')),
    take('github', '其他'),
  ])
  const blog = group('blog-total', '教程博客合计', [...blogPages(''), take(blogDomain, '未细分博客')])
  const sources: Entry[] = Array.from(remaining.values(), row => ({ row, label: labels[row.source] ?? row.source }))
  sources.push(github, blog)
  return sources.sort((a, b) => b.row.paid - a.row.paid || b.row.visits - a.row.visits)
}

function EntryRows({ entry, depth = 0 }: { entry: Entry; depth?: number }) {
  const { row, label, children } = entry
  const [expanded, setExpanded] = useState(row.source === 'github-total' && row.visits > 0)
  return <>
    <tr className={depth ? 'search-entry' : undefined}>
      <th scope="row" style={{ paddingLeft: 14 + depth * 14 }}>
        {children ? <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <ChevronDown size={15} aria-hidden="true" />{label}
        </button> : label}
      </th>
      <Metrics row={row} />
    </tr>
    {expanded && children?.map(child => <EntryRows key={child.row.source} entry={child} depth={depth + 1} />)}
  </>
}

function SourceTable({ rows }: { rows: Row[] }) {
  return <div className="admin-table-scroll" role="region" aria-label="按来源查看访问与成交" tabIndex={0}>
    <table className="admin-table">
      <thead><tr>{['来源', '访问', '浏览商品', '下单', '支付', '收款', '退款', '净收款', '支付转化率'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      {sourceGroups(rows).map(entry => <tbody key={entry.row.source}>
        <EntryRows entry={entry} />
      </tbody>)}
    </table>
  </div>
}

export function SearchReport({ days, revision }: { days: number; revision: number }) {
  const { data, error, loading } = useResource<Report>('/api/admin/search-report?days=' + days, revision)
  const rows = data?.rows ?? []
  const total = aggregate(rows, 'all')
  return <section className="admin-panel search-report" aria-label="SEO 与 GEO">
    <div className="admin-panel-title"><div><h2>SEO / GEO · 搜索、AI 与 GitHub 来源</h2>
      <span>最近 {days} 天 · 主站可识别的来源访问，按访问开始日统计</span></div></div>
    <Feedback error={error} loading={loading} data={data} shape="compact" />
    {data && <>
      {rows.length > 0 ? (
        <dl className="search-totals">
          <div><dt>来源访问</dt><dd>{total.visits}</dd></div>
          <div><dt>下单</dt><dd>{total.orders}</dd></div>
          <div><dt>已支付订单</dt><dd>{total.paid}</dd></div>
          <div><dt>净收款</dt><dd>{money(total.gross - total.refunds)}</dd></div>
        </dl>
      ) : <p>所选期间暂无可识别的来源访问。首次访问后，这里会显示渠道、商品浏览和成交数据。</p>}
      <SourceTable key={days} rows={rows} />
      {data.pages.length > 0 && <>
        <h3>访问最多的落地页</h3>
        {data.pages.map(p => <div className="search-page" key={p.landing}><code>{p.landing}</code>
          <meter aria-label={p.landing} value={p.visits} max={data.pages[0].visits} /><strong>{p.visits}</strong></div>)}
      </>}
      <p>展开来源可查各入口的成交。从 ChatGPT 订阅指南进入计算器再到店的访问只计入该指南，可按入口展开查看结果。经 GitHub 到博客再进店的访问只计入 GitHub。旧版链接沿用原分类。</p>
      <p>识别到新来源时开始一次访问，30 分钟内创建的直营实单归入该访问。支付转化率按有付款的访问占比计算，退款从净收款扣除。来源可能缺失或被伪造，访问量不代表 AI 引用次数。</p>
      <h3>IndexNow 自动推送</h3>
      {!data.feeds.length && <p>等待首次扫描。</p>}
      {data.feeds.map(feed => <div className="search-feed" key={feed.site}>
        <strong>{new URL(feed.site).hostname}</strong>
        <span>{feed.pending ? `待推送 ${feed.pending} 条 · 连续失败 ${feed.attempts} 次` : '无待推送网址'}</span>
        {feed.retry_at > data.generatedAt && <small>
          {feed.last_status === 429 ? 'IndexNow 限流' : '等待重试'}，暂停推送至 {date(feed.retry_at)}（北京时间）。期间继续检查更新。
        </small>}
        <small>上次检查 {date(feed.checked)}（北京时间）{feed.last_sent ? ` · 上次推送 ${date(feed.last_sent)} · ${feed.last_status ? 'HTTP ' + feed.last_status : '网络异常'}` : ''}</small>
      </div>)}
    </>}
  </section>
}
