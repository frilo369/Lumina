import { renderLootHighlight } from './loot-highlight'
import type { CatalogEntry, CatalogPoolRow } from './intelligence'
import { currencyLabel } from './currency-view'
import { legacyWorkspaces } from './workspace-policy'
import { desktop, native } from './native'
import { gearVisual, gemVisual } from './planner/gear-art'
import { poe2dbCatalogReference } from './references'
import { action, e, empty, icon, panelTitle, referenceAction, title } from './ui'

export function catalogVisual(entry: CatalogEntry, size: 'sm' | 'md' = 'sm') {
  if (entry.kind === 'gem') {
    const isSupport = /\bsupport\b/i.test(entry.category) || /\bsupport\b/i.test(entry.name)
    return gemVisual(entry.name, isSupport, size)
  }
  if (entry.kind === 'base' || entry.kind === 'unique' || entry.kind === 'equipment') {
    const rarity = entry.kind === 'unique' ? 'Unique' : 'Normal'
    return gearVisual({ type: entry.category, base: entry.name, name: entry.name, rarity }, '', size)
  }
  return ''
}

const kinds = [
  ['', 'All records'], ['base', 'Item bases'], ['unique', 'Uniques'], ['currency', 'Currency'],
  ['gem', 'Gems'], ['affix', 'Modifiers'], ['passive', 'Passives'], ['atlas', 'Atlas passives'], ['mechanic', 'Mechanics'],
  ['class', 'Classes'], ['ascendancy', 'Ascendancies'], ['area', 'Areas'], ['boss', 'Bosses'],
]
const limit = 24
export const database = {
  query: '', kind: '', offset: 0, total: 0, rows: [] as CatalogEntry[], entry: undefined as CatalogEntry | undefined,
  error: '', busy: false, source: '', pool: undefined as CatalogPoolRow[] | undefined, poolError: '',
  poolBusy: false, level: 82, side: 'prefix', modQuery: '',
}
let searchRevision = 0
let poolRevision = 0
let timer: number | undefined

export function browseDatabase(delay = 0, onDone?: () => void) {
  if (!desktop) return
  const revision = ++searchRevision
  window.clearTimeout(timer)
  database.busy = true
  database.error = ''
  const host = document.getElementById('database-results')
  if (host) {
    host.setAttribute('aria-busy', 'true')
    host.querySelectorAll<HTMLButtonElement>('[data-action^="database-page:"]').forEach(button => {
      button.disabled = true
    })
    const status = document.getElementById('database-search-status')
    if (status) status.textContent = 'Searching the local catalog…'
    else host.innerHTML = databaseResults()
  }
  const { query, kind, offset } = database
  timer = window.setTimeout(async () => {
    try {
      const results = await native.catalogBrowse(query, kind, offset)
      if (revision === searchRevision) Object.assign(database, results)
    } catch (error) {
      if (revision === searchRevision) {
        database.error = String(error)
        database.rows = []
        database.total = 0
        database.offset = 0
        selectDatabaseEntry(undefined)
        update('database-details', databaseDetails())
      }
    } finally {
      if (revision === searchRevision) {
        database.busy = false
        const stillShown = database.entry && database.rows.some(r => r.id === database.entry?.id)
        if (!stillShown) {
          selectDatabaseEntry(database.rows[0])
          update('database-details', databaseDetails())
          const detailsEl = document.getElementById('database-details')
          if (detailsEl) detailsEl.scrollTop = 0
        }
        const resultsHost = document.getElementById('database-results')
        update('database-results', databaseResults())
        if (resultsHost) {
          resultsHost.removeAttribute('aria-busy')
          resultsHost.scrollTop = 0
        }
        onDone?.()
      }
    }
  }, delay)
  if (!database.source) {
    void native.catalogInfo().then(info => {
      database.source = 'Bundled PoE2 ' + info.patch + ' · ' + info.records.toLocaleString() + ' records'
      const source = document.getElementById('database-source')
      if (source) source.textContent = database.source
    }).catch(() => undefined)
  }
}

export function selectDatabaseEntry(entry?: CatalogEntry) {
  ++poolRevision
  Object.assign(database, { entry, pool: undefined, poolBusy: false, poolError: '', modQuery: '' })
}

function syncPoolControls() {
  const submit = document.getElementById('database-pool-submit') as HTMLButtonElement | null
  if (submit) {
    submit.disabled = database.poolBusy
    const label = submit.querySelector('span')
    if (label) label.textContent = database.poolBusy ? 'Loading modifiers…' : 'Load modifiers'
  }
  document.querySelectorAll<HTMLButtonElement>('[data-action^="database-level:"]').forEach(button => {
    const active = button.dataset.action === 'database-level:' + database.level
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
  })
}
export async function loadAffixPool(level: number, side: string) {
  if (database.entry?.kind !== 'base' || !Number.isInteger(level) || level < 1 || level > 100 ||
      (side !== 'prefix' && side !== 'suffix')) return
  const revision = ++poolRevision
  Object.assign(database, { level, side, poolBusy: true, poolError: '', pool: undefined })
  syncPoolControls()
  update('database-pool', affixPoolRows())
  try {
    const rows = await native.catalogPool(database.entry.id, level, side)
    if (revision === poolRevision) database.pool = rows
  } catch (error) {
    if (revision === poolRevision) database.poolError = String(error)
  } finally {
    if (revision === poolRevision) {
      database.poolBusy = false
      syncPoolControls()
      update('database-pool', affixPoolRows())
    }
  }
}

function update(id: string, content: string) {
  const element = document.getElementById(id)
  if (element) element.innerHTML = content
}

const categoryIcons: Record<string, string> = {
  base: 'sword', unique: 'shield', gem: 'bolt', currency: 'coins', affix: 'flask',
  area: 'map', boss: 'crosshair', atlas: 'compass', mechanic: 'book',
}

function categoryButtons() {
  return '<div class="catalog-start" role="group" aria-label="Browse categories">' +
    kinds.slice(1).map(([id, name]) => '<button class="button" type="button" data-action="database-kind:' +
      id + '">' + icon(categoryIcons[id] ?? 'build', 16) + e(name) + '</button>').join('') + '</div>'
}

function databaseResults() {
  if (!desktop) return empty('journal', 'Catalog unavailable in preview', 'Open Lumina for Windows to search the bundled catalog.')
  if (database.busy && !database.rows.length) return '<p class="muted" id="database-search-status" role="status">Searching the local catalog…</p>'
  if (database.error) return '<p role="alert" class="callout error">' + e(database.error) + '</p>'
  if (!database.rows.length) return database.query || database.kind
    ? empty('search', 'No matching records', 'Try a shorter name or select All records.')
    : empty('search', 'Start with a name or effect', 'Search the catalog or browse a category.') + categoryButtons()
  const { offset, total, rows } = database
  const categories = !database.kind && !database.query && !offset
    ? '<details class="catalog-categories"><summary>Browse categories</summary>' + categoryButtons() + '</details>'
    : ''
  return categories + '<div class="tool-pagination"><p class="fine" id="database-search-status" role="status">' +
    (database.busy ? 'Updating results…' : (offset + 1) + '–' + (offset + rows.length) + ' of ' + total.toLocaleString()) + '</p><div class="actions">' +
    (offset ? action('Previous', 'database-page:previous') : '') +
    (offset + rows.length < total ? action('Next', 'database-page:next', 'arrow') : '') + '</div></div><div class="tool-records">' +
    rows.map((entry, index) => '<button type="button" class="tool-record" data-action="database-entry:' + index + '"' +
      (entry.id === database.entry?.id ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' +
      catalogVisual(entry, 'sm') + '<span><strong>' +
      currencyLabel(entry.name, entry.kind === 'currency') + '</strong><small>' + e(entry.category) + '</small></span>' + icon('chevron', 15) + '</button>').join('') + '</div>'
}

const databaseLevelPresets = [65, 75, 80, 82] as const

export function affixPoolRows() {
  if (database.poolBusy) return '<p class="muted" role="status">Loading modifiers for this item level…</p>'
  if (database.poolError) return '<p class="callout error" role="alert">' + e(database.poolError) + '</p>'
  if (!database.pool) return '<p class="fine">Enter the item level and choose prefixes or suffixes.</p>'
  if (!database.pool.length) return '<p class="fine">No eligible natural modifiers were found for this base and item level.</p>'
  const tokens = database.modQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const rows = database.pool.filter(row => {
    const content = [row.name, ...row.lines, ...row.groups].join(' ').toLowerCase()
    return tokens.every(token => content.includes(token))
  })
  const totalWeight = database.pool.reduce((sum, row) => sum + (row.weight != null && row.weight > 0 ? row.weight : 0), 0)
  const matchedWeight = tokens.length ? rows.reduce((sum, row) => sum + (row.weight != null && row.weight > 0 ? row.weight : 0), 0) : 0
  const combinedPct = tokens.length && totalWeight > 0 && matchedWeight > 0
    ? Math.min(100, Math.max(0.01, Number(((matchedWeight / totalWeight) * 100).toFixed(2))))
    : undefined
  const oddsCallout = combinedPct !== undefined && database.entry
    ? '<div class="verdict-banner is-good mt" role="status">' + icon('flask', 16) +
      '<div><strong>Filtered pool odds · ~' + e(combinedPct < 0.1 ? '<0.1' : combinedPct.toFixed(1)) + '% per roll</strong>' +
      '<p>' + e(matchedWeight.toLocaleString() + ' / ' + totalWeight.toLocaleString() + ' base weight across ' + rows.length +
        ' matching ' + (rows.length === 1 ? 'modifier' : 'modifiers') + '.') + '</p></div></div>'
    : ''
  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    const key = row.groups[0] || row.name
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  const orderedGroups = [...groups.entries()].map(([family, members]) => {
    const familyWeight = members.reduce((sum, row) => sum + (row.weight != null && row.weight > 0 ? row.weight : 0), 0)
    const sorted = [...members].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
    return { family, members: sorted, familyWeight }
  }).sort((a, b) => b.familyWeight - a.familyWeight || a.family.localeCompare(b.family))
  const renderCard = (row: typeof rows[number]) => {
    const share = totalWeight > 0 && row.weight != null && row.weight > 0 ? (row.weight / totalWeight) * 100 : undefined
    const shareLabel = share !== undefined ? '~' + (share < 0.1 ? '<0.1' : share.toFixed(1)) + '% roll' : ''
    const shareTone = share === undefined ? '' : share >= 5 ? ' is-good' : share >= 1 ? ' is-accent' : ' is-muted'
    return '<article><div class="pill-row"><strong>' + e(row.name) + '</strong>' +
      (shareLabel ? '<span class="pill' + shareTone + '">' + e(shareLabel) + '</span>' : '') +
      '<span class="pill is-muted">iLvl ' + row.level + '</span></div><p>' + e(row.lines.join(' · ')) +
      '</p><small>' +
      (row.weight != null ? 'Base weight ' + row.weight.toLocaleString() : 'Base weight unavailable') +
      (row.groups.length ? ' · ' + e(row.groups.join(', ')) : '') + '</small></article>'
  }
  return oddsCallout + '<p class="fine" role="status">' + rows.length + ' of ' + database.pool.length +
    ' modifiers' + (totalWeight > 0 ? ' · Total base weight ' + totalWeight.toLocaleString() : '') +
    '. Relative shares use raw base weights; existing affixes and crafting effects can change actual odds.</p>' +
    '<div class="tool-affixes" data-scroll-key="database-affixes" tabindex="0" role="region" aria-label="Natural affixes">' +
    orderedGroups.map(({ family, members, familyWeight }) => {
      const famPct = totalWeight > 0 && familyWeight > 0 ? (familyWeight / totalWeight) * 100 : undefined
      const famLabel = famPct !== undefined ? '~' + (famPct < 0.1 ? '<0.1' : famPct.toFixed(1)) + '% combined' : ''
      const header = members.length > 1
        ? '<div class="tool-affix-family"><strong>' + e(family) + '</strong>' +
          '<span class="pill is-muted">' + members.length + ' tiers</span>' +
          (famLabel ? '<span class="pill is-accent">' + e(famLabel) + '</span>' : '') + '</div>'
        : ''
      return header + members.map(renderCard).join('')
    }).join('') + '</div>'
}

export function databaseDetails() {
  const entry = database.entry
  if (!entry) {
    if (database.error) return empty('journal', 'Search unavailable', 'The last catalog search failed, so earlier results were cleared. Check the error above and search again.')
    return empty('journal', 'Choose a record', 'Open a record to view its details. Equipment bases also offer an item-level affix browser.')
  }
  const detailVisual = catalogVisual(entry, 'md')
  return '<div class="panel-title">' + (detailVisual || icon('journal')) + '<h2>' + currencyLabel(entry.name, entry.kind === 'currency') + '</h2></div><p class="muted">' + e(entry.category) +
    '</p>' + (entry.facts.length ? '<ul class="db-facts-list">' + entry.facts.map(fact => {
        const sep = fact.indexOf(' · ')
        if (sep > 0) {
          const key = fact.slice(0, sep)
          if (key === 'Connections' || key === 'Boss' || key === 'Area') {
            const names = fact.slice(sep + 3).split(key === 'Connections' ? ', ' : '\n')
            return '<li><span class="db-fact-label">' + e(key) + '</span><div class="db-links">' +
              names.map(name => action(name, 'database-find:' + encodeURIComponent(name), 'arrow')).join('') + '</div></li>'
          }
          return '<li><span class="db-fact-label">' + e(fact.slice(0, sep)) + '</span><span class="db-fact-value">' + e(fact.slice(sep + 3)) + '</span></li>'
        }
        return '<li><span class="db-fact-plain">' + e(fact) + '</span></li>'
      }).join('') +
      '</ul>' : '<p class="fine">The bundled entry provides this record’s name and category.</p>') +
    '<div class="actions controls">' + action('Copy name', 'database-copy-name', 'copy') + referenceAction('PoE2DB reference', poe2dbCatalogReference(entry)) +
    (entry.kind === 'currency' ? (legacyWorkspaces.exchange
      ? action('Find in Exchange', 'exchange-find:' + encodeURIComponent(entry.name), 'market')
      : action('Open on PoE Ninja', 'search-currency:' + encodeURIComponent(entry.name), 'market')) : '') + '</div>' +
    (entry.kind === 'base' && entry.has_pool !== false ? '<div class="tool-divider">' + panelTitle('flask', 'Natural affix pool') +
      '<form id="database-pool-form" class="tool-controls"><label>Item level<input id="database-level" name="level" type="number" min="1" max="100" required value="' + database.level +
      '"></label><label>Affix type<select id="database-side" name="side"><option value="prefix">Prefixes</option><option value="suffix"' +
      (database.side === 'suffix' ? ' selected' : '') + '>Suffixes</option></select></label><button id="database-pool-submit" type="submit" class="button accent">' + icon('search', 16) +
      '<span>Load modifiers</span></button></form><div class="quick-chips mt" role="group" aria-label="Quick item levels"><span>Quick iLvl</span>' +
      databaseLevelPresets.map(lvl => '<button type="button" class="chip' + (database.level === lvl ? ' active' : '') + '" data-action="database-level:' + lvl + '" aria-pressed="' + (database.level === lvl) + '">iLvl ' + lvl + '</button>').join('') +
      '</div><label class="field" for="database-mod-search">Find a modifier in the pool</label><input id="database-mod-search" maxlength="90" type="search" value="' +
      e(database.modQuery) + '" placeholder="Life, resistance, attack speed…"><div id="database-pool">' + affixPoolRows() + '</div></div>' : '')
}

export function databasePage() {
  return '<div class="database-workspace">' +
    title('Game Database', 'Search gear, gems, Atlas passives, bosses and connected areas offline.') +
    renderLootHighlight() +
    '<div class="tool-columns database-grid"><section class="panel tool-pane-left" data-scroll-key="database-left">' + panelTitle('search', 'Browse records') +
    '<div class="tool-controls database-search-tools"><label>Search the catalog' +
    '<input id="database-query" type="search" maxlength="110" value="' + e(database.query) + '" placeholder="Name or effect"></label>' +
    '<label>Category<select id="database-kind" aria-label="Category">' + kinds.map(([value, name]) => '<option value="' + value + '"' +
      (database.kind === value ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label><span id="database-reset-wrap">' + (database.query || database.kind ? action('Reset', 'database-reset', 'close') : '') + '</span>' +
    '</div><p class="fine" id="database-source">' + e(database.source) + '</p><div id="database-results" data-scroll-key="database-results" tabindex="0" role="region" aria-label="Catalog results">' + databaseResults() + '</div></section>' +
    '<section class="panel sticky-panel tool-pane-right" id="database-details" data-scroll-key="database-details" tabindex="-1" aria-label="Selected catalog record">' + databaseDetails() + '</section></div></div>'
}
