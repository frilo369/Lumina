import { currencyGroups, currencyKey } from './currency-catalog'
import type { SavedShortcut } from './saved-search'
import { currencyIconHtml } from './currency-view'
import { searchGuides } from './guide'
import type { CatalogEntry } from './intelligence'
import type { RecentItem } from './inspection-history'
import { matchCommands, type PlannerCommand } from './planner/commands'
import { formatTriRate, rateObservationIsStale, TRADE_CURRENCIES, type TriCurrencyValue } from './market-valuation'
import { e, formatRelativeAge, icon } from './ui'

const scopes = ['All', 'Tools', 'Saved', 'Recent', 'Currency', 'Guide', 'Database'] as const
type Scope = typeof scopes[number]
interface Result {
  group: string
  name: string
  hint: string
  facts: string[]
  glyph: string
  target: 'nav' | 'action' | 'guide'
  value: string
  keys?: string
  record?: CatalogEntry
}

interface Context {
  includeRetiredTools?: boolean
  pages: readonly {id: string; label: string; icon: string}[]
  recent: RecentItem[]
  commands: PlannerCommand[]
  zone?: string
  pinned?: string[]
  saved?: SavedShortcut[]
}

const tools = [
  ['Item Price Check', 'open-item-price-check', 'crosshair', 'Paste a drop to compare Trade listings and check its modifiers.', 'inspect gear trade2'],
  ['Compare drops', 'compare-drops', 'compare', 'Compare up to four items against your inspected gear or saved baseline.', 'shortlist equipment side by side'],
  ['Map runs', 'search-runs', 'clock', 'Review map times, deaths, loot and costs in your Journal.', 'farm timer profit ledger'],
  ['Waystone risk', 'search-risk', 'shield', 'Compare up to 24 copied Waystones or Tablets before opening a portal.', 'maps checker batch sort risk'],
  ['Conquerors', 'directory-feature:conquerors', 'compass', 'Browse the Conquerors currency group in the Exchange directory.', 'league'],
  ['Preview overlay', 'preview', 'monitor', 'Try the in-game panels and shortcuts here in Lumina.', 'hud inspector'],
  ['Overlay & Hotkeys', 'settings-open-overlay', 'settings', 'Configure global shortcuts, overlay behavior and automatic copy actions.', 'shortcut hotkey keybind ctrl q e'],
  ['Client.txt Log', 'settings-open-log', 'map', 'Connect or detect your Path of Exile 2 Client.txt log for area highlights.', 'log file watching detect'],
  ['Market & Proxy', 'economy-proxy-settings', 'market', 'Configure your league, default currency, and optional economy proxy.', 'proxy source ninja rates'],
  ['Backup & Restore', 'settings-open-backup', 'journal', 'Export or restore your local Lumina workspace backup JSON.', 'backup export import restore json'],
]
const workspaceAliases: Record<string, string> = {
  builds: 'pob path of building tree skills import character',
  solved: 'solved exile poe2 online build planner passive tree import share',
  economy: 'poe ninja currency divine exalted',
  craft: 'craft of exile crafting emulator simulator modifiers',
  guides: 'waystone tablet stash regex campaign acts',
  database: 'catalog affix unique gem',
  account: 'ggg oauth filter',
  settings: 'hotkey shortcut backup log client.txt proxy',
}
const descriptions: Record<string, string> = {
  home: 'Review recent inspections and open your tools.',
  database: 'Look up gems, equipment, modifiers and passive skills in the bundled game catalog.',
  craft: 'Plan and simulate PoE 2 crafts on the Craft of Exile website.',
  guides: 'Find a route, track permanent rewards and review boss mechanics.',
  atlas: 'Review Atlas milestones and plan your next Waystone.',
  builds: 'Open the bundled Path of Building 2 editor.',
  solved: 'Plan, import and share builds on the SolvedExile website.',
  economy: 'Open poe.ninja economy, builds, and passive tree.',
  exchange: 'Explore exchange rates, currency pairs and market history.',
  journal: 'Review drops, costs and results from your sessions.',
  account: 'Manage the connection to your Path of Exile account.',
  settings: 'Configure shortcuts, overlay appearance and data preferences.',
}
const currencies = currencyGroups.flatMap(([group, entries]) => entries.map(([name]) =>
  ({ group, name, terms: currencyKey(name + ' ' + group) })))

export function searchMatches(query: string, scope: Scope, ctx: Context, records: CatalogEntry[] = []) {
  const q = currencyKey(query)
  const tokens = q.split(' ')
  const matches = (text: string) => tokens.every(token => text.includes(token))
  const score = (name: string) => {
    const label = currencyKey(name)
    return !q || label === q ? 0 : label.startsWith(q) ? 1 : label.includes(q) ? 2 : 3
  }
  const rows: Result[] = []
  if (scope === 'All' || scope === 'Tools') {
    for (const cmd of matchCommands(ctx.commands, q)) rows.push({
      group: 'Build Planner', name: cmd.label, hint: 'Build Planner', facts: ['Run this command on the open build.'],
      target: 'action', value: 'planner-command:' + encodeURIComponent(cmd.action), glyph: cmd.icon, keys: cmd.keys,
    })
    for (const page of ctx.pages) if (matches(currencyKey(page.label + ' ' + (workspaceAliases[page.id] ?? '')))) rows.push({
      group: 'Workspace', name: page.label, hint: 'Page', facts: [descriptions[page.id]],
      target: 'nav', value: page.id, glyph: page.icon,
    })
    for (const [name, value, glyph, detail, terms] of tools) if ((ctx.includeRetiredTools !== false || value !== 'search-runs' && !value.startsWith('directory-feature:')) && matches(currencyKey(name + ' ' + terms))) rows.push({
      group: 'Quick action', name, hint: 'Tool', facts: [detail], target: 'action', value, glyph,
    })
  }
  if (scope === 'Saved' || (scope === 'All' && q)) {
    const hits = (ctx.saved ?? []).filter(row => matches(currencyKey([row.name, row.type, row.terms, ...row.facts].join(' '))))
      .sort((a,b) => score(a.name) - score(b.name))
    for (const row of hits.slice(0, scope === 'All' ? 6 : undefined)) rows.push({
      group: row.type, name: row.name, hint: row.type, facts: row.facts,
      glyph: row.glyph, target: 'action', value: row.action,
    })
  }
  if (scope === 'All' || scope === 'Recent') {
    ctx.recent.forEach((item, index) => {
      if (!matches(currencyKey([item.name, item.base, item.itemClass].join(' ')))) return
      rows.push({ group: 'Recent inspection', name: item.name, hint: item.itemClass,
        facts: [item.base || item.itemClass, 'Reopen the saved item text.'], glyph: 'sword', target: 'action', value: 'recent-item:' + index })
    })
  }
  if (scope === 'Currency' || (scope === 'All' && q)) {
    const found = currencies.filter(row => matches(row.terms)).sort((a,b) => score(a.name) - score(b.name))
    for (const {group, name} of found.slice(0, scope === 'All' ? 6 : 40)) rows.push({
      group: 'Currency', name, hint: group, glyph: 'coins', target: 'action', value: 'search-currency:' + encodeURIComponent(name),
      facts: [group, ...records.find(row => row.kind === 'currency' && row.name === name)?.facts ?? ['Open PoE Ninja to check current market prices.']],
    })
  }
  if (scope === 'Guide' || (scope === 'All' && q)) {
    for (const g of searchGuides(query, undefined, { currentZone: ctx.zone, pinned: ctx.pinned }).slice(0, scope === 'All' ? 6 : 40)) {
      rows.push({ group: 'Field Guide', name: g.name, hint: g.group, glyph: 'map', target: 'guide', value: g.id,
        facts: [g.group + ' · ' + g.zone, g.reward || '', g.summary, g.whereToGo].filter(Boolean) })
    }
  }
  if (scope === 'Database' || scope === 'All') {
    records.forEach((record, i) => rows.push({group: 'Game Database', name: record.name, hint: record.kind, glyph: 'journal',
      record, facts: [record.category, ...record.facts], target: 'action', value: 'catalog:' + i}))
  }
  return rows.sort((a,b) => score(a.name) - score(b.name))
}

type Options = Context & {
  lookup?: (query: string) => Promise<CatalogEntry[]>
  valuation: (name: string) => TriCurrencyValue
  art: (record: CatalogEntry, size: 'sm' | 'md') => string
  openRecord: (entry: CatalogEntry) => void
}

export function quotePreview(quote: TriCurrencyValue) {
  if (quote.source === 'none' || !quote.observedAt || !quote.league) return ''
  const rates = TRADE_CURRENCIES.filter(c => c !== quote.name && (quote.rates[c] ?? 0) > 0)
  if (!rates.length) return ''
  const label = [quote.league, quote.source === 'exchange' ? 'Exchange' : quote.source,
    (rateObservationIsStale(quote.observedAt, quote.stale, quote.source) ? 'Stale · ' : '') + formatRelativeAge(quote.observedAt)]
  return '<div class="qs-rates">' + rates.map(c => '<span>' + currencyIconHtml(c) + e(c) +
    '<b>≈ ' + e(formatTriRate(quote.rates[c])) + '</b></span>').join('') + '<div>' + e(label.join(' · ')) + '</div></div>'
}

export function openQuickSearch(dialog: HTMLDialogElement, options: Options) {
  if (dialog.open) return
  let scope: Scope = 'All'
  let rows: Result[] = []
  let cursor = -1
  const quotes = new Map<string, string>()
  let moved = false
  let pending = false
  let enterWhenReady = false
  let revision = 0
  let timer: number | undefined
  dialog.innerHTML = '<div class="dialog-head"><div class="search-field">' + icon('search') +
    '<input id="global-search" type="search" maxlength="140" placeholder="Find tools, saved gear, items or guides" aria-label="Search Lumina" autocomplete="off" role="combobox" aria-controls="search-results" aria-autocomplete="list" aria-expanded="true" aria-describedby="search-keys"></div>' +
    '<button class="icon-button" aria-label="Close search" data-action="close-search">' + icon('close') + '</button></div>' +
    '<div class="qs-scopes" role="group" aria-label="Search in">' + scopes.map(s => '<button type="button" aria-pressed="' + (s === scope) + '">' + s + '</button>').join('') + '</div>' +
    '<div class="qs-body"><div id="search-results" role="listbox" aria-label="Matches"></div><aside class="qs-preview" tabindex="0" aria-label="Selected result preview"></aside></div>' +
    '<div class="qs-footer" id="search-keys"><span role="status"></span><kbd>↑ ↓</kbd> Select <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close</div>'
  const input = dialog.querySelector('input')!
  const list = dialog.querySelector<HTMLElement>('#search-results')!
  const preview = dialog.querySelector('aside')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  function visual(r: Result, large = false) {
    return (r.record && options.art(r.record, large ? 'md' : 'sm')) ||
      ((r.group === 'Currency' || r.record?.kind === 'currency') && currencyIconHtml(r.name)) || icon(r.glyph, large ? 36 : 17)
  }
  function select(index: number, scroll = false) {
    if (index === cursor || !rows[index]) return
    list.children[cursor]?.setAttribute('aria-selected', 'false')
    cursor = index
    const node = list.children[index]
    node.setAttribute('aria-selected', 'true')
    input.setAttribute('aria-activedescendant', node.id)
    if (scroll) node.scrollIntoView({block:'nearest'})
    const r = rows[index]
    if (r.group === 'Currency' && !quotes.has(r.name)) quotes.set(r.name, quotePreview(options.valuation(r.name)))
    const rates = r.group === 'Currency' ? quotes.get(r.name) : ''
    preview.innerHTML = '<div class="qs-art">' + visual(r, true) + '</div><small>' + e(r.group) + '</small><h2>' + e(r.name) + '</h2>' +
      (rates || '') + r.facts.filter(text => text !== r.group).map(text => '<p>' + e(text) + '</p>').join('')
    preview.scrollTop = 0
  }
  function paint(records: CatalogEntry[], note = '') {
    const previous = moved && rows[cursor]
    rows = searchMatches(input.value, scope, options, records)
    const next = previous ? rows.findIndex(r => r.target === previous.target && r.value === previous.value) : 0
    cursor = -1
    input.removeAttribute('aria-activedescendant')
    status.textContent = note || (rows.length === 1 ? '1 match' : rows.length + ' matches')
    list.innerHTML = rows.map((r,i) =>
      '<button id="qs-' + i + '" role="option" aria-selected="false" tabindex="-1" data-' + r.target + '="' + e(r.value) + '">' +
      '<span class="qs-icon">' + visual(r) + '</span><span>' + e(r.name) + '</span>' +
      (r.keys ? '<kbd>' + e(r.keys) + '</kbd>' : '<small>' + e(r.hint) + '</small>') + '</button>').join('')
    list.parentElement!.classList.toggle('qs-empty', !rows.length)
    if (!rows.length) {
      preview.innerHTML = icon('search', 28) + '<h2>' + e(note || (scope === 'Recent' && !input.value ? 'No recent inspections' : 'No matches')) + '</h2>' +
        '<p>' + (scope === 'Database' ? 'Try a gem, passive or item name.' : 'Try a shorter name or change the filter.') + '</p>'
    } else select(Math.max(0,next), true)
  }
  function refresh() {
    window.clearTimeout(timer)
    const request = ++revision
    moved = pending = enterWhenReady = false
    list.scrollTop = 0
    const query = input.value.trim()
    const lookup = options.lookup
    const db = scope === 'Database'
    if (!lookup || query.length < 2 || scope === 'Tools' || scope === 'Saved' || scope === 'Recent' || scope === 'Guide') {
      paint([], db ? (lookup ? 'Type at least two characters' : 'Database requires the desktop app') : '')
      return
    }
    pending = scope !== 'Currency'
    paint([], 'Searching catalog…')
    timer = window.setTimeout(async () => {
      const current = () => request === revision && dialog.open && input.isConnected && input.value.trim() === query
      let records: CatalogEntry[] = []
      let note = ''
      try {
        const result = await lookup(query)
        if (Array.isArray(result)) records = result
        else note = 'Local catalog unavailable'
      } catch { note = 'Local catalog unavailable' }
      if (!current()) return
      pending = false
      paint(records, note)
      if (enterWhenReady && !moved && cursor >= 0 && (!note || rows[cursor].target === 'nav')) (list.children[cursor] as HTMLButtonElement).click()
    }, 95)
  }
  const filters = dialog.querySelectorAll<HTMLButtonElement>('.qs-scopes button')
  filters.forEach((button, i) => button.onclick = () => {
    filters.forEach(b => b.setAttribute('aria-pressed', String(b === button)))
    scope = scopes[i]
    refresh()
    input.focus()
  })
  input.oninput = refresh
  input.onblur = () => { enterWhenReady = false }
  input.onkeydown = event => {
    if (event.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(event.key)) return
    if (event.key === 'Enter' && pending && !moved && currencyKey(rows[cursor]?.name ?? '') !== currencyKey(input.value)) {
      event.preventDefault()
      event.stopPropagation()
      enterWhenReady = true
      return
    }
    if (!rows.length) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Enter') return (list.children[cursor] as HTMLButtonElement).click()
    moved = true
    select((cursor + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length, true)
  }
  list.onpointermove = event => {
    const row = (event.target as Element).closest('button')
    if (row && (event.movementX || event.movementY)) {
      moved = true
      select(Number(row.id.slice(3)))
    }
  }
  list.onmousedown = event => event.preventDefault()
  list.onclick = event => {
    const row = (event.target as Element).closest('button')
    if (!row) return
    const record = rows[Number(row.id.slice(3))]?.record
    dialog.close()
    if (record) {
      event.stopPropagation()
      options.openRecord(record)
    }
  }
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close()
  }
  dialog.addEventListener('close', () => {
    ++revision
    window.clearTimeout(timer)
    if (opener && opener.isConnected) opener.focus({ preventScroll: true })
  }, { once: true })
  dialog.showModal()
  input.focus()
  refresh()
}
