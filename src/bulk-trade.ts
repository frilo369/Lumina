import data from './trade-bulk-tags.json'
import type { PriceCheckDraft } from './trade-search'

const tags = new Map(Object.entries(data.tags))
const haveTags = new Set(['exalted', 'chaos', 'divine'])

export interface BulkTradeLink {
  url: string
  wantName: string
  wantTag: string
  haveTag: string
  minimumStock?: number
  invalidChoice?: boolean
}

export function buildBulkTradeLink(draft: PriceCheckDraft): BulkTradeLink | undefined {
  let wantName = draft.itemBase || draft.itemName
  if (draft.mode === 'gem') {
    const level = draft.properties.find(p => p.key === 'gem_level')?.rolled
    if (!/^Uncut (?:Skill|Spirit|Support) Gem$/i.test(wantName) || !Number.isSafeInteger(level)) return undefined
    wantName += ' (Level ' + level + ')'
  } else if (draft.mode !== 'currency') return undefined
  if (draft.stats.some(s => s.enabled) || draft.observedUltimatumHint ||
     (draft.mode === 'currency' && draft.properties.some(p => p.enabled))) return undefined

  const wantTag = tags.get(wantName.trim().toLowerCase())
  if (!wantTag) return undefined
  const selected = draft.tradeOptions?.bulkHave
  const invalidChoice = selected !== undefined && (!haveTags.has(selected) || selected === wantTag)
  const chosen = invalidChoice ? draft.currency : selected ?? draft.currency
  const haveTag = haveTags.has(chosen) && chosen !== wantTag
    ? chosen : wantTag !== 'exalted' ? 'exalted' : 'divine'
  const stock = draft.tradeOptions?.minimumStock
  const minimumStock = typeof stock === 'number' && Number.isSafeInteger(stock) && stock > 0 && stock <= 999999 ? stock : undefined
  // This opens the official website on an explicit click. Never use this
  // seller-offer query as completed-exchange history or ordinary item asks.
  const query = {
    have: [haveTag], want: [wantTag],
    status: { option: draft.status === 'any' ? 'any' : 'online' },
    ...(minimumStock === undefined ? {} : { minimum: minimumStock }),
  }
  const url = new URL('https://www.pathofexile.com/trade2/exchange/poe2/' + encodeURIComponent(draft.league.trim() || 'Standard'))
  url.searchParams.set('q', JSON.stringify({ exchange: query }))
  return { url: url.href, wantName, wantTag, haveTag, minimumStock, ...(invalidChoice ? { invalidChoice } : {}) }
}
