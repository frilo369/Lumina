import type { PobNode, PobReport } from './intelligence'
import { e, icon } from './ui'

export const treeView = {
  query: '',
  selected: '',
  mode: 'allocated' as 'allocated' | 'whole',
  zoom: 1,
  panX: 0,
  panY: 0,
}

type NodeKind = 'keystone' | 'notable' | 'socket' | 'start' | 'mastery' | 'normal'
type PositionedNode = PobNode & { x: number; y: number }

function formatZoom(zoom: number) {
  const rounded = Math.round(zoom * 10) / 10
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)) + '×'
}

function applyTreeCamera(target?: SVGSVGElement | null) {
  if (typeof document === 'undefined') return
  const svg = target ?? document.querySelector<SVGSVGElement>('svg.pob-tree-map[data-pob-pan]')
  if (svg) {
    const baseX = Number(svg.dataset.baseX)
    const baseY = Number(svg.dataset.baseY)
    const baseW = Number(svg.dataset.baseW)
    const baseH = Number(svg.dataset.baseH)
    if ([baseX, baseY, baseW, baseH].every(Number.isFinite) && baseW > 0 && baseH > 0) {
      const maxPanX = baseW * 0.85
      const maxPanY = baseH * 0.85
      treeView.panX = Math.max(-maxPanX, Math.min(maxPanX, treeView.panX))
      treeView.panY = Math.max(-maxPanY, Math.min(maxPanY, treeView.panY))
      const width = baseW / treeView.zoom
      const height = baseH / treeView.zoom
      svg.setAttribute('viewBox', [baseX - width / 2 - treeView.panX, baseY - height / 2 - treeView.panY, width, height].join(' '))
    }
  }
  const label = document.getElementById('pob-tree-zoom-label')
  if (label) label.textContent = formatZoom(treeView.zoom)
}

export function resetPobTreeCamera() {
  treeView.zoom = 1
  treeView.panX = 0
  treeView.panY = 0
  applyTreeCamera()
}

export function resetPobTree() {
  treeView.query = treeView.selected = ''
  treeView.mode = 'allocated'
  treeView.zoom = 1
  treeView.panX = 0
  treeView.panY = 0
}

/**
 * Pans the passive tree camera by screen-pixel deltas `(dx, dy)` when an interactive
 * `<svg class="pob-tree-map" data-pob-pan>` is mounted (converting pixels to viewBox units
 * and updating `viewBox` in-place), or by raw viewBox units in headless environments.
 */
export function panPobTree(dx: number, dy: number) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
  const svg = typeof document !== 'undefined'
    ? document.querySelector<SVGSVGElement>('svg.pob-tree-map[data-pob-pan]')
    : null
  let scale = 1
  if (svg) {
    const rect = svg.getBoundingClientRect()
    const baseW = Number(svg.dataset.baseW)
    const baseH = Number(svg.dataset.baseH)
    if (rect.width > 0 && rect.height > 0 && Number.isFinite(baseW) && Number.isFinite(baseH)) {
      scale = Math.max((baseW / treeView.zoom) / rect.width, (baseH / treeView.zoom) / rect.height)
    }
  }
  treeView.panX += dx * scale
  treeView.panY += dy * scale
  applyTreeCamera(svg)
}

/**
 * Scales the passive tree zoom by `factor` (clamped between 0.5× and 6×) and updates
 * the mounted SVG `viewBox` in-place.
 */
export function zoomPobTree(factor: number) {
  if (!Number.isFinite(factor) || factor <= 0) return treeView.zoom
  treeView.zoom = Math.max(0.5, Math.min(6, treeView.zoom * factor))
  applyTreeCamera()
  return treeView.zoom
}

function nodeKind(kind?: string): NodeKind {
  if (!kind) return 'normal'
  if (kind === 'Keystone') return 'keystone'
  if (kind === 'Notable') return 'notable'
  if (/socket|jewel/i.test(kind)) return 'socket'
  if (kind === 'ClassStart' || kind === 'AscendClassStart') return 'start'
  if (kind === 'Mastery') return 'mastery'
  return 'normal'
}

function nodeKindLabel(kind?: string) {
  switch (nodeKind(kind)) {
    case 'keystone': return 'Keystone'
    case 'notable': return 'Notable'
    case 'socket': return 'Jewel socket'
    case 'start': return 'Class start'
    case 'mastery': return 'Mastery'
    default: return 'Passive'
  }
}

function searchMatches(report: PobReport) {
  const tokens = treeView.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return { tokens, nodes: report.nodes, matchedIds: new Set<string>() }
  const nodes = report.tree_nodes.filter(node => {
    const text = [node.name, node.id, node.kind ?? '', ...(node.lines ?? [])].join(' ').toLowerCase()
    return tokens.every(token => text.includes(token))
  }).sort((a, b) =>
    Number(Boolean(b.allocated)) - Number(Boolean(a.allocated)) ||
    Number(b.name.toLowerCase().startsWith(tokens[0])) - Number(a.name.toLowerCase().startsWith(tokens[0])) ||
    a.name.localeCompare(b.name))
  return { tokens, nodes, matchedIds: new Set(nodes.map(node => node.id)) }
}

export function selectedPassive(report: PobReport) {
  return report.tree_nodes.find(node => node.id === treeView.selected)
}

export function passiveResults(report: PobReport) {
  const { tokens, nodes: choices } = searchMatches(report)
  if (!choices.length) return '<p class="muted">' + (tokens.length ? 'No passives match your search.' : 'Search by passive name or modifier.') + '</p>'
  return (tokens.length ? '<p class="fine pob-tree-match-count">' + choices.length + ' matching ' + (choices.length === 1 ? 'passive' : 'passives') + '</p>' : '') +
    choices.slice(0, 40).map(node => {
      const kind = nodeKind(node.kind)
      const status = node.allocated ? 'Allocated' : node.reachable ? 'Reachable' : kind === 'normal' ? 'Passive' : nodeKindLabel(node.kind)
      const tone = node.allocated ? 'is-allocated' : node.reachable ? 'is-reachable' : ''
      return '<button type="button" class="pob-node-result" data-action="pob-node:' + e(node.id) +
        '" aria-pressed="' + (treeView.selected === node.id) + '"><span>' + e(node.name) + '</span><small class="' + tone + '">' +
        e(status) + '</small></button>'
    }).join('') +
    (choices.length > 40 ? '<p class="fine">' + (tokens.length ? 'Refine your search to narrow results.' :
      'Showing 40 of ' + choices.length + ' allocated passives. Search above to find any passive.') + '</p>' : '')
}

function nodeLayer(node: PositionedNode, matched: boolean, focused: boolean) {
  if (focused) return 6
  if (matched) return 5
  if (node.allocated) return 4
  const kind = nodeKind(node.kind)
  if (kind === 'keystone') return 3
  if (kind === 'notable' || kind === 'socket') return 2
  if (node.reachable) return 1
  return 0
}

function renderNodeShape(node: PositionedNode, kind: NodeKind, cls: string, title: string) {
  const action = 'data-action="pob-node:' + e(node.id) + '"'
  if (kind === 'keystone') {
    const r = 74
    const pts = [
      (node.x) + ',' + (node.y - r),
      (node.x + r) + ',' + (node.y),
      (node.x) + ',' + (node.y + r),
      (node.x - r) + ',' + (node.y),
    ].join(' ')
    return '<polygon ' + action + ' class="' + cls + '" points="' + pts + '"><title>' + title + '</title></polygon>'
  }
  if (kind === 'socket') {
    const s = 44
    return '<rect ' + action + ' class="' + cls + '" x="' + (node.x - s) + '" y="' + (node.y - s) + '" width="' + (s * 2) +
      '" height="' + (s * 2) + '" rx="14"><title>' + title + '</title></rect>'
  }
  const radius = kind === 'start' ? 66 : kind === 'notable' ? 54 : kind === 'mastery' ? 44 : 32
  return '<circle ' + action + ' class="' + cls + '" cx="' + node.x + '" cy="' + node.y + '" r="' + radius + '"><title>' + title + '</title></circle>'
}

export function treeMap(report: PobReport) {
  const nodes = report.tree_nodes.filter((node): node is PositionedNode => Number.isFinite(node.x) && Number.isFinite(node.y))
  if (!nodes.length) return '<p class="muted padded">This build has no displayable tree coordinates.</p>'
  const byId = new Map(nodes.map(node => [node.id, node]))
  const selected = byId.get(treeView.selected)
  const allocated = nodes.filter(node => node.allocated)
  const { matchedIds } = searchMatches(report)
  const frame = treeView.mode === 'whole' || !allocated.length ? nodes : [...allocated, ...(selected ? [selected] : [])]
  const xs = frame.map(node => node.x)
  const ys = frame.map(node => node.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  const baseX = (left + right) / 2
  const baseY = (top + bottom) / 2
  const baseW = Math.max(2300, right - left + 760)
  const baseH = Math.max(1700, bottom - top + 760)
  const width = baseW / treeView.zoom
  const height = baseH / treeView.zoom
  const maxPanX = baseW * 0.85
  const maxPanY = baseH * 0.85
  const panX = Math.max(-maxPanX, Math.min(maxPanX, treeView.panX))
  const panY = Math.max(-maxPanY, Math.min(maxPanY, treeView.panY))
  const edges: string[] = []
  const reachableEdges: string[] = []
  const paths: string[] = []
  for (const node of nodes) {
    for (const id of node.edges ?? []) {
      const other = byId.get(id)
      if (!other || id <= node.id) continue
      const line = 'M' + node.x + ',' + node.y + 'L' + other.x + ',' + other.y
      if (node.allocated && other.allocated) paths.push(line)
      else if ((node.allocated && other.reachable) || (other.allocated && node.reachable)) reachableEdges.push(line)
      else edges.push(line)
    }
  }
  const ordered = [...nodes].sort((a, b) =>
    nodeLayer(a, matchedIds.has(a.id), a === selected) - nodeLayer(b, matchedIds.has(b.id), b === selected))
  const matchRings: string[] = []
  const shapes = ordered.map(node => {
    const kind = nodeKind(node.kind)
    const isSelected = node === selected
    const isMatched = matchedIds.has(node.id)
    const isReachable = !node.allocated && Boolean(node.reachable)
    const cls = [
      'pob-node',
      'node-' + kind,
      node.allocated ? 'allocated' : '',
      isReachable ? 'reachable' : '',
      isMatched ? 'matched' : '',
      isSelected ? 'focused' : '',
    ].filter(Boolean).join(' ')
    const status = node.allocated ? 'Allocated' : isReachable ? 'Reachable' : 'Unallocated'
    const title = e(node.name + ' · ' + nodeKindLabel(node.kind) + ' · ' + status)
    if (isMatched) {
      const ringRadius = kind === 'keystone' ? 104 : kind === 'notable' || kind === 'socket' ? 84 : 62
      matchRings.push('<circle class="pob-tree-match-ring" cx="' + node.x + '" cy="' + node.y + '" r="' + ringRadius + '"/>')
    }
    return renderNodeShape(node, kind, cls, title)
  }).join('')
  const focusRing = selected
    ? '<circle class="pob-tree-focus-ring" cx="' + selected.x + '" cy="' + selected.y + '" r="' +
      (nodeKind(selected.kind) === 'keystone' ? 112 : nodeKind(selected.kind) === 'notable' || nodeKind(selected.kind) === 'socket' ? 92 : 70) + '"/>'
    : ''
  return '<svg class="pob-tree-map" data-pob-pan="true" data-base-x="' + baseX + '" data-base-y="' + baseY +
    '" data-base-w="' + baseW + '" data-base-h="' + baseH + '" role="img" aria-label="Interactive passive skill tree" viewBox="' +
    [baseX - width / 2 - panX, baseY - height / 2 - panY, width, height].join(' ') + '">' +
    '<path class="pob-tree-edges" d="' + edges.join('') + '"/>' +
    (reachableEdges.length ? '<path class="pob-tree-edges-reachable" d="' + reachableEdges.join('') + '"/>' : '') +
    '<path class="pob-tree-path" d="' + paths.join('') + '"/>' +
    shapes +
    matchRings.join('') +
    focusRing +
    '</svg>'
}

function nodeInspector(node: PobNode | undefined, busy: boolean) {
  if (!node) {
    return '<div class="pob-card pob-node-detail pob-node-empty"><p class="muted">Click any node on the tree or search list to inspect its modifiers and preview allocating or refunding it.</p></div>'
  }
  const kind = nodeKind(node.kind)
  const canToggle = node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart' && node.kind !== 'Mastery'
  const kindPillClass = kind === 'keystone' || kind === 'notable' ? 'pill is-accent' :
    kind === 'socket' ? 'pill pob-pill-socket' : 'pill is-muted'
  const statusPill = node.allocated
    ? '<span class="pill is-good">Allocated</span>'
    : node.reachable
      ? '<span class="pill is-warn">Reachable</span>'
      : '<span class="pill is-muted">Unallocated</span>'
  return '<div class="pob-card pob-node-detail"><div class="pob-card-head"><h3>' + e(node.name) + '</h3></div>' +
    '<div class="pill-row"><span class="' + kindPillClass + '">' + e(nodeKindLabel(node.kind)) + '</span>' + statusPill +
    '<span class="pill is-muted">#' + e(node.id) + '</span></div>' +
    (node.lines?.length
      ? '<ul class="mod-list pob-node-mods">' + node.lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>'
      : '<p class="fine">No modifier lines listed on this node.</p>') +
    (canToggle
      ? '<form class="pob-scenario mt"><input type="hidden" name="kind" value="passive"><input type="hidden" name="node" value="' + e(node.id) +
        '"><input type="hidden" name="operation" value="' + (node.allocated ? 'remove' : 'allocate') + '">' +
        '<button class="button primary pob-node-action" type="submit"' + (busy ? ' disabled' : '') + '>' +
        icon(node.allocated ? 'close' : 'plus', 15) + (node.allocated ? 'Preview refund' : 'Preview allocate') + '</button></form>'
      : '') + '</div>'
}

export const treeQuickFilters = ['Keystone', 'Life', 'Energy Shield', 'Resistance', 'Spirit', 'Damage'] as const

export function passiveExplorer(report: PobReport, busy: boolean) {
  const node = selectedPassive(report)
  const allocatedCount = report.nodes.length
  const reachableCount = report.tree_nodes.filter(entry => !entry.allocated && entry.reachable).length
  const legend = '<div class="pob-tree-legend" aria-label="Passive tree legend">' +
    '<span><i class="swatch is-allocated"></i>Allocated</span>' +
    '<span><i class="swatch is-reachable"></i>Reachable</span>' +
    '<span><i class="swatch is-keystone"></i>Keystone</span>' +
    '<span><i class="swatch is-notable"></i>Notable</span>' +
    '<span><i class="swatch is-socket"></i>Jewel socket</span>' +
    '<span><i class="swatch is-match"></i>Search match</span>' +
    '</div>'
  const quickChips = '<div class="quick-chips mt" role="group" aria-label="Quick passive filters">' +
    treeQuickFilters.map(term => {
      const active = treeView.query.trim().toLowerCase() === term.toLowerCase()
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="pob-tree-filter:' + e(encodeURIComponent(term)) +
        '" aria-pressed="' + active + '">' + e(term) + '</button>'
    }).join('') +
    (treeView.query.trim() ? '<button type="button" data-action="pob-tree-filter:">Clear</button>' : '') + '</div>'
  return '<div class="pob-tree-layout"><div class="pob-tree-stage"><div class="pob-tree-tools">' +
    '<div class="pob-tree-mode-group">' +
    '<button type="button" class="button' + (treeView.mode === 'allocated' ? ' primary' : '') + '" data-action="pob-tree-view:allocated">' +
    icon('crosshair', 15) + 'Fit allocated</button>' +
    '<button type="button" class="button' + (treeView.mode === 'whole' ? ' primary' : '') + '" data-action="pob-tree-view:whole">' +
    icon('map', 15) + 'Whole tree</button></div>' +
    '<div class="pob-tree-zoom-group">' +
    '<button type="button" class="icon-button" data-action="pob-tree-zoom:out" aria-label="Zoom out">−</button>' +
    '<button type="button" class="button pob-tree-reset" data-action="pob-tree-zoom:reset" title="Reset zoom and pan">' +
    '<span id="pob-tree-zoom-label">' + e(formatZoom(treeView.zoom)) + '</span> · Reset view</button>' +
    '<button type="button" class="icon-button" data-action="pob-tree-zoom:in" aria-label="Zoom in">+</button></div>' +
    '<span class="pill is-accent pob-tree-count">' + e(allocatedCount + ' allocated' + (reachableCount ? ' · ' + reachableCount + ' reachable' : '')) + '</span></div>' +
    '<div id="pob-tree-map-wrap" data-pob-pan="true">' + treeMap(report) + '</div>' +
    legend + '</div>' +
    '<div class="pob-tree-sidebar">' +
    nodeInspector(node, busy) +
    '<div class="pob-card pob-tree-search-card"><label class="field" for="pob-tree-search">Find a passive</label>' +
    '<input type="search" id="pob-tree-search" value="' + e(treeView.query) + '" placeholder="Name, keystone, or modifier…">' +
    quickChips +
    '<div class="pob-node-results" id="pob-node-results">' + passiveResults(report) + '</div></div>' +
    '<details class="pob-card pob-disclosure"><summary>Preview by passive node ID</summary><form class="pob-scenario mt">' +
    '<input type="hidden" name="kind" value="passive"><label class="field" for="scenario-node">Passive node ID</label>' +
    '<input id="scenario-node" name="node" type="number" min="1" max="4294967295" value="' + e(node?.id) + '" required>' +
    '<label class="field" for="scenario-operation">Change</label><select id="scenario-operation" name="operation">' +
    '<option value="allocate">Allocate connected path</option><option value="remove"' + (node?.allocated ? ' selected' : '') +
    '>Remove path and dependent nodes</option></select><button class="button primary mt" type="submit"' + (busy ? ' disabled' : '') +
    '>Compare passive change</button></form></details></div></div>'
}
