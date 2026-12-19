import { currencyKey } from './currency-catalog'
import { currencyLabel } from './currency-view'
import { preferences, type EconomySnapshot } from './intelligence'
import { marketItemName, pairHistory, type MarketHistory, type MarketRow } from './market'
import {
  buildPriceHistorySeries, formatTriRate, lookupNinjaValuation, marketItemCandidates, TRADE_CURRENCIES,
  type PriceHistoryWindow, type TradeCurrency,
} from './market-valuation'
import { action, e, empty, icon } from './ui'

export const graphicsColors = ['#f0cd7e', '#5cc2ff', '#ff7070', '#52d68a', '#c084fc', '#fb923c']
export const graphicsCategories = [
  'All', 'Currency', 'Essences', 'Ritual', 'Breach', 'Abyss', 'Delirium',
  'Fragments', 'Runes', 'Soul Cores', 'Expedition', 'Idols', 'Gems', 'Verisium', 'Uniques',
] as const
export const graphicsOptions = [
  ['smooth', 'Smooth'], ['showArea', 'Area'], ['showAverage', 'Avg'], ['showPoints', 'Points'], ['showGrid', 'Grid'],
] as const
export const graphicsScales = [['value', 'Price'], ['percent', '% Change'], ['log', 'Log']] as const
export const graphicsSources = [['auto', 'Auto'], ['ninja', 'poe.ninja'], ['ggg', 'GGG Hourly']] as const
export const graphicsHours = ['6', '12', '24', 'all'] as const
export const graphicsPickerPageSize = 40
export const graphicsCompareLimit = graphicsColors.length

export interface ExchangeGraphicsState {
  series: string[]
  hidden: Set<string>
  quoteCurrency: TradeCurrency
  scale: typeof graphicsScales[number][0]
  windowDays: PriceHistoryWindow
  hourlyWindow: typeof graphicsHours[number]
  source: typeof graphicsSources[number][0]
  smooth: boolean
  showArea: boolean
  showAverage: boolean
  showPoints: boolean
  showGrid: boolean
  query: string
  category: typeof graphicsCategories[number]
  pickerLimit: number
}

export function createExchangeGraphics(quoteCurrency: TradeCurrency): ExchangeGraphicsState {
  return {
    series: [quoteCurrency === 'Divine Orb' ? 'Exalted Orb' : 'Divine Orb'], hidden: new Set(), quoteCurrency, scale: 'value',
    windowDays: 7, hourlyWindow: 'all', source: 'auto', smooth: true, showArea: true,
    showAverage: false, showPoints: true, showGrid: true, query: '', category: 'All', pickerLimit: graphicsPickerPageSize,
  }
}

export const exchangeGraphics = createExchangeGraphics(preferences.defaultCurrency)

export function selectGraphicsSeries(settings: ExchangeGraphicsState, names: string[]) {
  const unique = new Map(names.filter(name => name.trim()).map(name => [currencyKey(name), name.trim()]))
  settings.series = [...unique.values()].slice(0, graphicsCompareLimit)
  const selected = new Set(settings.series.map(currencyKey))
  for (const key of settings.hidden) if (!selected.has(key)) settings.hidden.delete(key)
}

const hour = 3_600_000
const day = 24 * hour
const utc = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23',
})
const utcLabel = (t: number) => utc.format(t) + ' UTC'
const positive = (value: number): boolean => Number.isFinite(value) && value > 0
const shortCurrency = (name: TradeCurrency) => name.replace(' Orb', '')
const signedPercent = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) ? '—' : (value >= 0.005 ? '+' : '') + Number(value.toFixed(2)).toLocaleString() + '%'

type RawPoint = { t: number; rawValue: number; label: string }
export type GraphicsPoint = RawPoint & { pctChange: number }
type SeriesSource = 'ggg' | 'poe.ninja' | 'none'
interface GraphicsStats { start: number; current: number; low: number; high: number; avg: number; changePct: number; spreadPct: number }

export interface GraphicsSeries {
  name: string
  color: string
  hidden: boolean
  sourceKind: SeriesSource
  provenance: string
  cadence: number
  points: GraphicsPoint[]
  stats?: GraphicsStats
}

interface Observations {
  sourceKind: Exclude<SeriesSource, 'none'>
  provenance: string
  cadence: number
  points: RawPoint[]
}

function marketContext(market: MarketHistory | undefined, snapshots: EconomySnapshot[], league: string) {
  const pairs = new Map<string, MarketRow[]>()
  const itemIds = new Map<string, string>()
  const ambiguous = new Set<string>()
  const scopedSnapshots = snapshots.filter(snapshot => snapshot.league === league)
  const pairKey = (a: string, b: string) => a < b ? a + '\0' + b : b + '\0' + a
  let latestHour = 0
  const marketRows = market?.markets.filter(row => row.league === league) ?? []
  const ids = new Set<string>()
  for (const row of marketRows) {
    if (!Number.isFinite(row.hour) || row.hour <= 0) continue
    latestHour = Math.max(latestHour, row.hour * 1000)
    const key = pairKey(row.from, row.to)
    const rows = pairs.get(key)
    if (rows) rows.push(row)
    else pairs.set(key, [row])
    ids.add(row.from)
    ids.add(row.to)
  }
  for (const id of ids) {
    const key = currencyKey(marketItemName(market, id))
    if (!key) continue
    if (itemIds.has(key)) ambiguous.add(key)
    else itemIds.set(key, id)
  }
  for (const key of ambiguous) itemIds.delete(key)

  const history = (from: string, to: string) => {
    const fromId = itemIds.get(currencyKey(from))
    const toId = itemIds.get(currencyKey(to))
    return fromId && toId ? pairHistory(pairs.get(pairKey(fromId, toId)) ?? [], league, fromId, toId) : []
  }
  const ninjaCache = new Map<string, ReturnType<typeof lookupNinjaValuation>>()
  const ninja = (name: string) => {
    const key = currencyKey(name)
    if (!ninjaCache.has(key)) ninjaCache.set(key, lookupNinjaValuation(name, scopedSnapshots, league))
    return ninjaCache.get(key)
  }
  return { latestHour, ninja, history, saved: market?.saved, warning: market?.warning }
}

type GraphicsMarketContext = ReturnType<typeof marketContext>

function hourlyPoints(name: string, settings: ExchangeGraphicsState, context: GraphicsMarketContext): Observations | undefined {
  const quote = settings.quoteCurrency
  const hours = settings.source === 'ggg'
    ? (settings.hourlyWindow === 'all' ? Infinity : Number(settings.hourlyWindow))
    : settings.windowDays * 24
  const cutoff = context.latestHour - hours * hour
  const direct = (from: string, to: string) => new Map(context.history(from, to)
    .filter(row => row.hour * 1000 > cutoff).map(row => [row.hour, row.rate] as const))
  const rates = direct(name, quote)
  let bridged = false
  if (rates.size < 2 && quote !== 'Exalted Orb' && currencyKey(name) !== 'exalted orb') {
    const cross = direct('Exalted Orb', quote)
    for (const [at, rate] of direct(name, 'Exalted Orb')) {
      const conversion = rate * (cross.get(at) ?? NaN)
      if (!rates.has(at) && positive(conversion)) {
        rates.set(at, conversion)
        bridged = true
      }
    }
  }
  if (rates.size < 2) return undefined
  return {
    sourceKind: 'ggg', cadence: hour,
    provenance: 'GGG completed hours' + (bridged ? ' · Same-hour Exalted conversion' : '') +
      (context.saved || context.warning ? ' · Saved snapshot' : ''),
    points: [...rates].sort(([a], [b]) => a - b)
      .map(([at, rawValue]) => ({ t: at * 1000, rawValue, label: utcLabel(at * 1000) })),
  }
}

function ninjaPoints(name: string, settings: ExchangeGraphicsState, context: GraphicsMarketContext): Observations | undefined {
  const quote = settings.quoteCurrency
  const valuation = context.ninja(name)
  const tradeName = TRADE_CURRENCIES.find(currency => currencyKey(currency) === currencyKey(name))
  const quoteValuation = context.ninja(quote)
  const direct = currencyKey(valuation?.trendPair ?? '') === currencyKey(quote)
  const inverseRate = !direct && tradeName && currencyKey(quoteValuation?.trendPair ?? '') === currencyKey(name)
    ? quoteValuation?.rates[tradeName] : undefined
  const invert = inverseRate !== undefined && positive(inverseRate)
  const picked = invert ? quoteValuation : valuation
  const observedAt = picked?.observedAt
  const rate = invert ? 1 / inverseRate : valuation?.rates[quote]
  if (!picked || !observedAt || !positive(observedAt) || rate === undefined || !positive(rate)) return undefined

  const trend = picked.trend
  // The provider's current estimate can anchor the last sample only when that slot is present.
  if (!Number.isFinite(trend.at(-1))) return undefined
  const bridged = !direct && !invert
  let quoteByIndex: Map<number, number> | undefined
  if (bridged) {
    const via = currencyKey(picked.trendPair ?? '')
    if (!via || !quoteValuation || quoteValuation.observedAt !== observedAt ||
      currencyKey(quoteValuation.trendPair ?? '') !== via || quoteValuation.trend.length !== trend.length ||
      !Number.isFinite(quoteValuation.trend.at(-1))) return undefined
    const quoteTrend = buildPriceHistorySeries(quoteValuation.trend, 1)
    if (!quoteTrend?.isValue) return undefined
    quoteByIndex = new Map(quoteTrend.series.map(({ index, value }) => [index, value]))
  }
  const built = buildPriceHistorySeries(trend, invert ? inverseRate : rate)
  if (!built?.isValue) return undefined
  const cadence = Math.min(day, 7 * day / (trend.length - 1))
  const points = built.series.flatMap(({ index, value }) => {
    const age = Math.round((trend.length - 1 - index) * cadence)
    const quoteValue = quoteByIndex ? quoteByIndex.get(index) : 1
    if (age > settings.windowDays * day || !positive(value) || quoteValue === undefined || !positive(quoteValue)) return []
    const rawValue = invert ? 1 / value : value / quoteValue
    if (!positive(rawValue)) return []
    return [{ t: observedAt - age, rawValue, label: '≈ ' + utcLabel(observedAt - age) }]
  })
  if (points.length < 2) return undefined
  return {
    points, cadence, sourceKind: 'poe.ninja',
    provenance: 'poe.ninja trend estimate' + (bridged ? ' · Matched ' + picked.trendPair + ' trends' : '') +
      ' · Snapshot ' + utcLabel(observedAt) + (picked.stale ? ' · Saved or stale estimate' : ''),
  }
}

function graphicsSeries(name: string, index: number, settings: ExchangeGraphicsState, context: GraphicsMarketContext): GraphicsSeries {
  const result: GraphicsSeries = {
    name, color: graphicsColors[index % graphicsCompareLimit], hidden: settings.hidden.has(currencyKey(name)),
    sourceKind: 'none', provenance: 'No multi-point history', points: [], cadence: hour,
  }
  if (currencyKey(name) === currencyKey(settings.quoteCurrency)) return { ...result, provenance: 'Same currency as the quote' }
  const observations =
    (settings.source !== 'ggg' ? ninjaPoints(name, settings, context) : undefined) ??
    (settings.source !== 'ninja' ? hourlyPoints(name, settings, context) : undefined)
  if (!observations) return result

  const start = observations.points[0].rawValue
  const points = observations.points.map(point => ({ ...point, pctChange: ((point.rawValue - start) / start) * 100 }))
  if (points.some(point => !Number.isFinite(point.pctChange))) return result
  const values = points.map(point => point.rawValue)
  const low = Math.min(...values)
  const high = Math.max(...values)
  return {
    ...result, ...observations, points,
    stats: {
      start, current: values.at(-1)!, low, high, avg: values.reduce((sum, value) => sum + value / values.length, 0),
      changePct: points.at(-1)!.pctChange, spreadPct: ((high - low) / low) * 100,
    },
  }
}

export function buildGraphicsSeries(
  settings: ExchangeGraphicsState, market: MarketHistory | undefined, snapshots: EconomySnapshot[], league: string,
): GraphicsSeries[] {
  const context = marketContext(market, snapshots, league)
  return settings.series.slice(0, graphicsCompareLimit).map((name, index) => graphicsSeries(name, index, settings, context))
}

export function graphicsTopMovers(
  settings: ExchangeGraphicsState, market: MarketHistory | undefined, snapshots: EconomySnapshot[], league: string,
) {
  const context = marketContext(market, snapshots, league)
  const isThinNoise = (name: string) => {
    const val = context.ninja(name)
    return Boolean(val && val.listings != null && val.listings < 5 && (val.volume == null || val.volume < 5))
  }
  return marketItemCandidates('', market, snapshots, league).filter(candidate => candidate.priced)
    .map(({ name }) => graphicsSeries(name, 0, settings, context))
    .filter(series => series.stats && Number.isFinite(series.stats.changePct) && Math.abs(series.stats.changePct) >= 0.5)
    .sort((a, b) => Number(isThinNoise(a.name)) - Number(isThinNoise(b.name)) ||
      Math.abs(b.stats!.changePct) - Math.abs(a.stats!.changePct) || a.name.localeCompare(b.name))
    .slice(0, graphicsCompareLimit).map(series => series.name)
}

const plot = { left: 94, right: 899, top: 25, bottom: 331 }
const coord = (value: number) => Number(value.toFixed(2))
const visualValue = (scale: ExchangeGraphicsState['scale'], value: number, percent: number) =>
  scale === 'percent' ? percent : scale === 'log' ? Math.log10(value) : value

interface ChartPoint extends GraphicsPoint { x: number; y: number }
interface ChartLine { name: string; color: string; provenance: string; points: ChartPoint[] }
interface ChartData { quote: TradeCurrency; lines: ChartLine[] }

function chartPath(points: ChartPoint[], smooth: boolean, cadence: number) {
  return points.reduce<string[][]>((segments, point, index) => {
    const previous = points[index - 1]
    if (!previous || point.t - previous.t > cadence * 1.1) {
      segments.push(['M' + point.x + ' ' + point.y])
    } else {
      const mid = coord((previous.x + point.x) / 2)
      segments.at(-1)!.push(smooth
        ? 'C' + mid + ' ' + previous.y + ' ' + mid + ' ' + point.y + ' ' + point.x + ' ' + point.y
        : 'L' + point.x + ' ' + point.y)
    }
    return segments
  }, [])
}

let chartDateAxis: Intl.DateTimeFormat | undefined
let chartTimeAxis: Intl.DateTimeFormat | undefined
export function renderGraphicsChartSvg(series: GraphicsSeries[], settings: ExchangeGraphicsState): string {
  const shown = series.filter(row => !row.hidden && row.stats && row.points.length > 1)
  if (!shown.length) return ''
  const points = shown.flatMap(row => row.points)
  const start = Math.min(...points.map(point => point.t))
  const end = Math.max(...points.map(point => point.t))
  const domain = points.map(point => visualValue(settings.scale, point.rawValue, point.pctChange))
  const min = Math.min(...domain)
  const max = Math.max(...domain)
  const margin = (max - min) * 0.08 || Math.abs(max) * 0.05 || 0.05
  const low = settings.scale === 'value' ? Math.max(0, min - margin) : min - margin
  const high = max + margin
  const x = (t: number) => coord(plot.left + (t - start) / (end - start) * (plot.right - plot.left))
  const y = (v: number) => coord(plot.bottom - (v - low) / (high - low) * (plot.bottom - plot.top))
  const data: ChartData = {
    quote: settings.quoteCurrency,
    lines: shown.map(row => ({
      name: row.name, color: row.color, provenance: row.provenance,
      points: row.points.map(point => ({ ...point, x: x(point.t), y: y(visualValue(settings.scale, point.rawValue, point.pctChange)) })),
    })),
  }
  const yTicks = Array.from({ length: 5 }, (_, i) => {
    const yy = plot.top + (plot.bottom - plot.top) * i / 4
    const tick = high - (high - low) * i / 4
    const label = settings.scale === 'percent' ? signedPercent(tick) : formatTriRate(settings.scale === 'log' ? 10 ** tick : tick)
    return (settings.showGrid ? '<path class="gfx-gridline" d="M' + plot.left + ' ' + yy + 'H' + plot.right + '"/>' : '') +
      '<text x="' + (plot.left - 10) + '" y="' + (yy + 4) + '" text-anchor="end">' + e(label) + '</text>'
  }).join('')
  const approximate = shown.some(row => row.sourceKind === 'poe.ninja')
  const dateAxis = chartDateAxis ??= new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const timeAxis = end - start >= 4 * day ? dateAxis :
    (chartTimeAxis ??= new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }))
  const multipleDates = end - start < 4 * day && dateAxis.format(start) !== dateAxis.format(end)
  const xTicks = Array.from({ length: 5 }, (_, i) => {
    const t = start + (end - start) * i / 4
    const xx = x(t)
    const label = multipleDates ? dateAxis.format(t) + ' ' + timeAxis.format(t) : timeAxis.format(t)
    return (settings.showGrid ? '<path class="gfx-gridline" d="M' + xx + ' ' + plot.top + 'V' + plot.bottom + '"/>' : '') +
      '<text x="' + xx + '" y="357" text-anchor="' + (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') + '">' + e(label) + '</text>'
  }).join('')
  const zero = settings.scale === 'percent' ?
    '<path class="gfx-zero" d="M' + plot.left + ' ' + y(0) + 'H' + plot.right + '"/><text class="gfx-zero-label" x="' +
    (plot.right - 5) + '" y="' + (y(0) - 5) + '" text-anchor="end">0%</text>' : ''
  const gradients = settings.showArea ? '<defs>' + data.lines.map((line, index) =>
    '<linearGradient id="gfx-fill-' + index + '" x2="0" y2="1"><stop stop-color="' + line.color + '" stop-opacity=".24"/>' +
    '<stop offset="1" stop-color="' + line.color + '" stop-opacity="0"/></linearGradient>').join('') + '</defs>' : ''
  const paths = data.lines.map((line, index) => {
    const row = shown[index]
    const startValue = row.stats!.start
    const mean = row.stats!.avg
    const yy = y(visualValue(settings.scale, mean, (mean - startValue) / startValue * 100))
    const segments = chartPath(line.points, settings.smooth, row.cadence)
    const area = settings.showArea ? segments.filter(segment => segment.length > 1).map(segment =>
      '<path class="gfx-area" fill="url(#gfx-fill-' + index + ')" d="' + segment.join(' ') + ' V' + plot.bottom +
      ' H' + segment[0].slice(1).split(' ')[0] + ' Z"/>').join('') : ''
    const markers = line.points.filter((point, i, all) => settings.showPoints ||
      (point.t - (all[i - 1]?.t ?? -Infinity) > row.cadence * 1.1 && (all[i + 1]?.t ?? Infinity) - point.t > row.cadence * 1.1))
    return area + (settings.showAverage
      ? '<path class="gfx-average" stroke="' + line.color + '" d="M' + plot.left + ' ' + yy + 'H' + plot.right + '"/>' : '') +
      '<path class="gfx-curve' + (row.sourceKind === 'poe.ninja' ? ' is-estimate' : '') + '"' +
      (row.sourceKind === 'poe.ninja' ? ' stroke-dasharray="6 4"' : '') + ' stroke="' + line.color + '" d="' + segments.map(segment => segment.join(' ')).join(' ') + '"/>' +
      markers.map(point => '<circle class="gfx-point" cx="' + point.x + '" cy="' + point.y + '" r="3.5" fill="' + line.color + '"/>').join('')
  }).join('')
  return '<svg id="gfx-chart" class="gfx-chart" viewBox="0 0 920 380" tabindex="0" role="img" ' +
    'aria-label="Currency history. Use the left and right arrow keys to inspect observations." data-chart-points="' + e(JSON.stringify(data)) + '">' +
    gradients + '<g class="gfx-axes">' + yTicks + xTicks + '<path class="gfx-axis" d="M' + plot.left + ' ' + plot.top +
    'V' + plot.bottom + 'H' + plot.right + '"/>' + zero + '</g>' + paths +
    '<text class="gfx-axis-note" x="' + plot.left + '" y="377">' + (approximate ? 'UTC | Estimates use approximate positions' : 'Completed-hour UTC') + '</text>' +
    '<g class="gfx-hover-layer" aria-hidden="true"></g><rect class="gfx-hit-area" x="' + plot.left + '" y="' + plot.top +
    '" width="' + (plot.right - plot.left) + '" height="' + (plot.bottom - plot.top) + '" fill="transparent"/></svg>'
}

function chip(group: string, key: string, label: string, selected: boolean) {
  return '<button type="button" class="chip' + (selected ? ' active' : '') + '" data-action="gfx-' + group + ':' + e(key) +
    '" aria-pressed="' + selected + '">' + e(label) + '</button>'
}

function optionGroup(title: string, group: string, options: readonly (readonly [string, string])[], current: string) {
  return '<div class="gfx-options" role="group" aria-label="' + e(title) + '"><span>' + e(title) + '</span>' +
    options.map(([key, label]) => chip(group, key, label, current === key)).join('') + '</div>'
}

function toolbar(settings: ExchangeGraphicsState) {
  const ranges = settings.source === 'ggg'
    ? graphicsHours.map(key => [key, key === 'all' ? 'All' : key + 'h'] as const)
    : [['1', '24h'], ['3', '3d'], ['7', '7d']] as const
  return '<div class="panel gfx-toolbar" data-no-poe-terms>' +
    optionGroup('Source', 'source', graphicsSources, settings.source) +
    optionGroup('Quote', 'quote', TRADE_CURRENCIES.map(currency => [currency, shortCurrency(currency)]), settings.quoteCurrency) +
    optionGroup('Scale', 'scale', graphicsScales, settings.scale) +
    optionGroup('Range', 'window', ranges, settings.source === 'ggg' ? settings.hourlyWindow : String(settings.windowDays)) +
    '<details class="gfx-styles" data-details-key="gfx-chart-style"><summary>Chart style</summary>' +
    '<div class="gfx-options" role="group" aria-label="Chart style">' +
    graphicsOptions.map(([key, label]) => chip('opt', key, label, settings[key])).join('') + '</div></details></div>'
}

function swatch(color: string) {
  return '<span class="gfx-swatch" style="--gfx-color:' + color + '" aria-hidden="true"></span>'
}

function delta(pct: number | undefined) {
  const tone = !pct ? '' : pct > 0 ? ' is-rise' : ' is-fall'
  return '<span class="gfx-delta' + tone + '">' + e(signedPercent(pct)) + '</span>'
}

function comparedCurrencies(series: GraphicsSeries[], settings: ExchangeGraphicsState) {
  return '<section class="panel gfx-compared" aria-label="Compared currencies"><h2>Compared <span>' + series.length + '/' +
    graphicsCompareLimit + '</span></h2><div class="gfx-presets" data-no-poe-terms>' +
    action('Divine + Chaos + Annul', 'gfx-preset:trio') + action('Top Movers', 'gfx-preset:movers') +
    action('Reset', 'gfx-preset:reset') + '</div>' +
    '<div class="gfx-compared-list" data-scroll-key="gfx-compared">' +
    (series.length ? series.map(row => {
      const name = e(row.name)
      const target = e(encodeURIComponent(row.name))
      const rate = row.stats?.current
      const rateLabel = rate === undefined ? row.provenance : formatTriRate(rate) + ' ' + shortCurrency(settings.quoteCurrency)
      return '<div class="gfx-compared-row' + (row.hidden ? ' is-hidden' : '') + '">' + swatch(row.color) +
        '<div class="gfx-currency" data-no-poe-terms>' + currencyLabel(row.name, true) + '<small title="' + e(row.provenance) + '">' +
        e(rateLabel) + '</small>' +
        (row.stats ? '<small class="gfx-series-source">' + e(row.provenance) + '</small>' : '') + '</div>' +
        delta(row.stats?.changePct) + '<button type="button" class="icon-button gfx-vis" data-action="gfx-toggle-vis:' + target +
        '" aria-pressed="' + !row.hidden + '" aria-label="Show ' + name + '" title="' + (row.hidden ? 'Show' : 'Hide') + ' ' + name + '">' +
        icon('pulse', 15) + '</button><button type="button" class="icon-button" data-action="gfx-remove:' + target +
        '" aria-label="Remove ' + name + '" title="Remove ' + name + '">' + icon('close', 15) + '</button></div>'
    }).join('') : '<p class="muted">Pick a currency below to start.</p>') + '</div></section>'
}

const categoryAliases: Record<string, string> = {
  'abyssal bones': 'abyss', 'catalysts': 'breach', 'liquid emotions': 'delirium', 'omens': 'ritual',
  'uncut gems': 'gems', 'lineage gems': 'gems', 'lineage support gems': 'gems',
  'other currencies': 'currency', 'currency exchange': 'currency',
}

function latestGraphicsRate(name: string, settings: ExchangeGraphicsState, context: GraphicsMarketContext) {
  const quote = settings.quoteCurrency
  if (currencyKey(name) === currencyKey(quote)) return undefined
  const ninja = settings.source !== 'ggg' ? context.ninja(name)?.rates[quote] : undefined
  if (ninja !== undefined || settings.source === 'ninja') return ninja
  const direct = context.history(name, quote).at(-1)
  if (direct) return direct.rate
  const rightByHour = new Map(context.history('Exalted Orb', quote).map(row => [row.hour, row.rate]))
  const leftHistory = context.history(name, 'Exalted Orb')
  for (let i = leftHistory.length - 1; i >= 0; i--) {
    const left = leftHistory[i]
    const rightRate = rightByHour.get(left.hour)
    if (rightRate !== undefined) {
      const bridged = left.rate * rightRate
      if (positive(bridged)) return bridged
    }
  }
  return undefined
}

export function graphicsPickerRows(
  settings: ExchangeGraphicsState, market: MarketHistory | undefined, snapshots: EconomySnapshot[], league: string,
  context = marketContext(market, snapshots, league),
) {
  const category = currencyKey(settings.category)
  const includesCategory = (value: string) => {
    const key = currencyKey(value)
    return category === 'all' || (category === 'uniques' ? key.startsWith('unique') : (categoryAliases[key] ?? key) === category)
  }
  const candidates = marketItemCandidates(settings.query, market, snapshots, league, includesCategory)
  const selected = new Set(settings.series.map(currencyKey))
  const quote = settings.quoteCurrency
  if (!candidates.length) return '<p class="muted gfx-no-matches">No currencies match these filters.</p>'
  const rows = candidates.slice(0, settings.pickerLimit).map(candidate => {
    const { name, key } = candidate
    const active = selected.has(key)
    const rate = candidate.priced ? latestGraphicsRate(name, settings, context) : undefined
    const rateLabel = key === currencyKey(quote) ? 'Quote currency' : rate === undefined ? '—' : formatTriRate(rate) + ' ' + shortCurrency(quote)
    const atLimit = !active && selected.size >= graphicsCompareLimit
    return '<div class="gfx-picker-row" data-no-poe-terms>' + currencyLabel(name, true) + '<small class="gfx-picker-rate">' + e(rateLabel) +
      '</small><button type="button" class="chip' + (active ? ' active' : '') + '" data-action="gfx-toggle:' +
      e(encodeURIComponent(name)) + '" aria-pressed="' + active + '" aria-label="' + (active ? 'Remove ' : 'Compare ') + e(name) + '"' +
      (atLimit ? ' disabled title="Remove a currency to compare another"' : '') + '>' + (active ? '✓ Added' : '+ Compare') + '</button></div>'
  }).join('')
  return rows + (candidates.length > settings.pickerLimit ? action('Show more', 'gfx-more', 'plus') : '')
}

function statsStrip(series: GraphicsSeries[], quote: TradeCurrency) {
  if (!series.length) return ''
  const summaryRate = (a: number, b: number, divider: string) =>
    e(formatTriRate(a) + divider + formatTriRate(b))
  return '<div class="panel gfx-stats" data-scroll-key="gfx-stats" role="region" aria-label="Current chart statistics" tabindex="0"><table>' +
    '<caption class="sr-only">Period statistics in ' + e(quote) + '</caption><thead><tr><th scope="col">Currency</th>' +
    '<th scope="col">Start → Now</th><th scope="col">Low / High</th><th scope="col">Net %</th><th scope="col">Spread %</th></tr></thead><tbody>' +
    series.map(row => '<tr' + (row.hidden ? ' class="is-hidden"' : '') + '><th scope="row" title="' + e(row.provenance) +
      '"><span class="gfx-stat-name" data-no-poe-terms>' + swatch(row.color) + currencyLabel(row.name, true) + '</span></th>' +
      (row.stats ? '<td>' + summaryRate(row.stats.start, row.stats.current, ' → ') + '</td><td>' +
        summaryRate(row.stats.low, row.stats.high, ' / ') + '</td><td>' + delta(row.stats.changePct) + '</td><td>' +
        e(signedPercent(row.stats.spreadPct).replace(/^\+/, '')) + '</td>'
        : '<td colspan="4" class="muted">' + e(row.provenance) + '</td>') + '</tr>').join('') + '</tbody></table></div>'
}

function stageContent(series: GraphicsSeries[], settings: ExchangeGraphicsState, league: string, busy: boolean) {
  const shown = series.filter(row => !row.hidden && row.stats)
  if (shown.length) {
    const official = shown.some(row => row.sourceKind === 'ggg')
    const estimates = shown.some(row => row.sourceKind === 'poe.ninja')
    const count = shown.reduce((n, row) => n + row.points.length, 0)
    const legend = [official ? '<span>GGG completed hours</span>' : '',
      estimates ? '<span class="is-estimate">poe.ninja estimates</span>' : ''].join('')
    return '<div class="gfx-stage-caption"><div class="gfx-stage-legend">' + legend +
      '<small>' + e(league) + (league ? ' / ' : '') + count + ' plotted observations</small></div>' +
      (estimates ? '<p class="fine">Dashed lines are provider estimates placed approximately on the time axis, not completed trades.</p>' : '') + '</div>' +
      '<div class="gfx-plot">' + renderGraphicsChartSvg(series, settings) + '</div>' +
      '<div id="gfx-tooltip" class="gfx-tooltip" role="tooltip" hidden></div><span id="gfx-announcement" class="sr-only" aria-live="polite"></span>'
  }
  const visible = series.filter(row => !row.hidden)
  const quoteOnly = visible.length > 0 && visible.every(row => currencyKey(row.name) === currencyKey(settings.quoteCurrency))
  const hidden = series.length > 0 && series.every(row => row.hidden)
  const title = hidden ? 'All chart series are hidden' : quoteOnly ? 'A currency cannot be quoted in itself' :
    series.length ? 'No comparable history in this range' : 'Choose an item to chart'
  const detail = hidden ? 'Show a series from the Compared list to bring it back.' :
    quoteOnly ? 'Change the quote currency or compare a different item.' :
    !series.length ? 'Use the search or a preset to add your first item.' :
    settings.source === 'ninja' ? 'This league and quote need two matching provider estimates. If none are saved, configure the Economy proxy in Settings or switch to GGG.' :
    'This league and quote need at least two comparable observations. Try a wider range, switch source, or refresh.'
  const refresh = series.length && !hidden && !quoteOnly
    ? '<button type="button" id="gfx-refresh-empty" class="button" data-action="gfx-refresh"' +
      (busy ? ' aria-disabled="true"' : '') + '>' + icon('refresh', 16) + (busy ? 'Refreshing.' : 'Refresh observations') + '</button>' : ''
  return empty('pulse', title, detail, refresh)

}

export function exchangeGraphicsTab(
  settings: ExchangeGraphicsState, market: MarketHistory | undefined, snapshots: EconomySnapshot[], league: string,
  status: { busy?: boolean; notice?: string } = {},
): string {
  const context = marketContext(market, snapshots, league)
  const series = settings.series.slice(0, graphicsCompareLimit).map((name, index) => graphicsSeries(name, index, settings, context))
  return '<div class="gfx-workspace" role="tabpanel" aria-labelledby="exchange-tab-graphics">' +
    '<div class="gfx-sidebar">' + comparedCurrencies(series, settings) +
    '<section class="panel gfx-picker" aria-label="Add currency to chart"><h2>Add Currency to Chart</h2>' +
    '<div class="search-field">' + icon('search', 16) + '<input id="gfx-search" type="search" value="' + e(settings.query) +
    '" placeholder="Find a currency…" aria-label="Find a currency to compare"></div>' +
    '<div class="gfx-categories" role="group" aria-label="Currency category">' +
    graphicsCategories.map(category => chip('cat', category, category, settings.category === category)).join('') + '</div>' +
    '<div id="gfx-picker-list" class="gfx-picker-list" data-scroll-key="gfx-picker">' +
    graphicsPickerRows(settings, market, snapshots, league, context) + '</div></section></div>' +
    '<div class="gfx-main" data-scroll-key="gfx-main">' + toolbar(settings) +
    (status.notice ? '<p class="callout gfx-notice" role="status">' + e(status.notice) + '</p>' : '') +
    '<section class="panel gfx-stage" aria-label="Currency history">' + stageContent(series, settings, league, Boolean(status.busy)) +
    '</section>' + statsStrip(series, settings.quoteCurrency) + '</div></div>'
}

const chartInteractions = new WeakMap<SVGSVGElement, {
  data: ChartData; samples: ChartPoint[]; index: number; tooltip: HTMLElement; stage: HTMLElement; layer: SVGGElement;
}>()

function chartInteraction(svg: SVGSVGElement) {
  const existing = chartInteractions.get(svg)
  if (existing) return existing
  const stage = svg.closest<HTMLElement>('.gfx-stage')
  const tooltip = stage?.querySelector<HTMLElement>('#gfx-tooltip')
  const layer = svg.querySelector<SVGGElement>('.gfx-hover-layer')
  if (!stage || !tooltip || !layer || !svg.dataset.chartPoints) return
  const data: ChartData = JSON.parse(svg.dataset.chartPoints)
  const samples = [...new Map(data.lines.flatMap(line => line.points.map(point => [point.t + '|' + point.label, point] as const))).values()]
    .sort((a, b) => a.t - b.t)
  if (!samples.length) return
  const interaction = { data, samples, index: -1, tooltip, stage, layer }
  chartInteractions.set(svg, interaction)
  return interaction
}

function nearest(points: ChartPoint[], target: number, key: 'x' | 't') {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = (low + high) >>> 1
    if (points[middle][key] < target) low = middle + 1
    else high = middle
  }
  return low > 0 && Math.abs(points[low - 1][key] - target) < Math.abs(points[low][key] - target) ? low - 1 : low
}

function inspectPoint(svg: SVGSVGElement, index: number, clientX: number, clientY: number, keyboard = false) {
  const interaction = chartInteraction(svg)
  if (!interaction) return
  const { data, samples, tooltip, stage, layer } = interaction
  if (interaction.index !== index || tooltip.hidden) {
    interaction.index = index
    const selected = samples[index]
    const readings = data.lines.map(line => {
      const point = line.points[nearest(line.points, selected.t, 't')]
      return { line, point: point.t === selected.t && point.label === selected.label ? point : undefined }
    })
    const heading = selected.label
    layer.innerHTML = '<path class="gfx-crosshair" d="M' + selected.x + ' ' + plot.top + 'V' + plot.bottom + '"/>' +
      readings.flatMap(({ line, point }) => point ? ['<circle class="gfx-focus-point" cx="' + point.x + '" cy="' + point.y +
        '" r="5.5" fill="' + line.color + '"/>'] : []).join('')
    tooltip.innerHTML = '<strong>' + e(heading) + '</strong>' + readings.map(({ line, point }) =>
      '<div class="gfx-tip-row"><span>' + swatch(line.color) + e(line.name) + '</span>' +
      (point ? '<b>' + e(formatTriRate(point.rawValue) + ' ' + shortCurrency(data.quote)) + '</b>' + delta(point.pctChange) +
        '<small>' + e(line.provenance) + '</small>' : '<small>No matching sample at this position</small>') + '</div>').join('')
    tooltip.hidden = false
  }
  if (keyboard) {
    const announcement = stage.querySelector('#gfx-announcement')
    if (announcement) announcement.textContent = tooltip.textContent
  }
  const box = stage.getBoundingClientRect()
  const left = clientX - box.left
  const top = clientY - box.top
  const maxLeft = Math.max(8, stage.clientWidth - tooltip.offsetWidth - 8)
  const maxTop = Math.max(8, stage.clientHeight - tooltip.offsetHeight - 8)
  tooltip.style.transform = 'translate(' + Math.max(8, Math.min(maxLeft, left + 14 > maxLeft ? left - tooltip.offsetWidth - 14 : left + 14)) +
    'px,' + Math.max(8, Math.min(maxTop, top + 14)) + 'px)'
}

export function clearGraphicsHover(svg: SVGSVGElement) {
  const interaction = chartInteractions.get(svg)
  if (!interaction || interaction.tooltip.hidden) return
  interaction.tooltip.hidden = true
  interaction.index = -1
  interaction.layer.replaceChildren()
}

export function moveGraphicsHover(svg: SVGSVGElement, event: PointerEvent) {
  const matrix = svg.getScreenCTM()
  if (!matrix) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  if (point.x < plot.left || point.x > plot.right || point.y < plot.top || point.y > plot.bottom) return clearGraphicsHover(svg)
  const interaction = chartInteraction(svg)
  if (interaction) inspectPoint(svg, nearest(interaction.samples, point.x, 'x'), event.clientX, event.clientY)
}

export function keyGraphicsHover(svg: SVGSVGElement, event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') return clearGraphicsHover(svg)
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const interaction = chartInteraction(svg)
  const matrix = svg.getScreenCTM()
  if (!interaction || !matrix) return
  event.preventDefault()
  const last = interaction.samples.length - 1
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? last :
    Math.max(0, Math.min(last, interaction.index + (event.key === 'ArrowLeft' ? -1 : 1)))
  const position = new DOMPoint(interaction.samples[index].x, plot.top).matrixTransform(matrix)
  inspectPoint(svg, index, position.x, position.y, true)
}
