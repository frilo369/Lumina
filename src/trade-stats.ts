import { additiveModifierStats, type Item } from './items'
import { countAffixes, type ModifierKind } from './modifiers'
import tradeStatsData from './trade-stats-data.json'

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
  pool: TradeStatPool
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
  if (stat.pool === 'pseudo') return 'Total'
  if (stat.matchMode === 'effect') return 'Any origin'
  return 'Exact: ' + (stat.pool[0].toUpperCase() + stat.pool.slice(1))
}

export function coveredByTotal(stat: Pick<MatchedTradeStat, 'isPseudo' | 'rawText'>, keys: ReadonlySet<string>): boolean {
  if (stat.isPseudo) return false
  const contributors = additiveModifierStats(stat.rawText.split(' + ')[0])
  if (contributors.length !== 1) return false
  const [contributor] = contributors
  const total = SINGLE_TOTALS.find(candidate => candidate.stat === contributor)
  return Boolean(total && keys.has(total.key)) ||
    (ELEMENTS.some(element => contributor === element + ' Resistance') && keys.has('pseudo:ele-res')) ||
    (['Strength', 'Dexterity', 'Intelligence'].includes(contributor) && keys.has('pseudo:attributes'))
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

let statIndex: Map<string, IndexedEntry[]> | undefined

function normalizeSkeletonKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/[+-]?#/g, '#')
    .trim()
}

function getStatIndex(): Map<string, IndexedEntry[]> {
  if (statIndex) return statIndex
  const map = new Map<string, IndexedEntry[]>()
  for (const [template, suffix, mask, local] of DATA.stats) {
    const key = normalizeSkeletonKey(template)
    const existing = map.get(key)
    const entry: IndexedEntry = { template, suffix, mask, local }
    if (existing) existing.push(entry)
    else map.set(key, [entry])
  }
  statIndex = map
  return map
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
  return DATA.currencies[clean] ?? EXTRA_CURRENCIES[clean] ?? clean.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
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
  'quarterstaves', 'talismans', 'bows', 'crossbows',
])

const ARMOUR_LOCAL_CLASSES = new Set([
  'helmets', 'body armours', 'body armour', 'gloves', 'boots', 'shields', 'bucklers', 'foci',
])

function cleanCopiedModText(raw: string): string {
  return raw
    .replace(/(\d+(?:\.\d+)?)\s*\([+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\)/g, '$1')
    .replace(/\s+\((?:explicit|implicit|fractured|corrupted|rune|socketed|enchant|crafted|desecrated|sanctified|augmented)\)$/gi, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

export function extractTierRange(raw: string, isRange = false): [number, number] | undefined {
  const re = /\(([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)\)/g
  const ranges: [number, number][] = []
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const a = Number(m[1])
    const b = Number(m[2])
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
  if (/\bto Level of all\b/i.test(rawText)) return 'skill_level'
  if (/movement speed/i.test(rawText)) return 'movement'
  if (isPseudo && /resistance/i.test(rawText)) return 'pseudo_resist'
  if (/resistance/i.test(rawText)) return 'resist'
  if (isDamageRange) return 'added_damage'
  if (rolled !== undefined && !Number.isInteger(rolled)) return 'decimal'
  if (/(?:maximum life|maximum mana|\bspirit\b)/i.test(rawText) && unit === '') return 'flat_life_mana'
  if (/(?:strength|dexterity|intelligence|all attributes|total to attributes)/i.test(rawText) && unit === '') return 'attribute'
  if (unit === '%') return rolled !== undefined && Math.abs(rolled) <= 45 ? 'percent_small' : 'percent_large'
  if (rolled !== undefined && Math.abs(rolled) >= 1 && Math.abs(rolled) <= 4) return 'discrete'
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
  if (/\b(?:Adds|Deals)\s+\d+(?:\.\d+)?\s+to\s+\d+(?:\.\d+)?\b/i.test(cleaned)) {
    isRange = true
  }
  const withPlaceholders = cleaned.replace(/[+-]?\d+(?:\.\d+)?/g, match => {
    const val = Number(match)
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
    return matching.length ? { poolCode: observed, matching } : undefined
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
    .replace(/Level of all (.+?) Skills/i, '+Lv $1 Skills')
    .replace(/Level of all Skills/i, '+Lv All Skills')
    .replace(/Resistance/gi, 'Res')
    .replace(/Movement Speed/i, 'Move Speed')
    .replace(/maximum Energy Shield/i, 'Max ES')
    .replace(/maximum Life/i, 'Max Life')
    .replace(/maximum Mana/i, 'Max Mana')
    .replace(/Critical Hit Chance/i, 'Crit Chance')
    .replace(/Critical Damage Bonus/i, 'Crit Bonus')
    .replace(/Elemental Damage with Attacks/i, 'Ele Dmg Attacks')
    .replace(/Rarity of Items found/i, 'Item Rarity')
    .replace(/Damage as Extra (Fire|Cold|Lightning|Chaos) Damage/i, 'Gain % as Extra $1')
    .replace(/\n/g, ' / ')
}

function scoreStatPriority(text: string, pool: TradeStatPool, isLocal: boolean): number {
  let score = 50
  const lower = text.toLowerCase()
  if (/level of all .*skills|level of all skills/.test(lower)) score = 98
  else if (/movement speed/.test(lower)) score = 95
  else if (/\bspirit\b/.test(lower)) score = 92
  else if (/as extra (fire|cold|lightning|chaos) damage/.test(lower)) score = 90
  else if (/critical hit chance|critical damage bonus/.test(lower)) score = 86
  else if (/chaos res/.test(lower)) score = 84
  else if (/maximum life/.test(lower)) score = 82
  else if (/damage to attacks|spell damage|attack speed|cast speed/.test(lower)) score = 80
  else if (/rarity of items found/.test(lower)) score = 76
  else if (/all attributes|strength|dexterity|intelligence/.test(lower)) score = 72
  else if (/fire res|cold res|lightning res|all elemental res/.test(lower)) score = 70
  else if (/energy shield|armour|evasion/.test(lower)) score = 66
  else if (/maximum mana|mana regeneration/.test(lower)) score = 56
  else if (/accuracy|stun|attribute requirements/.test(lower)) score = 34

  if (pool === 'fractured') score += 8
  else if (pool === 'desecrated') score += 6
  else if (pool === 'enchant') score += 4
  else if (pool === 'implicit') score += 2
  else if (pool === 'rune') score = 20

  if (isLocal) score = Math.min(score, 28)
  return Math.max(5, Math.min(100, score))
}

function isLocalRollForClass(template: string, itemClassLower: string, indexedLocal: number): boolean {
  const t = template.toLowerCase()
  if (WEAPON_LOCAL_CLASSES.has(itemClassLower)) {
    return indexedLocal === 1 ||
      /^(?:#% increased (?:physical damage|attack speed|critical hit chance)|# to accuracy rating|culling strike)$/.test(t) ||
      /^adds # to # (?:physical|fire|cold|lightning|chaos) damage$/.test(t)
  }
  if (ARMOUR_LOCAL_CLASSES.has(itemClassLower)) {
    return indexedLocal === 1 ||
      /^#% increased (?:armour|evasion rating|energy shield|armour and evasion|armour and energy shield|evasion and energy shield|armour, evasion and energy shield|block chance)$/.test(t) ||
      /^# to (?:armour|evasion rating|maximum energy shield)$/.test(t)
  }
  return false
}

function lookupLineEntries(
  cleanedText: string,
  itemClassLower: string,
): {
  entries: IndexedEntry[]
  rolled?: number
  isRange: boolean
  unit: '%' | ''
  negated?: boolean
} | undefined {
  const index = getStatIndex()
  const { skeleton, numbers, isRange } = extractNumbersAndSkeleton(cleanedText)
  let entries = index.get(skeleton)
  let negated = false

  if (!entries) {
    // Handle `reduced` <-> `increased` and `less` <-> `more` polarity variants.
    const flipped = skeleton
      .replace(/\breduced\b/g, 'increased')
      .replace(/\bless\b/g, 'more')
    if (flipped !== skeleton) {
      entries = index.get(flipped)
      if (entries) negated = true
    }
  }
  if (!entries?.length) return undefined

  const preferLocal = isLocalRollForClass(entries[0].template, itemClassLower, 0)
  const localMatches = entries.filter(e => e.local === 1)
  const globalMatches = entries.filter(e => e.local === 0)
  const chosen = preferLocal && localMatches.length ? localMatches : globalMatches.length ? globalMatches : localMatches

  let rolled: number | undefined
  if (isRange && numbers.length >= 2) {
    rolled = Math.round(((numbers[0] + numbers[1]) / 2) * 10) / 10
  } else if (numbers.length >= 1) {
    rolled = numbers.length === 1 ? numbers[0] : Math.round((numbers.reduce((a, b) => a + b, 0) / numbers.length) * 10) / 10
  }
  if (negated && rolled !== undefined) rolled = -rolled

  const unit: '%' | '' = skeleton.includes('#%') || /\bpercentage points\b/i.test(skeleton) ? '%' : ''
  return { entries: chosen, rolled, isRange, unit, negated }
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
  const modifierLines = item.modifierGroups.length ? item.modifierGroups.flatMap(group => group.lines) : item.modifiers
  for (const raw of modifierLines) {
    for (const stat of additiveModifierStats(cleanCopiedModText(raw))) {
      sourceCounts.set(stat, (sourceCounts.get(stat) ?? 0) + 1)
    }
  }

  const addResult = (stat: MatchedTradeStat) => {
    const existing = byKey.get(stat.key)
    if (existing) {
      existing.originObserved = existing.originObserved && stat.originObserved
      if (existing.rolled !== undefined && stat.rolled !== undefined) {
        existing.rolled = Math.round((existing.rolled + stat.rolled) * 10) / 10
        existing.label = `${existing.label.split(' (+')[0]} (+combined ${existing.rolled}${existing.unit})`
        existing.rawText = `${existing.rawText} + ${stat.rawText}`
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

  const addTotal = (key: string, id: string, label: string, rolled: number, unit: '%' | '', priority: number) => {
    if (!VERIFIED_PSEUDO_IDS.has(id)) return
    const ids = [id]
    addResult({
      key, ids, exactIds: [], comparableIds: ids, matchMode: 'effect', comparableSupported: false,
      pool: 'pseudo', label, rawText: `${rolled}${unit} ${label}`, rolled, unit, priority,
      isPseudo: true, isLocal: false, isDamageRange: false,
      statCategory: key.startsWith('pseudo:empty-') ? 'discrete' : classifyStatCategory(label, rolled, unit, true, false),
    })
  }

  // Aggregate rows use copied totals, independently of their individual modifier rows.
  if (item.rarity !== 'Unique' && !item.flags.includes('Unidentified')) {
    const known = (stat: string) => item.uncertainStats.has(stat) ? 0 : item.stats[stat] ?? 0
    const chaosRes = known('Chaos Resistance')
    const eleCount = ELEMENTS.filter(element => known(element + ' Resistance') > 0).length
    if (item.totalElementalResistance && item.totalElementalResistance >= 20 && eleCount >= 2) {
      addTotal('pseudo:ele-res', 'pseudo.pseudo_total_elemental_resistance', 'Total Elemental Resistance', item.totalElementalResistance, '%', 91)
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

    if (known('Strength') > 0) {
      // Trade's pseudo sums flat Life and Strength. Socket-dependent Life uses its own Trade stat.
      addTotal('pseudo:total-life', 'pseudo.pseudo_total_life', 'Total Max Life (incl. Str)', (item.stats['Maximum Life'] ?? 0) + known('Strength') * 2, '', 78)
    }

    for (const total of SINGLE_TOTALS) {
      if ((sourceCounts.get(total.stat) ?? 0) >= 2 && !item.uncertainStats.has(total.stat)) {
        addTotal(total.key, total.id, 'Total ' + total.stat, known(total.stat), total.unit, 89)
      }
    }

    const { prefixes, suffixes } = countAffixes(item.modifierGroups)
    if (item.rarity === 'Rare' && (prefixes > 0 || suffixes > 0)) {
      const maxPerSide = /\bjewels?\b/i.test(item.itemClass) ? 2 : 3
      if (prefixes < maxPerSide) {
        addTotal('pseudo:empty-prefix', 'pseudo.pseudo_number_of_empty_prefix_mods', 'Empty Prefix Slots', maxPerSide - prefixes, '', 52)
      }
      if (suffixes < maxPerSide) {
        addTotal('pseudo:empty-suffix', 'pseudo.pseudo_number_of_empty_suffix_mods', 'Empty Suffix Slots', maxPerSide - suffixes, '', 51)
      }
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
    const conditional = /\b(?:per|while|if|when|unless|recently)\b|\bsocket(?:s|ed)?\b/i.test(first.template)
    const pseudoTotal = SINGLE_TOTALS.find(total => total.template === normalizeSkeletonKey(first.template) &&
      !item.uncertainStats.has(total.stat) && sourceCounts.get(total.stat) === 1 && hit.rolled === item.stats[total.stat] &&
      VERIFIED_PSEUDO_IDS.has(total.id))
    const exactOnlyNote = pool === 'rune' ? 'Rune modifier — exact match only'
      : conditional ? 'Conditional / socket-dependent — exact match only'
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
    let tierRange = extractTierRange(rawOriginal, hit.isRange)
    if (tierRange && hit.negated) {
      tierRange = [-tierRange[1], -tierRange[0]]
    }
    addResult({
      key,
      ids: comparableSupported ? comparableIds : exactIds,
      exactIds,
      comparableIds,
      matchMode,
      comparableSupported,
      ...(!comparableSupported ? { limitationNote: exactOnlyNote ?? `Trade only indexes this as ${pool}` } : {}),
      pool,
      originObserved: OBSERVED_POOL_CODES[kind] === poolCode,
      label: shortStatLabel(rawText) + (isLocal ? ' (Local)' : ''),
      rawText,
      rolled: hit.rolled,
      unit: hit.unit,
      priority: scoreStatPriority(rawText, pool, isLocal),
      isPseudo: false,
      isLocal,
      isDamageRange: hit.isRange,
      statCategory: classifyStatCategory(rawText, hit.rolled, hit.unit, false, hit.isRange),
      ...(meta?.affix ? { affix: meta.affix } : {}),
      ...(meta?.tier ? { tier: meta.tier } : {}),
      ...(meta?.name ? { modName: meta.name } : {}),
      ...(tierRange ? { tierRange } : {}),
    })
    return true
  }

  if (item.modifierGroups.length) {
    for (const group of item.modifierGroups) {
      const cleanedLines = group.lines.map(cleanCopiedModText).filter(Boolean)
      if (!cleanedLines.length) continue
      if (cleanedLines.length > 1) {
        const joinedRaw = group.lines.map(l => l.trim()).filter(Boolean).join('\n')
        const joined = cleanedLines.join('\n')
        const multi = lookupLineEntries(joined, itemClassLower)
        if (multi && pushMatched(joinedRaw, joined, group.kind, multi, group)) continue
      }
      for (let i = 0; i < group.lines.length; i++) {
        const original = group.lines[i]
        const line = cleanCopiedModText(original)
        if (!line || /^\(.*\)$/.test(line) || /^Place into|^Right click|^Note:/i.test(line)) continue
        const single = lookupLineEntries(line, itemClassLower)
        if (single) pushMatched(original, line, group.kind, single, group)
      }
    }
  } else {
    for (const raw of item.modifiers) {
      const cleaned = cleanCopiedModText(raw)
      if (!cleaned || /^\(.*\)$/.test(cleaned)) continue
      const single = lookupLineEntries(cleaned, itemClassLower)
      if (single) pushMatched(raw, cleaned, 'unknown', single)
    }
  }

  return results.sort((a, b) => b.priority - a.priority)
}

/** Returns cleaned non-reminder modifier lines from an item that did not map to any GGG Trade2 stat. */
export function collectUnmatchedModifiers(item: Item): string[] {
  const itemClassLower = item.itemClass.toLowerCase()
  const hasMatch = (line: string, kind: ModifierKind) => {
    const hit = lookupLineEntries(line, itemClassLower)
    return hit && resolvePoolAndEntries(hit.entries, kind, itemClassLower === 'relics')
  }
  const unmatched: string[] = []
  if (item.modifierGroups.length) {
    for (const group of item.modifierGroups) {
      const cleanedLines = group.lines.map(cleanCopiedModText).filter(Boolean)
      if (!cleanedLines.length) continue
      if (cleanedLines.length > 1 && hasMatch(cleanedLines.join('\n'), group.kind)) continue
      for (const line of cleanedLines) {
        if (/^\(.*\)$/.test(line) || /^Place into|^Right click|^Note:/i.test(line)) continue
        if (!hasMatch(line, group.kind)) {
          unmatched.push(OBSERVED_POOL_CODES[group.kind] && group.kind !== 'explicit' ? `${line} (${group.kind})` : line)
        }
      }
    }
  } else {
    for (const raw of item.modifiers) {
      const cleaned = cleanCopiedModText(raw)
      if (!cleaned || /^\(.*\)$/.test(cleaned)) continue
      if (!hasMatch(cleaned, 'unknown')) unmatched.push(cleaned)
    }
  }
  return unmatched
}
