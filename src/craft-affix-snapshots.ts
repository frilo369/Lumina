import { catalogWeight, craftNativePoolCap, type CraftAffixSide } from './craft-catalog'
import type { CatalogPoolRow } from './intelligence'

export const craftSnapshotMaxBytes = 512 * 1024
const format = 'lumina.affix-pool'
const scope = 'natural-affixes'
export interface CraftAffixSnapshot {
  format: typeof format
  version: 1
  scope: typeof scope
  patch: string
  base: { id: string; name: string }
  itemLevel: number
  side: CraftAffixSide
  rows: Array<Required<CatalogPoolRow>>
}
type Input = Omit<CraftAffixSnapshot, 'format' | 'version' | 'scope' | 'rows'> & { rows: CatalogPoolRow[] }
type Parsed = { snapshot: CraftAffixSnapshot; error?: never } | { snapshot?: never; error: string }

function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const names = Object.keys(value)
  return names.length === keys.length && keys.every(k => Object.hasOwn(value, k))
}
function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value)
}
function textArray(value: unknown, count: number, length: number): value is string[] {
  return Array.isArray(value) && value.length <= count && value.every(item => text(item, length))
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function parseCraftAffixSnapshot(json: string): Parsed {
  if (json.length > craftSnapshotMaxBytes || new TextEncoder().encode(json).length > craftSnapshotMaxBytes) {
    return { error: 'Snapshot must be at most 512 KiB.' }
  }
  let data: unknown
  try { data = JSON.parse(json) } catch { return { error: 'Paste valid JSON exported from Lumina Modifier data.' } }
  if (!record(data, ['format', 'version', 'scope', 'patch', 'base', 'itemLevel', 'side', 'rows']) ||
      data.format !== format || data.version !== 1 || data.scope !== scope ||
      !text(data.patch, 64) || !/^[a-z\d][a-z\d._+\- ]*$/i.test(data.patch) ||
      !record(data.base, ['id', 'name']) || !text(data.base.id, 350) || !data.base.id.startsWith('base:') || data.base.id.length === 5 ||
      !text(data.base.name, 240) || !integer(data.itemLevel, 1, 100) ||
      (data.side !== 'prefix' && data.side !== 'suffix') ||
      !Array.isArray(data.rows) || data.rows.length > craftNativePoolCap) {
    return { error: 'This is not a supported version 1 Lumina natural-affix snapshot.' }
  }
  const rows: CraftAffixSnapshot['rows'] = []
  for (const row of data.rows) {
    if (!record(row, ['name', 'groups', 'lines', 'level', 'weight']) || !text(row.name, 240) ||
        !textArray(row.groups, 32, 240) || !textArray(row.lines, 24, 512) ||
        !integer(row.level, 0, data.itemLevel) || (row.weight !== null && !integer(row.weight, 0, 4_294_967_295))) {
      return { error: 'A snapshot modifier has unsupported fields or values.' }
    }
    rows.push({ name: row.name, groups: row.groups, lines: row.lines, level: row.level, weight: row.weight })
  }
  return {
    snapshot: { format, version: 1, scope, patch: data.patch, base: { id: data.base.id, name: data.base.name },
      itemLevel: data.itemLevel, side: data.side, rows },
  }
}

export function exportCraftAffixSnapshot(input: Input) {
  const json = JSON.stringify({
    format, version: 1, scope, patch: input.patch, base: input.base,
    itemLevel: input.itemLevel, side: input.side,
    rows: input.rows.map(row => ({ name: row.name, groups: row.groups, lines: row.lines,
      level: row.level, weight: row.weight === undefined ? null : row.weight })),
  })
  const parsed = parseCraftAffixSnapshot(json)
  return parsed.snapshot ? { json, snapshot: parsed.snapshot } : { error: parsed.error }
}

export type CraftSnapshotChange = {
  kind: 'only-local' | 'only-imported' | 'known-weight' | 'weight-coverage' | 'modifier-text'
  current?: Required<CatalogPoolRow>
  imported?: Required<CatalogPoolRow>
}
export interface CraftSnapshotComparison {
  changes: CraftSnapshotChange[]
  ambiguous: number
  textUnreported: number
  partial: boolean
}
const key = (row: CatalogPoolRow) => JSON.stringify([row.name, row.level, [...row.groups].sort()])
function index(rows: CraftAffixSnapshot['rows']) {
  const byKey = new Map<string, CraftAffixSnapshot['rows']>()
  for (const row of rows) {
    const id = key(row)
    const bucket = byKey.get(id) ?? []
    bucket.push(row)
    byKey.set(id, bucket)
  }
  return byKey
}

/** The native catalog has no stable affix ID or structured roll bounds here.
 * Use exact name + group set + minimum level and show literal text differences.
 */
export function compareCraftAffixSnapshots(current: CraftAffixSnapshot, imported: CraftAffixSnapshot):
  { comparison: CraftSnapshotComparison; error?: never } | { comparison?: never; error: string } {
  if (current.base.id !== imported.base.id || current.itemLevel !== imported.itemLevel ||
      current.side !== imported.side || current.scope !== imported.scope) {
    return { error: 'The imported snapshot must match the current base ID, item level, and affix side.' }
  }
  const local = index(current.rows), prior = index(imported.rows)
  const partial = current.rows.length >= craftNativePoolCap || imported.rows.length >= craftNativePoolCap
  const changes: CraftSnapshotChange[] = []
  let ambiguous = 0, textUnreported = 0
  for (const k of new Set([...local.keys(), ...prior.keys()])) {
    const a = local.get(k) ?? []
    const b = prior.get(k) ?? []
    if (a.length > 1 || b.length > 1) { ambiguous++; continue }
    if (!a.length) { if (!partial) changes.push({ kind: 'only-imported', imported: b[0] }); continue }
    if (!b.length) { if (!partial) changes.push({ kind: 'only-local', current: a[0] }); continue }
    const current = a[0], imported = b[0]
    if (JSON.stringify(current.lines) !== JSON.stringify(imported.lines)) {
      if (!current.lines.length || !imported.lines.length) textUnreported++
      else changes.push({ kind: 'modifier-text', current, imported })
    }
    if (current.weight !== imported.weight) {
      const unreported = catalogWeight(current.weight).kind === 'unknown' || catalogWeight(imported.weight).kind === 'unknown'
      changes.push({ kind: unreported ? 'weight-coverage' : 'known-weight', current, imported })
    }
  }
  return { comparison: { changes, ambiguous, textUnreported, partial } }
}
