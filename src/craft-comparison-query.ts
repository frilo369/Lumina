import type { Item } from './items'
import { parseItem } from './items'
import { anointmentRecipe, canPreviewAnointment, exactAnointmentTradeId } from './price-anointment'
import { CATALYST_PREVIEW_TARGETS, getResistanceCatalystPreviewOptions, getResistanceRunePreviewOptions, previewResistanceCatalyst, previewResistanceRunes } from './price-craft-preview'
import statData from './trade-stats-data.json'
import type { PriceCheckDraft, PriceStatFilter } from './trade-search'

export function buildAnointmentComparisonDraft(original: PriceCheckDraft, name: string): PriceCheckDraft | undefined {
  let item: Item
  try { item = parseItem(original.itemKey) } catch { return undefined }
  if (!canPreviewAnointment(item) || item.itemClass.toLowerCase() !== original.itemClass.toLowerCase() ||
      item.name !== original.itemName || item.rarity !== original.rarity || !original.itemBase ||
      !exactAnointmentTradeId(name) || !anointmentRecipe(name).materials) return undefined
  return {
    ...original, matchBase: true, projectedAnointment: name,
    broadened: 'Craft preview: exact projected anointment on the same amulet base',
    stats: original.stats.map(row =>
      row.ids.some(id => /^enchant\.stat_2954116742(?:\||$)/.test(id)) ||
      (row.pool === 'enchant' && /^Allocates /.test(row.rawText))
        ? { ...row, enabled: false } : { ...row }),
  }
}

type Element = 'Fire' | 'Cold' | 'Lightning' | 'Chaos' | 'Life' | 'Mana'
const ELEMENTS: readonly Element[] = ['Fire', 'Cold', 'Lightning', 'Chaos', 'Life', 'Mana']
const isResource = (stat: Element) => stat === 'Life' || stat === 'Mana'
const statName = (stat: Element) => isResource(stat) ? 'Maximum ' + stat : stat + ' Resistance'
const verifiedIds = new Set(statData.pseudo.map(row => row[0]))

function verifiedTransformation(observed: Item, hypotheticalRaw: string): Item | undefined {
  const prefix = observed.raw.trimEnd() + '\n--------\n'
  if (hypotheticalRaw.startsWith(prefix)) {
    const options = getResistanceRunePreviewOptions(observed)
    const suffix = hypotheticalRaw.slice(prefix.length).split('\n')
    if (options && suffix.length <= options.sockets) {
      const choices = suffix.map(line => options.choices.find(choice =>
        line === '+' + choice.value + '% to ' + choice.element + ' Resistance (rune)')?.name)
      if (choices.every((name): name is string => name !== undefined)) {
        const expected = previewResistanceRunes(observed, choices)?.item
        if (expected?.raw === hypotheticalRaw) return expected
      }
    }
  }
  const socket = getResistanceRunePreviewOptions(observed)
  if (socket?.occupiedRunes) {
    for (const index of socket.occupiedRunes.keys()) {
      for (const choice of socket.choices) {
        if (!hypotheticalRaw.endsWith('+' + choice.value + '% to ' + choice.element + ' Resistance (rune)')) continue
        const expected = previewResistanceRunes(observed, [choice.name], index)?.item
        if (expected?.raw === hypotheticalRaw) return expected
      }
    }
  }
  for (const catalyst of getResistanceCatalystPreviewOptions(observed)) {
    for (const quality of CATALYST_PREVIEW_TARGETS) {
      if (!hypotheticalRaw.endsWith('Quality (' + catalyst.element + ' Modifiers): +' + quality + '%')) continue
      const expected = previewResistanceCatalyst(observed, catalyst.name, quality)?.item
      if (expected?.raw === hypotheticalRaw) return expected
    }
  }
  return undefined
}

function overlapsProjection(row: PriceStatFilter, projected: ReadonlySet<Element>) {
  for (const stat of projected) {
    if (isResource(stat) && row.key === 'pseudo:total-' + stat.toLowerCase()) return true
    if (isResource(stat) && new RegExp('\\bmaximum ' + stat + '\\b', 'i').test(row.rawText)
        && !/%/.test(row.rawText)) return true
  }
  const resistances = [...projected].filter(stat => !isResource(stat))
  if (!resistances.length) return false
  if (row.key === 'pseudo:total-res') return true
  if (row.key === 'pseudo:ele-res' || row.key === 'pseudo:all-ele-floor') return resistances.some(el => el !== 'Chaos')
  if (!/\bresistances?\b/i.test(row.rawText) || /\bmaximum\b/i.test(row.rawText)) return false
  if (/\ball elemental\b/i.test(row.rawText)) return resistances.some(el => el !== 'Chaos')
  if (/\ball\b/i.test(row.rawText)) return true
  return resistances.some(el => new RegExp('\\b' + el + '\\b', 'i').test(row.rawText))
}

/** Returns a separate projected comparable-items draft, not a new observation. */
export function buildCraftComparisonDraft(
  original: PriceCheckDraft, hypothetical: Item, projectedElements: readonly Element[],
): PriceCheckDraft | undefined {
  if (original.mode !== 'equipment' || original.unidentified ||
      !['Normal', 'Magic', 'Rare'].includes(original.rarity) ||
      !projectedElements.length || projectedElements.some(el => !ELEMENTS.includes(el))) return undefined
  let observed: Item
  try { observed = parseItem(original.itemKey) } catch { return undefined }
  if (observed.rarity !== original.rarity || observed.name !== original.itemName ||
      observed.itemClass !== original.itemClass) return undefined
  const projected = verifiedTransformation(observed, hypothetical.raw)
  if (!projected) return undefined
  const requested = new Set(projectedElements)
  const affected = ELEMENTS.filter(el => (projected.stats[statName(el)] ?? 0) !== (observed.stats[statName(el)] ?? 0))
  if (requested.size !== affected.length || affected.some(el => !requested.has(el))) return undefined
  const added: PriceStatFilter[] = []
  for (const el of affected) {
    const stat = statName(el)
    const attribute = el === 'Life' ? 'Strength' : el === 'Mana' ? 'Intelligence' : undefined
    const flat = projected.stats[stat]
    if (attribute && (observed.uncertainStats.has(attribute) || projected.uncertainStats.has(attribute))) return undefined
    const min = flat + (attribute ? (projected.stats[attribute] ?? 0) * 2 : 0)
    const id = 'pseudo.pseudo_total_' + el.toLowerCase() + (isResource(el) ? '' : '_resistance')
    const before = observed.stats[stat] ?? 0
    const isReplacement = Boolean(getResistanceRunePreviewOptions(observed)?.occupied)
    if (observed.uncertainStats.has(stat) || projected.uncertainStats.has(stat) || !verifiedIds.has(id)) return undefined
    if (isReplacement && !isResource(el) && flat === undefined && before > 0) continue
    if (!Number.isSafeInteger(min) || min <= 0 || (!isReplacement && flat <= before)) return undefined
    const bound = isReplacement && flat < before ? { max: min } : { min }
    added.push({
      key: 'preview:' + el.toLowerCase() + '-res', ids: [id], exactIds: [], comparableIds: [id],
      comparableSupported: false, matchMode: 'effect', pool: 'pseudo',
      label: 'Projected total ' + stat, rawText: 'Projected total ' + stat, rolled: min,
      unit: isResource(el) ? '' : '%', priority: 100, isPseudo: true, isLocal: false,
      statCategory: isResource(el) ? 'flat_life_mana' : 'pseudo_resist',
      enabled: true, ...bound, edited: true,
      limitationNote: 'Hypothetical total only, no rune or catalyst origin is required',
    })
  }
  const untouchedEle = ['Fire', 'Cold', 'Lightning'].filter(el => !requested.has(el as Element))
  const hadEleTotal = original.stats.some(row => row.enabled && (row.key === 'pseudo:ele-res' || row.key === 'pseudo:total-res'))
  const keepEleTotal = hadEleTotal && untouchedEle.some(el => (projected.stats[el + ' Resistance'] ?? 0) > 0) &&
    projected.totalElementalResistance !== undefined && projected.totalElementalResistance > 0 &&
    !['Fire', 'Cold', 'Lightning'].some(el => projected.uncertainStats.has(el + ' Resistance'))
  if (keepEleTotal) {
    added.push({
      key: 'preview:ele-res', ids: ['pseudo.pseudo_total_elemental_resistance'], exactIds: [], comparableIds: ['pseudo.pseudo_total_elemental_resistance'],
      comparableSupported: false, matchMode: 'effect', pool: 'pseudo',
      label: 'Projected Total Elemental Resistance', rawText: 'Projected Total Elemental Resistance',
      rolled: projected.totalElementalResistance!, unit: '%', priority: 95, isPseudo: true, isLocal: false,
      statCategory: 'pseudo_resist', enabled: true, min: projected.totalElementalResistance!, edited: true,
      limitationNote: 'Preserves untouched elemental resistances in the projected total',
    })
  }
  if (!added.length) return undefined
  return {
    ...original,
    broadened: 'Craft preview: projected stat totals; no craft materials or origins required',
    // Input identity and options remain those of the current observed capture.
    stats: original.stats.map(row => overlapsProjection(row, requested) ? { ...row, enabled: false } : { ...row }).concat(added),
  }
}
