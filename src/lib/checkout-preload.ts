import { api } from './api'

export type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}
declare global { interface Window { turnstile?: Turnstile } }

// Removing an in-flight script cannot prevent its execution. Share the download
// and its original deadline across retries, dialog remounts and other widgets.
export type Download<T> = { ready: Promise<T>; startedAt: number }
let pendingScript: Download<Turnstile> | undefined
export function loadTurnstileScript() {
  if (pendingScript) return pendingScript
  const ready = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    function finish(client?: Turnstile) {
      pendingScript = undefined
      script.onload = script.onerror = null
      if (client) resolve(client)
      else {
        script.remove()
        reject(new Error('verification unavailable'))
      }
    }
    script.onload = () => finish(window.turnstile)
    script.onerror = () => finish()
    document.head.appendChild(script)
  })
  pendingScript = { ready, startedAt: Date.now() }
  return pendingScript
}

// A repeated Vite import can skip a failed stylesheet. Share the entire
// result so checkout can offer a reload if either JS or CSS failed to load.
let altchaModule: Download<typeof import('./altcha')> | undefined
export function loadAltcha() {
  return altchaModule ??= { ready: import('./altcha'), startedAt: Date.now() }
}

type VerificationConfig = { enabled: boolean; provider?: string; siteKey?: string; purpose?: string }
const configPath = '/api/orders/verification'
// The hint only selects resources to warm. Checkout always reads the current
// provider and site key, including after a switch or a failed preload.
export async function preloadVerification(signal: AbortSignal) {
  const config = await api<VerificationConfig>(configPath + '?preload=1', undefined, signal)
  if (signal.aborted || config.enabled !== true) return
  if (config.provider === 'altcha' && config.purpose === 'order_create') {
    await loadAltcha().ready
  } else if ((!config.provider || config.provider === 'turnstile') && config.siteKey && !window.turnstile) {
    await loadTurnstileScript().ready
  }
}

export function readVerificationConfig(action: string, signal: AbortSignal) {
  const path = action === 'order_create' ? configPath : configPath + '?purpose=auth'
  return api<VerificationConfig>(path, undefined, signal)
}
