import test from 'node:test'
import assert from 'node:assert/strict'
import { decodePreferences, type PobNode, type PobReport } from '../src/intelligence'
import { changeFromOriginal, defaultBuildName, headlineDps, isPlannerReport, legacyBuildId, libraryBuildId, metaDetail, opLabel } from '../src/planner/store'
import type { GemPowerRow, NodePowerRow, PlannerMeta, PlannerReport, TreeGeometry } from '../src/planner/api'
import { activeGems, percentChange, supportTable, validGemNumbers, weaponSet } from '../src/planner/skills-model'
import { editableNode, frontier, nodeKindLabel, powerTable, powerValue, previewDeltas, searchTree, sumLines } from '../src/planner/tree-model'
import { decodePlannerSettings, fmt, settingsClasses, signedFmt } from '../src/planner/settings'
import { sidebarSections } from '../src/planner/sidebar'

const v1 = 'a'.repeat(64)
const v2 = 'b'.repeat(32)

const report = {
  engine: '0.23.1', tree: '0_4', level: 30, class: 'Ranger', ascendancy: 'Deadeye',
  stats: { FullDPS: 20, Life: 452, EnergyShield: 0, TotalEHP: 360 }, config: {}, equipment: [],
  gems: [{ group: 1, index: 1, name: 'Lightning Arrow', level: 9, quality: 0, enabled: true }],
  nodes: [], tree_nodes: [{ id: '42', name: 'Heavy Ammunition' }],
  skill_groups: [{ id: 1, name: 'Lightning Arrow', enabled: true, active: true, full_dps: true, editable: true }],
  settings: [{ key: 'enemyIsBoss', label: 'Is the enemy a Boss?', section: 'Enemy', kind: 'list' }],
  gem_library: [{ id: 'Metadata/Items/Gems/SupportGemRapidAttacks', name: 'Rapid Attacks', support: true }],
  ascendancies: { active: 1, choices: [{ id: 1, name: 'Deadeye' }] },
  sets: { skills: { active: 1, choices: [] }, gear: { active: 1, choices: [] }, tree: { active: 1, choices: [] }, config: { active: 1, choices: [] } },
  calculations: {}, minion: {}, slots: [],
  points: { used: 1, available: 53, quest: 8, extra: 0, ascendancy: 0, ascendancy_max: 8, secondary: 0, sockets: 0, weapon_set_1: 0, weapon_set_2: 0, weapon_set_max: 0 },
  allocated: [42], main_group: 1,
  history: { undo: ['Allocate Heavy Ammunition'], redo: [], original: { FullDPS: 16, Life: 452, EnergyShield: 0, TotalEHP: 380 } },
} satisfies PlannerReport

test('preferences keep library and legacy build ids', () => {
  const prefs = decodePreferences(JSON.stringify({ characters: [{ id: v1, name: 'Old' }, { id: v2, name: 'New' }, { id: 'c'.repeat(40), name: 'Bad' }], character: v2 }))
  assert.deepEqual(prefs.characters.map(row => row.name), ['Old', 'New'])
  assert.equal(prefs.character, v2)
  assert.ok(legacyBuildId(v1) && !legacyBuildId(v2))
  assert.ok(libraryBuildId(v2) && !libraryBuildId(v1))
})

test('the library is no longer capped at 30 builds', () => {
  const characters = Array.from({ length: 120 }, (_, index) => ({ id: index.toString(16).padStart(32, '0'), name: 'Build ' + index }))
  assert.equal(decodePreferences(JSON.stringify({ characters })).characters.length, 120)
})

test('undo labels name what changed', () => {
  assert.equal(opLabel({ kind: 'passive', node: 42, allocate: true }, report), 'Allocate Heavy Ammunition')
  assert.equal(opLabel({ kind: 'passive', node: 42, allocate: false }, report), 'Refund Heavy Ammunition')
  assert.equal(opLabel({ kind: 'gem', group: 1, index: 1, level: 10, quality: 20 }, report), 'Lightning Arrow level 10 · 20% quality')
  assert.equal(opLabel({ kind: 'add_gem', id: 'Metadata/Items/Gems/SupportGemRapidAttacks', group: 1, level: 1, quality: 0 }, report), 'Add Rapid Attacks to Lightning Arrow')
  assert.equal(opLabel({ kind: 'settings', changes: [{ key: 'enemyIsBoss', value: 1 }] }, report), 'Config · Is the enemy a Boss?')
  assert.equal(opLabel({ kind: 'group', group: 1, enabled: false }, report), 'Disable Lightning Arrow')
  assert.equal(opLabel({ kind: 'group', group: 1, full_dps: false }, report), 'Exclude Lightning Arrow from Full DPS')
  assert.equal(opLabel({ kind: 'group', group: 1, slot: 'Weapon 1 Swap' }, report), 'Weapon set · Lightning Arrow')
  assert.equal(opLabel({ kind: 'move_gem', group: 1, index: 1, to: 2 }, report), 'Move Lightning Arrow')
  assert.equal(opLabel({ kind: 'unequip', slot: 'Ring 2' }), 'Unequip Ring 2')
})

test('change from the saved build lists only changed headline stats', () => {
  const rows = changeFromOriginal(report)
  assert.deepEqual(rows.map(row => row.key), ['dps', 'ehp'])
  assert.equal(rows[0].percent, 25)
  assert.ok(rows[1].after < rows[1].before)
  assert.deepEqual(changeFromOriginal({ ...report, history: { undo: [], redo: [] } }), [])
})

test('headline DPS falls back to the main skill when Full DPS is zero', () => {
  assert.equal(headlineDps({ FullDPS: 0, CombinedDPS: 12 }), 12)
  assert.equal(headlineDps({ FullDPS: 30, CombinedDPS: 12 }), 30)
})

test('planner reports are told apart from one-shot reports', () => {
  assert.ok(isPlannerReport(report))
  const { points: _points, history: _history, allocated: _allocated, main_group: _main, ...plain } = report
  assert.ok(!isPlannerReport(plain as PobReport))
})

test('library rows summarize the build', () => {
  const meta = { id: v2, name: 'LA', class: 'Ranger', ascendancy: 'Deadeye', level: 30, skill: 'Lightning Arrow', dps: 1, life: 1, es: 0, ehp: 1,
    created: 0, updated: 0, versions: [], dirty: false } satisfies PlannerMeta
  assert.equal(metaDetail(meta), 'Deadeye · Lv. 30 · Lightning Arrow')
  assert.equal(defaultBuildName({ class: 'Witch', ascendancy: 'None', level: 1 }), 'Witch · Lv. 1')
})

test('numbers follow the chosen format and scale their decimals', () => {
  assert.equal(fmt(20.1802, undefined, 'en'), '20.18')
  assert.equal(fmt(661.402, undefined, 'en'), '661.4')
  assert.equal(fmt(12345.6, undefined, 'en'), '12,346')
  assert.equal(fmt(1234.5, 1, 'de'), '1.234,5')
  assert.equal(fmt(1234.5, 1, 'fr'), '1 234,5')
  assert.equal(fmt(Number.NaN), '—')
  assert.equal(signedFmt(-120, 0), '−120')
})

test('display settings recover from bad input', () => {
  const settings = decodePlannerSettings(JSON.stringify({ sidebar: false, numberFormat: 'xx', palette: 'red-green', textSize: 'huge', performance: 'yes' }))
  assert.deepEqual(settings, { sidebar: false, numberFormat: 'en', textSize: 'normal', palette: 'red-green', performance: false })
  assert.equal(decodePlannerSettings('{bad').sidebar, true)
  assert.equal(settingsClasses({ ...settings, performance: true }), 'text-normal palette-red-green is-performance')
})

test('the sidebar groups PoB2 stats and hides empty optional rows', () => {
  const sections = sidebarSections({ ...report, calculations: { Armour: 0, Evasion: 300, FireResistMax: 75, ReqDex: 60 },
    stats: { ...report.stats, FireResist: 40, Dex: 45, ReqDex: 60 } })
  const ids = sections.map(section => section.id)
  assert.ok(ids.includes('offence') && ids.includes('resistances') && ids.includes('attributes'))
  const defence = sections.find(section => section.id === 'defence')!
  assert.ok(!defence.rows.some(row => row.key === 'Armour'))
  assert.ok(defence.rows.some(row => row.key === 'Evasion'))
  const dex = sections.find(section => section.id === 'attributes')!.rows.find(row => row.key === 'Dex')!
  assert.equal(dex.required, 60)
})

test('tree Σ totals sum modifier lines that differ only in their numbers', () => {
  const rows = sumLines(['10% increased Projectile Damage', '12% increased Projectile Damage', '+5 to Dexterity', '+5 to Dexterity',
    '+5 to Dexterity', 'Gain 0.5 Life per second', 'Gain 0.25 Life per second', 'Your Critical Hits do not deal extra Damage', ''])
  assert.deepEqual(rows.map(row => row.text), ['+15 to Dexterity', '22% increased Projectile Damage', 'Gain 0.75 Life per second', 'Your Critical Hits do not deal extra Damage'])
  assert.equal(rows[0].count, 3)
  assert.deepEqual(sumLines(['-10% to Fire Resistance', '+4% to Fire Resistance']).map(row => row.text), ['-6% to Fire Resistance'])
})

test('tree search, frontier and preview deltas', () => {
  const geometry: TreeGeometry = { version: '0_4', arcs: [], classes: [], nodes: [
    { id: 1, name: 'RANGER', x: 0, y: 0, kind: 'ClassStart', edges: [2], attribute: false, choice: false },
    { id: 2, name: 'Projectile Damage', x: 100, y: 0, kind: 'Normal', edges: [1, 3], attribute: false, choice: false, lines: ['10% increased Projectile Damage'] },
    { id: 3, name: 'Attribute', x: 200, y: 0, kind: 'Normal', edges: [2, 4], attribute: true, choice: false, lines: ['+5 to any Attribute'] },
    { id: 4, name: 'Point Blank', x: 300, y: 0, kind: 'Keystone', edges: [3], attribute: false, choice: false, lines: ['Projectile damage near you'] },
    { id: 5, name: 'Spell Damage', x: 0, y: 900, kind: 'Notable', edges: [], attribute: false, choice: false, ascendancy: 'Witchhunter' },
  ] }
  assert.deepEqual([...frontier(geometry, new Set([1, 2]))], [3])
  const states = new Map<number, PobNode>([[3, { id: '3', name: 'Strength', lines: ['+5 to Strength'] }]])
  assert.deepEqual(searchTree(geometry, states, 'projectile', () => true).map(node => node.id), [4, 2])
  assert.deepEqual(searchTree(geometry, states, 'strength', () => true).map(node => node.id), [3])
  assert.deepEqual(searchTree(geometry, states, 'damage', node => !node.ascendancy).map(node => node.id), [4, 2])
  assert.deepEqual(searchTree(geometry, states, '  ', () => true), [])
  assert.equal(nodeKindLabel('Normal', true), 'Attribute')
  assert.equal(editableNode({ kind: 'ClassStart' }), false)
  const deltas = previewDeltas({ FullDPS: 20, Life: 452, Str: 7 }, { FullDPS: 23, Life: 452, Str: 12 })
  assert.deepEqual(deltas.map(row => [row.key, Math.round(row.delta), row.percent && Math.round(row.percent)]), [['dps', 3, 15], ['Str', 5, undefined]])
})

test('power report filters, sorts and values per point', () => {
  const rows: NodePowerRow[] = [
    { id: 1, name: 'Near', kind: 'Normal', alloc: false, distance: 1, offence: 0.02, defence: 0.01, single: 2 },
    { id: 2, name: 'Far notable', kind: 'Notable', alloc: false, distance: 4, offence: 0.06, defence: 0, single: 3, path: 8 },
    { id: 3, name: 'Keystone', kind: 'Keystone', alloc: false, distance: 2, offence: -0.1, defence: 0.2, single: -1 },
    { id: 4, name: 'Taken', kind: 'Normal', alloc: true, distance: 1, offence: -0.03, defence: 0, single: -2 },
  ]
  assert.deepEqual(powerTable(rows, '', 'untaken', 'per').map(row => row.id), [1, 2, 3])
  assert.deepEqual(powerTable(rows, '', 'untaken', 'value').map(row => row.id), [2, 1, 3])
  assert.deepEqual(powerTable(rows, 'FullDPS', 'untaken', 'value').map(row => row.id), [2, 1, 3])
  assert.deepEqual(powerTable(rows, '', 'notable', 'per').map(row => row.id), [2])
  assert.deepEqual(powerTable(rows, '', 'small', 'per').map(row => row.id), [1])
  assert.deepEqual(powerTable(rows, '', 'taken', 'per').map(row => row.id), [4])
  assert.deepEqual(powerTable(rows, '', 'untaken', 'points').map(row => row.id), [1, 3, 2])
  assert.equal(powerValue(rows[1], 'FullDPS'), 8)
  assert.equal(powerValue(rows[2], '', 'both'), 0.1)
  assert.equal(powerValue(rows[2], '', 'defence'), 0.2)
})

test('support picker filters, searches and sorts PoB2 rankings', () => {
  const row = (id: string, name: string, delta: number, extra: Partial<GemPowerRow> = {}): GemPowerRow =>
    ({ id, name, lineage: false, legacy: false, level: 1, value: 10 + delta, delta, grants_skill: false, ...extra })
  const rows = [row('a', 'Elemental Focus', 4), row('b', "Rakiata's Flow", 9, { lineage: true }), row('c', 'Old Support', -1, { legacy: true }), row('d', 'Arcane Surge', 0)]
  assert.deepEqual(supportTable(rows, 'all', 'gain', '').map(entry => entry.id), ['b', 'a', 'd', 'c'])
  assert.deepEqual(supportTable(rows, 'lineage', 'gain', '').map(entry => entry.id), ['b'])
  assert.deepEqual(supportTable(rows, 'normal', 'name', '').map(entry => entry.id), ['d', 'a'])
  assert.deepEqual(supportTable(rows, 'legacy', 'gain', '').map(entry => entry.id), ['c'])
  assert.deepEqual(supportTable(rows, 'all', 'gain', 'elem foc').map(entry => entry.id), ['a'])
  assert.equal(percentChange(5, 20), 25)
  assert.equal(percentChange(5, 0), undefined)
})

test('skill groups map weapon slots to sets and gem inputs follow PoB2 limits', () => {
  assert.equal(weaponSet({}), 0)
  assert.equal(weaponSet({ slot: 'Weapon 1' }), 1)
  assert.equal(weaponSet({ slot: 'Weapon 2' }), 1)
  assert.equal(weaponSet({ slot: 'Weapon 1 Swap' }), 2)
  assert.equal(weaponSet({ slot: 'Helmet' }), 0)
  assert.ok(validGemNumbers(20, 0) && validGemNumbers(1, 100) && validGemNumbers(40, 20))
  assert.ok(!validGemNumbers(0, 0) && !validGemNumbers(41, 0) && !validGemNumbers(5, 101) && !validGemNumbers(2.5, 0) && !validGemNumbers(NaN, 0))
  const library = [{ id: '1', name: 'Arc', support: false }, { id: '2', name: 'Arcane Surge', support: true }, { id: '3', name: 'Spark', support: false }]
  assert.deepEqual(activeGems(library, 'ar').map(gem => gem.id), ['1', '3'])
  assert.deepEqual(activeGems(library, '').map(gem => gem.id), ['1', '3'])
})
