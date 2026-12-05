import { decodeCraftLibrary, type CraftLibrary } from './craft-budget'
import { decodeRecentItems, type RecentItem } from './inspection-history'
import { decodePreferences, type Preferences } from './intelligence'
import { readFilterConfig, type FilterConfig } from './loot-filter'
import { parseMarketWatch, type MarketPair } from './market'
import { decodeState, type AppState } from './state'

export interface LuminaBackup {
  version: 1
  exportedAt: string
  state: AppState
  intelligence: Preferences
  craftLibrary: CraftLibrary
  filterConfig: FilterConfig
  exchangeWatch: MarketPair[]
  recentItems: string[]
}

export interface DecodedBackup {
  state: AppState
  intelligence: Preferences
  craftLibrary: CraftLibrary
  filterConfig: FilterConfig
  exchangeWatch: MarketPair[]
  recentItems: RecentItem[]
}

const maxBackupSize = 3_000_000

export function encodeBackup(data: Omit<LuminaBackup, 'version' | 'exportedAt'>): string {
  const bundle: LuminaBackup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  }
  return JSON.stringify(bundle, null, 2)
}

export function decodeBackup(raw: string): DecodedBackup {
  if (!raw || raw.length > maxBackupSize) throw new Error('Choose a Lumina backup JSON file up to 3 MB.')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('This file is not a Lumina backup.')
  }
  const obj = parsed as Record<string, unknown>
  if (obj.version !== 1 || !obj.state || typeof obj.state !== 'object' || Array.isArray(obj.state)) {
    throw new Error('This file is not a supported Lumina backup (expected version 1).')
  }
  const json = (value: unknown) => value === undefined ? null : JSON.stringify(value)
  return {
    state: decodeState(json(obj.state)),
    intelligence: decodePreferences(json(obj.intelligence)),
    craftLibrary: decodeCraftLibrary(json(obj.craftLibrary), json(obj.craftBudget)),
    filterConfig: readFilterConfig(json(obj.filterConfig)),
    exchangeWatch: parseMarketWatch(json(obj.exchangeWatch)),
    recentItems: decodeRecentItems(json(obj.recentItems)),
  }
}
