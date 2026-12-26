import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Feedback } from '@/components/workspace-loading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useResource } from '@/lib/use-resource'
import './security-page.css'

const kinds = { login: '登录尝试', denied: '拒绝访问', limited: '请求限流', change: '管理变更', failure: '服务异常' }
const roles = { admin: '管理员', partner: '代理', guest: '访客', unknown: '未知身份', customer: '客户', buyer: '买家' }
const defaults = { days: '7', kind: '', source: '' }
const sourcePattern = /^[0-9a-f]{16}$/
const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hour12: false,
})
function time(value: number | string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? formatter.format(date) : '—'
}

type AuditEvent = {
  id: string
  time: string
  kind: keyof typeof kinds | 'request' | 'block'
  role: keyof typeof roles
  ip: string
  method: string
  route: string
  status: number
  count?: number
}
type SecurityReport = {
  enabled: boolean
  events: AuditEvent[]
  retentionDays?: number
  alerts?: { enabled: boolean; pending: number; failed: number; lastSent: number | null }
}

function AlertStatus({ alerts }: { alerts: NonNullable<SecurityReport['alerts']> }) {
  return <div className="audit-alerts">
    <dl>
      <div><dt>邮件告警</dt><dd>{alerts.enabled ? '已启用' : '未启用'}</dd></div>
      <div><dt>待发送</dt><dd>{alerts.pending}</dd></div>
      <div><dt>发送失败</dt><dd className={alerts.failed > 0 ? 'audit-failure' : undefined}>{alerts.failed}</dd></div>
      <div><dt>最近发送（北京时间）</dt><dd>{alerts.lastSent ? time(alerts.lastSent) : '暂无发送记录'}</dd></div>
    </dl>
    <p className="admin-subtle">邮件告警按全站受监控接口每 15 分钟汇总。登录失败、拒绝访问和请求限流合计达到 10 次，或服务异常达到 5 次时触发。下方筛选仅影响记录列表。</p>
  </div>
}

function AuditTable({ events, legacy, onSource }: { events: AuditEvent[]; legacy: boolean; onSource: (source: string) => void }) {
  return <div className="admin-table-scroll">
    <table className="admin-table" aria-label="安全事件记录">
      <thead><tr><th>时间（北京时间）</th><th>事件类型</th><th>身份与来源</th><th>请求</th><th>状态</th><th>次数</th></tr></thead>
      <tbody>{events.map(event => {
        // The original Go API can include raw IPs and account metadata. Only expose opaque source IDs.
        const source = !legacy && sourcePattern.test(event.ip) && event.ip !== '0000000000000000' ? event.ip : ''
        const kind = event.kind === 'block' ? '访问受限' : event.kind === 'request' ? '接口请求' : Object.hasOwn(kinds, event.kind) ? kinds[event.kind] : '其他事件'
        const method = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(event.method) ? event.method : ''
        const route = !legacy && /^\/api\/(admin|partner)(\/(?:[a-z-]+|:id))*$/.test(event.route) ? event.route : ''
        return <tr key={event.id}>
          <td data-label="北京时间">{time(event.time)}</td>
          <td data-label="事件类型"><strong>{kind}</strong></td>
          <td data-label="身份与来源">{Object.hasOwn(roles, event.role) ? roles[event.role] : roles.unknown}
            {source ? <button type="button" className="audit-source" aria-label={`筛选来源 ${source}`} onClick={() => onSource(source)}>{source}</button> : !legacy && <small>来源未知</small>}
          </td>
          <td data-label="请求"><code>{[method, route].filter(Boolean).join(' ') || '—'}</code></td>
          <td data-label="状态"><span className={event.status >= 400 ? 'audit-failure' : 'admin-pill available'}>{Number.isInteger(event.status) ? event.status : '—'}</span></td>
          <td data-label="次数">{event.count ?? 1}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

export default function SecurityPage({ revision }: { revision: number }) {
  const [filters, setFilters] = useState(defaults)
  const [draft, setDraft] = useState(defaults)
  const params = new URLSearchParams({ days: filters.days })
  if (filters.kind) params.set('kind', filters.kind)
  if (filters.source) params.set('source', filters.source)
  const { data, loading, error } = useResource<SecurityReport>('/api/admin/security?' + params, revision)
  const legacy = !!data && !data.retentionDays
  const events = Array.isArray(data?.events) ? data.events.slice(0, 200) : []
  const apply = (value: typeof defaults) => {
    setFilters(value)
    setDraft(value)
  }

  return <section className="admin-panel audit-page" aria-label="安全审计">
    <div className="admin-panel-title">
      <div><h2>安全事件</h2>
        <p className="admin-subtle">{legacy ? '最近 7 天的安全请求和访问限制，仅显示脱敏信息。' : '查看管理和身份验证接口的访问与异常记录。记录保留 30 天。'}</p>
      </div>
      {data && <span className={data.enabled ? 'admin-pill available' : 'admin-pill'}>{data.enabled ? '审计已启用' : '审计未启用'}</span>}
    </div>
    {data?.enabled && data.alerts && <AlertStatus alerts={data.alerts} />}
    {!legacy && data?.enabled !== false && <form className="admin-filters" onSubmit={e => {
      e.preventDefault()
      if (!draft.source || sourcePattern.test(draft.source)) apply(draft)
    }}>
      <label>时间范围<select value={draft.days} onChange={e => setDraft({ ...draft, days: e.target.value })}>
        {[1, 7, 30].map(days => <option key={days} value={days}>最近 {days} 天</option>)}
      </select></label>
      <label>事件类型<select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value })}>
        <option value="">全部事件</option>
        {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select></label>
      <label className="audit-source-input">脱敏来源标识
        <Input placeholder="全部来源" autoComplete="off" spellCheck={false} value={draft.source}
          pattern={sourcePattern.source} title="请输入完整的 16 位来源标识，仅包含数字和字母 a 到 f"
          onChange={e => setDraft({ ...draft, source: e.target.value.trim().toLowerCase() })} />
      </label>
      <Button type="submit">查询</Button><Button type="button" variant="outline" onClick={() => apply(defaults)}>重置</Button>
    </form>}
    <Feedback loading={loading} error={error} data={data} shape="compact" />
    {data && (!data.enabled ? <div className="admin-empty"><ShieldCheck /><h3>安全审计尚未启用</h3><p>启用后可查看此后的安全事件。</p></div> : <>
      <p className="audit-summary" role="status">最近 {legacy ? 7 : filters.days} 天 · 显示 {events.length} 条，最多展示最新 200 条
        {!legacy && <span>相同请求按 15 分钟合并，显示最后发生时间。高频异常会采样。点击来源标识可筛选。</span>}
      </p>
      {events.length ? <AuditTable events={events} legacy={legacy} onSource={source => apply({ ...filters, source })} /> :
        <div className="admin-empty"><ShieldCheck /><h3>暂无符合条件的安全记录</h3>
          <p>{legacy ? '最近 7 天暂无记录。' : '可以扩大时间范围，或清空来源和事件类型后再查询。'}</p>
        </div>}
    </>)}
  </section>
}
