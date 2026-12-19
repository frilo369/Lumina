import type { CatalogEntry } from './intelligence'
import { POB_BASE_COMPARISON, isComparableGear, parseItem, type Item } from './items'

export function canHandOffPobItem(item: Item): boolean {
  return Boolean(item.raw.trim()) && isComparableGear(item) && !item.flags.includes('Unidentified') && !item.flags.includes(POB_BASE_COMPARISON)
}

/** Deliberately leaves paste and any equip action to the player in the real editor. */
export async function copyItemToPob(
  item: Item,
  write: (text: string) => Promise<void>,
  open: () => void | Promise<void>,
): Promise<void> {
  if (!canHandOffPobItem(item)) throw new Error('Copy an identified equipment item first.')
  try {
    await write(item.raw)
  } catch {
    throw new Error('Could not copy the item. Your build and Price Check are unchanged.')
  }
  await open()
}

/** Only an explicit toolbar click reads the clipboard; no background observation. */
export async function readPobPriceItem(
  read: () => Promise<string>,
  lookup?: (base: string) => Promise<CatalogEntry[]>,
): Promise<Item> {
  let raw: string
  try { raw = await read() } catch {
    throw new Error('Could not read the clipboard. Copy the item and try again.')
  }
  const source = raw.trim()
  const equippedBase = /^Lumina PoB2 base: ([^\r\n]+)$/.exec(source)?.[1]
  if (equippedBase || /^Rarity:/i.test(source)) {
    if (source.length > 64 * 1024) throw new Error('Item text exceeds 64 KB.')
    const lines = source.split(/\r?\n/)
    const rarity = /^Rarity: (NORMAL|RARE)$/i.exec(lines[0])?.[1].toUpperCase()
    const base = (equippedBase ?? lines[rarity === 'RARE' ? 2 : 1])?.trim()
    if (!lookup || (!equippedBase && !rarity) || !base || base.length > 80 || /[:{}\x00-\x1f]/.test(base) ||
        lines.some(line => /^(?:Base Type Id:|Unreleased:|Replica:|Unidentified\b)/i.test(line.trim()))) {
      throw new Error('This PoB2 export has no verified Item Class. Copy the item from the game for an exact Price Check.')
    }
    let rows: CatalogEntry[]
    try { rows = await lookup(base) } catch { throw new Error('Could not verify the PoB2 base in the local catalog.') }
    const matches = rows.filter(row => row.kind === 'base' && row.name.toLowerCase() === base.toLowerCase())
    if (matches.length !== 1) throw new Error('The local catalog did not identify one exact PoB2 base. Copy the item from the game instead.')
    const { category, name } = matches[0]
    const item = parseItem(['Item Class: ' + category, 'Rarity: Normal', name, '--------', POB_BASE_COMPARISON].join('\n'))
    if (!isComparableGear(item)) throw new Error('This PoB2 base is not supported by Price Check.')
    return item
  }
  if (!/^Item Class:\s*\S[^\r\n]*\r?\nRarity:\s*\S/i.test(raw.trim())) {
    throw new Error('Copy a complete Path of Exile 2 item with its Item Class and Rarity first.')
  }
  const item = parseItem(raw)
  if (!canHandOffPobItem(item)) throw new Error('Copy identified equipment to open it in Price Check.')
  return item
}
