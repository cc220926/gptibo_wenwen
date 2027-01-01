import { retentionNotice, sessionRisk, supportPrivacy } from '../../shared/privacy'
import { useId, useState } from 'react'
import { ArrowRight, CircleHelp, LoaderCircle, LockKeyhole, MessageCircle, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SuccessMark } from './brand'
import { CopyButton } from './copy-button'
import { RechargeSuccessContacts } from './recharge-success-contacts'
import type { SupportContacts } from '../../shared/support-contacts'
import { AsyncButton, RequestNotice } from './payment-feedback'
import { checkoutSession } from '@/lib/checkout-session'
import { SessionAccountCard, type SessionPrecheck } from './session-precheck'
import { needsRechargeReview, RECHARGE_STAGES, rechargeStage } from '../../shared/recharge-progress'
import '@/styles/live-checkout.css'

type SessionFormProps = {
  session: string; confirmed: boolean; touched: boolean; busy?: '' | 'query' | 'check' | 'submit' | 'retry-saved' | 'forget-saved'
  precheckRequired?: boolean; precheck?: SessionPrecheck | null
  retryMode?: 'session' | 'access_token' | null; retryKey?: string | null; failed?: boolean
  retention?: { checked: boolean; onChange: (checked: boolean) => void }
  onSessionChange: (value: string) => void; onConfirmChange: (value: boolean) => void
  onTouch: () => void; onSubmit: () => void
}

// Shared by the actual order and the isolated walkthrough, with no API side effects.
export function LiveSessionForm({ session, confirmed, touched, busy = '', precheckRequired, precheck = null, retryMode = null, retryKey, failed, retention, onSessionChange, onConfirmChange, onTouch, onSubmit }: SessionFormProps) {
  const input = checkoutSession(session, retryMode)
  // Submission clears the sensitive draft immediately; keep only its display email.
  const [lastEmail, setLastEmail] = useState(input.email)
  const [sessionHelpOpen, setSessionHelpOpen] = useState(false)
  if (busy !== 'submit' && !['eligible', 'deferred'].includes(precheck?.state ?? '') && input.email !== lastEmail) setLastEmail(input.email)
  const displayEmail = input.email || (busy === 'submit' || ['eligible', 'deferred'].includes(precheck?.state ?? '') ? lastEmail : null)
  return <form onSubmit={e => { e.preventDefault(); onSubmit() }} className="live-session-form">
          <div className="live-session-heading"><Label htmlFor="live-session">ChatGPT Session <LockKeyhole size={14} /></Label><button type="button" aria-expanded={sessionHelpOpen} aria-controls="live-session-help" onClick={() => setSessionHelpOpen(value => !value)}>获取 Session 说明 <CircleHelp size={12} /></button></div>
          <p className="live-session-hint" id="live-session-hint">先在同一浏览器登录要充值的 ChatGPT 账号，再获取并复制完整 JSON。</p>
          {sessionHelpOpen && <section id="live-session-help" className="live-session-help" aria-label="获取 Session 步骤">
            <h4>先登录，再获取 Session</h4>
            <p className="live-session-help-intro">请保留本支付页，在同一浏览器另开标签页访问以下地址。</p>
            <ol><li><div><strong>登录要充值的账号</strong><p>先完成 ChatGPT 登录；已登录可直接进行下一步。</p><code className="live-session-address">https://chatgpt.com</code></div></li><li><div><strong>获取完整 Session</strong><p>登录后访问以下地址，复制页面里的完整 JSON，再回到本支付页粘贴。</p><code className="live-session-address">https://chatgpt.com/api/auth/session</code></div></li></ol>
            <p className="live-session-help-tip">如果只显示 <code>{'{}'}</code>，可能尚未登录或登录已失效。请先登录，再刷新获取页；两步请使用同一浏览器，不要混用普通与无痕窗口。</p>
          </section>}
          <Textarea id="live-session" value={session} onChange={e => onSessionChange(e.target.value)} onPaste={onTouch} onBlur={onTouch} rows={4} autoComplete="off" autoCorrect="off" spellCheck={false} disabled={Boolean(busy)} aria-invalid={touched && Boolean(input.problem)} aria-describedby="live-session-hint live-session-validation" placeholder="登录 ChatGPT 后，在这里粘贴完整 Session JSON" />
          <div className="live-session-validation" id="live-session-validation">{touched && input.problem ? <p role="alert"><TriangleAlert size={12} />{input.problem}</p> : <p><LockKeyhole size={12} />资料仅用于本订单充值，浏览器不会持久保存。</p>}</div>
          <SessionAccountCard email={displayEmail} phase={precheckRequired && busy === 'check' ? 'checking' : busy === 'submit' ? 'submitting' : 'idle'} result={precheckRequired ? precheck : null} />
          <Field orientation="horizontal" className="live-account-confirmation" data-disabled={Boolean(busy) || !input.credential}>
            <Checkbox id="live-account-confirmation" checked={confirmed} onCheckedChange={onConfirmChange} disabled={Boolean(busy) || !input.credential} />
            <FieldLabel htmlFor="live-account-confirmation">我已核对账号，并授权本次充值</FieldLabel>
          </Field>
          <p className="session-privacy">{sessionRisk}{supportPrivacy} <a href="/privacy" target="_blank" rel="noreferrer">隐私政策</a></p>
          {retention && <Field orientation="horizontal" className="live-account-confirmation live-retention-consent">
            <Checkbox id="live-session-retention" checked={retention.checked} onCheckedChange={retention.onChange} disabled={Boolean(busy) || !input.credential} aria-describedby="live-session-retention-note" />
            <div>
              <FieldLabel htmlFor="live-session-retention">加密保存 Session，便于本订单重试</FieldLabel>
              <p id="live-session-retention-note">{retentionNotice}</p>
            </div>
          </Field>}
          <AsyncButton type="submit" className="primary-action" loading={busy === 'submit' || busy === 'check'} pendingLabel={busy === 'check' ? '正在检测账号' : retryKey ? '正在核对原提交' : '正在提交充值'} disabled={Boolean(busy) || !input.credential || !confirmed}>{retryKey ? '核对原提交' : precheckRequired ? precheck ? '重新检测并充值' : '检测账号并充值' : failed ? '重新提交 Session' : '提交并充值'} <ArrowRight size={16} /></AsyncButton>
          {precheckRequired && !precheck && !busy && !retryKey && <p className="live-session-hint">先核验账号与订阅条件，通过后自动提交充值。</p>}
          {busy === 'submit' && !precheck && <RequestNotice label="正在提交，完成后自动显示充值进度。" />}
        </form>
}

function RechargeStageLabel({ title }: { title: string }) {
  const [swap, setSwap] = useState({ current: title, previous: null as string | null, revision: 0 })
  // Keep the outgoing label mounted for its exit; unchanged polling never restarts motion.
  if (swap.current !== title) setSwap({ current: title, previous: swap.current, revision: swap.revision + 1 })
  return <div className="live-stage-swap">
    {swap.previous !== null && <p key={`out-${swap.revision}`} className="live-current-stage live-watch live-stage-out" aria-hidden="true"><i />{swap.previous}</p>}
    <p key={`in-${swap.revision}`} className={`live-current-stage live-watch${swap.previous !== null ? ' live-stage-in' : ''}`} onAnimationEnd={event => {
      if (event.target === event.currentTarget) setSwap(current => current.revision === swap.revision && current.previous !== null ? { ...current, previous: null } : current)
    }}><i aria-hidden="true" />{swap.current}</p>
  </div>
}

export function LiveRechargeProcessing({ message, progressStage, progressUpdatedAt, rechargeStatus, syncError = false }: { message?: string | null; progressStage?: string | null; progressUpdatedAt?: number | null; rechargeStatus?: string | null; syncError?: boolean }) {
  if (needsRechargeReview(rechargeStatus, progressStage)) return <div className="result-body live-review" role="status" aria-live="polite">
    <div className="result-icon warning"><TriangleAlert size={30} aria-hidden="true" /></div>
    <h3>充值异常，待人工核实</h3>
    <p>{message || '请联系客服核对原订单，勿重复付款或提交。'}</p>
    {syncError && <span className="live-progress-help">进度暂未更新，正在核对原任务</span>}
    {progressUpdatedAt != null && <span className="live-progress-time">更新于 <time dateTime={new Date(progressUpdatedAt).toISOString()}>{new Date(progressUpdatedAt).toLocaleTimeString('zh-CN', { hour12: false })}</time></span>}
  </div>
  const stage = rechargeStage(progressStage)
  const activeStage = stage && !['completed', 'failed', 'cancelled'].includes(stage) ? stage : null
  const progress = activeStage ? RECHARGE_STAGES[activeStage] : rechargeStatus === 'queued' ? RECHARGE_STAGES.queued : { title: '充值处理中', description: '正在等待充值结果，进度有变化时会自动更新。' }
  return <div className="result-body live-processing" role="status" aria-live="polite" aria-atomic="true">
    <div className="result-icon"><LoaderCircle className="processing-spinner" size={34} strokeWidth={1.5} /></div>
    <h3>正在充值</h3>
    <RechargeStageLabel title={progress.title} />
    <div className="processing-track" aria-hidden="true"><span /></div>
    {syncError && <span className="live-progress-help">进度暂未更新，正在核对原任务</span>}
    {progressUpdatedAt != null && <span className="live-progress-time">更新于 <time dateTime={new Date(progressUpdatedAt).toISOString()}>{new Date(progressUpdatedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></span>}
    {activeStage === 'requires_action' && <span className="live-progress-help">请联系下方客服核对，无需重新付款。</span>}
  </div>
}

export function LiveRechargeSuccess({ adjustment, credits = false, accountEmailMasked, finishedAt, onOrders, supportContacts, partnerName, platformWechat, supportsWarranty = true }: { adjustment?: string | null; credits?: boolean; accountEmailMasked?: string | null; finishedAt?: number | null; onOrders: () => void; supportContacts?: SupportContacts; partnerName?: string | null; platformWechat?: string; supportsWarranty?: boolean }) {
  const hasContacts = Boolean(partnerName && supportContacts && Object.values(supportContacts).some(value => value.trim()))
  const wechatTitle = useId()
  return <div className={`result-body${hasContacts ? ' live-success-with-contacts' : ''}`}>
    <div className="live-success-layout">
      <div className="live-success-summary">
        <SuccessMark /><h3>充值已完成</h3>
        <p>{accountEmailMasked && <>账号：{accountEmailMasked}<br /></>}{credits ? '点数充值已完成，可前往账号核对点数。' : '订阅已开通，可前往 ChatGPT 查看。'}</p>
      </div>
      <RechargeSuccessContacts contacts={supportContacts} name={partnerName} />
    </div>
    {adjustment && <div className="result-receipt" role="status"><span>原路退回</span><span>{adjustment}</span></div>}
    {finishedAt && <div className="result-receipt"><span>完成时间</span><span>{new Date(finishedAt).toLocaleString('zh-CN')}</span></div>}
    {platformWechat && <section className="live-wechat-reminder" aria-labelledby={wechatTitle}>
      <h4 id={wechatTitle}><MessageCircle size={17} aria-hidden="true" />加客服微信，售后更省心</h4>
      <p>{supportsWarranty && '质保期内会员异常，直接微信找我处理；'}到期前我会提醒你续费。</p>
      <p>推荐朋友来充值，朋友充值完成后你得 <strong>5 元</strong>（朋友下单前加我微信报你的昵称，退款订单不计）。</p>
      <div className="live-wechat-copy">
        <span>微信号 <strong>{platformWechat}</strong></span>
        <CopyButton value={platformWechat} label="一键复制客服微信" variant="outline" />
      </div>
    </section>}
    <Button className="primary-action" onClick={onOrders}>查看我的订单 <ArrowRight size={16} /></Button>
  </div>
}
