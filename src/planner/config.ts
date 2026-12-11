import type { PobSetting } from '../intelligence'
import { e, icon } from '../ui'
import type { PlannerReport } from './api'
import { configQuickControls, configRows, configSections, configState, isNumberSetting, settingChanged, settingText } from './config-model'

const sectionParam = (name: string) => encodeURIComponent(name)

function control(row: PobSetting, id: string, busy: boolean) {
  const attrs = ' id="' + id + '" class="planner-config-input" data-key="' + e(row.key) + '"' + (busy ? ' disabled' : '')
  if (row.kind === 'check') return '<input type="checkbox"' + attrs + (row.value ?? row.default ? ' checked' : '') + '>'
  if (row.kind === 'list') {
    const current = row.value ?? row.default
    return '<select' + attrs + '>' + (row.choices ?? []).map(choice => '<option value="' + e(JSON.stringify(choice.value)) + '"' +
      (choice.value === current ? ' selected' : '') + '>' + e(choice.label) + '</option>').join('') + '</select>'
  }
  if (row.kind === 'text') {
    return '<textarea' + attrs + ' rows="6" spellcheck="false" placeholder="One modifier per line, as PoB2 reads item text">' + e(row.value ?? '') + '</textarea>'
  }
  if (isNumberSetting(row)) {
    const hint = row.placeholder ?? row.default
    return '<input type="number" inputmode="decimal"' + attrs + ' step="' + (row.kind === 'float' ? 'any' : '1') + '"' +
      (row.kind === 'integer' ? '' : ' min="' + (row.kind === 'count' ? 1 : 0) + '"') +
      ' value="' + e(row.value ?? '') + '" placeholder="' + e(hint ?? '') + '">'
  }
  return '<span class="muted">' + e(settingText(row, row.value)) + '</span>'
}

function optionRow(row: PobSetting, index: number, busy: boolean) {
  const id = 'planner-cfg-' + index
  const changed = settingChanged(row)
  const wide = row.kind === 'text'
  return '<div class="planner-config-row' + (changed ? ' is-changed' : '') + (wide ? ' is-wide' : '') + '">' +
    '<label for="' + id + '">' + e(row.label) + (changed ? '<small>Default: ' + e(settingText(row, row.placeholder ?? row.default)) + '</small>' : '') + '</label>' +
    '<div class="planner-config-control">' + control(row, id, busy) +
    (changed ? '<button type="button" class="icon-button" data-action="planner-config-reset:' + e(encodeURIComponent(row.key)) + '" title="Reset to PoB2’s default"' +
      (busy ? ' disabled' : '') + ' aria-label="Reset ' + e(row.label) + '">' + icon('refresh', 14) + '</button>' : '') + '</div>' +
    (row.tip ? '<details class="planner-config-tip" data-details-key="planner-cfg-tip-' + e(row.key) + '"><summary>About this option</summary><p>' + e(row.tip) + '</p></details>' : '') + '</div>'
}

/** Option rows, grouped under their PoB2 section; redrawn alone while the player searches. */
export function configRowsHtml(report: PlannerReport, busy: boolean) {
  const rows = configRows(report.settings, configState)
  if (!rows.length) {
    return '<p class="muted planner-config-empty">' + (configState.changedOnly ? 'No changed options' + (configState.query ? ' match that search.' : ' here; PoB2 uses its defaults.') :
      'No options match that search.') + '</p>'
  }
  let html = '', section = ''
  rows.forEach((row) => {
    if (row.section !== section) {
      if (section) html += '</section>'
      section = row.section
      html += '<section class="planner-config-section"><h4>' + e(section) + '</h4>'
    }
    html += optionRow(row, report.settings.indexOf(row), busy)
  })
  return html + '</section>'
}

function configPresets(settings: PobSetting[], busy: boolean) {
  const { boss, toggles } = configQuickControls(settings)
  if (!boss && !toggles.length) return ''
  const chip = (key: string, value: string, label: string, active: boolean) =>
    '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="planner-config-quick:' + e(key + ':' + value) + '" aria-pressed="' + active + '"' +
    (busy ? ' disabled' : '') + '>' + e(label) + '</button>'
  return '<div class="planner-config-presets">' +
    (boss ? '<div class="quick-chips" role="group" aria-label="Enemy preset"><span>Enemy</span>' +
      boss.choices.map(choice => chip(boss.key, String(choice.value), choice.label, choice.value === boss.active)).join('') + '</div>' : '') +
    (toggles.length ? '<div class="quick-chips" role="group" aria-label="Combat toggles"><span>Combat</span>' +
      toggles.map(row => chip(row.key, 'toggle', row.label, row.active)).join('') + '</div>' : '') + '</div>'
}

/** PoB2's Configuration tab: every option the current build shows, edited live as undoable steps. */
export function plannerConfigTab(report: PlannerReport, busy: boolean) {
  const sections = configSections(report.settings)
  const changed = sections.reduce((sum, row) => sum + row.changed, 0)
  if (configState.section && !sections.some(row => row.name === configState.section)) configState.section = ''
  const sets = report.sets.config
  const navButton = (name: string, label: string, count: number, edits: number) =>
    '<button type="button" data-action="planner-config-section:' + e(sectionParam(name)) + '" aria-pressed="' + (configState.section === name) + '">' +
    '<span>' + e(label) + '</span><small>' + (edits ? '<b>' + edits + '</b> / ' : '') + count + '</small></button>'
  return '<div class="planner-config">' +
    '<nav class="planner-config-nav" data-scroll-key="planner-config-nav" aria-label="Configuration sections">' + navButton('', 'All options', report.settings.length, changed) +
    sections.map(row => navButton(row.name, row.name, row.count, row.changed)).join('') + '</nav>' +
    '<div class="planner-config-main" data-scroll-key="planner-config-main"><div class="planner-config-bar" role="toolbar" aria-label="Configuration tools">' +
    (sets.choices.length > 1 ? '<label class="planner-config-set"><span>Config set</span><select id="planner-config-set"' + (busy ? ' disabled' : '') + '>' +
      sets.choices.map(row => '<option value="' + row.id + '"' + (row.id === sets.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select></label>' : '') +
    '<input type="search" id="planner-config-search" value="' + e(configState.query) + '" placeholder="Filter options… (charges, boss, shock)" aria-label="Filter options">' +
    '<button type="button" class="button" data-action="planner-config-changed" aria-pressed="' + configState.changedOnly + '">' + icon('edit', 15) +
    'Changed only' + (changed ? ' · ' + changed : '') + '</button>' +
    (report.settings.some(row => row.key === 'customMods') ? '<button type="button" class="button pob-btn-compact" data-action="planner-config-custom" title="Jump to Custom Modifiers input">' + icon('edit', 13) + 'Custom modifiers</button>' : '') +
    (changed ? '<button type="button" class="button pob-btn-compact" data-action="planner-config-reset-all" title="Reset every changed option to PoB2’s default"' + (busy ? ' disabled' : '') + '>' + icon('refresh', 14) + 'Reset all</button>' : '') + '</div>' +
    '<p class="muted planner-config-note">Options PoB2 hides for this build stay hidden here. Changes recalculate at once and can be undone.</p>' +
    configPresets(report.settings, busy) +
    '<div id="planner-config-rows">' + configRowsHtml(report, busy) + '</div></div></div>'
}
