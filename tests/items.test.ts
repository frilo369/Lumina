import { craftOfExileInventoryLink } from '../src/craft-inventory'
import { applyCatalogRolls, catalogRollBounds } from '../src/craft-roll-preview'
import { decodeSavedCraftPlanImport, savedCraftPlanMaterials, savedCraftPlanText } from '../src/craft-preview-plans'
import { craftBudgetSimulatorSeed, evaluateCraftBudget, type CraftBudget } from '../src/craft-budget'
import { decodeCraftInventoryImport } from '../src/craft-inventory'
import { previewLootHighlight } from '../src/loot-highlight'
import { poe2dbItemReference } from '../src/references'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { comparisonProblem, isFullItemPaste, itemDifference, parseItem, SAMPLE_ITEM, SAMPLE_CURRENT, suggestedPobSlot, tradeCriteria } from '../src/items'
import { parseBuild } from '../src/builds'
import { pairHistory } from '../src/market'
import { checkUpgrade } from '../src/upgrade'
import { activeCampaign, addCampaign, decodeState, preferredBaseline, removeCampaign, renameCampaign } from '../src/state'
import { baselineKey, matchingBaseline, matchingBaselines, saveBaseline } from '../src/gear'
import { guidesForZone, guideMatches } from '../src/guide'
import { decodeRecentItems, rememberItem, type RecentItem } from '../src/inspection-history'
import { buildStashRegex, findMapRisks, isMapItem, mapRiskRules, summarizeMapRisks } from '../src/map-risk'
import { buildPriceCheckDraft, buildSmartTradeSearch, extractTradeCandidates, smartRange } from '../src/trade-search'

register('data:text/javascript,' + encodeURIComponent(
  'export async function load(url, context, nextLoad) {' +
  '  if (/\\.svg(?:\\?.*)?$/i.test(url)) return { format: "module", shortCircuit: true, source: "export default \\"\\"" };' +
  '  return nextLoad(url, context);' +
  '}'
))

test('quick paste accepts complete replacements and preserves ordinary partial edits', () => {
  assert.equal(isFullItemPaste('', 0, 0), true)
  assert.equal(isFullItemPaste('  ', 2, 2), true)
  assert.equal(isFullItemPaste(SAMPLE_ITEM, 0, SAMPLE_ITEM.length), true)
  assert.equal(isFullItemPaste(SAMPLE_ITEM, 0, SAMPLE_ITEM.length - 1), false)
  assert.equal(isFullItemPaste(SAMPLE_ITEM, 1, SAMPLE_ITEM.length), false)
  assert.equal(decodeState(null).inspectOnPaste, true)
  assert.equal(decodeState('{"inspectOnPaste":false,"keepRecentItems":false}').keepRecentItems, false)
})

test('compares supported stats from explicit and socketed modifier lines', () => {
  const candidate = parseItem(SAMPLE_ITEM + '\n+14 to Dexterity (explicit)\n+10% to Cold Resistance (socketed)')
  const equipped = parseItem(SAMPLE_CURRENT)
  const changes = itemDifference(candidate, equipped)
  assert.equal(changes.find(row => row.key === 'Dexterity')?.delta, 5)
  assert.equal(changes.find(row => row.key === 'Cold Resistance')?.after, 18)
})

test('reloads a large gear library without dropping slots or unrelated settings', () => {
  const classes = ['Amulets', 'Belts', 'Body Armours', 'Boots', 'Gloves', 'Helmets', 'Rings',
    'Shields', 'Bucklers', 'Foci', 'Quivers', 'Sceptres', 'Wands']
  const gear = classes.flatMap(itemClass => [1, 2, 3, 4].map(slot => ({
    text: SAMPLE_CURRENT.replace('Boots', itemClass) + '\n' + 'x'.repeat(62_000), slot,
  })))
  const raw = JSON.stringify({ gear, inspected: SAMPLE_ITEM, comparisonSlots: { wands: 4 }, keepRecentItems: false })
  assert.ok(raw.length > 3 * 1024 * 1024)
  const restored = decodeState(raw)
  assert.equal(restored.gear.length, 52)
  assert.equal(restored.comparisonSlots.wands, 4)
  assert.equal(restored.inspected, SAMPLE_ITEM)
  assert.equal(restored.keepRecentItems, false)
})

test('recent inspections normalize line endings, keep distinct gear rolls, and enforce both limits', () => {
  let recent: RecentItem[] = []
  for (let index = 0; index < 18; index++) {
    recent = rememberItem(recent, parseItem(SAMPLE_ITEM.replace('+48', '+' + (25 + index))))
  }
  assert.equal(recent.length, 15)
  assert.equal(new Set(recent.map(entry => entry.text)).size, 15)
  const repeated = parseItem(recent[0].text.replaceAll('\n', '\r\n'))
  assert.equal(rememberItem(recent, repeated), recent)
  const restored = decodeRecentItems(JSON.stringify([null, 'unrelated text', recent[0].text, repeated.raw, recent[1].text]))
  assert.deepEqual(restored, recent.slice(0, 2))
  const large = Array.from({ length: 10 }, (_, index) => SAMPLE_ITEM + '\n' + index + 'x'.repeat(51_100))
  assert.equal(decodeRecentItems(JSON.stringify(large)).length, 4)
  assert.deepEqual(decodeRecentItems('broken JSON'), [])
})

test('map risks recognize copied Waystones and Tablets and retain the matching text', () => {
  const map = parseItem('Item Class: Waystones\nRarity: Rare\nSorrow Path\nWaystone (Tier 15)\n--------\nPlayers cannot Regenerate Life or Mana\nMonsters deal 20% extra Fire Damage\n15% increased Pack Size')
  assert.equal(isMapItem(map), true)
  assert.equal(isMapItem({ itemClass: 'Tablet' }), true)
  assert.equal(isMapItem(parseItem(SAMPLE_ITEM)), false)
  assert.deepEqual(findMapRisks(map.modifiers).map(rule => [rule.id, rule.line]), [
    ['recovery', 'Players cannot Regenerate Life or Mana'], ['damage', 'Monsters deal 20% extra Fire Damage'],
  ])
  assert.deepEqual(findMapRisks(['20% increased Pack Size']), [])
})

test('renaming a campaign preserves progress and deletion selects another checklist', () => {
  const data = decodeState(null)
  addCampaign(data, 'Storm Witch', 'witch')
  activeCampaign(data).checked.push('beira')
  renameCampaign(data, 'Storm Weaver')
  assert.equal(activeCampaign(data).id, 'witch')
  assert.deepEqual(activeCampaign(data).checked, ['beira'])
  assert.throws(() => renameCampaign(data, 'my first character'), /already exists/)
  removeCampaign(data)
  assert.equal(activeCampaign(data).id, 'default')
  assert.throws(() => removeCampaign(data), /at least one/)
})

test('item copy preserves requirements and sums all elemental modifiers', () => {
  const item = parseItem(SAMPLE_ITEM.replaceAll('\n', '\r\n'))
  assert.equal(item.name, 'Bramble Pace')
  assert.equal(item.requirements.Strength, undefined)
  assert.equal(item.requirements.Dexterity, 19)
  assert.equal(item.stats['Lightning Resistance'], 29)
  assert.equal(item.stats['Cold Resistance'], 8)
  assert.equal(item.itemLevel, 38)
  assert.throws(() => parseItem('unrelated clipboard content'))
})

test('compares visible stats and combines local damage ranges', () => {
  const delta = itemDifference(parseItem(SAMPLE_ITEM), parseItem(SAMPLE_CURRENT))
  assert.deepEqual(delta.find(row => row.key === 'Cold Resistance'), { key: 'Cold Resistance', before: 18, after: 8, delta: -10, unit: '%' })
  const text = 'Item Class: Bows\nRarity: Rare\nDusk Fletch\nShortbow\n--------\nPhysical Damage: 10-20\nElemental Damage: 1-9, 5-15\nAttacks per Second: 1.5'
  assert.equal(parseItem(text).weaponDps, 45)
})

test('build checkpoints accept BOM and order known levels', () => {
  const build = parseBuild('\uFEFF' + JSON.stringify({ name: 'Starter', passives: ['strength89', { id: 'energyShield', level_interval: [16, 100] }], skills: [{ id: 'Metadata/Items/Gems/SkillGemArc', level_interval: 5, support_skills: [{ id: 'ControlledDestruction' }] }] }))
  assert.equal(build.goals[0].label, 'Arc')
  assert.match(build.goals[0].detail ?? '', /Controlled Destruction/)
  assert.throws(() => parseBuild('{"name":"empty"}'))
})

test('exchange calculates direction and scopes league', () => {
  const rows = [
    { hour: 1, league: 'Standard', from: 'Div', to: 'Ex', from_volume: 1, to_volume: 100 },
    { hour: 2, league: 'Hardcore', from: 'Div', to: 'Ex', from_volume: 1, to_volume: 200 },
  ]
  assert.equal(pairHistory(rows, 'Standard', 'Ex', 'Div')[0].rate, 0.01)
  assert.equal(pairHistory(rows, 'Standard', 'Div', 'Ex').length, 1)
})

test('checks uncapped totals after a swap and reports a shortfall', () => {
  const rows = checkUpgrade(parseItem(SAMPLE_ITEM), parseItem(SAMPLE_CURRENT), { 'Cold Resistance': { current: 78, minimum: 75 }, Strength: { current: 14, minimum: 20 } })
  assert.equal(rows[0].after, 68)
  assert.equal(rows[0].gap, 7)
  assert.equal(rows[1].after, 26)
  assert.equal(rows[1].gap, 0)
})


test('parses copied inline requirements, advanced rolls and combined modifiers', () => {
  const original = [
    'Item Class: Gloves', 'Rarity: Rare', 'Ash Grasp', 'Suede Bracers', '--------',
    'Armour: 42 (augmented)', 'Requires: Level 65, 60 (augmented) Str, 45 Dex', '--------',
    '{ Suffix Modifier "Heatbound" (Tier: 2) }', '+14(12-15)% to Fire and Cold Resistances',
    '+9 to Strength and Intelligence', '+7% to Cold Resistance (rune)', '-8% to Chaos Resistance',
  ].join('\r\n')
  const item = parseItem('\uFEFF' + original)
  assert.deepEqual(item.requirements, { Level: 65, Strength: 60, Dexterity: 45 })
  assert.equal(item.stats['Cold Resistance'], 21)
  assert.equal(item.stats['Fire Resistance'], 14)
  assert.equal(item.stats['Chaos Resistance'], -8)
  assert.equal(item.stats.Intelligence, 9)
  assert.equal(item.stats.Armour, 42)
  assert.throws(() => parseItem(original + '\r\n--------\r\n' + original), /one item/)
})

test('omits unverified magic base names and refuses partial DPS for invalid ranges', () => {
  const item = parseItem('Item Class: Crossbows\nRarity: Magic\nPrimal Siege Crossbow\n--------\nPhysical Damage: 20-40\nElemental Damage: Unknown\nAttacks per Second: 1.25')
  assert.equal(item.base, undefined)
  assert.equal(item.weaponDps, undefined)
  assert.doesNotMatch(tradeCriteria(item), /Base:/)
  const corrected = parseItem(item.raw.replace('Unknown', '1,000-1,400 Fire, 10-20 Cold'))
  assert.equal(corrected.weaponDps, 1556.25)
})

test('withholds unconditional comparisons for unidentified items and for different slots', () => {
  const boots = parseItem(SAMPLE_ITEM)
  const gloves = parseItem(SAMPLE_CURRENT.replace('Item Class: Boots', 'Item Class: Gloves'))
  const unknown = parseItem(SAMPLE_CURRENT + '\n--------\nUnidentified')
  assert.match(comparisonProblem(boots, gloves) ?? '', /same item class/)
  assert.match(comparisonProblem(boots, unknown) ?? '', /Identify/)
  assert.deepEqual(itemDifference(boots, gloves), [])
  assert.deepEqual(itemDifference(boots, unknown), [])
})

test('candidate attributes cannot satisfy its own equip requirement', () => {
  const old = parseItem(SAMPLE_CURRENT.replace('+9 to Dexterity', '+20 to Strength'))
  const candidate = parseItem(SAMPLE_ITEM.replace('Dex: 19', 'Str: 24').replace('+12 to Strength', '+45 to Strength'))
  const [result] = checkUpgrade(candidate, old, { Strength: { current: 40, minimum: 50 } })
  assert.equal(result.after, 65)
  assert.equal(result.gap, 0)
  assert.equal(result.equipGap, 4)
})

test('unknown or conditional modifiers suppress definitive threshold claims', () => {
  const candidate = parseItem(SAMPLE_ITEM + '\n+12% to Cold Resistance while at Full Life')
  assert.ok(candidate.uncertainStats.has('Cold Resistance'))
  const [result] = checkUpgrade(candidate, parseItem(SAMPLE_CURRENT), { 'Cold Resistance': { current: 78, minimum: 75 } })
  assert.equal(result.after, undefined)
  assert.equal(result.gap, undefined)
})

test('conditional Life, Mana and Spirit stay out of unconditional item comparisons', () => {
  const equipped = parseItem(SAMPLE_CURRENT)
  const candidate = parseItem(SAMPLE_ITEM + '\n+12 to maximum Life while stationary' +
    '\n+10 to maximum Mana while stationary\n+5 to Spirit while stationary')
  assert.ok(candidate.uncertainStats.has('Maximum Life'))
  assert.ok(candidate.uncertainStats.has('Maximum Mana'))
  assert.ok(candidate.uncertainStats.has('Spirit'))
  assert.ok(!itemDifference(candidate, equipped).some(row => row.key === 'Maximum Life'))
  assert.ok(!parseItem(SAMPLE_ITEM + '\n(Spirit reserves a portion of your resource)').uncertainStats.has('Spirit'))
})

test('repairs individual malformed saved fields without dropping compatible local data', () => {
  const state = decodeState(JSON.stringify({
    baseline: SAMPLE_CURRENT, inspected: 42, pinned: ['clearfell', false], shortcut: '',
    journalArchive: null, guardrails: { Dexterity: { current: 16, minimum: 12 } },
    session: { name: 'Practice', startedAt: 7, entries: [{ at: 8, text: 'Map', kind: 'map' }, { at: -1, kind: 'note', text: 'Broken' }] },
  }))
  assert.equal(state.inspected, '')
  assert.equal(state.gear[0].text, SAMPLE_CURRENT)
  assert.deepEqual(state.pinned, ['clearfell'])
  assert.equal(state.shortcut, '')
  assert.equal(state.session?.entries.length, 1)
  assert.deepEqual(state.gear[0].thresholds.Dexterity, { current: 16, minimum: 12 })
  assert.deepEqual(decodeState('{broken').pinned, [])
})

test('gear baselines select the same class and preserve unrelated thresholds', () => {
  const state = decodeState(JSON.stringify({
    baseline: SAMPLE_CURRENT, guardrails: { Dexterity: { current: 36, minimum: 25 } },
  }))
  const gloves = parseItem(SAMPLE_ITEM.replace('Item Class: Boots', 'Item Class: Gloves'))
  state.gear = saveBaseline(state.gear, gloves)
  assert.equal(matchingBaseline(state.gear, gloves)?.name, gloves.name)
  const boots = parseItem(SAMPLE_ITEM)
  assert.equal(matchingBaseline(state.gear, boots)?.name, 'Ash Walk')
  const copiedWithWindowsNewlines = parseItem(SAMPLE_CURRENT.replaceAll('\n', '\r\n') + '\r\n')
  assert.equal(saveBaseline(state.gear, copiedWithWindowsNewlines), state.gear)
  assert.deepEqual(matchingBaseline(state.gear, boots)?.thresholds.Dexterity, { current: 36, minimum: 25 })
  state.gear = saveBaseline(state.gear, boots)
  assert.equal(state.gear.length, 2)
  assert.deepEqual(matchingBaseline(state.gear, boots)?.thresholds, {})
  assert.equal(matchingBaseline(decodeState(JSON.stringify(state)).gear, gloves)?.text, gloves.raw)
})

test('ring slots preserve independent thresholds and the preferred comparison after reload', () => {
  const ring = (name: string, resistance: number) =>
    parseItem(`Item Class: Rings\nRarity: Rare\n${name}\nRuby Ring\n--------\n+${resistance}% to Fire Resistance`)
  const first = ring('Loop One', 30)
  const second = ring('Loop Two', 8)
  const candidate = ring('Harbor Spiral', 24)
  const thresholds = { 'Fire Resistance': { current: 70, minimum: 75 } }
  const state = decodeState(JSON.stringify({ gear: [{ text: first.raw, thresholds }] }))
  assert.equal(matchingBaseline(state.gear, candidate)?.slot, 1)
  state.gear = saveBaseline(state.gear, second, 2)
  matchingBaseline(state.gear, second, 2)!.thresholds = { 'Fire Resistance': { current: 60, minimum: 75 } }
  state.comparisonSlots.rings = 2
  const restored = decodeState(JSON.stringify(state))
  assert.deepEqual(matchingBaselines(restored.gear, candidate).map(baselineKey), ['rings:1', 'rings:2'])
  const selected = preferredBaseline(restored, candidate)!
  assert.equal(selected.name, 'Loop Two')
  assert.equal(checkUpgrade(candidate, second, selected.thresholds)[0]?.after, 76)
  const primary = matchingBaseline(restored.gear, candidate, 1)!
  assert.equal(checkUpgrade(candidate, first, primary.thresholds)[0]?.gap, 11)
  restored.gear = saveBaseline(restored.gear, candidate, 2)
  assert.deepEqual(preferredBaseline(restored, candidate)?.thresholds, {})
  assert.deepEqual(matchingBaseline(restored.gear, candidate, 1)?.thresholds, thresholds)
  restored.gear = restored.gear.filter(entry => entry.slot !== 2)
  assert.equal(preferredBaseline(decodeState(JSON.stringify(restored)), candidate)?.slot, 1)
})

test('saved gear ignores invalid or duplicate slots and only offers comparisons for supported gear', () => {
  const currency = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb')
  const restored = decodeState(JSON.stringify({ gear: [
    { text: SAMPLE_CURRENT, slot: 3 }, { text: SAMPLE_ITEM, slot: 3 }, { text: SAMPLE_ITEM, slot: 99 },
    { text: currency.raw },
  ], comparisonSlots: { boots: 99, 'stackable currency': 1 } }))
  assert.deepEqual(restored.gear.map(baselineKey), ['boots:3', 'stackable currency:1'])
  assert.equal(preferredBaseline(restored, parseItem(SAMPLE_ITEM))?.name, 'Ash Walk')
  assert.equal(preferredBaseline(restored, currency), undefined)
  assert.deepEqual(restored.comparisonSlots, {})
  assert.throws(() => saveBaseline(restored.gear, currency), /supported piece of equipment/)
})

test('campaign migration keeps old marks and separates new characters after reload', () => {
  const state = decodeState(JSON.stringify({ checked: ['clearfell'], pinned: ['clearfell'] }))
  assert.deepEqual(activeCampaign(state).checked, ['clearfell'])
  addCampaign(state, 'Storm', 'new')
  assert.deepEqual(activeCampaign(state).checked, [])
  activeCampaign(state).checked.push('kabala')
  assert.throws(() => addCampaign(state, '  storm  ', 'duplicate'), /already exists/)
  const restored = decodeState(JSON.stringify(state))
  assert.equal(activeCampaign(restored).name, 'Storm')
  assert.deepEqual(activeCampaign(restored).checked, ['kabala'])
  restored.campaignId = 'default'
  assert.deepEqual(activeCampaign(restored).checked, ['clearfell'])
  assert.deepEqual(restored.pinned, ['clearfell'])
})

test('zone lookups and search accept game-log punctuation variants', () => {
  assert.equal(guidesForZone('  Dreadnought  ')[0]?.id, 'jamanra')
  assert.equal(guidesForZone("Jiquani's Machinarium")[0]?.id, 'blackjaw')
  assert.equal(guidesForZone('Aggorat (Past)')[0]?.id, 'sacrificial-heart')
  assert.ok(guideMatches(guidesForZone('Deshar')[0], "Tradition's toll"))
  assert.deepEqual(guidesForZone(''), [])
})

test('weapon DPS breakdown, total elemental resistance, all resistances, and PoB2 slot suggestions', () => {
  const bow = parseItem([
    'Item Class: Bows', 'Rarity: Rare', 'Storm String', 'Dualstring Bow', '--------',
    'Physical Damage: 50-100', 'Elemental Damage: 20-40 Fire, 10-30 Cold', 'Chaos Damage: 10-20',
    'Attacks per Second: 1.50', '--------',
    '+10% to all Resistances', '+20% to Fire Resistance',
  ].join('\n'))
  assert.equal(bow.physicalDps, 112.5)
  assert.equal(bow.elementalDps, 75)
  assert.equal(bow.chaosDps, 22.5)
  assert.equal(bow.weaponDps, 210)
  assert.equal(bow.stats['Chaos Resistance'], 10)
  assert.equal(bow.totalElementalResistance, 50)
  const criteria = tradeCriteria(bow)
  assert.match(criteria, /Physical DPS: 112\.5/)
  assert.match(criteria, /Elemental DPS: 75/)
  assert.match(criteria, /Total Elemental Resistance: 50%/)

  const slots = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
  assert.equal(suggestedPobSlot(bow, slots), 'Weapon 1')
  assert.equal(suggestedPobSlot({ itemClass: 'Boots' }, slots), 'Boots')
  assert.equal(suggestedPobSlot({ itemClass: 'Quivers' }, slots), 'Weapon 2')
  assert.equal(suggestedPobSlot({ itemClass: 'Rings' }, slots), 'Ring 1')
  assert.equal(suggestedPobSlot({ itemClass: 'Stackable Currency' }, slots), '')
})

test('map risk check keeps every matching line per risk group and catches PoE2 danger and caution mods', () => {
  const risks = findMapRisks([
    '{ Prefix Modifier "of Burning" (Tier: 1) }',
    'Monsters have 80% increased Critical Hit Chance',
    '+45% to Monster Critical Damage Bonus',
    'Monsters fire 2 additional Projectiles',
    'Area has patches of Burning Ground',
    'Players are Cursed with Temporal Chains',
  ])
  const crit = risks.find(r => r.id === 'crit')
  assert.equal(crit?.severity, 'high')
  assert.equal(crit?.lines.length, 2)
  assert.equal(risks[0].severity, 'high')
  assert.ok(risks.some(r => r.id === 'speed' && r.severity === 'caution'))
  assert.ok(risks.some(r => r.id === 'ground' && r.severity === 'caution' && r.lines.length === 1))
  assert.ok(risks.some(r => r.id === 'curses' && r.severity === 'caution'))
})

test('expanded PoE2 map risks cover penetration, max res, recovery, extra damage, curses, ground, and ailments', () => {
  const lethalLines = [
    '-12% maximum Player Resistances',
    'Monster Damage Penetrates 25% Elemental Resistances',
    'Monsters gain 30% of Damage as Extra Chaos Damage',
    'Players have 60% less Recovery Rate of Life and Energy Shield',
    'Players are Cursed with Elemental Weakness',
    'Players are Cursed with Vulnerability',
    'Area has patches of Chilled Ground',
    'Area has patches of Shocked Ground',
    'Monsters have 25% increased Attack, Cast and Movement Speed',
    'Monsters have 100% increased Stun Buildup',
    'Monsters have +40% to Elemental Resistances',
  ]
  const summary = summarizeMapRisks(lethalLines)
  assert.equal(summary.level, 'high')
  assert.equal(summary.verdict, 'High risk')
  assert.equal(summary.highCount, 4)
  assert.equal(summary.cautionCount, 5)
  assert.equal(summary.matchedLines, 11)
  assert.deepEqual(summary.risks.filter(r => r.severity === 'high').map(r => r.id), [
    'max-resist', 'penetration', 'recovery', 'damage',
  ])
  assert.equal(summary.risks.find(r => r.id === 'curses')?.lines.length, 2)
  assert.equal(summary.risks.find(r => r.id === 'ground')?.lines.length, 2)
  assert.ok(summary.risks.some(r => r.id === 'ailments'))
  assert.ok(summary.risks.some(r => r.id === 'tanky'))
  // Monster resistances should not falsely trigger player max-resist or penetration.
  assert.deepEqual(findMapRisks(['Monsters have +40% to Elemental Resistances']).map(r => r.id), ['tanky'])
  // ES recharge/recovery penalties should only match recovery, not reduced player defences.
  assert.deepEqual(findMapRisks(['Players have 40% less Energy Shield Recharge Rate']).map(r => r.id), ['recovery'])
  assert.deepEqual(findMapRisks(['Players have 40% less Energy Shield Recovery Rate']).map(r => r.id), ['recovery'])
  assert.deepEqual(findMapRisks(['Players have 30% less Maximum Energy Shield']).map(r => r.id), ['buff'])

  const cautionOnly = summarizeMapRisks([
    'Area has patches of Shocked Ground',
    'Players are Cursed with Vulnerability',
  ])
  assert.equal(cautionOnly.level, 'caution')
  assert.equal(cautionOnly.verdict, 'Watch out')
  assert.equal(cautionOnly.highCount, 0)
  assert.equal(cautionOnly.cautionCount, 2)
  // summarizeMapRisks also accepts precomputed risk matches.
  assert.equal(summarizeMapRisks(cautionOnly.risks).verdict, 'Watch out')

  const safe = summarizeMapRisks(['25% increased Pack Size', '40% increased Waystone Drop Chance'])
  assert.equal(safe.level, 'safe')
  assert.equal(safe.verdict, 'Safe')
  assert.equal(safe.risks.length, 0)
})

test('trade criteria includes weapon DPS floor, key totals, clean explicit lines, and starting-point note', () => {
  const bow = parseItem([
    'Item Class: Bows', 'Rarity: Rare', 'Storm String', 'Dualstring Bow', '--------',
    'Physical Damage: 50-100', 'Elemental Damage: 20-40 Fire, 10-30 Cold',
    'Attacks per Second: 1.50', '--------', 'Item Level: 82', '--------',
    '{ Prefix Modifier "Flaring" (Tier: 1) }', 'Adds 20(18-24) to 40(36-45) Fire Damage',
    '{ Suffix Modifier "of the Tempest" (Tier: 2) }', '+28(25-30)% to Lightning Resistance',
    '+45 to Spirit', '+62 to maximum Life',
  ].join('\n'))
  const criteria = tradeCriteria(bow)
  assert.match(criteria, /Item class: Bows/)
  assert.match(criteria, /Base: Dualstring Bow/)
  assert.match(criteria, /Item level: 82/)
  assert.match(criteria, /Weapon DPS: 187\.5 \(suggested min ~159\)/)
  assert.match(criteria, /Maximum Life: 62/)
  assert.match(criteria, /Spirit: 45/)
  assert.match(criteria, /Top explicit modifiers:/)
  assert.match(criteria, /- Adds 20 to 40 Fire Damage/)
  assert.match(criteria, /- \+28% to Lightning Resistance/)
  assert.match(criteria, /starting points/i)

  const bootsCriteria = tradeCriteria(parseItem(SAMPLE_ITEM))
  assert.match(bootsCriteria, /Total Elemental Resistance: 45%/)
  assert.match(bootsCriteria, /Maximum Life: 48/)
  assert.match(bootsCriteria, /Movement Speed: 20%/)
  assert.match(bootsCriteria, /- 20% increased Movement Speed/)
  assert.match(bootsCriteria, /starting points/i)

  const currency = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nRight click this item then left click a magic, rare or unique item to apply it.')
  assert.doesNotMatch(tradeCriteria(currency), /Top explicit modifiers:/)
})

test('build map-risk profiles mute ignored risks and build compact PoE2 stash regexes', () => {
  const mods = ['Players cannot Regenerate Life, Mana or Energy Shield', 'Area has patches of Burning Ground']
  const full = summarizeMapRisks(mods)
  assert.equal(full.level, 'high')
  assert.equal(full.risks.length, 2)

  const muted = summarizeMapRisks(mods, ['recovery'])
  assert.equal(muted.level, 'caution')
  assert.deepEqual(muted.risks.map(r => r.id), ['ground'])
  assert.deepEqual(muted.ignoredRisks.map(r => r.id), ['recovery'])

  const allMuted = summarizeMapRisks(mods, ['recovery', 'ground'])
  assert.equal(allMuted.level, 'safe')
  assert.match(allMuted.detail, /2 ignored for your build/)

  const avoid = buildStashRegex(['max-resist', 'recovery', 'crit'], 'avoid')
  assert.equal(avoid.regex, '!"max.*res|life.*recov|regen|leech|flask char|critical hit c|critical dam"')
  assert.equal(avoid.overLimit, false)
  const match = buildStashRegex(['max-resist', 'crit'], 'match')
  assert.equal(match.regex, '"max.*res|critical hit c|critical dam"')
  const allRules = buildStashRegex(mapRiskRules.map(r => r.id), 'avoid')
  assert.equal(allRules.overLimit, false, 'all built-in rules fit within PoE2 250-char stash search limit')

  // PoE2 1.0 Extra Damage prefixes omit trailing "Damage", and Bleeding/Ailment Application must match.
  for (const mod of [
    'Monsters deal 30% of Damage as Extra Chaos',
    'Monsters deal 28% of Damage as Extra Cold',
    'Monsters deal 29% of Damage as Extra Fire',
    'Monsters deal 27% of Damage as Extra Lightning',
    'Monsters have 25% chance to inflict Bleeding on Hit',
    'Monster have 40% increased Elemental Ailment Application',
  ]) {
    assert.ok(findMapRisks([mod]).length > 0, `expected risk match for: ${mod}`)
  }
  const avoidRe = new RegExp(allRules.regex.slice(2, -1), 'i')
  assert.equal(avoidRe.test('Monsters deal 30% of Damage as Extra Chaos'), true)
  assert.equal(avoidRe.test('Monsters have 25% chance to inflict Bleeding on Hit'), true)
  assert.equal(avoidRe.test('Players have 25% reduced Extra Damage from Critical Hits'), false)
  assert.equal(avoidRe.test('Players have 40% less Cooldown Recovery Rate'), false)
  assert.equal(avoidRe.test('Monsters have 40% increased Stun Threshold'), false)
  assert.equal(avoidRe.test('Monster Damage Penetrates 15% Elemental Resistances'), true)
})

test('smart PoE2 trade search builds fair stat ranges and verified IDs', () => {
  assert.deepEqual(smartRange(25, 'resist'), { min: 21, max: 29 })
  assert.deepEqual(smartRange(81, 'flat'), { min: 70, max: 92 })
  assert.deepEqual(smartRange(30, 'move'), { min: 25, max: 35 })
  assert.deepEqual(smartRange(2, 'level'), { min: 2 })

  const gloves = parseItem(`Item Class: Gloves
Rarity: Rare
Blight Talons
Opulent Gloves
--------
Quality: +20% (augmented)
Energy Shield: 108 (augmented)
--------
Item Level: 83
--------
+81 to maximum Life
+25% to Fire Resistance
+2 to Level of all Projectile Skills
14% increased Attack Speed`)
  const search = buildSmartTradeSearch(gloves, 'Forbidden Rites')
  assert.match(search.url, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Forbidden%20Rites\?q=/)
  const decoded = JSON.parse(decodeURIComponent(search.url.split('?q=')[1]))
  assert.equal(decoded.query.status.option, 'securable')
  assert.equal(decoded.query.filters.type_filters.filters.category.option, 'armour.gloves')
  assert.deepEqual(decoded.query.filters.equipment_filters.filters.es, { min: 95, max: 121 })
  const groups: { filters: { id: string; value: { min: number; max?: number } }[] }[] = decoded.query.stats
  const statFilters = groups.flatMap(group => group.filters)
  assert.deepEqual(statFilters.find(f => f.id === 'explicit.stat_1202301673')?.value, { min: 2 })
  assert.deepEqual(statFilters.find(f => f.id === 'pseudo.pseudo_total_elemental_resistance')?.value, { min: 21, max: 29 })
  assert.deepEqual(statFilters.find(f => f.id === 'pseudo.pseudo_total_life')?.value, { min: 70, max: 92 })
  assert.match(search.summary, /Total Elemental Resistance: 21%–29%/)

})

test('decodeState upgrades legacy overlay sizes while preserving other item preferences', () => {
  const saved = {
    inspected: SAMPLE_ITEM,
    inspectOnPaste: false,
    keepRecentItems: false,
    shortcut: 'Ctrl+Alt+I',
    economyShortcut: 'Ctrl+Alt+E',
    logPath: 'D:/Games/Path of Exile 2/logs/Client.txt',
    pinned: ['sample-guide'],
    ignoredMapRisks: ['max-resist'],
  }
  const expected = { ...decodeState(null), ...saved, overlaySize: 'large' }
  for (const overlaySize of ['small', 'medium', 'invalid', 'large', null]) {
    assert.deepEqual(decodeState(JSON.stringify({ ...saved, overlaySize })), expected)
  }
})

test('extractTradeCandidates supports Tight/Fair/Wide tolerances, Ctrl+Alt+C groups, and selective trade tuning', () => {
  assert.deepEqual(smartRange(25, 'resist', 'tight'), { min: 22, max: 28 })
  assert.deepEqual(smartRange(25, 'resist', 'fair'), { min: 21, max: 29 })
  assert.deepEqual(smartRange(25, 'resist', 'wide'), { min: 19, max: 31 })
  assert.deepEqual(smartRange(81, 'flat', 'tight'), { min: 73, max: 89 })
  assert.deepEqual(smartRange(81, 'flat', 'wide'), { min: 61, max: 101 })
  assert.deepEqual(smartRange(108, 'defense', 'tight'), { min: 99, max: 117 })
  assert.deepEqual(smartRange(108, 'defense', 'wide'), { min: 81, max: 135 })
  assert.deepEqual(smartRange(2, 'level', 'wide'), { min: 2 })

  const advancedGloves = parseItem([
    'Item Class: Gloves', 'Rarity: Rare', 'Blight Talons', 'Opulent Gloves', '--------',
    'Energy Shield: 108 (augmented)', '--------', 'Item Level: 83', '--------',
    '{ Implicit Modifier }', '10% increased Attack Speed', '--------',
    '{ Fractured Prefix Modifier "Vigorous" (Tier: 2) }', '+81(70-84) to maximum Life',
    '{ Prefix Modifier "Flaring" (Tier: 1) }', 'Adds 14(12-16) to 26(22-30) Fire Damage to Attacks',
    '{ Suffix Modifier "of the Tempest" (Tier: 2) }', '+25(21-29)% to Fire Resistance',
    '{ Desecrated Suffix Modifier "of Skill" (Tier: 1) }', '+2(2-2) to Level of all Projectile Skills',
    '{ Crafted Suffix Modifier "of Mastery" }', '14(14-16)% increased Attack Speed',
  ].join('\n'))

  const tight = extractTradeCandidates(advancedGloves, 'tight')
  const fair = extractTradeCandidates(advancedGloves, 'fair')
  const wide = extractTradeCandidates(advancedGloves, 'wide')

  assert.equal(fair.category, 'armour.gloves')
  assert.equal(fair.base, 'Opulent Gloves')
  assert.deepEqual(fair.defense, { id: 'es', label: 'Energy Shield', value: { min: 95, max: 121 } })
  assert.deepEqual(tight.defense?.value, { min: 99, max: 117 })
  assert.deepEqual(wide.defense?.value, { min: 81, max: 135 })
  assert.equal(fair.dps, undefined)

  // Both copied rolls stay selectable and compare against verified global Attack Speed origins.
  assert.deepEqual(fair.stats.find(s => s.id === 'explicit.stat_681332047')?.value, { min: 8, max: 12 })
  assert.deepEqual(fair.stats.find(s => s.id === 'crafted.stat_681332047')?.value, { min: 12, max: 16 })
  assert.deepEqual(tight.stats.find(s => s.id === 'pseudo.pseudo_total_fire_resistance')?.value, { min: 22, max: 28 })
  assert.deepEqual(wide.stats.find(s => s.id === 'pseudo.pseudo_total_fire_resistance')?.value, { min: 19, max: 31 })
  assert.deepEqual(fair.stats.find(s => s.id === 'explicit.stat_1202301673')?.value, { min: 2 })
  assert.deepEqual(fair.stats.find(s => s.id === 'explicit.stat_1573130764')?.value, { min: 17, max: 23 })

  // Selective stat toggling, exact base matching, defense suppression, and corrupted filter
  const tuned = buildSmartTradeSearch(advancedGloves, 'Standard', {
    tolerance: 'wide',
    selectedIds: ['explicit.stat_1202301673', 'pseudo.pseudo_total_fire_resistance'],
    includeDefense: false,
    matchBase: true,
    corrupted: 'no',
  })
  const decoded = JSON.parse(decodeURIComponent(tuned.url.split('?q=')[1]))
  assert.equal(decoded.query.type, 'Opulent Gloves')
  assert.equal(decoded.query.filters.type_filters.filters.category, undefined)
  assert.equal(decoded.query.filters.type_filters.filters.rarity.option, 'nonunique')
  assert.equal(decoded.query.filters.equipment_filters, undefined)
  assert.equal(decoded.query.filters.misc_filters.filters.corrupted.option, 'false')
  assert.deepEqual(decoded.query.stats, [
    { type: 'and', filters: [{ id: 'pseudo.pseudo_total_fire_resistance', value: { min: 19, max: 31 } }] },
    { type: 'count', value: { min: 1 }, filters: ['explicit', 'fractured', 'desecrated'].map(pool =>
      ({ id: pool + '.stat_1202301673', value: { min: 2 } })) },
  ])
  assert.match(tuned.summary, /Base: Opulent Gloves/)
  assert.match(tuned.summary, /Corrupted: No/)
  assert.match(tuned.summary, /Fire Resistance: 19%–31%/)

  // Empty selectedIds omits stats cleanly while honoring DPS toggle on weapons
  const bow = parseItem([
    'Item Class: Bows', 'Rarity: Rare', 'Storm String', 'Dualstring Bow', '--------',
    'Physical Damage: 50-100', 'Attacks per Second: 1.50', '--------',
    '+25% to Fire Resistance',
  ].join('\n'))
  assert.equal(extractTradeCandidates(bow).dps?.label, 'Weapon DPS')
  const noDpsNoStats = buildSmartTradeSearch(bow, 'Standard', { selectedIds: [], includeDps: false })
  const decodedBow = JSON.parse(decodeURIComponent(noDpsNoStats.url.split('?q=')[1]))
  assert.equal(decodedBow.query.stats, undefined)
  assert.equal(decodedBow.query.filters.equipment_filters, undefined)
})

test('openAffixSummary reports observed prefix/suffix slots only for tagged rares and highlights roll tiers', async () => {
  const { itemCard, openAffixSummary } = await import('../src/item-card')
  // Plain Ctrl+C rare without P/S metadata must return undefined (never guess)
  const plainRare = parseItem(SAMPLE_ITEM)
  assert.equal(openAffixSummary(plainRare), undefined)

  // Magic item with tags must return undefined
  const taggedMagic = parseItem([
    'Item Class: Boots', 'Rarity: Magic', 'Swift Wrapped Sandals', '--------',
    '{ Prefix Modifier "Swift" (Tier: 1) }', '25(25-30)% increased Movement Speed',
  ].join('\n'))
  assert.equal(openAffixSummary(taggedMagic), undefined)

  // Tagged rare with 2 prefixes, 3 suffixes, plus implicit & rune (which must not count as P/S)
  const openPrefixRare = parseItem([
    'Item Class: Gloves', 'Rarity: Rare', 'Blight Talons', 'Opulent Gloves', '--------',
    '{ Implicit Modifier }', '+10 to maximum Energy Shield', '--------',
    '{ Rune Modifier }', '+12% to Cold Resistance', '--------',
    '{ Fractured Prefix Modifier "Vigorous" (Tier: 1) }', '+83(70-84) to maximum Life',
    '{ Prefix Modifier "Glimmering" (Tier: 2) }', '+40(35-45) to maximum Energy Shield',
    '{ Suffix Modifier "of the Hearth" (Tier: 2) }', '+25(21-29)% to Fire Resistance',
    '{ Suffix Modifier "of the Tempest" (Tier: 3) }', '+14(14-16)% to Lightning Resistance',
    '{ Suffix Modifier "of Skill" (Tier: 1) }', '+2(2-2) to Level of all Projectile Skills',
  ].join('\n'))
  assert.deepEqual(openAffixSummary(openPrefixRare), {
    prefixes: 2,
    suffixes: 3,
    openPrefixes: 1,
    openSuffixes: 0,
  })
  const openCardHtml = itemCard(openPrefixRare, true)
  assert.match(openCardHtml, /2P\/3S · 1 open P/)
  // Roll-tier classes on .mod-num spans: 83/70-84 (93% -> high), 40/35-45 (50% -> mid), 14/14-16 (0% -> low)
  assert.match(openCardHtml, /<span class="mod-num is-roll-high">\+83<\/span><span class="mod-range">\(70-84\)<\/span>/)
  assert.match(openCardHtml, /<span class="mod-num is-roll-mid">\+40<\/span><span class="mod-range">\(35-45\)<\/span>/)
  assert.match(openCardHtml, /<span class="mod-num is-roll-low">\+14<\/span><span class="mod-range">\(14-16\)<\/span>%/)
  assert.match(openCardHtml, /<span class="mod-num is-roll-high">\+2<\/span><span class="mod-range">\(2-2\)<\/span>/)

  // Full 3P/3S rare shows Full 3P/3S pill
  const fullRare = parseItem(openPrefixRare.raw + '\n{ Prefix Modifier "Flaring" (Tier: 1) }\nAdds 10 to 20 Fire Damage to Attacks')
  assert.deepEqual(openAffixSummary(fullRare), { prefixes: 3, suffixes: 3, openPrefixes: 0, openSuffixes: 0 })
  assert.match(itemCard(fullRare, true), /Full 3P\/3S/)

  // Rare Jewel caps at 2P/2S
  const fullJewel = parseItem([
    'Item Class: Jewels', 'Rarity: Rare', 'Blight Eye', 'Sapphire', '--------',
    '{ Prefix Modifier "A" (Tier: 1) }', '12% increased Cold Damage',
    '{ Prefix Modifier "B" (Tier: 1) }', '10% increased Maximum Energy Shield',
    '{ Suffix Modifier "C" (Tier: 1) }', '8% increased Cast Speed',
    '{ Suffix Modifier "D" (Tier: 1) }', '+12% to Cold Resistance',
  ].join('\n'))
  assert.deepEqual(openAffixSummary(fullJewel), { prefixes: 2, suffixes: 2, openPrefixes: 0, openSuffixes: 0 })
})

test('advanced affix headers retain their metadata and badges for tagged special suffixes', async () => {
  const { itemCard, openAffixSummary } = await import('../src/item-card')
  for (const kind of ['crafted', 'fractured', 'desecrated'] as const) {
    const item = parseItem([
      'Item Class: Boots', 'Rarity: Rare', 'Storm Stride', 'Steeltoe Boots', '--------',
      '{ Prefix Modifier "Vigorous" }', '+82 to maximum Life',
      '{ Prefix Modifier "Swift" }', '30% increased Movement Speed',
      '{ Suffix Modifier "of the Hearth" }', '+25% to Fire Resistance',
      '{ Suffix Modifier "of Frost" }', '+27% to Cold Resistance',
      '{ Suffix Modifier "of the Tempest" (Tier: 3) }', `+26(22-28)% to Lightning Resistance (${kind})`,
    ].join('\n'))
    assert.deepEqual(item.modifierGroups.at(-1), {
      kind, affix: 'suffix', name: 'of the Tempest', tier: 3, lines: ['+26(22-28)% to Lightning Resistance'],
    })
    assert.deepEqual(openAffixSummary(item), { prefixes: 2, suffixes: 3, openPrefixes: 1, openSuffixes: 0 })
    const html = itemCard(item, true)
    assert.match(html, /2P\/3S · 1 open P/)
    const row = html.match(new RegExp(`<li class="mod-kind-${kind}"[^>]*>(.*?)</li>`))?.[1] ?? ''
    assert.match(row, /class="mod-badges".*>S<.*>T3</)
    const draft = buildPriceCheckDraft(item)
    assert.equal(draft.prefixCount, 2)
    assert.equal(draft.suffixCount, 3)
    assert.equal(draft.stats.find(stat => stat.key === 'pseudo:empty-prefix')?.rolled, 1)
    assert.ok(!draft.stats.some(stat => stat.key === 'pseudo:empty-suffix'))
    const stat = draft.stats.find(stat => stat.pool === kind)
    assert.equal(stat?.affix, 'suffix')
    assert.equal(stat?.modName, 'of the Tempest')
    assert.equal(stat?.tier, 3)
  }
})

test('Waystone risk detection matches advanced rolls and preserves the original copied lines', () => {
  const lines = [
    'Monsters Penetrate 20(15-25)% Elemental Resistances (explicit)',
    'Monsters Penetrate 30 (+25–+35)% Chaos Resistance (fractured) (augmented)',
  ]
  const matches = findMapRisks(['{ Suffix Modifier }', ...lines.map(line => `  ${line}  `), '20(15-25)% increased Pack Size'])
  assert.deepEqual(matches.map(({ id, line, lines: matched }) => ({ id, line, matched })), [
    { id: 'penetration', line: lines[0], matched: lines },
  ])
})

test('itemStatHighlights surfaces Waystone Tier, Item Rarity, Waystone Drop, Pack Size, and Revives honestly', async () => {
  const { itemStatHighlights } = await import('../src/item-card')
  const fullWaystone = parseItem([
    'Item Class: Waystones', 'Rarity: Rare', 'Sorrow Path', 'Waystone (Tier 15)', '--------',
    'Waystone Tier: 15',
    'Revives Available: 1',
    'Monster Pack Size: +24% (augmented)',
    'Item Rarity: +85% (augmented)',
    'Waystone Drop Chance: +210% (augmented)',
    '--------',
    'Item Level: 79',
    '--------',
    '15% increased Pack Size',
    '60% increased Rarity of Items found in this Area',
    '120% increased Waystone Drop Chance',
  ].join('\n'))
  assert.deepEqual(itemStatHighlights(fullWaystone), [
    { label: 'Waystone Tier', value: 'T15', glyph: 'bolt' },
    { label: 'Item Rarity', value: '+85%', glyph: 'coins' },
    { label: 'Waystone Drop', value: '+210%', glyph: 'coins' },
  ])

  const packAndRevivesWaystone = parseItem([
    'Item Class: Waystones', 'Rarity: Rare', 'Dread Keep', 'Waystone (Tier 14)', '--------',
    'Revives Available: 2',
    '--------',
    '18(15-20)% increased Pack Size',
    'Monsters deal 20% extra Fire Damage',
  ].join('\n'))
  assert.deepEqual(itemStatHighlights(packAndRevivesWaystone), [
    { label: 'Waystone Tier', value: 'T14', glyph: 'bolt' },
    { label: 'Pack Size', value: '+18%', glyph: 'pulse' },
    { label: 'Revives', value: '2', glyph: 'shield' },
  ])
})

test('parseItem extracts catalyst quality and Waystone header properties out of modifiers', () => {
  const breachRing = parseItem([
    'Item Class: Rings', 'Rarity: Rare', 'Storm Finger', 'Breach Ring', '--------',
    'Quality (Attack Modifiers): +50% (augmented)', '--------',
    'Requirements:', 'Level: 64', '--------', 'Item Level: 82', '--------',
    'Adds 12 to 24 Physical Damage to Attacks',
    '+120 to maximum Life',
  ].join('\n'))
  assert.equal(breachRing.properties.Quality, '+50% (augmented)')
  assert.ok(!breachRing.modifiers.some(line => /^Quality/i.test(line)))

  const waystone = parseItem([
    'Item Class: Waystones', 'Rarity: Rare', 'Foul Crag', 'Waystone (Tier 15)', '--------',
    'Waystone Tier: 15',
    'Revives Available: 2',
    'Monster Pack Size: +32% (augmented)',
    'Item Rarity: +85% (augmented)',
    'Item Quantity: +15% (augmented)',
    'Waystone Drop Chance: +240% (augmented)',
    '--------',
    '100% increased Effect of Waystone Modifiers',
  ].join('\n'))
  assert.equal(waystone.properties['Item Rarity'], '+85% (augmented)')
  assert.equal(waystone.properties['Item Quantity'], '+15% (augmented)')
  assert.equal(waystone.properties['Monster Pack Size'], '+32% (augmented)')
  assert.equal(waystone.properties['Waystone Drop Chance'], '+240% (augmented)')
  assert.equal(waystone.properties['Revives Available'], '2')
  assert.deepEqual(waystone.modifiers, ['100% increased Effect of Waystone Modifiers'])

  const barya = parseItem([
    'Item Class: Trial Coins', 'Rarity: Currency', 'Djinn Barya', '--------',
    'Area Level: 80', 'Number of Trials: 4', '--------',
    'Travel to the Trial of the Sekhemas by using this item at the Relic Altar.',
  ].join('\n'))
  assert.equal(barya.properties['Area Level'], '80')
  assert.equal(barya.properties['Number of Trials'], '4')
  assert.ok(!barya.modifiers.some(line => /^(?:Area Level|Number of Trials)/i.test(line)))
})

test('Full audit item regressions: unmet requirements, elemental weapon DPS, Twice Corrupted, Spirit %, Set III slots, Sanctified groups, and equipGap', async () => {
  const { itemCard, itemStatHighlights } = await import('../src/item-card')
  const { isCorruptedItem } = await import('../src/items')

  const unmetItem = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'Gale Tread', 'Wrapped Sandals', '--------',
    'Requires: Level 72 (unmet), 115 (unmet) Str, 60 (augmented) (unmet) Dex', '--------',
    '+30 to maximum Life',
  ].join('\n'))
  assert.deepEqual(unmetItem.requirements, { Level: 72, Strength: 115, Dexterity: 60 })

  const eleBow = parseItem([
    'Item Class: Bows', 'Rarity: Rare', 'Storm Arc', 'Gemini Bow', '--------',
    'Physical Damage: 50-100',
    'Fire Damage: 20-40',
    'Cold Damage: 10-30',
    'Elemental Damage: 15-25 (lightning)',
    'Attacks per Second: 1.50', '--------',
    '+20% to Fire Resistance',
  ].join('\n'))
  assert.equal(eleBow.physicalDps, 112.5)
  assert.equal(eleBow.elementalDps, 105)
  assert.equal(eleBow.weaponDps, 217.5)
  assert.ok(!eleBow.modifiers.some(m => /^(?:Fire|Cold|Lightning) Damage:/i.test(m)))

  const doubleCorrupt = parseItem([
    'Item Class: Rings', 'Rarity: Rare', 'Blood Loop', 'Ruby Ring', '--------',
    '{ Prefix Modifier "Vigorous" (Tier: 1) }', '+80 to maximum Life (sanctified)',
    '14% increased Attack Speed (explicit)', '--------',
    'Twice Corrupted',
  ].join('\n'))
  assert.ok(doubleCorrupt.flags.includes('Twice Corrupted'))
  assert.ok(isCorruptedItem(doubleCorrupt))
  assert.ok(!doubleCorrupt.modifiers.includes('Twice Corrupted'))
  assert.equal(doubleCorrupt.modifierGroups[0].kind, 'sanctified')
  assert.equal(doubleCorrupt.modifierGroups[0].affix, 'prefix')
  assert.equal(doubleCorrupt.modifierGroups[0].tier, 1)
  assert.ok(itemStatHighlights(doubleCorrupt).some(h => h.label === 'Attack Speed' && h.value === '+14%'))
  assert.match(itemCard(doubleCorrupt, false, true), /is-danger">Twice Corrupted</)

  const sceptre = parseItem([
    'Item Class: Sceptres', 'Rarity: Rare', 'Soul Rod', 'Rattling Sceptre', '--------',
    'Spirit: 150 (augmented)', '--------',
    '50% increased Spirit',
  ].join('\n'))
  assert.equal(sceptre.stats.Spirit, 150)
  assert.ok(!sceptre.uncertainStats.has('Spirit'))

  assert.equal(suggestedPobSlot(parseItem(SAMPLE_ITEM.replace('Boots', 'Rings')), ['Ring 3']), 'Ring 3')
  assert.equal(suggestedPobSlot(parseItem(SAMPLE_ITEM.replace('Boots', 'Shields')), ['Weapon 1 Set 3', 'Weapon 2 Set 3']), 'Weapon 2 Set 3')
  assert.equal(suggestedPobSlot(parseItem(SAMPLE_ITEM.replace('Boots', 'Bows')), ['Weapon 1 Set 3', 'Weapon 2 Set 3']), 'Weapon 1 Set 3')

  const equippedBoots = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'Old Walk', 'Wrapped Sandals', '--------',
    'Requirements:', 'Str: 20', '--------',
    '+20 to Strength',
  ].join('\n'))
  const uncertainBoots = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'New Walk', 'Wrapped Sandals', '--------',
    'Requirements:', 'Str: 80', '--------',
    '+10% increased Attributes',
  ].join('\n'))
  const checks = checkUpgrade(uncertainBoots, equippedBoots, { Strength: { current: 70, minimum: 60 } })
  const strCheck = checks.find(c => c.key === 'Strength')!
  assert.equal(strCheck.equipGap, 30)
  assert.equal(strCheck.after, undefined)
})

test('loot highlight preview is additive, exact and shows unknown sample data honestly', () => {
  const text = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nItem Level: 74'
  const input = { itemClass: 'Boots', rarity: 'Rare', level: '70', style: 'jade', text }
  const built = previewLootHighlight(input)
  assert.equal(built.sample?.verdict, 'Highlighted')
  assert.match(built.rule ?? '', /^Show$/m)
  assert.match(built.rule ?? '', /Class == "Boots"\n    Rarity == Rare\n    ItemLevel >= 70/)
  assert.doesNotMatch(built.rule ?? '', /^(Hide|Import|Continue)\b/m)
  assert.equal(previewLootHighlight({ ...input, level: '75' }).sample?.verdict, 'Unchanged')
  assert.equal(previewLootHighlight({ ...input, text: text.split('\n--------')[0] }).sample?.verdict, 'Not enough item data')
  assert.equal(previewLootHighlight({ ...input, itemClass: 'Boots"\nHide' }).rule, undefined)
  assert.equal(previewLootHighlight({ ...input, itemClass: '', rarity: '', level: '' }).rule, undefined)
  assert.equal(previewLootHighlight({ ...input, text: text + '\n' + text }).sample, undefined)
})

test('PoE2DB lookup uses item names for copied gems and currency, not plated names for Waystones', () => {
  assert.equal(poe2dbItemReference({ itemClass: 'Skill Gems', name: 'Ice Shot', rarity: 'Gem', flags: [] }), 'https://poe2db.tw/us/Ice_Shot')
  assert.equal(poe2dbItemReference({ itemClass: 'Stackable Currency', name: 'Divine Orb', rarity: 'Currency', flags: [] }), 'https://poe2db.tw/us/Divine_Orb')
  assert.equal(poe2dbItemReference({ itemClass: 'Waystones', name: 'Example', base: 'Waystone (Tier 15)', rarity: 'Rare', flags: [] }), 'https://poe2db.tw/us/Waystones')
  assert.equal(poe2dbItemReference({ itemClass: 'Helmets', name: 'Felt Cap', base: 'Felt Cap', rarity: 'Unique', flags: ['Unidentified'] }), 'https://poe2db.tw/us/Felt_Cap')
})

test('craft inventory import checks equal copies, malformed structures and bundle version before write', () => {
  const raw = 'Item Class: Rings\nRarity: Normal\nRuby Ring\n--------\nItem Level: 75'
  const bundle = (items: unknown, version = 1) => JSON.stringify({ kind: 'lumina-craft-inventory', version, items })
  assert.deepEqual(decodeCraftInventoryImport(bundle([{ raw, note: 'Base for resists' }, { raw: raw.replaceAll('\n', '\r\n'), note: 'Duplicate' }])), [{ raw, note: 'Base for resists' }])
  assert.throws(() => decodeCraftInventoryImport(bundle([{ raw }], 2)))
  assert.throws(() => decodeCraftInventoryImport(bundle([{ raw } , { raw: 'untrusted' }])))
  assert.throws(() => decodeCraftInventoryImport(bundle([{ raw: raw + '\n' + raw }])))
  assert.throws(() => decodeCraftInventoryImport(bundle([{ raw, note: 'two\nlines' }])))
  assert.throws(() => decodeCraftInventoryImport(bundle(Array(31).fill({ raw }))))
})

test('craft Simulator handoff transfers fully priced materials, never a starting base cost or partial total', () => {
  const plan: CraftBudget = { name:'Ring plan', currency:'Chaos Orb', league:'Standard', attempts:3, hitChance:25,
    baseCost:{amount:100,currency:'Chaos Orb'}, materials:[{name:'Regal Orb',count:2,price:{amount:5,currency:'Chaos Orb'}}] }
  const seed = craftBudgetSimulatorSeed(plan, evaluateCraftBudget(plan))
  assert.equal(seed?.attemptCost, 10)
  assert.equal(seed?.attempts, 3)
  assert.equal(seed?.probabilityPercent, 25)
  assert.match(seed?.source ?? '', /materials only/)
  const partial = { ...plan, materials: [...plan.materials, {name:'Exalted Orb',count:1}] }
  assert.equal(craftBudgetSimulatorSeed(partial, evaluateCraftBudget(partial)), undefined)
  assert.equal(craftBudgetSimulatorSeed({...plan, attempts:10001}, evaluateCraftBudget(plan)), undefined)
})

test('saved emulator plans remain hypothetical and derive only observed path material counts', () => {
  const a = { operation:'transmute', affix:'Frosted', side:'prefix', lines:['Adds (1-2) Cold Damage'] }
  const plan = { id:'11111111-1111-1111-1111-111111111111',base:'Sapphire Ring',itemLevel:35,steps:[a, { ...a, operation:'annul' }, a] }
  const wrap = (plans: unknown, version = 1) => JSON.stringify({ kind:'lumina-craft-preview-plans',version,plans })
  const [imported] = decodeSavedCraftPlanImport(wrap([plan]))
  assert.deepEqual(savedCraftPlanMaterials(imported), [{name:'Orb of Transmutation',count:2},{name:'Orb of Annulment',count:1}])
  assert.match(savedCraftPlanText(imported), /hypothetical preview, not an observed item/)
  const starting = {rarity:'Rare',raw:'private original envelope',modifiers:[{affix:'Frosted',side:'prefix',lines:['Adds 1 to 3 Cold Damage']}]}
  const [observedPlan] = decodeSavedCraftPlanImport(wrap([{...plan,starting}]))
  assert.deepEqual(observedPlan.starting,{rarity:'Rare',modifiers:starting.modifiers})
  assert.match(savedCraftPlanText(observedPlan),/Copied starting state: Rare/)
  assert.doesNotMatch(savedCraftPlanText(observedPlan),/private original envelope/)
  assert.deepEqual(savedCraftPlanMaterials(observedPlan),savedCraftPlanMaterials(imported))
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,starting:{rarity:'Magic',modifiers:[...starting.modifiers,...starting.modifiers]}}])),/starting state exceeds/i)

  assert.throws(() => decodeSavedCraftPlanImport(wrap([plan, plan])))
  assert.throws(() => decodeSavedCraftPlanImport(wrap([{ ...plan, steps:[{ ...a, operation:'chaos-invented' }] }])))
  assert.throws(() => decodeSavedCraftPlanImport(wrap([{ ...plan, itemLevel:0 }])))
  assert.throws(() => decodeSavedCraftPlanImport(wrap([plan], 2)))
  const [chaos] = decodeSavedCraftPlanImport(wrap([{ ...plan, steps:[{ ...a, operation:'chaos', removed:'Heated' }] }]))
  assert.match(savedCraftPlanText(chaos), /Chaos Orb: Replace Heated with Frosted/)
  const [advanced] = decodeSavedCraftPlanImport(wrap([{...plan,itemLevel:70,steps:[
    {...a,operation:'perfectTransmute'},{...a,operation:'perfectChaos',removed:'Heated'},
  ]}]))
  assert.deepEqual(savedCraftPlanMaterials(advanced), [{name:'Perfect Orb of Transmutation',count:1},{name:'Perfect Chaos Orb',count:1}])
  assert.match(savedCraftPlanText(advanced), /Perfect Chaos Orb: Replace Heated with Frosted/)
  const [lockPlan] = decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...a,operation:'fracture'}]}]))
  assert.deepEqual(savedCraftPlanMaterials(lockPlan), [{name:'Fracturing Orb',count:1}])
  assert.match(savedCraftPlanText(lockPlan), /Fracturing Orb: Lock Frosted/)
  const [greaterAnnul] = decodeSavedCraftPlanImport(wrap([{...plan,steps:[
    {...a,operation:'annul',actionOmen:'greater',secondRemoval:'Heated'},
  ]}]))
  assert.deepEqual(savedCraftPlanMaterials(greaterAnnul), [{name:'Orb of Annulment',count:1},{name:'Omen of Greater Annulment',count:1}])
  assert.match(savedCraftPlanText(greaterAnnul), /Remove Frosted and Heated/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...a,operation:'annul',actionOmen:'greater'}]}])),/second removal/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...a,operation:'exalt',actionOmen:'greater',secondRemoval:'Heated'}]}])),/action Omen/)
  const doubleExalt = {...a,operation:'exalt',actionOmen:'greater',additionalAffixes:[{affix:'Heated',side:'suffix',lines:['Fire']}]}
  const [greaterExalt] = decodeSavedCraftPlanImport(wrap([{...plan,steps:[doubleExalt]}]))
  assert.deepEqual(savedCraftPlanMaterials(greaterExalt), [{name:'Exalted Orb',count:1},{name:'Omen of Greater Exaltation',count:1}])
  assert.match(savedCraftPlanText(greaterExalt), /Add Frosted \/ Heated/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...doubleExalt,additionalAffixes:[]}]}])),/two selected affixes/)



  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...a,operation:'perfectTransmute'}]}])),/higher item level/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,itemLevel:70,steps:[{...a,operation:'perfectChaos'}]}])),/malformed step/)

  assert.deepEqual(savedCraftPlanMaterials(chaos), [{name:'Chaos Orb',count:1}])
  assert.throws(() => decodeSavedCraftPlanImport(wrap([{ ...plan, steps:[{ ...a, operation:'chaos' }] }])))
  const [alchemy] = decodeSavedCraftPlanImport(wrap([{ ...plan, whyValues: ['Frosted: 3 hypothetical'], steps:[{
    ...a, operation:'alchemy',
    additionalAffixes:[{ ...a, affix:'Charged', side:'suffix' },{ ...a, affix:'Heated', side:'suffix' },{ ...a,affix:'Sharp' }],
  }] }]))
  assert.deepEqual(savedCraftPlanMaterials(alchemy), [{name:'Orb of Alchemy',count:1}])
  assert.match(savedCraftPlanText(alchemy), /Frosted \/ Charged \/ Heated \/ Sharp/)
  assert.match(savedCraftPlanText(alchemy), /Manually selected hypothetical values/)
  const omenStep = { ...alchemy.steps[0], alchemyOmen:'prefix',
    additionalAffixes:alchemy.steps[0].additionalAffixes!.map((mod, index)=>({...mod,side:index === 0 ? 'suffix' : 'prefix'})) }
  const [withOmen] = decodeSavedCraftPlanImport(wrap([{ ...alchemy, steps:[omenStep] }]))
  assert.equal(withOmen.steps[0].alchemyOmen,'prefix')
  assert.deepEqual(savedCraftPlanMaterials(withOmen), [{name:'Orb of Alchemy',count:1},{name:'Omen of Sinistral Alchemy',count:1}])
  assert.match(savedCraftPlanText(withOmen), /Orb of Alchemy \+ Omen of Sinistral Alchemy/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...alchemy,steps:[{...omenStep,alchemyOmen:'suffix'}]}])),/affix split/)
  assert.throws(()=>decodeSavedCraftPlanImport(wrap([{...plan,steps:[{...a,alchemyOmen:'prefix'}]}])),/Alchemy Omen/)

  assert.throws(() => decodeSavedCraftPlanImport(wrap([{ ...plan, steps:[{ ...a, operation:'alchemy' }] }])))


})

test('manual crafting values preserve fixed numbers, enforce printed ranges and leave unsupported text unchanged', () => {
  const line = 'Adds 1 to (2-3) Cold damage to Attacks'
  assert.deepEqual(catalogRollBounds(line), [{ min:2, max:3, raw:'(2-3)' }])
  assert.equal(applyCatalogRolls(line,[3]),'Adds 1 to 3 Cold damage to Attacks')
  assert.equal(applyCatalogRolls(line,[4]),undefined)
  assert.equal(applyCatalogRolls(line,[2.5]),undefined)
  assert.equal(applyCatalogRolls('Adds (1-3) to (4-6) damage',[undefined,5]),'Adds (1-3) to 5 damage')
  assert.equal(applyCatalogRolls('Requires level (15)',[]),'Requires level (15)')
  assert.deepEqual(catalogRollBounds('(50-20)% Resistance'),[])
})

test('Craft of Exile handoff uses the documented PoE2 import URL for one bounded observed item', () => {
  const raw = 'Item Class: Rings\nRarity: Rare\nExample & Ring\nSapphire Ring\n--------\nItem Level: 40'
  const url = new URL(craftOfExileInventoryLink(raw)!)
  assert.equal(url.origin, 'https://beta.craftofexile.com')
  assert.deepEqual([...url.searchParams.keys()], ['game','eimport'])
  assert.equal(url.searchParams.get('game'), 'poe2')
  assert.equal(url.searchParams.get('eimport'), raw)
  assert.equal(craftOfExileInventoryLink(raw + '\n' + '%'.repeat(4000)), undefined)
  assert.throws(() => craftOfExileInventoryLink(raw + '\n' + raw))
})

test('deep audit item regressions: comma tier ranges, narrowed uncertainStats, and shield slotHints', () => {
  const accRing = parseItem([
    'Item Class: Rings', 'Rarity: Rare', 'Sharp Band', 'Ruby Ring', '--------',
    '{ Prefix Modifier "Eagle" (Tier: 1) }', '+1,250(1,000-1,500) to Accuracy Rating',
    '{ Suffix Modifier "of Restoration" }', 'Regenerate 15 Life per second',
    '+2% to all Maximum Resistances',
    'Minions deal 25% increased Damage',
    '5% reduced Movement Speed penalty',
  ].join('\n'))
  assert.match(tradeCriteria(accRing), /\+1,250 to Accuracy Rating/)
  assert.doesNotMatch(tradeCriteria(accRing), /\(1,000-1,500\)/)
  assert.equal(accRing.uncertainStats.has('Maximum Life'), false)
  assert.equal(accRing.uncertainStats.has('Movement Speed'), false)
  assert.equal(accRing.uncertainStats.has('Fire Resistance'), false)

  for (const base of ['Tower Shield', 'Crest Shield', 'Targe']) {
    const shield = parseItem(`Item Class: ${base}s\nRarity: Rare\nGuard\n${base}\n--------\n+40 to maximum Life`)
    assert.equal(suggestedPobSlot(shield, ['Weapon 1', 'Weapon 2 Set 3']), 'Weapon 2 Set 3', base)
  }
})

test('Round 2 item regressions: extended header properties, Sceptre caster defaults, and Rare Quiver defaults', () => {
  const gem = parseItem([
    'Item Class: Support Gems', 'Rarity: Gem', 'Arcane Tempo', '--------',
    'Cost Multiplier: 120%',
    'Reservation: 30 Spirit',
    'Cooldown Time: 4.00 sec',
    'Uses Remaining: 3',
    'Reward: Skill Gem',
    '--------',
    'Item Level: 70',
  ].join('\n'))
  assert.equal(gem.properties['Cost Multiplier'], '120%')
  assert.equal(gem.properties.Reservation, '30 Spirit')
  assert.equal(gem.properties['Cooldown Time'], '4.00 sec')
  assert.equal(gem.properties['Uses Remaining'], '3')
  assert.equal(gem.properties.Reward, 'Skill Gem')
  assert.equal(gem.modifiers.length, 0)

  const sceptre = parseItem([
    'Item Class: Sceptres', 'Rarity: Rare', 'Soul Horn', 'Rattling Sceptre', '--------',
    'Spirit: 100', '--------',
    'Item Level: 80', '--------',
    '+2 to Level of all Minion Skills',
    'Minions deal 45% increased Damage',
    '30% increased Spirit',
  ].join('\n'))
  const sceptreDraft = buildPriceCheckDraft(sceptre, 'Standard')
  assert.ok(sceptreDraft.stats.some(s => s.enabled), 'Minion Sceptre should auto-enable caster/minion stats')

  const quiver = parseItem([
    'Item Class: Quivers', 'Rarity: Rare', 'Doom Fletch', 'Broadhead Quiver', '--------',
    'Item Level: 80', '--------',
    'Adds 12 to 24 Physical Damage to Attacks',
    '14% increased Attack Speed',
    '+2 to Level of all Projectile Skills',
    '+40 to Dexterity',
  ].join('\n'))
  const quiverDraft = buildPriceCheckDraft(quiver, 'Standard')
  assert.ok(quiverDraft.stats.some(s => s.enabled), 'Rare Quiver should auto-enable offensive stats instead of 0 defaults')
})

test('1.0.1.2.2 Trade2 drift: passive option reassignment and restricted modifier wording', async () => {
  const { matchItemModifiers, collectUnmatchedModifiers, listingStatIdentity } = await import('../src/trade-stats')
  const { listingTextRule } = await import('../src/listing-text')
  const { compilePriceCheckQuery } = await import('../src/trade-search')
  const makeRow = (mods: Partial<Record<'explicit_mods' | 'enchant_mods' | 'crafted_mods', string[]>>) => ({
    id: 'row-1',
    price_amount: 1,
    price_currency: 'exalted',
    price_type: '~b/o',
    indexed: '2026-12-24T00:00:00.000Z',
    account: 'Seller',
    character: null,
    online: true,
    afk: false,
    instant_buyout: true,
    fee: null,
    whisper: null,
    item_name: 'Test',
    item_base: 'Base',
    rarity: 'Rare',
    ilvl: 80,
    corrupted: false,
    sockets: 0,
    quality: null,
    dps: null,
    pdps: null,
    edps: null,
    armour: null,
    evasion: null,
    energy_shield: null,
    block: null,
    spirit: null,
    implicit_mods: [],
    enchant_mods: [],
    fractured_mods: [],
    desecrated_mods: [],
    crafted_mods: [],
    explicit_mods: [],
    rune_mods: [],
    matched_hashes: [],
    ...mods,
  })

  // Prospero's Pact moved to enchant.stat_2954116742|9609 (mask n only); 27417 is now Explosives Expert (ecn).
  for (const body of [
    "Allocates Prospero's Pact (enchant)",
    "{ enchant Modifier }\nAllocates Prospero's Pact",
    "Allocates Prospero's Pact",
  ]) {
    const item = parseItem(['Item Class: Amulets', 'Rarity: Rare', 'Test', 'Amber Amulet', '--------', body].join('\n'))
    const hits = matchItemModifiers(item)
    assert.ok(hits.some(s => s.exactIds.includes('enchant.stat_2954116742|9609')), body)
    assert.ok(!hits.some(s => s.exactIds.some(id => id.endsWith('|27417'))), body)
    assert.deepEqual(collectUnmatchedModifiers(item), [], body)
  }
  for (const body of [
    "Allocates Prospero's Pact (explicit)",
    "{ explicit Modifier }\nAllocates Prospero's Pact",
    '{ Prefix Modifier "Test" }\nAllocates Prospero\'s Pact',
    "Allocates Prospero's Pact (crafted)",
    "{ crafted Modifier }\nAllocates Prospero's Pact",
  ]) {
    const item = parseItem(['Item Class: Amulets', 'Rarity: Rare', 'Test', 'Amber Amulet', '--------', body].join('\n'))
    const hits = matchItemModifiers(item)
    assert.ok(!hits.some(s => s.exactIds.some(id => id.includes('2954116742'))), body)
    assert.equal(collectUnmatchedModifiers(item).length, 1, body)
  }
  assert.deepEqual(listingStatIdentity("Allocates Prospero's Pact", 'Amulets', 'enchant'),
    { id: 'enchant.stat_2954116742|9609', rolled: undefined })
  assert.equal(listingStatIdentity("Allocates Prospero's Pact", 'Amulets', 'explicit'), undefined)
  assert.equal(listingStatIdentity("Allocates Prospero's Pact", 'Amulets', 'crafted'), undefined)

  for (const [pool, suffix] of [['enchant', '(enchant)'], ['explicit', '(explicit)'], ['crafted', '(crafted)']] as const) {
    const item = parseItem(['Item Class: Amulets', 'Rarity: Rare', 'Test', 'Amber Amulet', '--------', `Allocates Explosives Expert ${suffix}`].join('\n'))
    const hits = matchItemModifiers(item)
    assert.ok(hits.some(s => s.exactIds.includes(`${pool}.stat_2954116742|27417`)), pool)
    assert.ok(!hits.some(s => s.exactIds.some(id => id.endsWith('|9609'))), pool)
  }
  const pactDraft = buildPriceCheckDraft(parseItem("Item Class: Amulets\nRarity: Rare\nTest\nAmber Amulet\n--------\nAllocates Prospero's Pact (enchant)"), 'Standard')
  const pactStat = { ...pactDraft.stats.find(s => s.exactIds.includes('enchant.stat_2954116742|9609'))!, enabled: true }
  const pactRule = listingTextRule(undefined, [pactStat])!
  assert.ok(pactRule.matches(makeRow({ enchant_mods: ["Allocates Prospero's Pact"] })))
  assert.ok(!pactRule.matches(makeRow({ enchant_mods: ['Allocates Explosives Expert'] })))
  assert.ok(!pactRule.matches(makeRow({ explicit_mods: ["Allocates Prospero's Pact"] })))

  const expertDraft = buildPriceCheckDraft(parseItem('Item Class: Amulets\nRarity: Rare\nTest\nAmber Amulet\n--------\nAllocates Explosives Expert (explicit)'), 'Standard')
  const expertStat = { ...expertDraft.stats.find(s => s.exactIds.includes('explicit.stat_2954116742|27417'))!, enabled: true }
  const expertRule = listingTextRule(undefined, [expertStat])!
  assert.ok(expertRule.matches(makeRow({ explicit_mods: ['Allocates Explosives Expert'] })))
  assert.ok(expertRule.matches(makeRow({ enchant_mods: ['Allocates Explosives Expert'] })))
  assert.ok(!expertRule.matches(makeRow({ enchant_mods: ["Allocates Prospero's Pact"] })))

  // Freezes targets with Opening Blows gained ", no more than once per enemy" in 1.0.1.2.2.
  const newFreezeText = 'Freezes targets with Opening Blows, no more than once per enemy'
  const newFreezeItem = parseItem(`Item Class: Two Hand Maces\nRarity: Unique\nTest\nMaul\n--------\n${newFreezeText}`)
  const newFreezeDraft = buildPriceCheckDraft(newFreezeItem, 'Standard')
  const newFreezeStat = { ...newFreezeDraft.stats.find(s => s.exactIds.includes('explicit.stat_4029077262'))!, enabled: true }
  const newFreezeRule = listingTextRule(undefined, [newFreezeStat])!
  assert.ok(newFreezeRule.matches(makeRow({ explicit_mods: [newFreezeText] })))
  assert.ok(!newFreezeRule.matches(makeRow({ explicit_mods: ['Freezes targets with Opening Blows'] })))
  assert.ok(!newFreezeRule.matches(makeRow({ crafted_mods: [newFreezeText] })))

  const oldFreezeItem = parseItem('Item Class: Two Hand Maces\nRarity: Unique\nTest\nMaul\n--------\nFreezes targets with Opening Blows')
  assert.ok(!matchItemModifiers(oldFreezeItem).some(s => s.exactIds.some(id => id.includes('4029077262'))))
  const oldFreezeDraft = buildPriceCheckDraft(oldFreezeItem, 'Standard')
  assert.deepEqual(oldFreezeDraft.listingFilters, [{ text: 'Freezes targets with Opening Blows', enabled: false, exact: true }])
  assert.ok(!JSON.stringify(compilePriceCheckQuery(oldFreezeDraft).payload).includes('4029077262'))
  const oldFreezeRule = listingTextRule([{ ...oldFreezeDraft.listingFilters![0], enabled: true }])!
  assert.ok(oldFreezeRule.matches(makeRow({ explicit_mods: ['Freezes targets with Opening Blows'] })))
  assert.ok(!oldFreezeRule.matches(makeRow({ explicit_mods: [newFreezeText] })))
  assert.ok(!oldFreezeRule.matches(makeRow({ explicit_mods: ['Heavy Stuns targets with Opening Blows'] })))

  // Requires no charge to use gained "\nCannot be used more than once per second" in 1.0.1.2.2.
  const newFlaskText = 'Requires no charge to use\nCannot be used more than once per second'
  for (const body of [
    newFlaskText,
    '{ Prefix Modifier "Test1" }\nRequires no charge to use\n{ Prefix Modifier "Test2" }\nCannot be used more than once per second',
  ]) {
    const newFlaskItem = parseItem(`Item Class: Life Flasks\nRarity: Unique\nTest\nLife Flask\n--------\n${body}`)
    assert.ok(matchItemModifiers(newFlaskItem).some(s => s.exactIds.includes('explicit.stat_239702896')), body)
  }
  const newFlaskDraft = buildPriceCheckDraft(parseItem(`Item Class: Life Flasks\nRarity: Unique\nTest\nLife Flask\n--------\n${newFlaskText}`), 'Standard')
  const newFlaskStat = { ...newFlaskDraft.stats.find(s => s.exactIds.includes('explicit.stat_239702896'))!, enabled: true }
  const newFlaskRule = listingTextRule(undefined, [newFlaskStat])!
  assert.ok(newFlaskRule.matches(makeRow({ explicit_mods: [newFlaskText] })))
  assert.ok(newFlaskRule.matches(makeRow({ explicit_mods: newFlaskText.split('\n') })))
  assert.ok(!newFlaskRule.matches(makeRow({ explicit_mods: ['Requires no charge to use'], crafted_mods: ['Cannot be used more than once per second'] })))
  assert.ok(!newFlaskRule.matches(makeRow({ explicit_mods: ['Requires no charge to use'] })))
  assert.ok(!newFlaskRule.matches(makeRow({ crafted_mods: [newFlaskText] })))

  const oldFlaskItem = parseItem('Item Class: Life Flasks\nRarity: Unique\nTest\nLife Flask\n--------\nRequires no charge to use')
  assert.ok(!matchItemModifiers(oldFlaskItem).some(s => s.exactIds.some(id => id.includes('239702896'))))
  const oldFlaskDraft = buildPriceCheckDraft(oldFlaskItem, 'Standard')
  assert.deepEqual(oldFlaskDraft.listingFilters, [{ text: 'Requires no charge to use', enabled: false, exact: true }])
  assert.ok(!JSON.stringify(compilePriceCheckQuery(oldFlaskDraft).payload).includes('239702896'))
  const oldFlaskRule = listingTextRule([{ ...oldFlaskDraft.listingFilters![0], enabled: true }])!
  assert.ok(oldFlaskRule.matches(makeRow({ explicit_mods: ['Requires no charge to use'] })))
  assert.ok(!oldFlaskRule.matches(makeRow({ explicit_mods: [newFlaskText] })))
  assert.ok(!oldFlaskRule.matches(makeRow({ explicit_mods: ['Requires no charge to use', 'Cannot be used more than once per second'] })))
})
