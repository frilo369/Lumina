import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import type { MarketHistory } from './market'
import type { BaselineSlot } from './gear'
import type { CatalogEntry, CatalogInspection, CatalogResult, CatalogPage, CatalogPoolRow, EconomyLeague, EconomySnapshot, PobImport, PobReport, PobScenario } from './intelligence'

export const desktop = isTauri()
export type GameEvent = { kind: 'zone'; name: string; at: number } | { kind: 'level'; level: number; at: number } | { kind: 'death'; at: number }

export function listenNative<T>(name: string, callback: (value: T) => void) {
  if (desktop) return listen<T>(name, event => callback(event.payload))
}

export async function chooseFile(kind: 'log' | 'build') {
  if (!desktop) return null
  return open({ multiple: false, directory: false, filters: kind === 'log' ? [{ name: 'Client log', extensions: ['txt'] }] : [{ name: 'Path of Exile 2 builds', extensions: ['build', 'json', 'xml', 'txt'] }] })
}

export type GameBatch = { id: number; reset: boolean; events: GameEvent[] }
export type ZoneUpdate = { revision: number; name: string | null }
export type Inspection = { id: number; text: string | null; zone: ZoneUpdate }
export type WorkbenchSelection = { text: string; slot: number | null; league?: string | null; dest?: 'price-check' | 'gear' | 'baselines' | null }
export interface OverlayMarketBundle { market: MarketHistory | null; snapshots: EconomySnapshot[]; league: string; warning?: string }
export interface TradeLeague { id: string; text: string }
export interface TradeRateLimit { remaining: number; limit: number; window_secs: number; cooldown_secs: number }
export interface TradeListing {
  id: string
  price_amount: number | null
  price_currency: string | null
  price_type: string | null
  indexed: string | null
  account: string
  character: string | null
  online: boolean
  afk: boolean
  instant_buyout: boolean
  fee: number | null
  whisper: string | null
  item_name: string
  item_base: string
  rarity: string
  ilvl: number | null
  corrupted: boolean
  sockets: number
  quality: number | null
  dps: number | null
  pdps: number | null
  edps: number | null
  armour: number | null
  evasion: number | null
  energy_shield: number | null
  block: number | null
  spirit: number | null
  implicit_mods: string[]
  enchant_mods: string[]
  fractured_mods: string[]
  desecrated_mods: string[]
  crafted_mods: string[]
  explicit_mods: string[]
  rune_mods: string[]
  matched_hashes: string[]
}
export interface TradePriceCheckResult {
  query_id: string
  trade_url: string
  league: string
  total: number
  fetched_at: number
  listings: TradeListing[]
  more_ids: string[]
  cached: boolean
  rate_limit: TradeRateLimit
  rate_limited_secs: number | null
}
export interface TradeFetchMoreResult {
  listings: TradeListing[]
  rate_limit: TradeRateLimit
  rate_limited_secs: number | null
}

export interface LogStatusUpdate {
  id: number
  status: 'watching' | 'waiting' | 'retrying' | 'error' | 'stopped'
  message: string
}

export const native = {
  setCaptureShortcut: (value: string) => invoke<void>('set_capture_shortcut', { value }),
  setEconomyShortcut: (shortcut: string) => invoke<void>('set_economy_shortcut', { shortcut }),
  openOverlayTab: (tab: 'item' | 'currency' | 'field' | 'build') => invoke<void>('open_overlay_tab', { tab }),
  /** From the inspector: records its current tab natively without re-opening it. */
  syncOverlayTab: (tab: 'item' | 'currency' | 'field' | 'build') => invoke<void>('open_overlay_tab', { tab }),
  setOverlayPinned: (pinned: boolean) => invoke<boolean>('set_overlay_pinned', { pinned }),
  moveOverlayBy: (dx: number, dy: number) => invoke<boolean>('move_overlay_by', { dx, dy }),
  resetOverlayPosition: () => invoke<void>('reset_overlay_position'),
  overlayMarketBundle: (proxy?: string, league?: string) => invoke<OverlayMarketBundle>('overlay_market_bundle', { proxy, league }),
  refreshOverlayEconomy: (proxy?: string, league?: string, force = false) => invoke<OverlayMarketBundle>('refresh_overlay_economy', { proxy, league, force }),
  watchLog: (path: string | null) => invoke<number | null>('watch_log', { path }),
  detectLog: () => invoke<{ path: string; label: string; modified: number }[]>('detect_client_log'),
  build: (path: string) => invoke<string>('read_build', { path }),
  preview: (text: string | null) => invoke<void>('preview_overlay', { text }),
  readInspection: () => invoke<Inspection | null>('read_inspection'),
  showInspection: (id: number) => invoke<void>('show_inspection', { id }),
  focusOverlayInput: () => invoke<void>('focus_overlay_input'),
  releaseOverlayInput: () => invoke<void>('release_overlay_input'),
  dismiss: () => invoke<void>('dismiss_overlay'),
  openPanel: (panel: 'guides' | 'builds' | 'exchange' | 'settings') => invoke<void>('open_panel', { panel }),
  workbench: (text: string, slot?: BaselineSlot, opts?: { league?: string; dest?: 'price-check' | 'gear' | 'baselines' }) =>
    invoke<void>('send_to_workbench', { text, slot, league: opts?.league, dest: opts?.dest }),
  quit: () => invoke<void>('quit_lumina'),
  cachedMarket: () => invoke<MarketHistory | null>('cached_exchange'),
  market: () => invoke<MarketHistory>('exchange_history'),
  catalogInfo: () => invoke<{ patch: string; generated: string; records: number }>('catalog_info'),
  catalogLivePatch: () => invoke<string>('catalog_live_patch'),
  catalogSearch: (query: string) => invoke<CatalogEntry[]>('catalog_search', { query }),
  catalogBrowse: (query: string, kind: string, offset: number) => invoke<CatalogPage>('catalog_browse', { query, kind, offset }),
  catalogPool: (id: string, level: number, side: string) => invoke<CatalogPoolRow[]>('catalog_pool', { id, level, side }),
  catalogInspect: (input: CatalogInspection) => invoke<CatalogResult>('catalog_inspect', { input }),
  marketLeagues: (proxy: string, online: boolean) => invoke<EconomyLeague[]>('market_leagues', { proxy, online }),
  marketSnapshot: (proxy: string, league: string, category: string, online: boolean, name?: string) =>
    invoke<EconomySnapshot | null>('market_snapshot', { proxy, league, category, online, name }),
  tradeLeagues: () => invoke<TradeLeague[]>('trade_leagues'),
  tradePriceCheck: (league: string, query: Record<string, unknown>, maxListings?: number, force?: boolean) =>
    invoke<TradePriceCheckResult>('trade_price_check', { league, query, maxListings, force }),
  tradeFetchMore: (league: string, queryId: string, ids: string[]) =>
    invoke<TradeFetchMoreResult>('trade_fetch_more', { league, queryId, ids }),
  importPob: (text: string) => invoke<PobImport>('import_pob', { text }),
  newPob: (characterClass: string, level: number) => invoke<PobImport>('new_pob', { class: characterClass, level }),
  calculatePob: (id: string, item?: string, slot?: string) => invoke<PobReport>('calculate_pob', { id, item, slot }),
  comparePob: (text: string) => invoke<PobReport>('compare_pob', { text }),
  simulatePob: (id: string, scenario: PobScenario) => invoke<PobReport>('calculate_pob', { id, scenario }),
  savePobVariant: (id: string, scenario: PobScenario) => invoke<PobImport>('save_pob_variant', { id, scenario }),
  exportPob: (id: string, shareCode: boolean) => invoke<string>('export_pob', { id, shareCode }),
  deletePob: (id: string) => invoke<void>('delete_pob', { id }),
  openPobEditor: (id?: string, name?: string) => invoke<void>('open_pob_editor', { id, name }),
  reference: (url: string) => desktop ? invoke<void>('open_reference', { url }) : window.open(url, '_blank', 'noopener,noreferrer'),
}
