import { listingTextRule } from './listing-text'
import { currencyKey } from './currency-catalog'
import type { EconomySnapshot } from './intelligence'
import type { MarketHistory } from './market'
import { lookupCurrencyValuation, TRADE_CURRENCIES, type TradeCurrency, type RateEvidence } from './market-valuation'
import type { TradeListing, TradePriceCheckResult } from './native'
import { coveredByTotal, currencyNameForTradeId, type TradeStatPool } from './trade-stats'
import { compilePriceCheckQuery, type PriceCheckDraft } from './trade-search'

// Trade uses short currency IDs. Preserve unfamiliar IDs for direct comparisons,
// but never let a blank or malformed token become an 'Unknown' currency market.
function hasAsk(row: TradeListing) {
  return typeof row.price_amount === 'number' && Number.isFinite(row.price_amount) && row.price_amount > 0 &&
    typeof row.price_currency === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(row.price_currency)
}

export function canVisitSeller(row: TradeListing) {
  return row.instant_buyout && !row.gone && !!row.account.trim() && !!row.item_base.trim() &&
    hasAsk(row)
}

// Use the actual ask and submitted league even when displaying a converted estimate.
// Travel is confirmed by the player on the official site. Searches can match identical items.
export function sellerTradeUrl(result: TradePriceCheckResult | null | undefined, id: string) {
  const row = result?.listings.find(item => item.id === id)
  const league = result?.league.trim()
  if (!league || league === '.' || league === '..' || !row || !canVisitSeller(row)) return
  const areaLevel = row.area_level
  const isUniqueNamed = row.rarity.toLowerCase() === 'unique' && !row.unidentified &&
    Boolean(row.item_name) && row.item_name.trim() !== row.item_base.trim()
  const payload = {
    query: {
      status: { option: 'securable' },
      type: row.item_base.trim(),
      ...(isUniqueNamed ? { name: row.item_name } : {}),
      filters: {
        ...(areaLevel ? { misc_filters: { filters: { area_level: { min: areaLevel, max: areaLevel } } } }
          : row.ilvl ? { type_filters: { filters: { ilvl: { min: row.ilvl, max: row.ilvl } } } } : {}),
        trade_filters: { filters: {
          account: { input: row.account.trim() },
          price: { option: row.price_currency, min: row.price_amount, max: row.price_amount },
        } },
      },
    },
    sort: { price: 'asc' },
  }
  return 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(league) +
    '?q=' + encodeURIComponent(JSON.stringify(payload))
}

export interface MarketRateSource {
  market: MarketHistory | null
  snapshots: EconomySnapshot[]
  league?: string
}

export interface AnalyzedListing {
  raw: TradeListing
  priceLabel: string
  currencyName: string
  currencyShort: string
  displayValue?: number
  secondaryLabel?: string
  ageMs: number
  ageLabel: string
  isStale: boolean
  isOutlier: boolean
  outlierReason?: string
  repeatSeller?: boolean
  staleConversion?: boolean
  staleConversionExcluded?: boolean
}

export interface PriceClusterBucket {
  label: string
  count: number
  pct: number
  isOutlier: boolean
  isMedian: boolean
}

export interface RelaxationSuggestion {
  kind: 'remove-max' | 'widen' | 'drop-base' | 'drop-stat' | 'drop-prop' | 'clear-price' | 'any-corrupted' | 'status-any' | 'clear-listed' | 'smart-match'
  param?: string
  label: string
}

export interface PriceExclusionCounts {
  rawFetched: number
  manuallyExcluded: number
  sampleFiltered: number
  textFiltered: number
  unavailable: number
  unpriced: number
  unconvertible: number
  staleRate: number
  lowOutlier: number
  repeatSeller: number
  included: number
}

export interface PriceSellerBreakdown {
  known: number
  anonymous: number
}

export interface PriceRecentWindow {
  windowHours: 24
  count: number
  olderCount: number
  unknownTimeCount: number
  knownSellers: number
  anonymous: number
  median?: number
  deltaPct?: number
}

export interface DeskScopeInfo {
  rawFetched: number
  manuallyExcluded: number
  sampleFiltered: number
  isDaySample?: boolean
}

export interface PriceCheckAnalysis {
  displayCurrency: string
  displayUnit: string
  rawFallback: boolean
  floor?: number
  low?: number
  median?: number
  high?: number
  rangeLabel: string
  medianLabel: string
  secondaryNote?: string
  fetchedCount: number
  comparableCount: number
  sampleCount: number
  unpricedCount: number
  unavailableCount: number
  unconvertibleCount: number
  unconvertibleCurrencies: string[]
  exclusions: PriceExclusionCounts
  sellerBreakdown: PriceSellerBreakdown
  recent24h: PriceRecentWindow
  tinySampleNote?: string
  conversionSource?: NonNullable<RateEvidence['source']>
  conversionObservedAt?: number
  conversionStale?: boolean
  exclusionNote?: string
  outlierCount: number
  outlierWarning?: string
  staleWarning?: string
  unknownAgeWarning?: string
  staleRateExclusion?: string
  sellerWarning?: string
  sellerPolicy?: { onePerSeller: boolean; repeats: number; alternateMedian: number }
  localNote?: string
  scopeNote?: string
  retainedSample?: string
  reliability: string
  highWarning?: string
  sparseWarning?: string
  listings: AnalyzedListing[]
  buckets: PriceClusterBucket[]
  relaxations: RelaxationSuggestion[]
  copyText?: string
  logPayload?: {
    league: string
    currency: TradeCurrency
    amount: number
    observedAt: number
    source: 'trade-asking'
    text: string
  }
}

const CURRENCY_SHORT: Record<string, string> = {
  'exalted orb': 'Ex',
  'divine orb': 'Div',
  'chaos orb': 'Ch',
  'orb of alchemy': 'Alch',
  'vaal orb': 'Vaal',
  'regal orb': 'Regal',
  'orb of annulment': 'Annul',
  'orb of chance': 'Chance',
  'orb of transmutation': 'Trans',
  'orb of augmentation': 'Aug',
  'mirror of kalandra': 'Mirror',
  'greater exalted orb': 'G.Ex',
  'perfect exalted orb': 'P.Ex',
  'greater chaos orb': 'G.Ch',
  'perfect chaos orb': 'P.Ch',
  "gemcutter's prism": 'GCP',
  "artificer's orb": 'Art',
}

export function shortUnitForCurrency(name: string): string {
  const key = name.trim().toLowerCase()
  return Object.hasOwn(CURRENCY_SHORT, key) ? CURRENCY_SHORT[key] : name.replace(/\s+Orb$/i, '').replace(/^Orb of\s+/i, '').slice(0, 8)
}

export function formatCompactPrice(val: number): string {
  if (!Number.isFinite(val)) return '—'
  if (val >= 1000) return Math.round(val).toLocaleString()
  if (val >= 100) return String(Math.round(val))
  if (val >= 10) return Number(val.toFixed(1)).toString()
  if (val > 0 && val < 0.0001) return '<0.0001'
  if (val > 0 && val < 0.1) return Number(val.toFixed(4)).toString()
  return Number(val.toFixed(2)).toString()
}

export function validatedListingTime(indexed: string | null | undefined, at: number): number | undefined {
  if (!indexed || !Number.isFinite(at) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(indexed)) return undefined
  const [year, month, day] = indexed.slice(0, 10).split('-').map(Number)
  if (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return undefined
  const parsed = Date.parse(indexed)
  // Small clock differences are normal; a far-future listing is not proof of a fresh ask.
  return Number.isFinite(parsed) && parsed <= at + 300_000 ? parsed : undefined
}

export function formatListingAge(indexedIso: string | null | undefined, nowMs = Date.now(), observedAt = nowMs): { ageMs: number; ageLabel: string; isStale: boolean } {
  const parsed = validatedListingTime(indexedIso, observedAt)
  if (parsed === undefined) return { ageMs: 0, ageLabel: '—', isStale: false }
  const ageMs = Math.max(0, nowMs - parsed)
  const mins = Math.floor(ageMs / 60_000)
  let ageLabel: string
  if (mins < 1) ageLabel = '<1m'
  else if (mins < 60) ageLabel = `${mins}m`
  else {
    const hours = Math.floor(mins / 60)
    if (hours < 24) ageLabel = `${hours}h`
    else {
      const days = Math.floor(hours / 24)
      ageLabel = days < 14 ? `${days}d` : `${Math.floor(days / 7)}w`
    }
  }
  return { ageMs, ageLabel, isStale: ageMs >= 72 * 3600_000 }
}

function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  if (sorted.length === 1) return sorted[0]
  const idx = (sorted.length - 1) * p
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sorted[lo]
  return sorted[lo] * (hi - idx) + sorted[hi] * (idx - lo)
}

type PricedAsk = AnalyzedListing & { displayValue: number }

function isPriced(row: AnalyzedListing): row is PricedAsk {
  return row.displayValue !== undefined && Number.isFinite(row.displayValue) && row.displayValue > 0
}

export function sellerKey(row: TradeListing) {
  return row.account.trim().toLowerCase()
}

// Input is ordered by converted price, then freshness. Blank account names
// cannot establish that two listings came from the same person.
function cheapestPerSeller(sorted: PricedAsk[]) {
  const seen = new Set<string>()
  return sorted.filter(row => {
    const id = sellerKey(row.raw)
    if (!id) return true
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

function flagLowAsks(sorted: PricedAsk[], unit: string): string | undefined {
  const offers = cheapestPerSeller(sorted).filter(row => sellerKey(row.raw))
  // Look for a gap after one or two sellers. Three sellers supporting the
  // lower band are evidence for retaining it, even in a wide market.
  const cap = Math.min(2, Math.floor(offers.length / 3), offers.length - 3)
  for (let cut = cap; cut >= 1; cut--) {
    const next = offers[cut].displayValue
    if (offers[cut - 1].displayValue >= next * 0.55) continue
    const ref = quantile(offers.slice(cut).map(row => row.displayValue), 0.5)
    const label = formatCompactPrice(ref) + ' ' + unit
    const low = sorted.filter(row => row.displayValue < next * 0.55)
    // Anonymous listings may independently corroborate the low band. Never
    // discard a whole band when its ownership cannot be established.
    if (low.some(row => !sellerKey(row.raw))) return
    for (const row of low) {
      row.isOutlier = true
      row.outlierReason = Math.round((1 - row.displayValue / ref) * 100) +
        '% below the remaining seller median (' + label + ')'
    }
    return low.length + (low.length === 1 ? ' ask is' : ' asks are') +
      ' more than 45% below the next seller’s ask. Excluded from the median. Remaining seller median ' + label + '.'
  }
}

function buildBuckets(rows: AnalyzedListing[], unit: string): PriceClusterBucket[] {
  const numeric = rows.filter(r => !r.repeatSeller && !r.staleConversionExcluded && r.displayValue !== undefined && Number.isFinite(r.displayValue))
  if (numeric.length < 2) return []

  const buckets: PriceClusterBucket[] = []
  const outliers = numeric.filter(r => r.isOutlier).sort((a, b) => a.displayValue! - b.displayValue!)
  const credible = numeric.filter(r => !r.isOutlier).sort((a, b) => a.displayValue! - b.displayValue!)

  if (outliers.length) {
    const minOut = outliers[0].displayValue!
    const maxOut = outliers[outliers.length - 1].displayValue!
    buckets.push({
      label: minOut === maxOut ? `${formatCompactPrice(minOut)} ${unit}` : `${formatCompactPrice(minOut)}–${formatCompactPrice(maxOut)} ${unit}`,
      count: outliers.length,
      pct: Math.round((outliers.length / numeric.length) * 100),
      isOutlier: true,
      isMedian: false,
    })
  }

  if (!credible.length) return buckets

  const minVal = credible[0].displayValue!
  const maxVal = credible[credible.length - 1].displayValue!
  const med = quantile(credible.map(r => r.displayValue!), 0.5)

  const pushLinearBins = (items: AnalyzedListing[], loBound: number, hiBound: number, maxBins: number) => {
    if (hiBound - loBound < Math.max(0.05, loBound * 0.08)) {
      const loStr = formatCompactPrice(loBound)
      const hiStr = formatCompactPrice(hiBound)
      buckets.push({
        label: loStr === hiStr ? `${loStr} ${unit}` : `${loStr}–${hiStr} ${unit}`,
        count: items.length,
        pct: Math.round((items.length / numeric.length) * 100),
        isOutlier: false,
        isMedian: med >= loBound - 1e-9 && med <= hiBound + 1e-9,
      })
      return
    }
    const binCount = Math.min(maxBins, Math.max(2, Math.ceil(Math.sqrt(items.length))))
    const span = hiBound - loBound
    const step = span / binCount
    for (let i = 0; i < binCount; i++) {
      const lo = loBound + step * i
      const hi = i === binCount - 1 ? hiBound : loBound + step * (i + 1)
      const count = items.filter(r => {
        const v = r.displayValue!
        return i === binCount - 1 ? v >= lo - 1e-9 && v <= hi + 1e-9 : v >= lo - 1e-9 && v < hi - 1e-9
      }).length
      if (!count) continue
      const loStr = formatCompactPrice(lo)
      const hiStr = formatCompactPrice(hi)
      buckets.push({
        label: loStr === hiStr ? `${loStr} ${unit}` : `${loStr}–${hiStr} ${unit}`,
        count,
        pct: Math.round((count / numeric.length) * 100),
        isOutlier: false,
        isMedian: med >= lo - 1e-9 && (i === binCount - 1 ? med <= hi + 1e-9 : med < hi - 1e-9),
      })
    }
  }

  if (credible.length >= 5) {
    const p75 = quantile(credible.map(r => r.displayValue!), 0.75)
    const highCap = Math.max(med * 2.5, p75 * 2)
    if (maxVal > highCap) {
      const core = credible.filter(r => r.displayValue! <= highCap)
      const highTail = credible.filter(r => r.displayValue! > highCap)
      if (core.length >= 3 && highTail.length >= 1) {
        pushLinearBins(core, core[0].displayValue!, core[core.length - 1].displayValue!, 3)
        const minTail = highTail[0].displayValue!
        const maxTail = highTail[highTail.length - 1].displayValue!
        buckets.push({
          label: minTail === maxTail ? `${formatCompactPrice(minTail)} ${unit}` : `${formatCompactPrice(minTail)}–${formatCompactPrice(maxTail)} ${unit}`,
          count: highTail.length,
          pct: Math.round((highTail.length / numeric.length) * 100),
          isOutlier: false,
          isMedian: false,
        })
        return buckets
      }
    }
  }

  pushLinearBins(credible, minVal, maxVal, 4)
  return buckets
}

export function buildRelaxationSuggestions(draft: PriceCheckDraft, total: number): RelaxationSuggestion[] {
  if (total > 2) return []
  const list: RelaxationSuggestion[] = []
  if (draft.currency) {
    list.push({
      kind: 'clear-price',
      label: draft.priceMin !== undefined || draft.priceMax !== undefined ? 'Clear buyout limit' : 'Any buyout currency',
    })
  }
  const hasAnyMax = draft.properties.some(p => p.enabled && !p.fixedBounds && p.min !== undefined && p.max !== undefined) ||
    draft.stats.some(s => s.enabled && s.min !== undefined && s.max !== undefined)
  if (draft.boundMode === 'range' && hasAnyMax) {
    list.push({
      kind: 'remove-max',
      label: 'Remove max caps (Min+)',
    })
  }
  const hasWidenable = draft.stats.some(s => s.enabled && !s.edited && s.rolled !== undefined &&
    s.key !== 'pseudo:map-affix-count' && s.key !== 'pseudo:uses-remaining') ||
    draft.properties.some(p => p.enabled && !p.edited && !p.fixedBounds && p.key !== 'gem_level' && p.key !== 'map_tier')
  if (draft.tolerance !== 'wide' && hasWidenable) {
    list.push({
      kind: 'widen',
      label: draft.tolerance === 'exact' || draft.tolerance === 'tier' || draft.tolerance === 'tight'
        ? 'Switch to Fair bounds'
        : 'Widen ranges',
    })
  }
  if (draft.matchBase && draft.category && draft.rarity !== 'Unique' && draft.mode !== 'currency' && draft.mode !== 'gem') {
    list.push({
      kind: 'drop-base',
      label: `Match any ${draft.itemClass}`,
    })
  }
  const enabledStats = [...draft.stats.filter(s => s.enabled)].sort((a, b) => a.priority - b.priority)
  if (enabledStats.length) {
    const weakest = enabledStats[0]
    list.push({
      kind: 'drop-stat',
      param: weakest.key,
      label: `Drop ${weakest.label.slice(0, 26)}`,
    })
  } else {
    const droppableProp = draft.properties.find(p => p.enabled && p.key !== 'map_tier' && p.key !== 'gem_level')
    if (droppableProp) {
      list.push({
        kind: 'drop-prop',
        param: droppableProp.key,
        label: `Drop ${droppableProp.label}`,
      })
    }
  }
  if (draft.tradeOptions?.listed) {
    list.push({
      kind: 'clear-listed',
      label: 'Any listing age',
    })
  }
  const hasExactComparable = Boolean(
    draft.exactModifiers
      ? draft.stats.some(s => s.enabled && s.comparableSupported)
      : draft.stats.some(s => s.enabled && s.comparableSupported && s.matchMode === 'exact'),
  )
  if (hasExactComparable) {
    list.push({
      kind: 'smart-match',
      label: 'Compare by stat effect (Smart)',
    })
  }
  if (draft.corrupted !== 'any') {
    list.push({
      kind: 'any-corrupted',
      label: 'Any corruption',
    })
  }
  if (draft.status !== 'any') {
    list.push({
      kind: 'status-any',
      label: draft.status === 'securable' ? 'Include Online sellers' : 'Include Offline listings',
    })
  }
  return list.slice(0, 4)
}

const retainedSampleNotes = {
  'missing-details': 'Previous results: Trade returned no listing details on refresh',
  'request-failed': 'Previous results: the latest Trade search failed',
  'rate-limited': 'Previous results: Trade rate-limited the latest search',
} as const

export type TradeEstimateResult = TradePriceCheckResult & { retainedAfterRefresh?: keyof typeof retainedSampleNotes }

export function analyzePriceCheck(
  result: TradeEstimateResult,
  draft: PriceCheckDraft,
  bundle: MarketRateSource | null | undefined,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
  nowMs = Date.now(),
  options: { includeLow?: boolean; unit?: TradeCurrency; onePerSeller?: boolean; deskScope?: DeskScopeInfo } = {},
): PriceCheckAnalysis {
  // Keep the raw page for pagination. Only verified rows enter price calculations.
  const { compactedStatKeys } = compilePriceCheckQuery(draft)
  const compacted = new Set(compactedStatKeys)
  const rule = listingTextRule(draft.listingFilters, draft.stats, compacted)
  const checked = result.listings.length
  if (rule) result = { ...result, listings: result.listings.filter(rule.matches) }
  const textFiltered = checked - result.listings.length
  const localNote = rule ? 'Listing text matched ' + result.listings.length + ' of ' + checked +
    ' checked · Trade link is broader' : undefined
  const league = result.league || draft.league || bundle?.league || 'Standard'
  const market = bundle?.market ?? null
  const snapshots = bundle?.snapshots ?? []

  // Resolve unit conversions into Exalted / Chaos / Divine for each distinct currency seen.
  type UsedRate = { source: NonNullable<RateEvidence['source']>; observedAt: number; stale: boolean }
  interface CachedRateInfo {
    rates: Partial<Record<TradeCurrency, number>>
    evidence: Partial<Record<TradeCurrency, UsedRate>>
  }
  const rateCache = new Map<string, CachedRateInfo>()
  const lookupRateInfo = (currencyName: string): CachedRateInfo => {
    const key = currencyKey(currencyName)
    if (rateCache.has(key)) return rateCache.get(key)!
    const rates: Partial<Record<TradeCurrency, number>> = {}
    const evidence: CachedRateInfo['evidence'] = {}
    for (const tc of TRADE_CURRENCIES) {
      if (currencyKey(tc) === key) rates[tc] = 1
    }
    if (market || snapshots.length) {
      const val = lookupCurrencyValuation(currencyName, market, snapshots, league, nowMs)
      for (const tc of TRADE_CURRENCIES) {
        if (currencyKey(tc) === key) continue
        const r = val.rates[tc]
        const via = val.rateEvidence?.[tc]
        const at = via?.observedAt
        if (typeof r !== 'number' || !Number.isFinite(r) || r <= 0 || !via?.source ||
            at === undefined || !Number.isFinite(at) || at <= 0 || at > nowMs + 300_000) continue
        rates[tc] = r
        const ceiling = via.source === 'exchange' ? 4 : 2
        const stale = via.stale !== undefined ? via.stale : (Boolean(via.warning) || nowMs - at > ceiling * 3600_000)
        evidence[tc] = { source: via.source, observedAt: at, stale }
      }
    }
    const info: CachedRateInfo = { rates, evidence }
    rateCache.set(key, info)
    return info
  }

  const onePerSeller = options.onePerSeller ?? draft.collapseByAccount
  const intermediate = result.listings.map(raw => {
    const amount = raw.price_amount
    const currencyName = currencyNameForTradeId(typeof raw.price_currency === 'string' ? raw.price_currency : null)
    const currKey = currencyKey(currencyName)
    const currencyShort = shortUnitForCurrency(currencyName)
    const hasPrice = hasAsk(raw)
    const eligibleAsk = hasPrice && raw.gone !== true
    const rateInfo: CachedRateInfo = eligibleAsk ? lookupRateInfo(currencyName) : { rates: {}, evidence: {} }
    // A finite rate and amount can still produce an unusable product.
    const rates = { ...rateInfo.rates }
    for (const unit of TRADE_CURRENCIES) {
      const converted = (amount ?? 0) * (rates[unit] ?? 0)
      if (!Number.isFinite(converted) || converted <= 0) delete rates[unit]
    }
    const age = formatListingAge(raw.indexed, nowMs, result.fetched_at)
    return {
      raw,
      hasPrice,
      amount: eligibleAsk ? amount! : undefined,
      currencyName,
      currencyKey: currKey,
      currencyShort,
      rates,
      rateInfo,
      priceLabel: hasPrice ? `${formatCompactPrice(amount!)} ${currencyShort}` : 'Unpriced',
      age,
    }
  })

  // Count how many listings convert to defaultCurrency vs Divine Orb vs raw frequency.
  const divKey = currencyKey('Divine Orb')
  const hasCrossRates = intermediate.some(r => Object.keys(r.rateInfo.evidence).length > 0)
  const unitSample = (unit: TradeCurrency) => {
    const best = new Map<string | number, number>()
    intermediate.forEach((row, index) => {
      const rate = row.rates[unit]
      if (row.amount === undefined || rate === undefined) return
      const id = draft.collapseByAccount ? sellerKey(row.raw) || index : index
      best.set(id, Math.min(best.get(id) ?? Infinity, row.amount * rate))
    })
    return [...best.values()].sort((a, b) => a - b)
  }
  let displayCurrency: string = defaultCurrency
  let rawFallback = false
  if (!options.unit && hasCrossRates) {
    const divine = unitSample('Divine Orb')
    const direct = intermediate.some(r => r.amount !== undefined && r.currencyKey === divKey)
    if (divine.length >= 2 && direct && quantile(divine, 0.5) >= 0.85 &&
        divine.length >= unitSample(defaultCurrency).length) displayCurrency = 'Divine Orb'
  }

  if (options.unit) {
    displayCurrency = options.unit
  } else {
    // Compare all candidate units on the same basis as the estimate. An account
    // posting many listings in a second currency cannot win by volume alone.
    const coverage = new Map<string, Set<string | number>>()
    intermediate.forEach((row, index) => {
      if (row.amount === undefined) return
      // A local seller toggle compares medians in the same unit.
      const id = draft.collapseByAccount ? sellerKey(row.raw) || index : index
      for (const name of [row.currencyName, ...Object.keys(row.rates)]) {
        let seen = coverage.get(name)
        if (!seen) coverage.set(name, seen = new Set())
        seen.add(id)
      }
    })
    let bestCoverage = coverage.get(displayCurrency)?.size ?? 0
    for (const name of [...TRADE_CURRENCIES, ...coverage.keys()]) {
      const count = coverage.get(name)?.size ?? 0
      if (count > bestCoverage) {
        displayCurrency = name
        bestCoverage = count
      }
    }
    // Prefer a unit supported by independent sellers at direct or fresh rates,
    // rather than a unit with greater apparent coverage from stale conversions.
    const freshCoverage = (unit: string) => {
      const key = currencyKey(unit)
      return new Set(intermediate.flatMap(row => {
        const seller = sellerKey(row.raw)
        const known = row.currencyKey === key || Boolean(row.rates[unit as TradeCurrency] && row.rateInfo.evidence[unit as TradeCurrency] &&
          !row.rateInfo.evidence[unit as TradeCurrency]!.stale)
        return row.amount !== undefined && seller && known ? [seller] : []
      })).size
    }
    if (freshCoverage(displayCurrency) < 4) {
      const supported = [defaultCurrency, ...coverage.keys()].find(unit => freshCoverage(unit) >= 4)
      if (supported) displayCurrency = supported
    }
    rawFallback = !(TRADE_CURRENCIES as readonly string[]).includes(displayCurrency) ||
      (displayCurrency !== defaultCurrency && !hasCrossRates)
  }

  const displayKey = currencyKey(displayCurrency)
  const displayUnit = shortUnitForCurrency(displayCurrency)
  const secondaryTarget: TradeCurrency | undefined =
    displayCurrency === 'Divine Orb' ? 'Exalted Orb' : 'Divine Orb'
  const secondaryKey = secondaryTarget ? currencyKey(secondaryTarget) : ''

  let conversionSource: UsedRate['source'] | undefined
  let conversionObservedAt: number | undefined
  let conversionStale = false
  const recordConversion = (via: UsedRate | undefined) => {
    if (!via) return
    conversionSource = !conversionSource || conversionSource === via.source ? via.source : 'mixed'
    conversionObservedAt = Math.min(conversionObservedAt ?? via.observedAt, via.observedAt)
    conversionStale ||= via.stale
  }

  const analyzed: AnalyzedListing[] = intermediate.map(row => {
    let displayValue: number | undefined
    let staleConversion = false
    if (row.amount !== undefined) {
      if (row.currencyKey === displayKey) {
        displayValue = row.amount
      } else if (!rawFallback && (TRADE_CURRENCIES as readonly string[]).includes(displayCurrency)) {
        const rate = row.rates[displayCurrency as TradeCurrency]
        if (rate !== undefined) {
          const converted = row.amount * rate
          if (Number.isFinite(converted) && converted > 0) {
            displayValue = converted
            staleConversion = Boolean(row.rateInfo.evidence[displayCurrency as TradeCurrency]?.stale)
          }
        }
      }
    }
    let secondaryLabel: string | undefined
    if (displayValue !== undefined && row.currencyKey !== displayKey) {
      secondaryLabel = '≈ ' + formatCompactPrice(displayValue) + ' ' + displayUnit
    } else if (row.amount !== undefined && secondaryTarget && row.currencyKey !== secondaryKey) {
      const rate = row.rates[secondaryTarget]
      if (rate !== undefined && !row.rateInfo.evidence[secondaryTarget]?.stale) {
        const secVal = row.amount * rate
        if ((secondaryTarget === 'Divine Orb' && secVal >= 0.08) || (secondaryTarget === 'Exalted Orb' && secVal >= 1)) {
          secondaryLabel = `≈ ${formatCompactPrice(secVal)} ${shortUnitForCurrency(secondaryTarget)}`
        }
      }
    }
    return {
      raw: row.raw,
      priceLabel: row.priceLabel,
      currencyName: row.currencyName,
      currencyShort: row.currencyShort,
      displayValue,
      secondaryLabel,
      ageMs: row.age.ageMs,
      ageLabel: row.age.ageLabel,
      isStale: row.age.isStale,
      isOutlier: false,
      ...(staleConversion ? { staleConversion } : {}),
    }
  })

  const comparable = analyzed.filter(isPriced).sort((a,b) =>
    a.displayValue - b.displayValue || Number(a.ageLabel === '—') - Number(b.ageLabel === '—') ||
    a.ageMs - b.ageMs || a.raw.id.localeCompare(b.raw.id))
  const freshSellers = new Set(comparable.filter(row => !row.staleConversion).map(row => sellerKey(row.raw)).filter(Boolean))
  const useFresh = freshSellers.size >= 4
  const candidates = comparable.filter(row => {
    if (useFresh && row.staleConversion) { row.staleConversionExcluded = true; return false }
    return true
  })
  const staleRateExcluded = comparable.length - candidates.length
  const staleRateExclusion = staleRateExcluded
    ? staleRateExcluded + (staleRateExcluded === 1 ? ' ask uses' : ' asks use') + ' stale rates and stayed out of the estimate.'
    : undefined
  const evidenceRows = new Map(analyzed.map((row, index) => [row, intermediate[index]]))
  const outlierWarning = options.includeLow ? undefined : flagLowAsks(candidates, displayUnit)
  const allAsks = candidates.filter(row => !row.isOutlier)
  const independent = cheapestPerSeller(allAsks)
  const repeats = allAsks.length - independent.length
  const sellerPolicy = repeats ? {
    onePerSeller, repeats,
    alternateMedian: quantile((onePerSeller ? allAsks : independent).map(row => row.displayValue), 0.5),
  } : undefined
  if (onePerSeller && repeats) {
    const included = new Set(independent)
    for (const row of allAsks) if (!included.has(row)) row.repeatSeller = true
  }

  let unpricedCount = 0
  let unavailableCount = 0
  let staleRateCount = 0
  let repeatSellerCount = 0
  const unconvertibleRows: AnalyzedListing[] = []
  for (let i = 0; i < analyzed.length; i++) {
    const row = analyzed[i]
    if (intermediate[i].raw.gone === true) unavailableCount += 1
    else if (!intermediate[i].hasPrice) unpricedCount += 1
    else if (row.displayValue === undefined) unconvertibleRows.push(row)
    else if (row.staleConversionExcluded) staleRateCount += 1
    else if (row.isOutlier) continue
    else if (row.repeatSeller) repeatSellerCount += 1
  }
  const unconvertibleCount = unconvertibleRows.length
  const unconvertibleCurrencies = [...new Set(unconvertibleRows.map(r => r.currencyName))]

  const exclBits: string[] = []
  if (unavailableCount > 0) {
    exclBits.push(unavailableCount + (unavailableCount === 1 ? ' listing reported gone' : ' listings reported gone') + ' by Trade, excluded from estimate')
  }
  if (unconvertibleCount > 0) {
    exclBits.push(`${unconvertibleCount} unconvertible (${unconvertibleCurrencies.join(', ')}) kept visible but left out of median`)
  }
  if (unpricedCount > 0) {
    exclBits.push(`${unpricedCount} unpriced left out of median`)
  }
  const exclusionNote = exclBits.length ? `${exclBits.join(' · ')}.` : undefined

  const credibleRows = onePerSeller ? independent : allAsks
  let includedConvertedCount = 0
  for (const row of credibleRows) {
    const source = evidenceRows.get(row)
    if (source && source.currencyKey !== displayKey) {
      includedConvertedCount += 1
      recordConversion(source.rateInfo.evidence[displayCurrency as TradeCurrency])
    }
  }
  const credible = credibleRows.map(row => row.displayValue)
  const staleCredible = credibleRows.filter(r => r.isStale).length
  const unknownAge = credibleRows.filter(r => r.ageLabel === '—').length
  const unknownAgeWarning = !unknownAge ? undefined : credibleRows.length === 1
    ? 'The only ask in the estimate has an unknown listing age.'
    : `${unknownAge} of ${credibleRows.length} asks in the estimate ${unknownAge === 1 ? 'has' : 'have'} an unknown listing age.`
  const staleWarning = credibleRows.length >= 2 && staleCredible / credibleRows.length >= 0.5
    ? `${staleCredible} of ${credibleRows.length} comparable listings are 3+ days old.`
    : undefined

  let sellerWarning: string | undefined
  if (allAsks.length >= 4) {
    const accountCounts = new Map<string, number>()
    let topSellerCount = 0
    for (const row of allAsks) {
      const account = sellerKey(row.raw)
      if (!account) continue
      const next = (accountCounts.get(account) ?? 0) + 1
      accountCounts.set(account, next)
      if (next > topSellerCount) topSellerCount = next
    }
    if (topSellerCount >= 3 && topSellerCount / allAsks.length >= 0.4) {
      sellerWarning = `One seller accounts for ${topSellerCount} of ${allAsks.length} comparable listings.`
    }
  }

  let floor: number | undefined
  let low: number | undefined
  let median: number | undefined
  let high: number | undefined
  let rangeLabel = 'No priced matches'
  let medianLabel = ''
  let secondaryNote: string | undefined

  if (credible.length) {
    floor = credible[0]
    low = quantile(credible, 0.25)
    median = quantile(credible, 0.5)
    high = quantile(credible, 0.75)
    const lowStr = formatCompactPrice(low)
    const highStr = formatCompactPrice(high)
    rangeLabel = lowStr === highStr ? `~${lowStr} ${displayUnit}` : `~${lowStr} – ${highStr} ${displayUnit}`
    medianLabel = `Sample median ${formatCompactPrice(median)} ${displayUnit}`

    if (secondaryTarget && !rawFallback && (TRADE_CURRENCIES as readonly string[]).includes(displayCurrency)) {
      const dispInfo = lookupRateInfo(displayCurrency)
      const secRate = dispInfo.rates[secondaryTarget]
      if (secRate !== undefined && !dispInfo.evidence[secondaryTarget]?.stale) {
        const secMed = median * secRate
        if (Number.isFinite(secMed) && secMed >= (secondaryTarget === 'Divine Orb' ? 0.08 : 1)) {
          secondaryNote = `≈ ${formatCompactPrice(secMed)} ${shortUnitForCurrency(secondaryTarget)}`
          recordConversion(dispInfo.evidence[secondaryTarget])
        }
      }
    }
  }

  // A separate upper tail can represent real premiums. Keep those asks visible.
  const tail = high && low ? credible.filter(v => v > Math.max(high * 2, high + 3 * (high - low))).length : 0
  const highWarning = tail ? tail + (tail === 1 ? ' unusually high ask retained.' : ' unusually high asks retained.') +
    ' Check the rolls before pricing.' : undefined
  const sellers = new Set(credibleRows.map(r => sellerKey(r.raw)).filter(Boolean))
  const anonymousCount = credibleRows.filter(r => !sellerKey(r.raw)).length
  const sellerBreakdown: PriceSellerBreakdown = { known: sellers.size, anonymous: anonymousCount }
  const reliability = !credible.length ? 'No comparable prices'
    : credible.length < 4 ? 'Thin sample · insufficient evidence'
    : sellers.size < 3 ? (sellers.size === 0 && anonymousCount > 0 ? 'Seller accounts unlisted' : 'Few distinct sellers')
    : conversionStale ? 'Stale rates'
    : staleWarning ? 'Older asks'
    : unknownAge >= 2 && unknownAge * 2 >= credibleRows.length ? 'Freshness unverified'
    : sellerWarning && !onePerSeller ? 'Seller concentration'
    : low && high && high > low * 2 ? 'Wide spread'
    : highWarning ? 'High asks'
    : credible.length * 2 < analyzed.length ? 'Limited coverage'
    : draft.broadened ? 'Broader sample'
    : rule && result.more_ids.length ? 'Partial sample · more candidates available'
    : !rule && draft.mode === 'equipment' && !draft.matchBase && !draft.stats.some(s => s.enabled) &&
      !draft.properties.some(p => p.enabled) ? 'Class only · insufficient evidence'
    : ''
  const buckets = buildBuckets(analyzed, displayUnit)
  const relaxations = buildRelaxationSuggestions(draft, result.total)

  const outlierCount = analyzed.filter(r => r.isOutlier).length
  const fetchedCount = result.listings.length
  const sampleCount = credible.length
  const rawFetched = options.deskScope ? options.deskScope.rawFetched : checked
  const manuallyExcluded = options.deskScope?.manuallyExcluded ?? 0
  const sampleFiltered = options.deskScope?.sampleFiltered ?? 0
  const exclusions: PriceExclusionCounts = {
    rawFetched,
    manuallyExcluded,
    sampleFiltered,
    textFiltered,
    unavailable: unavailableCount,
    unpriced: unpricedCount,
    unconvertible: unconvertibleCount,
    staleRate: staleRateCount,
    lowOutlier: outlierCount,
    repeatSeller: repeatSellerCount,
    included: sampleCount,
  }

  const fetched = new Date(result.fetched_at)
  const validFetch = Number.isFinite(fetched.getTime()) && result.fetched_at > 0 && result.fetched_at <= nowMs + 300_000
  const recentRows: PricedAsk[] = []
  let olderCount = 0
  let unknownTimeCount = 0
  if (!validFetch) {
    unknownTimeCount = credibleRows.length
  } else {
    for (const row of credibleRows) {
      const indexed = validatedListingTime(row.raw.indexed, result.fetched_at)
      if (indexed === undefined) unknownTimeCount += 1
      else if (indexed > result.fetched_at - 86_400_000) recentRows.push(row)
      else olderCount += 1
    }
  }
  // Filtering the sorted, included asks preserves their price order.
  const recentValues = recentRows.map(r => r.displayValue)
  const recentMedian = recentValues.length ? quantile(recentValues, 0.5) : undefined
  const recentDeltaPct = recentRows.length >= 2 && recentMedian !== undefined && median !== undefined &&
    median > 0 && recentRows.length < credibleRows.length
    ? Math.round((recentMedian / median - 1) * 100)
    : undefined
  const recent24h: PriceRecentWindow = {
    windowHours: 24,
    count: recentRows.length,
    olderCount,
    unknownTimeCount,
    knownSellers: new Set(recentRows.map(r => sellerKey(r.raw)).filter(Boolean)).size,
    anonymous: recentRows.filter(r => !sellerKey(r.raw)).length,
    ...(recentMedian !== undefined ? { median: recentMedian } : {}),
    ...(recentDeltaPct !== undefined && Number.isFinite(recentDeltaPct) ? { deltaPct: recentDeltaPct } : {}),
  }

  let tinySampleNote: string | undefined
  if (sampleCount === 0) {
    const blockers = [
      manuallyExcluded ? `${manuallyExcluded} manually excluded` : '',
      sampleFiltered ? `${sampleFiltered} outside local filter` : '',
      textFiltered ? `${textFiltered} filtered by listing text` : '',
      unavailableCount ? `${unavailableCount} unavailable` : '',
      unpricedCount ? `${unpricedCount} unpriced` : '',
      unconvertibleCount ? `${unconvertibleCount} unconverted` : '',
      staleRateCount ? `${staleRateCount} stale-rate` : '',
      outlierCount ? `${outlierCount} low ${outlierCount === 1 ? 'outlier' : 'outliers'}` : '',
      repeatSellerCount ? `${repeatSellerCount} repeat` : '',
    ].filter(Boolean)
    if (rawFetched === 0) {
      tinySampleNote = result.total ? 'Trade returned no listing details to price.' : 'No matches. Try widening a roll range or removing a filter.'
    } else {
      tinySampleNote = `No asks counted (${blockers.join(', ') || 'no priced asks'}).`
      if (manuallyExcluded > 0 || sampleFiltered > 0) {
        tinySampleNote += ' Try All asks or restore excluded listings.'
      } else if (unconvertibleCount > 0 && unavailableCount === 0 && unpricedCount === 0) {
        tinySampleNote += ' Switch currency or refresh economy rates.'
      }
    }
  } else if (sampleCount < 4) {
    const moreHint = result.more_ids.length > 0 ? ' Load more to widen the sample.' : ''
    const anonHint = sellers.size === 0 && anonymousCount > 0 ? ' Seller accounts are unlisted.' : ''
    if (sampleCount === 1) {
      tinySampleNote = `Single ask only (${formatCompactPrice(credible[0])} ${displayUnit}) — not enough for a range or median.` + anonHint + moreHint
    } else if (sampleCount === 2) {
      tinySampleNote = `Only 2 asks (${formatCompactPrice(credible[0])} and ${formatCompactPrice(credible[1])} ${displayUnit}) — check individual rolls.` + anonHint + moreHint
    } else {
      tinySampleNote = `Only 3 asks spanning ${formatCompactPrice(credible[0])}–${formatCompactPrice(credible[2])} ${displayUnit} — rough reference only.` + anonHint + moreHint
    }
  }
  const effectStats = draft.stats.filter(stat => stat.enabled && stat.ids.length && stat.matchMode === 'effect' &&
    !compacted.has(stat.key) && !stat.key.startsWith('pseudo:empty-'))
  let scopeNote: string | undefined
  if (effectStats.length) {
    const originMods: [TradeStatPool, keyof TradeListing][] = [
      ['explicit', 'explicit_mods'],
      ['implicit', 'implicit_mods'],
      ['fractured', 'fractured_mods'],
      ['crafted', 'crafted_mods'],
      ['desecrated', 'desecrated_mods'],
      ['enchant', 'enchant_mods'],
      ['rune', 'rune_mods'],
    ]
    const origins = originMods.filter(([, key]) => result.listings.some(listing => {
      const mods = listing[key]
      return listing.gone !== true && Array.isArray(mods) && mods.length > 0
    })).map(([origin]) => origin)
    scopeNote = 'Compared by stat effect across origins'
    if (origins.length) scopeNote += ' · sample includes ' + origins.join(', ') + ' modifiers'
    const enabledPseudoKeys = new Set(effectStats.filter(stat => stat.isPseudo).map(stat => stat.key))
    const baseOrigins = ['fractured', 'desecrated'].filter(origin => draft.stats.some(stat =>
      stat.originObserved && stat.pool === origin &&
      ((stat.enabled && stat.matchMode === 'effect' && !compacted.has(stat.key)) || coveredByTotal(stat, enabledPseudoKeys))))
    if (baseOrigins.length) {
      const bases = baseOrigins.join(' and ')
      scopeNote += '. ' + bases[0].toUpperCase() + bases.slice(1) +
        ' bases can command a premium. Switch the modifier to Exact origin to price the base.'
    }
  }
  if (compactedStatKeys.length) {
    const n = compactedStatKeys.length
    const compactNote = `Narrowed ${n} ${n === 1 ? 'modifier' : 'modifiers'} to exact origin to fit PoE2 Trade's filter limit.`
    scopeNote = scopeNote ? (scopeNote.endsWith('.') ? scopeNote + ' ' + compactNote : scopeNote + '. ' + compactNote) : compactNote
  }
  const sparseWarning = (sampleCount > 0 && sampleCount < 4) || (result.total > 0 && result.total < 5)
    ? sampleCount > 0
      ? `Thin sample (${sampleCount} comparable) — treat estimate as a rough guide.`
      : 'Thin sample (0 comparable) — no estimate available.'
    : undefined
  const totalText = result.total >= 10000 ? '10,000+' : result.total.toLocaleString()
  const copyExcl: string[] = []
  if (unavailableCount > 0) copyExcl.push(unavailableCount + ' unavailable')
  if (outlierCount > 0) copyExcl.push(`${outlierCount} low ${outlierCount === 1 ? 'outlier' : 'outliers'}`)
  if (unconvertibleCount > 0) copyExcl.push(`${unconvertibleCount} unconverted`)
  if (unpricedCount > 0) copyExcl.push(`${unpricedCount} unpriced`)
  const copyExclSuffix = copyExcl.length ? ` · excl. ${copyExcl.join(', ')}` : ''
  const observedTimeStr = validFetch ? fetched.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'Check time unknown'

  const stackCopySuffix = draft.stackSize && draft.stackSize > 1 && median !== undefined
    ? ` · ${draft.stackSize}× stack ≈ ${formatCompactPrice(median * draft.stackSize)} ${displayUnit}`
    : ''
  const sellerNote = sellerPolicy ? onePerSeller
    ? 'Lowest ask per known seller · ' + repeats + ' repeat ' + (repeats === 1 ? 'ask' : 'asks') + ' excluded'
    : 'Repeat seller asks included' : ''
  const sellerSummaryCopy = sampleCount > 0
    ? (anonymousCount > 0
        ? `${sellers.size} known ${sellers.size === 1 ? 'seller' : 'sellers'}, ${anonymousCount} anonymous`
        : sellers.size < sampleCount
          ? `${sellers.size} distinct known ${sellers.size === 1 ? 'seller' : 'sellers'}`
          : `${sellers.size} known ${sellers.size === 1 ? 'seller' : 'sellers'}`)
    : ''
  const recentCopy = validFetch && sampleCount > 0 && !options.deskScope?.isDaySample
    ? (recent24h.count === 0 && recent24h.olderCount > 0
        ? '0 asks from last 24h'
        : recent24h.count > 0 && recent24h.count < sampleCount
          ? (recent24h.count === 1
              ? `Last 24h: ${formatCompactPrice(recent24h.median!)} ${displayUnit} (1 ask${recent24h.unknownTimeCount ? `, ${recent24h.unknownTimeCount} unknown age` : ''})`
              : `Last 24h median: ${formatCompactPrice(recent24h.median!)} ${displayUnit} (${recent24h.count} asks${recent24h.unknownTimeCount ? `, ${recent24h.unknownTimeCount} unknown age excluded` : ''})`)
          : '')
    : ''
  const rateSourceCopy = includedConvertedCount > 0 && conversionSource && conversionObservedAt && !conversionStale
    ? `Rates via ${conversionSource === 'exchange' ? 'GGG Exchange' : conversionSource === 'mixed' ? 'GGG Exchange + poe.ninja' : 'poe.ninja'}`
    : ''
  const missingDetails = result.missing_details ?? 0
  const incompleteSample = missingDetails > 0
    ? `Trade did not return details for ${missingDetails} requested ${missingDetails === 1 ? 'listing' : 'listings'}`
    : ''
  const retainedSample = result.retainedAfterRefresh ? retainedSampleNotes[result.retainedAfterRefresh] : ''
  const caveat = [
    localNote,
    rule?.description,
    retainedSample,
    incompleteSample,
    draft.broadened,
    reliability,
    rawFallback ? `Raw ${displayUnit} only (missing exchange rates)` : '',
    staleRateExclusion,
    conversionStale && reliability !== 'Stale rates' ? 'Stale currency rates used' : '',
    rateSourceCopy,
    staleWarning && reliability !== 'Older asks' ? staleWarning : '',
    unknownAgeWarning,
    sellerWarning && !onePerSeller && reliability !== 'Seller concentration' ? sellerWarning : '',
    highWarning && reliability !== 'High asks' ? highWarning : '',
    sellerSummaryCopy,
    sellerNote,
    recentCopy,
  ].filter(Boolean).join(' · ')
  const suffix = caveat ? ' · ' + caveat : ''
  // A copied estimate can outlive this view. Link the actual submitted query,
  // not the unsubmitted draft or a generic Trade page.
  let submittedSearch = ''
  if (result.query_id && result.league) {
    try {
      const url = new URL(result.trade_url)
      const parts = url.pathname.split('/')
      if (url.origin === 'https://www.pathofexile.com' && !url.username && !url.password &&
        !url.search && !url.hash && parts.length === 6 && parts.slice(0, 4).join('/') === '/trade2/search/poe2' &&
        decodeURIComponent(parts[4]) === result.league && decodeURIComponent(parts[5]) === result.query_id) {
        submittedSearch = ' | Submitted Trade search: ' + url.href
      }
    } catch {
      // Older or malformed results may have no exact query link.
    }
  }
  const fetchedLabel = rule ? (fetchedCount === 1 ? 'text match' : 'text matches') : 'lowest fetched'
  const totalLabel = rule ? (result.total === 1 ? 'Trade candidate' : 'Trade candidates')
    : (result.total === 1 ? 'matching Trade asking price' : 'matching Trade asking prices')
  const copySummary = credible.length === 1
    ? `${draft.itemName} · ${formatCompactPrice(median!)} ${displayUnit} (single ask${stackCopySuffix}, 1 in sample of ${fetchedCount} ${fetchedLabel} / ${totalText} ${totalLabel} in ${league}${copyExclSuffix} · ${observedTimeStr})`
    : `${draft.itemName} · ${rangeLabel} (${medianLabel}${stackCopySuffix}, ${sampleCount} in sample of ${fetchedCount} ${fetchedLabel} / ${totalText} ${totalLabel} in ${league}${copyExclSuffix} · ${observedTimeStr})`
  const copyText = credible.length
    ? copySummary + suffix + submittedSearch
    : undefined

  const logCurrency = (TRADE_CURRENCIES as readonly string[]).includes(displayCurrency)
    ? (displayCurrency as TradeCurrency)
    : undefined
  const roundedAmount = median && median > 0
    ? Number(median.toFixed(median >= 0.1 ? 2 : 4))
    : 0
  const logPayload = validFetch && logCurrency && roundedAmount > 0
    ? {
        league,
        currency: logCurrency,
        amount: roundedAmount,
        observedAt: result.fetched_at,
        source: 'trade-asking' as const,
        text: `Trade asking sample · ${draft.itemName}` + suffix + submittedSearch,
      }
    : undefined

  return {
    displayCurrency,
    displayUnit,
    rawFallback,
    floor,
    low,
    median,
    high,
    rangeLabel,
    medianLabel,
    secondaryNote,
    fetchedCount,
    comparableCount: comparable.length,
    sampleCount,
    unpricedCount,
    unavailableCount,
    unconvertibleCount,
    unconvertibleCurrencies,
    exclusions,
    sellerBreakdown,
    recent24h,
    ...(tinySampleNote ? { tinySampleNote } : {}),
    ...(conversionSource ? { conversionSource, conversionObservedAt, conversionStale } : {}),
    ...(exclusionNote ? { exclusionNote } : {}),
    outlierCount,
    outlierWarning,
    staleWarning,
    unknownAgeWarning,
    staleRateExclusion,
    sellerWarning,
    sellerPolicy,
    localNote,
    scopeNote,
    retainedSample: retainedSample || undefined,
    sparseWarning,
    reliability,
    highWarning,
    listings: analyzed,
    buckets,
    relaxations,
    copyText,
    logPayload,
  }
}
