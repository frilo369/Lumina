import { isCorruptedItem, itemClassKey, parseItem, type Item } from './items'

type Element = 'Fire' | 'Cold' | 'Lightning'

export interface ResistanceRuneChoice {
  name: string
  element: Element
  value: number
}

export interface RuneCraftPreview {
  item: Item
  effects: string[]
  replaced?: ResistanceRuneChoice
  materials: Array<{ name: string; quantity: number }>
}

// Verified against EE2 v1.0.104's English item data, and against the identical
// armour-side resistance values and stat IDs in the bundled PoB2 ModRunes.lua.
// Only these simple non-local effects are supported; weapon, bonded and other
// local-property effects are deliberately not inferred from the copied item.
const RESISTANCE_RUNE_FAMILIES = [
  { name: 'Desert Rune', element: 'Fire' },
  { name: 'Glacial Rune', element: 'Cold' },
  { name: 'Storm Rune', element: 'Lightning' },
] as const
const RESISTANCE_RUNE_TIERS = [
  ['Lesser ', 10], ['', 14], ['Greater ', 18], ['Perfect ', 22],
] as const

export const RESISTANCE_RUNES: readonly ResistanceRuneChoice[] = Object.freeze(
  RESISTANCE_RUNE_FAMILIES.flatMap(({ name, element }) =>
    RESISTANCE_RUNE_TIERS.map(([prefix, value]) => Object.freeze({ name: prefix + name, element, value }))),
)
const RUNE_BY_NAME = new Map(RESISTANCE_RUNES.map(choice => [choice.name, choice]))
// Category intersection of the upstream armour-side effects and Lumina item classes.
const ARMOUR_CLASSES = new Set(['helmets', 'body armours', 'boots', 'gloves', 'bucklers', 'foci', 'shields', 'tower shields', 'crest shields', 'targes'])

type OccupiedRune = { rune: ResistanceRuneChoice; stanza: number; line: number }

function verifiedRuneSockets(item: Item): { sockets: number; occupied?: OccupiedRune[] } | undefined {
  if (!ARMOUR_CLASSES.has(itemClassKey(item)) || !['Normal', 'Magic', 'Rare'].includes(item.rarity)) return undefined
  if (isCorruptedItem(item) || item.flags.some(flag =>
    ['Unidentified', 'Mirrored', 'Sanctified', 'Unmodifiable'].includes(flag))) return undefined
  const observed = (item.properties.Sockets ?? '').trim()
  if (!/^S(?:\s+S){0,3}$/.test(observed)) return undefined
  const sockets = observed.split(/\s+/).length
  const groups = item.modifierGroups.filter(group => group.kind === 'rune' || group.kind === 'socketed')
  const marked = item.raw.split(/\r?\n/).filter(line => /\((?:rune|socketed|augment|bonded)\)\s*$/i.test(line))
  if (item.modifierGroups.some(group => group.lines.some(line => /\bbonded\b/i.test(line)))) return undefined
  if (!groups.length && !marked.length) return { sockets }
  // Each supported armour-side value denotes one non-bonded augment in the
  // pin. Require every socket to be accounted for and every rune stanza to
  // contain only verified rune lines. These are copied effects, not slot IDs.
  if (groups.length !== sockets || marked.length !== sockets ||
      groups.some(group => group.kind !== 'rune' || group.lines.length !== 1)) return undefined
  const sections = item.raw.trimEnd().split(/^[\t ]*-{5,}[\t ]*\r?$/m)
  const occupied: OccupiedRune[] = []
  for (let stanza = 1; stanza < sections.length; stanza++) {
    const lines = sections[stanza].trim().split(/\r?\n/)
    if (!lines.some(line => /\(rune\)\s*$/i.test(line))) continue
    for (const [line, text] of lines.entries()) {
      const rune = RESISTANCE_RUNES.find(choice => text.trim() ===
        '+' + choice.value + '% to ' + choice.element + ' Resistance (rune)')
      if (!rune) return undefined
      occupied.push({ rune, stanza, line })
    }
  }
  return occupied.length === sockets ? { sockets, occupied } : undefined
}

export function getResistanceRunePreviewOptions(item: Item): {
  sockets: number
  choices: readonly ResistanceRuneChoice[]
  occupied?: ResistanceRuneChoice
  occupiedRunes?: readonly ResistanceRuneChoice[]
} | undefined {
  const layout = verifiedRuneSockets(item)
  return layout ? { sockets: layout.sockets, choices: RESISTANCE_RUNES,
    ...(layout.occupied ? { occupied: layout.occupied[0].rune, occupiedRunes: layout.occupied.map(entry => entry.rune) } : {}) } : undefined
}

/** Creates a hypothetical copy. The supplied item, its Trade draft and the clipboard are never changed. */
export function previewResistanceRunes(item: Item, runeNames: readonly string[], replaceIndex = 0): RuneCraftPreview | undefined {
  const layout = verifiedRuneSockets(item)
  if (!layout || !runeNames.length || runeNames.length > layout.sockets) return undefined
  const occupied = layout.occupied?.[replaceIndex]
  if (layout.occupied && (!occupied || runeNames.length !== 1 || occupied.rune.name === runeNames[0])) return undefined
  const replaced = occupied?.rune

  const effects: string[] = []
  const quantities = new Map<string, number>()
  for (const name of runeNames) {
    const rune = RUNE_BY_NAME.get(name)
    if (!rune) return undefined
    effects.push('+' + rune.value + '% to ' + rune.element + ' Resistance')
    quantities.set(rune.name, (quantities.get(rune.name) ?? 0) + 1)
  }
  let hypothetical: Item
  try {
    // Preserve advanced affix data and use the real parser to recompute totals.
    // The separate stanza gives the added lines their actual rune provenance.
    let raw = item.raw.trimEnd()
    if (occupied) {
      const sections = raw.split(/^[\t ]*-{5,}[\t ]*\r?$/m).map(section => section.trim())
      const lines = sections[occupied.stanza].split(/\r?\n/)
      lines.splice(occupied.line, 1)
      sections[occupied.stanza] = lines.join('\n')
      raw = sections.filter(Boolean).join('\n--------\n')
    }
    hypothetical = parseItem(raw + '\n--------\n' + effects.map(effect => effect + ' (rune)').join('\n'))
  } catch {
    return undefined
  }
  return {
    item: hypothetical,
    effects: replaced ? ['Remove +' + replaced.value + '% to ' + replaced.element + ' Resistance', ...effects] : effects,
    ...(replaced ? { replaced } : {}),
    materials: Array.from(quantities, ([name, quantity]) => ({ name, quantity })),
  }
}

export interface ResistanceCatalystChoice {
  name: string
  element: Element | 'Chaos' | 'Life' | 'Mana'
  quality: 20
  maxUnits: 20
}

export const CATALYST_PREVIEW_TARGETS = [5, 10, 15, 20] as const
export type CatalystPreviewTarget = typeof CATALYST_PREVIEW_TARGETS[number]

export interface CatalystCraftPreview {
  item: Item
  effects: string[]
  material: { name: string; maxUnits: CatalystPreviewTarget }
  quality: CatalystPreviewTarget
}

const RESISTANCE_CATALYSTS: readonly ResistanceCatalystChoice[] = [
  { name: "Xoph's Catalyst", element: 'Fire', quality: 20, maxUnits: 20 },
  { name: "Tul's Catalyst", element: 'Cold', quality: 20, maxUnits: 20 },
  { name: "Esh's Catalyst", element: 'Lightning', quality: 20, maxUnits: 20 },
  { name: "Chayula's Catalyst", element: 'Chaos', quality: 20, maxUnits: 20 },
  { name: 'Flesh Catalyst', element: 'Life', quality: 20, maxUnits: 20 },
  { name: 'Neural Catalyst', element: 'Mana', quality: 20, maxUnits: 20 },
]
const JEWELLERY_CLASSES = new Set(['rings', 'amulets'])
const BASE_AFFIX_HEADER = /^\{\s*(?:Prefix|Suffix) Modifier "[^"\r\n]+" \(Tier:\s*\d+\)(?:\s+(?:-|—)\s+([A-Za-z]+(?: [A-Za-z]+)*(?:,\s*[A-Za-z]+(?: [A-Za-z]+)*)*))?\s*\}$/
const RESISTANCE_LINE = /^\+(\d{1,3})(?:\((\d{1,3})\s*[-–]\s*(\d{1,3})\))?% to (Fire|Cold|Lightning|Chaos) Resistance(?: \(explicit\))?$/

const FLAT_RESOURCE_LINE = /^\+(\d{1,4})(?:\((\d{1,4})\s*[-–]\s*(\d{1,4})\))? to maximum (Life|Mana)(?: \(explicit\))?$/

function catalystReplacements(item: Item, catalyst: ResistanceCatalystChoice, quality: CatalystPreviewTarget = 20): Map<string, string> | undefined {
  if (!JEWELLERY_CLASSES.has(itemClassKey(item)) || !['Magic', 'Rare'].includes(item.rarity) ||
      item.properties.Quality !== undefined || item.properties.Sockets !== undefined ||
      isCorruptedItem(item) || item.flags.some(flag =>
        ['Unidentified', 'Mirrored', 'Sanctified', 'Unmodifiable'].includes(flag))) return undefined

  // Clipboard tags are the source of eligibility, not a substring guess from
  // modifier names. Skip verified implicit/enchant blocks on real jewellery
  // so implicits and anointments don't hide catalyst previews. Restrict scaling
  // to explicit prefix/suffix blocks; untagged/ambiguous lines or hybrids abort.
  const replacements = new Map<string, string>()
  let active: { kind: 'explicit' | 'skip'; applies: boolean; lines: number } | undefined
  for (const line of item.modifiers) {
    const header = BASE_AFFIX_HEADER.exec(line)
    if (header) {
      if (active && !active.lines) return undefined
      active = {
        kind: 'explicit',
        applies: (header[1]?.split(/,\s*/) ?? []).includes(catalyst.element),
        lines: 0,
      }
      continue
    }
    if (/^\{\s*(?:Implicit|Enchant) Modifier\b/i.test(line)) {
      if (active && !active.lines) return undefined
      active = { kind: 'skip', applies: false, lines: 0 }
      continue
    }
    if (line.startsWith('{')) return undefined
    if (!active) {
      if (/\s+\((?:implicit|enchant)\)\s*$/i.test(line)) continue
      return undefined
    }
    active.lines++
    if (active.kind === 'skip') {
      if (!/\s+\((?:implicit|enchant)\)\s*$/i.test(line)) return undefined
      continue
    }
    if (!active.applies) continue
    const resource = catalyst.element === 'Life' || catalyst.element === 'Mana'
    const match = (resource ? FLAT_RESOURCE_LINE : RESISTANCE_LINE).exec(line)
    if (active.lines !== 1 || !match || match[4] !== catalyst.element || replacements.has(line)) return undefined
    const [, rolled, minimum, maximum, element] = match
    if (minimum && maximum && (Number(minimum) > Number(rolled) || Number(maximum) < Number(rolled))) return undefined
    // EE2 truncates scalable integer rolls after adding the quality percent;
    // use integer arithmetic for these positive input values to avoid float ties.
    const scale = (number: string) => Math.floor(Number(number) * (100 + quality) / 100)
    const tierRange = minimum && maximum ? '(' + scale(minimum) + '-' + scale(maximum) + ')' : ''
    const stat = resource ? ' to maximum ' + element : '% to ' + element + ' Resistance'
    replacements.set(line, '+' + scale(rolled) + tierRange + stat +
      (line.endsWith(' (explicit)') ? ' (explicit)' : ''))
  }
  if (!active?.lines || !replacements.size) return undefined
  const copiedLines = item.raw.split(/\r?\n/).map(line => line.trim())
  for (const line of replacements.keys()) {
    if (copiedLines.filter(copied => copied === line).length !== 1) return undefined
  }
  return replacements
}

export function getResistanceCatalystPreviewOptions(item: Item): readonly ResistanceCatalystChoice[] {
  return RESISTANCE_CATALYSTS.filter(catalyst => catalystReplacements(item, catalyst))
}

export function previewResistanceCatalyst(item: Item, name: string, quality: CatalystPreviewTarget = 20): CatalystCraftPreview | undefined {
  const catalyst = RESISTANCE_CATALYSTS.find(option => option.name === name)
  if (!catalyst || !CATALYST_PREVIEW_TARGETS.includes(quality)) return undefined
  const replacements = catalystReplacements(item, catalyst, quality)
  if (!replacements) return undefined
  try {
    const raw = item.raw.trimEnd().split(/\r?\n/).map(line => replacements.get(line.trim()) ?? line).join('\n')
    const hypothetical = parseItem(raw + '\n--------\nQuality (' + catalyst.element + ' Modifiers): +' + quality + '%')
    return {
      item: hypothetical,
      effects: Array.from(replacements, ([before, after]) => before + ' → ' + after),
      material: { name: catalyst.name, maxUnits: quality },
      quality,
    }
  } catch {
    return undefined
  }
}
