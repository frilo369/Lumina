import { intel, preferences, type PobGear, type PobGem, type PobReport, type PobSet, type PobSetting } from './intelligence'
import { account } from './account'
import { action, e, empty, icon, safeItem } from './ui'
import { gearComparisonSummary, statRows } from './intelligence-view'
import { passiveExplorer, resetPobTree } from './pob-tree'
import { activeSkillAssumesRequirementsMet, isEmptyBuildReport, pobDiagnostics, resistCap } from './pob-diagnostics'
import { state } from './state'
import { changeFromOriginal, detectImportFormat, formatSyncTime, headlineDps, importFormatLabel, isPlannerReport, metaDetail, planner, sourceLabel } from './planner/store'
import { plannerCalcsTab } from './planner/calcs'
import { plannerCompareTab } from './planner/compare'
import { plannerConfigTab } from './planner/config'
import { plannerItemsTab } from './planner/items'
import { notesDirty, notesState, plannerNotesTab } from './planner/notes'
import type { PlannerCharacter, PlannerMeta, PlannerReport } from './planner/api'
import { buildSignature, damageBreakdown, defensiveLayers, reportStat, skillLinksSummary } from './planner/overview-model'
import { statsSidebar, weaponSetToggle } from './planner/sidebar'
import { plannerSkillsTab } from './planner/skills'
import { gearVisual, gemVisual } from './planner/gear-art'
import { gemTipAttr } from './planner/hover-tooltip'
import { plannerTreeTab } from './planner/tree-canvas'
import { fmt, numberFormats, palettes, plannerSettings, settingsClasses, signedFmt, textSizes } from './planner/settings'

const tabs = [
  ['gear', 'Gear', 'sword', 'Gear, jewellery, flasks and charms'],
  ['overview', 'Overview', 'home', 'Overview'],
  ['tree', 'Tree', 'map', 'Passive tree'],
  ['skills', 'Skills', 'bolt', 'Skills and gems'],
  ['config', 'Config', 'settings', 'Configuration'],
  ['calculations', 'Calcs', 'pulse', 'Calculations and breakdowns'],
  ['notes', 'Notes', 'notes', 'Build notes'],
  ['compare', 'Compare', 'compare', 'Compare with another build'],
  ['history', 'History', 'history', 'Edit history and versions'],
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
  tab: 'gear' as typeof tabs[number][0],
  calcCategory: 'all' as PobCalcCategory,
  home: false,
  library: false,
  libraryQuery: '',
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
  pobView.home = false
  pobView.tab = 'gear'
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

function accountSyncCard(updateCurrent: boolean) {
  const { status, data, busy } = account
  const connected = Boolean(status?.scopes.length)
  const hasChars = Boolean(status?.scopes.includes('account:characters'))
  const chars = (data.characters?.data.characters ?? []).filter(row => !row.deleted)
  const chosen = chars.some(row => row.name === account.character) ? account.character : (chars[0]?.name ?? '')
  const off = intel.characterBusy || Boolean(busy) ? ' disabled' : ''
  const cta = updateCurrent ? 'Sync to open build' : 'Sync to Build Planner'
  if (connected && hasChars) {
    return '<section class="pob-card pob-sync-card"><div class="pob-card-head"><h3>' + icon('shield', 16) +
      '<span>GGG account sync</span></h3><button type="button" class="button" data-action="pob-sync-account-refresh"' + off + '>' +
      icon('refresh', 14) + 'Refresh</button></div>' +
      (chars.length
        ? '<label class="field" for="pob-sync-character">PoE2 character</label><select id="pob-sync-character"' + off + '>' +
          chars.map(row => option(row.name, [row.name, 'Lv. ' + row.level, row.class, row.league].filter(Boolean).join(' · '), chosen)).join('') +
          '</select><div class="actions controls">' +
          '<button type="button" class="button primary" data-action="pob-sync-account"' + off + '>' + icon('refresh', 15) + cta + '</button></div>'
        : '<p class="muted">No active PoE2 characters loaded yet. Click Refresh to check GGG.</p>') +
      (busy ? '<p class="fine" role="status">' + e(busy) + '</p>' : '') +
      (account.error ? '<p class="error" role="alert">' + e(account.error) + '</p>' : '') +
      '<p class="fine">Pulls equipped gear, weapon swap, jewels, passives, quest bonuses, and skills directly from GGG.</p></section>'
  }
  if (connected) {
    return '<section class="pob-card pob-sync-card"><div class="pob-card-head"><h3>' + icon('shield', 16) +
      '<span>GGG account sync</span></h3></div><p class="muted">Connected without character read permission. Reconnect with character access on the PoE2 Account page to sync directly.</p>' +
      '<div class="actions controls">' + action('Account page', 'pob-sync-open-account', 'shield') + '</div></section>'
  }
  if (status?.configured) {
    return '<section class="pob-card pob-sync-card"><div class="pob-card-head"><h3>' + icon('shield', 16) +
      '<span>GGG account sync</span></h3></div><p class="muted">Sign in once on the official Path of Exile website to pull your characters directly in one click.</p>' +
      (busy ? '<p class="fine" role="status">' + e(busy) + '</p>' : '') +
      (account.error ? '<p class="error" role="alert">' + e(account.error) + '</p>' : '') +
      '<div class="actions controls"><button type="button" class="button primary" data-action="pob-sync-account-connect"' + off + '>' +
      icon('shield', 15) + 'Connect GGG account</button>' + action('Account settings', 'pob-sync-open-account', 'settings') + '</div></section>'
  }
  return '<section class="pob-card pob-sync-card"><div class="pob-card-head"><h3>' + icon('shield', 16) +
    '<span>GGG account sync</span></h3></div><p class="muted">Direct GGG sign-in needs an approved Client ID, and GGG is currently pausing new OAuth app registrations. If you already have one, configure it in Account settings—or use Sync from Path of Building 2.</p>' +
    '<div class="actions controls">' + action('Configure Client ID', 'pob-sync-open-account', 'settings') + '</div></section>'
}

function pobFileSyncCard(updateCurrent: boolean) {
  const files = planner.pobFiles
  const off = intel.characterBusy ? ' disabled' : ''
  const btnLabel = updateCurrent ? 'Update from file' : 'Import'
  const list = planner.pobFilesBusy
    ? '<p class="fine" role="status">Looking in local Path of Building 2 folders…</p>'
    : planner.pobFilesError
      ? '<p class="error" role="alert">' + e(planner.pobFilesError) + '</p>'
      : files.length
        ? '<ul class="pob-sync-files">' + files.slice(0, 12).map(row => {
          const detail = [row.level ? 'Lv. ' + row.level : '', row.ascendancy && row.ascendancy !== 'None' ? row.ascendancy : row.class, formatSyncTime(row.modified)].filter(Boolean).join(' · ')
          return '<li><div><b>' + e(row.name) + '</b><small>' + e(detail || 'PoB2 build') + '</small></div>' +
            '<div class="actions"><span class="pill is-muted">' + (row.origin === 'bundled' ? 'Bundled PoB2' : 'PoB2') + '</span>' +
            '<button type="button" class="button accent" data-action="pob-import-file:' + e(encodeURIComponent(row.path)) + '"' + off + '>' +
            icon('import', 14) + btnLabel + '</button></div></li>'
        }).join('') + '</ul>' + (files.length > 12 ? '<p class="fine">Showing the 12 most recent builds. Use Open file for older builds.</p>' : '')
        : '<div class="pob-sync-steps"><p class="muted">No saved PoB2 builds found yet. You can sync your character in seconds using PoB2’s built-in GGG import:</p>' +
          '<ol class="fine"><li>Click <strong>Open bundled PoB2</strong> below and open <strong>Import/Export Build</strong>.</li>' +
          '<li>Authorize your PoE account in PoB2, import your character’s tree, gear, and skills, then save the build.</li>' +
          '<li>Click <strong>Refresh list</strong> here to sync that build into Lumina with one click.</li></ol></div>'
  return '<section class="pob-card pob-sync-card"><div class="pob-card-head"><h3>' + icon('build', 16) +
    '<span>Sync from Path of Building 2</span></h3><div class="actions">' +
    '<button type="button" class="button" data-action="pob-scan-pob"' + (planner.pobFilesBusy ? ' disabled' : '') + '>' + icon('refresh', 14) + 'Refresh list</button>' +
    '<button type="button" class="button" data-action="pob-editor"' + (pobView.editorBusy ? ' disabled' : '') + '>' + icon('external', 14) + 'Open bundled PoB2</button>' +
    '</div></div>' + list + '</section>'
}

/** The new-build and sync/import panel, shown under the library or the workstation bar. */
function libraryForms(selected: boolean) {
  if (pobView.newBuild) {
    return '<form class="pob-entry" id="pob-new-form"><div><label class="field" for="pob-new-class">Class</label>' +
      '<select id="pob-new-class" name="class">' + ['Witch', 'Sorceress', 'Ranger', 'Huntress', 'Monk', 'Mercenary', 'Warrior', 'Druid', 'Shadow', 'Duelist']
        .map(name => option(name, name, pobView.creation.class)).join('') + '</select></div><div><label class="field" for="pob-new-level">Level</label>' +
      '<input id="pob-new-level" name="level" type="number" min="1" max="100" value="' + e(pobView.creation.level) +
      '" required></div><div><label class="field" for="pob-new-name">Build name</label>' +
      '<input id="pob-new-name" name="name" maxlength="80" placeholder="Optional" value="' + e(pobView.creation.name) +
      '"></div><div class="actions">' + submit('Create build', 'plus') + '</div></form>'
  }
  if (!pobView.library && selected) return ''
  const currentMeta = planner.meta?.id === preferences.character ? planner.meta : planner.metas.find(row => row.id === preferences.character)
  const canUpdate = Boolean(selected && currentMeta)
  const updateCurrent = canUpdate && planner.syncMode === 'update'
  const formatHint = importFormatLabel(detectImportFormat(intel.importText))
  const modeBar = canUpdate
    ? '<div class="pob-sync-mode" role="group" aria-label="Import target">' +
      '<span class="pob-sync-mode-label">When syncing or importing:</span>' +
      '<div class="planner-segmented">' +
      '<button type="button" data-action="pob-sync-mode:new" aria-pressed="' + (!updateCurrent) + '">Import as new build</button>' +
      '<button type="button" data-action="pob-sync-mode:update" aria-pressed="' + updateCurrent + '">Update ' + e(currentMeta!.name) + '</button>' +
      '</div>' + (updateCurrent ? '<small class="fine">Saves a "Before sync" snapshot so you can compare or restore.</small>' : '') + '</div>'
    : ''
  const pasteCard = '<form id="pob-form" class="pob-card pob-sync-card pob-sync-paste">' +
    '<div class="pob-card-head"><h3>' + icon('import', 16) + '<span>Paste build or open file</span></h3>' +
    '<div class="actions"><button type="button" class="button" data-action="pob-paste-clipboard"' + disabled() + '>' + icon('copy', 14) + 'Paste clipboard</button>' +
    action('Open file', 'import-build', 'import') + '</div></div>' +
    '<label class="field" for="pob-text">Share code, pobb.in link, PoB2 XML, or GGG Character JSON</label>' +
    '<textarea id="pob-text" name="code" maxlength="2097152" rows="3" required placeholder="Paste a PoB2 code, https://pobb.in/..., PoB2 XML, or GGG character JSON">' +
    e(intel.importText) + '</textarea>' +
    (updateCurrent
      ? '<div class="pob-sync-paste-row"><p id="pob-format-hint" class="fine" role="status">' + e(formatHint || 'Supports PoB2 codes, pobb.in links, XML, and GGG character JSON.') + '</p>' +
        '<div class="actions">' + submit('Update current build', 'import') + '</div></div>'
      : '<div class="pob-sync-paste-row"><div><label class="field" for="pob-name">Build name</label><input id="pob-name" name="name" maxlength="80" placeholder="Optional" value="' + e(intel.importName) + '"></div>' +
        '<div class="actions">' + submit('Import build', 'import') + '</div></div>' +
        '<p id="pob-format-hint" class="fine" role="status">' + e(formatHint || 'Supports PoB2 codes, pobb.in links, XML, and GGG character JSON.') + '</p>') +
    '</form>'
  return '<div class="pob-sync-panel">' + modeBar +
    '<div class="pob-sync-grid">' + accountSyncCard(updateCurrent) + pobFileSyncCard(updateCurrent) + '</div>' +
    pasteCard + '</div>'
}

const round1 = (value: number) => Math.round(value * 10) / 10
const signed = (value: number, digits = 1) => (value > 0 ? '+' : '') + value.toFixed(digits)

/**
 * The character panel, as PoB2's top bar: level (typing one switches to a manual level, as in
 * PoB2), Auto level from passive points, class, ascendancy and loadouts.
 */
function characterPanel(report: PlannerReport, character: PlannerCharacter) {
  const off = disabled()
  const identity = ['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')
  const loadout = character.loadout
  const others = character.loadouts.filter(name => name !== loadout)
  const form = planner.loadoutForm && loadout ? '<form id="planner-loadout-form" class="planner-character-name-form">' +
    '<label class="field" for="planner-loadout-name">' + (planner.loadoutForm === 'copy' ? 'Name of the copy' : 'New name for ' + e(loadout)) + '</label><div>' +
    '<input id="planner-loadout-name" name="name" maxlength="100" required autocomplete="off" value="' +
    e(planner.loadoutForm === 'copy' ? (loadout + ' copy').slice(0, 100) : loadout) + '"' + off + '>' +
    '<button type="submit" class="button primary"' + off + '>' + (planner.loadoutForm === 'copy' ? 'Copy' : 'Rename') + '</button>' +
    '<button type="button" class="button" data-action="planner-loadout:cancel">Cancel</button></div></form>' : ''
  return '<details class="planner-menu planner-character" id="planner-character"' + (planner.character ? ' open' : '') + '>' +
    '<summary class="planner-bar-meta" title="Level, class, ascendancy and loadout">' +
    '<span class="planner-character-identity">' + e(identity) + '<span class="planner-menu-caret" aria-hidden="true">' + icon('chevron', 12) + '</span></span>' +
    '<small>' + (loadout && character.loadouts.length > 1 ? 'Loadout ' + e(loadout) + ' · ' : '') + 'PoB2 ' + e(report.engine) + ' · Tree ' +
    e(report.tree.replaceAll('_', '.')) + '</small></summary>' +
    '<div class="planner-menu-list is-left planner-character-panel" role="group" aria-label="Character">' +
    '<form id="planner-level-form" class="planner-character-level"><label class="field" for="planner-level">Character level</label><div>' +
    '<input id="planner-level" name="level" type="number" min="1" max="100" step="1" inputmode="numeric" required value="' + e(report.level) + '"' + off + '>' +
    '<button type="submit" class="button"' + off + '>Set level</button></div></form>' +
    '<label class="check-setting"><input type="checkbox" id="planner-level-auto"' + (character.auto ? ' checked' : '') + off + '><span>Level from passive points' +
    '<small>PoB2’s Auto level: the level follows the points you spend. Setting a level turns it off.</small></span></label>' +
    '<div class="planner-character-grid"><div><label class="field" for="planner-class">Class</label><select id="planner-class"' + off + '>' +
    character.classes.map(row => option(row.name, row.name, report.class)).join('') + '</select></div>' +
    '<div><label class="field" for="planner-ascendancy">Ascendancy</label><select id="planner-ascendancy"' + off + '>' +
    report.ascendancies.choices.map(row => option(row.id, row.name, report.ascendancies.active)).join('') + '</select></div></div>' +
    '<div class="planner-character-loadout"><label class="field" for="planner-loadout">Loadout</label><div class="planner-character-row">' +
    '<select id="planner-loadout"' + off + '>' + (loadout ? '' : '<option value="" selected disabled>Sets chosen separately</option>') +
    character.loadouts.map(name => option(name, name, loadout ?? '')).join('') + '</select>' +
    '<button type="button" class="button" data-action="planner-loadout:copy"' + (loadout ? off : ' disabled') + ' title="Copy the tree, gear, skill and config sets as a new loadout">' + icon('copy', 14) + 'Copy</button>' +
    '<button type="button" class="button planner-icon-button" data-action="planner-loadout:rename" aria-label="Rename loadout" title="Rename loadout"' + (loadout ? off : ' disabled') + '>' + icon('edit', 14) + '</button>' +
    '<button type="button" class="button planner-icon-button" data-action="planner-loadout:delete" aria-label="Delete loadout" title="' +
    (others.length && loadout ? 'Delete this loadout' : 'A build keeps at least one loadout') + '"' + (others.length && loadout ? off : ' disabled') + '>' + icon('trash', 14) + '</button></div>' +
    form + '<p class="fine">A loadout switches the passive tree, gear, skill and config sets that share its name, as in PoB2.</p></div></div></details>'
}

/** Compact workstation bar: build switcher, build menu, save state, points and edits. */
function workstationBar(report: PlannerReport) {
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const meta = planner.meta?.id === preferences.character ? planner.meta : planner.metas.find(row => row.id === preferences.character)
  const dirty = Boolean(meta?.dirty) || (notesState.build === preferences.character && notesDirty())
  const linkedSource = sourceLabel(meta?.source)
  const syncedTime = formatSyncTime(meta?.synced_at)
  const syncNotice = planner.syncNotice?.buildId === preferences.character ? planner.syncNotice : undefined
  const busy = intel.characterBusy ? ' disabled' : ''
  const undo = report.history.undo.at(-1)
  const redo = report.history.redo.at(-1)
  const changes = changeFromOriginal(report)
  const points = report.points
  const button = (label: string, glyph: string, name: string, enabled: boolean, title: string, primary: boolean | 'accent' = false) =>
    '<button type="button" class="button' + (primary === true ? ' primary' : primary === 'accent' ? ' accent' : '') + '" data-action="' + name + '" title="' + e(title) + '"' +
    (enabled && !busy ? '' : ' disabled') + '>' + (glyph ? icon(glyph, 15) : '') + e(label) + '</button>'
  const item = (label: string, glyph: string, name: string, enabled = true) =>
    '<button type="button" data-action="' + name + '"' + (enabled ? '' : ' disabled') + '>' + icon(glyph, 15) + e(label) + '</button>'
  const identity = ['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')
  return '<header class="planner-bar" aria-label="Build">' +
    '<button type="button" class="button planner-library-button accent" data-action="pob-home:open" title="Open Build Library — manage, switch, import, or create builds">' +
    icon('home', 17) + 'Builds' + (preferences.characters.length > 1 ? '<span class="planner-library-count">' + preferences.characters.length + '</span>' : '') + '</button>' +
    '<div class="planner-bar-build"><label class="sr-only" for="pob-character">Open build</label>' +
    '<select id="pob-character" class="planner-build-switch"' + disabled() + '>' +
    preferences.characters.map(row => {
      const entry = planner.metas.find(other => other.id === row.id)
      return option(row.id, row.name + (entry?.dirty ? ' •' : ''), preferences.character)
    }).join('') + '</select>' +
    (report.character ? characterPanel(report, report.character) :
      '<span class="planner-bar-meta">' + e(identity) + '<small>PoB2 ' + e(report.engine) + ' · Tree ' + e(report.tree.replaceAll('_', '.')) + '</small></span>') + '</div>' +
    '<div class="planner-bar-state" role="group" aria-label="Build state">' +
    '<span class="pill ' + (dirty ? 'is-warn' : 'is-good') + '" role="status">' + (dirty ? 'Unsaved draft' : 'Saved') + '</span>' +
    (points ? '<span class="planner-bar-points" title="Passive points used / available">' + e(points.used + ' / ' + points.available) + ' pts' +
      (points.ascendancy_max ? ' · ' + e(points.ascendancy + ' / ' + points.ascendancy_max) + ' asc' : '') + '</span>' : '') +
    (changes.length ? '<span class="pob-editbar-delta" aria-label="Change from the saved build">' + changes.map(row =>
      '<span class="pill ' + (row.after > row.before ? 'is-good' : 'is-danger') + '">' + e(row.label + ' ' +
        (row.percent !== undefined ? signed(row.percent) + '%' : signed(row.after - row.before, 0))) + '</span>').join('') + '</span>' : '') +
    (dirty ? '<button type="button" class="button planner-diff-btn" data-action="planner-compare-open-draft"' + busy +
      ' title="Compare your current draft against the last saved build">' + icon('compare', 14) + 'Compare draft</button>' : '') +
    '</div>' +
    '<div class="planner-bar-actions" role="group" aria-label="Build actions">' +
    button('Save', 'check', 'pob-save', dirty, 'Save this build (Ctrl+S)', true) +
    '<button type="button" class="button planner-icon-button" data-action="pob-undo" aria-label="Undo" aria-keyshortcuts="Control+Z" title="' + e(undo ? 'Undo ' + undo + ' (Ctrl+Z)' : 'Nothing to undo') + '"' +
    (undo && !busy ? '' : ' disabled') + '>' + icon('undo', 16) + '</button>' +
    '<button type="button" class="button planner-icon-button" data-action="pob-redo" aria-label="Redo" aria-keyshortcuts="Control+Shift+Z" title="' + e(redo ? 'Redo ' + redo + ' (Ctrl+Shift+Z)' : 'Nothing to redo') + '"' +
    (redo && !busy ? '' : ' disabled') + '>' + icon('redo', 16) + '</button>' +
    '<details class="planner-menu planner-build-options"><summary class="button" data-focus-key="pob-build-options" title="Build management, sharing and settings">' +
    icon('build', 15) + 'Build options<span class="planner-menu-caret">' + icon('chevron', 12) + '</span></summary>' +
    '<div class="planner-menu-list"><div class="planner-menu-group" role="group" aria-labelledby="planner-options-library">' +
    '<span id="planner-options-library" class="planner-menu-label">Library</span>' +
    item('New build', 'plus', 'pob-library:new', !busy) + item('Sync or import build', 'refresh', 'pob-library:import', !busy) +
    (meta?.source ? '<button type="button" data-action="pob-resync" title="' + e(linkedSource + (syncedTime ? ' · Last synced ' + syncedTime : '')) + '"' + busy + '>' +
      icon('refresh', 15) + 'Re-sync linked character</button>' : '') +
    (selected ? '<form id="pob-rename-form" class="planner-menu-rename"><label class="field" for="pob-rename-name">Build name</label><div>' +
      '<input id="pob-rename-name" name="name" maxlength="80" required value="' + e(selected.name) + '"' + busy + '>' +
      '<button type="submit" class="button"' + busy + '>Rename</button></div></form>' : '') +
    '</div><div class="planner-menu-group" role="group" aria-labelledby="planner-options-share">' +
    '<span id="planner-options-share" class="planner-menu-label">Share and edit</span>' +
    item('Copy share code', 'copy', 'pob-share', !busy) + item('Export XML', 'import', 'pob-export', !busy) +
    item('Duplicate build', 'copy', 'pob-duplicate', !busy) +
    item('Full PoB2 editor', 'external', 'pob-editor', !busy && !pobView.editorBusy) +
    item('Keyboard shortcuts', 'keyboard', 'planner-shortcuts') + '</div>' +
    (dirty || selected ? '<div class="planner-menu-group planner-menu-danger" role="group" aria-labelledby="planner-options-reset">' +
      '<span id="planner-options-reset" class="planner-menu-label">Discard or delete</span>' +
      (dirty ? '<button type="button" class="is-danger" data-action="pob-discard" title="Return to the last save"' + busy + '>' +
        icon('undo', 15) + 'Discard draft changes</button>' : '') +
      (selected ? '<button type="button" class="is-danger" data-action="pob-delete"' + busy + '>' +
        icon('trash', 15) + 'Delete build</button>' : '') + '</div>' : '') +
    '</div></details>' +
    '<button type="button" class="button planner-icon-button" data-action="planner-display" aria-expanded="' + planner.display +
    '"' + (planner.display ? ' aria-controls="planner-display-panel"' : '') + ' title="Display settings" aria-label="Display settings">' + icon('settings', 15) + '</button>' +
    '</div></header>' +
    '<p id="pob-editor-status" class="fine sr-only" role="status">' + e(pobView.editorStatus) + '</p>' +
    (pobView.newBuild || pobView.library ? '<div class="planner-bar-forms">' + libraryForms(true) + '</div>' : '') +
    (planner.display ? displaySettings() : '') +
    (syncNotice ? '<div class="callout pob-sync-banner mt" role="status"><span>' + e(syncNotice.text) + '</span><div class="actions">' +
      (syncNotice.previousVersion ? action('Compare with previous sync', 'pob-version-compare:' + syncNotice.previousVersion, 'compare') : '') +
      action('Dismiss', 'pob-sync-notice-clear', 'close') + '</div></div>' : '') +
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
  return '<section class="pob-card planner-display" id="planner-display-panel" aria-label="Display settings"><div class="pob-card-head"><h3>Display</h3>' +
    action('Close', 'planner-display', 'close') + '</div><div class="planner-display-grid">' +
    select('planner-number-format', 'Number format', numberFormats, plannerSettings.numberFormat) +
    select('planner-text-size', 'Text size', textSizes, plannerSettings.textSize) +
    select('planner-palette', 'Gain and loss colours', palettes, plannerSettings.palette) +
    '<label class="check-setting planner-display-check"><input type="checkbox" id="planner-performance"' + (plannerSettings.performance ? ' checked' : '') +
    '><span>Performance mode<small>Flat tree drawing, no animation</small></span></label></div></section>'
}

function historyPanel(report: PlannerReport) {
  const meta = planner.meta?.id === preferences.character ? planner.meta : undefined
  const steps = report.history.undo
  const time = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const changes = changeFromOriginal(report)
  return '<section class="pob-card"><div class="pob-card-head"><h3>Edit history</h3><small>' + steps.length + (steps.length === 1 ? ' step' : ' steps') +
    ' this session</small></div>' +
    (steps.length || report.history.redo.length ? '<ol class="pob-history-list">' +
      steps.map((label, index) => {
        const isCurrent = index === steps.length - 1
        const undoSteps = isCurrent ? 1 : steps.length - 1 - index
        const tip = isCurrent ? 'Undo this step' : 'Revert ' + undoSteps + ' step' + (undoSteps === 1 ? '' : 's') + ' back to this point'
        return '<li' + (isCurrent ? ' class="is-current"' : '') + '><button type="button" class="link-button" data-action="planner-undo-to:' + undoSteps + '" title="' + e(tip) + '">' + e(label) + '</button></li>'
      }).join('') +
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
      (version.dps ? ' · ' + e(fmt(round1(version.dps))) + ' DPS' : '') +
      (version.life ? ' · ' + e(fmt(version.life)) + ' Life' : '') +
      (version.es ? ' · ' + e(fmt(version.es)) + ' ES' : '') +
      (version.ehp ? ' · ' + e(fmt(version.ehp)) + ' EHP' : '') + '</small></div>' +
      '<div class="actions" role="group" aria-label="' + e('Actions for ' + version.label) + '">' +
      [['Compare', 'compare', 'compare'], ['Restore', 'restore', 'refresh'], ['Delete version', 'delete', 'trash']].map(([label, intent, glyph]) =>
        '<button type="button" class="button' + (intent === 'delete' ? ' is-danger' : '') +
        '" data-action="pob-version-' + intent + ':' + e(version.id) + '"' + disabled() + '>' + icon(glyph, 15) + e(label) + '</button>').join('') +
      '</div></li>').join('') + '</ul>' : '<p class="muted">A version keeps a copy of the build as it is now, including unsaved changes.</p>') + '</section>'
}

function statTile(label: string, value: number | undefined, glyph: string, detail = '', tone = '', detailHtml = '') {
  return '<div class="pob-stat' + (tone ? ' ' + tone : '') + '"><span>' + icon(glyph, 16) + e(label) + '</span><strong>' +
    (value === undefined || !Number.isFinite(value) ? '—' : e(fmt(value))) + '</strong>' +
    (detailHtml ? '<small class="pob-stat-detail">' + detailHtml + '</small>' : detail ? '<small>' + e(detail) + '</small>' : '') + '</div>'
}

function primaryDps(stats: Record<string, number>) {
  if (Number.isFinite(stats.FullDPS) && stats.FullDPS > 0) return { label: 'Full DPS (all Full DPS groups)', value: stats.FullDPS }
  if (Number.isFinite(stats.CombinedDPS)) return { label: 'Main skill DPS', value: stats.CombinedDPS }
  return { label: 'Main skill DPS', value: stats.TotalDPS }
}

function overviewGem(name: string, gem?: PobGem, showName = false) {
  const query = gem?.resolved === false
    ? { name } : gem ? { group: gem.group, index: gem.index } : { name }
  return '<span class="pob-overview-gem" role="img" tabindex="0" aria-label="' + e(name) + '" data-gem-tip="' + e(gemTipAttr(query)) + '">' +
    gemVisual(name, Boolean(gem?.support), 'sm', { lineage: gem?.lineage, color: gem?.color }) +
    (showName ? '<span>' + e(name) + '</span>' : '') + '</span>'
}

function summary(report: PobReport) {
  const stats = report.stats
  const skill = report.skill_groups.find(group => group.active)
  const dps = primaryDps(stats)
  const mainGem = report.gems.find(gem => gem.group === skill?.id && !gem.support && gem.name === skill.name)
  const skillDetailHtml = skill ? overviewGem(skill.name, mainGem, true) : ''
  return '<div class="pob-metrics" aria-label="Build hero vitals">' +
    statTile(dps.label, dps.value, 'bolt', skill?.name ?? 'Active skill', 'is-featured', skillDetailHtml) +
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
    const cap = Math.round(resistCap(key => report.stats[key] ?? report.calculations?.[key], name))
    const rawOver = report.stats[name + 'ResistOverCap'] ?? report.calculations?.[name + 'ResistOverCap'] ?? 0
    const over = Number.isFinite(rawOver) ? Math.round(rawOver) : 0
    if (!Number.isFinite(val)) {
      return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-dot dot-' + key + '"></i>' +
        e(name) + '</span><span class="pob-gauge-vals"><b>Unknown</b><small>/ ' + cap + '%</small></span>' +
        '<span class="pill is-muted">Unknown</span></div><div class="progress-bar pob-gauge-bar"><span class="progress-fill" style="width:0%"></span></div></div>'
    }
    const rounded = Math.round(val)
    const gap = Math.round(cap - val)
    let tone: 'is-good' | 'is-warn' | 'is-danger' = 'is-good'
    let badge = over > 0 ? 'Capped (+' + over + ' over)' : 'Capped'
    if (val >= cap) {
      cappedCount++
    } else if (name === 'Chaos') {
      if (val >= 0) {
        tone = 'is-warn'
        badge = 'Below cap (-' + gap + '%)'
      } else {
        tone = 'is-danger'
        badge = 'Negative (' + rounded + '%)'
      }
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
        e(key.toUpperCase()) + '</i>' + e(name) + '</span><span class="pob-gauge-vals"><b>Unknown</b></span>' +
        '<span class="pill is-muted">Unknown</span></div><div class="progress-bar pob-gauge-bar"><span class="progress-fill" style="width:0%"></span></div></div>'
    }
    const required = Number.isFinite(req) && req > 0 ? Math.round(req) : 0
    const current = Math.floor(cur)
    const diff = current - required
    const short = required > 0 && diff < 0
    if (short) shortfalls++
    const tone = short ? 'is-danger' : 'is-good'
    const badge = short ? 'Short ' + fmt(Math.abs(diff)) : required > 0 ? '+' + fmt(diff) + ' spare' : 'No req'
    const pct = required > 0 ? Math.max(0, Math.min(100, (cur / required) * 100)) : (cur > 0 ? 100 : 0)
    return '<div class="pob-gauge-row"><div class="pob-gauge-head"><span class="pob-gauge-label"><i class="pob-attr-tag tag-' + cls + '">' +
      e(key.toUpperCase()) + '</i>' + e(name) + '</span><span class="pob-gauge-vals"><b>' + e(fmt(current)) +
      '</b>' + (required > 0 ? '<small>/ ' + e(fmt(required)) + ' req</small>' : '') + '</span>' +
      '<span class="pill ' + tone + '">' + e(badge) + '</span></div>' +
      '<div class="progress-bar pob-gauge-bar"><span class="progress-fill ' + tone + '" style="width:' + pct.toFixed(1) + '%"></span></div></div>'
  }).join('')
  const headerPill = shortfalls === 0
    ? '<span class="pill is-good">All met</span>'
    : '<span class="pill is-danger">' + shortfalls + (shortfalls === 1 ? ' shortfall' : ' shortfalls') + '</span>'
  return '<section class="pob-card"><div class="pob-card-head"><h3>Attribute readiness</h3>' + headerPill + '</div>' +
    '<div class="pob-gauge-list">' + rows + '</div></section>'
}

function maxHitSummaryData(report: PobReport) {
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
  return { types, minVal, showWeakest, weakestNames }
}

function maxHitDetails(report: PobReport) {
  const { types, minVal, showWeakest, weakestNames } = maxHitSummaryData(report)
  const summaryNote = weakestNames.length
    ? '<span class="pill is-danger">Weakest: ' + e(weakestNames.join(' / ')) + (minVal !== undefined ? ' · ' + e(fmt(Math.round(minVal))) : '') + '</span>'
    : '<span class="muted">Single-hit damage thresholds</span>'
  return '<details class="pob-card pob-overview-details mt" data-details-key="overview-max-hit">' +
    '<summary class="pob-overview-summary"><span><strong>Max hit survivability</strong><small>Physical, elemental, and Chaos single-hit limits</small></span>' +
    '<span class="pob-overview-summary-meta">' + summaryNote + icon('chevron', 14) + '</span></summary>' +
    '<div class="pob-maxhit-grid">' + types.map(([key, label, tone]) => {
      const value = report.stats[key]
      const isWeakest = showWeakest && Number.isFinite(value) && value === minVal
      return '<div class="pob-maxhit-card' + (isWeakest ? ' is-weakest' : '') + '">' +
        '<span class="pob-maxhit-label"><i class="pob-dot dot-' + tone + '"></i>' + e(label) + '</span>' +
        '<strong>' + (Number.isFinite(value) ? e(fmt(Math.round(value))) : '—') + '</strong>' +
        (isWeakest ? '<span class="pill is-danger">Weakest link</span>' : '<small>Max hit taken</small>') +
        '</div>'
    }).join('') + '</div></details>'
}

function diagnosticsBanner(report: PobReport) {
  const issues = pobDiagnostics(report)
  if (!issues.length) {
    return '<div class="verdict-banner is-good" role="status">' + icon('shield', 16) +
      '<div><strong>Needs your attention: Nothing blocking</strong><p>Resistances, Spirit, accuracy, gem rules, attributes, and core equipment look healthy (from current PoB2 calculations).</p></div></div>'
  }
  const urgent = issues.filter(row => row.tone === 'is-danger').length
  const warnings = issues.filter(row => row.tone === 'is-warn').length
  const summaryParts = [
    urgent ? urgent + ' urgent' : '',
    warnings ? warnings + (warnings === 1 ? ' check' : ' checks') : '',
  ].filter(Boolean).join(' · ')
  return '<section class="pob-card pob-diag-card" aria-label="Needs your attention">' +
    '<div class="pob-card-head"><h3>Needs your attention</h3>' +
    '<span class="pill ' + (urgent ? 'is-danger' : 'is-warn') + '">' + e(summaryParts) + '</span></div>' +
    '<ul class="pob-diag-list">' + issues.map((issue, idx) =>
      '<li class="pob-diag-row ' + issue.tone + '">' +
      '<div class="pob-diag-copy"><div class="pob-diag-title">' +
      icon(issue.tone === 'is-danger' ? 'bolt' : 'shield', 15) +
      '<strong>' + e(issue.title) + '</strong></div>' +
      '<p>' + e(issue.detail) + '</p></div>' +
      (issue.action ? '<button type="button" class="button pob-btn-compact" data-action="pob-diag-jump:' + idx + '">' +
        e(issue.action.label) + icon('arrow', 13) + '</button>' : '') +
      '</li>'
    ).join('') + '</ul></section>'
}

function overviewContextStrip(report: PobReport) {
  const planned = isPlannerReport(report) ? report : undefined
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const buildName = selected?.name ?? 'Current build'
  const identity = ['Lv ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')
  const loadout = planned?.character?.loadout
  const setSwitch = planned ? weaponSetToggle(planned, intel.characterBusy) : ''
  return '<section class="pob-card pob-overview-context" aria-label="Build and weapon set">' +
    '<div class="pob-overview-context-copy">' +
    '<div class="pob-overview-title-row"><h3>' + e(buildName) + '</h3>' +
    '<span class="pill is-muted">' + e(identity) + '</span>' +
    (loadout ? '<span class="pill is-accent" title="Active loadout">Loadout · ' + e(loadout) + '</span>' : '') +
    '</div>' +
    '<small class="muted">PoB2 ' + e(report.engine) + ' · Passive tree ' + e(report.tree.replaceAll('_', '.')) + '</small>' +
    '</div>' +
    '<div class="pob-overview-context-actions">' + setSwitch +
    '<button type="button" class="button pob-btn-compact pob-overview-ninja" data-action="planner-poeninja" title="Open poe.ninja builds">' +
    icon('external', 13) + 'poe.ninja</button>' + action('Build Library', 'pob-home:open', 'home') + '</div></section>'
}

const damageTone = { Physical: 'phys', Fire: 'fire', Cold: 'cold', Lightning: 'lightning', Chaos: 'chaos' } as const
const damageLabel = { Physical: 'Phys', Fire: 'Fire', Cold: 'Cold', Lightning: 'Light', Chaos: 'Chaos' } as const

function overviewDamageComposition(report: PobReport) {
  const { segments, hitDps, dotDps } = damageBreakdown(report)
  if (!segments.length && dotDps === undefined) return ''
  let cumulativePct = 0
  const composition = segments.length ? '<div class="pob-overview-damage-bar" aria-hidden="true">' + segments.map(segment =>
    '<span class="is-' + damageTone[segment.type] + '" style="width:' + segment.pct + '%"></span>'
  ).join('') + '</div><div class="pob-overview-damage-legend">' + segments.map(segment => {
    const previous = Math.round(cumulativePct)
    cumulativePct += segment.pct
    const pct = Math.round(cumulativePct) - previous
    const label = pct === 0 ? '<1%' : pct + '%'
    return '<span class="is-' + damageTone[segment.type] + '" title="' + e(segment.type + ' · ' + fmt(segment.value) + ' average damage') +
      '" aria-label="' + e(segment.type + ' ' + label) + '"><i aria-hidden="true"></i>' + e(damageLabel[segment.type] + ' ' + label) + '</span>'
  }).join('') + '</div>' : ''
  // CombinedDPS can include damage over time, so keep PoB2's label if TotalDPS is missing.
  const hitLabel = reportStat(report, 'TotalDPS') === undefined ? 'Combined DPS' : 'Hit DPS'
  return '<div class="pob-overview-damage-mix" data-no-poe-terms>' +
    (segments.length ? '<div role="group" aria-label="Damage composition">' + composition + '</div>' : '') +
    (dotDps === undefined ? '' : '<div class="pob-overview-damage-split" aria-label="Main skill damage per second">' +
      (hitDps === undefined ? '' : '<span>' + hitLabel + ' <b>' + e(fmt(hitDps)) + '</b></span>') +
      '<span>DoT DPS <b>' + e(fmt(dotDps)) + '</b></span></div>') + '</div>'
}

function overviewDamageCard(report: PobReport) {
  const planned = isPlannerReport(report)
  const activeGroup = report.skill_groups.find(group => group.active)
  const linkedGems = report.gems.filter(gem => gem.group === activeGroup?.id && gem.enabled)
  const mainGem = linkedGems.find(gem => !gem.support && gem.name === activeGroup?.name) ?? linkedGems.find(gem => !gem.support)
  const dps = primaryDps(report.stats)
  const hasActiveSkill = Boolean(activeGroup)
  const dpsText = hasActiveSkill && Number.isFinite(dps.value) ? fmt(dps.value) : '—'
  const assumesReqsMet = hasActiveSkill && activeSkillAssumesRequirementsMet(report)
  const stat = (key: string) => reportStat(report, key)
  const speed = stat('Speed')
  const hitChance = stat('HitChance')
  // PoB2's sidebar "Crit Chance": before the accuracy check, as the sidebar shows it.
  const critChance = stat('PreEffectiveCritChance') ?? stat('CritChance')
  const spiritTotal = report.stats.Spirit
  const spiritFree = stat('SpiritUnreserved')
  const vitals: { label: string; value: string }[] = [
    { label: 'Action rate', value: !hasActiveSkill ? '—' : speed !== undefined ? fmt(speed, 2) + '/s' : 'Unknown' },
    { label: 'Hit chance', value: !hasActiveSkill ? '—' : hitChance !== undefined ? Math.round(hitChance) + '%' : 'Unknown' },
    { label: 'Crit chance', value: !hasActiveSkill ? '—' : critChance !== undefined ? fmt(critChance) + '%' : 'Unknown' },
    {
      label: 'Spirit',
      value: Number.isFinite(spiritTotal)
        ? (spiritFree !== undefined ? fmt(Math.round(spiritFree)) + ' free / ' + fmt(Math.round(spiritTotal)) : fmt(Math.round(spiritTotal)))
        : 'Unknown',
    },
  ]
  const skillControl = planned && report.skill_groups.length > 0
    ? '<label class="sr-only" for="overview-main-skill">Main damage skill</label>' +
      '<select id="overview-main-skill" class="pob-overview-skill-select"' + disabled() + '>' +
      report.skill_groups.map(group => {
        const label = (group.label && group.label !== group.name ? group.label + ' (' + group.name + ')' : group.name) +
          (group.slot ? ' · ' + (group.slot.includes('Set 3') ? 'Set III' : group.slot.includes('Swap') ? 'Set II' : 'Set I') : '')
        return option(group.id, label, activeGroup?.id ?? '')
      }).join('') + '</select>'
    : '<strong>' + e(activeGroup ? activeGroup.name : 'No active skill yet') + '</strong>'
  const supportList = linkedGems.filter(gem => gem.support).slice(0, 5)
  return '<section class="pob-card pob-overview-driver" aria-label="Primary damage skill">' +
    '<div class="pob-card-head"><div><h3>Damage driver</h3><small class="muted">Skill calculating headline DPS</small></div>' +
    '<button type="button" class="button pob-btn-compact" data-action="pob-tab:skills">' + icon('bolt', 14) + 'Edit skills</button></div>' +
    '<div class="pob-overview-driver-body">' +
    '<div class="pob-overview-skill-col">' +
    '<div class="pob-overview-skill-pick">' + (activeGroup ? overviewGem(mainGem?.name ?? activeGroup.name, mainGem) : icon('bolt', 20)) +
    '<div>' + skillControl +
    (supportList.length ? '<div class="pob-overview-links" aria-label="Enabled supports">' + supportList.map(gem => overviewGem(gem.name, gem, true)).join('') + '</div>' :
      activeGroup?.disable_reason ? '<small class="pob-text-danger">' + e(activeGroup.disable_reason) + '</small>' :
        '<small class="muted">' + (hasActiveSkill ? 'No enabled supports' : 'Add a skill group in Skills to calculate DPS.') + '</small>') +
    '</div></div></div>' +
    '<div class="pob-overview-dps-col">' +
    '<span class="pob-overview-dps-label">' + e(dps.label) + '</span>' +
    '<div class="pob-overview-dps-row"><strong>' + e(dpsText) + '</strong>' +
    (assumesReqsMet ? '<span class="pill is-warn" title="One or more enabled gems in this skill fall short of attribute, level, or Spirit requirements. PoB2 calculates this DPS assuming requirements are met.">Assumes requirements met</span>' : '') +
    '</div>' +
    (hasActiveSkill && dps.label.startsWith('Full DPS') && Number.isFinite(report.stats.CombinedDPS) && report.stats.CombinedDPS > 0 && Math.abs(report.stats.CombinedDPS - dps.value) > 0.5
      ? '<small class="muted">Main skill alone: ' + e(fmt(report.stats.CombinedDPS)) + '</small>'
      : '') +
    '</div></div>' +
    overviewDamageComposition(report) +
    '<div class="pob-overview-mini-vitals">' + vitals.map(v =>
      '<div><span>' + e(v.label) + '</span><b>' + e(v.value) + '</b></div>'
    ).join('') + '</div></section>'
}

function overviewSkillsStrip(report: PobReport) {
  const groups = skillLinksSummary(report)
  if (groups.length < 2 && !groups.some(group => group.supports.length || group.spirit > 0)) return ''
  const gemOrb = (gem: PobGem) => gemVisual(gem.name, Boolean(gem.support), 'sm', { lineage: gem.lineage, color: gem.color })
  return '<section class="pob-card pob-overview-skills"><div class="pob-card-head"><h3>Active skills &amp; reservations</h3></div>' +
    '<ul class="pob-overview-skill-grid">' + groups.map(group => {
      const { mainGem, supports } = group
      const tooltip = mainGem && mainGem.resolved !== false
        ? { group: mainGem.group, index: mainGem.index } : { name: mainGem?.name ?? group.name }
      return '<li><button type="button" class="pob-overview-skill-card" data-action="pob-tab:skills" data-gem-tip="' + e(gemTipAttr(tooltip)) + '">' +
        (mainGem ? gemOrb(mainGem) : gemVisual(group.name, false, 'sm')) +
        '<span class="pob-overview-skill-info"><strong>' + e(group.name) + '</strong>' +
        (group.label && group.label !== group.name ? '<small>' + e(group.label) + '</small>' : '') +
        '<span class="pob-overview-skill-badges">' +
        (group.active ? '<span class="pill is-accent">Main</span>' : '') +
        (group.fullDps ? '<span class="pill is-muted">Full DPS</span>' : '') +
        (group.spirit > 0 ? '<span class="pill is-muted">' + e(fmt(group.spirit)) + ' Spirit</span>' : '') +
        '</span>' + (supports.length ? '<span class="pob-overview-support-count"><small>' + supports.length +
          (supports.length === 1 ? ' support' : ' supports') + '</small><span class="pob-overview-support-orbs" aria-hidden="true">' +
          supports.map(gemOrb).join('') + '</span></span>' : '') + '</span></button></li>'
    }).join('') + '</ul></section>'
}

function overviewSignatureCard(report: PobReport) {
  const signature = buildSignature(report)
  const passiveChips = (nodes: typeof signature.keystones) => nodes.map(node =>
    '<button type="button" class="pob-overview-signature-chip" data-action="planner-tree-focus:' + node.id + '">' + e(node.name) + '</button>'
  ).join('')
  const groups = [
    ['Keystones', passiveChips(signature.keystones)],
    ['Anointed / granted', passiveChips(signature.granted)],
    ['Ascendancy', passiveChips(signature.ascendancy)],
    ['Equipped uniques', signature.uniques.map(item => {
      const slot = e(encodeURIComponent(item.slot))
      return '<button type="button" class="pob-overview-signature-chip is-unique" data-action="planner-gear-focus:' + slot +
        '" data-item-tip="equipped:' + slot + '" aria-label="' + e(item.slot + ' · ' + (item.name || item.base)) + '">' +
        e(item.name || item.base) + '</button>'
    }).join('')],
  ]
  const chips = groups.filter(([, items]) => items).map(([label, items]) =>
    '<div class="pob-overview-signature-group"><small>' + e(label) + '</small>' + items + '</div>'
  ).join('')
  return chips ? '<section class="pob-card pob-overview-signature"><div class="pob-card-head"><h3>Build signature</h3></div>' +
    '<div class="pob-overview-signature-groups">' + chips + '</div></section>' : ''
}

function overviewGear(report: PobReport) {
  if (!report.equipment.length) return ''
  return '<section class="pob-card"><div class="pob-card-head"><h3>Equipped gear</h3>' +
    '<button type="button" class="button pob-btn-compact" data-action="pob-tab:gear">' + icon('sword', 14) + 'Open Gear</button></div>' +
    '<ul class="pob-overview-gear">' + report.equipment.map(item => '<li tabindex="0" data-item-tip="equipped:' +
      e(encodeURIComponent(item.slot)) + '" aria-label="' + e(item.slot + ' · ' + item.name) + '">' +
      gearVisual({ ...item, type: item.base }, item.slot, 'sm') +
      '<span><small>' + e(item.slot) + '</small><b>' + e(item.name || item.base) + '</b></span></li>').join('') + '</ul></section>'
}

function overviewDefensiveLayers(report: PobReport) {
  const layers = defensiveLayers(report)
  const metric = (label: string, value: number | undefined, unit = '') => value === undefined ? '' :
    '<span>' + e(label) + ' <b>' + e(fmt(value) + unit) + '</b></span>'
  const tiles = [
    ['Armour / PDR', metric('Armour', layers.armour) + metric('PDR', layers.physicalReduction, '%')],
    ['Evasion / Evade', metric('Evasion', layers.evasion) + metric('Evade', layers.evadeChance, '%')],
    ['Block', metric('Chance', layers.blockChance, '%')],
    ['Recovery', metric('Life', layers.lifeRecovery, '/s') + metric('ES', layers.esRecovery, '/s') +
      metric('ES recharge', layers.esRecharge, '/s') + metric('Mana', layers.manaRecovery, '/s')],
    ['Move speed', layers.movementSpeed === undefined ? '' : '<span><b>' + e(signedFmt(layers.movementSpeed, 1)) + '%</b></span>'],
  ].filter(([, values]) => values)
  return tiles.length ? '<div class="pob-overview-layer-strip" role="group" aria-label="Mitigation &amp; Recovery">' + tiles.map(([label, values]) =>
    '<div class="pob-overview-layer"><strong>' + e(label) + '</strong><div>' + values + '</div></div>'
  ).join('') + '</div>' : ''
}

function overviewDefenseSection(report: PobReport) {
  const s = report.stats
  const poolTiles = [
    ['Effective Hit Pool', s.TotalEHP, 'shield'],
    ['Life', s.Life, 'pulse'],
    ['Energy Shield', s.EnergyShield, 'flask'],
    ['Mana', s.Mana, 'coins'],
  ] as const
  const poolHtml = '<div class="pob-overview-pools">' + poolTiles.map(([label, val, glyph]) =>
    '<div class="pob-overview-pool-tile"><span>' + icon(glyph, 14) + e(label) + '</span><strong>' +
    (Number.isFinite(val) ? e(fmt(Math.round(val))) : '—') + '</strong></div>'
  ).join('') + '</div>'
  return '<section class="pob-card pob-overview-defenses" aria-label="Defences and resources">' +
    '<div class="pob-card-head"><h3>Defences & resources</h3><button type="button" class="button pob-btn-compact" data-action="pob-tab:calculations">' + icon('pulse', 14) + 'Open Calcs</button></div>' +
    poolHtml +
    overviewDefensiveLayers(report) +
    '<div class="pob-readiness-grid mt">' + resistanceGauges(report) + attributeGauges(report) + '</div>' +
    maxHitDetails(report) +
    '<details class="pob-card pob-overview-details mt" data-details-key="overview-all-stats">' +
    '<summary class="pob-overview-summary"><span><strong>All character statistics</strong><small>Full offence, mitigation, speed, and recovery sheet</small></span>' +
    '<span class="pob-overview-summary-meta"><span class="muted">Secondary breakdown</span>' + icon('chevron', 14) + '</span></summary>' +
    '<div class="mt">' + statRows(report) + '</div></details>' +
    '</section>'
}

function overviewPanel(report: PobReport) {
  if (isEmptyBuildReport(report)) {
    const emptyGuide = '<section class="pob-card pob-overview-empty" aria-label="Getting started">' +
      '<div class="pob-card-head"><h3>Start planning your ' + e(report.class) + '</h3>' +
      '<span class="pill is-muted">Empty character</span></div>' +
      '<p class="muted">This character has no equipped gear, skills, or allocated passives yet. Add your main skill or gear to unlock live DPS and defense checks.</p>' +
      '<div class="actions controls">' +
      '<button type="button" class="button primary" data-action="pob-tab:skills">' + icon('bolt', 15) + 'Add skills</button>' +
      '<button type="button" class="button" data-action="pob-tab:gear">' + icon('sword', 15) + 'Equip gear</button>' +
      '<button type="button" class="button" data-action="pob-tab:tree">' + icon('map', 15) + 'Open passive tree</button>' +
      '<button type="button" class="button" data-action="pob-library:import">' + icon('import', 15) + 'Import build</button>' +
      '</div></section>'
    return '<div class="pob-overview-stack">' +
      overviewContextStrip(report) +
      emptyGuide +
      overviewDefenseSection(report) +
      '</div>'
  }
  return '<div class="pob-overview-stack">' +
    overviewContextStrip(report) +
    overviewDamageCard(report) +
    overviewSkillsStrip(report) +
    overviewSignatureCard(report) +
    overviewDefenseSection(report) +
    diagnosticsBanner(report) +
    overviewGear(report) +
    (isPlannerReport(report) ? '' : buildComparisonCard(report)) +
    '</div>'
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
          ? '<div class="pob-gem-pills">' + gems.map((entry, idx) => {
            const showLv = !entry.support && typeof entry.level === 'number' && entry.level > 0 && (entry.can_level !== false || entry.from_item || entry.from_tree || entry.level > 1)
            const showQ = !entry.support && typeof entry.quality === 'number' && entry.quality > 0 && entry.can_quality !== false
            return '<div class="pob-gem-chip' + (idx === 0 ? ' is-lead' : '') + (!entry.enabled ? ' is-off' : '') + '">' +
              '<span class="pob-gem-name">' + e(entry.name) + '</span>' +
              '<span class="pob-gem-meta">' +
              (showLv ? '<span class="pill is-muted">Lv ' + e(entry.level) + '</span>' : '') +
              (entry.support && entry.tier ? '<span class="pill is-muted">Tier ' + e(entry.tier) + '</span>' : '') +
              (showQ ? '<span class="pill is-accent">' + e(entry.quality) + '% Q</span>' : '') +
              (!entry.enabled ? '<span class="pill is-danger">Off</span>' : '') + '</span></div>'
          }).join('') + '</div>'
          : '<p class="fine">No gems socketed in this group.</p>') +
        '</section>'
    }).join('') + '</div>'
    : '<section class="pob-card"><p class="muted">No skill groups imported yet. Add a skill gem below to start calculating DPS.</p></section>'
  const canLevelEdit = gem ? !gem.support && gem.can_level !== false : true
  const canQualEdit = gem ? !gem.support && gem.can_quality !== false : true
  const editGemForm = gem
    ? '<details class="pob-card pob-disclosure"><summary>' + icon('settings', 15) + '<span>Edit gem' + (canLevelEdit ? ' level, quality,' : '') + ' or toggle</span></summary>' +
      '<form class="pob-scenario mt">' + hidden('kind', 'gem') +
      '<label class="field" for="scenario-gem">Gem</label><select id="scenario-gem" name="gem">' +
      report.gems.map(row => option(row.group + ':' + row.index, row.name + ' · Group ' + row.group, gem.group + ':' + gem.index)).join('') +
      '</select><div class="pob-inline mt">' +
      (canLevelEdit ? '<div><label class="field" for="scenario-level">Level</label><input id="scenario-level" name="level" type="number" min="1" max="40" value="' + e(draft?.level ?? gem.level ?? 1) + '" required></div>' : hidden('level', String(gem.level ?? 1))) +
      (canQualEdit ? '<div><label class="field" for="scenario-quality">Quality %</label><input id="scenario-quality" name="quality" type="number" min="0" max="100" value="' + e(draft?.quality ?? gem.quality ?? 0) + '" required></div>' : hidden('quality', '0')) +
      '<label class="toggle-field"><input id="pob-gem-enabled" name="enabled" type="checkbox"' +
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
    '<div class="pob-gear-slot-title"' + (item ? ' tabindex="0" data-item-tip="equipped:' + e(encodeURIComponent(slot)) + '" aria-label="' + e(slot + ' · ' + title) + '"' : '') +
    '><b class="' + (item ? 'pob-rarity-' + rarity : 'muted') + '">' + e(title) + '</b>' +
    (subtitle ? '<small class="pob-slot-base">' + e(subtitle) + '</small>' : '') + badges + '</div>' +
    (item?.text ? '<details class="pob-gear-mods"><summary>Inspect item</summary><div class="actions controls">' +
      '<button type="button" class="button overlay-mini-btn" data-action="pob-copy-gear:' + e(encodeURIComponent(slot)) + '">' + icon('copy', 12) + 'Copy text</button>' +
      '<button type="button" class="button overlay-mini-btn" data-action="pob-gear-baseline:' + e(encodeURIComponent(slot)) + '">' + icon('pin', 12) + 'Save as overlay baseline</button>' +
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
    return [{ el, delta: d, text: (d > 0 ? '+' : '') + d + (Math.abs(d) === 1 ? ' percentage point ' : ' percentage points ') + el }]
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

export function compareView() {
  const current = preferences.characters.find(row => row.id === preferences.character)
  const meta = planner.meta?.id === preferences.character ? planner.meta : planner.metas.find(row => row.id === preferences.character)
  const others = preferences.characters.filter(row => row.id !== preferences.character)
  const chosen = others.some(row => row.id === intel.compareBuildId) ? intel.compareBuildId : others[0]?.id ?? ''
  const compared = intel.compareBuild?.id === preferences.character ? intel.compareBuild : undefined
  return {
    currentName: current?.name ?? meta?.name ?? 'This build',
    currentDirty: Boolean(meta?.dirty),
    versions: meta?.versions ?? [],
    others,
    chosen,
    busy: intel.characterBusy,
    compared: compared && {
      kind: compared.kind ?? (compared.otherId === '' ? 'code' : 'saved-build'),
      name: compared.name ?? others.find(row => row.id === compared.otherId)?.name ?? 'Other build',
      data: compared.data,
    },
  }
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
    case 'notes': return isPlannerReport(report) ? plannerNotesTab(intel.characterBusy, report, preferences.character) : overviewPanel(report)
    case 'compare': return isPlannerReport(report) ? plannerCompareTab(report, compareView()) : overviewPanel(report)
    default: return overviewPanel(report)
  }
}

export function plannerBarHtml(report: PlannerReport) {
  return workstationBar(report)
}

export function plannerErrorHtml() {
  return intel.characterError ? '<p class="callout error planner-error" role="alert">' + e(intel.characterError) + '</p>' : ''
}

export function plannerSidebarHtml(report: PlannerReport) {
  const preview = intel.scenario?.id === preferences.character ? intel.scenario.data.replacement : undefined
  return plannerSettings.sidebar
    ? statsSidebar(report, preview, intel.characterBusy)
    : '<button type="button" class="planner-sidebar-open" data-action="planner-sidebar" title="Show statistics" aria-label="Show statistics">' +
      icon('pulse', 16) + '<span>Stats</span></button>'
}

export function plannerTabsHtml() {
  return tabList()
}

export function plannerPanelHtml(report: PlannerReport) {
  return scenarioResult() + reportContent(report)
}

function libraryRecoveryHtml() {
  const blocks: string[] = []
  if (planner.listError) {
    blocks.push(
      '<article class="callout error mt" role="alert"><strong>Could not read local build library</strong>' +
      '<p class="fine mt">' + e(planner.listError) + '</p>' +
      '<div class="actions mt">' + action('Retry library scan', 'pob-retry-library', 'refresh') + '</div></article>',
    )
  }
  if (planner.issues.length) {
    const rows = planner.issues.map(issue => {
      const hintParts = [
        (issue.ascendancy_hint && issue.ascendancy_hint !== 'None' ? issue.ascendancy_hint : issue.class_hint),
        issue.level_hint ? 'Lv. ' + issue.level_hint : '',
        issue.version_count ? issue.version_count + (issue.version_count === 1 ? ' saved version' : ' saved versions') : '',
      ].filter(Boolean).join(' · ')
      const buttons = [
        issue.kind === 'damaged_meta' && issue.has_current_xml
          ? '<button type="button" class="button primary" data-action="pob-recover-meta:' + e(issue.id) + '"' + disabled() + '>' + icon('refresh', 14) + 'Recover build</button>'
          : '',
        issue.kind === 'corrupt_draft' && issue.has_current_xml
          ? '<button type="button" class="button primary" data-action="pob-quarantine-draft:' + e(issue.id) + '"' + disabled() + '>' + icon('refresh', 14) + 'Quarantine bad draft &amp; open saved</button>'
          : '',
        issue.has_current_xml
          ? '<button type="button" class="button" data-action="pob-export-saved:' + e(issue.id) + '"' + disabled() + '>' + icon('import', 14) + 'Export saved XML</button>'
          : '',
      ].filter(Boolean).join('')
      return '<div class="recovery-issue"><div><strong>' + e(issue.name_hint) + '</strong>' +
        (hintParts ? ' <span class="fine">(' + e(hintParts) + ')</span>' : '') +
        '<p class="fine">' + e(issue.message) + '</p></div><div class="actions">' + buttons + '</div></div>'
    }).join('')
    blocks.push(
      '<section class="pob-card mt" aria-label="Build recovery"><div class="pob-card-head"><h3>' + icon('shield', 16) +
      '<span>Build recovery (' + planner.issues.length + ')</span></h3></div>' + rows + '</section>',
    )
  }
  return blocks.join('')
}

const libraryClassIcons: Record<string, string> = {
  Druid: 'map', Duelist: 'sword', Huntress: 'crosshair', Mercenary: 'crosshair', Monk: 'bolt',
  Ranger: 'target', Shadow: 'crosshair', Sorceress: 'bolt', Warrior: 'sword', Witch: 'book',
}

function libraryBuildIdentity(meta: PlannerMeta | undefined, report: PlannerReport | undefined) {
  const className = report?.class ?? meta?.class
  const ascendancy = report?.ascendancy ?? meta?.ascendancy
  const level = report?.level ?? meta?.level
  const skill = report?.skill_groups.find(group => group.id === report.main_group)?.name || meta?.skill
  return [level ? 'Level ' + level : '', className, ascendancy === 'None' ? '' : ascendancy, skill].filter(Boolean).join(' · ')
}

function libraryBuildCard(
  build: { id: string; name: string }, meta: PlannerMeta | undefined, report: PlannerReport | undefined,
) {
  const active = build.id === preferences.character
  const dirty = meta?.dirty || (active && notesState.build === build.id && notesDirty())
  const className = report?.class ?? meta?.class
  const identity = libraryBuildIdentity(meta, report)
  const stats: [string, number | undefined][] = report
    ? [['DPS', headlineDps(report.stats)], ['Life', report.stats.Life], ['ES', report.stats.EnergyShield], ['EHP', report.stats.TotalEHP]]
    : [['DPS', meta?.dps], ['Life', meta?.life], ['ES', meta?.es], ['EHP', meta?.ehp]]
  const statsHtml = stats.filter(([, value]) => Number.isFinite(value)).map(([label, value]) =>
    '<div><dt>' + label + '</dt><dd>' + e(fmt(value)) + '</dd></div>').join('')
  const id = e(build.id)
  const openLabel = dirty ? 'Resume' : 'Open'
  const savedExport = dirty && !report ? 'Uses the last saved build. Open this build to export its draft.' : ''
  const cardButton = (label: string, command: string, glyph: string, style = '', title = '') =>
    '<button type="button" class="button' + style + '" data-action="' + command + ':' + id + '" aria-label="' + e(label + ' ' + build.name) + '"' +
    (title ? ' title="' + e(title) + '"' : '') + disabled() + '>' + (glyph ? icon(glyph, 15) : '') + label + '</button>'
  return '<article class="pob-library-card' + (active ? ' is-active' : '') + '" aria-labelledby="pob-library-name-' + id + '">' +
    '<header class="pob-library-card-head"><span class="pob-library-emblem">' + icon(libraryClassIcons[className ?? ''] ?? 'build', 21) + '</span><div>' +
    '<h4 id="pob-library-name-' + id + '" data-no-poe-terms>' + e(build.name) + '</h4>' +
    '<p class="fine">' + e(identity || 'PoB2 build') + '</p></div></header>' +
    (active || dirty ? '<div class="pob-library-badges">' +
      (active ? '<span class="pill is-accent">Active</span>' : '') +
      (dirty ? '<span class="pill is-warn">Unsaved draft</span>' : '') + '</div>' : '') +
    (statsHtml ? '<dl class="pob-library-stats" aria-label="' + (report ? 'Current build stats' : 'Last saved stats') + '">' + statsHtml + '</dl>' : '') +
    '<div class="pob-library-card-actions">' + cardButton(openLabel, 'pob-open-build', 'arrow', active ? ' primary' : '') +
    cardButton('Duplicate', 'pob-duplicate', 'copy') +
    cardButton('Share code', 'pob-share', 'copy', '', savedExport) +
    cardButton('Export XML', 'pob-export', 'import', '', savedExport) + '</div>' +
    '<details class="pob-library-manage" data-details-key="pob-manage-' + id + '"><summary data-focus-key="pob-manage-' + id + '">Manage</summary>' +
    '<form class="pob-library-rename" data-pob-rename-id="' + id + '"><label class="field" for="pob-rename-' + id + '">Build name</label>' +
    '<input id="pob-rename-' + id + '" name="name" maxlength="80" required value="' + e(build.name) + '"' + disabled() + '>' +
    '<div class="pob-library-card-actions"><button type="submit" class="button" data-focus-key="pob-rename-submit-' + id + '"' + disabled() + '>Rename</button>' +
    cardButton('Delete', 'pob-delete-id', 'trash', ' is-danger') + '</div></form></details></article>'
}

function libraryHome(report: PobReport | undefined, planned: PlannerReport | undefined) {
  const builds = preferences.characters
  const selected = builds.find(row => row.id === preferences.character)
  const metas = new Map(planner.metas.map(meta => [meta.id, meta]))
  if (planner.meta) metas.set(planner.meta.id, planner.meta)
  const query = builds.length > 1 ? pobView.libraryQuery.trim().toLowerCase().split(/\s+/) : []
  const reportFor = (id: string) => id === preferences.character ? planned : undefined
  const shown = builds.filter(build => {
    const keywords = (build.name + ' ' + libraryBuildIdentity(metas.get(build.id), reportFor(build.id))).toLowerCase()
    return query.every(term => keywords.includes(term))
  })
  const showImport = !pobView.newBuild && (pobView.library || !builds.length)
  const showForms = showImport || pobView.newBuild
  const title = !planned && selected ? selected.name : 'Build Library'
  const blocked = selected && !report && !intel.characterBusy && intel.characterError
  return '<section class="pob-studio pob-library-home ' + settingsClasses() + '" aria-labelledby="pob-library-title">' +
    '<header class="pob-hero pob-library-hero"><div class="eyebrow">PATH OF BUILDING 2</div>' +
    '<h2 id="pob-library-title" tabindex="-1" data-no-poe-terms>' + e(title) + '</h2>' +
    '<p>Pick up a draft, organize your builds, or start a new plan.</p><div class="pob-library-toolbar">' +
    (planned ? '<span data-no-poe-terms>' + action('← Back to ' + (selected?.name ?? 'current build'), 'pob-home:close', '', true) + '</span>' : '') +
    '<button type="button" class="button accent" data-action="pob-library:new" aria-expanded="' + pobView.newBuild + '">' +
    icon('plus', 16) + 'New build</button>' +
    '<button type="button" class="button" data-action="pob-library:import" aria-expanded="' + showImport + '">' +
    icon('refresh', 16) + 'Sync &amp; import</button>' +
    '<button type="button" class="button" data-action="pob-editor"' + (pobView.editorBusy ? ' disabled' : '') + '>' +
    icon('external', 16) + 'Full PoB2 editor</button></div>' +
    '<p id="pob-editor-status" class="fine" role="status">' + e(pobView.editorStatus) + '</p>' +
    '<p id="pob-engine-progress" class="callout" role="status"' + (intel.characterBusy ? '' : ' hidden') + '>Calculating with Path of Building 2…</p>' +
    (intel.characterError ? '<p class="callout error" role="alert">' + e(intel.characterError) + '</p>' : '') +
    '</header>' +
    '<div class="pob-library-workspace' + (showForms ? ' has-forms' : '') + '">' +
    '<section class="pob-library-saved" aria-labelledby="pob-library-saved-title" data-scroll-key="pob-library-saved">' +
    '<h3 id="pob-library-saved-title">Your saved builds</h3>' +
    libraryRecoveryHtml() +
    (blocked && !planner.issues.some(issue => issue.id === selected.id && issue.has_current_xml)
      ? '<div class="actions mt">' + action('Export saved XML', 'pob-export-saved:' + selected.id, 'import') + '</div>' : '') +
    '<div class="pob-library-filters">' +
      (builds.length > 1 ? '<div><label class="field" for="pob-library-search">Search builds</label>' +
        '<input id="pob-library-search" type="search" placeholder="Name, class, or skill" value="' + e(pobView.libraryQuery) + '"></div>' : '') +
      '<div><label class="field" for="pob-character">Quick switch</label><select id="pob-character"' + (builds.length ? disabled() : ' disabled') + '>' +
      option('', 'Choose a build', preferences.character) + builds.map(build => {
        const meta = metas.get(build.id)
        const detail = meta ? metaDetail(meta) : ''
        return option(build.id, build.name + (detail ? ' — ' + detail : '') + (meta?.dirty ? ' · unsaved' : ''), preferences.character)
      }).join('') + '</select></div></div>' +
    (shown.length ? '<div class="pob-library-grid">' + shown.map(build =>
      libraryBuildCard(build, metas.get(build.id), reportFor(build.id))).join('') + '</div>'
      : builds.length ? '<p class="callout" role="status">No builds match your search.</p>'
        : planner.listed && !intel.characterBusy && !planner.listError
          ? empty('build', 'No saved builds yet', 'Create a build or import one from Path of Building 2.') : '') +
    '</section>' +
    (showForms ? '<aside class="pob-library-forms" aria-labelledby="pob-library-forms-title" data-scroll-key="pob-library-forms">' +
      '<h3 id="pob-library-forms-title" tabindex="-1">' + (pobView.newBuild ? 'New build' : 'Add, sync &amp; import') + '</h3>' +
      libraryForms(Boolean(selected)) + '</aside>' : '') + '</div>' +
    (report && !planned ? '<div class="pob-body">' + summary(report) +
      '<nav class="pob-tabs" aria-label="Build workspace">' + tabs.filter(([key]) => !plannerOnlyTabs.has(key)).map(([key, label, glyph]) =>
        '<button type="button" data-action="pob-tab:' + key + '"' + (pobView.tab === key ? ' aria-current="page"' : '') + '>' +
        icon(glyph, 16) + e(label) + '</button>').join('') + '</nav>' + scenarioResult() + reportContent(report) + '</div>' : '') +
    '</section>'
}

export function buildIntelligence() {
  const report = currentPobReport()
  const planned = isPlannerReport(report) ? report : undefined
  if (pobView.home || !planned) return libraryHome(report, planned)
  return '<section class="pob-studio is-workstation ' + settingsClasses() + '" aria-label="Path of Building 2 workspace">' +
    '<div id="planner-bar-wrap">' + plannerBarHtml(planned) + '</div>' +
    '<p id="pob-engine-progress" class="planner-progress" role="status" hidden><i></i>Calculating with Path of Building 2…</p>' +
    '<div id="planner-error-slot">' + plannerErrorHtml() + '</div>' +
    '<div class="planner-layout' + (plannerSettings.sidebar ? '' : ' is-collapsed') + '">' +
    '<div id="planner-sidebar-wrap">' + plannerSidebarHtml(planned) + '</div>' +
    '<div class="planner-main"><div id="planner-tabs-wrap">' + plannerTabsHtml() + '</div>' +
    '<div class="planner-panel" id="pob-panel" data-scroll-key="pob-panel-' + e(pobView.tab) + '" data-tab="' + e(pobView.tab) + '" role="tabpanel" aria-labelledby="pob-tab-' + pobView.tab + '">' +
    plannerPanelHtml(planned) + '</div></div></div></section>'
}
