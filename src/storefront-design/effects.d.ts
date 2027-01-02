import type { PlanId } from '@/lib/demo-orders'
export type DesignState = {
  locale: 'zh-CN' | 'en'; t: (key: string, values?: Record<string, string | number>) => string
  detail: boolean; partner: boolean; selected: PlanId; prices: Record<string, string>
  navigate: (page: string, fragment?: string) => void; select: (id: PlanId) => void; buy: () => void; action: (action: string) => void
}
export function startEffects(root: ShadowRoot, get: () => DesignState): {
  present(): void; repaint(): void; dispose(): void
}
