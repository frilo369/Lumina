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
  bases?: string[]
  baseMinLevel?: number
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
  { base: 'Dualstring Bow', itemClass: 'Bows', rarity: 'Magic', itemLevel: 79 },
  { base: 'Sleek Jacket', itemClass: 'Body Armours', rarity: 'Normal', itemLevel: 70, sockets: 1 },
  { base: 'Sapphire Ring', itemClass: 'Rings', rarity: 'Rare', itemLevel: 74 },
]

export function sanitizeFilterBase(raw: string) {
  const name = raw.trim()
  if (!name || name.length > 80 || /["\\\r\n\u0000]/.test(name)) return ''
  return name
}

export function readFilterConfig(raw: string | null): FilterConfig {
  const defaults: FilterConfig = { preset: 'campaign', palette: 'gold', font: 42, sound: 6, priority: defaultPriority.filter(name => allowed.has(name)) }
  try {
    const saved: Partial<FilterConfig> | null = JSON.parse(raw ?? 'null')
    if (!saved || typeof saved !== 'object') return defaults
    const bounded = (value: unknown, min: number, max: number): value is number =>
      typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    const bases = Array.isArray(saved.bases)
      ? [...new Set(saved.bases.filter((v): v is string => typeof v === 'string').map(sanitizeFilterBase).filter(Boolean))].slice(0, 30)
      : []
    const baseMinLevel = bounded(saved.baseMinLevel, 1, 100) ? saved.baseMinLevel : 80
    return {
      preset: Object.hasOwn(filterPresets, saved.preset ?? '') ? saved.preset! : defaults.preset,
      palette: Object.hasOwn(filterPalettes, saved.palette ?? '') ? saved.palette! : defaults.palette,
      font: bounded(saved.font, 30, 45) ? saved.font : defaults.font,
      sound: bounded(saved.sound, 0, 16) ? saved.sound : defaults.sound,
      priority: Array.isArray(saved.priority) ? [...new Set(saved.priority.filter(name => allowed.has(name)))].slice(0, 100) : defaults.priority,
      ...(bases.length ? { bases, baseMinLevel } : {}),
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
  const bases = (config.bases ?? []).map(sanitizeFilterBase).filter(Boolean).slice(0, 30)
  const minLevel = typeof config.baseMinLevel === 'number' && Number.isInteger(config.baseMinLevel) && config.baseMinLevel >= 1 && config.baseMinLevel <= 100 ? config.baseMinLevel : 80
  for (let i = 0; i < bases.length; i += 8) {
    const names = bases.slice(i, i + 8)
    rules.push({ label: 'Target crafting bases', visible: true, style: 'maps', conditions: [
      { syntax: 'BaseType == ' + quoted(names), matches: item => names.includes(item.base) },
      { syntax: 'ItemLevel >= ' + minLevel, matches: item => (item.itemLevel ?? 0) >= minLevel },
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
const settingsPrefix = '# Lumina settings v1 '
const overlayLabel = '# Priority overrides precede your source filter.'
const overridesEnd = '# End of Lumina overrides. Your original filter follows.'

export function originalFilter(text: string) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  if (source.split(/\r?\n/, 1)[0] !== header) return source
  const marker = /^# End of Lumina overrides\. Your original filter follows\.\r?\n(?:\r?\n)?/m.exec(source)
  return marker ? source.slice(marker.index + marker[0].length) : source
}

function writeFilter(config: FilterConfig, existing: string, includeSettings: boolean) {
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
  const label = existing ? overlayLabel : '# ' + filterPresets[config.preset].label
  const { preset, palette: paletteName, font, sound } = config
  return header + '\r\n' + label + '\r\n' +
    (includeSettings ? settingsPrefix + JSON.stringify({ preset, palette: paletteName, font, sound }) + '\r\n' : '') +
    '\r\n' + output.join('\r\n\r\n') + '\r\n' +
    (existing ? '\r\n' + overridesEnd + '\r\n\r\n' + existing : '')
}

export function filterSource(config: FilterConfig, existing = '') {
  return writeFilter(config, readFilterImport(existing).existing, true)
}

function legacySettings(generated: string, label: string, overlay: boolean) {
  const preset = Object.entries(filterPresets).find(([, entry]) => label === '# ' + entry.label)?.[0]
  if (!preset && (!overlay || label !== overlayLabel)) return
  const style = generated.split('\n\n').find(block => /^# (Priority drops|Pinnacle keys and fragments)\n/.test(block))
  const palette = Object.entries(filterPalettes).find(([, entry]) => style?.includes('    SetTextColor ' + entry.text + ' 255\n'))?.[0]
  const font = style ? Number(/^    SetFontSize (\d+)$/m.exec(style)?.[1]) : undefined
  const sound = style ? Number(/^    PlayAlertSound (\d+) 150$/m.exec(style)?.[1] ?? 0) : undefined
  return readFilterConfig(JSON.stringify({ preset, palette, font, sound }))
}

export function readFilterImport(text: string): { existing: string; config?: FilterConfig } {
  const source = text.replace(/^\uFEFF/, '')
  const [first, label, settings] = source.split(/\r?\n/, 3)
  if (first !== header) return { existing: source }

  const original = label === overlayLabel ? originalFilter(source) : source
  const existing = original === source ? '' : original
  const generated = (existing ? source.slice(0, -existing.length) : source).replaceAll('\r\n', '\n')
  const hasSettings = settings?.startsWith(settingsPrefix) ?? false
  const restored = hasSettings ? readFilterConfig(settings.slice(settingsPrefix.length)) : legacySettings(generated, label, Boolean(existing))
  if (!restored) return { existing: source }
  const priority = [...generated.matchAll(/^# Priority drops\nShow\n    BaseType == (.+)$/gm)].flatMap(([, line]) =>
    [...line.matchAll(/"([^"]+)"/g)].map(([, name]) => name))
  const baseBlocks = [...generated.matchAll(/^# Target crafting bases\nShow\n    BaseType == (.+)\n    ItemLevel >= (\d+)$/gm)]
  const bases = baseBlocks.flatMap(([, line]) => [...line.matchAll(/"([^"]+)"/g)].map(([, name]) => name))
  const baseMinLevel = baseBlocks.length ? Number(baseBlocks[0][2]) : undefined
  const config = readFilterConfig(JSON.stringify({ ...restored, priority, ...(bases.length ? { bases, baseMinLevel } : {}) }))

  // Preserve hand edits. Restore editable settings only when the generated rules match the export format.
  const expected = writeFilter(config, existing, hasSettings)
  const prefix = (existing ? expected.slice(0, -existing.length) : expected).replaceAll('\r\n', '\n')
  return generated === prefix ? { existing, config } : { existing: source }
}
