import { currencyKey } from './currency-catalog'
import type { EconomySnapshot } from './intelligence'
import type { MarketHistory } from './market'
import { lookupCurrencyValuation, TRADE_CURRENCIES, type TradeCurrency } from './market-valuation'
import type { TradeListing, TradePriceCheckResult } from './native'
import { coveredByTotal, currencyNameForTradeId, type TradeStatPool } from './trade-stats'
import type { PriceCheckDraft } from './trade-search'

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
}

export interface PriceClusterBucket {
  label: string
  count: number
  pct: number
  isOutlier: boolean
  isMedian: boolean
}

export interface RelaxationSuggestion {
  kind: 'remove-max' | 'widen' | 'drop-base' | 'drop-stat' | 'status-any'
  param?: string
  label: string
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
  unconvertibleCount: number
  unconvertibleCurrencies: string[]
  conversionSource?: 'exchange' | 'poe.ninja'
  conversionObservedAt?: number
  conversionStale?: boolean
  exclusionNote?: string
  outlierCount: number
  outlierWarning?: string
  staleWarning?: string
  scopeNote?: string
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
  return CURRENCY_SHORT[name.trim().toLowerCase()] ?? name.replace(/\s+Orb$/i, '').replace(/^Orb of\s+/i, '').slice(0, 8)
}

export function formatCompactPrice(val: number): string {
  if (!Number.isFinite(val)) return '—'
  if (val >= 1000) return Math.round(val).toLocaleString()
  if (val >= 100) return String(Math.round(val))
  if (val >= 10) return Number(val.toFixed(1)).toString()
  if (val >= 1) return Number(val.toFixed(2)).toString()
  return Number(val.toFixed(2)).toString()
}

export function formatListingAge(indexedIso: string | null | undefined, nowMs = Date.now()): { ageMs: number; ageLabel: string; isStale: boolean } {
  if (!indexedIso) return { ageMs: 0, ageLabel: '—', isStale: false }
  const parsed = Date.parse(indexedIso)
  if (!Number.isFinite(parsed)) return { ageMs: 0, ageLabel: '—', isStale: false }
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

function buildBuckets(rows: AnalyzedListing[], unit: string): PriceClusterBucket[] {
  const numeric = rows.filter(r => r.displayValue !== undefined && Number.isFinite(r.displayValue))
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

  if (maxVal - minVal < Math.max(0.05, minVal * 0.08)) {
    buckets.push({
      label: `${formatCompactPrice(minVal)} ${unit}`,
      count: credible.length,
      pct: Math.round((credible.length / numeric.length) * 100),
      isOutlier: false,
      isMedian: true,
    })
    return buckets
  }

  const binCount = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(credible.length))))
  const span = maxVal - minVal
  const step = span / binCount
  for (let i = 0; i < binCount; i++) {
    const lo = minVal + step * i
    const hi = i === binCount - 1 ? maxVal : minVal + step * (i + 1)
    const count = credible.filter(r => {
      const v = r.displayValue!
      return i === binCount - 1 ? v >= lo - 1e-9 && v <= hi + 1e-9 : v >= lo - 1e-9 && v < hi - 1e-9
    }).length
    if (!count) continue
    const loStr = formatCompactPrice(lo)
    const hiStr = formatCompactPrice(hi)
    buckets.push({
      label: loStr === hiStr ? `${loStr} ${unit}` : `${loStr}–${hiStr}`,
      count,
      pct: Math.round((count / numeric.length) * 100),
      isOutlier: false,
      isMedian: med >= lo - 1e-9 && (i === binCount - 1 ? med <= hi + 1e-9 : med < hi - 1e-9),
    })
  }
  return buckets
}

export function buildRelaxationSuggestions(draft: PriceCheckDraft, total: number): RelaxationSuggestion[] {
  if (total > 2) return []
  const list: RelaxationSuggestion[] = []
  const hasAnyMax = draft.properties.some(p => p.enabled && p.max !== undefined) || draft.stats.some(s => s.enabled && s.max !== undefined)
  if (draft.boundMode === 'range' && hasAnyMax) {
    list.push({
      kind: 'remove-max',
      label: 'Remove max caps (Min+)',
    })
  }
  if (draft.tolerance !== 'wide') {
    list.push({
      kind: 'widen',
      label: draft.tolerance === 'exact' || draft.tolerance === 'tier' ? 'Switch to Fair bounds' : 'Widen ranges (±22%)',
    })
  }
  if (draft.matchBase && draft.category && draft.mode !== 'unique' && draft.mode !== 'currency' && draft.mode !== 'gem') {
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
  }
  if (draft.status !== 'any') {
    list.push({
      kind: 'status-any',
      label: draft.status === 'securable' ? 'Include Online sellers' : 'Include Offline listings',
    })
  }
  return list.slice(0, 4)
}

export function analyzePriceCheck(
  result: TradePriceCheckResult,
  draft: PriceCheckDraft,
  bundle: MarketRateSource | null | undefined,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
  nowMs = Date.now(),
): PriceCheckAnalysis {
  const league = result.league || draft.league || bundle?.league || 'Standard'
  const market = bundle?.market ?? null
  const snapshots = bundle?.snapshots ?? []

  // Resolve unit conversions into Exalted / Chaos / Divine for each distinct currency seen.
  interface CachedRateInfo {
    rates: Partial<Record<TradeCurrency, number>>
    source?: 'exchange' | 'poe.ninja'
    observedAt?: number
    stale?: boolean
  }
  const rateCache = new Map<string, CachedRateInfo>()
  const lookupRateInfo = (currencyName: string): CachedRateInfo => {
    const key = currencyKey(currencyName)
    if (rateCache.has(key)) return rateCache.get(key)!
    const rates: Partial<Record<TradeCurrency, number>> = {}
    let source: 'exchange' | 'poe.ninja' | undefined
    let observedAt: number | undefined
    let stale: boolean | undefined
    for (const tc of TRADE_CURRENCIES) {
      if (currencyKey(tc) === key) rates[tc] = 1
    }
    if (market || snapshots.length) {
      const val = lookupCurrencyValuation(currencyName, market, snapshots, league)
      for (const tc of TRADE_CURRENCIES) {
        const r = val.rates[tc]
        if (typeof r === 'number' && Number.isFinite(r) && r > 0) rates[tc] = r
      }
      if (val.source === 'exchange' || val.source === 'poe.ninja') {
        source = val.source
        observedAt = val.observedAt
        stale = val.stale
      }
    }
    const info: CachedRateInfo = { rates, source, observedAt, stale }
    rateCache.set(key, info)
    return info
  }
  const lookupRate = (currencyName: string) => lookupRateInfo(currencyName).rates

  const intermediate = result.listings.map(raw => {
    const amount = raw.price_amount
    const currencyName = currencyNameForTradeId(raw.price_currency)
    const currencyShort = shortUnitForCurrency(currencyName)
    const hasPrice = typeof amount === 'number' && Number.isFinite(amount) && amount > 0 && Boolean(raw.price_currency)
    const rateInfo = hasPrice ? lookupRateInfo(currencyName) : { rates: {} }
    const age = formatListingAge(raw.indexed, nowMs)
    return {
      raw,
      hasPrice,
      amount: hasPrice ? amount! : undefined,
      currencyName,
      currencyShort,
      rates: rateInfo.rates,
      rateInfo,
      priceLabel: hasPrice ? `${formatCompactPrice(amount!)} ${currencyShort}` : 'Unpriced',
      age,
    }
  })

  // Count how many listings convert to defaultCurrency vs Divine Orb vs raw frequency.
  const canDivine = intermediate.filter(r => r.amount !== undefined && r.rates['Divine Orb'] !== undefined)
  const canDefault = intermediate.filter(r => r.amount !== undefined && r.rates[defaultCurrency] !== undefined)
  const hasCrossRates = intermediate.some(r => r.rateInfo.source !== undefined)

  let displayCurrency: string = defaultCurrency
  let rawFallback = false
  if (canDivine.length >= 2 && hasCrossRates) {
    const divVals = canDivine.map(r => r.amount! * r.rates['Divine Orb']!).sort((a, b) => a - b)
    const divMed = quantile(divVals, 0.5)
    const hasDirectDiv = intermediate.some(r => currencyKey(r.currencyName) === currencyKey('Divine Orb'))
    if (hasDirectDiv && divMed >= 0.85 && canDivine.length >= canDefault.length) {
      displayCurrency = 'Divine Orb'
    } else if (!canDefault.length) {
      displayCurrency = 'Divine Orb'
    }
  }

  if (displayCurrency === defaultCurrency && !canDefault.length) {
    // No cached cross-rates; fall back cleanly to the most common raw currency in the listings.
    const counts = new Map<string, number>()
    for (const row of intermediate) {
      if (!row.hasPrice) continue
      counts.set(row.currencyName, (counts.get(row.currencyName) ?? 0) + 1)
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (top) {
      displayCurrency = top
      rawFallback = true
    }
  }

  const displayUnit = shortUnitForCurrency(displayCurrency)
  const secondaryTarget: TradeCurrency | undefined =
    displayCurrency === 'Divine Orb' ? 'Exalted Orb' : 'Divine Orb'

  let conversionSource: 'exchange' | 'poe.ninja' | undefined
  let conversionObservedAt: number | undefined
  let conversionStale = false
  let staleObservedAt: number | undefined
  let staleSource: 'exchange' | 'poe.ninja' | undefined

  const analyzed: AnalyzedListing[] = intermediate.map(row => {
    let displayValue: number | undefined
    if (row.amount !== undefined) {
      if (currencyKey(row.currencyName) === currencyKey(displayCurrency)) {
        displayValue = row.amount
      } else if (!rawFallback && (TRADE_CURRENCIES as readonly string[]).includes(displayCurrency)) {
        const rate = row.rates[displayCurrency as TradeCurrency]
        if (rate !== undefined) {
          displayValue = row.amount * rate
          if (row.rateInfo.observedAt && (!conversionObservedAt || row.rateInfo.observedAt < conversionObservedAt)) {
            conversionObservedAt = row.rateInfo.observedAt
            if (row.rateInfo.source) conversionSource = row.rateInfo.source
          } else if (!conversionSource && row.rateInfo.source) {
            conversionSource = row.rateInfo.source
          }
          if (row.rateInfo.stale) {
            conversionStale = true
            if (row.rateInfo.observedAt && (!staleObservedAt || row.rateInfo.observedAt < staleObservedAt)) {
              staleObservedAt = row.rateInfo.observedAt
              staleSource = row.rateInfo.source
            }
          }
        }
      }
    }
    let secondaryLabel: string | undefined
    if (row.amount !== undefined && secondaryTarget && currencyKey(row.currencyName) !== currencyKey(secondaryTarget)) {
      const rate = row.rates[secondaryTarget]
      if (rate !== undefined) {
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
    }
  })

  // Outlier exclusion based strictly on observable gap below remaining sample median.
  const comparable = analyzed
    .map((entry, index) => ({ entry, index }))
    .filter(item => item.entry.displayValue !== undefined && Number.isFinite(item.entry.displayValue))
    .sort((a, b) => a.entry.displayValue! - b.entry.displayValue!)

  let outlierWarning: string | undefined
  if (comparable.length >= 4) {
    const scanCap = Math.min(5, Math.max(1, Math.floor(comparable.length / 3)), comparable.length - 2)
    const startIdx = Math.min(scanCap, comparable.length - 2)
    const endIdx = Math.max(startIdx + 1, Math.min(comparable.length, Math.ceil(comparable.length * 0.75)))
    const refSlice = comparable.slice(startIdx, endIdx).map(c => c.entry.displayValue!)
    const refMedian = quantile(refSlice, 0.5)
    if (refMedian > 0) {
      let flagged = 0
      for (let i = 0; i < scanCap; i++) {
        const cur = comparable[i].entry
        if (cur.displayValue! < refMedian * 0.55) {
          cur.isOutlier = true
          const pctBelow = Math.round((1 - cur.displayValue! / refMedian) * 100)
          cur.outlierReason = `${pctBelow}% below the remaining sample median (${formatCompactPrice(refMedian)} ${displayUnit})`
          flagged += 1
        }
      }
      if (flagged > 0) {
        const refLabel = `${formatCompactPrice(refMedian)} ${displayUnit}`
        outlierWarning = `${flagged} ${flagged === 1 ? 'listing is' : 'listings are'} more than 45% below the remaining sample median (${refLabel}) and excluded from the sample median.`
      }
    }
  }

  const unpricedCount = intermediate.filter(r => !r.hasPrice).length
  const unconvertibleRows = analyzed.filter(r => {
    const matched = intermediate.find(m => m.raw === r.raw)
    return Boolean(matched?.hasPrice && r.displayValue === undefined)
  })
  const unconvertibleCount = unconvertibleRows.length
  const unconvertibleCurrencies = [...new Set(unconvertibleRows.map(r => r.currencyName))]

  const exclBits: string[] = []
  if (unconvertibleCount > 0) {
    exclBits.push(`${unconvertibleCount} unconvertible (${unconvertibleCurrencies.join(', ')}) kept visible but left out of median`)
  }
  if (unpricedCount > 0) {
    exclBits.push(`${unpricedCount} unpriced left out of median`)
  }
  const exclusionNote = exclBits.length ? `${exclBits.join(' · ')}.` : undefined

  const credible = analyzed.filter(r => !r.isOutlier && r.displayValue !== undefined).map(r => r.displayValue!).sort((a, b) => a - b)
  const credibleRows = analyzed.filter(r => !r.isOutlier && r.displayValue !== undefined)
  const staleCredible = credibleRows.filter(r => r.isStale).length
  const staleWarning = credibleRows.length >= 2 && staleCredible / credibleRows.length >= 0.5
    ? `${staleCredible} of ${credibleRows.length} comparable listings are 3+ days old.`
    : undefined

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
      const dispRates = lookupRate(displayCurrency)
      const secRate = dispRates[secondaryTarget]
      if (secRate !== undefined) {
        const secMed = median * secRate
        if ((secondaryTarget === 'Divine Orb' && secMed >= 0.08) || (secondaryTarget === 'Exalted Orb' && secMed >= 1)) {
          secondaryNote = `≈ ${formatCompactPrice(secMed)} ${shortUnitForCurrency(secondaryTarget)}`
        }
      }
    }
  }

  const buckets = buildBuckets(analyzed, displayUnit)
  const relaxations = buildRelaxationSuggestions(draft, result.total)

  const outlierCount = analyzed.filter(r => r.isOutlier).length
  const fetchedCount = result.listings.length
  const sampleCount = credible.length
  const effectStats = draft.stats.filter(stat => stat.enabled && stat.ids.length && stat.matchMode === 'effect' &&
    !stat.key.startsWith('pseudo:empty-'))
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
      return Array.isArray(mods) && mods.length > 0
    })).map(([origin]) => origin)
    scopeNote = 'Compared by stat effect across origins'
    if (origins.length) scopeNote += ' · sample includes ' + origins.join(', ') + ' modifiers'
    const enabledPseudoKeys = new Set(effectStats.filter(stat => stat.isPseudo).map(stat => stat.key))
    const baseOrigins = ['fractured', 'desecrated'].filter(origin => draft.stats.some(stat =>
      stat.originObserved && stat.pool === origin &&
      ((stat.enabled && stat.matchMode === 'effect') || coveredByTotal(stat, enabledPseudoKeys))))
    if (baseOrigins.length) {
      const bases = baseOrigins.join(' and ')
      scopeNote += '. ' + bases[0].toUpperCase() + bases.slice(1) +
        ' bases can command a premium. Switch the modifier to Exact origin to price the base.'
    }
  }
  const sparseWarning = (sampleCount > 0 && sampleCount < 4) || (result.total > 0 && result.total < 5)
    ? sampleCount > 0
      ? `Thin sample (${sampleCount} comparable) — treat estimate as a rough guide.`
      : 'Thin sample (0 comparable) — no estimate available.'
    : undefined
  const totalText = result.total >= 10000 ? '10,000+' : result.total.toLocaleString()
  const copyExcl: string[] = []
  if (outlierCount > 0) copyExcl.push(`${outlierCount} low ${outlierCount === 1 ? 'outlier' : 'outliers'}`)
  if (unconvertibleCount > 0) copyExcl.push(`${unconvertibleCount} unconverted`)
  if (unpricedCount > 0) copyExcl.push(`${unpricedCount} unpriced`)
  const copyExclSuffix = copyExcl.length ? ` · excl. ${copyExcl.join(', ')}` : ''
  const observedTimeStr = new Date(result.fetched_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'

  const copyText = credible.length
    ? `${draft.itemName} · ${rangeLabel} (${medianLabel}, ${sampleCount} in sample of ${fetchedCount} lowest fetched / ${totalText} matching Trade asking prices in ${league}${copyExclSuffix} · ${observedTimeStr})`
    : undefined

  const logCurrency = (TRADE_CURRENCIES as readonly string[]).includes(displayCurrency)
    ? (displayCurrency as TradeCurrency)
    : undefined
  const roundedAmount = median && median > 0
    ? Number(median.toFixed(median >= 0.1 ? 2 : 4))
    : 0
  const logPayload = logCurrency && roundedAmount > 0
    ? {
        league,
        currency: logCurrency,
        amount: roundedAmount,
        observedAt: result.fetched_at,
        source: 'trade-asking' as const,
        text: `Trade asking sample · ${draft.itemName}`,
      }
    : undefined

  const reportedSource = conversionStale && staleSource ? staleSource : conversionSource
  const reportedObservedAt = conversionStale && staleObservedAt ? staleObservedAt : conversionObservedAt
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
    unconvertibleCount,
    unconvertibleCurrencies,
    ...(reportedSource ? { conversionSource: reportedSource, conversionObservedAt: reportedObservedAt, conversionStale } : {}),
    ...(exclusionNote ? { exclusionNote } : {}),
    outlierCount,
    outlierWarning,
    staleWarning,
    scopeNote,
    sparseWarning,
    listings: analyzed,
    buckets,
    relaxations,
    copyText,
    logPayload,
  }
}
