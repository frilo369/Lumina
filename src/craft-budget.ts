import { marketIdByName, pairHistory, type MarketHistory } from './market'

export const budgetCurrencies = ['Exalted Orb', 'Divine Orb', 'Chaos Orb'] as const
export type BudgetCurrency = typeof budgetCurrencies[number]
export interface Material { name: string; count: number; price?: { amount: number; currency: BudgetCurrency } }
export interface CraftBudget {
  id?: string
  name: string; league: string; currency: BudgetCurrency; attempts: number; materials: Material[]
  hitChance?: number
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
  const id = typeof data.id === 'string' && data.id.trim() && data.id.length <= 100 ? data.id : fallbackId
  const hitChance = typeof data.hitChance === 'number' && Number.isFinite(data.hitChance) && data.hitChance > 0 && data.hitChance <= 100
    ? data.hitChance : undefined
  return {
    id,
    name: typeof data.name === 'string' && data.name.trim() && data.name.length <= 100 ? data.name : defaultBudget.name,
    league: typeof data.league === 'string' && data.league.length <= 80 ? data.league : '',
    currency: isBudgetCurrency(data.currency) ? data.currency : defaultBudget.currency,
    attempts: Number.isInteger(data.attempts) && boundedNumber(data.attempts, 100000) && data.attempts > 0 ? data.attempts : 1,
    materials,
    ...(hitChance !== undefined ? { hitChance } : {}),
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
  if (!Number.isFinite(hitChancePercent) || hitChancePercent <= 0 || hitChancePercent > 100) return undefined
  const p = hitChancePercent / 100
  const average = 1 / p
  if (p >= 1) return { average: 1, median: 1, p90: 1 }
  const median = Math.ceil(Math.log(0.5) / Math.log(1 - p))
  const p90 = Math.ceil(Math.log(0.1) / Math.log(1 - p))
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
