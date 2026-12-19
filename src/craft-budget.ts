import { marketIdByName, pairHistory, type MarketHistory } from './market'

export const budgetCurrencies = ['Exalted Orb', 'Divine Orb', 'Chaos Orb'] as const
export type BudgetCurrency = typeof budgetCurrencies[number]
export interface Material { name: string; count: number; price?: { amount: number; currency: BudgetCurrency } }
export interface CraftLink {
  goalId?: string
  buildId?: string
  buildName?: string
  loadout?: string
  slot?: string
  itemBase?: string
  itemLevel?: number
  targetMods?: string[]
}
export interface CraftBudget {
  id?: string
  name: string; league: string; currency: BudgetCurrency; attempts: number; materials: Material[]
  hitChance?: number
  baseCost?: { amount: number; currency: BudgetCurrency }
  link?: CraftLink
}
export interface CraftLibrary {
  activeId: string
  budgets: CraftBudget[]
}
const defaultBudget: CraftBudget = { id: 'default', name: 'New craft', league: '', currency: 'Exalted Orb', attempts: 1, materials: [] }

export function isBudgetCurrency(value: unknown): value is BudgetCurrency {
  return budgetCurrencies.some(currency => currency === value)
}

function boundedNumber(value: unknown, upper: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= upper
}

function decodeBudgetObject(data: Partial<CraftBudget> | null, fallbackId = 'default'): CraftBudget {
  if (!data || typeof data !== 'object') return { ...defaultBudget, id: fallbackId, materials: [] }
  const materials = Array.isArray(data.materials) ? data.materials.slice(0, 32).flatMap(row => {
    if (!row || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 100 ||
        !Number.isInteger(row.count) || !boundedNumber(row.count, 100000) || row.count === 0) return []
    const price = row.price && isBudgetCurrency(row.price.currency) && boundedNumber(row.price.amount, 1e9)
      ? { amount: row.price.amount, currency: row.price.currency } : undefined
    return [{ name: row.name, count: row.count, price }]
  }) : []
  const id = typeof data.id === 'string' && data.id.trim() && data.id.length <= 100 ? data.id.trim() : fallbackId
  const hitChance = typeof data.hitChance === 'number' && Number.isFinite(data.hitChance) && data.hitChance >= 0.01 && data.hitChance <= 100
    ? data.hitChance : undefined
  const baseCost = data.baseCost && isBudgetCurrency(data.baseCost.currency) && boundedNumber(data.baseCost.amount, 1e9)
    ? { amount: data.baseCost.amount, currency: data.baseCost.currency } : undefined
  let link: CraftLink | undefined
  if (data.link && typeof data.link === 'object') {
    const raw = data.link
    const str = (v: unknown, max = 100) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined
    const targetMods = Array.isArray(raw.targetMods)
      ? raw.targetMods.filter((m): m is string => typeof m === 'string' && m.trim().length > 0 && m.length <= 120).slice(0, 12).map(m => m.trim())
      : undefined
    const itemLevel = typeof raw.itemLevel === 'number' && Number.isInteger(raw.itemLevel) && raw.itemLevel >= 1 && raw.itemLevel <= 100
      ? raw.itemLevel : undefined
    const parsedLink: CraftLink = {
      ...(str(raw.goalId) ? { goalId: str(raw.goalId) } : {}),
      ...(str(raw.buildId) ? { buildId: str(raw.buildId) } : {}),
      ...(str(raw.buildName) ? { buildName: str(raw.buildName) } : {}),
      ...(str(raw.loadout) ? { loadout: str(raw.loadout) } : {}),
      ...(str(raw.slot, 60) ? { slot: str(raw.slot, 60) } : {}),
      ...(str(raw.itemBase) ? { itemBase: str(raw.itemBase) } : {}),
      ...(itemLevel !== undefined ? { itemLevel } : {}),
      ...(targetMods?.length ? { targetMods } : {}),
    }
    if (Object.keys(parsedLink).length) link = parsedLink
  }
  return {
    id,
    name: typeof data.name === 'string' && data.name.trim() && data.name.length <= 100 ? data.name.trim() : defaultBudget.name,
    league: typeof data.league === 'string' && data.league.length <= 80 ? data.league : '',
    currency: isBudgetCurrency(data.currency) ? data.currency : defaultBudget.currency,
    attempts: Number.isInteger(data.attempts) && boundedNumber(data.attempts, 100000) && data.attempts > 0 ? data.attempts : 1,
    materials,
    ...(hitChance !== undefined ? { hitChance } : {}),
    ...(baseCost ? { baseCost } : {}),
    ...(link ? { link } : {}),
  }
}

export function decodeCraftBudget(raw: string | null): CraftBudget {
  try {
    const data = JSON.parse(raw ?? 'null') as Partial<CraftBudget> | null
    const decoded = decodeBudgetObject(data)
    delete decoded.id
    return decoded
  } catch { return { name: defaultBudget.name, league: '', currency: defaultBudget.currency, attempts: 1, materials: [] } }
}

export function decodeCraftLibrary(rawLibrary: string | null, legacySingleRaw: string | null = null): CraftLibrary {
  try {
    const parsed = JSON.parse(rawLibrary ?? 'null') as Partial<CraftLibrary> | null
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.budgets) && parsed.budgets.length) {
      const seen = new Set<string>()
      const budgets: CraftBudget[] = []
      for (let i = 0; i < Math.min(20, parsed.budgets.length); i++) {
        const entry = decodeBudgetObject(parsed.budgets[i], 'craft-' + (i + 1))
        if (seen.has(entry.id!)) continue
        seen.add(entry.id!)
        budgets.push(entry)
      }
      if (budgets.length) {
        const activeId = typeof parsed.activeId === 'string' && budgets.some(b => b.id === parsed.activeId)
          ? parsed.activeId : budgets[0].id!
        return { activeId, budgets }
      }
    }
  } catch { /* Fall back to single legacy craft budget or default. */ }
  const legacy = legacySingleRaw ? decodeCraftBudget(legacySingleRaw) : decodeCraftBudget(null)
  const first: CraftBudget = { ...legacy, id: 'default' }
  return { activeId: 'default', budgets: [first] }
}

export function craftOddsEstimate(hitChancePercent: number) {
  if (!Number.isFinite(hitChancePercent) || hitChancePercent < 0.01 || hitChancePercent > 100) return undefined
  const p = hitChancePercent / 100
  const average = 1 / p
  if (p >= 1) return { average: 1, median: 1, p90: 1 }
  const logMiss = Math.log1p(-p)
  const median = Math.ceil(Math.log(0.5) / logMiss)
  const p90 = Math.ceil(Math.log(0.1) / logMiss)
  return { average, median, p90 }
}

// A blank price field only clears a price in the budget currency, because the form cannot show one saved in another currency.
export function updateMaterial(material: Material, count: number, price: string, currency: BudgetCurrency): Material {
  const numeric = Number(price)
  if (!Number.isInteger(count) || count < 1 || count > 100000 ||
    (price.trim() && (!Number.isFinite(numeric) || numeric < 0 || numeric > 1e9))) {
    throw new Error('Check the material quantity and optional price.')
  }
  const kept = material.price && material.price.currency !== currency ? material.price : undefined
  return { name: material.name, count, price: price.trim() ? { amount: numeric, currency } : kept }
}

export function budgetPrices(plan: CraftBudget, history?: MarketHistory) {
  const to = marketIdByName(history, plan.league, plan.currency)
  return plan.materials.map(material => {
    const manual = material.price
    if (manual && (manual.currency === plan.currency || manual.amount === 0)) return { unit: manual.amount, source: 'manual' as const }
    if (!manual && material.name.trim().toLowerCase() === plan.currency.toLowerCase()) return { unit: 1, source: 'same' as const }
    const from = marketIdByName(history, plan.league, manual?.currency ?? material.name)
    const observation = from && to && history ? pairHistory(history.markets, plan.league, from, to).at(-1) : undefined
    if (observation) {
      return { unit: (manual?.amount ?? 1) * observation.rate, source: manual ? 'manual-exchange' as const : 'exchange' as const, hour: observation.hour }
    }
    return undefined
  })
}

export function resolveCraftBaseCost(plan: CraftBudget, history?: MarketHistory) {
  const base = plan.baseCost
  if (!base) return undefined
  if (base.currency === plan.currency || base.amount === 0) return { amount: base.amount, source: 'manual' as const }
  const from = marketIdByName(history, plan.league, base.currency)
  const to = marketIdByName(history, plan.league, plan.currency)
  const observation = from && to && history ? pairHistory(history.markets, plan.league, from, to).at(-1) : undefined
  if (observation) {
    return { amount: base.amount * observation.rate, source: 'manual-exchange' as const, hour: observation.hour }
  }
  return { amount: undefined, source: 'unavailable' as const }
}

export interface CraftBudgetTotals {
  prices: ReturnType<typeof budgetPrices>
  baseResolved: ReturnType<typeof resolveCraftBaseCost>
  baseKnown: number
  baseMissingConversion: boolean
  perAttempt: number
  materialsTotal: number
  total: number
  unpricedMaterials: string[]
  incomplete: number
  allUnavailable: boolean
}

export function craftBudgetSimulatorSeed(plan: CraftBudget, totals: CraftBudgetTotals) {
  if (!plan.materials.length || totals.unpricedMaterials.length || totals.prices.length !== plan.materials.length ||
      !Number.isFinite(totals.perAttempt) || totals.perAttempt <= 0 || totals.perAttempt > 1_000_000_000 ||
      !Number.isSafeInteger(plan.attempts) || plan.attempts < 1 || plan.attempts > 10_000 ||
      !isBudgetCurrency(plan.currency)) return undefined
  if (plan.hitChance !== undefined && (!Number.isFinite(plan.hitChance) || plan.hitChance < 0 || plan.hitChance > 100)) return undefined
  return {
    probabilityPercent: plan.hitChance,
    attemptCost: totals.perAttempt,
    attempts: plan.attempts,
    costUnit: plan.currency,
    source: 'Saved budget (materials only): ' + plan.name + (plan.league ? ' / ' + plan.league : ''),
  }
}

export function evaluateCraftBudget(plan: CraftBudget, history?: MarketHistory): CraftBudgetTotals {
  const prices = budgetPrices(plan, history)
  const baseResolved = resolveCraftBaseCost(plan, history)
  const baseMissingConversion = Boolean(baseResolved && baseResolved.amount === undefined)
  const baseKnown = baseResolved?.amount ?? 0
  const perAttempt = prices.reduce((sum, row, i) => sum + (row ? row.unit * plan.materials[i].count : 0), 0)
  const unpricedMaterials = plan.materials.filter((_, i) => !prices[i]).map(m => m.name)
  const incomplete = unpricedMaterials.length + (baseMissingConversion ? 1 : 0)
  const materialsTotal = perAttempt * plan.attempts
  const total = baseKnown + materialsTotal
  const totalLines = prices.length + (plan.baseCost ? 1 : 0)
  const allUnavailable = totalLines > 0 && incomplete === totalLines
  return {
    prices,
    baseResolved,
    baseKnown,
    baseMissingConversion,
    perAttempt,
    materialsTotal,
    total,
    unpricedMaterials,
    incomplete,
    allUnavailable,
  }
}
