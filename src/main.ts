import './pob.css'
import './player-tools.css'
import { isComparableGear, isFullItemPaste, itemClassKey, parseItem, SAMPLE_CURRENT, SAMPLE_ITEM, tradeCriteria, type Item } from './items'
import { parseBuild } from './builds'
import { guides, guideMatches, guidesForZone } from './guide'
import { desktop, chooseFile, listenNative, native, type GameBatch, type WorkbenchSelection } from './native'
import { baselineKey, baselineLabel, baselineSlots, isBaselineSlot, matchingBaseline, sameItemText, saveBaseline, type BaselineSlot } from './gear'
import { activeCampaign, addCampaign, editedBaseline, journalSession, preferredBaseline, removeCampaign, renameCampaign, state, saveState, view, type JournalEntry } from './state'
import { amount, e, icon, safeItem } from './ui'
import { frame, home, journal, journalEntries, journalSummary, journalValuation, pages, settings, type Page } from './dashboard'
import { recentItemRow, workbench } from './workbench'
import { recentItems, rememberItem, saveRecentItems } from './inspection-history'
import { overlayBody, switchOverlayBaseline, type OverlayTab } from './overlay'
import { fieldGuide, guideList, guideRow, builds, riskResult } from './reference-views'
import { choosePair, conversionResult, exchange, exchangeWatch, officialSpendOptions, updateExchangeWatch } from './exchange-view'
import { marketIdByName, type MarketHistory } from './market'
import { intel, isCategory, isStale, itemQuantity, preferences, priceLookup, savePreferences, type CatalogEntry } from './intelligence'
import { compareCharacter, createCharacter, enrichItem, importCharacter, invalidateItem, loadEconomy, priceBuild, readCharacter, refreshItemPrice, runPob, saveVariant, simulateCharacter } from './intelligence-actions'
import { catalogEntryDetails, economyConversion, economyQuoteOptions, itemIntelligence } from './intelligence-view'
import { guardrailStats, type Guardrails } from './upgrade'
import { notify } from './toast'
import { account, accountAction, readAccountStatus } from './account'
import { accountPage, accountPanel } from './account-view'
import { currencyLabel } from './currency-view'
import { directory, directoryName, directoryPair, loadDirectoryFacts, selectCurrencyGroup, stackValue, updateDirectory } from './currency-directory'
import { calculationRows, choosePobTab, currentPobReport, gemOptions, pobView, resetPobView, settingEditor, settingResults } from './pob-view'
import { passiveResults, treeView } from './pob-tree'
import { affixPoolRows, browseDatabase, database, databaseDetails, databasePage, loadAffixPool, selectDatabaseEntry } from './database-view'
import { atlasPage, atlasRisk, atlasView } from './atlas-view'
import { atlasMilestone, atlasRoutes } from './atlas'
import { clearFilterImport, filterCurrencyResults, filterPage, filterPreviewPanel, filterView, importFilter, saveFilterToGame, selectFilterPreset, toggleFilterCurrency, updateFilterSetting, workshopExport } from './filter-view'
import { isMapItem } from './map-risk'
import { addCraftMaterial, craft, craftMaterialMatches, craftPage, craftView, removeCraftMaterial, saveCraftSettings, setCraftMaterial } from './craft-view'
import { isBudgetCurrency } from './craft-budget'

const root = document.querySelector<HTMLDivElement>('#app')!
const requestedPage = new URLSearchParams(location.search).get('page')
let page: Page = pages.find(link => link.id === requestedPage)?.id ?? 'home'
let overlayText: string | null = null
let overlayTab: OverlayTab = 'item'
let overlayComparisonSlot: BaselineSlot | undefined
let lookupTimer: number | undefined
let lookupRevision = 0
let catalogRows: CatalogEntry[] = []
let cacheChecked = false
let currentSaveShortcut = false
let watchId: number | null = null
let pendingLog: GameBatch[] | undefined

function persist() {
  try {
    saveState()
  } catch {
    notify('Windows could not save Lumina’s local data.')
  }
}

function render(resetScroll = false) {
  root.querySelector<HTMLDialogElement>('#confirm-dialog[open]')?.close()
  const previous = document.querySelector('main')?.scrollTop ?? 0
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  const output = { home, items: workbench, database: databasePage, craft: craftPage, guides: fieldGuide, atlas: atlasPage, builds,
    exchange, filters: filterPage, journal, account: accountPage, settings }[page]()
  const railScroll = root.querySelector('.sidebar')?.scrollTop ?? 0
  root.innerHTML = frame(page, output)
  if (page === 'exchange' && directory.open) void loadDirectoryFacts()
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
  if (desktop && next === 'items') void enrichItem(state.inspected, updateItemIntelligence)
  if (desktop && next === 'builds' && preferences.character && !currentPobReport() && !intel.characterBusy) void runPob(readCharacter, refreshPob)
  if (desktop && next === 'account') void readAccountStatus().then(updateAccount).catch(error => {
    account.error = String(error)
    updateAccount()
  })
  if (desktop && changed && next === 'exchange' && preferences.proxy) void loadEconomy(false, updateExchange)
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

function refreshPob() {
  if (page === 'builds') render()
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
  return (destinations ? '<p class="eyebrow padded">Go to</p>' + destinations : '') +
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
  const current = entries.filter(entry => entry.at >= session.startedAt)
  if (!current.length) return false
  session.entries = [...session.entries, ...current].slice(-1000)
  persist()
  if (page === 'journal' && journalSession() === session) {
    document.getElementById('journal-summary')!.innerHTML = journalSummary(session)
    document.getElementById('journal-valuation')!.innerHTML = journalValuation(session)
    document.getElementById('journal-entries')!.innerHTML = journalEntries(session)
  }
  return true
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
  persist()
  render()
  notify('Imported ' + build.name + '.', true)
}

function selectItem(item: Item, slot?: BaselineSlot) {
  state.inspected = view.itemDraft = item.raw
  if (slot !== undefined && matchingBaseline(state.gear, item, slot)) state.comparisonSlots[itemClassKey(item)] = slot
  view.itemError = ''
  persist()
  if (state.keepRecentItems) {
    try { saveRecentItems(rememberItem(recentItems(), item)) } catch { notify('Lumina could not save the recent inspection list.') }
  }
  nav('items')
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
      notify('Saved ' + item.name + ' to slot ' + slot + '.' + (resetThresholds ? ' Set new thresholds for this baseline.' : ''), true)
    } else {
      notify('Inspected ' + item.name + '.', true)
      return selectItem(item)
    }
    view.baselineError = ''
    persist()
    render()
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
  }
}

function toggleEntry(entries: string[], id: string) {
  return entries.includes(id) ? entries.filter(entry => entry !== id) : [...entries, id]
}

async function dispatch(id: string) {
  const [name, target] = id.split(':')
  switch (name) {
    case 'database-find':
      Object.assign(database, { query: decodeURIComponent(target).slice(0, 110), kind: '', offset: 0 })
      selectDatabaseEntry()
      return nav('database')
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
    case 'craft-for':
      saveCraftSettings(decodeURIComponent(target).slice(0, 100), craft.league, craft.currency, craft.attempts)
      return nav('craft')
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
    case 'atlas-route':
      if (atlasRoutes.some(route => route.id === target)) { atlasView.route = target; render() }
      return
    case 'atlas-copy-last': {
      const item = safeItem(state.inspected)
      if (!item || !isMapItem(item)) throw new Error('Inspect a Waystone or Tablet in Item Workbench first.')
      atlasView.copy = state.inspected
      atlasView.checkedCopy = true
      return render()
    }
    case 'filter-preset':
      selectFilterPreset(target)
      return render()
    case 'filter-currency':
      toggleFilterCurrency(decodeURIComponent(target))
      return render()
    case 'filter-clear':
      clearFilterImport()
      return render()
    case 'filter-export': {
      const output = workshopExport()
      downloadText(output.name, output.content)
      filterView.status = 'Export started for ' + output.name + '.'
      document.getElementById('filter-export-status')!.textContent = filterView.status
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
      saveRecentItems([])
      render()
      return notify('Recent inspections cleared.', true)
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
    case 'trade': return native.reference('https://www.pathofexile.com/trade2')
    case 'exchange-source': return native.reference('https://www.pathofexile.com/developer/docs/reference#currencyexchange')
    case 'preview': {
      const text = safeItem(state.inspected)?.raw ?? SAMPLE_ITEM
      if (desktop) return native.preview(text)
      overlayText = text
      overlayTab = 'item'
      overlayComparisonSlot = undefined
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.innerHTML = overlayBody(text, overlayTab, view.zone, state, undefined, undefined, null)
      return dialog.showModal()
    }
    case 'overlay-tab':
      if (target === 'item' || target === 'currency' || target === 'field' || target === 'build') {
        overlayTab = target
        const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
        if (dialog?.open) {
          dialog.innerHTML = overlayBody(overlayText, overlayTab, view.zone, state, undefined, overlayComparisonSlot, null)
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
      if (target === 'guides' || target === 'builds' || target === 'exchange') return nav(target)
      return
    case 'close-overlay':
      return document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
    case 'overlay-workbench':
      if (!overlayText) return
      return selectItem(parseItem(overlayText), overlayComparisonSlot)
    case 'group':
      view.guideGroup = target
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
    case 'risk':
      view.riskChecked = true
      document.getElementById('risk-result')!.innerHTML = riskResult()
      return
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
      choosePobTab(target)
      return render()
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
      const data = await native.exportPob(build.id, share)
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
      const ready = await native.pobEditorReady()
      if (!ready && !await confirmAction('Download the full PoB2 editor?', 'Lumina will download the official 383 MB release and keep it on this PC for future use.', 'Download editor')) return
      const build = preferences.characters.find(row => row.id === preferences.character)
      pobView.editorBusy = true
      updatePobEditorStatus(ready ? 'Opening the full editor…' : 'Starting the PoB2 download…')
      refreshPob()
      try {
        await native.openPobEditor(!ready, build?.id, build?.name)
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
      treeView.zoom = 1
      return render()
    case 'pob-tree-zoom':
      treeView.zoom = Math.max(0.5, Math.min(4, treeView.zoom * (target === 'in' ? 1.3 : 1 / 1.3)))
      return render()
    case 'pob-calcs':
      pobView.minion = target === 'minion'
      return render()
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
    case 'ninja-refresh': return loadEconomy(true, updateExchange)
    case 'item-price': return refreshItemPrice(state.inspected, updateItemIntelligence)
    case 'test-price-proxy': {
      const proxy = preferences.proxy
      if (!proxy || intel.proxyStatus === 'Checking connection…') return
      const show = (message: string) => {
        if (proxy !== preferences.proxy) return
        intel.proxyStatus = message
        const label = document.getElementById('proxy-status')
        if (label) label.textContent = message
      }
      show('Checking connection…')
      try {
        const leagues = await native.marketLeagues(proxy, true)
        show(leagues.length ? 'Proxy ready · ' + leagues.length + ' leagues · Active league ' + leagues[0].name : 'The proxy returned no available leagues.')
      } catch (error) { show(String(error)) }
      return
    }
    case 'ninja-watch': {
      const loaded = intel.economy
      if (!loaded || !isCategory(loaded.category) || loaded.category !== preferences.category || loaded.league !== preferences.league) return
      const quote = loaded.quotes.find(row => row.id === intel.selectedPrice)
      if (!quote) return
      const old = preferences.watch.findIndex(row => row.id === quote.id && row.league === loaded.league && row.category === loaded.category)
      if (old >= 0) preferences.watch.splice(old, 1)
      else {
        if (preferences.watch.length >= 50) throw new Error('The watchlist holds up to 50 prices.')
        preferences.watch.push({ league: loaded.league, category: loaded.category, id: quote.id, name: quote.name })
      }
      savePreferences()
      return updateExchange()
    }
    case 'ninja-watched': {
      const row = preferences.watch[Number(target)]
      if (!row) return
      preferences.league = row.league
      preferences.category = row.category
      intel.priceQuery = ''
      savePreferences()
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
      recordEvents([{ at: Date.now(), kind: 'loot', text: 'Market estimate · ' + quantity + ' × ' + estimate.quote.name,
        value: { league: estimate.snapshot.league, currency: estimate.snapshot.primary_name, amount: value, observedAt: estimate.snapshot.observed_at } }])
      notify('Loot estimate added to the current session.', true)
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

root.addEventListener('paste', event => {
  const field = event.target
  if (!state.inspectOnPaste || !(field instanceof HTMLTextAreaElement) || field.id !== 'item-input') return
  if (!isFullItemPaste(field.value, field.selectionStart, field.selectionEnd)) return
  const text = event.clipboardData?.getData('text/plain')
  const item = text && safeItem(text)
  if (!item) return
  event.preventDefault()
  selectItem(item)
  notify('Inspected ' + item.name + '.', true)
})

root.addEventListener('toggle', event => {
  if (!(event.target instanceof HTMLDetailsElement) || !event.target.isConnected) return
  if (event.target.id === 'recent-items') view.recentOpen = event.target.open
  if (event.target.id === 'comparison-thresholds') view.thresholdsOpen = event.target.open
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
      document.getElementById('directory-value')!.innerHTML = stackValue()
      break
    case 'craft-material-name':
      craftView.material = input.value
      document.getElementById('craft-material-matches')!.innerHTML = craftMaterialMatches()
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
      document.getElementById('database-pool')!.innerHTML = affixPoolRows()
      break
    case 'atlas-copy':
      atlasView.copy = input.value
      atlasView.checkedCopy = false
      document.getElementById('atlas-risk-result')!.replaceChildren()
      break
    case 'filter-query':
      filterView.query = input.value
      document.getElementById('filter-currency-results')!.innerHTML = filterCurrencyResults()
      break
    case 'filter-area':
      filterView.area = input.valueAsNumber
      document.getElementById('filter-area-value')!.textContent = input.value
      document.getElementById('filter-preview')!.innerHTML = filterPreviewPanel()
      break
    case 'item-input': view.itemDraft = input.value; break
    case 'pob-name': intel.importName = input.value; break
    case 'pob-text': intel.importText = input.value; break
    case 'pob-new-level': pobView.creation.level = input.value; break
    case 'pob-new-name': pobView.creation.name = input.value; break
    case 'pob-preview-item': pobView.gearText = input.value; break
    case 'pob-gem-search': {
      pobView.gemQuery = input.value
      const report = currentPobReport()
      if (report) document.getElementById('pob-add-gem')!.innerHTML = gemOptions(report)
      break
    }
    case 'pob-tree-search': {
      treeView.query = input.value
      const report = currentPobReport()
      if (report) document.getElementById('pob-node-results')!.innerHTML = passiveResults(report)
      break
    }
    case 'pob-setting-search': {
      pobView.settingQuery = input.value
      const report = currentPobReport()
      if (report) {
        const select = document.getElementById('pob-setting') as HTMLSelectElement
        select.innerHTML = settingResults(report)
        pobView.setting = select.value
        document.getElementById('pob-setting-editor')!.innerHTML = settingEditor(report)
      }
      break
    }
    case 'pob-stat-search': {
      pobView.statQuery = input.value
      const report = currentPobReport()
      if (report) document.getElementById('pob-calculation-rows')!.innerHTML = calculationRows(report)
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
      document.querySelector('#guide-list')!.innerHTML = guideList()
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
      document.getElementById('spend')!.innerHTML = officialSpendOptions()
      if (!view.spend) document.getElementById('market-estimate')!.innerHTML = conversionResult()
      break
    case 'ninja-quantity':
      intel.conversionQuantity = input.value
      document.querySelector('#ninja-conversion')!.innerHTML = economyConversion()
      break
    case 'quantity':
      view.quantity = input.value
      document.querySelector('#market-estimate')!.innerHTML = conversionResult()
      break
  }
})

root.addEventListener('change', event => {
  const input = event.target as HTMLSelectElement
  if (input.id === 'database-kind') {
    Object.assign(database, { kind: input.value, offset: 0 })
    browseDatabase()
  }
  if (input.id === 'filter-palette' || input.id === 'filter-font' || input.id === 'filter-sound') {
    try {
      updateFilterSetting(input.id, input.value)
      document.getElementById('filter-preview')!.innerHTML = filterPreviewPanel()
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
      void importFilter(event.target.files[0]).then(() => { if (page === 'filters') render() }).catch(error => notify(String(error)))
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
  }
  if (input.id === 'directory-group') { directory.group = input.value; updateDirectory(true) }
  if (input.id === 'directory-item') { directory.selected = input.value; updateDirectory(false) }
  if (input.id === 'directory-league') {
    view.league = input.value
    if (view.exchangeTarget) selectMarketItem(view.exchangeTarget)
    else choosePair()
    document.getElementById('directory-value')!.innerHTML = stackValue()
  }
  if (input.id === 'spend') { view.exchangeTarget = ''; view.spend = input.value; choosePair(); render() }
  if (input.id === 'receive') { view.receive = input.value; render() }
  if (input.id === 'session-timeline') { view.archiveIndex = Number(input.value); render() }
  if (input.id === 'pob-character') {
    if (intel.characterBusy) return
    preferences.character = input.value
    intel.compare = undefined
    intel.comparisonSlot = ''
    intel.scenario = undefined
    intel.scenarioDrafts = {}
    intel.characterError = ''
    resetPobView()
    savePreferences()
    void runPob(readCharacter, refreshPob)
  }
  if (input.id === 'pob-preview-slot') pobView.gearSlot = input.value
  if (input.id === 'pob-new-class') pobView.creation.class = input.value
  if (input.id === 'pob-setting') {
    pobView.setting = input.value
    const report = currentPobReport()
    if (report) document.getElementById('pob-setting-editor')!.innerHTML = settingEditor(report)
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
    savePreferences()
    invalidateItem()
    updateExchange()
    void loadEconomy(false, updateExchange)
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
      if (form.id === 'craft-plan-form') saveCraftSettings(String(data.get('name')), String(data.get('league')), String(data.get('currency')), Number(data.get('attempts')))
      else if (form.id === 'craft-material-form') addCraftMaterial(String(data.get('name')), Number(data.get('count')), price ? Number(price) : undefined)
      else setCraftMaterial(Number(form.dataset.craftMaterial), Number(data.get('count')), price)
      render()
    } catch (error) { notify(error instanceof Error ? error.message : String(error)) }
    return
  }
  if (form.id === 'database-pool-form') return void loadAffixPool(Number(data.get('level')), String(data.get('side')))
  if (form.id === 'atlas-risk-form') {
    atlasView.copy = String(data.get('map'))
    atlasView.checkedCopy = true
    document.getElementById('atlas-risk-result')!.innerHTML = atlasRisk() || '<p class="callout">Paste a Waystone, Tablet, or modifier first.</p>'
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
    const value = Number(data.get('amount'))
    const label = String(data.get('expense') ?? '').trim()
    const league = String(data.get('league') ?? '').trim()
    const currency = data.get('currency')
    if (!label || label.length > 100 || !league || league.length > 80 || !isBudgetCurrency(currency) ||
      !Number.isFinite(value) || value < 0.000001 || value > 1e9) return notify('Enter a league, currency, expense, and valid amount.')
    const at = Date.now()
    if (recordEvents([{ at, kind: 'expense', text: label, value: { league, currency, amount: value, observedAt: at } }])) {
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
          url.pathname !== '/' || url.search || url.hash || url.username || url.password || ['poe.ninja', 'www.poe.ninja'].includes(url.hostname)) throw new Error()
        next = url.origin
      } catch { return notify('Enter your HTTPS proxy origin or a local loopback URL.') }
    }
    if (next !== preferences.proxy.replace(/\/$/, '')) {
      preferences.proxy = next
      preferences.league = ''
      intel.leagues = []
      intel.economy = undefined
      intel.economyError = ''
      intel.proxyStatus = ''
      invalidateItem()
    }
    savePreferences()
    render()
    notify('Economy proxy saved.', true)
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
    persist()
    render()
    notify('Build thresholds saved.', true)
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
    if (state.session) {
      state.journalArchive = [state.session, ...state.journalArchive].slice(0, 10)
      while (JSON.stringify(state.journalArchive).length > 400_000) state.journalArchive.pop()
    }
    view.archiveIndex = -1
    state.session = { name, startedAt: Date.now(), entries: [] }
    persist()
    render()
  }
  if (form.id === 'journal-form') {
    const text = String(data.get('note') ?? '').trim()
    if (text && recordEvents([{ kind: 'note', text, at: Date.now() }])) form.reset()
  }
  if (form.id === 'shortcut-form') {
    const next = String(data.get('shortcut') ?? '').trim()
    if (!desktop) return notify('Configure the system shortcut in the Windows app.')
    if (currentSaveShortcut) return
    currentSaveShortcut = true
    void native.setCaptureShortcut(next).then(() => {
      state.shortcut = next
      view.bindingError = ''
      persist()
      if (page === 'settings') render()
      notify('Shortcut saved.', true)
    }).catch(error => {
      view.bindingError = String(error)
      if (page === 'settings') render()
    }).finally(() => { currentSaveShortcut = false })
  }
})

window.addEventListener('keydown', event => {
  if (event.isComposing) return
  if (event.target instanceof HTMLElement && event.ctrlKey && event.key === 'Enter' &&
    (event.target.id === 'item-input' || event.target.id === 'baseline-input')) {
    event.preventDefault()
    if (!event.repeat) void inspect(event.target.id === 'baseline-input')
    return
  }
  const search = root.querySelector<HTMLDialogElement>('#search-dialog[open]')
  const confirmation = root.querySelector<HTMLDialogElement>('#confirm-dialog[open]')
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

nav(page)
if (desktop) {
  void Promise.all([
    listenNative<'guides' | 'builds' | 'exchange'>('overlay-panel', panel => nav(panel)),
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
    if (state.logPath) {
      try {
        await switchLog(state.logPath)
        if (canRefresh()) render()
      } catch {
        notify('Lumina could not reopen the saved client log.')
      }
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
