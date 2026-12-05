import type { PobNode } from '../intelligence'
import { e, icon } from '../ui'
import { plannerApi, type PlannerOp, type PlannerPreview, type PlannerReport, type TreeGeometry, type TreeNode } from './api'
import { plannerSettings, signedFmt } from './settings'
import { backgroundImage, classImage, drawEffect, drawFrame, drawIcon, hasIcon, onArtLoaded, ringActiveImage, ringImage } from './tree-art'
import {
  allocatedLines, attributeNames, editableNode, nodeKindLabel, nodeStates, power, powerMetrics, powerTable, powerValue,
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
/** A node to centre once the tree next mounts (for example from a Calcs breakdown). */
let pendingFocus: number | undefined
/** Hover previews per report and node, so moving back over a node is instant. */
const previews = new WeakMap<PlannerReport, Map<string, PlannerPreview | { error: string }>>()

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
  const jewel = node.kind === 'Socket' ? context.report.jewels.find(row => row.node === node.id) : undefined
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
    (jewel ? '<p class="planner-tip-points">' + (jewel.name ? 'Socketed: ' + e(jewel.name) + (jewel.radius?.label ? ' · ' + e(jewel.radius.label) + ' radius' : '') :
      'Empty jewel socket') + '</p>' : '') +
    (context.heat !== undefined ? '<p class="planner-tip-hint">Power ' + e(signedFmt(context.heat * (power.metric ? 1 : 100), 1)) + (power.metric ? '' : ' (score)') + '</p>' : '') +
    footer
}

/** Passive tree specs: switch from the toolbar, and new, copy, rename or delete from its menu, as PoB2's tree manager. */
function specBar(report: PlannerReport, busy: boolean) {
  const specs = report.sets.tree
  const active = specs.choices.find(row => row.id === specs.active)
  const off = busy ? ' disabled' : ''
  return '<div class="planner-spec-bar"><select id="planner-spec" aria-label="Passive tree"' + off + ' title="Passive tree in use">' +
    specs.choices.map(row => '<option value="' + row.id + '"' + (row.id === specs.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select>' +
    '<details class="planner-menu"><summary class="button icon-only" title="Manage passive trees" aria-label="Manage passive trees">' + icon('more', 15) + '</summary>' +
    '<div class="planner-menu-list is-left">' +
    '<button type="button" data-action="planner-spec:new"' + off + '>' + icon('plus', 15) + 'New empty tree</button>' +
    '<button type="button" data-action="planner-spec:copy"' + off + '>' + icon('copy', 15) + 'Copy this tree</button>' +
    '<form class="planner-menu-rename" id="planner-spec-form"><label class="field" for="planner-spec-name">Rename</label><div>' +
    '<input id="planner-spec-name" name="name" maxlength="100" value="' + e(active?.name ?? '') + '"' + off + '>' +
    '<button type="submit" class="button"' + off + '>Save</button></div></form>' +
    '<button type="button" class="is-danger" data-action="planner-spec:delete"' + (busy || specs.choices.length < 2 ? ' disabled' : '') + '>' + icon('close', 15) + 'Delete this tree</button>' +
    '</div></details></div>'
}

/** Toolbar, canvas host and side panels for the Passive tree tab. */
export function plannerTreeTab(report: PlannerReport, busy: boolean) {
  const points = report.points
  const fresh = power.report === report
  const metricLabel = powerMetrics.find(row => row[0] === power.metric)?.[1] ?? 'Offence and defence'
  const sigma = treeState.sigma ? sumLines(allocatedLines(report)) : []
  return '<div class="planner-tree-shell' + (treeState.fullscreen ? ' is-fullscreen' : '') + '">' +
    '<div class="planner-tree-tools" role="toolbar" aria-label="Passive tree tools">' + specBar(report, busy) +
    '<input type="search" id="planner-tree-search" value="' + e(treeState.query) + '" placeholder="Search passives… (Enter to jump)" aria-label="Search passives">' +
    '<span class="planner-tree-matches" id="planner-tree-matches" aria-live="polite"></span>' +
    '<div class="planner-tree-attr" role="group" aria-label="Attribute nodes allocate as">' + attributeNames.map((name, index) =>
      '<button type="button" data-action="planner-tree-attr:' + (index + 1) + '" aria-pressed="' + (treeState.attribute === index + 1) + '" title="Attribute nodes allocate as ' + name + ' (' + (index + 1) + ')">' +
      name.slice(0, 3) + '</button>').join('') + '</div>' +
    '<button type="button" class="button" data-action="planner-tree-fit" title="Recenter on allocated passives">' + icon('crosshair', 15) + 'Recenter</button>' +
    '<button type="button" class="button" data-action="planner-tree-sigma" aria-pressed="' + treeState.sigma + '" title="Sum of allocated modifiers">Σ Stats</button>' +
    '<button type="button" class="button" data-action="planner-tree-heat" aria-pressed="' + treeState.heat + '"' + (busy && !fresh ? ' disabled' : '') + ' title="Colour passives by node power">' + icon('pulse', 15) + 'Heatmap</button>' +
    (report.jewels.some(row => row.radius) ? '<button type="button" class="button" data-action="planner-tree-rings" aria-pressed="' + treeState.rings +
      '" title="Jewel radius rings (R)">' + icon('target', 15) + 'Jewel rings</button>' : '') +
    '<button type="button" class="button" data-action="planner-tree-power" aria-pressed="' + treeState.powerOpen + '">' + icon('value', 15) + 'Power report</button>' +
    '<button type="button" class="button" data-action="planner-tree-fullscreen" aria-pressed="' + treeState.fullscreen + '" title="Fullscreen (F)">' + icon(treeState.fullscreen ? 'close' : 'map', 15) + (treeState.fullscreen ? 'Exit' : 'Fullscreen') + '</button>' +
    (treeState.compare ? '<span class="planner-tree-legend" role="note"><i class="is-here"></i>Only this build<i class="is-there"></i>Only ' + e(treeState.compare.name) +
      '<button type="button" class="icon-button" data-action="planner-compare-tree" aria-label="Hide the compared build" title="Hide the compared build">' + icon('close', 13) + '</button></span>' : '') +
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
export function focusTreeNode(id: number) {
  if (centreOn) centreOn(id)
  else pendingFocus = id
}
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
    let pattern: CanvasPattern | undefined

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
      const c = ctx!
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.fillStyle = '#07080b'
      c.fillRect(0, 0, canvas!.width, canvas!.height)
      const tile = flat ? undefined : backgroundImage()
      if (tile) {
        pattern ??= c.createPattern(tile, 'repeat') ?? undefined
        if (pattern) {
          pattern.setTransform(new DOMMatrix().scale(ratio * 0.5))
          c.fillStyle = pattern
          c.fillRect(0, 0, canvas!.width, canvas!.height)
        }
      }
      const s = camera.scale
      c.setTransform(ratio * s, 0, 0, ratio * s, ratio * (width / 2 - camera.x * s), ratio * (height / 2 - camera.y * s))
      c.imageSmoothingQuality = 'high'
      const margin = 400
      const view = { left: camera.x - width / 2 / s - margin, right: camera.x + width / 2 / s + margin, top: camera.y - height / 2 / s - margin, bottom: camera.y + height / 2 / s + margin }
      const inView = (node: { x: number; y: number }, pad = 0) => node.x >= view.left - pad && node.x <= view.right + pad && node.y >= view.top - pad && node.y <= view.bottom + pad
      const px = (value: number) => value / s

      // Class portrait in the centre ring, with the ring's active arc turned towards the class start (PoB2's layout).
      const cls = data.classes.find(row => row.name === report.class)
      const bg = cls?.background
      if (bg && inView(bg, bg.size * 2)) {
        const own = cls?.ascendancies?.find(row => row.name === asc.active)
        const portrait = classImage(own?.image ?? bg.image) ?? classImage(bg.image)
        if (portrait) c.drawImage(portrait, bg.x - bg.size, bg.y - bg.size, bg.size * 2, bg.size * 2)
        const startNode = cls?.start !== undefined ? byId.get(cls.start) : undefined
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
      // Ascendancy portraits sit under their passives; ones the build has not chosen are dimmed.
      for (const row of cls?.ascendancies ?? []) {
        if (!asc.names.has(row.name) || !inView(row, row.size)) continue
        const portrait = classImage(row.image)
        if (!portrait) continue
        c.globalAlpha = row.name === asc.active ? 1 : 0.45
        c.drawImage(portrait, row.x - row.size, row.y - row.size, row.size * 2, row.size * 2)
      }
      c.globalAlpha = 1

      // Connectors, bucketed by PoB2's states: Normal, Active (both ends allocated) and Intermediate (hover path).
      const buckets = { base: new Path2D(), ascBase: new Path2D(), dim: new Path2D(), taken: new Path2D(), ascTaken: new Path2D(), path: new Path2D() }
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
          const ascLine = Boolean(node.ascendancy)
          const bucket = inPath ? buckets.path : a && b ? (ascLine ? buckets.ascTaken : buckets.taken) : otherAsc(node) ? buckets.dim : ascLine ? buckets.ascBase : buckets.base
          const arc = arcs.get(Math.min(node.id, other.id) + ':' + Math.max(node.id, other.id))
          bucket.moveTo(node.x, node.y)
          if (arc) {
            const a1 = Math.atan2(node.y - arc.cy, node.x - arc.cx)
            let diff = Math.atan2(other.y - arc.cy, other.x - arc.cx) - a1
            while (diff > Math.PI) diff -= Math.PI * 2
            while (diff < -Math.PI) diff += Math.PI * 2
            bucket.arc(arc.cx, arc.cy, arc.r, a1, a1 + diff, diff < 0)
          } else bucket.lineTo(other.x, other.y)
        }
      }
      // Notable and keystone glows sit under the connectors and light up once allocated.
      if (!heatRows && !flat) {
        for (const node of data.nodes) {
          if (!node.effect || !shown(node) || !inView(node, 380)) continue
          const lit = allocated.has(node.id) || hoverPath.has(node.id)
          c.globalAlpha = otherAsc(node) ? 0.08 : lit ? 0.9 : 0.12
          drawEffect(c, node.effect, node.x, node.y, 380)
        }
        c.globalAlpha = 1
      }
      c.lineCap = 'round'
      const stroke = (path: Path2D, color: string, world: number, minPx: number) => {
        c.strokeStyle = color
        c.lineWidth = Math.max(world, px(minPx))
        c.stroke(path)
      }
      // Normal: a dark channel with bronze edges, like the game's unallocated connectors.
      stroke(buckets.dim, '#2a2418', 16, 0.8)
      stroke(buckets.base, '#4a4030', 20, 1.2)
      stroke(buckets.base, '#17130d', 10, 0)
      stroke(buckets.ascBase, '#3b3b3b', 18, 1)
      stroke(buckets.ascBase, '#0b0b0b', 9, 0)
      if (!flat) { c.shadowColor = '#e0b768'; c.shadowBlur = 10 * ratio }
      stroke(buckets.taken, '#c79f55', 24, 2.2)
      stroke(buckets.ascTaken, '#9c8551', 22, 2)
      c.shadowBlur = 0
      stroke(buckets.taken, '#fff2cc', 9, 0.9)
      stroke(buckets.ascTaken, '#e8dcb8', 8, 0.8)
      if (hoverPath.size) {
        stroke(buckets.path, hoverRefund ? '#b5523d' : '#bcae78', 22, 2.2)
        stroke(buckets.path, hoverRefund ? '#ffb4a0' : '#fbf5dc', 9, 0.9)
      }
      // Jewel radius rings sit under the passives they cover; the hovered socket always shows its ring.
      for (const jewel of report.jewels) {
        const node = byId.get(jewel.node)
        if (!jewel.radius || !node || !(treeState.rings || hover === node)) continue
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

      // Passives: icon, then the frame for its state (PoB2 shows hovered and heatmap nodes as allocated).
      const labels: TreeNode[] = []
      const visible = data.nodes.filter(node => shown(node) && inView(node))
      const stateOf = (node: TreeNode) => allocated.has(node.id) || hover === node || heatRows ? 2 : hoverPath.has(node.id) ? 1 : 0
      const jewelArt = new Map(report.jewels.map(row => [row.node, row.art]))
      for (const pass of [0, 1] as const) {
        // Unallocated icons are desaturated and darkened (PoB2's LessLuminance); one filter switch per frame.
        if (pass === 0 && !flat && !heatRows) c.filter = 'saturate(50%) brightness(52%)'
        for (const node of visible) {
          if (node.kind === 'ClassStart' || node.kind === 'AscendClassStart' || node.kind === 'Socket') continue
          const lit = stateOf(node) > 0
          if ((pass === 0) === lit) continue
          const dim = otherAsc(node)
          c.globalAlpha = dim ? 0.4 : 1
          const name = (allocated.has(node.id) ? states.get(node.id)?.icon : undefined) ?? node.icon
          if (!drawIcon(c, name, node.x, node.y, iconHalf(node))) fallbackNode(node, lit)
        }
        c.filter = 'none'
      }
      c.globalAlpha = 1
      for (const node of visible) {
        const dim = otherAsc(node)
        c.globalAlpha = dim ? 0.4 : 1
        const state = stateOf(node)
        if (node.kind === 'AscendClassStart') drawFrame(c, 'AscendancyMiddle', node.x, node.y, node.frame ?? 50)
        else if (node.kind !== 'ClassStart') {
          if (!node.frames || !drawFrame(c, node.frames[state], node.x, node.y, frameHalf(node))) fallbackRing(node, state)
          const jewel = node.kind === 'Socket' && allocated.has(node.id) ? jewelArt.get(node.id) : undefined
          if (jewel) drawFrame(c, jewel, node.x, node.y, iconHalf(node) * 0.82)
        }
        const heat = heatRows?.get(node.id)
        if (heat !== undefined && !allocated.has(node.id) && node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart') {
          // Square root keeps small passives visible next to a few very large notables.
          const t = Math.abs(heat) > heatMax * 0.002 ? Math.sqrt(Math.min(1, Math.abs(heat) / heatMax)) : 0
          c.beginPath(); c.arc(node.x, node.y, iconHalf(node), 0, Math.PI * 2)
          c.fillStyle = t ? mix(heat > 0 ? colors.gain : colors.loss, 0.25 + 0.6 * t) : 'rgba(0,0,0,0.6)'
          c.fill()
        }
        if (node.attribute && allocated.has(node.id) && !hasIcon(states.get(node.id)?.icon)) {
          const name = states.get(node.id)?.name ?? ''
          const letter = name.startsWith('Str') ? 'S' : name.startsWith('Dex') ? 'D' : name.startsWith('Int') ? 'I' : ''
          if (letter && s > 0.08) {
            c.fillStyle = '#f5e7c0'
            c.font = '700 ' + iconHalf(node) * 1.1 + 'px Segoe UI, sans-serif'
            c.textAlign = 'center'; c.textBaseline = 'middle'
            c.fillText(letter, node.x, node.y + iconHalf(node) * 0.05)
          }
        }
        if ((node.kind === 'Keystone' || node.kind === 'Notable') && s >= 0.15) labels.push(node)
      }
      c.globalAlpha = 1
      // Search matches, the hovered node and a focus pulse are drawn on top.
      c.lineWidth = px(2.5)
      c.strokeStyle = colors.info
      for (const id of matchSet) {
        const node = byId.get(id)
        if (!node || !inView(node)) continue
        c.beginPath(); c.arc(node.x, node.y, frameHalf(node) + px(5), 0, Math.PI * 2); c.stroke()
      }
      // Compared build: solid rings mark passives only this build takes, dashed rings those only the other takes.
      const compared = treeState.compare?.nodes
      if (compared) {
        c.lineWidth = px(2.5)
        for (const node of data.nodes) {
          const mine = allocated.has(node.id), theirs = compared.has(node.id)
          if (mine === theirs || !shown(node) || !inView(node)) continue
          c.strokeStyle = mine ? colors.amber : colors.info
          c.setLineDash(mine ? [] : [px(4), px(3)])
          c.beginPath(); c.arc(node.x, node.y, frameHalf(node) + px(3), 0, Math.PI * 2); c.stroke()
        }
        c.setLineDash([])
      }
      for (const node of [hover, pulse && pulse.until > performance.now() ? byId.get(pulse.id) : undefined]) {
        if (!node) continue
        c.strokeStyle = colors.text
        c.lineWidth = px(2)
        c.beginPath(); c.arc(node.x, node.y, frameHalf(node) + px(7), 0, Math.PI * 2); c.stroke()
      }
      if (labels.length) {
        c.font = '600 ' + px(11.5) + 'px Segoe UI, sans-serif'
        c.textAlign = 'center'; c.textBaseline = 'top'
        c.lineJoin = 'round'
        c.lineWidth = px(3)
        c.strokeStyle = 'rgba(5,6,9,0.85)'
        for (const node of labels) {
          const text = states.get(node.id)?.name ?? node.name
          const y = node.y + frameHalf(node) + px(3)
          c.globalAlpha = otherAsc(node) ? 0.5 : 1
          c.strokeText(text, node.x, y)
          c.fillStyle = allocated.has(node.id) ? '#f0d9a0' : '#b9b2a4'
          c.fillText(text, node.x, y)
        }
        c.globalAlpha = 1
      }
      if (pulse && pulse.until > performance.now()) schedule()

      function fallbackNode(node: TreeNode, lit: boolean) {
        c.beginPath(); c.arc(node.x, node.y, iconHalf(node), 0, Math.PI * 2)
        c.fillStyle = lit ? '#8a7442' : '#211c15'
        c.fill()
      }
      function fallbackRing(node: TreeNode, state: number) {
        c.beginPath(); c.arc(node.x, node.y, iconHalf(node), 0, Math.PI * 2)
        c.strokeStyle = state === 2 ? '#e3c27a' : state === 1 ? '#c9bb87' : '#5a4e39'
        c.lineWidth = Math.max(px(1), iconHalf(node) * 0.18)
        c.stroke()
      }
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
          if (distance <= reach(node) + 6 / camera.scale && distance < bestDistance) { best = node; bestDistance = distance }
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
        r: () => { treeState.rings = !treeState.rings; document.querySelector('[data-action="planner-tree-rings"]')?.setAttribute('aria-pressed', String(treeState.rings)) },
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
    const stopArt = onArtLoaded(schedule)
    signal.addEventListener('abort', () => { observer.disconnect(); stopArt(); clearTimeout(previewTimer); if (frame) cancelAnimationFrame(frame) })
    resize()
    if (pendingFocus !== undefined) {
      centre(pendingFocus)
      pendingFocus = undefined
    }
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
