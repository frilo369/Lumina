import { itemClassKey, type Item } from './items'
import { getResistanceRunePreviewOptions, RESISTANCE_RUNES } from './price-craft-preview'

type PresetStorage = Pick<Storage, 'getItem' | 'setItem'>
type SavedSlots = Array<string | null>
type PresetValues = Record<string, SavedSlots>

export interface RunePreviewPresetScope { key: string; label: string }
export interface RunePreviewPreset { scope: string; slots: Array<string | undefined> }

const STORAGE_KEY = 'lumina.price-preview-runes.v1'
const ARMOUR_CLASS_KEYS = new Set(['helmets', 'body armours', 'boots', 'gloves', 'bucklers', 'foci', 'shields', 'tower shields', 'crest shields', 'targes'])
const MAX_STORAGE_CHARS = 4096

function defaultStorage(): PresetStorage | undefined {
  try { return typeof localStorage !== 'undefined' ? localStorage : undefined } catch { return undefined }
}

export function runePreviewPresetScopes(item: Item): RunePreviewPresetScope[] {
  const options = getResistanceRunePreviewOptions(item)
  if (!options || options.occupied) return []
  return [
    { key: 'class:' + itemClassKey(item), label: item.itemClass + ' only' },
    { key: 'armour', label: 'Supported armour and shields' },
    { key: 'all', label: 'All supported items' },
  ]
}

function isAllowedScope(scope: string): boolean {
  return scope === 'all' || scope === 'armour' ||
    (scope.startsWith('class:') && ARMOUR_CLASS_KEYS.has(scope.slice(6)))
}

export function validRunePresets(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const presets = decodeStorage({ getItem: () => JSON.stringify(value) }, new Set(RESISTANCE_RUNES.map(r => r.name)))
  return !!presets && Object.keys(presets).length === Object.keys(value).length
}

function decodeStorage(storage: Pick<PresetStorage, 'getItem'>, allowedRunes: Set<string>): PresetValues | undefined {
  try {
    const text = storage.getItem(STORAGE_KEY)
    const presets: PresetValues = Object.create(null) as PresetValues
    if (text === null) return presets
    if (text.length > MAX_STORAGE_CHARS) return undefined
    const stored: unknown = JSON.parse(text)
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return undefined
    for (const [scope, slots] of Object.entries(stored)) {
      if (!isAllowedScope(scope)) continue
      if (!Array.isArray(slots) || slots.length < 1 || slots.length > 4 ||
          !slots.every(name => name === null || (typeof name === 'string' && allowedRunes.has(name))) ||
          !slots.some(name => name !== null)) continue
      presets[scope] = slots as SavedSlots
    }
    return presets
  } catch { return undefined }
}

export function readRunePreviewPreset(item: Item, storage = defaultStorage()): RunePreviewPreset | undefined {
  const options = getResistanceRunePreviewOptions(item)
  if (!storage || !options) return undefined
  const presets = decodeStorage(storage, new Set(options.choices.map(choice => choice.name)))
  if (!presets) return undefined
  for (const { key } of runePreviewPresetScopes(item)) {
    const preset = presets[key]
    if (!preset) continue
    // Don't apply a partial configuration or silently fall back to a different
    // scope when the most specific saved preview won't fit this copied item.
    if (preset.slice(options.sockets).some(name => name !== null)) return undefined
    return { scope: key, slots: Array.from({ length: options.sockets }, (_, i) => preset[i] ?? undefined) }
  }
  return undefined
}

/** Called only in response to an explicit Save action. Does not change the current item or search. */
export function saveRunePreviewPreset(item: Item, scope: string, slots: readonly (string | undefined)[],
  storage = defaultStorage()): boolean {
  const options = getResistanceRunePreviewOptions(item)
  if (!storage || !options || !runePreviewPresetScopes(item).some(option => option.key === scope) ||
      !slots.length || slots.length > options.sockets) return false
  const allowedRunes = new Set(options.choices.map(choice => choice.name))
  const input = Array.from(slots, selection => selection ?? null)
  if (!input.some(name => name !== null) ||
      !input.every(name => name === null || (typeof name === 'string' && allowedRunes.has(name)))) return false

  // An explicitly saved preference repairs a malformed value under our own key only.
  const presets = decodeStorage(storage, allowedRunes) ?? Object.create(null) as PresetValues
  presets[scope] = input
  try { storage.setItem(STORAGE_KEY, JSON.stringify(presets)); return true } catch { return false }
}

/** Called only in response to an explicit Clear action. */
export function clearRunePreviewPreset(item: Item, scope: string, storage = defaultStorage()): boolean {
  const options = getResistanceRunePreviewOptions(item)
  if (!storage || !options || !runePreviewPresetScopes(item).some(option => option.key === scope)) return false
  const presets = decodeStorage(storage, new Set(options.choices.map(choice => choice.name)))
  if (!presets) return false
  delete presets[scope]
  try { storage.setItem(STORAGE_KEY, JSON.stringify(presets)); return true } catch { return false }
}
