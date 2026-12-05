import type { PobReport } from '../intelligence'
import { e, icon } from '../ui'
import type { PlannerReport } from './api'
import { compareGear, comparePassives, compareSkills, compareState, compareStatRows, type PassiveSide } from './compare-model'
import { fmt, signedFmt } from './settings'
import { treeState } from './tree-model'

export interface CompareView {
  /** Other saved builds, by id and name. */
  others: { id: string; name: string }[]
  chosen: string
  compared?: { name: string; data: PobReport }
  busy: boolean
}

function section(key: string, title: string, summary: string, body: string) {
  const open = !compareState.closed.has(key)
  return '<section class="pob-card compare-section"><h3><button type="button" class="calc-group-toggle" data-action="planner-compare-section:' + key + '" aria-expanded="' + open +
    '" aria-controls="compare-' + key + '">' + icon('chevron', 13) + '<span>' + e(title) + '</span><small>' + e(summary) + '</small></button></h3>' +
    '<div id="compare-' + key + '"' + (open ? '' : ' hidden') + '>' + body + '</div></section>'
}

const plural = (count: number, noun: string) => count + ' ' + noun + (count === 1 ? '' : 's')
const identity = (report: PobReport) => ['Level ' + report.level, report.class, report.ascendancy === 'None' ? '' : report.ascendancy].filter(Boolean).join(' · ')

function passiveList(rows: PassiveSide[], tone: string) {
  if (!rows.length) return '<p class="muted">None.</p>'
  const shown = rows.slice(0, 80)
  return '<ul class="compare-passives ' + tone + '">' + shown.map(node =>
    '<li><button type="button" class="link-button" data-action="planner-calc-node:' + node.id + '" title="Show on the passive tree">' + e(node.name || 'Passive ' + node.id) + '</button>' +
    (node.kind === 'Keystone' || node.kind === 'Notable' || node.kind === 'Socket' ? '<small>' + e(node.kind === 'Socket' ? 'Jewel socket' : node.kind) + '</small>' : '') + '</li>').join('') + '</ul>' +
    (rows.length > shown.length ? '<p class="fine">And ' + (rows.length - shown.length) + ' more small passives.</p>' : '')
}

/** Compare: the open build against another saved build or a pasted code, by stats, passives, gear and skills. */
export function plannerCompareTab(report: PlannerReport, view: CompareView) {
  const off = view.busy ? ' disabled' : ''
  const picker = '<div class="planner-compare-pick" role="group" aria-label="Build to compare">' +
    '<div class="planner-segmented" role="radiogroup" aria-label="Compare with">' +
    (['saved', 'code'] as const).map(source => '<button type="button" role="radio" data-action="planner-compare-source:' + source + '" aria-checked="' + (compareState.source === source) + '">' +
      (source === 'saved' ? 'Saved build' : 'Code or link') + '</button>').join('') + '</div>' +
    (compareState.source === 'saved' ? (view.others.length ? '<select id="pob-compare-build" aria-label="Saved build"' + off + '>' + view.others.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === view.chosen ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select>' +
      '<button type="button" class="button primary" data-action="pob-compare-build"' + off + '>' + icon('compare', 15) + 'Compare</button>' :
      '<span class="muted">Save or import another build to compare it here.</span>') :
      // A textarea keeps the line breaks of pasted XML, which item text depends on; Enter still submits.
      '<form id="planner-compare-code" class="planner-compare-code"><textarea name="code" id="planner-compare-input" rows="1" spellcheck="false"' +
      ' placeholder="PoB2 code, XML or pobb.in link" aria-label="Build code, XML or link"' + off + '>' + e(compareState.code) + '</textarea>' +
      '<button type="submit" class="button primary"' + off + '>' + icon('compare', 15) + 'Compare</button></form>') +
    (view.compared ? '<button type="button" class="button" data-action="pob-compare-build-clear">' + icon('close', 14) + 'Clear</button>' : '') + '</div>'
  const other = view.compared?.data
  if (!other || !view.compared) {
    return '<div class="planner-compare">' + picker + '<div class="calc-breakdown-empty">' + icon('compare', 20) +
      '<p><strong>Compare two builds</strong><br>See side by side how stats, passives, equipment and skills differ, then copy an item into this build or show the other tree’s passives on yours.</p></div></div>'
  }
  const stats = compareStatRows(report.stats, other.stats)
  const passives = comparePassives(report, other)
  const gear = compareGear(report, other)
  const skills = compareSkills(report, other)
  const changedGear = gear.filter(row => !row.same).length
  const changedSkills = skills.filter(row => !row.same).length
  const thisName = 'This build'
  const head = '<div class="compare-head"><div><small>' + thisName + '</small><b>' + e(identity(report)) + '</b></div><span aria-hidden="true">' + icon('compare', 16) + '</span>' +
    '<div><small>' + e(view.compared.name) + '</small><b>' + e(identity(other)) + '</b><small>PoB2 ' + e(other.engine) + '</small></div></div>'
  const statTable = '<table class="compare-table"><thead><tr><th scope="col">Statistic</th><th scope="col" class="num">' + thisName + '</th><th scope="col" class="num">' + e(view.compared.name) +
    '</th><th scope="col" class="num">Difference</th></tr></thead><tbody>' + stats.map(row =>
      '<tr' + (row.delta === undefined ? ' class="is-same"' : '') + '><th scope="row">' + e(row.label) + '</th><td class="num">' + e(fmt(row.here) + (row.here !== undefined ? row.unit : '')) +
      '</td><td class="num">' + e(fmt(row.there) + (row.there !== undefined ? row.unit : '')) + '</td><td class="num">' +
      (row.delta === undefined ? '<span class="muted">—</span>' : '<b class="' + (row.better ? 'positive' : 'negative') + '">' + e(signedFmt(row.delta) + row.unit) + '</b>') + '</td></tr>').join('') +
    '</tbody></table>'
  const overlay = treeState.compare?.name === view.compared.name
  const passiveBody = '<div class="compare-actions"><button type="button" class="button" data-action="planner-compare-tree" aria-pressed="' + overlay + '">' + icon('map', 15) +
    (overlay ? 'Hide on the passive tree' : 'Show differences on the passive tree') + '</button></div>' +
    '<div class="compare-columns"><div><h4>Only in this build <small>' + passives.onlyHere.length + '</small></h4>' + passiveList(passives.onlyHere, 'is-here') + '</div>' +
    '<div><h4>Only in ' + e(view.compared.name) + ' <small>' + passives.onlyThere.length + '</small></h4>' + passiveList(passives.onlyThere, 'is-there') + '</div></div>'
  const gearBody = '<table class="compare-table compare-gear"><thead><tr><th scope="col">Slot</th><th scope="col">' + thisName + '</th><th scope="col">' + e(view.compared.name) + '</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>' +
    gear.map(row => '<tr' + (row.same ? ' class="is-same"' : '') + '><th scope="row">' + e(row.slot) + '</th>' +
      [row.here, row.there].map(item => '<td>' + (item ? '<span class="pob-rarity-' + e(item.rarity.toLowerCase()) + '">' + e(item.name) + '</span>' +
        (item.base && item.base !== item.name ? '<small>' + e(item.base) + '</small>' : '') : '<span class="muted">Empty</span>') + '</td>').join('') +
      '<td>' + (!row.same && row.there?.text ? '<button type="button" class="button" data-action="planner-compare-item:' + e(encodeURIComponent(row.slot)) + '"' + off +
        ' title="Add this item to this build and equip it in ' + e(row.slot) + '">' + icon('copy', 14) + 'Use</button>' : '') + '</td></tr>').join('') + '</tbody></table>'
  const skillBody = '<table class="compare-table compare-skills"><thead><tr><th scope="col">Skill group</th><th scope="col">' + thisName + '</th><th scope="col">' + e(view.compared.name) + '</th></tr></thead><tbody>' +
    skills.map(row => {
      const cell = (gems?: string[], others?: string[]) => '<td>' + (gems ? '<ul class="compare-gems">' + gems.map(gem =>
        '<li' + (others && !others.includes(gem) ? ' class="is-diff"' : '') + '>' + e(gem) + '</li>').join('') + '</ul>' : '<span class="muted">Not used</span>') + '</td>'
      return '<tr' + (row.same ? ' class="is-same"' : '') + '><th scope="row">' + e(row.name) + '</th>' + cell(row.here, row.there) + cell(row.there, row.here) + '</tr>'
    }).join('') + '</tbody></table>'
  const changedStats = stats.filter(row => row.delta !== undefined).length
  return '<div class="planner-compare">' + picker + head +
    section('stats', 'Statistics', changedStats ? plural(changedStats, 'statistic') + ' differ' : 'No differences', statTable) +
    section('passives', 'Passives', passives.shared + ' shared · ' + passives.onlyHere.length + ' only here · ' + passives.onlyThere.length + ' only there', passiveBody) +
    section('gear', 'Equipment', changedGear ? plural(changedGear, 'slot') + ' differ' : 'Identical', gearBody) +
    section('skills', 'Skills', changedSkills ? plural(changedSkills, 'group') + ' differ' : 'Identical', skillBody) + '</div>'
}
