import {
  craftBranchIds, isCraftBranchDestination, isCraftBranchId, validateCraftBranches,
  type CraftBranchId, type CraftBranchNode,
} from './craft-branching'

export const craftBranchLibraryLimit = 24
export const craftBranchTransferLimit = 12_000
const libraryKey = 'lumina.craft-branching-routes.v1'

export interface CraftBranchSavedRoute {
  version: 1
  name: string
  unit: string
  nodes: CraftBranchNode[]
  positions: Partial<Record<CraftBranchId, { x: number; y: number }>>
}

function plain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanText(input: unknown, max: number): string | undefined {
  if (typeof input !== 'string' || /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u.test(input)) return
  const value = input.trim()
  return value && [...value].length <= max ? value : undefined
}

function decodeRoute(value: unknown): CraftBranchSavedRoute {
  if (!plain(value) || value.version !== 1) throw new Error('Use a version 1 Lumina branching route.')
  const name = cleanText(value.name, 64)
  const unit = cleanText(value.unit, 32)
  if (!name || !unit) throw new Error('Enter a route name (up to 64 characters) and a cost unit (up to 32).')
  if (!Array.isArray(value.nodes) || value.nodes.length > craftBranchIds.length) throw new Error('Use one to six steps.')
  const nodes = value.nodes.map(node => {
    if (!plain(node) || typeof node.id !== 'string' || !isCraftBranchId(node.id) ||
        typeof node.hit !== 'string' || typeof node.miss !== 'string' ||
        !isCraftBranchDestination(node.hit) || !isCraftBranchDestination(node.miss) ||
        typeof node.cost !== 'number' || typeof node.probability !== 'number') throw new Error('A saved step is malformed.')
    return { id: node.id, probability: node.probability, cost: node.cost, hit: node.hit, miss: node.miss }
  })
  const error = validateCraftBranches(nodes)
  if (error) throw new Error(error)
  if (!plain(value.positions) || Object.keys(value.positions).length > craftBranchIds.length) throw new Error('The saved layout is malformed.')
  const positions: CraftBranchSavedRoute['positions'] = {}
  for (const [id, coords] of Object.entries(value.positions)) {
    if (!isCraftBranchId(id) || !plain(coords) || typeof coords.x !== 'number' || typeof coords.y !== 'number' ||
        !Number.isInteger(coords.x) || !Number.isInteger(coords.y) || coords.x < 94 || coords.x > 906 ||
        coords.y < 40 || coords.y > 502) throw new Error('A saved step position is outside the editor.')
    positions[id] = { x: coords.x, y: coords.y }
  }
  return { version: 1, name, unit, nodes, positions }
}

export function makeCraftBranchSavedRoute(
  name: string, unit: string, nodes: CraftBranchNode[], positions: CraftBranchSavedRoute['positions'],
) {
  return decodeRoute({ version: 1, name, unit, nodes, positions })
}

export function importCraftBranchRoute(raw: string, override = '') {
  if (!raw.trim() || raw.length > craftBranchTransferLimit) throw new Error('Paste a route JSON of at most 12,000 characters.')
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new Error('The pasted text is not valid JSON.') }
  const route = decodeRoute(parsed)
  return override.trim() ? decodeRoute({ ...route, name: override }) : route
}

export function exportCraftBranchRoute(route: CraftBranchSavedRoute) {
  return JSON.stringify(decodeRoute(route), null, 2)
}

export function readCraftBranchLibrary(storage: Pick<Storage, 'getItem'>): CraftBranchSavedRoute[] {
  const raw = storage.getItem(libraryKey)
  if (raw === null) return []
  if (raw.length > craftBranchLibraryLimit * craftBranchTransferLimit) throw new Error('The route library is too large.')
  const value: unknown = JSON.parse(raw)
  if (!plain(value) || value.version !== 1 || !Array.isArray(value.routes) || value.routes.length > craftBranchLibraryLimit) {
    throw new Error('The saved route library has an unsupported format.')
  }
  const routes = value.routes.map(decodeRoute)
  if (new Set(routes.map(route => route.name.toLocaleLowerCase())).size !== routes.length) {
    throw new Error('The route library contains duplicate names.')
  }
  return routes
}

export function writeCraftBranchLibrary(storage: Pick<Storage, 'setItem'>, routes: readonly CraftBranchSavedRoute[]) {
  if (routes.length > craftBranchLibraryLimit) throw new Error('Keep at most 24 saved routes.')
  const verified = routes.map(decodeRoute)
  if (new Set(verified.map(route => route.name.toLocaleLowerCase())).size !== routes.length) {
    throw new Error('A route with this name is already saved. Choose a different name.')
  }
  storage.setItem(libraryKey, JSON.stringify({ version: 1, routes: verified }))
}
