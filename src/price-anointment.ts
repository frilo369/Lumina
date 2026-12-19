import { isStale, quoteFor } from './intelligence'
import { isCorruptedItem, itemClassKey, type Item } from './items'
import tradeData from './trade-stats-data.json'
import type { MarketRateSource } from './price-check'
import bundleData from './price-anointment-recipes.json'

/** EE2 English allocation recipe encoding; order matches the observed upstream recipes. */
export const LIQUID_EMOTIONS = [
  'Diluted Liquid Ire', 'Diluted Liquid Guilt', 'Diluted Liquid Greed', 'Liquid Paranoia', 'Liquid Envy',
  'Liquid Disgust', 'Liquid Despair', 'Concentrated Liquid Fear', 'Concentrated Liquid Suffering',
  'Concentrated Liquid Isolation', 'Potent Liquid Melancholy', 'Potent Liquid Ferocity', 'Potent Liquid Contempt',
] as const

const recipes = new Map(Object.entries(bundleData.recipes))
const itemClasses = new Set(['amulets'])
type Material = typeof LIQUID_EMOTIONS[number]
const exactOptions = new Map<string, Set<string>>()
for (const [text, id, origins] of tradeData.stats) {
  if (typeof text !== 'string' || typeof id !== 'string' || typeof origins !== 'string' ||
      !text.startsWith('Allocates ') || !origins.includes('n') || !/^stat_2954116742\|[1-9]\d*$/.test(id)) continue
  const name = text.slice('Allocates '.length)
  const ids = exactOptions.get(name) ?? new Set<string>()
  ids.add('enchant.' + id)
  exactOptions.set(name, ids)
}

export function exactAnointmentTradeId(name: string) {
  const options = exactOptions.get(name)
  return options?.size === 1 ? options.values().next().value : undefined
}

export const supportedPreviewAnointments: readonly string[] = Object.freeze(
  [...recipes.keys()].filter(name => exactAnointmentTradeId(name)).sort((a, b) => a.localeCompare(b)),
)

export function canPreviewAnointment(item: Item) {
  if (!itemClasses.has(itemClassKey(item)) || !['Normal', 'Magic', 'Rare', 'Unique'].includes(item.rarity) ||
      isCorruptedItem(item) || item.flags.some(flag => ['Unidentified', 'Mirrored', 'Sanctified', 'Unmodifiable'].includes(flag))) return false
  const allocations = item.modifierGroups.filter(group => group.kind === 'enchant').flatMap(group => group.lines)
    .filter(line => /^Allocates .+/.test(line))
  return allocations.length <= 1
}

export function anointmentRecipe(name: string) {
  const ids = recipes.get(name)
  if (!ids) return { name, sequence: undefined, materials: undefined }
  const sequence = ids.map(id => LIQUID_EMOTIONS[id]).filter((item): item is Material => Boolean(item))
  if (sequence.length !== 3) return { name, sequence: undefined, materials: undefined }
  const quantities = new Map<Material, number>()
  for (const liquid of sequence) quantities.set(liquid, (quantities.get(liquid) ?? 0) + 1)
  return { name, sequence, materials: [...quantities].map(([name, quantity]) => ({ name, quantity })) }
}

/** Observe, never apply. Unknown names, multiple allocations and ambiguous names never suggest a recipe. */
export function observedAnointment(item: Item) {
  if (!itemClasses.has(itemClassKey(item)) || !['Normal', 'Magic', 'Rare', 'Unique'].includes(item.rarity) ||
      item.flags.includes('Unidentified')) return undefined
  const allocations = item.modifierGroups.filter(group => group.kind === 'enchant').flatMap(group => group.lines)
    .map(line => /^Allocates (.+)$/.exec(line)?.[1]).filter((name): name is string => Boolean(name))
  if (allocations.length !== 1) return undefined
  return anointmentRecipe(allocations[0])
}

/** An estimate only from a single fresh saved Delirium snapshot for the selected league. */
export function anointmentMaterialEstimate(recipe: ReturnType<typeof observedAnointment>, league: string,
  bundle: MarketRateSource | null | undefined, now = Date.now()) {
  if (!recipe?.materials?.length || !league || !bundle) return undefined
  for (const snapshot of [...bundle.snapshots].sort((a, b) => b.observed_at - a.observed_at)) {
    if (snapshot.league !== league || snapshot.category !== 'Delirium' || !snapshot.primary_name ||
        !Number.isFinite(snapshot.observed_at) || snapshot.observed_at <= 0 ||
        snapshot.observed_at > now || isStale(snapshot, now)) continue
    const rows = recipe.materials.map(({ name, quantity }) => {
      const quote = quoteFor({ name, rarity: 'Currency', flags: [] }, snapshot)?.quote
      return { name, quantity, unitPrice: quote?.price, subtotal: quote && quote.price * quantity }
    })
    if (rows.some(row => !row.subtotal || !Number.isFinite(row.subtotal))) continue
    const total = rows.reduce((value, row) => value + row.subtotal!, 0)
    if (Number.isFinite(total) && total > 0) return { total, rows, snapshot }
  }
  return undefined
}
