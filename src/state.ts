import type { Build } from './builds'
import type { Guide } from './guide'
import type { MarketHistory } from './market'
import { baselineKey, isBaselineSlot, matchingBaseline, readBaseline, saveBaseline, sortBaselines, type BaselineSlot, type GearBaseline } from './gear'
import { isComparableGear, itemClassKey, type Item } from './items'
import { guardrailStats, type Guardrails } from './upgrade'

export type ValuationSource = 'exchange' | 'poe.ninja' | 'trade-asking' | 'manual' | 'mixed'

export interface Valuation {
  league: string
  currency: string
  amount: number
  observedAt: number
  source?: ValuationSource
}

export interface JournalEntry {
  at: number
  kind: 'zone' | 'level' | 'death' | 'map' | 'map-end' | 'note' | 'loot' | 'expense'
  text: string
  timed?: true
  value?: Valuation
}
export const MAX_SESSION_ENTRIES = 1000
export const MAX_ARCHIVE_SESSIONS = 10
export const MAX_ARCHIVE_BYTES = 400_000

export interface Session {
  name: string
  startedAt: number
  finishedAt?: number
  entries: JournalEntry[]
  dropped?: number
  droppedTotals?: boolean
}

export function affectsSessionTotals(entry: Pick<JournalEntry, 'kind' | 'value'>) {
  return entry.kind === 'map' || entry.kind === 'death' || Boolean(entry.value)
}

export function appendSessionEntries(session: Session, incoming: JournalEntry[]) {
  const current = incoming.filter(entry => entry.at >= session.startedAt)
  if (!current.length) return { added: 0, dropped: 0, affectedTotals: false }
  const combined = [...session.entries, ...current]
  const overflow = Math.max(0, combined.length - MAX_SESSION_ENTRIES)
  let affectedTotals = false
  if (overflow > 0) {
    const trimmed = combined.slice(0, overflow)
    affectedTotals = trimmed.some(affectsSessionTotals)
    session.dropped = (session.dropped ?? 0) + overflow
    if (affectedTotals) session.droppedTotals = true
    session.entries = combined.slice(overflow)
  } else {
    session.entries = combined
  }
  return { added: current.length, dropped: overflow, affectedTotals }
}

export interface SessionValuationRow {
  league: string
  currency: string
  loot: number
  expense: number
  net: number
  count: number
  netPerHour?: number
  netPerMap?: number
  bySource: Partial<Record<ValuationSource | 'saved', { loot: number; expense: number; net: number; count: number }>>
}

export function sessionPaceMetrics(session: Session, now = Date.now()) {
  const elapsedMs = Math.max(0, (session.finishedAt ?? now) - session.startedAt)
  const maps = session.entries.filter(entry => entry.kind === 'map').length
  const deaths = session.entries.filter(entry => entry.kind === 'death').length
  const mapsPerHour = maps > 0 && elapsedMs >= 60_000 ? maps / (elapsedMs / 3_600_000) : undefined
  const groups = new Map<string, SessionValuationRow>()
  for (const entry of session.entries) {
    if (!entry.value) continue
    const { league, currency, amount: value, source } = entry.value
    const key = JSON.stringify([league, currency])
    const row = groups.get(key) ?? { league, currency, loot: 0, expense: 0, net: 0, count: 0, bySource: {} }
    const srcKey = source ?? 'saved'
    const bucket = row.bySource[srcKey] ?? { loot: 0, expense: 0, net: 0, count: 0 }
    if (entry.kind === 'loot') {
      row.loot += value
      row.count++
      bucket.loot += value
      bucket.count++
    }
    if (entry.kind === 'expense') {
      row.expense += value
      row.count++
      bucket.expense += value
      bucket.count++
    }
    row.net = row.loot - row.expense
    bucket.net = bucket.loot - bucket.expense
    row.bySource[srcKey] = bucket
    groups.set(key, row)
  }
  const hours = elapsedMs >= 5 * 60_000 ? elapsedMs / 3_600_000 : undefined
  const valuations = [...groups.values()].map(row => ({
    ...row,
    ...(hours ? { netPerHour: row.net / hours } : {}),
    ...(maps > 0 ? { netPerMap: row.net / maps } : {}),
  }))
  return { elapsedMs, maps, deaths, mapsPerHour, valuations }
}

export function journalRetentionText(session: Pick<Session, 'entries' | 'dropped' | 'droppedTotals'>) {
  if (!session.dropped) return ''
  return session.dropped.toLocaleString() + ' older ' + (session.dropped === 1 ? 'event was' : 'events were') +
    ' dropped after this session reached Lumina’s ' + MAX_SESSION_ENTRIES.toLocaleString() + '-event limit. ' +
    (session.droppedTotals
      ? 'Displayed map attempts, deaths, and loot or cost totals cover only the ' + session.entries.length.toLocaleString() + ' retained events. Export CSV to keep full history.'
      : 'Export CSV before long sessions hit this limit to keep full history.')
}

export function archiveSession(archive: Session[], finished: Session) {
  const next = [finished, ...archive]
  let dropped = 0
  if (next.length > MAX_ARCHIVE_SESSIONS) {
    dropped += next.length - MAX_ARCHIVE_SESSIONS
    next.length = MAX_ARCHIVE_SESSIONS
  }
  while (next.length > 1 && JSON.stringify(next).length > MAX_ARCHIVE_BYTES) {
    next.pop()
    dropped++
  }
  return { archive: next, dropped }
}
export function beginSession(saved: AppState, name: string, first?: JournalEntry) {
  if (saved.session && !saved.session.finishedAt) return
  const { archive, dropped } = saved.session ? archiveSession(saved.journalArchive, saved.session)
    : { archive: saved.journalArchive, dropped: 0 }
  saved.journalArchive = archive
  saved.session = { name: name.trim().slice(0, 80) || 'Mapping session', startedAt: first?.at ?? Date.now(), entries: first ? [first] : [] }
  return { dropped }
}

export interface AppState {
  inspected: string
  inspectOnPaste: boolean
  ninjaOnCurrencyCopy: boolean
  priceCheckOnGameCopy: boolean
  keepRecentItems: boolean
  gear: GearBaseline[]
  comparisonSlots: Partial<Record<string, BaselineSlot>>
  build?: Build
  campaigns: Campaign[]
  campaignId: string
  pinned: string[]
  ignoredMapRisks: string[]
  shortcut: string
  economyShortcut: string
  overlaySize: 'large'
  logPath: string
  session?: Session
  journalArchive: Session[]
}
const storageKey = 'lumina.v1'
const initial = { inspected: '', shortcut: 'Ctrl+Shift+D', economyShortcut: 'Ctrl+Shift+E', logPath: '' }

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

export function addFirstBaseline(saved: AppState, item: Item, slot: BaselineSlot = 1): boolean {
  if (!isComparableGear(item) || item.flags.includes('Unidentified') || matchingBaseline(saved.gear, item)) return false
  saved.gear = saveBaseline(saved.gear, item, slot)
  saved.comparisonSlots[itemClassKey(item)] = slot
  return true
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
  const allEntries = source.entries.flatMap<JournalEntry>(entry => {
    const row = object(entry)
    const text = boundedText(row.text, 280)
    const kind = row.kind
    if (!text || !timestamp(row.at)) return []
    if (kind === 'map' && row.timed === true) return [{ at: row.at, kind, text, timed: true }]
    if (kind === 'map-end') return [{ at: row.at, kind, text }]
    if (kind === 'zone' || kind === 'level' || kind === 'death' || kind === 'map' || kind === 'note') return [{ at: row.at, kind, text }]
    const value = object(row.value)
    const league = boundedText(value.league, 80)
    const currency = boundedText(value.currency, 100)
    const src = value.source
    const validSource: ValuationSource | undefined =
      src === 'exchange' || src === 'poe.ninja' || src === 'trade-asking' || src === 'manual' || src === 'mixed'
        ? src : undefined
    if ((kind === 'loot' || kind === 'expense') && league && currency && typeof value.amount === 'number' &&
      Number.isFinite(value.amount) && value.amount > 0 && value.amount <= 1e15 && timestamp(value.observedAt)) {
      return [{ at: row.at, kind, text, value: { league, currency, amount: value.amount, observedAt: value.observedAt, ...(validSource ? { source: validSource } : {}) } }]
    }
    return []
  })
  const overflow = Math.max(0, allEntries.length - MAX_SESSION_ENTRIES)
  const trimmed = overflow > 0 ? allEntries.slice(0, overflow) : []
  const entries = overflow > 0 ? allEntries.slice(overflow) : allEntries
  const savedDropped = typeof source.dropped === 'number' && Number.isSafeInteger(source.dropped) && source.dropped > 0 ? source.dropped : 0
  const dropped = savedDropped + overflow
  const droppedTotals = source.droppedTotals === true || trimmed.some(affectsSessionTotals)
  return {
    name, startedAt: source.startedAt, finishedAt: timestamp(source.finishedAt) ? source.finishedAt : undefined, entries,
    ...(dropped ? { dropped } : {}),
    ...(dropped && droppedTotals ? { droppedTotals: true } : {}),
  }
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
    ninjaOnCurrencyCopy: saved.ninjaOnCurrencyCopy !== false,
    priceCheckOnGameCopy: saved.priceCheckOnGameCopy !== false,
    keepRecentItems: saved.keepRecentItems !== false,
    shortcut: boundedText(saved.shortcut, 35) ?? initial.shortcut,
    economyShortcut: boundedText(saved.economyShortcut, 35) ?? initial.economyShortcut,
    overlaySize: 'large',
    logPath: boundedText(saved.logPath, 32768) ?? initial.logPath,
    pinned: stringList(saved.pinned),
    ignoredMapRisks: stringList(saved.ignoredMapRisks),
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

export function saveStateSnapshot(next: AppState) {
  localStorage.setItem(storageKey, JSON.stringify(next))
}

export function replaceState(next: AppState, persistStorage = true) {
  state.inspected = next.inspected
  state.inspectOnPaste = next.inspectOnPaste
  // Clipboard watching is opted into locally, not enabled by importing a backup.
  state.keepRecentItems = next.keepRecentItems
  state.gear = next.gear
  state.comparisonSlots = next.comparisonSlots
  state.build = next.build
  state.campaigns = next.campaigns
  state.campaignId = next.campaignId
  state.pinned = next.pinned
  state.ignoredMapRisks = next.ignoredMapRisks
  state.shortcut = next.shortcut
  state.economyShortcut = next.economyShortcut
  state.overlaySize = next.overlaySize
  state.logPath = next.logPath
  state.session = next.session
  state.journalArchive = next.journalArchive
  view.itemDraft = state.inspected
  view.baselineDraft = undefined
  view.baselineSlot = undefined
  view.gearEditor = undefined
  view.archiveIndex = -1
  view.journalFilter = 'all'
  view.journalQuery = ''
  view.journalLimit = 75
  if (persistStorage) saveState()
}

export function journalSession() {
  return state.journalArchive[view.archiveIndex] ?? state.session
}

export function editedBaseline(item: Item | undefined) {
  return view.gearEditor === undefined ? preferredBaseline(state, item) : state.gear.find(entry => baselineKey(entry) === view.gearEditor)
}

const uiPrefsKey = 'lumina.ui.v1'
function readSidebarCollapsed(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    const raw = JSON.parse(localStorage.getItem(uiPrefsKey) || '{}') as Record<string, unknown>
    return raw.sidebarCollapsed === true
  } catch { return false }
}
export function setSidebarCollapsed(collapsed: boolean, persistStorage = true) {
  view.sidebarCollapsed = collapsed
  if (!persistStorage) return
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(uiPrefsKey, JSON.stringify({ sidebarCollapsed: collapsed }))
    }
  } catch { /* ignore */ }
}

export type LogStatusKind = 'idle' | 'watching' | 'waiting' | 'retrying' | 'error'

export const view = {
  sidebarCollapsed: readSidebarCollapsed(),
  settingsTab: 'overlay' as 'overlay' | 'log' | 'market' | 'backup',
  exchangeTab: 'live' as 'live' | 'graphics' | 'official' | 'price-check' | 'directory',
  graphicsBusy: false,
  graphicsNotice: '',
  bulkBagOpen: false,
  workbenchTab: 'auto' as 'auto' | 'compare' | 'market' | 'build' | 'decision',
  workbenchPasteOpen: false,
  guideTab: 'guides' as 'guides' | 'risk',
  journalCostOpen: false,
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
  guideScope: 'all' as 'all' | 'unclaimed' | 'pinned' | 'zone',
  guideQuery: '',
  guideUndo: undefined as { id: string; name: string; campaignId: string; campaignName: string; claimed: boolean } | undefined,
  riskDraft: '',
  riskChecked: false,
  buildFilter: '',
  archiveIndex: -1,
  journalQuery: '',
  journalLimit: 75,
  journalFilter: 'all' as 'all' | 'runs' | 'maps' | 'deaths' | 'valued' | 'log' | 'notes',
  logWatching: false,
  logStatus: 'idle' as LogStatusKind,
  logStatusNote: '',
  zone: '',
  bindingError: '',
  economyBindingError: '',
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
