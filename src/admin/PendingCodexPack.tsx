import { Button } from '@/components/ui/button'
import { CODEX_CREDITS } from '../../shared/codex-credits'

const id = 'codex-credits-1000'
const pack = CODEX_CREDITS[id]
type Plan = { product_id: string } & ({ id: string } | { plan: string })

// Only the platform catalog can initialize a price. Keep drafts out of bulk and partner edits.
export function PendingCodexPack({ plans, onEdit }: { plans: Plan[]; onEdit?: () => void }) {
  if (pack.priceCents !== null || plans.some(p => ('id' in p ? p.id : p.plan) === id)) return null
  if (onEdit) return <tr>
    <td>Codex 点数</td><td>{pack.points} 点</td><td>待定价</td>
    <td><span className="admin-pill">已下架</span></td><td>仅后台可见</td><td><Button variant="outline" onClick={onEdit}>编辑</Button></td>
  </tr>
  if (!plans.some(p => p.product_id === 'codex-credits')) return null
  return <p className="partner-notice">Codex 点数 · {pack.points} 点 · 待定价 · 已下架</p>
}
