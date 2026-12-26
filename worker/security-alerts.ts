import { adminLoginEmail } from './admin-auth.ts'
import { deliver } from './ops-notifications.ts'
import type { Env } from './platform.ts'

const windowMs = 15 * 60_000
const retentionMs = 30 * 24 * 60 * 60_000
export const maxSecurityAttempts = 5
export const securityAlertLifetimeMs = 6 * 60 * 60_000

export function securityEmailReady(env: Env): boolean {
  if (env.SECURITY_ALERT_EMAIL_ENABLED !== 'true' || !env.RESEND_API_KEY || /\s/.test(env.RESEND_API_KEY)) return false
  const from = env.RESEND_FROM ?? ''
  if (!from || /[\r\n]/.test(from)) return false
  const sender = from.trim().match(/^[^<>]*<([^<>]+)>$/)?.[1] ?? from.trim()
  const mailbox = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/
  try { return mailbox.test(sender) && mailbox.test(adminLoginEmail(env)) } catch { return false }
}

// Use fixed, complete time ranges even when a retry crosses midnight.
const beijing = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')
type Alert = { window_start: number; event_count: number; attempts: number }

export async function runSecurityAlerts(env: Env, now: number) {
  const db = env.INTEREST_DB
  const cutoff = now - retentionMs
  // Keep retention independent of email configuration and bound cleanup work per tick.
  await db.batch([
    db.prepare('DELETE FROM security_events WHERE id IN (SELECT id FROM security_events WHERE last_at < ? ORDER BY last_at LIMIT 1000)').bind(cutoff),
    db.prepare('DELETE FROM security_alerts WHERE window_start < ?').bind(cutoff),
  ])
  if (!securityEmailReady(env)) return

  // Discover only the last two closed windows. Freeze the count on first discovery
  // so late events cannot change the email behind the same provider idempotency key.
  const end = Math.floor(now / windowMs) * windowMs
  await db.prepare(`INSERT OR IGNORE INTO security_alerts(window_start, event_count)
    SELECT window_start, SUM(hits) FROM security_events
    WHERE window_start >= ? AND window_start < ?
      AND (kind IN ('denied','limited','failure') OR (kind='login' AND status BETWEEN 400 AND 499))
    GROUP BY window_start
    HAVING SUM(CASE WHEN kind='failure' THEN 0 ELSE hits END) >= 10
        OR SUM(CASE WHEN kind='failure' THEN hits ELSE 0 END) >= 5`)
    .bind(end - 2 * windowMs, end).run()

  // Claim at most one email atomically. Schedule the next attempt before delivery
  // so a stalled or interrupted sender backs off just like a rejected send.
  const alert = await db.prepare(`UPDATE security_alerts
    SET attempts=attempts+1, retry_at=? + 300000 * (1 << attempts)
    WHERE window_start=(SELECT window_start FROM security_alerts
      WHERE sent_at IS NULL AND attempts < ? AND retry_at <= ? AND window_start >= ? AND window_start < ?
      ORDER BY retry_at, window_start LIMIT 1)
    RETURNING window_start, event_count, attempts`)
    .bind(now, maxSecurityAttempts, now, now - securityAlertLifetimeMs, end).first<Alert>()
  if (!alert) return

  const start = alert.window_start
  const text = `北京时间 ${beijing(start)} 至 ${beijing(start + windowMs)}，共记录 ${alert.event_count} 次异常请求。请登录管理后台，在「安全审计」中核对该时段的记录。`
  await deliver(env, 'email', { title: '安全审计异常汇总', text }, 'security-alert/' + start)
  await db.prepare('UPDATE security_alerts SET sent_at=?, retry_at=0 WHERE window_start=? AND attempts=? AND sent_at IS NULL')
    .bind(now, start, alert.attempts).run()
}
