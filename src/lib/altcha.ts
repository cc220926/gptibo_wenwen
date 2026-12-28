import 'altcha/external'
import 'altcha/altcha.css'
import 'altcha/i18n/zh-cn'
import Pbkdf2Worker from 'altcha/workers/pbkdf2?worker'
import { api, RequestError } from './api'
import { initializeClient, refreshClient } from './order-client'

// Serve the worker as a separate same-origin asset, without a blob: CSP exception.
$altcha.algorithms.set('PBKDF2/SHA-256', () => new Pbkdf2Worker())

export async function mountAltcha(
  container: HTMLElement,
  signal: AbortSignal,
  passed: (payload: string) => void,
  reject: (phase: 'error' | 'expired', message?: string) => void,
  onStart: () => void,
) {
  const client = initializeClient()
  await client
  let challenge: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) return
    try {
      challenge = await api('/api/orders/verification?challenge=altcha', undefined, signal)
      break
    } catch (error) {
      if (signal.aborted) return
      if (!(error instanceof RequestError) || error.status !== 401) throw error
      if (attempt === 1) return reject('error', '请启用本站 Cookie，再点「重新验证」。')
      await refreshClient(client)
    }
  }
  if (signal.aborted) return

  const widget = document.createElement('altcha-widget')
  // A reset inside the widget can cancel its own computation. Keep the
  // outer attempt alive to receive that state change and invalidate the proof.
  const computation = new AbortController()
  widget.configuration = JSON.stringify({
    challenge, workers: 2, timeout: 30000, humanInteractionSignature: false,
    language: document.documentElement.lang.startsWith('en') ? 'en' : 'zh-cn',
  })
  widget.addEventListener('load', () => {
    onStart()
    void widget.verify({ controller: computation }).catch(() => reject('error'))
  }, { signal, once: true })
  widget.addEventListener('statechange', event => {
    const { state, payload } = (event as CustomEvent<{ state: string; payload?: string }>).detail
    if (state === 'verified' && typeof payload === 'string' && payload) passed(payload)
    else if (state === 'expired') reject('expired')
    else if (state !== 'verifying') reject('error')
  }, { signal })
  signal.addEventListener('abort', () => {
    computation.abort()
    widget.remove()
  }, { once: true })
  container.appendChild(widget)
}
