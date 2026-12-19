import { craftOddsEstimate, type CraftBudget, type CraftBudgetTotals } from './craft-budget'

export interface CraftDecisionInputs {
  askingPrice?: number
  craftSpendCap?: number
  baseTreatment: 'one-time' | 'each-attempt'
}

export type CraftDecision =
  | { kind: 'incomplete'; missing: string[] }
  | { kind: 'invalid' }
  | {
    kind: 'ready'
    fixed: number
    perTry: number
    maxTries: number
    maxCraftSpend: number
    nextTryCost: number
    askingPrice?: number
    fallbackCeiling?: number
    odds?: {
      success: number
      failure: number
      averageUncappedCost: number
      cost90: number
      expectedCraftSpend: number
      expectedWithFallback?: number
      breakEvenChance?: number
    }
  }

const nonnegative = (n: number) => Number.isFinite(n) && n >= 0
const optionalMoney = (value: number | undefined) => value === undefined || (nonnegative(value) && value <= 1e9)

/** A decision worksheet, not a simulator for success probability or mod weights. */
export function evaluateCraftDecision(plan: CraftBudget, totals: CraftBudgetTotals, inputs: CraftDecisionInputs): CraftDecision {
  const { askingPrice, craftSpendCap, baseTreatment } = inputs
  if (!optionalMoney(askingPrice) || askingPrice === 0 || !optionalMoney(craftSpendCap) ||
      (baseTreatment !== 'one-time' && baseTreatment !== 'each-attempt') ||
      !Number.isSafeInteger(plan.attempts) || plan.attempts < 1 || plan.attempts > 100000 ||
      !nonnegative(totals.baseKnown) || !nonnegative(totals.perAttempt)) return { kind: 'invalid' }
  const missing = [
    ...(totals.baseMissingConversion ? ['Starting base currency conversion'] : []),
    ...totals.unpricedMaterials,
  ]
  if (missing.length) return { kind: 'incomplete', missing }
  if (!plan.materials.length && !plan.baseCost) return { kind: 'incomplete', missing: ['Material prices or a starting base cost'] }

  const fixed = baseTreatment === 'one-time' ? totals.baseKnown : 0
  const perTry = totals.perAttempt + (baseTreatment === 'each-attempt' ? totals.baseKnown : 0)
  const rawCap = craftSpendCap === undefined ? plan.attempts : craftSpendCap < fixed ? 0 :
    perTry === 0 ? plan.attempts : (craftSpendCap - fixed) / perTry
  // Correct only roundoff close to an integer attempt (e.g. 0.3 / 0.1).
  // Clamp before adding the epsilon so a tiny per-try cost still respects a zero cap.
  const boundedCap = Math.min(plan.attempts, rawCap)
  const maxForCap = Math.floor(boundedCap + Math.max(1, boundedCap) * Number.EPSILON * 4)
  const maxTries = Math.min(plan.attempts, Math.max(0, maxForCap))
  const maxCraftSpend = maxTries ? fixed + perTry * maxTries : 0
  const nextTryCost = fixed + perTry
  const result: Extract<CraftDecision, { kind: 'ready' }> = {
    kind: 'ready', fixed, perTry, maxTries, maxCraftSpend, nextTryCost, askingPrice,
    ...(askingPrice !== undefined ? { fallbackCeiling: maxCraftSpend + askingPrice } : {}),
  }
  const stats = plan.hitChance === undefined ? undefined : craftOddsEstimate(plan.hitChance)
  if (stats && plan.hitChance !== undefined) {
    const chance = plan.hitChance / 100
    const success = maxTries <= 0 ? 0 : chance >= 1 ? 1 : -Math.expm1(maxTries * Math.log1p(-chance))
    const failure = maxTries <= 0 ? 1 : chance >= 1 ? 0 : Math.exp(maxTries * Math.log1p(-chance))
    // E[min(T,n)] = (1 - (1-p)^n) / p, for independent identical attempts.
    const expectedCraftSpend = maxTries ? fixed + perTry * success / chance : 0
    const breakEven = askingPrice === undefined || askingPrice <= fixed ? undefined : perTry / (askingPrice - fixed)
    result.odds = {
      success, failure,
      averageUncappedCost: fixed + perTry * stats.average,
      cost90: fixed + perTry * stats.p90,
      expectedCraftSpend,
      ...(askingPrice !== undefined ? { expectedWithFallback: expectedCraftSpend + failure * askingPrice } : {}),
      ...(breakEven !== undefined && Number.isFinite(breakEven) ? { breakEvenChance: breakEven } : {}),
    }
  }
  return result
}
