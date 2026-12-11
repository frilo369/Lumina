import type { Item } from './items'
import { itemQuantity } from './intelligence'
import { countAffixes } from './modifiers'
import { requirementMeta, type UpgradeGoal } from './upgrade-goal'
import type { BudgetCurrency } from './craft-budget'
import { collectUnmatchedModifiers, coveredByTotal, matchItemModifiers, tradeStatScope, type PriceStatCategory, type TradeStatMatch } from './trade-stats'

export type SmartRangeKind = 'resist' | 'flat' | 'percent' | 'move' | 'level' | 'defense' | 'added'
export type TradeTolerance = 'tight' | 'fair' | 'wide'

export interface StatRange {
  min: number
  max?: number
}

export interface SmartStatFilter {
  id: string
  ids: string[]
  label: string
  value: StatRange
  priority: number
  unit?: '%' | ''
  scope: string
  defaultCandidate: boolean
}

export interface SmartTradeOptions {
  tolerance?: TradeTolerance
  selectedIds?: string[]
  includeDefense?: boolean
  includeDps?: boolean
  matchBase?: boolean
  corrupted?: 'any' | 'no' | 'yes'
}

export interface TradeCandidates {
  stats: SmartStatFilter[]
  defense?: { id: 'ar' | 'ev' | 'es'; label: string; value: StatRange }
  dps?: { label: string; value: StatRange }
  category?: string
  base?: string
}

export interface SmartTradeSearch {
  url: string
  summary: string
  filterCount: number
  query: Record<string, unknown>
}

export function smartRange(value: number, kind: SmartRangeKind, tolerance: TradeTolerance = 'fair'): StatRange {
  const clean = Math.abs(value)
  if (kind === 'level') return { min: Math.max(1, Math.round(clean)) }
  if (kind === 'move') {
    const rounded = Math.round(clean)
    const pad = tolerance === 'tight'
      ? Math.max(2, Math.round(clean * 0.1))
      : tolerance === 'wide'
        ? Math.max(7, Math.round(clean * 0.25))
        : 5
    return { min: Math.max(5, rounded - pad), max: rounded + pad }
  }
  if (kind === 'resist') {
    const pad = tolerance === 'tight'
      ? Math.max(2, Math.round(clean * 0.1))
      : tolerance === 'wide'
        ? Math.max(5, Math.round(clean * 0.25))
        : Math.max(3, Math.round(clean * 0.16))
    return { min: Math.max(1, Math.round(clean - pad)), max: Math.round(clean + pad) }
  }
  if (kind === 'flat') {
    const pad = tolerance === 'tight'
      ? Math.max(2, Math.round(clean * 0.1))
      : tolerance === 'wide'
        ? Math.max(6, Math.round(clean * 0.25))
        : Math.max(4, Math.round(clean * 0.14))
    return { min: Math.max(1, Math.round(clean - pad)), max: Math.round(clean + pad) }
  }
  if (kind === 'defense') {
    const pad = tolerance === 'tight'
      ? Math.max(5, Math.round(clean * 0.08))
      : tolerance === 'wide'
        ? Math.max(12, Math.round(clean * 0.25))
        : Math.max(8, Math.round(clean * 0.12))
    return { min: Math.max(1, Math.round(clean - pad)), max: Math.round(clean + pad) }
  }
  if (kind === 'added') {
    const pad = tolerance === 'tight'
      ? Math.max(1, Math.round(clean * 0.1))
      : tolerance === 'wide'
        ? Math.max(3, Math.round(clean * 0.25))
        : Math.max(2, Math.round(clean * 0.16))
    return { min: Math.max(1, Math.floor(clean - pad)), max: Math.ceil(clean + pad) }
  }
  const pad = tolerance === 'tight'
    ? Math.max(1, Math.round(clean * 0.1))
    : tolerance === 'wide'
      ? Math.max(3, Math.round(clean * 0.25))
      : Math.max(2, Math.round(clean * 0.16))
  return { min: Math.max(1, Math.round(clean - pad)), max: Math.round(clean + pad) }
}

const TRADE_CATEGORIES: Record<string, string> = {
  'one hand swords': 'weapon.onesword', 'two hand swords': 'weapon.twosword',
  'one hand axes': 'weapon.oneaxe', 'two hand axes': 'weapon.twoaxe',
  'one hand maces': 'weapon.onemace', 'two hand maces': 'weapon.twomace',
  'claws': 'weapon.claw', 'daggers': 'weapon.dagger', 'spears': 'weapon.spear', 'flails': 'weapon.flail',
  'quarterstaves': 'weapon.warstaff', 'talismans': 'weapon.talisman',
  'bows': 'weapon.bow', 'crossbows': 'weapon.crossbow',
  'wands': 'weapon.wand', 'sceptres': 'weapon.sceptre', 'staves': 'weapon.staff',
  'helmets': 'armour.helmet', 'body armours': 'armour.chest', 'body armour': 'armour.chest',
  'gloves': 'armour.gloves', 'boots': 'armour.boots', 'quivers': 'armour.quiver',
  'shields': 'armour.shield', 'foci': 'armour.focus', 'bucklers': 'armour.buckler',
  'amulets': 'accessory.amulet', 'amulet': 'accessory.amulet',
  'belts': 'accessory.belt', 'belt': 'accessory.belt',
  'rings': 'accessory.ring', 'ring': 'accessory.ring',
  'jewels': 'jewel', 'life flasks': 'flask.life', 'mana flasks': 'flask.mana', 'charms': 'flask.charm',
  'waystones': 'map.waystone', 'waystone': 'map.waystone',
  'tablets': 'map.tablet', 'precursor tablets': 'map.tablet', 'relics': 'sanctum.relic',
}


function parseFirstNumber(raw?: string): number | undefined {
  if (!raw) return undefined
  const match = raw.match(/((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/)
  if (!match) return undefined
  const num = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(num) && num > 0 ? num : undefined
}


function parseWaystoneTier(item: Item): number | undefined {
  const fromProp = parseFirstNumber(item.properties['Waystone Tier'] ?? item.properties['Map Tier'])
  if (fromProp) return Math.round(fromProp)
  const fromBase = /\bWaystone\s*\(Tier\s*(\d+)\)/i.exec(item.base ?? item.name)?.[1]
  return fromBase ? Number(fromBase) : undefined
}

const SMART_RANGE_BY_CATEGORY: Partial<Record<PriceStatCategory, SmartRangeKind>> = {
  skill_level: 'level',
  movement: 'move',
  resist: 'resist',
  pseudo_resist: 'resist',
  flat_life_mana: 'flat',
  attribute: 'flat',
  added_damage: 'added',
}

function extractSmartStats(item: Item, tolerance: TradeTolerance = 'fair'): SmartStatFilter[] {
  const stats = matchItemModifiers(item)
  const totalKeys = new Set(stats.filter(stat => stat.isPseudo).map(stat => stat.key))
  const seen = new Set<string>()
  return stats.flatMap(stat => {
    if (stat.rolled === undefined || stat.rolled <= 0) return []
    const firstId = stat.ids[0]
    const alternateId = stat.exactIds[0] ?? stat.key
    const id = !seen.has(firstId) ? firstId : !seen.has(alternateId) ? alternateId : stat.key
    seen.add(id)
    const kind = SMART_RANGE_BY_CATEGORY[stat.statCategory] ?? (stat.unit === '%' ? 'percent' : 'flat')
    const label = stat.isPseudo ? stat.label : stat.rawText
      .replace(/^[+-]?\d+(?:\.\d+)?%? (?:increased |to )/i, '')
      .replace(/^Level of all /i, '+Level ')
    return [{
      id,
      ids: stat.ids,
      scope: tradeStatScope(stat),
      label: label + (stat.isLocal ? ' (Local)' : ''),
      value: smartRange(stat.rolled, kind, tolerance),
      priority: stat.priority,
      unit: stat.unit,
      defaultCandidate: !coveredByTotal(stat, totalKeys) && !OPTIONAL_PSEUDO_KEYS.has(stat.key) && stat.pool !== 'rune',
    }]
  })
}

export function extractTradeCandidates(item: Item, tolerance: TradeTolerance = 'fair'): TradeCandidates {
  const category = TRADE_CATEGORIES[item.itemClass.toLowerCase()]
  const base = item.base?.trim() || undefined
  const isUnique = item.rarity === 'Unique' && !item.flags.includes('Unidentified')
  const isCurrencyOrGem = item.rarity === 'Currency' || item.rarity === 'Gem' || /^Uncut (?:Skill|Support|Spirit) Gem/i.test(item.name)
  const waystoneTier = parseWaystoneTier(item)

  let dps: TradeCandidates['dps']
  let defense: TradeCandidates['defense']
  if (!isUnique && !isCurrencyOrGem && !waystoneTier) {
    if (item.weaponDps && item.weaponDps >= 30) {
      dps = { label: 'Weapon DPS', value: smartRange(item.weaponDps, 'defense', tolerance) }
    } else if (category?.startsWith('armour.')) {
      const ar = parseFirstNumber(item.properties.Armour)
      const ev = parseFirstNumber(item.properties['Evasion Rating'])
      const es = parseFirstNumber(item.properties['Energy Shield'])
      const defenses: ['ar' | 'ev' | 'es', string, number][] = [
        ['ar', 'Armour', ar ?? 0],
        ['ev', 'Evasion', ev ?? 0],
        ['es', 'Energy Shield', es ?? 0],
      ]
      defenses.sort((a, b) => b[2] - a[2])
      if (defenses[0][2] >= 50) {
        defense = {
          id: defenses[0][0],
          label: defenses[0][1],
          value: smartRange(defenses[0][2], 'defense', tolerance),
        }
      }
    }
  }

  const stats = !isUnique && !isCurrencyOrGem && !item.flags.includes('Unidentified') && !waystoneTier
    ? extractSmartStats(item, tolerance)
    : []

  return {
    stats,
    ...(defense ? { defense } : {}),
    ...(dps ? { dps } : {}),
    ...(category ? { category } : {}),
    ...(base ? { base } : {}),
  }
}

function formatRange(range: StatRange, suffix = '') {
  return range.max !== undefined ? `${range.min}${suffix}–${range.max}${suffix}` : `${range.min}${suffix}+`
}

function tradeStatGroups(stats: readonly { ids: string[]; value?: { min?: number; max?: number } }[]) {
  const singleFilters: { id: string; value?: { min?: number; max?: number } }[] = []
  const countGroups = []
  for (const stat of stats) {
    const filters = stat.ids.map(id => stat.value ? { id, value: stat.value } : { id })
    if (filters.length === 1) singleFilters.push(filters[0])
    else if (filters.length > 1) countGroups.push({ type: 'count', value: { min: 1 }, filters })
  }
  return singleFilters.length ? [{ type: 'and', filters: singleFilters }, ...countGroups] : countGroups
}

export function defaultSmartStats(stats: SmartStatFilter[]): SmartStatFilter[] {
  return stats.filter(stat => stat.defaultCandidate).slice(0, 5)
}

export function buildSmartTradeSearch(item: Item, league = '', options: SmartTradeOptions = {}): SmartTradeSearch {
  const cleanLeague = league.trim()
  const baseUrl = cleanLeague
    ? 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(cleanLeague)
    : 'https://www.pathofexile.com/trade2/search/poe2/Standard'

  const tolerance: TradeTolerance = options.tolerance ?? 'fair'
  const candidates = extractTradeCandidates(item, tolerance)
  const queryObj: Record<string, unknown> = {
    status: { option: 'available' },
  }
  const filtersObj: Record<string, unknown> = {}
  const miscFilters: Record<string, unknown> = {}
  const summaryLines: string[] = [item.name + (item.base && item.base !== item.name ? ' (' + item.base + ')' : '')]
  let statCount = 0

  if (item.rarity === 'Unique' && !item.flags.includes('Unidentified')) {
    queryObj.name = item.name
    if (item.base) queryObj.type = item.base
    filtersObj.type_filters = { filters: { rarity: { option: 'unique' } } }
    if (options.corrupted === 'yes' || (options.corrupted === undefined && item.flags.includes('Corrupted'))) {
      miscFilters.corrupted = { option: 'true' }
      summaryLines.push('Corrupted: Yes')
    } else if (options.corrupted === 'no') {
      miscFilters.corrupted = { option: 'false' }
      summaryLines.push('Corrupted: No')
    }
    summaryLines.push('Unique exact name + base')
  } else if (item.rarity === 'Currency' || /^Uncut (?:Skill|Support|Spirit) Gem/i.test(item.name)) {
    const gemMatch = /^(Uncut (?:Skill|Support|Spirit) Gem)/i.exec(item.name)
    queryObj.type = gemMatch ? gemMatch[1] : item.name
    const gemLevel = parseFirstNumber(item.properties.Level)
    if (gemMatch && gemLevel) {
      miscFilters.gem_level = { min: Math.round(gemLevel) }
      summaryLines.push('Gem Level: ' + Math.round(gemLevel) + '+')
    } else {
      const qty = itemQuantity(item)
      if (qty > 1) summaryLines.push('Stack: ' + qty + '×')
    }
  } else {
    const category = candidates.category
    const typeFilters: Record<string, unknown> = {}
    if (options.matchBase && candidates.base) {
      queryObj.type = candidates.base
      summaryLines.push('Base: ' + candidates.base)
    } else if (category) {
      typeFilters.category = { option: category }
      summaryLines.push('Category: ' + item.itemClass)
    } else if (candidates.base) {
      queryObj.type = candidates.base
      summaryLines.push('Base: ' + candidates.base)
    }
    if (['Rare', 'Magic', 'Normal'].includes(item.rarity) && (category || (options.matchBase && candidates.base)) && !category?.startsWith('map.')) {
      typeFilters.rarity = { option: 'nonunique' }
    }
    if (Object.keys(typeFilters).length) {
      filtersObj.type_filters = { filters: typeFilters }
    }

    const waystoneTier = parseWaystoneTier(item)
    if (waystoneTier) {
      filtersObj.map_filters = { filters: { map_tier: { min: waystoneTier } } }
      summaryLines.push('Waystone Tier: ' + waystoneTier + '+')
    }

    if (options.corrupted === 'yes') {
      miscFilters.corrupted = { option: 'true' }
      summaryLines.push('Corrupted: Yes')
    } else if (options.corrupted === 'no') {
      miscFilters.corrupted = { option: 'false' }
      summaryLines.push('Corrupted: No')
    }

    // Smart Equipment Filters (Weapon DPS or primary Armour/Evasion/ES)
    const eqFilters: Record<string, unknown> = {}
    const includeDps = options.includeDps ?? true
    const includeDefense = options.includeDefense ?? true
    if (includeDps && candidates.dps) {
      eqFilters.dps = candidates.dps.value
      summaryLines.push(candidates.dps.label + ': ' + formatRange(candidates.dps.value))
    } else if (!candidates.dps && includeDefense && candidates.defense) {
      eqFilters[candidates.defense.id] = candidates.defense.value
      summaryLines.push(candidates.defense.label + ': ' + formatRange(candidates.defense.value))
    }
    if (Object.keys(eqFilters).length) {
      filtersObj.equipment_filters = { filters: eqFilters }
    }

    // Smart Stat Filters (selected subset or top 5 ranked stats with tolerance bands)
    if (!item.flags.includes('Unidentified') && !waystoneTier) {
      const selectedSet = options.selectedIds !== undefined ? new Set(options.selectedIds) : undefined
      const smartStats = selectedSet
        ? candidates.stats.filter(stat => selectedSet.has(stat.id))
        : defaultSmartStats(candidates.stats)
      if (smartStats.length) {
        queryObj.stats = tradeStatGroups(smartStats)
        statCount = smartStats.length
        for (const stat of smartStats) {
          const unit = stat.unit ?? (/Resistance|Speed|Chance|Bonus|Damage|Rarity/i.test(stat.label) && !/^Added /i.test(stat.label) ? '%' : '')
          summaryLines.push(stat.label + ': ' + formatRange(stat.value, unit) + ' (' + stat.scope + ')')
        }
      }
    }
  }

  if (Object.keys(miscFilters).length) {
    filtersObj.misc_filters = { filters: miscFilters }
  }
  if (Object.keys(filtersObj).length) queryObj.filters = filtersObj

  const payload = { query: queryObj, sort: { price: 'asc' } }
  const encoded = encodeURIComponent(JSON.stringify(payload))
  const url = baseUrl + '?q=' + encoded
  return {
    url,
    summary: summaryLines.join('\n'),
    filterCount: statCount + Object.keys(filtersObj).length,
    query: payload,
  }
}

const SLOT_TRADE_CATEGORIES: Record<string, string> = {
  boots: 'armour.boots',
  helmet: 'armour.helmet',
  gloves: 'armour.gloves',
  'body armour': 'armour.chest',
  belt: 'accessory.belt',
  amulet: 'accessory.amulet',
  'ring 1': 'accessory.ring',
  'ring 2': 'accessory.ring',
  'weapon 1': 'weapon',
  'weapon 2': 'weapon',
  'weapon 1 swap': 'weapon',
  'weapon 2 swap': 'weapon',
}

const TRADE_CURRENCY_OPTION: Record<BudgetCurrency, string> = {
  'Exalted Orb': 'exalted',
  'Divine Orb': 'divine',
  'Chaos Orb': 'chaos',
}

/**
 * Reuses the official PoE2 trade query builder to open a filtered search for a saved UpgradeGoal
 * (equipment slot category, explicit stat minimums, and optional max buyout budget).
 */
export function buildUpgradeGoalTradeSearch(goal: Pick<UpgradeGoal, 'slot' | 'budgetAmount' | 'budgetCurrency' | 'requirements' | 'league'>, fallbackLeague = ''): SmartTradeSearch {
  const cleanLeague = (goal.league || fallbackLeague).trim()
  const baseUrl = cleanLeague
    ? 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(cleanLeague)
    : 'https://www.pathofexile.com/trade2/search/poe2/Standard'

  const queryObj: Record<string, unknown> = { status: { option: 'available' } }
  const filtersObj: Record<string, unknown> = {}
  const summaryLines: string[] = ['Upgrade goal · ' + goal.slot]

  const category = SLOT_TRADE_CATEGORIES[goal.slot.trim().toLowerCase()]
  if (category) {
    filtersObj.type_filters = {
      filters: {
        category: { option: category },
        rarity: { option: 'nonunique' },
      },
    }
    summaryLines.push('Slot: ' + goal.slot)
  }

  if (goal.budgetAmount > 0) {
    filtersObj.trade_filters = {
      filters: {
        price: {
          max: goal.budgetAmount,
          option: TRADE_CURRENCY_OPTION[goal.budgetCurrency],
        },
      },
    }
    summaryLines.push('Max price: ' + goal.budgetAmount + ' ' + goal.budgetCurrency)
  }

  if (goal.requirements.length) {
    queryObj.stats = [{
      type: 'and',
      filters: goal.requirements.map(req => {
        const meta = requirementMeta(req.key)
        summaryLines.push(meta.label + ': ' + req.min + meta.unit + '+')
        return { id: meta.tradeStatId, value: { min: req.min } }
      }),
    }]
  }

  if (Object.keys(filtersObj).length) queryObj.filters = filtersObj
  const payload = { query: queryObj, sort: { price: 'asc' } }
  const url = baseUrl + '?q=' + encodeURIComponent(JSON.stringify(payload))
  return {
    url,
    summary: summaryLines.join('\n'),
    filterCount: goal.requirements.length + Object.keys(filtersObj).length,
    query: payload,
  }
}

export type TradeStatusOption = 'available' | 'securable' | 'online' | 'any'
export type TradePriceCurrencyOption = '' | 'exalted' | 'chaos' | 'divine'
export type PriceTolerance = 'tight' | 'fair' | 'wide' | 'exact' | 'tier'
export type PriceBoundMode = 'range' | 'min-only'

export type PricePropertyKey =
  | 'dps' | 'pdps' | 'edps' | 'aps' | 'crit'
  | 'ar' | 'ev' | 'es' | 'block' | 'spirit'
  | 'ilvl' | 'quality' | 'rune_sockets'
  | 'gem_level' | 'gem_sockets'
  | 'map_tier' | 'map_iir' | 'map_revives'

export interface PricePropertyFilter {
  key: PricePropertyKey
  group: 'equipment_filters' | 'type_filters' | 'misc_filters' | 'map_filters'
  label: string
  rolled: number
  unit: '%' | ''
  enabled: boolean
  min?: number
  max?: number
  step?: number
  edited?: boolean
  conditionNote?: string
}

export interface PriceStatFilter extends TradeStatMatch {
  key: string
  label: string
  rawText: string
  rolled?: number
  unit: '%' | ''
  priority: number
  isPseudo: boolean
  isLocal: boolean
  statCategory: PriceStatCategory
  affix?: 'prefix' | 'suffix'
  tier?: number
  modName?: string
  tierRange?: readonly [number, number]
  enabled: boolean
  min?: number
  max?: number
  edited?: boolean
}

export interface PriceCheckDraft {
  mode: 'unique' | 'currency' | 'gem' | 'waystone' | 'jewel' | 'flask' | 'equipment'
  itemKey: string
  itemName: string
  itemBase?: string
  itemClass: string
  rarity: string
  category?: string
  league: string
  tolerance: PriceTolerance
  boundMode: PriceBoundMode
  status: TradeStatusOption
  currency: TradePriceCurrencyOption
  corrupted: 'any' | 'no' | 'yes'
  matchBase: boolean
  collapseByAccount: boolean
  properties: PricePropertyFilter[]
  stats: PriceStatFilter[]
  unmatchedModifiers: string[]
  hasTierRanges: boolean
  prefixCount?: number
  suffixCount?: number
}

export interface CompiledPriceCheckQuery {
  payload: Record<string, unknown>
  fallbackUrl: string
  activeFilterCount: number
  summary: string
}

function roundStatValue(value: number, allowDecimal = false): number {
  if (!Number.isFinite(value)) return 0
  return allowDecimal ? Math.round(value * 100) / 100 : Math.round(value)
}

export type PropBoundKind = 'floor' | 'quality' | 'defense' | 'decimal'

function propBoundKind(prop: Pick<PricePropertyFilter, 'key' | 'step'>): PropBoundKind {
  if (prop.key === 'ilvl' || prop.key === 'gem_level' || prop.key === 'map_tier' || prop.key === 'rune_sockets' || prop.key === 'gem_sockets') {
    return 'floor'
  }
  if (prop.key === 'quality') return 'quality'
  if (prop.step && prop.step < 1) return 'decimal'
  return 'defense'
}

export function computeSmartBounds(params: {
  rolled: number | undefined
  tolerance: PriceTolerance
  boundMode?: PriceBoundMode
  statCategory?: PriceStatCategory
  propKind?: PropBoundKind
  tierRange?: readonly [number, number]
}): { min?: number; max?: number } {
  const { rolled, tolerance, boundMode = 'range', statCategory = 'generic_flat', propKind, tierRange } = params
  if (rolled === undefined || !Number.isFinite(rolled)) return {}

  const isDecimal = propKind === 'decimal' || statCategory === 'decimal' || !Number.isInteger(rolled)
  if (tolerance === 'exact') {
    const v = roundStatValue(rolled, isDecimal)
    return { min: v, max: v }
  }

  if (tolerance === 'tier' && tierRange) {
    const lo = roundStatValue(Math.min(tierRange[0], tierRange[1]), isDecimal)
    const hi = roundStatValue(Math.max(tierRange[0], tierRange[1]), isDecimal)
    return boundMode === 'min-only' ? { min: lo } : { min: lo, max: hi }
  }

  const effTol: PriceTolerance = tolerance === 'tier' ? 'fair' : tolerance

  if (propKind === 'floor') {
    if (effTol === 'wide' && rolled >= 16) return { min: Math.max(1, Math.floor(rolled) - 1) }
    return { min: Math.max(1, Math.floor(rolled)) }
  }
  if (propKind === 'quality') {
    const pad = effTol === 'tight' ? 1 : effTol === 'wide' ? 5 : 2
    return { min: Math.max(1, Math.round(rolled) - pad) }
  }

  const abs = Math.abs(rolled)
  if (abs === 0) return boundMode === 'min-only' ? { min: 0 } : { min: 0, max: 0 }

  if (statCategory === 'skill_level' || statCategory === 'discrete') {
    const v = Math.round(rolled)
    if (effTol === 'wide') return { min: rolled >= 0 ? Math.max(1, v - 1) : v - 1 }
    return boundMode === 'min-only' ? { min: v } : { min: v, max: v }
  }

  if (statCategory === 'movement') {
    const v = Math.round(rolled)
    if (effTol === 'tight') return boundMode === 'min-only' ? { min: v } : { min: v, max: v }
    const pad = effTol === 'wide' ? 5 : 2
    const lo = v > 0 ? Math.max(v >= 5 ? 5 : 1, v - pad) : v - pad
    const hi = v < 0 ? Math.min(-1, v + pad) : v + pad
    return boundMode === 'min-only' ? { min: lo } : { min: lo, max: hi }
  }

  let pad: number
  if (propKind === 'defense') {
    pad = effTol === 'tight'
      ? Math.max(4, Math.round(abs * 0.06))
      : effTol === 'wide'
        ? Math.max(12, Math.round(abs * 0.20))
        : Math.max(6, Math.round(abs * 0.10))
  } else if (isDecimal) {
    const pct = effTol === 'tight' ? 0.03 : effTol === 'wide' ? 0.12 : 0.06
    const floorPad = effTol === 'tight' ? 0.03 : effTol === 'wide' ? 0.15 : 0.06
    pad = Math.max(floorPad, Math.round(abs * pct * 100) / 100)
  } else if (statCategory === 'pseudo_resist') {
    pad = effTol === 'tight'
      ? Math.max(4, Math.round(abs * 0.08))
      : effTol === 'wide'
        ? Math.max(10, Math.round(abs * 0.22))
        : Math.max(5, Math.round(abs * 0.12))
  } else if (statCategory === 'percent_large') {
    pad = effTol === 'tight'
      ? Math.max(4, Math.round(abs * 0.08))
      : effTol === 'wide'
        ? Math.max(12, Math.round(abs * 0.22))
        : Math.max(6, Math.round(abs * 0.12))
  } else if (statCategory === 'percent_small' || statCategory === 'added_damage') {
    pad = effTol === 'tight'
      ? Math.max(1, Math.round(abs * 0.08))
      : effTol === 'wide'
        ? Math.max(4, Math.round(abs * 0.22))
        : Math.max(2, Math.round(abs * 0.12))
  } else if (statCategory === 'flat_life_mana' || statCategory === 'attribute') {
    pad = effTol === 'tight'
      ? Math.max(2, Math.round(abs * 0.07))
      : effTol === 'wide'
        ? Math.max(5, Math.round(abs * 0.22))
        : Math.max(3, Math.round(abs * 0.12))
  } else {
    // 'resist' & 'generic_flat': e.g. 25% -> fair 22..28, tight 23..27, wide 19..31
    pad = effTol === 'tight'
      ? Math.max(2, Math.round(abs * 0.08))
      : effTol === 'wide'
        ? Math.max(5, Math.round(abs * 0.22))
        : Math.max(3, Math.round(abs * 0.12))
  }

  let lo: number
  let hi: number
  if (rolled > 0) {
    const rawLo = statCategory === 'added_damage' ? Math.floor(rolled - pad) : roundStatValue(rolled - pad, isDecimal)
    const rawHi = statCategory === 'added_damage' ? Math.ceil(rolled + pad) : roundStatValue(rolled + pad, isDecimal)
    lo = Math.max(isDecimal ? 0.1 : 1, rawLo)
    hi = Math.max(lo, rawHi)
  } else {
    lo = roundStatValue(rolled - pad, isDecimal)
    hi = Math.min(isDecimal ? -0.1 : -1, roundStatValue(rolled + pad, isDecimal))
    if (lo > hi) hi = lo
  }
  return boundMode === 'min-only' ? { min: lo } : { min: lo, max: hi }
}

export function computeToleranceBounds(
  rolled: number | undefined,
  tolerance: PriceTolerance,
  kind: 'integer' | 'decimal' | 'mod' = 'mod',
  statCategory?: PriceStatCategory,
  boundMode: PriceBoundMode = 'range',
  tierRange?: readonly [number, number],
): { min?: number; max?: number } {
  const propKind: PropBoundKind | undefined = kind === 'integer' ? 'floor' : kind === 'decimal' ? 'decimal' : undefined
  return computeSmartBounds({ rolled, tolerance, boundMode, statCategory, propKind, tierRange })
}

function countCopiedSockets(raw?: string): number | undefined {
  if (!raw) return undefined
  const trimmed = raw.replace(/\s*\(augmented\)/gi, '').trim()
  if (!trimmed) return undefined
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed)
    return n > 0 ? n : undefined
  }
  if (!/^[A-Za-z](?:[\s-]+[A-Za-z])*$/.test(trimmed)) return undefined
  const tokens = trimmed.match(/[A-Za-z]/g)
  return tokens && tokens.length > 0 ? tokens.length : undefined
}

function isSkillLevelStat(stat: Pick<PriceStatFilter, 'rawText' | 'label'>): boolean {
  return /\bto Level of all\b/i.test(stat.rawText) || stat.label.startsWith('+Lv ')
}

const OPTIONAL_PSEUDO_KEYS = new Set([
  'pseudo:total-life',
  'pseudo:total-res',
  'pseudo:empty-prefix',
  'pseudo:empty-suffix',
])

const AUGMENTED_PROPERTY_SOURCES: Partial<Record<PricePropertyKey, readonly string[]>> = {
  dps: ['Physical Damage', 'Elemental Damage', 'Chaos Damage', 'Attacks per Second'],
  pdps: ['Physical Damage', 'Attacks per Second'],
  edps: ['Elemental Damage', 'Attacks per Second'],
  aps: ['Attacks per Second'],
  crit: ['Critical Hit Chance'],
  ar: ['Armour'],
  ev: ['Evasion Rating'],
  es: ['Energy Shield'],
  block: ['Block Chance'],
  spirit: ['Spirit'],
  quality: ['Quality'],
  rune_sockets: ['Sockets'],
  gem_sockets: ['Sockets'],
  gem_level: ['Level'],
  map_tier: ['Waystone Tier', 'Map Tier'],
}

export function buildPriceCheckDraft(
  item: Item,
  league = 'Standard',
  tolerance: PriceTolerance = 'fair',
  boundMode: PriceBoundMode = 'range',
): PriceCheckDraft {
  const category = TRADE_CATEGORIES[item.itemClass.toLowerCase()]
  const base = item.base?.trim() || undefined
  const corrupted = item.flags.includes('Corrupted')
  const unidentified = item.flags.includes('Unidentified')
  const uncutGemMatch = /^(Uncut (?:Skill|Support|Spirit) Gem)/i.exec(item.name)
  const waystoneTier = parseWaystoneTier(item)

  let mode: PriceCheckDraft['mode'] = 'equipment'
  if (item.rarity === 'Unique' && !unidentified) mode = 'unique'
  else if (item.rarity === 'Gem' || uncutGemMatch || /\bgem\b/i.test(item.itemClass)) mode = 'gem'
  else if (item.rarity === 'Currency') mode = 'currency'
  else if (waystoneTier || category?.startsWith('map.')) mode = 'waystone'
  else if (category === 'jewel' || category === 'sanctum.relic') mode = 'jewel'
  else if (category?.startsWith('flask.')) mode = 'flask'

  const properties: PricePropertyFilter[] = []
  const addProp = (prop: PricePropertyFilter) => {
    const augmented = AUGMENTED_PROPERTY_SOURCES[prop.key]?.some(name => /\(augmented\)/i.test(item.properties[name] ?? ''))
    properties.push(augmented ? { ...prop, conditionNote: 'Incl. quality/runes' } : prop)
  }

  const quality = parseFirstNumber(item.properties.Quality)
  const sockets = countCopiedSockets(item.properties.Sockets)

  if (mode === 'gem') {
    const level = parseFirstNumber(item.properties.Level)
    if (level) {
      const b = computeSmartBounds({ rolled: Math.round(level), tolerance, boundMode, propKind: 'floor' })
      addProp({ key: 'gem_level', group: 'misc_filters', label: 'Gem Level', rolled: Math.round(level), unit: '', enabled: true, ...b })
    }
    if (quality && quality > 0 && !uncutGemMatch) {
      const b = computeSmartBounds({ rolled: Math.round(quality), tolerance, boundMode, propKind: 'quality' })
      addProp({ key: 'quality', group: 'type_filters', label: 'Quality', rolled: Math.round(quality), unit: '%', enabled: quality >= 12, ...b })
    }
    if (sockets && sockets >= 3 && !uncutGemMatch) {
      addProp({ key: 'gem_sockets', group: 'misc_filters', label: 'Support Sockets', rolled: Math.min(5, sockets), unit: '', enabled: sockets >= 4, min: Math.min(5, sockets) })
    }
  } else if (mode === 'waystone') {
    if (waystoneTier) {
      addProp({ key: 'map_tier', group: 'map_filters', label: 'Waystone Tier', rolled: waystoneTier, unit: '', enabled: true, min: waystoneTier })
    }
  } else if (mode === 'equipment' || mode === 'unique' || mode === 'flask') {
    const isUnique = mode === 'unique'
    if (!isUnique && item.weaponDps && item.weaponDps >= 35) {
      const p = Math.round(item.physicalDps ?? 0)
      const el = Math.round(item.elementalDps ?? 0)
      const total = Math.round(item.weaponDps)
      if (p >= total * 0.65 && p >= 35) {
        const b = computeSmartBounds({ rolled: p, tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'pdps', group: 'equipment_filters', label: 'Physical DPS', rolled: p, unit: '', enabled: true, ...b })
      } else if (el >= total * 0.65 && el >= 35) {
        const b = computeSmartBounds({ rolled: el, tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'edps', group: 'equipment_filters', label: 'Elemental DPS', rolled: el, unit: '', enabled: true, ...b })
      } else {
        const b = computeSmartBounds({ rolled: total, tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'dps', group: 'equipment_filters', label: 'Weapon DPS', rolled: total, unit: '', enabled: true, ...b })
      }
      const aps = parseFirstNumber(item.properties['Attacks per Second'])
      if (aps) {
        const b = computeSmartBounds({ rolled: aps, tolerance, boundMode, propKind: 'decimal' })
        addProp({ key: 'aps', group: 'equipment_filters', label: 'Attacks/sec', rolled: aps, unit: '', enabled: false, step: 0.05, ...b })
      }
      const crit = parseFirstNumber(item.properties['Critical Hit Chance'])
      if (crit) {
        const b = computeSmartBounds({ rolled: crit, tolerance, boundMode, propKind: 'decimal' })
        addProp({ key: 'crit', group: 'equipment_filters', label: 'Base Crit', rolled: crit, unit: '%', enabled: false, step: 0.2, ...b })
      }
    }

    if (!isUnique && !item.weaponDps) {
      const ar = parseFirstNumber(item.properties.Armour)
      const ev = parseFirstNumber(item.properties['Evasion Rating'])
      const es = parseFirstNumber(item.properties['Energy Shield'])
      const spirit = parseFirstNumber(item.properties.Spirit)
      const block = parseFirstNumber(item.properties['Block Chance'])
      const defences: [PricePropertyKey, string, number, number][] = [
        ['es', 'Energy Shield', es ?? 0, 50],
        ['ev', 'Evasion', ev ?? 0, 100],
        ['ar', 'Armour', ar ?? 0, 100],
      ]
      defences.sort((a, b) => b[2] - a[2])
      let pickedPrimaryDef = false
      for (const [k, label, val, autoMin] of defences) {
        if (val <= 0) continue
        const b = computeSmartBounds({ rolled: Math.round(val), tolerance, boundMode, propKind: 'defense' })
        const auto = !pickedPrimaryDef && val >= autoMin
        if (auto) pickedPrimaryDef = true
        addProp({ key: k, group: 'equipment_filters', label, rolled: Math.round(val), unit: '', enabled: auto, ...b })
      }
      if (spirit && spirit > 0) {
        const b = computeSmartBounds({ rolled: Math.round(spirit), tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'spirit', group: 'equipment_filters', label: 'Spirit', rolled: Math.round(spirit), unit: '', enabled: spirit >= 30, ...b })
      }
      if (block && block > 0) {
        const b = computeSmartBounds({ rolled: Math.round(block), tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'block', group: 'equipment_filters', label: 'Block Chance', rolled: Math.round(block), unit: '%', enabled: false, ...b })
      }
    }

    if (sockets && sockets > 0 && mode === 'equipment') {
      const autoSockets = category === 'armour.chest' || category?.startsWith('weapon.two') || category === 'weapon.bow' || category === 'weapon.crossbow' || category === 'weapon.warstaff' || category === 'weapon.staff' || category === 'weapon.talisman'
        ? sockets >= 3
        : sockets >= 2
      addProp({ key: 'rune_sockets', group: 'equipment_filters', label: 'Rune Sockets', rolled: sockets, unit: '', enabled: autoSockets, min: sockets })
    }

    if (item.itemLevel && item.itemLevel >= 20 && !isUnique) {
      const autoIlvl = (item.rarity === 'Normal' || item.rarity === 'Magic') && item.itemLevel >= 81
      const b = computeSmartBounds({ rolled: item.itemLevel, tolerance, boundMode, propKind: 'floor' })
      addProp({ key: 'ilvl', group: 'type_filters', label: 'Item Level', rolled: item.itemLevel, unit: '', enabled: autoIlvl, ...b })
    }
  }

  const rawStats = (!unidentified && mode !== 'currency' && mode !== 'gem') ? matchItemModifiers(item) : []
  const unmatchedModifiers = (!unidentified && mode !== 'currency' && mode !== 'gem') ? collectUnmatchedModifiers(item) : []
  const totalKeys = new Set(rawStats.filter(s => s.isPseudo).map(s => s.key))

  let autoEnabledCount = 0
  const maxAutoStats = mode === 'equipment' ? 4 : mode === 'jewel' ? 3 : mode === 'flask' ? 2 : 0
  const stats: PriceStatFilter[] = rawStats.map(s => {
    const skipForPseudo = coveredByTotal(s, totalKeys) || OPTIONAL_PSEUDO_KEYS.has(s.key)
    const eligible =
      mode !== 'unique' &&
      !s.isLocal &&
      s.pool !== 'rune' &&
      !skipForPseudo &&
      s.priority >= 60

    let enabled = false
    if (eligible && autoEnabledCount < maxAutoStats) {
      enabled = true
      autoEnabledCount += 1
    }

    const bounds = computeSmartBounds({
      rolled: s.rolled,
      tolerance,
      boundMode,
      statCategory: s.statCategory,
      tierRange: s.tierRange,
    })
    return {
      ...s,
      enabled,
      ...bounds,
    }
  })

  const { prefixes, suffixes } = countAffixes(item.modifierGroups)
  const hasAffixMetadata = prefixes > 0 || suffixes > 0
  const hasTierRanges = stats.some(s => Boolean(s.tierRange))

  return {
    mode,
    itemKey: item.raw,
    itemName: uncutGemMatch ? uncutGemMatch[1] : item.name,
    itemBase: uncutGemMatch ? uncutGemMatch[1] : base,
    itemClass: item.itemClass,
    rarity: item.rarity,
    category,
    league: league.trim() || 'Standard',
    tolerance,
    boundMode,
    status: 'available',
    currency: '',
    corrupted: mode === 'unique' ? (corrupted ? 'yes' : 'no') : corrupted ? 'yes' : 'any',
    matchBase: mode === 'unique' || mode === 'gem' || mode === 'currency' || mode === 'flask' || (mode === 'equipment' && item.rarity === 'Normal'),
    collapseByAccount: true,
    properties,
    stats,
    unmatchedModifiers,
    hasTierRanges,
    ...(hasAffixMetadata ? { prefixCount: prefixes, suffixCount: suffixes } : {}),
  }
}

function recomputeDraftBounds(draft: PriceCheckDraft, tolerance: PriceTolerance, boundMode: PriceBoundMode): PriceCheckDraft {
  return {
    ...draft,
    tolerance,
    boundMode,
    properties: draft.properties.map(prop => {
      if (prop.edited) return boundMode === 'min-only' ? { ...prop, max: undefined } : prop
      const bounds = computeSmartBounds({ rolled: prop.rolled, tolerance, boundMode, propKind: propBoundKind(prop) })
      return { ...prop, min: bounds.min, max: bounds.max }
    }),
    stats: draft.stats.map(stat => {
      if (stat.edited) return boundMode === 'min-only' ? { ...stat, max: undefined } : stat
      const bounds = computeSmartBounds({
        rolled: stat.rolled,
        tolerance,
        boundMode,
        statCategory: stat.statCategory,
        tierRange: stat.tierRange,
      })
      return { ...stat, min: bounds.min, max: bounds.max }
    }),
  }
}

export function applyToleranceToDraft(draft: PriceCheckDraft, tolerance: PriceTolerance): PriceCheckDraft {
  return recomputeDraftBounds(draft, tolerance, draft.boundMode)
}

export function applyBoundModeToDraft(draft: PriceCheckDraft, boundMode: PriceBoundMode): PriceCheckDraft {
  return recomputeDraftBounds(draft, draft.tolerance, boundMode)
}

export function updatePriceCheckCheckbox(
  draft: PriceCheckDraft,
  kind: 'prop' | 'stat',
  key: string,
  enabled: boolean,
): PriceCheckDraft {
  return {
    ...draft,
    properties: kind === 'prop'
      ? draft.properties.map(row => (row.key === key ? { ...row, enabled } : row))
      : draft.properties,
    stats: kind === 'stat'
      ? draft.stats.map(row => (row.key === key ? { ...row, enabled } : row))
      : draft.stats,
  }
}

export function updatePriceCheckBound(
  draft: PriceCheckDraft,
  kind: 'prop' | 'stat',
  key: string,
  bound: 'min' | 'max',
  rawValue: string,
): PriceCheckDraft {
  const trimmed = rawValue.trim()
  const parsed = trimmed === '' ? undefined : Number(trimmed)
  const val = parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined
  const patch = <T extends { enabled: boolean; min?: number; max?: number; edited?: boolean }>(row: T): T => ({
    ...row,
    ...(val !== undefined ? { enabled: true } : {}),
    [bound]: val,
    edited: true,
  })
  return {
    ...draft,
    properties: kind === 'prop'
      ? draft.properties.map(row => (row.key === key ? patch(row) : row))
      : draft.properties,
    stats: kind === 'stat'
      ? draft.stats.map(row => (row.key === key ? patch(row) : row))
      : draft.stats,
  }
}

function snapRowBounds<T extends { enabled: boolean; rolled?: number; min?: number; max?: number; edited?: boolean }>(
  row: T,
  smart: { min?: number; max?: number },
  exactVal: number | undefined,
  tierRange?: readonly [number, number],
): T {
  const same = (a: number | undefined, b: number | undefined) =>
    a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 1e-6)
  if (!row.enabled) {
    return { ...row, enabled: true, edited: true, min: smart.min, max: smart.max }
  }
  const hasDifferentRange = typeof row.max === 'number' && typeof row.min === 'number' && !same(row.max, row.min)
  if (hasDifferentRange && !(tierRange && same(row.min, tierRange[0]) && same(row.max, tierRange[1]))) {
    return { ...row, enabled: true, edited: true, min: row.min, max: undefined }
  }
  if (row.max === undefined) {
    if (tierRange && !(exactVal !== undefined && same(tierRange[0], exactVal) && same(tierRange[1], exactVal))) {
      return { ...row, enabled: true, edited: true, min: tierRange[0], max: tierRange[1] }
    }
    if (exactVal !== undefined) {
      return { ...row, enabled: true, edited: true, min: exactVal, max: exactVal }
    }
  }
  if (tierRange && same(row.min, tierRange[0]) && same(row.max, tierRange[1]) && exactVal !== undefined) {
    return { ...row, enabled: true, edited: true, min: exactVal, max: exactVal }
  }
  return { ...row, enabled: true, edited: true, min: smart.min, max: smart.max }
}

export function applyPriceCheckDraftControl(
  draft: PriceCheckDraft,
  item: Item | undefined,
  action: 'tol' | 'boundMode' | 'bulk' | 'row-snap' | 'origin' | 'status' | 'currency' | 'corrupted' | 'opt' | 'relax' | 'reset',
  param = '',
): { draft: PriceCheckDraft; shouldSearch: boolean } | undefined {
  if (action === 'origin') {
    const key = decodeURIComponent(param)
    if (!draft.stats.some(stat => stat.key === key && stat.comparableSupported)) return undefined
    const stats = draft.stats.map(stat => {
      if (stat.key !== key) return stat
      const matchMode = stat.matchMode === 'effect' ? 'exact' as const : 'effect' as const
      return { ...stat, matchMode, ids: matchMode === 'exact' ? stat.exactIds : stat.comparableIds }
    })
    return { draft: { ...draft, stats }, shouldSearch: false }
  }
  if (action === 'tol') {
    if (param !== 'tight' && param !== 'fair' && param !== 'wide' && param !== 'exact' && param !== 'tier') return undefined
    return { draft: applyToleranceToDraft(draft, param), shouldSearch: false }
  }
  if (action === 'boundMode') {
    if (param !== 'range' && param !== 'min-only') return undefined
    return { draft: applyBoundModeToDraft(draft, param), shouldSearch: false }
  }
  if (action === 'bulk') {
    if (param === 'none') {
      return {
        draft: {
          ...draft,
          properties: draft.properties.map(p => ({ ...p, enabled: false })),
          stats: draft.stats.map(s => ({ ...s, enabled: false })),
        },
        shouldSearch: false,
      }
    }
    if (param === 'all') {
      return {
        draft: {
          ...draft,
          stats: draft.stats.map(s => ({ ...s, enabled: !s.isLocal && !s.isPseudo && s.pool !== 'rune' })),
        },
        shouldSearch: false,
      }
    }
    if (param === 'smart' && item) {
      const rebuilt = buildPriceCheckDraft(item, draft.league, draft.tolerance, draft.boundMode)
      return {
        draft: {
          ...rebuilt,
          status: draft.status,
          currency: draft.currency,
          corrupted: draft.corrupted,
          matchBase: draft.matchBase,
          collapseByAccount: draft.collapseByAccount,
        },
        shouldSearch: false,
      }
    }
    return undefined
  }
  if (action === 'row-snap') {
    const colon = param.indexOf(':')
    if (colon < 0) return undefined
    const kind = param.slice(0, colon)
    const key = decodeURIComponent(param.slice(colon + 1))
    if (kind === 'prop') {
      return {
        draft: {
          ...draft,
          properties: draft.properties.map(prop => {
            if (prop.key !== key) return prop
            const pk = propBoundKind(prop)
            const smart = computeSmartBounds({ rolled: prop.rolled, tolerance: 'fair', boundMode: 'range', propKind: pk })
            return snapRowBounds(prop, smart, roundStatValue(prop.rolled, pk === 'decimal'))
          }),
        },
        shouldSearch: false,
      }
    }
    if (kind === 'stat') {
      return {
        draft: {
          ...draft,
          stats: draft.stats.map(stat => {
            if (stat.key !== key) return stat
            const isDec = stat.statCategory === 'decimal' || (stat.rolled !== undefined && !Number.isInteger(stat.rolled))
            const smart = computeSmartBounds({
              rolled: stat.rolled,
              tolerance: 'fair',
              boundMode: 'range',
              statCategory: stat.statCategory,
              tierRange: stat.tierRange,
            })
            const exact = stat.rolled !== undefined ? roundStatValue(stat.rolled, isDec) : undefined
            return snapRowBounds(stat, smart, exact, stat.tierRange)
          }),
        },
        shouldSearch: false,
      }
    }
    return undefined
  }
  if (action === 'status') {
    if (param !== 'available' && param !== 'securable' && param !== 'online' && param !== 'any') return undefined
    return { draft: { ...draft, status: param }, shouldSearch: false }
  }
  if (action === 'currency') {
    if (param !== '' && param !== 'exalted' && param !== 'chaos' && param !== 'divine') return undefined
    return { draft: { ...draft, currency: param }, shouldSearch: false }
  }
  if (action === 'corrupted') {
    if (param !== 'any' && param !== 'no' && param !== 'yes') return undefined
    return { draft: { ...draft, corrupted: param }, shouldSearch: false }
  }
  if (action === 'opt') {
    if (param === 'matchBase') return { draft: { ...draft, matchBase: !draft.matchBase }, shouldSearch: false }
    if (param === 'collapse') return { draft: { ...draft, collapseByAccount: !draft.collapseByAccount }, shouldSearch: false }
    return undefined
  }
  if (action === 'reset') {
    if (!item) return undefined
    return { draft: buildPriceCheckDraft(item, draft.league), shouldSearch: false }
  }
  if (action === 'relax') {
    const colon = param.indexOf(':')
    const relKind = colon >= 0 ? param.slice(0, colon) : param
    const relArg = colon >= 0 ? decodeURIComponent(param.slice(colon + 1)) : ''
    if (relKind === 'remove-max') {
      return { draft: applyBoundModeToDraft(draft, 'min-only'), shouldSearch: true }
    }
    if (relKind === 'widen') {
      const nextTol: PriceTolerance = draft.tolerance === 'exact' || draft.tolerance === 'tight' || draft.tolerance === 'tier' ? 'fair' : 'wide'
      return { draft: applyToleranceToDraft(draft, nextTol), shouldSearch: true }
    }
    if (relKind === 'drop-base') {
      return { draft: { ...draft, matchBase: false }, shouldSearch: true }
    }
    if (relKind === 'drop-stat' && relArg) {
      return { draft: updatePriceCheckCheckbox(draft, 'stat', relArg, false), shouldSearch: true }
    }
    if (relKind === 'status-any') {
      const nextStatus: TradeStatusOption = draft.status === 'securable' ? 'available' : 'any'
      return { draft: { ...draft, status: nextStatus }, shouldSearch: true }
    }
  }
  return undefined
}

export function compilePriceCheckQuery(draft: PriceCheckDraft): CompiledPriceCheckQuery {
  const cleanLeague = draft.league.trim() || 'Standard'
  const baseUrl = 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(cleanLeague)
  const queryObj: Record<string, unknown> = {
    status: { option: draft.status },
  }
  const typeFilters: Record<string, unknown> = {}
  const equipmentFilters: Record<string, unknown> = {}
  const miscFilters: Record<string, unknown> = {}
  const mapFilters: Record<string, unknown> = {}
  const tradeFilters: Record<string, unknown> = {}
  const summaryLines: string[] = [draft.itemName + (draft.itemBase && draft.itemBase !== draft.itemName ? ' (' + draft.itemBase + ')' : '')]

  if (draft.mode === 'unique') {
    queryObj.name = draft.itemName
    if (draft.matchBase && draft.itemBase) queryObj.type = draft.itemBase
    typeFilters.rarity = { option: 'unique' }
  } else if (draft.mode === 'currency') {
    queryObj.type = draft.itemBase || draft.itemName
  } else if (draft.mode === 'gem') {
    queryObj.type = draft.itemBase || draft.itemName
  } else {
    if (draft.matchBase && draft.itemBase) {
      queryObj.type = draft.itemBase
      summaryLines.push('Base: ' + draft.itemBase)
    } else if (draft.category) {
      typeFilters.category = { option: draft.category }
      summaryLines.push('Class: ' + draft.itemClass)
    } else if (draft.itemBase) {
      queryObj.type = draft.itemBase
    }
    if (['Rare', 'Magic', 'Normal'].includes(draft.rarity) && !draft.category?.startsWith('map.')) {
      typeFilters.rarity = { option: 'nonunique' }
    }
  }

  if (draft.corrupted === 'yes') {
    miscFilters.corrupted = { option: 'true' }
    summaryLines.push('Corrupted: Yes')
  } else if (draft.corrupted === 'no') {
    miscFilters.corrupted = { option: 'false' }
    summaryLines.push('Corrupted: No')
  }

  let activeProps = 0
  for (const prop of draft.properties) {
    if (!prop.enabled) continue
    const range: Record<string, number> = {}
    const hasMin = typeof prop.min === 'number' && Number.isFinite(prop.min)
    const hasMax = typeof prop.max === 'number' && Number.isFinite(prop.max)
    if (hasMin && hasMax && prop.min! > prop.max!) {
      range.min = prop.max!
      range.max = prop.min!
    } else {
      if (hasMin) range.min = prop.min!
      if (hasMax) range.max = prop.max!
    }
    if (!Object.keys(range).length) continue
    activeProps += 1
    if (prop.group === 'type_filters') typeFilters[prop.key] = range
    else if (prop.group === 'equipment_filters') equipmentFilters[prop.key] = range
    else if (prop.group === 'misc_filters') miscFilters[prop.key] = range
    else if (prop.group === 'map_filters') mapFilters[prop.key] = range
    const rangeLabel = range.min === undefined
      ? `≤${range.max}${prop.unit}`
      : range.min === range.max
        ? `${range.min}${prop.unit}`
        : formatRange({ min: range.min, max: range.max }, prop.unit)
    summaryLines.push(`${prop.label}: ${rangeLabel}`)
  }

  const activeStats: { ids: string[]; value?: { min?: number; max?: number } }[] = []
  for (const stat of draft.stats) {
    if (!stat.enabled || !stat.ids.length) continue
    const val: Record<string, number> = {}
    const hasMin = typeof stat.min === 'number' && Number.isFinite(stat.min)
    const hasMax = typeof stat.max === 'number' && Number.isFinite(stat.max)
    if (hasMin && hasMax && stat.min! > stat.max!) {
      val.min = stat.max!
      val.max = stat.min!
    } else {
      if (hasMin) val.min = stat.min!
      if (hasMax) val.max = stat.max!
    }
    activeStats.push({ ids: stat.ids, value: Object.keys(val).length ? val : undefined })
    summaryLines.push(`${stat.label} (${tradeStatScope(stat)})`)
  }

  const statGroups = tradeStatGroups(activeStats)
  if (statGroups.length) queryObj.stats = statGroups

  if (draft.collapseByAccount) tradeFilters.collapse = { option: 'true' }
  if (draft.currency) tradeFilters.price = { option: draft.currency }

  const filtersObj: Record<string, unknown> = {}
  if (Object.keys(typeFilters).length) filtersObj.type_filters = { filters: typeFilters }
  if (Object.keys(equipmentFilters).length) filtersObj.equipment_filters = { filters: equipmentFilters }
  if (Object.keys(mapFilters).length) filtersObj.map_filters = { filters: mapFilters }
  if (Object.keys(miscFilters).length) filtersObj.misc_filters = { filters: miscFilters }
  if (Object.keys(tradeFilters).length) filtersObj.trade_filters = { filters: tradeFilters }
  if (Object.keys(filtersObj).length) queryObj.filters = filtersObj

  const payload = { query: queryObj, sort: { price: 'asc' } }
  const fallbackUrl = baseUrl + '?q=' + encodeURIComponent(JSON.stringify(payload))
  const baseIsOptional = draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask'
  return {
    payload,
    fallbackUrl,
    activeFilterCount: activeProps + activeStats.length + (baseIsOptional && draft.matchBase ? 1 : 0) + (draft.corrupted !== 'any' ? 1 : 0),
    summary: summaryLines.join('\n'),
  }
}
