import { intel, preferences, type PobGear, type PobReport, type PobSet, type PobSetting } from './intelligence'
import { action, e, empty, icon, safeItem } from './ui'
import { desktop } from './native'
import { gearComparisonSummary, statRows } from './intelligence-view'
import { passiveExplorer, resetPobTree } from './pob-tree'
import { pobDiagnostics } from './pob-diagnostics'
import { state } from './state'
import { changeFromOriginal, isPlannerReport, metaDetail, planner } from './planner/store'
import { plannerCalcsTab } from './planner/calcs'
import { plannerCompareTab } from './planner/compare'
import { plannerConfigTab } from './planner/config'
import { plannerItemsTab } from './planner/items'
import { plannerNotesTab } from './planner/notes'
import type { PlannerReport } from './planner/api'
import { statsSidebar } from './planner/sidebar'
import { plannerSkillsTab } from './planner/skills'
import { plannerTreeTab } from './planner/tree-canvas'
import { fmt, numberFormats, palettes, plannerSettings, settingsClasses, textSizes } from './planner/settings'

const tabs = [
  ['overview', 'Overview', 'home', 'Overview'], ['tree', 'Tree', 'map', 'Passive tree'], ['gear', 'Items', 'sword', 'Items and equipment'],
  ['skills', 'Skills', 'bolt', 'Skills and gems'], ['config', 'Config', 'settings', 'Configuration'], ['calculations', 'Calcs', 'pulse', 'Calculations and breakdowns'],
  ['notes', 'Notes', 'notes', 'Build notes'], ['compare', 'Compare', 'compare', 'Compare with another build'], ['history', 'History', 'history', 'Edit history and versions'],
] as const

export const calcCategories = [
  ['all', 'All'],
  ['damage', 'Damage'],
  ['defence', 'Defence'],
  ['resistances', 'Resistances'],
  ['crit-speed', 'Crit & Speed'],
  ['recovery', 'Recovery'],
  ['attributes', 'Attributes'],
] as const

export type PobCalcCategory = typeof calcCategories[number][0]

export const pobView = {
  tab: 'overview' as typeof tabs[number][0],
  calcCategory: 'all' as PobCalcCategory,
  library: false,
  newBuild: false,
  creation: { class: 'Witch', level: '1', name: '' },
  gearText: '',
  gearSlot: '',
  gemQuery: '',
  setting: '',
  settingQuery: '',
  statQuery: '',
  minion: false,
  editorBusy: false,
  editorStatus: '',
}

export function resetPobView() {
  pobView.tab = 'overview'
  pobView.calcCategory = 'all'
  pobView.gearText = pobView.gearSlot = pobView.setting = pobView.settingQuery = pobView.statQuery = pobView.gemQuery = ''
  pobView.minion = false
  resetPobTree()
}

export function currentPobReport() {
  return intel.report?.id === preferences.character ? intel.report?.data : undefined
}

export function choosePobTab(value: string) {
  const tab = tabs.find(row => row[0] === value)
  if (tab) pobView.tab = tab[0]
}

export function choosePobCalcCategory(value: string) {
  const match = calcCategories.find(row => row[0] === value)
  if (match) pobView.calcCategory = match[0]
}

const disabled = () => intel.characterBusy ? ' disabled' : ''
const submit = (label: string, glyph = 'pulse') =>
  '<button class="button primary" type="submit"' + disabled() + '>' + icon(glyph, 16) + e(label) + '</button>'
const hidden = (name: string, value: string) => '<input type="hidden" name="' + name + '" value="' + e(value) + '">'
const option = (value: string | number, label: string, selected: string | number | undefined) =>
  '<option value="' + e(value) + '"' + (value === selected ? ' selected' : '') + '>' + e(label) + '</option>'

function library() {
  const selected = preferences.characters.find(row => row.id === preferences.character)
  return '<div class="pob-library"><div class="pob-library-select"><label class="field" for="pob-character">Saved build</label>' +
    '<select id="pob-character"' + disabled() + '>' + option('', 'Choose a build', preferences.character) +
    preferences.characters.map(row => {
      const meta = planner.metas.find(entry => entry.id === row.id)
      const detail = meta ? metaDetail(meta) : ''
      return option(row.id, row.name + (detail ? ' — ' + detail : '') + (meta?.dirty ? ' · unsaved' : ''), preferences.character)
    }).join('') + '</select></div>' +
    '<div class="pob-library-actions">' + action('Import build', 'pob-library:import', 'import', !selected) +
    action('New build', 'pob-library:new', 'plus') +
    (selected ? action('Copy share code', 'pob-share', 'copy') + action('Export XML', 'pob-export', 'import') + action('Duplicate', 'pob-duplicate', 'copy') : '') +
    '<button type="button" class="button" data-action="pob-editor"' + (pobView.editorBusy ? ' disabled' : '') + '>' +
    icon('external', 16) + 'Full PoB2 editor</button></div>' +
    (selected ? '<details class="mt"><summary>Manage saved build</summary><form id="pob-rename-form" class="pob-inline mt"><div><label class="field" for="pob-rename-name">Build name</label>' +
      '<input id="pob-rename-name" name="name" maxlength="80" required value="' + e(selected.name) + '"></div>' +
      '<div class="actions"><button type="submit" class="button"' + disabled() + '>Rename</button>' +
      action('Delete build', 'pob-delete', 'close') + '</div></form></details>' : '') +
    '<p id="pob-editor-status" class="fine" role="status">' +
    e(pobView.editorStatus) + '</p></div>' + libraryForms(selected !== undefined)
}

/** The new-build and import forms, shown under the library or the workstation bar. */
function libraryForms(selected: boolean) {
  return (pobView.newBuild ? '<form class="pob-entry" id="pob-new-form"><div><label class="field" for="pob-new-class">Class</label>' +
      '<select id="pob-new-class" name="class">' + ['Witch', 'Sorceress', 'Ranger', 'Huntress', 'Monk', 'Mercenary', 'Warrior', 'Druid']
        .map(name => option(name, name, pobView.creation.class)).join('') + '</select></div><div><label class="field" for="pob-new-level">Level</label>' +
      '<input id="pob-new-level" name="level" type="number" min="1" max="100" value="' + e(pobView.creation.level) +
      '" required></div><div><label class="field" for="pob-new-name">Build name</label>' +
      '<input id="pob-new-name" name="name" maxlength="80" placeholder="Optional" value="' + e(pobView.creation.name) +
      '"></div><div class="actions">' + submit('Create build', 'plus') + '</div></form>' :
    (pobView.library || !selected) ? '<form id="pob-form" class="pob-import"><div><label class="field" for="pob-text">Share code, pobb.in link, or XML</label>' +
      '<textarea id="pob-text" name="code" maxlength="2097152" rows="3" required placeholder="Paste a Path of Building 2 export">' +
      e(intel.importText) + '</textarea></div><div><label class="field" for="pob-name">Build name</label>' +
      '<input id="pob-name" name="name" maxlength="80" placeholder="Optional" value="' + e(intel.importName) + '">' +
      '<div class="actions controls">' + submit('Import PoB2 build', 'import') + action('Open file', 'import-build', 'import') + '</div></div></form>' : '')
}

const round1 = (value: number) => Math.round(value * 10) / 10
const signed = (value: number, digits = 1) => (value > 0 ? '+' : '') + value.toFixed(digits)

/** Compact workstation bar: build switcher, build menu, save state, points and edits. */
function workstationBar(report: PlannerReport) {
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const meta = planner.meta?.id === preferences.character ? planner.meta : undefined
  const dirty = Boolean(meta?.dirty)
  const busy = intel.characterBusy ? ' disabled' : ''
  const undo = report.history.undo.at(-1)
  const redo = report.history.redo.at(-1)
  const changes = changeFromOriginal(report)
  const points = report.points
  const button = (label: string, glyph: string, name: string, enabled: boolean, title: string, primary = false) =>
    '<button type="button" class="button' + (primary ? ' primary' : '') + '" data-action="' + name + '" title="' + e(title) + '"' +
    (enabled && !busy ? '' : ' disabled') + '>' + (glyph ? icon(glyph, 15) : '') + e(label) + '</button>'
  const item = (label: string, glyph: string, name: string, enabled = true) =>
    '<button type="button" data-action="' + name + '"' + (enabled ? '' : ' disabled') + '>' + icon(glyph, 15) + e(label) + '</button>'
  const identity = ['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')
  return '<header class="planner-bar" aria-label="Build">' +
    '<div class="planner-bar-build"><label class="sr-only" for="pob-character">Open build</label>' +
    '<select id="pob-character" class="planner-build-switch"' + disabled() + '>' +
    preferences.characters.map(row => {
      const entry = planner.metas.find(other => other.id === row.id)
      return option(row.id, row.name + (entry?.dirty ? ' •' : ''), preferences.character)
    }).join('') + '</select>' +
    '<span class="planner-bar-meta">' + e(identity) + '<small>PoB2 ' + e(report.engine) + ' · Tree ' + e(report.tree.replaceAll('_', '.')) + '</small></span></div>' +
    '<div class="planner-bar-state" role="group" aria-label="Build state">' +
    '<span class="pill ' + (dirty ? 'is-warn' : 'is-good') + '" role="status">' + (dirty ? 'Unsaved' : 'Saved') + '</span>' +
    (points ? '<span class="planner-bar-points" title="Passive points used / available">' + e(points.used + ' / ' + points.available) + ' pts' +
      (points.ascendancy_max ? ' · ' + e(points.ascendancy + ' / ' + points.ascendancy_max) + ' asc' : '') + '</span>' : '') +
    (changes.length ? '<span class="pob-editbar-delta" aria-label="Change from the saved build">' + changes.map(row =>
      '<span class="pill ' + (row.after > row.before ? 'is-good' : 'is-danger') + '">' + e(row.label + ' ' +
        (row.percent !== undefined ? signed(row.percent) + '%' : signed(row.after - row.before, 0))) + '</span>').join('') + '</span>' : '') + '</div>' +
    '<div class="planner-bar-actions">' +
    '<button type="button" class="button planner-icon-button" data-action="pob-undo" aria-label="Undo" title="' + e(undo ? 'Undo ' + undo + ' (Ctrl+Z)' : 'Nothing to undo') + '"' +
    (undo && !busy ? '' : ' disabled') + '>' + icon('undo', 16) + '</button>' +
    '<button type="button" class="button planner-icon-button" data-action="pob-redo" aria-label="Redo" title="' + e(redo ? 'Redo ' + redo + ' (Ctrl+Shift+Z)' : 'Nothing to redo') + '"' +
    (redo && !busy ? '' : ' disabled') + '>' + icon('redo', 16) + '</button>' +
    button('Discard', '', 'pob-discard', dirty, 'Return to the last save') +
    button('Save', 'check', 'pob-save', dirty, 'Save this build (Ctrl+S)', true) +
    '<details class="planner-menu"><summary class="button" title="Library, sharing and export">' + icon('build', 15) + 'Build<span class="planner-menu-caret">' + icon('chevron', 12) + '</span></summary>' +
    '<div class="planner-menu-list">' +
    item('New build', 'plus', 'pob-library:new') + item('Import build', 'import', 'pob-library:import') +
    item('Keyboard shortcuts  ?', 'keyboard', 'planner-shortcuts') +
    item('Copy share code', 'copy', 'pob-share') + item('Export XML', 'import', 'pob-export') + item('Duplicate', 'copy', 'pob-duplicate') +
    '<button type="button" data-action="pob-editor"' + (pobView.editorBusy ? ' disabled' : '') + '>' + icon('external', 15) + 'Full PoB2 editor</button>' +
    (selected ? '<form id="pob-rename-form" class="planner-menu-rename"><label class="field" for="pob-rename-name">Rename</label><div>' +
      '<input id="pob-rename-name" name="name" maxlength="80" required value="' + e(selected.name) + '">' +
      '<button type="submit" class="button"' + disabled() + '>Rename</button></div></form>' +
      '<button type="button" class="is-danger" data-action="pob-delete">' + icon('trash', 15) + 'Delete build</button>' : '') +
    '</div></details>' +
    '<button type="button" class="button" data-action="planner-display" aria-expanded="' + planner.display + '" title="Display settings" aria-label="Display settings">' + icon('settings', 15) + '</button>' +
    '</div></header>' +
    '<p id="pob-editor-status" class="fine sr-only" role="status">' + e(pobView.editorStatus) + '</p>' +
    (pobView.newBuild || pobView.library ? '<div class="planner-bar-forms">' + libraryForms(true) + '</div>' : '') +
    (planner.display ? displaySettings() : '') +
    (planner.notice ? '<p class="callout mt" role="status">' + e(planner.notice) + ' ' + action('Dismiss', 'pob-notice-clear', 'close') + '</p>' : '')
}

/** The workspace tabs as an ARIA tab list; arrow keys move between them. */
function tabList() {
  return '<div class="pob-tabs planner-tabs" role="tablist" aria-label="Build workspace">' + tabs.map(([key, label, glyph, title], index) => {
    const active = pobView.tab === key
    return '<button type="button" role="tab" id="pob-tab-' + key + '" data-action="pob-tab:' + key + '" aria-selected="' + active + '" aria-controls="pob-panel"' +
      ' tabindex="' + (active ? 0 : -1) + '" title="' + e(title) + ' (Alt+' + (index + 1) + ')">' + icon(glyph, 16) + '<span>' + e(label) + '</span>' +
      (active ? '<i class="planner-tab-indicator" aria-hidden="true"></i>' : '') + '</button>'
  }).join('') + '</div>'
}

export const pobTabKeys = tabs.map(row => row[0])
export const plannerTabs = tabs
const plannerOnlyTabs = new Set<string>(['notes', 'compare', 'history'])

function displaySettings() {
  const select = (id: string, label: string, rows: readonly (readonly string[])[], current: string) =>
    '<div><label class="field" for="' + id + '">' + e(label) + '</label><select id="' + id + '">' +
    rows.map(row => option(row[0], row[1], current)).join('') + '</select></div>'
  return '<section class="pob-card planner-display" aria-label="Display settings"><div class="pob-card-head"><h3>Display</h3>' +
    action('Close', 'planner-display', 'close') + '</div><div class="planner-display-grid">' +
    select('planner-number-format', 'Number format', numberFormats, plannerSettings.numberFormat) +
    select('planner-text-size', 'Text size', textSizes, plannerSettings.textSize) +
    select('planner-palette', 'Gain and loss colours', palettes, plannerSettings.palette) +
    '<label class="check planner-display-check"><input type="checkbox" id="planner-performance"' + (plannerSettings.performance ? ' checked' : '') +
    '> Performance mode <small class="muted">Flat tree drawing, no animation</small></label></div></section>'
}

function historyPanel(report: PlannerReport) {
  const meta = planner.meta?.id === preferences.character ? planner.meta : undefined
  const steps = report.history.undo
  const time = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const changes = changeFromOriginal(report)
  return '<section class="pob-card"><div class="pob-card-head"><h3>Edit history</h3><small>' + steps.length + (steps.length === 1 ? ' step' : ' steps') +
    ' this session</small></div>' +
    (steps.length || report.history.redo.length ? '<ol class="pob-history-list">' +
      steps.map((label, index) => '<li' + (index === steps.length - 1 ? ' class="is-current"' : '') + '>' + e(label) + '</li>').join('') +
      [...report.history.redo].reverse().map(label => '<li class="is-redo" title="Undone; press Redo to restore">' + e(label) + '</li>').join('') + '</ol>' :
      '<p class="muted">Changes you apply appear here. Undo with Ctrl+Z and redo with Ctrl+Shift+Z.</p>') +
    (changes.length ? '<h4 class="mt">Change from the saved build</h4><div class="pob-history-delta">' + changes.map(row =>
      '<div><span>' + e(row.label) + '</span><b>' + e(fmt(row.before)) + ' → ' + e(fmt(row.after)) + '</b>' +
      (row.percent !== undefined ? '<small class="' + (row.after > row.before ? 'positive' : 'negative') + '">' + e(signed(row.percent) + '%') + '</small>' : '') +
      '</div>').join('') + '</div>' : '') + '</section>' +
    '<section class="pob-card mt"><div class="pob-card-head"><h3>Saved versions</h3><small>' + (meta?.versions.length ?? 0) + ' of 60</small></div>' +
    '<form id="pob-version-form" class="pob-inline"><div><label class="field" for="pob-version-label">Version name</label>' +
    '<input id="pob-version-label" name="label" maxlength="80" placeholder="Before respec" value="' + e(planner.versionLabel) + '"></div>' +
    submit('Save version', 'pin') + '</form>' +
    (meta?.versions.length ? '<ul class="pob-version-list">' + [...meta.versions].reverse().map(version =>
      '<li><div><b>' + e(version.label) + '</b><small>' + e(time(version.created)) +
      (version.dps ? ' · ' + e(fmt(round1(version.dps))) + ' DPS' : '') + (version.life ? ' · ' + e(fmt(version.life)) + ' Life' : '') + '</small></div>' +
      '<div class="actions">' + action('Restore', 'pob-version-restore:' + version.id, 'refresh') + action('Delete', 'pob-version-delete:' + version.id, 'close') +
      '</div></li>').join('') + '</ul>' : '<p class="muted">A version keeps a copy of the build as it is now, including unsaved changes.</p>') + '</section>'
}

function statTile(label: string, value: number | undefined, glyph: string, detail = '', tone = '') {
  return '<div class="pob-stat' + (tone ? ' ' + tone : '') + '"><span>' + icon(glyph, 16) + e(label) + '</span><strong>' +
    (value === undefined || !Number.isFinite(value) ? '—' : e(fmt(value))) + '</strong>' +
    (detail ? '<small>' + e(detail) + '</small>' : '') + '</div>'
}

function primaryDps(stats: Record<string, number>) {
  if (Number.isFinite(stats.FullDPS) && stats.FullDPS > 0) return { label: 'Full DPS', value: stats.FullDPS }
  if (Number.isFinite(stats.CombinedDPS)) return { label: 'Skill DPS', value: stats.CombinedDPS }
  return { label: 'Skill DPS', value: stats.TotalDPS }
}

function summary(report: PobReport) {
  const stats = report.stats
  const skill = report.skill_groups.find(group => group.active)
  const dps = primaryDps(stats)
  return '<div class="pob-metrics" aria-label="Build hero vitals">' +
    statTile(dps.label, dps.value, 'bolt', skill?.name ?? 'Active skill', 'is-featured') +
    statTile('Effective hit pool', stats.TotalEHP, 'shield', 'Overall survivability', 'is-featured') +
    statTile('Life', stats.Life, 'pulse', '', 'tone-life') +
    statTile('Energy Shield', stats.EnergyShield, 'flask', '', 'tone-es') +
    statTile('Mana', stats.Mana, 'coins', '', 'tone-mana') +
    statTile('Spirit', stats.Spirit, 'compass', '', 'tone-spirit') +
    '</div>'
}

function resistanceGauges(report: PobReport) {
  const elements = [
    ['Fire', 'fire'],
    ['Cold', 'cold'],
    ['Lightning', 'lightning'],
    ['Chaos', 'chaos'],
  ] as const
  let cappedCount = 0
  const rows = elements.map(([name, key]) => {
    const val = report.stats[name + 'Resist']
    const rawCap = report.calculations?.[name + 'ResistMax']
    const cap = Number.isFinite(rawCap) && rawCap > 0 ? Math.round(rawCap) : 75
    const rawOver = report.stats[name + 'ResistOverCap'] ?? report.calculations?.[name + 'ResistOverCap'] ?? 0
    const over = Number.isFinite(rawOver) ? Math.round(rawOver) : 0
    if (!Number.isFinite(val)) {
      return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-dot dot-' + key + '"></i>' +
        e(name) + '</span><span class="pob-gauge-vals"><b>—</b><small>/ ' + cap + '%</small></span>' +
        '<span class="pill is-muted">Unavailable</span></div><div class="progress-bar pob-gauge-bar"><span class="progress-fill" style="width:0%"></span></div></div>'
    }
    const rounded = Math.round(val)
    const gap = Math.round(cap - val)
    let tone: 'is-good' | 'is-warn' | 'is-danger' = 'is-good'
    let badge = over > 0 ? 'Capped (+' + over + ' over)' : 'Capped'
    if (val >= cap) {
      cappedCount++
    } else if (gap <= 15) {
      tone = 'is-warn'
      badge = 'Near cap (-' + gap + '%)'
    } else {
      tone = 'is-danger'
      badge = 'Short ' + gap + '%'
    }
    const pct = Math.max(0, Math.min(100, (val / cap) * 100))
    return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-dot dot-' + key + '"></i>' +
      e(name) + '</span><span class="pob-gauge-vals"><b>' + e(rounded + '%') + '</b><small>/ ' + cap + '%</small></span>' +
      '<span class="pill ' + tone + '">' + e(badge) + '</span></div>' +
      '<div class="progress-bar pob-gauge-bar"><span class="progress-fill ' + tone + '" style="width:' + pct.toFixed(1) + '%"></span></div></div>'
  }).join('')
  const headerPill = cappedCount === 4
    ? '<span class="pill is-good">4/4 capped</span>'
    : '<span class="pill ' + (cappedCount >= 3 ? 'is-warn' : 'is-danger') + '">' + cappedCount + '/4 capped</span>'
  return '<section class="pob-card"><div class="pob-card-head"><h3>Resistance readiness</h3>' + headerPill + '</div>' +
    '<div class="pob-gauge-list">' + rows + '</div></section>'
}

function attributeGauges(report: PobReport) {
  const attrs = [
    ['Str', 'Strength', 'str'],
    ['Dex', 'Dexterity', 'dex'],
    ['Int', 'Intelligence', 'int'],
  ] as const
  let shortfalls = 0
  const rows = attrs.map(([key, name, cls]) => {
    const cur = report.stats[key]
    const req = report.stats['Req' + key]
    if (!Number.isFinite(cur)) {
      return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-attr-tag tag-' + cls + '">' +
        e(key.toUpperCase()) + '</i>' + e(name) + '</span><span class="pob-gauge-vals"><b>—</b></span>' +
        '<span class="pill is-muted">Unavailable</span></div><div class="progress-bar pob-gauge-bar"><span class="progress-fill" style="width:0%"></span></div></div>'
    }
    const required = Number.isFinite(req) && req > 0 ? Math.round(req) : 0
    const current = Math.round(cur)
    const diff = current - required
    const short = diff < 0
    if (short) shortfalls++
    const tone = short ? 'is-danger' : 'is-good'
    const badge = short ? 'Short ' + fmt(Math.abs(diff)) : '+' + fmt(diff) + ' spare'
    const pct = required > 0 ? Math.max(0, Math.min(100, (cur / required) * 100)) : (cur > 0 ? 100 : 0)
    return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-attr-tag tag-' + cls + '">' +
      e(key.toUpperCase()) + '</i>' + e(name) + '</span><span class="pob-gauge-vals"><b>' + e(fmt(current)) +
      '</b><small>/ ' + e(fmt(required)) + ' req</small></span>' +
      '<span class="pill ' + tone + '">' + e(badge) + '</span></div>' +
      '<div class="progress-bar pob-gauge-bar"><span class="progress-fill ' + tone + '" style="width:' + pct.toFixed(1) + '%"></span></div></div>'
  }).join('')
  const headerPill = shortfalls === 0
    ? '<span class="pill is-good">All met</span>'
    : '<span class="pill is-danger">' + shortfalls + (shortfalls === 1 ? ' shortfall' : ' shortfalls') + '</span>'
  return '<section class="pob-card"><div class="pob-card-head"><h3>Attribute readiness</h3>' + headerPill + '</div>' +
    '<div class="pob-gauge-list">' + rows + '</div></section>'
}

function maxHitStrip(report: PobReport) {
  const types = [
    ['PhysicalMaximumHitTaken', 'Physical', 'phys'],
    ['FireMaximumHitTaken', 'Fire', 'fire'],
    ['ColdMaximumHitTaken', 'Cold', 'cold'],
    ['LightningMaximumHitTaken', 'Lightning', 'lightning'],
    ['ChaosMaximumHitTaken', 'Chaos', 'chaos'],
  ] as const
  const values = types.map(([key]) => report.stats[key]).filter(v => Number.isFinite(v) && v >= 0)
  const minVal = values.length >= 2 ? Math.min(...values) : undefined
  const maxVal = values.length >= 2 ? Math.max(...values) : undefined
  const showWeakest = minVal !== undefined && maxVal !== undefined && minVal < maxVal
  const weakestNames = showWeakest
    ? types.filter(([key]) => report.stats[key] === minVal).map(([, label]) => label)
    : []
  return '<section class="pob-card mt"><div class="pob-card-head"><h3>Max hit survivability</h3>' +
    (weakestNames.length ? '<span class="pill is-danger">Weakest: ' + e(weakestNames.join(' / ')) + '</span>' :
      '<small>Single-hit damage threshold</small>') + '</div>' +
    '<div class="pob-maxhit-grid">' + types.map(([key, label, tone]) => {
      const value = report.stats[key]
      const isWeakest = showWeakest && Number.isFinite(value) && value === minVal
      return '<div class="pob-maxhit-card' + (isWeakest ? ' is-weakest' : '') + '">' +
        '<span class="pob-maxhit-label"><i class="pob-dot dot-' + tone + '"></i>' + e(label) + '</span>' +
        '<strong>' + (Number.isFinite(value) ? e(fmt(Math.round(value))) : '—') + '</strong>' +
        (isWeakest ? '<span class="pill is-danger">Weakest link</span>' : '<small>Max hit taken</small>') +
        '</div>'
    }).join('') + '</div></section>'
}

function diagnosticsBanner(report: PobReport) {
  const issues = pobDiagnostics(report)
  if (!issues.length) {
    return '<div class="verdict-banner is-good mt" role="status">' + icon('shield', 16) +
      '<div><strong>Build checks look solid</strong><p>Elemental resistances are capped, attributes are met, and core equipment slots are filled (from current PoB2 calculations).</p></div></div>'
  }
  const top = issues[0]
  const rest = issues.slice(1)
  return '<div class="verdict-banner ' + top.tone + ' mt" role="status">' + icon(top.tone === 'is-danger' ? 'bolt' : 'shield', 16) +
    '<div><strong>' + e(top.title) + (rest.length ? ' · +' + rest.length + ' more' : '') + '</strong><p>' +
    e(top.detail) + (rest.length ? ' ' + rest.map(item => e(item.title)).join(' · ') + '.' : '') + '</p></div></div>'
}

function combatVitalsStrip(report: PobReport) {
  const c = report.calculations ?? {}
  const tiles: { label: string; value: string; detail: string }[] = []
  if (Number.isFinite(c.Speed) && c.Speed > 0) {
    tiles.push({ label: 'Action rate', value: c.Speed.toFixed(2) + '/s', detail: 'Main skill speed' })
  }
  if (Number.isFinite(c.HitChance) && c.HitChance > 0) {
    tiles.push({ label: 'Hit chance', value: Math.round(c.HitChance) + '%', detail: 'Accuracy vs enemy' })
  }
  if (Number.isFinite(c.CritChance) && c.CritChance > 0) {
    const mult = Number.isFinite(c.CritMultiplier) && c.CritMultiplier > 0 ? Math.round(c.CritMultiplier * 100) + '% mult' : 'Critical hit rate'
    tiles.push({ label: 'Crit chance', value: c.CritChance.toFixed(1) + '%', detail: mult })
  }
  if (Number.isFinite(c.EffectiveMovementSpeedMod) && c.EffectiveMovementSpeedMod > 0) {
    const ms = Math.round((c.EffectiveMovementSpeedMod - 1) * 100)
    tiles.push({ label: 'Movement speed', value: (ms >= 0 ? '+' : '') + ms + '%', detail: 'Effective modifier' })
  }
  if (Number.isFinite(c.Armour) && c.Armour > 0) {
    const pdr = Number.isFinite(c.PhysicalDamageReduction) ? Math.round(c.PhysicalDamageReduction) + '% PDR' : 'Armour rating'
    tiles.push({ label: 'Armour', value: fmt(Math.round(c.Armour)), detail: pdr })
  }
  if (Number.isFinite(c.Evasion) && c.Evasion > 0) {
    const evade = Number.isFinite(c.EvadeChance) && c.EvadeChance > 0 ? Math.round(c.EvadeChance) + '% evade' : 'Evasion rating'
    tiles.push({ label: 'Evasion', value: fmt(Math.round(c.Evasion)), detail: evade })
  }
  if (Number.isFinite(c.EffectiveBlockChance) && c.EffectiveBlockChance > 0) {
    tiles.push({ label: 'Block chance', value: Math.round(c.EffectiveBlockChance) + '%', detail: 'Effective block' })
  }
  if (Number.isFinite(c.NetLifeRegen) && Math.abs(c.NetLifeRegen) >= 0.1) {
    tiles.push({ label: 'Net life recovery', value: (c.NetLifeRegen > 0 ? '+' : '') + c.NetLifeRegen.toFixed(1) + '/s', detail: 'Regen minus degen' })
  }
  if (Number.isFinite(c.SpiritUnreserved) && Number.isFinite(report.stats.Spirit) && c.SpiritUnreserved < report.stats.Spirit) {
    tiles.push({ label: 'Unreserved Spirit', value: fmt(Math.round(c.SpiritUnreserved)), detail: 'of ' + fmt(Math.round(report.stats.Spirit)) + ' total' })
  }
  if (!tiles.length) return ''
  return '<section class="pob-card mt"><div class="pob-card-head"><h3>Combat & defence vitals</h3><small>From PoB2 calculations</small></div>' +
    '<div class="pob-maxhit-grid">' + tiles.slice(0, 10).map(tile =>
      '<div class="pob-maxhit-card"><span class="pob-maxhit-label">' + e(tile.label) + '</span><strong>' + e(tile.value) + '</strong><small>' + e(tile.detail) + '</small></div>'
    ).join('') + '</div></section>'
}

function overviewPanel(report: PobReport) {
  return diagnosticsBanner(report) +
    '<div class="pob-readiness-grid mt">' + resistanceGauges(report) + attributeGauges(report) + '</div>' +
    maxHitStrip(report) +
    combatVitalsStrip(report) +
    '<div class="pob-config-grid mt"><section class="pob-card"><h3>Level & ascendancy preview</h3>' +
    '<form class="pob-scenario pob-inline mt">' + hidden('kind', 'level') +
    '<div><label class="field" for="pob-level">Preview a level</label><input id="pob-level" name="level" type="number" min="1" max="100" value="' +
    e(intel.scenarioDrafts.level?.level ?? report.level) + '" required></div>' + submit('Compare level') + '</form>' +
    (report.ascendancies.choices.length > 1 ? '<form class="pob-scenario pob-inline mt">' + hidden('kind', 'ascendancy') +
      '<div><label class="field" for="pob-ascendancy">Ascendancy</label><select id="pob-ascendancy" name="ascendancy">' +
      report.ascendancies.choices.map(row => option(row.id, row.name, intel.scenarioDrafts.ascendancy?.id ?? report.ascendancies.active)).join('') +
      '</select></div>' + submit('Compare ascendancy') + '</form>' : '') + '</section>' +
    '<section class="pob-card"><h3>Character statistics</h3>' + statRows(report) + '</section></div>' +
    (isPlannerReport(report) ? '' : buildComparisonCard(report))
}

function setForm(report: PobReport, section: PobSet, label: string) {
  const group = report.sets[section]
  if (group.choices.length < 2) return ''
  const draft = intel.scenarioDrafts.set
  const chosen = draft?.kind === 'set' && draft.section === section ? draft.id : group.active
  return '<form class="pob-scenario pob-inline">' + hidden('kind', 'set') + hidden('section', section) +
    '<div><label class="field" for="pob-set-' + section + '">' + label + '</label><select id="pob-set-' + section + '" name="set">' +
    group.choices.map(row => option(row.id, row.name, chosen)).join('') + '</select></div>' + submit('Preview set') + '</form>'
}

export function gemOptions(report: PobReport) {
  const draft = intel.scenarioDrafts.add_gem
  const tokens = pobView.gemQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const options = report.gem_library.filter(gem => tokens.every(token => gem.name.toLowerCase().includes(token))).slice(0, 60)
  const selected = options.some(gem => gem.id === draft?.id) ? draft?.id : ''
  return option('', options.length ? 'Choose a gem' : 'No matching gems', selected) +
    options.map(gem => option(gem.id, gem.name + (gem.support ? ' · Support' : '') + (gem.tier ? ' · Tier ' + gem.tier : ''), selected)).join('')
}

function addGemForm(report: PobReport) {
  const draft = intel.scenarioDrafts.add_gem
  return '<details class="pob-card pob-disclosure"><summary>' + icon('plus', 15) + '<span>Add an active skill or support gem</span></summary>' +
    '<form class="pob-scenario mt">' + hidden('kind', 'add_gem') +
    '<label class="field" for="pob-gem-search">Find a gem</label><input id="pob-gem-search" type="search" placeholder="For example, Arc or Controlled Destruction" value="' +
    e(pobView.gemQuery) + '"><label class="field" for="pob-add-gem">Gem</label><select id="pob-add-gem" name="gem-id" required>' + gemOptions(report) +
    '</select><div class="pob-inline mt"><div><label class="field" for="pob-add-group">Skill group</label>' +
    '<select id="pob-add-group" name="group">' + option('', 'New group for an active skill', draft?.group ?? '') +
    report.skill_groups.filter(group => group.editable).map(group => option(group.id, group.name, draft?.group)).join('') + '</select></div>' +
    '<div><label class="field" for="pob-add-level">Level</label><input id="pob-add-level" name="level" type="number" min="1" max="40" value="' +
    e(draft?.level ?? 1) + '" required></div><div><label class="field" for="pob-add-quality">Quality %</label>' +
    '<input id="pob-add-quality" name="quality" type="number" min="0" max="100" value="' + e(draft?.quality ?? 0) + '" required></div>' +
    submit('Preview addition') + '</div></form></details>'
}

function skillPanel(report: PobReport) {
  const draft = intel.scenarioDrafts.gem
  const gem = (draft?.kind === 'gem' && report.gems.find(entry => entry.group === draft.group && entry.index === draft.index)) || report.gems[0]
  const groupsHtml = report.skill_groups.length
    ? '<div class="pob-skill-grid">' + report.skill_groups.map(row => {
      const gems = report.gems.filter(entry => entry.group === row.id)
      const badges = [
        row.active ? '<span class="pill is-accent">' + icon('bolt', 12) + 'Main skill</span>' : '',
        row.full_dps ? '<span class="pill is-good">Full DPS</span>' : '',
        !row.enabled ? '<span class="pill is-muted">Disabled</span>' : '',
      ].filter(Boolean).join('')
      const setMainButton = !row.active && gems.length
        ? '<form class="pob-scenario pob-inline-action">' + hidden('kind', 'skill') + hidden('group', String(row.id)) +
          '<button class="button pob-btn-compact" type="submit"' + disabled() + '>' + icon('bolt', 13) + 'Set main skill</button></form>'
        : ''
      return '<section class="pob-card pob-skill-card' + (row.active ? ' is-main-skill' : '') + (!row.enabled ? ' is-disabled' : '') + '">' +
        '<div class="pob-card-head"><div class="pob-skill-title"><h3>' + e(row.name) + '</h3>' +
        (badges ? '<div class="pill-row">' + badges + '</div>' : '') + '</div>' + setMainButton + '</div>' +
        (gems.length
          ? '<div class="pob-gem-pills">' + gems.map((entry, idx) =>
            '<div class="pob-gem-chip' + (idx === 0 ? ' is-lead' : '') + (!entry.enabled ? ' is-off' : '') + '">' +
            '<span class="pob-gem-name">' + e(entry.name) + '</span>' +
            '<span class="pob-gem-meta"><span class="pill is-muted">Lv ' + e(entry.level) + '</span>' +
            (entry.quality > 0 ? '<span class="pill is-accent">' + e(entry.quality) + '% Q</span>' : '') +
            (!entry.enabled ? '<span class="pill is-danger">Off</span>' : '') + '</span></div>'
          ).join('') + '</div>'
          : '<p class="fine">No gems socketed in this group.</p>') +
        '</section>'
    }).join('') + '</div>'
    : '<section class="pob-card"><p class="muted">No skill groups imported yet. Add a skill gem below to start calculating DPS.</p></section>'
  const editGemForm = gem
    ? '<details class="pob-card pob-disclosure"><summary>' + icon('settings', 15) + '<span>Edit gem level, quality, or toggle</span></summary>' +
      '<form class="pob-scenario mt">' + hidden('kind', 'gem') +
      '<label class="field" for="scenario-gem">Gem</label><select id="scenario-gem" name="gem">' +
      report.gems.map(row => option(row.group + ':' + row.index, row.name + ' · Group ' + row.group, gem.group + ':' + gem.index)).join('') +
      '</select><div class="pob-inline mt"><div><label class="field" for="scenario-level">Level</label>' +
      '<input id="scenario-level" name="level" type="number" min="1" max="40" value="' + e(draft?.level ?? gem.level) + '" required></div>' +
      '<div><label class="field" for="scenario-quality">Quality %</label><input id="scenario-quality" name="quality" type="number" min="0" max="100" value="' +
      e(draft?.quality ?? gem.quality) + '" required></div><label class="toggle-field"><input id="pob-gem-enabled" name="enabled" type="checkbox"' +
      ((draft?.enabled ?? gem.enabled) ? ' checked' : '') + '>Enabled</label>' + submit('Compare gem') + '</div></form></details>'
    : ''
  return setForm(report, 'skills', 'Skill set') + groupsHtml + '<div class="pob-skill-tools">' + addGemForm(report) + editGemForm + '</div>'
}

type GearSectionId = 'weapons' | 'armour' | 'accessories' | 'flasks' | 'other'

function classifyGearSlot(slot: string): GearSectionId {
  if (/^(?:Weapon\b|Offhand|Shield|Quiver|Focus)/i.test(slot)) return 'weapons'
  if (/^(?:Helmet|Body Armour|Gloves|Boots)$/i.test(slot)) return 'armour'
  if (/^(?:Amulet|Ring\b|Belt)/i.test(slot)) return 'accessories'
  if (/^(?:Flask|Charm|Life Flask|Mana Flask)/i.test(slot)) return 'flasks'
  return 'other'
}

function rarityClass(rarity: string | undefined) {
  const lower = (rarity ?? '').trim().toLowerCase()
  if (lower === 'unique' || lower === 'rare' || lower === 'magic' || lower === 'normal') return lower
  return 'normal'
}

function gearSlotCard(slot: string, item: PobGear | undefined) {
  const rarity = item ? rarityClass(item.rarity) : 'empty'
  const picked = pobView.gearSlot === slot
  const title = item ? (item.name || item.base || 'Equipped item') : 'Empty slot'
  const subtitle = item && item.name && item.base && item.name !== item.base ? item.base : ''
  const badges = item
    ? '<span class="pob-slot-badges">' +
      (item.corrupted ? '<span class="pill is-danger">Corrupted</span>' : '') +
      '</span>'
    : ''
  return '<article class="pob-card pob-gear-slot rarity-' + rarity + (picked ? ' is-picked' : '') + '">' +
    '<div class="pob-gear-slot-head"><small class="pob-slot-label">' + e(slot) + '</small>' +
    '<button type="button" class="pob-slot-pick" data-action="pob-slot-pick:' + e(encodeURIComponent(slot)) + '">' +
    icon('crosshair', 13) + 'Test upgrade</button></div>' +
    '<div class="pob-gear-slot-title"><b class="' + (item ? 'pob-rarity-' + rarity : 'muted') + '">' + e(title) + '</b>' +
    (subtitle ? '<small class="pob-slot-base">' + e(subtitle) + '</small>' : '') + badges + '</div>' +
    (item?.text ? '<details class="pob-gear-mods"><summary>Inspect item</summary><div class="actions controls">' +
      '<button type="button" class="button overlay-mini-btn" data-action="pob-copy-gear:' + e(encodeURIComponent(slot)) + '">' + icon('copy', 12) + 'Copy text</button>' +
      '<button type="button" class="button overlay-mini-btn" data-action="pob-gear-baseline:' + e(encodeURIComponent(slot)) + '">' + icon('pin', 12) + 'Save as Workbench baseline</button>' +
      '</div><pre>' + e(item.text) + '</pre></details>' : '') +
    '</article>'
}

function gearPanel(report: PobReport) {
  const equipped = new Map(report.equipment.map(item => [item.slot, item]))
  const sections: [GearSectionId, string, string][] = [
    ['weapons', 'Weapons & Offhand', 'sword'],
    ['armour', 'Armour', 'shield'],
    ['accessories', 'Accessories', 'coins'],
    ['flasks', 'Flasks & Charms', 'flask'],
    ['other', 'Other slots', 'settings'],
  ]
  const grouped = new Map<GearSectionId, string[]>(sections.map(([id]) => [id, []]))
  for (const slot of report.slots) grouped.get(classifyGearSlot(slot))!.push(slot)
  const dollHtml = sections.flatMap(([id, label, glyph]) => {
    const slots = grouped.get(id) ?? []
    if (!slots.length) return []
    return ['<section class="pob-gear-section"><h3 class="pob-section-title">' + icon(glyph, 15) + e(label) +
      '<small>' + slots.filter(slot => equipped.has(slot)).length + '/' + slots.length + '</small></h3>' +
      '<div class="pob-gear-grid">' + slots.map(slot => gearSlotCard(slot, equipped.get(slot))).join('') + '</div></section>']
  }).join('')
  return setForm(report, 'gear', 'Equipment set') +
    '<div class="pob-paperdoll">' + dollHtml + '</div>' +
    '<form class="pob-scenario pob-card mt"><h3>Test replacement gear</h3>' + hidden('kind', 'gear') +
    '<div class="pob-inline"><div><label class="field" for="pob-preview-slot">Equipment slot</label><select id="pob-preview-slot" name="slot" required>' +
    option('', 'Choose a slot', pobView.gearSlot) + report.slots.map(slot => option(slot, slot, pobView.gearSlot)).join('') +
    '</select></div></div><label class="field" for="pob-preview-item">Copied item</label><textarea id="pob-preview-item" name="item" rows="3" ' +
    'maxlength="65536" required placeholder="Paste an identified item copied in PoE2">' + e(pobView.gearText) + '</textarea>' +
    '<div class="actions controls">' + submit('Compare gear') +
    (state.inspected ? action('Use inspected item', 'pob-gear-last', 'crosshair') : '') +
    action('Estimate priced gear', 'pob-cost', 'market') +
    '</div><p id="pob-cost-result" role="status"></p></form>'
}

function configQuick(report: PobReport) {
  const draft = intel.scenarioDrafts.config
  const rawEnemy = draft?.enemy ?? report.config.enemyIsBoss
  const currentEnemy = typeof rawEnemy === 'string' && ['None', 'Boss', 'Pinnacle', 'Uber'].includes(rawEnemy) ? rawEnemy : 'Pinnacle'
  const presets = [
    ['None', 'Normal', 'Mapping & rare packs'],
    ['Boss', 'Standard Boss', 'Campaign & map bosses'],
    ['Pinnacle', 'Pinnacle Boss', 'Endgame pinnacle fights'],
    ['Uber', 'Uber Pinnacle', 'Maximum boss defences'],
  ] as const
  const charges = [
    ['power', 'Power charges', 'usePowerCharges', 'tone-power'],
    ['frenzy', 'Frenzy charges', 'useFrenzyCharges', 'tone-frenzy'],
    ['endurance', 'Endurance charges', 'useEnduranceCharges', 'tone-endurance'],
  ] as const
  return '<form class="pob-scenario pob-card"><h3>Encounter assumptions</h3>' + hidden('kind', 'config') +
    '<p class="fine">Choose the enemy tier and active charges for DPS and survivability calculations.</p>' +
    '<div class="pob-preset-grid" role="radiogroup" aria-label="Encounter enemy preset">' +
    presets.map(([value, label, hint]) =>
      '<label class="pob-preset-card"><input type="radio" name="enemy" value="' + value + '"' +
      (currentEnemy === value ? ' checked' : '') + '><span><strong>' + e(label) + '</strong><small>' + e(hint) + '</small></span></label>'
    ).join('') + '</div>' +
    '<div class="pob-charge-row">' +
    charges.map(([id, label, key, tone]) =>
      '<label class="pob-toggle-pill ' + tone + '"><input type="checkbox" name="' + id + '"' +
      ((draft?.[id] ?? report.config[key] === true) ? ' checked' : '') + '><span>' + e(label) + '</span></label>'
    ).join('') + '</div>' +
    '<div class="actions controls">' + submit('Compare assumptions') + '</div></form>'
}

export function settingResults(report: PobReport) {
  const query = pobView.settingQuery.trim().toLowerCase()
  const settings = report.settings.filter(row => (row.label + ' ' + row.key + ' ' + row.section).toLowerCase().includes(query))
  const selected = settings.find(row => row.key === pobView.setting)
  return option('', settings.length ? 'Choose a PoB2 option' : 'No matching options', pobView.setting) +
    [...new Set(settings.map(row => row.section))].map(section => '<optgroup label="' + e(section) + '">' +
      settings.filter(row => row.section === section).map(row => option(row.key, row.label, selected?.key)).join('') + '</optgroup>').join('')
}

function settingControl(row: PobSetting) {
  const draft = intel.scenarioDrafts.settings?.changes.find(change => change.key === row.key)
  const value = draft ? draft.value : row.value
  if (row.kind === 'check') return '<select id="pob-setting-value" name="value">' + option('', 'PoB2 default', typeof value === 'boolean' ? value ? 'on' : 'off' : '') +
    option('on', 'On', value === true ? 'on' : '') + option('off', 'Off', value === false ? 'off' : '') + '</select>'
  if (row.kind === 'list') return '<select id="pob-setting-value" name="value">' + option('', 'PoB2 default', value === undefined ? '' : undefined) +
    (row.choices ?? []).map((choice, index) => option(index, choice.label, choice.value === value ? index : undefined)).join('') + '</select>'
  if (row.kind === 'text') return '<textarea id="pob-setting-value" name="value" rows="3" maxlength="16384">' + e(value) + '</textarea>'
  return '<input id="pob-setting-value" name="value" type="number" step="' + (row.kind === 'float' ? 'any' : '1') +
    '" value="' + e(value) + '" placeholder="PoB2 default">'
}

export function settingEditor(report: PobReport) {
  const row = report.settings.find(option => option.key === pobView.setting)
  return row ? '<label class="field" for="pob-setting-value">' + e(row.label) + '</label>' + settingControl(row) +
    (row.tip ? '<p class="fine pob-tip">' + e(row.tip) + '</p>' : '') + '<div class="actions controls">' + submit('Compare option') + '</div>' : ''
}

function configuration(report: PobReport) {
  return setForm(report, 'config', 'Configuration set') + configQuick(report) +
    '<details class="pob-card pob-disclosure mt"' + (pobView.settingQuery || pobView.setting ? ' open' : '') + '>' +
    '<summary>' + icon('settings', 15) + '<span>All PoB2 configuration options · ' + report.settings.length + '</span></summary>' +
    '<form class="pob-scenario mt">' + hidden('kind', 'settings') +
    '<label class="field" for="pob-setting-search">Find an option</label><input id="pob-setting-search" type="search" placeholder="Enemy resistance, charges, buffs…" value="' +
    e(pobView.settingQuery) + '"><label class="field" for="pob-setting">Option</label><select id="pob-setting" name="setting" required>' +
    settingResults(report) + '</select><div id="pob-setting-editor">' + settingEditor(report) + '</div></form></details>' +
    '<details class="pob-card pob-disclosure mt"><summary>Imported settings · ' + Object.keys(report.config).length + '</summary><ul class="pob-list">' +
    Object.entries(report.config).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => '<li><span>' +
      e(report.settings.find(setting => setting.key === key)?.label ?? key) + '</span><b>' + e(value) + '</b></li>').join('') + '</ul></details>'
}

function readableStat(key: string) {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
}

function matchesCalcCategory(key: string, category: PobCalcCategory) {
  if (category === 'all') return true
  if (category === 'resistances') return /resist/i.test(key)
  if (category === 'damage') return /dps|damage|dot|bleed|ignite|poison|impale|shock|chill|freeze|electrocute|averagehit|totalhit|minhit|maxhit|penetration|exposure|cull|ailment/i.test(key)
  if (category === 'defence') return /ehp|armour|evasion|energyshield|block|ward|suppression|dodge|mitigation|maximumhittaken|effectivehealth|deflect|stunthreshold|^(?:life|mana|spirit)$/i.test(key)
  if (category === 'crit-speed') return /crit|speed|casttime|attacktime|rate|cooldown|duration|accuracy|hitchance|action|reload/i.test(key)
  if (category === 'recovery') return /regen|leech|recoup|recharge|recovery|gainon|flask|lifesteal|degen/i.test(key)
  if (category === 'attributes') return /^(?:req)?(?:str|dex|int)(?:$|[^a-z])|strength|dexterity|intelligence|attribute|devotion|omni|requirement/i.test(key)
  return true
}

export function calculationRows(report: PobReport) {
  const tokens = pobView.statQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const metrics = Object.entries(pobView.minion ? report.minion : report.calculations).sort(([a], [b]) => a.localeCompare(b))
  const matched = metrics.filter(([key]) =>
    matchesCalcCategory(key, pobView.calcCategory) &&
    tokens.every(token => readableStat(key).toLowerCase().includes(token)))
  return matched.length ? '<ul class="pob-list pob-calcs-list">' + matched.map(([key, value]) => '<li><span>' +
    e(readableStat(key)) + '</span><b>' + e(fmt(value)) + '</b></li>').join('') + '</ul>' :
    '<p class="muted">No matching calculations in this category.</p>'
}

function calculations(report: PobReport) {
  const source = Object.keys(pobView.minion ? report.minion : report.calculations)
  return '<section class="pob-card"><div class="pob-card-head"><h3>Engine output</h3>' +
    (Object.keys(report.minion).length ? '<div class="actions">' + action('Player', 'pob-calcs:player', 'shield', !pobView.minion) +
      action('Minion', 'pob-calcs:minion', 'bolt', pobView.minion) + '</div>' : '') + '</div>' +
    '<div class="quick-chips pob-calc-chips" role="group" aria-label="Calculation categories">' +
    calcCategories.map(([id, label]) => {
      const count = id === 'all' ? source.length : source.filter(key => matchesCalcCategory(key, id)).length
      const active = pobView.calcCategory === id
      return '<button type="button" data-action="pob-calc-cat:' + id + '" class="' + (active ? 'active' : '') +
        '" aria-pressed="' + active + '">' + e(label) + '<small>' + count + '</small></button>'
    }).join('') + '</div>' +
    '<label class="field" for="pob-stat-search">Find a statistic</label><input id="pob-stat-search" type="search" value="' + e(pobView.statQuery) +
    '" placeholder="Damage, hit chance, reservation…"><div id="pob-calculation-rows">' + calculationRows(report) + '</div></section>'
}

function formatPctDelta(before: number | undefined, after: number | undefined, suffix: string) {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before === after) return undefined
  const diff = after! - before!
  if (Math.abs(before!) > 0.0001) {
    const pct = (diff / Math.abs(before!)) * 100
    if (Math.abs(pct) < 0.05) return undefined
    return { positive: diff > 0, text: (pct > 0 ? '+' : '') + pct.toFixed(1) + '% ' + suffix }
  }
  return { positive: diff > 0, text: (diff > 0 ? '+' : '') + fmt(diff) + ' ' + suffix }
}

function scenarioVerdictBanner(report: PobReport) {
  const after = report.replacement ?? {}
  const before = report.comparison_base ?? report.stats
  const dpsKey = ['FullDPS', 'CombinedDPS', 'TotalDPS'].find(key =>
    Number.isFinite(after[key]) && Number.isFinite(before[key]) && Math.max(after[key], before[key]) > 0)
  const dpsDelta = dpsKey ? formatPctDelta(before[dpsKey], after[dpsKey], 'DPS') : undefined
  const ehpDelta = formatPctDelta(before.TotalEHP, after.TotalEHP, 'EHP')

  const resChanges = (['Fire', 'Cold', 'Lightning', 'Chaos'] as const).flatMap(el => {
    const b = before[el + 'Resist']
    const a = after[el + 'Resist']
    if (!Number.isFinite(b) || !Number.isFinite(a) || Math.round(a - b) === 0) return []
    const d = Math.round(a - b)
    return [{ el, delta: d, text: (d > 0 ? '+' : '') + d + '% ' + el }]
  })
  const resLoss = resChanges.some(row => row.delta < 0)

  const preShortfalls = report.pre_equip_shortfalls
    ? ([['Str', 'Str'], ['Dex', 'Dex'], ['Int', 'Int']] as const).flatMap(([key, label]) =>
      report.pre_equip_shortfalls?.[key] ? [report.pre_equip_shortfalls[key] + ' ' + label] : [])
    : []
  const postShortfalls = ([['Str', 'Str'], ['Dex', 'Dex'], ['Int', 'Int']] as const).flatMap(([key, label]) =>
    Number.isFinite(after[key]) && Number.isFinite(after['Req' + key]) && after[key] < after['Req' + key]
      ? [Math.ceil(after['Req' + key] - after[key]) + ' ' + label]
      : [])

  let tone = ''
  let headline = 'What-if impact'
  let glyph = 'pulse'
  if (preShortfalls.length || postShortfalls.length) {
    tone = 'is-danger'
    headline = preShortfalls.length ? 'Pre-equip attribute shortfall' : 'Attribute requirement shortfall'
    glyph = 'shield'
  } else if (dpsDelta && ehpDelta && dpsDelta.positive !== ehpDelta.positive) {
    tone = 'is-warn'
    headline = 'Damage vs survivability trade-off'
    glyph = 'bolt'
  } else if (resLoss && (dpsDelta?.positive || ehpDelta?.positive)) {
    tone = 'is-warn'
    headline = 'Upgrade with resistance loss'
    glyph = 'shield'
  } else if (dpsDelta?.positive || ehpDelta?.positive) {
    tone = 'is-good'
    headline = 'Net upgrade under current config'
    glyph = 'check'
  } else if (dpsDelta?.positive === false || ehpDelta?.positive === false || resLoss) {
    tone = 'is-danger'
    headline = 'Lowers build output or defences'
    glyph = 'close'
  }

  const pills = [
    dpsDelta ? '<span class="pill ' + (dpsDelta.positive ? 'is-good' : 'is-danger') + '">' + e(dpsDelta.text) + '</span>' : '',
    ehpDelta ? '<span class="pill ' + (ehpDelta.positive ? 'is-good' : 'is-danger') + '">' + e(ehpDelta.text) + '</span>' : '',
    ...resChanges.map(row => '<span class="pill ' + (row.delta > 0 ? 'is-good' : 'is-warn') + '">' + e(row.text + ' res') + '</span>'),
    ...preShortfalls.map(item => '<span class="pill is-danger">Needs +' + e(item) + ' before equipping</span>'),
    ...(!preShortfalls.length ? postShortfalls.map(item => '<span class="pill is-danger">Short ' + e(item) + '</span>') : []),
  ].filter(Boolean).join('')

  return '<div class="verdict-banner ' + tone + '">' + icon(glyph, 17) +
    '<div><strong>' + e(headline) + '</strong>' +
    (pills ? '<div class="pill-row pob-verdict-pills">' + pills + '</div>' :
      '<small>No change in headline DPS, EHP, or resistances. Check detailed stats below.</small>') +
    '</div></div>'
}

function scenarioResult() {
  const result = intel.scenario
  if (!result || result.id !== preferences.character) return ''
  const build = preferences.characters.find(row => row.id === result.id)
  const candidate = result.change.kind === 'gear' ? safeItem(result.change.item) : undefined
  return '<section class="pob-card pob-comparison-result" id="pob-what-if" aria-live="polite"><div class="pob-card-head"><h3 tabindex="-1">What-if result</h3>' +
    action('Clear preview', 'pob-clear', 'close') + '</div>' +
    scenarioVerdictBanner(result.data) +
    (candidate ? gearComparisonSummary(result.data, candidate) : '') + statRows(result.data, true) +
    (isPlannerReport(currentPobReport()) ? '<div class="actions mt"><button type="button" class="button primary" data-action="pob-apply"' + disabled() + '>' +
      icon('check', 16) + 'Apply to build</button><small class="muted">Undo with Ctrl+Z. Save keeps it.</small></div>' : '') +
    '<form id="pob-variant-form" class="pob-inline mt"><div><label class="field" for="pob-variant-name">Variant name</label>' +
    '<input id="pob-variant-name" name="name" maxlength="80" value="' + e(((build?.name ?? 'Build') + ' · Variant').slice(0, 80)) + '" required></div>' +
    submit('Save as a copy', 'plus') + '</form></section>'
}

function compareView() {
  const others = preferences.characters.filter(row => row.id !== preferences.character)
  const chosen = others.some(row => row.id === intel.compareBuildId) ? intel.compareBuildId : others[0]?.id ?? ''
  const compared = intel.compareBuild?.id === preferences.character ? intel.compareBuild : undefined
  return { others, chosen, busy: intel.characterBusy,
    compared: compared && { name: compared.name ?? others.find(row => row.id === compared.otherId)?.name ?? 'Other build', data: compared.data } }
}

function buildComparisonCard(report: PobReport) {
  const others = preferences.characters.filter(row => row.id !== preferences.character)
  if (!others.length) return ''
  const chosenId = others.some(row => row.id === intel.compareBuildId) ? intel.compareBuildId : others[0].id
  const currentName = preferences.characters.find(row => row.id === preferences.character)?.name ?? 'Current build'
  const compared = intel.compareBuild && intel.compareBuild.id === preferences.character && intel.compareBuild.otherId === chosenId
    ? intel.compareBuild : undefined
  const otherName = others.find(row => row.id === chosenId)?.name ?? 'Other build'
  const other = compared?.data
  return '<section class="pob-card mt"><div class="pob-card-head"><h3>Compare with another saved build</h3>' +
    (compared ? action('Clear comparison', 'pob-compare-build-clear', 'close') : '') + '</div>' +
    '<div class="pob-inline"><div><label class="field" for="pob-compare-build">Saved build</label><select id="pob-compare-build"' + disabled() + '>' +
    others.map(row => option(row.id, row.name, chosenId)).join('') + '</select></div>' +
    '<div class="actions"><button type="button" class="button primary" data-action="pob-compare-build"' + disabled() + '>' +
    icon('pulse', 16) + 'Compare builds</button></div></div>' +
    (other ? '<p class="muted comparison-caption mt">' + e(currentName + ' → ' + otherName) + ' · ' +
      e(['Lv. ' + other.level, other.class, other.ascendancy === 'None' ? '' : other.ascendancy].filter(Boolean).join(' · ')) + '</p>' +
      statRows({ ...other, comparison_base: report.stats, replacement: other.stats }, true) : '') + '</section>'
}

function reportContent(report: PobReport) {
  switch (pobView.tab) {
    case 'skills': return isPlannerReport(report) ? plannerSkillsTab(report, intel.characterBusy) : skillPanel(report)
    case 'gear': return isPlannerReport(report) ? plannerItemsTab(report, intel.characterBusy) : gearPanel(report)
    case 'tree': return isPlannerReport(report) ? plannerTreeTab(report, intel.characterBusy) : setForm(report, 'tree', 'Passive tree set') + passiveExplorer(report, intel.characterBusy)
    case 'config': return isPlannerReport(report) ? plannerConfigTab(report, intel.characterBusy) : configuration(report)
    case 'calculations': return isPlannerReport(report) ? plannerCalcsTab(intel.characterBusy) : calculations(report)
    case 'history': return isPlannerReport(report) ? historyPanel(report) : overviewPanel(report)
    case 'notes': return isPlannerReport(report) ? plannerNotesTab(intel.characterBusy) : overviewPanel(report)
    case 'compare': return isPlannerReport(report) ? plannerCompareTab(report, compareView()) : overviewPanel(report)
    default: return overviewPanel(report)
  }
}

export function buildIntelligence() {
  if (!desktop) return ''
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const report = currentPobReport()
  const planned = isPlannerReport(report) ? report : undefined
  const preview = intel.scenario?.id === preferences.character ? intel.scenario.data.replacement : undefined
  const workspace = report && !planned ? summary(report) + '<nav class="pob-tabs" aria-label="Build workspace">' + tabs.filter(([key]) => !plannerOnlyTabs.has(key)).map(([key, label, glyph]) =>
    '<button type="button" data-action="pob-tab:' + key + '"' + (pobView.tab === key ? ' aria-current="page"' : '') + '>' +
    icon(glyph, 16) + e(label) + '</button>').join('') + '</nav>' + scenarioResult() + reportContent(report) : ''
  if (planned) {
    return '<section class="pob-studio is-workstation ' + settingsClasses() + '" aria-label="Path of Building 2 workspace">' + workstationBar(planned) +
      '<p id="pob-engine-progress" class="planner-progress" role="status"' + (intel.characterBusy ? '' : ' hidden') + '><i></i>Calculating with Path of Building 2…</p>' +
      (intel.characterError ? '<p class="callout error planner-error" role="alert">' + e(intel.characterError) + '</p>' : '') +
      '<div class="planner-layout' + (plannerSettings.sidebar ? '' : ' is-collapsed') + '">' +
      (plannerSettings.sidebar ? statsSidebar(planned, preview, intel.characterBusy) :
        '<button type="button" class="planner-sidebar-open" data-action="planner-sidebar" title="Show statistics" aria-label="Show statistics">' +
        icon('pulse', 16) + '<span>Stats</span></button>') +
      '<div class="planner-main">' + tabList() + '<div class="planner-panel" id="pob-panel" role="tabpanel" aria-labelledby="pob-tab-' + pobView.tab + '">' +
      (pobView.tab === 'overview' ? summary(planned) : '') + scenarioResult() + reportContent(planned) + '</div></div></div></section>'
  }
  return '<section class="pob-studio ' + settingsClasses() + '" aria-label="Path of Building 2 workspace"><header class="pob-hero"><div class="eyebrow">Path of Building 2</div><h2>' +
    e(selected?.name ?? 'Your build library') + '</h2><p>' + (report ?
      e(['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')) :
      'Create a character or import a build to plan gear, skills and passives.') + '</p>' +
    (report ? '<span class="pob-version">PoB2 ' + e(report.engine) + ' · Tree ' + e(report.tree.replaceAll('_', '.')) + '</span>' : '') + '</header>' +
    library() + '<div class="pob-body">' +
    '<p id="pob-engine-progress" class="callout" role="status"' + (intel.characterBusy ? '' : ' hidden') + '>Calculating with Path of Building 2…</p>' +
    (intel.characterError ? '<p class="callout error" role="alert">' + e(intel.characterError) + '</p>' : '') +
    (report ? workspace :
      selected && !intel.characterBusy ? empty('build', 'Build data unavailable', 'Load the saved build to see its report.', action('Load selected build', 'pob-load', 'build')) : '') +
    '</div></section>'
}
