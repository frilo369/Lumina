import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyBackupToStorage,
  decodeBackup,
  encodeBackup,
  MAX_BACKUP_BYTES,
  OPTIONAL_BACKUP_KEYS,
  summarizeBackup,
  utf8ByteLength,
  type StorageLike,
} from '../src/backup'
import { decodeCraftLibrary } from '../src/craft-budget'
import { decodeRecentItems } from '../src/inspection-history'
import { decodePreferences } from '../src/intelligence'
import { parseMarketWatch } from '../src/market'
import { decodePlannerSettings } from '../src/planner/settings'
import { decodeState } from '../src/state'
import { decodeUpgradeGoals } from '../src/upgrade-goal'

function createMockStorage(seed: Record<string, string> = {}, failOnKey?: string): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    getItem(key) {
      return map.get(key) ?? null
    },
    setItem(key, value) {
      if (failOnKey && key === failOnKey) {
        throw new Error(`Simulated quota error on ${key}`)
      }
      map.set(key, value)
    },
    removeItem(key) {
      map.delete(key)
    },
    dump() {
      return Object.fromEntries(map.entries())
    },
  }
}

function buildSampleWorkspace(extraJournalText = 'Note with CJK 混沌, Cyrillic Привет, umlaut Müller, and accent Cité') {
  const state = decodeState(null)
  state.campaigns = [
    { id: 'c1', name: 'Müller · 混沌', checked: ['sisters-of-garukhan'], atlas: ['atlas-t1'] },
  ]
  state.campaignId = 'c1'
  state.session = {
    name: 'Session Cité',
    startedAt: 1_700_000_000_000,
    entries: [
      {
        at: 1_700_000_060_000,
        kind: 'loot',
        text: extraJournalText,
        value: {
          league: 'Standard',
          currency: 'Exalted Orb',
          amount: 12.5,
          observedAt: 1_700_000_060_000,
          source: 'trade-asking',
        },
      },
      {
        at: 1_700_000_120_000,
        kind: 'expense',
        text: 'Rolling stones',
        value: {
          league: 'Standard',
          currency: 'Chaos Orb',
          amount: 2,
          observedAt: 1_700_000_120_000,
          source: 'manual',
        },
      },
    ],
  }
  const intelligence = decodePreferences(JSON.stringify({
    league: 'Forbidden Rites',
    defaultCurrency: 'Divine Orb',
    pinnedCurrencies: ['Divine Orb', 'Exalted Orb'],
    characters: [{ id: 'a'.repeat(32), name: 'Ranger 混沌' }],
    character: 'a'.repeat(32),
  }))
  const craftLibrary = decodeCraftLibrary(JSON.stringify({
    activeId: 'b1',
    budgets: [{ id: 'b1', name: 'Gem Ring · Cité', league: 'Standard', currency: 'Exalted Orb', rows: [], trials: 3 }],
  }))
  const exchangeWatch = parseMarketWatch(JSON.stringify([
    { league: 'Standard', from: 'divine', to: 'exalted', fromName: 'Divine Orb', toName: 'Exalted Orb' },
  ]))
  const recentItems = [
    'Item Class: Boots\nRarity: Rare\nCité Stride\nWrapped Sandals\n--------\nItem Level: 75\n--------\n+40 to maximum Life',
  ]
  const upgradeGoals = decodeUpgradeGoals(JSON.stringify([
    {
      id: 'g1',
      buildId: 'a'.repeat(32),
      buildName: 'Ranger 混沌',
      loadout: 'Default',
      slot: 'Boots',
      league: 'Standard',
      budgetAmount: 50,
      budgetCurrency: 'Exalted Orb',
      requirements: [],
      savedCandidates: [{ id: 'cand1', name: 'Cité Stride', rarity: 'Rare', itemClass: 'Boots', raw: recentItems[0], askingPrice: { amount: 25, currency: 'Exalted Orb' }, savedAt: 1_700_000_000_000 }],
      updatedAt: 1_700_000_000_000,
    },
  ]))
  const plannerSettings = decodePlannerSettings(JSON.stringify({ performance: true, numberFormat: 'plain' }))
  return {
    state,
    intelligence,
    craftLibrary,
    exchangeWatch,
    recentItems,
    upgradeGoals,
    plannerSettings,
    ui: { sidebarCollapsed: true },
  }
}

test('backup round-trip preserves non-ASCII text, all stores, and legacy v1 backups', () => {
  const sample = buildSampleWorkspace()
  const encoded = encodeBackup(sample)
  assert.ok(utf8ByteLength(encoded) <= MAX_BACKUP_BYTES)

  const decoded = decodeBackup(encoded)
  assert.equal(decoded.version, 2)
  assert.equal(decoded.state.campaigns[0].name, 'Müller · 混沌')
  assert.equal(decoded.state.session?.entries[0].value?.source, 'trade-asking')
  assert.equal(decoded.craftLibrary.budgets[0].name, 'Gem Ring · Cité')
  assert.equal(decoded.exchangeWatch[0].fromName, 'Divine Orb')
  assert.equal(decoded.recentItems.length, 1)
  assert.equal(decoded.upgradeGoals[0].savedCandidates?.[0].askingPrice?.amount, 25)
  assert.equal(decoded.plannerSettings?.performance, true)
  assert.equal(decoded.ui?.sidebarCollapsed, true)

  const v1 = decodeBackup(JSON.stringify({
    version: 1,
    exportedAt: '2026-01-01T00:00:00Z',
    state: decodeState(null),
    intelligence: decodePreferences(null),
    craftBudget: { name: 'Legacy Craft', league: 'Standard', currency: 'Chaos Orb', rows: [] },
    exchangeWatch: [],
    recentItems: [],
  }))
  assert.equal(v1.version, 1)
  assert.equal(v1.craftLibrary.budgets[0].name, 'Legacy Craft')
  assert.deepEqual(v1.upgradeGoals, [])
})

test('export and import agree on exact 3 MB UTF-8 byte limit with compact fallback', () => {
  // Use multi-byte UTF-8 entries (~1.4 KB UTF-8 each, inside 1000-entry MAX_SESSION_ENTRIES, padded via journalArchive) so pretty JSON > 3 MB while compact JSON <= 3 MB.
  const nearLimit = buildSampleWorkspace()
  const utf8Note = '龍'.repeat(82) + ' end' // 250 UTF-8 bytes inside 280-char limit
  const sessionEntries = (seed: number, count: number) => Array.from({ length: count }, (_, i) => ({
    at: 1_700_000_000_000 + seed * 2000 + i,
    kind: 'note' as const,
    text: `${seed}:${i}:${utf8Note}`.slice(0, 275),
  }))
  const utf8GoalDetail = '龍'.repeat(150) // 450 UTF-8 bytes inside 480-char limit
  nearLimit.state.session = { name: 'Current', startedAt: 1_700_000_000_000, entries: sessionEntries(0, 300) }
  nearLimit.state.build = {
    name: 'Huge Archive Build',
    goals: Array.from({ length: 1500 }, (_, i) => ({
      id: `goal-${i}`,
      category: 'Gear' as const,
      label: `Goal ${i} 混沌`,
      done: false,
      detail: `${i}:${utf8GoalDetail}`.slice(0, 470),
    })),
  }
  nearLimit.state.journalArchive = Array.from({ length: 10 }, (_, s) => ({
    name: `Session ${s} 混沌`,
    startedAt: 1_699_000_000_000 + s * 100_000,
    finishedAt: 1_699_000_050_000 + s * 100_000,
    entries: sessionEntries(s + 1, 350),
  }))

  let prettyBytes = utf8ByteLength(JSON.stringify({ version: 2, exportedAt: '2026-12-07T00:00:00.000Z', ...nearLimit }, null, 2))
  let compactBytes = utf8ByteLength(JSON.stringify({ version: 2, exportedAt: '2026-12-07T00:00:00.000Z', ...nearLimit }))
  while (prettyBytes <= MAX_BACKUP_BYTES && nearLimit.state.journalArchive[0].entries.length < 1000) {
    for (const s of nearLimit.state.journalArchive) {
      if (s.entries.length < 1000) {
        s.entries.push({
          at: 1_699_500_000_000 + s.entries.length,
          kind: 'note',
          text: `extra:${utf8Note}`.slice(0, 275),
        })
      }
    }
    prettyBytes = utf8ByteLength(JSON.stringify({ version: 2, exportedAt: '2026-12-07T00:00:00.000Z', ...nearLimit }, null, 2))
    compactBytes = utf8ByteLength(JSON.stringify({ version: 2, exportedAt: '2026-12-07T00:00:00.000Z', ...nearLimit }))
  }
  assert.ok(prettyBytes > MAX_BACKUP_BYTES, `Expected pretty JSON (${prettyBytes} B) > ${MAX_BACKUP_BYTES}`)
  assert.ok(compactBytes <= MAX_BACKUP_BYTES, `Expected compact JSON (${compactBytes} B) <= ${MAX_BACKUP_BYTES}`)

  const exported = encodeBackup(nearLimit)
  assert.ok(utf8ByteLength(exported) <= MAX_BACKUP_BYTES)
  assert.equal(exported.includes('\n  '), false, 'Should fall back to compact JSON')
  const roundTripped = decodeBackup(exported)
  assert.equal(roundTripped.state.journalArchive?.length, 10)
  assert.equal(roundTripped.state.build?.goals.length, 1500)

  // Pushing compact JSON past 3 MB UTF-8 must fail export and also be rejected on decode.
  while (utf8ByteLength(JSON.stringify({ version: 2, exportedAt: '2026-12-07T00:00:00.000Z', ...nearLimit })) <= MAX_BACKUP_BYTES) {
    nearLimit.upgradeGoals.push({
      id: `g-ov-${nearLimit.upgradeGoals.length}`,
      buildId: 'a'.repeat(32),
      buildName: 'Overflow 混沌',
      loadout: 'Default',
      slot: 'Boots',
      league: 'Standard',
      budgetAmount: 10,
      budgetCurrency: 'Exalted Orb',
      requirements: [],
      savedCandidates: [{
        id: `c-${nearLimit.upgradeGoals.length}`,
        name: 'Overflow Item',
        rarity: 'Rare',
        itemClass: 'Boots',
        raw: utf8GoalDetail.repeat(40),
        savedAt: 1_700_000_000_000,
      }],
      updatedAt: 1_700_000_000_000,
    })
  }
  assert.throws(() => encodeBackup(nearLimit), /3 MB UTF-8/)
  const oversizedRaw = '龍'.repeat(1_000_005)
  assert.ok(oversizedRaw.length < MAX_BACKUP_BYTES)
  assert.ok(utf8ByteLength(oversizedRaw) > MAX_BACKUP_BYTES)
  assert.throws(() => decodeBackup(oversizedRaw), /up to 3 MB/)
})

test('damaged v2 backups cannot silently reset the workspace to defaults', () => {
  const bundle = JSON.parse(encodeBackup(buildSampleWorkspace()))
  for (const field of ['state', 'intelligence', 'craftLibrary', 'exchangeWatch', 'recentItems', 'upgradeGoals']) {
    assert.throws(() => decodeBackup(JSON.stringify({ ...bundle, [field]: undefined })), /incomplete|supported/)
  }
  for (const state of [{}, { ...bundle.state, campaigns: [] }, { ...bundle.state, campaigns: [{}] }, { ...bundle.state, gear: 'broken' }]) {
    assert.throws(() => decodeBackup(JSON.stringify({ ...bundle, state })), /incomplete/)
  }
  assert.throws(() => decodeBackup(JSON.stringify({ version: 1, state: {} })), /no workspace data/)
  assert.throws(() => decodeBackup(JSON.stringify({ version: 1, state: { unknown: true } })), /no workspace data/)
  assert.throws(() => decodeBackup(JSON.stringify({ ...bundle, intelligence: {} })), /incomplete/)
  assert.throws(() => decodeBackup(JSON.stringify({ ...bundle, craftLibrary: { budgets: [] } })), /incomplete/)
  assert.equal(decodeBackup(JSON.stringify({ version: 1, state: { inspected: 'legacy' } })).state.inspected, 'legacy')
})

test('backup restore refuses silently dropped rows even when the sections exist', () => {
  const valid = JSON.parse(encodeBackup(buildSampleWorkspace()))
  for (const rows of [
    valid.state.gear, valid.state.campaigns, valid.state.campaigns[0].checked,
    valid.state.session.entries, valid.state.journalArchive, valid.state.pinned,
    valid.craftLibrary.budgets, valid.craftLibrary.budgets[0].materials,
    valid.intelligence.characters, valid.recentItems, valid.upgradeGoals, valid.exchangeWatch,
  ]) {
    rows.push(null)
    assert.throws(() => decodeBackup(JSON.stringify(valid)), /incomplete or damaged/)
    rows.pop()
  }
  assert.doesNotThrow(() => decodeBackup(JSON.stringify(valid)))
})

test('both game-copy preferences stay local across restore and restart, including old backups', () => {
  for (const version of [1, 2]) {
    for (const enabled of [true, false]) {
      const local = { ...decodeState(null), ninjaOnCurrencyCopy: enabled, priceCheckOnGameCopy: !enabled }
      const storage = createMockStorage({ 'lumina.v1': JSON.stringify(local) })
      const backup = JSON.parse(encodeBackup(buildSampleWorkspace()))
      backup.version = version
      if (version === 1) {
        delete backup.state.ninjaOnCurrencyCopy
        delete backup.state.priceCheckOnGameCopy
      } else {
        backup.state.ninjaOnCurrencyCopy = !enabled
        backup.state.priceCheckOnGameCopy = enabled
      }
      applyBackupToStorage(decodeBackup(JSON.stringify(backup)), storage)
      const restored = decodeState(storage.getItem('lumina.v1'))
      assert.equal(restored.ninjaOnCurrencyCopy, enabled)
      assert.equal(restored.priceCheckOnGameCopy, !enabled)
      assert.equal(restored.campaignId, 'c1')
    }
  }
})

test('applyBackupToStorage validates schema strictly and rolls back atomically on halfway write failure', () => {
  assert.throws(() => decodeBackup(JSON.stringify({ version: 2, state: {}, exchangeWatch: {} })), /watchlist section is corrupted/)
  assert.throws(() => decodeBackup(JSON.stringify({ version: 2, state: {}, upgradeGoals: 'bad' })), /upgrade goals section is corrupted/)

  const original = {
    'lumina.v1': JSON.stringify({ ...decodeState(null), campaignId: 'orig', campaigns: [{ id: 'orig', name: 'Original Hero', checked: ['first-act'], atlas: [] }] }),
    'lumina.intelligence.v1': JSON.stringify({ ...decodePreferences(null), league: 'Original League' }),
    'lumina.craft-library.v1': JSON.stringify(decodeCraftLibrary(JSON.stringify({ activeId: 'o1', budgets: [{ id: 'o1', name: 'Original Craft', league: 'Original League', currency: 'Exalted Orb', rows: [] }] }))),
    'lumina.craft-budget.v1': JSON.stringify({ id: 'o1', name: 'Original Craft' }),
    'lumina.exchange-watch.v1': JSON.stringify([]),
    'lumina.recent-items.v1': JSON.stringify(['Item Class: Boots\nRarity: Rare\nOriginal Stride\nWrapped Sandals\n--------\nItem Level: 75\n--------\n+40 to maximum Life']),
    'lumina.upgrade-goals.v1': JSON.stringify([]),
  }
  const storage = createMockStorage(original, 'lumina.craft-budget.v1')
  const decoded = decodeBackup(encodeBackup(buildSampleWorkspace()))

  assert.throws(
    () => applyBackupToStorage(decoded, storage),
    /previous local workspace was restored unchanged/,
  )
  assert.deepEqual(storage.dump(), original)
  assert.equal(decodeRecentItems(storage.getItem('lumina.recent-items.v1')).length, 1)
})

test('v2 backup rejects silently truncated atlas, ignoredMapRisks, build.goals, and upgradeGoals nested arrays', () => {
  const base = () => ({
    version: 2,
    exportedAt: '2026-12-07T00:00:00.000Z',
    ...buildSampleWorkspace(),
  })
  const badAtlas = base()
  badAtlas.state.campaigns[0].atlas = [123 as unknown as string]
  assert.throws(() => decodeBackup(JSON.stringify(badAtlas)), /incomplete or damaged/)

  const badRisks = base()
  badRisks.state.ignoredMapRisks = [123 as unknown as string]
  assert.throws(() => decodeBackup(JSON.stringify(badRisks)), /incomplete or damaged/)

  const badGoals = base()
  badGoals.state.build = {
    name: 'Test',
    goals: [{ id: 'g1', category: 'Gear', label: 'Good', done: false }, { bad: true } as unknown as NonNullable<typeof badGoals.state.build>['goals'][number]],
  }
  assert.throws(() => decodeBackup(JSON.stringify(badGoals)), /incomplete or damaged/)

  const badCandidate = base()
  badCandidate.upgradeGoals[0].savedCandidates = [{ bad: true } as unknown as NonNullable<typeof badCandidate.upgradeGoals[0]['savedCandidates']>[number]]
  assert.throws(() => decodeBackup(JSON.stringify(badCandidate)), /incomplete or damaged/)
})

test('summarizeBackup reports counts and optional v2 Craft/Rune stores round-trip atomically', () => {
  const payload = encodeBackup({
    ...buildSampleWorkspace(),
    craftInventory: [],
    craftPreviewPlans: [],
    craftBranchingRoutes: { version: 1, routes: [] },
    craftAffixArchive: { version: 1, entries: [] },
    pricePreviewRunes: {},
  })
  const decoded = decodeBackup(payload)
  const summary = summarizeBackup(decoded)
  assert.match(summary, /checklist/)
  assert.match(summary, /Craft budget/)
  assert.match(summary, /5 Craft\/Rune stores/)

  const store = new Map<string, string>()
  const storage: StorageLike = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value) },
    removeItem: key => { store.delete(key) },
  }
  applyBackupToStorage(decoded, storage)
  for (const key of Object.values(OPTIONAL_BACKUP_KEYS)) {
    assert.ok(store.has(key), `expected optional store written: ${key}`)
  }

  const corrupt = JSON.parse(payload)
  corrupt.craftInventory = 'broken'
  assert.throws(() => decodeBackup(JSON.stringify(corrupt)), /craftInventory section is corrupted/)
  for (const [key, value] of Object.entries({
    craftInventory: [{ id: 'inv-1' }], craftPreviewPlans: [{}],
    craftBranchingRoutes: { version: 1, routes: [{}] },
    craftAffixArchive: { version: 1, entries: [{}] }, pricePreviewRunes: { slots: {} },
  })) {
    const damaged = { ...JSON.parse(payload), [key]: value }
    assert.throws(() => decodeBackup(JSON.stringify(damaged)), new RegExp(key))
    assert.throws(() => encodeBackup(damaged), new RegExp(key))
  }
})
