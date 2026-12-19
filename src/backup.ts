import { writeLocalStores, type StorageLike } from './storage'
export type { StorageLike } from './storage'
import { decodeCraftLibrary, type CraftLibrary } from './craft-budget'
import { decodeRecentItems, type RecentItem } from './inspection-history'
import { decodePreferences, type Preferences } from './intelligence'
import { parseMarketWatch, type MarketPair } from './market'
import { decodePlannerSettings, type PlannerSettings } from './planner/settings'
import { decodeState, type AppState } from './state'
import { decodeUpgradeGoals, type UpgradeGoal } from './upgrade-goal'

export interface LuminaBackup {
  version: 2
  exportedAt: string
  state: AppState
  intelligence: Preferences
  craftLibrary: CraftLibrary
  exchangeWatch: MarketPair[]
  recentItems: string[]
  upgradeGoals: UpgradeGoal[]
  plannerSettings?: PlannerSettings
  ui?: { sidebarCollapsed: boolean }
}

export interface DecodedBackup {
  version: 1 | 2
  state: AppState
  intelligence: Preferences
  craftLibrary: CraftLibrary
  exchangeWatch: MarketPair[]
  recentItems: RecentItem[]
  upgradeGoals: UpgradeGoal[]
  plannerSettings?: PlannerSettings
  ui?: { sidebarCollapsed: boolean }
}

export const MAX_BACKUP_BYTES = 3_000_000

const utf8Encoder = new TextEncoder()

export function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function encodeBackup(
  data: Omit<LuminaBackup, 'version' | 'exportedAt' | 'upgradeGoals'> & {
    upgradeGoals?: UpgradeGoal[]
  },
): string {
  const bundle: LuminaBackup = {
    version: 2,
    exportedAt: new Date().toISOString(),
    ...data,
    upgradeGoals: data.upgradeGoals ?? [],
  }
  const pretty = JSON.stringify(bundle, null, 2)
  if (utf8ByteLength(pretty) <= MAX_BACKUP_BYTES) return pretty
  const compact = JSON.stringify(bundle)
  if (utf8ByteLength(compact) <= MAX_BACKUP_BYTES) return compact
  throw new Error('This backup exceeds Lumina’s 3 MB UTF-8 export limit. Remove old journal archives or saved candidates and try again.')
}

export function decodeBackup(raw: string): DecodedBackup {
  if (!raw || utf8ByteLength(raw) > MAX_BACKUP_BYTES) {
    throw new Error('Choose a Lumina backup JSON file up to 3 MB.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!isPlainObject(parsed)) {
    throw new Error('This file is not a Lumina backup.')
  }
  const obj = parsed
  if ((obj.version !== 1 && obj.version !== 2) || !isPlainObject(obj.state)) {
    throw new Error('This file is not a supported Lumina backup (expected version 1 or 2).')
  }
  if (obj.intelligence !== undefined && !isPlainObject(obj.intelligence)) {
    throw new Error('Backup preferences section is corrupted.')
  }
  if (obj.craftLibrary !== undefined && !isPlainObject(obj.craftLibrary)) {
    throw new Error('Backup craft library section is corrupted.')
  }
  if (obj.craftBudget !== undefined && !isPlainObject(obj.craftBudget)) {
    throw new Error('Backup craft budget section is corrupted.')
  }
  if (obj.exchangeWatch !== undefined && !Array.isArray(obj.exchangeWatch)) {
    throw new Error('Backup Exchange watchlist section is corrupted.')
  }
  if (obj.recentItems !== undefined && !Array.isArray(obj.recentItems)) {
    throw new Error('Backup recent inspections section is corrupted.')
  }
  if (obj.upgradeGoals !== undefined && !Array.isArray(obj.upgradeGoals)) {
    throw new Error('Backup upgrade goals section is corrupted.')
  }
  if (obj.plannerSettings !== undefined && !isPlainObject(obj.plannerSettings)) {
    throw new Error('Backup Build Planner settings section is corrupted.')
  }
  if (obj.ui !== undefined && !isPlainObject(obj.ui)) {
    throw new Error('Backup layout settings section is corrupted.')
  }
  // Startup recovery can fall back to clean defaults. A restore would overwrite the
  // current workspace with those defaults, so validate the export envelope first.
  const state = obj.state
  if (obj.version === 1) {
    const legacyKeys = new Set([...Object.keys(decodeState(null)), 'baseline', 'guardrails', 'checked'])
    if (!Object.keys(state).some(key => legacyKeys.has(key))) {
      throw new Error('This Lumina backup has no workspace data. Choose another export.')
    }
  }
  const json = (value: unknown) => value === undefined ? null : JSON.stringify(value)
  const decoded: DecodedBackup = {
    version: obj.version,
    state: decodeState(json(obj.state)),
    intelligence: decodePreferences(json(obj.intelligence)),
    craftLibrary: decodeCraftLibrary(json(obj.craftLibrary), json(obj.craftBudget)),
    exchangeWatch: parseMarketWatch(json(obj.exchangeWatch)),
    recentItems: decodeRecentItems(json(obj.recentItems)),
    upgradeGoals: decodeUpgradeGoals(json(obj.upgradeGoals)),
    ...(obj.plannerSettings !== undefined ? { plannerSettings: decodePlannerSettings(json(obj.plannerSettings)) } : {}),
    ...(obj.ui !== undefined ? { ui: { sidebarCollapsed: obj.ui.sidebarCollapsed === true } } : {}),
  }
  // Startup decoders recover valid rows from partial stores. During a restore,
  // losing a row would overwrite the user's good copy with incomplete data.
  if (obj.version === 2) {
    const sameCount = (raw: unknown, rows: readonly unknown[]): raw is unknown[] =>
      Array.isArray(raw) && raw.length === rows.length
    const budgets = obj.craftLibrary?.budgets
    const campaigns = decoded.state.campaigns
    const sessions = decoded.state.journalArchive
    const intactSession = (row: unknown, session: AppState['session']) =>
      isPlainObject(row) && session && sameCount(row.entries, session.entries)
    if (!sameCount(state.gear, decoded.state.gear) ||
        !sameCount(state.campaigns, campaigns) ||
        state.campaigns.some((row, i) => !isPlainObject(row) ||
          row.id !== campaigns[i].id || row.name !== campaigns[i].name ||
          !sameCount(row.checked, campaigns[i].checked)) ||
        (state.session !== undefined && !intactSession(state.session, decoded.state.session)) ||
        (state.journalArchive !== undefined && (!sameCount(state.journalArchive, sessions) ||
          state.journalArchive.some((row, i) => !intactSession(row, sessions[i])))) ||
        !sameCount(state.pinned, decoded.state.pinned) ||
        state.inspected !== decoded.state.inspected ||
        !sameCount(obj.intelligence?.characters, decoded.intelligence.characters) ||
        !sameCount(obj.recentItems, decoded.recentItems) ||
        !sameCount(obj.exchangeWatch, decoded.exchangeWatch) ||
        !sameCount(obj.upgradeGoals, decoded.upgradeGoals) ||
        !sameCount(budgets, decoded.craftLibrary.budgets) ||
        budgets.some((row, i) => !isPlainObject(row) ||
          typeof row.name !== 'string' || !row.name.trim() ||
          !sameCount(row.materials, decoded.craftLibrary.budgets[i].materials))) {
      throw new Error('This Lumina backup is incomplete or damaged. Some saved entries could not be restored.')
    }
  }
  return decoded
}

/**
 * Atomically writes all restored sections to `storage`, rolling back every earlier
 * key if any write fails so partial restores never leave torn workspace data.
 */
export function applyBackupToStorage(decoded: DecodedBackup, storage: StorageLike = localStorage): void {
  // Match replaceState: game-copy preferences belong to this installation.
  const { ninjaOnCurrencyCopy, priceCheckOnGameCopy } = decodeState(storage.getItem('lumina.v1'))
  const activeCraft =
    decoded.craftLibrary.budgets.find(b => b.id === decoded.craftLibrary.activeId) ??
    decoded.craftLibrary.budgets[0]
  const ops: Array<{ key: string; value: string | null }> = [
    { key: 'lumina.v1', value: JSON.stringify({ ...decoded.state, ninjaOnCurrencyCopy, priceCheckOnGameCopy }) },
    { key: 'lumina.intelligence.v1', value: JSON.stringify(decoded.intelligence) },
    { key: 'lumina.craft-library.v1', value: JSON.stringify(decoded.craftLibrary) },
    { key: 'lumina.craft-budget.v1', value: activeCraft ? JSON.stringify(activeCraft) : null },
    { key: 'lumina.exchange-watch.v1', value: JSON.stringify(decoded.exchangeWatch) },
    { key: 'lumina.recent-items.v1', value: decoded.recentItems.length ? JSON.stringify(decoded.recentItems.map(entry => entry.text)) : null },
    { key: 'lumina.upgrade-goals.v1', value: JSON.stringify(decoded.upgradeGoals.slice(0, 24)) },
  ]
  if (decoded.plannerSettings !== undefined) {
    ops.push({ key: 'lumina.planner.ui.v1', value: JSON.stringify(decoded.plannerSettings) })
  }
  if (decoded.ui !== undefined) {
    ops.push({ key: 'lumina.ui.v1', value: JSON.stringify({ sidebarCollapsed: decoded.ui.sidebarCollapsed }) })
  }

  writeLocalStores(storage, ops, 'restore the backup')
}
