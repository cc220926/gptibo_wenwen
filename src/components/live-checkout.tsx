import { isCodexCreditsPlan } from '../../shared/codex-credits'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toString as qrToString } from 'qrcode'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { LiveSessionForm, LiveRechargeProcessing, LiveRechargeSuccess } from './live-recharge-content'
import { CheckoutStageTransition } from './checkout-stage-transition'
import { PaymentCard } from './payment-card'
import { AsyncButton, PaymentConfirmed, PaymentMessage } from './payment-feedback'
import { useOrderSupportGuide } from '@/lib/order-support-guide'
import { api, errorMessage, RequestError } from '@/lib/api'
import { requestLane } from '@/lib/request-lane'
import { visiblePolling } from '@/lib/visible-polling'
import { checkoutSession } from '@/lib/checkout-session'
import { checkoutPollResult, checkoutRequestError } from '@/lib/checkout-progress'
import type { SessionPrecheck } from './session-precheck'
import type { ServerOrder } from '@/lib/use-store'
import { productForPlan } from '@/lib/products'
import { needsRechargeReview } from '../../shared/recharge-progress'
import { confirmedPriceAdjustment, fullyRefunded, rechargePollingStopped } from '@/lib/demo-orders'
import { priceAdjustmentText } from '../../shared/platform-order-status'
import { paymentDeadline } from '../../shared/payment-window'
import { RECHARGE_RETENTION_UNAVAILABLE } from '../../shared/recharge-credential'
import { publicAlipayQr } from '../../shared/public-payment'
import '@/styles/live-checkout.css'

type Props = { order: ServerOrder; open: boolean; onUpdated?: () => void; onOrderUpdated?: (order: ServerOrder) => void; onOrders: () => void; error?: string; refreshTarget?: HTMLElement | null; refreshDisabled?: boolean; transport?: typeof api; initialSession?: string }
export function LiveCheckout({ order, open, onUpdated, onOrderUpdated, onOrders, error, refreshTarget, refreshDisabled, transport = api, initialSession = '' }: Props) {
  const [session, setSession] = useState(initialSession)
  const [confirmed, setConfirmed] = useState(false)
  const [retainCredential, setRetainCredential] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null)
  const [removed, setRemoved] = useState(false)
  const [removeError, setRemoveError] = useState('')
  if (!open && (retainCredential || confirmRemoval || removed)) {
    setRetainCredential(false)
    setConfirmRemoval(null)
    setRemoved(false)
  }
  const [showReplacement, setShowReplacement] = useState(false)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState<'' | 'query' | 'check' | 'submit' | 'retry-saved' | 'forget-saved'>('')
  const [precheck, setPrecheck] = useState<SessionPrecheck | null>(null)
  const checkAbort = useRef<AbortController | null>(null)
  const draftScope = useRef(0)
  useLayoutEffect(() => () => { draftScope.current++ }, [open])
  useEffect(() => { if (!open) checkAbort.current?.abort() }, [open])
  useEffect(() => () => { checkAbort.current?.abort() }, [])
  const [failure, setFailure] = useState('')
  const [submitFailure, setSubmitFailure] = useState('')
  const [clock, setClock] = useState(() => Date.now())
  const [qrImage, setQrImage] = useState<{ orderId: string; source: string; data: string } | null>(null)
  const [qrError, setQrError] = useState<{ orderId: string; source: string } | null>(null)
  const submitting = useRef(false)
  const lane = useRef(requestLane())
  const attemptKey = useRef<string | undefined>(undefined)
  const savedAttemptKey = useRef<{ source: string; key: string } | null>(null)
  const latestOrder = useRef(order)
  useLayoutEffect(() => { latestOrder.current = order }, [order])
  const callbacks = useRef({ onUpdated, onOrderUpdated, transport })
  useEffect(() => { callbacks.current = { onUpdated, onOrderUpdated, transport } }, [onUpdated, onOrderUpdated, transport])
  const info = order.fulfillment!
  const product = productForPlan(order.plan)
  const platformWechat = product.id === 'chatgpt' && order.mode === 'live' && order.paymentStatus === 'paid' && !order.isTest && !order.partnerName && !order.partnerSource
    ? order.supportContacts?.wechat.trim()
    : undefined
  const paused = (order.redemptionBlocked && order.status !== 'success') || order.refundHold || fullyRefunded(order)
  const adjustment = priceAdjustmentText(confirmedPriceAdjustment(order))
  const input = checkoutSession(session, info.retryMode)
  const review = needsRechargeReview(info.rechargeStatus, info.progressStage)
  const unknown = info.rechargeStatus === 'unknown'
  const canSubmit = info.canSubmit && order.paymentStatus === 'paid' && !paused && !info.financialHold
  const retentionAvailable = canSubmit && Boolean(info.canRetainCredential) && !unknown && !info.retryKey
  const saved = canSubmit && info.canRetainCredential ? info.savedCredential : null
  const failed = order.status === 'failed' || info.rechargeStatus === 'rejected'
  const failureTitle = info.failureCode === 'account_has_subscription' ? '当前订阅尚未到期' : info.message?.includes('登录凭据已失效') ? 'Session 已失效' : '充值失败'
  const deadline = paymentDeadline(order.createdAt, info.expiresAt)
  const expired = order.paymentStatus === 'unpaid' && (info.paymentExpired || deadline <= clock)
  const qr = open && !paused && !expired && order.status === 'pending' && order.paymentStatus === 'unpaid' ? publicAlipayQr(info.paymentQr) : null
  const image = qrImage?.orderId === order.id && qrImage.source === qr ? qrImage.data : null
  const imageError = qrError?.orderId === order.id && qrError.source === qr
  const remaining = Math.max(0, Math.ceil((deadline - clock) / 1000))
  const watching = open && !paused && !rechargePollingStopped(order) && (order.status === 'pending' || order.status === 'processing' || unknown)
  const requestError = checkoutRequestError(order.status, unknown, submitFailure, failure, error)
  const supportProblem = submitFailure || requestError || (failed ? info.message ?? '充值未完成' : touched ? input.problem : null)
  useOrderSupportGuide(!paused && !busy && order.status !== 'success' && supportProblem ? `${order.id}:${supportProblem}` : null)

  useEffect(() => {
    let active = true
    if (qr) void qrToString(qr, { type: 'svg', width: 156, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#171719', light: '#ffffff' } })
      .then(svg => { if (active) { setQrImage({ orderId: order.id, source: qr, data: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }); setQrError(null) } })
      .catch(() => { if (active) setQrError({ orderId: order.id, source: qr }) })
    return () => { active = false }
  }, [order.id, qr])

  useEffect(() => {
    if (order.status !== 'pending') return
    const frame = requestAnimationFrame(() => setClock(Date.now()))
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => { cancelAnimationFrame(frame); clearInterval(timer) }
  }, [open, order.id, order.status, info.expiresAt])

  // Prepare and reconcile the same order until payment/recharge is confirmed.
  // A transient failure or an existing cashier URL without a QR must keep retrying.
  useEffect(() => {
    if (!watching) return
    const controller = new AbortController()
    const stop = visiblePolling(() => lane.current.run(async () => {
      try {
        const start = latestOrder.current
        const result = await callbacks.current.transport<{ order: ServerOrder }>(`/api/orders/${order.id}/fulfillment`, { action: 'poll' }, controller.signal)
        if (!controller.signal.aborted) {
          callbacks.current.onOrderUpdated?.(checkoutPollResult(start, latestOrder.current, result.order)); setFailure('')
          if (result.order.fulfillment?.rechargeStatus !== 'unknown') setSubmitFailure('')
        }
      } catch (e) {
        if (!controller.signal.aborted && !(e instanceof RequestError && e.status === 409)) setFailure(errorMessage(e))
      }
    }, true), 5000)
    return () => { stop(); controller.abort() }
  }, [watching, order.id])

  async function forgetSaved() {
    if (!open || !confirmRemoval || submitting.current || busy || confirmRemoval !== info.savedCredential?.attemptId) return
    submitting.current = true
    setBusy('forget-saved')
    setRemoveError('')
    try {
      await lane.current.run(async () => {
        const result = await transport<{ order: ServerOrder }>(`/api/orders/${order.id}/fulfillment`, {
          action: 'forget-saved', attemptId: confirmRemoval,
        })
        callbacks.current.onOrderUpdated?.(result.order)
        setRemoved(!result.order.fulfillment?.savedCredential)
        setRetainCredential(false)
        setConfirmRemoval(null)
        savedAttemptKey.current = null
      })
    } catch (e) {
      setRemoveError(errorMessage(e))
    } finally {
      submitting.current = false
      setBusy('')
      callbacks.current.onUpdated?.()
    }
  }

  async function run(action: 'query' | 'submit' | 'retry-saved' = 'query') {
    if (!open || submitting.current || busy) return
    if (action === 'query' ? refreshDisabled : !canSubmit) return
    if (action === 'retry-saved' && (!saved?.canReuse || (unknown && !info.retryKey))) return
    const currentInput = checkoutSession(session, info.retryMode)
    if (action === 'submit' && (!currentInput.credential || !confirmed)) { setTouched(true); setSubmitFailure(currentInput.problem); return }
    submitting.current = true; setBusy(action); setFailure('')
    const credential = currentInput.credential
    const saveOnSubmit = action === 'submit' && retentionAvailable && retainCredential
    const scope = draftScope.current
    if (action !== 'query') { setSubmitFailure(''); setPrecheck(null); setTouched(false) }
    try {
      await lane.current.run(async () => {
        if (action === 'retry-saved' && saved) {
          const previous = savedAttemptKey.current
          const key = info.retryKey ?? (previous?.source === saved.attemptId ? previous.key : crypto.randomUUID())
          savedAttemptKey.current = { source: saved.attemptId, key }
          const result = await transport<{ order: ServerOrder }>(`/api/orders/${order.id}/fulfillment`, {
            action, key, sourceAttemptId: saved.attemptId, customerConfirmedEmail: true,
          })
          savedAttemptKey.current = null
          setSession(''); setConfirmed(false); setShowReplacement(false)
          callbacks.current.onOrderUpdated?.(result.order)
        } else if (action === 'submit') {
          if (['rejected', 'failed', 'cancelled'].includes(info.rechargeStatus ?? '')) attemptKey.current = undefined
          attemptKey.current = info.retryKey ?? attemptKey.current ?? crypto.randomUUID()
          let precheckReceipt: string | undefined
          if (info.precheckRequired && !info.retryKey) {
            setBusy('check'); const controller = new AbortController(); checkAbort.current = controller
            try {
              const checked = await transport<{ precheck: SessionPrecheck }>(`/api/orders/${order.id}/session-precheck`, { key: attemptKey.current, credential }, controller.signal)
              if (controller.signal.aborted) return
              if (checked.precheck.target !== order.plan || (['eligible', 'deferred'].includes(checked.precheck.state) && !checked.precheck.receipt)) { setPrecheck({ state: 'unknown', code: 'check_unavailable', target: order.plan }); return }
              setPrecheck(checked.precheck)
              if (checked.precheck.state !== 'recovery' && (!['eligible', 'deferred'].includes(checked.precheck.state) || !checked.precheck.receipt)) return
              precheckReceipt = checked.precheck.receipt
            } catch (e) {
              if (!controller.signal.aborted) setPrecheck({ state: e instanceof RequestError && e.status === 429 ? 'limited' : e instanceof DOMException && e.name === 'TimeoutError' ? 'timeout' : 'unknown', code: 'check_unavailable', target: order.plan })
              return
            } finally { if (checkAbort.current === controller) checkAbort.current = null }
          }
          setBusy('submit'); setSession(''); setConfirmed(false); setRetainCredential(false); setRemoved(false); setConfirmRemoval(null)
          const submittedAt = performance.now()
          const result = await transport<{ order: ServerOrder }>(`/api/orders/${order.id}/fulfillment`, { action: 'submit', key: attemptKey.current, customerConfirmedEmail: true, credential, precheckReceipt, retainCredential: saveOnSubmit, retentionConsent: saveOnSubmit ? 'opt-in-v1' : undefined })
          // Dispatch immediately; only the visual handoff has a brief minimum dwell.
          if (precheckReceipt && !matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, Math.max(0, 450 - (performance.now() - submittedAt))))
          callbacks.current.onOrderUpdated?.(result.order)
          setSubmitFailure('')
          attemptKey.current = undefined
        } else {
          const result = await transport<{ order: ServerOrder }>(`/api/orders/${order.id}/fulfillment`, { action: 'query' })
          callbacks.current.onOrderUpdated?.(result.order)
          if (result.order.fulfillment?.rechargeStatus !== 'unknown') setSubmitFailure('')
        }
      })
    } catch (e) {
      if (action === 'query') {
        setFailure(errorMessage(e))
      } else {
        // Only this local pre-dispatch error confirms the draft can be offered again.
        if (saveOnSubmit && draftScope.current === scope && e instanceof RequestError && e.status === 503 && e.code === RECHARGE_RETENTION_UNAVAILABLE) {
          setSession(session)
          setConfirmed(confirmed)
        }
        setPrecheck(null)
        setSubmitFailure(errorMessage(e))
      }
    }
    finally { submitting.current = false; setBusy(''); callbacks.current.onUpdated?.() }
  }
  // Place the original refresh control in the footer while sharing the submit lock and errors.
  const refresh = <Button variant="ghost" className="flow-refresh-action" disabled={Boolean(busy) || refreshDisabled} onClick={() => void run()}><RefreshCw className={busy === 'query' ? 'processing-spinner' : undefined} size={13} />{busy === 'query' ? '正在核对…' : expired ? '核对付款结果' : '刷新进度'}</Button>
  return <div className="checkout-body live-checkout" aria-busy={Boolean(busy)}>
    {paused ? <div className="order-service-paused">
      {order.redemptionBlocked ? '本订单已由客服处理，无法再次兑换。如有疑问，请联系支持。'
        : info.financialHold ? info.message
        : order.refundHold ? '售后申请正在处理中，服务暂时暂停。' : '本订单已全额退款。'}
      {adjustment && <p>{adjustment}</p>}
      {!order.redemptionBlocked && info.issueReason && <p>原充值异常原因：{info.issueReason}</p>}
      {!order.redemptionBlocked && <span>可在下方查看售后进度。</span>}
    </div> : <>
      {order.status === 'pending' && <div className="live-payment">
        {expired ? <PaymentMessage state="expired" title="订单已过期">付款有效期已结束，请重新下单。若已付款，请先核对付款结果，勿重复支付。</PaymentMessage>
          : qr ? <PaymentCard qr={qr} image={image} imageError={Boolean(imageError)} remaining={remaining} price={order.price} quantity={product.quantity} pollStop={info.pollStop} />
          : info.pollStop || (order.paymentStatus === 'unpaid' && info.paymentCodeStopped)
            ? <PaymentMessage state="idle" title={info.pollStop ? '自动查单已暂停' : '付款码获取已暂停'}>订单已保存，请稍后点击「刷新进度」获取付款码。已付款请勿重复支付。</PaymentMessage>
          : <PaymentMessage state="loading" title="正在生成支付二维码">订单已保存，准备好后自动显示。长时间未显示，请刷新进度或联系客服。</PaymentMessage>}
      </div>}

      {info.pollStop && (order.status === 'processing' || (order.status === 'session' && unknown)) && <Alert className="live-notice" role="status"><TriangleAlert aria-hidden="true" /><AlertTitle>自动查单已暂停</AlertTitle><AlertDescription>请稍后点击「刷新进度」核对充值结果，无需再次付款。</AlertDescription></Alert>}
      <CheckoutStageTransition stage={canSubmit ? 'input' : order.status === 'processing' && !unknown ? 'processing' : 'other'}>{stage => <>
      {stage === 'input' && <>
        {unknown && busy !== 'submit' ? <Alert className="live-notice" role="status"><TriangleAlert aria-hidden="true" /><AlertTitle>提交待确认</AlertTitle><AlertDescription>{submitFailure && <>{submitFailure}<br /></>}充值服务尚未确认收到本次提交，暂不能确认已开始充值。先刷新查询；仍未确认时，{saved?.canReuse ? '可以使用原资料核对同一次提交。' : '粘贴原 Session 核对同一次提交。'}请勿重新付款。</AlertDescription></Alert>
          : failed && busy !== 'submit' ? <Alert className="live-notice" role="status"><TriangleAlert aria-hidden="true" /><AlertTitle>{failureTitle}</AlertTitle><AlertDescription>{info.message ?? '请获取新的 Session 后重试。'}{info.failureCode !== 'account_has_subscription' && ' 本订单无需重复付款。'}</AlertDescription></Alert>
          : <PaymentConfirmed>付款已确认，请连接要充值的账号。</PaymentConfirmed>}
        {saved && <section className="live-saved-credential" aria-label="原资料重试">
          <p>{unknown
            ? '上次提交的资料已加密保存，只能核对同一次提交。'
            : !saved.canReuse
              ? '保存的资料已不可用，请在本订单提交新的 Session。'
              : '上次提交的资料已加密保存。使用原资料重试本订单，无需再次付款。'}
          {info.accountEmailMasked && <> 账号 <strong>{info.accountEmailMasked}</strong>。</>}</p>
          {saved.canReuse && <div className="live-saved-actions">
            <AsyncButton className="primary-action" loading={busy === 'retry-saved'} pendingLabel="正在核对原资料" disabled={Boolean(busy)} onClick={() => void run('retry-saved')}>
              <RefreshCw size={15} aria-hidden="true" />{unknown ? '核对原提交' : '使用原资料重试'}
            </AsyncButton>
            <Button variant="outline" disabled={Boolean(busy)} aria-expanded={showReplacement} onClick={() => setShowReplacement(shown => !shown)}>
              {showReplacement ? '收起 Session 表单' : unknown ? '手动粘贴原 Session' : '更换 Session 后重试'}
            </Button>
          </div>}
        </section>}
        {(!saved?.canReuse || showReplacement) && <LiveSessionForm
          session={session} confirmed={confirmed} touched={touched} busy={busy} precheckRequired={info.precheckRequired} precheck={precheck} retryMode={info.retryMode} retryKey={info.retryKey} failed={failed}
          retention={retentionAvailable ? { checked: retainCredential, onChange: setRetainCredential } : undefined}
          onSessionChange={value => { setRetainCredential(false); setSession(value); setConfirmed(false); setTouched(false); setPrecheck(null) }}
          onConfirmChange={setConfirmed} onTouch={() => setTouched(true)} onSubmit={() => void run('submit')} />}
      </>}

      {stage === 'processing' && <LiveRechargeProcessing message={info.message} progressStage={info.progressStage} progressUpdatedAt={info.progressUpdatedAt} rechargeStatus={info.rechargeStatus} syncError={!info.pollStop && Boolean(info.syncError || failure || error)} />}
      </>}</CheckoutStageTransition>
      {order.status === 'success' && <LiveRechargeSuccess adjustment={adjustment} credits={isCodexCreditsPlan(order.plan)} accountEmailMasked={info.accountEmailMasked} finishedAt={info.finishedAt} supportContacts={order.supportContacts} partnerName={order.partnerName} platformWechat={platformWechat} supportsWarranty={order.supportsWarranty} onOrders={onOrders} />}
      {order.status === 'cancelled' && (info.paymentExpired ? <PaymentMessage state="expired" title="订单已过期">付款有效期已结束，请重新下单。若已付款，请先核对付款结果，勿重复支付。</PaymentMessage> : <PaymentMessage state="closed" title="订单已关闭">此订单不再接受付款。</PaymentMessage>)}
      {order.status === 'failed' && !info.canSubmit && <div className="result-body"><div className="result-icon warning"><TriangleAlert size={30} /></div><h3>{failureTitle}</h3><p>{info.message ?? '请联系客服核对。'}</p></div>}
      {!info.canSubmit && !review && info.message && !['failed', 'success'].includes(order.status) && <Alert className="live-notice" role="status"><TriangleAlert aria-hidden="true" /><AlertDescription>{info.message}</AlertDescription></Alert>}
    </>}
    {info.savedCredential && <section className="live-saved-credential" aria-label="管理已存资料">
      <p>本站为本订单加密保存了重试资料，到期日为 {new Date(info.savedCredential.retainUntil).toLocaleDateString('zh-CN')}。<a href="/privacy" target="_blank" rel="noreferrer">隐私政策</a></p>
      {confirmRemoval === info.savedCredential.attemptId ? <>
        {removeError && <p role="alert">{removeError}</p>}
        <p>确认删除本站保存的重试副本？删除后无法恢复，不能再用该副本重试。订单、付款和正在处理的任务不变，删除不会撤回已发给履约方的请求。</p>
        <div className="live-saved-actions">
          <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => setConfirmRemoval(null)}>取消</Button>
          <Button type="button" disabled={Boolean(busy)} onClick={() => void forgetSaved()}>{busy === 'forget-saved' ? '正在删除…' : '确认删除'}</Button>
        </div>
      </> : <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => { setRemoveError(''); setConfirmRemoval(info.savedCredential!.attemptId) }}>删除已存资料</Button>}
    </section>}
    {removed && !info.savedCredential && <p role="status">本站保存的重试副本已删除，订单仍可查询。</p>}
    {requestError && <div className="live-request-error" role="alert"><p>{requestError}</p></div>}
    {order.status !== 'success' && (order.status !== 'cancelled' || info.paymentExpired) && (refreshTarget ? createPortal(refresh, refreshTarget) : <div className="live-sync">{refresh}</div>)}
  </div>
}
