import test from 'node:test'
import assert from 'node:assert/strict'
import { currencyAtlas, currencyGroups, currencySprite } from '../src/currency-catalog'
import { currencyNames, marketIdByName, marketPairKey, pairHistory, parseMarketWatch, type MarketHistory } from '../src/market'
import { budgetPrices, decodeCraftBudget, updateMaterial } from '../src/craft-budget'
import { filterPreview, filterRules, filterSamples, filterSource, originalFilter, readFilterConfig, readFilterImport } from '../src/loot-filter'
import { parseItem } from '../src/items'
import { catalogInput, convert, isStale, itemQuantity, priceCategory, priceLookup, quoteFor, type EconomySnapshot } from '../src/intelligence'
import { ninjaReference, poe2dbCatalogReference, poe2dbItemReference } from '../src/references'

test('the bundled atlas covers each listed currency group and exchange label', () => {
  const names = currencyGroups.flatMap(([, entries]) => entries.map(([name]) => name))
  assert.ok(names.length >= 690)
  assert.equal(new Set(names).size, names.length)
  for (const [group, entries] of currencyGroups) {
    assert.ok(entries.length > 0, group)
    for (const [name, sprite] of entries) {
      assert.equal(currencySprite(name), sprite, name)
      assert.ok(Number.isInteger(sprite) && sprite >= 0 && sprite < currencyAtlas.columns * currencyAtlas.rows, name)
    }
  }
  for (const name of [...Object.values(currencyNames), 'Gold', "Hinekora’s Lock", 'Preserved Cranium',
    'Greater Essence of the Body', 'Soul Core of Topotante', 'Lesser Desert Rune', 'Simulacrum Splinter',
    'Bear Idol', 'Uncut Spirit Gem', "Catha's Brilliance", "Einhar's Beastrite", "Romira's Requital", "Tangmazu's Thurible"]) {
    assert.notEqual(currencySprite(name), undefined, name)
  }
  assert.equal(currencyNames.CurrencyUpgradeToRare, 'Orb of Alchemy')
  assert.equal(currencyNames.CurrencyUpgradeMagicToRare, 'Regal Orb')
  assert.equal(currencySprite('Wrapped Sandals'), undefined)
})

test('prices copied 0.5.5 currencies in their observed provider categories', () => {
  const cases = [
    ['Liquid Verisium', 'Verisium'],
    ['Runic Alloy', 'Verisium'],
    ['Thaumaturgic Flux (Level 20)', 'Expedition'],
    ['Concentrated Liquid Fear', 'Delirium'],
    ["Jiquani's Soul Core of Quaking", 'SoulCores'],
  ] as const
  for (const [name, category] of cases) {
    const item = parseItem('Item Class: Stackable Currency\nRarity: Currency\n' + name.replaceAll("'", '’') + '\n--------\nStack Size: 3/20')
    assert.deepEqual(priceLookup(item), { name, category })
    assert.equal(itemQuantity(item), 3)
  }
})

test('matches exchange labels only to an unambiguous ID observed in the selected league', () => {
  const name = "Jiquani's Soul Core of Quaking"
  const row = { hour: 3600, league: 'Trade', from: 'exalted', to: 'core', from_volume: 450, to_volume: 3 }
  const history: MarketHistory = { markets: [row, { ...row, league: 'Standard', to: 'legacy' }],
    names: { core: name, legacy: name, exalted: 'Exalted Orb' }, observed_at: 7200, missing_hours: 0, saved: false, warning: null }
  assert.equal(marketIdByName(history, 'Trade', name.replace("'", '’')), 'core')
  assert.equal(marketIdByName(history, 'Standard', name), 'legacy')
  assert.equal(marketIdByName(history, 'Hardcore', name), undefined)
  assert.equal(pairHistory(history.markets, 'Trade', 'core', 'exalted').at(-1)?.rate, 150)
  history.markets.push({ ...row, to: 'legacy' })
  assert.equal(marketIdByName(history, 'Trade', name), undefined)
})

test('filter strictness follows area level and protects exceptional or socketed gear', () => {
  const config = readFilterConfig(JSON.stringify({ preset: 'strict', priority: ['Divine Orb', 'Vaal Orb', 'Invalid"\nHide'] }))
  const rules = filterRules(config)
  const [divine, , uncut, , plain, magic, socketed, rare] = filterSamples
  assert.equal(filterPreview(rules, divine, 80)?.label, 'Priority drops')
  assert.equal(filterPreview(rules, uncut, 80)?.visible, true)
  assert.equal(filterPreview(rules, plain, 40)?.visible, true)
  assert.equal(filterPreview(rules, plain, 70)?.visible, false)
  assert.equal(filterPreview(rules, magic, 70)?.visible, false)
  assert.equal(filterPreview(rules, { ...plain, always: true }, 70)?.visible, true)
  assert.equal(filterPreview(rules, { ...plain, fractured: true }, 70)?.visible, true)
  assert.equal(filterPreview(rules, socketed, 70)?.visible, true)
  assert.equal(filterPreview(rules, rare, 70)?.visible, true)
  assert.deepEqual(config.priority, ['Divine Orb', 'Vaal Orb'])
  assert.match(filterSource(config), /\r\nHide\r\n[\s\S]*ItemLevel < 82/)
  const original = 'Hide\n    BaseType == "Scroll of Wisdom"\n'
  const overlay = filterSource(config, original)
  assert.ok(overlay.endsWith(original))
  assert.ok(!overlay.includes('ItemLevel'))
  assert.match(overlay, /BaseType == "Divine Orb" "Vaal Orb"/)
})

test('craft budgets preserve manual currency and use direct prices from the selected league', () => {
  const history: MarketHistory = { markets: [
    { hour: 2000, league: 'Trade', from: 'divine', to: 'exalted', from_volume: 2, to_volume: 500 },
    { hour: 2000, league: 'Other', from: 'exalted', to: 'vaal', from_volume: 10, to_volume: 5 },
  ], names: { divine: 'Divine Orb', exalted: 'Exalted Orb', vaal: 'Vaal Orb' }, observed_at: 2000, missing_hours: 0, saved: false, warning: null }
  const budget = decodeCraftBudget(JSON.stringify({ currency: 'Exalted Orb', league: 'Trade', attempts: 3, materials: [
    { name: 'Divine Orb', count: 3 },
    { name: 'Vaal Orb', count: 2 },
    { name: 'Wrapped Sandals', count: 1, price: { amount: 5, currency: 'Divine Orb' } },
    { name: 'Base', count: 1, price: { amount: 0, currency: 'Exalted Orb' } },
  ] }))
  assert.deepEqual(budgetPrices(budget, history), [
    { unit: 250, source: 'exchange', hour: 2000 }, undefined, { unit: 1250, source: 'manual-exchange', hour: 2000 }, { unit: 0, source: 'manual' },
  ])
  assert.deepEqual(budgetPrices({ ...budget, currency: 'Divine Orb' }, history)[2], { unit: 5, source: 'manual' })
  assert.equal(budgetPrices({ ...budget, league: 'Other' }, history)[2], undefined)
  assert.equal(budgetPrices({ ...budget, league: 'Other', materials: [{ ...budget.materials[2], name: 'Vaal Orb' }] }, history)[0], undefined)
  assert.deepEqual(budgetPrices({ ...budget, currency: 'Divine Orb' })[3], { unit: 0, source: 'manual' })
})

test('re-importing a Lumina export keeps one copy of the overrides and the original rules', () => {
  const config = readFilterConfig(JSON.stringify({ priority: ['Divine Orb'] }))
  const crlf = String.fromCharCode(13, 10)
  const bom = String.fromCharCode(0xfeff)
  const original = ['', '', '# My rules', 'Show', '    Rarity = Unique', ''].join(crlf)
  const first = filterSource(config, bom + original)
  assert.ok(first.endsWith(crlf + crlf + original))
  assert.equal(originalFilter(first), original)
  assert.equal(originalFilter(bom + first), original)
  const second = filterSource(config, originalFilter(first))
  assert.equal(second, first)
  assert.equal(filterSource(config, originalFilter(second)), first)
  assert.equal(filterSource(config, first), first)
  assert.deepEqual(readFilterImport(first), { config, existing: original })
  assert.equal(second.match(/BaseType == "Divine Orb"/g)?.length, 1)
  assert.equal(originalFilter(original), original)
  // An export without the end marker cannot be split safely, so it is kept whole.
  const unmarked = ['# Lumina · Path of Exile 2', 'Show', ''].join(crlf)
  assert.equal(originalFilter(unmarked), unmarked)
})

test('standalone exports reopen as editable presets, including older exports', () => {
  const config = readFilterConfig(JSON.stringify({
    preset: 'strict', palette: 'ice', font: 39, sound: 0,
    priority: ['Divine Orb', "Jiquani's Soul Core of Quaking"],
  }))
  const exported = filterSource(config)
  const legacy = exported.replace(/^# Lumina settings v1 .+\r\n/m, '')
  assert.deepEqual(readFilterImport(exported), { config, existing: '' })
  assert.deepEqual(readFilterImport(legacy.replaceAll('\r\n', '\n')), { config, existing: '' })
  assert.deepEqual(readFilterImport(filterSource({ ...config, priority: [] })), { config: { ...config, priority: [] }, existing: '' })
  const edited = exported.replace('ItemLevel < 82', 'ItemLevel < 78')
  assert.deepEqual(readFilterImport(edited), { existing: edited })
  assert.ok(filterSource(config, edited).endsWith(edited))
  const reopened = readFilterImport(exported)
  const changed = filterSource({ ...reopened.config!, priority: ['Chaos Orb'] }, reopened.existing)
  assert.equal(changed.match(/BaseType == "Chaos Orb"/g)?.length, 1)
  assert.ok(!changed.includes('BaseType == "Divine Orb"'))
})

test('updating a craft quantity keeps a manual price saved in another currency', () => {
  const sandals = { name: 'Wrapped Sandals', count: 1, price: { amount: 5, currency: 'Divine Orb' as const } }
  assert.deepEqual(updateMaterial(sandals, 2, '', 'Exalted Orb'), { ...sandals, count: 2 })
  assert.deepEqual(updateMaterial(sandals, 2, '40', 'Exalted Orb').price, { amount: 40, currency: 'Exalted Orb' })
  assert.equal(updateMaterial(sandals, 2, ' ', 'Divine Orb').price, undefined)
  assert.throws(() => updateMaterial(sandals, 0, '', 'Exalted Orb'))
  assert.throws(() => updateMaterial(sandals, 1, '-1', 'Exalted Orb'))
})

test('keeps Exchange watch pairs separate by league and deduplicates saved rows', () => {
  const pair = { league: 'Trade', from: 'divine', to: 'vaal', fromName: 'Divine Orb', toName: 'Vaal Orb' }
  const other = { ...pair, league: 'Hardcore' }
  const rows = parseMarketWatch(JSON.stringify([pair, other, pair, { ...pair, to: 'divine' }, null]))
  assert.deepEqual(rows, [pair, other])
  assert.notEqual(marketPairKey(pair), marketPairKey(other))
})
test('advanced copied hybrid, fractured, corrupted, and socketed modifiers keep their provenance', () => {
  const item = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'Stone Pace', 'Wrapped Sandals', '--------', 'Item Level: 79', '--------',
    '{ Fractured Prefix Modifier "Blistering" (Tier: 2) — Speed }',
    '30(30-34)% increased Movement Speed',
    '{ Prefix Modifier "Hybrid Example" (Tier: 4) }', '+10(9-12) to maximum Life', '+12(10-14) to Stun Threshold',
    '+10% to Fire Resistance (corrupted)', '+5 to Intelligence (socketed)', '--------', 'Corrupted',
  ].join('\n'))
  assert.deepEqual(item.modifierGroups.map(row => [row.kind, row.affix, row.tier, row.lines.length]), [
    ['fractured', 'prefix', 2, 1], ['explicit', 'prefix', 4, 2], ['corrupted', undefined, undefined, 1], ['socketed', undefined, undefined, 1],
  ])
  assert.equal(catalogInput(item).standard_equipment, false)
})

test('matches one exact unique including corruption and excludes rare gear and variants', () => {
  const item = parseItem('Item Class: Boots\nRarity: Unique\nWanderlust\nWrapped Sandals\n--------\n20% increased Movement Speed')
  const snapshot: EconomySnapshot = { league: 'Test league', category: 'UniqueArmours', primary: 'divine',
    primary_name: 'Divine Orb', observed_at: 1000, valid_until: 2000, quotes: [
      { id: '1', name: 'Wanderlust', base: 'Wrapped Sandals', corrupted: false, price: .1, trend: [] },
      { id: '2', name: 'Wanderlust', base: 'Wrapped Sandals', corrupted: true, price: .5, trend: [] },
    ] }
  assert.equal(priceCategory(item), 'UniqueArmours')
  assert.equal(quoteFor(item, snapshot)?.quote.price, .1)
  assert.equal(quoteFor({ ...item, rarity: 'Rare' }, snapshot), undefined)
  assert.equal(quoteFor({ ...item, base: undefined }, snapshot), undefined)
  assert.equal(quoteFor(item, { ...snapshot, quotes: [{ ...snapshot.quotes[0], variant: 'special' }] }), undefined)
  assert.equal(isStale(snapshot, 1500), false)
  assert.equal(isStale(snapshot, 2000), false)
  assert.equal(isStale(snapshot, 1000 + 2 * 60 * 60 * 1000 + 1), true)
  assert.equal(isStale({ ...snapshot, warning: 'Proxy offline' }, 1500), true)
})

test('attaches explicit copy tags to the same named hybrid or fractured modifier', () => {
  const item = parseItem([
    'Item Class: Boots', 'Rarity: Rare', 'Stone Pace', 'Wrapped Sandals', '--------',
    '{ Fractured Prefix Modifier "Combined" (Tier: 2) — Life, Armour }',
    '+23 to maximum Life (explicit) (fractured)', '+40 to Armour (explicit)',
  ].join('\n'))
  assert.equal(item.modifierGroups.length, 1)
  assert.equal(item.modifierGroups[0].kind, 'fractured')
  assert.deepEqual(item.modifierGroups[0].lines, ['+23 to maximum Life', '+40 to Armour'])
})

test('cross rates divide primary values and reject missing endpoints and invalid quantities', () => {
  const snapshot: EconomySnapshot = { league: 'Test league', category: 'Currency', primary: 'divine', primary_name: 'Divine Orb',
    observed_at: 100, valid_until: 300, quotes: [
      { id: 'divine', name: 'Divine Orb', price: 1, trend: [] },
      { id: 'chaos', name: 'Chaos Orb', price: .05, trend: [] },
    ] }
  assert.deepEqual(convert(snapshot, 'divine', 'chaos', '2'), { amount: 40, name: 'Chaos Orb' })
  assert.equal(convert(snapshot, 'chaos', 'divine', '-1'), undefined)
  assert.equal(convert(snapshot, 'missing', 'chaos', '4'), undefined)
})

test('reads an item’s stack quantity independently of its maximum stack size', () => {
  const item = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 2/10')
  assert.equal(itemQuantity(item), 2)
  assert.equal(itemQuantity({ properties: { 'Stack Size': '0/10' } }), 1)
})

test('uses the uncut gem level as part of the exact market identity', () => {
  const raw = 'Item Class: Uncut Skill Gems\nRarity: Gem\nUncut Skill Gem\n--------\n'
  const level20 = parseItem(raw + 'Level: 20\nItem Level: 82')
  assert.deepEqual(priceLookup(level20), { category: 'UncutGems', name: 'Uncut Skill Gem (Level 20)' })
  assert.deepEqual(priceLookup(parseItem(raw + 'Item Level: 82')), { category: 'UncutGems' })
  assert.deepEqual(priceLookup(parseItem(raw.replace('Uncut Skill Gem\n-', 'Uncut Skill Gem (Level 19)\n-') + 'Level: 20')), { category: 'UncutGems' })
  const snapshot: EconomySnapshot = { league: 'Standard', category: 'UncutGems', primary: 'divine', primary_name: 'Divine Orb',
    observed_at: 1000, valid_until: 2000, quotes: [
      { id: 'gem-19', name: 'Uncut Skill Gem (Level 19)', price: 1, trend: [] },
      { id: 'gem-20', name: 'Uncut Skill Gem (Level 20)', price: 10, trend: [] },
    ] }
  assert.equal(quoteFor(level20, snapshot), undefined)
  assert.equal(quoteFor({ ...level20, name: priceLookup(level20).name! }, snapshot)?.quote.price, 10)
})

test('routes supported copies to the relevant market category without pricing unsupported gear', () => {
  const item = (group: string, rarity: string, name: string) => parseItem(`Item Class: ${group}\nRarity: ${rarity}\n${name}`)
  assert.equal(priceCategory(item('Augment', 'Currency', 'Soul Core of Opiloti')), 'SoulCores')
  assert.equal(priceCategory(item('Stackable Currency', 'Currency', 'Carapace Catalyst')), 'Breach')
  assert.equal(priceCategory(item('Map Fragments', 'Currency', 'Fragment of the North')), 'Fragments')
  assert.equal(priceCategory(item('Tablet', 'Normal', 'Breach Precursor Tablet')), 'PrecursorTablets')
  assert.equal(priceCategory(item('Lineage Support Gems', 'Gem', 'Brutus’ Brain')), 'LineageSupportGems')
  assert.equal(priceCategory(item('Tablet', 'Magic', 'Breach Precursor Tablet of Plenty')), undefined)
  assert.equal(priceCategory(item('Boots', 'Rare', 'Drop')), undefined)
})

test('opens the intended website and uses the provider’s verified detail slug', () => {
  const unique = parseItem('Item Class: Belts\nRarity: Unique\nHeadhunter\nHeavy Belt')
  assert.equal(poe2dbItemReference(unique), 'https://poe2db.tw/us/Headhunter')
  assert.equal(poe2dbItemReference({ ...unique, flags: ['Unidentified'] }), 'https://poe2db.tw/us/Heavy_Belt')
  assert.equal(poe2dbItemReference({ ...unique, rarity: 'Rare', base: undefined }), 'https://poe2db.tw/us/')
  assert.equal(poe2dbCatalogReference({ id: '1', kind: 'affix', name: 'Of Bears', category: 'Suffix', facts: [] }), 'https://poe2db.tw/us/Modifiers')
  assert.equal(ninjaReference('Forbidden Rites', 'UniqueAccessories', { details_id: 'headhunter-heavy-belt' }).url,
    'https://poe.ninja/poe2/economy/forbiddenrites/unique-accessories/headhunter-heavy-belt')
  assert.equal(ninjaReference('HC Forbidden Rites', 'Currency', { details_id: '../builds' }).url, 'https://poe.ninja/poe2/economy/forbiddenriteshc/currency')
  assert.equal(ninjaReference('Forbidden Rites', 'Breach', { details_id: 'carapace-catalyst' }).url, 'https://poe.ninja/poe2/economy')
  assert.equal(ninjaReference('Future league', 'Currency', { details_id: 'divine-orb' }).url, 'https://poe.ninja/poe2/economy')
})
