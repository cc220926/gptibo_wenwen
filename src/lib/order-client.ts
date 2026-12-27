import { api } from './api'

export type VerificationProof = { turnstileToken: string } | { altcha: string }
export type VerificationState = { ready: boolean; proof?: VerificationProof }

// Catalog rendering can finish before the buyer cookie is set. Checkout and
// the initial order read must wait for the same client, even on fast opens.
let clientReady: Promise<unknown> | undefined
export function initializeClient() {
  return clientReady ??= api('/api/orders/client', {}).catch(e => { clientReady = undefined; throw e })
}

// Concurrent 401s for the same missing cookie must share one replacement.
export function refreshClient(previous: Promise<unknown>) {
  if (clientReady === previous) clientReady = undefined
  return initializeClient()
}
