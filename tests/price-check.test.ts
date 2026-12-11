import test from 'node:test'
import assert from 'node:assert/strict'
import { parseItem } from '../src/items'
import { itemStatHighlights } from '../src/item-card'
import type { EconomySnapshot } from '../src/intelligence'
import type { TradeListing, TradePriceCheckResult } from '../src/native'
import {
  collectUnmatchedModifiers,
  currencyNameForTradeId,
  extractTierRange,
  matchItemModifiers,
} from '../src/trade-stats'
import {
  applyPriceCheckDraftControl,
  buildPriceCheckDraft,
  buildSmartTradeSearch,
  compilePriceCheckQuery,
  computeSmartBounds,
  updatePriceCheckBound,
  updatePriceCheckCheckbox,
} from '../src/trade-search'
import { analyzePriceCheck, type MarketRateSource } from '../src/price-check'
import { renderPriceCheckPanel, type PriceCheckViewModel } from '../src/price-check-view'
import { overlayBody } from '../src/overlay'
import { decodeState } from '../src/state'
import tradeStatsData from '../src/trade-stats-data.json'

const NOW = Date.parse('2026-12-07T00:00:00Z')

function marketBundle(): MarketRateSource {
  const snapshot: EconomySnapshot = {
    league: 'Forbidden Rites',
    category: 'Currency',
    primary: 'exalted',
    primary_name: 'Exalted Orb',
    observed_at: NOW - 30 * 60_000,
    valid_until: NOW + 90 * 60_000,
    quotes: [
      { id: 'divine', name: 'Divine Orb', price: 150, trend: [] },
      { id: 'chaos', name: 'Chaos Orb', price: 2.5, trend: [] },
    ],
  }
  return { market: null, snapshots: [snapshot], league: 'Forbidden Rites' }
}

function makeListing(id: string, amount: number, currency: string, indexedIso: string, buyout = true): TradeListing {
  return {
    id,
    price_amount: amount,
    price_currency: currency,
    price_type: buyout ? '~b/o' : '~price',
    indexed: indexedIso,
    account: `Seller_${id}#1234`,
    character: `Char_${id}`,
    online: true,
    afk: false,
    instant_buyout: buyout,
    fee: buyout ? 15000 : null,
    whisper: `@Char_${id} Hi, I would like to buy your item for ${amount} ${currency}`,
    item_name: 'Gale Song',
    item_base: 'Gemini Bow',
    rarity: 'Rare',
    ilvl: 82,
    corrupted: false,
    sockets: 2,
    quality: 20,
    dps: 390,
    pdps: 340,
    edps: 50,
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
    explicit_mods: ['145% increased Physical Damage', '+4 to Level of all Projectile Skills'],
    rune_mods: [],
    matched_hashes: ['explicit.stat_1202301673'],
  }
}

function sampleResult(listings: TradeListing[]): TradePriceCheckResult {
  return {
    query_id: 'sample', trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Standard/sample',
    league: 'Standard', total: listings.length, fetched_at: NOW, more_ids: [], cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null, listings,
  }
}

type StatGroup = {
  type: 'and' | 'count'
  value?: { min: number }
  filters: { id: string; value?: { min?: number; max?: number } }[]
}

function statGroups(query: Record<string, unknown>): StatGroup[] {
  return (query.query as { stats: StatGroup[] }).stats
}

function rare(itemClass: string, base: string, ...lines: string[]) {
  return parseItem([`Item Class: ${itemClass}`, 'Rarity: Rare', 'Test Item', base, '--------', ...lines].join('\n'))
}

function meetsStatGroups(groups: StatGroup[], observed: Record<string, number>): boolean {
  return groups.every(group => {
    const matched = group.filters.filter(({ id, value }) => {
      const roll = observed[id]
      return roll !== undefined && roll >= (value?.min ?? -Infinity) && roll <= (value?.max ?? Infinity)
    }).length
    return matched >= (group.type === 'and' ? group.filters.length : group.value!.min)
  })
}

test('crafted Fire Resistance and flat Life compare by effect with both requirements and bounds intact', () => {
  const item = rare('Rings', 'Ruby Ring', '+35% to Fire Resistance (crafted)', '+82 to maximum Life')
  const draft = buildPriceCheckDraft(item)
  const fire = draft.stats.find(stat => stat.pool === 'crafted')!
  const life = draft.stats.find(stat => /maximum Life/.test(stat.rawText))!
  const fireTotalId = 'pseudo.pseudo_total_fire_resistance'
  const lifeIds = ['explicit', 'implicit', 'fractured', 'crafted', 'desecrated', 'enchant'].map(pool => pool + '.stat_3299347043')
  assert.equal(fire.originObserved, true)
  assert.deepEqual(fire.exactIds, ['crafted.stat_3372524247'])
  assert.deepEqual(fire.comparableIds, [fireTotalId])
  assert.deepEqual(life.ids, lifeIds)
  assert.equal(fire.matchMode, 'effect')
  assert.equal(life.matchMode, 'effect')
  const compiled = compilePriceCheckQuery(draft)
  const groups = statGroups(compiled.payload)
  assert.deepEqual(groups, [
    { type: 'and', filters: [{ id: fireTotalId, value: { min: 31, max: 39 } }] },
    { type: 'count', value: { min: 1 }, filters: lifeIds.map(id => ({ id, value: { min: 72, max: 92 } })) },
  ])
  assert.match(compiled.summary, /Fire Res \(Any origin\)/)
  const explicitFire = { 'explicit.stat_3372524247': 35, [fireTotalId]: 35 }
  assert.equal(meetsStatGroups(groups, { ...explicitFire, [lifeIds[0]]: 82 }), true)
  assert.equal(meetsStatGroups(groups, { ...explicitFire, [lifeIds[0]]: 71 }), false)
  assert.equal(meetsStatGroups(groups, { ...explicitFire, [fireTotalId]: 30, [lifeIds[0]]: 82 }), false)
  assert.equal(meetsStatGroups(groups, { ...explicitFire, [fireTotalId]: 40, [lifeIds[0]]: 82 }), false)
  assert.equal(meetsStatGroups(groups, explicitFire), false)

  const toggled = applyPriceCheckDraftControl(draft, item, 'origin', encodeURIComponent(fire.key))!
  assert.equal(toggled.shouldSearch, false)
  const locked = compilePriceCheckQuery(toggled.draft)
  const lockedGroups = statGroups(locked.payload)
  assert.deepEqual(lockedGroups[0].filters, [{ id: 'crafted.stat_3372524247', value: { min: 31, max: 39 } }])
  assert.deepEqual(lockedGroups[1], groups[1])
  assert.equal(meetsStatGroups(lockedGroups, { ...explicitFire, [lifeIds[0]]: 82 }), false)
  assert.match(locked.summary, /Fire Res \(Exact: Crafted\)/)
  assert.deepEqual(applyPriceCheckDraftControl(toggled.draft, item, 'origin', fire.key)?.draft, draft)

  const view: PriceCheckViewModel = {
    prefix: 'ov-pc', mode: 'compact', draft: toggled.draft, leagues: [], loading: false,
    dirty: true, filtersOpen: true, cooldownRemainingSecs: 0, desktop: true,
    hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  }
  const html = renderPriceCheckPanel(view)
  assert.ok(html.includes('ov-pc-origin:' + encodeURIComponent(fire.key)))
  assert.match(html, />Crafted<.*>Exact: Crafted</)
  assert.match(html, /class="pc-controls-bar" data-no-poe-terms/)
  assert.match(html, /class="pc-controls-sub" data-no-poe-terms/)
  assert.match(renderPriceCheckPanel({ ...view, filtersOpen: false }), /Fire Res 31–39% · Exact: Crafted/)
  assert.match(renderPriceCheckPanel({ ...view, prefix: 'wb-pc', mode: 'full', draft }), /wb-pc-origin:.*>Any origin</)
})

test('Attack Speed origin alternatives keep global gloves and local bows separate in both Trade builders', () => {
  for (const [item, suffix, otherSuffix, local] of [
    [rare('Gloves', 'Opulent Gloves', '12% increased Attack Speed'), 'stat_681332047', 'stat_210067635', false],
    [rare('Bows', 'Gemini Bow', '22% increased Attack Speed'), 'stat_210067635', 'stat_681332047', true],
  ] as const) {
    const draft = buildPriceCheckDraft(item)
    const speed = draft.stats[0]
    assert.equal(speed.isLocal, local)
    assert.deepEqual(speed.exactIds, ['explicit.' + suffix])
    assert.ok(speed.ids.every(id => id.endsWith(suffix)))
    for (const query of [
      compilePriceCheckQuery(updatePriceCheckCheckbox(draft, 'stat', speed.key, true)).payload,
      buildSmartTradeSearch(item).query,
    ]) {
      const groups = statGroups(query)
      assert.equal(groups.length, 1)
      assert.equal(groups[0].type, 'count')
      assert.deepEqual(groups[0].value, { min: 1 })
      assert.ok(groups[0].filters.every(filter => filter.id.endsWith(suffix)))
      assert.ok(groups[0].filters.every(filter => !filter.id.endsWith(otherSuffix)))
    }
  }
})

test('caster weapons use global attack speed while Talismans and Quarterstaves keep the local roll', () => {
  for (const [itemClass, isLocal, statId] of [
    ['Wands', false, 'stat_681332047'],
    ['Staves', false, 'stat_681332047'],
    ['Talismans', true, 'stat_210067635'],
    ['Quarterstaves', true, 'stat_210067635'],
  ] as const) {
    const draft = buildPriceCheckDraft(rare(itemClass, 'Test Base', '12% increased Attack Speed'))
    assert.equal(draft.stats[0].isLocal, isLocal, itemClass)
    assert.deepEqual(draft.stats[0].exactIds, [`explicit.${statId}`], itemClass)
  }
})

test('armour and focus rolls already in the defence property stay disabled by default', () => {
  for (const [itemClass, line] of [
    ['Foci', '40% increased Energy Shield'],
    ['Body Armours', '40% increased Evasion and Energy Shield'],
  ] as const) {
    const draft = buildPriceCheckDraft(rare(itemClass, 'Test Base', 'Energy Shield: 130 (augmented)', '--------', line))
    assert.ok(draft.properties.find(prop => prop.key === 'es')?.enabled, itemClass)
    const stat = draft.stats.find(stat => stat.rawText === line)
    assert.equal(stat?.isLocal, true, line)
    assert.equal(stat?.enabled, false, line)
  }
})

test('global and conditional defence text on armour keeps its Trade ID and global label', () => {
  const lines = [
    '30% increased Armour Break Duration',
    '20% increased Armour from Equipped Body Armour',
    '15% increased Evasion Rating when on Full Life',
  ]
  const draft = buildPriceCheckDraft(rare('Gloves', 'Opulent Gloves', ...lines))
  for (const line of lines) {
    const stat = draft.stats.find(stat => stat.rawText === line)
    assert.equal(stat?.isLocal, false, line)
    assert.doesNotMatch(stat!.label, /\(Local\)/)
  }
})

test('Trade lookup retains a local-only index entry when the class does not prefer local rolls', async () => {
  const item = rare('Gloves', 'Opulent Gloves', 'Culling Strike (implicit)')
  const { matchItemModifiers, collectUnmatchedModifiers } = await import(new URL('../src/trade-stats.ts?local-only', import.meta.url).href) as typeof import('../src/trade-stats')
  const bundledRows = tradeStatsData.stats
  // Every local template has a global counterpart in the current dictionary. Model a local-only entry in an isolated index.
  tradeStatsData.stats = bundledRows.filter(row => row[1] !== 'stat_2524254339')
  try {
    const stat = matchItemModifiers(item).find(stat => stat.rawText === 'Culling Strike')
    assert.deepEqual(stat?.exactIds, ['implicit.stat_1574531783'])
    assert.deepEqual(collectUnmatchedModifiers(item), [])
  } finally {
    tradeStatsData.stats = bundledRows
  }
})

test('Maximum Fire Resistance has its own verified origin alternatives', () => {
  const item = rare('Rings', 'Ruby Ring', '+3% to Maximum Fire Resistance')
  const draft = buildPriceCheckDraft(item)
  const ids = ['explicit', 'fractured', 'crafted', 'desecrated', 'enchant'].map(pool => pool + '.stat_4095671657')
  assert.deepEqual(draft.stats[0].ids, ids)
  for (const query of [compilePriceCheckQuery(draft).payload, buildSmartTradeSearch(item).query]) {
    const groups = statGroups(query)
    assert.equal(groups.length, 1)
    assert.equal(groups[0].type, 'count')
    assert.deepEqual(groups[0].filters.map(filter => filter.id), ids)
  }

  const combined = rare('Rings', 'Ruby Ring', '+3% to Maximum Fire Resistance', '+82 to maximum Life')
  const groups = statGroups(compilePriceCheckQuery(buildPriceCheckDraft(combined)).payload)
  assert.deepEqual(groups.map(group => group.type), ['count', 'count'])
  assert.equal(meetsStatGroups(groups, { 'explicit.stat_4095671657': 3 }), false)
  assert.equal(meetsStatGroups(groups, { 'explicit.stat_4095671657': 3, 'crafted.stat_3299347043': 82 }), true)
})

test('fractured skill levels broaden to verified origins and report the scope of a thin sample', () => {
  const item = rare('Bows', 'Gemini Bow', '+4 to Level of all Projectile Skills (fractured)')
  const draft = buildPriceCheckDraft(item)
  const stat = draft.stats[0]
  const ids = ['explicit', 'fractured', 'desecrated'].map(pool => pool + '.stat_1202301673')
  assert.deepEqual(statGroups(compilePriceCheckQuery(draft).payload), [
    { type: 'count', value: { min: 1 }, filters: ids.map(id => ({ id, value: { min: 4, max: 4 } })) },
  ])
  const locked = applyPriceCheckDraftControl(draft, item, 'origin', stat.key)!.draft
  assert.deepEqual(statGroups(compilePriceCheckQuery(locked).payload), [
    { type: 'and', filters: [{ id: 'fractured.stat_1202301673', value: { min: 4, max: 4 } }] },
  ])

  const result: TradePriceCheckResult = {
    query_id: 'sample', trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Standard/sample',
    league: 'Standard', total: 9, fetched_at: NOW, more_ids: [], cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
    listings: [
      makeListing('plain', 40, 'exalted', '2026-12-06T23:55:00Z'),
      { ...makeListing('fractured', 55, 'exalted', '2026-12-06T23:56:00Z'),
        fractured_mods: ['+4 to Level of all Projectile Skills'], crafted_mods: ['+24 to maximum Life'] },
    ],
  }
  const analysis = analyzePriceCheck(result, draft, null, 'Exalted Orb', NOW)
  assert.match(analysis.scopeNote ?? '', /Compared by stat effect across origins · sample includes explicit, fractured, crafted modifiers/)
  assert.match(analysis.scopeNote ?? '', /Fractured bases can command a premium.*Exact origin/)
  assert.equal(analysis.sparseWarning, 'Thin sample (2 comparable) — treat estimate as a rough guide.')
  assert.equal(analyzePriceCheck(result, locked, null, 'Exalted Orb', NOW).scopeNote, undefined)
  const zeroComparable = analyzePriceCheck({ ...result, listings: [], total: 3 }, draft, null, 'Exalted Orb', NOW)
  assert.match(zeroComparable.sparseWarning ?? '', /Thin sample \(0 comparable\)/)
  const html = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft: locked, result, resultDraft: draft, dirty: true, leagues: [],
    loading: false, filtersOpen: true, expandedListingId: 'fractured', cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(html, /Exact: Fractured/)
  assert.match(html, /Previous search/)
  assert.match(html, /Compared by stat effect across origins/)
  assert.match(html, /Thin sample \(2 comparable\)/)
  assert.match(html, /<small>Crafted<\/small><ul>.*\+24 to maximum Life/)
  assert.doesNotMatch(html, /\/Standard\/sample/)
})

test('socket-dependent Life stays exact, and flat Life and Mana stay separate from Strength-derived Life', () => {
  const item = rare('Body Armours', 'Silk Robe', 'Energy Shield: 320 (augmented)', '--------',
    '+8 to maximum Life per Socket filled', '+82 to maximum Life', '+60 to maximum Mana', '+10 to Strength',
    'Unmapped test modifier')
  const draft = buildPriceCheckDraft(item)
  const conditional = draft.stats.find(stat => /per Socket/.test(stat.rawText))!
  assert.equal(conditional.comparableSupported, false)
  assert.equal(conditional.matchMode, 'exact')
  assert.deepEqual(conditional.ids, ['explicit.stat_150391334'])
  assert.match(conditional.limitationNote ?? '', /socket-dependent/)
  assert.equal(applyPriceCheckDraftControl(draft, item, 'origin', conditional.key), undefined)
  assert.ok(draft.stats.find(stat => stat.rawText === '+82 to maximum Life')?.ids.every(id => id.endsWith('.stat_3299347043')))
  assert.ok(draft.stats.find(stat => stat.rawText === '+60 to maximum Mana')?.ids.every(id => id.endsWith('.stat_1050105434')))
  assert.deepEqual(draft.stats.find(stat => stat.rawText === '+10 to Strength')?.ids, ['pseudo.pseudo_total_strength'])
  assert.equal(draft.stats.find(stat => stat.key === 'pseudo:total-life')?.rolled, 102)
  assert.equal(draft.properties.find(prop => prop.key === 'es')?.conditionNote, 'Incl. quality/runes')
  const html = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft, dirty: false, leagues: [], loading: false, filtersOpen: true,
    cooldownRemainingSecs: 0, desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(html, /Exact only/)
  assert.match(html, /Incl\. quality\/runes/)
  assert.match(html, /1 unmatched modifier · not filtered on Trade/)
})

test('multiple Fire Resistance sources use a combined total and keep partial modifier filters separate', () => {
  const item = rare('Rings', 'Ruby Ring', '+25% to Fire Resistance (implicit)', '+30% to Fire Resistance (crafted)')
  const draft = buildPriceCheckDraft(item)
  const total = draft.stats.find(stat => stat.key === 'pseudo:fire-res')!
  assert.equal(total.enabled, true)
  assert.equal(total.rolled, 55)
  assert.deepEqual(total.ids, ['pseudo.pseudo_total_fire_resistance'])
  const partials = draft.stats.filter(stat => !stat.isPseudo)
  assert.deepEqual(partials.map(stat => stat.pool + ':' + stat.rolled), ['implicit:25', 'crafted:30'])
  for (const partial of partials) {
    assert.equal(partial.enabled, false)
    assert.ok(partial.ids.length > 1 && partial.ids.every(id => id.endsWith('.stat_3372524247')))
  }
  const groups = statGroups(compilePriceCheckQuery(draft).payload)
  assert.equal(meetsStatGroups(groups, { [total.ids[0]]: 55 }), true)
  assert.equal(meetsStatGroups(groups, { [total.ids[0]]: 30 }), false)
  const smartGroups = statGroups(buildSmartTradeSearch(item).query)
  assert.deepEqual(smartGroups[0].filters.map(filter => filter.id), total.ids)
  assert.equal(meetsStatGroups(smartGroups, { [total.ids[0]]: 30 }), false)
})

test('shared attribute contributions and uncertain resistances keep per-line ranges out of total filters', () => {
  const item = rare('Rings', 'Ruby Ring', '+10 to Strength', '+15 to all Attributes',
    '+25% to Fire Resistance', '+15% to Fire Resistance while on Full Life')
  const draft = buildPriceCheckDraft(item)
  const strength = draft.stats.find(stat => stat.rawText === '+10 to Strength')!
  assert.ok(strength.ids.every(id => id.endsWith('.stat_4080418644')))
  assert.equal(draft.stats.find(stat => stat.key === 'pseudo:strength')?.rolled, 25)
  const fire = draft.stats.find(stat => stat.rawText === '+25% to Fire Resistance')!
  assert.ok(fire.ids.every(id => id.endsWith('.stat_3372524247')))
  assert.ok(!draft.stats.some(stat => stat.ids.includes('pseudo.pseudo_total_fire_resistance')))
})

test('runes keep their observed origin even when Trade indexes the stat in gear pools', () => {
  const item = rare('Body Armours', 'Silk Robe', '+18% to Fire Resistance (rune)')
  const [rune] = matchItemModifiers(item)
  assert.equal(rune.pool, 'rune')
  assert.equal(rune.originObserved, true)
  assert.deepEqual(rune.ids, ['rune.stat_3372524247'])
  assert.equal(rune.comparableSupported, false)
  assert.match(rune.limitationNote ?? '', /Rune modifier/)
})

test('matches PoE2 rare bow modifiers including local phys, skill level, and fractured pool', () => {
  const raw = [
    'Item Class: Bows',
    'Rarity: Rare',
    'Storm Song',
    'Gemini Bow',
    '--------',
    'Quality: +20%',
    'Physical Damage: 120-210',
    'Critical Hit Chance: 6.50%',
    'Attacks per Second: 1.45',
    '--------',
    'Sockets: S S',
    '--------',
    'Item Level: 82',
    '--------',
    '145% increased Physical Damage',
    '22% increased Attack Speed',
    '+4 to Level of all Projectile Skills (fractured)',
  ].join('\n')

  const item = parseItem(raw)
  const matched = matchItemModifiers(item)
  const proj = matched.find(m => m.ids.some(id => id.includes('stat_1202301673')))
  assert.ok(proj, 'expected +Level of Projectile Skills match')
  assert.equal(proj.pool, 'fractured')
  assert.equal(proj.rolled, 4)

  const localPhys = matched.find(m => /Physical Damage/i.test(m.rawText))
  assert.ok(localPhys?.isLocal, 'weapon % Physical Damage should be marked local')

  const draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  assert.equal(draft.mode, 'equipment')
  assert.equal(draft.properties.find(p => p.key === 'pdps')?.enabled, true)
  assert.equal(draft.properties.find(p => p.key === 'rune_sockets')?.min, 2)
  assert.equal(draft.properties.find(p => p.key === 'rune_sockets')?.enabled, false)
  assert.equal(draft.stats.find(s => s.key === proj.key)?.enabled, true)
  assert.equal(draft.stats.find(s => s.key === localPhys!.key)?.enabled, false)

  const compiled = compilePriceCheckQuery(draft)
  const query = compiled.payload.query as Record<string, unknown>
  assert.ok(Array.isArray(query.stats) && query.stats.length >= 1)
  assert.equal(query.type, undefined)
})

test('synthesizes pseudo total elemental resistance on rare boots while listing individual lines', () => {
  const raw = [
    'Item Class: Boots',
    'Rarity: Rare',
    'Bramble Pace',
    'Steeltoe Boots',
    '--------',
    'Armour: 145',
    '--------',
    'Item Level: 79',
    '--------',
    '30% increased Movement Speed',
    '+82 to maximum Life',
    '+38% to Fire Resistance',
    '+35% to Cold Resistance',
  ].join('\n')

  const item = parseItem(raw)
  const draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  const pseudoEle = draft.stats.find(s => s.key === 'pseudo:ele-res')
  assert.ok(pseudoEle?.enabled, 'pseudo total ele res should be auto-enabled')
  assert.equal(pseudoEle.rolled, 73)

  const fire = draft.stats.find(s => /Fire Resistance/i.test(s.rawText))
  assert.ok(fire && !fire.enabled, 'individual fire res stays unchecked when pseudo total is enabled')
  const move = draft.stats.find(s => /Movement Speed/i.test(s.rawText))
  assert.equal(move?.enabled, true)
  assert.deepEqual(move?.ids, ['pseudo.pseudo_increased_movement_speed'])
  assert.equal(draft.stats.find(s => /maximum Life/i.test(s.rawText))?.enabled, true)
})

test('emits count stat group for duplicate-hash Spirit modifiers and clean unique/gem/waystone drafts', () => {
  const chest = parseItem([
    'Item Class: Body Armours',
    'Rarity: Rare',
    'Dusk Shell',
    'Silk Robe',
    '--------',
    'Energy Shield: 320',
    '--------',
    'Item Level: 81',
    '--------',
    '+48 to Spirit',
    '+95 to maximum Life',
  ].join('\n'))
  const chestDraft = buildPriceCheckDraft(chest, 'Forbidden Rites')
  const compiledChest = compilePriceCheckQuery(chestDraft)
  const statGroups = (compiledChest.payload.query as { stats: Array<{ type: string; value?: { min: number } }> }).stats
  assert.ok(statGroups.some(g => g.type === 'count' && g.value?.min === 1))

  const uniq = parseItem([
    'Item Class: Rings',
    'Rarity: Unique',
    'Dream Fragments',
    'Sapphire Ring',
    '--------',
    'Item Level: 74',
    '--------',
    '+30% to Cold Resistance',
  ].join('\n'))
  const uniqDraft = buildPriceCheckDraft(uniq, 'Forbidden Rites')
  assert.equal(uniqDraft.mode, 'unique')
  assert.equal(uniqDraft.corrupted, 'no')
  assert.ok(uniqDraft.stats.every(s => !s.enabled))

  const gem = parseItem([
    'Item Class: Support Gems',
    'Rarity: Gem',
    'Uncut Skill Gem',
    '--------',
    'Level: 19',
  ].join('\n'))
  const gemDraft = buildPriceCheckDraft(gem, 'Forbidden Rites')
  assert.equal(gemDraft.mode, 'gem')
  assert.equal(gemDraft.properties.find(p => p.key === 'gem_level')?.min, 19)

  const waystone = parseItem([
    'Item Class: Waystones',
    'Rarity: Rare',
    'Waystone (Tier 15)',
    'Waystone',
    '--------',
    'Waystone Tier: 15',
  ].join('\n'))
  const wayDraft = buildPriceCheckDraft(waystone, 'Forbidden Rites')
  assert.equal(wayDraft.mode, 'waystone')
  assert.equal(wayDraft.properties.find(p => p.key === 'map_tier')?.min, 15)
})

test('flags price-fixer outliers, stale listings, and converts mixed currencies with observed rates', () => {
  const item = parseItem('Item Class: Bows\nRarity: Rare\nGale Song\nGemini Bow\n--------\nItem Level: 82\n--------\n+4 to Level of all Projectile Skills')
  const draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  const listings: TradeListing[] = [
    makeListing('fixer1', 10, 'exalted', '2026-12-06T23:40:00Z'),
    makeListing('l2', 140, 'exalted', '2026-12-06T23:10:00Z'),
    makeListing('l3', 1, 'divine', '2026-12-06T22:00:00Z'),
    makeListing('l4', 65, 'chaos', '2026-12-06T21:00:00Z'),
    makeListing('l5', 170, 'exalted', '2026-12-02T10:00:00Z'),
  ]
  const result: TradePriceCheckResult = {
    query_id: 'q1',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/q1',
    league: 'Forbidden Rites',
    total: 42,
    fetched_at: NOW,
    listings,
    more_ids: [],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }

  const analysis = analyzePriceCheck(result, draft, marketBundle(), 'Exalted Orb', NOW)
  assert.equal(currencyNameForTradeId('divine'), 'Divine Orb')
  assert.equal(analysis.outlierCount, 1)
  assert.equal(analysis.listings[0].isOutlier, true)
  assert.equal(analysis.listings[4].isStale, true)
  assert.equal(analysis.displayCurrency, 'Divine Orb')
  assert.ok(analysis.outlierWarning && /more than 45% below/i.test(analysis.outlierWarning))
  assert.equal(/price fixer|mispric/i.test(analysis.outlierWarning), false)
  assert.ok(analysis.median && analysis.median >= 0.9 && analysis.median <= 1.2)
  assert.ok(analysis.secondaryNote && /Ex/.test(analysis.secondaryNote))
  assert.ok(analysis.buckets.length >= 2)
  assert.ok(analysis.copyText?.includes('Sample median'))
})

test('generates relaxation suggestions on empty matches and applies them cleanly', () => {
  const item = parseItem([
    'Item Class: Boots',
    'Rarity: Rare',
    'Swift Step',
    'Velvet Slippers',
    '--------',
    'Item Level: 82',
    '--------',
    '30% increased Movement Speed',
    '+90 to maximum Life',
  ].join('\n'))
  let draft = buildPriceCheckDraft(item, 'Forbidden Rites', 'tight')
  draft = { ...draft, matchBase: true, status: 'securable' }

  const emptyResult: TradePriceCheckResult = {
    query_id: 'q2',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/q2',
    league: 'Forbidden Rites',
    total: 0,
    fetched_at: NOW,
    listings: [],
    more_ids: [],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }

  const analysis = analyzePriceCheck(emptyResult, draft, null, 'Exalted Orb', NOW)
  assert.ok(analysis.relaxations.some(r => r.kind === 'widen'))
  assert.ok(analysis.relaxations.some(r => r.kind === 'drop-base'))
  assert.ok(analysis.relaxations.some(r => r.kind === 'drop-stat'))

  const widened = applyPriceCheckDraftControl(draft, item, 'relax', 'widen')
  assert.equal(widened?.shouldSearch, true)
  assert.equal(widened?.draft.tolerance, 'fair')

  const html = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft,
    result: emptyResult,
    leagues: [{ id: 'Forbidden Rites', text: 'Forbidden Rites' }],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    autoCheck: true,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(html, /No matching live listings found/)
  assert.match(html, /ov-pc-relax:widen/)
})

test('price check offers Cancel during every request and Clear for idle results and errors', () => {
  const raw = 'Item Class: Rings\nRarity: Normal\nIron Ring'
  const draft = buildPriceCheckDraft(parseItem(raw), 'Standard')
  const result: TradePriceCheckResult = {
    query_id: 'cancel-test', trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Standard/cancel-test',
    league: 'Standard', total: 2, fetched_at: NOW, listings: [makeListing('first', 2, 'exalted', new Date(NOW).toISOString())], more_ids: ['second'],
    cached: false, rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 }, rate_limited_secs: null,
  }
  for (const [prefix, mode] of [['ov-pc', 'compact'], ['wb-pc', 'full']] as const) {
    const vm: PriceCheckViewModel = {
      prefix, mode, draft, leagues: [], loading: false, dirty: false, filtersOpen: false, desktop: true,
      cooldownRemainingSecs: 0, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
    }
    if (mode === 'compact') {
      for (const request of [{ loading: true }, { loading: true, result }, { loadingMore: true, result }]) {
        const html = overlayBody(raw, 'item', null, decodeState(null), undefined, undefined, null, '', '', { priceCheck: { ...vm, ...request } })
        assert.match(html, /overlay-item-quickbar.*overlay-quick-price" disabled>.*data-action="ov-pc-cancel" data-overlay-quick-cancel>.*Cancel \[Esc\]/)
        assert.equal(html.split('data-action="ov-pc-cancel"').length, 2)
      }
    } else {
      const search = renderPriceCheckPanel({ ...vm, loading: true })
      assert.match(search, /pc-head-actions.*wb-pc-run" disabled>.*wb-pc-cancel/)
      assert.match(search, /pc-loading.*Searching Standard Trade….*button danger pc-cancel-btn" data-action="wb-pc-cancel"/)
      assert.match(renderPriceCheckPanel({ ...vm, loading: true, result }), /pc-head-actions.*wb-pc-refresh" disabled>.*wb-pc-cancel/)
      assert.match(renderPriceCheckPanel({ ...vm, loadingMore: true, result }), /pc-foot.*Loading…<\/button><button[^>]*data-action="wb-pc-cancel"/)
    }
    for (const idle of [{ result }, { error: 'Trade unavailable' }]) {
      const html = renderPriceCheckPanel({ ...vm, ...idle })
      assert.match(html, new RegExp('pc-foot.*data-action="' + prefix + '-clear".*Clear(?: results)?</button>'))
      assert.doesNotMatch(html, /-cancel"/)
    }
    assert.doesNotMatch(renderPriceCheckPanel(vm), /-(?:cancel|clear)"/)
  }
})

test('computes sensible smart min-max bounds across resistance, movement speed, skill levels, life, spirit, DPS, decimals, floors, and negatives', () => {
  // 25% Fire Resistance across tolerances & min-only
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'tight', boundMode: 'range', statCategory: 'resist' }), { min: 23, max: 27 })
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'fair', boundMode: 'range', statCategory: 'resist' }), { min: 22, max: 28 })
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'wide', boundMode: 'range', statCategory: 'resist' }), { min: 19, max: 31 })
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'exact', boundMode: 'range', statCategory: 'resist' }), { min: 25, max: 25 })
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'fair', boundMode: 'min-only', statCategory: 'resist' }), { min: 22 })

  // 30% Movement Speed (5% tier cadence)
  assert.deepEqual(computeSmartBounds({ rolled: 30, tolerance: 'tight', boundMode: 'range', statCategory: 'movement' }), { min: 30, max: 30 })
  assert.deepEqual(computeSmartBounds({ rolled: 30, tolerance: 'fair', boundMode: 'range', statCategory: 'movement' }), { min: 28, max: 32 })
  assert.deepEqual(computeSmartBounds({ rolled: 30, tolerance: 'wide', boundMode: 'range', statCategory: 'movement' }), { min: 25, max: 35 })

  // +4 to Level of all Projectile Skills (discrete)
  assert.deepEqual(computeSmartBounds({ rolled: 4, tolerance: 'fair', boundMode: 'range', statCategory: 'skill_level' }), { min: 4, max: 4 })
  assert.deepEqual(computeSmartBounds({ rolled: 4, tolerance: 'wide', boundMode: 'range', statCategory: 'skill_level' }), { min: 3 })

  // 82 Life, 48 Spirit, 340 pDPS, 1.45 APS, 6.5% Crit, iLvl 82 (floor), negative -20%
  assert.deepEqual(computeSmartBounds({ rolled: 82, tolerance: 'fair', boundMode: 'range', statCategory: 'flat_life_mana' }), { min: 72, max: 92 })
  assert.deepEqual(computeSmartBounds({ rolled: 48, tolerance: 'fair', boundMode: 'range', statCategory: 'generic_flat' }), { min: 42, max: 54 })
  assert.deepEqual(computeSmartBounds({ rolled: 340, tolerance: 'fair', boundMode: 'range', propKind: 'defense' }), { min: 306, max: 374 })
  assert.deepEqual(computeSmartBounds({ rolled: 1.45, tolerance: 'fair', boundMode: 'range', propKind: 'decimal' }), { min: 1.36, max: 1.54 })
  assert.deepEqual(computeSmartBounds({ rolled: 6.5, tolerance: 'fair', boundMode: 'range', propKind: 'decimal' }), { min: 6.11, max: 6.89 })
  assert.deepEqual(computeSmartBounds({ rolled: 82, tolerance: 'fair', boundMode: 'range', propKind: 'floor' }), { min: 82 })
  assert.deepEqual(computeSmartBounds({ rolled: -20, tolerance: 'fair', boundMode: 'range', statCategory: 'resist' }), { min: -23, max: -17 })

  // Tier bracket override when Ctrl+Alt+C [22-28] range is present
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'tier', boundMode: 'range', statCategory: 'resist', tierRange: [22, 28] }), { min: 22, max: 28 })
  assert.deepEqual(computeSmartBounds({ rolled: 25, tolerance: 'tier', boundMode: 'min-only', statCategory: 'resist', tierRange: [22, 28] }), { min: 22 })
})

test('small positive and negative Movement Speed bounds include the observed roll', () => {
  for (const [rolled, tolerance, min, max] of [
    [2, 'fair', 1, 4],
    [4, 'wide', 1, 9],
    [5, 'fair', 5, 7],
    [-1, 'fair', -3, -1],
    [-3, 'wide', -8, -1],
    [-10, 'fair', -12, -8],
  ] as const) {
    const params = { rolled, tolerance, statCategory: 'movement' as const }
    assert.deepEqual(computeSmartBounds(params), { min, max })
    assert.deepEqual(computeSmartBounds({ ...params, boundMode: 'min-only' }), { min })
  }
})

test('Talisman rune sockets are auto-filtered only above the normal two sockets', () => {
  for (const [sockets, enabled] of [[2, false], [3, true]] as const) {
    const draft = buildPriceCheckDraft(rare('Talismans', 'Test Talisman', `Sockets: ${sockets}`, ...(enabled ? ['--------', 'Corrupted'] : [])))
    assert.equal(draft.category, 'weapon.talisman')
    const prop = draft.properties.find(prop => prop.key === 'rune_sockets')
    assert.equal(prop?.min, sockets)
    assert.equal(prop?.enabled, enabled)
  }
})

test('compiled property summaries show a ceiling and an exact value with their units', () => {
  const draft = buildPriceCheckDraft(rare('Shields', 'Test Shield', 'Block Chance: 25%', '--------', 'Armour: 100'))
  const block = draft.properties.find(prop => prop.key === 'block')!
  assert.ok(block)
  draft.properties = [{ ...block, enabled: true, min: undefined, max: 24 }]
  const capped = compilePriceCheckQuery(draft)
  assert.match(capped.summary, /Block Chance: ≤24%/)
  type BlockQuery = { filters: { equipment_filters: { filters: { block: { min?: number; max?: number } } } } }
  assert.deepEqual((capped.payload.query as BlockQuery).filters.equipment_filters.filters.block, { max: 24 })
  draft.properties[0].min = 24
  const exact = compilePriceCheckQuery(draft)
  assert.match(exact.summary, /Block Chance: 24%(?!–|\+)/)
  assert.deepEqual((exact.payload.query as BlockQuery).filters.equipment_filters.filters.block, { min: 24, max: 24 })
})

test('affix counts and empty-slot pseudos exclude non-affix origins even with prefix or suffix metadata', () => {
  const nonAffixes = [
    '{ Implicit Prefix Modifier }', '+15% to Fire Resistance',
    '{ Enchant Suffix Modifier }', '+16% to Cold Resistance',
    '{ Rune Prefix Modifier }', '+10 to maximum Life',
    '{ Socketed Suffix Modifier }', '+12% to Lightning Resistance',
    '{ Corrupted Prefix Modifier }', '+12 to Strength',
  ]
  const item = rare('Boots', 'Steeltoe Boots', ...nonAffixes)
  assert.equal(item.modifierGroups.filter(group => group.affix).length, 5)
  const noAffixes = buildPriceCheckDraft(item)
  assert.equal(noAffixes.prefixCount, undefined)
  assert.equal(noAffixes.suffixCount, undefined)
  assert.ok(!noAffixes.stats.some(stat => stat.key.startsWith('pseudo:empty-')))

  const draft = buildPriceCheckDraft(rare('Boots', 'Steeltoe Boots', ...nonAffixes,
    '{ Prefix Modifier }', '30% increased Movement Speed',
    '{ Suffix Modifier }', '+25% to Chaos Resistance'))
  assert.equal(draft.prefixCount, 1)
  assert.equal(draft.suffixCount, 1)
  const openSlots = Object.fromEntries(draft.stats.filter(stat => stat.key.startsWith('pseudo:empty-')).map(stat => [stat.key, stat.rolled]))
  assert.deepEqual(openSlots, { 'pseudo:empty-prefix': 2, 'pseudo:empty-suffix': 2 })
})

test('price analysis warns about special bases covered by an enabled pseudo total', () => {
  const item = rare('Boots', 'Steeltoe Boots', '+20% to Fire Resistance (fractured)', '+12% to Fire Resistance (rune)',
    '+24% to Cold Resistance (desecrated)', '+12% to Cold Resistance (rune)')
  const draft = buildPriceCheckDraft(item)
  assert.ok(draft.stats.find(stat => stat.key === 'pseudo:fire-res')?.enabled)
  assert.ok(draft.stats.find(stat => stat.key === 'pseudo:cold-res')?.enabled)
  assert.equal(draft.stats.find(stat => stat.pool === 'fractured')?.enabled, false)
  assert.equal(draft.stats.find(stat => stat.pool === 'desecrated')?.enabled, false)
  const result = sampleResult([makeListing('a', 25, 'exalted', '2026-12-06T23:55:00Z')])
  assert.match(analyzePriceCheck(result, draft, null, 'Exalted Orb', NOW).scopeNote ?? '', /Fractured and desecrated bases can command a premium/)

  const noCombined = updatePriceCheckCheckbox(draft, 'stat', 'pseudo:ele-res', false)
  const filtered = updatePriceCheckCheckbox(noCombined, 'stat', 'pseudo:cold-res', false)
  assert.match(analyzePriceCheck(result, filtered, null, 'Exalted Orb', NOW).scopeNote ?? '', /Fractured bases can command a premium/)
})

test('only one price bucket is highlighted when the sample median is within the boundary tolerance', () => {
  const draft = buildPriceCheckDraft(rare('Rings', 'Ruby Ring'))
  const result = sampleResult([10, 15 - 5e-10, 20].map((amount, index) =>
    makeListing(String(index), amount, 'exalted', '2026-12-06T23:55:00Z')))
  const { buckets } = analyzePriceCheck(result, draft, null, 'Exalted Orb', NOW)
  assert.deepEqual(buckets.map(({ count, isMedian }) => [count, isMedian]), [[1, false], [2, true]])
})

test('extracts Ctrl+Alt+C affix/tier metadata, open-slot pseudos, unmatched mods, and tier snapping', () => {
  const advancedRaw = [
    'Item Class: Boots',
    'Rarity: Rare',
    'Storm Stride',
    'Steeltoe Boots',
    '--------',
    'Armour: 145',
    '--------',
    'Item Level: 82',
    '--------',
    '{ Prefix Modifier "Hellion\'s" (Tier: 2) — Life }',
    '+82(80-89) to maximum Life',
    '{ Prefix Modifier "Cheetah\'s" (Tier: 2) — Speed }',
    '30(28-32)% increased Movement Speed',
    '{ Suffix Modifier "of the Phoenix" (Tier: 3) — Elemental, Fire, Resistance }',
    '+25(22-28)% to Fire Resistance',
    '{ Suffix Modifier "of Frost" (Tier: 3) — Elemental, Cold, Resistance }',
    '+27(22-28)% to Cold Resistance',
    'Grants some weird custom unmapped modifier text',
  ].join('\n')

  assert.deepEqual(extractTierRange('+25(22-28)% to Fire Resistance'), [22, 28])

  const item = parseItem(advancedRaw)
  const draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  assert.equal(draft.hasTierRanges, true)
  assert.equal(draft.prefixCount, 2)
  assert.equal(draft.suffixCount, 2)

  const emptyPref = draft.stats.find(s => s.key === 'pseudo:empty-prefix')
  const emptySuff = draft.stats.find(s => s.key === 'pseudo:empty-suffix')
  assert.equal(emptyPref?.rolled, 1)
  assert.equal(emptySuff?.rolled, 1)
  assert.equal(emptyPref?.enabled, false)

  const fire = draft.stats.find(s => /Fire Resistance/i.test(s.rawText))
  assert.equal(fire?.affix, 'suffix')
  assert.equal(fire?.tier, 3)
  assert.deepEqual(fire?.tierRange, [22, 28])
  assert.equal(fire?.min, 22)
  assert.equal(fire?.max, 28)

  const unmatched = collectUnmatchedModifiers(item)
  assert.ok(unmatched.some(line => /weird custom unmapped/i.test(line)))

  // Tier tolerance uses the observed roll brackets cleanly
  const tierRes = applyPriceCheckDraftControl(draft, item, 'tol', 'tier')
  const tierLife = tierRes?.draft.stats.find(s => /maximum Life/i.test(s.rawText))
  assert.equal(tierLife?.min, 80)
  assert.equal(tierLife?.max, 89)
})

test('supports bound auto-enable, inverted clamp, bulk toggles, boundMode, row-snap, remove-max, and matched-mod highlights', () => {
  const item = parseItem([
    'Item Class: Boots',
    'Rarity: Rare',
    'Gale Boots',
    'Steeltoe Boots',
    '--------',
    'Item Level: 82',
    '--------',
    '{ Prefix Modifier "Cheetah\'s" (Tier: 2) }',
    '30(28-32)% increased Movement Speed',
    '{ Suffix Modifier "of the Phoenix" (Tier: 3) }',
    '+25(22-28)% to Fire Resistance',
    'Grants some weird custom unmapped modifier text',
  ].join('\n'))

  let draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  const fire = draft.stats.find(s => /Fire Resistance/i.test(s.rawText))!
  assert.equal(fire.enabled, true)

  // Bulk none disables all; typing a bound auto-enables that modifier
  draft = applyPriceCheckDraftControl(draft, item, 'bulk', 'none')!.draft
  assert.equal(draft.stats.every(s => !s.enabled), true)

  draft = updatePriceCheckBound(draft, 'stat', fire.key, 'min', '27')
  draft = updatePriceCheckBound(draft, 'stat', fire.key, 'max', '23')
  const updatedFire = draft.stats.find(s => s.key === fire.key)!
  assert.equal(updatedFire.enabled, true)
  const compiled = compilePriceCheckQuery(draft)
  const filters = ((compiled.payload.query as { stats: Array<{ filters: Array<{ value?: { min?: number; max?: number } }> }> }).stats[0]!).filters
  assert.equal(filters[0]?.value?.min, 23)
  assert.equal(filters[0]?.value?.max, 27)

  // Row snap cycles Min+ -> Tier [22-28] -> Exact [25-25] -> Smart [22-28], then bulk all, Min+ boundMode, then remove-max
  const fireSnapKey = `stat:${encodeURIComponent(fire.key)}`
  draft = applyPriceCheckDraftControl(draft, item, 'row-snap', fireSnapKey)!.draft
  assert.equal(draft.stats.find(s => s.key === fire.key)?.max, undefined)
  draft = applyPriceCheckDraftControl(draft, item, 'row-snap', fireSnapKey)!.draft
  assert.equal(draft.stats.find(s => s.key === fire.key)?.min, 22)
  assert.equal(draft.stats.find(s => s.key === fire.key)?.max, 28)
  draft = applyPriceCheckDraftControl(draft, item, 'row-snap', fireSnapKey)!.draft
  assert.equal(draft.stats.find(s => s.key === fire.key)?.min, 25)
  assert.equal(draft.stats.find(s => s.key === fire.key)?.max, 25)

  draft = applyPriceCheckDraftControl(draft, item, 'bulk', 'all')!.draft
  assert.equal(draft.stats.some(s => s.key === 'pseudo:empty-prefix' && s.enabled), false)
  assert.equal(draft.stats.filter(s => !s.isPseudo && s.enabled).length, 2)

  draft = applyPriceCheckDraftControl(draft, item, 'boundMode', 'min-only')!.draft
  assert.equal(draft.boundMode, 'min-only')
  assert.equal(draft.stats.find(s => s.key === fire.key)?.max, undefined)

  // Widening an unedited skill_level clears max instead of leaving a stale upper cap
  const skillBow = parseItem('Item Class: Bows\nRarity: Rare\nGale Song\nGemini Bow\n--------\nItem Level: 82\n--------\n+4 to Level of all Projectile Skills')
  let skillDraft = buildPriceCheckDraft(skillBow, 'Forbidden Rites', 'fair')
  assert.equal(skillDraft.stats[0]?.max, 4)
  skillDraft = applyPriceCheckDraftControl(skillDraft, skillBow, 'tol', 'wide')!.draft
  assert.equal(skillDraft.stats[0]?.min, 3)
  assert.equal(skillDraft.stats[0]?.max, undefined)

  // Reset to range mode and check remove-max relaxation + expanded mod highlight in panel HTML
  draft = applyPriceCheckDraftControl(draft, item, 'boundMode', 'range')!.draft
  const relaxed = applyPriceCheckDraftControl(draft, item, 'relax', 'remove-max')!
  assert.equal(relaxed.shouldSearch, true)
  assert.equal(relaxed.draft.boundMode, 'min-only')

  const result: TradePriceCheckResult = {
    query_id: 'q3',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/q3',
    league: 'Forbidden Rites',
    total: 1,
    fetched_at: NOW,
    listings: [{
      ...makeListing('m1', 25, 'exalted', '2026-12-06T23:40:00Z'),
      explicit_mods: ['30% increased Movement Speed', '+25% to Fire Resistance'],
      matched_hashes: ['explicit.stat_2250533757'],
    }],
    more_ids: [],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }
  const html = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft,
    result,
    leagues: [{ id: 'Forbidden Rites', text: 'Forbidden Rites' }],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    autoCheck: true,
    desktop: true,
    hasActiveSession: false,
    bundle: marketBundle(),
    defaultCurrency: 'Exalted Orb',
    expandedListingId: 'm1',
  })
  assert.match(html, /Min–Max/)
  assert.match(html, /Min\+/)
  assert.match(html, /class="pc-affix-tag is-suffix"[^>]*>S</)
  assert.match(html, /class="pc-tier-tag"[^>]*>T3</)
  assert.match(html, /pc-bulk-chips/)
  assert.match(html, /<li class="is-matched">30% increased Movement Speed<\/li>|<li class="is-matched">\+30% increased Movement Speed<\/li>/)
  assert.match(html, /unmapped modifier text/)
})

test('honest price sample: 100 matches, 10 fetched, mixed currencies, missing conversion, old listings, 1 low outlier, Load more, copy & journal log', () => {
  const item = parseItem([
    'Item Class: Bows',
    'Rarity: Rare',
    'Gale Song',
    'Gemini Bow',
    '--------',
    'Item Level: 82',
    '--------',
    '+4 to Level of all Projectile Skills',
  ].join('\n'))
  const draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  const tenListings: TradeListing[] = [
    makeListing('low1', 10, 'exalted', '2026-12-06T23:55:00Z'),
    makeListing('l2', 90, 'exalted', '2026-12-06T23:50:00Z'),
    makeListing('l3', 100, 'exalted', '2026-12-06T23:40:00Z'),
    makeListing('l4', 44, 'chaos', '2026-12-06T23:30:00Z'), // 110 ex
    makeListing('l5', 120, 'exalted', '2026-12-06T23:20:00Z'),
    makeListing('l6', 48, 'chaos', '2026-12-06T23:10:00Z'), // 120 ex
    makeListing('l7', 120, 'exalted', '2026-12-01T12:00:00Z'), // stale (> 72h)
    makeListing('l8', 125, 'exalted', '2026-12-06T22:00:00Z'),
    makeListing('l9', 1, 'divine', '2026-12-01T08:00:00Z'), // stale (> 72h), 150 ex
    makeListing('u10', 20, 'mirror-shard', '2026-12-06T21:00:00Z'), // missing conversion
  ]
  const baseResult: TradePriceCheckResult = {
    query_id: 'q100',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/q100',
    league: 'Forbidden Rites',
    total: 100,
    fetched_at: NOW,
    listings: tenListings,
    more_ids: ['m11', 'm12', 'm13', 'm14', 'm15', 'm16', 'm17'],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }

  const analysis10 = analyzePriceCheck(baseResult, draft, marketBundle(), 'Exalted Orb', NOW)
  assert.equal(baseResult.total, 100)
  assert.equal(analysis10.fetchedCount, 10)
  assert.equal(analysis10.comparableCount, 9)
  assert.equal(analysis10.unconvertibleCount, 1)
  assert.equal(analysis10.outlierCount, 1)
  assert.equal(analysis10.sampleCount, 8)
  assert.equal(analysis10.listings.filter(l => l.isStale).length, 2)
  assert.equal(analysis10.displayCurrency, 'Exalted Orb')
  // Sorted non-outlier comparable listings (8 items): [90, 100, 110, 120, 120, 120, 125, 150] -> sample median = 120 Ex
  assert.equal(analysis10.median, 120)
  assert.equal(analysis10.medianLabel, 'Sample median 120 Ex')
  assert.equal(analysis10.listings[0].isOutlier, true)
  assert.ok(analysis10.listings[0].outlierReason?.includes('120 Ex'))
  assert.equal(analysis10.listings[9].displayValue, undefined)
  assert.ok(analysis10.exclusionNote?.includes('1 unconvertible'))
  assert.equal(/price fixer|mispric/i.test(analysis10.outlierWarning ?? ''), false)
  assert.ok(analysis10.copyText?.includes('Sample median 120 Ex'))
  assert.ok(analysis10.copyText?.includes('100 matching'))
  assert.ok(analysis10.copyText?.includes('asking prices'))
  assert.equal(analysis10.logPayload?.currency, 'Exalted Orb')
  assert.equal(analysis10.logPayload?.amount, 120)
  assert.equal(analysis10.logPayload?.league, 'Forbidden Rites')

  const html10 = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft,
    result: baseResult,
    leagues: [{ id: 'Forbidden Rites', text: 'Forbidden Rites' }],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: true,
    bundle: marketBundle(),
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(html10, /100 matching/)
  assert.match(html10, /10 lowest fetched · 9 comparable/)
  assert.match(html10, /Low outlier/)
  assert.match(html10, /Not converted/)

  // Simulate Load more adding 6 higher listings [180, 200, 210, 220, 250, 260] -> 14 non-outlier comparable, median = (125+150)/2 = 137.5 (<150), make l8=150 too or add 180..260 -> wait: indices 6 & 7 of 14: index 6 is 125, index 7 is 150 -> let's add 7 listings [160, 180, 200, 210, 220, 250, 260] (15 non-outlier, median index 7 = 150 Ex = 1 Div!)
  const moreResult: TradePriceCheckResult = {
    ...baseResult,
    listings: [
      ...tenListings,
      makeListing('m11', 160, 'exalted', '2026-12-06T20:30:00Z'),
      makeListing('m12', 180, 'exalted', '2026-12-06T20:00:00Z'),
      makeListing('m13', 200, 'exalted', '2026-12-06T19:00:00Z'),
      makeListing('m14', 210, 'exalted', '2026-12-06T18:00:00Z'),
      makeListing('m15', 220, 'exalted', '2026-12-06T17:00:00Z'),
      makeListing('m16', 250, 'exalted', '2026-12-06T16:00:00Z'),
      makeListing('m17', 260, 'exalted', '2026-12-06T15:00:00Z'),
    ],
    more_ids: [],
  }
  const analysis17 = analyzePriceCheck(moreResult, draft, marketBundle(), 'Exalted Orb', NOW)
  assert.equal(analysis17.fetchedCount, 17)
  assert.equal(analysis17.comparableCount, 16)
  assert.equal(analysis17.unconvertibleCount, 1)
  assert.equal(analysis17.sampleCount, 15)
  assert.equal(analysis17.displayCurrency, 'Divine Orb')
  assert.ok(Math.abs((analysis17.median ?? 0) - 1) < 0.001)
  assert.ok(analysis17.copyText?.includes('Sample median'))
  assert.ok(analysis17.copyText?.includes('17 lowest fetched'))
  assert.equal(analysis17.logPayload?.currency, 'Divine Orb')
  assert.ok(Math.abs((analysis17.logPayload?.amount ?? 0) - 1) < 0.01)
})

test('0.1.34 regressions: augmented sockets, comma defenses, Sanctum Relics, Rare Jewel 2P/2S, and offline plurality fallback', () => {
  const chest = parseItem([
    'Item Class: Body Armours',
    'Rarity: Rare',
    'Titan Carapace',
    'Vaal Cuirass',
    '--------',
    'Armour: 1,240 (augmented)',
    'Energy Shield: 1,050 (augmented)',
    'Sockets: S S (augmented)',
    'Item Level: 82',
    '--------',
    '+90 to maximum Life',
  ].join('\n'))
  const chestDraft = buildPriceCheckDraft(chest, 'Forbidden Rites')
  const socketsProp = chestDraft.properties.find(p => p.key === 'rune_sockets')
  const armourProp = chestDraft.properties.find(p => p.key === 'ar')
  assert.equal(socketsProp?.rolled, 2)
  assert.equal(armourProp?.rolled, 1240)
  const highlights = itemStatHighlights(chest)
  assert.ok(highlights.some(h => h.label === 'Armour' && h.value.includes('1,240')))

  const relic = parseItem([
    'Item Class: Relics',
    'Rarity: Rare',
    'Trial Amphora',
    'Amphora Relic',
    '--------',
    'Item Level: 80',
    '--------',
    '+12% to Maximum Honour',
    '15% increased Honour Restored',
  ].join('\n'))
  const relicDraft = buildPriceCheckDraft(relic, 'Forbidden Rites')
  assert.equal(relicDraft.mode, 'jewel')

  const jewel = parseItem([
    'Item Class: Jewels',
    'Rarity: Rare',
    'Glimmering Ruby',
    'Ruby',
    '--------',
    'Item Level: 82',
    '--------',
    '{ Prefix Modifier "Fiery" (Tier: 1) }',
    '10% increased Fire Damage',
    '{ Suffix Modifier "of Skill" (Tier: 2) }',
    '+12 to Strength',
  ].join('\n'))
  const jewelDraft = buildPriceCheckDraft(jewel, 'Forbidden Rites')
  const openPrefix = jewelDraft.stats.find(s => s.ids.includes('pseudo.pseudo_number_of_empty_prefix_mods'))
  const openSuffix = jewelDraft.stats.find(s => s.ids.includes('pseudo.pseudo_number_of_empty_suffix_mods'))
  assert.equal(openPrefix?.rolled, 1)
  assert.equal(openSuffix?.rolled, 1)

  const offlineResult: TradePriceCheckResult = {
    query_id: 'qoff',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/qoff',
    league: 'Forbidden Rites',
    total: 10,
    fetched_at: NOW,
    listings: [
      makeListing('e1', 40, 'exalted', '2026-12-06T23:55:00Z'),
      makeListing('e2', 45, 'exalted', '2026-12-06T23:50:00Z'),
      makeListing('e3', 50, 'exalted', '2026-12-06T23:45:00Z'),
      makeListing('e4', 50, 'exalted', '2026-12-06T23:40:00Z'),
      makeListing('e5', 55, 'exalted', '2026-12-06T23:35:00Z'),
      makeListing('e6', 60, 'exalted', '2026-12-06T23:30:00Z'),
      makeListing('e7', 65, 'exalted', '2026-12-06T23:25:00Z'),
      makeListing('d1', 1, 'divine', '2026-12-06T23:20:00Z'),
      makeListing('d2', 1, 'divine', '2026-12-06T23:15:00Z'),
      makeListing('d3', 2, 'divine', '2026-12-06T23:10:00Z'),
    ],
    more_ids: [],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }
  const offlineAnalysis = analyzePriceCheck(offlineResult, chestDraft, null, 'Exalted Orb', NOW)
  assert.equal(offlineAnalysis.displayCurrency, 'Exalted Orb')
  assert.equal(offlineAnalysis.comparableCount, 7)
  const offlineFallback = analyzePriceCheck(offlineResult, chestDraft, null, 'Chaos Orb', NOW)
  assert.equal(offlineFallback.displayCurrency, 'Exalted Orb')
  assert.equal(offlineFallback.rawFallback, true)
  assert.equal(offlineFallback.comparableCount, 7)
})

test('compact overlay filters expose non-activating controls, prop grid, stat list, wheel seeds, and previous-result bar', () => {
  const item = parseItem([
    'Item Class: Boots',
    'Rarity: Rare',
    'Storm Stride',
    'Steeltoe Boots',
    '--------',
    'Armour: 145',
    '--------',
    'Item Level: 82',
    '--------',
    '{ Prefix Modifier "Hellion\'s" (Tier: 2) }',
    '+82(80-89) to maximum Life',
    '{ Prefix Modifier "Cheetah\'s" (Tier: 2) }',
    '30(28-32)% increased Movement Speed',
    '{ Suffix Modifier "of the Phoenix" (Tier: 3) }',
    '+25(22-28)% to Fire Resistance',
  ].join('\n'))
  let draft = buildPriceCheckDraft(item, 'Forbidden Rites')
  const currUpdated = applyPriceCheckDraftControl(draft, item, 'currency', 'divine')
  assert.equal(currUpdated?.draft.currency, 'divine')
  assert.equal(currUpdated?.shouldSearch, false)
  draft = currUpdated!.draft

  const result: TradePriceCheckResult = {
    query_id: 'q-compact',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/q-compact',
    league: 'Forbidden Rites',
    total: 12,
    fetched_at: NOW,
    listings: [makeListing('c1', 2, 'divine', '2026-12-06T23:40:00Z')],
    more_ids: [],
    cached: false,
    rate_limit: { remaining: 4, limit: 5, window_secs: 10, cooldown_secs: 0 },
    rate_limited_secs: null,
  }

  const editingHtml = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft,
    result,
    leagues: [{ id: 'Forbidden Rites', text: 'Forbidden Rites' }, { id: 'Standard', text: 'Standard' }],
    leagueMenuOpen: true,
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    autoCheck: true,
    desktop: true,
    hasActiveSession: false,
    bundle: marketBundle(),
    defaultCurrency: 'Exalted Orb',
  })

  assert.doesNotMatch(editingHtml, /<select\b/)
  assert.match(editingHtml, /id="ov-pc-league-btn"/)
  assert.match(editingHtml, /class="pc-league-menu".*data-action="ov-pc-league-pick:Standard"/)
  assert.match(editingHtml, /pc-currency-chips.*data-action="ov-pc-currency:divine" aria-pressed="true"/)
  assert.match(editingHtml, /data-action="ov-pc-filters" aria-expanded="true">.*?View results<\/button>.*class="pc-prev-bar"/)
  assert.match(editingHtml, /class="pc-prop-grid"/)
  assert.match(editingHtml, /class="pc-stat-list"/)
  assert.match(editingHtml, /data-pc-rolled="82"/)
  assert.doesNotMatch(editingHtml, /class="pc-split"/)

  const resultsHtml = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft,
    result,
    leagues: [{ id: 'Forbidden Rites', text: 'Forbidden Rites' }],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    autoCheck: true,
    desktop: true,
    hasActiveSession: false,
    bundle: marketBundle(),
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(resultsHtml, /class="pc-listings-head"/)
})
