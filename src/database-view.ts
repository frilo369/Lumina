import type { CatalogEntry, CatalogPoolRow } from './intelligence'
import { currencyLabel } from './currency-view'
import { desktop, native } from './native'
import { poe2dbCatalogReference } from './references'
import { action, e, empty, icon, panelTitle, referenceAction, title } from './ui'

const kinds = [
  ['', 'All records'], ['base', 'Item bases'], ['unique', 'Uniques'], ['currency', 'Currency'],
  ['gem', 'Gems'], ['affix', 'Modifiers'], ['passive', 'Passives'], ['mechanic', 'Mechanics'],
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

export function browseDatabase(delay = 0) {
  if (!desktop) return
  const revision = ++searchRevision
  window.clearTimeout(timer)
  database.busy = true
  database.error = ''
  update('database-results', databaseResults())
  const { query, kind, offset } = database
  timer = window.setTimeout(async () => {
    try {
      const results = await native.catalogBrowse(query, kind, offset)
      if (revision === searchRevision) Object.assign(database, results)
    } catch (error) {
      if (revision === searchRevision) database.error = String(error)
    } finally {
      if (revision === searchRevision) {
        database.busy = false
        update('database-results', databaseResults())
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

export async function loadAffixPool(level: number, side: string) {
  if (database.entry?.kind !== 'base' || !Number.isInteger(level) || level < 1 || level > 100 ||
      (side !== 'prefix' && side !== 'suffix')) return
  const revision = ++poolRevision
  Object.assign(database, { level, side, poolBusy: true, poolError: '', pool: undefined })
  update('database-pool', affixPoolRows())
  try {
    const rows = await native.catalogPool(database.entry.id, level, side)
    if (revision === poolRevision) database.pool = rows
  } catch (error) {
    if (revision === poolRevision) database.poolError = String(error)
  } finally {
    if (revision === poolRevision) {
      database.poolBusy = false
      update('database-pool', affixPoolRows())
    }
  }
}

function update(id: string, content: string) {
  const element = document.getElementById(id)
  if (element) element.innerHTML = content
}

function databaseResults() {
  if (!desktop) return empty('journal', 'Game database', 'The bundled game catalog is available in the Windows app.')
  if (database.busy) return '<p class="muted" role="status">Searching the local catalog…</p>'
  if (database.error) return '<p role="alert" class="callout error">' + e(database.error) + '</p>'
  if (!database.rows.length) return empty('search', 'No matching records', 'Try an item name, Gem, Haste, or a shorter modifier phrase.')
  const { offset, total, rows } = database
  return '<div class="tool-pagination"><p class="fine" role="status">' + (offset + 1) + '–' + (offset + rows.length) + ' of ' +
    total.toLocaleString() + '</p><div class="actions">' +
    (offset ? action('Previous', 'database-page:previous') : '') +
    (offset + rows.length < total ? action('Next', 'database-page:next', 'arrow') : '') + '</div></div><div class="tool-records">' +
    rows.map((entry, index) => '<button type="button" class="tool-record" data-action="database-entry:' + index + '"' +
      (entry.id === database.entry?.id ? ' aria-pressed="true"' : ' aria-pressed="false"') + '><span><strong>' +
      currencyLabel(entry.name, entry.kind === 'currency') + '</strong><small>' + e(entry.category) + '</small></span>' + icon('chevron', 15) + '</button>').join('') + '</div>'
}

export function affixPoolRows() {
  if (database.poolBusy) return '<p class="muted" role="status">Loading modifiers for this item level…</p>'
  if (database.poolError) return '<p class="callout error" role="alert">' + e(database.poolError) + '</p>'
  if (!database.pool) return '<p class="fine">Enter the item level and choose prefixes or suffixes.</p>'
  if (!database.pool.length) return '<p class="fine">No eligible natural modifiers were found for this base and item level.</p>'
  const tokens = database.modQuery.trim().toLowerCase().split(/\s+/)
  const rows = database.pool.filter(row => {
    const content = [row.name, ...row.lines, ...row.groups].join(' ').toLowerCase()
    return tokens.every(token => content.includes(token))
  })
  return '<p class="fine" role="status">' + rows.length + ' of ' + database.pool.length +
    ' modifiers. Weights come from the bundled catalog. Existing affixes and crafting effects can change eligibility.</p>' +
    '<div class="tool-affixes">' + rows.map(row => '<article><strong>' + e(row.name) + '</strong><p>' + e(row.lines.join(' · ')) +
    '</p><small>Item level ' + row.level + (row.weight != null ? ' · Base weight ' + row.weight.toLocaleString() : '') +
    (row.groups.length ? ' · ' + e(row.groups.join(', ')) : '') + '</small></article>').join('') + '</div>'
}

export function databaseDetails() {
  const entry = database.entry
  if (!entry) return empty('journal', 'Choose a record', 'Open a record to view its details. Equipment bases also offer an item-level affix browser.')
  return '<div class="panel-title">' + icon('journal') + '<h2>' + currencyLabel(entry.name, entry.kind === 'currency') + '</h2></div><p class="muted">' + e(entry.category) +
    '</p>' + (entry.facts.length ? '<ul class="mod-list">' + entry.facts.map(fact => '<li>' + e(fact) + '</li>').join('') +
      '</ul>' : '<p class="fine">The bundled entry provides this record’s name and category.</p>') +
    '<div class="actions controls">' + referenceAction('PoE2DB reference', poe2dbCatalogReference(entry)) +
    (entry.kind === 'currency' ? action('Find in Exchange', 'exchange-find:' + encodeURIComponent(entry.name), 'market') : '') +
    (entry.kind === 'base' ? action('Use as craft target', 'craft-for:' + encodeURIComponent(entry.name), 'flask') : '') + '</div>' +
    (entry.kind === 'base' ? '<div class="tool-divider">' + panelTitle('flask', 'Natural affix pool') +
      '<form id="database-pool-form" class="tool-controls"><label>Item level<input id="database-level" name="level" type="number" min="1" max="100" required value="' + database.level +
      '"></label><label>Affix type<select id="database-side" name="side"><option value="prefix">Prefixes</option><option value="suffix"' +
      (database.side === 'suffix' ? ' selected' : '') + '>Suffixes</option></select></label><button type="submit" class="button">' + icon('search', 16) +
      'Load pool</button></form><label class="field" for="database-mod-search">Find a modifier in the pool</label><input id="database-mod-search" maxlength="90" type="search" value="' +
      e(database.modQuery) + '" placeholder="Life, resistance, attack speed…"><div id="database-pool">' + affixPoolRows() + '</div></div>' : '')
}

export function databasePage() {
  return title('Game Database', 'Look up gear, skill gems, enemies, game mechanics, and crafting modifiers offline.') +
    '<div class="tool-columns"><section class="panel">' + panelTitle('search', 'Browse records') +
    '<p class="fine" id="database-source">' + e(database.source) + '</p><div class="tool-controls"><label>Search the catalog' +
    '<input id="database-query" type="search" maxlength="110" value="' + e(database.query) + '" placeholder="Name or effect"></label>' +
    '<label>Category<select id="database-kind">' + kinds.map(([value, name]) => '<option value="' + value + '"' +
      (database.kind === value ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label></div><div id="database-results">' + databaseResults() + '</div></section>' +
    '<section class="panel" id="database-details" aria-label="Selected catalog record">' + databaseDetails() + '</section></div>'
}
