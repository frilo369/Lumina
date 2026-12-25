import {
  craftBranchLibraryLimit, craftBranchTransferLimit, exportCraftBranchRoute, importCraftBranchRoute,
  makeCraftBranchSavedRoute, readCraftBranchLibrary, writeCraftBranchLibrary, type CraftBranchSavedRoute,
} from './craft-branch-library'
import { e } from './ui'
import {
  craftBranchCostLimit, craftBranchIds, isCraftBranchDestination, isCraftBranchId, modelCraftBranches, validateCraftBranches,
  type CraftBranchDestination, type CraftBranchId, type CraftBranchNode,
} from './craft-branching'

const terminalLabels = { goal: 'Goal reached', stop: 'Stop without item' } as const
type DraftNode = { probability: string; cost: string; hit: string; miss: string }
const blank = (): DraftNode => ({ probability: '', cost: '', hit: 'goal', miss: 'stop' })
const draft = {
  unit: 'Exalted Orbs',
  nodes: Object.fromEntries(craftBranchIds.map(id => [id, blank()])) as Record<CraftBranchId, DraftNode>,
}
let open = false
let result: ReturnType<typeof modelCraftBranches> | undefined
let error = ''
const digits = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 })
const percentages = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
function percent(x: number) {
  if (x > 0 && x < 0.0001) return '<0.01%'
  if (x < 1 && x > 0.9999) return '>99.99%'
  return percentages.format(100 * x) + '%'
}

function read(form: FormData, name: string) {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function capture(form: HTMLFormElement) {
  const data = new FormData(form)
  draft.unit = read(data, 'unit').slice(0, 32)
  craftBranchIds.forEach(id => {
    for (const field of ['probability', 'cost', 'hit', 'miss'] as const) draft.nodes[id][field] = read(data, id + '-' + field)
  })
  open = form.closest('details')?.open ?? false
}

export function captureCraftBranchingDraft(form: HTMLFormElement) {
  const panel = form.closest<HTMLElement>('[data-details-key="craft-branch-simulator"]')
  if (panel) captureLibraryControls(panel)
  const before = JSON.stringify(draft)
  capture(form)
  if (before !== JSON.stringify(draft)) {
    result = undefined
    error = ''
  }
}

function draftSteps(): CraftBranchNode[] {
  const nodes: CraftBranchNode[] = []
  for (const id of craftBranchIds) {
    const record = draft.nodes[id]
    if (!configured(record)) continue
    if (!isCraftBranchDestination(record.hit) || !isCraftBranchDestination(record.miss)) {
      throw new Error('Step ' + id + ': select a valid destination for hit and miss.')
    }
    nodes.push({ id, probability: record.probability ? Number(record.probability) / 100 : NaN,
      cost: record.cost ? Number(record.cost) : NaN, hit: record.hit, miss: record.miss })
  }
  return nodes
}

export function submitCraftBranching(form: HTMLFormElement) {
  const panel = form.closest<HTMLElement>('[data-details-key="craft-branch-simulator"]')
  if (panel) captureLibraryControls(panel)
  capture(form)
  open = true
  result = undefined
  error = ''
  if (!draft.unit) {
    error = 'Name the cost unit used throughout the graph.'
    return
  }
  try {
    const nodes = draftSteps()
    error = validateCraftBranches(nodes) ?? ''
    if (!error) result = modelCraftBranches(nodes)
  } catch (reason) {
    error = reason instanceof Error ? reason.message : String(reason)
  }
}

function branchSelect(name: string, label: string, value: string, self: CraftBranchId) {
  const opts: { value: CraftBranchDestination; label: string }[] = [
    { value: 'goal', label: terminalLabels.goal },
    { value: 'stop', label: terminalLabels.stop },
    ...craftBranchIds.filter(id => id !== self).map(id => ({ value: id, label: 'Step ' + id })),
  ]
  return '<label><span>' + e(label) + '</span><select name="' + e(name) + '">' +
    opts.map(option => '<option value="' + option.value + '"' + (option.value === value ? ' selected' : '') +
      '>' + e(option.label) + '</option>').join('') + '</select></label>'
}

function branchNode(id: CraftBranchId) {
  const node = draft.nodes[id]
  return '<fieldset class="craft-sim-strategy craft-branch-step" id="craft-branch-step-' + id + '"><legend>Step ' + id + (id === 'A' ? ' (start)' : '') + '</legend>' +
    '<label><span>Hit chance (%)</span><input type="number" inputmode="decimal" name="' + id +
    '-probability" min="0" max="100" step="any" value="' + e(node.probability) + '"></label>' +
    '<label><span>Cost on entry</span><input type="number" inputmode="decimal" name="' + id +
    '-cost" min="0" max="' + craftBranchCostLimit + '" step="any" value="' + e(node.cost) + '"></label>' +
    branchSelect(id + '-hit', 'On hit, go to', node.hit, id) +
    branchSelect(id + '-miss', 'On miss, go to', node.miss, id) + '</fieldset>'
}


type Point = { x: number; y: number }
const graphSize = { x: 1000, y: 540 }
const originalPositions: Record<CraftBranchDestination, Point> = {
  A: { x: 500, y: 62 }, B: { x: 240, y: 165 }, C: { x: 755, y: 165 },
  D: { x: 180, y: 320 }, E: { x: 500, y: 320 }, F: { x: 820, y: 320 },
  goal: { x: 300, y: 477 }, stop: { x: 700, y: 477 },
}
const positions = new Map<CraftBranchId, Point>()
const graphBindings = new WeakSet<HTMLElement>()
let library: CraftBranchSavedRoute[] | null | undefined
let preserved = draftSignature()
let baselineName = ''
let pending: { action: 'load' | 'remove'; route: string } | undefined
const libraryDraft = { name: '', existing: '', transfer: '', renamed: '', transferOpen: false, notice: '', failed: false }

function routePositions(): CraftBranchSavedRoute['positions'] {
  return Object.fromEntries(craftBranchIds.flatMap(id => {
    const point = positions.get(id)
    return point ? [[id, { ...point }]] : []
  }))
}
function draftSignature() {
  return JSON.stringify([draft, routePositions()])
}

export function invalidateCraftRoutes() {
  library = undefined
  pending = undefined
  baselineName = ''
  libraryDraft.existing = ''
  libraryDraft.notice = ''
}

function availableRoutes() {
  if (library === undefined) {
    try {
      library = readCraftBranchLibrary(localStorage)
    } catch {
      library = null
    }
  }
  return library
}

function renderRouteLibrary() {
  const routes = availableRoutes()
  const chosen = routes?.some(route => route.name === libraryDraft.existing) ?? false
  const hasRoutes = routes?.length !== 0 && routes !== null
  const action = (key: string, label: string, disabled = false) =>
    '<button type="button" class="button" data-branch-route-action="' + key + '"' + (disabled ? ' disabled' : '') + '>' + label + '</button>'
  const notice = libraryDraft.notice
    ? '<p id="craft-branch-route-status" class="fine' + (libraryDraft.failed ? ' craft-sim-error' : '') +
      '" role="' + (libraryDraft.failed ? 'alert' : 'status') + '" tabindex="-1">' + e(libraryDraft.notice) + '</p>' : ''
  return '<section class="craft-branch-library" aria-label="Saved branching routes"><h3>Saved routes</h3>' +
    '<p class="fine">Routes keep the step inputs and canvas layout on this device. Results are recalculated when you run them.</p>' +
    (routes === null ? '<p class="craft-sim-error">Saved routes could not be read. The existing data has not been changed.</p>' :
      '<div class="craft-branch-save-row"><label><span>Save route as</span><input id="craft-branch-route-name" maxlength="64" value="' +
      e(libraryDraft.name) + '"></label>' + action('save', 'Save as new', routes.length >= craftBranchLibraryLimit) + '</div>' +
      (routes.length >= craftBranchLibraryLimit ? '<p class="fine">24 routes saved. Remove one to save or import another.</p>' : '') +
      (hasRoutes ? '<div class="craft-branch-save-row"><label><span>Saved route</span><select id="craft-branch-route-existing">' +
        '<option value="">Choose a route</option>' + routes.map(route => '<option value="' + e(route.name) + '"' +
        (route.name === libraryDraft.existing ? ' selected' : '') + '>' + e(route.name) + '</option>').join('') + '</select></label>' +
        action('load', 'Load route', !chosen) + action('remove', 'Remove route', !chosen) + '</div>' : '') +
      (pending ? '<div class="craft-branch-save-confirm" role="group" aria-label="Confirm route action"><p>' +
        e(pending.action === 'load' ? 'Replace your unsaved draft with ' + pending.route + '?' :
          'Remove ' + pending.route + ' from saved routes? Your current draft will not change.') + '</p>' +
        action('confirm', pending.action === 'load' ? 'Replace current draft' : 'Confirm removal') + action('cancel', 'Cancel') + '</div>' : '') +
      '<details class="craft-sim-assumptions" data-branch-route-transfer' + (libraryDraft.transferOpen ? ' open' : '') +
      '><summary>Import or export JSON</summary><div class="craft-staged-content"><p class="fine">Copy an exported route to keep a backup. Import creates a new saved route; it does not load or replace the current draft.</p>' +
      action('export', 'Show saved route JSON', !chosen) +
      '<label><span>Route JSON</span><textarea id="craft-branch-route-json" rows="5" maxlength="' + craftBranchTransferLimit + '">' +
      e(libraryDraft.transfer) + '</textarea></label><label><span>Import under a different name (optional)</span>' +
      '<input id="craft-branch-route-rename" maxlength="64" value="' + e(libraryDraft.renamed) + '"></label>' +
      action('import', 'Import as new route', routes.length >= craftBranchLibraryLimit) + '</div></details>') + notice + '</section>'
}

function updateRouteLibrary(root: HTMLElement, focus?: string) {
  const host = root.querySelector('[data-craft-branch-library]')
  if (!host) return
  host.innerHTML = renderRouteLibrary()
  if (focus) host.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
}

function captureLibraryControls(root: HTMLElement) {
  const read = (id: string) => root.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '#craft-branch-route-' + id)?.value ?? ''
  libraryDraft.name = read('name')
  libraryDraft.existing = read('existing')
  libraryDraft.transfer = read('json')
  libraryDraft.renamed = read('rename')
  libraryDraft.transferOpen = root.querySelector<HTMLDetailsElement>('[data-branch-route-transfer]')?.open ?? false
}

function applyStoredRoute(root: HTMLElement, route: CraftBranchSavedRoute) {
  draft.unit = route.unit
  craftBranchIds.forEach(id => { draft.nodes[id] = blank() })
  route.nodes.forEach(node => {
    draft.nodes[node.id] = { probability: String(Number((node.probability * 100).toPrecision(12))), cost: String(node.cost), hit: node.hit, miss: node.miss }
  })
  positions.clear()
  for (const id of craftBranchIds) {
    const point = route.positions[id]
    if (point) positions.set(id, { ...point })
  }
  baselineName = route.name
  preserved = draftSignature()
  error = ''
  result = undefined
  open = true
  libraryDraft.name = ''
  libraryDraft.existing = route.name
  libraryDraft.notice = 'Loaded ' + route.name + '. Choose Compare paths to calculate results.'
  const panel = root.querySelector<HTMLElement>('[data-details-key="craft-branch-simulator"]')
  if (panel) panel.outerHTML = renderCraftBranching()
  root.querySelector<HTMLElement>('#craft-branch-route-status')?.focus({ preventScroll: true })
}

function libraryAction(root: HTMLElement, action: string) {
  captureLibraryControls(root)
  const routes = availableRoutes()
  if (routes === null) return
  libraryDraft.notice = ''
  libraryDraft.failed = false
  let focus = '#craft-branch-route-status'
  const persist = (next: CraftBranchSavedRoute[]) => {
    let current
    try {
      current = readCraftBranchLibrary(localStorage)
    } catch {
      library = null
      throw new Error('The library could not be read again. No saved routes were changed.')
    }
    if (JSON.stringify(current) !== JSON.stringify(routes)) {
      library = current
      throw new Error('The route library changed elsewhere. Review the saved list before retrying.')
    }
    writeCraftBranchLibrary(localStorage, next)
    library = next
  }
  const chosen = routes.find(route => route.name === libraryDraft.existing)
  const queued = pending
  pending = undefined
  try {
    if (action === 'save' || action === 'import') {
      if (routes.length >= craftBranchLibraryLimit) throw new Error('Keep at most 24 saved routes.')
      const form = root.querySelector<HTMLFormElement>('#craft-branching-simulator-form')
      if (action === 'save' && form) captureCraftBranchingDraft(form)
      const route = action === 'save' ? makeCraftBranchSavedRoute(libraryDraft.name, draft.unit, draftSteps(), routePositions()) :
        importCraftBranchRoute(libraryDraft.transfer, libraryDraft.renamed)
      persist([...routes, route])
      if (action === 'save') {
        baselineName = route.name
        preserved = draftSignature()
        libraryDraft.name = ''
      }
      libraryDraft.existing = route.name
      libraryDraft.notice = action === 'save' ? 'Saved ' + route.name + ' as a new route.' : 'Imported ' + route.name + '. Your draft is unchanged.'
    } else if (action === 'load' && chosen) {
      if (draftSignature() === preserved) return applyStoredRoute(root, chosen)
      pending = { action: 'load', route: chosen.name }
      focus = '[data-branch-route-action="confirm"]'
    } else if (action === 'remove' && chosen) {
      pending = { action: 'remove', route: chosen.name }
      focus = '[data-branch-route-action="confirm"]'
    } else if (action === 'confirm' && queued) {
      const entry = routes.find(route => route.name === queued.route)
      if (!entry) throw new Error('That route is no longer saved.')
      if (queued.action === 'load') return applyStoredRoute(root, entry)
      persist(routes.filter(route => route.name !== entry.name))
      if (baselineName === entry.name) {
        baselineName = ''
        preserved = ''
      }
      libraryDraft.existing = ''
      libraryDraft.notice = 'Removed ' + entry.name + ' from saved routes. Your draft is unchanged.'
    } else if (action === 'cancel') {
      focus = '#craft-branch-route-existing'
    } else if (action === 'export' && chosen) {
      libraryDraft.transfer = exportCraftBranchRoute(chosen)
      libraryDraft.transferOpen = true
      focus = '#craft-branch-route-json'
    }
  } catch (reason) {
    libraryDraft.notice = reason instanceof Error ? reason.message : 'Could not update saved routes.'
    libraryDraft.failed = true
  }
  updateRouteLibrary(root, focus)
  if (focus === '#craft-branch-route-json') root.querySelector<HTMLTextAreaElement>(focus)?.select()
}
const graphPoint = (id: CraftBranchDestination) => isCraftBranchId(id) ? positions.get(id) ?? originalPositions[id] : originalPositions[id]
const configured = (node: DraftNode) => Boolean(node.probability || node.cost || node.hit !== 'goal' || node.miss !== 'stop')
const nodeLabel = (id: CraftBranchDestination) => isCraftBranchId(id) ? 'Step ' + id : terminalLabels[id]

function statusLabel(id: CraftBranchId) {
  const node = draft.nodes[id]
  if (!configured(node)) return 'Not entered'
  const chance = Number(node.probability)
  return node.probability && Number.isFinite(chance) && chance >= 0 && chance <= 100
    ? percent(chance / 100) + ' hit' : 'Enter odds'
}

function locationStyle(id: CraftBranchDestination) {
  const point = graphPoint(id)
  return 'left:' + (100 * point.x / graphSize.x) + '%;top:' + (100 * point.y / graphSize.y) + '%'
}

function pathBetween(a: Point, b: Point, lane: number) {
  const dy = b.y - a.y
  const dx = b.x - a.x
  const horizontal = Math.abs(dx) > Math.abs(dy) * 1.6
  const sign = Math.sign(horizontal ? dx : dy) || 1
  if (horizontal) {
    const from = { x: a.x + sign * 77, y: a.y + lane / 2 }
    const to = { x: b.x - sign * 82, y: b.y + lane / 2 }
    const mid = (from.x + to.x) / 2 + lane
    return 'M' + from.x + ',' + from.y + 'C' + mid + ',' + from.y + ' ' + mid + ',' + to.y + ' ' + to.x + ',' + to.y
  }
  const from = { x: a.x + lane, y: a.y + sign * 32 }
  const to = { x: b.x + lane, y: b.y - sign * 34 }
  const mid = (from.y + to.y) / 2 + lane
  return 'M' + from.x + ',' + from.y + 'C' + from.x + ',' + mid + ' ' + to.x + ',' + mid + ' ' + to.x + ',' + to.y
}

function graphLinks() {
  return craftBranchIds.flatMap(from => {
    const node = draft.nodes[from]
    if (!configured(node)) return []
    return (['hit', 'miss'] as const).flatMap(kind => {
      const to = node[kind]
      return isCraftBranchDestination(to) ? [{ from, to, kind }] : []
    })
  })
}

function renderGraphEdges() {
  return graphLinks().map(({ from, to, kind }) =>
    '<path class="craft-branch-edge is-' + kind + '" data-craft-edge="' + from + '-' + kind + '-' + to +
    '" d="' + pathBetween(graphPoint(from), graphPoint(to), kind === 'hit' ? -14 : 14) +
    '" marker-end="url(#craft-branch-arrow-' + kind + ')" />').join('')
}

function renderGraphOutline() {
  const links = graphLinks()
  return links.length ? links.map(({ from, to, kind }) => '<li>' +
    e(nodeLabel(from) + ' on ' + kind + ': ' + nodeLabel(to)) + '</li>').join('') : '<li>No connections entered yet.</li>'
}

function renderGraph() {
  return '<section class="craft-branch-editor" aria-label="Branching flow editor">' +
    '<p id="craft-branch-graph-help" class="fine">Drag steps to arrange the flow, or use arrow keys. Press Enter or click a step to edit its hit and miss destinations below.</p>' +
    '<div class="craft-branch-legend" aria-hidden="true"><span class="is-hit">Hit</span><span class="is-miss">Miss</span></div>' +
    '<div class="craft-branch-graph" data-craft-branch-graph>' +
    '<svg aria-hidden="true" focusable="false" viewBox="0 0 1000 540" preserveAspectRatio="none"><defs>' +
    (['hit', 'miss'] as const).map(kind => '<marker id="craft-branch-arrow-' + kind +
      '" class="is-' + kind + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z"/></marker>').join('') +
    '</defs><g data-craft-branch-edges>' + renderGraphEdges() + '</g></svg>' +
    craftBranchIds.map(id => '<button type="button" class="craft-branch-graph-node' +
      (configured(draft.nodes[id]) ? '' : ' is-empty') + '" data-craft-branch-node="' + id +
      '" aria-describedby="craft-branch-graph-help" style="' + locationStyle(id) + '"><strong>' + nodeLabel(id) +
      '</strong><small>' + e(statusLabel(id)) + '</small></button>').join('') +
    (['goal', 'stop'] as const).map(id => '<span class="craft-branch-graph-node is-terminal is-' + id +
      '" style="' + locationStyle(id) + '">' + e(nodeLabel(id)) + '</span>').join('') +
    '</div><ul class="sr-only" aria-label="Current flow connections" data-craft-graph-outline>' +
    renderGraphOutline() + '</ul></section>'
}

function repaint(root: HTMLElement, refreshLabels = false) {
  const graph = root.querySelector('[data-craft-branch-graph]')
  const edges = graph?.querySelector('[data-craft-branch-edges]')
  if (edges) edges.innerHTML = renderGraphEdges()
  graph?.querySelectorAll<HTMLElement>('[data-craft-branch-node]').forEach(button => {
    const id = button.dataset.craftBranchNode ?? ''
    if (!isCraftBranchId(id)) return
    button.style.cssText = locationStyle(id)
    if (refreshLabels) {
      button.classList.toggle('is-empty', !configured(draft.nodes[id]))
      const label = button.querySelector('small')
      if (label) label.textContent = statusLabel(id)
    }
  })
  if (refreshLabels) {
    const outline = root.querySelector('[data-craft-graph-outline]')
    if (outline) outline.innerHTML = renderGraphOutline()
  }
}

function moveNode(id: CraftBranchId, point: Point) {
  positions.set(id, {
    x: Math.max(94, Math.min(906, Math.round(point.x))),
    y: Math.max(40, Math.min(502, Math.round(point.y))),
  })
}

export function bindCraftBranchGraphHandlers(root: HTMLElement) {
  if (graphBindings.has(root)) return
  graphBindings.add(root)
  let drag: { button: HTMLButtonElement; id: CraftBranchId; pointer: number; initial: Point; startX: number; startY: number; moved: boolean } | undefined
  let suppressClick = false
  const getButton = (target: EventTarget | null) => target instanceof Element
    ? target.closest<HTMLButtonElement>('button[data-craft-branch-node]') : null
  const onFieldChange = (event: Event) => {
    if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return
    const form = event.target.form
    if (form?.id !== 'craft-branching-simulator-form') return
    const before = JSON.stringify(draft)
    captureCraftBranchingDraft(form)
    if (before === JSON.stringify(draft)) return
    repaint(root, true)
    // Do not leave a result from an older graph looking like it belongs to these inputs.
    const output = root.querySelector('[data-craft-branch-output]')
    if (output) output.innerHTML = ''
  }
  root.addEventListener('input', onFieldChange)
  root.addEventListener('change', onFieldChange)
  root.addEventListener('change', event => {
    if (event.target instanceof HTMLSelectElement && event.target.id === 'craft-branch-route-existing') {
      captureLibraryControls(root)
      pending = undefined
      updateRouteLibrary(root, '#craft-branch-route-existing')
    }
  })
  root.addEventListener('click', event => {
    const routeAction = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('button[data-branch-route-action]')?.dataset.branchRouteAction : undefined
    if (routeAction) return libraryAction(root, routeAction)
    const button = getButton(event.target)
    if (!button) return
    if (suppressClick && event.detail > 0) {
      suppressClick = false
      return
    }
    const id = button.dataset.craftBranchNode ?? ''
    if (!isCraftBranchId(id)) return
    root.querySelector<HTMLInputElement>('#craft-branch-step-' + id + ' input')?.focus()
  })
  root.addEventListener('keydown', event => {
    const button = getButton(event.target)
    const id = button?.dataset.craftBranchNode ?? ''
    const deltas: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    }
    if (!isCraftBranchId(id) || !Object.prototype.hasOwnProperty.call(deltas, event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 60 : 25
    const delta = deltas[event.key]
    const point = graphPoint(id)
    moveNode(id, { x: point.x + step * delta.x, y: point.y + step * delta.y })
    repaint(root)
  })
  root.addEventListener('pointerdown', event => {
    const button = getButton(event.target)
    const id = button?.dataset.craftBranchNode ?? ''
    suppressClick = false
    if (!button || event.button !== 0 || !isCraftBranchId(id)) return
    drag = { button, id, pointer: event.pointerId, initial: graphPoint(id), startX: event.clientX, startY: event.clientY, moved: false }
    button.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    const graph = drag.button.closest('[data-craft-branch-graph]')
    const bounds = graph?.getBoundingClientRect()
    if (!bounds || !bounds.width || !bounds.height) return
    drag.moved = true
    moveNode(drag.id, { x: drag.initial.x + dx * graphSize.x / bounds.width, y: drag.initial.y + dy * graphSize.y / bounds.height })
    repaint(root)
  })
  const stopDrag = (event: PointerEvent) => {
    if (drag?.pointer !== event.pointerId) return
    suppressClick = event.type === 'pointerup' && drag.moved
    drag = undefined
  }
  root.addEventListener('pointerup', stopDrag)
  root.addEventListener('pointercancel', stopDrag)
  root.addEventListener('lostpointercapture', stopDrag)
}

function outcomes() {
  if (error) return '<p class="craft-sim-error" id="craft-branch-sim-error" role="alert" tabindex="-1">' + e(error) + '</p>'
  if (!result) return ''
  const cost = (value: number) => digits.format(value) + ' ' + draft.unit
  const metrics = [
    ['Chance to reach goal', percent(result.success)],
    ['Chance to stop without item', percent(result.failure)],
    ['Mean total spend', cost(result.expectedSpend)],
    ['Median total spend', cost(result.p50Spend)],
    ['90th-percentile total spend', cost(result.p90Spend)],
    ['Highest possible spend', cost(result.maxSpend)],
  ]
  const routes = result.routes.map((route, index) => '<tr><th scope="row">' + (index + 1) + '</th><td>' +
    route.steps.map(step => step.node + ' ' + step.outcome).join(' / ') + '</td><td>' + terminalLabels[route.terminal] +
    '</td><td>' + e(percent(route.probability)) + '</td><td>' + e(cost(route.cost)) + '</td></tr>').join('')
  return '<section class="craft-sim-results" aria-labelledby="craft-branch-sim-results-title"><h3 id="craft-branch-sim-results-title" tabindex="-1">Branching results</h3>' +
    '<p class="fine">Totals use every modeled route, including failures. Values are exact for the entered model, with rounded display.</p>' +
    '<dl class="craft-branch-metrics">' + metrics.map(([label, value]) => '<div><dt>' + e(label) + '</dt><dd>' +
      e(value) + '</dd></div>').join('') + '</dl>' +
    '<details class="craft-sim-assumptions" data-details-key="craft-branch-route-breakdown"><summary>Route breakdown (' + result.routes.length + ')</summary>' +
    '<p class="fine">Reached at least once in a run: ' + result.reach.map(node => node.step + ' ' + e(percent(node.probability))).join(', ') + '.</p>' +
    '<div class="craft-sim-table-wrap" role="region" aria-label="Branching route breakdown" tabindex="0"><table><caption class="sr-only">Branching probabilities and spend by route</caption>' +
    '<thead><tr><th scope="col">No.</th><th scope="col">Path</th><th scope="col">Outcome</th><th scope="col">Chance</th><th scope="col">Spend</th></tr></thead><tbody>' +
    routes + '</tbody></table></div></details></section>'
}

export function renderCraftBranching() {
  return '<details class="craft-staged-simulator craft-branch-simulator" data-details-key="craft-branch-simulator"' + (open ? ' open' : '') +
    '><summary>Branching decision paths</summary><div class="craft-staged-content"><p class="fine">Start at A. Pay once on entering a step, then route the hit or miss. ' +
    'Only enter steps you want in the graph. Loops are not supported here. Odds, costs and destinations are your assumptions, not game calculations.</p>' +
    '<div data-craft-branch-library>' + renderRouteLibrary() + '</div>' +
    '<form id="craft-branching-simulator-form" class="craft-sim-form"><label><span>Shared cost unit</span><input name="unit" type="text" maxlength="32" value="' +
    e(draft.unit) + '" required></label>' + renderGraph() + '<div class="craft-sim-strategies">' +
    craftBranchIds.map(branchNode).join('') + '</div>' +
    '<div class="actions"><button type="submit" class="button primary">Compare paths</button></div></form><div data-craft-branch-output>' + outcomes() + '</div></div></details>'
}
