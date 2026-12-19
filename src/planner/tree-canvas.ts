import type { PobNode } from '../intelligence'
import { parseItem } from '../items'
import { e, icon, referenceAction } from '../ui'
import { plannerApi, type NodePowerRow, type PlannerOp, type PlannerPreview, type PlannerReport, type TreeGeometry, type TreeNode } from './api'
import { plannerItemTooltipText } from './hover-tooltip'
import { fmt, plannerSettings, signedFmt } from './settings'
import { updateSidebarPreview } from './sidebar'
import {
  backgroundImage, classImage, dimIconSheet, EFFECT_CELL, effectCoords, effectSheet,
  frameRect, frameSheet, hasIcon, ICON_CELL, iconCoords, iconSheet, onArtLoaded,
  preloadTreeArt, ringActiveImage, ringImage,
} from './tree-art'
import {
  allocatedLines, attributeNames, describePassiveAction, editableNode, nodeKindLabel, nodeStates, power, powerMetrics, powerTable, powerValue,
  previewDeltas, searchTree, shortestPathToNode, sumLines, TREE_QUICK_FILTERS, treeState, visibleAscendancies, weaponSetEligible,
  type PowerFilter, type PowerSort,
} from './tree-model'

export interface TreeHooks {
  buildId: () => string
  busy: () => boolean
  apply: (op: PlannerOp, label: string) => void
}

/** Camera in tree units: centre and pixels per unit. Kept across renders and builds of one tree. */
const camera = { x: 0, y: 0, scale: 0, build: '' }
let geometry: { version: string; data?: TreeGeometry; pending?: Promise<TreeGeometry> } | undefined
let mounted: AbortController | undefined
let redraw: (() => void) | undefined
let centreOn: ((id: number) => void) | undefined
let activeTree: {
  host: HTMLElement
  canvas: HTMLCanvasElement
  buildId: string
  treeVersion: string
  zoom: (factor: number) => void
  sync: (nextReport: PlannerReport, busy: boolean) => void
} | undefined
let loadingTree: {
  host: HTMLElement
  buildId: string
  treeVersion: string
  report: PlannerReport
} | undefined
/** A node to select once the tree next mounts (for example from Overview or Calcs). */
let pendingFocus: number | undefined
/** Hover previews per report and node, so moving back over a node is instant. */
const previews = new WeakMap<PlannerReport, Map<string, PlannerPreview | { error: string }>>()
const setColors = ['#dfc28a', '#f0a44b', '#5bb8f5', '#40a0ff'] as const
const setNames = ['Normal', 'Weapon Set I', 'Weapon Set II', 'Weapon Set III'] as const
const heatColors = [
  ['#fff1ae', '#f9b53e', '#ee701b', '#a83f08'],
  ['#c7fff0', '#4be7b2', '#09aa96', '#057782'],
  ['#b3b7d1', '#8b92b9', '#676e9b', '#894a68'],
] as const
const defenceMetrics = new Set(['Life', 'EnergyShield', 'Mana', 'Spirit', 'Armour', 'Evasion', 'TotalEHP', 'SecondMinimalMaximumHitTaken', 'BlockChance'])
const heatChannels = () => power.metric ? [!defenceMetrics.has(power.metric), defenceMetrics.has(power.metric)] :
  [treeState.heatSide !== 'defence', treeState.heatSide !== 'offence']

/** Fallback half-widths for trees without PoB2 sizes. */
const radius = (node: TreeNode) => node.kind === 'Keystone' ? 52 : node.kind === 'Notable' ? 38 : node.kind === 'Socket' ? 36 :
  node.kind === 'ClassStart' ? 70 : node.kind === 'AscendClassStart' ? 40 : node.attribute ? 22 : 25
/** Icon and frame half-widths in tree units (PoB2's targetSize). */
const iconHalf = (node: TreeNode) => node.size ?? radius(node)
const frameHalf = (node: TreeNode) => node.frame ?? radius(node) * 1.3
/** Pointer reach around a passive: its icon plus a little of its frame. */
const reach = (node: TreeNode) => node.kind === 'ClassStart' ? 0 : Math.max(iconHalf(node) * 1.15, frameHalf(node) * 0.8)

function cellKey(x: number, y: number) { return Math.floor(x / 400) + ',' + Math.floor(y / 400) }

function index(data: TreeGeometry) {
  const byId = new Map(data.nodes.map(node => [node.id, node]))
  const grid = new Map<string, TreeNode[]>()
  for (const node of data.nodes) {
    const key = cellKey(node.x, node.y)
    const cell = grid.get(key)
    if (cell) cell.push(node); else grid.set(key, [node])
  }
  const arcs = new Map(data.arcs.map(arc => [Math.min(arc.a, arc.b) + ':' + Math.max(arc.a, arc.b), arc]))
  return { byId, grid, arcs }
}
const indexes = new WeakMap<TreeGeometry, ReturnType<typeof index>>()
const indexOf = (data: TreeGeometry) => indexes.get(data) ?? (indexes.set(data, index(data)), indexes.get(data)!)

async function loadGeometry(id: string, version: string) {
  if (geometry?.version === version && geometry.data) return geometry.data
  if (geometry?.version === version && geometry.pending) return geometry.pending
  const pending = plannerApi.geometry(id)
  geometry = { version, pending }
  try {
    const data = await pending
    if (geometry.pending === pending) geometry = { version, data }
    return data
  } catch (error) {
    if (geometry?.pending === pending) geometry = undefined
    throw error
  }
}

function palette(host: HTMLElement) {
  const style = getComputedStyle(host)
  const css = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    edge: css('--edge', '#393126'), muted: css('--muted', '#9f9789'), gold: css('--gold', '#b89a62'), light: css('--gold-light', '#dfc28a'),
    surface: css('--warm-surface', '#2a2118'), info: css('--info', '#9dc3e2'),
    text: css('--text', '#e8dfcf'), amber: css('--amber', '#efc982'),
  }
}

function mix(hex: string, alpha: number) {
  const value = hex.startsWith('#') && hex.length === 7 ? hex : '#b0c48f'
  return value + Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0')
}

function passiveBadges(state?: PobNode) {
  return (state?.alloc_mode ? '<span class="planner-tree-badge is-set-' + state.alloc_mode + '" data-no-poe-terms>' + setNames[state.alloc_mode] + '</span>' : '') +
    (state?.granted ? '<span class="planner-tree-badge is-granted" data-no-poe-terms>Anointed / Granted</span>' : '')
}

function jewelDetails(jewel: PlannerReport['jewels'][number] | undefined, report: PlannerReport) {
  const item = jewel?.item === undefined ? undefined : report.items.find(row => row.id === jewel.item)
  if (!item) return undefined
  try {
    return { id: item.id, lines: parseItem(plannerItemTooltipText(item)).modifierGroups.flatMap(group => group.lines) }
  } catch {
    return { id: item.id, lines: [] }
  }
}

function previewDeltaList(report: PlannerReport, preview: PlannerPreview) {
  const deltas = previewDeltas({ ...report.calculations, ...report.stats }, preview.calculations ?? preview.stats)
  if (!deltas.length) return ''
  return '<ul class="planner-tip-deltas">' + deltas.map(row => {
    const movement = row.key === 'EffectiveMovementSpeedMod'
    const suffix = movement || row.label.endsWith('%') || row.key.endsWith('Resist') ? '%' : row.key === 'CritMultiplier' ? '×' : ''
    const value = row.percent === undefined ? signedFmt(row.delta * (movement ? 100 : 1), row.digits) + suffix : signedFmt(row.percent, 1) + '%'
    return '<li class="' + (row.delta > 0 ? 'is-up' : 'is-down') + '"><span>' + e(row.label) + '</span><b>' + e(value) + '</b></li>'
  }).join('') + '</ul>'
}

function heatReadout(row: NodePowerRow) {
  const shown = (side: typeof treeState.heatSide) => signedFmt(powerValue(row, power.metric, side, treeState.heatMode) * (power.metric ? 1 : 100), 2)
  const value = !power.metric && treeState.heatSide === 'both' ? 'Offence ' + shown('offence') + ' · Defence ' + shown('defence') : 'Power ' + shown(treeState.heatSide)
  return value + (treeState.heatMode === 'per' ? ' / pt' : ' total')
}

function tooltipHtml(node: TreeNode, state: PobNode | undefined, preview: PlannerPreview | { error: string } | undefined, context: {
  allocated: boolean; reachable: boolean; other: boolean; busy: boolean; report: PlannerReport
  heat?: NodePowerRow; instantPoints: number; switchMode?: 0 | 1 | 2 | 3
}) {
  const jewel = node.kind === 'Socket' ? context.report.jewels.find(row => row.node === node.id) : undefined
  const item = jewelDetails(jewel, context.report)
  const name = state?.name ?? node.name
  const lines = state?.lines ?? node.lines ?? []
  const status = state?.granted ? 'Granted by equipment' : context.allocated ? 'Allocated' : context.reachable ? 'Unallocated' : 'Not connected'
  const kind = nodeKindLabel(node.kind, node.attribute)
  const moving = context.switchMode !== undefined
  const verb = context.allocated ? 'Refund' : 'Allocate'
  const pointText = (n: number) => verb + ' ' + n + (n === 1 ? ' point' : ' points')
  const switchText = moving ? 'Move to ' + setNames[context.switchMode!] : ''
  let footer = ''
  if (context.other) footer = '<p class="planner-tip-hint">Click to choose ' + e(node.ascendancy ?? '') + ' as the ascendancy.</p>'
  else if (!editableNode(node)) footer = ''
  else if (context.busy) footer = '<p class="planner-tip-hint">' + (context.instantPoints ? e(pointText(context.instantPoints)) + ' · ' : '') + 'Calculating…</p>'
  else if (preview && 'error' in preview) footer = '<p class="planner-tip-hint">' + e(preview.error) + '</p>'
  else if (preview) {
    footer = '<p class="planner-tip-points">' + (moving ? e(switchText) : pointText(preview.path ?? 0)) +
      (node.attribute && !context.allocated ? ' · as ' + attributeNames[(preview.attribute ?? treeState.attribute) - 1] : '') + '</p>' +
      (previewDeltaList(context.report, preview) || '<p class="planner-tip-hint">No change to the headline stats.</p>') +
      '<p class="planner-tip-hint">' + (moving ? 'Click to move' : 'Click to ' + verb.toLowerCase()) +
      (node.attribute && context.allocated ? ' · right-click to switch to ' + attributeNames[treeState.attribute - 1] : '') + '</p>'
  } else if (context.reachable || context.allocated) {
    const pending = moving ? switchText : context.instantPoints ? pointText(context.instantPoints) : ''
    footer = '<p class="planner-tip-hint">' + (pending ? e(pending) + ' · ' : '') + 'Previewing stats…</p>'
  }
  return '<strong>' + e(name) + '</strong><small>' + e(kind + ' · ' + status + (node.ascendancy ? ' · ' + node.ascendancy : '')) + '</small>' + passiveBadges(state) +
    (lines.length ? '<ul class="planner-tip-lines">' + lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') +
    (jewel ? '<p class="planner-tip-points">' + (jewel.name ? 'Socketed: ' + e(jewel.name) + (jewel.radius?.label ? ' · ' + e(jewel.radius.label) + ' radius' : '') :
      'Empty jewel socket') + '</p>' : '') +
    (item?.lines.length ? '<ul class="planner-tip-lines">' + item.lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') +
    (context.heat ? '<p class="planner-tip-hint" data-no-poe-terms>' + e(heatReadout(context.heat)) + '</p>' : '') +
    footer
}

/** Passive tree specs: switch from the toolbar, and new, copy, rename or delete from its menu, as PoB2's tree manager. */
function specOptionsHtml(report: PlannerReport) {
  const specs = report.sets.tree
  return specs.choices.map(row => '<option value="' + row.id + '"' + (row.id === specs.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('')
}

function treePointsHtml(report: PlannerReport) {
  const points = report.points
  return '<b>' + points.used + '</b> / ' + points.available + ' points' +
    (points.available > 0
      ? (points.used > points.available
          ? ' · ' + (points.used - points.available) + ' over budget'
          : ' · ' + (points.available - points.used) + ' left')
      : '') +
    (points.ascendancy_max ? ' · Asc. <b>' + points.ascendancy + '</b> / ' + points.ascendancy_max : '') +
    (points.weapon_set_max
      ? ' · I <b>' + points.weapon_set_1 + '</b> / II <b>' + points.weapon_set_2 + '</b>' +
        ((points.weapon_set_count ?? 2) >= 3 || (points.weapon_set_3 ?? 0) > 0 ? ' / III <b>' + (points.weapon_set_3 ?? 0) + '</b>' : '') +
        ' of ' + points.weapon_set_max
      : '')
}

function treeSigmaHtml(report: PlannerReport) {
  const sigma = sumLines(allocatedLines(report))
  return '<h4>Σ Allocated modifiers</h4>' +
    (sigma.length ? '<ul>' + sigma.map(row => '<li>' + e(row.text) + (row.count > 1 ? '<small>×' + row.count + '</small>' : '') + '</li>').join('') + '</ul>' :
      '<p class="muted">No allocated modifiers yet.</p>')
}

function specBar(report: PlannerReport, busy: boolean) {
  const specs = report.sets.tree
  const active = specs.choices.find(row => row.id === specs.active)
  const off = busy ? ' disabled' : ''
  return '<div class="planner-spec-bar"><select id="planner-spec" aria-label="Passive tree"' + off + ' title="Passive tree in use">' +
    specOptionsHtml(report) + '</select>' +
    '<details class="planner-menu"><summary class="button icon-only" title="Manage passive trees" aria-label="Manage passive trees">' + icon('more', 15) + '</summary>' +
    '<div class="planner-menu-list is-left">' +
    '<button type="button" data-action="planner-spec:new"' + off + '>' + icon('plus', 15) + 'New empty tree</button>' +
    '<button type="button" data-action="planner-spec:copy"' + off + '>' + icon('copy', 15) + 'Copy this tree</button>' +
    '<form class="planner-menu-rename" id="planner-spec-form"><label class="field" for="planner-spec-name">Rename</label><div>' +
    '<input id="planner-spec-name" name="name" maxlength="100" value="' + e(active?.name ?? '') + '"' + off + '>' +
    '<button type="submit" class="button"' + off + '>Save</button></div></form>' +
    '<button type="button" class="is-danger" data-action="planner-spec:reset"' + off + '>' + icon('refresh', 15) + 'Reset all passives</button>' +
    '<button type="button" class="is-danger" data-action="planner-spec:delete"' + (busy || specs.choices.length < 2 ? ' disabled' : '') + '>' + icon('close', 15) + 'Delete this tree</button>' +
    '</div></details></div>'
}

function hasThreeWeaponSets(report: PlannerReport) {
  return (report.points.weapon_set_count ?? 2) >= 3 || (report.points.weapon_set_3 ?? 0) > 0
}

function treeModeButtons(report: PlannerReport) {
  const labels = hasThreeWeaponSets(report) ? ['Normal', 'Set I', 'Set II', 'Set III'] : ['Normal', 'Set I', 'Set II']
  return labels.map((label, mode) =>
    '<button type="button" class="is-set-' + mode + '" data-action="planner-tree-mode:' + mode + '" aria-pressed="' +
    (treeState.allocMode === mode) + '" title="' + setNames[mode] + ' allocation">' + label + '</button>').join('')
}

function quickFilters() {
  return '<div class="planner-tree-quick" data-no-poe-terms><div role="group" aria-label="Quick-filter passives">' +
    TREE_QUICK_FILTERS.map(({ label, short, query }) => '<button type="button" data-action="planner-tree-filter:' + query +
      '" aria-pressed="' + (treeState.quickFilter === query) + '" title="' + label + '">' + short + '</button>').join('') +
    '</div>' + referenceAction('poe.ninja builds', 'https://poe.ninja/poe2/builds') + '</div>'
}

function heatbarControls(busy: boolean) {
  const [showOffence, showDefence] = heatChannels()
  const legend = (kind: string, label: string) =>
    '<i class="is-' + kind + '" title="' + label + '" role="img" aria-label="' + label + ' intensity"></i>'
  return '<label class="sr-only" for="planner-heat-metric">Heatmap metric</label>' + metricSelect(busy, 'planner-heat-metric') +
    (!power.metric ? '<select id="planner-heat-side" aria-label="Heatmap shows">' + (['offence', 'defence', 'both'] as const).map(side =>
      '<option value="' + side + '"' + (treeState.heatSide === side ? ' selected' : '') + '>' + { offence: 'Offence', defence: 'Defence', both: 'Both' }[side] + '</option>').join('') + '</select>' : '') +
    '<div class="planner-tree-segment" role="group" aria-label="Heatmap scale">' + (['per', 'total'] as const).map(mode =>
      '<button type="button" data-action="planner-heat-mode:' + mode + '" aria-pressed="' + (treeState.heatMode === mode) + '">' +
      (mode === 'per' ? 'Per pt' : 'Total') + '</button>').join('') + '</div>' +
    '<button type="button" class="button" data-action="planner-heat-taken" aria-pressed="' + treeState.heatTaken +
    '" title="Mark allocated passives with a low refund cost">Taken</button>' +
    '<span class="planner-heat-legend">Low' + (showOffence ? legend('offence', power.metric ? 'Selected metric' : 'Offence') : '') +
    (showDefence ? legend('defence', 'Defence') : '') + 'High</span>'
}

function heatbarStatus(report: PlannerReport, busy: boolean) {
  if (power.measuring) return 'Measuring passives with PoB2…'
  if (power.report === report) return power.rows.length + ' passives measured'
  return '<button type="button" class="button" data-action="planner-power-run"' + (busy ? ' disabled' : '') + '>Refresh heatmap</button>'
}

/** Toolbar, canvas host and side panels for the Passive tree tab. */
export function plannerTreeTab(report: PlannerReport, busy: boolean) {
  if (!hasThreeWeaponSets(report) && treeState.allocMode === 3) treeState.allocMode = 0
  return '<div class="planner-tree-shell' + (treeState.fullscreen ? ' is-fullscreen' : '') + '">' +
    '<div class="planner-tree-tools" role="toolbar" aria-label="Passive tree tools">' + specBar(report, busy) +
    '<div class="planner-tree-search-wrap">' +
      '<input type="search" id="planner-tree-search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="planner-tree-results" aria-keyshortcuts="/ Control+F" value="' + e(treeState.query) + '" placeholder="Search passives…" title="Search passives (/ or Ctrl+F)" aria-label="Search passives">' +
      '<span class="planner-tree-matches" id="planner-tree-matches" aria-live="polite"></span>' +
    '</div>' +
    '<div class="planner-tree-attr" role="group" aria-label="Attribute nodes allocate as">' + attributeNames.map((name, index) =>
      '<button type="button" data-action="planner-tree-attr:' + (index + 1) + '" aria-pressed="' + (treeState.attribute === index + 1) + '" title="Attribute nodes allocate as ' + name + ' (' + (index + 1) + ')">' +
      name.slice(0, 3) + '</button>').join('') + '</div>' +
    '<div id="planner-tree-modes" class="planner-tree-segment planner-tree-modes" role="group" aria-label="Passive allocation mode" data-no-poe-terms data-ws-count="' +
      (hasThreeWeaponSets(report) ? 3 : 2) + '"' + (report.points.weapon_set_max > 0 ? '' : ' hidden') + '>' + treeModeButtons(report) + '</div>' +
    '<button type="button" class="button" data-action="planner-tree-sigma" aria-pressed="' + treeState.sigma + '" title="Sum of allocated modifiers (S)">Σ Stats</button>' +
    '<button type="button" class="button" data-action="planner-tree-heat" aria-pressed="' + treeState.heat + '"' +
      (!treeState.heat && power.report !== report && busy && !power.measuring ? ' disabled' : '') +
      ' title="Colour passives by node power (H)">' + icon('pulse', 15) + 'Heatmap</button>' +
    (report.jewels.some(row => row.radius) ? '<button type="button" class="button" data-action="planner-tree-rings" aria-pressed="' + treeState.rings +
      '" title="Jewel radius rings (R)">' + icon('target', 15) + 'Jewel rings</button>' : '') +
    '<button type="button" class="button" data-action="planner-tree-power" aria-pressed="' + treeState.powerOpen + '" title="Power report (P)">' + icon('value', 15) + 'Power report</button>' +
    '<button type="button" class="button" data-action="planner-tree-fullscreen" aria-pressed="' + treeState.fullscreen + '" title="Fullscreen (F)">' + icon(treeState.fullscreen ? 'close' : 'map', 15) + (treeState.fullscreen ? 'Exit' : 'Fullscreen') + '</button>' +
    (treeState.compare ? '<span class="planner-tree-legend" role="note"><i class="is-here"></i>Only this build<i class="is-there"></i>Only ' + e(treeState.compare.name) +
      '<button type="button" class="icon-button" data-action="planner-compare-tree" aria-label="Hide the compared build" title="Hide the compared build">' + icon('close', 13) + '</button></span>' : '') +
    '</div><div class="planner-tree-subbar">' + quickFilters() +
    '<span class="planner-tree-points">' + treePointsHtml(report) + '</span></div>' +
    '<div class="planner-tree-heatbar" data-no-poe-terms' + (treeState.heat ? '' : ' hidden') + '><div id="planner-tree-heat-controls">' +
      heatbarControls(busy) + '</div><span id="planner-tree-heat-status" role="status">' + heatbarStatus(report, busy) + '</span></div>' +
    '<div id="planner-tree-results" class="planner-tree-results" role="listbox" aria-label="Matching passives" hidden></div>' +
    '<div id="planner-tree-live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>' +
    '<div class="planner-tree-body"><div class="planner-tree-canvas" id="planner-tree" tabindex="0" role="application" aria-label="Passive skill tree. Drag to pan, scroll to zoom, click a passive to allocate or refund it.">' +
    '<canvas></canvas><div class="planner-tree-tip" role="tooltip" hidden></div><p class="planner-tree-loading muted">Loading the passive tree…</p>' +
    '<div class="planner-tree-hint" aria-hidden="true">Drag pan · Scroll zoom · Click allocate · 1/2/3 attr · ? keys</div>' +
    '<div class="planner-tree-zoom" role="group" aria-label="Passive tree zoom">' +
    '<button type="button" class="button" data-action="planner-tree-zoom:out" aria-label="Zoom out">−</button>' +
    '<button type="button" class="button" data-action="planner-tree-fit" title="Recenter on allocated passives">Fit</button>' +
    '<button type="button" class="button" data-action="planner-tree-zoom:in" aria-label="Zoom in">+</button>' +
    '<span id="planner-tree-zoom-pct" aria-live="polite">—</span></div></div>' +
    '<aside class="planner-tree-inspector" id="planner-tree-inspector" aria-label="Selected passive details" hidden></aside>' +
    '<aside class="planner-tree-sigma" id="planner-tree-sigma" data-scroll-key="planner-tree-sigma" aria-label="Allocated modifiers"' +
      (treeState.sigma ? '' : ' hidden') + '>' + (treeState.sigma ? treeSigmaHtml(report) : '') + '</aside></div>' +
    '<div id="planner-tree-power-wrap" data-scroll-key="planner-tree-power"' + (treeState.powerOpen ? '' : ' hidden') + '>' +
      (treeState.powerOpen ? powerReport(report, busy) : '') + '</div></div>'
}

function metricSelect(busy: boolean, id = 'planner-power-metric') {
  return '<select id="' + id + '" aria-label="Node power metric"' + (busy ? ' disabled' : '') + '>' + powerMetrics.map(([key, label]) =>
    '<option value="' + key + '"' + (power.metric === key ? ' selected' : '') + '>' + e(label) + '</option>').join('') + '</select>'
}

const filters: [PowerFilter, string][] = [['untaken', 'Untaken'], ['notable', 'Notables'], ['keystone', 'Keystones'], ['small', 'Small'], ['taken', 'Taken']]
const sorts: [PowerSort, string][] = [['name', 'Passive'], ['points', 'Points'], ['value', 'Value'], ['per', 'Per point']]

/** Sortable table of node power, the same measurements as PoB2's power report. */
export function powerReport(report: PlannerReport, busy: boolean) {
  const fresh = power.report === report
  const head = '<div class="pob-card-head"><h3>' + icon('value', 16) + 'Power report</h3><div class="planner-power-controls">' + metricSelect(busy) +
    '<button type="button" class="button' + (fresh ? '' : ' primary') + '" data-action="planner-power-run"' + (busy ? ' disabled' : '') + '>' + (fresh ? 'Recalculate' : 'Calculate') + '</button></div></div>'
  if (!fresh) return '<section class="pob-card planner-power">' + head + '<p class="muted">' + (power.report ? 'The build changed since the last measurement. ' : '') +
    'Calculate to rank every passive by what it adds, with the points needed to reach it.</p></section>'
  const rows = powerTable(power.rows, power.metric, treeState.powerFilter, treeState.powerSort)
  const combined = !power.metric
  const shown = (value: number) => combined ? signedFmt(value * 100, 1) : signedFmt(value)
  return '<section class="pob-card planner-power">' + head +
    '<div class="quick-chips" role="group" aria-label="Filter passives">' + filters.map(([key, label]) =>
      '<button type="button" data-action="planner-power-filter:' + key + '" aria-pressed="' + (treeState.powerFilter === key) + '"' + (treeState.powerFilter === key ? ' class="active"' : '') + '>' + label + '</button>').join('') + '</div>' +
    '<p class="fine">' + (combined ? 'Offence is the percentage change in DPS; defence is PoB2’s combined defence score. ' : '') +
      (treeState.powerFilter === 'taken' ? 'Taken passives show what refunding them and their dependents would cost.' :
        combined ? 'Value measures the passive itself; per point divides it by the points needed to reach it.' : 'Value includes every passive on the path.') + '</p>' +
    '<div class="table-wrap"><table class="planner-power-table"><thead><tr>' + sorts.map(([key, label]) =>
      '<th scope="col"' + (treeState.powerSort === key ? ' aria-sort="' + (key === 'name' || key === 'points' ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-action="planner-power-sort:' + key + '">' + label + '</button></th>').join('') +
    (combined ? '<th scope="col">Defence</th>' : '') + '</tr></thead><tbody>' +
    rows.slice(0, 150).map(row => {
      const value = combined ? row.offence ?? 0 : powerValue(row, power.metric)
      return '<tr><th scope="row"><button type="button" class="link-button" data-action="planner-tree-focus:' + row.id + '">' + e(row.name) + '</button>' +
        '<small>' + e(nodeKindLabel(row.kind) + (row.ascendancy ? ' · ' + row.ascendancy : '')) + '</small></th><td>' + row.distance + '</td>' +
        '<td class="' + (value > 0 ? 'positive' : value < 0 ? 'negative' : '') + '">' + e(shown(value)) + '</td>' +
        '<td>' + e(shown(value / Math.max(1, row.distance))) + '</td>' +
        (combined ? '<td class="' + ((row.defence ?? 0) > 0 ? 'positive' : (row.defence ?? 0) < 0 ? 'negative' : '') + '">' + e(shown(row.defence ?? 0)) + '</td>' : '') + '</tr>'
    }).join('') + '</tbody></table></div>' +
    (rows.length > 150 ? '<p class="fine">Showing the top 150 of ' + rows.length + '.</p>' : !rows.length ? '<p class="muted">No passives in this filter.</p>' : '') + '</section>'
}

/** Selects and centres a node, including when the tree geometry is still loading. */
export function focusTreeNode(id: number) {
  if (centreOn && activeTree?.host.isConnected) centreOn(id)
  else pendingFocus = id
}
export function redrawTree() { redraw?.() }

/** Puts the camera back on the allocated passives. */
export function fitTree() {
  camera.build = ''
  redraw?.()
}

/** Zooms around the canvas centre without changing the selected passive. */
export function zoomTree(factor: number) {
  if (activeTree?.canvas.isConnected) activeTree.zoom(factor)
}

interface PreparedFrame {
  sx: number; sy: number; w: number; h: number; halfY: number
}

interface PreparedNode {
  node: TreeNode
  id: number
  x: number
  y: number
  iHalf: number
  fHalf: number
  kind: TreeNode['kind']
  allocated: boolean
  otherAsc: boolean
  iconCoords?: [number, number]
  frames?: [PreparedFrame | undefined, PreparedFrame | undefined, PreparedFrame | undefined]
  ascStartFrame?: PreparedFrame
  jewelFrame?: PreparedFrame
  effectCoords?: [number, number]
  heat?: [number, number, number]
  allocMode?: 0 | 1 | 2 | 3
  granted?: boolean
  attrLetter: string
  label?: string
}

function prepFrame(name: string | undefined, half: number): PreparedFrame | undefined {
  const rect = frameRect(name)
  if (!rect) return undefined
  return { sx: rect[0], sy: rect[1], w: rect[2], h: rect[3], halfY: half * rect[3] / rect[2] }
}

/** Mounts the canvas after each render of the Passive tree tab. */
export function mountPlannerTree(report: PlannerReport, hooks: TreeHooks) {
  mounted?.abort()
  activeTree = undefined
  loadingTree = undefined
  redraw = centreOn = undefined
  const host = document.getElementById('planner-tree')
  const canvas = host?.querySelector('canvas')
  const tip = host?.querySelector<HTMLElement>('.planner-tree-tip')
  const zoomLabel = host?.querySelector('#planner-tree-zoom-pct')
  if (!host || !canvas || !tip) return
  const controller = new AbortController()
  mounted = controller
  const { signal } = controller
  const buildId = hooks.buildId()
  loadingTree = { host, buildId, treeVersion: report.tree, report }
  preloadTreeArt()
  loadGeometry(buildId, report.tree).then(data => {
    if (signal.aborted) return
    const latestReport = loadingTree?.host === host ? loadingTree.report : report
    if (loadingTree?.host === host) loadingTree = undefined
    host.querySelector('.planner-tree-loading')?.remove()
    start(data, latestReport)
  }).catch(error => {
    if (loadingTree?.host === host) loadingTree = undefined
    if (signal.aborted) return
    const loading = host.querySelector('.planner-tree-loading')
    if (loading) loading.textContent = 'The passive tree could not be loaded: ' + (error instanceof Error ? error.message : String(error))
  })

  function start(data: TreeGeometry, initialReport: PlannerReport) {
    const { byId, grid, arcs } = indexOf(data)
    const ctx = canvas!.getContext('2d', { alpha: false }) ?? canvas!.getContext('2d')
    if (!ctx) return
    const colors = palette(host!)
    const flat = plannerSettings.performance

    let currentReport = initialReport
    let allocated = new Set<number>()
    let states = nodeStates(currentReport)
    let asc = visibleAscendancies(currentReport)
    const shown = (node: TreeNode) => !node.ascendancy || asc.names.has(node.ascendancy)
    const otherAsc = (node: TreeNode) => Boolean(node.ascendancy && node.ascendancy !== asc.active)
    const reachable = (node: TreeNode) => Boolean(states.get(node.id)?.reachable) && !otherAsc(node)
    let heatRows: Map<number, NodePowerRow> | undefined
    let instantPaths = new Map<number, number[]>()
    let jewelArt = new Map<number, string | undefined>()
    let cls = data.classes.find(row => row.name === currentReport.class)
    let bg = cls?.background
    let startNode = cls?.start !== undefined ? byId.get(cls.start) : undefined
    let ownAsc = cls?.ascendancies?.find(row => row.name === asc.active)
    let ascPortraits = (cls?.ascendancies ?? []).filter(row => asc.names.has(row.name))

    // Pre-compile all visible node metadata and sprite rects ONCE per report change so draw() has zero Map/object lookups.
    let prepared: PreparedNode[] = []
    let effectNodes: PreparedNode[] = []
    let labelCandidates: PreparedNode[] = []
    let iconNodesNormal: PreparedNode[] = []
    let iconNodesDim: PreparedNode[] = []
    let frameNodesNormal: PreparedNode[] = []
    let frameNodesDim: PreparedNode[] = []
    let staticBuckets: Record<'base' | 'ascBase' | 'dim' | 'taken' | 'ascTaken' | 'set1' | 'set2' | 'set3', Path2D>

    const addEdge = (path: Path2D, a: TreeNode, b: TreeNode) => {
      const arc = arcs.get(Math.min(a.id, b.id) + ':' + Math.max(a.id, b.id))
      path.moveTo(a.x, a.y)
      if (arc) {
        const a1 = Math.atan2(a.y - arc.cy, a.x - arc.cx)
        let diff = Math.atan2(b.y - arc.cy, b.x - arc.cx) - a1
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        path.arc(arc.cx, arc.cy, arc.r, a1, a1 + diff, diff < 0)
      } else {
        path.lineTo(b.x, b.y)
      }
    }

    let matches: TreeNode[] = []
    let matchSet = new Set<number>()
    let cache = previews.get(currentReport) ?? (previews.set(currentReport, new Map()), previews.get(currentReport)!)
    let lastPowerRows: typeof power.rows | undefined
    const activeQuery = () => [treeState.query.trim(), treeState.quickFilter].filter(Boolean).join(' ')

    function rebuildReportData(nextReport: PlannerReport) {
      currentReport = nextReport
      allocated = new Set(nextReport.allocated)
      states = nodeStates(nextReport)
      asc = visibleAscendancies(nextReport)
      heatRows = treeState.heat && power.report === nextReport ? new Map(power.rows.map(row => [row.id, row])) : undefined
      const [showOffence, showDefence] = heatChannels()
      const intensities = new Map<number, [number, number, number]>()
      let maxOffence = 1e-9, maxDefence = 1e-9, maxLoss = 1e-9
      for (const [id, row] of heatRows ?? []) {
        const node = byId.get(id)
        if (!node || !shown(node) || otherAsc(node)) continue
        const offence = showOffence ? powerValue(row, power.metric, 'offence', treeState.heatMode) : 0
        const defence = showDefence ? powerValue(row, power.metric, 'defence', treeState.heatMode) : 0
        const loss = Math.max(0, -offence, -defence)
        intensities.set(id, [offence, defence, loss])
        if (row.alloc) maxLoss = Math.max(maxLoss, loss)
        else {
          maxOffence = Math.max(maxOffence, offence)
          maxDefence = Math.max(maxDefence, defence)
        }
      }
      const gain = (value: number, max: number) => value > max * 0.002 ? Math.sqrt(value / max) : 0
      jewelArt = new Map(nextReport.jewels.map(row => [row.node, row.art]))
      cls = data.classes.find(row => row.name === nextReport.class)
      bg = cls?.background
      startNode = cls?.start !== undefined ? byId.get(cls.start) : undefined
      ownAsc = cls?.ascendancies?.find(row => row.name === asc.active)
      ascPortraits = (cls?.ascendancies ?? []).filter(row => asc.names.has(row.name))
      cache = previews.get(nextReport) ?? (previews.set(nextReport, new Map()), previews.get(nextReport)!)

      prepared = []
      effectNodes = []
      labelCandidates = []
      iconNodesNormal = []
      iconNodesDim = []
      frameNodesNormal = []
      frameNodesDim = []

      for (const node of data.nodes) {
        if (!shown(node)) continue
        const isAllocated = allocated.has(node.id)
        const isOtherAsc = otherAsc(node)
        const iHalf = iconHalf(node)
        const fHalf = frameHalf(node)
        const st = states.get(node.id)
        const iconName = (isAllocated ? st?.icon : undefined) ?? node.icon
        const measure = intensities.get(node.id)
        const heat: PreparedNode['heat'] = measure && (isAllocated
          ? [0, 0, treeState.heatTaken ? Math.max(0, 1 - 2 * Math.sqrt(measure[2] / maxLoss)) * 0.6 : 0]
          : [gain(measure[0], maxOffence), gain(measure[1], maxDefence), 0])
        let attrLetter = ''
        if (node.attribute && isAllocated && !hasIcon(st?.icon)) {
          const nm = st?.name ?? ''
          attrLetter = nm.startsWith('Str') ? 'S' : nm.startsWith('Dex') ? 'D' : nm.startsWith('Int') ? 'I' : ''
        }
        const p: PreparedNode = {
          node,
          id: node.id,
          x: node.x,
          y: node.y,
          iHalf,
          fHalf,
          kind: node.kind,
          allocated: isAllocated,
          otherAsc: isOtherAsc,
          iconCoords: node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart' && node.kind !== 'Socket' ? iconCoords(iconName) : undefined,
          frames: node.frames ? [prepFrame(node.frames[0], fHalf), prepFrame(node.frames[1], fHalf), prepFrame(node.frames[2], fHalf)] : undefined,
          ascStartFrame: node.kind === 'AscendClassStart' ? prepFrame('AscendancyMiddle', node.frame ?? 50) : undefined,
          jewelFrame: node.kind === 'Socket' && isAllocated ? prepFrame(jewelArt.get(node.id), iHalf * 0.82) : undefined,
          effectCoords: node.effect ? effectCoords(node.effect) : undefined,
          heat,
          allocMode: st?.alloc_mode,
          granted: st?.granted,
          attrLetter,
          label: node.kind === 'Keystone' || node.kind === 'Notable' ? (st?.name ?? node.name) : undefined,
        }
        prepared.push(p)
        if (p.effectCoords) effectNodes.push(p)
        if (p.label) labelCandidates.push(p)
        if (node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart' && node.kind !== 'Socket') {
          if (isOtherAsc) iconNodesDim.push(p)
          else iconNodesNormal.push(p)
        }
        if (node.kind !== 'ClassStart') {
          if (isOtherAsc) frameNodesDim.push(p)
          else frameNodesNormal.push(p)
        }
      }

      staticBuckets = {
        base: new Path2D(),
        ascBase: new Path2D(),
        dim: new Path2D(),
        taken: new Path2D(),
        ascTaken: new Path2D(),
        set1: new Path2D(),
        set2: new Path2D(),
        set3: new Path2D(),
      }
      for (const p of prepared) {
        const node = p.node
        for (const otherId of node.edges) {
          if (otherId < node.id) continue
          const other = byId.get(otherId)
          if (!other || !shown(other)) continue
          if (Boolean(node.ascendancy) !== Boolean(other.ascendancy) || (node.kind === 'ClassStart' && other.kind === 'AscendClassStart')) continue
          const a = p.allocated, b = allocated.has(other.id)
          const modeA = p.allocMode ?? 0, modeB = states.get(otherId)?.alloc_mode ?? 0
          const sameSet = !modeA || !modeB || modeA === modeB
          const mode = modeA || modeB
          const ascLine = Boolean(node.ascendancy)
          const bucket = a && b && sameSet
            ? staticBuckets[mode === 1 ? 'set1' : mode === 2 ? 'set2' : mode === 3 ? 'set3' : ascLine ? 'ascTaken' : 'taken']
            : p.otherAsc
              ? staticBuckets.dim
              : ascLine
                ? staticBuckets.ascBase
                : staticBuckets.base
          addEdge(bucket, node, other)
        }
      }

      matches = searchTree(data, states, activeQuery(), shown)
      matchSet = new Set(matches.map(node => node.id))
      lastPowerRows = treeState.heat && power.report === nextReport ? power.rows : undefined
    }

    let hoverPath2D: Path2D | undefined
    function rebuildHoverPath2D(provisional: number[]) {
      if (!hoverPath.size) { hoverPath2D = undefined; return }
      const p2d = new Path2D()
      if (provisional.length) {
        const first = byId.get(provisional[0])!
        const root = first.edges.map(id => byId.get(id)).find(node => {
          if (!node || !allocated.has(node.id) || node.ascendancy !== first.ascendancy) return false
          const mode = states.get(node.id)?.alloc_mode
          return !hoverMode || !mode || mode === hoverMode
        })
        if (root) addEdge(p2d, root, first)
        for (let index = 1; index < provisional.length; index++) {
          addEdge(p2d, byId.get(provisional[index - 1])!, byId.get(provisional[index])!)
        }
        hoverPath2D = p2d
        return
      }
      for (const id of hoverPath) {
        const node = byId.get(id)
        if (!node || !shown(node)) continue
        for (const otherId of node.edges) {
          const other = byId.get(otherId)
          if (!other || !shown(other)) continue
          if (Boolean(node.ascendancy) !== Boolean(other.ascendancy) || (node.kind === 'ClassStart' && other.kind === 'AscendClassStart')) continue
          const inA = hoverPath.has(otherId)
          if (inA && otherId < id) continue
          if (!inA && !allocated.has(otherId)) continue
          addEdge(p2d, node, other)
        }
      }
      hoverPath2D = p2d
    }

    let hover: TreeNode | undefined
    let hoverPath = new Set<number>()
    let hoverRefund = false
    let hoverMode: 0 | 1 | 2 | 3 = 0
    let pulse: { id: number; until: number } | undefined
    let width = 0
    let height = 0
    let canvasRect: DOMRect | undefined
    let tipWidth = 260
    let tipHeight = 120
    let frame = 0
    let hoverFrame = 0
    let interacting = false
    let settleTimer = 0
    let pattern: CanvasPattern | undefined

    rebuildReportData(report)

    // Padded offscreen backing layer: pan, zoom, and hover blit this in <0.5 ms (locked 60+ FPS).
    const layerCanvas = document.createElement('canvas')
    const layerCtx = layerCanvas.getContext('2d', { alpha: false }) ?? layerCanvas.getContext('2d')
    const layer = { valid: false, cx: 0, cy: 0, scale: 0, ratio: 1, cssW: 0, cssH: 0 }

    function invalidateLayer() {
      layer.valid = false
      schedule()
    }

    function markInteracting() {
      interacting = true
      if (settleTimer) clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => {
        interacting = false
        settleTimer = 0
        if (!layer.valid || Math.abs(camera.scale / (layer.scale || 1) - 1) > 1e-4) {
          layer.valid = false
          schedule()
        }
      }, 90)
    }

    function fit() {
      const main = data.nodes.filter(node => allocated.has(node.id) && !node.ascendancy && node.kind !== 'ClassStart')
      const startNodes = data.nodes.filter(node => node.kind === 'ClassStart' && (node.start as string[] | undefined)?.includes(currentReport.class))
      const frameNodes = main.length >= 2 ? main : startNodes.length ? startNodes : data.nodes.filter(node => !node.ascendancy)
      const xs = frameNodes.map(node => node.x)
      const ys = frameNodes.map(node => node.y)
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
      const spanX = Math.max(5200, right - left + 2400)
      const spanY = Math.max(4000, bottom - top + 2400)
      camera.x = (left + right) / 2
      camera.y = (top + bottom) / 2
      camera.scale = Math.min(width / spanX, height / spanY)
      camera.build = buildId
    }

    function resize() {
      const rect = host!.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      canvasRect = rect
      const ratio = window.devicePixelRatio || 1
      width = rect.width
      height = rect.height
      const nextW = Math.max(1, Math.round(width * ratio))
      const nextH = Math.max(1, Math.round(height * ratio))
      if (canvas!.width !== nextW || canvas!.height !== nextH) {
        canvas!.width = nextW
        canvas!.height = nextH
      }
      if (camera.build !== buildId || !camera.scale) fit()
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
      layer.valid = false
      draw()
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw)
    }

    const toWorld = (sx: number, sy: number) => ({ x: (sx - width / 2) / camera.scale + camera.x, y: (sy - height / 2) / camera.scale + camera.y })

    function zoomAt(factor: number, x = width / 2, y = height / 2) {
      const before = toWorld(x, y)
      camera.scale = Math.max(0.012, Math.min(1.5, camera.scale * factor))
      camera.x = before.x - (x - width / 2) / camera.scale
      camera.y = before.y - (y - height / 2) / camera.scale
      markInteracting()
      schedule()
    }

    function renderStaticLayer(ratio: number) {
      if (!layerCtx) return
      const s = camera.scale
      // Pad 1.8x around viewport (capped for GPU memory safety) so panning stays inside the cached bitmap.
      const maxCssW = Math.floor(3840 / ratio)
      const maxCssH = Math.floor(2560 / ratio)
      const cssW = Math.max(width, Math.min(maxCssW, Math.round(width * 1.8)))
      const cssH = Math.max(height, Math.min(maxCssH, Math.round(height * 1.8)))
      const pxW = Math.max(1, Math.round(cssW * ratio))
      const pxH = Math.max(1, Math.round(cssH * ratio))
      if (layerCanvas.width !== pxW || layerCanvas.height !== pxH) {
        layerCanvas.width = pxW
        layerCanvas.height = pxH
      }
      layer.cx = camera.x
      layer.cy = camera.y
      layer.scale = s
      layer.ratio = ratio
      layer.cssW = cssW
      layer.cssH = cssH

      const c = layerCtx
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.fillStyle = '#07080b'
      c.fillRect(0, 0, pxW, pxH)
      const tile = flat ? undefined : backgroundImage()
      if (tile) {
        pattern ??= c.createPattern(tile, 'repeat') ?? undefined
        if (pattern) {
          pattern.setTransform(new DOMMatrix().scale(ratio * 0.5))
          c.fillStyle = pattern
          c.fillRect(0, 0, pxW, pxH)
        }
      }
      c.setTransform(ratio * s, 0, 0, ratio * s, ratio * (cssW * 0.5 - camera.x * s), ratio * (cssH * 0.5 - camera.y * s))
      c.imageSmoothingEnabled = true
      c.imageSmoothingQuality = flat ? 'low' : 'medium'

      const invS = 1 / s
      const margin = 400
      const vLeft = camera.x - cssW * 0.5 * invS - margin
      const vRight = camera.x + cssW * 0.5 * invS + margin
      const vTop = camera.y - cssH * 0.5 * invS - margin
      const vBottom = camera.y + cssH * 0.5 * invS + margin
      const px = (value: number) => value * invS

      // Class portrait in the centre ring.
      if (bg && bg.x >= vLeft - bg.size * 2 && bg.x <= vRight + bg.size * 2 && bg.y >= vTop - bg.size * 2 && bg.y <= vBottom + bg.size * 2) {
        const portrait = classImage(ownAsc?.image ?? bg.image) ?? classImage(bg.image)
        if (portrait) c.drawImage(portrait, bg.x - bg.size, bg.y - bg.size, bg.size * 2, bg.size * 2)
        const active = ringActiveImage()
        if (active && startNode && bg.active) {
          c.save()
          c.translate(bg.x, bg.y)
          c.rotate(Math.PI / 2 + Math.atan2(startNode.y - bg.y, startNode.x - bg.x))
          c.drawImage(active, -bg.active, -bg.active, bg.active * 2, bg.active * 2)
          c.restore()
        }
        const ring = ringImage()
        if (ring && bg.ring) c.drawImage(ring, bg.x - bg.ring, bg.y - bg.ring, bg.ring * 2, bg.ring * 2)
      }
      for (let i = 0; i < ascPortraits.length; i++) {
        const row = ascPortraits[i]
        if (row.x < vLeft - row.size || row.x > vRight + row.size || row.y < vTop - row.size || row.y > vBottom + row.size) continue
        const portrait = classImage(row.image)
        if (!portrait) continue
        c.globalAlpha = row.name === asc.active ? 1 : 0.45
        c.drawImage(portrait, row.x - row.size, row.y - row.size, row.size * 2, row.size * 2)
      }
      c.globalAlpha = 1

      // Notable and keystone glows sit under connectors.
      const effectsImg = !heatRows && !flat ? effectSheet() : undefined
      if (effectsImg) {
        const eLeft = vLeft - 380, eRight = vRight + 380, eTop = vTop - 380, eBottom = vBottom + 380
        for (let i = 0; i < effectNodes.length; i++) {
          const p = effectNodes[i]
          if (p.x < eLeft || p.x > eRight || p.y < eTop || p.y > eBottom) continue
          c.globalAlpha = p.otherAsc ? 0.08 : p.allocated ? 0.9 : 0.12
          const ec = p.effectCoords!
          c.drawImage(effectsImg, ec[0], ec[1], EFFECT_CELL, EFFECT_CELL, p.x - 380, p.y - 380, 760, 760)
        }
        c.globalAlpha = 1
      }

      // Pre-baked connectors.
      c.lineCap = 'round'
      const stroke = (path: Path2D, color: string, world: number, minPx: number) => {
        c.strokeStyle = color
        c.lineWidth = Math.max(world, minPx * invS)
        c.stroke(path)
      }
      stroke(staticBuckets.dim, '#2a2418', 16, 0.8)
      stroke(staticBuckets.base, '#4a4030', 20, 1.2)
      stroke(staticBuckets.base, '#17130d', 10, 0)
      stroke(staticBuckets.ascBase, '#3b3b3b', 18, 1)
      stroke(staticBuckets.ascBase, '#0b0b0b', 9, 0)
      if (!flat) {
        stroke(staticBuckets.taken, 'rgba(224,183,104,0.24)', 42, 4.5)
        stroke(staticBuckets.ascTaken, 'rgba(224,183,104,0.18)', 38, 4.0)
      }
      stroke(staticBuckets.taken, '#c79f55', 24, 2.2)
      stroke(staticBuckets.ascTaken, '#9c8551', 22, 2)
      stroke(staticBuckets.taken, '#fff2cc', 9, 0.9)
      stroke(staticBuckets.ascTaken, '#e8dcb8', 8, 0.8)
      for (const mode of [1, 2, 3] as const) {
        const path = mode === 1 ? staticBuckets.set1 : mode === 2 ? staticBuckets.set2 : staticBuckets.set3
        if (!flat) stroke(path, mix(setColors[mode], 0.24), 42, 4.5)
        stroke(path, setColors[mode], 24, 2.2)
      }

      // Static jewel radius rings (when Jewel rings toggle is on).
      if (treeState.rings) {
        for (let i = 0; i < currentReport.jewels.length; i++) {
          const jewel = currentReport.jewels[i]
          const node = byId.get(jewel.node)
          if (!jewel.radius || !node) continue
          const { inner, outer } = jewel.radius
          c.beginPath()
          c.arc(node.x, node.y, outer, 0, Math.PI * 2)
          if (inner > 0) c.arc(node.x, node.y, inner, 0, Math.PI * 2, true)
          c.fillStyle = mix(colors.info, 0.08)
          c.fill('evenodd')
          c.strokeStyle = mix(colors.info, 0.6)
          c.lineWidth = px(1.5)
          c.stroke()
        }
      }

      // Paint halos on the cached layer so pointer motion never rebuilds gradients.
      if (heatRows) for (const p of prepared) {
        if (!p.heat || p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
        for (const [channel, strength] of p.heat.entries()) {
          if (strength <= 0) continue
          const shades = heatColors[channel]
          const r = Math.max(px(6), p.fHalf * (1.1 + 1.15 * strength))
          const x = p.x + (p.heat[0] && p.heat[1] ? (channel === 0 ? -0.24 : 0.24) * r : 0)
          const gradient = c.createRadialGradient(x, p.y, 0, x, p.y, r)
          gradient.addColorStop(0, mix(shades[0], strength))
          gradient.addColorStop(0.38, mix(shades[1], strength * 0.94))
          gradient.addColorStop(0.63, mix(shades[2], strength * 0.67))
          gradient.addColorStop(0.84, mix(shades[3], strength * 0.27))
          gradient.addColorStop(1, mix(shades[3], 0))
          c.fillStyle = gradient
          c.fillRect(x - r, p.y - r, 2 * r, 2 * r)
        }
      }

      // Passives from pre-baked dim/lit atlases.
      const litSheet = iconSheet()
      const dimSheet = flat ? litSheet : dimIconSheet()
      const fSheet = frameSheet()

      const drawIconList = (list: PreparedNode[], alpha: number) => {
        if (!list.length) return
        c.globalAlpha = alpha
        for (let i = 0; i < list.length; i++) {
          const p = list[i]
          if (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
          const lit = p.allocated || p.granted
          const sheet = lit ? litSheet : dimSheet
          const ic = p.iconCoords
          if (sheet && ic) {
            const h = p.iHalf
            c.drawImage(sheet, ic[0], ic[1], ICON_CELL, ICON_CELL, p.x - h, p.y - h, h * 2, h * 2)
          } else {
            c.beginPath()
            c.arc(p.x, p.y, p.iHalf, 0, Math.PI * 2)
            c.fillStyle = lit ? '#8a7442' : '#211c15'
            c.fill()
          }
        }
      }
      drawIconList(iconNodesNormal, 1)
      drawIconList(iconNodesDim, 0.4)

      const drawFrameList = (list: PreparedNode[], alpha: number) => {
        if (!list.length) return
        c.globalAlpha = alpha
        for (let i = 0; i < list.length; i++) {
          const p = list[i]
          if (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
          const st = p.allocated || p.granted ? 2 : 0
          if (p.kind === 'AscendClassStart') {
            const af = p.ascStartFrame
            if (fSheet && af) {
              const fh = p.node.frame ?? 50
              c.drawImage(fSheet, af.sx, af.sy, af.w, af.h, p.x - fh, p.y - af.halfY, fh * 2, af.halfY * 2)
            }
          } else {
            const fr = p.frames?.[st]
            if (fSheet && fr) {
              const fh = p.fHalf
              c.drawImage(fSheet, fr.sx, fr.sy, fr.w, fr.h, p.x - fh, p.y - fr.halfY, fh * 2, fr.halfY * 2)
            } else {
              c.beginPath()
              c.arc(p.x, p.y, p.iHalf, 0, Math.PI * 2)
              c.strokeStyle = st === 2 ? '#e3c27a' : '#5a4e39'
              c.lineWidth = Math.max(invS, p.iHalf * 0.18)
              c.stroke()
            }
            const jf = p.jewelFrame
            if (fSheet && jf) {
              const jh = p.iHalf * 0.82
              c.drawImage(fSheet, jf.sx, jf.sy, jf.w, jf.h, p.x - jh, p.y - jf.halfY, jh * 2, jf.halfY * 2)
            }
          }
          if (p.attrLetter && s > 0.08) {
            c.fillStyle = '#f5e7c0'
            c.font = '700 ' + p.iHalf * 1.1 + 'px Segoe UI, sans-serif'
            c.textAlign = 'center'; c.textBaseline = 'middle'
            c.fillText(p.attrLetter, p.x, p.y + p.iHalf * 0.05)
          }
        }
      }
      drawFrameList(frameNodesNormal, 1)
      drawFrameList(frameNodesDim, 0.4)
      c.globalAlpha = 1
      for (const p of prepared) {
        if ((!p.allocMode && !p.granted) || p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
        const ring = (color: string, pad: number, line: number) => {
          c.strokeStyle = color
          c.lineWidth = px(line)
          c.beginPath()
          c.arc(p.x, p.y, p.fHalf + px(pad), 0, Math.PI * 2)
          c.stroke()
        }
        if (p.allocMode) ring(setColors[p.allocMode], 2, 1.6)
        if (p.granted) {
          ring('#5bd6c4', 4.5, 3.2)
          ring('#dfc28a', 1, 1.3)
        }
      }

      if (matchSet.size) {
        c.lineWidth = px(2.5)
        c.strokeStyle = colors.info
        const pad = px(5)
        for (const id of matchSet) {
          const node = byId.get(id)
          if (!node || node.x < vLeft || node.x > vRight || node.y < vTop || node.y > vBottom) continue
          c.beginPath(); c.arc(node.x, node.y, frameHalf(node) + pad, 0, Math.PI * 2); c.stroke()
        }
      }
      const compared = treeState.compare?.nodes
      if (compared) {
        c.lineWidth = px(2.5)
        const pad = px(3)
        for (let i = 0; i < prepared.length; i++) {
          const p = prepared[i]
          if (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
          const theirs = compared.has(p.id)
          if (p.allocated === theirs) continue
          c.strokeStyle = p.allocated ? colors.amber : colors.info
          c.setLineDash(p.allocated ? [] : [px(4), px(3)])
          c.beginPath(); c.arc(p.x, p.y, p.fHalf + pad, 0, Math.PI * 2); c.stroke()
        }
        c.setLineDash([])
      }
      if (s >= 0.15 && labelCandidates.length) {
        c.font = '600 ' + px(11.5) + 'px Segoe UI, sans-serif'
        c.textAlign = 'center'; c.textBaseline = 'top'
        c.lineJoin = 'round'
        c.lineWidth = px(3)
        c.strokeStyle = 'rgba(5,6,9,0.85)'
        const yOff = px(3)
        for (let i = 0; i < labelCandidates.length; i++) {
          const p = labelCandidates[i]
          if (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue
          const y = p.y + p.fHalf + yOff
          c.globalAlpha = p.otherAsc ? 0.5 : 1
          c.strokeText(p.label!, p.x, y)
          c.fillStyle = p.allocated ? '#f0d9a0' : '#b9b2a4'
          c.fillText(p.label!, p.x, y)
        }
        c.globalAlpha = 1
      }
      layer.valid = true
    }

    let lastZoom = 0
    function draw() {
      frame = 0
      const ratio = window.devicePixelRatio || 1
      const s = camera.scale
      if (zoomLabel && lastZoom !== s) {
        lastZoom = s
        const text = fmt(s * 100, 1) + '%'
        if (zoomLabel.textContent !== text) zoomLabel.textContent = text
      }
      const invS = 1 / s
      const viewL = camera.x - width * 0.5 * invS
      const viewR = camera.x + width * 0.5 * invS
      const viewT = camera.y - height * 0.5 * invS
      const viewB = camera.y + height * 0.5 * invS

      let needsBake = !layer.valid || layer.ratio !== ratio
      if (!needsBake) {
        const sr = s / layer.scale
        const scaleOk = interacting ? (sr >= 0.55 && sr <= 1.85) : Math.abs(sr - 1) < 1e-4
        const layerHalfW = (layer.cssW * 0.5) / layer.scale
        const layerHalfH = (layer.cssH * 0.5) / layer.scale
        const covered = viewL >= layer.cx - layerHalfW && viewR <= layer.cx + layerHalfW &&
          viewT >= layer.cy - layerHalfH && viewB <= layer.cy + layerHalfH
        if (!scaleOk || !covered) needsBake = true
      }
      if (needsBake) renderStaticLayer(ratio)

      const c = ctx!
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.fillStyle = '#07080b'
      c.fillRect(0, 0, canvas!.width, canvas!.height)

      c.setTransform(ratio * s, 0, 0, ratio * s, ratio * (width * 0.5 - camera.x * s), ratio * (height * 0.5 - camera.y * s))
      c.imageSmoothingEnabled = true
      c.imageSmoothingQuality = interacting ? 'low' : 'medium'

      // 1) Blit the entire static passive tree in ONE GPU drawImage call!
      const worldW = layer.cssW / layer.scale
      const worldH = layer.cssH / layer.scale
      c.drawImage(layerCanvas, layer.cx - worldW * 0.5, layer.cy - worldH * 0.5, worldW, worldH)

      // 2) Draw only tiny dynamic overlays: hover path, hovered jewel radius, hover/pulse ring.
      const px = (value: number) => value * invS
      if (hoverPath2D) {
        c.lineCap = 'round'
        c.strokeStyle = hoverRefund ? '#b5523d' : setColors[hoverMode]
        c.lineWidth = Math.max(22, 2.2 * invS)
        c.stroke(hoverPath2D)
        c.strokeStyle = hoverRefund ? '#ffb4a0' : '#fbf5dc'
        c.lineWidth = Math.max(9, 0.9 * invS)
        c.stroke(hoverPath2D)
      }
      if (hover && !treeState.rings && hover.kind === 'Socket') {
        const jewel = currentReport.jewels.find(row => row.node === hover!.id)
        if (jewel?.radius) {
          c.beginPath()
          c.arc(hover.x, hover.y, jewel.radius.outer, 0, Math.PI * 2)
          if (jewel.radius.inner > 0) c.arc(hover.x, hover.y, jewel.radius.inner, 0, Math.PI * 2, true)
          c.fillStyle = mix(colors.info, 0.08)
          c.fill('evenodd')
          c.strokeStyle = mix(colors.info, 0.6)
          c.lineWidth = px(1.5)
          c.stroke()
        }
      }
      const now = performance.now()
      const pulseNode = pulse && pulse.until > now ? byId.get(pulse.id) : undefined
      const selected = treeState.selectedNode !== undefined ? byId.get(treeState.selectedNode) : undefined
      if (selected) {
        const pad = px(9)
        c.save()
        c.strokeStyle = colors.info
        c.lineWidth = px(2.5)
        c.beginPath(); c.arc(selected.x, selected.y, frameHalf(selected) + pad, 0, Math.PI * 2); c.stroke()
        c.strokeStyle = colors.text
        c.lineWidth = px(1.5)
        c.setLineDash([px(5), px(3)])
        c.beginPath(); c.arc(selected.x, selected.y, frameHalf(selected) + pad + px(4), 0, Math.PI * 2); c.stroke()
        c.restore()
      }
      if (hover || pulseNode) {
        c.strokeStyle = colors.text
        c.lineWidth = px(2)
        const pad = px(7)
        if (hover) { c.beginPath(); c.arc(hover.x, hover.y, frameHalf(hover) + pad, 0, Math.PI * 2); c.stroke() }
        if (pulseNode && pulseNode !== hover) { c.beginPath(); c.arc(pulseNode.x, pulseNode.y, frameHalf(pulseNode) + pad, 0, Math.PI * 2); c.stroke() }
      }
      if (pulseNode) schedule()
    }

    function hit(sx: number, sy: number) {
      const point = toWorld(sx, sy)
      let best: TreeNode | undefined
      let bestDistSq = Infinity
      const extra = 6 / camera.scale
      const cx = Math.floor(point.x / 400), cy = Math.floor(point.y / 400)
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const bucket = grid.get(gx + ',' + gy)
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const node = bucket[i]
          if (!shown(node)) continue
          const dx = node.x - point.x, dy = node.y - point.y
          const distSq = dx * dx + dy * dy
          const limit = reach(node) + extra
          if (distSq <= limit * limit && distSq < bestDistSq) { best = node; bestDistSq = distSq }
        }
      }
      return best
    }

    const brushMode = (node: TreeNode) => {
      const mode = !hasThreeWeaponSets(currentReport) && treeState.allocMode === 3 ? 0 : treeState.allocMode
      return currentReport.points.weapon_set_max > 0 && weaponSetEligible(node) ? mode : 0
    }
    const changesMode = (node: TreeNode) => allocated.has(node.id) && weaponSetEligible(node) &&
      currentReport.points.weapon_set_max > 0 && (states.get(node.id)?.alloc_mode ?? 0) !== brushMode(node)

    function passiveOp(node: TreeNode): Extract<PlannerOp, { kind: 'passive' }> {
      const taken = allocated.has(node.id)
      const allocate = !taken || changesMode(node)
      return { kind: 'passive', node: node.id, allocate, ...(allocate ? { alloc_mode: brushMode(node) } : {}),
        ...(!taken ? { attribute: treeState.attribute } : {}) }
    }

    function previewKey(node: TreeNode) {
      const op = passiveOp(node)
      return node.id + ':' + (op.allocate ? 'a:' + op.alloc_mode + ':' + (op.attribute ?? '') : 'r')
    }

    function instantPath(node: TreeNode) {
      if (allocated.has(node.id) || !reachable(node) || !editableNode(node)) return []
      const hit = instantPaths.get(node.id)
      if (hit) return hit
      const mode = brushMode(node)
      const path = shortestPathToNode(data, allocated, node.id, step => {
        if (!shown(step) || step.ascendancy !== node.ascendancy) return false
        if (!allocated.has(step.id)) return editableNode(step) && reachable(step)
        const stepMode = states.get(step.id)?.alloc_mode
        return !mode || !stepMode || stepMode === mode
      })
      instantPaths.set(node.id, path)
      return path
    }

    const previewTimers = new Map<string, number>()
    const pendingPreviews = new WeakMap<PlannerReport, Set<string>>()
    let tipAt = { x: 0, y: 0 }

    function positionTip() {
      if (!hover || tip!.hidden) return
      const left = Math.max(8, Math.min(tipAt.x + 18, width - tipWidth - 8))
      const top = tipAt.y + 18 + tipHeight > height - 8 ? Math.max(8, tipAt.y - tipHeight - 14) : tipAt.y + 18
      tip!.style.transform = 'translate3d(' + Math.round(left) + 'px,' + Math.round(top) + 'px,0)'
    }

    function updateTipContent() {
      if (!hover) {
        tip!.hidden = true
        updateSidebarPreview(currentReport, null)
        return
      }
      const node = hover
      const taken = allocated.has(node.id)
      const preview = cache.get(previewKey(node))
      const heat = heatRows?.get(node.id)
      const pendingPath = preview ? [] : instantPath(node)
      const switching = changesMode(node)
      tip!.innerHTML = tooltipHtml(node, states.get(node.id), preview, { allocated: taken, reachable: reachable(node), other: otherAsc(node),
        busy: hooks.busy(), report: currentReport, heat, instantPoints: pendingPath.length, switchMode: switching ? brushMode(node) : undefined })
      tip!.hidden = false
      const box = tip!.getBoundingClientRect()
      tipWidth = box.width || 260
      tipHeight = box.height || 120
      positionTip()
      const ready = preview && !('error' in preview) ? preview : undefined
      const path = ready?.nodes ?? pendingPath
      hoverPath = new Set(path)
      hoverRefund = taken && !switching
      hoverMode = brushMode(node)
      updateSidebarPreview(currentReport, !hooks.busy() ? ready?.calculations ?? ready?.stats ?? null : null)
      rebuildHoverPath2D(pendingPath)
      schedule()
    }

    function requestPreview(node: TreeNode) {
      if (!editableNode(node) || otherAsc(node) || (!allocated.has(node.id) && !reachable(node)) || hooks.busy()) return
      const key = previewKey(node)
      const targetReport = currentReport
      const targetCache = cache
      let pending = pendingPreviews.get(targetReport)
      if (!pending) pendingPreviews.set(targetReport, pending = new Set())
      if (targetCache.has(key) || previewTimers.has(key) || pending.has(key)) return
      const requests = pending
      previewTimers.set(key, window.setTimeout(() => {
        previewTimers.delete(key)
        if (signal.aborted || !host!.isConnected || currentReport !== targetReport || hooks.busy() ||
          (hover !== node && treeState.selectedNode !== node.id) || previewKey(node) !== key) return
        requests.add(key)
        plannerApi.preview(buildId, passiveOp(node)).then(result => { targetCache.set(key, result) }, error => {
          targetCache.set(key, { error: error instanceof Error ? error.message : String(error) })
        }).finally(() => {
          requests.delete(key)
          if (signal.aborted || !host!.isConnected || currentReport !== targetReport || previewKey(node) !== key) return
          if (hover === node) updateTipContent()
          if (treeState.selectedNode === node.id) renderInspector()
        })
      }, 140))
    }

    function setHover(node: TreeNode | undefined) {
      if (node === hover) {
        if (node) positionTip()
        return
      }
      hover = node
      hoverPath = new Set()
      hoverPath2D = undefined
      host!.dataset.hover = node ? String(node.id) : ''
      canvas!.style.cursor = node && (editableNode(node) || otherAsc(node)) ? 'pointer' : 'grab'
      if (node) requestPreview(node)
      updateTipContent()
      schedule()
    }

    function activate(node: TreeNode, secondary: boolean) {
      if (hooks.busy()) return
      const name = states.get(node.id)?.name ?? node.name
      if (otherAsc(node)) {
        const choice = currentReport.ascendancies.choices.find(row => row.name === node.ascendancy)
        if (choice) {
          pulse = { id: node.id, until: performance.now() + 260 }
          schedule()
          hooks.apply({ kind: 'ascendancy', id: choice.id }, 'Ascendancy · ' + choice.name)
        }
        return
      }
      if (!editableNode(node)) return
      const taken = allocated.has(node.id)
      if (secondary) {
        if (node.attribute && taken) {
          pulse = { id: node.id, until: performance.now() + 260 }
          schedule()
          hooks.apply({ kind: 'passive', node: node.id, allocate: true, attribute: treeState.attribute }, name + ' → ' + attributeNames[treeState.attribute - 1])
        }
        return
      }
      if (!taken && !reachable(node)) return
      pulse = { id: node.id, until: performance.now() + 260 }
      schedule()
      const op = passiveOp(node)
      const label = changesMode(node) ? name + ' → ' + setNames[brushMode(node)] :
        (op.allocate ? 'Allocate ' : 'Refund ') + name + (op.alloc_mode ? ' · ' + setNames[op.alloc_mode] : '')
      hooks.apply(op, label)
    }

    const pointerLocal = (event: { clientX: number; clientY: number }) => {
      const rect = canvasRect ?? (canvasRect = canvas!.getBoundingClientRect())
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }

    let drag: { x: number; y: number; cx: number; cy: number; moved: boolean; id: number } | undefined
    // Only the canvas captures pointers. The floating controls are siblings of it.
    canvas!.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      canvasRect = canvas!.getBoundingClientRect()
      canvas!.setPointerCapture(event.pointerId)
      drag = { x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y, moved: false, id: event.pointerId }
    }, { signal })
    canvas!.addEventListener('pointermove', event => {
      tipAt = pointerLocal(event)
      if (drag && drag.id === event.pointerId) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y
        if (!drag.moved && dx * dx + dy * dy > 16) { drag.moved = true; setHover(undefined); canvas!.style.cursor = 'grabbing' }
        if (drag.moved) {
          camera.x = drag.cx - dx / camera.scale
          camera.y = drag.cy - dy / camera.scale
          markInteracting()
          schedule()
          return
        }
      }
      if (hover) positionTip()
      if (!hoverFrame) {
        hoverFrame = requestAnimationFrame(() => {
          hoverFrame = 0
          if (!drag?.moved) setHover(hit(tipAt.x, tipAt.y))
        })
      }
    }, { signal })
    function finishDrag(event: PointerEvent, allowActivate: boolean) {
      const current = drag
      drag = undefined
      try {
        if (canvas!.hasPointerCapture(event.pointerId)) canvas!.releasePointerCapture(event.pointerId)
      } catch {}
      if (!current || current.id !== event.pointerId) return
      const local = pointerLocal(event)
      const node = hit(local.x, local.y)
      canvas!.style.cursor = node && (editableNode(node) || otherAsc(node)) ? 'pointer' : 'grab'
      if (allowActivate && !current.moved && node) activate(node, false)
    }
    canvas!.addEventListener('pointerup', event => finishDrag(event, true), { signal })
    canvas!.addEventListener('pointercancel', event => finishDrag(event, false), { signal })
    canvas!.addEventListener('pointerleave', () => {
      if (hoverFrame) { cancelAnimationFrame(hoverFrame); hoverFrame = 0 }
      if (!drag) setHover(undefined)
    }, { signal })
    canvas!.addEventListener('contextmenu', event => {
      event.preventDefault()
      const local = pointerLocal(event)
      const node = hit(local.x, local.y)
      if (node) activate(node, true)
    }, { signal })
    canvas!.addEventListener('wheel', event => {
      event.preventDefault()
      const local = pointerLocal(event)
      const factor = Math.exp(-Math.max(-300, Math.min(300, event.deltaY)) * 0.0016)
      zoomAt(factor, local.x, local.y)
    }, { passive: false, signal })
    host!.addEventListener('keydown', event => {
      if (event.target !== host || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key === '+' || event.key === '=' || event.key === '-') {
        event.preventDefault()
        return zoomAt(event.key === '-' ? 1 / 1.25 : 1.25)
      }
      const step = 120 / camera.scale
      const keys: Record<string, () => void> = {
        ArrowLeft: () => { camera.x -= step }, ArrowRight: () => { camera.x += step }, ArrowUp: () => { camera.y -= step }, ArrowDown: () => { camera.y += step },
        r: () => { treeState.rings = !treeState.rings; document.querySelector('[data-action="planner-tree-rings"]')?.setAttribute('aria-pressed', String(treeState.rings)); layer.valid = false },
        '1': () => setAttribute(1), '2': () => setAttribute(2), '3': () => setAttribute(3),
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const run = keys[key]
      if (!run) return
      event.preventDefault()
      run()
      markInteracting()
      schedule()
    }, { signal })

    // Invalidate cached canvasRect if the page scrolls.
    const clearRect = () => { canvasRect = undefined }
    window.addEventListener('scroll', clearRect, { passive: true, capture: true, signal })

    function setAttribute(value: 1 | 2 | 3) {
      treeState.attribute = value
      document.querySelectorAll<HTMLElement>('[data-action^="planner-tree-attr:"]').forEach(button =>
        button.setAttribute('aria-pressed', String(button.dataset.action === 'planner-tree-attr:' + value)))
      if (hover) { requestPreview(hover); updateTipContent() }
      const sel = treeState.selectedNode !== undefined ? byId.get(treeState.selectedNode) : undefined
      if (sel) { requestPreview(sel); renderInspector() }
    }

    const search = document.getElementById('planner-tree-search') as HTMLInputElement | null
    const count = document.getElementById('planner-tree-matches')
    const resultsBox = document.getElementById('planner-tree-results')
    const inspectorBox = document.getElementById('planner-tree-inspector')
    const liveBox = document.getElementById('planner-tree-live')
    const shell = host!.closest('.planner-tree-shell')!

    inspectorBox?.addEventListener('click', event => {
      const btn = (event.target as Element | null)?.closest('button')
      if (!btn) return
      if (btn.id === 'planner-node-action') {
        const node = treeState.selectedNode !== undefined ? byId.get(treeState.selectedNode) : undefined
        if (node) {
          treeState.restoreInspectorFocus = true
          activate(node, false)
        }
      } else if (btn.id === 'planner-node-close') {
        treeState.selectedNode = undefined
        renderInspector()
        schedule()
        search?.focus({ preventScroll: true })
      }
    }, { signal })

    resultsBox?.addEventListener('click', event => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[role="option"]')
      if (!btn) return
      const id = Number(btn.dataset.nodeId)
      const node = byId.get(id)
      if (node) selectNode(node, true)
    }, { signal })

    function updatePressed(action: string, value: boolean | string | number) {
      shell.querySelectorAll<HTMLButtonElement>('[data-action="' + action + '"], [data-action^="' + action + ':"]').forEach(button =>
        button.setAttribute('aria-pressed', String(typeof value === 'boolean' ? value : button.dataset.action === action + ':' + value)))
    }

    const announceTree = (msg: string) => {
      if (!liveBox) return
      liveBox.textContent = ''
      if (msg) requestAnimationFrame(() => { if (liveBox) liveBox.textContent = msg })
    }

    function nodeStatusInfo(node: TreeNode, pathPoints?: number) {
      const name = states.get(node.id)?.name ?? node.name
      const info = describePassiveAction({
        name,
        ascendancy: node.ascendancy,
        attribute: node.attribute,
        allocated: allocated.has(node.id),
        reachable: reachable(node),
        otherAsc: otherAsc(node),
        editable: editableNode(node),
        attributeName: attributeNames[treeState.attribute - 1],
        pathPoints,
        usedPoints: currentReport.points.used,
        availablePoints: currentReport.points.available,
        ascUsed: currentReport.points.ascendancy,
        ascMax: currentReport.points.ascendancy_max,
      })
      if (!changesMode(node)) return info
      const mode = setNames[brushMode(node)]
      return { ...info, actionLabel: 'Move to ' + mode, ariaLabel: 'Move ' + name + ' to ' + mode,
        previewHeading: 'Projected build change (' + mode + ')', budgetNote: '' }
    }

    function renderInspector(moveFocus = false) {
      if (!inspectorBox) return
      const node = treeState.selectedNode !== undefined ? byId.get(treeState.selectedNode) : undefined
      if (!node || !shown(node)) {
        inspectorBox.hidden = true
        inspectorBox.innerHTML = ''
        return
      }
      const prevFocusId = document.activeElement instanceof HTMLElement && inspectorBox.contains(document.activeElement)
        ? document.activeElement.id : ''
      const state = states.get(node.id)
      const jewel = jewelDetails(currentReport.jewels.find(row => row.node === node.id), currentReport)
      const name = state?.name ?? node.name
      const lines = state?.lines ?? node.lines ?? []
      const kind = nodeKindLabel(node.kind, node.attribute)
      const preview = cache.get(previewKey(node))
      const pathPts = preview && !('error' in preview) ? preview.path : instantPath(node).length || undefined
      const info = nodeStatusInfo(node, pathPts)
      const busyNow = hooks.busy()
      let previewHtml = ''
      if (info.eligible) {
        if (busyNow) previewHtml = '<div class="planner-node-section"><h5 class="planner-node-subhead">Projected build change</h5><p class="fine">Calculating with PoB2…</p></div>'
        else if (preview && 'error' in preview) previewHtml = '<div class="planner-node-section"><h5 class="planner-node-subhead">Projected build change</h5><p class="fine">' + e(preview.error) + '</p></div>'
        else if (preview) {
          previewHtml = '<div class="planner-node-section"><h5 class="planner-node-subhead">' + e(info.previewHeading) + '</h5>' +
            (previewDeltaList(currentReport, preview) || '<p class="fine">No change to headline stats.</p>') + '</div>'
        } else {
          previewHtml = '<div class="planner-node-section"><h5 class="planner-node-subhead">Projected build change</h5><p class="fine">Previewing with PoB2…</p></div>'
        }
      }
      const badgeMatch = /^([▲▼◆●○]\s*)(.*)$/.exec(info.badge)
      const badgeHtml = badgeMatch
        ? '<span aria-hidden="true">' + e(badgeMatch[1]) + '</span>' + e(badgeMatch[2])
        : e(info.badge)
      inspectorBox.hidden = false
      inspectorBox.innerHTML =
        '<div class="planner-node-head">' +
          '<div><span class="verdict-tag ' + info.tone + '"><span aria-hidden="true">◆ </span>Selected · ' + badgeHtml + '</span>' +
          '<h4 id="planner-node-title" tabindex="-1">' + e(name) + '</h4>' +
          '<small class="muted">' + e(kind + (node.ascendancy ? ' · ' + node.ascendancy : '')) + '</small>' + passiveBadges(state) + '</div>' +
          '<button type="button" id="planner-node-close" class="icon-button" aria-label="Close passive details" title="Close passive details">' + icon('close', 14) + '</button>' +
        '</div>' +
        '<div class="planner-node-section"><h5 class="planner-node-subhead">Passive effect</h5>' +
          (lines.length ? '<ul class="planner-node-lines">' + lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '<p class="fine">No stat lines listed.</p>') +
        '</div>' +
        previewHtml +
        (info.budgetNote ? '<p class="planner-node-budget' + (info.overBudget ? ' is-over' : '') + '">' + e(info.budgetNote) + '</p>' : '') +
        '<div class="planner-node-actions">' +
          '<button type="button" id="planner-node-action" class="button' + (info.eligible ? ' primary' : '') + '" aria-label="' + e(info.ariaLabel) + '"' +
          (busyNow || !info.eligible ? ' disabled' : '') + '>' + e(info.actionLabel) + '</button>' +
          (jewel ? '<button type="button" class="button" data-action="planner-tree-jewel:' + jewel.id + '">Inspect in Gear</button>' : '') +
        '</div>'
      if (moveFocus) {
        const target = (info.eligible ? document.getElementById('planner-node-action') : document.getElementById('planner-node-title')) as HTMLElement | null
        target?.focus({ preventScroll: true })
      } else if (prevFocusId) {
        document.getElementById(prevFocusId)?.focus({ preventScroll: true })
      }
    }

    function selectNode(node: TreeNode, moveFocus = false) {
      treeState.selectedNode = node.id
      centre(node.id)
      requestPreview(node)
      renderInspector(moveFocus)
      const name = states.get(node.id)?.name ?? node.name
      const info = nodeStatusInfo(node)
      announceTree('Selected ' + name + ', ' + info.badge.replace(/^[▲▼◆●○]\s*/, '') + '.')
    }

    function renderSearchResults() {
      if (!resultsBox || !search) return
      const hasQuery = Boolean(activeQuery())
      if (!hasQuery) {
        resultsBox.hidden = true
        resultsBox.innerHTML = ''
        search.setAttribute('aria-expanded', 'false')
        search.removeAttribute('aria-activedescendant')
        return
      }
      if (!matches.length) {
        resultsBox.hidden = false
        resultsBox.innerHTML = '<p class="fine" role="status" aria-live="polite">No matching passives found.</p>'
        search.setAttribute('aria-expanded', 'false')
        search.removeAttribute('aria-activedescendant')
        return
      }
      const shownMatches = matches.slice(0, 20)
      const activeIdx = treeState.matchCursor >= 0 && treeState.matchCursor < shownMatches.length ? treeState.matchCursor : 0
      treeState.matchCursor = activeIdx
      resultsBox.hidden = false
      search.setAttribute('aria-expanded', 'true')
      search.setAttribute('aria-activedescendant', 'planner-tree-opt-' + activeIdx)
      resultsBox.innerHTML = shownMatches.map((node, idx) => {
        const st = states.get(node.id)
        const name = st?.name ?? node.name
        const firstLine = (st?.lines ?? node.lines ?? [])[0] ?? ''
        const kind = nodeKindLabel(node.kind, node.attribute)
        const info = nodeStatusInfo(node)
        const isAct = idx === activeIdx
        return '<button type="button" id="planner-tree-opt-' + idx + '" tabindex="-1" role="option" aria-selected="' + isAct +
          '" class="planner-tree-opt' + (isAct ? ' is-active-opt' : '') + '" data-node-id="' + node.id + '">' +
          '<span class="planner-tree-opt-main"><b>' + e(name) + '</b><small class="muted">' + e(kind + (node.ascendancy ? ' · ' + node.ascendancy : '')) + '</small>' +
          (firstLine ? '<span class="planner-tree-opt-line">' + e(firstLine) + '</span>' : '') + '</span>' +
          '<span class="verdict-tag ' + info.tone + '">' + e(info.badge) + '</span></button>'
      }).join('') + (matches.length > shownMatches.length ? '<p class="fine">Showing first ' + shownMatches.length + ' of ' + matches.length + ' matches. Refine search to narrow.</p>' : '')
    }

    const updateCount = () => {
      if (count) count.textContent = activeQuery() ? matches.length + (matches.length === 1 ? ' match' : ' matches') : ''
    }
    function updateMatches() {
      matches = searchTree(data, states, activeQuery(), shown)
      matchSet = new Set(matches.map(node => node.id))
      updateCount()
      renderSearchResults()
      invalidateLayer()
    }
    updateCount()
    renderSearchResults()
    if (treeState.selectedNode !== undefined) {
      const existing = byId.get(treeState.selectedNode)
      if (existing) {
        const restore = treeState.restoreInspectorFocus && !hooks.busy()
        if (restore) treeState.restoreInspectorFocus = false
        requestPreview(existing)
        renderInspector(restore)
      }
    }
    search?.addEventListener('input', () => {
      treeState.query = search.value
      treeState.matchCursor = 0
      updateMatches()
    }, { signal })
    search?.addEventListener('keydown', event => {
      if (event.key === 'Escape' && activeQuery()) {
        event.preventDefault()
        if (treeState.query) treeState.query = ''
        else {
          treeState.quickFilter = ''
          updatePressed('planner-tree-filter', '')
        }
        treeState.matchCursor = -1
        search.value = treeState.query
        updateMatches()
        return
      }
      const opts = resultsBox ? [...resultsBox.querySelectorAll<HTMLButtonElement>('[role="option"]')] : []
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && opts.length) {
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = (treeState.matchCursor + delta + opts.length) % opts.length
        treeState.matchCursor = next
        opts.forEach((opt, i) => {
          opt.classList.toggle('is-active-opt', i === next)
          opt.setAttribute('aria-selected', String(i === next))
        })
        search.setAttribute('aria-activedescendant', 'planner-tree-opt-' + next)
        opts[next]?.scrollIntoView({ block: 'nearest' })
        const node = matches[next]
        if (node) centre(node.id)
        if (count) count.textContent = (next + 1) + ' of ' + matches.length
        return
      }
      if (event.key !== 'Enter' || !matches.length) return
      event.preventDefault()
      const idx = treeState.matchCursor >= 0 && treeState.matchCursor < matches.length ? treeState.matchCursor : 0
      const picked = matches[idx]
      if (picked) selectNode(picked, true)
      if (count) count.textContent = (idx + 1) + ' of ' + matches.length
    }, { signal })

    function centre(id: number) {
      const node = byId.get(id)
      if (!node) return
      camera.x = node.x
      camera.y = node.y
      camera.scale = Math.max(camera.scale, 0.16)
      pulse = { id, until: performance.now() + 1600 }
      schedule()
    }

    redraw = () => { if (camera.build !== buildId) fit(); invalidateLayer() }
    centreOn = id => {
      host!.scrollIntoView({ block: 'nearest' })
      const node = byId.get(id)
      if (node) selectNode(node, true)
      else centre(id)
    }
    const heatScaleKey = () => [treeState.heat, treeState.heatMode, treeState.heatSide, treeState.heatTaken, power.metric].join('|')
    const heatControlKey = () => power.metric + '|' + treeState.heatSide
    const reportControlKey = () => [treeState.powerOpen, treeState.powerFilter, treeState.powerSort, treeState.heatSide, power.metric].join('|')
    const specSigFor = (r: PlannerReport) => r.sets.tree.active + ':' + r.sets.tree.choices.map(c => c.id + '=' + c.name).join('|')
    let lastHeatScale = heatScaleKey()
    let lastHeatControls = heatControlKey()
    let lastDrawerControls = reportControlKey()
    let lastHeatStatus = ''
    let lastSigma = treeState.sigma
    let lastQuick = treeState.quickFilter
    let lastBrush = treeState.allocMode
    let lastAttr = treeState.attribute
    let lastSpecSig = specSigFor(initialReport)
    let lastDrawerRows = power.report === initialReport ? power.rows : undefined
    activeTree = {
      host: host!,
      canvas: canvas!,
      buildId,
      treeVersion: initialReport.tree,
      zoom: zoomAt,
      sync(nextReport, busy) {
        const reportChanged = nextReport !== currentReport
        const freshRows = power.report === nextReport ? power.rows : undefined
        const heatChanged = (treeState.heat ? freshRows : undefined) !== lastPowerRows || heatScaleKey() !== lastHeatScale
        const brushChanged = treeState.allocMode !== lastBrush
        const attrChanged = treeState.attribute !== lastAttr
        host!.classList.toggle('is-busy', busy)
        if (reportChanged || brushChanged) instantPaths.clear()
        if (reportChanged || heatChanged) {
          lastHeatScale = heatScaleKey()
          if (reportChanged) {
            hoverPath = new Set()
            hoverPath2D = undefined
          }
          rebuildReportData(nextReport)
          layer.valid = false
        }
        if (reportChanged) {
          previewTimers.forEach(timer => clearTimeout(timer))
          previewTimers.clear()
          const pointsEl = document.querySelector('.planner-tree-points')
          if (pointsEl) pointsEl.innerHTML = treePointsHtml(nextReport)
          const modes = document.getElementById('planner-tree-modes')
          const wsCount = hasThreeWeaponSets(nextReport) ? '3' : '2'
          if (wsCount !== '3' && treeState.allocMode === 3) treeState.allocMode = 0
          if (modes) {
            modes.hidden = nextReport.points.weapon_set_max <= 0
            if (modes.dataset.wsCount !== wsCount) {
              modes.dataset.wsCount = wsCount
              modes.innerHTML = treeModeButtons(nextReport)
            }
          }
          const specEl = document.getElementById('planner-spec') as HTMLSelectElement | null
          const nextSpecSig = specSigFor(nextReport)
          if (specEl && nextSpecSig !== lastSpecSig) {
            lastSpecSig = nextSpecSig
            specEl.innerHTML = specOptionsHtml(nextReport)
          }
          const activeSpec = nextReport.sets.tree.choices.find(row => row.id === nextReport.sets.tree.active)
          const specName = document.getElementById('planner-spec-name') as HTMLInputElement | null
          if (specName && document.activeElement !== specName) specName.value = activeSpec?.name ?? ''
        }
        if (lastQuick !== treeState.quickFilter || (reportChanged && activeQuery())) {
          if (lastQuick !== treeState.quickFilter) treeState.matchCursor = -1
          lastQuick = treeState.quickFilter
          updatePressed('planner-tree-filter', lastQuick)
          updateMatches()
        } else if (reportChanged && !activeQuery()) {
          matches = []
          matchSet.clear()
        }
        if (brushChanged) {
          lastBrush = treeState.allocMode
          updatePressed('planner-tree-mode', lastBrush)
          if (activeQuery()) renderSearchResults()
        }
        const sigma = document.getElementById('planner-tree-sigma')
        if (sigma && (lastSigma !== treeState.sigma || reportChanged)) {
          lastSigma = treeState.sigma
          sigma.hidden = !lastSigma
          sigma.innerHTML = lastSigma ? treeSigmaHtml(nextReport) : ''
        }
        updatePressed('planner-tree-sigma', treeState.sigma)
        updatePressed('planner-tree-power', treeState.powerOpen)
        updatePressed('planner-tree-heat', treeState.heat)
        const heatbar = shell.querySelector<HTMLElement>('.planner-tree-heatbar')
        if (heatbar) heatbar.hidden = !treeState.heat
        if (lastHeatControls !== heatControlKey()) {
          lastHeatControls = heatControlKey()
          const controls = document.getElementById('planner-tree-heat-controls')
          if (controls) controls.innerHTML = heatbarControls(busy)
        }
        updatePressed('planner-heat-mode', treeState.heatMode)
        updatePressed('planner-heat-taken', treeState.heatTaken)
        const status = heatbarStatus(nextReport, busy)
        if (status !== lastHeatStatus) {
          lastHeatStatus = status
          const element = document.getElementById('planner-tree-heat-status')
          if (element) element.innerHTML = status
        }
        if (reportChanged || lastDrawerControls !== reportControlKey() || lastDrawerRows !== freshRows) {
          lastDrawerControls = reportControlKey()
          lastDrawerRows = freshRows
          const powerWrap = document.getElementById('planner-tree-power-wrap')
          if (powerWrap) {
            const focusedAction = document.activeElement instanceof HTMLElement && powerWrap.contains(document.activeElement)
              ? document.activeElement.dataset.action : undefined
            powerWrap.hidden = !treeState.powerOpen
            powerWrap.innerHTML = treeState.powerOpen ? powerReport(nextReport, busy) : ''
            if (focusedAction) powerWrap.querySelector<HTMLButtonElement>('[data-action="' + CSS.escape(focusedAction) + '"]')?.focus({ preventScroll: true })
          }
        }
        const specSelect = document.getElementById('planner-spec') as HTMLSelectElement | null
        if (specSelect) specSelect.disabled = busy
        document.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
          '[data-action="planner-spec:new"], [data-action="planner-spec:copy"], [data-action="planner-spec:reset"], #planner-spec-form button, #planner-spec-name, [data-action="planner-power-run"], #planner-power-metric, #planner-heat-metric',
        ).forEach(el => { el.disabled = busy })
        const specDel = document.querySelector<HTMLButtonElement>('[data-action="planner-spec:delete"]')
        if (specDel) specDel.disabled = busy || nextReport.sets.tree.choices.length < 2
        const heatToggle = shell.querySelector<HTMLButtonElement>('[data-action="planner-tree-heat"]')
        if (heatToggle) heatToggle.disabled = !treeState.heat && !freshRows && busy && !power.measuring
        if (reportChanged || !busy || heatChanged || brushChanged || attrChanged) {
          lastAttr = treeState.attribute
          if (hover) { requestPreview(hover); updateTipContent() }
          if (treeState.selectedNode !== undefined) {
            const existing = byId.get(treeState.selectedNode)
            if (existing) {
              const restore = treeState.restoreInspectorFocus && !busy
              if (restore) treeState.restoreInspectorFocus = false
              requestPreview(existing)
              renderInspector(restore)
            }
          }
        }
        if (reportChanged || heatChanged) {
          if (frame) {
            cancelAnimationFrame(frame)
            frame = 0
          }
          draw()
        }
      },
    }

    const observer = new ResizeObserver(resize)
    observer.observe(host!)
    const stopArt = onArtLoaded(invalidateLayer)
    signal.addEventListener('abort', () => {
      if (activeTree?.host === host) activeTree = undefined
      if (loadingTree?.host === host) loadingTree = undefined
      observer.disconnect()
      stopArt()
      previewTimers.forEach(timer => clearTimeout(timer))
      if (settleTimer) clearTimeout(settleTimer)
      if (frame) cancelAnimationFrame(frame)
      if (hoverFrame) cancelAnimationFrame(hoverFrame)
    })
    resize()
    if (pendingFocus !== undefined) {
      centreOn(pendingFocus)
      pendingFocus = undefined
    }
    canvas!.style.cursor = 'grab'
  }
}

/** Updates an already-mounted passive tree in place with zero canvas teardown or flicker. */
export function syncPlannerTree(report: PlannerReport, buildId: string, busy: boolean) {
  if (loadingTree && loadingTree.host.isConnected && loadingTree.buildId === buildId && loadingTree.treeVersion === report.tree) {
    loadingTree.report = report
    return true
  }
  if (!activeTree || !activeTree.host.isConnected || !activeTree.canvas.isConnected) return false
  if (activeTree.buildId !== buildId || activeTree.treeVersion !== report.tree) return false
  activeTree.sync(report, busy)
  return true
}

/** Runs node power for the open build and keeps the rows for this report. */
export async function measureNodePower(id: string, report: PlannerReport, metric: string) {
  const result = await plannerApi.nodePower(id, metric)
  power.report = report
  power.metric = metric
  power.rows = result.rows
  return result.rows.length
}

export function setPowerMetric(metric: string) {
  if (!powerMetrics.some(row => row[0] === metric)) return false
  if (metric !== power.metric) { power.metric = metric; power.report = undefined; power.rows = [] }
  return true
}
