import { snapshotExpired } from './economy-rates'
import { isCorruptedItem, type Item } from './items'
import type { ModGroup } from './modifiers'
import marketNames from './currency-markets.json'
import { currencyKey } from './currency-catalog'
import { isTradeCurrency, type TradeCurrency } from './market-valuation'

export interface CatalogEntry { id: string; kind: string; name: string; category: string; facts: string[]; has_pool?: boolean }
export interface CatalogPage { rows: CatalogEntry[]; total: number }
export interface CatalogPoolRow { name: string; groups: string[]; lines: string[]; level: number; weight?: number | null }
export interface CatalogInspection { base?: string; level?: number; rarity: string; standard_equipment: boolean; modifiers: ModGroup[] }
export interface Affix {
  id: string; name: string; kind: string; groups: string[]; minimum_level: number
  lines: string[]; spawn_weight?: number | null; quality?: number[] | null; essence_only: boolean
}
export interface CatalogMatch { kind: string; tier?: number | null; state: 'matched' | 'possible' | 'ambiguous' | 'unmatched'; candidates: Affix[] }
export interface CatalogResult {
  patch: string; base?: CatalogEntry | null; modifiers: CatalogMatch[]
  crafting?: { open_prefixes: number; open_suffixes: number; examples: string[] }
}
export interface EconomyLeague { id: string; name: string }
/** Literal provider tooltip groups from a priced PoE 2 stash variant. */
export interface EquipmentDetails {
  properties?: readonly string[]
  requirements?: readonly string[]
  implicits?: readonly string[]
  explicits?: readonly string[]
  grants?: readonly string[]
  utility?: readonly string[]
  flavour?: readonly string[]
  limitedTo?: string
  radius?: string
}
export interface Quote {
  id: string; name: string; base?: string | null; corrupted?: boolean | null; variant?: string | null;
  details_id?: string | null; price: number; volume?: number | null; listings?: number | null; trend: (number | null)[]; trend_pair?: string | null
  /** Provider metadata; missing fields in legacy snapshots stay unknown. */
  item_id?: string | null; provider_category?: string | null; level_required?: number | null
  high_volume_pair_id?: string | null; high_volume_rate?: number | null
  price_basis?: 'overview-line' | 'core-rate'
  equipment?: EquipmentDetails

}
export interface EconomySnapshot {
  league: string; category: string; primary: string; primary_name: string;
  observed_at: number; valid_until: number; quotes: Quote[]; warning?: string; needs_refresh?: boolean
  /** Same overview: reference currency IDs and units per primary currency as reported by the provider. */
  secondary?: string | null; rates?: Record<string, number>; rate_names?: Record<string, string>
}
export interface ItemEstimate { quote: Quote; snapshot: EconomySnapshot }
export type ItemMarket = {
  status: 'unsupported' | 'missing-level' | 'setup' | 'choose-league' | 'uncached' | 'no-match' | 'unavailable' | 'estimated'
  category?: Category; league?: string; estimate?: ItemEstimate & { quantity: number }; warning?: string
}
export interface ItemInsight { raw: string; catalog?: CatalogResult; market: ItemMarket; error?: string }
export interface SavedCharacter { id: string; name: string }
export interface PobGear { slot: string; name: string; base: string; rarity: string; corrupted: boolean; text?: string }
export interface PobGem {
  group: number; index: number; name: string; level?: number; quality?: number; enabled: boolean
  /** Planner session only: PoB2 gem id, support flag, tier, PoE2 capabilities, requirements, and socket status. */
  id?: string; support?: boolean; tier?: number; error?: string
  count?: number; skill_part?: number; skill_parts?: { index: number; name: string }[]
  resolved?: boolean; max_level?: number; can_level?: boolean; has_quality?: boolean; can_quality?: boolean
  color?: number; lineage?: boolean; gem_family?: string[]
  req_level?: number; req_str?: number; req_dex?: number; req_int?: number
  spirit_cost?: number; reservation_mult?: number; cost_mult?: number
  disable_reason?: string; active_supporting?: boolean; superseded?: boolean
  from_item?: boolean; from_tree?: boolean; unmodeled?: boolean
  buff_keys?: string[]; buff_label?: string; buff_active?: boolean; buff_blocked?: string
}
export interface PobNode {
  alloc_mode?: 0 | 1 | 2 | 3
  granted?: boolean
  ascendancy?: string
  id: string; name: string; x?: number; y?: number; edges?: string[]; kind?: string
  allocated?: boolean; reachable?: boolean; lines?: string[]; icon?: string
}
export interface PobSkillGroup {
  id: number; name: string; enabled: boolean; active: boolean; full_dps: boolean; editable: boolean
  /** Planner session only: own label, item slot (weapon set), whether that slot is active, granting source, granted skills. */
  label?: string; slot?: string; slot_enabled?: boolean; source?: string; source_slot?: string; disable_reason?: string; dps?: number; skills?: string[]
  weapon_set?: 0 | 1 | 2 | 3; weapon_set_locked?: boolean
  weapon_set_1_valid?: boolean; weapon_set_2_valid?: boolean; weapon_set_3_valid?: boolean
}
export interface PobGemChoice {
  id: string; name: string; support: boolean; tier?: number
  max_level?: number; has_quality?: boolean; color?: number; lineage?: boolean; legacy?: boolean
  gem_family?: string[]; spirit_flat?: number; tags?: string[]
}
export interface PobSkillWarnings {
  support_counts: { str: number; dex: number; int: number }
  socket_limit?: string[]
  group_count?: boolean
  lineage_limit?: string[]
  attr_flags: { ignore_attr_req: boolean; highest_attr_for_gems: boolean; str_for_melee: boolean }
  spirit: { total?: number; reserved?: number; unreserved?: number; items?: { group: number; index: number; name: string; spirit: number }[] }
}
export type PobValue = string | boolean | number
export type PobSet = 'skills' | 'gear' | 'tree' | 'config'
export interface PobSetting {
  key: string; label: string; section: string; kind: string; value?: PobValue; tip?: string
  choices?: { value: PobValue; label: string }[]
  /** PoB2's default for the option, and the placeholder an imported build or skill fills in for a number field. */
  default?: PobValue; placeholder?: PobValue
}
export interface PobReport {
  engine: string; tree: string; level: number; class: string; ascendancy: string; loadout?: string
  stats: Record<string, number>; config: Record<string, string | boolean | number>
  equipment: PobGear[]; gems: PobGem[]; nodes: PobNode[]; replacement?: Record<string, number>
  tree_nodes: PobNode[]; skill_groups: PobSkillGroup[]; settings: PobSetting[]
  gem_library: PobGemChoice[]; skill_warnings?: PobSkillWarnings; ascendancies: { active: number; choices: { id: number; name: string }[] }
  sets: Record<PobSet, { active: number; choices: { id: number; name: string }[] }>
  calculations: Record<string, number>; minion: Record<string, number>
  slots: string[]; comparison_base?: Record<string, number>
  pre_equip_shortfalls?: Partial<Record<'Str' | 'Dex' | 'Int', number>>; unsupported?: string[]
}
export interface PobImport { id: string; report: PobReport }
export type PobScenario =
  | { kind: 'gem'; group: number; index: number; level: number; quality: number; enabled?: boolean; count?: number; skill_part?: number }
  | { kind: 'passive'; node: number; allocate: boolean; attribute?: 1 | 2 | 3; alloc_mode?: 0 | 1 | 2 | 3 }
  | { kind: 'config'; enemy: string; power: boolean; frenzy: boolean; endurance: boolean }
  | { kind: 'settings'; changes: { key: string; value?: PobValue }[] }
  | { kind: 'set'; section: PobSet; id: number }
  | { kind: 'skill'; group: number }
  | { kind: 'add_gem'; id: string; group?: number; level: number; quality: number }
  | { kind: 'ascendancy'; id: number }
  | { kind: 'level'; level: number }
  | { kind: 'gear'; slot: string; item: string }
type PobDrafts = { [Kind in PobScenario['kind']]?: Extract<PobScenario, { kind: Kind }> }

export const categories = {
  Currency: 'Currency', Fragments: 'Fragments', Abyss: 'Abyssal bones', UncutGems: 'Uncut gems',
  LineageSupportGems: 'Lineage gems', Essences: 'Essences', SoulCores: 'Soul cores', Idols: 'Idols',
  Runes: 'Runes', Ritual: 'Omens', Expedition: 'Expedition', Delirium: 'Liquid emotions',
  Breach: 'Catalysts', Verisium: 'Verisium', Forgemarks: 'Forgemarks & bloodmarks', UniqueWeapons: 'Unique weapons', UniqueArmours: 'Unique armour',
  UniqueAccessories: 'Unique accessories', UniqueFlasks: 'Unique flasks', UniqueCharms: 'Unique charms',
  UniqueJewels: 'Unique jewels', UniqueSanctumRelics: 'Unique relics', UniqueTablets: 'Unique tablets', PrecursorTablets: 'Precursor tablets',
} as const
export type Category = keyof typeof categories

export function isCategory(input: string): input is Category { return Object.hasOwn(categories, input) }

interface Watch { league: string; category: Category; id: string; name: string }
export interface Preferences {
  proxy: string; league: string; category: Category; defaultCurrency: TradeCurrency; pinnedCurrencies: string[]; autoPriceCheck: boolean; characters: SavedCharacter[]; character: string; watch: Watch[]
}
const key = 'lumina.intelligence.v1'
export const DEFAULT_ECONOMY_SOURCE = 'https://poe.ninja'
export function effectiveEconomySource(proxy?: string | null) {
  const clean = (proxy ?? '').trim().replace(/\/$/, '')
  return clean || DEFAULT_ECONOMY_SOURCE
}

function text(input: unknown, bound: number) {
  return typeof input === 'string' && input.length <= bound ? input : ''
}

export function decodePreferences(raw: string | null): Preferences {
  let parsed: Record<string, unknown> = {}
  try {
    const value = raw && raw.length <= 200_000 ? JSON.parse(raw) as unknown : null
    if (value && typeof value === 'object') parsed = value as Record<string, unknown>
  } catch { /* Recover settings independently of the underlying saves. */ }
  const characters = (Array.isArray(parsed.characters) ? parsed.characters : []).slice(0, 500).flatMap(row =>
    row && typeof row.id === 'string' && /^(?:[a-f0-9]{32}|[a-f0-9]{64})$/.test(row.id) && text(row.name, 80) ? [{ id: row.id as string, name: row.name as string }] : [])
  const watch = (Array.isArray(parsed.watch) ? parsed.watch : []).slice(0, 50).flatMap(row =>
    row && isCategory(row.category) && text(row.id, 400) && text(row.name, 200) && text(row.league, 80) ?
      [{ id: row.id, name: row.name, league: row.league, category: row.category } as Watch] : [])
  const seenPins = new Set<string>()
  const pinnedCurrencies = (Array.isArray(parsed.pinnedCurrencies) ? parsed.pinnedCurrencies : []).flatMap(row => {
    const clean = typeof row === 'string' ? row.trim() : ''
    const k = clean.toLowerCase()
    if (!clean || clean.length > 100 || seenPins.has(k) || seenPins.size >= 12) return []
    seenPins.add(k)
    return [clean]
  })
  return { proxy: text(parsed.proxy, 253), league: text(parsed.league, 80),
    category: typeof parsed.category === 'string' && isCategory(parsed.category) ? parsed.category : 'Currency',
    defaultCurrency: isTradeCurrency(parsed.defaultCurrency) ? parsed.defaultCurrency : 'Exalted Orb',
    pinnedCurrencies,
    autoPriceCheck: typeof parsed.autoPriceCheck === 'boolean' ? parsed.autoPriceCheck : true,
    characters, character: characters.find(entry => entry.id === parsed.character)?.id ?? '', watch }
}

export function togglePinnedCurrency(current: string[], name: string): { next: string[]; pinned: boolean } {
  const clean = name.trim()
  if (!clean || clean.length > 100) throw new Error('Choose a valid item name to pin.')
  const keyLower = clean.toLowerCase()
  const exists = current.some(row => row.toLowerCase() === keyLower)
  if (exists) return { next: current.filter(row => row.toLowerCase() !== keyLower), pinned: false }
  if (current.length >= 12) throw new Error('You can pin up to 12 favorite currencies.')
  return { next: [...current, clean], pinned: true }
}

export function readPreferences() {
  try { return decodePreferences(localStorage.getItem(key)) } catch { return decodePreferences(null) }
}

export const preferences = typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'overlay'
  ? decodePreferences(null) : readPreferences()
export function savePreferences(next: Preferences = preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    throw new Error('Windows could not save Lumina’s settings.')
  }
}

export function replacePreferences(next: Preferences, persistStorage = true) {
  const updated: Preferences = {
    ...next,
    defaultCurrency: isTradeCurrency(next.defaultCurrency) ? next.defaultCurrency : 'Exalted Orb',
    pinnedCurrencies: [...next.pinnedCurrencies],
    characters: [...next.characters],
    watch: [...next.watch],
  }
  if (persistStorage) savePreferences(updated)
  Object.assign(preferences, updated)
}

export const intel = {
  item: undefined as ItemInsight | undefined,
  itemPriceBusy: false,
  catalogInfo: undefined as { patch: string; generated: string; records: number } | undefined,
  catalogStatus: '',
  proxyStatus: '',
  economy: undefined as EconomySnapshot | undefined,
  overlaySnapshots: [] as EconomySnapshot[],
  leagues: [] as EconomyLeague[],
  economyBusy: false,
  economyError: '',
  priceQuery: '',
  selectedPrice: '',
  conversionTo: '',
  conversionQuantity: '1',
  report: undefined as { id: string; data: PobReport } | undefined,
  compare: undefined as { id: string; raw: string; slot: string; data: PobReport } | undefined,
  compareBuildId: '',
  compareBuild: undefined as {
    id: string
    otherId: string
    kind?: 'saved-build' | 'code' | 'last-save' | 'version'
    versionId?: string
    name?: string
    data: PobReport
  } | undefined,
  comparisonSlot: '',
  scenario: undefined as { id: string; data: PobReport; change: PobScenario } | undefined,
  scenarioDrafts: {} as PobDrafts,
  importName: '',
  importText: '',
  characterBusy: false,
  characterError: '',
}

export function catalogInput(item: Item): CatalogInspection {
  const safe = item.flags.includes('Unidentified') ? [] : item.modifierGroups
  const standard = aliases.get(item.itemClass)
  return { base: item.base, rarity: item.rarity, level: item.itemLevel,
    standard_equipment: Boolean(standard && ['UniqueAccessories', 'UniqueArmours', 'UniqueWeapons'].includes(standard) &&
      !item.flags.length && safe.length <= 60 && safe.every(mod => mod.lines.length <= 12 &&
        mod.lines.every(line => line.length <= 200 && !/(?:prefix|suffix) modifier allowed/i.test(line)))),
    modifiers: safe.slice(0, 60).filter(mod => mod.lines.length <= 12 && mod.lines.every(line => line.length <= 200)) }
}

const aliases = new Map<string, Category>([
  ...['Amulets', 'Belts', 'Rings', 'Amulet', 'Belt', 'Ring'].map(value => [value, 'UniqueAccessories'] as const),
  ...['Boots', 'Body Armours', 'Body Armour', 'Gloves', 'Helmets', 'Shields', 'Tower Shields', 'Crest Shields', 'Targes', 'Bucklers', 'Foci', 'Quivers'].map(value => [value, 'UniqueArmours'] as const),
  ...['One Hand Axes', 'Two Hand Axes', 'Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Sceptres', 'Wands',
    'Staves', 'Quarterstaves', 'Spears', 'Daggers', 'Flails', 'Talismans', 'Claws', 'Traps', 'One Hand Swords', 'Two Hand Swords'].map(value => [value, 'UniqueWeapons'] as const),
  ...['Life Flasks', 'Mana Flasks', 'Utility Flasks', 'Flasks'].map(value => [value, 'UniqueFlasks'] as const),
  ['Charms', 'UniqueCharms'], ['Jewels', 'UniqueJewels'], ['Relics', 'UniqueSanctumRelics'], ['Tablets', 'UniqueTablets'], ['Tablet', 'UniqueTablets'], ['Precursor Tablets', 'UniqueTablets'],
])

const currencyClasses = new Map<string, Category>([
  ['map fragments', 'Fragments'], ['pinnacle keys', 'Fragments'], ['trial coins', 'Fragments'], ['breachstones', 'Fragments'],
  ['essences', 'Essences'], ['essence', 'Essences'], ['omens', 'Ritual'], ['omen', 'Ritual'], ['runes', 'Runes'],
  ['soul cores', 'SoulCores'], ['catalysts', 'Breach'], ['idols', 'Idols'],
])

// Match the provider's spelling and bucket before falling back to class hints for new drops.
const namedMarkets = new Map<string, { category: Category; name: string } | null>()
for (const [category, names] of [...Object.entries(marketNames.groups), ...Object.entries(marketNames.offline)]) {
  if (!isCategory(category)) continue
  for (const name of names) {
    const key = currencyKey(name)
    namedMarkets.set(key, namedMarkets.has(key) ? null : { category, name })
  }
}

export function priceCategory(item: Pick<Item, 'rarity' | 'name' | 'itemClass' | 'flags'>): Category | undefined {
  if (item.flags.includes('Unidentified')) return undefined
  if (item.rarity === 'Unique') return aliases.get(item.itemClass)
  if (!['Currency', 'Normal', 'Gem'].includes(item.rarity)) return undefined
  const group = item.itemClass.toLowerCase()
  if (/^Uncut (?:Skill|Support|Spirit) Gem\b/i.test(item.name)) return 'UncutGems'
  const observed = namedMarkets.get(currencyKey(item.name))
  if (observed) return observed.category
  if (observed === null) return undefined
  if (item.rarity === 'Gem') return /^(?:lineage |lineage support |support )gems?$/.test(group) ? 'LineageSupportGems' : undefined
  if (item.rarity === 'Normal' && /^(?:precursor )?tablets?$/.test(group) && /\bPrecursor Tablet$/i.test(item.name)) return 'PrecursorTablets'
  const known = currencyClasses.get(group)
  if (known) return known
  if (/\bEssence of\b/i.test(item.name)) return 'Essences'
  if (/^Omen of\b/i.test(item.name)) return 'Ritual'
  if (/\bSoul Core of\b/i.test(item.name)) return 'SoulCores'
  if (/\bCatalyst$/i.test(item.name)) return 'Breach'
  if (/\bRune$/i.test(item.name)) return 'Runes'
  if (item.rarity === 'Currency') return 'Currency'
  return undefined
}

export function priceLookup(item: Item): { category?: Category; name?: string } {
  const category = priceCategory(item)
  if (!category) return {}
  if (category !== 'UncutGems') {
    const observed = namedMarkets.get(currencyKey(item.name))
    return { category, name: observed?.category === category ? observed.name : item.name }
  }
  const match = /^(Uncut (?:Skill|Support|Spirit) Gem)(?: \(Level (\d{1,2})\))?$/i.exec(item.name)
  const copiedLevel = /^(\d{1,2})(?:\s|$)/.exec(item.properties.Level ?? '')?.[1]
  if (!match || (match[2] && copiedLevel && Number(match[2]) !== Number(copiedLevel))) return { category }
  const level = Number(match[2] ?? copiedLevel)
  return level >= 1 && level <= 40 ? { category, name: `${match[1]} (Level ${level})` } : { category }
}

export function quoteFor(item: Pick<Item, 'name' | 'base' | 'rarity' | 'flags'>, snapshot: EconomySnapshot): ItemEstimate | undefined {
  if (!['Unique', 'Currency', 'Normal', 'Gem'].includes(item.rarity) || item.flags.includes('Unidentified')) return
  if (item.rarity === 'Unique' && !item.base) return
  const key = (value: string | undefined | null) => value?.trim().toLowerCase()
  const exact = snapshot.quotes.filter(quote => key(quote.name) === key(item.name) &&
    (item.rarity !== 'Unique' || (Boolean(quote.base) && key(quote.base) === key(item.base) &&
      typeof quote.corrupted === 'boolean' && quote.corrupted === isCorruptedItem(item))))
  if (exact.length === 1 && !exact[0].variant && Number.isFinite(exact[0].price) && exact[0].price > 0) {
    return { quote: exact[0], snapshot }
  }
}

export function convert(snapshot: EconomySnapshot, from: string, to: string, raw: string) {
  const source = snapshot.quotes.find(row => row.id === from)
  const destination = snapshot.quotes.find(row => row.id === to)
  const quantity = Number(raw)
  if (!raw.trim() || !source || !destination || !Number.isFinite(quantity) || quantity < 0 || destination.price <= 0) return
  const amount = quantity * source.price / destination.price
  if (Number.isFinite(amount)) return { amount, name: destination.name }
}

export function isStale(snapshot: EconomySnapshot, now = Date.now()) {
  return Boolean(snapshot.warning) || snapshotExpired(snapshot, now)
}

export function itemQuantity(item: Pick<Item, 'properties'>) {
  const raw = /^(\d[\d,]*)\s*\//.exec((item.properties['Stack Size'] ?? '').trim())?.[1]
  const count = raw ? Number(raw.replaceAll(',', '')) : 1
  return Number.isSafeInteger(count) && count > 0 ? count : 1
}
