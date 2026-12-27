import '@/styles/order-verification.css'
import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { loadAltcha, loadTurnstileScript, readVerificationConfig, type Download, type Turnstile } from '@/lib/checkout-preload'
import type { VerificationState } from '@/lib/order-client'

type Phase = 'loading' | 'downloading' | 'stalled' | 'verifying' | 'interactive' | 'passed' | 'expired' | 'error'
const verificationHelp: Record<Phase, string> = {
  loading: '正在加载安全验证…',
  downloading: '正在加载安全验证…',
  stalled: '验证加载超时。可继续等候，或刷新页面重试。刷新后需重新填写表单。',
  verifying: '正在验证，请稍候。',
  interactive: '请勾选「请验证您是真人」后继续。',
  passed: '验证已通过，可以继续。',
  expired: '验证已过期，请点「重新验证」。',
  error: '验证未通过，请点「重新验证」。若仍失败，可以换网络或浏览器再试。',
}
const slowVerificationMs = 8000
const scriptTimeoutMs = 15000

function slowHelp(phase: Phase) {
  if (phase === 'downloading') return '验证服务加载较慢，请稍候。超时后可刷新页面重试。'
  if (phase === 'interactive') return '请勾选「请验证您是真人」。若无法勾选或没有反应，请点「重新验证」。'
  return '验证等待时间较长。可以继续等候，或点「重新验证」再试。'
}

export function OrderVerification({ onChange, action = "order_create", label = "安全验证" }: { action?: string; label?: string; onChange: (value: VerificationState) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const attempt = useRef<AbortController>(null)
  const [enabled, setEnabled] = useState(true)
  const [status, setStatus] = useState<{ phase: Phase; message?: string }>({ phase: 'loading' })
  const [slow, setSlow] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    attempt.current = abort
    let widget: string | undefined
    let client: Turnstile | undefined
    let currentPhase: Phase = 'loading'
    const startWait = () => window.setTimeout(() => {
      if (!abort.signal.aborted) setSlow(true)
    }, slowVerificationMs)
    let wait = startWait()
    let downloadTimeout: number | undefined
    const update = (phase: Phase, message?: string) => {
      if (abort.signal.aborted || currentPhase === 'error' || currentPhase === 'expired') return false
      clearTimeout(downloadTimeout)
      // Config, SDK and initial verification share a wait. User interaction
      // and the check after it each get their own chance to complete.
      const continuesWait = phase === 'downloading' ||
        (phase === 'verifying' && (currentPhase === 'loading' || currentPhase === 'downloading'))
      if (!continuesWait) {
        clearTimeout(wait)
        setSlow(false)
        if (phase === 'interactive' || phase === 'verifying') wait = startWait()
      }
      currentPhase = phase
      setStatus({ phase, message })
      return true
    }
    // Offer a reload without abandoning an in-flight script that can still arrive.
    const waitForDownload = <T,>({ ready, startedAt }: Download<T>) => {
      update('downloading')
      const remaining = startedAt + scriptTimeoutMs - Date.now()
      downloadTimeout = window.setTimeout(() => update('stalled'), Math.max(0, remaining))
      return ready
    }
    const reject = (phase: 'error' | 'expired', message?: string) => {
      if (update(phase, message)) onChange({ ready: false })
    }
    onChange({ ready: false })
    void readVerificationConfig(action, abort.signal).then(async config => {
      if (abort.signal.aborted) return
      if (config.enabled === false || (action !== "order_create" && config.purpose !== "auth")) {
        update('passed')
        setEnabled(false)
        onChange({ ready: true })
        return
      }
      if (config.enabled !== true) throw new Error('missing verification config')
      if (config.provider === 'altcha' && action === 'order_create' && config.purpose === action) {
        // An older open tab can refer to assets removed by a newer release.
        const module = await waitForDownload(loadAltcha()).catch(() => {
          update('stalled', '验证组件加载失败，请刷新页面重试。刷新后需重新填写表单。')
        })
        if (!module || abort.signal.aborted || !container.current) return
        update('verifying')
        return module.mountAltcha(container.current, abort.signal, altcha => {
          if (update('passed')) onChange({ ready: true, proof: { altcha } })
        }, reject)
      }
      // Existing Workers and Go configurations omit the Turnstile provider name.
      if ((config.provider && config.provider !== 'turnstile') || !config.siteKey) throw new Error('invalid verification config')
      client = window.turnstile ?? await waitForDownload(loadTurnstileScript())
      if (abort.signal.aborted || !container.current) return
      update('verifying')
      widget = client.render(container.current, {
        sitekey: config.siteKey, action, theme: 'auto', size: container.current.clientWidth < 300 ? 'compact' : 'flexible', language: 'zh-cn',
        'response-field': false, retry: 'never', 'refresh-expired': 'never', 'refresh-timeout': 'never',
        'before-interactive-callback': () => { if (currentPhase === 'verifying') update('interactive') },
        'after-interactive-callback': () => { if (currentPhase === 'interactive') update('verifying') },
        callback: (token: string) => { if (update('passed')) onChange({ ready: true, proof: { turnstileToken: token } }) },
        'expired-callback': () => reject('expired'),
        'error-callback': () => reject('error'),
        'timeout-callback': () => reject('error', '验证已超时，请点「重新验证」。'),
        'unsupported-callback': () => reject('error', '当前浏览器无法完成验证。请换浏览器打开后再试。'),
      })
    }).catch(() => reject('error', '验证暂时无法加载。请检查网络，再点「重新验证」。'))
    return () => {
      abort.abort()
      clearTimeout(wait)
      clearTimeout(downloadTimeout)
      if (widget !== undefined) client?.remove(widget)
    }
  }, [retry, onChange, action])
  const retryVerification = () => {
    attempt.current?.abort()
    onChange({ ready: false })
    setStatus({ phase: 'loading' })
    setSlow(false)
    setRetry(value => value + 1)
  }
  const { phase, message } = status
  const failed = phase === 'error' || phase === 'expired'
  const canRetry = failed || (slow && phase !== 'downloading')
  const stalled = phase === 'stalled'
  return <div className="order-verification" hidden={!enabled} role="group" aria-label={label}>
    <div className="order-verification-heading">
      <span>{label}</span>
      {(canRetry || stalled) && <button className="order-verification-retry" type="button" onClick={stalled ? () => window.location.reload() : retryVerification}><RotateCw size={14} aria-hidden="true" />{stalled ? '刷新页面' : '重新验证'}</button>}
    </div>
    <p className="order-verification-status" data-slow={slow || undefined} data-error={failed || stalled || undefined} role={failed || stalled ? 'alert' : 'status'}>
      {slow ? slowHelp(phase) : message ?? verificationHelp[phase]}
    </p>
    <div className="order-verification-body" data-phase={phase} hidden={failed}>
      <div className="order-verification-widget" ref={container} />
    </div>
  </div>
}
