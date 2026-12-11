import { e, icon } from '../ui'
import type { Breakdown, BreakdownSection, CalcRow, CalcSection, CalcsData } from './api'
import { calcsCache, calcsState, cellDelta, filterSections, groupKey, groupOpen, hasDeltas, localNumbers, rowCount } from './calcs-model'
import { fmt } from './settings'

const n = (text: string | number | undefined) => localNumbers(String(text ?? ''))
const pathParam = (path: string) => encodeURIComponent(path)
const quickStats = [
  ['CombinedDPS', 'Skill DPS'], ['Life', 'Life'], ['TotalEHP', 'Effective hit pool'],
  ['HitChance', 'Hit chance'], ['CritChance', 'Crit chance'], ['EffectiveMovementSpeedMod', 'Movement speed'],
] as const

function delta(path: string | undefined, text: string) {
  const change = cellDelta(path, text)
  if (change === undefined) return ''
  const up = change > 0
  return '<i class="calc-delta ' + (up ? 'is-up' : 'is-down') + '" title="' + (up ? 'Higher' : 'Lower') + ' than the baseline">' +
    (up ? '▲' : '▼') + e(fmt(Math.abs(change))) + '</i>'
}

function cellHtml(cell: CalcRow['cells'][number], label: string | undefined) {
  const style = cell.colour ? ' style="--cell:' + e(cell.colour) + '"' : ''
  const text = n(cell.text)
  if (!cell.path) return '<td' + style + '>' + e(text) + '</td>'
  const open = calcsState.open && 'path' in calcsState.open.target && calcsState.open.target.path === cell.path
  if (!cell.breakdown) return '<td' + style + '><span>' + e(text) + '</span>' + delta(cell.path, cell.text) + '</td>'
  return '<td' + style + '><button type="button" class="calc-cell" data-action="planner-calc-cell:' + e(pathParam(cell.path)) + '" aria-pressed="' + Boolean(open) + '"' +
    ' title="Show how PoB2 calculates ' + e(label ?? 'this value') + '">' + e(text || '—') + '</button>' + delta(cell.path, cell.text) + '</td>'
}

function rowHtml(row: CalcRow) {
  if (row.header) {
    return '<tr class="calc-header"><th scope="col"></th>' + row.cells.map(cell =>
      '<th scope="col"' + (cell.colour ? ' style="--cell:' + e(cell.colour) + '"' : '') + '>' + e(cell.text.replace(/:$/, '')) + '</th>').join('') + '</tr>'
  }
  return '<tr' + (row.colour ? ' style="--row:' + e(row.colour) + '"' : '') + '><th scope="row">' + e(row.label ?? '') + '</th>' +
    row.cells.map(cell => cellHtml(cell, row.label)).join('') + '</tr>'
}

function sectionHtml(section: CalcSection, searching: boolean) {
  const wide = section.width > 1 || section.groups.some(group => group.rows.some(row => row.cells.length >= 5))
  return '<section class="calc-section' + (wide ? ' is-wide' : '') + '" style="--calc:' + e(section.colour ?? '#c8c8c8') + '" data-calc="' + e(section.id) + '">' +
    section.groups.map(group => {
      const open = searching || groupOpen(section, group)
      const key = groupKey(section, group)
      const id = 'calc-' + key.replace(/[^A-Za-z0-9]+/g, '-')
      return '<div class="calc-group"><h4><button type="button" class="calc-group-toggle" data-action="planner-calc-group:' + e(encodeURIComponent(key)) + '"' +
        ' aria-expanded="' + open + '" aria-controls="' + e(id) + '">' + icon('chevron', 13) + '<span>' + e(group.label) + '</span>' +
        (group.extra ? '<small>' + e(n(group.extra)) + '</small>' : '') + '</button></h4>' +
        '<div class="calc-group-body" id="' + e(id) + '" data-scroll-key="calc-group-' + e(group.label) + '"' + (open ? '' : ' hidden') + '><table class="calc-table"><tbody>' +
        group.rows.map(rowHtml).join('') + '</tbody></table></div></div>'
    }).join('') + '</section>'
}

/** The sections grid; redrawn alone while the player searches. */
export function calcsGridHtml(data: CalcsData) {
  const sections = filterSections(data.sections, calcsState.query)
  if (!sections.length) return '<p class="muted calc-empty">No calculations match that search.</p>'
  const searching = Boolean(calcsState.query.trim())
  return (searching ? '<p class="fine calc-count" role="status">' + rowCount(sections) + ' matching rows</p>' : '') +
    sections.map(section => sectionHtml(section, searching)).join('')
}

function breakdownSection(section: BreakdownSection) {
  if (section.type === 'text') return '<ol class="calc-lines">' + section.lines.map(line => '<li>' + e(n(line)) + '</li>').join('') + '</ol>'
  const nameColumn = section.columns.findIndex(column => /name/i.test(column.label))
  return (section.label ? '<h5>' + e(section.label) + '</h5>' : '') +
    '<div class="calc-breakdown-table" data-scroll-key="calc-breakdown-table"><table><thead><tr>' + section.columns.map(column => '<th scope="col"' + (column.right ? ' class="num"' : '') + '>' + e(column.label) + '</th>').join('') +
    '</tr></thead><tbody>' + section.rows.map(row => '<tr>' + section.columns.map((column, index) => {
      const value = n(row.cells[index])
      let cell = e(value)
      if (index === nameColumn && value) {
        if (row.node !== undefined) {
          cell = '<button type="button" class="link-button" data-action="planner-calc-node:' + row.node + '" title="Show this passive on the tree">' + e(value) + '</button>'
        } else if (row.slot) {
          cell = '<button type="button" class="link-button" data-action="planner-gear-focus:' + encodeURIComponent(row.slot) + '" title="Inspect ' + e(row.slot) + ' in Gear">' + e(value) + '</button>'
        } else if (row.skill) {
          cell = '<button type="button" class="link-button" data-action="pob-tab:skills" title="Open Skills tab">' + e(value) + '</button>'
        }
      }
      return '<td' + (column.right ? ' class="num"' : '') + '>' + cell + '</td>'
    }).join('') + '</tr>').join('') + '</tbody></table></div>' +
    (section.total > section.rows.length ? '<p class="fine">Showing ' + section.rows.length + ' of ' + section.total + ' rows.</p>' : '') +
    (section.footer ? '<p class="fine">' + e(section.footer) + '</p>' : '')
}

/** The breakdown pane for the open cell or sidebar stat. */
export function breakdownHtml(open = calcsState.open) {
  if (!open) {
    return '<div class="calc-breakdown-empty">' + icon('pulse', 20) + '<p><strong>Quick inspect</strong><br>Pick a stat below or select an underlined value in the table.</p></div>' +
      '<div class="quick-chips calc-quick-stats" role="group" aria-label="Quick stat breakdowns">' + quickStats.map(([key, label]) =>
        '<button type="button" class="chip" data-action="planner-stat:' + key + '">' + label + '</button>').join('') + '</div>'
  }
  const head = (title: string, sub?: string, value?: string) => '<header class="calc-breakdown-head"><div><small>' + e(sub ?? 'Breakdown') + '</small><h4>' + e(title) +
    (value ? ' <b>' + e(n(value)) + '</b>' : '') + '</h4></div><button type="button" class="icon-button" data-action="planner-calc-close" aria-label="Close breakdown" title="Close (Esc)">' +
    icon('close', 15) + '</button></header>'
  if (open.failed) return head('Breakdown unavailable') + '<p class="callout error" role="alert">' + e(open.failed) + '</p>'
  if (!open.data) return head('Loading…') + '<p class="muted" role="status">Reading PoB2’s breakdown…</p>'
  const data: Breakdown = open.data
  return head(data.label ?? ('stat' in open.target ? open.target.stat : 'Value'), data.group, data.value) +
    (data.missing ? '<p class="muted">PoB2’s Calcs tab has no breakdown for this statistic. Search the Calcs tab for related rows.</p>' :
      data.sections.length ? data.sections.map(breakdownSection).join('') :
      '<p class="muted">Nothing adds to this value for the current skill and mode, so PoB2 has no breakdown to show.</p>')
}

/** PoB2's Calcs tab: every section the main skill shows, with modes, search, deltas and breakdowns. */
export function plannerCalcsTab(busy: boolean) {
  const data = calcsCache.data
  const toolbar = (body: string) => '<div class="planner-calcs-bar" role="toolbar" aria-label="Calculation view">' + body + '</div>'
  if (!data) {
    return '<div class="planner-calcs">' + toolbar('') + (calcsCache.failed ? '<p class="callout error" role="alert">' + e(calcsCache.failed) +
      ' <button type="button" class="button" data-action="planner-calc-retry">Try again</button></p>' :
      '<p class="muted calc-loading" role="status">Reading PoB2’s calculations…</p>') + '</div>'
  }
  const group = data.skills.find(row => row.index === data.skill)
  const disabled = busy ? ' disabled' : ''
  return '<div class="planner-calcs">' + toolbar(
    (data.skills.length ? '<label class="planner-calcs-field"><span>Skill</span><select id="planner-calc-skill"' + disabled + '>' +
      data.skills.map(row => '<option value="' + row.index + '"' + (row.index === data.skill ? ' selected' : '') + '>' + e(row.label + (row.enabled ? '' : ' (disabled)')) + '</option>').join('') +
      '</select></label>' : '') +
    (group && group.skills.length > 1 ? '<label class="planner-calcs-field"><span>Active skill</span><select id="planner-calc-active"' + disabled + '>' +
      group.skills.map(row => '<option value="' + row.index + '"' + (row.index === data.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select></label>' : '') +
    '<div class="planner-segmented" role="radiogroup" aria-label="Calculation mode">' + data.modes.map(mode =>
      '<button type="button" role="radio" data-action="planner-calc-mode:' + mode.value + '" aria-checked="' + (mode.value === data.mode) + '"' + disabled + '>' + e(mode.label) + '</button>').join('') + '</div>' +
    (data.has_minion ? '<button type="button" class="button" data-action="planner-calc-minion" aria-pressed="' + data.minion + '"' + disabled + '>' + icon('bolt', 14) + 'Minion</button>' : '') +
    '<input type="search" id="planner-calc-search" value="' + e(calcsState.query) + '" placeholder="Filter calculations… (crit, life, chill)" aria-label="Filter calculations">' +
    (hasDeltas(data) ? '<button type="button" class="button" data-action="planner-calc-baseline" title="Compare later changes with the values shown now">' + icon('refresh', 14) + 'Reset ▲▼</button>' : '')) +
    '<p class="fine planner-calcs-note">The sidebar always uses Effective DPS. ▲▼ compare with the values when you opened this build. Changing the skill or mode here does not change the build.</p>' +
    '<div class="planner-calcs-body"><div class="planner-calcs-grid" id="planner-calcs-grid" data-scroll-key="planner-calcs-grid">' + calcsGridHtml(data) + '</div>' +
    '<aside class="planner-breakdown" id="planner-breakdown" data-scroll-key="planner-breakdown" tabindex="-1" aria-label="Calculation breakdown" aria-live="polite">' + breakdownHtml() + '</aside></div></div>'
}
