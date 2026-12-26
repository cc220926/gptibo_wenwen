import { ApiError, type Env } from './platform.ts'
import { maxSecurityAttempts, securityAlertLifetimeMs, securityEmailReady } from './security-alerts.ts'

const retentionDays = 30
const reportDayMs = 86400000
const kinds = new Set(['login', 'denied', 'limited', 'change', 'failure'])
type AuditRow = {
  id: string; last_at: number; kind: string; source: string; role: string
  route: string; method: string; status: number; hits: number
}

// Called only after requireAdmin. Never query sessions, credentials or order records.
export async function securityReport(env: Env, url: URL) {
  const days = url.searchParams.get('days') ?? '7'
  const kind = url.searchParams.get('kind')
  const source = url.searchParams.get('source')
  if (!['1', '7', '30'].includes(days) || (kind !== null && !kinds.has(kind)) ||
      (source !== null && !/^[0-9a-f]{16}$/.test(source))) {
    throw new ApiError('请选择有效的时间、事件类型或来源标识。')
  }
  const now = Date.now()
  const args: (number | string)[] = [now - Number(days) * reportDayMs]
  let filter = 'last_at >= ?'
  if (kind) { filter += ' AND kind=?'; args.push(kind) }
  if (source) { filter += ' AND source=?'; args.push(source) }
  const db = env.INTEREST_DB
  const [rows, stats] = await Promise.all([
    db.prepare(`SELECT id,last_at,kind,source,role,route,method,status,hits FROM security_events
      WHERE ${filter} ORDER BY last_at DESC,id DESC LIMIT 200`).bind(...args).all<AuditRow>(),
    db.prepare(`SELECT MAX(sent_at) AS lastSent,
      COUNT(CASE WHEN sent_at IS NULL AND attempts < ? AND window_start >= ? THEN 1 END) AS pending,
      COUNT(CASE WHEN sent_at IS NULL AND (attempts >= ? OR window_start < ?) THEN 1 END) AS failed
      FROM security_alerts WHERE window_start >= ?`)
      .bind(maxSecurityAttempts, now - securityAlertLifetimeMs, maxSecurityAttempts, now - securityAlertLifetimeMs, now - retentionDays * reportDayMs)
      .first<{ lastSent: number | null; pending: number; failed: number }>(),
  ])
  return {
    enabled: true, retentionDays,
    alerts: { enabled: securityEmailReady(env), pending: stats?.pending ?? 0, failed: stats?.failed ?? 0, lastSent: stats?.lastSent ?? null },
    events: rows.results.map(({ id, last_at, kind, source, role, route, method, status, hits }) => ({
      id, time: new Date(last_at).toISOString(), kind, ip: source, role, route, method, status, count: hits,
    })),
  }
}
