import type { PlanId } from './demo-orders.ts'
import { isCodexCreditsPlan } from '../../shared/codex-credits.ts'

export type PlanSelection = { id: PlanId; price: number }
type PurchaseOption = PlanSelection & { listed: boolean; enabled: boolean }

// Keep the SKU throughout a product visit. A removed offer must never inherit
// the platform's fallback price or turn into a different purchasable item.
export function resolvePurchasePlan<T extends PurchaseOption>(
  plans: T[], selected: PlanSelection | undefined, defaultId: PlanId, preferAvailable: boolean, hash: string,
): T {
  const current = plans.find(p => p.id === selected?.id)
  if (current && selected) {
    return current.listed ? current : { ...current, price: selected.price, enabled: false }
  }
  const credits = isCodexCreditsPlan(defaultId)
  if (preferAvailable || credits) {
    const requested = hash.slice(1).replace(/^plan-/, '')
    // A stale product link must not silently select a more expensive plan.
    const linked = plans.find(p => p.id === requested)
    if (linked) return linked.listed ? linked : { ...linked, enabled: false }
    // Keep the original 250-point default even when a smaller pack is listed.
    const primary = credits && plans.find(p => p.id === defaultId)
    if (primary && (!preferAvailable || (primary.listed && primary.enabled))) return primary
    const initial = plans.find(p => p.listed && p.enabled)
      ?? plans.find(p => p.listed)
    if (initial) return initial
  }
  return plans.find(p => p.id === defaultId)!
}
