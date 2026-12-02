import type { Build } from './builds'
import type { Guide } from './guide'
import type { MarketHistory } from './market'
import type { Guardrails } from './upgrade'

export interface JournalEntry {
  at: number
  kind: 'zone' | 'level' | 'death' | 'map' | 'note'
  text: string
}
export interface Session {
  name: string
  startedAt: number
  finishedAt?: number
  entries: JournalEntry[]
}
export interface AppState {
  inspected: string
  baseline: string
  build?: Build
  checked: string[]
  pinned: string[]
  shortcut: string
  logPath: string
  guardrails: Guardrails
  session?: Session
  journalArchive: Session[]
}
const storageKey = 'lumina.v1'
const initial: AppState = { inspected: '', baseline: '', checked: [], pinned: [], shortcut: 'Ctrl+Shift+D', logPath: '', guardrails: {}, journalArchive: [] }

export function readState(): AppState {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (saved && typeof saved === 'object') return { ...initial, ...saved }
  } catch {
    // A damaged local snapshot starts with clean defaults.
  }
  return { ...initial }
}

export const state = readState()

export function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state))
}

export const view = {
  itemDraft: state.inspected,
  baselineDraft: state.baseline,
  itemError: '',
  guide: undefined as Guide | undefined,
  guideGroup: 'All',
  guideQuery: '',
  riskDraft: '',
  riskChecked: false,
  buildFilter: '',
  archiveIndex: -1,
  logWatching: false,
  zone: '',
  bindingError: '',
  market: undefined as MarketHistory | undefined,
  marketBusy: false,
  marketError: '',
  league: '',
  spend: 'CurrencyModValues',
  receive: 'CurrencyAddModToRare',
  quantity: '1',
}
