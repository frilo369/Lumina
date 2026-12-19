import { categories, isCategory, type EconomySnapshot, type EquipmentDetails, type Quote } from './intelligence'
import { currencyKey } from './currency-catalog'
import marketNames from './currency-markets.json'
import { indexedPairHistory, marketIdByName, marketItemName, type MarketHistory } from './market'

export type EconomySource = 'ggg-completed' | 'ninja-exchange' | 'ninja-stash'
export type EconomySort = 'name' | 'price' | 'change' | 'volume' | 'observed' | 'requiredLevel' | 'listings'
export interface EconomyVolume {
  amount: number
  unit: string
  basis: 'completed-hour' | 'ninja-primary'
}
export interface EconomyTrend {
  kind: 'completed-hours' | 'provider-samples'
  pair: { item: string; quote: string }
  points: Array<{ at?: number; value: number | null }>
}
export interface EconomyTableRow {
  id: string
  name: string
  category: string
  categoryLabel: string
  league: string
  source: EconomySource
  price?: number
  quote?: string
  priceMethod?: 'completed-ratio' | 'direct' | 'same-overview-cross' | 'core-rate'
  observedAt?: number
  originalQuote?: { amount: number; currency: string }
  stale: boolean
  volume?: EconomyVolume
  trend?: EconomyTrend
  changePct?: number
  changeWindow?: '1h-completed'
  base?: string
  variant?: string
  requiredLevel?: number
  listings?: number
  detailsId?: string
  /** Unchanged provider rate, never treated as a chart anchor or unit price. */
  providerPairRate?: { rate: number; quote: string; quoteId: string }
  stableItemId?: string
  providerCategory?: string
  corrupted?: boolean
  equipment?: EquipmentDetails
}
export interface EconomyCoverage {
  hasGgg: boolean
  hasNinjaExchange: boolean
  hasNinjaStash: boolean
  missingCompletedHours: number
  cachedCategories: string[]
  staleCategories: string[]
  sourceWarnings: string[]
}
export interface EconomyTableOptions {
  league: string
  quote?: string
  market?: MarketHistory | null
  snapshots?: EconomySnapshot[]
  source?: EconomySource | 'all'
  category?: string
  query?: string
  sort?: EconomySort
  direction?: 'asc' | 'desc'
  now?: number
}
const hour = 3600
const sourceFreshMs = 2 * hour * 1000
const referenceNames: Record<string, string> = { divine: 'Divine Orb', chaos: 'Chaos Orb', exalted: 'Exalted Orb' }

function finite(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) }
function positive(v: unknown): v is number { return finite(v) && v > 0 }
function nonnegative(v: unknown): v is number { return finite(v) && v >= 0 }
function text(v: unknown) { return typeof v === 'string' && v.trim() ? v.trim() : undefined }
function providerStale(snap: EconomySnapshot, now: number) {
  return Boolean(snap.warning || !positive(snap.observed_at) ||
         snap.observed_at > now + 300000 || now - snap.observed_at > sourceFreshMs)
}

function ninjaPrice(quote: Quote, snap: EconomySnapshot, denomination: string) {
  if (!positive(quote.price)) return {}
  const primary = currencyKey(snap.primary_name)
  const denom = currencyKey(denomination)
  if (denom === primary) return { price: quote.price, quote: denomination,
    priceMethod: quote.price_basis === 'core-rate' ? 'core-rate' as const : 'direct' as const }
  const rates = Object.entries(snap.rates ?? {}).filter(([id, rate]) => positive(rate) &&
    currencyKey(snap.rate_names?.[id] ?? referenceNames[id] ?? '') === denom)
  if (rates.length !== 1) return {}
  const cost = quote.price * rates[0][1]
  return positive(cost) ? { price: cost, quote: denomination, priceMethod: 'same-overview-cross' as const } : {}
}

// Saved snapshots may predate these fields. Check native/cache data
// defensively and retain only bounded, plain authored text in the row.
const tooltipGroups = ['properties', 'requirements', 'implicits', 'explicits', 'grants', 'utility', 'flavour'] as const
const tooltipLabels = ['limitedTo', 'radius'] as const
function equipmentLine(value: unknown): string | undefined {
  const line = text(value)
  return line && line.length <= 800 && [...line].length <= 400 &&
    !/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u.test(line) ? line : undefined
}
function equipmentDetails(input: EquipmentDetails | undefined): EquipmentDetails | undefined {
  if (!input || typeof input !== 'object') return undefined
  const result: EquipmentDetails = {}
  for (const key of tooltipGroups) {
    const group = input[key]
    if (!Array.isArray(group)) continue
    const clean = group.slice(0, 16).flatMap(v => {
      const line = equipmentLine(v)
      return line ? [line] : []
    })
    if (clean.length) result[key] = clean
  }
  for (const key of tooltipLabels) {
    const line = equipmentLine(input[key])
    if (line) result[key] = line
  }
  return Object.keys(result).length ? result : undefined
}

function ninjaRow(snap: EconomySnapshot, item: Quote, denomination: string, now: number): EconomyTableRow | undefined {
  const name = text(item.name), id = text(item.id)
  if (!name || !id || !isCategory(snap.category) || !positive(item.price)) return undefined
  const stash = snap.category.startsWith('Unique') || snap.category === 'PrecursorTablets'
  const listings = stash && nonnegative(item.listings) && Number.isSafeInteger(item.listings) ? item.listings : undefined
  const pair = text(item.trend_pair) ?? (stash ? text(snap.primary_name) : undefined)
  // Public overview documentation does not define sample timestamps/cadence.
  // Expose samples with their provider pair; don't turn them into price or a 24h change.
  const points = Array.isArray(item.trend)
    ? item.trend.slice(0, 60).map(value => ({ value: finite(value) ? value : null })) : []
  const trend: EconomyTrend | undefined = pair && points.some(p => p.value !== null)
    ? { kind: 'provider-samples', pair: { item: name, quote: pair }, points } : undefined
  const quoteId = text(item.high_volume_pair_id)
  const highQuote = text(item.trend_pair)
  const price = ninjaPrice(item, snap, denomination)
  const primary = text(snap.primary_name)
  return {
    id: JSON.stringify([stash ? 'ninja-stash' : 'ninja-exchange', snap.league, snap.category, id]),
    name, category: snap.category, categoryLabel: categories[snap.category], league: snap.league,
    source: stash ? 'ninja-stash' : 'ninja-exchange', ...price,
    ...(!('price' in price) && primary ? {originalQuote:{amount:item.price,currency:primary}} : {}),
    observedAt: positive(snap.observed_at) ? snap.observed_at : undefined, stale: providerStale(snap, now),
    volume: !stash && nonnegative(item.volume) && text(snap.primary_name)
      ? { amount: item.volume, basis: 'ninja-primary', unit: snap.primary_name } : undefined,
    listings, trend, base: text(item.base), variant: text(item.variant),
    requiredLevel: stash && nonnegative(item.level_required) && Number.isSafeInteger(item.level_required) ? item.level_required : undefined,
    detailsId: text(item.details_id), stableItemId: text(item.item_id),
    providerCategory: stash ? equipmentLine(item.provider_category) : undefined,
    equipment: stash ? equipmentDetails(item.equipment) : undefined,
    corrupted: typeof item.corrupted === 'boolean' ? item.corrupted : undefined,
    providerPairRate: !stash && quoteId && highQuote && positive(item.high_volume_rate)
      ? { rate: item.high_volume_rate, quoteId, quote: highQuote } : undefined,
  }
}

// Catalog membership annotates the item only, never supplying an observation.
const gggCategories = new Map<string, string | null>()
for (const index of [marketNames.groups, marketNames.offline]) for (const [key, names] of Object.entries(index ?? {})) {
  if (!isCategory(key) || key.startsWith('Unique') || key === 'PrecursorTablets') continue
  for (const name of names) {
    const normalized = currencyKey(name)
    if (!gggCategories.has(normalized)) gggCategories.set(normalized, key)
    else if (gggCategories.get(normalized) !== key) gggCategories.set(normalized, null)
  }
}
for (const name of Object.values(referenceNames)) gggCategories.set(currencyKey(name), 'Currency')

function gggRows(market: MarketHistory, league: string, denomination: string, now: number): EconomyTableRow[] {
  const denomId = marketIdByName(market, league, denomination)
  if (!denomId) return []
  const ids = new Set<string>()
  for (const row of market.markets) {
    if (row.league !== league || !Number.isSafeInteger(row.hour) || row.hour <= 0 ||
        row.hour % hour !== 0 || (row.hour + hour) * 1000 > now) continue
    if (row.from === denomId && row.to !== denomId) ids.add(row.to)
    if (row.to === denomId && row.from !== denomId) ids.add(row.from)
  }
  const rows: EconomyTableRow[] = []
  for (const id of ids) {
    // One unit of the named item (spent) is quoted in the selected currency (received).
    const samples = indexedPairHistory(market, league, id, denomId).filter(
      r => Number.isSafeInteger(r.hour) && r.hour > 0 && r.hour % hour === 0 && (r.hour + hour) * 1000 <= now && positive(r.rate))
    const last = samples.at(-1), prev = samples.at(-2)
    if (!last) continue
    const name = marketItemName(market, id)
    // No interpolation, even when missing hours or nontraded pairs occur.
    const from = Math.max(samples[0].hour, last.hour - 47 * hour)
    const known = new Map(samples.map(sample => [sample.hour, sample.rate]))
    const points: EconomyTrend['points'] = []
    for (let t = from; t <= last.hour; t += hour) points.push({ at: t * 1000, value: known.get(t) ?? null })
    const pct = prev?.hour === last.hour - hour ? ((last.rate / prev.rate) - 1) * 100 : undefined
    const category = gggCategories.get(currencyKey(name))
    rows.push({
      id: JSON.stringify(['ggg-completed', league, id, denomId]),
      name, category: category ?? 'GGGExchange', categoryLabel: category && isCategory(category) ? categories[category] : 'Completed exchange',
      league, source: 'ggg-completed',
      price: last.rate, quote: denomination, priceMethod: 'completed-ratio',
      observedAt: (last.hour + hour) * 1000, stale: now - (last.hour + hour) * 1000 > sourceFreshMs,
      volume: { amount: last.spent, unit: name, basis: 'completed-hour' },
      trend: { kind: 'completed-hours', pair: { item: name, quote: denomination }, points },
      changePct: finite(pct) ? pct : undefined, changeWindow: finite(pct) ? '1h-completed' : undefined,
    })
  }
  return rows
}

function compareOption(a: number | undefined, b: number | undefined, direction: number) {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  return (a - b) * direction
}

export function buildEconomyTable(options: EconomyTableOptions): { rows: EconomyTableRow[]; coverage: EconomyCoverage } {
  const league = options.league.trim()
  const quote = options.quote?.trim() || 'Exalted Orb'
  const now = positive(options.now) ? options.now : Date.now()
  const market = options.market
  const snapshots = (options.snapshots ?? []).filter(s => league && s.league === league && isCategory(s.category) && Array.isArray(s.quotes))
  // Keep one same-league overview per category, never fill missing samples or
  // denomination from a different category/league.
  const categoriesByName = new Map<string, EconomySnapshot>()
  for (const current of snapshots) {
    const prior = categoriesByName.get(current.category)
    if (!prior || (providerStale(prior, now) && !providerStale(current, now)) ||
        (providerStale(current, now) === providerStale(prior, now) && current.observed_at > prior.observed_at)) {
      categoriesByName.set(current.category, current)
    }
  }
  const selected = [...categoriesByName.values()]
  const ggg = market && league ? gggRows(market, league, quote, now) : []
  const ninja = selected.flatMap(snap => snap.quotes.flatMap(item => {
    const row = ninjaRow(snap, item, quote, now)
    return row ? [row] : []
  }))
  const hasGgg = Boolean(league && market?.markets.some(row => row.league === league && positive(row.hour) &&
    Number.isSafeInteger(row.hour) && row.hour % hour === 0 && (row.hour + hour) * 1000 <= now))
  const coverage: EconomyCoverage = {
    hasGgg,
    hasNinjaExchange: ninja.some(r => r.source === 'ninja-exchange'),
    hasNinjaStash: ninja.some(r => r.source === 'ninja-stash'),
    missingCompletedHours: hasGgg && nonnegative(market?.missing_hours) ? market.missing_hours : 0,
    cachedCategories: selected.map(snap => snap.category).sort(),
    staleCategories: selected.filter(snap => providerStale(snap, now)).map(snap => snap.category).sort(),
    sourceWarnings: Array.from(new Set([hasGgg ? market?.warning : undefined, ...selected.map(snap => snap.warning),
      ...(hasGgg && !ggg.length ? ['No completed GGG pair for ' + quote + ' in the selected league.'] : []),
    ].filter((warning): warning is string => Boolean(warning)))),
  }
  const term = options.query?.trim().toLocaleLowerCase()
  const rows = [...ggg, ...ninja].filter(
    r => (!options.source || options.source === 'all' || r.source === options.source) &&
      (!options.category || options.category === 'all' || r.category === options.category) &&
      (!term || [r.name, r.variant, r.base, r.categoryLabel].some(s => s?.toLocaleLowerCase().includes(term))))
  const sign = options.direction === 'asc' ? 1 : -1
  rows.sort((a, b) => {
    let order = 0
    switch (options.sort ?? 'price') {
      case 'name': order = a.name.localeCompare(b.name) * sign; break
      case 'price': order = compareOption(a.price, b.price, sign); break
      case 'change': order = compareOption(a.changePct, b.changePct, sign); break
      case 'observed': order = compareOption(a.observedAt, b.observedAt, sign); break
      case 'requiredLevel': order = compareOption(a.requiredLevel, b.requiredLevel, sign); break
      case 'listings': order = compareOption(a.listings, b.listings, sign); break
      case 'volume': {
        // Group incompatible dimensions before comparing amounts; never rank
        // a listing count against traded currency or different volume units.
        if (a.volume && b.volume) order = a.volume.basis.localeCompare(b.volume.basis) ||
          a.volume.unit.localeCompare(b.volume.unit) || compareOption(a.volume.amount, b.volume.amount, sign)
        else order = a.volume ? -1 : b.volume ? 1 : 0
        break
      }
    }
    return order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  })
  return { rows, coverage }
}

export function economyMarketRows(market: MarketHistory | null | undefined, snapshots: EconomySnapshot[],
  league: string, quote?: string, now?: number) {
  return buildEconomyTable({ market, snapshots, league, quote, now }).rows
}
