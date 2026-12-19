import { isBudgetCurrency, type BudgetCurrency, type CraftBudget } from './craft-budget'
import type { PobReport } from './intelligence'
import type { Item } from './items'
import { marketIdByName, pairHistory, type MarketHistory } from './market'

export type UpgradeRequirementKey =
  | 'FireResist'
  | 'ColdResist'
  | 'LightningResist'
  | 'ChaosResist'
  | 'Str'
  | 'Dex'
  | 'Int'
  | 'MovementSpeed'

export interface UpgradeRequirementMeta {
  key: UpgradeRequirementKey
  label: string
  shortLabel: string
  unit: '%' | ''
  itemStatKey: string
  /** PoB2 report stat key when available after equipping; undefined if PoB2 does not report it. */
  buildStatKey?: string
  tradeStatId: string
  group: 'resist' | 'attribute' | 'mobility'
}

export const UPGRADE_REQUIREMENT_META: readonly UpgradeRequirementMeta[] = [
  { key: 'FireResist', label: 'Fire Resistance', shortLabel: 'Fire Res', unit: '%', itemStatKey: 'Fire Resistance', buildStatKey: 'FireResist', tradeStatId: 'pseudo.pseudo_total_fire_resistance', group: 'resist' },
  { key: 'ColdResist', label: 'Cold Resistance', shortLabel: 'Cold Res', unit: '%', itemStatKey: 'Cold Resistance', buildStatKey: 'ColdResist', tradeStatId: 'pseudo.pseudo_total_cold_resistance', group: 'resist' },
  { key: 'LightningResist', label: 'Lightning Resistance', shortLabel: 'Light Res', unit: '%', itemStatKey: 'Lightning Resistance', buildStatKey: 'LightningResist', tradeStatId: 'pseudo.pseudo_total_lightning_resistance', group: 'resist' },
  { key: 'ChaosResist', label: 'Chaos Resistance', shortLabel: 'Chaos Res', unit: '%', itemStatKey: 'Chaos Resistance', buildStatKey: 'ChaosResist', tradeStatId: 'pseudo.pseudo_total_chaos_resistance', group: 'resist' },
  { key: 'Str', label: 'Strength', shortLabel: 'Str', unit: '', itemStatKey: 'Strength', buildStatKey: 'Str', tradeStatId: 'pseudo.pseudo_total_strength', group: 'attribute' },
  { key: 'Dex', label: 'Dexterity', shortLabel: 'Dex', unit: '', itemStatKey: 'Dexterity', buildStatKey: 'Dex', tradeStatId: 'pseudo.pseudo_total_dexterity', group: 'attribute' },
  { key: 'Int', label: 'Intelligence', shortLabel: 'Int', unit: '', itemStatKey: 'Intelligence', buildStatKey: 'Int', tradeStatId: 'pseudo.pseudo_total_intelligence', group: 'attribute' },
  { key: 'MovementSpeed', label: 'Movement Speed', shortLabel: 'Move Speed', unit: '%', itemStatKey: 'Movement Speed', buildStatKey: 'EffectiveMovementSpeedMod', tradeStatId: 'pseudo.pseudo_increased_movement_speed', group: 'mobility' },
] as const

const REQ_BY_KEY = new Map<UpgradeRequirementKey, UpgradeRequirementMeta>(
  UPGRADE_REQUIREMENT_META.map(entry => [entry.key, entry]),
)

export function requirementMeta(key: UpgradeRequirementKey): UpgradeRequirementMeta {
  return REQ_BY_KEY.get(key)!
}

export interface UpgradeRequirement {
  key: UpgradeRequirementKey
  min: number
}

export interface AskingPrice {
  amount: number
  currency: BudgetCurrency
  league?: string
  recordedAt?: number
}

export interface SavedGoalCandidate {
  id: string
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  askingPrice?: AskingPrice
  savedAt: number
}

export interface UpgradeGoal {
  id: string
  buildId: string
  buildName: string
  loadout: string
  slot: string
  league: string
  budgetAmount: number
  budgetCurrency: BudgetCurrency
  /** Item-level stat minimums used for official trade search filters (backward-compatible key). */
  requirements: UpgradeRequirement[]
  /** Final character stat targets evaluated against the PoB2 post-equip result. */
  buildTargets?: UpgradeRequirement[]
  /** Candidates explicitly saved to this upgrade goal (separate from the temporary shortlist). */
  savedCandidates?: SavedGoalCandidate[]
  craftBudgetId?: string
  updatedAt: number
}

export interface CurrencyConversion {
  amount: number
  source: 'same' | 'exchange'
  rate?: number
  hour?: number
}

export interface BudgetFitResult {
  status: 'unpriced' | 'unknown' | 'within' | 'over'
  converted?: number
  remaining?: number
  overBy?: number
  source?: 'same' | 'exchange'
  hour?: number
  label: string
}

export interface RequirementCheckRow {
  key: UpgradeRequirementKey
  label: string
  shortLabel: string
  unit: '%' | ''
  target: number
  actual: number
  met: boolean
  uncertain: boolean
}

export interface BuildTargetCheckRow {
  key: UpgradeRequirementKey
  label: string
  shortLabel: string
  unit: '%' | ''
  target: number
  actual?: number
  status: 'met' | 'missed' | 'unknown'
  reason?: string
}

const GOALS_KEY = 'lumina.upgrade-goals.v1'
const MAX_GOALS = 24
const MAX_SAVED_CANDIDATES = 8

export function isUpgradeRequirementKey(value: unknown): value is UpgradeRequirementKey {
  return typeof value === 'string' && REQ_BY_KEY.has(value as UpgradeRequirementKey)
}

export function goalScopeKey(buildId: string, loadout: string | undefined, slot: string) {
  return JSON.stringify([buildId, (loadout ?? '').trim(), slot.trim()])
}

export function findUpgradeGoal(
  goals: readonly UpgradeGoal[],
  buildId: string,
  loadout: string | undefined,
  slot: string,
): UpgradeGoal | undefined {
  if (!buildId || !slot) return undefined
  const cleanLoadout = (loadout ?? '').trim()
  const exact = goals.find(g => g.buildId === buildId && g.loadout.trim() === cleanLoadout && g.slot === slot)
  if (exact) return exact
  if (!cleanLoadout) return goals.find(g => g.buildId === buildId && g.slot === slot)
  return undefined
}

function decodeAskingPrice(raw: unknown): AskingPrice | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const p = raw as Partial<AskingPrice>
  if (!isBudgetCurrency(p.currency)) return undefined
  if (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount < 0 || p.amount > 1e9) return undefined
  return {
    amount: p.amount,
    currency: p.currency,
    ...(typeof p.league === 'string' && p.league.trim() && p.league.length <= 80 ? { league: p.league.trim() } : {}),
    ...(typeof p.recordedAt === 'number' && Number.isFinite(p.recordedAt) && p.recordedAt > 0 ? { recordedAt: p.recordedAt } : {}),
  }
}

function decodeSavedCandidates(raw: unknown): SavedGoalCandidate[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: SavedGoalCandidate[] = []
  for (const row of raw.slice(0, MAX_SAVED_CANDIDATES)) {
    if (!row || typeof row !== 'object') continue
    const c = row as Partial<SavedGoalCandidate>
    if (typeof c.id !== 'string' || !c.id.trim() || c.id.length > 80) continue
    if (typeof c.raw !== 'string' || !c.raw.trim() || c.raw.length > 65536) continue
    if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 160) continue
    if (seen.has(c.id.trim())) continue
    seen.add(c.id.trim())
    const askingPrice = decodeAskingPrice(c.askingPrice)
    out.push({
      id: c.id.trim(),
      raw: c.raw,
      name: c.name.trim(),
      ...(typeof c.base === 'string' && c.base.trim() && c.base.length <= 120 ? { base: c.base.trim() } : {}),
      rarity: typeof c.rarity === 'string' && c.rarity.trim() && c.rarity.length <= 40 ? c.rarity.trim() : 'Rare',
      itemClass: typeof c.itemClass === 'string' && c.itemClass.trim() && c.itemClass.length <= 80 ? c.itemClass.trim() : 'Item',
      ...(askingPrice ? { askingPrice } : {}),
      savedAt: typeof c.savedAt === 'number' && Number.isFinite(c.savedAt) && c.savedAt > 0 ? c.savedAt : Date.now(),
    })
  }
  return out
}

export function decodeUpgradeGoals(raw: string | null): UpgradeGoal[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null')
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const out: UpgradeGoal[] = []
    for (const row of parsed.slice(0, MAX_GOALS)) {
      if (!row || typeof row !== 'object') continue
      const r = row as Partial<UpgradeGoal>
      if (typeof r.id !== 'string' || !r.id.trim() || r.id.length > 100) continue
      if (typeof r.buildId !== 'string' || !r.buildId.trim() || r.buildId.length > 100) continue
      if (typeof r.slot !== 'string' || !r.slot.trim() || r.slot.length > 60) continue
      if (!isBudgetCurrency(r.budgetCurrency)) continue
      if (typeof r.budgetAmount !== 'number' || !Number.isFinite(r.budgetAmount) || r.budgetAmount < 0 || r.budgetAmount > 1e9) continue
      const loadout = typeof r.loadout === 'string' && r.loadout.length <= 100 ? r.loadout.trim() : ''
      const scope = goalScopeKey(r.buildId, loadout, r.slot)
      if (seen.has(scope)) continue
      seen.add(scope)
      const reqs: UpgradeRequirement[] = []
      const seenReq = new Set<UpgradeRequirementKey>()
      if (Array.isArray(r.requirements)) {
        for (const req of r.requirements) {
          if (!req || !isUpgradeRequirementKey(req.key) || seenReq.has(req.key)) continue
          if (typeof req.min !== 'number' || !Number.isFinite(req.min) || req.min <= 0 || req.min > 5000) continue
          seenReq.add(req.key)
          reqs.push({ key: req.key, min: Math.round(req.min) })
        }
      }
      const buildTargets: UpgradeRequirement[] = []
      const seenTarget = new Set<UpgradeRequirementKey>()
      if (Array.isArray(r.buildTargets)) {
        for (const tgt of r.buildTargets) {
          if (!tgt || !isUpgradeRequirementKey(tgt.key) || seenTarget.has(tgt.key)) continue
          if (typeof tgt.min !== 'number' || !Number.isFinite(tgt.min) || tgt.min < -100 || tgt.min > 5000) continue
          seenTarget.add(tgt.key)
          buildTargets.push({ key: tgt.key, min: Math.round(tgt.min) })
        }
      }
      const savedCandidates = decodeSavedCandidates(r.savedCandidates)
      out.push({
        id: r.id.trim(),
        buildId: r.buildId.trim(),
        buildName: typeof r.buildName === 'string' && r.buildName.trim() ? r.buildName.trim().slice(0, 100) : 'Build',
        loadout,
        slot: r.slot.trim(),
        league: typeof r.league === 'string' && r.league.length <= 80 ? r.league.trim() : '',
        budgetAmount: r.budgetAmount,
        budgetCurrency: r.budgetCurrency,
        requirements: reqs,
        ...(buildTargets.length ? { buildTargets } : {}),
        ...(savedCandidates.length ? { savedCandidates } : {}),
        ...(typeof r.craftBudgetId === 'string' && r.craftBudgetId.trim() && r.craftBudgetId.length <= 100
          ? { craftBudgetId: r.craftBudgetId.trim() }
          : {}),
        updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
      })
    }
    return out
  } catch {
    return []
  }
}

export function readUpgradeGoals(): UpgradeGoal[] {
  try {
    return decodeUpgradeGoals(localStorage.getItem(GOALS_KEY))
  } catch {
    return []
  }
}

export function saveUpgradeGoals(goals: UpgradeGoal[]): boolean {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(goals.slice(0, MAX_GOALS)))
    return true
  } catch {
    return false
  }
}

export function upsertUpgradeGoal(goals: UpgradeGoal[], next: UpgradeGoal): UpgradeGoal[] {
  const scope = goalScopeKey(next.buildId, next.loadout, next.slot)
  const filtered = goals.filter(g => g.id !== next.id && goalScopeKey(g.buildId, g.loadout, g.slot) !== scope)
  return [next, ...filtered].slice(0, MAX_GOALS)
}

export function removeUpgradeGoal(goals: UpgradeGoal[], id: string): UpgradeGoal[] {
  return goals.filter(g => g.id !== id)
}

export function shortCurrencyName(currency: BudgetCurrency) {
  return currency.replace(' Orb', '')
}

/**
 * Converts a price strictly using direct observed league pair history.
 * Returns `undefined` when no direct conversion exists in that league (never fabricates a rate).
 */
export function convertBudgetCurrency(
  value: number,
  fromCurrency: BudgetCurrency,
  toCurrency: BudgetCurrency,
  league: string,
  history?: MarketHistory,
): CurrencyConversion | undefined {
  if (!Number.isFinite(value) || value < 0) return undefined
  if (fromCurrency === toCurrency || value === 0) {
    return { amount: value, source: 'same' }
  }
  if (!league || !history) return undefined
  const from = marketIdByName(history, league, fromCurrency)
  const to = marketIdByName(history, league, toCurrency)
  if (!from || !to) return undefined
  const obs = pairHistory(history.markets, league, from, to).at(-1)
  if (!obs) return undefined
  return { amount: value * obs.rate, rate: obs.rate, hour: obs.hour, source: 'exchange' }
}

export function evaluateBudgetFit(
  price: AskingPrice | undefined,
  goal: Pick<UpgradeGoal, 'budgetAmount' | 'budgetCurrency' | 'league'> | undefined,
  history?: MarketHistory,
): BudgetFitResult {
  if (!price) return { status: 'unpriced', label: 'Unpriced' }
  if (!goal) {
    return { status: 'unknown', label: price.amount + ' ' + shortCurrencyName(price.currency) }
  }
  const conv = convertBudgetCurrency(price.amount, price.currency, goal.budgetCurrency, goal.league, history)
  if (!conv) {
    return { status: 'unknown', label: 'Conversion unavailable' }
  }
  const diff = goal.budgetAmount - conv.amount
  if (diff >= -1e-6) {
    return {
      status: 'within',
      converted: conv.amount,
      remaining: Math.max(0, diff),
      source: conv.source,
      hour: conv.hour,
      label: 'Within budget',
    }
  }
  return {
    status: 'over',
    converted: conv.amount,
    overBy: Math.abs(diff),
    source: conv.source,
    hour: conv.hour,
    label: 'Over budget',
  }
}

export function evaluateGoalRequirements(item: Item, goal: Pick<UpgradeGoal, 'requirements'>): RequirementCheckRow[] {
  return goal.requirements.map(req => {
    const meta = requirementMeta(req.key)
    const uncertain = item.uncertainStats.has(meta.itemStatKey)
    const actual = item.stats[meta.itemStatKey] ?? 0
    return {
      key: req.key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      unit: meta.unit,
      target: req.min,
      actual,
      met: !uncertain && actual >= req.min,
      uncertain,
    }
  })
}

/**
 * Evaluates final character build targets against the PoB2 post-equip report (`report.replacement`).
 * Any stat that is missing or not reported by PoB2 (or when PoB2 has not run yet) is returned as `'unknown'`.
 */
export function evaluateBuildTargets(
  report: Pick<PobReport, 'replacement'> | undefined,
  goal: Pick<UpgradeGoal, 'buildTargets'>,
): BuildTargetCheckRow[] {
  const targets = goal.buildTargets ?? []
  return targets.map(tgt => {
    const meta = requirementMeta(tgt.key)
    if (!report?.replacement) {
      return {
        key: tgt.key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        unit: meta.unit,
        target: tgt.min,
        status: 'unknown',
        reason: 'Not calculated yet',
      }
    }
    const rawVal = meta.buildStatKey ? report.replacement[meta.buildStatKey] : undefined
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
      return {
        key: tgt.key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        unit: meta.unit,
        target: tgt.min,
        status: 'unknown',
        reason: 'Unavailable in PoB2 report',
      }
    }
    const normalized = meta.buildStatKey === 'EffectiveMovementSpeedMod' ? (rawVal - 1) * 100 : rawVal
    const actual = Math.abs(normalized - Math.round(normalized)) < 0.05 ? Math.round(normalized) : Number(normalized.toFixed(1))
    return {
      key: tgt.key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      unit: meta.unit,
      target: tgt.min,
      actual,
      status: normalized >= tgt.min - 1e-6 ? 'met' : 'missed',
    }
  })
}

export function formatGoalRequirements(requirements: readonly UpgradeRequirement[]): string[] {
  return requirements.map(req => {
    const meta = requirementMeta(req.key)
    return 'Item ' + meta.shortLabel + ' ≥ +' + req.min + meta.unit
  })
}

export function formatBuildTargets(targets: readonly UpgradeRequirement[] | undefined): string[] {
  return (targets ?? []).map(tgt => {
    const meta = requirementMeta(tgt.key)
    return 'Build ' + meta.shortLabel + ' ≥ ' + tgt.min + meta.unit
  })
}

export function formatRecordedTimestamp(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return ''
  try {
    return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace('T', ' ')
  }
}

export function formatRecordedPriceMeta(price: AskingPrice | undefined): string {
  if (!price) return ''
  const parts = ['Recorded asking price']
  if (price.league) parts.push(price.league)
  if (price.recordedAt) parts.push(formatRecordedTimestamp(price.recordedAt))
  return parts.join(' · ')
}

function normRaw(raw: string) {
  return raw.replace(/\r\n?/g, '\n').trim()
}

export function findSavedCandidate(goal: UpgradeGoal | undefined, idOrRaw: string): SavedGoalCandidate | undefined {
  if (!goal?.savedCandidates?.length || !idOrRaw) return undefined
  const norm = normRaw(idOrRaw)
  return goal.savedCandidates.find(c => c.id === idOrRaw || normRaw(c.raw) === norm)
}

export function saveCandidateToGoal(goal: UpgradeGoal, candidate: SavedGoalCandidate): UpgradeGoal {
  const norm = normRaw(candidate.raw)
  const existing = goal.savedCandidates ?? []
  const filtered = existing.filter(c => c.id !== candidate.id && normRaw(c.raw) !== norm)
  const next = [candidate, ...filtered].slice(0, MAX_SAVED_CANDIDATES)
  return { ...goal, savedCandidates: next, updatedAt: Date.now() }
}

export function removeCandidateFromGoal(goal: UpgradeGoal, candidateId: string): UpgradeGoal {
  const existing = goal.savedCandidates ?? []
  const next = existing.filter(c => c.id !== candidateId)
  return { ...goal, savedCandidates: next.length ? next : undefined, updatedAt: Date.now() }
}

export function updateSavedCandidatePrice(
  goal: UpgradeGoal,
  candidateId: string,
  price: AskingPrice | undefined,
): UpgradeGoal {
  const existing = goal.savedCandidates ?? []
  if (!existing.some(c => c.id === candidateId)) return goal
  const next = existing.map(c => {
    if (c.id !== candidateId) return c
    if (!price) {
      const { askingPrice: _removed, ...rest } = c
      return rest
    }
    return { ...c, askingPrice: { ...price } }
  })
  return { ...goal, savedCandidates: next, updatedAt: Date.now() }
}

export function findOrphanedGoals(goals: readonly UpgradeGoal[], knownBuildIds: ReadonlySet<string>): UpgradeGoal[] {
  return goals.filter(g => !knownBuildIds.has(g.buildId))
}

/**
 * Reconnects a saved upgrade goal (and any linked craft budgets) to a new local Planner build ID and loadout,
 * preserving all item filters, build targets, saved candidates, and recorded asking prices.
 */
export function reconnectUpgradeGoal(
  goals: UpgradeGoal[],
  craftBudgets: CraftBudget[],
  goalId: string,
  target: { buildId: string; buildName: string; loadout: string },
): { goals: UpgradeGoal[]; craftBudgets: CraftBudget[]; reconnected?: UpgradeGoal } {
  const existing = goals.find(g => g.id === goalId)
  if (!existing) return { goals, craftBudgets }
  const cleanLoadout = target.loadout.trim()
  const updatedGoal: UpgradeGoal = {
    ...existing,
    buildId: target.buildId,
    buildName: target.buildName,
    loadout: cleanLoadout,
    updatedAt: Date.now(),
  }
  const nextGoals = upsertUpgradeGoal(goals, updatedGoal)
  const nextBudgets = craftBudgets.map(budget => {
    const matchesCraft = (existing.craftBudgetId && budget.id === existing.craftBudgetId) ||
      budget.link?.goalId === existing.id
    if (!matchesCraft || !budget.link) return budget
    return {
      ...budget,
      link: {
        ...budget.link,
        goalId: updatedGoal.id,
        buildId: target.buildId,
        buildName: target.buildName,
        ...(cleanLoadout ? { loadout: cleanLoadout } : { loadout: undefined }),
      },
    }
  })
  return { goals: nextGoals, craftBudgets: nextBudgets, reconnected: updatedGoal }
}

export function replaceUpgradeGoals(next: UpgradeGoal[], persistStorage = true): boolean {
  upgradeGoalsStore.list = next.slice(0, MAX_GOALS)
  upgradeGoalsStore.editorOpen = false
  return persistStorage ? saveUpgradeGoals(upgradeGoalsStore.list) : true
}

export const upgradeGoalsStore = {
  list: readUpgradeGoals(),
  editorOpen: false,
}
