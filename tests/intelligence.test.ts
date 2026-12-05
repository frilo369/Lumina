import test from 'node:test'
import assert from 'node:assert/strict'
import { currencyAtlas, currencyGroups, currencySprite } from '../src/currency-catalog'
import { currencyNames, marketIdByName, marketPairKey, pairHistory, parseMarketWatch, type MarketHistory } from '../src/market'
import { budgetPrices, craftOddsEstimate, decodeCraftBudget, decodeCraftLibrary, updateMaterial } from '../src/craft-budget'
import { decodeBackup, encodeBackup } from '../src/backup'
import { pobDiagnostics } from '../src/pob-diagnostics'
import { filterPreview, filterRules, filterSamples, filterSource, originalFilter, readFilterConfig, readFilterImport } from '../src/loot-filter'
import { parseItem } from '../src/items'
import { decodeState, appendSessionEntries, archiveSession, journalRetentionText, sessionPaceMetrics, MAX_SESSION_ENTRIES, type Session } from '../src/state'
import { guides } from '../src/guide'
import { atlasRoutes } from '../src/atlas'
import { catalogInput, convert, decodePreferences, isStale, itemQuantity, priceCategory, priceLookup, quoteFor, togglePinnedCurrency, type EconomySnapshot } from '../src/intelligence'
import {
  TRADE_CURRENCIES,
  convertBetweenCurrencies,
  evaluateBulkBag,
  formatTriRate,
  isTradeCurrency,
  lookupCurrencyValuation,
  marketMovers,
  marketSignal,
  priceHistoryChartSvg,
  priceHistoryRange,
  searchAllMarketItems,
  sparklineSvg,
} from '../src/market-valuation'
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

test('journal retention limits track dropped events and explain changes to displayed totals', () => {
  const startedAt = 1_700_000_000_000
  const session: Session = { name: 'Long session', startedAt, entries: [] }
  const initial = [
    { at: startedAt + 1, kind: 'map' as const, text: 'Map attempt · Digsite' },
    { at: startedAt + 2, kind: 'death' as const, text: 'Death recorded manually' },
    { at: startedAt + 3, kind: 'loot' as const, text: 'Market estimate · 1 × Divine Orb',
      value: { league: 'Standard', currency: 'Exalted Orb', amount: 250, observedAt: startedAt } },
    ...Array.from({ length: MAX_SESSION_ENTRIES }, (_, i) => ({
      at: startedAt + 10 + i, kind: 'note' as const, text: 'Note ' + i,
    })),
  ]
  const outcome = appendSessionEntries(session, initial)
  assert.equal(session.entries.length, MAX_SESSION_ENTRIES)
  assert.equal(outcome.dropped, 3)
  assert.equal(outcome.affectedTotals, true)
  assert.equal(session.dropped, 3)
  assert.equal(session.droppedTotals, true)
  const notice = journalRetentionText(session)
  assert.match(notice, /3 older events were dropped/)
  assert.match(notice, /Displayed map attempts, deaths, and loot or cost totals cover only the 1,000 retained events/)

  // Reloading a save preserves dropped metadata and trims oversized legacy sessions cleanly.
  const reloaded = decodeState(JSON.stringify({ session }))
  assert.equal(reloaded.session?.dropped, 3)
  assert.equal(reloaded.session?.droppedTotals, true)
  assert.equal(reloaded.session?.entries.length, MAX_SESSION_ENTRIES)

  // Archiving past 10 sessions reports dropped oldest archive entries.
  let archive: Session[] = []
  for (let i = 0; i < 10; i++) {
    archive = archiveSession(archive, { name: 'Past ' + i, startedAt: startedAt + i, finishedAt: startedAt + i + 1, entries: [] }).archive
  }
  const eleventh = archiveSession(archive, { name: 'Past 10', startedAt: startedAt + 20, finishedAt: startedAt + 21, entries: [] })
  assert.equal(eleventh.archive.length, 10)
  assert.equal(eleventh.dropped, 1)
})

test('upgrade migration and partly corrupt saves preserve unrelated player data', () => {
  const legacyBaseline = 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\n+23 to maximum Life\n+18% to Cold Resistance'
  const legacy = decodeState(JSON.stringify({
    inspected: legacyBaseline,
    baseline: legacyBaseline,
    guardrails: { 'Cold Resistance': { current: 75, minimum: 75 }, BadStat: { current: 'oops', minimum: 10 } },
    checked: ['clearfell', 123, 'crowbell'],
    pinned: ['clearfell'],
    shortcut: 'Ctrl+Alt+I',
    session: {
      name: 'Corrupt mix', startedAt: 1000,
      entries: [
        { at: 1001, kind: 'note', text: 'Valid note' },
        { at: 'bad-time', kind: 'note', text: 'Dropped corrupt entry' },
        { at: 1002, kind: 'loot', text: 'Bad valuation', value: { league: 'Standard', currency: 'Divine Orb', amount: -5, observedAt: 1002 } },
      ],
    },
  }))
  assert.equal(legacy.gear.length, 1)
  assert.equal(legacy.gear[0].slot, 1)
  assert.equal(legacy.gear[0].thresholds['Cold Resistance']?.minimum, 75)
  assert.deepEqual(legacy.campaigns[0].checked, ['clearfell', 'crowbell'])
  assert.equal(legacy.shortcut, 'Ctrl+Alt+I')
  assert.deepEqual(legacy.session?.entries, [{ at: 1001, kind: 'note', text: 'Valid note' }])

  const prefs = decodePreferences(JSON.stringify({
    proxy: 'http://127.0.0.1:4388', league: 'Forbidden Rites', category: 'InvalidCategory',
    characters: [{ id: 'a'.repeat(64), name: 'Witch' }, { id: 'not-a-hash', name: 'Bad' }],
    character: 'a'.repeat(64),
    watch: [{ league: 'Standard', category: 'Currency', id: 'divine', name: 'Divine Orb' }, { league: 'Standard', category: 'Bad', id: 'x', name: 'X' }],
  }))
  assert.equal(prefs.proxy, 'http://127.0.0.1:4388')
  assert.equal(prefs.category, 'Currency')
  assert.equal(prefs.characters.length, 1)
  assert.equal(prefs.watch.length, 1)
})

test('exact uncut gem level identity matches only the matching level quote with full scope metadata', () => {
  const snapshot: EconomySnapshot = {
    league: 'Forbidden Rites', category: 'UncutGems', primary: 'divine', primary_name: 'Divine Orb',
    observed_at: 1_796_300_000_000, valid_until: 1_796_303_600_000, quotes: [
      { id: 'gem-19', name: 'Uncut Skill Gem (Level 19)', price: 0.5, trend: [] },
      { id: 'gem-20', name: 'Uncut Skill Gem (Level 20)', price: 2.5, trend: [] },
    ],
  }
  const gem = parseItem('Item Class: Uncut Skill Gems\nRarity: Gem\nUncut Skill Gem\n--------\nLevel: 20\nItem Level: 82')
  const lookup = priceLookup(gem)
  const estimate = quoteFor({ ...gem, name: lookup.name! }, snapshot)
  assert.equal(estimate?.quote.name, 'Uncut Skill Gem (Level 20)')
  assert.equal(estimate?.quote.price, 2.5)
  assert.equal(estimate?.snapshot.league, 'Forbidden Rites')
  assert.equal(estimate?.snapshot.primary_name, 'Divine Orb')
  assert.equal(estimate?.snapshot.observed_at, 1_796_300_000_000)
})

test('third-party filters with comments, Import, custom sounds, and mixed line endings round-trip cleanly twice', () => {
  const thirdParty = [
    '# Third-party filter header',
    'Import "shared-sounds.filter" Optional',
    '',
    'Show # Custom sound rule',
    '    Class == "Stackable Currency"',
    '    BaseType == "Divine Orb"',
    '    CustomAlertSound "drop.mp3" 300',
    '    SetFontSize 45',
    '',
  ].join('\n')
  const config = readFilterConfig(JSON.stringify({ preset: 'maps', palette: 'crimson', font: 40, sound: 4, priority: ['Divine Orb', 'Mirror of Kalandra'] }))
  const first = filterSource(config, thirdParty)
  assert.ok(first.endsWith(thirdParty))
  assert.equal(first.match(/BaseType == "Divine Orb" "Mirror of Kalandra"/g)?.length, 1)

  const reimport1 = readFilterImport(first)
  assert.deepEqual(reimport1.config, config)
  assert.equal(reimport1.existing, thirdParty)

  const edited = { ...reimport1.config!, priority: ['Divine Orb', 'Chaos Orb'] }
  const second = filterSource(edited, reimport1.existing)
  assert.ok(second.endsWith(thirdParty))
  assert.equal(second.match(/BaseType == "Divine Orb" "Chaos Orb"/g)?.length, 1)
  assert.ok(!second.includes('Mirror of Kalandra'))

  const reimport2 = readFilterImport(second)
  assert.deepEqual(reimport2.config, edited)
  assert.equal(reimport2.existing, thirdParty)
  assert.equal(filterSource(reimport2.config!, reimport2.existing), second)
})

test('newly observed 0.5.5.10 items and curated guides/atlas confirmations are present', () => {
  for (const [name, category] of [
    ['Ancient Diluted Liquid Greed', 'Delirium'],
    ["Aldur's Saga", 'Expedition'],
    ['Thaumaturgic Flux (Level 13)', 'Expedition'],
    ["Jiquani's Soul Core of Automation", 'SoulCores'],
    ['Protective Alloy', 'Verisium'],
  ] as const) {
    const item = parseItem('Item Class: Stackable Currency\nRarity: Currency\n' + name)
    assert.deepEqual(priceLookup(item), { name, category })
  }
  assert.ok(guides.some(g => g.id === 'candlemass' && g.reward?.includes('+20 to maximum Life')))
  assert.ok(guides.some(g => g.id === 'valley-medallion' && g.confirmInGame))
  assert.ok(guides.some(g => g.id === 'blind-beast'))
  assert.ok(atlasRoutes.every(route => Boolean(route.confirmInGame)))
})

test('craft budget library migrates legacy single budget and estimates binomial hit odds', () => {
  const legacy = JSON.stringify({ name: 'Bow slam', league: 'Standard', currency: 'Divine Orb', attempts: 5, materials: [{ name: 'Exalted Orb', count: 2 }] })
  const migrated = decodeCraftLibrary(null, legacy)
  assert.equal(migrated.budgets.length, 1)
  assert.equal(migrated.budgets[0].name, 'Bow slam')
  assert.equal(migrated.activeId, migrated.budgets[0].id)

  const multi = decodeCraftLibrary(JSON.stringify({
    activeId: 'b2',
    budgets: [
      { id: 'b1', name: 'Ring craft', league: 'Standard', currency: 'Chaos Orb', attempts: 10, hitChance: 5, materials: [] },
      { id: 'b2', name: 'Bow craft', league: 'Standard', currency: 'Divine Orb', attempts: 3, hitChance: 25, materials: [] },
      { id: 'b2', name: 'Duplicate id ignored', league: 'Standard', currency: 'Divine Orb', attempts: 1, materials: [] },
    ],
  }), null)
  assert.equal(multi.budgets.length, 2)
  assert.equal(multi.activeId, 'b2')
  assert.equal(multi.budgets[0].hitChance, 5)
  assert.equal(multi.budgets[1].hitChance, 25)

  assert.deepEqual(craftOddsEstimate(100), { average: 1, median: 1, p90: 1 })
  assert.deepEqual(craftOddsEstimate(50), { average: 2, median: 1, p90: 4 })
  assert.deepEqual(craftOddsEstimate(10), { average: 10, median: 7, p90: 22 })
  assert.equal(craftOddsEstimate(0), undefined)
  assert.equal(craftOddsEstimate(101), undefined)
})

test('loot filter target crafting bases highlight above item level and round-trip cleanly', () => {
  const config = readFilterConfig(JSON.stringify({
    preset: 'strict', palette: 'gold', font: 42, sound: 6,
    priority: ['Divine Orb'],
    bases: ['Dualstring Bow', 'Gemini Bow', 'Bad"Quote', 'Dualstring Bow'],
    baseMinLevel: 82,
  }))
  assert.deepEqual(config.bases, ['Dualstring Bow', 'Gemini Bow'])
  assert.equal(config.baseMinLevel, 82)

  const rules = filterRules(config, false)
  const highBow = filterPreview(rules, { base: 'Dualstring Bow', itemClass: 'Bows', rarity: 'Normal', itemLevel: 82 }, 78)
  const lowBow = filterPreview(rules, { base: 'Dualstring Bow', itemClass: 'Bows', rarity: 'Magic', itemLevel: 79 }, 78)
  assert.equal(highBow?.visible, true)
  assert.equal(highBow?.label, 'Target crafting bases')
  assert.equal(lowBow?.visible, false)

  const exported = filterSource(config)
  assert.match(exported, /# Target crafting bases\r\nShow\r\n    BaseType == "Dualstring Bow" "Gemini Bow"\r\n    ItemLevel >= 82/)
  const reimported = readFilterImport(exported)
  assert.deepEqual(reimported.config, config)
  assert.deepEqual(reimported.config?.priority, ['Divine Orb'])

  const thirdParty = 'Show\n    BaseType == "Scroll of Wisdom"\n'
  const overlayExport = filterSource(config, thirdParty)
  const overlayReimport = readFilterImport(overlayExport)
  assert.deepEqual(overlayReimport.config, config)
  assert.equal(overlayReimport.existing, thirdParty)
})

test('local workspace backup encodes, restores, and handles invalid or partly corrupt files safely', () => {
  const encoded = encodeBackup({
    state: decodeState(JSON.stringify({ shortcut: 'Ctrl+Alt+X', pinned: ['clearfell'] })),
    intelligence: decodePreferences(JSON.stringify({ league: 'Standard', category: 'Currency' })),
    craftLibrary: decodeCraftLibrary(JSON.stringify({ activeId: 'c1', budgets: [{ id: 'c1', name: 'Boots', league: 'Standard', currency: 'Chaos Orb', attempts: 4, hitChance: 10, materials: [] }] }), null),
    filterConfig: readFilterConfig(JSON.stringify({ preset: 'maps', bases: ['Gemini Bow'], baseMinLevel: 81 })),
    exchangeWatch: [{ league: 'Standard', from: 'divine', to: 'exalted', fromName: 'Divine Orb', toName: 'Exalted Orb' }],
    recentItems: ['Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\n+23 to maximum Life'],
  })
  const restored = decodeBackup(encoded)
  assert.equal(restored.state.shortcut, 'Ctrl+Alt+X')
  assert.deepEqual(restored.state.pinned, ['clearfell'])
  assert.equal(restored.craftLibrary.budgets[0].name, 'Boots')
  assert.equal(restored.craftLibrary.budgets[0].hitChance, 10)
  assert.deepEqual(restored.filterConfig.bases, ['Gemini Bow'])
  assert.equal(restored.exchangeWatch.length, 1)
  assert.equal(restored.recentItems.length, 1)

  assert.throws(() => decodeBackup('not json'), /not valid JSON/)
  assert.throws(() => decodeBackup(JSON.stringify({ version: 2, state: {} })), /supported Lumina backup/)
})

test('tri-currency valuation derives Exalted, Chaos, and Divine rates from poe.ninja snapshots with strict league isolation', () => {
  const now = Date.now()
  const currencySnap: EconomySnapshot = {
    league: 'Trade',
    category: 'Currency',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 5 * 60 * 1000,
    valid_until: now + 55 * 60 * 1000,
    quotes: [
      { id: 'divine', name: 'Divine Orb', details_id: 'divine-orb', price: 1, volume: 12000, listings: 400, trend: [0, 1.5, 4.2] },
      { id: 'exalted', name: 'Exalted Orb', details_id: 'exalted-orb', price: 0.004, volume: 50000, listings: 900, trend: [0, -1, -2.5] },
      { id: 'chaos', name: 'Chaos Orb', details_id: 'chaos-orb', price: 0.02, volume: 22000, listings: 600, trend: [0, 0.5, 1.0] },
    ],
  }
  const uniqueSnap: EconomySnapshot = {
    league: 'Trade',
    category: 'UniqueAccessories',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 10 * 60 * 1000,
    valid_until: now + 50 * 60 * 1000,
    quotes: [
      { id: 'hh', name: 'Headhunter', base: 'Heavy Belt', corrupted: false, details_id: 'headhunter-heavy-belt', price: 20, volume: 180, listings: 32, trend: [0, 2, 6.5] },
    ],
  }
  const standardSnap: EconomySnapshot = {
    league: 'Standard',
    category: 'UniqueAccessories',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 10 * 60 * 1000,
    valid_until: now + 50 * 60 * 1000,
    quotes: [
      { id: 'hh-std', name: 'Headhunter', base: 'Heavy Belt', corrupted: false, details_id: 'headhunter-heavy-belt', price: 35, trend: [] },
    ],
  }

  const hh = lookupCurrencyValuation('Headhunter', null, [currencySnap, uniqueSnap, standardSnap], 'Trade')
  assert.equal(hh.source, 'poe.ninja')
  assert.equal(hh.league, 'Trade')
  assert.equal(hh.category, 'Unique accessories')
  assert.equal(hh.ninjaCategory, 'UniqueAccessories')
  assert.equal(hh.detailsId, 'headhunter-heavy-belt')
  assert.equal(hh.listings, 32)
  assert.equal(hh.volume, 180)
  assert.equal(hh.stale, false)
  assert.equal(hh.changePct, 6.5)
  assert.equal(hh.rates['Divine Orb'], 20)
  assert.equal(hh.rates['Exalted Orb'], 5000)
  assert.equal(hh.rates['Chaos Orb'], 1000)

  const divine = lookupCurrencyValuation('Divine Orb', null, [currencySnap], 'Trade')
  assert.equal(divine.rates['Divine Orb'], 1)
  assert.equal(divine.rates['Exalted Orb'], 250)
  assert.equal(divine.rates['Chaos Orb'], 50)

  const exalted = lookupCurrencyValuation('Exalted Orb', null, [currencySnap], 'Trade')
  assert.equal(exalted.rates['Exalted Orb'], 1)
  assert.equal(exalted.rates['Divine Orb'], 0.004)
  assert.ok(Math.abs((exalted.rates['Chaos Orb'] ?? 0) - 0.2) < 1e-9)

  // Trade Currency snapshot must NOT leak cross-rates into Standard league.
  const hhStandard = lookupCurrencyValuation('Headhunter', null, [currencySnap, uniqueSnap, standardSnap], 'Standard')
  assert.equal(hhStandard.league, 'Standard')
  assert.equal(hhStandard.rates['Divine Orb'], 35)
  assert.equal(hhStandard.rates['Exalted Orb'], undefined)
  assert.equal(hhStandard.rates['Chaos Orb'], undefined)

  // Missing Chaos Orb in Currency snapshot stays undefined rather than fabricated.
  const noChaosSnap: EconomySnapshot = {
    ...currencySnap,
    quotes: currencySnap.quotes.filter(q => q.name !== 'Chaos Orb'),
  }
  const hhNoChaos = lookupCurrencyValuation('Headhunter', null, [noChaosSnap, uniqueSnap], 'Trade')
  assert.equal(hhNoChaos.rates['Divine Orb'], 20)
  assert.equal(hhNoChaos.rates['Exalted Orb'], 5000)
  assert.equal(hhNoChaos.rates['Chaos Orb'], undefined)

  // Focused 1-quote Currency wrapper before full Currency snapshot still reads trade-currency cross-rates.
  const annulQuote = { id: 'annul', name: 'Orb of Annulment', price: 0.4, trend: [0, 2] }
  const fullCurrencyWithAnnul: EconomySnapshot = { ...currencySnap, quotes: [...currencySnap.quotes, annulQuote] }
  const singleQuoteCurrency: EconomySnapshot = { ...currencySnap, quotes: [annulQuote] }
  const annul = lookupCurrencyValuation('Orb of Annulment', null, [singleQuoteCurrency, fullCurrencyWithAnnul], 'Trade')
  assert.equal(annul.rates['Divine Orb'], 0.4)
  assert.equal(annul.rates['Exalted Orb'], 100)
  assert.equal(annul.rates['Chaos Orb'], 20)
})

test('tri-currency valuation derives observed rates and trend from GGG Exchange and keeps missing pairs undefined', () => {
  const hour1 = Math.floor(Date.now() / 1000) - 7200
  const hour2 = hour1 + 3600
  const market: MarketHistory = {
    observed_at: hour2,
    missing_hours: 0,
    saved: false,
    warning: null,
    names: {
      div: 'Divine Orb',
      ex: 'Exalted Orb',
      ch: 'Chaos Orb',
      omen: 'Omen of Dextral Erasure',
    },
    markets: [
      { hour: hour1, league: 'Trade', from: 'div', to: 'ex', from_volume: 10, to_volume: 2000 },
      { hour: hour2, league: 'Trade', from: 'div', to: 'ex', from_volume: 10, to_volume: 2500 },
      { hour: hour2, league: 'Trade', from: 'ex', to: 'ch', from_volume: 500, to_volume: 100 },
      { hour: hour1, league: 'Trade', from: 'omen', to: 'ex', from_volume: 4, to_volume: 400 },
      { hour: hour2, league: 'Trade', from: 'omen', to: 'ex', from_volume: 4, to_volume: 500 },
      // Different league must never mix into Trade.
      { hour: hour2, league: 'Other', from: 'div', to: 'ch', from_volume: 1, to_volume: 999 },
    ],
  }

  const omen = lookupCurrencyValuation('Omen of Dextral Erasure', market, [], 'Trade')
  assert.equal(omen.source, 'exchange')
  assert.equal(omen.league, 'Trade')
  assert.equal(omen.exchangeId, 'omen')
  assert.equal(omen.observedAt, hour2 * 1000)
  assert.equal(omen.rates['Exalted Orb'], 125)
  assert.ok(Math.abs((omen.rates['Divine Orb'] ?? 0) - 0.5) < 1e-9)
  assert.ok(Math.abs((omen.rates['Chaos Orb'] ?? 0) - 25) < 1e-9)
  assert.deepEqual(omen.trend, [0, 25])
  assert.equal(omen.changePct, 25)

  // Self-rate is 1 even when no market data exists, and unknown rates remain undefined.
  const offlineDivine = lookupCurrencyValuation('Divine Orb', null, [], 'Trade')
  assert.equal(offlineDivine.source, 'none')
  assert.equal(offlineDivine.rates['Divine Orb'], 1)
  assert.equal(offlineDivine.rates['Exalted Orb'], undefined)
  assert.equal(offlineDivine.rates['Chaos Orb'], undefined)

  // Missing Chaos pair in Other league leaves Exalted undefined.
  const otherDivine = lookupCurrencyValuation('Divine Orb', market, [], 'Other')
  assert.equal(otherDivine.source, 'exchange')
  assert.equal(otherDivine.rates['Divine Orb'], 1)
  assert.equal(otherDivine.rates['Chaos Orb'], 999)
  assert.equal(otherDivine.rates['Exalted Orb'], undefined)
})

test('unified market search deduplicates across Exchange, poe.ninja snapshots, and offline catalog', () => {
  const now = Date.now()
  const snap: EconomySnapshot = {
    league: 'Trade',
    category: 'UniqueAccessories',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now,
    valid_until: now + 3600_000,
    quotes: [
      { id: 'hh', name: 'Headhunter', base: 'Heavy Belt', corrupted: false, price: 25, trend: [] },
    ],
  }
  const market: MarketHistory = {
    observed_at: Math.floor(now / 1000),
    missing_hours: 0,
    saved: false,
    warning: null,
    names: { div: 'Divine Orb', ex: 'Exalted Orb' },
    markets: [{ hour: Math.floor(now / 1000), league: 'Trade', from: 'div', to: 'ex', from_volume: 5, to_volume: 1000 }],
  }

  const hhResults = searchAllMarketItems('headhunter', market, [snap], 'Trade', 5)
  assert.equal(hhResults[0]?.name, 'Headhunter')
  assert.equal(hhResults[0]?.valuation.rates['Divine Orb'], 25)
  assert.equal(hhResults[0]?.valuation.rates['Exalted Orb'], 5000)

  const divineResults = searchAllMarketItems('divine orb', market, [snap], 'Trade', 10)
  assert.equal(divineResults[0]?.name, 'Divine Orb')
  assert.equal(divineResults.filter(row => row.name === 'Divine Orb').length, 1)

  const catalogResults = searchAllMarketItems('soul core quaking', market, [snap], 'Trade', 5)
  assert.equal(catalogResults[0]?.name, "Jiquani's Soul Core of Quaking")
  assert.equal(catalogResults[0]?.valuation.source, 'none')

  const defaultList = searchAllMarketItems('', market, [snap], 'Trade', 6)
  assert.equal(defaultList.length, 6)
  assert.equal(defaultList[0]?.name, 'Divine Orb')
})

test('sparklineSvg, formatTriRate, and defaultCurrency preferences validate and format cleanly', () => {
  assert.equal(sparklineSvg([]), '')
  assert.equal(sparklineSvg([5]), '')
  assert.equal(sparklineSvg([null, 2, null]), '')

  const rising = sparklineSvg([0, 2, 5.5], 96, 28)
  assert.match(rising, /^<svg[^>]*viewBox="0 0 96 28"/)
  assert.match(rising, /<polyline/)
  assert.match(rising, /<polygon/)
  assert.match(rising, /<circle/)
  assert.match(rising, /#5ce08a/)

  const falling = sparklineSvg([0, -2, -8], 88, 24)
  assert.match(falling, /#ff6b6b/)

  const history = priceHistoryChartSvg([0, 4, -2, 6], 159.3, 420, 84)
  assert.match(history, /viewBox="0 0 420 84"/)
  assert.match(history, /<polyline/)
  assert.match(history, /<text /)

  assert.equal(formatTriRate(undefined), '—')
  assert.equal(formatTriRate(-1), '—')
  assert.equal(formatTriRate(0), '0')
  assert.equal(formatTriRate(0.004), '0.004')
  assert.equal(formatTriRate(0.004, 10), '0.04')
  assert.equal(formatTriRate(2.5, 5), '12.5')
  assert.equal(formatTriRate(0.00001), '1.0e-5')

  assert.deepEqual(TRADE_CURRENCIES, ['Exalted Orb', 'Chaos Orb', 'Divine Orb'])
  assert.equal(isTradeCurrency('Divine Orb'), true)
  assert.equal(isTradeCurrency('Mirror of Kalandra'), false)

  assert.equal(decodePreferences(null).defaultCurrency, 'Exalted Orb')
  assert.equal(decodePreferences(JSON.stringify({ defaultCurrency: 'Divine Orb' })).defaultCurrency, 'Divine Orb')
  assert.equal(decodePreferences(JSON.stringify({ defaultCurrency: 'Chaos Orb' })).defaultCurrency, 'Chaos Orb')
  assert.equal(decodePreferences(JSON.stringify({ defaultCurrency: 'Gold' })).defaultCurrency, 'Exalted Orb')

  const backup = encodeBackup({
    state: decodeState(null),
    intelligence: decodePreferences(JSON.stringify({ defaultCurrency: 'Chaos Orb', league: 'Trade' })),
    craftLibrary: decodeCraftLibrary(null, null),
    filterConfig: readFilterConfig(null),
    exchangeWatch: [],
    recentItems: [],
  })
  assert.equal(decodeBackup(backup).intelligence.defaultCurrency, 'Chaos Orb')
})

test('pobDiagnostics surfaces attribute shortfalls, uncapped resistances, empty core slots, and weakest max hit', () => {
  const baseReport = {
    engine: '0.23.1', tree: '0_5', level: 82, class: 'Witch', ascendancy: 'Infernalist',
    stats: {
      Str: 30, ReqStr: 30, Dex: 50, ReqDex: 65, Int: 120, ReqInt: 100,
      FireResist: 75, ColdResist: 52, LightningResist: 75, ChaosResist: -20,
      PhysicalMaximumHitTaken: 3500, FireMaximumHitTaken: 12000, ColdMaximumHitTaken: 9000,
      LightningMaximumHitTaken: 12000, ChaosMaximumHitTaken: 6000,
    },
    config: {},
    equipment: [{ slot: 'Helmet', name: 'Crown', base: 'Twig Circlet', rarity: 'Rare', corrupted: false }],
    gems: [], nodes: [], tree_nodes: [], skill_groups: [], settings: [], gem_library: [],
    ascendancies: { active: 1, choices: [] },
    sets: { skills: { active: 1, choices: [] }, gear: { active: 1, choices: [] }, tree: { active: 1, choices: [] }, config: { active: 1, choices: [] } },
    calculations: {}, minion: {},
    slots: ['Helmet', 'Amulet'],
  }
  const issues = pobDiagnostics(baseReport)
  assert.ok(issues.some(i => i.tone === 'is-danger' && i.title.includes('Attribute') && i.detail.includes('Dexterity short 15')))
  assert.ok(issues.some(i => i.tone === 'is-danger' && i.title.includes('Cold resistance below cap')))
  assert.ok(issues.some(i => i.tone === 'is-warn' && i.title.includes('Negative Chaos resistance')))
  assert.ok(issues.some(i => i.tone === 'is-warn' && i.title.includes('1 empty core equipment slot') && i.detail.includes('Amulet')))
  assert.ok(issues.some(i => i.tone === 'is-warn' && i.title.includes('Physical max hit')))

  const healthy = pobDiagnostics({
    ...baseReport,
    stats: {
      Str: 60, ReqStr: 30, Dex: 80, ReqDex: 65, Int: 140, ReqInt: 100,
      FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 20,
      PhysicalMaximumHitTaken: 9000, FireMaximumHitTaken: 12000, ColdMaximumHitTaken: 12000,
      LightningMaximumHitTaken: 12000, ChaosMaximumHitTaken: 8500,
    },
    equipment: [
      { slot: 'Helmet', name: 'Crown', base: 'Twig Circlet', rarity: 'Rare', corrupted: false },
      { slot: 'Amulet', name: 'Charm', base: 'Amber Amulet', rarity: 'Rare', corrupted: false },
    ],
  })
  assert.deepEqual(healthy, [])
})

test('pinned currencies, market movers, and session pace metrics compute accurately', () => {
  const prefs = decodePreferences(JSON.stringify({
    pinnedCurrencies: ['Orb of Annulment', 'orb of annulment', '  Fracturing Orb  ', ''],
  }))
  assert.deepEqual(prefs.pinnedCurrencies, ['Orb of Annulment', 'Fracturing Orb'])
  const added = togglePinnedCurrency(prefs.pinnedCurrencies, 'Divine Orb')
  assert.equal(added.pinned, true)
  assert.deepEqual(added.next, ['Orb of Annulment', 'Fracturing Orb', 'Divine Orb'])
  const removed = togglePinnedCurrency(added.next, 'orb of annulment')
  assert.equal(removed.pinned, false)
  assert.deepEqual(removed.next, ['Fracturing Orb', 'Divine Orb'])

  const now = Date.now()
  const snap: EconomySnapshot = {
    league: 'Trade',
    category: 'Currency',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now,
    valid_until: now + 3600_000,
    quotes: [
      { id: 'div', name: 'Divine Orb', price: 1, trend: [0, 0] },
      { id: 'ex', name: 'Exalted Orb', price: 0.004, trend: [0, 0.2] },
      { id: 'annul', name: 'Orb of Annulment', price: 0.5, trend: [0, 12.5] },
      { id: 'frac', name: 'Fracturing Orb', price: 2.0, trend: [0, -8.4] },
      { id: 'mirror', name: 'Mirror of Kalandra', price: 500, trend: [0, 4.2] },
    ],
  }
  const movers = marketMovers(null, [snap], 'Trade', 3)
  assert.deepEqual(movers.gainers.map(row => row.name), ['Orb of Annulment', 'Mirror of Kalandra'])
  assert.deepEqual(movers.decliners.map(row => row.name), ['Fracturing Orb'])

  const startedAt = 1_700_000_000_000
  const session: Session = {
    name: 'Mapping',
    startedAt,
    finishedAt: startedAt + 30 * 60_000,
    entries: [
      { at: startedAt + 60_000, kind: 'map', text: 'Map 1' },
      { at: startedAt + 600_000, kind: 'map', text: 'Map 2' },
      { at: startedAt + 700_000, kind: 'loot', text: 'Drop', value: { league: 'Trade', currency: 'Exalted Orb', amount: 120, observedAt: startedAt + 700_000 } },
      { at: startedAt + 800_000, kind: 'expense', text: 'Waystones', value: { league: 'Trade', currency: 'Exalted Orb', amount: 20, observedAt: startedAt + 800_000 } },
    ],
  }
  const pace = sessionPaceMetrics(session)
  assert.equal(pace.maps, 2)
  assert.equal(pace.mapsPerHour, 4)
  assert.equal(pace.valuations.length, 1)
  assert.equal(pace.valuations[0].net, 100)
  assert.equal(pace.valuations[0].netPerHour, 200)
  assert.equal(pace.valuations[0].netPerMap, 50)

  const shortPace = sessionPaceMetrics({ ...session, finishedAt: startedAt + 2 * 60_000 })
  assert.equal(shortPace.valuations[0].netPerHour, undefined)
  assert.equal(shortPace.valuations[0].netPerMap, 50)
})

test('evaluateBulkBag sums multi-item loot in Divine, Exalted, and Chaos while tracking unpriced lines', () => {
  const now = Date.now()
  const snap: EconomySnapshot = {
    league: 'Trade',
    category: 'Currency',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now,
    valid_until: now + 3600_000,
    quotes: [
      { id: 'div', name: 'Divine Orb', price: 1, trend: [] },
      { id: 'ex', name: 'Exalted Orb', price: 0.004, trend: [] },
      { id: 'ch', name: 'Chaos Orb', price: 0.02, trend: [] },
      { id: 'annul', name: 'Orb of Annulment', price: 0.5, trend: [] },
    ],
  }
  const bag = evaluateBulkBag([
    { name: 'Divine Orb', quantity: 2 },
    { name: 'Orb of Annulment', quantity: 4 },
    { name: 'Unknown Mystery Orb', quantity: 3 },
  ], null, [snap], 'Trade')
  assert.equal(bag.league, 'Trade')
  assert.equal(bag.totals['Divine Orb'], 4)
  assert.equal(bag.totals['Exalted Orb'], 1000)
  assert.equal(bag.totals['Chaos Orb'], 200)
  assert.equal(bag.missingByCurrency['Divine Orb'], 1)
  assert.equal(bag.missingByCurrency['Exalted Orb'], 1)
  assert.equal(bag.missingByCurrency['Chaos Orb'], 1)

  const state = decodeState(JSON.stringify({ ignoredMapRisks: ['recovery', 'ground', 'recovery'] }))
  assert.deepEqual(state.ignoredMapRisks, ['recovery', 'ground'])
})

test('marketSignal classifies observed liquidity, direction, and trend range without fabricating missing values', () => {
  const high = marketSignal({
    name: 'Divine Orb',
    category: 'Currency',
    league: 'Trade',
    source: 'poe.ninja',
    rates: { 'Divine Orb': 1, 'Exalted Orb': 250 },
    trend: [0, null, -1.5, 2.0, 4.2],
    changePct: 4.2,
    volume: 12000,
    listings: 400,
  })
  assert.deepEqual(high, {
    liquidity: 'high',
    liquidityLabel: 'High liquidity',
    direction: 'up',
    rangeLow: -1.5,
    rangeHigh: 4.2,
  })

  const active = marketSignal({
    name: 'Headhunter',
    category: 'Unique accessories',
    league: 'Trade',
    source: 'poe.ninja',
    rates: { 'Divine Orb': 20 },
    trend: [0, -2.5, -5.0],
    changePct: -5.0,
    volume: 180,
    listings: 32,
  })
  assert.deepEqual(active, {
    liquidity: 'active',
    liquidityLabel: 'Active',
    direction: 'down',
    rangeLow: -5.0,
    rangeHigh: 0,
  })

  const thin = marketSignal({
    name: 'Niche Omen',
    category: 'Omens',
    league: 'Trade',
    source: 'poe.ninja',
    rates: { 'Exalted Orb': 40 },
    trend: [0, 0.2],
    changePct: 0.2,
    volume: null,
    listings: 4,
  })
  assert.deepEqual(thin, {
    liquidity: 'thin',
    liquidityLabel: 'Thin market',
    direction: 'flat',
    rangeLow: 0,
    rangeHigh: 0.2,
  })

  const unknown = marketSignal({
    name: 'Unpriced Orb',
    category: 'Currency',
    league: 'Trade',
    source: 'none',
    rates: {},
    trend: [null, 3, null],
    volume: null,
    listings: null,
  })
  assert.deepEqual(unknown, {
    liquidity: 'unknown',
    liquidityLabel: 'No volume data',
    direction: 'flat',
  })
  assert.equal('rangeLow' in unknown, false)
  assert.equal('rangeHigh' in unknown, false)
})

test('convertBetweenCurrencies uses strictly observed same-league rates with inverse rates and rejects missing pairs', () => {
  const now = Date.now()
  const hour = Math.floor(now / 1000) - 3600
  const currencySnap: EconomySnapshot = {
    league: 'Trade',
    category: 'Currency',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 5 * 60_000,
    valid_until: now + 55 * 60_000,
    quotes: [
      { id: 'div', name: 'Divine Orb', price: 1, trend: [0, 1] },
      { id: 'ex', name: 'Exalted Orb', price: 0.004, trend: [0, -1] },
      { id: 'ch', name: 'Chaos Orb', price: 0.02, trend: [0, 0] },
      { id: 'annul', name: 'Orb of Annulment', price: 0.4, trend: [0, 2] },
    ],
  }
  const uniqueSnap: EconomySnapshot = {
    league: 'Trade',
    category: 'UniqueAccessories',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 5 * 60_000,
    valid_until: now + 55 * 60_000,
    quotes: [
      { id: 'hh', name: 'Headhunter', base: 'Heavy Belt', corrupted: false, price: 20, trend: [0, 4] },
    ],
  }
  const standardSnap: EconomySnapshot = {
    league: 'Standard',
    category: 'Currency',
    primary: 'divine',
    primary_name: 'Divine Orb',
    observed_at: now - 5 * 60_000,
    valid_until: now + 55 * 60_000,
    quotes: [
      { id: 'mirror', name: 'Mirror of Kalandra', price: 800, trend: [] },
    ],
  }
  const market: MarketHistory = {
    observed_at: hour,
    missing_hours: 0,
    saved: false,
    warning: null,
    names: {
      ex: 'Exalted Orb',
      omen: 'Omen of Dextral Erasure',
      vaal: 'Vaal Orb',
      regal: 'Regal Orb',
    },
    markets: [
      { hour, league: 'Trade', from: 'omen', to: 'ex', from_volume: 4, to_volume: 500 },
      { hour, league: 'Trade', from: 'vaal', to: 'regal', from_volume: 10, to_volume: 30 },
    ],
  }

  // Direct trade currency rate + inverse rate
  const divToEx = convertBetweenCurrencies('Divine Orb', 'Exalted Orb', 2, market, [currencySnap], 'Trade')
  assert.ok(divToEx)
  assert.equal(divToEx.fromName, 'Divine Orb')
  assert.equal(divToEx.toName, 'Exalted Orb')
  assert.equal(divToEx.quantity, 2)
  assert.equal(divToEx.unitRate, 250)
  assert.equal(divToEx.total, 500)
  assert.ok(Math.abs(divToEx.inverseRate - 0.004) < 1e-12)
  assert.equal(divToEx.source, 'poe.ninja')

  // Reverse direction
  const exToDiv = convertBetweenCurrencies('Exalted Orb', 'Divine Orb', 500, market, [currencySnap], 'Trade')
  assert.ok(exToDiv)
  assert.ok(Math.abs(exToDiv.unitRate - 0.004) < 1e-12)
  assert.ok(Math.abs(exToDiv.total - 2) < 1e-12)
  assert.ok(Math.abs(exToDiv.inverseRate - 250) < 1e-9)

  // Shared trade-currency pivot between two non-trade items in same league
  const hhToAnnul = convertBetweenCurrencies('Headhunter', 'Orb of Annulment', 2, market, [currencySnap, uniqueSnap], 'Trade')
  assert.ok(hhToAnnul)
  assert.ok(Math.abs(hhToAnnul.unitRate - 50) < 1e-9)
  assert.ok(Math.abs(hhToAnnul.total - 100) < 1e-9)
  assert.ok(Math.abs(hhToAnnul.inverseRate - 0.02) < 1e-12)
  assert.equal(hhToAnnul.source, 'poe.ninja')

  // Mixed source pivot in the same league (Exchange Omen @ 125 Ex -> poe.ninja Headhunter @ 5000 Ex)
  const omenToHh = convertBetweenCurrencies('Omen of Dextral Erasure', 'Headhunter', 40, market, [currencySnap, uniqueSnap], 'Trade')
  assert.ok(omenToHh)
  assert.ok(Math.abs(omenToHh.unitRate - 0.025) < 1e-12)
  assert.ok(Math.abs(omenToHh.total - 1) < 1e-9)
  assert.ok(Math.abs(omenToHh.inverseRate - 40) < 1e-9)
  assert.equal(omenToHh.source, 'mixed')

  // Direct GGG Exchange pair between two non-trade items
  const vaalToRegal = convertBetweenCurrencies('Vaal Orb', 'Regal Orb', 5, market, [currencySnap], 'Trade')
  assert.ok(vaalToRegal)
  assert.equal(vaalToRegal.unitRate, 3)
  assert.equal(vaalToRegal.total, 15)
  assert.ok(Math.abs(vaalToRegal.inverseRate - 1 / 3) < 1e-12)
  assert.equal(vaalToRegal.source, 'exchange')

  // Strict missing-pair & cross-league rejection
  assert.equal(convertBetweenCurrencies('Divine Orb', 'Mirror of Kalandra', 1, market, [currencySnap, standardSnap], 'Trade'), undefined)
  assert.equal(convertBetweenCurrencies('Divine Orb', 'Unknown Mystery Orb', 1, market, [currencySnap], 'Trade'), undefined)
  assert.equal(convertBetweenCurrencies('Divine Orb', 'Exalted Orb', 0, market, [currencySnap], 'Trade'), undefined)
  assert.equal(convertBetweenCurrencies('Divine Orb', 'Exalted Orb', -2, market, [currencySnap], 'Trade'), undefined)
  assert.equal(convertBetweenCurrencies('', 'Exalted Orb', 1, market, [currencySnap], 'Trade'), undefined)
})

test('priceHistoryRange and priceHistoryChartSvg slice observed tail windows cleanly without extrapolating', () => {
  // Base value = 100, currentRate at lastPct (+12%) = 112 -> values: [100, 104, 98, 106, 108, 110, 112]
  const trend: (number | null)[] = [0, 4, -2, 6, 8, 10, 12]

  const range7 = priceHistoryRange(trend, 112, 7)
  assert.ok(range7)
  assert.equal(range7.isValue, true)
  assert.ok(Math.abs(range7.low - 98) < 1e-9)
  assert.ok(Math.abs(range7.high - 112) < 1e-9)

  const range3 = priceHistoryRange(trend, 112, 3)
  assert.ok(range3)
  assert.equal(range3.isValue, true)
  assert.ok(Math.abs(range3.low - 106) < 1e-9)
  assert.ok(Math.abs(range3.high - 112) < 1e-9)

  const range1 = priceHistoryRange(trend, 112, 1)
  assert.ok(range1)
  assert.equal(range1.isValue, true)
  assert.ok(Math.abs(range1.low - 110) < 1e-9)
  assert.ok(Math.abs(range1.high - 112) < 1e-9)

  // Percentage mode when currentRate is omitted
  const pctRange = priceHistoryRange([0, null, -3, 5, 2], undefined, 7)
  assert.deepEqual(pctRange, { low: -3, high: 5, isValue: false })

  // Fewer than 4 valid points with 3D window keeps all observed points; <2 returns undefined / ''
  const short3 = priceHistoryRange([0, 5, 10], undefined, 3)
  assert.deepEqual(short3, { low: 0, high: 10, isValue: false })
  assert.equal(priceHistoryRange([5], 100, 7), undefined)
  assert.equal(priceHistoryRange([null, 5, null], 100, 1), undefined)
  assert.equal(priceHistoryChartSvg([5], 100, 420, 84, 3), '')

  // SVG polyline point counts reflect strictly observed window slices
  const pointCount = (svg: string) => {
    const match = svg.match(/<polyline points="([^"]+)"/)
    return match ? match[1].trim().split(/\s+/).length : 0
  }
  assert.equal(pointCount(priceHistoryChartSvg(trend, 112, 420, 84)), 7)
  assert.equal(pointCount(priceHistoryChartSvg(trend, 112, 420, 84, 7)), 7)
  assert.equal(pointCount(priceHistoryChartSvg(trend, 112, 420, 84, 3)), 4)
  assert.equal(pointCount(priceHistoryChartSvg(trend, 112, 420, 84, 1)), 2)
})
