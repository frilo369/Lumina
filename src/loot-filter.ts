import { currencyGroups } from './currency-catalog'

export const filterPresets = {
  campaign: { label: 'Campaign', detail: 'Keep all drops visible and highlight priority items.', area: 0, keepLevel: 0 },
  maps: { label: 'Early maps', detail: 'Hide plain Normal weapons and armour below item level 75 in maps.', area: 65, keepLevel: 75 },
  strict: { label: 'Strict maps', detail: 'Hide plain Normal and Magic weapons and armour below item level 82 in maps.', area: 65, keepLevel: 82 },
}
export const filterPalettes = {
  gold: { label: 'Lumina gold', text: '255 224 154', border: '216 165 74' },
  crimson: { label: 'Crimson', text: '255 211 190', border: '235 121 102' },
  ice: { label: 'Glacier', text: '206 239 255', border: '113 189 231' },
}
export const filterClassNames = {
  keys: ['Pinnacle Keys', 'Map Fragments', 'Breachstones', 'Expedition Logbooks'],
  gems: ['Uncut Skill Gems', 'Uncut Spirit Gems', 'Uncut Support Gems'],
  equipment: ['Body Armours', 'Boots', 'Gloves', 'Helmets', 'Bows', 'Crossbows', 'Quarterstaves', 'Spears', 'Wands',
    'One Hand Maces', 'Two Hand Maces', 'Staves', 'Sceptres', 'Shields', 'Bucklers', 'Foci', 'Quivers', 'Flails', 'Talismans'],
}
export const filterCurrencyNames = [...new Set(currencyGroups.flatMap(([, rows]) =>
  rows.map(([name]) => name.replace(/ \(Level \d+\)$/, '')).filter(name => !/["\\\r\n\u0000]/.test(name))))].sort((a, b) => a.localeCompare(b))
const allowed = new Set(filterCurrencyNames)
const defaultPriority = ['Mirror of Kalandra', 'Divine Orb', 'Perfect Jeweller\'s Orb', 'Orb of Annulment', 'Fracturing Orb']
const rarities = ['Normal', 'Magic', 'Rare', 'Unique'] as const

export interface FilterConfig {
  preset: keyof typeof filterPresets
  palette: keyof typeof filterPalettes
  font: number
  sound: number
  priority: string[]
}
type Sample = {
  base: string; itemClass: string; rarity?: typeof rarities[number]; itemLevel?: number
  always?: boolean; sockets?: number; quality?: number; fractured?: boolean; corrupted?: boolean; mirrored?: boolean
}
interface Condition { syntax: string; matches: (item: Sample, area: number) => boolean }
interface Rule { label: string; visible: boolean; conditions: Condition[]; style?: 'priority' | 'maps' | 'gems' }
export const filterSamples: Sample[] = [
  { base: 'Divine Orb', itemClass: 'Stackable Currency' },
  { base: 'Orb of Transmutation', itemClass: 'Stackable Currency' },
  { base: 'Uncut Skill Gem', itemClass: 'Uncut Skill Gems' },
  { base: 'Waystone', itemClass: 'Waystones' },
  { base: 'Splintered Tower Shield', itemClass: 'Shields', rarity: 'Normal', itemLevel: 68 },
  { base: 'Expert Dualstring Bow', itemClass: 'Bows', rarity: 'Magic', itemLevel: 79 },
  { base: 'Sleek Jacket', itemClass: 'Body Armours', rarity: 'Normal', itemLevel: 70, sockets: 1 },
  { base: 'Sapphire Ring', itemClass: 'Rings', rarity: 'Rare', itemLevel: 74 },
]

export function readFilterConfig(raw: string | null): FilterConfig {
  const defaults: FilterConfig = { preset: 'campaign', palette: 'gold', font: 42, sound: 6, priority: defaultPriority.filter(name => allowed.has(name)) }
  try {
    const saved: Partial<FilterConfig> | null = JSON.parse(raw ?? 'null')
    if (!saved || typeof saved !== 'object') return defaults
    const bounded = (value: unknown, min: number, max: number): value is number =>
      typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    return {
      preset: Object.hasOwn(filterPresets, saved.preset ?? '') ? saved.preset! : defaults.preset,
      palette: Object.hasOwn(filterPalettes, saved.palette ?? '') ? saved.palette! : defaults.palette,
      font: bounded(saved.font, 30, 45) ? saved.font : defaults.font,
      sound: bounded(saved.sound, 0, 16) ? saved.sound : defaults.sound,
      priority: Array.isArray(saved.priority) ? [...new Set(saved.priority.filter(name => allowed.has(name)))].slice(0, 100) : defaults.priority,
    }
  } catch { return defaults }
}

const quoted = (names: string[]) => names.map(name => '"' + name + '"').join(' ')
const classCondition = (classes: string[]): Condition => ({
  syntax: 'Class == ' + quoted(classes), matches: item => classes.includes(item.itemClass),
})

export function filterRules(config: FilterConfig, overlay = false): Rule[] {
  const rules: Rule[] = []
  const priority = config.priority.filter(name => allowed.has(name))
  // Keep each generated line short even if the player selects many long names.
  for (let i = 0; i < priority.length; i += 8) {
    const names = priority.slice(i, i + 8)
    rules.push({ label: 'Priority drops', visible: true, style: 'priority', conditions: [
      { syntax: 'BaseType == ' + quoted(names), matches: item => names.includes(item.base) },
    ] })
  }
  if (overlay) return rules
  rules.unshift({ label: 'Always-visible items', visible: true, conditions: [{ syntax: 'AlwaysShow True', matches: item => item.always === true }] })
  rules.push(
    { label: 'Pinnacle keys and fragments', visible: true, style: 'priority', conditions: [classCondition(filterClassNames.keys)] },
    { label: 'Waystones', visible: true, style: 'maps', conditions: [classCondition(['Waystones'])] },
    { label: 'Uncut gems', visible: true, style: 'gems', conditions: [classCondition(filterClassNames.gems)] },
    { label: 'Unique drops', visible: true, conditions: [{ syntax: 'Rarity = Unique', matches: item => item.rarity === 'Unique' }] },
  )
  const preset = filterPresets[config.preset]
  if (preset.area) {
    const maximum = config.preset === 'strict' ? 'Magic' : 'Normal'
    rules.push({ label: 'Plain low-level equipment', visible: false, conditions: [
      classCondition(filterClassNames.equipment),
      { syntax: 'AreaLevel >= ' + preset.area, matches: (_, area) => area >= preset.area },
      { syntax: 'Rarity <= ' + maximum, matches: item => rarities.indexOf(item.rarity ?? 'Unique') <= rarities.indexOf(maximum) },
      { syntax: 'ItemLevel < ' + preset.keepLevel, matches: item => (item.itemLevel ?? 100) < preset.keepLevel },
      { syntax: 'Sockets = 0', matches: item => !item.sockets },
      { syntax: 'Quality = 0', matches: item => !item.quality },
      { syntax: 'FracturedItem False', matches: item => !item.fractured },
      { syntax: 'Corrupted False', matches: item => !item.corrupted },
      { syntax: 'Mirrored False', matches: item => !item.mirrored },
    ] })
  }
  rules.push({ label: 'Other drops', visible: true, conditions: [] })
  return rules
}

export function filterPreview(rules: Rule[], item: Sample, area: number) {
  return rules.find(rule => rule.conditions.every(condition => condition.matches(item, area)))
}

const header = '# Lumina · Path of Exile 2'
const overridesEnd = '# End of Lumina overrides. Your original filter follows.'

// Re-importing an earlier Lumina export keeps only the player's original rules, so overrides never stack.
export function originalFilter(text: string) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (source.split(/\r?\n/, 1)[0] !== header) return source
  const marker = /^# End of Lumina overrides\. Your original filter follows\.\r?\n(?:\r?\n)?/m.exec(source)
  return marker ? source.slice(marker.index + marker[0].length) : source
}

export function filterSource(config: FilterConfig, existing = '') {
  const palette = filterPalettes[config.palette]
  const output = filterRules(config, Boolean(existing)).map(rule => {
    const lines = [rule.visible ? 'Show' : 'Hide', ...rule.conditions.map(condition => '    ' + condition.syntax)]
    if (rule.style) {
      const color = rule.style === 'priority' ? palette : rule.style === 'maps' ? filterPalettes.ice : filterPalettes.crimson
      lines.push('    SetTextColor ' + color.text + ' 255', '    SetBorderColor ' + color.border + ' 255', '    SetBackgroundColor 20 16 19 245',
        '    SetFontSize ' + (rule.style === 'priority' ? config.font : Math.max(30, config.font - 5)))
      if (rule.style === 'priority' && config.sound) lines.push('    PlayAlertSound ' + config.sound + ' 150')
    }
    return '# ' + rule.label + '\r\n' + lines.join('\r\n')
  })
  return header + '\r\n' + (existing ? '# Priority overrides precede your source filter.\r\n' :
    '# ' + filterPresets[config.preset].label + '\r\n') + '\r\n' + output.join('\r\n\r\n') + '\r\n' +
    (existing ? '\r\n' + overridesEnd + '\r\n\r\n' + originalFilter(existing) : '')
}
