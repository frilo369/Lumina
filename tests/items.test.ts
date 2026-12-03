import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comparisonProblem, isFullItemPaste, itemDifference, parseItem, SAMPLE_ITEM, SAMPLE_CURRENT, tradeCriteria } from '../src/items'
import { parseBuild } from '../src/builds'
import { pairHistory } from '../src/market'
import { checkUpgrade } from '../src/upgrade'
import { activeCampaign, addCampaign, decodeState, preferredBaseline, removeCampaign, renameCampaign } from '../src/state'
import { baselineKey, matchingBaseline, matchingBaselines, saveBaseline } from '../src/gear'
import { guidesForZone, guideMatches } from '../src/guide'
import { decodeRecentItems, rememberItem, type RecentItem } from '../src/inspection-history'
import { findMapRisks, isMapItem } from '../src/map-risk'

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
