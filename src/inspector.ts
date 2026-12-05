import { desktop, listenNative, native, type Inspection, type ZoneUpdate } from './native'
import { activeCampaign, appendSessionEntries, readState, saveStateSnapshot, type AppState } from './state'
import { guides } from './guide'
import {
  copyOverlayCriteria,
  defaultSelectedStatIds,
  overlayBody,
  overlayCatalog,
  overlayCategoryChips,
  overlayConversionCopyText,
  overlayConversionReadout,
  overlayCurrencyCard,
  overlayCurrencyDefaultPills,
  overlayCurrencyPopular,
  overlayCurrencyRatesHtml,
  overlayCurrencyResults,
  overlayFieldFilterChips,
  overlayFieldGuides,
  overlayFieldSummary,
  overlayItemCopyText,
  overlayItemLogPayload,
  overlayMarketTools,
  overlayPrice,
  overlayQuickBagInner,
  overlayQuickBagLogPayload,
  overlayRecentCurrencies,
  overlaySessionBar,
  overlayValuationForLog,
  overlayValueCopyText,
  overlayVerdict,
  overlayBaselineSection,
  resolveOverlaySelection,
  sanitizeOverlayQty,
  switchOverlayBaseline,
  type OverlayBuildFilter,
  type OverlayFieldFilter,
  type OverlayInsight,
  type OverlayMarketData,
  type OverlayQuickBagState,
  type OverlayTab,
  type OverlayTradeTuneState,
} from './overlay'
import { effectiveEconomySource, itemQuantity, readPreferences, replacePreferences, togglePinnedCurrency } from './intelligence'
import { buildSmartTradeSearch, type TradeTolerance } from './trade-search'
import { isTradeCurrency, type PriceHistoryWindow, type TradeCurrency } from './market-valuation'
import { currencyKey } from './currency-catalog'
import { notify } from './toast'
import { safeItem } from './ui'
import type { BaselineSlot } from './gear'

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
let fieldQuery = ''
let fieldFilter: OverlayFieldFilter = 'all'
let buildFilter: OverlayBuildFilter = 'All'
let chartWindow: PriceHistoryWindow = 7
let quickBag: OverlayQuickBagState = { open: false, items: [] }
let tradeTune: OverlayTradeTuneState = { open: false, options: {} }
let openedViaTab = false
let refreshingEconomy = false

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

function render() {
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
      bundle: desktop ? marketBundle : null,
      showExternal: desktop,
      chartWindow,
      quickBag,
      tradeTune,
      fieldFilter,
      buildFilter,
    },
  )
}

function refreshMarketToolsDom() {
  if (tab !== 'item') return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  const host = document.getElementById('overlay-market-tools')
  if (host && parsed) host.innerHTML = overlayMarketTools(parsed, insight, tradeTune)
}

function refreshItemComparisonDom() {
  if (tab !== 'item' || !saved) return
  const parsed = inspection?.text ? safeItem(inspection.text) : undefined
  if (!parsed) return
  const verdict = document.getElementById('overlay-verdict')
  if (verdict) verdict.innerHTML = overlayVerdict(parsed, saved, comparisonSlot)
  const baseline = document.getElementById('overlay-baseline')
  if (baseline) baseline.innerHTML = overlayBaselineSection(parsed, saved, comparisonSlot)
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
  if (results) results.innerHTML = currencyQuery.trim() ? overlayCurrencyResults(currencyQuery, bundle, defaultCurrency, selectedCurrency, resolved.results) : ''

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
  if (card) card.innerHTML = overlayCurrencyCard(selectedCurrency, stackQty, bundle, defaultCurrency, desktop, hasSession, pinnedCurrencies, convertTo, chartWindow, quickBag, convertFrom)
}

function updateConversionReadout() {
  const bagEl = document.getElementById('overlay-quick-bag')
  if (bagEl && quickBag.open) {
    const hasSession = Boolean(saved?.session && !saved.session.finishedAt)
    bagEl.innerHTML = overlayQuickBagInner(currentSelectedCurrency(), stackQty, desktop ? marketBundle : null, defaultCurrency, hasSession, quickBag.items)
  }
  const readout = document.getElementById('overlay-conv-readout')
  if (!readout) return
  const fromEl = document.getElementById('overlay-conv-from') as HTMLSelectElement | null
  const toEl = document.getElementById('overlay-conv-to') as HTMLSelectElement | null
  const from = fromEl?.value || currentSelectedCurrency()
  const to = toEl?.value || convertTo || defaultCurrency
  readout.innerHTML = overlayConversionReadout(from, to, stackQty, desktop ? marketBundle : null)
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
  // A refresh belongs to the open capture, not the tab: league-wide prices stay useful after a tab switch.
  const serial = pullSerial
  const prefs = readPreferences()
  if (marketBundle) marketBundle = { ...marketBundle, loading: true }
  refreshCurrencyDom(false)
  try {
    const bundle = await native.refreshOverlayEconomy(effectiveEconomySource(prefs.proxy), prefs.league || undefined, force)
    if (serial !== pullSerial) return
    // Supersede any slower disk read that started before these prices were saved.
    ++marketSerial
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
    if (serial !== pullSerial) return
    if (marketBundle) marketBundle = { ...marketBundle, loading: false }
    if (force) notify(String(error))
  } finally {
    refreshingEconomy = false
    if (serial === pullSerial) {
      refreshCurrencyDom()
      refreshItemPriceDom()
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
  const slot = document.getElementById('overlay-session-slot')
  if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
}

function openTab(next: OverlayTab) {
  if (tab === next && (inspection || openedViaTab) && root.firstElementChild) {
    if (next === 'currency') {
      window.requestAnimationFrame(() => focusCurrencySearch(false))
      if (!marketBundleRequested) void loadMarketBundle()
    }
    return
  }
  openedViaTab = true
  saved = readState()
  const latestPrefs = readPreferences()
  defaultCurrency = latestPrefs.defaultCurrency
  pinnedCurrencies = latestPrefs.pinnedCurrencies
  tab = next
  nativeTab = next
  if (next === 'currency') {
    currencyQuery = ''
    selectedCurrency = ''
    convertTo = ''
    convertFrom = ''
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    stackQty = parsed ? itemQuantity(parsed) : 1
  }
  marketBundleRequested = false
  render()
  if (next === 'currency') {
    window.requestAnimationFrame(() => focusCurrencySearch(false))
  }
  void loadMarketBundle(true)
}

async function pull() {
  const serial = ++pullSerial
  const capture = await native.readInspection()
  if (serial !== pullSerial) return
  inspection = capture
  insight = undefined
  comparisonSlot = undefined
  marketBundleRequested = false
  currencyQuery = ''
  selectedCurrency = ''
  convertTo = ''
  convertFrom = ''
  fieldQuery = ''
  fieldFilter = 'all'
  tradeTune = { open: false, options: {} }
  if (!capture) {
    openedViaTab = false
    saved = undefined
    ++marketSerial
    marketBundle = undefined
    root.replaceChildren()
    return
  }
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
  render()
  await native.showInspection(capture.id)
  if (serial !== pullSerial) return
  if (tab === 'currency') window.requestAnimationFrame(() => focusCurrencySearch(false))
  void loadMarketBundle(true)
  if (!capture.text) return
  const { loadItem } = await import('./item-insight')
  if (serial !== pullSerial) return
  const result = await loadItem(capture.text, readPreferences())
  if (serial !== pullSerial || !result) return
  insight = result
  if (tab === 'item') {
    refreshItemPriceDom()
    const catalog = document.getElementById('overlay-catalog')
    if (catalog) catalog.innerHTML = overlayCatalog(insight)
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
  const slot = document.getElementById('overlay-session-slot')
  if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
}

function act(name: string) {
  const colon = name.indexOf(':')
  const action = colon >= 0 ? name.slice(0, colon) : name
  const target = colon >= 0 ? name.slice(colon + 1) : ''

  if (action === 'overlay-baseline' && saved) {
    comparisonSlot = switchOverlayBaseline(root, inspection?.text ?? null, saved, target) ?? comparisonSlot
    return
  }
  if (action === 'overlay-default-currency' && isTradeCurrency(target)) {
    setDefaultCurrency(target)
    root.querySelector<HTMLButtonElement>('[data-action="overlay-default-currency:' + CSS.escape(target) + '"]')?.focus({ preventScroll: true })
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
    focusCurrencySearch(false)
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
      }])
      return result.added > 0
    })
    if (ok) notify('Logged drop to session.', true)
    return
  }
  if (action === 'overlay-refresh-economy') {
    return refreshEconomyOnline(true)
  }
  if (action === 'overlay-conv-swap') {
    const fromEl = document.getElementById('overlay-conv-from') as HTMLSelectElement | null
    const toEl = document.getElementById('overlay-conv-to') as HTMLSelectElement | null
    if (fromEl && toEl) {
      const nextFrom = toEl.value
      const nextTo = fromEl.value
      fromEl.value = nextFrom
      toEl.value = nextTo
      convertFrom = nextFrom
      convertTo = nextTo
      updateConversionReadout()
    }
    return
  }
  if (action === 'overlay-pick') {
    const picked = decodeURIComponent(target).trim()
    if (!picked) return
    selectedCurrency = picked
    convertTo = ''
    convertFrom = ''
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
      }])
      return result.added > 0
    })
    if (ok) notify('Logged ' + stackQty + ' × ' + current + ' to session.', true)
    return
  }
  if (action === 'overlay-copy-conv') {
    const fromEl = document.getElementById('overlay-conv-from') as HTMLSelectElement | null
    const toEl = document.getElementById('overlay-conv-to') as HTMLSelectElement | null
    const from = fromEl?.value || currentSelectedCurrency()
    const to = toEl?.value || convertTo || defaultCurrency
    const text = overlayConversionCopyText(from, to, stackQty, desktop ? marketBundle : null)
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
        value: { league: payload.league, currency: payload.currency, amount: payload.amount, observedAt: payload.observedAt },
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
    if (target !== 'all' && target !== 'unclaimed' && target !== 'bosses' && target !== 'endgame') return
    fieldFilter = target
    const filtersEl = document.getElementById('overlay-field-filters')
    const list = document.getElementById('overlay-field-list')
    if (filtersEl) filtersEl.innerHTML = overlayFieldFilterChips(fieldFilter)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter)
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
    if (!guides.some(guide => guide.id === id && guide.reward)) return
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
    const list = document.getElementById('overlay-field-list')
    if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter)
    notify(claimed ? 'Marked reward claimed.' : 'Marked reward unclaimed.', true)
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
  if (action === 'overlay-trade-search') {
    const parsed = inspection?.text ? safeItem(inspection.text) : undefined
    if (!parsed) return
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
    case 'overlay-tab:item': case 'overlay-tab:currency': case 'overlay-tab:field': case 'overlay-tab:build':
      tab = target as OverlayTab
      syncNativeTab()
      render()
      if (tab === 'currency') {
        focusCurrencySearch(false)
        if (desktop) return loadMarketBundle()
      } else {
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
    case 'overlay-page:builds': return desktop ? native.openPanel('builds') : location.assign('/?page=builds')
    case 'overlay-page:settings': return desktop ? native.openPanel('settings') : location.assign('/?page=settings')
    case 'overlay-workbench': if (desktop && inspection?.text && safeItem(inspection.text)) return native.workbench(inspection.text, comparisonSlot); return
    case 'close-overlay': return desktop ? native.dismiss() : root.replaceChildren()
  }
}

function isEditableTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable]'))
}

root.addEventListener('pointerdown', event => {
  if (!desktop) return
  const target = event.target instanceof Element ? event.target : null
  if (target?.closest('input, textarea, select, .search-field, .overlay-qty-label')) {
    void native.focusOverlayInput().catch(() => undefined)
  }
})

root.addEventListener('change', event => {
  const select = event.target
  if (!(select instanceof HTMLSelectElement)) return
  if (select.id === 'overlay-conv-to') {
    convertTo = select.value
    updateConversionReadout()
  } else if (select.id === 'overlay-conv-from') {
    convertFrom = select.value
    updateConversionReadout()
  }
})

root.addEventListener('click', event => {
  const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action
  if (!action) return
  void Promise.resolve(act(action)).catch(error => notify(String(error)))
})

root.addEventListener('input', event => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.id === 'overlay-currency-query') {
    currencyQuery = input.value
    refreshCurrencyDom()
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
    const list = document.getElementById('overlay-field-list')
    if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter)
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
      event.target.blur()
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
      refreshCurrencyDom()
      ;[...root.querySelectorAll<HTMLButtonElement>(selector)]
        .find(btn => btn.getAttribute('aria-pressed') === 'true' || btn.getAttribute('aria-selected') === 'true')
        ?.scrollIntoView({ block: 'nearest' })
    }
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (isEditableTarget(document.activeElement)) {
      ;(document.activeElement as HTMLElement).blur()
      return
    }
    void Promise.resolve(act('close-overlay')).catch(error => notify(String(error)))
    return
  }
  if (event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return
  if (event.key === '/') {
    event.preventDefault()
    if (tab !== 'currency') {
      tab = 'currency'
      syncNativeTab()
      render()
      if (desktop) void loadMarketBundle()
    }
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
    const panel = root.querySelector<HTMLElement>('.overlay-panel')
    if (panel) panel.dataset.overlaySize = saved.overlaySize || 'small'
    const slot = document.getElementById('overlay-session-slot')
    if (slot) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
    if (tab === 'field') {
      const summary = document.getElementById('overlay-field-summary')
      const list = document.getElementById('overlay-field-list')
      if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
      if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter)
    } else if (tab === 'build') {
      // Journal writes land here often during play; only redraw when checkpoints actually changed.
      if (JSON.stringify(previous?.build ?? null) !== JSON.stringify(saved.build ?? null)) render()
    } else if (tab === 'currency') {
      refreshCurrencyDom()
    } else if (tab === 'item') {
      refreshItemPriceDom()
      if (JSON.stringify(previous?.gear ?? null) !== JSON.stringify(saved.gear ?? null)) refreshItemComparisonDom()
    }
  } else if (event.key === 'lumina.intelligence.v1' && event.newValue) {
    const prefs = readPreferences()
    defaultCurrency = prefs.defaultCurrency
    pinnedCurrencies = prefs.pinnedCurrencies
    refreshCurrencyDom()
    refreshItemPriceDom()
    const slot = document.getElementById('overlay-session-slot')
    if (slot && saved) slot.innerHTML = overlaySessionBar(saved, defaultCurrency)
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
        const list = document.getElementById('overlay-field-list')
        if (summary) summary.innerHTML = overlayFieldSummary(zone.name, saved)
        if (list) list.innerHTML = overlayFieldGuides(zone.name, saved, fieldQuery, fieldFilter)
      } else render()
    }),
  ]).then(() => {
    if (!openedViaTab) safePull()
  }).catch(error => notify(String(error)))
} else render()
