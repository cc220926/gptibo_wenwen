import { ApiError, body, json, type Database, type Env } from './platform.ts'
import type { MarketingMetric } from '../shared/marketing-metric.ts'

type Settings = MarketingMetric & { baseCount: number; newCompletedCount: number; automatic: boolean; autoCountSince: number | null; version: number }

const paidChatgptOrders = `FROM orders o
    JOIN catalog_plans p ON p.id=o.plan
    LEFT JOIN recharge_orders r ON r.order_id=o.id
    WHERE o.mode='live' AND o.is_test=0 AND o.partner_id IS NULL
      AND p.product_id='chatgpt' AND o.payment_status='paid'
      AND o.refund_hold=0 AND o.refunded_cents<o.price_cents
      AND (r.order_id IS NULL OR (r.financial_hold=0 AND r.refunded_cents<o.price_cents))`

async function completedSince(env: Env, since: number | null): Promise<number> {
  if (since === null) return 0
  const row = await env.INTEREST_DB.prepare(`SELECT COUNT(*) total ${paidChatgptOrders} AND o.status='success' AND o.created_at>?`)
    .bind(since).first<{ total: number }>()
  return row?.total ?? 0
}

const catalogCounts = new WeakMap<Database, { since: number; total: number; expiresAt: number }>()

async function catalogCompletedSince(env: Env, since: number | null) {
  if (since === null) return 0
  const db = env.INTEREST_DB
  const cached = catalogCounts.get(db)
  const now = Date.now()
  if (cached?.since === since && cached.expiresAt > now) return cached.total

  const total = await completedSince(env, since)
  catalogCounts.set(db, { since, total, expiresAt: now + 120_000 })
  return total
}

const paidCounts = new WeakMap<Database, { expiresAt: number; pending: Promise<number> }>()

function chatgptPaidCount(db: Database) {
  const cached = paidCounts.get(db)
  if (cached && cached.expiresAt > Date.now()) return cached.pending

  const entry = {
    expiresAt: Infinity,
    pending: db.prepare(`SELECT COUNT(*) total ${paidChatgptOrders} AND o.status<>'cancelled'`).first<{ total: number }>().then(row => {
      if (!row || !Number.isSafeInteger(row.total) || row.total < 0) throw new ApiError('成交统计暂不可用。', 503)
      entry.expiresAt = Date.now() + 60_000
      return row.total
    }).catch(error => {
      paidCounts.delete(db)
      throw error
    }),
  }
  paidCounts.set(db, entry)
  return entry.pending
}

export async function chatgptSales(request: Request, env: Env) {
  if (request.method !== 'GET') throw new ApiError('请求方式不支持。', 405)
  if (env.ORDER_TESTING_ENABLED === 'true') return json({ total: null })
  const db = env.INTEREST_DB
  const row = await db.prepare(`SELECT display_count FROM platform_marketing_metric
    WHERE id=1 AND enabled=1 AND NOT EXISTS (
      SELECT 1 FROM platform_product_visibility v,json_each(v.hidden_product_ids) h WHERE v.id=1 AND h.value='chatgpt'
    )`).first<{ display_count: number }>()
  if (!row) return json({ total: null })
  return json({ total: row.display_count + await chatgptPaidCount(db) })
}

async function platformMarketingMetric(env: Env, countCompleted = completedSince): Promise<Settings> {
  const row = await env.INTEREST_DB.prepare('SELECT enabled,display_text,display_count,legacy_base_count,auto_count_since,version FROM platform_marketing_metric WHERE id=1')
    .first<{ enabled: number; display_text: string; display_count: number; legacy_base_count: number | null; auto_count_since: number | null; version: number }>()
  if (!row) throw new ApiError('展示信息设置暂不可用。', 503)
  const newCompletedCount = await countCompleted(env, row.auto_count_since)
  return { enabled: row.enabled === 1, displayText: row.display_text, displayCount: (row.legacy_base_count ?? row.display_count) + newCompletedCount,
    baseCount: row.display_count, newCompletedCount, automatic: row.auto_count_since !== null,
    autoCountSince: row.auto_count_since, version: row.version }
}

export function catalogMarketingMetric(env: Env) {
  return platformMarketingMetric(env, catalogCompletedSince)
}

export async function platformMarketingMetricRoute(request: Request, env: Env): Promise<Response> {
  if (request.method === 'GET') return json(await platformMarketingMetric(env))
  if (request.method !== 'POST') throw new ApiError('请求方式不支持。', 405)
  const data = await body(request)
  if (typeof data.enabled !== 'boolean') throw new ApiError('展示状态无效。')
  if (typeof data.displayText !== 'string' || data.displayText.trim() !== data.displayText ||
    data.displayText.length < 1 || data.displayText.length > 120 ||
    data.displayText.split('{count}').length !== 2 || /[\r\n<>]/.test(data.displayText)) throw new ApiError('展示文案需为 1–120 字，且包含一次 {count}。')
  if (typeof data.displayCount !== 'number' || !Number.isSafeInteger(data.displayCount) || data.displayCount < 0 || data.displayCount > 999999) throw new ApiError('展示数值需为 0–999999 的整数。')
  const requestedBase = data.baseCount ?? data.displayCount
  if (typeof requestedBase !== 'number' || !Number.isSafeInteger(requestedBase) || requestedBase < 0 || requestedBase > 999999) throw new ApiError('历史基础数值需为 0–999999 的整数。')
  if (data.automatic !== undefined && typeof data.automatic !== 'boolean') throw new ApiError('自动累加设置无效。')
  if (typeof data.version !== 'number' || !Number.isSafeInteger(data.version) || data.version < 0) throw new ApiError('设置版本无效，请刷新后重试。')
  const current = await platformMarketingMetric(env)
  if (current.version !== data.version) throw new ApiError('展示设置已更新，请刷新后重试。', 409)
  const eventId = crypto.randomUUID(), now = Date.now(), db = env.INTEREST_DB
  const automatic = data.automatic === undefined ? current.automatic : data.automatic
  const since = automatic ? current.autoCountSince ?? now : null
  const stopping = current.automatic && !automatic
  // Older admin tabs send the frozen display total when they turn off automatic counting.
  const legacyStop = stopping && data.baseCount === undefined
  const baseCount = legacyStop ? current.baseCount : requestedBase
  const previousLegacyBase = current.displayCount - current.newCompletedCount
  const editedLegacyBase = baseCount === current.baseCount ? previousLegacyBase : baseCount
  const legacyBase = legacyStop ? data.displayCount : editedLegacyBase + (stopping ? current.newCompletedCount : 0)
  await db.batch([
    db.prepare('UPDATE platform_marketing_metric SET enabled=?,display_text=?,display_count=?,legacy_base_count=?,auto_count_since=?,version=version+1,change_id=?,updated_at=? WHERE id=1 AND version=?')
      .bind(data.enabled ? 1 : 0, data.displayText, baseCount, legacyBase === baseCount ? null : legacyBase, since, eventId, now, current.version),
    db.prepare("INSERT INTO admin_audit(id,action,target_id,note,created_at) SELECT ?,'platform-marketing-metric','platform',?,? FROM platform_marketing_metric WHERE id=1 AND change_id=?")
      .bind(eventId, `${env.ADMIN_USERNAME}: base ${current.baseCount}→${baseCount}; auto ${current.automatic}→${automatic}; ${JSON.stringify(current.displayText)}→${JSON.stringify(data.displayText)}`, now, eventId),
  ])
  if (!await db.prepare('SELECT id FROM admin_audit WHERE id=?').bind(eventId).first()) throw new ApiError('展示设置已更新，请刷新后重试。', 409)
  return json(await platformMarketingMetric(env))
}
