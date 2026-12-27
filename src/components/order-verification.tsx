import '@/styles/order-verification.css'
import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { api } from '@/lib/api'

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}
declare global { interface Window { turnstile?: Turnstile } }

function fetchTurnstileScript() {
  const controller = new AbortController()
  const promise = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    function finish(client?: Turnstile) {
      clearTimeout(timer)
      controller.signal.removeEventListener('abort', fail)
      script.onload = script.onerror = null
      if (client) resolve(client)
      else {
        script.remove()
        reject(new Error('verification unavailable'))
      }
    }
    const fail = () => finish()
    const timer = setTimeout(fail, 15000)
    script.onload = () => finish(window.turnstile)
    script.onerror = fail
    controller.signal.addEventListener('abort', fail, { once: true })
    document.head.appendChild(script)
  })
  return { promise, controller, consumers: 0 }
}

let pendingScript: ReturnType<typeof fetchTurnstileScript> | undefined
async function loadTurnstile(signal: AbortSignal) {
  if (window.turnstile) return window.turnstile
  const load = pendingScript ??= fetchTurnstileScript()
  load.consumers++
  const release = () => {
    if (--load.consumers === 0 && pendingScript === load) {
      pendingScript = undefined
      load.controller.abort()
    }
  }
  signal.addEventListener('abort', release, { once: true })
  try { return await load.promise }
  finally {
    if (pendingScript === load) pendingScript = undefined
    signal.removeEventListener('abort', release)
    if (!signal.aborted) release()
  }
}

type Phase = 'loading' | 'verifying' | 'interactive' | 'passed' | 'expired' | 'error'
const verificationHelp: Record<Phase, string> = {
  loading: '正在加载安全验证…',
  verifying: '正在验证，请稍候。',
  interactive: '请勾选「请验证您是真人」后继续。',
  passed: '验证已通过，可以继续。',
  expired: '验证已过期，请点「重新验证」。',
  error: '验证未通过，请点「重新验证」。若仍失败，可以换网络或浏览器再试。',
}
const slowVerificationMs = 8000

// Read public configuration at checkout time so API enforcement and widget keys agree.
export function OrderVerification({ onChange, action = "order_create", label = "安全验证" }: { action?: string; label?: string; onChange: (value: { ready: boolean; token: string }) => void }) {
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
    const update = (phase: Phase, message?: string) => {
      if (abort.signal.aborted || currentPhase === 'error' || currentPhase === 'expired') return false
      if (phase !== 'verifying') {
        clearTimeout(wait)
        setSlow(false)
      } else if (currentPhase === 'interactive') wait = startWait()
      currentPhase = phase
      setStatus({ phase, message })
      return true
    }
    const reject = (phase: 'error' | 'expired', message?: string) => {
      if (update(phase, message)) onChange({ ready: false, token: '' })
    }
    onChange({ ready: false, token: '' })
    void api<{ enabled: boolean; siteKey?: string; purpose?: string }>('/api/orders/verification' + (action === 'order_create' ? '' : '?purpose=auth'), undefined, abort.signal).then(async config => {
      if (abort.signal.aborted) return
      if (config.enabled === false || (action !== "order_create" && config.purpose !== "auth")) {
        update('passed')
        setEnabled(false)
        onChange({ ready: true, token: '' })
        return
      }
      if (config.enabled !== true || !config.siteKey) throw new Error('missing site key')
      client = await loadTurnstile(abort.signal)
      if (abort.signal.aborted || !container.current) return
      update('verifying')
      widget = client.render(container.current, {
        sitekey: config.siteKey, action, theme: 'auto', size: container.current.clientWidth < 300 ? 'compact' : 'flexible', language: 'zh-cn',
        'response-field': false, retry: 'never', 'refresh-expired': 'manual', 'refresh-timeout': 'manual',
        'before-interactive-callback': () => { if (currentPhase === 'verifying') update('interactive') },
        'after-interactive-callback': () => { if (currentPhase === 'interactive') update('verifying') },
        callback: (token: string) => { if (update('passed')) onChange({ ready: true, token }) },
        'expired-callback': () => reject('expired'),
        'error-callback': () => reject('error'),
        'timeout-callback': () => reject('error', '验证已超时，请点「重新验证」。'),
        'unsupported-callback': () => reject('error', '当前浏览器无法完成验证。请换浏览器打开后再试。'),
      })
    }).catch(() => reject('error', '验证暂时无法加载。请检查网络，再点「重新验证」。'))
    return () => {
      abort.abort()
      clearTimeout(wait)
      if (widget !== undefined) client?.remove(widget)
    }
  }, [retry, onChange, action])
  const retryVerification = () => {
    attempt.current?.abort()
    onChange({ ready: false, token: '' })
    setStatus({ phase: 'loading' })
    setSlow(false)
    setRetry(value => value + 1)
  }
  const { phase, message } = status
  const failed = phase === 'error' || phase === 'expired'
  return <div className="order-verification" hidden={!enabled} role="group" aria-label={label}>
    <div className="order-verification-heading">
      <span>{label}</span>
      {(slow || failed) && <button className="order-verification-retry" type="button" onClick={retryVerification}><RotateCw size={14} aria-hidden="true" />重新验证</button>}
    </div>
    <p className="order-verification-status" data-error={failed || undefined} role={failed ? 'alert' : 'status'}>
      {slow ? '验证等待时间较长。可以继续等候，或点「重新验证」再试。' : message ?? verificationHelp[phase]}
    </p>
    <div className="order-verification-body" data-phase={phase}>
      <div className="order-verification-widget" ref={container} />
    </div>
  </div>
}
