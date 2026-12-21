import { clearPobSwapRows, formatPobSwapSummary, getPobSwapRows, importPobSwapRows } from './pob-swap-results'
import { canHandOffPobItem, copyItemToPob, readPobPriceItem } from './pob-price-handoff'
import { legacyWorkspaces, retiredJournalAction } from './workspace-policy'
import { appendTradeListings, emptyTradeBatchMessage, retainedTradeDetailsMessage, retainsTradeDetails, searchMarket, swapComparison, type CheckedPage } from './market-search'
import { priceCheckReferenceUrl } from './price-check-references'
import { noteGuideReward } from './guide-progress'
import { applyLootHighlight, invalidateLootHighlight, lootHighlightRule } from './loot-highlight'
import './loot-highlight.css'
import './pob.css'
import './player-tools.css'
import { focusPobSwapSlot, togglePobSwapUnchanged } from './pob-swap-view'
import './pob-swap-view.css'
import './workspace.css'
import './economy-market-board.css'
import './economy-observed-history.css'
import { chooseObservedRange } from './economy-observed-history'
import './farming.css'
import { journalCsv, mapStart, mapStop } from './map-runs'
import { waystoneName } from './item-card'
import { batchSettings, readMapCopies } from './waystones'
import { runControls } from './run-view'
import { openDropCompare, sampleComparison } from './drop-compare'
import { POB_BASE_COMPARISON, isComparableGear, isFullItemPaste, itemClassKey, parseItem, SAMPLE_ITEM, suggestedPobSlot, tradeCriteria, type Item } from './items'
import { parseBuild } from './builds'
import { formatRewardProgress, guideSources, guides, guidesForZone, isTrackedReward } from './guide'
import { desktop, chooseFile, listenNative, native, type GameBatch, type LogStatusUpdate, type TradeLeague, type WorkbenchSelection } from './native'
import { baselineKey, baselineLabel, baselineSlots, isBaselineSlot, matchingBaseline, sameItemText, saveBaseline, type BaselineSlot } from './gear'
import { activeCampaign, addCampaign, addFirstBaseline, appendSessionEntries, beginSession, editedBaseline, journalSession, preferredBaseline, readState, removeCampaign, renameCampaign, replaceState, setSidebarCollapsed, state, saveState, saveStateSnapshot, view, type JournalEntry } from './state'
import { amount, action, e, icon, safeItem } from './ui'
import { exchangeContextLabel, frame, home, homeSessionBar, homeSessionMetrics, sessionChip, journal, journalEntries, journalRetentionNotice, journalSummary, journalSummaryText, journalValuation, pages, visiblePages, settings, type Page } from './dashboard'
import { applyBackupToStorage, decodeBackup, encodeBackup, MAX_BACKUP_BYTES } from './backup'
import { savedShortcuts } from './saved-search'
import { openQuickSearch } from './quick-search'
import { pobDiagnostics } from './pob-diagnostics'
import { getBuildCompass, pruneBuildCompassStore, setActiveBuildCompass, updateBuildCompassNotes } from './build-compass'
import { recentItems, rememberItem, saveRecentItems } from './inspection-history'
import { copyOverlayCriteria, defaultSelectedStatIds, handleOverlayHelp, overlayBody, overlayCategoryChips, overlayConversionCopyText, overlayConversionReadout, overlayCurrencyCard, overlayCurrencyDefaultPills, overlayCurrencyGroups, overlayCurrencyPopular, overlayCurrencyRatesHtml, overlayCurrencyResults, overlayFieldFilterChips, overlayFieldGuides, overlayFieldSummary, overlayItemCopyText, overlayItemLogPayload, overlayMarketTools, overlayQuickBagInner, overlayQuickBagLogPayload, overlayRecentCurrencies, overlaySessionBar, overlayValuationForLog, overlayValueCopyText, resolveOverlaySelection, sanitizeOverlayQty, switchOverlayBaseline, type OverlayBuildFilter, type OverlayFieldFilter, type OverlayMarketData, type OverlayQuickBagState, type OverlayTab, type OverlayTradeTuneState } from './overlay'
import { matchingUpgradeGoals, hideOverlayConverterMenu, overlayConverterPair, type OverlayCurrencyState } from './overlay'
import { fieldGuide, filteredGuides, guideAreaStrip, guideCountText, guideDetailHtml, guideHeaderBar, guideList, builds, riskResult, toggleGuideUnclaimed } from './reference-views'
import { activeEconomyLeague, activeEconomySnapshots, addBulkBagItem, bulkBag, bulkBagSummaryText, choosePair, clearBulkBag, conversionResult, economyBoardContext, economyLookup, economyLookupCard, economyLookupQuote, economyLookupResults, exchange, exchangeWatch, officialSpendOptions, removeBulkBagItem, replaceExchangeWatch, updateExchangeWatch } from './exchange-view'
import { chooseEconomyBoardRow, economyBoard, economyBoardCopy, expandEconomyBoard, renderEconomyBoardHealth,
  renderEconomyCategories, renderEquipmentControls, defaultEconomyBoardSource, resetEquipmentFilters, resetEconomyBoardPage, setEconomyBoardSort, setEconomyBoardSource, setEquipmentFilter } from './economy-market-board'
import { marketIdByName, orderedMarketLeagues, type MarketHistory } from './market'
import './exchange-graphics.css'
import { economyWebPage, mountEconomyWeb, parkEconomyWeb, queueNinjaCurrency } from './economy-web'
import { mountPobWorkspace, pobWorkspace, setPobWorkspaceProgress } from './pob-workspace'
import { clearGraphicsHover, createExchangeGraphics, exchangeGraphics, graphicsCategories, graphicsCompareLimit, graphicsHours, graphicsOptions, graphicsPickerPageSize, graphicsPickerRows, graphicsScales, graphicsSources, graphicsTopMovers, keyGraphicsHover, moveGraphicsHover, selectGraphicsSeries } from './exchange-graphics'
import { evaluateBulkBag, formatTriRate, isTradeCurrency, lookupCurrencyValuation, type PriceHistoryWindow } from './market-valuation'
import { snapshotTime } from './item-insight-lines'
import { currencyKey } from './currency-catalog'
import { decodePreferences, effectiveEconomySource, intel, isCategory, isStale, itemQuantity, preferences, priceLookup, readPreferences, replacePreferences, savePreferences, togglePinnedCurrency } from './intelligence'
import { applyOps, applyScenario, applyWorkbenchCandidateToDraft, compareCharacter, compareSavedBuild, compareSelfSnapshot, createCharacter, currentPlannerReport, deleteBuild, deleteBuildVersion, discardBuild, duplicateBuild, enrichItem, ensureLibrary, importFromPobFile, importOrUpdateText, invalidateItem, loadEconomy, priceBuild, quarantineCorruptDraft, readCharacter, recoverDamagedMeta, refreshItemPrice, renameBuild, resolveDraftApplyTarget, restoreBuildVersion, resyncCurrentBuild, runPob, saveBuild, saveBuildVersion, saveVariant, scanLocalPobBuilds, simulateCharacter, stepHistory, syncFromAccount, syncGoalCandidatesPreview, syncWorkbenchBuildPreview } from './intelligence-actions'
import { baseScopeKey, buildDraftApplyConfirm, rememberWorkbenchSlot, removeShortlist, resolveWorkbenchSlot, setShortlistPrice, summarizeBuildGearImpact, upsertShortlist, workbenchBuild } from './workbench-build'
import { mergedDecisionCandidates, resolveWorkbenchDecisionContext } from './workbench-decision'
import { findOrphanedGoals, findSavedCandidate, findUpgradeGoal, formatBuildTargets, formatGoalRequirements, readUpgradeGoals, reconnectUpgradeGoal, removeCandidateFromGoal, removeUpgradeGoal, replaceUpgradeGoals, saveCandidateToGoal, saveUpgradeGoals, UPGRADE_REQUIREMENT_META, updateSavedCandidatePrice, upgradeGoalsStore, upsertUpgradeGoal, type UpgradeGoal, type UpgradeRequirement } from './upgrade-goal'
import { plannerApi } from './planner/api'
import { detectImportFormat, importFormatLabel, isPlannerReport, planner } from './planner/store'
import { plannerSettings, savePlannerSettings, type PlannerSettings } from './planner/settings'
import { economyConversion, economyQuoteOptions, itemIntelligence } from './intelligence-view'
import { guardrailStats, type Guardrails } from './upgrade'
import { notify } from './toast'
import { account, accountAction, readAccountStatus, saveAccountConfig } from './account'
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
import { analyzeDesk, draftProblem, newDesk, pinDeskEstimate, reusePinnedDeskSettings, type DeskState } from './price-desk'
import { sellerTradeUrl } from './price-check'
import { formatFilterCountLabel, matchingMode, renderListingModsDrawer, renderPriceCheckPanel, syncFilterScopeButtons, type PriceCheckViewModel } from './price-check-view'
import { applyPriceCraftPreviewControl, runPriceCraftPreviewSearch, syncCraftPreviewRequest } from './price-craft-preview-view'
import { adjustPriceBound, canOpenItemPriceCheck, clearPriceBound, readBulkStockEdit } from './price-check-options'
import { accountPage, accountPanel } from './account-view'
import { currencyLabel } from './currency-view'
import { directory, directoryName, directoryPair, loadDirectoryFacts, selectCurrencyGroup, stackValue, updateDirectory } from './currency-directory'
import { calculationRows, choosePobCalcCategory, choosePobTab, compareView, currentPobReport, gemOptions, plannerBarHtml, plannerErrorHtml, plannerPanelHtml, plannerSidebarHtml, plannerTabs, plannerTabsHtml, pobTabKeys, pobView, resetPobView, settingEditor, settingResults } from './pob-view'
import type { CalcMode, PlannerOp, PlannerReport } from './planner/api'
import {
  activeGemFilters, activeGems, bestDpsMetricForGroup, bulkGemOps, clearSkillsTransientState, collectEquippedBuffKeys, gemMaxTargetLevel, gemMetrics, gemRank,
  gemSupportsLevel, gemSupportsQuality, invalidateSupportRank, isGemMaxable, isGemMaxed, matchingGems, rankFresh, rankRequestKey,
  resolveSupportPickerGroup, skillsState, validGemNumbers, type GemColorFilter, type GemFilter,
} from './planner/skills-model'
import { activeOptions, activePickerRows, jumpResultsHtml, newGroupHeadHtml, rankSupports, skillsResultsHtml, supportRows } from './planner/skills'
import { anointRows, craftAffixRowsHtml, craftPreviewHtml, craftRollValueHtml, craftSpecFor, craftSwapHtml, dollCaption, itemsSide, pasteCompareBody, stashList, uniqueRows } from './planner/items'
import { configRowsHtml } from './planner/config'
import { plannerCommands, shortcutSheetHtml } from './planner/commands'
import { compareState, comparedNodeIds, resolveComparisonOrientation } from './planner/compare-model'
import { notesDirty, notesPreviewHtml, notesState, notesStatusHtml } from './planner/notes'
import { breakdownHtml, calcsGridHtml } from './planner/calcs'
import { clearHoverTooltipCache, equippedItemTooltipText, installHoverTooltips, plannerItemTooltipText } from './planner/hover-tooltip'
import { calcsCache, calcsState, groupKey, keepBaseline, setBaseline, viewKey } from './planner/calcs-model'
import { configState, parseSetting, settingChanged, settingText } from './planner/config-model'
import { anointMatches, bestTier, craftState, defaultCraftTypeForSlot, defaultSelectedItemId, findTier, firstFittingSlot, formatCraftRoll, itemsCache, itemsState, seriesChoices, stripWeaponSetSlotSuffix, withItemClass, type CraftModTag, type StashFilter, type StashSort, type UniqueCategoryFilter } from './planner/items-model'
import { poe2dbItemReference, resolveCopiedNinjaCurrencyUrl, resolveNinjaCurrencyUrl } from './references'
import { fitTree, focusTreeNode, measureNodePower, mountPlannerTree, redrawTree, setPowerMetric, syncPlannerTree, zoomTree } from './planner/tree-canvas'
import { power, TREE_QUICK_FILTERS, treeState, type PowerFilter, type PowerSort } from './planner/tree-model'
import { panPobTree, passiveResults, resetPobTreeCamera, treeMap, treeView, zoomPobTree } from './pob-tree'
import { affixPoolRows, browseDatabase, catalogVisual, database, databaseDetails, databasePage, loadAffixPool, selectDatabaseEntry } from './database-view'
import { activeMapRiskIds, atlasPage, atlasRisk, atlasView } from './atlas-view'
import { applyAtlasStashBuilder, atlasStashBuilderResult } from './atlas-stash-builder'
import { atlasMilestone, atlasRoutes } from './atlas'
import { buildStashRegex, isMapItem, mapRiskRules } from './map-risk'
import { activeCraft, addCraftBudget, addCraftMaterial, applyCraftTemplate, clearCraftMaterials, craftLibrary, craftMaterialMatches, craftPage, craftSummaryText, createMaterialsOnlyBudget, craftTotals, craftView, deleteCraftBudget, openLinkedCraftBudget, openQuickCraftBudget, quickAddCraftMaterial, removeCraftMaterial, replaceCraftLibrary, runCraftDecisionForm, saveCraftSettings, selectCraftBudget, setCraftMaterial } from './craft-view'
import { craftBudgetSimulatorSeed, isBudgetCurrency } from './craft-budget'
import { craftStudio, craftStudioTabs, renderCraftStudio, selectCraftStudioTab } from './craft-studio'
import { addCraftInventory, CRAFT_INVENTORY_IMPORT_MAX, craftInventoryEntry, craftOfExileInventoryLink, exportCraftInventory, importCraftInventory, removeCraftInventory, renderCraftInventory, renderCraftInventoryList, selectCraftInventory, updateCraftInventoryNote } from './craft-inventory'
import { collectCraftOddsHandoff, rememberCraftOddsDraft, renderCraftOddsCalculator, resetCraftOddsCalculator, runCraftOddsCalculator } from './craft-weighted-odds-view'
import { captureCraftSimulatorDraft, renderCraftSimulator, seedCraftSimulatorStrategyA, setCraftSimulatorProbability, submitCraftSimulator } from './craft-simulator-view'
import './craft-simulator.css'
import './desktop.css'
import { CRAFT_PLAN_FILE_LIMIT, exportSavedCraftPlans, importSavedCraftPlans, removeSavedCraftPlan, renderSavedCraftPlans, saveCraftEmulatorPlan, savedCraftPlan, savedCraftPlanMaterials, savedCraftPlanText, showSavedCraftPlan } from './craft-preview-plans'
import { renderCraftBlessedPreview, submitCraftBlessedPreview } from './craft-blessed-preview'
import { renderCraftSocketPreview, submitCraftSocketPreview } from './craft-item-augmentation'
import { renderCraftChancePreview, submitCraftChancePreview } from './craft-chance-preview'
import { currentCraftEmulatorPreview, dispatchCraftEmulator, loadCraftEmulatorItem, renderCraftEmulator, submitCraftEmulator } from './craft-emulator-view'
import { renderCraftCatalog, loadCraftCatalogInfo, handleCraftCatalogSubmit, handleCraftCatalogAction } from './craft-catalog-view'
import { clearCraftRollPreview, copyCraftRollPreview, craftRerollRanges, craftRollValueNotes, renderCraftRollPreview, submitCraftRollPreview } from './craft-roll-preview'

import { bindCraftBranchGraphHandlers } from './craft-branching-view'
import { rememberCraftRerollWorksheet, renderCraftRerollWorksheet, runCraftRerollWorksheet, seedCraftRerollRanges } from './craft-reroll-view'
import { rememberCraftMeasuredWorksheet, renderCraftMeasuredWorksheet, runCraftMeasuredWorksheet } from './craft-measured-view'
import { renderCraftSourceEvidence } from './craft-source-evidence'

const root = document.querySelector<HTMLDivElement>('#app')!
bindCraftBranchGraphHandlers(root)
const requestedPage = new URLSearchParams(location.search).get('page')
let page: Page = requestedPage === 'exchange' ? 'exchange' : visiblePages.find(link => link.id === requestedPage)?.id ?? 'home'
let overlayText: string | null = null
let overlaySample = false
let previewDirty = false
let overlayTab: OverlayTab = 'item'
let overlayComparisonSlot: BaselineSlot | undefined
let overlayCurrencyQuery = ''
let overlayCurrencySelected = ''
let overlayCurrencyQty = 1
let overlayConvertFrom = ''
let overlayConvertTo = ''
let previewConverterMenu: NonNullable<OverlayCurrencyState['convMenuOpen']> = ''
let previewRecentCurrencies: string[] = []
let overlayChartWindow: PriceHistoryWindow = 7
let overlayQuickBag: OverlayQuickBagState = { open: false, items: [] }
let overlayTradeTune: OverlayTradeTuneState = { open: false, options: {} }
let overlayFieldFilter: OverlayFieldFilter = 'all'
let overlayFieldShowAll = false
let overlayBuildFilter: OverlayBuildFilter = 'All'
let cacheChecked = false
let currentSaveShortcut = false
let restoringBackup = false
let watchId: number | null = null
let pendingLog: GameBatch[] | undefined
const pendingLogStatuses = new Map<number, LogStatusUpdate>()
let suppressTreeClick = false
let uniquePickSerial = 0
let exportingPob = false
let pricingBuild = false
let changingLog = false

let wbPcSerial = 0
let wbPcLeaguePinned = false
let overlayBundleSerial = 0
let calcsBreakdownSerial = 0
let wbPcDraft: PriceCheckDraft | undefined
let wbPcResult: CheckedPage | null | undefined
let wbPcDesk: DeskState = newDesk()
let wbPcLoading = false
let wbPcLoadingMore = false
let wbPcError = ''
let wbPcDirty = false
let wbPcFiltersOpen = true
let wbPcOnlyActive = false
let wbPcExpandedId = ''
let wbTradeLeagues: TradeLeague[] = []
let wbTradeLeaguesPromise: Promise<void> | undefined
let wbCooldownUntil = 0
let wbCooldownTimer: number | undefined

function resolveWbTradeLeague(): string {
  const pref = preferences.league.trim()
  if (pref && (!wbTradeLeagues.length || wbTradeLeagues.some(l => l.id === pref))) return pref
  const active = activeEconomyLeague().trim()
  if (active && (!wbTradeLeagues.length || wbTradeLeagues.some(l => l.id === active))) return active
  return wbTradeLeagues[0]?.id || pref || active || 'Standard'
}

function wbCooldownRemainingSecs(): number {
  if (wbCooldownUntil <= Date.now()) return 0
  return Math.max(1, Math.ceil((wbCooldownUntil - Date.now()) / 1000))
}

function scheduleWbCooldownTick(secs: number) {
  if (secs <= 0) return
  wbCooldownUntil = Math.max(wbCooldownUntil, Date.now() + secs * 1000)
  if (wbCooldownTimer !== undefined) return
  wbCooldownTimer = window.setInterval(() => {
    const left = wbCooldownRemainingSecs()
    const el = document.querySelector<HTMLElement>('[data-pc-cooldown-text]')
    if (left > 0 && el) {
      el.textContent = left + 's'
      return
    }
    const ae = document.activeElement
    const editingPc = ae instanceof HTMLInputElement && ae.dataset.pcPrefix === 'wb-pc'
    if (left <= 0) {
      window.clearInterval(wbCooldownTimer)
      wbCooldownTimer = undefined
      if (!editingPc) {
        refreshWbPriceCheckDom()
      } else {
        const feedback = document.querySelector<HTMLElement>('#wb-price-check-host .pc-feedback .pc-banner.is-warn')
        feedback?.remove()
        const host = document.getElementById('wb-price-check-host')
        host?.addEventListener('focusout', () => {
          window.setTimeout(() => {
            if (wbCooldownRemainingSecs() <= 0) refreshWbPriceCheckDom()
          }, 0)
        }, { once: true })
      }
      return
    }
    if (!editingPc) refreshWbPriceCheckDom()
  }, 1000)
}

function stopWbPriceCheck() {
  wbPcSerial++
  wbPcLoading = false
  wbPcLoadingMore = false
  wbPcError = ''
}

function invalidateWbPriceCheck() {
  stopWbPriceCheck()
  wbPcLeaguePinned = false
  wbPcDraft = undefined
  wbPcResult = undefined
  wbPcDesk = newDesk()
  wbPcDirty = false
  wbPcOnlyActive = false
  wbPcExpandedId = ''
}
function ensureWbPriceCheckDraft(item: Item | undefined): PriceCheckDraft | undefined {
  if (!item || !canOpenItemPriceCheck(item)) {
    if (wbPcDraft || wbPcLoading || wbPcLoadingMore) stopWbPriceCheck()
    wbPcDraft = undefined
    wbPcResult = undefined
    wbPcDesk = newDesk()
    wbPcLeaguePinned = false
    return undefined
  }
  if (wbPcDraft?.itemKey !== item.raw) {
    stopWbPriceCheck()
    wbPcLeaguePinned = false
    wbPcDraft = buildPriceCheckDraft(item, resolveWbTradeLeague())
    wbPcResult = undefined
    wbPcDesk = newDesk()
    wbPcDirty = false
    wbPcOnlyActive = false
    wbPcExpandedId = ''
  }
  return wbPcDraft
}

function buildWbPriceCheckVm(item: Item | undefined): PriceCheckViewModel | undefined {
  const draft = ensureWbPriceCheckDraft(item)
  if (!draft) return undefined
  return {
    prefix: 'wb-pc',
    mode: 'full',
    draft,
    result: wbPcResult,
    desk: wbPcDesk,
    resultDraft: wbPcResult?.draft,
    leagues: wbTradeLeagues,
    loading: wbPcLoading,
    loadingMore: wbPcLoadingMore,
    error: wbPcError,
    dirty: wbPcDirty,
    filtersOpen: wbPcFiltersOpen,
    onlyActive: wbPcOnlyActive,
    expandedListingId: wbPcExpandedId || undefined,
    cooldownRemainingSecs: wbCooldownRemainingSecs(),
    desktop,
    hasActiveSession: Boolean(state.session && !state.session.finishedAt),
    bundle: previewOverlayBundle(),
    defaultCurrency: preferences.defaultCurrency,
  }
}

function refreshWbPriceCheckDom() {
  if (page !== 'exchange' || view.exchangeTab !== 'price-check') return
  const runBtn = document.querySelector<HTMLButtonElement>('button[data-action="wb-pc-run"]')
  if (runBtn) {
    runBtn.disabled = wbPcLoading || wbPcLoadingMore
    runBtn.innerHTML = icon('search', 15) + (wbPcLoading ? 'Checking…' : 'Price Check')
  }
  const host = document.getElementById('wb-price-check-host')
  if (!host) return
  const snap = captureUiState(host)
  const vm = buildWbPriceCheckVm(safeItem(state.inspected))
  host.innerHTML = vm ? renderPriceCheckPanel(vm) : ''
  restoreUiState(host, snap, false)
}

function syncWbDraftChanged() {
  if (!wbPcDraft) return
  const host = document.getElementById('wb-price-check-host')
  if (!host) return
  const validation = host.querySelector<HTMLElement>('.desk-validation')
  if (validation) validation.textContent = draftProblem(wbPcDraft)
  const undo = host.querySelector<HTMLButtonElement>('[data-action="wb-pc-revert"]')
  if (undo) undo.disabled = !wbPcResult || wbPcLoading || wbPcLoadingMore
  const compiled = compilePriceCheckQuery(wbPcDraft)
  const modeEl = host.querySelector<HTMLElement>('.match-mode')
  if (modeEl) modeEl.textContent = matchingMode(wbPcDraft)
  const filterBtn = host.querySelector<HTMLButtonElement>('[data-action="wb-pc-filters"]')
  if (filterBtn) filterBtn.innerHTML = icon('settings', 16) + 'Filters (' + compiled.activeFilterCount + ')'
  const countEl = host.querySelector<HTMLElement>('[data-pc-active-count]')
  if (countEl) {
    countEl.textContent = formatFilterCountLabel(compiled, true)
  }
  syncFilterScopeButtons(host, wbPcDraft, compiled)
  syncCraftPreviewRequest(host, wbPcDraft, 'wb-pc', previewOverlayBundle(), preferences.defaultCurrency,
    desktop && !wbPcLoading && !wbPcLoadingMore && wbCooldownRemainingSecs() === 0)
  const searchBtns = host.querySelectorAll<HTMLButtonElement>('[data-action="wb-pc-refresh"], [data-action="wb-pc-run"]')
  searchBtns.forEach(searchBtn => {
    searchBtn.classList.add('is-accent-glow')
    if (wbPcResult && !wbPcLoading && searchBtn.lastChild?.nodeType === Node.TEXT_NODE) searchBtn.lastChild.textContent = 'Search Updated'
  })
  host.querySelector('.pc-relax-row')?.remove()
}

function resetBuildCaches(keepTab = false) {
  const prevTab = pobView.tab
  hoverTooltipReport = undefined
  clearHoverTooltipCache()
  clearSkillsTransientState()
  inFlightRank = undefined
  resetPobView()
  if (keepTab) pobView.tab = prevTab
  calcsState.view = {}
  calcsState.open = undefined
  calcsState.query = ''
  calcsState.toggled.clear()
  calcsCache.report = undefined
  calcsCache.data = undefined
  calcsCache.failed = undefined
  calcsCache.serial++
  calcsBreakdownSerial++
  clearTimeout(craftRollTimer)
  craftRangePointer = undefined
  craftState.serial++
  craftState.pending = false
  craftState.result = undefined
  craftState.error = ''
  craftState.sourceName = ''
  craftState.unmatched = []
  craftState.type = ''
  craftState.spec = {
    base: '',
    rarity: 'RARE',
    ilvl: 84,
    quality: 20,
    catalyst: 0,
    catalyst_quality: 20,
    corrupted: false,
    name: 'New Item',
    prefixes: [{ id: '', range: 0.5 }, { id: '', range: 0.5 }, { id: '', range: 0.5 }],
    suffixes: [{ id: '', range: 0.5 }, { id: '', range: 0.5 }, { id: '', range: 0.5 }],
  }
  craftState.modQuery = ''
  craftState.modTag = 'all'
  skillsState.rankSerial++
  notesState.report = undefined
  notesState.loading = false
  notesState.build = ''
  notesState.text = ''
  notesState.saved = ''
  notesState.failed = ''
  itemsState.editing = 0
  itemsState.paste = ''
  itemsState.pasteSlot = ''
  itemsState.selected = 0
  itemsState.slot = ''
  itemsState.panel = 'inspect'
  itemsState.anointQuery = ''
  itemsState.anointOpen = false
  itemsCache.info = undefined
  itemsCache.runes = undefined
  itemsCache.swap = undefined
  itemsCache.draftSwap = undefined
  itemsCache.anoints = undefined
  itemsCache.anointRank = undefined
  itemsCache.unique = undefined
  treeState.selectedNode = undefined
  treeState.compare = undefined
  treeState.allocMode = 0
  treeState.query = ''
  treeState.quickFilter = ''
  treeState.matchCursor = -1
  treeState.restoreInspectorFocus = false
  power.report = undefined
  power.rows = []
  compareState.code = ''
  compareState.diffsOnly = false
  workbenchBuild.results.clear()
}

function ensureWbTradeLeagues(): Promise<void> {
  if (!desktop || wbTradeLeagues.length) return Promise.resolve()
  if (wbTradeLeaguesPromise) return wbTradeLeaguesPromise
  wbTradeLeaguesPromise = native.tradeLeagues()
    .then(list => {
      if (Array.isArray(list) && list.length) {
        wbTradeLeagues = list
        if (wbPcDraft && !wbPcLoading && !wbPcLeaguePinned && wbPcResult === undefined && wbPcDraft.league === 'Standard') {
          wbPcDraft = { ...wbPcDraft, league: resolveWbTradeLeague() }
        }
        refreshWbPriceCheckDom()
      }
    })
    .catch(() => undefined)
    .finally(() => { wbTradeLeaguesPromise = undefined })
  return wbTradeLeaguesPromise
}

async function runWbPriceCheck(force = false) {
  if (!desktop) return
  const item = safeItem(state.inspected)
  let draft = ensureWbPriceCheckDraft(item)
  if (!draft || wbPcLoading || wbPcLoadingMore) return
  if (wbCooldownRemainingSecs() > 0) {
    refreshWbPriceCheckDom()
    return
  }
  const problem = draftProblem(draft)
  if (problem) return notify(problem)
  const serial = ++wbPcSerial
  const itemRaw = item!.raw
  wbPcLoading = true
  wbPcLoadingMore = false
  wbPcError = ''
  refreshWbPriceCheckDom()
  if (!wbTradeLeagues.length && !wbPcLeaguePinned && !preferences.league.trim() && draft.league === 'Standard') {
    await Promise.race([ensureWbTradeLeagues(), new Promise<void>(resolve => window.setTimeout(resolve, 1000))])
    if (serial !== wbPcSerial || state.inspected !== itemRaw || !wbPcDraft) return
    if (wbTradeLeagues.length && !wbPcLeaguePinned && !wbPcResult && wbPcDraft.league === 'Standard') {
      wbPcDraft = { ...wbPcDraft, league: resolveWbTradeLeague() }
    }
    draft = wbPcDraft
    const recheck = draftProblem(draft)
    if (recheck) {
      wbPcLoading = false
      refreshWbPriceCheckDom()
      notify(recheck)
      return
    }
  }
  try {
    const { result: res, submitted, warning } = await searchMarket(draft, native.tradePriceCheck, force || wbPcDirty,
      () => serial === wbPcSerial && state.inspected === itemRaw &&
        wbPcDraft === draft && !wbPcDirty && !wbPcResult,
      { rates: previewOverlayBundle(), currency: preferences.defaultCurrency })
    if (serial !== wbPcSerial || state.inspected !== itemRaw) return
    wbPcLoading = false
    if (res.rate_limited_secs && res.rate_limited_secs > 0) {
      if (wbPcResult?.listings.length) wbPcResult = { ...wbPcResult, retainedAfterRefresh: 'rate-limited' }
      scheduleWbCooldownTick(res.rate_limited_secs)
    } else {
      if (wbPcResult && retainsTradeDetails(wbPcResult, res, submitted)) {
        wbPcResult = { ...wbPcResult, retainedAfterRefresh: 'missing-details' }
        if (res.rate_limit.cooldown_secs > 0) scheduleWbCooldownTick(res.rate_limit.cooldown_secs)
        throw new Error(retainedTradeDetailsMessage)
      }
      wbPcError = warning
      if (wbPcDraft === draft) wbPcDraft = submitted
      wbPcResult = { ...res, draft: submitted }
      wbPcDesk = { ...wbPcDesk, excluded: [] }
      wbPcExpandedId = ''
      wbPcDirty = wbPcDraft !== submitted
    }
    if (res.rate_limit.cooldown_secs > 0) scheduleWbCooldownTick(res.rate_limit.cooldown_secs)
  } catch (error) {
    if (serial !== wbPcSerial || state.inspected !== itemRaw) return
    wbPcLoading = false
    wbPcError = error instanceof Error ? error.message : String(error)
    if (wbPcResult?.listings.length && wbPcError !== retainedTradeDetailsMessage) {
      wbPcResult = { ...wbPcResult, retainedAfterRefresh: 'request-failed' }
    }
  }
  refreshWbPriceCheckDom()
}

async function loadMoreWbListings() {
  if (!desktop || !wbPcResult || !wbPcResult.more_ids.length || wbPcLoading || wbPcLoadingMore) return
  if (wbCooldownRemainingSecs() > 0) {
    refreshWbPriceCheckDom()
    return
  }
  const serial = wbPcSerial
  const itemRaw = wbPcDraft?.itemKey
  const batch = wbPcResult.more_ids.slice(0, 10)
  wbPcLoadingMore = true
  refreshWbPriceCheckDom()
  try {
    const more = await native.tradeFetchMore(wbPcResult.league, wbPcResult.query_id, batch)
    if (serial !== wbPcSerial || !itemRaw || state.inspected !== itemRaw || wbPcDraft?.itemKey !== itemRaw) return
    wbPcLoadingMore = false
    if (more.rate_limited_secs && more.rate_limited_secs > 0) {
      scheduleWbCooldownTick(more.rate_limited_secs)
    } else if (wbPcResult) {
      wbPcResult = appendTradeListings(wbPcResult, batch, more)
      if (wbPcResult.emptyBatchRetry) notify(emptyTradeBatchMessage)
      if (more.rate_limit.cooldown_secs > 0) scheduleWbCooldownTick(more.rate_limit.cooldown_secs)
    }
  } catch (error) {
    if (serial !== wbPcSerial || !itemRaw || state.inspected !== itemRaw) return
    wbPcLoadingMore = false
    notify(error instanceof Error ? error.message : String(error))
  }
  refreshWbPriceCheckDom()
}

function previewOverlayBundle(): OverlayMarketData {
  return {
    market: view.market ?? null,
    snapshots: activeEconomySnapshots(),
    league: activeEconomyLeague(),
    loading: false,
  }
}

function announceGuideStatus(message: string) {
  const live = document.getElementById('guide-live-status')
  if (live) live.textContent = message
}

function refreshGuidesInPlace(preferTopMatch = false) {
  const entries = filteredGuides()
  const prevId = view.guide?.id
  if (preferTopMatch || !view.guide || !entries.some(entry => entry.id === view.guide?.id)) {
    view.guide = entries[0]
  }
  setHtml('guide-list', guideList(entries))
  if (preferTopMatch) {
    const list = document.getElementById('guide-list')
    if (list) list.scrollTop = 0
  }
  const count = document.getElementById('guide-result-count')
  if (count) count.textContent = guideCountText(entries)
  setHtml('guide-detail-host', guideDetailHtml(entries))
  if (view.guide?.id !== prevId) {
    const detailHost = document.getElementById('guide-detail-host')
    if (detailHost) detailHost.scrollTop = 0
  }
  const clearBtn = document.querySelector<HTMLButtonElement>('[data-action="guide-clear-search"]')
  const hasQuery = Boolean(view.guideQuery.trim())
  if (hasQuery && !clearBtn) {
    document.querySelector('.guide-search-row')?.insertAdjacentHTML('beforeend',
      '<button type="button" class="icon-button" data-action="guide-clear-search" aria-label="Clear search" title="Clear search">' + icon('close', 15) + '</button>')
  } else if (!hasQuery && clearBtn) {
    clearBtn.remove()
  }
}

function scrollGuideRowIntoView(id: string) {
  const list = document.getElementById('guide-list')
  const row = list?.querySelector<HTMLElement>('[data-guide="' + CSS.escape(id) + '"]')
  if (!list || !row) return
  const top = row.offsetTop
  const bottom = top + row.offsetHeight
  if (top < list.scrollTop) list.scrollTop = top
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, bottom - list.clientHeight)
}

function patchFieldGuideInPlace(opts?: { ensureSelectedVisible?: boolean; focusTarget?: 'detail-check' | 'selected-row' | 'empty-action' }) {
  const entries = filteredGuides()
  if (!view.guide || !entries.some(entry => entry.id === view.guide?.id)) {
    view.guide = entries[0]
  }
  const headerHost = document.getElementById('guide-header-host')
  const listEl = document.getElementById('guide-list')
  const detailHost = document.getElementById('guide-detail-host')
  if (!headerHost || !listEl || !detailHost) {
    render(false)
    return
  }
  const charMenuOpen = Boolean(headerHost.querySelector('.guide-char-menu[open]'))
  const listScrollTop = listEl.scrollTop
  const detailScrollTop = detailHost.scrollTop
  const headerFocus = captureUiState(headerHost)
  headerHost.innerHTML = guideHeaderBar()
  if (charMenuOpen) headerHost.querySelector('.guide-char-menu')?.setAttribute('open', '')
  restoreUiState(headerHost, headerFocus)

  const listFocus = !opts?.focusTarget && document.activeElement instanceof HTMLElement && listEl.contains(document.activeElement)
    ? captureUiState(listEl) : undefined
  const detailFocus = !opts?.focusTarget && document.activeElement instanceof HTMLElement && detailHost.contains(document.activeElement)
    ? captureUiState(detailHost) : undefined

  setHtml('guide-list', guideList(entries))
  const count = document.getElementById('guide-result-count')
  if (count) count.textContent = guideCountText(entries)
  setHtml('guide-detail-host', guideDetailHtml(entries))

  const clearBtn = document.querySelector<HTMLButtonElement>('[data-action="guide-clear-search"]')
  const hasQuery = Boolean(view.guideQuery.trim())
  if (hasQuery && !clearBtn) {
    document.querySelector('.guide-search-row')?.insertAdjacentHTML('beforeend',
      '<button type="button" class="icon-button" data-action="guide-clear-search" aria-label="Clear search" title="Clear search">' + icon('close', 15) + '</button>')
  } else if (!hasQuery && clearBtn) {
    clearBtn.remove()
  }

  const nextList = document.getElementById('guide-list')
  const nextDetail = document.getElementById('guide-detail-host')
  if (nextList) nextList.scrollTop = listScrollTop
  if (nextDetail) nextDetail.scrollTop = detailScrollTop
  if (listFocus && nextList) restoreUiState(nextList, listFocus, false)
  if (detailFocus && nextDetail) restoreUiState(nextDetail, detailFocus, false)
  if (opts?.ensureSelectedVisible && view.guide) scrollGuideRowIntoView(view.guide.id)

  if (opts?.focusTarget === 'detail-check' && view.guide) {
    const toggle = document.querySelector<HTMLElement>('[data-action="guide-check:' + CSS.escape(view.guide.id) + '"]')
    ;(toggle ?? document.getElementById('guide-detail-heading'))?.focus({ preventScroll: true })
  } else if (opts?.focusTarget === 'selected-row' && view.guide) {
    nextList?.querySelector<HTMLElement>('[data-guide="' + CSS.escape(view.guide.id) + '"]')?.focus({ preventScroll: true })
  } else if (opts?.focusTarget === 'empty-action') {
    nextDetail?.querySelector<HTMLElement>('[data-action="guide-scope:all"], [data-action="guide-reset-filters"], [data-action="guide-undo"]')?.focus({ preventScroll: true })
  }
}

function undoGuideClaim() {
  const undo = view.guideUndo
  const campaign = activeCampaign(state)
  if (!undo || undo.campaignId !== campaign.id) return
  const entry = guides.find(guide => guide.id === undo.id && isTrackedReward(guide))
  if (!entry) return
  if (campaign.checked.includes(undo.id) !== undo.claimed) {
    view.guideUndo = undefined
    return
  }
  campaign.checked = toggleEntry(campaign.checked, undo.id)
  if (view.guideScope !== 'all' && !filteredGuides().some(guide => guide.id === entry.id)) {
    view.guideScope = 'all'
  }
  view.guide = entry
  view.guideUndo = undefined
  if (!persist()) return
  patchFieldGuideInPlace({ ensureSelectedVisible: true, focusTarget: 'detail-check' })
  const msg = (undo.claimed ? 'Undid claim for ' : 'Restored ') + entry.name + '. ' + formatRewardProgress(campaign.checked) + '.'
  announceGuideStatus(msg)
  notify(msg, true)
}

function selectGuideRow(id: string, focusRow = false) {
  const picked = guides.find(entry => entry.id === id)
  if (!picked) return
  view.guide = picked
  const entries = filteredGuides()
  if (!entries.some(entry => entry.id === id)) {
    view.guideGroup = 'All'
    view.guideScope = 'all'
    view.guideQuery = ''
    render(false)
    if (focusRow) {
      root.querySelector<HTMLButtonElement>('#guide-list [data-guide="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true })
    }
    return
  }
  const rows = [...document.querySelectorAll<HTMLButtonElement>('#guide-list [data-guide]')]
  for (const row of rows) {
    const active = row.dataset.guide === id
    row.classList.toggle('selected', active)
    row.setAttribute('aria-pressed', String(active))
    row.setAttribute('tabindex', active ? '0' : '-1')
  }
  document.querySelectorAll<HTMLElement>('#guide-area-chip [data-guide]').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.guide === id)
  })
  const detailHost = document.getElementById('guide-detail-host')
  setHtml('guide-detail-host', guideDetailHtml(entries))
  if (detailHost) detailHost.scrollTop = 0
  if (focusRow) {
    document.querySelector<HTMLButtonElement>('#guide-list [data-guide="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true })
  }
}

function toggleGuideClaim(targetId: string) {
  const entry = guides.find(guide => guide.id === targetId && isTrackedReward(guide))
  if (!entry) return
  const campaign = activeCampaign(state)
  const wasClaimed = campaign.checked.includes(targetId)
  const entriesBefore = filteredGuides()
  const idxBefore = entriesBefore.findIndex(item => item.id === targetId)
  campaign.checked = toggleEntry(campaign.checked, targetId)
  const nowClaimed = !wasClaimed
  view.guideUndo = {
    id: entry.id,
    name: entry.name,
    campaignId: campaign.id,
    campaignName: campaign.name,
    claimed: nowClaimed,
  }
  const removedFromUnclaimed = view.guideScope === 'unclaimed' && nowClaimed
  if (removedFromUnclaimed) {
    view.guide = entriesBefore[idxBefore + 1] ?? entriesBefore[idxBefore - 1]
  } else {
    view.guide = entry
  }
  if (!persist()) return
  patchFieldGuideInPlace({
    ensureSelectedVisible: removedFromUnclaimed && Boolean(view.guide),
    focusTarget: removedFromUnclaimed ? (view.guide ? 'selected-row' : 'empty-action') : 'detail-check',
  })
  const prog = formatRewardProgress(campaign.checked)
  const msg = (nowClaimed ? 'Marked ' + (entry.reward ?? entry.name) + ' claimed for ' : 'Marked ' + (entry.reward ?? entry.name) + ' unclaimed for ') +
    campaign.name + '. ' + prog + '.'
  announceGuideStatus(msg)
  notify(msg, { success: true, actionLabel: 'Undo', onAction: undoGuideClaim, durationMs: 8000 })
}

function renderPreviewDialog() {
  if (overlayTab !== 'currency') previewConverterMenu = ''
  const fieldQuery = document.querySelector<HTMLInputElement>('#preview-dialog #overlay-field-query')?.value ?? ''
  return overlayBody(overlayText, overlayTab, view.zone, state, undefined, overlayComparisonSlot, null, overlayCurrencyQuery, fieldQuery, {
    query: overlayCurrencyQuery,
    selected: overlayCurrencySelected,
    quantity: overlayCurrencyQty,
    defaultCurrency: preferences.defaultCurrency,
    pinnedCurrencies: preferences.pinnedCurrencies,
    recentCurrencies: previewRecentCurrencies,
    convertFrom: overlayConvertFrom,
    convertTo: overlayConvertTo,
    convMenuOpen: previewConverterMenu,
    bundle: previewOverlayBundle(),
    showExternal: true,
    chartWindow: overlayChartWindow,
    quickBag: overlayQuickBag,
    tradeTune: overlayTradeTune,
    fieldFilter: overlayFieldFilter,
    fieldShowAll: overlayFieldShowAll,
    buildFilter: overlayBuildFilter,
    showPin: false,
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
      overlayConvertFrom,
      previewConverterMenu,
    )
  }
}

function closePreviewConverterMenu() {
  previewConverterMenu = ''
  hideOverlayConverterMenu(root)
}

function refreshPreviewMarketTools(dialog: HTMLDialogElement) {
  const parsed = overlayText ? safeItem(overlayText) : undefined
  const host = dialog.querySelector('#overlay-market-tools')
  if (host && parsed) host.innerHTML = overlayMarketTools(parsed, undefined, overlayTradeTune)
}

function announceEconomyLookup(prefix = '') {
  const live = document.getElementById('economy-lookup-live')
  if (!live) return
  const result = document.querySelector('#economy-lookup-card .eco-conv-result')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  const msg = [prefix, result].filter(Boolean).join(' ')
  live.textContent = ''
  if (msg) requestAnimationFrame(() => { const el = document.getElementById('economy-lookup-live'); if (el) el.textContent = msg })
}

function refreshLookupInPlace(refreshContext = false) {
  const panel = document.getElementById('economy-unified-panel')
  if (!panel) return
  const snap = captureUiState(panel)
  const results = panel.querySelector('#economy-lookup-results')
  if (results) results.innerHTML = economyLookupResults()
  const card = panel.querySelector('#economy-lookup-card')
  if (card) card.innerHTML = economyLookupCard()
  if (refreshContext) {
    const context = economyBoardContext()
    const categories = panel.querySelector('#economy-board-categories')
    if (categories) categories.innerHTML = renderEconomyCategories(context)
    const equipment = panel.querySelector('#economy-equipment-controls')
    if (equipment) equipment.innerHTML = renderEquipmentControls(context)
    const health = panel.querySelector('#economy-board-health')
    if (health) health.innerHTML = renderEconomyBoardHealth(context)
  }
  restoreUiState(panel, snap)
}

function applyDefaultLeagueFromBundle(league?: string) {
  if (!league || preferences.league) return
  try {
    const fresh = readPreferences()
    if (fresh.league) return
    fresh.league = league
    replacePreferences(fresh)
    if (!view.league) view.league = league
    updateExchangeContext()
  } catch { /* ignore */ }
}

function applySelectedExchangeLeague(nextLeague: string, refreshView = true) {
  const clean = nextLeague.trim()
  if (!persistPreferences({ league: clean })) return
  view.league = clean
  intel.economy = undefined
  intel.economyError = ''
  intel.priceQuery = ''
  invalidateItem()
  invalidateWbPriceCheck()
  if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
  else choosePair()
  updateExchangeContext()
  if (refreshView) {
    if (page === 'exchange') updateExchange()
    else render()
  }
  void hydrateOverlayBundle(true)
  if (desktop && clean && !preferences.proxy && !activeEconomySnapshots().some(s => s.league === clean)) {
    const source = effectiveEconomySource(preferences.proxy)
    void native.refreshOverlayEconomy(source, clean, false).then(bundle => {
      if (effectiveEconomySource(preferences.proxy) !== source || preferences.league !== clean) return
      intel.overlaySnapshots = bundle.snapshots
      if (bundle.market && !view.market) installMarket(bundle.market)
      if (page === 'exchange' && canRefreshExchange()) updateExchange()
      else if (page === 'home' && canRefresh()) render()
    }).catch(() => undefined)
  }
}

async function hydrateOverlayBundle(refresh = false) {
  if (!desktop) return
  const serial = ++overlayBundleSerial
  const source = effectiveEconomySource(preferences.proxy)
  try {
    const requestedLeague = activeEconomyLeague()
    const bundle = await native.overlayMarketBundle(source, requestedLeague || undefined)
    if (serial !== overlayBundleSerial || effectiveEconomySource(preferences.proxy) !== source ||
        requestedLeague !== activeEconomyLeague()) return
    intel.overlaySnapshots = bundle.snapshots
    applyDefaultLeagueFromBundle(bundle.league)
    if (bundle.market && !view.market) installMarket(bundle.market)
    if (refresh) {
      if (page === 'exchange') {
        const ae = document.activeElement instanceof HTMLElement ? document.activeElement : null
        if (view.exchangeTab === 'price-check') updateItemIntelligence()
        else if (ae?.id === 'economy-lookup-query' || ae?.closest('#economy-lookup-card')) refreshLookupInPlace(true)
        else if (canRefreshExchange()) updateExchange()
      } else if (page === 'home' && canRefresh()) render()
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

function persistPreferences(changes?: Partial<typeof preferences>) {
  try {
    if (changes) replacePreferences({ ...preferences, ...changes })
    else savePreferences()
    return true
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Windows could not save Lumina’s settings.')
    return false
  }
}

interface UiFocusSnap {
  id: string
  focusKey: string
  scrollKey: string
  gem: string
  gemCls: string
  group: string
  groupCls: string
  key: string
  action: string
  guide: string
  atlasStep: string
  nav: string
  name: string
  craftCls: string
  craftKind: string
  craftIndex: string
  selStart: number | null
  selEnd: number | null
  selDir: 'forward' | 'backward' | 'none' | null
}

interface UiStateSnap {
  scrolls: Map<string, { top: number; left: number }>
  details: Map<string, boolean>
  focus?: UiFocusSnap
}

function captureUiState(container: HTMLElement): UiStateSnap {
  const scrolls = new Map<string, { top: number; left: number }>()
  const collectScroll = (el: Element | null) => {
    if (!(el instanceof HTMLElement)) return
    const key = el.dataset.scrollKey
    if (key) scrolls.set(key, { top: el.scrollTop, left: el.scrollLeft })
  }
  collectScroll(container)
  container.querySelectorAll('[data-scroll-key]').forEach(collectScroll)

  const details = new Map<string, boolean>()
  container.querySelectorAll<HTMLDetailsElement>('[data-details-key]').forEach(el => {
    const key = el.dataset.detailsKey
    if (key) details.set(key, el.open)
  })

  const active = document.activeElement instanceof HTMLElement && container.contains(document.activeElement) && !document.activeElement.closest('dialog')
    ? document.activeElement
    : undefined
  let focus: UiFocusSnap | undefined
  if (active) {
    const scrollHost = active.closest<HTMLElement>('[data-scroll-key]')
    const selectable = (active instanceof HTMLInputElement && (active.type === 'text' || active.type === 'search' || active.type === 'url' || active.type === 'tel' || active.type === 'password')) || active instanceof HTMLTextAreaElement
    focus = {
      id: active.id || '',
      focusKey: active.dataset.focusKey || '',
      scrollKey: scrollHost?.dataset.scrollKey || '',
      gem: active.dataset.gem || '',
      gemCls: ['planner-gem-level', 'planner-gem-quality', 'planner-gem-count', 'planner-gem-part', 'planner-gem-enabled', 'planner-gem-swap-trigger', 'planner-gem-active-trigger'].find(cls => active.classList.contains(cls)) || '',
      group: active.dataset.group || '',
      groupCls: ['planner-group-label', 'planner-group-slot'].find(cls => active.classList.contains(cls)) || '',
      key: active.dataset.key || '',
      action: active.dataset.action || '',
      guide: active.dataset.guide || '',
      atlasStep: active.dataset.atlasStep || '',
      nav: active.dataset.nav || '',
      name: active.getAttribute('name') || '',
      craftCls: ['planner-craft-series', 'planner-craft-tier', 'planner-craft-range'].find(cls => active.classList.contains(cls)) || '',
      craftKind: active.dataset.kind || '',
      craftIndex: active.dataset.index || '',
      selStart: selectable ? active.selectionStart : null,
      selEnd: selectable ? active.selectionEnd : null,
      selDir: selectable ? active.selectionDirection : null,
    }
  }
  return { scrolls, details, focus }
}

function restoreUiState(container: HTMLElement, snap: UiStateSnap, resetScroll = false) {
  snap.details.forEach((open, key) => {
    const el = container.querySelector<HTMLDetailsElement>('[data-details-key="' + CSS.escape(key) + '"]')
    if (el) el.open = open
  })

  if (!resetScroll) {
    const applyScroll = (el: Element | null) => {
      if (!(el instanceof HTMLElement)) return
      const key = el.dataset.scrollKey
      const pos = key ? snap.scrolls.get(key) : undefined
      if (pos) {
        el.scrollTop = pos.top
        el.scrollLeft = pos.left
      }
    }
    applyScroll(container)
    container.querySelectorAll('[data-scroll-key]').forEach(applyScroll)
  } else {
    const main = container.querySelector<HTMLElement>('main') ?? (container.matches('main') ? container : null)
    if (main) main.scrollTop = 0
    const navRail = container.querySelector<HTMLElement>('.side-nav')
    const railPos = snap.scrolls.get('nav-sidebar')
    if (navRail && railPos) navRail.scrollTop = railPos.top
  }

  if (resetScroll) {
    const heading = container.querySelector<HTMLElement>('main h1')
    heading?.setAttribute('tabindex', '-1')
    heading?.focus({ preventScroll: true })
    return
  }

  const f = snap.focus
  if (!f) return
  const scope: ParentNode = (f.scrollKey && container.querySelector<HTMLElement>('[data-scroll-key="' + CSS.escape(f.scrollKey) + '"]')) || container
  const findTarget = (rootNode: ParentNode): HTMLElement | null => {
    if (f.id) return document.getElementById(f.id)
    if (f.focusKey) return rootNode.querySelector<HTMLElement>('[data-focus-key="' + CSS.escape(f.focusKey) + '"]')
    if (f.gem) return rootNode.querySelector<HTMLElement>((f.gemCls ? '.' + f.gemCls : '') + '[data-gem="' + CSS.escape(f.gem) + '"]')
    if (f.group) return rootNode.querySelector<HTMLElement>((f.groupCls ? '.' + f.groupCls : '') + '[data-group="' + CSS.escape(f.group) + '"]')
    if (f.key) return rootNode.querySelector<HTMLElement>('.planner-config-input[data-key="' + CSS.escape(f.key) + '"]')
    if (f.craftCls) return rootNode.querySelector<HTMLElement>('.' + f.craftCls + '[data-kind="' + CSS.escape(f.craftKind) + '"][data-index="' + CSS.escape(f.craftIndex) + '"]')
    if (f.action) return rootNode.querySelector<HTMLElement>('[data-action="' + CSS.escape(f.action) + '"]')
    if (f.guide) return rootNode.querySelector<HTMLElement>('[data-guide="' + CSS.escape(f.guide) + '"]')
    if (f.atlasStep) return rootNode.querySelector<HTMLElement>('[data-atlas-step="' + CSS.escape(f.atlasStep) + '"]')
    if (f.nav) return rootNode.querySelector<HTMLElement>('[data-nav="' + CSS.escape(f.nav) + '"]')
    if (f.name) return rootNode.querySelector<HTMLElement>('[name="' + CSS.escape(f.name) + '"]')
    return null
  }
  const target = findTarget(scope) ?? (scope !== container ? findTarget(container) : null)
  if (!target) return
  target.focus({ preventScroll: true })
  if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && f.selStart !== null && f.selEnd !== null) {
    try { target.setSelectionRange(f.selStart, f.selEnd, f.selDir ?? 'none') } catch { /* ignore */ }
  }
}

function render(resetScroll = false) {
  if (page === 'exchange' && !legacyWorkspaces.exchange) { view.exchangeTab = 'price-check'; directory.open = false }
  if (!resetScroll && root.querySelector('#confirm-dialog[open]')) return
  if (resetScroll) root.querySelector<HTMLDialogElement>('#confirm-dialog[open]')?.close()
  // The tree overlay belongs to the comparison it was made from; a new build or comparison drops it.
  if (treeState.compare && (intel.compareBuild?.id !== preferences.character || intel.compareBuild.data !== treeState.compare.source)) treeState.compare = undefined
  const snap = captureUiState(root)
  syncHoverTooltipReport(currentPlannerReport())
  const output = { home, database: databasePage, craft: () => renderCraftStudio({
    budget: () => craftPage(true),
    calculator: () => renderCraftOddsCalculator() + renderCraftRerollWorksheet() + renderCraftMeasuredWorksheet(),
    emulator: () => renderCraftEmulator() + renderCraftRollPreview(currentCraftEmulatorPreview()) + renderCraftChancePreview(currentCraftEmulatorPreview()) + renderCraftSocketPreview(currentCraftEmulatorPreview()) + renderCraftBlessedPreview(currentCraftEmulatorPreview()),
    simulator: renderCraftSimulator,
    catalog: () => renderCraftCatalog() + renderCraftSourceEvidence(),
    inventory: () => renderCraftInventory() + renderSavedCraftPlans(),
  }[craftStudio.tab]), guides: fieldGuide, atlas: atlasPage, builds: legacyWorkspaces.planner ? builds : () => {
      const item = safeItem(state.inspected)
      return pobWorkspace(Boolean(item && canHandOffPobItem(item)))
    },
    exchange: () => exchange(buildWbPriceCheckVm(safeItem(state.inspected)), legacyWorkspaces.exchange), economy: economyWebPage, journal, account: accountPage, settings }[page]()
  lastPobReport = undefined
  lastPobPreview = undefined
  root.innerHTML = frame(page, output)
  mountEconomyWeb(root)
  mountPobWorkspace(root)
  syncBusyProgress(intel.characterBusy)
  if (page === 'exchange' && directory.open) void loadDirectoryFacts()
  if (legacyWorkspaces.planner && page === 'builds' && !pobView.home) {
    if (pobView.tab === 'tree') mountTree()
    if (pobView.tab === 'skills') setTimeout(rankOpenPicker)
    if (pobView.tab === 'gear') setTimeout(loadItemsData)
    if (pobView.tab === 'calculations') setTimeout(loadCalcs)
    if (pobView.tab === 'notes') setTimeout(loadNotes)
  }
  restoreUiState(root, snap, resetScroll)
}

let pendingEconomyExit: (() => void) | undefined
let navigationRevision = 0
let pobPreviewRevision = 0
let currencyCopyRevision = 0
function nav(next: Page, onOpen?: () => void) {
  if ((next === 'atlas' && !legacyWorkspaces.atlas) || (next === 'journal' && !legacyWorkspaces.journal)) return
  const open = () => {
    finishNav(next)
    onOpen?.()
  }
  // A native park can outlast several clicks. Keep the latest destination,
  // including a return to PoE Ninja, and issue only one park request.
  if (pendingEconomyExit) {
    pendingEconomyExit = open
    return
  }
  if (desktop && page === 'economy' && next !== 'economy') {
    pendingEconomyExit = open
    currencyCopyRevision++
    void parkEconomyWeb().then(() => {
      const destination = pendingEconomyExit
      pendingEconomyExit = undefined
      destination?.()
    }, () => {
      pendingEconomyExit = undefined
      notify('Could not put PoE Ninja aside. Try switching again.')
    })
    return
  }
  open()
}
let cancelPobAutoReturn: (() => void) | undefined

function waitForPobAutoReturn(item: string, ticket: string) {
  cancelPobAutoReturn?.()
  if (!ticket) return
  const validUntil = Date.now() + 120_000
  let active = true
  let timer: ReturnType<typeof setTimeout>
  let pending: string | null = null
  const cancel = () => { active = false; clearTimeout(timer); cancelPobAutoReturn = undefined }
  cancelPobAutoReturn = cancel
  const valid = () => active && page === 'builds' && item === state.inspected
  const expire = () => {
    cancel()
    notify(pending
      ? 'The preview return expired. Send the swap results again from PoB2 Items.'
      : 'The preview return expired. Choose Retry item preview to send it again, or Import swap results if you already sent them.')
  }
  const check = async () => {
    if (!valid()) return cancel()
    if (Date.now() >= validUntil) return expire()
    if (document.hidden || root.querySelector('dialog[open]')) {
      timer = setTimeout(check, 750)
      return
    }
    try {
      pending ??= await native.takePobSwapResult(ticket)
      if (!valid()) return
      if (Date.now() >= validUntil) return expire()
      if (pending && !document.hidden && !root.querySelector('dialog[open]')) {
        importPobSwapRows(pending, item)
        cancel()
        view.exchangeTab = 'price-check'
        nav('exchange')
        return
      }
    } catch {
      if (active) {
        cancel()
        notify('Could not bring the swap back automatically. Choose Retry item preview or send the results again and choose Import swap results.')
      }
      return
    }
    timer = setTimeout(check, 750)
  }
  timer = setTimeout(check, 750)
}

function finishNav(next: Page) {
  if (next !== 'builds') cancelPobAutoReturn?.()
  if (next === 'builds' && !legacyWorkspaces.planner) pobView.home = true
  const changed = next !== page
  if (changed) navigationRevision++
  const leavingDialog = Boolean(root.querySelector('dialog[open]'))
  if (legacyWorkspaces.planner && changed && page === 'builds' && notesDirty()) void applyNotes()
  page = next
  if (next === 'craft') craftStudio.tab = 'budget'
  if (page === 'guides' && !view.guide && view.zone) view.guide = guidesForZone(view.zone)[0]
  render(changed || leavingDialog)
  if (next === 'database') browseDatabase()
  if (desktop && next === 'exchange' && view.exchangeTab === 'price-check') {
    ensureWbTradeLeagues()
    void enrichItem(state.inspected, updateItemIntelligence)
    void hydrateOverlayBundle(true)
  }
  if (legacyWorkspaces.planner && desktop && next === 'builds' && (!planner.listed || (preferences.character && !currentPobReport())) && !intel.characterBusy) void runPob(readCharacter, refreshPob)
  if (legacyWorkspaces.planner && desktop && next === 'builds' && (pobView.library || !preferences.characters.length)) loadSyncSources()
  if (desktop && next === 'account') {
    void ensureLibrary().then(updateAccount).catch(() => undefined)
    void readAccountStatus().then(updateAccount).catch(error => {
      account.error = String(error)
      updateAccount()
    })
  }
  if (desktop && next === 'exchange') {
    void hydrateOverlayBundle(true)
    if (changed && !intel.economyBusy) void loadEconomy(false, () => { if (canRefreshExchange()) updateExchange(); void hydrateOverlayBundle(false) })
  }
  if (desktop && next === 'settings' && !intel.catalogInfo) {
    void native.catalogInfo().then(info => {
      intel.catalogInfo = info
      const label = document.getElementById('catalog-source-label')
      if (label) label.textContent = 'Local ExileData catalog · PoE2 ' + info.patch + ' · ' + info.records.toLocaleString() + ' records'
    }).catch(() => undefined)
  }
  if (next === 'home' || next === 'exchange' || next === 'craft') readCachedMarket()
}

let busyProgressTimer = 0
let lastPobReport: PlannerReport | undefined
let lastPobPreview: unknown
let hoverTooltipReport: PlannerReport | undefined

function syncHoverTooltipReport(report: PlannerReport | undefined) {
  if (hoverTooltipReport === report) return
  const ap = skillsState.activePicker
  if (ap) {
    ap.selectedId = ''
    ap.preview = undefined
    ap.loading = false
    ap.error = undefined
  }
  hoverTooltipReport = report
  clearHoverTooltipCache()
}

function plannerHoverItem(key: string) {
  const comparison = /^compare:(left|right):(.+)$/.exec(key)
  const equipped = /^equipped:(.+)$/.exec(key)
  let report = currentPobReport()
  if (!report) return
  if (comparison) {
    const current = currentPlannerReport()
    const { compared, currentName, currentDirty } = compareView()
    if (!current || !compared) return
    const orientation = resolveComparisonOrientation({
      current, currentName, currentDirty, other: compared.data, otherName: compared.name, kind: compared.kind,
    })
    report = comparison[1] === 'left' ? orientation.left : orientation.right
  }
  const encodedSlot = comparison?.[2] ?? equipped?.[1]
  if (encodedSlot) {
    const name = decodeURIComponent(encodedSlot)
    const gear = report.equipment.find(row => row.slot === name)
    if (!gear) return
    if (isPlannerReport(report)) {
      const slot = report.item_slots?.find(row => row.name === name)
      const item = report.items?.find(row => row.id === slot?.item)
      if (item) return { text: plannerItemTooltipText(item), slot: slot?.label ?? name }
    }
    return { text: equippedItemTooltipText(gear), slot: name }
  }
  if (!isPlannerReport(report)) return
  const slot = key.startsWith('slot:') ? report.item_slots.find(row => row.name === key.slice(5)) : undefined
  const id = key.startsWith('item:') ? Number(key.slice(5)) : slot?.item
  const item = report.items.find(row => row.id === id)
  if (item) return { text: plannerItemTooltipText(item), slot: slot?.label ?? item.slots[0] }
}

function syncBusyProgress(busy: boolean) {
  const bar = document.getElementById('pob-engine-progress')
  if (busy) {
    if (!busyProgressTimer) {
      busyProgressTimer = window.setTimeout(() => {
        busyProgressTimer = 0
        const el = document.getElementById('pob-engine-progress')
        if (el && intel.characterBusy) el.hidden = false
      }, 180)
    }
  } else {
    if (busyProgressTimer) {
      clearTimeout(busyProgressTimer)
      busyProgressTimer = 0
    }
    if (bar) bar.hidden = true
  }
}

/**
 * Switches the planner tab without tearing down the outer workstation bar or sidebar.
 */
function switchPobTab(key: string, focusTab: boolean, after?: () => void) {
  if (key === pobView.tab) {
    if (focusTab) document.getElementById('pob-tab-' + key)?.focus()
    after?.()
    return
  }
  const notesPending = pobView.tab === 'notes' && notesDirty() ? applyNotes() : undefined
  const runAfter = () => {
    if (after) after()
    else if (page === 'builds' && pobView.tab === 'compare' && compareState.source === 'last-save' &&
      preferences.character && planner.meta?.id === preferences.character && planner.meta.dirty &&
      !intel.compare && intel.compareBuild?.id !== preferences.character && !intel.characterBusy) {
      void runPob(() => compareSelfSnapshot('saved', undefined, 'Last save'), refreshPob)
    }
  }
  const update = () => {
    choosePobTab(key)
    const studio = root.querySelector<HTMLElement>('.pob-studio.is-workstation')
    if (studio && currentPlannerReport()) refreshPob()
    else render()
    if (focusTab || document.activeElement === document.body) document.getElementById('pob-tab-' + pobView.tab)?.focus({ preventScroll: true })
    if (notesPending) void notesPending.then(runAfter)
    else runAfter()
  }
  const start = (document as Document & {
    startViewTransition?: (callback: () => void) => { ready?: Promise<unknown>; finished?: Promise<unknown> } | undefined
  }).startViewTransition
  if (start && !plannerSettings.performance && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.querySelector('.planner-tabs')) {
    const transition = start.call(document, update)
    void transition?.ready?.catch(() => {})
    void transition?.finished?.catch(() => {})
  } else {
    update()
  }
}

function captureFocusIn(container: HTMLElement) {
  return captureUiState(container)
}

function restoreFocusIn(container: HTMLElement, snap: UiStateSnap) {
  restoreUiState(container, snap, false)
}

/**
 * Patches the Build Planner workstation in place so clicks, passive allocations,
 * and undo/redo never wipe the DOM or flicker the passive tree canvas.
 */
function refreshPob() {
  refreshPobImpl(false)
}

function refreshPobPanel() {
  refreshPobImpl(true)
}

function refreshPobImpl(forcePanel: boolean) {
  syncBusyProgress(intel.characterBusy)
  if (page !== 'builds') return
  const studio = root.querySelector<HTMLElement>('.pob-studio.is-workstation')
  const report = currentPlannerReport()
  syncHoverTooltipReport(report)
  if (pobView.home || !studio || !report) {
    render()
    return
  }
  if (treeState.compare && (intel.compareBuild?.id !== preferences.character || intel.compareBuild.data !== treeState.compare.source)) {
    treeState.compare = undefined
  }
  const barWrap = document.getElementById('planner-bar-wrap')
  const errSlot = document.getElementById('planner-error-slot')
  const sideWrap = document.getElementById('planner-sidebar-wrap')
  const tabsWrap = document.getElementById('planner-tabs-wrap')
  const panel = document.getElementById('pob-panel')
  if (!barWrap || !sideWrap || !tabsWrap || !panel) {
    render()
    return
  }

  const prevTab = panel.dataset.tab || ''
  const previewNow = intel.scenario?.id === preferences.character ? intel.scenario.data : undefined
  const stayingOnTreeBusy = !forcePanel && pobView.tab === 'tree' && prevTab === 'tree' &&
    intel.characterBusy && lastPobReport === report && lastPobPreview === previewNow

  // 1. Top workstation bar (preserve open dropdowns, focus, and avoid rebuilding mid-click on Tree).
  if (stayingOnTreeBusy) {
    barWrap.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>('.planner-bar button, .planner-bar select, .planner-bar input')
      .forEach(el => { el.disabled = true })
  } else {
    const openChar = Boolean(document.getElementById('planner-character')?.hasAttribute('open'))
    const openBuildMenu = Boolean(barWrap.querySelector('.planner-menu:not(#planner-character)')?.hasAttribute('open'))
    const barFocus = captureFocusIn(barWrap)
    barWrap.innerHTML = plannerBarHtml(report)
    if (openChar) document.getElementById('planner-character')?.setAttribute('open', '')
    if (openBuildMenu) barWrap.querySelector('.planner-menu:not(#planner-character)')?.setAttribute('open', '')
    restoreFocusIn(barWrap, barFocus)
  }

  if (errSlot) errSlot.innerHTML = plannerErrorHtml()

  // 2. Stats sidebar (preserve scrollTop; skip rebuilding on mid-click Tree busy transition).
  studio.querySelector('.planner-layout')?.classList.toggle('is-collapsed', !plannerSettings.sidebar)
  if (!stayingOnTreeBusy) {
    const sidebarScroll = sideWrap.querySelector('.planner-sidebar')?.scrollTop ?? 0
    sideWrap.innerHTML = plannerSidebarHtml(report)
    sideWrap.querySelector('.planner-sidebar')?.scrollTo(0, sidebarScroll)
  }

  // 3. Workspace tab strip.
  if (prevTab !== pobView.tab) {
    tabsWrap.innerHTML = plannerTabsHtml()
  }

  // 4. Active workspace panel.
  panel.setAttribute('aria-labelledby', 'pob-tab-' + pobView.tab)

  if (!forcePanel && prevTab === 'gear' && pobView.tab === 'gear' && lastPobReport === report &&
    craftRangePointer && panel.contains(craftRangePointer.input)) return

  if (pobView.tab === 'tree' && prevTab === 'tree' && !forcePanel) {
    panel.classList.toggle('is-busy', intel.characterBusy)
    if (syncPlannerTree(report, preferences.character, intel.characterBusy)) {
      lastPobReport = report
      lastPobPreview = previewNow
      return
    }
  }

  // On fast non-tree operations (busy-start), do not replace the panel before the updated report returns.
  if (!forcePanel && intel.characterBusy && prevTab === pobView.tab && lastPobReport === report && lastPobPreview === previewNow) {
    panel.classList.add('is-busy')
    return
  }

  const panelSnap = captureUiState(panel)

  const tabChanged = prevTab !== pobView.tab
  panel.dataset.tab = pobView.tab
  panel.dataset.scrollKey = 'pob-panel-' + pobView.tab
  panel.classList.toggle('is-busy', intel.characterBusy)
  panel.innerHTML = plannerPanelHtml(report)
  lastPobReport = report
  lastPobPreview = previewNow

  if (pobView.tab === 'tree') mountTree()
  else if (pobView.tab === 'skills') setTimeout(rankOpenPicker)
  else if (pobView.tab === 'gear') setTimeout(loadItemsData)
  else if (pobView.tab === 'calculations') setTimeout(loadCalcs)
  else if (pobView.tab === 'notes') setTimeout(loadNotes)

  if (tabChanged) {
    panel.scrollTop = 0
    panel.scrollLeft = 0
  }
  restoreUiState(panel, panelSnap, tabChanged)
}

async function selectPobBuild(id: string) {
  if (intel.characterBusy || (id && !preferences.characters.some(build => build.id === id))) return
  if (id === preferences.character && currentPobReport()) {
    pobView.home = pobView.library = pobView.newBuild = false
    render()
    root.querySelector<HTMLElement>('.planner-library-button')?.focus({ preventScroll: true })
    return
  }
  await runPob(async () => {
    if (id !== preferences.character) {
      await applyPendingNotes()
      preferences.character = id
      planner.syncMode = 'new'
      planner.syncNotice = undefined
      intel.compare = undefined
      intel.compareBuild = undefined
      intel.comparisonSlot = ''
      intel.scenario = undefined
      intel.scenarioDrafts = {}
      resetBuildCaches()
      persistPreferences()
    }
    await readCharacter()
    pobView.home = pobView.library = pobView.newBuild = false
  }, refreshPob)
  if (!intel.characterError) root.querySelector<HTMLElement>('.planner-library-button')?.focus({ preventScroll: true })
}

function loadSyncSources() {
  if (!desktop) return
  if (!planner.pobFilesLoaded && !planner.pobFilesBusy) void scanLocalPobBuilds(refreshPob)
  if (!account.status) void readAccountStatus().then(refreshPob).catch(() => undefined)
}

async function pasteClipboardInto(boxId: string, onText: (text: string) => void) {
  try {
    const clip = await navigator.clipboard.readText()
    if (!clip.trim()) return notify('Clipboard is empty.')
    onText(clip)
    const box = document.getElementById(boxId) as HTMLTextAreaElement | HTMLInputElement | null
    if (box) {
      box.value = clip
      box.focus()
    }
  } catch {
    notify('Lumina could not read the clipboard. Paste directly into the box.')
  }
}

async function confirmSyncReplace(targetId: string | undefined) {
  if (!targetId) return true
  const meta = planner.meta?.id === targetId ? planner.meta : planner.metas.find(row => row.id === targetId)
  if (!meta?.dirty && (notesState.build !== targetId || !notesDirty())) return true
  return confirmAction(
    'Update build with current character?',
    (meta?.name ?? 'This build') + ' has unsaved edits. Lumina will save those edits as a "Before sync" version snapshot before replacing the build.',
    'Save snapshot & sync',
  )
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

function refreshTreeControls() {
  const report = currentPlannerReport()
  if (!report || !syncPlannerTree(report, preferences.character, intel.characterBusy)) refreshPobPanel()
}

function runTreePower(announce = false) {
  const report = currentPlannerReport()
  const id = preferences.character
  if (intel.characterBusy || !report || !id) return
  power.measuring = true
  return runPob(async () => {
    try {
      const count = await measureNodePower(id, report, power.metric)
      if (announce) notify('Measured ' + count + ' passives with PoB2.', true)
    } finally {
      power.measuring = false
    }
  }, refreshPob)
}

let lastDispatchedFocusKey = ''

function focusSkillsPicker(searchId: string, rowsId: string) {
  const side = document.getElementById('planner-skills-side')
  if (!side) return
  side.scrollTop = 0
  resetPickerScroll(rowsId)
  if (window.matchMedia('(max-width: 1100px)').matches) side.scrollIntoView({ block: 'start', behavior: 'instant' })
  document.getElementById(searchId)?.focus({ preventScroll: true })
}

function resetPickerScroll(rowsId: string) {
  const rows = document.getElementById(rowsId)
  if (rows) rows.scrollTop = 0
}

function updatePickerRows(id: string, html: string) {
  setHtml(id, html)
  resetPickerScroll(id)
}

function restoreSkillsPickerFocus(key: string) {
  if (!key) return
  const target = root.querySelector<HTMLElement>('[data-focus-key="' + CSS.escape(key) + '"]') ??
    document.getElementById('planner-skills-search')
  if (window.matchMedia('(max-width: 1100px)').matches) target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  target?.focus({ preventScroll: true })
}

function closeSupportPicker(restoreFocus: boolean) {
  const returnKey = skillsState.pickerReturnFocusKey
  const report = currentPlannerReport()
  skillsState.picker = report ? resolveSupportPickerGroup(report, skillsState.picker) : 0
  skillsState.replaceIndex = 0
  skillsState.query = ''
  skillsState.pickerCursor = 0
  skillsState.pickerReturnFocusKey = ''
  skillsState.rankSerial++
  refreshPob()
  if (restoreFocus) restoreSkillsPickerFocus(returnKey)
}

function closeActivePicker(restoreFocus: boolean) {
  const returnKey = skillsState.activePicker?.returnFocusKey || ''
  skillsState.activePicker = undefined
  skillsState.rankSerial++
  refreshPob()
  if (restoreFocus) restoreSkillsPickerFocus(returnKey)
}

function selectActiveCandidate(gemId: string) {
  const report = currentPlannerReport()
  const buildId = preferences.character
  const ap = skillsState.activePicker
  if (!report || !buildId || !ap) return
  ap.selectedId = gemId
  ap.loading = true
  ap.error = undefined
  ap.preview = undefined
  const serial = ++skillsState.rankSerial
  ap.serial = serial
  refreshPob()
  void plannerApi.activeReplacePreview(buildId, ap.group, ap.index, gemId).then(preview => {
    if (skillsState.activePicker !== ap || ap.serial !== serial || preferences.character !== buildId || currentPlannerReport() !== report) return
    ap.preview = preview
    ap.loading = false
    refreshPob()
  }, error => {
    if (skillsState.activePicker !== ap || ap.serial !== serial || preferences.character !== buildId || currentPlannerReport() !== report) return
    ap.loading = false
    ap.error = failure(error)
    refreshPob()
  })
}

let inFlightRank: { key: string; report: PlannerReport } | undefined

/** Ranks supports for the open picker once per report, group, socket and metric. */
function rankOpenPicker() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || intel.characterBusy || page !== 'builds' || pobView.home || pobView.tab !== 'skills') return
  const prevPicker = skillsState.picker
  const resolved = resolveSupportPickerGroup(report, skillsState.picker)
  if (resolved !== skillsState.picker) {
    skillsState.picker = resolved
    skillsState.replaceIndex = 0
    if (resolved && !prevPicker) skillsState.metric = bestDpsMetricForGroup(report, resolved)
  }
  if (!skillsState.picker) return
  const replaceIdx = skillsState.replaceIndex || 0
  const reqKey = rankRequestKey(report, skillsState.picker, skillsState.metric, replaceIdx)
  const fullKey = id + '|' + reqKey
  if (rankFresh(report, skillsState.picker, skillsState.metric, replaceIdx) || gemRank.failedKey === reqKey ||
    (inFlightRank?.key === fullKey && inFlightRank.report === report)) return
  const request = { key: fullKey, report }
  inFlightRank = request
  void rankSupports(id, report, () => preferences.character).then(
    applied => {
      if (inFlightRank === request) inFlightRank = undefined
      if (applied && page === 'builds' && pobView.tab === 'skills') refreshPob()
      else if (!applied) rankOpenPicker()
    },
    () => {
      if (inFlightRank === request) inFlightRank = undefined
      if (page === 'builds' && pobView.tab === 'skills') refreshPob()
    },
  )
}

function jumpToPlannerGem(groupId: number, gemIndex: number) {
  skillsState.collapsed.delete(groupId)
  skillsState.groupFilter = 'all'
  skillsState.groupQuery = ''
  skillsState.jumpIndex = 0
  refreshPob()
  const key = groupId + ':' + gemIndex
  const target = root.querySelector<HTMLElement>(
    '.planner-gem-level[data-gem="' + key + '"], ' +
    '.planner-gem-swap-trigger[data-gem="' + key + '"], ' +
    '.planner-gem-active-trigger[data-gem="' + key + '"], ' +
    '.planner-gem-enabled[data-gem="' + key + '"], ' +
    '.planner-gem[data-gem="' + key + '"]',
  )
  target?.scrollIntoView({ block: 'center' })
  target?.focus({ preventScroll: true })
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

function gemBuffSettings(keys: string[], active: boolean): PlannerOp {
  return { kind: 'settings', changes: keys.map(key => ({ key, value: active ? true : undefined })) }
}

function applyRankedSupport(op: PlannerOp, buffKeys: string[] | undefined, label: string) {
  const ops = [op]
  if (skillsState.assumeBuffs && buffKeys?.length) ops.push(gemBuffSettings(buffKeys, true))
  return runPob(() => applyOps(ops, label), refreshPob)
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
  switch (input.id) {
    case 'planner-craft-type': {
      const type = itemsCache.bases?.types.find(row => row.type === value)
      if (!type) return false
      craftState.type = type.type
      craftState.sourceName = ''
      craftState.unmatched = []
      spec.base = type.bases[0]?.name ?? ''
      spec.prefixes = []
      spec.suffixes = []
      return true
    }
    case 'planner-craft-base':
      craftState.sourceName = ''
      craftState.unmatched = []
      spec.base = value
      return true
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

let craftRollTimer: ReturnType<typeof setTimeout> | undefined
let craftRangePointer: { input: HTMLInputElement; id: number } | undefined

function updateCraftRange(input: HTMLInputElement) {
  const kind = input.dataset.kind === 'suffixes' ? 'suffixes' : 'prefixes'
  const affix = craftState.spec[kind][Number(input.dataset.index)]
  const range = input.valueAsNumber
  const template = input.dataset.template
  const control = input.closest('.planner-craft-roll')
  if (!affix?.id || !Number.isFinite(range) || template === undefined || !control) return false
  affix.range = range
  const roll = formatCraftRoll(template, range)
  const percent = roll.percent + '%'
  const pct = control.querySelector('.planner-craft-roll-pct')
  const value = control.querySelector('.planner-craft-roll-value')
  if (pct) pct.textContent = percent
  if (value) value.innerHTML = craftRollValueHtml(template, range)
  input.setAttribute('aria-valuetext', percent + ' · ' + roll.text)
  return true
}

function syncCraftActions() {
  const disabled = intel.characterBusy || craftState.pending || !craftState.result || !!craftState.error
  root.querySelectorAll<HTMLButtonElement>('.planner-craft-actions button').forEach(button => { button.disabled = disabled })
}

function redrawCraftPreview(report: PlannerReport) {
  setHtml('planner-craft-preview', craftPreviewHtml())
  setHtml('planner-craft-dps', craftSwapHtml(report))
  syncCraftActions()
}

/** Redraws only the Items side pane, keeping scroll, keyboard focus, and caret stable across async PoB2 answers. */
function redrawItemsSide() {
  const report = currentPlannerReport()
  const side = document.getElementById('planner-items-side')
  if (!report || !side) return
  const activeRange = document.activeElement?.matches('.planner-craft-range') && side.contains(document.activeElement)
  const draggingRange = craftRangePointer && side.contains(craftRangePointer.input)
  if (itemsState.panel === 'craft' && (activeRange || draggingRange)) {
    redrawCraftPreview(report)
    return
  }
  const snap = captureUiState(side)
  setHtml('planner-items-side', itemsSide(report, intel.characterBusy))
  restoreUiState(side, snap, false)
}

function activeIn(container: HTMLElement, el: HTMLElement) {
  return container.contains(el)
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
  if (!report || !id || page !== 'builds' || pobView.home || pobView.tab !== 'calculations') return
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
    if (serial === calcsCache.serial && page === 'builds' && pobView.tab === 'calculations') refreshPob()
  })
}

/** Reads the build's PoB2 notes when the Notes tab shows a report they were not read for. */
function loadNotes() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || page !== 'builds' || pobView.home || pobView.tab !== 'notes' || notesState.report === report) return
  if (notesState.build === id && notesDirty()) return
  notesState.report = report
  notesState.loading = true
  notesState.failed = ''
  void plannerApi.notes(id).then(({ text }) => {
    if (notesState.report !== report || currentPlannerReport() !== report || preferences.character !== id) return
    updateBuildCompassNotes(id, text)
    notesState.build = id
    notesState.saved = notesState.text = text
  }, error => {
    if (notesState.report === report) notesState.failed = failure(error)
  }).finally(() => {
    if (notesState.report !== report) return
    notesState.loading = false
    if (page === 'builds' && pobView.tab === 'notes') refreshPob()
  })
}

/** Applies edited notes to the build as one undoable change. */
async function applyPendingNotes() {
  if (notesState.build !== preferences.character || !notesDirty() || !currentPlannerReport()) return
  const text = notesState.text
  await applyOps([{ kind: 'notes', text }], 'Edit notes')
  notesState.saved = text
  notesState.report = currentPlannerReport()
}

function applyNotes() {
  if (!notesDirty() || intel.characterBusy || !currentPlannerReport()) return Promise.resolve()
  return runPob(applyPendingNotes, refreshPob)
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
  const targetReport = currentPlannerReport()
  if (!open || !id) return
  const serial = ++calcsBreakdownSerial
  open.data = open.failed = undefined
  setHtml('planner-breakdown', breakdownHtml())
  void plannerApi.breakdown(id, open.target, calcsState.view).then(data => {
    if (calcsState.open === open && serial === calcsBreakdownSerial && preferences.character === id && currentPlannerReport() === targetReport) open.data = data
  }, error => {
    if (calcsState.open === open && serial === calcsBreakdownSerial && preferences.character === id && currentPlannerReport() === targetReport) open.failed = failure(error)
  }).finally(() => {
    if (calcsState.open !== open || serial !== calcsBreakdownSerial || preferences.character !== id || currentPlannerReport() !== targetReport) return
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

function loadItemRunes(report: PlannerReport, id: string, itemId: number) {
  const cached = itemsCache.runes
  if (cached && cached.report === report && cached.id === itemId) return
  const entry: NonNullable<typeof itemsCache.runes> = { report, id: itemId }
  itemsCache.runes = entry
  void plannerApi.itemRunes(id, { id: itemId }).then(
    data => { if (itemsCache.runes === entry && preferences.character === id) entry.data = data },
    () => { if (itemsCache.runes === entry && preferences.character === id) entry.failed = true },
  ).finally(() => {
    if (itemsCache.runes === entry && preferences.character === id) redrawItemsSide()
  })
}

function loadRankedAnoints(report: PlannerReport, id: string) {
  const metric = itemsState.anointMetric
  const cached = itemsCache.anointRank
  if (cached && cached.report === report && cached.metric === metric) return
  const entry: NonNullable<typeof itemsCache.anointRank> = { report, metric }
  itemsCache.anointRank = entry
  void plannerApi.rankAnoints(id, metric).then(
    result => { if (itemsCache.anointRank === entry && preferences.character === id) entry.result = result },
    () => { if (itemsCache.anointRank === entry && preferences.character === id) entry.failed = true },
  ).finally(() => {
    if (itemsCache.anointRank === entry && preferences.character === id) {
      const current = currentPlannerReport()
      if (current) setHtml('planner-anoint-rows', anointRows(current, intel.characterBusy))
    }
  })
}

function loadItemsData() {
  const report = currentPlannerReport()
  const id = preferences.character
  if (!report || !id || page !== 'builds' || pobView.home || pobView.tab !== 'gear') return
  let item = report.items.find(row => row.id === itemsState.selected)
  if (!item && itemsState.selected) itemsState.selected = 0
  if (itemsState.panel === 'inspect' && !item && !itemsState.pasteSlot && report.items.length) {
    const nextId = defaultSelectedItemId(report)
    const nextItem = report.items.find(row => row.id === nextId)
    if (nextItem) {
      itemsState.selected = nextItem.id
      itemsState.slot = nextItem.slots[0] ?? ''
      item = nextItem
      redrawItemsSide()
    }
  }
  if (itemsState.panel === 'inspect' && item) {
    const cached = itemsCache.info
    if (!cached || cached.report !== report || cached.id !== item.id) {
      const entry: NonNullable<typeof itemsCache.info> = { report, id: item.id }
      itemsCache.info = entry
      void plannerApi.itemInfo(id, { id: item.id }).then(
        info => {
          if (itemsCache.info === entry && preferences.character === id) {
            entry.info = info
            if ((info.socket_limit ?? 0) > 0) loadItemRunes(report, id, entry.id)
          }
        },
        () => { if (itemsCache.info === entry && preferences.character === id) entry.failed = true },
      ).finally(() => { if (itemsCache.info === entry && preferences.character === id) redrawItemsSide() })
    } else if ((cached.info?.socket_limit ?? 0) > 0) {
      loadItemRunes(report, id, item.id)
    }
    if (item.anointable) {
      if (!itemsCache.anoints) loadOnce('anoints', async () => { itemsCache.anoints = (await plannerApi.anoints(id)).anoints })
      if (itemsState.anointOpen || itemsState.anointQuery) loadRankedAnoints(report, id)
    }
  }
  if (itemsState.panel === 'unique' && !itemsCache.uniques) loadOnce('uniques', async () => { itemsCache.uniques = (await plannerApi.uniques(id)).uniques })
  if (itemsState.panel === 'craft') {
    if (!itemsCache.bases) {
      loadOnce('bases', async () => {
        const bases = await plannerApi.itemBases(id)
        itemsCache.bases = bases
        if (!craftState.spec.base && !craftState.pending) {
          const typeName = defaultCraftTypeForSlot(itemsState.pasteSlot || itemsState.slot, bases.types)
          const type = bases.types.find(row => row.type === typeName) ?? bases.types[0]
          craftState.type = type?.type ?? ''
          craftState.spec.base = type?.bases[0]?.name ?? ''
          runCraft()
        }
      })
    } else if (!craftState.result && !craftState.error && !craftState.pending) runCraft()
  }
}

function requestCraftSwap(report: PlannerReport, id: string, slot: string) {
  const result = craftState.result
  if (!result) return
  const entry: NonNullable<typeof itemsCache.draftSwap> = { report, key: 'craft:' + craftState.serial, slot, title: result.name }
  itemsCache.draftSwap = entry
  const current = () => itemsCache.draftSwap === entry && entry.key === 'craft:' + craftState.serial &&
    preferences.character === id && currentPlannerReport() === report
  setHtml('planner-craft-dps', craftSwapHtml(report))
  void plannerApi.preview(id, { kind: 'gear', slot, item: result.text }).then(
    preview => { if (current()) entry.preview = preview },
    error => { if (current()) entry.failed = failure(error) },
  ).finally(() => { if (current()) setHtml('planner-craft-dps', craftSwapHtml(report)) })
}

/** Asks PoB2 to build the item in the crafting editor; only the newest answer is kept. */
function runCraft(roll?: 'live' | 'commit') {
  clearTimeout(craftRollTimer)
  const id = preferences.character
  if (!id || !craftState.spec.base) return
  if (!roll && itemsCache.draftSwap?.key.startsWith('craft:')) itemsCache.draftSwap = undefined
  const serial = ++craftState.serial
  craftState.pending = true
  syncCraftActions()
  const spec = JSON.parse(JSON.stringify(craftState.spec)) as typeof craftState.spec
  spec.prefixes = spec.prefixes.filter(row => row.id)
  spec.suffixes = spec.suffixes.filter(row => row.id)
  void plannerApi.craft(id, spec).then(result => {
    if (serial !== craftState.serial || preferences.character !== id) return
    craftState.result = result
    craftState.error = ''
    if (!roll) craftSpecFor(result)
  }, error => {
    if (serial !== craftState.serial || preferences.character !== id) return
    if (!roll) craftState.result = undefined
    craftState.error = failure(error)
  }).finally(() => {
    if (serial !== craftState.serial || preferences.character !== id) return
    craftState.pending = false
    const report = currentPlannerReport()
    if (roll && report) redrawCraftPreview(report)
    else redrawItemsSide()
    const draft = itemsCache.draftSwap
    const hasAffixes = craftState.spec.prefixes.some(a => a.id) || craftState.spec.suffixes.some(a => a.id)
    if (roll === 'commit' && report && draft?.report === report && draft.key.startsWith('craft:') && !craftState.error) {
      requestCraftSwap(report, id, draft.slot)
    } else if (!roll && report && !craftState.error && hasAffixes) {
      const fitSlot = firstFittingSlot(report, craftState.type, [itemsState.pasteSlot, itemsState.slot])
      if (fitSlot) requestCraftSwap(report, id, fitSlot)
    }
  })
}

/** Adds an item (and equips it when a slot is chosen), then shows it in the inspector. */
function addPlannerItem(text: string, slot: string, label: string, successToast = '') {
  const before = new Set(currentPlannerReport()?.items.map(row => row.id) ?? [])
  void runPob(async () => {
    await applyOps([slot ? { kind: 'add_item', text, slot } : { kind: 'add_item', text }], label)
    const nextReport = currentPlannerReport()
    const added = nextReport?.items.find(row => !before.has(row.id))
    itemsState.panel = 'inspect'
    itemsState.selected = added?.id ?? itemsState.selected
    itemsState.paste = ''
    itemsState.pasteSlot = ''
    itemsState.editing = 0
    if (added && !slot && nextReport) {
      const fit = firstFittingSlot(nextReport, added.type, [itemsState.slot])
      if (fit) {
        itemsState.slot = fit
        itemsState.stash = 'fits'
      }
    } else if (slot) {
      itemsState.slot = slot
    }
    if (successToast) notify(successToast, true)
  }, refreshPob)
}

function selectedPlannerItem() {
  return currentPlannerReport()?.items.find(row => row.id === itemsState.selected)
}

function toggleTreeFullscreen(next = !treeState.fullscreen) {
  if (treeState.fullscreen === next) return
  treeState.fullscreen = next
  const shell = document.querySelector<HTMLElement>('.planner-tree-shell')
  const btn = document.querySelector<HTMLButtonElement>('[data-action="planner-tree-fullscreen"]')
  if (shell && btn) {
    shell.classList.toggle('is-fullscreen', next)
    btn.setAttribute('aria-pressed', String(next))
    btn.innerHTML = icon(next ? 'close' : 'map', 15) + (next ? 'Exit' : 'Fullscreen')
  } else {
    refreshPobPanel()
  }
  document.getElementById('planner-tree')?.focus({ preventScroll: true })
}

function plannerHistory(redo: boolean, steps = 1) {
  const report = currentPlannerReport()
  if (intel.characterBusy || !report || !(redo ? report.history.redo : report.history.undo).length) return
  return runPob(async () => {
    const label = await stepHistory(redo, steps)
    if (label) {
      notify((redo ? 'Redid ' : steps > 1 ? 'Undid ' + steps + ' steps · ' : 'Undid ') + label + '.', true)
    }
  }, refreshPob)
}

async function plannerSave() {
  if (notesDirty()) await applyNotes()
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
  setPobWorkspaceProgress(message)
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

function updateWorkbenchView() {
  if (legacyWorkspaces.planner && page === 'builds' && pobView.tab === 'gear') {
    const host = document.getElementById('planner-paste-compare-host')
    if (host && itemsState.panel === 'paste' && !itemsState.editing) {
      host.innerHTML = pasteCompareBody()
      return
    }
    refreshPob()
    return
  }
  if (page !== 'exchange' || view.exchangeTab !== 'price-check') return
  const active = document.activeElement
  if (root.querySelector('dialog[open]') || active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.type !== 'checkbox')) {
    updateItemIntelligence()
    return
  }
  render()
}

function updateItemIntelligence() {
  const current = page === 'exchange' && view.exchangeTab === 'price-check' ? document.getElementById('item-intelligence') : null
  if (!current) return
  const item = safeItem(state.inspected)
  if (!item) return
  const active = document.activeElement
  const pcHost = current.querySelector('#wb-price-check-host')
  if (pcHost && active && pcHost.contains(active) &&
      (active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement)) {
    // Do not destroy an active Price Check edit or open select menu during background enrichment.
    return
  }
  const snap = captureUiState(current)
  current.outerHTML = itemIntelligence(item, 'market', buildWbPriceCheckVm(item))
  const panel = document.getElementById('item-intelligence')
  if (panel) restoreUiState(panel, snap, false)
}

function openSearch() {
  openQuickSearch(document.querySelector<HTMLDialogElement>('#search-dialog')!, {
    saved: savedShortcuts(state, desktop && legacyWorkspaces.planner ? preferences.characters : [], craftLibrary).filter(row => legacyWorkspaces.journal || row.type !== 'Session'),
    pages: visiblePages, includeRetiredTools: false, recent: recentItems(), zone: view.zone, pinned: state.pinned,
    commands: legacyWorkspaces.planner && page === 'builds' && !pobView.home && currentPlannerReport()
      ? plannerCommands(plannerTabs, Boolean(planner.meta?.dirty), Boolean(planner.meta?.source)) : [],
    lookup: desktop ? query => native.catalogSearch(query) : undefined,
    art: catalogVisual,
    valuation(name) {
      const {market, snapshots, league} = previewOverlayBundle()
      return lookupCurrencyValuation(name, market, snapshots, league)
    },
    openRecord(entry) {
      Object.assign(database, { query: entry.name.slice(0, 110), kind: entry.kind, offset: 0 })
      selectDatabaseEntry(entry)
      nav('database')
    },
  })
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

/** Like confirmAction with several choices; resolves to the chosen value, or '' when cancelled. */
function chooseAction(title: string, detail: string, choices: [value: string, label: string][]) {
  const dialog = root.querySelector<HTMLDialogElement>('#confirm-dialog')!
  if (root.querySelector('dialog[open]')) return Promise.resolve('')
  dialog.innerHTML = '<form method="dialog" class="padded"><h2 id="confirm-title">' + e(title) + '</h2><p id="confirm-detail" class="muted">' + e(detail) +
    '</p><div class="actions controls"><button class="button" value="cancel" autofocus>Cancel</button>' + choices.map(([value, label], index) =>
      '<button class="button' + (index === choices.length - 1 ? ' primary' : '') + '" value="choice:' + e(value) + '">' + e(label) + '</button>').join('') + '</div></form>'
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise<string>(resolve => dialog.addEventListener('close', () =>
    resolve(dialog.returnValue.startsWith('choice:') ? dialog.returnValue.slice('choice:'.length) : ''), { once: true }))
}

/** Applies a character panel change and returns focus to its control once PoB2 has recalculated. */
function applyCharacter(op: PlannerOp, focusId: string, label?: string) {
  void runPob(() => applyOps([op], label), refreshPob).then(() => document.getElementById(focusId)?.focus({ preventScroll: true }))
}

/** PoB2's class dropdown: a tree that does not reach the new class is connected or reset, as the player chooses. */
async function changeClass(select: HTMLSelectElement) {
  const report = currentPlannerReport()
  const name = select.value
  if (!report || intel.characterBusy || name === report.class) return
  let connect = false
  try {
    const check = await plannerApi.classCheck(preferences.character, name)
    if (!check.connected) {
      const passives = check.passives + (check.passives === 1 ? ' allocated passive does' : ' allocated passives do')
      const choice = await chooseAction('Change class to ' + name + '?', 'Your ' + passives + ' not reach the ' + name +
        ' start. Connect them with the shortest path of passives, or reset the tree to the ' + name + ' start. Undo with Ctrl+Z.',
        [['reset', 'Reset tree'], ['connect', 'Connect path']])
      if (!choice) {
        select.value = report.class
        select.focus()
        return
      }
      connect = choice === 'connect'
    }
  } catch (error) {
    select.value = report.class
    return notify(error instanceof Error ? error.message : String(error))
  }
  applyCharacter({ kind: 'class', class: name, connect }, 'planner-class')
}

function recordEvents(entries: JournalEntry[]) {
  if (!legacyWorkspaces.journal) return false
  const session = state.session
  if (!session || session.finishedAt) return false
  const before = { ...session }
  const beforeDropped = session.dropped ?? 0
  const result = appendSessionEntries(session, entries)
  if (!result.added) return false
  const saved = persist()
  if (!saved) {
    state.session = before
    return false
  }
  refreshSessionViews(result.dropped > 0 || entries.some(row => row.kind === 'map' || row.kind === 'map-end'))
  if (result.dropped > 0 && (beforeDropped === 0 || result.affectedTotals)) {
    notify('Older events were dropped at the 1,000-event session limit. Displayed totals cover retained events only.')
  }
  return saved
}

// Pace changes during quiet stretches too. Leave text fields and the timeline in place.
function refreshPace() {
  const session = state.session
  if (document.hidden || !session || session.finishedAt) return
  if (page === 'journal' && journalSession() === session) {
    setHtml('journal-summary', journalSummary(session))
    setHtml('journal-valuation', journalValuation(session))
  }
  if (page === 'home') setHtml('home-session-metrics', homeSessionMetrics(session))
}
if (legacyWorkspaces.journal) {
  window.setInterval(refreshPace, 30_000)
  document.addEventListener('visibilitychange', refreshPace)
}

function refreshSessionViews(markersChanged: boolean) {
  const session = state.session
  if (!session || session.finishedAt) return
  if (markersChanged) {
    updateSessionChip()
    if (page === 'atlas') setHtml('atlas-run-controls', runControls(session))
  }
  if (page === 'journal' && journalSession() === session) {
    if (markersChanged) setHtml('journal-run-controls', runControls(session))
    const summaryEl = document.getElementById('journal-summary')
    if (summaryEl) summaryEl.innerHTML = journalSummary(session)
    const notice = document.getElementById('journal-retention')
    if (notice) notice.innerHTML = journalRetentionNotice(session)
    const valEl = document.getElementById('journal-valuation')
    if (valEl) valEl.innerHTML = journalValuation(session)
    updateJournalList()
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
}

function updateSessionChip() {
  const chip = root.querySelector<HTMLElement>('.topbar-chip.is-live')
  if (chip) chip.outerHTML = sessionChip()
  else root.querySelector('.topbar-right')?.insertAdjacentHTML('afterbegin', sessionChip())
}

function updateJournalList(reset = false) {
  const host = document.getElementById('journal-entries')
  const session = journalSession()
  if (!host || !session) return
  const open = new Set(Array.from(host.querySelectorAll<HTMLDetailsElement>('details[open]'), row => row.dataset.run))
  const scroll = reset ? 0 : host.scrollTop
  const focus = document.activeElement?.closest<HTMLElement>('[data-run]')?.dataset.run
  host.innerHTML = journalEntries(session)
  for (const row of host.querySelectorAll<HTMLDetailsElement>('details[data-run]')) {
    row.open = open.has(row.dataset.run)
    if (focus === row.dataset.run) row.querySelector('summary')?.focus({ preventScroll: true })
  }
  host.scrollTop = scroll
}

function startJournal(name: string, first?: JournalEntry) {
  if (!legacyWorkspaces.journal) return false
  const previous = { session: state.session, journalArchive: state.journalArchive }
  const result = beginSession(state, name, first)
  if (!result) return false
  if (!persist()) {
    Object.assign(state, previous)
    return false
  }
  view.archiveIndex = -1
  view.journalFilter = 'all'
  view.journalQuery = ''
  view.journalLimit = 75
  if (result.dropped) notify('Oldest sessions removed at the archive limit · ' + result.dropped)
  return true
}

function addEvent(kind: JournalEntry['kind'], text: string) {
  recordEvents([{ kind, text, at: Date.now() }])
}

function canRefresh() {
  return !root.querySelector('dialog[open]') &&
    !document.activeElement?.matches('input, textarea, select') &&
    !root.querySelector('details.planner-menu[open], details.guide-char-menu[open], details#pob-checkpoints-drawer[open], details#atlas-regex-panel[open], details#atlas-stash-builder-panel[open], details.loot-preview[open]')
}

function canRefreshExchange() {
  return canRefresh() || (page === 'exchange' && document.activeElement?.id === 'gfx-search' && !root.querySelector('dialog[open]'))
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

function selectItem(
  item: Item,
  slot?: BaselineSlot,
  forcePriceCheck = false,
  opts?: { league?: string; dest?: 'price-check' | 'gear' | 'baselines' | 'pob-preview'; previewTicket?: string },
) {
  if (state.inspected !== item.raw) {
    invalidateWbPriceCheck()
    clearPobSwapRows()
  }
  state.inspected = view.itemDraft = item.raw
  view.workbenchPasteOpen = false
  if (slot !== undefined && matchingBaseline(state.gear, item, slot)) state.comparisonSlots[itemClassKey(item)] = slot
  view.itemError = ''
  if (isComparableGear(item) && !item.flags.includes('Unidentified') && !item.flags.includes(POB_BASE_COMPARISON)) {
    workbenchBuild.shortlist = upsertShortlist(workbenchBuild.shortlist, item)
  }
  const saved = persist()
  if (state.keepRecentItems && !item.flags.includes(POB_BASE_COMPARISON)) {
    try { saveRecentItems(rememberItem(recentItems(), item)) } catch { notify('Lumina could not save the recent inspection list.') }
  }
  const forceExchange = forcePriceCheck || opts?.dest === 'price-check' || opts?.dest === 'baselines' || opts?.dest === 'pob-preview'
  const explicitGear = opts?.dest === 'gear'
  if (explicitGear || (!forceExchange && !(page === 'exchange' && view.exchangeTab === 'price-check'))) {
    if (legacyWorkspaces.atlas && isMapItem(item)) {
      atlasView.copy = item.raw
      atlasView.checkedCopy = true
      nav('atlas')
      return saved
    }
    if (legacyWorkspaces.planner && (explicitGear || (desktop && preferences.character)) && isComparableGear(item) && !item.flags.includes('Unidentified')) {
      const compassId = explicitGear ? getBuildCompass()?.id : undefined
      const knownCompass = compassId && (
        planner.metas.some(meta => meta.id === compassId) ||
        preferences.characters.some(row => row.id === compassId)
      )
      if (knownCompass && compassId !== preferences.character) {
        if (!canChangeBuild()) return saved
        preferences.character = compassId
        resetBuildCaches()
        persistPreferences()
      }
      itemsState.editing = 0
      itemsState.pasteSlot = ''
      itemsState.paste = item.raw
      itemsState.panel = 'paste'
      pobView.home = pobView.library = pobView.newBuild = false
      choosePobTab('gear')
      nav('builds')
      if (desktop) syncWorkbenchBuildPreview(item.raw, updateWorkbenchView, { force: true })
      return saved
    }
  }
  directory.open = false
  view.exchangeTab = 'price-check'
  if (opts?.dest === 'baselines') view.thresholdsOpen = true
  ensureWbTradeLeagues()
  ensureWbPriceCheckDraft(item)
  if (opts?.league) {
    wbPcLeaguePinned = true
    if (wbPcDraft && wbPcDraft.league !== opts.league) {
      stopWbPriceCheck()
      wbPcDraft = { ...wbPcDraft, league: opts.league, broadened: undefined }
      wbPcResult = undefined
      wbPcDesk = newDesk()
      wbPcDirty = false
      wbPcOnlyActive = false
      wbPcExpandedId = ''
    }
  }
  nav(opts?.dest === 'pob-preview' ? 'builds' : 'exchange', () => {
    if (opts?.previewTicket) waitForPobAutoReturn(item.raw, opts.previewTicket)
    if (opts?.dest === 'baselines') {
      document.querySelector('.wb-baseline-drawer')?.scrollIntoView({ block: 'start' })
    }
  })
  if (desktop) void enrichItem(item.raw, updateItemIntelligence)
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
  downloadText('lumina-session-' + new Date(session.startedAt).toISOString().slice(0, 10) + '.csv',
    journalCsv(session), 'text/csv;charset=utf-8')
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
  const names = orderedMarketLeagues(data.markets)
  if (preferences.league && names.includes(preferences.league)) view.league = preferences.league
  else if (!view.league || !names.includes(view.league)) view.league = names[0] ?? ''
  if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
  else choosePair()
}

function readCachedMarket() {
  if (!desktop || cacheChecked) return
  cacheChecked = true
  void native.cachedMarket().then(cache => {
    if (!cache || view.market) return
    installMarket(cache)
    if (!canRefreshExchange()) return
    if (page === 'home') render()
    if (page === 'exchange') updateExchange()
    if (page === 'craft') updateCraftRates()
  }).catch(() => undefined)
}

function updateExchange() {
  const main = root.querySelector<HTMLElement>('main')
  if (page !== 'exchange' || !main) return
  const snap = captureUiState(main)
  main.innerHTML = exchange(buildWbPriceCheckVm(safeItem(state.inspected)), legacyWorkspaces.exchange)
  updateExchangeContext()
  if (directory.open) void loadDirectoryFacts()
  restoreUiState(main, snap, false)
}

function updateExchangeContext() {
  const badge = root.querySelector('.topbar-chip.is-context-league')
  if (badge) badge.innerHTML = exchangeContextLabel()
}

function loadGraphicsCache() {
  const leavingPriceCheck = view.exchangeTab === 'price-check'
  view.exchangeTab = 'graphics'
  directory.open = false
  if (leavingPriceCheck) render()
  else updateExchange()
  if (!desktop) return
  readCachedMarket()
  if (!activeEconomySnapshots().some(snapshot => snapshot.league === activeEconomyLeague()) && !intel.economyBusy && !view.graphicsBusy) {
    void loadEconomy(false, () => { if (canRefreshExchange()) updateExchange() })
  }
  void hydrateOverlayBundle(true)
}

function updateGraphicsPicker(resetScroll = false) {
  const list = document.getElementById('gfx-picker-list')
  if (!list) return
  list.innerHTML = graphicsPickerRows(exchangeGraphics, view.market, activeEconomySnapshots(), activeEconomyLeague())
  if (resetScroll) list.scrollTop = 0
}

async function refreshGraphics(forceBoth = false) {
  if (view.graphicsBusy || view.marketBusy) return
  if (!desktop) {
    view.graphicsNotice = 'Live market connections are available in the Windows app.'
    return updateExchange()
  }
  view.graphicsBusy = true
  view.graphicsNotice = ''
  if (forceBoth) intel.economyError = ''
  updateExchange()
  const provider = effectiveEconomySource(preferences.proxy)
  const league = activeEconomyLeague()
  const selectedLeague = preferences.league
  const refreshSource = forceBoth ? 'auto' : exchangeGraphics.source
  try {
    const ninjaRefresh = refreshSource !== 'ggg' ? native.refreshOverlayEconomy(provider, league || undefined, true) : undefined
    const [ninjaResult, gggResult] = await Promise.allSettled([ninjaRefresh, refreshSource !== 'ninja' ? refreshMarket(false) : undefined])
    if (effectiveEconomySource(preferences.proxy) !== provider || preferences.league !== selectedLeague) return
    const notices: string[] = []
    if (ninjaResult.status === 'fulfilled' && ninjaResult.value) {
      ++overlayBundleSerial
      const bundle = ninjaResult.value
      intel.overlaySnapshots = bundle.snapshots
      applyDefaultLeagueFromBundle(bundle.league)
      if (bundle.market && !view.market) installMarket(bundle.market)
      if (bundle.warning) notices.push(bundle.warning)
    } else if (ninjaResult.status === 'rejected') {
      notices.push(String(ninjaResult.reason))
    }
    if (gggResult.status === 'rejected') notices.push(String(gggResult.reason))
    view.graphicsNotice = notices.join(' · ')
    if (forceBoth && notices.length && !intel.economyError) intel.economyError = notices[0]
  } finally {
    view.graphicsBusy = false
    if (canRefreshExchange()) updateExchange()
  }
}

function updateCraftRates() {
  if (page !== 'craft' || craftStudio.tab !== 'budget' || !canRefresh()) return
  const pending = [...root.querySelectorAll<HTMLFormElement>('#craft-plan-form, #craft-material-form, #craft-decision-form, [data-craft-material]')].map(form => new FormData(form))
  render()
  root.querySelectorAll<HTMLFormElement>('#craft-plan-form, #craft-material-form, #craft-decision-form, [data-craft-material]').forEach((form, index) => {
    pending[index]?.forEach((value, key) => {
      const field = form.elements.namedItem(key)
      if (typeof value === 'string' && (field instanceof HTMLInputElement ||
        (field instanceof HTMLSelectElement && [...field.options].some(option => option.value === value)))) field.value = value
    })
  })
}

async function refreshMarket(hydrate = true) {
  if (view.marketBusy) return
  if (!desktop) throw new Error('The GGG exchange connection is available in the Windows app.')
  view.marketBusy = true
  view.marketError = ''
  if (canRefreshExchange()) updateExchange()
  updateCraftRates()
  try {
    installMarket(await native.market())
  } catch (error) {
    view.marketError = String(error)
  } finally {
    view.marketBusy = false
    if (canRefreshExchange()) updateExchange()
    updateCraftRates()
    if (page === 'home' && canRefresh()) render()
    if (hydrate) void hydrateOverlayBundle(true)
  }
}

function toggleEntry(entries: string[], id: string) {
  return entries.includes(id) ? entries.filter(entry => entry !== id) : [...entries, id]
}

function selectDiagnosticGearSlot(slot: string, report: PlannerReport) {
  itemsState.slot = slot
  const equipped = report.item_slots.find(row => row.name === slot)?.item
  itemsState.selected = equipped || 0
  itemsState.pasteSlot = equipped ? '' : slot
  itemsState.panel = equipped ? 'inspect' : 'paste'
}

function canChangeBuild() {
  if (intel.characterBusy) {
    notify('Wait for the current build calculation to finish.')
    return false
  }
  if (notesDirty()) {
    notify('Apply or revert the open build notes before switching builds.')
    return false
  }
  return true
}

async function dispatch(id: string, compassFocus = '') {
  const colonIdx = id.indexOf(':')
  const [name, target, ...rest] = id.split(':')
  if (retiredJournalAction(name)) return
  const extra = rest.join(':')
  if (!legacyWorkspaces.journal && /^(journal-|saved-session|search-runs|map-(?:start|stop))/.test(name)) return
  const rawTarget = colonIdx >= 0 ? id.slice(colonIdx + 1) : ''
  if (!legacyWorkspaces.exchange && name === 'search-currency') {
    const league = preferences.league || activeEconomyLeague() || resolveWbTradeLeague()
    const url = resolveNinjaCurrencyUrl(decodeURIComponent(rawTarget), league, activeEconomySnapshots())
    nav('economy', () => queueNinjaCurrency(url))
    if (!url) notify('No exact poe.ninja item page for this league. Showing Economy.')
    return
  }
  if (!legacyWorkspaces.exchange && ['exchange-tab', 'directory-feature', 'directory-copy', 'exchange-find', 'home-open-market-rates'].includes(name)) return nav('economy')
  if (name.startsWith('craft-emulator-')) return dispatchCraftEmulator(id, () => {
    if (page === 'craft' && craftStudio.tab === 'emulator') render()
  })
  if (name.startsWith('wb-pc-')) {
    const sub = name.slice('wb-pc-'.length)
    if (sub === 'bulk-pay' && wbPcDraft) {
      const previous = wbPcDraft
      const updated = applyPriceCheckDraftControl(previous, undefined, 'trade-option', 'bulkHave:' + rawTarget)
      if (updated) {
        wbPcDraft = { ...previous, tradeOptions: updated.draft.tradeOptions }
        refreshWbPriceCheckDom()
      }
      return
    }
    if (sub === 'preview-search' && desktop && wbPcDraft && !wbPcLoading && !wbPcLoadingMore && wbCooldownRemainingSecs() === 0) {
      return runPriceCraftPreviewSearch(wbPcDraft, 'wb-pc', native.tradePriceCheck, refreshWbPriceCheckDom, scheduleWbCooldownTick)
    }
    if (sub.startsWith('preview-') && wbPcDraft && applyPriceCraftPreviewControl(wbPcDraft, 'wb-pc', sub, rawTarget)) {
      refreshWbPriceCheckDom()
      return
    }
    switch (name) {
      case 'wb-pc-cancel':
        stopWbPriceCheck()
        refreshWbPriceCheckDom()
        document.querySelector<HTMLButtonElement>('#wb-price-check-host [data-action="wb-pc-run"], #wb-price-check-host [data-action="wb-pc-refresh"]')?.focus({ preventScroll: true })
        return
      case 'wb-pc-clear':
        stopWbPriceCheck()
        wbPcResult = undefined
        wbPcDesk = { ...newDesk(), pin: wbPcDesk.pin }
        wbPcExpandedId = ''
        wbPcDirty = false
        wbPcOnlyActive = false
        wbPcFiltersOpen = true
        refreshWbPriceCheckDom()
        document.querySelector<HTMLButtonElement>('#wb-price-check-host [data-action="wb-pc-filters"]')?.focus({ preventScroll: true })
        return
    }
    const inspected = safeItem(state.inspected)
    const draft = ensureWbPriceCheckDraft(inspected)
    if (sub === 'run' || sub === 'refresh') return runWbPriceCheck(sub === 'refresh')
    if (sub === 'more') return loadMoreWbListings()
    if (sub === 'filters') {
      wbPcFiltersOpen = !wbPcFiltersOpen
      refreshWbPriceCheckDom()
      return
    }
    if (sub === 'active') {
      wbPcOnlyActive = !wbPcOnlyActive
      refreshWbPriceCheckDom()
      return
    }
    if (sub === 'visit') {
      const url = sellerTradeUrl(wbPcResult, decodeURIComponent(rawTarget))
      return url ? native.reference(url) : notify('Buyout unavailable. Refresh the listings.')
    }
    if (sub === 'expand') {
      const listingId = decodeURIComponent(rawTarget)
      const host = document.getElementById('wb-price-check-host')
      const listing = wbPcResult?.listings.find(l => l.id === listingId)
      const button = host?.querySelector<HTMLButtonElement>('[data-action="wb-pc-expand:' + CSS.escape(encodeURIComponent(listingId)) + '"]')
      if (!host || !listing || !button) {
        wbPcExpandedId = wbPcExpandedId === listingId ? '' : listingId
        refreshWbPriceCheckDom()
        return
      }
      const previous = host.querySelector('.pc-listing-item.is-expanded')
      previous?.classList.remove('is-expanded')
      const prevBtn = previous?.querySelector('.pc-listing-row')
      prevBtn?.setAttribute('aria-expanded', 'false')
      prevBtn?.removeAttribute('aria-controls')
      previous?.querySelector('.pc-listing-detail')?.remove()
      wbPcExpandedId = wbPcExpandedId === listingId ? '' : listingId
      if (!wbPcExpandedId) return
      button.setAttribute('aria-expanded', 'true')
      button.closest('.pc-listing-item')?.classList.add('is-expanded')
      button.insertAdjacentHTML('afterend', renderListingModsDrawer(listing, 'wb-pc', wbPcResult?.draft))
      const detailId = button.nextElementSibling?.id
      if (detailId) button.setAttribute('aria-controls', detailId)
      button.nextElementSibling?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (sub === 'whisper') {
      const listingId = decodeURIComponent(rawTarget)
      const listing = wbPcResult?.listings.find(l => l.id === listingId)
      if (!listing?.whisper) return notify('No whisper available for this listing.')
      await navigator.clipboard.writeText(listing.whisper)
      return notify('Whisper copied.', true)
    }
    if (sub === 'link' && wbPcResult?.trade_url) {
      await navigator.clipboard.writeText(wbPcResult.trade_url)
      return notify('Submitted Trade link copied.', true)
    }
    if (sub === 'swap' && wbPcResult?.alternate) {
      if (wbPcLoading || wbPcLoadingMore) return
      if (wbPcDirty) return notify('Undo edits or search your changes before switching samples.')
      wbPcResult = swapComparison(wbPcResult, wbPcDesk.excluded)
      wbPcDraft = wbPcResult.draft
      wbPcExpandedId = ''
      wbPcDesk = { ...wbPcDesk, excluded: wbPcResult.excluded ?? [] }
      return refreshWbPriceCheckDom()
    }
    if (sub === 'unpin' && wbPcDesk.pin) {
      wbPcDesk = { ...wbPcDesk, pin: undefined }
      refreshWbPriceCheckDom()
      return
    }
    if (sub === 'restore' && wbPcDesk.pin && draft) {
      const pin = wbPcDesk.pin
      if (wbPcResult) wbPcDesk = reusePinnedDeskSettings(wbPcResult, wbPcDesk)
      wbPcDraft = pin.draft
      wbPcDirty = Boolean(wbPcResult && wbPcDraft !== wbPcResult.draft)
      wbPcFiltersOpen = true
      wbPcLeaguePinned = true
      wbPcOnlyActive = false
      refreshWbPriceCheckDom()
      return
    }
    if (wbPcResult && draft) {
      let deskHandled = true
      if (sub === 'sample' && (rawTarget === 'all' || rawTarget === 'day' || rawTarget === 'instant' || rawTarget === 'present')) {
        wbPcDesk = { ...wbPcDesk, sample: rawTarget }
      } else if (sub === 'sort' && (rawTarget === 'trade' || rawTarget === 'price' || rawTarget === 'newest')) {
        wbPcDesk = { ...wbPcDesk, order: rawTarget }
      } else if (sub === 'unit') {
        wbPcDesk = { ...wbPcDesk, unit: rawTarget === 'ex' ? 'Exalted Orb' : rawTarget === 'div' ? 'Divine Orb' : rawTarget === 'chaos' ? 'Chaos Orb' : undefined }
      } else if (sub === 'sellers') {
        wbPcDesk = { ...wbPcDesk, onePerSeller: !(wbPcDesk.onePerSeller ?? wbPcResult.draft.collapseByAccount) }
      } else if (sub === 'low') {
        wbPcDesk = { ...wbPcDesk, includeLow: !wbPcDesk.includeLow }
      } else if (sub === 'exclude') {
        const listingId = decodeURIComponent(rawTarget)
        if (wbPcResult.listings.some(row => row.id === listingId) && !wbPcDesk.excluded.includes(listingId)) {
          wbPcDesk = { ...wbPcDesk, excluded: [...wbPcDesk.excluded, listingId] }
        }
        wbPcExpandedId = ''
      } else if (sub === 'undo-hide') {
        wbPcDesk = { ...wbPcDesk, excluded: [] }
      } else if (sub === 'pin') {
        const analysis = analyzeDesk(wbPcResult, wbPcResult.draft, previewOverlayBundle(), preferences.defaultCurrency, wbPcDesk)
        wbPcDesk = pinDeskEstimate(wbPcResult, wbPcResult.draft, wbPcDesk, analysis)
      } else if (sub === 'revert') {
        wbPcDraft = wbPcResult.draft
        wbPcDirty = false
        wbPcFiltersOpen = true
        wbPcLeaguePinned = true
        wbPcOnlyActive = false
      } else {
        deskHandled = false
      }
      if (deskHandled) {
        refreshWbPriceCheckDom()
        return
      }
    }
    if (sub === 'copy' && draft && wbPcResult) {
      const analysis = analyzeDesk(wbPcResult, wbPcResult.draft, previewOverlayBundle(), preferences.defaultCurrency, wbPcDesk)
      if (!analysis.copyText) return notify('No price summary to copy.')
      await navigator.clipboard.writeText(analysis.copyText)
      return notify('Price estimate copied.', true)
    }
    if (sub === 'log' && draft && wbPcResult) {
      const analysis = analyzeDesk(wbPcResult, wbPcResult.draft, previewOverlayBundle(), preferences.defaultCurrency, wbPcDesk)
      const payload = analysis.logPayload
      if (!payload) return notify('No convertible market estimate to log.')
      if (!state.session || state.session.finishedAt) {
        return notify('Start an active session in Session Journal before logging.')
      }
      if (recordEvents([{
        at: Date.now(),
        kind: 'loot',
        text: payload.text,
        value: {
          league: payload.league,
          currency: payload.currency,
          amount: payload.amount,
          observedAt: payload.observedAt,
          source: payload.source,
        },
      }])) {
        refreshWbPriceCheckDom()
        return notify('Logged price check to session.', true)
      }
      return
    }
    if (sub === 'craft-snapshot' && draft && inspected?.raw === draft.itemKey &&
        !draft.unidentified && ['equipment', 'jewel', 'flask', 'unique'].includes(draft.mode)) {
      try {
        const added = addCraftInventory(inspected.raw, '')
        return notify(added ? 'Copied item saved to Lumina Craft Inventory.' : 'That exact copy is already in Craft Inventory.', true)
      } catch (error) { return notify(String(error instanceof Error ? error.message : error)) }
    }
    if (sub === 'item-reference' && draft && inspected?.raw === draft.itemKey) {
      const url = priceCheckReferenceUrl(draft, rawTarget)
      if (url) return native.reference(url)
      return
    }
    if (sub === 'open-bulk' && draft && inspected?.raw === draft.itemKey) {
      const link = buildBulkTradeLink(draft)
      return link ? native.reference(link.url) : notify('No verified bulk-Trade item tag for this capture.')
    }
    if (sub === 'open-trade' && draft) {
      const problem = draftProblem(draft)
      if (problem) return notify(problem)
      const tradeUrl = (!wbPcDirty && wbPcResult?.trade_url) || compilePriceCheckQuery(draft).fallbackUrl
      return native.reference(tradeUrl)
    }
    if (draft && (sub === 'tol' || sub === 'boundMode' || sub === 'bulk' || sub === 'row-snap' || sub === 'origin' || sub === 'status' || sub === 'currency' || sub === 'corrupted' || sub === 'opt' || sub === 'trade-option' || sub === 'relax' || sub === 'reset')) {
      const updated = applyPriceCheckDraftControl(draft, inspected, sub, rawTarget)
      if (!updated) return
      if (sub === 'reset' || sub === 'bulk') wbPcOnlyActive = false
      wbPcDraft = updated.draft
      wbPcDirty = sub !== 'reset' ? true : Boolean(wbPcResult && (
        JSON.stringify(updated.draft.listingFilters) !== JSON.stringify(wbPcResult.draft.listingFilters) ||
        JSON.stringify(compilePriceCheckQuery(updated.draft).payload) !== JSON.stringify(compilePriceCheckQuery(wbPcResult.draft).payload)
      ))
      refreshWbPriceCheckDom()
      if (updated.shouldSearch) return runWbPriceCheck(false)
      return
    }
    return
  }
  switch (name) {
    case 'database-find':
      Object.assign(database, { query: decodeURIComponent(target).slice(0, 110), kind: '', offset: 0 })
      selectDatabaseEntry()
      return nav('database')
    case 'database-reset':
      Object.assign(database, { query: '', kind: '', offset: 0 })
      selectDatabaseEntry(undefined)
      render()
      browseDatabase()
      return document.getElementById('database-query')?.focus({ preventScroll: true })
    case 'database-kind':
      Object.assign(database, { kind: target, offset: 0 })
      selectDatabaseEntry(undefined)
      render()
      return browseDatabase()
    case 'database-copy-name': {
      const entry = database.entry
      if (!entry) return
      await navigator.clipboard.writeText(entry.name)
      return notify('Copied ' + entry.name + '.', true)
    }
    case 'database-page':
      if (database.busy) return
      database.offset = Math.max(0, Math.min(database.total - 1, database.offset + (target === 'next' ? 24 : -24)))
      browseDatabase(0, () => {
        const control = document.querySelector<HTMLElement>('[data-action="' + CSS.escape(id) + '"]') ?? document.getElementById('database-query')
        control?.focus({ preventScroll: true })
      })
      return
    case 'database-entry': {
      selectDatabaseEntry(database.rows[Number(target)])
      const details = document.getElementById('database-details')
      if (!details || !database.entry) return
      details.innerHTML = databaseDetails()
      details.scrollTop = 0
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
      openQuickCraftBudget(baseName, pct)
      nav('craft')
      return notify('Loaded ' + baseName + ' with ~' + pct + '% estimated hit chance.', true)
    }
    case 'toggle-sidebar':
      setSidebarCollapsed(!view.sidebarCollapsed)
      render()
      return
    case 'settings-tab':
      if (target === 'overlay' || target === 'log' || target === 'market' || target === 'backup') {
        view.settingsTab = target
        render()
      }
      return
    case 'open-build-library':
      pobView.home = true
      nav('builds')
      document.getElementById('pob-library-title')?.focus({ preventScroll: true })
      return
    case 'home-resume-build': {
      if (target && target !== preferences.character) {
        if (!canChangeBuild()) return
        preferences.character = target
        resetBuildCaches()
        persistPreferences()
      }
      pobView.home = false
      if (pobView.tab === 'compare') choosePobTab('gear')
      nav('builds')
      if (desktop && preferences.character && !intel.characterBusy && currentPobReport() === undefined) {
        void runPob(readCharacter, refreshPob)
      }
      return
    }
    case 'home-build-tab': {
      const buildId = decodeURIComponent(target ?? '')
      const tab = extra
      if (!buildId || !pobTabKeys.some(key => key === tab) || intel.characterBusy) return
      if (buildId !== preferences.character) {
        if (!canChangeBuild()) return
        preferences.character = buildId
        resetBuildCaches()
        persistPreferences()
      }
      pobView.home = pobView.library = pobView.newBuild = false
      choosePobTab(tab)
      const focus = compassFocus
      if (tab === 'tree' && focus) treeState.query = focus
      const selectSlot = () => {
        const report = currentPlannerReport()
        if (tab === 'gear' && focus && report?.item_slots.some(row => row.name === focus)) selectDiagnosticGearSlot(focus, report)
      }
      if (desktop && !currentPobReport()) {
        return runPob(async () => {
          nav('builds')
          await readCharacter()
          if (page === 'builds' && preferences.character === buildId && pobView.tab === tab) selectSlot()
        }, refreshPob)
      }
      selectSlot()
      return nav('builds')
    }
    case 'home-open-market-rates':
      directory.open = false
      view.exchangeTab = 'live'
      return nav('exchange')
    case 'home-open-reward': {
      const reward = guides.find(guide => guide.id === target && isTrackedReward(guide))
      if (!reward) return
      view.guideTab = 'guides'
      view.guide = reward
      view.guideScope = 'all'
      view.guideGroup = reward.group
      view.guideQuery = ''
      return nav('guides')
    }
    case 'home-compare-draft': {
      if (!canChangeBuild()) return
      if (target && target !== preferences.character) {
        preferences.character = target
        resetBuildCaches()
        persistPreferences()
      }
      pobView.home = false
      compareState.source = 'last-save'
      choosePobTab('compare')
      if (desktop && preferences.character) {
        void runPob(async () => {
          nav('builds')
          await readCharacter()
          await compareSelfSnapshot('saved', undefined, 'Last save')
        }, refreshPob)
      } else {
        nav('builds')
      }
      return
    }
    case 'home-resync-build': {
      const id = target || preferences.character
      if (!desktop || !id || intel.characterBusy) return
      await ensureLibrary()
      if (!await confirmSyncReplace(id)) return
      return runPob(async () => {
        await applyPendingNotes()
        if (preferences.character !== id) {
          preferences.character = id
          resetBuildCaches()
          persistPreferences()
        }
        pobView.home = false
        choosePobTab('gear')
        nav('builds')
        await resyncCurrentBuild()
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    }
    case 'home-open-zone-guide': {
      if (!view.zone) return nav('guides')
      const matches = guidesForZone(view.zone)
      if (matches.length) {
        view.guideScope = 'zone'
        view.guideGroup = 'All'
        view.guideQuery = ''
        view.guide = matches[0]
      }
      return nav('guides')
    }
    case 'pob-import-character': {
      if (!desktop || page !== 'builds') return
      await native.queuePobCharacterImport()
      notify('Opening Character Import in Path of Building 2…')
      return
    }
    case 'pob-import-swap':
    case 'pob-import-swap-clipboard': {
      if (!desktop || page !== 'builds') return
      const raw = state.inspected
      const navAtStart = navigationRevision
      cancelPobAutoReturn?.()
      const text = name === 'pob-import-swap' ? await native.takePobSwapResult() : await navigator.clipboard.readText()
      if (!text) throw new Error('Choose Send swap results to Price Check in PoB2 Items first.')
      if (page !== 'builds' || navAtStart !== navigationRevision || raw !== state.inspected) return
      importPobSwapRows(text, raw)
      view.exchangeTab = 'price-check'
      nav('exchange')
      return
    }
    case 'pob-price-equipped': {
      if (!desktop || page !== 'builds') return
      const navAtStart = navigationRevision
      const text = await native.takePobEquippedBase()
      if (!text) throw new Error('Choose Send equipped base in PoB2 Items first.')
      const item = await readPobPriceItem(async () => text, base => native.catalogSearch(base))
      if (page !== 'builds' || navAtStart !== navigationRevision) return
      return selectItem(item, undefined, true, { dest: 'price-check' })
    }
    case 'pob-price-copied': {
      if (!desktop || page !== 'builds') return
      const navAtStart = navigationRevision
      const item = await readPobPriceItem(() => navigator.clipboard.readText(), base => native.catalogSearch(base))
      if (page !== 'builds' || navAtStart !== navigationRevision) return
      return selectItem(item, undefined, true, { dest: 'price-check' })
    }
    case 'wb-toggle-pob-unchanged': {
      const item = safeItem(state.inspected)
      const snapshot = item && getPobSwapRows(item.raw)
      const panel = document.querySelector<HTMLElement>('.pob-swap-panel')
      if (snapshot && panel) togglePobSwapUnchanged(snapshot, panel)
      return
    }
    case 'wb-copy-pob-swap': {
      const item = safeItem(state.inspected)
      const snapshot = item && getPobSwapRows(item.raw)
      if (!snapshot || !item || page !== 'exchange' || view.exchangeTab !== 'price-check') return
      const label = item.base && item.base !== item.name ? item.name + ' (' + item.base + ')' : item.name
      await navigator.clipboard.writeText(formatPobSwapSummary(label, snapshot))
      return notify('PoB2 comparison copied.', true)
    }
    case 'wb-clear-pob-swap': {
      clearPobSwapRows()
      render()
      document.querySelector<HTMLElement>('[data-action="wb-preview-in-pob"]')?.focus()
      return
    }
    case 'pob-retry-price-preview':
    case 'wb-preview-in-pob': {
      const item = safeItem(state.inspected)
      if (!desktop || !item || (name === 'pob-retry-price-preview' && page !== 'builds')) return
      if (!canHandOffPobItem(item)) throw new Error('Choose an identified game item first.')
      const navAtStart = navigationRevision
      const request = ++pobPreviewRevision
      const ticket = await native.queuePobPricePreview(item.raw)
      if (request !== pobPreviewRevision || navAtStart !== navigationRevision || state.inspected !== item.raw) return
      if (page !== 'builds') nav('builds', () => waitForPobAutoReturn(item.raw, ticket))
      else waitForPobAutoReturn(item.raw, ticket)
      notify('Preview sent to PoB2 Items. If another preview is open, close it to load this one.', true)
      return
    }
    case 'wb-copy-to-pob': {
      const item = safeItem(state.inspected)
      if (!desktop || !item) return
      return copyItemToPob(item, text => navigator.clipboard.writeText(text), () => {
        nav('builds')
        notify('Item copied. Paste it in PoB2 Items and check the stat comparison before choosing Add to build.', true)
      })
    }
    case 'wb-price-check': {
      const item = safeItem(state.inspected)
      if (!item) return
      directory.open = false
      view.exchangeTab = 'price-check'
      ensureWbTradeLeagues()
      ensureWbPriceCheckDraft(item)
      nav('exchange')
      return runWbPriceCheck(false)
    }
    case 'open-item-price-check': {
      directory.open = false
      view.exchangeTab = 'price-check'
      return nav('exchange')
    }
    case 'wb-goal-toggle':
      upgradeGoalsStore.editorOpen = !upgradeGoalsStore.editorOpen
      render()
      if (upgradeGoalsStore.editorOpen) document.getElementById('wb-goal-budget')?.focus()
      return
    case 'wb-goal-delete': {
      if (!target) return
      upgradeGoalsStore.list = removeUpgradeGoal(upgradeGoalsStore.list, target)
      upgradeGoalsStore.editorOpen = false
      const saved = saveUpgradeGoals(upgradeGoalsStore.list)
      render()
      return notify(saved ? 'Upgrade goal removed.' : 'Windows could not save the upgrade goal.', saved)
    }
    case 'wb-goal-trade': {
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
      const form = document.querySelector<HTMLFormElement>('#wb-goal-form')
      let goalForSearch = ctx.goal
      if (form) {
        const fd = new FormData(form)
        const budgetAmount = Number(fd.get('budgetAmount') ?? 0)
        const budgetCurrency = String(fd.get('budgetCurrency') ?? 'Exalted Orb')
        const reqs: UpgradeRequirement[] = []
        for (const meta of UPGRADE_REQUIREMENT_META) {
          const v = Number(String(fd.get('req_' + meta.key) ?? '').trim())
          if (Number.isFinite(v) && v > 0) reqs.push({ key: meta.key, min: Math.round(v) })
        }
        goalForSearch = {
          id: ctx.goal?.id ?? 'temp',
          buildId: ctx.buildId,
          buildName: ctx.buildName,
          loadout: ctx.loadout,
          slot: ctx.goalSlot || 'Boots',
          league: ctx.league,
          budgetAmount: Number.isFinite(budgetAmount) && budgetAmount >= 0 ? budgetAmount : 0,
          budgetCurrency: isBudgetCurrency(budgetCurrency) ? budgetCurrency : 'Exalted Orb',
          requirements: reqs,
          updatedAt: Date.now(),
        }
      }
      if (!goalForSearch) return notify('Set an upgrade goal first to open a filtered trade search.')
      const search = buildUpgradeGoalTradeSearch(goalForSearch, ctx.league)
      void navigator.clipboard.writeText(search.summary).catch(() => undefined)
      notify('Goal trade filters copied — opening PoE2 Trade.', true)
      return native.reference(search.url)
    }
    case 'wb-price-clear': {
      if (!target) return
      workbenchBuild.shortlist = setShortlistPrice(workbenchBuild.shortlist, target, undefined)
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
      let saved = true
      if (ctx.goal?.savedCandidates?.some(c => c.id === target)) {
        const updated = updateSavedCandidatePrice(ctx.goal, target, undefined)
        upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
        saved = saveUpgradeGoals(upgradeGoalsStore.list)
      }
      render()
      return notify(saved ? 'Recorded asking price cleared.' : 'Windows could not save the upgrade goal.', saved)
    }
    case 'wb-goal-save-candidate': {
      if (!target) return
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
      if (!ctx.goal) return notify('Save an upgrade goal for this slot first.')
      const cand = mergedDecisionCandidates(ctx.goal).find(c => c.id === target)
      if (!cand) return
      const updated = saveCandidateToGoal(ctx.goal, {
        id: cand.id,
        raw: cand.raw,
        name: cand.name,
        ...(cand.base ? { base: cand.base } : {}),
        rarity: cand.rarity,
        itemClass: cand.itemClass,
        ...(cand.askingPrice ? { askingPrice: { ...cand.askingPrice, league: cand.askingPrice.league || ctx.league, recordedAt: cand.askingPrice.recordedAt || Date.now() } } : {}),
        savedAt: Date.now(),
      })
      upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
      const saved = saveUpgradeGoals(upgradeGoalsStore.list)
      render()
      return notify(saved ? 'Saved ' + cand.name + ' to upgrade goal.' : 'Windows could not save the candidate.', saved)
    }
    case 'wb-goal-unsave-candidate': {
      if (!target) return
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
      if (!ctx.goal) return
      const updated = removeCandidateFromGoal(ctx.goal, target)
      upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
      const saved = saveUpgradeGoals(upgradeGoalsStore.list)
      render()
      return notify(saved ? 'Removed candidate from upgrade goal.' : 'Windows could not update the upgrade goal.', saved)
    }
    case 'wb-candidate-inspect': {
      if (!target) return
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
      const candidate = mergedDecisionCandidates(ctx.goal).find(row => row.id === target)
      if (!candidate) return
      if (candidate.raw !== state.inspected) invalidateWbPriceCheck()
      state.inspected = view.itemDraft = candidate.raw
      itemsState.editing = 0
      itemsState.paste = candidate.raw
      itemsState.panel = 'paste'
      view.itemError = ''
      persist()
      pobView.home = pobView.library = pobView.newBuild = false
      if (page !== 'builds') {
        choosePobTab('gear')
        nav('builds')
      } else {
        refreshPob()
      }
      if (desktop && preferences.character) {
        syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView)
      }
      return
    }
    case 'wb-plan-craft': {
      const slotHint = page === 'builds' ? itemsState.slot || undefined : undefined
      const preCtx = resolveWorkbenchDecisionContext(safeItem(state.inspected), slotHint)
      const cand = target ? mergedDecisionCandidates(preCtx.goal).find(row => row.id === target) : undefined
      const item = safeItem(cand ? cand.raw : state.inspected)
      const ctx = resolveWorkbenchDecisionContext(item, slotHint)
      const targetMods = [
        ...(ctx.goal?.requirements.length ? formatGoalRequirements(ctx.goal.requirements) : []),
        ...(ctx.goal?.buildTargets?.length ? formatBuildTargets(ctx.goal.buildTargets) : []),
      ]
      const finalMods = targetMods.length ? targetMods : (item?.modifiers.slice(0, 4) ?? [])
      const baseLabel = item?.base || item?.name || ctx.goalSlot || 'Craft'
      const budgetName = ctx.goalSlot && item?.base ? ctx.goalSlot + ' · ' + item.base : baseLabel
      try {
        const linked = openLinkedCraftBudget({
          name: budgetName,
          league: ctx.league,
          currency: ctx.goal?.budgetCurrency ?? activeCraft().currency,
          link: {
            ...(ctx.goal ? { goalId: ctx.goal.id } : {}),
            ...(ctx.buildId ? { buildId: ctx.buildId, buildName: ctx.buildName } : {}),
            ...(ctx.loadout ? { loadout: ctx.loadout } : {}),
            ...(ctx.goalSlot ? { slot: ctx.goalSlot } : {}),
            ...(item?.base ? { itemBase: item.base } : {}),
            ...(item?.itemLevel ? { itemLevel: Math.round(item.itemLevel) } : {}),
            ...(finalMods.length ? { targetMods: finalMods } : {}),
          },
        })
        if (ctx.goal && linked.id && ctx.goal.craftBudgetId !== linked.id) {
          const updated: UpgradeGoal = { ...ctx.goal, craftBudgetId: linked.id, updatedAt: Date.now() }
          upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
          saveUpgradeGoals(upgradeGoalsStore.list)
        }
        nav('craft')
        return notify('Opened linked craft budget for ' + budgetName + '.', true)
      } catch (error) {
        return notify(error instanceof Error ? error.message : String(error))
      }
    }
    case 'wb-open-linked-craft': {
      if (target) selectCraftBudget(target)
      return nav('craft')
    }
    case 'craft-return-workbench': {
      const link = activeCraft().link
      if (link?.buildId && preferences.characters.some(c => c.id === link.buildId) && preferences.character !== link.buildId) {
        if (!canChangeBuild()) return
        preferences.character = link.buildId
        resetBuildCaches()
        persistPreferences()
      }
      if (link?.slot) {
        intel.comparisonSlot = link.slot
        itemsState.slot = link.slot
      }
      itemsState.panel = 'inspect'
      upgradeGoalsStore.editorOpen = true
      pobView.home = pobView.library = pobView.newBuild = false
      choosePobTab('gear')
      nav('builds')
      if (desktop && preferences.character && !currentPobReport() && !intel.characterBusy) {
        void runPob(readCharacter, refreshPob)
      }
      if (desktop && preferences.character) {
        const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), itemsState.slot || undefined)
        const raws = mergedDecisionCandidates(ctx.goal).map(c => c.raw)
        if (raws.length) {
          syncGoalCandidatesPreview(raws, updateWorkbenchView, { source: workbenchBuild.source, slot: ctx.slot || undefined })
        }
      }
      return
    }
    case 'wb-apply-candidate': {
      const slotHint = page === 'builds' ? itemsState.slot || undefined : undefined
      const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), slotHint)
      const cand = mergedDecisionCandidates(ctx.goal).find(row => row.id === target)
      if (!cand) return
      if (cand.raw !== state.inspected) invalidateWbPriceCheck()
      state.inspected = view.itemDraft = cand.raw
      if (ctx.slot) intel.comparisonSlot = ctx.slot
      view.itemError = ''
      persist()
      return dispatch('wb-apply-draft')
    }
    case 'wb-shortlist-pick': {
      const candidate = workbenchBuild.shortlist.find(row => row.id === target)
      if (!candidate) return
      if (candidate.raw !== state.inspected) {
        invalidateWbPriceCheck()
        clearPobSwapRows()
      }
      state.inspected = view.itemDraft = candidate.raw
      itemsState.paste = candidate.raw
      view.itemError = ''
      persist()
      if (page === 'builds') {
        refreshPob()
        if (desktop && preferences.character) syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView)
      } else {
        ensureWbTradeLeagues()
        render()
        if (desktop) {
          void enrichItem(state.inspected, updateItemIntelligence)
          if (preferences.character) syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView)
        }
      }
      return
    }
    case 'wb-shortlist-remove': {
      workbenchBuild.shortlist = removeShortlist(workbenchBuild.shortlist, target)
      render()
      return
    }
    case 'wb-shortlist-clear': {
      workbenchBuild.shortlist = []
      render()
      return
    }
    case 'wb-paste-focus': {
      const box = document.getElementById('item-input') as HTMLTextAreaElement | null
      if (box) {
        box.focus()
        box.select()
      }
      return
    }
    case 'wb-paste-expand':
      view.workbenchPasteOpen = true
      render()
      document.getElementById('item-input')?.focus()
      return
    case 'wb-paste-collapse':
      view.workbenchPasteOpen = false
      render()
      return
    case 'wb-build-source': {
      if (target !== 'draft' && target !== 'saved') return
      workbenchBuild.source = target
      render()
      if (desktop && preferences.character) {
        const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
        const raws = mergedDecisionCandidates(ctx.goal).map(c => c.raw)
        if (raws.length) {
          syncGoalCandidatesPreview(raws, updateWorkbenchView, { source: target, slot: ctx.slot || undefined })
          return
        }
        if (state.inspected) {
          syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView, { source: target })
        }
      }
      return
    }
    case 'wb-open-planner': {
      if (preferences.character) {
        pobView.home = pobView.library = pobView.newBuild = false
        choosePobTab('gear')
      }
      nav('builds')
      return
    }
    case 'wb-apply-draft': {
      if (!desktop || intel.characterBusy) return
      const item = safeItem(state.inspected)
      const build = preferences.characters.find(row => row.id === preferences.character)
      const previewSnap = build ? workbenchBuild.bases.get(baseScopeKey(build.id, workbenchBuild.source)) : undefined
      const fallbackReport = previewSnap?.report ?? (build && intel.report?.id === build.id ? intel.report.data : undefined)
      if (!item || !build || !fallbackReport) return notify('Choose a build and inspect a valid item first.')
      const slot = resolveWorkbenchSlot(item, fallbackReport.slots, build.id, intel.comparisonSlot)
      if (!slot) return notify('Choose a target equipment slot first.')

      // Always verify the ACTUAL current draft target (its real equipped item, active loadout, and pre-equip check),
      // even when the Workbench preview source is currently set to Last save.
      let targetDraft: Awaited<ReturnType<typeof resolveDraftApplyTarget>>
      try {
        intel.characterBusy = true
        render()
        targetDraft = await resolveDraftApplyTarget(build.id, item.raw, slot)
      } catch (error) {
        return notify(error instanceof Error ? error.message : String(error))
      } finally {
        intel.characterBusy = false
        render()
      }
      if (!targetDraft.report.slots.includes(slot)) {
        return notify(slot + ' is not active in ' + build.name + '’s current draft.')
      }
      const draftImpact = summarizeBuildGearImpact(targetDraft.report, item)
      const confirm = buildDraftApplyConfirm({
        item,
        buildName: build.name,
        slot,
        draftReport: targetDraft.report,
        previewSource: workbenchBuild.source,
        hasDraft: targetDraft.hasDraft,
        draftImpact,
      })
      if (!await confirmAction(confirm.title, confirm.detail, confirm.confirmLabel)) return
      return runPob(async () => {
        const { addedId } = await applyWorkbenchCandidateToDraft(item.raw, build.id, slot)
        itemsState.panel = 'inspect'
        if (addedId) itemsState.selected = addedId
        pobView.home = pobView.library = pobView.newBuild = false
        choosePobTab('gear')
        nav('builds')
        notify('Equipped ' + item.name + ' in ' + slot + ' in ' + build.name + ' draft. Press Ctrl+Z to undo — Save stays separate.', true)
      }, refreshPob)
    }
    case 'guide-tab':
      if (target === 'guides' || target === 'risk') {
        view.guideTab = target
        render()
      }
      return
    case 'journal-cost-toggle':
      view.journalCostOpen = !view.journalCostOpen
      render()
      return
    case 'exchange-bag-toggle':
      view.bulkBagOpen = !view.bulkBagOpen
      updateExchange()
      if (view.bulkBagOpen) document.getElementById('bulk-bag-panel')?.scrollIntoView({ block: 'nearest' })
      return
    case 'exchange-tab':
      if (target === 'graphics') return loadGraphicsCache()
      directory.open = target === 'directory'
      if (target === 'official') view.exchangeTab = 'official'
      else if (target === 'directory') view.exchangeTab = 'directory'
      else if (target === 'price-check') {
        view.exchangeTab = 'price-check'
        if (desktop) {
          ensureWbTradeLeagues()
          if (state.inspected) void enrichItem(state.inspected, updateItemIntelligence)
        }
      }
      else view.exchangeTab = 'live'
      render()
      return
    case 'exchange-open-chart': {
      const currency = decodeURIComponent(target ?? '').trim()
      if (!currency) return
      selectGraphicsSeries(exchangeGraphics, [currency])
      exchangeGraphics.hidden.clear()
      exchangeGraphics.quoteCurrency = preferences.defaultCurrency
      if (currencyKey(currency) === currencyKey(exchangeGraphics.quoteCurrency)) {
        exchangeGraphics.quoteCurrency = exchangeGraphics.quoteCurrency === 'Exalted Orb' ? 'Chaos Orb' : 'Exalted Orb'
      }
      loadGraphicsCache()
      document.getElementById('exchange-tab-graphics')?.focus({ preventScroll: true })
      return
    }
    case 'gfx-toggle':
    case 'gfx-remove':
    case 'gfx-toggle-vis': {
      const clicked = decodeURIComponent(target ?? '').trim()
      if (!clicked) return
      const key = currencyKey(clicked)
      const selected = exchangeGraphics.series.some(currency => currencyKey(currency) === key)
      if (name === 'gfx-toggle-vis' && selected) {
        if (!exchangeGraphics.hidden.delete(key)) exchangeGraphics.hidden.add(key)
      } else if (selected && name !== 'gfx-toggle-vis') {
        selectGraphicsSeries(exchangeGraphics, exchangeGraphics.series.filter(currency => currencyKey(currency) !== key))
      } else if (!selected && name === 'gfx-toggle' && exchangeGraphics.series.length < graphicsCompareLimit) {
        selectGraphicsSeries(exchangeGraphics, [...exchangeGraphics.series, clicked])
      }
      updateExchange()
      if (name === 'gfx-remove') {
        const next = root.querySelector<HTMLElement>('.gfx-compared-row [data-action^="gfx-remove:"]') ?? document.getElementById('gfx-search')
        next?.focus({ preventScroll: true })
      }
      return
    }
    case 'gfx-preset':
      if (target === 'reset') Object.assign(exchangeGraphics, createExchangeGraphics(preferences.defaultCurrency))
      else if (target === 'trio') selectGraphicsSeries(exchangeGraphics, ['Divine Orb', 'Chaos Orb', 'Orb of Annulment'])
      else if (target === 'movers') {
        const movers = graphicsTopMovers(exchangeGraphics, view.market, activeEconomySnapshots(), activeEconomyLeague())
        if (!movers.length) return notify('No moves of at least 0.5% in this range and source.')
        selectGraphicsSeries(exchangeGraphics, movers)
      }
      exchangeGraphics.hidden.clear()
      updateExchange()
      return
    case 'gfx-quote':
      if (isTradeCurrency(target)) return dispatch('default-currency:' + target)
      return
    case 'gfx-scale': {
      const scale = graphicsScales.find(([key]) => key === target)?.[0]
      if (scale) exchangeGraphics.scale = scale
      updateExchange()
      return
    }
    case 'gfx-window':
      if (exchangeGraphics.source === 'ggg') {
        const window = graphicsHours.find(key => key === target)
        if (window) exchangeGraphics.hourlyWindow = window
      } else if (target === '1' || target === '3' || target === '7') {
        exchangeGraphics.windowDays = target === '1' ? 1 : target === '3' ? 3 : 7
      }
      updateExchange()
      return
    case 'gfx-source': {
      const source = graphicsSources.find(([key]) => key === target)?.[0]
      if (source) exchangeGraphics.source = source
      updateExchange()
      return
    }
    case 'gfx-opt': {
      const option = graphicsOptions.find(([key]) => key === target)?.[0]
      if (option) exchangeGraphics[option] = !exchangeGraphics[option]
      updateExchange()
      return
    }
    case 'gfx-cat': {
      const category = graphicsCategories.find(key => key === target)
      if (category) exchangeGraphics.category = category
      exchangeGraphics.pickerLimit = graphicsPickerPageSize
      updateExchange()
      const list = document.getElementById('gfx-picker-list')
      if (list) list.scrollTop = 0
      return
    }
    case 'gfx-more':
      exchangeGraphics.pickerLimit += graphicsPickerPageSize
      updateGraphicsPicker()
      root.querySelectorAll<HTMLElement>('.gfx-picker-row .chip')[exchangeGraphics.pickerLimit - graphicsPickerPageSize]?.focus({ preventScroll: false })
      return
    case 'gfx-refresh': return refreshGraphics()
    case 'exchange-refresh-all': return refreshGraphics(true)
    case 'exchange-switch-league': {
      const nextLeague = decodeURIComponent(target).trim()
      if (!nextLeague) return
      applySelectedExchangeLeague(nextLeague)
      if (page === 'exchange' && view.exchangeTab === 'live') {
        void loadEconomy(false, () => { updateExchange(); void hydrateOverlayBundle(false) })
      }
      return
    }
    case 'directory-feature':
      selectCurrencyGroup(target)
      directory.open = true
      view.exchangeTab = 'directory'
      if (page === 'exchange') render()
      else nav('exchange')
      return document.getElementById('directory-item')?.focus({ preventScroll: true })
    case 'directory-craft':
      craftView.material = directory.selected
      craftView.count = directory.quantity
      nav('craft')
      return document.getElementById('craft-material-name')?.focus()
    case 'directory-pair': {
      const pair = directoryPair(decodeURIComponent(target))
      if (!pair) return
      directory.open = false
      view.exchangeTab = 'official'
      Object.assign(view, { spend: pair.from, receive: pair.to, quantity: directory.quantity, exchangeQuery: '', exchangeTarget: '' })
      render()
      return document.getElementById('quantity')?.focus({ preventScroll: true })
    }
    case 'directory-copy': {
      const item = safeItem(state.inspected)
      const name = item && directoryName(priceLookup(item).name ?? '')
      if (!item || !name) return
      Object.assign(directory, { open: true, selected: name, group: '', query: '', quantity: String(itemQuantity(item)) })
      view.exchangeTab = 'directory'
      return nav('exchange')
    }
    case 'search-currency':
    case 'exchange-find': {
      const name = decodeURIComponent(target)
      const entry = page !== 'exchange' || id.startsWith('search-currency:') ? directoryName(name) : undefined
      if (entry) {
        Object.assign(directory, { open: true, selected: entry, group: '', query: '', quantity: '1' })
        view.exchangeTab = 'directory'
        nav('exchange')
        return document.getElementById('directory-item')?.focus({ preventScroll: true })
      }
      directory.open = false
      view.exchangeTab = 'official'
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
    case 'craft-studio-tab':
      if (craftStudio.tab === 'simulator') root.querySelectorAll<HTMLFormElement>(
        '#craft-simulator-form, #craft-staged-simulator-form, #craft-branching-simulator-form').forEach(captureCraftSimulatorDraft)
      if (!selectCraftStudioTab(target)) return
      render()
      document.getElementById('craft-studio-tab-' + target)?.focus({ preventScroll: true })
      if (target === 'catalog') void loadCraftCatalogInfo(() => { if (page === 'craft' && craftStudio.tab === 'catalog' && canRefresh()) render() })
      return
    case 'craft-catalog':
      return handleCraftCatalogAction(target, () => { if (page === 'craft' && craftStudio.tab === 'catalog') render() }, extra)
    case 'craft-reroll-prefill': {
      const preview = currentCraftEmulatorPreview()
      const ranges = preview && craftRerollRanges(preview, target)
      if (!ranges?.length) return
      if (!await confirmAction('Use these ranges in Calculator?', 'This replaces the reroll worksheet draft with these catalog bounds. It does not choose targets, assume a distribution or calculate odds.', 'Use these ranges')) return
      if (!seedCraftRerollRanges(ranges)) return notify('These bounds are not supported by the reroll worksheet.')
      craftStudio.tab = 'calculator'
      render()
      const details = root.querySelector<HTMLDetailsElement>('[data-details-key="craft-reroll-worksheet"]')
      if (details) { details.open = true; details.querySelector<HTMLElement>('summary')?.focus() }
      return
    }
    case 'craft-value-clear':
      clearCraftRollPreview()
      return render()
    case 'craft-value-copy': {
      const preview = currentCraftEmulatorPreview()
      if (preview) {
        const copy = copyCraftRollPreview(preview)
        if (copy) { await navigator.clipboard.writeText(copy); return notify('Hypothetical values copied.', true) }
      }
      return
    }
    case 'craft-preview-save-plan': {
      const preview = currentCraftEmulatorPreview()
      if (!preview?.steps.length) return
      try {
        const inserted = saveCraftEmulatorPlan(preview, craftRollValueNotes(preview))
        craftStudio.tab = 'inventory'
        render()
        const details = root.querySelector<HTMLDetailsElement>('[data-details-key="craft-preview-plans"]')
        if (details) { details.open = true; details.querySelector<HTMLElement>('summary')?.focus() }
        return notify(inserted ? 'Hypothetical plan saved, separate from your copied items.' : 'That exact plan is already saved.', true)
      } catch (error) { return notify(String(error instanceof Error ? error.message : error)) }
    }
    case 'craft-preview-pick-plan':
      showSavedCraftPlan(target)
      return render()
    case 'craft-preview-copy-plan': {
      const plan = savedCraftPlan(target)
      if (plan) { await navigator.clipboard.writeText(savedCraftPlanText(plan)); return notify('Hypothetical plan copied.', true) }
      return
    }
    case 'craft-preview-budget-plan': {
      const plan = savedCraftPlan(target)
      if (!plan) return
      try {
        createMaterialsOnlyBudget(plan.base + ' preview materials', savedCraftPlanMaterials(plan), preferences.league)
        craftStudio.tab = 'budget'
        render()
        return notify('Created a materials-only budget for one preview path.', true)
      } catch (error) { return notify(String(error instanceof Error ? error.message : error)) }
    }
    case 'craft-preview-remove-plan':
      if (savedCraftPlan(target) && await confirmAction('Remove this hypothetical plan?', 'Other plans, item snapshots, and budgets stay unchanged.', 'Remove plan')) {
        try { if (removeSavedCraftPlan(target)) render() }
        catch (error) { notify(String(error instanceof Error ? error.message : error)) }
      }
      return
    case 'craft-preview-export-plans':
      return downloadText('lumina-craft-plans.json', exportSavedCraftPlans(), 'application/json;charset=utf-8')
    case 'craft-inventory-select':
      if (selectCraftInventory(target)) render()
      return
    case 'craft-inventory-copy': {
      const entry = craftInventoryEntry(target)
      if (!entry) return
      await navigator.clipboard.writeText(entry.raw)
      return notify('Item snapshot copied.', true)
    }
    case 'craft-inventory-reference': {
      const entry = craftInventoryEntry(target)
      if (!entry) return
      try {
        const url = craftOfExileInventoryLink(entry.raw)
        if (!url) return notify('This item copy is too long for the site link. Copy its text and paste it into Craft of Exile manually.')
        if (!await confirmAction('Send item text to Craft of Exile?', 'This opens their website with this saved item text in the URL. The local note and other items will not be sent.', 'Send item text')) return
        return native.reference(url)
      } catch (error) { return notify(String(error instanceof Error ? error.message : error)) }
    }
    case 'craft-inventory-emulate': {
      const entry = craftInventoryEntry(target)
      if (!entry) return
      craftStudio.tab = 'emulator'
      render()
      return loadCraftEmulatorItem(entry.raw, () => {
        if (page === 'craft' && craftStudio.tab === 'emulator') render()
      })
    }
    case 'craft-inventory-remove':
      if (!craftInventoryEntry(target) ||
          !await confirmAction('Remove this craft snapshot?', 'Only this saved copy will be removed. Your game item and any exported copies stay unchanged.', 'Remove snapshot')) return
      if (removeCraftInventory(target)) render()
      return
    case 'craft-inventory-export':
      return downloadText('lumina-craft-inventory.json', exportCraftInventory(), 'application/json;charset=utf-8')
    case 'craft-budget-sim': {
      const seed = craftBudgetSimulatorSeed(activeCraft(), craftTotals())
      if (!seed) return notify('Price all materials and set a supported attempt limit first.')
      if (!await confirmAction('Prefill Simulator Strategy A?', 'This replaces the draft inputs for Strategy A with the saved materials cost, currency, attempt limit and any entered hit chance. It excludes the starting base and will not run a simulation.', 'Prefill Strategy A')) return
      if (!seedCraftSimulatorStrategyA(seed)) return notify('The simulator could not use this budget.')
      craftStudio.tab = 'simulator'
      render()
      document.getElementById('craft-studio-tab-simulator')?.focus()
      return
    }
    case 'craft-weighted-reset':
      resetCraftOddsCalculator()
      render()
      document.querySelector<HTMLElement>('[data-details-key="craft-weighted-odds"] summary')?.focus()
      return
    case 'craft-weighted-sim': {
      if (target !== 'a' && target !== 'b') return
      const form = root.querySelector<HTMLFormElement>('#craft-weighted-odds-form')
      const handoff = form && collectCraftOddsHandoff(form)
      if (!handoff) return notify('Calculate the odds for the current inputs before using them.')
      if (!setCraftSimulatorProbability(target, Number(handoff.percent), handoff.description)) return notify('The simulator could not use this probability.')
      craftStudio.tab = 'simulator'
      render()
      document.getElementById('craft-studio-tab-simulator')?.focus()
      return
    }
    case 'craft-for': {
      openQuickCraftBudget(decodeURIComponent(target).slice(0, 100), undefined, activeEconomyLeague())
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
    case 'craft-quick-material': {
      const added = quickAddCraftMaterial(decodeURIComponent(target))
      render()
      return notify(added.count + '× ' + added.name + ' in craft budget.', true)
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
      const { total, incomplete, prices, baseResolved } = craftTotals()
      if (incomplete || !Number.isFinite(total) || total <= 0 || total > 1e9) throw new Error('Finish pricing the budget before recording its cost.')
      const league = current.league || preferences.league || (view.market ? view.league : '') || 'Standard'
      const at = Date.now()
      const costs = [...prices, baseResolved].filter(row => row !== undefined)
      const hours = costs.flatMap(row => 'hour' in row && row.hour ? [row.hour] : [])
      const source = !hours.length ? 'manual' : costs.some(row => row.source === 'manual' || row.source === 'manual-exchange') ? 'mixed' : 'exchange'
      const observedAt = hours.length ? Math.min(...hours) * 1000 : at
      const label = 'Craft · ' + current.name + (current.attempts > 1 ? ' (' + current.attempts + ' attempts)' : '')
      if (recordEvents([{ at, kind: 'expense', text: label.slice(0, 240), value: { league, currency: current.currency, amount: total, observedAt, source } }])) {
        notify('Craft cost recorded in the active session.', true)
      }
      return
    }
    case 'atlas-route':
      if (atlasView.route !== target && atlasRoutes.some(route => route.id === target)) {
        atlasView.route = target
        const checklist = root.querySelector<HTMLElement>('[data-scroll-key="atlas-checklist"]')
        if (checklist) checklist.scrollTop = 0
        render()
      }
      return
    case 'batch-append': {
      const atlas = page === 'atlas'
      const current = (atlas ? atlasView.copy : view.riskDraft).trim()
      if (current && !/^Item Class:/i.test(current)) return notify('Start a batch with a full Waystone or Tablet copy.')
      const clip = (await navigator.clipboard.readText()).trim()
      if (!/^Item Class:/i.test(clip)) return notify('Copy a full Waystone or Tablet in English first.')
      const text = current ? current + '\n' + clip : clip
      const { error, rows } = readMapCopies(text, state.ignoredMapRisks)
      if (error || !rows) return notify(error || 'Check the copied items.')
      if (atlas) Object.assign(atlasView, { copy: text, checkedCopy: true })
      else Object.assign(view, { riskDraft: text, riskChecked: true })
      render()
      notify('Batch now contains ' + rows.length + (rows.length === 1 ? ' copy.' : ' copies.'), true)
      return
    }
    case 'batch-recent': {
      const current = page === 'atlas' ? atlasView.copy : view.riskDraft
      const recent = recentItems().filter(isMapItem)
      if (!recent.length) return notify('No recent Waystones or Tablets. Inspect one or paste copies here.')
      const text = recent.map(row => row.text).join('\n')
      if (text.length > 65_536) return notify('Recent map text exceeds the batch limit. Paste a smaller selection.')
      if (current.trim() && current.trim() !== text &&
          !await confirmAction('Load recent maps?', 'This replaces the current checker text with ' + recent.length + ' recent copies.', 'Load maps')) return
      if (page === 'atlas') Object.assign(atlasView, { copy: text, checkedCopy: true })
      else Object.assign(view, { riskDraft: text, riskChecked: true })
      return render()
    }
    case 'track-stone':
    case 'copy-stone': {
      const text = page === 'atlas' ? atlasView.copy : view.riskDraft
      const row = readMapCopies(text, state.ignoredMapRisks, 'original').rows?.[Number(target)]
      if (!row?.item || row.reason) return notify('Check the item again before continuing.')
      if (name === 'copy-stone') {
        await navigator.clipboard.writeText(row.item.raw)
        return notify('Copied ' + row.item.name + '.', true)
      }
      const label = waystoneName(row.item)
      if (!label) return
      const entry = mapStart(label)
      if (state.session && !state.session.finishedAt ? recordEvents([entry]) : startJournal('Mapping session', entry)) {
        render()
        notify('Timing ' + label + ' in Session Journal.', true)
      }
      return
    }
    case 'atlas-quick-run': {
      const label = decodeURIComponent(target ?? '').trim().slice(0, 160)
      if (!label) return
      if (!state.session || state.session.finishedAt) throw new Error('Start a Session Journal session first.')
      if (recordEvents([mapStart(label)])) {
        notify('Logged ' + label + ' to the active session.', true)
      }
      return
    }
    case 'atlas-clear-copy':
      atlasView.copy = ''
      atlasView.checkedCopy = false
      return render()
    case 'atlas-paste-check':
      return pasteClipboardInto('atlas-copy', clip => {
        atlasView.copy = clip
        atlasView.checkedCopy = true
        render()
        document.getElementById('atlas-copy')?.focus({ preventScroll: true })
        const parsed = safeItem(clip)
        notify(parsed ? 'Checked ' + parsed.name + '.' : 'Map modifiers checked.', true)
      })
    case 'atlas-copy-last': {
      const item = safeItem(state.inspected)
      if (!item || !isMapItem(item)) throw new Error('Inspect a Waystone or Tablet in Exchange → Item Price Check (or the overlay) first.')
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
    case 'copy-loot-highlight': {
      const rule = lootHighlightRule()
      if (!rule) return
      await navigator.clipboard.writeText(rule)
      return notify('Highlight block copied. No game settings changed.', true)
    }
    case 'atlas-copy-builder': {
      const form = root.querySelector<HTMLFormElement>('#atlas-stash-builder-form')
      if (!form) return
      const reviewed = atlasStashBuilderResult().regex
      applyAtlasStashBuilder(new FormData(form))
      const built = atlasStashBuilderResult()
      render()
      if (built.regex !== reviewed) return notify('Search updated. Review it before copying.')
      if (!built.regex || built.overLimit || built.error) return
      await navigator.clipboard.writeText(built.regex)
      return notify('Stash search copied (' + built.length + ' chars).', true)
    }
    case 'atlas-copy-regex': {
      const built = buildStashRegex(activeMapRiskIds(), atlasView.regexMode)
      if (!built.regex || built.overLimit) return
      await navigator.clipboard.writeText(built.regex)
      return notify('PoE2 stash regex copied (' + built.length + ' chars).', true)
    }
    case 'quit': return desktop ? native.quit() : undefined
    case 'account': return accountAction(target, updateAccount)
    case 'account-sync-build': {
      if (!desktop || intel.characterBusy) return
      const name = account.data.character?.data.character.name || account.character
      if (!name || !account.status?.scopes.length) return
      await ensureLibrary()
      const existing = planner.metas.find(row => row.source?.kind === 'ggg_account' && row.source.character.toLowerCase() === name.toLowerCase())
      if (existing && !await confirmSyncReplace(existing.id)) return
      return runPob(async () => {
        nav('builds')
        await applyPendingNotes()
        await syncFromAccount(name, existing?.id, true)
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    }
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
        return switchPobTab('tree', false, () => { void dispatch(command) })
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
    case 'saved-build': {
      const id = decodeURIComponent(target)
      if (!preferences.characters.some(row => row.id === id)) return notify('That build is no longer in the library.')
      if (intel.characterBusy) return notify('Wait for the active calculation to finish.')
      await selectPobBuild(id)
      if (preferences.character !== id) return notify(intel.characterError || 'Could not open the selected build.')
      return nav('builds')
    }
    case 'saved-craft': {
      const id = decodeURIComponent(target)
      if (!craftLibrary.budgets.some(row => row.id === id)) return notify('That budget is no longer saved.')
      selectCraftBudget(id)
      return nav('craft')
    }
    case 'saved-gear': {
      const key = decodeURIComponent(target)
      if (!state.gear.some(row => baselineKey(row) === key)) return notify('That baseline is no longer saved.')
      if (view.baselineDraft !== undefined && !await confirmAction('Open saved baseline?', 'This replaces the unsaved baseline text in the editor.', 'Open baseline')) return
      Object.assign(view, { gearEditor: key, baselineError: '', baselineDraft: undefined, baselineSlot: undefined, exchangeTab: 'price-check' })
      directory.open = false
      nav('exchange')
      const drawer = root.querySelector<HTMLDetailsElement>('.wb-baseline-drawer')
      if (drawer) drawer.open = true
      document.getElementById('gear-editor')?.focus()
      return
    }
    case 'saved-session': {
      const start = Number(target)
      const index = state.journalArchive.findIndex(row => row.startedAt === start)
      if (state.session?.startedAt !== start && index < 0) return notify('That session is no longer saved.')
      view.archiveIndex = state.session?.startedAt === start ? -1 : index
      view.journalQuery = ''
      view.journalLimit = 75
      view.journalFilter = 'all'
      nav('journal')
      return document.getElementById('journal-entries')?.scrollTo(0, 0)
    }
    case 'search-runs':
      view.journalQuery = ''
      view.journalLimit = 75
      view.journalFilter = 'runs'
      return nav('journal')
    case 'search-risk':
      view.guideTab = 'risk'
      return nav('guides')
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
      clearPobSwapRows()
      invalidateWbPriceCheck()
      view.itemDraft = ''
      state.inspected = ''
      view.itemError = ''
      invalidateItem()
      persist()
      return render()
    case 'wb-open-baseline': {
      const drawer = document.querySelector<HTMLDetailsElement>('.wb-baseline-drawer')
      if (drawer) drawer.open = true
      const input = document.getElementById('baseline-input')
      input?.scrollIntoView({ block: 'nearest' })
      input?.focus()
      return
    }
    case 'baseline': return inspect(true)
    case 'recent-item': {
      const index = Number(target)
      const entry = recentItems()[index]
      if (!entry) return
      const parsed = safeItem(entry.text)
      if (!parsed) return notify('That saved item copy could not be parsed.')
      const reopeningFromList = Boolean(document.activeElement?.closest('#recent-items'))
      selectItem(parsed)
      if (reopeningFromList) {
        view.workbenchPasteOpen = true
        view.recentOpen = true
        render()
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
      return sampleComparison(root, state)
    case 'compare-drops':
    case 'overlay-compare-drops': {
      const preview = name === 'overlay-compare-drops'
      const active = safeItem(preview ? overlayText ?? '' : state.inspected)
      if (!active || !isComparableGear(active) || active.flags.includes('Unidentified')) {
        await dispatch('open-item-price-check')
        notify('Inspect an identified piece of gear to compare drops.')
        return
      }
      if (preview && overlaySample) return sampleComparison(root, state)
      const targetGoal = resolveWorkbenchDecisionContext(active).goal
      const goal = targetGoal && matchingUpgradeGoals(active, [targetGoal])[0]
      const candidates = mergedDecisionCandidates(goal)
      return openDropCompare(root, {
        active, saved: state, goal, slot: preview ? overlayComparisonSlot : undefined, allowPaste: !preview,
        sources: [
          ...candidates.map(c => ({raw: c.raw, source: c.savedToGoal ? 'Saved goal' : 'Shortlist', askingPrice: c.askingPrice})),
          ...recentItems().map(c => ({raw: c.text, source: 'Recent'})),
        ],
        inspect(item) {
          if (!preview) { selectItem(item, undefined, true); return }
          overlayText = item.raw
          overlayComparisonSlot = undefined
          overlayTradeTune = { open: false, options: {} }
          const dialog = root.querySelector<HTMLDialogElement>('#preview-dialog[open]')
          if (dialog) dialog.innerHTML = renderPreviewDialog()
        },
      })
    }
    case 'baseline-item': {
      const item = safeItem(state.inspected)
      if (!item || !isComparableGear(item)) return
      view.baselineDraft = item.raw
      view.gearEditor = ''
      view.baselineSlot = baselineSlots.find(slot => !matchingBaseline(state.gear, item, slot)) ?? preferredBaseline(state, item)?.slot
      view.baselineError = ''
      render()
      const drawer = document.querySelector<HTMLDetailsElement>('.wb-baseline-drawer')
      if (drawer) drawer.open = true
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
        const draft = ensureWbPriceCheckDraft(item)
        if (draft) {
          const problem = draftProblem(draft)
          if (problem) return notify(problem)
          await navigator.clipboard.writeText(compilePriceCheckQuery(draft).summary)
        } else {
          await navigator.clipboard.writeText(tradeCriteria(item))
        }
        notify('Trade criteria copied.', true)
      }
      return
    }
    case 'trade': {
      const inspected = safeItem(state.inspected)
      if (inspected) {
        const draft = ensureWbPriceCheckDraft(inspected)
        if (draft) {
          const problem = draftProblem(draft)
          if (problem) return notify(problem)
          const compiled = compilePriceCheckQuery(draft)
          const url = (!wbPcDirty && wbPcResult?.trade_url) || compiled.fallbackUrl
          void navigator.clipboard.writeText(compiled.summary).catch(() => undefined)
          notify('Trade filters copied — opening PoE2 Trade.', true)
          return native.reference(url)
        }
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
      const text = safeItem(state.inspected)?.raw ?? null
      if (desktop) return native.preview(text)
      overlaySample = false
      overlayText = text
      overlayTab = 'item'
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      overlayFieldFilter = 'all'
      previewDirty = false
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.innerHTML = renderPreviewDialog()
      const sessionAtOpen = state.session?.startedAt
      dialog.addEventListener('close', () => {
        const needsRender = previewDirty || sessionAtOpen !== state.session?.startedAt
        previewDirty = false
        if (needsRender && dialog.isConnected) render()
      }, { once: true })
      return dialog.showModal()
    }
    case 'preview-economy': {
      if (desktop) return native.openOverlayTab('currency')
      previewConverterMenu = ''
      overlaySample = false
      overlayText = safeItem(state.inspected)?.raw ?? null
      overlayTab = 'currency'
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      previewDirty = false
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.innerHTML = renderPreviewDialog()
      const sessionAtOpen = state.session?.startedAt
      dialog.addEventListener('close', () => {
        const needsRender = previewDirty || sessionAtOpen !== state.session?.startedAt
        previewDirty = false
        if (needsRender && dialog.isConnected) render()
      }, { once: true })
      dialog.showModal()
      dialog.querySelector<HTMLInputElement>('#overlay-currency-query')?.focus()
      return
    }
    case 'default-currency': {
      if (!isTradeCurrency(target)) return
      if (!persistPreferences({ defaultCurrency: target })) return
      exchangeGraphics.quoteCurrency = target
      if (page === 'exchange') {
        if (view.exchangeTab === 'price-check') {
          updateExchangeContext()
          updateItemIntelligence()
        } else updateExchange()
      }
      else render()
      notify('Default currency set to ' + target + '.', true)
      return
    }
    case 'economy-proxy-settings':
      nav('settings')
      document.getElementById('ninja-proxy')?.focus()
      return
    case 'economy-board-category': {
      economyBoard.category = decodeURIComponent(target || 'All')
      resetEquipmentFilters()
      economyLookup.query = ''
      resetEconomyBoardPage()
      const search = document.querySelector<HTMLInputElement>('#economy-lookup-query')
      if (search) search.value = ''
      refreshLookupInPlace(true)
      document.querySelector('.eco-board-results')?.scrollTo(0, 0)
      return
    }
    case 'economy-board-quote':
      if (target === 'auto' || isTradeCurrency(target)) {
        economyBoard.quote = target
        resetEconomyBoardPage()
        updateExchange()
      }
      return
    case 'economy-board-source':
      if (setEconomyBoardSource(target)) {
        if (!['All', 'Pinned'].includes(economyBoard.category)) economyBoard.category = 'All'
        updateExchange()
      }
      return
    case 'economy-board-equipment-min-level':
    case 'economy-board-equipment-level':
    case 'economy-board-equipment-base': {
      const kind = name === 'economy-board-equipment-level' ? 'level' : name === 'economy-board-equipment-min-level' ? 'min-level' : 'base'
      if (setEquipmentFilter(kind, decodeURIComponent(target || ''))) refreshLookupInPlace(true)
      return
    }
    case 'economy-board-equipment-reset':
      resetEquipmentFilters()
      resetEconomyBoardPage()
      refreshLookupInPlace(true)
      document.getElementById('economy-board-equipment-base')?.focus({ preventScroll: true })
      return
    case 'economy-board-sort':
      if (setEconomyBoardSort(target)) {
        refreshLookupInPlace()
        document.querySelector('.eco-board-results')?.scrollTo(0, 0)
      }
      return
    case 'economy-board-more':
      expandEconomyBoard()
      return refreshLookupInPlace()
    case 'economy-board-pick': {
      const row = chooseEconomyBoardRow(economyBoardContext(), decodeURIComponent(target || ''))
      if (!row) return
      economyBoard.selected = row.id
      economyLookup.selected = row.name
      economyLookup.convertFrom = ''
      economyLookup.convertTo = ''
      refreshLookupInPlace()
      announceEconomyLookup('Selected ' + row.name + '.')
      if (window.innerWidth < 1060) document.getElementById('economy-market-detail')?.focus()
      return
    }
    case 'economy-board-copy': {
      const copy = economyBoardCopy(economyBoardContext(), decodeURIComponent(target || ''))
      if (copy) {
        await navigator.clipboard.writeText(copy)
        notify('Observed market rate copied.', true)
      }
      return
    }
    case 'economy-lookup-category': {
      const nextCat = decodeURIComponent(target ?? '')
      const previous = economyLookup.category
      economyLookup.category = economyLookup.category === nextCat ? '' : nextCat
      refreshLookupInPlace()
      if (!nextCat && previous) {
        const action = CSS.escape('economy-lookup-category:' + encodeURIComponent(previous))
        document.querySelector<HTMLElement>('[data-action="' + action + '"]')?.focus({ preventScroll: true })
      }
      return
    }
    case 'economy-lookup-pick': {
      economyLookup.selected = decodeURIComponent(target ?? '')
      economyLookup.convertFrom = ''
      economyLookup.convertTo = ''
      refreshLookupInPlace(true)
      announceEconomyLookup('Selected ' + economyLookup.selected + '.')
      return
    }
    case 'economy-conv-swap': {
      const fromEl = document.getElementById('economy-conv-from') as HTMLSelectElement | null
      const toEl = document.getElementById('economy-conv-to') as HTMLSelectElement | null
      const nextFrom = toEl?.value || economyLookup.convertTo || preferences.defaultCurrency
      const nextTo = fromEl?.value || economyLookup.convertFrom || economyLookup.selected || 'Divine Orb'
      economyLookup.convertFrom = nextFrom
      economyLookup.convertTo = nextTo
      const card = document.getElementById('economy-lookup-card')
      if (card) {
        card.innerHTML = economyLookupCard()
        card.querySelector<HTMLElement>('[data-action="economy-conv-swap"]')?.focus({ preventScroll: true })
      }
      announceEconomyLookup('Swapped direction: ' + nextFrom + ' to ' + nextTo + '.')
      return
    }
    case 'economy-lookup-qty': {
      const numeric = Number(target)
      if (!target || !Number.isFinite(numeric) || numeric <= 0) return
      economyLookup.quantity = target
      refreshLookupInPlace()
      return
    }
    case 'economy-lookup-copy': {
      const quote = economyLookupQuote()
      if (!quote) return notify('No observed rate in the selected league and default currency.')
      const source = quote.source === 'exchange' ? 'GGG Exchange' : 'poe.ninja'
      await navigator.clipboard.writeText('1 ' + quote.name + ' ≈ ' + formatTriRate(quote.rate) + ' ' + quote.currency +
        ' · ' + quote.league + ' · ' + source + ' · ' + snapshotTime(quote.observedAt))
      return notify('Rate copied.', true)
    }
    case 'economy-lookup-log': {
      if (!state.session || state.session.finishedAt) return
      const quote = economyLookupQuote()
      if (!quote || !Number.isFinite(quote.total) || quote.total <= 0 || quote.total > 1e15) {
        return notify('No valid stack value in the selected league and default currency.')
      }
      const { quantity, name, league, currency, source, observedAt, total } = quote
      if (recordEvents([{ at: Date.now(), kind: 'loot', text: quantity + ' × ' + name,
        value: { league, currency, source, observedAt, amount: total } }])) notify('Stack value logged in the session journal.', true)
      return
    }
    case 'economy-lookup-open': {
      const itemName = decodeURIComponent(target ?? '').trim()
      if (!itemName) return
      directory.open = false
      view.exchangeTab = 'live'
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
      view.bulkBagOpen = true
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
      const excluded = summary.missingByCurrency[currency]
      const observedTimes = summary.rows
        .filter(row => row.valuation.rates[currency] !== undefined)
        .map(row => row.valuation.observedAt)
        .filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts > 0)
      const observedAt = observedTimes.length ? Math.min(...observedTimes) : at
      const pricedSources = new Set(summary.rows
        .filter(row => row.valuation.rates[currency] !== undefined)
        .map(row => row.valuation.source)
        .filter((s): s is 'exchange' | 'poe.ninja' => s === 'exchange' || s === 'poe.ninja'))
      const bagSource = pricedSources.size > 1 ? 'mixed'
        : pricedSources.has('exchange') ? 'exchange'
          : pricedSources.has('poe.ninja') ? 'poe.ninja' : 'manual'
      const label = 'Bulk loot · ' + summary.rows.length + (summary.rows.length === 1 ? ' item' : ' items') +
        (excluded ? ' (' + excluded + ' unpriced excluded)' : '')
      if (recordEvents([{ at, kind: 'loot', text: label, value: { league: summary.league || 'Standard', currency, amount: total, observedAt, source: bagSource } }])) {
        notify('Logged bulk bag total to active session.', true)
      }
      return
    }
    case 'economy-pin-currency':
    case 'overlay-pin-currency': {
      const itemName = decodeURIComponent(target ?? '').trim()
      if (!itemName) return
      const toggled = togglePinnedCurrency(preferences.pinnedCurrencies, itemName)
      if (!persistPreferences({ pinnedCurrencies: toggled.next })) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
        refreshPreviewCurrencyCard(dialog)
      }
      if (page === 'exchange') updateExchange()
      notify(toggled.pinned ? 'Pinned ' + itemName + ' to overlay.' : 'Unpinned ' + itemName + '.', true)
      return
    }
    case 'overlay-default-currency': {
      if (!isTradeCurrency(target)) return
      if (!persistPreferences({ defaultCurrency: target })) return
      exchangeGraphics.quoteCurrency = target
      updateExchangeContext()
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const resolved = resolveOverlaySelection(overlayCurrencyQuery, overlayCurrencySelected, overlayText, bundle)
        const defaults = dialog.querySelector('#overlay-currency-defaults')
        if (defaults) defaults.innerHTML = overlayCurrencyDefaultPills(preferences.defaultCurrency, bundle.league ?? '')
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, resolved.selected, preferences.pinnedCurrencies)
        const res = dialog.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results)
        refreshPreviewCurrencyCard(dialog)
        const slot = dialog.querySelector('#overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
      }
      if (page === 'exchange') {
        if (view.exchangeTab === 'price-check') updateItemIntelligence()
        else updateExchange()
      }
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
        if (res) res.innerHTML = overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results)
        dialog.querySelector('.overlay-currency-directory')?.scrollTo(0, 0)
        refreshPreviewCurrencyCard(dialog)
        input?.focus()
      }
      return
    }
    case 'overlay-copy-conv': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      const pair = dialog && overlayConverterPair(dialog)
      const text = pair && overlayConversionCopyText(pair.from, pair.to, overlayCurrencyQty, previewOverlayBundle())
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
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
      if (target !== 'all' && target !== 'unclaimed' && target !== 'pinned' && target !== 'bosses' && target !== 'endgame') return
      overlayFieldFilter = target
      overlayFieldShowAll = false
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const filtersEl = dialog.querySelector('#overlay-field-filters')
        const list = dialog.querySelector('#overlay-field-list')
        const query = dialog.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
        if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(overlayFieldFilter, state)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter, overlayFieldShowAll)
      }
      return
    }
    case 'overlay-field-more':
    case 'overlay-field-less': {
      overlayFieldShowAll = name === 'overlay-field-more'
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      const list = dialog?.querySelector('#overlay-field-list')
      const query = dialog?.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
      if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter, overlayFieldShowAll)
      return
    }
    case 'overlay-field-reset': {
      overlayFieldFilter = 'all'
      overlayFieldShowAll = false
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const input = dialog.querySelector<HTMLInputElement>('#overlay-field-query')
        if (input) input.value = ''
        const filtersEl = dialog.querySelector('#overlay-field-filters')
        const list = dialog.querySelector('#overlay-field-list')
        if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(overlayFieldFilter, state)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, '', overlayFieldFilter, overlayFieldShowAll)
      }
      return
    }
    case 'overlay-pin-guide': {
      const guideId = decodeURIComponent(target ?? '')
      if (!guides.some(guide => guide.id === guideId)) return
      state.pinned = toggleEntry(state.pinned, guideId)
      if (!persist()) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const filtersEl = dialog.querySelector('#overlay-field-filters')
        const list = dialog.querySelector('#overlay-field-list')
        const query = dialog.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
        if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(overlayFieldFilter, state)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter, overlayFieldShowAll)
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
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
      const serial = ++overlayBundleSerial
      const source = effectiveEconomySource(preferences.proxy)
      const requestedLeague = preferences.league
      const bundle = await native.refreshOverlayEconomy(source, activeEconomyLeague() || undefined, true)
      if (serial !== overlayBundleSerial || effectiveEconomySource(preferences.proxy) !== source || preferences.league !== requestedLeague) return
      intel.overlaySnapshots = bundle.snapshots
      if (bundle.league && !preferences.league) {
        preferences.league = bundle.league
        persistPreferences()
      }
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      if (page === 'exchange') updateExchange()
      if (bundle.warning) notify(bundle.warning)
      else notify('poe.ninja prices refreshed.', true)
      return
    }
    case 'overlay-conv-menu': {
      if (target !== 'from' && target !== 'to') return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (!dialog) return
      if (previewConverterMenu === target) closePreviewConverterMenu()
      else {
        previewConverterMenu = target
        refreshPreviewCurrencyCard(dialog)
      }
      return
    }
    case 'overlay-conv-pick': {
      if (target !== 'from' && target !== 'to') return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      const picked = decodeURIComponent(extra).trim()
      if (!dialog || !picked) return
      if (target === 'from') overlayConvertFrom = picked
      else overlayConvertTo = picked
      closePreviewConverterMenu()
      refreshPreviewCurrencyCard(dialog)
      return
    }
    case 'overlay-conv-swap': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (!dialog) return
      const pair = overlayConverterPair(dialog)
      if (pair) {
        overlayConvertFrom = pair.to
        overlayConvertTo = pair.from
        refreshPreviewCurrencyCard(dialog)
      }
      return
    }
    case 'overlay-pick': {
      const picked = decodeURIComponent(target ?? '').trim()
      if (!picked) return
      overlayCurrencySelected = picked
      overlayConvertFrom = ''
      overlayConvertTo = ''
      closePreviewConverterMenu()
      previewRecentCurrencies = [picked, ...previewRecentCurrencies.filter(row => row.toLowerCase() !== picked.toLowerCase())].slice(0, 6)
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
      if (dialog?.open) {
        const bundle = previewOverlayBundle()
        const pop = dialog.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, picked, preferences.pinnedCurrencies)
        const res = dialog.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, picked)
        const recent = dialog.querySelector('#overlay-currency-recent')
        if (recent) recent.innerHTML = overlayRecentCurrencies(previewRecentCurrencies, picked)
        refreshPreviewCurrencyCard(dialog)
      }
      return
    }
    case 'overlay-start-session':
      if (startJournal('Mapping session')) {
        updateSessionChip()
        setHtml('preview-dialog', renderPreviewDialog())
        notify('Mapping session started.', true)
      }
      return
    case 'overlay-track-stone': {
      const label = waystoneName(safeItem(overlayText ?? ''))
      if (!label) return
      const entry = mapStart(label)
      if (state.session && !state.session.finishedAt ? recordEvents([entry]) : startJournal('Mapping session', entry)) {
        updateSessionChip()
        setHtml('preview-dialog', renderPreviewDialog())
        notify('Timing ' + label + ' in Session Journal.', true)
      }
      return
    }
    case 'overlay-stop-map':
    case 'overlay-log-map': {
      const entry = name === 'overlay-stop-map' ? mapStop(state.session) : mapStart(view.zone || '')
      if (entry && recordEvents([entry])) {
        const slot = root.querySelector('#preview-dialog[open] #overlay-session-slot')
        if (slot) slot.innerHTML = overlaySessionBar(state, preferences.defaultCurrency)
        notify(entry.kind === 'map' ? 'Map timer started.' : 'Map time recorded.', true)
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt, source: payload.source },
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
      if (!guides.some(guide => guide.id === guideId && isTrackedReward(guide))) return
      const campaign = activeCampaign(state)
      campaign.checked = toggleEntry(campaign.checked, guideId)
      if (!persist()) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) {
        const summary = dialog.querySelector('#overlay-field-summary')
        const list = dialog.querySelector('#overlay-field-list')
        const query = dialog.querySelector<HTMLInputElement>('#overlay-field-query')?.value ?? ''
        if (summary) summary.innerHTML = overlayFieldSummary(view.zone, state)
        if (list) list.innerHTML = overlayFieldGuides(view.zone, state, query, overlayFieldFilter, overlayFieldShowAll)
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
        const pair = overlayConverterPair(dialog)
        if (readout && pair) {
          readout.innerHTML = overlayConversionReadout(pair.from, pair.to, overlayCurrencyQty, bundle)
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
        closePreviewConverterMenu()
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
    case 'overlay-try-sample': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (!dialog) return
      overlaySample = true
      overlayText = SAMPLE_ITEM
      overlayTab = 'item'
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      dialog.innerHTML = renderPreviewDialog()
      return
    }
    case 'overlay-save-baseline': {
      const item = overlayText ? safeItem(overlayText) : undefined
      if (!item) return
      const latest = readState()
      const didSave = addFirstBaseline(latest, item, overlayComparisonSlot)
      if (didSave) saveStateSnapshot(latest)
      state.gear = latest.gear
      state.comparisonSlots = latest.comparisonSlots
      if (page === 'exchange') updateItemIntelligence()
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      if (didSave) notify('Saved ' + item.name + ' as your baseline.', true)
      return
    }
    case 'overlay-ignore-risk':
    case 'overlay-unignore-risk': {
      const id = decodeURIComponent(target ?? '')
      if (!id) return
      const rule = mapRiskRules.find(r => r.id === id)
      const ignoreNow = name === 'overlay-ignore-risk'
      const exists = state.ignoredMapRisks.includes(id)
      if ((ignoreNow && exists) || (!ignoreNow && !exists)) return
      state.ignoredMapRisks = ignoreNow
        ? [...state.ignoredMapRisks, id]
        : state.ignoredMapRisks.filter(entry => entry !== id)
      if (!persist()) return
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      if (page === 'atlas' || page === 'guides') {
        if (dialog) previewDirty = true
        else render()
      }
      notify((ignoreNow ? 'Ignored risk: ' : 'Restored risk: ') + (rule?.shortLabel ?? id), true)
      return
    }
    case 'overlay-save-goal': {
      const parsed = overlayText ? safeItem(overlayText) : undefined
      if (!parsed) return
      const goalId = decodeURIComponent(target ?? '')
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
      const updated = upsertUpgradeGoal(goals, nextGoal)
      if (!saveUpgradeGoals(updated)) {
        notify('Windows could not save Lumina’s upgrade goal.')
        return
      }
      replaceUpgradeGoals(updated, false)
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
      if (page === 'builds' || page === 'exchange' || page === 'home') {
        if (dialog) previewDirty = true
        else render()
      }
      notify(existing ? 'Removed item from ' + goal.slot + ' goal.' : 'Saved item to ' + goal.slot + ' goal.', true)
      return
    }
    case 'overlay-goal-trade': {
      const goal = readUpgradeGoals().find(entry => entry.id === decodeURIComponent(target))
      if (goal) return native.reference(buildUpgradeGoalTradeSearch(goal, activeEconomyLeague()).url)
      return
    }
    case 'overlay-goal-planner':
      return nav('builds')
    case 'overlay-page':
      if (target === 'guides' || target === 'builds' || target === 'exchange' || target === 'settings') return nav(target)
      return
    case 'close-overlay':
      return document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
    case 'overlay-clear-item': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (!dialog) return
      overlayText = null
      overlayComparisonSlot = undefined
      overlayTradeTune = { open: false, options: {} }
      dialog.innerHTML = renderPreviewDialog()
      dialog.querySelector<HTMLButtonElement>('[data-action="overlay-try-sample"]')?.focus({ preventScroll: true })
      return
    }
    case 'overlay-workbench':
      if (!overlayText) return
      return selectItem(parseItem(overlayText), overlayComparisonSlot)
    case 'overlay-compare-open': {
      if (!overlayText) return
      const item = safeItem(overlayText)
      if (!item) return
      document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
      return selectItem(item, overlayComparisonSlot, true, { dest: 'baselines' })
    }
    case 'overlay-compare-planner': {
      const item = overlayText ? safeItem(overlayText) : undefined
      if (!desktop || !item) return
      if (!canHandOffPobItem(item)) return
      const navAtStart = navigationRevision
      const request = ++pobPreviewRevision
      const ticket = await native.queuePobPricePreview(item.raw)
      if (request !== pobPreviewRevision || navAtStart !== navigationRevision || overlayText !== item.raw) return
      document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
      selectItem(item, undefined, true, { dest: 'pob-preview', previewTicket: ticket })
      return
    }
    case 'overlay-criteria': {
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog && await copyOverlayCriteria(dialog, overlayText)) notify('Trade criteria copied.', true)
      return
    }
    case 'group': {
      view.guideGroup = target
      const visible = filteredGuides()
      if (!visible.some(entry => entry.id === view.guide?.id)) view.guide = visible[0]
      return render()
    }
    case 'guide-scope':
      if (target === 'all' || target === 'unclaimed' || target === 'pinned' || target === 'zone') {
        view.guideScope = target
        const visible = filteredGuides()
        if (!visible.some(entry => entry.id === view.guide?.id)) view.guide = visible[0]
        return render()
      }
      return
    case 'guide-unclaimed': {
      toggleGuideUnclaimed()
      const visible = filteredGuides()
      if (!visible.some(entry => entry.id === view.guide?.id)) view.guide = visible[0]
      return render()
    }
    case 'guide-clear-search': {
      view.guideQuery = ''
      const input = document.getElementById('guide-search') as HTMLInputElement | null
      if (input) input.value = ''
      refreshGuidesInPlace()
      document.getElementById('guide-search')?.focus()
      return
    }
    case 'guide-reset-filters':
      view.guideQuery = ''
      view.guideGroup = 'All'
      view.guideScope = 'all'
      render()
      document.getElementById('guide-search')?.focus()
      return
    case 'guide-back-to-list': {
      const activeId = view.guide?.id ?? filteredGuides()[0]?.id
      const targetRow = activeId
        ? root.querySelector<HTMLButtonElement>('#guide-list [data-guide="' + CSS.escape(activeId) + '"]')
        : undefined
      ;(targetRow ?? document.getElementById('guide-search'))?.focus({ preventScroll: false })
      return
    }
    case 'delete-campaign': {
      if (state.campaigns.length <= 1 || !await confirmAction('Delete character checklist?', 'Claimed rewards and Atlas progress for ' + activeCampaign(state).name + ' will be removed from Lumina.', 'Delete checklist')) return
      removeCampaign(state)
      view.campaignError = ''
      view.guideUndo = undefined
      persist()
      render()
      root.querySelector<HTMLElement>('#campaign-select')?.focus()
      return
    }
    case 'guide-undo': {
      undoGuideClaim()
      return
    }
    case 'guide-check':
      return toggleGuideClaim(target)
    case 'pin': {
      const entry = guides.find(guide => guide.id === target)
      if (!entry) return
      const entriesBefore = filteredGuides()
      const idxBefore = entriesBefore.findIndex(item => item.id === target)
      const wasPinned = state.pinned.includes(target)
      state.pinned = toggleEntry(state.pinned, target)
      const nowPinned = !wasPinned
      if (view.guideScope === 'pinned' && !nowPinned) {
        view.guide = entriesBefore[idxBefore + 1] ?? entriesBefore[idxBefore - 1]
      } else {
        view.guide = entry
      }
      if (!persist()) return
      render()
      const msg = (nowPinned ? 'Pinned ' : 'Unpinned ') + entry.name + '.'
      announceGuideStatus(msg)
      notify(msg, true)
      if (view.guideScope === 'pinned' && !nowPinned) {
        root.querySelector<HTMLElement>('#guide-detail-heading, [data-action="guide-scope:all"]')?.focus({ preventScroll: true })
      }
      return
    }
    case 'wiki': {
      const entry = guides.find(guide => guide.id === target)
      if (entry) {
        const url = guideSources(entry)[0]?.url ?? 'https://www.poe2wiki.net/wiki/' + encodeURIComponent(entry.wiki)
        return native.reference(url)
      }
      return
    }
    case 'guide-risk-paste':
      return pasteClipboardInto('risk-input', clip => {
        view.riskDraft = clip
        view.riskChecked = true
        render()
        document.getElementById('risk-input')?.focus()
        const parsed = safeItem(clip)
        notify(parsed ? 'Checked ' + parsed.name + '.' : 'Map modifiers checked.', true)
      })
    case 'guide-risk-last': {
      const item = safeItem(state.inspected)
      if (!item || !isMapItem(item)) return notify('Inspect a Waystone or Tablet in Exchange → Item Price Check (or the overlay) first.')
      view.riskDraft = state.inspected
      view.riskChecked = true
      return render()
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
        const format = detectImportFormat(text)
        if (format || /\.(?:xml|txt)$/i.test(path) || text.trimStart().startsWith('<')) {
          const targetId = preferences.character && planner.syncMode === 'update' ? preferences.character : undefined
          if (!await confirmSyncReplace(targetId)) return
          const derivedName = path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') ?? ''
          return runPob(async () => {
            await applyPendingNotes()
            await importOrUpdateText(text, targetId ? '' : derivedName, targetId)
            resetBuildCaches()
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
    case 'pob-retry-library': {
      planner.listed = false
      return runPob(ensureLibrary, () => {
        if (page === 'builds') render()
      })
    }
    case 'pob-recover-meta': {
      if (!target) return
      return runPob(async () => {
        await applyPendingNotes()
        await recoverDamagedMeta(target)
        resetBuildCaches()
        notify('Recovered build from saved XML.', true)
      }, () => {
        if (page === 'builds') render()
      })
    }
    case 'pob-quarantine-draft': {
      if (!target) return
      if (!await confirmAction('Quarantine unreadable draft and open last save?', 'The damaged draft file will be moved aside so your last saved XML can open cleanly.', 'Quarantine draft')) return
      return runPob(async () => {
        await applyPendingNotes()
        await quarantineCorruptDraft(target)
        resetBuildCaches()
        notify('Quarantined damaged draft and loaded last saved build.', true)
      }, () => {
        if (page === 'builds') render()
      })
    }
    case 'pob-export-saved': {
      const id = target || preferences.character
      if (!id) return
      const xml = await plannerApi.exportSaved(id, false)
      const hint = planner.issues.find(i => i.id === id)?.name_hint ?? planner.metas.find(m => m.id === id)?.name ?? 'lumina-build'
      downloadText(hint.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48) + '.xml', xml, 'application/xml;charset=utf-8')
      return notify('Exported intact saved XML.', true)
    }
    case 'pob-tab':
      return switchPobTab(target, false)
    case 'planner-poeninja':
      return native.reference('https://poe.ninja/poe2/builds')
    case 'pob-home':
      if (target === 'close') pobView.home = false
      else if (target === 'open') pobView.home = true
      else pobView.home = !pobView.home
      if (!pobView.home) pobView.library = pobView.newBuild = false
      render()
      if (pobView.home) document.getElementById('pob-library-title')?.focus({ preventScroll: true })
      else root.querySelector<HTMLElement>('.planner-library-button')?.focus({ preventScroll: true })
      return
    case 'pob-open-build':
      if (target) return selectPobBuild(target)
      return
    case 'pob-library':
      if (target === 'import') {
        pobView.library = !pobView.library || pobView.newBuild || !preferences.characters.length
        pobView.newBuild = false
        if (pobView.library) loadSyncSources()
      } else {
        pobView.newBuild = !pobView.newBuild
        pobView.library = false
      }
      render()
      if (pobView.newBuild) {
        document.getElementById('pob-new-class')?.focus()
      } else if (pobView.library) {
        (document.getElementById('pob-library-forms-title')
          ?? document.getElementById('pob-sync-character')
          ?? document.querySelector<HTMLElement>('[data-action="pob-scan-pob"]')
          ?? document.getElementById('pob-text'))?.focus()
      }
      return
    case 'pob-sync-mode':
      if (target === 'new' || target === 'update') {
        planner.syncMode = target
        render()
      }
      return
    case 'pob-sync-notice-clear':
      planner.syncNotice = undefined
      return render()
    case 'pob-resync': {
      const id = preferences.character
      if (!desktop || !id || intel.characterBusy) return
      if (!await confirmSyncReplace(id)) return
      return runPob(async () => {
        await applyPendingNotes()
        await resyncCurrentBuild()
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    }
    case 'pob-sync-account': {
      if (!desktop || intel.characterBusy) return
      const select = document.getElementById('pob-sync-character') as HTMLSelectElement | null
      const chosen = select?.value || account.character
      if (!chosen) return notify('Select a PoE2 character first.')
      const targetId = preferences.character && planner.syncMode === 'update' ? preferences.character : undefined
      if (!await confirmSyncReplace(targetId)) return
      return runPob(async () => {
        await applyPendingNotes()
        await syncFromAccount(chosen, targetId, true)
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    }
    case 'pob-sync-account-connect':
      return accountAction('connect', refreshPob)
    case 'pob-sync-account-refresh':
      return accountAction('refresh', refreshPob)
    case 'pob-sync-open-account':
      return nav('account')
    case 'pob-scan-pob':
      return desktop ? scanLocalPobBuilds(refreshPob) : undefined
    case 'pob-import-file': {
      if (!desktop || !target || intel.characterBusy) return
      const filePath = decodeURIComponent(target)
      const targetId = preferences.character && planner.syncMode === 'update' ? preferences.character : undefined
      if (!await confirmSyncReplace(targetId)) return
      return runPob(async () => {
        await applyPendingNotes()
        await importFromPobFile(filePath, targetId)
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    }
    case 'pob-paste-clipboard':
      return pasteClipboardInto('pob-text', clip => {
        intel.importText = clip
        const hint = document.getElementById('pob-format-hint')
        if (hint) hint.textContent = importFormatLabel(detectImportFormat(clip)) || 'Pasted from clipboard.'
      })
    case 'pob-share':
    case 'pob-export': {
      if (exportingPob || intel.characterBusy) return
      const build = preferences.characters.find(row => row.id === (target || preferences.character))
      if (!build) return
      if (build.id === preferences.character && notesDirty()) {
        await runPob(applyPendingNotes, refreshPob)
      }
      exportingPob = true
      try {
        const share = name === 'pob-share'
        const data = await plannerApi.export(build.id, share)
        if (share) {
          await navigator.clipboard.writeText(data)
          return notify('PoB2 share code copied.', true)
        }
        downloadText(build.name.replace(/[^\p{L}\p{N}._ -]/gu, '-') + '.xml', data, 'application/xml;charset=utf-8')
      } finally {
        exportingPob = false
      }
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
        nav('builds')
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
    case 'pob-delete':
    case 'pob-delete-id': {
      const build = preferences.characters.find(row => row.id === (name === 'pob-delete-id' ? target : preferences.character))
      if (!build || intel.characterBusy) return
      if (!await confirmAction('Delete saved build?', build.name + ', its unsaved edits and its saved versions will be removed from Lumina on this PC.', 'Delete build')) return
      return runPob(async () => {
        const previous = preferences.character
        await deleteBuild(build.id)
        if (preferences.character !== previous) {
          resetBuildCaches()
          pobView.home = name === 'pob-delete-id'
          if (preferences.character) await readCharacter()
        }
        if (!preferences.characters.length) loadSyncSources()
        notify('Removed ' + build.name + '.', true)
      }, refreshPob)
    }
    case 'pob-duplicate': {
      const build = preferences.characters.find(row => row.id === (target || preferences.character))
      if (!build || intel.characterBusy) return
      return runPob(async () => {
        await applyPendingNotes()
        const copyName = await duplicateBuild(build.id)
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
        notify('Opened ' + copyName + '.', true)
      }, refreshPob)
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
      return runPob(async () => {
        await discardBuild()
        resetBuildCaches(true)
      }, refreshPob)
    }
    case 'pob-version-compare': {
      const version = planner.meta?.versions.find(row => row.id === target)
      if (!version || intel.characterBusy) return
      compareState.source = 'version'
      compareState.versionId = version.id
      return switchPobTab('compare', false, () => {
        void runPob(() => compareSelfSnapshot('version', version.id, version.label), refreshPob)
      })
    }
    case 'pob-version-restore': {
      const version = planner.meta?.versions.find(row => row.id === target)
      if (!version || intel.characterBusy) return
      if (planner.meta?.dirty && !await confirmAction('Restore ' + version.label + '?', 'Your unsaved changes will be replaced by this version. Save afterwards to keep it.', 'Restore version')) return
      return runPob(async () => {
        await restoreBuildVersion(version.id)
        resetBuildCaches(true)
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
      refreshPob()
      document.querySelector<HTMLElement>('[data-action="planner-sidebar"]')?.focus({ preventScroll: true })
      if (!saved) notify('Windows could not save the display settings. They apply until Lumina closes.')
      return
    }
    case 'planner-tree-attr': {
      const value = Number(target)
      if (value === 1 || value === 2 || value === 3) treeState.attribute = value
      const buttons = [...document.querySelectorAll<HTMLElement>('[data-action^="planner-tree-attr:"]')]
      if (buttons.length) {
        for (const button of buttons) {
          const active = button.dataset.action === 'planner-tree-attr:' + treeState.attribute
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        }
        const report = currentPlannerReport()
        if (report && pobView.tab === 'tree') syncPlannerTree(report, preferences.character, intel.characterBusy)
        return
      }
      return render()
    }
    case 'planner-loadout': {
      const character = currentPlannerReport()?.character
      if (!character?.loadout || intel.characterBusy) return
      if (target === 'cancel') {
        planner.loadoutForm = ''
        render()
        return document.getElementById('planner-loadout')?.focus()
      }
      if (target === 'copy' || target === 'rename') {
        planner.loadoutForm = target
        render()
        const field = document.getElementById('planner-loadout-name') as HTMLInputElement | null
        field?.focus()
        field?.select()
        return
      }
      if (target !== 'delete') return
      const name = character.loadout
      const next = character.loadouts.find(other => other !== name)
      if (!next) return
      if (!await confirmAction('Delete loadout?', 'Delete “' + name + '”: its passive tree and the gear, skill and config sets named for it. Lumina switches to “' +
        next + '”. Undo with Ctrl+Z until you leave the build.', 'Delete loadout')) return
      planner.loadoutForm = ''
      return applyCharacter({ kind: 'loadout', action: 'delete', name, next }, 'planner-loadout')
    }
    case 'planner-spec': {
      const report = currentPlannerReport()
      if (intel.characterBusy || !report) return
      const id = report.sets.tree.active
      if (target === 'new' || target === 'copy') return runPob(() => applyOps([{ kind: 'spec', action: target }]), refreshPob)
      if (target === 'reset') {
        if (!await confirmAction('Reset all passives?', 'Refund the passives in this tree, including ascendancy and weapon-set allocations. You can undo the reset with Ctrl+Z.', 'Reset all passives')) return
        if (currentPlannerReport() !== report || intel.characterBusy) return
        document.querySelector('.planner-spec-bar details')?.removeAttribute('open')
        return runPob(() => applyOps([{ kind: 'passive_reset' }], 'Reset all passives'), refreshPob)
      }
      if (target !== 'delete' || report.sets.tree.choices.length < 2) return
      const name = report.sets.tree.choices.find(row => row.id === id)?.name ?? 'this tree'
      if (!await confirmAction('Delete passive tree?', 'Delete “' + name + '” from this build. Undo with Ctrl+Z until you leave the build.', 'Delete tree')) return
      return runPob(() => applyOps([{ kind: 'spec', action: 'delete', id }]), refreshPob)
    }
    case 'planner-skill-main':
      if (!intel.characterBusy && Number(target) > 0) applyPlanner({ kind: 'skill', group: Number(target) })
      return
    case 'pob-diag-jump': {
      const report = currentPobReport()
      const idx = Number(target)
      const diag = report && Number.isInteger(idx) ? pobDiagnostics(report)[idx] : undefined
      const jump = diag?.action
      if (!jump) return
      const planned = currentPlannerReport()
      if (jump.tab === 'gear' && jump.slot && planned) {
        selectDiagnosticGearSlot(jump.slot, planned)
      } else if (jump.tab === 'skills') {
        const groupId = jump.gem?.group ?? jump.group
        if (groupId) {
          skillsState.collapsed.delete(groupId)
          skillsState.groupFilter = 'all'
          skillsState.groupQuery = ''
        }
      } else if (jump.tab === 'tree' && jump.treeQuery) {
        if (planned) treeState.query = jump.treeQuery
        else treeView.query = jump.treeQuery
      } else if (jump.tab === 'calculations' && jump.stat) {
        calcsState.query = jump.stat
      } else if (jump.tab === 'config' && jump.configSection) {
        configState.section = jump.configSection
        configState.query = ''
        configState.changedOnly = false
      }
      switchPobTab(jump.tab, false, () => {
        if (jump.tab === 'gear' && jump.slot) {
          const slotTarget = document.querySelector<HTMLElement>('[data-slot="' + CSS.escape(jump.slot) + '"]')
          slotTarget?.scrollIntoView({ block: 'nearest' })
          slotTarget?.focus({ preventScroll: true })
        } else if (jump.tab === 'skills') {
          const groupId = jump.gem?.group ?? jump.group
          if (jump.gem) {
            const gemEl = document.querySelector<HTMLElement>('[data-focus-key="gem-row:' + jump.gem.group + ':' + jump.gem.index + '"]')
            gemEl?.scrollIntoView({ block: 'nearest' })
            gemEl?.focus({ preventScroll: true })
          } else if (groupId) {
            document.querySelector<HTMLElement>('.planner-group[data-group="' + groupId + '"]')?.scrollIntoView({ block: 'nearest' })
          }
        } else if (jump.tab === 'tree' && jump.treeQuery) {
          (document.getElementById('planner-tree-search') ?? document.getElementById('pob-tree-search'))?.focus({ preventScroll: true })
        } else if (jump.tab === 'calculations') {
          if (planned) void loadCalcs()
          document.getElementById('planner-calc-search')?.focus({ preventScroll: true })
        } else if (jump.tab === 'config') {
          document.getElementById('planner-config-search')?.focus({ preventScroll: true })
        }
      })
      return
    }
    case 'planner-skills-add-toggle':
      skillsState.addOpen = !skillsState.addOpen
      refreshPob()
      if (skillsState.addOpen) document.getElementById('planner-active-search')?.focus({ preventScroll: true })
      return
    case 'planner-skills-active-level': {
      const lvl = Number(target)
      if (Number.isInteger(lvl) && lvl >= 1 && lvl <= 40) {
        skillsState.activeLevel = lvl
        refreshPob()
      }
      return
    }
    case 'planner-skills-filter': {
      if (target === 'all' || target === 'enabled' || target === 'dps' || target === 'set1' || target === 'set2' || target === 'set3') {
        skillsState.groupFilter = target
        refreshPob()
      }
      return
    }
    case 'planner-group-collapse': {
      const id = Number(target)
      if (id > 0) {
        if (skillsState.collapsed.has(id)) skillsState.collapsed.delete(id)
        else skillsState.collapsed.add(id)
        refreshPob()
      }
      return
    }
    case 'planner-skills-collapse-all': {
      const report = currentPlannerReport()
      if (report) {
        for (const g of report.skill_groups) skillsState.collapsed.add(g.id)
        refreshPob()
      }
      return
    }
    case 'planner-skills-expand-all':
      skillsState.collapsed.clear()
      refreshPob()
      return
    case 'planner-gem-max': {
      const found = gemKey(target, extra)
      if (!found || !isGemMaxable(found.gem)) return
      const level = gemSupportsLevel(found.gem) ? gemMaxTargetLevel(found.gem) : (found.gem.level ?? 1)
      const quality = gemSupportsQuality(found.gem) ? 20 : 0
      applyPlanner({ kind: 'gem', group: found.gem.group, index: found.gem.index, level, quality, enabled: found.gem.enabled })
      return
    }
    case 'planner-skills-buffs-toggle': {
      const report = currentPlannerReport()
      if (!report || intel.characterBusy) return
      const { keys } = collectEquippedBuffKeys(report)
      const nextOn = !skillsState.assumeBuffs
      skillsState.buffManual = true
      skillsState.lastSyncedBuffReport = report
      skillsState.assumeBuffs = nextOn
      invalidateSupportRank()
      inFlightRank = undefined
      if (keys.length) {
        return applyPlanner({ kind: 'smart_buffs', active: nextOn }, nextOn ? 'Enable skill & support buffs' : 'Disable skill & support buffs')
      }
      return refreshPob()
    }
    case 'planner-spirit-toggle':
      skillsState.spiritBreakdownOpen = !skillsState.spiritBreakdownOpen
      return refreshPob()
    case 'planner-skills-bulk': {
      const report = currentPlannerReport()
      const level = Number(target)
      const quality = Number(extra ?? 0)
      if (!report || intel.characterBusy || !Number.isInteger(level) || !Number.isInteger(quality)) return
      const ops = bulkGemOps(report, level, quality)
      if (!ops.length) {
        notify('All active gems are already at Lv ' + level + (quality ? ' · ' + quality + '% quality.' : '.'))
        return
      }
      const label = 'Set active gems Lv ' + level + (quality ? ' · ' + quality + '% Q' : '')
      return runPob(() => applyOps(ops, label), refreshPob)
    }
    case 'planner-group-move': {
      const report = currentPlannerReport()
      const from = Number(target)
      const delta = Number(extra)
      const to = from + delta
      if (!report || intel.characterBusy || !Number.isInteger(from) || !Number.isInteger(delta)) return
      if (to < 1 || to > report.skill_groups.length || to === from) return
      const moveIdx = (id: number) => id === from ? to : id === to ? from : id
      if (skillsState.picker) skillsState.picker = moveIdx(skillsState.picker)
      if (skillsState.activePicker) skillsState.activePicker.group = moveIdx(skillsState.activePicker.group)
      const nextCollapsed = new Set<number>()
      for (const cid of skillsState.collapsed) nextCollapsed.add(moveIdx(cid))
      skillsState.collapsed = nextCollapsed
      skillsState.rankSerial++
      return applyPlanner({ kind: 'move_group', from, to })
    }
    case 'planner-group-duplicate': {
      const group = currentPlannerReport()?.skill_groups.find(row => row.id === Number(target))
      if (!group || !group.editable || intel.characterBusy) return
      if (skillsState.picker > group.id) skillsState.picker++
      if (skillsState.activePicker && skillsState.activePicker.group > group.id) skillsState.activePicker.group++
      const nextCollapsed = new Set<number>()
      for (const cid of skillsState.collapsed) nextCollapsed.add(cid > group.id ? cid + 1 : cid)
      skillsState.collapsed = nextCollapsed
      skillsState.rankSerial++
      return applyPlanner({ kind: 'duplicate_group', group: group.id })
    }
    case 'planner-gem-buff': {
      const gem = gemKey(target, extra)?.gem
      if (!gem?.buff_keys?.length) return
      const nextOn = !gem.buff_active
      return applyPlanner({ kind: 'smart_buffs', active: nextOn, group: gem.group, index: gem.index }, (nextOn ? 'Enable ' : 'Disable ') + gem.name + ' buff')
    }
    case 'planner-gem-toggle': {
      const found = gemKey(target, extra)
      if (found) applyPlanner({
        kind: 'gem', group: found.gem.group, index: found.gem.index,
        level: found.gem.support ? 1 : (found.gem.level ?? 1),
        quality: found.gem.support ? 0 : (found.gem.quality ?? 0),
        enabled: !found.gem.enabled,
      })
      return
    }
    case 'planner-group-max': {
      const report = currentPlannerReport()
      const groupId = Number(target)
      if (!report || intel.characterBusy || !groupId) return
      const gems = report.gems.filter(g => g.group === groupId && isGemMaxable(g) && !isGemMaxed(g))
      if (!gems.length) return
      return runPob(() => applyOps(gems.map(g => ({
        kind: 'gem', group: g.group, index: g.index,
        level: gemSupportsLevel(g) ? gemMaxTargetLevel(g) : (g.level ?? 1),
        quality: gemSupportsQuality(g) ? 20 : 0,
        enabled: g.enabled,
      }))), refreshPob)
    }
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
      if (skillsState.picker === group.id) {
        skillsState.picker = 0
        skillsState.replaceIndex = 0
      } else if (skillsState.picker > group.id) {
        skillsState.picker--
      }
      if (skillsState.activePicker) {
        if (skillsState.activePicker.group === group.id) skillsState.activePicker = undefined
        else if (skillsState.activePicker.group > group.id) skillsState.activePicker.group--
      }
      const nextCollapsed = new Set<number>()
      for (const cid of skillsState.collapsed) {
        if (cid < group.id) nextCollapsed.add(cid)
        else if (cid > group.id) nextCollapsed.add(cid - 1)
      }
      skillsState.collapsed = nextCollapsed
      skillsState.rankSerial++
      return applyPlanner({ kind: 'remove_group', group: group.id })
    }
    case 'planner-gem-up':
    case 'planner-gem-down': {
      const found = gemKey(target, extra)
      if (!found) return
      const to = found.gem.index + (name === 'planner-gem-up' ? -1 : 1)
      if (to < 1 || !found.report.gems.some(row => row.group === found.gem.group && row.index === to)) return
      if (skillsState.picker === found.gem.group && skillsState.replaceIndex) {
        if (skillsState.replaceIndex === found.gem.index) skillsState.replaceIndex = to
        else if (skillsState.replaceIndex === to) skillsState.replaceIndex = found.gem.index
      }
      if (skillsState.activePicker?.group === found.gem.group) {
        if (skillsState.activePicker.index === found.gem.index) skillsState.activePicker.index = to
        else if (skillsState.activePicker.index === to) skillsState.activePicker.index = found.gem.index
      }
      skillsState.rankSerial++
      return applyPlanner({ kind: 'move_gem', group: found.gem.group, index: found.gem.index, to })
    }
    case 'planner-gem-jump': {
      const found = gemKey(target, extra)
      if (found) jumpToPlannerGem(found.gem.group, found.gem.index)
      return
    }
    case 'planner-gem-remove': {
      const found = gemKey(target, extra)
      if (found) {
        if (skillsState.picker === found.gem.group && skillsState.replaceIndex) {
          if (skillsState.replaceIndex === found.gem.index) {
            skillsState.replaceIndex = 0
          } else if (skillsState.replaceIndex > found.gem.index) {
            skillsState.replaceIndex--
          }
        }
        if (skillsState.activePicker?.group === found.gem.group) {
          if (skillsState.activePicker.index === found.gem.index) skillsState.activePicker = undefined
          else if (skillsState.activePicker.index > found.gem.index) skillsState.activePicker.index--
        }
        skillsState.rankSerial++
        applyPlanner({ kind: 'remove_gem', group: found.gem.group, index: found.gem.index })
      }
      return
    }
    case 'planner-skills-clear-filter':
      skillsState.groupFilter = 'all'
      skillsState.groupQuery = ''
      skillsState.jumpIndex = 0
      return refreshPob()
    case 'planner-weapon-set': {
      const set = Number(target)
      const report = currentPlannerReport()
      const maxSet = (report?.weapon_set_count ?? 2) >= 3 ? 3 : 2
      if ((set === 1 || set === 2 || (set === 3 && maxSet >= 3)) && report && report.weapon_set !== set && !intel.characterBusy) {
        applyPlanner({ kind: 'weapon_set', set })
      }
      return
    }
    case 'planner-gear-focus': {
      const slot = decodeURIComponent(target ?? '')
      const report = currentPobReport()
      if (!report?.equipment.some(item => item.slot === slot)) return
      const planned = currentPlannerReport()
      if (planned) {
        itemsState.editing = 0
        if (itemsState.narrowPane === 'side') itemsState.narrowPane = 'all'
        selectDiagnosticGearSlot(slot, planned)
      } else {
        pobView.gearSlot = slot
      }
      if (pobView.tab === 'gear') refreshPobPanel()
      return switchPobTab('gear', false, () => {
        const selector = planned ? 'button[data-slot="' + CSS.escape(slot) + '"]' :
          '[data-action="pob-slot-pick:' + CSS.escape(encodeURIComponent(slot)) + '"]'
        const button = document.querySelector<HTMLElement>(selector)
        button?.scrollIntoView({ block: 'nearest' })
        button?.focus({ preventScroll: true })
      })
    }
    case 'planner-items-view':
      if (target === 'doll' || target === 'list') itemsState.view = target
      return refreshPob()
    case 'planner-items-narrow-pane':
      if (target === 'all' || target === 'gear' || target === 'side') itemsState.narrowPane = target
      return refreshPob()
    case 'planner-items-panel':
      if (target === 'inspect' || target === 'paste' || target === 'craft' || target === 'unique') {
        if (target === 'paste' && itemsState.editing) { itemsState.editing = 0; itemsState.paste = '' }
        itemsState.panel = target
      }
      refreshPob()
      if (target === 'paste') {
        document.getElementById('planner-paste-text')?.focus({ preventScroll: true })
        const cand = safeItem(itemsState.paste.trim() || state.inspected)
        if (desktop && preferences.character && cand && isComparableGear(cand) && !cand.flags.includes('Unidentified')) {
          syncWorkbenchBuildPreview(cand.raw, updateWorkbenchView)
        }
      }
      if (target === 'unique') document.getElementById('planner-unique-search')?.focus({ preventScroll: true })
      return
    case 'planner-paste-compare': {
      const cand = safeItem(itemsState.paste)
      if (!cand) return notify('Paste a valid Path of Exile 2 item first.')
      if (cand.raw !== state.inspected) invalidateWbPriceCheck()
      state.inspected = view.itemDraft = cand.raw
      if (isComparableGear(cand) && !cand.flags.includes('Unidentified')) {
        workbenchBuild.shortlist = upsertShortlist(workbenchBuild.shortlist, cand)
      }
      persist()
      const host = document.getElementById('planner-paste-compare-host')
      if (host) host.innerHTML = pasteCompareBody()
      else refreshPob()
      if (desktop && preferences.character && isComparableGear(cand) && !cand.flags.includes('Unidentified')) {
        syncWorkbenchBuildPreview(cand.raw, updateWorkbenchView, { slot: itemsState.pasteSlot || itemsState.slot || undefined, force: true })
      }
      return
    }
    case 'planner-paste-price-check': {
      const cand = safeItem(itemsState.paste.trim() || state.inspected)
      if (!cand) return notify('Paste or select a valid item to price check.')
      return selectItem(cand, undefined, true)
    }
    case 'planner-items-paste-clip':
      return pasteClipboardInto('planner-paste-text', clip => {
        itemsState.paste = clip
      })
    case 'planner-item-select': {
      const id = Number(target) || 0
      itemsState.selected = id
      itemsState.pasteSlot = ''
      itemsState.panel = 'inspect'
      itemsState.anointQuery = ''
      const chosen = selectedPlannerItem()
      const slot = chosen?.slots[0] ?? ''
      itemsState.slot = slot
      const mainPane = page === 'builds' && pobView.tab === 'gear' ? document.querySelector<HTMLElement>('.planner-items-main') : null
      if (mainPane) {
        mainPane.querySelectorAll<HTMLElement>('.planner-doll-slot').forEach(el => {
          const active = Boolean(slot) && el.dataset.slot === slot
          el.classList.toggle('is-picked', active)
          el.querySelector<HTMLButtonElement>('.planner-doll-btn')?.setAttribute('aria-pressed', String(active))
        })
        mainPane.querySelectorAll<HTMLElement>('.planner-slot').forEach(el => {
          const active = Boolean(slot) && el.dataset.slot === slot
          el.classList.toggle('is-picked', active)
          el.querySelector<HTMLButtonElement>('.planner-slot-main')?.setAttribute('aria-pressed', String(active))
        })
        mainPane.querySelectorAll<HTMLElement>('.planner-stash-item').forEach(el => {
          const active = el.dataset.action === 'planner-item-select:' + id
          el.classList.toggle('is-picked', active)
          el.setAttribute('aria-pressed', String(active))
        })
        const caption = mainPane.querySelector<HTMLElement>('.planner-doll-caption')
        const report = currentPlannerReport()
        if (caption && report) {
          caption.outerHTML = dollCaption(report, preferences.character)
        }
        if (itemsState.stash === 'fits' && report) {
          const fitBtn = mainPane.querySelector<HTMLButtonElement>('[data-action="planner-stash-filter:fits"]')
          if (slot) {
            if (fitBtn) fitBtn.textContent = 'Fits ' + stripWeaponSetSlotSuffix(slot)
            else return refreshPob()
          } else if (fitBtn) {
            return refreshPob()
          }
          setHtml('planner-stash-rows', stashList(report))
        }
        redrawItemsSide()
        loadItemsData()
        return
      }
      return refreshPob()
    }
    case 'planner-item-slot':
    case 'planner-empty-slot': {
      const slot = decodeURIComponent(target ?? '')
      itemsState.panel = 'inspect'
      itemsState.editing = 0
      itemsState.pasteSlot = slot
      itemsState.slot = slot
      itemsState.selected = 0
      if (slot) {
        itemsState.stash = 'fits'
        itemsState.uniqueCategory = 'slot'
      }
      if (itemsCache.bases && slot) {
        const typeName = defaultCraftTypeForSlot(slot, itemsCache.bases.types)
        const type = itemsCache.bases.types.find(row => row.type === typeName)
        if (type) {
          craftState.type = type.type
          craftState.spec.base = type.bases[0]?.name ?? ''
          craftState.spec.prefixes = []
          craftState.spec.suffixes = []
          craftState.result = undefined
          craftState.error = ''
        }
      }
      refreshPob()
      return
    }
    case 'planner-clear-target-slot':
      itemsState.pasteSlot = ''
      if (itemsState.uniqueCategory === 'slot') itemsState.uniqueCategory = 'all'
      if (itemsState.stash === 'fits' && !itemsState.slot) itemsState.stash = 'all'
      return refreshPob()
    case 'planner-stash-filter':
      if (target === 'all' || target === 'equipped' || target === 'unused' || target === 'fits') itemsState.stash = target as StashFilter
      return refreshPob()
    case 'planner-stash-reset':
      itemsState.stash = 'all'
      itemsState.query = ''
      return refreshPob()
    case 'planner-unique-reset':
      itemsState.uniqueCategory = 'all'
      itemsState.uniqueQuery = ''
      redrawItemsSide()
      return
    case 'planner-stash-quick-equip': {
      const itemId = Number(target)
      const slot = itemsState.pasteSlot || itemsState.slot || ''
      if (itemId && slot && !intel.characterBusy) {
        itemsState.selected = itemId
        itemsState.slot = slot
        itemsState.pasteSlot = ''
        applyPlanner({ kind: 'equip', id: itemId, slot })
      }
      return
    }
    case 'planner-pool-equip': {
      const itemId = Number(target)
      const slot = decodeURIComponent(extra ?? '') || itemsState.pasteSlot || itemsState.slot || ''
      const report = currentPlannerReport()
      const item = report?.items.find(r => r.id === itemId)
      if (!item || !slot || intel.characterBusy) return
      itemsState.selected = item.id
      itemsState.slot = slot
      itemsState.pasteSlot = ''
      return applyPlanner({ kind: 'equip', id: item.id, slot }, 'Equip ' + item.name + ' in ' + slot)
    }
    case 'planner-pool-preview': {
      const report = currentPlannerReport()
      const itemId = Number(target)
      const slot = decodeURIComponent(extra ?? '') || itemsState.pasteSlot || itemsState.slot || ''
      const item = report?.items.find(r => r.id === itemId)
      const id = preferences.character
      if (!report || !item || !slot || !id) return
      itemsState.selected = item.id
      itemsState.slot = slot
      const entry: NonNullable<typeof itemsCache.swap> = { report, id: item.id, slot }
      itemsCache.swap = entry
      redrawItemsSide()
      void plannerApi.preview(id, { kind: 'gear', slot, item: item.text }).then(
        preview => { if (itemsCache.swap === entry && preferences.character === id) entry.preview = preview },
        error => { if (itemsCache.swap === entry && preferences.character === id) entry.failed = String(error instanceof Error ? error.message : error) },
      ).finally(() => { if (itemsCache.swap === entry && preferences.character === id) redrawItemsSide() })
      return
    }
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
      void plannerApi.preview(id, { kind: 'gear', slot, item: item.text }).then(
        preview => { if (itemsCache.swap === entry && preferences.character === id) entry.preview = preview },
        error => { if (itemsCache.swap === entry && preferences.character === id) entry.failed = String(error instanceof Error ? error.message : error) },
      ).finally(() => { if (itemsCache.swap === entry && preferences.character === id) redrawItemsSide() })
      return
    }
    case 'planner-item-impact': {
      const report = currentPlannerReport()
      const item = selectedPlannerItem()
      const slot = decodeURIComponent(target ?? '') || item?.slots[0] || ''
      const id = preferences.character
      if (!report || !item || !slot || !id) return
      itemsState.slot = slot
      const entry: NonNullable<typeof itemsCache.swap> = { report, id: item.id, slot, kind: 'impact' }
      itemsCache.swap = entry
      redrawItemsSide()
      void plannerApi.preview(id, { kind: 'unequip', slot }).then(
        preview => { if (itemsCache.swap === entry && preferences.character === id) entry.preview = preview },
        error => { if (itemsCache.swap === entry && preferences.character === id) entry.failed = String(error instanceof Error ? error.message : error) },
      ).finally(() => { if (itemsCache.swap === entry && preferences.character === id) redrawItemsSide() })
      return
    }
    case 'planner-item-price-check': {
      const item = selectedPlannerItem()
      const report = currentPlannerReport()
      const buildId = preferences.character
      if (!item) return
      const raw = withItemClass(item)
      const parsed = safeItem(raw)
      if (!parsed) return notify('Lumina could not parse this item for price check.')
      const slot = itemsState.slot || item.slots[0] || ''
      view.itemDraft = raw
      state.inspected = raw
      if (isComparableGear(parsed) && !parsed.flags.includes('Unidentified')) {
        workbenchBuild.shortlist = upsertShortlist(workbenchBuild.shortlist, parsed)
      }
      if (buildId && slot && report?.slots.includes(slot)) {
        rememberWorkbenchSlot(buildId, itemClassKey(parsed), slot)
      }
      directory.open = false
      view.exchangeTab = 'price-check'
      ensureWbTradeLeagues()
      ensureWbPriceCheckDraft(parsed)
      nav('exchange')
      void runWbPriceCheck(false)
      return
    }
    case 'planner-item-plan-craft': {
      const item = selectedPlannerItem()
      const report = currentPlannerReport()
      const buildId = preferences.character
      const build = preferences.characters.find(row => row.id === buildId)
      if (!item || !report || !buildId || !build) return
      const slot = (itemsState.slot || item.slots[0] || 'Gear').replace(/ (?:Swap|Set 3)$/, '')
      const goal = findUpgradeGoal(upgradeGoalsStore.list, buildId, report.character?.loadout, slot)
      const info = itemsCache.info?.id === item.id ? itemsCache.info.info : undefined
      const budgetName = slot + ' · ' + (item.base || item.name)
      try {
        const linked = openLinkedCraftBudget({
          name: budgetName,
          league: activeEconomyLeague(),
          currency: goal?.budgetCurrency ?? activeCraft().currency,
          link: {
            ...(goal ? { goalId: goal.id } : {}),
            buildId,
            buildName: build.name,
            ...(report.character?.loadout ? { loadout: report.character.loadout } : {}),
            slot,
            ...(item.base ? { itemBase: item.base } : {}),
            ...(info?.level ? { itemLevel: info.level } : {}),
            targetMods: info?.lines.filter(l => l.kind === 'explicit').slice(0, 4).map(l => l.text) ?? [],
          },
        })
        if (goal && linked.id && goal.craftBudgetId !== linked.id) {
          const updated: UpgradeGoal = { ...goal, craftBudgetId: linked.id, updatedAt: Date.now() }
          upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
          saveUpgradeGoals(upgradeGoalsStore.list)
        }
        nav('craft')
        notify('Opened Craft Bench budget linked to ' + build.name + ' (' + slot + ').', true)
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error))
      }
      return
    }
    case 'planner-item-craft-slot': {
      const item = selectedPlannerItem()
      const slot = decodeURIComponent(target ?? '') || item?.slots[0] || itemsState.slot || ''
      const report = currentPlannerReport()
      const id = preferences.character
      itemsState.pasteSlot = slot
      itemsState.slot = slot
      itemsState.panel = 'craft'
      itemsCache.draftSwap = undefined
      craftState.modQuery = ''
      craftState.modTag = 'all'
      craftState.unmatched = []
      craftState.sourceName = ''
      craftState.error = ''
      if (item && id) {
        const serial = ++craftState.serial
        craftState.pending = true
        craftState.result = undefined
        craftState.sourceName = item.name || item.base
        refreshPob()
        const basesReady = itemsCache.bases
          ? Promise.resolve(itemsCache.bases)
          : plannerApi.itemBases(id).then(bases => {
              if (preferences.character === id) itemsCache.bases = bases
              return bases
            })
        void Promise.all([plannerApi.craftFromItem(id, item.id), basesReady]).then(([res]) => {
          if (serial !== craftState.serial || preferences.character !== id) return
          craftState.type = res.type
          craftState.spec = { ...res.spec }
          craftState.result = res.result
          craftSpecFor(res.result)
          craftState.unmatched = res.unmatched ?? []
          craftState.sourceName = item.name || item.base
          craftState.error = ''
          craftState.pending = false
          redrawItemsSide()
          const liveReport = currentPlannerReport()
          if (liveReport) {
            const fitSlot = firstFittingSlot(liveReport, craftState.type, [slot, itemsState.pasteSlot, itemsState.slot])
            if (fitSlot) requestCraftSwap(liveReport, id, fitSlot)
          }
        }, error => {
          if (serial !== craftState.serial || preferences.character !== id) return
          craftState.pending = false
          craftState.error = failure(error)
          redrawItemsSide()
        })
        return
      }
      if (itemsCache.bases) {
        const typeName = defaultCraftTypeForSlot(slot, itemsCache.bases.types)
        const type = itemsCache.bases.types.find(row => row.type === typeName) ?? itemsCache.bases.types[0]
        if (type) {
          craftState.type = type.type
          craftState.spec.base = type.bases[0]?.name ?? ''
          craftState.spec.prefixes = []
          craftState.spec.suffixes = []
          craftState.result = undefined
        }
        runCraft()
      } else if (report) {
        craftState.spec.base = ''
        craftState.spec.prefixes = []
        craftState.spec.suffixes = []
        craftState.result = undefined
        refreshPob()
        return
      }
      return refreshPob()
    }
    case 'planner-item-duplicate': {
      const item = selectedPlannerItem()
      if (!item || intel.characterBusy) return
      return addPlannerItem(item.text, '', 'Duplicate ' + item.name)
    }
    case 'planner-item-return-slot': {
      const slot = decodeURIComponent(target ?? '')
      if (!slot) return
      const btn = document.querySelector<HTMLElement>('.planner-doll-btn[data-slot="' + CSS.escape(slot) + '"], .planner-slot-main[data-slot="' + CSS.escape(slot) + '"]')
      if (btn) {
        btn.scrollIntoView({ block: 'center' })
        btn.focus()
      }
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
      refreshPob()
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
      const name = itemsCache.anoints?.find(row => row.id === node)?.name ?? itemsCache.anointRank?.result?.rows.find(row => row.id === node)?.name
      itemsState.anointQuery = ''
      return applyPlanner({ kind: 'anoint', id: item.id, node }, node ? 'Anoint ' + item.name + ' · ' + (name ?? 'notable') : 'Remove anoint · ' + item.name)
    }
    case 'planner-anoint-metric': {
      itemsState.anointMetric = target === 'TotalEHP' ? 'TotalEHP' : 'FullDPS'
      itemsState.anointOpen = true
      const report = currentPlannerReport()
      const id = preferences.character
      if (report && id) loadRankedAnoints(report, id)
      redrawItemsSide()
      return
    }
    case 'planner-rune-sockets': {
      const item = selectedPlannerItem()
      const sockets = Number(target)
      if (!item || intel.characterBusy || !Number.isInteger(sockets) || sockets < 0) return
      const domRunes = [...root.querySelectorAll<HTMLSelectElement>('.planner-rune-select')]
        .sort((a, b) => Number(a.dataset.runeSlot) - Number(b.dataset.runeSlot))
        .map(sel => sel.value)
      const cachedRunes = (itemsCache.runes?.id === item.id ? itemsCache.runes.data?.runes : undefined)
        ?? (itemsCache.info?.id === item.id ? itemsCache.info.info?.runes : undefined)
        ?? []
      const currentRunes = domRunes.length ? domRunes : cachedRunes
      const runes = Array.from({ length: sockets }, (_, i) => currentRunes[i] ?? '')
      return applyPlanner({ kind: 'socket_runes', id: item.id, sockets, runes }, 'Set ' + item.name + ' to ' + sockets + ' sockets')
    }
    case 'planner-craft-mod-tag': {
      craftState.modTag = (target || 'all') as CraftModTag
      if (craftState.result) {
        setHtml('planner-craft-affix-rows', craftAffixRowsHtml(craftState.result, intel.characterBusy))
      }
      root.querySelectorAll<HTMLButtonElement>('[data-action^="planner-craft-mod-tag:"]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.action === 'planner-craft-mod-tag:' + craftState.modTag))
      })
      return
    }
    case 'planner-unique-cat': {
      const cat = (target ?? 'all') as UniqueCategoryFilter
      itemsState.uniqueCategory = cat
      redrawItemsSide()
      return
    }
    case 'planner-unique-pick': {
      const unique = decodeURIComponent(target ?? '')
      const id = preferences.character
      if (!unique || !id) return
      const serial = ++uniquePickSerial
      itemsCache.draftSwap = undefined
      void plannerApi.unique(id, unique).then(result => {
        if (serial !== uniquePickSerial || preferences.character !== id) return
        itemsCache.unique = { id: unique, name: result.name, text: result.text }
      }, error => {
        if (serial === uniquePickSerial) notify(String(error instanceof Error ? error.message : error))
      }).finally(() => {
        if (serial === uniquePickSerial) redrawItemsSide()
      })
      return
    }
    case 'planner-unique-preview': {
      const report = currentPlannerReport()
      const unique = itemsCache.unique
      const slot = document.querySelector<HTMLSelectElement>('#planner-unique-slot')?.value || itemsState.pasteSlot || itemsState.slot || ''
      const id = preferences.character
      if (!report || !unique || !id) return
      if (!slot) return notify('Choose a target slot in the dropdown to preview on your build.')
      itemsState.pasteSlot = slot
      const entry: NonNullable<typeof itemsCache.draftSwap> = { report, key: 'unique:' + unique.id, slot, title: unique.name }
      itemsCache.draftSwap = entry
      redrawItemsSide()
      void plannerApi.preview(id, { kind: 'gear', slot, item: unique.text }).then(
        preview => { if (itemsCache.draftSwap === entry && preferences.character === id) entry.preview = preview },
        error => { if (itemsCache.draftSwap === entry && preferences.character === id) entry.failed = String(error instanceof Error ? error.message : error) },
      ).finally(() => { if (itemsCache.draftSwap === entry && preferences.character === id) redrawItemsSide() })
      return
    }
    case 'planner-unique-add': {
      const unique = itemsCache.unique
      const slot = document.querySelector<HTMLSelectElement>('#planner-unique-slot')?.value ?? ''
      if (!unique || intel.characterBusy) return
      itemsState.pasteSlot = slot
      itemsCache.draftSwap = undefined
      return addPlannerItem(unique.text, slot, (slot ? 'Equip ' : 'Add ') + unique.name)
    }
    case 'planner-craft-best-tiers': {
      const result = craftState.result
      if (!result || !result.crafted) return
      for (const kind of ['prefixes', 'suffixes'] as const) {
        craftState.spec[kind] = craftState.spec[kind].map(affix => {
          if (!affix.id) return affix
          const found = findTier(result, affix.id)
          if (!found) return affix
          return { ...affix, id: bestTier(found.series, craftState.spec.ilvl).id }
        })
      }
      runCraft()
      redrawItemsSide()
      return
    }
    case 'planner-craft-max-rolls': {
      if (!craftState.result?.crafted) return
      for (const kind of ['prefixes', 'suffixes'] as const) {
        craftState.spec[kind] = craftState.spec[kind].map(affix => (affix.id ? { ...affix, range: 1 } : affix))
      }
      runCraft()
      redrawItemsSide()
      return
    }
    case 'planner-craft-clear': {
      if (!craftState.result?.crafted) return
      craftState.spec.prefixes = craftState.spec.prefixes.map(() => ({ id: '', range: 0.5 }))
      craftState.spec.suffixes = craftState.spec.suffixes.map(() => ({ id: '', range: 0.5 }))
      itemsCache.draftSwap = undefined
      runCraft()
      redrawItemsSide()
      return
    }
    case 'planner-craft-preview': {
      const report = currentPlannerReport()
      const slot = decodeURIComponent(target ?? '') || itemsState.pasteSlot || itemsState.slot || ''
      const id = preferences.character
      if (!report || !craftState.result || !id || craftState.pending || craftState.error) return
      if (!slot) return notify('Select an equipment slot first to preview stats.')
      itemsState.pasteSlot = slot
      requestCraftSwap(report, id, slot)
      redrawItemsSide()
      return
    }
    case 'planner-craft-add-pool':
    case 'planner-craft-add': {
      const result = craftState.result
      if (!result || intel.characterBusy || craftState.pending || craftState.error) return
      itemsCache.draftSwap = undefined
      return addPlannerItem(
        result.text,
        '',
        'Craft ' + result.name,
        'Crafted ' + result.name + ' — added to your build item pool.',
      )
    }
    case 'planner-craft-equip': {
      const result = craftState.result
      const slot = decodeURIComponent(target ?? '') || itemsState.pasteSlot || itemsState.slot || ''
      if (!result || !slot || intel.characterBusy || craftState.pending || craftState.error) return
      itemsCache.draftSwap = undefined
      return addPlannerItem(
        result.text,
        slot,
        'Craft & equip ' + result.name + ' · ' + slot,
        'Crafted and equipped ' + result.name + ' in ' + slot + '.',
      )
    }
    case 'planner-support-open': {
      const group = Number(target) || 0
      const report = currentPlannerReport()
      skillsState.activePicker = undefined
      if (!group) {
        closeSupportPicker(true)
        return
      }
      skillsState.pickerReturnFocusKey = lastDispatchedFocusKey ||
        (skillsState.picker === group && skillsState.pickerReturnFocusKey) || ('add-support:' + group)
      skillsState.picker = group
      skillsState.replaceIndex = 0
      skillsState.query = ''
      skillsState.pickerCursor = 0
      skillsState.rankSerial++
      if (report) skillsState.metric = bestDpsMetricForGroup(report, group)
      refreshPob()
      focusSkillsPicker('planner-support-search', 'planner-support-rows')
      return
    }
    case 'planner-support-cancel-replace': {
      const returnKey = skillsState.pickerReturnFocusKey
      skillsState.replaceIndex = 0
      skillsState.query = ''
      skillsState.pickerCursor = 0
      skillsState.pickerReturnFocusKey = ''
      skillsState.rankSerial++
      refreshPob()
      if (returnKey) restoreSkillsPickerFocus(returnKey)
      else focusSkillsPicker('planner-support-search', 'planner-support-rows')
      return
    }
    case 'planner-support-replace': {
      const group = Number(target) || 0
      const gemIndex = Number(extra) || 0
      const report = currentPlannerReport()
      if (!group || !gemIndex || !report) return
      skillsState.activePicker = undefined
      if (skillsState.picker === group && skillsState.replaceIndex === gemIndex) {
        closeSupportPicker(true)
        return
      }
      skillsState.pickerReturnFocusKey = lastDispatchedFocusKey || ('gem-row:' + group + ':' + gemIndex)
      skillsState.picker = group
      skillsState.replaceIndex = gemIndex
      skillsState.query = ''
      skillsState.pickerCursor = 0
      skillsState.sort = 'gain'
      skillsState.rankSerial++
      skillsState.metric = bestDpsMetricForGroup(report, group)
      refreshPob()
      focusSkillsPicker('planner-support-search', 'planner-support-rows')
      return
    }
    case 'planner-support-filter':
      if (['all', 'lineage', 'normal', 'legacy', 'utility'].includes(target)) {
        skillsState.filter = target as GemFilter
        skillsState.pickerCursor = 0
      }
      refreshPob()
      return resetPickerScroll('planner-support-rows')
    case 'planner-support-color':
      if (['all', '1', '2', '3'].includes(target)) {
        skillsState.colorFilter = target as GemColorFilter
        skillsState.pickerCursor = 0
      }
      refreshPob()
      return resetPickerScroll('planner-support-rows')
    case 'planner-support-sort':
      if (target === 'gain' || target === 'name') {
        skillsState.sort = target
        skillsState.pickerCursor = 0
      }
      refreshPob()
      return resetPickerScroll('planner-support-rows')
    case 'planner-support-add': {
      const report = currentPlannerReport()
      const group = Number(target)
      const gemId = decodeURIComponent(extra ?? '')
      if (!report || intel.characterBusy || !rankFresh(report, group, skillsState.metric, 0)) return
      const row = gemRank.rows.find(entry => entry.id === gemId)
      if (!row || !report.skill_groups.some(entry => entry.id === group && entry.editable)) return
      skillsState.rankSerial++
      return applyRankedSupport({ kind: 'add_gem', id: row.id, group, level: 1, quality: 0 }, row.buff_applied && !row.buff_blocked ? row.buff_keys : undefined, 'Add ' + row.name)
    }
    case 'planner-support-pick-replace': {
      const parts = (extra ?? '').split(':')
      const group = Number(target)
      const gemIndex = Number(parts[0])
      const gemId = decodeURIComponent(parts.slice(1).join(':'))
      const report = currentPlannerReport()
      if (!report || intel.characterBusy || !rankFresh(report, group, skillsState.metric, gemIndex)) return
      const row = gemRank.rows.find(entry => entry.id === gemId)
      const oldGem = report.gems.find(g => g.group === group && g.index === gemIndex)
      if (!row || !oldGem || !report.skill_groups.some(entry => entry.id === group && entry.editable)) return
      const returnKey = skillsState.pickerReturnFocusKey || ('gem-row:' + group + ':' + gemIndex)
      skillsState.picker = group
      skillsState.replaceIndex = 0
      skillsState.query = ''
      skillsState.pickerCursor = 0
      skillsState.pickerReturnFocusKey = ''
      skillsState.rankSerial++
      void applyRankedSupport(
        { kind: 'replace_gem', group, index: gemIndex, id: row.id, role: 'support', level: 1, quality: 0, enabled: true },
        row.buff_applied && !row.buff_blocked ? row.buff_keys : undefined, 'Replace ' + oldGem.name + ' → ' + row.name,
      ).then(() => restoreSkillsPickerFocus(returnKey))
      return
    }
    case 'planner-active-replace': {
      const group = Number(target) || 0
      const gemIndex = Number(extra) || 0
      const report = currentPlannerReport()
      if (!group || !gemIndex || !report) {
        closeActivePicker(true)
        return
      }
      if (skillsState.activePicker?.group === group && skillsState.activePicker?.index === gemIndex) {
        closeActivePicker(true)
        return
      }
      skillsState.replaceIndex = 0
      skillsState.query = ''
      skillsState.activePicker = {
        group,
        index: gemIndex,
        query: '',
        filter: 'all',
        selectedId: '',
        cursor: 0,
        loading: false,
        serial: ++skillsState.rankSerial,
        returnFocusKey: lastDispatchedFocusKey || ('gem-row:' + group + ':' + gemIndex),
      }
      refreshPob()
      focusSkillsPicker('planner-active-replace-search', 'planner-active-replace-rows')
      return
    }
    case 'planner-active-filter': {
      const ap = skillsState.activePicker
      const filter = activeGemFilters.find(([id]) => id === target)?.[0]
      if (!ap || !filter) return
      ap.filter = filter
      ap.cursor = 0
      refreshPob()
      resetPickerScroll('planner-active-replace-rows')
      return
    }
    case 'planner-active-candidate': {
      const gemId = decodeURIComponent(target ?? '')
      if (gemId) selectActiveCandidate(gemId)
      return
    }
    case 'planner-active-commit': {
      const ap = skillsState.activePicker
      const report = currentPlannerReport()
      const oldGem = ap && report?.gems.find(g => g.group === ap.group && g.index === ap.index)
      if (!ap || !ap.preview || !oldGem || intel.characterBusy) return
      const candidate = ap.preview.candidate
      const removeIncompatible = target === 'remove'
      const returnKey = ap.returnFocusKey || ('gem-row:' + ap.group + ':' + ap.index)
      const group = ap.group
      const index = ap.index
      skillsState.activePicker = undefined
      skillsState.rankSerial++
      void runPob(
        () => applyOps(
          [{ kind: 'replace_gem', group, index, id: candidate.id, role: 'active', remove_incompatible: removeIncompatible }],
          'Replace ' + oldGem.name + ' → ' + candidate.name,
        ),
        refreshPob,
      ).then(() => restoreSkillsPickerFocus(returnKey))
      return
    }
    case 'planner-jump-source-slot': {
      const slot = decodeURIComponent(target ?? '')
      if (slot) {
        itemsState.panel = 'inspect'
        itemsState.slot = slot
        const report = currentPlannerReport()
        const slotItem = report?.item_slots.find(s => s.name === slot)?.item
          ?? report?.items.find(i => i.slots.includes(slot))?.id
        if (slotItem) {
          itemsState.selected = slotItem
          itemsState.pasteSlot = ''
        } else {
          itemsState.selected = 0
          itemsState.pasteSlot = slot
        }
      }
      return switchPobTab('gear', false)
    }
    case 'planner-tree-fit':
      return fitTree()
    case 'planner-tree-zoom':
      return zoomTree(target === 'in' ? 1.25 : 1 / 1.25)
    case 'planner-config-quick': {
      const row = currentPlannerReport()?.settings.find(setting => setting.key === target)
      if (!row || intel.characterBusy) return
      const current = row.value ?? row.default
      const next = row.kind === 'check' && extra === 'toggle' ? !Boolean(current) :
        row.kind === 'list' ? row.choices?.find(choice => String(choice.value) === extra)?.value : undefined
      if (next === undefined || next === current) return
      const value = next === (row.kind === 'check' ? Boolean(row.default) : row.default) ? undefined : next
      return applyPlanner({ kind: 'settings', changes: [{ key: row.key, value }] }, row.label + ' → ' + settingText(row, next))
    }
    case 'planner-config-section':
      configState.section = decodeURIComponent(target)
      refreshPob()
      document.querySelector<HTMLElement>('[data-action="planner-config-section:' + CSS.escape(target) + '"]')?.focus({ preventScroll: true })
      return
    case 'planner-config-changed':
      configState.changedOnly = !configState.changedOnly
      refreshPob()
      document.querySelector<HTMLElement>('[data-action="planner-config-changed"]')?.focus({ preventScroll: true })
      return
    case 'planner-config-custom': {
      configState.section = 'Custom Modifiers'
      configState.changedOnly = false
      configState.query = ''
      refreshPob()
      const field = document.querySelector<HTMLElement>('.planner-config-input[data-key="customMods"]')
      field?.scrollIntoView({ block: 'nearest' })
      field?.focus({ preventScroll: true })
      return
    }
    case 'planner-undo-to': {
      const steps = Number(target)
      if (Number.isInteger(steps) && steps >= 1) return plannerHistory(false, steps)
      return
    }
    case 'planner-config-reset': {
      const key = decodeURIComponent(target)
      const row = currentPlannerReport()?.settings.find(setting => setting.key === key)
      if (row && !intel.characterBusy) applyPlanner({ kind: 'settings', changes: [{ key }] }, row.label + ' → default')
      return
    }
    case 'planner-config-reset-all': {
      const report = currentPlannerReport()
      const changed = report?.settings.filter(settingChanged) ?? []
      if (changed.length && !intel.characterBusy) {
        applyPlanner({ kind: 'settings', changes: changed.map(r => ({ key: r.key })) }, 'Reset all config options (' + changed.length + ')')
      }
      return
    }
    case 'planner-tree-rings':
      treeState.rings = !treeState.rings
      document.querySelector('[data-action="planner-tree-rings"]')?.setAttribute('aria-pressed', String(treeState.rings))
      return redrawTree()
    case 'planner-tree-sigma':
      treeState.sigma = !treeState.sigma
      return refreshTreeControls()
    case 'planner-tree-heat': {
      const stale = power.report !== currentPlannerReport()
      if (!treeState.heat && stale && intel.characterBusy && !power.measuring) return
      treeState.heat = !treeState.heat
      if (treeState.heat && stale && !power.measuring) return runTreePower()
      return refreshTreeControls()
    }
    case 'planner-heat-mode':
      if (target !== 'per' && target !== 'total') return
      treeState.heatMode = target
      return refreshTreeControls()
    case 'planner-heat-taken':
      treeState.heatTaken = !treeState.heatTaken
      return refreshTreeControls()
    case 'planner-tree-mode': {
      const mode = Number(target)
      if (mode !== 0 && mode !== 1 && mode !== 2 && mode !== 3) return
      treeState.allocMode = mode
      return refreshTreeControls()
    }
    case 'planner-tree-filter':
      if (!TREE_QUICK_FILTERS.some(filter => filter.query === rawTarget)) return
      treeState.quickFilter = treeState.quickFilter === rawTarget ? '' : rawTarget
      return refreshTreeControls()
    case 'planner-tree-jewel': {
      const report = currentPlannerReport()
      const jewel = report?.jewels.find(row => row.item === Number(target))
      if (!jewel || !report) return
      selectDiagnosticGearSlot(jewel.slot, report)
      itemsState.narrowPane = 'side'
      treeState.fullscreen = false
      return switchPobTab('gear', true)
    }
    case 'planner-tree-power':
      treeState.powerOpen = !treeState.powerOpen
      refreshTreeControls()
      if (treeState.powerOpen && !treeState.fullscreen) document.querySelector('.planner-power')?.scrollIntoView({ block: 'nearest' })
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
      const report = currentPlannerReport()
      const calcsReady = Boolean(report && calcsCache.report === report && calcsCache.key === viewKey(calcsState.view) && calcsCache.data)
      if (pobView.tab !== 'calculations') {
        return switchPobTab('calculations', false, () => {
          if (calcsReady) loadBreakdown()
          document.getElementById('planner-breakdown')?.focus({ preventScroll: true })
        })
      }
      if (calcsReady) loadBreakdown()
      else loadCalcs()
      return document.getElementById('planner-breakdown')?.focus({ preventScroll: true })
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
      return refreshPob()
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
    case 'planner-notes-retry':
      if (notesState.loading || !notesState.failed) return
      notesState.report = undefined
      return refreshPob()
    case 'planner-notes-preview':
      notesState.preview = !notesState.preview
      return refreshPob()
    case 'planner-notes-reset':
      notesState.text = notesState.saved
      return refreshPob()
    case 'planner-notes-apply':
      return applyNotes()
    case 'planner-compare-open-draft': {
      if (intel.characterBusy || !preferences.character) return
      compareState.source = 'last-save'
      return switchPobTab('compare', false, () => {
        void runPob(() => compareSelfSnapshot('saved', undefined, 'Last save'), refreshPob)
      })
    }
    case 'planner-compare-last-save': {
      if (intel.characterBusy || !preferences.character) return
      compareState.source = 'last-save'
      return runPob(() => compareSelfSnapshot('saved', undefined, 'Last save'), refreshPob)
    }
    case 'planner-compare-version': {
      if (intel.characterBusy || !preferences.character) return
      const versions = planner.meta?.versions ?? []
      const vid = document.querySelector<HTMLSelectElement>('#pob-compare-version')?.value || compareState.versionId || versions.at(-1)?.id || ''
      const version = versions.find(row => row.id === vid)
      if (!version) return notify('Choose a saved version to compare.')
      compareState.source = 'version'
      compareState.versionId = version.id
      return runPob(() => compareSelfSnapshot('version', version.id, version.label), refreshPob)
    }
    case 'planner-compare-diffs':
      compareState.diffsOnly = !compareState.diffsOnly
      return refreshPob()
    case 'planner-compare-source':
      if (target === 'last-save' || target === 'version' || target === 'saved' || target === 'code') compareState.source = target
      refreshPob()
      document.getElementById(
        compareState.source === 'code' ? 'planner-compare-input'
          : compareState.source === 'version' ? 'pob-compare-version'
            : compareState.source === 'saved' ? 'pob-compare-build'
              : 'pob-tab-compare',
      )?.focus({ preventScroll: true })
      return
    case 'planner-compare-paste':
      return pasteClipboardInto('planner-compare-input', clip => {
        compareState.code = clip
      })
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
        return refreshPobPanel()
      }
      const name = compared.name ?? preferences.characters.find(row => row.id === compared.otherId)?.name ?? 'Other build'
      treeState.compare = { name, nodes: comparedNodeIds(compared.data), source: compared.data }
      return switchPobTab('tree', false)
    }
    case 'planner-compare-item': {
      const slot = decodeURIComponent(target ?? '')
      const compared = intel.compareBuild?.id === preferences.character ? intel.compareBuild : undefined
      const gear = compared?.data.equipment.find(row => row.slot === slot)
      if (!gear?.text || intel.characterBusy) return
      const isHistory = compared?.kind === 'last-save' || compared?.kind === 'version'
      const verb = isHistory ? 'Restore ' : 'Use '
      const fromText = isHistory ? ' from ' + (compared?.name ?? 'saved snapshot') : ' from comparison'
      return runPob(async () => {
        await applyOps([{ kind: 'add_item', text: gear.text!, slot }], verb + (gear.name || 'item') + fromText)
        notify((isHistory ? 'Restored ' : 'Equipped ') + (gear.name || 'the item') + ' in ' + slot + '. Undo with Ctrl+Z.', true)
      }, refreshPob)
    }
    case 'planner-calc-node': {
      const node = Number(target)
      if (!Number.isInteger(node)) return
      choosePobTab('tree')
      focusTreeNode(node)
      return render()
    }
    case 'planner-tree-focus': {
      const id = Number(target)
      if (!Number.isSafeInteger(id) || id <= 0) return
      if (!currentPlannerReport()) {
        if (!currentPobReport()?.tree_nodes.some(node => node.id === target)) return
        treeView.selected = target
        return switchPobTab('tree', true)
      }
      if (pobView.tab === 'tree') return focusTreeNode(id)
      return switchPobTab('tree', true, () => focusTreeNode(id))
    }
    case 'planner-power-run':
      return runTreePower(true)
    case 'planner-power-filter':
      if (['untaken', 'notable', 'keystone', 'small', 'taken'].includes(target)) treeState.powerFilter = target as PowerFilter
      return refreshTreeControls()
    case 'planner-power-sort':
      if (['value', 'per', 'name', 'points'].includes(target)) treeState.powerSort = target as PowerSort
      return refreshTreeControls()
    case 'planner-display':
      planner.display = !planner.display
      refreshPob()
      ;(planner.display ? document.getElementById('planner-number-format') : document.querySelector<HTMLElement>('[data-action="planner-display"]'))?.focus({ preventScroll: true })
      return
    case 'pob-notice-clear':
      planner.notice = ''
      return refreshPob()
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
      if (!parsed || !isComparableGear(parsed)) throw new Error('This PoB2 item text cannot be saved directly as an overlay baseline.')
      const destSlot: BaselineSlot = slot === 'Ring 2' || slot === 'Weapon 2' ? 2 : 1
      const existing = matchingBaseline(state.gear, parsed, destSlot)
      const replaces = existing && !sameItemText(existing.text, parsed.raw)
      const resetThresholds = replaces && Object.keys(existing.thresholds).length > 0
      if (replaces && !await confirmAction('Replace gear baseline?', baselineLabel(existing) + ' will be replaced by ' + parsed.name + '.' +
        (resetThresholds ? ' This slot’s thresholds will be cleared.' : ''), 'Replace baseline')) return
      state.gear = saveBaseline(state.gear, parsed, destSlot)
      state.comparisonSlots[itemClassKey(parsed)] = destSlot
      if (persist()) notify('Saved ' + parsed.name + ' to overlay baseline Slot ' + destSlot + '.' + (resetThresholds ? ' Set new thresholds for this baseline.' : ''), true)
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
      const slot = document.querySelector<HTMLSelectElement>('#pob-slot')?.value ?? intel.comparisonSlot
      const raw = state.inspected
      if (!raw || !preferences.character) return
      intel.comparisonSlot = slot
      const parsed = safeItem(raw)
      if (parsed && slot) rememberWorkbenchSlot(preferences.character, parsed.itemClass, slot)
      syncWorkbenchBuildPreview(raw, updateWorkbenchView, { slot, force: true })
      return
    }
    case 'pob-cost': {
      if (pricingBuild) return
      const note = document.querySelector('#pob-cost-result')
      if (!note) return
      const buildId = preferences.character
      pricingBuild = true
      note.textContent = 'Checking saved market estimates…'
      try {
        const result = await priceBuild()
        if (preferences.character !== buildId) return
        const liveNote = document.querySelector('#pob-cost-result')
        if (!liveNote) return
        if (typeof result === 'string') liveNote.textContent = result
        else liveNote.innerHTML = [...result.totals].map(([currency, value]) => '≈ ' + e(amount(value)) + ' ' + currencyLabel(currency, true)).join(' · ') + e(result.detail)
      } finally {
        pricingBuild = false
      }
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
      view.league = row.league
      preferences.category = row.category
      intel.priceQuery = ''
      persistPreferences()
      invalidateItem()
      invalidateWbPriceCheck()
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
        value: { league: estimate.snapshot.league, currency: estimate.snapshot.primary_name, amount: value, observedAt: estimate.snapshot.observed_at, source: 'poe.ninja' } }])) {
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
      if (state.session && !state.session.finishedAt && journalSession() === state.session) {
        state.session.finishedAt = Date.now()
        if (!persist()) delete state.session.finishedAt
        else render()
      }
      return
    case 'settings-open-overlay':
    case 'settings-open-log':
      view.settingsTab = name === 'settings-open-overlay' ? 'overlay' : 'log'
      nav('settings')
      return
    case 'journal-active':
    case 'journal-latest': {
      const entries = document.getElementById('journal-entries')
      if (entries) entries.scrollTop = 0
      view.archiveIndex = -1
      view.journalQuery = ''
      view.journalLimit = 75
      return nav('journal')
    }
    case 'journal-quick-start':
      if (startJournal(decodeURIComponent(target))) render()
      return
    case 'map-event':
      if (recordEvents([mapStart(view.zone || '')])) notify('Map timer started.', true)
      return
    case 'map-stop': {
      const end = mapStop(state.session)
      if (end && recordEvents([end])) notify('Map time recorded.', true)
      return
    }
    case 'death-event': return addEvent('death', 'Death recorded manually')
    case 'journal-more': {
      view.journalLimit += 75
      updateJournalList()
      document.getElementById('journal-entries')?.focus({ preventScroll: true })
      return
    }
    case 'journal-filter':
      if (target === 'all' || target === 'runs' || target === 'maps' || target === 'deaths' || target === 'valued' || target === 'log' || target === 'notes') {
        const entries = document.getElementById('journal-entries')
        if (entries && view.journalFilter !== target) entries.scrollTop = 0
        view.journalFilter = target
        view.journalLimit = 75
        for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action^="journal-filter:"]')) {
          const active = button.dataset.action === 'journal-filter:' + target
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        }
        updateJournalList(true)
      }
      return
    case 'journal-undo-last': {
      const session = state.session
      if (!session || session.finishedAt || !session.entries.length) return
      const removed = session.entries.pop()!
      if (!persist()) { session.entries.push(removed); return }
      refreshSessionViews(true)
      notify('Removed the last session entry.', true)
      return
    }
    case 'journal-delete-entry': {
      const session = state.session
      const idx = Number(target)
      if (!session || session.finishedAt || !Number.isInteger(idx) || !session.entries[idx]) return
      const entry = session.entries[idx]
      if ((entry.timed || entry.kind === 'map-end') && idx < session.entries.length - 1) {
        if (!await confirmAction('Remove map boundary?', 'This changes which map later events belong to. Lumina will recalculate the run history.', 'Remove boundary')) return
        if (session !== state.session || session.entries[idx] !== entry) return notify('The timeline changed. Select the entry again.')
      }
      session.entries.splice(idx, 1)
      if (!persist()) { session.entries.splice(idx, 0, entry); return }
      refreshSessionViews(true)
      notify('Removed session entry.', true)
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
      if (state.journalArchive[view.archiveIndex] !== archived) return notify('The session archive changed. Choose the session again.')
      state.journalArchive.splice(view.archiveIndex, 1)
      const saved = persist()
      if (!saved) { state.journalArchive.splice(view.archiveIndex, 0, archived); return }
      const entries = document.getElementById('journal-entries')
      if (entries) entries.scrollTop = 0
      view.archiveIndex = -1
      view.journalQuery = ''
      view.journalLimit = 75
      render()
      if (saved) notify('Removed archived session.', true)
      return
    }
    case 'backup-export': {
      try {
        const payload = encodeBackup({
          state,
          intelligence: preferences,
          craftLibrary,
          exchangeWatch,
          recentItems: recentItems().map(item => item.text),
          upgradeGoals: upgradeGoalsStore.list,
          plannerSettings: { ...plannerSettings },
          ui: { sidebarCollapsed: view.sidebarCollapsed },
        })
        downloadText('lumina-backup-' + new Date().toISOString().slice(0, 10) + '.json', payload, 'application/json;charset=utf-8')
        return notify('Local backup export started.', true)
      } catch (error) {
        return notify(error instanceof Error ? error.message : String(error))
      }
    }
    case 'export-journal': return exportJournal()
    case 'detect-log': {
      if (!desktop) throw new Error('Log watching is available in the Windows app.')
      if (changingLog || restoringBackup) return
      changingLog = true
      try {
        const found = await native.detectLog()
        if (!found.length) {
          return notify('No Path of Exile 2 Client.txt found in standard Steam, Standalone, or Epic folders. Use Select Client.txt to browse manually.')
        }
        const chosen = found[0]
        await switchLog(chosen.path)
        state.logPath = chosen.path
        const saved = persist()
        render()
        if (saved) notify('Connected Client.txt (' + chosen.label + ').', true)
      } finally {
        changingLog = false
      }
      return
    }
    case 'select-log': {
      if (!desktop) throw new Error('Log watching is available in the Windows app.')
      if (changingLog || restoringBackup) return
      changingLog = true
      try {
        const path = await chooseFile('log')
        if (typeof path !== 'string') return
        await switchLog(path)
        state.logPath = path
        persist()
        return render()
      } finally {
        changingLog = false
      }
    }
    case 'reconnect-log': {
      if (!desktop) throw new Error('Log watching is available in the Windows app.')
      if (!state.logPath || changingLog || restoringBackup) return
      changingLog = true
      try {
        await switchLog(state.logPath)
        render()
        if (view.logStatus === 'watching') notify('Reconnected Client.txt.', true)
        else if (view.logStatus === 'waiting') notify('Watching the log folder until Client.txt appears.', true)
      } finally {
        changingLog = false
      }
      return
    }
    case 'disconnect-log':
      if (changingLog || restoringBackup) return
      changingLog = true
      try {
        if (desktop) await switchLog(null)
        state.logPath = ''
        persist()
        return render()
      } finally {
        changingLog = false
      }
  }
}

root.addEventListener('click', event => {
  if (previewConverterMenu && !(event.target as Element).closest('.overlay-conv-pick-wrap')) closePreviewConverterMenu()
  const skip = (event.target as Element).closest<HTMLAnchorElement>('a.skip-link')
  if (skip) {
    event.preventDefault()
    const main = root.querySelector<HTMLElement>('main#main')
    const heading = main?.querySelector<HTMLElement>('h1')
    if (heading) {
      heading.setAttribute('tabindex', '-1')
      heading.focus({ preventScroll: false })
    } else {
      main?.focus({ preventScroll: false })
    }
    return
  }
  if (suppressTreeClick && (event.target as Element).closest('svg.pob-tree-map')) {
    suppressTreeClick = false
    event.preventDefault()
    event.stopPropagation()
    return
  }
  const target = event.target as Element
  const button = target.closest<HTMLElement>('[data-nav], [data-action], [data-guide], [data-observed-days]') ??
    target.closest('[data-active-row]')?.querySelector<HTMLButtonElement>('.planner-active-opt')
  if (!button) return
  if (button.classList.contains('planner-active-opt')) {
    const cursor = button.closest<HTMLElement>('[data-active-row]')?.dataset.activeRow
    if (skillsState.activePicker && cursor !== undefined) skillsState.activePicker.cursor = Number(cursor)
    if (!button.contains(target)) button.focus({ preventScroll: true })
  }
  event.preventDefault()
  if (button.dataset.nav === 'exchange' && (page !== 'exchange' || view.exchangeTab === 'price-check')) {
        directory.open = false
        view.exchangeTab = 'live'
        setEconomyBoardSource(defaultEconomyBoardSource)
        economyBoard.category = 'Currency'
      }
  if (button.dataset.nav) return nav(button.dataset.nav as Page)
  if (button.dataset.guide) {
    if (button.closest('#search-dialog') || page !== 'guides') {
      view.guideTab = 'guides'
      view.guideQuery = ''
      view.guideGroup = 'All'
      view.guideScope = 'all'
      view.guide = guides.find(entry => entry.id === button.dataset.guide)
      return nav('guides')
    }
    const stackedGuide = matchMedia('(max-width: 800px)').matches
    selectGuideRow(button.dataset.guide, !stackedGuide && Boolean(button.closest('#guide-list')))
    if (stackedGuide) document.getElementById('guide-detail-heading')?.focus()
    return
  }
  // A menu command closes its menu; the character panel stays open for its next edit.
  const menu = button.closest<HTMLDetailsElement>('details.planner-menu')
  if (menu && menu.id !== 'planner-character' && button.closest('.planner-menu-list')) {
    // Keep focus on a visible control before an action (including a confirm
    // dialog) closes the menu's keyboard scope.
    if (menu.classList.contains('planner-build-options')) {
      menu.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
    }
    menu.open = false
  }
  if (button.dataset.observedDays) {
    void chooseObservedRange(button, () => effectiveEconomySource(preferences.proxy))
    return
  }
  if (button.dataset.action) {
    lastDispatchedFocusKey = button.dataset.focusKey || ''
    void dispatch(button.dataset.action, button.dataset.compassFocus).catch(error => notify(error instanceof Error ? error.message : String(error)))
  }
})

// Planner menus close on Escape or a click elsewhere. The character panel remembers that it is
// open, so its edits can recalculate (which redraws the page) without closing it.
root.addEventListener('toggle', event => {
  const details = event.target
  if (!(details instanceof HTMLDetailsElement) || details.id !== 'planner-character') return
  planner.character = details.open
  if (!details.open) planner.loadoutForm = ''
}, true)
document.addEventListener('pointerdown', event => {
  const target = event.target instanceof Element ? event.target : undefined
  if (!target || target.closest('dialog')) return
  root.querySelectorAll<HTMLDetailsElement>('details.planner-menu[open]').forEach(menu => {
    if (!menu.contains(target)) menu.open = false
  })
}, true)

let treePan: { svg: SVGSVGElement; pointerId: number; lastX: number; lastY: number; moved: number } | undefined
root.addEventListener('pointerdown', event => {
  if (event.button !== 0) return
  if (event.target instanceof HTMLInputElement && event.target.matches('.planner-craft-range')) {
    craftRangePointer = { input: event.target, id: event.pointerId }
    return
  }
  const svg = (event.target as Element).closest<SVGSVGElement>('svg.pob-tree-map[data-pob-pan]')
  if (!svg) return
  treePan = { svg, pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY, moved: 0 }
})
function endCraftRangePointer(event: PointerEvent) {
  if (craftRangePointer?.id === event.pointerId) craftRangePointer = undefined
}
window.addEventListener('pointerup', endCraftRangePointer, true)
window.addEventListener('pointercancel', endCraftRangePointer, true)
window.addEventListener('blur', () => { craftRangePointer = undefined })

root.addEventListener('pointermove', event => {
  const chart = (event.target as Element).closest<SVGSVGElement>('#gfx-chart')
  if (chart) moveGraphicsHover(chart, event)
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
root.addEventListener('pointerleave', event => {
  if (event.target instanceof SVGSVGElement && event.target.id === 'gfx-chart') clearGraphicsHover(event.target)
}, true)
root.addEventListener('focusout', event => {
  if (event.target instanceof SVGSVGElement && event.target.id === 'gfx-chart') clearGraphicsHover(event.target)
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
  if (!state.inspectOnPaste || !(field instanceof HTMLTextAreaElement)) return
  if (field.id === 'item-input') {
    if (!isFullItemPaste(field.value, field.selectionStart, field.selectionEnd)) return
    const text = event.clipboardData?.getData('text/plain')
    const item = text && safeItem(text)
    if (!item) return
    event.preventDefault()
    if (selectItem(item)) notify('Inspected ' + item.name + '.', true)
    return
  }
  if (field.id === 'atlas-copy' || field.id === 'risk-input') {
    if (!isFullItemPaste(field.value, field.selectionStart, field.selectionEnd)) return
    const text = event.clipboardData?.getData('text/plain')
    if (!text?.trim()) return
    event.preventDefault()
    if (field.id === 'atlas-copy') {
      atlasView.copy = text
      atlasView.checkedCopy = true
    } else {
      view.riskDraft = text
      view.riskChecked = true
    }
    render()
    document.getElementById(field.id)?.focus({ preventScroll: true })
    const parsed = safeItem(text)
    notify(parsed ? 'Checked ' + parsed.name + '.' : 'Map modifiers checked.', true)
  }
})

root.addEventListener('toggle', event => {
  if (!(event.target instanceof HTMLDetailsElement) || !event.target.isConnected) return
  if (event.target.id === 'recent-items') view.recentOpen = event.target.open
  if (event.target.id === 'comparison-thresholds') view.thresholdsOpen = event.target.open
  if (event.target.id === 'atlas-regex-panel') atlasView.regexOpen = event.target.open
  if (event.target.id === 'planner-craft-more') craftState.moreOpen = event.target.open
  if (event.target.id === 'planner-anoint-box') {
    itemsState.anointOpen = event.target.open
    const report = currentPlannerReport()
    const id = preferences.character
    if (event.target.open && report && id) {
      loadRankedAnoints(report, id)
      setHtml('planner-anoint-rows', anointRows(report, intel.characterBusy))
    }
  }
}, true)

root.addEventListener('dblclick', event => {
  const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.planner-stash-item[data-quick-equip]')
  if (!btn) return
  const itemId = Number(btn.dataset.quickEquip)
  const slot = itemsState.pasteSlot || itemsState.slot || ''
  if (itemId && slot && !intel.characterBusy) {
    itemsState.selected = itemId
    itemsState.slot = slot
    itemsState.pasteSlot = ''
    applyPlanner({ kind: 'equip', id: itemId, slot })
  }
})

root.addEventListener('wheel', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (document.activeElement !== input || input.dataset.pcPrefix !== 'wb-pc' || !wbPcDraft) return
  adjustPriceBound(input, event)
}, { passive: false })

root.addEventListener('contextmenu', event => clearPriceBound(event, 'wb-pc'))

root.addEventListener('input', event => {
  const stockEdit = event.target instanceof Element ? readBulkStockEdit(event.target, 'wb-pc') : undefined
  if (stockEdit) {
    if (stockEdit.valid && wbPcDraft) {
      const prevBroadened = wbPcDraft.broadened
      const updated = applyPriceCheckDraftControl(wbPcDraft, undefined, 'trade-option', 'minimumStock:' + stockEdit.value)
      if (updated) wbPcDraft = { ...updated.draft, broadened: prevBroadened }
    }
    return
  }
  const input = event.target as HTMLInputElement
  if (input.id === 'gfx-search') {
    exchangeGraphics.query = input.value
    exchangeGraphics.pickerLimit = graphicsPickerPageSize
    updateGraphicsPicker(true)
    return
  }
  if (input instanceof HTMLInputElement && input.matches('.planner-craft-range')) {
    if (!updateCraftRange(input)) return
    // Invalidate an in-flight answer now, before the debounce starts a new request.
    const serial = ++craftState.serial
    craftState.pending = true
    syncCraftActions()
    setHtml('planner-craft-dps', '')
    clearTimeout(craftRollTimer)
    craftRollTimer = setTimeout(() => {
      if (serial === craftState.serial) runCraft('live')
    }, 120)
    return
  }
  if (input.dataset.pcPrefix === 'wb-pc' && (input.dataset.pcBound || input.dataset.price) && wbPcDraft) {
    const kind = input.dataset.pcKind === 'prop' ? 'prop' : 'stat'
    const key = input.dataset.pcKey || ''
    const bound = input.dataset.pcBound === 'max' ? 'max' : 'min'
    const priceKey = input.dataset.price
    if (priceKey === 'priceMin' || priceKey === 'priceMax') {
      const trimmedPrice = input.value.trim()
      const parsedPrice = trimmedPrice === '' ? undefined : Number(trimmedPrice)
      wbPcDraft = { ...wbPcDraft, [priceKey]: parsedPrice !== undefined && Number.isFinite(parsedPrice) ? parsedPrice : undefined, broadened: undefined }
    } else {
      wbPcDraft = updatePriceCheckBound(wbPcDraft, kind, key, bound, input.value)
    }
    wbPcDirty = true
    if (input.dataset.pcBound && input.value.trim()) {
      const rowEl = input.closest('.pc-filter-row')
      const chk = rowEl?.querySelector<HTMLInputElement>('input[type="checkbox"]')
      if (chk && !chk.checked) {
        chk.checked = true
        rowEl?.classList.add('is-checked')
      }
    }
    syncWbDraftChanged()
    return
  }
  switch (input.id) {
    case 'journal-search':
      view.journalQuery = input.value
      view.journalLimit = 75
      updateJournalList(true)
      break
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
      setHtml('database-reset-wrap', database.query || database.kind ? action('Reset', 'database-reset', 'close') : '')
      browseDatabase(180)
      break
    case 'database-mod-search':
      database.modQuery = input.value
      setHtml('database-pool', affixPoolRows())
      break
    case 'atlas-copy':
      atlasView.copy = input.value
      atlasView.checkedCopy = false
      setHtml('atlas-clear-wrap', atlasView.copy.trim() ? action('Clear', 'atlas-clear-copy', 'close') : '')
      document.getElementById('atlas-risk-result')?.replaceChildren()
      break
    case 'item-input': view.itemDraft = input.value; break
    case 'pob-library-search':
      pobView.libraryQuery = input.value
      render()
      break
    case 'pob-name': intel.importName = input.value; break
    case 'pob-text': {
      intel.importText = input.value
      const hint = document.getElementById('pob-format-hint')
      if (hint) {
        hint.textContent = importFormatLabel(detectImportFormat(input.value)) || 'Supports PoB2 codes, pobb.in links, XML, and GGG character JSON.'
      }
      break
    }
    case 'pob-new-level': pobView.creation.level = input.value; break
    case 'pob-new-name': pobView.creation.name = input.value; break
    case 'economy-lookup-query': {
      economyLookup.query = input.value
      resetEconomyBoardPage()
      refreshLookupInPlace()
      document.querySelector('.eco-board-results')?.scrollTo(0, 0)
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
        const curConv = card?.querySelector('.eco-conv-readout')
        const nextConv = tpl.content.querySelector('.eco-conv-readout')
        if (curConv && nextConv) curConv.innerHTML = nextConv.innerHTML
        card?.querySelectorAll<HTMLButtonElement>('[data-action^="economy-lookup-qty:"]').forEach(button => {
          const active = button.dataset.action === 'economy-lookup-qty:' + input.value.trim()
          button.classList.toggle('active', active)
          button.setAttribute('aria-pressed', String(active))
        })
        announceEconomyLookup()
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
      if (res) res.innerHTML = overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, resolved.selected, resolved.results)
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      dialog?.querySelector('.overlay-currency-directory')?.scrollTo(0, 0)
      if (dialog) refreshPreviewCurrencyCard(dialog)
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
      const pair = overlayConverterPair(root)
      if (readout && pair) {
        readout.innerHTML = overlayConversionReadout(pair.from, pair.to, overlayCurrencyQty, bundle)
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
      overlayFieldShowAll = false
      const list = document.getElementById('overlay-field-list')
      if (list) list.innerHTML = overlayFieldGuides(view.zone, state, input.value, overlayFieldFilter, overlayFieldShowAll)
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
      skillsState.pickerCursor = 0
      const report = currentPlannerReport()
      if (report && skillsState.picker) updatePickerRows('planner-support-rows', supportRows(report, skillsState.picker))
      break
    }
    case 'planner-active-replace-search': {
      if (skillsState.activePicker) {
        skillsState.activePicker.query = input.value
        skillsState.activePicker.cursor = 0
        const report = currentPlannerReport()
        if (report) updatePickerRows('planner-active-replace-rows', activePickerRows(report))
      }
      break
    }
    case 'planner-skills-search': {
      skillsState.groupQuery = input.value
      skillsState.jumpIndex = 0
      const report = currentPlannerReport()
      if (report) {
        const matches = matchingGems(report, skillsState.groupQuery)
        input.setAttribute('aria-expanded', String(Boolean(skillsState.groupQuery.trim() && matches.length)))
        if (matches.length) input.setAttribute('aria-activedescendant', 'planner-gem-jump-opt-0')
        else input.removeAttribute('aria-activedescendant')
        setHtml('planner-gem-jump-results', jumpResultsHtml(report))
        setHtml('planner-skills-groups', skillsResultsHtml(report, intel.characterBusy))
      }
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
      itemsState.anointOpen = true
      setHtml('planner-anoint-rows', anointRows(currentPlannerReport(), intel.characterBusy))
      break
    }
    case 'planner-craft-mod-search': {
      craftState.modQuery = input.value
      if (craftState.result) setHtml('planner-craft-affix-rows', craftAffixRowsHtml(craftState.result, intel.characterBusy))
      break
    }
    case 'planner-unique-search':
      itemsState.uniqueQuery = input.value
      setHtml('planner-unique-rows', uniqueRows(intel.characterBusy))
      break
    case 'planner-paste-text': {
      itemsState.paste = input.value
      if (!itemsState.editing && isFullItemPaste(input.value, 0, input.value.length)) {
        const parsed = safeItem(input.value)
        if (parsed && isComparableGear(parsed) && !parsed.flags.includes('Unidentified')) {
          if (parsed.raw !== state.inspected) invalidateWbPriceCheck()
          state.inspected = view.itemDraft = parsed.raw
          workbenchBuild.shortlist = upsertShortlist(workbenchBuild.shortlist, parsed)
          setHtml('planner-paste-compare-host', pasteCompareBody())
          if (desktop && preferences.character) {
            syncWorkbenchBuildPreview(parsed.raw, updateWorkbenchView, { slot: itemsState.pasteSlot || itemsState.slot || undefined })
          }
        }
      }
      break
    }
    case 'planner-active-search': {
      skillsState.activeQuery = input.value
      const report = currentPlannerReport()
      if (report) {
        setHtml('planner-active-gem', activeOptions(report))
        const parts = newGroupHeadHtml(report, intel.characterBusy)
        setHtml('planner-new-group-head', parts.head)
        setHtml('planner-active-level-wrap', parts.levelWrap)
      }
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
    case 'risk-input': {
      view.riskDraft = input.value
      view.riskChecked = false
      const hasRiskText = Boolean(view.riskDraft.trim())
      root.querySelector('[data-action="risk"]')?.classList.toggle('primary', hasRiskText)
      root.querySelector('[data-action="guide-risk-paste"]')?.classList.toggle('primary', !hasRiskText)
      document.getElementById('risk-result')?.replaceChildren()
      break
    }
    case 'guide-search':
      view.guideQuery = input.value
      refreshGuidesInPlace(true)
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
  const boardControl = event.target
  if (boardControl instanceof HTMLSelectElement && boardControl.id === 'pob-swap-focus-slot') {
    const item = safeItem(state.inspected)
    const snapshot = item && getPobSwapRows(item.raw)
    if (snapshot) focusPobSwapSlot(snapshot, boardControl)
    return
  }
  if (boardControl instanceof HTMLSelectElement && (boardControl.id === 'economy-board-category' || boardControl.id === 'economy-board-source')) {
    void dispatch(boardControl.id + ':' + encodeURIComponent(boardControl.value))
    return
  }
  if ((boardControl instanceof HTMLInputElement || boardControl instanceof HTMLSelectElement) &&
      (boardControl.id === 'economy-board-equipment-level' || boardControl.id === 'economy-board-equipment-min-level' || boardControl.id === 'economy-board-equipment-base')) {
    if (boardControl instanceof HTMLInputElement && !boardControl.reportValidity()) return
    void dispatch(boardControl.id + ':' + encodeURIComponent(boardControl.value))
    return
  }
  if (event.target instanceof HTMLInputElement && event.target.matches('.planner-craft-range')) {
    if (updateCraftRange(event.target)) runCraft('commit')
    return
  }
  const input = event.target as HTMLSelectElement
  if (input.id === 'batch-order') {
    const order = input.value
    if (order === 'original' || order === 'tier' || order === 'rarity' || order === 'risk') {
      batchSettings.order = order
      if (page === 'atlas') setHtml('atlas-risk-result', atlasRisk())
      else setHtml('risk-result', riskResult())
      document.getElementById('batch-order')?.focus({ preventScroll: true })
    }
    return
  }
  if (input.id === 'economy-conv-from' || input.id === 'economy-conv-to') {
    if (input.id === 'economy-conv-from') economyLookup.convertFrom = input.value
    else economyLookup.convertTo = input.value
    const card = document.getElementById('economy-lookup-card')
    if (card) {
      card.innerHTML = economyLookupCard()
      document.getElementById(input.id)?.focus({ preventScroll: true })
    }
    return
  }
  if (input.id === 'planner-class') return void changeClass(input)
  if (input.id === 'planner-ascendancy') {
    const report = currentPlannerReport()
    const id = Number(input.value)
    if (report && !intel.characterBusy && Number.isInteger(id) && id !== report.ascendancies.active) applyCharacter({ kind: 'ascendancy', id }, input.id)
    return
  }
  if (input.id === 'planner-level-auto') {
    const report = currentPlannerReport()
    if (report?.character && !intel.characterBusy && (input as unknown as HTMLInputElement).checked !== report.character.auto) {
      applyCharacter({ kind: 'level_mode', auto: (input as unknown as HTMLInputElement).checked }, input.id)
    }
    return
  }
  if (input.id === 'planner-loadout') {
    const report = currentPlannerReport()
    if (report?.character && !intel.characterBusy && input.value && input.value !== report.character.loadout) {
      planner.loadoutForm = ''
      applyCharacter({ kind: 'loadout', action: 'select', name: input.value }, input.id)
    }
    return
  }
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
      .then(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }))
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
  if (input.classList.contains('planner-rune-select')) {
    const item = selectedPlannerItem()
    const itemId = Number(input.dataset.itemId) || item?.id
    if (!item || !itemId || intel.characterBusy) return
    const selects = [...root.querySelectorAll<HTMLSelectElement>('.planner-rune-select')]
      .sort((a, b) => Number(a.dataset.runeSlot) - Number(b.dataset.runeSlot))
    const runes = selects.map(sel => sel.value)
    return void applyPlanner({ kind: 'socket_runes', id: itemId, sockets: runes.length, runes }, 'Socket runes · ' + item.name)
  }
  if (input.id === 'planner-item-slot') { itemsState.slot = input.value; redrawItemsSide(); return }
  if (input.id === 'planner-paste-slot' || input.id === 'planner-unique-slot' || input.id === 'planner-craft-slot') {
    itemsState.pasteSlot = input.value
    itemsCache.draftSwap = undefined
    redrawItemsSide()
    return
  }
  if (input.id.startsWith('planner-craft-') || input.classList.contains('planner-craft-series') || input.classList.contains('planner-craft-tier')) {
    if (changeCraft(input)) {
      runCraft()
      redrawItemsSide()
      const same = input.id ? document.getElementById(input.id)
        : document.querySelector<HTMLElement>('.' + input.classList[0] + '[data-kind="' + input.dataset.kind + '"][data-index="' + input.dataset.index + '"]')
      same?.focus({ preventScroll: true })
    }
    return
  }
  if (input.id === 'planner-support-group') {
    const group = Number(input.value) || 0
    const report = currentPlannerReport()
    if (group && report?.skill_groups.some(row => row.id === group && row.editable)) {
      skillsState.picker = group
      skillsState.replaceIndex = 0
      skillsState.pickerCursor = 0
      skillsState.rankSerial++
      skillsState.metric = bestDpsMetricForGroup(report, group)
    }
    refreshPob()
    document.getElementById(input.id)?.focus({ preventScroll: true })
    resetPickerScroll('planner-support-rows')
    return
  }
  if (input.id === 'planner-support-metric') {
    if (gemMetrics.some(row => row[0] === input.value)) {
      skillsState.metric = input.value
      skillsState.pickerCursor = 0
      skillsState.rankSerial++
    }
    refreshPob()
    document.getElementById(input.id)?.focus({ preventScroll: true })
    resetPickerScroll('planner-support-rows')
    return
  }
  if (input.id === 'planner-active-gem') {
    skillsState.activeGem = input.value
    refreshPob()
    document.getElementById(input.id)?.focus({ preventScroll: true })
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
  if (input.classList.contains('planner-gem-level') || input.classList.contains('planner-gem-quality') ||
    input.classList.contains('planner-gem-count') || input.classList.contains('planner-gem-part') ||
    input.classList.contains('planner-gem-enabled')) {
    const [group, index] = (input.dataset.gem ?? '').split(':')
    const found = gemKey(group, index)
    if (!found) return
    const row = input.closest('.planner-gem')
    const levelInput = row?.querySelector<HTMLInputElement>('.planner-gem-level')
    const qualityInput = row?.querySelector<HTMLInputElement>('.planner-gem-quality')
    const countInput = row?.querySelector<HTMLInputElement>('.planner-gem-count')
    const partSelect = row?.querySelector<HTMLSelectElement>('.planner-gem-part')
    const level = levelInput ? Number(levelInput.value) : (found.gem.support ? 1 : (found.gem.level ?? 1))
    const quality = qualityInput ? Number(qualityInput.value) : (found.gem.support ? 0 : (found.gem.quality ?? 0))
    const count = countInput ? Number(countInput.value) : (found.gem.count ?? 1)
    const skillPart = partSelect ? Number(partSelect.value) : found.gem.skill_part
    const enabled = row?.querySelector<HTMLInputElement>('.planner-gem-enabled')?.checked ?? found.gem.enabled
    if ((levelInput || qualityInput) && !validGemNumbers(level, quality)) {
      notify('Gem level is 1 to 40 and quality 0 to 100.')
      refreshPob()
      return
    }
    if (countInput && (!Number.isInteger(count) || count < 1 || count > 50)) {
      notify('Active skill count is 1 to 50.')
      refreshPob()
      return
    }
    const countChanged = Boolean(countInput && count !== (found.gem.count ?? 1))
    const partChanged = Boolean(partSelect && Number.isInteger(skillPart) && skillPart !== (found.gem.skill_part ?? 1))
    if (level === (found.gem.level ?? 1) && quality === (found.gem.quality ?? 0) &&
      enabled === found.gem.enabled && !countChanged && !partChanged) return
    const focusSelector = (input.classList.contains('planner-gem-level') ? '.planner-gem-level' :
      input.classList.contains('planner-gem-quality') ? '.planner-gem-quality' :
      input.classList.contains('planner-gem-count') ? '.planner-gem-count' :
      input.classList.contains('planner-gem-part') ? '.planner-gem-part' : '.planner-gem-enabled') +
      '[data-gem="' + CSS.escape(input.dataset.gem ?? '') + '"]'
    const label = found.gem.name + (enabled !== found.gem.enabled ? (enabled ? ' on' : ' off') :
      partChanged ? ' · ' + (partSelect?.selectedOptions[0]?.textContent?.trim() || ('Part ' + skillPart)) :
      countChanged ? ' ×' + count :
      (gemSupportsLevel(found.gem) ? ' level ' + level : '') + (gemSupportsQuality(found.gem) && quality ? ' · ' + quality + '% quality' : ''))
    const op: PlannerOp = {
      kind: 'gem',
      group: found.gem.group,
      index: found.gem.index,
      level,
      quality,
      enabled,
      ...(countInput ? { count } : {}),
      ...(partSelect && Number.isInteger(skillPart) ? { skill_part: skillPart } : {}),
    }
    void runPob(() => applyOps([op], label),
      refreshPob).then(() => root.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true }))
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
    if (intel.characterBusy || input.value === power.metric || !setPowerMetric(input.value)) return
    const focus = () => {
      if (document.activeElement === document.body || document.activeElement?.id === input.id) {
        document.getElementById(input.id)?.focus({ preventScroll: true })
      }
    }
    if (input.id === 'planner-heat-metric' || treeState.heat) void runTreePower()?.then(focus)
    else { refreshTreeControls(); focus() }
    return
  }
  if (input.id === 'planner-heat-side') {
    if (input.value === 'offence' || input.value === 'defence' || input.value === 'both') treeState.heatSide = input.value
    refreshTreeControls()
    document.getElementById(input.id)?.focus({ preventScroll: true })
    return
  }
  if (input.id === 'planner-number-format' || input.id === 'planner-text-size' || input.id === 'planner-palette' || input.id === 'planner-performance') {
    const saved = savePlannerSettings(input.id === 'planner-number-format' ? { numberFormat: input.value as PlannerSettings['numberFormat'] } :
      input.id === 'planner-text-size' ? { textSize: input.value as PlannerSettings['textSize'] } :
      input.id === 'planner-palette' ? { palette: input.value as PlannerSettings['palette'] } :
      { performance: (input as unknown as HTMLInputElement).checked })
    refreshPob()
    document.getElementById(input.id)?.focus({ preventScroll: true })
    if (!saved) notify('Windows could not save the display settings. They apply until Lumina closes.')
    return
  }
  if (input.id === 'craft-budget-select') {
    try { selectCraftBudget(input.value); render() } catch (error) {
      input.value = craftLibrary.activeId
      notify(error instanceof Error ? error.message : 'Windows could not save the craft budget.')
    }
  }
  if (input.id === 'database-kind') {
    void dispatch('database-kind:' + input.value)
    return
  }
  if (input.id === 'database-side') {
    database.side = input.value === 'suffix' ? 'suffix' : 'prefix'
    const levelEl = document.getElementById('database-level') as HTMLInputElement | null
    const parsedLevel = levelEl ? Number(levelEl.value) : database.level
    const level = Number.isInteger(parsedLevel) && parsedLevel >= 1 && parsedLevel <= 100 ? parsedLevel : database.level
    database.level = level
    if (database.pool !== undefined) void loadAffixPool(level, database.side)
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
    if (input.id === 'backup-import' && event.target.files?.[0]) {
      const file = event.target.files[0]
      const fileInput = event.target
      if (restoringBackup) {
        fileInput.value = ''
        return notify('A backup restore is already in progress.')
      }
      restoringBackup = true
      void (async () => {
        try {
          if (file.size === 0 || file.size > MAX_BACKUP_BYTES) throw new Error('Choose a Lumina backup JSON file up to 3 MB.')
          const decoded = decodeBackup(await file.text())
          if (!await confirmAction('Restore Lumina backup?', 'Your saved gear baselines, upgrade goals, saved candidates, recent inspections, checklists, craft budgets, watchlists, journal history, and preferences will be replaced by this backup. Game-copy settings on this PC and PoB2 builds stay unchanged.', 'Restore backup')) return
          if (intel.characterBusy) throw new Error('Wait for Build Planner to finish before restoring a backup.')
          if (currentSaveShortcut || changingLog || pendingLog) throw new Error('Wait for shortcut or log changes to finish before restoring a backup.')
          if (notesDirty()) {
            await applyNotes()
            if (notesDirty()) throw new Error('Could not apply your build notes. Review them in Build Planner before restoring.')
          }
          applyBackupToStorage(decoded)
          ++overlayBundleSerial
          replaceState(decoded.state, false)
          replacePreferences(decoded.intelligence, false)
          exchangeGraphics.quoteCurrency = preferences.defaultCurrency
          replaceCraftLibrary(decoded.craftLibrary, false)
          replaceExchangeWatch(decoded.exchangeWatch, false)
          saveRecentItems(decoded.recentItems, false)
          replaceUpgradeGoals(decoded.upgradeGoals, false)
          if (decoded.plannerSettings) savePlannerSettings(decoded.plannerSettings, false)
          if (decoded.ui) setSidebarCollapsed(decoded.ui.sidebarCollapsed, false)
          workbenchBuild.shortlist = []
          workbenchBuild.bases.clear()
          workbenchBuild.results.clear()
          clearBulkBag()
          view.league = preferences.league
          view.guide = undefined
          view.guideUndo = undefined
          if (view.market) installMarket(view.market)
          resetBuildCaches()
          invalidateItem()
          invalidateWbPriceCheck()
          intel.report = undefined
          intel.compare = undefined
          intel.compareBuild = undefined
          intel.scenario = undefined
          intel.economy = undefined
          intel.overlaySnapshots = []
          if (!desktop) {
            pruneBuildCompassStore(preferences.characters.map(c => c.id), preferences.character)
          }
          let missingGoalBuilds = 0
          const warnings: string[] = []
          if (desktop) {
            try {
              await ensureLibrary(true)
              const knownBuildIds = new Set(planner.metas.map(m => m.id))
              missingGoalBuilds = findOrphanedGoals(upgradeGoalsStore.list, knownBuildIds).length
            } catch {
              warnings.push('build library could not be verified')
            }
            await (async () => {
              // Clear economy shortcut first so swapped capture/economy shortcuts never self-conflict.
              await native.setEconomyShortcut('').catch(() => undefined)
              try {
                await native.setCaptureShortcut(state.shortcut)
                view.bindingError = ''
              } catch (error) {
                view.bindingError = String(error)
                warnings.push('capture shortcut unavailable')
              }
              try {
                await native.setEconomyShortcut(state.economyShortcut)
                view.economyBindingError = ''
              } catch (error) {
                view.economyBindingError = String(error)
                warnings.push('economy shortcut unavailable')
              }
              try {
                await switchLog(state.logPath || null)
              } catch {
                await switchLog(null).catch(() => undefined)
                warnings.push('client log could not be reopened')
              }
            })()
          }
          render()
          const extra: string[] = []
          if (warnings.length) extra.push('Warnings: ' + warnings.join(', '))
          if (missingGoalBuilds > 0) {
            extra.push(missingGoalBuilds + ' upgrade ' + (missingGoalBuilds === 1 ? 'goal references' : 'goals reference') + ' a Planner build not in this profile — import the build and reconnect in Build Planner → Gear')
          }
          if (warnings.length) {
            notify('Backup restored. ' + extra.join('. ') + '.')
          } else if (missingGoalBuilds > 0) {
            notify('Backup restored. ' + extra.join('. ') + '.', true)
          } else {
            notify('Lumina backup restored.', true)
          }
        } catch (error) {
          notify(error instanceof Error ? error.message : String(error))
        } finally {
          restoringBackup = false
          fileInput.value = ''
        }
      })()
    }
    if (input.id === 'account-include-filters') account.includeFilters = event.target.checked
    if (input.id === 'auto-price-check') {
      if (!persistPreferences({ autoPriceCheck: event.target.checked })) event.target.checked = preferences.autoPriceCheck
    }
    if (input.id === 'ninja-on-currency-copy' || input.id === 'price-check-on-game-copy') {
      const box = event.target
      const key = input.id === 'ninja-on-currency-copy' ? 'ninjaOnCurrencyCopy' : 'priceCheckOnGameCopy'
      const previous = state[key]
      state[key] = box.checked
      if (!persist()) {
        state[key] = previous
        box.checked = previous
        return
      }
      void native.setCurrencyCopyWatch(state.ninjaOnCurrencyCopy, state.priceCheckOnGameCopy).catch(() =>
        notify('Could not change the in-game item copy setting.'))
      return
    }
    if (input.id === 'inspect-on-paste' || input.id === 'keep-recent-items') {
      const key = input.id === 'inspect-on-paste' ? 'inspectOnPaste' : 'keepRecentItems'
      const previous = state[key]
      state[key] = event.target.checked
      if (!persist()) event.target.checked = state[key] = previous
    }
    if (input.dataset.pcPrefix === 'wb-pc' && wbPcDraft) {
      const kind = input.dataset.pcKind === 'prop' ? 'prop' : 'stat'
      const key = input.dataset.pcKey || ''
      wbPcDraft = updatePriceCheckCheckbox(wbPcDraft, kind, key, event.target.checked)
      wbPcDirty = true
      input.closest('.pc-filter-row')?.classList.toggle('is-checked', event.target.checked)
      syncWbDraftChanged()
      return
    }
  }
  if (input.id === 'wb-pc-league' && wbPcDraft) {
    wbPcLeaguePinned = true
    wbPcDraft = { ...wbPcDraft, league: input.value, broadened: undefined }
    wbPcDirty = true
    refreshWbPriceCheckDom()
    return
  }
  if (input.id === 'wb-pc-currency' && wbPcDraft) {
    const nextCurrency = input.value as PriceCheckDraft['currency']
    wbPcDraft = {
      ...wbPcDraft,
      currency: nextCurrency,
      broadened: undefined,
      ...(nextCurrency !== wbPcDraft.currency ? { priceMin: undefined, priceMax: undefined } : {}),
    }
    wbPcDirty = true
    refreshWbPriceCheckDom()
    return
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
    view.guideUndo = undefined
    const visible = filteredGuides()
    if (!visible.some(entry => entry.id === view.guide?.id)) view.guide = visible[0]
    persist()
    render()
  }
  if (input.id === 'league' || input.id === 'exchange-league-select') {
    applySelectedExchangeLeague(input.value, false)
    render()
  }
  if (input.id === 'directory-group') { directory.group = input.value; updateDirectory(true) }
  if (input.id === 'directory-item') { directory.selected = input.value; updateDirectory(false) }
  if (input.id === 'directory-league') {
    applySelectedExchangeLeague(input.value, false)
    setHtml('directory-value', stackValue())
  }
  if (input.id === 'spend') { view.exchangeTarget = ''; view.spend = input.value; choosePair(); render() }
  if (input.id === 'receive') { view.receive = input.value; render() }
  if (input.id === 'session-timeline') {
    const entries = document.getElementById('journal-entries')
    if (entries) entries.scrollTop = 0
    view.journalQuery = ''
    view.journalLimit = 75
    view.archiveIndex = Number(input.value)
    render()
  }
  if (input.id === 'pob-sync-character') {
    account.character = input.value
    return
  }
  if (input.id === 'pob-character') {
    return void selectPobBuild(input.value)
  }
  if (input.id === 'pob-compare-build') {
    intel.compareBuildId = input.value
    if (intel.compareBuild?.otherId !== input.value) intel.compareBuild = undefined
    render()
  }
  if (input.id === 'pob-compare-version') {
    compareState.versionId = input.value
    if (intel.compareBuild?.versionId !== input.value) intel.compareBuild = undefined
    render()
  }
  if (input.id === 'overview-main-skill') {
    const groupId = Number(input.value)
    if (!intel.characterBusy && groupId > 0) void applyPlanner({ kind: 'skill', group: groupId })
  }
  if (input.id === 'wb-build-select') {
    if (!canChangeBuild()) { input.value = preferences.character; return }
    preferences.character = input.value
    intel.comparisonSlot = ''
    intel.compare = undefined
    intel.compareBuild = undefined
    intel.scenario = undefined
    intel.scenarioDrafts = {}
    intel.characterError = ''
    resetBuildCaches()
    setActiveBuildCompass(preferences.character)
    persistPreferences()
    if (page === 'builds') {
      void runPob(readCharacter, refreshPob)
    } else {
      render()
    }
    if (desktop && input.value && state.inspected) {
      syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView, { buildId: input.value })
    }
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
    const parsed = safeItem(state.inspected)
    if (parsed && preferences.character && input.value) {
      rememberWorkbenchSlot(preferences.character, parsed.itemClass, input.value)
    }
    if (desktop && preferences.character && state.inspected && input.value) {
      syncWorkbenchBuildPreview(state.inspected, updateWorkbenchView, { slot: input.value })
    } else {
      updateItemIntelligence()
    }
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
    if (input.id === 'ninja-league') {
      preferences.league = input.value
      view.league = input.value
      invalidateWbPriceCheck()
    } else if (isCategory(input.value)) preferences.category = input.value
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

root.addEventListener('input', event => {
  if (!(event.target instanceof HTMLElement)) return
  const rollForm = event.target.closest<HTMLFormElement>('#craft-value-form')
  if (rollForm) {
    const copy = rollForm.querySelector<HTMLButtonElement>('[data-action="craft-value-copy"]')
    if (copy) copy.disabled = true
    return
  }
  const measuredForm = event.target.closest<HTMLFormElement>('#craft-measured-form')
  if (measuredForm) return rememberCraftMeasuredWorksheet(measuredForm)
  const rerollForm = event.target.closest<HTMLFormElement>('#craft-reroll-form')
  if (rerollForm) return rememberCraftRerollWorksheet(rerollForm)
  const oddsForm = event.target.closest<HTMLFormElement>('#craft-weighted-odds-form')
  if (oddsForm) return rememberCraftOddsDraft(oddsForm)
  if (event.target instanceof HTMLInputElement && event.target.id === 'craft-inventory-search') {
    setHtml('craft-inventory-results', renderCraftInventoryList(event.target.value))
    return
  }
  const form = event.target.closest<HTMLFormElement>('#loot-highlight-form')
  if (!form) return
  invalidateLootHighlight(new FormData(form))
  setHtml('loot-highlight-result', '<p class="fine">Preview again to use these edits.</p>')
})

root.addEventListener('keydown', event => {
  if (!(event.target instanceof HTMLElement) || !event.target.closest('.studio-tablist')) return
  const key = event.key
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
  event.preventDefault()
  const index = craftStudioTabs.findIndex(row => row[0] === craftStudio.tab)
  const which = key === 'Home' ? 0 : key === 'End' ? craftStudioTabs.length - 1 :
    (craftStudioTabs.length + index + (key === 'ArrowLeft' ? -1 : 1)) % craftStudioTabs.length
  document.getElementById('craft-studio-tab-' + craftStudioTabs[which][0])?.click()
})
root.addEventListener('change', async event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !['craft-inventory-import', 'craft-plan-import'].includes(input.id)) return
  const file = input.files?.[0]
  if (!file) return
  try {
    const forPlans = input.id === 'craft-plan-import'
    if (file.size > (forPlans ? CRAFT_PLAN_FILE_LIMIT : CRAFT_INVENTORY_IMPORT_MAX) * 4) throw new Error('The import file is too large.')
    const content = await file.text()
    const count = forPlans ? importSavedCraftPlans(content) : importCraftInventory(content)
    if (page === 'craft' && craftStudio.tab === 'inventory') render()
    notify(count ? 'Imported ' + count + (forPlans ? ' hypothetical plans.' : ' item snapshots.') : 'No new entries to import.', true)
  } catch (error) {
    input.value = ''
    notify(String(error instanceof Error ? error.message : error))
  }
})
root.addEventListener('submit', event => {
  const form = event.target as HTMLFormElement
  if (form.method === 'dialog') return
  event.preventDefault()
  const data = new FormData(form)
  if (form.classList.contains('wb-goal-reconnect-form')) {
    const goalId = form.dataset.goalId ?? ''
    const buildId = String(data.get('buildId') ?? '').trim()
    const loadout = String(data.get('loadout') ?? '').trim()
    const match = (planner.listed ? planner.metas : preferences.characters).find(b => b.id === buildId)
    if (!goalId || !match) return notify('Choose a Planner build to reconnect this goal.')
    if (match.id !== preferences.character && !canChangeBuild()) return
    const res = reconnectUpgradeGoal(upgradeGoalsStore.list, craftLibrary.budgets, goalId, {
      buildId: match.id,
      buildName: match.name,
      loadout,
    })
    if (!res.reconnected) return notify('Upgrade goal not found.')
    upgradeGoalsStore.list = res.goals
    const savedGoals = saveUpgradeGoals(upgradeGoalsStore.list)
    let savedCraft = true
    try {
      replaceCraftLibrary({ activeId: craftLibrary.activeId, budgets: res.craftBudgets })
    } catch {
      savedCraft = false
    }
    if (preferences.character !== match.id) {
      preferences.character = match.id
      resetBuildCaches()
    }
    const savedPrefs = persistPreferences()
    intel.comparisonSlot = res.reconnected.slot
    itemsState.slot = res.reconnected.slot
    itemsState.panel = 'inspect'
    upgradeGoalsStore.editorOpen = true
    pobView.home = pobView.library = pobView.newBuild = false
    choosePobTab('gear')
    if (page !== 'builds') nav('builds')
    else refreshPob()
    if (desktop && preferences.character !== intel.report?.id && !intel.characterBusy) {
      void runPob(readCharacter, refreshPob)
    }
    if (desktop) {
      const raws = mergedDecisionCandidates(res.reconnected).map(c => c.raw)
      if (raws.length) {
        syncGoalCandidatesPreview(raws, updateWorkbenchView, { buildId: match.id, source: workbenchBuild.source, slot: res.reconnected.slot })
      }
    }
    const ok = savedGoals && savedCraft && savedPrefs
    return notify(ok ? 'Reconnected ' + res.reconnected.slot + ' goal to ' + match.name + (loadout ? ' (' + loadout + ')' : '') + '.' : 'Windows could not save all reconnected goal changes.', ok)
  }
  if (form.id === 'wb-goal-form') {
    const item = safeItem(state.inspected)
    const ctx = resolveWorkbenchDecisionContext(item, page === 'builds' ? itemsState.slot || undefined : undefined)
    if (!ctx.buildId || !ctx.goalSlot) return notify('Choose a build and target slot first.')
    const budgetAmount = Number(String(data.get('budgetAmount') ?? '').trim())
    const budgetCurrency = String(data.get('budgetCurrency') ?? 'Exalted Orb')
    if (!Number.isFinite(budgetAmount) || budgetAmount < 0 || budgetAmount > 1e9 || !isBudgetCurrency(budgetCurrency)) {
      return notify('Enter a valid budget amount and currency.')
    }
    const requirements: UpgradeRequirement[] = []
    const buildTargets: UpgradeRequirement[] = []
    for (const meta of UPGRADE_REQUIREMENT_META) {
      const rawVal = String(data.get('req_' + meta.key) ?? '').trim()
      if (rawVal) {
        const num = Number(rawVal)
        if (!Number.isFinite(num) || num <= 0 || num > 5000) return notify('Check the ' + meta.label + ' item filter minimum.')
        requirements.push({ key: meta.key, min: Math.round(num) })
      }
      const rawTarget = String(data.get('target_' + meta.key) ?? '').trim()
      if (rawTarget) {
        const num = Number(rawTarget)
        if (!Number.isFinite(num) || num < -100 || num > 5000) return notify('Check the ' + meta.label + ' build target value.')
        buildTargets.push({ key: meta.key, min: Math.round(num) })
      }
    }
    const nextGoal: UpgradeGoal = {
      id: ctx.goal?.id ?? crypto.randomUUID(),
      buildId: ctx.buildId,
      buildName: ctx.buildName,
      loadout: ctx.loadout,
      slot: ctx.goalSlot,
      league: ctx.league,
      budgetAmount,
      budgetCurrency,
      requirements,
      ...(buildTargets.length ? { buildTargets } : {}),
      ...(ctx.goal?.savedCandidates?.length ? { savedCandidates: ctx.goal.savedCandidates } : {}),
      ...(ctx.goal?.craftBudgetId ? { craftBudgetId: ctx.goal.craftBudgetId } : ctx.linkedCraft?.id ? { craftBudgetId: ctx.linkedCraft.id } : {}),
      updatedAt: Date.now(),
    }
    upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, nextGoal)
    upgradeGoalsStore.editorOpen = false
    const saved = saveUpgradeGoals(upgradeGoalsStore.list)
    render()
    return notify(saved ? 'Upgrade goal saved for ' + ctx.goalSlot + '.' : 'Windows could not save the upgrade goal.', saved)
  }
  if (form.id === 'wb-price-form') {
    const cid = form.dataset.candidateId ?? ''
    const rawAmt = String(data.get('amount') ?? '').trim()
    const currency = String(data.get('currency') ?? 'Exalted Orb')
    const ctx = resolveWorkbenchDecisionContext(safeItem(state.inspected), page === 'builds' ? itemsState.slot || undefined : undefined)
    if (!rawAmt) {
      workbenchBuild.shortlist = setShortlistPrice(workbenchBuild.shortlist, cid, undefined)
      let savedGoal = true
      if (ctx.goal?.savedCandidates?.some(c => c.id === cid)) {
        const updated = updateSavedCandidatePrice(ctx.goal, cid, undefined)
        upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
        savedGoal = saveUpgradeGoals(upgradeGoalsStore.list)
      }
      render()
      return notify(savedGoal ? 'Recorded asking price cleared.' : 'Windows could not save the upgrade goal.', savedGoal)
    }
    const num = Number(rawAmt)
    if (!Number.isFinite(num) || num < 0 || num > 1e9 || !isBudgetCurrency(currency)) {
      return notify('Enter a valid recorded asking price and currency.')
    }
    const recordedPrice = { amount: num, currency, league: ctx.league, recordedAt: Date.now() }
    workbenchBuild.shortlist = setShortlistPrice(workbenchBuild.shortlist, cid, recordedPrice)
    let syncedGoal = false
    let savedGoal = true
    if (ctx.goal?.savedCandidates?.some(c => c.id === cid)) {
      const updated = updateSavedCandidatePrice(ctx.goal, cid, recordedPrice)
      upgradeGoalsStore.list = upsertUpgradeGoal(upgradeGoalsStore.list, updated)
      savedGoal = saveUpgradeGoals(upgradeGoalsStore.list)
      syncedGoal = true
    }
    render()
    return notify(savedGoal ? (syncedGoal ? 'Recorded asking price updated on saved goal candidate.' : 'Recorded asking price for this session.') : 'Windows could not save the upgrade goal.', savedGoal)
  }
  if (form.id === 'craft-value-form') {
    const preview = currentCraftEmulatorPreview()
    if (!preview) return
    try { submitCraftRollPreview(data, preview); render() }
    catch (error) { notify(String(error instanceof Error ? error.message : error)) }
    return
  }
  if (form.id === 'craft-emulator-base-form' || form.id === 'craft-emulator-affix-form' || form.id === 'craft-emulator-sequence-form') return submitCraftEmulator(form, () => {
    if (page === 'craft' && craftStudio.tab === 'emulator') render()
  }, event.submitter instanceof HTMLButtonElement && event.submitter.value === 'modeled-trials')
  if (form.id === 'craft-blessed-preview-form') {
    submitCraftBlessedPreview(currentCraftEmulatorPreview(),new FormData(form))
    render()
    return
  }
  if (form.id === 'craft-socket-preview-form') {
    submitCraftSocketPreview(currentCraftEmulatorPreview(),new FormData(form))
    render()
    return
  }
  if (form.id === 'craft-chance-preview-form') {
    submitCraftChancePreview(currentCraftEmulatorPreview(),new FormData(form))
    render()
    return
  }
  if (form.id === 'craft-measured-form') return runCraftMeasuredWorksheet(form)
  if (form.id === 'craft-reroll-form') return runCraftRerollWorksheet(form)
  if (form.id === 'craft-weighted-odds-form') return runCraftOddsCalculator(form)
  if (form.id === 'craft-simulator-form' || form.id === 'craft-staged-simulator-form' || form.id === 'craft-branching-simulator-form') {
    const staged = form.id === 'craft-staged-simulator-form'
    const branching = form.id === 'craft-branching-simulator-form'
    submitCraftSimulator(form)
    render()
    root.querySelector<HTMLElement>(branching ? '#craft-branch-sim-results-title, #craft-branch-sim-error' : staged ? '#craft-staged-sim-results-title, #craft-staged-sim-error' :
      '#craft-sim-results-title, #craft-sim-error')?.focus({ preventScroll: false })
    return
  }
  if (form.id.startsWith('craft-catalog-')) return handleCraftCatalogSubmit(form.id, data, () => {
    if (page === 'craft' && craftStudio.tab === 'catalog') render()
  })
  if (form.id === 'craft-inventory-note-form') {
    try {
      const changed = updateCraftInventoryNote(String(data.get('snapshotId') ?? ''), data.get('note') ?? '')
      if (changed) { render(); notify('Snapshot note saved.', true) }
    } catch (error) { notify(String(error instanceof Error ? error.message : error)) }
    return
  }
  if (form.id === 'craft-inventory-form') {
    try {
      const inserted = addCraftInventory(data.get('item'), data.get('note') ?? '')
      render()
      return notify(inserted ? 'Item snapshot saved.' : 'That exact copy was already saved.', true)
    } catch (error) { return notify(String(error instanceof Error ? error.message : error)) }
  }
  if (form.id === 'craft-decision-form') return runCraftDecisionForm(form)
  if (form.id === 'craft-plan-form' || form.id === 'craft-material-form' || form.dataset.craftMaterial !== undefined) {
    try {
      const price = String(data.get('price') ?? '')
      if (form.id === 'craft-plan-form') {
        saveCraftSettings(
          String(data.get('name')),
          String(data.get('league')),
          String(data.get('currency')),
          Number(data.get('attempts')),
          String(data.get('hitChance') ?? ''),
          String(data.get('baseCost') ?? ''),
          String(data.get('baseCurrency') ?? ''),
        )
      }
      else if (form.id === 'craft-material-form') addCraftMaterial(String(data.get('name')), Number(data.get('count')), price ? Number(price) : undefined)
      else setCraftMaterial(Number(form.dataset.craftMaterial), Number(data.get('count')), price)
      render()
    } catch (error) { notify(error instanceof Error ? error.message : String(error)) }
    return
  }
  if (form.id === 'loot-highlight-form') return setHtml('loot-highlight-result', applyLootHighlight(data))
  if (form.id === 'database-pool-form') return void loadAffixPool(Number(data.get('level')), String(data.get('side')))
  if (form.id === 'atlas-stash-builder-form') {
    applyAtlasStashBuilder(data)
    return render()
  }
  if (form.id === 'atlas-risk-form') {
    atlasView.copy = String(data.get('map'))
    atlasView.checkedCopy = true
    setHtml('atlas-clear-wrap', atlasView.copy.trim() ? action('Clear', 'atlas-clear-copy', 'close') : '')
    setHtml('atlas-risk-result', atlasRisk() || '<p class="callout">Paste a Waystone, Tablet, or modifier first.</p>')
    return
  }
  if (form.id === 'atlas-run-form') {
    const name = String(data.get('map')).trim()
    if (name && recordEvents([mapStart(name)])) {
      form.reset()
      notify('Map attempt saved to the active session.', true)
    }
    return
  }
  if (form.id === 'pob-form') {
    const code = String(data.get('code') ?? '')
    const name = String(data.get('name') ?? '')
    const targetId = preferences.character && planner.syncMode === 'update' ? preferences.character : undefined
    intel.importName = name
    intel.importText = code
    void (async () => {
      if (!await confirmSyncReplace(targetId)) return
      await runPob(async () => {
        await applyPendingNotes()
        await importOrUpdateText(code, name, targetId)
        if (intel.importText === code) intel.importText = ''
        if (intel.importName === name) intel.importName = ''
        resetBuildCaches()
        pobView.library = pobView.newBuild = false
      }, refreshPob)
    })()
    return
  }
  if (form.id === 'pob-new-form') {
    void runPob(async () => {
      await applyPendingNotes()
      await createCharacter(data)
      resetBuildCaches()
      pobView.library = pobView.newBuild = false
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
      if (preferences.character === id) intel.compareBuild = { id, otherId: 'code', kind: 'code', name: 'Pasted build', data: report }
    }, refreshPob)
    return
  }
  if (form.id === 'planner-level-form') {
    const report = currentPlannerReport()
    const level = Number(data.get('level'))
    if (!report || intel.characterBusy) return
    if (!Number.isInteger(level) || level < 1 || level > 100) return notify('Enter a character level from 1 to 100.')
    if (level === report.level && !report.character?.auto) return
    applyCharacter({ kind: 'level', level }, 'planner-level')
    return
  }
  if (form.id === 'planner-loadout-form') {
    const loadout = currentPlannerReport()?.character?.loadout
    const name = String(data.get('name') ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, 100)
    const mode = planner.loadoutForm
    if (!loadout || !mode || intel.characterBusy) return
    if (!name) return notify('Enter a loadout name.')
    if (/[{}]/.test(name) || name.startsWith('^')) return notify('Loadout names cannot use braces or start with ^.')
    if (mode === 'rename' && name === loadout) {
      planner.loadoutForm = ''
      return render()
    }
    planner.loadoutForm = ''
    applyCharacter({ kind: 'loadout', action: mode, from: loadout, name }, 'planner-loadout')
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
  if (form.id === 'pob-rename-form' || form.dataset.pobRenameId) {
    const build = preferences.characters.find(row => row.id === (form.dataset.pobRenameId ?? preferences.character))
    const label = String(data.get('name') ?? '').trim().slice(0, 80)
    if (!build || !label) return notify('Enter a build name up to 80 characters.')
    void runPob(async () => {
      await renameBuild(build.id, label)
      notify('Build renamed to ' + label + '.', true)
    }, refreshPob)
    return
  }
  if (form.id === 'pob-version-form') {
    const label = String(data.get('label') ?? '').trim().slice(0, 80)
    void runPob(async () => {
      await applyPendingNotes()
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
    if (recordEvents([{ at, kind, text: label, value: { league, currency, amount: value, observedAt: at, source: 'manual' } }])) {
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
      } catch { return notify('Enter an HTTPS proxy origin or a local loopback URL, or leave blank to use saved data.') }
    }
    if (next !== preferences.proxy.replace(/\/$/, '')) {
      if (!persistPreferences({ proxy: next, league: '' })) return
      ++overlayBundleSerial
      view.league = ''
      intel.leagues = []
      intel.economy = undefined
      intel.overlaySnapshots = []
      intel.economyError = ''
      intel.proxyStatus = ''
      invalidateItem()
      invalidateWbPriceCheck()
    }
    render()
    notify(next ? 'Economy proxy saved.' : 'Economy proxy removed. Completed GGG rates and saved estimates remain available.', true)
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
    if (startJournal(String(data.get('name') ?? ''))) render()
    return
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

async function saveShortcutChoice(kind: 'capture' | 'economy', next: string) {
  if (!desktop) return notify('Configure global shortcuts in the Windows app.')
  if (currentSaveShortcut || restoringBackup) return notify('Wait for the current settings change to finish.')
  const capture = kind === 'capture'
  const key = capture ? 'shortcut' : 'economyShortcut'
  const errorKey = capture ? 'bindingError' : 'economyBindingError'
  const register = capture ? native.setCaptureShortcut : native.setEconomyShortcut
  const label = capture ? 'Inspector' : 'Economy overlay'
  const previous = state[key]
  currentSaveShortcut = true
  try {
    await register(next)
    view[errorKey] = ''
    state[key] = next
    if (persist()) {
      notify(next ? label + ' shortcut set to ' + next + '.' : label + ' shortcut disabled.', true)
    } else {
      state[key] = previous
      try {
        await register(previous)
      } catch {
        state[key] = next
        view[errorKey] = 'Windows could not restore the previous shortcut. The current shortcut is temporary.'
      }
    }
  } catch (error) {
    view[errorKey] = String(error)
  } finally {
    currentSaveShortcut = false
    if (page === 'settings') render()
  }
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

window.addEventListener('pointerdown', () => {
  delete document.documentElement.dataset.input
}, { capture: true })

window.addEventListener('keydown', event => {
  if (desktop && event.key === 'F11' && !(event.target instanceof HTMLInputElement &&
      event.target.classList.contains('shortcut-recorder') && (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey))) {
    event.preventDefault()
    return
  }
  if (event.isComposing || root.querySelector('#drop-compare[open]')) return
  if (event.key === 'Tab' || event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End' ||
    event.key === 'Enter' || event.key === ' ' || event.key === 'Escape' ||
    event.ctrlKey || event.altKey || event.metaKey) {
    document.documentElement.dataset.input = 'keyboard'
  }
  if (event.target instanceof SVGSVGElement && event.target.id === 'gfx-chart') {
    keyGraphicsHover(event.target, event)
    if (event.defaultPrevented) return
  }
  if (event.key === 'Escape' && !root.querySelector('dialog[open]')) {
    const active = document.activeElement
    const menus = [...root.querySelectorAll<HTMLDetailsElement>('details.planner-menu[open]')]
    const menu = menus.find(entry => active && entry.contains(active)) ?? menus[0]
    if (menu) {
      event.preventDefault()
      menu.open = false
      menu.querySelector<HTMLElement>('summary')?.focus()
      return
    }
  }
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
  if (event.target instanceof HTMLInputElement && event.key === 'Enter' && event.target.id === 'wb-pc-anointment-name' && wbPcDraft) {
    event.preventDefault()
    if (!event.repeat && applyPriceCraftPreviewControl(wbPcDraft, 'wb-pc', 'preview-anointment', event.target.value)) {
      refreshWbPriceCheckDom()
    }
    return
  }
  if (event.target instanceof HTMLInputElement && event.key === 'Enter' && event.target.type === 'number' && event.target.dataset.pcPrefix === 'wb-pc') {
    event.preventDefault()
    if (!event.repeat) void runWbPriceCheck(false)
    return
  }
  if (event.target instanceof HTMLElement && event.ctrlKey && event.key === 'Enter' &&
    (event.target.id === 'item-input' || event.target.id === 'baseline-input')) {
    event.preventDefault()
    if (!event.repeat) void inspect(event.target.id === 'baseline-input')
    return
  }
  const subTablist = event.target instanceof HTMLElement && event.target.getAttribute('role') === 'tab'
    ? event.target.closest('.sub-tabs[role="tablist"]')
    : null
  if (subTablist && !event.altKey && !event.ctrlKey && !event.metaKey &&
    ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) &&
    event.target instanceof HTMLElement) {
    const tabs = [...subTablist.querySelectorAll<HTMLElement>('[role="tab"]')]
    const index = tabs.indexOf(event.target)
    if (index >= 0 && tabs.length) {
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
      const nextTab = tabs[next]
      const nextAction = nextTab?.dataset.action
      const nextId = nextTab?.id
      if (nextAction) {
        event.preventDefault()
        void dispatch(nextAction).catch(error => notify(error instanceof Error ? error.message : String(error)))
        if (nextId) document.getElementById(nextId)?.focus()
        return
      }
    }
  }
  if (legacyWorkspaces.planner && page === 'builds' && !pobView.home && (event.ctrlKey || event.metaKey) && !event.altKey && !root.querySelector('dialog[open]')) {
    const key = event.key.toLowerCase()
    const typing = event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable]')
    if (key === 's' && !event.shiftKey) {
      event.preventDefault()
      if (!event.repeat) void plannerSave()
      return
    }
    if (!typing && (key === 'z' || key === 'y')) {
      event.preventDefault()
      if (pobView.tab === 'tree' && document.activeElement?.closest('#planner-tree-inspector')) {
        treeState.restoreInspectorFocus = true
      }
      if (!event.repeat) void plannerHistory(key === 'y' || event.shiftKey)
      return
    }
    if (typing && (key === 'z' || key === 'y') && event.target instanceof HTMLInputElement &&
      (event.target.classList.contains('planner-gem-level') || event.target.classList.contains('planner-gem-quality'))) {
      const [g, idx] = (event.target.dataset.gem ?? '').split(':')
      const found = gemKey(g, idx)
      const committed = found ? (event.target.classList.contains('planner-gem-level') ? found.gem.level : found.gem.quality) : undefined
      if (committed !== undefined && event.target.value.trim() === String(committed)) {
        const focusSel = (event.target.classList.contains('planner-gem-level') ? '.planner-gem-level' : '.planner-gem-quality') +
          '[data-gem="' + CSS.escape(event.target.dataset.gem ?? '') + '"]'
        event.preventDefault()
        if (!event.repeat) {
          void plannerHistory(key === 'y' || event.shiftKey)?.then(() =>
            root.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true }))
        }
        return
      }
    }
  }
  if (page === 'builds' && pobView.tab === 'skills' && !event.ctrlKey && !event.metaKey && !event.altKey &&
    !root.querySelector('dialog[open]')) {
    const inSupportPicker = event.target instanceof HTMLElement && event.target.closest('#planner-support-picker')
    const supportPickerEl = document.getElementById('planner-support-picker')
    if (!skillsState.activePicker && skillsState.picker && supportPickerEl && event.key === 'Escape' &&
      (skillsState.query || skillsState.replaceIndex > 0)) {
      event.preventDefault()
      if (inSupportPicker && event.target instanceof HTMLInputElement && event.target.id === 'planner-support-search' && skillsState.query) {
        skillsState.query = ''
        skillsState.pickerCursor = 0
        event.target.value = ''
        const report = currentPlannerReport()
        if (report && skillsState.picker) updatePickerRows('planner-support-rows', supportRows(report, skillsState.picker))
      } else if (skillsState.replaceIndex > 0) {
        closeSupportPicker(true)
      }
      return
    }
    if (inSupportPicker) {
      const pickerRows = [...document.querySelectorAll<HTMLTableRowElement>('#planner-support-rows tr[data-support-row]')]
      if (event.target instanceof HTMLElement && event.target.id === 'planner-support-search' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        if (!pickerRows.length) return
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = (skillsState.pickerCursor + delta + pickerRows.length) % pickerRows.length
        skillsState.pickerCursor = next
        pickerRows.forEach((tr, i) => tr.classList.toggle('is-cursor', i === next))
        pickerRows[next]?.scrollIntoView({ block: 'nearest' })
        return
      }
      if (event.target instanceof HTMLElement && event.target.id === 'planner-support-search' && event.key === 'Enter') {
        const targetRow = pickerRows[skillsState.pickerCursor] ?? pickerRows[0]
        const pickBtn = targetRow?.querySelector<HTMLButtonElement>('.planner-support-pick-btn')
        if (pickBtn) {
          event.preventDefault()
          pickBtn.click()
        }
        return
      }
    }
    const ap = skillsState.activePicker
    const inActivePicker = event.target instanceof HTMLElement && event.target.closest('#planner-active-picker')
    const activePickerEl = document.getElementById('planner-active-picker')
    if (ap && activePickerEl && event.key === 'Escape') {
      event.preventDefault()
      if (inActivePicker && event.target instanceof HTMLInputElement && event.target.id === 'planner-active-replace-search' && ap.query) {
        ap.query = ''
        ap.cursor = 0
        event.target.value = ''
        const report = currentPlannerReport()
        if (report) updatePickerRows('planner-active-replace-rows', activePickerRows(report))
      } else {
        closeActivePicker(true)
      }
      return
    }
    if (inActivePicker && ap) {
      const rows = [...document.querySelectorAll<HTMLTableRowElement>('#planner-active-replace-rows tr[data-active-row]')]
      if (event.target instanceof HTMLElement && event.target.id === 'planner-active-replace-search' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        if (!rows.length) return
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = (ap.cursor + delta + rows.length) % rows.length
        ap.cursor = next
        rows.forEach((row, i) => row.classList.toggle('is-cursor', i === next))
        rows[next]?.scrollIntoView({ block: 'nearest' })
        return
      }
      if (event.target instanceof HTMLElement && event.target.id === 'planner-active-replace-search' && event.key === 'Enter') {
        const pickedBtn = (rows[ap.cursor] ?? rows[0])?.querySelector<HTMLButtonElement>('.planner-active-opt')
        if (pickedBtn) {
          event.preventDefault()
          pickedBtn.click()
        }
        return
      }
    }
  }
  if (page === 'builds' && pobView.tab === 'skills' && !event.ctrlKey && !event.metaKey && !event.altKey &&
    !root.querySelector('dialog[open]') && event.target instanceof HTMLInputElement && event.target.id === 'planner-skills-search') {
    const opts = [...root.querySelectorAll<HTMLButtonElement>('#planner-gem-jump-list [role="option"]')]
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!opts.length) return
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const next = (skillsState.jumpIndex + delta + opts.length) % opts.length
      skillsState.jumpIndex = next
      opts.forEach((opt, i) => {
        opt.classList.toggle('is-active-opt', i === next)
        opt.setAttribute('aria-selected', String(i === next))
      })
      event.target.setAttribute('aria-activedescendant', 'planner-gem-jump-opt-' + next)
      opts[next]?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (event.key === 'Enter') {
      const report = currentPlannerReport()
      const matches = report ? matchingGems(report, skillsState.groupQuery) : []
      if (!matches.length) return
      event.preventDefault()
      const idx = Math.min(Math.max(0, skillsState.jumpIndex), matches.length - 1)
      const picked = matches[idx]
      if (picked) jumpToPlannerGem(picked.gem.group, picked.gem.index)
      return
    }
    if (event.key === 'Escape' && skillsState.groupQuery) {
      event.preventDefault()
      skillsState.groupQuery = ''
      skillsState.jumpIndex = 0
      refreshPob()
      document.getElementById('planner-skills-search')?.focus({ preventScroll: true })
      return
    }
  }
  if (page === 'builds' && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Enter' &&
    event.target instanceof HTMLInputElement &&
    (event.target.classList.contains('planner-gem-level') || event.target.classList.contains('planner-gem-quality') || event.target.classList.contains('planner-gem-count'))) {
    event.preventDefault()
    event.target.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }
  if (legacyWorkspaces.planner && page === 'builds' && !pobView.home && currentPlannerReport() && !root.querySelector('dialog[open]')) {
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
  if (page === 'builds' && !pobView.home && pobView.tab === 'tree' && currentPlannerReport() && !event.altKey && !event.metaKey &&
    !event.defaultPrevented && !root.querySelector('dialog[open]') &&
    !(event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) {
    const key = event.key.toLowerCase()
    if ((!event.ctrlKey && key === '/') || (event.ctrlKey && !event.shiftKey && key === 'f')) {
      event.preventDefault()
      if (!event.repeat) document.getElementById('planner-tree-search')?.focus({ preventScroll: true })
      return
    }
    if (event.ctrlKey) return
    if (key === 'f') {
      event.preventDefault()
      if (!event.repeat) toggleTreeFullscreen()
      return
    }
    if (event.key === 'Escape' && treeState.fullscreen) {
      event.preventDefault()
      toggleTreeFullscreen(false)
      return
    }
    const command = ({ h: 'planner-tree-heat', p: 'planner-tree-power', s: 'planner-tree-sigma', '0': 'planner-tree-fit' } as Record<string, string>)[key]
    if (command) {
      event.preventDefault()
      if (!event.repeat) void dispatch(command)
      return
    }
  }
  if (page === 'exchange' && !event.ctrlKey && !event.metaKey && !event.altKey && !root.querySelector('dialog[open]') &&
    event.target instanceof HTMLInputElement && event.target.id === 'economy-lookup-query') {
    const first = root.querySelector<HTMLButtonElement>('[data-board-row]')
    if (event.key === 'ArrowDown' && first) {
      event.preventDefault()
      first.focus()
      return
    }
    if (event.key === 'Enter' && first?.dataset.action) {
      event.preventDefault()
      void dispatch(first.dataset.action)
      return
    }
    if (event.key === 'Escape' && economyLookup.query) {
      event.preventDefault()
      economyLookup.query = ''
      event.target.value = ''
      resetEconomyBoardPage()
      refreshLookupInPlace()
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
    if (handleOverlayHelp(event, preview)) return
    if (previewConverterMenu && event.key === 'Escape') {
      event.preventDefault()
      closePreviewConverterMenu()
      return
    }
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
        overlayConvertFrom = ''
        overlayConvertTo = ''
        closePreviewConverterMenu()
        const bundle = previewOverlayBundle()
        const pop = preview.querySelector('#overlay-currency-popular')
        if (pop) pop.innerHTML = overlayCurrencyQuery.trim() ? '' : overlayCurrencyPopular(bundle, preferences.defaultCurrency, picked, preferences.pinnedCurrencies)
        const res = preview.querySelector('#overlay-currency-results')
        if (res) res.innerHTML = overlayCurrencyResults(overlayCurrencyQuery, bundle, preferences.defaultCurrency, picked)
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
      if (overlayTab === 'field') {
        const fieldInput = preview.querySelector<HTMLInputElement>('#overlay-field-query')
        fieldInput?.focus()
        fieldInput?.select()
        return
      }
      if (overlayTab !== 'currency') {
        overlayTab = 'currency'
        preview.innerHTML = renderPreviewDialog()
      }
      preview.querySelector<HTMLInputElement>('#overlay-currency-query')?.focus()
      return
    }
    if (!typing && (event.key === '1' || event.key === '2' || event.key === '3')) {
      const tabOrder: OverlayTab[] = ['item', 'currency', 'field']
      closePreviewConverterMenu()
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
  if (page === 'guides' && view.guideTab === 'guides' && !search && !confirmation && !preview && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const target = event.target instanceof HTMLElement ? event.target : undefined
    const typing = Boolean(target?.closest('input, textarea, select, [contenteditable]'))
    if (event.key === '/' && !typing) {
      event.preventDefault()
      const fieldInput = document.getElementById('guide-search') as HTMLInputElement | null
      fieldInput?.focus()
      fieldInput?.select()
      return
    }
    if (target?.id === 'guide-search') {
      const rows = [...document.querySelectorAll<HTMLButtonElement>('#guide-list [data-guide]')]
      if (event.key === 'ArrowDown' && rows.length) {
        event.preventDefault()
        const firstRow = rows[0]
        firstRow.focus()
        if (firstRow.dataset.guide) selectGuideRow(firstRow.dataset.guide, true)
        return
      }
      if (event.key === 'Enter' && rows.length) {
        event.preventDefault()
        const topId = rows[0].dataset.guide
        if (topId) selectGuideRow(topId, false)
        document.getElementById('guide-detail-heading')?.focus()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (view.guideQuery) {
          view.guideQuery = ''
          const input = target as HTMLInputElement
          input.value = ''
          refreshGuidesInPlace()
        } else {
          target.blur()
        }
        return
      }
    }
    const inGuideList = target?.closest('#guide-list')
    if (inGuideList) {
      const rows = [...document.querySelectorAll<HTMLButtonElement>('#guide-list [data-guide]')]
      const idx = rows.findIndex(row => row === target || row.contains(target ?? null))
      if (idx >= 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End')) {
        event.preventDefault()
        const nextIdx = event.key === 'ArrowDown' ? Math.min(idx + 1, rows.length - 1)
          : event.key === 'ArrowUp' ? Math.max(idx - 1, 0)
          : event.key === 'Home' ? 0 : rows.length - 1
        const nextRow = rows[nextIdx]
        const nextId = nextRow?.dataset.guide
        if (nextId) {
          selectGuideRow(nextId, true)
          nextRow.scrollIntoView({ block: 'nearest' })
        }
        return
      }
      if (idx >= 0 && event.key === 'Enter') {
        event.preventDefault()
        const id = rows[idx]?.dataset.guide
        if (id) selectGuideRow(id, false)
        document.getElementById('guide-detail-heading')?.focus()
        return
      }
    }
    if (target?.closest('#guide-detail-host') && !typing && event.key === 'Escape') {
      event.preventDefault()
      const activeId = view.guide?.id ?? filteredGuides()[0]?.id
      const targetRow = activeId
        ? document.querySelector<HTMLButtonElement>('#guide-list [data-guide="' + CSS.escape(activeId) + '"]')
        : undefined
      ;(targetRow ?? document.getElementById('guide-search'))?.focus({ preventScroll: false })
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
    const latest = readState()
    const sameLiveSession = state.session && !state.session.finishedAt && !latest.session?.finishedAt &&
      latest.session?.startedAt === state.session.startedAt
    const gearChanged = JSON.stringify(state.gear) !== JSON.stringify(latest.gear) ||
      JSON.stringify(state.comparisonSlots) !== JSON.stringify(latest.comparisonSlots)
    state.gear = latest.gear
    state.comparisonSlots = latest.comparisonSlots
    state.campaigns = latest.campaigns
    state.campaignId = latest.campaignId
    state.pinned = latest.pinned
    state.ignoredMapRisks = latest.ignoredMapRisks
    state.build = latest.build
    state.session = latest.session
    state.journalArchive = latest.journalArchive
    const patchJournal = sameLiveSession && page === 'journal'
    if (patchJournal) refreshSessionViews(true)
    else updateSessionChip()
    if (!patchJournal && canRefresh()) {
      const visible = filteredGuides()
      if (!visible.some(entry => entry.id === view.guide?.id)) view.guide = visible[0]
      if (view.guideUndo && view.guideUndo.campaignId !== state.campaignId) view.guideUndo = undefined
      if (page === 'builds') refreshPob()
      else if (page === 'guides') patchFieldGuideInPlace()
      else if (page === 'exchange' && gearChanged) updateItemIntelligence()
      else if (page === 'home' || page === 'journal' || page === 'atlas' || page === 'settings') render()
    }
    const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
    if (dialog) dialog.innerHTML = renderPreviewDialog()
  } else if (event.key === 'lumina.upgrade-goals.v1') {
    replaceUpgradeGoals(readUpgradeGoals(), false)
    if (canRefresh()) {
      if (page === 'builds') refreshPob()
      else if (page === 'exchange' || page === 'home' || page === 'craft') render()
    }
    const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
    if (dialog) dialog.innerHTML = renderPreviewDialog()
  } else if (event.key === 'lumina.build-compass.v1') {
    if (page === 'home' && canRefresh()) render()
    const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
    if (dialog && (overlayTab === 'build' || overlayTab === 'item')) dialog.innerHTML = renderPreviewDialog()
  } else if (event.key === 'lumina.intelligence.v1' && event.newValue) {
    const latest = decodePreferences(event.newValue)
    const currencyChanged = latest.defaultCurrency !== preferences.defaultCurrency
    const pinsChanged = JSON.stringify(latest.pinnedCurrencies) !== JSON.stringify(preferences.pinnedCurrencies)
    const autoPcChanged = latest.autoPriceCheck !== preferences.autoPriceCheck
    const leagueChanged = latest.league !== preferences.league
    if (currencyChanged || pinsChanged || autoPcChanged || leagueChanged) {
      preferences.defaultCurrency = latest.defaultCurrency
      if (currencyChanged) exchangeGraphics.quoteCurrency = latest.defaultCurrency
      preferences.pinnedCurrencies = latest.pinnedCurrencies
      preferences.autoPriceCheck = latest.autoPriceCheck
      if (leagueChanged) {
        preferences.league = latest.league
        view.league = latest.league
        invalidateWbPriceCheck()
      }
      if (canRefreshExchange() && (page === 'home' || page === 'exchange' || page === 'settings')) render()
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog[open]')
      if (dialog) dialog.innerHTML = renderPreviewDialog()
    }
  }
})

installHoverTooltips({
  root, desktop,
  getBuildId: () => currentPlannerReport() ? preferences.character : '',
  getItemText: plannerHoverItem,
})
nav(page)
if (desktop) {
  void Promise.all([
    listenNative<'guides' | 'builds' | 'economy' | 'settings'>('overlay-panel', panel => nav(panel)),
    listenNative<WorkbenchSelection>('workbench-item', ({ text, slot, league, dest }) => {
      const item = safeItem(text)
      if (item && dest === 'pob-preview') {
        if (!canHandOffPobItem(item)) return
        const inspectedBefore = state.inspected
        const navAtStart = navigationRevision
        const request = ++pobPreviewRevision
        void native.queuePobPricePreview(item.raw).then(ticket => {
          if (state.inspected !== inspectedBefore || navAtStart !== navigationRevision || request !== pobPreviewRevision) return
          selectItem(item, undefined, true, { league: league ?? undefined, dest, previewTicket: ticket })
        }).catch(error => notify(String(error)))
        return
      }
      if (item) selectItem(item, isBaselineSlot(slot) ? slot : undefined, dest === 'price-check' || dest === 'baselines', { league: league ?? undefined, dest: dest ?? undefined })
    }),
    listenNative<{ raw: string; sequence: number }>('game-currency-copied', ({ raw, sequence }) => {
      const revision = ++currencyCopyRevision
      if (!state.ninjaOnCurrencyCopy || preferences.proxy) return
      const league = preferences.league || view.league || activeEconomyLeague() || resolveWbTradeLeague()
      const url = resolveCopiedNinjaCurrencyUrl(raw, league, activeEconomySnapshots())
      if (!url) return
      void native.openCopiedCurrencyOverlay(sequence, url).then(opened => {
        if (!opened || revision !== currencyCopyRevision) return
      }).catch(() => notify('Could not open the exact currency page in the overlay.'))
    }),
    listenNative<{ raw: string; sequence: number }>('game-price-item-copied', ({ raw, sequence }) => {
      ++currencyCopyRevision
      const item = safeItem(raw)
      if (!state.priceCheckOnGameCopy || !item || !canOpenItemPriceCheck(item)) return
      void native.openCopiedPriceCheck(sequence).catch(() => notify('Could not open Price Check for the copied item.'))
    }),
    listenNative<string>('inspection-error', message => notify(message)),
    listenNative<string>('pob-editor-progress', updatePobEditorStatus),
    listenNative('pob-quit-pending', () => {
      nav('builds')
      notify('Finish saving or closing Path of Building 2. Lumina will quit when it closes.')
    }),
    listenNative('pob-quit-paused', () => notify('Lumina stayed open because the Build Planner is still running. You can quit again when ready.')),
    listenNative<GameBatch>('game-events', batch => {
      if (pendingLog) {
        pendingLog.push(batch)
        if (pendingLog.length > 32) pendingLog.shift()
      } else acceptLog(batch)
    }),
    listenNative<LogStatusUpdate>('log-status', status => {
      if (pendingLog) pendingLogStatuses.set(status.id, status)
      else applyLogStatus(status)
    }),
  ]).then(async () => {
    if (state.ninjaOnCurrencyCopy || state.priceCheckOnGameCopy) {
      void native.setCurrencyCopyWatch(state.ninjaOnCurrencyCopy, state.priceCheckOnGameCopy).catch(() =>
        notify('Lumina could not listen for in-game item copies.'))
    }
    void native.setCaptureShortcut(state.shortcut).catch(error => {
      view.bindingError = String(error)
      if (page === 'settings' && canRefresh()) render()
      notify('The inspector shortcut is unavailable. Choose another in Settings.')
    })
    void native.setEconomyShortcut(state.economyShortcut).catch(error => {
      view.economyBindingError = String(error)
      if (page === 'settings' && canRefresh()) render()
    })
    window.addEventListener('lumina:compass-notes', () => {
      if (page === 'home' && canRefresh()) render()
    })
    if (page === 'home') readCachedMarket()
    void ensureLibrary().then(() => {
      if ((page === 'home' || page === 'builds' || (page === 'exchange' && view.exchangeTab === 'price-check')) && canRefresh()) render()
    }).catch(() => {
      if (page === 'builds' && canRefresh()) render()
    })
    if (state.logPath) {
      try {
        await switchLog(state.logPath)
        if (canRefresh()) render()
      } catch {
        view.logWatching = false
        view.logStatus = 'error'
        view.logStatusNote = 'Saved log folder is unavailable.'
        if (canRefresh()) render()
        notify('Lumina could not reopen the saved client log.')
      }
    }
    // Warm the default poe.ninja cache in the background so the Currency HUD has live prices immediately.
    if (!preferences.proxy) {
      const serial = ++overlayBundleSerial
      const source = effectiveEconomySource(preferences.proxy)
      const requestedLeague = preferences.league
      void native.refreshOverlayEconomy(source, requestedLeague || undefined, false).then(bundle => {
        if (serial !== overlayBundleSerial || effectiveEconomySource(preferences.proxy) !== source || preferences.league !== requestedLeague) return
        intel.overlaySnapshots = bundle.snapshots
        applyDefaultLeagueFromBundle(bundle.league)
        if (page === 'exchange' && canRefreshExchange()) updateExchange()
        else if (page === 'home' && canRefresh()) render()
      }).catch(() => undefined)
    }
  }).catch(error => notify('Lumina could not connect to Windows. ' + String(error)))
}

async function switchLog(path: string | null) {
  if (pendingLog) throw new Error('Wait for the current log change to finish.')
  pendingLog = []
  pendingLogStatuses.clear()
  try {
    watchId = await native.watchLog(path)
    view.logWatching = watchId !== null
    view.logStatus = watchId !== null ? 'watching' : 'idle'
    view.logStatusNote = ''
    view.zone = ''
    noteGuideReward()
  } finally {
    const batches = pendingLog
    const status = pendingLogStatuses.get(watchId ?? 0)
    pendingLog = undefined
    pendingLogStatuses.clear()
    if (status) applyLogStatus(status, false)
    for (const batch of batches) acceptLog(batch)
  }
}

function applyLogStatus(status: LogStatusUpdate, refresh = true) {
  // The native watcher reserves ID 0 for disconnect. Late events from a
  // previous watcher must not replace a new connection or revive a stopped one.
  if (status.id !== (watchId ?? 0)) return
  if (status.status === 'stopped') {
    view.logWatching = false
    view.logStatus = 'idle'
    view.logStatusNote = ''
  } else {
    view.logWatching = status.status === 'watching'
    view.logStatus = status.status
    view.logStatusNote = status.message
  }
  if (!refresh) return
  if (canRefresh() && (page === 'home' || page === 'journal' || page === 'settings')) {
    render()
  } else {
    const label = view.logStatus === 'watching'
      ? 'Log connected'
      : view.logStatus === 'waiting'
        ? 'Waiting for log'
        : view.logStatus === 'retrying'
          ? 'Reconnecting log…'
          : view.logStatus === 'error'
            ? 'Log unavailable'
            : 'Ready to inspect'
    const pill = document.querySelector<HTMLElement>('.shell-status')
    if (pill) {
      const text = pill.querySelector<HTMLElement>('span:nth-child(2)')
      const dot = pill.querySelector<HTMLElement>('.status-dot')
      if (text) text.textContent = label
      if (dot) dot.classList.toggle('online', view.logWatching)
    }
  }
}

function acceptLog(batch: GameBatch) {
  if (batch.id !== watchId) return
  if (batch.reset) { view.zone = ''; noteGuideReward() }
  let rewardObserved = false
  const entries: JournalEntry[] = batch.events.flatMap<JournalEntry>(event => {
    if (event.kind === 'rewardSignal') {
      noteGuideReward(event)
      rewardObserved = true
      return []
    }
    if (event.kind === 'zone') {
      view.zone = event.name
      return [{ kind: 'zone', text: 'Entered ' + event.name, at: event.at }]
    }
    if (event.kind === 'level') return [{ kind: 'level', text: 'Level ' + event.level, at: event.at }]
    return [{ kind: 'death', text: 'Death observed in Client.txt', at: event.at }]
  })
  recordEvents(entries)
  if (page === 'guides' && (batch.reset || rewardObserved || entries.some(entry => entry.kind === 'zone'))) {
    const areaChip = document.getElementById('guide-area-chip')
    if (areaChip) {
      const preserved = captureUiState(areaChip)
      areaChip.innerHTML = guideAreaStrip()
      restoreUiState(areaChip, preserved)
      if (view.guideScope === 'zone' && canRefresh()) patchFieldGuideInPlace()
    } else if (canRefresh()) {
      render()
    }
  }
}
