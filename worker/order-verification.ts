import { altchaConfig, createAltchaChallenge, verifyAltcha } from './altcha.ts'
import { ApiError, json, owner, type Env } from './platform.ts'
import { turnstileConfig, verifyTurnstile } from './turnstile.ts'

const purpose = 'order_create'

// Both endpoints select the verifier from server configuration only. Keep
// Turnstile settings intact for rollback, never as a fallback on ALTCHA failure.
function provider(env: Env) {
  if (env.ALTCHA_ENABLED === 'true') return 'altcha'
  if (env.ALTCHA_ENABLED && env.ALTCHA_ENABLED !== 'false') throw new ApiError('人机验证配置有误。', 503)
  return env.TURNSTILE_ENABLED === 'true' ? 'turnstile' : 'disabled'
}

export async function verificationConfig(request: Request, env: Env) {
  const params = new URL(request.url).searchParams
  if (params.get('purpose') === 'auth') return json({ enabled: false, purpose: 'auth' })
  const selected = provider(env)
  if (selected === 'altcha') {
    const config = altchaConfig(request, env)
    if (params.get('challenge') === 'altcha') {
      return json(await createAltchaChallenge(config, await owner(request)))
    }
    return json({ enabled: true, purpose, provider: selected })
  }
  if (params.has('challenge')) throw new ApiError('验证方式已更新，请重新验证。', 409)
  if (selected === 'turnstile') return json({ enabled: true, purpose, siteKey: turnstileConfig(request, env).siteKey })
  return json({ enabled: false, purpose })
}

export async function verifyOrderChallenge(request: Request, env: Env, ownerHash: string, data: Record<string, unknown>) {
  switch (provider(env)) {
    case 'altcha': return verifyAltcha(altchaConfig(request, env), env.INTEREST_DB, ownerHash, data.altcha)
    case 'turnstile': return verifyTurnstile(request, env, data.turnstileToken)
  }
}
