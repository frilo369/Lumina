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
export type WorkbenchSelection = { text: string; slot: number | null }
export interface OverlayMarketBundle { market: MarketHistory | null; snapshots: EconomySnapshot[]; league: string; warning?: string }

export const native = {
  setCaptureShortcut: (value: string) => invoke<void>('set_capture_shortcut', { value }),
  setEconomyShortcut: (shortcut: string) => invoke<void>('set_economy_shortcut', { shortcut }),
  openOverlayTab: (tab: 'item' | 'currency' | 'field' | 'build') => invoke<void>('open_overlay_tab', { tab }),
  /** From the inspector: records its current tab natively without re-opening it. */
  syncOverlayTab: (tab: 'item' | 'currency' | 'field' | 'build') => invoke<void>('open_overlay_tab', { tab }),
  setOverlaySize: (size: 'small' | 'medium' | 'large') => invoke<void>('set_overlay_size', { size }),
  overlayMarketBundle: (proxy?: string, league?: string) => invoke<OverlayMarketBundle>('overlay_market_bundle', { proxy, league }),
  refreshOverlayEconomy: (proxy?: string, league?: string, force = false) => invoke<OverlayMarketBundle>('refresh_overlay_economy', { proxy, league, force }),
  watchLog: (path: string | null) => invoke<number | null>('watch_log', { path }),
  build: (path: string) => invoke<string>('read_build', { path }),
  preview: (text: string | null) => invoke<void>('preview_overlay', { text }),
  readInspection: () => invoke<Inspection | null>('read_inspection'),
  showInspection: (id: number) => invoke<void>('show_inspection', { id }),
  focusOverlayInput: () => invoke<void>('focus_overlay_input'),
  dismiss: () => invoke<void>('dismiss_overlay'),
  openPanel: (panel: 'guides' | 'builds' | 'exchange' | 'settings') => invoke<void>('open_panel', { panel }),
  workbench: (text: string, slot?: BaselineSlot) => invoke<void>('send_to_workbench', { text, slot }),
  quit: () => invoke<void>('quit_lumina'),
  saveFilter: (name: string, content: string) => invoke<string>('save_loot_filter', { name, content }),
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
