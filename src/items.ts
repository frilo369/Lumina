import { groupModifiers, type ModGroup } from './modifiers'
import uniqueFlavour from './price-flavour.json'

export type Stats = Record<string, number>

export interface Item {
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  itemLevel?: number
  unidentifiedTier?: number
  unrevealedMods?: number
  ultimatumHint?: "Victorious" | "Cowardly" | "Deadly"
  properties: Record<string, string>
  requirements: Record<string, number>
  modifiers: string[]
  modifierGroups: ModGroup[]
  flags: string[]
  stats: Stats
  uncertainStats: Set<string>
  weaponDps?: number
  physicalDps?: number
  elementalDps?: number
  chaosDps?: number
  totalElementalResistance?: number
}

export const POB_BASE_COMPARISON = 'PoB2 base comparison'

const allowedRarity = new Set(['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem', 'Quest'])
const attributes = ['Strength', 'Dexterity', 'Intelligence'] as const
const elements = ['Fire', 'Cold', 'Lightning'] as const
const resistances = [...elements, 'Chaos'] as const
const resistanceRoll = /^([+-]\d+)% to (all(?: Elemental)?|(?:Fire|Cold|Lightning|Chaos)(?:(?:, | and )(?:Fire|Cold|Lightning|Chaos))*) Resistances?$/i
const attributeRoll = /^([+-]\d+) to (all Attributes|(?:Strength|Dexterity|Intelligence)(?: and (?:Strength|Dexterity|Intelligence))?)$/i
const movementRoll = /^(\d+)% (increased|reduced) Movement Speed$/i

export function additiveModifierStats(line: string): string[] {
  const res = line.match(resistanceRoll)?.[2].toLowerCase()
  if (res) {
    return resistances.filter(type => res === 'all' || res.includes(type.toLowerCase()) ||
      (type !== 'Chaos' && res === 'all elemental')).map(type => type + ' Resistance')
  }
  const attr = line.match(attributeRoll)?.[2].toLowerCase()
  if (attr) return attributes.filter(type => attr === 'all attributes' || attr.includes(type.toLowerCase()))
  return movementRoll.test(line) ? ['Movement Speed'] : []
}
const defences = ['Armour', 'Evasion Rating', 'Energy Shield', 'Runic Ward', 'Spirit', 'Block Chance']
const elementalDamageTypes = ['Elemental Damage', 'Fire Damage', 'Cold Damage', 'Lightning Damage'] as const
const damageTypes = ['Physical Damage', ...elementalDamageTypes, 'Chaos Damage']
const propertyNames = new Map([...defences, ...damageTypes, 'Quality', 'Sockets', 'Critical Hit Chance', 'Attacks per Second',
  'Reload Time', 'Weapon Range', 'Stack Size', 'Waystone Tier', 'Map Tier', 'Item Rarity', 'Item Quantity',
  'Monster Pack Size', 'Waystone Drop Chance', 'Monster Rarity', 'Monster Effectiveness', 'Revives Available', 'Area Level', 'Number of Trials',
  'Level', 'Mana Cost', 'Cost Multiplier', 'Reservation', 'Reservation Multiplier', 'Cooldown Time',
  'Cast Time', 'Attack Speed', 'Attack Damage', 'Limited to', 'Radius', 'Charm Slots', 'Duration',
  'Monster Level', 'Magic Monsters', 'Rare Monsters', 'Uses Remaining', 'Reward'].map(name => [name.toLowerCase(), name]))
propertyNames.set('chance to block', 'Block Chance')
propertyNames.set('pack size', 'Monster Pack Size')
propertyNames.set('revives', 'Revives Available')
const gearClasses = new Set('Amulets|Belts|Body Armours|Boots|Gloves|Helmets|Rings|Shields|Tower Shields|Crest Shields|Targes|Bucklers|Foci|Quivers|Traps|Sceptres|Wands|Staves|Quarterstaves|Bows|Crossbows|Claws|Daggers|Flails|Spears|Talismans|One Hand Axes|Two Hand Axes|One Hand Maces|Two Hand Maces|One Hand Swords|Two Hand Swords'.toLowerCase().split('|'))
const requirementAliases: Record<string, string> = { level: 'Level', str: 'Strength', strength: 'Strength', dex: 'Dexterity',
  dexterity: 'Dexterity', int: 'Intelligence', intelligence: 'Intelligence' }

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
    const text = part.replace(/\s*\((?:augmented|unmet)\)/gi, '').trim()
    const level = text.match(/^Level\s+(\d+)$/i)
    const attribute = text.match(/^([\d,]+)\s+(Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?)$/i)
    if (level) recordRequirement(target, 'level', level[1])
    if (attribute) recordRequirement(target, attribute[2], attribute[1])
  }
}

function damageAverage(value: string): number | undefined {
  let sum = 0
  for (const range of value.replace(/\s*\(augmented\)/gi, '').split(/,\s+(?=\S)/)) {
    const match = range.trim().match(/^([\d,.]+)\s*[-–]\s*([\d,.]+)(?:\s+\(?(?:Fire|Cold|Lightning|Chaos|Physical)\)?)?$/i)
    if (!match) return undefined
    const lower = truncatedNumber(match[1])
    const upper = truncatedNumber(match[2])
    if (lower === undefined || upper === undefined || lower > upper) return undefined
    sum += (lower + upper) / 2
  }
  return sum
}

export function summarizeItemStats(properties: Item['properties'], modifiers: string[]) {
  const stats: Stats = {}
  const uncertainStats = new Set<string>()
  for (const key of defences) {
    const value = truncatedNumber(properties[key] ?? '')
    if (value !== undefined) stats[key] = value
  }

  const add = (key: string, value: number) => { stats[key] = (stats[key] ?? 0) + value }
  for (const raw of modifiers) {
    const line = raw.replace(/(\d)\s*\([+-]?[\d,]+(?:\.\d+)?\s*[-–]\s*[+-]?[\d,]+(?:\.\d+)?\)/g, '$1')
    if (isReminderLine(line)) continue
    const flat = line.match(/^([+-]\d+) to (maximum Life|maximum Mana|Spirit)$/i)
    if (flat) {
      const key = ['Maximum Life', 'Maximum Mana', 'Spirit'].find(value => value.toLowerCase() === flat[2].toLowerCase())!
      if (!(key === 'Spirit' && properties.Spirit !== undefined)) add(key, Number(flat[1]))
      continue
    }
    const additive = additiveModifierStats(line)
    if (additive.length) {
      const value = Number(line.match(/^[+-]?\d+/)?.[0])
      for (const key of additive) add(key, /^\d+% reduced /i.test(line) ? -value : value)
      continue
    }
    // Unknown modifiers that touch a threshold must never be counted as a known zero.
    const nonPlayerEntity = /\b(?:minions?|allies?|enemies?|monsters?)\b/i.test(line)
    const isAttrReqOrScaling = /\battribute requirements\b/i.test(line) ||
      /\bwhile you have at least\b/i.test(line) ||
      /\bper\s+\d+\s+(?:strength|dexterity|intelligence|attributes?)\b/i.test(line)
    if (!nonPlayerEntity && !isAttrReqOrScaling) {
      for (const attribute of attributes) {
        if (new RegExp('\\b(?:' + attribute + '|Attributes?)\\b', 'i').test(line)) uncertainStats.add(attribute)
      }
    }
    const isMaxRes = /^[+-]?\d+% to (?:all )?Maximum (?:.+ )?Resistances?$/i.test(line)
    const isEnemyRes = /\bpenetrat(?:e|es)\b/i.test(line) || /\bexposure\b/i.test(line) ||
      /\b(?:enemies|monsters)\b.*\bresistances?\b/i.test(line)
    if (!nonPlayerEntity && !isMaxRes && !isEnemyRes && /\bResistances?\b/i.test(line)) {
      const named = resistances.filter(type => new RegExp('\\b' + type + '\\b', 'i').test(line))
      for (const type of named.length ? named : /\belemental\b/i.test(line) ? elements : resistances) uncertainStats.add(type + ' Resistance')
    }
    if (!nonPlayerEntity && !/\bmovement speed penalty\b/i.test(line) && /\bMovement Speed\b/i.test(line)) uncertainStats.add('Movement Speed')
    const isResourceFlow = /\b(?:recover|regenerate|regeneration|leech|recoup|cost|gain|spend)\b/i.test(line)
    if (!nonPlayerEntity && !isResourceFlow && /\bmaximum Life\b/i.test(line)) uncertainStats.add('Maximum Life')
    if (!nonPlayerEntity && !isResourceFlow && /\bmaximum Mana\b/i.test(line)) uncertainStats.add('Maximum Mana')
    if (properties.Spirit !== undefined && /^\d+(?:\.\d+)?% (?:increased|reduced) Spirit$/i.test(line)) continue
    if (!nonPlayerEntity && /\bSpirit\b/i.test(line)) uncertainStats.add('Spirit')
  }

  const attackText = properties['Attacks per Second']?.replace(/\s*\(augmented\)$/i, '').trim()
  const attacks = attackText && /^\d+(?:\.\d+)?$/.test(attackText) ? truncatedNumber(attackText) : undefined
  const presentTypes = damageTypes.filter(key => properties[key] !== undefined)
  const averages = new Map<string, number | undefined>(presentTypes.map(key => [key, damageAverage(properties[key])]))
  // Mixed aggregate and individual elemental headers may describe the same damage twice.
  const named = new Set(elementalDamageTypes.slice(1).filter(key => averages.has(key)).map(key => key.split(' ')[0].toLowerCase()))
  const ambiguous = named.size > 0 && !!properties['Elemental Damage']?.split(/,\s+/).some(range => {
    const element = range.match(/\b(fire|cold|lightning)\b/i)?.[1].toLowerCase()
    if (!element || named.has(element)) return true
    named.add(element)
    return false
  })
  const validDps = !ambiguous && attacks !== undefined && attacks > 0 && presentTypes.length > 0 && [...averages.values()].every(value => value !== undefined)
  const physicalDps = validDps && averages.get('Physical Damage') !== undefined ? averages.get('Physical Damage')! * attacks : undefined
  const elementalParts = elementalDamageTypes
    .map(key => averages.get(key))
    .filter((value): value is number => value !== undefined)
  const elementalDps = validDps && elementalParts.length > 0
    ? elementalParts.reduce((sum, value) => sum + value, 0) * attacks
    : undefined
  const chaosDps = validDps && averages.get('Chaos Damage') !== undefined ? averages.get('Chaos Damage')! * attacks : undefined
  const weaponDps = validDps ? (physicalDps ?? 0) + (elementalDps ?? 0) + (chaosDps ?? 0) : undefined
  if (weaponDps !== undefined) stats['Weapon DPS'] = weaponDps
  const eleKeys = elements.map(el => el + ' Resistance')
  const totalEle = eleKeys.every(k => !uncertainStats.has(k))
    ? eleKeys.reduce((sum, k) => sum + (stats[k] ?? 0), 0)
    : undefined
  const totalElementalResistance = totalEle ? totalEle : undefined
  return { stats, uncertainStats, weaponDps, physicalDps, elementalDps, chaosDps, totalElementalResistance }
}

const sectionDivider = /^[\t ]*-{5,}[\t ]*\r?$/m

function copySections(raw: string) {
  if (raw.length > 64 * 1024) throw new Error('Item text exceeds 64 KB.')
  // Gem icons can insert zero-width spaces inside names and socket strings.
  const sections = raw.replaceAll('\u200b', '').trim().split(sectionDivider)
    .map(section => section.split(/\r?\n/).map(line => line.trim()).filter(Boolean))
  const header = sections[0]
  if (header[0] === 'Rarity: Gem' && header.length === 2 && sections.length > 1) {
    header.unshift('Item Class: Gems')
  }
  if (header.length === 3 && header[2] === 'You cannot use this item. Its stats will be ignored') {
    header.splice(2, 1, ...(sections.splice(1, 1)[0] ?? []))
  }
  if (header[1] === 'Rarity: Normal' && header.length === 3) {
    header[2] = header[2].replace(/^Superior (?=\S)/, '')
  }
  return sections
}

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
  const { itemClass, names } = parseHeader(copySections(raw)[0])
  return { itemClass, name: names[0], base: names[1] }
}

export function parseItem(raw: string): Item {
  const sections = copySections(raw)
  const { itemClass, rarity, names } = parseHeader(sections[0])

  const properties: Item['properties'] = {}
  const requirements: Item['requirements'] = {}
  const modifiers: string[] = []
  const modifierGroups: ModGroup[] = []
  const flags: string[] = []
  let unidentifiedTier: number | undefined
  let unrevealedMods = 0
  let ultimatumHint: Item["ultimatumHint"]
  let itemLevel: number | undefined

  for (const section of sections.slice(1)) {
    // Never discard an unknown modifier just because it is the last line or has no roll.
    if (rarity === 'Unique' && Object.hasOwn(uniqueFlavour, names[0]) &&
      uniqueFlavour[names[0] as keyof typeof uniqueFlavour].includes(section.join(' ').replace(/\s+/g, ' '))) continue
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
      } else if (line === POB_BASE_COMPARISON && section.length === 1 && rarity === 'Normal') {
        flags.push(POB_BASE_COMPARISON)
      } else if (/^Unidentified(?:\s*\(Tier\s*\d+\))?$/.test(line)) {
        flags.push('Unidentified')
        const tier = Number(/\(Tier\s*(\d+)\)/.exec(line)?.[1])
        if (Number.isSafeInteger(tier) && tier > 0) unidentifiedTier = tier
      } else if (['Rare', 'Magic', 'Unique'].includes(rarity) && /^(?:Desecrated|Unrevealed) (?:Prefix|Suffix)$/.test(line)) {
        unrevealedMods++
      } else if (names.includes('Inscribed Ultimatum') && /^(?:Victorious|Cowardly|Deadly)\b/.test(line)) {
        const hint = /^(Victorious|Cowardly|Deadly)\b/.exec(line)?.[1]
        if (hint === 'Victorious' || hint === 'Cowardly' || hint === 'Deadly') ultimatumHint = hint
      } else if (rarity === 'Unique' && line === 'Foil Unique') {
        flags.push(line)
      } else if (/^(Twice Corrupted|Corrupted|Mirrored|Fractured Item|Split|Desecrated|Sanctified|Unmodifiable)$/.test(line)) {
        flags.push(line)
      } else if (keyValue && /^quality\s*\([^)]+\)$/i.test(key)) {
        properties.Quality = keyValue[2]
      } else if (keyValue && propertyNames.has(key)) {
        properties[propertyNames.get(key)!] = keyValue[2]
      } else if ((itemClass === 'Waystones' || itemClass.includes('Tablet')) &&
        /^Can be used in a (?:personal )?Map Device\b/i.test(line)) {
        continue
      } else if (itemClass === 'Charms' && /^Used automatically when condition is met\. Can only hold charges while in belt\./i.test(line)) {
        continue
      } else {
        modifiers.push(line)
      }
    }
    if (modifiers.length > start) modifierGroups.push(...groupModifiers(modifiers.slice(start)))
  }

  return {
    raw, name: names[0], base: names[1] ?? (['Magic', 'Rare', 'Unique'].includes(rarity) && !flags.includes('Unidentified') ? undefined : names[0]),
    rarity, itemClass, itemLevel, properties, modifiers, modifierGroups, requirements, flags,
    ...(unidentifiedTier ? { unidentifiedTier } : {}),
    ...(unrevealedMods > 0 && unrevealedMods <= 8 ? { unrevealedMods } : {}),
    ...(ultimatumHint ? { ultimatumHint } : {}),
    ...summarizeItemStats(properties, modifierGroups.flatMap(group => group.lines)),
  }
}

export function itemClassKey(item: Pick<Item, 'itemClass'>) {
  return item.itemClass.toLowerCase()
}

export function isCorruptedItem(item: Pick<Item, 'flags'>) {
  return item.flags.includes('Corrupted') || item.flags.includes('Twice Corrupted')
}

export function isComparableGear(item: Pick<Item, 'itemClass'>) {
  return gearClasses.has(itemClassKey(item))
}

const slotHints: Record<string, string[]> = {
  helmets: ['Helmet'],
  'body armours': ['Body Armour'],
  gloves: ['Gloves'],
  boots: ['Boots'],
  amulets: ['Amulet'],
  belts: ['Belt'],
  rings: ['Ring 1', 'Ring 2', 'Ring 3'],
  shields: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  'tower shields': ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  'crest shields': ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  targes: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  bucklers: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  foci: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
  quivers: ['Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3'],
}

export function suggestedPobSlot(item: Pick<Item, 'itemClass'>, slots: string[]): string {
  const key = itemClassKey(item)
  const preferred = slotHints[key] ?? (gearClasses.has(key)
    ? ['Weapon 1', 'Weapon 1 Swap', 'Weapon 1 Set 3', 'Weapon 2', 'Weapon 2 Swap', 'Weapon 2 Set 3']
    : [])
  return preferred.find(slot => slots.includes(slot)) ?? ''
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

function cleanRollRange(line: string) {
  return line.replace(/(\d)\s*\([+-]?[\d,]+(?:\.\d+)?\s*[-–]\s*[+-]?[\d,]+(?:\.\d+)?\)/g, '$1').trim()
}

function statUnit(key: string) {
  return key.endsWith('Resistance') || key === 'Movement Speed' || key === 'Block Chance' ? '%' : ''
}

function isReminderLine(line: string) {
  return /^\(.*\)$/.test(line) || /^(?:Place into|Right click|Shift click|Can only be equipped|Travel to|Note:)/i.test(line)
}

export function tradeCriteria(item: Item): string {
  const num = (value: number) => Number(value.toFixed(2))
  const highlighted = ['Maximum Life', 'Spirit', 'Movement Speed'] as const
  const highlightedSet = new Set<string>(['Weapon DPS', ...highlighted])
  const header = [
    'Item class: ' + item.itemClass,
    item.base ? 'Base: ' + item.base : '',
    item.rarity === 'Unique' && !item.flags.includes('Unidentified') ? 'Unique: ' + item.name : '',
    item.itemLevel ? 'Item level: ' + item.itemLevel : '',
    isCorruptedItem(item) ? 'Corrupted: Yes' : '',
  ].filter(Boolean)

  const weapon = item.weaponDps !== undefined ? [
    'Weapon DPS: ' + num(item.weaponDps) + ' (suggested min ~' + Math.floor(item.weaponDps * 0.85) + ')',
    item.physicalDps ? 'Physical DPS: ' + num(item.physicalDps) : '',
    item.elementalDps ? 'Elemental DPS: ' + num(item.elementalDps) : '',
    item.chaosDps ? 'Chaos DPS: ' + num(item.chaosDps) : '',
  ].filter(Boolean) : []

  const totals = [
    item.totalElementalResistance ? 'Total Elemental Resistance: ' + item.totalElementalResistance + '%' : '',
    ...highlighted.flatMap(key => {
      const value = item.stats[key]
      return value !== undefined && value !== 0 && !item.uncertainStats.has(key)
        ? [key + ': ' + num(value) + statUnit(key)]
        : []
    }),
  ].filter(Boolean)

  const otherStats = Object.entries(item.stats)
    .filter(([key, value]) => !highlightedSet.has(key) && value !== 0 && !item.uncertainStats.has(key))
    .map(([key, value]) => key + ': ' + num(value) + statUnit(key))

  const explicitKinds = new Set(['explicit', 'unknown', 'fractured', 'desecrated'])
  const includeMods = !item.flags.includes('Unidentified') && !['Currency', 'Gem', 'Quest'].includes(item.rarity)
  const explicitLines = includeMods
    ? [...new Set(item.modifierGroups
        .filter(group => explicitKinds.has(group.kind))
        .flatMap(group => group.lines)
        .map(cleanRollRange)
        .filter(line => line && !isReminderLine(line)))].slice(0, 6)
    : []

  const note = item.weaponDps !== undefined
    ? 'Note: Suggested floors (~85% of observed DPS) are starting points—adjust for your league and budget.'
    : 'Note: Observed totals are starting points—adjust floors for your league and budget.'

  return [
    ...header,
    ...weapon,
    ...totals,
    ...otherStats,
    ...(explicitLines.length ? ['Top explicit modifiers:', ...explicitLines.map(line => '- ' + line)] : []),
    note,
  ].join('\n')
}

export const SAMPLE_ITEM = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nEvasion Rating: 47\nEnergy Shield: 18\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 38\n--------\n20% increased Movement Speed\n+48 to maximum Life\n+21% to Lightning Resistance\n+12 to Strength\n+8% to all Elemental Resistances'

export const SAMPLE_CURRENT = 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\nEvasion Rating: 41\nEnergy Shield: 16\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 32\n--------\n15% increased Movement Speed\n+26 to maximum Life\n+18% to Cold Resistance\n+9 to Dexterity'
