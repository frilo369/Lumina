import { overviewUnits, snapshotExpired } from './economy-rates'
import { currencyGroups, currencyKey } from './currency-catalog'
import { indexedPairHistory, isPrivateLeague, leagueRank, marketIdByName, marketItemName, orderedMarketLeagues, pairHistory, preferredMarketLeague, type MarketHistory } from './market'
import type { Category, EconomySnapshot, Quote } from './intelligence'

export type TradeCurrency = 'Exalted Orb' | 'Chaos Orb' | 'Divine Orb'

export const TRADE_CURRENCIES: readonly TradeCurrency[] = ['Exalted Orb', 'Chaos Orb', 'Divine Orb']

export interface RateEvidence {
  observedAt?: number
  warning?: boolean
  source?: 'exchange' | 'poe.ninja' | 'mixed'
  stale?: boolean
}

function combineRateEvidence(a: RateEvidence, b: RateEvidence): RateEvidence {
  const times = [a.observedAt, b.observedAt].filter((n): n is number => n !== undefined)
  return {
    observedAt: times.length ? Math.min(...times) : undefined,
    warning: Boolean(a.warning || b.warning),
    source: !a.source ? b.source : !b.source || a.source === b.source ? a.source : 'mixed',
    ...(a.stale !== undefined || b.stale !== undefined ? { stale: Boolean(a.stale || b.stale) } : {}),
  }
}

export interface TriCurrencyValue {
  name: string
  category: string
  league: string
  source: 'exchange' | 'poe.ninja' | 'none'
  observedAt?: number
  stale?: boolean
  rates: Partial<Record<TradeCurrency, number>>
  rateEvidence?: Partial<Record<TradeCurrency, RateEvidence>>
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
  stale?: boolean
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
  Forgemarks: 'Forgemarks & bloodmarks',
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

const CATEGORY_BY_ALIAS = new Map<string, Category>()
for (const [key, label] of Object.entries(NINJA_CATEGORY_LABELS)) {
  const cat = key as Category
  CATEGORY_BY_ALIAS.set(key.toLowerCase(), cat)
  CATEGORY_BY_ALIAS.set(label.toLowerCase(), cat)
}
CATEGORY_BY_ALIAS.set('uncut gems', 'UncutGems')
CATEGORY_BY_ALIAS.set('soul cores', 'SoulCores')
CATEGORY_BY_ALIAS.set('lineage support gems', 'LineageSupportGems')

/** Maps a TriCurrency valuation's explicit `ninjaCategory` or display `category` to a supported poe.ninja `Category`. */
export function resolveNinjaCategory(valuation: Pick<TriCurrencyValue, 'ninjaCategory' | 'category'>): Category | undefined {
  const explicit = valuation.ninjaCategory?.trim()
  if (explicit) {
    const match = Object.hasOwn(NINJA_CATEGORY_LABELS, explicit)
      ? (explicit as Category)
      : CATEGORY_BY_ALIAS.get(explicit.toLowerCase())
    if (match) return match
  }
  const cat = valuation.category.trim()
  if (!cat) return undefined
  return Object.hasOwn(NINJA_CATEGORY_LABELS, cat)
    ? (cat as Category)
    : CATEGORY_BY_ALIAS.get(cat.toLowerCase())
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
  const preferred = market ? preferredMarketLeague(market.markets) : ''
  if (preferred) return preferred
  return ''
}

function validPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function pickQuote(quotes: Quote[], targetKey: string): Quote | undefined {
  const matches = quotes.filter(q => currencyKey(q.name) === targetKey && validPositive(q.price))
  if (!matches.length) return undefined
  const clean = matches.filter(q => !q.variant && q.corrupted !== true)
  return clean.length === 1 ? clean[0] : undefined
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
  const history = indexedPairHistory(market, league, fromId, toId)
  const latest = history.at(-1)
  if (!latest || !validPositive(latest.rate)) return undefined
  return { rate: latest.rate, hour: latest.hour, spent: latest.spent, received: latest.received, history }
}

type ExchangeTradeMatrix = Record<TradeCurrency, Partial<Record<TradeCurrency, { rate: number; evidence: RateEvidence }>>>
const exchangeMatrixCache = new WeakMap<MarketHistory, {
  rows: MarketHistory['markets']
  names: MarketHistory['names']
  count: number
  observed: number
  byLeague: Map<string, ExchangeTradeMatrix>
}>()

/**
 * Builds a 3x3 observed conversion table among TradeCurrencies strictly within `league`.
 * `table[from][to]` = how many `to` orbs equal 1 `from` orb.
 */
function buildExchangeTradeMatrix(
  market: MarketHistory | null | undefined,
  league: string,
  now = Date.now(),
): ExchangeTradeMatrix {
  if (!market || !league) {
    return {
      'Exalted Orb': { 'Exalted Orb': { rate: 1, evidence: {} } },
      'Chaos Orb': { 'Chaos Orb': { rate: 1, evidence: {} } },
      'Divine Orb': { 'Divine Orb': { rate: 1, evidence: {} } },
    }
  }
  const staleWindowMs = 4 * 60 * 60 * 1000
  let cache = exchangeMatrixCache.get(market)
  if (!cache || cache.rows !== market.markets || cache.names !== market.names ||
      cache.count !== market.markets.length || cache.observed !== market.observed_at) {
    cache = {
      rows: market.markets,
      names: market.names,
      count: market.markets.length,
      observed: market.observed_at,
      byLeague: new Map(),
    }
    exchangeMatrixCache.set(market, cache)
  }
  const hit = cache.byLeague.get(league)
  if (hit && Object.values(hit).every(row => Object.values(row).every(entry =>
    !entry?.evidence.observedAt || (now - entry.evidence.observedAt > staleWindowMs) === Boolean(entry.evidence.stale)))) {
    return hit
  }

  const matrix: ExchangeTradeMatrix = {
    'Exalted Orb': { 'Exalted Orb': { rate: 1, evidence: {} } },
    'Chaos Orb': { 'Chaos Orb': { rate: 1, evidence: {} } },
    'Divine Orb': { 'Divine Orb': { rate: 1, evidence: {} } },
  }

  for (const from of TRADE_CURRENCIES) {
    for (const to of TRADE_CURRENCIES) {
      if (from === to) continue
      const direct = latestDirectExchangeRate(market, league, from, to)
      if (direct && direct.hour * 1000 <= now + 300_000) matrix[from][to] = { rate: direct.rate, evidence: {
        observedAt: direct.hour * 1000,
        warning: Boolean(market.warning),
        source: 'exchange',
        stale: Boolean(market.warning) || now - direct.hour * 1000 > staleWindowMs,
      } }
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
        if (a && b && validPositive(a.rate * b.rate)) {
          matrix[from][to] = { rate: a.rate * b.rate, evidence: combineRateEvidence(a.evidence, b.evidence) }
          break
        }
      }
    }
  }

  cache.byLeague.set(league, matrix)
  return matrix
}

function currencySnapshotValueInPrimary(snapshot: EconomySnapshot, currency: TradeCurrency): number | undefined {
  const primary = asTradeCurrency(snapshot.primary_name)
  if (primary === currency) return 1
  const units = overviewUnits(snapshot, currency)
  if (units && validPositive(1 / units)) return 1 / units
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
  if (!league.trim() || !targetKey) return undefined
  const scoped = snapshots.filter(s => s.league === league && validPositive(s.observed_at) && s.observed_at <= now + 300_000)
  if (!scoped.length) return undefined

  const expired = (snap: EconomySnapshot) => snapshotExpired(snap, now)
  // Prefer a usable observation even when an expired one was fetched later.
  const sorted = [...scoped].sort((a, b) => {
    const freshness = Number(Boolean(a.warning) || expired(a)) - Number(Boolean(b.warning) || expired(b))
    if (freshness) return freshness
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
  const rateEvidence: NonNullable<TriCurrencyValue['rateEvidence']> = {}
  const snapshotEvidence = (snap: EconomySnapshot): RateEvidence => ({
    observedAt: snap.observed_at,
    warning: Boolean(snap.warning) || expired(snap),
    source: 'poe.ninja',
    stale: Boolean(snap.warning) || expired(snap),
  })
  const baseEvidence = snapshotEvidence(matchedSnapshot)
  const rates: Partial<Record<TradeCurrency, number>> = {}
  if (selfCurrency) rates[selfCurrency] = 1
  if (primaryCurrency) {
    // Currency lines are independently rounded. Use the same denominator in
    // both directions so swapping a pair cannot change the implied price.
    const units = selfCurrency && matchedSnapshot.category === 'Currency'
      ? overviewUnits(matchedSnapshot, selfCurrency) : undefined
    rates[primaryCurrency] = selfCurrency === primaryCurrency ? 1
      : units && validPositive(1 / units) ? 1 / units : matchedQuote.price
    rateEvidence[primaryCurrency] = selfCurrency === primaryCurrency ? {} : baseEvidence
  }

  // Core rates express units per primary. Use the selected overview before
  // combining observations taken at different times or from other sources.
  if (primaryCurrency && !baseEvidence.stale) {
    for (const currency of TRADE_CURRENCIES) {
      if (rates[currency] !== undefined) continue
      const units = overviewUnits(matchedSnapshot, currency)
      const derived = units && rates[primaryCurrency]! * units
      if (validPositive(derived)) {
        rates[currency] = derived
        rateEvidence[currency] = baseEvidence
      }
    }
  }

  // Derive cross-rates using same-league Currency snapshots, preferring fresh snapshots over stale ones.
  const currencySnaps = sorted.filter(s => s.category === 'Currency')
  const exchangeMatrixForCross = market && league ? buildExchangeTradeMatrix(market, league, now) : undefined
  if (primaryCurrency && rates[primaryCurrency] !== undefined) {
    const baseValue = rates[primaryCurrency]!
    for (const currencySnap of currencySnaps) {
      const snapEv = snapshotEvidence(currencySnap)
      if (snapEv.stale) continue
      const primaryInCur = currencySnapshotValueInPrimary(currencySnap, primaryCurrency)
      if (!validPositive(primaryInCur)) continue
      for (const tc of TRADE_CURRENCIES) {
        if (rates[tc] !== undefined) continue
        const tcInCur = currencySnapshotValueInPrimary(currencySnap, tc)
        if (validPositive(tcInCur)) {
          const derived = baseValue * (primaryInCur / tcInCur)
          if (validPositive(derived)) {
            rates[tc] = derived
            rateEvidence[tc] = combineRateEvidence(rateEvidence[primaryCurrency] ?? {}, snapEv)
          }
        }
      }
      if (TRADE_CURRENCIES.every(tc => rates[tc] !== undefined)) break
    }
  }

  // Fill any missing trade currency via fresh observed GGG Exchange pairs before falling back to stale Currency snapshots.
  if (primaryCurrency && rates[primaryCurrency] !== undefined && exchangeMatrixForCross) {
    for (const tc of TRADE_CURRENCIES) {
      if (rates[tc] !== undefined) continue
      const cross = exchangeMatrixForCross[primaryCurrency][tc]
      if (cross && !cross.evidence.warning && cross.evidence.observedAt !== undefined &&
          now - cross.evidence.observedAt <= 4 * 60 * 60 * 1000) {
        const derived = rates[primaryCurrency]! * cross.rate
        if (validPositive(derived)) {
          rates[tc] = derived
          rateEvidence[tc] = combineRateEvidence(rateEvidence[primaryCurrency] ?? {}, cross.evidence)
        }
      }
    }
  }

  // Last resort: stale same-league Currency snapshots, own core.rates, then any remaining GGG Exchange pairs.
  if (primaryCurrency && rates[primaryCurrency] !== undefined) {
    const baseValue = rates[primaryCurrency]!
    for (const currencySnap of currencySnaps) {
      const snapEv = snapshotEvidence(currencySnap)
      if (!snapEv.stale) continue
      const primaryInCur = currencySnapshotValueInPrimary(currencySnap, primaryCurrency)
      if (!validPositive(primaryInCur)) continue
      for (const tc of TRADE_CURRENCIES) {
        if (rates[tc] !== undefined) continue
        const tcInCur = currencySnapshotValueInPrimary(currencySnap, tc)
        if (validPositive(tcInCur)) {
          const derived = baseValue * (primaryInCur / tcInCur)
          if (validPositive(derived)) {
            rates[tc] = derived
            rateEvidence[tc] = combineRateEvidence(rateEvidence[primaryCurrency] ?? {}, snapEv)
          }
        }
      }
      if (TRADE_CURRENCIES.every(tc => rates[tc] !== undefined)) break
    }
    if (baseEvidence.stale) {
      for (const currency of TRADE_CURRENCIES) {
        if (rates[currency] !== undefined) continue
        const units = overviewUnits(matchedSnapshot, currency)
        const derived = units && rates[primaryCurrency]! * units
        if (validPositive(derived)) {
          rates[currency] = derived
          rateEvidence[currency] = baseEvidence
        }
      }
    }
    const missing = TRADE_CURRENCIES.some(tc => rates[tc] === undefined)
    if (missing && exchangeMatrixForCross) {
      for (const tc of TRADE_CURRENCIES) {
        if (rates[tc] !== undefined) continue
        const cross = exchangeMatrixForCross[primaryCurrency][tc]
        if (cross) {
          const derived = rates[primaryCurrency]! * cross.rate
          if (validPositive(derived)) {
            rates[tc] = derived
            rateEvidence[tc] = combineRateEvidence(rateEvidence[primaryCurrency] ?? {}, cross.evidence)
          }
        }
      }
    }
  }

  const trend = Array.isArray(matchedQuote.trend) ? matchedQuote.trend : []
  const anyDerivedStale = Object.values(rateEvidence).some(ev => ev?.stale)
  const stale = Boolean(baseEvidence.stale) ||
    (!Object.keys(rates).some(tc => tc !== selfCurrency && !rateEvidence[tc as TradeCurrency]?.stale) && anyDerivedStale)

  return {
    name: matchedQuote.name,
    category: categoryLabel(matchedSnapshot.category),
    league: matchedSnapshot.league,
    source: 'poe.ninja',
    observedAt: matchedSnapshot.observed_at,
    stale,
    rates, rateEvidence,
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
  const rateEvidence: NonNullable<TriCurrencyValue['rateEvidence']> = {}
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
    const history = indexedPairHistory(market, league, itemId, tcId).filter(h => h.hour * 1000 <= now + 300_000)
    const latest = history.at(-1)
    if (!latest || !validPositive(latest.rate)) continue
    rates[tc] = latest.rate
    rateEvidence[tc] = {
      observedAt: latest.hour * 1000,
      warning: Boolean(market.warning),
      source: 'exchange',
      stale: Boolean(market.warning) || now - latest.hour * 1000 > 4 * 60 * 60 * 1000,
    }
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
    const matrix = buildExchangeTradeMatrix(market, league, now)
    const pivots: TradeCurrency[] = selfCurrency ? [selfCurrency, ...directCurrencies] : directCurrencies
    for (const targetTc of TRADE_CURRENCIES) {
      if (rates[targetTc] !== undefined) continue
      for (const pivot of pivots) {
        const base = rates[pivot]
        const cross = matrix[pivot][targetTc]
        if (validPositive(base) && cross && validPositive(base * cross.rate)) {
          rates[targetTc] = base * cross.rate
          rateEvidence[targetTc] = combineRateEvidence(rateEvidence[pivot] ?? {}, cross.evidence)
          break
        }
      }
    }
  }

  // If the item appeared in this league's exchange only against non-trade items, do not pretend it has a price.
  const hasAnyNonSelfRate = TRADE_CURRENCIES.some(tc => tc !== selfCurrency && rates[tc] !== undefined)
  if (!hasAnyNonSelfRate) return undefined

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
    rates, rateEvidence,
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
  now = Date.now(),
): TriCurrencyValue {
  const trimmed = name.trim()
  const targetKey = currencyKey(trimmed)
  const activeLeague = resolveLeague(market, snapshots, league)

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
  const orderedAll = [
    preferredFallback,
    ...snapshots.map(row => row.league),
    ...orderedMarketLeagues(market?.markets ?? []),
  ].filter(Boolean)
  const leagues = new Set(orderedAll)
  const leagueKey = league.toLowerCase()
  const exactLeague = [...leagues].find(candidate => candidate.toLowerCase() === leagueKey) ?? league
  const observed = (value: TriCurrencyValue) => value.source !== 'none' && TRADE_CURRENCIES.some(currency =>
    currencyKey(currency) !== currencyKey(value.name) && value.rates[currency] !== undefined)
  const value = lookupCurrencyValuation(name, market, snapshots, exactLeague)
  if (!league || observed(value)) return value
  const fallbackCandidates = [...leagues]
    .filter(candidate => candidate.toLowerCase() !== leagueKey && !isPrivateLeague(candidate))
    .sort((a, b) => {
      if (preferredFallback) {
        const aPref = a.toLowerCase() === preferredFallback.toLowerCase() ? 0 : 1
        const bPref = b.toLowerCase() === preferredFallback.toLowerCase() ? 0 : 1
        if (aPref !== bPref) return aPref - bPref
      }
      return leagueRank(a) - leagueRank(b)
    })
  for (const candidate of fallbackCandidates) {
    const fallback = lookupCurrencyValuation(name, market, snapshots, candidate)
    if (observed(fallback)) return fallback
  }
  return value
}

export function rateObservationIsStale(observedAt?: number, stale = false, source?: 'exchange' | 'poe.ninja' | 'mixed' | 'none'): boolean {
  const maxHours = source === 'exchange' ? 4 : 2
  return stale || (observedAt !== undefined && Date.now() - observedAt > maxHours * 60 * 60 * 1000)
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
      if (quote.variant || quote.corrupted) continue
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
  const segments: typeof coords[] = []
  for (let i = 0; i < valid.length; i++) {
    if (i === 0 || valid[i].index - valid[i - 1].index > 1) segments.push([])
    segments[segments.length - 1].push(coords[i])
  }
  const allPoints = coords.map(([x, y]) => `${x},${y}`).join(' ')
  const lastCoord = coords[coords.length - 1]
  const baseY = Number((h - 1).toFixed(1))
  const gradId = `sp-${stableHash(`${w}x${h}:${allPoints}`)}`
  const paths = segments.map((seg, idx) => {
    if (seg.length === 1) {
      return idx === segments.length - 1 ? '' : `<circle cx="${seg[0][0]}" cy="${seg[0][1]}" r="1.4" fill="${stroke}"/>`
    }
    const linePoints = seg.map(([x, y]) => `${x},${y}`).join(' ')
    const areaPoints = `${seg[0][0]},${baseY} ${linePoints} ${seg[seg.length - 1][0]},${baseY}`
    return `<polygon points="${areaPoints}" fill="url(#${gradId})"/>` +
      `<polyline points="${linePoints}" fill="none" stroke="${stroke}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>`
  }).join('')

  return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Price trend" focusable="false">` +
    `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${stroke}" stop-opacity="0.34"/>` +
    `<stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>` +
    `</linearGradient></defs>` +
    paths +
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

  const evidenceFor = (value: TriCurrencyValue, target: TradeCurrency): RateEvidence =>
    value.rateEvidence?.[target] ?? { observedAt: value.observedAt, warning: value.stale,
      source: value.source === 'none' ? undefined : value.source }
  const candidates: Array<{ unitRate: number; source: CurrencyConversion['source']; evidence: RateEvidence }> = []
  const offer = (unitRate: number | undefined, source: CurrencyConversion['source'], evidence: RateEvidence = {}) => {
    if (validPositive(unitRate)) candidates.push({ unitRate, source: evidence.source ?? source, evidence })
  }
  if (currencyKey(fromVal.name) === currencyKey(toVal.name)) {
    offer(1, 'none')
  } else {
    if (isTradeCurrency(toVal.name) && fromVal.source !== 'none') {
      offer(fromVal.rates[toVal.name], fromVal.source, evidenceFor(fromVal, toVal.name))
    }
    if (isTradeCurrency(fromVal.name) && toVal.source !== 'none') {
      const inverse = toVal.rates[fromVal.name]
      if (validPositive(inverse)) offer(1 / inverse, toVal.source, evidenceFor(toVal, fromVal.name))
    }
    if (fromVal.source !== 'none' && toVal.source !== 'none') {
      for (const tc of TRADE_CURRENCIES) {
        const fromRate = fromVal.rates[tc]
        const toRate = toVal.rates[tc]
        if (!validPositive(fromRate) || !validPositive(toRate)) continue
        offer(fromRate / toRate, fromVal.source === toVal.source ? fromVal.source : 'mixed',
          combineRateEvidence(evidenceFor(fromVal, tc), evidenceFor(toVal, tc)))
      }
    }
    const direct = latestDirectExchangeRate(market, activeLeague, fromVal.name, toVal.name)
    if (direct) offer(direct.rate, 'exchange', {
      observedAt: direct.hour * 1000, warning: Boolean(market?.warning),
    })
  }
  // Honor the preferred path when it is fresh. A stale leg should not mask a
  // verified fresh alternative; never infer freshness from a missing timestamp.
  const pick = candidates.find(({ source, evidence }) => validPositive(evidence.observedAt) &&
    !rateObservationIsStale(evidence.observedAt, evidence.stale ?? evidence.warning, source)) ?? candidates[0]
  if (!pick) return undefined
  const { unitRate, source, evidence } = pick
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
    stale: rateObservationIsStale(evidence.observedAt, evidence.stale ?? evidence.warning, source),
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
  if (windowDays === 3 || windowDays === 1) {
    const cutoff = Math.max(0, trend.length - 1 - windowDays)
    const sliced = allValid.filter(pt => pt.index >= cutoff)
    if (sliced.length >= 2) {
      valid = sliced
    } else if (trend.length > windowDays + 1) {
      return undefined
    }
  }

  const tail = trend.at(-1)
  const lastSlotValid = typeof tail === 'number' && Number.isFinite(tail)
  const lastPct = valid[valid.length - 1].pct
  const lastFactor = 1 + lastPct / 100
  const isValue = lastSlotValid && typeof currentRate === 'number' && Number.isFinite(currentRate) && currentRate > 0 && lastFactor > 0.05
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

  const segments: typeof coords[] = []
  for (let i = 0; i < series.length; i++) {
    if (i === 0 || series[i].index - series[i - 1].index > 1) segments.push([])
    segments[segments.length - 1].push(coords[i])
  }
  const allPoints = coords.map(([x, y]) => `${x},${y}`).join(' ')
  const last = coords[coords.length - 1]
  const baseY = Number((topPad + plotH).toFixed(1))
  const gradId = `hc-${stableHash(`${width}x${height}:${allPoints}`)}`
  const paths = segments.map((seg, idx) => {
    if (seg.length === 1) {
      return idx === segments.length - 1 ? '' : `<circle cx="${seg[0][0]}" cy="${seg[0][1]}" r="2.2" fill="#f0cd7e"/>`
    }
    const linePoints = seg.map(([x, y]) => `${x},${y}`).join(' ')
    const areaPoints = `${seg[0][0]},${baseY} ${linePoints} ${seg[seg.length - 1][0]},${baseY}`
    return `<polygon points="${areaPoints}" fill="url(#${gradId})"/>` +
      `<polyline points="${linePoints}" fill="none" stroke="#f0cd7e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  }).join('')

  return `<svg class="history-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Observed price history" focusable="false">` +
    `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="#e8c373" stop-opacity="0.34"/>` +
    `<stop offset="100%" stop-color="#e8c373" stop-opacity="0.01"/>` +
    `</linearGradient></defs>` +
    ticks +
    paths +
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
  const isThinNoise = (row: MarketSearchResult) =>
    row.valuation.listings != null && row.valuation.listings < 5 &&
    (row.valuation.volume == null || row.valuation.volume < 5)
  const gainers = scored
    .filter(row => (row.valuation.changePct ?? 0) > 0)
    .sort((a, b) => Number(isThinNoise(a)) - Number(isThinNoise(b)) ||
      (b.valuation.changePct ?? 0) - (a.valuation.changePct ?? 0) || a.name.localeCompare(b.name))
    .slice(0, count)
  const decliners = scored
    .filter(row => (row.valuation.changePct ?? 0) < 0)
    .sort((a, b) => Number(isThinNoise(a)) - Number(isThinNoise(b)) ||
      (a.valuation.changePct ?? 0) - (b.valuation.changePct ?? 0) || a.name.localeCompare(b.name))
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

// Reuse formatters selected by precision rather than creating one per market row.
const rateFormatters: (Intl.NumberFormat | undefined)[] = []
function rateWithDigits(value: number, maximumFractionDigits: number) {
  return (rateFormatters[maximumFractionDigits] ??=
    new Intl.NumberFormat(undefined, { maximumFractionDigits })).format(value)
}

export function formatTriRate(value: number | undefined, multiplier = 1): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '—'
  if (!Number.isFinite(multiplier) || multiplier < 0) return '—'
  const total = value * multiplier
  if (!Number.isFinite(total)) return '—'
  if (total === 0) return '0'
  if (total >= 1000) return Math.round(total).toLocaleString(undefined)
  if (total >= 100) return rateWithDigits(total, 1)
  if (total >= 1) return rateWithDigits(total, 2)
  if (total >= 0.01) return rateWithDigits(total, 3)
  if (total >= 0.0001) {
    const decimals = Math.min(6, Math.max(3, -Math.floor(Math.log10(total)) + 2))
    return rateWithDigits(total, decimals)
  }
  return total.toExponential(1)
}
