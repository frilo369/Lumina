import './pob.css'
import './player-tools.css'
import { isComparableGear, isFullItemPaste, itemClassKey, parseItem, SAMPLE_CURRENT, SAMPLE_ITEM, suggestedPobSlot, tradeCriteria, type Item } from './items'
import { parseBuild } from './builds'
import { guides, guideMatches, guidesForZone } from './guide'
import { desktop, chooseFile, listenNative, native, type GameBatch, type WorkbenchSelection } from './native'
import { baselineKey, baselineLabel, baselineSlots, isBaselineSlot, matchingBaseline, sameItemText, saveBaseline, type BaselineSlot } from './gear'
import { activeCampaign, addCampaign, appendSessionEntries, archiveSession, decodeState, editedBaseline, isOverlaySize, journalSession, preferredBaseline, removeCampaign, renameCampaign, replaceState, state, saveState, view, type JournalEntry } from './state'
import { amount, e, icon, safeItem } from './ui'
import { frame, home, homeSessionBar, journal, journalEntries, journalRetentionNotice, journalSummary, journalSummaryText, journalValuation, pages, settings, type Page } from './dashboard'
import { decodeBackup, encodeBackup } from './backup'
import { recentItemRow, workbench } from './workbench'
import { recentItems, rememberItem, saveRecentItems } from './inspection-history'
import { copyOverlayCriteria, defaultSelectedStatIds, overlayBody, overlayCategoryChips, overlayConversionCopyText, overlayConversionReadout, overlayCurrencyCard, overlayCurrencyDefaultPills, overlayCurrencyGroups, overlayCurrencyPopular, overlayCurrencyRatesHtml, overlayCurrencyResults, overlayFieldFilterChips, overlayFieldGuides, overlayFieldSummary, overlayItemCopyText, overlayItemLogPayload, overlayMarketTools, overlayQuickBagInner, overlayQuickBagLogPayload, overlayRecentCurrencies, overlaySessionBar, overlayValuationForLog, overlayValueCopyText, resolveOverlaySelection, sanitizeOverlayQty, switchOverlayBaseline, type OverlayBuildFilter, type OverlayFieldFilter, type OverlayMarketData, type OverlayQuickBagState, type OverlayTab, type OverlayTradeTuneState } from './overlay'
import { fieldGuide, guideList, guideRow, builds, riskResult, toggleGuideUnclaimed } from './reference-views'
import { activeEconomyLeague, activeEconomySnapshots, addBulkBagItem, bulkBag, bulkBagSummaryText, choosePair, clearBulkBag, conversionResult, economyLookup, economyLookupCard, economyLookupResults, exchange, exchangeWatch, officialSpendOptions, removeBulkBagItem, replaceExchangeWatch, updateExchangeWatch } from './exchange-view'
import { marketIdByName, type MarketHistory } from './market'
import { evaluateBulkBag, isTradeCurrency, type PriceHistoryWindow } from './market-valuation'
import { currencyKey } from './currency-catalog'
import { decodePreferences, effectiveEconomySource, intel, isCategory, isStale, itemQuantity, preferences, priceLookup, replacePreferences, savePreferences, togglePinnedCurrency, type CatalogEntry } from './intelligence'
import { applyOps, applyScenario, compareCharacter, compareSavedBuild, createCharacter, currentPlannerReport, deleteBuild, deleteBuildVersion, discardBuild, duplicateBuild, enrichItem, importCharacter, invalidateItem, loadEconomy, priceBuild, readCharacter, refreshItemPrice, renameBuild, restoreBuildVersion, runPob, saveBuild, saveBuildVersion, saveVariant, simulateCharacter, stepHistory } from './intelligence-actions'
import { plannerApi } from './planner/api'
import { planner } from './planner/store'
import { plannerSettings, savePlannerSettings, type PlannerSettings } from './planner/settings'
import { catalogEntryDetails, economyConversion, economyQuoteOptions, itemIntelligence } from './intelligence-view'
import { guardrailStats, type Guardrails } from './upgrade'
import { notify } from './toast'
import { account, accountAction, readAccountStatus, saveAccountConfig } from './account'
import { buildSmartTradeSearch, type TradeTolerance } from './trade-search'
import { accountPage, accountPanel } from './account-view'
import { currencyLabel } from './currency-view'
import { directory, directoryName, directoryPair, loadDirectoryFacts, selectCurrencyGroup, stackValue, updateDirectory } from './currency-directory'
import { calculationRows, choosePobCalcCategory, choosePobTab, currentPobReport, gemOptions, plannerTabs, pobTabKeys, pobView, resetPobView, settingEditor, settingResults } from './pob-view'
import type { CalcMode, PlannerOp } from './planner/api'
import { activeOptions, rankSupports, supportRows } from './planner/skills'
import { anointRows, craftSpecFor, itemsSide, stashList, uniqueRows } from './planner/items'
import { configRowsHtml } from './planner/config'
import { commandRows, matchCommands, plannerCommands, shortcutSheetHtml } from './planner/commands'
import { compareState, comparedNodeIds } from './planner/compare-model'
import { notesDirty, notesPreviewHtml, notesState, notesStatusHtml } from './planner/notes'
import { breakdownHtml, calcsGridHtml } from './planner/calcs'
import { calcsCache, calcsState, groupKey, keepBaseline, setBaseline, viewKey } from './planner/calcs-model'
import { configState, parseSetting, settingText } from './planner/config-model'
import { anointMatches, bestTier, craftState, findTier, itemsCache, itemsState, seriesChoices, withItemClass, type StashFilter, type StashSort } from './planner/items-model'
import { poe2dbItemReference } from './references'
import { gemMetrics, gemRank, rankFresh, skillsState, validGemNumbers, type GemFilter } from './planner/skills-model'
import { fitTree, focusTreeNode, measureNodePower, mountPlannerTree, redrawTree, setPowerMetric } from './planner/tree-canvas'
import { power, treeState, type PowerFilter, type PowerSort } from './planner/tree-model'
import { panPobTree, passiveResults, resetPobTreeCamera, treeMap, treeView, zoomPobTree } from './pob-tree'
import { affixPoolRows, browseDatabase, database, databaseDetails, databasePage, loadAffixPool, selectDatabaseEntry } from './database-view'
import { activeMapRiskIds, atlasPage, atlasRisk, atlasView } from './atlas-view'
import { atlasMilestone, atlasRoutes } from './atlas'
import { addFilterBase, clearFilterImport, filterCurrencyResults, filterPage, filterPreviewPanel, filterView, importFilter, removeFilterBase, replaceFilterConfig, resetFilterPriority, saveFilterToGame, selectFilterPreset, toggleFilterBase, toggleFilterCurrency, updateFilterBaseLevel, updateFilterSetting, workshopExport } from './filter-view'
import { buildStashRegex, isMapItem, mapRiskRules } from './map-risk'
import { activeCraft, addCraftBudget, addCraftMaterial, applyCraftTemplate, clearCraftMaterials, craftLibrary, craftMaterialMatches, craftPage, craftSummaryText, craftTotals, craftView, deleteCraftBudget, removeCraftMaterial, replaceCraftLibrary, saveCraftSettings, selectCraftBudget, setCraftMaterial } from './craft-view'
import { isBudgetCurrency } from './craft-budget'

const root = document.querySelector<HTMLDivElement>('#app')!
const requestedPage = new URLSearchParams(location.search).get('page')
let page: Page = pages.find(link => link.id === requestedPage)?.id ?? 'home'
let overlayText: string | null = null
let overlayTab: OverlayTab = 'item'
let overlayComparisonSlot: BaselineSlot | undefined
let overlayCurrencyQuery = ''
let overlayCurrencySelected = ''
let overlayCurrencyQty = 1
let overlayConvertTo = ''
let previewRecentCurrencies: string[] = []
let overlayChartWindow: PriceHistoryWindow = 7
let overlayQuickBag: OverlayQuickBagState = { open: false, items: [] }
let overlayTradeTune: OverlayTradeTuneState = { open: false, options: {} }
let overlayFieldFilter: OverlayFieldFilter = 'all'
let overlayBuildFilter: OverlayBuildFilter = 'All'
let lookupTimer: number | undefined
let lookupRevision = 0
let catalogRows: CatalogEntry[] = []
let cacheChecked = false
let currentSaveShortcut = false
let currentSaveEconomyShortcut = false
let watchId: number | null = null
let pendingLog: GameBatch[] | undefined
let suppressTreeClick = false

function previewOverlayBundle(): OverlayMarketData {
  return {
    market: view.market ?? null,
    snapshots: activeEconomySnapshots(),
    league: activeEconomyLeague(),
    loading: false,
  }
}

function renderPreviewDialog() {
  const fieldQuery = document.querySelector<HTMLInputElement>('#preview-dialog #overlay-field-query')?.value ?? ''
  return overlayBody(overlayText, overlayTab, view.zone, state, undefined, overlayComparisonSlot, null, overlayCurrencyQuery, fieldQuery, {
    query: overlayCurrencyQuery,
    selected: overlayCurrencySelected,
    quantity: overlayCurrencyQty,
    defaultCurrency: preferences.defaultCurrency,
    pinnedCurrencies: preferences.pinnedCurrencies,
    recentCurrencies: previewRecentCurrencies,
    convertTo: overlayConvertTo,
    bundle: previewOverlayBundle(),
    showExternal: true,
    chartWindow: overlayChartWindow,
    quickBag: overlayQuickBag,
    tradeTune: overlayTradeTune,
    fieldFilter: overlayFieldFilter,
    buildFilter: overlayBuildFilter,
  })
}

function refreshPreviewCurrencyCard(dialog: HTMLDialogElement) {
  const bundle = previewOverlayBundle()
  const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
  overlayCurrencySelected = resolved.selected
  const card = dialog.querySelector('#overlay-currency-card')
  const hasSession = Boolean(state.session && !state.session.finishedAt)
  if (card) {
    card.innerHTML = overlayCurrencyCard(
      resolved.selected,
      overlayCurrencyQty,
      bundle,
      preferences.defaultCurrency,
      true,
      hasSession,
      preferences.pinnedCurrencies,
      overlayConvertTo,
      overlayChartWindow,
      overlayQuickBag,
    )
  }
}

function refreshPreviewMarketTools(dialog: HTMLDialogElement) {
  const parsed = overlayText ? safeItem(overlayText) : undefined
  const host = dialog.querySelector('#overlay-market-tools')
  if (host && parsed) host.innerHTML = overlayMarketTools(parsed, undefined, overlayTradeTune)
}

function refreshLookupInPlace() {
  const results = document.getElementById('economy-lookup-results')
  if (results) results.innerHTML = economyLookupResults()
  const card = document.getElementById('economy-lookup-card')
  if (card) card.innerHTML = economyLookupCard()
}

async function hydrateOverlayBundle(refresh = false) {
  if (!desktop) return
  const source = effectiveEconomySource(preferences.proxy)
  try {
    const bundle = await native.overlayMarketBundle(source, activeEconomyLeague() || undefined)
    if (effectiveEconomySource(preferences.proxy) !== source) return
    intel.overlaySnapshots = bundle.snapshots
    if (bundle.league && !preferences.league) {
      preferences.league = bundle.league
      savePreferences()
    }
    if (bundle.market && !view.market) installMarket(bundle.market)
    if (refresh) {
      if (page === 'exchange') {
        if (document.activeElement?.id === 'economy-lookup-query' || document.activeElement?.id === 'economy-lookup-qty') refreshLookupInPlace()
        else updateExchange()
      } else if (page === 'items') {
        updateItemIntelligence()
      }
    }
  } catch { /* Keep existing cached state if bundle read fails. */ }
}

function setHtml(id: string, html: string) {
  const el = document.getElementById(id)
  if (el) el.innerHTML = html
}

function persist() {
  try {
    saveState()
    return true
  } catch {
    notify('Windows could not save Lumina’s local data.')
    return false
  }
}

function persistPreferences() {
  try {
    savePreferences()
    return true
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Windows could not save Lumina’s settings.')
    return false
  }
}

function render(resetScroll = false) {
  root.querySelector<HTMLDialogElement>('#confirm-dialog[open]')?.close()
  const previous = document.querySelector('main')?.scrollTop ?? 0
  // The tree overlay belongs to the comparison it was made from; a new build or comparison drops it.
  if (treeState.compare && (intel.compareBuild?.id !== preferences.character || intel.compareBuild.data !== treeState.compare.source)) treeState.compare = undefined
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  const output = { home, items: workbench, database: databasePage, craft: craftPage, guides: fieldGuide, atlas: atlasPage, builds,
    exchange, filters: filterPage, journal, account: accountPage, settings }[page]()
  const railScroll = root.querySelector('.sidebar')?.scrollTop ?? 0
  root.innerHTML = frame(page, output)
  if (page === 'exchange' && directory.open) void loadDirectoryFacts()
  if (page === 'builds' && pobView.tab === 'tree') mountTree()
  if (page === 'builds' && pobView.tab === 'skills') setTimeout(rankOpenPicker)
  if (page === 'builds' && pobView.tab === 'gear') setTimeout(loadItemsData)
  if (page === 'builds' && pobView.tab === 'calculations') setTimeout(loadCalcs)
  if (page === 'builds' && pobView.tab === 'notes') setTimeout(loadNotes)
  root.querySelector('.sidebar')?.scrollTo(0, railScroll)
  document.querySelector('main')?.scrollTo(0, resetScroll ? 0 : previous)
  if (resetScroll) {
    const heading = root.querySelector<HTMLElement>('main h1')
    heading?.setAttribute('tabindex', '-1')
    heading?.focus({ preventScroll: true })
  } else if (focused && !focused.isConnected && !focused.closest('dialog')) {
    const dataKey = focused.dataset.action !== undefined ? 'data-action' : focused.dataset.guide !== undefined ? 'data-guide' :
      focused.dataset.atlasStep !== undefined ? 'data-atlas-step' : 'data-nav'
    const value = focused.getAttribute(dataKey)
    const replacement = focused.id ? document.getElementById(focused.id) : value ?
      root.querySelector<HTMLElement>('[' + dataKey + '="' + CSS.escape(value) + '"]') : undefined
    replacement?.focus({ preventScroll: true })
  }
}

function nav(next: Page) {
  const changed = next !== page
  const leavingDialog = Boolean(root.querySelector('dialog[open]'))
  page = next
  if (page === 'guides' && !view.guide && view.zone) view.guide = guidesForZone(view.zone)[0]
  render(changed || leavingDialog)
  if (next === 'database') browseDatabase()
  if (desktop && next === 'items') {
    void enrichItem(state.inspected, updateItemIntelligence)
    void hydrateOverlayBundle(true)
  }
  if (desktop && next === 'builds' && (!planner.listed || (preferences.character && !currentPobReport())) && !intel.characterBusy) void runPob(readCharacter, refreshPob)
  if (desktop && next === 'account') void readAccountStatus().then(updateAccount).catch(error => {
    account.error = String(error)
    updateAccount()
  })
  if (desktop && next === 'exchange') {
    void hydrateOverlayBundle(true)
    if (changed) void loadEconomy(false, () => { updateExchange(); void hydrateOverlayBundle(false) })
  }
  if (desktop && next === 'settings' && !intel.catalogInfo) {
    void native.catalogInfo().then(info => {
      intel.catalogInfo = info
      const label = document.getElementById('catalog-source-label')
      if (label) label.textContent = 'Local ExileData catalog · PoE2 ' + info.patch + ' · ' + info.records.toLocaleString() + ' records'
    }).catch(() => undefined)
  }
  if ((next === 'exchange' || next === 'craft') && desktop && !cacheChecked) {
    cacheChecked = true
    void native.cachedMarket().then(cache => {
      if (!cache || view.market) return
      installMarket(cache)
      if (page === 'exchange') updateExchange()
      if (page === 'craft') updateCraftRates()
    }).catch(() => undefined)
  }
}

/**
 * Switches the planner tab. A view transition slides the tab indicator and fades the panel,
 * unless the player chose performance mode or reduced motion.
 */
function switchPobTab(key: string, focusTab: boolean) {
  if (key === pobView.tab) {
    if (focusTab) document.getElementById('pob-tab-' + key)?.focus()
    return
  }
  if (pobView.tab === 'notes' && notesDirty()) void applyNotes()
  const update = () => {
    choosePobTab(key)
    render()
    if (focusTab || document.activeElement === document.body) document.getElementById('pob-tab-' + pobView.tab)?.focus({ preventScroll: true })
  }
  const start = (document as Document & { startViewTransition?: (callback: () => void) => unknown }).startViewTransition
  if (start && !plannerSettings.performance && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.querySelector('.planner-tabs')) {
    start.call(document, update)
  } else {
    update()
  }
}

function refreshPob() {
  if (page === 'builds') render()
}

function mountTree() {
  const report = currentPlannerReport()
  if (!report) return
  mountPlannerTree(report, {
    buildId: () => preferences.character,
    busy: () => intel.characterBusy,
    apply: (op, label) => { void runPob(() => applyOps([op], label), refreshPob) },
  })
}

/** Ranks supports for the open picker once per report and metric. */
function rankOpenPicker() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || intel.characterBusy || !skillsState.picker || page !== 'builds' || pobView.tab !== 'skills') return
  if (!report.skill_groups.some(group => group.id === skillsState.picker && group.editable)) {
    skillsState.picker = 0
    return render()
  }
  if (rankFresh(report, skillsState.picker) || gemRank.failed === report) return
  void runPob(async () => { await rankSupports(id, report) }, refreshPob)
}

function gemKey(target: string, extra: string) {
  const report = currentPlannerReport()
  const group = Number(target)
  const index = Number(extra)
  const gem = report?.gems.find(row => row.group === group && row.index === index)
  return report && gem && !intel.characterBusy ? { report, gem } : undefined
}

function applyPlanner(op: PlannerOp, label?: string) {
  void runPob(() => applyOps([op], label), refreshPob)
}

/** Applies one crafting editor control to the craft spec. Returns true when PoB2 should rebuild the item. */
function changeCraft(input: HTMLSelectElement) {
  const spec = craftState.spec
  const value = input.value
  const number = Number(value)
  const kind = input.dataset.kind === 'suffixes' ? 'suffixes' : 'prefixes'
  const index = Number(input.dataset.index)
  if (input.classList.contains('planner-craft-series')) {
    const result = craftState.result
    if (!result || !Number.isInteger(index)) return false
    const series = value === '' ? undefined : seriesChoices(result, kind, index, spec)[number]
    spec[kind][index] = series ? { id: bestTier(series, spec.ilvl).id, range: 0.5 } : { id: '', range: 0.5 }
    return true
  }
  if (input.classList.contains('planner-craft-tier')) {
    if (!craftState.result || !findTier(craftState.result, value) || !spec[kind][index]) return false
    spec[kind][index] = { ...spec[kind][index], id: value }
    return true
  }
  if (input.classList.contains('planner-craft-range')) {
    if (!spec[kind][index] || !Number.isFinite(number)) return false
    spec[kind][index] = { ...spec[kind][index], range: Math.min(1, Math.max(0, number)) }
    return true
  }
  switch (input.id) {
    case 'planner-craft-type': {
      const type = itemsCache.bases?.types.find(row => row.type === value)
      if (!type) return false
      craftState.type = type.type
      spec.base = type.bases[0]?.name ?? ''
      spec.prefixes = []
      spec.suffixes = []
      return true
    }
    case 'planner-craft-base': spec.base = value; return true
    case 'planner-craft-rarity': if (value === 'NORMAL' || value === 'MAGIC' || value === 'RARE') spec.rarity = value; return true
    case 'planner-craft-name': spec.name = value.slice(0, 60); return true
    case 'planner-craft-ilvl': if (Number.isFinite(number)) spec.ilvl = Math.min(100, Math.max(1, Math.round(number))); return true
    case 'planner-craft-quality': if (Number.isFinite(number)) spec.quality = Math.min(30, Math.max(0, Math.round(number))); return true
    case 'planner-craft-catalyst': spec.catalyst = Number.isInteger(number) ? number : 0; return true
    case 'planner-craft-catq': if (Number.isFinite(number)) spec.catalyst_quality = Math.min(20, Math.max(0, Math.round(number))); return true
    case 'planner-craft-corrupted': spec.corrupted = (input as unknown as HTMLInputElement).checked; return true
  }
  return false
}

/** Redraws only the Items side pane, keeping focus in a search box the player is typing in. */
function redrawItemsSide() {
  const report = currentPlannerReport()
  if (!report || !document.getElementById('planner-items-side')) return
  const focused = document.activeElement instanceof HTMLInputElement && document.activeElement.closest('#planner-items-side') ? document.activeElement : undefined
  const caret = focused?.type === 'search' ? focused.selectionStart : null
  setHtml('planner-items-side', itemsSide(report, intel.characterBusy))
  if (focused?.id) {
    const next = document.getElementById(focused.id)
    if (next instanceof HTMLInputElement) {
      next.focus({ preventScroll: true })
      if (caret !== null) next.setSelectionRange(caret, caret)
    }
  }
}

const itemLoads = new Set<string>()
function loadOnce(key: string, work: () => Promise<void>) {
  if (itemLoads.has(key)) return
  itemLoads.add(key)
  void work().catch(error => notify(String(error instanceof Error ? error.message : error))).finally(() => {
    itemLoads.delete(key)
    redrawItemsSide()
  })
}

/** Session reads the Items tab needs: inspector details, notables, uniques and crafting data. */
const failure = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Loads PoB2's Calcs sections for the open report and view; keeps the last data on screen meanwhile. */
function loadCalcs(force = false) {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || page !== 'builds' || pobView.tab !== 'calculations') return
  const key = viewKey(calcsState.view)
  if (!force && calcsCache.report === report && calcsCache.key === key) return
  calcsCache.report = report
  calcsCache.key = key
  const serial = ++calcsCache.serial
  document.querySelector('.planner-calcs')?.classList.add('is-loading')
  void plannerApi.calcs(id, calcsState.view).then(data => {
    if (serial !== calcsCache.serial) return
    calcsCache.data = data
    calcsCache.failed = undefined
    keepBaseline(id, data)
    if (calcsState.open) loadBreakdown()
  }, error => {
    if (serial !== calcsCache.serial) return
    calcsCache.failed = failure(error)
  }).finally(() => {
    if (serial === calcsCache.serial && page === 'builds' && pobView.tab === 'calculations') render()
  })
}

/** Reads the build's PoB2 notes when the Notes tab shows a report they were not read for. */
function loadNotes() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || page !== 'builds' || pobView.tab !== 'notes' || notesState.report === report) return
  if (notesState.build === id && notesDirty()) return
  notesState.report = report
  notesState.loading = true
  notesState.failed = ''
  void plannerApi.notes(id).then(({ text }) => {
    if (notesState.report !== report) return
    notesState.build = id
    notesState.saved = notesState.text = text
  }, error => {
    if (notesState.report === report) notesState.failed = failure(error)
  }).finally(() => {
    if (notesState.report !== report) return
    notesState.loading = false
    if (page === 'builds' && pobView.tab === 'notes') render()
  })
}

/** Applies edited notes to the build as one undoable change. */
function applyNotes() {
  if (!notesDirty() || intel.characterBusy || !currentPlannerReport()) return Promise.resolve()
  const text = notesState.text
  return runPob(async () => {
    await applyOps([{ kind: 'notes', text }], 'Edit notes')
    notesState.saved = text
    notesState.report = currentPlannerReport()
  }, refreshPob)
}

function syncNotes() {
  setHtml('planner-notes-status', notesStatusHtml())
  if (notesState.preview) setHtml('planner-notes-preview', notesPreviewHtml())
  for (const name of ['planner-notes-apply', 'planner-notes-reset']) {
    const button = document.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')
    if (button) button.disabled = !notesDirty() || intel.characterBusy
  }
}

/** Loads the open breakdown for the current view and redraws only its pane. */
function loadBreakdown() {
  const open = calcsState.open
  const id = preferences.character
  if (!open || !id) return
  open.data = open.failed = undefined
  setHtml('planner-breakdown', breakdownHtml())
  void plannerApi.breakdown(id, open.target, calcsState.view).then(data => {
    if (calcsState.open === open) open.data = data
  }, error => {
    if (calcsState.open === open) open.failed = failure(error)
  }).finally(() => {
    if (calcsState.open !== open) return
    setHtml('planner-breakdown', breakdownHtml())
    syncCalcCells()
  })
}

/** Marks the cell whose breakdown is open. */
function syncCalcCells() {
  const open = calcsState.open
  const path = open && 'path' in open.target ? open.target.path : open?.data?.path
  document.querySelectorAll<HTMLButtonElement>('.calc-cell').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.action === 'planner-calc-cell:' + encodeURIComponent(path ?? ''))))
}

function openBreakdown(target: { path: string } | { stat: string }) {
  calcsState.open = { target }
  loadBreakdown()
  syncCalcCells()
  const pane = document.getElementById('planner-breakdown')
  if (pane && pane.getBoundingClientRect().top > window.innerHeight) pane.scrollIntoView({ behavior: plannerSettings.performance ? 'auto' : 'smooth', block: 'start' })
}

function loadItemsData() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || page !== 'builds' || pobView.tab !== 'gear') return
  const item = report.items.find(row => row.id === itemsState.selected)
  if (!item && itemsState.selected) itemsState.selected = 0
  if (itemsState.panel === 'inspect' && item) {
    const cached = itemsCache.info
    if (!cached || cached.report !== report || cached.id !== item.id) {
      const entry: NonNullable<typeof itemsCache.info> = { report, id: item.id }
      itemsCache.info = entry
      void plannerApi.itemInfo(id, { id: item.id }).then(info => { entry.info = info }, () => { entry.failed = true }).finally(redrawItemsSide)
    }
    if (item.anointable && !itemsCache.anoints) loadOnce('anoints', async () => { itemsCache.anoints = (await plannerApi.anoints(id)).anoints })
  }
  if (itemsState.panel === 'unique' && !itemsCache.uniques) loadOnce('uniques', async () => { itemsCache.uniques = (await plannerApi.uniques(id)).uniques })
  if (itemsState.panel === 'craft') {
    if (!itemsCache.bases) {
      loadOnce('bases', async () => {
        const bases = await plannerApi.itemBases(id)
        itemsCache.bases = bases
        if (!craftState.spec.base) {
          const type = bases.types.find(row => row.type === 'Ring') ?? bases.types[0]
          craftState.type = type?.type ?? ''
          craftState.spec.base = type?.bases[0]?.name ?? ''
        }
        runCraft()
      })
    } else if (!craftState.result && !craftState.error && !craftPending) runCraft()
  }
}

let craftPending = false
/** Asks PoB2 to build the item in the crafting editor; only the newest answer is kept. */
function runCraft() {
  const id = preferences.character
  if (!id || !craftState.spec.base) return
  const serial = ++craftState.serial
  craftPending = true
  const spec = JSON.parse(JSON.stringify(craftState.spec)) as typeof craftState.spec
  spec.prefixes = spec.prefixes.filter(row => row.id)
  spec.suffixes = spec.suffixes.filter(row => row.id)
  void plannerApi.craft(id, spec).then(result => {
    if (serial !== craftState.serial) return
    craftState.result = result
    craftState.error = ''
    craftSpecFor(result)
  }, error => {
    if (serial !== craftState.serial) return
    craftState.result = undefined
    craftState.error = String(error instanceof Error ? error.message : error)
  }).finally(() => {
    if (serial !== craftState.serial) return
    craftPending = false
    redrawItemsSide()
  })
}

/** Adds an item (and equips it when a slot is chosen), then shows it in the inspector. */
function addPlannerItem(text: string, slot: string, label: string) {
  const before = new Set(currentPlannerReport()?.items.map(row => row.id) ?? [])
  void runPob(async () => {
    await applyOps([slot ? { kind: 'add_item', text, slot } : { kind: 'add_item', text }], label)
    const added = currentPlannerReport()?.items.find(row => !before.has(row.id))
    itemsState.panel = 'inspect'
    itemsState.selected = added?.id ?? itemsState.selected
    itemsState.paste = ''
    itemsState.pasteSlot = ''
    itemsState.editing = 0
  }, refreshPob)
}

function selectedPlannerItem() {
  return currentPlannerReport()?.items.find(row => row.id === itemsState.selected)
}

function toggleTreeFullscreen(next = !treeState.fullscreen) {
  if (treeState.fullscreen === next) return
  treeState.fullscreen = next
  render()
  document.getElementById('planner-tree')?.focus({ preventScroll: true })
}

function plannerHistory(redo: boolean) {
  const report = currentPlannerReport()
  if (intel.characterBusy || !report || !(redo ? report.history.redo : report.history.undo).length) return
  return runPob(async () => {
    const label = await stepHistory(redo)
    if (label) notify((redo ? 'Redid ' : 'Undid ') + label + '.', true)
  }, refreshPob)
}

async function plannerSave() {
  if (notesDirty() && pobView.tab === 'notes') await applyNotes()
  if (intel.characterBusy || !currentPlannerReport() || !planner.meta?.dirty) return
  return runPob(async () => {
    await saveBuild()
    notify('Saved ' + (planner.meta?.name ?? 'the build') + '.', true)
  }, refreshPob)
}

function updatePobEditorStatus(message: string) {
  pobView.editorStatus = message
  const status = document.getElementById('pob-editor-status')
  if (status) status.textContent = message
}

function updateAccount() {
  const panel = document.getElementById('account-panel')
  if (!panel) return
  const focused = panel.contains(document.activeElement) ? document.activeElement : null
  const id = focused?.id
  const action = focused?.getAttribute('data-action')
  panel.innerHTML = accountPanel()
  if (id) document.getElementById(id)?.focus({ preventScroll: true })
  else if (action) panel.querySelector<HTMLElement>('[data-action="' + CSS.escape(action) + '"]')?.focus({ preventScroll: true })
}

function updateItemIntelligence() {
  const current = page === 'items' ? document.getElementById('item-intelligence') : null
  if (!current) return
  const item = safeItem(state.inspected)
  if (!item) return
  const focused = document.activeElement
  const id = focused instanceof HTMLElement && current.contains(focused) ? focused.id : ''
  const action = focused instanceof HTMLElement && current.contains(focused) ? focused.dataset.action : undefined
  const open = Array.from(current.querySelectorAll('details[open] > summary'), summary => summary.textContent)
  current.outerHTML = itemIntelligence(item)
  const panel = document.getElementById('item-intelligence')
  panel?.querySelectorAll('details').forEach(details => { if (open.includes(details.firstElementChild?.textContent ?? '')) details.open = true })
  if (id) document.getElementById(id)?.focus({ preventScroll: true })
  else if (action) panel?.querySelector<HTMLElement>('[data-action="' + CSS.escape(action) + '"]')?.focus({ preventScroll: true })
}

function searchResults(query: string) {
  const q = query.trim().toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  const matches = (text: string) => tokens.every(token => text.toLowerCase().includes(token))
  const destinations = pages.filter(link => matches(link.label)).map(link => '<button class="result-row" data-nav="' + link.id + '">' +
    icon(link.icon) + '<span>' + e(link.label) + '</span>' + icon('arrow')).join('')
  const recent = recentItems().map((item, index) => ({ item, index })).filter(({ item }) => matches([item.name, item.base, item.itemClass].join(' ')))
    .slice(0, q ? 5 : 3).map(({ item, index }) => recentItemRow(item, index)).join('')
  const references = q ? guides.filter(guide => guideMatches(guide, q)).slice(0, 8).map(guideRow).join('') : ''
  const commands = page === 'builds' && currentPlannerReport() ? commandRows(matchCommands(plannerCommands(plannerTabs, Boolean(planner.meta?.dirty)), query)) : ''
  return (commands ? '<p class="eyebrow padded">Build Planner</p>' + commands : '') +
    (destinations ? '<p class="eyebrow padded">Go to</p>' + destinations : '') +
    (recent ? '<p class="eyebrow padded">Recent inspections</p>' + recent : '') +
    (references ? '<p class="eyebrow padded">Field Guide</p>' + references : '')
}

function searchCatalog(input: HTMLInputElement) {
  const results = document.querySelector('#search-results')
  if (!results) return
  window.clearTimeout(lookupTimer)
  const revision = ++lookupRevision
  catalogRows = []
  const query = input.value
  const local = searchResults(query)
  const canSearch = desktop && query.trim().length >= 2
  results.innerHTML = local + '<p class="muted padded" data-search-status role="status"' + (local && !canSearch ? ' hidden' : '') + '>' +
    (canSearch ? 'Searching local catalog…' : local ? '' : 'No matching results.') + '</p>'
  if (!canSearch) return
  const current = () => lookupRevision === revision && input.isConnected && input.closest('dialog')?.open && input.value === query
  lookupTimer = window.setTimeout(() => {
    void native.catalogSearch(query.slice(0, 140)).then(rows => {
      if (!current()) return
      catalogRows = rows
      const status = results.querySelector<HTMLElement>('[data-search-status]')!
      if (rows.length) {
        status.remove()
        results.insertAdjacentHTML('beforeend', '<p class="eyebrow padded">Local game catalog</p>' + rows.map((row, index) =>
          '<button class="result-row" data-action="catalog:' + index + '">' + icon('journal', 17) +
          '<span>' + currencyLabel(row.name, row.kind === 'currency') + '<small>' + e(row.category) + '</small></span>' + icon('chevron', 15) + '</button>').join(''))
      } else if (!local) status.textContent = 'No matching results.'
      else status.hidden = true
    }).catch(() => {
      if (current()) results.querySelector<HTMLElement>('[data-search-status]')!.textContent = 'The local catalog is unavailable.'
    })
  }, 125)
}

function openSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('#search-dialog')!
  if (dialog.open) return
  ++lookupRevision
  dialog.innerHTML = '<div class="dialog-head"><div class="search-field">' + icon('search') +
    '<input id="global-search" type="search" maxlength="140" placeholder="Search items, guides, or pages" aria-label="Search Lumina" aria-describedby="search-keys"></div>' +
    '<button class="icon-button" aria-label="Close search" data-action="close-search">' + icon('close') + '</button></div><div class="dialog-results" id="search-results">' + searchResults('') +
    '</div><p class="dialog-keys" id="search-keys"><kbd>↑ ↓</kbd> Select <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close</p>'
  dialog.showModal()
  dialog.querySelector('input')?.focus()
}

function confirmAction(title: string, detail: string, label: string) {
  const dialog = root.querySelector<HTMLDialogElement>('#confirm-dialog')!
  if (root.querySelector('dialog[open]')) return Promise.resolve(false)
  dialog.innerHTML = '<form method="dialog" class="padded"><h2 id="confirm-title">' + e(title) + '</h2><p id="confirm-detail" class="muted">' + e(detail) +
    '</p><div class="actions controls"><button class="button" value="cancel" autofocus>Cancel</button><button class="button primary" value="confirm">' + e(label) + '</button></div></form>'
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise<boolean>(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true }))
}

function recordEvents(entries: JournalEntry[]) {
  const session = state.session
  if (!session || session.finishedAt) return false
  const beforeDropped = session.dropped ?? 0
  const result = appendSessionEntries(session, entries)
  if (!result.added) return false
  const saved = persist()
  if (page === 'journal' && journalSession() === session) {
    const summaryEl = document.getElementById('journal-summary')
    if (summaryEl) summaryEl.innerHTML = journalSummary(session)
    const notice = document.getElementById('journal-retention')
    if (notice) notice.innerHTML = journalRetentionNotice(session)
    const valEl = document.getElementById('journal-valuation')
    if (valEl) valEl.innerHTML = journalValuation(session)
    const entriesEl = document.getElementById('journal-entries')
    if (entriesEl) entriesEl.innerHTML = journalEntries(session)
    const undoBtn = document.getElementById('journal-undo-btn')
    if (undoBtn) undoBtn.hidden = !session.entries.length
  }
  if (page === 'home') {
    const bar = document.getElementById('home-live-session')
    if (bar) {
      const focusedAction = document.activeElement instanceof HTMLElement && bar.contains(document.activeElement)
        ? document.activeElement.dataset.action : undefined
      bar.outerHTML = homeSessionBar(session)
      if (focusedAction) document.querySelector<HTMLElement>('#home-live-session [data-action="' + CSS.escape(focusedAction) + '"]')?.focus({ preventScroll: true })
    }
  }
  if (saved && result.dropped > 0 && (beforeDropped === 0 || result.affectedTotals)) {
    notify('Older events were dropped at the 1,000-event session limit. Displayed totals cover retained events only.')
  }
  return saved
}

function addEvent(kind: JournalEntry['kind'], text: string) {
  recordEvents([{ kind, text, at: Date.now() }])
}

function canRefresh() {
  return !root.querySelector('dialog[open]') && !document.activeElement?.matches('input, textarea, select')
}

async function acceptBuild(text: string) {
  const build = parseBuild(text)
  if (state.build && !await confirmAction('Replace current build?', 'The new build will replace ' + state.build.name + ' and its saved checkpoints.', 'Replace build')) return
  state.build = build
  view.buildFilter = ''
  const saved = persist()
  render()
  if (saved) notify('Imported ' + build.name + '.', true)
}

function selectItem(item: Item, slot?: BaselineSlot) {
  state.inspected = view.itemDraft = item.raw
  if (slot !== undefined && matchingBaseline(state.gear, item, slot)) state.comparisonSlots[itemClassKey(item)] = slot
  view.itemError = ''
  const saved = persist()
  if (state.keepRecentItems) {
    try { saveRecentItems(rememberItem(recentItems(), item)) } catch { notify('Lumina could not save the recent inspection list.') }
  }
  nav('items')
  return saved
}

async function inspect(asBaseline = false) {
  try {
    const managed = asBaseline ? editedBaseline(safeItem(state.inspected)) : undefined
    const raw = asBaseline ? (view.baselineDraft ?? managed?.text ?? '') : view.itemDraft
    const item = parseItem(raw)
    if (asBaseline) {
      if (!isComparableGear(item)) throw new Error('Copy a supported piece of equipment to save a baseline.')
      const slot = view.baselineSlot ?? managed?.slot ?? 1
      const previous = matchingBaseline(state.gear, item, slot)
      const replaces = previous && !sameItemText(previous.text, raw)
      const resetThresholds = replaces && Object.keys(previous.thresholds).length > 0
      if (replaces && !await confirmAction('Replace gear baseline?', baselineLabel(previous) + ' will be replaced by ' + item.name + '.' +
        (resetThresholds ? ' This slot’s thresholds will be cleared.' : ''), 'Replace baseline')) return
      state.gear = saveBaseline(state.gear, item, slot)
      state.comparisonSlots[itemClassKey(item)] = slot
      view.gearEditor = baselineKey({ itemClass: item.itemClass, slot })
      view.baselineDraft = undefined
      view.baselineSlot = undefined
      view.baselineError = ''
      const saved = persist()
      render()
      if (saved) notify('Saved ' + item.name + ' to slot ' + slot + '.' + (resetThresholds ? ' Set new thresholds for this baseline.' : ''), true)
      return
    } else {
      if (selectItem(item)) notify('Inspected ' + item.name + '.', true)
      return
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (asBaseline) view.baselineError = message
    else view.itemError = message
    render()
  }
}

function exportJournal() {
  const session = journalSession()
  if (!session) return
  const literal = (value: string) => '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"'
  const rows = session.entries.map(entry => [new Date(entry.at).toISOString(), entry.kind, entry.text, entry.value?.league ?? '',
    entry.value?.currency ?? '', String(entry.value?.amount ?? ''), entry.value ? new Date(entry.value.observedAt).toISOString() : ''].map(literal).join(','))
  downloadText('lumina-session-' + new Date(session.startedAt).toISOString().slice(0, 10) + '.csv',
    ['Time (UTC),Type,Event,League,Currency,Amount,Valuation timestamp (UTC)', ...rows].join('\r\n'), 'text/csv;charset=utf-8')
}

function downloadText(name: string, content: string, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function selectMarketItem(name: string) {
  view.spend = marketIdByName(view.market, view.league, name) ?? ''
  if (view.spend) choosePair()
  else view.receive = ''
}

function installMarket(data: MarketHistory) {
  view.market = data
  const names = [...new Set(data.markets.map(row => row.league))]
  if (!names.includes(view.league)) view.league = names.includes('Standard') ? 'Standard' : names[0] ?? ''
  if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
  else choosePair()
}

function updateExchange() {
  const main = root.querySelector('main')
  if (page !== 'exchange' || !main) return
  const focused = document.activeElement
  main.innerHTML = exchange()
  if (directory.open) void loadDirectoryFacts()
  if (focused && main !== focused && !focused.isConnected) {
    if (focused.id) document.getElementById(focused.id)?.focus({ preventScroll: true })
    else main.querySelector<HTMLElement>('[data-action="market"]')?.focus({ preventScroll: true })
  }
}

function updateCraftRates() {
  if (page !== 'craft') return
  const pending = [...root.querySelectorAll<HTMLFormElement>('#craft-plan-form, #craft-material-form, [data-craft-material]')].map(form => new FormData(form))
  render()
  root.querySelectorAll<HTMLFormElement>('#craft-plan-form, #craft-material-form, [data-craft-material]').forEach((form, index) => {
    pending[index]?.forEach((value, key) => {
      const field = form.elements.namedItem(key)
      if (typeof value === 'string' && (field instanceof HTMLInputElement ||
        (field instanceof HTMLSelectElement && [...field.options].some(option => option.value === value)))) field.value = value
    })
  })
}

async function refreshMarket() {
  if (view.marketBusy) return
  if (!desktop) throw new Error('The GGG exchange connection is available in the Windows app.')
  view.marketBusy = true
  view.marketError = ''
  updateExchange()
  updateCraftRates()
  try {
    installMarket(await native.market())
  } catch (error) {
    view.marketError = String(error)
  } finally {
    view.marketBusy = false
    updateExchange()
    updateCraftRates()
    void hydrateOverlayBundle(true)
  }
}

function toggleEntry(entries: string[], id: string) {
  return entries.includes(id) ? entries.filter(entry => entry !== id) : [...entries, id]
}

async function dispatch(id: string) {
  const [name, target, extra] = id.split(':')
  switch (name) {
    case 'database-find':
      Object.assign(database, { query: decodeURIComponent(target).slice(0, 110), kind: '', offset: 0 })
      selectDatabaseEntry()
      return nav('database')
    case 'database-reset':
      Object.assign(database, { query: '', kind: '', offset: 0 })
      render()
      browseDatabase()
      return document.getElementById('database-query')?.focus({ preventScroll: true })
    case 'database-page':
      database.offset = Math.max(0, Math.min(database.total - 1, database.offset + (target === 'next' ? 24 : -24)))
      browseDatabase()
      return document.getElementById('database-query')?.focus({ preventScroll: true })
    case 'database-entry': {
      selectDatabaseEntry(database.rows[Number(target)])
      const details = document.getElementById('database-details')
      if (!details || !database.entry) return
      details.innerHTML = databaseDetails()
      document.querySelectorAll('[data-action^="database-entry:"]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-action') === id))
      })
      if (details.getBoundingClientRect().top > window.innerHeight - 100) details.scrollIntoView({ block: 'start' })
      return
    }
    case 'database-level': {
      const level = Number(target)
      if (!Number.isInteger(level) || level < 1 || level > 100) return
      database.level = level
      const input = document.getElementById('database-level') as HTMLInputElement | null
      if (input) input.value = String(level)
      document.querySelectorAll<HTMLButtonElement>('[data-action^="database-level:"]').forEach(button => {
        button.classList.toggle('active', button.dataset.action === 'database-level:' + level)
      })
      return void loadAffixPool(level, database.side)
    }
    case 'database-craft-odds': {
      const baseName = decodeURIComponent(target ?? '').trim().slice(0, 100)
      const pct = extra ?? ''
      if (!baseName) return
      const current = activeCraft()
      saveCraftSettings(baseName, current.league, current.currency, current.attempts, pct)
      nav('craft')
      return notify('Loaded ' + baseName + ' with ~' + pct + '% estimated hit chance.', true)
    }
    case 'exchange-tab':
      directory.open = target === 'directory'
      render()
      return
    case 'directory-feature':
      selectCurrencyGroup(target)
      render()
      return document.getElementById('directory-item')?.focus()
    case 'directory-craft':
      craftView.material = directory.selected
      craftView.count = directory.quantity
      nav('craft')
      return document.getElementById('craft-material-name')?.focus()
    case 'directory-pair': {
      const pair = directoryPair(decodeURIComponent(target))
      if (!pair) return
      directory.open = false
      Object.assign(view, { spend: pair.from, receive: pair.to, quantity: directory.quantity, exchangeQuery: '', exchangeTarget: '' })
      render()
      return document.getElementById('quantity')?.focus({ preventScroll: true })
    }
    case 'directory-copy': {
      const item = safeItem(state.inspected)
      const name = item && directoryName(priceLookup(item).name ?? '')
      if (!item || !name) return
      Object.assign(directory, { open: true, selected: name, group: '', query: '', quantity: String(itemQuantity(item)) })
      return nav('exchange')
    }
    case 'exchange-find': {
      const name = decodeURIComponent(target)
      const entry = directoryName(name)
      if (entry) {
        Object.assign(directory, { open: true, selected: entry, group: '', query: '', quantity: '1' })
        nav('exchange')
        return document.getElementById('directory-item')?.focus()
      }
      directory.open = false
      view.exchangeQuery = name
      view.exchangeTarget = name
      if (view.market) selectMarketItem(name)
      nav('exchange')
      if (!view.market && desktop) void refreshMarket()
      return
    }
    case 'exchange-watch-add':
      updateExchangeWatch()
      return updateExchange()
    case 'exchange-watch-remove':
      updateExchangeWatch(Number(target))
      return updateExchange()
    case 'exchange-watch-open': {
      const pair = exchangeWatch[Number(target)]
      if (!pair) return
      Object.assign(view, { league: pair.league, spend: pair.from, receive: pair.to, exchangeQuery: '', exchangeTarget: '' })
      choosePair()
      return updateExchange()
    }
    case 'exchange-qty': {
      const numeric = Number(target)
      if (!target || !Number.isFinite(numeric) || numeric < 0) return
      view.quantity = target
      const input = document.querySelector<HTMLInputElement>('#quantity')
      if (input) input.value = target
      const estimate = document.getElementById('market-estimate')
      if (estimate) estimate.innerHTML = conversionResult()
      document.querySelectorAll<HTMLButtonElement>('[data-action^="exchange-qty:"]').forEach(button => {
        const active = button.dataset.action === id
        button.classList.toggle('active', active)
        button.setAttribute('aria-pressed', String(active))
      })
      return
    }
    case 'craft-for': {
      const current = activeCraft()
      saveCraftSettings(decodeURIComponent(target).slice(0, 100), current.league, current.currency, current.attempts, current.hitChance !== undefined ? String(current.hitChance) : '')
      return nav('craft')
    }
    case 'craft-template': {
      const template = applyCraftTemplate(target ?? '')
      render()
      return notify('Loaded ' + template.label + ' template.', true)
    }
    case 'craft-budget-new':
      addCraftBudget('New craft', false)
      render()
      document.getElementById('craft-name')?.focus()
      return notify('Created a new craft budget.', true)
    case 'craft-budget-clone':
      addCraftBudget('', true)
      render()
      document.getElementById('craft-name')?.focus()
      return notify('Duplicated the craft budget.', true)
    case 'craft-budget-delete': {
      const current = activeCraft()
      if (craftLibrary.budgets.length <= 1 || !await confirmAction('Delete craft budget?', current.name + ' and its material list will be removed.', 'Delete budget')) return
      deleteCraftBudget()
      render()
      return notify('Removed ' + current.name + '.', true)
    }
    case 'craft-material': {
      craftView.material = decodeURIComponent(target)
      const input = document.querySelector<HTMLInputElement>('#craft-material-name')
      if (input) { input.value = craftView.material; input.focus() }
      const matches = document.getElementById('craft-material-matches')
      if (matches) matches.innerHTML = craftMaterialMatches()
      return
    }
    case 'craft-remove':
      removeCraftMaterial(Number(target))
      return render()
    case 'craft-copy':
      await navigator.clipboard.writeText(craftSummaryText())
      return notify('Craft budget summary copied.', true)
    case 'craft-clear':
      if (!activeCraft().materials.length || !await confirmAction('Clear craft materials?', 'All material lines in this budget will be removed.', 'Clear materials')) return
      clearCraftMaterials()
      render()
      return notify('Craft materials cleared.', true)
    case 'craft-log': {
      if (!state.session || state.session.finishedAt) throw new Error('Start a Session Journal session first.')
      const current = activeCraft()
      const { total, allUnavailable } = craftTotals()
      if (allUnavailable || !Number.isFinite(total) || total <= 0 || total > 1e9) throw new Error('Enter valid material costs before recording.')
      const league = current.league || (view.market ? view.league : preferences.league) || 'Standard'
      const at = Date.now()
      const label = 'Craft · ' + current.name + (current.attempts > 1 ? ' (' + current.attempts + ' attempts)' : '')
      if (recordEvents([{ at, kind: 'expense', text: label.slice(0, 240), value: { league, currency: current.currency, amount: total, observedAt: at } }])) {
        notify('Craft cost recorded in the active session.', true)
      }
      return
    }
    case 'atlas-route':
      if (atlasRoutes.some(route => route.id === target)) { atlasView.route = target; render() }
      return
    case 'atlas-quick-run': {
      const label = decodeURIComponent(target ?? '').trim().slice(0, 160)
      if (!label) return
      if (!state.session || state.session.finishedAt) throw new Error('Start a Session Journal session first.')
      if (recordEvents([{ at: Date.now(), kind: 'map', text: 'Map attempt · ' + label }])) {
        notify('Logged ' + label + ' to the active session.', true)
      }
      return
    }
    case 'atlas-clear-copy':
      atlasView.copy = ''
      atlasView.checkedCopy = false
      return render()
    case 'atlas-copy-last': {
      const item = safeItem(state.inspected)
      if (!item || !isMapItem(item)) throw new Error('Inspect a Waystone or Tablet in Item Workbench first.')
      atlasView.copy = state.inspected
      atlasView.checkedCopy = true
      return render()
    }
    case 'map-risk-toggle': {
      if (!mapRiskRules.some(rule => rule.id === target)) return
      state.ignoredMapRisks = toggleEntry(state.ignoredMapRisks, target)
      atlasView.regexOpen = true
      persist()
      return render()
    }
    case 'map-risk-reset':
      state.ignoredMapRisks = []
      atlasView.regexOpen = true
      if (persist()) notify('All map risk warnings re-enabled.', true)
      return render()
    case 'atlas-regex-mode':
      if (target === 'avoid' || target === 'match') {
        atlasView.regexMode = target
        atlasView.regexOpen = true
        render()
      }
      return
    case 'atlas-copy-regex': {
      const built = buildStashRegex(activeMapRiskIds(), atlasView.regexMode)
      if (!built.regex) return
      await navigator.clipboard.writeText(built.regex)
      return notify('PoE2 stash regex copied (' + built.length + ' chars).', true)
    }
    case 'filter-preset':
      selectFilterPreset(target)
      return render()
    case 'filter-currency':
      toggleFilterCurrency(decodeURIComponent(target))
      return render()
    case 'filter-base-remove':
      removeFilterBase(Number(target))
      return render()
    case 'filter-base-quick': {
      const base = decodeURIComponent(target ?? '')
      const added = toggleFilterBase(base, filterView.config.baseMinLevel)
      render()
      return notify((added ? 'Added ' : 'Removed ') + base + (added ? ' to target bases.' : ' from target bases.'), true)
    }
    case 'filter-add-base': {
      const base = decodeURIComponent(target ?? '')
      const parsedLevel = extra ? Number(extra) : undefined
      const level = parsedLevel !== undefined && Number.isInteger(parsedLevel) && parsedLevel >= 1 && parsedLevel <= 100
        ? parsedLevel : 80
      addFilterBase(base, level)
      if (page === 'filters') render()
      return notify('Added ' + base + ' (iLvl ' + level + '+) to Loot Filter Workshop.', true)
    }
    case 'filter-clear':
      clearFilterImport()
      return render()
    case 'filter-reset-priority':
      resetFilterPriority()
      render()
      return notify('Priority drops restored to defaults.', true)
    case 'filter-copy':
      await navigator.clipboard.writeText(workshopExport().content)
      return notify('Generated filter text copied.', true)
    case 'filter-export': {
      const output = workshopExport()
      downloadText(output.name, output.content)
      filterView.status = 'Export started for ' + output.name + '.'
      const filterStatus = document.getElementById('filter-export-status')
      if (filterStatus) filterStatus.textContent = filterView.status
      notify(filterView.status, true)
      return
    }
    case 'filter-save':
      return void saveFilterToGame().then(status => {
        const line = document.getElementById('filter-export-status')
        if (line) line.textContent = status
        notify('Filter saved for PoE2.', true)
      }).catch(error => notify(error instanceof Error ? error.message : String(error)))
    case 'quit': return desktop ? native.quit() : undefined
    case 'account': return accountAction(target, updateAccount)
    case 'account-checklist': {
      const name = account.data.character?.data.character.name
      if (!name || !account.status?.scopes.length) return
      const checklist = state.campaigns.find(row => row.name.toLowerCase() === name.toLowerCase())
      if (checklist) state.campaignId = checklist.id
      else addCampaign(state, name, crypto.randomUUID())
      view.campaignError = ''
      persist()
      return nav('guides')
    }
    case 'search': return openSearch()
    case 'close-search': return document.querySelector<HTMLDialogElement>('#search-dialog')?.close()
    case 'planner-command': {
      document.querySelector<HTMLDialogElement>('#search-dialog')?.close()
      const command = decodeURIComponent(target ?? '')
      if (!command || command.startsWith('planner-command')) return
      if (command.startsWith('pob-tab:')) return switchPobTab(command.slice('pob-tab:'.length), true)
      if (command.startsWith('planner-tree-') && pobView.tab !== 'tree') {
        choosePobTab('tree')
        render()
      }
      return dispatch(command)
    }
    case 'planner-shortcuts': {
      const dialog = document.querySelector<HTMLDialogElement>('#shortcut-dialog')
      if (!dialog || root.querySelector('dialog[open]')) return
      dialog.innerHTML = shortcutSheetHtml()
      dialog.showModal()
      return
    }
    case 'planner-shortcuts-close': return document.querySelector<HTMLDialogElement>('#shortcut-dialog')?.close()
    case 'catalog': {
      const entry = catalogRows[Number(target)]
      const pane = document.getElementById('search-results')
      if (entry && pane) {
        pane.innerHTML = catalogEntryDetails(entry)
        pane.querySelector('button')?.focus()
      }
      return
    }
    case 'catalog-back': {
      const input = document.querySelector<HTMLInputElement>('#global-search')
      if (input) { searchCatalog(input); input.focus() }
      return
    }
    case 'catalog-live': {
      if (intel.catalogStatus === 'Checking…') return
      const update = (status: string) => {
        intel.catalogStatus = status
        const result = document.getElementById('catalog-live-result')
        if (result) result.textContent = status
      }
      update('Checking…')
      try {
        const [patch, catalog] = await Promise.all([native.catalogLivePatch(), intel.catalogInfo ?? native.catalogInfo()])
        intel.catalogInfo = catalog
        update('Live PoE2 ' + patch + (catalog.patch === patch ? ' · bundled catalog matches' : ' · catalog version differs'))
      } catch (error) { update(String(error)) }
      return
    }
    case 'reference': return native.reference(decodeURIComponent(target))
    case 'inspect': return inspect()
    case 'clear-item':
      view.itemDraft = ''
      state.inspected = ''
      view.itemError = ''
      invalidateItem()
      persist()
      return render()
    case 'baseline': return inspect(true)
    case 'recent-item': {
      const index = Number(target)
      const entry = recentItems()[index]
      if (!entry) return
      const reopeningFromList = document.activeElement?.closest('#recent-items')
      selectItem(parseItem(entry.text))
      if (reopeningFromList) {
        const current = recentItems().findIndex(item => item.text === entry.text)
        root.querySelector<HTMLElement>('#recent-items [data-action="recent-item:' + current + '"]')?.focus({ preventScroll: true })
      }
      return
    }
    case 'clear-recent':
      if (!recentItems().length || !await confirmAction('Clear recent inspections?', 'This removes the saved copies from your recent list.', 'Clear list')) return
      try {
        saveRecentItems([])
        render()
        return notify('Recent inspections cleared.', true)
      } catch {
        return notify('Lumina could not clear the recent inspection list.')
      }
    case 'quickstart-sample':
    case 'sample':
      view.itemDraft = SAMPLE_ITEM
      view.baselineDraft = SAMPLE_CURRENT
      view.gearEditor = undefined
      view.baselineSlot = undefined
      view.itemError = view.baselineError = ''
      if (!state.inspected && !state.gear.length) {
        state.inspected = SAMPLE_ITEM
        state.gear = saveBaseline(state.gear, parseItem(SAMPLE_CURRENT))
        view.baselineDraft = undefined
        persist()
      }
      if (name === 'quickstart-sample') return nav('items')
      render()
      if (desktop) void enrichItem(state.inspected, updateItemIntelligence)
      return
    case 'baseline-item': {
      const item = safeItem(state.inspected)
      if (!item || !isComparableGear(item)) return
      view.baselineDraft = item.raw
      view.gearEditor = ''
      view.baselineSlot = baselineSlots.find(slot => !matchingBaseline(state.gear, item, slot)) ?? preferredBaseline(state, item)?.slot
      view.baselineError = ''
      render()
      document.getElementById('baseline-slot')?.focus()
      return
    }
    case 'copy-baseline': {
      const selected = editedBaseline(safeItem(state.inspected))
      if (!selected) return
      await navigator.clipboard.writeText(selected.text)
      return notify('Equipped baseline copied.', true)
    }
    case 'clear-baseline': {
      const selected = editedBaseline(safeItem(state.inspected))
      if (!selected || !await confirmAction('Remove gear baseline?', baselineLabel(selected) + ' and its saved thresholds will be removed.', 'Remove baseline')) return
      state.gear = state.gear.filter(entry => entry !== selected)
      const key = itemClassKey(selected)
      if (state.comparisonSlots[key] === selected.slot) delete state.comparisonSlots[key]
      view.gearEditor = undefined
      view.baselineDraft = undefined
      view.baselineSlot = undefined
      persist()
      return render()
    }
    case 'criteria': {
      const item = safeItem(state.inspected)
      if (item) {
        await navigator.clipboard.writeText(tradeCriteria(item))
        notify('Trade criteria copied.', true)
      }
      return
    }
    case 'trade': {
      const inspected = safeItem(state.inspected)
      if (inspected) {
        const smart = buildSmartTradeSearch(inspected, activeEconomyLeague())
        void navigator.clipboard.writeText(smart.summary).catch(() => undefined)
        notify('Smart trade filters copied — opening PoE2 Trade.', true)
        return native.reference(smart.url)
      }
      return native.reference('https://www.pathofexile.com/trade2')
    }
    case 'overlay-trade-search': {
      const parsed = overlayText ? safeItem(overlayText) : undefined
      if (!parsed) return
      const smart = buildSmartTradeSearch(parsed, activeEconomyLeague(), overlayTradeTune.options)
      void navigator.clipboard.writeText(smart.summary).catch(() => undefined)
      notify('Smart trade filters copied — opening PoE2 Trade.', true)
      return native.reference(smart.url)
    }
    case 'overlay-tune-toggle': {
      overlayTradeTune = { ...overlayTradeTune, open: !overlayTradeTune.open }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewMarketTools(dialog)
      return
    }
    case 'overlay-tune-tol': {
      if (target !== 'tight' && target !== 'fair' && target !== 'wide') return
      overlayTradeTune = { open: true, options: { ...overlayTradeTune.options, tolerance: target as TradeTolerance } }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewMarketTools(dialog)
      return
    }
    case 'overlay-tune-stat': {
      const parsed = overlayText ? safeItem(overlayText) : undefined
      const statId = decodeURIComponent(target ?? '').trim()
      if (!parsed || !statId) return
      const current = overlayTradeTune.options.selectedIds ?? defaultSelectedStatIds(parsed, overlayTradeTune.options.tolerance ?? 'fair')
      const next = current.includes(statId) ? current.filter(id => id !== statId) : [...current, statId]
      overlayTradeTune = { open: true, options: { ...overlayTradeTune.options, selectedIds: next } }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewMarketTools(dialog)
      return
    }
    case 'overlay-tune-opt': {
      const opts = { ...overlayTradeTune.options }
      if (target === 'matchBase') opts.matchBase = !opts.matchBase
      else if (target === 'includeDps') opts.includeDps = !(opts.includeDps ?? true)
      else if (target === 'includeDefense') opts.includeDefense = !(opts.includeDefense ?? true)
      else return
      overlayTradeTune = { open: true, options: opts }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewMarketTools(dialog)
      return
    }
    case 'overlay-size': {
      if (!isOverlaySize(target)) return
      state.overlaySize = target
      const saved = persist()
      if (desktop) void native.setOverlaySize(target).catch(error => notify(String(error)))
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog) dialog.dataset.overlaySize = target
      if (page === 'settings') render()
      if (saved) notify('Overlay size set to ' + target + '.', true)
      return
    }
    case 'record-shortcut': {
      const input = document.getElementById(target) as HTMLInputElement | null
      if (input) {
        input.focus()
        input.select()
      }
      return
    }
    case 'clear-shortcut': {
      if (target === 'capture' || target === 'economy') return saveShortcutChoice(target, '')
      return
    }
    case 'preset-shortcut': {
      if ((target === 'capture' || target === 'economy') && extra) {
        return saveShortcutChoice(target, extra)
      }
      return
    }
    case 'copy-oauth-redirect': {
      const uri = account.status?.redirect_uri || 'http://127.0.0.1:17691/callback'
      return navigator.clipboard.writeText(uri).then(() => notify('Redirect URI copied.', true))
    }
    case 'clear-oauth-config': {
      if (!desktop) return
      return saveAccountConfig('', 17691).then(() => {
        updateAccount()
        notify('Saved OAuth client cleared.', true)
      }).catch(error => notify(String(error)))
    }
    case 'exchange-source': return native.reference('https://www.pathofexile.com/developer/docs/reference#currencyexchange')
    case 'preview': {
      const text = safeItem(state.inspected)?.raw ?? SAMPLE_ITEM
      if (desktop) return native.preview(text)
      overlayText = text
      overlayTab = 'item'
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      overlayFieldFilter = 'all'
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.dataset.overlaySize = state.overlaySize
      dialog.innerHTML = renderPreviewDialog()
      return dialog.showModal()
    }
    case 'preview-economy': {
      if (desktop) return native.openOverlayTab('currency')
      overlayText = safeItem(state.inspected)?.raw ?? SAMPLE_ITEM
      overlayTab = 'currency'
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.dataset.overlaySize = state.overlaySize
      dialog.innerHTML = renderPreviewDialog()
      dialog.showModal()
      dialog.querySelector<HTMLInputElement>('#overlay-currency-query')?.focus()
      return
    }
    case 'default-currency': {
      if (!isTradeCurrency(target)) return
      preferences.defaultCurrency = target
      const saved = persistPreferences()
      if (page === 'exchange') updateExchange()
      else if (page === 'items') updateItemIntelligence()
      else render()
      if (saved) notify('Default currency set to ' + target + '.', true)
      return
    }
    case 'economy-lookup-pick': {
      economyLookup.selected = decodeURIComponent(target ?? '')
      refreshLookupInPlace()
      return
    }
    case 'economy-lookup-qty': {
      const numeric = Number(target)
      if (!target || !Number.isFinite(numeric) || numeric <= 0) return
      economyLookup.quantity = target
      const card = document.getElementById('economy-lookup-card')
      if (card) card.innerHTML = economyLookupCard()
      return
    }
    case 'economy-lookup-open': {
      const itemName = decodeURIComponent(target ?? '').trim()
      if (!itemName) return
      directory.open = false
      economyLookup.selected = itemName
      economyLookup.query = ''
      updateExchange()
      document.getElementById('economy-lookup-query')?.focus({ preventScroll: true })
      return
    }
    case 'bulk-bag-add': {
      const itemName = economyLookup.selected.trim() || 'Divine Orb'
      const qty = Number(economyLookup.quantity)
      addBulkBagItem(itemName, Number.isFinite(qty) && qty > 0 ? qty : 1)
      updateExchange()
      return notify('Added ' + (Number.isFinite(qty) && qty > 0 ? qty : 1) + ' × ' + itemName + ' to bulk bag.', true)
    }
    case 'bulk-bag-remove':
      removeBulkBagItem(Number(target))
      return updateExchange()
    case 'bulk-bag-clear':
      clearBulkBag()
      return updateExchange()
    case 'bulk-bag-copy':
      if (!bulkBag.length) return
      await navigator.clipboard.writeText(bulkBagSummaryText())
      return notify('Bulk bag breakdown copied.', true)
    case 'bulk-bag-log': {
      if (!state.session || state.session.finishedAt) throw new Error('Start a Session Journal session first.')
      if (!bulkBag.length) return
      const summary = evaluateBulkBag(bulkBag, view.market, activeEconomySnapshots(), activeEconomyLeague())
      const currency = preferences.defaultCurrency
      const total = summary.totals[currency]
      if (total === undefined || !Number.isFinite(total) || total <= 0 || total > 1e15) throw new Error('No priced total in ' + currency + ' to log.')
      const at = Date.now()
      const label = 'Bulk loot · ' + summary.rows.length + (summary.rows.length === 1 ? ' item' : ' items')
      if (recordEvents([{ at, kind: 'loot', text: label, value: { league: summary.league || 'Standard', currency, amount: total, observedAt: at } }])) {
        notify('Logged bulk bag total to active session.', true)
      }
      return
    }
    case 'economy-pin-currency':
    case 'overlay-pin-currency': {
      const itemName = decodeURIComponent(target ?? '').trim()
      if (!itemName) return
      const toggled = togglePinnedCurrency(preferences.pinnedCurrencies, itemName)
      preferences.pinnedCurrencies = toggled.next
      const saved = persistPreferences()
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
        refreshPreviewCurrencyCard(dialog)
      }
      if (page === 'exchange') updateExchange()
      if (saved) notify(toggled.pinned ? 'Pinned ' + itemName + ' to overlay.' : 'Unpinned ' + itemName + '.', true)
      return
    }
    case 'overlay-default-currency': {
      if (!isTradeCurrency(target)) return
      preferences.defaultCurrency = target
      persistPreferences()
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        const defaults = dialog.querySelector('#overlay-currency-defaults')
        if (defaults) defaults.innerHTML = overlayCurrencyDefaultPills(preferences.defaultCurrency, bundle.league ?? '')
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
        const res = dialog.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyQuery.trim() ? overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results) : ''
        refreshPreviewCurrencyCard(dialog)
        const slot = dialog.querySelector('#overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
      }
      if (page === 'exchange') updateExchange()
      else if (page === 'items') updateItemIntelligence()
      return
    }
    case 'overlay-cat': {
      const term = decodeURIComponent(target ?? '').trim()
      overlayCurrencyQuery = !term || overlayCurrencyQuery.trim().toLowerCase() === term.toLowerCase() ? '' : term
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const input = dialog.querySelector<HTMLInputElement>('#overlay-currency-query')
        if (input) input.value = overlayCurrencyQuery
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        overlayCurrencySelected = resolved.selected
        const cats = dialog.querySelector('#overlay-cat-chips')
        if (cats) cats.innerHTML = overlayCategoryChips(overlayCurrencyQuery)
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
        const res = dialog.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyQuery.trim() ? overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results) : ''
        refreshPreviewCurrencyCard(dialog)
        input?.focus()
      }
      return
    }
    case 'overlay-copy-conv': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      const from = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-from')?.value || resolved.selected
      const to = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-to')?.value || overlayConvertTo || preferences.defaultCurrency
      const text = overlayConversionCopyText(from, to, overlayCurrencyQty, bundle)
      if (!text) return notify('No cached conversion to copy.')
      return navigator.clipboard.writeText(text).then(() => notify('Conversion copied.', true))
    }
    case 'overlay-chart-window': {
      const days = Number(target)
      if (days !== 7 && days !== 3 && days !== 1) return
      overlayChartWindow = days
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewCurrencyCard(dialog)
      return
    }
    case 'overlay-bag-toggle': {
      overlayQuickBag = { ...overlayQuickBag, open: !overlayQuickBag.open }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewCurrencyCard(dialog)
      return
    }
    case 'overlay-bag-add': {
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      const itemName = resolved.selected
      if (!itemName) return
      const key = currencyKey(itemName)
      const nextItems = overlayQuickBag.items.map(row => ({ ...row }))
      const existing = nextItems.find(row => currencyKey(row.name) === key)
      if (existing) existing.quantity = sanitizeOverlayQty(existing.quantity + overlayCurrencyQty)
      else nextItems.push({ name: itemName, quantity: overlayCurrencyQty })
      overlayQuickBag = { open: true, items: nextItems }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewCurrencyCard(dialog)
      notify('Added ' + overlayCurrencyQty + ' × ' + itemName + ' to Quick Bag.', true)
      return
    }
    case 'overlay-bag-remove': {
      const idx = Number(target)
      if (!Number.isInteger(idx) || idx < 0 || idx >= overlayQuickBag.items.length) return
      overlayQuickBag = { ...overlayQuickBag, items: overlayQuickBag.items.filter((_, i) => i !== idx) }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewCurrencyCard(dialog)
      return
    }
    case 'overlay-bag-clear': {
      overlayQuickBag = { ...overlayQuickBag, items: [] }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) refreshPreviewCurrencyCard(dialog)
      return
    }
    case 'overlay-bag-log': {
      if (!state.session || state.session.finishedAt) return
      const payload = overlayQuickBagLogPayload(overlayQuickBag.items, previewOverlayBundle(), preferences.defaultCurrency)
      if (!payload) return notify('Add priced drops to Quick Bag before logging.')
      if (recordEvents([{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
      }])) {
        overlayQuickBag = { ...overlayQuickBag, items: [] }
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
        if (dialog) {
          refreshPreviewCurrencyCard(dialog)
          const slot = dialog.querySelector('#overlay-session-slot')
          if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
        }
        notify('Logged Quick Bag haul to session.', true)
      }
      return
    }
    case 'overlay-field-filter': {
      if (target !== 'all' && target !== 'unclaimed' && target !== 'bosses' && target !== 'endgame') return
      overlayFieldFilter = target
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const filtersEl = dialog.querySelector('#overlay-field-filters')
        const list = dialog.querySelector('#overlay-field-list')
        const query = dialog.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
        if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(overlayFieldFilter)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter)
      }
      return
    }
    case 'overlay-build-filter': {
      if (target !== 'All' && target !== 'Passive' && target !== 'Gem' && target !== 'Gear') return
      overlayBuildFilter = target
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      return
    }
    case 'overlay-copy-value': {
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      const text = overlayValueCopyText(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency)
      if (!text) return notify('No cached value to copy.')
      return navigator.clipboard.writeText(text).then(() => notify('Value copied.', true))
    }
    case 'overlay-copy-item-value': {
      const parsed = overlayText ? safeItem(overlayText) : undefined
      const text = overlayItemCopyText(parsed, undefined, previewOverlayBundle(), preferences.defaultCurrency)
      if (!text) return notify('No cached value to copy.')
      return navigator.clipboard.writeText(text).then(() => notify('Item value copied.', true))
    }
    case 'overlay-log-item-drop': {
      if (!state.session || state.session.finishedAt) return
      const parsed = overlayText ? safeItem(overlayText) : undefined
      const payload = overlayItemLogPayload(parsed, undefined, previewOverlayBundle(), preferences.defaultCurrency)
      if (!payload) return notify('Load cached market rates before logging a drop.')
      if (recordEvents([{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
      }])) {
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
        const slot = dialog?.querySelector('#overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
        notify('Logged drop to session.', true)
      }
      return
    }
    case 'overlay-refresh-economy': {
      if (!desktop) return notify('Live poe.ninja refresh is available in the Windows app.')
      const source = effectiveEconomySource(preferences.proxy)
      const bundle = await native.refreshOverlayEconomy(source, activeEconomyLeague() || undefined, true)
      if (effectiveEconomySource(preferences.proxy) !== source) return
      intel.overlaySnapshots = bundle.snapshots
      if (bundle.league && !preferences.league) {
        preferences.league = bundle.league
        persistPreferences()
      }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      if (page === 'exchange') updateExchange()
      notify('poe.ninja prices refreshed.', true)
      return
    }
    case 'overlay-conv-swap': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      const fromEl = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-from')
      const toEl = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-to')
      const readout = dialog?.querySelector('#overlay-conv-readout')
      if (fromEl && toEl && readout) {
        const nextFrom = toEl.value
        const nextTo = fromEl.value
        fromEl.value = nextFrom
        toEl.value = nextTo
        overlayConvertTo = nextTo
        readout.innerHTML = overlayConversionReadout(nextFrom, nextTo, overlayCurrencyQty, previewOverlayBundle())
      }
      return
    }
    case 'overlay-pick': {
      const picked = decodeURIComponent(target ?? '').trim()
      if (!picked) return
      overlayCurrencySelected = picked
      overlayConvertTo = ''
      previewRecentCurrencies = [picked, ...previewRecentCurrencies.filter(row => row.toLowerCase() !== picked.toLowerCase())].slice(0, 6)
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, picked, preferences.pinnedCurrencies)
        const res = dialog.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyQuery.trim() ? overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, picked) : ''
        const recent = dialog.querySelector('#overlay-currency-recent')
        if (recent) recent.innerHTML = overlayRecentCurrencies(previewRecentCurrencies, picked)
        refreshPreviewCurrencyCard(dialog)
      }
      return
    }
    case 'overlay-log-map': {
      if (!state.session || state.session.finishedAt) return
      if (recordEvents([{ at: Date.now(), kind: 'map', text: view.zone ? 'Map attempt · ' + view.zone : 'Map attempt' }])) {
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
        const slot = dialog?.querySelector('#overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
        notify('Map attempt logged.', true)
      }
      return
    }
    case 'overlay-log-drop': {
      if (!state.session || state.session.finishedAt) return
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      const payload = overlayValuationForLog(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency)
      if (!payload) return notify('Load cached market rates before logging a drop.')
      if (recordEvents([{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
      }])) {
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
        const slot = dialog?.querySelector('#overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
        notify('Logged ' + overlayCurrencyQty + ' × ' + resolved.selected + ' to session.', true)
      }
      return
    }
    case 'overlay-check-guide': {
      const guideId = decodeURIComponent(target ?? '')
      if (!guides.some(guide => guide.id === guideId && guide.reward)) return
      const campaign = activeCampaign(state)
      campaign.checked = toggleEntry(campaign.checked, guideId)
      if (!persist()) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const summary = dialog.querySelector('#overlay-field-summary')
        const list = dialog.querySelector('#overlay-field-list')
        const query = dialog.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
        if (summary) summary.innerHTML = overlayFieldSummary(view.zone, state)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter)
      }
      return
    }
    case 'overlay-check-goal': {
      const goalId = decodeURIComponent(target ?? '')
      const goal = state.build?.goals.find(entry => entry.id === goalId)
      if (!goal) return
      goal.done = !goal.done
      if (!persist()) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      return
    }
    case 'overlay-stack': {
      overlayCurrencyQty = sanitizeOverlayQty(target)
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        const qtyInput = dialog.querySelector<HTMLInputElement>('#overlay-stack-qty')
        if (qtyInput) qtyInput.value = String(overlayCurrencyQty)
        const rates = dialog.querySelector('#overlay-currency-rates')
        if (rates) rates.innerHTML = overlayCurrencyRatesHtml(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency)
        const readout = dialog.querySelector('#overlay-conv-readout')
        const fromEl = dialog.querySelector<HTMLSelectElement>('#overlay-conv-from')
        const toEl = dialog.querySelector<HTMLSelectElement>('#overlay-conv-to')
        if (readout && fromEl && toEl) {
          readout.innerHTML = overlayConversionReadout(fromEl.value, toEl.value, overlayCurrencyQty, bundle)
        }
        const bagEl = dialog.querySelector('#overlay-quick-bag')
        if (bagEl && overlayQuickBag.open) {
          const hasSession = Boolean(state.session && !state.session.finishedAt)
          bagEl.innerHTML = overlayQuickBagInner(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency, hasSession, overlayQuickBag.items)
        }
        dialog.querySelectorAll<HTMLButtonElement>('[data-action^="overlay-stack:"]').forEach(button => {
          const active = button.dataset.action === 'overlay-stack:' + overlayCurrencyQty
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        })
      }
      return
    }
    case 'overlay-tab':
      if (target === 'item' || target === 'currency' || target === 'field' || target === 'build') {
        overlayTab = target
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
        if (dialog?.open) {
          dialog.innerHTML = renderPreviewDialog()
          dialog.querySelector<HTMLButtonElement>('[data-action="overlay-tab:' + target + '"]')?.focus()
        }
      }
      return
    case 'overlay-baseline': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) overlayComparisonSlot = switchOverlayBaseline(dialog, overlayText, state, target) ?? overlayComparisonSlot
      return
    }
    case 'overlay-page':
      if (target === 'guides' || target === 'builds' || target === 'exchange' || target === 'settings') return nav(target)
      return
    case 'close-overlay':
      return document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
    case 'overlay-workbench':
      if (!overlayText) return
      return selectItem(parseItem(overlayText), overlayComparisonSlot)
    case 'overlay-criteria': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog && await copyOverlayCriteria(dialog, overlayText)) notify('Trade criteria copied.', true)
      return
    }
    case 'group':
      view.guideGroup = target
      return render()
    case 'guide-unclaimed':
      toggleGuideUnclaimed()
      return render()
    case 'delete-campaign': {
      if (state.campaigns.length <= 1 || !await confirmAction('Delete character checklist?', 'Claimed rewards and Atlas progress for ' + activeCampaign(state).name + ' will be removed from Lumina.', 'Delete checklist')) return
      removeCampaign(state)
      view.campaignError = ''
      persist()
      render()
      root.querySelector<HTMLElement>('#campaign-select')?.focus()
      return
    }
    case 'guide-check':
    case 'pin': {
      const campaign = activeCampaign(state)
      if (name === 'pin') state.pinned = toggleEntry(state.pinned, target)
      else if (guides.some(guide => guide.id === target && guide.reward)) campaign.checked = toggleEntry(campaign.checked, target)
      persist()
      return render()
    }
    case 'wiki': {
      const entry = guides.find(guide => guide.id === target)
      if (entry) return native.reference(entry.source ?? 'https://www.poe2wiki.net/wiki/' + encodeURIComponent(entry.wiki))
      return
    }
    case 'risk': {
      view.riskChecked = true
      const riskEl = document.getElementById('risk-result')
      if (riskEl) riskEl.innerHTML = riskResult()
      return
    }
    case 'risk-clear':
      view.riskDraft = ''
      view.riskChecked = false
      return render()
    case 'import-build': {
      if (!desktop) throw new Error('Use the desktop app to open files, or paste Build Planner JSON here.')
      const path = await chooseFile('build')
      if (typeof path === 'string') {
        const text = await native.build(path)
        if (/\.(?:xml|txt)$/i.test(path) || text.trimStart().startsWith('<')) {
          return runPob(async () => {
            await importCharacter(text)
            resetPobView()
            pobView.library = pobView.newBuild = false
          }, refreshPob)
        }
        return acceptBuild(text)
      }
      return
    }
    case 'pob-load': {
      const resume = page
      return runPob(readCharacter, () => { if (page === resume) render() })
    }
    case 'pob-tab':
      return switchPobTab(target, false)
    case 'pob-library':
      if (target === 'import') {
        pobView.library = !pobView.library || pobView.newBuild
        pobView.newBuild = false
      } else {
        pobView.newBuild = !pobView.newBuild
        pobView.library = false
      }
      render()
      document.getElementById(pobView.newBuild ? 'pob-new-class' : 'pob-text')?.focus()
      return
    case 'pob-share':
    case 'pob-export': {
      const build = preferences.characters.find(row => row.id === preferences.character)
      if (!build) return
      const share = name === 'pob-share'
      const data = await plannerApi.export(build.id, share)
      if (share) {
        await navigator.clipboard.writeText(data)
        return notify('PoB2 share code copied.', true)
      }
      const url = URL.createObjectURL(new Blob([data], { type: 'application/xml;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = build.name.replace(/[^\p{L}\p{N}._ -]/gu, '-') + '.xml'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      return
    }
    case 'pob-editor': {
      if (!desktop || pobView.editorBusy) return
      const build = preferences.characters.find(row => row.id === preferences.character)
      pobView.editorBusy = true
      updatePobEditorStatus('Opening the bundled PoB2 editor…')
      refreshPob()
      try {
        await native.openPobEditor(build?.id, build?.name)
        updatePobEditorStatus(build ? 'Opened an editable copy. Export it from PoB2 and import it here to bring back changes.' : 'Opened the full PoB2 editor.')
      } catch (error) {
        updatePobEditorStatus(String(error))
      } finally {
        pobView.editorBusy = false
        refreshPob()
      }
      return
    }
    case 'pob-clear':
      intel.scenario = undefined
      intel.characterError = ''
      return render()
    case 'pob-node':
      if (!currentPobReport()?.tree_nodes.some(node => node.id === target)) return
      treeView.selected = target
      return render()
    case 'pob-tree-view':
      if (target !== 'allocated' && target !== 'whole') return
      treeView.mode = target
      resetPobTreeCamera()
      return render()
    case 'pob-delete': {
      const current = preferences.characters.find(row => row.id === preferences.character)
      if (!current || intel.characterBusy) return
      if (!await confirmAction('Delete saved build?', current.name + ', its unsaved edits and its saved versions will be removed from Lumina on this PC.', 'Delete build')) return
      intel.characterError = ''
      resetPobView()
      return runPob(async () => {
        await deleteBuild(current.id)
        notify('Removed ' + current.name + '.', true)
        if (preferences.character) await readCharacter()
      }, refreshPob)
    }
    case 'pob-duplicate': {
      const current = preferences.characters.find(row => row.id === preferences.character)
      if (!current || intel.characterBusy) return
      return runPob(async () => notify('Opened ' + await duplicateBuild(current.id) + '.', true), refreshPob)
    }
    case 'pob-apply':
      if (intel.characterBusy) return
      return runPob(async () => {
        await applyScenario()
        notify('Applied to the build. Save to keep it, or undo with Ctrl+Z.', true)
      }, refreshPob)
    case 'pob-undo':
    case 'pob-redo':
      return plannerHistory(name === 'pob-redo')
    case 'pob-save':
      return plannerSave()
    case 'pob-discard': {
      if (intel.characterBusy || !planner.meta?.dirty) return
      if (!await confirmAction('Discard unsaved changes?', 'The build returns to its last save. Undo history for this session is cleared.', 'Discard changes')) return
      return runPob(discardBuild, refreshPob)
    }
    case 'pob-version-restore': {
      const version = planner.meta?.versions.find(row => row.id === target)
      if (!version || intel.characterBusy) return
      if (planner.meta?.dirty && !await confirmAction('Restore ' + version.label + '?', 'Your unsaved changes will be replaced by this version. Save afterwards to keep it.', 'Restore version')) return
      return runPob(async () => {
        await restoreBuildVersion(version.id)
        notify('Restored ' + version.label + ' as unsaved changes.', true)
      }, refreshPob)
    }
    case 'pob-version-delete': {
      const version = planner.meta?.versions.find(row => row.id === target)
      if (!version || intel.characterBusy) return
      if (!await confirmAction('Delete version?', version.label + ' will be removed from this build.', 'Delete version')) return
      return runPob(() => deleteBuildVersion(version.id), refreshPob)
    }
    case 'planner-sidebar': {
      const saved = savePlannerSettings({ sidebar: !plannerSettings.sidebar })
      render()
      document.querySelector<HTMLElement>('[data-action="planner-sidebar"]')?.focus()
      if (!saved) notify('Windows could not save the display settings. They apply until Lumina closes.')
      return
    }
    case 'planner-tree-attr': {
      const value = Number(target)
      if (value === 1 || value === 2 || value === 3) treeState.attribute = value
      return render()
    }
    case 'planner-spec': {
      const report = currentPlannerReport()
      if (intel.characterBusy || !report) return
      const id = report.sets.tree.active
      if (target === 'new' || target === 'copy') return runPob(() => applyOps([{ kind: 'spec', action: target }]), refreshPob)
      if (target !== 'delete' || report.sets.tree.choices.length < 2) return
      const name = report.sets.tree.choices.find(row => row.id === id)?.name ?? 'this tree'
      if (!await confirmAction('Delete passive tree?', 'Delete “' + name + '” from this build. Undo with Ctrl+Z until you leave the build.', 'Delete tree')) return
      return runPob(() => applyOps([{ kind: 'spec', action: 'delete', id }]), refreshPob)
    }
    case 'planner-skill-main':
      if (!intel.characterBusy && Number(target) > 0) applyPlanner({ kind: 'skill', group: Number(target) })
      return
    case 'planner-group-dps':
    case 'planner-group-enable': {
      const group = currentPlannerReport()?.skill_groups.find(row => row.id === Number(target))
      if (!group || intel.characterBusy) return
      return applyPlanner(name === 'planner-group-dps' ? { kind: 'group', group: group.id, full_dps: !group.full_dps } : { kind: 'group', group: group.id, enabled: !group.enabled })
    }
    case 'planner-group-remove': {
      const group = currentPlannerReport()?.skill_groups.find(row => row.id === Number(target))
      if (!group || !group.editable || intel.characterBusy) return
      if (!await confirmAction('Remove skill group?', 'Remove “' + group.name + '” and its gems from this build. Undo with Ctrl+Z until you leave the build.', 'Remove group')) return
      if (skillsState.picker === group.id) skillsState.picker = 0
      return applyPlanner({ kind: 'remove_group', group: group.id })
    }
    case 'planner-gem-up':
    case 'planner-gem-down': {
      const found = gemKey(target, extra)
      if (!found) return
      const to = found.gem.index + (name === 'planner-gem-up' ? -1 : 1)
      if (to < 1 || !found.report.gems.some(row => row.group === found.gem.group && row.index === to)) return
      return applyPlanner({ kind: 'move_gem', group: found.gem.group, index: found.gem.index, to })
    }
    case 'planner-gem-remove': {
      const found = gemKey(target, extra)
      if (found) applyPlanner({ kind: 'remove_gem', group: found.gem.group, index: found.gem.index })
      return
    }
    case 'planner-weapon-set': {
      const set = Number(target)
      const report = currentPlannerReport()
      if ((set === 1 || set === 2) && report && report.weapon_set !== set && !intel.characterBusy) applyPlanner({ kind: 'weapon_set', set })
      return
    }
    case 'planner-items-view':
      if (target === 'doll' || target === 'list') itemsState.view = target
      return render()
    case 'planner-items-panel':
      if (target === 'inspect' || target === 'paste' || target === 'craft' || target === 'unique') {
        if (target === 'paste' && itemsState.panel !== 'paste') { itemsState.editing = 0; itemsState.paste = '' }
        itemsState.panel = target
      }
      render()
      if (target === 'paste') document.getElementById('planner-paste-text')?.focus({ preventScroll: true })
      if (target === 'unique') document.getElementById('planner-unique-search')?.focus({ preventScroll: true })
      return
    case 'planner-item-select':
      itemsState.selected = Number(target) || 0
      itemsState.panel = 'inspect'
      itemsState.anointQuery = ''
      itemsState.slot = selectedPlannerItem()?.slots[0] ?? ''
      return render()
    case 'planner-item-slot': {
      const slot = decodeURIComponent(target ?? '')
      itemsState.panel = 'paste'
      itemsState.editing = 0
      itemsState.pasteSlot = slot
      itemsState.selected = 0
      render()
      document.getElementById('planner-paste-text')?.focus({ preventScroll: true })
      return
    }
    case 'planner-stash-filter':
      if (target === 'all' || target === 'equipped' || target === 'unused') itemsState.stash = target as StashFilter
      return render()
    case 'planner-item-equip': {
      const item = selectedPlannerItem()
      const slot = document.querySelector<HTMLSelectElement>('#planner-item-slot')?.value ?? ''
      if (!item || !slot || intel.characterBusy) return
      if (item.slots.includes(slot)) return notify(item.name + ' is already in ' + slot + '.')
      itemsState.slot = slot
      return applyPlanner({ kind: 'equip', id: item.id, slot })
    }
    case 'planner-item-compare': {
      const report = currentPlannerReport()
      const item = selectedPlannerItem()
      const slot = document.querySelector<HTMLSelectElement>('#planner-item-slot')?.value ?? ''
      const id = preferences.character
      if (!report || !item || !slot || !id) return
      itemsState.slot = slot
      const entry: NonNullable<typeof itemsCache.swap> = { report, id: item.id, slot }
      itemsCache.swap = entry
      redrawItemsSide()
      void plannerApi.preview(id, { kind: 'gear', slot, item: item.text }).then(preview => { entry.preview = preview },
        error => { entry.failed = String(error instanceof Error ? error.message : error) }).finally(redrawItemsSide)
      return
    }
    case 'planner-item-unequip': {
      const slot = decodeURIComponent(target ?? '')
      if (slot && !intel.characterBusy) applyPlanner({ kind: 'unequip', slot })
      return
    }
    case 'planner-item-edit': {
      const item = selectedPlannerItem()
      if (!item) return
      itemsState.editing = item.id
      itemsState.paste = item.text
      itemsState.panel = 'paste'
      render()
      document.getElementById('planner-paste-text')?.focus({ preventScroll: true })
      return
    }
    case 'planner-item-copy': {
      const item = selectedPlannerItem()
      if (!item) return
      await navigator.clipboard.writeText(item.text)
      return notify('Copied ' + item.name + '.', true)
    }
    case 'planner-item-trade': {
      const item = selectedPlannerItem()
      const parsed = item ? safeItem(withItemClass(item)) : undefined
      if (!parsed) return notify('Lumina could not read this item for a trade search.')
      const smart = buildSmartTradeSearch(parsed, activeEconomyLeague())
      void navigator.clipboard.writeText(smart.summary).catch(() => undefined)
      notify('Smart trade filters copied — opening PoE2 Trade.', true)
      return native.reference(smart.url)
    }
    case 'planner-item-wiki': {
      const item = selectedPlannerItem()
      const parsed = item ? safeItem(withItemClass(item)) : undefined
      if (!parsed) return notify('Lumina could not read this item for PoE2DB.')
      return native.reference(poe2dbItemReference(parsed))
    }
    case 'planner-item-delete': {
      const item = selectedPlannerItem()
      if (!item || intel.characterBusy) return
      if (!await confirmAction('Delete item?', 'Remove “' + item.name + '” from this build' + (item.slots.length ? ' and unequip it from ' + item.slots.join(', ') : '') +
        '. Undo with Ctrl+Z until you leave the build.', 'Delete item')) return
      itemsState.selected = 0
      return applyPlanner({ kind: 'delete_item', id: item.id })
    }
    case 'planner-anoint': {
      const item = selectedPlannerItem()
      const node = Number(target)
      if (!item || intel.characterBusy || !Number.isInteger(node)) return
      const name = itemsCache.anoints?.find(row => row.id === node)?.name
      itemsState.anointQuery = ''
      return applyPlanner({ kind: 'anoint', id: item.id, node }, node ? 'Anoint ' + item.name + ' · ' + (name ?? 'notable') : 'Remove anoint · ' + item.name)
    }
    case 'planner-unique-pick': {
      const unique = decodeURIComponent(target ?? '')
      const id = preferences.character
      if (!unique || !id) return
      void plannerApi.unique(id, unique).then(result => { itemsCache.unique = { id: unique, name: result.name, text: result.text } },
        error => notify(String(error instanceof Error ? error.message : error))).finally(redrawItemsSide)
      return
    }
    case 'planner-unique-add': {
      const unique = itemsCache.unique
      const slot = document.querySelector<HTMLSelectElement>('#planner-unique-slot')?.value ?? ''
      if (!unique || intel.characterBusy) return
      itemsState.pasteSlot = slot
      return addPlannerItem(unique.text, slot, (slot ? 'Equip ' : 'Add ') + unique.name)
    }
    case 'planner-craft-add': {
      const result = craftState.result
      const slot = document.querySelector<HTMLSelectElement>('#planner-craft-slot')?.value ?? ''
      if (!result || intel.characterBusy) return
      itemsState.pasteSlot = slot
      return addPlannerItem(result.text, slot, (slot ? 'Equip crafted ' : 'Add crafted ') + result.name)
    }
    case 'planner-support-open':
      skillsState.picker = Number(target) || 0
      skillsState.query = ''
      render()
      if (skillsState.picker) document.getElementById('planner-support-search')?.focus({ preventScroll: true })
      return
    case 'planner-support-filter':
      if (['all', 'lineage', 'normal', 'legacy'].includes(target)) skillsState.filter = target as GemFilter
      return render()
    case 'planner-support-sort':
      if (target === 'gain' || target === 'name') skillsState.sort = target
      return render()
    case 'planner-support-add': {
      const report = currentPlannerReport()
      const group = Number(target)
      const gemId = decodeURIComponent(extra ?? '')
      const row = gemRank.rows.find(entry => entry.id === gemId)
      if (!report || intel.characterBusy || !row || !report.skill_groups.some(entry => entry.id === group && entry.editable)) return
      return applyPlanner({ kind: 'add_gem', id: row.id, group, level: Math.min(40, Math.max(1, row.level || 1)), quality: 0 }, 'Add ' + row.name)
    }
    case 'planner-tree-fit':
      return fitTree()
    case 'planner-config-section':
      configState.section = decodeURIComponent(target)
      render()
      document.querySelector<HTMLElement>('[data-action="planner-config-section:' + CSS.escape(target) + '"]')?.focus()
      return
    case 'planner-config-changed':
      configState.changedOnly = !configState.changedOnly
      render()
      document.querySelector<HTMLElement>('[data-action="planner-config-changed"]')?.focus()
      return
    case 'planner-config-reset': {
      const key = decodeURIComponent(target)
      const row = currentPlannerReport()?.settings.find(setting => setting.key === key)
      if (row && !intel.characterBusy) applyPlanner({ kind: 'settings', changes: [{ key }] }, row.label + ' → default')
      return
    }
    case 'planner-tree-rings':
      treeState.rings = !treeState.rings
      document.querySelector('[data-action="planner-tree-rings"]')?.setAttribute('aria-pressed', String(treeState.rings))
      return redrawTree()
    case 'planner-tree-sigma':
      treeState.sigma = !treeState.sigma
      return render()
    case 'planner-tree-heat':
      treeState.heat = !treeState.heat
      render()
      document.querySelector<HTMLElement>('[data-action="planner-tree-heat"]')?.focus()
      return
    case 'planner-tree-power':
      treeState.powerOpen = !treeState.powerOpen
      render()
      if (treeState.powerOpen) document.querySelector('.planner-power')?.scrollIntoView({ block: 'nearest' })
      return
    case 'planner-tree-fullscreen':
      return toggleTreeFullscreen()
    case 'planner-calc-cell': {
      const path = decodeURIComponent(target ?? '')
      const open = calcsState.open
      if (open && 'path' in open.target && open.target.path === path) {
        calcsState.open = undefined
        setHtml('planner-breakdown', breakdownHtml())
        return syncCalcCells()
      }
      return openBreakdown({ path })
    }
    case 'planner-calc-close':
      calcsState.open = undefined
      setHtml('planner-breakdown', breakdownHtml())
      return syncCalcCells()
    case 'planner-stat': {
      if (!target) return
      calcsState.open = { target: { stat: target } }
      if (pobView.tab !== 'calculations') {
        choosePobTab('calculations')
        render()
      }
      loadBreakdown()
      return document.getElementById('planner-breakdown')?.focus()
    }
    case 'planner-calc-group': {
      const key = decodeURIComponent(target ?? '')
      if (calcsState.toggled.has(key)) calcsState.toggled.delete(key)
      else calcsState.toggled.add(key)
      const data = calcsCache.data
      const section = data?.sections.find(row => row.groups.some(group => groupKey(row, group) === key))
      if (!section || calcsState.query.trim()) return
      const button = document.querySelector<HTMLButtonElement>('[data-action="planner-calc-group:' + CSS.escape(target ?? '') + '"]')
      if (!button) return
      const body = document.getElementById(button.getAttribute('aria-controls') ?? '')
      const open = button.getAttribute('aria-expanded') !== 'true'
      button.setAttribute('aria-expanded', String(open))
      if (body) body.hidden = !open
      return
    }
    case 'planner-calc-mode':
      if (target === 'UNBUFFED' || target === 'BUFFED' || target === 'COMBAT' || target === 'EFFECTIVE') {
        calcsState.view = { ...calcsState.view, mode: target as CalcMode }
        document.querySelectorAll<HTMLElement>('[data-action^="planner-calc-mode:"]').forEach(button =>
          button.setAttribute('aria-checked', String(button.dataset.action === 'planner-calc-mode:' + target)))
        loadCalcs()
      }
      return
    case 'planner-calc-minion':
      calcsState.view = { ...calcsState.view, minion: !(calcsCache.data?.minion ?? false) }
      return loadCalcs()
    case 'planner-calc-baseline':
      if (calcsCache.data && preferences.character) setBaseline(preferences.character, calcsCache.data)
      return render()
    case 'planner-calc-retry':
      return loadCalcs(true)
    case 'planner-note-colour': {
      const area = document.querySelector<HTMLTextAreaElement>('#planner-notes-text')
      if (!area || area.disabled || !target) return
      area.focus()
      area.setRangeText(target, area.selectionStart, area.selectionEnd, 'end')
      notesState.text = area.value
      return syncNotes()
    }
    case 'planner-notes-preview':
      notesState.preview = !notesState.preview
      return render()
    case 'planner-notes-reset':
      notesState.text = notesState.saved
      return render()
    case 'planner-notes-apply':
      return applyNotes()
    case 'planner-compare-source':
      if (target === 'saved' || target === 'code') compareState.source = target
      render()
      document.getElementById(compareState.source === 'code' ? 'planner-compare-input' : 'pob-compare-build')?.focus()
      return
    case 'planner-compare-section': {
      if (!target) return
      if (compareState.closed.has(target)) compareState.closed.delete(target)
      else compareState.closed.add(target)
      const button = document.querySelector<HTMLButtonElement>('[data-action="planner-compare-section:' + CSS.escape(target) + '"]')
      const body = document.getElementById('compare-' + target)
      const open = !compareState.closed.has(target)
      button?.setAttribute('aria-expanded', String(open))
      if (body) body.hidden = !open
      return
    }
    case 'planner-compare-tree': {
      const compared = intel.compareBuild?.id === preferences.character ? intel.compareBuild : undefined
      if (treeState.compare || !compared) {
        treeState.compare = undefined
        return render()
      }
      const name = compared.name ?? preferences.characters.find(row => row.id === compared.otherId)?.name ?? 'Other build'
      treeState.compare = { name, nodes: comparedNodeIds(compared.data), source: compared.data }
      return switchPobTab('tree', false)
    }
    case 'planner-compare-item': {
      const slot = decodeURIComponent(target ?? '')
      const gear = intel.compareBuild?.id === preferences.character ? intel.compareBuild.data.equipment.find(row => row.slot === slot) : undefined
      if (!gear?.text || intel.characterBusy) return
      return runPob(async () => {
        await applyOps([{ kind: 'add_item', text: gear.text!, slot }], 'Use ' + (gear.name || 'item') + ' from comparison')
        notify('Equipped ' + (gear.name || 'the item') + ' in ' + slot + '. Undo with Ctrl+Z.', true)
      }, refreshPob)
    }
    case 'planner-calc-node': {
      const node = Number(target)
      if (!Number.isInteger(node)) return
      choosePobTab('tree')
      focusTreeNode(node)
      return render()
    }
    case 'planner-tree-focus':
      return focusTreeNode(Number(target))
    case 'planner-power-run': {
      const report = currentPlannerReport()
      const id = preferences.character
      if (intel.characterBusy || !report || !id) return
      return runPob(async () => {
        const count = await measureNodePower(id, report, power.metric)
        notify('Measured ' + count + ' passives with PoB2.', true)
      }, refreshPob)
    }
    case 'planner-power-filter':
      if (['untaken', 'notable', 'keystone', 'small', 'taken'].includes(target)) treeState.powerFilter = target as PowerFilter
      return render()
    case 'planner-power-sort':
      if (['value', 'per', 'name', 'points'].includes(target)) treeState.powerSort = target as PowerSort
      return render()
    case 'planner-display':
      planner.display = !planner.display
      render()
      ;(planner.display ? document.getElementById('planner-number-format') : document.querySelector<HTMLElement>('[data-action="planner-display"]'))?.focus()
      return
    case 'pob-notice-clear':
      planner.notice = ''
      return render()
    case 'pob-tree-zoom':
      if (target === 'reset') resetPobTreeCamera()
      else zoomPobTree(target === 'in' ? 1.3 : 1 / 1.3)
      return
    case 'pob-tree-filter': {
      treeView.query = decodeURIComponent(target ?? '').trim()
      if (!currentPobReport()) return
      render()
      document.getElementById('pob-tree-search')?.focus({ preventScroll: true })
      return
    }
    case 'pob-copy-gear': {
      const slot = decodeURIComponent(target ?? '')
      const gear = currentPobReport()?.equipment.find(item => item.slot === slot)
      if (!gear?.text) return
      await navigator.clipboard.writeText(gear.text)
      return notify('Copied ' + (gear.name || gear.base || slot) + '.', true)
    }
    case 'pob-gear-baseline': {
      const slot = decodeURIComponent(target ?? '')
      const gear = currentPobReport()?.equipment.find(item => item.slot === slot)
      if (!gear?.text) return
      const classBySlot: Record<string, string> = {
        Helmet: 'Helmets', 'Body Armour': 'Body Armours', Gloves: 'Gloves', Boots: 'Boots',
        Amulet: 'Amulets', 'Ring 1': 'Rings', 'Ring 2': 'Rings', Belt: 'Belts',
        Shield: 'Shields', Quiver: 'Quivers', Focus: 'Foci',
      }
      const raw = /^Item Class:/im.test(gear.text) ? gear.text : (classBySlot[slot] ? 'Item Class: ' + classBySlot[slot] + '\n' + gear.text : gear.text)
      const parsed = safeItem(raw)
      if (!parsed || !isComparableGear(parsed)) throw new Error('This PoB2 item text cannot be saved directly as a Workbench baseline.')
      const destSlot: BaselineSlot = slot === 'Ring 2' || slot === 'Weapon 2' ? 2 : 1
      const existing = matchingBaseline(state.gear, parsed, destSlot)
      const replaces = existing && !sameItemText(existing.text, parsed.raw)
      const resetThresholds = replaces && Object.keys(existing.thresholds).length > 0
      if (replaces && !await confirmAction('Replace gear baseline?', baselineLabel(existing) + ' will be replaced by ' + parsed.name + '.' +
        (resetThresholds ? ' This slot’s thresholds will be cleared.' : ''), 'Replace baseline')) return
      state.gear = saveBaseline(state.gear, parsed, destSlot)
      state.comparisonSlots[itemClassKey(parsed)] = destSlot
      if (persist()) notify('Saved ' + parsed.name + ' to Workbench Slot ' + destSlot + '.' + (resetThresholds ? ' Set new thresholds for this baseline.' : ''), true)
      return
    }
    case 'pob-slot-pick': {
      const slot = decodeURIComponent(target ?? '')
      if (!slot) return
      pobView.gearSlot = slot
      const select = document.querySelector<HTMLSelectElement>('#pob-preview-slot')
      if (select) select.value = slot
      const textarea = document.querySelector<HTMLTextAreaElement>('#pob-preview-item')
      if (textarea) {
        textarea.scrollIntoView({ behavior: 'smooth', block: 'center' })
        textarea.focus()
      }
      return
    }
    case 'pob-calc-cat': {
      choosePobCalcCategory(target ?? 'all')
      const report = currentPobReport()
      const rows = document.getElementById('pob-calculation-rows')
      if (report && rows) {
        rows.innerHTML = calculationRows(report)
        document.querySelectorAll<HTMLButtonElement>('[data-action^="pob-calc-cat:"]').forEach(button => {
          const active = button.dataset.action === 'pob-calc-cat:' + pobView.calcCategory
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        })
      } else {
        render()
      }
      return
    }
    case 'pob-calcs':
      pobView.minion = target === 'minion'
      return render()
    case 'pob-compare-build': {
      const other = document.querySelector<HTMLSelectElement>('#pob-compare-build')?.value || intel.compareBuildId
      if (!other || intel.characterBusy) return
      intel.compareBuildId = other
      return runPob(() => compareSavedBuild(other), refreshPob)
    }
    case 'pob-compare-build-clear':
      intel.compareBuild = undefined
      treeState.compare = undefined
      return render()
    case 'pob-gear-last': {
      const item = safeItem(state.inspected)
      const report = currentPobReport()
      if (!item || !report) return
      pobView.gearText = item.raw
      const slot = suggestedPobSlot(item, report.slots)
      if (slot) pobView.gearSlot = slot
      render()
      document.getElementById('pob-preview-slot')?.focus()
      return
    }
    case 'pob-compare': {
      const slot = document.querySelector<HTMLSelectElement>('#pob-slot')?.value ?? ''
      const raw = state.inspected
      if (intel.characterBusy) return
      intel.comparisonSlot = slot
      intel.compare = undefined
      return runPob(() => compareCharacter(raw, slot), updateItemIntelligence)
    }
    case 'pob-cost': {
      const note = document.querySelector('#pob-cost-result')
      if (!note) return
      note.textContent = 'Checking saved market estimates…'
      const result = await priceBuild()
      if (typeof result === 'string') note.textContent = result
      else note.innerHTML = [...result.totals].map(([currency, value]) => '≈ ' + e(amount(value)) + ' ' + currencyLabel(currency, true)).join(' · ') + e(result.detail)
      return
    }
    case 'ninja-refresh': return loadEconomy(true, () => { updateExchange(); void hydrateOverlayBundle(true) })
    case 'item-price': return refreshItemPrice(state.inspected, updateItemIntelligence)
    case 'test-price-proxy': {
      const proxy = effectiveEconomySource(preferences.proxy)
      if (intel.proxyStatus === 'Checking connection…') return
      const show = (message: string) => {
        if (proxy !== effectiveEconomySource(preferences.proxy)) return
        intel.proxyStatus = message
        const label = document.getElementById('proxy-status')
        if (label) label.textContent = message
      }
      show('Checking connection…')
      try {
        const leagues = await native.marketLeagues(proxy, true)
        show(leagues.length ? (preferences.proxy ? 'Proxy ready' : 'poe.ninja ready') + ' · ' + leagues.length + ' leagues · Active league ' + leagues[0].name : 'No available leagues returned.')
      } catch (error) { show(String(error)) }
      return
    }
    case 'ninja-watch': {
      const loaded = intel.economy
      if (!loaded || !isCategory(loaded.category) || loaded.category !== preferences.category || loaded.league !== preferences.league) return
      const quote = loaded.quotes.find(row => row.id === intel.selectedPrice)
      if (!quote) return
      const previous = [...preferences.watch]
      const old = preferences.watch.findIndex(row => row.id === quote.id && row.league === loaded.league && row.category === loaded.category)
      if (old >= 0) preferences.watch.splice(old, 1)
      else {
        if (preferences.watch.length >= 50) throw new Error('The watchlist holds up to 50 prices.')
        preferences.watch.push({ league: loaded.league, category: loaded.category, id: quote.id, name: quote.name })
      }
      if (!persistPreferences()) {
        preferences.watch = previous
        return
      }
      return updateExchange()
    }
    case 'ninja-watched': {
      const row = preferences.watch[Number(target)]
      if (!row) return
      preferences.league = row.league
      preferences.category = row.category
      intel.priceQuery = ''
      persistPreferences()
      invalidateItem()
      return loadEconomy(false, updateExchange, row.id)
    }
    case 'record-quote': {
      const estimate = intel.item?.raw === state.inspected ? intel.item.market.estimate : undefined
      if (!estimate || isStale(estimate.snapshot)) throw new Error('Refresh this estimate before recording it.')
      if (!state.session || state.session.finishedAt) throw new Error('Start a Session Journal session first.')
      const quantity = estimate.quantity
      const value = estimate.quote.price * quantity
      if (!Number.isFinite(value) || value <= 0 || value > 1e15) throw new Error('The estimate is outside the supported range.')
      if (recordEvents([{ at: Date.now(), kind: 'loot', text: 'Market estimate · ' + quantity + ' × ' + estimate.quote.name,
        value: { league: estimate.snapshot.league, currency: estimate.snapshot.primary_name, amount: value, observedAt: estimate.snapshot.observed_at } }])) {
        notify('Loot estimate added to the current session.', true)
      }
      return
    }
    case 'import-json': return acceptBuild(document.querySelector<HTMLTextAreaElement>('#build-json')?.value ?? '')
    case 'goal-kind':
      view.buildFilter = target
      return render()
    case 'goal':
    case 'delete-goal': {
      const goal = state.build?.goals.find(entry => entry.id === target)
      if (!goal || !state.build) return
      if (name === 'delete-goal' && goal.category === 'Custom') state.build.goals = state.build.goals.filter(entry => entry.id !== target)
      else goal.done = !goal.done
      persist()
      return render()
    }
    case 'market': return refreshMarket()
    case 'swap':
      view.exchangeTarget = ''
      ;[view.spend, view.receive] = [view.receive, view.spend]
      return render()
    case 'end-session':
      if (state.session) {
        state.session.finishedAt = Date.now()
        persist()
        render()
      }
      return
    case 'map-event': return addEvent('map', view.zone ? 'Map attempt · ' + view.zone : 'Map attempt')
    case 'death-event': return addEvent('death', 'Death recorded manually')
    case 'journal-filter':
      if (target === 'all' || target === 'maps' || target === 'deaths' || target === 'valued' || target === 'log' || target === 'notes') {
        view.journalFilter = target
        render()
      }
      return
    case 'journal-undo-last': {
      const session = state.session
      if (!session || session.finishedAt || !session.entries.length) return
      session.entries.pop()
      const saved = persist()
      render()
      if (saved) notify('Removed the last session entry.', true)
      return
    }
    case 'journal-delete-entry': {
      const session = state.session
      const idx = Number(target)
      if (!session || session.finishedAt || !Number.isInteger(idx) || !session.entries[idx]) return
      session.entries.splice(idx, 1)
      const saved = persist()
      render()
      if (saved) notify('Removed session entry.', true)
      return
    }
    case 'copy-journal': {
      const current = journalSession()
      if (!current) return
      await navigator.clipboard.writeText(journalSummaryText(current))
      return notify('Session recap copied.', true)
    }
    case 'delete-archive': {
      const archived = state.journalArchive[view.archiveIndex]
      if (!archived || !await confirmAction('Delete archived session?', archived.name + ' will be removed from Lumina’s local history.', 'Delete session')) return
      state.journalArchive.splice(view.archiveIndex, 1)
      view.archiveIndex = -1
      const saved = persist()
      render()
      if (saved) notify('Removed archived session.', true)
      return
    }
    case 'backup-export': {
      const payload = encodeBackup({
        state,
        intelligence: preferences,
        craftLibrary,
        filterConfig: filterView.config,
        exchangeWatch,
        recentItems: recentItems().map(item => item.text),
      })
      downloadText('lumina-backup-' + new Date().toISOString().slice(0, 10) + '.json', payload, 'application/json;charset=utf-8')
      return notify('Local backup export started.', true)
    }
    case 'export-journal': return exportJournal()
    case 'select-log': {
      if (!desktop) throw new Error('Log watching is available in the Windows app.')
      const path = await chooseFile('log')
      if (typeof path !== 'string') return
      await switchLog(path)
      state.logPath = path
      persist()
      return render()
    }
    case 'disconnect-log':
      if (desktop) await switchLog(null)
      state.logPath = ''
      persist()
      return render()
  }
}

root.addEventListener('click', event => {
  if (suppressTreeClick && (event.target as Element).closest('svg.pob-tree-map')) {
    suppressTreeClick = false
    event.preventDefault()
    event.stopPropagation()
    return
  }
  const button = (event.target as Element).closest<HTMLElement>('[data-nav], [data-action], [data-guide]')
  if (!button) return
  event.preventDefault()
  if (button.dataset.nav) return nav(button.dataset.nav as Page)
  if (button.dataset.guide) {
    if (button.closest('#search-dialog')) { view.guideQuery = ''; view.guideGroup = 'All' }
    view.guide = guides.find(entry => entry.id === button.dataset.guide)
    return nav('guides')
  }
  if (button.dataset.action) void dispatch(button.dataset.action).catch(error => notify(error instanceof Error ? error.message : String(error)))
})

let treePan: { svg: SVGSVGElement; pointerId: number; lastX: number; lastY: number; moved: number } | undefined
root.addEventListener('pointerdown', event => {
  if (event.button !== 0) return
  const svg = (event.target as Element).closest<SVGSVGElement>('svg.pob-tree-map[data-pob-pan]')
  if (!svg) return
  treePan = { svg, pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY, moved: 0 }
})
root.addEventListener('pointermove', event => {
  if (!treePan || event.pointerId !== treePan.pointerId || !treePan.svg.isConnected) return
  const dx = event.clientX - treePan.lastX
  const dy = event.clientY - treePan.lastY
  treePan.lastX = event.clientX
  treePan.lastY = event.clientY
  treePan.moved += Math.hypot(dx, dy)
  if (treePan.moved > 4) {
    if (!treePan.svg.classList.contains('is-panning')) {
      treePan.svg.classList.add('is-panning')
      try { treePan.svg.setPointerCapture(treePan.pointerId) } catch { /* synthetic pointer */ }
    }
    suppressTreeClick = true
    panPobTree(dx, dy)
  }
})
const endTreePan = (event: PointerEvent) => {
  if (!treePan || event.pointerId !== treePan.pointerId) return
  treePan.svg.classList.remove('is-panning')
  if (treePan.moved > 4) {
    window.setTimeout(() => { suppressTreeClick = false }, 0)
  }
  treePan = undefined
}
root.addEventListener('pointerup', endTreePan)
root.addEventListener('pointercancel', endTreePan)
root.addEventListener('wheel', event => {
  const svg = (event.target as Element).closest<SVGSVGElement>('svg.pob-tree-map[data-pob-pan]')
  if (!svg) return
  event.preventDefault()
  zoomPobTree(event.deltaY < 0 ? 1.15 : 1 / 1.15)
}, { passive: false })

root.addEventListener('paste', event => {
  const field = event.target
  if (!state.inspectOnPaste || !(field instanceof HTMLTextAreaElement) || field.id !== 'item-input') return
  if (!isFullItemPaste(field.value, field.selectionStart, field.selectionEnd)) return
  const text = event.clipboardData?.getData('text/plain')
  const item = text && safeItem(text)
  if (!item) return
  event.preventDefault()
  if (selectItem(item)) notify('Inspected ' + item.name + '.', true)
})

root.addEventListener('toggle', event => {
  if (!(event.target instanceof HTMLDetailsElement) || !event.target.isConnected) return
  if (event.target.id === 'recent-items') view.recentOpen = event.target.open
  if (event.target.id === 'comparison-thresholds') view.thresholdsOpen = event.target.open
  if (event.target.id === 'atlas-regex-panel') atlasView.regexOpen = event.target.open
}, true)

root.addEventListener('input', event => {
  const input = event.target as HTMLInputElement
  switch (input.id) {
    case 'directory-query':
      directory.query = input.value
      updateDirectory(true)
      break
    case 'directory-quantity':
      directory.quantity = input.value
      setHtml('directory-value', stackValue())
      break
    case 'craft-material-name':
      craftView.material = input.value
      setHtml('craft-material-matches', craftMaterialMatches())
      break
    case 'craft-material-count':
      craftView.count = input.value
      break
    case 'database-query':
      Object.assign(database, { query: input.value, offset: 0 })
      browseDatabase(180)
      break
    case 'database-mod-search':
      database.modQuery = input.value
      setHtml('database-pool', affixPoolRows())
      break
    case 'atlas-copy':
      atlasView.copy = input.value
      atlasView.checkedCopy = false
      document.getElementById('atlas-risk-result')?.replaceChildren()
      break
    case 'filter-query':
      filterView.query = input.value
      setHtml('filter-currency-results', filterCurrencyResults())
      break
    case 'filter-area': {
      filterView.area = input.valueAsNumber
      const out = document.getElementById('filter-area-value')
      if (out) out.textContent = input.value
      setHtml('filter-preview', filterPreviewPanel())
      break
    }
    case 'item-input': view.itemDraft = input.value; break
    case 'pob-name': intel.importName = input.value; break
    case 'pob-text': intel.importText = input.value; break
    case 'pob-new-level': pobView.creation.level = input.value; break
    case 'pob-new-name': pobView.creation.name = input.value; break
    case 'economy-lookup-query': {
      economyLookup.query = input.value
      refreshLookupInPlace()
      break
    }
    case 'economy-lookup-qty': {
      economyLookup.quantity = input.value
      const card = document.getElementById('economy-lookup-card')
      const currentGrid = card?.querySelector('.tri-rates-grid')
      if (currentGrid) {
        const tpl = document.createElement('template')
        tpl.innerHTML = economyLookupCard()
        const nextGrid = tpl.content.querySelector('.tri-rates-grid')
        if (nextGrid) currentGrid.innerHTML = nextGrid.innerHTML
        card?.querySelectorAll<HTMLButtonElement>('[data-action^="economy-lookup-qty:"]').forEach(button => {
          const active = button.dataset.action === 'economy-lookup-qty:' + input.value.trim()
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        })
      }
      break
    }
    case 'overlay-currency-query': {
      overlayCurrencyQuery = input.value
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      overlayCurrencySelected = resolved.selected
      const cats = document.getElementById('overlay-cat-chips')
      if (cats) cats.innerHTML = overlayCategoryChips(overlayCurrencyQuery)
      const pop = document.getElementById('overlay-currency-popular')
      if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
      const res = document.getElementById('overlay-currency-results')
      if (res) res.innerHTML = overlayCurrencyQuery.trim() ? overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results) : ''
      const card = document.getElementById('overlay-currency-card')
      const hasSession = Boolean(state.session && !state.session.finishedAt)
      if (card) card.innerHTML = overlayCurrencyCard(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency, true, hasSession, preferences.pinnedCurrencies, overlayConvertTo, overlayChartWindow, overlayQuickBag)
      const groups = document.getElementById('overlay-currency-groups')
      if (groups) groups.innerHTML = overlayCurrencyGroups(input.value)
      break
    }
    case 'overlay-stack-qty': {
      overlayCurrencyQty = sanitizeOverlayQty(input.value)
      const bundle = previewOverlayBundle()
      const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
      const rates = document.getElementById('overlay-currency-rates')
      if (rates) rates.innerHTML = overlayCurrencyRatesHtml(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency)
      const readout = document.getElementById('overlay-conv-readout')
      const fromEl = document.getElementById('overlay-conv-from') as HTMLSelectElement | null
      const toEl = document.getElementById('overlay-conv-to') as HTMLSelectElement | null
      if (readout && fromEl && toEl) {
        readout.innerHTML = overlayConversionReadout(fromEl.value, toEl.value, overlayCurrencyQty, bundle)
      }
      const bagEl = document.getElementById('overlay-quick-bag')
      if (bagEl && overlayQuickBag.open) {
        const hasSession = Boolean(state.session && !state.session.finishedAt)
        bagEl.innerHTML = overlayQuickBagInner(resolved.selected, overlayCurrencyQty, bundle, preferences.defaultCurrency, hasSession, overlayQuickBag.items)
      }
      document.querySelectorAll<HTMLButtonElement>('#preview-dialog [data-action^="overlay-stack:"]').forEach(button => {
        const active = button.dataset.action === 'overlay-stack:' + overlayCurrencyQty
        button.classList.toggle('active', active)
        button.setAttribute('aria-pressed', String(active))
      })
      break
    }
    case 'overlay-field-query': {
      const list = document.getElementById('overlay-field-list')
      if (list) list.innerHTML = overlayFieldGuides(view.zone, state, input.value, overlayFieldFilter)
      break
    }
    case 'pob-preview-item': {
      pobView.gearText = input.value
      const report = currentPobReport()
      const parsed = !pobView.gearSlot && report ? safeItem(input.value) : undefined
      const slot = parsed && report ? suggestedPobSlot(parsed, report.slots) : ''
      if (slot) {
        pobView.gearSlot = slot
        const select = document.querySelector<HTMLSelectElement>('#pob-preview-slot')
        if (select) select.value = slot
      }
      break
    }
    case 'planner-support-search': {
      skillsState.query = input.value
      const report = currentPlannerReport()
      if (report && skillsState.picker) setHtml('planner-support-rows', supportRows(report, skillsState.picker))
      break
    }
    case 'planner-notes-text': {
      notesState.text = (input as unknown as HTMLTextAreaElement).value
      syncNotes()
      break
    }
    case 'planner-calc-search': {
      calcsState.query = input.value
      if (calcsCache.data) setHtml('planner-calcs-grid', calcsGridHtml(calcsCache.data))
      break
    }
    case 'planner-config-search': {
      configState.query = input.value
      const report = currentPlannerReport()
      if (report) setHtml('planner-config-rows', configRowsHtml(report, intel.characterBusy))
      break
    }
    case 'planner-stash-search': {
      itemsState.query = input.value
      const report = currentPlannerReport()
      if (report) setHtml('planner-stash-rows', stashList(report))
      break
    }
    case 'planner-anoint-search': {
      itemsState.anointQuery = input.value
      setHtml('planner-anoint-rows', anointRows(itemsCache.anoints ? anointMatches(itemsCache.anoints, input.value) : [], itemsCache.anoints !== undefined, intel.characterBusy))
      break
    }
    case 'planner-unique-search':
      itemsState.uniqueQuery = input.value
      setHtml('planner-unique-rows', uniqueRows(intel.characterBusy))
      break
    case 'planner-paste-text':
      itemsState.paste = input.value
      break
    case 'planner-active-search': {
      skillsState.activeQuery = input.value
      const report = currentPlannerReport()
      if (report) setHtml('planner-active-gem', activeOptions(report))
      break
    }
    case 'pob-gem-search': {
      pobView.gemQuery = input.value
      const report = currentPobReport()
      if (report) setHtml('pob-add-gem', gemOptions(report))
      break
    }
    case 'pob-tree-search': {
      treeView.query = input.value
      const report = currentPobReport()
      if (report) {
        setHtml('pob-node-results', passiveResults(report))
        setHtml('pob-tree-map-wrap', treeMap(report))
      }
      break
    }
    case 'pob-setting-search': {
      pobView.settingQuery = input.value
      const report = currentPobReport()
      if (report) {
        const select = document.getElementById('pob-setting') as HTMLSelectElement | null
        if (select) {
          select.innerHTML = settingResults(report)
          pobView.setting = select.value
        }
        setHtml('pob-setting-editor', settingEditor(report))
      }
      break
    }
    case 'pob-stat-search': {
      pobView.statQuery = input.value
      const report = currentPobReport()
      if (report) setHtml('pob-calculation-rows', calculationRows(report))
      break
    }
    case 'baseline-input': {
      view.baselineDraft = input.value
      const slot = Number(document.querySelector<HTMLSelectElement>('#baseline-slot')?.value)
      if (isBaselineSlot(slot)) view.baselineSlot = slot
      break
    }
    case 'risk-input':
      view.riskDraft = input.value
      view.riskChecked = false
      document.getElementById('risk-result')?.replaceChildren()
      break
    case 'guide-search':
      view.guideQuery = input.value
      setHtml('guide-list', guideList())
      break
    case 'global-search':
      searchCatalog(input)
      break
    case 'ninja-filter': {
      intel.priceQuery = input.value
      const quotes = document.querySelector('#ninja-quote')
      if (quotes && intel.economy) quotes.innerHTML = economyQuoteOptions(intel.economy)
      break
    }
    case 'official-currency-search':
      view.exchangeTarget = ''
      view.exchangeQuery = input.value
      setHtml('spend', officialSpendOptions())
      if (!view.spend) setHtml('market-estimate', conversionResult())
      break
    case 'ninja-quantity':
      intel.conversionQuantity = input.value
      setHtml('ninja-conversion', economyConversion())
      break
    case 'quantity':
      view.quantity = input.value
      setHtml('market-estimate', conversionResult())
      document.querySelectorAll<HTMLButtonElement>('[data-action^="exchange-qty:"]').forEach(button => {
        const active = button.dataset.action === 'exchange-qty:' + input.value.trim()
        button.classList.toggle('active', active)
        button.setAttribute('aria-pressed', String(active))
      })
      break
  }
})

root.addEventListener('change', event => {
  const input = event.target as HTMLSelectElement
  if (input.id === 'planner-main-skill') {
    const group = Number(input.value)
    if (!intel.characterBusy && Number.isInteger(group)) void runPob(() => applyOps([{ kind: 'skill', group }]), refreshPob)
    return
  }
  if (input.classList.contains('planner-config-input')) {
    const key = input.dataset.key ?? ''
    const row = currentPlannerReport()?.settings.find(setting => setting.key === key)
    if (!row || intel.characterBusy) return
    const raw = row.kind === 'check' ? (input as unknown as HTMLInputElement).checked : input.value
    const parsed = parseSetting(row, raw)
    if (typeof parsed === 'string') {
      notify(parsed)
      return render()
    }
    if (parsed.value === row.value || (parsed.value === undefined && row.value === undefined)) return
    const selector = '.planner-config-input[data-key="' + CSS.escape(key) + '"]'
    void runPob(() => applyOps([{ kind: 'settings', changes: [{ key, value: parsed.value }] }], row.label + ' → ' + settingText(row, parsed.value)), refreshPob)
      .then(() => document.querySelector<HTMLElement>(selector)?.focus())
    return
  }
  if (input.id === 'planner-calc-skill' || input.id === 'planner-calc-active') {
    const value = Number(input.value)
    if (!Number.isInteger(value)) return
    calcsState.view = input.id === 'planner-calc-skill' ? { ...calcsState.view, skill: value, active: undefined } : { ...calcsState.view, active: value }
    return loadCalcs()
  }
  if (input.id === 'planner-config-set') {
    const id = Number(input.value)
    const report = currentPlannerReport()
    if (!intel.characterBusy && report && Number.isInteger(id) && id !== report.sets.config.active) {
      const name = report.sets.config.choices.find(row => row.id === id)?.name ?? 'config set'
      applyPlanner({ kind: 'set', section: 'config', id }, 'Switch config · ' + name)
    }
    return
  }
  if (input.id === 'planner-skillset') {
    const id = Number(input.value)
    const report = currentPlannerReport()
    if (!intel.characterBusy && report && Number.isInteger(id) && id !== report.sets.skills.active) {
      const name = report.sets.skills.choices.find(row => row.id === id)?.name ?? 'skill set'
      applyPlanner({ kind: 'set', section: 'skills', id }, 'Switch skills · ' + name)
    }
    return
  }
  if (input.id === 'planner-gearset') {
    const id = Number(input.value)
    const report = currentPlannerReport()
    if (!intel.characterBusy && report && Number.isInteger(id) && id !== report.sets.gear.active) {
      const name = report.sets.gear.choices.find(row => row.id === id)?.name ?? 'gear set'
      applyPlanner({ kind: 'set', section: 'gear', id }, 'Switch gear · ' + name)
    }
    return
  }
  if (input.classList.contains('planner-flask-active')) {
    const slot = input.dataset.slot ?? ''
    if (slot && !intel.characterBusy) applyPlanner({ kind: 'flask', slot, active: (input as unknown as HTMLInputElement).checked })
    return
  }
  if (input.id === 'planner-stash-sort') {
    if (['slot', 'name', 'rarity', 'type'].includes(input.value)) itemsState.sort = input.value as StashSort
    const report = currentPlannerReport()
    if (report) setHtml('planner-stash-rows', stashList(report))
    return
  }
  if (input.id === 'planner-item-slot') { itemsState.slot = input.value; return }
  if (input.id === 'planner-paste-slot' || input.id === 'planner-unique-slot' || input.id === 'planner-craft-slot') { itemsState.pasteSlot = input.value; return }
  if (input.id.startsWith('planner-craft-') || input.classList.contains('planner-craft-series') || input.classList.contains('planner-craft-tier') || input.classList.contains('planner-craft-range')) {
    if (changeCraft(input)) {
      runCraft()
      redrawItemsSide()
      const same = input.id ? document.getElementById(input.id)
        : document.querySelector<HTMLElement>('.' + input.classList[0] + '[data-kind="' + input.dataset.kind + '"][data-index="' + input.dataset.index + '"]')
      same?.focus({ preventScroll: true })
    }
    return
  }
  if (input.id === 'planner-support-metric') {
    if (gemMetrics.some(row => row[0] === input.value)) skillsState.metric = input.value
    render()
    document.getElementById(input.id)?.focus()
    return
  }
  if (input.id === 'planner-active-gem') {
    skillsState.activeGem = input.value
    return
  }
  if (input.classList.contains('planner-group-slot') || input.classList.contains('planner-group-label')) {
    const group = currentPlannerReport()?.skill_groups.find(row => row.id === Number(input.dataset.group))
    if (!group || !group.editable || intel.characterBusy) return
    if (input.classList.contains('planner-group-slot')) {
      if (input.value !== (group.slot ?? '')) applyPlanner({ kind: 'group', group: group.id, slot: input.value })
    } else {
      const label = input.value.trim().slice(0, 80)
      if (label !== (group.label ?? '')) applyPlanner({ kind: 'group', group: group.id, label })
    }
    return
  }
  if (input.classList.contains('planner-gem-level') || input.classList.contains('planner-gem-quality') || input.classList.contains('planner-gem-enabled')) {
    const [group, index] = (input.dataset.gem ?? '').split(':')
    const found = gemKey(group, index)
    if (!found) return
    const row = input.closest('.planner-gem')
    const level = Number(row?.querySelector<HTMLInputElement>('.planner-gem-level')?.value)
    const quality = Number(row?.querySelector<HTMLInputElement>('.planner-gem-quality')?.value)
    const enabled = row?.querySelector<HTMLInputElement>('.planner-gem-enabled')?.checked ?? found.gem.enabled
    if (!validGemNumbers(level, quality)) {
      notify('Gem level is 1 to 40 and quality 0 to 100.')
      return render()
    }
    if (level === found.gem.level && quality === found.gem.quality && enabled === found.gem.enabled) return
    applyPlanner({ kind: 'gem', group: found.gem.group, index: found.gem.index, level, quality, enabled },
      found.gem.name + (enabled !== found.gem.enabled ? (enabled ? ' on' : ' off') : ' level ' + level + (quality ? ' · ' + quality + '% quality' : '')))
    return
  }
  if (input.id === 'planner-spec') {
    const id = Number(input.value)
    const report = currentPlannerReport()
    if (!intel.characterBusy && report && Number.isInteger(id) && id !== report.sets.tree.active) {
      const name = report.sets.tree.choices.find(row => row.id === id)?.name ?? 'tree'
      void runPob(() => applyOps([{ kind: 'set', section: 'tree', id }], 'Switch tree · ' + name), refreshPob)
    }
    return
  }
  if (input.id === 'planner-power-metric' || input.id === 'planner-heat-metric') {
    if (setPowerMetric(input.value)) render()
    document.getElementById(input.id)?.focus()
    return
  }
  if (input.id === 'planner-heat-side') {
    if (input.value === 'offence' || input.value === 'defence' || input.value === 'both') treeState.heatSide = input.value
    render()
    document.getElementById(input.id)?.focus()
    return
  }
  if (input.id === 'planner-number-format' || input.id === 'planner-text-size' || input.id === 'planner-palette' || input.id === 'planner-performance') {
    const saved = savePlannerSettings(input.id === 'planner-number-format' ? { numberFormat: input.value as PlannerSettings['numberFormat'] } :
      input.id === 'planner-text-size' ? { textSize: input.value as PlannerSettings['textSize'] } :
      input.id === 'planner-palette' ? { palette: input.value as PlannerSettings['palette'] } :
      { performance: (input as unknown as HTMLInputElement).checked })
    render()
    document.getElementById(input.id)?.focus()
    if (!saved) notify('Windows could not save the display settings. They apply until Lumina closes.')
    return
  }
  if (input.id === 'overlay-conv-from' || input.id === 'overlay-conv-to') {
    const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
    const fromEl = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-from')
    const toEl = dialog?.querySelector<HTMLSelectElement>('#overlay-conv-to')
    const readout = dialog?.querySelector('#overlay-conv-readout')
    if (input.id === 'overlay-conv-to') overlayConvertTo = input.value
    if (fromEl && toEl && readout) {
      readout.innerHTML = overlayConversionReadout(fromEl.value, toEl.value, overlayCurrencyQty, previewOverlayBundle())
    }
    return
  }
  if (input.id === 'craft-budget-select') {
    try { selectCraftBudget(input.value); render() } catch { notify('Windows could not save the craft budget.') }
  }
  if (input.id === 'database-kind') {
    Object.assign(database, { kind: input.value, offset: 0 })
    render()
    browseDatabase()
  }
  if (input.id === 'database-side' && database.pool !== undefined) {
    void loadAffixPool(database.level, input.value)
  }
  if (input.id === 'filter-palette' || input.id === 'filter-font' || input.id === 'filter-sound') {
    try {
      updateFilterSetting(input.id, input.value)
      setHtml('filter-preview', filterPreviewPanel())
    } catch { notify('Windows could not save the filter settings.') }
  }
  if (input.id === 'filter-base-level') {
    try {
      updateFilterBaseLevel(Number(input.value))
      if (filterView.config.bases?.length) render()
    } catch { notify('Windows could not save the filter settings.') }
  }
  if (input.id === 'account-character' && input.value) void accountAction('character', updateAccount, input.value)
  if (input.id === 'account-filter') {
    if (input.value) void accountAction('filter', updateAccount, input.value)
    else { account.filter = ''; account.data.filter = undefined; updateAccount() }
  }
  if (event.target instanceof HTMLInputElement) {
    const atlasStep = event.target.dataset.atlasStep
    if (atlasStep && atlasMilestone(atlasStep)) {
      const character = activeCampaign(state)
      character.atlas = toggleEntry(character.atlas ?? [], atlasStep)
      persist()
      render()
    }
    if (input.id === 'filter-import' && event.target.files?.[0]) {
      void importFilter(event.target.files[0]).catch(error => notify(error instanceof Error ? error.message : String(error))).finally(() => {
        if (page === 'filters') render()
      })
    }
    if (input.id === 'backup-import' && event.target.files?.[0]) {
      const file = event.target.files[0]
      const fileInput = event.target
      void (async () => {
        try {
          if (file.size === 0 || file.size > 3_000_000) throw new Error('Choose a Lumina backup JSON file up to 3 MB.')
          const decoded = decodeBackup(await file.text())
          if (!await confirmAction('Restore Lumina backup?', 'Your saved gear baselines, checklists, craft budgets, filter settings, watchlists, journal history, and preferences will be replaced by this backup.', 'Restore backup')) return
          replaceState(decoded.state)
          replacePreferences(decoded.intelligence)
          replaceCraftLibrary(decoded.craftLibrary)
          replaceFilterConfig(decoded.filterConfig)
          replaceExchangeWatch(decoded.exchangeWatch)
          saveRecentItems(decoded.recentItems)
          invalidateItem()
          intel.report = undefined
          intel.compare = undefined
          intel.compareBuild = undefined
          intel.scenario = undefined
          intel.economy = undefined
          intel.overlaySnapshots = []
          if (desktop) {
            await (async () => {
              // Clear economy shortcut first so swapped capture/economy shortcuts never self-conflict.
              await native.setEconomyShortcut('').catch(() => undefined)
              try {
                await native.setCaptureShortcut(state.shortcut)
                view.bindingError = ''
              } catch (error) {
                view.bindingError = String(error)
              }
              try {
                await native.setEconomyShortcut(state.economyShortcut)
                view.economyBindingError = ''
              } catch (error) {
                view.economyBindingError = String(error)
              }
              try {
                await switchLog(state.logPath || null)
              } catch {
                notify('Lumina could not reopen the restored client log.')
              }
            })()
          }
          render()
          notify('Lumina backup restored.', true)
        } catch (error) {
          notify(error instanceof Error ? error.message : String(error))
        } finally {
          fileInput.value = ''
        }
      })()
    }
    if (input.id === 'account-include-filters') account.includeFilters = event.target.checked
    if (input.id === 'inspect-on-paste') { state.inspectOnPaste = event.target.checked; persist() }
    if (input.id === 'keep-recent-items') { state.keepRecentItems = event.target.checked; persist() }
  }
  if (input.id === 'gear-editor') {
    view.gearEditor = input.value === 'match' ? undefined : input.value
    view.baselineError = ''
    view.baselineDraft = undefined
    view.baselineSlot = undefined
    render()
  }
  if (input.id === 'baseline-slot') {
    const slot = Number(input.value)
    if (isBaselineSlot(slot)) view.baselineSlot = slot
  }
  if (input.id === 'comparison-baseline') {
    const item = safeItem(state.inspected)
    const slot = Number(input.value)
    const baseline = item && isBaselineSlot(slot) && matchingBaseline(state.gear, item, slot)
    if (!baseline) return
    state.comparisonSlots[itemClassKey(baseline)] = baseline.slot
    persist()
    render()
  }
  if (input.id === 'campaign-select' && state.campaigns.some(entry => entry.id === input.value)) {
    state.campaignId = input.value
    view.campaignError = ''
    persist()
    render()
  }
  if (input.id === 'league') {
    view.league = input.value
    if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
    else choosePair()
    render()
    void hydrateOverlayBundle(true)
  }
  if (input.id === 'directory-group') { directory.group = input.value; updateDirectory(true) }
  if (input.id === 'directory-item') { directory.selected = input.value; updateDirectory(false) }
  if (input.id === 'directory-league') {
    view.league = input.value
    if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
    else choosePair()
    setHtml('directory-value', stackValue())
  }
  if (input.id === 'spend') { view.exchangeTarget = ''; view.spend = input.value; choosePair(); render() }
  if (input.id === 'receive') { view.receive = input.value; render() }
  if (input.id === 'session-timeline') { view.archiveIndex = Number(input.value); render() }
  if (input.id === 'pob-character') {
    if (intel.characterBusy) return
    preferences.character = input.value
    intel.compare = undefined
    intel.compareBuild = undefined
    intel.comparisonSlot = ''
    intel.scenario = undefined
    intel.scenarioDrafts = {}
    intel.characterError = ''
    resetPobView()
    persistPreferences()
    void runPob(readCharacter, refreshPob)
  }
  if (input.id === 'pob-compare-build') {
    intel.compareBuildId = input.value
    if (intel.compareBuild?.otherId !== input.value) intel.compareBuild = undefined
    render()
  }
  if (input.id === 'pob-preview-slot') pobView.gearSlot = input.value
  if (input.id === 'pob-new-class') pobView.creation.class = input.value
  if (input.id === 'pob-setting') {
    pobView.setting = input.value
    const report = currentPobReport()
    if (report) setHtml('pob-setting-editor', settingEditor(report))
  }
  if (input.id === 'pob-slot') {
    intel.comparisonSlot = input.value
    intel.characterError = ''
    updateItemIntelligence()
  }
  if (input.id === 'scenario-gem') {
    const gem = intel.report?.data.gems.find(gem => gem.group + ':' + gem.index === input.value)
    if (gem) {
      const level = document.querySelector<HTMLInputElement>('#scenario-level')
      const quality = document.querySelector<HTMLInputElement>('#scenario-quality')
      const enabled = document.querySelector<HTMLInputElement>('#pob-gem-enabled')
      if (level) level.value = String(gem.level)
      if (quality) quality.value = String(gem.quality)
      if (enabled) enabled.checked = gem.enabled
    }
  }
  if (input.id === 'ninja-league' || input.id === 'ninja-category') {
    if (input.id === 'ninja-league') preferences.league = input.value
    else if (isCategory(input.value)) preferences.category = input.value
    intel.economy = undefined
    intel.priceQuery = ''
    persistPreferences()
    invalidateItem()
    updateExchange()
    void loadEconomy(false, () => { updateExchange(); void hydrateOverlayBundle(false) })
    void hydrateOverlayBundle(true)
  }
  if (input.id === 'ninja-quote') { intel.selectedPrice = input.value; updateExchange() }
  if (input.id === 'ninja-to') { intel.conversionTo = input.value; updateExchange() }
})

root.addEventListener('submit', event => {
  const form = event.target as HTMLFormElement
  if (form.method === 'dialog') return
  event.preventDefault()
  const data = new FormData(form)
  if (form.id === 'craft-plan-form' || form.id === 'craft-material-form' || form.dataset.craftMaterial !== undefined) {
    try {
      const price = String(data.get('price') ?? '')
      if (form.id === 'craft-plan-form') saveCraftSettings(String(data.get('name')), String(data.get('league')), String(data.get('currency')), Number(data.get('attempts')), String(data.get('hitChance') ?? ''))
      else if (form.id === 'craft-material-form') addCraftMaterial(String(data.get('name')), Number(data.get('count')), price ? Number(price) : undefined)
      else setCraftMaterial(Number(form.dataset.craftMaterial), Number(data.get('count')), price)
      render()
    } catch (error) { notify(error instanceof Error ? error.message : String(error)) }
    return
  }
  if (form.id === 'filter-base-form') {
    try {
      addFilterBase(String(data.get('base') ?? ''), Number(data.get('level')))
      render()
      document.getElementById('filter-base-name')?.focus()
    } catch (error) { notify(error instanceof Error ? error.message : String(error)) }
    return
  }
  if (form.id === 'database-pool-form') return void loadAffixPool(Number(data.get('level')), String(data.get('side')))
  if (form.id === 'atlas-risk-form') {
    atlasView.copy = String(data.get('map'))
    atlasView.checkedCopy = true
    setHtml('atlas-risk-result', atlasRisk() || '<p class="callout">Paste a Waystone, Tablet, or modifier first.</p>')
    return
  }
  if (form.id === 'atlas-run-form') {
    const name = String(data.get('map')).trim()
    if (name && recordEvents([{ at: Date.now(), kind: 'map', text: 'Map attempt · ' + name.slice(0, 160) }])) {
      form.reset()
      notify('Map attempt saved to the active session.', true)
    }
    return
  }
  if (form.id === 'pob-form') {
    const code = String(data.get('code') ?? '')
    const name = String(data.get('name') ?? '')
    intel.importName = name
    intel.importText = code
    void runPob(async () => {
      await importCharacter(code, name)
      if (intel.importText === code) intel.importText = ''
      if (intel.importName === name) intel.importName = ''
      resetPobView()
      pobView.library = false
    }, refreshPob)
  }
  if (form.id === 'pob-new-form') {
    void runPob(async () => {
      await createCharacter(data)
      resetPobView()
      pobView.newBuild = false
      pobView.creation.name = ''
    }, refreshPob)
  }
  if (form.id === 'pob-variant-form') {
    void runPob(() => saveVariant(String(data.get('name') ?? '')), refreshPob)
  }
  if (form.id === 'planner-paste-form') {
    const report = currentPlannerReport()
    const text = String(data.get('text') ?? '').trim()
    if (!report || intel.characterBusy) return
    if (!text) return notify('Paste an item first.')
    itemsState.paste = text
    const editing = report.items.find(row => row.id === itemsState.editing)
    if (editing) {
      void runPob(async () => {
        await applyOps([{ kind: 'edit_item', id: editing.id, text }])
        itemsState.panel = 'inspect'
        itemsState.selected = editing.id
        itemsState.editing = 0
        itemsState.paste = ''
      }, refreshPob)
      return
    }
    const slot = String(data.get('slot') ?? '')
    itemsState.pasteSlot = slot
    addPlannerItem(text, slot, slot ? 'Equip pasted item · ' + slot : 'Add pasted item')
    return
  }
  if (form.id === 'planner-active-form') {
    const report = currentPlannerReport()
    const gem = report?.gem_library.find(row => row.id === String(data.get('gem') ?? '') && !row.support)
    const level = Number(data.get('level'))
    if (!report || intel.characterBusy) return
    if (!gem) return notify('Choose a skill gem to add.')
    if (!validGemNumbers(level, 0)) return notify('Gem level is 1 to 40.')
    skillsState.activeLevel = level
    void runPob(() => applyOps([{ kind: 'add_gem', id: gem.id, level, quality: 0 }], 'Add ' + gem.name), refreshPob)
    return
  }
  if (form.id === 'planner-compare-code') {
    const code = String(data.get('code') ?? '').trim()
    const id = preferences.character
    compareState.code = code
    if (!code) return notify('Paste a PoB2 code, XML or pobb.in link to compare.')
    if (!id || intel.characterBusy) return
    void runPob(async () => {
      const report = await native.comparePob(code)
      if (preferences.character === id) intel.compareBuild = { id, otherId: 'code', name: 'Pasted build', data: report }
    }, refreshPob)
    return
  }
  if (form.id === 'planner-spec-form') {
    const report = currentPlannerReport()
    const name = String(data.get('name') ?? '').trim().slice(0, 100)
    if (!report || intel.characterBusy) return
    if (!name) return notify('Enter a name for the passive tree.')
    void runPob(() => applyOps([{ kind: 'spec', action: 'rename', id: report.sets.tree.active, name }]), refreshPob)
    return
  }
  if (form.id === 'pob-rename-form') {
    const current = preferences.characters.find(row => row.id === preferences.character)
    const label = String(data.get('name') ?? '').trim().slice(0, 80)
    if (!current || !label) return notify('Enter a build name up to 80 characters.')
    void runPob(async () => {
      await renameBuild(current.id, label)
      notify('Build renamed to ' + label + '.', true)
    }, refreshPob)
    return
  }
  if (form.id === 'pob-version-form') {
    const label = String(data.get('label') ?? '').trim().slice(0, 80)
    void runPob(async () => {
      await saveBuildVersion(label)
      notify('Saved version ' + (label || 'Version') + '.', true)
    }, refreshPob)
    return
  }
  if (form.classList.contains('pob-scenario')) {
    void runPob(() => simulateCharacter(data), () => {
      if (page !== 'builds') return
      if (!intel.characterBusy) {
        render()
        const result = document.querySelector<HTMLElement>('#pob-what-if h3')
        result?.focus()
      } else {
        const status = document.getElementById('pob-engine-progress')
        if (status) status.hidden = false
        document.querySelectorAll<HTMLButtonElement>('.pob-studio button[type="submit"]').forEach(button => { button.disabled = true })
        const character = document.querySelector<HTMLSelectElement>('#pob-character')
        if (character) character.disabled = true
      }
    })
  }
  if (form.id === 'expense-form') {
    const kind = data.get('kind') === 'loot' ? 'loot' : 'expense'
    const value = Number(data.get('amount'))
    const label = String(data.get('expense') ?? '').trim()
    const league = String(data.get('league') ?? '').trim()
    const currency = data.get('currency')
    if (!label || label.length > 100 || !league || league.length > 80 || !isBudgetCurrency(currency) ||
      !Number.isFinite(value) || value < 0.000001 || value > 1e9) return notify('Enter a league, currency, description, and valid amount.')
    const at = Date.now()
    if (recordEvents([{ at, kind, text: label, value: { league, currency, amount: value, observedAt: at } }])) {
      form.querySelector<HTMLInputElement>('#expense-note')!.value = ''
      form.querySelector<HTMLInputElement>('#expense-amount')!.value = ''
      form.querySelector<HTMLInputElement>('#expense-note')!.focus()
    }
  }
  if (form.id === 'proxy-form') {
    let next = String(data.get('proxy') ?? '').trim()
    if (next) {
      try {
        const url = new URL(next)
        if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))) ||
          url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error()
        next = ['poe.ninja', 'www.poe.ninja'].includes(url.hostname) ? '' : url.origin
      } catch { return notify('Enter https://poe.ninja (or leave blank), an HTTPS proxy origin, or a local loopback URL.') }
    }
    if (next !== preferences.proxy.replace(/\/$/, '')) {
      preferences.proxy = next
      preferences.league = ''
      intel.leagues = []
      intel.economy = undefined
      intel.overlaySnapshots = []
      intel.economyError = ''
      intel.proxyStatus = ''
      invalidateItem()
    }
    const saved = persistPreferences()
    render()
    if (saved) notify(next ? 'Economy proxy saved.' : 'Using poe.ninja (default).', true)
  }
  if (form.id === 'campaign-form' || form.id === 'campaign-rename') {
    try {
      const character = String(data.get('character') ?? '')
      if (form.id === 'campaign-rename') renameCampaign(state, character)
      else addCampaign(state, character, crypto.randomUUID())
      view.campaignError = ''
      persist()
      render()
      root.querySelector<HTMLElement>('#campaign-select')?.focus()
    } catch (error) {
      view.campaignError = error instanceof Error ? error.message : String(error)
      const message = document.getElementById('campaign-error')
      if (message) message.textContent = view.campaignError
    }
  }
  if (form.id === 'guardrail-form') {
    const next: Guardrails = {}
    for (const key of guardrailStats) {
      const current = String(data.get(key + '-current') ?? '')
      const minimum = String(data.get(key + '-minimum') ?? '')
      if (current) next[key] = { current: Number(current), minimum: minimum ? Number(minimum) : key.endsWith('Resistance') ? 75 : 0 }
    }
    const baseline = preferredBaseline(state, safeItem(state.inspected))
    if (!baseline) return
    baseline.thresholds = next
    const saved = persist()
    render()
    if (saved) notify('Build thresholds saved.', true)
  }
  if (form.id === 'goal-form') {
    const label = String(data.get('label') ?? '').trim()
    if (!label) return
    const level = Number(data.get('level'))
    state.build ??= { name: 'My build', goals: [] }
    if (state.build.goals.length >= 1500) return notify('This build already has 1,500 checkpoints.')
    state.build.goals.push({ id: crypto.randomUUID(), category: 'Custom', label, level: level || undefined, done: false })
    state.build.goals.sort((a, b) => (a.level ?? 101) - (b.level ?? 101))
    view.buildFilter = ''
    persist()
    render()
  }
  if (form.id === 'session-form') {
    const name = String(data.get('name') ?? '').trim() || 'Mapping session'
    if (state.session && !state.session.finishedAt) return
    let archivedDropped = 0
    if (state.session) {
      const archived = archiveSession(state.journalArchive, state.session)
      state.journalArchive = archived.archive
      archivedDropped = archived.dropped
    }
    view.archiveIndex = -1
    state.session = { name, startedAt: Date.now(), entries: [] }
    const saved = persist()
    render()
    if (saved && archivedDropped > 0) {
      notify(archivedDropped + ' oldest archived ' + (archivedDropped === 1 ? 'session was' : 'sessions were') + ' removed to stay within Lumina’s local history limit.')
    }
  }
  if (form.id === 'journal-form') {
    const text = String(data.get('note') ?? '').trim()
    if (text && recordEvents([{ kind: 'note', text, at: Date.now() }])) form.reset()
  }
  if (form.id === 'account-oauth-form') {
    if (!desktop) return notify('Configure GGG OAuth in the Windows app.')
    const clientId = String(data.get('clientId') ?? '').trim()
    const rawPort = Number(data.get('port'))
    const port = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 17691
    void saveAccountConfig(clientId, port).then(() => {
      updateAccount()
      notify(clientId ? 'GGG OAuth client saved. Click Connect GGG account to sign in.' : 'Saved OAuth client cleared.', true)
    }).catch(error => {
      account.error = String(error)
      updateAccount()
    })
  }
  if (form.id === 'shortcut-form') {
    const next = String(data.get('shortcut') ?? '').trim()
    void saveShortcutChoice('capture', next)
  }
  if (form.id === 'economy-shortcut-form') {
    const next = String(data.get('shortcut') ?? '').trim()
    void saveShortcutChoice('economy', next)
  }
})

function saveShortcutChoice(kind: 'capture' | 'economy', next: string) {
  if (!desktop) return notify('Configure global shortcuts in the Windows app.')
  if (kind === 'capture') {
    if (currentSaveShortcut) return
    currentSaveShortcut = true
    return native.setCaptureShortcut(next).then(() => {
      state.shortcut = next
      view.bindingError = ''
      const saved = persist()
      if (page === 'settings') render()
      if (saved) notify(next ? 'Inspector shortcut set to ' + next + '.' : 'Inspector shortcut disabled.', true)
    }).catch(error => {
      view.bindingError = String(error)
      if (page === 'settings') render()
    }).finally(() => { currentSaveShortcut = false })
  }
  if (currentSaveEconomyShortcut) return
  currentSaveEconomyShortcut = true
  return native.setEconomyShortcut(next).then(() => {
    state.economyShortcut = next
    view.economyBindingError = ''
    const saved = persist()
    if (page === 'settings') render()
    if (saved) notify(next ? 'Economy overlay shortcut set to ' + next + '.' : 'Economy overlay shortcut disabled.', true)
  }).catch(error => {
    view.economyBindingError = String(error)
    if (page === 'settings') render()
  }).finally(() => { currentSaveEconomyShortcut = false })
}

function formatRecordedShortcut(event: KeyboardEvent): string | null {
  const modCodes = new Set(['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'])
  if (modCodes.has(event.code) || ['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(event.key)) return null
  const mods: string[] = []
  if (event.ctrlKey) mods.push('Ctrl')
  if (event.altKey) mods.push('Alt')
  if (event.shiftKey) mods.push('Shift')
  if (event.metaKey) mods.push('Win')
  if (!mods.length) return null
  let key = ''
  if (event.code === 'Space') key = 'Space'
  else if (/^Key([A-Z])$/.test(event.code)) key = event.code.slice(3)
  else if (/^Digit([0-9])$/.test(event.code)) key = event.code.slice(5)
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(event.code)) key = event.code
  else if (['Tab', 'Enter', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    key = event.code
  } else if (event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) {
    key = event.key.toUpperCase()
  }
  if (!key) return null
  return [...mods, key].join('+')
}

root.addEventListener('focusin', event => {
  const input = event.target
  if (input instanceof HTMLInputElement && input.classList.contains('shortcut-recorder')) {
    input.classList.add('is-recording')
    input.dataset.prevPlaceholder = input.placeholder
    input.placeholder = 'Press your shortcut keys… (Esc to cancel)'
  }
})

root.addEventListener('focusout', event => {
  const input = event.target
  if (input instanceof HTMLInputElement && input.classList.contains('shortcut-recorder')) {
    input.classList.remove('is-recording')
    if (input.dataset.prevPlaceholder) input.placeholder = input.dataset.prevPlaceholder
  }
})

window.addEventListener('keydown', event => {
  if (event.isComposing) return
  if (event.target instanceof HTMLInputElement && event.target.classList.contains('shortcut-recorder')) {
    const kind = event.target.dataset.recordTarget === 'economy' ? 'economy' : 'capture'
    if (event.key === 'Escape') {
      event.preventDefault()
      event.target.blur()
      return
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
      event.preventDefault()
      event.target.value = ''
      event.target.blur()
      void saveShortcutChoice(kind, '')
      return
    }
    const combo = formatRecordedShortcut(event)
    if (combo) {
      event.preventDefault()
      event.target.value = combo
      event.target.blur()
      void saveShortcutChoice(kind, combo)
      return
    }
    if (event.ctrlKey || event.altKey || event.metaKey) {
      event.preventDefault()
    }
    return
  }
  if (event.target instanceof HTMLElement && event.ctrlKey && event.key === 'Enter' &&
    (event.target.id === 'item-input' || event.target.id === 'baseline-input')) {
    event.preventDefault()
    if (!event.repeat) void inspect(event.target.id === 'baseline-input')
    return
  }
  if (page === 'builds' && (event.ctrlKey || event.metaKey) && !event.altKey && !root.querySelector('dialog[open]')) {
    const key = event.key.toLowerCase()
    const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable]')
    if (key === 's' && !event.shiftKey) {
      event.preventDefault()
      if (!event.repeat) void plannerSave()
      return
    }
    if (!typing && (key === 'z' || key === 'y')) {
      event.preventDefault()
      if (!event.repeat) void plannerHistory(key === 'y' || event.shiftKey)
      return
    }
  }
  if (page === 'builds' && currentPlannerReport() && !root.querySelector('dialog[open]')) {
    const tab = event.target instanceof HTMLElement && event.target.getAttribute('role') === 'tab' ? event.target : undefined
    // Alt+1–9 open the workspace tabs from anywhere on the page.
    if (event.altKey && !event.ctrlKey && !event.metaKey && /^[1-9]$/.test(event.key)) {
      const key = pobTabKeys[Number(event.key) - 1]
      if (key) {
        event.preventDefault()
        switchPobTab(key, true)
        return
      }
    }
    if (tab && !event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const tabs = [...root.querySelectorAll<HTMLElement>('.planner-tabs [role="tab"]')]
      const index = tabs.indexOf(tab)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
      const key = tabs[next]?.dataset.action?.split(':')[1]
      if (key) {
        event.preventDefault()
        switchPobTab(key, true)
      }
      return
    }
    if (event.key === '?' && !event.ctrlKey && !event.altKey && !event.metaKey &&
      !(event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable]'))) {
      event.preventDefault()
      void dispatch('planner-shortcuts')
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && event.target instanceof HTMLElement && event.target.id === 'planner-compare-input') {
      event.preventDefault()
      document.querySelector<HTMLFormElement>('#planner-compare-code')?.requestSubmit()
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target instanceof HTMLElement && event.target.id === 'planner-notes-text') {
      event.preventDefault()
      void applyNotes()
      return
    }
    if (event.key === 'Escape' && calcsState.open && pobView.tab === 'calculations' && !treeState.fullscreen) {
      event.preventDefault()
      calcsState.open = undefined
      setHtml('planner-breakdown', breakdownHtml())
      syncCalcCells()
      return
    }
  }
  if (page === 'builds' && pobView.tab === 'tree' && currentPlannerReport() && !event.ctrlKey && !event.altKey && !event.metaKey &&
    !root.querySelector('dialog[open]') && !(event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable]'))) {
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      if (!event.repeat) toggleTreeFullscreen()
      return
    }
    if (event.key === 'Escape' && treeState.fullscreen) {
      event.preventDefault()
      toggleTreeFullscreen(false)
      return
    }
  }
  const search = root.querySelector<HTMLDialogElement>('#search-dialog[open]')
  const confirmation = root.querySelector<HTMLDialogElement>('#confirm-dialog[open]')
  const preview = root.querySelector<HTMLDialogElement>('#preview-dialog[open]')
  if (confirmation && event.key === 'Escape') {
    event.preventDefault()
    confirmation.close('cancel')
    return
  }
  if (search && event.key === 'Escape') {
    event.preventDefault()
    search.close()
    return
  }
  if (preview && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select')
    const inCurrencySearch = event.target instanceof HTMLInputElement && event.target.id === 'overlay-currency-query'
    if ((inCurrencySearch || (overlayTab === 'currency' && !typing)) &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (inCurrencySearch && event.key === 'Enter'))) {
      if (inCurrencySearch && event.key === 'Enter') {
        event.preventDefault()
        event.target.blur()
        return
      }
      const selector = overlayCurrencyQuery.trim()
        ? '#overlay-currency-results [data-action^="overlay-pick:"]'
        : '#overlay-currency-popular [data-action^="overlay-pick:"]'
      const buttons = [...preview.querySelectorAll<HTMLButtonElement>(selector)]
      if (!buttons.length) return
      event.preventDefault()
      const currentIdx = buttons.findIndex(btn => btn.classList.contains('active') || btn.getAttribute('aria-pressed') === 'true')
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + delta + buttons.length) % buttons.length
      const picked = decodeURIComponent((buttons[nextIdx].dataset.action ?? '').slice('overlay-pick:'.length)).trim()
      if (picked) {
        overlayCurrencySelected = picked
        overlayConvertTo = ''
        const bundle = previewOverlayBundle()
        const pop = preview.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, picked, preferences.pinnedCurrencies)
        const res = preview.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyQuery.trim() ? overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, picked) : ''
        refreshPreviewCurrencyCard(preview)
      }
      return
    }
    if (event.key === 'Escape' && typing) {
      event.preventDefault()
      ;(event.target as HTMLElement).blur()
      return
    }
    if (!typing && event.key === '/') {
      event.preventDefault()
      if (overlayTab !== 'currency') {
        overlayTab = 'currency'
        preview.innerHTML = renderPreviewDialog()
      }
      preview.querySelector<HTMLInputElement>('#overlay-currency-query')?.focus()
      return
    }
    if (!typing && (event.key === '1' || event.key === '2' || event.key === '3' || event.key === '4')) {
      const tabOrder: OverlayTab[] = ['item', 'currency', 'field', 'build']
      overlayTab = tabOrder[Number(event.key) - 1]
      event.preventDefault()
      preview.innerHTML = renderPreviewDialog()
      preview.querySelector<HTMLButtonElement>('[data-action="overlay-tab:' + overlayTab + '"]')?.focus()
      return
    }
    if (event.repeat) return
    const key = event.key.toLowerCase()
    if (!typing && key === 'w' && overlayText && safeItem(overlayText)) {
      event.preventDefault()
      void Promise.resolve(dispatch('overlay-workbench')).catch(error => notify(String(error)))
      return
    }
    if (!typing && key === 't' && overlayTab === 'item' && overlayText && safeItem(overlayText)) {
      event.preventDefault()
      void Promise.resolve(dispatch('overlay-trade-search')).catch(error => notify(String(error)))
      return
    }
    if (!typing && key === 'r' && overlayTab === 'currency') {
      event.preventDefault()
      void Promise.resolve(dispatch('overlay-refresh-economy')).catch(error => notify(String(error)))
      return
    }
    if (!typing && key === 'c' && overlayTab === 'item' && overlayText && safeItem(overlayText)) {
      event.preventDefault()
      void Promise.resolve(dispatch('overlay-criteria')).catch(error => notify(String(error)))
      return
    }
    if (!typing && key === 'c' && overlayTab === 'currency') {
      event.preventDefault()
      void Promise.resolve(dispatch('overlay-copy-value')).catch(error => notify(String(error)))
      return
    }
  }
  if (search && event.target instanceof HTMLElement && search.contains(event.target)) {
    const input = search.querySelector<HTMLInputElement>('#global-search')!
    const rows = [...search.querySelectorAll<HTMLButtonElement>('#search-results .result-row')]
    const index = rows.findIndex(row => row === event.target)
    if (event.target === input && event.key === 'Enter' && rows.length) {
      event.preventDefault()
      rows[0].click()
      return
    }
    if ((event.target === input || index >= 0) && rows.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? rows[Math.min(index + 1, rows.length - 1)] : rows[index - 1] ?? input
      next.focus()
      return
    }
  }
  if (event.ctrlKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (!root.querySelector('dialog[open]')) openSearch()
  }
})

window.addEventListener('storage', event => {
  if (event.key === 'lumina.v1' && event.newValue) {
    const latest = decodeState(event.newValue)
    state.campaigns = latest.campaigns
    state.campaignId = latest.campaignId
    state.ignoredMapRisks = latest.ignoredMapRisks
    state.build = latest.build
    state.session = latest.session
    state.journalArchive = latest.journalArchive
    if (canRefresh() && (page === 'home' || page === 'journal' || page === 'guides' || page === 'builds')) render()
  } else if (event.key === 'lumina.intelligence.v1' && event.newValue) {
    const latest = decodePreferences(event.newValue)
    const currencyChanged = latest.defaultCurrency !== preferences.defaultCurrency
    const pinsChanged = JSON.stringify(latest.pinnedCurrencies) !== JSON.stringify(preferences.pinnedCurrencies)
    if (currencyChanged || pinsChanged) {
      preferences.defaultCurrency = latest.defaultCurrency
      preferences.pinnedCurrencies = latest.pinnedCurrencies
      if (canRefresh() && (page === 'exchange' || page === 'settings' || page === 'items')) render()
    }
  }
})

nav(page)
if (desktop) {
  void Promise.all([
    listenNative<'guides' | 'builds' | 'exchange' | 'settings'>('overlay-panel', panel => nav(panel)),
    listenNative<WorkbenchSelection>('workbench-item', ({ text, slot }) => {
      const item = safeItem(text)
      if (item) selectItem(item, isBaselineSlot(slot) ? slot : undefined)
    }),
    listenNative<string>('inspection-error', message => notify(message)),
    listenNative<string>('pob-editor-progress', updatePobEditorStatus),
    listenNative<GameBatch>('game-events', batch => {
      if (pendingLog) {
        pendingLog.push(batch)
        if (pendingLog.length > 32) pendingLog.shift()
      } else acceptLog(batch)
    }),
  ]).then(async () => {
    void native.setCaptureShortcut(state.shortcut).catch(error => {
      view.bindingError = String(error)
      if (page === 'settings' && canRefresh()) render()
      notify('The inspector shortcut is unavailable. Choose another in Settings.')
    })
    void native.setEconomyShortcut(state.economyShortcut).catch(error => {
      view.economyBindingError = String(error)
      if (page === 'settings' && canRefresh()) render()
    })
    void native.setOverlaySize(state.overlaySize).catch(() => undefined)
    if (state.logPath) {
      try {
        await switchLog(state.logPath)
        if (canRefresh()) render()
      } catch {
        notify('Lumina could not reopen the saved client log.')
      }
    }
    // Warm the default poe.ninja cache in the background so the Currency HUD has live prices immediately.
    if (!preferences.proxy) {
      const source = effectiveEconomySource(preferences.proxy)
      void native.refreshOverlayEconomy(source, preferences.league || undefined, false).then(bundle => {
        if (effectiveEconomySource(preferences.proxy) !== source) return
        intel.overlaySnapshots = bundle.snapshots
        if (bundle.league && !preferences.league) {
          preferences.league = bundle.league
          try { savePreferences() } catch { /* ignore */ }
        }
        if (page === 'exchange' && canRefresh()) updateExchange()
      }).catch(() => undefined)
    }
  }).catch(error => notify('Lumina could not connect to Windows. ' + String(error)))
}

async function switchLog(path: string | null) {
  if (pendingLog) throw new Error('Wait for the current log change to finish.')
  pendingLog = []
  try {
    watchId = await native.watchLog(path)
    view.logWatching = watchId !== null
    view.zone = ''
  } finally {
    const batches = pendingLog
    pendingLog = undefined
    for (const batch of batches) acceptLog(batch)
  }
}

function acceptLog(batch: GameBatch) {
  if (batch.id !== watchId) return
  if (batch.reset) view.zone = ''
  const entries: JournalEntry[] = batch.events.map(event => {
    if (event.kind === 'zone') {
      view.zone = event.name
      return { kind: 'zone', text: 'Entered ' + event.name, at: event.at }
    }
    if (event.kind === 'level') return { kind: 'level', text: 'Level ' + event.level, at: event.at }
    return { kind: 'death', text: 'Death observed in Client.txt', at: event.at }
  })
  recordEvents(entries)
  if (page === 'guides' && canRefresh() && (batch.reset || entries.some(entry => entry.kind === 'zone'))) render()
}
