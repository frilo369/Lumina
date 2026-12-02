export type Stats = Record<string, number>

export interface Item {
  raw: string
  name: string
  base: string
  rarity: string
  itemClass: string
  itemLevel?: number
  properties: Record<string, string>
  requirements: Record<string, number>
  modifiers: string[]
  flags: string[]
  stats: Stats
  weaponDps?: number
}

const allowedRarity = ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem', 'Quest']
const attributes = ['Strength', 'Dexterity', 'Intelligence']
const elements = ['Fire', 'Cold', 'Lightning']
const parsedProperties = ['Armour', 'Evasion Rating', 'Energy Shield', 'Spirit', 'Block Chance']

function firstNumber(value = '') {
  const match = value.match(/[\d,]+(?:\.\d+)?/)
  return match ? Number(match[0].replaceAll(',', '')) : undefined
}

export function parseItem(raw: string): Item {
  if (raw.length > 64 * 1024) throw new Error('Item text exceeds 64 KB.')
  const sections = raw.trim().split(/^\s*-{5,}\s*$/m).map(section => section.split(/\r?\n/).map(line => line.trim()).filter(Boolean))
  const header = sections[0]
  const itemClass = header.find(line => line.startsWith('Item Class: '))?.slice(12)
  const rarityIndex = header.findIndex(line => line.startsWith('Rarity: '))
  const rarity = header[rarityIndex]?.slice(8)
  const names = rarityIndex >= 0 ? header.slice(rarityIndex + 1).filter(line => !line.includes(': ')) : []
  if (!itemClass || !rarity || !allowedRarity.includes(rarity) || !names.length) {
    throw new Error('Copy an item from Path of Exile 2 and paste its English item text.')
  }

  const properties: Item['properties'] = {}
  const requirements: Item['requirements'] = {}
  const modifiers: string[] = []
  const flags: string[] = []
  let itemLevel: number | undefined

  for (const section of sections.slice(1)) {
    const isRequirement = section[0] === 'Requirements:'
    for (const line of isRequirement ? section.slice(1) : section) {
      const keyValue = line.match(/^([A-Za-z][A-Za-z ()]+):\s+(.*)$/)
      if (isRequirement && keyValue) {
        const stat = ({ Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' } as Record<string, string>)[keyValue[1]] ?? keyValue[1]
        const value = firstNumber(keyValue[2])
        if (value !== undefined) requirements[stat] = value
      } else if (line.startsWith('Item Level: ')) {
        itemLevel = firstNumber(line)
      } else if (/^(Corrupted|Unidentified|Mirrored|Fractured Item|Split|Desecrated|Sanctified|Unmodifiable)$/.test(line)) {
        flags.push(line)
      } else if (keyValue && /^(Quality|Sockets|Armour|Evasion Rating|Energy Shield|Spirit|Block Chance|Physical Damage|Elemental Damage|Chaos Damage|Critical Hit Chance|Attacks per Second|Weapon Range|Stack Size|Waystone Tier|Map Tier|Level|Mana Cost|Cast Time|Attack Speed|Attack Damage|Limited to|Radius)$/i.test(keyValue[1])) {
        properties[keyValue[1]] = keyValue[2]
      } else {
        modifiers.push(line)
      }
    }
  }

  const stats: Stats = {}
  for (const key of parsedProperties) {
    const value = firstNumber(properties[key])
    if (value !== undefined) stats[key] = value
  }
  const add = (key: string, value: number) => { stats[key] = (stats[key] ?? 0) + value }
  for (const rawLine of modifiers) {
    const line = rawLine.replace(/(?:\s+\((?:implicit|enchant|crafted|fractured|rune|desecrated)\))+$/i, '')
    const flat = line.match(/^\+(\d+) to (maximum Life|maximum Mana|Spirit|Strength|Dexterity|Intelligence)$/i)
    if (flat) {
      const key = [...attributes, 'Maximum Life', 'Maximum Mana', 'Spirit'].find(value => value.toLowerCase() === flat[2].toLowerCase())
      if (key && !(key === 'Spirit' && properties.Spirit)) add(key, Number(flat[1]))
    }
    const allAttributes = line.match(/^\+(\d+) to all Attributes$/i)
    if (allAttributes) for (const attribute of attributes) add(attribute, Number(allAttributes[1]))
    const res = line.match(/^([+-]\d+)% to (Fire|Cold|Lightning|Chaos|all Elemental) Resistances?$/i)
    if (res) {
      const types = res[2].toLowerCase() === 'all elemental' ? elements : [res[2][0].toUpperCase() + res[2].slice(1).toLowerCase()]
      for (const type of types) add(type + ' Resistance', Number(res[1]))
    }
    const movement = line.match(/^(\d+)% increased Movement Speed$/i)
    if (movement) add('Movement Speed', Number(movement[1]))
  }
  const attacks = firstNumber(properties['Attacks per Second'])
  const ranges = ['Physical Damage', 'Elemental Damage', 'Chaos Damage'].flatMap(key =>
    [...(properties[key] ?? '').matchAll(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/g)]
      .map(entry => (Number(entry[1]) + Number(entry[2])) / 2))
  const weaponDps = attacks && ranges.length ? Math.round(ranges.reduce((a, b) => a + b, 0) * attacks * 10) / 10 : undefined
  if (weaponDps !== undefined) stats['Weapon DPS'] = weaponDps
  return { raw, name: names[0], base: names[1] ?? names[0], rarity, itemClass, itemLevel, properties, modifiers, requirements, flags, stats, weaponDps }
}

export function itemDifference(next: Item, current: Item) {
  const keys = new Set([...Object.keys(next.stats), ...Object.keys(current.stats)])
  return [...keys].map(key => ({
    key,
    before: current.stats[key] ?? 0,
    after: next.stats[key] ?? 0,
    delta: Math.round(((next.stats[key] ?? 0) - (current.stats[key] ?? 0)) * 10) / 10,
    unit: key.endsWith('Resistance') || ['Movement Speed', 'Block Chance'].includes(key) ? '%' : '',
  })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
}

export function tradeCriteria(item: Item): string {
  return [
    item.base ? 'Base: ' + item.base : '',
    item.rarity === 'Unique' ? 'Unique: ' + item.name : '',
    item.itemLevel ? 'Item level: ' + item.itemLevel : '',
    item.flags.includes('Corrupted') ? 'Corrupted: Yes' : '',
    ...Object.entries(item.stats).map(([key, value]) => key + ': ' + value),
  ].filter(Boolean).join('\n')
}

export const SAMPLE_ITEM = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nEvasion Rating: 47\nEnergy Shield: 18\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 38\n--------\n20% increased Movement Speed\n+48 to maximum Life\n+21% to Lightning Resistance\n+12 to Strength\n+8% to all Elemental Resistances'

export const SAMPLE_CURRENT = 'Item Class: Boots\nRarity: Rare\nAsh Walk\nWrapped Sandals\n--------\nEvasion Rating: 41\nEnergy Shield: 16\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 32\n--------\n15% increased Movement Speed\n+26 to maximum Life\n+18% to Cold Resistance\n+9 to Dexterity'
