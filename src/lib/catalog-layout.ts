type CatalogCard = { id: string; compact?: boolean }

export function swapGeminiWithCodexCredits<Card extends CatalogCard>(cards: Card[]): Card[] {
  const gemini = cards.find(card => card.id === 'gemini-contact')
  const credits = cards.find(card => card.id === 'codex-credits')
  if (!gemini || !credits) return cards
  return cards.map(card => card === gemini ? credits : card === credits ? gemini : card)
}

export function placeMuseBelowSms<Card extends CatalogCard>(cards: Card[], museId?: string): Array<Card & { museColumn?: 1 | 2 }> {
  const muse = cards.find(card => card.id === museId && !card.compact)
  if (!muse || !cards.some(card => card.id === 'codex-sms' && !card.compact)) return cards

  const reordered = cards.filter(card => card !== muse)
  const smsIndex = reordered.findIndex(card => card.id === 'codex-sms')
  let groupStart = smsIndex
  while (groupStart > 0 && !reordered[groupStart - 1].compact) groupStart--
  const museColumn = (smsIndex - groupStart) % 2 === 0 ? 1 : 2
  const next = reordered[smsIndex + 1]
  const insertAt = smsIndex + (next && !next.compact ? 2 : 1)
  return [...reordered.slice(0, insertAt), { ...muse, museColumn }, ...reordered.slice(insertAt)]
}

/** Category filter of every built-in catalog card. The catalog's `matches()` calls read from here, so a card's filter is defined once. */
export const CARD_GROUP = {
  chatgpt: 'ai', 'codex-credits': 'tool', gemini: 'ai', duolingo: 'learning', 'x-premium': 'tool', gmail: 'mail', claude: 'ai', grok: 'ai', 'codex-sms': 'tool',
  // Main-store-only cards
  'gemini-contact': 'ai', 'claude-api-card': 'tool', 'apple-id': 'tool',
} as const satisfies Record<string, string>
export type BuiltInCard = keyof typeof CARD_GROUP

type FilledGroupsInput = {
  /** Built-in products in display order (normalized product order). */
  productIds: readonly string[]
  hiddenProductIds: readonly string[]
  /** Self-serve service products with the filter group their category maps to. */
  services: readonly { productId: string; group: string }[]
  /** Main store: Gemini is shown as a contact card instead of a subscription. */
  mainStoreCards: boolean
  includeClaudeApi?: boolean
}

/** Filter groups that have at least one card in this store when nothing is searched. */
export function filledCategoryGroups({ productIds, hiddenProductIds, services, mainStoreCards, includeClaudeApi = mainStoreCards }: FilledGroupsInput): Set<string> {
  const groups = new Set<string>(['all'])
  for (const id of productIds) {
    if (hiddenProductIds.includes(id) || !(id in CARD_GROUP)) continue
    if (id === 'gemini' && mainStoreCards) continue
    groups.add(CARD_GROUP[id as BuiltInCard])
  }
  for (const service of services) if (!hiddenProductIds.includes(service.productId)) groups.add(service.group)
  if (mainStoreCards) groups.add(CARD_GROUP['gemini-contact'])
  if (includeClaudeApi) groups.add(CARD_GROUP['claude-api-card'])
  return groups
}

/** Category buttons to show: every option while the catalog loads; afterwards only filled ones, plus the active filter. */
export function visibleCategoryOptions<Option extends { id: string }>(options: readonly Option[], filled: ReadonlySet<string>, active: string, catalogReady: boolean): Option[] {
  return catalogReady ? options.filter(option => filled.has(option.id) || option.id === active) : [...options]
}
