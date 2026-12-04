import { ApiError, body, json, type Env } from './platform.ts'
import type { Partner } from './partner-auth.ts'
import { boundedResponseText } from './bounded-response.ts'

export type BoundPartner = Partner & { bindingChallenge: string }

const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
type DnsRecord = { type: string; name: string; value: string }
type Binding = { hostname: string; state: 'pending_dns' | 'pending_certificate' | 'active'; challenge: string; revision: number; checked_at: number | null; records: string }
type ProviderHost = {
  id: string; hostname: string; status: string
  ownership_verification?: DnsRecord
  ssl?: { status?: string; validation_records?: { txt_name?: string; txt_value?: string }[] }
}
const messages = {
  pending_dns: '请添加下方解析记录，然后检查解析。',
  pending_certificate: '域名已验证，正在等待 HTTPS 证书。请稍后再次检查。',
  active: '域名已验证，HTTPS 商店已启用。',
}
export function pilotAvailable(env: Env, id: string) {
  return id === env.PILOT_PARTNER_ID && Boolean(env.PILOT_HOSTNAME && hostnamePattern.test(env.PILOT_HOSTNAME)
    && env.PILOT_CNAME_TARGET && hostnamePattern.test(env.PILOT_CNAME_TARGET) && env.PILOT_HOSTNAME !== env.PILOT_CNAME_TARGET
    && /^[a-f0-9]{32}$/.test(env.PILOT_CF_ZONE_ID ?? '') && /^[a-f0-9-]{32,36}$/.test(env.PILOT_CF_HOSTNAME_ID ?? '') && env.PILOT_CF_READ_TOKEN)
}
async function readJson(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(5000) })
  if (!res.ok) { await res.body?.cancel(); throw new Error('provider unavailable') }
  return JSON.parse(await boundedResponseText(res, 32000))
}
type DnsAnswer = { type: number; name: string; data: string }
async function dnsAnswers(name: string, type: 'TXT' | 'CNAME'): Promise<DnsAnswer[]> {
  const dns = await readJson('https://cloudflare-dns.com/dns-query?' + new URLSearchParams({ name, type }), { Accept: 'application/dns-json' })
  if (![0, 3].includes(dns.Status) || dns.TC) throw new Error('unconfirmed DNS response')
  return dns.Status === 0 && Array.isArray(dns.Answer) ? dns.Answer.filter((rr: DnsAnswer) => rr.name?.toLowerCase().replace(/\.$/, '') === name) : []
}
async function verify(env: Env, row: Binding) {
  const name = '_storefront.' + row.hostname
  const [provider, txt, cname] = await Promise.all([
    readJson('https://api.cloudflare.com/client/v4/zones/' + env.PILOT_CF_ZONE_ID + '/custom_hostnames/' + env.PILOT_CF_HOSTNAME_ID, { Authorization: 'Bearer ' + env.PILOT_CF_READ_TOKEN }),
    dnsAnswers(name, 'TXT'), dnsAnswers(row.hostname, 'CNAME'),
  ])
  const host: ProviderHost = provider.result
  if (!provider.success || host?.id !== env.PILOT_CF_HOSTNAME_ID || host.hostname !== row.hostname) throw new Error('unconfirmed verification')
  const verified = txt.some(rr => rr.type === 16 && (rr.data === row.challenge || rr.data === '"' + row.challenge + '"'))
    && cname.some(rr => rr.type === 5 && rr.data?.toLowerCase().replace(/\.$/, '') === env.PILOT_CNAME_TARGET)
  const records: DnsRecord[] = []
  const ownership = host.ownership_verification
  if (ownership?.type === 'txt' && ownership.name && ownership.value) records.push({ ...ownership, type: 'TXT' })
  for (const entry of host.ssl?.validation_records ?? []) if (entry.txt_name && entry.txt_value) records.push({ type: 'TXT', name: entry.txt_name, value: entry.txt_value })
  const state = !verified || host.status !== 'active' ? 'pending_dns' : host.ssl?.status === 'active' ? 'active' : 'pending_certificate'
  return { state, records }
}
export async function partnerDomain(request: Request, env: Env, id: string, path: string) {
  if (!pilotAvailable(env, id)) throw new ApiError('未开放域名试点。', 404)
  const db = env.INTEREST_DB, hostname = env.PILOT_HOSTNAME!
  const read = () => db.prepare('SELECT * FROM partner_domain_pilot WHERE partner_id=? AND hostname=?').bind(id, hostname).first<Binding>()
  let row = await read()
  if (request.method === 'POST') {
    const data = await body(request)
    if (path === '/api/partner/domain') {
      if (typeof data.hostname !== 'string' || data.hostname.trim().toLowerCase() !== hostname) throw new ApiError('请填写获准试点的域名。', 400)
      await db.prepare("INSERT INTO partner_domain_pilot(partner_id,hostname,challenge,state) VALUES (?,?,?,'pending_dns') ON CONFLICT(partner_id) DO NOTHING")
        .bind(id, hostname, crypto.randomUUID()).run()
      row = await read()
      if (!row) throw new ApiError('请先解除旧域名绑定。', 409)
    } else if (path === '/api/partner/domain/remove' && data.hostname === hostname) {
      if (row && data.bindingId !== row.challenge) throw new ApiError('绑定已更新，请刷新后重试。', 409)
      if (row) await db.prepare('DELETE FROM partner_domain_pilot WHERE partner_id=? AND challenge=?').bind(id, row.challenge).run()
      row = await read()
    } else if (path === '/api/partner/domain/check' && row) {
      let result: Awaited<ReturnType<typeof verify>>
      try { result = await verify(env, row) } catch { throw new ApiError('域名服务暂时无法检查，请稍后重试。', 503) }
      await db.prepare('UPDATE partner_domain_pilot SET state=?,records=?,checked_at=?,revision=revision+1 WHERE partner_id=? AND challenge=? AND revision=?')
        .bind(result.state, JSON.stringify(result.records), Date.now(), id, row.challenge, row.revision).run()
      row = await read()
    } else throw new ApiError('域名绑定不存在。', 404)
  } else if (request.method !== 'GET' || path !== '/api/partner/domain') throw new ApiError('域名操作不支持。', 405)
  return json({ enabled: true, eligible: true, pilotHostname: hostname, completedOrders: 0, requiredOrders: 0, target: env.PILOT_CNAME_TARGET, domain: row && {
    hostname, bindingId: row.challenge, apex: false, state: row.state, message: messages[row.state], checkedAt: row.checked_at ? new Date(row.checked_at).toISOString() : null,
    records: [{ type: 'CNAME', name: hostname, value: env.PILOT_CNAME_TARGET }, { type: 'TXT', name: '_storefront.' + hostname, value: row.challenge }, ...JSON.parse(row.records)],
  } })
}
