import { ApiError, type Env } from './platform.ts'
import { boundedResponseText } from './bounded-response.ts'

const action = 'order_create'
const unavailable = () => new ApiError('人机验证服务暂不可用，请稍后重试。', 503)

export function turnstileConfig(request: Request, env: Env) {
  const hostname = new URL(request.url).hostname
  const hosts = (env.TURNSTILE_HOSTNAMES ?? '').split(',').map(host => host.trim())
  if (!env.TURNSTILE_SITE_KEY?.trim() || !env.TURNSTILE_SECRET_KEY?.trim() || !hosts.includes(hostname)) throw unavailable()
  return { hostname, siteKey: env.TURNSTILE_SITE_KEY.trim(), secret: env.TURNSTILE_SECRET_KEY.trim() }
}

export async function verifyTurnstile(request: Request, env: Env, token: unknown) {
  const config = turnstileConfig(request, env)
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) throw new ApiError('请先完成人机验证，再继续下单。')
  const payload: Record<string, string> = { secret: config.secret, response: token }
  const ip = request.headers.get('CF-Connecting-IP')
  if (ip) payload.remoteip = ip
  let result: { success?: unknown; hostname?: unknown; action?: unknown; challenge_ts?: unknown; 'error-codes'?: unknown }
  let stage = 'network'
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      // Workers supports manual/follow, but throws before sending for "error".
      // Reject every non-200 below so no redirect can forward the private key.
      redirect: 'manual', signal: AbortSignal.timeout(8000),
    })
    stage = 'http-' + response.status
    if (response.status !== 200) { await response.body?.cancel(); throw new Error() }
    stage = 'response-body'
    const raw = await boundedResponseText(response, 16384)
    stage = 'response-json'
    result = JSON.parse(raw)
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error()
  } catch (error) {
    const kind = error instanceof Error && ['TypeError', 'SyntaxError', 'TimeoutError', 'AbortError', 'RangeError'].includes(error.name) ? error.name : 'Error'
    console.warn('Turnstile provider request failed', stage, kind)
    throw unavailable()
  }
  const providerError = Array.isArray(result['error-codes']) && result['error-codes'].find(code => ['missing-input-secret', 'invalid-input-secret', 'internal-error'].includes(code))
  if (providerError) {
    // Only provider-defined configuration/service codes; never log tokens, keys or bodies.
    console.warn('Turnstile provider unavailable', providerError)
    throw unavailable()
  }
  const timestamp = typeof result.challenge_ts === 'string' ? Date.parse(result.challenge_ts) : NaN
  const age = Date.now() - timestamp
  if (result.success !== true || result.hostname !== config.hostname || result.action !== action || !Number.isFinite(age) || age > 300000 || age < -60000) throw new ApiError('人机验证未通过或已过期，请重新验证。')
}
