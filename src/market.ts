import { currencyKey } from './currency-catalog'

export interface MarketRow {
  hour: number
  league: string
  from: string
  to: string
  from_volume: number
  to_volume: number
}
export interface MarketHistory {
  markets: MarketRow[]
  names?: Record<string, string>
  missing_hours: number
  observed_at: number
  saved: boolean
  warning: string | null
}

export interface MarketPair { league: string; from: string; to: string; fromName: string; toName: string }

export function marketPairKey(pair: MarketPair) {
  return JSON.stringify([pair.league, pair.from, pair.to])
}

export function parseMarketWatch(raw: string | null): MarketPair[] {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null')
    if (!Array.isArray(saved)) return []
    const pairs = new Map<string, MarketPair>()
    for (const row of saved.slice(0, 20)) {
      if (!row || ![row.league, row.from, row.to, row.fromName, row.toName].every(
        value => typeof value === 'string' && value.length > 0 && value.length <= 350,
      ) || row.from === row.to) continue
      const pair: MarketPair = { league: row.league, from: row.from, to: row.to, fromName: row.fromName, toName: row.toName }
      pairs.set(marketPairKey(pair), pair)
    }
    return [...pairs.values()]
  } catch { return [] }
}

export function marketIdByName(history: MarketHistory | undefined, league: string, name: string) {
  if (!history) return undefined
  const target = currencyKey(name)
  // Market identifiers are independent of the provider's display labels, and league history can omit an item.
  const ids = Object.entries({ ...currencyNames, ...history.names }).filter(([, label]) => target === currencyKey(label))
    .map(([id]) => id).filter(id => history.markets.some(row => row.league === league && (row.from === id || row.to === id)))
  return ids.length === 1 ? ids[0] : undefined
}

export function marketItemName(history: MarketHistory | undefined, id: string) {
  return history?.names && Object.hasOwn(history.names, id) ? history.names[id] :
    Object.hasOwn(currencyNames, id) ? currencyNames[id] : ''
}
export const currencyNames: Record<string, string> = {
  CurrencyModValues: 'Divine Orb',
  CurrencyAddModToRare: 'Exalted Orb',
  CurrencyRerollRare: 'Chaos Orb',
  CurrencyUpgradeToRare: 'Orb of Alchemy',
  CurrencyUpgradeMagicToRare: 'Regal Orb',
  CurrencyCorrupt: 'Vaal Orb',
  CurrencyUpgradeToMagic: 'Orb of Transmutation',
  CurrencyAddModToMagic: 'Orb of Augmentation',
}

export function pairHistory(markets: MarketRow[], league: string, from: string, to: string) {
  if (from === to) return []
  return markets.filter(row => row.league === league).flatMap(row => {
    const forward = row.from === from && row.to === to
    const reverse = row.to === from && row.from === to
    if (!forward && !reverse) return []
    const spent = forward ? row.from_volume : row.to_volume
    const received = forward ? row.to_volume : row.from_volume
    return Number.isSafeInteger(spent) && Number.isSafeInteger(received) && spent > 0 && received > 0 ? [{ hour: row.hour, spent, received, rate: received / spent }] : []
  }).sort((a, b) => a.hour - b.hour)
}
