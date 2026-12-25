import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decodePreferences, type PobNode, type PobReport } from '../src/intelligence'
import { changeFromOriginal, defaultBuildName, detectImportFormat, formatSyncTime, headlineDps, importFormatLabel, isPlannerReport, legacyBuildId, libraryBuildId, metaDetail, opLabel, sourceLabel } from '../src/planner/store'
import type { GemPowerRow, NodePowerRow, PlannerMeta, PlannerReport, TreeGeometry } from '../src/planner/api'
import { activeGems, bestDpsMetricForGroup, bulkGemOps, clearSkillsTransientState, collectEquippedBuffKeys, filterSkillGroups, formatGemMetaBadge, gemRank, gemRequirementIssues, gemSupportsLevel, gemSupportsQuality, isGemMaxed, percentChange, rankFresh, rankRequestKey, resolveSupportPickerGroup, skillsState, supportTable, validGemNumbers, weaponSet } from '../src/planner/skills-model'
import { buildIntelligence, currentPobReport, plannerBarHtml, plannerPanelHtml, pobView } from '../src/pob-view'
import { planner } from '../src/planner/store'
import { intel, preferences } from '../src/intelligence'
import { gearVisual, gemVisual, resolveGearVisualKind } from '../src/planner/gear-art'
import { lookupGemSprite, lookupItemSprite } from '../src/item-art'
import { plannerTreeTab } from '../src/planner/tree-canvas'
import { describePassiveAction, editableNode, frontier, nodeKindLabel, power, powerTable, powerValue, previewDeltas, searchTree, shortestPathToNode, sumLines, TREE_QUICK_FILTERS, treeState } from '../src/planner/tree-model'
import { decodePlannerSettings, fmt, settingsClasses, signedFmt } from '../src/planner/settings'
import { sidebarSections, statsSidebar } from '../src/planner/sidebar'
import { buildSignature, damageBreakdown, defensiveLayers, skillLinksSummary } from '../src/planner/overview-model'
import { affixCounts, anointRecipeCost, bestTier, craftState, defaultCraftTypeForSlot, defaultSelectedItemId, filterSeriesChoices, fitsSlot, firstFittingSlot, formatCraftRoll, itemsCache, itemsState, poolAlternativesForSlot, rankedAnointMatches, seriesChoices, sizedAffixes, stashRows, summarizeGearReadiness, tierLabel, uniqueMatches, withItemClass } from '../src/planner/items-model'
import { craftRollValueHtml, itemsSide, plannerItemsTab, swapSummary } from '../src/planner/items'
import type { CraftResult, CraftSeries, PlannerItem } from '../src/planner/api'
import { configQuickControls, configRows, configSections, parseSetting, settingChanged, settingText } from '../src/planner/config-model'
import { plannerConfigTab } from '../src/planner/config'
import type { PobSetting } from '../src/intelligence'
import { calcsBaseline, cellDelta, filterSections, leadingNumber, localNumbers, rowCount } from '../src/planner/calcs-model'
import { breakdownHtml } from '../src/planner/calcs'
import type { CalcSection } from '../src/planner/api'
import { compareConfig, compareGear, comparePassives, compareSkills, compareState, compareStatRows, resolveComparisonOrientation, summarizeComparison } from '../src/planner/compare-model'
import { plannerCompareTab } from '../src/planner/compare'
import { activePickerRows, plannerSkillsTab } from '../src/planner/skills'
import { noteSegments, notesPreviewHtml, notesState, plannerNotesTab } from '../src/planner/notes'
import { commandRows, matchCommands, plannerCommands, shortcutSheetHtml } from '../src/planner/commands'
import { activeSkillAssumesRequirementsMet, coreEquipment, isEmptyBuildReport, pobDiagnostics, resistCap } from '../src/pob-diagnostics'
import { parseItem, SAMPLE_CURRENT, SAMPLE_ITEM } from '../src/items'
import { decodeBackup, encodeBackup } from '../src/backup'
import { decodeCraftLibrary, evaluateCraftBudget } from '../src/craft-budget'
import { economyCategoryGroups, economyCategoryItems } from '../src/exchange-view'
import { decodeState } from '../src/state'
import { buildUpgradeGoalTradeSearch } from '../src/trade-search'
import {
  decodeUpgradeGoals,
  evaluateBudgetFit,
  evaluateBuildTargets,
  evaluateGoalRequirements,
  findOrphanedGoals,
  findUpgradeGoal,
  formatRecordedPriceMeta,
  reconnectUpgradeGoal,
  removeCandidateFromGoal,
  saveCandidateToGoal,
  updateSavedCandidatePrice,
  upsertUpgradeGoal,
  type UpgradeGoal,
} from '../src/upgrade-goal'
import {
  buildDraftApplyConfirm,
  comparisonTargetKey,
  invalidateWorkbenchBuild,
  matchingCachedResult,
  percentagePointLabel,
  removeShortlist,
  runWorkbenchPreview,
  shortlistBadge,
  storePreviewResult,
  summarizeBuildGearImpact,
  upsertShortlist,
  workbenchBuild,
} from '../src/workbench-build'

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
  allocated: [42], main_group: 1, items: [], jewels: [], toggles: [], weapon_set: 1, item_slots: [],
  history: { undo: ['Allocate Heavy Ammunition'], redo: [], original: { FullDPS: 16, Life: 452, EnergyShield: 0, TotalEHP: 380 } },
} satisfies PlannerReport

test('the planner bar starts with a labeled Builds button', () => {
  const previous = preferences.characters
  preferences.characters = [{ id: v2, name: 'Storm Ranger' }, { id: v1, name: 'Frost Witch' }]
  try {
    const html = plannerBarHtml(report)
    assert.match(html, /<header class="planner-bar"[^>]*><button[^>]*data-action="pob-home:open"[^>]*title="Open Build Library — manage, switch, import, or create builds"[^>]*>.*Builds<span[^>]*>2<\/span><\/button>/)
  } finally {
    preferences.characters = previous
  }
})

test('Build Library shows build cards and returns to the same loaded draft', () => {
  const previousView = { ...pobView }
  const previous = { character: preferences.character, characters: preferences.characters, report: intel.report, meta: planner.meta, metas: planner.metas }
  const otherId = 'c'.repeat(32)
  const active: PlannerMeta = {
    id: v2, name: 'Storm Ranger', class: 'Ranger', ascendancy: 'Deadeye', level: 30, skill: 'Lightning Arrow',
    dps: 16, life: 452, es: 0, ehp: 380, created: 0, updated: 0, versions: [], dirty: true,
  }
  const other: PlannerMeta = {
    ...active, id: otherId, name: 'Frost Witch', class: 'Witch', ascendancy: 'Infernalist', skill: 'Frostbolt', dirty: false,
  }
  const loaded = { id: active.id, data: report }
  preferences.character = active.id
  preferences.characters = [active, other].map(({ id, name }) => ({ id, name }))
  planner.meta = active
  planner.metas = [active, other]
  intel.report = loaded
  pobView.home = true
  pobView.tab = 'overview'
  pobView.library = true
  pobView.newBuild = false
  pobView.libraryQuery = ''
  try {
    const html = buildIntelligence()
    assert.match(html, /id="pob-library-title"[^>]*>Build Library<\/h2>/)
    assert.match(html, /class="button primary" data-action="pob-home:close">← Back to Storm Ranger/)
    assert.match(html, /data-action="pob-library:new"[^>]*>.*New build/)
    assert.match(html, /data-action="pob-library:import"[^>]*>.*Sync &amp; import/)
    assert.match(html, /id="pob-character"/)
    assert.match(html, /id="pob-form"/)
    assert.match(html, /class="pob-library-grid"/)
    assert.match(html, /Level 30 · Ranger · Deadeye · Lightning Arrow/)
    assert.match(html, /<dt>DPS<\/dt><dd>20<\/dd>/)
    assert.match(html, /Unsaved draft/)
    assert.match(html, new RegExp('class="button primary" data-action="pob-open-build:' + active.id + '"[^>]*>.*Resume'))
    for (const command of ['pob-open-build', 'pob-duplicate', 'pob-share', 'pob-export', 'pob-delete-id']) {
      assert.ok(html.includes('data-action="' + command + ':' + otherId + '"'))
    }
    assert.ok(html.includes('data-pob-rename-id="' + otherId + '"'))
    assert.doesNotMatch(html, /id="planner-bar-wrap"/)
    assert.equal(intel.report, loaded)
    assert.equal(currentPobReport(), report)

    pobView.libraryQuery = 'witch frostbolt'
    const filtered = buildIntelligence()
    assert.ok(filtered.includes('data-action="pob-open-build:' + otherId + '"'))
    assert.ok(!filtered.includes('data-action="pob-open-build:' + active.id + '"'))
    assert.match(filtered, /<select id="pob-character"[^>]*><option[^>]*>Choose a build<\/option><option[^>]* selected>Storm Ranger/)

    preferences.characters = [{ id: active.id, name: active.name }]
    assert.ok(buildIntelligence().includes('data-action="pob-open-build:' + active.id + '"'))
    pobView.newBuild = true
    assert.match(buildIntelligence(), /id="pob-new-form"/)

    pobView.home = false
    assert.match(buildIntelligence(), /id="pob-panel"[^>]*data-tab="overview"/)
    assert.equal(currentPobReport(), report)
    assert.deepEqual(report.history.undo, ['Allocate Heavy Ammunition'])
  } finally {
    Object.assign(pobView, previousView)
    preferences.character = previous.character
    preferences.characters = previous.characters
    intel.report = previous.report
    planner.meta = previous.meta
    planner.metas = previous.metas
  }
})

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
  assert.equal(opLabel({ kind: 'class', class: 'Witch' }), 'Class · Witch')
  assert.equal(opLabel({ kind: 'class', class: 'Witch', connect: true }), 'Class · Witch (connected)')
  assert.equal(opLabel({ kind: 'level_mode', auto: true }), 'Level from passive points')
  assert.equal(opLabel({ kind: 'level_mode', auto: false }), 'Manual level')
  assert.equal(opLabel({ kind: 'loadout', action: 'select', name: 'Mapping' }), 'Loadout · Mapping')
  assert.equal(opLabel({ kind: 'loadout', action: 'copy', from: 'Default', name: 'Mapping' }), 'Copy loadout Default as Mapping')
  assert.equal(opLabel({ kind: 'loadout', action: 'rename', from: 'Mapping', name: 'Endgame' }), 'Rename loadout Mapping to Endgame')
  assert.equal(opLabel({ kind: 'loadout', action: 'delete', name: 'Default', next: 'Endgame' }), 'Delete loadout Default')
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

test('Overview Damage driver uses the same primary and fallback stats as the sidebar', () => {
  const previousTab = pobView.tab
  pobView.tab = 'overview'
  try {
    const calculations = { Speed: 1.046, HitChance: 75.6, CritChance: 3.26 }
    const primaryStats = { Speed: 1.031, HitChance: 99.3, CritChance: 3.25 }
    const fallbackStats = { Speed: NaN }
    for (const [stats, expected] of [[primaryStats, ['1.03', '99%', '3.25%']], [fallbackStats, ['1.05', '76%', '3.26%']]] as const) {
      const current = { ...report, stats: { ...report.stats, ...stats }, calculations }
      const sidebar = statsSidebar(current, undefined, false)
      const overview = plannerPanelHtml(current)
      const [speed, hit, crit] = expected
      assert.ok(sidebar.includes('<span>Uses per second</span><b>' + speed + '</b>'))
      assert.ok(overview.includes('<span>Action rate</span><b>' + speed + '/s</b>'))
      for (const [label, value] of [['Hit chance', hit], ['Crit chance', crit]]) {
        const metric = '<span>' + label + '</span><b>' + value + '</b>'
        assert.ok(sidebar.includes(metric))
        assert.ok(overview.includes(metric))
      }
    }
  } finally {
    pobView.tab = previousTab
  }
})

const buildSheetReport: PlannerReport = {
  ...report,
  weapon_set: 2,
  stats: { ...report.stats, TotalDPS: 1200, TotalDot: 300, PhysicalMin: 10, PhysicalMax: 20, Evasion: 846 },
  calculations: {
    ColdAverage: 81, ColdMin: 50, ColdMax: 100, LightningStoredCombinedAvg: 4, FireAverage: NaN, FireMax: 8,
    ChaosAverage: -1, Armour: 1290, PhysicalDamageReduction: 18, EvadeChance: 37, EffectiveBlockChance: 12,
    LifeRegenRecovery: 16.5, EnergyShieldRegenRecovery: 4.2, EnergyShieldRecharge: 27, ManaRegenRecovery: 7,
    EffectiveMovementSpeedMod: 1.25,
  },
  tree_nodes: [
    { id: '42', name: 'Acrobatics', kind: 'Keystone', allocated: true },
    { id: '43', name: 'Unallocated keystone', kind: 'Keystone' },
    { id: '44', name: 'Longshot', kind: 'Notable', granted: true },
    { id: '45', name: 'Endless Munitions', kind: 'Notable', allocated: true, ascendancy: 'Deadeye' },
    { id: '46', name: 'Other ascendancy notable', kind: 'Notable', allocated: true, ascendancy: 'Pathfinder' },
    { id: '47', name: 'Ordinary notable', kind: 'Notable', allocated: true },
    { id: '48', name: 'Ascendancy keystone', kind: 'Keystone', allocated: true, ascendancy: 'Deadeye' },
  ],
  equipment: [
    { slot: 'Ring 2', name: 'Call of the Brotherhood', base: 'Topaz Ring', rarity: 'unique', corrupted: false },
    { slot: 'Weapon 1', name: 'Ranger Bow', base: 'Dualstring Bow', rarity: 'RARE', corrupted: false },
  ],
  skill_groups: [
    report.skill_groups[0],
    { id: 2, name: 'Herald of Ice', label: 'Clear', slot: 'Weapon 1 Swap', enabled: true, active: false, full_dps: false, editable: true },
    { id: 3, name: 'Disabled group', enabled: false, active: false, full_dps: false, editable: true },
    { id: 4, name: 'Granted skill', enabled: true, active: false, full_dps: false, editable: false },
  ],
  gems: [
    ...report.gems,
    { group: 1, index: 2, name: 'Rapid Attacks', support: true, enabled: true },
    { group: 1, index: 3, name: 'Disabled support', support: true, enabled: false },
    { group: 2, index: 1, name: 'Herald of Ice', enabled: true, spirit_cost: 30 },
    { group: 2, index: 2, name: 'Disabled gem', enabled: false, spirit_cost: 20 },
  ],
}

test('Overview damage composition prefers PoB2 averages, then complete ranges, then the live main-output average', () => {
  assert.deepEqual(damageBreakdown(buildSheetReport), {
    segments: [
      { type: 'Physical', value: 15, pct: 15 },
      { type: 'Cold', value: 81, pct: 81 },
      { type: 'Lightning', value: 4, pct: 4 },
    ],
    total: 100, hitDps: 1200, dotDps: 300,
  })
  const uneven = damageBreakdown({ ...report, calculations: { PhysicalAverage: 1, FireAverage: 1, ColdAverage: 1 } })
  assert.equal(uneven.segments.reduce((sum, segment) => sum + segment.pct, 0), 100)
  assert.deepEqual(damageBreakdown(report), { segments: [], total: 0 })
  assert.deepEqual(damageBreakdown({ ...report, stats: { TotalDot: 5, CombinedDPS: 15 } }),
    { segments: [], total: 0, hitDps: 15, dotDps: 5 })
  assert.equal(damageBreakdown({ ...report, stats: { TotalDot: 5, TotalDPS: 0, CombinedDPS: 5 } }).hitDps, 0)
})

test('Overview signature uses allocations, granted nodes, the current ascendancy, and equipped uniques', () => {
  const signature = buildSignature(buildSheetReport)
  assert.deepEqual(signature, {
    keystones: [{ id: 42, name: 'Acrobatics' }, { id: 48, name: 'Ascendancy keystone' }],
    granted: [{ id: 44, name: 'Longshot' }],
    ascendancy: [{ id: 45, name: 'Endless Munitions' }],
    uniques: [{ slot: 'Ring 2', name: 'Call of the Brotherhood', base: 'Topaz Ring' }],
  })
  assert.deepEqual(buildSignature({ ...buildSheetReport, ascendancy: '' }).ascendancy, signature.ascendancy)
})

test('Overview skill links include all enabled groups, enabled gems and reported Spirit reservation', () => {
  const links = skillLinksSummary(buildSheetReport)
  assert.deepEqual(links.map(row => row.id), [1, 2, 4])
  assert.equal(links[0].active, true)
  assert.equal(links[0].fullDps, true)
  assert.equal(links[0].mainGem?.name, 'Lightning Arrow')
  assert.deepEqual(links[0].supports.map(gem => gem.name), ['Rapid Attacks'])
  assert.deepEqual(links[1], { id: 2, name: 'Herald of Ice', label: 'Clear', slot: 'Weapon 1 Swap', active: false,
    fullDps: false, mainGem: buildSheetReport.gems[3], spirit: 30, supports: [] })
  assert.equal(links[2].mainGem, undefined)
  assert.equal(links[2].spirit, 0)
})

test('Overview defensive layers keep measured rates, omit missing or zero values, and convert the movement modifier', () => {
  assert.deepEqual(defensiveLayers(buildSheetReport), {
    armour: 1290, physicalReduction: 18, evasion: 846, evadeChance: 37, blockChance: 12,
    lifeRecovery: 16.5, esRecovery: 4.2, esRecharge: 27, manaRecovery: 7, movementSpeed: 25,
  })
  const layers = defensiveLayers({ ...report, calculations: { Armour: 0, ManaRegenRecovery: Infinity, EffectiveMovementSpeedMod: 1 } })
  assert.ok(Object.values(layers).every(value => value === undefined))
  assert.equal(defensiveLayers({ ...report, stats: { EffectiveMovementSpeedMod: 0.75 } }).movementSpeed, -25)
})

test('Overview build sheet renders damage, every enabled skill, signature links, and defensive layers', () => {
  const previousTab = pobView.tab
  pobView.tab = 'overview'
  try {
    const html = plannerPanelHtml(buildSheetReport)
    assert.match(html, /data-action="planner-poeninja"[^>]*>.*poe\.ninja/)
    assert.match(html, /class="pob-overview-damage-mix" data-no-poe-terms>.*class="pob-overview-damage-bar"/)
    assert.match(html, /Cold 81%/)
    assert.match(html, /Hit DPS <b>1,200<\/b>.*DoT DPS <b>300<\/b>/)
    const skills = html.match(/<section class="pob-card pob-overview-skills">.*?<\/section>/)?.[0] ?? ''
    assert.equal(skills.match(/data-action="pob-tab:skills"/g)?.length, 3)
    assert.match(skills, /Active skills &amp; reservations.*gem-art.*Lightning Arrow.*>Main<.*>Full DPS<.*1 support/)
    assert.match(skills, /Herald of Ice.*30 Spirit.*Granted skill/)
    assert.doesNotMatch(skills, /Disabled group|Disabled support/)
    assert.match(html, /Build signature.*data-action="planner-tree-focus:42">Acrobatics/)
    assert.match(html, /data-action="planner-tree-focus:44">Longshot.*data-action="planner-tree-focus:45">Endless Munitions/)
    assert.match(html, /data-action="planner-gear-focus:Ring%202" data-item-tip="equipped:Ring%202"[^>]*>Call of the Brotherhood/)
    assert.match(html, /pob-overview-pools.*aria-label="Mitigation &amp; Recovery".*Armour.*18%.*Evasion.*37%.*Block.*12%.*ES recharge.*27\/s.*Move speed.*\+25%/)
    const simple = plannerPanelHtml(report)
    assert.doesNotMatch(simple, /pob-overview-damage-bar|pob-overview-skill-grid|Build signature|Mitigation &amp; Recovery/)
    const soleReservation = { ...report, gems: [{ ...report.gems[0], spirit_cost: 20 }] }
    assert.match(plannerPanelHtml(soleReservation), /Active skills &amp; reservations.*20 Spirit/)
  } finally {
    pobView.tab = previousTab
  }
})

test('Statistics sidebar exposes both weapon sets, capped resistance spare, costs, recovery and leech', () => {
  const current: PlannerReport = {
    ...buildSheetReport,
    stats: { ...buildSheetReport.stats, FireResist: 75, ColdResist: 80, LightningResist: 45, ChaosResist: 75 },
    calculations: { ...buildSheetReport.calculations, FireResistOverCap: 18, ColdResistTotal: 95, MissingColdResist: 0,
      LightningResistTotal: 90, ChaosResistOverCap: 0, ChaosResistTotal: 100, ManaCost: 9, LifeCost: 3,
      LifeLeechGainRate: 25, ManaLeechGainRate: 10 },
  }
  const html = statsSidebar(current, undefined, false)
  const third = statsSidebar({ ...current, weapon_set: 3, weapon_set_count: 3 }, undefined, false)
  assert.match(third, /planner-weapon-set:3" aria-pressed="true" aria-label="Weapon Set III"/)
  assert.doesNotMatch(html, /planner-weapon-set:3/)
  assert.match(html, /Active weapon set.*planner-weapon-set:1" aria-pressed="false">Weapon Set I.*planner-weapon-set:2" aria-pressed="true">Weapon Set II/)
  assert.match(statsSidebar(current, undefined, true), /planner-weapon-set:2" aria-pressed="true" disabled/)
  assert.match(html, /<span>Fire<\/span><b>75%<small>\/ 75%<\/small><small[^>]*>\(\+18%\)/)
  assert.match(html, /<span>Cold<\/span><b>80%<small>\/ 80%<\/small><small[^>]*>\(\+15%\)/)
  assert.match(html, /<span>Lightning<\/span><b>45%<small>\/ 75%<\/small><\/b>/)
  assert.match(html, /<span>Chaos<\/span><b>75%<small>\/ 75%<\/small><\/b>/)
  const extra = ['ManaCost', 'LifeCost', 'EnergyShieldRegenRecovery', 'EnergyShieldRecharge', 'LifeLeechGainRate', 'ManaLeechGainRate']
  const sections = sidebarSections(current)
  assert.deepEqual(sections.find(section => section.id === 'offence')?.rows.filter(row => extra.includes(row.key)).map(row => [row.key, row.value]),
    [['ManaCost', 9], ['LifeCost', 3]])
  assert.deepEqual(sections.find(section => section.id === 'resources')?.rows.filter(row => extra.includes(row.key)).map(row => [row.key, row.value]),
    [['LifeLeechGainRate', 25], ['EnergyShieldRegenRecovery', 4.2], ['EnergyShieldRecharge', 27], ['ManaLeechGainRate', 10]])
  for (const key of extra) assert.ok(html.includes('data-preview-stat="' + key + '"'))
  const withoutOptionalStats = statsSidebar({ ...current, calculations: Object.fromEntries(extra.map(key => [key, 0])) }, undefined, false)
  for (const key of extra) assert.ok(!withoutOptionalStats.includes('data-preview-stat="' + key + '"'))
})

test('tree Σ totals sum modifier lines that differ only in their numbers', () => {
  const rows = sumLines(['10% increased Projectile Damage', '12% increased Projectile Damage', '+5 to Dexterity', '+5 to Dexterity',
    '+5 to Dexterity', 'Gain 0.5 Life per second', 'Gain 0.25 Life per second', 'Your Critical Hits do not deal extra Damage', ''])
  assert.deepEqual(rows.map(row => row.text), ['+15 to Dexterity', '22% increased Projectile Damage', 'Gain 0.75 Life per second', 'Your Critical Hits do not deal extra Damage'])
  assert.equal(rows[0].count, 3)
  assert.deepEqual(sumLines(['-10% to Fire Resistance', '+4% to Fire Resistance']).map(row => row.text), ['-6% to Fire Resistance'])
})

test('Passive Tree workstation uses valid selectors to fill the panel with Power closed', () => {
  const css = readFileSync(new URL('../src/pob.css', import.meta.url), 'utf8')
  const openFunctions: string[] = []
  // Skip comments, strings, and escaped characters while tracking open parentheses.
  const tokens = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|(:has\(|[()])/gi
  for (const match of css.matchAll(tokens)) {
    const token = match[1]?.toLowerCase()
    if (token === ')') openFunctions.pop()
    if (token === '(' || token === ':has(') {
      assert.ok(token !== ':has(' || !openFunctions.includes(':has('), `Nested :has() in src/pob.css at offset ${match.index}`)
      openFunctions.push(token)
    }
  }

  const flexFill = /\.pob-studio\.is-workstation\s+\.planner-panel:has\(\.planner-tree-shell:not\(\.is-fullscreen\)\):not\(:has\(\.planner-power\)\)\s*\{/
  assert.ok(flexFill.test(css), 'The Passive Tree panel selector must check fullscreen and Power separately')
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

test('instant tree path is the shortest shown route from any allocated node', () => {
  const edges = [[2], [1, 3, 4], [2, 4], [2, 3, 5], [4], []]
  const geometry: TreeGeometry = { version: '0_5', arcs: [], classes: [], nodes: edges.map((links, index) => ({
    id: index + 1, name: 'Node ' + (index + 1), x: index * 50, y: 0, edges: links, attribute: false, choice: false,
  })) }
  assert.deepEqual(shortestPathToNode(geometry, new Set([1]), 5, () => true), [2, 4, 5])
  assert.deepEqual(shortestPathToNode(geometry, new Set([1, 3]), 5, node => node.id !== 2), [4, 5])
  assert.deepEqual(shortestPathToNode(geometry, new Set([1]), 5, node => node.id !== 4), [])
  assert.deepEqual(shortestPathToNode(geometry, new Set([1]), 5, node => node.id !== 5), [])
  assert.deepEqual(shortestPathToNode(geometry, new Set([1]), 6, () => true), [])
  assert.deepEqual(shortestPathToNode(geometry, new Set([1, 5]), 5, () => true), [])
})

test('passive previews include additional PoB2 offense and defense deltas', () => {
  const before = { TotalDot: 100, Speed: 2, CritChance: 5, CritMultiplier: 1.5, HitChance: 90, Spirit: 30,
    SecondMinimalMaximumHitTaken: 1000, EvadeChance: 10, BlockChance: 20, EffectiveMovementSpeedMod: 1 }
  const after = { TotalDot: 112, Speed: 2.25, CritChance: 6, CritMultiplier: 1.75, HitChance: 92, Spirit: 35,
    SecondMinimalMaximumHitTaken: 1140, EvadeChance: 9, BlockChance: 24, EffectiveMovementSpeedMod: 1.125 }
  assert.deepEqual(previewDeltas(before, after).map(row => [row.key, row.delta, row.digits]), [
    ['TotalDot', 12, undefined], ['Speed', 0.25, 2], ['CritChance', 1, 1], ['CritMultiplier', 0.25, 2],
    ['HitChance', 2, 0], ['Spirit', 5, 0], ['SecondMinimalMaximumHitTaken', 140, 0], ['EvadeChance', -1, 0],
    ['BlockChance', 4, 0], ['EffectiveMovementSpeedMod', 0.125, 0],
  ])
})

test('quick filters use stat terms and match passive types exactly', () => {
  const samples = [
    ['Keystone', 'Point Blank'], ['Notable', 'Adaptation'], ['Normal', 'Maximum Life'], ['Normal', 'Energy Shield'],
    ['Normal', 'Fire Resistance'], ['Normal', 'Critical Hit Chance'], ['Normal', 'Attack Speed'], ['Normal', 'Spirit'],
    ['Socket', 'Empty Socket'], ['Normal', 'Jewel Socket effect near a Keystone or Notable'],
  ]
  const geometry: TreeGeometry = { version: '0_5', arcs: [], classes: [], nodes: samples.map(([kind, name], id) => ({
    id, kind, name, x: 0, y: 0, edges: [], attribute: false, choice: false,
  })) }
  assert.deepEqual(TREE_QUICK_FILTERS.map(row => row.label), ['Keystones', 'Notables', 'Life', 'Energy Shield', 'Resistance', 'Crit', 'Speed', 'Spirit', 'Jewel'])
  TREE_QUICK_FILTERS.forEach(({ query }, index) => {
    assert.deepEqual(searchTree(geometry, new Map(), query, () => true).map(node => node.id), [index])
  })
})

test('passive toolbar exposes weapon sets, quick filters, reset, and the heat scale', () => {
  const priorTree = { ...treeState }
  const priorPower = { ...power }
  try {
    Object.assign(treeState, { heat: true, heatMode: 'per', heatSide: 'both', heatTaken: true, allocMode: 2, powerOpen: true, fullscreen: true })
    Object.assign(power, { metric: '', measuring: true })
    const html = plannerTreeTab({ ...report, points: { ...report.points, weapon_set_max: 24 } }, true)
    assert.match(html, /id="planner-tree-modes"[^>]*><button/)
    assert.match(html, /data-action="planner-tree-mode:0"[^>]*>Normal</)
    assert.match(html, /data-action="planner-tree-mode:1"[^>]*>Set I</)
    assert.match(html, /data-action="planner-tree-mode:2" aria-pressed="true"[^>]*>Set II</)
    assert.match(html, /data-action="planner-spec:reset"[^>]*>.*Reset all passives/)
    for (const { query, short } of TREE_QUICK_FILTERS) {
      assert.ok(html.includes('data-action="planner-tree-filter:' + query + '"'))
      assert.ok(html.includes('>' + short + '</button>'))
    }
    assert.ok(html.includes('reference:' + encodeURIComponent('https://poe.ninja/poe2/builds')))
    assert.match(html, /planner-heat-legend">Low.*is-offence.*is-defence.*High/)
    assert.match(html, /data-action="planner-heat-mode:per" aria-pressed="true">Per pt/)
    assert.match(html, /data-action="planner-heat-mode:total" aria-pressed="false">Total/)
    assert.match(html, /data-action="planner-heat-taken" aria-pressed="true"[^>]*>Taken/)
    assert.match(html, /Measuring passives with PoB2…/)
    assert.match(html, /id="planner-tree-power-wrap"[^>]*><section class="pob-card planner-power"/)
    assert.match(plannerTreeTab(report, false), /id="planner-tree-modes"[^>]* hidden>/)
  } finally {
    Object.assign(treeState, priorTree)
    Object.assign(power, priorPower)
  }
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
  assert.equal(powerValue(rows[1], 'FullDPS', 'offence', 'per'), 2)
  assert.equal(powerValue(rows[1], 'FullDPS', 'offence', 'total'), 8)
  assert.equal(powerValue(rows[2], '', 'both', 'per'), 0.05)
  assert.equal(powerValue({ ...rows[3], distance: 0 }, 'FullDPS', 'offence', 'per'), -2)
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

const pickerReport: PlannerReport = {
  ...report,
  gems: [
    { ...report.gems[0], id: 'arrow', color: 2 },
    { group: 1, index: 2, id: 'rapid', name: 'Rapid Attacks', enabled: true, support: true },
  ],
  gem_library: [
    { id: 'arrow', name: 'Lightning Arrow', color: 2, support: false },
    { id: 'slam', name: 'Earthquake', color: 1, support: false, tags: ['Attack', 'AoE'] },
    { id: 'ice', name: 'Ice Shot', color: 2, support: false },
    { id: 'arc', name: 'Arc', color: 3, support: false },
    { id: 'herald', name: 'Herald of Ice', color: 2, support: false, spirit_flat: 30 },
    { id: 'rapid', name: 'Rapid Attacks', support: true },
  ],
}

test('Skills always keeps the support gem panel open on the right for the active editable group', () => {
  const prevState = { ...skillsState }
  const prevRank = { ...gemRank }
  try {
    Object.assign(skillsState, { picker: 0, activePicker: undefined, replaceIndex: 0, query: '', filter: 'all' })
    Object.assign(gemRank, {
      report: pickerReport, group: 1, metric: skillsState.metric, replaceIndex: 0, base: 100,
      rows: [{ id: 'fast', name: 'Fast Attacks', level: 1, value: 120, delta: 20, lineage: false, legacy: false }],
      incompatible: [],
    })
    // Even with picker=0 in state, Skills resolves group 1 and keeps the right support panel open (no close button).
    const defaultOpen = plannerSkillsTab(pickerReport, false)
    assert.match(defaultOpen, /class="planner-skills-body has-side"/)
    assert.match(defaultOpen, /id="planner-skills-side"/)
    assert.doesNotMatch(defaultOpen, /planner-support-open:0/)
    assert.match(defaultOpen, /<ol class="planner-gems">/)
    assert.doesNotMatch(defaultOpen, /planner-socket-chain/)

    // When multiple editable groups exist, a group selector lets users switch target groups from the right panel.
    const multiGroupReport: PlannerReport = {
      ...pickerReport,
      skill_groups: [
        { ...pickerReport.skill_groups[0], id: 1, name: 'Lightning Arrow', active: false, enabled: true, editable: true },
        { ...pickerReport.skill_groups[0], id: 2, name: 'Ice Shot', active: true, enabled: true, editable: true },
      ],
    }
    assert.equal(resolveSupportPickerGroup(multiGroupReport, 0), 2)
    assert.equal(resolveSupportPickerGroup(multiGroupReport, 1), 1)
    assert.equal(resolveSupportPickerGroup({ ...pickerReport, skill_groups: [] }, 1), 0)
    const multiHtml = plannerSkillsTab(multiGroupReport, false)
    assert.match(multiHtml, /id="planner-support-group"/)

    // When no editable groups exist, the right side still renders an organized empty-state panel.
    const noEditableHtml = plannerSkillsTab({ ...pickerReport, skill_groups: [] }, false)
    assert.match(noEditableHtml, /class="planner-skills-body has-side"/)
    assert.match(noEditableHtml, /id="planner-skills-side"/)
    assert.match(noEditableHtml, /planner-support-empty/)

    for (const replaceIndex of [0, 2]) {
      Object.assign(skillsState, { picker: 1, replaceIndex, query: 'attack' })
      Object.assign(gemRank, {
        report: pickerReport, group: 1, metric: skillsState.metric, replaceIndex, base: 100,
        rows: [{
          id: 'fast', name: 'Fast Attacks', level: 1, value: 120, delta: 20, lineage: false, legacy: false,
          has_buff: true, buff_label: 'Always on Full Life', buff_blocked: 'Chaos Inoculation keeps you on Full Life',
        }],
        incompatible: [{ id: 'cast', name: 'Quick Casting', reason: 'Requires a spell, found an attack' }],
      })
      const html = plannerSkillsTab(pickerReport, false)
      assert.match(html, /class="planner-skills-body has-side"/)
      assert.match(html, /class="planner-group [^"]*is-picker-target/)
      assert.match(html, /<\/section><\/div><\/div><aside class="planner-skills-side" id="planner-skills-side"[^>]+><div class="planner-support-picker"/)
      assert.match(html, /class="planner-support-table is-compact"/)
      assert.match(html, /<tr [^>]*data-support-row="0" data-gem-tip="[^"]*fast[^"]*">/)
      assert.match(html, /<tr tabindex="0" data-gem-tip="[^"]*cast[^"]*">/)
      assert.match(html, replaceIndex ? /Swap socket 1 · Rapid Attacks/ : /Support gems/)
      assert.match(html, /planner-support-buff is-blocked/)
      if (replaceIndex) assert.match(html, /planner-support-cancel-replace/)
      assert.doesNotMatch(html, /<[^>]*(?:data-gem-tip="[^"]*"[^>]*title=|title="[^"]*"[^>]*data-gem-tip=)/)
    }
  } finally {
    Object.assign(skillsState, prevState)
    Object.assign(gemRank, prevRank)
  }
})

test('Skills shows synchronized buff switches and badges for the ranked condition state', () => {
  const prevState = { ...skillsState }
  const prevRank = { ...gemRank }
  const key = 'conditionFrozenEnemyRecently'
  const label = 'Have you Frozen an enemy Recently'
  const gem = { ...pickerReport.gems[1], name: 'Ice Bite II', buff_keys: [key], buff_label: label }
  const candidate = { id: 'ice-bite-2', name: 'Ice Bite II', level: 1, value: 100, delta: 0, lineage: false, legacy: false,
    has_buff: true, buff_label: label, buff_keys: [key] }

  try {
    Object.assign(skillsState, { picker: 1, activePicker: undefined, replaceIndex: 0, query: '', filter: 'all', assumeBuffs: false })
    const offReport = { ...pickerReport, gems: [pickerReport.gems[0], { ...gem, buff_active: false }] }
    Object.assign(gemRank, { report: offReport, group: 1, metric: skillsState.metric, replaceIndex: 0, assumeBuffs: false,
      rows: [candidate], incompatible: [], base: 100 })
    const off = plannerSkillsTab(offReport, false)
    const offKey = rankRequestKey(offReport, 1, skillsState.metric, 0)
    assert.match(off, /class="planner-buff-bar" role="switch" aria-checked="false"/)
    assert.match(off, /Count skill &amp; support buffs active/)
    assert.match(off, /class="planner-buff-status" aria-hidden="true">OFF/)
    assert.match(off, /class="planner-gem-buff" role="switch" aria-checked="false" data-action="planner-gem-buff:1:2"[^>]*>◇ Buff off/)
    assert.match(off, /class="planner-picker-buffs" role="switch" aria-checked="false"[^>]*>◇ Buffs off/)
    assert.match(off, /class="planner-support-buff" title="Have you Frozen an enemy Recently">◇ Conditional buff/)

    const onReport = { ...offReport, gems: [...offReport.gems.slice(0, 1), { ...gem, buff_active: true }] }
    const pending = plannerSkillsTab(onReport, false)
    assert.equal(skillsState.assumeBuffs, true)
    assert.notEqual(rankRequestKey(offReport, 1, skillsState.metric, 0), offKey)
    assert.equal(rankFresh(offReport, 1), false)
    assert.match(pending, /Ranking supports with PoB2/)
    Object.assign(gemRank, { report: onReport, assumeBuffs: true, rows: [{ ...candidate, value: 130, delta: 30, buff_applied: true }] })
    const on = plannerSkillsTab(onReport, false)
    assert.match(on, /class="planner-buff-bar is-active" role="switch" aria-checked="true"/)
    assert.match(on, /class="planner-buff-status" aria-hidden="true">ON/)
    assert.match(on, /class="planner-gem-buff is-active" role="switch" aria-checked="true"[^>]*>✦ Buff active/)
    assert.match(on, /class="planner-picker-buffs is-active" role="switch" aria-checked="true"[^>]*>✦ Buffs active/)
    assert.match(on, /class="planner-support-buff is-active" title="Have you Frozen an enemy Recently">✦ Buff active/)

    assert.deepEqual(collectEquippedBuffKeys({
      ...onReport,
      skill_groups: [...onReport.skill_groups, { ...onReport.skill_groups[0], id: 2, enabled: false }],
      gems: [...onReport.gems, { ...gem, index: 3 }, { ...gem, index: 4, enabled: false }, { ...gem, group: 2 }],
    }), { keys: [key], total: 2, active: 1 })
  } finally {
    Object.assign(skillsState, prevState)
    Object.assign(gemRank, prevRank)
  }
})

test('active replacement is a separate table with socket context and attribute or Spirit filters', () => {
  const prevState = { ...skillsState }
  try {
    const ap = { group: 1, index: 1, query: '', filter: 'all', selectedId: '', cursor: 0, loading: false, serial: 0, returnFocusKey: '' } satisfies NonNullable<typeof skillsState.activePicker>
    skillsState.picker = 0
    skillsState.activePicker = ap
    const html = plannerSkillsTab(pickerReport, false)
    assert.match(html, /class="planner-skills-body has-side"/)
    assert.match(html, /<\/section><\/div><\/div><aside class="planner-skills-side" id="planner-skills-side"[^>]+><div [^>]*id="planner-active-picker"/)
    assert.match(html, /class="planner-active-table"/)
    assert.match(html, /<tr [^>]*data-active-row="0" data-gem-tip="[^"]*slam[^"]*level[^"]*9[^"]*">/)
    for (const [filter, names] of [
      ['str', ['Earthquake']], ['dex', ['Ice Shot', 'Herald of Ice']], ['int', ['Arc']], ['spirit', ['Herald of Ice']],
    ] as const) {
      skillsState.activePicker.filter = filter
      const rows = activePickerRows(pickerReport)
      assert.deepEqual([...rows.matchAll(/<b>([^<]+)<\/b>/g)].map(match => match[1]), names)
    }
    skillsState.activePicker.filter = 'str'
    skillsState.activePicker.query = 'aoe'
    assert.match(activePickerRows(pickerReport), /Earthquake/)
    skillsState.activePicker.query = 'arc'
    assert.match(activePickerRows(pickerReport), /No active skills/)
  } finally {
    Object.assign(skillsState, prevState)
  }
})

test('Compare gives both sides gem and equipment tooltips and keeps the gem identity intact', () => {
  const current: PlannerReport = {
    ...pickerReport, slots: ['Ring 1', 'Ring 2'],
    equipment: [{ slot: 'Ring 1', name: 'Cold Band', base: 'Sapphire Ring', rarity: 'Rare', corrupted: false }],
  }
  const previous = { ...current, equipment: [{ ...current.equipment[0], slot: 'Ring 2' }] }
  const html = plannerCompareTab(current, {
    currentName: 'Current', currentDirty: true, others: [], chosen: '', versions: [], busy: false,
    compared: { kind: 'last-save', name: 'Last save', data: previous },
  })
  assert.match(html, /<td class="compare-gear-cell" data-item-tip="compare:left:Ring%202"/)
  assert.match(html, /<td class="compare-gear-cell" data-item-tip="compare:right:Ring%201"/)
  assert.doesNotMatch(html, /data-item-tip="compare:left:Ring%201"|data-item-tip="compare:right:Ring%202"/)
  assert.equal([...html.matchAll(/<li [^>]*data-gem-tip="[^"]*&quot;name&quot;:&quot;Lightning Arrow&quot;[^"]*"/g)].length, 2)
  assert.equal([...html.matchAll(/<li [^>]*data-gem-tip="[^"]*Rapid Attacks[^"]*"[^>]*><span class="gem-art is-sm is-support/g)].length, 2)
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

const stashItem = (over: Partial<PlannerItem>): PlannerItem => ({
  id: 1, name: 'Item', base: 'Base', rarity: 'RARE', type: 'Ring', sub: '', slots: [], other_sets: 0, corrupted: false, crafted: false,
  anointable: false, text: '', ...over,
} as PlannerItem)

test('the stash filters, searches and sorts by slot', () => {
  const items = [
    stashItem({ id: 1, name: 'Spare', type: 'Ring' }),
    stashItem({ id: 2, name: 'Bow', type: 'Bow', slots: ['Weapon 1'] }),
    stashItem({ id: 3, name: 'Loop', type: 'Ring', slots: ['Ring 2'] }),
    stashItem({ id: 4, name: 'Other set', type: 'Ring', other_sets: 1 }),
  ]
  assert.deepEqual(stashRows(items, 'all', 'slot', '').map(item => item.id), [2, 3, 4, 1])
  assert.deepEqual(stashRows(items, 'unused', 'name', '').map(item => item.id), [1])
  assert.deepEqual(stashRows(items, 'equipped', 'slot', 'ring').map(item => item.id), [3])
})

test('slot fit follows item types, off-hands and sockets', () => {
  assert.ok(fitsSlot({ type: 'Ring', sub: '' }, 'Ring 2'))
  assert.ok(fitsSlot({ type: 'Quiver', sub: '' }, 'Weapon 2 Swap'))
  assert.ok(!fitsSlot({ type: 'Quiver', sub: '' }, 'Weapon 1'))
  assert.ok(fitsSlot({ type: 'Jewel', sub: '' }, 'Jewel 26725'))
  assert.ok(!fitsSlot({ type: 'Ring', sub: '' }, 'Amulet'))
})

const series = (label: string, group: string, levels: number[]): CraftSeries => ({
  label, group, tiers: levels.map((level, index) => ({ id: group + index, tier: index + 1, level, affix: '', text: label, weight: 1, group })),
} as CraftSeries)

test('craft choices hide groups used by other affixes and respect item level', () => {
  const life = series('+# to maximum Life', 'IncreasedLife', [80, 60, 1])
  const mana = series('+# to maximum Mana', 'IncreasedMana', [70, 1])
  const result = { prefixes: [life, mana], suffixes: [] } as unknown as CraftResult
  const spec = { prefixes: [{ id: 'IncreasedLife0', range: 0.5 }, { id: '', range: 0.5 }], suffixes: [] } as never
  assert.deepEqual(seriesChoices(result, 'prefixes', 1, spec).map(row => row.group), ['IncreasedMana'])
  assert.deepEqual(seriesChoices(result, 'prefixes', 0, spec).map(row => row.group), ['IncreasedLife', 'IncreasedMana'])
  assert.equal(bestTier(life, 75).tier, 2)
  assert.equal(bestTier(life, 85).tier, 1)
  assert.equal(sizedAffixes([{ id: 'a', range: 1 }], 3).length, 3)
  assert.equal(tierLabel({ type: 'S', tier: 4, of: 9, approximate: true }), '≈S4')
})

test('craft rolls interpolate and clamp at the endpoints', () => {
  const template = '+(60-79) to maximum Life'
  assert.deepEqual(formatCraftRoll(template, 0.5), {
    percent: 50, text: '+70 to maximum Life',
    parts: [{ text: '+70', rolled: true }, { text: ' to maximum Life' }],
  })
  for (const range of [0, -1]) {
    const roll = formatCraftRoll(template, range)
    assert.equal(roll.percent, 0)
    assert.equal(roll.text, '+60 to maximum Life')
  }
  for (const range of [1, 2]) {
    const roll = formatCraftRoll(template, range)
    assert.equal(roll.percent, 100)
    assert.equal(roll.text, '+79 to maximum Life')
  }
})

test('craft rolls support decimal precision, negative signs, and multiple stats', () => {
  assert.equal(formatCraftRoll('+(1.00-1.01)% Critical Hit Chance', 0.5).text, '+1.01% Critical Hit Chance')
  assert.equal(formatCraftRoll('(1.2-1.26) seconds', 0.5).text, '1.23 seconds')
  assert.equal(formatCraftRoll('-(1-4) to Mana Cost', 0.5).text, '-3 to Mana Cost')
  assert.equal(formatCraftRoll('+(-4--2) to Mana Cost', 0.5).text, '-3 to Mana Cost')
  assert.equal(formatCraftRoll('-(-0.1-0.1) seconds', 0.5).text, '0.0 seconds')
  assert.equal(formatCraftRoll('+(0-2) to Mana Cost', 0).text, '0 to Mana Cost')
  assert.deepEqual(formatCraftRoll('Adds (15-26) to (34-50) Lightning Damage', 0.5), {
    percent: 50, text: 'Adds 21 to 42 Lightning Damage',
    parts: [{ text: 'Adds ' }, { text: '21', rolled: true }, { text: ' to ' }, { text: '42', rolled: true }, { text: ' Lightning Damage' }],
  })
  assert.equal(craftRollValueHtml('(15-26) <tag> & "quote"', 0.5), '<b class="planner-craft-roll-num">21</b> &lt;tag&gt; &amp; &quot;quote&quot;')
})

test('the Gear craft panel shows the exact roll percent and highlighted modifiers', () => {
  const oldCraft = { ...craftState }
  const oldBases = itemsCache.bases
  const oldPanel = itemsState.panel
  const lightning = series('Adds (15-26) to (34-50) Lightning Damage', 'Lightning', [10])
  const life = series('+(60-79) to maximum Life', 'IncreasedLife', [20])
  try {
    itemsState.panel = 'craft'
    itemsCache.bases = { types: [{ type: 'Ring', bases: [{ name: 'Ruby Ring', label: 'Ruby Ring', level: 12 }] }], catalysts: [] }
    craftState.type = 'Ring'
    craftState.spec = {
      ...oldCraft.spec, base: 'Ruby Ring', prefixes: [{ id: 'Lightning0', range: 0.5 }, { id: 'IncreasedLife0', range: 0.5 }], suffixes: [],
    }
    craftState.result = {
      text: '', name: 'New Item', rarity: 'RARE', crafted: true, limits: { prefix: 2, suffix: 0 }, chosen: [], lines: [],
      requirement: { level: 0, str: 0, dex: 0, int: 0 }, quality: false, corruptible: true, prefixes: [lightning, life], suffixes: [],
    }
    const html = itemsSide(report, false)
    assert.match(html, /<output class="planner-craft-roll-pct">50%<\/output>/)
    assert.match(html, /<output class="planner-craft-roll-value">Adds <b class="planner-craft-roll-num">21<\/b> to <b class="planner-craft-roll-num">42<\/b> Lightning Damage<\/output>/)
    assert.match(html, /<output class="planner-craft-roll-value"><b class="planner-craft-roll-num">\+70<\/b> to maximum Life<\/output>/)
    assert.match(html, /data-template="\+\(60-79\) to maximum Life"[^>]+aria-valuetext="50% · \+70 to maximum Life"/)

    craftState.sourceName = 'Gale Loop'
    craftState.unmatched = ['Unique mod line not craftable']
    const prefilled = itemsSide(report, false)
    assert.match(prefilled, /planner-craft-source/)
    assert.match(prefilled, /Gale Loop/)
    assert.match(prefilled, /planner-craft-unmatched/)
    assert.match(prefilled, /Unique mod line not craftable/)
  } finally {
    Object.assign(craftState, oldCraft)
    itemsCache.bases = oldBases
    itemsState.panel = oldPanel
  }
})

test('PoB2 item text gains an Item Class line for trade and parsing', () => {
  const text = withItemClass({ type: 'Ring', text: 'Rarity: RARE\nGale Loop\nRuby Ring' })
  assert.match(text, /^Item Class: Rings\nRarity: Rare\n/)
  assert.equal(withItemClass({ type: 'Ring', text }), text)
})

const setting = (over: Partial<PobSetting>): PobSetting => ({ key: 'k', label: 'Option', section: 'General', kind: 'check', ...over })

test('configuration options count as changed only when they differ from PoB2', () => {
  assert.equal(settingChanged(setting({ value: undefined, default: false })), false)
  assert.equal(settingChanged(setting({ value: false, default: undefined })), false)
  assert.equal(settingChanged(setting({ value: true, default: false })), true)
  assert.equal(settingChanged(setting({ kind: 'list', value: 'Pinnacle', default: 'Pinnacle' })), false)
  assert.equal(settingChanged(setting({ kind: 'text', value: '  ', default: '' })), false)
  const rows = [setting({ key: 'a', value: true, default: false }), setting({ key: 'b', section: 'Enemy Stats', label: 'Enemy Level', kind: 'count' })]
  assert.deepEqual(configSections(rows), [{ name: 'General', count: 1, changed: 1 }, { name: 'Enemy Stats', count: 1, changed: 0 }])
  assert.deepEqual(configRows(rows, { section: '', query: 'enemy', changedOnly: false }).map(row => row.key), ['b'])
  assert.deepEqual(configRows(rows, { section: '', query: '', changedOnly: true }).map(row => row.key), ['a'])
})

test('configuration values are validated as PoB2 does', () => {
  assert.deepEqual(parseSetting(setting({ kind: 'count' }), ''), { value: undefined })
  assert.deepEqual(parseSetting(setting({ kind: 'count' }), '12'), { value: 12 })
  assert.equal(typeof parseSetting(setting({ kind: 'count' }), '0'), 'string')
  assert.equal(typeof parseSetting(setting({ kind: 'integer' }), '1.5'), 'string')
  assert.deepEqual(parseSetting(setting({ kind: 'integer' }), '-20'), { value: -20 })
  const list = setting({ kind: 'list', choices: [{ value: 'None', label: 'No' }, { value: 1, label: 'One' }] })
  assert.deepEqual(parseSetting(list, '1'), { value: 1 })
  assert.equal(typeof parseSetting(list, '"Other"'), 'string')
  assert.equal(settingText(list, 1), 'One')
  assert.equal(settingText(setting({}), true), 'on')
})

test('quick combat controls follow the available PoB2 settings and their current values', () => {
  assert.deepEqual(configQuickControls([]), { boss: undefined, toggles: [] })
  const choices = [
    { value: 'None', label: 'No boss' }, { value: 'Boss', label: 'Standard Boss' },
    { value: 'Pinnacle', label: 'Pinnacle Boss' }, { value: 'Uber', label: 'Uber Boss' },
    { value: 'Special', label: 'Special Encounter' },
  ]
  const enemy = setting({ key: 'enemyIsBoss', kind: 'list', choices, value: 'Pinnacle', default: 'None' })
  const { boss, toggles } = configQuickControls([
    setting({ key: 'useEnduranceCharges', default: true }),
    setting({ key: 'conditionEnemyChilled', kind: 'float', value: 20 }),
    enemy,
    setting({ key: 'conditionEnemyShocked', value: false, default: true }),
    setting({ key: 'usePowerCharges', value: true, default: false }),
    setting({ key: 'unrelated', value: true }),
  ])
  assert.deepEqual(boss, {
    key: 'enemyIsBoss', active: 'Pinnacle',
    choices: choices.map((choice, i) => ({ ...choice, label: ['Normal', 'Boss', 'Pinnacle', 'Uber', 'Special Encounter'][i] })),
  })
  assert.equal(configQuickControls([{ ...enemy, value: undefined, choices: choices.slice(0, 2) }]).boss?.active, 'None')
  assert.equal(configQuickControls([{ ...enemy, kind: 'check' }]).boss, undefined)
  assert.deepEqual(toggles, [
    { key: 'conditionEnemyShocked', label: 'Shocked', active: false },
    { key: 'usePowerCharges', label: 'Power', active: true },
    { key: 'useEnduranceCharges', label: 'Endurance', active: true },
  ])
})

test('calcs filter keeps header rows, counts values and reads leading numbers', () => {
  const sections: CalcSection[] = [{ id: 'SkillHitDamage', group: 1, width: 3, groups: [
    { label: 'Damage', rows: [{ header: true, cells: [{ text: 'Physical' }] }, { label: 'Added Min', cells: [{ text: '0' }] }, { label: 'Average Hit', cells: [{ text: '25.4' }] }] },
    { label: 'Crits', rows: [{ label: 'Crit Chance', cells: [{ text: '3.5%' }] }] },
  ] }]
  assert.equal(rowCount(sections), 3)
  assert.equal(filterSections(sections, '').length, 1)
  const hit = filterSections(sections, 'average')
  assert.deepEqual(hit[0].groups.map(group => group.rows.map(row => row.label ?? 'header')), [['header', 'Average Hit']])
  assert.equal(filterSections(sections, 'crits')[0].groups[0].rows.length, 1)
  assert.equal(filterSections(sections, 'skill hit')[0].groups.length, 2)
  assert.deepEqual(filterSections(sections, 'nothing'), [])
  assert.equal(leadingNumber('1,234.5 (capped)'), 1234.5)
  assert.equal(leadingNumber('-12%'), -12)
  assert.equal(leadingNumber('x 0.25'), undefined)
})

test('calcs deltas compare against the baseline and numbers follow the format', () => {
  calcsBaseline.cells = new Map([['a', '10'], ['b', '75%'], ['c', 'Yes']])
  assert.equal(cellDelta('a', '12.5'), 2.5)
  assert.equal(cellDelta('b', '75%'), undefined)
  assert.equal(cellDelta('c', 'No'), undefined)
  assert.equal(cellDelta(undefined, '1'), undefined)
  calcsBaseline.cells = new Map()
  assert.equal(localNumbers('1,234.5 and 0.99', 'en'), '1,234.5 and 0.99')
  assert.equal(localNumbers('1,234.5 and 0.99', 'de'), '1.234,5 and 0,99')
  assert.equal(localNumbers('12345', 'fr'), '12 345')
  assert.equal(localNumbers('Level 6', 'de'), 'Level 6')
})

test('compare lists stat differences, passives by importance, gear by slot and skill groups', () => {
  const stats = compareStatRows({ FullDPS: 20, Life: 452, Mana: 0, FireResist: 75, EffectiveMovementSpeedMod: 1.1 },
    { FullDPS: 25, Life: 400, Mana: 0, FireResist: 75, EffectiveMovementSpeedMod: 1.05 })
  assert.deepEqual(stats.map(row => row.key), ['FullDPS', 'Life', 'FireResist', 'EffectiveMovementSpeedMod'])
  assert.equal(stats[0].delta, 5); assert.equal(stats[0].better, true)
  assert.equal(stats[1].better, false)
  assert.equal(stats[2].delta, undefined)
  assert.ok(Math.abs(stats[3].here! - 10) < 1e-9 && Math.abs(stats[3].delta! + 5) < 1e-9)
  const node = (id: number, name: string, kind?: string) => ({ id: String(id), name, kind })
  const here = { ...report, nodes: [node(1, 'Start', 'ClassStart'), node(2, 'Small'), node(3, 'Shared', 'Notable')],
    equipment: [{ slot: 'Ring 1', name: 'Gale Loop', base: 'Ruby Ring', rarity: 'RARE', corrupted: false, text: 'a' }], slots: ['Ring 1', 'Ring 2'] }
  const there = { ...report, nodes: [node(1, 'Start', 'ClassStart'), node(3, 'Shared', 'Notable'), node(4, 'Strength'), node(5, 'Point Blank', 'Keystone')],
    equipment: [{ slot: 'Ring 1', name: 'Storm Loop', base: 'Ruby Ring', rarity: 'RARE', corrupted: false, text: 'b' },
      { slot: 'Ring 2', name: 'Ring', base: 'Iron Ring', rarity: 'NORMAL', corrupted: false, text: 'c' }],
    gems: [{ group: 1, index: 1, name: 'Lightning Arrow', level: 10, quality: 0, enabled: true }] }
  const passives = comparePassives(here, there)
  assert.equal(passives.shared, 1)
  assert.deepEqual(passives.onlyHere.map(row => row.name), ['Small'])
  assert.deepEqual(passives.onlyThere.map(row => row.name), ['Point Blank', 'Strength'])
  const gear = compareGear(here, there)
  assert.deepEqual(gear.map(row => [row.slot, row.same]), [['Ring 1', false], ['Ring 2', false]])
  assert.equal(gear[1].here, undefined)
  const skills = compareSkills(report, there)
  assert.deepEqual(skills.map(row => [row.name, row.same, row.there?.map(gem => gem.label)]), [['Lightning Arrow', false, ['Lightning Arrow 10']]])
})

test('notes wait for the right build, preserve leading blank lines and allow retry after read failure', () => {
  const saved = { ...notesState }
  const report = {}
  try {
    Object.assign(notesState, { report, build: 'a', text: '\nFirst note', saved: '\nFirst note', loading: false, failed: '' })
    assert.match(plannerNotesTab(false, report, 'a'), /<textarea[^>]+>\n\nFirst note<\/textarea>/)
    for (const id of ['a', 'b']) {
      const pending = plannerNotesTab(false, {}, id)
      assert.match(pending, /<textarea[^>]+ disabled>/)
      assert.doesNotMatch(pending, /First note/)
    }
    notesState.failed = 'Failed to load'
    const failed = plannerNotesTab(false, report, 'a')
    assert.match(failed, /planner-notes-retry/)
    assert.match(failed, /<textarea[^>]+ disabled>/)
    assert.doesNotMatch(failed, /First note/)
    notesState.failed = ''
    notesState.text = 'Unsaved change'
    assert.match(plannerNotesTab(false, {}, 'a'), /Unsaved change/)
    assert.doesNotMatch(plannerNotesTab(false, {}, 'b'), /Unsaved change/)
  } finally {
    Object.assign(notesState, saved)
  }
})

test('note colour codes split into coloured segments and escape HTML', () => {
  assert.deepEqual(noteSegments('Plan ^xB97123fire^7 done ^1red'), [
    { text: 'Plan ', colour: undefined }, { text: 'fire', colour: '#b97123' }, { text: ' done ', colour: undefined }, { text: 'red', colour: '#ff0000' }])
  assert.match(notesPreviewHtml('^xFF0000<b>'), /<span style="color:#ff0000">&lt;b&gt;<\/span>/)
  assert.match(notesPreviewHtml('   '), /Nothing written yet/)
})

test('planner commands match every search word and list their shortcuts', () => {
  const tabs = [['tree', 'Tree', 'map', 'Passive tree'], ['calculations', 'Calcs', 'pulse', 'Calculations']] as const
  const commands = plannerCommands(tabs, false)
  assert.ok(!commands.some(row => row.action === 'pob-save'))
  assert.equal(plannerCommands(tabs, true)[0].action, 'pob-save')
  assert.equal(commands.find(row => row.action === 'pob-tab:calculations')?.keys, 'Alt+2')
  assert.deepEqual(matchCommands(commands, 'calculations').map(row => row.action), ['pob-tab:calculations'])
  assert.deepEqual(matchCommands(commands, 'power report').map(row => row.action), ['planner-tree-power'])
  assert.equal(matchCommands(commands, '').length, 6)
  assert.match(commandRows(matchCommands(commands, 'shortcuts')), /data-action="planner-command:planner-shortcuts".*<kbd>\?<\/kbd>/)
  assert.match(shortcutSheetHtml(), /id="shortcut-title"/)
})

test('workbench shortlist caps at three comparable candidates, deduplicates, and ignores unidentified items', () => {
  const bootsA = parseItem(SAMPLE_ITEM)
  const bootsB = parseItem(SAMPLE_CURRENT)
  const ring1 = parseItem('Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\n+25% to Fire Resistance\n+40 to maximum Life')
  const ring2 = parseItem('Item Class: Rings\nRarity: Rare\nStorm Coil\nSapphire Ring\n--------\n+28% to Cold Resistance\n+35 to maximum Life')
  const unid = parseItem('Item Class: Boots\nRarity: Rare\nWrapped Sandals\n--------\nUnidentified')

  let list = upsertShortlist([], bootsA, 1)
  list = upsertShortlist(list, bootsA, 2) // deduplicates
  assert.equal(list.length, 1)
  list = upsertShortlist(list, unid, 3) // ignores unidentified
  assert.equal(list.length, 1)
  list = upsertShortlist(list, bootsB, 4)
  list = upsertShortlist(list, ring1, 5)
  assert.deepEqual(list.map(c => c.name), ['Bramble Pace', 'Ash Walk', 'Gale Loop'])
  // Adding a 4th evicts the oldest so at most 3 stay shortlisted
  list = upsertShortlist(list, ring2, 6)
  assert.deepEqual(list.map(c => c.name), ['Ash Walk', 'Gale Loop', 'Storm Coil'])
  list = removeShortlist(list, list[1].id)
  assert.deepEqual(list.map(c => c.name), ['Ash Walk', 'Storm Coil'])
})

test('workbench gear impact highlights pre-equip shortfalls, separates uncalculated from zero, and scopes cache by target', () => {
  const item = parseItem(SAMPLE_ITEM)
  const baseReport: PobReport = {
    ...report,
    level: 30,
    stats: { FullDPS: 0, CombinedDPS: 18, Life: 452, EnergyShield: 0, TotalEHP: 360, FireResist: 40, ColdResist: 40, LightningResist: 40, Int: 9, ReqInt: 5 },
    comparison_base: { FullDPS: 0, CombinedDPS: 18, Life: 452, EnergyShield: 0, TotalEHP: 360, FireResist: 40, ColdResist: 40, LightningResist: 40, Int: 9, ReqInt: 5 },
    replacement: { FullDPS: 0, CombinedDPS: 18, Life: 527, EnergyShield: 22, TotalEHP: 467, FireResist: 48, ColdResist: 48, LightningResist: 69, Int: 9, ReqInt: 19 },
    pre_equip_shortfalls: { Int: 10 },
  }
  const blocked = summarizeBuildGearImpact(baseReport, item)
  assert.equal(blocked.equipStatus, 'blocked')
  assert.equal(blocked.tone, 'is-danger')
  assert.match(blocked.detail, /Short 10 Intelligence before equipping/)
  assert.ok(blocked.gains.some(g => g.key === 'Life' && g.delta === 75))
  // Individual Fire, Cold, Lightning resistance metrics replace any summed elemental resist tile
  const resistMetrics = blocked.metrics.filter(m => m.kind === 'resist')
  assert.deepEqual(resistMetrics.map(m => [m.key, m.delta, m.percentagePoints]), [
    ['FireResist', 8, true],
    ['ColdResist', 8, true],
    ['LightningResist', 29, true],
  ])
  assert.equal(blocked.metrics.some(m => m.key === 'EleResTotal'), false)
  assert.equal(percentagePointLabel(1), ' percentage point')
  assert.equal(percentagePointLabel(-1), ' percentage point')
  assert.equal(percentagePointLabel(28), ' percentage points')

  // Uncalculated stats stay marked unavailable rather than becoming 0
  const partialReport: PobReport = {
    ...baseReport,
    pre_equip_shortfalls: {},
    comparison_base: { Life: 452, EnergyShield: 0, TotalEHP: 360 },
    replacement: { Life: 452, EnergyShield: 0, TotalEHP: 420 },
  }
  const partial = summarizeBuildGearImpact(partialReport, { requirements: {} })
  assert.equal(partial.equipStatus, 'ready')
  assert.equal(partial.tone, 'is-good')
  assert.equal(partial.metrics[0].available, false) // DPS not present -> unavailable, not 0
  assert.equal(partial.metrics[2].available, true)
  assert.equal(partial.metrics[2].delta, 0) // real zero delta

  // Cache scoping distinguishes slot, source, and revision
  workbenchBuild.results.clear()
  const keyRing1 = comparisonTargetKey({ itemRaw: item.raw, buildId: v2, source: 'draft', slot: 'Ring 1', revision: 'rev1', loadout: 'Default' })
  storePreviewResult({
    key: keyRing1, itemRaw: item.raw, buildId: v2, sourceRequested: 'draft', sourceUsed: 'draft',
    hasDraft: true, sameAsSaved: false, slot: 'Ring 1', revision: 'rev1', loadout: 'Default', report: baseReport,
  })
  assert.ok(matchingCachedResult({ itemRaw: item.raw, buildId: v2, source: 'draft', slot: 'Ring 1', revision: 'rev1', loadout: 'Default' }))
  assert.equal(matchingCachedResult({ itemRaw: item.raw, buildId: v2, source: 'draft', slot: 'Ring 2', revision: 'rev1', loadout: 'Default' }), undefined)
  assert.equal(matchingCachedResult({ itemRaw: item.raw, buildId: v2, source: 'saved', slot: 'Ring 1', revision: 'rev1', loadout: 'Default' }), undefined)
  assert.equal(matchingCachedResult({ itemRaw: item.raw, buildId: v2, source: 'draft', slot: 'Ring 1', revision: 'rev2', loadout: 'Default' }), undefined)
  assert.equal(shortlistBadge(matchingCachedResult({ itemRaw: item.raw, buildId: v2, source: 'draft', slot: 'Ring 1', revision: 'rev1', loadout: 'Default' }), item).text, 'Short 10 Int')
})

test('workbench preview runner discards stale in-flight answers when target changes mid-flight', async () => {
  workbenchBuild.busy = false
  workbenchBuild.queued = undefined
  workbenchBuild.error = ''
  const seen: string[] = []
  let releaseFirst!: () => void
  const firstGate = new Promise<void>(resolve => { releaseFirst = resolve })

  const p1 = runWorkbenchPreview('slot:Ring 1', async serial => {
    await firstGate
    if (serial === workbenchBuild.serial) seen.push('Ring 1')
  }, () => {})

  // While Ring 1 is still in flight, switch to Ring 2
  void runWorkbenchPreview('slot:Ring 2', async serial => {
    if (serial === workbenchBuild.serial) seen.push('Ring 2')
  }, () => {})

  releaseFirst()
  await p1
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.deepEqual(seen, ['Ring 2'])
  assert.equal(workbenchBuild.busy, false)
})

test('compare orientation keeps draft vs last save and external build directions explicit and consistent', () => {
  const saved: PobReport = {
    ...report,
    level: 30,
    stats: { FullDPS: 17.5, CombinedDPS: 17.5, Life: 452, TotalEHP: 360, FireResist: -26 },
    equipment: [{ slot: 'Boots', name: 'Ash Walk', base: 'Wrapped Sandals', rarity: 'RARE', corrupted: false, text: SAMPLE_CURRENT }],
    slots: ['Boots'],
  }
  const draft: PobReport = {
    ...report,
    level: 35,
    stats: { FullDPS: 21.0, CombinedDPS: 21.0, Life: 527, TotalEHP: 467, FireResist: -18 },
    equipment: [{ slot: 'Boots', name: 'Bramble Pace', base: 'Wrapped Sandals', rarity: 'RARE', corrupted: false, text: SAMPLE_ITEM }],
    slots: ['Boots'],
  }

  // Self-history: Left = Last save, Right = Current draft -> positive delta means gained in draft
  const hist = resolveComparisonOrientation({
    current: draft, currentName: 'Lightning Ranger', currentDirty: true,
    other: saved, otherName: 'Last save', kind: 'last-save',
  })
  assert.equal(hist.isHistoryCompare, true)
  assert.equal(hist.leftLabel, 'Lightning Ranger (Last save)')
  assert.equal(hist.rightLabel, 'Lightning Ranger (Current draft)')
  const histStats = compareStatRows(hist.left.stats, hist.right.stats)
  assert.equal(histStats.find(r => r.key === 'FireResist')?.percentagePoints, true)
  const histSummary = summarizeComparison(histStats, comparePassives(hist.left, hist.right), compareGear(hist.left, hist.right), compareSkills(hist.left, hist.right))
  const lifeDelta = histSummary.headlineStats.find(r => r.key === 'Life')
  assert.equal(lifeDelta?.delta, 75)
  assert.equal(lifeDelta?.better, true)
  assert.deepEqual(histSummary.changedGearSlots, ['Boots'])
  // Deduplicates CombinedDPS when FullDPS is already in headline stats
  assert.ok(histSummary.headlineStats.some(r => r.key === 'FullDPS'))
  assert.ok(!histSummary.headlineStats.some(r => r.key === 'CombinedDPS'))

  // External build: Left = Current build, Right = Compared build -> positive delta means higher in compared build
  const ext = resolveComparisonOrientation({
    current: draft, currentName: 'Lightning Ranger', currentDirty: true,
    other: saved, otherName: 'Witch', kind: 'saved-build',
  })
  assert.equal(ext.isHistoryCompare, false)
  assert.equal(ext.leftLabel, 'Lightning Ranger (Current draft)')
  assert.equal(ext.rightLabel, 'Witch')
  const extStats = compareStatRows(ext.left.stats, ext.right.stats)
  assert.equal(extStats.find(r => r.key === 'Life')?.delta, -75)
  assert.equal(extStats.find(r => r.key === 'Life')?.better, false)

  // PoB2 SaveDB metadata normalization should not cause false gear diffs on unchanged items
  const beforeSave = {
    ...report,
    slots: ['Weapon 1'],
    equipment: [{ slot: 'Weapon 1', name: 'Storm String', base: 'Recurve Bow', rarity: 'Rare', corrupted: false,
      text: 'Rarity: Rare\nStorm String\nRecurve Bow\nItem Level: 24\n25% increased Physical Damage' }],
  }
  const afterSave = {
    ...report,
    slots: ['Weapon 1'],
    equipment: [{ slot: 'Weapon 1', name: 'Storm String', base: 'Recurve Bow', rarity: 'RARE', corrupted: false,
      text: 'Rarity: RARE\nStorm String\nRecurve Bow\nUnique ID: abc123\nQuality: 0\nLevelReq: 20\nItem Level: 24\nImplicits: 0\n25% increased Physical Damage' }],
  }
  assert.equal(compareGear(beforeSave, afterSave)[0].same, true)
})

test('Try in Planner draft confirmation names actual current draft item and loadout even when previewed against Last save', () => {
  const candidate = parseItem(SAMPLE_ITEM)
  const confirm = buildDraftApplyConfirm({
    item: candidate,
    buildName: 'Lightning Ranger',
    slot: 'Boots',
    draftReport: {
      loadout: 'Bossing',
      equipment: [{ slot: 'Boots', name: 'Storm Stride', base: 'Rawhide Boots', rarity: 'Rare', corrupted: false }],
    },
    previewSource: 'saved',
    hasDraft: true,
  })
  assert.match(confirm.title, /Bramble Pace/)
  assert.match(confirm.title, /Lightning Ranger/)
  assert.match(confirm.detail, /Replaces Storm Stride in Boots in Lightning Ranger’s current draft \(Loadout: Bossing\)/)
  assert.match(confirm.detail, /preview compared against Last save/i)
  assert.match(confirm.detail, /one undoable edit/i)

  const emptySlot = buildDraftApplyConfirm({
    item: candidate,
    buildName: 'Lightning Ranger',
    slot: 'Boots',
    draftReport: {
      character: { loadout: 'Default' },
      equipment: [],
    },
    previewSource: 'draft',
    hasDraft: false,
  })
  assert.match(emptySlot.detail, /Equips into the empty Boots in Lightning Ranger’s current draft \(Loadout: Default\)/)
})

test('upgrade goal persistence, trade query builder, budget fit, and linked craft base/unpriced accounting', () => {
  const goal: UpgradeGoal = {
    id: 'goal-boots-1',
    buildId: v2,
    buildName: 'Lightning Ranger',
    loadout: 'Bossing',
    slot: 'Boots',
    league: 'Standard',
    budgetAmount: 30,
    budgetCurrency: 'Exalted Orb',
    requirements: [
      { key: 'ColdResist', min: 25 },
      { key: 'MovementSpeed', min: 20 },
    ],
    craftBudgetId: 'craft-linked-1',
    updatedAt: 1700000000000,
  }
  const encoded = JSON.stringify(upsertUpgradeGoal([], goal))
  const decoded = decodeUpgradeGoals(encoded)
  assert.equal(decoded.length, 1)
  assert.equal(findUpgradeGoal(decoded, v2, 'Bossing', 'Boots')?.budgetAmount, 30)
  assert.equal(findUpgradeGoal(decoded, v2, 'Default', 'Boots'), undefined)

  // Official PoE2 trade query builder reuses slot category, stat minimums, and max price
  const trade = buildUpgradeGoalTradeSearch(goal)
  assert.ok(trade.url.startsWith('https://www.pathofexile.com/trade2/search/poe2/Standard?q='))
  const q = trade.query.query as Record<string, unknown>
  assert.deepEqual((q.filters as Record<string, unknown>).trade_filters, { filters: { price: { max: 30, option: 'exalted' } } })
  assert.equal(((q.stats as { filters: unknown[] }[])[0].filters).length, 2)

  // Budget fit: within, over, unpriced, and unknown conversion
  assert.equal(evaluateBudgetFit({ amount: 24, currency: 'Exalted Orb' }, goal).status, 'within')
  assert.equal(evaluateBudgetFit({ amount: 38, currency: 'Exalted Orb' }, goal).status, 'over')
  assert.equal(evaluateBudgetFit(undefined, goal).status, 'unpriced')
  assert.equal(evaluateBudgetFit({ amount: 1, currency: 'Divine Orb' }, goal, undefined).status, 'unknown')

  // Goal requirement checks against parsed item
  const sampleChecks = evaluateGoalRequirements(parseItem(SAMPLE_ITEM), goal)
  assert.equal(sampleChecks.find(r => r.key === 'MovementSpeed')?.met, true)
  assert.equal(sampleChecks.find(r => r.key === 'ColdResist')?.met, false)

  // Linked craft budget preserves baseCost + link and separates unpriced materials from zero
  const lib = decodeCraftLibrary(JSON.stringify({
    activeId: 'craft-linked-1',
    budgets: [
      { id: 'existing', name: 'Old Bow Craft', league: 'Standard', currency: 'Exalted Orb', attempts: 2, materials: [{ name: 'Exalted Orb', count: 1 }] },
      {
        id: 'craft-linked-1',
        name: 'Boots · Rawhide Boots',
        league: 'Standard',
        currency: 'Exalted Orb',
        attempts: 5,
        baseCost: { amount: 4, currency: 'Exalted Orb' },
        materials: [
          { name: 'Exalted Orb', count: 2 },
          { name: 'Greater Essence of Ice', count: 1 },
        ],
        link: { goalId: 'goal-boots-1', buildId: v2, buildName: 'Lightning Ranger', loadout: 'Bossing', slot: 'Boots', itemBase: 'Rawhide Boots', itemLevel: 36, targetMods: ['Cold Res ≥ 25%'] },
      },
    ],
  }))
  assert.equal(lib.budgets.length, 2)
  const linked = lib.budgets[1]
  assert.equal(linked.link?.itemBase, 'Rawhide Boots')
  assert.equal(linked.link?.itemLevel, 36)
  const totals = evaluateCraftBudget(linked, undefined)
  assert.equal(totals.baseKnown, 4)
  assert.equal(totals.perAttempt, 2)
  assert.equal(totals.total, 14) // 4 base + 5 * 2 Exalted
  assert.deepEqual(totals.unpricedMaterials, ['Greater Essence of Ice'])
  assert.equal(totals.incomplete, 1)
  assert.equal(totals.allUnavailable, false)
})

test('upgrade goal distinguishes item filters from post-equip build targets and persists saved candidates', () => {
  const frostwardRaw = [
    'Item Class: Boots',
    'Rarity: Rare',
    'Frostward Stride',
    'Rawhide Boots',
    '--------',
    'Evasion Rating: 66',
    '--------',
    'Requirements:',
    'Level: 18',
    'Dex: 14',
    '--------',
    'Item Level: 36',
    '--------',
    '25% increased Movement Speed',
    '+64 to maximum Life',
    '+32% to Cold Resistance',
    '+14% to Fire Resistance',
  ].join('\n')

  let goal: UpgradeGoal = {
    id: 'goal-boots-2',
    buildId: v2,
    buildName: 'Lightning Ranger',
    loadout: 'Default',
    slot: 'Boots',
    league: 'Forbidden Rites',
    budgetAmount: 30,
    budgetCurrency: 'Exalted Orb',
    requirements: [{ key: 'ColdResist', min: 25 }],
    buildTargets: [
      { key: 'ColdResist', min: 25 },
      { key: 'MovementSpeed', min: 20 },
    ],
    updatedAt: 1700000000000,
  }

  // Trade search uses ONLY item filters (requirements), not build targets.
  const trade = buildUpgradeGoalTradeSearch(goal)
  const q = trade.query.query as Record<string, unknown>
  assert.equal(((q.stats as { filters: unknown[] }[])[0].filters).length, 1)

  // Item meets +25% Cold Res item filter (+32% >= +25%)
  const itemChecks = evaluateGoalRequirements(parseItem(frostwardRaw), goal)
  assert.equal(itemChecks[0].actual, 32)
  assert.equal(itemChecks[0].met, true)

  // Resulting PoB2 build reaches 4% Cold Res (misses 25% build target); MovementSpeed is unavailable (unknown)
  const buildChecks = evaluateBuildTargets({ replacement: { ColdResist: 4, FireResist: -12 } }, goal)
  assert.equal(buildChecks[0].key, 'ColdResist')
  assert.equal(buildChecks[0].actual, 4)
  assert.equal(buildChecks[0].status, 'missed')
  assert.equal(buildChecks[1].key, 'MovementSpeed')
  assert.equal(buildChecks[1].status, 'unknown')

  // Uncalculated report marks all build targets unknown
  const uncalculated = evaluateBuildTargets(undefined, goal)
  assert.ok(uncalculated.every(row => row.status === 'unknown'))

  // Explicit candidate saving with recorded asking price, currency, league, and timestamp
  const recordedAt = 1765000000000
  goal = saveCandidateToGoal(goal, {
    id: 'cand-frostward',
    raw: frostwardRaw,
    name: 'Frostward Stride',
    base: 'Rawhide Boots',
    rarity: 'Rare',
    itemClass: 'Boots',
    askingPrice: { amount: 24, currency: 'Exalted Orb', league: 'Forbidden Rites', recordedAt },
    savedAt: recordedAt,
  })
  const decoded = decodeUpgradeGoals(JSON.stringify([goal]))
  assert.equal(decoded[0].savedCandidates?.length, 1)
  assert.equal(decoded[0].savedCandidates?.[0].askingPrice?.amount, 24)
  assert.equal(decoded[0].savedCandidates?.[0].askingPrice?.league, 'Forbidden Rites')
  assert.equal(decoded[0].savedCandidates?.[0].askingPrice?.recordedAt, recordedAt)
  assert.match(formatRecordedPriceMeta(decoded[0].savedCandidates?.[0].askingPrice), /Recorded asking price · Forbidden Rites/)

  // Updating recorded price and removing candidate
  const repriced = updateSavedCandidatePrice(decoded[0], 'cand-frostward', { amount: 22, currency: 'Exalted Orb', league: 'Forbidden Rites', recordedAt: recordedAt + 60000 })
  assert.equal(repriced.savedCandidates?.[0].askingPrice?.amount, 22)
  const removed = removeCandidateFromGoal(repriced, 'cand-frostward')
  assert.equal(removed.savedCandidates, undefined)
})

test('backup round-trip preserves upgrade goals, saved candidates, recorded prices, craft links, v1 compatibility, and goal reconnection', () => {
  const recordedAt = 1765000123000
  const goal: UpgradeGoal = {
    id: 'goal-backup-1',
    buildId: v2,
    buildName: 'Lightning Ranger',
    loadout: 'Default',
    slot: 'Boots',
    league: 'Forbidden Rites',
    budgetAmount: 30,
    budgetCurrency: 'Exalted Orb',
    requirements: [{ key: 'ColdResist', min: 25 }],
    buildTargets: [{ key: 'ColdResist', min: 25 }],
    savedCandidates: [{
      id: 'cand-1',
      raw: SAMPLE_ITEM,
      name: 'Bramble Pace',
      base: 'Rawhide Boots',
      rarity: 'Rare',
      itemClass: 'Boots',
      askingPrice: { amount: 24, currency: 'Exalted Orb', league: 'Forbidden Rites', recordedAt },
      savedAt: recordedAt,
    }],
    craftBudgetId: 'craft-link-1',
    updatedAt: recordedAt,
  }
  const craftLib = decodeCraftLibrary(JSON.stringify({
    activeId: 'craft-link-1',
    budgets: [{
      id: 'craft-link-1',
      name: 'Boots · Rawhide Boots',
      league: 'Forbidden Rites',
      currency: 'Exalted Orb',
      attempts: 5,
      baseCost: { amount: 4, currency: 'Exalted Orb' },
      materials: [{ name: 'Exalted Orb', count: 2 }],
      link: { goalId: 'goal-backup-1', buildId: v2, buildName: 'Lightning Ranger', loadout: 'Default', slot: 'Boots', itemBase: 'Rawhide Boots', itemLevel: 36 },
    }],
  }))

  const encoded = encodeBackup({
    state: decodeState(null),
    intelligence: decodePreferences(null),
    craftLibrary: craftLib,
    exchangeWatch: [],
    recentItems: [],
    upgradeGoals: [goal],
  })
  const decoded = decodeBackup(encoded)
  assert.equal(decoded.version, 2)
  assert.equal(decoded.upgradeGoals.length, 1)
  assert.equal(decoded.upgradeGoals[0].savedCandidates?.[0].askingPrice?.amount, 24)
  assert.equal(decoded.upgradeGoals[0].savedCandidates?.[0].askingPrice?.league, 'Forbidden Rites')
  assert.equal(decoded.upgradeGoals[0].savedCandidates?.[0].askingPrice?.recordedAt, recordedAt)
  assert.equal(decoded.upgradeGoals[0].craftBudgetId, 'craft-link-1')
  assert.equal(decoded.craftLibrary.budgets[0].link?.goalId, 'goal-backup-1')

  // Older v1 backups without upgradeGoals (or with legacy filterConfig) remain readable
  const v1Raw = JSON.stringify({
    version: 1,
    exportedAt: '2026-10-01T00:00:00.000Z',
    state: decodeState(null),
    intelligence: decodePreferences(null),
    craftLibrary: craftLib,
    filterConfig: { preset: 'strict', bases: ['Dualstring Bow'] },
    exchangeWatch: [],
    recentItems: [],
  })
  const decodedV1 = decodeBackup(v1Raw)
  assert.equal(decodedV1.version, 1)
  assert.deepEqual(decodedV1.upgradeGoals, [])

  // Missing Planner build detection and reconnection to a reimported local build ID + new loadout
  const newBuildId = 'fedcba9876543210fedcba9876543210'
  const orphaned = findOrphanedGoals(decoded.upgradeGoals, new Set([newBuildId]))
  assert.equal(orphaned.length, 1)
  const reconnected = reconnectUpgradeGoal(decoded.upgradeGoals, decoded.craftLibrary.budgets, 'goal-backup-1', {
    buildId: newBuildId,
    buildName: 'Lightning Ranger (Reimported)',
    loadout: 'Bossing',
  })
  assert.equal(findOrphanedGoals(reconnected.goals, new Set([newBuildId])).length, 0)
  assert.equal(reconnected.goals[0].buildId, newBuildId)
  assert.equal(reconnected.goals[0].loadout, 'Bossing')
  assert.equal(reconnected.goals[0].savedCandidates?.[0].askingPrice?.amount, 24)
  assert.equal(reconnected.craftBudgets[0].link?.buildId, newBuildId)
  assert.equal(reconnected.craftBudgets[0].link?.buildName, 'Lightning Ranger (Reimported)')
  assert.equal(reconnected.craftBudgets[0].link?.loadout, 'Bossing')
})

test('economy lookup category groups lead with Currency and Conquerors and core currencies are ordered first', () => {
  const groups = economyCategoryGroups()
  assert.equal(groups[0].name, 'Currency')
  assert.equal(groups[1].name, 'Conquerors')
  assert.equal(groups[1].iconItem, 'Sanguar Resin')
  assert.ok(groups[1].items.length > 0)
  assert.ok(groups.some(g => g.name === 'Ritual' && g.items.length > 0))
  assert.ok(groups.some(g => g.name === 'Breach' && g.items.length > 0))
  assert.ok(groups.some(g => g.name === 'Abyss' && g.items.length > 0))

  const core = economyCategoryItems('Currency', undefined, [], '', 'Exalted Orb')
  assert.equal(core[0].name, 'Divine Orb')
  assert.equal(core[1].name, 'Exalted Orb')
  assert.equal(core[2].name, 'Chaos Orb')

  const ritual = economyCategoryItems('Ritual', undefined, [], '', 'Exalted Orb')
  assert.equal(ritual.length, groups.find(g => g.name === 'Ritual')!.items.length)
})

test('gear visuals resolve equipment and jewellery kinds and skill group filters match gems and weapon sets', () => {
  assert.equal(resolveGearVisualKind({ type: 'Bow', base: 'Recurve Bow', name: 'Storm String' }, 'Weapon 1'), 'bow')
  assert.equal(resolveGearVisualKind({ type: 'Amulet', base: 'Amber Amulet', name: 'Solar Pendant' }, 'Amulet'), 'amulet')
  assert.equal(resolveGearVisualKind({ type: 'Ring', base: 'Sapphire Ring', name: 'Frost Band' }, 'Ring 1'), 'ring')
  assert.equal(resolveGearVisualKind({ type: 'Belt', base: 'Rawhide Belt', name: 'Iron Clasp' }, 'Belt'), 'belt')
  assert.equal(resolveGearVisualKind(undefined, 'Flask 2'), 'flask-mana')
  assert.equal(resolveGearVisualKind(undefined, 'Charm 1'), 'charm')

  const groups = [
    { id: 1, name: 'Lightning Arrow', active: true, enabled: true, full_dps: true, editable: true, slot: 'Weapon 1' },
    { id: 2, name: 'Herald of Thunder', active: false, enabled: true, full_dps: false, editable: true, slot: '' },
    { id: 3, name: 'Blink', active: false, enabled: false, full_dps: false, editable: true, slot: 'Weapon 1 Swap' },
  ]
  const gems = [
    { group: 1, index: 1, name: 'Lightning Arrow', level: 20, quality: 20, enabled: true, support: false },
    { group: 1, index: 2, name: 'Martial Tempo', level: 20, quality: 0, enabled: true, support: true },
    { group: 2, index: 1, name: 'Herald of Thunder', level: 15, quality: 0, enabled: true, support: false },
  ]
  assert.equal(filterSkillGroups(groups, gems, 'enabled', '').length, 2)
  assert.equal(filterSkillGroups(groups, gems, 'dps', '').map(g => g.id).join(','), '1')
  assert.equal(filterSkillGroups(groups, gems, 'set2', '').map(g => g.id).join(','), '2,3')
  assert.equal(filterSkillGroups(groups, gems, 'all', 'martial').map(g => g.id).join(','), '1')
})

test('gear swap preview and compare respect lower-is-better polarity, greyscale cues, and unavailable vs zero', () => {
  const rows = compareStatRows(
    { Life: 100, ManaCost: 24, EnergyShield: 0 },
    { Life: 140, ManaCost: 18, ColdResist: -20 },
  )
  const manaCost = rows.find(r => r.key === 'ManaCost')!
  assert.equal(manaCost.delta, -6)
  assert.equal(manaCost.better, true)
  const es = rows.find(r => r.key === 'EnergyShield')!
  assert.equal(es.here, 0)
  assert.equal(es.there, undefined)

  const fakeReport = {
    stats: { Life: 100, ManaCost: 24, ColdResist: -28, EnergyShield: 0 },
    item_slots: [], items: [], settings: [], skill_groups: [], weapon_set: 1,
  } as unknown as Parameters<typeof swapSummary>[0]
  itemsState.selected = 7
  itemsCache.swap = {
    report: fakeReport,
    id: 7,
    slot: 'Boots',
    preview: {
      comparison_base: { Life: 100, ManaCost: 24, ColdResist: -28, EnergyShield: 0 },
      stats: { Life: 172, ManaCost: 19, ColdResist: -50 },
    } as unknown as NonNullable<typeof itemsCache.swap>['preview'],
  }
  const html = swapSummary(fakeReport)
  assert.match(html, /<span aria-hidden="true">◆ <\/span>Trade-off/)
  assert.match(html, /Read-only preview/)
  assert.match(html, /<span aria-hidden="true">▲ <\/span>\+72<span class="sr-only">, better<\/span>/)
  assert.match(html, /<span aria-hidden="true">▲ <\/span>−5<span class="sr-only">, better<\/span>/)
  assert.match(html, /<span aria-hidden="true">▼ <\/span>−22<span aria-hidden="true"> pp<\/span><span class="sr-only"> percentage points<\/span><span class="sr-only">, worse<\/span>/)
  assert.match(html, /Unavailable/)
  itemsCache.swap = undefined
})

test('describePassiveAction reports exact 1-point, multi-point, refund, over-budget, and unchosen-ascendancy copy', () => {
  const single = describePassiveAction({
    name: 'Projectile Damage', allocated: false, reachable: true, otherAsc: false, editable: true,
    pathPoints: 1, usedPoints: 0, availablePoints: 53,
  })
  assert.equal(single.actionLabel, 'Allocate passive · 1 point')
  assert.equal(single.ariaLabel, 'Allocate Projectile Damage · 1 point')
  assert.equal(single.previewHeading, 'Projected build change (this passive)')
  assert.equal(single.overBudget, false)

  const multi = describePassiveAction({
    name: 'Careful Aim', allocated: false, reachable: true, otherAsc: false, editable: true,
    pathPoints: 9, usedPoints: 0, availablePoints: 53,
  })
  assert.equal(multi.actionLabel, 'Allocate path · 9 points')
  assert.equal(multi.ariaLabel, 'Allocate path to Careful Aim · 9 points')
  assert.equal(multi.previewHeading, 'Projected build change (full 9-point path)')
  assert.match(multi.budgetNote, /9 of 53 points used \(44 remaining\)/)

  const over = describePassiveAction({
    name: 'Careful Aim', allocated: false, reachable: true, otherAsc: false, editable: true,
    pathPoints: 9, usedPoints: 0, availablePoints: 4,
  })
  assert.equal(over.overBudget, true)
  assert.match(over.budgetNote, /Exceeds budget by 5 points \(9 of 4 points used/)

  const leafRefund = describePassiveAction({
    name: 'Careful Aim', allocated: true, reachable: false, otherAsc: false, editable: true,
    pathPoints: 1, usedPoints: 9, availablePoints: 53,
  })
  assert.equal(leafRefund.actionLabel, 'Refund passive · 1 point')
  assert.match(leafRefund.budgetNote, /8 of 53 points used \(45 remaining\)/)

  const branchRefund = describePassiveAction({
    name: 'Projectile Damage', allocated: true, reachable: false, otherAsc: false, editable: true,
    pathPoints: 4, usedPoints: 9, availablePoints: 53,
  })
  assert.equal(branchRefund.actionLabel, 'Refund branch · 4 points')
  assert.match(branchRefund.ariaLabel, /3 dependents · 4 points/)

  const unchosenAsc = describePassiveAction({
    name: 'Endless Munitions', ascendancy: 'Deadeye', allocated: false, reachable: false, otherAsc: true, editable: true,
    usedPoints: 0, availablePoints: 53,
  })
  assert.equal(unchosenAsc.eligible, false)
  assert.equal(unchosenAsc.actionLabel, 'Cannot allocate · requires Deadeye')
})

test('sync helpers detect import formats, format sources, and expose linked commands', () => {
  assert.equal(detectImportFormat('https://pobb.in/abc_123'), 'pobb_in')
  assert.equal(detectImportFormat('{"character":{"class":"Deadeye","level":85}}'), 'ggg_json')
  assert.equal(detectImportFormat('{"class":"Witch","equipment":[]}'), 'ggg_json')
  assert.equal(detectImportFormat('<PathOfBuilding2><Build level="80"/></PathOfBuilding2>'), 'xml')
  assert.equal(detectImportFormat('eNrtWltv2zYUfc-vEDDo1Y4U2zJsdV0K'), 'share_code')
  assert.equal(detectImportFormat(''), '')
  assert.equal(detectImportFormat('{"unrelated":123}'), '')

  assert.equal(importFormatLabel('ggg_json'), 'Detected: GGG Character JSON')
  assert.equal(importFormatLabel('pobb_in'), 'Detected: pobb.in link')
  assert.equal(importFormatLabel('xml'), 'Detected: PoB2 XML')
  assert.equal(importFormatLabel('share_code'), 'Detected: PoB2 share code')
  assert.equal(importFormatLabel(''), '')

  assert.equal(sourceLabel(undefined), '')
  assert.equal(sourceLabel({ kind: 'ggg_account', character: 'WindyExile', league: 'Standard' }), 'GGG Account · WindyExile (Standard)')
  assert.equal(sourceLabel({ kind: 'pob_file', path: 'C:\\Users\\test\\Builds\\Starter.xml', origin: 'bundled' }), 'Bundled PoB2 · Starter')
  assert.equal(sourceLabel({ kind: 'pob_file', path: 'C:\\Users\\test\\Builds\\Alt.xml', origin: 'standalone' }), 'PoB2 · Alt')
  assert.equal(sourceLabel({ kind: 'pobb_in', url: 'https://pobb.in/xyz999' }), 'pobb.in · xyz999')

  assert.equal(formatSyncTime(undefined), '')
  assert.ok(formatSyncTime(1733500000000).length > 0)

  const sampleTabs = [['overview', 'Overview', 'home', 'Overview']] as const
  const unlinked = plannerCommands(sampleTabs, false, false)
  assert.ok(unlinked.some(cmd => cmd.action === 'pob-library:import' && cmd.label.includes('Sync')))
  assert.ok(!unlinked.some(cmd => cmd.action === 'pob-resync'))

  const linked = plannerCommands(sampleTabs, true, true)
  assert.ok(linked.some(cmd => cmd.action === 'pob-resync'))
  assert.ok(linked.some(cmd => cmd.action === 'pob-save'))
})

test('pobDiagnostics surfaces Spirit over-reservation, low accuracy, unspent points, and sorts urgent issues first', () => {
  const sampleReport: PlannerReport = {
    ...report,
    ascendancy: 'Deadeye',
    stats: {
      ...report.stats,
      Str: 40, ReqStr: 55,
      FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 0,
      SpiritUnreserved: -15,
    },
    calculations: { HitChance: 76, FireResistMax: 75, ColdResistMax: 75, LightningResistMax: 75 },
    slots: ['Weapon 1', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt'],
    equipment: ['Weapon 1', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
      .map((slot, i) => ({ slot, id: i + 1, name: 'Test', base: 'Test', rarity: 'Rare', corrupted: false })),
    points: { ...report.points, used: 10, available: 16, ascendancy: 4, ascendancy_max: 8 },
  }
  const issues = pobDiagnostics(sampleReport)
  assert.equal(issues[0].tone, 'is-danger')
  assert.ok(issues.some(i => i.title.includes('Spirit over-reserved') && i.action?.tab === 'skills'))
  assert.ok(issues.some(i => i.title.includes('Low hit chance (76%)') && i.action?.tab === 'tree'))
  assert.ok(issues.some(i => i.title.includes('6 passive points') && i.title.includes('4 ascendancy points') && i.action?.tab === 'tree'))

  const healthy: PlannerReport = {
    ...sampleReport,
    stats: { ...sampleReport.stats, Str: 60, ReqStr: 55, SpiritUnreserved: 30 },
    calculations: { HitChance: 96, FireResistMax: 75, ColdResistMax: 75, LightningResistMax: 75 },
    points: { ...report.points, used: 16, available: 16, ascendancy: 8, ascendancy_max: 8 },
  }
  assert.deepEqual(pobDiagnostics(healthy), [])
})

test('real PoE2 artwork resolves item bases, uniques, active/support gems, and fallback markup cleanly', () => {
  assert.equal(lookupItemSprite({ base: 'Dualstring Bow', rarity: 'Rare' })?.atlas, 'tall')
  assert.equal(lookupItemSprite({ base: 'Wrapped Sandals', rarity: 'Rare' })?.atlas, 'sq')
  assert.equal(lookupItemSprite({ base: 'Heavy Belt', rarity: 'Rare' })?.atlas, 'wide')
  assert.equal(lookupItemSprite({ base: 'Ultimate Life Flask', rarity: 'Magic' })?.atlas, 'tall')
  assert.equal(lookupItemSprite({ base: 'Thawing Charm', rarity: 'Magic' })?.atlas, 'sq')
  assert.equal(lookupItemSprite({ name: 'Astramentis', base: 'Stellar Amulet', rarity: 'Unique' })?.atlas, 'sq')
  assert.equal(lookupItemSprite({ name: 'Headhunter', base: 'Heavy Belt', rarity: 'Unique' })?.atlas, 'wide')
  assert.equal(lookupItemSprite({ base: 'Exceptional Dualstring Bow', rarity: 'Rare' })?.atlas, 'tall')
  assert.equal(lookupItemSprite({ base: 'Waystone', rarity: 'Normal' })?.atlas, 'sq')

  assert.ok(lookupGemSprite('Lightning Arrow'))
  assert.ok(lookupGemSprite('Arc'))
  assert.ok(lookupGemSprite('Herald of Thunder'))
  assert.ok(lookupGemSprite('Elemental Focus'))
  assert.ok(lookupGemSprite('Elemental Focus Support'))
  assert.ok(lookupGemSprite('Brutality'))
  assert.ok(lookupGemSprite('Brutality II'))

  const bowHtml = gearVisual({ type: 'Bow', base: 'Dualstring Bow', name: 'Storm Song', rarity: 'Rare', corrupted: true }, 'Weapon 1', 'doll')
  assert.match(bowHtml, /has-poe2-art art-tall/)
  assert.match(bowHtml, /poe2-art-tall/)
  assert.match(bowHtml, /poe2-fallback-svg/)
  assert.match(bowHtml, /is-corrupted/)

  const emptyHtml = gearVisual(undefined, 'Helmet', 'doll')
  assert.doesNotMatch(emptyHtml, /has-poe2-art/)
  assert.match(emptyHtml, /rarity-empty/)

  const gemHtml = gemVisual('Lightning Arrow', false, 'md')
  assert.match(gemHtml, /has-poe2-art/)
  assert.match(gemHtml, /poe2-art-gem/)
  assert.match(gemHtml, /poe2-fallback-svg/)
})

test('overhauled Gear helpers compute readiness, open affixes, craft types, unique categories, and Stash filters', () => {

  const sampleItems = [
    { id: 10, name: 'Gale Crown', base: 'Visored Helm', rarity: 'RARE', type: 'Helmet', slots: ['Helmet'], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
    { id: 20, name: 'Storm Song', base: 'Dualstring Bow', rarity: 'RARE', type: 'Bow', slots: ['Weapon 1'], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
    { id: 30, name: 'Spare Quiver', base: 'Primed Quiver', rarity: 'RARE', type: 'Quiver', slots: [], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
  ]
  const gearReport = {
    ...report,
    weapon_set: 1,
    stats: { ...report.stats, FireResist: 85, FireResistOverCap: 10, ColdResist: 65, LightningResist: 30, ChaosResist: -20, Str: 40, ReqStr: 55, Dex: 100, ReqDex: 80, Int: 60, ReqInt: 60 },
    calculations: { FireResistMax: 75, ColdResistMax: 75, LightningResistMax: 75, ChaosResistMax: 75 },
    items: sampleItems,
    item_slots: [
      { name: 'Weapon 1', label: 'Weapon 1', item: 20 },
      { name: 'Weapon 2', label: 'Weapon 2' },
      { name: 'Helmet', label: 'Helmet', item: 10 },
      { name: 'Body Armour', label: 'Body Armour' },
      { name: 'Belt', label: 'Belt' },
    ],
    jewels: [],
    toggles: [],
  } as unknown as PlannerReport

  assert.equal(defaultSelectedItemId(gearReport), 20)
  const ready = summarizeGearReadiness(gearReport)
  assert.equal(ready.equippedCore, 2)
  assert.equal(ready.totalCore, 5)
  assert.deepEqual(ready.emptyCoreSlots, ['Weapon 2', 'Body Armour', 'Belt'])
  assert.equal(ready.resists.find(r => r.key === 'FireResist')?.status, 'capped')
  assert.equal(ready.resists.find(r => r.key === 'ColdResist')?.status, 'close')
  assert.equal(ready.resists.find(r => r.key === 'LightningResist')?.status, 'low')
  assert.deepEqual(ready.attrShortfalls.map(a => a.label + ':' + a.missing), ['Str:15'])

  const counts = affixCounts({
    rarity: 'RARE',
    lines: [
      { kind: 'implicit', text: '+20 to Spirit' },
      { kind: 'explicit', text: '+80 Life', tier: { type: 'P', tier: 1, of: 8 } },
      { kind: 'explicit', text: '+40 Fire Res', tier: { type: 'S', tier: 2, of: 8 } },
      { kind: 'explicit', text: '+30 Cold Res', tier: { type: 'S', tier: 3, of: 8 } },
    ],
  })
  assert.deepEqual(counts, { prefixes: 1, suffixes: 2, maxPrefix: 3, maxSuffix: 3, openPrefix: 2, openSuffix: 1 })

  assert.equal(defaultCraftTypeForSlot('Ring 2', [{ type: 'Helmet', bases: [] }, { type: 'Ring', bases: [] }]), 'Ring')
  assert.equal(defaultCraftTypeForSlot('Weapon 2', [{ type: 'Shield', bases: [] }, { type: 'Quiver', bases: [] }]), 'Quiver')

  assert.deepEqual(stashRows(sampleItems as PlannerItem[], 'fits', 'name', '', 'Helmet').map(i => i.id), [10])
  assert.deepEqual(stashRows(sampleItems as PlannerItem[], 'fits', 'name', '', 'Weapon 2').map(i => i.id), [30, 20])

  const uniques = [
    { id: 'bow:1', name: 'Widowhail', base: 'Crude Bow', type: 'Bow', level: 1 },
    { id: 'belt:1', name: 'Headhunter', base: 'Heavy Belt', type: 'Belt', level: 40 },
    { id: 'quiv:1', name: 'Asphyxia', base: 'Two-Point Quiver', type: 'Quiver', level: 10 },
  ]
  assert.deepEqual(uniqueMatches(uniques, '', 'jewellery').map(u => u.id), ['belt:1'])
  assert.deepEqual(uniqueMatches(uniques, '', 'slot', 'Belt').map(u => u.id), ['belt:1'])
  assert.deepEqual(uniqueMatches(uniques, '', 'slot', 'Weapon 2').map(u => u.id), ['bow:1', 'quiv:1'])

  itemsState.selected = 0
  itemsState.pasteSlot = ''
  itemsState.panel = 'inspect'
  const tabHtml = plannerItemsTab(gearReport, false, 'build-1')
  assert.match(tabHtml, /planner-gear-vitals/)
  assert.match(tabHtml, /planner-side-tabs/)
  assert.match(tabHtml, /<span class="planner-doll-empty-label">Body Armour<\/span>/)
  assert.match(tabHtml, /Storm Song/)
  itemsState.selected = 0
})

test('support replacement ranking freshness and smart DPS metric work cleanly', () => {
  const grpReport = {
    ...report,
    stats: { FullDPS: 0, CombinedDPS: 4200, TotalDPS: 3900 },
    skill_groups: [
      { id: 1, name: 'Lightning Arrow', enabled: true, active: true, full_dps: false, editable: true },
      { id: 2, name: 'Herald', enabled: true, active: false, full_dps: true, editable: true },
    ],
  } as unknown as PlannerReport
  assert.equal(bestDpsMetricForGroup(grpReport, 1), 'CombinedDPS')
  const fullReport = {
    ...grpReport,
    stats: { FullDPS: 5500, CombinedDPS: 4200, TotalDPS: 3900 },
  } as unknown as PlannerReport
  assert.equal(bestDpsMetricForGroup(fullReport, 2), 'FullDPS')
  assert.equal(bestDpsMetricForGroup(fullReport, 1), 'CombinedDPS')

  gemRank.report = fullReport
  gemRank.group = 1
  gemRank.metric = 'CombinedDPS'
  gemRank.replaceIndex = 2
  skillsState.picker = 1
  skillsState.metric = 'CombinedDPS'
  skillsState.replaceIndex = 2
  assert.equal(rankFresh(fullReport, 1), true)
  skillsState.replaceIndex = 3
  assert.equal(rankFresh(fullReport, 1), false)
  skillsState.picker = 0
  skillsState.replaceIndex = 0
})

test('build item pool helpers prioritize crafted unequipped items and resolve fitting slots', () => {
  const poolItems: PlannerItem[] = [
    { id: 1, name: 'Equipped Boots', base: 'Steeltoe Boots', rarity: 'RARE', type: 'Boots', slots: ['Boots'], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
    { id: 2, name: 'Pool Boots Old', base: 'Greaves', rarity: 'RARE', type: 'Boots', slots: [], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
    { id: 3, name: 'Crafted Boots New', base: 'Steeltoe Boots', rarity: 'RARE', type: 'Boots', slots: [], other_sets: 0, corrupted: false, crafted: true, anointable: false, text: '' },
    { id: 4, name: 'Equipped Ring', base: 'Ruby Ring', rarity: 'RARE', type: 'Ring', slots: ['Ring 2'], other_sets: 0, corrupted: false, crafted: false, anointable: false, text: '' },
  ]
  const poolReport = {
    ...report,
    items: poolItems,
    item_slots: [
      { name: 'Boots', label: 'Boots', item: 1 },
      { name: 'Ring 1', label: 'Ring 1' },
      { name: 'Ring 2', label: 'Ring 2', item: 4 },
    ],
  } as unknown as PlannerReport

  const alts = poolAlternativesForSlot(poolReport, 'Boots', 1)
  assert.deepEqual(alts.map(i => i.id), [3, 2])
  assert.deepEqual(poolAlternativesForSlot(poolReport, 'Ring 1').map(i => i.id), [4])
  assert.equal(firstFittingSlot(poolReport, 'Boots'), 'Boots')
  assert.equal(firstFittingSlot(poolReport, 'Ring', ['Ring 2']), 'Ring 2')
  assert.equal(firstFittingSlot(poolReport, 'Ring', ['Boots']), 'Ring 1')
})

test('pobDiagnostics suppresses false alarms on empty builds and builds deep-link targets', () => {
  const emptyBuild: PlannerReport = {
    ...report,
    equipment: [],
    skill_groups: [],
    tree_nodes: [{ id: '1', name: 'Start', kind: 'ClassStart', allocated: true }],
    stats: { ...report.stats, FireResist: 0, ColdResist: 0, LightningResist: 0, ChaosResist: 0 },
  }
  assert.equal(isEmptyBuildReport(emptyBuild), true)
  assert.deepEqual(pobDiagnostics(emptyBuild), [])

  const diagReport: PlannerReport = {
    ...report,
    slots: ['Weapon 1', 'Helmet', 'Boots'],
    equipment: [{ slot: 'Weapon 1', name: 'Bow', base: 'Dualstring Bow', rarity: 'Rare', corrupted: false }],
    stats: {
      ...report.stats,
      Str: 30, ReqStr: 50,
      FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 0,
      PhysicalMaximumHitTaken: 2000, FireMaximumHitTaken: 10000, ColdMaximumHitTaken: 10000,
    },
    skill_groups: [{ id: 2, name: 'Ice Shot', enabled: true, active: true, full_dps: false, editable: true }],
    gems: [
      { group: 2, index: 1, name: 'Ice Shot', level: 10, quality: 0, enabled: true, support: false, req_str: 50 },
    ],
  }
  const issues = pobDiagnostics(diagReport)
  const attrIssue = issues.find(i => i.title.includes('Attribute'))
  assert.equal(attrIssue?.action?.tab, 'tree')
  assert.equal(attrIssue?.action?.treeQuery, 'Strength')
  const gemIssue = issues.find(i => i.title.includes('Ice Shot'))
  assert.equal(gemIssue?.action?.tab, 'skills')
  assert.deepEqual(gemIssue?.action?.gem, { group: 2, index: 1 })
  const slotIssue = issues.find(i => i.title.includes('empty core'))
  assert.equal(slotIssue?.action?.tab, 'gear')
  assert.equal(slotIssue?.action?.slot, 'Helmet')
  assert.equal(activeSkillAssumesRequirementsMet(diagReport), true)
})

test('skills-model enforces PoE2 gem capability rules, omits Lv 0, and formats Spirit shortfall', () => {
  const support = { group: 1, index: 2, name: 'Fork', level: 0, quality: 0, enabled: true, support: true, tier: 2, can_level: false, can_quality: false }
  assert.equal(gemSupportsLevel(support), false)
  assert.equal(gemSupportsQuality(support), false)
  const supportBadge = formatGemMetaBadge(support)
  assert.ok(!supportBadge.includes('Lv 0'))
  assert.ok(supportBadge.includes('Support'))

  const spiritReport: PlannerReport = {
    ...report,
    stats: { ...report.stats, Spirit: 18, SpiritReserved: 30, SpiritUnreserved: -12 },
    skill_warnings: {
      support_counts: { str: 0, dex: 0, int: 0 },
      attr_flags: { ignore_attr_req: false, highest_attr_for_gems: false, str_for_melee: false },
      spirit: { total: 18, reserved: 30, unreserved: -12 },
    },
  }
  const herald = { group: 3, index: 1, name: 'Herald of Ice', level: 8, quality: 0, enabled: true, support: false, spirit_cost: 30 }
  const grp = { id: 3, name: 'Herald of Ice', enabled: true, active: true, full_dps: false, editable: true }
  const spiritIssues = gemRequirementIssues(herald, grp, spiritReport)
  assert.ok(spiritIssues.some(i => i.tone === 'shortfall' && i.text.includes('12 more Spirit needed') && i.text.includes('30 reserved, 18 total')))
})

test('Overview redesign removes duplicate Loadout pill and surfaces Assumes requirements met when active gems fall short', () => {
  const prevTab = pobView.tab
  const prevChar = preferences.character
  const prevChars = preferences.characters
  const prevReport = intel.report
  pobView.tab = 'overview'
  preferences.character = 'build-1'
  preferences.characters = [{ id: 'build-1', name: 'Frost Ranger' }]
  const overviewReport: PlannerReport = {
    ...report,
    character: { auto: false, classes: [{ id: 1, name: 'Ranger' }], loadouts: ['Default', 'Bossing'], loadout: 'Bossing' },
    slots: ['Weapon 1'],
    equipment: [{ slot: 'Weapon 1', name: 'Bow', base: 'Dualstring Bow', rarity: 'Rare', corrupted: false }],
    stats: { ...report.stats, CombinedDPS: 12345, Dex: 40, ReqDex: 70, Life: 1400, TotalEHP: 4200, Mana: 320, Spirit: 60 },
    skill_groups: [{ id: 1, name: 'Ice Shot', enabled: true, active: true, full_dps: false, editable: true }],
    gems: [
      { group: 1, index: 1, name: 'Ice Shot', level: 12, quality: 0, enabled: true, support: false, req_dex: 70 },
      { group: 1, index: 2, name: 'Rapid Attacks', enabled: true, support: true },
    ],
  }
  try {
    const barHtml = plannerBarHtml(overviewReport)
    assert.doesNotMatch(barHtml, /<span class="pill is-muted"[^>]*>Loadout · /)
    assert.ok(isPlannerReport(overviewReport))
    const panelHtml = plannerPanelHtml(overviewReport)
    assert.match(panelHtml, /Assumes requirements met/)
    assert.match(panelHtml, /data-details-key="overview-max-hit"/)
    assert.match(panelHtml, /data-action="planner-weapon-set:1"/)
    assert.match(panelHtml, /class="pob-overview-context-actions".*data-action="pob-home:open"[^>]*>.*Build Library/)
    assert.match(panelHtml, /aria-label="Ice Shot" data-gem-tip="[^"]*group&quot;:1,&quot;index&quot;:1}"/)
    assert.match(panelHtml, /aria-label="Rapid Attacks" data-gem-tip="[^"]*group&quot;:1,&quot;index&quot;:2}"/)
    assert.match(panelHtml, /data-item-tip="equipped:Weapon%201"/)
  } finally {
    pobView.tab = prevTab
    preferences.character = prevChar
    preferences.characters = prevChars
    intel.report = prevReport
  }
})

test('Phase 1-2 regressions: PoE2 gem rules, utility filter, Unknown readiness, Weakest Max Hit and Spirit diagnostics', () => {
  // Lv21 / 23%Q gems count as already maxed so bulk max never downgrades them.
  const corruptedActive = { group: 1, index: 1, name: 'Ice Shot', level: 21, quality: 23, enabled: true, support: false, can_level: true, max_level: 20, can_quality: true }
  assert.equal(isGemMaxed(corruptedActive), true)

  // Support rules allow quality = false, level = false, and max checks safely.
  const supGem = { group: 1, index: 2, name: 'Fork', level: 1, quality: 0, enabled: true, support: true, can_level: false, can_quality: false }
  assert.equal(isGemMaxed(supGem), true)

  // Utility support filter surfaces utility/standalone rows while excluding unmodeled rows.
  const rows: GemPowerRow[] = [
    { id: 'u1', name: 'Fork', delta: 0, value: 10000, tier: 2, lineage: false, legacy: false, level: 1, utility: true, standalone_delta: 0, unmodeled: false },
    { id: 'd1', name: 'Martial Tempo', delta: 2200, value: 12200, tier: 2, lineage: false, legacy: false, level: 1, standalone_delta: 2200, unmodeled: false },
    { id: 'un1', name: 'Blind', delta: 0, value: 10000, tier: 1, lineage: false, legacy: false, level: 1, unmodeled: true },
  ]
  const utilRows = supportTable(rows, 'utility', 'gain', '')
  assert.deepEqual(utilRows.map(r => r.id), ['u1'])

  // 5-support limit applies to support count (not raw gem.index > 5, e.g., when multiple active skills precede supports).
  const fullGroupReport = {
    ...report,
    stats: { ...report.stats, CombinedDPS: 10000 },
    skill_groups: [{ id: 1, name: 'Ice Shot', enabled: true, active: true, full_dps: false, editable: true }],
    gems: [
      { group: 1, index: 1, name: 'Ice Shot', level: 20, quality: 0, enabled: true, support: false },
      { group: 1, index: 2, name: 'Barrage', level: 20, quality: 0, enabled: true, support: false },
      { group: 1, index: 3, name: 'S1', level: 1, quality: 0, enabled: true, support: true },
      { group: 1, index: 4, name: 'S2', level: 1, quality: 0, enabled: true, support: true },
      { group: 1, index: 5, name: 'S3', level: 1, quality: 0, enabled: true, support: true },
      { group: 1, index: 6, name: 'S4', level: 1, quality: 0, enabled: true, support: true },
      { group: 1, index: 7, name: 'S5', level: 1, quality: 0, enabled: true, support: true },
    ],
  } as unknown as PlannerReport
  const overSocketIssue = gemRequirementIssues(fullGroupReport.gems[6], fullGroupReport.skill_groups[0], fullGroupReport)
  assert.equal(overSocketIssue.some(i => i.tone === 'shortfall' && i.text.includes('5 support')), false)

  // Gear readiness treats missing resist/attr stats as Unknown rather than 0% / Attrs OK.
  const minimalReport = {
    ...report,
    stats: { ReqStr: 50 },
    calculations: {},
    equipment: [{ slot: 'Weapon 1', name: 'Bow', base: 'Recurve Bow', rarity: 'Rare', corrupted: false }],
    items: [],
    item_slots: [{ name: 'Weapon 1', label: 'Weapon 1', item: 1 }],
  } as unknown as PlannerReport
  const ready = summarizeGearReadiness(minimalReport)
  assert.equal(ready.resists.every(r => r.status === 'unknown' && r.value === undefined), true)
  assert.deepEqual(ready.unknownAttrs, ['Str'])

  // Diagnostics: Weakest Max Hit uses 'Maximum Hit Taken' and Spirit warning jumps to an ENABLED Spirit-reserving group.
  const diagReport: PlannerReport = {
    ...report,
    slots: ['Weapon 1'],
    equipment: [{ slot: 'Weapon 1', name: 'Bow', base: 'Dualstring Bow', rarity: 'Rare', corrupted: false }],
    stats: {
      ...report.stats,
      Str: 60, ReqStr: 40, Dex: 60, ReqDex: 40, Int: 60, ReqInt: 40,
      FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 0,
      Spirit: 30, SpiritUnreserved: -10,
      PhysicalMaximumHitTaken: 2100, FireMaximumHitTaken: 9000, ColdMaximumHitTaken: 9000,
      LightningMaximumHitTaken: 9000, ChaosMaximumHitTaken: 9000,
    },
    calculations: { HitChance: 98, FireResistMax: 75, ColdResistMax: 75, LightningResistMax: 75 },
    skill_groups: [
      { id: 1, name: 'Disabled Herald', enabled: false, active: false, full_dps: false, editable: true },
      { id: 2, name: 'Enabled Herald', enabled: true, active: false, full_dps: false, editable: true },
    ],
    gems: [
      { group: 1, index: 1, name: 'Herald of Ash', level: 10, quality: 0, enabled: true, support: false, spirit_cost: 30 },
      { group: 2, index: 1, name: 'Herald of Ice', level: 10, quality: 0, enabled: true, support: false, spirit_cost: 40 },
    ],
  }
  const issues = pobDiagnostics(diagReport)
  const spiritDiag = issues.find(i => i.title.includes('Spirit over-reserved'))
  assert.equal(spiritDiag?.action?.gem?.group, 2)
  const maxHitDiag = issues.find(i => i.title.includes('max hit'))
  assert.equal(maxHitDiag?.action?.stat, 'Maximum Hit Taken')
})

test('0.1.34 regressions: Compare merges calculations into stat diff and isEmptyBuildReport inspects points.used', () => {
  const baseBuild: PlannerReport = {
    ...report,
    stats: { ...report.stats, Life: 2000, CombinedDPS: 10000 },
    calculations: { ...report.calculations, EffectiveMovementSpeedMod: 1.15, Armour: 1500, CritChance: 25 },
  }
  const upgradedBuild: PlannerReport = {
    ...report,
    stats: { ...report.stats, Life: 2100, CombinedDPS: 12000 },
    calculations: { ...report.calculations, EffectiveMovementSpeedMod: 1.35, Armour: 2400, CritChance: 38 },
  }
  const html = plannerCompareTab(upgradedBuild, {
    currentName: 'Current',
    currentDirty: true,
    others: [],
    chosen: '',
    versions: [],
    busy: false,
    compared: { kind: 'last-save', name: 'Last save', data: baseBuild },
  })
  assert.match(html, /Movement speed/i)
  assert.match(html, /Armour/i)
  assert.match(html, /Crit chance/i)

  const passiveOnlyPlannerReport: PlannerReport = {
    ...report,
    equipment: [],
    skill_groups: [],
    tree_nodes: [],
    points: { ...report.points, used: 4 },
  }
  assert.equal(isEmptyBuildReport(passiveOnlyPlannerReport), false)

  const trulyEmptyPlannerReport: PlannerReport = {
    ...passiveOnlyPlannerReport,
    points: { ...report.points, used: 0 },
  }
  assert.equal(isEmptyBuildReport(trulyEmptyPlannerReport), true)
})

test('resistance caps follow PoB2 outputs: Resist plus Missing, never an invented ResistMax', () => {
  const stats: Record<string, number> = { FireResist: 40, MissingFireResist: 38, ColdResist: 80, MissingColdResist: 0, ChaosResistMax: 70 }
  const get = (key: string) => stats[key]
  assert.equal(resistCap(get, 'Fire'), 78)
  assert.equal(resistCap(get, 'Cold'), 80)
  assert.equal(resistCap(get, 'Chaos'), 70)
  assert.equal(resistCap(get, 'Lightning'), 75)
})

test('the sidebar shows PoB2 crit rows: pre-accuracy chance, effective chance when different, multiplier only with crit', () => {
  const rows = (calculations: Record<string, number>) => sidebarSections({ ...report, calculations, stats: { ...report.stats, CritChance: NaN, CritMultiplier: NaN } })
    .find(section => section.id === 'offence')?.rows ?? []
  const differing = rows({ PreEffectiveCritChance: 10, CritChance: 7.5, CritMultiplier: 2.5 })
  assert.deepEqual(differing.filter(row => row.key === 'CritChance').map(row => [row.label, row.value]), [['Crit chance', 10], ['Effective crit chance', 7.5]])
  assert.equal(differing.find(row => row.key === 'CritMultiplier')?.value, 250)
  const same = rows({ PreEffectiveCritChance: 5, CritChance: 5, CritMultiplier: 2 })
  assert.equal(same.filter(row => row.key === 'CritChance').length, 1)
  const none = rows({ PreEffectiveCritChance: 0, CritChance: 0, CritMultiplier: 2 })
  assert.ok(!none.some(row => row.key === 'CritMultiplier'))
})

test('Compare keeps PoB2 average hit and average damage as separate rows', () => {
  const rows = compareStatRows({ AverageHit: 120, AverageDamage: 90 }, { AverageHit: 100, AverageDamage: 95 })
  assert.equal(rows.find(row => row.key === 'AverageHit')?.label, 'Average hit')
  assert.equal(rows.find(row => row.key === 'AverageDamage')?.label, 'Average damage')
})

test('Phase 3 Skills helpers support bulk gem ops, attribute color filter, Spirit breakdown, count & skill parts', () => {
  const skillsReport: PlannerReport = {
    ...report,
    stats: { ...report.stats, FullDPS: 20000, Spirit: 100, SpiritReserved: 30, SpiritUnreserved: 70 },
    skill_warnings: {
      support_counts: { str: 0, dex: 1, int: 0 },
      attr_flags: { ignore_attr_req: false, highest_attr_for_gems: false, str_for_melee: false },
      spirit: { total: 100, reserved: 30, unreserved: 70, items: [{ group: 2, index: 1, name: 'Herald of Ice', spirit: 30 }] },
    },
    skill_groups: [
      { id: 1, name: 'Lightning Arrow', enabled: true, active: true, full_dps: true, editable: true, dps: 15000 },
      { id: 2, name: 'Herald of Ice', enabled: true, active: false, full_dps: false, editable: true, dps: 5000 },
    ],
    gems: [
      {
        group: 1, index: 1, name: 'Lightning Arrow', level: 18, quality: 0, enabled: true, support: false,
        can_level: true, can_quality: true, max_level: 20, count: 2,
        skill_part: 2, skill_parts: [{ index: 1, name: 'Hit' }, { index: 2, name: 'Beam' }],
      },
      { group: 1, index: 2, name: 'Martial Tempo', level: 1, quality: 0, enabled: true, support: true, can_level: false, can_quality: false, color: 2 },
      { group: 2, index: 1, name: 'Herald of Ice', level: 20, quality: 20, enabled: true, support: false, can_level: true, can_quality: true, max_level: 20, spirit_cost: 30 },
    ],
  }
  const ops = bulkGemOps(skillsReport, 20, 20)
  assert.deepEqual(ops, [{ kind: 'gem', group: 1, index: 1, level: 20, quality: 20, enabled: true }])

  const colorRows: GemPowerRow[] = [
    { id: 'r', name: 'Primal Armament', delta: 500, value: 10500, level: 1, lineage: false, legacy: false, color: 1 },
    { id: 'g', name: 'Martial Tempo', delta: 900, value: 10900, level: 1, lineage: false, legacy: false, color: 2 },
  ]
  assert.deepEqual(supportTable(colorRows, 'all', 'gain', '', '2').map(r => r.id), ['g'])

  const prevOpen = skillsState.spiritBreakdownOpen
  const prevManual = skillsState.buffManual
  const prevAssume = skillsState.assumeBuffs
  skillsState.spiritBreakdownOpen = true
  skillsState.buffManual = true
  skillsState.assumeBuffs = false
  try {
    const html = plannerSkillsTab(skillsReport, false)
    assert.match(html, /planner-spirit-breakdown/)
    assert.match(html, /planner-gem-jump:2:1/)
    assert.match(html, /planner-skills-bulk:20:20/)
    assert.match(html, /planner-group-move:1:-1/)
    assert.match(html, /planner-group-duplicate:1/)
    assert.match(html, /class="planner-gem-part"/)
    assert.match(html, /class="planner-gem-count"[^>]*value="2"/)
    assert.match(html, /15,000 DPS \(75%\)/)
  } finally {
    skillsState.spiritBreakdownOpen = prevOpen
    skillsState.buffManual = prevManual
    skillsState.assumeBuffs = prevAssume
  }
})

test('Phase 4 Gear helpers filter craft affixes cleanly, rank anoints with cost, and render runes & jewel tree jump', () => {
  const sLife: CraftSeries = { label: 'to maximum Life', group: 'life', tiers: [{ id: 'L1', tier: 1, level: 82, affix: 'Athlete', text: '+(80-89) to maximum Life', weight: 1 }] }
  const sRes: CraftSeries = { label: 'to Fire Resistance', group: 'res', tiers: [{ id: 'R1', tier: 1, level: 82, affix: 'Salamander', text: '+(41-45)% to Fire Resistance', weight: 1 }] }
  // Selected series stays visible even when tag filter does not match it.
  const filtered = filterSeriesChoices([sLife, sRes], '', 'res', sLife)
  assert.deepEqual(filtered.map(entry => entry.index), [0, 1])
  assert.deepEqual(filterSeriesChoices([sLife, sRes], 'fire', 'all').map(entry => entry.index), [1])

  const rankedRows = [
    { id: 101, name: 'Deep Trance', delta: 1200, pct: 12.4, recipe: ['Distilled Ire', 'Distilled Envy'], lines: ['+8% Attack Speed'] },
    { id: 102, name: 'Fleetfoot', delta: 400, pct: 4.1, recipe: ['Distilled Greed'], lines: ['+5% Movement Speed'] },
  ]
  assert.equal(rankedAnointMatches(rankedRows, '').length, 2)
  assert.deepEqual(rankedAnointMatches(rankedRows, 'speed attack').map(r => r.id), [101])
  assert.equal(anointRecipeCost(['Distilled Ire'], null, [{
    league: 'Standard', category: 'Delirium', primary: 'exalted', primary_name: 'Exalted Orb',
    observed_at: Date.now(), valid_until: Date.now() + 60_000,
    quotes: [{ id: 'ire', name: 'Distilled Ire', price: 3.5, trend: [] }],
  }], 'Standard')?.exalted, 3.5)

  const prevSelected = itemsState.selected
  const prevInfo = itemsCache.info
  const prevRunes = itemsCache.runes
  const prevRank = itemsCache.anointRank
  const prevOpen = itemsState.anointOpen
  const gearReport: PlannerReport = {
    ...report,
    item_slots: [
      { name: 'Body Armour', label: 'Body Armour', item: 10 },
      { name: 'Amulet', label: 'Amulet', item: 11 },
      { name: 'Jewel 26725', label: 'Jewel 26725', item: 12 },
    ],
    jewels: [{ node: 26725, slot: 'Jewel 26725', item: 12, name: 'Emerald' }],
    items: [
      { id: 10, name: 'Plate', base: 'Full Plate', rarity: 'RARE', type: 'Body Armour', slots: ['Body Armour'], other_sets: 0, corrupted: false, crafted: true, anointable: false, text: '' },
      { id: 11, name: 'Locket', base: 'Amber Amulet', rarity: 'RARE', type: 'Amulet', slots: ['Amulet'], other_sets: 0, corrupted: false, crafted: true, anointable: true, text: '' },
    ],
  }
  itemsState.panel = 'inspect'
  itemsState.selected = 10
  itemsCache.info = {
    report: gearReport, id: 10,
    info: {
      id: 10, name: 'Plate', base: 'Full Plate', rarity: 'RARE', type: 'Body Armour',
      corrupted: false, crafted: true, anointable: false, anointed: [], lines: [],
      requirement: { level: 1, str: 0, dex: 0, int: 0 }, sockets: 2, socket_limit: 2, runes: ['Iron Rune', ''],
    },
  }
  itemsCache.runes = {
    report: gearReport, id: 10,
    data: {
      id: 10, socket_limit: 2, sockets: 2, runes: ['Iron Rune', ''],
      options: [{ name: 'Iron Rune', kind: 'Rune', lines: ['20% increased Armour'] }],
    },
  }
  try {
    const tabHtml = plannerItemsTab(gearReport, false, 'build-1')
    assert.match(tabHtml, /planner-tree-focus:26725/)
    assert.match(tabHtml, /id="planner-runes-box"/)
    assert.match(tabHtml, /class="planner-rune-select"[^>]*data-rune-slot="0"/)
    assert.match(tabHtml, /Iron Rune/)

    itemsState.selected = 11
    itemsState.anointOpen = true
    itemsCache.anointRank = { report: gearReport, metric: 'FullDPS', result: { metric: 'FullDPS', base: 10000, rows: rankedRows } }
    const amuHtml = itemsSide(gearReport, false, 'build-1')
    assert.match(amuHtml, /planner-anoint-metric:TotalEHP/)
    assert.match(amuHtml, /Deep Trance/)
    assert.match(amuHtml, /\+12\.4%/)
  } finally {
    itemsState.selected = prevSelected
    itemsState.anointOpen = prevOpen
    itemsCache.info = prevInfo
    itemsCache.runes = prevRunes
    itemsCache.anointRank = prevRank
  }
})

test('Phase 5 Compare, Calcs, Config & History helpers surface diffs, deep-links, custom mods, and undo_to', () => {
  const left = { ...report, config: { enemy: 'None', power: false } }
  const right = { ...report, config: { enemy: 'Pinnacle', power: true } }
  const cfgDiffs = compareConfig(left, right)
  assert.equal(cfgDiffs.length, 2)

  const prevDiffs = compareState.diffsOnly
  compareState.diffsOnly = true
  try {
    const cmpHtml = plannerCompareTab(right, {
      currentName: 'Now', currentDirty: false, others: [], chosen: '', versions: [], busy: false,
      compared: { kind: 'last-save', name: 'Saved', data: left },
    })
    assert.match(cmpHtml, /planner-compare is-diffs-only/)
    assert.match(cmpHtml, /planner-compare-diffs/)
    assert.match(cmpHtml, /Configuration differs \(2\)/)
  } finally {
    compareState.diffsOnly = prevDiffs
  }

  const bdHtml = breakdownHtml({
    target: { stat: 'Life' },
    data: {
      label: 'Life',
      sections: [{
        type: 'table',
        columns: [{ label: 'Source Name' }, { label: 'Value', right: true }],
        rows: [
          { cells: ['Oak Heart', '+80'], slot: 'Body Armour' },
          { cells: ['Combat Frenzy', '+15'], skill: true },
        ],
        total: 2,
      }],
    },
  })
  assert.match(bdHtml, /planner-gear-focus:Body%20Armour/)
  assert.match(bdHtml, /pob-tab:skills/)

  const cfgReport: PlannerReport = {
    ...report,
    settings: [
      { key: 'conditionEnemyFrozen', label: 'Is the enemy Frozen?', section: 'For Effective DPS', kind: 'check', default: false },
      { key: 'customMods', label: 'Custom Modifiers', section: 'Custom Modifiers', kind: 'text', default: '' },
    ],
  }
  assert.ok(configQuickControls(cfgReport.settings).toggles.some(t => t.key === 'conditionEnemyFrozen'))
  const cfgHtml = plannerConfigTab(cfgReport, false)
  assert.match(cfgHtml, /planner-config-custom/)

  const prevTab = pobView.tab
  const prevChar = preferences.character
  const prevMeta = planner.meta
  pobView.tab = 'history'
  preferences.character = 'build-h'
  planner.meta = {
    id: 'build-h', name: 'Test', class: 'Ranger', ascendancy: 'Deadeye', level: 90, skill: 'Ice Shot',
    dps: 12000, life: 2200, es: 850, ehp: 9400, created: 1, updated: 2, dirty: false,
    versions: [{ id: 'v1', label: 'Before Boss', created: 1000, dps: 12000, life: 2200, es: 850, ehp: 9400 }],
  }
  const histReport: PlannerReport = {
    ...report,
    history: { undo: ['Step 1', 'Step 2'], redo: [] },
  }
  try {
    const histHtml = plannerPanelHtml(histReport)
    assert.match(histHtml, /planner-undo-to:1/)
    assert.match(histHtml, /850 ES/)
    assert.match(histHtml, /9,400 EHP/)
  } finally {
    pobView.tab = prevTab
    preferences.character = prevChar
    planner.meta = prevMeta
  }
})

test('Full audit planner regressions: buff keys, transient reset, compareConfig customMods:*, Set 3 coreEquipment, MS target, resistCap, and preview deadlock', async () => {
  // 1. collectEquippedBuffKeys ignores inactive-set groups and buff_blocked gems
  const buffReport: PlannerReport = {
    ...report,
    skill_groups: [
      { id: 1, name: 'Active', enabled: true, active: true, full_dps: true, editable: true, slot_enabled: true },
      { id: 2, name: 'InactiveSet', enabled: true, active: false, full_dps: false, editable: true, slot_enabled: false },
    ],
    gems: [
      { group: 1, index: 1, name: 'Herald', level: 1, quality: 0, enabled: true, buff_keys: ['buffA'], buff_active: true },
      { group: 1, index: 2, name: 'Blocked', level: 1, quality: 0, enabled: true, buff_keys: ['buffBlocked'], buff_active: false, buff_blocked: 'Enemy condition locked' },
      { group: 2, index: 1, name: 'OffSet', level: 1, quality: 0, enabled: true, buff_keys: ['buffSet2'], buff_active: false },
    ],
  }
  assert.deepEqual(collectEquippedBuffKeys(buffReport), { keys: ['buffA'], active: 1, total: 1 })

  // 2. clearSkillsTransientState resets groupFilter, collapsed, and add drawer state
  skillsState.groupFilter = 'set3'
  skillsState.collapsed.add(2)
  skillsState.addOpen = true
  clearSkillsTransientState()
  assert.equal(skillsState.groupFilter, 'all')
  assert.equal(skillsState.collapsed.size, 0)
  assert.equal(skillsState.addOpen, false)

  // 3. compareConfig skips customMods:* and does not false-positive on matching settings keys
  const cfgLeft: PlannerReport = {
    ...report,
    settings: [
      { key: 'enemyIsBoss', label: 'Boss', section: 'Enemy', kind: 'list', default: 'None', value: 'None' },
      { key: 'customMods:2', label: 'Extra', section: 'Custom Modifiers', kind: 'text', default: '' },
    ],
    config: { enemyIsBoss: 'None', customMods: '10% increased Life', 'customMods:2': 'Gain an additional Weapon Set' },
  }
  const cfgRight: PlannerReport = {
    ...report,
    settings: [
      { key: 'enemyIsBoss', label: 'Boss', section: 'Enemy', kind: 'list', default: 'None' },
      { key: 'customMods:2', label: 'Extra', section: 'Custom Modifiers', kind: 'text', default: '' },
    ],
    config: { customMods: '', 'customMods:2': '' },
  }
  assert.deepEqual(compareConfig(cfgLeft, cfgRight), [])

  // 4. coreEquipment strips Set 3 and counts Weapon 1 Set 3
  const set3Core = coreEquipment({
    ...report,
    slots: ['Weapon 1 Set 3', 'Helmet'],
    equipment: [{ slot: 'Helmet', name: 'Cap', base: 'Cap', rarity: 'Rare', corrupted: false }],
  })
  assert.deepEqual(set3Core, { totalCoreSlots: 2, equippedCount: 1, emptyCoreSlots: ['Weapon 1 Set 3'] })

  // 5. evaluateBuildTargets normalizes EffectiveMovementSpeedMod multiplier (1.30 -> +30%)
  const msChecks = evaluateBuildTargets(
    { replacement: { EffectiveMovementSpeedMod: 1.3 } },
    { buildTargets: [{ key: 'MovementSpeed', min: 30 }] },
  )
  assert.equal(msChecks[0].actual, 30)
  assert.equal(msChecks[0].status, 'met')

  // 6. summarizeGearReadiness uses resistCap (Resist + MissingResist)
  const readiness = summarizeGearReadiness({
    ...report,
    stats: { FireResist: 80 },
    calculations: { MissingFireResist: 5 },
  })
  assert.equal(readiness.resists.find(r => r.key === 'FireResist')?.cap, 85)

  // 7. runWorkbenchPreview clears busy even if invalidateWorkbenchBuild runs mid-flight
  let releaseFirst!: () => void
  const firstPending = new Promise<void>(resolve => { releaseFirst = resolve })
  const firstRun = runWorkbenchPreview('k1', async () => { await firstPending }, () => {})
  invalidateWorkbenchBuild('b-1')
  releaseFirst()
  await firstRun
  assert.equal(workbenchBuild.busy, false)
  let secondRan = false
  await runWorkbenchPreview('k2', async () => { secondRan = true }, () => {})
  assert.equal(secondRan, true)
})

test('sidebar movement speed preview delta scales properly and compareConfig preserves raw config-only diffs', () => {
  const baseReport: PlannerReport = {
    ...report,
    stats: { ...report.stats, EffectiveMovementSpeedMod: 1.35 },
    calculations: { ...report.calculations, EffectiveMovementSpeedMod: 1.35 },
  }
  const unchangedHtml = statsSidebar(baseReport, { EffectiveMovementSpeedMod: 1.35 }, false)
  assert.doesNotMatch(unchangedHtml, /class="planner-delta/)
  const fasterHtml = statsSidebar(baseReport, { EffectiveMovementSpeedMod: 1.45 }, false)
  assert.match(fasterHtml, /class="planner-delta is-up">\+10</)

  const left: PobReport = {
    ...report,
    settings: [{ section: 'General', key: 'enemyIsBoss', label: 'Is enemy a Boss?', kind: 'select', value: 'None', choices: [{ value: 'None', label: 'No' }, { value: 'Boss', label: 'Boss' }] }],
    config: { enemyIsBoss: 'None', hiddenFlag: false },
  }
  const right: PobReport = {
    ...report,
    settings: [{ section: 'General', key: 'enemyIsBoss', label: 'Is enemy a Boss?', kind: 'select', value: 'Boss', choices: [{ value: 'None', label: 'No' }, { value: 'Boss', label: 'Boss' }] }],
    config: { enemyIsBoss: 'Boss', hiddenFlag: true },
  }
  const diffs = compareConfig(left, right)
  assert.ok(diffs.some(d => d.key === 'enemyIsBoss'))
  assert.ok(diffs.some(d => d.key === 'hiddenFlag' && d.left === 'off' && d.right === 'on'))
})
