import '@fontsource-variable/figtree'
import '@fontsource/cinzel/500.css'
import '@fontsource/cinzel/600.css'
import './styles.css'
import { itemClassKey, parseItem, SAMPLE_CURRENT, SAMPLE_ITEM, tradeCriteria } from './items'
import { parseBuild } from './builds'
import { guides, guideMatches, guidesForZone } from './guide'
import { desktop, chooseFile, listenNative, native, type GameBatch } from './native'
import { matchingBaseline, sameItemText, saveBaseline } from './gear'
import { activeCampaign, addCampaign, journalSession, readState, state, saveState, view, type AppState, type JournalEntry } from './state'
import { e, icon, safeItem } from './ui'
import { frame, home, journal, journalEntries, journalSummary, journalValuation, pages, settings, type Page } from './dashboard'
import { workbench } from './workbench'
import { overlayBody, overlayCatalog, overlayPrice, type OverlayTab } from './overlay'
import { fieldGuide, guideList, guideRow, builds } from './reference-views'
import { choosePair, conversionResult, exchange } from './exchange-view'
import type { MarketHistory } from './market'
import { intel, isCategory, isStale, preferences, savePreferences, type CatalogEntry } from './intelligence'
import { compareCharacter, enrichItem, importCharacter, invalidateItem, loadEconomy, overlayItem, priceBuild, readCharacter, runPob, simulateCharacter } from './intelligence-actions'
import { catalogEntryDetails, economyConversion, itemIntelligence, poe2dbUrl } from './intelligence-view'
import { guardrailStats, type Guardrails } from './upgrade'

const root = document.querySelector<HTMLDivElement>('#app')!
const overlay = new URLSearchParams(location.search).get('view') === 'overlay'
let page: Page = 'home'
let overlayText: string | null = null
let overlayTab: OverlayTab = 'item'
let overlayZone: string | null = null
let inspectionId: number | undefined
let overlaySaved: AppState | undefined
let overlayIntel: Awaited<ReturnType<typeof overlayItem>>
let lookupTimer: number | undefined
let catalogRows: CatalogEntry[] = []
let cacheChecked = false
let currentSaveShortcut = false
let watchId: number | null = null
let pendingLog: GameBatch[] | undefined
let toastTimer: number | undefined

function persist() {
  try {
    saveState()
  } catch {
    notify('Windows could not save Lumina’s local data.')
  }
}

function notify(message: string, success = false) {
  const toast = document.getElementById('toast')
  if (!toast) return
  toast.textContent = message
  toast.className = success ? 'toast successful' : 'toast'
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.className = 'toast hidden', 4500)
}

function render(resetScroll = false) {
  if (overlay) {
    root.innerHTML = overlayBody(overlayText, overlayTab, overlayZone, overlaySaved, overlayIntel)
    return
  }
  const previous = document.querySelector('main')?.scrollTop ?? 0
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  const output = { home, items: workbench, guides: fieldGuide, builds, exchange, journal, settings }[page]()
  root.innerHTML = frame(page, output)
  document.querySelector('main')?.scrollTo(0, resetScroll ? 0 : previous)
  if (resetScroll) {
    const heading = root.querySelector<HTMLElement>('main h1')
    heading?.setAttribute('tabindex', '-1')
    heading?.focus({ preventScroll: true })
  } else if (focused && !focused.isConnected && !focused.closest('dialog')) {
    const dataKey = focused.dataset.action !== undefined ? 'data-action' : focused.dataset.guide !== undefined ? 'data-guide' : 'data-nav'
    const value = focused.getAttribute(dataKey)
    const replacement = focused.id ? document.getElementById(focused.id) : value ?
      root.querySelector<HTMLElement>('[' + dataKey + '="' + CSS.escape(value) + '"]') : undefined
    replacement?.focus({ preventScroll: true })
  }
}

function nav(next: Page) {
  const changed = next !== page
  page = next
  if (page === 'guides' && !view.guide && view.zone) view.guide = guidesForZone(view.zone)[0]
  render(changed)
  if (desktop && next === 'items') void enrichItem(state.inspected, updateItemIntelligence)
  if (desktop && changed && next === 'exchange' && preferences.proxy) void loadEconomy(false, updateExchange)
  if (desktop && next === 'settings' && !intel.catalogInfo) {
    void native.catalogInfo().then(info => {
      intel.catalogInfo = info
      const label = document.getElementById('catalog-source-label')
      if (label) label.textContent = 'Local ExileData catalog · PoE2 ' + info.patch + ' · ' + info.records.toLocaleString() + ' records'
    }).catch(() => undefined)
  }
  if (next === 'exchange' && desktop && !cacheChecked) {
    cacheChecked = true
    void native.cachedMarket().then(cache => {
      if (!cache || view.market || view.marketBusy) return
      installMarket(cache)
      if (page === 'exchange') updateExchange()
    }).catch(() => undefined)
  }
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
  const results = pages.filter(link => q && link.label.toLowerCase().includes(q)).map(link => '<button class="result-row" data-nav="' + link.id + '">' +
    icon(link.icon) + '<span>' + e(link.label) + '</span>' + icon('arrow')).join('') +
    guides.filter(guide => guideMatches(guide, q)).slice(0, 8).map(guideRow).join('')
  return results
}

function searchCatalog(input: HTMLInputElement) {
  const results = document.querySelector('#search-results')
  if (!results) return
  window.clearTimeout(lookupTimer)
  catalogRows = []
  const query = input.value
  const local = searchResults(query)
  const canSearch = desktop && query.trim().length >= 2
  results.innerHTML = local || '<p class="muted padded" data-search-status>' + (canSearch ? 'Searching local catalog…' : 'No matching references.') + '</p>'
  if (!canSearch) return
  lookupTimer = window.setTimeout(() => {
    void native.catalogSearch(query.slice(0, 140)).then(rows => {
      if (!input.isConnected || !input.closest('dialog')?.open || input.value !== query) return
      catalogRows = rows
      if (rows.length) {
        results.querySelector('[data-search-status]')?.remove()
        results.insertAdjacentHTML('beforeend', '<p class="eyebrow padded">Local game catalog</p>' + rows.map((row, index) =>
          '<button class="result-row" data-action="catalog:' + index + '">' + icon('journal', 17) +
          '<span>' + e(row.name) + '<small>' + e(row.category) + '</small></span>' + icon('chevron', 15) + '</button>').join(''))
      } else if (!local) results.innerHTML = '<p class="muted padded">No matching references.</p>'
    }).catch(() => {
      if (input.isConnected && input.value === query && input.closest('dialog')?.open) {
        results.querySelector('[data-search-status]')?.remove()
        results.insertAdjacentHTML('beforeend', '<p class="muted padded">The local catalog is unavailable.</p>')
      }
    })
  }, 125)
}

function openSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('#search-dialog')!
  if (dialog.open) return
  dialog.innerHTML = '<div class="dialog-head"><div class="search-field">' + icon('search') +
    '<input id="global-search" type="search" maxlength="140" placeholder="Search Lumina" aria-label="Search Lumina"></div>' +
    '<button class="icon-button" aria-label="Close search" data-action="close-search">' + icon('close') + '</button></div><div class="dialog-results" id="search-results">' + searchResults('') + '</div>'
  dialog.showModal()
  dialog.querySelector('input')?.focus()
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

function acceptBuild(text: string) {
  const build = parseBuild(text)
  if (state.build && !window.confirm('Replace the current build and checkpoints?')) return
  state.build = build
  view.buildFilter = ''
  persist()
  render()
  notify('Imported ' + build.name + '.', true)
}

function editedBaseline() {
  return state.gear.find(entry => itemClassKey(entry) === view.gearClass) ??
    matchingBaseline(state.gear, safeItem(state.inspected))
}

function inspect(asBaseline = false) {
  try {
    const raw = asBaseline ? (view.baselineDraft ?? editedBaseline()?.text ?? '') : view.itemDraft
    const item = parseItem(raw)
    if (asBaseline) {
      const previous = matchingBaseline(state.gear, item)
      const resetThresholds = previous && !sameItemText(previous.text, raw) && Object.keys(previous.thresholds).length > 0
      state.gear = saveBaseline(state.gear, item)
      view.gearClass = itemClassKey(item)
      view.baselineDraft = undefined
      notify('Saved ' + item.name + ' for ' + item.itemClass.toLowerCase() + '.' + (resetThresholds ? ' Set new thresholds for this baseline.' : ''), true)
    } else {
      state.inspected = raw
      view.gearClass = ''
      notify('Inspected ' + item.name + '.', true)
    }
    if (asBaseline) view.baselineError = ''
    else view.itemError = ''
    persist()
    render()
    if (!asBaseline && desktop) void enrichItem(raw, updateItemIntelligence)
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
  const blob = new Blob([['Time (UTC),Type,Event,League,Currency,Amount,Valuation timestamp (UTC)', ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'lumina-session-' + new Date(session.startedAt).toISOString().slice(0, 10) + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function installMarket(data: MarketHistory) {
  view.market = data
  const names = [...new Set(data.markets.map(row => row.league))]
  if (!names.includes(view.league)) view.league = names.includes('Standard') ? 'Standard' : names[0] ?? ''
  choosePair()
}

function updateExchange() {
  const main = root.querySelector('main')
  if (page !== 'exchange' || !main) return
  const focused = document.activeElement
  main.innerHTML = exchange()
  if (focused && main !== focused && !focused.isConnected) {
    if (focused.id) document.getElementById(focused.id)?.focus({ preventScroll: true })
    else main.querySelector<HTMLElement>('[data-action="market"]')?.focus({ preventScroll: true })
  }
}

async function refreshMarket() {
  if (view.marketBusy) return
  if (!desktop) throw new Error('The GGG exchange connection is available in the Windows app.')
  view.marketBusy = true
  view.marketError = ''
  updateExchange()
  try {
    installMarket(await native.market())
  } catch (error) {
    view.marketError = String(error)
  } finally {
    view.marketBusy = false
    updateExchange()
  }
}

function toggleEntry(entries: string[], id: string) {
  return entries.includes(id) ? entries.filter(entry => entry !== id) : [...entries, id]
}

async function dispatch(id: string) {
  const [name, target] = id.split(':')
  switch (name) {
    case 'quit': return desktop ? native.quit() : undefined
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
    case 'poe2db': return native.reference(poe2dbUrl(decodeURIComponent(target)))
    case 'inspect': return inspect()
    case 'baseline': return inspect(true)
    case 'sample':
      view.itemDraft = SAMPLE_ITEM
      view.baselineDraft = SAMPLE_CURRENT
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
    case 'baseline-item':
      if (!state.inspected) throw new Error('Inspect an item first.')
      view.baselineDraft = state.inspected
      return inspect(true)
    case 'clear-baseline': {
      const selected = editedBaseline()
      if (!selected || !window.confirm('Remove the saved ' + selected.itemClass.toLowerCase() + ' baseline and its thresholds?')) return
      state.gear = state.gear.filter(entry => entry !== selected)
      view.gearClass = ''
      view.baselineDraft = undefined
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
      const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')!
      dialog.innerHTML = overlayBody(text, overlayTab, view.zone)
      return dialog.showModal()
    }
    case 'overlay-tab':
      if (target === 'item' || target === 'field' || target === 'build') {
        overlayTab = target
        if (overlay) render()
        else {
          const dialog = document.querySelector<HTMLDialogElement>('#preview-dialog')
          if (dialog?.open) {
            dialog.innerHTML = overlayBody(overlayText, overlayTab, view.zone)
            dialog.querySelector<HTMLButtonElement>('[data-action="overlay-tab:' + target + '"]')?.focus()
          }
        }
      }
      return
    case 'overlay-page':
      if (target === 'guides' || target === 'builds') return desktop ? native.openPanel(target) : nav(target)
      return
    case 'close-overlay':
      return desktop ? native.dismiss() : document.querySelector<HTMLDialogElement>('#preview-dialog')?.close()
    case 'overlay-workbench':
      if (!overlayText) return
      if (desktop) return native.workbench(overlayText)
      state.inspected = view.itemDraft = overlayText
      view.gearClass = ''
      persist()
      return nav('items')
    case 'group':
      view.guideGroup = target
      return render()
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
      return render()
    case 'import-build': {
      if (!desktop) throw new Error('Use the desktop app to open files, or paste Build Planner JSON here.')
      const path = await chooseFile('build')
      if (typeof path === 'string') {
        const text = await native.build(path)
        if (/\.(?:xml|txt)$/i.test(path) || text.trimStart().startsWith('<')) {
          return runPob(() => importCharacter(text), () => { if (page === 'builds') render() })
        }
        acceptBuild(text)
      }
      return
    }
    case 'pob-load': {
      const resume = page
      return runPob(readCharacter, () => { if (page === resume) render() })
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
      note.textContent = await priceBuild()
      return
    }
    case 'ninja-refresh': return loadEconomy(true, updateExchange)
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
      const estimate = intel.item?.raw === state.inspected ? intel.item.estimate : undefined
      if (!estimate || isStale(estimate.snapshot)) throw new Error('Refresh this estimate in Exchange before recording it.')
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
    view.guide = guides.find(entry => entry.id === button.dataset.guide)
    return nav('guides')
  }
  if (button.dataset.action) void dispatch(button.dataset.action).catch(error => notify(error instanceof Error ? error.message : String(error)))
})

root.addEventListener('input', event => {
  const input = event.target as HTMLInputElement
  switch (input.id) {
    case 'item-input': view.itemDraft = input.value; break
    case 'pob-name': intel.importName = input.value; break
    case 'pob-text': intel.importText = input.value; break
    case 'baseline-input': view.baselineDraft = input.value; break
    case 'risk-input': view.riskDraft = input.value; view.riskChecked = false; break
    case 'guide-search':
      view.guideQuery = input.value
      document.querySelector('#guide-list')!.innerHTML = guideList()
      break
    case 'global-search':
      searchCatalog(input)
      break
    case 'ninja-filter': {
      intel.priceQuery = input.value
      const position = input.selectionStart
      updateExchange()
      const replacement = document.querySelector<HTMLInputElement>('#ninja-filter')
      if (position !== null) replacement?.setSelectionRange(position, position)
      break
    }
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
  if (input.id === 'gear-class') {
    view.gearClass = input.value
    view.baselineError = ''
    view.baselineDraft = undefined
    render()
  }
  if (input.id === 'campaign-select' && state.campaigns.some(entry => entry.id === input.value)) {
    state.campaignId = input.value
    view.campaignError = ''
    persist()
    render()
  }
  if (input.id === 'league') { view.league = input.value; choosePair(); render() }
  if (input.id === 'spend') { view.spend = input.value; render() }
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
    savePreferences()
    void runPob(readCharacter, () => { if (page === 'builds') render() })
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
      if (level) level.value = String(gem.level)
      if (quality) quality.value = String(gem.quality)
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
  event.preventDefault()
  const form = event.target as HTMLFormElement
  const data = new FormData(form)
  if (form.id === 'pob-form') {
    const code = String(data.get('code') ?? '')
    const name = String(data.get('name') ?? '')
    intel.importName = name
    intel.importText = code
    void runPob(async () => {
      await importCharacter(code, name)
      if (intel.importText === code) intel.importText = ''
      if (intel.importName === name) intel.importName = ''
    }, () => { if (page === 'builds') render() })
  }
  if (form.classList.contains('pob-scenario')) {
    void runPob(() => simulateCharacter(data), () => {
      if (page !== 'builds') return
      if (!intel.characterBusy) render()
      else {
        document.querySelectorAll<HTMLButtonElement>('#pob-form button, .pob-scenario button').forEach(button => { button.disabled = true })
        const character = document.querySelector<HTMLSelectElement>('#pob-character')
        if (character) character.disabled = true
      }
    })
  }
  if (form.id === 'expense-form') {
    const snapshot = intel.economy
    const value = Number(data.get('amount'))
    const label = String(data.get('expense') ?? '').trim()
    if (!snapshot || snapshot.league !== preferences.league || snapshot.category !== 'Currency' ||
      !label || !Number.isFinite(value) || value <= 0 || value > 1e15) return
    if (!state.session || state.session.finishedAt) return
    const at = Date.now()
    recordEvents([{ at, kind: 'expense', text: label,
      value: { league: snapshot.league, currency: snapshot.primary_name, amount: value, observedAt: at } }])
    form.reset()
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
      invalidateItem()
    }
    savePreferences()
    render()
    notify('Economy proxy saved.', true)
  }
  if (form.id === 'campaign-form') {
    try {
      addCampaign(state, String(data.get('character') ?? ''), crypto.randomUUID())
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
    const baseline = matchingBaseline(state.gear, safeItem(state.inspected))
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
  if (!overlay && event.ctrlKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (!root.querySelector('dialog[open]')) openSearch()
  }
})

const toast = document.createElement('div')
toast.id = 'toast'
toast.className = 'toast hidden'
toast.setAttribute('role', 'status')
document.body.append(toast)
if (overlay) document.body.classList.add('overlay-mode')

if (!overlay || !desktop) render()
if (overlay && desktop) {
  let pullSerial = 0
  const pull = async () => {
    const serial = ++pullSerial
    const capture = await native.readInspection()
    if (serial !== pullSerial) return
    inspectionId = capture?.id
    overlayText = capture?.text ?? null
    overlayZone = capture?.zone ?? null
    overlayTab = 'item'
    overlayIntel = undefined
    if (!capture) {
      overlaySaved = undefined
      root.replaceChildren()
      return
    }
    overlaySaved = readState()
    render()
    await native.showInspection(capture.id)
    if (serial === pullSerial && capture.text) {
      const insight = await overlayItem(capture.text)
      if (serial === pullSerial && insight) {
        overlayIntel = insight
        if (overlayTab === 'item') {
          const price = document.getElementById('overlay-price')
          const catalog = document.getElementById('overlay-catalog')
          if (price) price.innerHTML = overlayPrice(insight)
          if (catalog) catalog.innerHTML = overlayCatalog(insight)
        }
      }
    }
  }
  const safePull = () => { void pull().catch(error => notify(String(error))) }
  void Promise.all([
    listenNative<void>('inspection-changed', safePull),
    listenNative<string | null>('overlay-zone', zone => {
      overlayZone = zone
      if (inspectionId !== undefined && overlayTab === 'field') render()
    }),
  ]).then(safePull).catch(error => notify(String(error)))
} else if (desktop) {
  void Promise.all([
    listenNative<'guides' | 'builds'>('overlay-panel', panel => nav(panel)),
    listenNative<string>('workbench-item', text => {
      if (!safeItem(text)) return
      state.inspected = view.itemDraft = text
      view.gearClass = ''
      persist()
      nav('items')
    }),
    listenNative<string>('inspection-error', message => notify(message)),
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
