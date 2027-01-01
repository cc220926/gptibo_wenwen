import type { StoreBranding } from '../shared/store-branding.ts'
import type { Partner } from './partner-auth.ts'
import { ApiError, body, json, type Env } from './platform.ts'
import { brandingInput, cleanStoreLogo } from './store-settings-input.ts'

type PartnerBranding = Omit<StoreBranding, 'headline'>

export async function partnerBranding(env: Env, partnerId: string): Promise<PartnerBranding> {
  const row = await env.INTEREST_DB.prepare(
    'SELECT name,logo,page_title AS pageTitle,description,version FROM partner_branding WHERE partner_id=?',
  ).bind(partnerId).first<PartnerBranding>()
  return row ?? { name: '', logo: '', pageTitle: '', description: '', version: 0 }
}

export async function partnerBrandingRoute(request: Request, env: Env, partner: Partner, upload: boolean) {
  if (request.method === 'GET' && !upload) return json(await partnerBranding(env, partner.id))
  if (request.method !== 'POST') throw new ApiError('请求方式不支持。', 405)
  const data = await body(request, 360000)
  if (upload) return json({ logo: cleanStoreLogo(data.logo) })

  const { name, logo, pageTitle, description, version } = brandingInput(data, true)
  const id = crypto.randomUUID(), now = Date.now(), db = env.INTEREST_DB
  await db.batch([
    db.prepare(`INSERT INTO partner_branding(partner_id,name,logo,page_title,description,version,change_id,updated_at)
      SELECT id,?,?,?,?,1,?,? FROM partners WHERE id=? AND active=1 AND auth_version=?
        AND (?=0 OR EXISTS(SELECT 1 FROM partner_branding b WHERE b.partner_id=partners.id AND b.version=?))
      ON CONFLICT(partner_id) DO UPDATE SET name=excluded.name,logo=excluded.logo,
        page_title=excluded.page_title,description=excluded.description,version=partner_branding.version+1,
        change_id=excluded.change_id,updated_at=excluded.updated_at WHERE partner_branding.version=?`)
      .bind(name, logo, pageTitle, description, id, now, partner.id, partner.auth_version, version, version, version),
    db.prepare(`INSERT INTO admin_audit(id,target_id,action,note,created_at)
      SELECT ?,partner_id,'partner-branding','代理保存店铺形象',? FROM partner_branding WHERE partner_id=? AND change_id=?`)
      .bind(id, now, partner.id, id),
  ])
  if (!await db.prepare('SELECT id FROM admin_audit WHERE id=?').bind(id).first()) {
    throw new ApiError('账号或店铺形象已更新，请刷新后重试。', 409)
  }
  return json({ name, logo, pageTitle, description, version: version + 1 })
}
