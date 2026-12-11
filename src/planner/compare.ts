import type { PobReport } from '../intelligence'
import { e, icon } from '../ui'
import type { PlannerReport, PlannerVersion } from './api'
import { gearVisual, gemVisual } from './gear-art'
import { gemTipAttr } from './hover-tooltip'
import {
  compareConfig,
  compareGear,
  comparePassives,
  compareSkills,
  compareState,
  compareStatRows,
  resolveComparisonOrientation,
  summarizeComparison,
  type ComparedGem,
  type CompareSource,
  type PassiveSide,
  type StatComparison,
} from './compare-model'
import { fmt, signedFmt } from './settings'
import { treeState } from './tree-model'
import { percentagePointLabel } from '../workbench-build'

export interface CompareView {
  /** Active build name and whether it has unsaved draft edits. */
  currentName: string
  currentDirty: boolean
  /** Named versions of this build (newest last in meta, displayed newest first). */
  versions: PlannerVersion[]
  /** Other saved builds, by id and name. */
  others: { id: string; name: string }[]
  chosen: string
  compared?: {
    kind: 'saved-build' | 'code' | 'last-save' | 'version'
    name: string
    data: PobReport
  }
  busy: boolean
}

function section(key: string, title: string, summary: string, body: string) {
  const open = !compareState.closed.has(key)
  return '<section class="pob-card compare-section"><h3><button type="button" class="calc-group-toggle" data-action="planner-compare-section:' + key + '" aria-expanded="' + open +
    '" aria-controls="compare-' + key + '">' + icon('chevron', 13) + '<span>' + e(title) + '</span><small>' + e(summary) + '</small></button></h3>' +
    '<div id="compare-' + key + '"' + (open ? '' : ' hidden') + '>' + body + '</div></section>'
}

const plural = (count: number, noun: string) => count + ' ' + noun + (count === 1 ? '' : 's')
const identity = (report: PobReport) => [
  'Level ' + report.level,
  report.class,
  report.ascendancy === 'None' ? '' : report.ascendancy,
  report.loadout ? 'Loadout: ' + report.loadout : '',
].filter(Boolean).join(' · ')

function passiveList(rows: PassiveSide[], tone: string) {
  if (!rows.length) return '<p class="muted">None.</p>'
  const shown = rows.slice(0, 80)
  return '<ul class="compare-passives ' + tone + '" data-scroll-key="compare-passives-' + tone + '">' + shown.map(node =>
    '<li><button type="button" class="link-button" data-action="planner-calc-node:' + node.id + '" title="Show on the passive tree">' + e(node.name || 'Passive ' + node.id) + '</button>' +
    (node.kind === 'Keystone' || node.kind === 'Notable' || node.kind === 'Socket' ? '<small>' + e(node.kind === 'Socket' ? 'Jewel socket' : node.kind) + '</small>' : '') + '</li>').join('') + '</ul>' +
    (rows.length > shown.length ? '<p class="fine">And ' + (rows.length - shown.length) + ' more small passives.</p>' : '')
}

function summaryStatTile(row: StatComparison) {
  const tone = row.better ? 'is-good' : 'is-danger'
  const arrow = row.better ? '▲' : '▼'
  const deltaText = row.percentagePoints
    ? signedFmt(row.delta!, row.digits) + percentagePointLabel(row.delta!)
    : row.percent !== undefined && Math.abs(row.percent) >= 0.05
      ? (row.percent > 0 ? '+' : '') + row.percent.toFixed(1) + '% (' + signedFmt(row.delta!, row.digits) + ')'
      : signedFmt(row.delta!, row.digits) + row.unit
  return '<div class="compare-kpi ' + tone + '">' +
    '<span class="compare-kpi-label">' + e(row.label) + '</span>' +
    '<strong class="compare-kpi-delta"><span aria-hidden="true">' + arrow + '</span> ' + e(deltaText) + '</strong>' +
    '<small>' + e(fmt(row.here, row.digits) + row.unit + ' → ' + fmt(row.there, row.digits) + row.unit) + '</small>' +
  '</div>'
}

const sourceOptions: readonly [CompareSource, string][] = [
  ['last-save', 'Last save'],
  ['version', 'Saved version'],
  ['saved', 'Other build'],
  ['code', 'Code or link'],
]

/**
 * Compare: the open build against its last save, a named version, another saved build,
 * or a pasted code/XML/pobb.in link. Read-only; never mutates draft, loadout, undo, or versions.
 */
export function plannerCompareTab(report: PlannerReport, view: CompareView) {
  const off = view.busy ? ' disabled' : ''
  const newestVersions = [...view.versions].reverse()
  const chosenVersion = newestVersions.some(v => v.id === compareState.versionId)
    ? compareState.versionId
    : newestVersions[0]?.id ?? ''
  const fmtTime = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

  let sourceControl = ''
  if (compareState.source === 'last-save') {
    sourceControl = view.currentDirty
      ? '<button type="button" class="button primary" data-action="planner-compare-last-save"' + off + '>' +
          icon('compare', 15) + 'Compare draft vs last save</button>' +
          '<span class="fine">Read-only · keeps your draft, undo history, and last save intact.</span>'
      : '<button type="button" class="button" data-action="planner-compare-last-save"' + off + '>' +
          icon('compare', 15) + 'Verify against last save</button>' +
          '<span class="muted">No unsaved changes — current build matches its last save.</span>'
  } else if (compareState.source === 'version') {
    sourceControl = newestVersions.length
      ? '<select id="pob-compare-version" aria-label="Saved version"' + off + '>' + newestVersions.map(ver =>
          '<option value="' + e(ver.id) + '"' + (ver.id === chosenVersion ? ' selected' : '') + '>' +
          e(ver.label + ' · ' + fmtTime(ver.created)) + '</option>').join('') + '</select>' +
          '<button type="button" class="button primary" data-action="planner-compare-version"' + off + '>' +
          icon('compare', 15) + 'Compare version</button>'
      : '<span class="muted">No named versions saved for this build yet. Save a version in the History tab to compare milestones.</span>'
  } else if (compareState.source === 'saved') {
    sourceControl = view.others.length
      ? '<select id="pob-compare-build" aria-label="Saved build"' + off + '>' + view.others.map(row =>
          '<option value="' + e(row.id) + '"' + (row.id === view.chosen ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select>' +
          '<button type="button" class="button primary" data-action="pob-compare-build"' + off + '>' + icon('compare', 15) + 'Compare</button>'
      : '<span class="muted">Save or import another build to compare it here.</span>'
  } else {
    // A textarea keeps the line breaks of pasted XML, which item text depends on; Enter still submits.
    sourceControl = '<form id="planner-compare-code" class="planner-compare-code"><textarea name="code" id="planner-compare-input" rows="1" spellcheck="false"' +
      ' placeholder="PoB2 code, XML, pobb.in link, or GGG JSON" aria-label="Build code, XML, pobb.in link, or GGG character JSON"' + off + '>' + e(compareState.code) + '</textarea>' +
      '<button type="button" class="button" data-action="planner-compare-paste"' + off + '>' + icon('copy', 14) + 'Paste</button>' +
      '<button type="submit" class="button primary"' + off + '>' + icon('compare', 15) + 'Compare</button></form>'
  }

  const picker = '<div class="planner-compare-pick" role="group" aria-label="Build to compare">' +
    '<div class="planner-compare-bar">' +
      '<div class="planner-segmented" role="radiogroup" aria-label="Compare with">' +
      sourceOptions.map(([source, label]) =>
        '<button type="button" role="radio" data-action="planner-compare-source:' + source + '" aria-checked="' + (compareState.source === source) + '">' +
        e(label) + (source === 'last-save' && view.currentDirty ? ' •' : '') +
        (source === 'version' && newestVersions.length ? ' (' + newestVersions.length + ')' : '') +
        '</button>').join('') + '</div>' +
      (view.compared ? '<button type="button" class="button planner-compare-clear" data-action="pob-compare-build-clear">' + icon('close', 14) + 'Clear</button>' : '') +
    '</div>' +
    '<div class="planner-compare-target">' + sourceControl + '</div></div>'

  const other = view.compared?.data
  if (!other || !view.compared) {
    const hint = view.currentDirty
      ? 'Compare your unsaved draft against its last save to review every stat, gear, passive, and skill change before saving.'
      : 'Compare against a saved version, another library build, or a pasted PoB2 share code without altering your current build.'
    return '<div class="planner-compare">' + picker +
      '<div class="pob-card compare-empty-card">' + icon('compare', 20) +
      '<div><strong>See what changed before you save</strong><p class="muted">' + e(hint) + '</p></div></div></div>'
  }

  const orient = resolveComparisonOrientation({
    current: report,
    currentName: view.currentName,
    currentDirty: view.currentDirty,
    other,
    otherName: view.compared.name,
    kind: view.compared.kind,
  })
  const stats = compareStatRows(
    { ...orient.left.calculations, ...orient.left.stats },
    { ...orient.right.calculations, ...orient.right.stats },
  )
  const passives = comparePassives(orient.left, orient.right)
  const gear = compareGear(orient.left, orient.right)
  const skills = compareSkills(orient.left, orient.right)
  const summary = summarizeComparison(stats, passives, gear, skills)

  const head = '<div class="compare-head">' +
    '<div><span class="eyebrow">Baseline</span><b>' + e(orient.leftLabel) + '</b><small>' + e(identity(orient.left)) + '</small></div>' +
    '<span class="compare-arrow" aria-hidden="true">' + icon('arrow', 16) + '</span>' +
    '<div><span class="eyebrow">Compared</span><b>' + e(orient.rightLabel) + '</b><small>' + e(identity(orient.right)) + '</small></div>' +
    '<p class="compare-direction-note">' + e(orient.directionNote) + '</p></div>'

  const gearSummaryText = summary.changedGearSlots.length
    ? plural(summary.changedGearSlots.length, 'slot') + ' changed (' + summary.changedGearSlots.slice(0, 3).join(', ') +
      (summary.changedGearSlots.length > 3 ? ' +' + (summary.changedGearSlots.length - 3) : '') + ')'
    : 'No gear differences'
  const passiveSummaryText = summary.passivesAdded || summary.passivesRemoved
    ? '+' + summary.passivesAdded + ' added · −' + summary.passivesRemoved + ' removed (' + summary.passivesShared + ' shared)'
    : 'Identical passive tree (' + summary.passivesShared + ' shared)'
  const skillSummaryText = summary.changedSkillGroups.length
    ? plural(summary.changedSkillGroups.length, 'group') + ' changed (' + summary.changedSkillGroups.slice(0, 2).join(', ') +
      (summary.changedSkillGroups.length > 2 ? ' +' + (summary.changedSkillGroups.length - 2) : '') + ')'
    : 'No skill differences'

  const summaryCard = '<section class="pob-card compare-summary-card" aria-label="Comparison summary">' +
    '<div class="pob-card-head"><h3>' + (orient.isHistoryCompare ? 'What changed since ' + e(orient.leftLabel) : 'Key differences') + '</h3>' +
      '<div class="compare-summary-actions">' +
        '<button type="button" class="button pob-btn-compact" data-action="planner-compare-diffs" aria-pressed="' + compareState.diffsOnly + '">Differences only</button>' +
        '<span class="pill ' + (summary.hasAnyDifference ? 'is-accent' : 'is-muted') + '">' +
        (summary.hasAnyDifference ? plural(summary.changedStatCount, 'stat') + ' changed' : 'No differences') + '</span></div></div>' +
    (summary.headlineStats.length
      ? '<div class="compare-kpi-grid">' + summary.headlineStats.map(summaryStatTile).join('') + '</div>'
      : '<p class="muted mt">No differences in headline calculated statistics between these two states.</p>') +
    '<div class="compare-digest-row">' +
      '<div class="compare-digest-item">' + icon('sword', 14) + '<span><b>Gear:</b> ' + e(gearSummaryText) + '</span></div>' +
      '<div class="compare-digest-item">' + icon('map', 14) + '<span><b>Passives:</b> ' + e(passiveSummaryText) + '</span></div>' +
      '<div class="compare-digest-item">' + icon('bolt', 14) + '<span><b>Skills:</b> ' + e(skillSummaryText) + '</span></div>' +
    '</div></section>'

  const configDiffs = compareConfig(orient.left, orient.right)
  const configBanner = configDiffs.length
    ? '<div class="callout warn compare-config-warn" role="status"><b>Configuration differs (' + configDiffs.length + '):</b> ' +
      configDiffs.slice(0, 4).map(d => e(d.label + ' (' + d.left + ' vs ' + d.right + ')')).join(' · ') +
      (configDiffs.length > 4 ? ' +' + (configDiffs.length - 4) + ' more' : '') + '</div>'
    : ''

  const statTable = '<table class="compare-table"><thead><tr><th scope="col">Statistic</th><th scope="col" class="num">' + e(orient.leftLabel) +
    '</th><th scope="col" class="num">' + e(orient.rightLabel) + '</th><th scope="col" class="num">Difference</th></tr></thead><tbody>' +
    stats.map(row => {
      const valCell = (v: number | undefined) => v === undefined
        ? '<td class="num"><span class="is-unavail" title="Unavailable">Unavailable</span></td>'
        : '<td class="num">' + e(fmt(v, row.digits) + row.unit) + '</td>'
      let diffHtml = '<span class="muted">0<span class="sr-only">, no change</span></span>'
      if (row.here === undefined || row.there === undefined) {
        diffHtml = '<span class="is-unavail" title="Unavailable"><span aria-hidden="true">—</span><span class="sr-only">Unavailable</span></span>'
      } else if (row.delta !== undefined) {
        const sign = row.delta > 0 ? '+' : '−'
        const abs = fmt(Math.abs(row.delta), row.digits)
        const fullUnit = row.percentagePoints ? percentagePointLabel(row.delta) : row.unit
        const glyph = row.better ? '▲ ' : '▼ '
        const unitHtml = row.percentagePoints
          ? '<span aria-hidden="true"> pp</span><span class="sr-only">' + e(fullUnit) + '</span>'
          : e(row.unit)
        diffHtml = '<b class="' + (row.better ? 'positive' : 'negative') + '" title="' + e(sign + abs + fullUnit) + '">' +
          '<span aria-hidden="true">' + glyph + '</span>' + e(sign + abs) + unitHtml +
          '<span class="sr-only">, ' + (row.better ? 'better' : 'worse') + '</span></b>'
      }
      return '<tr' + (row.delta === undefined ? ' class="is-same"' : '') + '><th scope="row">' + e(row.label) + '</th>' +
        valCell(row.here) + valCell(row.there) + '<td class="num">' + diffHtml + '</td></tr>'
    }).join('') +
    '</tbody></table>'

  const overlay = treeState.compare?.source === other
  const passiveBody = '<div class="compare-actions"><button type="button" class="button" data-action="planner-compare-tree" aria-pressed="' + overlay + '">' + icon('map', 15) +
    (overlay ? 'Hide on the passive tree' : 'Show differences on the passive tree') + '</button></div>' +
    '<div class="compare-columns">' +
      '<div><h4>' + (orient.isHistoryCompare ? 'Removed from ' : 'Only in ') + e(orient.leftLabel) + ' <small>' + passives.onlyHere.length + '</small></h4>' +
        passiveList(passives.onlyHere, orient.isHistoryCompare ? 'is-there' : 'is-here') + '</div>' +
      '<div><h4>' + (orient.isHistoryCompare ? 'Added in ' : 'Only in ') + e(orient.rightLabel) + ' <small>' + passives.onlyThere.length + '</small></h4>' +
        passiveList(passives.onlyThere, orient.isHistoryCompare ? 'is-here' : 'is-there') + '</div>' +
    '</div>'

  const gearBody = '<table class="compare-table compare-gear"><thead><tr><th scope="col">Slot</th><th scope="col">' + e(orient.leftLabel) +
    '</th><th scope="col">' + e(orient.rightLabel) + '</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>' +
    gear.map(row => {
      const actionItem = orient.isHistoryCompare ? row.here : row.there
      const actionLabel = orient.isHistoryCompare ? 'Restore' : 'Use'
      const actionTitle = orient.isHistoryCompare
        ? 'Restore this item from ' + orient.leftLabel + ' into ' + row.slot + ' (1 undo step)'
        : 'Add this item to this build and equip it in ' + row.slot
      return '<tr' + (row.same ? ' class="is-same"' : '') + '><th scope="row">' + e(row.slot) + '</th>' +
        (['left', 'right'] as const).map(side => {
          const item = side === 'left' ? row.here : row.there
          return item
          ? '<td class="compare-gear-cell" data-item-tip="compare:' + side + ':' + e(encodeURIComponent(row.slot)) + '" tabindex="0" aria-label="' + e(row.slot + ' · ' + item.name) + '">' +
            '<div>' +
              gearVisual({ type: item.base, base: item.base, name: item.name, rarity: item.rarity, corrupted: item.corrupted }, row.slot, 'sm') +
              '<div><span class="pob-rarity-' + e(item.rarity.toLowerCase()) + '">' + e(item.name) + '</span>' +
              (item.base && item.base !== item.name ? '<small>' + e(item.base) + '</small>' : '') + '</div></div></td>'
          : '<td><span class="muted">Empty</span></td>'
        }).join('') +
        '<td>' + (!row.same && actionItem?.text
          ? '<button type="button" class="button" data-action="planner-compare-item:' + e(encodeURIComponent(row.slot)) + '"' + off +
            ' title="' + e(actionTitle) + '">' + icon(orient.isHistoryCompare ? 'refresh' : 'copy', 14) + actionLabel + '</button>'
          : '') + '</td></tr>'
    }).join('') + '</tbody></table>'

  const skillBody = '<table class="compare-table compare-skills"><thead><tr><th scope="col">Skill group</th><th scope="col">' + e(orient.leftLabel) +
    '</th><th scope="col">' + e(orient.rightLabel) + '</th></tr></thead><tbody>' +
    skills.map(row => {
      const cell = (gems?: ComparedGem[], others?: ComparedGem[]) => '<td>' + (gems ? '<ul class="compare-gems">' + gems.map(({ name, label, gem }) =>
        '<li tabindex="0" data-gem-tip="' + e(gemTipAttr({ name, id: gem?.id, level: gem?.level, quality: gem?.quality })) + '"' +
        (others && !others.some(other => other.label === label) ? ' class="is-diff"' : '') + '>' +
        gemVisual(name, Boolean(gem?.support), 'sm', { color: gem?.color, lineage: gem?.lineage, disabled: gem?.enabled === false }) +
        '<span>' + e(label) + '</span></li>').join('') + '</ul>' : '<span class="muted">Not used</span>') + '</td>'
      return '<tr' + (row.same ? ' class="is-same"' : '') + '><th scope="row">' + e(row.name) + '</th>' + cell(row.here, row.there) + cell(row.there, row.here) + '</tr>'
    }).join('') + '</tbody></table>'

  return '<div class="planner-compare' + (compareState.diffsOnly ? ' is-diffs-only' : '') + '">' + picker + head + configBanner + summaryCard +
    section('stats', 'Statistics', summary.changedStatCount ? plural(summary.changedStatCount, 'statistic') + ' differ' : 'No differences', statTable) +
    section('passives', 'Passives', passives.shared + ' shared · ' + passives.onlyHere.length + ' left only · ' + passives.onlyThere.length + ' right only', passiveBody) +
    section('gear', 'Equipment', summary.changedGearSlots.length ? plural(summary.changedGearSlots.length, 'slot') + ' differ' : 'Identical', gearBody) +
    section('skills', 'Skills', summary.changedSkillGroups.length ? plural(summary.changedSkillGroups.length, 'group') + ' differ' : 'Identical', skillBody) + '</div>'
}
