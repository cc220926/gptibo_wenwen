import { PAYMENT_WINDOW_MS } from '../../shared/payment-window.ts'
import { RequestError } from './api.ts'

type Purchase = {
  shop?: string; plan: string; priceCents: number; email: string; username?: string
  paymentMethod?: string; feeBps?: number; couponCode?: string; supportsWarranty: boolean
}
type Attempt = { digest: string; key: string; expires: number }
const pendingOrdersStore = 'ymx-pending-orders-v1'

// Keep just an opaque purchase fingerprint and an idempotency key. Verification
// proofs, preflight tokens and recharge credentials never enter this store.
async function fingerprint(purchase: Purchase) {
  const identity = JSON.stringify([
    purchase.shop, purchase.plan, purchase.priceCents, purchase.email.trim().toLowerCase(),
    purchase.username, purchase.paymentMethod, purchase.feeBps, purchase.couponCode, purchase.supportsWarranty,
  ])
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
    return { digest: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join(''), shared: true }
  } catch { return { digest: identity, shared: false } }
}

function readAttempts(now: number): Attempt[] {
  const raw = localStorage.getItem(pendingOrdersStore)
  let value: unknown
  try { value = JSON.parse(raw ?? '[]') } catch { return [] }
  return Array.isArray(value) ? value.filter(a => a && typeof a.key === 'string' && /^[a-f0-9-]{36}$/.test(a.key)
    && typeof a.digest === 'string' && /^[a-f0-9]{64}$/.test(a.digest)
    && Number.isSafeInteger(a.expires) && a.expires > now && a.expires <= now + PAYMENT_WINDOW_MS) : []
}

// Serialize only the short read/modify/write across tabs, never the network call.
async function updateAttempts(change: (active: Attempt[]) => Attempt[]) {
  const update = () => {
    const next = change(readAttempts(Date.now()))
    if (next.length) localStorage.setItem(pendingOrdersStore, JSON.stringify(next.slice(-16)))
    else localStorage.removeItem(pendingOrdersStore)
  }
  // Reject through a promise even when localStorage throws synchronously.
  // Otherwise some Web Locks implementations leave the next caller waiting.
  if (navigator.locks) await navigator.locks.request(pendingOrdersStore, async () => update())
  else update()
}

export function orderRequests() {
  let fallback: { attempt: Attempt; persisted: boolean } | undefined
  return async function request<T extends { order: { id: string } }>(purchase: Purchase, send: (key: string) => Promise<T>) {
    const { digest, shared } = await fingerprint(purchase)
    const now = Date.now()
    const previous = fallback?.attempt.digest === digest && fallback.attempt.expires > now ? fallback : undefined
    const fresh = { digest, key: crypto.randomUUID(), expires: now + PAYMENT_WINDOW_MS }
    let attempt: Attempt = previous?.attempt ?? fresh
    let persisted = false
    // Reserve before dispatch so a reload during the request can recover it.
    if (shared) {
      try {
        await updateAttempts(active => {
          const pending = active.find(a => a.digest === digest)
          // Another tab may have already received and released this order.
          if (pending) attempt = pending
          else if (previous?.persisted) attempt = fresh
          return pending ? active : [...active, attempt]
        })
        persisted = true
      } catch { /* Keep this tab's key when storage is unavailable. */ }
    }
    fallback = { attempt, persisted }
    let resolved = false
    try {
      const result = await send(attempt.key)
      if (!result?.order?.id) throw new RequestError('服务返回异常，请稍后重试。', 503)
      resolved = true
      return result
    } catch (error) {
      resolved = error instanceof RequestError && error.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status)
      throw error
    } finally {
      if (resolved) {
        fallback = undefined
        if (shared) {
          try { await updateAttempts(active => active.filter(a => a.key !== attempt.key)) }
          catch { /* Storage failures must not turn a confirmed order into an error. */ }
        }
      }
    }
  }
}
