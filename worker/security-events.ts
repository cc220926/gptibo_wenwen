import type { Env } from './platform.ts'

// Only whole, known routes may be retained. In particular, do not log an
// arbitrary /admin path or classify order, payment or fulfillment requests.
const auditChanges = new Set([
  '/api/admin/branding', '/api/admin/announcement', '/api/admin/support-contacts',
  '/api/admin/product-visibility', '/api/admin/marketing-metric',
  '/api/admin/partners', '/api/admin/partners/default-prices',
])
const auditReads = new Set([
  '/api/admin/overview', '/api/admin/audit', '/api/admin/security',
  '/api/admin/search-report', '/api/admin/visitors', '/api/admin/interest',
  '/api/admin/plans', '/api/admin/partners/ranking', '/api/admin/branding/logo',
  '/api/admin/ops-notifications',
])

function classify(path: string, method: string, status: number) {
  if (method !== 'GET' && method !== 'POST') return
  const login = method === 'POST' && (path === '/api/admin/login' || path === '/api/partner/auth/verify')
  const code = method === 'POST' && (path === '/api/admin/login/email-code' || path === '/api/partner/auth/send')
  const poll = method === 'GET' && (path === '/api/admin/session' || path === '/api/partner/auth/session')
  let route = path
  let change = auditChanges.has(path)
  if (!login && !code && !poll && !change && !auditReads.has(path)) {
    if (/^\/api\/admin\/plans\/[a-z0-9-]+$/.test(path)) route = '/api/admin/plans/:id'
    else if (/^\/api\/admin\/partners\/[a-f0-9-]{36}$/.test(path)) route = '/api/admin/partners/:id'
    else if (/^\/api\/admin\/partners\/[a-f0-9-]{36}\/invitation$/.test(path)) route = '/api/admin/partners/:id/invitation'
    else return
    change = true
  }
  if (status >= 500) return { route, kind: 'failure', role: 'unknown' }
  if (status === 429) return { route, kind: 'limited', role: 'unknown' }
  if (poll) return
  const success = status >= 200 && status < 300
  if (login) return { route, kind: 'login', role: !success ? 'guest' : path === '/api/admin/login' ? 'admin' : 'partner' }
  if (status === 401 || status === 403 || (code && status >= 400)) return { route, kind: 'denied', role: 'guest' }
  if (change && method === 'POST' && success) return { route, kind: 'change', role: 'admin' }
}

async function sourceTag(secret: string | undefined, ip: string | null) {
  // Never fall back to an unkeyed IP digest.
  if (!secret || secret.length < 32 || !ip) return '0000000000000000'
  const text = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, text.encode('security-events:source:v1:' + ip))
  return Array.from(new Uint8Array(mac, 0, 8), byte => byte.toString(16).padStart(2, '0')).join('')
}

// Best effort per-isolate sampling, independent of request rate limiting.
// Successful login and change records never compete for this budget.
let auditMinute = -1
let auditWrites = 0
const sourceCounts = new Map<string, number>()
function sampleFailure(source: string, now: number) {
  const current = Math.floor(now / 60000)
  if (current > auditMinute) {
    auditMinute = current
    auditWrites = 0
    sourceCounts.clear()
  }
  const count = sourceCounts.get(source) ?? 0
  if (auditWrites >= 120 || count >= 30) return false
  auditWrites++
  sourceCounts.set(source, count + 1)
  return true
}

const auditWindowMs = 15 * 60000
async function recordSecurityEvent(env: Env, event: NonNullable<ReturnType<typeof classify>>, ip: string | null, method: string, status: number) {
  const now = Date.now()
  const source = await sourceTag(env.PARTNER_AUTH_SECRET, ip)
  if (status >= 400 && !sampleFailure(source, now)) return
  await env.INTEREST_DB.prepare(`INSERT INTO security_events(id,window_start,last_at,kind,source,route,method,status,role)
    VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(window_start,kind,source,route,method,status,role)
    DO UPDATE SET hits=hits+1,last_at=MAX(last_at,excluded.last_at)`)
    .bind(crypto.randomUUID(), now - now % auditWindowMs, now, event.kind, source, event.route, method, status, event.role).run()
}

export function scheduleSecurityEvent(request: Request, response: Response, env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): void {
  if (!ctx) return
  try {
    const { method } = request
    const { status } = response
    const event = classify(new URL(request.url).pathname, method, status)
    if (event) ctx.waitUntil(recordSecurityEvent(env, event, request.headers.get('CF-Connecting-IP'), method, status).catch(() => undefined))
  } catch { /* Audit availability must not change the application response. */ }
}
