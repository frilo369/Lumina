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
  const json = (value: unknown) => value === undefined ? null : JSON.stringify(value)
  return {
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
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/**
 * Atomically writes all restored sections to `storage`, rolling back every earlier
 * key if any write fails so partial restores never leave torn workspace data.
 */
export function applyBackupToStorage(decoded: DecodedBackup, storage: StorageLike = localStorage): void {
  const activeCraft =
    decoded.craftLibrary.budgets.find(b => b.id === decoded.craftLibrary.activeId) ??
    decoded.craftLibrary.budgets[0]
  const ops: Array<{ key: string; value: string | null }> = [
    { key: 'lumina.v1', value: JSON.stringify(decoded.state) },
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

  const snapshots = ops.map(op => ({ key: op.key, previous: storage.getItem(op.key) }))
  const applied: Array<{ key: string; previous: string | null }> = []
  try {
    for (let i = 0; i < ops.length; i++) {
      const { key, value } = ops[i]
      applied.push(snapshots[i])
      if (value === null) storage.removeItem(key)
      else storage.setItem(key, value)
    }
    for (const op of ops) {
      if (storage.getItem(op.key) !== op.value) {
        throw new Error('Stored backup data could not be verified on disk.')
      }
    }
  } catch (writeError) {
    let rollbackFailed = false
    for (let i = applied.length - 1; i >= 0; i--) {
      const { key, previous } = applied[i]
      try {
        if (storage.getItem(key) !== previous) {
          if (previous === null) storage.removeItem(key)
          else storage.setItem(key, previous)
        }
        if (storage.getItem(key) !== previous) rollbackFailed = true
      } catch {
        rollbackFailed = true
      }
    }
    const reason = writeError instanceof Error ? writeError.message : 'Storage write failed.'
    if (rollbackFailed) {
      throw new Error(`Could not finish restoring the backup (${reason}), and rolling back previous local storage also failed. Export any intact data before restarting.`)
    }
    throw new Error(`Could not restore the backup (${reason}). Your previous local workspace was restored unchanged.`)
  }
}
