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

// Native refreshes deliver a new snapshot. Keep its index local to that snapshot,
// and rebuild if a history is extended or its name table is replaced.
interface MarketIndex {
  rows: MarketRow[]
  names: MarketHistory['names']
  count: number
  observed: number
  leagues: Map<string, Map<string, string | null>>
  pairs: Map<string, Map<string, MarketRow[]>>
}
const marketIndices = new WeakMap<MarketHistory, MarketIndex>()

function ensureMarketIndex(history: MarketHistory): MarketIndex {
  let index = marketIndices.get(history)
  const rows = history.markets
  if (!index || index.rows !== rows || index.names !== history.names ||
      index.count !== rows.length || index.observed !== history.observed_at) {
    index = { rows, count: rows.length, names: history.names, observed: history.observed_at, leagues: new Map(), pairs: new Map() }
    marketIndices.set(history, index)
  }
  return index
}

export function marketIdByName(history: MarketHistory | undefined, league: string, name: string) {
  if (!history) return undefined
  const index = ensureMarketIndex(history)
  let matches = index.leagues.get(league)
  if (!matches) {
    matches = new Map()
    const ids = new Set<string>()
    for (const row of index.rows) {
      if (row.league !== league) continue
      ids.add(row.from)
      ids.add(row.to)
    }
    for (const id of ids) {
      const key = currencyKey(marketItemName(history, id))
      if (key) matches.set(key, matches.has(key) ? null : id)
    }
    index.leagues.set(league, matches)
  }
  return matches.get(currencyKey(name)) ?? undefined
}

export function indexedPairHistory(history: MarketHistory | null | undefined, league: string, from: string, to: string) {
  if (!history || !league || from === to) return []
  const index = ensureMarketIndex(history)
  let leaguePairs = index.pairs.get(league)
  if (!leaguePairs) {
    leaguePairs = new Map()
    for (const row of index.rows) {
      if (row.league !== league) continue
      if (!Number.isSafeInteger(row.from_volume) || !Number.isSafeInteger(row.to_volume) ||
          row.from_volume <= 0 || row.to_volume <= 0) continue
      const key = row.from < row.to ? `${row.from}\0${row.to}` : `${row.to}\0${row.from}`
      const bucket = leaguePairs.get(key)
      if (bucket) bucket.push(row)
      else leaguePairs.set(key, [row])
    }
    for (const bucket of leaguePairs.values()) {
      if (bucket.length > 1) bucket.sort((a, b) => a.hour - b.hour)
    }
    index.pairs.set(league, leaguePairs)
  }
  const key = from < to ? `${from}\0${to}` : `${to}\0${from}`
  const bucket = leaguePairs.get(key)
  if (!bucket?.length) return []
  return bucket.map(row => {
    const forward = row.from === from && row.to === to
    const spent = forward ? row.from_volume : row.to_volume
    const received = forward ? row.to_volume : row.from_volume
    return { hour: row.hour, spent, received, rate: received / spent }
  })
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

export function isPrivateLeague(league: string): boolean {
  return /\(PL\d+\)\s*$/i.test(league.trim())
}

export function leagueRank(league: string): number {
  const clean = league.trim()
  if (!clean) return 7
  if (isPrivateLeague(clean)) return 6
  const lower = clean.toLowerCase()
  if (lower === 'standard') return 2
  if (lower === 'hardcore') return 3
  if (lower === 'early access') return 4
  if (lower === 'hc early access' || lower === 'hardcore early access') return 5
  if (/^(?:hc|hardcore)\b/i.test(clean)) return 1
  return 0
}

export function orderedMarketLeagues(markets: readonly MarketRow[]): string[] {
  const counts = new Map<string, number>()
  for (const row of markets) {
    const clean = row.league.trim()
    if (!clean) continue
    counts.set(clean, (counts.get(clean) ?? 0) + 1)
  }
  return [...counts.keys()].sort((a, b) =>
    leagueRank(a) - leagueRank(b) ||
    (counts.get(b) ?? 0) - (counts.get(a) ?? 0) ||
    a.localeCompare(b),
  )
}

export function preferredMarketLeague(markets: readonly MarketRow[]): string {
  return orderedMarketLeagues(markets)[0] ?? ''
}

export function pairHistory(markets: MarketRow[], league: string, from: string, to: string) {
  if (from === to) return []
  const pairs: { hour: number; spent: number; received: number; rate: number }[] = []
  for (const row of markets) {
    if (row.league !== league) continue
    const forward = row.from === from && row.to === to
    const reverse = row.to === from && row.from === to
    if (!forward && !reverse) continue
    const spent = forward ? row.from_volume : row.to_volume
    const received = forward ? row.to_volume : row.from_volume
    if (Number.isSafeInteger(spent) && Number.isSafeInteger(received) && spent > 0 && received > 0) {
      pairs.push({ hour: row.hour, spent, received, rate: received / spent })
    }
  }
  return pairs.sort((a, b) => a.hour - b.hour)
}
