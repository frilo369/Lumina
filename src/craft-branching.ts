/** Independent user-authored branching outcomes, not a Path of Exile crafting engine. */
export const craftBranchIds = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export type CraftBranchId = typeof craftBranchIds[number]
export type CraftBranchDestination = CraftBranchId | 'goal' | 'stop'
export const craftBranchCostLimit = 1_000_000_000

export interface CraftBranchNode {
  id: CraftBranchId
  probability: number
  cost: number
  hit: CraftBranchDestination
  miss: CraftBranchDestination
}
export interface CraftBranchRoute {
  steps: { node: CraftBranchId; outcome: 'hit' | 'miss' }[]
  terminal: 'goal' | 'stop'
  probability: number
  cost: number
}

export const isCraftBranchId = (id: string): id is CraftBranchId =>
  (craftBranchIds as readonly string[]).includes(id)
export const isCraftBranchDestination = (id: string): id is CraftBranchDestination =>
  isCraftBranchId(id) || id === 'goal' || id === 'stop'

type ValidGraph = { ok: true; nodes: ReadonlyMap<CraftBranchId, CraftBranchNode> }
function checkGraph(input: readonly CraftBranchNode[]): ValidGraph | { ok: false; error: string } {
  if (!Array.isArray(input) || input.length < 1 || input.length > craftBranchIds.length) {
    return { ok: false, error: 'Enter between one and six steps starting at A.' }
  }
  const nodes = new Map<CraftBranchId, CraftBranchNode>()
  for (const node of input) {
    if (!node || !isCraftBranchId(node.id)) return { ok: false, error: 'Each step needs an ID from A through F.' }
    if (nodes.has(node.id)) return { ok: false, error: 'Step ' + node.id + ' is entered twice.' }
    if (!Number.isFinite(node.probability) || node.probability < 0 || node.probability > 1) {
      return { ok: false, error: 'Step ' + node.id + ': enter a hit chance from 0% through 100%.' }
    }
    if (!Number.isFinite(node.cost) || node.cost < 0 || node.cost > craftBranchCostLimit) {
      return { ok: false, error: 'Step ' + node.id + ': enter a cost from zero through 1 billion.' }
    }
    if (!isCraftBranchDestination(node.hit) || !isCraftBranchDestination(node.miss)) {
      return { ok: false, error: 'Step ' + node.id + ': select two valid destinations.' }
    }
    nodes.set(node.id, node)
  }
  if (!nodes.has('A')) return { ok: false, error: 'Start by entering step A.' }
  for (const node of nodes.values()) {
    for (const destination of [node.hit, node.miss]) {
      if (isCraftBranchId(destination) && !nodes.has(destination)) {
        return { ok: false, error: 'Step ' + node.id + ' leads to step ' + destination + ', but that step is blank.' }
      }
    }
  }
  const active = new Set<CraftBranchId>()
  const visited = new Set<CraftBranchId>()
  function visit(id: CraftBranchId): string | undefined {
    if (active.has(id)) return 'The path loops back to step ' + id + '. Use the staged simulator for restarts.'
    if (visited.has(id)) return
    const node = nodes.get(id)!
    active.add(id)
    for (const dest of [node.hit, node.miss]) {
      if (isCraftBranchId(dest)) {
        const cycle = visit(dest)
        if (cycle) return cycle
      }
    }
    active.delete(id)
    visited.add(id)
  }
  const cycle = visit('A')
  if (cycle) return { ok: false, error: cycle }
  const unused = [...nodes.keys()].filter(id => !visited.has(id))
  if (unused.length) return { ok: false, error: 'No path from A to step' + (unused.length === 1 ? ' ' : 's ') + unused.join(', ') + '.' }
  return { ok: true, nodes }
}

export function validateCraftBranches(input: readonly CraftBranchNode[]): string | undefined {
  const result = checkGraph(input)
  return result.ok ? undefined : result.error
}

/** Enumerate every positive-mass terminal path: at most 2^6 = 64 routes. */
export function modelCraftBranches(input: readonly CraftBranchNode[]) {
  const model = checkGraph(input)
  if (!model.ok) throw new Error(model.error)
  const nodes = model.nodes
  const routes: CraftBranchRoute[] = []
  const reach = new Map<CraftBranchId, number>()
  function walk(dest: CraftBranchDestination, steps: CraftBranchRoute['steps'], probability: number, cost: number) {
    if (probability <= 0) return
    if (!isCraftBranchId(dest)) {
      routes.push({ steps, terminal: dest, probability, cost })
      return
    }
    const node = nodes.get(dest)!
    reach.set(dest, (reach.get(dest) ?? 0) + probability)
    walk(node.hit, [...steps, { node: dest, outcome: 'hit' }], probability * node.probability, cost + node.cost)
    walk(node.miss, [...steps, { node: dest, outcome: 'miss' }], probability * (1 - node.probability), cost + node.cost)
  }
  walk('A', [], 1, 0)
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  const probability = (terminal: CraftBranchRoute['terminal']) =>
    clamp(routes.reduce((sum, route) => sum + (route.terminal === terminal ? route.probability : 0), 0))
  // Mean paid cost includes failed routes and every paid step before the stop.
  const expectedSpend = routes.reduce((sum, route) => sum + route.probability * route.cost, 0)
  const byCost = [...routes].sort((a, b) => a.cost - b.cost)
  const percentile = (q: number) => {
    let total = 0
    for (const route of byCost) {
      total += route.probability
      if (total + 1e-12 >= q) return route.cost
    }
    return byCost.at(-1)?.cost ?? 0
  }
  return {
    success: probability('goal'),
    failure: probability('stop'),
    expectedSpend,
    p50Spend: percentile(0.5),
    p90Spend: percentile(0.9),
    maxSpend: byCost.at(-1)?.cost ?? 0,
    routes: routes.sort((a, b) => b.probability - a.probability || a.cost - b.cost),
    reach: [...nodes.values()].map(node => ({ step: node.id, probability: clamp(reach.get(node.id) ?? 0) })),
  }
}
