import type { Item } from './items'
import { itemQuantity } from './intelligence'

export type SmartRangeKind = 'resist' | 'flat' | 'percent' | 'move' | 'level' | 'defense' | 'added'
export type TradeTolerance = 'tight' | 'fair' | 'wide'

export interface StatRange {
  min: number
  max?: number
}

export interface SmartStatFilter {
  id: string
  label: string
  value: StatRange
  priority: number
  unit?: '%' | ''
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

function cleanModLine(line: string) {
  return line
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseFirstNumber(raw?: string): number | undefined {
  if (!raw) return undefined
  const match = raw.match(/(\d+(?:\.\d+)?)/)
  if (!match) return undefined
  const num = Number(match[1])
  return Number.isFinite(num) && num > 0 ? num : undefined
}

const SKILL_LEVEL_PATTERNS: readonly [RegExp, string, string][] = [
  [/^\+(\d+)\s+to Level of all Projectile Skills$/i, 'explicit.stat_1202301673', '+Level Projectile Skills'],
  [/^\+(\d+)\s+to Level of all Melee Skills$/i, 'explicit.stat_9187492', '+Level Melee Skills'],
  [/^\+(\d+)\s+to Level of all Spell Skills$/i, 'explicit.stat_124131830', '+Level Spell Skills'],
  [/^\+(\d+)\s+to Level of all Minion Skills$/i, 'explicit.stat_2162097452', '+Level Minion Skills'],
  [/^\+(\d+)\s+to Level of all Attack Skills$/i, 'explicit.stat_3035140377', '+Level Attack Skills'],
  [/^\+(\d+)\s+to Level of all Elemental Skills$/i, 'explicit.stat_2901213448', '+Level Elemental Skills'],
  [/^\+(\d+)\s+to Level of all Skills$/i, 'explicit.stat_4283407333', '+Level All Skills'],
  [/^\+(\d+)\s+to Level of all Fire Spell Skills$/i, 'explicit.stat_591105508', '+Level Fire Spell Skills'],
  [/^\+(\d+)\s+to Level of all Cold Spell Skills$/i, 'explicit.stat_2254480358', '+Level Cold Spell Skills'],
  [/^\+(\d+)\s+to Level of all Lightning Spell Skills$/i, 'explicit.stat_1545858329', '+Level Lightning Spell Skills'],
  [/^\+(\d+)\s+to Level of all Chaos Spell Skills$/i, 'explicit.stat_4226189338', '+Level Chaos Spell Skills'],
  [/^\+(\d+)\s+to Level of all Physical Spell Skills$/i, 'explicit.stat_1600707273', '+Level Physical Spell Skills'],
  [/^\+(\d+)\s+to Level of all Fire Skills$/i, 'explicit.stat_599749213', '+Level Fire Skills'],
  [/^\+(\d+)\s+to Level of all Cold Skills$/i, 'explicit.stat_1078455967', '+Level Cold Skills'],
  [/^\+(\d+)\s+to Level of all Lightning Skills$/i, 'explicit.stat_1147690586', '+Level Lightning Skills'],
  [/^\+(\d+)\s+to Level of all Chaos Skills$/i, 'explicit.stat_67169579', '+Level Chaos Skills'],
]

const SINGLE_EXPLICIT_PATTERNS: readonly [RegExp, string, string, SmartRangeKind, number][] = [
  [/^(\d+(?:\.\d+)?)% increased Attack Speed$/i, 'explicit.stat_681332047', 'Attack Speed', 'percent', 76],
  [/^(\d+(?:\.\d+)?)% increased Cast Speed$/i, 'explicit.stat_2891184298', 'Cast Speed', 'percent', 76],
  [/^(\d+(?:\.\d+)?)% increased Critical Hit Chance$/i, 'explicit.stat_587431675', 'Critical Hit Chance', 'percent', 74],
  [/^(\d+(?:\.\d+)?)% increased Critical Hit Chance for Spells$/i, 'explicit.stat_737908626', 'Spell Crit Chance', 'percent', 74],
  [/^(\d+(?:\.\d+)?)% increased Critical Damage Bonus$/i, 'explicit.stat_3556824919', 'Crit Damage Bonus', 'percent', 74],
  [/^(\d+(?:\.\d+)?)% increased Spell Damage$/i, 'explicit.stat_2974417149', 'Spell Damage', 'percent', 68],
  [/^(\d+(?:\.\d+)?)% increased Elemental Damage with Attacks$/i, 'explicit.stat_387439868', 'Ele Damage w/ Attacks', 'percent', 68],
  [/^(\d+(?:\.\d+)?)% increased Fire Damage$/i, 'explicit.stat_3962278098', 'Fire Damage', 'percent', 64],
  [/^(\d+(?:\.\d+)?)% increased Cold Damage$/i, 'explicit.stat_3291658075', 'Cold Damage', 'percent', 64],
  [/^(\d+(?:\.\d+)?)% increased Lightning Damage$/i, 'explicit.stat_2231156303', 'Lightning Damage', 'percent', 64],
  [/^(\d+(?:\.\d+)?)% increased Chaos Damage$/i, 'explicit.stat_736967255', 'Chaos Damage', 'percent', 64],
  [/^(\d+(?:\.\d+)?)% increased Rarity of Items found$/i, 'explicit.stat_3917489142', 'Item Rarity', 'percent', 58],
  [/^Gain (\d+(?:\.\d+)?)% of Damage as Extra Fire Damage$/i, 'explicit.stat_3015669065', 'Extra Fire Damage', 'percent', 72],
  [/^Gain (\d+(?:\.\d+)?)% of Damage as Extra Cold Damage$/i, 'explicit.stat_2505884597', 'Extra Cold Damage', 'percent', 72],
  [/^Gain (\d+(?:\.\d+)?)% of Damage as Extra Lightning Damage$/i, 'explicit.stat_3278136794', 'Extra Lightning Damage', 'percent', 72],
  [/^Gain (\d+(?:\.\d+)?)% of Damage as Extra Chaos Damage$/i, 'explicit.stat_3398787959', 'Extra Chaos Damage', 'percent', 72],
]

const ADDED_DAMAGE_PATTERNS: readonly [RegExp, string, string][] = [
  [/^Adds (\d+) to (\d+) Physical Damage to Attacks$/i, 'explicit.stat_3032590688', 'Added Phys (Attacks)'],
  [/^Adds (\d+) to (\d+) Fire Damage to Attacks$/i, 'explicit.stat_1573130764', 'Added Fire (Attacks)'],
  [/^Adds (\d+) to (\d+) Cold Damage to Attacks$/i, 'explicit.stat_4067062424', 'Added Cold (Attacks)'],
  [/^Adds (\d+) to (\d+) Lightning Damage to Attacks$/i, 'explicit.stat_1754445556', 'Added Lightning (Attacks)'],
  [/^Adds (\d+) to (\d+) Chaos Damage to Attacks$/i, 'explicit.stat_674553446', 'Added Chaos (Attacks)'],
]

const EXPLICIT_STAT_KINDS = new Set(['unknown', 'explicit', 'fractured', 'desecrated', 'crafted', 'sanctified'])

function parseWaystoneTier(item: Item): number | undefined {
  const fromProp = parseFirstNumber(item.properties['Waystone Tier'] ?? item.properties['Map Tier'])
  if (fromProp) return Math.round(fromProp)
  const fromBase = /\bWaystone\s*\(Tier\s*(\d+)\)/i.exec(item.base ?? item.name)?.[1]
  return fromBase ? Number(fromBase) : undefined
}

function extractSmartStats(item: Item, tolerance: TradeTolerance = 'fair'): SmartStatFilter[] {
  const filters: SmartStatFilter[] = []
  const seen = new Set<string>()
  const add = (entry: SmartStatFilter) => {
    if (seen.has(entry.id)) return
    seen.add(entry.id)
    filters.push(entry)
  }

  // 1. High-value pseudo totals (combine multiple mods so trade finds better comps)
  const move = item.stats['Movement Speed']
  if (move && move > 0 && !item.uncertainStats.has('Movement Speed')) {
    add({
      id: 'pseudo.pseudo_increased_movement_speed',
      label: 'Movement Speed',
      value: smartRange(move, 'move', tolerance),
      priority: 95,
      unit: '%',
    })
  }

  const fireRes = !item.uncertainStats.has('Fire Resistance') ? (item.stats['Fire Resistance'] ?? 0) : 0
  const coldRes = !item.uncertainStats.has('Cold Resistance') ? (item.stats['Cold Resistance'] ?? 0) : 0
  const lightRes = !item.uncertainStats.has('Lightning Resistance') ? (item.stats['Lightning Resistance'] ?? 0) : 0
  const eleResCount = [fireRes, coldRes, lightRes].filter(v => v > 0).length
  if (item.totalElementalResistance && item.totalElementalResistance > 0) {
    if (eleResCount >= 2) {
      add({
        id: 'pseudo.pseudo_total_elemental_resistance',
        label: 'Total Elemental Resistance',
        value: smartRange(item.totalElementalResistance, 'resist', tolerance),
        priority: 88,
        unit: '%',
      })
    } else if (fireRes > 0) {
      add({ id: 'pseudo.pseudo_total_fire_resistance', label: 'Fire Resistance', value: smartRange(fireRes, 'resist', tolerance), priority: 84, unit: '%' })
    } else if (coldRes > 0) {
      add({ id: 'pseudo.pseudo_total_cold_resistance', label: 'Cold Resistance', value: smartRange(coldRes, 'resist', tolerance), priority: 84, unit: '%' })
    } else if (lightRes > 0) {
      add({ id: 'pseudo.pseudo_total_lightning_resistance', label: 'Lightning Resistance', value: smartRange(lightRes, 'resist', tolerance), priority: 84, unit: '%' })
    }
  } else {
    // When one elemental resistance is conditional/uncertain, still surface any certain elemental resistances.
    if (fireRes > 0) {
      add({ id: 'pseudo.pseudo_total_fire_resistance', label: 'Fire Resistance', value: smartRange(fireRes, 'resist', tolerance), priority: 84, unit: '%' })
    }
    if (coldRes > 0) {
      add({ id: 'pseudo.pseudo_total_cold_resistance', label: 'Cold Resistance', value: smartRange(coldRes, 'resist', tolerance), priority: 84, unit: '%' })
    }
    if (lightRes > 0) {
      add({ id: 'pseudo.pseudo_total_lightning_resistance', label: 'Lightning Resistance', value: smartRange(lightRes, 'resist', tolerance), priority: 84, unit: '%' })
    }
  }

  const chaosRes = item.stats['Chaos Resistance']
  if (chaosRes && chaosRes > 0 && !item.uncertainStats.has('Chaos Resistance')) {
    add({ id: 'pseudo.pseudo_total_chaos_resistance', label: 'Chaos Resistance', value: smartRange(chaosRes, 'resist', tolerance), priority: 86, unit: '%' })
  }

  const life = item.stats['Maximum Life']
  if (life && life >= 20 && !item.uncertainStats.has('Maximum Life')) {
    add({ id: 'pseudo.pseudo_total_life', label: 'Maximum Life', value: smartRange(life, 'flat', tolerance), priority: 85, unit: '' })
  }

  const spirit = item.properties.Spirit === undefined ? item.stats.Spirit : undefined
  if (spirit && spirit >= 15 && !item.uncertainStats.has('Spirit')) {
    add({ id: 'explicit.stat_3981240776', label: 'Spirit', value: smartRange(spirit, 'flat', tolerance), priority: 90, unit: '' })
  }

  const str = !item.uncertainStats.has('Strength') ? (item.stats.Strength ?? 0) : 0
  const dex = !item.uncertainStats.has('Dexterity') ? (item.stats.Dexterity ?? 0) : 0
  const intel = !item.uncertainStats.has('Intelligence') ? (item.stats.Intelligence ?? 0) : 0
  const attrCount = [str, dex, intel].filter(v => v > 0).length
  const totalAttr = str + dex + intel
  if (attrCount >= 2 && totalAttr >= 24 && !item.uncertainStats.has('Strength') && !item.uncertainStats.has('Dexterity') && !item.uncertainStats.has('Intelligence')) {
    add({ id: 'pseudo.pseudo_total_attributes', label: 'Total Attributes', value: smartRange(totalAttr, 'flat', tolerance), priority: 66, unit: '' })
  } else {
    if (str >= 15) {
      add({ id: 'pseudo.pseudo_total_strength', label: 'Strength', value: smartRange(str, 'flat', tolerance), priority: 62, unit: '' })
    }
    if (dex >= 15) {
      add({ id: 'pseudo.pseudo_total_dexterity', label: 'Dexterity', value: smartRange(dex, 'flat', tolerance), priority: 62, unit: '' })
    }
    if (intel >= 15) {
      add({ id: 'pseudo.pseudo_total_intelligence', label: 'Intelligence', value: smartRange(intel, 'flat', tolerance), priority: 62, unit: '' })
    }
  }

  const mana = item.stats['Maximum Mana']
  if (mana && mana >= 45 && !item.uncertainStats.has('Maximum Mana')) {
    add({ id: 'pseudo.pseudo_total_mana', label: 'Maximum Mana', value: smartRange(mana, 'flat', tolerance), priority: 55, unit: '' })
  }

  // 2. Scan plain Ctrl+C (unknown) and Ctrl+Alt+C (explicit/fractured/desecrated/crafted/sanctified) lines
  const explicitLines = item.modifierGroups.length
    ? item.modifierGroups
        .filter(g => EXPLICIT_STAT_KINDS.has(g.kind))
        .flatMap(g => g.lines)
    : item.modifiers

  const accumulated = new Map<string, { id: string; label: string; kind: SmartRangeKind; priority: number; total: number; unit: '%' | '' }>()
  const addAccumulated = (id: string, label: string, kind: SmartRangeKind, priority: number, amount: number, unit: '%' | '') => {
    if (!Number.isFinite(amount) || amount <= 0) return
    const existing = accumulated.get(id)
    if (existing) existing.total += amount
    else accumulated.set(id, { id, label, kind, priority, total: amount, unit })
  }

  for (const raw of explicitLines) {
    const line = cleanModLine(raw)
    if (!line) continue
    for (const [pattern, id, label] of SKILL_LEVEL_PATTERNS) {
      const m = pattern.exec(line)
      if (m) addAccumulated(id, label, 'level', 98, Number(m[1]), '')
    }
    for (const [pattern, id, label, kind, priority] of SINGLE_EXPLICIT_PATTERNS) {
      const m = pattern.exec(line)
      if (m) addAccumulated(id, label, kind, priority, Number(m[1]), kind === 'percent' ? '%' : '')
    }
    for (const [pattern, id, label] of ADDED_DAMAGE_PATTERNS) {
      const m = pattern.exec(line)
      if (m) {
        const avg = (Number(m[1]) + Number(m[2])) / 2
        if (avg >= 5) addAccumulated(id, label, 'added', 70, avg, '')
      }
    }
  }

  for (const entry of accumulated.values()) {
    add({
      id: entry.id,
      label: entry.label,
      value: smartRange(entry.total, entry.kind, tolerance),
      priority: entry.priority,
      unit: entry.unit,
    })
  }

  return filters.sort((a, b) => b.priority - a.priority)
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
        : candidates.stats.slice(0, 5)
      if (smartStats.length) {
        queryObj.stats = [{
          type: 'and',
          filters: smartStats.map(stat => ({ id: stat.id, value: stat.value })),
        }]
        for (const stat of smartStats) {
          const unit = stat.unit ?? (/Resistance|Speed|Chance|Bonus|Damage|Rarity/i.test(stat.label) && !/^Added /i.test(stat.label) ? '%' : '')
          summaryLines.push(stat.label + ': ' + formatRange(stat.value, unit))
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
  const statCount = Array.isArray(queryObj.stats)
    ? ((queryObj.stats[0] as { filters?: unknown[] })?.filters?.length ?? 0)
    : 0

  return {
    url,
    summary: summaryLines.join('\n'),
    filterCount: statCount + Object.keys(filtersObj).length,
    query: payload,
  }
}
