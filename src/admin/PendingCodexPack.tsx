import { CODEX_CREDITS } from '../../shared/codex-credits'

const id = 'codex-credits-1000'
const pack = CODEX_CREDITS[id]
type Plan = { product_id: string } & ({ id: string } | { plan: string })

// Display only. Never add an unpriced pack to editable offers or bulk price updates.
export function PendingCodexPack({ plans, tableRow = false }: { plans: Plan[]; tableRow?: boolean }) {
  if (pack.priceCents !== null || plans.some(p => ('id' in p ? p.id : p.plan) === id)) return null
  if (tableRow) return <tr>
    <td>Codex 点数</td><td>{pack.points} 点</td><td>待定价</td>
    <td><span className="admin-pill">已下架</span></td><td>仅后台可见</td><td>—</td>
  </tr>
  if (!plans.some(p => p.product_id === 'codex-credits')) return null
  return <p className="partner-notice">Codex 点数 · {pack.points} 点 · 待定价 · 已下架</p>
}
