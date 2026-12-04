import { currencyLabel } from './currency-view'
import { filterCurrencyNames, filterPalettes, filterPresets, filterPreview, filterRules, filterSamples, filterSource, readFilterConfig, readFilterImport } from './loot-filter'
import { desktop, native } from './native'
import { action, e, icon, panelTitle, referenceAction } from './ui'

const storageKey = 'lumina.filter-workshop.v1'
const config = readFilterConfig(localStorage.getItem(storageKey))
const presetArea = (preset: string) => preset === 'campaign' ? 25 : 75
export const filterView = { config, query: '', area: presetArea(config.preset), existing: '', filename: '', status: '' }
let readRevision = 0

function saveFilter() {
  localStorage.setItem(storageKey, JSON.stringify(config))
}

export function selectFilterPreset(value: string) {
  if (Object.hasOwn(filterPresets, value)) {
    config.preset = value as keyof typeof filterPresets
    filterView.area = presetArea(value)
    saveFilter()
  }
}

export function updateFilterSetting(id: string, value: string) {
  if (id === 'filter-palette' && Object.hasOwn(filterPalettes, value)) config.palette = value as keyof typeof filterPalettes
  else if (id === 'filter-font' && Number.isInteger(Number(value))) config.font = Math.max(30, Math.min(45, Number(value)))
  else if (id === 'filter-sound' && Number.isInteger(Number(value))) config.sound = Math.max(0, Math.min(16, Number(value)))
  else return
  saveFilter()
}

export function toggleFilterCurrency(name: string) {
  if (!filterCurrencyNames.includes(name)) return
  const index = config.priority.indexOf(name)
  if (index !== -1) config.priority.splice(index, 1)
  else {
    if (config.priority.length >= 100) throw new Error('Choose up to 100 priority drops.')
    config.priority.push(name)
  }
  saveFilter()
}

export async function importFilter(file: File) {
  const revision = ++readRevision
  if (!/\.filter$/i.test(file.name) || file.size === 0 || file.size > 2_000_000) {
    throw new Error('Choose a .filter file up to 2 MB.')
  }
  const text = await file.text()
  if (revision !== readRevision) return
  if (/\0|\uFFFD/.test(text) || !/^\s*(?:Show|Hide|Import)\b/im.test(text)) throw new Error('This file does not appear to contain UTF-8 item-filter rules.')
  const { existing, config: restored } = readFilterImport(text)
  if (restored) {
    localStorage.setItem(storageKey, JSON.stringify(restored))
    Object.assign(config, restored)
    filterView.area = presetArea(config.preset)
  }
  filterView.existing = existing
  filterView.filename = file.name
  filterView.status = restored ? 'Restored settings from ' + file.name + '.' : ''
}

export function clearFilterImport() {
  ++readRevision
  Object.assign(filterView, { existing: '', filename: '', status: '' })
}

export function filterCurrencyResults() {
  const tokens = filterView.query.trim().toLowerCase().split(/\s+/)
  const matches = filterCurrencyNames.filter(name =>
    !config.priority.includes(name) && tokens.every(token => name.toLowerCase().includes(token)))
  return '<p class="fine" role="status">' + (matches.length > 24 ? 'Showing 24 of ' + matches.length + ' matches. Refine your search to find more.' :
    matches.length ? matches.length + ' available' : 'No additional matching drops') + '</p><div class="filter-currency-grid">' +
    matches.slice(0, 24).map(name => '<button type="button" class="button" data-action="filter-currency:' + e(encodeURIComponent(name)) + '">' +
      currencyLabel(name, true) + '</button>').join('') + '</div>'
}

export function filterPreviewPanel() {
  const rules = filterRules(config, Boolean(filterView.existing))
  const priority = filterPalettes[config.palette]
  return '<div class="filter-samples">' + filterSamples.map(item => {
    const match = filterPreview(rules, item, filterView.area)
    const color = match?.style === 'priority' ? priority : match?.style === 'maps' ? filterPalettes.ice :
      match?.style === 'gems' ? filterPalettes.crimson : undefined
    return '<article><div class="filter-drop' + (match?.visible === false ? ' filtered' : '') + '"' +
      (color ? ' style="--drop-text:rgb(' + color.text + ');--drop-border:rgb(' + color.border + ');--drop-scale:' +
        (match?.style === 'priority' ? config.font : Math.max(30, config.font - 5)) / 34 + '"' : '') +
      '>' + currencyLabel(item.base) + '</div><small>' + e(match ? (match.visible ? 'Shown · ' : 'Hidden · ') + match.label :
        'Uses the imported filter') + '</small></article>'
  }).join('') + '</div>'
}

export function workshopExport() {
  const name = 'Lumina-' + (filterView.existing ? 'overrides' : config.preset)
  // Never save over the file the overrides were built from.
  const unique = filterView.filename.toLowerCase() === (name + '.filter').toLowerCase() ? name + '-copy' : name
  return { name: unique + '.filter', content: filterSource(config, filterView.existing) }
}

export async function saveFilterToGame() {
  const output = workshopExport()
  const path = await native.saveFilter(output.name, output.content)
  filterView.status = 'Saved ' + path + '. Select ' + output.name.replace(/\.filter$/, '') + ' in PoE2 → Options → UI → Item Filter.'
  return filterView.status
}

export function filterPage() {
  const imported = Boolean(filterView.existing)
  return '<section class="tool-banner filter-banner"><div><h1>Loot Filter Workshop</h1><p>Choose what stands out on the ground and export a PoE2 filter.</p></div>' +
    '<div class="actions">' + (desktop ? action('Save to PoE2', 'filter-save', 'check', true) : '') +
    action('Export .filter', 'filter-export', 'import', !desktop) + '</div></section>' +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('settings', 'Drop rules') +
    (imported ? '<p class="callout">Extending ' + e(filterView.filename) + '. Priority highlights go before the original filter.</p>' :
      '<div class="tool-records">' + Object.entries(filterPresets).map(([id, preset]) =>
        '<button type="button" class="tool-record" data-action="filter-preset:' + id + '" aria-pressed="' + (id === config.preset) + '"><span><strong>' +
        preset.label + '</strong><small>' + preset.detail + '</small></span>' + icon('chevron', 15) + '</button>').join('') + '</div>') +
    '<div class="tool-controls mt"><label>Highlight palette<select id="filter-palette">' + Object.entries(filterPalettes).map(([id, palette]) =>
      '<option value="' + id + '"' + (id === config.palette ? ' selected' : '') + '>' + palette.label + '</option>').join('') +
    '</select></label><label>Label size<select id="filter-font">' + Array.from({ length: 16 }, (_, index) => index + 30).map(n =>
      '<option' + (n === config.font ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
    '<label>Priority sound<select id="filter-sound"><option value="0">Off</option>' + Array.from({ length: 16 }, (_, index) => index + 1).map(n =>
      '<option value="' + n + '"' + (n === config.sound ? ' selected' : '') + '>Sound ' + n + '</option>').join('') + '</select></label></div>' +
    '<div class="tool-divider">' + panelTitle('pin', 'Priority drops') +
    '<p class="muted">Choose the items that should use your priority color and alert.</p><div class="actions filter-chosen">' +
    config.priority.map(name => '<button type="button" class="button" aria-label="' + e('Remove priority for ' + name) +
      '" data-action="filter-currency:' + e(encodeURIComponent(name)) + '">' + currencyLabel(name, true) + icon('close', 13) + '</button>').join('') +
    '</div><label class="field" for="filter-query">Find a currency or drop</label><input type="search" id="filter-query" maxlength="100" value="' +
    e(filterView.query) + '" placeholder="Divine Orb, Essence, fragment…"><div id="filter-currency-results">' + filterCurrencyResults() +
    '</div></div></section><section class="panel">' + panelTitle('crosshair', 'Drop preview') +
    '<label class="field" for="filter-area">Sample area level <output id="filter-area-value" for="filter-area">' + filterView.area +
    '</output></label><input type="range" id="filter-area" min="1" max="90" value="' + filterView.area + '"' + (imported ? ' disabled' : '') +
    '><div id="filter-preview">' + filterPreviewPanel() + '</div><div class="tool-divider">' + panelTitle('import', 'Use an existing filter') +
    '<p class="muted">Add Lumina priority highlights to a local .filter file and export the result as a new file.</p>' +
    '<label class="field" for="filter-import">Choose a .filter file</label><input id="filter-import" type="file" accept=".filter">' +
    (imported ? '<div class="actions controls">' + action('Return to presets', 'filter-clear', 'close') +
      '</div><p class="fine">Keep any sound files or filter imports your original file refers to.</p>' : '') +
    '</div></section></div><section class="panel mt">' + panelTitle('journal', 'Use your export in PoE2') +
    '<p class="muted">' + (desktop ? 'Save to PoE2 writes a Lumina file to Documents → My Games → Path of Exile 2 and leaves your other filters unchanged.' :
      'Save the exported file in Documents → My Games → Path of Exile 2.') +
    ' In PoE2, go to Options → UI → Item Filter and select it. Reload the filter there after each save.</p>' +
    '<p class="fine" id="filter-export-status" role="status">' + e(filterView.status) + '</p>' +
    '<div class="actions controls">' + referenceAction('Grinding Gear Games filter syntax', 'https://www.pathofexile.com/item-filter/about') +
    '</div></section>'
}
