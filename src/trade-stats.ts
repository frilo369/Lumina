import { additiveModifierStats, summarizeItemStats, type Item } from './items'
import { countAffixes, type ModifierKind } from './modifiers'
import tradeStatsData from './trade-stats-data.json'
import fixedPhrases from './price-aliases.json'
import variantPhrases from './price-variants.json'

type RawStatRow = readonly [string, string, string, number]

interface TradeStatsJson {
  generated: string
  currencies: Record<string, string>
  pseudo: readonly (readonly [string, string])[]
  stats: readonly RawStatRow[]
}

const DATA = tradeStatsData as unknown as TradeStatsJson

export type TradeStatPool =
  | 'explicit'
  | 'implicit'
  | 'fractured'
  | 'crafted'
  | 'enchant'
  | 'rune'
  | 'desecrated'
  | 'sanctum'
  | 'skill'
  | 'pseudo'

export type PriceStatCategory =
  | 'skill_level'
  | 'movement'
  | 'resist'
  | 'pseudo_resist'
  | 'flat_life_mana'
  | 'attribute'
  | 'percent_small'
  | 'percent_large'
  | 'added_damage'
  | 'discrete'
  | 'decimal'
  | 'generic_flat'

export interface TradeStatMatch {
  ids: string[]
  exactIds: string[]
  comparableIds: string[]
  matchMode: 'effect' | 'exact'
  comparableSupported: boolean
  limitationNote?: string
  presenceOnly?: boolean
  pool: TradeStatPool
  conditional?: boolean
  originObserved?: boolean
}

export interface MatchedTradeStat extends TradeStatMatch {
  key: string
  label: string
  rawText: string
  rolled?: number
  unit: '%' | ''
  priority: number
  isPseudo: boolean
  isLocal: boolean
  isDamageRange: boolean
  negated?: boolean
  statCategory: PriceStatCategory
  affix?: 'prefix' | 'suffix'
  tier?: number
  modName?: string
  tierRange?: readonly [number, number]
}

const CODE_TO_POOL: Record<string, TradeStatPool> = {
  e: 'explicit',
  i: 'implicit',
  f: 'fractured',
  c: 'crafted',
  n: 'enchant',
  r: 'rune',
  d: 'desecrated',
  s: 'sanctum',
  k: 'skill',
}

const INHERENT_POOL_CODES = 'eifcdn'
const VERIFIED_PSEUDO_IDS = new Set(DATA.pseudo.map(([id]) => id))

export const TRARTHAN_AMMO_LOCK_ID = DATA.stats.some(([text, suffix, mask]) =>
  text === 'Cannot load or fire Ammunition' && suffix === 'stat_3663551379' && mask.includes('i'))
  ? 'implicit.stat_3663551379' : undefined

const ELEMENTS = ['Fire', 'Cold', 'Lightning'] as const
const SINGLE_TOTALS = [
  ...[...ELEMENTS, 'Chaos'].map(element => ({
    stat: element + ' Resistance',
    template: '#% to ' + element.toLowerCase() + ' resistance',
    id: 'pseudo.pseudo_total_' + element.toLowerCase() + '_resistance',
    key: 'pseudo:' + element.toLowerCase() + '-res',
    unit: '%' as const,
  })),
  ...['Strength', 'Dexterity', 'Intelligence'].map(attribute => ({
    stat: attribute,
    template: '# to ' + attribute.toLowerCase(),
    id: 'pseudo.pseudo_total_' + attribute.toLowerCase(),
    key: 'pseudo:' + attribute.toLowerCase(),
    unit: '' as const,
  })),
  {
    stat: 'Movement Speed',
    template: '#% increased movement speed',
    id: 'pseudo.pseudo_increased_movement_speed',
    key: 'pseudo:movement-speed',
    unit: '%' as const,
  },
]

export function tradeStatScope(stat: TradeStatMatch): string {
  if (stat.presenceOnly) return 'Presence only, any roll'
  if (stat.pool === 'pseudo') return 'Total'
  if (stat.matchMode === 'effect') return 'Any origin'
  return 'Exact: ' + (stat.pool[0].toUpperCase() + stat.pool.slice(1))
}

// Reconstruct totals from visible lines only. A conditional line makes that
// total unknown, even if other lines supply a plausible partial value.
export function observedTradeTotals(lines: string[]): Map<string, number> {
  const { stats, uncertainStats, totalElementalResistance } = summarizeItemStats({}, lines)
  const totals = new Map<string, number>()
  const known = (name: string) => !uncertainStats.has(name)
  for (const { stat, key } of SINGLE_TOTALS) {
    if (known(stat) && stats[stat] !== undefined) totals.set(key, stats[stat])
  }
  if (totalElementalResistance !== undefined) {
    totals.set('pseudo:ele-res', totalElementalResistance)
    if (known('Chaos Resistance')) totals.set('pseudo:total-res', totalElementalResistance + (stats['Chaos Resistance'] ?? 0))
    const floor = Math.min(...ELEMENTS.map(el => stats[el + ' Resistance'] ?? 0))
    if (floor > 0) totals.set('pseudo:all-ele-floor', floor)
  }
  for (const [key, flat, attr] of [['life', 'Maximum Life', 'Strength'], ['mana', 'Maximum Mana', 'Intelligence']]) {
    if (known(flat) && known(attr) && stats[flat] !== undefined) totals.set('pseudo:total-' + key, stats[flat] + (stats[attr] ?? 0) * 2)
  }
  const attributes = ['Strength', 'Dexterity', 'Intelligence']
  if (attributes.every(known) && attributes.some(attr => stats[attr] !== undefined)) {
    totals.set('pseudo:attributes', attributes.reduce((sum, attr) => sum + (stats[attr] ?? 0), 0))
  }
  return totals
}

export function coveredByTotal(stat: Pick<MatchedTradeStat, 'key' | 'isPseudo' | 'rawText'>, keys: ReadonlySet<string>): boolean {
  if (stat.isPseudo) {
    // A combined total already includes the individual totals. Keep the latter
    // available for players targeting one resistance or attribute specifically.
    return (keys.has('pseudo:ele-res') && ELEMENTS.some(el => stat.key === 'pseudo:' + el.toLowerCase() + '-res')) ||
      (keys.has('pseudo:attributes') && ['pseudo:strength', 'pseudo:dexterity', 'pseudo:intelligence'].includes(stat.key))
  }
  const source = cleanCopiedModText(stat.rawText.split(' + ')[0])
  if (keys.has('pseudo:total-life') && (
    /^[+-]?\d+ to maximum Life$/i.test(source) ||
    /^[+-]?\d+ to Strength$/i.test(source) ||
    /^[+-]?\d+ to all Attributes$/i.test(source) ||
    /^[+-]?\d+ to Strength and (?:Dexterity|Intelligence)$/i.test(source) ||
    /^[+-]?\d+ to (?:Dexterity|Intelligence) and Strength$/i.test(source)
  )) return true
  const contributors = additiveModifierStats(source)
  if (!contributors.length) return false
  if (contributors.length === 1) {
    const [contributor] = contributors
    const total = SINGLE_TOTALS.find(candidate => candidate.stat === contributor)
    if (total && keys.has(total.key)) return true
  }
  const allResistance = contributors.every(c => c === 'Chaos Resistance' || ELEMENTS.some(el => c === el + ' Resistance'))
  if (allResistance && contributors.every(c => keys.has(c === 'Chaos Resistance' ? 'pseudo:chaos-res' : 'pseudo:ele-res'))) {
    return true
  }
  if (contributors.every(c => c === 'Strength' || c === 'Dexterity' || c === 'Intelligence') && keys.has('pseudo:attributes')) {
    return true
  }
  return false
}

const OBSERVED_POOL_CODES: Partial<Record<ModifierKind, string>> = {
  explicit: 'e',
  implicit: 'i',
  fractured: 'f',
  crafted: 'c',
  enchant: 'n',
  rune: 'r',
  socketed: 'r',
  desecrated: 'd',
}

const KIND_POOL_PREFERENCE: Partial<Record<ModifierKind, string>> = {
  corrupted: 'niedfrskc',
  sanctified: 'seifdnrkc',
}

interface IndexedEntry {
  template: string
  suffix: string
  mask: string
  local: number
}

interface WildcardEntry {
  entry: IndexedEntry
  slots: (number | null)[]
}

interface TaggedEntry {
  entry: IndexedEntry
  tag: string
}

interface StatIndex {
  statsRef: readonly RawStatRow[]
  exact: Map<string, IndexedEntry[]>
  wildcard: Map<string, WildcardEntry[]>
  pluralExact: Map<string, IndexedEntry[]>
  pluralWildcard: Map<string, WildcardEntry[]>
  tagged: Map<string, TaggedEntry[]>
  multilineFirstLines: Set<string>
}

let statIndex: StatIndex | undefined

function normalizeSkeletonKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/[+-]?#/g, '#')
    .trim()
}

export function canonicalizePluralUnits(skeleton: string): string {
  return skeleton
    .replace(/\b(second|use|metre|meter|charge|time|soul|stack|slot|arrow|projectile|socket|target|chain|bolt|minion|level|trap|totem|curse|hit|modifier|spirit|exile|hand|pack|chest|marker|monster|shrine|essence|room|fissure|explosive)s\b/g, (_, u: string) =>
      u === 'meter' ? 'metre' : u)
    .replace(/\b(reward|surge|jewel|blade)s\b/g, '$1')
    .replace(/\b(strongbox|abyss|breach)es\b/g, '$1')
    .replace(/\benemies\b/g, 'enemy')
    .replace(/\ballies\b/g, 'ally')
}

const NUM_TOKEN = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?'
const SIGNED_NUM_RE = new RegExp(`[+-]?${NUM_TOKEN}`, 'g')
const TIER_ANNO_RE = new RegExp(`(${NUM_TOKEN})\\s*\\([+-]?${NUM_TOKEN}\\s*[-–]\\s*[+-]?${NUM_TOKEN}\\)`, 'g')
const TIER_RANGE_RE = new RegExp(`\\(([+-]?${NUM_TOKEN})\\s*[-–]\\s*([+-]?${NUM_TOKEN})\\)`, 'g')
const DAMAGE_RANGE_RE = new RegExp(`\\b(?:Adds|Deals)\\s+${NUM_TOKEN}\\s+to\\s+${NUM_TOKEN}\\b`, 'i')

export function normalizeModSkeleton(line: string): string {
  const cleaned = line
    .replace(TIER_ANNO_RE, '$1')
    .replace(/\b(?:an|a)\s+additional\b/gi, '# additional')
    .replace(SIGNED_NUM_RE, '#')
  return canonicalizePluralUnits(normalizeSkeletonKey(cleaned))
}

function extractWildcardSlots(template: string): { wildcardSkeleton: string; slots: (number | null)[] } | undefined {
  if (!/\d/.test(template)) return undefined
  const slots: (number | null)[] = []
  const replaced = template
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/[+-]?#|[+-]?\d+(?:\.\d+)?/g, token => {
      if (token.includes('#')) {
        slots.push(null)
      } else {
        const val = Number(token)
        slots.push(Number.isFinite(val) ? val : null)
      }
      return '#'
    })
  return { wildcardSkeleton: replaced.toLowerCase().trim(), slots }
}

function pushMap<K, V>(map: Map<K, V[]>, key: K, val: V) {
  const existing = map.get(key)
  if (existing) existing.push(val)
  else map.set(key, [val])
}

function getStatIndex(): StatIndex {
  if (statIndex && statIndex.statsRef === DATA.stats) return statIndex
  const exact = new Map<string, IndexedEntry[]>()
  const wildcard = new Map<string, WildcardEntry[]>()
  const pluralExact = new Map<string, IndexedEntry[]>()
  const pluralWildcard = new Map<string, WildcardEntry[]>()
  const tagged = new Map<string, TaggedEntry[]>()
  const multilineFirstLines = new Set<string>()
  for (const phrase of Object.keys(variantPhrases)) {
    if (phrase.includes('\n')) multilineFirstLines.add(normalizeSkeletonKey(phrase.split('\n')[0]))
  }

  for (const [template, suffix, mask, local] of DATA.stats) {
    const entry: IndexedEntry = { template, suffix, mask, local }
    const key = normalizeSkeletonKey(template)
    pushMap(exact, key, entry)
    const pluralKey = canonicalizePluralUnits(key)
    if (pluralKey !== key) pushMap(pluralExact, pluralKey, entry)

    const wild = extractWildcardSlots(template)
    if (wild) {
      const we: WildcardEntry = { entry, slots: wild.slots }
      pushMap(wildcard, wild.wildcardSkeleton, we)
      const pluralWild = canonicalizePluralUnits(wild.wildcardSkeleton)
      if (pluralWild !== wild.wildcardSkeleton) pushMap(pluralWildcard, pluralWild, we)
    }

    const tagMatch = /\s*\(([^()]+)\)\s*$/.exec(template)
    if (tagMatch) {
      const untagged = template.slice(0, tagMatch.index).trim()
      const untaggedKey = normalizeSkeletonKey(untagged)
      const tag = tagMatch[1].trim().toLowerCase()
      pushMap(tagged, untaggedKey, { entry, tag })
      const pluralUntagged = canonicalizePluralUnits(untaggedKey)
      if (pluralUntagged !== untaggedKey) pushMap(tagged, pluralUntagged, { entry, tag })
    }

    const nl = template.indexOf('\n')
    if (nl >= 0) {
      const firstLine = template.slice(0, nl)
      const firstExact = normalizeSkeletonKey(firstLine)
      multilineFirstLines.add(firstExact)
      multilineFirstLines.add(canonicalizePluralUnits(firstExact))
      const firstWild = extractWildcardSlots(firstLine)
      if (firstWild) {
        multilineFirstLines.add(firstWild.wildcardSkeleton)
        multilineFirstLines.add(canonicalizePluralUnits(firstWild.wildcardSkeleton))
      }
    }
  }
  statIndex = { statsRef: DATA.stats, exact, wildcard, pluralExact, pluralWildcard, tagged, multilineFirstLines }
  return statIndex
}

const EXTRA_CURRENCIES: Record<string, string> = {
  exalted: 'Exalted Orb',
  divine: 'Divine Orb',
  chaos: 'Chaos Orb',
  alch: 'Orb of Alchemy',
  vaal: 'Vaal Orb',
  regal: 'Regal Orb',
  annul: 'Orb of Annulment',
  chance: 'Orb of Chance',
  transmute: 'Orb of Transmutation',
  aug: 'Orb of Augmentation',
  artificers: "Artificer's Orb",
  mirror: 'Mirror of Kalandra',
  gcp: "Gemcutter's Prism",
  'greater-exalted-orb': 'Greater Exalted Orb',
  'perfect-exalted-orb': 'Perfect Exalted Orb',
  'greater-chaos-orb': 'Greater Chaos Orb',
  'perfect-chaos-orb': 'Perfect Chaos Orb',
  'fracturing-orb': 'Fracturing Orb',
}

const REVERSE_CURRENCIES = new Map<string, string>()

export function currencyNameForTradeId(id: string | null | undefined): string {
  const clean = (id ?? '').trim().toLowerCase()
  if (!clean) return 'Unknown'
  if (Object.hasOwn(DATA.currencies, clean)) return DATA.currencies[clean]
  if (Object.hasOwn(EXTRA_CURRENCIES, clean)) return EXTRA_CURRENCIES[clean]
  return clean.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

export function tradeIdForCurrencyName(name: string): string | undefined {
  if (REVERSE_CURRENCIES.size === 0) {
    for (const [id, label] of Object.entries(DATA.currencies)) {
      REVERSE_CURRENCIES.set(label.toLowerCase(), id)
    }
    for (const [id, label] of Object.entries(EXTRA_CURRENCIES)) {
      if (!REVERSE_CURRENCIES.has(label.toLowerCase())) REVERSE_CURRENCIES.set(label.toLowerCase(), id)
    }
  }
  return REVERSE_CURRENCIES.get(name.trim().toLowerCase())
}

const WEAPON_LOCAL_CLASSES = new Set([
  'one hand swords', 'two hand swords', 'one hand axes', 'two hand axes',
  'one hand maces', 'two hand maces', 'claws', 'daggers', 'spears', 'flails',
  'quarterstaves', 'talismans', 'bows', 'crossbows', 'traps',
])

const ARMOUR_LOCAL_CLASSES = new Set([
  'helmets', 'body armours', 'body armour', 'gloves', 'boots',
  'shields', 'crest shields', 'tower shields', 'targes', 'bucklers', 'foci',
])

const JEWELLERY_CLASSES = new Set(['amulets', 'rings', 'belts'])
const CASTER_WEAPON_CLASSES = new Set(['wands', 'sceptres', 'staves'])

function isFlaskOrCharmHeaderLine(line: string, itemClassLower: string): boolean {
  if (!itemClassLower.includes('flask') && itemClassLower !== 'charms') return false
  line = line.replace(/\s+\(augmented\)/gi, '')
  return /^(?:Recovers\s+[\d,.]+\s+(?:Life|Mana)\s+over\s+[\d,.]+\s+Seconds?|Lasts\s+[\d,.]+\s+Seconds?|Consumes\s+[\d,.]+\s+of\s+[\d,.]+\s+Charges?\s+on\s+use|Currently\s+has\s+[\d,.]+\s+Charges?)$/i.test(line)
}

function cleanCopiedModText(raw: string): string {
  return raw
    .replace(TIER_ANNO_RE, '$1')
    .replace(/\s+\((?:explicit|implicit|fractured|corrupted|rune|socketed|enchant|crafted|desecrated|sanctified|augmented)\)$/gi, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export function extractTierRange(raw: string, isRange = false): [number, number] | undefined {
  const ranges: [number, number][] = []
  TIER_RANGE_RE.lastIndex = 0
  for (let m = TIER_RANGE_RE.exec(raw); m; m = TIER_RANGE_RE.exec(raw)) {
    const a = Number(m[1].replaceAll(',', ''))
    const b = Number(m[2].replaceAll(',', ''))
    if (Number.isFinite(a) && Number.isFinite(b)) {
      ranges.push([Math.min(a, b), Math.max(a, b)])
    }
  }
  if (!ranges.length) return undefined
  if (isRange && ranges.length >= 2) {
    const lo = Math.round(((ranges[0][0] + ranges[1][0]) / 2) * 10) / 10
    const hi = Math.round(((ranges[0][1] + ranges[1][1]) / 2) * 10) / 10
    return [Math.min(lo, hi), Math.max(lo, hi)]
  }
  return ranges[0]
}

export function classifyStatCategory(
  rawText: string,
  rolled: number | undefined,
  unit: '%' | '',
  isPseudo: boolean,
  isDamageRange: boolean,
): PriceStatCategory {
  if (/\bto Level of all\b/i.test(rawText) || /^Grants Skill:.*\bLevel\s+\d+\b/i.test(rawText)) return 'skill_level'
  if (/^(?:[+-]?[\d.]+%\s*(?:increased|reduced)\s+movement speed|movement speed)$/i.test(rawText.replace(/^(?:total|increased|reduced)\s+/i, '').trim()) &&
    !/\b(?:minions?|allies?|penalty)\b/i.test(rawText)) return 'movement'
  if (isPseudo && /resistance/i.test(rawText)) return 'pseudo_resist'
  if (/maximum .+ resistance/i.test(rawText) && rolled !== undefined && Number.isInteger(rolled) && Math.abs(rolled) <= 5) return 'discrete'
  if (/resistance/i.test(rawText)) return 'resist'
  if (isDamageRange) return 'added_damage'
  if (rolled !== undefined && !Number.isInteger(rolled)) return 'decimal'
  if (/(?:maximum life|maximum mana|\bspirit\b)/i.test(rawText) && unit === '') return 'flat_life_mana'
  if (/(?:strength|dexterity|intelligence|all attributes|total to attributes)/i.test(rawText) && unit === '') return 'attribute'
  if (rolled !== undefined && Number.isInteger(rolled) && Math.abs(rolled) >= 1 && Math.abs(rolled) <= 4) return 'discrete'
  if (unit === '%') return rolled !== undefined && Math.abs(rolled) <= 45 ? 'percent_small' : 'percent_large'
  return 'generic_flat'
}

function extractNumbersAndSkeleton(cleaned: string): {
  skeleton: string
  numbers: number[]
  isRange: boolean
} {
  const numbers: number[] = []
  let isRange = false
  // Detect `Adds a to b` or `Deals a to b` damage ranges before replacing all numbers.
  if (DAMAGE_RANGE_RE.test(cleaned)) {
    isRange = true
  }
  const withPlaceholders = cleaned.replace(SIGNED_NUM_RE, match => {
    const val = Number(match.replaceAll(',', ''))
    if (Number.isFinite(val)) numbers.push(val)
    return '#'
  })
  return {
    skeleton: normalizeSkeletonKey(withPlaceholders),
    numbers,
    isRange,
  }
}

function resolvePoolAndEntries(
  entries: IndexedEntry[],
  kind: ModifierKind,
  isRelic: boolean,
): { poolCode: string; matching: IndexedEntry[] } | undefined {
  const observed = OBSERVED_POOL_CODES[kind]
  if (observed && !(isRelic && observed === 'e')) {
    const matching = entries.filter(entry => entry.mask.includes(observed))
    if (matching.length) return { poolCode: observed, matching }
    if (entries.every(entry => entry.mask === 'k')) return { poolCode: 'k', matching: entries }
    return undefined
  }
  const basePref = KIND_POOL_PREFERENCE[kind] ?? 'eindfrskc'
  const pref = isRelic
    ? 's' + basePref.replace('s', '')
    : basePref.replace('s', '') + 's'
  for (const ch of pref) {
    const matching = entries.filter(entry => entry.mask.includes(ch))
    if (matching.length) return { poolCode: ch, matching }
  }
  return undefined
}

function shortStatLabel(text: string): string {
  return text
    .replace(/^Allocates\s+/i, 'Allocates ')
    .replace(/^([+-]?[\d#]+)\s+to\s+Level of all (.+?) Skills/i, '$1 Lv $2 Skills')
    .replace(/^([+-]?[\d#]+)\s+to\s+Level of all Skills/i, '$1 Lv All Skills')
    .replace(/Level of all (.+?) Skills/i, 'Lv $1 Skills')
    .replace(/Level of all Skills/i, 'Lv All Skills')
    .replace(/Resistances?/gi, 'Res')
    .replace(/Movement Speed/i, 'Move Speed')
    .replace(/maximum Energy Shield/i, 'Max ES')
    .replace(/maximum Life/i, 'Max Life')
    .replace(/maximum Mana/i, 'Max Mana')
    .replace(/Critical Hit Chance/i, 'Crit Chance')
    .replace(/Critical Damage Bonus/i, 'Crit Bonus')
    .replace(/Elemental Damage with Attacks/i, 'Ele Dmg Attacks')
    .replace(/Rarity of Items found/i, 'Item Rarity')
    .replace(/Damage as Extra (Fire|Cold|Lightning|Chaos) Damage/i, 'Dmg as Extra $1')
    .replace(/\n/g, ' / ')
}

function scoreStatPriority(text: string, pool: TradeStatPool, isLocal: boolean): number {
  let score = 50
  const lower = text.toLowerCase()
  if (/level of all .*skills|level of all skills|increased bonuses gained from equipped rings/.test(lower)) score = 98
  else if (!/\b(?:minions?|allies?|penalty)\b/.test(lower) && /\b(?:increased|reduced)\s+movement speed\b/.test(lower)) score = 95
  else if (/\bspirit\b/.test(lower)) score = 92
  else if (/as extra (fire|cold|lightning|chaos) damage/.test(lower)) score = 90
  else if (/additional (?:arrow|projectile|bolt)/.test(lower)) score = 88
  else if (/maximum (?:fire|cold|lightning|chaos) res|all maximum res/.test(lower)) score = 86
  else if (/critical hit chance|critical damage bonus/.test(lower)) score = 86
  else if (/^(?:allocates|passives in radius of)\s+/i.test(lower)) score = 86
  else if (/chaos res/.test(lower)) score = 84
  else if (/\bcharm slots?\b/.test(lower)) score = 84
  else if (/maximum life/.test(lower)) score = 82
  else if (/honour resistance|maximum honour|bosses take .* increased damage|quantity of relics|merchant has .* additional|additional rooms? (?:are|is) revealed/.test(lower)) score = 82
  else if (/damage to attacks|elemental damage with attacks|allies in your presence deal|spell damage|skill speed|attack speed|cast speed/.test(lower)) score = 80
  else if (/rarity of items found/.test(lower)) score = 78
  else if (/recover #%? of maximum (?:mana|life) on kill|recover \d+%? of maximum (?:mana|life) on kill/.test(lower)) score = 76
  else if (/\bincreased (?:fire|cold|lightning|chaos|physical|elemental) damage\b/.test(lower)) score = 74
  else if (/amount recovered|instant recovery|charges per second|charges per use|increased charges|increased duration|recovery rate/.test(lower)) score = 74
  else if (/quantity of items found|pack size|players in area are .* delirious|additional (?:breach|ritual|expedition|delirium|shrine|strongbox|rogue exile|abyss|azmeri)/.test(lower)) score = 74
  else if (/honour restored|sacred water|\bfountains?\b/.test(lower)) score = 72
  else if (/all attributes|strength|dexterity|intelligence/.test(lower)) score = 72
  else if (/fire res|cold res|lightning res|all elemental res/.test(lower)) score = 70
  else if (/energy shield|armour|evasion|deflection/.test(lower)) score = 66
  else if (/maximum mana|mana regeneration/.test(lower)) score = 56
  else if (/^grants skill:/i.test(lower)) score = 58
  else if (/light radius|thorns|accuracy|stun|attribute requirements|\bsell\b/.test(lower)) score = 30

  if (pool === 'rune') score = 20

  if (isLocal) score = Math.min(score, 28)
  return Math.max(5, Math.min(100, score))
}

function isLocalRollForClass(template: string, itemClassLower: string, indexedLocal: number): boolean {
  const t = template.toLowerCase()
  if (WEAPON_LOCAL_CLASSES.has(itemClassLower)) {
    return indexedLocal === 1 ||
      /^(?:#% increased (?:physical damage|attack speed|critical hit chance)|#% to critical hit chance|# to accuracy rating|culling strike)$/.test(t) ||
      /^adds # to # (?:physical|fire|cold|lightning|chaos) damage$/.test(t)
  }
  if (ARMOUR_LOCAL_CLASSES.has(itemClassLower)) {
    return indexedLocal === 1 ||
      /^#% increased (?:armour|evasion rating|energy shield|runic ward|armour and evasion|armour and energy shield|evasion and energy shield|armour, evasion and energy shield|block chance)$/.test(t) ||
      /^# to (?:armour|evasion rating|maximum energy shield|runic ward|maximum runic ward)$/.test(t)
  }
  if (itemClassLower === 'sceptres') {
    return /^(?:#% increased spirit|# to spirit)$/.test(t)
  }
  return false
}

function tagMatchesItemClass(tag: string, itemClassLower: string): boolean {
  if (tag === 'charm') return itemClassLower === 'charms'
  if (tag === 'flask') return itemClassLower.includes('flask')
  if (tag === 'jewel') return itemClassLower.includes('jewel')
  if (tag === 'armour') return ARMOUR_LOCAL_CLASSES.has(itemClassLower)
  if (tag === 'weapons') return WEAPON_LOCAL_CLASSES.has(itemClassLower) || CASTER_WEAPON_CLASSES.has(itemClassLower)
  if (tag === 'jewellery') return JEWELLERY_CLASSES.has(itemClassLower)
  if (tag === 'gold piles') return itemClassLower === 'waystones' || itemClassLower === 'tablet' || itemClassLower === 'tablets' || itemClassLower === 'precursor tablets'
  return false
}

function matchWildcardEntries(
  candidates: WildcardEntry[] | undefined,
  numbers: number[],
): { entries: IndexedEntry[]; rolledNumbers: number[] } | undefined {
  if (!candidates?.length) return undefined
  const matched = candidates.filter(candidate =>
    candidate.slots.length === numbers.length &&
    candidate.slots.every((slot, i) => slot === null || Math.abs(numbers[i] - slot) < 1e-6),
  )
  if (!matched.length) return undefined
  const firstSlots = matched[0].slots
  return {
    entries: matched.map(m => m.entry),
    rolledNumbers: numbers.filter((_, i) => firstSlots[i] === null),
  }
}

function matchEntriesForSkeleton(
  index: StatIndex,
  skeleton: string,
  numbers: number[],
  itemClassLower: string,
  observedPool?: string,
): { entries: IndexedEntry[]; rolledNumbers: number[] } | undefined {
  const plural = canonicalizePluralUnits(skeleton)

  const taggedSpecific = [...(index.tagged.get(skeleton) ?? []), ...(plural !== skeleton ? index.tagged.get(plural) ?? [] : [])]
    .filter(t => tagMatchesItemClass(t.tag, itemClassLower))
  if (taggedSpecific.length) {
    return { entries: [...new Set(taggedSpecific.map(t => t.entry))], rolledNumbers: numbers }
  }

  const exact = index.exact.get(skeleton)
  const wild = matchWildcardEntries(index.wildcard.get(skeleton), numbers)
  const targetPool = observedPool ?? 'e'
  if (
    wild &&
    wild.rolledNumbers.length === 0 &&
    wild.entries.some(e => e.mask.includes(targetPool)) &&
    (!exact?.length || !exact.some(e => e.mask.includes(targetPool)))
  ) {
    return wild
  }
  if (exact?.length) return { entries: exact, rolledNumbers: numbers }
  if (wild) return wild

  if (plural !== skeleton) {
    const pExact = index.exact.get(plural) ?? index.pluralExact.get(plural)
    if (pExact?.length) return { entries: pExact, rolledNumbers: numbers }
    const pWild = matchWildcardEntries(index.wildcard.get(plural) ?? index.pluralWildcard.get(plural), numbers)
    if (pWild) return pWild
  } else {
    const pExact = index.pluralExact.get(plural)
    if (pExact?.length) return { entries: pExact, rolledNumbers: numbers }
    const pWild = matchWildcardEntries(index.pluralWildcard.get(plural), numbers)
    if (pWild) return pWild
  }

  const fallbackTagged = [...(index.tagged.get(skeleton) ?? []), ...(plural !== skeleton ? index.tagged.get(plural) ?? [] : [])]
    .filter(t => t.tag === 'global' || t.tag === 'gold piles')
  if (fallbackTagged.length) {
    return { entries: [...new Set(fallbackTagged.map(t => t.entry))], rolledNumbers: numbers }
  }
  return undefined
}

const presenceTemplates = new Set(Object.values(variantPhrases)
  .filter(([, , mode]) => String(mode).endsWith('presence'))
  .map(([suffix, template]) => suffix + ':' + template))

// Check each numeric slot separately so fixed wording like "Every 3 seconds"
// cannot become the roll, or match a variant with a different duration.
function lookupVariant(text: string, itemClass: string, index: StatIndex, observedPool?: string) {
  // Bound the work for arbitrary clipboard text containing many numeric tokens.
  if (text.length > 512) return undefined
  const area = itemClass === 'waystones' || itemClass.includes('tablet')
  const lower = text.toLowerCase()
  for (const token of lower.matchAll(SIGNED_NUM_RE)) {
    const key = lower.slice(0, token.index) + '#' + lower.slice(token.index + token[0].length)
    if (!Object.hasOwn(variantPhrases, key)) continue
    const [suffix, template, mode, sign] = variantPhrases[key as keyof typeof variantPhrases]
    if (typeof template !== 'string' || typeof sign !== 'number' || typeof mode !== 'string') continue
    if (mode.startsWith('area') !== area) continue
    if (mode === 'relic-presence' && itemClass !== 'relics') continue
    if (mode === 'implicit-presence' && observedPool !== 'i') continue
    const origin = mode === 'relic-presence' ? 's' : mode === 'implicit-presence' ? 'i' : 'e'
    const presenceOnly = mode.endsWith('presence')
    const entries = index.exact.get(normalizeSkeletonKey(template))?.filter(e =>
      e.suffix === suffix && e.template === template && !e.local && e.mask.includes(origin))
    const value = Number(token[0].replaceAll(',', ''))
    if (!entries?.length || !Number.isFinite(value)) continue
    if (mode === 'area-duration' && (!Number.isSafeInteger(value) || value <= 0)) continue
    if (presenceOnly && (value <= 0 || (!key.includes('#%') && !key.includes('# seconds') && !Number.isSafeInteger(value)))) continue
    return { entries, rolled: presenceOnly ? undefined : sign * value,
      presenceOnly, isRange: false, negated: sign < 0,
      unit: template.includes('#%') ? '%' as const : '' as const }
  }
}

function lookupLineEntries(
  cleanedText: string,
  itemClassLower: string,
  observedPool?: string,
): {
  entries: IndexedEntry[]
  rolled?: number
  isRange: boolean
  unit: '%' | ''
  negated?: boolean
  presenceOnly?: boolean
} | undefined {
  const index = getStatIndex()
  let active = extractNumbersAndSkeleton(cleanedText)
  let hit = matchEntriesForSkeleton(index, active.skeleton, active.numbers, itemClassLower, observedPool)
  let negated = false

  if ((itemClassLower === 'waystones' || itemClassLower.includes('tablet')) &&
    /^slaying rare monsters in (?:map|area|your maps) pauses the delirium mirror timer for \d+ seconds?$/i.test(cleanedText)) {
    return lookupVariant(cleanedText.replace(/ seconds?$/i, ' seconds'), itemClassLower, index, observedPool)
  }
  // The legacy translation is marked negated in EE2. The corresponding PoB2
  // rune and live +5% filter agree on the positive sign for damage prevented.
  if (!hit && observedPool === 'r' && active.skeleton ===
    "#% to amount of damage prevented by deflection if you haven't deflected a hit recently") {
    const entries = index.exact.get("prevent #% of damage from deflected hits if you've\ndeflected no hits recently")
      ?.filter(e => e.suffix === 'stat_967155385' && e.mask === 'r')
    if (entries?.length) return { entries, rolled: active.numbers[0], isRange: false, unit: '%' }
  }
  // The old copy has two independent values. Trade shows a single duration.
  // Do not combine a percentage and seconds or treat either as a verified roll.
  if (!hit && itemClassLower.includes('flask') && active.skeleton ===
    'gain guard equal to #% of current runic ward for # seconds when effect ends' &&
    active.numbers.every(n => n > 0)) {
    const entries = index.exact.get('gain guard equal to current runic ward for # seconds when effect ends')
      ?.filter(e => e.suffix === 'stat_3069759106' && e.mask.includes('e'))
    if (entries?.length) return { entries, presenceOnly: true, isRange: false, unit: '' }
  }

  if (itemClassLower === 'relics') {
    // A map and a relic can share a suffix but use different text and origin.
    const relicNames: Record<string, [string, string]> = {
      '#% increased monster damage': ['monsters deal #% increased damage', 'stat_1890519597'],
      '#% maximum player resistances': ['#% to all maximum resistances', 'stat_3376488707'],
      'players have #% to all resistances': ['#% to all resistances', 'stat_3128852541'],
    }
    if (Object.hasOwn(relicNames, active.skeleton)) {
      const [template, id] = relicNames[active.skeleton]
      const entries = index.exact.get(template)?.filter(e => e.mask.includes('s') && e.suffix === id)
      if (entries?.length) return { entries, rolled: active.numbers[0], isRange: false, unit: '%' }
    }
  }

  if (!hit && /^Legacy of [a-z]+(?:\(\.\.\.\)|\(…\))$/i.test(cleanedText)) {
    const template = cleanedText.split('(')[0]
    const entries = index.exact.get(normalizeSkeletonKey(template))?.filter(e =>
      e.suffix.startsWith('stat_264262054|') && e.template.toLowerCase() === template.toLowerCase())
    if (entries?.length === 1) return { entries, isRange: false, unit: '' }
  }
  // PoB2 ModCharm/ModFlask: FlaskIncreasedMaxCharges. Not charges gained or spent.
  if (!hit && (itemClassLower === 'charms' || itemClassLower.includes('flask')) &&
    active.skeleton === '#% increased charges') {
    const entries = index.exact.get('#% increased maximum charges')?.filter(e =>
      e.suffix === 'stat_1366840608' && e.mask.includes('e'))
    if (entries?.length) return { entries, rolled: active.numbers[0], isRange: false, unit: '%' }
  }

  const tryPolarity = (extracted: typeof active) => {
    // Handle `reduced` <-> `increased` and `less` <-> `more` polarity variants bidirectionally.
    const toPositive = extracted.skeleton
      .replace(/^#% reduced attack damage against rare or unique$/, '#% reduced attack damage against rare or unique enemies')
      .replace(/\breduced\b/g, 'increased')
      .replace(/\bless\b/g, 'more')
      .replace(/\bslower\b/g, 'faster')
      .replace(/^lose # (mana|life) when you block$/, '# $1 gained when you block')
    if (toPositive !== extracted.skeleton) {
      const m = matchEntriesForSkeleton(index, toPositive, extracted.numbers, itemClassLower, observedPool)
      if (m) return m
    }
    const toNegative = extracted.skeleton
      .replace(/\bincreased\b/g, 'reduced')
      .replace(/\bmore\b/g, 'less')
    if (toNegative !== extracted.skeleton) {
      return matchEntriesForSkeleton(index, toNegative, extracted.numbers, itemClassLower, observedPool)
    }
    return undefined
  }

  if (!hit) {
    const polar = tryPolarity(active)
    if (polar) {
      hit = polar
      negated = true
    }
  }
  if (!hit && /\b(?:an|a)\s+additional\b/i.test(cleanedText)) {
    // PoE2 copies singular count 1 as "an additional ..." for `# additional` templates.
    const alt = extractNumbersAndSkeleton(cleanedText.replace(/\b(?:an|a)\s+additional\b/gi, '1 additional'))
    const altHit = matchEntriesForSkeleton(index, alt.skeleton, alt.numbers, itemClassLower, observedPool)
    if (altHit) {
      active = alt
      hit = altHit
    } else {
      const altPolar = tryPolarity(alt)
      if (altPolar) {
        active = alt
        hit = altPolar
        negated = true
      }
    }
  }
  if (!hit && /^#% (?:increased|reduced) spirit reservation efficiency$/.test(active.skeleton)) {
    const expanded = { ...active, skeleton: active.skeleton + ' of skills' }
    hit = matchEntriesForSkeleton(index, expanded.skeleton, expanded.numbers, itemClassLower, observedPool)
    if (!hit) {
      hit = tryPolarity(expanded)
      negated = Boolean(hit)
    }
  }
  if (!hit && (itemClassLower === 'waystones' || itemClassLower.includes('tablet'))) {
    const waystoneAliases = [
      cleanedText.replace(/^(\d+)% increased Quantity of Tablets found$/i, '$1% increased Tablets found in Area'),
      cleanedText.replace(/^Remnants in your Maps have /i, 'Remnants have '),
      cleanedText.replace(/^Expedition encounters in your Maps contain (\d+ additional Chest Markers?)$/i, 'Area contains $1'),
      cleanedText.replace(/^Breaches in your Maps /gim, 'Breaches '),
      cleanedText.replace(/^Your Maps contain an additional Rare Chest$/i, 'Map contains an additional Rare Chest'),
      cleanedText.replace(/^Your Maps are inhabited by /i, 'Map is inhabited by '),
      cleanedText.replace(/^(Rare|Unique) Monsters in your Maps have /i, '$1 Monsters have '),
      cleanedText.replace(/^(\d+% (?:increased|reduced)) Effectiveness of Monsters in your Maps$/i, 'Monsters have $1 Effectiveness'),
      cleanedText.replace(/^Breach Hives have /i, 'Breach Hives in Map have '),
      cleanedText.replace(/^Unstable Breaches (spawn|take) /i, 'Unstable Breaches in Map $1 '),
      cleanedText.replace(/^Ritual Altars allow rerolling /i, 'Ritual Altars in Map allow rerolling '),
      cleanedText.replace(/\bin this area\b/gi, 'in Map'),
      cleanedText.replace(/\bin your maps?\b/gi, 'in Map'),
      cleanedText.replace(/\bin your maps?\b/gi, 'in Area'),
      cleanedText.replace(/^Area has (\d+(?:\.\d+)?% increased Pack Size)$/i, '$1 in Map'),
      cleanedText.replace(/^Players are (\d+(?:\.\d+)?% Delirious)$/i, 'Players in Area are $1'),
    ]
    for (const aliasText of waystoneAliases) {
      if (aliasText === cleanedText) continue
      const alias = extractNumbersAndSkeleton(aliasText)
      const direct = matchEntriesForSkeleton(index, alias.skeleton, alias.numbers, itemClassLower, observedPool)
      const aliasHit = direct ?? tryPolarity(alias)
      if (aliasHit) {
        negated = !direct
        active = alias
        hit = aliasHit
        break
      }
    }
  }
  // Only use a reference phrase if today's dictionary still agrees on
  // the full Trade template and ID. Origin masks come from that dictionary.
  if (!hit && Object.hasOwn(fixedPhrases, cleanedText)) {
    const [suffix, template, value, codes] = fixedPhrases[cleanedText as keyof typeof fixedPhrases]
    if (typeof template === 'string' && typeof value === 'number') {
      if (codes && (codes === 's' ? itemClassLower !== 'relics'
        : !observedPool || !String(codes).includes(observedPool))) return undefined
      const entries = index.exact.get(normalizeSkeletonKey(template))?.filter(e =>
        e.suffix === suffix && e.template === template && !e.local &&
        (codes ? [...e.mask].sort().join('') === codes : e.mask.includes('e')))
      if (entries?.length) {
        return { entries, rolled: value, isRange: false, unit: template.includes('#%') ? '%' : '' }
      }
    }
  }
  if (!hit?.entries.length) return lookupVariant(cleanedText, itemClassLower, index, observedPool)

  const preferLocal = isLocalRollForClass(hit.entries[0].template, itemClassLower, 0)
  const localMatches = hit.entries.filter(e => e.local === 1)
  const globalMatches = hit.entries.filter(e => e.local === 0)
  const chosen = preferLocal && localMatches.length ? localMatches : globalMatches.length ? globalMatches : localMatches

  const effectiveIsRange = active.isRange || /# to #/i.test(chosen[0].template)
  const nums = hit.rolledNumbers
  let rolled: number | undefined
  if (effectiveIsRange && nums.length >= 2) {
    rolled = Math.round(((nums[0] + nums[1]) / 2) * 10) / 10
  } else if (nums.length >= 1) {
    rolled = nums.length === 1 ? nums[0] : Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
  }
  if (negated && rolled !== undefined) rolled = -rolled

  const unit: '%' | '' = active.skeleton.includes('#%') || /\bpercentage points\b/i.test(active.skeleton) ? '%' : ''
  const presenceOnly = rolled === undefined && chosen.every(e => presenceTemplates.has(e.suffix + ':' + e.template))
  return { entries: chosen, rolled, isRange: effectiveIsRange, unit, negated, presenceOnly }
}

// Resolve listing wording through the same dictionary used to submit the search.
// A shared hash elsewhere on the item is insufficient to identify a particular line.
export function listingStatIdentity(line: string, itemClass: string, pool: TradeStatPool) {
  const code = Object.keys(CODE_TO_POOL).find(key => CODE_TO_POOL[key] === pool)
  if (!code) return
  const hit = lookupLineEntries(cleanCopiedModText(line), itemClass.toLowerCase(), code)
  const entries = hit?.entries.filter(e => e.mask.includes(code))
  if (entries?.length === 1) return { id: pool + '.' + entries[0].suffix, rolled: hit?.rolled }
}

/**
 * Resolve every modifier on a copied PoE2 item against the official GGG Trade2 stat dictionary,
 * plus high-value pseudo totals (Elemental Res, Total Attributes, Total Life).
 */
export function matchItemModifiers(item: Item): MatchedTradeStat[] {
  const results: MatchedTradeStat[] = []
  const byKey = new Map<string, MatchedTradeStat>()
  const itemClassLower = item.itemClass.toLowerCase()
  const isRelic = itemClassLower === 'relics'
  const sourceCounts = new Map<string, number>()
  const groups = item.modifierGroups.length ? item.modifierGroups
    : item.modifiers.map(raw => ({ kind: 'explicit', lines: [raw] }))
  const modifierLines = groups.flatMap(group => group.lines)
  const gearSources = new Map<string, number>()
  const nonCraftedSources = new Set<string>()
  for (const group of groups) {
    for (const raw of group.lines) {
      for (const stat of additiveModifierStats(cleanCopiedModText(raw))) {
        sourceCounts.set(stat, (sourceCounts.get(stat) ?? 0) + 1)
        if (group.kind === 'rune' || group.kind === 'socketed') continue
        gearSources.set(stat, (gearSources.get(stat) ?? 0) + 1)
        if (group.kind !== 'crafted') nonCraftedSources.add(stat)
      }
    }
  }

  const addResult = (stat: MatchedTradeStat) => {
    const existing = byKey.get(stat.key)
    if (existing) {
      existing.originObserved = existing.originObserved && stat.originObserved
      if (existing.rolled !== undefined && stat.rolled !== undefined) {
        existing.rolled = Math.round((existing.rolled + stat.rolled) * 10) / 10
        const baseRaw = existing.rawText.split(' + ')[0]
        const prefixPlus = existing.rolled > 0 && /^\+/.test(baseRaw) ? '+' : ''
        const cleanBase = existing.label.replace(/\s*\((?:\+combined|combined)[^)]*\)$/i, '')
        const hasPolarity = /\b(reduced|increased|less|more)\b/i.test(cleanBase)
        let updatedRoll: string
        if (/^[+-]?\d+(?:\.\d+)?%?/.test(cleanBase) && hasPolarity) {
          const polarityWord = existing.rolled < 0
            ? (/\b(less|more)\b/i.test(cleanBase) ? 'less' : 'reduced')
            : (/\b(less|more)\b/i.test(cleanBase) ? 'more' : 'increased')
          updatedRoll = cleanBase
            .replace(/^[+-]?\d+(?:\.\d+)?%?/, `${Math.abs(existing.rolled)}${existing.unit}`)
            .replace(/\b(reduced|increased|less|more)\b/i, polarityWord)
        } else if (/^[+-]?\d+(?:\.\d+)?%?/.test(cleanBase)) {
          updatedRoll = cleanBase.replace(/^[+-]?\d+(?:\.\d+)?%?/, `${prefixPlus}${existing.rolled}${existing.unit}`)
        } else {
          updatedRoll = `${cleanBase} (${prefixPlus}${existing.rolled}${existing.unit} combined)`
        }
        existing.label = updatedRoll.includes('combined') ? updatedRoll : `${updatedRoll} (combined)`
        existing.rawText = `${existing.rawText} + ${stat.rawText}`
        existing.tier = undefined
        existing.modName = undefined
        if (existing.tierRange && stat.tierRange) {
          existing.tierRange = [
            Math.round((existing.tierRange[0] + stat.tierRange[0]) * 10) / 10,
            Math.round((existing.tierRange[1] + stat.tierRange[1]) * 10) / 10,
          ]
        } else {
          existing.tierRange = undefined
        }
        existing.statCategory = classifyStatCategory(existing.rawText, existing.rolled, existing.unit, existing.isPseudo, existing.isDamageRange)
      }
      return
    }
    byKey.set(stat.key, stat)
    results.push(stat)
  }

  const addTotal = (key: string, id: string, label: string, rolled: number, unit: '%' | '', priority: number, subtotal = false) => {
    if (!VERIFIED_PSEUDO_IDS.has(id)) return
    const ids = [id]
    addResult({
      key, ids, exactIds: [], comparableIds: ids, matchMode: 'effect', comparableSupported: false,
      pool: 'pseudo', label, rawText: `${rolled}${unit} ${label}`, rolled, unit, priority,
      isPseudo: true, isLocal: false, isDamageRange: false,
      ...(subtotal ? { conditional: true, limitationNote: 'Subtotal excludes other conditional or unverified sources' } : {}),
      statCategory: key.startsWith('pseudo:empty-') ? 'discrete' : classifyStatCategory(label, rolled, unit, true, false),
    })
  }

  // Aggregate rows use copied totals, independently of their individual modifier rows.
  if (item.rarity !== 'Unique' && !item.flags.includes('Unidentified')) {
    // EE2 v1.0.104 enables the verified affix-count pseudo on eight-mod
    // Waystones. An advanced affix header, not a printed modifier line,
    // is evidence of one counted affix.
    if (item.rarity === 'Rare' && item.itemClass.toLowerCase() === 'waystones') {
      const affixes = new Set(item.modifierGroups.flatMap(group =>
        group.affix && group.name && (group.kind === 'explicit' || group.kind === 'fractured' || group.kind === 'desecrated')
          ? [JSON.stringify([group.affix, group.name])] : []))
      if (affixes.size === 8 || affixes.size === 9) {
        addTotal('pseudo:map-affix-count', 'pseudo.pseudo_number_of_affix_mods', 'Waystone Modifiers', affixes.size, '', 100)
      }
    }
    const known = (stat: string) => item.uncertainStats.has(stat) ? 0 : item.stats[stat] ?? 0
    const chaosRes = known('Chaos Resistance')
    // Match the reference comparison even for one small positive elemental roll.
    // A removable rune alone shouldn't constrain a gear search automatically.
    const elementalTotal = item.totalElementalResistance ?? 0
    if (elementalTotal > 0 && ELEMENTS.some(el => gearSources.has(el + ' Resistance'))) {
      addTotal('pseudo:ele-res', 'pseudo.pseudo_total_elemental_resistance', 'Total Elemental Resistance', elementalTotal, '%', 91)
      const floor = Math.min(...ELEMENTS.map(el => known(el + ' Resistance')))
      if (floor > 0) addTotal('pseudo:all-ele-floor', 'pseudo.pseudo_total_all_elemental_resistances', 'Minimum of Fire, Cold and Lightning Resistances', floor, '%', 84)
    }
    if (chaosRes > 0 && item.totalElementalResistance && item.totalElementalResistance > 0) {
      addTotal('pseudo:total-res', 'pseudo.pseudo_total_resistance', 'Total All Resistance (incl. Chaos)', item.totalElementalResistance + chaosRes, '%', 83)
    }

    const attributes = ['Strength', 'Dexterity', 'Intelligence']
    const attrRolls = attributes.map(known)
    const totalAttr = attrRolls.reduce((sum, roll) => sum + roll, 0)
    if (attrRolls.filter(v => v > 0).length >= 2 && totalAttr >= 24 && attributes.every(stat => !item.uncertainStats.has(stat))) {
      addTotal('pseudo:attributes', 'pseudo.pseudo_total_attributes', 'Total Attributes', totalAttr, '', 75)
    }

    // The reference only constructs these pseudos when the flat source is
    // present; Strength or Intelligence alone is not a qualifying affix.
    const flatLife = item.stats['Maximum Life'] ?? 0
    if (flatLife > 0 && !item.uncertainStats.has('Strength')) {
      const subtotal = item.uncertainStats.has('Maximum Life')
      addTotal('pseudo:total-life', 'pseudo.pseudo_total_life',
        subtotal ? 'Max Life Subtotal (incl. Str)' : 'Total Max Life (incl. Str)',
        flatLife + known('Strength') * 2, '', 78, subtotal)
    }
    if (known('Maximum Mana') > 0 && !item.uncertainStats.has('Intelligence')) {
      addTotal('pseudo:total-mana', 'pseudo.pseudo_total_mana', 'Total Max Mana (incl. Int)', known('Maximum Mana') + known('Intelligence') * 2, '', 74)
    }

    for (const total of SINGLE_TOTALS) {
      const count = sourceCounts.get(total.stat) ?? 0
      const singleChaos = total.stat === 'Chaos Resistance' && nonCraftedSources.has(total.stat)
      if ((count >= 2 || singleChaos) && known(total.stat) > 0 &&
        (!(total.stat.endsWith('Resistance') || total.stat === 'Movement Speed') || gearSources.has(total.stat))) {
        addTotal(total.key, total.id, 'Total ' + total.stat, known(total.stat), total.unit, 89)
      }
    }

    const { prefixes, suffixes } = countAffixes(item.modifierGroups)
    if (item.rarity === 'Rare' && (prefixes > 0 || suffixes > 0)) {
      const maxPerSide = /\b(?:jewels?|tablets?)\b/i.test(item.itemClass) ? 2 : 3
      if (prefixes < maxPerSide) {
        addTotal('pseudo:empty-prefix', 'pseudo.pseudo_number_of_empty_prefix_mods', 'Empty Prefix Slots', maxPerSide - prefixes, '', 52)
      }
      if (suffixes < maxPerSide) {
        addTotal('pseudo:empty-suffix', 'pseudo.pseudo_number_of_empty_suffix_mods', 'Empty Suffix Slots', maxPerSide - suffixes, '', 51)
      }
      const totalEmpty = Math.max(0, maxPerSide - prefixes) + Math.max(0, maxPerSide - suffixes)
      if (totalEmpty > 0) {
        addTotal('pseudo:empty-affix', 'pseudo.pseudo_number_of_empty_affix_mods', 'Empty Affix Slots', totalEmpty, '', 50)
      }
    }
  }

  if (!item.flags.includes('Unidentified') && itemClassLower.includes('tablet')) {
    // Copies use either a property or a standalone line. Conflicting counts
    // cannot safely establish the remaining value of a tablet.
    const counts = new Set(modifierLines.map(raw => cleanCopiedModText(raw).match(/^(\d+)\s+uses?\s+remaining$/i)?.[1])
      .filter((n): n is string => n !== undefined).map(Number))
    const property = item.properties['Uses Remaining']
    if (property !== undefined) counts.add(/^\d+$/.test(property) ? Number(property) : NaN)
    const [uses] = counts
    if (counts.size === 1 && Number.isSafeInteger(uses) && uses > 0) {
      addTotal('pseudo:uses-remaining', 'pseudo.pseudo_number_of_uses_remaining', 'Uses Remaining', uses, '', 76)
    }
  }

  const pushMatched = (
    rawOriginal: string,
    rawText: string,
    kind: ModifierKind,
    hit: NonNullable<ReturnType<typeof lookupLineEntries>>,
    meta?: { affix?: 'prefix' | 'suffix'; tier?: number; name?: string },
  ) => {
    const match = resolvePoolAndEntries(hit.entries, kind, isRelic)
    if (!match) return false
    const { poolCode, matching } = match
    const first = matching[0]
    const pool = CODE_TO_POOL[poolCode]
    const exactIds = [...new Set(matching.map(e => `${pool}.${e.suffix}`))]
    const conditional = /\b(?:per(?!\s+second\b)|while|if|when|unless|recently)\b|\bsocket(?:s|ed)?\b/i.test(first.template)
    const pseudoTotal = SINGLE_TOTALS.find(total => total.template === normalizeSkeletonKey(first.template) &&
      !item.uncertainStats.has(total.stat) && sourceCounts.get(total.stat) === 1 && hit.rolled === item.stats[total.stat] &&
      VERIFIED_PSEUDO_IDS.has(total.id))
    const exactOnlyNote = hit.presenceOnly ? 'Checks only for this effect. Verify the amount, duration or count on each listing.'
      : pool === 'rune' ? 'Rune modifier — exact match only'
      : /\bsocket(?:s|ed)?\b/i.test(first.template) ? 'Conditional / socket-dependent — exact match only'
      : !INHERENT_POOL_CODES.includes(poolCode) ? `Trade indexes this in the ${pool} pool`
      : undefined
    const comparableIds = exactOnlyNote ? exactIds : pseudoTotal ? [pseudoTotal.id] : [...new Set(
      [...INHERENT_POOL_CODES].flatMap(code => matching.filter(entry => entry.mask.includes(code))
        .map(entry => `${CODE_TO_POOL[code]}.${entry.suffix}`)),
    )]
    const comparableSupported = comparableIds.some(id => !exactIds.includes(id))
    const matchMode = comparableSupported ? 'effect' : 'exact'
    const isLocal = isLocalRollForClass(first.template, itemClassLower, first.local)
    const key = `${pool}:${exactIds.join(',')}`
    let tierRange = hit.presenceOnly ? undefined : extractTierRange(rawOriginal, hit.isRange)
    if (tierRange && hit.negated && tierRange[0] >= 0) {
      tierRange = [-tierRange[1], -tierRange[0]]
    }
    addResult({
      key,
      ids: comparableSupported ? comparableIds : exactIds,
      exactIds,
      comparableIds,
      matchMode,
      comparableSupported,
      ...(hit.presenceOnly ? { presenceOnly: true } : {}),
      ...(!comparableSupported ? { limitationNote: exactOnlyNote ?? `Trade only indexes this as ${pool}` } : {}),
      pool,
      conditional,
      originObserved: OBSERVED_POOL_CODES[kind] === poolCode,
      label: shortStatLabel(rawText) + (isLocal ? ' (Local)' : ''),
      rawText,
      rolled: hit.rolled,
      unit: hit.unit,
      priority: scoreStatPriority(rawText, pool, isLocal),
      isPseudo: false,
      isLocal,
      isDamageRange: hit.isRange,
      ...(hit.negated ? { negated: true } : {}),
      statCategory: classifyStatCategory(rawText, hit.rolled, hit.unit, false, hit.isRange),
      ...(meta?.affix ? { affix: meta.affix } : {}),
      ...(meta?.tier ? { tier: meta.tier } : {}),
      ...(meta?.name ? { modName: meta.name } : {}),
      ...(tierRange ? { tierRange } : {}),
    })
    return true
  }

  const index = getStatIndex()
  const tryAdjacentMultiline = (groups: Item['modifierGroups'], idx: number) => {
    const first = groups[idx]
    if (first.lines.length !== 1) return undefined
    const cleanedFirst = cleanCopiedModText(first.lines[0])
    if (!cleanedFirst) return undefined
    const firstSkel = extractNumbersAndSkeleton(cleanedFirst).skeleton
    if (!index.multilineFirstLines.has(firstSkel) && !index.multilineFirstLines.has(canonicalizePluralUnits(firstSkel))) {
      return undefined
    }
    const maxSpan = Math.min(4, groups.length - idx)
    for (let span = maxSpan; span >= 2; span--) {
      const slice = groups.slice(idx, idx + span)
      if (slice.some(g => g.lines.length !== 1 || g.kind !== first.kind)) continue
      const cleaned = slice.map(g => cleanCopiedModText(g.lines[0])).filter(Boolean)
      if (cleaned.length !== span) continue
      const joined = cleaned.join('\n')
      const hit = lookupLineEntries(joined, itemClassLower, OBSERVED_POOL_CODES[first.kind])
      if (hit && resolvePoolAndEntries(hit.entries, first.kind, isRelic)) {
        const joinedRaw = slice.map(g => g.lines[0].trim()).filter(Boolean).join('\n')
        return { span, joinedRaw, joined, hit }
      }
    }
    return undefined
  }

  if (item.modifierGroups.length) {
    for (let gIdx = 0; gIdx < item.modifierGroups.length; gIdx++) {
      const group = item.modifierGroups[gIdx]
      const cleanedLines = group.lines.map(cleanCopiedModText).filter(Boolean)
      if (!cleanedLines.length) continue
      if (cleanedLines.length > 1) {
        const joinedRaw = group.lines.map(l => l.trim()).filter(Boolean).join('\n')
        const joined = cleanedLines.join('\n')
        const multi = lookupLineEntries(joined, itemClassLower, OBSERVED_POOL_CODES[group.kind])
        if (multi && pushMatched(joinedRaw, joined, group.kind, multi, group)) continue
      } else {
        const adj = tryAdjacentMultiline(item.modifierGroups, gIdx)
        if (adj && pushMatched(adj.joinedRaw, adj.joined, group.kind, adj.hit, group)) {
          gIdx += adj.span - 1
          continue
        }
      }
      for (let i = 0; i < group.lines.length; i++) {
        const original = group.lines[i]
        const line = cleanCopiedModText(original)
        if (!line || /^\(.*\)$/.test(line) || /^Place into|^Right click|^Note:/i.test(line) || isFlaskOrCharmHeaderLine(line, itemClassLower)) continue
        const single = lookupLineEntries(line, itemClassLower, OBSERVED_POOL_CODES[group.kind])
        if (single) pushMatched(original, line, group.kind, single, group)
      }
    }
  } else {
    for (const raw of item.modifiers) {
      const cleaned = cleanCopiedModText(raw)
      if (!cleaned || /^\(.*\)$/.test(cleaned) || isFlaskOrCharmHeaderLine(cleaned, itemClassLower)) continue
      const single = lookupLineEntries(cleaned, itemClassLower)
      if (single) pushMatched(raw, cleaned, 'unknown', single)
    }
  }

  if (item.rarity !== 'Unique' && !item.flags.includes('Unidentified')) {
    // These are pinned Trade2 global IDs. Local armour ES uses a different ID
    // (stat_4052037485) and never contributes to the global aggregate.
    for (const [key, suffix, id, label, unit] of [
      ['pseudo:total-global-es', 'stat_3489782002', 'pseudo.pseudo_total_energy_shield', 'Total Maximum Energy Shield', ''],
      ['pseudo:increased-global-es', 'stat_2482852589', 'pseudo.pseudo_increased_energy_shield', 'Total Increased Maximum Energy Shield', '%'],
    ] as const) {
      const contributors = results.filter(s => !s.isLocal && !s.conditional && s.rolled !== undefined &&
        s.exactIds.some(exact => exact.endsWith('.' + suffix)))
      const total = contributors.reduce((sum, stat) => sum + (stat.rolled ?? 0), 0)
      if (total > 0) addTotal(key, id, label, total, unit, 55)
    }
  }

  return results.sort((a, b) => b.priority - a.priority)
}

/** Returns cleaned non-reminder modifier lines from an item that did not map to any GGG Trade2 stat. */
export function collectUnmatchedModifiers(item: Item): string[] {
  const itemClassLower = item.itemClass.toLowerCase()
  const index = getStatIndex()
  const hasMatch = (line: string, kind: ModifierKind) => {
    const hit = lookupLineEntries(line, itemClassLower, OBSERVED_POOL_CODES[kind])
    return hit && resolvePoolAndEntries(hit.entries, kind, itemClassLower === 'relics')
  }
  const unmatched: string[] = []
  if (item.modifierGroups.length) {
    for (let gIdx = 0; gIdx < item.modifierGroups.length; gIdx++) {
      const group = item.modifierGroups[gIdx]
      const cleanedLines = group.lines.map(cleanCopiedModText).filter(Boolean)
      if (!cleanedLines.length) continue
      if (cleanedLines.length > 1 && hasMatch(cleanedLines.join('\n'), group.kind)) continue
      if (cleanedLines.length === 1) {
        const firstSkel = extractNumbersAndSkeleton(cleanedLines[0]).skeleton
        if (index.multilineFirstLines.has(firstSkel) || index.multilineFirstLines.has(canonicalizePluralUnits(firstSkel))) {
          const maxSpan = Math.min(4, item.modifierGroups.length - gIdx)
          let matchedSpan = 0
          for (let span = maxSpan; span >= 2; span--) {
            const slice = item.modifierGroups.slice(gIdx, gIdx + span)
            if (slice.some(g => g.lines.length !== 1 || g.kind !== group.kind)) continue
            const joined = slice.map(g => cleanCopiedModText(g.lines[0])).filter(Boolean).join('\n')
            if (hasMatch(joined, group.kind)) {
              matchedSpan = span
              break
            }
          }
          if (matchedSpan > 0) {
            gIdx += matchedSpan - 1
            continue
          }
        }
      }
      for (const line of cleanedLines) {
        if (/^\(.*\)$/.test(line) || /^Place into|^Right click|^Note:/i.test(line) || isFlaskOrCharmHeaderLine(line, itemClassLower)) continue
        if (itemClassLower.includes('tablet') && VERIFIED_PSEUDO_IDS.has('pseudo.pseudo_number_of_uses_remaining') && /^\d+\s+uses?\s+remaining$/i.test(line)) continue
        if (!hasMatch(line, group.kind)) {
          unmatched.push(OBSERVED_POOL_CODES[group.kind] && group.kind !== 'explicit' ? `${line} (${group.kind})` : line)
        }
      }
    }
  } else {
    for (const raw of item.modifiers) {
      const cleaned = cleanCopiedModText(raw)
      if (!cleaned || /^\(.*\)$/.test(cleaned) || isFlaskOrCharmHeaderLine(cleaned, itemClassLower)) continue
      if (itemClassLower.includes('tablet') && VERIFIED_PSEUDO_IDS.has('pseudo.pseudo_number_of_uses_remaining') && /^\d+\s+uses?\s+remaining$/i.test(cleaned)) continue
      if (!hasMatch(cleaned, 'unknown')) unmatched.push(cleaned)
    }
  }
  return unmatched
}
