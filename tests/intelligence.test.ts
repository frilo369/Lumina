import test from 'node:test'
import assert from 'node:assert/strict'
import { parseItem } from '../src/items'
import { catalogInput, convert, isStale, itemQuantity, priceCategory, priceLookup, quoteFor, type EconomySnapshot } from '../src/intelligence'
import { ninjaReference, poe2dbCatalogReference, poe2dbItemReference } from '../src/references'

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
