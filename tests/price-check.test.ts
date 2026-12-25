import { appendTradeListings, broadenComparison, retainsTradeDetails, searchMarket, swapComparison } from '../src/market-search'
import { buildBulkTradeLink } from '../src/bulk-trade'
import { buildAnointmentComparisonDraft, buildCraftComparisonDraft } from '../src/craft-comparison-query'
import { previewResistanceRunes } from '../src/price-craft-preview'
import { priceHtml } from '../src/currency-view'
import test from 'node:test'
import assert from 'node:assert/strict'
import { indexedPairHistory, pairHistory } from '../src/market'
import { lookupCurrencyValuation } from '../src/market-valuation'
import { analyzeDesk, draftProblem, newDesk, pinDeskEstimate, pinnedEstimateDelta, reusePinnedDeskSettings, propertyDeltas, sellerCount, separatedRanges } from '../src/price-desk'
import { parseItem, SAMPLE_ITEM } from '../src/items'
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
  TRADE_COMPLEXITY_LIMIT,
  applyPriceCheckDraftControl,
  buildPriceCheckDraft,
  buildSmartTradeSearch,
  buildUpgradeGoalTradeSearch,
  compilePriceCheckQuery,
  computeSmartBounds,
  estimateTradeQueryComplexity,
  extractTradeCandidates,
  updatePriceCheckBound,
  updatePriceCheckCheckbox,
  updateTradeAdvancedOptions,
} from '../src/trade-search'
import { analyzePriceCheck, buildRelaxationSuggestions, formatCompactPrice, sellerTradeUrl, type MarketRateSource } from '../src/price-check'
import { renderDeskBoardContent, renderListingModsDrawer, renderPriceCheckPanel, type PriceCheckViewModel } from '../src/price-check-view'
import { deskIntro } from '../src/price-desk-view'
import { overlayBody } from '../src/overlay'
import { decodeState } from '../src/state'
import tradeStatsData from '../src/trade-stats-data.json'
import fixedPhrases from '../src/price-aliases.json'
import { canOpenItemPriceCheck } from '../src/price-check-options'
import { modifierTotalDeltas } from '../src/price-desk'
import { applyPriceCraftPreviewControl, renderRuneCraftPreview, runPriceCraftPreviewSearch } from '../src/price-craft-preview-view'

const NOW = Date.parse('2026-12-07T00:00:00Z')

test('a classless gem or a split unusable nameplate keeps the actual Trade identity', () => {
  const gem = parseItem('Rarity: Gem\r\nMirage \u200bArcher\r\n--------\r\nLevel: 19\r\nSockets: G G G G')
  const query = JSON.parse(JSON.stringify(compilePriceCheckQuery(buildPriceCheckDraft(gem)).payload)).query
  assert.equal(query.type, 'Mirage Archer')
  assert.equal(query.filters.misc_filters.filters.gem_sockets.min, 4)
  assert.equal(query.filters.misc_filters.filters.gem_level.min, 19)
  assert.throws(() => parseItem('Rarity: Rare\nRandom text\n--------\nQuality: +20%'))
  const normal = parseItem('Item Class: Helmets\nRarity: Normal\nSuperior Divine Crown\n--------\nQuality: +9%')
  assert.equal(buildPriceCheckDraft(normal).itemBase, 'Divine Crown')
  const split = parseItem('Item Class: Rings\nRarity: Rare\nYou cannot use this item. Its stats will be ignored\n--------\nDust Eye\nRuby Ring\n--------\n+33% to Fire Resistance')
  assert.equal(split.base, 'Ruby Ring')
  assert.equal(split.totalElementalResistance, 33)
  assert.throws(() => parseItem(split.raw + '\n--------\n' + normal.raw))
})

test('manual unidentified equipment checks keep rarity, base and tier separate from hidden rolls', () => {
  for (const rarity of ['Magic', 'Rare']) {
    const item = parseItem('Item Class: Boots\nRarity: ' + rarity + '\nWrapped Sandals\n--------\nEnergy Shield: 40\n--------\nUnidentified (Tier 5)')
    assert.ok(canOpenItemPriceCheck(item))
    const draft = buildPriceCheckDraft(item)
    const checked = compilePriceCheckQuery(draft)
    const query = JSON.parse(JSON.stringify(checked.payload)).query
    assert.equal(query.type, 'Wrapped Sandals')
    assert.equal(query.filters.type_filters.filters.rarity.option, rarity.toLowerCase())
    assert.equal(query.filters.misc_filters.filters.identified.option, 'false')
    assert.equal(query.filters.misc_filters.filters.unidentified_tier.min, 5)
    assert.equal(query.stats, undefined)
    assert.equal(query.filters.equipment_filters, undefined)
    assert.deepEqual(buildSmartTradeSearch(item).query, checked.payload)
    const identified = compilePriceCheckQuery(updateTradeAdvancedOptions(draft, 'identified:yes')!)
    assert.doesNotMatch(JSON.stringify(identified.payload), /unidentified_tier/)
    assert.doesNotMatch(identified.summary, /Unidentified tier/)
  }
})

test('Magic exact base uses the longest same-class catalog name and refuses ambiguity', () => {
  const magic = (title: string) => buildPriceCheckDraft(parseItem('Item Class: Two Hand Maces\nRarity: Magic\n' + title))
  assert.equal(magic('Crackling Temple Maul of the Brute').itemBase, 'Temple Maul')
  assert.equal(magic('Crackling Runeforged Temple Maul of the Brute').itemBase, 'Runeforged Temple Maul')
  assert.equal(magic('Frosted Sapphire Ring of the Brute').itemBase, undefined)
  assert.equal(magic('Temple Maul Greatmace').itemBase, undefined)
})

test('fixed phrases bind only to active numeric Trade IDs and retain their constant roll', () => {
  for (const [text, [suffix, template, value, codes]] of Object.entries(fixedPhrases)) {
    assert.ok(tradeStatsData.stats.some(([name, id]) => id === suffix && name === template), text)
    for (const code of String(codes ?? 'e')) {
      const origin = ({ i:'implicit', n:'enchant', r:'rune', s:'sanctum' } as Record<string,string>)[code] ?? 'explicit'
      const item = code === 's' ? rare('Relics','Urn Relic',text) : rare('Rings','Ruby Ring',text + ' (' + origin + ')')
      const stat = matchItemModifiers(item).find(s => s.exactIds.includes(origin + '.' + suffix))
      assert.equal(stat?.rolled, value, text)
    }
    if (codes) assert.deepEqual(collectUnmatchedModifiers(rare('Rings','Ruby Ring',text)),[text])
  }
  const mods = matchItemModifiers(rare('Rings', 'Ruby Ring', 'Lose 12 Mana when you Block',
    '14% slower start of Energy Shield Recharge', '15% increased Spirit Reservation Efficiency',
    'Blood Magic — Unscalable Value', '+2 to Level of all Engage Skills'))
  for (const [id, value] of [['2122183138', -12], ['1782086450', -14], ['53386210', 15],
    ['2801937280', undefined], ['448592698|253', 2]] as const) {
    const row = mods.find(s => s.exactIds.includes('explicit.stat_' + id))
    assert.ok(row, id)
    assert.equal(row.rolled, value)
  }
})

test('Exact preserves dual elemental/Chaos contributors and the listing drawer compares observed totals', () => {
  const item = rare('Rings', 'Ruby Ring', '+20% to Fire and Chaos Resistances', '+15% to Cold Resistance (fractured)',
    '+90 to maximum Life', '+12 to Strength')
  const draft = buildPriceCheckDraft(item)
  const toggle = (d: typeof draft) => applyPriceCheckDraftControl(d, item, 'bulk', 'exact-modifiers')!.draft
  const exact = toggle(draft)
  assert.equal(exact.stats.filter(s => s.enabled && !s.isPseudo).length, 4)
  assert.equal(exact.stats.filter(s => s.enabled && s.isPseudo).length, 0)
  assert.deepEqual(compilePriceCheckQuery(toggle(exact)).payload, compilePriceCheckQuery(draft).payload)
  const listing = { ...makeListing('comp', 1, 'divine', new Date(NOW).toISOString()),
    implicit_mods: ['+10% to all Elemental Resistances'], fractured_mods: ['+10% to Fire Resistance'],
    explicit_mods: ['+100 to maximum Life', '+10 to Strength', '+24% to Chaos Resistance'] }
  const deltas = modifierTotalDeltas(draft, listing)
  assert.equal(deltas.find(d => d.label.includes('Elemental'))?.delta, 5)
  assert.equal(deltas.find(d => d.label.includes('Chaos'))?.delta, 4)
  assert.equal(deltas.find(d => d.label.includes('Life'))?.delta, 6)
  assert.match(renderListingModsDrawer(listing, 'ov-pc', draft), /Total Elemental Resistance 40%/)
  listing.explicit_mods.push('+40 to maximum Life while stationary')
  assert.ok(!modifierTotalDeltas(draft, listing).some(d => d.label.includes('Life')))
  assert.deepEqual(modifierTotalDeltas(draft, { ...listing, unidentified: true }), [])
})

test('empty enabled properties do not silently drop and hourly recency goes to Trade', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const empty = updatePriceCheckBound(updatePriceCheckBound(draft, 'prop', 'ev', 'min', ''), 'prop', 'ev', 'max', '')
  assert.match(draftProblem(empty), /minimum or maximum/)
  assert.equal(draftProblem(updatePriceCheckCheckbox(empty, 'prop', 'ev', false)), '')
  const fresh = updateTradeAdvancedOptions(draft, 'listed:3hours')!
  assert.match(JSON.stringify(compilePriceCheckQuery(fresh).payload), /"indexed":\{"option":"3hours"\}/)
})

test('changing tolerance keeps a manual maximum even in Min+ mode', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const key = draft.stats.find(s => s.enabled)!.key
  const maxOnly = updatePriceCheckBound(updatePriceCheckBound(draft, 'stat', key, 'min', ''), 'stat', key, 'max', '42')
  const open = applyPriceCheckDraftControl(maxOnly, undefined, 'boundMode', 'min-only')!.draft
  assert.equal(open.stats.find(s => s.key === key)?.max, 42)
  const edited = updatePriceCheckBound(open, 'prop', 'ev', 'max', '105')
  const wide = applyPriceCheckDraftControl(edited, undefined, 'tol', 'wide')!.draft
  assert.equal(wide.properties.find(p => p.key === 'ev')?.max, 105)
  assert.equal(wide.stats.find(s => s.key === key)?.max, 42)
})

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

test('hideout handoff uses the selected merchant, original ask and submitted league', () => {
  const row = makeListing('id/2', 1.5, 'divine', new Date(NOW).toISOString())
  const result = sampleResult([{ ...row, id: 'other', account: 'Other' }, row])
  result.league = 'Hardcore Test'
  row.account = 'Éric & Co#1234'
  const url = new URL(sellerTradeUrl(result, row.id)!)
  assert.equal(url.origin + url.pathname, 'https://www.pathofexile.com/trade2/search/poe2/Hardcore%20Test')
  const { query } = JSON.parse(url.searchParams.get('q')!)
  assert.deepEqual(query.filters.trade_filters.filters, {
    account: { input: row.account }, price: { option: 'divine', min: 1.5, max: 1.5 },
  })
  assert.equal(query.name, undefined)
  assert.equal(query.type, row.item_base)
  assert.equal(sellerTradeUrl(result, 'removed'), undefined)
  for (const invalid of [{ gone: true }, { instant_buyout: false }, { account: ' ' }, { price_amount: null }]) {
    assert.equal(sellerTradeUrl(sampleResult([{ ...row, ...invalid }]), row.id), undefined)
  }
})

type StatGroup = {
  type: 'and' | 'count' | 'not'
  value?: { min: number }
  filters: { id: string; value?: { min?: number; max?: number } }[]
}

function statGroups(query: Record<string, unknown>): StatGroup[] {
  return (query.query as { stats?: StatGroup[] }).stats ?? []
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
    return group.type === 'not' ? matched === 0 : matched >= (group.type === 'and' ? group.filters.length : group.value!.min)
  })
}

test('crafted Fire Resistance and flat Life compare by effect with both requirements and bounds intact', () => {
  const item = rare('Rings', 'Ruby Ring', '+35% to Fire Resistance (crafted)', '+82 to maximum Life')
  const defaults = buildPriceCheckDraft(item)
  const fire = defaults.stats.find(stat => stat.pool === 'crafted')!
  const life = defaults.stats.find(stat => /maximum Life/.test(stat.rawText))!
  const byEffect = updatePriceCheckCheckbox(updatePriceCheckCheckbox(defaults, 'stat', 'pseudo:ele-res', false), 'stat', fire.key, true)
  const draft = updatePriceCheckCheckbox(updatePriceCheckCheckbox(byEffect, 'stat', 'pseudo:total-life', false), 'stat', life.key, true)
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
  const restored = applyPriceCheckDraftControl(toggled.draft, item, 'origin', fire.key)!.draft
  assert.equal(restored.stats.find(s => s.key === fire.key)?.keepAnyOrigin, true)
  assert.deepEqual(compilePriceCheckQuery(restored).payload, compiled.payload)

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
      buildSmartTradeSearch(item, "Standard", { selectedIds: [extractTradeCandidates(item).stats[0].id] }).query,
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
  assert.equal(draft.stats[0].enabled, false)
  const optional = updatePriceCheckCheckbox(draft, 'stat', draft.stats[0].key, true)
  for (const query of [compilePriceCheckQuery(optional).payload, buildSmartTradeSearch(item).query]) {
    const groups = statGroups(query)
    assert.equal(groups.length, 1)
    assert.equal(groups[0].type, 'count')
    assert.deepEqual(groups[0].filters.map(filter => filter.id), ids)
  }

  const combined = rare('Rings', 'Ruby Ring', '+3% to Maximum Fire Resistance', '+82 to maximum Life')
  const combinedDraft = buildPriceCheckDraft(combined)
  const maxFire = combinedDraft.stats.find(stat => stat.rawText.includes('Maximum Fire Resistance'))!
  const groups = statGroups(compilePriceCheckQuery(updatePriceCheckCheckbox(combinedDraft, 'stat', maxFire.key, true)).payload)
  assert.deepEqual(groups.map(group => group.type), ['and', 'count'])
  assert.equal(meetsStatGroups(groups, { 'explicit.stat_4095671657': 3 }), false)
  assert.equal(meetsStatGroups(groups, { 'explicit.stat_4095671657': 3, 'pseudo.pseudo_total_life': 82 }), true)
})

test('fractured skill levels broaden to verified origins and report the scope of a thin sample', () => {
  const item = rare('Bows', 'Gemini Bow', '+4 to Level of all Projectile Skills (fractured)')
  const baseline = buildPriceCheckDraft(item)
  const stat = baseline.stats[0]
  assert.equal(stat.enabled, false)
  const draft = updatePriceCheckCheckbox(baseline, 'stat', stat.key, true)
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
  assert.doesNotMatch(html, /Previous search|filters changed/i)
  assert.match(html, /data-action="wb-pc-revert"[^>]*>Undo edits</)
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
  assert.match(draft.properties.find(prop => prop.key === 'es')?.conditionNote ?? '', /Incl\. quality\/runes.*20% quality/)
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
  assert.equal(total.enabled, false)
  assert.equal(total.rolled, 55)
  assert.equal(draft.stats.find(stat => stat.key === 'pseudo:ele-res')?.enabled, true)
  assert.deepEqual(total.ids, ['pseudo.pseudo_total_fire_resistance'])
  const partials = draft.stats.filter(stat => !stat.isPseudo)
  assert.deepEqual(partials.map(stat => stat.pool + ':' + stat.rolled), ['implicit:25', 'crafted:30'])
  for (const partial of partials) {
    assert.equal(partial.enabled, false)
    assert.ok(partial.ids.length > 1 && partial.ids.every(id => id.endsWith('.stat_3372524247')))
  }
  const id = 'pseudo.pseudo_total_elemental_resistance'
  const groups = statGroups(compilePriceCheckQuery(draft).payload)
  assert.equal(meetsStatGroups(groups, { [id]: 55 }), true)
  assert.equal(meetsStatGroups(groups, { [id]: 30 }), false)
  const smartGroups = statGroups(buildSmartTradeSearch(item).query)
  assert.deepEqual(smartGroups[0].filters.map(filter => filter.id), [id])
  assert.equal(meetsStatGroups(smartGroups, { [id]: 30 }), false)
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

  assert.deepEqual(statGroups(compilePriceCheckQuery(updatePriceCheckCheckbox(draft, 'stat', proj.key, false)).payload), [])
  const compiled = compilePriceCheckQuery(draft)
  assert.ok(statGroups(compiled.payload).length >= 1)
  assert.equal((compiled.payload.query as Record<string, unknown>).type, undefined)
})

test('all attack weapon families expose Total DPS, and identified uniques can opt in', () => {
  for (const itemClass of [
    'One Hand Swords', 'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes',
    'One Hand Maces', 'Two Hand Maces', 'Claws', 'Daggers', 'Spears', 'Flails',
    'Quarterstaves', 'Talismans', 'Bows', 'Crossbows', 'Traps', 'Wands', 'Sceptres', 'Staves',
  ]) {
    const raw = [
      'Item Class: ' + itemClass, 'Rarity: Rare', 'Test Name', 'Test Base', '--------',
      'Quality: +20%', 'Physical Damage: 80-120', 'Elemental Damage: 20-30', 'Attacks per Second: 2.00',
    ].join('\n')
    const draft = buildPriceCheckDraft(parseItem(raw))
    assert.ok(draft.category?.startsWith('weapon.'), itemClass)
    assert.equal(draft.properties.find(property => property.key === 'dps')?.rolled, 250, itemClass)
    const unique = buildPriceCheckDraft(parseItem(raw.replace('Rarity: Rare', 'Rarity: Unique')))
    const total = unique.properties.find(property => property.key === 'dps')
    assert.equal(total?.rolled, 250, itemClass)
    assert.equal(total?.enabled, false, itemClass)
    const selected = updatePriceCheckCheckbox(unique, 'prop', 'dps', true)
    const q = compilePriceCheckQuery(selected).payload.query as {
      filters?: { equipment_filters?: { filters?: Record<string, unknown> } }
    }
    assert.ok(q.filters?.equipment_filters?.filters?.dps, itemClass)
  }
  const castingWeapon = parseItem('Item Class: Wands\nRarity: Rare\nSome Wand\nVolatile Wand')
  assert.ok(!buildPriceCheckDraft(castingWeapon).properties.some(row => row.key === 'dps'))
})

test('copied trap weapons use the exact Trade category and expose DPS', () => {
  const item = parseItem([
    'Item Class: Traps', 'Rarity: Rare', 'Bitter Snare', 'Clay Trap', '--------',
    'Quality: +20%', 'Physical Damage: 8-14', 'Attacks per Second: 1.75',
  ].join('\n'))
  const draft = buildPriceCheckDraft(item)
  assert.equal(draft.category, 'weapon.trap')
  assert.equal(draft.properties.find(row => row.key === 'pdps')?.enabled, true)
  assert.equal(draft.properties.find(row => row.key === 'dps')?.rolled, 19)
  assert.match(JSON.stringify(compilePriceCheckQuery(draft).payload), /"category":\{"option":"weapon\.trap"\}/)
  assert.match(JSON.stringify(buildSmartTradeSearch(item).query), /"category":\{"option":"weapon\.trap"\}/)
})

test('weapon filters expose Total DPS and use the reference physical and elemental selection thresholds', () => {
  const bow = (elemental: number, quality = 20, flags: string[] = []) => rare(
    'Bows', 'Gemini Bow', 'Physical Damage: 90-110',
    ...(elemental ? ['Elemental Damage: ' + (elemental - 5) + '-' + (elemental + 5)] : []),
    'Chaos Damage: 30-50', 'Attacks per Second: 2.00', 'Quality: +' + quality + '%', '--------',
    '22% increased Attack Speed', '+4 to Level of all Projectile Skills', '--------', ...flags,
  )
  const weaponKeys = (query: unknown) => Object.keys(
    (query as { query: { filters: { equipment_filters: { filters: object } } } }).query.filters.equipment_filters.filters,
  )
  for (const [elemental, selected, total] of [
    [0, ['pdps'], 200],
    [10, ['dps', 'pdps'], 220],
    [25, ['dps', 'pdps', 'edps'], 250],
    [80, ['dps', 'edps'], 360],
  ] as const) {
    const item = bow(elemental)
    const draft = buildPriceCheckDraft(item)
    assert.equal(draft.properties.find(p => p.label === 'Total DPS')?.rolled, total)
    assert.deepEqual(weaponKeys(compilePriceCheckQuery(draft).payload), selected)
    assert.deepEqual(weaponKeys(buildSmartTradeSearch(item).query), selected)
    assert.deepEqual(draft.stats.filter(s => s.enabled).map(s => s.rawText), ['+4 to Level of all Projectile Skills'])
  }
  const physical = buildPriceCheckDraft(bow(0, 0))
  assert.equal(physical.properties.find(p => p.key === 'dps')?.rolled, 240)
  assert.deepEqual(weaponKeys(compilePriceCheckQuery(updatePriceCheckCheckbox(physical, 'prop', 'dps', true)).payload), ['dps', 'pdps'])
  assert.equal(buildPriceCheckDraft(bow(0, 0, ['Corrupted'])).properties.find(p => p.key === 'dps')?.rolled, 200)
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
  assert.equal(draft.stats.find(s => /maximum Life/i.test(s.rawText))?.enabled, false)
  assert.equal(draft.stats.find(s => s.key === 'pseudo:total-life')?.enabled, true)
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
  const spirit = chestDraft.stats.find(stat => stat.rawText.includes('to Spirit'))!
  assert.equal(spirit.enabled, true)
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

test('Price Check uses the selected rate’s own age and never another league’s cross-rate', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const hour = NOW / 1000
  const old = hour - 8 * 3600
  const bundle: MarketRateSource = {
    league: 'Hardcore', snapshots: [],
    market: { observed_at: hour, missing_hours: 0, saved: false, warning: null,
      names: { ex: 'Exalted Orb', ch: 'Chaos Orb', div: 'Divine Orb' },
      markets: [
        { hour: old, league: 'Standard', from: 'div', to: 'ch', from_volume: 10, to_volume: 600 },
        { hour: hour - 3600, league: 'Standard', from: 'div', to: 'ex', from_volume: 10, to_volume: 1500 },
        { hour: hour - 3600, league: 'Hardcore', from: 'div', to: 'ch', from_volume: 1, to_volume: 999 },
      ],
    },
  }
  const result = sampleResult([makeListing('one', 1, 'divine', new Date(NOW).toISOString())])
  const chaos = analyzePriceCheck(result, draft, bundle, 'Chaos Orb', NOW, { unit: 'Chaos Orb' })
  assert.equal(chaos.median, 60)
  assert.equal(chaos.conversionObservedAt, old * 1000)
  assert.equal(chaos.conversionStale, true)
  assert.equal(chaos.conversionSource, 'exchange')
  const exalted = analyzePriceCheck(result, draft, bundle, 'Exalted Orb', NOW, { unit: 'Exalted Orb' })
  assert.equal(exalted.median, 150)
  assert.equal(exalted.conversionStale, false)
})

test('a stale optional conversion does not taint a direct asking-price median', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const hour = NOW / 1000
  const bundle: MarketRateSource = { snapshots: [], market: {
    names: { ex: 'Exalted Orb', div: 'Divine Orb' }, observed_at: hour, missing_hours: 0, saved: false,
    warning: null, markets: [{ hour: hour - 8 * 3600, league: 'Standard', from: 'div', to: 'ex', from_volume: 1, to_volume: 100 }],
  }}
  const result = sampleResult([makeListing('direct', 120, 'exalted', new Date(NOW).toISOString())])
  const raw = analyzePriceCheck(result, draft, bundle, 'Exalted Orb', NOW, { unit: 'Exalted Orb' })
  assert.equal(raw.median, 120)
  assert.equal(raw.conversionStale, undefined)
  assert.equal(raw.conversionSource, undefined)
  assert.equal(raw.secondaryNote, undefined)
  assert.equal(raw.listings[0].secondaryLabel, undefined)
})

test('stale conversions stay visible but never outvote four independently supported current asks', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const hour = NOW / 1000
  const rates: MarketRateSource = { snapshots: [], market: {
    names: { ex: 'Exalted Orb', div: 'Divine Orb' }, observed_at: hour, missing_hours: 0, saved: false,
    warning: null, markets: [{ hour: hour - 8 * 3600, league: 'Standard', from: 'div', to: 'ex', from_volume: 1, to_volume: 100 }],
  }}
  const posted = new Date(NOW).toISOString()
  const direct = [80,90,100,110].map((price, i) => makeListing('direct'+i, price, 'exalted', posted))
  const converted = [20,21,22,23,24].map((price, i) => makeListing('stale'+i, price, 'divine', posted))
  const all = analyzePriceCheck(sampleResult([...direct, ...converted]), draft, rates, 'Exalted Orb', NOW, { unit: 'Exalted Orb' })
  assert.equal(all.median, 95)
  assert.equal(all.sampleCount, 4)
  assert.equal(all.listings.length, 9)
  assert.equal(all.listings.filter(row => row.staleConversionExcluded).length, 5)
  assert.equal(all.conversionStale, undefined)
  assert.match(all.copyText!, /5 asks use stale rates/)
  const thin = analyzePriceCheck(sampleResult([...direct.slice(0, 2), ...converted]), draft, rates, 'Exalted Orb', NOW, { unit: 'Exalted Orb' })
  assert.equal(thin.conversionStale, true)
  assert.equal(thin.listings.filter(row => row.staleConversionExcluded).length, 0)
  const automatic = analyzePriceCheck(sampleResult([...direct, ...converted.slice(0, 3)]), draft, rates, 'Divine Orb', NOW)
  assert.equal(automatic.displayCurrency, 'Exalted Orb')
  assert.equal(automatic.median, 95)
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
        assert.match(html, /overlay-item-quickbar.*overlay-quick-price" aria-disabled="true">.*data-action="ov-pc-cancel" data-overlay-quick-cancel>.*Cancel \[Esc\]/)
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
      assert.match(html, new RegExp('pc-foot.*aria-label="Clear results"[^>]*data-action="' + prefix + '-clear".*<span>Clear results</span></button>'))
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
  assert.deepEqual(openSlots, { 'pseudo:empty-prefix': 2, 'pseudo:empty-suffix': 2, 'pseudo:empty-affix': 4 })
})

test('price analysis warns about special bases covered by an enabled pseudo total', () => {
  const item = rare('Boots', 'Steeltoe Boots', '+20% to Fire Resistance (fractured)', '+12% to Fire Resistance (rune)',
    '+24% to Cold Resistance (desecrated)', '+12% to Cold Resistance (rune)')
  const draft = buildPriceCheckDraft(item)
  assert.deepEqual(draft.stats.filter(s => s.enabled).map(s => s.key), ['pseudo:ele-res'])
  assert.equal(statGroups(compilePriceCheckQuery(draft).payload)[0].filters.length, 1)
  assert.equal(draft.stats.find(stat => stat.pool === 'fractured')?.enabled, false)
  assert.equal(draft.stats.find(stat => stat.pool === 'desecrated')?.enabled, false)
  const result = sampleResult([makeListing('a', 25, 'exalted', '2026-12-06T23:55:00Z')])
  assert.match(analyzePriceCheck(result, draft, null, 'Exalted Orb', NOW).scopeNote ?? '', /Fractured and desecrated bases can command a premium/)

  const noCombined = updatePriceCheckCheckbox(draft, 'stat', 'pseudo:ele-res', false)
  const filtered = updatePriceCheckCheckbox(noCombined, 'stat', 'pseudo:fire-res', true)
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
  assert.equal(fire.enabled, false)
  assert.equal(draft.stats.find(s => s.key === 'pseudo:ele-res')?.enabled, true)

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
  assert.equal(armourProp?.copiedRoll, 1240)
  assert.equal(armourProp?.rolled, 1488)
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

test('compact overlay filters expose non-activating controls, prop grid, stat list, wheel seeds, and simultaneous results', () => {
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
  assert.match(editingHtml, /data-action="ov-pc-filters" aria-expanded="true">.*?Hide filters<\/button>.*class="desk-work editing".*class="desk-summary".*class="pc-listings-wrap"/)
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

test('Small converted asks never display as a free listing', () => {
  assert.equal(formatCompactPrice(0.0032), '0.0032')
  assert.equal(formatCompactPrice(0.00001), '<0.0001')
})

function deskFixture() {
  const item = parseItem(SAMPLE_ITEM)
  const draft = buildPriceCheckDraft(item, 'Standard')
  const listings = [1, 10, 10, 12, 12, 13, 3].map((v, i) =>
    makeListing('ask-' + i, v, i === 6 ? 'divine' : 'exalted', new Date(NOW - (i + 1) * 4 * 3600_000).toISOString(), i % 2 === 0))
  const result: TradePriceCheckResult = {
    listings, league: 'Standard', total: 120, more_ids: [], query_id: 'q', trade_url: '', fetched_at: NOW, cached: false,
    rate_limit: { remaining: 5, limit: 10, window_secs: 30, cooldown_secs: 0 }, rate_limited_secs: null,
  }
  return { item, draft, result }
}

test('Auto maximizes comparable coverage and explicit units never silently fall back', () => {
  const { draft, result } = deskFixture()
  const auto = analyzeDesk(result, draft, null, 'Divine Orb', newDesk(), NOW)
  assert.equal(auto.displayCurrency, 'Exalted Orb')
  assert.equal(auto.comparableCount, 6)
  assert.equal(auto.sampleCount, 5)
  assert.equal(auto.median, 12)
  assert.equal(auto.floor, 10)
  const selected = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), unit: 'Divine Orb' }, NOW)
  assert.equal(selected.median, 3)
  assert.equal(selected.unconvertibleCount, 6)
  const empty = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), unit: 'Chaos Orb' }, NOW)
  assert.equal(empty.median, undefined)
  assert.equal(empty.logPayload, undefined)
  assert.equal(empty.copyText, undefined)
})

test('Repricing a selection updates both output formats without mutating the response', () => {
  const { draft, result } = deskFixture()
  const all = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), includeLow: true }, NOW)
  assert.equal(all.floor, 1)
  assert.equal(all.median, 11)
  assert.equal(all.logPayload?.amount, 11)
  assert.match(all.copyText!, /low asks included/)
  const local = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), sample: 'instant', excluded: ['ask-0'] }, NOW)
  assert.equal(local.median, 11)
  assert.equal(local.logPayload?.amount, 11)
  assert.match(local.logPayload!.text, /Buyout · 1 hidden · 3 of 7 fetched/)
  assert.match(local.copyText!, /3 of 7 fetched/)
  assert.equal(result.listings.length, 7)
})

test('Copied and saved estimates disclose missing Trade details even with a local sample filter', () => {
  const { draft, result } = deskFixture()
  const desk = { ...newDesk(), sample: 'instant' as const }
  for (const count of [1, 2]) {
    const analysis = analyzeDesk({ ...result, missing_details: count }, draft, null, 'Exalted Orb', desk, NOW)
    const note = 'Trade did not return details for ' + count + ' requested ' + (count === 1 ? 'listing' : 'listings')
    assert.ok(analysis.copyText?.includes(note))
    assert.ok(analysis.logPayload?.text.includes(note))
    assert.match(analysis.copyText!, /Buyout/)
  }
  const complete = analyzeDesk(result, draft, null, 'Exalted Orb', desk, NOW)
  assert.doesNotMatch(complete.copyText!, /Trade did not return details/)
  assert.doesNotMatch(complete.logPayload!.text, /Trade did not return details/)
})

test('Pinned percentage compares only like-for-like sample settings and query', () => {
  const { draft, result } = deskFixture()
  const retained = { ...result, retainedAfterRefresh: 'rate-limited' as const }
  const desk = newDesk()
  const analysis = analyzeDesk(retained, draft, null, 'Exalted Orb', desk, NOW)
  const pinned = pinDeskEstimate(retained, draft, desk, analysis)
  assert.match(pinned.pin?.retainedNote ?? '', /rate-limited/)
  assert.equal(pinnedEstimateDelta(draft, pinned, analysis), 0)
  assert.equal(pinnedEstimateDelta(draft, { ...pinned, order: 'newest' }, analysis), 0)
  assert.equal(pinnedEstimateDelta(draft, { ...pinned, sample: 'instant' }, analysis), undefined)
  assert.equal(pinnedEstimateDelta(draft, { ...pinned, excluded: ['ask-0'] }, analysis), undefined)
  assert.equal(pinnedEstimateDelta({ ...draft, status: draft.status === 'any' ? 'online' : 'any' }, pinned, analysis), undefined)
  assert.equal(pinnedEstimateDelta({ ...draft, league: 'Hardcore' }, pinned, analysis), undefined)
})

test('Reusing a pin restores sample settings but not exclusions from another search', () => {
  const { draft, result } = deskFixture()
  const desk = { ...newDesk(), sample: 'instant' as const, unit: 'Exalted Orb' as const, includeLow: true,
    onePerSeller: false, excluded: ['ask-0'] }
  const analysis = analyzeDesk(result, draft, null, 'Exalted Orb', desk, NOW)
  const pinned = pinDeskEstimate(result, draft, desk, analysis)
  const changed = { ...newDesk(), pin: pinned.pin, order: 'newest' as const }
  const restored = reusePinnedDeskSettings(result, changed)
  assert.deepEqual(restored.excluded, ['ask-0'])
  assert.equal(restored.order, 'newest')
  assert.equal(restored.sample, 'instant')
  assert.equal(restored.unit, 'Exalted Orb')
  assert.equal(restored.includeLow, true)
  assert.equal(restored.onePerSeller, false)
  assert.deepEqual(reusePinnedDeskSettings({ ...result, fetched_at: NOW + 1 }, changed).excluded, [])
})

test('Kept estimates identify the failed refresh in both exports', () => {
  const { draft, result } = deskFixture()
  const desk = { ...newDesk(), sample: 'instant' as const }
  const fresh = analyzeDesk(result, draft, null, 'Exalted Orb', desk, NOW)
  for (const [reason, note] of [
    ['missing-details', /Previous results: Trade returned no listing details on refresh/],
    ['request-failed', /Previous results: the latest Trade search failed/],
    ['rate-limited', /Previous results: Trade rate-limited the latest search/],
  ] as const) {
    const prior = analyzeDesk({ ...result, retainedAfterRefresh: reason }, draft, null, 'Exalted Orb', desk, NOW)
    assert.match(prior.retainedSample!, note)
    assert.match(prior.copyText!, note)
    assert.match(prior.logPayload!.text, note)
    assert.equal(prior.median, fresh.median)
  }
  assert.doesNotMatch(fresh.copyText!, /Previous results:/)
  assert.doesNotMatch(fresh.logPayload!.text, /Previous results:/)
})

test('Exported estimates link only the actual Trade query and league', () => {
  const { draft, result } = deskFixture()
  const league = 'Fixture League'
  const query = 'same-item-other-search'
  const official = 'https://www.pathofexile.com/trade2/search/poe2/Fixture%20League/' + query
  const priced = { ...result, league, query_id: query, trade_url: official }
  const read = (trade_url: string) => analyzeDesk({ ...priced, trade_url }, draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.ok(read(official).copyText?.endsWith('Submitted Trade search: ' + official))
  assert.ok(read(official).logPayload?.text.endsWith('Submitted Trade search: ' + official))
  for (const url of [official.replace(query, 'other'), official.replace('Fixture%20League', 'Standard'),
    official.replace('www.pathofexile.com', 'example.com'), official + '?extra=1', '']) {
    assert.doesNotMatch(read(url).copyText!, /Submitted Trade search:/)
    assert.doesNotMatch(read(url).logPayload!.text, /Submitted Trade search:/)
  }
})

test('Age is relative to capture and unknown ages sort last and stay out of recent asks', () => {
  const { draft, result } = deskFixture()
  result.listings[0].indexed = 'malformed'
  const recent = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), sample: 'day' }, NOW + 86400000)
  assert.equal(recent.listings.length, 4)
  const newest = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), order: 'newest' }, NOW)
  assert.equal(newest.listings.at(-1)?.raw.id, 'ask-0')
  assert.equal(result.listings[0].id, 'ask-0')
})

test('future or missing dates cannot make a sample look fresh', () => {
  const { draft, result } = deskFixture()
  result.listings = result.listings.slice(0, 5).map((row, i) => ({
    ...row, account: 'Seller ' + i, gone: false, price_amount: 10 + i,
    price_currency: 'exalted', indexed: i === 0 ? new Date(NOW + 120_000).toISOString()
      : i === 1 ? new Date(NOW + 900_000).toISOString() : i === 2 ? 'invalid' : null,
  }))
  const all = analyzeDesk(result, draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.equal(all.sampleCount, 5)
  assert.equal(all.listings[0].ageLabel, '<1m')
  assert.equal(all.listings[1].ageLabel, '—')
  assert.match(all.unknownAgeWarning!, /4 of 5/)
  assert.equal(all.reliability, 'Freshness unverified')
  const later = analyzeDesk(result, draft, null, 'Exalted Orb', newDesk(), NOW + 1_200_000)
  assert.match(later.unknownAgeWarning!, /4 of 5/)

  assert.match(all.copyText!, /unknown listing age/)
  const single = analyzeDesk({ ...result, total: 1, listings: [result.listings[1]] }, draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.match(single.copyText!, /1 matching Trade asking price in /)
  assert.match(single.unknownAgeWarning!, /only ask in the estimate has/)
  const recent = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), sample: 'day' }, NOW)
  assert.deepEqual(recent.listings.map(row => row.raw.id), [result.listings[0].id])
})

test('Online sample excludes AFK, counts distinct named sellers and compares observed properties only', () => {
  const { draft, result } = deskFixture()
  for (const row of result.listings) Object.assign(row, { online: true, afk: false, account: 'Same' })
  result.listings[0].afk = true
  result.listings[1].online = false
  const online = analyzeDesk(result, draft, null, 'Exalted Orb', { ...newDesk(), sample: 'present' }, NOW)
  assert.equal(online.listings.length, 5)
  assert.equal(sellerCount(online), 1)
  const deltas = propertyDeltas(draft, { ...result.listings[2], evasion: 51, energy_shield: null })
  assert.equal(deltas.find(row => row.label === 'Evasion')?.delta, 4)
  assert.ok(!deltas.some(row => row.label === 'Energy Shield'))
})

test('Trade price bounds retain fractional amounts and clear when denomination changes', () => {
  const { draft, item } = deskFixture()
  const limited = { ...draft, currency: 'divine' as const, priceMin: 0.5, priceMax: 4 }
  const compiled = compilePriceCheckQuery(limited)
  const query = JSON.parse(new URL(compiled.fallbackUrl).searchParams.get('q')!)
  assert.deepEqual(query.query.filters.trade_filters.filters.price, { option: 'divine', min: 0.5, max: 4 })
  assert.deepEqual(query, compiled.payload)
  assert.match(compiled.summary, /0.5 – 4 divine/)
  const changed = applyPriceCheckDraftControl(limited, item, 'currency', 'chaos')!.draft
  assert.equal(changed.priceMin, undefined)
  assert.equal(changed.priceMax, undefined)
  assert.ok(draftProblem({ ...limited, priceMin: 6 }))
  assert.ok(draftProblem({ ...limited, priceMin: -1 }))
})

test('At least mine and Base only preserve search scope and leave the submitted draft alone', () => {
  const { draft, item } = deskFixture()
  const original = structuredClone(draft)
  const raised = applyPriceCheckDraftControl(draft, item, 'bulk', 'at-least')!.draft
  for (const stat of raised.stats.filter(row => row.enabled)) {
    assert.equal(stat.min, stat.rolled)
    assert.equal(stat.max, undefined)
  }
  assert.match(compilePriceCheckQuery(raised).summary, /≥20%/)
  const base = applyPriceCheckDraftControl(draft, item, 'bulk', 'base')!.draft
  assert.ok(base.matchBase)
  assert.ok(!base.stats.some(row => row.enabled))
  assert.ok(!base.properties.some(row => row.enabled))
  assert.deepEqual(draft, original)
})

test('Uncut gems match the copied level even when it appears only in the title', () => {
  const item = parseItem('Item Class: Uncut Skill Gems\nRarity: Gem\nUncut Skill Gem (Level 19)')
  const draft = buildPriceCheckDraft(item, 'Standard')
  assert.equal(draft.itemName, 'Uncut Skill Gem')
  assert.equal(draft.itemBase, 'Uncut Skill Gem')
  for (const tolerance of ['wide', 'tight', 'exact']) {
    const changed = applyPriceCheckDraftControl(draft, item, 'tol', tolerance)!.draft
    const body = JSON.parse(JSON.stringify(compilePriceCheckQuery(changed).payload))
    assert.deepEqual(body.query.filters.misc_filters.filters.gem_level, tolerance === 'exact' ? { min: 19, max: 19 } : { min: 19 })
  }
  const open = applyPriceCheckDraftControl(draft, item, 'boundMode', 'min-only')!.draft
  assert.equal(open.properties[0].min, 19)
  assert.equal(open.properties[0].max, undefined)
})

test('Waystone tier survives a generic base name and stays exact unless the player opens the bounds', () => {
  const item = parseItem('Item Class: Waystones\nRarity: Rare\nWaystone (Tier 14)\nWaystone')
  const draft = buildPriceCheckDraft(item, 'Standard')
  const tier = draft.properties.find(prop => prop.key === 'map_tier')!
  assert.equal(tier.min, 14)
  assert.equal(tier.max, 14)
  const changed = applyPriceCheckDraftControl(draft, item, 'bulk', 'at-least')!.draft
  assert.equal(changed.properties[0].max, undefined)
  assert.equal(changed.properties[0].min, 14)
})

test('Alchemy offers require a direct same-league rate to log in Exalted Orbs', () => {
  const { draft, result } = deskFixture()
  result.listings = [makeListing('alch', 1, 'alch', new Date(NOW).toISOString())]
  const pair = { hour: Math.floor(NOW / 3600000) * 3600 - 7200, from: 'CurrencyUpgradeToRare', to: 'CurrencyAddModToRare', from_volume: 11499, to_volume: 7860 }
  const read = (league: string) => analyzeDesk(result, draft, {
    snapshots: [], market: {
      markets: [{ ...pair, league }], observed_at: NOW, missing_hours: 0, saved: false, warning: null,
    },
  }, 'Exalted Orb', newDesk(), NOW)
  const direct = read('Standard')
  assert.equal(direct.median, 7860 / 11499)
  assert.equal(direct.logPayload?.amount, 0.68)
  assert.equal(direct.logPayload?.currency, 'Exalted Orb')
  const missing = read('Hardcore')
  assert.equal(missing.median, 1)
  assert.equal(missing.displayUnit, 'Alch')
  assert.equal(missing.logPayload, undefined)
})

test('matches constant-number, tagged, plural, multi-line, granted-skill, and polarity-flipped modifiers cleanly', () => {
  const ring = rare(
    'Rings',
    'Breach Ring',
    '3% increased Attack Speed per 10 Dexterity',
    '1 to 6 Added Attack Fire Damage per 25 Strength',
    '+25 to Spirit while you have at least 200 Dexterity',
    '15% chance to Intimidate Enemies for 4 seconds on Hit',
    '+2 metres to Dodge Roll distance',
    'Grants Skill: Level 14 Lightning Bolt (implicit)',
  )
  const ringStats = matchItemModifiers(ring)
  const asPerDex = ringStats.find(s => s.exactIds.includes('explicit.stat_889691035'))
  assert.equal(asPerDex?.rolled, 3)
  const addPerStr = ringStats.find(s => s.exactIds.includes('explicit.stat_4186798932'))
  assert.equal(addPerStr?.rolled, 3.5)
  assert.equal(addPerStr?.isDamageRange, true)
  const spiritAtDex = ringStats.find(s => s.exactIds.includes('explicit.stat_2694614739'))
  assert.equal(spiritAtDex?.rolled, 25)
  const intimidate = ringStats.find(s => s.exactIds.includes('explicit.stat_78985352'))
  assert.equal(intimidate?.rolled, 15)
  const dodge = ringStats.find(s => s.exactIds.includes('explicit.stat_258119672'))
  assert.equal(dodge?.rolled, 2)
  const granted = ringStats.find(s => s.pool === 'skill')
  assert.equal(granted?.rolled, 14)
  assert.deepEqual(collectUnmatchedModifiers(ring), [])

  const jewel = rare('Jewels', 'Sapphire', 'Recover 2% of maximum Mana on Kill')
  const jewelStat = matchItemModifiers(jewel)[0]
  assert.ok(jewelStat.exactIds.includes('explicit.stat_1604736568'))
  assert.equal(jewelStat.rolled, 2)

  const belt = rare('Belts', 'Rawhide Belt', '+1 Charm Slot', 'Has 2 Charm Slots')
  const beltStats = matchItemModifiers(belt)
  assert.ok(beltStats.some(s => s.exactIds.includes('explicit.stat_554899692') && s.rolled === 1))
  assert.ok(beltStats.some(s => s.exactIds.includes('explicit.stat_1416292992') && s.rolled === 2))

  const charm = rare('Charms', 'Thawing Charm', '25% increased Duration')
  assert.ok(matchItemModifiers(charm)[0].exactIds.includes('explicit.stat_2541588185'))
  const flask = rare('Life Flasks', 'Colossal Life Flask', '25% increased Duration')
  assert.ok(matchItemModifiers(flask)[0].exactIds.includes('explicit.stat_1256719186'))

  // Normal Ctrl+C multi-line Precursor Tablet (no { Modifier } header)
  const tablet = parseItem([
    'Item Class: Tablet',
    'Rarity: Magic',
    'Breach Precursor Tablet',
    'Precursor Tablet',
    '--------',
    'Adds Abysses to a Map (implicit)',
    '5 uses remaining (implicit)',
    '30% increased Gold found in this Area',
  ].join('\n'))
  const tabletDraft = buildPriceCheckDraft(tablet, 'Standard')
  assert.equal(tabletDraft.category, 'map.tablet')
  assert.equal(tabletDraft.matchBase, true)
  assert.ok(tabletDraft.stats.some(s => s.exactIds.includes('implicit.stat_2369421690') && s.rolled === 5))
  assert.deepEqual(tabletDraft.unmatchedModifiers, [])

  // Bidirectional polarity: reduced <-> increased
  const reducedAttr = rare('Body Armours', 'Silk Robe', '20% reduced Attribute Requirements')
  const attrReq = matchItemModifiers(reducedAttr)[0]
  assert.equal(attrReq.rolled, -20)
  assert.equal(attrReq.negated, true)
  assert.ok(attrReq.exactIds.includes('explicit.stat_3639275092'))
})

test('fixes stat labels, combined tiers, all-res/all-attr pseudo coverage, and Sceptre local Spirit', () => {
  const bow = rare(
    'Bows',
    'Gemini Bow',
    '+4 to Level of all Projectile Skills',
    'Gain 12% of Damage as Extra Cold Damage',
  )
  const bowStats = matchItemModifiers(bow)
  const proj = bowStats.find(s => s.rawText.includes('Projectile Skills'))!
  assert.doesNotMatch(proj.label, /to \+Lv/)
  assert.equal(proj.label, '+4 Lv Projectile Skills')
  const extraCold = bowStats.find(s => s.rawText.includes('Extra Cold'))!
  assert.doesNotMatch(extraCold.label, /Gain % of Gain %/)
  assert.equal(extraCold.label, 'Gain 12% of Dmg as Extra Cold')

  const boots = rare(
    'Boots',
    'Steeltoe Boots',
    '+8% to all Elemental Resistances (fractured)',
    '+22% to Fire Resistance',
    '+15 to all Attributes',
    '+12 to Strength',
  )
  const bootsDraft = buildPriceCheckDraft(boots, 'Standard')
  assert.equal(bootsDraft.stats.find(s => s.key === 'pseudo:ele-res')?.enabled, true)
  assert.equal(bootsDraft.stats.find(s => s.rawText.includes('all Elemental Resistances'))?.enabled, false)
  assert.equal(bootsDraft.stats.find(s => s.key === 'pseudo:attributes')?.enabled, false)
  assert.equal(bootsDraft.stats.find(s => s.rawText.includes('all Attributes'))?.enabled, false)
  const analysis = analyzePriceCheck(sampleResult([makeListing('x1', 10, 'exalted', new Date(NOW).toISOString())]), bootsDraft, null, 'Exalted Orb', NOW)
  assert.match(analysis.scopeNote ?? '', /Fractured bases can command a premium/)

  const sceptre = rare('Sceptres', 'Rattling Sceptre', 'Spirit: 145 (augmented)', '--------', '45% increased Spirit')
  const sceptreDraft = buildPriceCheckDraft(sceptre, 'Standard')
  assert.equal(sceptreDraft.properties.find(p => p.key === 'spirit')?.enabled, true)
  const spiritPct = sceptreDraft.stats.find(s => s.rawText === '45% increased Spirit')
  assert.equal(spiritPct?.isLocal, true)
  assert.equal(spiritPct?.enabled, false)
})

test('supports new relaxation actions, pseudo listing highlights, extra property deltas, and indexed exchange pairs', () => {
  const boots = rare(
    'Boots',
    'Steeltoe Boots',
    'Armour: 145',
    '--------',
    '30% increased Movement Speed',
    '+30% to Fire Resistance',
    '+30% to Cold Resistance',
  )
  let draft = buildPriceCheckDraft(boots, 'Standard')
  draft = { ...draft, currency: 'exalted', priceMin: 5, priceMax: 20, corrupted: 'no' }
  draft = applyPriceCheckDraftControl(draft, boots, 'bulk', 'none')!.draft
  draft = updatePriceCheckCheckbox(draft, 'prop', 'ar', true)
  const emptyAnalysis = analyzePriceCheck(sampleResult([]), draft, null, 'Exalted Orb', NOW)
  assert.ok(emptyAnalysis.relaxations.some(r => r.kind === 'clear-price'))
  assert.ok(emptyAnalysis.relaxations.some(r => r.kind === 'drop-prop' && r.param === 'ar'))
  const minOnlyEmpty = analyzePriceCheck(sampleResult([]), { ...draft, boundMode: 'min-only' }, null, 'Exalted Orb', NOW)
  assert.ok(minOnlyEmpty.relaxations.some(r => r.kind === 'any-corrupted'))

  const clearedPrice = applyPriceCheckDraftControl(draft, boots, 'relax', 'clear-price')!
  assert.equal(clearedPrice.shouldSearch, true)
  assert.equal(clearedPrice.draft.currency, '')
  assert.equal(clearedPrice.draft.priceMin, undefined)

  const droppedProp = applyPriceCheckDraftControl(draft, boots, 'relax', 'drop-prop:ar')!
  assert.equal(droppedProp.shouldSearch, true)
  assert.equal(droppedProp.draft.properties.find(p => p.key === 'ar')?.enabled, false)

  const anyCorr = applyPriceCheckDraftControl(draft, boots, 'relax', 'any-corrupted')!
  assert.equal(anyCorr.shouldSearch, true)
  assert.equal(anyCorr.draft.corrupted, 'any')

  // Pseudo-enabled boots highlight listing Fire/Cold res and show extra deltas
  const fullDraft = buildPriceCheckDraft(boots, 'Standard')
  const listing: TradeListing = {
    ...makeListing('p1', 10, 'exalted', new Date(NOW).toISOString()),
    aps: 1.5,
    crit: 7.0,
    explicit_mods: ['+35% to Fire Resistance', '+20% to all Elemental Resistances'],
  }
  const html = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: fullDraft,
    result: sampleResult([listing]),
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    expandedListingId: 'p1',
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(html, /<li class="is-matched">\+35% to Fire Resistance<\/li>/)
  assert.match(html, /<li class="is-matched">\+20% to all Elemental Resistances<\/li>/)
  assert.match(html, /wb-pc-priceMin|Buyout in|desk-validation/)

  const bowItem = rare('Bows', 'Gemini Bow', 'Physical Damage: 100-200', 'Attacks per Second: 1.40', 'Critical Hit Chance: 6.50%', 'Sockets: S S')
  const bowDraft = buildPriceCheckDraft(bowItem, 'Standard')
  const deltas = propertyDeltas(bowDraft, listing)
  assert.equal(deltas.find(d => d.label === 'Attacks/sec')?.delta, 0.1)
  assert.equal(deltas.find(d => d.label === 'Base Crit')?.delta, 0.5)
  assert.equal(deltas.find(d => d.label === 'Rune Sockets')?.delta, 0)

  // Indexed pair history matches raw pairHistory and respects snapshot replacement
  const hour = Math.floor(NOW / 3600000) * 3600 - 3600
  const market = {
    markets: [
      { hour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 10, to_volume: 1500 },
      { hour: hour - 3600, league: 'Standard', from: 'CurrencyAddModToRare', to: 'CurrencyModValues', from_volume: 1400, to_volume: 10 },
    ],
    observed_at: NOW,
    missing_hours: 0,
    saved: false,
    warning: null,
  }
  assert.deepEqual(
    indexedPairHistory(market, 'Standard', 'CurrencyModValues', 'CurrencyAddModToRare'),
    pairHistory(market.markets, 'Standard', 'CurrencyModValues', 'CurrencyAddModToRare'),
  )
  const val = lookupCurrencyValuation('Divine Orb', market, [], 'Standard')
  assert.equal(val.rates['Exalted Orb'], 150)
})

test('Round 2 fixes: short labels, an additional, discrete %, tablet base/uses, Waystone map_filters, dedup, Unique Key rolls, and buyout count', () => {
  // 1. shortStatLabel plural Resistances -> Res (no "Ress")
  const allResRing = rare('Rings', 'Ruby Ring', '+14% to all Elemental Resistances')
  const allResMatch = matchItemModifiers(allResRing).find(s => !s.isPseudo)
  assert.ok(allResMatch)
  assert.ok(!allResMatch.label.includes('Ress'), `Unexpected pluralization in label: ${allResMatch.label}`)
  assert.match(allResMatch.label, /\bRes\b/)

  // 2. "an additional" fallback matches singular # additional templates while preserving literal templates
  const geminiBow = rare(
    'Bows',
    'Gemini Bow',
    '{ Implicit Modifier }\nBow Attacks fire an additional Arrow (implicit)',
    '{ Explicit Modifier }\n10% chance to create an additional Remnant',
  )
  const bowStats = matchItemModifiers(geminiBow)
  const addArrow = bowStats.find(s => /Bow Attacks fire/i.test(s.rawText))
  assert.ok(addArrow, 'expected Bow Attacks fire an additional Arrow to match')
  assert.equal(addArrow.rolled, 1)
  assert.equal(addArrow.statCategory, 'discrete')
  assert.ok(addArrow.ids.some(id => id.endsWith('stat_3885405204')))
  const addRemnant = bowStats.find(s => /additional Remnant/i.test(s.rawText))
  assert.ok(addRemnant, 'expected literal "an additional Remnant" template to remain intact')
  assert.equal(addRemnant.rolled, 10)
  assert.equal(collectUnmatchedModifiers(geminiBow).length, 0)

  // 3. Discrete 1%..4% integer percentages use exact tight/fair bounds instead of +/-2%
  const jewel = rare('Jewels', 'Sapphire', 'Recover 2% of maximum Mana on Kill')
  const manaOnKill = matchItemModifiers(jewel).find(s => !s.isPseudo)
  assert.ok(manaOnKill)
  assert.equal(manaOnKill.statCategory, 'discrete')
  assert.deepEqual(computeSmartBounds({ rolled: 2, tolerance: 'fair', statCategory: 'discrete' }), { min: 2, max: 2 })
  assert.deepEqual(computeSmartBounds({ rolled: 2, tolerance: 'wide', statCategory: 'discrete' }), { min: 1 })
  const maxFireRing = rare('Rings', 'Ruby Ring', '+3% to Maximum Fire Resistance')
  const maxFire = matchItemModifiers(maxFireRing).find(s => !s.isPseudo)
  assert.equal(maxFire?.statCategory, 'discrete')

  // 4. Magic Precursor Tablet extracts official base and maps uses remaining to verified optional pseudo
  const magicTablet = parseItem([
    'Item Class: Precursor Tablets',
    'Rarity: Magic',
    'Bountiful Breach Precursor Tablet of the Abyss',
    '--------',
    'Item Level: 80',
    '--------',
    '10 uses remaining',
    '22% increased Quantity of Items found in your Maps',
  ].join('\n'))
  const tabletDraft = buildPriceCheckDraft(magicTablet, 'Standard')
  assert.equal(tabletDraft.itemBase, 'Breach Precursor Tablet')
  assert.equal(tabletDraft.matchBase, true)
  const usesPseudo = tabletDraft.stats.find(s => s.key === 'pseudo:uses-remaining')
  assert.ok(usesPseudo)
  assert.equal(usesPseudo.rolled, 10)
  assert.equal(usesPseudo.enabled, true)
  assert.equal(usesPseudo.min, 10)
  assert.equal(usesPseudo.max, undefined)
  assert.ok(!tabletDraft.unmatchedModifiers.some(u => /uses remaining/i.test(u)))

  // 5. Waystone header properties do not pollute unmatched modifiers and expose map_iir / map_revives
  const juicedMap = parseItem([
    'Item Class: Waystones',
    'Rarity: Rare',
    'Blighted Reach',
    'Waystone (Tier 15)',
    '--------',
    'Waystone Tier: 15',
    'Revives Available: 2',
    'Monster Pack Size: +32% (augmented)',
    'Item Rarity: +85% (augmented)',
    'Waystone Drop Chance: +240% (augmented)',
    '--------',
    '60% increased Rarity of Items found in Map',
  ].join('\n'))
  let mapDraft = buildPriceCheckDraft(juicedMap, 'Standard')
  assert.equal(mapDraft.unmatchedModifiers.length, 0)
  const mapIirProp = mapDraft.properties.find(p => p.key === 'map_iir')
  const mapRevivesProp = mapDraft.properties.find(p => p.key === 'map_revives')
  assert.equal(mapIirProp?.rolled, 85)
  assert.equal(mapIirProp?.enabled, false)
  assert.equal(mapRevivesProp?.rolled, 2)
  assert.equal(mapRevivesProp?.enabled, false)
  mapDraft = updatePriceCheckCheckbox(mapDraft, 'prop', 'map_iir', true)
  mapDraft = updatePriceCheckCheckbox(mapDraft, 'prop', 'map_revives', true)
  const compiledMap = compilePriceCheckQuery(mapDraft)
  const mf = (compiledMap.payload.query as { filters?: { map_filters?: { filters?: Record<string, unknown> } } }).filters?.map_filters?.filters
  assert.ok(mf?.map_iir)
  assert.ok(mf?.map_revives)

  // 6. Solar Amulet same-family implicit + explicit Spirit stays optional
  const solarAmulet = rare(
    'Amulets',
    'Solar Amulet',
    '{ Implicit Modifier }\n+15 to Spirit (implicit)',
    '{ Explicit Modifier }\n+48 to Spirit',
  )
  const solarDraft = buildPriceCheckDraft(solarAmulet, 'Standard')
  const spiritEnabled = solarDraft.stats.filter(s => s.enabled && /\bSpirit\b/.test(s.label))
  assert.equal(spiritEnabled.length, 0)
  assert.ok(solarDraft.stats.some(s => /\bSpirit\b/.test(s.label) && s.rolled === 48))

  // 7. Unique Key rolls preset & roll quality highlight classes (is-roll-high / is-roll-max)
  const ingenuity = parseItem([
    'Item Class: Belts',
    'Rarity: Unique',
    'Ingenuity',
    'Utility Belt',
    '--------',
    'Item Level: 84',
    '--------',
    '78(40-80)% increased Bonuses gained from Equipped Rings',
    '-20(-20--10)% reduced Charm Charges gained',
    '+2(1-2) Charm Slots',
  ].join('\n'))
  const uniqDraft = buildPriceCheckDraft(ingenuity, 'Standard')
  assert.deepEqual(uniqDraft.stats.filter(s => s.enabled).map(s => s.rolled), [78])
  assert.ok(statGroups(compilePriceCheckQuery(uniqDraft).payload).flatMap(group => group.filters)
    .some(filter => filter.id === 'explicit.stat_2793222406'))
  const keyRolls = applyPriceCheckDraftControl(uniqDraft, ingenuity, 'bulk', 'key-rolls')
  assert.ok(keyRolls)
  assert.ok(keyRolls.draft.stats.filter(s => s.enabled).length >= 2)
  assert.ok(keyRolls.draft.stats.some(s => s.enabled && s.rolled === 78))

  // 8. Total Mana + Empty Affix pseudos & independent drawer highlights + buyout count
  const casterRing = parseItem([
    'Item Class: Rings',
    'Rarity: Rare',
    'Dream Coil',
    'Sapphire Ring',
    '--------',
    'Item Level: 82',
    '--------',
    '{ Prefix Modifier "of the Wizard" (Tier: 2) }',
    '+90 to maximum Mana',
    '{ Prefix Modifier "Stalwart" (Tier: 3) }',
    '+60 to maximum Life',
    '{ Suffix Modifier "of the Genius" (Tier: 2) }',
    '+30 to Intelligence',
    '{ Suffix Modifier "of the Titan" (Tier: 3) }',
    '+25 to Strength',
  ].join('\n'))
  let casterDraft = buildPriceCheckDraft(casterRing, 'Standard')
  const totalMana = casterDraft.stats.find(s => s.key === 'pseudo:total-mana')
  const emptyAffix = casterDraft.stats.find(s => s.key === 'pseudo:empty-affix')
  assert.equal(totalMana?.rolled, 150)
  assert.equal(emptyAffix?.rolled, 2)
  assert.equal(casterDraft.stats.find(s => s.key === 'pseudo:total-life')?.enabled, true)
  const flatLife = casterDraft.stats.find(s => /maximum Life/i.test(s.rawText))!
  casterDraft = updatePriceCheckCheckbox(casterDraft, 'stat', flatLife.key, true)
  casterDraft = updatePriceCheckCheckbox(casterDraft, 'stat', 'pseudo:total-mana', true)
  const drawerHtml = renderListingModsDrawer({
    ...makeListing('m1', 5, 'divine', new Date(NOW).toISOString()),
    explicit_mods: ['+70 to maximum Life', '+80 to maximum Mana', '+28 to Intelligence'],
  }, 'wb-pc', casterDraft)
  assert.match(drawerHtml, /<li class="is-matched">\+70 to maximum Life <b class="pc-mod-delta is-up"[^>]*>\+10<\/b><\/li>/)
  assert.match(drawerHtml, /<li class="is-matched">\+80 to maximum Mana<\/li>/)
  assert.match(drawerHtml, /<li class="is-matched">\+28 to Intelligence<\/li>/)

  const panelHtml = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: keyRolls.draft,
    result: sampleResult([
      { ...makeListing('b1', 10, 'divine', new Date(NOW).toISOString(), true), map_tier: 15, map_iir: 110, map_revives: 3 },
      makeListing('b2', 12, 'divine', new Date(NOW).toISOString(), false),
    ]),
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Divine Orb',
  })
  assert.match(panelHtml, /is-roll-high/)
  assert.match(panelHtml, /is-roll-max/)
  assert.match(panelHtml, /ov-pc-bulk:key-rolls/)
  assert.match(panelHtml, /1 buyout/)
  assert.match(panelHtml, /\+110% IIR · 3 rev/)
})

test('Round 3 fixes: Flask/Charm headers & bases, Relic priority, Waystone aliases, no-op Widen guard, rate metadata, and Workbench desk parity', () => {
  // 1. Flask and Charm header lines do not leak into unmatchedModifiers and magic bases infer accurately
  const lifeFlask = parseItem([
    'Item Class: Life Flasks',
    'Rarity: Magic',
    'Colossal Ultimate Life Flask of the Brewer',
    '--------',
    'Recovers 920 Life over 3 Seconds',
    'Consumes 10 of 75 Charges on use',
    'Currently has 75 Charges',
    '--------',
    'Item Level: 78',
    '--------',
    '55% increased Amount Recovered',
    'Gains 0.25 Charges per Second',
  ].join('\n'))
  const flaskDraft = buildPriceCheckDraft(lifeFlask, 'Standard')
  assert.equal(flaskDraft.itemBase, 'Ultimate Life Flask')
  assert.equal(flaskDraft.matchBase, true)
  assert.equal(flaskDraft.unmatchedModifiers.length, 0)
  assert.equal(flaskDraft.stats.filter(s => s.enabled).length, 2)

  const goldenCharm = parseItem([
    'Item Class: Charms',
    'Rarity: Magic',
    'Abundant Golden Charm of the Chemist',
    '--------',
    'Lasts 4.00 Seconds',
    'Consumes 40 of 80 Charges on use',
    'Currently has 80 Charges',
    '20% increased Rarity of Items found (implicit)',
    '--------',
    'Item Level: 80',
    '--------',
    '25% increased Duration',
    '20% reduced Charges per use',
  ].join('\n'))
  const charmDraft = buildPriceCheckDraft(goldenCharm, 'Standard')
  assert.equal(charmDraft.itemBase, 'Golden Charm')
  assert.equal(charmDraft.matchBase, true)
  assert.equal(charmDraft.unmatchedModifiers.length, 0)
  assert.equal(charmDraft.stats.filter(s => s.enabled).length, 2)

  // 2. Magic Seal Relic infers base and prioritizes Bosses take / Relic Quantity mods
  const relic = parseItem([
    'Item Class: Relics',
    'Rarity: Magic',
    'Radiant Seal Relic of the Scholar',
    '--------',
    'Item Level: 80',
    '--------',
    'Bosses take 14% increased Damage',
    '15% increased Quantity of Relics dropped by Monsters',
  ].join('\n'))
  const relicDraft = buildPriceCheckDraft(relic, 'Standard')
  assert.equal(relicDraft.itemBase, 'Seal Relic')
  assert.equal(relicDraft.matchBase, true)
  assert.equal((compilePriceCheckQuery(relicDraft).payload.query as { type: string }).type, 'Seal Relic')
  assert.equal(relicDraft.stats.filter(s => s.enabled).length, 2)

  // 3. Waystone wording aliases match real 1.0 lines cleanly
  const waystone = parseItem([
    'Item Class: Waystones',
    'Rarity: Rare',
    'Blighted Reach',
    'Waystone (Tier 15)',
    '--------',
    'Waystone Tier: 15',
    '--------',
    'Players are 40% Delirious (enchant)',
    '--------',
    'Area has 20% increased Pack Size',
    '65% increased Rarity of Items found in this Area',
  ].join('\n'))
  const mapDraft = buildPriceCheckDraft(waystone, 'Standard')
  assert.equal(mapDraft.unmatchedModifiers.length, 0)
  assert.ok(mapDraft.stats.some(s => /Delirious/i.test(s.label) && s.rolled === 40))
  assert.ok(mapDraft.stats.some(s => /Pack Size/i.test(s.label) && s.rolled === 20))
  assert.ok(mapDraft.stats.some(s => /Item Rarity/i.test(s.label) && s.rolled === 65))

  // 4. Clean Uniques / level-only Gems skip no-op Widen relaxation suggestion
  const headhunter = parseItem([
    'Item Class: Belts',
    'Rarity: Unique',
    'Headhunter',
    'Heavy Belt',
    '--------',
    '+45(40-50) to Strength',
  ].join('\n'))
  const uniqRelax = buildRelaxationSuggestions(buildPriceCheckDraft(headhunter, 'Standard'), 0)
  assert.ok(!uniqRelax.some(r => r.kind === 'widen'))
  assert.ok(uniqRelax.some(r => r.kind === 'any-corrupted'))
  assert.ok(uniqRelax.some(r => r.kind === 'status-any'))

  // 5. Secondary note conversion populates conversionSource & conversionObservedAt
  const divAnalysis = analyzePriceCheck(
    {
      ...sampleResult([
        makeListing('d1', 2, 'divine', new Date(NOW).toISOString()),
        makeListing('d2', 3, 'divine', new Date(NOW).toISOString()),
      ]),
      league: 'Forbidden Rites',
    },
    buildPriceCheckDraft(headhunter, 'Forbidden Rites'),
    marketBundle(),
    'Exalted Orb',
    NOW,
  )
  assert.equal(divAnalysis.displayCurrency, 'Divine Orb')
  assert.match(divAnalysis.secondaryNote ?? '', /Ex/)
  assert.equal(divAnalysis.conversionSource, 'poe.ninja')
  assert.ok(divAnalysis.conversionObservedAt)

  // 6. Workbench full mode renders desk controls, pin comparison, exclusion, and link copy action
  const fullHtml = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: relicDraft,
    desk: {
      ...newDesk(),
      sample: 'instant',
      order: 'price',
      excluded: ['w2'],
      pin: { draft: relicDraft, median: 100, currency: 'Exalted Orb', unit: 'Ex', count: 2, at: NOW - 60_000 },
    },
    result: sampleResult([
      makeListing('w1', 120, 'exalted', new Date(NOW).toISOString(), true),
      makeListing('w2', 90, 'exalted', new Date(NOW).toISOString(), true),
      makeListing('w3', 80, 'exalted', new Date(NOW).toISOString(), false),
    ]),
    leagues: [],
    loading: false,
    dirty: true,
    filtersOpen: true,
    expandedListingId: 'w1',
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(fullHtml, /wb-pc-sample:instant/)
  assert.match(fullHtml, /wb-pc-sort:price/)
  assert.match(fullHtml, /wb-pc-unit:div/)
  assert.match(fullHtml, /wb-pc-low/)
  assert.match(fullHtml, /wb-pc-revert/)
  assert.match(fullHtml, /wb-pc-restore/)
  assert.match(fullHtml, /wb-pc-unpin/)
  assert.match(fullHtml, /wb-pc-undo-hide/)
  assert.match(fullHtml, /wb-pc-exclude:w1/)
  assert.match(fullHtml, /wb-pc-link/)
})

test('Round 4 fixes: seller dominance warning, listing origin/anoint badges, full-mode Base/At-least, and Smart Trade consistency', () => {
  // 1. One seller dominating >=3 and >=40% of comparable listings triggers sellerWarning in both modes
  const helmet = rare('Helmets', 'Expert Feathered Tiara', '+85 to maximum Life')
  const helmDraft = buildPriceCheckDraft(helmet, 'Standard')
  const freshIso = new Date().toISOString()
  const dominatedResult = sampleResult([
    { ...makeListing('s1', 20, 'exalted', freshIso), account: 'BulkFlipper#1', fractured_mods: ['+35% to Fire Resistance'] },
    { ...makeListing('s2', 21, 'exalted', freshIso), account: 'bulkflipper#1', desecrated_mods: ['+25% to Chaos Resistance'] },
    { ...makeListing('s3', 22, 'exalted', freshIso), account: 'BulkFlipper#1', enchant_mods: ['Allocates Wild Storm'] },
    { ...makeListing('s4', 25, 'exalted', freshIso), account: 'OtherPlayer#2' },
    { ...makeListing('s5', 26, 'exalted', freshIso), account: 'ThirdPlayer#3' },
  ])
  const dominatedAnalysis = analyzePriceCheck(dominatedResult, helmDraft, null, 'Exalted Orb', Date.now())
  assert.equal(dominatedAnalysis.sellerWarning, 'One seller accounts for 3 of 5 comparable listings.')

  const distinctResult = sampleResult([
    { ...makeListing('d1', 20, 'exalted', new Date(NOW).toISOString()), account: 'PlayerOne#1' },
    { ...makeListing('d2', 21, 'exalted', new Date(NOW).toISOString()), account: 'PlayerTwo#2' },
    { ...makeListing('d3', 22, 'exalted', new Date(NOW).toISOString()), account: 'PlayerThree#3' },
    { ...makeListing('d4', 25, 'exalted', new Date(NOW).toISOString()), account: 'PlayerFour#4' },
  ])
  assert.equal(analyzePriceCheck(distinctResult, helmDraft, null, 'Exalted Orb', NOW).sellerWarning, undefined)

  // 2. Compact and full modes display sellerWarning, origin/anoint tags, and Workbench Base/At-least pills
  const compactHtml = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: helmDraft,
    result: dominatedResult,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(compactHtml, /Seller concentration/)
  assert.match(compactHtml, /Fractured/)
  assert.match(compactHtml, /Desecrated/)
  assert.match(compactHtml, /Allocates Wild Storm/)

  const fullHtml = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: helmDraft,
    result: dominatedResult,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(fullHtml, /One seller accounts for 3 of 5 comparable listings/)
  assert.match(fullHtml, /wb-pc-bulk:base/)
  assert.match(fullHtml, /wb-pc-bulk:at-least/)

  // 3. extractTradeCandidates infers Magic bases and deduplicates same-family defaults while keeping both selectable
  const magicCharm = parseItem([
    'Item Class: Charms',
    'Rarity: Magic',
    'Abundant Golden Charm of the Chemist',
    '--------',
    '25% increased Duration',
  ].join('\n'))
  assert.equal(extractTradeCandidates(magicCharm).base, 'Golden Charm')

  const solarAmulet = rare(
    'Amulets',
    'Solar Amulet',
    '{ Implicit Modifier }\n+15 to Spirit (implicit)',
    '{ Explicit Modifier }\n+48 to Spirit',
  )
  const smartSolar = extractTradeCandidates(solarAmulet)
  const spiritCandidates = smartSolar.stats.filter(s => /Spirit/i.test(s.label))
  assert.equal(spiritCandidates.length, 2)
  assert.equal(spiritCandidates.filter(s => s.defaultCandidate).length, 1)
  assert.equal(spiritCandidates.find(s => s.defaultCandidate)?.value.min, 41)
})

test('Round 5 fixes: Barya/Ultimatum/Logbook Area Level, chase Unique Jewel Key rolls, and stable Workbench actions', () => {
  // 1. Djinn Barya, Inscribed Ultimatum, and Expedition Logbook auto-enable Area Level (misc_filters.area_level) and Exact Base
  const barya = parseItem([
    'Item Class: Trial Coins',
    'Rarity: Currency',
    'Djinn Barya',
    '--------',
    'Area Level: 80',
    'Number of Trials: 4',
    '--------',
    'Item Level: 80',
  ].join('\n'))
  const baryaDraft = buildPriceCheckDraft(barya, 'Standard')
  assert.equal(baryaDraft.matchBase, true)
  assert.equal(baryaDraft.properties.filter(p => p.key === 'area_level').length, 1)
  const baryaLvl = baryaDraft.properties.find(p => p.key === 'area_level')
  assert.equal(baryaLvl?.label, 'Area Level')
  assert.equal(baryaLvl?.rolled, 80)
  assert.equal(baryaLvl?.enabled, true)

  const ultimatum = parseItem([
    'Item Class: Inscribed Ultimatum',
    'Rarity: Currency',
    'Inscribed Ultimatum',
    '--------',
    'Area Level: 80',
    'Number of Trials: 10',
  ].join('\n'))
  const ultDraft = buildPriceCheckDraft(ultimatum, 'Standard')
  assert.equal(ultDraft.matchBase, true)
  assert.equal(ultDraft.properties.find(p => p.key === 'area_level')?.enabled, true)
  assert.ok(!ultDraft.unmatchedModifiers.some(u => /Area Level/i.test(u)))

  const logbook = parseItem([
    'Item Class: Expedition Logbooks',
    'Rarity: Rare',
    'Lost Chronicle',
    'Expedition Logbook',
    '--------',
    'Area Level: 80',
    '--------',
    'Item Level: 80',
    '--------',
    '25% increased Quantity of Artifacts dropped by Monsters',
  ].join('\n'))
  const logDraft = buildPriceCheckDraft(logbook, 'Standard')
  assert.equal(logDraft.matchBase, true)
  assert.equal(logDraft.properties.filter(p => p.key === 'area_level').length, 1)
  assert.equal(logDraft.properties[0].enabled, true)
  assert.equal(logDraft.unmatchedModifiers.length, 0)

  // 2. Chase Unique Jewels (Megalomaniac / From Nothing) expose Key rolls and select their Allocates / Radius mods
  const megalomaniac = parseItem([
    'Item Class: Jewels',
    'Rarity: Unique',
    'Megalomaniac',
    'Diamond',
    '--------',
    'Allocates Acceleration',
    'Allocates Jack of all Trades',
  ].join('\n'))
  const megaDraft = buildPriceCheckDraft(megalomaniac, 'Standard')
  const megaHtml = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: megaDraft,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Divine Orb',
  })
  assert.match(megaHtml, /ov-pc-bulk:key-rolls/)
  const megaPicked = applyPriceCheckDraftControl(megaDraft, megalomaniac, 'bulk', 'key-rolls')
  assert.ok(megaPicked)
  assert.equal(megaPicked.draft.stats.filter(s => s.enabled).length, 2)

  const fromNothing = parseItem([
    'Item Class: Jewels',
    'Rarity: Unique',
    'From Nothing',
    'Diamond',
    '--------',
    'Passives in Radius of Chaos Inoculation can be Allocated',
    'without being connected to your tree',
  ].join('\n'))
  const fnDraft = buildPriceCheckDraft(fromNothing, 'Standard')
  const fnPicked = applyPriceCheckDraftControl(fnDraft, fromNothing, 'bulk', 'key-rolls')
  assert.ok(fnPicked)
  assert.equal(fnPicked.draft.stats.filter(s => s.enabled).length, 1)

  // 3. Workbench keeps Undo edits in place but disabled when the filters are clean
  const cleanFull = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: baryaDraft,
    result: sampleResult([makeListing('b1', 5, 'exalted', new Date().toISOString())]),
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.doesNotMatch(cleanFull, /Previous search|filters changed/i)
  assert.match(cleanFull, /data-action="wb-pc-revert"[^>]* disabled>Undo edits</)
})

test('Round 6 fixes: constant-number pool precedence, inline listing roll deltas, and stackable currency totals', () => {
  // 1. Constant-number Trade2 templates beat `#` templates from other pools when matching explicit mods
  const armourLightningExplicit = rare('Body Armours', 'Expert Plate', '+100% of Armour also applies to Lightning Damage')
  const explicitMatch = matchItemModifiers(armourLightningExplicit).find(s => !s.isPseudo)
  assert.ok(explicitMatch)
  assert.equal(explicitMatch.pool, 'explicit')
  assert.ok(explicitMatch.ids.includes('explicit.stat_2134207902'))

  const armourLightningRune = rare('Body Armours', 'Expert Plate', '+100% of Armour also applies to Lightning Damage (rune)')
  const runeMatch = matchItemModifiers(armourLightningRune).find(s => !s.isPseudo)
  assert.ok(runeMatch)
  assert.equal(runeMatch.pool, 'rune')
  assert.ok(runeMatch.ids.includes('rune.stat_2200571612'))

  const vampExplicit = rare('Claws', 'Expert Claw', 'Your Strikes are Vampirically Boosted once every 6 seconds')
  assert.ok(matchItemModifiers(vampExplicit).some(s => s.pool === 'explicit' && s.ids.includes('explicit.stat_2957328852')))
  const vampImplicit = rare('Claws', 'Expert Claw', 'Your Strikes are Vampirically Boosted once every 6 seconds (implicit)')
  assert.ok(matchItemModifiers(vampImplicit).some(s => s.pool === 'implicit' && s.ids.includes('implicit.stat_3950762415')))

  // 2. Inline listing mod delta badges show +/- roll differences, midpoint range deltas, and skip 0 / multi-number / pseudo
  const glove = rare(
    'Gloves',
    'Expert Gauze Wraps',
    '+30% to Fire Resistance',
    'Adds 10 to 20 Fire Damage to Attacks',
    '3% increased Attack Speed per 25 Dexterity',
  )
  let gloveDraft = buildPriceCheckDraft(glove, 'Standard')
  gloveDraft = applyPriceCheckDraftControl(gloveDraft, glove, 'bulk', 'all')!.draft
  const drawer = renderListingModsDrawer({
    ...makeListing('d1', 15, 'exalted', new Date().toISOString()),
    explicit_mods: [
      '+35% to Fire Resistance',
      'Adds 12 to 22 Fire Damage to Attacks',
      '4% increased Attack Speed per 25 Dexterity',
    ],
  }, 'ov-pc', gloveDraft)
  assert.match(drawer, /\+35% to Fire Resistance <b class="pc-mod-delta is-up"[^>]*>\+5%<\/b>/)
  assert.match(drawer, /Adds 12 to 22 Fire Damage to Attacks <b class="pc-mod-delta is-up"[^>]*>\+2<\/b>/)
  assert.doesNotMatch(drawer, /per 25 Dexterity <b class="pc-mod-delta/)

  const exactDrawer = renderListingModsDrawer({
    ...makeListing('d2', 15, 'exalted', new Date().toISOString()),
    explicit_mods: ['+30% to Fire Resistance'],
  }, 'ov-pc', gloveDraft)
  assert.match(exactDrawer, /<li class="is-matched">\+30% to Fire Resistance<\/li>/)

  // 3. Stackable currency copies keep per-unit median/copy and display stack total in both modes
  const stackedEssence = parseItem([
    'Item Class: Stackable Currency',
    'Rarity: Currency',
    'Greater Essence of Haste',
    '--------',
    'Stack Size: 15/20',
  ].join('\n'))
  const stackDraft = buildPriceCheckDraft(stackedEssence, 'Standard')
  assert.equal(stackDraft.stackSize, 15)
  const unitResult = sampleResult([
    makeListing('c1', 4, 'exalted', new Date().toISOString()),
    makeListing('c2', 4, 'exalted', new Date().toISOString()),
  ])
  const stackCompact = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: stackDraft,
    result: unitResult,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(stackCompact, /15× stack ≈ 60 <span class="money-unit" role="img" title="Exalted Orb"/)

  const stackFull = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: stackDraft,
    result: unitResult,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(stackFull, /15× stack ≈ 60 <span class="money-unit" role="img" title="Exalted Orb"/)
})

test('Round 7 fixes: Area Level base preset, buyout formatting, plural Res labels, high-outlier histogram split, and stacked copyText', () => {
  // 1. bulk:base on Djinn Barya keeps Area Level enabled while disabling other stats
  const barya = parseItem([
    'Item Class: Trial Coins',
    'Rarity: Currency',
    'Djinn Barya',
    '--------',
    'Area Level: 80',
    'Number of Trials: 4',
  ].join('\n'))
  const baryaBase = applyPriceCheckDraftControl(buildPriceCheckDraft(barya, 'Standard'), barya, 'bulk', 'base')
  assert.ok(baryaBase)
  assert.equal(baryaBase.draft.matchBase, true)
  const baryaAreaProp = baryaBase.draft.properties.find(p => p.label === 'Area Level')
  assert.equal(baryaAreaProp?.enabled, true)
  assert.ok(baryaBase.draft.stats.every(s => !s.enabled))

  // 2. compilePriceCheckQuery formats buyout bounds cleanly
  const baseHelm = rare('Helmets', 'Expert Feathered Tiara', '+35% to all Elemental Resistances')
  const baseDraft = buildPriceCheckDraft(baseHelm, 'Standard')
  assert.match(compilePriceCheckQuery({ ...baseDraft, currency: 'exalted', priceMax: 10 }).summary, /^Buyout ≤10 exalted$/m)
  assert.match(compilePriceCheckQuery({ ...baseDraft, currency: 'divine', priceMin: 5 }).summary, /^Buyout ≥5 divine$/m)
  assert.match(compilePriceCheckQuery({ ...baseDraft, currency: 'exalted', priceMin: 20, priceMax: 5 }).summary, /^Buyout 5 – 20 exalted$/m)
  assert.match(compilePriceCheckQuery({ ...baseDraft, currency: 'chaos' }).summary, /^Buyout in chaos$/m)

  // 3. Compact Active Search pills shorten plural Resistances and buyouts cleanly; deskIntro normalizes inverted bounds and lists Buyout
  const allStatsDraft = applyPriceCheckDraftControl(baseDraft, baseHelm, 'bulk', 'all')!.draft
  const compactFiltered = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: { ...allStatsDraft, currency: 'exalted', priceMax: 10 },
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(compactFiltered, /≤10 <span class="money-unit" role="img" title="Exalted Orb"/)
  assert.match(compactFiltered, /all Elemental Res/)

  const swappedDraft = {
    ...baseDraft,
    currency: 'divine' as const,
    priceMin: 20,
    priceMax: 5,
    stats: baseDraft.stats.map((s, i) => (i === 0 ? { ...s, enabled: true, min: 40, max: 25 } : s)),
  }
  const compactSwapped = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: swappedDraft,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Divine Orb',
  })
  assert.match(compactSwapped, /5–20 <span class="money-unit" role="img" title="Divine Orb"/)
  const introHtml = deskIntro({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: swappedDraft,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Divine Orb',
  })
  assert.match(introHtml, /<span>Buyout<\/span><b>5–20 <span class="money-unit" role="img" title="Divine Orb"/)
  assert.match(introHtml, /25–40%/)

  // 5. buildBuckets splits high tail outliers instead of squashing core listings into one giant bin
  const skewedListings = [
    makeListing('k1', 10, 'exalted', new Date(NOW).toISOString()),
    makeListing('k2', 10, 'exalted', new Date(NOW).toISOString()),
    makeListing('k3', 11, 'exalted', new Date(NOW).toISOString()),
    makeListing('k4', 12, 'exalted', new Date(NOW).toISOString()),
    makeListing('k5', 12, 'exalted', new Date(NOW).toISOString()),
    makeListing('k6', 13, 'exalted', new Date(NOW).toISOString()),
    makeListing('k7', 14, 'exalted', new Date(NOW).toISOString()),
    makeListing('k8', 15, 'exalted', new Date(NOW).toISOString()),
    makeListing('k9', 15, 'exalted', new Date(NOW).toISOString()),
    makeListing('k10', 250, 'exalted', new Date(NOW).toISOString()),
  ]
  const skewedAnalysis = analyzePriceCheck(sampleResult(skewedListings), baseDraft, null, 'Exalted Orb', NOW)
  assert.equal(skewedAnalysis.median, 12.5)
  assert.equal(skewedAnalysis.low, 11.25)
  assert.equal(skewedAnalysis.high, 14.75)
  assert.ok(skewedAnalysis.buckets.length >= 3)
  assert.ok(skewedAnalysis.buckets.some(b => b.label === '250 Ex' && b.count === 1))
  assert.ok(skewedAnalysis.buckets.filter(b => b.label !== '250 Ex').length >= 2)

  // 6. copyText includes stack total for stackSize > 1 and omits it for single items
  const singleAnalysis = analyzePriceCheck(sampleResult([
    makeListing('s1', 4, 'exalted', new Date(NOW).toISOString()),
    makeListing('s2', 4, 'exalted', new Date(NOW).toISOString()),
  ]), baseDraft, null, 'Exalted Orb', NOW)
  assert.doesNotMatch(singleAnalysis.copyText ?? '', /× stack/)

  const stackedCurrency = parseItem([
    'Item Class: Stackable Currency',
    'Rarity: Currency',
    'Greater Essence of Haste',
    '--------',
    'Stack Size: 15/20',
  ].join('\n'))
  const stackedAnalysis = analyzePriceCheck(sampleResult([
    makeListing('sc1', 4, 'exalted', new Date(NOW).toISOString()),
    makeListing('sc2', 4, 'exalted', new Date(NOW).toISOString()),
  ]), buildPriceCheckDraft(stackedCurrency, 'Standard'), null, 'Exalted Orb', NOW)
  assert.match(stackedAnalysis.copyText ?? '', /15× stack ≈ 60 Ex/)
})

test('Round 8 fixes: clock-skew Last 24h, shield Block & weapon pDPS/eDPS, Mirrored/Unidentified/Sanctum/GrantedSkill drawer, and Workbench Active only', () => {
  // 1. Last 24h tolerates minor server clock skew (+2m) while still rejecting >5m future or >24h old timestamps
  const helmDraft = buildPriceCheckDraft(rare('Helmets', 'Expert Feathered Tiara', '+85 to maximum Life'), 'Standard')
  const skewedResult = {
    ...sampleResult([
      makeListing('skew-ok', 20, 'exalted', new Date(NOW + 2 * 60_000).toISOString()),
      makeListing('skew-old', 25, 'exalted', new Date(NOW - 25 * 3600_000).toISOString()),
      makeListing('skew-far', 30, 'exalted', new Date(NOW + 10 * 60_000).toISOString()),
    ]),
    fetched_at: NOW,
  }
  const dayOnly = analyzeDesk(skewedResult, helmDraft, null, 'Exalted Orb', { ...newDesk(), sample: 'day' }, NOW)
  assert.deepEqual(dayOnly.listings.map(r => r.raw.id), ['skew-ok'])

  // 2. Listing summary surfaces pDPS/eDPS breakdown, Shield Block %, bulk stack, Mirrored, Unidentified, and Split
  const weaponDraft = buildPriceCheckDraft(rare('Bows', 'Gemini Bow', 'Adds 20 to 40 Fire Damage'), 'Standard')
  const flagResult = sampleResult([
    {
      ...makeListing('w1', 50, 'exalted', new Date(NOW).toISOString(), false),
      price_type: '~price',
      dps: 412.6,
      pdps: 340.1,
      edps: 72.5,
      stack_size: 20,
      mirrored: true,
      unidentified: true,
      split: true,
      sanctum_mods: ['12% increased Maximum Honour'],
      mutated_mods: ['+20 to Strength'],
      granted_skills: ['Grants Skill: Level 18 Blink'],
    },
    {
      ...makeListing('s1', 35, 'exalted', new Date(NOW).toISOString()),
      dps: null,
      pdps: null,
      edps: null,
      block: 28,
      armour: 420,
    },
  ])
  const compactFlags = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: weaponDraft,
    result: flagResult,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: false,
    expandedListingId: 'w1',
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(compactFlags, /413 DPS \(340p\/73e\)/)
  assert.match(compactFlags, /×20/)
  assert.match(compactFlags, /28% Blk/)
  assert.match(compactFlags, /Unidentified · Mirrored · Split/)
  assert.match(compactFlags, /Granted Skill/)
  assert.match(compactFlags, /Grants Skill: Level 18 Blink/)
  assert.match(compactFlags, /Sanctum/)
  assert.match(compactFlags, /12% increased Maximum Honour/)
  assert.match(compactFlags, /Mutated/)
  assert.match(compactFlags, /\+20 to Strength/)
  assert.match(compactFlags, /Fixed price/)

  // 3. Workbench full mode exposes Active only toggle and adds only-active class when toggled on
  const fullActiveHtml = renderPriceCheckPanel({
    prefix: 'wb-pc',
    mode: 'full',
    draft: helmDraft,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    onlyActive: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(fullActiveHtml, /data-action="wb-pc-active" aria-pressed="true"/)
  assert.match(fullActiveHtml, /class="pc-filters-drawer only-active"/)
})

test('Round 9 fixes: Unique Rune Sockets, >20% Quality/Breach Ring, Granted Skill level bounds, Gem/0-socket deltas, and Sanctum/comma mod highlights', () => {
  // 1. Grants Skill: Level N classifies as skill_level (exact level in fair, N-1+ in wide, optional priority)
  const scep = rare('Sceptres', 'Rattling Sceptre', 'Spirit: 100', '--------', 'Grants Skill: Level 19 Skeletal Warrior Minion')
  const scepDraft = buildPriceCheckDraft(scep, 'Standard', 'fair')
  const skillStat = scepDraft.stats.find(s => /^Grants Skill:/i.test(s.rawText))
  assert.ok(skillStat)
  assert.equal(skillStat.statCategory, 'skill_level')
  assert.equal(skillStat.min, 19)
  assert.equal(skillStat.max, 19)
  assert.equal(skillStat.enabled, false)
  const wideScep = applyPriceCheckDraftControl(scepDraft, scep, 'tol', 'wide')!.draft
  const wideSkill = wideScep.stats.find(s => s.key === skillStat.key)
  assert.equal(wideSkill?.min, 18)
  assert.equal(wideSkill?.max, undefined)

  // 2. Corrupted 3S Unique Chest auto-enables Rune Sockets; clean 2S Unique Chest leaves it disabled
  const corruptedUnique = parseItem([
    'Item Class: Body Armours',
    'Rarity: Unique',
    'Morior Invictus',
    'Grand Regalia',
    '--------',
    'Sockets: S S S',
    '--------',
    'Corrupted',
  ].join('\n'))
  const corruptedDraft = buildPriceCheckDraft(corruptedUnique, 'Standard')
  const corrSockets = corruptedDraft.properties.find(p => p.key === 'rune_sockets')
  assert.equal(corrSockets?.enabled, true)
  assert.equal(corrSockets?.min, 3)

  const cleanUnique = parseItem([
    'Item Class: Body Armours',
    'Rarity: Unique',
    'Morior Invictus',
    'Grand Regalia',
    '--------',
    'Sockets: S S',
  ].join('\n'))
  const cleanDraft = buildPriceCheckDraft(cleanUnique, 'Standard')
  assert.equal(cleanDraft.properties.find(p => p.key === 'rune_sockets')?.enabled, false)

  // 3. 50% catalyst Breach Ring auto-enables Quality in type_filters; 20% quality stays optional
  const breachRing = rare('Rings', 'Breach Ring', 'Quality (Attack Modifiers): +50%', '--------', '+80 to maximum Life')
  const breachDraft = buildPriceCheckDraft(breachRing, 'Standard')
  const breachQual = breachDraft.properties.find(p => p.key === 'quality')
  assert.equal(breachQual?.enabled, true)
  assert.equal(breachQual?.min, 48)
  const breachQuery = JSON.parse(JSON.stringify(compilePriceCheckQuery(breachDraft).payload))
  assert.deepEqual(breachQuery.query.filters.type_filters.filters.quality, { min: 48 })

  const normalQualHelm = rare('Helmets', 'Expert Feathered Tiara', 'Quality: +20%', '--------', '+80 to maximum Life')
  const normalQualDraft = buildPriceCheckDraft(normalQualHelm, 'Standard')
  assert.equal(normalQualDraft.properties.find(p => p.key === 'quality')?.enabled, false)

  // 4. Support Sockets (gem_sockets) delta and 0-socket Rune Sockets delta
  const skillGem = parseItem([
    'Item Class: Skill Gems',
    'Rarity: Gem',
    'Spark',
    '--------',
    'Level: 20',
    'Quality: +20%',
    'Sockets: G G G G G',
  ].join('\n'))
  const gemDraft = buildPriceCheckDraft(skillGem, 'Standard')
  const gemDeltas = propertyDeltas(gemDraft, { ...makeListing('g1', 10, 'divine', new Date(NOW).toISOString()), gem_level: 20, quality: 20, sockets: 0, gem_sockets: 4 })
  assert.equal(gemDeltas.find(d => d.label === 'Support Sockets')?.delta, -1)

  const zeroSocketDeltas = propertyDeltas(cleanDraft, { ...makeListing('u0', 2, 'divine', new Date(NOW).toISOString()), sockets: 0 })
  assert.equal(zeroSocketDeltas.find(d => d.label === 'Rune Sockets')?.delta, -2)

  // 5. Sanctum mod highlighting & pool badge, plus comma-formatted mod delta badges
  const relic = parseItem([
    'Item Class: Relics',
    'Rarity: Magic',
    'Radiant Seal Relic of the Scholar',
    '--------',
    'Bosses take 14% increased Damage',
  ].join('\n'))
  const relicDraft = buildPriceCheckDraft(relic, 'Standard')
  const relicDrawer = renderListingModsDrawer({
    ...makeListing('sr1', 10, 'exalted', new Date(NOW).toISOString()),
    sanctum_mods: ['Bosses take 18% increased Damage'],
  }, 'ov-pc', relicDraft)
  assert.match(relicDrawer, /<li class="is-sanctum is-matched">Bosses take 18% increased Damage <b class="pc-mod-delta is-up"[^>]*>\+4%<\/b><\/li>/)

  const relicPanel = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft: relicDraft,
    leagues: [],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  assert.match(relicPanel, /pc-pool-tag is-sanctum/)

  const accRing = rare('Rings', 'Ruby Ring', '+1,000 to Accuracy Rating')
  const accDraft = applyPriceCheckDraftControl(buildPriceCheckDraft(accRing, 'Standard'), accRing, 'bulk', 'all')!.draft
  const accDrawer = renderListingModsDrawer({
    ...makeListing('aw1', 5, 'exalted', new Date(NOW).toISOString()),
    explicit_mods: ['+1,250 to Accuracy Rating'],
  }, 'ov-pc', accDraft)
  assert.match(accDrawer, /\+1,250 to Accuracy Rating <b class="pc-mod-delta is-up"[^>]*>\+250<\/b>/)
})

function companionBow() {
  const draft = buildPriceCheckDraft(rare('Bows', 'Gemini Bow', 'Physical Damage: 180-340',
    'Attacks per Second: 1.55', '--------', '22% increased Attack Speed (fractured)',
    '18% increased Attack Speed while your Companion is in your Presence (desecrated)',
    '--------', 'Corrupted'))
  return updatePriceCheckCheckbox(draft, 'stat', draft.stats.find(s => s.conditional)!.key, true)
}

test('companion speed retains its condition across masks and exact origins are reversible', () => {
  const draft = companionBow()
  assert.equal(draft.exactModifiers, false)
  assert.equal(draft.corrupted, 'yes')
  assert.equal(broadenComparison({ ...draft, matchBase: true }), undefined)
  const speed = draft.stats.find(s => s.conditional)!
  assert.ok(speed.enabled && !speed.isLocal)
  assert.deepEqual(speed.ids, ['explicit.stat_299996', 'desecrated.stat_299996'])
  assert.ok(draft.stats.some(s => s.isLocal && !s.enabled && s.pool === 'fractured'))
  const exact = applyPriceCheckDraftControl(draft, undefined, 'bulk', 'exact-modifiers')!.draft
  assert.deepEqual(statGroups(compilePriceCheckQuery(exact).payload)[0].filters.map(f => f.id), ['desecrated.stat_299996'])
  assert.equal(broadenComparison(exact), undefined)
  const overridden = applyPriceCheckDraftControl(exact, undefined, 'origin', speed.key)!.draft
  assert.deepEqual(overridden.stats.find(s => s.conditional)?.ids, speed.ids)
  assert.deepEqual(compilePriceCheckQuery(applyPriceCheckDraftControl(exact, undefined, 'bulk', 'exact-modifiers')!.draft).payload,
    compilePriceCheckQuery(draft).payload)
})

test('shared resistance becomes separate original requirements only in Exact Modifiers', () => {
  const draft = buildPriceCheckDraft(rare('Rings', 'Ruby Ring', '+21% to Fire Resistance (fractured)', '+14% to Fire Resistance (implicit)'))
  const toggle = (d: typeof draft) => applyPriceCheckDraftControl(d, undefined, 'bulk', 'exact-modifiers')!.draft
  assert.equal(draft.stats.find(s => s.enabled)?.rolled, 35)
  const exact = toggle(draft)
  assert.deepEqual(exact.stats.filter(s => s.enabled).map(s => s.pool).sort(), ['fractured','implicit'])
  assert.deepEqual(compilePriceCheckQuery(toggle(exact)).payload, compilePriceCheckQuery(draft).payload)
})

function retryableArmourDraft() {
  return buildPriceCheckDraft(rare('Boots', 'Wrapped Sandals', 'Evasion Rating: 320', '--------',
    '25% increased Movement Speed', '+95 to maximum Life', '+30% to Fire Resistance',
    '+31% to Cold Resistance', '--------', 'Corrupted'))
}

test('sparse weapon comparisons do not drop a manually selected modifier', async () => {
  const draft = companionBow()
  let calls = 0
  const result = await searchMarket(draft, async () => {
    calls += 1
    return sampleResult([])
  }, false, () => true)
  assert.equal(calls, 1)
  assert.equal(result.submitted, draft)
  assert.match(JSON.stringify(compilePriceCheckQuery(draft).payload), /stat_299996/)
})

test('sparse smart checks retain armour properties and corruption and stop after one retry', async () => {
  const draft = retryableArmourDraft()
  const calls: Record<string,unknown>[] = []
  const ask = makeListing('a', 200, 'divine', new Date(NOW).toISOString())
  const { submitted, result } = await searchMarket(draft, async (_,query) => {
    calls.push(query)
    return sampleResult(calls.length === 1 ? [] : [ask])
  },false,()=>true)
  assert.equal(calls.length, 2)
  assert.equal(result.total, 1)
  assert.match(submitted.broadened!, /secondary rolls|omitted/)
  assert.deepEqual(submitted.properties, draft.properties)
  assert.equal(submitted.corrupted, 'yes')
  assert.ok(submitted.properties.some(p => p.key === 'ev' && p.enabled))
  assert.notDeepEqual(calls[0], calls[1])
  const a = analyzePriceCheck(result, submitted, null, 'Divine Orb', NOW)
  assert.match(a.reliability, /insufficient/)
  assert.match(a.copyText!, /Broadened/)
})

test('An empty pagination batch is retried once without inflating missing counts', () => {
  const { draft, result } = deskFixture()
  const page = { ...result, draft, more_ids: ['next', 'later'], missing_details: 1 }
  const empty = { listings: [], rate_limit: result.rate_limit, rate_limited_secs: null }
  const first = appendTradeListings(page, ['next'], empty)
  assert.equal(first.emptyBatchRetry, true)
  assert.deepEqual(first.more_ids, page.more_ids)
  assert.equal(first.missing_details, 1)
  const recovered = appendTradeListings(first, ['next'], { ...empty, listings: [{ ...result.listings[0], id: 'next' }] })
  assert.equal(recovered.listings.at(-1)?.id, 'next')
  assert.equal(recovered.missing_details, 1)
  const second = appendTradeListings(first, ['next'], empty)
  assert.deepEqual(second.more_ids, ['later'])
  assert.equal(second.missing_details, 2)
  assert.equal(second.emptyBatchRetry, undefined)
  assert.equal(appendTradeListings(second, ['later'], empty).emptyBatchRetry, true)
})

test('A details-only refresh failure retains a usable result only for the same item and query', () => {
  const { draft, result } = deskFixture()
  const previous = { ...result, draft }
  const incomplete = { ...result, listings: [], missing_details: 2, total: 2 }
  assert.equal(retainsTradeDetails(previous, incomplete, { ...draft }), true)
  assert.equal(retainsTradeDetails(previous, { ...incomplete, total: 0 }, draft), false)
  assert.equal(retainsTradeDetails(previous, { ...incomplete, league: 'Hardcore' }, draft), false)
  assert.equal(retainsTradeDetails(previous, { ...incomplete, listings: result.listings.slice(0, 1) }, draft), false)
  assert.equal(retainsTradeDetails(previous, incomplete, { ...draft, status: draft.status === 'any' ? 'online' : 'any' }), false)
  assert.equal(retainsTradeDetails(previous, incomplete, { ...draft, itemKey: 'different item' }), false)
})

test('missing details and explicit refresh cannot trigger an automatic wider search', async () => {
  const draft = retryableArmourDraft()
  assert.ok(broadenComparison(draft), 'fixture must otherwise permit wider sampling')
  for (const [force, response] of [
    [true, sampleResult([])],
    [false, { ...sampleResult([]), total: 2, missing_details: 2 }],
  ] as const) {
    let requests = 0
    const outcome = await searchMarket(draft, async () => { requests++; return response }, force, () => true)
    assert.equal(requests, 1)
    assert.equal(outcome.submitted, draft)
    assert.equal(outcome.result.alternate, undefined)
  }
})

test('an incomplete wider response leaves the original sample and filters active', async () => {
  const draft = retryableArmourDraft()
  const first = sampleResult([makeListing('original', 15, 'exalted', new Date(NOW).toISOString())])
  const wide = { ...sampleResult([8,9,10,11].map((price, i) => makeListing('wide' + i, price, 'exalted', new Date(NOW).toISOString()))),
    total: 8, missing_details: 4 }
  let requests = 0
  const outcome = await searchMarket(draft, async () => ++requests === 1 ? first : wide, false, () => true)
  assert.equal(requests, 2)
  assert.equal(outcome.submitted, draft)
  assert.deepEqual(outcome.result.listings, first.listings)
  assert.equal(outcome.result.alternate, undefined)
  assert.match(outcome.warning, /incomplete details/)
})

test('coalesce duplicate in-flight searches, skip cancelled and rate-limited retries and recover from failure', async () => {
  const draft = retryableArmourDraft()
  let calls = 0
  const empty = async () => { calls++; return sampleResult([]) }
  await Promise.all([1,2].map(() => searchMarket(draft,empty,false,()=>false)))
  assert.equal(calls,1)
  await searchMarket(draft,async () => {
    const r = await empty()
    r.rate_limit.remaining = 1
    return r
  },false,()=>true)
  assert.equal(calls,2)
  const attempt = await searchMarket(draft,async () => {
    if (calls === 3) throw Error('offline')
    return empty()
  },false,()=>true)
  assert.equal(attempt.submitted,draft)
  assert.match(attempt.warning,/original/)
  assert.equal(analyzePriceCheck(attempt.result,draft,null).median,undefined)
})

test('extreme upper asks are disclosed without hiding listings, currency marks have accessible fallbacks', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const sample = [90,95,99,100,101,103,104,10000].map((n,i) => makeListing(String(i),n,'chaos',new Date(NOW).toISOString()))
  const analysis = analyzePriceCheck(sampleResult(sample),draft,null,'Chaos Orb',NOW)
  assert.match(analysis.highWarning!, /unusually high/)
  assert.equal(analysis.median,100.5)
  assert.equal(analysis.listings.length,8)
  assert.match(priceHtml('12 Ch'), /aria-label="Chaos Orb"/)
  assert.equal(priceHtml('2 Foo','Unknown <Orb>', 'Foo'),'2 Unknown &lt;Orb&gt;')
})

test('keep stronger evidence when a broader sample has fewer sellers, older asks or fragmented currencies', async () => {
  const draft = retryableArmourDraft()
  const fresh = new Date(NOW).toISOString()
  const original = sampleResult([makeListing('a', 10, 'exalted', fresh), makeListing('b', 11, 'exalted', fresh)])
  const rows = [10,11,12,13].map((n,i) => makeListing(String(i), n, 'exalted', fresh))
  for (const weaker of [
    rows.map(r => ({ ...r, account: 'One seller' })),
    rows.map(r => ({ ...r, indexed: '2026-11-01T00:00:00Z' })),
    rows.map((r,i) => ({ ...r, price_currency: ['divine','exalted','chaos','divine'][i] })),
  ]) {
    const queue = [original, sampleResult(weaker)]
    const outcome = await searchMarket(draft, async () => queue.shift()!, false, () => true)
    assert.equal(outcome.submitted, draft)
    assert.equal(outcome.result.listings, original.listings)
    assert.equal(outcome.result.alternate?.listings, weaker)
  }
})

test('swapping comparison pages retains submitted filters, pagination and local exclusions without a request', async () => {
  const draft = retryableArmourDraft()
  const fresh = new Date(NOW).toISOString()
  const first = { ...sampleResult([makeListing('a',10,'exalted',fresh)]), query_id: 'first' }
  const wide = { ...sampleResult([10,11,12,13].map((n,i) => makeListing(String(i), n, 'exalted', fresh))),
    more_ids: ['next'], query_id: 'second' }
  const queue = [first,wide]
  const outcome = await searchMarket(draft, async () => queue.shift()!,false,()=>true)
  const narrow = swapComparison({ ...outcome.result, draft: outcome.submitted }, ['0'])
  assert.equal(narrow.query_id, 'first')
  assert.equal(narrow.draft, draft)
  assert.deepEqual(narrow.more_ids, [])
  const restored = swapComparison(narrow, ['a'])
  assert.deepEqual(restored.excluded, ['0'])
  assert.equal(restored.query_id,'second')
  assert.deepEqual(restored.more_ids,['next'])
  assert.ok(restored.draft.broadened)
  assert.deepEqual(restored.alternate?.excluded,['a'])
  assert.ok(!('alternate' in restored.alternate!))
})

test('edits during the second request keep the submitted first query and pending pages prevent retries', async () => {
  const draft = retryableArmourDraft()
  const first = sampleResult([])
  let calls = 0
  const outcome = await searchMarket(draft, async () => ++calls === 1 ? first :
    sampleResult([makeListing('b',12,'exalted',new Date(NOW).toISOString())]),false,()=>calls === 1)
  assert.equal(calls,2)
  assert.equal(outcome.submitted,draft)
  assert.equal(outcome.result.alternate,undefined)
  await searchMarket(draft, async () => {
    calls++
    return { ...first, more_ids: ['more'] }
  },false,()=>true)
  assert.equal(calls,3)
})

test('compare price bands only in the same currency with fresh rates and more than one ask', () => {
  const base = { low: 5, high: 10, displayCurrency: 'Exalted Orb', sampleCount: 3 }
  const higher = { ...base, low: 11, high: 20 }
  assert.equal(separatedRanges(base, higher), true)
  assert.equal(separatedRanges(higher, base), true)
  assert.equal(separatedRanges(base, { ...higher, low: 10 }), false)
  assert.equal(separatedRanges(base, { ...higher, conversionStale: true }), false)
  assert.equal(separatedRanges(base, { ...higher, sampleCount: 1 }), false)
  assert.equal(separatedRanges(base, { ...higher, displayCurrency: 'Chaos Orb' }), false)
})

test('hybrid defences and copied weapon Spirit are selected instead of dropped by roll thresholds', () => {
  const hybrid = rare('Body Armours', 'Test Hybrid', 'Armour: 86', 'Energy Shield: 44', '--------', '+30 to maximum Life')
  const sceptre = rare('Sceptres', 'Test Sceptre', 'Spirit: 25', '--------', '+4 to Level of all Minion Skills')
  for (const [item, expected] of [
    [hybrid, ['ar', 'es']],
    [sceptre, ['spirit']],
  ] as const) {
    const draft = buildPriceCheckDraft(item)
    const filters = (payload: Record<string, unknown>) =>
      Object.keys((payload as { query: { filters: { equipment_filters: { filters: object } } } })
        .query.filters.equipment_filters.filters)
    assert.deepEqual(filters(compilePriceCheckQuery(draft).payload), expected)
    assert.deepEqual(filters(buildSmartTradeSearch(item).query), expected)
    assert.ok(expected.every(key => draft.properties.find(row => row.key === key)?.enabled))
  }
})

test('jewellery defaults do not require a build condition, but the exact modifier is still selectable', () => {
  const item = rare('Rings', 'Breach Ring', '+25 to Spirit while you have at least 200 Dexterity',
    '+60 to maximum Life', '+25% to Fire Resistance')
  const draft = buildPriceCheckDraft(item)
  const conditional = draft.stats.find(s => s.exactIds.includes('explicit.stat_2694614739'))
  assert.ok(conditional?.conditional)
  assert.equal(conditional.enabled, false)
  assert.ok(draft.stats.some(s => s.enabled && /Life/.test(s.rawText)))
  assert.ok(draft.stats.some(s => s.enabled && s.key === 'pseudo:ele-res'))
  assert.ok(!JSON.stringify(buildSmartTradeSearch(item).query).includes('stat_2694614739'))
  const exact = updatePriceCheckCheckbox(draft, 'stat', conditional.key, true)
  assert.ok(JSON.stringify(compilePriceCheckQuery(exact).payload).includes('explicit.stat_2694614739'))
})

test('armour queries normalize upgradeable defences to 20% quality but listing deltas compare copied values', () => {
  const item = rare('Body Armours', 'Test Hybrid', 'Quality: +10%', 'Armour: 110', 'Energy Shield: 55', '--------', '+30 to maximum Life')
  const draft = buildPriceCheckDraft(item, 'Standard', 'exact')
  const props = draft.properties.filter(p => p.key === 'ar' || p.key === 'es')
  assert.deepEqual(props.map(p => [p.key, p.copiedRoll, p.rolled, p.min, p.max]), [
    ['ar', 110, 120, 120, 120], ['es', 55, 60, 60, 60],
  ])
  assert.match(props[0].conditionNote!, /20% quality.*copied: 110/)
  const sample = { ...makeListing('normalization', 10, 'exalted', new Date(NOW).toISOString()), armour: 115, energy_shield: 58 }
  const deltas = propertyDeltas(draft, sample)
  assert.equal(deltas.find(p => p.label === 'Armour')?.delta, 5)
  assert.equal(deltas.find(p => p.label === 'Energy Shield')?.delta, 3)
  for (const lock of ['Corrupted', 'Mirrored', 'Sanctified', 'Unmodifiable']) {
    const locked = buildPriceCheckDraft(parseItem(item.raw + '\n--------\n' + lock))
    assert.equal(locked.properties.find(p => p.key === 'ar')?.rolled, 110, lock)
  }
})

test('collapsed Price Check criteria describe the submitted results even after filter edits', () => {
  const item = rare('Bows', 'Gemini Bow', '+4 to Level of all Projectile Skills (fractured)')
  const original = buildPriceCheckDraft(item)
  const enabled = updatePriceCheckCheckbox(original, 'stat', original.stats[0].key, true)
  const submitted = applyPriceCheckDraftControl(enabled, item, 'origin', original.stats[0].key)!.draft
  const draft = applyPriceCheckDraftControl(submitted, item, 'origin', original.stats[0].key)!.draft
  const vm: PriceCheckViewModel = {
    prefix: 'ov-pc', mode: 'compact', draft, resultDraft: submitted,
    result: sampleResult([makeListing('sample', 10, 'exalted', new Date(NOW).toISOString())]),
    leagues: [], loading: false, dirty: true, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  }
  for (const html of [renderPriceCheckPanel(vm), renderDeskBoardContent(vm)]) {
    const start = html.indexOf('<details class="pc-disclosure pc-active-summary"')
    assert.ok(start >= 0)
    const disclosure = html.slice(start, html.indexOf('</details>', start))
    assert.match(disclosure, /Submitted search criteria/)
    assert.match(disclosure, /Exact: Fractured/)
    assert.doesNotMatch(disclosure, /Updated search criteria|Effect/)
  }
})

test('refresh does not join a cache-eligible request already in flight', async () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  const calls: boolean[] = []
  const search = async (_league: string, _query: Record<string, unknown>, _count: number, force: boolean) => {
    calls.push(force)
    if (!force) await hold
    return { ...sampleResult([]), query_id: force ? 'fresh' : 'cached', cached: !force }
  }
  const cached = searchMarket(draft, search, false, () => false)
  const fresh = searchMarket(draft, search, true, () => false)
  const shared = searchMarket(draft, search, false, () => false)
  assert.deepEqual(calls, [false, true])
  release()
  assert.equal((await cached).result.query_id, 'cached')
  assert.equal((await fresh).result.query_id, 'fresh')
  assert.equal((await shared).result.query_id, 'fresh')
})

test('a mismatched Trade league cannot be accepted as a valid search result', async () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const fixture = sampleResult([])
  let calls = 0
  const run = () => searchMarket(draft, async () => {
    calls += 1
    return { ...fixture, league: calls === 1 ? 'Wrong League' : 'Standard' }
  }, false, () => false)
  await assert.rejects(run(), /different league/)
  assert.equal((await run()).result.league, 'Standard')
  assert.equal(calls, 2)
})

test('explicit Any origin survives automatic compaction, checkbox round trips, and server complexity fallback', async () => {
  const item = rare('Rings', 'Sapphire Ring', '+25% to Cold Resistance (implicit)', '--------',
    '+85 to maximum Life', '+70 to maximum Mana', '15% increased Cast Speed', '22% increased Rarity of Items found',
    '+30% to Fire Resistance', '+18 to Intelligence')
  const base = buildPriceCheckDraft(item)
  const draft = applyPriceCheckDraftControl(base, item, 'bulk', 'all')!.draft
  const initial = compilePriceCheckQuery(draft)
  const key = initial.compactedStatKeys[0]
  assert.ok(key, 'fixture must require automatic compaction')
  const click = (d: typeof draft) => applyPriceCheckDraftControl(d, item, 'origin', key)!.draft
  const broad = click(draft)
  const locked = click(broad)
  assert.equal(locked.stats.find(s => s.key === key)?.matchMode, 'exact')
  const restored = updatePriceCheckCheckbox(updatePriceCheckCheckbox(click(locked), 'stat', key, false), 'stat', key, true)
  const stat = restored.stats.find(s => s.key === key)!
  assert.equal(stat.keepAnyOrigin, true)
  const compiled = compilePriceCheckQuery(restored)
  assert.ok(!compiled.compactedStatKeys.includes(key))
  assert.ok(statGroups(compiled.payload).some(g => g.type === 'count' &&
    stat.comparableIds.every(id => g.filters.some(f => f.id === id))))
  assert.notDeepEqual(compiled.payload, compilePriceCheckQuery(locked).payload)
  const allProtected = { ...restored, stats: restored.stats.map(row => ({ ...row, keepAnyOrigin: true })) }
  assert.ok(compilePriceCheckQuery(allProtected).estimatedComplexity > TRADE_COMPLEXITY_LIMIT)
  let requests = 0
  await assert.rejects(searchMarket(allProtected, async () => {
    requests += 1
    return sampleResult([])
  }, true, () => false), /Any origin filters do not fit/)
  assert.equal(requests, 0)
  const payloads: Record<string, unknown>[] = []
  await assert.rejects(searchMarket(restored, async (_league, payload) => {
    payloads.push(payload)
    throw new Error('Query is too complex')
  }, true, () => false), /too complex/)
  assert.equal(payloads.length, 1, 'the only remaining narrowing would override the protected choice')
  assert.ok(payloads.every(payload => statGroups(payload).some(g => g.type === 'count' &&
    stat.comparableIds.every(id => g.filters.some(f => f.id === id)))))
})

test('estimateTradeQueryComplexity matches Trade2 complexity scoring and compacts multi-stat rares within guest limit', () => {
  assert.equal(estimateTradeQueryComplexity({ status: { option: 'available' } }), 2)
  assert.equal(estimateTradeQueryComplexity({
    status: { option: 'available' },
    stats: [{ type: 'and', filters: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }],
  }), 9)
  assert.equal(estimateTradeQueryComplexity({
    status: { option: 'available' },
    stats: [
      { type: 'count', value: { min: 1 }, filters: ['a', 'b', 'c', 'd'].map(id => ({ id })) },
      { type: 'count', value: { min: 1 }, filters: ['e', 'f', 'g', 'h'].map(id => ({ id })) },
    ],
    filters: {
      type_filters: { filters: { category: { option: 'accessory.amulet' }, rarity: { option: 'nonunique' } } },
      trade_filters: { filters: { collapse: { option: 'true' } } },
    },
  }), 38)

  const multiOriginSamples = [
    ['Ring', rare('Rings', 'Sapphire Ring', '+25% to Cold Resistance (implicit)', '--------',
      '+85 to maximum Life', '+70 to maximum Mana', '15% increased Cast Speed', '22% increased Rarity of Items found',
      '+30% to Fire Resistance', '+18 to Intelligence')],
    ['Amulet', rare('Amulets', 'Solar Amulet', '+15 to Spirit (implicit)', '--------',
      '+42 to Spirit', '+3 to Level of all Minion Skills', '+95 to maximum Life',
      '35% increased Critical Hit Chance', '+30% to Chaos Resistance')],
    ['Wand', rare('Wands', 'Attuned Wand', '+4 to Level of all Lightning Spell Skills',
      '95% increased Spell Damage', '25% increased Cast Speed', 'Gain 24% of Damage as Extra Lightning Damage',
      '+90 to maximum Mana')],
    ['Jewel', rare('Jewels', 'Sapphire', '15% increased Maximum Energy Shield',
      '12% increased Critical Hit Chance', '15% increased Critical Damage Bonus', '8% increased Cast Speed')],
  ] as const

  for (const [label, item] of multiOriginSamples) {
    const baseline = buildPriceCheckDraft(item, 'Standard')
    const draft = applyPriceCheckDraftControl(baseline, item, 'bulk', 'all')!.draft
    const enabledCount = draft.stats.filter(s => s.enabled).length
    const compiled = compilePriceCheckQuery(draft)
    assert.ok(compiled.estimatedComplexity <= TRADE_COMPLEXITY_LIMIT, `${label} exceeded limit: ${compiled.estimatedComplexity}`)
    assert.ok(compiled.compactedStatKeys.length > 0, `${label} expected compaction`)
    const groups = statGroups(compiled.payload)
    const countItems = groups.filter(g => g.type === 'count').length
    const andItems = groups.find(g => g.type === 'and')?.filters.length ?? 0
    assert.equal(countItems + andItems, enabledCount, `${label} must retain every enabled stat`)
    assert.match(compiled.summary, /Trade filter limit: narrowed \d+ modifiers? to exact origin/)

    const smart = buildSmartTradeSearch(item, 'Standard')
    assert.ok(estimateTradeQueryComplexity(smart.query.query as Record<string, unknown>) <= TRADE_COMPLEXITY_LIMIT, `${label} smart search exceeded limit`)
  }

  // Applying "All" on a 6-mod rare stays under the guest limit while keeping all 6 mods enabled.
  const sixModAmulet = multiOriginSamples[1][1]
  const allDraft = applyPriceCheckDraftControl(buildPriceCheckDraft(sixModAmulet, 'Standard'), sixModAmulet, 'bulk', 'all')!.draft
  const compiledAll = compilePriceCheckQuery(allDraft)
  assert.ok(compiledAll.estimatedComplexity <= TRADE_COMPLEXITY_LIMIT)
  const allGroups = statGroups(compiledAll.payload)
  assert.equal(
    allGroups.filter(g => g.type === 'count').length + (allGroups.find(g => g.type === 'and')?.filters.length ?? 0),
    allDraft.stats.filter(s => s.enabled).length,
  )

  // Simple 1-2 count-group queries are not compacted unnecessarily.
  const simpleItem = rare('Rings', 'Ruby Ring', '+35% to Fire Resistance (crafted)', '+82 to maximum Life')
  const simpleCompiled = compilePriceCheckQuery(buildPriceCheckDraft(simpleItem, 'Standard'))
  assert.deepEqual(simpleCompiled.compactedStatKeys, [])
  assert.ok(simpleCompiled.estimatedComplexity <= TRADE_COMPLEXITY_LIMIT)

  // UI filter footer, scope buttons, active summary pills, listing drawer, and analysis scopeNote reflect compacted origins truthfully.
  const ringItem = multiOriginSamples[0][1]
  const ringDraft = applyPriceCheckDraftControl(buildPriceCheckDraft(ringItem, 'Standard'), ringItem, 'bulk', 'all')!.draft
  const ringCompiled = compilePriceCheckQuery(ringDraft)
  const panelHtml = renderPriceCheckPanel({
    prefix: 'ov-pc', mode: 'compact', draft: ringDraft, leagues: [], loading: false,
    dirty: false, filtersOpen: true, cooldownRemainingSecs: 0, desktop: true,
    hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(panelHtml, new RegExp(`${ringCompiled.compactedStatKeys.length} exact for Trade limit`))
  assert.match(panelHtml, /class="pc-scope-control is-limit-exact"[^>]*data-pc-scope-key="[^"]+"[^>]*>Exact \(limit\)<\/button>/)
  const closedHtml = renderPriceCheckPanel({
    prefix: 'ov-pc', mode: 'compact', draft: ringDraft, leagues: [], loading: false,
    dirty: false, filtersOpen: false, cooldownRemainingSecs: 0, desktop: true,
    hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(closedHtml, /Exact: Explicit/)
  const compactedMod = ringDraft.stats.find(s => ringCompiled.compactedStatKeys.includes(s.key))!
  const listingWithOrigins = {
    ...makeListing('r-origins', 25, 'exalted', new Date(NOW).toISOString()),
    explicit_mods: [compactedMod.rawText],
    fractured_mods: [compactedMod.rawText],
  }
  const drawerHtml = renderListingModsDrawer(listingWithOrigins, 'ov-pc', ringDraft)
  assert.match(drawerHtml, /<small>Explicit<\/small><ul><li class="is-matched">/)
  assert.match(drawerHtml, /<small>Fractured<\/small><ul><li class="is-fractured">/)
  const analysis = analyzePriceCheck(sampleResult([makeListing('r1', 25, 'exalted', new Date(NOW).toISOString())]), ringDraft, null, 'Exalted Orb', NOW)
  assert.match(analysis.scopeNote ?? '', /Narrowed \d+ modifiers? to exact origin to fit PoE2 Trade's filter limit\./)
})

test('compaction narrows lower-priority explicit mods before fractured high-priority mods', () => {
  const item = rare('Amulets', 'Solar Amulet',
    '+4 to Level of all Projectile Skills (fractured)',
    '+85 to maximum Life',
    '15% increased Cast Speed',
    '22% increased Rarity of Items found',
  )
  const baseline = buildPriceCheckDraft(item, 'Standard')
  const draft = applyPriceCheckDraftControl(baseline, item, 'bulk', 'all')!.draft
  const compiled = compilePriceCheckQuery(draft)
  const proj = draft.stats.find(s => s.pool === 'fractured')!
  assert.ok(compiled.estimatedComplexity <= TRADE_COMPLEXITY_LIMIT)
  assert.ok(!compiled.compactedStatKeys.includes(proj.key), 'fractured skill level should keep cross-origin count group')
  assert.ok(compiled.compactedStatKeys.some(k => k.startsWith('explicit:')), 'explicit mod should compact into and group first')
  const groups = statGroups(compiled.payload)
  assert.ok(groups.some(g => g.type === 'count' && g.filters.some(f => f.id === 'explicit.stat_1202301673') && g.filters.some(f => f.id === 'fractured.stat_1202301673')))
})

test('amulet defaults add a verified skill level to the reference totals and leave ordinary rolls editable', () => {
  const gear = rare('Amulets', 'Solar Amulet', '+80 to maximum Life',
    '+20% to Fire Resistance', '+15% to Chaos Resistance', '25% increased Rarity of Items found',
    '12% increased Cast Speed', '+4 to Level of all Projectile Skills')
  const draft = buildPriceCheckDraft(gear, 'Standard')
  assert.deepEqual(draft.stats.filter(stat => stat.enabled).map(stat => stat.key).sort(),
    ['explicit:explicit.stat_1202301673', 'pseudo:chaos-res', 'pseudo:ele-res', 'pseudo:total-life'])
  const reference = applyPriceCheckDraftControl(draft, gear, 'bulk', 'reference-comparison')!.draft
  assert.deepEqual(reference.stats.filter(s => s.enabled).map(s => s.key).sort(),
    ['pseudo:chaos-res', 'pseudo:ele-res', 'pseudo:total-life'])
  const rarity = draft.stats.find(stat => stat.rawText.includes('Rarity of Items'))
  assert.ok(rarity && !rarity.enabled && rarity.ids.length, 'rarity remains a manual comparison')
  const edited = { ...draft, stats: draft.stats.map(stat => stat === rarity ? { ...stat, enabled: true } : stat) }
  assert.notDeepEqual(compilePriceCheckQuery(edited).payload, compilePriceCheckQuery(draft).payload)
})

test('pagination keeps the submitted query and rejects listings outside its requested batch', () => {
  const draft = buildPriceCheckDraft(rare('Rings', 'Ruby Ring', '+60 to maximum Life'), 'Standard')
  const original = makeListing('first', 20, 'exalted', new Date(NOW).toISOString())
  const next = makeListing('next', 30, 'exalted', new Date(NOW).toISOString())
  const page = { ...sampleResult([original]), draft, more_ids: ['next', 'vanished', 'later'] }
  const response = { listings: [next, next], rate_limit: page.rate_limit, rate_limited_secs: null }
  assert.throws(() => appendTradeListings(page, ['next'], { ...response, listings: [original] }), /unexpected listing/)
  const merged = appendTradeListings(page, ['next', 'vanished'], response)
  assert.deepEqual(merged.more_ids, ['later'])
  assert.equal(merged.missing_details, 1)
  assert.deepEqual(merged.listings, [original, next])
  assert.equal(merged.trade_url, page.trade_url)
  assert.equal(merged.draft, draft)
  assert.deepEqual(page.more_ids, ['next', 'vanished', 'later'])
})

test('duplicate Trade asks only appear once and cannot reappear on later pages', async () => {
  const { draft, result } = deskFixture()
  const [first, second] = result.listings
  const response = { ...result, listings: [first, { ...first, price_amount: 0.01 }, second],
    more_ids: [second.id, 'later', 'later'] }
  const found = await searchMarket(draft, async () => response, true, () => false)
  assert.deepEqual(found.result.listings, [first, second])
  assert.deepEqual(found.result.more_ids, ['later'])
})

test('searchMarket retries once with exact-origin filters on Trade complexity errors and surfaces guidance when still rejected', async () => {
  const item = rare('Body Armours', 'Silk Robe', '+48 to Spirit', '+95 to maximum Life')
  const baseline = buildPriceCheckDraft(item, 'Standard')
  const draft = applyPriceCheckDraftControl(baseline, item, 'bulk', 'all')!.draft
  const calls: Record<string, unknown>[] = []
  const complexityErr = new Error('PoE2 Trade returned an error: Query is too complex. Please reduce the amount of filters used.\nLogging in will increase this limit.')
  const okListing = makeListing('s1', 20, 'exalted', new Date(NOW).toISOString())

  const recovered = await searchMarket(draft, async (_, query) => {
    calls.push(query)
    if (calls.length === 1) throw complexityErr
    return sampleResult([okListing])
  }, false, () => true)

  assert.equal(calls.length, 2)
  assert.ok(recovered.submitted.stats.filter(s => s.enabled && !s.isPseudo).every(s => s.matchMode === 'exact'))
  assert.equal(recovered.result.listings.length, 1)
  assert.match(recovered.warning, /results use the exact copied modifier origins/)

  for (const [force, current] of [[true, true], [false, false]]) {
    let attempts = 0
    await assert.rejects(searchMarket(draft, async () => {
      ++attempts
      throw complexityErr
    }, force, () => current), /too complex for unauthenticated checks/)
    assert.equal(attempts, 1, 'Must not retry an explicit or obsolete search')
  }

  await assert.rejects(
    searchMarket(draft, async () => { throw complexityErr }, false, () => true),
    /too complex for unauthenticated checks.*Uncheck one or more filters.*signed in/i,
  )
})

test('Full audit price-check regressions: currency-only relaxation, tight widen label, Set III/Ring 3 categories, unid unique, and small decimal bounds', () => {
  const ring = rare('Rings', 'Ruby Ring', '+60 to maximum Life')
  const draft = buildPriceCheckDraft(ring, 'Standard')

  const currencyOnlyDraft = { ...draft, currency: 'divine' as const, priceMin: undefined, priceMax: undefined }
  const relaxCurrencyOnly = buildRelaxationSuggestions(currencyOnlyDraft, 0)
  assert.deepEqual(relaxCurrencyOnly.find(r => r.kind === 'clear-price'), { kind: 'clear-price', label: 'Any buyout currency' })

  const tightDraft = { ...draft, tolerance: 'tight' as const }
  const relaxTight = buildRelaxationSuggestions(tightDraft, 0)
  assert.equal(relaxTight.find(r => r.kind === 'widen')?.label, 'Switch to Fair bounds')

  const ring3Goal = buildUpgradeGoalTradeSearch({ slot: 'Ring 3', league: 'Standard', budgetAmount: 20, budgetCurrency: 'Exalted Orb', requirements: [] }, 'Standard')
  const set3Goal = buildUpgradeGoalTradeSearch({ slot: 'Weapon 1 Set 3', league: 'Standard', budgetAmount: 20, budgetCurrency: 'Exalted Orb', requirements: [] }, 'Standard')
  assert.equal((ring3Goal.query.query as { filters?: { type_filters?: { filters?: { category?: { option?: string } } } } }).filters?.type_filters?.filters?.category?.option, 'accessory.ring')
  assert.equal((set3Goal.query.query as { filters?: { type_filters?: { filters?: { category?: { option?: string } } } } }).filters?.type_filters?.filters?.category?.option, 'weapon')

  const unidUnique = parseItem([
    'Item Class: Amulets', 'Rarity: Unique', 'Astramentis', 'Stellar Amulet', '--------', 'Unidentified',
  ].join('\n'))
  const unidSearch = buildSmartTradeSearch(unidUnique, 'Standard')
  const unidQuery = unidSearch.query.query as { type?: string; filters?: { type_filters?: { filters?: { rarity?: { option?: string } } }; misc_filters?: { filters?: { identified?: { option?: string } } } } }
  assert.equal(unidQuery.type, 'Stellar Amulet')
  assert.equal(unidQuery.filters?.type_filters?.filters?.rarity?.option, 'unique')
  assert.equal(unidQuery.filters?.misc_filters?.filters?.identified?.option, 'false')

  const smallPos = computeSmartBounds({ rolled: 0.05, tolerance: 'fair', propKind: 'decimal' })
  assert.ok((smallPos.min ?? 1) <= 0.05 && (smallPos.max ?? 1) >= 0.05)
  const smallNeg = computeSmartBounds({ rolled: -0.02, tolerance: 'fair', propKind: 'decimal' })
  assert.ok((smallNeg.min ?? 0) <= -0.02 && (smallNeg.max ?? 0) >= -0.02)
})

test('repeat seller asks stay inspectable with consistent price, chart, copy and Journal values', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const rows = [10,9,10,11,16,18,20].map((v,i) => ({
    ...makeListing(String(i),v,'exalted',new Date(NOW).toISOString()),
    account: i < 4 ? (i % 2 ? ' Trader#1 ' : 'TRADER#1') : 'Other' + i,
  }))
  const result = sampleResult(rows)
  const main = analyzeDesk(result,draft,null,'Exalted Orb',newDesk(),NOW)
  assert.equal(main.median,17)
  assert.deepEqual(main.sellerPolicy, { onePerSeller:true, repeats:3, alternateMedian:11 })
  assert.equal(main.listings.length,7)
  assert.equal(main.listings.filter(r => r.repeatSeller).length,3)
  assert.equal(main.buckets.reduce((n,b) => n + b.count,0),4)
  assert.equal(main.sampleCount,4)
  assert.equal(main.logPayload?.amount,17)
  assert.match(main.logPayload!.text,/3 repeat asks excluded/)
  assert.match(main.copyText!,/3 repeat asks excluded/)
  const all = analyzeDesk(result,draft,null,'Exalted Orb',{ ...newDesk(),onePerSeller:false },NOW)
  assert.equal(all.median,11)
  assert.equal(all.sellerPolicy?.alternateMedian,17)
  assert.equal(all.logPayload?.amount,11)
  assert.match(all.copyText!,/Repeat seller asks included/)
  const hidden = analyzeDesk(result,draft,null,'Exalted Orb',{...newDesk(),excluded:['1']},NOW)
  assert.equal(hidden.floor,10)
  assert.deepEqual(hidden.listings.filter(r => !r.repeatSeller).map(r => r.raw.id),['0','4','5','6'])
  assert.equal(rows.length,7)
  assert.equal(analyzePriceCheck(result,{...draft,collapseByAccount:false},null).median,11)
})

test('the same seller in different currencies contributes the cheapest converted eligible ask', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM),'Forbidden Rites')
  const same = ['divine','chaos','exalted'].map((unit,i) => ({
    ...makeListing(String(i),[1,50,145][i],unit,new Date(NOW).toISOString()),account:'Same',
  }))
  const result = {...sampleResult(same),league:draft.league}
  const a = analyzeDesk(result,draft,marketBundle(),'Exalted Orb',{...newDesk(),unit:'Exalted Orb'},NOW)
  assert.equal(a.sampleCount,1)
  assert.equal(a.median,125)
  assert.equal(a.sellerPolicy?.alternateMedian,145)
  assert.equal(a.listings.find(r => !r.repeatSeller)?.currencyName,'Chaos Orb')
})

test('automatic currency coverage prefers more independent sellers without exchange data', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const rows = [10,10,10,10,2,3,4].map((v,i) => ({
    ...makeListing(String(i), v, i < 4 ? 'exalted' : 'divine',new Date(NOW).toISOString()),
    account: i < 4 ? 'Trader' : 'Other' + i,
  }))
  const a = analyzePriceCheck(sampleResult(rows),draft,null,'Exalted Orb',NOW)
  assert.equal(a.displayCurrency,'Divine Orb')
  assert.equal(a.median,3)
  assert.equal(a.unconvertibleCount,4)
})

test('low asks need a clear gap and independent support above it', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM))
  const analyze = (prices:number[], accounts:string[] = []) => analyzePriceCheck(sampleResult(
    prices.map((n,i) => ({...makeListing(String(i),n,'exalted',new Date(NOW).toISOString()),account: accounts[i] ?? 'Seller'+i})),
  ),draft,null,'Exalted Orb',NOW)
  assert.equal(analyze([10,11,30,31,32]).outlierCount,0)
  assert.equal(analyze([1,1,1,10,10,10,10,10,10]).outlierCount,0)
  assert.equal(analyze([1,10,11,12,13],['A','B','B','B','B']).outlierCount,0)
  assert.equal(analyze([1,10,11,12]).outlierCount,1)
  assert.equal(analyze([1,1,1,10,11,12],['A','A','A']).outlierCount,3)
  const anonymous = analyze([1,1,1,10,11,12],['','  '])
  assert.equal(anonymous.outlierCount,0)
  assert.equal(anonymous.sampleCount,6)
  assert.equal(anonymous.sellerPolicy,undefined)
  assert.equal(sellerCount(anonymous),4)
})

test('Exiled Exchange 2 v1.0.104: trial and logbook Trade2 payloads use observed area level', async () => {
  const cases = [
    ['Trial Coins', 'Djinn Barya', 74, { min: 60, max: 74 }],
    ['Trial Coins', 'Djinn Barya', 75, { min: 75, max: 75 }],
    ['Inscribed Ultimatum', 'Inscribed Ultimatum', 60, { min: 60, max: 60 }],
    ['Expedition Logbooks', 'Expedition Logbook', 81, { min: 81 }],
  ] as const
  for (const [itemClass, name, area, expected] of cases) {
    const raw = ['Item Class: '+itemClass, 'Rarity: Currency', name, '--------', 'Area Level: '+area,
      '--------', 'Item Level: 99'].join('\n')
    const draft = buildPriceCheckDraft(parseItem(raw), 'Standard')
    const controls = applyPriceCheckDraftControl(draft, parseItem(raw), 'tol', 'wide')
    const actual = controls?.draft ?? draft
    const requests: unknown[] = []
    await searchMarket(actual, async (_, payload) => {
      requests.push(payload)
      return sampleResult([])
    }, false, () => false)
    assert.equal(requests.length, 1)
    const body = requests[0] as {query: {type: string; filters: {misc_filters?: {filters: Record<string, unknown>}; type_filters?: {filters: Record<string, unknown>}}}}
    assert.equal(body.query.type, name)
    assert.deepEqual(body.query.filters.misc_filters?.filters.area_level, expected)
    assert.equal(body.query.filters.type_filters?.filters.ilvl, undefined)
  }
  const missing = parseItem('Item Class: Trial Coins\nRarity: Currency\nDjinn Barya\n--------\nItem Level: 80')
  assert.equal(buildPriceCheckDraft(missing).properties.some(p => p.key === 'area_level'), false)
})

test('Exiled Exchange 2 v1.0.104: low uncut gems match a bounded comparable tier; identifiable unique scopes never leak', () => {
  const gem = (type: string, level: number) => parseItem('Item Class: Uncut '+type+' Gems\nRarity: Gem\nUncut '+type+' Gem (Level '+level+')')
  const compile = (item: ReturnType<typeof parseItem>) => compilePriceCheckQuery(buildPriceCheckDraft(item)).payload as {
    query: {name?: string; type?: string; filters: {type_filters?: {filters: Record<string, unknown>}; misc_filters?: {filters: Record<string, unknown>}}}
  }
  assert.deepEqual(compile(gem('Skill', 17)).query.filters.misc_filters?.filters.gem_level, { min: 16, max: 18 })
  assert.deepEqual(compile(gem('Spirit', 1)).query.filters.misc_filters?.filters.gem_level, { min: 1, max: 2 })
  assert.deepEqual(compile(gem('Support', 3)).query.filters.misc_filters?.filters.gem_level, { min: 3 })
  assert.deepEqual(compile(gem('Skill', 18)).query.filters.misc_filters?.filters.gem_level, { min: 18 })

  const unknownUnique = parseItem('Item Class: Amulets\nRarity: Unique\nAstramentis\nStellar Amulet\n--------\nUnidentified')
  assert.equal(compile(unknownUnique).query.name, undefined)
  assert.equal(compile(unknownUnique).query.type, 'Stellar Amulet')
  assert.deepEqual(compile(unknownUnique).query.filters.type_filters?.filters.rarity, { option: 'unique' })
  assert.deepEqual(compile(unknownUnique).query.filters.misc_filters?.filters.identified, { option: 'false' })
  const tier5 = parseItem('Item Class: Boots\nRarity: Rare\nArmoured Boots\n--------\nUnidentified (Tier 5)')
  assert.equal(tier5.unidentifiedTier, 5)
  assert.deepEqual(compile(tier5).query.filters.misc_filters?.filters.unidentified_tier, { min: 5 })
  const tier2 = parseItem('Item Class: Boots\nRarity: Rare\nArmoured Boots\n--------\nUnidentified (Tier 2)')
  assert.equal(tier2.unidentifiedTier, 2)
  assert.equal(compile(tier2).query.filters.misc_filters?.filters?.unidentified_tier, undefined)
})


test('Exiled Exchange 2 v1.0.104: gear comparison excludes locked copies and currency keeps unit listing identity', () => {
  const filters = (raw: string) => {
    const draft = buildPriceCheckDraft(parseItem(raw))
    const result = compilePriceCheckQuery(draft)
    return { draft, ...result.payload as { query: { type?: string; filters: { misc_filters?: { filters: Record<string, unknown> }; trade_filters?: { filters: Record<string, unknown> } } } } }
  }
  const raw = 'Item Class: Boots\nRarity: Rare\nGale March\nArmoured Boots\n--------\n30% increased Movement Speed'
  const gear = filters(raw)
  assert.deepEqual(gear.query.filters.misc_filters?.filters.mirrored, { option: 'false' })
  assert.deepEqual(gear.query.filters.misc_filters?.filters.sanctified, { option: 'false' })
  assert.equal(filters(raw+'\n--------\nMirrored').query.filters.misc_filters?.filters.mirrored, undefined)
  assert.equal(filters(raw+'\n--------\nSanctified').query.filters.misc_filters?.filters.sanctified, undefined)
  assert.equal(filters(raw+'\n--------\nTwice Corrupted').draft.corrupted, 'yes')
  assert.equal(filters(raw+'\n--------\nTwice Corrupted').query.filters.misc_filters?.filters.sanctified, undefined)

  const currency = filters('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 8/20')
  assert.equal(currency.draft.stackSize, 8)
  assert.equal(currency.query.type, 'Divine Orb')
  assert.equal(currency.query.filters.misc_filters, undefined)
  assert.deepEqual(currency.query.filters.trade_filters?.filters.collapse, { option: 'true' })
})


test('reference Smart gem boundaries match both builders while keeping Exact and manual bounds', async () => {
  const gem = (kind: string, level: number) => parseItem(
    'Item Class: Uncut '+kind+' Gems\nRarity: Gem\nUncut '+kind+' Gem (Level '+level+')')
  const range = (payload: Record<string, unknown>) =>
    (payload as { query: { filters: { misc_filters: { filters: { gem_level: unknown } } } } }).query.filters.misc_filters.filters.gem_level
  const cases = [
    ['Skill', 17, { min: 16, max: 18 }], ['Spirit', 17, { min: 16, max: 18 }],
    ...[18, 19, 20, 21].flatMap(level => ['Skill', 'Spirit'].map(kind => [kind, level, { min: level }] as const)),
    ...[1, 2, 3, 4, 5].map(level => ['Support', level, { min: level }] as const),
  ] as const
  for (const [kind, level, expected] of cases) {
    const item = gem(kind, level)
    const draft = buildPriceCheckDraft(item)
    assert.deepEqual(range(buildSmartTradeSearch(item).query), expected)
    await searchMarket(draft, async (_, query) => {
      assert.deepEqual(range(query), expected)
      return sampleResult([])
    }, false, () => false)
    const exact = applyPriceCheckDraftControl(draft, item, 'tol', 'exact')!.draft
    assert.deepEqual(range(compilePriceCheckQuery(exact).payload), { min: level, max: level })
    const min = applyPriceCheckDraftControl(exact, item, 'boundMode', 'min-only')!.draft
    assert.deepEqual(range(compilePriceCheckQuery(min).payload), { min: level })
  }
  const item = gem('Skill', 20)
  const draft = buildPriceCheckDraft(item)
  const clickRoll = (d: typeof draft) => applyPriceCheckDraftControl(d, item, 'row-snap', 'prop:gem_level')!.draft
  assert.deepEqual(range(compilePriceCheckQuery(clickRoll(draft)).payload), { min: 20, max: 20 })
  assert.deepEqual(range(compilePriceCheckQuery(clickRoll(clickRoll(draft))).payload), { min: 20 })
  const manual = updatePriceCheckBound(draft, 'prop', 'gem_level', 'max', '22')
  const stillManual = applyPriceCheckDraftControl(manual, item, 'tol', 'tight')!.draft
  assert.deepEqual(range(compilePriceCheckQuery(stillManual).payload), { min: 20, max: 22 })
})

test('reference exact identity: identified Astramentis and a crafted Ruby Ring avoid category-only or mixed-origin queries', () => {
  const unique = parseItem('Item Class: Amulets\nRarity: Unique\nAstramentis\nStellar Amulet\n--------\n+90 to all Attributes')
  const exactId = compilePriceCheckQuery(buildPriceCheckDraft(unique, 'Standard', 'exact')).payload as {
    query: { name: string; type: string; filters: { type_filters: { filters: { rarity: unknown } } } } }
  assert.equal(exactId.query.name, 'Astramentis')
  assert.equal(exactId.query.type, 'Stellar Amulet')
  assert.deepEqual(exactId.query.filters.type_filters.filters.rarity, { option: 'unique' })
  const ring = rare('Rings', 'Ruby Ring', '+35% to Fire Resistance (crafted)', '+82 to maximum Life')
  const initial = buildPriceCheckDraft(ring, 'Standard', 'exact')
  const equivalent = applyPriceCheckDraftControl(initial, ring, 'bulk', 'exact-modifiers')!.draft
  const groups = statGroups(compilePriceCheckQuery(equivalent).payload)
  assert.ok(groups.every(group => group.type === 'and'))
  const ids = groups.flatMap(group => group.filters)
  assert.deepEqual(ids.map(f => [f.id, f.value]).sort((a,b) => String(a[0]).localeCompare(String(b[0]))), [
    ['crafted.stat_3372524247', { min: 35, max: 35 }], ['explicit.stat_3299347043', { min: 82, max: 82 }],
  ])
})

test('EE2 cut-gem thresholds, lineage identity and corruption policies agree in both entry paths', async () => {
  const read = (payload: Record<string, unknown>) => (payload as {
    query: { type?: string; filters?: { misc_filters?: {filters: Record<string, unknown>}; type_filters?: {filters: Record<string, unknown>} } }
  }).query
  const make = (name: string, extra: string, itemClass = 'Skill Gems') =>
    parseItem(['Item Class: '+itemClass, 'Rarity: Gem', name, '--------', extra].join('\n'))
  for (const [level, quality, sockets, expectedLevel, expectedQuality, expectedSockets] of [
    [18, 15, 2, undefined, undefined, undefined], [19, 16, 3, 19, 16, 3], [20, 20, 5, 20, 20, 5],
  ] as const) {
    const item = make('Ice Shot', ['Level: '+level, 'Quality: +'+quality+'%', 'Sockets: '+'G '.repeat(sockets).trim()].join('\n'))
    const verify = (body: Record<string, unknown>) => {
      const query = read(body)
      assert.equal(query.type, 'Ice Shot')
      assert.deepEqual(query.filters?.misc_filters?.filters.corrupted, {option:'false'})
      assert.deepEqual(query.filters?.misc_filters?.filters.gem_level, expectedLevel === undefined ? undefined : {min:expectedLevel})
      assert.deepEqual(query.filters?.misc_filters?.filters.gem_sockets, expectedSockets === undefined ? undefined : {min:expectedSockets})
      assert.deepEqual(query.filters?.type_filters?.filters.quality, expectedQuality === undefined ? undefined : {min:expectedQuality})
    }
    verify(buildSmartTradeSearch(item).query)
    await searchMarket(buildPriceCheckDraft(item), async (_, body) => { verify(body); return sampleResult([]) }, false, () => false)
  }

  const one = make('Ice Shot', 'Level: 20\n--------\nCorrupted')
  const two = make('Ice Shot', 'Level: 20\n--------\nTwice Corrupted')
  for (const builder of [
    (x: typeof one) => buildSmartTradeSearch(x).query,
    (x: typeof one) => compilePriceCheckQuery(buildPriceCheckDraft(x)).payload,
  ]) {
    assert.deepEqual(read(builder(one)).filters?.misc_filters?.filters.twice_corrupted, {option:'false'})
    assert.equal(read(builder(one)).filters?.misc_filters?.filters.corrupted, undefined)
    assert.equal(read(builder(two)).filters?.misc_filters?.filters.twice_corrupted, undefined)
    assert.equal(read(builder(two)).filters?.misc_filters?.filters.corrupted, undefined)
  }
  const oneDraft = buildPriceCheckDraft(one)
  const explicitCorrupted = applyPriceCheckDraftControl(oneDraft, one, 'corrupted', 'yes')!.draft
  assert.deepEqual(read(compilePriceCheckQuery(explicitCorrupted).payload).filters?.misc_filters?.filters.corrupted, {option:'true'})
  const explicitAny = applyPriceCheckDraftControl(oneDraft, one, 'corrupted', 'any')!.draft
  assert.equal(read(compilePriceCheckQuery(explicitAny).payload).filters?.misc_filters?.filters.twice_corrupted, undefined)
  const lineage = make("Rakiata's Flow", '', 'Support Gems')
  const q = read(compilePriceCheckQuery(buildPriceCheckDraft(lineage)).payload)
  assert.equal(q.type, "Rakiata's Flow")
  assert.deepEqual(q.filters?.misc_filters?.filters, {corrupted:{option:'false'}})
})

test('EE2 recognizes a Foil Unique copy without defaulting to foil-only search', () => {
  const foil = parseItem('Item Class: Amulets\nRarity: Unique\nAstramentis\nStellar Amulet\n--------\nFoil Unique')
  assert.ok(foil.flags.includes('Foil Unique'))
  assert.equal(foil.modifiers.length, 0)
  const draft = buildPriceCheckDraft(foil)
  const {query} = compilePriceCheckQuery(draft).payload as {query:{name:string;type:string;filters:{type_filters:{filters:{rarity:unknown}}}}}
  assert.equal(query.name, 'Astramentis')
  assert.equal(query.type, 'Stellar Amulet')
  assert.deepEqual(query.filters.type_filters.filters.rarity, {option:'unique'})
})

test('advanced EE2 options survive shared submission, use real schema keys and do not leak across modes', async () => {
  const raw = parseItem('Item Class: Crossbows\nRarity: Rare\nGale Machine\nSiege Crossbow\n--------\nReload Time: 0.75\n--------\nRequires: Level 70, 80 Dex\n--------\nItem Level: 82')
  const original = buildPriceCheckDraft(raw, 'Standard')
  const pick = (d: typeof original, selection: string) => applyPriceCheckDraftControl(d, raw, 'trade-option', selection)!.draft
  let draft = ['listed:2weeks','identified:yes','rarity:magic','mirrored:any','fractured:no'].reduce(pick,original)
  draft = updatePriceCheckCheckbox(draft,'prop','lvl',true)
  draft = updatePriceCheckCheckbox(draft,'prop','reload_time',true)
  draft = applyPriceCheckDraftControl(draft, raw, 'tol', 'wide')!.draft
  const f = (body: Record<string, unknown>) => (body as {query:{filters:Record<string,{filters:Record<string,unknown>}>}}).query.filters
  assert.equal(original.tradeOptions, undefined)
  assert.equal(applyPriceCheckDraftControl(original, raw, 'trade-option', 'listed:almost-new'), undefined)
  assert.equal(applyPriceCheckDraftControl(original, raw, 'trade-option', 'foilOnly:on'), undefined)
  await searchMarket(draft, async (_, body) => {
    const filter = f(body)
    assert.deepEqual(filter.trade_filters.filters.indexed,{option:'2weeks'})
    assert.deepEqual(filter.type_filters.filters.rarity,{option:'magic'})
    assert.deepEqual(filter.misc_filters.filters.identified,{option:'true'})
    assert.deepEqual(filter.misc_filters.filters.fractured_item,{option:'false'})
    assert.equal(filter.misc_filters.filters.mirrored,undefined)
    assert.deepEqual(filter.req_filters.filters.lvl,{max:70})
    assert.deepEqual(filter.equipment_filters.filters.reload_time,{max:0.75})
    return sampleResult([])
  },false,()=>false)

  const foil = parseItem('Item Class: Amulets\nRarity: Unique\nAstramentis\nStellar Amulet\n--------\nFoil Unique')
  const foilDraft = buildPriceCheckDraft(foil)
  assert.deepEqual(f(compilePriceCheckQuery(foilDraft).payload).type_filters.filters.rarity,{option:'unique'})
  const foilOnly = pick(foilDraft,'foilOnly:on')
  assert.deepEqual(f(compilePriceCheckQuery(foilOnly).payload).type_filters.filters.rarity,{option:'uniquefoil'})
  const hint = parseItem('Item Class: Inscribed Ultimatum\nRarity: Currency\nInscribed Ultimatum\n--------\nArea Level: 80\n--------\nDeadly')
  assert.equal(hint.ultimatumHint,'Deadly')
  const hintDraft = buildPriceCheckDraft(hint)
  assert.equal(f(compilePriceCheckQuery(hintDraft).payload).map_filters?.filters.ultimatum_hint, undefined)
  assert.deepEqual(f(compilePriceCheckQuery(pick(hintDraft,'includeUltimatumHint:on')).payload).map_filters.filters.ultimatum_hint,{option:'Deadly'})
  const stone = parseItem('Item Class: Waystones\nRarity: Rare\nWaystone (Tier 15)\nWaystone\n--------\nWaystone Tier: 15\nMonster Pack Size: +25%')
  const stoneDraft = updatePriceCheckCheckbox(buildPriceCheckDraft(stone),'prop','map_packsize',true)
  assert.deepEqual(f(compilePriceCheckQuery(stoneDraft).payload).map_filters.filters.map_packsize,{min:25})
})

test('bulk Trade links use pinned exact item identity and stock without changing ordinary Trade queries', () => {
  const item = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 8/20')
  const draft = buildPriceCheckDraft(item, 'Standard & Private')
  const set = applyPriceCheckDraftControl(draft, item, 'trade-option', 'minimumStock:8')!.draft
  const link = buildBulkTradeLink(set)!
  const url = new URL(link.url)
  assert.equal(url.hostname,'www.pathofexile.com')
  assert.equal(decodeURIComponent(url.pathname),'/trade2/exchange/poe2/Standard & Private')
  assert.deepEqual(JSON.parse(url.searchParams.get('q')!),{exchange:{have:['exalted'],want:['divine'],status:{option:'online'},minimum:8}})
  assert.deepEqual(compilePriceCheckQuery(set).payload,compilePriceCheckQuery(draft).payload)
  assert.equal(applyPriceCheckDraftControl(draft,item,'trade-option','minimumStock:3.1'),undefined)
  const reset = applyPriceCheckDraftControl(set,item,'trade-option','minimumStock:')!.draft
  assert.equal(buildBulkTradeLink(reset)?.minimumStock,undefined)
  const gem = parseItem('Item Class: Uncut Support Gems\nRarity: Gem\nUncut Support Gem (Level 3)')
  assert.equal(buildBulkTradeLink(buildPriceCheckDraft(gem))?.wantTag,'uncut-support-gem-3')
  const logbook = parseItem('Item Class: Expedition Logbooks\nRarity: Currency\nExpedition Logbook\n--------\nArea Level: 75')
  assert.equal(buildBulkTradeLink(buildPriceCheckDraft(logbook)),undefined)
})

test('reference comparison uses known Life/Strength and resistance pseudos without contaminating the local ES total', () => {
  const item = rare('Boots','Armoured Boots','+80 to maximum Life','+20 to Strength','+33% to Fire Resistance',
    '+20% to Cold Resistance','+18% to Chaos Resistance','30% increased Movement Speed')
  const initial = buildPriceCheckDraft(item)
  const reference = applyPriceCheckDraftControl(initial,item,'bulk','reference-comparison')!
  assert.equal(reference.shouldSearch,false)
  const selected = reference.draft.stats.filter(s => s.enabled)
  assert.equal(selected.find(s => s.key==='pseudo:total-life')?.rolled,120)
  assert.equal(selected.find(s => s.key==='pseudo:ele-res')?.rolled,53)
  assert.ok(selected.some(s => /Chaos Resistance/.test(s.rawText)))
  assert.ok(selected.some(s => /Movement Speed/.test(s.rawText)))
  assert.equal(selected.some(s => /\bFire Resistance\b/.test(s.rawText)),false)
  assert.equal(matchItemModifiers(rare('Rings','Ruby Ring','+24 to Strength','+20 to Intelligence'))
    .some(s => /pseudo:total-(?:life|mana)/.test(s.key)),false)
  const global = matchItemModifiers(rare('Rings','Ruby Ring','+20 to maximum Energy Shield','10% increased maximum Energy Shield'))
  assert.equal(global.find(s=>s.key==='pseudo:total-global-es')?.rolled,20)
  assert.equal(global.find(s=>s.key==='pseudo:increased-global-es')?.rolled,10)
  const local = matchItemModifiers(rare('Body Armours','Silk Robe','Energy Shield: 150','+20 to maximum Energy Shield'))
  assert.equal(local.find(s=>s.key==='pseudo:total-global-es'),undefined)
})

test('Trarthan Cannon cannot pollute ordinary crossbow comparison or consume unchecked query budget', () => {
  const ordinary = rare('Crossbows','Siege Crossbow','Reload Time: 0.75','--------','+20 to maximum Mana')
  const cannon = rare('Crossbows','Trarthan Cannon','Cannot load or fire Ammunition (implicit)')
  const standard = buildPriceCheckDraft(ordinary)
  for (const q of [compilePriceCheckQuery(standard).payload,buildSmartTradeSearch(ordinary).query]) {
    const groups = statGroups(q)
    assert.deepEqual(groups.find(g => g.type === 'not')?.filters,[{id:'implicit.stat_3663551379'}])
  }
  const draft = buildPriceCheckDraft(cannon)
  assert.equal(draft.matchBase,true)
  const compiled = compilePriceCheckQuery(draft)
  assert.equal((compiled.payload.query as {type?:string}).type,'Trarthan Cannon')
  assert.ok(!statGroups(compiled.payload).some(g=>g.type==='not'))
  assert.ok(compiled.estimatedComplexity<=TRADE_COMPLEXITY_LIMIT)
})

test('craft preview builds only proof-checked hypothetical total minima, without replacing the observed draft', () => {
  const observed = rare('Boots','Armoured Boots','Sockets: S S','--------','+25% to Fire Resistance','+21% to Cold Resistance','+60 to maximum Life')
  const draft = buildPriceCheckDraft(observed)
  const preview = previewResistanceRunes(observed,['Greater Desert Rune','Glacial Rune'])!
  assert.ok(preview)
  const next = buildCraftComparisonDraft(draft,preview.item,['Fire','Cold'])!
  assert.equal(next.itemKey,draft.itemKey)
  assert.notEqual(next.stats,draft.stats)
  assert.ok(!draft.stats.some(s=>s.key.startsWith('preview:')))
  assert.equal(buildCraftComparisonDraft(draft,preview.item,['Fire']),undefined)
  const forged = { ...preview.item, raw:preview.item.raw.replace('+18%','+99%') }
  assert.equal(buildCraftComparisonDraft(draft,forged,['Fire','Cold']),undefined)
  const groups = statGroups(compilePriceCheckQuery(next).payload)
  const ids=groups.flatMap(g=>g.filters)
  assert.deepEqual(ids.filter(s=>s.id.startsWith('pseudo.pseudo_total_')).sort((a,b)=>a.id.localeCompare(b.id)),[
    {id:'pseudo.pseudo_total_cold_resistance',value:{min:35}}, {id:'pseudo.pseudo_total_fire_resistance',value:{min:43}},
    ...statGroups(compilePriceCheckQuery(draft).payload).flatMap(g=>g.filters).filter(s=>s.id==='pseudo.pseudo_total_life'),
  ])
  assert.ok(ids.every(x=>!x.id.startsWith('rune.')))
})

test('listings reported gone remain inspectable but never shape the asking-price estimate', () => {
  const draft = buildPriceCheckDraft(rare('Gloves', 'Opulent Gloves', '+20 to maximum Life'), 'Forbidden Rites')
  const indexed = '2026-12-06T23:55:00Z'
  const rows = [
    makeListing('new', 9, 'exalted', indexed),
    { ...makeListing('explicitly-present', 11, 'exalted', indexed), gone: false, in_demand: true },
    { ...makeListing('gone-ex', 0.1, 'exalted', indexed), gone: true },
    ...Array.from({ length: 8 }, (_, i) => ({ ...makeListing('gone-div-' + i, 40, 'divine', indexed), gone: true })),
  ]
  const analysis = analyzePriceCheck(sampleResult(rows), draft, marketBundle(), 'Exalted Orb', NOW)
  assert.equal(analysis.fetchedCount, 11)
  assert.equal(analysis.unavailableCount, 9)
  assert.equal(analysis.unpricedCount, 0)
  assert.equal(analysis.unconvertibleCount, 0)
  assert.equal(analysis.comparableCount, 2)
  assert.equal(analysis.sampleCount, 2)
  assert.equal(analysis.displayCurrency, 'Exalted Orb')
  assert.equal(analysis.floor, 9)
  assert.equal(analysis.median, 10)
  assert.equal(analysis.outlierCount, 0)
  const gone = analysis.listings.find(row => row.raw.id === 'gone-ex')!
  assert.equal(gone.raw.gone, true)
  assert.match(gone.priceLabel, /^0\.1 /)
  assert.equal(gone.displayValue, undefined)
  assert.match(analysis.copyText!, /9 unavailable/)
  const allGone = analyzePriceCheck(sampleResult(rows.filter(row => row.gone)), draft, marketBundle(), 'Exalted Orb', NOW)
  assert.equal(allGone.sampleCount, 0)
  assert.equal(allGone.copyText, undefined)
  assert.equal(allGone.logPayload, undefined)
})

test('EE2 Waystone filters map current clipboard labels to exact Trade fields', async () => {
  const item = parseItem([
    'Item Class: Waystones', 'Rarity: Rare', 'Fixture Progression', 'Waystone (Tier 15)', '--------',
    'Monster Level: 79', 'Pack Size: +29% (augmented)', 'Monster Rarity: +19% (augmented)',
    'Monster Effectiveness: +26%', 'Waystone Drop Chance: +100%', '--------', 'Item Level: 81',
  ].join('\n'))
  const collect = (body: unknown) => (body as {query:{filters:{map_filters:{filters:Record<string,unknown>}}}}).query.filters.map_filters.filters
  let draft = buildPriceCheckDraft(item)
  assert.deepEqual(collect(compilePriceCheckQuery(draft).payload), {map_tier:{min:15,max:15}})
  for (const key of ['map_bonus','map_rare_monsters','map_magic_monsters']) {
    assert.equal(draft.properties.find(row => row.key === key)?.enabled, false)
    draft = updatePriceCheckCheckbox(draft,'prop',key,true)
  }
  await searchMarket(draft, async (_, body) => {
    assert.deepEqual(collect(body), {map_tier:{min:15,max:15},map_bonus:{min:100},map_rare_monsters:{min:19},map_magic_monsters:{min:26}})
    return sampleResult([])
  }, false, () => false)
  for (const contrary of [
    item.raw.replace('Monster Rarity: +19% (augmented)', 'Rare Monsters: +19%'),
    item.raw.replace('Monster Rarity: +19% (augmented)', 'Monster Rarity: ~19%'),
    item.raw.replace('Waystone (Tier 15)', 'Ritual Precursor Tablet').replace('Item Class: Waystones','Item Class: Tablets'),
    item.raw + '\n--------\nUnidentified',
  ]) {
    assert.ok(!buildPriceCheckDraft(parseItem(contrary)).properties.some(row=>row.key==='map_rare_monsters'))
  }
})

test('EE2 eight-mod minimum requires eight distinct advanced Waystone affixes, not eight printed effects', async () => {
  const head = ['Item Class: Waystones','Rarity: Rare','Fixture Progression','Waystone (Tier 15)','--------','Monster Level: 79','--------','Item Level: 81','--------']
  const affixes = Array.from({length:8}, (_,i) => [
    '{ ' + (i===4?'Fractured ':'') + (i<4?'Prefix':'Suffix') + ' Modifier "Fixture '+i+'" (Tier: 1) }',
    'Monsters have '+(30+i)+'% increased Stun Threshold',
    ...(i === 2 ? ['Monsters have 20% increased Armour'] : []),
  ])
  const fixture = (mods: string[][]) => parseItem([...head,...mods.flat()].join('\n'))
  const statId = 'pseudo.pseudo_number_of_affix_mods'
  let tested = false
  await searchMarket(buildPriceCheckDraft(fixture(affixes)), async (_, body) => {
    const {query} = body as {query:{stats:{filters: {id:string;value:{min?:number;max?:number}}[]}[]}}
    assert.deepEqual(query.stats.flatMap(group=>group.filters).find(filter=>filter.id===statId)?.value,{min:8})
    tested = true
    return sampleResult([])
  }, false, () => false)
  assert.ok(tested)
  const browser = buildSmartTradeSearch(fixture(affixes)).query as
    {query:{stats:{filters: {id:string;value:{min?:number;max?:number}}[]}[]}}
  assert.deepEqual(browser.query.stats.flatMap(group => group.filters).find(filter=>filter.id===statId)?.value,{min:8})
  for (const contrary of [affixes.slice(0,7), [...affixes.slice(0,7),affixes[0]],
    affixes.map(lines=>lines.slice(1)), [...affixes.slice(0,7),['{ Implicit Modifier "Extra" }','Monsters have 15% increased Armour']]]) {
    assert.ok(!buildPriceCheckDraft(fixture(contrary)).stats.some(row=>row.ids.includes(statId)))
  }
})

test('EE2 named unique rune slots distinguish normal, above-normal, and fixed corrupted copies', () => {
  const make = (item: string, itemClass: string, base: string, sockets: number, corrupt = false) => {
    const lines = ['Item Class: '+itemClass,'Rarity: Unique',item,base,'--------','Item Level: 75']
    if (sockets) lines.push('--------','Sockets: '+Array(sockets).fill('S').join(' '))
    if (corrupt) lines.push('--------','Corrupted')
    return buildPriceCheckDraft(parseItem(lines.join('\n'))).properties.find(row=>row.key==='rune_sockets')
  }
  assert.equal(make('Morior Invictus','Body Armours','Grand Regalia',4)?.enabled,false)
  assert.deepEqual([make('Morior Invictus','Body Armours','Grand Regalia',5)?.enabled,
    make('Morior Invictus','Body Armours','Grand Regalia',5)?.min],[true,5])
  assert.equal(make('Darkness Enthroned','Belts','Ornate Belt',2)?.enabled,false)
  assert.equal(make('Darkness Enthroned','Belts','Ornate Belt',2,true)?.enabled,true)
  assert.equal(make('Morior Invictus','Body Armours','Grand Regalia',0,true),undefined)
  const browser = buildSmartTradeSearch(parseItem([
    'Item Class: Belts','Rarity: Unique','Darkness Enthroned','Ornate Belt','--------',
    'Sockets: S S', '--------', 'Corrupted',
  ].join('\n'))).query as {query:{filters:{equipment_filters:{filters:{rune_sockets:unknown}}}}}
  assert.deepEqual(browser.query.filters.equipment_filters.filters.rune_sockets,{min:2})
})


test('EE2 shield comparisons keep the exact Trade2 shield family', () => {
  for (const [itemClass, category] of [
    ['Tower Shields', 'armour.towershield'], ['Targes', 'armour.targe'],
    ['Crest Shields', 'armour.crestshield'], ['Bucklers', 'armour.buckler'],
    ['Foci', 'armour.focus'], ['Shields', 'armour.shield'],
  ]) {
    const item = parseItem('Item Class: ' + itemClass + '\nRarity: Rare\nTest Shield\nIron Shield\n--------\nItem Level: 80')
    const draft = buildPriceCheckDraft(item, 'Standard')
    assert.equal(draft.category, category)
    assert.deepEqual((compilePriceCheckQuery(draft).payload.query as { filters: { type_filters: { filters: { category: unknown } } } }).filters.type_filters.filters.category, { option: category })
  }
})

test('unrevealed modifier minimum uses exact copied markers, not the Desecrated flag', () => {
  const copy = (rarity: string, lines: string) => parseItem(
    'Item Class: Rings\nRarity: ' + rarity + '\nTest Ring\nRuby Ring\n--------\nItem Level: 80\n--------\n' + lines)
  const marker = 'Desecrated Prefix\nUnrevealed Suffix\nDesecrated'
  const unique = buildPriceCheckDraft(copy('Unique', marker), 'Standard')
  const rare = buildPriceCheckDraft(copy('Rare', marker), 'Standard')
  const unrelated = buildPriceCheckDraft(copy('Rare', 'Desecrated\n+20 to maximum Life (desecrated)'), 'Standard')
  const hasVeiled = (draft: typeof unique) => (compilePriceCheckQuery(draft).payload.query as { filters?: { misc_filters?: { filters?: { veiled?: unknown } } } }).filters?.misc_filters?.filters?.veiled
  assert.equal(unique.observedUnrevealed, 2)
  assert.equal(unrelated.observedUnrevealed, undefined)
  assert.equal(updateTradeAdvancedOptions(unrelated, 'includeUnrevealed:on'), undefined)
  assert.deepEqual(hasVeiled(unique), { option: 'true' })
  assert.equal(hasVeiled(rare), undefined)
  const search = updateTradeAdvancedOptions(rare, 'includeUnrevealed:on')!
  assert.deepEqual(hasVeiled(search), { option: 'true' })
  assert.equal(hasVeiled(updateTradeAdvancedOptions(unique, 'includeUnrevealed:off')!), undefined)
  const query = compilePriceCheckQuery(search)
  assert.match(query.summary, /Unrevealed modifiers: 2\+/)
  const groups = (query.payload.query as { stats: Array<{ filters: unknown[] }> }).stats
  assert.ok(groups.some(group => group.filters.some(filter =>
    JSON.stringify(filter) === JSON.stringify({ id: 'pseudo.pseudo_number_of_unrevealed_mods', value: { min: 2 } }))))
})


test('exact amulet anointment preview keeps a separate option query and the original item', async () => {
  const raw = 'Item Class: Amulets\nRarity: Rare\nTest Amulet\nAmber Amulet\n--------\nItem Level: 80\n--------\nAllocates Void (enchant)\n+28% to Fire Resistance'
  const item = parseItem(raw)
  const normal = buildPriceCheckDraft(item, 'Standard')
  const before = JSON.stringify(compilePriceCheckQuery(normal).payload)
  assert.equal(buildAnointmentComparisonDraft(normal, 'Devastation'), undefined)
  assert.equal(buildAnointmentComparisonDraft(normal, 'Be'), undefined)
  const locked = buildPriceCheckDraft(parseItem(raw + '\n--------\nCorrupted'), 'Standard')
  assert.equal(buildAnointmentComparisonDraft(locked, 'Beef'), undefined)
  const preview = buildAnointmentComparisonDraft(normal, 'Beef')!
  const compiled = compilePriceCheckQuery(preview)
  assert.match(compiled.summary, /Projected anointment: Beef/)
  const serialized = JSON.stringify(compiled.payload)
  assert.match(serialized, /enchant\.stat_2954116742\|25482/)
  assert.doesNotMatch(serialized, /enchant\.stat_2954116742\|3492/)
  assert.equal((compiled.payload.query as { type: string }).type, 'Amber Amulet')
  assert.equal(normal.itemKey, raw)
  assert.equal(JSON.stringify(compilePriceCheckQuery(normal).payload), before)
  assert.equal(applyPriceCraftPreviewControl(normal, 'wb-pc', 'preview-anointment', 'Beef'), true)
  let requests = 0
  const html = renderRuneCraftPreview(normal, 'wb-pc', undefined, 'Exalted Orb', true)
  assert.match(html, /Preview anointment/)
  assert.match(html, /Concentrated Liquid Fear.*Liquid Disgust.*Concentrated Liquid Fear/)
  assert.equal(requests, 0)
  await runPriceCraftPreviewSearch(normal, 'wb-pc', async (_league, query, limit, force) => {
    requests++
    assert.equal(limit, 10)
    assert.equal(force, false)
    assert.match(JSON.stringify(query), /enchant\.stat_2954116742\|25482/)
    throw new Error('simulated unavailable')
  }, () => {}, () => {})
  assert.equal(requests, 1)
  assert.equal(JSON.stringify(compilePriceCheckQuery(normal).payload), before)
  assert.equal(applyPriceCraftPreviewControl(normal, 'wb-pc', 'preview-clear-anointment', ''), true)
})


test('bulk payment currency is independent of the regular Price Check currency', () => {
  const item = parseItem('Item Class: Currency\nRarity: Currency\nOmen of Light\n--------\nStack Size: 1/10')
  const normal = { ...buildPriceCheckDraft(item, 'Standard'), currency: 'exalted' as const }
  const draft = updateTradeAdvancedOptions(normal, 'bulkHave:chaos')!
  const link = buildBulkTradeLink(draft)!
  assert.equal(link.haveTag, 'chaos')
  assert.equal(JSON.parse(new URL(link.url).searchParams.get('q')!).exchange.have[0], 'chaos')
  assert.deepEqual(compilePriceCheckQuery(draft).payload, compilePriceCheckQuery(normal).payload)
  assert.equal(updateTradeAdvancedOptions(draft, 'bulkHave:unknown'), undefined)
})

test('Runic Ward is an optional trade property and compares the copied roll', () => {
  const item = rare('Body Armours', 'Test Ward', 'Quality: +10%', 'Armour: 110', 'Runic Ward: 55', '--------', '+30 to maximum Life')
  const draft = buildPriceCheckDraft(item, 'Standard', 'exact')
  const ward = draft.properties.find(prop => prop.key === 'ward')!
  assert.equal(item.properties['Runic Ward'], '55')
  assert.equal(ward.enabled, false)
  assert.equal(ward.copiedRoll, 55)
  assert.equal(ward.rolled, 60)
  assert.equal((compilePriceCheckQuery(draft).payload.query as any).filters.equipment_filters?.filters.ward, undefined)
  const withWard = { ...draft, properties: draft.properties.map(prop => prop.key === 'ward' ? { ...prop, enabled: true } : prop) }
  assert.deepEqual((compilePriceCheckQuery(withWard).payload.query as any).filters.equipment_filters?.filters.ward, { min: 60, max: 60 })
  const listing = { ...makeListing('ward', 10, 'exalted', new Date(NOW).toISOString()), runic_ward: 57 }
  assert.equal(propertyDeltas(draft, listing).find(prop => prop.label === 'Runic Ward')?.delta, 2)
})

test('small elemental and dual chaos rolls use separate broad defaults without duplicate lines', () => {
  const item = rare('Rings', 'Ruby Ring', '+6% to Fire and Chaos Resistances')
  const draft = buildPriceCheckDraft(item)
  assert.deepEqual(draft.stats.filter(s => s.enabled).map(s => [s.key, s.rolled]), [
    ['pseudo:ele-res', 6], ['pseudo:chaos-res', 6],
  ])
  const expected = ['pseudo.pseudo_total_elemental_resistance', 'pseudo.pseudo_total_chaos_resistance'].sort()
  for (const payload of [compilePriceCheckQuery(draft).payload, buildSmartTradeSearch(item).query]) {
    assert.deepEqual(statGroups(payload).flatMap(g => g.filters.map(f => f.id)).sort(), expected)
  }
  const crafted = buildPriceCheckDraft(rare('Rings', 'Ruby Ring', '+18% to Chaos Resistance (crafted)'))
  assert.equal(crafted.stats.some(s => s.enabled), false)
  assert.ok(crafted.stats.some(s => s.pool === 'crafted'))
  const rune = buildPriceCheckDraft(rare('Body Armours', 'Silk Robe', '+18% to Fire Resistance (rune)'))
  assert.equal(rune.stats.some(s => s.enabled), false)
})

test('minimum across three elemental resistances is optional and differs from their sum', () => {
  const item = rare('Rings', 'Ruby Ring', '+8% to all Elemental Resistances',
    '+13% to Cold Resistance', '+20% to Fire Resistance', '+5% to Lightning Resistance')
  const draft = buildPriceCheckDraft(item)
  assert.equal(draft.stats.find(s => s.key === 'pseudo:ele-res')?.rolled, 62)
  const floor = draft.stats.find(s => s.key === 'pseudo:all-ele-floor')!
  assert.equal(floor.rolled, 13)
  assert.equal(floor.enabled, false)
  assert.deepEqual(floor.ids, ['pseudo.pseudo_total_all_elemental_resistances'])
  const manual = updatePriceCheckCheckbox(draft, 'stat', floor.key, true)
  assert.ok(statGroups(compilePriceCheckQuery(manual).payload).some(g => g.filters.some(f => f.id === floor.ids[0])))
})

test('default Life compares flat Life plus Strength and does not submit the contributing flat line twice', () => {
  const item = rare('Boots', 'Steeltoe Boots', '+60 to maximum Life', '+20 to Strength')
  const draft = buildPriceCheckDraft(item, 'Standard', 'exact')
  const flat = draft.stats.find(row => row.rawText === '+60 to maximum Life')!
  assert.equal(flat.enabled, false)
  assert.equal(draft.stats.find(row => row.key === 'pseudo:total-life')?.rolled, 100)
  for (const payload of [compilePriceCheckQuery(draft).payload, buildSmartTradeSearch(item).query]) {
    const filters = statGroups(payload).flatMap(g => g.filters)
    assert.ok(filters.some(f => f.id === 'pseudo.pseudo_total_life'))
    assert.ok(filters.every(f => !f.id.endsWith('.stat_3299347043')))
  }
  const conditional = buildPriceCheckDraft(rare('Boots', 'Steeltoe Boots', '+60 to maximum Life', '+8 to maximum Life per Socket filled'))
  assert.equal(conditional.stats.find(row => row.key === 'pseudo:total-life')?.enabled, false)
  assert.equal(conditional.stats.find(row => row.rawText === '+60 to maximum Life')?.enabled, true)
  assert.equal(conditional.stats.find(row => row.rawText.includes('per Socket'))?.enabled, false)
})

test('implicit-only movement is optional while a real movement roll enables comparison', () => {
  const inherent = rare('Boots', 'Steeltoe Boots', '10% increased Movement Speed (implicit)')
  const implicitDraft = buildPriceCheckDraft(inherent)
  assert.ok(implicitDraft.stats.some(row => row.pool === 'implicit' && row.statCategory === 'movement'))
  assert.equal(implicitDraft.stats.some(row => row.enabled), false)
  assert.deepEqual(statGroups(buildSmartTradeSearch(inherent).query), [])
  const rolled = rare('Boots', 'Steeltoe Boots', '10% increased Movement Speed (implicit)', '25% increased Movement Speed')
  const draft = buildPriceCheckDraft(rolled)
  assert.deepEqual(draft.stats.filter(row => row.enabled).map(row => [row.key, row.rolled]),
    [['pseudo:movement-speed', 35]])
  assert.deepEqual(statGroups(buildSmartTradeSearch(rolled).query).flatMap(g => g.filters.map(f => f.id)),
    ['pseudo.pseudo_increased_movement_speed'])
})

test('a projected rune comparison does not keep a selected obsolete elemental floor', () => {
  const item = rare('Boots', 'Steeltoe Boots', 'Sockets: S', '--------', '+8% to all Elemental Resistances')
  const draft = updatePriceCheckCheckbox(buildPriceCheckDraft(item), 'stat', 'pseudo:all-ele-floor', true)
  assert.equal(draft.stats.find(row => row.key === 'pseudo:all-ele-floor')?.enabled, true)
  const projection = previewResistanceRunes(item, ['Greater Desert Rune'])!
  const comparison = buildCraftComparisonDraft(draft, projection.item, ['Fire'])!
  assert.equal(comparison.stats.find(row => row.key === 'pseudo:all-ele-floor')?.enabled, false)
  assert.equal(draft.stats.find(row => row.key === 'pseudo:all-ele-floor')?.enabled, true)
})

test('price check defaults and resets to Instant Buyout only (securable)', () => {
  const item = rare('Boots', 'Steeltoe Boots', '20% increased Movement Speed', '+50 to maximum Life')
  const draft = buildPriceCheckDraft(item, 'Standard')
  assert.equal(draft.status, 'securable')
  assert.deepEqual((compilePriceCheckQuery(draft).payload.query as Record<string, unknown>).status, { option: 'securable' })

  const smart = buildSmartTradeSearch(item, 'Standard')
  assert.deepEqual(((smart.query.query as Record<string, unknown>).status), { option: 'securable' })

  const changed = applyPriceCheckDraftControl(draft, item, 'status', 'online')!.draft
  assert.equal(changed.status, 'online')
  const reset = applyPriceCheckDraftControl(changed, item, 'reset')!.draft
  assert.equal(reset.status, 'securable')
  assert.deepEqual((compilePriceCheckQuery(reset).payload.query as Record<string, unknown>).status, { option: 'securable' })

  const html = renderPriceCheckPanel({
    prefix: 'ov-pc',
    mode: 'compact',
    draft,
    leagues: [{ id: 'Standard', text: 'Standard' }],
    loading: false,
    dirty: false,
    filtersOpen: true,
    cooldownRemainingSecs: 0,
    desktop: true,
    hasActiveSession: false,
    bundle: null,
    defaultCurrency: 'Exalted Orb',
  })
  const statusGroup = /aria-label="Seller status"[\s\S]*?<\/div>/.exec(html)?.[0] ?? ''
  assert.match(statusGroup, /^aria-label="Seller status"><button[^>]*class="active"[^>]*data-action="ov-pc-status:securable"[^>]*>Instant Buyout<\/button>/)
})

test('deep audit phase 1 regressions: pseudo life, plurals, local rolls, waystone/tablet rules, chaos weapon, logbook, unid tier, rare rarity, and currency routing', () => {
  // 1. All-Attributes contributes to pseudo:total-life
  const attrBoots = rare('Boots', 'Steeltoe Boots', '+60 to maximum Life', '+20 to all Attributes')
  assert.equal(buildPriceCheckDraft(attrBoots).stats.find(s => s.key === 'pseudo:total-life')?.rolled, 100)

  // 2. Non-conditional "per second" regeneration
  const regenRing = rare('Rings', 'Ruby Ring', 'Regenerate 18 Life per second')
  assert.ok(buildPriceCheckDraft(regenRing).stats.every(s => !s.conditional))

  // 3. Pure-Chaos weapon exposes and enables dps
  const chaosBow = rare('Bows', 'Gemini Bow', 'Chaos Damage: 100-200', 'Attacks per Second: 1.50')
  const chaosDraft = buildPriceCheckDraft(chaosBow)
  assert.equal(chaosDraft.properties.find(p => p.key === 'dps')?.enabled, true)

  // 4. Caster wand exempt from zero-stat suppression, while synthetic bow without damage stays suppressed
  const wand = rare('Wands', 'Attuned Wand', '+4 to Level of all Lightning Spell Skills')
  assert.ok(buildPriceCheckDraft(wand).stats.some(s => s.enabled))
  const emptyBow = rare('Bows', 'Gemini Bow', '+4 to Level of all Projectile Skills (fractured)')
  assert.equal(buildPriceCheckDraft(emptyBow).stats.every(s => !s.enabled), true)

  // 5. Expedition Logbook area_level and Unidentified Tier 5+ Unique
  const logbook = parseItem([
    'Item Class: Expedition Logbooks', 'Rarity: Rare', 'Foul Ledger', 'Expedition Logbook', '--------',
    'Area Level: 81', '--------', 'Area contains 20% increased Monsters',
  ].join('\n'))
  const logQuery = JSON.stringify(buildSmartTradeSearch(logbook, 'Standard').query)
  assert.match(logQuery, /"area_level":\{"min":81\}/)

  const unidTierUnique = parseItem([
    'Item Class: Rings', 'Rarity: Unique', 'Ruby Ring', '--------',
    'Unidentified (Tier 5)',
  ].join('\n'))
  const unidTierQuery = JSON.stringify(buildSmartTradeSearch(unidTierUnique, 'Standard').query)
  assert.match(unidTierQuery, /"unidentified_tier":\{"min":5\}/)

  // 6. Normal-rarity Omen routes to currency mode
  const omen = parseItem([
    'Item Class: Omen', 'Rarity: Normal', 'Omen of Whittling',
  ].join('\n'))
  assert.equal(buildPriceCheckDraft(omen, 'Standard').mode, 'currency')

  // 7. Belt Charm Slots property emitted when no Charm Slot modifier exists
  const belt = rare('Belts', 'Heavy Belt', 'Charm Slots: 2', '--------', '+50 to maximum Life')
  assert.ok(buildPriceCheckDraft(belt, 'Standard').stats.some(s => s.exactIds.includes('implicit.stat_1416292992')))

  // 8. Desecrated 8-mod Waystone check & 2-mod tablet cap
  const waystone8 = rare('Waystones', 'Waystone (Tier 15)', 'Waystone Tier: 15', '--------',
    '15% increased Pack Size (desecrated)', '10% increased Monster Life', '20% increased Rarity',
    '25% increased Waystone Drop Chance', 'Monsters deal 10% extra Fire', 'Monsters deal 10% extra Cold',
    'Monsters deal 10% extra Lightning', 'Area has patches of Burning Ground')
  assert.ok(buildPriceCheckDraft(waystone8).stats.every(s => !s.enabled) || buildPriceCheckDraft(waystone8).stats.filter(s => s.enabled).length <= 8)

  const tablet = rare('Tablets', 'Precursor Tablet',
    '10% increased Quantity of Items found in your Maps',
    '15% increased Rarity of Items found in your Maps',
    '20% increased Pack Size in your Maps')
  assert.ok(buildPriceCheckDraft(tablet).stats.filter(s => s.enabled).length <= 2)

  // 9. TRADE_RARITY_OPTIONS includes rare, and magic Precursor Tablet base inference works
  const magicTablet = parseItem([
    'Item Class: Tablets', 'Rarity: Magic', 'Breach Precursor Tablet of Bounty', '--------',
    '10% increased Quantity of Items found in your Maps',
  ].join('\n'))
  assert.equal(buildPriceCheckDraft(magicTablet).itemBase, 'Breach Precursor Tablet')
  const plainMagicTablet = parseItem([
    'Item Class: Tablets', 'Rarity: Magic', 'Fertile Precursor Tablet of Bounty', '--------',
    '10% increased Quantity of Items found in your Maps',
  ].join('\n'))
  assert.equal(buildPriceCheckDraft(plainMagicTablet).itemBase, 'Precursor Tablet')
  assert.match(renderPriceCheckPanel({
    prefix: 'ov-pc', mode: 'compact', draft: buildPriceCheckDraft(waystone8), leagues: [],
    loading: false, dirty: false, filtersOpen: true, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  }), /data-action="ov-pc-trade-option:rarity:rare"/)
})

test('deep audit phase 2 regressions: sellerTradeUrl, staggered lowball outliers, tight buckets, fixedBounds, and desk disclosures', () => {
  // 1. sellerTradeUrl emits area_level and omits name on unidentified uniques
  const listing = {
    ...makeListing('s1', 5, 'divine', new Date(NOW).toISOString()),
    item_name: 'Astramentis',
    item_base: 'Stellar Amulet',
    rarity: 'Unique',
    unidentified: true,
    area_level: 80,
  }
  const url = sellerTradeUrl({ ...sampleResult([listing]), league: 'Standard' }, 's1')!
  const decoded = JSON.parse(decodeURIComponent(url.split('?q=')[1]))
  assert.equal(decoded.query.name, undefined)
  assert.deepEqual(decoded.query.filters.misc_filters.filters.area_level, { min: 80, max: 80 })
  assert.equal(decoded.query.filters.map_filters, undefined)

  // 2. Two staggered lowball asks flagged cleanly by descending cut
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const staggered = [1, 2, 100, 102, 105, 108, 110].map((price, i) => ({
    ...makeListing('st' + i, price, 'exalted', new Date(NOW).toISOString()),
    account: 'Seller' + i,
  }))
  const analysis = analyzePriceCheck(sampleResult(staggered), draft, null, 'Exalted Orb', NOW)
  assert.equal(analysis.outlierCount, 2)
  assert.equal(analysis.median, 105)

  // 3. Tight-spread linear buckets include unit label
  const tightRows = [10, 10.5, 11, 11.2, 11.8].map((price, i) => ({
    ...makeListing('tb' + i, price, 'exalted', new Date(NOW).toISOString()),
    account: 'Seller' + i,
  }))
  const tightAnalysis = analyzePriceCheck(sampleResult(tightRows), draft, null, 'Exalted Orb', NOW)
  assert.ok(tightAnalysis.buckets.every(b => /Ex$/.test(b.label)))

  // 4. fixedBounds properties excluded from relaxation suggestions
  const fixedDraft = {
    ...draft,
    properties: [{ key: 'area_level' as const, group: 'map_filters' as const, label: 'Area Level', unit: '' as const, kind: 'integer' as const, rolled: 80, min: 80, max: 80, enabled: true, fixedBounds: { min: 80, max: 80 } }],
  }
  assert.ok(!buildRelaxationSuggestions(fixedDraft, 0).some(r => r.label.includes('Area Level')))

  // 5. Desk local scope note stays before "Submitted Trade search:" and preserves stale warning
  const staleBundle = {
    league: 'Forbidden Rites',
    market: null,
    snapshots: [{
      league: 'Forbidden Rites', category: 'Currency', primary: 'exalted', primary_name: 'Exalted Orb',
      observed_at: NOW - 3 * 3_600_000, valid_until: NOW - 3_600_000,
      quotes: [{ id: 'divine', name: 'Divine Orb', price: 150, trend: [] }],
    }],
  }
  const mixedRows = [
    makeListing('m1', 1, 'divine', new Date(NOW).toISOString()),
    makeListing('m2', 140, 'exalted', new Date(NOW).toISOString()),
  ]
  const deskResult = {
    ...sampleResult(mixedRows),
    league: 'Forbidden Rites',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/sample',
  }
  const deskDraft = { ...draft, league: 'Forbidden Rites' }
  const desk = analyzeDesk(deskResult, deskDraft, staleBundle, 'Exalted Orb', { ...newDesk(), excluded: ['m2'] }, NOW)
  assert.equal(desk.conversionStale, true)
  const copy = desk.copyText ?? ''
  const scopeIdx = copy.indexOf('fetched')
  const urlIdx = copy.indexOf(' | Submitted Trade search: ')
  assert.ok(scopeIdx > 0 && urlIdx > scopeIdx, copy)
  const board = renderDeskBoardContent({
    prefix: 'ov-pc', mode: 'compact', draft: deskDraft, resultDraft: deskDraft, result: deskResult,
    leagues: [], loading: false, dirty: false, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: staleBundle, defaultCurrency: 'Exalted Orb',
  })
  assert.match(board, /stale|old/i)
})

test('Round 2 price check regressions: idle pinned banner uses -restore, Forgemarks ninja route, non-self fractional price, and Ctrl/Alt number edit guard', async () => {
  const { ninjaReference } = await import('../src/references')
  const { buildEconomyTable } = await import('../src/economy-model')
  const { createEconomyPricePresenter } = await import('../src/economy-price-presentation')
  const { numberEditor } = await import('../src/overlay-number-edit')

  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const pinnedDesk = {
    ...newDesk(),
    pin: { draft, median: 15, currency: 'Exalted Orb' as const, unit: 'Ex', count: 3, at: NOW - 60_000 },
  }
  const idleBoard = renderDeskBoardContent({
    prefix: 'ov-pc', mode: 'compact', draft, desk: pinnedDesk,
    leagues: [], loading: false, dirty: false, filtersOpen: true, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(idleBoard, /data-action="ov-pc-restore"/)
  assert.doesNotMatch(idleBoard, /data-action="ov-pc-reuse-pin"/)

  const idleFull = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft, desk: pinnedDesk,
    leagues: [], loading: false, dirty: false, filtersOpen: true, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(idleFull, /data-action="wb-pc-restore"/)
  assert.doesNotMatch(idleFull, /data-action="wb-pc-reuse-pin"/)

  assert.equal(ninjaReference('Standard', 'Forgemarks', { details_id: 'forgemark-of-fire' }).url, 'https://poe.ninja/poe2/economy/standard/forgemarks/forgemark-of-fire')

  const econSettings = {
    snapshots: [{
      league: 'Standard', category: 'Currency', primary: 'exalted', primary_name: 'Exalted Orb',
      observed_at: NOW, valid_until: NOW + 60_000,
      rates: { chaos: 0.1 },
      quotes: [{ id: 'exalted', name: 'Exalted Orb', price: 1, trend: [] }],
    }],
    league: 'Standard', quote: 'Exalted Orb', now: NOW,
  }
  const exRow = buildEconomyTable(econSettings).rows.find(r => r.name === 'Exalted Orb')!
  const presented = createEconomyPricePresenter(econSettings)(exRow)
  assert.ok(presented)
  assert.equal(presented.quote, 'Chaos Orb')

  const editor = numberEditor({} as HTMLElement, () => {}, () => {})
  const modEvent = { key: '1', ctrlKey: true, altKey: false, metaKey: false, preventDefault() { throw new Error('should not intercept Ctrl+1') } } as unknown as KeyboardEvent
  assert.equal(editor.handleKey(modEvent), false)
})

test('class defaults use matched effects selectively and preserve the manual rows', () => {
  const examples: [string, string[], string[]][] = [
    ['Gloves', ['15% increased Attack Speed', 'Adds 10 to 16 Cold Damage to Attacks', '+150 to Accuracy Rating'], ['681332047']],
    ['Foci', ['+2 to Level of all Spell Skills', '60% increased Spell Damage', '15% increased Cast Speed'], ['124131830', '2974417149']],
    ['Belts', ['Charm Slots: 3', '--------', '+50 to maximum Life'], ['1416292992', 'total_life']],
    ['Helmets', ['+2 to Level of all Minion Skills', '20% increased Rarity of Items found'], ['2162097452']],
    ['Rings', ['Adds 9 to 15 Fire Damage to Attacks', '15% increased Cast Speed', '+40 to Intelligence'], ['1573130764']],
    ['Shields', ['+2% to all Maximum Elemental Resistances', '+60 to maximum Life'], ['1978899297', 'total_life']],
    ['Quivers', ['+2 to Level of all Projectile Skills', '12% increased Attack Speed', '+22 to Dexterity'], ['1202301673', '681332047']],
    ['Bows', ['Physical Damage: 10-20', 'Attacks per Second: 1.50', '--------', 'Bow Attacks fire an additional Arrow',
      '+4 to Level of all Projectile Skills', '30% increased Physical Damage'], ['3885405204']],
    ['Wands', ['+4 to Level of all Spell Skills', '75% increased Spell Damage', '19% increased Cast Speed'], ['124131830', '2974417149']],
    ['Sceptres', ['Spirit: 125', '--------', '+4 to Level of all Minion Skills', 'Minions deal 60% increased Damage'], ['2162097452', '1589917703']],
    ['Relics', ['20% increased maximum Honour', '+20% to Honour Resistance', '+10 to Strength'], ['3970123360', '2287831219']],
    ['Precursor Tablets', ['Uses Remaining: 8', '--------', '20% increased Quantity of Items found in your Maps',
      '15% increased Rarity of Items found in your Maps'], ['number_of_uses_remaining', '2390685262']],
  ]
  for (const [slot, lines, ids] of examples) {
    const item = rare(slot, 'Test Base', ...lines)
    const draft = buildPriceCheckDraft(item)
    const active = draft.stats.filter(s => s.enabled)
    assert.equal(active.length, ids.length, slot)
    const filters = statGroups(compilePriceCheckQuery(draft).payload).flatMap(g => g.filters)
    for (const id of ids) assert.ok(filters.some(f => f.id.endsWith('_' + id)), slot + ' ' + id)
    const off = applyPriceCheckDraftControl(draft, item, 'bulk', 'none')!.draft
    assert.equal(off.stats.length, draft.stats.length)
    assert.ok(off.stats.every(s => !s.enabled))
    assert.deepEqual(applyPriceCheckDraftControl(off, item, 'reset')!.draft.stats, draft.stats)
  }
})

test('currency selection uses the cheapest independent ask and ignores bad price tokens and malformed dates', () => {
  const draft = buildPriceCheckDraft(rare('Rings', 'Ruby Ring', '+60 to maximum Life'), 'Forbidden Rites')
  const ask = (id: string, n: number, unit: string) => makeListing(id, n, unit, new Date(NOW).toISOString())
  const cheap = ask('a', 30, 'exalted')
  const costly = { ...ask('b', 2, 'divine'), account: cheap.account }
  const rows = [cheap, costly, ask('c', 1, 'divine'), ask('x', 10, ' '), ask('y', 10, '  '),
    ask('z', 4, '??'), ask('u', NaN, 'exalted')]
  for (const listings of [rows, [...rows].reverse()]) {
    const result = { ...sampleResult(listings), league: draft.league }
    const a = analyzePriceCheck(result, draft, marketBundle(), 'Exalted Orb', NOW)
    assert.equal(a.displayCurrency, 'Exalted Orb')
    assert.equal(a.median, 90)
    assert.equal(a.unpricedCount, 4)
    assert.equal(sellerTradeUrl(result, 'x'), undefined)
  }
  for (const indexed of ['1', '2026-12-06', '2026-02-30T01:00:00Z']) {
    const a = analyzePriceCheck(sampleResult([{ ...cheap, indexed }]), draft, null, 'Exalted Orb', NOW)
    assert.equal(a.listings[0].ageLabel, '\u2014')
  }
})

test('DPS targets use projected quality while listing deltas use copied DPS and incomplete data stays optional', () => {
  const bow = (...lines: string[]) => buildPriceCheckDraft(rare('Bows', 'Gemini Bow', 'Physical Damage: 90-110', ...lines))
  const draft = bow('Attacks per Second: 2.00')
  assert.equal(draft.properties.find(p => p.key === 'pdps')?.rolled, 240)
  const row = { ...makeListing('a', 1, 'exalted', new Date(NOW).toISOString()), pdps: 210 }
  assert.equal(propertyDeltas(draft, row).find(p => p.label === 'Physical DPS')?.delta, 10)
  for (const lines of [['Attacks per Second: 2.00oops'], ['Attacks per Second: -1.00'],
    ['Attacks per Second: 2', 'Fire Damage: 20-40', 'Elemental Damage: 20-40 (Fire)']]) {
    assert.ok(!bow(...lines).properties.some(p => p.key.endsWith('dps')))
  }
})

test('unverified, fixed and contradictory rolls stay out of defaults', () => {
  for (const roll of ['78', '78(78-78)', '99(40-80)']) {
    const unique = parseItem('Item Class: Belts\nRarity: Unique\nIngenuity\nUtility Belt\n--------\n' +
      roll + '% increased Bonuses gained from Equipped Rings')
    assert.ok(buildPriceCheckDraft(unique).stats.every(s => !s.enabled))
  }
  const tablet = rare('Precursor Tablets', 'Breach Precursor Tablet', 'Uses Remaining: 10', '--------', '3 uses remaining')
  assert.ok(!buildPriceCheckDraft(tablet).stats.some(s => s.key === 'pseudo:uses-remaining'))
  const malformed = rare('Belts', 'Utility Belt', 'Charm Slots: 3.5', 'Armour: -250', 'Spirit: 56oops')
  const draft = buildPriceCheckDraft(malformed)
  assert.ok(!draft.stats.some(s => s.enabled) && !draft.properties.some(p => p.enabled))
  const invalid = { ...sampleResult([makeListing('a', 10, 'exalted', new Date(NOW).toISOString())]), fetched_at: NaN }
  const a = analyzePriceCheck(invalid, draft, null, 'Exalted Orb', NOW)
  assert.equal(a.logPayload, undefined)
  assert.match(a.copyText!, /Check time unknown/)
})

test('Trade variants keep signed rolls, fixed numbers and area wording separate', async () => {
  const {default: variants} = await import('../src/price-variants.json')
  assert.ok(Object.keys(variants).length >= 150)
  for (const [phrase,[suffix, ,mode,sign]] of Object.entries(variants)) {
    const text = phrase.replace('#','17')
    const origin = mode === 'implicit-presence' ? 'implicit' : mode === 'relic-presence' ? 'sanctum' : 'explicit'
    const item = origin === 'sanctum' ? rare('Relics','Urn Relic',text) :
      rare(String(mode).startsWith('area') ? 'Waystones' : 'Rings', 'Test Base', '{ ' + origin + ' Modifier }', text)
    const presence = String(mode).endsWith('presence')
    const rows = matchItemModifiers(item).filter(s => !s.isPseudo)
    assert.equal(rows.length, 1, text)
    assert.deepEqual(rows[0].exactIds, [origin + '.' + suffix], text)
    assert.equal(rows[0].rolled, presence ? undefined : Number(sign) * 17, text)
    assert.equal(Boolean(rows[0].presenceOnly), presence, text)
    assert.deepEqual(collectUnmatchedModifiers(item), [], text)
  }
  const item = rare('Rings','Gold Ring','Lose 4 Life per Enemy Hit with Attacks',
    'Every 3 seconds, Consume a nearby Corpse to Lose 8% of maximum Life',
    '14% increased Quantity of Items found', 'Every 6 seconds, Consume a nearby Corpse to Lose 8% of maximum Life')
  const rows = matchItemModifiers(item)
  assert.equal(rows.find(s => s.exactIds.includes('explicit.stat_2797971005'))?.rolled,-4)
  assert.equal(rows.find(s => s.exactIds.includes('explicit.stat_3764198549'))?.rolled,-8)
  assert.equal(collectUnmatchedModifiers(item).length,2)
})

test('Charm maximum charges are distinct from charges gained and per-use changes', () => {
  const charm = rare('Charms','Silver Charm','51(47-54)% increased Charges','40% increased Charges gained',
    '15% reduced Charges per use. -1% to this value when used','--------',
    'Used automatically when condition is met. Can only hold charges while in belt. Refill at Wells or by killing monsters.')
  const d = buildPriceCheckDraft(charm)
  const max = d.stats.find(s => s.exactIds.includes('explicit.stat_1366840608'))!
  assert.equal(max.rolled,51)
  assert.deepEqual(max.tierRange,[47,54])
  assert.equal(d.stats.find(s => s.exactIds.includes('explicit.stat_3196823591'))?.rolled,40)
  assert.equal(d.stats.find(s => s.exactIds.includes('explicit.stat_388617051'))?.rolled,-15)
  assert.deepEqual(d.unmatchedModifiers,[])
  assert.deepEqual(collectUnmatchedModifiers(rare('Rings','Gold Ring','51% increased Charges')),['51% increased Charges'])
  assert.equal(collectUnmatchedModifiers(rare('Charms','Silver Charm','51% increased Charges (implicit)')).length,1)
})

test('Legacy options remain distinct and only complete known flavour sections are ignored', () => {
  const lines = ['Item Class: Belts','Rarity: Unique','Mageblood','Utility Belt','--------',
    'Legacy of Gold(...) — Unscalable Value','Legacy of Jade(…)','Legacy of Fake(...)','--------',
    'Rivers of power coursed through their veins.', 'Now, that power is yours, for good or ill.']
  const d = buildPriceCheckDraft(parseItem(lines.join('\n')))
  assert.deepEqual(d.unmatchedModifiers,['Legacy of Fake(...)'])
  d.stats.forEach(s => s.enabled = true)
  const groups = statGroups(compilePriceCheckQuery(d).payload)
  for (const n of [5,7]) {
    assert.ok(groups.some(g => g.filters.some(f => f.id === 'explicit.stat_264262054|' + n && !f.value)))
  }
  assert.equal(collectUnmatchedModifiers(parseItem(lines.slice(0,-1).join('\n'))).length,2)
})

test('presence filters never claim a numeric count and level-less skills stay informational', () => {
  const singular = buildPriceCheckDraft(rare('Crossbows','Siege Crossbow','Loads an additional bolt'))
  assert.equal(singular.stats.find(s => s.exactIds.includes('explicit.stat_1967051901'))?.presenceOnly,true)
  const draft = buildPriceCheckDraft(rare('Crossbows','Siege Crossbow','Loads 2(1-2) additional bolts'))
  const bolt = draft.stats.find(s => s.presenceOnly)!
  assert.equal(bolt.enabled,false)
  assert.equal(bolt.tierRange,undefined)
  assert.equal(bolt.rolled,undefined)
  Object.assign(bolt,{enabled:true,min:2,max:2})
  const compiled = compilePriceCheckQuery(draft)
  const filter = statGroups(compiled.payload).flatMap(g => g.filters).find(f => f.id === 'explicit.stat_1967051901')
  assert.ok(filter && !filter.value)
  assert.match(compiled.summary,/Presence only, any roll/)
  const html = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft, dirty: false, leagues: [], loading: false, filtersOpen: true,
    cooldownRemainingSecs: 0, desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(html,/Presence only/)
  assert.match(html,/Any roll/)
  const shield = buildPriceCheckDraft(rare('Targes','Polished Targe','Grants Skill: Parry','Grants Skill: Unknown Skill'))
  assert.deepEqual(shield.unindexedSkills,['Grants Skill: Parry'])
  assert.deepEqual(shield.unmatchedModifiers,['Grants Skill: Unknown Skill'])
  assert.ok(!shield.stats.some(s => s.pool === 'skill'))
  assert.match(compilePriceCheckQuery(shield).summary,/Parry \(no level, not filtered\)/)
})

test('Relic, Waystone and rune aliases preserve origin even when a suffix is shared', () => {
  const relic = rare('Relics','Urn Relic','12% increased Monster Damage','Players have +8% to All Resistances')
  const map = rare('Waystones','Waystone (Tier 5)','Monster Level: 78','Magic Monsters: +30%','Rare Monsters: +71%',
    '--------','12% increased Monster Damage','9% reduced Effectiveness of Monsters in your Maps',
    '--------','Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.')
  const stat = (item: ReturnType<typeof rare>, id:string) => matchItemModifiers(item).find(s => s.exactIds.includes(id))
  assert.equal(stat(relic,'sanctum.stat_1890519597')?.rolled,12)
  assert.equal(stat(relic,'sanctum.stat_3128852541')?.rolled,8)
  assert.equal(stat(map,'explicit.stat_1890519597')?.rolled,12)
  assert.equal(stat(map,'explicit.stat_2065500219')?.rolled,-9)
  assert.deepEqual(collectUnmatchedModifiers(map),[])
  assert.equal(map.properties['Monster Level'],'78')
  const rune = rare('Bows','Heavy Bow','14% reduced Attack Damage against Rare or Unique (rune)')
  assert.equal(stat(rune,'rune.stat_2077615515')?.rolled,-14)
  const uncertain = rare('Rings','Ruby Ring','Chance to Block Attack Damage is Unlucky','You can only Socket 2 Emerald Jewels in this item')
  assert.equal(collectUnmatchedModifiers(uncertain).length,2)
})

test('live Trade wording preserves the fixed Abyss cap, timer seconds and rune sign', () => {
  const tablet = buildPriceCheckDraft(rare('Precursor Tablets','Abyss Tablet',
    'Abyssal Monsters have 11% increased Effectiveness for each closed Pit'))
  const effect = tablet.stats.find(s => s.exactIds.includes('explicit.stat_664606484'))!
  assert.equal(effect.rolled,11)
  effect.enabled = true
  const html = renderListingModsDrawer({...makeListing('tablet',1,'exalted',new Date(NOW).toISOString()),
    explicit_mods:['Abyssal Monsters have 13% increased Effectiveness for each closed Pit, up to 100%']},'ov-pc',tablet)
  assert.match(html,/up to 100% <b class="pc-mod-delta is-up"[^>]*>\+2%/)
  for (const [text,n] of [['1 second',1],['3 seconds',3]] as const) {
    const item = rare('Precursor Tablets','Delirium Tablet','Slaying Rare Monsters in your Maps pauses the Delirium Mirror Timer for ' + text)
    assert.equal(matchItemModifiers(item).find(s=>s.exactIds.includes('explicit.stat_2323782229'))?.rolled,n)
  }
  const rune = "5% to amount of Damage Prevented by Deflection if you haven't Deflected a Hit Recently"
  assert.equal(matchItemModifiers(rare('Body Armours','Test',rune+' (rune)')).find(s=>s.pool==='rune')?.rolled,5)
  assert.deepEqual(collectUnmatchedModifiers(rare('Rings','Test',rune)),[rune])
})

test('do not mix Guard percentage with seconds or assume an unverified fractional Rage delay', () => {
  const guard = 'Gain Guard equal to 75% of Current Runic Ward for 10 seconds when Effect ends'
  for (const item of [rare('Life Flasks','Test',guard),
    rare('Helmets','Test','Inherent Rage loss starts 4.7 seconds later (desecrated)')]) {
    const stat = buildPriceCheckDraft(item).stats.find(s=>s.presenceOnly)!
    assert.equal(stat.rolled,undefined)
    assert.equal(stat.enabled,false)
  }
  for (const line of ['Attacks cannot inflict Bleeding (implicit)','Players fire 2 additional Projectiles',
    'Chance to Block Attack Damage is Unlucky','Has 3 to 5 Fire damage, 2 to 4 per Boss\'s Face Broken']) {
    assert.equal(collectUnmatchedModifiers(rare('Rings','Test',line)).length,1,line)
  }
})

import listingPhrases from '../src/listing-phrases.json'
import { listingTextRule } from '../src/listing-text'

test('every reviewed listing phrase survives item copy and matches only complete text', () => {
  assert.equal(new Set(listingPhrases).size, 45)
  const row = makeListing('local', 3, 'exalted', new Date(NOW).toISOString())
  const missed = []
  for (const phrase of listingPhrases) {
    const line = phrase.replaceAll('#', '7')
    const draft = buildPriceCheckDraft(rare('Rings', 'Gold Ring', line), 'Standard')
    if (!draft.listingFilters?.length) { missed.push(line); continue }
    assert.equal(listingTextRule(draft.listingFilters), undefined)
    const active = updatePriceCheckCheckbox(draft, 'stat', 'local:0', true)
    const rule = listingTextRule(active.listingFilters)!
    assert.ok(rule.matches({ ...row, explicit_mods: [line] }), line)
    for (const other of listingPhrases) {
      if (other === phrase) continue
      assert.ok(!rule.matches({ ...row, explicit_mods: [other.replaceAll('#', '7')] }), phrase + ' vs ' + other)
    }
    assert.ok(!rule.matches({ ...row, explicit_mods: [line + ' during flask effect'] }), line)
    assert.ok(!rule.matches({ ...row, explicit_mods: [] }), line)
    if (phrase.includes('#')) {
      const changed = { ...row, implicit_mods: [line.replace('7', '8')] }
      assert.ok(!rule.matches(changed))
      const loose = listingTextRule(updatePriceCheckCheckbox(active, 'stat', 'local-roll:0', false).listingFilters)!
      assert.ok(loose.matches(changed))
      if (line.includes('4 additional Pits')) {
        assert.ok(!loose.matches({ ...row, explicit_mods: [line.replace('4 additional', '3 additional')] }))
      }
      if (line.indexOf('7') !== line.lastIndexOf('7')) {
        const differentLast = { ...row, explicit_mods: [line.slice(0, line.lastIndexOf('7')) + '8' + line.slice(line.lastIndexOf('7') + 1)] }
        assert.ok(!rule.matches(differentLast))
        assert.ok(loose.matches(differentLast))
      }
      assert.ok(!loose.matches({ ...row, implicit_mods: [line.replace('7', '-7')] }))
    }
  }
  assert.deepEqual(missed, [])
})

test('local requirements intersect before seller selection and estimates, keeping Trade candidates intact', () => {
  const first = '16% more Immobilisation buildup'
  const second = 'Chance to Block Attack Damage is Unlucky'
  const initial = buildPriceCheckDraft(rare('Rings', 'Gold Ring', first, second), 'Standard')
  const draft = updatePriceCheckCheckbox(updatePriceCheckCheckbox(initial,'stat','local:0',true),'stat','local:1',true)
  assert.equal(broadenComparison(draft), undefined)
  assert.deepEqual(compilePriceCheckQuery(draft).payload, compilePriceCheckQuery({ ...initial, collapseByAccount: false }).payload)
  const listing = (price: number, ...mods: string[]) => ({
    ...makeListing(String(price), price, 'exalted', new Date(NOW).toISOString()), explicit_mods: mods, account: 'same',
  })
  const page = sampleResult([listing(1,first),listing(2,first,second.replace('Unlucky','Lucky')),
    listing(3,first.replace('more','less'),second),listing(4)])
  const empty = analyzePriceCheck(page,draft,null,'Exalted Orb',NOW)
  assert.equal(empty.median, undefined)
  assert.equal(empty.copyText, undefined)
  assert.equal(empty.logPayload, undefined)
  const more = sampleResult([...page.listings,listing(9,first,second),listing(11,first,second)])
  const a = analyzeDesk(more,draft,null,'Exalted Orb',newDesk(),NOW)
  assert.equal(a.median,9)
  assert.equal(a.fetchedCount,2)
  assert.equal(more.listings.length,6)
  assert.match(a.copyText!, /matched 2 of 6 checked/)
  assert.match(a.logPayload!.text, /Trade link is broader/)
})

test('indexed shared Trade IDs require their own wording before pricing', () => {
  const wind = 'Wind Skills which can be boosted by Elemental Ground Surfaces count\nas being boosted by '
  const cases = [
    [wind + 'Chilled Ground', wind + 'Shocked Ground'],
    ['Wind Skills which can be boosted by Elemental Ground Surfaces have 40% chance\nto count as being boosted by Ignited Ground',
      listingPhrases[32].replaceAll('#', '40')],
    ['Physical Damage of Enemies Hitting you is Lucky', 'Physical Damage of Enemies Hitting you is Unlucky'],
    ['Lightning Damage of Enemies Hitting you is Lucky', 'Lightning Damage of Enemies Hitting you is Unlucky'],
    ['Lightning Damage of Enemies Hitting you is Lucky during effect', 'Lightning Damage of Enemies Hitting you is Unlucky during effect'],
    ['Damage of Enemies Hitting you is Unlucky while you are on Low Life', 'Damage of Enemies Hitting you is Lucky while you are on Low Life'],
    ['Cannot cause Immobilisation buildup', '16% more Immobilisation buildup'],
    ['Cursed Enemies you kill have a 6% chance to explode, dealing a quarter of their maximum Life as Chaos damage',
      'Cursed Enemies killed by you, or by Allies in your Presence, have a 6% chance to explode, dealing a quarter of their maximum Life as Chaos damage'],
    ['You can only Socket 1 Ruby Jewel in this item', 'You can only Socket 1 Sapphire Jewel in this item'],
    ["Has 8 to 12 Physical damage, +3 to +4 per Boss's Face Broken", "Has 9 to 14 Fire damage, +3 to +5 per Boss's Face Broken"],
    ['Chance to Block Damage is Lucky', 'Chance to Block Attack Damage is Unlucky'],
    ['Monsters fire 2 additional Projectiles', 'Players and Monsters fire 2 additional Projectiles'],
    ['Abyss Pits in Map are twice as likely to have Rewards', 'Abyss Pits in Map always have Rewards'],
    ['Map has 20% chance to contain four additional Abysses', 'Abysses have a 20% chance to contain 4 additional Pits'],
    ['Delirium Encounters in Map are 16% more likely to spawn Unique Bosses', '16% increased chance to manifest additional Unique Boss Shards within Delirium Fog'],
    ['Critical Hit chance is Lucky against Parried enemies', 'Critical Hit chance is Unlucky against Parried enemies', 'rune'],
    ['Attacks have 20% chance to inflict Bleeding', 'Attacks cannot inflict Bleeding', 'implicit'],
  ]
  for (const [right, wrong, pool = 'explicit'] of cases) {
    const initial = buildPriceCheckDraft(rare('Rings', 'Gold Ring', right + (pool === 'explicit' ? '' : ' (' + pool + ')')), 'Standard')
    const stat = initial.stats[0]
    assert.ok(stat, right)
    const draft = updatePriceCheckCheckbox(initial, 'stat', stat.key, true)
    const compiled = compilePriceCheckQuery(draft)
    assert.ok(JSON.stringify(compiled.payload).includes(stat.ids[0]), right)
    assert.ok(!JSON.stringify(compiled.payload).includes('collapse'), right)
    const listing = (n: number, line: string, origin = pool) => ({
      ...makeListing(String(n), n, 'exalted', new Date(NOW).toISOString()),
      matched_hashes: stat.ids, [origin + '_mods']: [line],
    })
    const result = sampleResult([listing(1, wrong), listing(2, right, 'crafted'), listing(3, ''), listing(8, right)])
    const analysis = analyzeDesk(result, draft, null, 'Exalted Orb', newDesk(), NOW)
    assert.equal(analysis.median, 8, right)
    assert.equal(analysis.fetchedCount, 1, right)
    assert.equal(analysis.listings[0].raw.id, '8')
    assert.equal(broadenComparison(draft), undefined)
    assert.equal(listingTextRule(undefined, [{ ...stat, enabled: false }]), undefined)
  }
})

test('Base only preset clears enabled listingFilters', () => {
  const initial = buildPriceCheckDraft(rare('Rings', 'Gold Ring', 'Chance to Block Damage is Lucky'), 'Standard')
  const stat = initial.stats[0]
  assert.ok(stat)
  const enabled = updatePriceCheckCheckbox(initial, 'stat', stat.key, true)
  assert.ok(enabled.stats.some(s => s.enabled && s.key === stat.key))
  const withListingFilter = { ...enabled, listingFilters: [{ text: 'Chance to Block Damage is Lucky', enabled: true, exact: true }] }
  const baseOnly = applyPriceCheckDraftControl(withListingFilter, undefined, 'bulk', 'base')
  assert.ok(baseOnly)
  assert.ok((baseOnly.draft.listingFilters ?? []).every(f => !f.enabled))
})

test('relaxations suggest clearing listing age and switching to Smart match; reusePinnedDeskSettings works after Clear results', async () => {
  const { buildRelaxationSuggestions } = await import('../src/price-check')
  const draft = buildPriceCheckDraft(rare('Rings', 'Ruby Ring', '+75 to maximum Life'), 'Standard')
  const exact = applyPriceCheckDraftControl(draft, undefined, 'bulk', 'exact-modifiers')!.draft
  const withAge = { ...exact, boundMode: 'min-only' as const, tradeOptions: { ...exact.tradeOptions, listed: '1day' as const }, currency: '' as const, corrupted: 'any' as const, status: 'any' as const, matchBase: false }
  const rels = buildRelaxationSuggestions(withAge, 0)
  assert.ok(rels.some(r => r.kind === 'clear-listed'))
  assert.ok(rels.some(r => r.kind === 'smart-match'))

  const result = sampleResult([
    makeListing('a', 10, 'divine', new Date(NOW).toISOString()),
    makeListing('b', 12, 'divine', new Date(NOW).toISOString()),
  ])
  const desk = { ...newDesk(), sample: 'day' as const, unit: 'Divine Orb' as const, includeLow: true, onePerSeller: false, excluded: ['a'] }
  const analysis = analyzeDesk(result, draft, null, 'Exalted Orb', desk, NOW)
  const pinned = pinDeskEstimate(result, draft, desk, analysis)
  const cleared = { ...newDesk(), pin: pinned.pin }
  const restored = reusePinnedDeskSettings(undefined, cleared)
  assert.equal(restored.sample, 'day')
  assert.equal(restored.unit, 'Divine Orb')
  assert.equal(restored.includeLow, true)
  assert.equal(restored.onePerSeller, false)
  assert.deepEqual(restored.excluded, [])
})

test('price breakdown conserves every fetched listing with zero double counting across all exclusion stages', () => {
  const draft0 = buildPriceCheckDraft(rare('Rings', 'Gold Ring', '16% more Immobilisation buildup'), 'Forbidden Rites')
  const draft = updatePriceCheckCheckbox(draft0, 'stat', 'local:0', true)
  const freshIso = new Date(NOW - 2 * 3_600_000).toISOString()
  const oldIso = new Date(NOW - 96 * 3_600_000).toISOString()
  const staleBundle = {
    league: 'Forbidden Rites',
    market: null,
    snapshots: [{
      league: 'Forbidden Rites', category: 'Currency', primary: 'exalted', primary_name: 'Exalted Orb',
      observed_at: NOW - 3 * 3_600_000, valid_until: NOW - 3 * 3_600_000,
      quotes: [{ id: 'divine', name: 'Divine Orb', price: 150, trend: [] }],
    }],
  }
  const mod = ['16% more Immobilisation buildup']
  const rows: TradeListing[] = [
    // Manually excluded AND old (must count ONLY as manuallyExcluded)
    { ...makeListing('man-old', 50, 'exalted', oldIso), account: 'A', explicit_mods: mod },
    // Filtered out by Last 24h sample filter
    { ...makeListing('old-out', 55, 'exalted', oldIso), account: 'B', explicit_mods: mod },
    // Filtered out by local listing text
    { ...makeListing('txt-out', 60, 'exalted', freshIso), account: 'C', explicit_mods: ['+10 to Strength'] },
    // Both gone AND unpriced (must count ONLY as unavailable)
    { ...makeListing('gone-unpriced', 1, 'exalted', freshIso), price_amount: null, price_currency: null, account: 'D', gone: true, explicit_mods: mod },
    // Unpriced
    { ...makeListing('unpriced', 1, 'exalted', freshIso), price_amount: null, price_currency: null, account: 'E', explicit_mods: mod },
    // Unconvertible currency
    { ...makeListing('unconv', 5, 'mirror-shard', freshIso), account: 'F', explicit_mods: mod },
    // Stale rate conversion (excluded because 4+ independent fresh sellers exist)
    { ...makeListing('stale-rate', 1, 'divine', freshIso), account: 'G', explicit_mods: mod },
    // Low outlier (< 55% of next seller)
    { ...makeListing('low-out', 10, 'exalted', freshIso), account: 'H', explicit_mods: mod },
    // Repeat seller (higher ask from Seller 'I')
    { ...makeListing('rep-hi', 120, 'exalted', freshIso), account: 'I', explicit_mods: mod },
    // Included known sellers (4) + anonymous (1)
    { ...makeListing('ok-1', 100, 'exalted', freshIso), account: 'I', explicit_mods: mod },
    { ...makeListing('ok-2', 105, 'exalted', freshIso), account: 'J', explicit_mods: mod },
    { ...makeListing('ok-3', 110, 'exalted', freshIso), account: 'K', explicit_mods: mod },
    { ...makeListing('ok-4', 115, 'exalted', freshIso), account: 'L', explicit_mods: mod },
    { ...makeListing('ok-anon', 112, 'exalted', freshIso), account: '   ', explicit_mods: mod },
  ]
  const result = {
    ...sampleResult(rows),
    league: 'Forbidden Rites',
    trade_url: 'https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites/sample',
  }
  const desk = { ...newDesk(), sample: 'day' as const, excluded: ['man-old', 'non-existent-stale-id'] }
  const a = analyzeDesk(result, draft, staleBundle, 'Exalted Orb', desk, NOW)
  const ex = a.exclusions
  assert.deepEqual(ex, {
    rawFetched: 14,
    manuallyExcluded: 1,
    sampleFiltered: 1,
    textFiltered: 1,
    unavailable: 1,
    unpriced: 1,
    unconvertible: 1,
    staleRate: 1,
    lowOutlier: 1,
    repeatSeller: 1,
    included: 5,
  })
  const sum = ex.manuallyExcluded + ex.sampleFiltered + ex.textFiltered + ex.unavailable +
    ex.unpriced + ex.unconvertible + ex.staleRate + ex.lowOutlier + ex.repeatSeller + ex.included
  assert.equal(sum, ex.rawFetched)
  assert.deepEqual(a.sellerBreakdown, { known: 4, anonymous: 1 })
  assert.equal(a.copyText?.includes('1 hidden'), true)
  assert.equal(a.copyText?.includes('2 hidden'), false)
  assert.match(a.copyText!, /4 known sellers, 1 anonymous/)
  assert.match(a.copyText!, /Submitted Trade search: https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Forbidden%20Rites\/sample$/)
  assert.doesNotMatch(a.copyText!, /Last 24h median:/)

  // Both desktop and HUD render the accessible breakdown with exact counts
  const hud = renderDeskBoardContent({
    prefix: 'ov-pc', mode: 'compact', draft, resultDraft: draft, result, desk,
    leagues: [], loading: false, dirty: false, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: staleBundle, defaultCurrency: 'Exalted Orb',
  })
  const full = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft, resultDraft: draft, result, desk,
    leagues: [], loading: false, dirty: false, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: staleBundle, defaultCurrency: 'Exalted Orb',
  })
  for (const html of [hud, full]) {
    assert.match(html, /class="pc-disclosure desk-notes pc-breakdown"/)
    assert.match(html, /aria-description="5 of 14 fetched asks counted, 9 excluded"/)
    assert.match(html, /aria-label="Listing exclusion breakdown"/)
    assert.match(html, /Manually excluded<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Outside Last 24h<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Filtered by listing text<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Unavailable \(gone\)<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Unpriced<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Unconverted \(Mirror Shard\)<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Stale currency rates<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Low outliers<\/dt><dd>−1<\/dd>/)
    assert.match(html, /Repeat sellers<\/dt><dd>−1<\/dd>/)
    assert.match(html, /4 known · 1 anonymous/)
    assert.match(html, /Counted in estimate<\/dt><dd>5<\/dd>/)
  }
})

test('recent 24h comparison uses the same unit, excludes unknown times, and handles invalid fetch time', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const recentIso = new Date(NOW - 4 * 3_600_000).toISOString()
  const boundaryIso = new Date(NOW - 86_400_000).toISOString()
  const oldIso = new Date(NOW - 80 * 3_600_000).toISOString()
  const futureIso = new Date(NOW + 3_600_000).toISOString()
  const rows: TradeListing[] = [
    { ...makeListing('r1', 100, 'exalted', recentIso), account: 'S1' },
    { ...makeListing('r2', 120, 'exalted', recentIso), account: 'S2' },
    { ...makeListing('r3', 140, 'exalted', recentIso), account: '   ' },
    { ...makeListing('b1', 80, 'exalted', boundaryIso), account: 'S3' },
    { ...makeListing('o1', 90, 'exalted', oldIso), account: 'S4' },
    { ...makeListing('u1', 150, 'exalted', 'not-a-date'), account: 'S5' },
    { ...makeListing('u2', 160, 'exalted', futureIso), account: 'S6' },
  ]
  const result = sampleResult(rows)
  const a = analyzeDesk(result, draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.equal(a.median, 120)
  assert.deepEqual(a.recent24h, {
    windowHours: 24,
    count: 3,
    olderCount: 2,
    unknownTimeCount: 2,
    knownSellers: 2,
    anonymous: 1,
    median: 120,
    deltaPct: 0,
  })
  assert.match(a.copyText!, /Last 24h median: 120 Ex \(3 asks, 2 unknown age excluded\)/)

  // Invalid fetch_at excludes all timestamps rather than inventing freshness
  const invalidFetch = analyzePriceCheck({ ...result, fetched_at: 0 }, draft, null, 'Exalted Orb', NOW)
  assert.equal(invalidFetch.recent24h.count, 0)
  assert.equal(invalidFetch.recent24h.unknownTimeCount, 7)
  assert.equal(invalidFetch.recent24h.median, undefined)
})

test('tiny and all-anonymous samples stay honest in UI and copyText without misleading labels', () => {
  const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Standard')
  const freshIso = new Date(NOW - 3_600_000).toISOString()

  // 0 counted asks explains blocker
  const emptyRes = sampleResult([
    { ...makeListing('x1', 1, 'exalted', freshIso), price_amount: null, price_currency: null },
    makeListing('x2', 5, 'mirror-shard', freshIso),
  ])
  const empty = analyzeDesk(emptyRes, draft, null, 'Exalted Orb', { ...newDesk(), unit: 'Exalted Orb' }, NOW)
  assert.match(empty.tinySampleNote ?? '', /1 unpriced, 1 unconverted/)
  assert.equal(empty.copyText, undefined)

  // 1 ask avoids "range" and "Sample median"
  const oneRes = sampleResult([{ ...makeListing('one', 25, 'exalted', freshIso), account: 'Solo' }])
  const one = analyzeDesk(oneRes, draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.match(one.copyText!, /25 Ex \(single ask/)
  assert.doesNotMatch(one.copyText!, /Sample median/)
  const oneHud = renderDeskBoardContent({
    prefix: 'ov-pc', mode: 'compact', draft, resultDraft: draft, result: oneRes, desk: newDesk(),
    leagues: [], loading: false, dirty: false, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(oneHud, /Single asking price/)
  assert.match(oneHud, /Single ask only \(25 Ex\)/)
  assert.match(oneHud, /Cheapest remaining ask per known account counts/)
  const oneFull = renderPriceCheckPanel({
    prefix: 'wb-pc', mode: 'full', draft, resultDraft: draft, result: oneRes, desk: newDesk(),
    leagues: [], loading: false, dirty: false, filtersOpen: false, cooldownRemainingSecs: 0,
    desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  })
  assert.match(oneFull, /<b>Single ask<\/b>/)

  // 4+ anonymous asks say "Seller accounts unlisted" instead of "Few distinct sellers"
  const anonRows = [10, 12, 14, 16].map((v, i) => ({
    ...makeListing('an' + i, v, 'exalted', freshIso), account: '',
  }))
  const anon = analyzeDesk(sampleResult(anonRows), draft, null, 'Exalted Orb', newDesk(), NOW)
  assert.equal(anon.reliability, 'Seller accounts unlisted')
  assert.deepEqual(anon.sellerBreakdown, { known: 0, anonymous: 4 })
  assert.match(anon.copyText!, /0 known sellers, 4 anonymous/)

  // Secondary warning (seller concentration / recent 24h / distinct sellers) still reaches copyText when priority reliability is Older asks
  const skewedRows = [
    ...Array.from({ length: 3 }, (_, i) => ({ ...makeListing('w' + i, 10, 'exalted', new Date(NOW - 96 * 3_600_000).toISOString()), account: 'Dominant' })),
    { ...makeListing('w3', 50, 'exalted', new Date(NOW - 96 * 3_600_000).toISOString()), account: 'Other1' },
    { ...makeListing('w4', 60, 'exalted', freshIso), account: 'Other2' },
  ]
  const skewed = analyzeDesk(sampleResult(skewedRows), draft, null, 'Exalted Orb', { ...newDesk(), onePerSeller: false }, NOW)
  assert.match(skewed.copyText!, /Older asks/)
  assert.match(skewed.copyText!, /One seller accounts for 3 of 5 comparable listings/)
  assert.match(skewed.copyText!, /3 distinct known sellers/)
  assert.match(skewed.copyText!, /Last 24h: 60 Ex \(1 ask\)/)
})
