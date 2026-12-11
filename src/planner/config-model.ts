import type { PobSetting, PobValue } from '../intelligence'

/** Configuration tab state kept across renders. */
export const configState = {
  /** Section shown; empty for all sections. */
  section: '',
  query: '',
  changedOnly: false,
}

const bossLabels = new Map([['None', 'Normal'], ['Boss', 'Boss'], ['Pinnacle', 'Pinnacle'], ['Uber', 'Uber']])
const combatToggles = [
  ['conditionEnemyShocked', 'Shocked'], ['conditionEnemyChilled', 'Chilled'], ['conditionEnemyIgnited', 'Ignited'],
  ['conditionEnemyFrozen', 'Frozen'], ['conditionEnemyElectrocuted', 'Electrocuted'],
  ['conditionEnemyArmourBroken', 'Armour Broken'],
  ['conditionEnemyFireExposure', 'Fire Exposure'], ['conditionEnemyColdExposure', 'Cold Exposure'],
  ['conditionEnemyLightningExposure', 'Lightning Exposure'],
  ['conditionEnemyBleeding', 'Enemy Bleeding'], ['conditionEnemyPoisoned', 'Enemy Poisoned'],
  ['conditionEnemyFullLife', 'Enemy Full Life'], ['conditionEnemyLowLife', 'Enemy Low Life'],
  ['conditionFullLife', 'Full Life'], ['conditionLowLife', 'Low Life'],
  ['usePowerCharges', 'Power'], ['useFrenzyCharges', 'Frenzy'], ['useEnduranceCharges', 'Endurance'],
] as const

/** Quick controls are limited to the options PoB2 exposes for the current build. */
export function configQuickControls(settings: PobSetting[]) {
  const enemy = settings.find(row => row.key === 'enemyIsBoss' && row.kind === 'list')
  const boss = enemy && {
    key: enemy.key,
    active: enemy.value ?? enemy.default,
    choices: (enemy.choices ?? []).map(choice => ({ ...choice, label: bossLabels.get(String(choice.value)) ?? choice.label })),
  }
  const toggles = combatToggles.flatMap(([key, label]) => {
    const row = settings.find(row => row.key === key && row.kind === 'check')
    return row ? [{ key, label, active: Boolean(row.value ?? row.default) }] : []
  })
  return { boss, toggles }
}

/** Whether an option differs from PoB2's default, the same rule PoB2 uses to highlight it. */
export function settingChanged(row: PobSetting) {
  if (row.value === undefined || row.value === row.default) return false
  if (row.kind === 'text') return String(row.value).trim() !== String(row.default ?? '').trim()
  if (row.kind === 'check') return Boolean(row.value) !== Boolean(row.default)
  return true
}

/** Sections in PoB2's order, with how many options each shows and how many are changed. */
export function configSections(settings: PobSetting[]) {
  const sections: { name: string; count: number; changed: number }[] = []
  for (const row of settings) {
    let section = sections.find(entry => entry.name === row.section)
    if (!section) sections.push(section = { name: row.section, count: 0, changed: 0 })
    section.count++
    if (settingChanged(row)) section.changed++
  }
  return sections
}

/** Options after the section, search and changed-only filters. */
export function configRows(settings: PobSetting[], state: { section: string; query: string; changedOnly: boolean }) {
  const tokens = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return settings.filter(row => {
    if (state.section && row.section !== state.section) return false
    if (state.changedOnly && !settingChanged(row)) return false
    const haystack = (row.label + ' ' + row.section + ' ' + (row.tip ?? '') + ' ' + row.key).toLowerCase()
    return tokens.every(token => haystack.includes(token))
  })
}

const numberKinds = new Set(['count', 'countAllowZero', 'integer', 'float'])
export const isNumberSetting = (row: PobSetting) => numberKinds.has(row.kind)

/**
 * Reads a control's value the way PoB2 validates it. `undefined` resets the option to PoB2's default;
 * a string result is a message for the player.
 */
export function parseSetting(row: PobSetting, raw: string | boolean): { value: PobValue | undefined } | string {
  if (row.kind === 'check') return { value: Boolean(raw) }
  if (row.kind === 'list') {
    const choice = (row.choices ?? []).find(entry => JSON.stringify(entry.value) === raw)
    return choice ? { value: choice.value } : 'Choose one of PoB2’s options.'
  }
  if (row.kind === 'text') {
    const text = String(raw).replace(/\r\n/g, '\n')
    return text.length > 20000 ? 'Keep custom modifiers under 20,000 characters.' : { value: text }
  }
  if (!isNumberSetting(row)) return 'Lumina cannot edit this option yet.'
  const text = String(raw).trim()
  if (!text) return { value: undefined }
  const value = Number(text)
  if (!Number.isFinite(value)) return 'Enter a number.'
  if (row.kind !== 'float' && !Number.isInteger(value)) return 'Enter a whole number.'
  if (row.kind === 'count' && value <= 0) return 'Enter a number above zero, or clear the field for the default.'
  if ((row.kind === 'countAllowZero' || row.kind === 'float') && value < 0) return 'Enter zero or more.'
  return { value }
}

/** Short text for a value, using the list's label where there is one. */
export function settingText(row: PobSetting, value: PobValue | undefined) {
  if (value === undefined) return 'default'
  if (row.kind === 'check') return value ? 'on' : 'off'
  if (row.kind === 'list') return row.choices?.find(entry => entry.value === value)?.label ?? String(value)
  if (row.kind === 'text') return String(value).trim() ? String(value).trim().split('\n').length + ' lines' : 'empty'
  return String(value)
}
