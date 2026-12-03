import { itemClassKey, itemIdentity, type Item } from './items'
import type { Guardrails } from './upgrade'

export interface GearBaseline {
  itemClass: string
  name: string
  text: string
  thresholds: Guardrails
}

export function matchingBaseline(gear: GearBaseline[], item: Item | undefined) {
  return item && gear.find(entry => itemClassKey(entry) === itemClassKey(item))
}

export function sameItemText(left: string, right: string) {
  return left.trim().replaceAll('\r\n', '\n') === right.trim().replaceAll('\r\n', '\n')
}

export function saveBaseline(gear: GearBaseline[], item: Item): GearBaseline[] {
  const key = itemClassKey(item)
  const previous = matchingBaseline(gear, item)
  if (previous && sameItemText(previous.text, item.raw)) return gear
  const entry = { itemClass: item.itemClass, name: item.name, text: item.raw, thresholds: {} }
  const next = [...gear.filter(old => itemClassKey(old) !== key), entry]
  if (next.length > 48 || next.reduce((size, baseline) => size + baseline.text.length, 0) > 512_000) {
    throw new Error('The saved gear list is full. Remove a baseline before saving another.')
  }
  return next.sort((left, right) => left.itemClass.localeCompare(right.itemClass))
}

export function readBaseline(text: string, thresholds: Guardrails): GearBaseline | undefined {
  try {
    const item = itemIdentity(text)
    return { itemClass: item.itemClass, name: item.name, text, thresholds }
  } catch {
    return undefined
  }
}
