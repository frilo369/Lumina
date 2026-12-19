import { craftSnapshotMaxBytes, parseCraftAffixSnapshot, type CraftAffixSnapshot } from './craft-affix-snapshots'

export const craftArchiveKey = 'lumina.craft-affix-archive.v1'
const archiveMaxCount = 12
const archiveMaxBytes = 1_500_000
export const craftArchiveTransferMaxBytes = archiveMaxBytes + 256
const transferFormat = 'lumina.affix-archive-transfer'
type ArchiveStorage = Pick<Storage, 'getItem' | 'setItem'>
export interface CraftArchivedPool {
  id: string
  name: string
  source: 'bundled' | 'imported'
  savedAt: number
  transferred?: true
  snapshot: CraftAffixSnapshot
}
type ArchiveRead = { entries: CraftArchivedPool[]; error?: never } | { entries: []; error: string }
type ArchiveResult = { entry: CraftArchivedPool; error?: never } | { entry?: never; error: string }

const bytes = (value: string) => new TextEncoder().encode(value).length
const named = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= 64 && !/[\u0000-\u001f\u007f]/.test(value)
const object = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key))

export function readCraftArchive(storage: ArchiveStorage): ArchiveRead {
  try {
    const raw = storage.getItem(craftArchiveKey)
    if (raw === null) return { entries: [] }
    if (raw.length > archiveMaxBytes || bytes(raw) > archiveMaxBytes) throw new Error()
    const data: unknown = JSON.parse(raw)
    if (!object(data, ['version', 'entries']) || data.version !== 1 || !Array.isArray(data.entries) ||
        data.entries.length > archiveMaxCount) throw new Error()
    const entries: CraftArchivedPool[] = []
    const ids = new Set<string>()
    for (const entry of data.entries) {
      if ((!object(entry, ['id', 'name', 'savedAt', 'source', 'snapshot']) &&
           !(object(entry, ['id', 'name', 'savedAt', 'source', 'snapshot', 'transferred']) && entry.transferred === true)) ||
          typeof entry.id !== 'string' ||
          !/^[a-z\d-]{1,48}$/.test(entry.id) || ids.has(entry.id) || !named(entry.name) ||
          !Number.isSafeInteger(entry.savedAt) || typeof entry.savedAt !== 'number' || entry.savedAt < 1 ||
          entry.savedAt > 8_640_000_000_000_000 ||
          (entry.source !== 'bundled' && entry.source !== 'imported')) throw new Error()
      const parsed = parseCraftAffixSnapshot(JSON.stringify(entry.snapshot))
      if (!parsed.snapshot) throw new Error()
      entries.push({ id: entry.id, name: entry.name, source: entry.source, ...(entry.transferred === true ? { transferred: true } : {}), savedAt: entry.savedAt, snapshot: parsed.snapshot })
      ids.add(entry.id)
    }
    return { entries }
  } catch {
    return { entries: [], error: 'Could not read the local snapshot archive. No saved baselines were changed.' }
  }
}

export function matchesCraftArchiveContext(current: CraftAffixSnapshot, stored: CraftAffixSnapshot) {
  return current.base.id === stored.base.id && current.itemLevel === stored.itemLevel &&
    current.side === stored.side && current.scope === stored.scope
}
export function compatibleCraftBaselines(entries: CraftArchivedPool[], current?: CraftAffixSnapshot) {
  return current ? entries.filter(entry => matchesCraftArchiveContext(current, entry.snapshot)) : []
}

function writeArchive(entries: CraftArchivedPool[], storage: ArchiveStorage) {
  const json = JSON.stringify({ version: 1, entries })
  if (json.length > archiveMaxBytes || bytes(json) > archiveMaxBytes) return 'Local archive is full. Export or remove a saved baseline before adding another.'
  try { storage.setItem(craftArchiveKey, json) }
  catch { return 'Could not save the local snapshot archive. No saved baselines were changed.' }
}

export function saveCraftBaseline(storage: ArchiveStorage, name: string, snapshot: CraftAffixSnapshot,
  source: CraftArchivedPool['source'], now = Date.now()): ArchiveResult {
  const normalized = name.trim()
  if (!named(normalized)) return { error: 'Use a baseline name from 1 to 64 characters.' }
  const raw = JSON.stringify(snapshot)
  if (raw.length > craftSnapshotMaxBytes) return { error: 'Snapshot exceeds the per-pool archive limit.' }
  const parsed = parseCraftAffixSnapshot(raw)
  if (!parsed.snapshot) return { error: parsed.error }
  const { entries, error } = readCraftArchive(storage)
  if (error) return { error }
  if (entries.length >= archiveMaxCount) return { error: 'Local archive can hold up to 12 baselines. Remove a saved baseline before adding another.' }
  if (entries.some(entry => entry.name.toLowerCase() === normalized.toLowerCase() && matchesCraftArchiveContext(parsed.snapshot, entry.snapshot))) {
    return { error: 'That baseline name is already used for this base, item level, and side. Choose a different name.' }
  }
  const safeTime = Number.isFinite(now) && now > 0 && now <= 8_640_000_000_000_000 ? Math.floor(now) : Date.now()
  const prefix = safeTime.toString(36) + '-'
  let index = 0
  while (entries.some(entry => entry.id === prefix + index)) index++
  const entry: CraftArchivedPool = {
    id: prefix + index, name: normalized, source, savedAt: safeTime, snapshot: parsed.snapshot,
  }
  const writeError = writeArchive([entry, ...entries], storage)
  return writeError ? { error: writeError } : { entry }
}
export function removeCraftBaseline(storage: ArchiveStorage, id: string): ArchiveResult {
  const { entries, error } = readCraftArchive(storage)
  if (error) return { error }
  const entry = entries.find(row => row.id === id)
  if (!entry) return { error: 'That baseline was not found. No saved baselines were removed.' }
  const writeError = writeArchive(entries.filter(row => row.id !== id), storage)
  return writeError ? { error: writeError } : { entry }
}

export function exportCraftArchive(storage: ArchiveStorage): { json: string; count: number; error?: never } | { error: string; json?: never; count?: never } {
  const { entries, error } = readCraftArchive(storage)
  if (error) return { error }
  if (!entries.length) return { error: 'There are no saved baselines to transfer.' }
  return { json: JSON.stringify({ format: transferFormat, version: 1, entries }), count: entries.length }
}

export function mergeCraftArchive(storage: ArchiveStorage, json: string):
  { added: number; duplicates: number; conflicts: number; error?: never } | { error: string; added?: never; duplicates?: never; conflicts?: never } {
  if (json.length > craftArchiveTransferMaxBytes || bytes(json) > craftArchiveTransferMaxBytes) {
    return { error: 'Archive transfer is too large. Use up to 1.5 MB per local archive.' }
  }
  let data: unknown
  try { data = JSON.parse(json) } catch { return { error: 'Paste valid archive JSON exported from Lumina.' } }
  if (!object(data, ['format', 'version', 'entries']) || data.format !== transferFormat ||
      data.version !== 1 || !Array.isArray(data.entries) || !data.entries.length || data.entries.length > archiveMaxCount) {
    return { error: 'This is not a supported version 1 Lumina archive export.' }
  }
  // Reuse the existing per-entry archive schema check, with no storage writes.
  const imported = readCraftArchive({ getItem: () => JSON.stringify({ version: 1, entries: data.entries }), setItem: () => {} })
  if (imported.error) return { error: 'The archive contains unsupported or malformed baselines. Nothing was imported.' }
  const local = readCraftArchive(storage)
  if (local.error) return { error: local.error }
  const result = [...local.entries]
  let duplicates = 0, conflicts = 0, added = 0
  const reserved = new Set(result.map(entry => entry.id))
  for (const incoming of imported.entries) {
    const collision = result.find(entry => entry.name.trim().toLowerCase() === incoming.name.trim().toLowerCase() &&
      matchesCraftArchiveContext(entry.snapshot, incoming.snapshot))
    if (collision) {
      if (JSON.stringify(collision.snapshot) === JSON.stringify(incoming.snapshot)) duplicates++
      else conflicts++
      continue
    }
    let id = incoming.id
    let counter = 0
    while (reserved.has(id)) id = 'transfer-' + counter++
    reserved.add(id)
    result.push({ ...incoming, id, transferred: true })
    added++
  }
  if (!added) return { added, duplicates, conflicts }
  if (result.length > archiveMaxCount) {
    return { error: 'Merge would exceed 12 saved baselines. No baselines were imported or overwritten.' }
  }
  const error = writeArchive(result, storage)
  return error ? { error } : { added, duplicates, conflicts }
}
