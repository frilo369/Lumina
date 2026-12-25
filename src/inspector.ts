import { canHandOffPobItem } from './pob-price-handoff'
import { priceHtml } from './currency-view'
import { priceCheckReferenceUrl } from './price-check-references'
import { resolveCopiedNinjaCurrencyUrl, resolveNinjaCurrencyUrl } from './references'
import { currentOverlayNinjaUrl, hideOverlayEconomyWeb, mountOverlayEconomyWeb, queueOverlayNinjaCurrency, refreshOverlayEconomyBounds, sendOverlayNinjaAction, sendOverlayNinjaSection } from './overlay-economy-web'
import { appendTradeListings, emptyTradeBatchMessage, retainedTradeDetailsMessage, retainsTradeDetails, searchMarket, swapComparison, type CheckedPage } from './market-search'
import { desktop, listenNative, native, type Inspection, type TradeLeague, type ZoneUpdate } from './native'
import { mapStart, mapStop } from './map-runs'
import { waystoneName } from './item-card'
import { activeCampaign, addFirstBaseline, appendSessionEntries, beginSession, readState, saveStateSnapshot, type AppState } from './state'
import { legacyWorkspaces, retiredJournalAction } from './workspace-policy'
import { openDropCompare, sampleComparison } from './drop-compare'
import { guides, isTrackedReward } from './guide'
import {
  copyOverlayCriteria,
  defaultSelectedStatIds,
  hideOverlayConverterMenu,
  handleOverlayHelp,
  matchingUpgradeGoals,
  overlayBody,
  overlayBuild,
  overlayCatalog,
  overlayConversionCopyText,
  overlayConversionReadout,
  overlayConverterPair,
  overlayCurrencyCard,
  overlayCurrencyDefaultPills,
  overlayCurrencyPopular,
  overlayCurrencyRatesHtml,
  overlayCurrencyResults,
  overlayCurrencyCategoryKey,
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
import { decodePreferences, effectiveEconomySource, isStale, itemQuantity, readPreferences, replacePreferences, togglePinnedCurrency } from './intelligence'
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
import { buildBulkTradeLink } from './bulk-trade'
import { formatCompactPrice, sellerTradeUrl, type PriceCheckAnalysis } from './price-check'
import { analyzeDesk, draftProblem, newDesk, pinDeskEstimate, reusePinnedDeskSettings } from './price-desk'
import { deskIntro } from './price-desk-view'
import { formatFilterCountLabel, matchingMode, renderDeskBoardContent, renderListingModsDrawer, renderFilterBuilder, renderPriceCheckPanel, syncFilterScopeButtons, type PriceCheckViewModel } from './price-check-view'
import { applyPriceCraftPreviewControl, runPriceCraftPreviewSearch, syncCraftPreviewRequest } from './price-craft-preview-view'
import { adjustPriceBound, canOpenItemPriceCheck, clearPriceBound, readBulkStockEdit } from './price-check-options'
import { SAMPLE_ITEM, type Item } from './items'
import { isTradeCurrency, type PriceHistoryWindow, type TradeCurrency } from './market-valuation'
import { currencyKey } from './currency-catalog'
import { dismissNotices, notify } from './toast'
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
import { numberEditor } from './overlay-number-edit'

const root = document.querySelector<HTMLDivElement>('#app')!
const numbers = numberEditor(root, () => void runOverlayPriceCheck(false), () => {
  if (priceCheckLoading || priceCheckLoadingMore) cancelOverlayPriceCheck()
})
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
// A read attempt is not a new capture until it returns successfully.
let inspectionReadSerial = 0
let pullSerial = 0
// Market loads are versioned apart from captures so a tab switch never discards an in-flight item lookup.
let marketSerial = 0
let comparisonSlot: BaselineSlot | undefined
let zone: ZoneUpdate = { revision: 0, name: null }
let marketBundle: OverlayMarketData | null | undefined
let marketBundleRequested = false
let currencyQuery = ''
let selectedCurrency = ''
let lastVisibleCurrency = ''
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
let currencyViewMode: 'ninja' | 'offline' = desktop && !readPreferences().proxy ? 'ninja' : 'offline'
let pendingOverlayNinjaUrl: string | undefined
let ninjaInputFocused = false
let quickBag: OverlayQuickBagState = { open: false, items: [] }
let tradeTune: OverlayTradeTuneState = { open: false, options: {} }
let openedViaTab = false
let pendingMarket = ''
let bundleKey = ''
let refreshingEconomy = false

let priceCheckSerial = 0
let priceCheckTimer: number | undefined
let priceCheckDraft: PriceCheckDraft | undefined
let priceCheckResult: CheckedPage | null | undefined
let priceCheckLoading = false
let priceCheckLoadingMore = false
let priceCheckError = ''
let priceCheckDirty = false
let priceCheckLeaguePinned = false
let priceCheckLeagueMenuOpen = false
let priceCheckFiltersOpen = true
let desk = newDesk()
let onlyActive = false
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
  check?: {
    draft: PriceCheckDraft
    result: typeof priceCheckResult
    filtersOpen: boolean
    desk: typeof desk
    onlyActive: boolean
    dirty: boolean
    leaguePinned: boolean
    quote: string
  }
  name: string
  base?: string
  rarity: string
  itemClass: string
}
let recentCaptures: CapturedHistoryEntry[] = []
let sampleActive = false

let deskAnalysisCache: {
  result: typeof priceCheckResult
  bundle: typeof marketBundle
  defaultCurrency: TradeCurrency
  desk: typeof desk
  analysis: PriceCheckAnalysis
} | undefined

function getDeskAnalysis(): PriceCheckAnalysis | undefined {
  if (!priceCheckResult) return undefined
  const bundle = desktop ? marketBundle : null
  if (
    deskAnalysisCache &&
    deskAnalysisCache.result === priceCheckResult &&
    deskAnalysisCache.bundle === bundle &&
    deskAnalysisCache.defaultCurrency === defaultCurrency &&
    deskAnalysisCache.desk === desk
  ) {
    return deskAnalysisCache.analysis
  }
  const analysis = analyzeDesk(priceCheckResult, priceCheckResult.draft, bundle, defaultCurrency, desk)
  deskAnalysisCache = { result: priceCheckResult, bundle, defaultCurrency, desk, analysis }
  return analysis
}

function quoteLabel() {
  const a = getDeskAnalysis()
  return a?.median !== undefined ? formatCompactPrice(a.median) + ' ' + a.displayUnit : ''
}

// Only the six existing in-memory capture entries can retain a submitted search.
function rememberCheck() {
  if (sampleActive || !priceCheckDraft) return
  const current = recentCaptures.find(row => row.raw.trim() === inspection?.text?.trim())
  if (current) current.check = {
    draft: priceCheckDraft, result: priceCheckResult, desk, onlyActive, filtersOpen: priceCheckFiltersOpen,
    dirty: priceCheckDirty, leaguePinned: priceCheckLeaguePinned, quote: quoteLabel(),
  }
}

function historyViewItems() {
  const activeRaw = inspection?.text?.trim() ?? ''
  return recentCaptures.map(entry => ({
    id: entry.id,
    name: entry.name,
    base: entry.base,
    rarity: entry.rarity,
    itemClass: entry.itemClass,
    quote: historyOpen && entry.raw.trim() === activeRaw ? quoteLabel() : entry.check?.quote,
    quoteLeague: entry.raw.trim() === activeRaw ? priceCheckResult?.league : entry.check?.result?.league,
    active: entry.raw.trim() === activeRaw,
  }))
}

function recordCapture(rawText: string) {
  const parsed = safeItem(rawText)
  if (!parsed) return
  const cleanRaw = rawText.trim()
  const existing = recentCaptures.find(row => row.raw.trim() === cleanRaw)
  const entry: CapturedHistoryEntry = {
    id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 7),
    raw: rawText,
    name: parsed.name,
    base: parsed.base,
    rarity: parsed.rarity,
    itemClass: parsed.itemClass,
    ...(existing?.check ? { check: existing.check } : {}),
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
  return value === 'item' || value === 'currency' || value === 'field'
}

function activeLeague() {
  return readPreferences().league.trim() || marketBundle?.league || ''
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
      if (ae instanceof HTMLInputElement) {
        ae.addEventListener('focusout', () => {
          if (cooldownRemainingSecs() <= 0) refreshPriceCheckDom()
        }, { once: true })
      }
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
    prefix: 'ov-pc', desk, onlyActive,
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

function refreshReturnQuote() {
  if (tab === 'item') return
  const badge = document.getElementById('overlay-return-quote')
  if (!badge) return
  const price = quoteLabel()
  badge.innerHTML = priceCheckLoading ? 'Checking…' : priceHtml(price)
  badge.title = price && priceCheckResult ? priceCheckResult.draft.itemName + ' · ' + priceCheckResult.league + ' · Sample median' : ''
  badge.hidden = !badge.textContent
}

// Search results are immutable until a response arrives. Keep the result list,
// expanded row, and scroll position mounted while editing the next query.
function markDraftChanged(dirty = true) {
  if (!priceCheckDraft) return
  priceCheckDirty = dirty
  const mode = root.querySelector('.match-mode')
  if (mode) mode.textContent = matchingMode(priceCheckDraft)
  const validation = root.querySelector<HTMLElement>('.desk-validation')
  if (validation) validation.textContent = draftProblem(priceCheckDraft)
  const undo = root.querySelector<HTMLButtonElement>('[data-action="ov-pc-revert"]')
  if (undo) undo.disabled = !dirty || !priceCheckResult || priceCheckLoading || priceCheckLoadingMore
  const recipe = root.querySelector<HTMLElement>('.desk-intro')
  if (recipe) {
    const vm = buildOverlayPriceCheckVm()
    if (vm) recipe.outerHTML = deskIntro(vm, vm.filtersOpen)
  }
  const pending = root.querySelector<HTMLElement>('.desk-pending')
  if (pending) pending.hidden = !priceCheckDirty
  const submit = root.querySelector<HTMLElement>('[data-pc-submit]')
  if (submit && priceCheckResult && !priceCheckLoading) submit.textContent = priceCheckDirty ? 'Search changes' : 'Refresh'
  const compiled = compilePriceCheckQuery(priceCheckDraft)
  const countEl = root.querySelector<HTMLElement>('[data-pc-active-count]')
  if (countEl) {
    countEl.textContent = formatFilterCountLabel(compiled, dirty)
  }
  syncFilterScopeButtons(root, priceCheckDraft, compiled)
  syncCraftPreviewRequest(root, priceCheckDraft, 'ov-pc', marketBundle, defaultCurrency,
    desktop && !priceCheckLoading && !priceCheckLoadingMore && cooldownRemainingSecs() === 0)
  const searchBtns = root.querySelectorAll<HTMLButtonElement>('[data-action="ov-pc-refresh"], [data-action="ov-pc-run"]')
  searchBtns.forEach(searchBtn => {
    searchBtn.classList.toggle('is-accent-glow', dirty)
    if (!dirty) searchBtn.removeAttribute('title')
    if (dirty && priceCheckResult && !priceCheckLoading) {
      searchBtn.setAttribute('title', 'Search with updated filters')
    }
  })
  root.querySelector('.pc-relax-row')?.remove()
}

function refreshRollBounds() {
  if (!priceCheckDraft || !priceCheckFiltersOpen) return refreshPriceCheckDom()
  const { stats, properties, tolerance, boundMode } = priceCheckDraft
  const rows = new Map<string, { min?: number; max?: number }>([
    ...stats.map(row => [`stat:${row.key}`, row] as const),
    ...properties.map(row => [`prop:${row.key}`, row] as const),
  ])
  root.querySelectorAll<HTMLInputElement>('.pc-filter-row [data-pc-bound]').forEach(input => {
    const kind = input.dataset.pcKind === 'prop' ? 'prop' : 'stat'
    const row = rows.get(`${kind}:${input.dataset.pcKey ?? ''}`)
    if (row) input.value = String((input.dataset.pcBound === 'min' ? row.min : row.max) ?? '')
  })
  root.querySelectorAll<HTMLElement>('[data-action^="ov-pc-tol:"], [data-action^="ov-pc-boundMode:"]').forEach(btn => {
    const active = btn.dataset.action === 'ov-pc-tol:' + tolerance || btn.dataset.action === 'ov-pc-boundMode:' + boundMode
    btn.classList.toggle('active', active)
    btn.setAttribute('aria-pressed', String(active))
  })
  markDraftChanged()
}

function refreshResultsBoard(resetScroll = false) {
  const board = root.querySelector<HTMLElement>('.price-desk .desk-board')
  const vm = buildOverlayPriceCheckVm()
  if (!board || !vm) return refreshPriceCheckDom()
  const prevScroll = board.querySelector<HTMLElement>('[data-scroll-key="desk-board"]')?.scrollTop ?? 0
  const openDetails = new Set(Array.from(board.querySelectorAll<HTMLDetailsElement>('details[data-details-key][open]'),
    el => el.dataset.detailsKey))
  const ae = document.activeElement
  const focused = ae instanceof HTMLElement && board.contains(ae) ? ae.closest<HTMLElement>('[data-action]')?.dataset.action : undefined
  board.innerHTML = renderDeskBoardContent(vm)
  board.querySelectorAll<HTMLDetailsElement>('details[data-details-key]').forEach(el => {
    el.open = openDetails.has(el.dataset.detailsKey)
  })
  const scrollEl = board.querySelector<HTMLElement>('[data-scroll-key="desk-board"]')
  if (scrollEl) scrollEl.scrollTop = resetScroll ? 0 : prevScroll
  if (focused) board.querySelector<HTMLElement>('[data-action="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true })
  numbers.paint()
}

function refreshDraftControls() {
  const host = root.querySelector<HTMLElement>('.pc-filters-drawer')
  const vm = buildOverlayPriceCheckVm()
  if (!host || !vm || !vm.filtersOpen) return refreshPriceCheckDom()
  const active = document.activeElement
  const action = active instanceof HTMLElement && host.contains(active) ? active.dataset.action : undefined
  const top = host.querySelector('.pc-filter-list')?.scrollTop ?? 0
  const outer = host.scrollTop
  const openDetails = new Set(Array.from(host.querySelectorAll<HTMLDetailsElement>('details[data-details-key][open]'),
    el => el.dataset.detailsKey))
  host.outerHTML = renderFilterBuilder(vm, compilePriceCheckQuery(vm.draft))
  const drawer = root.querySelector('.pc-filters-drawer')
  drawer?.querySelectorAll<HTMLDetailsElement>('details[data-details-key]').forEach(el => {
    el.open = openDetails.has(el.dataset.detailsKey)
  })
  drawer?.scrollTo(0, outer)
  root.querySelector('.pc-filter-list')?.scrollTo(0, top)
  if (action) root.querySelector<HTMLElement>('[data-action="' + CSS.escape(action) + '"]')?.focus({ preventScroll: true })
  markDraftChanged(priceCheckDirty)
}

function revealWithinHud(element: HTMLElement, pane: HTMLElement | null | undefined) {
  if (!pane?.clientHeight || pane.scrollHeight <= pane.clientHeight) {
    element.scrollIntoView({ block: 'nearest' })
    return
  }
  // Do not scroll the whole overlay to the end of a tall result disclosure.
  // Scroll only its own viewport, keeping the header and other panes still.
  const frame = pane.getBoundingClientRect()
  const target = element.getBoundingClientRect()
  const top = frame.top + pane.clientTop
  const bottom = top + pane.clientHeight
  if (target.top < top || target.height > pane.clientHeight) pane.scrollTop += target.top - top
  else if (target.bottom > bottom) pane.scrollTop += target.bottom - bottom
}

function expandListing(id: string) {
  const listing = priceCheckResult?.listings.find(row => row.id === id)
  const button = root.querySelector<HTMLButtonElement>('[data-action="ov-pc-expand:' + CSS.escape(encodeURIComponent(id)) + '"]')
  if (!listing || !button) return
  const previous = root.querySelector('.pc-listing-item.is-expanded')
  previous?.classList.remove('is-expanded')
  const previousButton = previous?.querySelector('.pc-listing-row')
  previousButton?.setAttribute('aria-expanded', 'false')
  previousButton?.removeAttribute('aria-controls')
  previous?.querySelector('.pc-listing-detail')?.remove()
  priceCheckExpandedId = priceCheckExpandedId === id ? '' : id
  if (!priceCheckExpandedId) return
  button.setAttribute('aria-expanded', 'true')
  button.closest('.pc-listing-item')?.classList.add('is-expanded')
  button.insertAdjacentHTML('afterend', renderListingModsDrawer(listing, 'ov-pc', priceCheckResult?.draft))
  const detail = button.nextElementSibling
  if (detail instanceof HTMLElement) {
    const inner = detail.closest<HTMLElement>('.desk-scroll')
    const scrolls = inner && /auto|scroll/.test(getComputedStyle(inner).overflowY)
    button.setAttribute('aria-controls', detail.id)
    const item = button.closest<HTMLElement>('.pc-listing-item') ?? detail
    revealWithinHud(item, scrolls ? inner : detail.closest<HTMLElement>('.overlay-scroll'))
  }
}

function orderListings() {
  const host = root.querySelector('.pc-listings-wrap')
  if (!host || !priceCheckResult) return refreshPriceCheckDom()
  const key = desk.order === 'newest' ? 'age' : desk.order
  const rows = [...host.querySelectorAll<HTMLElement>('.pc-listing-item')]
  rows.sort((a,b) => Number(a.dataset[key]) - Number(b.dataset[key]) || Number(a.dataset.trade) - Number(b.dataset.trade))
  host.append(...rows)
  root.querySelectorAll<HTMLElement>('[data-action^="ov-pc-sort:"]').forEach(btn =>
    btn.setAttribute('aria-pressed', String(btn.dataset.action === 'ov-pc-sort:' + desk.order)))
}

function refreshPriceCheckDom() {
  if (tab !== 'item') return refreshReturnQuote()
  const quick = root.querySelector<HTMLButtonElement>('[data-action="overlay-quick-price"]')
  const quickCancel = root.querySelector<HTMLButtonElement>('[data-overlay-quick-cancel]')
  if (quick) {
    // Keep the keyboard trigger focused during the request; the action itself rejects repeats.
    quick.setAttribute('aria-disabled', String(priceCheckLoading || priceCheckLoadingMore))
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
  const openDetails = new Map<string, boolean>()
  host.querySelectorAll<HTMLDetailsElement>('[data-details-key]').forEach(el => {
    const k = el.dataset.detailsKey
    if (k) openDetails.set(k, el.open)
  })
  const ae = document.hasFocus() ? document.activeElement : null
  const focusKey = isEditableTarget(ae) && host.contains(ae) ? (ae.dataset.focusKey || ae.id) : ''
  const isTextSel = ae instanceof HTMLInputElement && (ae.type === 'text' || ae.type === 'search')
  const selStart = isTextSel ? ae.selectionStart : null
  const selEnd = isTextSel ? ae.selectionEnd : null

  const focused = ae instanceof HTMLElement && host.contains(ae) ? ae.closest<HTMLElement>('[data-action]')?.dataset.action : undefined
  host.innerHTML = vm ? renderPriceCheckPanel(vm) : ''
  openDetails.forEach((open, k) => {
    const el = host.querySelector<HTMLDetailsElement>('[data-details-key="' + CSS.escape(k) + '"]')
    if (el) el.open = open
  })
  if (focused && !focusKey) host.querySelector<HTMLElement>('[data-action="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true })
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
  numbers.paint()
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
  const active = document.activeElement
  const cancelFocused = active instanceof HTMLElement && active.dataset.action === 'ov-pc-cancel'
  stopOverlayPriceCheck()
  refreshPriceCheckDom()
  if (cancelFocused && tab === 'item') {
    const controls = root.querySelectorAll<HTMLButtonElement>(
      '[data-action="ov-pc-run"], [data-action="ov-pc-refresh"], [data-action="overlay-quick-price"]',
    )
    ;[...controls].find(button => !button.disabled && button.getClientRects().length)
      ?.focus({ preventScroll: true })
  }
  announcePriceCheck('Price check cancelled.')
  notify('Price check cancelled.', { scope: 'price-check', durationMs: 1800 })
}

function ensureTradeLeagues(): Promise<void> {
  if (!desktop || tradeLeagues.length) return Promise.resolve()
  if (tradeLeaguesPromise) return tradeLeaguesPromise
  tradeLeaguesPromise = native.tradeLeagues()
    .then(list => {
      if (Array.isArray(list) && list.length) {
        tradeLeagues = list
        if (priceCheckDraft && !priceCheckLoading && !priceCheckDirty && !priceCheckLeaguePinned && priceCheckResult === undefined) {
          priceCheckDraft = { ...priceCheckDraft, league: resolveTradeLeague() }
        }
        refreshPriceCheckDom()
      }
    })
    .catch(() => undefined)
    .finally(() => { tradeLeaguesPromise = undefined })
  return tradeLeaguesPromise
}

function moveLeagueMenuFocus(to: 'selected' | 'first' | 'last' | 'next' | 'previous') {
  const items = [...root.querySelectorAll<HTMLButtonElement>('.pc-league-menu .pc-league-option')]
  if (!items.length) return
  const active = items.findIndex(item => item === document.activeElement)
  const index = to === 'selected' ? Math.max(0, items.findIndex(item => item.getAttribute('aria-checked') === 'true'))
    : to === 'first' ? 0 : to === 'last' ? items.length - 1
      : active < 0 ? (to === 'previous' ? items.length - 1 : 0)
      : (active + (to === 'next' ? 1 : items.length - 1)) % items.length
  const item = items[index]
  item.focus({ preventScroll: true })
  revealWithinHud(item, item.closest<HTMLElement>('.pc-league-menu'))
}

function closeLeagueMenu(restoreFocus = false) {
  priceCheckLeagueMenuOpen = false
  const trigger = root.querySelector<HTMLButtonElement>('#ov-pc-league-btn')
  trigger?.setAttribute('aria-expanded', 'false')
  root.querySelector('#ov-pc-league-menu')?.remove()
  if (restoreFocus && document.hasFocus()) trigger?.focus({ preventScroll: true })
}

function announcePriceCheck(message: string) {
  const status = document.getElementById('overlay-price-check-status')
  if (status && status.textContent !== message) status.textContent = message
}

async function runOverlayPriceCheck(force = false) {
  if (!desktop || !priceCheckDraft || priceCheckLoading || priceCheckLoadingMore) return
  const left = cooldownRemainingSecs()
  if (left > 0) {
    announcePriceCheck('Trade rate limit. Wait a moment before searching again.')
    refreshPriceCheckDom()
    return
  }
  const problem = draftProblem(priceCheckDraft)
  if (problem) return notify(problem)
  if (priceCheckTimer !== undefined) window.clearTimeout(priceCheckTimer)
  priceCheckTimer = undefined
  const serial = ++priceCheckSerial
  const captureSerial = pullSerial
  dismissNotices('price-check')
  priceCheckLoading = true
  priceCheckLoadingMore = false
  priceCheckError = ''
  refreshPriceCheckDom()
  if (!tradeLeagues.length && !priceCheckLeaguePinned && !readPreferences().league.trim() && priceCheckDraft.league === 'Standard') {
    await Promise.race([ensureTradeLeagues(), new Promise<void>(resolve => window.setTimeout(resolve, 1000))])
    if (serial !== priceCheckSerial || captureSerial !== pullSerial || !priceCheckDraft) return
    if (tradeLeagues.length && !priceCheckLeaguePinned && !priceCheckDirty && !priceCheckResult) {
      priceCheckDraft = { ...priceCheckDraft, league: resolveTradeLeague() }
      refreshPriceCheckDom()
    }
  }
  announcePriceCheck('Searching ' + priceCheckDraft.league + ' Trade.')
  const updatedProblem = draftProblem(priceCheckDraft)
  if (updatedProblem) {
    announcePriceCheck(updatedProblem)
    priceCheckLoading = false
    refreshPriceCheckDom()
    return
  }
  const draftSnapshot = priceCheckDraft
  try {
    const { result: res, submitted, warning } = await searchMarket(draftSnapshot, native.tradePriceCheck, force || priceCheckDirty,
      () => serial === priceCheckSerial && captureSerial === pullSerial &&
        priceCheckDraft === draftSnapshot && !priceCheckDirty && !priceCheckResult,
      { rates: marketBundle, currency: defaultCurrency })
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoading = false
    if (res.rate_limited_secs && res.rate_limited_secs > 0) {
      if (priceCheckResult?.listings.length) priceCheckResult = { ...priceCheckResult, retainedAfterRefresh: 'rate-limited' }
      announcePriceCheck('Trade rate limit. Search paused; previous results are unchanged.')
      scheduleCooldownTick(res.rate_limited_secs)
    } else {
      if (priceCheckResult && retainsTradeDetails(priceCheckResult, res, submitted)) {
        priceCheckResult = { ...priceCheckResult, retainedAfterRefresh: 'missing-details' }
        if (res.rate_limit.cooldown_secs > 0) scheduleCooldownTick(res.rate_limit.cooldown_secs)
        throw new Error(retainedTradeDetailsMessage)
      }
      priceCheckError = warning
      if (priceCheckDraft === draftSnapshot) priceCheckDraft = submitted
      priceCheckResult = { ...res, draft: submitted }
      priceCheckExpandedId = ''
      priceCheckDirty = priceCheckDraft !== submitted
      desk = { ...desk, excluded: [] }
      root.querySelector('.desk-scroll')?.scrollTo(0, 0)
      const count = res.total >= 10000 ? '10,000+' : res.total.toLocaleString()
      const summary = res.total === 0
        ? 'No matching listings in ' + res.league + '.'
        : count + (res.total === 1 ? ' matching listing. ' : ' matching listings. ') +
          (res.listings.length ? res.listings.length + ' listing details loaded.' : 'No listing details returned.')
      announcePriceCheck((res.cached ? 'Cached result. ' : '') + summary + (warning ? ' ' + warning : ''))
    }
    if (res.rate_limit.cooldown_secs > 0) scheduleCooldownTick(res.rate_limit.cooldown_secs)
  } catch (err) {
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoading = false
    priceCheckError = err instanceof Error ? err.message : String(err)
    if (priceCheckResult?.listings.length && priceCheckError !== retainedTradeDetailsMessage) {
      priceCheckResult = { ...priceCheckResult, retainedAfterRefresh: 'request-failed' }
    }
    announcePriceCheck('Trade search failed. ' + priceCheckError)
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
  let newlyAdded: string[] = []
  priceCheckLoadingMore = true
  refreshPriceCheckDom()
  announcePriceCheck('Loading more listings.')
  try {
    const more = await native.tradeFetchMore(priceCheckResult.league, priceCheckResult.query_id, batch)
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoadingMore = false
    if (more.rate_limited_secs && more.rate_limited_secs > 0) {
      announcePriceCheck('Trade rate limit. No extra listings loaded.')
      scheduleCooldownTick(more.rate_limited_secs)
    } else if (priceCheckResult) {
      const before = priceCheckResult.listings.length
      priceCheckResult = appendTradeListings(priceCheckResult, batch, more)
      newlyAdded = priceCheckResult.listings.slice(before).map(row => row.id)
      const added = priceCheckResult.listings.length - before
      if (priceCheckResult.emptyBatchRetry) notify(emptyTradeBatchMessage)
      announcePriceCheck(priceCheckResult.emptyBatchRetry ? emptyTradeBatchMessage : added ? added + (added === 1 ? ' additional listing loaded.' : ' additional listings loaded.')
        : 'No extra listing details were available.')
    }
    if (more.rate_limit.cooldown_secs > 0) scheduleCooldownTick(more.rate_limit.cooldown_secs)
  } catch (err) {
    if (serial !== priceCheckSerial || captureSerial !== pullSerial) return
    priceCheckLoadingMore = false
    const message = err instanceof Error ? err.message : String(err)
    announcePriceCheck('Could not load more listings. ' + message)
    notify(message)
  }
  const pagerFocused = ownsHudAction('ov-pc-more')
  refreshPriceCheckDom()
  if (pagerFocused && !root.querySelector('[data-action="ov-pc-more"]')) {
    const added = new Set(newlyAdded.map(encodeURIComponent))
    const rows = [...root.querySelectorAll<HTMLButtonElement>('.pc-listing-row')]
    const target = rows.find(row => added.has(row.dataset.action?.slice('ov-pc-expand:'.length) ?? ''))
      ?? rows.at(-1) ?? root.querySelector<HTMLButtonElement>('[data-action="overlay-quick-price"]')
    target?.focus({ preventScroll: true })
    if (target) {
      const inner = target.closest<HTMLElement>('.desk-scroll')
      revealWithinHud(target, inner && /auto|scroll/.test(getComputedStyle(inner).overflowY)
        ? inner : target.closest<HTMLElement>('.overlay-scroll'))
    }
  }
}

/** Keep a user's disclosure choice and keyboard focus through local HUD updates. */
function replaceHudHtml(host: HTMLElement, html: string) {
  const states = new Map<string, boolean>()
  host.querySelectorAll<HTMLDetailsElement>('details[data-hud-details]').forEach(el => {
    if (el.dataset.hudDetails) states.set(el.dataset.hudDetails, el.open)
  })
  const active = document.activeElement
  const ownsFocus = active instanceof HTMLElement && host.contains(active) && document.hasFocus()
  const detail = ownsFocus ? (active as HTMLElement).closest<HTMLDetailsElement>('details[data-hud-details]') : null
  const focusedKey = detail?.dataset.hudDetails
  const focusedAction = ownsFocus ? (active as HTMLElement).dataset.action : undefined
  const summaryFocused = detail && active instanceof HTMLElement && active.matches('summary')
  host.innerHTML = html
  let restore: HTMLDetailsElement | undefined
  host.querySelectorAll<HTMLDetailsElement>('details[data-hud-details]').forEach(el => {
    const key = el.dataset.hudDetails
    if (key && states.has(key)) el.open = states.get(key) === true
    if (key && key === focusedKey) restore = el
  })
  if (restore && summaryFocused) restore.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
  else if (focusedAction && (!detail || restore?.open)) {
    (restore ?? host).querySelector<HTMLElement>('[data-action="' + CSS.escape(focusedAction) + '"]')?.focus({ preventScroll: true })
  }
}

function refreshFieldGuideDom(keepReadingPosition = false) {
  const summary = document.getElementById('overlay-field-summary')
  const filters = document.getElementById('overlay-field-filters')
  const list = document.getElementById('overlay-field-list')
  const scroller = keepReadingPosition && list
    ? (getComputedStyle(list).overflowY === 'auto' ? list : list.closest<HTMLElement>('.overlay-scroll'))
    : null
  const before = scroller?.scrollTop ?? 0
  const anchors: { key: string; offset: number }[] = []
  const hadCardFocus = Boolean(keepReadingPosition && document.hasFocus() && list?.contains(document.activeElement))
  if (scroller && before > 0) {
    const viewport = scroller.getBoundingClientRect()
    list?.querySelectorAll<HTMLDetailsElement>('details[data-hud-details^="guide:"]').forEach(detail => {
      const card = detail.closest('article')
      const rect = card?.getBoundingClientRect()
      if (rect && detail.dataset.hudDetails && rect.bottom > viewport.top && rect.top < viewport.bottom) {
        anchors.push({ key: detail.dataset.hudDetails, offset: rect.top - viewport.top })
      }
    })
  }
  if (summary) replaceHudHtml(summary, overlayFieldSummary(zone.name, saved))
  if (filters) replaceHudHtml(filters, overlayFieldFilterChips(fieldFilter, saved))
  if (list) replaceHudHtml(list, overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll))
  if (scroller && list) {
    // A new Current area card may reorder the list. Keep a surviving visible card in place.
    scroller.scrollTop = before
    for (const { key, offset } of anchors) {
      const card = list.querySelector('[data-hud-details="' + CSS.escape(key) + '"]')?.closest('article')
      if (!card) continue
      scroller.scrollTop += card.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset
      break
    }
  }
  if (hadCardFocus && document.activeElement === document.body) {
    (filters?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      document.getElementById('overlay-field-query'))?.focus({ preventScroll: true })
  }
}

function ownsHudAction(action: string) {
  return document.hasFocus() && document.activeElement instanceof HTMLElement &&
    document.activeElement.dataset.action === action
}

function restoreFieldCardAction(action: string, id: string) {
  const current = root.querySelector<HTMLElement>('[data-action="' + CSS.escape(action + ':' + encodeURIComponent(id)) + '"]')
  const next = root.querySelector<HTMLElement>('#overlay-field-list [data-action^="' + action + ':"]')
  const filter = root.querySelector<HTMLElement>('[data-action="overlay-field-filter:' + fieldFilter + '"]')
  ;(current ?? next ?? filter)?.focus({ preventScroll: true })
}

type HudPosition = {
  itemKey: string
  scrolls: Map<string, { top: number; left: number }>
  disclosures: Map<string, boolean>
}
const hudPositions = new Map<OverlayTab, HudPosition>()
let renderedHud: { tab: OverlayTab; itemKey: string } | undefined

function hudDisclosureKey(el: HTMLDetailsElement) {
  return el.dataset.hudDetails ?? el.dataset.detailsKey
}

function saveHudPosition() {
  if (!renderedHud || !root.querySelector('.overlay-scroll')) return
  const position: HudPosition = { itemKey: renderedHud.itemKey, scrolls: new Map(), disclosures: new Map() }
  root.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach(el => {
    if (el.dataset.scrollKey) position.scrolls.set(el.dataset.scrollKey, { top: el.scrollTop, left: el.scrollLeft })
  })
  root.querySelectorAll<HTMLDetailsElement>('details[data-hud-details], details[data-details-key]').forEach(el => {
    const key = hudDisclosureKey(el)
    if (key) position.disclosures.set(key, el.open)
  })
  hudPositions.set(renderedHud.tab, position)
}

function restoreHudPosition(itemKey: string) {
  const position = hudPositions.get(tab)
  if (!position || position.itemKey !== itemKey) return
  root.querySelectorAll<HTMLDetailsElement>('details[data-hud-details], details[data-details-key]').forEach(el => {
    const key = hudDisclosureKey(el)
    if (key && position.disclosures.has(key)) el.open = position.disclosures.get(key) === true
  })
  root.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach(el => {
    const saved = position.scrolls.get(el.dataset.scrollKey ?? '')
    if (saved) {
      el.scrollTop = saved.top
      el.scrollLeft = saved.left
    }
  })
}

function render() {
  cancelOverlayDrag()
  saveHudPosition()
  const itemKey = tab === 'item' && inspection?.text ? inspection.id + ':' + inspection.text : ''
  if (tab !== 'currency') convMenuOpen = ''
  const html = overlayBody(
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
      currencyMode: currencyViewMode,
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
  if (renderedHud?.tab === tab && renderedHud.itemKey === itemKey) replaceHudHtml(root, html)
  else root.innerHTML = html
  renderedHud = { tab, itemKey }
  restoreHudPosition(itemKey)
  numbers.paint()
  refreshReturnQuote()
  const showNinja = desktop && tab === 'currency' && currencyViewMode === 'ninja'
  mountOverlayEconomyWeb(root, { active: showNinja, currencyUrl: showNinja ? pendingOverlayNinjaUrl : undefined })
  if (showNinja) pendingOverlayNinjaUrl = undefined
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
  if (verdict) verdict.innerHTML = overlayVerdict(parsed, saved, comparisonSlot, desktop)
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
  numbers.finish(false)
  rememberCheck()
  const retained = sample ? undefined : recentCaptures.find(row => row.raw.trim() === text.trim())?.check
  ++inspectionReadSerial
  const serial = ++pullSerial
  stopOverlayPriceCheck()
  historyOpen = false
  sampleActive = sample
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
  priceCheckFiltersOpen = true
  desk = newDesk()
  onlyActive = false
  priceCheckExpandedId = ''
  tab = 'item'
  syncNativeTab()
  saved = readState()
  const latestPrefs = readPreferences()
  defaultCurrency = latestPrefs.defaultCurrency
  pinnedCurrencies = latestPrefs.pinnedCurrencies
  stackQty = parsed ? itemQuantity(parsed) : 1
  if (parsed && canOpenItemPriceCheck(parsed)) {
    priceCheckDraft = retained?.draft ?? buildPriceCheckDraft(parsed, resolveTradeLeague())
    if (retained) {
      priceCheckResult = retained.result
      desk = retained.desk
      onlyActive = retained.onlyActive
      priceCheckFiltersOpen = retained.filtersOpen
      priceCheckDirty = retained.dirty
      priceCheckLeaguePinned = retained.leaguePinned
    }
  }
  render()
  if (sample) return
  if (parsed && canOpenItemPriceCheck(parsed)) {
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

function refreshCurrencyDom(updateCard = true, keepMarketRows = false) {
  if (tab !== 'currency') return
  const bundle = desktop ? marketBundle : null
  const preferred = selectedCurrency || lastVisibleCurrency
  const resolved = keepMarketRows ? undefined : resolveOverlaySelection(currencyQuery, preferred, inspection?.text ?? null, bundle)
  if (resolved) selectedCurrency = resolved.selected
  // No-match searches temporarily hide the card without erasing your place.
  if (selectedCurrency) lastVisibleCurrency = selectedCurrency

  const defaults = document.getElementById('overlay-currency-defaults')
  if (defaults) defaults.innerHTML = overlayCurrencyDefaultPills(defaultCurrency, activeLeague(), Boolean(marketBundle?.loading || refreshingEconomy))

  const cats = document.getElementById('overlay-cat-chips')
  // Category choices are static; update their state without replacing focused
  // buttons or collapsing the More categories disclosure on a quote refresh.
  const categoryQuery = overlayCurrencyCategoryKey(currencyQuery)
  cats?.querySelectorAll<HTMLButtonElement>('button[data-action^="overlay-cat:"]').forEach(button => {
    const term = overlayCurrencyCategoryKey(decodeURIComponent((button.dataset.action ?? '').slice('overlay-cat:'.length)))
    const active = term === categoryQuery
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
  })

  if (resolved) {
    const popular = document.getElementById('overlay-currency-popular')
    if (popular) replaceHudHtml(popular, currencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, defaultCurrency, selectedCurrency, pinnedCurrencies))
    const results = document.getElementById('overlay-currency-results')
    if (results) replaceHudHtml(results, overlayCurrencyResults(currencyQuery, bundle, defaultCurrency, selectedCurrency, resolved.results))
  } else {
    // Arrow navigation only changes selection. Keep the market rows mounted
    // and avoid recalculating every quote in a long group on each keystroke.
    const selectedAction = 'overlay-pick:' + encodeURIComponent(selectedCurrency)
    const popular = root.querySelectorAll<HTMLButtonElement>('#overlay-currency-popular .overlay-pop-pick')
    for (const button of popular) {
      const active = button.dataset.action === selectedAction
      button.setAttribute('aria-pressed', String(active))
      button.closest('.overlay-pop-row')?.classList.toggle('active', active)
    }
    const results = [...root.querySelectorAll<HTMLButtonElement>('#overlay-currency-results [role="option"]')]
    const selected = results.find(button => button.dataset.action === selectedAction)
    for (const button of results) {
      const active = button === selected
      button.classList.toggle('active', active)
      button.setAttribute('aria-selected', String(active))
      button.tabIndex = button === (selected ?? results[0]) ? 0 : -1
    }
  }

  const recent = document.getElementById('overlay-currency-recent')
  if (recent) replaceHudHtml(recent, overlayRecentCurrencies(recentCurrencies, selectedCurrency))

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
  if (card) replaceHudHtml(card, overlayCurrencyCard(selectedCurrency, stackQty, bundle, defaultCurrency, desktop, hasSession, pinnedCurrencies, convertTo, chartWindow, quickBag, convertFrom, convMenuOpen))
  numbers.paint()
}

type ConverterSide = 'from' | 'to'

function converterButton(side: ConverterSide) {
  return document.getElementById('overlay-conv-' + side + '-btn')
}

function converterMenu(side: ConverterSide) {
  return document.getElementById('overlay-conv-' + side + '-menu')
}

function converterFocusWasInside(side: ConverterSide) {
  const active = document.activeElement
  return document.hasFocus() && (active === converterButton(side) || converterMenu(side)?.contains(active)) === true
}

function openConverterMenu(side: ConverterSide, focus: boolean, edge?: 'first' | 'last') {
  convMenuOpen = side
  refreshCurrencyDom()
  if (!focus) return
  const menu = converterMenu(side)
  if (!menu) return
  const selected = edge === 'first' ? menu.querySelector<HTMLElement>('button:first-child')
    : edge === 'last' ? menu.querySelector<HTMLElement>('button:last-child')
    : menu.querySelector<HTMLElement>('button[aria-checked="true"]') ?? menu.querySelector<HTMLElement>('button')
  if (selected) {
    selected.focus({ preventScroll: true })
    revealWithinHud(selected, menu)
  }
}

function closeConverterMenu(restoreFocus = false) {
  const side = convMenuOpen
  if (!side) return
  convMenuOpen = ''
  if (restoreFocus && document.hasFocus()) converterButton(side)?.focus({ preventScroll: true })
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

// Update rates without replacing the buttons or taking input focus.
if (desktop && legacyWorkspaces.journal) window.setInterval(() => {
  const meta = root.querySelector('.overlay-session-meta')
  if (!meta || !saved?.session || saved.session.finishedAt || document.hidden) return
  const template = document.createElement('template')
  template.innerHTML = overlaySessionBar(saved, defaultCurrency)
  const next = template.content.querySelector('.overlay-session-meta')
  if (next && next.textContent !== meta.textContent) meta.replaceWith(next)
}, 30_000)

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

function applyMarketLeagueToDraft() {
  if (!marketBundle?.league || !priceCheckDraft || priceCheckDirty || priceCheckLeaguePinned ||
      priceCheckLoading || priceCheckResult || priceCheckDraft.league !== 'Standard') return
  const league = resolveTradeLeague()
  if (league !== priceCheckDraft.league) priceCheckDraft = { ...priceCheckDraft, league }
}

async function refreshEconomyOnline(force = false) {
  if (!desktop) return
  const prefs = readPreferences()
  const source = effectiveEconomySource(prefs.proxy)
  const key = JSON.stringify([source, prefs.league])
  if (refreshingEconomy && pendingMarket === key) return
  pendingMarket = key
  refreshingEconomy = true
  const serial = ++marketSerial
  if (marketBundle) marketBundle = { ...marketBundle, loading: true }
  refreshCurrencyDom(false)
  try {
    const bundle = await native.refreshOverlayEconomy(source, prefs.league || undefined, force)
    if (serial !== marketSerial) return
    if (!bundle || (prefs.league && bundle.league && bundle.league !== prefs.league)) {
      throw new Error('No matching economy update for this league.')
    }
    bundleKey = key
    marketBundle = {
      market: bundle?.market ?? null,
      snapshots: Array.isArray(bundle?.snapshots) ? bundle.snapshots : [],
      league: bundle?.league || prefs.league || '',
      loading: false,
    }
    if (bundle?.league && !prefs.league) {
      const latest = readPreferences()
      if (!latest.league && effectiveEconomySource(latest.proxy) === source) {
        try { replacePreferences({ ...latest, league: bundle.league }) } catch { /* ignore */ }
      }
    }
    if (!prefs.league) applyMarketLeagueToDraft()
    if (bundle?.warning && (force || Boolean(prefs.proxy))) notify(bundle.warning)
    else if (force && marketBundle.snapshots.some(s => s.league === marketBundle?.league &&
      s.quotes.length && !isStale(s))) notify('poe.ninja prices available.', true)
    else if (force) notify('No fresh poe.ninja prices for this league. Showing available history.')
  } catch (error) {
    if (serial !== marketSerial) return
    if (marketBundle) marketBundle = { ...marketBundle, loading: false,
      snapshots: marketBundle.snapshots.map(s => ({ ...s, warning: s.warning || 'Refresh failed. Showing saved prices.' })) }
    if (force) notify(String(error))
  } finally {
    if (serial === marketSerial) {
      pendingMarket = ''
      refreshingEconomy = false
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
  const prefs = readPreferences()
  defaultCurrency = prefs.defaultCurrency
  pinnedCurrencies = prefs.pinnedCurrencies
  const source = effectiveEconomySource(prefs.proxy)
  const key = JSON.stringify([source, prefs.league])
  if (pendingMarket === key) return
  pendingMarket = key
  refreshingEconomy = false
  const serial = ++marketSerial
  if (!marketBundle || key !== bundleKey) {
    marketBundle = { market: marketBundle?.market ?? null, snapshots: [], league: prefs.league || '', loading: true }
  }
  try {
    const bundle = await native.overlayMarketBundle(source, prefs.league || undefined)
    if (serial !== marketSerial) return
    bundleKey = key
    const snaps = Array.isArray(bundle?.snapshots) ? bundle.snapshots : []
    marketBundle = {
      market: bundle?.market ?? null,
      snapshots: snaps,
      league: bundle?.league || prefs.league || '',
      loading: false,
    }
    if (!prefs.league) applyMarketLeagueToDraft()
    if (!snaps.length && Boolean(prefs.proxy)) void refreshEconomyOnline(false)
  } catch {
    if (serial !== marketSerial) return
    marketBundle = marketBundle && bundleKey === key
      ? { ...marketBundle, loading: false, snapshots: marketBundle.snapshots.map(s => ({ ...s, warning: 'Saved prices could not be reloaded.' })) }
      : { market: null, snapshots: [], league: prefs.league || '', loading: false }
    marketBundleRequested = false
  } finally {
    if (serial === marketSerial) pendingMarket = ''
  }
  refreshCurrencyDom()
  refreshItemPriceDom()
  refreshPriceCheckDom()
  const slot = document.getElementById('overlay-session-slot')
  if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
}

function releaseNinjaInputFocus() {
  if (!ninjaInputFocused) return
  ninjaInputFocused = false
  if (desktop) void native.releaseOverlayInput().catch(() => undefined)
}

function openTab(next: OverlayTab) {
  numbers.finish()
  releaseNinjaInputFocus()
  historyOpen = false
  closeConverterMenu()
  if (tab === next && (inspection || openedViaTab) && root.firstElementChild) {
    refreshHistoryMenuDom()
    if (next === 'item') {
      const parsed = inspection?.text ? safeItem(inspection.text) : undefined
      if (parsed && canOpenItemPriceCheck(parsed) && !priceCheckDraft) {
        priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
        ensureTradeLeagues()
      }
    } else if (next === 'currency' && !marketBundleRequested) {
      void loadMarketBundle()
    }
    if (next === 'currency' && currencyViewMode === 'ninja') refreshOverlayEconomyBounds()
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
    if (parsed && canOpenItemPriceCheck(parsed) && !priceCheckDraft) {
      priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
      ensureTradeLeagues()
    }
  } else if (next === 'currency' && desktop && currencyViewMode === 'ninja' && inspection?.text) {
    const resolved = resolveCopiedNinjaCurrencyUrl(inspection.text, resolveTradeLeague(), marketBundle?.snapshots ?? [])
    if (resolved) {
      pendingOverlayNinjaUrl = resolved
      queueOverlayNinjaCurrency(resolved)
    }
    ensureTradeLeagues()
  } else if (next === 'currency' && desktop) {
    ensureTradeLeagues()
  }
  marketBundleRequested = false
  render()
  void loadMarketBundle(true)
}

async function pull() {
  cancelOverlayDrag()
  const readSerial = ++inspectionReadSerial
  let capture: Inspection | null
  try {
    capture = await native.readInspection()
  } catch (error) {
    if (readSerial === inspectionReadSerial) throw error
    return
  }
  if (readSerial !== inspectionReadSerial) return
  numbers.finish(false)
  const serial = ++pullSerial
  hudPositions.clear()
  renderedHud = undefined
  dismissNotices('price-check')
  rememberCheck()
  stopOverlayPriceCheck()
  sampleActive = false
  inspection = capture
  insight = undefined
  comparisonSlot = undefined
  marketBundleRequested = false
  currencyQuery = ''
  selectedCurrency = ''
  lastVisibleCurrency = ''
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
  priceCheckFiltersOpen = true
  desk = newDesk()
  onlyActive = false
  priceCheckExpandedId = ''
  historyOpen = false
  if (!capture) {
    openedViaTab = false
    overlayPinned = false
    pendingOverlayNinjaUrl = undefined
    ninjaInputFocused = false
    saved = undefined
    ++marketSerial
    pendingMarket = ''
    refreshingEconomy = false
    marketBundle = undefined
    hideOverlayEconomyWeb()
    root.replaceChildren()
    return
  }
  ninjaInputFocused = false
  if (capture.text) recordCapture(capture.text)
  const requestedTab = (capture as Inspection & { tab?: string | null }).tab
  const initialTab: OverlayTab = typeof requestedTab === 'string' && isOverlayTab(requestedTab) ? requestedTab : 'item'
  const directCurrencyUrl = typeof capture.currency_url === 'string' && capture.currency_url ? capture.currency_url : undefined
  if (directCurrencyUrl) {
    currencyViewMode = 'ninja'
    pendingOverlayNinjaUrl = directCurrencyUrl
  } else {
    pendingOverlayNinjaUrl = undefined
  }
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
  if (parsed && canOpenItemPriceCheck(parsed)) {
    priceCheckDraft = buildPriceCheckDraft(parsed, resolveTradeLeague())
  }
  render()
  await native.showInspection(capture.id)
  if (serial !== pullSerial) return
  if (desktop && tab === 'currency' && currencyViewMode === 'ninja') refreshOverlayEconomyBounds()
  void loadMarketBundle(true)
  if (tab === 'currency') ensureTradeLeagues()
  if (tab === 'item' && parsed && canOpenItemPriceCheck(parsed)) {
    ensureTradeLeagues()
    if (desktop && latestPrefs.autoPriceCheck && isAutoCheckableItem(parsed)) {
      priceCheckTimer = window.setTimeout(() => {
        priceCheckTimer = undefined
        if (serial === pullSerial && tab === 'item' && !priceCheckDirty && readPreferences().autoPriceCheck) void runOverlayPriceCheck(false)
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
  try {
    const latest = readPreferences()
    latest.defaultCurrency = next
    replacePreferences(latest)
    defaultCurrency = next
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Windows could not save Lumina’s settings.')
    return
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
  if (retiredJournalAction(action)) return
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
    if (desktop) {
      void native.resetOverlayPosition()
        .then(() => { if (tab === 'currency' && currencyViewMode === 'ninja') refreshOverlayEconomyBounds() })
        .catch(() => undefined)
    }
    notify('Overlay centered.', true)
    return
  }
  if (action === 'overlay-history-toggle') {
    historyOpen = !historyOpen
    refreshHistoryMenuDom()
    refreshOverlayEconomyBounds()
    if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-history-toggle"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-history-pick') {
    const id = decodeURIComponent(target)
    const entry = recentCaptures.find(row => row.id === id)
    if (entry) selectOverlayItem(entry.raw)
    return
  }
  if (action === 'overlay-compare-drops') {
    const active = safeItem(inspection?.text ?? '')
    if (!active) return
    const snapshot = saved ?? readState()
    if (sampleActive) return sampleComparison(root, snapshot)
    const build = readPreferences().character
    const goals = build ? matchingUpgradeGoals(active).filter(g => g.buildId === build) : []
    const goal = goals.length === 1 ? goals[0] : undefined
    return openDropCompare(root, {
      active, saved: snapshot, slot: comparisonSlot, goal,
      sources: [
        ...recentCaptures.map(c => ({raw: c.raw, source: 'Capture'})),
        ...(goal?.savedCandidates ?? []).map(c => ({raw: c.raw, source: 'Saved goal', askingPrice: c.askingPrice})),
      ],
      inspect: item => selectOverlayItem(item.raw),
    })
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
    comparisonSlot = switchOverlayBaseline(root, inspection?.text ?? null, saved, target, !desktop, desktop) ?? comparisonSlot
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
    currencyQuery = !term || overlayCurrencyCategoryKey(currencyQuery) === overlayCurrencyCategoryKey(term) ? '' : term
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
    if (convMenuOpen === target) closeConverterMenu(converterFocusWasInside(target))
    else openConverterMenu(target, converterFocusWasInside(target))
    return
  }
  if (action === 'overlay-conv-pick') {
    const [side, encoded] = target.split(':', 2)
    if ((side !== 'from' && side !== 'to') || !encoded) return
    const picked = decodeURIComponent(encoded).trim()
    if (!picked) return
    const restore = converterFocusWasInside(side)
    if (side === 'from') convertFrom = picked
    else convertTo = picked
    closeConverterMenu(restore)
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
  if (action === 'overlay-start-session') {
    let dropped = 0
    const ok = mutateSaved(latest => {
      const result = beginSession(latest, 'Mapping session')
      dropped = result?.dropped ?? 0
      return !!result
    })
    if (ok) {
      render()
      notify(dropped ? 'Session started. Oldest sessions removed at the archive limit · ' + dropped : 'Mapping session started.', true)
    }
    return
  }
  if (action === 'overlay-log-map' || action === 'overlay-stop-map' || action === 'overlay-track-stone') {
    const stone = action === 'overlay-track-stone' ? waystoneName(safeItem(inspection?.text ?? '')) : ''
    if (action === 'overlay-track-stone' && !stone) return
    let started = false
    let dropped = 0
    const ok = mutateSaved(latest => {
      const event = action === 'overlay-stop-map' ? mapStop(latest.session) : mapStart(stone || zone.name || '')
      if (!event) return false
      if (!latest.session || latest.session.finishedAt) {
        if (!stone) return false
        const result = beginSession(latest, 'Mapping session', event)
        started = !!result
        dropped = result?.dropped ?? 0
        return started
      }
      return appendSessionEntries(latest.session, [event]).added > 0
    })
    if (ok) {
      if (started) render()
      else refreshItemComparisonDom()
      notify(dropped ? 'Timer started. Oldest sessions removed at the archive limit · ' + dropped :
        action === 'overlay-stop-map' ? 'Map time recorded.' : 'Map timer started.', true)
    }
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
    refreshFieldGuideDom()
    return
  }
  if (action === 'overlay-field-more' || action === 'overlay-field-less') {
    const focusAction = ownsHudAction(action)
    const guides = '#overlay-field-list [data-hud-details^="guide:"] > summary'
    const shown = root.querySelectorAll(guides).length
    fieldShowAll = action === 'overlay-field-more'
    refreshFieldGuideDom()
    if (focusAction) {
      const next = fieldShowAll ? root.querySelectorAll<HTMLElement>(guides)[shown] : undefined
      const button = root.querySelector<HTMLElement>('[data-action="overlay-field-' + (fieldShowAll ? 'less' : 'more') + '"]')
      ;(next ?? button)?.focus()
    }
    return
  }
  if (action === 'overlay-field-reset') {
    fieldFilter = 'all'
    fieldQuery = ''
    fieldShowAll = false
    const input = document.getElementById('overlay-field-query') as HTMLInputElement | null
    if (input) input.value = ''
    const focusAction = ownsHudAction(action)
    refreshFieldGuideDom()
    if (focusAction) root.querySelector<HTMLElement>('[data-action="overlay-field-filter:all"]')?.focus({ preventScroll: true })
    return
  }
  if (action === 'overlay-pin-guide') {
    const id = decodeURIComponent(target)
    const entry = guides.find(guide => guide.id === id)
    if (!entry) return
    const focusAction = ownsHudAction(action + ':' + target)
    let pinnedNow = false
    const ok = mutateSaved(latest => {
      const exists = latest.pinned.includes(id)
      latest.pinned = exists ? latest.pinned.filter(row => row !== id) : [...latest.pinned, id]
      pinnedNow = !exists
      return true
    })
    if (!ok || !saved) return
    refreshFieldGuideDom()
    const live = document.getElementById('overlay-field-live')
    const msg = (pinnedNow ? 'Pinned ' : 'Unpinned ') + entry.name + '.'
    if (live) live.textContent = msg
    notify(msg, true)
    if (focusAction) restoreFieldCardAction(action, id)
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
    const focusAction = ownsHudAction(action + ':' + target)
    let claimed = false
    const ok = mutateSaved(latest => {
      const campaign = activeCampaign(latest)
      const exists = campaign.checked.includes(id)
      campaign.checked = exists ? campaign.checked.filter(entry => entry !== id) : [...campaign.checked, id]
      claimed = !exists
      return true
    })
    if (!ok || !saved) return
    refreshFieldGuideDom()
    const live = document.getElementById('overlay-field-live')
    const msg = (claimed ? 'Marked ' : 'Reopened ') + entry.name + (claimed ? ' claimed.' : '.')
    if (live) live.textContent = msg
    notify(msg, true)
    if (focusAction) restoreFieldCardAction(action, id)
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
    if (sub === 'bulk-pay' && priceCheckDraft) {
      const previous = priceCheckDraft
      const updated = applyPriceCheckDraftControl(previous, undefined, 'trade-option', 'bulkHave:' + target)
      if (updated) {
        priceCheckDraft = { ...previous, tradeOptions: updated.draft.tradeOptions }
        refreshResultsBoard()
      }
      return
    }
    if (sub === 'preview-search' && desktop && priceCheckDraft && !priceCheckLoading && !priceCheckLoadingMore && cooldownRemainingSecs() === 0) {
      return runPriceCraftPreviewSearch(priceCheckDraft, 'ov-pc', native.tradePriceCheck, refreshResultsBoard, scheduleCooldownTick)
    }
    if (sub.startsWith('preview-') && priceCheckDraft && applyPriceCraftPreviewControl(priceCheckDraft, 'ov-pc', sub, target)) {
      refreshResultsBoard()
      return
    }
    switch (action) {
      case 'ov-pc-cancel':
        return cancelOverlayPriceCheck()
      case 'ov-pc-clear':
        stopOverlayPriceCheck()
        priceCheckResult = undefined
        priceCheckExpandedId = ''
        priceCheckDirty = false
        priceCheckFiltersOpen = true
        desk = { ...newDesk(), pin: desk.pin }
        onlyActive = false
        refreshPriceCheckDom()
        if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="ov-pc-filters"]')?.focus({ preventScroll: true })
        return
    }
    if (sub === 'item-reference' && priceCheckDraft && inspection?.text) {
      if (safeItem(inspection.text)?.raw !== priceCheckDraft.itemKey) return
      const url = priceCheckReferenceUrl(priceCheckDraft, target)
      if (url) return desktop ? Promise.resolve(native.reference(url)).then(() => native.dismiss()) : native.reference(url)
      return
    }
    if (sub === 'open-bulk' && priceCheckDraft && inspection?.text) {
      const inspected = safeItem(inspection.text)
      if (inspected?.raw !== priceCheckDraft.itemKey) return
      const link = buildBulkTradeLink(priceCheckDraft)
      if (!link) return notify('No verified bulk-Trade item tag for this capture.')
      return desktop ? Promise.resolve(native.reference(link.url)).then(() => native.dismiss()) : native.reference(link.url)
    }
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
      if (priceCheckLeagueMenuOpen) closeLeagueMenu(true)
      else {
        priceCheckLeagueMenuOpen = true
        refreshPriceCheckDom()
        moveLeagueMenuFocus('selected')
      }
      return
    }
    if (sub === 'league-pick' && priceCheckDraft) {
      const leagueId = decodeURIComponent(target).trim()
      if (leagueId) {
        priceCheckLeaguePinned = true
        if (leagueId !== priceCheckDraft.league) {
          priceCheckDraft = { ...priceCheckDraft, league: leagueId, broadened: undefined }
          priceCheckDirty = true
        }
      }
      closeLeagueMenu(true)
      refreshPriceCheckDom()
      return
    }
    if (sub === 'link' && priceCheckResult?.trade_url) {
      return navigator.clipboard.writeText(priceCheckResult.trade_url).then(() => notify('Submitted Trade link copied.', { scope: 'price-check', success: true, durationMs: 1800 }))
    }
    if (sub === 'active') {
      onlyActive = !onlyActive
      root.querySelector('.pc-filters-drawer')?.classList.toggle('only-active', onlyActive)
      root.querySelector('[data-action="ov-pc-active"]')?.setAttribute('aria-pressed', String(onlyActive))
      return
    }
    if (sub === 'swap' && priceCheckResult?.alternate) {
      if (priceCheckLoading || priceCheckLoadingMore) return
      if (priceCheckDirty) return notify('Undo edits or search your changes before switching samples.')
      priceCheckResult = swapComparison(priceCheckResult, desk.excluded)
      priceCheckDraft = priceCheckResult.draft
      priceCheckExpandedId = ''
      desk = { ...desk, excluded: priceCheckResult.excluded ?? [] }
      return refreshPriceCheckDom()
    }
    if (sub === 'unpin' && desk.pin) {
      desk = { ...desk, pin: undefined }
      return refreshPriceCheckDom()
    }
    if (sub === 'restore' && desk.pin && priceCheckDraft) {
      const pin = desk.pin
      desk = reusePinnedDeskSettings(priceCheckResult, desk)
      priceCheckDraft = pin.draft
      priceCheckDirty = Boolean(priceCheckResult && priceCheckDraft !== priceCheckResult.draft)
      priceCheckFiltersOpen = true
      priceCheckLeaguePinned = true
      onlyActive = false
      return refreshPriceCheckDom()
    }
    if (priceCheckResult && priceCheckDraft) {
      const result = priceCheckResult
      let handled = true
      if (sub === 'sample' && (target === 'all' || target === 'day' || target === 'instant' || target === 'present')) desk = { ...desk, sample: target }
      else if (sub === 'sort' && (target === 'trade' || target === 'price' || target === 'newest')) desk = { ...desk, order: target }
      else if (sub === 'unit') desk = { ...desk, unit: target === 'ex' ? 'Exalted Orb' : target === 'div' ? 'Divine Orb' : target === 'chaos' ? 'Chaos Orb' : undefined }
      else if (sub === 'sellers') desk = { ...desk, onePerSeller: !(desk.onePerSeller ?? result.draft.collapseByAccount) }
      else if (sub === 'low') desk = { ...desk, includeLow: !desk.includeLow }
      else if (sub === 'exclude') {
        const id = decodeURIComponent(target)
        if (result.listings.some(row => row.id === id) && !desk.excluded.includes(id)) {
          desk = { ...desk, excluded: [...desk.excluded, id] }
        }
        priceCheckExpandedId = ''
      } else if (sub === 'undo-hide') desk = { ...desk, excluded: [] }
      else if (sub === 'pin') {
        const a = getDeskAnalysis()
        if (a) desk = pinDeskEstimate(result, result.draft, desk, a)
      } else if (sub === 'revert') {
        priceCheckDraft = result.draft
        priceCheckDirty = false
        priceCheckFiltersOpen = true
        priceCheckLeaguePinned = true
        onlyActive = false
      } else handled = false
      if (handled) {
        if (sub === 'sort') {
          root.querySelector('.desk-scroll')?.scrollTo(0, 0)
          return orderListings()
        }
        if (sub === 'revert') return refreshPriceCheckDom()
        return refreshResultsBoard(['sample', 'unit'].includes(sub))
      }
    }
    if (sub === 'visit') {
      const url = sellerTradeUrl(priceCheckResult, decodeURIComponent(target))
      if (!url) return notify('Buyout unavailable. Refresh the listings.')
      return desktop ? Promise.resolve(native.reference(url)).then(() => native.dismiss()) : native.reference(url)
    }
    if (sub === 'expand') return expandListing(decodeURIComponent(target))
    if (sub === 'whisper') {
      const id = decodeURIComponent(target)
      const listing = priceCheckResult?.listings.find(l => l.id === id)
      if (!listing?.whisper) return notify('No whisper available for this listing.')
      return navigator.clipboard.writeText(listing.whisper).then(() => notify('Whisper copied.', true))
    }
    if (sub === 'copy' && priceCheckDraft && priceCheckResult) {
      const analysis = getDeskAnalysis()
      if (!analysis?.copyText) return notify('No price summary to copy.')
      return navigator.clipboard.writeText(analysis.copyText).then(() => notify('Price estimate copied.', { scope: 'price-check', success: true, durationMs: 1800 }))
    }
    if (sub === 'log' && priceCheckDraft && priceCheckResult) {
      const analysis = getDeskAnalysis()
      const payload = analysis?.logPayload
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
      if (ok) notify('Logged price check to session.', { scope: 'price-check', success: true, durationMs: 1800 })
      return
    }
    if (priceCheckDraft && (sub === 'tol' || sub === 'boundMode' || sub === 'bulk' || sub === 'row-snap' || sub === 'origin' || sub === 'status' || sub === 'currency' || sub === 'corrupted' || sub === 'opt' || sub === 'trade-option' || sub === 'relax' || sub === 'reset')) {
      const parsed = (sub === 'reset' || (sub === 'bulk' && target === 'smart')) && inspection?.text ? safeItem(inspection.text) : undefined
      const updated = applyPriceCheckDraftControl(priceCheckDraft, parsed, sub, target)
      if (!updated) return
      if (sub === 'reset' || sub === 'bulk') {
        onlyActive = false
        root.querySelector('.pc-filter-list')?.scrollTo(0, 0)
      }
      priceCheckDraft = updated.draft
      priceCheckDirty = sub !== 'reset' ? true : Boolean(priceCheckResult && (
        updated.draft.league !== priceCheckResult.draft.league ||
        JSON.stringify(updated.draft.listingFilters) !== JSON.stringify(priceCheckResult.draft.listingFilters) ||
        JSON.stringify(compilePriceCheckQuery(updated.draft).payload) !== JSON.stringify(compilePriceCheckQuery(priceCheckResult.draft).payload)
      ))
      if (sub === 'tol' || sub === 'boundMode' || (sub === 'bulk' && target === 'at-least' && !root.querySelector('.only-active'))) refreshRollBounds()
      else refreshDraftControls()
      if (updated.shouldSearch) return runOverlayPriceCheck(false)
      return
    }
    return
  }
  if (action === 'overlay-trade-search') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (!parsed) return
    if (priceCheckDraft) {
      const problem = draftProblem(priceCheckDraft)
      if (problem) return notify(problem)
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
  if (action === 'overlay-ninja-pick') {
    releaseNinjaInputFocus()
    const picked = decodeURIComponent(target).trim()
    if (!picked) return
    selectedCurrency = picked
    const resolved = resolveNinjaCurrencyUrl(picked, resolveTradeLeague(), marketBundle?.snapshots ?? [])
    if (!resolved) {
      notify('No exact PoE Ninja page found for ' + picked + ' in ' + resolveTradeLeague() + ' — opening Economy.', { durationMs: 3200 })
    }
    queueOverlayNinjaCurrency(resolved)
    render()
    return
  }
  switch (name) {
    case 'overlay-clear-item':
      ++inspectionReadSerial
      ++pullSerial
      numbers.finish(false)
      rememberCheck()
      stopOverlayPriceCheck()
      sampleActive = false
      desk = newDesk()
      onlyActive = false
      inspection = inspection ? { ...inspection, text: null } : null
      openedViaTab = true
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
      priceCheckFiltersOpen = true
      historyOpen = false
      render()
      if (!desktop) root.querySelector<HTMLButtonElement>('[data-action="overlay-try-sample"]')?.focus({ preventScroll: true })
      return
    case 'overlay-currency-mode:ninja':
      currencyViewMode = 'ninja'
      if (inspection?.text) {
        const resolved = resolveCopiedNinjaCurrencyUrl(inspection.text, resolveTradeLeague(), marketBundle?.snapshots ?? [])
        pendingOverlayNinjaUrl = resolved
        if (!resolved && safeItem(inspection.text)?.rarity === 'Currency') queueOverlayNinjaCurrency(undefined)
      }
      render()
      return
    case 'overlay-currency-mode:offline':
      releaseNinjaInputFocus()
      currencyViewMode = 'offline'
      hideOverlayEconomyWeb()
      render()
      if (!desktop) focusCurrencySearch()
      return
    case 'overlay-ninja-back':
      releaseNinjaInputFocus()
      sendOverlayNinjaAction('back')
      return
    case 'overlay-ninja-reload':
      releaseNinjaInputFocus()
      sendOverlayNinjaAction('reload')
      return
    case 'overlay-ninja-section:economy':
      releaseNinjaInputFocus()
      sendOverlayNinjaSection('economy')
      return
    case 'overlay-ninja-section:menu':
      releaseNinjaInputFocus()
      sendOverlayNinjaSection('menu')
      return
    case 'overlay-ninja-focus':
      if (desktop && currencyViewMode === 'ninja') {
        void sendOverlayNinjaAction('focus-search').then(ok => {
          if (!ok) {
            ninjaInputFocused = false
            return
          }
          return native.focusOverlayInput()
            .then(() => { ninjaInputFocused = true })
            .catch(() => { ninjaInputFocused = false })
        })
      }
      return
    case 'overlay-ninja-open-selected': {
      releaseNinjaInputFocus()
      const picked = selectedCurrency || lastVisibleCurrency
      if (!picked) return
      const resolved = resolveNinjaCurrencyUrl(picked, resolveTradeLeague(), marketBundle?.snapshots ?? [])
      if (!resolved) {
        notify('No exact PoE Ninja page found for ' + picked + ' in ' + resolveTradeLeague() + '.', { durationMs: 3000 })
        return
      }
      currencyViewMode = 'ninja'
      tab = 'currency'
      selectedCurrency = picked
      pendingOverlayNinjaUrl = resolved
      queueOverlayNinjaCurrency(resolved)
      syncNativeTab()
      render()
      if (desktop) return loadMarketBundle()
      return
    }
    case 'overlay-open-copied-ninja': {
      releaseNinjaInputFocus()
      const item = inspection?.text ? safeItem(inspection.text) : undefined
      if (!item) return
      const resolved = resolveCopiedNinjaCurrencyUrl(item.raw, resolveTradeLeague(), marketBundle?.snapshots ?? [])
        ?? resolveNinjaCurrencyUrl(item.name, resolveTradeLeague(), marketBundle?.snapshots ?? [])
      currencyViewMode = 'ninja'
      tab = 'currency'
      selectedCurrency = item.name
      pendingOverlayNinjaUrl = resolved
      queueOverlayNinjaCurrency(resolved)
      syncNativeTab()
      render()
      if (desktop) return loadMarketBundle()
      return
    }
    case 'overlay-ninja-external':
      releaseNinjaInputFocus()
      return desktop
        ? Promise.resolve(native.reference(currentOverlayNinjaUrl())).then(() => {
            hideOverlayEconomyWeb()
            return native.dismiss()
          })
        : (hideOverlayEconomyWeb(), void native.reference(currentOverlayNinjaUrl()))
    case 'overlay-tab:item': case 'overlay-tab:currency': case 'overlay-tab:field': {
      const switchingTab = tab !== target
      numbers.finish()
      releaseNinjaInputFocus()
      closeConverterMenu()
      historyOpen = false
      priceCheckLeagueMenuOpen = false
      tab = target as OverlayTab
      if (switchingTab && tab === 'currency' && desktop && currencyViewMode === 'ninja' && inspection?.text) {
        const resolved = resolveCopiedNinjaCurrencyUrl(inspection.text, resolveTradeLeague(), marketBundle?.snapshots ?? [])
        if (resolved) {
          pendingOverlayNinjaUrl = resolved
          queueOverlayNinjaCurrency(resolved)
        }
      }
      if (tab === 'currency') ensureTradeLeagues()
      syncNativeTab()
      render()
      if (tab === 'currency' && currencyViewMode === 'offline' && !desktop) {
        focusCurrencySearch()
      } else {
        root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')?.focus({ preventScroll: true })
      }
      if (switchingTab && tab === 'currency' && desktop) return loadMarketBundle()
      return
    }
    case 'overlay-criteria':
      if (!inspection?.text) return
      if (priceCheckDraft && draftProblem(priceCheckDraft)) return notify(draftProblem(priceCheckDraft))
      return copyOverlayCriteria(root, inspection.text, priceCheckDraft ? compilePriceCheckQuery(priceCheckDraft).summary : undefined).then(copied => {
        if (copied) notify('Trade criteria copied.', { scope: 'price-check', success: true, durationMs: 1800 })
      })
    case 'overlay-page:economy': return desktop ? native.openPanel('economy') : (hideOverlayEconomyWeb(), location.assign('/?page=economy'))
    case 'overlay-page:guides': return desktop ? native.openPanel('guides') : (hideOverlayEconomyWeb(), location.assign('/?page=guides'))
    case 'overlay-goal-planner': case 'overlay-page:builds': return desktop ? native.openPanel('builds') : (hideOverlayEconomyWeb(), location.assign('/?page=builds'))
    case 'overlay-page:settings': return desktop ? native.openPanel('settings') : (hideOverlayEconomyWeb(), location.assign('/?page=settings'))
    case 'overlay-workbench': if (desktop && inspection?.text && safeItem(inspection.text)) return native.workbench(inspection.text, comparisonSlot, { league: priceCheckDraft?.league || activeLeague() || undefined }); return
    case 'overlay-compare-open': if (desktop && inspection?.text && safeItem(inspection.text)) return native.workbench(inspection.text, comparisonSlot, { league: priceCheckDraft?.league || activeLeague() || undefined, dest: 'baselines' }); return
    case 'overlay-compare-planner': {
      const item = desktop && inspection?.text ? safeItem(inspection.text) : undefined
      if (!item || !canHandOffPobItem(item)) return
      return native.workbench(item.raw, undefined, { league: priceCheckDraft?.league || activeLeague() || undefined, dest: 'pob-preview' })
    }
    case 'close-overlay': ninjaInputFocused = false; hideOverlayEconomyWeb(); return desktop ? native.dismiss() : root.replaceChildren()
  }
}

const editableSelector = 'input[type="text"], input[type="search"], input[type="number"], input:not([type]), textarea'

function isEditableTarget(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && target.matches(editableSelector)
}

function releaseInputFocus(input: HTMLElement) {
  input.blur()
  if (desktop) void native.releaseOverlayInput().catch(() => undefined)
}

let dragState: { pointerId: number; el: HTMLElement; lastX: number; lastY: number; dx: number; dy: number; raf: number } | undefined

function cancelOverlayDrag() {
  if (!dragState) return
  if (dragState.raf) window.cancelAnimationFrame(dragState.raf)
  dragState.el.classList.remove('is-dragging')
  dragState = undefined
}

const OVERLAY_ZOOM = 1.3

function flushOverlayDrag() {
  if (!dragState) return
  dragState.raf = 0
  const { dx, dy } = dragState
  if (dx === 0 && dy === 0) return
  dragState.dx = 0
  dragState.dy = 0
  const scale = (window.devicePixelRatio || 1) / OVERLAY_ZOOM
  void native.moveOverlayBy(Math.round(dx * scale), Math.round(dy * scale))
    .then(moved => {
      if (moved !== overlayMoved) {
        overlayMoved = moved
        document.getElementById('overlay-center-btn')?.classList.toggle('hidden', !overlayMoved)
      }
    })
    .catch(() => undefined)
}

function numberField(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const input = target instanceof HTMLInputElement ? target : target.closest('label')?.control
  if (input instanceof HTMLInputElement && input.type === 'number' &&
      (input.dataset.pcPrefix === 'ov-pc' || input.dataset.bulkMinimum === 'ov-pc' || input.id === 'overlay-stack-qty')) return input
}

root.addEventListener('mousedown', event => {
  if (event.button === 0 && document.activeElement === event.target && document.hasFocus()) return
  if (desktop && numberField(event.target)) event.preventDefault()
})

root.addEventListener('pointerdown', event => {
  if (!desktop) return
  numbers.finish()
  const active = document.activeElement
  if (numberField(event.target)) {
    if (event.button === 0 && active === event.target && document.hasFocus()) return
    event.preventDefault()
    if (isEditableTarget(active)) releaseInputFocus(active)
    return
  }
  if (event.button !== 0) return
  const target = event.target instanceof Element ? event.target : null
  const editableTarget = target?.closest(editableSelector)
  if (editableTarget) {
    ninjaInputFocused = false
    void native.focusOverlayInput().catch(() => undefined)
    return
  }
  if (!target?.closest('[data-action="overlay-ninja-focus"]')) releaseNinjaInputFocus()
  if (isEditableTarget(active)) releaseInputFocus(active)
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
  // Windows reports no polled buttons on moves during a filtered HUD press.
  // The matching release is routed to this WebView even outside its bounds.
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

window.addEventListener('pointerup', endOverlayDrag)
window.addEventListener('pointercancel', endOverlayDrag)
window.addEventListener('lostpointercapture', endOverlayDrag)
window.addEventListener('blur', cancelOverlayDrag)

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
    targetEl.closest('.pc-filter-row')?.classList.toggle('is-checked', targetEl.checked)
    markDraftChanged()
  }
})

root.addEventListener('focusin', event => {
  if (!convMenuOpen || !(event.target instanceof Element)) return
  const wrapper = converterButton(convMenuOpen)?.parentElement
  if (!wrapper?.contains(event.target)) closeConverterMenu()
})

root.addEventListener('click', event => {
  const input = desktop && numberField(event.target)
  if (input) {
    event.preventDefault()
    if (!input.disabled && !input.readOnly && (document.activeElement !== input || !document.hasFocus())) {
      numbers.open(input, inspection?.id ?? 0)
    }
    return
  }
  const el = event.target as Element
  if (convMenuOpen && !el.closest('.overlay-conv-pick-wrap')) closeConverterMenu()
  if (historyOpen && !el.closest('#overlay-history-wrap')) {
    historyOpen = false
    refreshHistoryMenuDom()
    refreshOverlayEconomyBounds()
  }
  if (priceCheckLeagueMenuOpen && !el.closest('.pc-league-wrap')) closeLeagueMenu()
  const action = el.closest<HTMLElement>('[data-action]')?.dataset.action
  if (!action) return
  void Promise.resolve(act(action)).catch(error => notify(String(error)))
})

root.addEventListener('wheel', event => {
  numbers.finish()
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
  if (input.dataset.pcPrefix === 'ov-pc' && priceCheckDraft) adjustPriceBound(input, event)
}, { passive: false })

root.addEventListener('contextmenu', event => clearPriceBound(event, 'ov-pc'))

root.addEventListener('input', event => {
  const stockEdit = event.target instanceof Element ? readBulkStockEdit(event.target, 'ov-pc') : undefined
  if (stockEdit) {
    if (stockEdit.valid && priceCheckDraft) {
      const previous = priceCheckDraft
      const updated = applyPriceCheckDraftControl(previous, undefined, 'trade-option', 'minimumStock:' + stockEdit.value)
      if (updated) priceCheckDraft = { ...previous, tradeOptions: updated.draft.tradeOptions }
    }
    return
  }
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.dataset.pcPrefix === 'ov-pc' && (input.dataset.pcBound || input.dataset.price) && priceCheckDraft) {
    const kind = input.dataset.pcKind === 'prop' ? 'prop' : 'stat'
    const key = input.dataset.pcKey || ''
    const bound = input.dataset.pcBound === 'max' ? 'max' : 'min'
    const priceKey = input.dataset.price
    const trimmedPrice = input.value.trim()
    const parsedPrice = trimmedPrice === '' ? undefined : Number(trimmedPrice)
    priceCheckDraft = priceKey === 'priceMin' || priceKey === 'priceMax'
      ? { ...priceCheckDraft, [priceKey]: parsedPrice !== undefined && Number.isFinite(parsedPrice) ? parsedPrice : undefined, broadened: undefined }
      : updatePriceCheckBound(priceCheckDraft, kind, key, bound, input.value)
    markDraftChanged()
    if (input.value.trim()) {
      const rowEl = input.closest('.pc-filter-row')
      const chk = rowEl?.querySelector<HTMLInputElement>('input[type="checkbox"]')
      if (chk && !chk.checked) {
        chk.checked = true
        rowEl?.classList.add('is-checked')
      }
    }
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
    if (list) replaceHudHtml(list, overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter, fieldShowAll))
  }
})

window.addEventListener('keydown', event => {
  if (event.isComposing) return
  const cancelFirst = event.key === 'Escape' && (priceCheckLoading || priceCheckLoadingMore)
  if (numbers.handleKey(event)) return
  if (!cancelFirst && ((event.key === 'Escape' && root.querySelector('#drop-compare[open]')) || handleOverlayHelp(event, root))) return
  const modalBlocking = event.key !== 'Escape' && Boolean(root.querySelector?.('#drop-compare[open], #hud-keys:popover-open'))
  if (modalBlocking) return
  const leagueControl = tab === 'item' && event.target instanceof HTMLElement &&
    event.target.closest('.pc-league-wrap')
  if (leagueControl && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const inMenu = event.target instanceof HTMLElement && Boolean(event.target.closest('.pc-league-menu'))
    if (priceCheckLeagueMenuOpen && event.key === 'Tab') {
      if (event.shiftKey && inMenu) {
        event.preventDefault()
        closeLeagueMenu(true)
      } else window.setTimeout(() => { if (priceCheckLeagueMenuOpen) closeLeagueMenu() }, 0)
      return
    }
    if (!event.shiftKey && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      if (priceCheckLeagueMenuOpen || event.key.startsWith('Arrow')) {
        event.preventDefault()
        if (!priceCheckLeagueMenuOpen) {
          priceCheckLeagueMenuOpen = true
          refreshPriceCheckDom()
          moveLeagueMenuFocus(event.key === 'ArrowUp' ? 'last' : 'first')
        } else moveLeagueMenuFocus(event.key === 'Home' ? 'first' : event.key === 'End' ? 'last'
          : event.key === 'ArrowUp' ? 'previous' : 'next')
        return
      }
    }
  }
  if (tab === 'item' && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) &&
      !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
      event.target instanceof HTMLButtonElement && event.target.matches('.pc-listing-row')) {
    const rows = [...(event.target.closest('.pc-listings-wrap')?.querySelectorAll<HTMLButtonElement>('.pc-listing-row') ?? [])]
    const current = rows.indexOf(event.target)
    if (current >= 0) {
      event.preventDefault()
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
        : Math.max(0, Math.min(rows.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)))
      const row = rows[next]
      row.focus({ preventScroll: true })
      const inner = row.closest<HTMLElement>('.desk-scroll')
      const scrolls = inner && /auto|scroll/.test(getComputedStyle(inner).overflowY)
      revealWithinHud(row, scrolls ? inner : row.closest<HTMLElement>('.overlay-scroll'))
      return
    }
  }
  if (event.key === 'Tab' && convMenuOpen && converterFocusWasInside(convMenuOpen)) {
    const side = convMenuOpen
    if (event.shiftKey && converterMenu(side)?.contains(document.activeElement)) {
      event.preventDefault()
      closeConverterMenu(true)
    } else {
      // Let forward Tab move normally before removing its previous target.
      window.setTimeout(() => {
        if (convMenuOpen === side) closeConverterMenu()
      }, 0)
    }
    return
  }
  if (tab === 'currency' && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) &&
      !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
      event.target instanceof HTMLButtonElement) {
    const trigger = event.target.closest<HTMLButtonElement>('.overlay-conv-picker')
    const side = trigger?.dataset.action?.split(':')[1]
    if ((side === 'from' || side === 'to') && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      openConverterMenu(side, true, event.key === 'ArrowUp' ? 'last' : 'first')
      return
    }
    const menu = event.target.closest<HTMLElement>('.overlay-conv-menu')
    const options = menu ? [...menu.querySelectorAll<HTMLButtonElement>('button[role="menuitemradio"]')] : []
    const current = options.indexOf(event.target)
    if (current >= 0) {
      event.preventDefault()
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      options[next].focus({ preventScroll: true })
      revealWithinHud(options[next], menu)
      return
    }
  }
  const inCurrencySearch = event.target instanceof HTMLInputElement && event.target.id === 'overlay-currency-query'
  const currencyBoundary = tab === 'currency' && event.target instanceof HTMLButtonElement &&
    event.target.matches('#overlay-currency-results [role="option"]') &&
    (event.key === 'Home' || event.key === 'End')
  if ((inCurrencySearch || (tab === 'currency' && !isEditableTarget(event.target))) &&
    !event.ctrlKey && !event.metaKey && !event.altKey &&
    (currencyBoundary || event.key === 'ArrowDown' || event.key === 'ArrowUp' || (inCurrencySearch && event.key === 'Enter'))) {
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
    const inResults = event.target instanceof Element && Boolean(event.target.closest('#overlay-currency-results'))
    const selector = currencyQuery.trim() || inResults
      ? '#overlay-currency-results [data-action^="overlay-pick:"]'
      : '#overlay-currency-popular [data-action^="overlay-pick:"]'
    const buttons = [...root.querySelectorAll<HTMLButtonElement>(selector)]
    if (!buttons.length) return
    event.preventDefault()
    const fromOption = event.target instanceof HTMLButtonElement && buttons.includes(event.target)
    const currentIdx = fromOption ? buttons.indexOf(event.target as HTMLButtonElement)
      : buttons.findIndex(btn => btn.getAttribute('aria-selected') === 'true' || btn.getAttribute('aria-pressed') === 'true')
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const nextIdx = currencyBoundary ? (event.key === 'Home' ? 0 : buttons.length - 1)
      : currentIdx < 0 ? 0 : (currentIdx + delta + buttons.length) % buttons.length
    const destination = buttons[nextIdx].dataset.action ?? ''
    const picked = decodeURIComponent(destination.slice('overlay-pick:'.length)).trim()
    if (picked) {
      selectedCurrency = picked
      convertTo = ''
      convertFrom = ''
      closeConverterMenu()
      refreshCurrencyDom(true, true)
      const next = buttons[nextIdx]
      if (fromOption && document.hasFocus()) next?.focus({ preventScroll: true })
      if (next) revealWithinHud(next, next.closest<HTMLElement>('.overlay-currency-directory'))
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
      closeConverterMenu(converterFocusWasInside(convMenuOpen))
      return
    }
    if (historyOpen) {
      historyOpen = false
      refreshHistoryMenuDom()
      refreshOverlayEconomyBounds()
      return
    }
    if (priceCheckLeagueMenuOpen) {
      closeLeagueMenu(Boolean(leagueControl))
      return
    }
    if (editing) return
    void Promise.resolve(act('close-overlay')).catch(error => notify(String(error)))
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.id === 'ov-pc-anointment-name' && priceCheckDraft) {
    event.preventDefault()
    if (!event.repeat) {
      if (applyPriceCraftPreviewControl(priceCheckDraft, 'ov-pc', 'preview-anointment', '')) {
        refreshResultsBoard()
        releaseInputFocus(event.target)
      }
    }
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'number' && event.target.dataset.pcPrefix === 'ov-pc') {
    event.preventDefault()
    releaseInputFocus(event.target)
    void runOverlayPriceCheck(false)
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement &&
    (event.target.id === 'overlay-field-query' || event.target.id === 'overlay-stack-qty' || event.target.dataset.bulkMinimum === 'ov-pc')) {
    event.preventDefault()
    releaseInputFocus(event.target)
    return
  }
  if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return
  if (event.key === '/') {
    event.preventDefault()
    numbers.finish()
    closeConverterMenu()
    historyOpen = false
    priceCheckLeagueMenuOpen = false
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
    if (tab === 'currency' && desktop && currencyViewMode === 'ninja') {
      void act('overlay-ninja-focus')
      return
    }
    if (desktop && document.getElementById('overlay-currency-query')) void native.focusOverlayInput().catch(() => undefined)
    focusCurrencySearch(true)
    return
  }
  const key = event.key.toLowerCase()
  const tabAction = key === '1' ? 'overlay-tab:item' : key === '2' ? 'overlay-tab:currency' :
    key === '3' ? 'overlay-tab:field' : undefined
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
    if (desktop && currencyViewMode === 'ninja') {
      sendOverlayNinjaAction('reload')
      return
    }
    void Promise.resolve(act('overlay-refresh-economy')).catch(error => notify(String(error)))
    return
  }
  if (key === 'c' && tab === 'item' && inspection?.text && safeItem(inspection.text)) {
    event.preventDefault()
    void Promise.resolve(act('overlay-criteria')).catch(error => notify(String(error)))
    return
  }
  if (key === 'e' && tab === 'item' && priceCheckResult && getDeskAnalysis()?.copyText) {
    event.preventDefault()
    void Promise.resolve(act('ov-pc-copy')).catch(error => notify(String(error)))
    return
  }
  if (key === 'c' && tab === 'currency' && !(desktop && currencyViewMode === 'ninja')) {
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
      refreshFieldGuideDom(true)
    } else if (tab === 'build') {
      // Journal writes land here often during play; only redraw when checkpoints actually changed.
      if (JSON.stringify(previous?.build ?? null) !== JSON.stringify(saved.build ?? null)) render()
    } else if (tab === 'currency') {
      refreshCurrencyDom()
    } else if (tab === 'item') {
      refreshItemPriceDom()
      if (JSON.stringify(previous?.gear) !== JSON.stringify(saved.gear) ||
          JSON.stringify(previous?.comparisonSlots) !== JSON.stringify(saved.comparisonSlots) ||
          JSON.stringify(previous?.ignoredMapRisks) !== JSON.stringify(saved.ignoredMapRisks) ||
          waystoneName(safeItem(inspection?.text ?? ''))) refreshItemComparisonDom()
    }
  } else if (event.key === 'lumina.intelligence.v1' && event.newValue) {
    const previous = decodePreferences(event.oldValue)
    const prefs = readPreferences()
    defaultCurrency = prefs.defaultCurrency
    pinnedCurrencies = prefs.pinnedCurrencies
    const leagueChanged = prefs.league !== previous.league
    const sourceChanged = effectiveEconomySource(prefs.proxy) !== effectiveEconomySource(previous.proxy)
    if (priceCheckDraft && prefs.league && priceCheckDraft.league !== prefs.league && !priceCheckDirty && !priceCheckLeaguePinned) {
      stopOverlayPriceCheck()
      desk = newDesk()
      onlyActive = false
      priceCheckExpandedId = ''
      priceCheckDraft = { ...priceCheckDraft, league: prefs.league, broadened: undefined }
      priceCheckResult = undefined
    }
    if (desktop && (leagueChanged || sourceChanged)) {
      void loadMarketBundle(true)
    }
    if (tab === 'build' && previous.character !== prefs.character) {
      const content = document.getElementById('overlay-build-content')
      if (content && saved) replaceHudHtml(content, overlayBuild(saved, buildFilter))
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
      if (content && saved) replaceHudHtml(content, overlayBuild(saved, buildFilter))
    } else if (tab === 'item') refreshItemComparisonDom()
  }
})

if (desktop) {
  const safePull = () => { void pull().catch(error => notify(String(error))) }
  void Promise.all([
    listenNative<void>('inspection-changed', safePull),
    listenNative<void>('overlay-focus-escaped', () => {
      const releaseFocus = () => {
        const active = document.activeElement
        if (isEditableTarget(active)) {
          releaseInputFocus(active)
          return
        }
        if (ninjaInputFocused) {
          releaseNinjaInputFocus()
          return
        }
        void native.releaseOverlayInput().catch(() => undefined)
      }
      if (priceCheckLoading || priceCheckLoadingMore) {
        cancelOverlayPriceCheck()
        releaseFocus()
        return
      }
      if (convMenuOpen) {
        closeConverterMenu(false)
        releaseFocus()
        return
      }
      if (historyOpen) {
        historyOpen = false
        refreshHistoryMenuDom()
        refreshOverlayEconomyBounds()
        releaseFocus()
        return
      }
      if (priceCheckLeagueMenuOpen) {
        closeLeagueMenu(false)
        releaseFocus()
        return
      }
      releaseFocus()
    }),
    listenNative<[number, string]>('overlay-number-key', ([token, key]) => numbers.receive(token, key)),
    listenNative<string>('overlay-open-tab', next => {
      if (isOverlayTab(next)) openTab(next)
    }),
    listenNative<ZoneUpdate>('overlay-zone', update => {
      if (update.revision <= zone.revision) return
      zone = update
      if ((!inspection && !openedViaTab) || tab !== 'field') return
      refreshFieldGuideDom(true)
    }),
  ]).then(() => {
    if (!openedViaTab) safePull()
  }).catch(error => notify(String(error)))
} else render()
