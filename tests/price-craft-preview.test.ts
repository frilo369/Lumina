import assert from 'node:assert/strict'
import test from 'node:test'
import { parseItem } from '../src/items'
import { measureCraftOutcome, parseMeasuredCraftCounts } from '../src/craft-measured'
import { evaluateDeclaredRerolls } from '../src/craft-reroll-odds'
import { renderCraftRerollWorksheet, seedCraftRerollRanges } from '../src/craft-reroll-view'
import { displayWeightedPercent, evaluateUserWeightedOdds, weightedPercentForSimulator } from '../src/craft-weighted-odds'
import { evaluateCraftBudget, type CraftBudget } from '../src/craft-budget'
import { evaluateCraftDecision } from '../src/craft-decision'
import { observedAnointment, anointmentMaterialEstimate } from '../src/price-anointment'
import { renderObservedAnointment } from '../src/price-anointment-view'
import { buildPriceCheckDraft, compilePriceCheckQuery } from '../src/trade-search'
import { buildCraftComparisonDraft } from '../src/craft-comparison-query'
import { getResistanceRunePreviewOptions, previewResistanceRunes } from '../src/price-craft-preview'

const boots = ['Item Class: Boots', 'Rarity: Rare', 'Bramble Pace', 'Riveted Boots', '--------',
  'Armour: 117', '--------', 'Sockets: S S', '--------', 'Item Level: 74', '--------',
  '{ Suffix Modifier "of the Volcano" (Tier: 4) }', '+24% to Fire Resistance'].join('\n')

test('sourced rune families preview real resistance effects, preserving other item data', () => {
  const item = parseItem(boots)
  const original = structuredClone(item)
  const supported = getResistanceRunePreviewOptions(item)
  assert.equal(supported?.sockets, 2)
  assert.equal(supported?.choices.length, 12)
  assert.deepEqual(supported?.choices.filter(choice => choice.element === 'Cold').map(choice => choice.value), [10, 14, 18, 22])
  const preview = previewResistanceRunes(item, ['Lesser Desert Rune', 'Perfect Glacial Rune'])
  assert.ok(preview)
  assert.deepEqual(preview.effects, ['+10% to Fire Resistance', '+22% to Cold Resistance'])
  assert.equal(preview.item.stats['Fire Resistance'], 34)
  assert.equal(preview.item.stats['Cold Resistance'], 22)
  assert.equal(preview.item.totalElementalResistance, 56)
  assert.equal(preview.item.stats.Armour, 117)
  assert.equal(preview.item.itemLevel, 74)
  assert.deepEqual(preview.item.modifierGroups.slice(0, item.modifierGroups.length), item.modifierGroups)
  assert.ok(preview.item.modifierGroups.slice(item.modifierGroups.length).every(group => group.kind === 'rune'))
  assert.deepEqual(item, original)
})

test('duplicate resistance runes are counted and costed as actual material quantities', () => {
  const preview = previewResistanceRunes(parseItem(boots.replace('Boots', 'Shields')),
    ['Greater Storm Rune', 'Greater Storm Rune'])
  assert.ok(preview)
  assert.equal(preview.item.stats['Lightning Resistance'], 36)
  assert.deepEqual(preview.materials, [{ name: 'Greater Storm Rune', quantity: 2 }])
  // A second preview must use the original observed item, not stack on a hypothetical copy.
  assert.equal(previewResistanceRunes(preview.item, ['Greater Storm Rune']), undefined)
})

test('does not invent socket capacity or substitute unsupported item and augment data', () => {
  for (const text of [
    boots.replace('Sockets: S S', 'Sockets: S S (augmented)'),
    boots.replace('Sockets: S S', 'Sockets: G-G'),
    boots.replace('Sockets: S S', 'Sockets: S S S S S'),
    boots.replace('Sockets: S S\n--------\n', ''),
    boots + '\n--------\nCorrupted',
    boots + '\n--------\nTwice Corrupted',
    boots + '\n--------\nSanctified',
    boots + '\n--------\nUnidentified',
    boots + '\n--------\n+10% to Cold Resistance (rune)',
    boots + '\n--------\n15% increased Effect (augment)',
    boots.replace('Rarity: Rare', 'Rarity: Unique'),
    boots.replace('Item Class: Boots', 'Item Class: Bows'),
  ]) assert.equal(getResistanceRunePreviewOptions(parseItem(text)), undefined, text)
  const item = parseItem(boots)
  assert.equal(previewResistanceRunes(item, []), undefined)
  assert.equal(previewResistanceRunes(item, ['Fake Storm Rune']), undefined)
  assert.equal(previewResistanceRunes(item, ['Iron Rune']), undefined)
  assert.equal(previewResistanceRunes(item, ['Storm Rune','Storm Rune','Storm Rune']), undefined)
})

import { getResistanceCatalystPreviewOptions, previewResistanceCatalyst } from '../src/price-craft-preview'

const ring = [
  'Item Class: Rings', 'Rarity: Rare', 'Spirit Loop', 'Ruby Ring', '--------', 'Item Level: 75', '--------',
  '{ Prefix Modifier "Fecund" (Tier: 1) - Life }', '+161(150-174) to maximum Life',
  '{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }', '+32(31-35)% to Fire Resistance',
  '{ Suffix Modifier "of the Ice" (Tier: 3) - Elemental, Cold, Resistance }', '+31(31-35)% to Cold Resistance',
].join('\n')

test('zero-quality advanced jewellery catalyst preview follows source tags and integer bounds', () => {
  const item = parseItem(ring)
  assert.deepEqual(getResistanceCatalystPreviewOptions(item).map(c => c.name), ["Xoph's Catalyst", "Tul's Catalyst", "Flesh Catalyst"])
  const preview = previewResistanceCatalyst(item, "Xoph's Catalyst")
  assert.ok(preview)
  assert.deepEqual(preview.effects, ['+32(31-35)% to Fire Resistance → +38(37-42)% to Fire Resistance'])
  assert.deepEqual(preview.material, { name: "Xoph's Catalyst", maxUnits: 20 })
  assert.equal(preview.quality, 20)
  assert.equal(preview.item.properties.Quality, '+20%')
  assert.equal(preview.item.stats['Fire Resistance'], 38)
  assert.equal(preview.item.stats['Cold Resistance'], 31)
  assert.equal(preview.item.stats['Maximum Life'], 161)
  assert.equal(item.stats['Fire Resistance'], 32)
  assert.equal(previewResistanceCatalyst(preview.item, "Tul's Catalyst"), undefined)
})

test('does not assume catalysts apply to unidentified, already quality-scaled, partial, or hybrid copies', () => {
  for (const text of [
    ring + '\n--------\nQuality (Fire Modifiers): +5%',
    ring + '\n--------\nSockets: S',
    ring + '\n--------\nCorrupted',
    ring + '\n--------\nUnidentified',
    ring.replace('Item Class: Rings', 'Item Class: Jewels'),
    ring.replace('Rarity: Rare', 'Rarity: Unique'),
    ring.replace('{ Prefix Modifier "Fecund" (Tier: 1) - Life }\n', ''),
    ring.replace('+32(31-35)% to Fire Resistance', '+32(31-35)% to Fire Resistance\nAdds 2 to 4 Fire Damage'),
    ring.replace(' — Elemental, Fire, Resistance', ''),
  ]) assert.equal(previewResistanceCatalyst(parseItem(text), "Xoph's Catalyst"), undefined, text)
  assert.equal(previewResistanceCatalyst(parseItem(ring), "Esh's Catalyst"), undefined)
})

import { clearRunePreviewPreset, readRunePreviewPreset, runePreviewPresetScopes, saveRunePreviewPreset } from '../src/rune-preview-presets'

function memoryPresetStorage() {
  let data: string | null = null
  let writes = 0
  return {
    getItem() { return data },
    setItem(_key: string, value: string) { data = value; writes++ },
    get writes() { return writes },
  }
}

test('explicitly remembered rune presets prefer class, then armour, then all, without changing the item', () => {
  const storage = memoryPresetStorage()
  const item = parseItem(boots)
  const shield = parseItem(boots.replace('Item Class: Boots', 'Item Class: Shields'))
  const original = structuredClone(item)
  assert.deepEqual(runePreviewPresetScopes(item).map(s => s.key), ['class:boots', 'armour', 'all'])
  assert.equal(readRunePreviewPreset(item, storage), undefined)
  assert.equal(storage.writes, 0)
  assert.equal(saveRunePreviewPreset(item, 'all', ['Desert Rune'], storage), true)
  assert.equal(saveRunePreviewPreset(item, 'armour', ['Glacial Rune'], storage), true)
  assert.equal(saveRunePreviewPreset(item, 'class:boots', [undefined, 'Storm Rune'], storage), true)
  assert.deepEqual(readRunePreviewPreset(item, storage), { scope: 'class:boots', slots: [undefined, 'Storm Rune'] })
  assert.deepEqual(readRunePreviewPreset(shield, storage), { scope: 'armour', slots: ['Glacial Rune', undefined] })
  assert.equal(clearRunePreviewPreset(item, 'class:boots', storage), true)
  assert.deepEqual(readRunePreviewPreset(item, storage), { scope: 'armour', slots: ['Glacial Rune', undefined] })
  assert.equal(clearRunePreviewPreset(item, 'armour', storage), true)
  assert.deepEqual(readRunePreviewPreset(item, storage), { scope: 'all', slots: ['Desert Rune', undefined] })
  assert.equal(storage.writes, 5)
  assert.deepEqual(item, original)
})

test('unsupported socket count and failed storage never create an automatic wildcard preview', () => {
  const storage = memoryPresetStorage()
  const item = parseItem(boots)
  const single = parseItem(boots.replace('Sockets: S S', 'Sockets: S'))
  const noSockets = parseItem(boots.replace('Sockets: S S', 'Sockets: G'))
  assert.equal(saveRunePreviewPreset(item, 'all', ['Storm Rune'], storage), true)
  assert.equal(saveRunePreviewPreset(item, 'class:boots', ['Storm Rune', 'Glacial Rune'], storage), true)
  assert.equal(readRunePreviewPreset(single, storage), undefined)
  assert.equal(readRunePreviewPreset(noSockets, storage), undefined)
  assert.equal(saveRunePreviewPreset(item, '__proto__', ['Storm Rune'], storage), false)
  assert.equal(saveRunePreviewPreset(item, 'all', ['Unknown Rune'], storage), false)
  assert.equal(saveRunePreviewPreset(item, 'class:gloves', ['Storm Rune'], storage), false)
  assert.equal(saveRunePreviewPreset(noSockets, 'all', ['Storm Rune'], storage), false)
  assert.equal(saveRunePreviewPreset(item, 'armour', [undefined], storage), false)
  assert.equal(storage.writes, 2)
  const bad = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(readRunePreviewPreset(item, bad), undefined)
  assert.equal(saveRunePreviewPreset(item, 'armour', ['Storm Rune'], bad), false)
  assert.equal(clearRunePreviewPreset(item, 'all', bad), false)
})


const testAmulet = (node: string, tag = 'enchant', cls = 'Amulets') =>
  'Item Class: ' + cls + '\nRarity: Rare\nHollow Loop\nAmber Amulet\n--------\nItem Level: 69\n--------\nAllocates ' +
  node + (tag ? ' (' + tag + ')' : '') + '\n--------\n+10 to Strength'

test('observed amulet anointment decodes the exact EE2 recipe and preserves repeated liquids and order', () => {
  const item = parseItem(testAmulet('Adaptable Assault'))
  const before = structuredClone(item)
  assert.deepEqual(observedAnointment(item), {
    name: 'Adaptable Assault',
    sequence: ['Liquid Envy', 'Diluted Liquid Guilt', 'Liquid Envy'],
    materials: [{ name: 'Liquid Envy', quantity: 2 }, { name: 'Diluted Liquid Guilt', quantity: 1 }],
  })
  assert.deepEqual(item, before)
  assert.equal(observedAnointment(parseItem(testAmulet('Adaptable Assault', 'implicit'))), undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Adaptable Assault', ''))), undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Adaptable Assault', 'enchant', 'Rings'))), undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Adaptable Assault').replace('Allocates', 'Grants'))), undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Devastation')))?.sequence, undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Strike True')))?.sequence, undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Unknown Future Notable')))?.sequence, undefined)
  assert.equal(observedAnointment(parseItem(testAmulet('Adaptable Assault') + '\n--------\nAllocates Void (enchant)')), undefined)
})

test('Price Check anointment material cost requires one complete, fresh same-league estimate', () => {
  const now = Date.now()
  const item = parseItem(testAmulet('Adaptable Assault'))
  const recipe = observedAnointment(item)
  const snapshot = {
    observed_at: now - 1000, valid_until: now + 1000, primary: 'chaos', primary_name: 'Chaos Orb',
    league: 'Standard', category: 'Delirium',
    quotes: [
      { name: 'Liquid Envy', id: 'envy', price: 2, trend: [] },
      { name: 'Diluted Liquid Guilt', id: 'guilt', price: 1.5, trend: [] },
    ],
  }
  const from = (...snapshots: typeof snapshot[]) => ({ market: null, snapshots })
  assert.equal(anointmentMaterialEstimate(recipe, 'Standard', from(snapshot), now)?.total, 5.5)
  assert.equal(anointmentMaterialEstimate(recipe, 'Hardcore', from(snapshot), now), undefined)
  assert.equal(anointmentMaterialEstimate(recipe, 'Standard', from({ ...snapshot, category: 'Currency' }), now), undefined)
  assert.equal(anointmentMaterialEstimate(recipe, 'Standard', from({ ...snapshot, observed_at: now - 8_000_000 }), now), undefined)
  assert.equal(anointmentMaterialEstimate(recipe, 'Standard', from({ ...snapshot, observed_at: now + 1 }), now), undefined)
  const missingFirst = { ...snapshot, quotes: [snapshot.quotes[0]] }
  const missingSecond = { ...snapshot, quotes: [snapshot.quotes[1]] }
  assert.equal(anointmentMaterialEstimate(recipe, 'Standard', from(missingFirst, missingSecond), now), undefined)
  const draft = buildPriceCheckDraft(item, 'Standard')
  const rendered = renderObservedAnointment(draft, 'ov-pc', from(snapshot))
  assert.match(rendered, /Anointment recipe.*Adaptable Assault.*Estimated material cost: <strong>5\.5/)
  assert.match(rendered, /Saved poe\.ninja estimate.*Standard/)
  assert.doesNotMatch(rendered, /data-action=|<button/)
  assert.match(renderObservedAnointment(draft, 'wb-pc'), /No complete, fresh saved material estimate/)
})


const decisionPlan: CraftBudget = {
  name: 'Crit bow', league: 'Standard', currency: 'Chaos Orb', attempts: 8, hitChance: 25,
  baseCost: { amount: 2, currency: 'Chaos Orb' },
  materials: [{ name: 'Exalted Orb', count: 1, price: { amount: 3, currency: 'Chaos Orb' } }],
}

test('Buy vs Craft compares a capped independent trial and a user-entered fallback ask', () => {
  const totals = evaluateCraftBudget(decisionPlan)
  const inputs = { askingPrice: 12, craftSpendCap: 10, baseTreatment: 'one-time' as const }
  const result = evaluateCraftDecision(decisionPlan, totals, inputs)
  assert.equal(result.kind, 'ready')
  if (result.kind !== 'ready') return
  assert.equal(result.maxTries, 2)
  assert.equal(result.maxCraftSpend, 8)
  assert.equal(result.fallbackCeiling, 20)
  assert.equal(result.odds?.success, .4375)
  assert.equal(result.odds?.failure, .5625)
  assert.equal(result.odds?.averageUncappedCost, 14)
  assert.equal(result.odds?.cost90, 29)
  assert.equal(result.odds?.expectedCraftSpend, 7.25)
  assert.equal(result.odds?.expectedWithFallback, 14)
  assert.equal(result.odds?.breakEvenChance, .3)
  const replace = evaluateCraftDecision(decisionPlan, totals, { ...inputs, baseTreatment: 'each-attempt' })
  assert.equal(replace.kind, 'ready')
  if (replace.kind !== 'ready') return
  assert.equal(replace.maxCraftSpend, 10)
  assert.equal(replace.odds?.expectedWithFallback, 15.5)
})

test('Buy vs Craft withholds unpriced and unknown odds and respects zero and fractional limits', () => {
  const plan = { ...decisionPlan, hitChance: undefined }
  const noOdds = evaluateCraftDecision(plan, evaluateCraftBudget(plan), { baseTreatment: 'one-time', craftSpendCap: 10 })
  assert.equal(noOdds.kind, 'ready')
  assert.equal(noOdds.kind === 'ready' && noOdds.odds, undefined)
  const missing = { ...plan, materials: [{ name: 'Unknown input', count: 1 }] }
  assert.deepEqual(evaluateCraftDecision(missing, evaluateCraftBudget(missing), { baseTreatment: 'one-time' }),
    { kind: 'incomplete', missing: ['Unknown input'] })
  const trivial = { ...plan, baseCost: undefined, materials: [{ name: 'Test', count: 1, price: { amount: 0.1, currency: 'Chaos Orb' as const } }] }
  const evalCap = (cap: number) => evaluateCraftDecision(trivial, evaluateCraftBudget(trivial), { baseTreatment: 'one-time', craftSpendCap: cap })
  const fractional = evalCap(.3)
  assert.equal(fractional.kind === 'ready' && fractional.maxTries, 3)
  const zero = evalCap(0)
  assert.equal(zero.kind === 'ready' && zero.maxTries, 0)
  const impossible = evaluateCraftDecision(decisionPlan, evaluateCraftBudget(decisionPlan), { baseTreatment: 'one-time', askingPrice: 12, craftSpendCap: 1 })
  assert.equal(impossible.kind === 'ready' && impossible.odds?.expectedWithFallback, 12)
})


const weightedExample = [
  'A tier 1 | G | 1 | yes',
  'A tier 2 | g | 1 | no',
  'B tier 1 | H | 2 | yes',
  'C tier 1 | I | 4 | no',
].join('\n')

test('audited weighted pool computes exact single and two-draw odds with exclusive groups', () => {
  const draws = [
    ['one', '', 3n, 8n, 4, 0],
    ['one', 'H', 1n, 6n, 3, 1],
    ['two-any', '', 19n, 24n, 4, 0],
    ['two-both', '', 1n, 12n, 4, 0],
    ['two-both', 'I', 1n, 2n, 3, 1],
    ['two-any', 'H', 1n, 2n, 3, 1],
  ] as const
  for (const [mode, blocked, numerator, denominator, eligible, filtered] of draws) {
    const result = evaluateUserWeightedOdds(weightedExample, blocked, mode)
    assert.ok(!('error' in result), JSON.stringify({ mode, blocked }))
    assert.deepEqual(result.probability, { numerator, denominator }, mode + ':' + blocked)
    assert.equal(result.eligible, eligible)
    assert.equal(result.blocked, filtered)
  }
})

test('weighted pool refuses invalid rows, ambiguous groups and invalid two-draw assumptions', () => {
  assert.match(String(Object.values(evaluateUserWeightedOdds('a | A | 1e2 | yes', '', 'one'))[0]), /integer weight/)
  assert.match(String(Object.values(evaluateUserWeightedOdds(weightedExample + '\na tier 1 | Other | 1 | yes', '', 'one'))[0]), /duplicate outcome/)
  assert.match(String(Object.values(evaluateUserWeightedOdds(weightedExample, 'unlisted', 'one'))[0]), /does not match/)
  assert.match(String(Object.values(evaluateUserWeightedOdds(weightedExample, 'G,H,I', 'one'))[0]), /All outcomes are blocked/)
  assert.match(String(Object.values(evaluateUserWeightedOdds(weightedExample, 'H,I', 'two-any'))[0]), /two eligible/)
  assert.match(String(Object.values(evaluateUserWeightedOdds('a | A | 4 | maybe', '', 'one'))[0]), /yes or no/)
})

test('weighted pool decimal percentage cannot overstate rare or near-certain events', () => {
  assert.equal(displayWeightedPercent({ numerator: 0n, denominator: 9n }), '0%')
  assert.equal(displayWeightedPercent({ numerator: 1n, denominator: 10n ** 350n }), '<0.00000001%')
  assert.equal(displayWeightedPercent({ numerator: 10n ** 350n - 1n, denominator: 10n ** 350n }), '>99.99999999%')
  assert.equal(displayWeightedPercent({ numerator: 9n, denominator: 9n }), '100%')
  assert.match(displayWeightedPercent({ numerator: 1n, denominator: 8n }), /^12[.,]5%$/)
})


test('weighted odds handoff preserves exact endpoints and refuses an accidental rounded certainty', () => {
  assert.equal(weightedPercentForSimulator({ numerator: 0n, denominator: 10n }), '0')
  assert.equal(weightedPercentForSimulator({ numerator: 10n, denominator: 10n }), '100')
  assert.equal(weightedPercentForSimulator({ numerator: 1n, denominator: 2n }), '50')
  assert.equal(weightedPercentForSimulator({ numerator: 19n, denominator: 24n }), String(100 * 19 / 24))
  assert.equal(weightedPercentForSimulator({ numerator: 10n ** 350n - 1n, denominator: 10n ** 350n }), undefined)
  assert.ok(Number(weightedPercentForSimulator({ numerator: 1n, denominator: 10n ** 19n })) > 0)
})


const sidedPool = [
  'Life | a | 2 | yes | life | prefix',
  'Attack | b | 3 | no | attack | prefix',
  'Fire | c | 5 | no | fire | suffix',
  'Cold | d | 7 | no | cold | suffix',
].join('\n')

test('Boolean terminal requirements use exact weights and declared sides at every draw', () => {
  const expression = 'life AND (fire OR cold) AND NOT attack'
  const sided = evaluateUserWeightedOdds(sidedPool, '', 'two-both', { expression, openSlots: { prefix: 1, suffix: 1 } })
  assert.ok(!('error' in sided))
  assert.deepEqual(sided.probability, { numerator: 2n, denominator: 5n })
  const unlimited = evaluateUserWeightedOdds(sidedPool, '', 'two-any', { expression })
  assert.ok(!('error' in unlimited))
  assert.deepEqual(unlimited.probability, { numerator: 23n, denominator: 102n })
  const one = evaluateUserWeightedOdds(sidedPool, '', 'one', { expression: 'fire OR cold AND NOT cold', openSlots: { prefix: 0, suffix: 1 } })
  assert.ok(!('error' in one))
  assert.deepEqual(one.probability, { numerator: 5n, denominator: 12n })
  assert.equal(one.closedSide, 2)
  const sameSide = evaluateUserWeightedOdds(sidedPool, '', 'two-any', { expression: 'life AND attack', openSlots: { prefix: 1, suffix: 1 } })
  assert.ok(!('error' in sameSide))
  assert.deepEqual(sameSide.probability, { numerator: 0n, denominator: 1n })
})

test('weighted pool refuses unknown rule tags and unsupported side or second-draw branches', () => {
  const error = (result: ReturnType<typeof evaluateUserWeightedOdds>) => 'error' in result ? result.error : ''
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'one', { expression: 'fire AND fuel' })), /Unknown requirement tag: fuel/)
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'one', { expression: 'fire cold' })), /Join tags/)
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'one', { expression: '(fire OR cold' })), /parenthesis/)
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'two-any', { openSlots: { prefix: 1, suffix: 0 } })), /no eligible second/)
  assert.match(error(evaluateUserWeightedOdds(weightedExample, '', 'one', { openSlots: { prefix: 1, suffix: 0 } })), /explicit prefix or suffix/)
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'one', { openSlots: { prefix: 0, suffix: 0 } })), /No outcome fits/)
  assert.match(error(evaluateUserWeightedOdds(sidedPool, '', 'one', { openSlots: { prefix: 2, suffix: NaN } })), /both starting side capacities/)
})


const numericPool = [
  'Life | a | 2 | yes | life-tag | prefix | life=30',
  'Attack | b | 3 | no | attack | prefix | life=-2',
  'Fire | c | 5 | no | | suffix | fire_res=20',
  'Cold | d | 7 | no | | suffix | cold_res=35',
].join('\n')

test('numeric target rules combine exact starting values and supplied contributions without inferring ranges', () => {
  const options = {
    expression: 'life >= 50 AND (fire_res >= 30 OR cold_res >= 35) AND NOT attack',
    startingValues: 'life=20, fire_res=10',
    openSlots: { prefix: 1, suffix: 1 },
  }
  const result = evaluateUserWeightedOdds(numericPool, '', 'two-any', options)
  assert.ok(!('error' in result))
  assert.deepEqual(result.probability, { numerator: 2n, denominator: 5n })
  const noStarting = evaluateUserWeightedOdds(numericPool, '', 'two-any', { ...options, startingValues: '' })
  assert.ok(!('error' in noStarting))
  assert.deepEqual(noStarting.probability, { numerator: 0n, denominator: 1n })
  const negative = evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'life <= -2 AND fire_res != 20' })
  assert.ok(!('error' in negative))
  assert.deepEqual(negative.probability, { numerator: 3n, denominator: 17n })
  const max = evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'life == 30 AND cold_res < 1' })
  assert.ok(!('error' in max))
  assert.deepEqual(max.probability, { numerator: 2n, denominator: 17n })
})

test('numeric target rules refuse unverified stat keys, invalid integers and duplicate inputs', () => {
  const error = (r: ReturnType<typeof evaluateUserWeightedOdds>) => 'error' in r ? r.error : ''
  assert.match(error(evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'unlisted >= 0' })), /Unknown numeric stat/)
  assert.match(error(evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'life >= 3.5' })), /Join tags/)
  assert.match(error(evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'life >= 1000000001' })), /whole numbers/)
  assert.match(error(evaluateUserWeightedOdds(numericPool, '', 'one', { expression: 'life >= 50', startingValues: 'life=20,life=30' })), /Starting values:.*more than once/)
  assert.match(error(evaluateUserWeightedOdds(numericPool.replace('life=30','life=20-40'), '', 'one')), /stat=integer/)
})


const discreteRanges = 'Life | 1 | 6 | 5 |\nResistance | 1 | 4 | 2 | 3'

test('reroll worksheet computes exact inclusive uniform odds for all, any, and independent repeats', () => {
  const all = evaluateDeclaredRerolls(discreteRanges, 'all', 2)
  assert.ok(!('error' in all))
  assert.deepEqual(all.rows.map(r => [r.matching, r.possible]), [[2n, 6n], [2n, 4n]])
  assert.deepEqual(all.roundChance, { numerator: 1n, denominator: 6n })
  assert.deepEqual(all.repeatChance, { numerator: 11n, denominator: 36n })
  const any = evaluateDeclaredRerolls(discreteRanges, 'any', 2)
  assert.ok(!('error' in any))
  assert.deepEqual(any.roundChance, { numerator: 2n, denominator: 3n })
  assert.deepEqual(any.repeatChance, { numerator: 8n, denominator: 9n })
  const negative = evaluateDeclaredRerolls('Resistance | -5 | 5 | | -4', 'all', 1)
  assert.ok(!('error' in negative))
  assert.deepEqual(negative.roundChance, { numerator: 2n, denominator: 11n })
  const none = evaluateDeclaredRerolls('Life | 12 | 12 | 13 |', 'any', 30)
  assert.ok(!('error' in none))
  assert.deepEqual(none.repeatChance, { numerator: 0n, denominator: 1n })
  const certain = evaluateDeclaredRerolls('Life | 12 | 12 | 12 | 12', 'all', 30)
  assert.ok(!('error' in certain))
  assert.deepEqual(certain.repeatChance, { numerator: 1n, denominator: 1n })
})

test('reroll worksheet withholds invalid or unspecified ranges; preview can seed bounds but not targets or odds', () => {
  const error = (r: ReturnType<typeof evaluateDeclaredRerolls>) => 'error' in r ? r.error : ''
  assert.match(error(evaluateDeclaredRerolls('Life | 1.1 | 6 | 5 |', 'all', 1)), /ordered whole numbers/)
  assert.match(error(evaluateDeclaredRerolls('Life | 6 | 1 | 5 |', 'all', 1)), /ordered whole numbers/)
  assert.match(error(evaluateDeclaredRerolls('Life | 1 | 6 | |', 'all', 1)), /at least one target bound/)
  assert.match(error(evaluateDeclaredRerolls('Life | 1 | 6 | 5 | 4', 'all', 1)), /at least one target bound/)
  assert.match(error(evaluateDeclaredRerolls(discreteRanges + '\nLIFE | 1 | 6 | 5 |', 'all', 1)), /duplicate stat name/)
  assert.match(error(evaluateDeclaredRerolls(discreteRanges, 'all', 31)), /1 to 30/)
  assert.equal(seedCraftRerollRanges([{ min: 1, max: 1.1 }]), false)
  assert.equal(seedCraftRerollRanges([{ min: 7, max: 5 }]), false)
  assert.equal(seedCraftRerollRanges([{ min: -1e10, max: 5 }]), false)
  assert.equal(seedCraftRerollRanges(Array.from({ length: 9 }, () => ({ min: 0, max: 1 }))), false)
  assert.equal(seedCraftRerollRanges([{ min: -3, max: 3 }, { min: 35, max: 45 }]), true)
  const html = renderCraftRerollWorksheet()
  assert.match(html, /Roll 1 \| -3 \| 3 \| \|\nRoll 2 \| 35 \| 45 \| \|/)
  assert.match(html, /Candidate integer bounds came from the Emulator preview/)
  assert.doesNotMatch(html, /checked|Exact reroll fractions/)
})


test('user-measured craft outcomes expose the exact observed fraction and Wilson sampling uncertainty', () => {
  const symmetric = measureCraftOutcome(10, 20)
  assert.ok(symmetric)
  assert.deepEqual(symmetric.fraction, { numerator: 1n, denominator: 2n })
  assert.equal(symmetric.observed, .5)
  assert.ok(Math.abs(symmetric.lower - .2992980082) < 1e-9)
  assert.ok(Math.abs(symmetric.upper - .7007019918) < 1e-9)
  const none = measureCraftOutcome(0, 5), all = measureCraftOutcome(5, 5)
  assert.ok(none && all)
  assert.equal(none.lower, 0)
  assert.equal(all.upper, 1)
  assert.ok(none.upper > .43 && none.upper < .44)
  assert.ok(Math.abs(all.lower - (1 - none.upper)) < 1e-12)
  const limit = measureCraftOutcome(1, 1_000_000_000)
  assert.ok(limit && limit.lower > 0 && limit.upper > limit.observed)
})

test('measured craft outcomes refuse fractional, impossible and ambiguous sample counts', () => {
  const invalid = [['', '10'], ['2e0', '5'], ['0.0', '5'], ['0', '0'], ['7','6'], ['-1','5'], ['1', '1000000001']]
  for (const [hits, trials] of invalid) assert.equal(parseMeasuredCraftCounts(hits, trials), undefined)
  assert.equal(parseMeasuredCraftCounts(' 0 ', '10')?.hits, 0)
})


test('verified armour-side rune previews recognize exact shield subclasses', () => {
  for (const itemClass of ['Tower Shields', 'Crest Shields', 'Targes']) {
    const item = parseItem(boots.replace('Item Class: Boots', 'Item Class: ' + itemClass))
    assert.equal(previewResistanceRunes(item, ['Lesser Desert Rune'])?.item.stats['Fire Resistance'], 34)
    assert.equal(runePreviewPresetScopes(item)[0]?.key, 'class:' + itemClass.toLowerCase())
  }
})


test('Chaos catalyst supports explicit typed rolls and selectable quality without changing the original', () => {
  const item = parseItem(ring.replace('Elemental, Fire, Resistance', 'Chaos, Resistance')
    .replace('% to Fire Resistance', '% to Chaos Resistance'))
  assert.ok(getResistanceCatalystPreviewOptions(item).some(choice => choice.name === "Chayula's Catalyst"))
  const projected = previewResistanceCatalyst(item, "Chayula's Catalyst", 10)!
  assert.equal(projected.quality, 10)
  assert.equal(projected.item.stats['Chaos Resistance'], 35)
  assert.deepEqual(projected.material, { name: "Chayula's Catalyst", maxUnits: 10 })
  assert.equal(item.stats['Chaos Resistance'], 32)
  assert.equal(projected.item.stats['Cold Resistance'], 31)
  const draft = buildPriceCheckDraft(item, 'Standard')
  const comparison = buildCraftComparisonDraft(draft, projected.item, ['Chaos'])!
  const payload = JSON.stringify(compilePriceCheckQuery(comparison).payload)
  assert.match(payload, /pseudo\.pseudo_total_chaos_resistance","value":\{"min":35\}/)
  assert.equal(buildCraftComparisonDraft(draft, projected.item, ['Cold']), undefined)
  assert.equal(buildCraftComparisonDraft(draft, parseItem(projected.item.raw.replace('+35', '+99')), ['Chaos']), undefined)

  assert.equal(previewResistanceCatalyst(item, "Chayula's Catalyst", 900 as 20), undefined)
})


test('Life and Mana catalysts stage only verified flat resource lines and emit the exact resource pseudo', () => {
  const item = parseItem(ring.replace('\n{ Suffix', '\n{ Prefix Modifier "Sage" (Tier: 3) - Mana }\n+50(45-55) to maximum Mana\n{ Suffix'))
  const attributed = parseItem(item.raw + '\n--------\n{ Suffix Modifier "Strength" (Tier: 1) - Attribute }\n+10 to Strength')
  const draft = buildPriceCheckDraft(attributed, 'Standard')
  for (const [name, stat, element, minimum] of [
    ['Flesh Catalyst', 'life', 'Life', 193],
    ['Neural Catalyst', 'mana', 'Mana', 60],
  ] as const) {
    const preview = previewResistanceCatalyst(attributed, name, 20)!
    assert.equal(preview.item.stats['Maximum ' + element], minimum)
    const candidate = buildCraftComparisonDraft(draft, preview.item, [element])!
    assert.ok(candidate)
    const body = JSON.stringify(compilePriceCheckQuery(candidate).payload)
    assert.ok(body.includes('pseudo.pseudo_total_' + stat + '","value":{"min":' + (minimum + (element === 'Life' ? 20 : 0)) + '}'))
  }
  const unsupported = parseItem(ring.replace('+161(150-174) to maximum Life', '15% increased maximum Life'))
  assert.equal(previewResistanceCatalyst(unsupported, 'Flesh Catalyst'), undefined)
})


test('one isolated known socketed rune can be replaced without carrying its old effect or changing the copy', () => {
  const raw = boots.replace('Sockets: S S', 'Sockets: S') + '\n--------\n+14% to Fire Resistance (rune)'
  const item = parseItem(raw)
  const options = getResistanceRunePreviewOptions(item)!
  assert.equal(options.occupied?.name, 'Desert Rune')
  assert.deepEqual(runePreviewPresetScopes(item), [])
  assert.equal(previewResistanceRunes(item, ['Desert Rune']), undefined)
  const after = previewResistanceRunes(item, ['Perfect Glacial Rune'])!
  assert.equal(after.replaced?.name, 'Desert Rune')
  assert.equal(after.item.stats['Fire Resistance'], 24)
  assert.equal(after.item.stats['Cold Resistance'], 22)
  assert.equal(item.stats['Fire Resistance'], 38)
  assert.deepEqual(after.materials, [{ name: 'Perfect Glacial Rune', quantity: 1 }])
  const compared = buildCraftComparisonDraft(buildPriceCheckDraft(item, 'Standard'), after.item, ['Fire', 'Cold'])!
  const query = JSON.stringify(compilePriceCheckQuery(compared).payload)
  assert.match(query, /pseudo_total_fire_resistance","value":\{"max":24\}/)
  assert.match(query, /pseudo_total_cold_resistance","value":\{"min":22\}/)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw.replace('Sockets: S', 'Sockets: S S'))), undefined)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw.replace('+14% to Fire Resistance (rune)', '+15% to Fire Resistance (rune)'))), undefined)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw + '\n12% increased Bonded Effect')), undefined)
})


test('fully accounted-for multi-rune copies replace only the chosen effect, including duplicate runes', () => {
  const raw = boots + '\n--------\n+14% to Fire Resistance (rune)\n+18% to Lightning Resistance (rune)'
  const item = parseItem(raw)
  const options = getResistanceRunePreviewOptions(item)!
  assert.deepEqual(options.occupiedRunes?.map(rune => rune.name), ['Desert Rune', 'Greater Storm Rune'])
  const result = previewResistanceRunes(item, ['Perfect Glacial Rune'], 1)!
  assert.equal(result.replaced?.name, 'Greater Storm Rune')
  assert.equal(result.item.stats['Fire Resistance'], 38)
  assert.equal(result.item.stats['Lightning Resistance'], undefined)
  assert.equal(result.item.stats['Cold Resistance'], 22)
  const draft = buildCraftComparisonDraft(buildPriceCheckDraft(item, 'Standard'), result.item, ['Lightning', 'Cold'])
  assert.ok(draft)
  assert.match(JSON.stringify(compilePriceCheckQuery(draft).payload), /pseudo_total_cold_resistance","value":\{"min":22\}/)
  assert.equal(previewResistanceRunes(item, ['Perfect Glacial Rune'], 2), undefined)
  const duplicates = parseItem(raw.replace('+18% to Lightning Resistance', '+14% to Fire Resistance'))
  const replaced = previewResistanceRunes(duplicates, ['Perfect Glacial Rune'], 1)!
  assert.equal(replaced.item.stats['Fire Resistance'], 38)
  assert.equal(replaced.item.stats['Cold Resistance'], 22)
  assert.equal((replaced.item.raw.match(/\+14% to Fire Resistance \(rune\)/g) ?? []).length, 1)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw.replace('Sockets: S S', 'Sockets: S S S'))), undefined)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw.replace('+18% to Lightning Resistance', '+19% to Lightning Resistance'))), undefined)
  assert.equal(getResistanceRunePreviewOptions(parseItem(raw + '\n20% increased Defence (rune)')), undefined)
})

test('deep audit craft preview regressions: Bonded item name allowed, implicit/enchant untouched, and ele-res preserves untouched elements', () => {
  // 1. Rare item named "Bonded Stride" is allowed while "12% increased Bonded Effect" mod stays rejected
  const bondedName = boots.replace('Storm Stride', 'Bonded Stride').replace('Sockets: S S', 'Sockets: S')
  assert.ok(getResistanceRunePreviewOptions(parseItem(bondedName)))
  assert.equal(getResistanceRunePreviewOptions(parseItem(bondedName + '\n12% increased Bonded Effect')), undefined)

  // 2. preview:ele-res stays active and updated when Fire resistance changes on a multi-res item
  const multiRes = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'Storm Stride', 'Wrapped Sandals', '--------',
    'Sockets: S', '--------',
    '+20% to Fire Resistance',
    '+25% to Cold Resistance',
  ].join('\n'))
  const baseDraft = buildPriceCheckDraft(multiRes, 'Standard')
  const preview = previewResistanceRunes(multiRes, ['Greater Desert Rune'])!
  const compared = buildCraftComparisonDraft(baseDraft, preview.item, ['Fire'])!
  assert.ok(compared.stats.some(s => s.key === 'preview:ele-res' && s.enabled && s.rolled === 63))
})
