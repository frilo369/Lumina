import type { TradeCurrency } from './market-valuation'
import type { TradeListing } from './native'
import { observedTradeTotals } from './trade-stats'
import { validatedListingTime, analyzePriceCheck, type MarketRateSource, type PriceCheckAnalysis, type TradeEstimateResult } from './price-check'
import { compilePriceCheckQuery, type PriceCheckDraft } from './trade-search'

export type DeskSample = 'all' | 'day' | 'instant' | 'present'
export interface DeskState {
  sample: DeskSample
  order: 'trade' | 'price' | 'newest'
  unit?: TradeCurrency
  includeLow: boolean
  onePerSeller?: boolean
  excluded: string[]
  pin?: {
    draft: PriceCheckDraft
    median: number
    currency: string
    unit: string
    count: number
    at: number
    context?: string
    retainedNote?: string
    settings?: Pick<DeskState, 'sample' | 'unit' | 'includeLow' | 'onePerSeller' | 'excluded'>
    resultKey?: string
  }
}

export function newDesk(): DeskState {
  return { sample: 'all', order: 'trade', excluded: [], includeLow: false }
}

function comparisonContext(draft: PriceCheckDraft, desk: DeskState, a: PriceCheckAnalysis) {
  return JSON.stringify([draft.itemKey, draft.league, draft.listingFilters, compilePriceCheckQuery(draft).payload,
    desk.sample, desk.includeLow, desk.onePerSeller ?? draft.collapseByAccount, [...desk.excluded].sort(), Boolean(a.conversionStale)])
}

export function pinDeskEstimate(
  result: TradeEstimateResult, draft: PriceCheckDraft, desk: DeskState, a: PriceCheckAnalysis,
): DeskState {
  if (a.median === undefined || a.median <= 0) return desk
  return { ...desk, pin: { draft, median: a.median, currency: a.displayCurrency, unit: a.displayUnit,
    count: a.sampleCount, at: result.fetched_at, context: comparisonContext(draft, desk, a),
    retainedNote: a.retainedSample, resultKey: deskResultKey(result),
    settings: { sample: desk.sample, unit: desk.unit, includeLow: desk.includeLow, onePerSeller: desk.onePerSeller,
      excluded: [...desk.excluded] } } }
}

function deskResultKey(result: TradeEstimateResult) {
  return JSON.stringify([result.league, result.query_id, result.fetched_at])
}

export function reusePinnedDeskSettings(result: TradeEstimateResult | null | undefined, desk: DeskState): DeskState {
  const pin = desk.pin
  if (!pin?.settings) return desk
  const excluded = result && pin.resultKey === deskResultKey(result) ? [...pin.settings.excluded] : desk.excluded
  return { ...desk, ...pin.settings, excluded }
}

export function pinnedEstimateDelta(draft: PriceCheckDraft, desk: DeskState, a: PriceCheckAnalysis) {
  const pin = desk.pin
  if (!pin?.context || pin.currency !== a.displayCurrency || a.median === undefined ||
    pin.context !== comparisonContext(draft, desk, a)) return undefined
  const diff = (a.median / pin.median - 1) * 100
  return Number.isFinite(diff) ? Math.round(diff) : undefined
}

export function draftProblem(draft: PriceCheckDraft) {
  if (draft.mode === 'equipment' && !draft.itemBase && !draft.category && draft.rarity !== 'Unique') {
    return 'No matching Trade category or base. Copy the full item in English.'
  }
  const empty = draft.properties.find(row => row.enabled && !Number.isFinite(row.min) && !Number.isFinite(row.max))
  if (empty) return 'Enter a minimum or maximum for ' + empty.label + ' or uncheck it.'
  const { priceMin: min, priceMax: max } = draft
  if (draft.currency && [min, max].some(n => n !== undefined && (!Number.isFinite(n) || n <= 0))) {
    return 'Use positive prices or leave the box empty.'
  }
  if (draft.currency && min !== undefined && max !== undefined && min > max) return 'Minimum price exceeds the maximum.'
  const invalid = [...draft.properties, ...draft.stats].find(r => r.enabled && r.min !== undefined && r.max !== undefined && r.min > r.max)
  return invalid ? invalid.label + ' minimum exceeds the maximum.' : ''
}

export const sampleLabels: Record<DeskSample, string> = {
  all: 'All asks', day: 'Last 24h', instant: 'Buyout', present: 'Online',
}

function matchesSample(row: TradeListing, sample: DeskSample, at: number) {
  if (sample === 'instant') return row.instant_buyout
  if (sample === 'present') return row.online && !row.afk
  if (sample === 'day') {
    const indexed = validatedListingTime(row.indexed, at)
    return indexed !== undefined && indexed > at - 86400000
  }
  return true
}

export function analyzeDesk(
  result: TradeEstimateResult, submitted: PriceCheckDraft, bundle: MarketRateSource | null | undefined,
  currency: TradeCurrency, desk: DeskState, now = Date.now(),
) {
  const excluded = new Set(desk.excluded)
  let manuallyExcluded = 0
  let sampleFiltered = 0
  // Freeze the 24h window at fetch time so Copy and Log always agree with the displayed sample.
  // Partition each listing once (manual exclusion before sample filter) to avoid double counting.
  const listings = result.listings.filter(row => {
    if (excluded.has(row.id)) {
      manuallyExcluded += 1
      return false
    }
    if (!matchesSample(row, desk.sample, result.fetched_at)) {
      sampleFiltered += 1
      return false
    }
    return true
  })
  const analysis = analyzePriceCheck({ ...result, listings }, submitted, bundle, currency, now, {
    ...desk,
    deskScope: {
      rawFetched: result.listings.length,
      manuallyExcluded,
      sampleFiltered,
      isDaySample: desk.sample === 'day',
    },
  })
  const last = Number.POSITIVE_INFINITY
  if (desk.order === 'price') analysis.listings.sort((a,b) => (a.displayValue ?? last) - (b.displayValue ?? last))
  if (desk.order === 'newest') analysis.listings.sort((a,b) =>
    (a.ageLabel === '—' ? last : a.ageMs) - (b.ageLabel === '—' ? last : b.ageMs))
  const scope = [
    desk.sample !== 'all' ? sampleLabels[desk.sample] : '',
    desk.includeLow ? 'low asks included' : '',
    manuallyExcluded ? manuallyExcluded + ' hidden' : '',
  ].filter(Boolean)
  if (scope.length) {
    const note = scope.join(' · ') + ' · ' + analysis.fetchedCount + ' of ' + result.listings.length + ' fetched'
    const appendBeforeUrl = (text: string) => {
      const marker = ' | Submitted Trade search: '
      const at = text.indexOf(marker)
      return at >= 0 ? text.slice(0, at) + ' · ' + note + text.slice(at) : text + ' · ' + note
    }
    if (analysis.copyText) {
      const base = analysis.localNote ? analysis.copyText : analysis.copyText.replace(' lowest fetched', ' selected')
      analysis.copyText = appendBeforeUrl(base)
    }
    if (analysis.logPayload) analysis.logPayload.text = appendBeforeUrl(analysis.logPayload.text)
  }
  return analysis
}

type SampleRange = Pick<ReturnType<typeof analyzePriceCheck>, 'low' | 'high' | 'displayCurrency' | 'sampleCount' | 'conversionStale'>

// A difference in the middle half of asking prices describes these samples only.
// It cannot attribute a price premium to the omitted modifier.
export function separatedRanges(a: SampleRange, b: SampleRange) {
  return a.displayCurrency === b.displayCurrency && !a.conversionStale && !b.conversionStale &&
    a.sampleCount >= 2 && b.sampleCount >= 2 &&
    a.low !== undefined && a.high !== undefined && b.low !== undefined && b.high !== undefined &&
    (a.high < b.low || b.high < a.low)
}

export function sellerCount(analysis: ReturnType<typeof analyzeDesk>) {
  return analysis.sellerBreakdown.known
}

// Use only like-for-like properties that are present on both items.
export function propertyDeltas(draft: PriceCheckDraft, row: TradeListing) {
  const values: Record<string, number | null | undefined> = {
    ar: row.armour, ev: row.evasion, es: row.energy_shield, ward: row.runic_ward, block: row.block, spirit: row.spirit,
    dps: row.dps, pdps: row.pdps, edps: row.edps, ilvl: row.ilvl, quality: row.quality,
    rune_sockets: row.sockets,
    gem_sockets: row.gem_sockets ?? null,
    aps: row.aps, crit: row.crit, gem_level: row.gem_level, map_tier: row.map_tier,
    map_iir: row.map_iir, map_revives: row.map_revives,
    area_level: row.area_level, reload_time: row.reload_time,
    map_packsize: row.map_packsize, map_bonus: row.map_bonus,
    map_rare_monsters: row.map_rare_monsters, map_magic_monsters: row.map_magic_monsters,
  }
  return draft.properties.flatMap(prop => {
    const value = values[prop.key]
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isFinite(prop.rolled)) return []
    const cleanVal = Number(value.toFixed(2))
    return [{ label: prop.label, value: cleanVal, unit: prop.unit, delta: Number((value - (prop.copiedRoll ?? prop.rolled)).toFixed(2)) }]
  })
}

export function modifierTotalDeltas(draft: PriceCheckDraft, row: TradeListing) {
  const selected = draft.stats.filter(s => s.enabled && !s.conditional && s.isPseudo && s.rolled !== undefined)
  if (!selected.length || row.unidentified) return []
  const lines = [row.explicit_mods, row.implicit_mods, row.fractured_mods, row.crafted_mods, row.desecrated_mods,
    row.enchant_mods, row.rune_mods, row.mutated_mods, row.sanctum_mods].flatMap(mods => mods ?? [])
  const totals = observedTradeTotals(lines.flatMap(line => line.split(/\r?\n/)))
  return selected.flatMap(stat => {
    const value = totals.get(stat.key)
    return value === undefined ? [] : [{ label: stat.label, unit: stat.unit, value, delta: value - stat.rolled! }]
  })
}
