import type {
  AnointEntry, CraftAffix, CraftResult, CraftSeries, CraftSpec, ItemBases, ItemInfo, ItemRunesResult,
  PlannerItem, PlannerPreview, PlannerReport, RankedAnointRow, RankedAnointsResult, UniqueEntry,
} from './api'
import type { EconomySnapshot } from '../intelligence'
import type { MarketHistory } from '../market'
import { lookupCurrencyValuation } from '../market-valuation'
import { resistCap } from '../pob-diagnostics'

export type StashFilter = 'all' | 'equipped' | 'unused' | 'fits'
export type StashSort = 'slot' | 'name' | 'rarity' | 'type'
export type ItemsPanel = 'inspect' | 'paste' | 'craft' | 'unique'
export type UniqueCategoryFilter = 'all' | 'slot' | 'weapon' | 'offhand' | 'armour' | 'jewellery' | 'flask' | 'jewel'
export type CraftModTag = 'all' | 'life' | 'es' | 'res' | 'damage' | 'crit' | 'speed' | 'attr' | 'spirit'

export const CRAFT_MOD_TAGS: [CraftModTag, string][] = [
  ['all', 'All'],
  ['life', 'Life'],
  ['es', 'ES/Def'],
  ['res', 'Res'],
  ['damage', 'Dmg'],
  ['crit', 'Crit'],
  ['speed', 'Speed'],
  ['attr', 'Attr'],
  ['spirit', 'Spirit'],
]

/** Items tab state kept across renders. */
export const itemsState = {
  view: 'doll' as 'doll' | 'list',
  stash: 'all' as StashFilter,
  sort: 'slot' as StashSort,
  query: '',
  /** Item shown in the inspector; 0 for none. */
  selected: 0,
  /** Compact-width active pane switcher ('gear' | 'side' | 'all'). */
  narrowPane: 'all' as 'gear' | 'side' | 'all',
  panel: 'inspect' as ItemsPanel,
  /** Paste box text, target slot, and the item being edited (0 adds a new item). */
  paste: '',
  pasteSlot: '',
  editing: 0,
  /** Slot chosen for a swap preview or an equip from the inspector. */
  slot: '',
  uniqueQuery: '',
  uniqueCategory: 'all' as UniqueCategoryFilter,
  anointQuery: '',
  anointMetric: 'FullDPS' as 'FullDPS' | 'TotalEHP',
  anointOpen: false,
}

/** Session answers cached per report, so a render never asks PoB2 twice for the same thing. */
export const itemsCache = {
  info: undefined as { report: PlannerReport; id: number; info?: ItemInfo; failed?: boolean } | undefined,
  runes: undefined as { report: PlannerReport; id: number; data?: ItemRunesResult; failed?: boolean } | undefined,
  swap: undefined as { report: PlannerReport; id: number; slot: string; kind?: 'swap' | 'impact'; preview?: PlannerPreview; failed?: string } | undefined,
  draftSwap: undefined as { report: PlannerReport; key: string; slot: string; title: string; preview?: PlannerPreview; failed?: string } | undefined,
  bases: undefined as ItemBases | undefined,
  uniques: undefined as UniqueEntry[] | undefined,
  anoints: undefined as AnointEntry[] | undefined,
  anointRank: undefined as { report: PlannerReport; metric: 'FullDPS' | 'TotalEHP'; result?: RankedAnointsResult; failed?: boolean } | undefined,
  /** Unique chosen in the browser, with its PoB2 text. */
  unique: undefined as { id: string; name: string; text: string } | undefined,
}

/** Crafting editor state; `result` is PoB2's answer for the current spec. */
export const craftState = {
  type: '',
  spec: {
    base: '', rarity: 'RARE', name: 'New Item', ilvl: 82, quality: 20, corrupted: false, catalyst: 0, catalyst_quality: 20,
    prefixes: [], suffixes: [],
  } as CraftSpec,
  result: undefined as CraftResult | undefined,
  moreOpen: false,
  modQuery: '',
  modTag: 'all' as CraftModTag,
  sourceName: '',
  unmatched: [] as string[],
  /** Serial of the newest craft request, so a slow answer never replaces a newer one. */
  serial: 0,
  pending: false,
  error: '',
}

const rarityOrder: Record<string, number> = { UNIQUE: 0, RELIC: 0, RARE: 1, MAGIC: 2, NORMAL: 3 }

/** Paper-doll core slots, tray slots (flasks & charms), and PoB2 slot order. */
export const dollSlots = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
export const dollTraySlots = ['Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3']
export const dollStageSlots = [...dollSlots, 'Ring 3', ...dollTraySlots]

export function stripWeaponSetSlotSuffix(slot: string) {
  return slot.replace(/ (?:Swap|Set 3)$/, '')
}

export function slotRank(slot: string) {
  const index = dollSlots.indexOf(stripWeaponSetSlotSuffix(slot))
  if (index >= 0) return index
  if (/^Flask/.test(slot)) return 20 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^Charm/.test(slot)) return 30 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^(Arm|Leg)/.test(slot)) return 40 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^Jewel/.test(slot)) return 100
  return 90
}

/** Stash rows after the equipped filter, search and sort. */
export function stashRows(items: PlannerItem[], filter: StashFilter, sort: StashSort, query: string, targetSlot = '') {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter(item => {
    if (filter === 'equipped' && !item.slots.length) return false
    if (filter === 'unused' && (item.slots.length || item.other_sets)) return false
    if (filter === 'fits' && targetSlot && !fitsSlot(item, targetSlot)) return false
    const haystack = (item.name + ' ' + item.base + ' ' + item.type).toLowerCase()
    return tokens.every(token => haystack.includes(token))
  })
  const byName = (a: PlannerItem, b: PlannerItem) => a.name.localeCompare(b.name) || a.id - b.id
  const sorters: Record<StashSort, (a: PlannerItem, b: PlannerItem) => number> = {
    slot: (a, b) => (a.slots.length ? slotRank(a.slots[0]) : 999) - (b.slots.length ? slotRank(b.slots[0]) : 999) || byName(a, b),
    name: byName,
    rarity: (a, b) => (rarityOrder[a.rarity] ?? 4) - (rarityOrder[b.rarity] ?? 4) || byName(a, b),
    type: (a, b) => a.type.localeCompare(b.type) || byName(a, b),
  }
  return shown.sort(sorters[sort])
}

/** Other items in the build's pool that can be swapped into a given slot. */
export function poolAlternativesForSlot(report: PlannerReport, slot: string, excludeId?: number) {
  if (!slot) return []
  return report.items
    .filter(item => item.id !== excludeId && !item.slots.includes(slot) && fitsSlot(item, slot))
    .sort((a, b) => {
      const aUnused = a.slots.length === 0 ? 0 : 1
      const bUnused = b.slots.length === 0 ? 0 : 1
      if (aUnused !== bUnused) return aUnused - bUnused
      const aCraft = a.crafted ? 0 : 1
      const bCraft = b.crafted ? 0 : 1
      if (aCraft !== bCraft) return aCraft - bCraft
      return b.id - a.id
    })
}

/** Finds the best fitting slot on the active build for an item type. */
export function firstFittingSlot(report: PlannerReport, itemType: string, preferredSlots: string[] = []): string {
  const probe = { type: itemType }
  for (const cand of preferredSlots) {
    if (cand && fitsSlot(probe, cand) && report.item_slots.some(s => s.name === cand)) return cand
  }
  return report.item_slots.find(s => fitsSlot(probe, s.name))?.name ?? ''
}

const weaponTypes = new Set(['Bow', 'Crossbow', 'Claw', 'Dagger', 'Flail', 'One Hand Axe', 'One Hand Mace', 'One Hand Sword', 'Two Hand Axe',
  'Two Hand Mace', 'Two Hand Sword', 'Sceptre', 'Spear', 'Staff', 'Talisman', 'Wand', 'Fishing Rod'])
const offhandTypes = new Set(['Shield', 'Buckler', 'Quiver', 'Focus'])

/** Picks the best initial item to display when opening Gear so the Inspector starts populated. */
export function defaultSelectedItemId(report: PlannerReport): number {
  const bySlot = new Map(report.item_slots.map(s => [s.name, s.item]))
  for (const name of dollStageSlots) {
    const slotName = (name === 'Weapon 1' || name === 'Weapon 2')
      ? (report.weapon_set === 2 ? name + ' Swap' : report.weapon_set === 3 ? name + ' Set 3' : name)
      : name
    const id = bySlot.get(slotName) ?? bySlot.get(name)
    if (id) return id
  }
  const jewel = report.jewels.find(j => j.item)?.item
  return jewel ?? report.items[0]?.id ?? 0
}

/** Summarizes equipped gear coverage, resistance caps, and attribute shortfalls for the active build. */
export function summarizeGearReadiness(report: PlannerReport) {
  const stageSet = new Set(dollStageSlots)
  const coreSlots = report.item_slots.filter(row => stageSet.has(stripWeaponSetSlotSuffix(row.name)))
  const emptyCoreSlots = coreSlots.filter(row => !row.item).map(row => row.name)
  const totalCore = coreSlots.length
  const equippedCore = totalCore - emptyCoreSlots.length

  const resists = ([
    ['FireResist', 'Fire'],
    ['ColdResist', 'Cold'],
    ['LightningResist', 'Light'],
    ['ChaosResist', 'Chaos'],
  ] as const).map(([key, label]) => {
    const raw = report.stats[key]
    const known = Number.isFinite(raw)
    const value = known ? Math.round(raw) : undefined
    const cap = Math.round(resistCap(k => report.stats[k] ?? report.calculations?.[k], key.replace(/Resist$/, '')))
    const overRaw = report.stats[key + 'OverCap'] ?? report.calculations?.[key + 'OverCap']
    const over = Number.isFinite(overRaw) ? Math.round(overRaw) : value !== undefined ? Math.max(0, value - cap) : 0
    const status: 'capped' | 'close' | 'low' | 'unknown' = value === undefined
      ? 'unknown'
      : key === 'ChaosResist'
        ? (value >= cap ? 'capped' : value >= 0 ? 'close' : 'low')
        : (value >= cap ? 'capped' : value >= cap - 15 ? 'close' : 'low')
    return { key, label, value, cap, over, status, known }
  })

  const unknownAttrs: string[] = []
  const attrShortfalls = ([
    ['Str', 'Str'],
    ['Dex', 'Dex'],
    ['Int', 'Int'],
  ] as const).flatMap(([key, label]) => {
    const rawReq = report.stats['Req' + key]
    if (!Number.isFinite(rawReq) || rawReq <= 0) return []
    const need = Math.round(rawReq)
    const rawHave = report.stats[key]
    if (!Number.isFinite(rawHave)) {
      unknownAttrs.push(label)
      return []
    }
    const have = Math.floor(rawHave)
    return need > have ? [{ key, label, have, need, missing: need - have }] : []
  })

  return { equippedCore, totalCore, emptyCoreSlots, resists, attrShortfalls, unknownAttrs }
}

/** Counts inferred explicit Prefixes and Suffixes vs PoE2 limits for Magic/Rare items. */
export function affixCounts(info: Pick<ItemInfo, 'rarity' | 'lines'> | undefined) {
  if (!info) return undefined
  const rarity = info.rarity.toUpperCase()
  const maxPrefix = rarity === 'MAGIC' ? 1 : rarity === 'RARE' ? 3 : 0
  const maxSuffix = maxPrefix
  if (!maxPrefix) return undefined
  let p = 0
  let s = 0
  for (const line of info.lines) {
    if (line.kind !== 'explicit' || !line.tier) continue
    if (line.tier.type === 'P') p++
    else if (line.tier.type === 'S') s++
  }
  const prefixes = Math.min(maxPrefix, p)
  const suffixes = Math.min(maxSuffix, s)
  return {
    prefixes,
    suffixes,
    maxPrefix,
    maxSuffix,
    openPrefix: Math.max(0, maxPrefix - prefixes),
    openSuffix: Math.max(0, maxSuffix - suffixes),
  }
}

/** Maps a paper-doll slot name to the best matching PoB2 craft item type. */
export function defaultCraftTypeForSlot(slot: string, types: ItemBases['types']): string {
  const clean = stripWeaponSetSlotSuffix(slot).trim()
  const find = (re: RegExp) => types.find(t => re.test(t.type))?.type
  if (clean === 'Weapon 1') return find(/^Bow$/i) ?? find(new RegExp([...weaponTypes].join('|'), 'i')) ?? types[0]?.type ?? ''
  if (clean === 'Weapon 2') return find(/^Quiver$/i) ?? find(/^Shield$/i) ?? find(/^Focus$/i) ?? find(/^Buckler$/i) ?? types[0]?.type ?? ''
  if (/^Ring /.test(clean)) return find(/^Ring$/i) ?? types[0]?.type ?? ''
  if (/^Flask /.test(clean)) return find(/^Flask$/i) ?? types[0]?.type ?? ''
  if (/^Charm /.test(clean)) return find(/^Charm$/i) ?? find(/^Flask$/i) ?? types[0]?.type ?? ''
  if (/^Jewel /.test(clean)) return find(/^Jewel$/i) ?? types[0]?.type ?? ''
  return find(new RegExp('^' + clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')) ?? types[0]?.type ?? ''
}

function uniqueBaseType(rawType: string) {
  const prefixes = [
    'Body Armour', 'One Hand Axe', 'Two Hand Axe', 'One Hand Mace', 'Two Hand Mace',
    'One Hand Sword', 'Two Hand Sword', 'Helmet', 'Gloves', 'Boots', 'Amulet', 'Ring',
    'Belt', 'Shield', 'Buckler', 'Quiver', 'Focus', 'Bow', 'Crossbow', 'Wand', 'Sceptre',
    'Staff', 'Spear', 'Flail', 'Dagger', 'Claw', 'Talisman', 'Flask', 'Charm', 'Jewel',
  ]
  for (const prefix of prefixes) {
    if (rawType === prefix || rawType.startsWith(prefix + ' ')) {
      return { type: prefix, sub: rawType.slice(prefix.length).trim() || undefined }
    }
  }
  return { type: rawType, sub: undefined }
}

export function uniqueCategoryForType(rawType: string): UniqueCategoryFilter {
  const { type, sub } = uniqueBaseType(rawType)
  if (sub === 'Charm' || type === 'Flask' || type === 'Charm') return 'flask'
  if (type === 'Jewel') return 'jewel'
  if (offhandTypes.has(type)) return 'offhand'
  if (weaponTypes.has(type)) return 'weapon'
  if (type === 'Helmet' || type === 'Body Armour' || type === 'Gloves' || type === 'Boots') return 'armour'
  if (type === 'Amulet' || type === 'Ring' || type === 'Belt') return 'jewellery'
  return 'all'
}

/** Whether an item could go in a slot; PoB2 makes the final check when it is equipped. */
export function fitsSlot(item: Pick<PlannerItem, 'type' | 'sub'>, slot: string) {
  const base = stripWeaponSetSlotSuffix(slot)
  if (/^Jewel /.test(base)) return item.type === 'Jewel' && item.sub !== 'Charm'
  if (/^Charm /.test(base)) return item.type === 'Charm' || item.sub === 'Charm'
  if (/^Flask /.test(base)) return item.type === 'Flask'
  if (/^Ring /.test(base)) return item.type === 'Ring'
  if (/^Arm /.test(base)) return item.sub === 'Transcendent Arm'
  if (/^Leg /.test(base)) return item.sub === 'Transcendent Leg'
  if (base === 'Weapon 1') return weaponTypes.has(item.type)
  if (base === 'Weapon 2') return weaponTypes.has(item.type) || offhandTypes.has(item.type)
  return item.type === base
}

export function rarityTone(rarity: string | undefined) {
  const lower = (rarity ?? '').toLowerCase()
  return lower === 'unique' || lower === 'relic' ? 'unique' : lower === 'rare' || lower === 'magic' ? lower : 'normal'
}

/** "P1" chips: tier 1 is PoB2's highest-level tier of that affix series. */
export function tierLabel(tier: { type: string; tier: number; of: number; approximate?: boolean }) {
  return (tier.approximate ? '≈' : '') + tier.type + tier.tier
}

/** Series offered for one affix slot: groups used by the other slots are left out, as in PoB2. */
export function seriesChoices(result: CraftResult, kind: 'prefixes' | 'suffixes', index: number, spec: CraftSpec) {
  const used = new Set<string>()
  for (const list of ['prefixes', 'suffixes'] as const) {
    spec[list].forEach((affix, at) => {
      if (list === kind && at === index) return
      const group = findTier(result, affix.id)?.group
      if (group) used.add(group)
    })
  }
  return result[kind].filter(series => !series.tiers.some(tier => tier.group && used.has(tier.group)))
}

export function findTier(result: CraftResult, id: string | undefined) {
  if (!id) return undefined
  for (const series of [...result.prefixes, ...result.suffixes]) {
    const tier = series.tiers.find(row => row.id === id)
    if (tier) return { ...tier, series }
  }
  return undefined
}

/** Rolls each numeric range in the tier's PoB2 modifier template. */
export function formatCraftRoll(template: string, range: number) {
  const clamped = Number.isNaN(range) ? 0.5 : Math.min(1, Math.max(0, range))
  const parts: { text: string; rolled?: boolean }[] = []
  const decimals = (value: string) => value.split('.')[1]?.length ?? 0
  let end = 0
  for (const match of template.matchAll(/([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g)) {
    const [token, sign, low, high] = match
    if (match.index > end) parts.push({ text: template.slice(end, match.index) })
    // Interpolate in whole units of the template's precision to avoid drift at decimal midpoints.
    const precision = Math.max(decimals(low), decimals(high))
    const scale = 10 ** precision
    const min = Math.round(Number(low) * scale)
    const max = Math.round(Number(high) * scale)
    const rounded = Math.round(min + clamped * (max - min)) / scale
    const value = rounded === 0 ? 0 : sign === '-' ? -rounded : rounded
    parts.push({ text: (sign === '+' && value > 0 ? '+' : '') + value.toFixed(precision), rolled: true })
    end = match.index + token.length
  }
  if (end < template.length) parts.push({ text: template.slice(end) })
  return { percent: Math.round(clamped * 100), text: parts.map(part => part.text).join(''), parts }
}

/** Best tier a series allows at the item level; tiers above it need a higher item level. */
export function bestTier(series: CraftSeries, ilvl: number) {
  return series.tiers.find(tier => tier.level <= ilvl) ?? series.tiers[series.tiers.length - 1]
}

/** Affix slots sized to PoB2's limits, keeping earlier choices. */
export function sizedAffixes(list: CraftAffix[], limit: number) {
  return Array.from({ length: limit }, (_, index) => list[index] ?? { id: '', range: 0.5 })
}

/** Uniques matching the browser search and optional category / target slot filter. */
export function uniqueMatches(
  list: UniqueEntry[],
  query: string,
  category: UniqueCategoryFilter = 'all',
  slot = '',
  limit = 80,
) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(row => {
    if (category === 'slot' && slot) {
      if (!fitsSlot(uniqueBaseType(row.type), slot)) return false
    } else if (category !== 'all' && category !== 'slot') {
      if (uniqueCategoryForType(row.type) !== category) return false
    }
    return tokens.every(token => (row.name + ' ' + row.base + ' ' + row.type).toLowerCase().includes(token))
  }).slice(0, limit)
}

/** Anointable notables matching the search, by name or stat text. */
export function anointMatches(list: AnointEntry[], query: string, limit = 40) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return list.filter(row => tokens.every(token => (row.name + ' ' + row.lines.join(' ')).toLowerCase().includes(token))).slice(0, limit)
}

/** Ranked anointable notables: returns top ranked options immediately when query is empty. */
export function rankedAnointMatches(rows: RankedAnointRow[], query: string, limit = 40): RankedAnointRow[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return rows.slice(0, Math.min(limit, 30))
  return rows.filter(row => tokens.every(token => (row.name + ' ' + row.lines.join(' ')).toLowerCase().includes(token))).slice(0, limit)
}

/** Historical Distilled Emotion recipe total in Exalted Orbs when every emotion has a cached valuation. */
export function anointRecipeCost(
  recipe: string[],
  market: MarketHistory | null | undefined,
  snapshots: EconomySnapshot[],
  league?: string,
): { exalted: number } | undefined {
  if (!recipe.length) return undefined
  let sum = 0
  for (const emotion of recipe) {
    const val = lookupCurrencyValuation(emotion, market, snapshots, league)
    const ex = val.rates['Exalted Orb']
    if (typeof ex !== 'number' || !Number.isFinite(ex) || ex <= 0) return undefined
    sum += ex
  }
  return { exalted: sum }
}

const CRAFT_TAG_PATTERNS: Record<Exclude<CraftModTag, 'all'>, RegExp> = {
  life: /\b(?:maximum life|life regeneration|life per|gain.*life)\b/i,
  es: /\b(?:energy shield|armour|evasion|block chance|ward|defences)\b/i,
  res: /\b(?:fire|cold|lightning|chaos|elemental|all)\s+resistance/i,
  damage: /\b(?:damage|adds .* damage|spell damage|elemental damage|physical damage|chaos damage|minion.*damage|gem level|level of all)\b/i,
  crit: /\b(?:critical hit|critical strike|critical damage)\b/i,
  speed: /\b(?:attack speed|cast speed|skill speed|movement speed|reload speed)\b/i,
  attr: /\b(?:strength|dexterity|intelligence|all attributes)\b/i,
  spirit: /\bspirit\b/i,
}

/** Filters eligible affix series by tag and search query while always keeping any currently selected series. */
export function filterSeriesChoices(
  choices: CraftSeries[],
  query: string,
  tag: CraftModTag = 'all',
  selected?: CraftSeries,
): { series: CraftSeries; index: number }[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const tagRegex = tag === 'all' ? undefined : CRAFT_TAG_PATTERNS[tag]
  const out: { series: CraftSeries; index: number }[] = []
  choices.forEach((series, index) => {
    if (series === selected) {
      out.push({ series, index })
      return
    }
    const text = series.label + ' ' + series.tiers.map(t => t.text).join(' ')
    if (tagRegex && !tagRegex.test(text)) return
    if (tokens.length && !tokens.every(token => text.toLowerCase().includes(token))) return
    out.push({ series, index })
  })
  return out
}

/** Item Class lines PoB2 text lacks, so Lumina's item parser and trade search can read it. */
const itemClasses: Record<string, string> = {
  Helmet: 'Helmets', 'Body Armour': 'Body Armours', Gloves: 'Gloves', Boots: 'Boots', Amulet: 'Amulets', Ring: 'Rings', Belt: 'Belts',
  Shield: 'Shields', Quiver: 'Quivers', Focus: 'Foci', Bow: 'Bows', Crossbow: 'Crossbows', Wand: 'Wands', Staff: 'Staves', Sceptre: 'Sceptres',
  Spear: 'Spears', Claw: 'Claws', Dagger: 'Daggers', Flail: 'Flails', Talisman: 'Talismans', Jewel: 'Jewels', Flask: 'Flasks', Charm: 'Charms',
  'One Hand Axe': 'One Hand Axes', 'One Hand Mace': 'One Hand Maces', 'One Hand Sword': 'One Hand Swords', 'Two Hand Axe': 'Two Hand Axes',
  'Two Hand Mace': 'Two Hand Maces', 'Two Hand Sword': 'Two Hand Swords',
}

export function withItemClass(item: Pick<PlannerItem, 'type' | 'text'>) {
  if (/^Item Class:/im.test(item.text)) return item.text
  const name = itemClasses[item.type]
  const text = item.text.replace(/^Rarity: (\w+)/m, (_, rarity: string) => 'Rarity: ' + rarity[0] + rarity.slice(1).toLowerCase())
  return name ? 'Item Class: ' + name + '\n' + text : text
}
