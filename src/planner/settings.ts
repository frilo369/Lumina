/** Planner display settings, kept apart from game data in their own local key. */
export const numberFormats = [
  ['en', '1,234.5', 'en-US'],
  ['de', '1.234,5', 'de-DE'],
  ['fr', '1 234,5', 'fr-FR'],
] as const
export const textSizes = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']] as const
export const palettes = [['default', 'Default'], ['red-green', 'Red-green safe'], ['blue-yellow', 'Blue-yellow safe']] as const

type NumberFormat = typeof numberFormats[number][0]
type TextSize = typeof textSizes[number][0]
type Palette = typeof palettes[number][0]

export interface PlannerSettings {
  sidebar: boolean
  numberFormat: NumberFormat
  textSize: TextSize
  palette: Palette
  /** Flat tree drawing and no transitions. */
  performance: boolean
}

const key = 'lumina.planner.ui.v1'
const defaults: PlannerSettings = { sidebar: true, numberFormat: 'en', textSize: 'normal', palette: 'default', performance: false }

function pick<T extends readonly (readonly [string, ...string[]])[]>(rows: T, value: unknown, fallback: T[number][0]): T[number][0] {
  return rows.some(row => row[0] === value) ? value as T[number][0] : fallback
}

export function decodePlannerSettings(raw: string | null): PlannerSettings {
  let parsed: Record<string, unknown> = {}
  try {
    const value = raw && raw.length <= 10_000 ? JSON.parse(raw) as unknown : null
    if (value && typeof value === 'object') parsed = value as Record<string, unknown>
  } catch { /* defaults */ }
  return {
    sidebar: typeof parsed.sidebar === 'boolean' ? parsed.sidebar : defaults.sidebar,
    numberFormat: pick(numberFormats, parsed.numberFormat, defaults.numberFormat),
    textSize: pick(textSizes, parsed.textSize, defaults.textSize),
    palette: pick(palettes, parsed.palette, defaults.palette),
    performance: parsed.performance === true,
  }
}

function read() {
  try { return decodePlannerSettings(typeof localStorage === 'undefined' ? null : localStorage.getItem(key)) } catch { return { ...defaults } }
}

export const plannerSettings: PlannerSettings = read()

/** Saves the settings; returns false when Windows refused the write. */
export function savePlannerSettings(next: Partial<PlannerSettings>, persistStorage = true) {
  Object.assign(plannerSettings, decodePlannerSettings(JSON.stringify({ ...plannerSettings, ...next })))
  if (!persistStorage) return true
  try {
    localStorage.setItem(key, JSON.stringify(plannerSettings))
    return true
  } catch {
    return false
  }
}

/**
 * Formats a planner number in the chosen style. Large values drop decimals, small ones keep
 * up to two, so 20.1802 reads 20.18 and 12345.6 reads 12,346.
 */
export function fmt(value: number | undefined, digits?: number, format: NumberFormat = plannerSettings.numberFormat) {
  if (value === undefined || !Number.isFinite(value)) return '—'
  const locale = numberFormats.find(row => row[0] === format)?.[2] ?? 'en-US'
  const size = Math.abs(value)
  const places = digits ?? (size >= 1000 ? 0 : size >= 100 ? 1 : 2)
  // fr-FR groups with a narrow no-break space; show a plain space so the choice reads as labelled.
  return value.toLocaleString(locale, { maximumFractionDigits: places, minimumFractionDigits: 0 }).replace(/[  ]/g, ' ')
}

/** Signed change, for example +14.8% or −120. */
export function signedFmt(value: number, digits?: number) {
  const text = fmt(Math.abs(value), digits)
  return (value > 0 ? '+' : value < 0 ? '−' : '') + text
}

/** Classes for the planner root that apply text size, palette and performance mode. */
export function settingsClasses(settings = plannerSettings) {
  return ['text-' + settings.textSize, 'palette-' + settings.palette, settings.performance ? 'is-performance' : ''].filter(Boolean).join(' ')
}
