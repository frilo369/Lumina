import type {
  AnointEntry, CraftAffix, CraftResult, CraftSeries, CraftSpec, ItemBases, ItemInfo, PlannerItem, PlannerPreview, PlannerReport, UniqueEntry,
} from './api'

export type StashFilter = 'all' | 'equipped' | 'unused'
export type StashSort = 'slot' | 'name' | 'rarity' | 'type'
export type ItemsPanel = 'inspect' | 'paste' | 'craft' | 'unique'

/** Items tab state kept across renders. */
export const itemsState = {
  view: 'doll' as 'doll' | 'list',
  stash: 'all' as StashFilter,
  sort: 'slot' as StashSort,
  query: '',
  /** Item shown in the inspector; 0 for none. */
  selected: 0,
  panel: 'inspect' as ItemsPanel,
  /** Paste box text, target slot, and the item being edited (0 adds a new item). */
  paste: '',
  pasteSlot: '',
  editing: 0,
  /** Slot chosen for a swap preview or an equip from the inspector. */
  slot: '',
  uniqueQuery: '',
  anointQuery: '',
}

/** Session answers cached per report, so a render never asks PoB2 twice for the same thing. */
export const itemsCache = {
  info: undefined as { report: PlannerReport; id: number; info?: ItemInfo; failed?: boolean } | undefined,
  swap: undefined as { report: PlannerReport; id: number; slot: string; preview?: PlannerPreview; failed?: string } | undefined,
  bases: undefined as ItemBases | undefined,
  uniques: undefined as UniqueEntry[] | undefined,
  anoints: undefined as AnointEntry[] | undefined,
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
  /** Serial of the newest craft request, so a slow answer never replaces a newer one. */
  serial: 0,
  error: '',
}

const rarityOrder: Record<string, number> = { UNIQUE: 0, RELIC: 0, RARE: 1, MAGIC: 2, NORMAL: 3 }

/** Paper-doll order, then the remaining slots in PoB2's order. */
export const dollSlots = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']

export function slotRank(slot: string) {
  const index = dollSlots.indexOf(slot.replace(/ Swap$/, ''))
  if (index >= 0) return index
  if (/^Flask/.test(slot)) return 20 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^Charm/.test(slot)) return 30 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^(Arm|Leg)/.test(slot)) return 40 + Number(slot.match(/\d+/)?.[0] ?? 0)
  if (/^Jewel/.test(slot)) return 100
  return 90
}

/** Stash rows after the equipped filter, search and sort. */
export function stashRows(items: PlannerItem[], filter: StashFilter, sort: StashSort, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter(item => {
    if (filter === 'equipped' && !item.slots.length) return false
    if (filter === 'unused' && (item.slots.length || item.other_sets)) return false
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

const weaponTypes = new Set(['Bow', 'Crossbow', 'Claw', 'Dagger', 'Flail', 'One Hand Axe', 'One Hand Mace', 'One Hand Sword', 'Two Hand Axe',
  'Two Hand Mace', 'Two Hand Sword', 'Sceptre', 'Spear', 'Staff', 'Talisman', 'Wand', 'Fishing Rod'])
const offhandTypes = new Set(['Shield', 'Quiver', 'Focus'])

/** Whether an item could go in a slot; PoB2 makes the final check when it is equipped. */
export function fitsSlot(item: Pick<PlannerItem, 'type' | 'sub'>, slot: string) {
  const base = slot.replace(/ Swap$/, '')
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

/** Best tier a series allows at the item level; tiers above it need a higher item level. */
export function bestTier(series: CraftSeries, ilvl: number) {
  return series.tiers.find(tier => tier.level <= ilvl) ?? series.tiers[series.tiers.length - 1]
}

/** Affix slots sized to PoB2's limits, keeping earlier choices. */
export function sizedAffixes(list: CraftAffix[], limit: number) {
  return Array.from({ length: limit }, (_, index) => list[index] ?? { id: '', range: 0.5 })
}

/** Uniques matching the browser search. */
export function uniqueMatches(list: UniqueEntry[], query: string, limit = 80) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(row => tokens.every(token => (row.name + ' ' + row.base + ' ' + row.type).toLowerCase().includes(token))).slice(0, limit)
}

/** Anointable notables matching the search, by name or stat text. */
export function anointMatches(list: AnointEntry[], query: string, limit = 40) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return list.filter(row => tokens.every(token => (row.name + ' ' + row.lines.join(' ')).toLowerCase().includes(token))).slice(0, limit)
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
