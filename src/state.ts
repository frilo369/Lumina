import type { Build } from './builds'
import type { Guide } from './guide'
import type { MarketHistory } from './market'
import { baselineKey, isBaselineSlot, matchingBaseline, readBaseline, sortBaselines, type BaselineSlot, type GearBaseline } from './gear'
import { isComparableGear, itemClassKey, type Item } from './items'
import { guardrailStats, type Guardrails } from './upgrade'

export interface Valuation {
  league: string
  currency: string
  amount: number
  observedAt: number
}

export interface JournalEntry {
  at: number
  kind: 'zone' | 'level' | 'death' | 'map' | 'note' | 'loot' | 'expense'
  text: string
  value?: Valuation
}
export interface Session {
  name: string
  startedAt: number
  finishedAt?: number
  entries: JournalEntry[]
}
export interface AppState {
  inspected: string
  inspectOnPaste: boolean
  keepRecentItems: boolean
  gear: GearBaseline[]
  comparisonSlots: Partial<Record<string, BaselineSlot>>
  build?: Build
  campaigns: Campaign[]
  campaignId: string
  pinned: string[]
  shortcut: string
  logPath: string
  session?: Session
  journalArchive: Session[]
}
const storageKey = 'lumina.v1'
const initial = { inspected: '', shortcut: 'Ctrl+Shift+D', logPath: '' }

export interface Campaign {
  id: string
  name: string
  checked: string[]
  atlas?: string[]
}

export function activeCampaign(saved: AppState): Campaign {
  return saved.campaigns.find(entry => entry.id === saved.campaignId) ?? saved.campaigns[0]
}

function campaignName(saved: AppState, name: string, except?: string) {
  const label = name.trim()
  if (!label || label.length > 40) throw new Error('Enter a character name up to 40 characters.')
  if (saved.campaigns.some(entry => entry.id !== except && entry.name.toLowerCase() === label.toLowerCase())) {
    throw new Error('A checklist with that name already exists.')
  }
  return label
}

export function addCampaign(saved: AppState, name: string, id: string) {
  if (saved.campaigns.length >= 20) throw new Error('Lumina can keep up to 20 campaign checklists.')
  saved.campaigns.push({ id, name: campaignName(saved, name), checked: [] })
  saved.campaignId = id
}

export function renameCampaign(saved: AppState, name: string) {
  const current = activeCampaign(saved)
  current.name = campaignName(saved, name, current.id)
}

export function removeCampaign(saved: AppState) {
  if (saved.campaigns.length <= 1) throw new Error('Keep at least one campaign checklist.')
  const index = saved.campaigns.indexOf(activeCampaign(saved))
  saved.campaigns.splice(index, 1)
  saved.campaignId = saved.campaigns[Math.min(index, saved.campaigns.length - 1)].id
}

function savedThresholds(value: unknown): Guardrails {
  const guardrails: Guardrails = {}
  const input = object(value)
  for (const key of guardrailStats) {
    const { current, minimum } = object(input[key])
    if (typeof current === 'number' && typeof minimum === 'number' &&
      Number.isInteger(current) && Number.isInteger(minimum) && current >= -1000 && minimum >= -1000 && current <= 5000 && minimum <= 5000) {
      guardrails[key] = { current, minimum }
    }
  }
  return guardrails
}

export function preferredBaseline(saved: AppState, item: Pick<Item, 'itemClass'> | undefined) {
  if (!item || !isComparableGear(item)) return undefined
  const slot = saved.comparisonSlots[itemClassKey(item)]
  return (slot === undefined ? undefined : matchingBaseline(saved.gear, item, slot)) ?? matchingBaseline(saved.gear, item)
}

function savedGear(saved: Record<string, unknown>): GearBaseline[] {
  const candidates = Array.isArray(saved.gear)
    ? saved.gear
    : [{ text: saved.baseline, thresholds: saved.guardrails }]
  const gear: GearBaseline[] = []
  const keys = new Set<string>()
  for (const value of candidates) {
    const row = object(value)
    const text = boundedText(row.text, 65536)
    const slot = row.slot ?? 1
    if (!text || !isBaselineSlot(slot)) continue
    const entry = readBaseline(text, slot, savedThresholds(row.thresholds))
    if (!entry) continue
    const key = baselineKey(entry)
    if (keys.has(key)) continue
    keys.add(key)
    gear.push(entry)
  }
  return gear.sort(sortBaselines)
}

function savedCampaigns(saved: Record<string, unknown>): Campaign[] {
  const candidates: unknown[] = Array.isArray(saved.campaigns) ? saved.campaigns.slice(0, 20) : []
  const campaigns: Campaign[] = []
  const ids = new Set<string>()
  const names = new Set<string>()
  for (const value of candidates) {
    const row = object(value)
    const id = boundedText(row.id, 100)
    const name = boundedText(row.name, 40)?.trim()
    if (!id || !name || ids.has(id) || names.has(name.toLowerCase())) continue
    ids.add(id)
    names.add(name.toLowerCase())
    const atlas = stringList(row.atlas)
    campaigns.push({ id, name, checked: stringList(row.checked), ...(atlas.length ? { atlas } : {}) })
  }
  return campaigns.length ? campaigns : [{ id: 'default', name: 'My first character', checked: stringList(saved.checked) }]
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.slice(0, 200).filter((item): item is string => typeof item === 'string' && item.length < 100))] : []
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function boundedText(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length <= max ? value : undefined
}

function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15
}

function savedSession(value: unknown): Session | undefined {
  const source = object(value)
  const name = boundedText(source.name, 80)
  if (!name || !timestamp(source.startedAt) || !Array.isArray(source.entries)) return undefined
  const entries = source.entries.slice(-1000).flatMap<JournalEntry>(entry => {
    const row = object(entry)
    const text = boundedText(row.text, 280)
    const kind = row.kind
    if (!text || !timestamp(row.at)) return []
    if (kind === 'zone' || kind === 'level' || kind === 'death' || kind === 'map' || kind === 'note') return [{ at: row.at, kind, text }]
    const value = object(row.value)
    const league = boundedText(value.league, 80)
    const currency = boundedText(value.currency, 100)
    if ((kind === 'loot' || kind === 'expense') && league && currency && typeof value.amount === 'number' &&
      Number.isFinite(value.amount) && value.amount > 0 && value.amount <= 1e15 && timestamp(value.observedAt)) {
      return [{ at: row.at, kind, text, value: { league, currency, amount: value.amount, observedAt: value.observedAt } }]
    }
    return []
  })
  return { name, startedAt: source.startedAt, finishedAt: timestamp(source.finishedAt) ? source.finishedAt : undefined, entries }
}

function savedBuild(value: unknown): Build | undefined {
  const source = object(value)
  const name = boundedText(source.name, 80)
  if (!name || !Array.isArray(source.goals)) return undefined
  const ids = new Set<string>()
  const goals = source.goals.slice(0, 1500).flatMap<Build['goals'][number]>(entry => {
    const row = object(entry)
    const id = boundedText(row.id, 100)
    const label = boundedText(row.label, 240)
    const category = row.category
    if (!id || ids.has(id) || !label || (category !== 'Passive' && category !== 'Gem' && category !== 'Gear' && category !== 'Custom')) return []
    ids.add(id)
    const level = typeof row.level === 'number' && Number.isInteger(row.level) && row.level >= 0 && row.level <= 100 ? row.level : undefined
    return [{ id, category, label, level, done: row.done === true, detail: boundedText(row.detail, 480) }]
  })
  return { name, goals, author: boundedText(source.author, 80), ascendancy: boundedText(source.ascendancy, 60) }
}

export function decodeState(raw: string | null): AppState {
  let saved: Record<string, unknown> = {}
  if (raw) {
    try { saved = object(JSON.parse(raw)) } catch { /* Use clean defaults. */ }
  }
  const campaigns = savedCampaigns(saved)
  const campaignId = campaigns.find(entry => entry.id === saved.campaignId)?.id ?? campaigns[0].id
  const gear = savedGear(saved)
  const slots = object(saved.comparisonSlots)
  const comparisonSlots = Object.fromEntries(gear.flatMap(entry => {
    const key = itemClassKey(entry)
    return isComparableGear(entry) && slots[key] === entry.slot ? [[key, entry.slot] as const] : []
  }))
  return {
    gear, comparisonSlots, campaigns, campaignId,
    inspected: boundedText(saved.inspected, 65536) ?? initial.inspected,
    inspectOnPaste: saved.inspectOnPaste !== false,
    keepRecentItems: saved.keepRecentItems !== false,
    shortcut: boundedText(saved.shortcut, 35) ?? initial.shortcut,
    logPath: boundedText(saved.logPath, 32768) ?? initial.logPath,
    pinned: stringList(saved.pinned),
    build: savedBuild(saved.build), session: savedSession(saved.session),
    journalArchive: Array.isArray(saved.journalArchive) ? saved.journalArchive.slice(0, 10).flatMap(entry => savedSession(entry) ?? []) : [],
  }
}

export function readState(): AppState {
  try { return decodeState(localStorage.getItem(storageKey)) } catch { return decodeState(null) }
}

export const state = typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'overlay'
  ? decodeState(null) : readState()

export function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state))
}

export function journalSession() {
  return state.journalArchive[view.archiveIndex] ?? state.session
}

export function editedBaseline(item: Item | undefined) {
  return view.gearEditor === undefined ? preferredBaseline(state, item) : state.gear.find(entry => baselineKey(entry) === view.gearEditor)
}

export const view = {
  itemDraft: state.inspected,
  recentOpen: false,
  baselineDraft: undefined as string | undefined,
  baselineSlot: undefined as BaselineSlot | undefined,
  gearEditor: undefined as string | undefined,
  thresholdsOpen: false,
  campaignError: '',
  itemError: '',
  baselineError: '',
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
  exchangeQuery: '',
  exchangeTarget: '',
  league: '',
  spend: 'CurrencyModValues',
  receive: 'CurrencyAddModToRare',
  quantity: '1',
}
