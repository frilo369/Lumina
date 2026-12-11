import { desktop, listenNative, native, type Inspection, type TradeLeague, type TradePriceCheckResult, type ZoneUpdate } from './native'
import { activeCampaign, addFirstBaseline, appendSessionEntries, readState, saveStateSnapshot, type AppState } from './state'
import { guides, isTrackedReward } from './guide'
import {
  copyOverlayCriteria,
  defaultSelectedStatIds,
  hideOverlayConverterMenu,
  overlayBody,
  overlayBuild,
  overlayCatalog,
  overlayCategoryChips,
  overlayConversionCopyText,
  overlayConversionReadout,
  overlayConverterPair,
  overlayCurrencyCard,
  overlayCurrencyDefaultPills,
  overlayCurrencyPopular,
  overlayCurrencyRatesHtml,
  overlayCurrencyResults,
  overlayFieldFilterChips,
  overlayFieldGuides,
  overlayFieldSummary,
  overlayHistoryControl,
  overlayItemCopyText,
  overlayItemLogPayload,
  overlayMapRisks,
  overlayMarketTools,
  overlayPrice,
  overlayQuickBagInner,
  overlayQuickBagLogPayload,
  overlayRecentCurrencies,
  overlaySessionBar,
  overlayUpgradeGoalCard,
  overlayValuationForLog,
  overlayValueCopyText,
  overlayVerdict,
  overlayBaselineSection,
  resolveOverlaySelection,
  sanitizeOverlayQty,
  switchOverlayBaseline,
  type OverlayBuildFilter,
  type OverlayCurrencyState,
  type OverlayFieldFilter,
  type OverlayInsight,
  type OverlayMarketData,
  type OverlayQuickBagState,
  type OverlayTab,
  type OverlayTradeTuneState,
} from './overlay'
import { decodePreferences, effectiveEconomySource, itemQuantity, readPreferences, replacePreferences, togglePinnedCurrency } from './intelligence'
import {
  applyPriceCheckDraftControl,
  buildPriceCheckDraft,
  buildSmartTradeSearch,
  buildUpgradeGoalTradeSearch,
  compilePriceCheckQuery,
  updatePriceCheckBound,
  updatePriceCheckCheckbox,
  type PriceCheckDraft,
  type TradeTolerance,
} from './trade-search'
import { analyzePriceCheck } from './price-check'
import { renderPriceCheckPanel, type PriceCheckViewModel } from './price-check-view'
import { SAMPLE_ITEM, type Item } from './items'
import { isTradeCurrency, type PriceHistoryWindow, type TradeCurrency } from './market-valuation'
import { currencyKey } from './currency-catalog'
import { notify } from './toast'
import { safeItem } from './ui'
import type { BaselineSlot } from './gear'
import {
  findSavedCandidate,
  readUpgradeGoals,
  removeCandidateFromGoal,
  saveCandidateToGoal,
  saveUpgradeGoals,
  upsertUpgradeGoal,
} from './upgrade-goal'
import { mapRiskRules } from './map-risk'

const root = document.querySelector<HTMLDivElement>('#app')!
let inspection: Inspection | null = null
let saved: AppState | undefined
let tab: OverlayTab = 'item'
// The tab Windows last heard about, so the economy hotkey can tell "switch to Currency" from "close".
let nativeTab: OverlayTab = 'item'

function syncNativeTab() {
  if (!desktop || nativeTab === tab) return
  nativeTab = tab
  void native.syncOverlayTab(tab).catch(() => undefined)
}
let insight: OverlayInsight | undefined
let pullSerial = 0
// Market loads are versioned apart from captures so a tab switch never discards an in-flight item lookup.
let marketSerial = 0
let comparisonSlot: BaselineSlot | undefined
let zone: ZoneUpdate = { revision: 0, name: null }
let marketBundle: OverlayMarketData | null | undefined
let marketBundleRequested = false
let currencyQuery = ''
let selectedCurrency = ''
let stackQty = 1
let defaultCurrency: TradeCurrency = readPreferences().defaultCurrency
let pinnedCurrencies: string[] = readPreferences().pinnedCurrencies
let recentCurrencies: string[] = []
let convertTo = ''
let convertFrom = ''
let convMenuOpen: NonNullable<OverlayCurrencyState['convMenuOpen']> = ''
let fieldQuery = ''
let fieldFilter: OverlayFieldFilter = 'all'
let fieldShowAll = false
let buildFilter: OverlayBuildFilter = 'All'
let chartWindow: PriceHistoryWindow = 7
let quickBag: OverlayQuickBagState = { open: false, items: [] }
let tradeTune: OverlayTradeTuneState = { open: false, options: {} }
let openedViaTab = false
let refreshingEconomy = false

let priceCheckSerial = 0
let priceCheckTimer: number | undefined
let priceCheckDraft: PriceCheckDraft | undefined
let priceCheckResult: (TradePriceCheckResult & { draft: PriceCheckDraft }) | null | undefined
let priceCheckLoading = false
let priceCheckLoadingMore = false
let priceCheckError = ''
let priceCheckDirty = false
let priceCheckLeaguePinned = false
let priceCheckLeagueMenuOpen = false
let priceCheckFiltersOpen = false
let priceCheckExpandedId = ''
let tradeLeagues: TradeLeague[] = []
let tradeLeaguesPromise: Promise<void> | undefined
let rateLimitCooldownUntil = 0
let cooldownTickTimer: number | undefined
let overlayPinned = false
let overlayMoved = false
let historyOpen = false
interface CapturedHistoryEntry {
  id: string
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
}
let recentCaptures: CapturedHistoryEntry[] = []

function historyViewItems() {
  const activeRaw = inspection?.text?.trim() ?? ''
  return recentCaptures.map(entry => ({
    id: entry.id,
    name: entry.name,
    base: entry.base,
    rarity: entry.rarity,
    itemClass: entry.itemClass,
    active: entry.raw.trim() === activeRaw,
  }))
}

function recordCapture(rawText: string) {
  const parsed = safeItem(rawText)
  if (!parsed) return
  const cleanRaw = rawText.trim()
  const entry: CapturedHistoryEntry = {
    id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7),
    raw: rawText,
    name: parsed.name,
    base: parsed.base,
    rarity: parsed.rarity,
    itemClass: parsed.itemClass,
  }
  recentCaptures = [entry, ...recentCaptures.filter(row => row.raw.trim() !== cleanRaw)].slice(0, 6)
}

const RECENT_KEY = 'lumina.overlay-recent.v1'
function loadRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 6) : []
  } catch { return [] }
}
function rememberRecent(name: string) {
  const clean = name.trim()
  if (!clean) return
  recentCurrencies = [clean, ...recentCurrencies.filter(entry => entry.toLowerCase() !== clean.toLowerCase())].slice(0, 6)
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recentCurrencies)) } catch { /* ignore */ }
}
recentCurrencies = loadRecent()

document.body.classList.add('overlay-mode')

function isOverlayTab(value: string): value is OverlayTab {
  return value === 'item' || value === 'currency' || value === 'field' || value === 'build'
}

function activeLeague() {
  return marketBundle?.league || readPreferences().league || ''
}

function resolveTradeLeague(): string {
  const prefLeague = readPreferences().league.trim()
  if (prefLeague && (!tradeLeagues.length || tradeLeagues.some(l => l.id === prefLeague))) return prefLeague
  const bundleLeague = marketBundle?.league?.trim()
  if (bundleLeague && (!tradeLeagues.length || tradeLeagues.some(l => l.id === bundleLeague))) return bundleLeague
  return tradeLeagues[0]?.id || prefLeague || bundleLeague || 'Standard'
}

function isAutoCheckableItem(item: Item): boolean {
  return !item.flags.includes('Unidentified') && item.rarity !== 'Quest'
}

function cooldownRemainingSecs(): number {
  if (rateLimitCooldownUntil <= Date.now()) return 0
  return Math.max(1, Math.ceil((rateLimitCooldownUntil - Date.now()) / 1000))
}

function scheduleCooldownTick(secs: number) {
  if (secs <= 0) return
  rateLimitCooldownUntil = Math.max(rateLimitCooldownUntil, Date.now() + secs * 1000)
  if (cooldownTickTimer !== undefined) return
  cooldownTickTimer = window.setInterval(() => {
    const left = cooldownRemainingSecs()
    const el = document.querySelector<HTMLElement>('[data-pc-cooldown-text]')
    if (left > 0 && el) {
      el.textContent = left + 's'
      return
    }
    const ae = document.activeElement
    const editingPc = ae instanceof HTMLInputElement && ae.dataset.pcPrefix === 'ov-pc'
    if (!editingPc) {
      refreshPriceCheckDom()
    } else if (left <= 0 && el) {
      el.closest('.pc-banner')?.remove()
    }
    if (left <= 0) {
      window.clearInterval(cooldownTickTimer)
      cooldownTickTimer = undefined
    }
  }, 1000)
}

function buildOverlayPriceCheckVm(): PriceCheckViewModel | undefined {
  if (!priceCheckDraft) return undefined
  return {
    prefix: 'ov-pc',
    mode: 'compact',
    draft: priceCheckDraft,
    result: priceCheckResult,
    resultDraft: priceCheckResult?.draft,
    leagues: tradeLeagues,
    loading: priceCheckLoading,
    loadingMore: priceCheckLoadingMore,
    error: priceCheckError,
    dirty: priceCheckDirty,
    filtersOpen: priceCheckFiltersOpen,
    expandedListingId: priceCheckExpandedId || undefined,
    cooldownRemainingSecs: cooldownRemainingSecs(),
    autoCheck: readPreferences().autoPriceCheck,
    leagueMenuOpen: priceCheckLeagueMenuOpen,
    desktop,
    hasActiveSession: Boolean(saved?.session && !saved.session.finishedAt),
    bundle: desktop ? marketBundle : null,
    defaultCurrency,
  }
}

function refreshPriceCheckDom() {
  if (tab !== 'item') return
  const quick = root.querySelector<HTMLButtonElement>('[data-action="overlay-quick-price"]')
  const quickCancel = root.querySelector<HTMLButtonElement>('[data-overlay-quick-cancel]')
  if (quick) {
    quick.disabled = priceCheckLoading || priceCheckLoadingMore
    const label = quick.querySelector('.overlay-quick-price-loading')
    if (label) label.textContent = priceCheckLoadingMore ? 'Loading…' : 'Searching…'
  }
  if (quickCancel) quickCancel.hidden = !(priceCheckLoading || priceCheckLoadingMore)
  root.querySelector('.overlay-grid.is-item')?.classList.toggle('is-pc-editing', Boolean(priceCheckDraft && priceCheckFiltersOpen))
  const host = document.getElementById('overlay-price-check')
  if (!host) return
  const vm = buildOverlayPriceCheckVm()
  const scrolls = new Map<string, { top: number; left: number }>()
  host.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach(el => {
    const k = el.dataset.scrollKey
    if (k) scrolls.set(k, { top: el.scrollTop, left: el.scrollLeft })
  })
  const openDetails = new Set<string>()
  host.querySelectorAll<HTMLDetailsElement>('[data-details-key]').forEach(el => {
    const k = el.dataset.detailsKey
    if (k && el.open) openDetails.add(k)
  })
  const ae = document.activeElement
  const focusKey = isEditableTarget(ae) && host.contains(ae) ? (ae.dataset.focusKey || ae.id) : ''
  const isTextSel = ae instanceof HTMLInputElement && (ae.type === 'text' || ae.type === 'search')
  const selStart = isTextSel ? ae.selectionStart : null
  const selEnd = isTextSel ? ae.selectionEnd : null

  host.innerHTML = vm ? renderPriceCheckPanel(vm) : ''

  openDetails.forEach(k => {
    const el = host.querySelector<HTMLDetailsElement>('[data-details-key="' + CSS.escape(k) + '"]')
    if (el) el.open = true
  })
  scrolls.forEach((pos, k) => {
    const el = host.querySelector<HTMLElement>('[data-scroll-key="' + CSS.escape(k) + '"]')
    if (el) {
      el.scrollTop = pos.top
      el.scrollLeft = pos.left
    }
  })
  if (focusKey) {
    const target = host.querySelector<HTMLElement>('[data-focus-key="' + CSS.escape(focusKey) + '"]') ??
      document.getElementById(focusKey)
    if (isEditableTarget(target)) {
      target.focus({ preventScroll: true })
      if (isTextSel && target instanceof HTMLInputElement && selStart !== null && selEnd !== null) {
        try { target.setSelectionRange(selStart, selEnd) } catch { /* ignore */ }
      }
    }
  }
}

function stopOverlayPriceCheck() {
  ++priceCheckSerial
  if (priceCheckTimer !== undefined) window.clearTimeout(priceCheckTimer)
  priceCheckTimer = undefined
  priceCheckLoading = false
  priceCheckLoadingMore = false
  priceCheckLeagueMenuOpen = false
  priceCheckError = ''
}

function cancelOverlayPriceCheck() {
  stopOverlayPriceCheck()
  refreshPriceCheckDom()
  if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-quick-price"]')?.focus({ preventScroll: true })
  notify('Price check cancelled.')
}

function ensureTradeLeagues(): Promise<void> {
  if (!desktop || tradeLeagues.length) return Promise.resolve()
  if (tradeLeaguesPromise) return tradeLeaguesPromise
  tradeLeaguesPromise = native.tradeLeagues()
    .then(list => {
      if (Array.isArray(list) && list.length) {
        tradeLeagues = list
        if (priceCheckDraft && !priceCheckDirty && !priceCheckLeaguePinned && priceCheckResult === undefined) {
          priceCheckDraft = { ...priceCheckDraft, league: resolveTradeLeague() }
        }
        refreshPriceCheckDom()
      }
    })
    .catch(() => undefined)
    .finally(() => { tradeLeaguesPromise = undefined })
  return tradeLeaguesPromise
}

async function runOverlayPriceCheck(force = false) {
  if (!desktop || !priceCheckDraft || priceCheckLoading || priceCheckLoadingMore) return
  const left = cooldownRemainingSecs()
  if (left > 0) {
    refreshPriceCheckDom()
    return
  }
  const serial = ++priceCheckSerial
  const captureSerial = pullSerial
  priceCheckLoading = true
  priceCheckLoadingMore = false
  priceCheckError = ''
  refreshPriceCheckDom()
  if (!tradeLeagues.length && !priceCheckLeaguePinned && !readPreferences().league.trim() && priceCheckDraft.league === 'Standard') {
    await Promise.race([ensureTradeLeagues(), new Promise<void>(resolve => window.setTimeout(resolve, 1000))])
    if (serial !== priceCheckSerial || captureSerial !== pullSerial || !priceCheckDraft) return
  }
  const draftSnapshot = priceCheckDraft
  const compiled = compilePriceCheckQuery(draftSnapshot)
  try {
    const res = await native.tradePriceCheck(draftSnapshot.league, compiled.payload, 10, force)
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoading = false
    if (res.rate_limited_secs && res.rate_limited_secs > 0) {
      scheduleCooldownTick(res.rate_limited_secs)
    } else {
      priceCheckResult = { ...res, draft: draftSnapshot }
      priceCheckExpandedId = ''
      priceCheckDirty = priceCheckDraft !== draftSnapshot
      if (priceCheckFiltersOpen && res.listings.length > 0) {
        priceCheckFiltersOpen = false
      }
    }
    if (res.rate_limit.cooldown_secs > 0) scheduleCooldownTick(res.rate_limit.cooldown_secs)
  } catch (err) {
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoading = false
    priceCheckError = err instanceof Error ? err.message : String(err)
  }
  refreshPriceCheckDom()
}

async function loadMoreOverlayListings() {
  if (!desktop || !priceCheckResult || !priceCheckResult.more_ids.length || priceCheckLoading || priceCheckLoadingMore) return
  const left = cooldownRemainingSecs()
  if (left > 0) {
    refreshPriceCheckDom()
    return
  }
  const serial = priceCheckSerial
  const captureSerial = pullSerial
  const batch = priceCheckResult.more_ids.slice(0, 10)
  const remaining = priceCheckResult.more_ids.slice(10)
  priceCheckLoadingMore = true
  refreshPriceCheckDom()
  try {
    const more = await native.tradeFetchMore(priceCheckResult.league, priceCheckResult.query_id, batch)
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoadingMore = false
    if (more.rate_limited_secs && more.rate_limited_secs > 0) {
      scheduleCooldownTick(more.rate_limited_secs)
    } else if (priceCheckResult) {
      priceCheckResult = {
        ...priceCheckResult,
        listings: [...priceCheckResult.listings, ...more.listings],
        more_ids: remaining,
        rate_limit: more.rate_limit,
      }
    }
    if (more.rate_limit.cooldown_secs > 0) scheduleCooldownTick(more.rate_limit.cooldown_secs)
  } catch (err) {
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoadingMore = false
    notify(err instanceof Error ? err.message : String(err))
  }
  refreshPriceCheckDom()
}

function render() {
  if (tab !== 'currency') convMenuOpen = ''
  root.innerHTML = overlayBody(
    inspection?.text ?? null,
    tab,
    zone.name,
    saved,
    insight,
    comparisonSlot,
    null,
    currencyQuery,
    fieldQuery,
    {
      query: currencyQuery,
      selected: selectedCurrency,
      quantity: stackQty,
      defaultCurrency,
      pinnedCurrencies,
      recentCurrencies,
      convertTo,
      convertFrom,
      convMenuOpen,
      bundle: desktop ? marketBundle : null,
      showExternal: desktop,
      chartWindow,
      quickBag,
      tradeTune,
      priceCheck: buildOverlayPriceCheckVm(),
      fieldFilter,
      fieldShowAll,
      buildFilter,
      pinned: overlayPinned,
      moved: overlayMoved,
      historyCount: recentCaptures.length,
      historyOpen,
      historyItems: historyViewItems(),
    },
  )
}

function refreshMarketToolsDom() {
  if (tab !== 'item') return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  const host = document.getElementById('overlay-market-tools')
  if (host && parsed) host.innerHTML = overlayMarketTools(parsed, insight, tradeTune, !priceCheckDraft)
}

function refreshItemComparisonDom() {
  if (tab !== 'item' || !saved) return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  if (!parsed) return
  const verdict = document.getElementById('overlay-verdict')
  if (verdict) verdict.innerHTML = overlayVerdict(parsed, saved, comparisonSlot)
  const baseline = document.getElementById('overlay-baseline')
  if (baseline) baseline.innerHTML = overlayBaselineSection(parsed, saved, comparisonSlot)
  const risks = document.getElementById('overlay-risks')
  if (risks) risks.innerHTML = overlayMapRisks(parsed, saved)
}

function refreshGoalFitDom() {
  if (tab !== 'item') return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  const host = document.getElementById('overlay-goal-fit')
  if (host) host.innerHTML = parsed ? overlayUpgradeGoalCard(parsed) : ''
}

function refreshHistoryMenuDom() {
  const wrap = document.getElementById('overlay-history-wrap')
  if (wrap) wrap.innerHTML = overlayHistoryControl(recentCaptures.length, historyOpen, historyViewItems())
}

function syncPinButtonDom() {
  const btn = document.getElementById('overlay-pin-btn') as HTMLButtonElement | null
  if (!btn) return
  btn.classList.toggle('active', overlayPinned)
  btn.setAttribute('aria-pressed', String(overlayPinned))
  btn.setAttribute('aria-label', overlayPinned ? 'Unpin overlay' : 'Pin overlay over Path of Exile 2')
  btn.title = overlayPinned ? 'Unpin overlay (L)' : 'Pin overlay over Path of Exile 2 (L)'
}

function selectOverlayItem(text: string, sample = false) {
  const serial = ++pullSerial
  stopOverlayPriceCheck()
  historyOpen = false
  inspection = {
    id: inspection?.id ?? 0,
    text,
    zone,
  }
  insight = undefined
  comparisonSlot = undefined
  priceCheckDraft = undefined
  priceCheckResult = undefined
  priceCheckDirty = false
  priceCheckLeaguePinned = false
  priceCheckLeagueMenuOpen = false
  const parsed = safeItem(text)
  priceCheckFiltersOpen = false
  priceCheckExpandedId = ''
  tab = 'item'
  syncNativeTab()
  saved = readState()
  const latestPrefs = readPreferences()
  defaultCurrency = latestPrefs.defaultCurrency
  pinnedCurrencies = latestPrefs.pinnedCurrencies
  stackQty = parsed ? itemQuantity(parsed) : 1
  if (parsed && isAutoCheckableItem(parsed)) {
    priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
  }
  render()
  if (sample) return
  if (parsed && isAutoCheckableItem(parsed)) {
    ensureTradeLeagues()
  }
  void import('./item-insight')
    .then(({ loadItem }) => loadItem(text, readPreferences()))
    .then(result => {
      if (serial !== pullSerial || !result) return
      insight = result
      if (tab === 'item') {
        refreshItemPriceDom()
        const catalog = document.getElementById('overlay-catalog')
        if (catalog && parsed) catalog.innerHTML = overlayCatalog(parsed, insight)
        refreshMarketToolsDom()
      }
    })
    .catch(() => undefined)
}

function focusCurrencySearch(selectText = false) {
  const input = document.getElementById('overlay-currency-query') as HTMLInputElement | null
  if (!input) return
  input.focus({ preventScroll: true })
  if (selectText) input.select()
}

function refreshItemPriceDom() {
  if (tab !== 'item') return
  const price = document.getElementById('overlay-price')
  if (!price) return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  const hasSession = Boolean(saved?.session && !saved.session.finishedAt)
  price.innerHTML = overlayPrice(insight, parsed, desktop ? marketBundle : null, defaultCurrency, hasSession)
}

function refreshCurrencyDom(updateCard = true) {
  if (tab !== 'currency') return
  const bundle = desktop ? marketBundle : null
  const resolved = resolveOverlaySelection(currencyQuery, selectedCurrency, inspection?.text ?? null, bundle)
  selectedCurrency = resolved.selected

  const defaults = document.getElementById('overlay-currency-defaults')
  if (defaults) defaults.innerHTML = overlayCurrencyDefaultPills(defaultCurrency, activeLeague(), Boolean(marketBundle?.loading || refreshingEconomy))

  const cats = document.getElementById('overlay-cat-chips')
  if (cats) cats.innerHTML = overlayCategoryChips(currencyQuery)

  const popular = document.getElementById('overlay-currency-popular')
  if (popular) popular.innerHTML = currencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, defaultCurrency, selectedCurrency, pinnedCurrencies)

  const results = document.getElementById('overlay-currency-results')
  if (results) results.innerHTML = overlayCurrencyResults(currencyQuery, bundle, defaultCurrency, selectedCurrency, resolved.results)

  const recent = document.getElementById('overlay-currency-recent')
  if (recent) recent.innerHTML = overlayRecentCurrencies(recentCurrencies, selectedCurrency)

  if (!updateCard) return
  const stackFocused = document.activeElement?.id === 'overlay-stack-qty'
  if (stackFocused) {
    const rates = document.getElementById('overlay-currency-rates')
    if (rates && selectedCurrency) rates.innerHTML = overlayCurrencyRatesHtml(selectedCurrency, stackQty, bundle, defaultCurrency)
    updateConversionReadout()
    return
  }
  const card = document.getElementById('overlay-currency-card')
  const hasSession = Boolean(saved?.session && !saved.session.finishedAt)
  if (card) card.innerHTML = overlayCurrencyCard(selectedCurrency, stackQty, bundle, defaultCurrency, desktop, hasSession, pinnedCurrencies, convertTo, chartWindow, quickBag, convertFrom, convMenuOpen)
}

function closeConverterMenu() {
  if (!convMenuOpen) return
  convMenuOpen = ''
  hideOverlayConverterMenu(root)
}

function updateConversionReadout() {
  const bagEl = document.getElementById('overlay-quick-bag')
  if (bagEl && quickBag.open) {
    const hasSession = Boolean(saved?.session && !saved.session.finishedAt)
    bagEl.innerHTML = overlayQuickBagInner(currentSelectedCurrency(), stackQty, desktop ? marketBundle : null, defaultCurrency, hasSession, quickBag.items)
  }
  const readout = document.getElementById('overlay-conv-readout')
  const pair = overlayConverterPair(root)
  if (readout && pair) readout.innerHTML = overlayConversionReadout(pair.from, pair.to, stackQty, desktop ? marketBundle : null)
}

function mutateSaved(update: (latest: AppState) => boolean): boolean {
  const latest = readState()
  if (!update(latest)) return false
  try {
    saveStateSnapshot(latest)
  } catch {
    notify('Windows could not save Lumina’s local data.')
    return false
  }
  saved = latest
  const slot = document.getElementById('overlay-session-slot')
  if (slot) slot.innerHTML = overlaySessionBar(latest, defaultCurrency)
  return true
}

function currentSelectedCurrency() {
  if (selectedCurrency) return selectedCurrency
  const resolved = resolveOverlaySelection(currencyQuery, selectedCurrency, inspection?.text ?? null, desktop ? marketBundle : null)
  selectedCurrency = resolved.selected
  return selectedCurrency
}

function syncStackButtons() {
  root.querySelectorAll<HTMLButtonElement>('[data-action^="overlay-stack:"]').forEach(button => {
    const active = button.dataset.action === 'overlay-stack:' + stackQty
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
  })
}

async function refreshEconomyOnline(force = false) {
  if (!desktop || refreshingEconomy) return
  refreshingEconomy = true
  const serial = ++marketSerial
  const prefs = readPreferences()
  if (marketBundle) marketBundle = { ...marketBundle, loading: true }
  refreshCurrencyDom(false)
  try {
    const bundle = await native.refreshOverlayEconomy(effectiveEconomySource(prefs.proxy), prefs.league || undefined, force)
    if (serial !== marketSerial) return
    marketBundle = {
      market: bundle?.market ?? null,
      snapshots: Array.isArray(bundle?.snapshots) ? bundle.snapshots : [],
      league: bundle?.league || prefs.league || '',
      loading: false,
    }
    if (bundle?.league && !prefs.league) {
      prefs.league = bundle.league
      try { replacePreferences(prefs) } catch { /* ignore */ }
    }
    if (bundle?.warning) notify(bundle.warning)
    else if (force) notify('poe.ninja prices refreshed.', true)
  } catch (error) {
    if (serial !== marketSerial) return
    if (marketBundle) marketBundle = { ...marketBundle, loading: false }
    if (force) notify(String(error))
  } finally {
    refreshingEconomy = false
    if (marketBundle?.loading) marketBundle = { ...marketBundle, loading: false }
    if (serial === marketSerial) {
      refreshCurrencyDom()
      refreshItemPriceDom()
      refreshPriceCheckDom()
    }
  }
}

async function loadMarketBundle(force = false) {
  if (!desktop) return
  if (marketBundleRequested && !force) return
  marketBundleRequested = true
  const serial = ++marketSerial
  const prefs = readPreferences()
  defaultCurrency = prefs.defaultCurrency
  pinnedCurrencies = prefs.pinnedCurrencies
  const source = effectiveEconomySource(prefs.proxy)
  if (!marketBundle) {
    marketBundle = { market: null, snapshots: [], league: prefs.league || '', loading: true }
  }
  try {
    const bundle = await native.overlayMarketBundle(source, prefs.league || undefined)
    if (serial !== marketSerial) return
    const snaps = Array.isArray(bundle?.snapshots) ? bundle.snapshots : []
    marketBundle = {
      market: bundle?.market ?? null,
      snapshots: snaps,
      league: bundle?.league || prefs.league || '',
      loading: false,
    }
    if (!snaps.length && !prefs.proxy) {
      void refreshEconomyOnline(false)
    }
  } catch {
    if (serial !== marketSerial) return
    marketBundle = { market: null, snapshots: [], league: prefs.league || '', loading: false }
  }
  refreshCurrencyDom()
  refreshItemPriceDom()
  refreshPriceCheckDom()
  const slot = document.getElementById('overlay-session-slot')
  if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
}

function openTab(next: OverlayTab) {
  historyOpen = false
  closeConverterMenu()
  if (tab === next && (inspection || openedViaTab) && root.firstElementChild) {
    refreshHistoryMenuDom()
    if (next === 'item') {
      const parsed = inspection?.text ? safeItem(inspection.text) : undefined
      if (parsed && isAutoCheckableItem(parsed) && !priceCheckDraft) {
        priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
        ensureTradeLeagues()
      }
    } else if (next === 'currency' && !marketBundleRequested) {
      void loadMarketBundle()
    }
    return
  }
  openedViaTab = true
  saved = readState()
  const latestPrefs = readPreferences()
  defaultCurrency = latestPrefs.defaultCurrency
  pinnedCurrencies = latestPrefs.pinnedCurrencies
  if (isEditableTarget(document.activeElement)) releaseInputFocus(document.activeElement)
  tab = next
  nativeTab = next
  if (next === 'item') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (parsed && isAutoCheckableItem(parsed) && !priceCheckDraft) {
      priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
      ensureTradeLeagues()
    }
  } else if (next === 'currency') {
    currencyQuery = ''
    selectedCurrency = ''
    convertTo = ''
    convertFrom = ''
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    stackQty = parsed ? itemQuantity(parsed) : 1
  }
  marketBundleRequested = false
  render()
  if (next === 'item') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (parsed && isAutoCheckableItem(parsed) && !priceCheckDraft) {
      priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
      ensureTradeLeagues()
    }
  }
  void loadMarketBundle(true)
}

async function pull() {
  const serial = ++pullSerial
  const capture = await native.readInspection()
  if (serial !== pullSerial) return
  stopOverlayPriceCheck()
  inspection = capture
  insight = undefined
  comparisonSlot = undefined
  marketBundleRequested = false
  currencyQuery = ''
  selectedCurrency = ''
  convertTo = ''
  convertFrom = ''
  convMenuOpen = ''
  fieldQuery = ''
  fieldFilter = 'all'
  fieldShowAll = false
  tradeTune = { open: false, options: {} }
  priceCheckDraft = undefined
  priceCheckResult = undefined
  priceCheckDirty = false
  priceCheckLeaguePinned = false
  priceCheckLeagueMenuOpen = false
  priceCheckFiltersOpen = false
  priceCheckExpandedId = ''
  historyOpen = false
  if (!capture) {
    openedViaTab = false
    overlayPinned = false
    saved = undefined
    ++marketSerial
    marketBundle = undefined
    root.replaceChildren()
    return
  }
  if (capture.text) recordCapture(capture.text)
  const requestedTab = (capture as Inspection & { tab?: string | null }).tab
  const initialTab: OverlayTab = typeof requestedTab === 'string' && isOverlayTab(requestedTab) ? requestedTab : 'item'
  openedViaTab = initialTab !== 'item'
  if (capture.zone.revision > zone.revision) zone = capture.zone
  const parsed = capture.text ? safeItem(capture.text) : undefined
  stackQty = parsed ? itemQuantity(parsed) : 1
  tab = initialTab
  nativeTab = initialTab
  saved = readState()
  const latestPrefs = readPreferences()
  defaultCurrency = latestPrefs.defaultCurrency
  pinnedCurrencies = latestPrefs.pinnedCurrencies
  if (parsed && isAutoCheckableItem(parsed)) {
    priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
  }
  render()
  await native.showInspection(capture.id)
  if (serial !== pullSerial) return
  void loadMarketBundle(true)
  if (tab === 'item' && parsed && isAutoCheckableItem(parsed)) {
    ensureTradeLeagues()
    if (desktop && latestPrefs.autoPriceCheck) {
      priceCheckTimer = window.setTimeout(() => {
        priceCheckTimer = undefined
        if (serial === pullSerial && tab === 'item') void runOverlayPriceCheck(false)
      }, 220)
    }
  }
  if (!capture.text) return
  const { loadItem } = await import('./item-insight')
  if (serial !== pullSerial) return
  const result = await loadItem(capture.text, readPreferences())
  if (serial !== pullSerial || !result) return
  insight = result
  if (tab === 'item') {
    refreshItemPriceDom()
    const catalog = document.getElementById('overlay-catalog')
    if (catalog && parsed) catalog.innerHTML = overlayCatalog(parsed, insight)
    refreshMarketToolsDom()
  }
}

function setDefaultCurrency(next: TradeCurrency) {
  defaultCurrency = next
  try {
    const latest = readPreferences()
    latest.defaultCurrency = next
    replacePreferences(latest)
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Windows could not save Lumina’s settings.')
  }
  refreshCurrencyDom()
  refreshItemPriceDom()
  refreshPriceCheckDom()
  const slot = document.getElementById('overlay-session-slot')
  if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
}

function act(name: string) {
  const colon = name.indexOf(':')
  const action = colon >= 0 ? name.slice(0, colon) : name
  const target = colon >= 0 ? name.slice(colon + 1) : ''

  if (action === 'overlay-pin-window') {
    const nextPinned = !overlayPinned
    overlayPinned = nextPinned
    syncPinButtonDom()
    if (desktop) {
      void native.setOverlayPinned(nextPinned)
        .then(actual => {
          overlayPinned = actual
          syncPinButtonDom()
        })
        .catch(() => undefined)
    }
    notify(nextPinned ? 'Overlay pinned over Path of Exile 2.' : 'Overlay unpinned.', true)
    return
  }
  if (action === 'overlay-center') {
    overlayMoved = false
    document.getElementById('overlay-center-btn')?.classList.add('hidden')
    if (desktop) void native.resetOverlayPosition().catch(() => undefined)
    notify('Overlay centered.', true)
    return
  }
  if (action === 'overlay-history-toggle') {
    historyOpen = !historyOpen
    refreshHistoryMenuDom()
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-history-toggle"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-history-pick') {
    const id = decodeURIComponent(target)
    const entry = recentCaptures.find(row => row.id === id)
    if (entry) selectOverlayItem(entry.raw)
    return
  }
  if (action === 'overlay-try-sample') return selectOverlayItem(SAMPLE_ITEM, true)
  if (action === 'overlay-quick-price') return runOverlayPriceCheck(Boolean(priceCheckResult))
  if (action === 'overlay-save-baseline') {
    const item = inspection?.text ? safeItem(inspection.text) : undefined
    if (!item) return
    const didSave = mutateSaved(latest => addFirstBaseline(latest, item, comparisonSlot))
    if (!didSave) saved = readState()
    refreshItemComparisonDom()
    if (didSave) notify('Saved ' + item.name + ' as your baseline.', true)
    return
  }
  if (action === 'overlay-goal-trade') {
    const goal = readUpgradeGoals().find(entry => entry.id === decodeURIComponent(target))
    if (!goal) return
    const search = buildUpgradeGoalTradeSearch(goal, activeLeague())
    return desktop ? Promise.resolve(native.reference(search.url)).then(() => native.dismiss()) : native.reference(search.url)
  }
  if (action === 'overlay-ignore-risk' || action === 'overlay-unignore-risk') {
    const id = decodeURIComponent(target)
    const rule = mapRiskRules.find(r => r.id === id)
    if (!id) return
    const ignoreNow = action === 'overlay-ignore-risk'
    const ok = mutateSaved(latest => {
      const exists = latest.ignoredMapRisks.includes(id)
      if (ignoreNow && exists) return false
      if (!ignoreNow && !exists) return false
      latest.ignoredMapRisks = ignoreNow
        ? [...latest.ignoredMapRisks, id]
        : latest.ignoredMapRisks.filter(entry => entry !== id)
      return true
    })
    if (ok) {
      refreshItemComparisonDom()
      notify((ignoreNow ? 'Ignored risk: ' : 'Restored risk: ') + (rule?.shortLabel ?? id), true)
      if (!desktop) root.querySelector<HTMLButtonElement>('#overlay-risks button')?.focus({ preventScroll: true })
    }
    return
  }
  if (action === 'overlay-save-goal') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (!parsed) return
    const goalId = decodeURIComponent(target)
    const goals = readUpgradeGoals()
    const goal = goals.find(g => g.id === goalId)
    if (!goal) return
    const existing = findSavedCandidate(goal, parsed.raw)
    const nextGoal = existing
      ? removeCandidateFromGoal(goal, existing.id)
      : saveCandidateToGoal(goal, {
          id: 'cand-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          raw: parsed.raw,
          name: parsed.name,
          ...(parsed.base ? { base: parsed.base } : {}),
          rarity: parsed.rarity,
          itemClass: parsed.itemClass,
          savedAt: Date.now(),
        })
    if (!saveUpgradeGoals(upsertUpgradeGoal(goals, nextGoal))) {
      notify('Windows could not save Lumina’s upgrade goal.')
      return
    }
    refreshGoalFitDom()
    notify(existing ? 'Removed item from ' + goal.slot + ' goal.' : 'Saved item to ' + goal.slot + ' goal.', true)
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-save-goal:' + CSS.escape(encodeURIComponent(goal.id)) + '"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-baseline' && saved) {
    comparisonSlot = switchOverlayBaseline(root, inspection?.text ?? null, saved, target, !desktop) ?? comparisonSlot
    return
  }
  if (action === 'overlay-default-currency' && isTradeCurrency(target)) {
    setDefaultCurrency(target)
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-default-currency:' + CSS.escape(target) + '"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-pin-currency') {
    const itemName = decodeURIComponent(target).trim()
    if (!itemName) return
    const latest = readPreferences()
    let toggled: ReturnType<typeof togglePinnedCurrency>
    try {
      toggled = togglePinnedCurrency(latest.pinnedCurrencies, itemName)
      latest.pinnedCurrencies = toggled.next
      replacePreferences(latest)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Windows could not save Lumina’s settings.')
      return
    }
    pinnedCurrencies = toggled.next
    refreshCurrencyDom()
    notify(toggled.pinned ? 'Pinned ' + itemName + '.' : 'Unpinned ' + itemName + '.', true)
    return
  }
  if (action === 'overlay-cat') {
    const term = decodeURIComponent(target).trim()
    currencyQuery = !term || currencyQuery.trim().toLowerCase() === term.toLowerCase() ? '' : term
    const input = document.getElementById('overlay-currency-query') as HTMLInputElement | null
    if (input) input.value = currencyQuery
    refreshCurrencyDom()
    root.querySelector('.overlay-currency-directory')?.scrollTo(0, 0)
    if (!desktop) focusCurrencySearch()
    return
  }
  if (action === 'overlay-copy-value') {
    const text = overlayValueCopyText(currentSelectedCurrency(), stackQty, desktop ? marketBundle : null, defaultCurrency)
    if (!text) return notify('No cached value to copy.')
    return navigator.clipboard.writeText(text).then(() => notify('Value copied.', true))
  }
  if (action === 'overlay-copy-item-value') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    const text = overlayItemCopyText(parsed, insight, desktop ? marketBundle : null, defaultCurrency)
    if (!text) return notify('No cached value to copy.')
    return navigator.clipboard.writeText(text).then(() => notify('Item value copied.', true))
  }
  if (action === 'overlay-log-item-drop') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    const payload = overlayItemLogPayload(parsed, insight, desktop ? marketBundle : null, defaultCurrency)
    if (!payload) return notify('Load cached market rates before logging a drop.')
    const ok = mutateSaved(latest => {
      if (!latest.session || latest.session.finishedAt) return false
      const result = appendSessionEntries(latest.session, [{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
      }])
      return result.added > 0
    })
    if (ok) notify('Logged drop to session.', true)
    return
  }
  if (action === 'overlay-refresh-economy') {
    return refreshEconomyOnline(true)
  }
  if (action === 'overlay-conv-menu' && (target === 'from' || target === 'to')) {
    if (convMenuOpen === target) closeConverterMenu()
    else {
      convMenuOpen = target
      refreshCurrencyDom()
    }
    return
  }
  if (action === 'overlay-conv-pick') {
    const [side, encoded] = target.split(':', 2)
    if ((side !== 'from' && side !== 'to') || !encoded) return
    const picked = decodeURIComponent(encoded).trim()
    if (!picked) return
    if (side === 'from') convertFrom = picked
    else convertTo = picked
    closeConverterMenu()
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-conv-swap') {
    const pair = overlayConverterPair(root)
    if (pair) {
      convertFrom = pair.to
      convertTo = pair.from
      refreshCurrencyDom()
    }
    return
  }
  if (action === 'overlay-pick') {
    const picked = decodeURIComponent(target).trim()
    if (!picked) return
    selectedCurrency = picked
    convertTo = ''
    convertFrom = ''
    closeConverterMenu()
    rememberRecent(picked)
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-stack') {
    stackQty = sanitizeOverlayQty(target)
    const input = document.getElementById('overlay-stack-qty') as HTMLInputElement | null
    if (input) input.value = String(stackQty)
    const rates = document.getElementById('overlay-currency-rates')
    const current = currentSelectedCurrency()
    if (rates && current) {
      rates.innerHTML = overlayCurrencyRatesHtml(current, stackQty, desktop ? marketBundle : null, defaultCurrency)
      syncStackButtons()
      updateConversionReadout()
    } else {
      refreshCurrencyDom()
    }
    return
  }
  if (action === 'overlay-log-map') {
    const ok = mutateSaved(latest => {
      if (!latest.session || latest.session.finishedAt) return false
      const result = appendSessionEntries(latest.session, [{
        at: Date.now(), kind: 'map', text: zone.name ? 'Map attempt · ' + zone.name : 'Map attempt',
      }])
      return result.added > 0
    })
    if (ok) notify('Map attempt logged.', true)
    return
  }
  if (action === 'overlay-log-drop') {
    const current = currentSelectedCurrency()
    const payload = overlayValuationForLog(current, stackQty, desktop ? marketBundle : null, defaultCurrency)
    if (!payload) return notify('Load cached market rates before logging a drop.')
    const ok = mutateSaved(latest => {
      if (!latest.session || latest.session.finishedAt) return false
      const result = appendSessionEntries(latest.session, [{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
      }])
      return result.added > 0
    })
    if (ok) notify('Logged ' + stackQty + ' × ' + current + ' to session.', true)
    return
  }
  if (action === 'overlay-copy-conv') {
    const pair = overlayConverterPair(root)
    const text = pair && overlayConversionCopyText(pair.from, pair.to, stackQty, desktop ? marketBundle : null)
    if (!text) return notify('No cached conversion to copy.')
    return navigator.clipboard.writeText(text).then(() => notify('Conversion copied.', true))
  }
  if (action === 'overlay-chart-window') {
    const days = Number(target)
    if (days !== 7 && days !== 3 && days !== 1) return
    chartWindow = days
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-bag-toggle') {
    quickBag = { ...quickBag, open: !quickBag.open }
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-bag-add') {
    const itemName = currentSelectedCurrency()
    if (!itemName) return
    const key = currencyKey(itemName)
    const nextItems = quickBag.items.map(row => ({ ...row }))
    const existing = nextItems.find(row => currencyKey(row.name) === key)
    if (existing) existing.quantity = sanitizeOverlayQty(existing.quantity + stackQty)
    else nextItems.push({ name: itemName, quantity: stackQty })
    quickBag = { open: true, items: nextItems }
    refreshCurrencyDom()
    notify('Added ' + stackQty + ' × ' + itemName + ' to Quick Bag.', true)
    return
  }
  if (action === 'overlay-bag-remove') {
    const idx = Number(target)
    if (!Number.isInteger(idx) || idx < 0 || idx >= quickBag.items.length) return
    quickBag = { ...quickBag, items: quickBag.items.filter((_, i) => i !== idx) }
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-bag-clear') {
    quickBag = { ...quickBag, items: [] }
    refreshCurrencyDom()
    return
  }
  if (action === 'overlay-bag-log') {
    const payload = overlayQuickBagLogPayload(quickBag.items, desktop ? marketBundle : null, defaultCurrency)
    if (!payload) return notify('Add priced drops to Quick Bag before logging.')
    const ok = mutateSaved(latest => {
      if (!latest.session || latest.session.finishedAt) return false
      const result = appendSessionEntries(latest.session, [{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
      }])
      return result.added > 0
    })
    if (ok) {
      quickBag = { ...quickBag, items: [] }
      refreshCurrencyDom()
      notify('Logged Quick Bag haul to session.', true)
    }
    return
  }
  if (action === 'overlay-field-filter') {
    if (target !== 'all' && target !== 'unclaimed' && target !== 'pinned' && target !== 'bosses' && target !== 'endgame') return
    fieldFilter = target
    fieldShowAll = false
    const filtersEl = document.getElementById('overlay-field-filters')
    const list = document.getElementById('overlay-field-list')
    if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-field-filter:' + target + '"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-field-more' || action === 'overlay-field-less') {
    fieldShowAll = action === 'overlay-field-more'
    const list = document.getElementById('overlay-field-list')
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    const nextBtn = action === 'overlay-field-more' ? 'overlay-field-less' : 'overlay-field-more'
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="' + nextBtn + '"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-field-reset') {
    fieldFilter = 'all'
    fieldQuery = ''
    fieldShowAll = false
    const input = document.getElementById('overlay-field-query') as HTMLInputElement | null
    if (input) input.value = ''
    const filtersEl = document.getElementById('overlay-field-filters')
    const list = document.getElementById('overlay-field-list')
    if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    if (!desktop) input?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-pin-guide') {
    const id = decodeURIComponent(target)
    const entry = guides.find(guide => guide.id === id)
    if (!entry) return
    let pinnedNow = false
    const ok = mutateSaved(latest => {
      const exists = latest.pinned.includes(id)
      latest.pinned = exists ? latest.pinned.filter(row => row !== id) : [...latest.pinned, id]
      pinnedNow = !exists
      return true
    })
    if (!ok || !saved) return
    const filtersEl = document.getElementById('overlay-field-filters')
    const list = document.getElementById('overlay-field-list')
    const live = document.getElementById('overlay-field-live')
    if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    const msg = (pinnedNow ? 'Pinned ' : 'Unpinned ') + entry.name + '.'
    if (live) live.textContent = msg
    notify(msg, true)
    if (!desktop) root.querySelector<HTMLElement>('[data-action="overlay-pin-guide:' + CSS.escape(encodeURIComponent(id)) + '"], #overlay-field-query')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-build-filter') {
    if (target !== 'All' && target !== 'Passive' && target !== 'Gem' && target !== 'Gear') return
    buildFilter = target
    render()
    return
  }
  if (action === 'overlay-tune-toggle') {
    tradeTune = { ...tradeTune, open: !tradeTune.open }
    refreshMarketToolsDom()
    return
  }
  if (action === 'overlay-tune-tol') {
    if (target !== 'tight' && target !== 'fair' && target !== 'wide') return
    tradeTune = { open: true, options: { ...tradeTune.options, tolerance: target as TradeTolerance } }
    refreshMarketToolsDom()
    return
  }
  if (action === 'overlay-tune-stat') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (!parsed) return
    const statId = decodeURIComponent(target).trim()
    if (!statId) return
    const current = tradeTune.options.selectedIds ?? defaultSelectedStatIds(parsed, tradeTune.options.tolerance ?? 'fair')
    const next = current.includes(statId) ? current.filter(id => id !== statId) : [...current, statId]
    tradeTune = { open: true, options: { ...tradeTune.options, selectedIds: next } }
    refreshMarketToolsDom()
    return
  }
  if (action === 'overlay-tune-opt') {
    const opts = { ...tradeTune.options }
    if (target === 'matchBase') opts.matchBase = !opts.matchBase
    else if (target === 'includeDps') opts.includeDps = !(opts.includeDps ?? true)
    else if (target === 'includeDefense') opts.includeDefense = !(opts.includeDefense ?? true)
    else return
    tradeTune = { open: true, options: opts }
    refreshMarketToolsDom()
    return
  }
  if (action === 'overlay-check-guide') {
    const id = decodeURIComponent(target)
    const entry = guides.find(guide => guide.id === id && isTrackedReward(guide))
    if (!entry) return
    let claimed = false
    const ok = mutateSaved(latest => {
      const campaign = activeCampaign(latest)
      const exists = campaign.checked.includes(id)
      campaign.checked = exists ? campaign.checked.filter(entry => entry !== id) : [...campaign.checked, id]
      claimed = !exists
      return true
    })
    if (!ok || !saved) return
    const summary = document.getElementById('overlay-field-summary')
    const filtersEl = document.getElementById('overlay-field-filters')
    const list = document.getElementById('overlay-field-list')
    const live = document.getElementById('overlay-field-live')
    if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
    if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    const msg = (claimed ? 'Marked ' : 'Reopened ') + entry.name + (claimed ? ' claimed.' : '.')
    if (live) live.textContent = msg
    notify(msg, true)
    if (!desktop) root.querySelector<HTMLElement>('[data-action="overlay-check-guide:' + CSS.escape(encodeURIComponent(id)) + '"], #overlay-field-list [data-action^="overlay-check-guide:"], #overlay-field-query')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-check-goal') {
    const id = decodeURIComponent(target)
    let label = ''
    let done = false
    const ok = mutateSaved(latest => {
      const goal = latest.build?.goals.find(entry => entry.id === id)
      if (!goal) return false
      goal.done = !goal.done
      label = goal.label
      done = goal.done
      return true
    })
    if (ok) {
      render()
      notify((done ? 'Checked off: ' : 'Reopened: ') + label, true)
    }
    return
  }
  if (action.startsWith('ov-pc-')) {
    const sub = action.slice('ov-pc-'.length)
    switch (action) {
      case 'ov-pc-cancel':
        return cancelOverlayPriceCheck()
      case 'ov-pc-clear':
        stopOverlayPriceCheck()
        priceCheckResult = undefined
        priceCheckExpandedId = ''
        priceCheckDirty = false
        priceCheckFiltersOpen = true
        refreshPriceCheckDom()
        if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="ov-pc-filters"]')?.focus({ preventScroll: true })
        return
    }
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (sub === 'run' || sub === 'refresh') {
      return runOverlayPriceCheck(sub === 'refresh')
    }
    if (sub === 'more') {
      return loadMoreOverlayListings()
    }
    if (sub === 'auto') {
      const latest = readPreferences()
      latest.autoPriceCheck = !latest.autoPriceCheck
      try { replacePreferences(latest) } catch (err) { notify(err instanceof Error ? err.message : 'Could not save setting.'); return }
      refreshPriceCheckDom()
      notify(latest.autoPriceCheck ? 'Auto live price check enabled.' : 'Auto live price check paused.', true)
      return
    }
    if (sub === 'filters') {
      priceCheckFiltersOpen = !priceCheckFiltersOpen
      priceCheckLeagueMenuOpen = false
      refreshPriceCheckDom()
      return
    }
    if (sub === 'league-toggle') {
      priceCheckLeagueMenuOpen = !priceCheckLeagueMenuOpen
      refreshPriceCheckDom()
      return
    }
    if (sub === 'league-pick' && priceCheckDraft) {
      const leagueId = decodeURIComponent(target).trim()
      if (leagueId) {
        priceCheckDraft = { ...priceCheckDraft, league: leagueId }
        priceCheckDirty = true
        priceCheckLeaguePinned = true
      }
      priceCheckLeagueMenuOpen = false
      refreshPriceCheckDom()
      return
    }
    if (sub === 'expand') {
      const id = decodeURIComponent(target)
      priceCheckExpandedId = priceCheckExpandedId === id ? '' : id
      refreshPriceCheckDom()
      return
    }
    if (sub === 'whisper') {
      const id = decodeURIComponent(target)
      const listing = priceCheckResult?.listings.find(l => l.id === id)
      if (!listing?.whisper) return notify('No whisper available for this listing.')
      return navigator.clipboard.writeText(listing.whisper).then(() => notify('Whisper copied.', true))
    }
    if (sub === 'copy' && priceCheckDraft && priceCheckResult) {
      const analysis = analyzePriceCheck(priceCheckResult, priceCheckResult.draft, desktop ? marketBundle : null, defaultCurrency)
      if (!analysis.copyText) return notify('No price summary to copy.')
      return navigator.clipboard.writeText(analysis.copyText).then(() => notify('Price estimate copied.', true))
    }
    if (sub === 'log' && priceCheckDraft && priceCheckResult) {
      const analysis = analyzePriceCheck(priceCheckResult, priceCheckResult.draft, desktop ? marketBundle : null, defaultCurrency)
      const payload = analysis.logPayload
      if (!payload) return notify('No convertible market estimate to log.')
      const ok = mutateSaved(latest => {
        if (!latest.session || latest.session.finishedAt) return false
        const added = appendSessionEntries(latest.session, [{
          at: Date.now(),
          kind: 'loot',
          text: payload.text,
          value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
        }])
        return added.added > 0
      })
      if (ok) notify('Logged price check to session.', true)
      return
    }
    if (priceCheckDraft && (sub === 'tol' || sub === 'boundMode' || sub === 'bulk' || sub === 'row-snap' || sub === 'origin' || sub === 'status' || sub === 'currency' || sub === 'corrupted' || sub === 'opt' || sub === 'relax' || sub === 'reset')) {
      const updated = applyPriceCheckDraftControl(priceCheckDraft, parsed, sub, target)
      if (!updated) return
      priceCheckDraft = updated.draft
      priceCheckDirty = true
      refreshPriceCheckDom()
      if (updated.shouldSearch) return runOverlayPriceCheck(false)
      return
    }
    return
  }
  if (action === 'overlay-trade-search') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (!parsed) return
    if (priceCheckDraft) {
      const compiled = compilePriceCheckQuery(priceCheckDraft)
      const url = (!priceCheckDirty && priceCheckResult?.trade_url) || compiled.fallbackUrl
      void navigator.clipboard.writeText(compiled.summary).catch(() => undefined)
      notify('Trade filters copied — opening PoE2 Trade.', true)
      return desktop ? Promise.resolve(native.reference(url)).then(() => native.dismiss()) : native.reference(url)
    }
    const smart = buildSmartTradeSearch(parsed, activeLeague(), tradeTune.options)
    void navigator.clipboard.writeText(smart.summary).catch(() => undefined)
    notify('Smart trade filters copied — opening PoE2 Trade.', true)
    return desktop ? Promise.resolve(native.reference(smart.url)).then(() => native.dismiss()) : native.reference(smart.url)
  }
  if (action === 'reference') {
    const url = decodeURIComponent(target)
    return desktop ? Promise.resolve(native.reference(url)).then(() => native.dismiss()) : native.reference(url)
  }
  switch (name) {
    case 'overlay-clear-item':
      ++pullSerial
      stopOverlayPriceCheck()
      inspection = null
      insight = undefined
      comparisonSlot = undefined
      stackQty = 1
      tradeTune = { open: false, options: {} }
      priceCheckDraft = undefined
      priceCheckResult = undefined
      priceCheckExpandedId = ''
      priceCheckDirty = false
      priceCheckLeaguePinned = false
      priceCheckLeagueMenuOpen = false
      priceCheckFiltersOpen = false
      historyOpen = false
      render()
      if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-try-sample"]')?.focus({ preventScroll: true })
      return
    case 'overlay-tab:item': case 'overlay-tab:currency': case 'overlay-tab:field': case 'overlay-tab:build':
      closeConverterMenu()
      tab = target as OverlayTab
      syncNativeTab()
      render()
      if (tab === 'currency') {
        if (desktop) return loadMarketBundle()
        focusCurrencySearch()
      } else if (!desktop) {
        root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')?.focus({ preventScroll: true })
      }
      return
    case 'overlay-criteria':
      if (!inspection?.text) return
      return copyOverlayCriteria(root, inspection.text).then(copied => {
        if (copied) notify('Trade criteria copied.', true)
      })
    case 'overlay-page:exchange': return desktop ? native.openPanel('exchange') : location.assign('/?page=exchange')
    case 'overlay-page:guides': return desktop ? native.openPanel('guides') : location.assign('/?page=guides')
    case 'overlay-goal-planner': case 'overlay-page:builds': return desktop ? native.openPanel('builds') : location.assign('/?page=builds')
    case 'overlay-page:settings': return desktop ? native.openPanel('settings') : location.assign('/?page=settings')
    case 'overlay-workbench': if (desktop && inspection?.text && safeItem(inspection.text)) return native.workbench(inspection.text, comparisonSlot, { league: priceCheckDraft?.league || activeLeague() || undefined }); return
    case 'overlay-compare-open': if (desktop && inspection?.text && safeItem(inspection.text)) return native.workbench(inspection.text, comparisonSlot, { league: priceCheckDraft?.league || activeLeague() || undefined, dest: 'baselines' }); return
    case 'overlay-compare-planner':
      if (desktop && inspection?.text && safeItem(inspection.text)) {
        return native.workbench(inspection.text, comparisonSlot, { league: priceCheckDraft?.league || activeLeague() || undefined, dest: 'gear' })
      }
      return
    case 'close-overlay': return desktop ? native.dismiss() : root.replaceChildren()
  }
}

const editableSelector = 'input[type="text"], input[type="search"], input[type="number"], textarea'

function isEditableTarget(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && target.matches(editableSelector)
}

function releaseInputFocus(input: HTMLElement) {
  input.blur()
  if (desktop) void native.releaseOverlayInput().catch(() => undefined)
}

let dragState: { pointerId: number; el: HTMLElement; lastX: number; lastY: number; dx: number; dy: number; raf: number } | undefined

function flushOverlayDrag() {
  if (!dragState) return
  dragState.raf = 0
  const { dx, dy } = dragState
  if (dx === 0 && dy === 0) return
  dragState.dx = 0
  dragState.dy = 0
  const scale = window.devicePixelRatio || 1
  void native.moveOverlayBy(Math.round(dx * scale), Math.round(dy * scale))
    .then(moved => {
      if (moved !== overlayMoved) {
        overlayMoved = moved
        document.getElementById('overlay-center-btn')?.classList.toggle('hidden', !overlayMoved)
      }
    })
    .catch(() => undefined)
}

root.addEventListener('pointerdown', event => {
  if (!desktop) return
  const target = event.target instanceof Element ? event.target : null
  const editableTarget = target?.closest(editableSelector)
  if (editableTarget) {
    void native.focusOverlayInput().catch(() => undefined)
    return
  }
  const active = document.activeElement
  if (isEditableTarget(active)) releaseInputFocus(active)
  if (event.button !== 0) return
  const dragHandle = target?.closest<HTMLElement>('[data-overlay-drag]')
  if (dragHandle && !target?.closest('button, input, textarea, select, a')) {
    try { dragHandle.setPointerCapture(event.pointerId) } catch { /* ignore */ }
    dragHandle.classList.add('is-dragging')
    dragState = {
      pointerId: event.pointerId,
      el: dragHandle,
      lastX: event.screenX,
      lastY: event.screenY,
      dx: 0,
      dy: 0,
      raf: 0,
    }
  }
})

root.addEventListener('pointermove', event => {
  if (!dragState || event.pointerId !== dragState.pointerId) return
  dragState.dx += event.screenX - dragState.lastX
  dragState.dy += event.screenY - dragState.lastY
  dragState.lastX = event.screenX
  dragState.lastY = event.screenY
  if (!dragState.raf) dragState.raf = window.requestAnimationFrame(flushOverlayDrag)
})

function endOverlayDrag(event: PointerEvent) {
  if (!dragState || event.pointerId !== dragState.pointerId) return
  if (dragState.raf) window.cancelAnimationFrame(dragState.raf)
  flushOverlayDrag()
  dragState.el.classList.remove('is-dragging')
  dragState = undefined
}

root.addEventListener('pointerup', endOverlayDrag)
root.addEventListener('pointercancel', endOverlayDrag)

root.addEventListener('dblclick', event => {
  if (!desktop) return
  const target = event.target instanceof Element ? event.target : null
  if (target?.closest('[data-overlay-drag]') && !target.closest('button, input, textarea, select, a')) {
    void act('overlay-center')
  }
})

root.addEventListener('change', event => {
  const targetEl = event.target
  if (targetEl instanceof HTMLInputElement && targetEl.type === 'checkbox' && targetEl.dataset.pcPrefix === 'ov-pc' && priceCheckDraft) {
    const kind = targetEl.dataset.pcKind === 'prop' ? 'prop' : 'stat'
    const key = targetEl.dataset.pcKey || ''
    priceCheckDraft = updatePriceCheckCheckbox(priceCheckDraft, kind, key, targetEl.checked)
    priceCheckDirty = true
    refreshPriceCheckDom()
  }
})

root.addEventListener('click', event => {
  const el = event.target as Element
  if (convMenuOpen && !el.closest('.overlay-conv-pick-wrap')) closeConverterMenu()
  if (historyOpen && !el.closest('#overlay-history-wrap')) {
    historyOpen = false
    refreshHistoryMenuDom()
  }
  if (priceCheckLeagueMenuOpen && !el.closest('.pc-league-wrap')) {
    priceCheckLeagueMenuOpen = false
    refreshPriceCheckDom()
  }
  const action = el.closest<HTMLElement>('[data-action]')?.dataset.action
  if (!action) return
  void Promise.resolve(act(action)).catch(error => notify(String(error)))
})

root.addEventListener('wheel', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (event.deltaY === 0) return
  if (input.id === 'overlay-stack-qty') {
    event.preventDefault()
    const step = event.shiftKey ? 5 : 1
    input.value = String(sanitizeOverlayQty(stackQty + (event.deltaY < 0 ? step : -step)))
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  if (input.dataset.pcPrefix !== 'ov-pc' || !input.dataset.pcBound || !priceCheckDraft) return
  event.preventDefault()
  const baseStep = input.dataset.pcStep === 'decimal' ? 0.1 : 1
  const step = event.shiftKey ? baseStep * 5 : baseStep
  const rawVal = input.value.trim()
  const rolledSeed = Number(input.dataset.pcRolled ?? '0')
  const current = rawVal === '' ? (Number.isFinite(rolledSeed) ? rolledSeed : 0) : Number(rawVal)
  if (!Number.isFinite(current)) return
  const next = current + (event.deltaY < 0 ? step : -step)
  const rounded = baseStep < 1 ? Math.round(next * 100) / 100 : Math.round(next)
  input.value = String(rounded)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, { passive: false })

root.addEventListener('input', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.dataset.pcPrefix === 'ov-pc' && input.dataset.pcBound && priceCheckDraft) {
    const kind = input.dataset.pcKind === 'prop' ? 'prop' : 'stat'
    const key = input.dataset.pcKey || ''
    const bound = input.dataset.pcBound === 'max' ? 'max' : 'min'
    priceCheckDraft = updatePriceCheckBound(priceCheckDraft, kind, key, bound, input.value)
    priceCheckDirty = true
    if (input.value.trim()) {
      const rowEl = input.closest('.pc-filter-row')
      const chk = rowEl?.querySelector<HTMLInputElement>('input[type="checkbox"]')
      if (chk && !chk.checked) {
        chk.checked = true
        rowEl?.classList.add('is-checked')
      }
    }
    const countEl = root.querySelector<HTMLElement>('[data-pc-active-count]')
    if (countEl) {
      const activeCount = compilePriceCheckQuery(priceCheckDraft).activeFilterCount
      countEl.textContent = `${activeCount} ${activeCount === 1 ? 'filter' : 'filters'} active · Changed`
    }
    const searchBtn = root.querySelector<HTMLButtonElement>('[data-action="ov-pc-refresh"], [data-action="ov-pc-run"]')
    if (searchBtn) searchBtn.classList.add('is-accent-glow')
    return
  }
  if (input.id === 'overlay-currency-query') {
    currencyQuery = input.value
    refreshCurrencyDom()
    root.querySelector('.overlay-currency-directory')?.scrollTo(0, 0)
  } else if (input.id === 'overlay-stack-qty') {
    stackQty = sanitizeOverlayQty(input.value)
    const rates = document.getElementById('overlay-currency-rates')
    const current = currentSelectedCurrency()
    if (rates && current) {
      rates.innerHTML = overlayCurrencyRatesHtml(current, stackQty, desktop ? marketBundle : null, defaultCurrency)
      syncStackButtons()
      updateConversionReadout()
    }
  } else if (input.id === 'overlay-field-query') {
    fieldQuery = input.value
    fieldShowAll = false
    const list = document.getElementById('overlay-field-list')
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
  }
})

window.addEventListener('keydown', event => {
  if (event.isComposing) return
  const inCurrencySearch = event.target instanceof HTMLInputElement && event.target.id === 'overlay-currency-query'
  if ((inCurrencySearch || (tab === 'currency' && !isEditableTarget(event.target))) &&
    !event.ctrlKey && !event.metaKey && !event.altKey &&
    (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (inCurrencySearch && event.key === 'Enter'))) {
    if (inCurrencySearch && event.key === 'Enter') {
      event.preventDefault()
      const picked = currentSelectedCurrency()
      if (picked && currencyQuery.trim()) {
        rememberRecent(picked)
        const recent = document.getElementById('overlay-currency-recent')
        if (recent) recent.innerHTML = overlayRecentCurrencies(recentCurrencies, picked)
      }
      releaseInputFocus(event.target)
      return
    }
    const selector = currencyQuery.trim()
      ? '#overlay-currency-results [data-action^="overlay-pick:"]'
      : '#overlay-currency-popular [data-action^="overlay-pick:"]'
    const buttons = [...root.querySelectorAll<HTMLButtonElement>(selector)]
    if (!buttons.length) return
    event.preventDefault()
    const currentIdx = buttons.findIndex(btn => btn.classList.contains('active') || btn.getAttribute('aria-pressed') === 'true')
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const nextIdx = currentIdx < 0 ? 0 : (currentIdx + delta + buttons.length) % buttons.length
    const picked = decodeURIComponent((buttons[nextIdx].dataset.action ?? '').slice('overlay-pick:'.length)).trim()
    if (picked) {
      selectedCurrency = picked
      convertTo = ''
      convertFrom = ''
      closeConverterMenu()
      refreshCurrencyDom()
      ;[...root.querySelectorAll<HTMLButtonElement>(selector)]
        .find(btn => btn.getAttribute('aria-pressed') === 'true' || btn.getAttribute('aria-selected') === 'true')
        ?.scrollIntoView({ block: 'nearest' })
    }
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (event.repeat) return
    const active = document.activeElement
    const editing = isEditableTarget(active)
    if (editing) releaseInputFocus(active)
    if (priceCheckLoading || priceCheckLoadingMore) {
      cancelOverlayPriceCheck()
      return
    }
    if (convMenuOpen) {
      closeConverterMenu()
      return
    }
    if (historyOpen) {
      historyOpen = false
      refreshHistoryMenuDom()
      return
    }
    if (priceCheckLeagueMenuOpen) {
      priceCheckLeagueMenuOpen = false
      refreshPriceCheckDom()
      return
    }
    if (editing) return
    void Promise.resolve(act('close-overlay')).catch(error => notify(String(error)))
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'number' && event.target.dataset.pcPrefix === 'ov-pc') {
    event.preventDefault()
    releaseInputFocus(event.target)
    void runOverlayPriceCheck(false)
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement &&
    (event.target.id === 'overlay-field-query' || event.target.id === 'overlay-stack-qty')) {
    event.preventDefault()
    releaseInputFocus(event.target)
    return
  }
  if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return
  if (event.key === '/') {
    event.preventDefault()
    if (tab === 'field') {
      const fieldInput = document.getElementById('overlay-field-query') as HTMLInputElement | null
      if (desktop && fieldInput) void native.focusOverlayInput().catch(() => undefined)
      fieldInput?.focus({ preventScroll: true })
      fieldInput?.select()
      return
    }
    if (tab !== 'currency') {
      tab = 'currency'
      syncNativeTab()
      render()
      if (desktop) void loadMarketBundle()
    }
    if (desktop && document.getElementById('overlay-currency-query')) void native.focusOverlayInput().catch(() => undefined)
    focusCurrencySearch(true)
    return
  }
  const key = event.key.toLowerCase()
  const tabAction = key === '1' ? 'overlay-tab:item' : key === '2' ? 'overlay-tab:currency' :
    key === '3' ? 'overlay-tab:field' : key === '4' ? 'overlay-tab:build' : undefined
  if (tabAction) {
    event.preventDefault()
    void Promise.resolve(act(tabAction)).catch(error => notify(String(error)))
    return
  }
  if (event.repeat) return
  if (key === 'l') {
    event.preventDefault()
    void Promise.resolve(act('overlay-pin-window')).catch(error => notify(String(error)))
    return
  }
  if ((event.key === '[' || event.key === ']') && recentCaptures.length) {
    const activeRaw = inspection?.text?.trim() ?? ''
    const idx = recentCaptures.findIndex(entry => entry.raw.trim() === activeRaw)
    if (idx >= 0 && recentCaptures.length === 1) return
    event.preventDefault()
    const delta = event.key === ']' ? 1 : -1
    const nextIdx = idx < 0 ? 0 : (idx + delta + recentCaptures.length) % recentCaptures.length
    selectOverlayItem(recentCaptures[nextIdx].raw)
    return
  }
  if (key === 'p' && tab === 'item' && priceCheckDraft) {
    event.preventDefault()
    void runOverlayPriceCheck(Boolean(priceCheckResult))
    return
  }
  if (key === 'f' && tab === 'item' && priceCheckDraft) {
    event.preventDefault()
    priceCheckFiltersOpen = !priceCheckFiltersOpen
    priceCheckLeagueMenuOpen = false
    refreshPriceCheckDom()
    return
  }
  if (key === 'w' && inspection?.text && safeItem(inspection.text)) {
    event.preventDefault()
    void Promise.resolve(act('overlay-workbench')).catch(error => notify(String(error)))
    return
  }
  if (key === 't' && tab === 'item' && inspection?.text && safeItem(inspection.text)) {
    event.preventDefault()
    void Promise.resolve(act('overlay-trade-search')).catch(error => notify(String(error)))
    return
  }
  if (key === 'r' && tab === 'currency') {
    event.preventDefault()
    void Promise.resolve(act('overlay-refresh-economy')).catch(error => notify(String(error)))
    return
  }
  if (key === 'c' && tab === 'item' && inspection?.text && safeItem(inspection.text)) {
    event.preventDefault()
    void Promise.resolve(act('overlay-criteria')).catch(error => notify(String(error)))
    return
  }
  if (key === 'c' && tab === 'currency') {
    event.preventDefault()
    void Promise.resolve(act('overlay-copy-value')).catch(error => notify(String(error)))
  }
})

window.addEventListener('storage', event => {
  if (!inspection && !openedViaTab) return
  if (event.key === 'lumina.v1' && event.newValue) {
    const previous = saved
    saved = readState()
    const slot = document.getElementById('overlay-session-slot')
    if (slot) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
    if (tab === 'field') {
      const summary = document.getElementById('overlay-field-summary')
      const filtersEl = document.getElementById('overlay-field-filters')
      const list = document.getElementById('overlay-field-list')
      if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
      if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
      if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
    } else if (tab === 'build') {
      // Journal writes land here often during play; only redraw when checkpoints actually changed.
      if (JSON.stringify(previous?.build ?? null) !== JSON.stringify(saved.build ?? null)) render()
    } else if (tab === 'currency') {
      refreshCurrencyDom()
    } else if (tab === 'item') {
      refreshItemPriceDom()
      if (JSON.stringify(previous?.gear ?? null) !== JSON.stringify(saved.gear ?? null)) refreshItemComparisonDom()
      if (JSON.stringify(previous?.ignoredMapRisks ?? null) !== JSON.stringify(saved.ignoredMapRisks ?? null)) refreshItemComparisonDom()
    }
  } else if (event.key === 'lumina.intelligence.v1' && event.newValue) {
    const previous = decodePreferences(event.oldValue)
    const prefs = readPreferences()
    defaultCurrency = prefs.defaultCurrency
    pinnedCurrencies = prefs.pinnedCurrencies
    const leagueChanged = Boolean(prefs.league && prefs.league !== marketBundle?.league)
    const sourceChanged = effectiveEconomySource(prefs.proxy) !== effectiveEconomySource(previous.proxy)
    if (priceCheckDraft && prefs.league && priceCheckDraft.league !== prefs.league && !priceCheckDirty && !priceCheckLeaguePinned) {
      priceCheckDraft = { ...priceCheckDraft, league: prefs.league }
      priceCheckResult = undefined
    }
    if (desktop && (leagueChanged || sourceChanged)) {
      void loadMarketBundle(true)
    }
    if (tab === 'build' && previous.character !== prefs.character) {
      const content = document.getElementById('overlay-build-content')
      if (content && saved) content.innerHTML = overlayBuild(saved, buildFilter)
    } else if (tab === 'item' && previous.character !== prefs.character) {
      refreshItemComparisonDom()
    }
    refreshCurrencyDom()
    refreshItemPriceDom()
    refreshPriceCheckDom()
    const slot = document.getElementById('overlay-session-slot')
    if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
  } else if (event.key === 'lumina.upgrade-goals.v1') {
    if (tab === 'build') render()
    else if (tab === 'item') refreshGoalFitDom()
  } else if (event.key === 'lumina.build-compass.v1') {
    if (tab === 'build') {
      const content = document.getElementById('overlay-build-content')
      if (content && saved) content.innerHTML = overlayBuild(saved, buildFilter)
    } else if (tab === 'item') refreshItemComparisonDom()
  }
})

if (desktop) {
  const safePull = () => { void pull().catch(error => notify(String(error))) }
  void Promise.all([
    listenNative<void>('inspection-changed', safePull),
    listenNative<string>('overlay-open-tab', next => {
      if (isOverlayTab(next)) openTab(next)
    }),
    listenNative<ZoneUpdate>('overlay-zone', update => {
      if (update.revision <= zone.revision) return
      zone = update
      if ((!inspection && !openedViaTab) || tab !== 'field') return
      if (document.activeElement?.id === 'overlay-field-query') {
        const summary = document.getElementById('overlay-field-summary')
        const filtersEl = document.getElementById('overlay-field-filters')
        const list = document.getElementById('overlay-field-list')
        if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
        if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter, saved)
        if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll)
      } else render()
    }),
  ]).then(() => {
    if (!openedViaTab) safePull()
  }).catch(error => notify(String(error)))
} else render()
