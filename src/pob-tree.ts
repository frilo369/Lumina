import type { PobNode, PobReport } from './intelligence'
import { action, e } from './ui'

export const treeView = { query: '', selected: '', mode: 'allocated' as 'allocated' | 'whole', zoom: 1 }

export function resetPobTree() {
  treeView.query = treeView.selected = ''
  treeView.mode = 'allocated'
  treeView.zoom = 1
}

export function selectedPassive(report: PobReport) {
  return report.tree_nodes.find(node => node.id === treeView.selected)
}

export function passiveResults(report: PobReport) {
  const tokens = treeView.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const choices = tokens.length ? report.tree_nodes.filter(node => {
    const text = [node.name, node.id, ...(node.lines ?? [])].join(' ').toLowerCase()
    return tokens.every(token => text.includes(token))
  }).sort((a, b) => Number(Boolean(b.allocated)) - Number(Boolean(a.allocated)) ||
    Number(b.name.toLowerCase().startsWith(tokens[0])) - Number(a.name.toLowerCase().startsWith(tokens[0])) ||
    a.name.localeCompare(b.name)) : report.nodes
  if (!choices.length) return '<p class="muted">' + (tokens.length ? 'No passives match your search.' : 'Search by passive name or modifier.') + '</p>'
  return choices.slice(0, 40).map(node => '<button type="button" class="pob-node-result" data-action="pob-node:' + e(node.id) +
    '" aria-pressed="' + (treeView.selected === node.id) + '"><span>' + e(node.name) + '</span><small>' +
    (node.allocated ? 'Allocated' : node.reachable ? 'Reachable' : 'Passive') + '</small></button>').join('') +
    (choices.length > 40 ? '<p class="fine">' + (tokens.length ? 'Refine your search to show more specific results.' :
      'Showing 40 of ' + choices.length + ' allocated passives. Search for a specific passive above.') + '</p>' : '')
}

type PositionedNode = PobNode & { x: number; y: number }

function treeMap(report: PobReport) {
  const nodes = report.tree_nodes.filter((node): node is PositionedNode => Number.isFinite(node.x) && Number.isFinite(node.y))
  if (!nodes.length) return '<p class="muted">This build has no displayable tree coordinates.</p>'
  const byId = new Map(nodes.map(node => [node.id, node]))
  const selected = byId.get(treeView.selected)
  const allocated = nodes.filter(node => node.allocated)
  const frame = treeView.mode === 'whole' || !allocated.length ? nodes : [...allocated, ...(selected ? [selected] : [])]
  const xs = frame.map(node => node.x)
  const ys = frame.map(node => node.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  const centerX = (left + right) / 2
  const centerY = (top + bottom) / 2
  const width = Math.max(2300, right - left + 700) / treeView.zoom
  const height = Math.max(1700, bottom - top + 700) / treeView.zoom
  const edges: string[] = []
  const paths: string[] = []
  for (const node of nodes) {
    for (const id of node.edges ?? []) {
      const other = byId.get(id)
      if (!other || id <= node.id) continue
      const line = 'M' + node.x + ',' + node.y + 'L' + other.x + ',' + other.y
      if (node.allocated && other.allocated) paths.push(line)
      else edges.push(line)
    }
  }
  return '<svg class="pob-tree-map" aria-hidden="true" viewBox="' + [centerX - width / 2, centerY - height / 2, width, height].join(' ') +
    '"><path class="pob-tree-edges" d="' + edges.join('') + '"/><path class="pob-tree-path" d="' + paths.join('') + '"/>' +
    nodes.map(node => {
      const large = node.kind === 'Notable' || node.kind === 'Keystone'
      return '<circle data-action="pob-node:' + e(node.id) + '" class="' + (node.allocated ? 'allocated ' : '') +
        (node === selected ? 'focused ' : '') + (large ? 'notable' : '') + '" cx="' + node.x + '" cy="' + node.y +
        '" r="' + (large ? 55 : 34) + '"><title>' + e(node.name) + '</title></circle>'
    }).join('') + '</svg>'
}

export function passiveExplorer(report: PobReport, busy: boolean) {
  const node = selectedPassive(report)
  return '<div class="pob-tree-layout"><div class="pob-tree-stage"><div class="pob-tree-tools">' +
    action('Frame build', 'pob-tree-view:allocated', 'crosshair') + action('Whole tree', 'pob-tree-view:whole', 'map') +
    '<button type="button" class="icon-button" data-action="pob-tree-zoom:out" aria-label="Zoom out">−</button>' +
    '<button type="button" class="icon-button" data-action="pob-tree-zoom:in" aria-label="Zoom in">+</button></div>' +
    treeMap(report) + '</div><div><label class="field" for="pob-tree-search">Find a passive</label><input type="search" id="pob-tree-search" value="' +
    e(treeView.query) + '" placeholder="Name or modifier"><div class="pob-node-results" id="pob-node-results">' + passiveResults(report) + '</div>' +
    (node ? '<div class="pob-node-detail"><h3>' + e(node.name) + '</h3>' + (node.lines?.length ?
      '<ul class="mod-list">' + node.lines.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') + '</div>' : '') +
    '<details class="mt"' + (node ? ' open' : '') + '><summary>Preview an allocation</summary><form class="pob-scenario">' +
    '<input type="hidden" name="kind" value="passive"><label class="field" for="scenario-node">Passive node ID</label>' +
    '<input id="scenario-node" name="node" type="number" min="1" max="4294967295" value="' + e(node?.id) + '" required>' +
    '<label class="field" for="scenario-operation">Change</label><select id="scenario-operation" name="operation">' +
    '<option value="allocate">Allocate connected path</option><option value="remove"' + (node?.allocated ? ' selected' : '') +
    '>Remove path and dependent nodes</option></select><button class="button primary mt" type="submit"' + (busy ? ' disabled' : '') +
    '>Compare passive change</button></form></details></div></div>'
}
