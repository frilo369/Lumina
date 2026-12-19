import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogPoolCoverage, catalogWeight, createCraftCatalog, filterCatalogPool, type CraftCatalogReader } from '../src/craft-catalog'
import type { CatalogPoolRow } from '../src/intelligence'

const row = (name: string, weight?: number | null): CatalogPoolRow =>
  ({ name, weight, groups: ['Life modifiers'], lines: ['Adds Maximum Life'], level: 18 })
const base = { id: 'base:bows:dualstring', kind: 'base', name: 'Dualstring Bow', category: 'Bows', facts: [] }
const noUpdate = () => {}

test('weights distinguish zero, unknown, and positive without deriving probability', () => {
  assert.deepEqual(catalogPoolCoverage([row('a', 100), row('b', 0), row('c', null), row('d', undefined), row('e', -1)]),
    { positive: 1, zero: 1, unknown: 3, mayBeCapped: false })
  assert.deepEqual(catalogWeight(Number.MAX_SAFE_INTEGER + 1), { kind: 'unknown' })
  assert.equal(catalogPoolCoverage(Array.from({ length: 600 }, () => row('cap', 1))).mayBeCapped, true)
  assert.deepEqual(filterCatalogPool([row('Healthy'), row('Hearty')], 'healthy maximum').map(r => r.name), ['Healthy'])
})

test('native reads use base searches only, bounded levels, no captured odds, and exact base IDs', async () => {
  const requested: unknown[] = []
  const reader: CraftCatalogReader = {
    async catalogInfo() { return { patch: '1.0', records: 42, generated: 'offline' } },
    async catalogBrowse(query, kind, offset) { requested.push([query, kind, offset]); return { total: 50, rows: [base, { ...base, id: 'gem:other', kind: 'gem' }] } },
    async catalogPool(id, level, side) { requested.push([id, level, side]); return [row('Healthy', 1000)] },
  }
  const catalog = createCraftCatalog(reader)
  await catalog.loadInfo(noUpdate)
  await catalog.browse('  Dualstring  ', 0, noUpdate)
  await catalog.page('next', noUpdate)
  await catalog.loadPool('gem:other', 82, 'suffix', noUpdate)
  assert.match(catalog.state.poolError, /listed base/)
  await catalog.loadPool(base.id, 101, 'suffix', noUpdate)
  assert.match(catalog.state.poolError, /1 to 100/)
  await catalog.loadPool(base.id, 82, 'suffix', noUpdate)
  assert.deepEqual(requested, [['Dualstring', 'base', 0], ['Dualstring', 'base', 24], [base.id, 82, 'suffix']])
  assert.equal(catalog.state.pool?.[0].weight, 1000)
  assert.equal(catalog.state.info?.patch, '1.0')
})

test('new searches do not display obsolete local pool responses', async () => {
  let resolve!: (rows: CatalogPoolRow[]) => void
  const catalog = createCraftCatalog({
    async catalogInfo() { throw new Error('No bundled resource') },
    async catalogBrowse() { return { rows: [base], total: 1 } },
    catalogPool: () => new Promise(done => { resolve = done }),
  })
  await catalog.browse('old', 0, noUpdate)
  const prior = catalog.loadPool(base.id, 82, 'prefix', noUpdate)
  await catalog.browse('new', 0, noUpdate)
  resolve([row('Old result', 100)])
  await prior
  assert.equal(catalog.state.pool, undefined)
  assert.equal(catalog.state.poolBusy, false)
  await catalog.loadInfo(noUpdate)
  assert.equal(catalog.state.infoError, true)
})

import { compareCraftAffixSnapshots, craftSnapshotMaxBytes, exportCraftAffixSnapshot, parseCraftAffixSnapshot } from '../src/craft-affix-snapshots'

const snapshotInput = (rows: CatalogPoolRow[], patch = '1.0.0', side: 'prefix' | 'suffix' = 'prefix') =>
  ({ base: { id: base.id, name: base.name }, itemLevel: 82, side, patch, rows })
const snapshot = (...args: Parameters<typeof snapshotInput>) => {
  const exported = exportCraftAffixSnapshot(snapshotInput(...args))
  assert.ok(exported.snapshot, exported.error)
  return exported.snapshot
}

test('snapshot JSON round-trips a versioned, bounded natural-affix pool', () => {
  const exported = exportCraftAffixSnapshot(snapshotInput([row('Healthy', 0), row('Sanguine')]))
  assert.ok(exported.json)
  assert.equal(parseCraftAffixSnapshot(exported.json).snapshot?.rows[0].weight, 0)
  assert.equal(parseCraftAffixSnapshot(exported.json).snapshot?.rows[1].weight, null)
  const invalid = { ...JSON.parse(exported.json), command: 'unexpected', version: 2 }
  assert.match(parseCraftAffixSnapshot(JSON.stringify(invalid)).error ?? '', /version 1/)
  const invalidWeight = { ...JSON.parse(exported.json), rows: [{ ...row('Wrong'), weight: -1 }] }
  assert.match(parseCraftAffixSnapshot(JSON.stringify(invalidWeight)).error ?? '', /unsupported/)
  assert.match(parseCraftAffixSnapshot('a'.repeat(craftSnapshotMaxBytes + 1)).error ?? '', /512 KiB/)
})

test('imported comparisons require exact base/item level/side and preserve unknown evidence', () => {
  const imported = snapshot([row('Healthy', 1200), row('Unknown', null), row('Removed', 0)], '0.9.9')
  const current = snapshot([{ ...row('Healthy', 900), lines: ['Adds 15-25 Maximum Life'] }, row('Unknown', 50), row('New', 400)])
  const compatible = compareCraftAffixSnapshots(current, imported)
  assert.deepEqual(compatible.comparison?.changes.map(change => change.kind),
    ['modifier-text', 'known-weight', 'weight-coverage', 'only-local', 'only-imported'])
  assert.match(compareCraftAffixSnapshots(current, { ...imported, itemLevel: 81 }).error ?? '', /base ID, item level/)
  assert.match(compareCraftAffixSnapshots(current, { ...imported, side: 'suffix' }).error ?? '', /affix side/)
  assert.match(compareCraftAffixSnapshots(current, { ...imported, base: { ...imported.base, id: 'base:another' } }).error ?? '', /base ID/)
})

test('unmatched claims are suppressed at the 600-row cap and duplicate identities are not paired', () => {
  const current = snapshot(Array.from({ length: 600 }, (_, i) => row('Entry ' + i, i)))
  const imported = snapshot([row('Entry 0', 100), row('Entry 0', 900), row('Entry 1', 9), row('Not present', 100)])
  const result = compareCraftAffixSnapshots(current, imported).comparison
  assert.equal(result?.partial, true)
  assert.equal(result?.ambiguous, 1)
  assert.deepEqual(result?.changes.map(change => [change.current?.name, change.kind]), [['Entry 1', 'known-weight']])
})

import { compatibleCraftBaselines, craftArchiveKey, readCraftArchive, removeCraftBaseline, saveCraftBaseline } from '../src/craft-affix-archive'

const archiveMemory = () => {
  const map = new Map<string, string>()
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) } }
}

test('local baselines persist only when saved, preserve provenance, and select exact context', () => {
  const storage = archiveMemory()
  const current = snapshot([row('Local')])
  assert.deepEqual(readCraftArchive(storage).entries, [])
  assert.equal(storage.map.size, 0)
  const stored = saveCraftBaseline(storage, 'Before patch', current, 'bundled', 100)
  assert.ok(stored.entry)
  const imported = saveCraftBaseline(storage, 'User copy', { ...current, side: 'suffix' }, 'imported', 100)
  assert.ok(imported.entry)
  assert.notEqual(stored.entry.id, imported.entry.id)
  const archive = readCraftArchive(storage).entries
  assert.deepEqual(compatibleCraftBaselines(archive, current).map(entry => entry.id), [stored.entry.id])
  assert.equal(archive.find(entry => entry.id === imported.entry.id)?.source, 'imported')
  assert.match(saveCraftBaseline(storage, ' before patch ', current, 'bundled', 101).error ?? '', /already used/)
  assert.equal(readCraftArchive(storage).entries.length, 2)
  assert.ok(removeCraftBaseline(storage, stored.entry.id).entry)
  assert.deepEqual(readCraftArchive(storage).entries.map(entry => entry.name), ['User copy'])
})

test('archive prevents silent overwrite of malformed storage and stops at its capacity', () => {
  const storage = archiveMemory()
  const current = snapshot([row('Local')])
  storage.setItem(craftArchiveKey, 'incorrect format')
  assert.match(saveCraftBaseline(storage, 'Safe', current, 'bundled').error ?? '', /Could not read/)
  assert.equal(storage.getItem(craftArchiveKey), 'incorrect format')
  storage.map.clear()
  for (let i = 1; i <= 12; i++) assert.ok(saveCraftBaseline(storage, 'Baseline ' + i, current, 'bundled').entry)
  assert.match(saveCraftBaseline(storage, 'Thirteenth', current, 'bundled').error ?? '', /12 baselines/)
  assert.equal(readCraftArchive(storage).entries.length, 12)
})

import { exportCraftArchive, mergeCraftArchive } from '../src/craft-affix-archive'

test('archive transfer merges portable entries, reports provenance, and skips duplicates and conflicts without replacing', () => {
  const source = archiveMemory(), dest = archiveMemory()
  const pool = snapshot([row('Original', 100)])
  const changed = snapshot([row('Original', 250)])
  assert.ok(saveCraftBaseline(source, 'New entry', pool, 'bundled', 10).entry)
  assert.ok(saveCraftBaseline(source, 'Same entry', pool, 'bundled', 10).entry)
  assert.ok(saveCraftBaseline(source, 'Conflict entry', changed, 'imported', 10).entry)
  assert.ok(saveCraftBaseline(dest, 'Same entry', pool, 'bundled', 10).entry)
  assert.ok(saveCraftBaseline(dest, 'Conflict entry', pool, 'bundled', 10).entry)
  const exported = exportCraftArchive(source)
  assert.ok(exported.json)
  assert.deepEqual(mergeCraftArchive(dest, exported.json), { added: 1, duplicates: 1, conflicts: 1 })
  const entries = readCraftArchive(dest).entries
  assert.equal(entries.find(item => item.name === 'Conflict entry')?.snapshot.rows[0].weight, 100)
  const transferred = entries.find(item => item.name === 'New entry')
  assert.ok(transferred?.transferred)
  assert.equal(transferred.source, 'bundled')
  assert.equal(new Set(entries.map(item => item.id)).size, 3)
  const raw = dest.getItem(craftArchiveKey)
  assert.deepEqual(mergeCraftArchive(dest, exported.json), { added: 0, duplicates: 2, conflicts: 1 })
  assert.equal(dest.getItem(craftArchiveKey), raw)
})

test('archive transfer refuses malformed and over-cap merges without writing any entries', () => {
  const source = archiveMemory(), dest = archiveMemory()
  const pool = snapshot([row('A', 100)])
  for (let i = 0; i < 12; i++) assert.ok(saveCraftBaseline(dest, 'Existing ' + i, pool, 'bundled').entry)
  assert.ok(saveCraftBaseline(source, 'New baseline', pool, 'bundled').entry)
  const transfer = exportCraftArchive(source)
  const baseline = dest.getItem(craftArchiveKey)
  assert.ok(transfer.json)
  assert.match(mergeCraftArchive(dest, transfer.json).error ?? '', /would exceed 12/)
  const broken = { ...JSON.parse(transfer.json), version: 99 }
  assert.match(mergeCraftArchive(dest, JSON.stringify(broken)).error ?? '', /version 1/)
  assert.equal(dest.getItem(craftArchiveKey), baseline)
})
