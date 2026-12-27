import { createChallenge, randomInt, verifySolution, type Payload } from 'altcha-lib'
import { deriveKey } from 'altcha-lib/algorithms/web/pbkdf2'
import { ApiError, hash, type Database, type Env } from './platform.ts'

const lifetimeSeconds = 300
const invalid = () => new ApiError('人机验证未通过或已过期，请重新验证。')
type Config = { hostname: string; secret: string }

export function altchaConfig(request: Request, env: Env): Config {
  const hostname = new URL(request.url).hostname
  const hosts = env.ALTCHA_HOSTNAMES?.split(',').map(host => host.trim().toLowerCase())
  const secret = env.ALTCHA_HMAC_KEY?.trim()
  if (!hosts?.includes(hostname) || !secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new ApiError('人机验证服务暂不可用，请稍后重试。', 503)
  }
  return { hostname, secret }
}

// Bind the signed challenge to this checkout without exposing the buyer
// cookie or the owner identifier used by the orders table.
const buyerBinding = (ownerHash: string) => hash('altcha:order_create:' + ownerHash)

export async function createAltchaChallenge(config: Config, ownerHash: string) {
  return createChallenge({
    algorithm: 'PBKDF2/SHA-256',
    cost: 2500,
    counter: randomInt(1800, 600),
    deriveKey,
    expiresAt: Math.floor(Date.now() / 1000) + lifetimeSeconds,
    data: { purpose: 'order_create', hostname: config.hostname, buyer: await buyerBinding(ownerHash) },
    hmacSignatureSecret: config.secret,
  })
}

function decode(value: unknown): Payload {
  if (typeof value !== 'string' || !value || value.length > 2048) throw new ApiError('请先完成人机验证，再继续下单。')
  try {
    const payload = JSON.parse(atob(value))
    if (typeof payload?.challenge?.signature === 'string' && payload.challenge.parameters && payload.solution) return payload
  } catch { /* A malformed token is never a service error. */ }
  throw invalid()
}

export async function verifyAltcha(config: Config, db: Database, ownerHash: string, value: unknown) {
  const { challenge, solution } = decode(value)
  const { data, expiresAt, nonce } = challenge.parameters
  if (data?.purpose !== 'order_create' || data.hostname !== config.hostname || data.buyer !== await buyerBinding(ownerHash) ||
      typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() / 1000 ||
      typeof nonce !== 'string' || !/^[a-f0-9]{32}$/.test(nonce)) throw invalid()

  const result = await verifySolution({ challenge, solution, deriveKey, hmacSignatureSecret: config.secret })
  if (!result.verified) throw invalid()

  // Check expiry again at the atomic claim, including time spent in transit to D1.
  const claimed = await db.prepare(`INSERT INTO altcha_redemptions(nonce, expires_at)
    SELECT ?, ? WHERE ? > unixepoch() ON CONFLICT(nonce) DO NOTHING RETURNING nonce`)
    .bind(nonce, expiresAt, expiresAt).first()
  if (!claimed) throw invalid()
}
