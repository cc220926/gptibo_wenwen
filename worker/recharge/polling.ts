import type { Env } from '../platform.ts'

export type ReadIntent = 'auto' | 'manual' | 'event' | 'operation'
type Hints = { poll_stop?: unknown; poll_after?: unknown; retry_after?: unknown; retryable?: unknown }
export type SupplierEnvelope<T> = {
  data?: T
  error?: Hints & { code?: unknown; request_id?: unknown; existing_refund_id?: unknown }
  meta?: Hints
}

function seconds(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}
function headerDelay(value: string | null) {
  if (!value) return 0
  return seconds(/^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000))
}

// A stop disables the current automatic poll indefinitely. A delay is the
// earliest time a distinct, authorized follow-up may read this resource.
export function pollHints(response: Response, result: SupplierEnvelope<unknown> | null) {
  const data = result?.data && typeof result.data === 'object' && !Array.isArray(result.data) ? result.data as Hints : undefined
  const hints = [result?.error, result?.meta, data]
  const header = response.headers.get('X-Poll-Stop')?.toLowerCase()
  const stop = header === 'true' || hints.some(v => v?.poll_stop === true)
  const resume = header === 'false' || hints.some(v => v?.poll_stop === false)
  const delay = Math.max(
    headerDelay(response.headers.get('X-Poll-After')), headerDelay(response.headers.get('Retry-After')),
    ...hints.map(v => Math.max(seconds(v?.poll_after), seconds(v?.retry_after))),
  )
  const noRetry = result?.error?.retryable === false || result?.meta?.retryable === false
  const wait = Math.max(response.status === 429 ? 5 : 0, delay || (stop ? 300 : 0))
  return { stop, resume, noRetry, wait }
}

export function readWindow(env: Env, account: string, resource: string) {
  return env.INTEREST_DB.prepare('SELECT next_allowed_at,poll_stop,verified_at FROM recharge_api_reads WHERE account=? AND resource=?')
    .bind(account, resource).first<{ next_allowed_at: number; poll_stop: number; verified_at: number | null }>()
}

export async function saveWindow(env: Env, account: string, resource: string, stop: boolean, wait: number) {
  await env.INTEREST_DB.prepare(`INSERT INTO recharge_api_reads(account,resource,next_allowed_at,poll_stop) VALUES (?,?,?,?)
    ON CONFLICT(account,resource) DO UPDATE SET next_allowed_at=MAX(next_allowed_at,excluded.next_allowed_at),poll_stop=excluded.poll_stop,verified_at=NULL`)
    .bind(account, resource, Math.min(Number.MAX_SAFE_INTEGER, Date.now() + wait * 1000), stop ? 1 : 0).run()
}

export function resourceId(value: unknown) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null
}

// POST can open a new check of its own order. Timing hints on a refund or
// redemption apply to that new resource, not to its parent order. Retrieving
// a payment code does not change order state and must not clear a stop.
export async function afterBusinessWrite(env: Env, account: string, path: string, body: string, data: Record<string, unknown>, stop: boolean, wait: number) {
  const order = resourceId(data.order_id)
  if (!order) return
  let target = '/orders/' + order
  if (path !== '/orders') {
    const redemption = path === '/redemptions'
    if (redemption || path === '/refund-applications') {
      try { if (JSON.parse(body)?.order_id !== order) return } catch { return }
    } else if (path !== target + '/refunds') return
    const id = resourceId(redemption ? data.redemption_id : data.refund_id)
    if (!id) return
    await env.INTEREST_DB.prepare('DELETE FROM recharge_api_reads WHERE account=? AND resource=?').bind(account, target).run()
    target = (redemption ? '/redemptions/' : '/refunds/') + id
  }
  await env.INTEREST_DB.prepare('DELETE FROM recharge_api_reads WHERE account=? AND resource=?').bind(account, target).run()
  if (stop || wait) await saveWindow(env, account, target, stop, wait)
}
