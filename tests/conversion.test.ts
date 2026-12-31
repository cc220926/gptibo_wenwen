import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { customerFixture } from './customer-fixture.ts'
import worker from '../worker/storefront-entry.ts'
import { conversionReport } from '../worker/conversion-report.ts'
import { recordConversions, expireConversions, scheduleOutcome } from '../worker/conversion-events.ts'
import { hash } from '../worker/platform.ts'
import type { ConversionEvent, ConversionKind } from '../shared/conversion.ts'
import type { ConversionReport } from '../shared/conversion-report.ts'

const origin = 'https://shop.example.invalid'
const id = () => crypto.randomUUID()
const event = (kind: ConversionKind, values: Partial<ConversionEvent> = {}): ConversionEvent => ({ id: id(), kind, ...values })
const batch = (events: ConversionEvent[], visit = id()) => ({ visit, visitorId: id(), events, source: 'bing' })
type Fixture = Awaited<ReturnType<typeof customerFixture>>
async function fixture() {
  const s = await customerFixture()
  s.env.ORDER_TESTING_ENABLED = 'false'
  return s
}
async function report(s: Fixture, query = ''): Promise<ConversionReport> {
  const response = await s.request('/api/admin/conversions?period=today' + query, undefined, s.admin)
  assert.equal(response.status, 200)
  return response.json()
}

test('conversion ingestion is same-origin, bounded and anonymous; traffic cannot fabricate orders', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const route = '/api/conversions'
  const payload = batch([event('visit'),event('product',{product:'chatgpt',plan:'plus',cents:13800})])
  assert.equal((await s.request(route,payload)).status,204)
  assert.equal((await s.request(route,payload)).status,204)
  assert.equal((await s.request(route,payload,'','https://evil.invalid')).status,403)
  for(const bad of [
    {events:[]},{events:Array.from({length:21},()=>event('visit'))},{source:'https://example.invalid/secret'},
    {events:[{...event('visit'),email:'secret'}]},{events:[{id:id(),kind:'paid'}]},
    {events:[event('product',{product:'customer@example.invalid'})]},{events:[event('buy',{attempt:'not-a-uuid'})]},
    {events:[event('verify_ok',{attempt:id(),round:1,ms:-1})]},
  ]) assert.equal((await s.request(route,{...payload,...bad})).status,400)
  assert.equal((await s.request('/api/admin/conversions')).status,401)
  assert.equal((await s.request('/api/admin/conversions?period=custom&from=2026-02-31&to=2026-03-01',undefined,s.admin)).status,400)
  const data = await report(s)
  assert.deepEqual([data.current.visits,data.current.product,data.current.paid],[1,1,0])
  assert.equal(data.products.find(p=>p.plan==='plus')?.cents,13800)
  assert.doesNotMatch(JSON.stringify(data),new RegExp(payload.visit+'|'+payload.visitorId))
  assert.equal(s.db.prepare('SELECT COUNT(*) n FROM conversion_events').get()!.n,2)
})

test('store, source, device and previous 28 day audience are independent and scoped',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const partner=await s.agent('代理甲')
  const slug=s.db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id)!.slug
  const m=batch([event('visit')])
  s.db.prepare("INSERT INTO visitor_days VALUES(date('now','+8 hours','-1 day'),'platform',?,1)").run(await hash(m.visitorId))
  assert.equal((await s.request('/api/conversions',m)).status,204)
  assert.equal((await s.request('/api/conversions',{...m,partner:slug,source:'social'})).status,204)
  assert.equal((await report(s,'&shop=platform&audience=returning&source=bing')).current.visits,1)
  assert.equal((await report(s,'&shop='+partner.id+'&audience=new&source=social')).current.visits,1)
  assert.equal((await report(s,'&shop=partners&source=bing')).current.visits,0)
  assert.equal((await report(s,'&device=tablet')).current.visits,0)
  assert.equal((await report(s)).current.visits,2)
})

test('warmups, rounds, retries, timeouts and successful durations have separate denominators',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const a=id(), b=id(),c=id()
  const verify=(kind:ConversionKind,attempt:string,round:number,ms?:number)=>event(kind,{attempt,round,ms,provider:'altcha'})
  const events=[
    event('warm_start'),event('warm_ok'),event('warm_start'),event('warm_error'),
    verify('verify_start',a,1),verify('verify_timeout',a,1,15000),verify('verify_retry',a,1),
    verify('verify_start',a,2),verify('verify_challenge',a,2),verify('verify_ok',a,2,1200),event('submit',{attempt:a}),
    verify('verify_start',b,1),verify('verify_challenge',b,1),verify('verify_ok',b,1,4500),
    verify('verify_start',c,1),verify('verify_skipped',c,1),
  ]
  const data=batch(events)
  for(let i=0;i<2;i++) assert.equal((await s.request('/api/conversions',data)).status,204)
  const {verification:v,current}=await report(s)
  assert.deepEqual([v.warm,v.warmOK,v.warmError,v.started,v.attempts,v.challenges,v.passed,v.firstPassed,v.retries,v.timeouts,v.skipped],[2,1,1,2,3,2,2,1,1,1,1])
  assert.deepEqual([v.p50,v.p95,v.over3s,v.over8s,v.passedNoSubmit],[1200,4500,2,1,1])
  assert.deepEqual([current.verified,current.submit],[1,1])
})

function request(path:string, data:unknown, headers:Record<string,string> = {}) {
  return new Request(origin+path, {method:'POST',headers:{origin,'Content-Type':'application/json',...headers},body:JSON.stringify(data)})
}
function context() {
  const tasks:Promise<unknown>[]=[]
  return {waitUntil(p:Promise<unknown>){ tasks.push(p) },done:()=>Promise.all(tasks)}
}
const analytics = (visit:string, attempt:string) => ({'X-Conversion-Visit':visit,'X-Conversion-Attempt':attempt})
function live(s:Fixture, t:TestContext) {
  t.mock.method(globalThis,'fetch',async (input:URL | string) => {
    const url=new URL(input)
    assert.equal(url.hostname,'recharge.example.invalid')
    if (url.pathname==='/v1/products') return Response.json({data:[{product_code:'demo_plus',supply_price:'110.00',
      max_sale_price:'159.00',currency:'CNY',max_quantity:1,available:true,delivery_modes:['auto_recharge','cdk']}]})
    if (url.pathname==='/v1/payment-methods') return Response.json({data:[{code:'alipay'}]})
    throw new Error('Unexpected fixture request')
  })
  Object.assign(s.env,{
    RECHARGE_PARTNER_ID:'fixture',RECHARGE_KEY_ID:'test',RECHARGE_CLIENT_SECRET:id(),RECHARGE_WEBHOOK_SECRET:id(),
    RECHARGE_NOTIFY_URL:origin+'/api/recharge/webhook',RECHARGE_PRODUCT_MAP:'{"plus":"demo_plus"}',RECHARGE_CHECKOUT_ENABLED:'true',
  })
}
async function buyerCookie(s:Fixture) {
  return (await s.request('/api/orders/client',{})).headers.get('set-cookie')!.split(';')[0]
}
function pay(s:Fixture,orderId:string,at:number) {
  s.db.prepare("UPDATE orders SET payment_status='paid',updated_at=? WHERE id=?").run(at,orderId)
  s.db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES(?,?,'system','payment-confirmed','session',1,?)`).run(id(),orderId,at)
}

function verifiedCheckout(attempt:string) {
  const offer={product:'chatgpt',plan:'plus',cents:13900}
  return [
    event('product',offer),event('buy',{...offer,attempt}),event('open',{attempt}),event('form',{attempt}),
    event('verify_start',{attempt,round:1}),event('verify_ok',{attempt,round:1,ms:500}),
  ]
}

async function recordOrder(s:Fixture,visit:string,attempt:string,at:number,price=13900) {
  const order=id(),ctx=context()
  s.db.prepare(`INSERT INTO orders(id,owner_hash,idempotency_key,plan,plan_name,price_cents,created_at,updated_at,last_event_id,mode,payment_status,status,is_test)
    VALUES(?,'buyer',?,'plus','Plus',?,?,?,?,'live','unpaid','pending',0)`).run(order,id(),price,at,at,id())
  scheduleOutcome(ctx,request('/api/orders',{},analytics(visit,attempt)),s.env,{created:Response.json({order:{id:order}})})
  await ctx.done()
  return order
}

test('GitHub filter includes its paid checkout and excludes unrelated traffic and unapproved source labels', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const attempt = id()
  const fromGitHub = { ...batch(verifiedCheckout(attempt)), source: 'github' }
  for (const source of ['github-readme', 'github-calculator', 'github-other']) {
    assert.equal((await s.request('/api/conversions', { ...fromGitHub, source })).status, 400)
    assert.equal((await s.request('/api/admin/conversions?source=' + source, undefined, s.admin)).status, 400)
  }
  assert.equal((await s.request('/api/conversions', fromGitHub)).status, 204)
  assert.equal((await s.request('/api/conversions', batch([event('visit')]))).status, 204)
  const order = await recordOrder(s, fromGitHub.visit, attempt, Date.now())
  pay(s, order, Date.now())
  const filtered = await report(s, '&source=github')
  assert.deepEqual(filtered.sources.map(row => [row.key, row.visits, row.paidOrders]), [['github', 1, 1]])
  assert.deepEqual([filtered.funnel.product, filtered.funnel.created, filtered.funnel.paid], [1, 1, 1])
  assert.equal((await report(s, '&source=bing')).current.paidOrders, 0)
  assert.doesNotMatch(JSON.stringify(filtered), new RegExp(order + '|' + fromGitHub.visit))
})

test('a live order proves a missing submit for its checkout only, starting at creation',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const at=Date.parse('2026-12-28T12:00:00+08:00'),visit=id(),attempt=id()
  await recordConversions(request('/api/conversions',batch(verifiedCheckout(attempt),visit)),s.env,at-1000)
  const order=await recordOrder(s,visit,attempt,at)
  pay(s,order,at+500)
  const load=async (now:number)=>{
    const {current,funnel,verification}=await conversionReport(s.env,new URL(origin),now)
    return [verification.passedNoSubmit,current.submit,funnel.submit,funnel.created,funnel.paid]
  }
  assert.deepEqual(await load(at-1),[1,0,0,0,0])
  assert.deepEqual(await load(at),[0,1,1,1,0])
  assert.deepEqual(await load(at+500),[0,1,1,1,1])
  s.db.prepare('UPDATE orders SET is_test=1 WHERE id=?').run(order)
  assert.deepEqual(await load(at+500),[1,0,0,0,0])
  s.db.prepare("UPDATE orders SET is_test=0,mode='demo',payment_status='simulated' WHERE id=?").run(order)
  assert.deepEqual(await load(at+500),[1,0,0,0,0])
})

test('server verification responses prove submission without joining different attempts, visits or shops',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const at=Date.parse('2026-12-28T12:00:00+08:00'),visit=id(),attempt=id(),other=id()
  const partner=await s.agent('另一家店')
  const slug=s.db.prepare('SELECT slug FROM partners WHERE id=?').get(partner.id)!.slug
  const data=batch(verifiedCheckout(attempt),visit)
  for(const payload of [data,{...data,visit:other},{...data,partner:slug}]) {
    await recordConversions(request('/api/conversions',payload),s.env,at-1000)
  }
  const reject=s.db.prepare(`INSERT INTO conversion_outcomes(id,shop,visit,attempt,observed,order_id)
    VALUES(?,'platform',?,?,?,NULL)`)
  reject.run(id(),visit,id(),at-1)
  reject.run(id(),visit,attempt,at)
  reject.run(id(),visit,attempt,at+1)
  const load=async (now:number)=>{
    const {current,funnel,verification}=await conversionReport(s.env,new URL(origin),now)
    return [verification.passed,verification.passedNoSubmit,current.submit,funnel.submit,funnel.created]
  }
  assert.deepEqual(await load(at-1),[3,3,1,0,0])
  assert.deepEqual(await load(at+1),[3,2,1,1,0])
  await recordConversions(request('/api/conversions',batch([event('submit',{attempt})],visit)),s.env,at+2)
  assert.deepEqual(await load(at+2),[3,2,1,1,0])
})

test('retention follows the first visit batch across midnight and expires orphaned outcomes',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const cutoff=Date.parse('2026-12-01T00:00:00+08:00'),day=86400000
  const now=cutoff+29*day+21*60000,visit=id(),attempt=id(),old=id()
  const order=await recordOrder(s,visit,attempt,cutoff-100)
  await recordConversions(request('/api/conversions',batch(verifiedCheckout(attempt),visit)),s.env,cutoff)
  pay(s,order,cutoff+1000)
  await recordConversions(request('/api/conversions',batch([event('visit')],old)),s.env,cutoff-1000)
  await recordOrder(s,old,id(),cutoff+500)
  await recordOrder(s,id(),id(),cutoff-1)
  const pending=await recordOrder(s,id(),id(),cutoff)
  const load=()=>conversionReport(s.env,new URL(origin+'/?period=30'),now)
  const before=await load()
  assert.equal(before.current.paidOrders,1)
  await expireConversions(s.env,now)
  await expireConversions(s.env,now)
  const after=await load()
  assert.deepEqual(after.current,before.current)
  assert.deepEqual(after.funnel,before.funnel)
  const remaining=s.db.prepare('SELECT order_id FROM conversion_outcomes').all().map(r=>r.order_id)
  assert.deepEqual(remaining.sort(),[order,pending].sort())
  await expireConversions(s.env,now+day)
  const archived=s.db.prepare("SELECT submitted,orders,paid_orders FROM conversion_daily_totals WHERE day='2026-12-01'").get()
  assert.deepEqual({...archived},{submitted:1,orders:1,paid_orders:1})
  assert.equal(s.db.prepare('SELECT count(*) n FROM conversion_outcomes').get()!.n,0)
  assert.equal(s.db.prepare('SELECT count(*) n FROM orders').get()!.n,4)
})

test('real worker creation precedes browser batch; idempotency, catalogue price, payment and test isolation', async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  live(s,t)
  const visit=id(),attempt=id(),ctx=context()
  const headers={...analytics(visit,attempt),Cookie:await buyerCookie(s)}
  const draft={plan:'plus',key:id(),expectedPrice:13900,email:'fixture@example.test'}
  const post=()=>worker.fetch(request('/api/orders',draft,headers),s.env,ctx)
  const first=await post()
  assert.equal(first.status,201,first.status===201?'':await first.clone().text())
  const orderId=(await first.json()).order.id
  assert.equal((await post()).status,200)
  await ctx.done()
  const offer={product:'chatgpt',plan:'plus',cents:13900}
  await s.request('/api/conversions',batch([
    event('product',offer),event('plan',{...offer,cents:14900}),event('plan',offer),
    event('buy',{...offer,attempt}),event('open',{attempt}),event('form',{attempt}),
    event('verify_start',{attempt,round:1}),event('verify_skipped',{attempt,round:1}),
    event('submit',{attempt}),event('submit',{attempt}),
  ],visit))
  const before=await report(s)
  assert.deepEqual([before.current.orders,before.current.paid,before.current.submit],[1,0,1])
  pay(s,orderId,Date.now())
  const paid=await report(s)
  assert.deepEqual(Object.values(paid.current),Array(11).fill(1))
  assert.deepEqual(paid.funnel,paid.current)
  assert.equal(paid.products.length,3)
  assert.deepEqual(paid.products.map(r=>[r.cents,r.views,r.paid,r.paidOrders]),[[null,1,1,1],[13900,1,1,1],[14900,1,0,0]])
  assert.doesNotMatch(JSON.stringify(paid),new RegExp(orderId+'|fixture@example'))
  s.db.prepare('UPDATE orders SET is_test=1 WHERE id=?').run(orderId)
  assert.equal((await report(s)).current.orders,0)
})

test('a rejected challenge is separate from purchase and missing analytics never blocks commerce',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  live(s,t)
  const visit=id(),attempt=id(),ctx=context()
  const headers={...analytics(visit,attempt),Cookie:await buyerCookie(s)}
  const post=()=>worker.fetch(request('/api/orders',{plan:'plus',expectedPrice:13900,key:id(),email:'test@example.test'},headers),s.env,ctx)
  await s.request('/api/conversions',batch([event('buy',{attempt})],visit))
  Object.assign(s.env,{ALTCHA_ENABLED:'true',ALTCHA_HOSTNAMES:'shop.example.invalid',ALTCHA_HMAC_KEY:id().replaceAll('-','').repeat(2)})
  assert.equal((await post()).status,400)
  await ctx.done()
  const data=await report(s)
  assert.deepEqual([data.current.created,data.verification.serverRejected],[0,1])
  s.db.exec('DROP TABLE conversion_outcomes')
  s.env.ALTCHA_ENABLED='false'
  assert.equal((await post()).status,201)
  await ctx.done()
})

test('excluded tests, automation and privacy signals leave no events; beacons have independent quota',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const keys:string[]=[]
  s.env.API_LIMITER={limit:async ({key})=>{keys.push(key);return {success:true}}}
  const send=(hdr:Record<string,string>)=>worker.fetch(request('/api/conversions',batch([event('visit')]),hdr),s.env)
  for (const headers of [{DNT:'1'},{'Sec-GPC':'1'},{'User-Agent':'HeadlessChrome/141'},{Cookie:s.admin}])
    assert.equal((await send(headers)).status,204)
  s.env.ORDER_TESTING_ENABLED='true'
  assert.equal((await send({})).status,204)
  assert.ok(keys.length===5 && keys.every(k=>k.startsWith('conversion:')))
  s.env.ORDER_TESTING_ENABLED='false'
  assert.equal((await report(s)).coverageStart,null)
  assert.equal((await send({'user-agent':'Android Mobile'})).status,204)
  assert.equal((await report(s,'&device=mobile')).current.visits,1)
})

test('China time comparisons exclude later steps and later payments; no history is distinct from a zero day', async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const now=Date.parse('2026-12-28T15:36:00+08:00'),d=86400000
  const [visit,attempt]=[id(),id()]
  const log=(at:number,events:ConversionEvent[])=>recordConversions(request('/api/conversions',batch(events,visit)),s.env,at)
  await log(now-d-60000,[event('product',{product:'chatgpt'}),event('buy',{attempt})])
  await log(now-d+60000,[event('open',{attempt})])
  const order=await recordOrder(s,visit,attempt,now-d)
  pay(s,order,now-d+61000)
  const load=(query:string)=>conversionReport(s.env,new URL(origin+'/?'+query),now)
  const full=await load('period=yesterday')
  assert.deepEqual([full.current.paid,full.current.open,full.yesterday?.created,full.yesterday?.paid,full.yesterday?.open],[1,1,1,0,0])
  assert.deepEqual([full.current.submit,full.yesterday?.submit,full.funnel.submit],[1,1,0])
  assert.equal(full.week[1],null)
  assert.equal((await load('period=custom&from=2026-12-27&to=2026-12-27')).current.visits,1)
  assert.equal((await load('period=7')).current.visits,1)
  await assert.rejects(load('period=custom&from=2026-11-28&to=2026-12-28'),{status:400})
  await expireConversions(s.env,now+29*d)
  await expireConversions(s.env,now+29*d)
  const totals=s.db.prepare('SELECT * FROM conversion_daily_totals').all()
  assert.equal(totals.length,1)
  assert.deepEqual({...totals[0]}, {day:'2026-12-27',shop:'platform',visits:1,product:1,buy:1,opened:1,
    form:0,verified:0,submitted:1,created:1,paid:1,orders:1,paid_orders:1})
  for (const table of ['conversion_visits','conversion_events','conversion_outcomes']) {
    assert.equal(s.db.prepare('SELECT count(*) n FROM '+table).get()!.n,0)
  }
  assert.equal(s.db.prepare('SELECT count(*) n FROM orders').get()!.n,1)
})

test('daily UV and conversion reports both exclude admin, automation and opt-out traffic', async t => {
  const s=await fixture(); t.after(()=>s.db.close())
  const visitor={visitorId:id(),path:'/product/chatgpt'}
  for (const headers of [{Cookie:s.admin},{'User-Agent':'HeadlessChrome/130'},{'Sec-GPC':'1'},{DNT:'1'}]) {
    assert.ok((await worker.fetch(request('/api/visitors',visitor,headers),s.env)).ok)
  }
  assert.equal(s.db.prepare('SELECT count(*) n FROM visitor_days').get()!.n,0)
  assert.equal((await s.request('/api/visitors',visitor)).status,200)
  assert.equal(s.db.prepare('SELECT sum(page_views) n FROM visitor_days').get()!.n,1)
})

test('wait thresholds also count unfinished checks once and never infer a successful duration',async t=>{
  const s=await fixture(); t.after(()=>s.db.close())
  const attempt=id()
  const checks=['verify_start','verify_challenge','verify_wait3','verify_wait8','verify_slow'] as const
  await s.request('/api/conversions',batch(checks.map(kind=>event(kind,{attempt,round:1}))))
  const v=(await report(s)).verification
  assert.deepEqual([v.started,v.over3s,v.over8s,v.p50,v.p95,v.passed],[1,1,1,null,null,0])
})

test('partial attempts cannot be stitched into a conversion, and fee-inclusive payments do not invent an exposure', async t => {
  const s=await fixture(); t.after(()=>s.db.close())
  const [visit,a,b,noView]=[id(),id(),id(),id()]
  const plan={product:'chatgpt',plan:'plus',cents:13800}
  await s.request('/api/conversions',batch([
    event('product',plan),event('buy',{...plan,attempt:a}),event('open',{attempt:a}),
    event('form',{attempt:a}),event('verify_ok',{attempt:b,round:1,ms:820}),
    event('submit',{attempt:b}),
  ],visit))
  await s.request('/api/conversions',batch([event('visit')],noView))
  assert.equal((await report(s)).current.submit,1)
  const now=Date.now(),oid=await recordOrder(s,noView,id(),now,12750)
  pay(s,oid,now)
  const {current,funnel,products}=await report(s)
  assert.deepEqual([current.visits,current.verified,current.submit,current.paid],[2,1,2,1])
  assert.deepEqual([funnel.product,funnel.buy,funnel.form,funnel.verified,funnel.submit,funnel.paid],[1,1,1,0,0,0])
  assert.equal(products.find(r=>r.cents===12750),undefined)
  assert.equal(products.find(r=>!r.plan)?.paidWithView,0)
  assert.equal(products.find(r=>r.plan==='plus' && r.cents===null)?.paid,1)
  assert.ok(products.find(r=>r.cents===13800)?.firstSeen)
})

test('an orphaned success cannot inflate pass rates when an earlier batch was lost', async t => {
  const s=await fixture(); t.after(()=>s.db.close())
  const a=id(),b=id()
  await s.request('/api/conversions',batch([
    event('warm_ok'),event('verify_start',{attempt:a,round:1}),
    event('verify_ok',{attempt:b,round:1,ms:1000}),
  ]))
  const {current,verification:v}=await report(s)
  assert.equal(current.verified,1)
  assert.deepEqual([v.warm,v.warmOK,v.started,v.firstPassed,v.passed,v.p50],[0,0,1,0,0,null])
})

test('social report counts one paid visit, distinct live orders and actual gross per post', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const at = Date.parse('2026-12-28T12:00:00+08:00')
  const record = (visit: string, platform: string, content: string, campaign = 'credits') =>
    recordConversions(request('/api/conversions', { ...batch([event('visit')], visit), source: 'social',
      social: { platform, medium: 'social', campaign, content } }), s.env, at)
  const visit = id()
  const paid = await recordOrder(s, visit, id(), at)
  await record(visit, 'threads', 'a')
  await record(visit, 'xhs', 'later')
  await record(id(), 'threads', 'a')
  await record(id(), 'threads', 'b')
  await record(id(), 'threads', 'a', 'other')
  await record(id(), 'xhs', 'a')
  pay(s, paid, at + 1)
  s.db.prepare(`INSERT INTO order_events(id,order_id,actor,action,to_status,order_version,created_at)
    VALUES(?,?,'system','payment-confirmed','session',2,?)`).run(id(), paid, at + 2)
  pay(s, await recordOrder(s, visit, id(), at, 9900), at + 3)
  await recordOrder(s, visit, id(), at)
  const load = (now: number, query = '') => conversionReport(s.env, new URL(origin + '?' + query), now)
  const result = await load(at + 5)
  assert.equal(result.socialPosts.length, 4)
  assert.deepEqual({...result.socialPosts[0]}, { platform: 'threads', medium: 'social', campaign: 'credits', content: 'a',
    visits: 2, orders: 3, paidOrders: 2, paid: 1, grossCents: 23800 })
  assert.equal(result.current.visits, 5)
  assert.equal((await load(at + 2)).socialPosts[0].grossCents, 13900)
  assert.deepEqual((await load(at + 5, 'source=bing')).socialPosts, [])
  assert.deepEqual((await load(at + 5, 'device=mobile')).socialPosts, [])
  assert.doesNotMatch(JSON.stringify(result), new RegExp(visit + '|' + paid + '|later'))
})

test('social labels are optional and bounded, cannot inject payment data, and expire with the visit', async t => {
  const s = await fixture(); t.after(() => s.db.close())
  const at = Date.parse('2026-12-28T12:00:00+08:00')
  const entries = [
    undefined, { platform: 'not-a-platform' },
    { platform: 'wechat', campaign: 'https://private.invalid', medium: 'x'.repeat(65), content: 'a@b.example', paidOrders: 99 },
  ]
  for (const social of entries) {
    const body = { ...batch([event('visit')]), source: 'social', social }
    assert.equal((await recordConversions(request('/api/conversions', body), s.env, at)).status, 204)
  }
  const rows = (await conversionReport(s.env, new URL(origin), at)).socialPosts
  assert.deepEqual(rows.map(r => [r.platform,r.visits,r.orders,r.paidOrders,r.grossCents]), [[null,2,0,0,0],['wechat',1,0,0,0]])
  assert.ok(rows.every(r => !r.content && !r.medium && !r.campaign))
  await expireConversions(s.env, at + 30 * 86400000)
  assert.equal(s.db.prepare('SELECT count(*) n FROM conversion_visits').get()!.n, 0)
  assert.equal(s.db.prepare('SELECT visits FROM conversion_daily_totals').get()!.visits, 3)
})
