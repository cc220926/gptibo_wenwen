import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useResource } from '@/lib/use-resource'
import { Feedback } from '@/components/workspace-loading'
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
  'chatgpt-utm': 'ChatGPT 推广参数', 'blog.gptpay1688.com': '教程博客', 'perplexity.ai': 'Perplexity',
  'claude.ai': 'Claude', 'gemini.google.com': 'Gemini', 'copilot.microsoft.com': 'Copilot',
}

const githubEntries = [
  { source: 'github-readme', label: 'README' },
  { source: 'github-calculator', label: '计算器' },
  { source: 'github', label: '其他' },
]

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

function SourceTable({ rows }: { rows: Row[] }) {
  // The API's bare github source is traffic without a recognized entry, never a subtotal.
  const entries = githubEntries.map(({ source, label }) => ({
    label, row: rows.find(row => row.source === source) ?? aggregate([], source),
  }))
  const github = aggregate(entries.map(entry => entry.row), 'github-total')
  const [expanded, setExpanded] = useState(github.visits > 0)
  const sources = rows.filter(row => !githubEntries.some(entry => entry.source === row.source))
  sources.push(github)
  sources.sort((a, b) => b.paid - a.paid || b.visits - a.visits)

  return <div className="admin-table-scroll" role="region" aria-label="按来源查看访问与成交" tabIndex={0}>
    <table className="admin-table">
      <thead><tr>{['来源', '访问', '浏览商品', '下单', '支付', '收款', '退款', '净收款', '支付转化率'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      {sources.map(row => row === github
        ? <tbody key={row.source} className="search-github">
            <tr>
              <th scope="row">
                <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  <ChevronDown size={15} aria-hidden="true" />GitHub 合计
                </button>
              </th>
              <Metrics row={row} />
            </tr>
            {expanded && entries.map(entry => <tr key={entry.row.source} className="search-entry">
              <th scope="row">{entry.label}</th><Metrics row={entry.row} />
            </tr>)}
          </tbody>
        : <tbody key={row.source}>
            <tr><th scope="row">{labels[row.source] ?? row.source}</th><Metrics row={row} /></tr>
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
      <p>GitHub 合计已包含三个入口。「其他」表示能识别为 GitHub，但无法区分 README 和计算器的访问。</p>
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
