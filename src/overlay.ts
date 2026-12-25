import { canHandOffPobItem } from './pob-price-handoff'
import { legacyWorkspaces } from './workspace-policy'
import { guides, guidesForZone, isTrackedReward, rewardProgress, searchGuides, type Guide } from './guide'
import { activeCampaign, preferredBaseline, readState, sessionPaceMetrics, type AppState } from './state'
import { icon, logo, eyebrow, action, amount, empty, e, formatRelativeAge, safeItem } from './ui'
import { evaluateItemBuildFit, getBuildCompass, readBuildCompassStore, renderResistanceRingsSvg, type BuildCompassSnapshot } from './build-compass'
import { activeMap } from './map-runs'
import { runClock } from './run-view'
import { itemArtwork, itemInspection, overlayComparison, waystoneName } from './item-card'
import { catalogLine, marketMessage, quoteLine, snapshotTime } from './item-insight-lines'
import { isBaselineSlot, matchingBaselines, sameItemText, type BaselineSlot } from './gear'
import { comparisonProblem, isComparableGear, isCorruptedItem, itemClassKey, itemDifference, tradeCriteria, type Item } from './items'
import { isMapItem, summarizeMapRisks } from './map-risk'
import { checkUpgrade } from './upgrade'
import { effectiveEconomySource, isStale, itemQuantity, preferences, priceCategory, priceLookup, readPreferences, type Category, type EconomySnapshot, type ItemInsight } from './intelligence'
import { ninjaReference, poe2dbItemReference, resolveNinjaCurrencyUrl, tradeSiteReference } from './references'
import { currencyGroups, currencyKey, currencySprite } from './currency-catalog'
import { currencyIconHtml, priceHtml, currencyMark } from './currency-view'
import { lookupGemSprite, lookupItemSprite, spriteStyle } from './item-art'
import { gearVisual, gemVisual, resolveGearVisualKind, type GearVisualKind } from './planner/gear-art'
import { fmt } from './planner/settings'
import { evaluateGoalRequirements, findSavedCandidate, formatBuildTargets, formatGoalRequirements, readUpgradeGoals, shortCurrencyName as shortBudgetCurrencyName, type UpgradeGoal } from './upgrade-goal'
import {
  convertBetweenCurrencies,
  evaluateBulkBag,
  formatTriRate,
  isTradeCurrency,
  lookupCurrencyCardValuation,
  lookupCurrencyValuation,
  marketSignal,
  priceHistoryChartSvg,
  priceHistoryRange,
  rateObservationIsStale,
  resolveNinjaCategory,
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
  defaultSmartStats,
  extractTradeCandidates,
  type SmartStatFilter,
  type SmartTradeOptions,
  type StatRange,
  type TradeTolerance,
} from './trade-search'
import { renderPriceCheckPanel, type PriceCheckViewModel } from './price-check-view'
import { preferredMarketLeague, type MarketHistory } from './market'

function hudDisclosure(key: string, label: string, content: string, context = '', open = false) {
  return '<details class="hud-disclosure" data-hud-details="' + e(key) + '"' + (open ? ' open' : '') + '><summary><strong>' + e(label) + '</strong>' +
    (context ? '<small>' + e(context) + '</small>' : '') + '</summary><div class="hud-disclosure-body">' + content + '</div></details>'
}

export type OverlayTab = 'item' | 'currency' | 'field' | 'build'
export type OverlayFieldFilter = 'all' | 'unclaimed' | 'pinned' | 'bosses' | 'endgame'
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

export interface OverlayHistoryItem {
  quote?: string
  quoteLeague?: string
  id: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  active: boolean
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
  convMenuOpen?: 'from' | 'to' | ''
  bundle?: OverlayMarketData | null
  showExternal?: boolean
  chartWindow?: PriceHistoryWindow
  currencyMode?: 'ninja' | 'offline'
  quickBag?: OverlayQuickBagState
  tradeTune?: OverlayTradeTuneState
  priceCheck?: PriceCheckViewModel
  fieldFilter?: OverlayFieldFilter
  fieldShowAll?: boolean
  buildFilter?: OverlayBuildFilter
  pinned?: boolean
  showPin?: boolean
  moved?: boolean
  historyCount?: number
  historyOpen?: boolean
  historyItems?: readonly OverlayHistoryItem[]
}

export const OVERLAY_POPULAR_DROPS = [
  'Divine Orb',
  'Exalted Orb',
  'Chaos Orb',
  'Orb of Annulment',
  'Fracturing Orb',
  'Mirror of Kalandra',
] as const

const OVERLAY_NINJA_QUICK = ['Divine Orb', 'Exalted Orb', 'Chaos Orb', 'Orb of Annulment'] as const

const QUICK_REFERENCE_CURRENCIES = [
  'Vaal Orb', 'Orb of Alchemy', 'Regal Orb', 'Orb of Chance', 'Gemcutter\'s Prism', 'Artificer\'s Orb',
  'Omen of Whittling', 'Omen of Sinistral Annulment', 'Omen of Dextral Annulment',
  'Greater Essence of Haste', 'Greater Essence of the Body', 'Ancient Crisis Fragment',
  'Breachstone', 'An Audience with the King', 'Soul Core of Azcapa', 'Iron Rune', 'Reaver Catalyst',
]
const CURRENCY_SEARCH_LIMIT = 24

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
  const cls = ORB_ACCENT[currencyKey(name)] ?? 'orb-generic'
  let art = currencyIconHtml(name)
  if (!art) {
    const sprite = lookupItemSprite({ name, base: name, rarity: 'Unique' }) ?? lookupGemSprite(name)
    if (sprite) art = '<span class="poe2-sprite poe2-art-' + sprite.atlas + '" style="' + spriteStyle(sprite) + '"></span>'
  }
  return '<span class="orb-emblem ' + cls + (large ? ' is-lg' : '') + (art ? ' has-official-art' : '') +
    '" aria-hidden="true">' + (art || icon('coins', large ? 22 : 14)) + '</span>'
}

const TRADE_META: Record<TradeCurrency, { label: string; unit: string }> = {
  'Exalted Orb': { label: 'Exalted', unit: 'Ex' },
  'Chaos Orb': { label: 'Chaos', unit: 'Ch' },
  'Divine Orb': { label: 'Divine', unit: 'Div' },
}

const STACK_PRESETS = [1, 5, 10, 20, 50, 100] as const

export const OVERLAY_QUICK_CATEGORIES = [
  ['Conquerors', 'Conquerors', 'Sanguar Resin'],
  ['Omen', 'Omens', 'Omen of Whittling'],
  ['Essence', 'Essences', 'Greater Essence of Haste'],
  ['Fragment', 'Fragments', 'Ancient Crisis Fragment'],
  ['Soul Core', 'Soul Cores', 'Soul Core of Azcapa'],
  ['Rune', 'Runes', 'Iron Rune'],
  ['Catalyst', 'Catalysts', 'Reaver Catalyst'],
  ['Breach', 'Breach', 'Breachstone'],
  ['Delirium', 'Delirium', 'Simulacrum Splinter'],
  ['Abyss', 'Abyss', 'Gnawed Jawbone'],
  ["Atziri's Temple", "Atziri's Temple", "Architect's Orb"],
  ['Ritual', 'Ritual', 'Omen of Sinistral Alchemy'],
  ['Expedition', 'Expedition', 'Thaumaturgic Flux (Level 5)'],
  ['Idols', 'Idols', 'Bear Idol'],
  ['Uncut Gems', 'Uncut Gems', 'Uncut Skill Gem (Level 1)'],
  ['Gems', 'Gems', "Atalui's Bloodletting"],
  ['Other currencies', 'Other', 'Albino Rhoa Feather'],
  ['Currency', 'Basic currency', 'Exalted Orb'],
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
  const src = valuation.source === 'exchange' ? 'GGG Exchange' : valuation.source === 'poe.ninja' ? 'poe.ninja' : ''
  const metaParts = [src, valuation.league, valuation.observedAt ? snapshotTime(valuation.observedAt) : ''].filter(Boolean)
  return (qty > 1 ? qty + ' × ' : '') + valuation.name + ' ≈ ' + parts.join(' · ') +
    (metaParts.length ? ' (' + metaParts.join(' · ') + ')' : '')
}

const copyFeedbackRestore = new WeakMap<HTMLButtonElement, () => void>()

export function sanitizeOverlayQty(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(String(value ?? '').trim())
  if (!Number.isFinite(num) || num < 1) return 1
  return Math.min(99999, Math.floor(num))
}

function currencyBadge(name: string) {
  return '<span class="currency-label">' + orbBadge(name) + '<span>' + e(name) + '</span></span>'
}

function hasCachedMarket(bundle?: OverlayMarketData | null) {
  return Boolean(bundle && ((bundle.snapshots && bundle.snapshots.length > 0) || (bundle.market && bundle.market.markets.length > 0)))
}

function activeLeague(bundle?: OverlayMarketData | null, fallback = '') {
  if (bundle?.league?.trim()) return bundle.league.trim()
  const snapLeague = bundle?.snapshots.find(row => row.league.trim())?.league
  if (snapLeague) return snapLeague
  const marketLeague = bundle?.market ? preferredMarketLeague(bundle.market.markets) : ''
  return marketLeague || fallback
}

function formatChangePill(changePct: number | undefined, compact = false) {
  if (changePct === undefined || !Number.isFinite(changePct)) return ''
  const rounded = Number(changePct.toFixed(1))
  const sign = rounded > 0 ? '+' : ''
  const tone = rounded > 0.05 ? 'is-good' : rounded < -0.05 ? 'is-danger' : 'is-muted'
  const text = sign + (Object.is(rounded, -0) ? 0 : rounded) + '%'
  return '<span class="pill ' + tone + (compact ? ' is-compact' : '') + '">' + e(text) + '</span>'
}

function headlineRate(valuation: TriCurrencyValue, defaultCurrency: TradeCurrency) {
  if (valuation.source === 'none') return undefined
  const selfKey = currencyKey(valuation.name)
  const order: TradeCurrency[] = [
    defaultCurrency,
    ...TRADE_CURRENCIES.filter(tc => tc !== defaultCurrency),
  ]
  const preferred = order.find(tc => {
    const rate = valuation.rates[tc]
    return currencyKey(tc) !== selfKey && typeof rate === 'number' && Number.isFinite(rate) && rate > 0
  })
  if (!preferred) return undefined
  const rate = valuation.rates[preferred]
  return rate === undefined ? undefined : { rate, unit: TRADE_META[preferred].unit, currency: preferred }
}

const tickerRateFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })

function formatTickerRate(rate: number): string {
  return rate >= 100_000 ? tickerRateFormat.format(rate).replace(/K$/, 'k') : formatTriRate(rate)
}

function formatFullRate(rate: number): string {
  return rate.toLocaleString(undefined, { maximumFractionDigits: 2 })
}

function formatCurrencyCardRate(rate: number | undefined, quantity = 1): string {
  const total = (rate ?? 0) * quantity
  return Number.isFinite(total) && total >= 100_000 ? formatFullRate(total) : formatTriRate(rate, quantity)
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
  const formatRate = compact ? formatTriRate : formatCurrencyCardRate
  return TRADE_CURRENCIES.map(tc => {
    const meta = TRADE_META[tc]
    const rate = valuation.rates[tc]
    const isDef = tc === defaultCurrency
    const isSelf = currencyKey(valuation.name) === currencyKey(tc)
    const hasPairTrend = Boolean(valuation.trendPair && currencyKey(tc) === currencyKey(valuation.trendPair))
    const formatted = formatRate(rate, qty)
    const available = formatted !== '—'
    const evidence = valuation.rateEvidence?.[tc]
    const rateStale = Boolean(available && !isSelf && evidence &&
      rateObservationIsStale(evidence.observedAt, evidence.stale ?? evidence.warning, evidence.source ?? valuation.source))
    const rateTag = rateStale ? '<small class="tri-rate-stale" title="This conversion uses a stale cached observation">Stale</small>' : ''
    const unitLine = qty > 1 && available
      ? '<small class="tri-unit">1× ' + e(formatRate(rate)) + '</small>'
      : ''
    const footSpark = !compact && available && !isSelf && hasPairTrend && (miniSpark || changeBadge)
      ? '<div class="tri-cell-trend">' + changeBadge + miniSpark + '</div>'
      : ''
    return '<div class="tri-cell' + (isDef ? ' is-default' : '') + (compact ? ' is-compact' : '') + '">' +
      '<div class="tri-cell-top"><span class="tri-cell-head" data-no-poe-terms>' + currencyIconHtml(tc) + e(meta.label) + '</span>' + rateTag + '</div>' +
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
  if (item.rarity === 'Unique' && isCorruptedItem(item)) return undefined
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
    (legacyWorkspaces.journal && hasActiveSession ? '<button type="button" class="button primary" data-action="overlay-log-item-drop" title="Log drop to active session">' + icon('plus', 11) + 'Log</button>' : '') +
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

export function overlayCatalog(item: Item, insight?: OverlayInsight) {
  const market = insight?.market
  const link = market?.category ? ninjaReference(market.league, market.category, market.estimate?.quote) : undefined
  const base = insight?.catalog?.base
  const dbUrl = poe2dbItemReference(item, insight?.catalog)
  return '<section class="overlay-card overlay-info-card"><div class="overlay-card-label"><strong>' + icon('journal', 14) + 'Item Info</strong>' +
    '<div class="overlay-info-links">' +
    '<button type="button" class="button overlay-mini-btn" data-action="reference:' + e(encodeURIComponent(dbUrl)) + '">' + icon('external', 13) + 'PoE2DB</button>' +
    (link ? '<button type="button" class="button overlay-mini-btn" data-action="reference:' + e(encodeURIComponent(link.url)) + '">' + icon('external', 13) + e(link.label) + '</button>' : '') +
    '</div></div>' +
    (base ? '<div class="overlay-info-name">' + e(base.name) + '</div><p class="fine">Local catalog · PoE2 ' +
      e(insight?.catalog?.patch ?? '') + '</p>' : catalogLine(insight?.catalog)) + '</section>'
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
        '" aria-pressed="' + active + '">' + currencyIconHtml(tc) + e(TRADE_META[tc].label) + '</button>'
    }).join('') +
    '</div>' +
    '<div class="overlay-source-tools">' +
    (league ? '<span class="pill is-muted is-compact" title="Economy league for cached GGG Exchange and poe.ninja rates">' + e(league) + '</span>' : '') +
    '<button type="button" class="button overlay-refresh-btn" data-action="overlay-refresh-economy" title="Refresh configured market sources"' +
    (loading ? ' aria-disabled="true"' : '') + '>' + icon('refresh', 12) + (loading ? 'Loading…' : 'Refresh') + '</button>' +
    '</div></div>'
}

function overlayRowQuote(valuation: TriCurrencyValue, defaultCurrency: TradeCurrency, league: string, sparkWidth = 42) {
  // Keep other-league fallbacks confined to the explicitly labelled detail card.
  const mismatch = Boolean(league && valuation.league && league.toLowerCase() !== valuation.league.toLowerCase())
  const headline = mismatch ? undefined : headlineRate(valuation, defaultCurrency)
  if (!headline) {
    const gap = mismatch ? 'No quote in ' + league : 'No priced pair'
    return { headline, evidence: '<small class="overlay-row-source is-missing" title="' + e(gap) + '">' + e(gap) + '</small>',
      spark: '', trend: '' }
  }

  const rateEvidence = valuation.rateEvidence?.[headline.currency]
  const observed = rateEvidence?.observedAt ?? valuation.observedAt
  const timed = typeof observed === 'number' && Number.isFinite(observed) && observed > 0
  const stale = rateObservationIsStale(observed, rateEvidence?.stale ?? rateEvidence?.warning ?? valuation.stale, rateEvidence?.source ?? valuation.source)
  const rateSource = rateEvidence?.source ?? valuation.source
  const source = rateSource === 'exchange' ? 'GGG Exchange' : rateSource === 'mixed' ? 'Mixed-source estimate' : 'poe.ninja estimate'
  const badge = [source, timed ? formatRelativeAge(observed) : '', stale ? 'Stale' : ''].filter(Boolean).join(' · ')
  const title = [source, valuation.league || league,
    timed ? 'Observed ' + snapshotTime(observed) : 'Observation time unavailable', stale ? 'Stale' : ''].filter(Boolean).join(' · ')
  // Never align a trend for one observed currency pair with a different price unit.
  const samePair = Boolean(valuation.trendPair && currencyKey(valuation.trendPair) === currencyKey(headline.currency))
  return {
    headline,
    evidence: '<small class="overlay-row-source' + (stale ? ' is-stale' : '') + '" title="' + e(title) + '">' + e(badge) + '</small>',
    spark: samePair ? sparklineSvg(valuation.trend, sparkWidth, 14) : '',
    trend: samePair ? formatTrendText(valuation.changePct) : '',
  }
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
    const { headline, evidence, spark, trend } = overlayRowQuote(valuation, defaultCurrency, league, 44)
    const rate = headline ? formatTickerRate(headline.rate) + ' ' + headline.unit : '—'
    const title = headline ? ' title="' + e(formatFullRate(headline.rate) + ' ' + headline.unit) + '"' : ''
    return '<div class="overlay-pop-row' + (active ? ' active' : '') + '">' +
      '<button type="button" class="overlay-pop-pick" data-action="overlay-pick:' + e(encodeURIComponent(name)) + '" aria-pressed="' + active + '">' +
      orbBadge(name) +
      '<span class="overlay-pop-copy"><span class="overlay-pop-name" title="' + e(name) + '">' + e(name) + '</span>' + evidence + '</span>' +
      '<span class="overlay-pop-metrics"><strong class="overlay-pop-rate"' + title + '>' + priceHtml(rate) + '</strong>' + spark + trend + '</span>' +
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

const CATALOG_CATEGORY_ALIASES = new Map([
  ['essence', 'essences'], ['fragment', 'fragments'], ['rune', 'runes'],
  ['soul core', 'soul cores'], ['soulcore', 'soul cores'], ['soulcores', 'soul cores'],
  ['omens', 'omen'], ['catalysts', 'catalyst'], ['breaches', 'breach'],
  ['abyssal bones', 'abyss'], ['liquid emotions', 'delirium'], ['basic currency', 'currency'],
  ['conqueror', 'conquerors'], ['idol', 'idols'], ['uncutgems', 'uncut gems'],
  ['uncut gem', 'uncut gems'], ['other', 'other currencies'], ['atziri temple', "atziri's temple"],
])

export function overlayCurrencyCategoryKey(query: string) {
  const key = currencyKey(query)
  return CATALOG_CATEGORY_ALIASES.get(key) ?? key
}

const CATALOG_PROVIDER_GROUPS = new Map<string, string>([
  ['Currency', 'currency'], ['Essences', 'essences'], ['Fragments', 'fragments'],
  ['SoulCores', 'soul cores'], ['Runes', 'runes'], ['Abyss', 'abyss'], ['Breach', 'breach'],
  ['Ritual', 'ritual'], ['Delirium', 'delirium'], ['Expedition', 'expedition'],
  ['Idols', 'idols'], ['UncutGems', 'uncut gems'], ['LineageSupportGems', 'gems'],
])

function overlayCatalogCategory(query: string) {
  const key = overlayCurrencyCategoryKey(query)
  const group = currencyGroups.find(([name]) => currencyKey(name) === key)
  if (group) return { key, label: group[0], names: group[1].map(([name]) => ({ name, category: group[0] })) }
  if (key === 'omen' || key === 'catalyst') {
    const contains = key === 'omen' ? /^omen of\b/i : /\bcatalyst$/i
    return {
      key, label: key === 'omen' ? 'Omens' : 'Catalysts', contains,
      names: currencyGroups.flatMap(([category, items]) => items.filter(([name]) => contains.test(name))
        .map(([name]) => ({ name, category }))),
    }
  }
}

function overlayCatalogSearch(query: string, bundle: OverlayMarketData | null | undefined): MarketSearchResult[] {
  const market = bundle?.market ?? null
  const snapshots = bundle?.snapshots ?? []
  const league = activeLeague(bundle)
  const catalog = overlayCatalogCategory(query)
  if (!catalog) return searchAllMarketItems(query, market, snapshots, league, CURRENCY_SEARCH_LIMIT)
  // Keep every bundled item, then include new unambiguous names observed in this
  // league's matching provider groups without making up a catalog price.
  const cachedNames = snapshots.filter(snapshot => snapshot.league === league).flatMap(snapshot => {
    if (!catalog.contains && CATALOG_PROVIDER_GROUPS.get(snapshot.category) !== catalog.key) return []
    const providerGroup = CATALOG_PROVIDER_GROUPS.get(snapshot.category)
    if (catalog.contains && providerGroup !== 'abyss' && providerGroup !== 'ritual' && providerGroup !== 'breach') return []
    return snapshot.quotes.flatMap(quote => !quote.variant && quote.name.trim() &&
      (!catalog.contains || catalog.contains.test(quote.name)) ? [{ name: quote.name, category: catalog.label }] : [])
  })
  const seen = new Set<string>()
  return [...catalog.names, ...cachedNames].flatMap(({ name, category }) => {
    const key = currencyKey(name)
    if (seen.has(key)) return []
    seen.add(key)
    const valuation = lookupCurrencyValuation(name, market, snapshots, league)
    return [{ name, category, valuation }]
  })
}

export function overlayCurrencyResults(
  query: string,
  bundle: OverlayMarketData | null | undefined,
  defaultCurrency: TradeCurrency,
  selected: string,
  precomputed?: MarketSearchResult[],
) {
  const searching = Boolean(query.trim())
  const league = activeLeague(bundle)
  const market = bundle?.market ?? null
  const snapshots = bundle?.snapshots ?? []
  const results = searching
    ? precomputed ?? overlayCatalogSearch(query, bundle)
    : QUICK_REFERENCE_CURRENCIES.map(name => {
        const valuation = lookupCurrencyValuation(name, market, snapshots, league)
        return { name, category: valuation.category, valuation }
      })
  if (!results.length) return '<p class="fine mt">No matching currency, fragment, omen, essence, or unique.</p>'
  const selectedKey = currencyKey(selected)
  const hasSelection = results.some(row => currencyKey(row.name) === selectedKey)
  const category = searching ? overlayCatalogCategory(query) : undefined
  const heading = category ? category.label + ' (' + results.length + ')'
    : !searching ? 'Quick Reference'
    : results.length >= CURRENCY_SEARCH_LIMIT ? 'Top matches (up to ' + CURRENCY_SEARCH_LIMIT + ')' : 'Matches (' + results.length + ')'
  return '<div class="overlay-popular-wrap"><div class="overlay-sec-head">' + icon(searching ? 'search' : 'journal', 14) + '<span>' + e(heading) + '</span></div>' +
    '<div class="overlay-results" role="listbox" aria-label="' + (searching ? 'Market search results' : heading) + '">' +
    results.map((row, index) => {
      const active = currencyKey(row.name) === selectedKey
      const { headline, evidence, spark, trend } = overlayRowQuote(row.valuation, defaultCurrency, league)
      const rate = headline ? formatTriRate(headline.rate) + ' ' + headline.unit : '—'
      return '<button type="button" role="option" tabindex="' + (active || (!hasSelection && index === 0) ? '0' : '-1') +
        '" aria-selected="' + active + '" class="' + (active ? 'active' : '') +
        '" data-action="overlay-pick:' + e(encodeURIComponent(row.name)) + '">' +
        orbBadge(row.name) +
        '<span class="overlay-result-info"><strong>' + e(row.name) + '</strong>' +
        '<span class="overlay-result-sub"><small>' + e(row.category) + '</small>' + evidence + '</span></span>' +
        '<span class="overlay-result-rate">' + spark + trend + '<span class="overlay-res-val">' + priceHtml(rate) + '</span></span></button>'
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
    source: valuation.source === 'exchange' ? 'exchange' as const : 'poe.ninja' as const,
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
  const valuation = lookupCurrencyCardValuation(name, bundle?.market, bundle?.snapshots ?? [], league)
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
  const inverse = main + ' (1 ' + shortCurrencyName(conv.toName) + ' ≈ ' + formatTriRate(conv.inverseRate, 1) + ' ' + shortCurrencyName(conv.fromName) + ')'
  return conv.stale ? inverse + ' [Stale cached rate' + (league ? ' in ' + league : '') + ']' : inverse
}

export function overlayConverterPair(root: ParentNode) {
  const from = root.querySelector<HTMLButtonElement>('#overlay-conv-from-btn')?.dataset.currency
  const to = root.querySelector<HTMLButtonElement>('#overlay-conv-to-btn')?.dataset.currency
  return from && to ? { from, to } : undefined
}

export function hideOverlayConverterMenu(root: ParentNode) {
  const button = root.querySelector('.overlay-conv-picker[aria-expanded="true"]')
  button?.setAttribute('aria-expanded', 'false')
  button?.removeAttribute('aria-controls')
  root.querySelector('.overlay-conv-menu')?.remove()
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
    return '<div class="conv-main conv-missing"><span class="conv-source">' + orbBadge(fromName) + '<b>' + e(qty.toLocaleString()) + '</b> ' + e(fromName) +
      ' →</span> <span class="conv-target"><span>' + e(toName) + '</span>' + orbBadge(toName) +
      '<strong class="conv-total" aria-label="Missing conversion">—</strong></span></div>' +
      '<small class="conv-meta">No cached pair rate' + (league ? ' in ' + e(league) : '') + '.</small>'
  }
  const same = currencyKey(conv.fromName) === currencyKey(conv.toName)
  const result = formatTriRate(conv.total, 1)
  const unitRate = formatTriRate(conv.unitRate, 1)
  const unitLine = same
    ? ''
    : '<small class="conv-inverse">1 ' + e(conv.fromName) + ' buys ' + e(unitRate) + ' ' + e(conv.toName) +
      ' · 1 ' + e(shortCurrencyName(conv.toName)) + ' buys ' +
      e(formatTriRate(conv.inverseRate, 1)) + ' ' + e(shortCurrencyName(conv.fromName)) + '</small>'
  const source = same ? 'Same currency · no market quote'
    : conv.source === 'exchange' ? 'GGG Exchange'
    : conv.source === 'poe.ninja' ? 'poe.ninja estimate'
    : conv.source === 'mixed' ? 'Mixed-source estimate' : ''
  // Conversion may use an inverse or mixed pair: one item's timestamp would
  // mislabel observations that did not produce the displayed ratio.
  const metaParts = [source, league, !same && conv.stale ? 'Stale cached rate' : ''].filter(Boolean)
  const meta = metaParts.length ? '<small class="conv-meta">' + e(metaParts.join(' · ')) + '</small>' : ''
  return '<div class="conv-main"><span class="conv-source">' + orbBadge(conv.fromName) + '<b>' + e(qty.toLocaleString()) + '</b> ' + e(conv.fromName) +
    ' buys</span> <span class="conv-target"><strong class="conv-total">' +
    e(result) + ' ' + e(conv.toName) + '</strong>' + orbBadge(conv.toName) +
    '<button type="button" class="icon-button overlay-copy-conv-btn" data-action="overlay-copy-conv" title="Copy conversion" aria-label="Copy conversion">' +
    icon('copy', 12) + '</button></span></div>' + unitLine + meta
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
  const sources = new Set(priced.map(row => row.valuation.source).filter((s): s is 'exchange' | 'poe.ninja' => s === 'exchange' || s === 'poe.ninja'))
  const source = sources.size > 1 ? 'mixed' as const
    : sources.has('exchange') ? 'exchange' as const
    : sources.has('poe.ninja') ? 'poe.ninja' as const
    : 'manual' as const
  return {
    league: summary.league || league || 'Standard',
    currency,
    amount: total,
    observedAt: observed.length ? Math.min(...observed) : Date.now(),
    source,
    text: 'Quick bag · ' + summary.rows.length + (summary.rows.length === 1 ? ' item' : ' items') +
      (excluded ? ' (' + excluded + ' unpriced excluded)' : ''),
  }
}

const startSessionAction = !legacyWorkspaces.journal ? '' : '<button type="button" class="button overlay-mini-btn" data-action="overlay-start-session">' +
  icon('pulse', 12) + 'Start session</button>'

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
  const logPayload = legacyWorkspaces.journal && hasActiveSession ? overlayQuickBagLogPayload(items, bundle, defaultCurrency) : undefined
  const chips = items.length
    ? items.map((entry, idx) =>
        '<span class="overlay-bag-chip">' + orbBadge(entry.name) + '<b>' + e(entry.quantity) + '×</b> ' + e(shortCurrencyName(entry.name)) +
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
      currencyMark(tc) + '<b>' + (partial ? '≥ ' : '') + e(formatted) + '</b>' + '</span>'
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
    (items.length && !hasActiveSession ? startSessionAction : '') +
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
  convMenuOpen: OverlayCurrencyState['convMenuOpen'] = '',
) {
  const target = name.trim()
  if (!target) return ''
  const qty = sanitizeOverlayQty(quantity)
  const league = activeLeague(bundle)
  const valuation = lookupCurrencyCardValuation(target, bundle?.market, bundle?.snapshots ?? [], league)
  const stale = rateObservationIsStale(valuation.observedAt, valuation.stale, valuation.source)
  const leagueMismatch = valuation.league && league && valuation.league.toLowerCase() !== league.toLowerCase()
  const sourceDetail = valuation.source === 'exchange' ? 'Completed exchange trades'
    : valuation.source === 'poe.ninja' ? 'Historical market estimate' : 'Bundled currency information'
  const provenance = '<div class="pill-row overlay-currency-provenance" role="group" aria-label="Market price provenance">' +
    '<span class="pill is-compact ' + (valuation.source === 'none' ? 'is-muted' : 'is-accent') + '" title="' + sourceDetail + '">' +
    e(sourceLabel(valuation.source) || 'Offline catalog') + '</span>' +
    (valuation.observedAt ? '<span class="pill is-muted is-compact" title="' + e(snapshotTime(valuation.observedAt)) + '">Observed ' +
      e(formatRelativeAge(valuation.observedAt)) + '</span>' : '') +
    (stale ? '<span class="pill is-warn is-compact">Stale</span>' : '') +
    (leagueMismatch ? '<span class="pill is-warn is-compact">' + e('Showing ' + valuation.league + ' — no rate in ' + league) + '</span>' : '') +
    '</div>'
  const cached = hasCachedMarket(bundle)
  const canLogDrop = legacyWorkspaces.journal && hasActiveSession && Boolean(overlayValuationForLog(target, qty, bundle, defaultCurrency))
  const isPinned = pinnedCurrencies.some(entry => currencyKey(entry) === currencyKey(valuation.name))
  // A swapped converter keeps its direction across re-renders until the player picks another item.
  const resolvedFrom = convertFrom.trim() || valuation.name
  const resolvedTo = convertTo.trim() || (currencyKey(resolvedFrom) === currencyKey(defaultCurrency)
    ? (defaultCurrency === 'Exalted Orb' ? 'Divine Orb' : 'Exalted Orb')
    : defaultCurrency)
  const bagOpen = Boolean(quickBag?.open)
  const bagItems = quickBag?.items ?? []

  const ninjaCat: Category = resolveNinjaCategory(valuation) ?? 'Currency'
  const hasEmbeddedNinja = Boolean(resolveNinjaCurrencyUrl(valuation.name, valuation.league || league, bundle?.snapshots ?? []))
  const ninjaLink = ninjaReference(valuation.league || league, ninjaCat, valuation.detailsId ? { details_id: valuation.detailsId } : undefined)
  const dbUrl = poe2dbItemReference({ rarity: 'Currency', name: valuation.name, base: valuation.name, itemClass: valuation.category, flags: [] })
  const tradeUrl = tradeSiteReference(valuation.league || league)
  const desc = CURRENCY_DESCRIPTIONS[valuation.name.toLowerCase()] ?? (valuation.category + (valuation.league ? ' · ' + valuation.league + ' economy' : ''))

  const stackChips = STACK_PRESETS.map(preset => {
    const active = qty === preset
    return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-stack:' + preset +
      '" aria-pressed="' + active + '">' + preset + '×</button>'
  }).join('')

  const convChoices = [...new Map([valuation.name, resolvedFrom, resolvedTo, ...TRADE_CURRENCIES, ...pinnedCurrencies, ...OVERLAY_POPULAR_DROPS]
    .map(choice => [currencyKey(choice), choice] as const)).values()]
  const converterPicker = (side: 'from' | 'to', current: string, label: string) => {
    const open = convMenuOpen === side
    const id = 'overlay-conv-' + side
    const menu = open ? '<div id="' + id + '-menu" class="overlay-conv-menu" role="menu" aria-label="' + label + '">' +
      convChoices.map(choice => '<button type="button" role="menuitemradio" tabindex="-1" aria-checked="' + (currencyKey(choice) === currencyKey(current)) +
        '" data-action="overlay-conv-pick:' + side + ':' + e(encodeURIComponent(choice)) + '">' + e(choice) + '</button>').join('') + '</div>' : ''
    return '<div class="overlay-conv-pick-wrap"><button type="button" id="' + id + '-btn" class="overlay-conv-picker"' +
      ' data-action="overlay-conv-menu:' + side + '" data-currency="' + e(current) + '" aria-label="' + e(label + ': ' + current) +
      '" aria-haspopup="menu" aria-expanded="' + open + '"' + (open ? ' aria-controls="' + id + '-menu"' : '') + '>' +
      '<span>' + e(current) + '</span>' + icon('chevron', 12) + '</button>' + menu + '</div>'
  }

  const observedTrendCurrency = valuation.trendPair && isTradeCurrency(valuation.trendPair) &&
    currencyKey(valuation.trendPair) !== currencyKey(valuation.name) && Number.isFinite(valuation.rates[valuation.trendPair])
    ? valuation.trendPair
    : undefined
  const chartCurrency = observedTrendCurrency ?? (currencyKey(valuation.name) === currencyKey(defaultCurrency)
    ? (defaultCurrency === 'Exalted Orb' ? 'Divine Orb' : 'Exalted Orb')
    : defaultCurrency)
  const chartRate = valuation.rates[chartCurrency]
  const effectiveChartWindow = valuation.source === 'exchange' ? 7 : chartWindow
  const chartSvg = priceHistoryChartSvg(valuation.trend, chartRate, 430, 76, effectiveChartWindow)
  const histRange = priceHistoryRange(valuation.trend, chartRate, effectiveChartWindow)
  const signal = marketSignal(valuation)
  const rangeBadge = histRange
    ? '<span class="history-range-stat">Low ' + e(formatHistoryBound(histRange.low, histRange.isValue)) +
      ' · High ' + e(formatHistoryBound(histRange.high, histRange.isValue)) + '</span>'
    : ''
  const liqBadge = signal.liquidity !== 'unknown'
    ? '<span class="pill is-compact ' + liquidityTone(signal.liquidity) + '" title="' + e(signal.liquidityLabel) + '">' +
      e(liquidityShortLabel(signal.liquidity)) + '</span>'
    : ''
  const winPills = valuation.source === 'exchange'
    ? ''
    : '<div class="history-win-group" role="group" aria-label="Price history window">' +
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
    statusNote = '<p class="fine" role="status">Checking configured market sources…</p>'
  } else if (valuation.source === 'none' && !cached) {
    statusNote = '<p class="fine">No saved price for this item. Refresh market data or check PoE Ninja.</p>'
  } else if (valuation.source === 'none') {
    statusNote = '<p class="fine">No cached observation for ' + e(valuation.name) + (valuation.league ? ' in ' + e(valuation.league) : '') + '.</p>'
  }

  const swapLabel = 'Swap conversion direction: currently ' + resolvedFrom + ' to ' + resolvedTo
  const amountControls = '<div id="overlay-currency-stack" class="overlay-stack-bar is-priority-stack">' +
    '<div class="quick-chips" role="group" aria-label="Amount presets">' + stackChips + '</div>' +
    '<label class="overlay-qty-label" for="overlay-stack-qty"><span>Amount</span>' +
    '<input id="overlay-stack-qty" type="number" min="1" max="99999" step="1" value="' + qty + '" aria-label="Amount to convert"></label>' +
    '</div>'
  const pairTools = '<div class="overlay-pair-tools' + (bagOpen ? ' is-bag-open' : '') + '">' +
      '<div class="overlay-conv-box is-priority-conv">' +
      '<strong class="overlay-conv-title">Pair Converter</strong>' + amountControls +
      '<div class="overlay-conv-controls">' +
      converterPicker('from', resolvedFrom, 'Source currency') +
      '<button type="button" class="icon-button overlay-swap-btn" data-action="overlay-conv-swap" title="' + e(swapLabel) + '" aria-label="' + e(swapLabel) + '">' + icon('market', 14) + '</button>' +
      converterPicker('to', resolvedTo, 'Target currency') +
      '</div>' +
      '<div id="overlay-conv-readout" class="overlay-conv-readout" role="status" aria-live="polite">' + overlayConversionReadout(resolvedFrom, resolvedTo, qty, bundle) + '</div>' +
      '</div>' +
      (bagOpen ? overlayQuickBagBox(valuation.name, qty, bundle, defaultCurrency, hasActiveSession, bagItems) : '') +
      '</div>'

  return '<section class="tri-card">' +
    '<div class="overlay-hero-currency">' +
    orbBadge(valuation.name, true) +
    '<div class="overlay-hero-meta">' +
    '<div class="overlay-hero-title"><h2>' + e(valuation.name.toUpperCase()) + '</h2>' +
    (valuation.category === 'Currency' ? '' : '<span class="pill is-muted is-compact">' + e(valuation.category) + '</span>') +
    provenance + '</div>' +
    '<p class="overlay-hero-desc">' + e(desc) + '</p>' +
    '</div></div>' +
    '<div id="overlay-currency-rates" class="tri-grid">' +
    triRateCells(valuation, qty, defaultCurrency, false) + '</div>' +
    pairTools +
    '<div class="overlay-quick-actions">' +
    (canLogDrop ? '<button type="button" class="button primary" data-action="overlay-log-drop">' + icon('plus', 12) + 'Log drop</button>' : '') +
    '<button type="button" class="button' + (bagOpen ? ' active' : '') + '" data-action="overlay-bag-toggle" aria-pressed="' + bagOpen + '">' +
    icon('coins', 12) + (bagItems.length ? 'Bag (' + bagItems.length + ')' : 'Quick Bag') + '</button>' +
    '<button type="button" class="button" data-action="overlay-pin-currency:' + e(encodeURIComponent(valuation.name)) + '" aria-pressed="' + isPinned + '">' +
    icon('pin', 12) + (isPinned ? 'Pinned' : 'Pin') + '</button>' +
    (valuation.source !== 'none' && !leagueMismatch ? '<button type="button" class="button" data-action="overlay-copy-value">' + icon('copy', 12) + 'Copy</button>' : '') +
    '</div>' +
    (showExternal
      ? hudDisclosure('currency-links', 'Market references', '<div class="hud-secondary-actions">' +
        (hasEmbeddedNinja ? '<button type="button" class="button primary" data-action="overlay-ninja-open-selected">' + icon('market', 12) + 'View on PoE Ninja</button>' : '') +
        '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(tradeUrl)) + '">' + icon('external', 12) + 'Trade</button>' +
        '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(ninjaLink.url)) + '">' + icon('external', 12) + 'poe.ninja</button>' +
        '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(dbUrl)) + '">' + icon('external', 12) + 'PoE2DB</button></div>')
      : '') +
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
  if (trimmed) {
    const results = overlayCatalogSearch(trimmed, bundle)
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
function verdictBanner(
  tone: 'is-good' | 'is-warn' | 'is-danger' | 'is-info',
  title: string,
  detail: string,
  glyph = tone === 'is-good' ? 'shield' : tone === 'is-info' ? 'crosshair' : 'bolt',
  badge?: string,
  controls = '',
) {
  const tag = badge ?? (tone === 'is-good' ? '▲ Upgrade' : tone === 'is-danger' ? '▼ Blocked' : tone === 'is-warn' ? '◆ Trade-off' : '○ Info')
  return '<div class="verdict-banner ' + tone + '">' + icon(glyph, 16) +
    '<div role="status"><div class="verdict-head"><span class="verdict-tag ' + tone + '">' + e(tag) + '</span><strong>' + e(title) + '</strong></div><p>' + e(detail) + '</p></div>' +
    controls + '</div>'
}

export function overlayVerdict(item: Item, saved: AppState, slot?: BaselineSlot, showExternal = false): string {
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
    const track = legacyWorkspaces.journal && waystoneName(item)
    const verdict = summary.level === 'safe' ? 'No active flags' : summary.verdict
    return verdictBanner(tone, verdict + countSuffix + tierSuffix, summary.detail) +
      (track ? '<div class="actions controls">' + action(activeMap(saved.session) ? 'Start next map' :
        saved.session && !saved.session.finishedAt ? 'Start this map' : 'Start session & map', 'overlay-track-stone', 'clock') + '</div>' : '')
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
          'Unparsed ' + uncertainGaps.slice(0, 2).map(row => row.key).join(', ') + ' lines — check in Lumina or PoB2.')
      }
      const diffs = itemDifference(item, baseline).filter(row => row.delta !== 0)
      const gains = diffs.filter(row => row.delta > 0)
      const losses = diffs.filter(row => row.delta < 0)
      const formatDelta = (row: (typeof diffs)[number]) => {
        const val = Number(Math.abs(row.delta).toFixed(1)).toLocaleString()
        const unit = row.key.endsWith('Resistance') ? ' pp' : row.unit
        return row.key + ' ' + (row.delta > 0 ? '+' : '−') + val + unit
      }
      if (gains.length && !losses.length) {
        return verdictBanner('is-good',
          'Upgrade on ' + gains.length + ' visible ' + (gains.length === 1 ? 'stat' : 'stats') + ' vs Slot ' + match.slot,
          gains.slice(0, 2).map(formatDelta).join(' · ') + ' (observed lines only).', 'shield', '▲ Upgrade')
      }
      if (gains.length && losses.length) {
        return verdictBanner('is-warn',
          'Mixed trade-off vs Slot ' + match.slot + ' (+' + gains.length + ' / −' + losses.length + ' visible)',
          formatDelta(gains[0]) + ' vs ' + formatDelta(losses[0]) + ' · observed lines only.', 'bolt', '◆ Trade-off')
      }
      if (losses.length) {
        return verdictBanner('is-danger',
          'Lower on ' + losses.length + ' visible ' + (losses.length === 1 ? 'stat' : 'stats') + ' vs Slot ' + match.slot,
          losses.slice(0, 2).map(formatDelta).join(' · ') + ' (observed lines only).', 'bolt', '▼ Downgrade')
      }
      return verdictBanner('is-info', 'Even on visible stats vs Slot ' + match.slot,
        'No numeric change in parsed stats; check full modifiers in Build Planner.', 'crosshair', '● Even')
    }
    const life = item.stats['Maximum Life']
    const move = item.stats['Movement Speed']
    const highlights = [
      item.weaponDps ? Number(item.weaponDps.toFixed(1)).toLocaleString() + ' DPS' : '',
      item.totalElementalResistance ? (item.totalElementalResistance > 0 ? '+' : '') + item.totalElementalResistance + '% Ele Res' : '',
      life && !item.uncertainStats.has('Maximum Life') ? (life > 0 ? '+' : '') + life.toLocaleString() + ' Life' : '',
      move && !item.uncertainStats.has('Movement Speed') ? (move > 0 ? '+' : '') + move + '% Move' : '',
      item.stats.Spirit && !item.uncertainStats.has('Spirit') ? (item.stats.Spirit > 0 ? '+' : '') + item.stats.Spirit + ' Spirit' : '',
    ].filter(Boolean)
    const corrupted = isCorruptedItem(item)
    const prefBuildId = readPreferences().character
    const compass = (prefBuildId ? getBuildCompass(prefBuildId) : undefined) ?? getBuildCompass()
    const fit = compass && evaluateItemBuildFit(item, compass)
    const buildFit = compass && fit
      ? '<section class="overlay-card overlay-build-fit ' + fit.tone + '" aria-label="Build Fit Estimate">' +
        '<div class="overlay-card-label"><strong>' + icon('build', 14) + 'Build Fit Estimate</strong>' +
        (showExternal && canHandOffPobItem(item)
          ? '<button type="button" class="button overlay-mini-btn" data-action="overlay-compare-planner" title="Open this item as a read-only preview in Build Planner">Preview in PoB2</button>'
          : '') + '</div>' +
        '<p class="fine" data-no-poe-terms>Quick estimate vs ' + e(compass.name) + ' · before gear swap</p>' +
        '<div class="pill-row">' + fit.chips.map(chip => '<span class="pill is-compact ' + chip.tone + '">' + e(chip.text) + '</span>').join('') + '</div></section>'
      : ''
    return verdictBanner(corrupted ? 'is-warn' : 'is-info',
      'No equipped ' + item.itemClass + ' baseline saved',
      (highlights.length ? 'Observed: ' + highlights.slice(0, 3).join(' · ') + '.' : 'Save this item for future comparisons.') +
      (corrupted ? ' Corrupted item.' : ''), 'crosshair', '○ No baseline',
      match ? '' : '<button type="button" class="button overlay-mini-btn overlay-save-baseline" data-action="overlay-save-baseline">Save as baseline</button>') + buildFit
  }

  if (item.rarity === 'Currency' || currencySprite(item.name) !== undefined) {
    const stack = item.properties['Stack Size']
    const openNinja = showExternal
      ? '<button type="button" class="button primary overlay-mini-btn" data-action="overlay-open-copied-ninja">' +
        icon('market', 13) + 'View on PoE Ninja</button>'
      : ''
    return verdictBanner('is-info', item.itemClass + (stack ? ' · Stack ' + stack : ''),
      'Observed currency item. Press 2 for live PoE Ninja rates or stack conversion.', 'coins', '○ Currency', openNinja)
  }

  if (item.rarity === 'Gem' || /gem/i.test(item.itemClass)) {
    const level = item.properties.Level
    const quality = item.properties.Quality
    const corrupted = isCorruptedItem(item)
    return verdictBanner(corrupted ? 'is-warn' : 'is-info',
      item.itemClass + (level ? ' · Lv ' + level : '') + (quality ? ' · Q' + quality : '') + (corrupted ? ' · Corrupted' : ''),
      item.name.toLowerCase().includes('uncut')
        ? 'Observed gem level. Local price checks match the copied level.'
        : 'Observed gem properties from clipboard.')
  }

  const corrupted = isCorruptedItem(item)
  return verdictBanner(corrupted ? 'is-warn' : 'is-info',
    item.rarity + ' ' + item.itemClass + (item.itemLevel ? ' · iLvl ' + item.itemLevel : '') + (corrupted ? ' · Corrupted' : ''),
    'Observed item properties and modifiers from clipboard.')
}

export async function copyOverlayCriteria(root: HTMLElement, text: string | null, criteria?: string): Promise<boolean> {
  const item = text ? safeItem(text) : undefined
  if (!item) return false
  await navigator.clipboard.writeText(criteria ?? tradeCriteria(item))
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action="overlay-criteria"]')) {
    copyFeedbackRestore.get(button)?.()
    const label = button.getAttribute('aria-label')
    const content = button.innerHTML
    button.innerHTML = icon('check', 16) + 'Copied!'
    button.setAttribute('aria-label', 'Trade criteria copied')
    const restore = () => {
      window.clearTimeout(timer)
      button.innerHTML = content
      if (label === null) button.removeAttribute('aria-label')
      else button.setAttribute('aria-label', label)
      copyFeedbackRestore.delete(button)
    }
    const timer = window.setTimeout(restore, 1600)
    copyFeedbackRestore.set(button, restore)
  }
  return true
}

/** The verdict provides the first-baseline action for identified gear. */
export function overlayBaselineSection(item: Item, saved: AppState, slot?: BaselineSlot) {
  const comparison = overlayComparison(item, saved, slot)
  if (comparison || !isComparableGear(item) || !item.flags.includes('Unidentified')) return comparison
  return '<section class="overlay-card overlay-compare-cta"><div class="overlay-compare-cta-body">' +
    '<div><strong>' + icon('market', 14) + 'Compare Item</strong><p class="fine">Compare against your PoB2 build or save an overlay baseline.</p></div>' +
    '<button type="button" class="overlay-plus-tile" data-action="overlay-compare-open" title="Open in Lumina to compare or save an overlay baseline">' + icon('plus', 18) + '</button>' +
    '</div></section>'
}

export function switchOverlayBaseline(root: HTMLElement, text: string | null, saved: ReturnType<typeof readState>, target: string, restoreFocus = true, showExternal = false) {
  const slot = Number(target)
  const panel = root.querySelector('#overlay-baseline')
  const item = text && safeItem(text)
  if (!panel || !item || !isBaselineSlot(slot)) return undefined
  panel.innerHTML = overlayComparison(item, saved, slot)
  const verdict = root.querySelector('#overlay-verdict')
  if (verdict) verdict.innerHTML = overlayVerdict(item, saved, slot, showExternal)
  if (restoreFocus) panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  return slot
}

const tabs = [
  { id: 'item', key: '1', label: 'Price Check', glyph: 'market' },
  { id: 'currency', key: '2', label: 'Currency', glyph: 'coins' },
  { id: 'field', key: '3', label: 'Field Guide', glyph: 'compass' },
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
  const prog = rewardProgress(campaign.checked)
  return '<div class="guide-character">' + e(campaign.name) + '</div><div class="pill-row">' +
    '<span class="pill tabular ' + (prog.remaining === 0 ? 'is-good' : 'is-warn') + '">' +
    (prog.remaining === 0
      ? 'All ' + prog.total + ' tracked rewards claimed'
      : prog.claimed + ' / ' + prog.total + ' claimed · ' + prog.remaining + ' left') +
    '</span>' +
    (zone?.trim()
      ? '<span class="pill ' + (current.length ? 'is-accent' : 'is-muted') + '">Area: ' + e(zone) + '</span>'
      : '<span class="overlay-area-cue"><span class="pill is-muted">' + (saved.logPath ? 'Waiting for area' : 'Area tracking off') + '</span>' +
        '<button type="button" class="button overlay-mini-btn" data-action="overlay-page:settings" ' +
        'title="Connect Client.txt to auto-highlight campaign rewards in your current zone.">' +
        (saved.logPath ? 'Log settings' : 'Connect Client.txt') + '</button></span>') +
    (!saved.session || saved.session.finishedAt ? startSessionAction : '') + '</div>'
}

const FIELD_FILTERS: readonly [OverlayFieldFilter, string][] = [
  ['all', 'Relevant'],
  ['unclaimed', 'Unclaimed'],
  ['pinned', 'Pinned'],
  ['bosses', 'Bosses'],
  ['endgame', 'Endgame'],
]

export function overlayFieldFilterChips(activeFilter: OverlayFieldFilter = 'all', saved = readState()) {
  const pinCount = saved.pinned.filter(id => guides.some(g => g.id === id)).length
  return '<div class="overlay-cat-chips overlay-field-filters" role="group" aria-label="Quick field guide filters">' +
    FIELD_FILTERS.map(([id, label]) => {
      const active = activeFilter === id
      const countText = id === 'pinned' && pinCount > 0 ? ' (' + pinCount + ')' : ''
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-field-filter:' + id +
        '" aria-pressed="' + active + '">' + e(label + countText) + '</button>'
    }).join('') + '</div>'
}

function guideMatchesFilter(guide: Guide, filter: OverlayFieldFilter, claimed: boolean, pinned: boolean): boolean {
  if (filter === 'unclaimed') return isTrackedReward(guide) && !claimed
  if (filter === 'pinned') return pinned
  if (filter === 'bosses') return guide.tags.some(tag => /boss|pinnacle/i.test(tag))
  if (filter === 'endgame') return guide.group === 'Endgame'
  return true
}

export function overlayFieldGuides(
  zone: string | null,
  saved = readState(),
  query = '',
  filter: OverlayFieldFilter = 'all',
  showAll = false,
) {
  const campaign = activeCampaign(saved)
  const current = guidesForZone(zone ?? '')
  const currentIds = new Set(current.map(guide => guide.id))
  const pinnedSet = new Set(saved.pinned)
  const q = query.trim()
  const previewLimit = 9

  if (q || filter !== 'all') {
    const pool = guides.filter(guide =>
      guideMatchesFilter(guide, filter, campaign.checked.includes(guide.id), pinnedSet.has(guide.id)))
    const allMatched = searchGuides(q, pool, { currentZone: zone ?? '', pinned: saved.pinned })
    if (!allMatched.length) {
      const label = filter === 'unclaimed'
        ? 'No unclaimed tracked rewards match.'
        : filter === 'pinned'
          ? 'No pinned entries match.'
          : filter === 'bosses'
            ? 'No matching boss guides.'
            : filter === 'endgame'
              ? 'No matching endgame guides.'
              : 'No matching bosses, areas, or rewards.'
      return '<div class="overlay-grid-span overlay-field-empty"><p class="fine">' + e(label) + '</p>' +
        '<button type="button" class="button overlay-mini-btn" data-action="overlay-field-reset">Clear filter &amp; search</button></div>'
    }
    const matched = showAll ? allMatched : allMatched.slice(0, previewLimit)
    const hidden = allMatched.length - matched.length
    const moreControl = allMatched.length > previewLimit
      ? '<div class="overlay-grid-span overlay-field-more-wrap">' +
          (hidden > 0
            ? '<button type="button" class="button overlay-more-btn" data-action="overlay-field-more">Show all ' +
              allMatched.length + ' matches (+' + hidden + ' more ' + (hidden === 1 ? 'match' : 'matches') + ')</button>'
            : '<button type="button" class="button overlay-more-btn" data-action="overlay-field-less">Show fewer</button>') +
        '</div>'
      : ''
    return matched.map(guide =>
      guideCard(guide, campaign.checked.includes(guide.id), pinnedSet.has(guide.id), currentIds.has(guide.id), campaign.name)
    ).join('') + moreControl
  }

  // Default smart view: deduplicate Current area -> Pinned -> Next unclaimed so nothing ever repeats.
  const seen = new Set<string>()
  const ordered: Guide[] = []
  const pushUnique = (guide: Guide) => {
    if (seen.has(guide.id)) return
    seen.add(guide.id)
    ordered.push(guide)
  }
  current.forEach(pushUnique)
  guides.filter(guide => pinnedSet.has(guide.id)).forEach(pushUnique)
  if (ordered.length < previewLimit) {
    guides.filter(guide => isTrackedReward(guide) && !campaign.checked.includes(guide.id)).forEach(pushUnique)
  }

  if (!ordered.length) {
    return '<div class="overlay-grid-span overlay-field-empty">' + empty('compass', 'All tracked rewards claimed',
      zone ? 'No curated entry for ' + zone + '. Search above for any boss or reward.'
        : 'Search above for any boss or reward, or pin an encounter in Field Guide.') + '</div>'
  }

  const limit = Math.max(previewLimit, current.length)
  const shown = showAll ? ordered : ordered.slice(0, limit)
  const hidden = ordered.length - shown.length
  const moreControl = ordered.length > limit
    ? '<div class="overlay-grid-span overlay-field-more-wrap">' +
        (hidden > 0
          ? '<button type="button" class="button overlay-more-btn" data-action="overlay-field-more">Show all ' +
            ordered.length + ' entries (+' + hidden + ' more)</button>'
          : '<button type="button" class="button overlay-more-btn" data-action="overlay-field-less">Show fewer</button>') +
      '</div>'
    : ''
  return shown.map(guide =>
    guideCard(guide, campaign.checked.includes(guide.id), pinnedSet.has(guide.id), currentIds.has(guide.id), campaign.name)
  ).join('') + moreControl
}

export function overlaySessionBar(saved: AppState, defaultCurrency: TradeCurrency = 'Exalted Orb') {
  return legacyWorkspaces.journal ? journalSessionBar(saved, defaultCurrency) : ''
}

export function journalSessionBar(saved: AppState, defaultCurrency: TradeCurrency = 'Exalted Orb') {
  const session = saved.session
  if (!session || session.finishedAt) return ''
  const timing = activeMap(session)
  const metrics = sessionPaceMetrics(session)
  const netRow = metrics.valuations.find(row => row.currency === defaultCurrency) ?? metrics.valuations[0]
  const unit = netRow ? (TRADE_META[netRow.currency as TradeCurrency]?.unit ?? netRow.currency) : ''
  const hourly = netRow?.netPerHour
  const roundedHourly = hourly === undefined ? undefined : Number(hourly.toFixed(Math.abs(hourly) >= 10 ? 0 : 1))
  const netHtml = netRow
    ? '<span class="session-net' + (netRow.net < 0 ? ' is-neg' : '') + '">' +
      priceHtml('≈ ' + (netRow.net >= 0 ? '+' : '') + amount(netRow.net) + ' ' + unit) + ' · ' + e(netRow.league) +
      (roundedHourly !== undefined ? ' <small>(' + e((roundedHourly >= 0 ? '+' : '') + roundedHourly.toLocaleString() + '/hr') + ')</small>' : '') +
      '</span>'
    : ''
  const paceHtml = metrics.mapsPerHour !== undefined
    ? '<span class="session-pace">' + e(metrics.mapsPerHour.toFixed(1) + ' maps/hr') + '</span>'
    : ''
  return '<div class="overlay-session-bar" role="group" aria-label="Map session">' +
    '<span class="overlay-session-meta" role="status"><span class="status-dot online" aria-hidden="true"></span><strong title="' + e(session.name) + '">' + e(session.name) + '</strong>' +
    '<span class="session-counts">' + metrics.maps + (metrics.maps === 1 ? ' map' : ' maps') + ' · ' + metrics.deaths + (metrics.deaths === 1 ? ' death' : ' deaths') + '</span>' + paceHtml + netHtml + '</span>' +
    '<div class="overlay-session-actions">' +
    (timing ? '<span class="hud-run-clock" title="' + e(timing.text) + '">' + icon('clock', 13) + runClock(timing.at) +
      '</span><button type="button" class="button overlay-mini-btn" data-action="overlay-stop-map">Stop</button>' : '') +
    '<button type="button" class="button overlay-mini-btn" data-action="overlay-log-map">' + icon('plus', 12) + (timing ? 'Next map' : 'Start map') + '</button></div></div>'
}

const GOAL_SLOTS_BY_CLASS: Record<string, readonly string[]> = {
  helmets: ['Helmet'],
  'body armours': ['Body Armour'],
  gloves: ['Gloves'],
  boots: ['Boots'],
  belts: ['Belt'],
  amulets: ['Amulet'],
  rings: ['Ring 1', 'Ring 2', 'Ring 3'],
  shields: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  'tower shields': ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  'crest shields': ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  targes: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  bucklers: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  foci: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  quivers: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
}
const OFFHAND_OR_MAINHAND_SLOTS = ['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap', 'Weapon 1 Set 3', 'Weapon 2 Set 3']

export function matchingUpgradeGoals(item: Item, goals: readonly UpgradeGoal[] = readUpgradeGoals()): UpgradeGoal[] {
  if (item.flags.includes('Unidentified') || !goals.length) return []
  const cls = itemClassKey(item)
  if (cls === 'jewels') {
    return goals.filter(goal => /jewel/i.test(goal.slot))
  }
  if (!isComparableGear(item)) return []
  const allowed = GOAL_SLOTS_BY_CLASS[cls] ?? OFFHAND_OR_MAINHAND_SLOTS
  return goals.filter(goal => allowed.includes(goal.slot))
}

export function overlayUpgradeGoalCard(item: Item, goals: readonly UpgradeGoal[] = readUpgradeGoals()): string {
  const matched = matchingUpgradeGoals(item, goals)
  if (!matched.length) return ''
  const rows = matched.slice(0, 2).map(goal => {
    const checks = evaluateGoalRequirements(item, goal)
    const isSaved = Boolean(findSavedCandidate(goal, item.raw))
    const metCount = checks.filter(c => c.met).length
    const hasUncertain = checks.some(c => c.uncertain)
    const summaryTone = checks.length === 0
      ? 'is-accent'
      : metCount === checks.length
        ? 'is-good'
        : hasUncertain || metCount > 0
          ? 'is-warn'
          : 'is-danger'
    const summaryText = checks.length === 0
      ? 'Budget track'
      : metCount === checks.length
        ? 'Meets ' + checks.length + '/' + checks.length + ' item checks'
        : metCount + '/' + checks.length + ' item checks'
    const reqPills = checks.map(c => {
      const cls = c.met ? 'is-good' : c.uncertain ? 'is-warn' : 'is-danger'
      const glyph = c.met ? '✓ ' : c.uncertain ? '? ' : '✗ '
      const suffix = c.met ? ' (+' + c.actual + c.unit + ')' : c.uncertain ? ' (check)' : ' (' + c.actual + '/' + c.target + c.unit + ')'
      return '<span class="pill is-compact ' + cls + '">' + e(glyph + c.shortLabel + ' ≥ +' + c.target + c.unit + suffix) + '</span>'
    }).join('')
    return '<div class="overlay-goal-fit-row">' +
      '<div class="overlay-goal-fit-top">' +
        '<div class="overlay-goal-fit-meta"><strong>' + e(goal.slot) + '</strong>' +
        '<span class="pill is-accent is-compact" data-no-poe-terms>' + e(amount(goal.budgetAmount) + ' ' + shortBudgetCurrencyName(goal.budgetCurrency)) + '</span>' +
        '<span class="pill is-compact ' + summaryTone + '">' + e(summaryText) + '</span>' +
        '</div>' +
        '<button type="button" class="button overlay-mini-btn' + (isSaved ? ' active' : ' primary') +
        '" data-action="overlay-save-goal:' + e(encodeURIComponent(goal.id)) + '" aria-pressed="' + isSaved + '">' +
        icon(isSaved ? 'check' : 'plus', 11) + (isSaved ? 'Saved ✓' : 'Save to Goal') + '</button>' +
      '</div>' +
      '<small class="overlay-goal-fit-build">' + e([goal.buildName, goal.loadout ? 'Loadout: ' + goal.loadout : ''].filter(Boolean).join(' · ')) + '</small>' +
      (reqPills ? '<div class="pill-row">' + reqPills + '</div>' : '') +
    '</div>'
  }).join('')
  return '<section class="overlay-card overlay-goal-fit"><div class="overlay-card-label"><strong>' + icon('target', 14) +
    'Upgrade Goal Fit</strong></div>' + rows + '</section>'
}

export function overlayMapRisks(item: Item, saved: AppState): string {
  if (!isMapItem(item) || item.flags.includes('Unidentified')) return ''
  const summary = summarizeMapRisks(item.modifiers, saved.ignoredMapRisks)
  if (!summary.risks.length && !summary.ignoredRisks.length) return ''
  const tone = summary.level === 'high' ? 'is-danger' : summary.level === 'caution' ? 'is-warn' : 'is-good'
  const activeRows = summary.risks.slice(0, 6).map(risk =>
    '<div class="overlay-risk-row">' +
      '<span class="overlay-risk-main">' +
        '<span class="pill ' + (risk.severity === 'high' ? 'is-danger' : 'is-warn') + ' is-compact">' +
        (risk.severity === 'high' ? 'High' : 'Caution') + '</span>' +
        '<span>' + e(risk.text) + '</span>' +
      '</span>' +
      '<button type="button" class="button overlay-mini-btn" data-action="overlay-ignore-risk:' + e(encodeURIComponent(risk.id)) +
      '" aria-label="Ignore ' + e(risk.text) + ' for your build" title="Ignore this modifier for your build">Ignore</button>' +
    '</div>').join('')
  const ignoredChips = summary.ignoredRisks.length
    ? '<div class="overlay-risk-ignored"><small>Ignored for build:</small>' +
      summary.ignoredRisks.map(risk =>
        '<button type="button" class="overlay-restore-chip" data-action="overlay-unignore-risk:' + e(encodeURIComponent(risk.id)) +
        '" title="Restore risk check for ' + e(risk.text) + '">' + icon('undo', 10) + e(risk.text) + ' ×</button>').join('') +
      '</div>'
    : ''
  return '<section class="overlay-card map-risk-warning"><div class="overlay-card-label"><strong>Map Risks</strong><span class="pill ' +
    tone + ' is-compact">' + e(summary.verdict) + '</span></div>' +
    (activeRows ? '<div class="overlay-risk-rows">' + activeRows + '</div>' : '<p class="fine mt-xs">All matching risks ignored for your build.</p>') +
    ignoredChips + '</section>'
}

export function overlayHistoryControl(
  historyCount = 0,
  historyOpen = false,
  historyItems: readonly OverlayHistoryItem[] = [],
): string {
  if (!historyCount || (historyCount === 1 && historyItems[0]?.active)) return ''
  const menuHtml = historyOpen
    ? '<div class="overlay-history-menu" role="menu" aria-label="Recent captured items">' +
      historyItems.map(item =>
        '<button type="button" role="menuitem" class="overlay-history-item' + (item.active ? ' active' : '') +
        '" data-action="overlay-history-pick:' + e(encodeURIComponent(item.id)) + '">' +
        itemArtwork(item, 'sm') +
        '<span class="overlay-history-name rarity-' + e(item.rarity.toLowerCase()) + '">' + e(item.name) + '</span>' +
        (item.quote ? '<small class="capture-price" title="Sample median · ' + e(item.quoteLeague ?? '') + '">' + priceHtml(item.quote) + '</small>'
          : '<small>' + e(item.itemClass) + '</small>') + '</button>').join('') +
      '</div>'
    : ''
  return '<button type="button" class="button overlay-mini-btn overlay-history-btn' + (historyOpen ? ' active' : '') +
    '" data-action="overlay-history-toggle" aria-expanded="' + historyOpen + '" title="Recent items this session ([ / ])">' +
    icon('history', 12) + 'History (' + historyCount + ')</button>' + menuHtml
}

export function overlayCategoryChips(activeQuery: string) {
  const q = overlayCurrencyCategoryKey(activeQuery)
  const chips = (groups: ReadonlyArray<readonly [string, string, string]>) => groups.map(([term, label, sprite]) => {
    const active = q === overlayCurrencyCategoryKey(term)
    return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="overlay-cat:' + e(encodeURIComponent(term)) +
      '" aria-pressed="' + active + '">' + currencyIconHtml(sprite) + e(label) + '</button>'
  }).join('')
  const more = OVERLAY_QUICK_CATEGORIES.slice(8)
  return '<div class="overlay-cat-chips" role="group" aria-label="Quick category filters">' +
    '<button type="button" class="' + (!q ? 'active' : '') + '" data-action="overlay-cat:" aria-pressed="' + (!q) + '">Overview</button>' +
    chips(OVERLAY_QUICK_CATEGORIES.slice(0, 8)) + '</div>' +
    '<details class="overlay-cat-more"' + (more.some(([term]) => overlayCurrencyCategoryKey(term) === q) ? ' open' : '') +
    '><summary>More categories</summary><div class="overlay-cat-chips" role="group" aria-label="More currency categories">' +
    chips(more) + '</div></details>'
}

const BUILD_FILTERS: readonly OverlayBuildFilter[] = ['All', 'Passive', 'Gem', 'Gear']

const SLOT_ART: Partial<Record<GearVisualKind, string>> = {
  helmet: 'Felt Cap', body: 'Quilted Vest', gloves: 'Grim Gloves', boots: 'Rawhide Boots',
  amulet: 'Amber Amulet', ring: 'Iron Ring', belt: 'Linen Belt',
  sword: 'Commander Sword', shield: 'Splintered Tower Shield',
  'flask-life': 'Lesser Life Flask', 'flask-mana': 'Lesser Mana Flask', charm: 'Stone Charm', jewel: 'Ruby',
}

function overlayUpgradeGoalsCard(compasses: Record<string, BuildCompassSnapshot>) {
  const goals = readUpgradeGoals()
  if (!goals.length) return ''
  const cards = goals.slice(0, 4).map(goal => {
    const reqs = [...formatGoalRequirements(goal.requirements), ...formatBuildTargets(goal.buildTargets)].slice(0, 4)
    const savedCount = goal.savedCandidates?.length ?? 0
    const compass = compasses[goal.buildId]
    const equipped = (!goal.loadout || compass?.loadout === goal.loadout) && Array.isArray(compass?.equipment)
      ? compass.equipment.find(item => item?.slot === goal.slot) : undefined
    const slotArt = equipped ?? goal.savedCandidates?.[0] ?? { base: SLOT_ART[resolveGearVisualKind(undefined, goal.slot)], rarity: 'Normal' }
    return '<article class="overlay-goal-card">' +
      gearVisual(slotArt, goal.slot, 'md') +
      '<div class="overlay-goal-body"><div class="overlay-goal-head"><strong>' + e(goal.slot) + '</strong>' +
      '<span class="pill is-accent" data-no-poe-terms>' + e(amount(goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) + '</span></div>' +
      '<small>' + e([goal.buildName, goal.loadout ? 'Loadout: ' + goal.loadout : '', savedCount ? savedCount + (savedCount === 1 ? ' saved candidate' : ' saved candidates') : ''].filter(Boolean).join(' · ')) + '</small>' +
      (reqs.length ? '<div class="pill-row">' + reqs.map(line => '<span class="pill is-muted">' + e(line) + '</span>').join('') + '</div>' : '') +
      '<div class="overlay-goal-actions">' + action('Trade', 'overlay-goal-trade:' + encodeURIComponent(goal.id), 'external') +
      action('Planner', 'overlay-goal-planner', 'build') + '</div>' +
      '</div></article>'
  }).join('')
  return '<section class="panel peek overlay-build-list"><div class="overlay-build-list-head">' +
    eyebrow('Active Upgrade Goals') +
    '<button type="button" class="button overlay-mini-btn" data-action="overlay-page:builds">' + icon('build', 13) + 'Build Planner</button></div>' +
    '<div class="overlay-goal-list">' + cards + '</div></section>'
}

function formatCompassVital(value: number | undefined) {
  const size = Math.abs(value ?? 0)
  return fmt(value, size < 10 ? 2 : size < 1000 ? 1 : 0)
}

function overlayRunCompass(compass: BuildCompassSnapshot) {
  const description = ['Level ' + compass.level, compass.className, compass.ascendancy === 'None' ? '' : compass.ascendancy, compass.mainSkill]
    .filter(Boolean).join(' · ')
  const vitals = [
    ['DPS', compass.dps], ['Life', compass.life], ['ES', compass.es], ['EHP', compass.ehp],
    ['Spirit', compass.spiritFree, 'Unreserved Spirit'],
    ['Unspent pts', compass.unspentPassives + compass.unspentAscendancy,
      compass.unspentPassives + ' passive · ' + compass.unspentAscendancy + ' ascendancy'],
  ] as const
  const readiness = Array.isArray(compass.emptyCoreSlots) && compass.emptyCoreSlots.length
    ? hudDisclosure('build-readiness', 'Core gear',
      '<div class="pill-row">' + compass.emptyCoreSlots.map(slot => '<span class="pill is-muted">' + e(slot) + ' empty</span>').join('') + '</div>',
      compass.equippedCount + ' / ' + compass.totalCoreSlots + ' equipped')
    : ''
  return '<article class="panel peek overlay-build-hero overlay-run-compass" aria-label="Run Compass">' +
    '<div class="overlay-build-list-head">' + eyebrow('Run Compass') +
    '<span class="pill is-compact ' + (compass.dirty ? 'is-warn">Draft' : 'is-good">Saved') + '</span></div>' +
    '<div class="overlay-compass-title">' + (compass.mainSkill ? gemVisual(compass.mainSkill, false, 'md') : '') +
    '<div><h2>' + e(compass.name) + '</h2><p class="fine">' + e(description) + '</p>' +
    '<span class="fine overlay-compass-age">' + (compass.calculatedAt
      ? 'PoB2 calculated ' + e(formatRelativeAge(compass.calculatedAt))
      : 'Build updated ' + e(formatRelativeAge(compass.updatedAt))) + '</span></div></div>' +
    renderResistanceRingsSvg(compass.resistances, true, compass.uncappedResistances ?? {}) +
    '<div class="overlay-build-stats">' + vitals.map(([label, value, tip]) =>
      '<div' + (tip ? ' title="' + e(tip) + '"' : '') + '><span>' + e(label) + '</span><strong>' +
      e(formatCompassVital(value)) + '</strong></div>').join('') + '</div>' + readiness + '</article>'
}

function overlayCompassPriorities(compass: BuildCompassSnapshot) {
  const note = compass.noteExcerpt
    ? hudDisclosure('build-note', 'Pinned Build Note', '<p>' + e(compass.noteExcerpt) + '</p>')
    : ''
  const alerts = compass.alerts.slice(0, 4).map(alert =>
    '<li><button type="button" class="peek-check-btn" data-action="overlay-page:builds">' +
    '<span aria-hidden="true" class="overlay-priority-dot ' + e(alert.tone) + '"></span>' +
    '<span><b>' + e(alert.title) + '</b><small>' + e(alert.detail) + '</small></span>' + icon('chevron', 13) + '</button></li>').join('')
  return note + '<section class="panel peek overlay-build-list">' + eyebrow('Next Priorities') +
    (alerts ? '<ul class="overlay-check-list overlay-compass-priorities">' + alerts + '</ul>'
      : '<p class="fine">No priorities flagged in this calculation.</p>') + '</section>'
}

export function overlayBuild(saved: AppState, buildFilter: OverlayBuildFilter = 'All') {
  const compasses = readBuildCompassStore()
  const compass = compasses.byId[readPreferences().character] ?? compasses.byId[compasses.activeId]
  const plan = saved.build
  const goalsCard = overlayUpgradeGoalsCard(compasses.byId)
  const columns = (left: string, right: string) => '<div class="overlay-grid is-build"><div class="overlay-col overlay-build-left">' +
    left + (compass ? '' : goalsCard) + '</div><div class="overlay-col overlay-build-right">' + right + '</div></div>'
  const compassCard = compass ? overlayRunCompass(compass) : ''
  const priorities = compass ? overlayCompassPriorities(compass) + goalsCard : ''
  if (compass && !plan?.goals.length) return columns(compassCard, priorities)
  if (!plan && !goalsCard) {
    return '<div class="overlay-empty-stage">' +
      '<section class="overlay-card overlay-start-card"><div class="capture-sigil" aria-hidden="true">' + logo + '</div>' +
      '<span class="eyebrow">Build Compass</span><h2>No active upgrade goals or checkpoints</h2>' +
      '<p>Import a build or set a gear target to compare drops while mapping.</p>' +
      action('Open Build Planner', 'overlay-page:builds', 'build', true) + '</section></div>'
  }
  if (!plan) {
    return columns('', '<article class="panel peek overlay-build-hero">' + eyebrow('In-Game Reminder') +
      '<h2>Gear Targets</h2><p class="muted">Copy any drop in Path of Exile 2 and press your inspector hotkey to check it against your active upgrade goal and budget.</p>' +
      '<div class="actions controls">' + action('Open Build Planner', 'overlay-page:builds', 'build', true) +
      '</div></article>')
  }
  const total = plan.goals.length
  const done = plan.goals.filter(goal => goal.done).length
  const upcoming = plan.goals.filter(goal => !goal.done)
  const filtered = buildFilter === 'All' ? upcoming : upcoming.filter(goal => goal.category === buildFilter)
  const pct = total ? Math.round((done / total) * 100) : 0
  const left = compassCard || '<article class="panel peek overlay-build-hero">' +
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
    right = '<div class="panel peek overlay-build-list">' + eyebrow('Build Checkpoints') +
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
      eyebrow('Build Checkpoints') + filterChips + '</div>' + listHtml + '</section>'
  }
  return columns(left, priorities + right)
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
  return defaultSmartStats(extractTradeCandidates(item, tolerance).stats).map(stat => stat.id)
}

export function overlayMarketTools(
  item: Item,
  insight?: OverlayInsight,
  tune?: OverlayTradeTuneState,
  showTune = true,
): string {
  const opts = tune?.options ?? {}
  const tolerance: TradeTolerance = opts.tolerance ?? 'fair'
  const candidates = extractTradeCandidates(item, tolerance)
  const hasRangeFilters = candidates.stats.length > 0 || Boolean(candidates.dps) || Boolean(candidates.defense)
  const isTunable = showTune && item.rarity !== 'Currency' &&
    item.rarity !== 'Gem' &&
    !/^Uncut (?:Skill|Support|Spirit) Gem/i.test(item.name) &&
    !isMapItem(item) &&
    !item.flags.includes('Unidentified') && (
      hasRangeFilters ||
      (Boolean(candidates.base) && item.rarity !== 'Unique')
    )
  const tuneOpen = isTunable && Boolean(tune?.open)
  const selectedIds = new Set(opts.selectedIds ?? defaultSmartStats(candidates.stats).map(stat => stat.id))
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

  const summary = tradeCriteria(item).split('\n').filter(line => !line.startsWith('Note:'))
  return '<section class="overlay-card overlay-tools-card"><div class="overlay-card-label"><strong>' +
    icon('market', 14) + 'Trade criteria</strong>' +
    (isTunable
      ? '<button type="button" class="button overlay-tune-btn' + (tuneOpen ? ' active' : '') + '" data-action="overlay-tune-toggle" aria-pressed="' + tuneOpen + '" title="Tune smart trade filters">' + icon('settings', 12) + 'Tune</button>'
      : '') + '</div>' + (tuneOpen ? tunePanel :
      '<div class="criteria-summary">' + summary.map(line => {
        const sep = line.indexOf(': ')
        return sep > 0 && !line.startsWith('- ')
          ? '<div><span>' + e(line.slice(0, sep)) + '</span><strong>' + e(line.slice(sep + 2)) + '</strong></div>'
          : '<p>' + e(line.replace(/^- /, '')) + '</p>'
      }).join('') + '</div>') + '</section>'
}

/** Only active inside Lumina. Never intercept typing, game keys or modifier shortcuts. */
export function handleOverlayHelp(event: KeyboardEvent, host: HTMLElement) {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      (event.key !== '?' && event.key !== 'Escape')) return false
  const help = host.querySelector<HTMLElement>('#hud-keys')
  if (!help || !help.togglePopover) return false
  if (event.key === 'Escape' && !help.matches(':popover-open')) return false
  if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return false
  event.preventDefault()
  if (!event.repeat) help.togglePopover()
  return true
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
    '<div id="overlay-field-filters">' + overlayFieldFilterChips(fieldFilter, saved) + '</div></div>' +
    '<div class="search-field overlay-currency-search is-flush">' + icon('search', 15) +
    '<input id="overlay-field-query" type="search" maxlength="80" placeholder="Search boss, area, or reward…" aria-label="Filter Field Guide" value="' +
    e(fieldQuery) + '"><kbd class="search-kbd">/</kbd></div></div>' +
    '<div id="overlay-field-live" class="sr-only" aria-live="polite" aria-atomic="true"></div>' +
    '<div id="overlay-field-list" class="overlay-field-grid" data-scroll-key="overlay-field-list">' + overlayFieldGuides(zone, saved, fieldQuery, fieldFilter, Boolean(economy?.fieldShowAll)) + '</div></div>'

  const inspection = tab === 'item' ? itemInspection(text, saved, slot) : undefined

  const hasActiveSession = Boolean(saved.session && !saved.session.finishedAt)
  const pinnedCurrencies = economy?.pinnedCurrencies ?? []
  const recentCurrencies = economy?.recentCurrencies ?? []
  const convertTo = economy?.convertTo ?? ''
  const league = activeLeague(bundle)
  const currencies = () => {
    const modeToggle = showExternal
      ? '<div class="overlay-currency-modes" role="group" aria-label="Currency view">' +
        '<button type="button" class="chip' + (economy?.currencyMode === 'ninja' ? ' active' : '') + '" data-action="overlay-currency-mode:ninja" aria-pressed="' + (economy?.currencyMode === 'ninja') + '">PoE Ninja</button>' +
        '<button type="button" class="chip' + (economy?.currencyMode !== 'ninja' ? ' active' : '') + '" data-action="overlay-currency-mode:offline" aria-pressed="' + (economy?.currencyMode !== 'ninja') + '">Converter &amp; Offline</button>' +
        '</div>'
      : ''
    if (showExternal && economy?.currencyMode === 'ninja') {
      const copiedCurrency = parsed && (parsed.rarity === 'Currency' || currencySprite(parsed.name) !== undefined) ? parsed : undefined
      const copiedKey = copiedCurrency ? currencyKey(copiedCurrency.name) : ''
      const copiedQty = copiedCurrency ? sanitizeOverlayQty(economy?.quantity ?? itemQuantity(copiedCurrency)) : 1
      const quickHasCopied = Boolean(copiedKey && OVERLAY_NINJA_QUICK.some(orb => currencyKey(orb) === copiedKey))
      const selectedOrbKey = currencyKey(economy?.selected ?? '')
      const quickOrbButton = (orb: string, isCopied: boolean) => {
        const label = shortCurrencyName(orb) + (isCopied && copiedQty > 1 ? ' ×' + copiedQty : '')
        const tip = isCopied ? 'Jump to copied ' + orb + ' on PoE Ninja' : 'Open ' + orb + ' on PoE Ninja'
        const isActive = Boolean(selectedOrbKey && currencyKey(orb) === selectedOrbKey)
        return '<button type="button" class="button overlay-mini-btn' + (isActive ? ' active' : '') + ' overlay-ninja-orb' + (isCopied ? ' is-copied' : '') +
          '" data-action="overlay-ninja-pick:' + e(encodeURIComponent(orb)) + '" title="' + e(tip) + '" aria-pressed="' + isActive + '">' +
          orbBadge(orb) + '<span>' + e(label) + '</span></button>'
      }
      const quickJump = '<div class="overlay-ninja-quick" role="group" aria-label="Quick currency jump">' +
        (copiedCurrency && !quickHasCopied ? quickOrbButton(copiedCurrency.name, true) : '') +
        OVERLAY_NINJA_QUICK.map(orb => quickOrbButton(orb, currencyKey(orb) === copiedKey)).join('') +
        '</div>'
      return '<div class="overlay-currency-ninja">' +
        '<div class="overlay-ninja-bar">' + modeToggle + quickJump +
          '<div class="overlay-ninja-actions">' +
            '<button type="button" class="button overlay-mini-btn overlay-ninja-icon-btn" data-action="overlay-ninja-back" aria-label="Back on PoE Ninja" title="Back"><span class="overlay-ninja-back-icon">' + icon('arrow', 14) + '</span></button>' +
            '<button type="button" class="button overlay-mini-btn overlay-ninja-icon-btn" data-action="overlay-ninja-reload" aria-label="Reload PoE Ninja" title="Reload PoE Ninja (R)">' + icon('refresh', 14) + '</button>' +
            '<button type="button" class="button overlay-mini-btn" data-action="overlay-ninja-section:economy">Economy</button>' +
            '<button type="button" class="button overlay-mini-btn" data-action="overlay-ninja-section:menu">Site menu</button>' +
            '<button type="button" class="button overlay-mini-btn" data-action="overlay-ninja-focus" title="Focus PoE Ninja search (/)">' + icon('search', 14) + '<span>Search</span><kbd aria-hidden="true">/</kbd></button>' +
            '<button type="button" class="button overlay-mini-btn" data-action="overlay-ninja-external" title="Open in browser">' + icon('external', 14) + 'Browser</button>' +
          '</div></div>' +
        '<div id="overlay-economy-slot" class="overlay-economy-slot" aria-label="PoE Ninja economy" data-no-poe-terms>' +
          '<p id="overlay-economy-status" role="status">Loading poe.ninja…</p>' +
          '<div id="overlay-economy-fallback" class="overlay-economy-fallback" hidden>' +
            '<button type="button" class="button primary" data-action="overlay-ninja-external">' + icon('external', 14) + 'Open poe.ninja in browser</button>' +
            '<button type="button" class="button" data-action="overlay-currency-mode:offline">Switch to Converter &amp; Offline</button>' +
          '</div></div></div>'
    }
    const resolved = resolveOverlaySelection(activeQuery, economy?.selected ?? '', text, bundle)
    const leftCol = '<div class="overlay-col overlay-curr-left">' +
      '<div class="search-field overlay-currency-search is-flush">' + icon('search', 15) +
      '<input id="overlay-currency-query" type="search" maxlength="80" placeholder="Search currency, omen, essence, fragment…" aria-label="Search currency and market items" value="' +
      e(activeQuery) + '"><kbd class="search-kbd">/</kbd></div>' +
      '<div id="overlay-cat-chips">' + overlayCategoryChips(activeQuery) + '</div>' +
      '<div class="overlay-currency-directory" data-scroll-key="overlay-currency-directory">' +
      '<div id="overlay-currency-popular">' + (activeQuery.trim() ? '' : overlayCurrencyPopular(bundle, defaultCurrency, resolved.selected, pinnedCurrencies)) + '</div>' +
      '<div id="overlay-currency-recent">' + overlayRecentCurrencies(recentCurrencies, resolved.selected) + '</div>' +
      '<div id="overlay-currency-results">' + overlayCurrencyResults(activeQuery, bundle, defaultCurrency, resolved.selected, resolved.results) + '</div>' +
      '</div></div>'
    const rightCol = '<div class="overlay-col overlay-curr-right">' +
      '<div id="overlay-currency-defaults">' + overlayCurrencyDefaultPills(defaultCurrency, league, Boolean(bundle?.loading)) + '</div>' +
      '<div id="overlay-currency-card">' + overlayCurrencyCard(resolved.selected, qty, bundle, defaultCurrency, showExternal, hasActiveSession, pinnedCurrencies, convertTo, chartWindow, quickBag, economy?.convertFrom, economy?.convMenuOpen) + '</div>' +
      '</div>'
    return (modeToggle ? '<div class="overlay-currency-offline-wrap"><div class="overlay-ninja-bar">' + modeToggle + '</div>' : '') +
      '<div class="overlay-grid is-currency">' + leftCol + rightCol + '</div>' +
      (modeToggle ? '</div>' : '')
  }

  const captures = economy?.historyItems?.slice(0, 3) ?? []
  const itemView = () => {
    if (!inspection?.item) {
      return '<div class="overlay-empty-stage"><section class="overlay-card overlay-start-card" aria-labelledby="overlay-start-title">' +
        '<div class="capture-sigil" aria-hidden="true">' + logo + '</div>' +
        '<h2 id="overlay-start-title">Copy an item first</h2>' +
        '<ol class="overlay-capture-steps"><li><span>1</span><p>Hover an item in Path of Exile 2 and press <kbd>Ctrl+C</kbd>.</p></li>' +
        (saved.shortcut ? '<li><span>2</span><p>Press <kbd>' + e(saved.shortcut) + '</kbd> to inspect the copy.</p></li>'
          : '<li><span>2</span><p>Enable the item shortcut in Settings to inspect it.</p></li>') +
        '</ol><div class="overlay-capture-demo"><span>No item handy?</span>' +
        action('Try sample item', 'overlay-try-sample', 'sword') + '</div>' +
        (captures.length ? '<div class="capture-recent"><strong>Recent captures</strong>' +
          captures.map(row => '<button type="button" data-action="overlay-history-pick:' +
            e(encodeURIComponent(row.id)) + '">' + itemArtwork(row, 'sm') + '<span>' + e(row.name) + '</span>' +
            icon('arrow', 14) + '</button>').join('') + '</div>' : '') +
        '</section></div>'
    }
    const item = inspection.item
    const priceCheck = economy?.priceCheck
    const marketTools = priceCheck ? '' : '<div id="overlay-market-tools">' + overlayMarketTools(item, insight, tradeTune) + '</div>'
    const itemCopy = '<div class="hud-item-copy"><strong title="' + e(item.name) + '">' + e(item.name) +
      '</strong><small>' + e([item.base !== item.name ? item.base : undefined, item.rarity, item.itemClass].filter(Boolean).join(' · ')) + '</small></div>'
    const copiedDamage = priceCheck && item.weaponDps
      ? '<dl class="hud-item-damage" aria-label="Damage of the copied item">' + [
          [item.properties['Reload Time'] ? 'DPS before reload' : 'Copied DPS', item.weaponDps],
          ['Physical', item.physicalDps],
          ['Elemental', item.elementalDps],
          ['Chaos', item.chaosDps],
        ].filter(([, value]) => typeof value === 'number' && value > 0)
          .map(([label, value]) => '<div><dt>' + e(label) + '</dt><dd>' +
            e(Number(Number(value).toFixed(1))) + '</dd></div>').join('') + '</dl>'
      : ''
    const quickbar = '<div class="hud-compact-item">' + itemArtwork(item, priceCheck ? 'md' : 'sm') + itemCopy +
      '<button type="button" class="icon-button overlay-clear-capture" data-action="overlay-clear-item" aria-label="Clear captured item" title="Clear captured item">' +
      icon('close', 14) + '</button>' + copiedDamage + '</div><div class="overlay-item-quickbar" role="group" aria-label="Item actions">' +
      (priceCheck?.desktop ? '<button type="button" class="button primary overlay-quick-price" data-action="overlay-quick-price"' +
        ' aria-disabled="' + Boolean(priceCheck.loading || priceCheck.loadingMore) + '">' + icon('search', 13) +
        '<span class="overlay-quick-price-label">Price Check <kbd>P</kbd></span>' +
        '<span class="overlay-quick-price-loading">' + (priceCheck.loadingMore ? 'Loading…' : 'Searching…') + '</span></button>' +
        '<button type="button" class="button danger" data-action="ov-pc-cancel" data-overlay-quick-cancel' +
        (priceCheck.loading || priceCheck.loadingMore ? '' : ' hidden') + '>' + icon('close', 13) + 'Cancel [Esc]</button>' : '') +
      '<button type="button" class="button overlay-quick-trade" data-action="overlay-trade-search" title="Open PoE2 Trade (T)">' +
      icon('external', 13) + '<span>Trade</span><kbd aria-hidden="true">T</kbd></button>' +
      hudDisclosure('item-actions', 'More tools',
        '<div class="hud-secondary-actions">' + action('Open in Lumina [W]', 'overlay-workbench', 'sword') +
        action('Copy Criteria [C]', 'overlay-criteria', 'copy') +
        (priceCheck?.desktop && canHandOffPobItem(item)
          ? '<button type="button" class="button" data-action="overlay-compare-planner" title="Open this item as a read-only preview in Build Planner">Preview in PoB2</button>' : '') +
        (isComparableGear(item) && !item.flags.includes('Unidentified') ? action('Compare drops', 'overlay-compare-drops', 'compare') : '') + '</div>') +
      '</div>'
    const itemDetails = inspection.card
      ? priceCheck?.desktop ? hudDisclosure('item-details', 'Copied item details', inspection.card, '',
        typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 900px) and (min-height: 580px)').matches) : inspection.card
      : ''
    const leftCol = '<div class="overlay-col overlay-col-item" data-scroll-key="item-rail">' + quickbar + itemDetails +
      '<div id="overlay-price">' + overlayPrice(insight, item, bundle, defaultCurrency, hasActiveSession) + '</div>' +
      '<div id="overlay-catalog">' + overlayCatalog(item, insight) + '</div>'
    const priceCheckHtml = '<div id="overlay-price-check-status" class="sr-only" role="status" aria-atomic="true"></div>' +
      '<div id="overlay-price-check">' +
      (economy?.priceCheck ? renderPriceCheckPanel(economy.priceCheck) : '') +
      '</div>'
    const decisions = '<div class="overlay-item-decisions">' +
      '<div id="overlay-verdict">' + overlayVerdict(item, saved, slot, showExternal) + '</div>' +
      '<div id="overlay-goal-fit">' + overlayUpgradeGoalCard(item) + '</div>' +
      '<div id="overlay-risks">' + overlayMapRisks(item, saved) + '</div>' +
      '<div id="overlay-baseline">' + overlayBaselineSection(item, saved, slot) + '</div>' +
      '</div>'
    const moreDecisions = priceCheck?.desktop && !inspection.item.flags.includes('Unidentified') && isComparableGear(inspection.item)
      ? hudDisclosure('item-build-fit', 'Compare with equipped gear', decisions)
      : decisions
    const rightCol = '<div class="overlay-col overlay-col-decision">' + priceCheckHtml + marketTools + (priceCheck ? '' : decisions) + '</div>'
    return '<div class="overlay-grid is-item' + (priceCheck?.filtersOpen ? ' is-pc-editing' : '') + (priceCheck ? ' has-desk' : '') + '">' +
      leftCol + (priceCheck ? moreDecisions : '') + '</div>' + rightCol + '</div>'
  }

  const content = tab === 'currency' ? currencies() : tab === 'field' ? field() : tab === 'build'
    ? '<div id="overlay-build-content">' + overlayBuild(saved, buildFilter) + '</div>' : itemView()

  const footerActions = tab === 'currency' ? action('Open PoE Ninja', 'overlay-page:economy', 'arrow') :
    tab === 'field' ? action('Open Field Guide', 'overlay-page:guides', 'arrow') :
    tab === 'build' ? action('Open Build Planner', 'overlay-page:builds', 'arrow') :
    inspection?.item && league ? '<span class="overlay-status-pill">' + e('Market: ' + league) + '</span>' : ''

  const pinned = Boolean(economy?.pinned)
  const moved = Boolean(economy?.moved)
  const historyCount = economy?.historyCount ?? 0
  const historyOpen = Boolean(economy?.historyOpen)
  const historyItems = economy?.historyItems ?? []
  const isOverlayView = typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'overlay'
  const showPin = economy?.showPin ?? (typeof location === 'undefined' || isOverlayView)
  const canPrice = tab === 'item' && parsed && economy?.priceCheck?.desktop
  const hasHistory = historyCount > 1 || historyItems.some(item => !item.active)
  const hint = (keys: string, label: string) => '<span><kbd>' + e(keys) + '</kbd> ' + e(label) + '</span>'
  const keyTrigger = '<button type="button" class="icon-button hud-key-trigger" popovertarget="hud-keys" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">' +
    icon('keyboard', 16) + '</button>'
  const keySheet = '<section id="hud-keys" popover="auto" aria-label="Overlay shortcuts">' +
    '<header>' + icon('keyboard', 19) + '<strong>Overlay shortcuts</strong>' +
    '<button type="button" class="icon-button" aria-label="Close shortcuts" popovertarget="hud-keys" popovertargetaction="hide">' + icon('close') + '</button></header>' +
    '<div class="hud-key-grid"><div><h3>In Path of Exile 2</h3>' +
    hint('Ctrl+C', 'Copy hovered item') + (saved.shortcut ? hint(saved.shortcut, 'Inspect copy') : '') +
    (saved.economyShortcut ? hint(saved.economyShortcut, 'Open currency') : '') +
    '<h3>Overlay navigation</h3>' +
    tabs.map(t => hint(t.key, t.label)).join('') + '</div><div><h3>With overlay focus</h3>' +
    (canPrice ? hint('P', 'Check price') + hint('F', 'Toggle filters') + hint('E', 'Copy estimate') : '') +
    (tab === 'item' && parsed ? hint('T', 'Open Trade') + hint('C', 'Copy criteria') : '') +
    (tab === 'item' ? hint('Up / Down', 'Move between focused listings') + hint('Home / End', 'First or last listing') : '') +
    (tab === 'currency'
      ? showExternal && economy?.currencyMode === 'ninja'
        ? hint('/', 'Search poe.ninja') + hint('R', 'Reload poe.ninja')
        : hint('↑ ↓', 'Select currency') + hint('Home / End', 'Jump to first or last result') + hint('R', 'Refresh rates') + hint('C', 'Copy value')
      : '') +
    (tab === 'currency' && showExternal && economy?.currencyMode === 'ninja' ? '' : hint('/', tab === 'field' ? 'Find a guide' : 'Find currency')) +
    (parsed ? hint('W', 'Open item in Lumina') : '') + (showPin ? hint('L', 'Pin / Unpin') : '') +
    (hasHistory ? '<span><kbd>[</kbd><kbd>]</kbd> Browse captures</span>' : '') +
    hint('?', 'Toggle shortcuts') + hint('Esc', canPrice ? 'Cancel / Close' : 'Close') + '</div></div></section>'

  return '<div class="overlay-panel" data-panel="' + tab + '"><div class="overlay-chrome"><header class="overlay-topbar">' +
    '<div class="overlay-brand-wrap" data-overlay-drag="1" title="Drag to move · Double-click to center">' + logo + '<div class="overlay-brand"><strong>LUMINA</strong><small>PoE2</small></div></div>' +
    '<div class="overlay-tabs" role="group" aria-label="Overlay panels">' + tabs.map(link => '<button class="chip' + (tab === link.id ? ' active' : '') +
    '" data-action="overlay-tab:' + link.id + '" aria-pressed="' + (tab === link.id) + '"><kbd>' + link.key + '</kbd>' + icon(link.glyph, 16) + '<span>' + e(link.label) + '</span>' +
      (link.id === 'item' && tab !== 'item' ? '<span id="overlay-return-quote" hidden></span>' : '') + '</button>').join('') +
    '</div>' +
    '<div class="overlay-topbar-right">' +
    '<div id="overlay-history-wrap" class="overlay-history-wrap">' + overlayHistoryControl(historyCount, historyOpen, historyItems) + '</div>' +
    '<button id="overlay-center-btn" type="button" class="button overlay-mini-btn overlay-center-btn' + (moved ? '' : ' hidden') + '" data-action="overlay-center" title="Re-center overlay (double-click drag bar)">Center</button>' +
    (showPin
      ? '<button id="overlay-pin-btn" type="button" class="icon-button overlay-pin-btn' + (pinned ? ' active' : '') + '" aria-label="' + (pinned ? 'Unpin overlay' : 'Pin overlay over Path of Exile 2') + '" aria-pressed="' + pinned + '" data-action="overlay-pin-window" title="' + (pinned ? 'Unpin overlay (L)' : 'Pin overlay over Path of Exile 2 (L)') + '">' + icon('pin', 15) + '</button>'
      : '') +
    keyTrigger + '<button class="icon-button" aria-label="Open Settings" data-action="overlay-page:settings" title="Settings">' + icon('settings', 16) + '</button>' +
    '<button class="icon-button" aria-label="Close inspector" data-action="close-overlay" title="Close (Esc)">' + icon('close', 16) + '</button>' +
    '</div>' +
    '</header><div id="overlay-session-slot">' + overlaySessionBar(saved, defaultCurrency) + '</div></div>' +
    '<div class="overlay-scroll" data-scroll-key="overlay-workspace"><div class="overlay-frame">' + content + '</div></div>' +
    (zone || footerActions ? '<footer class="overlay-footer">' +
      (zone ? '<span class="hud-zone" title="' + e(zone) + '">' + icon('map', 14) + '<span>' + e(zone) + '</span></span>' : '') +
      '<div class="overlay-footer-actions">' + footerActions + '</div></footer>' : '') + keySheet + '</div>'

}

function guideCard(guide: Guide, claimed: boolean, pinned = false, inZone = false, characterName = 'this character') {
  const tracked = isTrackedReward(guide)
  const pills = [
    inZone ? '<span class="pill is-accent is-compact">Current area</span>' : '',
    pinned ? '<span class="pill is-accent is-compact">Pinned</span>' : '',
    tracked
      ? '<span class="pill is-compact ' + (claimed ? 'is-good' : 'is-warn') + '">' + (claimed ? 'Claimed' : 'Unclaimed') + '</span>'
      : guide.rewardKind === 'encounter'
        ? '<span class="pill is-muted is-compact">Encounter drop</span>'
        : '',
  ].filter(Boolean).join('')

  const rewardBlock = guide.reward
    ? '<div class="peek-reward-box">' +
        '<p class="peek-reward"><strong>' + e(guide.reward) + '</strong></p>' +
      '</div>'
    : '<p class="peek-what">' + e(guide.whatToDo) + '</p>'

  const claimLabel = guide.reward ?? guide.name
  const claimAction = claimed ? 'Claimed · Undo' : 'Mark claimed'
  const pinAction = pinned ? 'Pinned' : 'Pin'
  const claimBtn = tracked
    ? '<button type="button" class="button overlay-mini-btn ' + (claimed ? 'guide-claimed-btn' : 'primary') + '" data-action="overlay-check-guide:' +
      e(encodeURIComponent(guide.id)) + '" aria-pressed="' + claimed + '" aria-label="' +
      e(claimAction + ' · ' + claimLabel + ' for ' + characterName) + '">' +
      icon('check', 13) + claimAction + '</button>'
    : ''
  const pinBtn = '<button type="button" class="button overlay-mini-btn' + (pinned ? ' active' : '') + '" data-action="overlay-pin-guide:' +
    e(encodeURIComponent(guide.id)) + '" aria-pressed="' + pinned + '" aria-label="' + e(pinAction + ' · ' + guide.name) + '">' +
    icon('pin', 12) + pinAction + '</button>'

  const choiceHtml = guide.choices
    ? '<p class="peek-detail-note"><strong>' + (guide.choices.mode === 'swappable' ? 'Swappable choice: ' : 'Permanent choice: ') +
        '</strong>' + e(guide.choices.options.map(opt => opt.label).join(' · ')) + '</p>'
    : ''

  return '<article class="panel peek">' +
    '<div class="hud-guide-heading">' + eyebrow(guide.group + ' · ' + guide.zone) +
    (pills ? '<div class="pill-row">' + pills + '</div>' : '') + '</div>' +
    '<h2>' + e(guide.name) + '</h2>' +
    rewardBlock +
    '<div class="peek-guide-actions">' + claimBtn + pinBtn + '</div>' +
    hudDisclosure('guide:' + guide.id, 'Steps & cues', '<div class="overlay-field-details">' +
      '<p><strong>Where:</strong> ' + e(guide.whereToGo) + '</p>' +
      '<p><strong>Do:</strong> ' + e(guide.whatToDo) + '</p>' +
      (guide.claimStep ? '<p class="peek-claim-step"><strong>Claim:</strong> ' + e(guide.claimStep) + '</p>' : '') +
      choiceHtml +
      (guide.tips.length ? '<ul>' + guide.tips.slice(0, 2).map(tip => '<li>' + e(tip) + '</li>').join('') + '</ul>' : '') +
      (guide.caveat ? '<p class="peek-caveat"><strong>Watch out:</strong> ' + e(guide.caveat) + '</p>' : '') +
    '</div>') +
  '</article>'
}
