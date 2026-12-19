import { comparisonProblem, type Item } from './items'

export const guardrailStats = [
  'Fire Resistance', 'Cold Resistance', 'Lightning Resistance', 'Chaos Resistance',
  'Strength', 'Dexterity', 'Intelligence',
] as const

export type GuardrailStat = typeof guardrailStats[number]
export type Guardrails = Partial<Record<GuardrailStat, { current: number; minimum: number }>>

interface UpgradeCheck {
  key: GuardrailStat
  unit: string
  from: number
  target: number
  after?: number
  gap?: number
  equipGap?: number
}

export function checkUpgrade(candidate: Item, equipped: Item, guardrails: Guardrails) {
  if (comparisonProblem(candidate, equipped)) return []
  return guardrailStats.flatMap<UpgradeCheck>(key => {
    const guardrail = guardrails[key]
    if (!guardrail) return []
    const unit = key.endsWith('Resistance') ? '%' : ''
    if (equipped.uncertainStats.has(key)) {
      return [{ key, unit, from: guardrail.current, target: guardrail.minimum, after: undefined, gap: undefined, equipGap: undefined }]
    }
    const beforeEquip = guardrail.current - (equipped.stats[key] ?? 0)
    const required = candidate.requirements[key]
    const equipGap = required === undefined ? 0 : Math.max(required - beforeEquip, 0)
    if (candidate.uncertainStats.has(key)) {
      return [{ key, unit, from: guardrail.current, target: guardrail.minimum, after: undefined, gap: undefined, equipGap }]
    }
    const after = beforeEquip + (candidate.stats[key] ?? 0)
    return [{
      key, unit, from: guardrail.current, after, target: guardrail.minimum,
      gap: Math.max(guardrail.minimum - after, 0),
      equipGap,
    }]
  })
}
