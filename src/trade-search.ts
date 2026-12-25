import { listingTextRule, splitListingFilters, type ListingFilter } from './listing-text'
import { isCorruptedItem, type Item } from './items'
import priceBases from './price-bases.json'
import { itemQuantity } from './intelligence'
import { countAffixes } from './modifiers'
import { requirementMeta, type UpgradeGoal } from './upgrade-goal'
import type { BudgetCurrency } from './craft-budget'
import { exactAnointmentTradeId } from './price-anointment'
import { TRARTHAN_AMMO_LOCK_ID, collectUnmatchedModifiers, coveredByTotal, matchItemModifiers, observedTradeTotals, tradeStatScope, type MatchedTradeStat, type PriceStatCategory, type TradeStatMatch } from './trade-stats'

export type SmartRangeKind = 'resist' | 'flat' | 'percent' | 'move' | 'level' | 'defense' | 'added'
export type TradeTolerance = 'tight' | 'fair' | 'wide'

export interface StatRange {
  min: number
  max?: number
}

export interface SmartStatFilter {
  key: string
  id: string
  ids: string[]
  exactIds: string[]
  pool: TradeStatMatch['pool']
  matchMode: TradeStatMatch['matchMode']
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
  'bows': 'weapon.bow', 'crossbows': 'weapon.crossbow', 'traps': 'weapon.trap',
  'wands': 'weapon.wand', 'sceptres': 'weapon.sceptre', 'staves': 'weapon.staff',
  'helmets': 'armour.helmet', 'body armours': 'armour.chest', 'body armour': 'armour.chest',
  'gloves': 'armour.gloves', 'boots': 'armour.boots', 'quivers': 'armour.quiver',
  'shields': 'armour.shield', 'crest shields': 'armour.crestshield', 'tower shields': 'armour.towershield', 'targes': 'armour.targe', 'foci': 'armour.focus', 'bucklers': 'armour.buckler',
  'amulets': 'accessory.amulet', 'amulet': 'accessory.amulet',
  'belts': 'accessory.belt', 'belt': 'accessory.belt',
  'rings': 'accessory.ring', 'ring': 'accessory.ring',
  'jewels': 'jewel', 'life flasks': 'flask.life', 'mana flasks': 'flask.mana', 'charms': 'flask.charm',
  'waystones': 'map.waystone', 'waystone': 'map.waystone',
  'tablet': 'map.tablet', 'tablets': 'map.tablet', 'precursor tablets': 'map.tablet', 'relics': 'sanctum.relic',
}


function parseFirstNumber(raw?: string): number | undefined {
  if (!raw) return undefined
  const match = raw.trim().match(/^\+?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?=%|\s|$)/)
  if (!match) return undefined
  const num = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(num) && num > 0 && num <= Number.MAX_SAFE_INTEGER ? num : undefined
}


function copiedGemLevel(item: Item) {
  const number = parseFirstNumber(item.properties.Level)
  if (number) return Math.round(number)
  const named = /^Uncut (?:Skill|Spirit|Support) Gem \(Level (\d{1,2})\)$/i.exec(item.name)
  return named ? Number(named[1]) || undefined : undefined
}

// Identity rules verified against Exiled Exchange 2 v1.0.104 (Trade2).
function uncutGemBounds(name: string, level: number): StatRange {
  return level < 18 && !/^Uncut Support Gem/i.test(name)
    ? { min: Math.max(1, level - 1), max: level + 1 }
    : { min: level }
}

function isUncutGemName(name: string) {
  return /^Uncut (?:Skill|Support|Spirit) Gem(?:\s|$)/i.test(name)
}

function isCutGem(item: Item) {
  return !isUncutGemName(item.name) && (item.rarity === 'Gem' || /\bgems?\b/i.test(item.itemClass))
}

function copiedAreaBounds(item: Item): StatRange | undefined {
  const area = parseFirstNumber(item.properties['Area Level'])
  if (!area || !Number.isSafeInteger(area)) return undefined
  const family = (item.base ?? item.name).toLowerCase()
  const brackets = family === 'djinn barya' ? [75, 60, 45, 1]
    : family === 'inscribed ultimatum' ? [75, 60, 1] : undefined
  const min = brackets?.find(x => area >= x)
  return min === undefined ? { min: area } : { min, max: area }
}

function parseWaystoneTier(item: Item): number | undefined {
  const fromProp = parseFirstNumber(item.properties['Waystone Tier'] ?? item.properties['Map Tier'])
  if (fromProp) return Math.round(fromProp)
  const fromBase = /\bWaystone\s*\(Tier\s*(\d+)\)/i.exec((item.base ?? '') + ' ' + item.name)?.[1]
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

function duplicateSameFamilyKeys(
  stats: readonly MatchedTradeStat[],
  isEligible: (stat: MatchedTradeStat) => boolean,
): Set<string> {
  const suffixWinner = new Map<string, MatchedTradeStat>()
  const duplicateKeys = new Set<string>()
  const beats = (candidate: MatchedTradeStat, incumbent: MatchedTradeStat) => {
    const cMag = Math.abs(candidate.rolled ?? 0)
    const iMag = Math.abs(incumbent.rolled ?? 0)
    return cMag > iMag || (cMag === iMag && candidate.priority > incumbent.priority)
  }
  for (const s of stats) {
    if (s.isPseudo || !isEligible(s)) continue
    const suffixes = [...new Set(s.exactIds.map(id => id.split('.')[1]).filter(Boolean))]
    if (!suffixes.length) continue
    const incumbents = [...new Set(suffixes.map(sf => suffixWinner.get(sf)).filter((v): v is MatchedTradeStat => Boolean(v)))]
    if (incumbents.some(inc => !beats(s, inc))) {
      duplicateKeys.add(s.key)
      continue
    }
    for (const inc of incumbents) duplicateKeys.add(inc.key)
    for (const sf of suffixes) suffixWinner.set(sf, s)
  }
  return duplicateKeys
}

function isOptionalCraftedChaos(stat: Pick<MatchedTradeStat, 'pool' | 'rawText'>) {
  return stat.pool === 'crafted' && /^\+?\d+% to Chaos Resistance$/i.test(stat.rawText.replace(/\s+\(crafted\)$/i, ''))
}

// Inherent movement speed alone should not narrow a comparison. An observed
// rolled contribution can still produce a combined pseudo and explicit rows
// remain selectable.
function isOptionalMovement(stat: Pick<MatchedTradeStat, 'pool' | 'statCategory' | 'conditional' | 'rolled'>) {
  return stat.statCategory === 'movement' && (stat.pool === 'implicit' || stat.conditional || (stat.rolled ?? 0) <= 0)
}

function isOptionalLife(stat: Pick<MatchedTradeStat, 'key' | 'rawText' | 'conditional'>) {
  return Boolean(stat.conditional && (stat.key === 'pseudo:total-life' || /\bmaximum Life\b/i.test(stat.rawText)))
}

function defaultTotalKeys(stats: readonly MatchedTradeStat[]) {
  return new Set(stats.filter(row => row.isPseudo && !isOptionalLife(row)).map(row => row.key))
}

function isSafeJewelleryDefault(stat: MatchedTradeStat, category?: string) {
  if (!category?.startsWith('accessory.')) return true
  // An ordinary jewellery comparison shouldn't require a build condition
  // from the copied item. The exact stat remains available to select manually.
  return !stat.conditional && (stat.rolled === undefined || stat.rolled > 0)
}

function extractSmartStats(item: Item, tolerance: TradeTolerance = 'fair'): SmartStatFilter[] {
  const stats = matchItemModifiers(item)
  const category = TRADE_CATEGORIES[item.itemClass.toLowerCase()]
  const totalKeys = defaultTotalKeys(stats)
  const isCandidate = (stat: MatchedTradeStat) =>
    stat.rolled !== undefined &&
    stat.rolled > 0 &&
    isSafeJewelleryDefault(stat, category) &&
    !isOptionalCraftedChaos(stat) &&
    !isOptionalMovement(stat) &&
    !isOptionalLife(stat) &&
    !coveredByTotal(stat, totalKeys) &&
    !OPTIONAL_PSEUDO_KEYS.has(stat.key) &&
    stat.pool !== 'rune'
  const duplicateKeys = duplicateSameFamilyKeys(stats, isCandidate)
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
      key: stat.key,
      id,
      ids: stat.ids,
      exactIds: stat.exactIds,
      pool: stat.pool,
      matchMode: stat.matchMode,
      scope: tradeStatScope(stat),
      label: label + (stat.isLocal ? ' (Local)' : ''),
      value: smartRange(stat.rolled, kind, tolerance),
      priority: stat.priority,
      unit: stat.unit,
      defaultCandidate: isCandidate(stat) && !duplicateKeys.has(stat.key),
    }]
  })
}

export function extractTradeCandidates(item: Item, tolerance: TradeTolerance = 'fair'): TradeCandidates {
  const category = TRADE_CATEGORIES[item.itemClass.toLowerCase()]
  const base = tradeBase(item, category)
  const itemClassLower = item.itemClass.toLowerCase()
  const isAreaLevelItem = itemClassLower === 'trial coins' || itemClassLower === 'inscribed ultimatum' || itemClassLower === 'expedition logbooks'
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
  if (range.max === undefined) return `${range.min}${suffix}+`
  if (range.min < 0 || range.max < 0) return `${range.min}${suffix} to ${range.max}${suffix}`
  return `${range.min}${suffix}–${range.max}${suffix}`
}

export const TRADE_COMPLEXITY_LIMIT = 48

export function estimateTradeQueryComplexity(query: Record<string, unknown>): number {
  let score = 2 // status
  if (typeof query.name === 'string' && query.name.length) score += 2
  if (typeof query.type === 'string' && query.type.length) score += 2

  const filters = query.filters
  if (filters && typeof filters === 'object' && !Array.isArray(filters)) {
    for (const section of Object.values(filters as Record<string, unknown>)) {
      if (!section || typeof section !== 'object' || Array.isArray(section)) continue
      const inner = (section as { filters?: unknown }).filters
      if (!inner || typeof inner !== 'object' || Array.isArray(inner)) continue
      const entries = Object.keys(inner as Record<string, unknown>).length
      if (entries > 0) score += 1 + entries * 2
    }
  }

  const stats = query.stats
  if (Array.isArray(stats)) {
    for (const group of stats) {
      if (!group || typeof group !== 'object' || Array.isArray(group)) continue
      const type = (group as { type?: unknown }).type
      const groupFilters = (group as { filters?: unknown }).filters
      const len = Array.isArray(groupFilters) ? groupFilters.length : 0
      if (len > 0) score += type === 'and' ? 1 + len * 2 : 10 + len
    }
  }

  return score
}

interface CompactableStat {
  key: string
  ids: string[]
  exactIds: string[]
  pool: TradeStatMatch['pool']
  matchMode: TradeStatMatch['matchMode']
  keepAnyOrigin?: boolean
  priority: number
  value?: { min?: number; max?: number }
}

function compactStatsForTradeBudget(
  queryObj: Record<string, unknown>,
  stats: CompactableStat[],
  fixedGroups: readonly FixedTradeStatGroup[] = [],
): { compactedStatKeys: string[]; estimatedComplexity: number } {
  const effective = stats.map((s, index) => ({ ...s, index, compacted: false }))
  const applyGroups = () => {
    const rawGroups = [...tradeStatGroups(effective), ...fixedGroups]
    const mergedAndFilters: { id: string; value?: { min?: number; max?: number } }[] = []
    const otherGroups: FixedTradeStatGroup[] = []
    for (const group of rawGroups) {
      if (group.type === 'and') mergedAndFilters.push(...group.filters)
      else otherGroups.push(group as FixedTradeStatGroup)
    }
    const groups = mergedAndFilters.length
      ? [{ type: 'and', filters: mergedAndFilters }, ...otherGroups]
      : otherGroups
    if (groups.length) queryObj.stats = groups
    else delete queryObj.stats
    return estimateTradeQueryComplexity(queryObj)
  }

  let estimatedComplexity = applyGroups()
  const compactedStatKeys: string[] = []

  const candidateTier = (s: (typeof effective)[number]) => {
    if (s.exactIds.length === 1 && s.pool === 'explicit') return 0
    if (s.exactIds.length === 1) return 1
    return 2
  }

  while (estimatedComplexity > TRADE_COMPLEXITY_LIMIT) {
    const candidates = effective.filter(
      s => !s.compacted && !s.keepAnyOrigin && s.matchMode === 'effect' && s.exactIds.length > 0 && s.ids.length > s.exactIds.length,
    )
    if (!candidates.length) break
    candidates.sort((a, b) => {
      const tierDiff = candidateTier(a) - candidateTier(b)
      if (tierDiff !== 0) return tierDiff
      if (a.priority !== b.priority) return a.priority - b.priority
      const savedDiff = (b.ids.length - b.exactIds.length) - (a.ids.length - a.exactIds.length)
      if (savedDiff !== 0) return savedDiff
      return b.index - a.index
    })
    const pick = candidates[0]
    pick.ids = pick.exactIds
    pick.compacted = true
    compactedStatKeys.push(pick.key)
    estimatedComplexity = applyGroups()
  }

  return { compactedStatKeys, estimatedComplexity }
}

interface FixedTradeStatGroup {
  type: 'not' | 'and'
  filters: readonly { id: string; value?: { min?: number; max?: number } }[]
}

function isTrarthanCannon(item: Item): boolean {
  return (item.base ?? item.name).trim().toLowerCase() === 'trarthan cannon' ||
    item.modifiers.some(line => /^Cannot load or fire Ammunition(?: \(implicit\))?$/i.test(line.trim()))
}

function crossbowIdentityGroups(category: string | undefined, cannon: boolean): FixedTradeStatGroup[] {
  return category === 'weapon.crossbow' && !cannon && TRARTHAN_AMMO_LOCK_ID
    ? [{ type: 'not', filters: [{ id: TRARTHAN_AMMO_LOCK_ID }] }]
    : []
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

function qualityComparison(item: Item) {
  const copiedQuality = Math.max(0, parseFirstNumber(item.properties.Quality) ?? 0)
  const locked = isCorruptedItem(item) || item.flags.some(flag => ['Mirrored', 'Sanctified', 'Unmodifiable'].includes(flag))
  const comparisonQuality = locked ? copiedQuality : Math.max(20, copiedQuality)
  return { comparisonQuality, scale: (100 + comparisonQuality) / (100 + copiedQuality) }
}

function copiedDefenceFilters(item: Item, category?: string) {
  const fields = [['ar', 'Armour'], ['ev', 'Evasion Rating'], ['es', 'Energy Shield'], ['ward', 'Runic Ward']] as const
  const { scale, comparisonQuality } = qualityComparison(item)
  return fields.flatMap(([key, label]) => {
    const copied = Math.round(parseFirstNumber(item.properties[label]) ?? 0)
    if (copied <= 0) return []
    const rolled = Math.round(copied * (category?.startsWith('armour.') ? scale : 1))
    return [{ key, label: key === 'ev' ? 'Evasion' : label, rolled, ...(rolled !== copied ? {
      copiedRoll: copied, conditionNote: comparisonQuality + '% quality comparison (copied: ' + copied + ')',
    } : {}) }]
  })
}

const PHYSICAL_DPS_WEAPONS = new Set([
  'weapon.oneaxe', 'weapon.twoaxe', 'weapon.onesword', 'weapon.twosword',
  'weapon.onemace', 'weapon.twomace', 'weapon.bow', 'weapon.crossbow',
  'weapon.warstaff', 'weapon.spear', 'weapon.flail', 'weapon.trap',
  'weapon.claw', 'weapon.dagger', 'weapon.talisman',
])

function weaponDpsFilters(item: Item, category?: string) {
  const physical = (item.physicalDps ?? 0) * qualityComparison(item).scale
  const elemental = item.elementalDps ?? 0
  // Trade's physical + elemental comparison follows the reference; chaos is separate.
  // Pure-chaos bases (e.g. Cultist Bow) have neither physical nor elemental damage.
  const total = physical + elemental
  const rows: { key: 'dps' | 'pdps' | 'edps'; label: string; rolled: number; enabled: boolean }[] = []
  if (total <= 0) {
    const chaos = item.chaosDps ?? 0
    if (chaos > 0) rows.push({ key: 'dps', label: 'Total DPS', rolled: Math.round(chaos), enabled: true })
    return rows
  }
  rows.push({ key: 'dps', label: 'Total DPS', rolled: Math.round(total), enabled: elemental > 0 })
  if (physical > 0) rows.push({
    key: 'pdps', label: 'Physical DPS', rolled: Math.round(physical),
    enabled: PHYSICAL_DPS_WEAPONS.has(category ?? '') && physical / total >= 0.67,
  })
  if (elemental > 0) rows.push({
    key: 'edps', label: 'Elemental DPS', rolled: Math.round(elemental), enabled: elemental / total >= 0.15,
  })
  // Trade compares a quality-adjusted target, but the listing drawer compares
  // actual equipment against the copy at its current quality.
  return rows.map(row => {
    const copiedRoll = Math.round((row.key === 'edps' ? 0 : item.physicalDps ?? 0) +
      (row.key === 'pdps' ? 0 : elemental))
    return copiedRoll === row.rolled ? row : { ...row, copiedRoll,
      conditionNote: qualityComparison(item).comparisonQuality + '% quality comparison (copied: ' + copiedRoll + ')' }
  })
}

export function buildSmartTradeSearch(item: Item, league = '', options: SmartTradeOptions = {}): SmartTradeSearch {
  const cleanLeague = league.trim()
  const baseUrl = cleanLeague
    ? 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(cleanLeague)
    : 'https://www.pathofexile.com/trade2/search/poe2/Standard'

  const tolerance: TradeTolerance = options.tolerance ?? 'fair'
  if (item.flags.includes('Unidentified') && /^(Rare|Magic)$/.test(item.rarity)) {
    const draft = buildPriceCheckDraft(item, league, tolerance)
    const compiled = compilePriceCheckQuery({ ...draft, matchBase: options.matchBase ?? draft.matchBase,
      corrupted: options.corrupted ?? draft.corrupted })
    return { url: compiled.fallbackUrl, summary: compiled.summary, filterCount: compiled.activeFilterCount, query: compiled.payload }
  }
  const candidates = extractTradeCandidates(item, tolerance)
  const queryObj: Record<string, unknown> = {
    status: { option: 'securable' },
  }
  const filtersObj: Record<string, unknown> = {}
  const miscFilters: Record<string, unknown> = {}
  const summaryLines: string[] = [item.name + (item.base && item.base !== item.name ? ' (' + item.base + ')' : '')]
  let statCount = 0

  if (item.rarity === 'Unique' && !item.flags.includes('Unidentified')) {
    queryObj.name = item.name
    if (item.base) queryObj.type = item.base
    filtersObj.type_filters = { filters: { rarity: { option: 'unique' } } }
    if (options.corrupted === 'yes' || (options.corrupted === undefined && isCorruptedItem(item))) {
      miscFilters.corrupted = { option: 'true' }
      summaryLines.push('Corrupted: Yes')
    } else if (options.corrupted === 'no') {
      miscFilters.corrupted = { option: 'false' }
      summaryLines.push('Corrupted: No')
    }
    const sockets = countCopiedSockets(item.properties.Sockets)
    if (sockets && shouldFilterUniqueSockets(item, sockets)) {
      filtersObj.equipment_filters = { filters: { rune_sockets: { min: sockets } } }
      summaryLines.push('Rune Sockets: ' + sockets + '+')
    }
    summaryLines.push('Unique exact name + base')
  } else if (item.rarity === 'Unique' && item.flags.includes('Unidentified')) {
    if (candidates.base) queryObj.type = candidates.base
    filtersObj.type_filters = { filters: { rarity: { option: 'unique' } } }
    miscFilters.identified = { option: 'false' }
    if (item.unidentifiedTier && item.unidentifiedTier >= 5) {
      miscFilters.unidentified_tier = { min: item.unidentifiedTier }
      summaryLines.push('Unidentified tier: ' + item.unidentifiedTier + '+')
    }
    summaryLines.push('Unidentified Unique' + (candidates.base ? ' (' + candidates.base + ')' : ''))
    if (options.corrupted === 'yes' || (options.corrupted === undefined && isCorruptedItem(item))) {
      miscFilters.corrupted = { option: 'true' }
      summaryLines.push('Corrupted: Yes')
    } else if (options.corrupted === 'no') {
      miscFilters.corrupted = { option: 'false' }
      summaryLines.push('Corrupted: No')
    }
  } else if (isCutGem(item)) {
    const draft = buildPriceCheckDraft(item, league, tolerance)
    queryObj.type = draft.itemBase || draft.itemName
    for (const prop of draft.properties.filter(p => p.enabled)) {
      const out = prop.group === 'type_filters'
        ? (filtersObj.type_filters ??= { filters: {} }) as { filters: Record<string, unknown> }
        : { filters: miscFilters }
      out.filters[prop.key] = { ...(prop.min === undefined ? {} : { min: prop.min }), ...(prop.max === undefined ? {} : { max: prop.max }) }
      if (prop.min !== undefined) summaryLines.push(prop.label + ': ' + formatRange({min: prop.min, max: prop.max}, prop.unit))
    }
    const corruption = cutGemCorruptionFilters({ ...draft, corrupted: options.corrupted ?? draft.corrupted,
      corruptionEdited: options.corrupted !== undefined })
    Object.assign(miscFilters, corruption)
    if (corruption.corrupted) summaryLines.push('Corrupted: ' + (corruption.corrupted.option === 'true' ? 'Yes' : 'No'))
    if (corruption.twice_corrupted) summaryLines.push('Twice corrupted: No')
  } else if (item.rarity === 'Currency' || /^Uncut (?:Skill|Support|Spirit) Gem/i.test(item.name)) {
    const gemMatch = /^(Uncut (?:Skill|Support|Spirit) Gem)/i.exec(item.name)
    queryObj.type = gemMatch ? gemMatch[1] : item.name
    const gemLevel = copiedGemLevel(item)
    if (gemMatch && gemLevel) {
      miscFilters.gem_level = uncutGemBounds(gemMatch[1], gemLevel)
      summaryLines.push('Gem Level: ' + gemLevel)
    } else {
      const area = copiedAreaBounds(item)
      const baseName = item.base ?? item.name
      const isAreaItem = /^(Djinn Barya|Inscribed Ultimatum|Expedition Logbook)$/i.test(baseName) ||
        ['trial coins', 'inscribed ultimatum', 'expedition logbooks'].includes(item.itemClass.toLowerCase())
      if (area && isAreaItem) {
        miscFilters.area_level = area
        summaryLines.push('Area level: ' + formatRange(area))
      }
      const qty = itemQuantity(item)
      if (qty > 1) summaryLines.push('Stack: ' + qty + '×')
    }
  } else {
    const category = candidates.category
    const itemClassLower = item.itemClass.toLowerCase()
    const isAreaItem = itemClassLower === 'trial coins' || itemClassLower === 'inscribed ultimatum' || itemClassLower === 'expedition logbooks'
    const cannon = category === 'weapon.crossbow' && isTrarthanCannon(item)
    const fixedGroups = crossbowIdentityGroups(category, cannon)
    const typeFilters: Record<string, unknown> = {}
    if ((options.matchBase || cannon) && candidates.base) {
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
    if (isAreaItem) {
      const area = copiedAreaBounds(item)
      if (area) {
        miscFilters.area_level = area
        summaryLines.push('Area level: ' + formatRange(area))
      }
    }

    const waystoneTier = parseWaystoneTier(item)
    if (waystoneTier) {
      filtersObj.map_filters = { filters: { map_tier: { min: waystoneTier, max: waystoneTier } } }
      summaryLines.push('Waystone Tier: ' + waystoneTier)
      const affixes = item.modifierGroups.length >= 8
        ? matchItemModifiers(item).find(row => row.key === 'pseudo:map-affix-count') : undefined
      if (affixes?.rolled !== undefined) {
        queryObj.stats = [{ type: 'and', filters: [{ id: affixes.ids[0], value: { min: affixes.rolled } }] }]
        statCount += 1
        summaryLines.push('Waystone Modifiers: ' + affixes.rolled + '+')
      }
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
    if (includeDps && category?.startsWith('weapon.')) {
      for (const row of weaponDpsFilters(item, category)) {
        if (!row.enabled) continue
        const range = smartRange(row.rolled, 'defense', tolerance)
        eqFilters[row.key] = range
        summaryLines.push(row.label + ': ' + formatRange(range))
      }
    } else if (includeDps && candidates.dps) {
      eqFilters.dps = candidates.dps.value
      summaryLines.push(candidates.dps.label + ': ' + formatRange(candidates.dps.value))
    } else if (!candidates.dps && includeDefense) {
      for (const { key, label, rolled } of copiedDefenceFilters(item, category)) {
        if (key === 'ward') continue
        const range = smartRange(rolled, 'defense', tolerance)
        eqFilters[key] = range
        summaryLines.push(label + ': ' + formatRange(range))
      }
    }
    const weaponSpirit = category?.startsWith('weapon.') ? parseFirstNumber(item.properties.Spirit) : undefined
    if (weaponSpirit && options.includeDefense !== false) {
      const range = smartRange(weaponSpirit, 'defense', tolerance)
      eqFilters.spirit = range
      summaryLines.push('Spirit: ' + formatRange(range))
    }
    if (Object.keys(eqFilters).length) {
      filtersObj.equipment_filters = { filters: eqFilters }
    }

    if (Object.keys(miscFilters).length) {
      filtersObj.misc_filters = { filters: miscFilters }
    }
    if (Object.keys(filtersObj).length) queryObj.filters = filtersObj

    // Smart Stat Filters (selected subset or top 5 ranked stats with tolerance bands)
    if (fixedGroups.length) {
      queryObj.stats = fixedGroups
      summaryLines.push('Trarthan Cannon excluded (ammunition lock)')
    }
    const isCasterNoDps = category === 'weapon.wand' || category === 'weapon.staff' || category === 'weapon.sceptre'
    if (!item.flags.includes('Unidentified') && !waystoneTier) {
      const selectedSet = options.selectedIds !== undefined ? new Set(options.selectedIds) : undefined
      const smartStats = selectedSet
        ? candidates.stats.filter(stat => selectedSet.has(stat.id))
        : (category?.startsWith('weapon.') && !isCasterNoDps) ? [] : defaultSmartStats(candidates.stats)
      if (smartStats.length) {
        const { compactedStatKeys } = compactStatsForTradeBudget(
          queryObj,
          smartStats.map(stat => ({
            key: stat.key,
            ids: stat.ids,
            exactIds: stat.exactIds,
            pool: stat.pool,
            matchMode: stat.matchMode,
            priority: stat.priority,
            value: stat.value,
          })),
          fixedGroups,
        )
        const compactedSet = new Set(compactedStatKeys)
        statCount = smartStats.length
        for (const stat of smartStats) {
          const unit = stat.unit ?? (/Resistance|Speed|Chance|Bonus|Damage|Rarity/i.test(stat.label) && !/^Added /i.test(stat.label) ? '%' : '')
          const effectiveScope = compactedSet.has(stat.key)
            ? tradeStatScope({ ids: stat.exactIds, exactIds: stat.exactIds, comparableIds: stat.ids, matchMode: 'exact', comparableSupported: true, pool: stat.pool })
            : stat.scope
          summaryLines.push(stat.label + ': ' + formatRange(stat.value, unit) + ' (' + effectiveScope + ')')
        }
        if (compactedStatKeys.length) {
          const n = compactedStatKeys.length
          summaryLines.push(`Trade filter limit: narrowed ${n} ${n === 1 ? 'modifier' : 'modifiers'} to exact origin`)
        }
      }
    }
  }

  if (queryObj.filters === undefined) {
    if (Object.keys(miscFilters).length) {
      filtersObj.misc_filters = { filters: miscFilters }
    }
    if (Object.keys(filtersObj).length) queryObj.filters = filtersObj
  }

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
  'ring 3': 'accessory.ring',
  'weapon 1': 'weapon',
  'weapon 2': 'weapon',
  'weapon 1 swap': 'weapon',
  'weapon 2 swap': 'weapon',
  'weapon 1 set 3': 'weapon',
  'weapon 2 set 3': 'weapon',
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

  const queryObj: Record<string, unknown> = { status: { option: 'securable' } }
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

export const TRADE_LISTED_OPTIONS = ['', '1hour', '3hours', '12hours', '1day', '3days', '1week', '2weeks', '1month', '2months'] as const
export const TRADE_RARITY_OPTIONS = ['default', 'normal', 'magic', 'rare', 'nonunique', 'unique'] as const
export interface TradeAdvancedOptions {
  listed?: typeof TRADE_LISTED_OPTIONS[number]
  minimumStock?: number
  bulkHave?: 'exalted' | 'chaos' | 'divine'
  foilOnly?: boolean
  identified?: 'default' | 'any' | 'yes' | 'no'
  rarity?: typeof TRADE_RARITY_OPTIONS[number]
  mirrored?: 'default' | 'any' | 'no'
  sanctified?: 'default' | 'any' | 'no'
  fractured?: 'default' | 'any' | 'no'
  includeUltimatumHint?: boolean
  includeUnrevealed?: boolean
}

export type PriceTolerance = 'tight' | 'fair' | 'wide' | 'exact' | 'tier'
export type PriceBoundMode = 'range' | 'min-only'

export type PricePropertyKey =
  | 'dps' | 'pdps' | 'edps' | 'aps' | 'crit'
  | 'ar' | 'ev' | 'es' | 'ward' | 'block' | 'spirit'
  | 'ilvl' | 'area_level' | 'quality' | 'rune_sockets'
  | 'gem_level' | 'gem_sockets'
  | 'map_tier' | 'map_iir' | 'map_revives' | 'map_packsize'
  | 'map_bonus' | 'map_rare_monsters' | 'map_magic_monsters'
  | 'lvl' | 'reload_time'

export interface PricePropertyFilter {
  key: PricePropertyKey
  group: 'equipment_filters' | 'type_filters' | 'misc_filters' | 'map_filters' | 'req_filters'
  label: string
  rolled: number
  unit: '%' | ''
  enabled: boolean
  min?: number
  max?: number
  step?: number
  edited?: boolean
  conditionNote?: string
  /** Unadjusted number from the copied tooltip, for like-for-like listing deltas. */
  copiedRoll?: number
  /** Semantic defaults stay stable when changing roll tolerance. */
  fixedBounds?: Pick<PricePropertyFilter, 'min' | 'max'>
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
  negated?: boolean
  statCategory: PriceStatCategory
  affix?: 'prefix' | 'suffix'
  tier?: number
  modName?: string
  tierRange?: readonly [number, number]
  enabled: boolean
  min?: number
  max?: number
  /** A deliberate Any origin choice must never be narrowed for the guest budget. */
  keepAnyOrigin?: boolean
  edited?: boolean
}

export interface PriceCheckDraft {
  exactModifiers?: boolean
  expandedTotals?: Record<string, string[]>
  broadened?: string
  mode: 'unique' | 'currency' | 'gem' | 'waystone' | 'jewel' | 'flask' | 'equipment'
  itemKey: string
  itemName: string
  itemBase?: string
  itemClass: string
  rarity: string
  category?: string
  league: string
  stackSize?: number
  tolerance: PriceTolerance
  boundMode: PriceBoundMode
  status: TradeStatusOption
  currency: TradePriceCurrencyOption
  priceMin?: number
  priceMax?: number
  corrupted: 'any' | 'no' | 'yes'
  unidentified?: boolean
  unidentifiedTier?: number
  foilObserved?: boolean
  cannonObserved?: boolean
  observedUltimatumHint?: Item['ultimatumHint']
  observedUnrevealed?: number
  /** An isolated what-if comparison, never set on a normal captured item. */
  projectedAnointment?: string
  tradeOptions?: TradeAdvancedOptions
  singleCorruptedCutGem?: boolean
  corruptionEdited?: boolean
  isMirrored?: boolean
  isSanctified?: boolean
  matchBase: boolean
  collapseByAccount: boolean
  properties: PricePropertyFilter[]
  stats: PriceStatFilter[]
  /** Stable section membership while players edit the selected rows. */
  suggestedStats?: string[]
  listingFilters?: ListingFilter[]
  unmatchedModifiers: string[]
  unindexedSkills?: string[]
  hasTierRanges: boolean
  prefixCount?: number
  suffixCount?: number
}

export interface CompiledPriceCheckQuery {
  payload: Record<string, unknown>
  fallbackUrl: string
  activeFilterCount: number
  estimatedComplexity: number
  compactedStatKeys: string[]
  conditions: string[]
  summary: string
}

function roundStatValue(value: number, allowDecimal = false): number {
  if (!Number.isFinite(value)) return 0
  return allowDecimal ? Math.round(value * 100) / 100 : Math.round(value)
}

export type PropBoundKind = 'identity' | 'floor' | 'quality' | 'defense' | 'decimal'

function propBoundKind(prop: Pick<PricePropertyFilter, 'key' | 'step'>): PropBoundKind {
  if (prop.key === 'gem_level' || prop.key === 'map_tier') return 'identity'
  if (prop.key === 'ilvl' || prop.key === 'rune_sockets' || prop.key === 'gem_sockets' || prop.key === 'map_revives') {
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
  if (tolerance === 'exact' || propKind === 'identity') {
    const v = roundStatValue(rolled, isDecimal)
    return boundMode === 'min-only' ? { min: v } : { min: v, max: v }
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
    lo = Math.max(isDecimal ? Math.min(0.1, rolled) : 1, rawLo)
    hi = Math.max(lo, rawHi)
  } else {
    lo = roundStatValue(rolled - pad, isDecimal)
    hi = Math.min(isDecimal ? Math.max(-0.1, rolled) : -1, roundStatValue(rolled + pad, isDecimal))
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
  'pseudo:total-mana',
  'pseudo:total-global-es',
  'pseudo:increased-global-es',
  'pseudo:total-res',
  'pseudo:all-ele-floor',
  'pseudo:empty-prefix',
  'pseudo:empty-suffix',
  'pseudo:empty-affix',
  'pseudo:uses-remaining',
])

const AUGMENTED_PROPERTY_SOURCES: Partial<Record<PricePropertyKey, readonly string[]>> = {
  dps: ['Physical Damage', 'Elemental Damage', 'Fire Damage', 'Cold Damage', 'Lightning Damage', 'Chaos Damage', 'Attacks per Second'],
  pdps: ['Physical Damage', 'Attacks per Second'],
  edps: ['Elemental Damage', 'Fire Damage', 'Cold Damage', 'Lightning Damage', 'Attacks per Second'],
  aps: ['Attacks per Second'],
  crit: ['Critical Hit Chance'],
  ar: ['Armour'],
  ev: ['Evasion Rating'],
  es: ['Energy Shield'],
  ward: ['Runic Ward'],
  block: ['Block Chance'],
  spirit: ['Spirit'],
  quality: ['Quality'],
  rune_sockets: ['Sockets'],
  gem_sockets: ['Sockets'],
  gem_level: ['Level'],
  map_tier: ['Waystone Tier', 'Map Tier'],
  map_iir: ['Item Rarity'],
  map_revives: ['Revives Available'],
}

// Trade2's legacy field labels are not the current clipboard labels.
// These exact mappings are used by EE2 v1.0.104 for current PoE2 Waystones.
const copiedMapRolls = [
  ['map_bonus', 'Waystone Drop Chance'],
  ['map_rare_monsters', 'Monster Rarity'],
  ['map_magic_monsters', 'Monster Effectiveness'],
] as const

function copiedWaystonePercent(value: string | undefined) {
  const raw = /^\s*\+?(\d+)%\s*(?:\(augmented\))?\s*$/i.exec(value ?? '')?.[1]
  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

// Named normal socket counts observed in pinned EE2 PoE2 item metadata;
// these are not current socket observations and never create a filter alone.
const variantNormalSockets: ReadonlyMap<string, number> = new Map([
  ["Atziri's Splendour", 6], ["Runeseeker's Call", 5],
  ['Greymake', 4], ['Morior Invictus', 4], ['The Bringer of Rain', 4],
  ["Serle's Grit", 3], ['Darkness Enthroned', 2], ["Mahuxotl's Machination", 2],
  ['Grasping Ring', 1], ['Corona Amulet', 1], ['Stalking Belt', 1],
])

function shouldFilterUniqueSockets(item: Item, observed: number): boolean {
  const normal = variantNormalSockets.get(item.name)
  return isCorruptedItem(item) || (normal !== undefined && observed > normal)
}

function tradeBase(item: Item, category: string | undefined) {
  if (item.base?.trim()) return item.base.trim()
  if (item.rarity !== 'Magic') return undefined
  const itemClass = item.itemClass.toLowerCase()
  const name = ' ' + item.name + ' '
  if (Object.hasOwn(priceBases, itemClass)) {
    const matches = priceBases[itemClass as keyof typeof priceBases].filter(base => name.includes(' ' + base + ' '))
    // Longest first. A shorter embedded base is fine, two distinct bases aren't.
    if (matches.length) return matches.every(base => (' ' + matches[0] + ' ').includes(' ' + base + ' ')) ? matches[0] : undefined
  }
  return inferMagicItemBase(item.name, category)
}

function inferMagicItemBase(name: string, category: string | undefined): string | undefined {
  if (category === 'map.tablet') {
    const match = /\b(?:(Abyss|Breach|Delirium|Expedition|Irradiated|Overseer|Ritual|Temple)\s+)?(?:(Precursor)\s+)?Tablet\b/i.exec(name)
    if (!match || (!match[1] && !match[2])) return undefined
    const prefix = match[1] ? match[1][0].toUpperCase() + match[1].slice(1).toLowerCase() + ' ' : ''
    return match[2] ? `${prefix}Precursor Tablet` : `${prefix}Tablet`
  }
  if (category === 'flask.life' || category === 'flask.mana') {
    const match = /\b(Lesser|Medium|Greater|Grand|Giant|Colossal|Gargantuan|Transcendent|Ultimate)\s+(Life|Mana)\s+Flask\b/i.exec(name)
    if (match) {
      const tier = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase()
      const kind = match[2][0].toUpperCase() + match[2].slice(1).toLowerCase()
      return `${tier} ${kind} Flask`
    }
    return /\bAnemic\s+Flask\b/i.test(name) ? 'Anemic Flask' : undefined
  }
  if (category === 'flask.charm') {
    const match = /\b(Amethyst|Antidote|Cleansing|Dousing|Golden|Grounding|Ruby|Sapphire|Silver|Staunching|Stone|Thawing|Topaz)\s+Charm\b/i.exec(name)
    if (!match) return undefined
    return `${match[1][0].toUpperCase() + match[1].slice(1).toLowerCase()} Charm`
  }
  if (category === 'sanctum.relic') {
    const match = /\b(Amphora|Coffer|Incense|Seal|Tapestry|Urn|Vase)\s+Relic\b/i.exec(name)
    if (!match) return undefined
    return `${match[1][0].toUpperCase() + match[1].slice(1).toLowerCase()} Relic`
  }
  return undefined
}

const CURRENCY_LIKE_CLASSES = new Set([
  'map fragments', 'pinnacle keys', 'vault keys', 'breachstones',
  'socketable', 'runes', 'soul cores', 'omen', 'omens',
  'essences', 'essence', 'catalysts',
])

// Select only supported effects from the matched dictionary. Raw text never
// creates a Trade ID. Priority breaks ties within a family, not between slots.
function classDefaults(category: string, rows: MatchedTradeStat[], properties: PricePropertyFilter[],
  core: (row: MatchedTradeStat) => boolean, duplicates: Set<string>) {
  const selected = new Set<string>()
  const eligible = rows.filter(s => s.ids.length && !s.isLocal && !s.conditional && !duplicates.has(s.key) &&
    Number.isFinite(s.rolled) && s.rolled! > 0 && !s.isPseudo &&
    ['explicit', 'fractured', 'desecrated'].includes(s.pool))
  const pick = (test: (s: MatchedTradeStat) => boolean) => {
    const row = eligible.find(test)
    if (row) selected.add(row.key)
  }
  const text = (pattern: RegExp) => pick(row => pattern.test(row.rawText))
  const extraProjectile = /\badditional (?:arrows?|projectiles?|bolts?)\b/i
  const damage = /\bdamage to attacks\b|increased (?:elemental damage with attacks|attack speed|cast speed|spell damage|projectile damage)\b/i
  if (PHYSICAL_DPS_WEAPONS.has(category)) {
    // Local attack speed and damage already contribute to DPS.
    if (!properties.some(p => p.enabled && ['dps', 'pdps', 'edps'].includes(p.key))) return selected
    text(extraProjectile)
    if (!selected.size) pick(isSkillLevelStat)
    return selected
  }
  if (category === 'armour.quiver' || category.startsWith('weapon.')) {
    pick(isSkillLevelStat)
    if (category === 'armour.quiver') text(extraProjectile)
    if (selected.size < 2) text(category === 'weapon.sceptre'
      ? /\b(?:minions deal|allies in your presence deal)\b/i : damage)
    if (selected.size < 2) text(/\b(?:critical hit chance|critical damage bonus|as extra \w+ damage|increased (?:fire|lightning|cold|chaos) damage)\b/i)
    if (!selected.size) text(/^\+\d+ to maximum Mana$/i)
    return selected
  }
  for (const row of rows) if (core(row)) selected.add(row.key)
  if (category === 'accessory.belt') {
    const slots = rows.find(s => s.ids.length && !s.conditional && !s.isLocal && (s.rolled ?? 0) >= 2 &&
      /^Has \d+ Charm Slots?$/i.test(s.rawText))
    if (slots) selected.add(slots.key)
  } else if (category !== 'armour.boots') {
    pick(isSkillLevelStat)
    if (selected.size < 3 && !properties.some(p => p.key === 'spirit' && p.enabled) &&
        rows.filter(s => /\bto Spirit\b/i.test(s.rawText)).length === 1) {
      text(/^\+?\d+ to Spirit(?: \((?:fractured|desecrated)\))?$/i)
    }
    if (/^armour\.(?:shield|crestshield|towershield|targe|buckler)$/.test(category)) {
      text(/\bmaximum (?:fire|cold|lightning|chaos|elemental) resistances?\b/i)
    }
  }
  if (selected.size < 2 && ['accessory.ring', 'accessory.amulet', 'armour.gloves', 'armour.focus'].includes(category)) {
    text(damage)
  }
  if (!selected.size) text(/^\d+% increased Rarity of Items found$/i)
  return selected
}

export function buildPriceCheckDraft(
  item: Item,
  league = 'Standard',
  tolerance: PriceTolerance = 'fair',
  boundMode: PriceBoundMode = 'range',
  useReferenceDefaults = true,
): PriceCheckDraft {
  const category = TRADE_CATEGORIES[item.itemClass.toLowerCase()]
  const base = tradeBase(item, category)
  const itemClassLower = item.itemClass.toLowerCase()
  const isAreaLevelItem = itemClassLower === 'trial coins' || itemClassLower === 'inscribed ultimatum' || itemClassLower === 'expedition logbooks'
  const corrupted = isCorruptedItem(item)
  const unidentified = item.flags.includes('Unidentified')
  const uncutGemMatch = /^(Uncut (?:Skill|Support|Spirit) Gem)/i.exec(item.name)
  const cutGem = isCutGem(item)
  const waystoneTier = parseWaystoneTier(item)

  let mode: PriceCheckDraft['mode'] = 'equipment'
  if (item.rarity === 'Unique' && !unidentified) mode = 'unique'
  else if (item.rarity === 'Gem' || uncutGemMatch || /\bgems?\b/i.test(item.itemClass)) mode = 'gem'
  else if (item.rarity === 'Currency' || (item.rarity === 'Normal' && CURRENCY_LIKE_CLASSES.has(itemClassLower))) mode = 'currency'
  else if (waystoneTier || category?.startsWith('map.')) mode = 'waystone'
  else if (category === 'jewel' || category === 'sanctum.relic') mode = 'jewel'
  else if (category?.startsWith('flask.')) mode = 'flask'

  const properties: PricePropertyFilter[] = []
  const addProp = (prop: PricePropertyFilter) => {
    const augmented = AUGMENTED_PROPERTY_SOURCES[prop.key]?.some(name => /\(augmented\)/i.test(item.properties[name] ?? ''))
    properties.push(augmented ? {
      ...prop, conditionNote: ['Incl. quality/runes', prop.conditionNote].filter(Boolean).join(' · '),
    } : prop)
  }

  const quality = parseFirstNumber(item.properties.Quality)
  const sockets = countCopiedSockets(item.properties.Sockets)

  if (mode === 'gem') {
    const level = copiedGemLevel(item)
    if (level) {
      const b = computeSmartBounds({ rolled: level, tolerance, boundMode, propKind: 'identity' })
      const comparable = tolerance === 'exact' ? b
        : uncutGemMatch ? uncutGemBounds(uncutGemMatch[1], level)
        : { min: level }
      addProp({ key: 'gem_level', group: 'misc_filters', label: 'Gem Level', rolled: level, unit: '', enabled: Boolean(uncutGemMatch || level >= 19),
        ...comparable, ...(boundMode === 'min-only' ? { max: undefined } : {}) })
    }
    if (quality && quality > 0 && !uncutGemMatch) {
      const b = tolerance === 'exact'
        ? computeSmartBounds({ rolled: quality, tolerance, boundMode, propKind: 'quality' })
        : { min: quality }
      addProp({ key: 'quality', group: 'type_filters', label: 'Quality', rolled: quality, unit: '%', enabled: quality >= 16, ...b })
    }
    if (sockets && !uncutGemMatch) {
      addProp({ key: 'gem_sockets', group: 'misc_filters', label: 'Support Sockets', rolled: Math.min(5, sockets), unit: '', enabled: sockets >= 3, min: Math.min(5, sockets) })
    }
  } else if (mode === 'waystone') {
    if (waystoneTier) {
      addProp({ key: 'map_tier', group: 'map_filters', label: 'Waystone Tier', rolled: waystoneTier, unit: '', enabled: true, ...computeSmartBounds({ rolled: waystoneTier, tolerance, boundMode, propKind: 'identity' }) })
    }
    const iir = parseFirstNumber(item.properties['Item Rarity'])
    if (iir && iir > 0) {
      addProp({ key: 'map_iir', group: 'map_filters', label: 'Item Rarity', rolled: Math.round(iir), unit: '%', enabled: false, ...computeSmartBounds({ rolled: Math.round(iir), tolerance, boundMode, propKind: 'defense' }) })
    }
    const pack = parseFirstNumber(item.properties['Monster Pack Size'])
    if (pack && waystoneTier) {
      addProp({ key: 'map_packsize', group: 'map_filters', label: 'Monster Pack Size', rolled: pack, unit: '%',
        enabled: false, min: pack, fixedBounds: { min: pack } })
    }
    if (waystoneTier && !unidentified) for (const [key, label] of copiedMapRolls) {
      const rolled = copiedWaystonePercent(item.properties[label])
      if (rolled === undefined) continue
      addProp({ key, group: 'map_filters', label, rolled, unit: '%', enabled: false, min: rolled, fixedBounds: { min: rolled } })
    }
    const revives = parseFirstNumber(item.properties['Revives Available'])
    if (revives && revives > 0) {
      addProp({ key: 'map_revives', group: 'map_filters', label: 'Revives', rolled: Math.round(revives), unit: '', enabled: false, ...computeSmartBounds({ rolled: Math.round(revives), tolerance, boundMode, propKind: 'floor' }) })
    }
  } else if (isAreaLevelItem) {
    const fixedBounds = copiedAreaBounds(item)
    if (fixedBounds) {
      addProp({ key: 'area_level', group: 'misc_filters', label: 'Area Level', rolled: fixedBounds.max ?? fixedBounds.min,
        unit: '', enabled: true, ...fixedBounds, fixedBounds })
    }
  } else if (mode === 'equipment' || mode === 'unique' || mode === 'flask') {
    const isUnique = mode === 'unique'
    const requiredLevel = item.requirements.Level
    if (!isUnique && Number.isSafeInteger(requiredLevel) && requiredLevel > 0) {
      addProp({ key: 'lvl', group: 'req_filters', label: 'Required Level', rolled: requiredLevel, unit: '',
        enabled: false, max: requiredLevel, fixedBounds: { max: requiredLevel } })
    }
    const reload = category === 'weapon.crossbow' ? parseFirstNumber(item.properties['Reload Time']) : undefined
    if (reload) {
      addProp({ key: 'reload_time', group: 'equipment_filters', label: 'Reload Time', rolled: reload, unit: '',
        enabled: false, max: reload, step: 0.05, fixedBounds: { max: reload } })
    }
    // A named unique can still be compared by DPS when the user opts in.
    // Unidentified weapons must not acquire a damage filter from incomplete data.
    if (!unidentified) {
      for (const row of weaponDpsFilters(item, category)) {
        const b = computeSmartBounds({ rolled: row.rolled, tolerance, boundMode, propKind: 'defense' })
        addProp({ ...row, enabled: !isUnique && row.enabled, group: 'equipment_filters', unit: '', ...b })
      }
    }
    if (!isUnique) {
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

    if (!isUnique) {
      for (const row of copiedDefenceFilters(item, category)) {
        const b = computeSmartBounds({ rolled: row.rolled, tolerance, boundMode, propKind: 'defense' })
        addProp({ ...row, group: 'equipment_filters', unit: '', enabled: !unidentified && row.key !== 'ward', ...b })
      }
      const spirit = parseFirstNumber(item.properties.Spirit)
      if (spirit && spirit > 0) {
        const b = computeSmartBounds({ rolled: Math.round(spirit), tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'spirit', group: 'equipment_filters', label: 'Spirit', rolled: Math.round(spirit),
          unit: '', enabled: !unidentified && (category?.startsWith('weapon.') || spirit >= 30), ...b })
      }
      const block = parseFirstNumber(item.properties['Block Chance'])
      if (block && block > 0) {
        const b = computeSmartBounds({ rolled: Math.round(block), tolerance, boundMode, propKind: 'defense' })
        addProp({ key: 'block', group: 'equipment_filters', label: 'Block Chance', rolled: Math.round(block), unit: '%', enabled: false, ...b })
      }
    }

    if (sockets && sockets > 0 && (mode === 'equipment' || mode === 'unique')) {
      const isLargeSlot = category === 'armour.chest' || category?.startsWith('weapon.two') || category === 'weapon.bow' || category === 'weapon.crossbow' || category === 'weapon.warstaff' || category === 'weapon.staff' || category === 'weapon.talisman'
      const hasExtraSockets = isLargeSlot ? sockets >= 3 : sockets >= 2
      const normalVariantSockets = variantNormalSockets.get(isUnique ? item.name : base ?? '')
      const aboveNormal = normalVariantSockets === undefined ? hasExtraSockets : sockets > normalVariantSockets
      // On a corrupted named unique the copied count is already fixed. For
      // clean items, compare only above the usual or verified variant count.
      const autoSockets = mode === 'unique' ? shouldFilterUniqueSockets(item, sockets) : aboveNormal
      addProp({ key: 'rune_sockets', group: 'equipment_filters', label: 'Rune Sockets', rolled: sockets, unit: '', enabled: autoSockets, min: sockets })
    }
    if (quality && quality > 0 && (mode === 'equipment' || mode === 'unique' || mode === 'flask')) {
      const rolledQual = Math.round(quality)
      const autoQuality = mode !== 'unique' && rolledQual > 20
      const b = computeSmartBounds({ rolled: rolledQual, tolerance, boundMode, propKind: 'quality' })
      addProp({ key: 'quality', group: 'type_filters', label: 'Quality', rolled: rolledQual, unit: '%', enabled: autoQuality, ...b })
    }

    if (item.itemLevel && item.itemLevel >= 20 && !isUnique && !isAreaLevelItem) {
      const autoIlvl = (item.rarity === 'Normal' || item.rarity === 'Magic') && item.itemLevel >= 81
      const b = computeSmartBounds({ rolled: item.itemLevel, tolerance, boundMode, propKind: 'floor' })
      addProp({ key: 'ilvl', group: 'type_filters', label: 'Item Level', rolled: item.itemLevel, unit: '', enabled: autoIlvl, ...b })
    }
  }

  const isUltimatum = itemClassLower === 'inscribed ultimatum'
  const rawStats = (!unidentified && (mode !== 'currency' || isUltimatum) && mode !== 'gem') ? matchItemModifiers(item) : []
  const unmatched = (!unidentified && (mode !== 'currency' || isUltimatum) && mode !== 'gem') ? collectUnmatchedModifiers(item) : []
  // Unlevelled base skills do not use Trade's Level # skill filters. Keep the
  // observed skill visible without adding a requirement that empties the search.
  const unindexedSkills = unmatched.filter(line =>
    /^Grants Skill: (?:Parry|Raise Shield|Spear Throw)(?: \(implicit\))?$/i.test(line))
  const { filters: listingFilters, unmatched: unmatchedModifiers } = splitListingFilters(unmatched.filter(line => !unindexedSkills.includes(line)))
  if (!unidentified && category === 'accessory.belt') {
    const slotText = item.properties['Charm Slots'] ?? ''
    const charmSlots = /^[1-3](?:\s+\(augmented\))?$/i.test(slotText) ? Number(slotText[0]) : undefined
    if (charmSlots && !rawStats.some(s => /\bcharm slots?\b/i.test(s.rawText))) {
      rawStats.push({
        key: 'implicit:implicit.stat_1416292992',
        ids: ['implicit.stat_1416292992', 'explicit.stat_1416292992'],
        exactIds: ['implicit.stat_1416292992'],
        comparableIds: ['implicit.stat_1416292992', 'explicit.stat_1416292992'],
        matchMode: 'effect',
        comparableSupported: true,
        pool: 'implicit',
        originObserved: false,
        label: `Has ${Math.round(charmSlots)} Charm Slots`,
        rawText: `Has ${Math.round(charmSlots)} Charm Slots`,
        rolled: Math.round(charmSlots),
        unit: '',
        priority: 84,
        isPseudo: false,
        isLocal: false,
        isDamageRange: false,
        statCategory: 'discrete',
      })
    }
  }
  const totalKeys = defaultTotalKeys(rawStats)

  const isTablet = category === 'map.tablet'
  const useClassDefaults = useReferenceDefaults && mode === 'equipment' &&
    /^(Rare|Magic)$/.test(item.rarity) && /^(armour|accessory|weapon)\./.test(category ?? '')
  const referenceGearStat = (s: MatchedTradeStat) =>
    !s.isLocal && !s.conditional && (s.rolled ?? 0) > 0 && s.ids.length > 0 && s.pool !== 'rune' &&
    (['pseudo:ele-res', 'pseudo:chaos-res', 'pseudo:total-life', 'pseudo:movement-speed'].includes(s.key) ||
      (!coveredByTotal(s, totalKeys) && s.pool !== 'implicit' && (
        s.statCategory === 'movement' ||
        /^\+?\d+ to maximum Life$/i.test(s.rawText.replace(/\s+\((?:fractured|desecrated|crafted)\)$/i, ''))
      )))
  const baseEligible = (s: MatchedTradeStat) =>
    mode !== 'unique' &&
    isSafeJewelleryDefault(s, category) &&
    !isOptionalCraftedChaos(s) &&
    !isOptionalMovement(s) &&
    !isOptionalLife(s) &&
    !s.isLocal &&
    s.pool !== 'rune' &&
    !coveredByTotal(s, totalKeys) &&
    !OPTIONAL_PSEUDO_KEYS.has(s.key) &&
    s.priority >= 60

  // Rank benefits independently of provenance. The copied tier is evidence about
  // this roll only, never a claim about the maximum tier on another base.
  const weapon = properties.some(p => p.enabled && ['pdps', 'edps', 'dps'].includes(p.key))
  const rank = (s: MatchedTradeStat) => {
    const [lo, hi] = s.tierRange ?? [0, 0]
    const quality = hi > lo && s.rolled !== undefined && lo >= 0
      ? Math.max(-4, Math.min(4, 8 * ((s.rolled - lo) / (hi - lo) - 0.5))) : 0
    const context = isTablet && /quantity of items found/i.test(s.rawText) ? 12
      : category === 'armour.boots' && s.statCategory === 'movement' ? 10
      : weapon && isSkillLevelStat(s) ? 8 : 0
    const minor = s.rolled !== undefined && s.rolled > 0 && (
      (s.statCategory === 'flat_life_mana' && s.rolled < 20) ||
      (['attribute', 'resist'].includes(s.statCategory) && s.rolled < 10))
    return s.priority + quality + context - (minor ? 24 : 0) - (s.conditional ? 12 : 0)
  }
  const scores = new Map(rawStats.map(s => [s.key, rank(s)]))
  rawStats.sort((a, b) => scores.get(b.key)! - scores.get(a.key)!)
  const duplicateFamilyKeys = duplicateSameFamilyKeys(rawStats, baseEligible)

  // A named unique already has a precise identity. Add at most one explicit
  // variable roll, only with an observed bracket and a supported effect.
  const uniqueRoll = mode === 'unique' && useReferenceDefaults ? rawStats.find(s =>
    s.pool === 'explicit' && !s.isLocal && !s.conditional && s.ids.length && s.tierRange &&
    s.rolled !== undefined && s.rolled > 0 && s.tierRange[0] >= 0 &&
    s.tierRange[0] < s.tierRange[1] && s.rolled >= s.tierRange[0] && s.rolled <= s.tierRange[1] &&
    s.priority >= 78) : undefined
  const defaults = useClassDefaults && category
    ? classDefaults(category, rawStats, properties, referenceGearStat, duplicateFamilyKeys) : undefined
  let autoEnabledCount = 0
  // Defensive property rows are a group; adding the second displayed defence
  // should not push useful modifier rows out of the existing comparison.
  const defenceKeys = new Set<PricePropertyKey>(['ar', 'ev', 'es'])
  const otherAutoProperties = properties.filter(p => p.enabled && !defenceKeys.has(p.key)).length
  const primaryDefence = properties.some(p => p.enabled && defenceKeys.has(p.key) &&
    (p.copiedRoll ?? p.rolled) >= (p.key === 'es' ? 50 : 100))
  const isCasterWeapon = category === 'weapon.wand' || category === 'weapon.staff' || category === 'weapon.sceptre'
  const maxAutoStats = mode === 'equipment' ? (category?.startsWith('weapon.') && !isCasterWeapon ? 0 : Math.max(2, 4 - otherAutoProperties - Number(primaryDefence)))
    : mode === 'jewel' ? 3 : mode === 'flask' || isTablet ? 2 : 0
  const tabletUses = isTablet && rawStats.some(s => s.key === 'pseudo:uses-remaining')
  const stats: PriceStatFilter[] = rawStats.map(s => {
    if (isTablet && s.key === 'pseudo:uses-remaining') {
      return { ...s, statCategory: 'discrete', enabled: true, min: s.rolled }
    }
    if (s.key === 'pseudo:map-affix-count' && waystoneTier) {
      return { ...s, statCategory: 'discrete', enabled: true, min: s.rolled }
    }
    const recovery = mode === 'flask' && /^\d+% reduced Charges per use$/i.test(s.rawText)
    const relevant = category === 'sanctum.relic' ? s.pool === 'sanctum'
      : isTablet ? s.pool !== 'implicit' && /\b(?:maps?|area|breach|ritual|expedition|delirium|abyss)\b/i.test(s.rawText)
      : mode === 'flask' ? /\b(?:charges|recovery|recovered|duration)\b/i.test(s.rawText) : true
    const eligible = baseEligible(s) && !duplicateFamilyKeys.has(s.key) && relevant &&
      (recovery || (!s.conditional && (s.rolled === undefined || s.rolled > 0)))

    let enabled = false
    if (mode === 'unique') {
      enabled = s === uniqueRoll
    } else if (defaults) {
      enabled = defaults.has(s.key)
    } else if (eligible && autoEnabledCount < (tabletUses ? 1 : maxAutoStats) && (scores.get(s.key)! >= 60 || (!autoEnabledCount && !weapon))) {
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
      enabled: enabled && !s.presenceOnly,
      ...bounds,
    }
  })

  const { prefixes, suffixes } = countAffixes(item.modifierGroups)
  const hasAffixMetadata = prefixes > 0 || suffixes > 0
  const hasTierRanges = stats.some(s => Boolean(s.tierRange))
  const stackQty = mode === 'currency' ? itemQuantity(item) : 1

  return {
    mode,
    exactModifiers: false,
    itemKey: item.raw,
    itemName: uncutGemMatch ? uncutGemMatch[1] : item.name,
    itemBase: uncutGemMatch ? uncutGemMatch[1] : base,
    itemClass: item.itemClass,
    rarity: item.rarity,
    category,
    league: league.trim() || 'Standard',
    ...(stackQty > 1 ? { stackSize: stackQty } : {}),
    tolerance,
    boundMode,
    status: 'securable',
    currency: '',
    corrupted: cutGem ? (corrupted ? 'any' : 'no') : mode === 'unique' ? (corrupted ? 'yes' : 'no') : corrupted ? 'yes' : 'any',
    ...(cutGem && corrupted && !item.flags.includes('Twice Corrupted') ? { singleCorruptedCutGem: true } : {}),
    ...(item.flags.includes('Foil Unique') ? { foilObserved: true } : {}),
    ...(category === 'weapon.crossbow' && isTrarthanCannon(item) ? { cannonObserved: true } : {}),
    ...(item.ultimatumHint ? { observedUltimatumHint: item.ultimatumHint } : {}),
    ...(item.unrevealedMods ? { observedUnrevealed: item.unrevealedMods } : {}),
    ...(unidentified ? { unidentified, unidentifiedTier: item.unidentifiedTier } : {}),
    ...(item.flags.includes('Mirrored') ? { isMirrored: true } : {}),
    ...(item.flags.includes('Sanctified') ? { isSanctified: true } : {}),
    matchBase: mode === 'unique' || mode === 'gem' || mode === 'currency' || (Boolean(base) && (unidentified || mode === 'flask' || category === 'sanctum.relic' || isTablet || isAreaLevelItem || (category === 'weapon.crossbow' && isTrarthanCannon(item)) || (mode === 'equipment' && item.rarity === 'Normal'))),
    collapseByAccount: true,
    properties,
    stats,
    suggestedStats: stats.filter(s => s.enabled).map(s => s.key),
    ...(listingFilters.length ? { listingFilters } : {}),
    unmatchedModifiers,
    ...(unindexedSkills.length ? { unindexedSkills } : {}),
    hasTierRanges,
    ...(hasAffixMetadata ? { prefixCount: prefixes, suffixCount: suffixes } : {}),
  }
}

function gemComparableBounds(draft: PriceCheckDraft, prop: PricePropertyFilter, tolerance: PriceTolerance): StatRange | undefined {
  if (draft.mode !== 'gem' || tolerance === 'exact') return undefined
  if (prop.key === 'gem_level') return isUncutGemName(draft.itemName) ? uncutGemBounds(draft.itemName, prop.rolled) : { min: prop.rolled }
  if (!isUncutGemName(draft.itemName) && (prop.key === 'quality' || prop.key === 'gem_sockets')) return { min: prop.rolled }
  return undefined
}

function cutGemCorruptionFilters(draft: PriceCheckDraft): { corrupted?: { option: string }; twice_corrupted?: { option: string } } {
  if (draft.corrupted !== 'any') return { corrupted: { option: String(draft.corrupted === 'yes') } }
  if (draft.singleCorruptedCutGem && !draft.corruptionEdited) return { twice_corrupted: { option: 'false' } }
  return {}
}

function recomputeDraftBounds(draft: PriceCheckDraft, tolerance: PriceTolerance, boundMode: PriceBoundMode): PriceCheckDraft {
  return {
    ...draft,
    tolerance,
    boundMode,
    properties: draft.properties.map(prop => {
      if (prop.edited) return boundMode === 'min-only' && draft.boundMode !== boundMode && prop.min !== undefined && !prop.fixedBounds
        ? { ...prop, max: undefined } : prop
      if (prop.fixedBounds) return { ...prop, min: prop.fixedBounds.min, max: prop.fixedBounds.max }
      const bounds = gemComparableBounds(draft, prop, tolerance) ??
        computeSmartBounds({ rolled: prop.rolled, tolerance, boundMode, propKind: propBoundKind(prop) })
      if (boundMode === 'min-only') bounds.max = undefined
      return { ...prop, min: bounds.min, max: bounds.max }
    }),
    stats: draft.stats.map(stat => {
      if (stat.edited) return boundMode === 'min-only' && draft.boundMode !== boundMode && stat.min !== undefined
        ? { ...stat, max: undefined } : stat
      if (stat.key === 'pseudo:map-affix-count' || stat.key === 'pseudo:uses-remaining') return { ...stat, min: stat.rolled, max: undefined }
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
  const local = kind === 'stat' && /^(local|local-roll):(\d+)$/.exec(key)
  if (local && draft.listingFilters) {
    const field = local[1] === 'local' ? 'enabled' : 'exact'
    return { ...draft, broadened: undefined, listingFilters: draft.listingFilters.map((f, i) =>
      i === Number(local[2]) ? { ...f, [field]: enabled } : f) }
  }
  return {
    ...draft,
    broadened: undefined,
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
    broadened: undefined,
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

export function isKeyUniqueStat(stat: Pick<PriceStatFilter, 'isLocal' | 'isPseudo' | 'pool' | 'rolled' | 'rawText'>): boolean {
  return !stat.isLocal && !stat.isPseudo && stat.pool !== 'rune' &&
    (stat.rolled !== undefined || /^(?:Allocates|Passives in Radius of)\s+/i.test(stat.rawText))
}

export function applyPriceCheckDraftControl(
  draft: PriceCheckDraft,
  item: Item | undefined,
  action: 'tol' | 'boundMode' | 'bulk' | 'row-snap' | 'origin' | 'status' | 'currency' | 'corrupted' | 'opt' | 'relax' | 'reset' | 'trade-option',
  param = '',
): { draft: PriceCheckDraft; shouldSearch: boolean } | undefined {
  if (draft.broadened) draft = { ...draft, broadened: undefined }
  if (action === 'origin') {
    const key = decodeURIComponent(param)
    if (!draft.stats.some(stat => stat.key === key && stat.comparableSupported)) return undefined
    const autoExact = compilePriceCheckQuery(draft).compactedStatKeys.includes(key)
    const stats = draft.stats.map(stat => {
      if (stat.key !== key) return stat
      const keepAnyOrigin = stat.matchMode === 'exact' || autoExact
      return {
        ...stat, keepAnyOrigin,
        matchMode: keepAnyOrigin ? 'effect' as const : 'exact' as const,
        ids: keepAnyOrigin ? stat.comparableIds : stat.exactIds,
      }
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
    if (param === 'exact-modifiers') {
      const exactModifiers = !draft.exactModifiers
      // A total has no origin. Expand it only when every contributing row
      // can be represented, and remember which selections came from the total.
      const expandedTotals: Record<string, string[]> = {}
      const switches = new Map<string, boolean>()
      if (exactModifiers) {
        for (const total of draft.stats.filter(s => s.enabled && s.isPseudo && !s.edited)) {
          const keys = new Set([total.key])
          const contributors = draft.stats.filter(s => {
            if (s.isPseudo || s.conditional) return false
            return coveredByTotal(s, keys) || observedTradeTotals(s.rawText.split(' + ')).has(total.key)
          })
          if (!contributors.length || contributors.some(s => !s.exactIds.length)) continue
          const observed = observedTradeTotals(contributors.flatMap(s => s.rawText.split(' + ')))
          if (total.conditional || total.rolled === undefined || observed.get(total.key) !== total.rolled) continue
          expandedTotals[total.key] = contributors.filter(s => !s.enabled).map(s => s.key)
          switches.set(total.key, false)
          for (const row of contributors) switches.set(row.key, true)
        }
      } else {
        for (const [key, rows] of Object.entries(draft.expandedTotals ?? {})) {
          if (!rows.every(id => draft.stats.some(s => s.key === id && s.enabled && !s.edited))) continue
          switches.set(key, true)
          for (const id of rows) switches.set(id, false)
        }
      }
      const stats = draft.stats.map((row): PriceStatFilter => ({
        ...row, enabled: switches.get(row.key) ?? row.enabled,
        ...(row.comparableSupported ? {
          matchMode: exactModifiers ? 'exact' : 'effect',
          keepAnyOrigin: undefined,
          ids: exactModifiers ? row.exactIds : row.comparableIds,
        } : {}),
      }))
      return { draft: { ...draft, exactModifiers, expandedTotals, stats }, shouldSearch: false }
    }
    if (param === 'at-least') {
      // Reapply the copied rolls, retaining the player's choice of requirements.
      const clean = {
        ...draft,
        stats: draft.stats.map(row => ({ ...row, edited: false })),
        properties: draft.properties.map(row => ({ ...row, edited: false })),
      }
      return { draft: recomputeDraftBounds(clean, 'exact', 'min-only'), shouldSearch: false }
    }
    if (param === 'base' && draft.itemBase) {
      return {
        draft: {
          ...draft, matchBase: true,
          listingFilters: draft.listingFilters?.map(f => ({ ...f, enabled: false })),
          properties: draft.properties.map(row => ({
            ...row,
            enabled: row.key === 'map_tier' || row.key === 'gem_level' || row.label === 'Area Level',
          })),
          stats: draft.stats.map(row => ({ ...row, enabled: false })),
        },
        shouldSearch: false,
      }
    }
    if (param === 'none') {
      return {
        draft: {
          ...draft,
          listingFilters: draft.listingFilters?.map(f => ({ ...f, enabled: false })),
          properties: draft.properties.map(p => ({ ...p, enabled: false })),
          stats: draft.stats.map(s => ({ ...s, enabled: false })),
        },
        shouldSearch: false,
      }
    }
    if (param === 'reference-comparison') {
      if (draft.unidentified || !['Magic', 'Rare'].includes(draft.rarity) ||
        !['equipment', 'jewel'].includes(draft.mode)) return undefined
      const reliable = (s: PriceStatFilter) => s.rolled !== undefined && s.rolled > 0 &&
        !s.isLocal && !s.conditional && s.ids.length > 0
      const existing = draft.stats.filter(s => reliable(s) && !isOptionalCraftedChaos(s))
      const elemental = existing.find(s => s.key === 'pseudo:ele-res')
      const life = existing.find(s => s.key === 'pseudo:total-life')
      const movement = existing.find(s => s.key === 'pseudo:movement-speed') ??
        existing.find(s => s.statCategory === 'movement' && s.pool !== 'implicit' && s.pool !== 'rune')
      const chaos = existing.find(s => s.key === 'pseudo:chaos-res') ??
        existing.find(s => s.pool !== 'rune' && /^\+?\d+% to Chaos Resistance(?:\b|$)/i.test(s.rawText))
      const elementalFallback = elemental ? undefined : existing.find(s => s.pool !== 'rune' &&
        /^\+?\d+% to (?:Fire|Cold|Lightning) Resistance(?:\b|$)/i.test(s.rawText))
      const selected = new Set([elemental ?? elementalFallback, life, movement, chaos].flatMap(s => s ? [s.key] : []))
      return {
        draft: {
          ...draft, exactModifiers: false, expandedTotals: undefined,
          stats: draft.stats.map(row => ({
            ...row, enabled: selected.has(row.key),
            ...(selected.has(row.key) && row.comparableSupported
              ? { ids: row.comparableIds, matchMode: 'effect' as const, keepAnyOrigin: undefined } : {}),
          })),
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
    if (param === 'key-rolls') {
      const candidates = draft.stats.filter(isKeyUniqueStat)
      const variable = candidates.filter(s => s.rolled === undefined || !s.tierRange || Math.abs(s.tierRange[1] - s.tierRange[0]) > 1e-6)
      const pickedKeys = new Set(
        (variable.length ? variable : candidates)
          .slice()
          .sort((a, b) => b.priority - a.priority)
          .slice(0, 3)
          .map(s => s.key),
      )
      return {
        draft: {
          ...draft,
          stats: draft.stats.map(s => {
            const enabled = pickedKeys.has(s.key)
            if (!enabled || s.rolled === undefined || s.min !== undefined || s.max !== undefined) return { ...s, enabled }
            const bounds = computeSmartBounds({
              rolled: s.rolled,
              tolerance: 'fair',
              boundMode: draft.boundMode,
              statCategory: s.statCategory,
              tierRange: s.tierRange,
            })
            return { ...s, enabled, ...bounds }
          }),
        },
        shouldSearch: false,
      }
    }
    if (param === 'smart' && item) {
      const rebuilt = buildPriceCheckDraft(item, draft.league, draft.tolerance, draft.boundMode, false)
      return {
        draft: {
          ...rebuilt,
          listingFilters: draft.listingFilters,
          status: draft.status,
          currency: draft.currency,
          priceMin: draft.priceMin, priceMax: draft.priceMax,
          corrupted: draft.corrupted,
          corruptionEdited: draft.corruptionEdited,
          tradeOptions: draft.tradeOptions,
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
            const smart = prop.fixedBounds ?? gemComparableBounds(draft, prop, 'fair') ??
              computeSmartBounds({ rolled: prop.rolled, tolerance: 'fair', boundMode: 'range', propKind: pk })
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
    return { draft: { ...draft, currency: param, ...(param !== draft.currency ? { priceMin: undefined, priceMax: undefined } : {}) }, shouldSearch: false }
  }
  if (action === 'trade-option') {
    const next = updateTradeAdvancedOptions(draft, param)
    return next ? { draft: next, shouldSearch: false } : undefined
  }
  if (action === 'corrupted') {
    if (param !== 'any' && param !== 'no' && param !== 'yes') return undefined
    return { draft: { ...draft, corrupted: param, corruptionEdited: true }, shouldSearch: false }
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
    if (relKind === 'drop-prop' && relArg) {
      return { draft: updatePriceCheckCheckbox(draft, 'prop', relArg, false), shouldSearch: true }
    }
    if (relKind === 'clear-price') {
      return { draft: { ...draft, currency: '', priceMin: undefined, priceMax: undefined }, shouldSearch: true }
    }
    if (relKind === 'any-corrupted') {
      return { draft: { ...draft, corrupted: 'any', corruptionEdited: true }, shouldSearch: true }
    }
    if (relKind === 'clear-listed') {
      const { listed: _removed, ...rest } = draft.tradeOptions ?? {}
      return { draft: { ...draft, tradeOptions: rest }, shouldSearch: true }
    }
    if (relKind === 'smart-match') {
      const switches = new Map<string, boolean>()
      for (const [key, rows] of Object.entries(draft.expandedTotals ?? {})) {
        if (!rows.every(id => draft.stats.some(s => s.key === id && s.enabled && !s.edited))) continue
        switches.set(key, true)
        for (const id of rows) switches.set(id, false)
      }
      const stats = draft.stats.map((row): PriceStatFilter => ({
        ...row,
        enabled: switches.get(row.key) ?? row.enabled,
        ...(row.comparableSupported ? {
          matchMode: 'effect',
          keepAnyOrigin: undefined,
          ids: row.comparableIds,
        } : {}),
      }))
      return { draft: { ...draft, exactModifiers: false, expandedTotals: {}, stats }, shouldSearch: true }
    }
    if (relKind === 'status-any') {
      const nextStatus: TradeStatusOption = draft.status === 'securable' ? 'available' : 'any'
      return { draft: { ...draft, status: nextStatus }, shouldSearch: true }
    }
  }
  return undefined
}

export function updateTradeAdvancedOptions(draft: PriceCheckDraft, parameter: string): PriceCheckDraft | undefined {
  const [key, value, extra] = parameter.split(':')
  if (extra !== undefined || value === undefined) return undefined
  const opt = { ...draft.tradeOptions }
  if (key === 'minimumStock') {
    if (!value) delete opt.minimumStock
    else {
      if (!/^\d{1,6}$/.test(value) || Number(value) < 1) return undefined
      opt.minimumStock = Number(value)
    }
  }
  else if (key === 'bulkHave' && (value === 'default' || value === 'exalted' || value === 'chaos' || value === 'divine')) {
    if (value === 'default') delete opt.bulkHave
    else opt.bulkHave = value
  }
  else if (key === 'listed' && TRADE_LISTED_OPTIONS.some(v => v === value)) opt.listed = value as TradeAdvancedOptions['listed']
  else if (key === 'rarity' && TRADE_RARITY_OPTIONS.some(v => v === value)) {
    if (draft.mode === 'gem' || draft.mode === 'currency' || (draft.rarity === 'Unique' && value !== 'default' && value !== 'unique')) return undefined
    opt.rarity = value as TradeAdvancedOptions['rarity']
  } else if (key === 'identified' && (value === 'default' || value === 'any' || value === 'yes' || value === 'no')) opt.identified = value
  else if ((key === 'mirrored' || key === 'sanctified' || key === 'fractured') && (value === 'default' || value === 'any' || value === 'no')) opt[key] = value
  else if (key === 'includeUnrevealed' && draft.observedUnrevealed && (value === 'on' || value === 'off')) opt.includeUnrevealed = value === 'on'
  else if ((key === 'foilOnly' || key === 'includeUltimatumHint') && (value === 'on' || value === 'off')) {
    if (value === 'on' && !(key === 'foilOnly' ? draft.foilObserved && draft.mode === 'unique' : draft.observedUltimatumHint)) return undefined
    opt[key] = value === 'on'
  } else return undefined
  return { ...draft, tradeOptions: opt, broadened: undefined }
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
  const reqFilters: Record<string, unknown> = {}
  const tradeFilters: Record<string, unknown> = {}
  const summaryLines: string[] = [draft.itemName + (draft.itemBase && draft.itemBase !== draft.itemName ? ' (' + draft.itemBase + ')' : '')]

  if (draft.broadened) summaryLines.push(draft.broadened)
  for (const skill of draft.unindexedSkills ?? []) summaryLines.push(skill + ' (no level, not filtered)')
  const sellerStatus = { available: 'Buyout + online', securable: 'Instant buyout', online: 'Online', any: 'Any seller' }
  const local = listingTextRule(draft.listingFilters, draft.stats)
  summaryLines.push([cleanLeague, sellerStatus[draft.status], draft.collapseByAccount && !local ? 'One per seller' : 'All listings'].join(' · '))
  if (draft.unidentified && draft.rarity === 'Unique') {
    if (draft.itemBase) queryObj.type = draft.itemBase
    typeFilters.rarity = { option: 'unique' }
    miscFilters.identified = { option: 'false' }
    summaryLines.push('Unique base: ' + draft.itemBase)
  } else if (draft.mode === 'unique') {
    queryObj.name = draft.itemName
    summaryLines.push('Rarity: Unique')
    if (draft.foilObserved && !draft.tradeOptions?.foilOnly) summaryLines.push('Foil observed; no foil-only filter')
    if (draft.matchBase && draft.itemBase) {
      queryObj.type = draft.itemBase
      summaryLines.push('Base: ' + draft.itemBase)
    }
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
      summaryLines.push('Base: ' + draft.itemBase)
    }
    if (['Rare', 'Magic', 'Normal'].includes(draft.rarity) && !draft.category?.startsWith('map.')) {
      typeFilters.rarity = { option: 'nonunique' }
    }
  }

  // Do not undervalue craftable equipment by mixing in locked copies, unless the
  // captured item itself is locked. Corrupted queries deliberately allow sanctified variants.
  const isAreaLevelClass = ['trial coins', 'inscribed ultimatum', 'expedition logbooks'].includes(draft.itemClass.toLowerCase())
  if (!isAreaLevelClass && ['equipment', 'jewel', 'flask'].includes(draft.mode) && ['Normal', 'Magic', 'Rare'].includes(draft.rarity)) {
    if (!draft.isMirrored) miscFilters.mirrored = { option: 'false' }
    if (!draft.isSanctified && draft.corrupted !== 'yes') miscFilters.sanctified = { option: 'false' }
  }

  if (draft.unidentified && draft.rarity !== 'Unique') {
    miscFilters.identified = { option: 'false' }
    if (draft.rarity === 'Rare' || draft.rarity === 'Magic') typeFilters.rarity = { option: draft.rarity.toLowerCase() }
  }
  if (draft.unidentified && draft.unidentifiedTier && draft.unidentifiedTier >= 5) {
    miscFilters.unidentified_tier = { min: draft.unidentifiedTier }
  }
  const advanced = draft.tradeOptions
  const conditionStart = summaryLines.length
  let advancedCount = 0
  if (advanced) {
    const { listed, rarity, foilOnly, identified, includeUltimatumHint } = advanced
    if (listed && TRADE_LISTED_OPTIONS.some(v => listed === v)) {
      tradeFilters.indexed = { option: listed }
      summaryLines.push('Listed within: ' + listed)
      advancedCount++
    }
    if (foilOnly && draft.foilObserved && draft.mode === 'unique') {
      typeFilters.rarity = { option: 'uniquefoil' }
      summaryLines.push('Foil only')
      advancedCount++
    } else if (rarity && rarity !== 'default' && TRADE_RARITY_OPTIONS.some(v => rarity === v) &&
      draft.mode !== 'currency' && draft.mode !== 'gem' && (draft.rarity !== 'Unique' || rarity === 'unique')) {
      typeFilters.rarity = { option: rarity }
      summaryLines.push('Rarity filter: ' + rarity)
      advancedCount++
    }
    if (identified === 'any') {
      delete miscFilters.identified
      delete miscFilters.unidentified_tier
    } else if (identified === 'yes' || identified === 'no') {
      miscFilters.identified = { option: String(identified === 'yes') }
      if (identified === 'yes') delete miscFilters.unidentified_tier
      summaryLines.push('Identified: ' + (identified === 'yes' ? 'Yes' : 'No'))
      advancedCount++
    }
    for (const [key, label, field] of [
      ['mirrored', 'Mirrored', 'mirrored'], ['sanctified', 'Sanctified', 'sanctified'], ['fractured', 'Fractured', 'fractured_item'],
    ] as const) {
      if (advanced[key] === 'any') delete miscFilters[field]
      else if (advanced[key] === 'no') {
        miscFilters[field] = { option: 'false' }
        summaryLines.push(label + ': No')
        advancedCount++
      }
    }
    if (includeUltimatumHint && draft.observedUltimatumHint) {
      mapFilters.ultimatum_hint = { option: draft.observedUltimatumHint }
      summaryLines.push('Ultimatum: ' + draft.observedUltimatumHint)
      advancedCount++
    }
  }

  const unrevealed = draft.observedUnrevealed ?? 0
  const matchUnrevealed = Number.isInteger(unrevealed) && unrevealed > 0 && unrevealed <= 8 &&
    (advanced?.includeUnrevealed ?? draft.mode === 'unique')
  if (matchUnrevealed) {
    miscFilters.veiled = { option: 'true' }
    summaryLines.push('Unrevealed modifiers: ' + unrevealed + '+')
  }

  if (local) summaryLines.push('Listing text · ' + local.description)
  const conditions = summaryLines.slice(conditionStart)
  if (draft.unidentified && draft.rarity !== 'Unique' && (!advanced?.rarity || advanced.rarity === 'default') && typeFilters.rarity) {
    conditions.push('Rarity: ' + draft.rarity)
    summaryLines.push('Rarity: ' + draft.rarity)
  }
  if (miscFilters.identified && (!advanced?.identified || advanced.identified === 'default')) {
    conditions.push('Unidentified')
    summaryLines.push('Identified: No')
  }
  if (miscFilters.unidentified_tier) {
    conditions.push('Unidentified tier ' + draft.unidentifiedTier + '+')
    summaryLines.push('Unidentified tier: ' + draft.unidentifiedTier + '+')
  }
  const corruption = cutGemCorruptionFilters(draft)
  Object.assign(miscFilters, corruption)
  if (corruption.corrupted) summaryLines.push('Corrupted: ' + (corruption.corrupted.option === 'true' ? 'Yes' : 'No'))
  if (corruption.twice_corrupted) summaryLines.push('Twice corrupted: No')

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
    else if (prop.group === 'req_filters') reqFilters[prop.key] = range
    const rangeLabel = range.min === undefined
      ? `≤${range.max}${prop.unit}`
      : range.min === range.max
        ? `${range.min}${prop.unit}`
        : formatRange({ min: range.min, max: range.max }, prop.unit)
    summaryLines.push(`${prop.label}: ${rangeLabel}`)
  }

  const activeStats: (CompactableStat & { stat: PriceStatFilter; requirement: string })[] = []
  for (const stat of draft.stats) {
    if (!stat.enabled || !stat.ids.length) continue
    const val: Record<string, number> = {}
    const hasMin = !stat.presenceOnly && typeof stat.min === 'number' && Number.isFinite(stat.min)
    const hasMax = !stat.presenceOnly && typeof stat.max === 'number' && Number.isFinite(stat.max)
    if (hasMin && hasMax && stat.min! > stat.max!) {
      val.min = stat.max!
      val.max = stat.min!
    } else {
      if (hasMin) val.min = stat.min!
      if (hasMax) val.max = stat.max!
    }
    const requirement = val.min !== undefined && val.max !== undefined
      ? val.min === val.max ? val.min + stat.unit : formatRange({ min: val.min, max: val.max }, stat.unit)
      : val.min !== undefined ? '≥' + val.min + stat.unit : val.max !== undefined ? '≤' + val.max + stat.unit : ''
    activeStats.push({
      key: stat.key,
      ids: stat.ids,
      exactIds: stat.exactIds,
      pool: stat.pool,
      matchMode: stat.matchMode,
      keepAnyOrigin: stat.keepAnyOrigin,
      priority: stat.priority,
      value: Object.keys(val).length ? val : undefined,
      stat,
      requirement,
    })
  }

  if (draft.collapseByAccount && !local) tradeFilters.collapse = { option: 'true' }
  if (draft.currency) {
    const { priceMin: min, priceMax: max } = draft
    const validMin = min !== undefined && Number.isFinite(min) && min > 0 ? min : undefined
    const validMax = max !== undefined && Number.isFinite(max) && max > 0 ? max : undefined
    const price: { option: string; min?: number; max?: number } = { option: draft.currency }
    if (validMin !== undefined && validMax !== undefined && validMin > validMax) {
      price.min = validMax
      price.max = validMin
    } else {
      if (validMin !== undefined) price.min = validMin
      if (validMax !== undefined) price.max = validMax
    }
    tradeFilters.price = price
    const buyoutLabel = price.min !== undefined && price.max !== undefined
      ? price.min === price.max ? `${price.min} ${draft.currency}` : `${price.min} – ${price.max} ${draft.currency}`
      : price.min !== undefined
        ? `≥${price.min} ${draft.currency}`
        : price.max !== undefined
          ? `≤${price.max} ${draft.currency}`
          : `in ${draft.currency}`
    summaryLines.push('Buyout ' + buyoutLabel)
  }

  const filtersObj: Record<string, unknown> = {}
  if (Object.keys(typeFilters).length) filtersObj.type_filters = { filters: typeFilters }
  if (Object.keys(equipmentFilters).length) filtersObj.equipment_filters = { filters: equipmentFilters }
  if (Object.keys(mapFilters).length) filtersObj.map_filters = { filters: mapFilters }
  if (Object.keys(reqFilters).length) filtersObj.req_filters = { filters: reqFilters }
  if (Object.keys(miscFilters).length) filtersObj.misc_filters = { filters: miscFilters }
  if (Object.keys(tradeFilters).length) filtersObj.trade_filters = { filters: tradeFilters }
  if (Object.keys(filtersObj).length) queryObj.filters = filtersObj

  const identityGroups = crossbowIdentityGroups(draft.category, Boolean(draft.cannonObserved) || draft.itemBase?.toLowerCase() === 'trarthan cannon')
  const otherIdentityGroups = identityGroups.length
  const anointmentId = draft.projectedAnointment && draft.itemClass.toLowerCase() === 'amulets'
    ? exactAnointmentTradeId(draft.projectedAnointment) : undefined
  if (anointmentId) {
    identityGroups.push({ type: 'and', filters: [{ id: anointmentId }] })
    summaryLines.push('Projected anointment: ' + draft.projectedAnointment)
  }
  if (matchUnrevealed) identityGroups.push({ type: 'and', filters: [{ id: 'pseudo.pseudo_number_of_unrevealed_mods', value: { min: unrevealed } }] })
  if (otherIdentityGroups) summaryLines.push('Trarthan Cannon excluded (ammunition lock)')
  const { compactedStatKeys, estimatedComplexity } = compactStatsForTradeBudget(queryObj, activeStats, identityGroups)
  const compactedSet = new Set(compactedStatKeys)
  for (const { stat, requirement } of activeStats) {
    const effectiveScope = compactedSet.has(stat.key)
      ? tradeStatScope({ ...stat, matchMode: 'exact', ids: stat.exactIds })
      : tradeStatScope(stat)
    summaryLines.push(stat.label + ' (' + effectiveScope + ')' + (requirement ? ' ' + requirement : ''))
  }
  if (compactedStatKeys.length) {
    const n = compactedStatKeys.length
    summaryLines.push(`Trade filter limit: narrowed ${n} ${n === 1 ? 'modifier' : 'modifiers'} to exact origin`)
  }

  const payload = { query: queryObj, sort: { price: 'asc' } }
  const fallbackUrl = baseUrl + '?q=' + encodeURIComponent(JSON.stringify(payload))
  const baseIsOptional = draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask'
  return {
    payload,
    fallbackUrl,
    activeFilterCount: (draft.listingFilters?.filter(f => f.enabled).length ?? 0) + activeProps + activeStats.length + advancedCount + identityGroups.length + (draft.currency ? 1 : 0) + (baseIsOptional && draft.matchBase ? 1 : 0) + (draft.corrupted !== 'any' ? 1 : 0),
    estimatedComplexity,
    compactedStatKeys,
    conditions,
    summary: summaryLines.join('\n'),
  }
}
