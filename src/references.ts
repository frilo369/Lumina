import type { CatalogEntry, CatalogResult, Category, Quote } from './intelligence'
import type { Item } from './items'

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
  if (base) return poe2dbPage(base)
  if (/^waystones?$/i.test(item.itemClass)) return poe2dbIndexes.atlas
  if (/tablets?$/i.test(item.itemClass)) return poe2dbPage('Tablet')
  return dbHome
}

// Site routes and API identifiers differ, particularly for hardcore challenge leagues.
const leaguePaths = new Map([
  ['Standard', 'standard'], ['Hardcore', 'hardcore'],
  ['Forbidden Rites', 'forbiddenrites'], ['HC Forbidden Rites', 'forbiddenriteshc'],
  ['Runes of Aldur', 'runesofaldur'], ['HC Runes of Aldur', 'runesofaldurhc'],
])
const categoryPaths: Partial<Record<Category, string>> = {
  Currency: 'currency', Fragments: 'fragments', Abyss: 'abyssal-bones', UncutGems: 'uncut-gems',
  LineageSupportGems: 'lineage-support-gems', Essences: 'essences', SoulCores: 'soul-cores', Idols: 'idols',
  Runes: 'runes', Ritual: 'omens', Expedition: 'expedition', Delirium: 'liquid-emotions',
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

export function tradeSiteReference(league?: string) {
  const clean = (league ?? '').trim()
  return clean
    ? 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(clean)
    : 'https://www.pathofexile.com/trade2'
}
