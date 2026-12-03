import { groupModifiers, type ModGroup } from './modifiers'

export type Stats = Record<string, number>

export interface Item {
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  itemLevel?: number
  properties: Record<string, string>
  requirements: Record<string, number>
  modifiers: string[]
  modifierGroups: ModGroup[]
  flags: string[]
  stats: Stats
  uncertainStats: Set<string>
  weaponDps?: number
}

const allowedRarity = new Set(['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem', 'Quest'])
const attributes = ['Strength', 'Dexterity', 'Intelligence'] as const
const elements = ['Fire', 'Cold', 'Lightning'] as const
const resistances = [...elements, 'Chaos'] as const
const defences = ['Armour', 'Evasion Rating', 'Energy Shield', 'Spirit', 'Block Chance']
const damageTypes = ['Physical Damage', 'Elemental Damage', 'Chaos Damage']
const propertyNames = new Map([...defences, ...damageTypes, 'Quality', 'Sockets', 'Critical Hit Chance', 'Attacks per Second',
  'Reload Time', 'Weapon Range', 'Stack Size', 'Waystone Tier', 'Map Tier', 'Level', 'Mana Cost', 'Cast Time', 'Attack Speed',
  'Attack Damage', 'Limited to', 'Radius', 'Charm Slots', 'Duration'].map(name => [name.toLowerCase(), name]))
propertyNames.set('chance to block', 'Block Chance')
const gearClasses = new Set('Amulets|Belts|Body Armours|Boots|Gloves|Helmets|Rings|Shields|Bucklers|Foci|Quivers|Sceptres|Wands|Staves|Quarterstaves|Bows|Crossbows|Claws|Daggers|Flails|Spears|Talismans|One Hand Axes|Two Hand Axes|One Hand Maces|Two Hand Maces|One Hand Swords|Two Hand Swords'.toLowerCase().split('|'))
const requirementAliases: Record<string, string> = { level: 'Level', str: 'Strength', strength: 'Strength', dex: 'Dexterity',
  dexterity: 'Dexterity', int: 'Intelligence', intelligence: 'Intelligence' }
const metadataSuffix = /(?:\s+\((?:implicit|enchant|crafted|fractured|rune|desecrated|sanctified|augmented|corrupted)\))+$/i

function truncatedNumber(value: string) {
  const match = value.match(/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\d,.])/)
  const result = match ? Number(match[0].replaceAll(',', '')) : NaN
  return Number.isFinite(result) && Math.abs(result) <= Number.MAX_SAFE_INTEGER ? result : undefined
}

function recordRequirement(target: Stats, key: string, text: string) {
  const normalized = key.toLowerCase()
  const stat = Object.hasOwn(requirementAliases, normalized) ? requirementAliases[normalized] : undefined
  const value = truncatedNumber(text)
  if (stat && value !== undefined && Number.isSafeInteger(value) && value >= 0) target[stat] = value
}

function readInlineRequirements(value: string, target: Stats) {
  for (const part of value.split(/,\s+(?=\S)/)) {
    const text = part.replace(/\s*\(augmented\)/gi, '').trim()
    const level = text.match(/^Level\s+(\d+)$/i)
    const attribute = text.match(/^([\d,]+)\s+(Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?)$/i)
    if (level) recordRequirement(target, 'level', level[1])
    if (attribute) recordRequirement(target, attribute[2], attribute[1])
  }
}

function damageAverage(value: string): number | undefined {
  let sum = 0
  for (const range of value.replace(/\s*\(augmented\)/gi, '').split(/,\s+(?=\S)/)) {
    const match = range.trim().match(/^([\d,.]+)\s*[-–]\s*([\d,.]+)(?:\s+(?:Fire|Cold|Lightning|Chaos|Physical))?$/i)
    if (!match) return undefined
    const lower = truncatedNumber(match[1])
    const upper = truncatedNumber(match[2])
    if (lower === undefined || upper === undefined || lower > upper) return undefined
    sum += (lower + upper) / 2
  }
  return sum
}

function summarize(properties: Item['properties'], modifiers: string[]) {
  const stats: Stats = {}
  const uncertainStats = new Set<string>()
  for (const key of defences) {
    const value = truncatedNumber(properties[key] ?? '')
    if (value !== undefined) stats[key] = value
  }

  const add = (key: string, value: number) => { stats[key] = (stats[key] ?? 0) + value }
  for (const raw of modifiers) {
    if (raw.startsWith('{')) continue
    const line = raw.replace(metadataSuffix, '').replace(/(\d)\s*\([+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\)/g, '$1')
    const flat = line.match(/^([+-]\d+) to (maximum Life|maximum Mana|Spirit|Strength|Dexterity|Intelligence)$/i)
    if (flat) {
      const key = [...attributes, 'Maximum Life', 'Maximum Mana', 'Spirit'].find(value => value.toLowerCase() === flat[2].toLowerCase())!
      if (!(key === 'Spirit' && properties.Spirit !== undefined)) add(key, Number(flat[1]))
      continue
    }
    const combinedAttributes = line.match(/^([+-]\d+) to (all Attributes|(?:Strength|Dexterity|Intelligence) and (?:Strength|Dexterity|Intelligence))$/i)
    if (combinedAttributes) {
      for (const attribute of attributes) {
        if (/all attributes/i.test(combinedAttributes[2]) || combinedAttributes[2].toLowerCase().includes(attribute.toLowerCase())) add(attribute, Number(combinedAttributes[1]))
      }
      continue
    }
    const res = line.match(/^([+-]\d+)% to (all Elemental|(?:Fire|Cold|Lightning|Chaos)(?:(?:, | and )(?:Fire|Cold|Lightning|Chaos))*) Resistances?$/i)
    if (res) {
      for (const type of resistances) {
        if (res[2].toLowerCase().includes(type.toLowerCase()) || (type !== 'Chaos' && res[2].toLowerCase() === 'all elemental')) add(type + ' Resistance', Number(res[1]))
      }
      continue
    }
    const movement = line.match(/^(\d+)% (increased|reduced) Movement Speed$/i)
    if (movement) {
      add('Movement Speed', Number(movement[1]) * (movement[2].toLowerCase() === 'reduced' ? -1 : 1))
      continue
    }
    // Unknown modifiers that touch a threshold must never be counted as a known zero.
    for (const attribute of attributes) {
      if (new RegExp('\\b(?:' + attribute + '|Attributes?)\\b', 'i').test(line)) uncertainStats.add(attribute)
    }
    if (/\bResistances?\b/i.test(line)) {
      const named = resistances.filter(type => new RegExp('\\b' + type + '\\b', 'i').test(line))
      for (const type of named.length ? named : /\belemental\b/i.test(line) ? elements : resistances) uncertainStats.add(type + ' Resistance')
    }
    if (/\bMovement Speed\b/i.test(line)) uncertainStats.add('Movement Speed')
  }

  const attacks = truncatedNumber(properties['Attacks per Second'] ?? '')
  const damage = damageTypes.filter(key => properties[key] !== undefined).map(key => damageAverage(properties[key]))
  const weaponDps = attacks && damage.length && damage.every(value => value !== undefined)
    ? damage.reduce<number>((total, value) => total + (value ?? 0), 0) * attacks : undefined
  if (weaponDps !== undefined) stats['Weapon DPS'] = weaponDps
  return { stats, uncertainStats, weaponDps }
}

const sectionDivider = /^[\t ]*-{5,}[\t ]*\r?$/m

function parseHeader(header: string[]) {
  const itemClass = header[0]?.match(/^Item Class:\s+(.+)$/)?.[1].trim()
  const rarity = header[1]?.match(/^Rarity:\s+(.+)$/)?.[1].trim()
  const names = header.slice(2)
  if (!itemClass || !rarity || !allowedRarity.has(rarity) || names.length < 1 || names.length > 2 ||
    names.some(line => /^(?:Item Class|Rarity):/.test(line))) {
    throw new Error('Copy one item from Path of Exile 2 in English.')
  }
  return { itemClass, rarity, names }
}

export function itemIdentity(raw: string) {
  if (raw.length > 64 * 1024) throw new Error('Item text exceeds 64 KB.')
  const [first] = raw.trim().split(sectionDivider, 1)
  const { itemClass, names } = parseHeader(first.split(/\r?\n/).map(line => line.trim()).filter(Boolean))
  return { itemClass, name: names[0], base: names[1] }
}

export function parseItem(raw: string): Item {
  if (raw.length > 64 * 1024) throw new Error('Item text exceeds 64 KB.')
  const sections = raw.trim().split(sectionDivider).map(section => section.split(/\r?\n/).map(line => line.trim()).filter(Boolean))
  const { itemClass, rarity, names } = parseHeader(sections[0])

  const properties: Item['properties'] = {}
  const requirements: Item['requirements'] = {}
  const modifiers: string[] = []
  const modifierGroups: ModGroup[] = []
  const flags: string[] = []
  let itemLevel: number | undefined

  for (const section of sections.slice(1)) {
    const start = modifiers.length
    const requirementBlock = /^(?:Requirements|Requires):$/.test(section[0] ?? '')
    for (const line of requirementBlock ? section.slice(1) : section) {
      const keyValue = line.match(/^([A-Za-z][A-Za-z ()]+):\s+(.*)$/)
      const key = keyValue?.[1].toLowerCase() ?? ''
      if (key === 'item class' || key === 'rarity') throw new Error('Copy one item at a time.')
      if (key === 'requires' || key === 'requirements') {
        readInlineRequirements(keyValue![2], requirements)
      } else if (requirementBlock && keyValue) {
        recordRequirement(requirements, key, keyValue[2])
      } else if (key === 'item level') {
        itemLevel = truncatedNumber(keyValue![2])
      } else if (/^(Corrupted|Unidentified|Mirrored|Fractured Item|Split|Desecrated|Sanctified|Unmodifiable)$/.test(line)) {
        flags.push(line)
      } else if (keyValue && propertyNames.has(key)) {
        properties[propertyNames.get(key)!] = keyValue[2]
      } else {
        modifiers.push(line)
      }
    }
    if (modifiers.length > start) modifierGroups.push(...groupModifiers(modifiers.slice(start)))
  }

  return {
    raw, name: names[0], base: names[1] ?? ((rarity === 'Magic' || ((rarity === 'Rare' || rarity === 'Unique') && !flags.includes('Unidentified'))) ? undefined : names[0]),
    rarity, itemClass, itemLevel, properties, modifiers, modifierGroups, requirements, flags,
    ...summarize(properties, modifiers),
  }
}

export function itemClassKey(item: Pick<Item, 'itemClass'>) {
  return item.itemClass.toLowerCase()
}

export function isComparableGear(item: Pick<Item, 'itemClass'>) {
  return gearClasses.has(itemClassKey(item))
}

export function isFullItemPaste(value: string, start: number, end: number) {
  return !value.trim() || (start === 0 && end === value.length)
}

export function comparisonProblem(next: Item, current: Item) {
  if ([next, current].some(item => item.flags.includes('Unidentified'))) return 'Identify both items before comparing modifiers.'
  if (itemClassKey(next) !== itemClassKey(current) || !isComparableGear(next)) {
    return 'Choose two pieces of gear from the same item class and equipment slot.'
  }
  return undefined
}

export function itemDifference(next: Item, current: Item) {
  if (comparisonProblem(next, current)) return []
  const keys = new Set([...Object.keys(next.stats), ...Object.keys(current.stats)])
  return [...keys].filter(key => !next.uncertainStats.has(key) && !current.uncertainStats.has(key) &&
    (key !== 'Weapon DPS' || (next.weaponDps !== undefined && current.weaponDps !== undefined))).map(key => ({
    key,
    before: current.stats[key] ?? 0,
    after: next.stats[key] ?? 0,
    delta: (next.stats[key] ?? 0) - (current.stats[key] ?? 0),
    unit: key.endsWith('Resistance') || ['Movement Speed', 'Block Chance'].includes(key) ? '%' : '',
  })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
}

export function tradeCriteria(item: Item): string {
  return [
    'Item class: ' + item.itemClass,
    item.base ? 'Base: ' + item.base : '',
    item.rarity === 'Unique' && !item.flags.includes('Unidentified') ? 'Unique: ' + item.name : '',
    item.itemLevel ? 'Item level: ' + item.itemLevel : '',
    item.flags.includes('Corrupted') ? 'Corrupted: Yes' : '',
    ...Object.entries(item.stats).filter(([key]) => !item.uncertainStats.has(key)).map(([key, value]) => key + ': ' + Number(value.toFixed(2))),
  ].filter(Boolean).join('\n')
}

export const SAMPLE_ITEM = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nEvasion Rating: 47\nEnergy Shield: 18\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 38\n--------\n20% increased Movement Speed\n+48 to maximum Life\n+21% to Lightning Resistance\n+12 to Strength\n+8% to all Elemental Resistances'

export const SAMPLE_CURRENT = 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\nEvasion Rating: 41\nEnergy Shield: 16\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 32\n--------\n15% increased Movement Speed\n+26 to maximum Life\n+18% to Cold Resistance\n+9 to Dexterity'
