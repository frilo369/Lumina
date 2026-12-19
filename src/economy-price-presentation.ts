import { currencyKey } from './currency-catalog'
import { buildEconomyTable, type EconomyTableOptions, type EconomyTableRow } from './economy-model'

const quotePriority = ['Divine Orb', 'Chaos Orb', 'Exalted Orb'] as const
type PriceMethod = NonNullable<EconomyTableRow['priceMethod']>

export interface EconomyPresentedPrice {
  amount: number
  quote: string
  /** A display-only price. Keep sorting on the original table row's fixed quote. */
  basis: string
  buy: { amount: number; name: string }
  for: { amount: number; name: string }
}

export const economyPriceBasisLabels: Record<PriceMethod, string> = {
  'completed-ratio': 'Completed exchange ratio',
  direct: 'Direct poe.ninja estimate',
  'same-overview-cross': 'Converted using rates from the same poe.ninja overview',
  'core-rate': 'poe.ninja reference currency rate',
}

/** One unit of the named item costs the quoted amount; never use an undocumented pair rate. */
export function presentEconomyPrice(row: EconomyTableRow): EconomyPresentedPrice | undefined {
  const { price, quote, priceMethod, name } = row
  if (price === undefined || !Number.isFinite(price) || price <= 0 || !quote?.trim() || !priceMethod) return
  return {
    amount: price, quote, basis: economyPriceBasisLabels[priceMethod],
    buy: { amount: 1, name }, for: { amount: price, name: quote },
  }
}

function sameObservation(a: EconomyTableRow, b: EconomyTableRow) {
  return a.id === b.id && a.source === b.source && a.league === b.league && a.category === b.category &&
    a.observedAt === b.observedAt && a.name === b.name
}

/**
 * Choose the largest verified display denomination with a price of at least
 * one unit. If all values are fractional, prefer the fixed quote (if known).
 * Candidate prices come from the same selected overview only; no market pair
 * inference, reciprocal guess, timestamp substitution or cross-league rates.
 * Completed GGG values always retain the exact completed pair and its units.
 * Create once per board-data update, not once per row.
 */
export function createEconomyPricePresenter(options: EconomyTableOptions) {
  const fixed = currencyKey(options.quote?.trim() || 'Exalted Orb')
  const indexes = new Map<string, Map<string, EconomyTableRow>>()
  const snapshots = [...(options.snapshots ?? [])]
  const league = options.league.trim()
  const now = options.now ?? Date.now()
  function alternates(quote: string) {
    let index = indexes.get(quote)
    if (!index) {
      const { rows } = buildEconomyTable({ ...options, quote, snapshots, league, now, market: undefined })
      index = new Map(rows.map(row => [row.id, row]))
      indexes.set(quote, index)
    }
    return index
  }
  return (row: EconomyTableRow): EconomyPresentedPrice | undefined => {
    const current = presentEconomyPrice(row)
    if (row.source === 'ggg-completed' || row.league !== league || !row.observedAt) return current
    let fractional: EconomyPresentedPrice | undefined
    for (const quote of quotePriority) {
      const key = currencyKey(quote)
      if (key === currencyKey(row.name)) continue
      const candidateRow = key === fixed && row.quote && currencyKey(row.quote) === fixed
        ? row : alternates(quote).get(row.id)
      const candidate = candidateRow && sameObservation(row, candidateRow) ? presentEconomyPrice(candidateRow) : undefined
      if (!candidate) continue
      if (candidate.amount >= 1) return candidate
      fractional = candidate
    }
    return (current && currencyKey(current.quote) !== currencyKey(row.name) ? current : undefined) ?? fractional ?? current
  }
}
