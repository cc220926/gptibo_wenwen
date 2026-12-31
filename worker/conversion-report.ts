import { conversionSources } from '../shared/conversion.ts'
import type { ConversionBreakdown, ConversionProduct, ConversionReport, ConversionSummary, SocialPost, VerificationStats } from '../shared/conversion-report.ts'
import { STOREFRONT_PRODUCTS } from '../shared/product-order.ts'
import { ApiError, type Database, type Env, type Value } from './platform.ts'

const DAY = 86_400_000
const ZONE = 8 * 3_600_000
const dateOf = (ms: number) => new Date(ms + ZONE).toISOString().slice(0,10)
function parseDay(value: string | null) {
  const time = Date.parse(value + 'T00:00:00+08:00')
  if (!value || !Number.isFinite(time) || dateOf(time) !== value) throw new ApiError('请选择有效日期。')
  return time
}

function queryScope(params: URLSearchParams, now: number) {
  const today = Math.floor((now + ZONE) / DAY) * DAY - ZONE
  const period = params.get('period') ?? 'today'
  if (!['today','yesterday','7','30','custom'].includes(period)) throw new ApiError('统计周期无效。')
  const to = period === 'custom' ? parseDay(params.get('to')) : today - (period === 'yesterday' ? DAY : 0)
  const days = period === '7' || period === '30' ? Number(period) : 1
  const from = period === 'custom' ? parseDay(params.get('from')) : to - (days - 1) * DAY
  if (to > today || from > to || from < today - 29 * DAY) throw new ApiError('请选择最近 30 天内的日期。')
  const conditions: string[] = []
  const values: Value[] = []
  const shop = params.get('shop') ?? 'all'
  if (shop === 'partners') conditions.push("shop <> 'platform'")
  else if (shop !== 'all') {
    if (!/^[a-z0-9_-]{1,96}$/i.test(shop)) throw new ApiError('店铺无效。')
    conditions.push('shop = ?')
    values.push(shop)
  }
  function filter(name: string, allowed: readonly string[]) {
    const value = params.get(name) ?? 'all'
    if (value === 'all') return
    if (!allowed.includes(value)) throw new ApiError('筛选条件无效。')
    conditions.push(name + ' = ?')
    values.push(value)
  }
  filter('audience', ['new','returning','unknown'])
  filter('device', ['desktop','mobile','tablet'])
  filter('source', conversionSources)
  const where = conditions.map(c => ' AND ' + c).join('')
  const end = Math.min(now + 1, to + DAY)
  // Session cohorts. For comparisons, truncate each day's events AND payments
  // at today's local time; subsequent conversions must not leak into yesterday.
  const window = (compare: boolean, socialOnly = false) => ({
    sql: `WITH scope AS (
      SELECT v.*, (started + ${ZONE}) / ${DAY} AS daynum,
        ${compare ? `(started + ${ZONE}) / ${DAY} * ${DAY} - ${ZONE} + ${now - today + 1}` : end} AS until_ms
      FROM conversion_visits v WHERE started >= ? AND started < ?${where}${socialOnly ? " AND source='social'" : ''}
        ${compare ? `AND (started + ${ZONE}) % ${DAY} <= ${now - today}` : ''}
    )`,
    args: [compare ? today - 7 * DAY : from, compare ? now + 1 : end, ...values],
  })
  return { today, from, to, selected: window(false), compare: window(true), social: window(false,true) }
}
type Scope = ReturnType<typeof queryScope>['selected']

// A verification response or a live order proves that the checkout was
// submitted, even if the last browser batch was lost. A fast response may
// precede the visit's first batch, but never count it past the report cutoff.
const serverSubmissions = `,
  server_submissions AS (
    SELECT r.shop,r.visit,r.attempt,r.observed,r.order_id,r.verification_status,s.until_ms,o.plan,o.payment_status,o.price_cents
    FROM scope s JOIN conversion_outcomes r ON r.shop=s.shop AND r.visit=s.visit AND r.observed<s.until_ms
    LEFT JOIN orders o ON o.id=r.order_id AND o.mode='live' AND o.is_test=0 AND coalesce(o.partner_id,'platform')=s.shop
    WHERE r.order_id IS NULL OR o.id IS NOT NULL
  )`

const confirmedPayment = `s.payment_status='paid' AND EXISTS (SELECT 1 FROM order_events pe
        WHERE pe.order_id=s.order_id AND pe.action='payment-confirmed' AND pe.created_at<s.until_ms)`

// Count orders before grouping visits. One visit can pay for several orders,
// and a repeated payment notification must not multiply the amount.
async function socialPosts(db: Database, scope: Scope) {
  const sql = scope.sql + serverSubmissions + `,
    orders_by_visit AS (
      SELECT s.shop,s.visit,count(*) orders,sum(${confirmedPayment}) payments,
        sum(CASE WHEN ${confirmedPayment} THEN s.price_cents ELSE 0 END) gross
      FROM server_submissions s WHERE s.order_id IS NOT NULL GROUP BY s.shop,s.visit
    )
    SELECT social_platform platform,social_medium medium,social_campaign campaign,social_content content,
      count(*) visits,coalesce(sum(o.orders),0) orders,coalesce(sum(o.payments),0) paidOrders,
      coalesce(sum(o.payments>0),0) paid,coalesce(sum(o.gross),0) grossCents
    FROM scope LEFT JOIN orders_by_visit o USING(shop,visit)
    GROUP BY social_platform,social_medium,social_campaign,social_content
    ORDER BY grossCents DESC,paidOrders DESC,visits DESC,platform,campaign,content,medium`
  return (await db.prepare(sql).bind(...scope.args).all<SocialPost>()).results
}

const facts = serverSubmissions + `,
  facts AS (
    SELECT s.shop,s.visit,e.attempt,e.observed,e.kind,e.product,e.plan,e.cents,0 paid
    FROM scope s JOIN conversion_events e ON e.shop=s.shop AND e.visit=s.visit AND e.observed<s.until_ms
    UNION ALL
    SELECT shop,visit,attempt,observed,'submit',NULL,NULL,NULL,0 FROM server_submissions
    UNION ALL
    SELECT s.shop,s.visit,s.attempt,s.observed,'created',c.product_id,s.plan,
      (SELECT b.cents FROM conversion_events b WHERE b.shop=s.shop AND b.visit=s.visit
        AND b.kind='buy' AND b.attempt=s.attempt AND b.plan=s.plan AND b.observed<s.until_ms LIMIT 1),
      ${confirmedPayment}
    FROM server_submissions s LEFT JOIN catalog_plans c ON c.id=s.plan
    WHERE s.order_id IS NOT NULL
  )`

const reach = facts + `,
    reach AS (
      SELECT s.shop,s.visit,s.daynum,s.source,s.device,s.audience,
        max(f.kind IN ('product','plan')) product,max(f.kind='buy') buy,max(f.kind='open') opened,
        max(f.kind='form') form,max(f.kind IN ('verify_ok','verify_skipped')) verified,
        max(f.kind='submit') submitted,sum(f.kind='created') orders,sum(f.paid) payments
      FROM scope s JOIN facts f ON f.shop=s.shop AND f.visit=s.visit
      GROUP BY s.shop,s.visit
    )`

// Archive the same day-end view the report would show for this day. The caller
// batches this statement with expiry so a failed write preserves the details.
export function archiveDailyConversions(db: Database, cutoff: number) {
  return db.prepare(`WITH scope AS (
      SELECT v.*,(started + ${ZONE}) / ${DAY} AS daynum,
        ((started + ${ZONE}) / ${DAY} + 1) * ${DAY} - ${ZONE} AS until_ms
      FROM conversion_visits v WHERE started < ?
    )` + reach + `
    INSERT OR REPLACE INTO conversion_daily_totals
      (day,shop,visits,product,buy,opened,form,verified,submitted,created,paid,orders,paid_orders)
    SELECT date(daynum * 86400,'unixepoch'),shop,count(*),sum(product),sum(buy),sum(opened),
      sum(form),sum(verified),sum(submitted),sum(orders>0),sum(payments>0),sum(orders),sum(payments)
    FROM reach GROUP BY daynum,shop`).bind(cutoff)
}

function summary() {
  return {visits:0,product:0,buy:0,open:0,form:0,verified:0,submit:0,created:0,paid:0,orders:0,paidOrders:0}
}
type Group = ConversionSummary & {dimension:string; key:string}
async function summaries(db: Database, scope: Scope, compare = false) {
  const labels = compare ? "SELECT 'day' dimension" :
    "SELECT 'all' dimension UNION ALL SELECT 'source' UNION ALL SELECT 'device' UNION ALL SELECT 'audience'"
  const sql = scope.sql + reach + `
    SELECT dimension,
      CASE dimension WHEN 'device' THEN device WHEN 'audience' THEN audience WHEN 'source' THEN source
        WHEN 'day' THEN cast(daynum as text) ELSE 'all' END AS key,
      count(*) visits,sum(product) product,sum(buy) buy,sum(opened) as open,sum(form) form,
      sum(verified) verified,sum(submitted) submit,sum(orders>0) created,sum(payments>0) paid,
      sum(orders) orders,sum(payments) paidOrders
    FROM reach CROSS JOIN (${labels})
    GROUP BY dimension,key ORDER BY visits DESC,key`
  return (await db.prepare(sql).bind(...scope.args).all<Group>()).results
}

// The deepest uninterrupted checkout in each visit determines its step.
// Use the attempt id, not arrival order: a single deferred batch may contain
// several steps and the server's receipt can arrive before the first batch.
async function continuousFunnel(db: Database, scope: Scope) {
  const sql = scope.sql + facts + `,
    viewed AS (SELECT DISTINCT shop,visit,product FROM facts WHERE kind IN ('product','plan')),
    per_attempt AS (
      SELECT shop,visit,attempt,max(CASE WHEN kind='buy' THEN product END) item,
        max(kind='open') opened,max(kind='form') form,max(kind IN ('verify_ok','verify_skipped')) verified,
        max(kind='submit') submitted,sum(kind='created') orders,sum(paid) payments
      FROM facts WHERE attempt IS NOT NULL GROUP BY shop,visit,attempt
    ),
    paths AS (
      SELECT a.shop,a.visit,a.orders,a.payments,
        CASE WHEN NOT opened THEN 2 WHEN NOT form THEN 3 WHEN NOT verified THEN 4
          WHEN NOT submitted THEN 5 WHEN NOT orders THEN 6 WHEN NOT payments THEN 7 ELSE 8 END depth
      FROM per_attempt a JOIN viewed v ON a.shop=v.shop AND a.visit=v.visit AND a.item=v.product
    ),
    best AS (
      SELECT shop,visit,max(depth) depth,sum(orders*(depth>=7)) orders,sum(payments*(depth>=8)) payments
      FROM paths GROUP BY shop,visit
    )
    SELECT count(*) buy,total(depth>=3) as open,total(depth>=4) form,total(depth>=5) verified,
      total(depth>=6) submit,total(depth>=7) created,total(depth>=8) paid,total(orders) orders,total(payments) paidOrders
    FROM best`
  return db.prepare(sql).bind(...scope.args).first<Omit<ConversionSummary,'visits'|'product'>>()
}

async function products(db: Database, scope: Scope) {
  const sql = scope.sql + facts + `,
    items AS (
      SELECT shop,visit,product,CASE WHEN detail THEN plan END sku,CASE WHEN detail THEN cents END price,
        max(kind IN ('product','plan')) seen,max(kind='buy') clicked,
        min(CASE WHEN kind IN ('product','plan') THEN observed END) first_seen,
        max(CASE WHEN kind IN ('product','plan') THEN observed END) last_seen,
        sum(kind='created') orders,sum(paid) payments
      FROM facts CROSS JOIN (SELECT 0 AS detail UNION ALL SELECT 1)
      WHERE product IS NOT NULL AND kind IN ('product','plan','buy','created') AND (detail=0 OR plan IS NOT NULL)
      GROUP BY shop,visit,product,sku,price
    )
    SELECT i.product,coalesce(s.name,i.product) name,i.sku plan,c.name planName,i.price cents,
      min(i.first_seen) firstSeen,max(i.last_seen) lastSeen,sum(i.seen AND i.payments>0) paidWithView,
      sum(i.seen) views,sum(i.clicked) buy,sum(i.orders>0) created,sum(i.payments>0) paid,
      sum(i.orders) orders,sum(i.payments) paidOrders
    FROM items i LEFT JOIN catalog_plans c ON c.id=i.sku LEFT JOIN service_products s ON s.id=i.product
    GROUP BY i.product,i.sku,i.price ORDER BY views DESC,i.product,i.sku,i.price`
  const rows = (await db.prepare(sql).bind(...scope.args).all<ConversionProduct>()).results
  return rows.map(r => ({...r, name: STOREFRONT_PRODUCTS.find(p=>p.id===r.product)?.name ?? r.name}))
}

async function verification(db: Database, scope: Scope): Promise<VerificationStats> {
  // One receipt per event id. Multiple callbacks for the same round count
  // once, retries stay in their own round, and a disabled widget is not a pass.
  const sql = scope.sql + serverSubmissions + `,
    log AS (SELECT e.* FROM scope s JOIN conversion_events e
      ON e.shop=s.shop AND e.visit=s.visit AND e.observed<s.until_ms),
    warmups AS (
      SELECT shop,visit,sum(kind='warm_start') starts,sum(kind='warm_ok') ok,sum(kind='warm_error') errors
      FROM log WHERE kind GLOB 'warm_*' GROUP BY shop,visit
    ),
    rounds AS (
      SELECT shop,visit,attempt,round,max(kind='verify_start') started,max(kind='verify_challenge') challenged,
        max(kind='verify_skipped') skipped,max(kind='verify_ok') passed,
        max(kind='verify_error') failed,max(kind='verify_expired') expired,
        max(kind='verify_timeout') timedout,max(kind='verify_retry') retried,
        max(kind='verify_wait3') wait3,max(kind IN ('verify_slow','verify_wait8')) wait8,
        max(CASE WHEN kind='verify_ok' THEN ms END) duration,
        max(CASE WHEN kind NOT IN ('verify_retry','verify_expired') THEN ms END) waited
      FROM log WHERE kind GLOB 'verify_*' GROUP BY shop,visit,attempt,round
    ),
    attempts AS (
      SELECT shop,visit,attempt,max(started AND NOT skipped) started,max(skipped) skipped,
        max(passed AND started AND NOT skipped) passed,max(passed AND started AND NOT skipped AND round=1) first_pass,
        sum(started AND NOT skipped) rounds,sum(challenged) challenges,
        sum(failed) failed,sum(expired) expired,sum(timedout) timeouts,sum(retried) retries,
        sum(NOT skipped AND (wait3 OR wait8 OR coalesce(waited,0)>3000)) over3s,
        sum(NOT skipped AND (wait8 OR coalesce(waited,0)>8000)) over8s
      FROM rounds GROUP BY shop,visit,attempt
    ),
    submitted AS (
      SELECT shop,visit,attempt,1 sent FROM log WHERE kind='submit'
      UNION
      SELECT shop,visit,attempt,1 FROM server_submissions
    ),
    ranked AS (SELECT duration,row_number() OVER(ORDER BY duration) n,count(*) OVER() total
      FROM rounds WHERE duration IS NOT NULL AND skipped=0 AND started=1)
    SELECT (SELECT total(starts) FROM warmups) warm,
      (SELECT total(min(starts,ok)) FROM warmups) warmOK,
      (SELECT total(min(starts,errors)) FROM warmups) warmError,
      total(started) started,total(rounds) attempts,total(challenges) challenges,total(first_pass) firstPassed,
      total(passed) passed,total(failed) failed,total(expired) expired,total(timeouts) timeouts,
      total(retries) retries,total(over3s) over3s,total(over8s) over8s,
      (SELECT min(duration) FROM ranked WHERE n*2>=total) p50,
      (SELECT min(duration) FROM ranked WHERE n*100>=total*95) p95,
      total(passed AND sent IS NULL) passedNoSubmit,total(skipped) skipped,
      (SELECT count(*) FROM server_submissions WHERE verification_status BETWEEN 400 AND 499) serverRejected,
      (SELECT count(*) FROM server_submissions WHERE verification_status >= 500) serverUnavailable
    FROM attempts LEFT JOIN submitted USING(shop,visit,attempt)`
  const result = await db.prepare(sql).bind(...scope.args).first<VerificationStats>()
  if (!result) throw new ApiError('暂时无法读取验证统计。',503)
  return result
}

function values(row?: Group): ConversionSummary {
  if (!row) return summary()
  const {dimension: _dimension, key: _key, ...rest} = row
  return rest
}

export async function conversionReport(env: Env, url: URL, now = Date.now()): Promise<ConversionReport> {
  const { today, from, to, selected, compare, social } = queryScope(url.searchParams,now)
  const db = env.INTEREST_DB
  const [groups,daily,checks,items,steps,coverage,posts] = await Promise.all([
    summaries(db,selected), summaries(db,compare,true), verification(db,selected), products(db,selected),
    continuousFunnel(db,selected),
    db.prepare('SELECT min(started) first FROM conversion_visits').first<{first:number|null}>(),
    socialPosts(db,social),
  ])
  const coverageStart = coverage?.first ?? null
  const breakdown = (name:string):ConversionBreakdown[] => groups.filter(row=>row.dimension===name)
    .map(row=>({key:row.key,...values(row)}))
  const sameTime = (back:number) => values(daily.find(row=>Number(row.key) === (today + ZONE) / DAY - back))
  const week = Array.from({length:7},(_,i)=>coverageStart === null || coverageStart > now - (i+1)*DAY ? null : sameTime(i+1))
  const current = values(groups.find(g=>g.dimension==='all'))
  return { from:dateOf(from),to:dateOf(to),asOf:now,coverageStart,
    current,funnel:{...current,...steps},today:sameTime(0),yesterday:week[0] ?? null,week,
    devices:breakdown('device'),audiences:breakdown('audience'),sources:breakdown('source'),
    products:items,verification:checks,socialPosts:posts }
}
