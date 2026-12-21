import currencyMarkets from './currency-markets.json'
import { isCategory, type CatalogEntry, type CatalogResult, type Category, type EconomySnapshot, type Quote } from './intelligence'
import { parseItem, type Item } from './items'

const dbHome = 'https://poe2db.tw/us/'
const ninjaHome = 'https://poe.ninja/poe2/economy'

function poe2dbPage(name: string) {
  const slug = name.trim().replace(/\s+/g, '_')
  return slug && slug !== '.' && slug !== '..' && slug.length <= 200 && !/[\u0000-\u001f]/.test(slug)
    ? dbHome + encodeURIComponent(slug) : dbHome
}

export const poe2dbIndexes = {
  items: dbHome,
  gems: poe2dbPage('Gem'),
  modifiers: poe2dbPage('Modifiers'),
  crafting: poe2dbPage('Crafting'),
  atlas: poe2dbPage('Waystones'),
}

export function poe2dbCatalogReference(entry: CatalogEntry) {
  if (entry.kind === 'affix') return poe2dbIndexes.modifiers
  if (entry.kind === 'passive') return dbHome + 'passive-skill-tree/'
  return poe2dbPage(entry.name)
}

export function poe2dbItemReference(item: Pick<Item, 'rarity' | 'name' | 'base' | 'itemClass' | 'flags'>, catalog?: CatalogResult) {
  if (item.rarity === 'Unique' && !item.flags.includes('Unidentified')) return poe2dbPage(item.name)
  const base = catalog?.base?.name ?? item.base
  if (item.rarity === 'Gem' && !item.flags.includes('Unidentified')) return poe2dbPage(item.name)
  if (/^stackable currency$/i.test(item.itemClass) && !item.flags.includes('Unidentified')) return poe2dbPage(item.name)
  if (/^waystones?$/i.test(item.itemClass)) return poe2dbIndexes.atlas
  if (/tablets?$/i.test(item.itemClass)) return poe2dbPage('Tablet')
  if (base) return poe2dbPage(base)
  return dbHome
}

// Site routes and API identifiers differ, particularly for hardcore challenge leagues.
const leaguePaths = new Map([
  ['Standard', 'standard'], ['Hardcore', 'hardcore'],
  ['Conquerors of Wraeclast', 'conquerorsofwraeclast'], ['HC Conquerors of Wraeclast', 'conquerorsofwraeclasthc'],
  ['Forbidden Rites', 'forbiddenrites'], ['HC Forbidden Rites', 'forbiddenriteshc'],
  ['Runes of Aldur', 'runesofaldur'], ['HC Runes of Aldur', 'runesofaldurhc'],
])
const categoryPaths: Partial<Record<Category, string>> = {
  Currency: 'currency', Fragments: 'fragments', Abyss: 'abyssal-bones', UncutGems: 'uncut-gems',
  LineageSupportGems: 'lineage-support-gems', Essences: 'essences', SoulCores: 'soul-cores', Idols: 'idols',
  Runes: 'runes', Forgemarks: 'forgemarks', Ritual: 'omens', Expedition: 'expedition', Delirium: 'liquid-emotions', Breach: 'breach-catalyst',
  Verisium: 'verisium', UniqueWeapons: 'unique-weapons', UniqueArmours: 'unique-armours', UniqueAccessories: 'unique-accessories',
  UniqueFlasks: 'unique-flasks', UniqueCharms: 'unique-charms', UniqueJewels: 'unique-jewels',
  UniqueSanctumRelics: 'unique-relics', UniqueTablets: 'unique-tablets', PrecursorTablets: 'precursor-tablets',
}

export function ninjaReference(league?: string, category?: Category, quote?: Pick<Quote, 'details_id'>) {
  const scope = league && leaguePaths.get(league)
  const section = category && categoryPaths[category]
  if (!scope || !section) return { url: ninjaHome, label: 'Browse poe.ninja' }
  const url = `${ninjaHome}/${scope}/${section}`
  const id = quote?.details_id
  return id && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 160
    ? { url: url + '/' + id, label: 'View item on poe.ninja' }
    : { url, label: 'View category on poe.ninja' }
}

export function copiedNinjaCurrencyUrl(raw: string, league: string, snapshots: readonly EconomySnapshot[]): string | undefined {
  if (raw.length > 4096 || !league || !leaguePaths.has(league)) return
  let item: Item
  try { item = parseItem(raw) } catch { return }
  if (item.rarity !== 'Currency' || item.itemClass !== 'Stackable Currency') return
  return ninjaCurrencyUrl(item.name, league, snapshots)
}

export function ninjaCurrencyUrl(name: string, league: string, snapshots: readonly EconomySnapshot[]): string | undefined {
  return observedRoute(name, league, snapshots) ?? undefined
}

// null denotes conflicting or unusable evidence. Only a completely absent
// observation can fall back to a generated catalog path.
function observedRoute(name: string, league: string, snapshots: readonly EconomySnapshot[]): string | null | undefined {
  if (!name || !leaguePaths.has(league)) return
  const urls = new Set<string>()
  for (const snapshot of snapshots) {
    if (snapshot.league !== league || !isCategory(snapshot.category) ||
      /^(?:Unique|Uncut|Lineage)/.test(snapshot.category)) continue
    for (const quote of snapshot.quotes) {
      if (quote.name !== name) continue
      if (quote.variant || quote.corrupted) return null
      const link = ninjaReference(league, snapshot.category, quote)
      if (link.label !== 'View item on poe.ninja') return null
      urls.add(link.url)
    }
  }
  return urls.size > 1 ? null : urls.values().next().value
}

const marketCategoryByName = (() => {
  const counts = new Map<string, Set<Category>>()
  for (const [category, names] of Object.entries(currencyMarkets.groups)) {
    if (!isCategory(category) || /^(?:Unique|Uncut|Lineage)/.test(category) || !categoryPaths[category]) continue
    for (const name of names) {
      let set = counts.get(name)
      if (!set) {
        set = new Set()
        counts.set(name, set)
      }
      set.add(category)
    }
  }
  const unique = new Map<string, Category>()
  for (const [name, set] of counts) {
    if (set.size === 1) unique.set(name, set.values().next().value!)
  }
  return unique
})()

function poeNinjaSlug(name: string): string | undefined {
  const slug = name
    .trim()
    .toLowerCase()
    .replaceAll("'", '')
    .replaceAll('’', '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 160 ? slug : undefined
}

export function resolveNinjaCurrencyUrl(name: string, league: string, snapshots: readonly EconomySnapshot[]): string | undefined {
  const fromSnapshot = observedRoute(name, league, snapshots)
  if (fromSnapshot !== undefined) return fromSnapshot ?? undefined
  const scope = leaguePaths.get(league)
  const category = marketCategoryByName.get(name)
  const section = category && categoryPaths[category]
  const slug = poeNinjaSlug(name)
  if (!scope || !section || !slug) return undefined
  return `${ninjaHome}/${scope}/${section}/${slug}`
}

export function resolveCopiedNinjaCurrencyUrl(raw: string, league: string, snapshots: readonly EconomySnapshot[]): string | undefined {
  if (raw.length > 4096 || !league || !leaguePaths.has(league)) return
  let item: Item
  try { item = parseItem(raw) } catch { return }
  if (item.rarity !== 'Currency' || item.itemClass !== 'Stackable Currency') return
  return resolveNinjaCurrencyUrl(item.name, league, snapshots)
}

export function tradeSiteReference(league?: string) {
  const clean = (league ?? '').trim()
  return clean
    ? 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(clean)
    : 'https://www.pathofexile.com/trade2'
}
