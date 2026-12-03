import type { Item } from './items'
import type { ModGroup } from './modifiers'

export interface CatalogEntry { id: string; kind: string; name: string; category: string; facts: string[] }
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
export interface Quote {
  id: string; name: string; base?: string | null; corrupted?: boolean | null; variant?: string | null;
  price: number; volume?: number | null; listings?: number | null; trend: (number | null)[]; trend_pair?: string | null
}
export interface EconomySnapshot {
  league: string; category: string; primary: string; primary_name: string;
  observed_at: number; valid_until: number; quotes: Quote[]; warning?: string; needs_refresh?: boolean
}
export interface ItemEstimate { quote: Quote; snapshot: EconomySnapshot }
export interface SavedCharacter { id: string; name: string }
export interface PobGear { slot: string; name: string; base: string; rarity: string; corrupted: boolean }
export interface PobGem { group: number; index: number; name: string; level: number; quality: number; enabled: boolean }
export interface PobNode { id: string; name: string; x?: number; y?: number; edges?: string[] }
export interface PobReport {
  engine: string; tree: string; level: number; class: string; ascendancy: string
  stats: Record<string, number>; config: Record<string, string | boolean | number>
  equipment: PobGear[]; gems: PobGem[]; nodes: PobNode[]; replacement?: Record<string, number>
  slots: string[]; comparison_base?: Record<string, number>
  pre_equip_shortfalls?: Partial<Record<'Str' | 'Dex' | 'Int', number>>; unsupported?: string[]
}
export interface PobImport { id: string; report: PobReport }
export type PobScenario =
  | { kind: 'gem'; group: number; index: number; level: number; quality: number }
  | { kind: 'passive'; node: number; allocate: boolean }
  | { kind: 'config'; enemy: string; power: boolean; frenzy: boolean; endurance: boolean }

export const categories = {
  Currency: 'Currency', Fragments: 'Fragments', Abyss: 'Abyssal bones', UncutGems: 'Uncut gems',
  LineageSupportGems: 'Lineage gems', Essences: 'Essences', SoulCores: 'Soul cores', Idols: 'Idols',
  Runes: 'Runes', Ritual: 'Omens', Expedition: 'Expedition', Delirium: 'Liquid emotions',
  Breach: 'Catalysts', Verisium: 'Verisium', UniqueWeapons: 'Unique weapons', UniqueArmours: 'Unique armour',
  UniqueAccessories: 'Unique accessories', UniqueFlasks: 'Unique flasks', UniqueCharms: 'Unique charms',
  UniqueJewels: 'Unique jewels', UniqueSanctumRelics: 'Unique relics', UniqueTablets: 'Unique tablets', PrecursorTablets: 'Precursor tablets',
} as const
export type Category = keyof typeof categories

export function isCategory(input: string): input is Category { return Object.hasOwn(categories, input) }

interface Watch { league: string; category: Category; id: string; name: string }
interface Preferences {
  proxy: string; league: string; category: Category; characters: SavedCharacter[]; character: string; watch: Watch[]
}
const key = 'lumina.intelligence.v1'

function text(input: unknown, bound: number) {
  return typeof input === 'string' && input.length <= bound ? input : ''
}

export function decodePreferences(raw: string | null): Preferences {
  let parsed: Record<string, unknown> = {}
  try {
    const value = raw && raw.length <= 100_000 ? JSON.parse(raw) as unknown : null
    if (value && typeof value === 'object') parsed = value as Record<string, unknown>
  } catch { /* Recover settings independently of the underlying saves. */ }
  const characters = (Array.isArray(parsed.characters) ? parsed.characters : []).slice(0, 30).flatMap(row =>
    row && typeof row.id === 'string' && /^[a-f0-9]{64}$/.test(row.id) && text(row.name, 80) ? [{ id: row.id as string, name: row.name as string }] : [])
  const watch = (Array.isArray(parsed.watch) ? parsed.watch : []).slice(0, 50).flatMap(row =>
    row && isCategory(row.category) && text(row.id, 400) && text(row.name, 200) && text(row.league, 80) ?
      [{ id: row.id, name: row.name, league: row.league, category: row.category } as Watch] : [])
  return { proxy: text(parsed.proxy, 253), league: text(parsed.league, 80),
    category: typeof parsed.category === 'string' && isCategory(parsed.category) ? parsed.category : 'Currency',
    characters, character: characters.find(entry => entry.id === parsed.character)?.id ?? '', watch }
}

export function readPreferences() {
  try { return decodePreferences(localStorage.getItem(key)) } catch { return decodePreferences(null) }
}

export const preferences = typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'overlay'
  ? decodePreferences(null) : readPreferences()
export function savePreferences() { localStorage.setItem(key, JSON.stringify(preferences)) }

export const intel = {
  item: undefined as { raw: string; catalog?: CatalogResult; estimate?: ItemEstimate & { quantity: number }; error?: string } | undefined,
  catalogInfo: undefined as { patch: string; generated: string; records: number } | undefined,
  catalogStatus: '',
  economy: undefined as EconomySnapshot | undefined,
  leagues: [] as EconomyLeague[],
  economyBusy: false,
  economyError: '',
  priceQuery: '',
  selectedPrice: '',
  conversionTo: '',
  conversionQuantity: '1',
  report: undefined as { id: string; data: PobReport } | undefined,
  compare: undefined as { id: string; raw: string; slot: string; data: PobReport } | undefined,
  comparisonSlot: '',
  scenario: undefined as { id: string; data: PobReport } | undefined,
  scenarioDrafts: {} as Partial<Record<PobScenario['kind'], PobScenario>>,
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
  ...['Boots', 'Body Armours', 'Body Armour', 'Gloves', 'Helmets', 'Shields', 'Bucklers', 'Foci', 'Quivers'].map(value => [value, 'UniqueArmours'] as const),
  ...['One Hand Axes', 'Two Hand Axes', 'Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Sceptres', 'Wands',
    'Staves', 'Quarterstaves', 'Spears', 'Daggers', 'Flails', 'Talismans', 'Claws', 'One Hand Swords', 'Two Hand Swords'].map(value => [value, 'UniqueWeapons'] as const),
  ...['Life Flasks', 'Mana Flasks', 'Utility Flasks', 'Flasks'].map(value => [value, 'UniqueFlasks'] as const),
  ['Charms', 'UniqueCharms'], ['Jewels', 'UniqueJewels'], ['Relics', 'UniqueSanctumRelics'], ['Tablets', 'UniqueTablets'],
])

export function priceCategory(item: Pick<Item, 'rarity' | 'name' | 'itemClass' | 'flags'>): Category | undefined {
  if (item.flags.includes('Unidentified')) return undefined
  if (item.rarity === 'Unique') return aliases.get(item.itemClass)
  if (item.rarity !== 'Currency' && item.rarity !== 'Normal') return undefined
  if (/^Uncut (Skill|Support|Spirit) Gem/i.test(item.name)) return 'UncutGems'
  if (/^Essences?$/.test(item.itemClass) || /\bEssence\b/.test(item.name)) return 'Essences'
  if (/^Omens?$/.test(item.itemClass) || /^Omen of\b/.test(item.name)) return 'Ritual'
  if (item.rarity === 'Currency') return 'Currency'
  return undefined
}

export function quoteFor(item: Pick<Item, 'name' | 'base' | 'rarity' | 'flags'>, snapshot: EconomySnapshot): ItemEstimate | undefined {
  if (!['Unique', 'Currency', 'Normal'].includes(item.rarity) || item.flags.includes('Unidentified')) return
  if (item.rarity === 'Unique' && !item.base) return
  const key = (value: string | undefined | null) => value?.trim().toLowerCase()
  const exact = snapshot.quotes.filter(quote => key(quote.name) === key(item.name) &&
    (item.rarity !== 'Unique' || (Boolean(quote.base) && key(quote.base) === key(item.base) &&
      typeof quote.corrupted === 'boolean' && quote.corrupted === item.flags.includes('Corrupted'))))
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
  return Boolean(snapshot.warning) || now - snapshot.observed_at > 2 * 60 * 60 * 1000
}

export function itemQuantity(item: Pick<Item, 'properties'>) {
  const count = Number(/^(\d+)\s*\//.exec(item.properties['Stack Size'] ?? '')?.[1] ?? 1)
  return Number.isSafeInteger(count) && count > 0 ? count : 1
}
