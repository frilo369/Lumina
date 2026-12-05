import { guideMatches, guides, guidesForZone, type Guide } from './guide'
import { activeCampaign, preferredBaseline, readState, sessionPaceMetrics, type AppState } from './state'
import { icon, logo, eyebrow, action, amount, empty, e, safeItem, referenceAction } from './ui'
import { itemInspection, itemStatHighlights, overlayComparison } from './item-card'
import { catalogLine, marketMessage, quoteLine, snapshotTime } from './item-insight-lines'
import { isBaselineSlot, matchingBaselines, sameItemText, type BaselineSlot } from './gear'
import { comparisonProblem, isComparableGear, itemDifference, tradeCriteria, type Item } from './items'
import { isMapItem, summarizeMapRisks } from './map-risk'
import { checkUpgrade } from './upgrade'
import { isCategory, isStale, itemQuantity, priceCategory, priceLookup, type Category, type EconomySnapshot, type ItemInsight } from './intelligence'
import { ninjaReference, poe2dbItemReference, tradeSiteReference } from './references'
import { currencyGroups, currencyKey, currencySprite } from './currency-catalog'
import {
  convertBetweenCurrencies,
  evaluateBulkBag,
  formatTriRate,
  isTradeCurrency,
  lookupCurrencyValuation,
  marketSignal,
  priceHistoryChartSvg,
  priceHistoryRange,
  searchAllMarketItems,
  sparklineSvg,
  TRADE_CURRENCIES,
  type BulkBagItem,
  type MarketSearchResult,
  type MarketSignal,
  type PriceHistoryWindow,
  type TradeCurrency,
  type TriCurrencyValue,
} from './market-valuation'
import {
  extractTradeCandidates,
  type SmartStatFilter,
  type SmartTradeOptions,
  type StatRange,
  type TradeTolerance,
} from './trade-search'
import type { MarketHistory } from './market'

export type OverlayTab = 'item' | 'currency' | 'field' | 'build'
export type OverlayFieldFilter = 'all' | 'unclaimed' | 'bosses' | 'endgame'
export type OverlayBuildFilter = 'All' | 'Passive' | 'Gem' | 'Gear'
export type OverlayInsight = ItemInsight

export interface OverlayTradeTuneState {
  open: boolean
  options: SmartTradeOptions
}

export interface OverlayQuickBagState {
  open: boolean
  items: BulkBagItem[]
}

export interface OverlayMarketData {
  market: MarketHistory | null
  snapshots: EconomySnapshot[]
  league?: string
  loading?: boolean
}

export interface OverlayCurrencyState {
  query: string
  selected: string
  quantity: number
  defaultCurrency: TradeCurrency
  pinnedCurrencies?: string[]
  recentCurrencies?: string[]
  convertTo?: string
  convertFrom?: string
  bundle?: OverlayMarketData | null
  showExternal?: boolean
  chartWindow?: PriceHistoryWindow
  quickBag?: OverlayQuickBagState
  tradeTune?: OverlayTradeTuneState
  fieldFilter?: OverlayFieldFilter
  buildFilter?: OverlayBuildFilter
}

export const OVERLAY_POPULAR_DROPS = [
  'Divine Orb',
  'Exalted Orb',
  'Chaos Orb',
  'Orb of Annulment',
  'Fracturing Orb',
  'Mirror of Kalandra',
] as const

const CURRENCY_DESCRIPTIONS: Record<string, string> = {
  'divine orb': 'Randomises the values of the random modifiers on an item.',
  'exalted orb': 'Augments a Rare item with a new random modifier.',
  'chaos orb': 'Removes a random modifier and augments a Rare item with a new random modifier.',
  'orb of annulment': 'Removes a random modifier from a Magic or Rare item.',
  'fracturing orb': 'Locks one random modifier on a Rare item so it cannot be changed.',
  'mirror of kalandra': 'Creates a mirrored copy of a non-Unique, non-Corrupted item.',
  'vaal orb': 'Corrupts an item, modifying it unpredictably.',
  'orb of alchemy': 'Upgrades a Normal item to a Rare item with four random modifiers.',
  'regal orb': 'Upgrades a Magic item to a Rare item, adding one new random modifier.',
  'orb of chance': 'Unpredictably either upgrades a Normal item to Unique or destroys it.',
  'gemcutter\'s prism': 'Improves the quality of a skill gem.',
  'artificer\'s orb': 'Adds a socket to a martial weapon or armour item.',
}

const ORB_ACCENT: Record<string, string> = {
  'divine orb': 'orb-divine',
  'exalted orb': 'orb-exalted',
  'chaos orb': 'orb-chaos',
  'orb of annulment': 'orb-annul',
  'fracturing orb': 'orb-fracture',
  'mirror of kalandra': 'orb-mirror',
  'vaal orb': 'orb-vaal',
}

function orbBadge(name: string, large = false) {
  const cls = ORB_ACCENT[name.trim().toLowerCase()] ?? 'orb-generic'
  return '<span class="orb-emblem ' + cls + (large ? ' is-lg' : '') + '" aria-hidden="true">' + icon('coins', large ? 22 : 14) + '</span>'
}

const TRADE_META: Record<TradeCurrency, { label: string; unit: string; dot: string }> = {
  'Exalted Orb': { label: 'Exalted', unit: 'Ex', dot: 'dot-exalted' },
  'Chaos Orb': { label: 'Chaos', unit: 'Ch', dot: 'dot-chaos' },
  'Divine Orb': { label: 'Divine', unit: 'Div', dot: 'dot-divine' },
}

const STACK_PRESETS = [1, 5, 10, 20, 50, 100] as const

export const OVERLAY_QUICK_CATEGORIES = [
  ['Omen', 'Omens'],
  ['Essence', 'Essences'],
  ['Fragment', 'Fragments'],
  ['Soul Core', 'Soul Cores'],
  ['Rune', 'Runes'],
  ['Catalyst', 'Catalysts'],
] as const

export function overlayValueCopyText(
  name: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
): string | undefined {
  const target = name.trim()
  if (!target) return undefined
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const valuation = lookupCurrencyValuation(target, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  if (valuation.source === 'none') return undefined
  const ordered: TradeCurrency[] = [defaultCurrency, ...TRADE_CURRENCIES.filter(tc => tc !== defaultCurrency)]
  const parts = ordered
    .filter(tc => valuation.rates[tc] !== undefined)
    .map(tc => formatTriRate(valuation.rates[tc], qty) + ' ' + TRADE_META[tc].label)
  if (!parts.length) return undefined
  return (qty > 1 ? qty + ' × ' : '') + valuation.name + ' ≈ ' + parts.join(' · ') +
    (valuation.league ? ' (' + valuation.league + ')' : '')
}

const copyFeedbackTimers = new WeakMap<HTMLButtonElement, number>()

export function sanitizeOverlayQty(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(String(value ?? '').trim())
  if (!Number.isFinite(num) || num < 1) return 1
  return Math.min(99999, Math.floor(num))
}

function currencyBadge(name: string) {
  return '<span class="currency-label"><span class="currency-icon" aria-hidden="true">' + icon('coins', 15) + '</span><span>' + e(name) + '</span></span>'
}

function hasCachedMarket(bundle?: OverlayMarketData | null) {
  return Boolean(bundle && ((bundle.snapshots && bundle.snapshots.length > 0) || (bundle.market && bundle.market.markets.length > 0)))
}

function activeLeague(bundle?: OverlayMarketData | null, fallback = '') {
  if (bundle?.league?.trim()) return bundle.league.trim()
  const snapLeague = bundle?.snapshots.find(row => row.league.trim())?.league
  if (snapLeague) return snapLeague
  const marketLeague = bundle?.market?.markets.find(row => row.league.trim())?.league
  return marketLeague ?? fallback
}

function formatChangePill(changePct: number | undefined, compact = false) {
  if (changePct === undefined || !Number.isFinite(changePct)) return ''
  const rounded = Number(changePct.toFixed(1))
  const sign = rounded > 0 ? '+' : ''
  const tone = rounded > 0.05 ? 'is-good' : rounded < -0.05 ? 'is-danger' : 'is-muted'
  const text = sign + (Object.is(rounded, -0) ? 0 : rounded) + '%'
  return '<span class="pill ' + tone + (compact ? ' is-compact' : '') + '">' + e(text) + '</span>'
}

function headlineRate(valuation: TriCurrencyValue, defaultCurrency: TradeCurrency): string {
  if (valuation.source === 'none') return '—'
  const selfKey = currencyKey(valuation.name)
  const order: TradeCurrency[] = [
    defaultCurrency,
    ...TRADE_CURRENCIES.filter(tc => tc !== defaultCurrency),
  ]
  const preferred = order.find(tc => currencyKey(tc) !== selfKey && valuation.rates[tc] !== undefined)
    ?? order.find(tc => valuation.rates[tc] !== undefined)
  if (!preferred) return '—'
  const rate = valuation.rates[preferred]
  if (rate === undefined) return '—'
  return formatTriRate(rate, 1) + ' ' + TRADE_META[preferred].unit
}

function formatTrendText(changePct: number | undefined): string {
  if (changePct === undefined || !Number.isFinite(changePct)) return ''
  const rounded = Number(changePct.toFixed(1))
  const val = Object.is(rounded, -0) ? 0 : rounded
  const arrow = val > 0.05 ? '▲ +' : val < -0.05 ? '▼ ' : ''
  const cls = val > 0.05 ? 'is-up' : val < -0.05 ? 'is-down' : 'is-flat'
  return '<span class="trend-delta ' + cls + '">' + e(arrow + val + '%') + '</span>'
}

function triRateCells(valuation: TriCurrencyValue, quantity: number, defaultCurrency: TradeCurrency, compact = false) {
  const qty = sanitizeOverlayQty(quantity)
  const miniSpark = compact ? '' : sparklineSvg(valuation.trend, 56, 16)
  const changeBadge = compact ? '' : formatTrendText(valuation.changePct)
  return TRADE_CURRENCIES.map(tc => {
    const meta = TRADE_META[tc]
    const rate = valuation.rates[tc]
    const isDef = tc === defaultCurrency
    const isSelf = currencyKey(valuation.name) === currencyKey(tc)
    const formatted = formatTriRate(rate, qty)
    const available = formatted !== '—'
    const unitLine = qty > 1 && available
      ? '<small class="tri-unit">1× ' + e(formatTriRate(rate, 1)) + '</small>'
      : ''
    const footSpark = !compact && available && !isSelf && (miniSpark || changeBadge)
      ? '<div class="tri-cell-trend">' + changeBadge + miniSpark + '</div>'
      : ''
    return '<div class="tri-cell' + (isDef ? ' is-default' : '') + (compact ? ' is-compact' : '') + '">' +
      '<div class="tri-cell-top"><span class="tri-cell-head"><i aria-hidden="true" class="tri-dot ' + meta.dot + '"></i>' + e(meta.label) + '</span></div>' +
      '<div class="tri-cell-body"><strong class="tri-val' + (available ? '' : ' is-unavailable') + '">' + e(formatted) + '</strong>' + footSpark + '</div>' +
      unitLine + '</div>'
  }).join('')
}

function sourceLabel(source: TriCurrencyValue['source']) {
  return source === 'exchange' ? 'GGG Exchange' : source === 'poe.ninja' ? 'poe.ninja' : ''
}

function itemValuationLookupName(item: Item, insight?: OverlayInsight): string | undefined {
  if (item.flags.includes('Unidentified')) return undefined
  if (insight?.market?.estimate?.quote.name) return insight.market.estimate.quote.name
  if (insight?.market?.status === 'no-match' || insight?.market?.status === 'missing-level') return undefined
  if (item.rarity === 'Unique' && item.flags.includes('Corrupted')) return undefined
  const looked = priceLookup(item)
  if (looked.name) return looked.name
  if (looked.category === 'UncutGems') return undefined
  if (item.rarity === 'Currency' || currencySprite(item.name) !== undefined) return item.name
  return undefined
}

function mergedSnapshots(bundle?: OverlayMarketData | null, insight?: OverlayInsight): EconomySnapshot[] {
  const base = bundle?.snapshots ? [...bundle.snapshots] : []
  const estimate = insight?.market?.estimate
  if (!estimate) return base
  const { quote, snapshot } = estimate
  const targetKey = currencyKey(quote.name)
  const scopedQuotes = snapshot.category === 'Currency'
    ? [quote, ...snapshot.quotes.filter(q => currencyKey(q.name) !== targetKey)]
    : [quote]
  const scopedSnapshot: EconomySnapshot = { ...snapshot, quotes: scopedQuotes }
  const others = snapshot.category === 'Currency'
    ? base
    : base.filter(row => !(row.league === snapshot.league && row.category === snapshot.category))
  return [scopedSnapshot, ...others]
}

export function overlayItemTriStrip(
  item: Item | undefined,
  insight?: OverlayInsight,
  bundle?: OverlayMarketData | null,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
  hasActiveSession = false,
): string {
  if (!item || item.flags.includes('Unidentified')) return ''
  const isPriceable = priceCategory(item) !== undefined || item.rarity === 'Currency' || currencySprite(item.name) !== undefined
  if (!isPriceable) return ''
  const name = itemValuationLookupName(item, insight)
  if (!name) return ''
  const snapshots = mergedSnapshots(bundle, insight)
  const market = bundle?.market ?? null
  if (!snapshots.length && !market?.markets.length) return ''
  const league = insight?.market?.league || activeLeague(bundle)
  const valuation = lookupCurrencyValuation(name, market, snapshots, league)
  const hasAnyRate = TRADE_CURRENCIES.some(tc => valuation.rates[tc] !== undefined)
  if (valuation.source === 'none' || !hasAnyRate) return ''

  const qty = insight?.market?.estimate?.quantity ?? itemQuantity(item)
  const spark = sparklineSvg(valuation.trend, 68, 18)
  const change = formatChangePill(valuation.changePct, true)
  const metaParts = [
    sourceLabel(valuation.source),
    valuation.league,
    valuation.observedAt ? snapshotTime(valuation.observedAt) : '',
  ].filter(Boolean)

  return '<div class="overlay-comparison tri-strip">' +
    '<div class="tri-strip-head">' +
    '<div class="tri-strip-title">' + icon('coins', 14) +
    '<strong>Tri-Currency Worth</strong>' +
    (qty > 1 ? '<span class="pill is-accent is-compact">' + e(qty) + '× stack</span>' : '') +
    '</div>' +
    (spark || change ? '<div class="tri-strip-trend">' + spark + change + '</div>' : '') +
    '</div>' +
    '<div class="tri-grid">' +
    triRateCells(valuation, qty, defaultCurrency, true) + '</div>' +
    '<div class="tri-strip-foot"><span>' + e(metaParts.join(' · ')) +
    (valuation.stale ? ' <span class="pill is-warn is-compact">Stale</span>' : '') + '</span>' +
    '<div class="tri-strip-actions">' +
    '<button type="button" class="button" data-action="overlay-copy-item-value" title="Copy value">' + icon('copy', 11) + 'Copy</button>' +
    (hasActiveSession ? '<button type="button" class="button primary" data-action="overlay-log-item-drop" title="Log drop to active session">' + icon('plus', 11) + 'Log</button>' : '') +
    '</div></div></div>'
}

export function overlayPrice(
  insight?: OverlayInsight,
  item?: Item,
  bundle?: OverlayMarketData | null,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
  hasActiveSession = false,
) {
  const tri = overlayItemTriStrip(item, insight, bundle, defaultCurrency, hasActiveSession)
  if (tri) return tri
  const market = insight?.market
  if (market?.estimate) return '<div class="overlay-comparison">' + quoteLine(market.estimate) + '</div>'
  return market?.category && ['uncached', 'no-match', 'missing-level', 'unavailable'].includes(market.status)
    ? '<p class="fine overlay-price-note">' + e(marketMessage(market)) + '</p>' : ''
}

export function overlayItemLogPayload(
  item: Item | undefined,
  insight?: OverlayInsight,
  bundle?: OverlayMarketData | null,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
) {
  if (!item || item.flags.includes('Unidentified')) return undefined
  const name = itemValuationLookupName(item, insight)
  if (!name) return undefined
  const snapshots = mergedSnapshots(bundle, insight)
  const mergedBundle: OverlayMarketData = {
    market: bundle?.market ?? null,
    snapshots,
    league: insight?.market?.league || activeLeague(bundle),
  }
  const qty = insight?.market?.estimate?.quantity ?? itemQuantity(item)
  return overlayValuationForLog(name, qty, mergedBundle, defaultCurrency)
}

export function overlayItemCopyText(
  item: Item | undefined,
  insight?: OverlayInsight,
  bundle?: OverlayMarketData | null,
  defaultCurrency: TradeCurrency = 'Exalted Orb',
) {
  if (!item || item.flags.includes('Unidentified')) return undefined
  const name = itemValuationLookupName(item, insight)
  if (!name) return undefined
  const snapshots = mergedSnapshots(bundle, insight)
  const mergedBundle: OverlayMarketData = {
    market: bundle?.market ?? null,
    snapshots,
    league: insight?.market?.league || activeLeague(bundle),
  }
  const qty = insight?.market?.estimate?.quantity ?? itemQuantity(item)
  return overlayValueCopyText(name, qty, mergedBundle, defaultCurrency)
}

export function overlayCatalog(insight?: OverlayInsight) {
  const market = insight?.market
  const link = market?.category ? ninjaReference(market.league, market.category, market.estimate?.quote) : undefined
  const base = insight?.catalog?.base
  if (base) {
    return '<section class="overlay-card overlay-info-card"><div class="overlay-card-label"><strong>' + icon('journal', 14) + 'Item Info</strong>' +
      (link ? '<button type="button" class="icon-button overlay-tiny-link" data-action="reference:' + e(encodeURIComponent(link.url)) + '" title="' + e(link.label) + '">' + icon('external', 13) + '</button>' : '') +
      '</div><div class="overlay-info-name">' + e(base.name) + '</div>' +
      '<p class="fine">Local catalog · PoE2 ' + e(insight?.catalog?.patch ?? '') + '</p></section>'
  }
  const line = catalogLine(insight?.catalog)
  return line + (link ? '<div class="actions overlay-links">' + referenceAction(link.label, link.url) + '</div>' : '')
}

export function overlayCurrencyCopy(text: string | null, insight?: OverlayInsight) {
  const item = text ? safeItem(text) : undefined
  if (!item || (item.rarity !== 'Currency' && currencySprite(item.name) === undefined)) return ''
  return '<section class="panel peek"><h2>' + currencyBadge(item.name) + '</h2>' + overlayPrice(insight, item) + '</section>'
}

export function overlayCurrencyPrices(snapshot?: EconomySnapshot | null) {
  if (snapshot === undefined) return '<p class="fine" role="status">Checking saved prices…</p>'
  if (!snapshot?.quotes.length) return '<p class="fine">Load market estimates in Exchange to see saved prices here.</p>'
  return '<details class="currency-group"><summary>Saved prices · ' + e(snapshot.league) + '</summary><p class="fine">poe.ninja · ' +
    e(snapshotTime(snapshot.observed_at)) + (isStale(snapshot) ? ' · Stale' : '') + ' · In ' + e(snapshot.primary_name) +
    '</p><ul class="currency-rows">' + snapshot.quotes.map(quote =>
      '<li>' + currencyBadge(quote.name) + '<span>≈ ' + e(amount(quote.price)) + '</span></li>').join('') + '</ul></details>'
}

export function overlayCurrencyDefaultPills(defaultCurrency: TradeCurrency, league = '', loading = false) {
  return '<div class="overlay-defaults-bar">' +
    '<div class="quick-chips" role="group" aria-label="Default currency">' +
    '<span>Default</span>' +
    TRADE_CURRENCIES.map(tc => {
      const active = tc === defaultCurrency
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-default-currency:' + e(tc) +
        '" aria-pressed="' + active + '">' + e(TRADE_META[tc].label) + '</button>'
    }).join('') +
    '</div>' +
    '<div class="overlay-source-tools">' +
    (league ? '<span class="pill is-muted is-compact" title="Economy league for cached GGG Exchange and poe.ninja rates">' + e(league) + '</span>' : '') +
    '<button type="button" class="button overlay-refresh-btn" data-action="overlay-refresh-economy" title="Refresh live poe.ninja prices"' +
    (loading ? ' aria-disabled="true"' : '') + '>' + icon('refresh', 12) + (loading ? 'Loading…' : 'Refresh') + '</button>' +
    '</div></div>'
}

export function overlayCurrencyPopular(
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  selected: string,
  pinnedCurrencies: string[] = [],
) {
  const selectedKey = currencyKey(selected)
  const league = activeLeague(bundle)
  const market = bundle?.market ?? null
  const snapshots = bundle?.snapshots ?? []
  const pinnedKeys = new Set(pinnedCurrencies.map(currencyKey))
  // Pins come first and are never cut off; popular drops fill the remaining rows up to six.
  const ordered = [
    ...pinnedCurrencies,
    ...OVERLAY_POPULAR_DROPS.filter(name => !pinnedKeys.has(currencyKey(name))),
  ].slice(0, Math.max(6, pinnedCurrencies.length))
  const rows = ordered.map(name => {
    const valuation = lookupCurrencyValuation(name, market, snapshots, league)
    const active = currencyKey(name) === selectedKey
    const isPinned = pinnedKeys.has(currencyKey(name))
    const spark = sparklineSvg(valuation.trend, 46, 15)
    const trend = formatTrendText(valuation.changePct)
    const rate = headlineRate(valuation, defaultCurrency)
    return '<div class="overlay-pop-row' + (active ? ' active' : '') + '">' +
      '<button type="button" class="overlay-pop-pick" data-action="overlay-pick:' + e(encodeURIComponent(name)) + '" aria-pressed="' + active + '">' +
      orbBadge(name) +
      '<span class="overlay-pop-name">' + e(name) + '</span>' +
      '<span class="overlay-pop-metrics">' + (spark || '') + (trend || '<small class="overlay-pop-rate">' + e(rate) + '</small>') + '</span>' +
      '</button>' +
      '<button type="button" class="overlay-star-btn' + (isPinned ? ' is-pinned' : '') + '" data-action="overlay-pin-currency:' + e(encodeURIComponent(name)) +
      '" aria-label="' + (isPinned ? 'Unpin ' : 'Pin ') + e(name) + '" title="' + (isPinned ? 'Unpin' : 'Pin') + '">' + (isPinned ? '★' : '☆') + '</button></div>'
  }).join('')
  return '<div class="overlay-popular-wrap"><div class="overlay-sec-head">' + icon('bolt', 12) + '<span>Popular Currencies</span></div>' +
    '<div class="overlay-popular-list">' + rows + '</div></div>'
}

export function overlayRecentCurrencies(recent: string[], selected: string) {
  const items = recent.filter(Boolean).slice(0, 6)
  if (!items.length) return ''
  const selectedKey = currencyKey(selected)
  return '<div class="overlay-recent-wrap"><div class="overlay-sec-head">' + icon('clock', 12) + '<span>Recently Viewed</span></div>' +
    '<div class="overlay-recent-strip">' + items.map(name => {
      const active = currencyKey(name) === selectedKey
      return '<button type="button" class="overlay-recent-chip' + (active ? ' active' : '') + '" data-action="overlay-pick:' + e(encodeURIComponent(name)) +
        '" title="' + e(name) + '">' + orbBadge(name) + '<span>' + e(name.replace(/^Orb of /, '').replace(/ Orb$/, '')) + '</span></button>'
    }).join('') + '</div></div>'
}

export function overlayCurrencyResults(
  query: string,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  selected: string,
  precomputed?: MarketSearchResult[],
) {
  if (!query.trim()) return ''
  const league = activeLeague(bundle)
  const results = precomputed ?? searchAllMarketItems(query, bundle?.market ?? null, bundle?.snapshots ?? [], league, 6)
  if (!results.length) return '<p class="fine mt">No matching currency, fragment, omen, essence, or unique.</p>'
  const selectedKey = currencyKey(selected)
  return '<div class="overlay-popular-wrap"><div class="overlay-sec-head">' + icon('search', 12) + '<span>Matches</span></div>' +
    '<div class="overlay-results" role="listbox" aria-label="Market search results">' +
    results.map(row => {
      const active = currencyKey(row.name) === selectedKey
      const rate = headlineRate(row.valuation, defaultCurrency)
      const spark = sparklineSvg(row.valuation.trend, 42, 14)
      const trend = formatTrendText(row.valuation.changePct)
      return '<button type="button" role="option" aria-selected="' + active + '" class="' + (active ? 'active' : '') +
        '" data-action="overlay-pick:' + e(encodeURIComponent(row.name)) + '">' +
        orbBadge(row.name) +
        '<span class="overlay-result-info"><strong>' + e(row.name) + '</strong><small>' + e(row.category) + '</small></span>' +
        '<span class="overlay-result-rate">' + spark + trend + '<span class="overlay-res-val">' + e(rate) + '</span></span></button>'
    }).join('') + '</div></div>'
}

export function overlayValuationForLog(
  name: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
) {
  const target = name.trim()
  if (!target) return undefined
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const valuation = lookupCurrencyValuation(target, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  if (valuation.source === 'none') return undefined
  const order: TradeCurrency[] = [defaultCurrency, ...TRADE_CURRENCIES.filter(tc => tc !== defaultCurrency)]
  const currency = order.find(tc => {
    const r = valuation.rates[tc]
    return typeof r === 'number' && Number.isFinite(r) && r > 0
  })
  if (!currency) return undefined
  const unit = valuation.rates[currency]!
  const total = unit * qty
  if (!Number.isFinite(total) || total <= 0 || total > 1e15) return undefined
  return {
    league: valuation.league || league || 'Standard',
    currency,
    amount: total,
    observedAt: valuation.observedAt ?? Date.now(),
    text: 'Market estimate · ' + qty + ' × ' + valuation.name,
  }
}

export function overlayCurrencyRatesHtml(
  name: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
) {
  const league = activeLeague(bundle)
  const valuation = lookupCurrencyValuation(name, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  return triRateCells(valuation, quantity, defaultCurrency, false)
}

function shortCurrencyName(name: string) {
  return name.replace(/^Orb of /i, '').replace(/ Orb$/i, '')
}

export function overlayConversionCopyText(
  fromName: string,
  toName: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
): string | undefined {
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const conv = convertBetweenCurrencies(fromName, toName, qty, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  if (!conv) return undefined
  const main = conv.quantity + ' ' + conv.fromName + ' ≈ ' + formatTriRate(conv.total, 1) + ' ' + conv.toName
  if (currencyKey(conv.fromName) === currencyKey(conv.toName)) return main
  return main + ' (1 ' + shortCurrencyName(conv.toName) + ' ≈ ' + formatTriRate(conv.inverseRate, 1) + ' ' + shortCurrencyName(conv.fromName) + ')'
}

export function overlayConversionReadout(
  fromName: string,
  toName: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
) {
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const conv = convertBetweenCurrencies(fromName, toName, qty, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  if (!conv) {
    return '<span class="conv-muted">No cached pair rate for ' + e(fromName) + ' → ' + e(toName) + '</span>'
  }
  const same = currencyKey(conv.fromName) === currencyKey(conv.toName)
  const result = formatTriRate(conv.total, 1)
  const inverse = same
    ? ''
    : '<small class="conv-inverse">1 ' + e(shortCurrencyName(conv.toName)) + ' ≈ ' +
      e(formatTriRate(conv.inverseRate, 1)) + ' ' + e(shortCurrencyName(conv.fromName)) + '</small>'
  return '<div class="conv-main"><span><b>' + e(qty) + '</b> ' + e(conv.fromName) +
    '</span><span class="conv-approx">≈</span><strong class="conv-total">' +
    e(result) + ' ' + e(conv.toName) + '</strong>' +
    '<button type="button" class="icon-button overlay-copy-conv-btn" data-action="overlay-copy-conv" title="Copy conversion" aria-label="Copy conversion">' +
    icon('copy', 12) + '</button></div>' + inverse
}

export function overlayQuickBagLogPayload(
  items: readonly BulkBagItem[],
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
) {
  if (!items.length) return undefined
  const league = activeLeague(bundle)
  const summary = evaluateBulkBag(items, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  const order: TradeCurrency[] = [defaultCurrency, ...TRADE_CURRENCIES.filter(tc => tc !== defaultCurrency)]
  const usable = (tc: TradeCurrency) => {
    const val = summary.totals[tc]
    return typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 1e15
  }
  // Prefer a denomination that prices every bag row so the logged value is never a silent partial sum.
  const currency = order.find(tc => usable(tc) && summary.missingByCurrency[tc] === 0) ?? order.find(usable)
  if (!currency) return undefined
  const total = summary.totals[currency]!
  const priced = summary.rows.filter(row => row.valuation.rates[currency] !== undefined)
  const excluded = summary.rows.length - priced.length
  // Journal values carry the oldest observation they depend on, not the moment the player clicked.
  const observed = priced.map(row => row.valuation.observedAt).filter((at): at is number => typeof at === 'number' && at > 0)
  return {
    league: summary.league || league || 'Standard',
    currency,
    amount: total,
    observedAt: observed.length ? Math.min(...observed) : Date.now(),
    text: 'Quick bag · ' + summary.rows.length + (summary.rows.length === 1 ? ' item' : ' items') +
      (excluded ? ' (' + excluded + ' unpriced excluded)' : ''),
  }
}

export function overlayQuickBagInner(
  selectedName: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  hasActiveSession: boolean,
  items: readonly BulkBagItem[],
) {
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const summary = evaluateBulkBag(items, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  const logPayload = hasActiveSession ? overlayQuickBagLogPayload(items, bundle, defaultCurrency) : undefined
  const chips = items.length
    ? items.map((entry, idx) =>
        '<span class="overlay-bag-chip"><b>' + e(entry.quantity) + '×</b> ' + e(shortCurrencyName(entry.name)) +
        '<button type="button" data-action="overlay-bag-remove:' + idx + '" aria-label="Remove ' + e(entry.name) + '" title="Remove">×</button></span>').join('')
    : '<span class="conv-muted">Click + Add to tally ' + e(qty) + '× ' + e(shortCurrencyName(selectedName)) + ' and other drops.</span>'
  const totalParts = TRADE_CURRENCIES.map(tc => {
    const meta = TRADE_META[tc]
    const total = summary.totals[tc]
    const missing = summary.missingByCurrency[tc]
    const formatted = items.length && total !== undefined ? formatTriRate(total, 1) : '—'
    // A total that leaves rows out is a lower bound, never the bag's full value.
    const partial = Boolean(items.length) && total !== undefined && missing > 0
    const title = partial ? missing + (missing === 1 ? ' item has' : ' items have') + ' no observed ' + meta.label + ' rate' : ''
    return '<span class="overlay-bag-total' + (tc === defaultCurrency ? ' is-default' : '') + (partial ? ' is-partial' : '') + '"' +
      (title ? ' title="' + e(title) + '"' : '') + '>' +
      '<i aria-hidden="true" class="tri-dot ' + meta.dot + '"></i><b>' + (partial ? '≥ ' : '') + e(formatted) + '</b> ' + e(meta.unit) + '</span>'
  }).join('')
  const unpriced = summary.rows.filter(row => TRADE_CURRENCIES.every(tc => row.valuation.rates[tc] === undefined)).length
  const unpricedNote = unpriced
    ? '<small class="overlay-bag-note">' + unpriced + (unpriced === 1 ? ' item has' : ' items have') + ' no cached rate and ' + (unpriced === 1 ? 'is' : 'are') + ' left out of the totals.</small>'
    : ''
  return '<div class="overlay-bag-head">' +
    '<span class="overlay-bag-title">' + icon('coins', 12) + 'Quick Bag' + (items.length ? ' (' + items.length + ')' : '') + '</span>' +
    '<div class="overlay-bag-actions">' +
    '<button type="button" class="button overlay-mini-btn" data-action="overlay-bag-add" title="Add ' + e(qty) + '× ' + e(selectedName) + '">' + icon('plus', 11) + 'Add</button>' +
    (logPayload ? '<button type="button" class="button primary overlay-mini-btn" data-action="overlay-bag-log">Log haul</button>' : '') +
    (items.length ? '<button type="button" class="button overlay-mini-btn" data-action="overlay-bag-clear">Clear</button>' : '') +
    '</div></div>' +
    '<div class="overlay-bag-items">' + chips + '</div>' +
    '<div class="overlay-conv-readout is-bag">' + totalParts + '</div>' + unpricedNote
}

function overlayQuickBagBox(
  selectedName: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  hasActiveSession: boolean,
  items: readonly BulkBagItem[],
) {
  return '<div id="overlay-quick-bag" class="overlay-conv-box overlay-bag-box">' +
    overlayQuickBagInner(selectedName, quantity, bundle, defaultCurrency, hasActiveSession, items) +
    '</div>'
}

function liquidityTone(liquidity: MarketSignal['liquidity']) {
  return liquidity === 'high' ? 'is-good' : liquidity === 'active' ? 'is-accent' : liquidity === 'thin' ? 'is-warn' : 'is-muted'
}

function liquidityShortLabel(liquidity: MarketSignal['liquidity']) {
  return liquidity === 'high' ? 'High liq' : liquidity === 'active' ? 'Active' : liquidity === 'thin' ? 'Thin' : ''
}

function formatHistoryBound(value: number, isValue: boolean) {
  if (isValue) return formatTriRate(value, 1)
  const rounded = Number(value.toFixed(1))
  const clean = Object.is(rounded, -0) ? 0 : rounded
  return (clean > 0 ? '+' : '') + clean + '%'
}

export function overlayCurrencyCard(
  name: string,
  quantity: number,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  showExternal = true,
  hasActiveSession = false,
  pinnedCurrencies: string[] = [],
  convertTo = '',
  chartWindow: PriceHistoryWindow = 7,
  quickBag?: OverlayQuickBagState,
  convertFrom = '',
) {
  const target = name.trim()
  if (!target) return ''
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const valuation = lookupCurrencyValuation(target, bundle?.market ?? null, bundle?.snapshots ?? [], league)
  const cached = hasCachedMarket(bundle)
  const canLogDrop = hasActiveSession && Boolean(overlayValuationForLog(target, qty, bundle, defaultCurrency))
  const isPinned = pinnedCurrencies.some(entry => currencyKey(entry) === currencyKey(valuation.name))
  // A swapped converter keeps its direction across re-renders until the player picks another item.
  const resolvedFrom = convertFrom.trim() || valuation.name
  const resolvedTo = convertTo.trim() || (currencyKey(resolvedFrom) === currencyKey(defaultCurrency)
    ? (defaultCurrency === 'Exalted Orb' ? 'Divine Orb' : 'Exalted Orb')
    : defaultCurrency)
  const bagOpen = Boolean(quickBag?.open)
  const bagItems = quickBag?.items ?? []

  const ninjaCat: Category = valuation.ninjaCategory && isCategory(valuation.ninjaCategory) ? valuation.ninjaCategory : 'Currency'
  const ninjaLink = ninjaReference(valuation.league || league, ninjaCat, valuation.detailsId ? { details_id: valuation.detailsId } : undefined)
  const dbUrl = poe2dbItemReference({ rarity: 'Currency', name: valuation.name, base: valuation.name, itemClass: valuation.category, flags: [] })
  const tradeUrl = tradeSiteReference(valuation.league || league)
  const desc = CURRENCY_DESCRIPTIONS[valuation.name.toLowerCase()] ?? (valuation.category + (valuation.league ? ' · ' + valuation.league + ' economy' : ''))

  const stackChips = STACK_PRESETS.map(preset => {
    const active = qty === preset
    return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-stack:' + preset +
      '" aria-pressed="' + active + '">' + preset + '×</button>'
  }).join('')

  const convChoices = [...new Map([valuation.name, resolvedFrom, resolvedTo, ...TRADE_CURRENCIES, ...OVERLAY_POPULAR_DROPS]
    .map(choice => [currencyKey(choice), choice] as const)).values()]
  const selectOptions = (current: string) => convChoices.map(choice =>
    '<option value="' + e(choice) + '"' + (currencyKey(choice) === currencyKey(current) ? ' selected' : '') + '>' + e(choice) + '</option>').join('')

  const chartCurrency: TradeCurrency = currencyKey(valuation.name) === currencyKey(defaultCurrency)
    ? (defaultCurrency === 'Exalted Orb' ? 'Divine Orb' : 'Exalted Orb')
    : defaultCurrency
  const chartRate = valuation.rates[chartCurrency]
  const chartSvg = priceHistoryChartSvg(valuation.trend, chartRate, 430, 76, chartWindow)
  const histRange = priceHistoryRange(valuation.trend, chartRate, chartWindow)
  const signal = marketSignal(valuation)
  const rangeBadge = histRange
    ? '<span class="history-range-stat">Low ' + e(formatHistoryBound(histRange.low, histRange.isValue)) +
      ' · High ' + e(formatHistoryBound(histRange.high, histRange.isValue)) + '</span>'
    : ''
  const liqBadge = signal.liquidity !== 'unknown'
    ? '<span class="pill is-compact ' + liquidityTone(signal.liquidity) + '" title="' + e(signal.liquidityLabel) + '">' +
      e(liquidityShortLabel(signal.liquidity)) + '</span>'
    : ''
  const winPills = '<div class="history-win-group" role="group" aria-label="Price history window">' +
    ([7, 3, 1] as const).map(days => {
      const active = chartWindow === days
      return '<button type="button" class="history-win-btn' + (active ? ' active' : '') +
        '" data-action="overlay-chart-window:' + days + '" aria-pressed="' + active + '">' + days + 'D</button>'
    }).join('') + '</div>'
  const chartCallout = chartRate !== undefined
    ? '<div class="history-callout"><strong>' + e(formatTriRate(chartRate, 1)) + '</strong>' +
      formatTrendText(valuation.changePct) +
      (valuation.observedAt ? '<small class="history-time">' + e(snapshotTime(valuation.observedAt)) + '</small>' : '') + '</div>'
    : ''

  let statusNote = ''
  if (bundle?.loading) {
    statusNote = '<p class="fine" role="status">Fetching live poe.ninja rates…</p>'
  } else if (valuation.source === 'none' && !cached) {
    statusNote = '<p class="fine">Click Refresh above to load live poe.ninja prices for Path of Exile 2.</p>'
  } else if (valuation.source === 'none') {
    statusNote = '<p class="fine">No cached observation for ' + e(valuation.name) + (valuation.league ? ' in ' + e(valuation.league) : '') + '.</p>'
  }

  const exchangeOrBagSlot = bagOpen
    ? overlayQuickBagBox(valuation.name, qty, bundle, defaultCurrency, hasActiveSession, bagItems)
    : '<div class="overlay-conv-box">' +
      '<div class="overlay-conv-controls">' +
      '<select id="overlay-conv-from" aria-label="Convert from">' + selectOptions(resolvedFrom) + '</select>' +
      '<button type="button" class="icon-button overlay-swap-btn" data-action="overlay-conv-swap" title="Swap currencies">' + icon('market', 14) + '</button>' +
      '<select id="overlay-conv-to" aria-label="Convert to">' + selectOptions(resolvedTo) + '</select>' +
      '</div>' +
      '<div id="overlay-conv-readout" class="overlay-conv-readout">' + overlayConversionReadout(resolvedFrom, resolvedTo, qty, bundle) + '</div>' +
      '</div>'

  return '<section class="tri-card">' +
    '<div class="overlay-hero-currency">' +
    orbBadge(valuation.name, true) +
    '<div class="overlay-hero-meta">' +
    '<div class="overlay-hero-title"><h2>' + e(valuation.name.toUpperCase()) + '</h2>' +
    '<span class="pill is-muted is-compact">' + e(valuation.category) + '</span>' +
    (valuation.stale ? '<span class="pill is-warn is-compact">Stale</span>' : '') + '</div>' +
    '<p class="overlay-hero-desc">' + e(desc) + '</p>' +
    '</div></div>' +
    '<div id="overlay-currency-rates" class="tri-grid">' +
    triRateCells(valuation, qty, defaultCurrency, false) + '</div>' +
    '<div id="overlay-currency-stack" class="overlay-stack-bar">' +
    '<div class="quick-chips" role="group" aria-label="Stack multiplier">' + stackChips + '</div>' +
    '<label class="overlay-qty-label"><span>Qty</span>' +
    '<input id="overlay-stack-qty" type="number" min="1" max="99999" step="1" value="' + qty + '" aria-label="Stack quantity"></label>' +
    '</div>' +
    exchangeOrBagSlot +
    '<div class="overlay-quick-actions">' +
    (canLogDrop ? '<button type="button" class="button primary" data-action="overlay-log-drop">' + icon('plus', 12) + 'Log drop</button>' : '') +
    '<button type="button" class="button' + (bagOpen ? ' active' : '') + '" data-action="overlay-bag-toggle" aria-pressed="' + bagOpen + '">' +
    icon('coins', 12) + (bagItems.length ? 'Bag (' + bagItems.length + ')' : 'Quick Bag') + '</button>' +
    '<button type="button" class="button" data-action="overlay-pin-currency:' + e(encodeURIComponent(valuation.name)) + '" aria-pressed="' + isPinned + '">' +
    icon('pin', 12) + (isPinned ? 'Pinned' : 'Pin') + '</button>' +
    (valuation.source !== 'none' ? '<button type="button" class="button" data-action="overlay-copy-value">' + icon('copy', 12) + 'Copy</button>' : '') +
    (showExternal
      ? '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(tradeUrl)) + '">' + icon('external', 12) + 'Trade</button>' +
        '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(ninjaLink.url)) + '">' + icon('external', 12) + 'poe.ninja</button>' +
        '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(dbUrl)) + '">' + icon('external', 12) + 'PoE2DB</button>'
      : '') +
    '</div>' +
    (chartSvg
      ? '<div class="overlay-history-box"><div class="overlay-history-head">' +
        '<div class="overlay-history-meta"><span>' + icon('pulse', 13) + e(TRADE_META[chartCurrency].label) + '</span>' + rangeBadge + liqBadge + '</div>' +
        '<div class="overlay-history-tools">' + winPills + '</div></div>' +
        '<div class="overlay-history-body">' + chartSvg + chartCallout + '</div></div>'
      : statusNote) +
    '</section>'
}

export function resolveOverlaySelection(
  query: string,
  selected: string,
  text: string | null,
  bundle: OverlayMarketData | null | undefined,
): { selected: string; results: MarketSearchResult[] } {
  const trimmed = query.trim()
  const league = activeLeague(bundle)
  if (trimmed) {
    const results = searchAllMarketItems(trimmed, bundle?.market ?? null, bundle?.snapshots ?? [], league, 6)
    const selectedKey = currencyKey(selected)
    const kept = selectedKey ? results.find(row => currencyKey(row.name) === selectedKey)?.name : undefined
    return { selected: kept ?? results[0]?.name ?? '', results }
  }
  if (selected.trim()) return { selected: selected.trim(), results: [] }
  const parsed = text ? safeItem(text) : undefined
  if (parsed) {
    const copied = itemValuationLookupName(parsed)
    if (copied) return { selected: copied, results: [] }
  }
  return { selected: 'Divine Orb', results: [] }
}

// is-info is for observed facts with no judgement attached, so plain items never read as upgrades.
function verdictBanner(tone: 'is-good' | 'is-warn' | 'is-danger' | 'is-info', title: string, detail: string,
  glyph = tone === 'is-good' ? 'shield' : tone === 'is-info' ? 'crosshair' : 'bolt') {
  return '<div class="verdict-banner ' + tone + '" role="status">' + icon(glyph, 16) +
    '<div><strong>' + e(title) + '</strong><p>' + e(detail) + '</p></div></div>'
}

export function overlayVerdict(item: Item, saved: AppState, slot?: BaselineSlot): string {
  if (item.flags.includes('Unidentified')) {
    return verdictBanner('is-warn', 'Unidentified ' + item.rarity.toLowerCase() + ' ' + item.itemClass,
      'Identify in-game before comparing modifiers or checking map risks.')
  }

  if (isMapItem(item)) {
    const summary = summarizeMapRisks(item.modifiers, saved.ignoredMapRisks)
    const tier = item.properties['Waystone Tier'] ?? item.properties['Map Tier']
    const tierSuffix = tier ? ' · Tier ' + tier : ''
    const tone = summary.level === 'high' ? 'is-danger' : summary.level === 'caution' ? 'is-warn' : 'is-good'
    const countSuffix = summary.risks.length ? ' · ' + summary.risks.length + (summary.risks.length === 1 ? ' risk' : ' risks') : ''
    return verdictBanner(tone, summary.verdict + countSuffix + tierSuffix, summary.detail)
  }

  if (isComparableGear(item)) {
    const choices = matchingBaselines(saved.gear, item)
    const match = choices.find(entry => entry.slot === slot) ?? preferredBaseline(saved, item)
    const baseline = match && safeItem(match.text)
    if (match && baseline) {
      if (sameItemText(baseline.raw, item.raw)) {
        return verdictBanner('is-good', 'Matches saved baseline (Slot ' + match.slot + ')',
          'Copied item text matches your saved baseline.')
      }
      const problem = comparisonProblem(item, baseline)
      if (problem) return verdictBanner('is-warn', 'Comparison unavailable', problem)
      const gaps = checkUpgrade(item, baseline, match.thresholds).filter(row => row.gap === undefined || row.gap > 0 || (row.equipGap ?? 0) > 0)
      const equipGaps = gaps.filter(row => (row.equipGap ?? 0) > 0)
      if (equipGaps.length) {
        return verdictBanner('is-danger', 'Equip requirement short vs Slot ' + match.slot,
          'Short ' + equipGaps.slice(0, 2).map(row => row.equipGap + ' ' + row.key).join(', ') + ' before equipping (observed stats).')
      }
      const hardGaps = gaps.filter(row => (row.gap ?? 0) > 0)
      if (hardGaps.length) {
        return verdictBanner('is-danger',
          hardGaps.length + ' build ' + (hardGaps.length === 1 ? 'threshold' : 'thresholds') + ' short vs Slot ' + match.slot,
          hardGaps.slice(0, 2).map(row => row.key + ' short ' + row.gap + row.unit).join(' · ') + ' (saved thresholds).')
      }
      const uncertainGaps = gaps.filter(row => row.gap === undefined)
      if (uncertainGaps.length) {
        return verdictBanner('is-warn', 'Uncertain threshold impact vs Slot ' + match.slot,
          'Unparsed ' + uncertainGaps.slice(0, 2).map(row => row.key).join(', ') + ' lines — check Workbench or PoB2.')
      }
      const diffs = itemDifference(item, baseline).filter(row => row.delta !== 0)
      const gains = diffs.filter(row => row.delta > 0)
      const losses = diffs.filter(row => row.delta < 0)
      const formatDelta = (row: (typeof diffs)[number]) => row.key + ' ' + (row.delta > 0 ? '+' : '') + Number(row.delta.toFixed(1)) + row.unit
      if (gains.length && !losses.length) {
        return verdictBanner('is-good',
          'Upgrade on ' + gains.length + ' visible ' + (gains.length === 1 ? 'stat' : 'stats') + ' vs Slot ' + match.slot,
          gains.slice(0, 2).map(formatDelta).join(' · ') + ' (observed lines only).')
      }
      if (gains.length && losses.length) {
        return verdictBanner('is-warn',
          'Mixed trade-off vs Slot ' + match.slot + ' (+' + gains.length + ' / -' + losses.length + ' visible)',
          formatDelta(gains[0]) + ' vs ' + formatDelta(losses[0]) + ' · observed lines only.')
      }
      if (losses.length) {
        return verdictBanner('is-warn',
          'Lower on ' + losses.length + ' visible ' + (losses.length === 1 ? 'stat' : 'stats') + ' vs Slot ' + match.slot,
          losses.slice(0, 2).map(formatDelta).join(' · ') + ' (observed lines only).')
      }
      return verdictBanner('is-good', 'Even on visible stats vs Slot ' + match.slot,
        'No numeric change in parsed stats; check full modifiers in Workbench.')
    }
    const highlights = [
      item.weaponDps ? Number(item.weaponDps.toFixed(1)) + ' DPS' : '',
      item.totalElementalResistance ? (item.totalElementalResistance > 0 ? '+' : '') + item.totalElementalResistance + '% Ele Res' : '',
      item.stats['Maximum Life'] ? '+' + item.stats['Maximum Life'] + ' Life' : '',
      item.stats['Movement Speed'] ? (item.stats['Movement Speed'] > 0 ? '+' : '') + item.stats['Movement Speed'] + '% Move' : '',
      item.stats.Spirit ? '+' + item.stats.Spirit + ' Spirit' : '',
    ].filter(Boolean)
    const corrupted = item.flags.includes('Corrupted')
    return verdictBanner(corrupted ? 'is-warn' : 'is-info',
      item.rarity + ' ' + item.itemClass + (item.itemLevel ? ' · iLvl ' + item.itemLevel : '') + (corrupted ? ' · Corrupted' : ''),
      highlights.length ? 'Observed: ' + highlights.slice(0, 3).join(' · ') + ' · save a baseline to compare.'
        : 'Observed properties only — save a baseline in Workbench to compare.')
  }

  if (item.rarity === 'Currency' || currencySprite(item.name) !== undefined) {
    const stack = item.properties['Stack Size']
    return verdictBanner('is-info', item.itemClass + (stack ? ' · Stack ' + stack : ''),
      'Observed currency item. Press 2 for Currency lookup or check Exchange for rates.')
  }

  if (item.rarity === 'Gem' || /gem/i.test(item.itemClass)) {
    const level = item.properties.Level
    const quality = item.properties.Quality
    const corrupted = item.flags.includes('Corrupted')
    return verdictBanner(corrupted ? 'is-warn' : 'is-info',
      item.itemClass + (level ? ' · Lv ' + level : '') + (quality ? ' · Q' + quality : '') + (corrupted ? ' · Corrupted' : ''),
      item.name.toLowerCase().includes('uncut')
        ? 'Observed gem level. Local price checks match the copied level.'
        : 'Observed gem properties from clipboard.')
  }

  const corrupted = item.flags.includes('Corrupted')
  return verdictBanner(corrupted ? 'is-warn' : 'is-info',
    item.rarity + ' ' + item.itemClass + (item.itemLevel ? ' · iLvl ' + item.itemLevel : '') + (corrupted ? ' · Corrupted' : ''),
    'Observed item properties and modifiers from clipboard.')
}

export async function copyOverlayCriteria(root: HTMLElement, text: string | null): Promise<boolean> {
  const item = text ? safeItem(text) : undefined
  if (!item) return false
  await navigator.clipboard.writeText(tradeCriteria(item))
  const button = root.querySelector<HTMLButtonElement>('[data-action="overlay-criteria"]')
  if (button) {
    const prior = copyFeedbackTimers.get(button)
    if (prior !== undefined) window.clearTimeout(prior)
    button.innerHTML = icon('check', 16) + 'Copied!'
    button.setAttribute('aria-label', 'Trade criteria copied')
    const timer = window.setTimeout(() => {
      if (!button.isConnected) return
      button.innerHTML = icon('copy', 16) + 'Copy criteria'
      button.setAttribute('aria-label', 'Copy trade criteria')
      copyFeedbackTimers.delete(button)
    }, 1600)
    copyFeedbackTimers.set(button, timer)
  }
  return true
}

/** Saved-baseline comparison for gear, or a Workbench prompt when the item class has no baseline yet. */
export function overlayBaselineSection(item: Item, saved: AppState, slot?: BaselineSlot) {
  const comparison = overlayComparison(item, saved, slot)
  if (comparison || !isComparableGear(item)) return comparison
  return '<section class="overlay-card overlay-compare-cta"><div class="overlay-compare-cta-body">' +
    '<div><strong>' + icon('market', 14) + 'Compare Item</strong><p class="fine">See stat differences against your equipped baseline.</p></div>' +
    '<button type="button" class="overlay-plus-tile" data-action="overlay-workbench" title="Open in Workbench to save a baseline">' + icon('plus', 18) + '</button>' +
    '</div></section>'
}

export function switchOverlayBaseline(root: HTMLElement, text: string | null, saved: ReturnType<typeof readState>, target: string) {
  const slot = Number(target)
  const panel = root.querySelector('#overlay-baseline')
  const item = text && safeItem(text)
  if (!panel || !item || !isBaselineSlot(slot)) return undefined
  panel.innerHTML = overlayComparison(item, saved, slot)
  const verdict = root.querySelector('#overlay-verdict')
  if (verdict) verdict.innerHTML = overlayVerdict(item, saved, slot)
  panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  return slot
}

const tabs = [
  { id: 'item', key: '1', label: 'Item', glyph: 'sword' },
  { id: 'currency', key: '2', label: 'Currency', glyph: 'coins' },
  { id: 'field', key: '3', label: 'Field Guide', glyph: 'compass' },
  { id: 'build', key: '4', label: 'Build', glyph: 'build' },
] as const

export function overlayCurrencyGroups(query = '') {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const sections = currencyGroups.flatMap(([group, items]) => {
    const matched = tokens.length ? items.filter(([name]) => tokens.every(token => (name + ' ' + group).toLowerCase().includes(token))) : items
    if (!matched.length) return []
    const open = tokens.length > 0 || group === 'Currency'
    return ['<details class="currency-group"' + (open ? ' open' : '') + '><summary>' + e(group) +
      (tokens.length ? ' · ' + matched.length : '') + '</summary><ul class="currency-rows">' +
      matched.slice(0, tokens.length ? 40 : items.length).map(([name]) => '<li>' + currencyBadge(name) + '</li>').join('') +
      '</ul></details>']
  })
  return sections.length ? sections.join('') : '<p class="fine">No matching currencies or exchange items.</p>'
}

export function overlayFieldSummary(zone: string | null, saved = readState()) {
  const campaign = activeCampaign(saved)
  const current = guidesForZone(zone ?? '')
  const rewardGuides = guides.filter(guide => Boolean(guide.reward))
  const claimed = rewardGuides.filter(guide => campaign.checked.includes(guide.id)).length
  const remaining = rewardGuides.length - claimed
  return '<div class="guide-character">' + e(campaign.name) + '</div><div class="pill-row">' +
    '<span class="pill ' + (remaining === 0 ? 'is-good' : 'is-warn') + '">' +
    (remaining === 0 ? 'All ' + rewardGuides.length + ' permanent rewards claimed' : remaining + ' of ' + rewardGuides.length + ' permanent rewards unclaimed') +
    '</span>' + (zone ? '<span class="pill ' + (current.length ? 'is-accent' : 'is-muted') + '">' + e(zone) + '</span>' : '') + '</div>'
}

const FIELD_FILTERS: readonly [OverlayFieldFilter, string][] = [
  ['all', 'All'],
  ['unclaimed', 'Unclaimed'],
  ['bosses', 'Bosses'],
  ['endgame', 'Endgame'],
]

export function overlayFieldFilterChips(activeFilter: OverlayFieldFilter = 'all') {
  return '<div class="overlay-cat-chips overlay-field-filters" role="group" aria-label="Quick field guide filters">' +
    FIELD_FILTERS.map(([id, label]) => {
      const active = activeFilter === id
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-field-filter:' + id +
        '" aria-pressed="' + active + '">' + e(label) + '</button>'
    }).join('') + '</div>'
}

function guideMatchesFilter(guide: Guide, filter: OverlayFieldFilter, claimed: boolean): boolean {
  if (filter === 'unclaimed') return Boolean(guide.reward && !claimed)
  if (filter === 'bosses') return guide.tags.some(tag => /boss|pinnacle/i.test(tag))
  if (filter === 'endgame') return guide.group === 'Endgame'
  return true
}

export function overlayFieldGuides(
  zone: string | null,
  saved = readState(),
  query = '',
  filter: OverlayFieldFilter = 'all',
) {
  const campaign = activeCampaign(saved)
  const current = guidesForZone(zone ?? '')
  const currentIds = new Set(current.map(guide => guide.id))
  const q = query.trim()
  const rank = (guide: Guide) => (currentIds.has(guide.id) ? 0 : saved.pinned.includes(guide.id) ? 1 :
    guide.reward && !campaign.checked.includes(guide.id) ? 2 : 3)

  if (q || filter !== 'all') {
    const allMatched = guides
      .filter(guide => guideMatchesFilter(guide, filter, campaign.checked.includes(guide.id)))
      .filter(guide => !q || guideMatches(guide, q))
      .sort((left, right) => rank(left) - rank(right))
    const matched = allMatched.slice(0, 4)
    if (!matched.length) {
      const label = filter === 'unclaimed'
        ? 'No unclaimed permanent rewards match.'
        : filter === 'bosses'
          ? 'No matching boss guides.'
          : filter === 'endgame'
            ? 'No matching endgame guides.'
            : 'No matching bosses, zones, or permanent rewards.'
      return '<div class="overlay-grid-span"><p class="fine">' + e(label) + '</p></div>'
    }
    const hidden = allMatched.length - matched.length
    return matched.map(guide => guideCard(guide, campaign.checked.includes(guide.id), currentIds.has(guide.id))).join('') +
      (hidden > 0 ? '<div class="overlay-grid-span"><p class="fine overlay-more-note">+' + hidden + ' more ' +
        (hidden === 1 ? 'match' : 'matches') + ' · refine the search or open Field Guide</p></div>' : '')
  }
  const pinned = guides.filter(guide => saved.pinned.includes(guide.id) && !currentIds.has(guide.id))
  const relevant = [...current, ...pinned].slice(0, 4)
  if (!relevant.length) {
    const unclaimed = guides.filter(guide => guide.reward && !campaign.checked.includes(guide.id)).slice(0, 4)
    if (unclaimed.length) {
      return unclaimed.map(guide => guideCard(guide, false, false)).join('')
    }
    return '<div class="overlay-grid-span">' + empty('compass', 'All permanent rewards claimed',
      zone ? 'No curated note for ' + zone + '. Search above for any boss or mechanic.'
        : 'Search above for any boss or mechanic, or pin a guide in Field Guide.') + '</div>'
  }
  return relevant.map(guide => guideCard(guide, campaign.checked.includes(guide.id), currentIds.has(guide.id))).join('')
}

export function overlaySessionBar(saved: AppState, defaultCurrency: TradeCurrency = 'Exalted Orb') {
  const session = saved.session
  if (!session || session.finishedAt) return ''
  const metrics = sessionPaceMetrics(session)
  const netRow = metrics.valuations.find(row => row.currency === defaultCurrency) ?? metrics.valuations[0]
  const netHtml = netRow
    ? '<span class="session-net' + (netRow.net < 0 ? ' is-neg' : '') + '">' +
      e((netRow.net >= 0 ? '+' : '') + amount(netRow.net) + ' ' + (TRADE_META[netRow.currency as TradeCurrency]?.unit ?? netRow.currency)) + '</span>'
    : ''
  return '<div class="overlay-session-bar" role="status">' +
    '<span class="overlay-session-meta"><span class="status-dot online" aria-hidden="true"></span><strong>' + e(session.name) + '</strong>' +
    '<span>' + metrics.maps + (metrics.maps === 1 ? ' map' : ' maps') + ' · ' + metrics.deaths + (metrics.deaths === 1 ? ' death' : ' deaths') + '</span>' + netHtml + '</span>' +
    '<button type="button" class="button overlay-mini-btn" data-action="overlay-log-map">' + icon('plus', 12) + 'Map</button></div>'
}

export function overlayCategoryChips(activeQuery: string) {
  const q = activeQuery.trim().toLowerCase()
  return '<div class="overlay-cat-chips" role="group" aria-label="Quick category filters">' +
    '<button type="button" class="' + (!q ? 'active' : '') + '" data-action="overlay-cat:" aria-pressed="' + (!q) + '">All</button>' +
    OVERLAY_QUICK_CATEGORIES.map(([term, label]) => {
      const active = q === term.toLowerCase()
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-cat:' + e(encodeURIComponent(term)) +
        '" aria-pressed="' + active + '">' + e(label) + '</button>'
    }).join('') + '</div>'
}

const BUILD_FILTERS: readonly OverlayBuildFilter[] = ['All', 'Passive', 'Gem', 'Gear']

function overlayBuild(saved: AppState, buildFilter: OverlayBuildFilter = 'All') {
  const plan = saved.build
  if (!plan) {
    return '<div class="overlay-empty-stage">' +
      empty('build', 'No build checkpoints yet', 'Open Build Planner to import a build or add upgrade checkpoints.') + '</div>'
  }
  const total = plan.goals.length
  const done = plan.goals.filter(goal => goal.done).length
  const upcoming = plan.goals.filter(goal => !goal.done)
  const filtered = buildFilter === 'All' ? upcoming : upcoming.filter(goal => goal.category === buildFilter)
  const pct = total ? Math.round((done / total) * 100) : 0
  const left = '<article class="panel peek overlay-build-hero">' +
    (plan.ascendancy ? eyebrow(plan.ascendancy) : eyebrow('Active Build')) +
    '<h2>' + e(plan.name) + '</h2>' +
    '<div class="overlay-build-pct"><strong>' + pct + '%</strong><span>complete</span></div>' +
    (total ? '<div class="progress-bar" role="progressbar" aria-valuenow="' + done + '" aria-valuemin="0" aria-valuemax="' + total +
      '" aria-label="Build checkpoint progress"><div class="progress-fill" style="width:' + pct + '%"></div></div>' : '') +
    '<div class="overlay-build-stats">' +
    '<div><span>Done</span><strong class="is-gain">' + done + '</strong></div>' +
    '<div><span>Left</span><strong>' + upcoming.length + '</strong></div>' +
    '<div><span>Total</span><strong>' + total + '</strong></div>' +
    '</div></article>'
  const filterChips = '<div class="overlay-cat-chips overlay-build-filters" role="group" aria-label="Filter checkpoints by category">' +
    BUILD_FILTERS.map(cat => {
      const active = buildFilter === cat
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-build-filter:' + cat +
        '" aria-pressed="' + active + '">' + e(cat) + '</button>'
    }).join('') + '</div>'
  let right = ''
  if (!total) {
    right = '<div class="panel peek overlay-build-list"><p class="fine">Open Build Planner to add checkpoints to this build.</p></div>'
  } else if (!upcoming.length) {
    right = '<div class="panel peek overlay-build-list">' +
      verdictBanner('is-good', 'All checkpoints complete', 'Every saved checkpoint in ' + plan.name + ' is marked done.') + '</div>'
  } else {
    const listHtml = filtered.length
      ? '<div class="overlay-check-list">' +
        filtered.slice(0, 6).map(goal => '<button type="button" class="peek-check-btn" data-action="overlay-check-goal:' +
          e(encodeURIComponent(goal.id)) + '" title="Mark checkpoint complete">' + icon('check', 15) +
          '<span><b>' + e(goal.label) + '</b><small>' + e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + '</small></span></button>').join('') +
        '</div>' + (filtered.length > 6 ? '<p class="fine mt-xs">+' + (filtered.length - 6) + ' more in Build Planner</p>' : '')
      : '<p class="fine mt-xs">No remaining ' + e(buildFilter) + ' checkpoints.</p>'
    right = '<section class="panel peek overlay-build-list"><div class="overlay-build-list-head">' +
      eyebrow('Next Up · Click to check off') + filterChips + '</div>' + listHtml + '</section>'
  }
  return '<div class="overlay-grid is-build"><div class="overlay-col">' + left + '</div><div class="overlay-col">' + right + '</div></div>'
}

const TRADE_TOLERANCES: readonly [TradeTolerance, string][] = [
  ['tight', 'Tight ±10%'],
  ['fair', 'Fair ±16%'],
  ['wide', 'Wide ±25%'],
]

function formatTuneRange(range: StatRange, unit = ''): string {
  return range.max !== undefined ? range.min + '–' + range.max + unit : range.min + unit + '+'
}

function compactStatPillText(stat: SmartStatFilter): string {
  if (stat.label.startsWith('+Level ')) {
    const tail = stat.label.slice('+Level '.length)
      .replace(/^Projectile /, 'Proj ')
      .replace(/^Lightning /, 'Light ')
      .replace(/^Elemental /, 'Ele ')
      .replace(/^Physical /, 'Phys ')
    return '+' + stat.value.min + ' ' + tail
  }
  const unit = stat.unit ?? (/Resistance|Speed|Chance|Bonus|Damage|Rarity/i.test(stat.label) && !/^Added /i.test(stat.label) ? '%' : '')
  const shortLabel = stat.label
    .replace('Total Elemental Resistance', 'Ele Res')
    .replace('Fire Resistance', 'Fire Res')
    .replace('Cold Resistance', 'Cold Res')
    .replace('Lightning Resistance', 'Light Res')
    .replace('Chaos Resistance', 'Chaos Res')
    .replace('Movement Speed', 'Move Speed')
    .replace('Maximum Life', 'Max Life')
    .replace('Maximum Mana', 'Max Mana')
    .replace('Total Attributes', 'Attributes')
    .replace('Critical Hit Chance', 'Crit Chance')
    .replace('Crit Damage Bonus', 'Crit Bonus')
    .replace('Ele Damage w/ Attacks', 'Ele Dmg Atk')
    .replace('Added Phys (Attacks)', 'Add Phys')
    .replace('Added Fire (Attacks)', 'Add Fire')
    .replace('Added Cold (Attacks)', 'Add Cold')
    .replace('Added Lightning (Attacks)', 'Add Light')
    .replace('Added Chaos (Attacks)', 'Add Chaos')
  return shortLabel + ' ' + formatTuneRange(stat.value, unit)
}

export function defaultSelectedStatIds(item: Item, tolerance: TradeTolerance = 'fair'): string[] {
  return extractTradeCandidates(item, tolerance).stats.slice(0, 5).map(stat => stat.id)
}

export function overlayMarketTools(
  item: Item,
  insight?: OverlayInsight,
  tune?: OverlayTradeTuneState,
): string {
  const dbUrl = poe2dbItemReference(item, insight?.catalog)
  const opts = tune?.options ?? {}
  const tolerance: TradeTolerance = opts.tolerance ?? 'fair'
  const candidates = extractTradeCandidates(item, tolerance)
  const hasRangeFilters = candidates.stats.length > 0 || Boolean(candidates.dps) || Boolean(candidates.defense)
  const isTunable = item.rarity !== 'Currency' &&
    item.rarity !== 'Gem' &&
    !/^Uncut (?:Skill|Support|Spirit) Gem/i.test(item.name) &&
    !isMapItem(item) &&
    !item.flags.includes('Unidentified') && (
      hasRangeFilters ||
      (Boolean(candidates.base) && item.rarity !== 'Unique')
    )
  const tuneOpen = isTunable && Boolean(tune?.open)
  const selectedIds = new Set(opts.selectedIds ?? candidates.stats.slice(0, 5).map(stat => stat.id))
  const includeDps = opts.includeDps ?? true
  const includeDefense = opts.includeDefense ?? true
  const matchBase = Boolean(opts.matchBase)

  let activeCount = candidates.stats.filter(stat => selectedIds.has(stat.id)).length
  if (candidates.dps && includeDps) activeCount += 1
  else if (!candidates.dps && candidates.defense && includeDefense) activeCount += 1
  if (candidates.base && item.rarity !== 'Unique' && matchBase) activeCount += 1

  const tunePanel = tuneOpen
    ? '<div class="overlay-tune-panel">' +
      '<div class="overlay-tune-head">' +
      (hasRangeFilters
        ? '<div class="overlay-tune-tols" role="group" aria-label="Trade filter tolerance">' +
          TRADE_TOLERANCES.map(([id, label]) => {
            const active = tolerance === id
            return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-tune-tol:' + id +
              '" aria-pressed="' + active + '">' + e(label) + '</button>'
          }).join('') + '</div>'
        : '<span class="overlay-tune-count">Base filter</span>') +
      '<small class="overlay-tune-count">' + e(activeCount + (activeCount === 1 ? ' filter' : ' filters')) + '</small>' +
      '</div>' +
      '<div class="overlay-tune-pills">' +
      (candidates.base && item.rarity !== 'Unique'
        ? '<button type="button" class="overlay-tune-pill' + (matchBase ? ' active' : '') + '" data-action="overlay-tune-opt:matchBase" aria-pressed="' + matchBase +
          '" title="Match exact base: ' + e(candidates.base) + '">' + (matchBase ? '✓ ' : '') + 'Exact base</button>'
        : '') +
      (candidates.dps
        ? '<button type="button" class="overlay-tune-pill' + (includeDps ? ' active' : '') + '" data-action="overlay-tune-opt:includeDps" aria-pressed="' + includeDps +
          '" title="' + e(candidates.dps.label + ': ' + formatTuneRange(candidates.dps.value)) + '">' + (includeDps ? '✓ ' : '') + 'DPS ' + e(formatTuneRange(candidates.dps.value)) + '</button>'
        : '') +
      (!candidates.dps && candidates.defense
        ? '<button type="button" class="overlay-tune-pill' + (includeDefense ? ' active' : '') + '" data-action="overlay-tune-opt:includeDefense" aria-pressed="' + includeDefense +
          '" title="' + e(candidates.defense.label + ': ' + formatTuneRange(candidates.defense.value)) + '">' + (includeDefense ? '✓ ' : '') + e(candidates.defense.label + ' ' + formatTuneRange(candidates.defense.value)) + '</button>'
        : '') +
      candidates.stats.map(stat => {
        const active = selectedIds.has(stat.id)
        const text = compactStatPillText(stat)
        return '<button type="button" class="overlay-tune-pill' + (active ? ' active' : '') +
          '" data-action="overlay-tune-stat:' + e(encodeURIComponent(stat.id)) + '" aria-pressed="' + active +
          '" title="' + e(stat.label) + '">' + (active ? '✓ ' : '') + e(text) + '</button>'
      }).join('') +
      '</div></div>'
    : ''

  return '<section class="overlay-card overlay-tools-card"><div class="overlay-card-label"><strong>' + icon('market', 14) + 'Market &amp; Tools</strong></div>' +
    '<div class="overlay-tools-grid">' +
    '<div class="overlay-trade-split">' +
    '<button type="button" class="button" data-action="overlay-trade-search" title="Search PoE2 Trade with smart stat ranges and copy the filters (T)">' + icon('external', 13) + 'Trade</button>' +
    (isTunable
      ? '<button type="button" class="button overlay-tune-btn' + (tuneOpen ? ' active' : '') + '" data-action="overlay-tune-toggle" aria-pressed="' + tuneOpen + '" title="Tune smart trade filters">' + icon('settings', 12) + 'Tune</button>'
      : '') +
    '</div>' +
    '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(dbUrl)) + '">' + icon('external', 13) + 'PoE2DB</button>' +
    '<button type="button" class="button primary" data-action="overlay-workbench">' + icon('sword', 13) + 'Open in Workbench</button>' +
    '<button type="button" class="button" data-action="overlay-criteria" aria-label="Copy trade criteria" title="Copy trade criteria (C)">' + icon('copy', 13) + 'Copy Criteria</button>' +
    '</div>' + tunePanel + '</section>'
}

export function overlayBody(
  text: string | null,
  tab: OverlayTab,
  zone: string | null,
  saved = readState(),
  insight?: OverlayInsight,
  slot?: BaselineSlot,
  currency?: EconomySnapshot | null,
  currencyQuery = '',
  fieldQuery = '',
  economy?: Partial<OverlayCurrencyState>,
) {
  const parsed = text ? safeItem(text) : undefined
  const bundle: OverlayMarketData | null = economy?.bundle !== undefined
    ? economy.bundle
    : currency
      ? { market: null, snapshots: [currency], league: currency.league, loading: false }
      : currency === undefined
        ? { market: null, snapshots: [], league: '', loading: true }
        : null
  const defaultCurrency: TradeCurrency = isTradeCurrency(economy?.defaultCurrency) ? economy.defaultCurrency : 'Exalted Orb'
  const activeQuery = economy?.query ?? currencyQuery
  const qty = sanitizeOverlayQty(economy?.quantity ?? (parsed ? itemQuantity(parsed) : 1))
  const showExternal = economy?.showExternal ?? true
  const chartWindow: PriceHistoryWindow = economy?.chartWindow ?? 7
  const quickBag = economy?.quickBag
  const tradeTune = economy?.tradeTune
  const fieldFilter: OverlayFieldFilter = economy?.fieldFilter ?? 'all'
  const buildFilter: OverlayBuildFilter = economy?.buildFilter ?? 'All'

  const field = () => '<div class="overlay-field-layout"><div class="overlay-field-head">' +
    '<div class="overlay-field-head-left"><div id="overlay-field-summary">' + overlayFieldSummary(zone, saved) + '</div>' +
    '<div id="overlay-field-filters">' + overlayFieldFilterChips(fieldFilter) + '</div></div>' +
    '<div class="search-field overlay-currency-search is-flush">' + icon('search', 15) +
    '<input id="overlay-field-query" type="search" maxlength="80" placeholder="Filter bosses, zones, or rewards…" aria-label="Filter Field Guide" value="' +
    e(fieldQuery) + '"></div></div>' +
    '<div id="overlay-field-list" class="overlay-field-grid">' + overlayFieldGuides(zone, saved, fieldQuery, fieldFilter) + '</div></div>'

  const inspection = tab === 'item' ? itemInspection(text, saved, slot) : undefined

  const hasActiveSession = Boolean(saved.session && !saved.session.finishedAt)
  const pinnedCurrencies = economy?.pinnedCurrencies ?? []
  const recentCurrencies = economy?.recentCurrencies ?? []
  const convertTo = economy?.convertTo ?? ''
  const league = activeLeague(bundle)
  const currencies = () => {
    const resolved = resolveOverlaySelection(activeQuery, economy?.selected ?? '', text, bundle)
    const leftCol = '<div class="overlay-col overlay-curr-left">' +
      '<div class="search-field overlay-currency-search is-flush">' + icon('search', 15) +
      '<input id="overlay-currency-query" type="search" maxlength="80" placeholder="Search currency, omen, essence, fragment…" aria-label="Search currency and market items" value="' +
      e(activeQuery) + '"><kbd class="search-kbd">/</kbd></div>' +
      '<div id="overlay-cat-chips">' + overlayCategoryChips(activeQuery) + '</div>' +
      '<div id="overlay-currency-popular">' + (activeQuery.trim() ? '' : overlayCurrencyPopular(bundle, defaultCurrency, resolved.selected, pinnedCurrencies)) + '</div>' +
      '<div id="overlay-currency-results">' + (activeQuery.trim() ? overlayCurrencyResults(activeQuery, bundle, defaultCurrency, resolved.selected, resolved.results) : '') + '</div>' +
      '<div id="overlay-currency-recent">' + overlayRecentCurrencies(recentCurrencies, resolved.selected) + '</div>' +
      '</div>'
    const rightCol = '<div class="overlay-col overlay-curr-right">' +
      '<div id="overlay-currency-defaults">' + overlayCurrencyDefaultPills(defaultCurrency, league, Boolean(bundle?.loading)) + '</div>' +
      '<div id="overlay-currency-card">' + overlayCurrencyCard(resolved.selected, qty, bundle, defaultCurrency, showExternal, hasActiveSession, pinnedCurrencies, convertTo, chartWindow, quickBag, economy?.convertFrom ?? '') + '</div>' +
      '</div>'
    return '<div class="overlay-grid is-currency">' + leftCol + rightCol + '</div>'
  }

  const itemView = () => {
    if (!inspection?.item) {
      return '<div class="overlay-empty-stage">' + (inspection?.body ?? '') +
        '<div class="actions controls">' + action('Open Currency Lookup (2)', 'overlay-tab:currency', 'coins', true) + '</div></div>'
    }
    const item = inspection.item
    const stats = itemStatHighlights(item)
    const statSummaryCard = stats.length
      ? '<section class="overlay-card overlay-stat-summary"><div class="overlay-card-label"><strong>' + icon('pulse', 14) + 'Stat Summary</strong></div>' +
        '<div class="overlay-stat-tiles">' + stats.map(s =>
          '<div class="overlay-stat-tile"><span>' + icon(s.glyph, 13) + e(s.label) + '</span><strong>' + e(s.value) + '</strong></div>').join('') +
        '</div></section>'
      : ''
    const marketTools = '<div id="overlay-market-tools">' + overlayMarketTools(item, insight, tradeTune) + '</div>'
    const leftCol = '<div class="overlay-col">' + (inspection.card ?? '') + '</div>'
    const rightCol = '<div class="overlay-col">' +
      '<div id="overlay-verdict">' + overlayVerdict(item, saved, slot) + '</div>' +
      statSummaryCard +
      '<div id="overlay-price">' + overlayPrice(insight, item, bundle, defaultCurrency, hasActiveSession) + '</div>' +
      (inspection.risks ?? '') +
      '<div id="overlay-catalog">' + overlayCatalog(insight) + '</div>' +
      marketTools +
      '<div id="overlay-baseline">' + overlayBaselineSection(item, saved, slot) + '</div>' +
      '</div>'
    return '<div class="overlay-grid is-item">' + leftCol + rightCol + '</div>'
  }

  const content = tab === 'currency' ? currencies() : tab === 'field' ? field() : tab === 'build' ? overlayBuild(saved, buildFilter) : itemView()

  const footerActions = tab === 'currency' ? action('Open Exchange', 'overlay-page:exchange', 'arrow', true) :
    tab === 'field' ? action('Open Field Guide', 'overlay-page:guides', 'arrow', true) :
    tab === 'build' ? action('Open Build Planner', 'overlay-page:builds', 'arrow', true) :
    inspection?.item
      ? '<span class="overlay-status-pill"><span class="status-dot online" aria-hidden="true"></span>' +
        e(league ? 'Economy · ' + league : 'PoE2 ' + (insight?.catalog?.patch ?? 'HUD')) + '</span>'
      : action('Dismiss', 'close-overlay', 'close')

  const keyHints = '<div class="key-hints" aria-label="Keyboard shortcuts">' +
    '<span><kbd>1</kbd>–<kbd>4</kbd> Tabs</span>' +
    '<span><kbd>/</kbd> Search</span>' +
    (parsed ? '<span><kbd>W</kbd> Workbench</span>' : '') +
    (tab === 'item' && parsed ? '<span><kbd>T</kbd> Trade</span><span><kbd>C</kbd> Criteria</span>'
      : tab === 'currency' ? '<span><kbd>R</kbd> Refresh</span><span><kbd>C</kbd> Copy</span>' : '') +
    '<span><kbd>Esc</kbd> Close</span></div>'

  const sizeAttr = saved.overlaySize || 'small'
  return '<div class="overlay-panel" data-overlay-size="' + e(sizeAttr) + '"><div class="overlay-chrome"><header class="overlay-topbar">' +
    '<div class="overlay-brand-wrap">' + logo + '<div class="overlay-brand"><strong>LUMINA</strong><small>POE2 HUD</small></div></div>' +
    '<div class="overlay-tabs" role="group" aria-label="Overlay panels">' + tabs.map(link => '<button class="chip' + (tab === link.id ? ' active' : '') +
    '" data-action="overlay-tab:' + link.id + '" aria-pressed="' + (tab === link.id) + '"><kbd>' + link.key + '</kbd>' + icon(link.glyph, 14) + e(link.label) + '</button>').join('') +
    '</div>' +
    '<div class="overlay-topbar-right">' +
    '<button class="icon-button" aria-label="Open Settings" data-action="overlay-page:settings" title="Settings">' + icon('settings', 16) + '</button>' +
    '<button class="icon-button" aria-label="Close inspector" data-action="close-overlay" title="Close (Esc)">' + icon('close', 16) + '</button>' +
    '</div>' +
    '</header><div id="overlay-session-slot">' + overlaySessionBar(saved, defaultCurrency) + '</div></div>' +
    '<div class="overlay-scroll"><div class="overlay-frame">' + content + '</div></div>' +
    '<footer class="overlay-footer">' + keyHints + '<div class="overlay-footer-actions">' + footerActions + '</div></footer></div>'
}

function guideCard(guide: Guide, claimed: boolean, inZone = false) {
  const pills = (inZone ? '<span class="pill is-accent">Current zone</span>' : '') +
    (guide.reward ? '<span class="pill ' + (claimed ? 'is-good' : 'is-warn') + '">' + (claimed ? 'Claimed' : 'Unclaimed') + '</span>' : '')
  return '<article class="panel peek">' + eyebrow(guide.group + ' · ' + guide.zone) +
    (pills ? '<div class="pill-row">' + pills + '</div>' : '') +
    '<h2>' + e(guide.name) + '</h2><p>' + e(guide.summary) + '</p>' +
    (guide.reward ? '<p class="peek-reward">' + e(guide.reward) + '</p>' +
      '<div class="peek-guide-actions"><button type="button" class="button overlay-mini-btn" data-action="overlay-check-guide:' +
      e(encodeURIComponent(guide.id)) + '" aria-pressed="' + claimed + '">' + icon('check', 13) +
      (claimed ? 'Claimed' : 'Mark claimed') + '</button></div>' : '') + '</article>'
}
