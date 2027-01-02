import { useState } from 'react'
import { api, errorMessage } from '@/lib/api'
import { useResource } from '@/lib/use-resource'
import { Feedback } from '@/components/workspace-loading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { MarketingMetric as Metric } from '../../shared/marketing-metric'
import './marketing-metric.css'

type Settings = Metric & { baseCount: number; newCompletedCount: number; automatic: boolean; autoCountSince: number | null; version: number }

function MetricForm({ settings }: { settings: Settings }) {
  const [saved, setSaved] = useState(settings)
  const [enabled, setEnabled] = useState(settings.enabled)
  const [automatic, setAutomatic] = useState(settings.automatic)
  const [displayText, setDisplayText] = useState(settings.displayText)
  const [displayCount, setDisplayCount] = useState(String(settings.baseCount))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const count = Number(displayCount)
  const previewCount = count === saved.baseCount ? saved.displayCount : count + saved.newCompletedCount
  const valid = displayText.trim() === displayText && displayText.length >= 1 && displayText.length <= 120 && displayText.split('{count}').length === 2 && !/[\r\n<>]/.test(displayText) && /^\d+$/.test(displayCount) && Number.isSafeInteger(count) && count <= 999999
  const changed = enabled !== saved.enabled || automatic !== saved.automatic || displayText !== saved.displayText || count !== saved.baseCount
  async function save() {
    if (busy || !valid || !changed) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await api<Settings>('/api/admin/marketing-metric', { enabled, automatic, displayText, displayCount: count, baseCount: count, version: saved.version })
      setSaved(result); setEnabled(result.enabled); setAutomatic(result.automatic); setDisplayText(result.displayText); setDisplayCount(String(result.baseCount)); setMessage('展示设置已保存，主站刷新后生效。')
    } catch (caught) { setError(errorMessage(caught)) }
    finally { setBusy(false) }
  }
  return <form className="admin-marketing-metric" onSubmit={event => { event.preventDefault(); void save() }}>
    <p>主站 ChatGPT 商品页和购买窗口共用下方文案与展示数值。启用自动累加后，两处同步计入新开通成功的有效订单。</p>
    <label className="admin-marketing-metric-toggle"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} disabled={busy} />启用自定义展示</label>
    <label className="admin-marketing-metric-toggle"><input type="checkbox" checked={automatic} onChange={event => setAutomatic(event.target.checked)} disabled={busy} />自动累加新开通成功订单</label>
    <label htmlFor="marketing-metric-text">展示文案</label>
    <Input id="marketing-metric-text" value={displayText} onChange={event => setDisplayText(event.target.value)} maxLength={120} placeholder="例如：活动展示数：{count}" disabled={busy} />
    <small>用 {'{count}'} 标出数字的位置，必须出现一次。下方为后台示意预览。</small>
    <label htmlFor="marketing-metric-count">历史基础数值</label>
    <Input id="marketing-metric-count" type="number" min="0" max="999999" step="1" value={displayCount} onChange={event => setDisplayCount(event.target.value)} disabled={busy} />
    {saved.automatic && <small>启用后开通成功的有效订单有 {saved.newCompletedCount} 笔。关闭自动累加时，购买区域保留当前展示数值。</small>}
    <div className="admin-marketing-metric-preview">购买区域预览：{valid ? displayText.replace('{count}', String(previewCount)) : '请填写有效文案和数值'}</div>
    <Button type="submit" disabled={busy || !valid || !changed}>{busy ? '保存中…' : '保存展示设置'}</Button>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {message && <p className="admin-success" role="status">{message}</p>}
  </form>
}

export function MarketingMetric({ revision }: { revision: number }) {
  const { data, error, loading } = useResource<Settings>('/api/admin/marketing-metric', revision)
  return <section className="admin-panel"><div className="admin-panel-title"><h2>主站展示信息</h2><span>文案与数值可配置</span></div>
    <Feedback error={error} loading={loading} data={data} />
    {data && <MetricForm key={`${revision}:${data.version}`} settings={data} />}
  </section>
}
