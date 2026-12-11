import { isComparableGear, suggestedPobSlot, type Item } from './items'
import type { PobReport } from './intelligence'
import type { GearPreviewResponse } from './planner/api'
import { fmt, signedFmt } from './planner/settings'
import type { AskingPrice } from './upgrade-goal'

export type BuildComparisonSource = 'saved' | 'draft'

export const SHORTLIST_LIMIT = 3
const MAX_CACHED_RESULTS = 24

export interface ShortlistCandidate {
  id: string
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  addedAt: number
  askingPrice?: AskingPrice
}

export interface BuildTarget {
  buildId: string
  source: BuildComparisonSource
  slot: string
  revision: string
  loadout?: string
}

export interface BuildBaseSnapshot {
  buildId: string
  requestedSource: BuildComparisonSource
  sourceUsed: BuildComparisonSource
  hasDraft: boolean
  sameAsSaved: boolean
  revision: string
  report: PobReport
}

export interface WorkbenchBuildResult {
  key: string
  itemRaw: string
  buildId: string
  sourceRequested: BuildComparisonSource
  sourceUsed: BuildComparisonSource
  hasDraft: boolean
  sameAsSaved: boolean
  slot: string
  revision: string
  loadout?: string
  report: PobReport
}

export interface RequirementShortfall {
  kind: 'pre-equip' | 'post-equip' | 'level'
  label: string
  shortBy: number
  required?: number
  available?: number
}

export interface HeadlineMetric {
  key: string
  label: string
  before?: number
  after?: number
  delta?: number
  percent?: number
  unit: string
  percentagePoints?: boolean
  kind: 'vital' | 'resist'
  element?: 'fire' | 'cold' | 'lightning'
  better?: boolean
  available: boolean
}

export interface OrderedStatChange {
  key: string
  label: string
  before: number
  after: number
  delta: number
  unit: string
  percentagePoints?: boolean
  positive: boolean
  lowerBetter: boolean
}

export function percentagePointLabel(delta: number) {
  return Math.abs(Math.abs(delta) - 1) < 1e-6 ? ' percentage point' : ' percentage points'
}

export interface GearDecisionSummary {
  equipStatus: 'blocked' | 'partial' | 'ready'
  tone: 'is-good' | 'is-warn' | 'is-danger' | 'is-info'
  headline: string
  detail: string
  shortfalls: RequirementShortfall[]
  metrics: HeadlineMetric[]
  gains: OrderedStatChange[]
  losses: OrderedStatChange[]
  unsupported: string[]
}

export const workbenchBuild = {
  /** Session-local temporary candidate shortlist (never persisted to localStorage). */
  shortlist: [] as ShortlistCandidate[],
  /** User's preferred comparison source when a draft exists. */
  source: 'draft' as BuildComparisonSource,
  /** Explicit slot choice per build+itemClass so paired slots stick when switching candidates. */
  slotByScope: new Map<string, string>(),
  /** Cached base snapshots keyed by `${buildId}\0${source}`. */
  bases: new Map<string, BuildBaseSnapshot>(),
  /** Cached item comparison results keyed by resultKey. */
  results: new Map<string, WorkbenchBuildResult>(),
  /** Monotonic serial for stale-response protection. */
  serial: 0,
  /** Whether a base load or item calculation is currently in flight. */
  busy: false,
  /** Result key currently being computed, if any. */
  pendingKey: '',
  /** Last error tied to the current target key. */
  error: '',
  errorKey: '',
  /** Coalesced next work item if the user changes target while a worker is busy. */
  queued: undefined as (() => Promise<void>) | undefined,
}

export function normalizeItemRaw(raw: string) {
  return raw.replace(/\r\n?/g, '\n').trim()
}

export function candidateId(raw: string) {
  const norm = normalizeItemRaw(raw)
  let hash = 2166136261
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0') + '-' + norm.length
}

/**
 * Adds a comparable identified item to the session-local shortlist (max 3).
 * Pure helper so tests can assert shortlist transitions directly.
 */
export function upsertShortlist(
  list: ShortlistCandidate[],
  item: Pick<Item, 'raw' | 'name' | 'base' | 'rarity' | 'itemClass' | 'flags'>,
  now = Date.now(),
): ShortlistCandidate[] {
  if (!isComparableGear(item) || item.flags.includes('Unidentified')) return list
  const norm = normalizeItemRaw(item.raw)
  const existingIndex = list.findIndex(entry => normalizeItemRaw(entry.raw) === norm)
  const nextEntry: ShortlistCandidate = {
    id: candidateId(norm),
    raw: item.raw,
    name: item.name,
    base: item.base,
    rarity: item.rarity,
    itemClass: item.itemClass,
    addedAt: now,
  }
  if (existingIndex >= 0) {
    const copy = [...list]
    copy[existingIndex] = {
      ...copy[existingIndex],
      ...nextEntry,
      addedAt: copy[existingIndex].addedAt,
      ...(copy[existingIndex].askingPrice ? { askingPrice: copy[existingIndex].askingPrice } : {}),
    }
    return copy
  }
  const next = [...list, nextEntry]
  return next.length > SHORTLIST_LIMIT ? next.slice(next.length - SHORTLIST_LIMIT) : next
}

export function setShortlistPrice(
  list: ShortlistCandidate[],
  id: string,
  price: AskingPrice | undefined,
): ShortlistCandidate[] {
  return list.map(entry => {
    if (entry.id !== id) return entry
    if (!price) {
      const { askingPrice: _removed, ...rest } = entry
      return rest
    }
    return {
      ...entry,
      askingPrice: {
        amount: price.amount,
        currency: price.currency,
        ...(price.league ? { league: price.league } : {}),
        ...(price.recordedAt ? { recordedAt: price.recordedAt } : {}),
      },
    }
  })
}

export function removeShortlist(list: ShortlistCandidate[], id: string): ShortlistCandidate[] {
  return list.filter(entry => entry.id !== id)
}

export function baseScopeKey(buildId: string, source: BuildComparisonSource) {
  return buildId + '\0' + source
}

export function slotScopeKey(buildId: string, itemClass: string) {
  return buildId + '\0' + itemClass.toLowerCase()
}

export function comparisonTargetKey(target: {
  itemRaw: string
  buildId: string
  source: BuildComparisonSource
  slot: string
  revision: string
  loadout?: string
}) {
  return JSON.stringify([
    normalizeItemRaw(target.itemRaw),
    target.buildId,
    target.source,
    target.slot,
    target.revision,
    target.loadout ?? '',
  ])
}

export function resolveEffectiveSource(requested: BuildComparisonSource, hasDraft: boolean): BuildComparisonSource {
  return requested === 'draft' && hasDraft ? 'draft' : 'saved'
}

export function resolveWorkbenchSlot(
  item: Pick<Item, 'itemClass'>,
  slots: string[],
  buildId: string,
  preferredSlot?: string,
): string {
  if (preferredSlot && slots.includes(preferredSlot)) return preferredSlot
  const remembered = workbenchBuild.slotByScope.get(slotScopeKey(buildId, item.itemClass))
  if (remembered && slots.includes(remembered)) return remembered
  return suggestedPobSlot(item, slots) || slots[0] || ''
}

export function rememberWorkbenchSlot(buildId: string, itemClass: string, slot: string) {
  if (buildId && itemClass && slot) {
    workbenchBuild.slotByScope.set(slotScopeKey(buildId, itemClass), slot)
  }
}

export function invalidateWorkbenchBuild(buildId?: string) {
  workbenchBuild.serial++
  workbenchBuild.queued = undefined
  if (!buildId) {
    workbenchBuild.bases.clear()
    workbenchBuild.results.clear()
    workbenchBuild.pendingKey = ''
    workbenchBuild.error = ''
    workbenchBuild.errorKey = ''
    return
  }
  for (const key of [...workbenchBuild.bases.keys()]) {
    if (key.startsWith(buildId + '\0')) workbenchBuild.bases.delete(key)
  }
  for (const [key, entry] of [...workbenchBuild.results.entries()]) {
    if (entry.buildId === buildId) workbenchBuild.results.delete(key)
  }
  workbenchBuild.pendingKey = ''
  workbenchBuild.error = ''
  workbenchBuild.errorKey = ''
}

export function storePreviewBase(
  buildId: string,
  requestedSource: BuildComparisonSource,
  response: GearPreviewResponse,
): BuildBaseSnapshot {
  const snap: BuildBaseSnapshot = {
    buildId,
    requestedSource,
    sourceUsed: response.source_used,
    hasDraft: response.has_draft,
    sameAsSaved: response.same_as_saved,
    revision: response.revision,
    report: response.report,
  }
  workbenchBuild.bases.set(baseScopeKey(buildId, requestedSource), snap)
  // If draft and saved coincide, cache under both keys so switching is instant.
  if (response.same_as_saved) {
    workbenchBuild.bases.set(baseScopeKey(buildId, 'saved'), { ...snap, requestedSource: 'saved' })
    workbenchBuild.bases.set(baseScopeKey(buildId, 'draft'), { ...snap, requestedSource: 'draft' })
  }
  return snap
}

export function storePreviewResult(entry: WorkbenchBuildResult) {
  workbenchBuild.results.delete(entry.key)
  workbenchBuild.results.set(entry.key, entry)
  while (workbenchBuild.results.size > MAX_CACHED_RESULTS) {
    const oldest = workbenchBuild.results.keys().next().value
    if (oldest !== undefined) workbenchBuild.results.delete(oldest)
    else break
  }
}

export function matchingCachedResult(target: {
  itemRaw: string
  buildId: string
  source: BuildComparisonSource
  slot: string
  revision: string
  loadout?: string
}): WorkbenchBuildResult | undefined {
  const key = comparisonTargetKey(target)
  const hit = workbenchBuild.results.get(key)
  if (!hit) return undefined
  if (
    hit.buildId !== target.buildId ||
    hit.slot !== target.slot ||
    hit.revision !== target.revision ||
    normalizeItemRaw(hit.itemRaw) !== normalizeItemRaw(target.itemRaw)
  ) {
    return undefined
  }
  return hit
}

const detailedStatLabels: Record<string, string> = {
  FullDPS: 'Full DPS',
  CombinedDPS: 'Combined DPS',
  TotalDPS: 'Hit DPS',
  TotalDot: 'Damage over time',
  BleedDPS: 'Bleed DPS',
  IgniteDPS: 'Ignite DPS',
  PoisonDPS: 'Poison DPS',
  TotalEHP: 'Effective hit pool',
  Life: 'Life',
  EnergyShield: 'Energy Shield',
  Mana: 'Mana',
  Spirit: 'Spirit',
  PhysicalMaximumHitTaken: 'Physical max hit',
  FireMaximumHitTaken: 'Fire max hit',
  ColdMaximumHitTaken: 'Cold max hit',
  LightningMaximumHitTaken: 'Lightning max hit',
  ChaosMaximumHitTaken: 'Chaos max hit',
  FireResist: 'Fire resistance',
  ColdResist: 'Cold resistance',
  LightningResist: 'Lightning resistance',
  ChaosResist: 'Chaos resistance',
  FireResistOverCap: 'Fire over cap',
  ColdResistOverCap: 'Cold over cap',
  LightningResistOverCap: 'Lightning over cap',
  Str: 'Strength',
  Dex: 'Dexterity',
  Int: 'Intelligence',
  ReqStr: 'Required Strength',
  ReqDex: 'Required Dexterity',
  ReqInt: 'Required Intelligence',
}

const statPriority: Record<string, number> = {
  FullDPS: 100,
  CombinedDPS: 95,
  TotalDPS: 90,
  TotalEHP: 85,
  Life: 80,
  EnergyShield: 78,
  Spirit: 75,
  FireResist: 72,
  ColdResist: 72,
  LightningResist: 72,
  ChaosResist: 70,
  PhysicalMaximumHitTaken: 62,
  FireMaximumHitTaken: 60,
  ColdMaximumHitTaken: 60,
  LightningMaximumHitTaken: 60,
  ChaosMaximumHitTaken: 60,
  Mana: 55,
  Str: 45,
  Dex: 45,
  Int: 45,
}

function metricPct(before: number | undefined, after: number | undefined): number | undefined {
  if (!Number.isFinite(before) || !Number.isFinite(after) || Math.abs(before!) < 1e-6) return undefined
  return ((after! - before!) / Math.abs(before!)) * 100
}

/**
 * Pure decision analyzer for a PoB2 gear swap report:
 * - Pre-equip & level requirement checks first (never hidden by stats granted by the candidate)
 * - Most decision-relevant PoB2 headline metrics for this build (keeping uncalculated distinct from 0)
 * - Ordered gains and losses
 */
export function summarizeBuildGearImpact(report: PobReport, item: Pick<Item, 'requirements'>): GearDecisionSummary {
  const after = report.replacement ?? {}
  const before = report.comparison_base ?? report.stats
  const shortfalls: RequirementShortfall[] = []

  if (report.level && (item.requirements.Level ?? 0) > report.level) {
    shortfalls.push({
      kind: 'level',
      label: 'Character level',
      shortBy: (item.requirements.Level ?? 0) - report.level,
      required: item.requirements.Level,
      available: report.level,
    })
  }

  const attrDefs: readonly ['Str' | 'Dex' | 'Int', string][] = [
    ['Str', 'Strength'],
    ['Dex', 'Dexterity'],
    ['Int', 'Intelligence'],
  ]
  const preSeen = new Set<string>()
  for (const [key, label] of attrDefs) {
    const pre = report.pre_equip_shortfalls?.[key]
    if (typeof pre === 'number' && Number.isFinite(pre) && pre > 0) {
      preSeen.add(key)
      shortfalls.push({ kind: 'pre-equip', label, shortBy: Math.ceil(pre) })
    }
  }
  for (const [key, label] of attrDefs) {
    if (preSeen.has(key)) continue
    const cur = after[key]
    const req = after['Req' + key]
    if (Number.isFinite(cur) && Number.isFinite(req) && cur < req) {
      shortfalls.push({
        kind: 'post-equip',
        label,
        shortBy: Math.ceil(req - cur),
        required: Math.ceil(req),
        available: Math.floor(cur),
      })
    }
  }

  const unsupported = report.unsupported ?? []
  const equipStatus: GearDecisionSummary['equipStatus'] =
    shortfalls.length > 0 ? 'blocked' : unsupported.length > 0 ? 'partial' : 'ready'

  // Pick the primary DPS metric this build actually reports.
  const dpsChoice: readonly [string, string] =
    Number.isFinite(after.FullDPS) && Number.isFinite(before.FullDPS) && Math.max(after.FullDPS, before.FullDPS) > 0
      ? ['FullDPS', 'Full DPS']
      : Number.isFinite(after.CombinedDPS) && Number.isFinite(before.CombinedDPS) && Math.max(after.CombinedDPS, before.CombinedDPS) > 0
        ? ['CombinedDPS', 'Combined DPS']
        : ['TotalDPS', 'Hit DPS']

  const makeMetric = (
    key: string,
    label: string,
    opts?: { unit?: string; percentagePoints?: boolean; kind?: 'vital' | 'resist'; element?: 'fire' | 'cold' | 'lightning' },
  ): HeadlineMetric => {
    const unit = opts?.unit ?? ''
    const kind = opts?.kind ?? 'vital'
    const b = before[key]
    const a = after[key]
    const available = Number.isFinite(b) && Number.isFinite(a)
    if (!available) {
      return { key, label, unit, percentagePoints: opts?.percentagePoints, kind, element: opts?.element, available: false }
    }
    const delta = a - b
    const changed = Math.abs(delta) > 1e-6
    return {
      key,
      label,
      before: b,
      after: a,
      delta: changed ? delta : 0,
      percent: changed && !opts?.percentagePoints ? metricPct(b, a) : 0,
      unit,
      percentagePoints: opts?.percentagePoints,
      kind,
      element: opts?.element,
      better: changed ? delta > 0 : undefined,
      available: true,
    }
  }

  const dpsMetric = makeMetric(dpsChoice[0], dpsChoice[1])
  const ehpMetric = makeMetric('TotalEHP', 'Effective HP')
  const lifeMetric = makeMetric('Life', 'Life')
  const esMetric = makeMetric('EnergyShield', 'Energy Shield')
  const fireResMetric = makeMetric('FireResist', 'Fire Res', { unit: '%', percentagePoints: true, kind: 'resist', element: 'fire' })
  const coldResMetric = makeMetric('ColdResist', 'Cold Res', { unit: '%', percentagePoints: true, kind: 'resist', element: 'cold' })
  const lightningResMetric = makeMetric('LightningResist', 'Lightning Res', { unit: '%', percentagePoints: true, kind: 'resist', element: 'lightning' })

  const metrics: HeadlineMetric[] = [dpsMetric, ehpMetric, lifeMetric]
  if (esMetric.available && ((esMetric.after ?? 0) > 0 || (esMetric.before ?? 0) > 0)) {
    metrics.push(esMetric)
  }
  metrics.push(fireResMetric, coldResMetric, lightningResMetric)

  // Ordered gains and losses
  const changes: OrderedStatChange[] = []
  for (const [key, label] of Object.entries(detailedStatLabels)) {
    const b = before[key]
    const a = after[key]
    if (!Number.isFinite(b) || !Number.isFinite(a)) continue
    const delta = a - b
    if (Math.abs(delta) < 1e-6) continue
    const lowerBetter = key.startsWith('Req')
    const positive = (delta > 0) !== lowerBetter
    const isResist = /Resist/.test(key)
    const unit = isResist ? '%' : ''
    changes.push({ key, label, before: b, after: a, delta, unit, percentagePoints: isResist, positive, lowerBetter })
  }
  const sortOrder = (a: OrderedStatChange, b: OrderedStatChange) =>
    (statPriority[b.key] ?? 20) - (statPriority[a.key] ?? 20) || Math.abs(b.delta) - Math.abs(a.delta)
  const gains = changes.filter(row => row.positive).sort(sortOrder)
  const losses = changes.filter(row => !row.positive).sort(sortOrder)

  const resLosses = (['Fire', 'Cold', 'Lightning', 'Chaos'] as const).filter(
    el => Number.isFinite(before[el + 'Resist']) && Number.isFinite(after[el + 'Resist']) && after[el + 'Resist'] < before[el + 'Resist'],
  )
  const dpsDelta = dpsMetric.delta ?? 0
  const ehpDelta = ehpMetric.delta ?? 0

  let tone: GearDecisionSummary['tone'] = 'is-info'
  let headline = 'Even under current build config'
  let detail = 'No change in headline DPS or Effective Hit Pool.'

  if (shortfalls.length > 0) {
    tone = 'is-danger'
    const pre = shortfalls.filter(s => s.kind === 'pre-equip')
    const lvl = shortfalls.find(s => s.kind === 'level')
    headline = pre.length ? 'Cannot equip · attribute shortfall before equipping' : lvl ? 'Cannot equip · level too low' : 'Cannot equip · requirement shortfall'
    detail = shortfalls.map(s =>
      s.kind === 'level'
        ? `Requires Level ${s.required} (character is Level ${s.available})`
        : s.kind === 'pre-equip'
          ? `Short ${s.shortBy} ${s.label} before equipping (without counting this item's own attributes)`
          : `Short ${s.shortBy} ${s.label} (have ${s.available}, need ${s.required})`,
    ).join(' · ') + '.'
  } else if (unsupported.length > 0) {
    tone = 'is-warn'
    headline = 'Equippable · partial PoB2 calculation'
    detail = `PoB2 could not calculate ${unsupported.length} modifier${unsupported.length === 1 ? '' : 's'} on this candidate.`
  } else if ((dpsDelta > 0 && ehpDelta < 0) || (dpsDelta < 0 && ehpDelta > 0)) {
    tone = 'is-warn'
    headline = 'Mixed trade-off · damage vs survivability'
    detail = `${dpsDelta > 0 ? 'Gains' : 'Loses'} ${dpsMetric.label} while ${ehpDelta > 0 ? 'gaining' : 'losing'} Effective HP.`
  } else if (resLosses.length > 0 && (dpsDelta > 0 || ehpDelta > 0 || gains.length > 0)) {
    tone = 'is-warn'
    headline = 'Upgrade with resistance trade-off'
    detail = `Improves build stats but loses ${resLosses.join(', ')} resistance.`
  } else if (dpsDelta > 0 || ehpDelta > 0 || (gains.length > 0 && losses.length === 0)) {
    tone = 'is-good'
    headline = 'Equippable upgrade'
    const parts = [
      dpsDelta > 0 ? `${signedFmt(dpsDelta)} ${dpsMetric.label}` : '',
      ehpDelta > 0 ? `${signedFmt(ehpDelta)} EHP` : '',
      !dpsDelta && !ehpDelta && gains[0]
        ? `${signedFmt(gains[0].delta)}${gains[0].percentagePoints ? percentagePointLabel(gains[0].delta) : gains[0].unit} ${gains[0].label}`
        : '',
    ].filter(Boolean)
    detail = parts.length ? `Improves ${parts.join(' and ')} with requirements met.` : 'Improves build stats with requirements met.'
  } else if (dpsDelta < 0 || ehpDelta < 0 || losses.length > 0) {
    tone = 'is-danger'
    headline = 'Lower output or defence than equipped'
    const topLoss = losses[0]
    detail = topLoss
      ? `Loses ${fmt(Math.abs(topLoss.delta))}${topLoss.percentagePoints ? percentagePointLabel(topLoss.delta) : topLoss.unit} ${topLoss.label}${losses.length > 1 ? ` and ${losses.length - 1} more` : ''}.`
      : 'Lowers reported stats.'
  }

  return { equipStatus, tone, headline, detail, shortfalls, metrics, gains, losses, unsupported }
}

/** Compact one-line badge summary for shortlist candidate pills. */
export function shortlistBadge(result: WorkbenchBuildResult | undefined, item: Pick<Item, 'requirements'>): { tone: string; text: string } {
  if (!result) return { tone: 'is-muted', text: 'Not calculated' }
  const summary = summarizeBuildGearImpact(result.report, item)
  if (summary.equipStatus === 'blocked') {
    const first = summary.shortfalls[0]
    return {
      tone: 'is-danger',
      text: first?.kind === 'level' ? `Req Lv ${first.required}` : `Short ${first.shortBy} ${first.label.slice(0, 3)}`,
    }
  }
  const dps = summary.metrics[0]
  const ehp = summary.metrics[1]
  const parts: string[] = []
  if (dps?.available && dps.delta && Math.abs(dps.delta) > 1e-6) {
    parts.push(dps.percent !== undefined && Math.abs(dps.percent) >= 0.1
      ? `${dps.percent > 0 ? '+' : ''}${dps.percent.toFixed(1)}% DPS`
      : `${signedFmt(dps.delta)} DPS`)
  }
  if (ehp?.available && ehp.delta && Math.abs(ehp.delta) > 1e-6) {
    parts.push(ehp.percent !== undefined && Math.abs(ehp.percent) >= 0.1
      ? `${ehp.percent > 0 ? '+' : ''}${ehp.percent.toFixed(1)}% EHP`
      : `${signedFmt(ehp.delta)} EHP`)
  }
  if (!parts.length && summary.gains[0]) {
    const g = summary.gains[0]
    parts.push(`${signedFmt(g.delta)}${g.percentagePoints ? percentagePointLabel(g.delta) : g.unit} ${g.label}`)
  }
  if (!parts.length && summary.losses[0]) {
    const l = summary.losses[0]
    parts.push(`${signedFmt(l.delta)}${l.percentagePoints ? percentagePointLabel(l.delta) : l.unit} ${l.label}`)
  }
  return {
    tone: summary.tone,
    text: parts.length ? parts.slice(0, 2).join(' · ') : 'Even',
  }
}

/**
 * Serialized runner with coalesced queue so rapid target changes never drop the latest target
 * and older in-flight results can never overwrite newer UI state.
 */
export async function runWorkbenchPreview(
  key: string,
  work: (serial: number) => Promise<void>,
  onUpdate: () => void,
) {
  const execute = async () => {
    const serial = ++workbenchBuild.serial
    workbenchBuild.busy = true
    workbenchBuild.pendingKey = key
    if (workbenchBuild.errorKey === key) workbenchBuild.error = ''
    onUpdate()
    try {
      await work(serial)
    } catch (error) {
      if (serial === workbenchBuild.serial) {
        workbenchBuild.error = String(error instanceof Error ? error.message : error)
        workbenchBuild.errorKey = key
      }
    } finally {
      if (serial === workbenchBuild.serial) {
        workbenchBuild.busy = false
        workbenchBuild.pendingKey = ''
      }
      const next = workbenchBuild.queued
      workbenchBuild.queued = undefined
      if (next) {
        void next()
      } else {
        onUpdate()
      }
    }
  }

  if (workbenchBuild.busy) {
    // Advance serial right away so the in-flight response knows it is stale!
    workbenchBuild.serial++
    workbenchBuild.pendingKey = key
    workbenchBuild.queued = execute
    onUpdate()
    return
  }
  await execute()
}

export interface DraftApplyConfirmInput {
  item: Item
  buildName: string
  slot: string
  draftReport: Pick<PobReport, 'equipment' | 'loadout'> & { character?: { loadout?: string } }
  previewSource: BuildComparisonSource
  hasDraft: boolean
  draftImpact?: GearDecisionSummary
}

/**
 * Builds the confirmation dialog copy for "Try in Planner draft" against the ACTUAL current draft
 * state (never the Last save snapshot), naming the real item and active loadout that will change.
 */
export function buildDraftApplyConfirm(input: DraftApplyConfirmInput): {
  title: string
  detail: string
  confirmLabel: string
} {
  const loadout = input.draftReport.character?.loadout || input.draftReport.loadout
  const currentInSlot = input.draftReport.equipment.find(row => row.slot === input.slot)
  const replacedName = currentInSlot ? (currentInSlot.name || currentInSlot.base) : ''
  const loadoutTag = loadout ? ' (Loadout: ' + loadout + ')' : ''
  const targetLabel = input.slot + ' in ' + input.buildName + '’s current draft' + loadoutTag

  const notes = [
    replacedName
      ? 'Replaces ' + replacedName + ' in ' + targetLabel + '.'
      : 'Equips into the empty ' + targetLabel + '.',
    input.hasDraft && input.previewSource === 'saved'
      ? 'Your preview compared against Last save; applying updates your current draft as one undoable edit while keeping existing draft changes.'
      : 'Applies as one undoable edit.',
    input.draftImpact?.equipStatus === 'blocked' ? 'Warning: ' + input.draftImpact.detail : '',
    'Save remains a separate action in Build Planner.',
  ].filter(Boolean).join(' ')

  return {
    title: 'Try ' + input.item.name + ' in ' + input.buildName + ' draft?',
    detail: notes,
    confirmLabel: 'Equip in draft',
  }
}
