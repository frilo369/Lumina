import { isComparableGear, itemClassKey, itemIdentity, type Item } from './items'
import type { Guardrails } from './upgrade'

export const baselineSlots = [1, 2, 3, 4] as const
export type BaselineSlot = typeof baselineSlots[number]

export interface GearBaseline {
  itemClass: string
  name: string
  text: string
  slot: BaselineSlot
  thresholds: Guardrails
}

export function isBaselineSlot(value: unknown): value is BaselineSlot {
  return baselineSlots.some(slot => slot === value)
}

export function baselineKey(entry: Pick<GearBaseline, 'itemClass' | 'slot'>) {
  return itemClassKey(entry) + ':' + entry.slot
}

export function baselineLabel(entry: Pick<GearBaseline, 'name' | 'slot'>) {
  return 'Slot ' + entry.slot + ' · ' + entry.name
}

export function sortBaselines(left: GearBaseline, right: GearBaseline) {
  return left.itemClass.localeCompare(right.itemClass) || left.slot - right.slot
}

export function matchingBaseline(gear: GearBaseline[], item: Pick<Item, 'itemClass'> | undefined, slot?: BaselineSlot) {
  return item && gear.find(entry => itemClassKey(entry) === itemClassKey(item) && (slot === undefined || entry.slot === slot))
}

export function matchingBaselines(gear: GearBaseline[], item: Pick<Item, 'itemClass'>) {
  return gear.filter(entry => itemClassKey(entry) === itemClassKey(item))
}

export function sameItemText(left: string, right: string) {
  return left.trim().replaceAll('\r\n', '\n') === right.trim().replaceAll('\r\n', '\n')
}

export function saveBaseline(gear: GearBaseline[], item: Item, slot: BaselineSlot = 1): GearBaseline[] {
  if (!isComparableGear(item)) throw new Error('Copy a supported piece of equipment to save a baseline.')
  const previous = matchingBaseline(gear, item, slot)
  if (previous && sameItemText(previous.text, item.raw)) return gear
  const entry = { itemClass: item.itemClass, name: item.name, text: item.raw, slot, thresholds: {} }
  const next = [...gear.filter(old => old !== previous), entry]
  if (next.length > 48 || next.reduce((size, baseline) => size + baseline.text.length, 0) > 512_000) {
    throw new Error('The saved gear list is full. Remove a baseline before saving another.')
  }
  return next.sort(sortBaselines)
}

export function readBaseline(text: string, slot: BaselineSlot, thresholds: Guardrails): GearBaseline | undefined {
  try {
    const item = itemIdentity(text)
    return { itemClass: item.itemClass, name: item.name, text, slot, thresholds }
  } catch {
    return undefined
  }
}
