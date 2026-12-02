import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import type { MarketHistory } from './market'

export const desktop = isTauri()
export type GameEvent = { kind: 'zone'; name: string; at: number } | { kind: 'level'; level: number; at: number } | { kind: 'death'; at: number }

export function listenNative<T>(name: string, callback: (value: T) => void) {
  if (desktop) return listen<T>(name, event => callback(event.payload))
}

export async function chooseFile(kind: 'log' | 'build') {
  if (!desktop) return null
  return open({ multiple: false, directory: false, filters: kind === 'log' ? [{ name: 'Client log', extensions: ['txt'] }] : [{ name: 'Build Planner', extensions: ['build', 'json'] }] })
}

export type GameBatch = { id: number; reset: boolean; events: GameEvent[] }
export type Inspection = { id: number; text: string | null; zone: string | null }

export const native = {
  setCaptureShortcut: (value: string) => invoke<void>('set_capture_shortcut', { value }),
  watchLog: (path: string | null) => invoke<number | null>('watch_log', { path }),
  build: (path: string) => invoke<string>('read_build', { path }),
  preview: (text: string | null) => invoke<void>('preview_overlay', { text }),
  readInspection: () => invoke<Inspection | null>('read_inspection'),
  showInspection: (id: number) => invoke<void>('show_inspection', { id }),
  dismiss: () => invoke<void>('dismiss_overlay'),
  openPanel: (panel: 'guides' | 'builds') => invoke<void>('open_panel', { panel }),
  workbench: (text: string) => invoke<void>('send_to_workbench', { text }),
  quit: () => invoke<void>('quit_lumina'),
  cachedMarket: () => invoke<MarketHistory | null>('cached_exchange'),
  market: () => invoke<MarketHistory>('exchange_history'),
  reference: (url: string) => desktop ? invoke<void>('open_reference', { url }) : window.open(url, '_blank', 'noopener,noreferrer'),
}
