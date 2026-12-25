import './craft-catalog.css'
import {
  catalogBasePage, catalogPoolCoverage, catalogWeight, createCraftCatalog, filterCatalogPool,
} from './craft-catalog'
import { desktop, native } from './native'
import { compareCraftAffixSnapshots, craftSnapshotMaxBytes, exportCraftAffixSnapshot, parseCraftAffixSnapshot, type CraftAffixSnapshot, type CraftSnapshotChange } from './craft-affix-snapshots'
import { isCraftEmulatorBase } from './craft-emulator'
import { action, e, icon, panelTitle, title } from './ui'
import { compatibleCraftBaselines, craftArchiveTransferMaxBytes, exportCraftArchive, mergeCraftArchive, readCraftArchive, removeCraftBaseline, saveCraftBaseline, type CraftArchivedPool } from './craft-affix-archive'

const browser = createCraftCatalog(native)
const value = (data: FormData, name: string) => String(data.get(name) ?? '')

const snapshotView = { importedText: '', imported: undefined as CraftAffixSnapshot | undefined, importError: '', copyMessage: '', shown: 30 }
const snapshotForCurrentPool = () => {
  const { info, selected, level, side, pool } = browser.state
  return info && selected && pool ? exportCraftAffixSnapshot({
    patch: info.patch, base: { id: selected.id, name: selected.name }, itemLevel: level, side, rows: pool,
  }) : undefined
}

const archiveStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
}
const archiveUi = { selected: '', confirmRemove: '', message: '', error: '', transferText: '', transferNotice: '', transferError: '' }

export function resetArchiveAfterRestore() {
  archiveUi.selected = ''
  archiveUi.confirmRemove = ''
  archiveUi.message = ''
  archiveUi.error = ''
  archiveUi.transferNotice = ''
  archiveUi.transferError = ''
}
const baselineOrigin = (entry: CraftArchivedPool) => entry.transferred
  ? entry.source === 'bundled' ? 'Transferred, reported bundled' : 'Transferred user import'
  : entry.source === 'bundled' ? 'Saved bundled pool' : 'Saved user import'
const baselineOption = (entry: CraftArchivedPool, selected = '') => '<option value="' + e(entry.id) + '"' +
  (entry.id === selected ? ' selected' : '') + '>' + e(entry.name + ' · ' + entry.snapshot.patch + ' · ' +
    baselineOrigin(entry)) + '</option>'
function updateArchiveFeedback(result: ReturnType<typeof saveCraftBaseline>, wording: string) {
  archiveUi.error = result.error ?? ''
  archiveUi.message = result.entry ? wording + ' “' + result.entry.name + '”.' : ''
}
function archiveTransfer(count: number, storageError: string | undefined) {
  return '<details class="craft-catalog-details" data-details-key="craft-catalog-archive-transfer">' +
    '<summary data-focus-key="craft-catalog-archive-transfer-title">Transfer saved baselines</summary>' +
    '<p class="fine">Copy the whole archive to move or back up its named baselines. Merging skips duplicate or conflicting names for the same base, level, and side. It never replaces existing baselines or the catalog.</p>' +
    '<div class="actions controls"><button type="button" class="button" data-action="craft-catalog:copy-archive"' +
    (count && !storageError ? '' : ' disabled') + '>' + icon('copy', 16) + 'Copy archive JSON</button></div>' +
    '<form id="craft-catalog-merge-archive"><label for="craft-catalog-archive-json">Paste a saved Lumina archive</label>' +
    '<textarea id="craft-catalog-archive-json" rows="4" name="archive" maxlength="' + (craftArchiveTransferMaxBytes + 1) + '" spellcheck="false" required>' +
    e(archiveUi.transferText) + '</textarea><div class="actions controls"><button type="submit" class="button" data-focus-key="craft-catalog-merge-submit"' +
    (storageError ? ' disabled' : '') + '>Merge archive</button></div></form>' +
    (archiveUi.transferError ? '<p class="callout error" role="alert">' + e(archiveUi.transferError) + '</p>' :
      archiveUi.transferNotice ? '<p class="fine" role="status">' + e(archiveUi.transferNotice) + '</p>' : '') + '</details>'
}
function archivePanel(entries: CraftArchivedPool[], storageError: string | undefined, current?: CraftAffixSnapshot) {
  const eligible = compatibleCraftBaselines(entries, current)
  const pending = entries.find(entry => entry.id === archiveUi.confirmRemove)
  return '<details class="craft-catalog-details craft-catalog-archive" data-details-key="craft-catalog-archive">' +
    '<summary data-focus-key="craft-catalog-archive-title">Saved baselines on this device</summary>' +
    '<p class="fine">Save the current bundled pool once per patch, or save a pasted export for later. Saving preserves that snapshot; it does not update or replace the bundled catalog.</p>' +
    (storageError ? '<p class="callout error" role="alert">' + e(storageError) + '</p>' : '') +
    (archiveUi.error ? '<p class="callout error" role="alert">' + e(archiveUi.error) + '</p>' : '') +
    (archiveUi.message ? '<p role="status" class="fine">' + e(archiveUi.message) + '</p>' : '') +
    '<form id="craft-catalog-save-current" class="craft-catalog-search-form"><label>Bundled baseline name<input name="name" maxlength="64" required placeholder="e.g. Before league update"></label>' +
    '<button class="button" type="submit"' + (current && !storageError ? '' : ' disabled') + '>Save bundled pool</button></form>' +
    (snapshotView.imported ? '<form id="craft-catalog-save-imported" class="craft-catalog-search-form"><label>Imported baseline name<input name="name" maxlength="64" required></label>' +
      '<button class="button" type="submit"' + (storageError ? ' disabled' : '') + '>Save imported pool</button></form>' : '') +
    (eligible.length ? '<form id="craft-catalog-select-baseline" class="craft-catalog-search-form"><label>Saved baseline<select name="baseline" aria-label="Saved baseline">' +
      eligible.map(entry => baselineOption(entry, archiveUi.selected)).join('') + '</select></label>' +
      '<button class="button" type="submit">Compare saved baseline</button></form>' :
      '<p class="fine">' + (current ? 'No saved baselines match this exact base, item level, and side.' : 'Load a pool to find compatible baselines.') + '</p>') +
    (entries.length ? '<details class="craft-catalog-details" data-details-key="craft-catalog-archive-manage"><summary>Manage ' +
      entries.length + (entries.length === 1 ? ' saved baseline' : ' saved baselines') + '</summary><ul class="craft-catalog-archive-list">' +
      entries.map(entry => '<li><strong>' + e(entry.name) + '</strong> <span class="fine">' + e(entry.snapshot.patch + ' · ' + entry.snapshot.base.name + ' · iLvl ' +
        entry.snapshot.itemLevel + ' · ' + entry.snapshot.side + ' · ' + new Date(entry.savedAt).toLocaleDateString() +
        (' · ' + baselineOrigin(entry))) + '</span> ' +
        action('Remove baseline', 'craft-catalog:prepare-remove:' + entry.id, 'close') + '</li>').join('') + '</ul>' +
      (pending ? '<div class="callout"><p>Remove the saved copy “' + e(pending.name) + '” from this device?</p><div class="actions controls">' +
        action('Confirm removal', 'craft-catalog:remove-snapshot:' + pending.id, 'close') +
        action('Cancel', 'craft-catalog:cancel-remove', '') + '</div></div>' : '') + '</details>' : '') + archiveTransfer(entries.length, storageError) + '</details>'
}

function comparisonChange(change: CraftSnapshotChange) {
  const { current, imported, kind } = change
  const identity = current ?? imported
  const label = kind === 'only-local' ? 'Bundled snapshot only' : kind === 'only-imported' ? 'Imported snapshot only'
    : kind === 'known-weight' ? 'Reported weight changed' : kind === 'weight-coverage' ? 'Weight reporting changed' : 'Modifier text changed'
  const fmt = (weight: number | null | undefined) => weight == null ? 'Not reported' : weight.toLocaleString()
  const details = kind === 'modifier-text' ? '<dl><dt>Imported</dt><dd>' + (imported?.lines ?? []).map(e).join('<br>') +
    '</dd><dt>Bundled</dt><dd>' + (current?.lines ?? []).map(e).join('<br>') + '</dd></dl>'
    : kind === 'known-weight' || kind === 'weight-coverage'
      ? '<p class="fine">Imported ' + fmt(imported?.weight) + ' → Bundled ' + fmt(current?.weight) + '</p>' : ''
  return '<li><div><strong>' + e(identity?.name) + '</strong> <span class="fine">Requires iLvl ' +
    (identity?.level ?? 'unknown') + '</span> <span class="pill is-muted">' + e(label) + '</span></div>' + details + '</li>'
}

function snapshotPanel() {
  const current = snapshotForCurrentPool()
  const archive = readCraftArchive(archiveStorage)
  const compatible = compatibleCraftBaselines(archive.entries, current?.snapshot)
  const saved = compatible.find(entry => entry.id === archiveUi.selected)
  const imported = saved?.snapshot ?? snapshotView.imported
  const priorLabel = saved ? 'Saved ' + saved.name + ' (' + saved.snapshot.patch + ')' : 'Imported ' + (imported?.patch ?? '')
  const result = current?.snapshot && imported ? compareCraftAffixSnapshots(current.snapshot, imported) : undefined
  const comparison = result?.comparison
  return '<details class="craft-catalog-details craft-catalog-snapshots" data-details-key="craft-catalog-snapshots-key">' +
    '<summary data-focus-key="craft-catalog-snapshots-title">Compare snapshots</summary>' +
    '<p class="fine">Export this pool once per patch. Later, paste that JSON to compare it with the current bundled pool. The base, level, and side must match. Imported labels and values are supplied by you, not verified archives.</p>' +
    (current?.snapshot ? '<p class="fine">Bundled: ' + e(current.snapshot.patch) + ' · ' + e(current.snapshot.base.name) + ' · iLvl ' +
      current.snapshot.itemLevel + ' · ' + e(current.snapshot.side) + '.</p>' : '<p class="fine">' + e(current?.error || 'Load a modifier pool and its patch before exporting or comparing.') + '</p>') +
    '<div class="actions controls"><button type="button" class="button" data-action="craft-catalog:copy-snapshot"' +
    (current?.snapshot ? '' : ' disabled') + '>' + icon('copy', 16) + 'Copy bundled snapshot JSON</button></div>' +
    (snapshotView.copyMessage ? '<p class="fine" role="status">' + e(snapshotView.copyMessage) + '</p>' : '') +
    '<form id="craft-catalog-import"><label for="craft-catalog-snapshot-json">Paste a saved Lumina snapshot</label>' +
    '<textarea id="craft-catalog-snapshot-json" name="snapshot" rows="4" maxlength="' + (craftSnapshotMaxBytes + 1) + '" spellcheck="false" required>' +
      e(snapshotView.importedText) + '</textarea><div class="actions controls">' +
    '<button class="button primary" type="submit" data-focus-key="craft-catalog-compare">Compare with bundled pool</button>' +
    (snapshotView.importedText || imported || snapshotView.importError ? action('Clear imported snapshot', 'craft-catalog:clear-snapshot', 'close') : '') +
    '</div></form>' +
    (snapshotView.importError ? '<p class="callout error" role="alert">' + e(snapshotView.importError) + '</p>' : '') +
    (imported && !result ? '<p class="fine">Imported patch ' + e(imported.patch) + '. Load the same base, level, and side to compare.</p>' : '') +
    (result?.error ? '<p class="callout error" role="alert">' + e(result.error) + '</p>' : '') +
    (comparison ? '<p role="status">' + e(priorLabel) + ' vs bundled ' + e(current?.snapshot?.patch) + ': ' +
      (comparison.changes.length ? comparison.changes.length.toLocaleString() + ' reported differences.' : 'No reported differences found.') + '</p>' +
      (comparison.partial ? '<p class="fine">At least one snapshot reached the 600-row cap. Unmatched rows are not reported as changes.</p>' : '') +
      (comparison.ambiguous ? '<p class="fine">' + comparison.ambiguous + ' repeated modifier identities could not be matched uniquely and were not compared.</p>' : '') +
      (comparison.textUnreported ? '<p class="fine">' + comparison.textUnreported + ' modifier text changes could not be evaluated because text was missing on one side.</p>' : '') +
      (comparison.changes.length ? '<ul class="craft-catalog-changes" aria-label="Snapshot differences">' +
        comparison.changes.slice(0, snapshotView.shown).map(comparisonChange).join('') + '</ul>' : '') +
      (comparison.changes.length > snapshotView.shown ? action('Show more differences', 'craft-catalog:more-snapshot', '') : '') : '') + archivePanel(archive.entries, archive.error, current?.snapshot) + '</details>'
}

export function loadCraftCatalogInfo(update: () => void) {
  if (desktop) return browser.loadInfo(update)
}

export function handleCraftCatalogSubmit(formId: string, data: FormData, update: () => void) {
  if (!desktop) return
  switch (formId) {
    case 'craft-catalog-search':
      archiveUi.selected = ''
      snapshotView.copyMessage = ''
      void browser.loadInfo(update)
      return void browser.browse(value(data, 'query'), 0, update)
    case 'craft-catalog-pool':
      archiveUi.selected = ''
      snapshotView.copyMessage = ''
      return void browser.loadPool(value(data, 'base'), Number(value(data, 'level')), value(data, 'side'), update)
    case 'craft-catalog-merge-archive': {
      const json = value(data, 'archive')
      const merged = mergeCraftArchive(archiveStorage, json)
      archiveUi.transferError = merged.error ?? ''
      archiveUi.transferText = merged.error && json.length <= craftArchiveTransferMaxBytes ? json : ''
      archiveUi.transferNotice = merged.error ? '' : 'Added ' + merged.added + ' · skipped ' + merged.duplicates +
        (merged.duplicates === 1 ? ' duplicate and ' : ' duplicates and ') + merged.conflicts +
        (merged.conflicts === 1 ? ' name conflict.' : ' name conflicts.') + ' No existing baseline was replaced.'
      return update()
    }
    case 'craft-catalog-save-current':
    case 'craft-catalog-save-imported': {
      const bundled = formId === 'craft-catalog-save-current'
      const snapshot = bundled ? snapshotForCurrentPool()?.snapshot : snapshotView.imported
      if (!snapshot) return
      const result = saveCraftBaseline(archiveStorage, value(data, 'name'), snapshot, bundled ? 'bundled' : 'imported')
      updateArchiveFeedback(result, 'Saved')
      return update()
    }
    case 'craft-catalog-select-baseline': {
      const found = compatibleCraftBaselines(readCraftArchive(archiveStorage).entries, snapshotForCurrentPool()?.snapshot)
        .find(entry => entry.id === value(data, 'baseline'))
      if (!found) return
      archiveUi.selected = found.id
      snapshotView.shown = 30
      return update()
    }
    case 'craft-catalog-import': {
      archiveUi.selected = ''
      const json = value(data, 'snapshot')
      const parsed = parseCraftAffixSnapshot(json)
      Object.assign(snapshotView, {
        importedText: json.length <= craftSnapshotMaxBytes ? json : '',
        imported: parsed.snapshot, importError: parsed.error ?? '', shown: 30,
      })
      return update()
    }
    case 'craft-catalog-filter':
      return browser.applyFilter(value(data, 'filter'), update)
  }
}

export function handleCraftCatalogAction(target: string | undefined, update: () => void, id?: string) {
  if (!desktop) return
  if (target === 'info') return void browser.loadInfo(update)
  if (target === 'prepare-remove' && id) {
    archiveUi.confirmRemove = readCraftArchive(archiveStorage).entries.some(row => row.id === id) ? id : ''
    return update()
  }
  if (target === 'cancel-remove') {
    archiveUi.confirmRemove = ''
    return update()
  }
  if (target === 'remove-snapshot' && id && archiveUi.confirmRemove === id) {
    const result = removeCraftBaseline(archiveStorage, id)
    updateArchiveFeedback(result, 'Removed')
    if (result.entry && archiveUi.selected === id) archiveUi.selected = ''
    archiveUi.confirmRemove = ''
    return update()
  }
  if (target === 'clear-snapshot') {
    archiveUi.selected = ''
    Object.assign(snapshotView, { importedText: '', imported: undefined, importError: '', shown: 30 })
    return update()
  }
  if (target === 'more-snapshot') {
    snapshotView.shown += 30
    return update()
  }
  if (target === 'copy-archive') {
    const exported = exportCraftArchive(archiveStorage)
    if (exported.error !== undefined) {
      archiveUi.transferError = exported.error
      return update()
    }
    return navigator.clipboard.writeText(exported.json).then(() => {
      archiveUi.transferError = ''
      archiveUi.transferNotice = 'Copied ' + exported.count + (exported.count === 1 ? ' saved baseline.' : ' saved baselines.')
      update()
    }, () => {
      archiveUi.transferError = 'Clipboard unavailable. Check clipboard access and try again.'
      update()
    })
  }
  if (target === 'copy-template') {
    const { pool, filter, side } = browser.state
    if (!pool?.length) return
    const rows = filterCatalogPool(pool, filter)
    if (!rows.length) return
    // Weight column is intentionally left blank; never fill 1 from binary eligibility flags.
    const lines = rows.map(row => `${row.name} | ${row.groups[0] ?? ''} |  | no | | ${side}`)
    return navigator.clipboard.writeText(lines.join('\n')).then(() => {
      snapshotView.copyMessage = 'Copied ' + rows.length + ' template ' + (rows.length === 1 ? 'row' : 'rows') +
        ' with blank weight fields. Enter your own weights in the Calculator.'
      update()
    }, () => {
      snapshotView.copyMessage = 'Clipboard unavailable. Check clipboard access and try again.'
      update()
    })
  }
  if (target === 'copy-snapshot') {
    const exported = snapshotForCurrentPool()
    if (!exported?.json) return
    return navigator.clipboard.writeText(exported.json).then(() => {
      snapshotView.copyMessage = 'Copied bundled patch ' + exported.snapshot.patch + '. Save the JSON somewhere you can find it for a future comparison.'
      update()
    }, () => {
      snapshotView.copyMessage = 'Clipboard unavailable. Check clipboard access and try again.'
      update()
    })
  }
  return void browser.page(target ?? '', update)
}

function coverageNote() {
  const { info, infoBusy, infoError } = browser.state
  return '<aside class="panel craft-catalog-coverage">' + panelTitle('journal', 'Data coverage') +
    (info ? '<p>Bundled PoE 2 patch <strong>' + e(info.patch) + '</strong> · ' + info.records.toLocaleString() +
      ' records in the full catalog.</p>' : infoBusy ? '<p role="status">Reading the bundled patch.</p>' :
      infoError ? '<p>The bundled patch information could not be read.</p>' + action('Retry patch info', 'craft-catalog:info', 'refresh') :
        '<p>Patch information is read from the local desktop catalog.</p>') +
    '<p class="fine">The pool lists natural affixes for the selected side. Essence-only affixes, special crafting effects, and existing item modifiers are not part of this view.</p>' +
    '<p class="fine">Weights are raw values for this base. Zero and missing weights are listed separately. Base weights are not the chance of rolling a modifier.</p>' +
    '<p class="fine">The app bundles one patch. Compare with an earlier Lumina export in the pool below.</p></aside>'
}

function baseChooser() {
  const { bases, offset, total, searched, searchBusy, searchError, selected, level, side, poolBusy } = browser.state
  if (searchBusy) return '<p class="fine" role="status">Searching local equipment bases.</p>'
  if (searchError) return '<p class="callout error" role="alert">Could not search the bundled catalog. Try again.</p>'
  if (!searched) return '<p class="fine">Search by base name, or leave the field blank to browse all bases.</p>'
  if (!bases.length) return '<p role="status">No matching bases. Try a shorter name.</p>'
  return '<p class="fine" role="status">Showing ' + (offset + 1).toLocaleString() + '–' +
    (offset + bases.length).toLocaleString() + ' of ' + total.toLocaleString() + ' bases.</p>' +
    '<form id="craft-catalog-pool" class="craft-catalog-base-form"><label class="craft-catalog-base-field">Equipment base' +
    '<select name="base" id="craft-catalog-base" aria-label="Equipment base">' + bases.map(base =>
    '<option value="' + e(base.id) + '"' + (base.id === selected?.id ? ' selected' : '') + '>' +
    e(base.name + ' · ' + base.category) + '</option>').join('') +
    '</select></label><label>Item level<input id="craft-catalog-level" name="level" type="number" min="1" max="100" step="1" required value="' + level + '"></label>' +
    '<label>Affix type<select name="side" aria-label="Affix type"><option value="prefix">Prefixes</option><option value="suffix"' +
    (side === 'suffix' ? ' selected' : '') + '>Suffixes</option></select></label>' +
    '<button type="submit" class="button primary" data-focus-key="craft-catalog-load"' + (poolBusy ? ' disabled' : '') + '>' +
    icon('search', 16) + (poolBusy ? 'Loading modifiers…' : 'Load modifiers') + '</button></form>' +
    (offset || offset + catalogBasePage < total ? '<div class="actions craft-catalog-pagination">' +
      (offset > 0 ? action('Previous bases', 'craft-catalog:prev', '') : '') +
      (offset + catalogBasePage < total ? action('Next bases', 'craft-catalog:next', '') : '') + '</div>' : '')
}

function affixResults() {
  const { selected, level, side, pool, poolBusy, poolError, filter, shown } = browser.state
  if (poolBusy) return '<p role="status">Loading modifiers for ' + e(selected?.name) + '.</p>'
  if (poolError) return '<p class="callout error" role="alert">' + e(poolError) + '</p>'
  if (!pool || !selected) return '<p class="fine">Choose a base, item level, and side to view its modifiers.</p>'
  if (!pool.length) return '<p role="status">No natural ' + (side === 'prefix' ? 'prefixes' : 'suffixes') + ' returned for ' + e(selected.name) + ' at item level ' + level + '. The bundled catalog might not have a pool for this base.</p>'
  const coverage = catalogPoolCoverage(pool)
  const rows = filterCatalogPool(pool, filter)
  const sideLabel = side === 'prefix' ? 'Prefixes' : 'Suffixes'
  return '<h3>' + e(selected.name) + ' <span class="fine">· Item level ' + level + ' · ' + sideLabel + '</span></h3>' +
    '<div class="actions controls">' +
    (isCraftEmulatorBase(selected) ? '<button type="button" class="button" data-action="craft-open-emulator-base:' + e(encodeURIComponent(selected.name)) + ':' + level + '">' + icon('flask', 15) + 'Open in Emulator</button>' : '') +
    (rows.length ? '<button type="button" class="button" data-action="craft-catalog:copy-template">' + icon('copy', 15) + 'Copy filtered rows as Calculator template</button>' : '') +
    '</div>' +
    (snapshotView.copyMessage ? '<p class="fine" role="status">' + e(snapshotView.copyMessage) + '</p>' : '') +
    '<details class="craft-catalog-details" data-details-key="craft-catalog-base-details"><summary>Base details</summary><p class="fine">' + e(selected.category) + '</p>' +
    (selected.facts.length ? '<ul>' + selected.facts.map(fact => '<li>' + e(fact) + '</li>').join('') + '</ul>' : '<p class="fine">No other base details in this snapshot.</p>') + '</details>' +
    '<p class="fine">' + coverage.positive + ' positive weights · ' + coverage.zero + ' zero · ' + coverage.unknown + ' unknown' +
    (coverage.mayBeCapped ? '. Catalog results reached the 600-row limit.' : '.') + '</p>' +
    '<form id="craft-catalog-filter" class="craft-catalog-search-form"><label>Filter modifiers<input name="filter" type="search" maxlength="110" value="' + e(filter) +
    '" placeholder="e.g. life or resistance"></label><button class="button" type="submit">Filter</button></form>' +
    '<p class="fine" role="status">' + (rows.length ? 'Showing ' + Math.min(rows.length, shown).toLocaleString() + ' of ' + rows.length.toLocaleString() + ' modifiers.' : 'No modifiers match this filter.') + '</p>' +
    '<div class="craft-catalog-affixes">' + rows.slice(0, shown).map(row => {
      const weight = catalogWeight(row.weight)
      return '<details class="craft-catalog-details"><summary><span><strong>' + e(row.name) + '</strong>' +
        '<small>Requires iLvl ' + row.level + '</small></span><span class="pill is-muted">' +
        (weight.kind === 'positive' ? 'Weight ' + weight.value.toLocaleString() : weight.kind === 'zero' ? 'Zero weight' : 'Weight unknown') +
        '</span></summary>' + (row.lines.length ? '<ul>' + row.lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '<p class="fine">No modifier text in this snapshot.</p>') +
        (row.groups.length ? '<p class="fine">Modifier groups: ' + e(row.groups.join(', ')) + '</p>' : '') + '</details>'
    }).join('') + '</div>' +
    (shown < rows.length ? '<div class="actions controls">' + action('Show more modifiers', 'craft-catalog:more', '') + '</div>' : '')
}

export function renderCraftCatalog() {
  return '<div class="craft-catalog-workspace">' + title('Crafting Data', 'Browse base-specific modifier pools from Lumina’s offline, versioned catalog.') +
    (!desktop ? '<section class="panel"><p>The bundled catalog is available in the Windows app. This web preview does not load game data.</p></section>' :
    '<div class="craft-catalog-grid"><section class="panel">' + panelTitle('search', 'Find an equipment base') +
    '<form id="craft-catalog-search" class="craft-catalog-search-form"><label>Base name<input name="query" type="search" maxlength="120" value="' +
    e(browser.state.query) + '" placeholder="e.g. Dualstring Bow"></label><button class="button" type="submit"' +
    (browser.state.searchBusy ? ' disabled' : '') + '>' + icon('search', 16) + 'Find bases</button></form>' +
    baseChooser() + '</section>' + coverageNote() + '<section class="panel craft-catalog-pool">' +
    panelTitle('flask', 'Natural affixes') + affixResults() + snapshotPanel() + '</section></div>') + '</div>'
}
