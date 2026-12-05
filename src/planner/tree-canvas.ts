import type { PobNode } from '../intelligence'
import { e, icon } from '../ui'
import { plannerApi, type PlannerOp, type PlannerPreview, type PlannerReport, type TreeGeometry, type TreeNode } from './api'
import { plannerSettings, signedFmt } from './settings'
import {
  allocatedLines, attributeNames, editableNode, frontier, nodeKindLabel, nodeStates, power, powerMetrics, powerTable, powerValue,
  previewDeltas, searchTree, sumLines, treeState, visibleAscendancies, type PowerFilter, type PowerSort,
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
/** Hover previews per report and node, so moving back over a node is instant. */
const previews = new WeakMap<PlannerReport, Map<string, PlannerPreview | { error: string }>>()

const radius = (node: TreeNode) => node.kind === 'Keystone' ? 52 : node.kind === 'Notable' ? 38 : node.kind === 'Socket' ? 36 :
  node.kind === 'ClassStart' ? 70 : node.kind === 'AscendClassStart' ? 40 : node.attribute ? 22 : 25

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
    surface: css('--warm-surface', '#2a2118'), info: css('--info', '#9dc3e2'), gain: css('--planner-gain', css('--green', '#b0c48f')),
    loss: css('--planner-loss', css('--red', '#eba38b')), text: css('--text', '#e8dfcf'), amber: css('--amber', '#efc982'),
  }
}

function mix(hex: string, alpha: number) {
  const value = hex.startsWith('#') && hex.length === 7 ? hex : '#b0c48f'
  return value + Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0')
}

function tooltipHtml(node: TreeNode, state: PobNode | undefined, preview: PlannerPreview | { error: string } | undefined, context: {
  allocated: boolean; reachable: boolean; asc: string; other: boolean; busy: boolean; report: PlannerReport; heat?: number
}) {
  const name = state?.name ?? node.name
  const lines = state?.lines ?? node.lines ?? []
  const status = context.allocated ? 'Allocated' : context.reachable ? 'Unallocated' : 'Not connected'
  const kind = nodeKindLabel(node.kind, node.attribute)
  let footer = ''
  if (context.other) footer = '<p class="planner-tip-hint">Click to choose ' + e(node.ascendancy ?? '') + ' as the ascendancy.</p>'
  else if (!editableNode(node)) footer = ''
  else if (context.busy) footer = '<p class="planner-tip-hint">Calculating…</p>'
  else if (preview && 'error' in preview) footer = '<p class="planner-tip-hint">' + e(preview.error) + '</p>'
  else if (preview) {
    const deltas = previewDeltas(context.report.stats, preview.stats)
    const points = preview.path ?? 0
    footer = '<p class="planner-tip-points">' + (context.allocated ? 'Refund ' + points + (points === 1 ? ' point' : ' points') :
      'Allocate ' + points + (points === 1 ? ' point' : ' points')) +
      (node.attribute && !context.allocated ? ' · as ' + attributeNames[(preview.attribute ?? treeState.attribute) - 1] : '') + '</p>' +
      (deltas.length ? '<ul class="planner-tip-deltas">' + deltas.map(row => '<li class="' + (row.delta > 0 ? 'is-up' : 'is-down') + '"><span>' + e(row.label) +
        '</span><b>' + e(row.percent !== undefined ? signedFmt(row.percent, 1) + '%' : signedFmt(row.delta, row.digits)) + '</b></li>').join('') + '</ul>' :
        '<p class="planner-tip-hint">No change to the headline stats.</p>') +
      '<p class="planner-tip-hint">' + (context.allocated ? 'Click to refund' : 'Click to allocate') + (node.attribute && context.allocated ? ' · right-click to switch to ' + attributeNames[treeState.attribute - 1] : '') + '</p>'
  } else if (context.reachable || context.allocated) footer = '<p class="planner-tip-hint">Previewing…</p>'
  return '<strong>' + e(name) + '</strong><small>' + e(kind + ' · ' + status + (node.ascendancy ? ' · ' + node.ascendancy : '')) + '</small>' +
    (lines.length ? '<ul class="planner-tip-lines">' + lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') +
    (context.heat !== undefined ? '<p class="planner-tip-hint">Power ' + e(signedFmt(context.heat * (power.metric ? 1 : 100), 1)) + (power.metric ? '' : ' (score)') + '</p>' : '') +
    footer
}

/** Passive tree specs: switch, new, copy, rename and delete, as PoB2's tree manager. */
function specBar(report: PlannerReport, busy: boolean) {
  const specs = report.sets.tree
  const active = specs.choices.find(row => row.id === specs.active)
  const off = busy ? ' disabled' : ''
  return '<form class="planner-spec-bar" id="planner-spec-form"><label class="field" for="planner-spec">Passive tree</label>' +
    '<select id="planner-spec"' + off + '>' + specs.choices.map(row => '<option value="' + row.id + '"' + (row.id === specs.active ? ' selected' : '') + '>' +
      e(row.name) + '</option>').join('') + '</select>' +
    '<input id="planner-spec-name" name="name" maxlength="100" value="' + e(active?.name ?? '') + '" aria-label="Passive tree name"' + off + '>' +
    '<button type="submit" class="button"' + off + '>Rename</button>' +
    '<button type="button" class="button" data-action="planner-spec:new"' + off + '>' + icon('plus', 14) + 'New</button>' +
    '<button type="button" class="button" data-action="planner-spec:copy"' + off + '>' + icon('copy', 14) + 'Copy</button>' +
    '<button type="button" class="button" data-action="planner-spec:delete"' + (busy || specs.choices.length < 2 ? ' disabled' : '') + '>' + icon('close', 14) + 'Delete</button></form>'
}

/** Toolbar, canvas host and side panels for the Passive tree tab. */
export function plannerTreeTab(report: PlannerReport, busy: boolean) {
  const points = report.points
  const fresh = power.report === report
  const metricLabel = powerMetrics.find(row => row[0] === power.metric)?.[1] ?? 'Offence and defence'
  const sigma = treeState.sigma ? sumLines(allocatedLines(report)) : []
  return (treeState.fullscreen ? '' : specBar(report, busy)) + '<div class="planner-tree-shell' + (treeState.fullscreen ? ' is-fullscreen' : '') + '">' +
    '<div class="planner-tree-tools" role="toolbar" aria-label="Passive tree tools">' +
    '<input type="search" id="planner-tree-search" value="' + e(treeState.query) + '" placeholder="Search passives… (Enter to jump)" aria-label="Search passives">' +
    '<span class="planner-tree-matches" id="planner-tree-matches" aria-live="polite"></span>' +
    '<div class="planner-tree-attr" role="group" aria-label="Attribute nodes allocate as">' + attributeNames.map((name, index) =>
      '<button type="button" data-action="planner-tree-attr:' + (index + 1) + '" aria-pressed="' + (treeState.attribute === index + 1) + '" title="Attribute nodes allocate as ' + name + ' (' + (index + 1) + ')">' +
      name.slice(0, 3) + '</button>').join('') + '</div>' +
    '<button type="button" class="button" data-action="planner-tree-fit" title="Recenter on allocated passives">' + icon('crosshair', 15) + 'Recenter</button>' +
    '<button type="button" class="button" data-action="planner-tree-sigma" aria-pressed="' + treeState.sigma + '" title="Sum of allocated modifiers">Σ Stats</button>' +
    '<button type="button" class="button" data-action="planner-tree-heat" aria-pressed="' + treeState.heat + '"' + (busy && !fresh ? ' disabled' : '') + ' title="Colour passives by node power">' + icon('pulse', 15) + 'Heatmap</button>' +
    '<button type="button" class="button" data-action="planner-tree-power" aria-pressed="' + treeState.powerOpen + '">' + icon('value', 15) + 'Power report</button>' +
    '<button type="button" class="button" data-action="planner-tree-fullscreen" aria-pressed="' + treeState.fullscreen + '" title="Fullscreen (F)">' + icon(treeState.fullscreen ? 'close' : 'map', 15) + (treeState.fullscreen ? 'Exit' : 'Fullscreen') + '</button>' +
    '<span class="planner-tree-points"><b>' + points.used + '</b> / ' + (points.available) + ' points' +
    (points.ascendancy_max ? ' · <b>' + points.ascendancy + '</b> / ' + points.ascendancy_max + ' ascendancy' : '') +
    (points.weapon_set_max ? ' · Set I <b>' + points.weapon_set_1 + '</b> · Set II <b>' + points.weapon_set_2 + '</b> / ' + points.weapon_set_max : '') + '</span></div>' +
    (treeState.heat ? '<div class="planner-tree-heatbar"><label for="planner-heat-metric">Node power</label>' + metricSelect(busy, 'planner-heat-metric') +
      (!power.metric ? '<select id="planner-heat-side" aria-label="Heatmap shows">' + (['offence', 'defence', 'both'] as const).map(side =>
        '<option value="' + side + '"' + (treeState.heatSide === side ? ' selected' : '') + '>' + { offence: 'Offence', defence: 'Defence', both: 'Both' }[side] + '</option>').join('') + '</select>' : '') +
      (fresh ? '<span class="muted">' + e(metricLabel) + ' · ' + power.rows.length + ' passives measured</span>' :
        '<button type="button" class="button primary" data-action="planner-power-run"' + (busy ? ' disabled' : '') + '>Calculate node power</button><span class="muted">Measures every passive with PoB2 (a few seconds).</span>') + '</div>' : '') +
    '<div class="planner-tree-body"><div class="planner-tree-canvas" id="planner-tree" tabindex="0" role="application" aria-label="Passive skill tree. Drag to pan, scroll to zoom, click a passive to allocate or refund it.">' +
    '<canvas></canvas><div class="planner-tree-tip" role="tooltip" hidden></div><p class="planner-tree-loading muted">Loading the passive tree…</p></div>' +
    (treeState.sigma ? '<aside class="planner-tree-sigma" aria-label="Allocated modifiers"><h4>Σ Allocated modifiers</h4>' +
      (sigma.length ? '<ul>' + sigma.map(row => '<li>' + e(row.text) + (row.count > 1 ? '<small>×' + row.count + '</small>' : '') + '</li>').join('') + '</ul>' :
        '<p class="muted">No allocated modifiers yet.</p>') + '</aside>' : '') + '</div>' +
    (treeState.powerOpen ? powerReport(report, busy) : '') + '</div>'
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

/** Moves the camera to a node and pulses it, without a re-render. */
export function focusTreeNode(id: number) { centreOn?.(id) }
export function redrawTree() { redraw?.() }

/** Puts the camera back on the allocated passives. */
export function fitTree() {
  camera.build = ''
  redraw?.()
}

/** Mounts the canvas after each render of the Passive tree tab. */
export function mountPlannerTree(report: PlannerReport, hooks: TreeHooks) {
  mounted?.abort()
  redraw = centreOn = undefined
  const host = document.getElementById('planner-tree')
  const canvas = host?.querySelector('canvas')
  const tip = host?.querySelector<HTMLElement>('.planner-tree-tip')
  if (!host || !canvas || !tip) return
  const controller = new AbortController()
  mounted = controller
  const { signal } = controller
  const buildId = hooks.buildId()
  loadGeometry(buildId, report.tree).then(data => {
    if (signal.aborted) return
    host.querySelector('.planner-tree-loading')?.remove()
    start(data)
  }).catch(error => {
    if (signal.aborted) return
    const loading = host.querySelector('.planner-tree-loading')
    if (loading) loading.textContent = 'The passive tree could not be loaded: ' + (error instanceof Error ? error.message : String(error))
  })

  function start(data: TreeGeometry) {
    const { byId, grid, arcs } = indexOf(data)
    const ctx = canvas!.getContext('2d')
    if (!ctx) return
    const colors = palette(host!)
    const flat = plannerSettings.performance
    const allocated = new Set(report.allocated)
    const states = nodeStates(report)
    const edge = frontier(data, allocated)
    const asc = visibleAscendancies(report)
    const shown = (node: TreeNode) => !node.ascendancy || asc.names.has(node.ascendancy)
    const otherAsc = (node: TreeNode) => Boolean(node.ascendancy && node.ascendancy !== asc.active)
    const reachable = (node: TreeNode) => Boolean(states.get(node.id)?.reachable) && !otherAsc(node)
    const heatRows = treeState.heat && power.report === report ? new Map(power.rows.map(row => [row.id, powerValue(row, power.metric)])) : undefined
    const heatMax = heatRows ? Math.max(0.000001, ...[...heatRows.entries()].filter(([id]) => !allocated.has(id)).map(([, value]) => Math.abs(value))) : 1
    let matches = searchTree(data, states, treeState.query, shown)
    let matchSet = new Set(matches.map(node => node.id))
    let hover: TreeNode | undefined
    let hoverPath = new Set<number>()
    let hoverRefund = false
    let pulse: { id: number; until: number } | undefined
    let width = 0
    let height = 0
    let frame = 0

    function fit() {
      const main = data.nodes.filter(node => allocated.has(node.id) && !node.ascendancy && node.kind !== 'ClassStart')
      const startNodes = data.nodes.filter(node => node.kind === 'ClassStart' && (node.start as string[] | undefined)?.includes(report.class))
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
      const ratio = window.devicePixelRatio || 1
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      // The canvas is absolutely positioned, so its pixel size never feeds back into the host's layout.
      canvas!.width = Math.round(width * ratio)
      canvas!.height = Math.round(height * ratio)
      if (camera.build !== buildId || !camera.scale) fit()
      schedule()
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw)
    }

    const toWorld = (sx: number, sy: number) => ({ x: (sx - width / 2) / camera.scale + camera.x, y: (sy - height / 2) / camera.scale + camera.y })

    function draw() {
      frame = 0
      const ratio = window.devicePixelRatio || 1
      ctx!.setTransform(1, 0, 0, 1, 0, 0)
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height)
      const s = camera.scale
      ctx!.setTransform(ratio * s, 0, 0, ratio * s, ratio * (width / 2 - camera.x * s), ratio * (height / 2 - camera.y * s))
      const margin = 200
      const view = { left: camera.x - width / 2 / s - margin, right: camera.x + width / 2 / s + margin, top: camera.y - height / 2 / s - margin, bottom: camera.y + height / 2 / s + margin }
      const inView = (node: TreeNode) => node.x >= view.left && node.x <= view.right && node.y >= view.top && node.y <= view.bottom
      const px = (value: number) => value / s
      const buckets = { base: new Path2D(), dim: new Path2D(), reach: new Path2D(), taken: new Path2D(), path: new Path2D() }
      for (const node of data.nodes) {
        if (!shown(node)) continue
        for (const otherId of node.edges) {
          if (otherId < node.id) continue
          const other = byId.get(otherId)
          if (!other || !shown(other)) continue
          // Class starts link to every ascendancy start across the map; PoB2 does not draw those.
          if (Boolean(node.ascendancy) !== Boolean(other.ascendancy) || node.kind === 'ClassStart' && other.kind === 'AscendClassStart') continue
          if (!inView(node) && !inView(other)) continue
          const a = allocated.has(node.id), b = allocated.has(other.id)
          const inPath = (hoverPath.has(node.id) || hoverPath.has(other.id)) && (hoverPath.has(node.id) || a) && (hoverPath.has(other.id) || b)
          const bucket = inPath ? buckets.path : a && b ? buckets.taken : (a && edge.has(other.id)) || (b && edge.has(node.id)) ? buckets.reach :
            otherAsc(node) ? buckets.dim : buckets.base
          const arc = arcs.get(Math.min(node.id, other.id) + ':' + Math.max(node.id, other.id))
          if (arc) {
            const a1 = Math.atan2(node.y - arc.cy, node.x - arc.cx)
            let diff = Math.atan2(other.y - arc.cy, other.x - arc.cx) - a1
            while (diff > Math.PI) diff -= Math.PI * 2
            while (diff < -Math.PI) diff += Math.PI * 2
            bucket.moveTo(node.x, node.y)
            bucket.arc(arc.cx, arc.cy, arc.r, a1, a1 + diff, diff < 0)
          } else {
            bucket.moveTo(node.x, node.y)
            bucket.lineTo(other.x, other.y)
          }
        }
      }
      ctx!.lineCap = 'round'
      const stroke = (path: Path2D, color: string, widthPx: number, worldMin = 0) => {
        ctx!.strokeStyle = color
        ctx!.lineWidth = Math.max(px(widthPx), worldMin)
        ctx!.stroke(path)
      }
      stroke(buckets.dim, mix(colors.edge, 0.35), 1)
      stroke(buckets.base, colors.edge, 1.4, 6)
      stroke(buckets.reach, mix(colors.gold, 0.55), 1.8, 8)
      if (!flat) { ctx!.shadowColor = colors.light; ctx!.shadowBlur = 8 * ratio }
      stroke(buckets.taken, colors.light, 2.6, 14)
      ctx!.shadowBlur = 0
      if (hoverPath.size) {
        ctx!.setLineDash([px(6), px(4)])
        stroke(buckets.path, hoverRefund ? colors.loss : colors.gain, 3, 14)
        ctx!.setLineDash([])
      }
      const labels: TreeNode[] = []
      for (const node of data.nodes) {
        if (!shown(node) || !inView(node)) continue
        const r = Math.max(radius(node), px(node.kind === 'Notable' || node.kind === 'Keystone' ? 3 : 1.6))
        const taken = allocated.has(node.id)
        const dim = otherAsc(node)
        let fill = taken ? colors.light : colors.surface
        let line = taken ? colors.light : edge.has(node.id) && !dim ? colors.gold : colors.edge
        const heat = heatRows?.get(node.id)
        if (heat !== undefined && !taken && Math.abs(heat) > heatMax * 0.002) {
          // Square root keeps small passives visible next to a few very large notables.
          const t = Math.sqrt(Math.min(1, Math.abs(heat) / heatMax))
          fill = mix(heat > 0 ? colors.gain : colors.loss, 0.3 + 0.7 * t)
          line = mix(heat > 0 ? colors.gain : colors.loss, 0.5 + 0.5 * t)
        }
        if (hoverPath.has(node.id)) line = hoverRefund ? colors.loss : colors.gain
        ctx!.globalAlpha = dim ? 0.38 : 1
        ctx!.beginPath()
        if (node.kind === 'Keystone') {
          ctx!.moveTo(node.x, node.y - r); ctx!.lineTo(node.x + r, node.y); ctx!.lineTo(node.x, node.y + r); ctx!.lineTo(node.x - r, node.y); ctx!.closePath()
        } else if (node.kind === 'Socket') {
          ctx!.rect(node.x - r * 0.8, node.y - r * 0.8, r * 1.6, r * 1.6)
        } else ctx!.arc(node.x, node.y, r, 0, Math.PI * 2)
        ctx!.fillStyle = node.kind === 'ClassStart' || node.kind === 'AscendClassStart' ? colors.surface : fill
        ctx!.fill()
        ctx!.strokeStyle = line
        ctx!.lineWidth = Math.max(px(node.kind === 'Notable' || node.kind === 'Keystone' ? 1.6 : 1), r * 0.16)
        ctx!.stroke()
        if (node.attribute && taken) {
          const name = states.get(node.id)?.name ?? ''
          const letter = name.startsWith('Str') ? 'S' : name.startsWith('Dex') ? 'D' : name.startsWith('Int') ? 'I' : ''
          if (letter && s > 0.08) {
            ctx!.fillStyle = colors.surface
            ctx!.font = '700 ' + r * 1.1 + 'px ' + 'Segoe UI, sans-serif'
            ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle'
            ctx!.fillText(letter, node.x, node.y + r * 0.05)
          }
        }
        ctx!.globalAlpha = 1
        if ((node.kind === 'Keystone' || node.kind === 'Notable' || node.kind === 'AscendClassStart') && s >= 0.13) labels.push(node)
      }
      // Search matches, the hovered node and a focus pulse are drawn on top.
      ctx!.lineWidth = px(2)
      ctx!.strokeStyle = colors.info
      for (const id of matchSet) {
        const node = byId.get(id)
        if (!node || !inView(node)) continue
        ctx!.beginPath(); ctx!.arc(node.x, node.y, radius(node) + px(6), 0, Math.PI * 2); ctx!.stroke()
      }
      for (const node of [hover, pulse && pulse.until > performance.now() ? byId.get(pulse.id) : undefined]) {
        if (!node) continue
        ctx!.strokeStyle = colors.text
        ctx!.lineWidth = px(2)
        ctx!.beginPath(); ctx!.arc(node.x, node.y, radius(node) + px(9), 0, Math.PI * 2); ctx!.stroke()
      }
      if (labels.length) {
        ctx!.font = '600 ' + px(11) + 'px Segoe UI, sans-serif'
        ctx!.textAlign = 'center'; ctx!.textBaseline = 'top'
        for (const node of labels) {
          ctx!.fillStyle = allocated.has(node.id) ? colors.light : colors.muted
          ctx!.globalAlpha = otherAsc(node) ? 0.5 : 1
          ctx!.fillText(states.get(node.id)?.name ?? node.name, node.x, node.y + radius(node) + px(4))
        }
        ctx!.globalAlpha = 1
      }
      if (pulse && pulse.until > performance.now()) schedule()
    }

    function hit(sx: number, sy: number) {
      const point = toWorld(sx, sy)
      let best: TreeNode | undefined
      let bestDistance = Infinity
      const cx = Math.floor(point.x / 400), cy = Math.floor(point.y / 400)
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (const node of grid.get(gx + ',' + gy) ?? []) {
          if (!shown(node)) continue
          const distance = Math.hypot(node.x - point.x, node.y - point.y)
          if (distance <= radius(node) + 8 / camera.scale && distance < bestDistance) { best = node; bestDistance = distance }
        }
      }
      return best
    }

    function previewKey(node: TreeNode) { return node.id + ':' + (allocated.has(node.id) ? 'r' : 'a' + (node.attribute ? treeState.attribute : '')) }
    const cache = previews.get(report) ?? (previews.set(report, new Map()), previews.get(report)!)
    let previewTimer = 0
    let tipAt = { x: 0, y: 0 }

    function showTip() {
      if (!hover) { tip!.hidden = true; return }
      const node = hover
      const taken = allocated.has(node.id)
      const preview = cache.get(previewKey(node))
      const heat = heatRows?.get(node.id)
      tip!.innerHTML = tooltipHtml(node, states.get(node.id), preview, { allocated: taken, reachable: reachable(node), asc: asc.active, other: otherAsc(node),
        busy: hooks.busy(), report, heat })
      tip!.hidden = false
      const box = tip!.getBoundingClientRect()
      const left = Math.min(Math.max(8, tipAt.x + 18), width - box.width - 8)
      const top = tipAt.y + 18 + box.height > height - 8 ? Math.max(8, tipAt.y - box.height - 14) : tipAt.y + 18
      tip!.style.transform = 'translate(' + left + 'px,' + top + 'px)'
      const path = preview && !('error' in preview) ? preview.nodes ?? [] : []
      hoverPath = new Set(path)
      hoverRefund = taken
      schedule()
    }

    function requestPreview(node: TreeNode) {
      clearTimeout(previewTimer)
      if (!editableNode(node) || otherAsc(node) || (!allocated.has(node.id) && !reachable(node)) || hooks.busy()) return
      const key = previewKey(node)
      if (cache.has(key)) return
      previewTimer = window.setTimeout(() => {
        const op: PlannerOp = { kind: 'passive', node: node.id, allocate: !allocated.has(node.id), ...(node.attribute && !allocated.has(node.id) ? { attribute: treeState.attribute } : {}) }
        plannerApi.preview(buildId, op).then(result => { cache.set(key, result) }, error => {
          cache.set(key, { error: error instanceof Error ? error.message : String(error) })
        }).finally(() => { if (!signal.aborted && hover === node) showTip() })
      }, 140)
    }

    function setHover(node: TreeNode | undefined) {
      if (node === hover) { if (node) showTip(); return }
      hover = node
      hoverPath = new Set()
      host!.dataset.hover = node ? String(node.id) : ''
      canvas!.style.cursor = node && (editableNode(node) || otherAsc(node)) ? 'pointer' : 'grab'
      if (node) requestPreview(node)
      showTip()
      schedule()
    }

    function activate(node: TreeNode, secondary: boolean) {
      if (hooks.busy()) return
      const name = states.get(node.id)?.name ?? node.name
      if (otherAsc(node)) {
        const choice = report.ascendancies.choices.find(row => row.name === node.ascendancy)
        if (choice) hooks.apply({ kind: 'ascendancy', id: choice.id }, 'Ascendancy · ' + choice.name)
        return
      }
      if (!editableNode(node)) return
      const taken = allocated.has(node.id)
      if (secondary) {
        if (node.attribute && taken) hooks.apply({ kind: 'passive', node: node.id, allocate: true, attribute: treeState.attribute }, name + ' → ' + attributeNames[treeState.attribute - 1])
        return
      }
      if (!taken && !reachable(node)) return
      hooks.apply({ kind: 'passive', node: node.id, allocate: !taken, ...(node.attribute && !taken ? { attribute: treeState.attribute } : {}) },
        (taken ? 'Refund ' : 'Allocate ') + (node.attribute && !taken ? attributeNames[treeState.attribute - 1] : name))
    }

    let drag: { x: number; y: number; cx: number; cy: number; moved: boolean; id: number } | undefined
    canvas!.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      canvas!.setPointerCapture(event.pointerId)
      drag = { x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y, moved: false, id: event.pointerId }
    }, { signal })
    canvas!.addEventListener('pointermove', event => {
      const rect = canvas!.getBoundingClientRect()
      tipAt = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      if (drag && drag.id === event.pointerId) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y
        if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; setHover(undefined); canvas!.style.cursor = 'grabbing' }
        if (drag.moved) {
          camera.x = drag.cx - dx / camera.scale
          camera.y = drag.cy - dy / camera.scale
          schedule()
          return
        }
      }
      setHover(hit(tipAt.x, tipAt.y))
    }, { signal })
    canvas!.addEventListener('pointerup', event => {
      const current = drag
      drag = undefined
      if (!current || current.id !== event.pointerId) return
      canvas!.style.cursor = 'grab'
      if (current.moved) return
      const rect = canvas!.getBoundingClientRect()
      const node = hit(event.clientX - rect.left, event.clientY - rect.top)
      if (node) activate(node, false)
    }, { signal })
    canvas!.addEventListener('pointerleave', () => { if (!drag) setHover(undefined) }, { signal })
    canvas!.addEventListener('contextmenu', event => {
      event.preventDefault()
      const rect = canvas!.getBoundingClientRect()
      const node = hit(event.clientX - rect.left, event.clientY - rect.top)
      if (node) activate(node, true)
    }, { signal })
    canvas!.addEventListener('wheel', event => {
      event.preventDefault()
      const rect = canvas!.getBoundingClientRect()
      const sx = event.clientX - rect.left, sy = event.clientY - rect.top
      const before = toWorld(sx, sy)
      const factor = Math.exp(-Math.max(-300, Math.min(300, event.deltaY)) * 0.0015)
      camera.scale = Math.max(0.012, Math.min(1.5, camera.scale * factor))
      camera.x = before.x - (sx - width / 2) / camera.scale
      camera.y = before.y - (sy - height / 2) / camera.scale
      schedule()
      if (hover) showTip()
    }, { passive: false, signal })
    host!.addEventListener('keydown', event => {
      const step = 120 / camera.scale
      const keys: Record<string, () => void> = {
        ArrowLeft: () => { camera.x -= step }, ArrowRight: () => { camera.x += step }, ArrowUp: () => { camera.y -= step }, ArrowDown: () => { camera.y += step },
        '+': () => { camera.scale = Math.min(1.5, camera.scale * 1.25) }, '=': () => { camera.scale = Math.min(1.5, camera.scale * 1.25) },
        '-': () => { camera.scale = Math.max(0.012, camera.scale / 1.25) },
        '1': () => setAttribute(1), '2': () => setAttribute(2), '3': () => setAttribute(3),
      }
      const run = keys[event.key]
      if (!run || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      run()
      schedule()
    }, { signal })

    function setAttribute(value: 1 | 2 | 3) {
      treeState.attribute = value
      document.querySelectorAll<HTMLElement>('[data-action^="planner-tree-attr:"]').forEach(button =>
        button.setAttribute('aria-pressed', String(button.dataset.action === 'planner-tree-attr:' + value)))
      if (hover) { requestPreview(hover); showTip() }
    }

    const search = document.getElementById('planner-tree-search') as HTMLInputElement | null
    const count = document.getElementById('planner-tree-matches')
    const updateCount = () => {
      if (count) count.textContent = treeState.query.trim() ? matches.length + (matches.length === 1 ? ' match' : ' matches') : ''
    }
    updateCount()
    search?.addEventListener('input', () => {
      treeState.query = search.value
      treeState.matchCursor = -1
      matches = searchTree(data, states, treeState.query, shown)
      matchSet = new Set(matches.map(node => node.id))
      updateCount()
      schedule()
    }, { signal })
    search?.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || !matches.length) return
      event.preventDefault()
      treeState.matchCursor = (treeState.matchCursor + (event.shiftKey ? -1 : 1) + matches.length) % matches.length
      centre(matches[treeState.matchCursor].id)
      if (count) count.textContent = (treeState.matchCursor + 1) + ' of ' + matches.length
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

    redraw = () => { if (camera.build !== buildId) fit(); schedule() }
    centreOn = id => { host!.scrollIntoView({ block: 'nearest' }); centre(id) }
    const observer = new ResizeObserver(resize)
    observer.observe(host!)
    signal.addEventListener('abort', () => { observer.disconnect(); clearTimeout(previewTimer); if (frame) cancelAnimationFrame(frame) })
    resize()
    canvas!.style.cursor = 'grab'
  }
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
