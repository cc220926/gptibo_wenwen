import { socialTag } from '../shared/social-attribution.ts'
import { allCalculatorAssists, blogDomain, blogEntries, calculatorEntries, guideEntries,
  readmeEntries, subscriptionEntries } from '../shared/github-source.ts'
import { conversionKinds, conversionSources, type ConversionEvent } from '../shared/conversion.ts'
import { ApiError, body, hash, readCookie, type Env } from './platform.ts'
import { archiveDailyConversions } from './conversion-report.ts'
import { resolvePartner } from './partners.ts'
import { searchLifetimeSeconds } from './search-conversions.ts'

export type ConversionContext = { waitUntil(promise: Promise<unknown>): void }
const uuid = (v: unknown): v is string => typeof v === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const catalogId = (v: unknown) => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/i.test(v)
const allowedKeys = new Set(['id','kind','product','plan','cents','attempt','round','provider','ms'])
const within = (v: unknown, max: number) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max

function validEvent(input: unknown): input is ConversionEvent {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const e = input as ConversionEvent
  if (Object.keys(input).some(k => !allowedKeys.has(k)) || !uuid(e.id) || !conversionKinds.includes(e.kind)) return false
  if (e.product !== undefined && !catalogId(e.product) || e.plan !== undefined && !catalogId(e.plan)) return false
  if (e.cents !== undefined && !within(e.cents,10000000) || e.ms !== undefined && !within(e.ms,86400000)) return false
  if (e.provider !== undefined && e.provider !== 'altcha' && e.provider !== 'turnstile') return false
  if (e.round !== undefined && (!within(e.round,1000) || !e.round)) return false
  if (e.attempt !== undefined && !uuid(e.attempt)) return false
  if (e.kind.startsWith('verify_')) return Boolean(e.attempt && e.round)
  return !['buy','open','form','submit','close'].includes(e.kind) || !!e.attempt
}

export function skipStorefrontMetrics(request: Request, env: Env) {
  const headers = request.headers
  return env.ORDER_TESTING_ENABLED === 'true' || headers.get('DNT') === '1' || headers.get('Sec-GPC') === '1' ||
    !!readCookie(request,'admin') || !!readCookie(request,'partner') ||
    /bot\b|crawler|spider|headlesschrome|OwnerSeoReview/i.test(headers.get('user-agent') || '') ||
    (!!env.STOREFRONT_SEO_ORIGIN && new URL(request.url).origin !== env.STOREFRONT_SEO_ORIGIN)
}

function device(request: Request) {
  const ua = request.headers.get('user-agent') ?? ''
  if (/ipad|tablet|kindle|silk\//i.test(ua) || /android/i.test(ua) && !/mobile/i.test(ua)) return 'tablet'
  return request.headers.get('sec-ch-ua-mobile') === '?1' || /mobile|iphone|ipod/i.test(ua) ? 'mobile' : 'desktop'
}

// Only a known label persisted by the landing handler may supply a missing
// first-touch category. Bind the lists only for requests that need that lookup.
const blogSources = JSON.stringify([blogDomain, ...Object.keys(blogEntries)])
const githubSources = JSON.stringify(['github', 'github-readme', 'github-calculator',
  ...Object.keys({ ...readmeEntries, ...guideEntries, ...blogEntries }).map(key => 'github-' + key),
  ...Object.keys(subscriptionEntries).map(key => 'github-subscription-' + key),
  ...Object.keys(calculatorEntries).map(key => 'github-' + key),
])
// Validate position and assist independently to avoid sending their Cartesian product to D1.
const calculatorSources = JSON.stringify(Object.keys(calculatorEntries).map(key => 'github-' + key))
const calculatorTerms = JSON.stringify(Object.keys(allCalculatorAssists))

export async function recordConversions(request: Request, env: Env, now = Date.now()) {
  if (request.method !== 'POST') throw new ApiError('请使用 POST 提交。',405)
  const empty = () => new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
  if (skipStorefrontMetrics(request,env)) return empty()
  const data = await body(request,16384)
  const { events, visit, visitorId, source } = data
  if (Object.keys(data).some(k => !['visit','visitorId','source','social','partner','events'].includes(k)) ||
      !uuid(visit) || (visitorId !== undefined && !uuid(visitorId)) ||
      !conversionSources.some(s => s === source) || !Array.isArray(events) || !events.length || events.length > 20 ||
      !events.every(validEvent)) throw new ApiError('转化统计内容无效。')
  const tag = source === 'social' ? socialTag(data.social) : undefined
  const shop = (await resolvePartner(env,data.partner))?.id ?? 'platform'
  const db = env.INTEREST_DB
  // Use the existing daily visitor record solely as a yes/no lookup. Never
  // persist the browser identifier or its hash in the conversion tables.
  const browser = visitorId ? await hash(visitorId) : null
  const day = new Date(now + 28800000).toISOString().slice(0,10)
  // Standalone pages use no-referrer and do not send storefront events.
  // Reuse only their source category in the main store's first batch. The
  // short-lived search cookie identifies a browser, not an individual tab.
  const searchId = shop === 'platform' && source === 'unknown' ? readCookie(request,'search') : undefined
  const first = db.prepare(`INSERT OR IGNORE INTO conversion_visits(shop,visit,started,device,source,audience,
      social_platform,social_medium,social_campaign,social_content)
    SELECT ?,?,?,?,coalesce(?,(
      SELECT CASE
        WHEN source='bing.com' THEN 'bing'
        WHEN source='google' THEN 'google'
        WHEN source='baidu.com' THEN 'baidu'
        WHEN source IN (SELECT value FROM json_each(?)) THEN 'blog'
        WHEN source IN (SELECT value FROM json_each(?)) THEN 'github'
        WHEN substr(source,1,instr(source,':')-1) IN (SELECT value FROM json_each(?))
          AND substr(source,instr(source,':')+1) IN (SELECT value FROM json_each(?)) THEN 'github'
        WHEN source IN ('chatgpt.com','chat.openai.com','chatgpt-utm') THEN 'chatgpt'
        WHEN source IN ('perplexity.ai','claude.ai','gemini.google.com','copilot.microsoft.com',
          'deepseek.com','doubao.com','kimi.com') THEN 'other_ai'
        WHEN source='duckduckgo.com' THEN 'other'
      END FROM search_visits WHERE id=? AND started>? AND started<=?
        AND (landing IN ('/pricing','/price-history','/about')
          OR (landing GLOB '/help/*' AND substr(landing,7) NOT GLOB '*[^a-z0-9-]*'))
    ),'unknown'),CASE WHEN ? IS NULL THEN 'unknown' WHEN EXISTS(
      SELECT 1 FROM visitor_days WHERE shop_id=? AND day>=date(?,'-28 days') AND day<? AND visitor_hash=?
    ) THEN 'returning' ELSE 'new' END,?,?,?,?
    WHERE NOT EXISTS (SELECT 1 FROM conversion_visits WHERE shop=? AND visit=?)`)
    .bind(shop,visit,now,device(request),searchId ? null : String(source),
      searchId ? blogSources : '[]',searchId ? githubSources : '[]',
      searchId ? calculatorSources : '[]',searchId ? calculatorTerms : '[]',searchId ?? null,
      now - searchLifetimeSeconds * 1000,now,browser,shop,day,day,browser,
      tag?.platform ?? null,tag?.medium ?? null,tag?.campaign ?? null,tag?.content ?? null,shop,visit)
  // Use only known catalogue identifiers and integer amounts. JSON expansion
  // keeps a full batch below the D1 parameter limit.
  const add = db.prepare(`INSERT OR IGNORE INTO conversion_events
      (shop,visit,id,observed,kind,product,plan,cents,attempt,round,provider,ms)
    SELECT ?,?,j.value->>'id',?,j.value->>'kind',coalesce(c.product_id,
      (SELECT product_id FROM catalog_plans WHERE product_id=j.value->>'product' LIMIT 1)),
      c.id,j.value->>'cents',j.value->>'attempt',j.value->>'round',j.value->>'provider',j.value->>'ms'
    FROM json_each(?) j LEFT JOIN catalog_plans c ON c.id=j.value->>'plan'`)
    .bind(shop,visit,now,JSON.stringify(events))
  await db.batch([first,add])
  return empty()
}

// The client carries only ephemeral correlation ids. The order, shop, live/test
// status and payment are all sourced on the server. No analytics I/O is awaited
// in a checkout request, even when the migration or analytics tables are absent.
export function scheduleOutcome(ctx: ConversionContext | undefined, request: Request, env: Env,
  outcome: {created: Response} | {shop: string; verificationStatus: number}) {
  if (!ctx) return
  try {
    const visit = request.headers.get('X-Conversion-Visit')
    const attempt = request.headers.get('X-Conversion-Attempt')
    if (!uuid(visit) || !uuid(attempt) || skipStorefrontMetrics(request,env)) return
    const write = async () => {
      const db = env.INTEREST_DB
      if ('verificationStatus' in outcome) {
        await db.prepare(`INSERT INTO conversion_outcomes(id,shop,visit,attempt,observed,verification_status)
          VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(),outcome.shop,visit,attempt,Date.now(),outcome.verificationStatus).run()
        return
      }
      const result = await outcome.created.clone().json() as {order?:{id?:string}}
      if (!result.order?.id) return
      await db.prepare(`INSERT OR IGNORE INTO conversion_outcomes(id,shop,visit,attempt,observed,order_id)
        SELECT ?,coalesce(partner_id,'platform'),?,?,created_at,id FROM orders
        WHERE id=? AND mode='live' AND is_test=0`).bind(crypto.randomUUID(),visit,attempt,result.order.id).run()
    }
    ctx.waitUntil(write().catch(() => undefined))
  } catch { /* Optional telemetry cannot change an order response. */ }
}

export async function expireConversions(env: Env, now: number) {
  const cutoff = Math.floor((now + 28800000) / 86400000) * 86400000 - 28800000 - 29 * 86400000
  const db = env.INTEREST_DB
  await db.batch([
    archiveDailyConversions(db,cutoff),
    // Matched outcomes expire with their visit, even if the order and the
    // first browser batch arrived on opposite sides of local midnight.
    db.prepare(`DELETE FROM conversion_outcomes WHERE (shop,visit) IN (
      SELECT shop,visit FROM conversion_visits WHERE started<?
    )`).bind(cutoff),
    db.prepare('DELETE FROM conversion_visits WHERE started<?').bind(cutoff),
    // Outcomes whose browser batch never arrived have their own deadline.
    db.prepare(`DELETE FROM conversion_outcomes WHERE observed<? AND NOT EXISTS (
      SELECT 1 FROM conversion_visits v WHERE v.shop=conversion_outcomes.shop AND v.visit=conversion_outcomes.visit
    )`).bind(cutoff),
  ])
}
