import { currencyGroups, currencyKey } from './currency-catalog'
import { marketIdByName, marketItemName, pairHistory, type MarketHistory } from './market'
import type { EconomySnapshot, Quote } from './intelligence'

export type TradeCurrency = 'Exalted Orb' | 'Chaos Orb' | 'Divine Orb'

export const TRADE_CURRENCIES: readonly TradeCurrency[] = ['Exalted Orb', 'Chaos Orb', 'Divine Orb']

export interface TriCurrencyValue {
  name: string
  category: string
  league: string
  source: 'exchange' | 'poe.ninja' | 'none'
  observedAt?: number
  stale?: boolean
  rates: Partial<Record<TradeCurrency, number>>
  trend: (number | null)[]
  trendPair?: string | null
  changePct?: number
  volume?: number | null
  listings?: number | null
  detailsId?: string | null
  ninjaCategory?: string
  exchangeId?: string
}

export interface MarketSearchResult {
  name: string
  category: string
  valuation: TriCurrencyValue
}

export interface MarketSignal {
  liquidity: 'high' | 'active' | 'thin' | 'unknown'
  liquidityLabel: string
  direction: 'up' | 'down' | 'flat'
  rangeLow?: number
  rangeHigh?: number
}

export interface CurrencyConversion {
  fromName: string
  toName: string
  quantity: number
  unitRate: number
  total: number
  inverseRate: number
  source: 'exchange' | 'poe.ninja' | 'mixed' | 'none'
}

export type PriceHistoryWindow = 7 | 3 | 1

export interface PriceHistoryRange {
  low: number
  high: number
  isValue: boolean
}

const NINJA_CATEGORY_LABELS: Record<string, string> = {
  Currency: 'Currency',
  Fragments: 'Fragments',
  Abyss: 'Abyssal bones',
  UncutGems: 'Uncut gems',
  LineageSupportGems: 'Lineage gems',
  Essences: 'Essences',
  SoulCores: 'Soul cores',
  Idols: 'Idols',
  Runes: 'Runes',
  Ritual: 'Omens',
  Expedition: 'Expedition',
  Delirium: 'Liquid emotions',
  Breach: 'Catalysts',
  Verisium: 'Verisium',
  UniqueWeapons: 'Unique weapons',
  UniqueArmours: 'Unique armour',
  UniqueAccessories: 'Unique accessories',
  UniqueFlasks: 'Unique flasks',
  UniqueCharms: 'Unique charms',
  UniqueJewels: 'Unique jewels',
  UniqueSanctumRelics: 'Unique relics',
  UniqueTablets: 'Unique tablets',
  PrecursorTablets: 'Precursor tablets',
}

const POPULAR_ITEMS = [
  'Divine Orb',
  'Exalted Orb',
  'Chaos Orb',
  'Mirror of Kalandra',
  'Orb of Annulment',
  'Fracturing Orb',
  'Vaal Orb',
  'Orb of Alchemy',
  'Regal Orb',
  'Orb of Chance',
]

const TRADE_CURRENCY_KEYS = new Map<string, TradeCurrency>(
  TRADE_CURRENCIES.map(currency => [currencyKey(currency), currency]),
)

const CATALOG_BY_KEY = new Map<string, { name: string; category: string }>()
for (const [group, rows] of currencyGroups) {
  for (const [name] of rows) {
    const key = currencyKey(name)
    if (!CATALOG_BY_KEY.has(key)) CATALOG_BY_KEY.set(key, { name, category: group })
  }
}

export function isTradeCurrency(value: unknown): value is TradeCurrency {
  return value === 'Exalted Orb' || value === 'Chaos Orb' || value === 'Divine Orb'
}

function asTradeCurrency(name: string | undefined | null): TradeCurrency | undefined {
  return name ? TRADE_CURRENCY_KEYS.get(currencyKey(name)) : undefined
}

function categoryLabel(raw: string): string {
  return NINJA_CATEGORY_LABELS[raw] ?? raw
}

function resolveLeague(
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
): string {
  const explicit = league?.trim()
  if (explicit) return explicit
  const snapLeague = snapshots.find(row => row.league.trim().length > 0)?.league
  if (snapLeague) return snapLeague
  const marketLeagues = market?.markets.map(row => row.league).filter(Boolean) ?? []
  if (marketLeagues.length) return [...new Set(marketLeagues)].sort()[0]
  return ''
}

function validPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function pickQuote(quotes: Quote[], targetKey: string): Quote | undefined {
  const matches = quotes.filter(q => currencyKey(q.name) === targetKey && validPositive(q.price))
  if (!matches.length) return undefined
  const clean = matches.filter(q => !q.variant && q.corrupted !== true)
  if (clean.length === 1) return clean[0]
  const unvaried = matches.filter(q => !q.variant)
  if (unvaried.length === 1) return unvaried[0]
  return clean[0] ?? unvaried[0] ?? matches[0]
}

function latestDirectExchangeRate(
  market: MarketHistory | null | undefined,
  league: string,
  fromName: string,
  toName: string,
): { rate: number; hour: number; spent: number; received: number; history: ReturnType<typeof pairHistory> } | undefined {
  if (!market || !league) return undefined
  const fromId = marketIdByName(market, league, fromName)
  const toId = marketIdByName(market, league, toName)
  if (!fromId || !toId || fromId === toId) return undefined
  const history = pairHistory(market.markets, league, fromId, toId)
  const latest = history.at(-1)
  if (!latest || !validPositive(latest.rate)) return undefined
  return { rate: latest.rate, hour: latest.hour, spent: latest.spent, received: latest.received, history }
}

/**
 * Builds a 3x3 observed conversion table among TradeCurrencies strictly within `league`.
 * `table[from][to]` = how many `to` orbs equal 1 `from` orb.
 */
function buildExchangeTradeMatrix(
  market: MarketHistory | null | undefined,
  league: string,
): Record<TradeCurrency, Partial<Record<TradeCurrency, number>>> {
  const matrix: Record<TradeCurrency, Partial<Record<TradeCurrency, number>>> = {
    'Exalted Orb': { 'Exalted Orb': 1 },
    'Chaos Orb': { 'Chaos Orb': 1 },
    'Divine Orb': { 'Divine Orb': 1 },
  }
  if (!market || !league) return matrix

  for (const from of TRADE_CURRENCIES) {
    for (const to of TRADE_CURRENCIES) {
      if (from === to) continue
      const direct = latestDirectExchangeRate(market, league, from, to)
      if (direct) matrix[from][to] = direct.rate
    }
  }

  // Allow a single observed pivot among the 3 trade currencies in the same league.
  for (const from of TRADE_CURRENCIES) {
    for (const to of TRADE_CURRENCIES) {
      if (from === to || matrix[from][to] !== undefined) continue
      for (const pivot of TRADE_CURRENCIES) {
        if (pivot === from || pivot === to) continue
        const a = matrix[from][pivot]
        const b = matrix[pivot][to]
        if (validPositive(a) && validPositive(b) && validPositive(a * b)) {
          matrix[from][to] = a * b
          break
        }
      }
    }
  }

  return matrix
}

function currencySnapshotValueInPrimary(snapshot: EconomySnapshot, currency: TradeCurrency): number | undefined {
  const primary = asTradeCurrency(snapshot.primary_name)
  if (primary === currency) return 1
  const quote = pickQuote(snapshot.quotes, currencyKey(currency))
  return quote && validPositive(quote.price) ? quote.price : undefined
}

function ninjaChangePct(trend: (number | null)[]): number | undefined {
  const valid = trend.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (valid.length < 2) return undefined
  return valid[valid.length - 1]
}

function evaluateNinjaCandidate(
  targetKey: string,
  league: string,
  snapshots: EconomySnapshot[],
  market: MarketHistory | null | undefined,
  now: number,
): TriCurrencyValue | undefined {
  const scoped = league ? snapshots.filter(s => s.league === league) : snapshots
  if (!scoped.length) return undefined

  // Prefer freshest non-warning snapshot that contains a match.
  const sorted = [...scoped].sort((a, b) => {
    const aWarn = a.warning ? 1 : 0
    const bWarn = b.warning ? 1 : 0
    if (aWarn !== bWarn) return aWarn - bWarn
    return b.observed_at - a.observed_at
  })

  let matchedSnapshot: EconomySnapshot | undefined
  let matchedQuote: Quote | undefined
  for (const snap of sorted) {
    const q = pickQuote(snap.quotes, targetKey)
    if (q) {
      matchedSnapshot = snap
      matchedQuote = q
      break
    }
  }
  if (!matchedSnapshot || !matchedQuote) {
    const primarySnap = sorted.find(s => s.category === 'Currency' && currencyKey(s.primary_name) === targetKey)
    if (!primarySnap) return undefined
    matchedSnapshot = primarySnap
    matchedQuote = { id: primarySnap.primary, name: primarySnap.primary_name, price: 1, trend: [] }
  }

  const primaryCurrency = asTradeCurrency(matchedSnapshot.primary_name)
  const selfCurrency = asTradeCurrency(matchedQuote.name)
  const rates: Partial<Record<TradeCurrency, number>> = {}
  if (selfCurrency) rates[selfCurrency] = 1
  if (primaryCurrency) {
    rates[primaryCurrency] = selfCurrency === primaryCurrency ? 1 : matchedQuote.price
  }

  // Derive cross-rates using same-league Currency snapshots (checking all Currency snapshots so a focused single-quote wrapper never hides full trade-currency quotes).
  const currencySnaps = sorted.filter(s => s.category === 'Currency')
  if (primaryCurrency && rates[primaryCurrency] !== undefined) {
    const baseValue = rates[primaryCurrency]!
    for (const currencySnap of currencySnaps) {
      const primaryInCur = currencySnapshotValueInPrimary(currencySnap, primaryCurrency)
      if (!validPositive(primaryInCur)) continue
      for (const tc of TRADE_CURRENCIES) {
        if (rates[tc] !== undefined) continue
        const tcInCur = currencySnapshotValueInPrimary(currencySnap, tc)
        if (validPositive(tcInCur)) {
          const derived = baseValue * (primaryInCur / tcInCur)
          if (validPositive(derived)) rates[tc] = derived
        }
      }
      if (TRADE_CURRENCIES.every(tc => rates[tc] !== undefined)) break
    }
  }

  // Fallback for any still-missing trade currency: use real observed GGG Exchange pairs in the SAME league.
  if (primaryCurrency && rates[primaryCurrency] !== undefined) {
    const missing = TRADE_CURRENCIES.some(tc => rates[tc] === undefined)
    if (missing && market && league) {
      const exchangeMatrix = buildExchangeTradeMatrix(market, league)
      for (const tc of TRADE_CURRENCIES) {
        if (rates[tc] !== undefined) continue
        const cross = exchangeMatrix[primaryCurrency][tc]
        if (validPositive(cross)) {
          const derived = rates[primaryCurrency]! * cross
          if (validPositive(derived)) rates[tc] = derived
        }
      }
    }
  }

  const trend = Array.isArray(matchedQuote.trend) ? matchedQuote.trend : []
  const stale = Boolean(matchedSnapshot.warning) || (now - matchedSnapshot.observed_at > 2 * 60 * 60 * 1000)

  return {
    name: matchedQuote.name,
    category: categoryLabel(matchedSnapshot.category),
    league: matchedSnapshot.league,
    source: 'poe.ninja',
    observedAt: matchedSnapshot.observed_at,
    stale,
    rates,
    trend,
    trendPair: matchedQuote.trend_pair ?? matchedSnapshot.primary_name,
    changePct: ninjaChangePct(trend),
    volume: matchedQuote.volume ?? null,
    listings: matchedQuote.listings ?? null,
    detailsId: matchedQuote.details_id ?? null,
    ninjaCategory: matchedSnapshot.category,
  }
}

export function lookupNinjaValuation(name: string, snapshots: EconomySnapshot[], league: string) {
  return evaluateNinjaCandidate(currencyKey(name), league, snapshots, undefined, Date.now())
}

function evaluateExchangeCandidate(
  name: string,
  targetKey: string,
  league: string,
  market: MarketHistory | null | undefined,
  now: number,
): TriCurrencyValue | undefined {
  if (!market || !league) return undefined
  const itemId = marketIdByName(market, league, name)
  if (!itemId) return undefined

  const canonicalName = marketItemName(market, itemId) || name
  const selfCurrency = asTradeCurrency(canonicalName)
  const rates: Partial<Record<TradeCurrency, number>> = {}
  if (selfCurrency) rates[selfCurrency] = 1

  let latestHour = 0
  let bestHistory: ReturnType<typeof pairHistory> = []
  let bestTrendCurrency: TradeCurrency | undefined
  let bestSpent: number | null = null
  const directCurrencies: TradeCurrency[] = []

  // First pass: direct observed completed-hour pairs against each TradeCurrency.
  for (const tc of TRADE_CURRENCIES) {
    if (tc === selfCurrency) continue
    const tcId = marketIdByName(market, league, tc)
    if (!tcId || tcId === itemId) continue
    const history = pairHistory(market.markets, league, itemId, tcId)
    const latest = history.at(-1)
    if (!latest || !validPositive(latest.rate)) continue
    rates[tc] = latest.rate
    directCurrencies.push(tc)
    if (latest.hour > latestHour) latestHour = latest.hour
    const betterTrend = history.length > bestHistory.length ||
      (history.length === bestHistory.length && latest.spent > (bestSpent ?? -1))
    if (betterTrend) {
      bestHistory = history
      bestTrendCurrency = tc
      bestSpent = latest.spent
    }
  }

  // Second pass: derive missing trade currency rates strictly via observed same-league trade-currency pairs.
  if (directCurrencies.length > 0 || selfCurrency) {
    const matrix = buildExchangeTradeMatrix(market, league)
    const pivots: TradeCurrency[] = selfCurrency ? [selfCurrency, ...directCurrencies] : directCurrencies
    for (const targetTc of TRADE_CURRENCIES) {
      if (rates[targetTc] !== undefined) continue
      for (const pivot of pivots) {
        const base = rates[pivot]
        const cross = matrix[pivot][targetTc]
        if (validPositive(base) && validPositive(cross) && validPositive(base * cross)) {
          rates[targetTc] = base * cross
          break
        }
      }
    }
  }

  // If the item appeared in this league's exchange only against non-trade items, do not pretend it has a price.
  const hasAnyNonSelfRate = TRADE_CURRENCIES.some(tc => tc !== selfCurrency && rates[tc] !== undefined)
  if (!hasAnyNonSelfRate && !selfCurrency) return undefined

  const observedSec = latestHour || market.observed_at
  const observedAt = observedSec > 0 ? observedSec * 1000 : undefined
  const stale = Boolean(market.warning) || (observedAt !== undefined && now - observedAt > 4 * 60 * 60 * 1000)

  let trend: (number | null)[] = []
  let changePct: number | undefined
  if (bestHistory.length >= 2 && validPositive(bestHistory[0].rate)) {
    const firstRate = bestHistory[0].rate
    trend = bestHistory.map(row => ((row.rate - firstRate) / firstRate) * 100)
    changePct = trend[trend.length - 1] ?? undefined
  }

  const catalogInfo = CATALOG_BY_KEY.get(targetKey)
  return {
    name: canonicalName,
    category: catalogInfo?.category ?? 'Currency Exchange',
    league,
    source: 'exchange',
    observedAt,
    stale,
    rates,
    trend,
    trendPair: bestTrendCurrency,
    changePct,
    volume: bestSpent,
    listings: null,
    detailsId: null,
    exchangeId: itemId,
  }
}

function rateCount(rates: Partial<Record<TradeCurrency, number>>): number {
  return TRADE_CURRENCIES.filter(tc => validPositive(rates[tc])).length
}

export function lookupCurrencyValuation(
  name: string,
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
): TriCurrencyValue {
  const trimmed = name.trim()
  const targetKey = currencyKey(trimmed)
  const activeLeague = resolveLeague(market, snapshots, league)
  const now = Date.now()

  const ninja = trimmed ? evaluateNinjaCandidate(targetKey, activeLeague, snapshots, market, now) : undefined
  const exchange = trimmed ? evaluateExchangeCandidate(trimmed, targetKey, activeLeague, market, now) : undefined

  if (ninja && exchange) {
    const ninjaCount = rateCount(ninja.rates)
    const exchangeCount = rateCount(exchange.rates)
    const ninjaFresh = !ninja.stale
    const exchangeFresh = !exchange.stale

    let pickNinja = true
    if (!ninjaFresh && exchangeFresh) {
      pickNinja = false
    } else if (ninjaFresh === exchangeFresh) {
      if (exchangeCount > ninjaCount) {
        pickNinja = false
      } else if (exchangeCount === ninjaCount && (exchange.observedAt ?? 0) > (ninja.observedAt ?? 0) && ninja.trend.length === 0 && exchange.trend.length > 0) {
        pickNinja = false
      }
    }

    if (pickNinja) {
      return {
        ...ninja,
        exchangeId: ninja.exchangeId ?? exchange.exchangeId,
      }
    }
    return {
      ...exchange,
      detailsId: exchange.detailsId ?? ninja.detailsId,
      ninjaCategory: exchange.ninjaCategory ?? ninja.ninjaCategory,
    }
  }

  if (ninja) return ninja
  if (exchange) return exchange

  const catalogInfo = CATALOG_BY_KEY.get(targetKey)
  const canonicalName = catalogInfo?.name ?? trimmed
  const selfCurrency = asTradeCurrency(canonicalName)
  const rates: Partial<Record<TradeCurrency, number>> = {}
  if (selfCurrency) rates[selfCurrency] = 1

  return {
    name: canonicalName,
    category: catalogInfo?.category ?? 'Currency',
    league: activeLeague,
    source: 'none',
    rates,
    trend: [],
  }
}

/** Display-only fallback. Conversion, copy, and logging callers use the selected league. */
export function lookupCurrencyCardValuation(
  name: string,
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league: string,
  preferredFallback = '',
): TriCurrencyValue {
  const leagues = new Set([preferredFallback, ...snapshots.map(row => row.league), ...(market?.markets.map(row => row.league) ?? [])])
  const leagueKey = league.toLowerCase()
  const exactLeague = [...leagues].find(candidate => candidate.toLowerCase() === leagueKey) ?? league
  const observed = (value: TriCurrencyValue) => value.source !== 'none' && TRADE_CURRENCIES.some(currency =>
    currencyKey(currency) !== currencyKey(value.name) && value.rates[currency] !== undefined)
  const value = lookupCurrencyValuation(name, market, snapshots, exactLeague)
  if (!league || observed(value)) return value
  for (const candidate of leagues) {
    if (!candidate || candidate.toLowerCase() === leagueKey) continue
    const fallback = lookupCurrencyValuation(name, market, snapshots, candidate)
    if (observed(fallback)) return fallback
  }
  return value
}

export function rateObservationIsStale(observedAt?: number, stale = false): boolean {
  return stale || (observedAt !== undefined && Date.now() - observedAt > 2 * 60 * 60 * 1000)
}

export function marketItemCandidates(
  query: string,
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
  includesCategory?: (category: string) => boolean,
) {
  const activeLeague = resolveLeague(market, snapshots, league)

  interface Candidate {
    key: string
    name: string
    category: string
    categoryKey: string
    priced: boolean
    priority: number
  }

  const candidates = new Map<string, Candidate>()
  const upsert = (name: string, category: string, priced: boolean) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const key = currencyKey(trimmed)
    const existing = candidates.get(key)
    const popIdx = POPULAR_ITEMS.findIndex(item => currencyKey(item) === key)
    const priority = popIdx >= 0 ? POPULAR_ITEMS.length - popIdx : 0
    if (existing) {
      if (priced && !existing.priced) {
        existing.priced = true
        existing.category = category
        existing.categoryKey = currencyKey(category)
      }
      return
    }
    candidates.set(key, {
      key,
      name: trimmed,
      category,
      categoryKey: currencyKey(category),
      priced,
      priority,
    })
  }

  // 1. All cached poe.ninja quotes in active league
  const scopedSnapshots = activeLeague ? snapshots.filter(s => s.league === activeLeague) : snapshots
  for (const snap of scopedSnapshots) {
    const cat = categoryLabel(snap.category)
    for (const quote of snap.quotes) {
      if (quote.variant) continue
      upsert(quote.name, cat, validPositive(quote.price))
    }
  }

  // 2. All cached GGG Exchange items in active league
  if (market && activeLeague) {
    const seenIds = new Set<string>()
    for (const row of market.markets) {
      if (row.league !== activeLeague) continue
      seenIds.add(row.from)
      seenIds.add(row.to)
    }
    for (const id of seenIds) {
      const label = marketItemName(market, id)
      if (!label) continue
      const cat = CATALOG_BY_KEY.get(currencyKey(label))?.category ?? 'Currency Exchange'
      upsert(label, cat, true)
    }
  }

  // 3. Offline currencyGroups catalog
  for (const [group, rows] of currencyGroups) {
    for (const [name] of rows) {
      upsert(name, group, false)
    }
  }

  const normalizedQuery = currencyKey(query)
  const tokens = normalizedQuery ? normalizedQuery.split(' ').filter(Boolean) : []

  const scored: { entry: Candidate; score: number }[] = []
  for (const entry of candidates.values()) {
    if (includesCategory && !includesCategory(entry.category)) continue
    if (!tokens.length) {
      const score = (entry.priority > 0 ? 500 + entry.priority * 20 : 0) + (entry.priced ? 100 : 0)
      scored.push({ entry, score })
      continue
    }

    const nameMatchesAll = tokens.every(token => entry.key.includes(token))
    const combinedMatchesAll = nameMatchesAll || tokens.every(token => entry.key.includes(token) || entry.categoryKey.includes(token))
    if (!combinedMatchesAll) continue

    let score = 0
    if (entry.key === normalizedQuery) score += 1000
    else if (entry.key.startsWith(normalizedQuery)) score += 500
    else if (nameMatchesAll) {
      const words = entry.key.split(' ')
      const allWordStarts = tokens.every(token => words.some(w => w.startsWith(token)))
      score += allWordStarts ? 300 : 180
    } else {
      score += 40
    }

    if (entry.priced) score += 90
    if (entry.priority > 0) score += entry.priority * 4
    // Favor shorter exact-feeling names slightly on tie
    score -= Math.min(entry.name.length, 60) * 0.25

    scored.push({ entry, score })
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
  return scored.map(({ entry }) => entry)
}

export function searchAllMarketItems(
  query: string,
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
  limit = 24,
): MarketSearchResult[] {
  const activeLeague = resolveLeague(market, snapshots, league)
  const maxResults = Math.max(1, Math.min(limit, 100))
  return marketItemCandidates(query, market, snapshots, activeLeague).slice(0, maxResults).map(entry => {
    const valuation = lookupCurrencyValuation(entry.name, market, snapshots, activeLeague)
    const category = valuation.source !== 'none' ? valuation.category : entry.category
    return {
      name: valuation.name || entry.name,
      category,
      valuation: { ...valuation, category },
    }
  })
}

function stableHash(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export function sparklineSvg(points: (number | null)[], width = 88, height = 24): string {
  const valid: { index: number; value: number }[] = []
  for (let i = 0; i < points.length; i++) {
    const v = points[i]
    if (typeof v === 'number' && Number.isFinite(v)) valid.push({ index: i, value: v })
  }
  if (valid.length < 2) return ''

  const w = Math.max(24, Math.round(width))
  const h = Math.max(12, Math.round(height))
  const padX = 3
  const padY = 3
  const innerW = w - padX * 2
  const innerH = h - padY * 2

  const firstIdx = valid[0].index
  const idxSpan = Math.max(1, valid[valid.length - 1].index - firstIdx)
  let min = valid[0].value
  let max = valid[0].value
  for (const pt of valid) {
    if (pt.value < min) min = pt.value
    if (pt.value > max) max = pt.value
  }
  const valSpan = max - min

  const coords = valid.map(pt => {
    const x = padX + ((pt.index - firstIdx) / idxSpan) * innerW
    const y = valSpan > 0 ? padY + (1 - (pt.value - min) / valSpan) * innerH : h / 2
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const
  })

  const delta = valid[valid.length - 1].value - valid[0].value
  const stroke = delta > 0.05 ? '#5ce08a' : delta < -0.05 ? '#ff6b6b' : '#e6c273'
  const linePoints = coords.map(([x, y]) => `${x},${y}`).join(' ')
  const firstCoord = coords[0]
  const lastCoord = coords[coords.length - 1]
  const baseY = Number((h - 1).toFixed(1))
  const areaPoints = `${firstCoord[0]},${baseY} ${linePoints} ${lastCoord[0]},${baseY}`
  const gradId = `sp-${stableHash(`${w}x${h}:${linePoints}`)}`

  return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Price trend" focusable="false">` +
    `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${stroke}" stop-opacity="0.34"/>` +
    `<stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>` +
    `</linearGradient></defs>` +
    `<polygon points="${areaPoints}" fill="url(#${gradId})"/>` +
    `<polyline points="${linePoints}" fill="none" stroke="${stroke}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${lastCoord[0]}" cy="${lastCoord[1]}" r="2.1" fill="${stroke}"/>` +
    `</svg>`
}

export function marketSignal(valuation: TriCurrencyValue): MarketSignal {
  const volume = typeof valuation.volume === 'number' && Number.isFinite(valuation.volume) && valuation.volume >= 0
    ? valuation.volume
    : undefined
  const listings = typeof valuation.listings === 'number' && Number.isFinite(valuation.listings) && valuation.listings >= 0
    ? valuation.listings
    : undefined

  let liquidity: MarketSignal['liquidity'] = 'unknown'
  let liquidityLabel = 'No volume data'
  if (valuation.source !== 'none' && (volume !== undefined || listings !== undefined)) {
    if ((listings !== undefined && listings >= 100) || (volume !== undefined && volume >= 500)) {
      liquidity = 'high'
      liquidityLabel = 'High liquidity'
    } else if ((listings !== undefined && listings >= 15) || (volume !== undefined && volume >= 50)) {
      liquidity = 'active'
      liquidityLabel = 'Active'
    } else {
      liquidity = 'thin'
      liquidityLabel = 'Thin market'
    }
  }

  const validTrend: number[] = []
  for (const pt of valuation.trend) {
    if (typeof pt === 'number' && Number.isFinite(pt)) validTrend.push(pt)
  }

  const observedChange = typeof valuation.changePct === 'number' && Number.isFinite(valuation.changePct)
    ? valuation.changePct
    : validTrend.length >= 2
      ? validTrend[validTrend.length - 1] - validTrend[0]
      : undefined

  const direction: MarketSignal['direction'] = observedChange === undefined
    ? 'flat'
    : observedChange >= 0.5
      ? 'up'
      : observedChange <= -0.5
        ? 'down'
        : 'flat'

  if (validTrend.length >= 2) {
    let rangeLow = validTrend[0]
    let rangeHigh = validTrend[0]
    for (const pt of validTrend) {
      if (pt < rangeLow) rangeLow = pt
      if (pt > rangeHigh) rangeHigh = pt
    }
    return { liquidity, liquidityLabel, direction, rangeLow, rangeHigh }
  }

  return { liquidity, liquidityLabel, direction }
}

export function convertBetweenCurrencies(
  fromName: string,
  toName: string,
  quantity: number,
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
): CurrencyConversion | undefined {
  if (!fromName.trim() || !toName.trim() || !validPositive(quantity)) return undefined
  const activeLeague = resolveLeague(market, snapshots, league)
  const fromVal = lookupCurrencyValuation(fromName, market, snapshots, activeLeague)
  const toVal = lookupCurrencyValuation(toName, market, snapshots, activeLeague)
  if (fromVal.league && toVal.league && fromVal.league !== toVal.league) return undefined

  let unitRate: number | undefined
  let source: CurrencyConversion['source'] = 'none'

  if (currencyKey(fromVal.name) === currencyKey(toVal.name)) {
    unitRate = 1
    source = fromVal.source
  } else if (isTradeCurrency(toVal.name) && fromVal.source !== 'none' && validPositive(fromVal.rates[toVal.name])) {
    unitRate = fromVal.rates[toVal.name]
    source = fromVal.source
  } else if (isTradeCurrency(fromVal.name) && toVal.source !== 'none' && validPositive(toVal.rates[fromVal.name])) {
    unitRate = 1 / toVal.rates[fromVal.name]!
    source = toVal.source
  } else {
    if (fromVal.source !== 'none' && toVal.source !== 'none') {
      for (const tc of TRADE_CURRENCIES) {
        const fromRate = fromVal.rates[tc]
        const toRate = toVal.rates[tc]
        if (validPositive(fromRate) && validPositive(toRate)) {
          unitRate = fromRate / toRate
          source = fromVal.source === toVal.source ? fromVal.source : 'mixed'
          break
        }
      }
    }
    if (unitRate === undefined && activeLeague) {
      const direct = latestDirectExchangeRate(market, activeLeague, fromVal.name, toVal.name)
      if (direct && validPositive(direct.rate)) {
        unitRate = direct.rate
        source = 'exchange'
      }
    }
  }

  if (!validPositive(unitRate)) return undefined
  const total = unitRate * quantity
  const inverseRate = 1 / unitRate
  if (!validPositive(total) || !validPositive(inverseRate)) return undefined

  return {
    fromName: fromVal.name,
    toName: toVal.name,
    quantity,
    unitRate,
    total,
    inverseRate,
    source,
  }
}

export function buildPriceHistorySeries(
  trend: (number | null)[],
  currentRate?: number,
  windowDays: PriceHistoryWindow = 7,
): { series: { index: number; value: number }[]; isValue: boolean } | undefined {
  const allValid: { index: number; pct: number }[] = []
  for (let i = 0; i < trend.length; i++) {
    const v = trend[i]
    if (typeof v === 'number' && Number.isFinite(v)) allValid.push({ index: i, pct: v })
  }
  if (allValid.length < 2) return undefined

  let valid = allValid
  if (windowDays === 3 && allValid.length >= 4) {
    valid = allValid.slice(-4)
  } else if (windowDays === 1 && allValid.length >= 2) {
    valid = allValid.slice(-2)
  }

  const lastPct = valid[valid.length - 1].pct
  const lastFactor = 1 + lastPct / 100
  const isValue = typeof currentRate === 'number' && Number.isFinite(currentRate) && currentRate > 0 && lastFactor > 0.05
  const series = valid.map(pt => ({
    index: pt.index,
    value: isValue ? (currentRate! / lastFactor) * (1 + pt.pct / 100) : pt.pct,
  }))
  return { series, isValue }
}

export function priceHistoryRange(
  trend: (number | null)[],
  currentRate?: number,
  windowDays: PriceHistoryWindow = 7,
): PriceHistoryRange | undefined {
  const built = buildPriceHistorySeries(trend, currentRate, windowDays)
  if (!built) return undefined
  let low = built.series[0].value
  let high = built.series[0].value
  for (const pt of built.series) {
    if (pt.value < low) low = pt.value
    if (pt.value > high) high = pt.value
  }
  return { low, high, isValue: built.isValue }
}

export function priceHistoryChartSvg(
  trend: (number | null)[],
  currentRate?: number,
  width = 420,
  height = 84,
  windowDays: PriceHistoryWindow = 7,
): string {
  const built = buildPriceHistorySeries(trend, currentRate, windowDays)
  if (!built) return ''
  const { series, isValue: useValues } = built

  let min = series[0].value
  let max = series[0].value
  for (const pt of series) {
    if (pt.value < min) min = pt.value
    if (pt.value > max) max = pt.value
  }
  const padSpan = (max - min) * 0.12 || Math.max(Math.abs(max) * 0.05, 0.5)
  const lo = useValues ? Math.max(0, min - padSpan) : min - padSpan
  const hi = max + padSpan
  const span = Math.max(1e-9, hi - lo)

  const leftPad = 46
  const rightPad = 10
  const topPad = 8
  const bottomPad = 10
  const plotW = width - leftPad - rightPad
  const plotH = height - topPad - bottomPad
  const firstIdx = series[0].index
  const idxSpan = Math.max(1, series[series.length - 1].index - firstIdx)

  const coords = series.map(pt => {
    const x = leftPad + ((pt.index - firstIdx) / idxSpan) * plotW
    const y = topPad + (1 - (pt.value - lo) / span) * plotH
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const
  })

  const fmtTick = (val: number) => useValues ? formatTriRate(val, 1) : (val > 0 ? '+' : '') + val.toFixed(0) + '%'
  const ticks = [hi, (hi + lo) / 2, lo].map((val, idx) => {
    const y = Number((topPad + (idx / 2) * plotH).toFixed(1))
    return `<line x1="${leftPad}" y1="${y}" x2="${width - rightPad}" y2="${y}" stroke="#272c3a" stroke-dasharray="2 3" stroke-width="1"/>` +
      `<text x="${leftPad - 6}" y="${Number((y + 3.5).toFixed(1))}" text-anchor="end" fill="#8993a8" font-size="10" font-family="inherit">${fmtTick(val)}</text>`
  }).join('')

  const linePoints = coords.map(([x, y]) => `${x},${y}`).join(' ')
  const first = coords[0]
  const last = coords[coords.length - 1]
  const baseY = Number((topPad + plotH).toFixed(1))
  const areaPoints = `${first[0]},${baseY} ${linePoints} ${last[0]},${baseY}`
  const gradId = `hc-${stableHash(`${width}x${height}:${linePoints}`)}`

  return `<svg class="history-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Observed price history" focusable="false">` +
    `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="#e8c373" stop-opacity="0.34"/>` +
    `<stop offset="100%" stop-color="#e8c373" stop-opacity="0.01"/>` +
    `</linearGradient></defs>` +
    ticks +
    `<polygon points="${areaPoints}" fill="url(#${gradId})"/>` +
    `<polyline points="${linePoints}" fill="none" stroke="#f0cd7e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${last[0]}" cy="${last[1]}" r="3.4" fill="#ffe7ad" stroke="#151821" stroke-width="1.5"/>` +
    `</svg>`
}

export function marketMovers(
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
  count = 3,
): { gainers: MarketSearchResult[]; decliners: MarketSearchResult[] } {
  const activeLeague = resolveLeague(market, snapshots, league)
  if (!activeLeague) return { gainers: [], decliners: [] }
  const seen = new Map<string, string>()
  for (const snap of snapshots) {
    if (snap.league !== activeLeague) continue
    for (const q of snap.quotes) {
      if (q.variant || q.corrupted === true) continue
      const k = currencyKey(q.name)
      if (!seen.has(k)) seen.set(k, q.name)
    }
  }
  if (market) {
    for (const row of market.markets) {
      if (row.league !== activeLeague) continue
      for (const id of [row.from, row.to]) {
        const label = marketItemName(market, id)
        if (!label) continue
        const k = currencyKey(label)
        if (!seen.has(k)) seen.set(k, label)
      }
    }
  }
  const scored: MarketSearchResult[] = []
  for (const name of seen.values()) {
    const valuation = lookupCurrencyValuation(name, market, snapshots, activeLeague)
    if (valuation.source === 'none' || valuation.changePct === undefined || !Number.isFinite(valuation.changePct)) continue
    if (Math.abs(valuation.changePct) < 0.5) continue
    scored.push({ name: valuation.name, category: valuation.category, valuation })
  }
  const gainers = scored
    .filter(row => (row.valuation.changePct ?? 0) > 0)
    .sort((a, b) => (b.valuation.changePct ?? 0) - (a.valuation.changePct ?? 0) || a.name.localeCompare(b.name))
    .slice(0, count)
  const decliners = scored
    .filter(row => (row.valuation.changePct ?? 0) < 0)
    .sort((a, b) => (a.valuation.changePct ?? 0) - (b.valuation.changePct ?? 0) || a.name.localeCompare(b.name))
    .slice(0, count)
  return { gainers, decliners }
}

export interface BulkBagItem {
  name: string
  quantity: number
}

export interface BulkBagSummary {
  rows: { name: string; quantity: number; valuation: TriCurrencyValue }[]
  totals: Partial<Record<TradeCurrency, number>>
  missingByCurrency: Record<TradeCurrency, number>
  league: string
}

export function evaluateBulkBag(
  items: readonly BulkBagItem[],
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
): BulkBagSummary {
  const activeLeague = resolveLeague(market, snapshots, league)
  const totals: Partial<Record<TradeCurrency, number>> = {}
  const missingByCurrency: Record<TradeCurrency, number> = {
    'Exalted Orb': 0,
    'Chaos Orb': 0,
    'Divine Orb': 0,
  }
  const rows = items.map(item => {
    const quantity = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1
    const valuation = lookupCurrencyValuation(item.name, market, snapshots, activeLeague)
    for (const tc of TRADE_CURRENCIES) {
      const rate = valuation.rates[tc]
      if (rate !== undefined && Number.isFinite(rate) && rate >= 0) {
        totals[tc] = (totals[tc] ?? 0) + rate * quantity
      } else {
        missingByCurrency[tc]++
      }
    }
    return { name: valuation.name, quantity, valuation }
  })
  return { rows, totals, missingByCurrency, league: activeLeague }
}

export function formatTriRate(value: number | undefined, multiplier = 1): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '—'
  if (!Number.isFinite(multiplier) || multiplier < 0) return '—'
  const total = value * multiplier
  if (!Number.isFinite(total)) return '—'
  if (total === 0) return '0'
  if (total >= 1000) return Math.round(total).toLocaleString(undefined)
  if (total >= 100) return total.toLocaleString(undefined, { maximumFractionDigits: 1 })
  if (total >= 1) return total.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (total >= 0.01) return total.toLocaleString(undefined, { maximumFractionDigits: 3 })
  if (total >= 0.0001) {
    const decimals = Math.min(6, Math.max(3, -Math.floor(Math.log10(total)) + 2))
    return total.toLocaleString(undefined, { maximumFractionDigits: decimals })
  }
  return total.toExponential(1)
}
