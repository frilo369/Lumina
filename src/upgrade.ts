import { itemDifference, type Item } from './items'

export const guardrailStats = [
  'Fire Resistance', 'Cold Resistance', 'Lightning Resistance', 'Chaos Resistance',
  'Strength', 'Dexterity', 'Intelligence',
] as const

export type GuardrailStat = typeof guardrailStats[number]
export type Guardrails = Partial<Record<GuardrailStat, { current: number; minimum: number }>>

export function checkUpgrade(candidate: Item, equipped: Item, guardrails: Guardrails) {
  if (candidate.itemClass !== equipped.itemClass) return []
  const diff = new Map(itemDifference(candidate, equipped).map(row => [row.key, row.delta]))
  return guardrailStats.flatMap(key => {
    const guardrail = guardrails[key]
    if (!guardrail) return []
    const target = Math.max(guardrail.minimum, candidate.requirements[key] ?? -Infinity)
    const after = guardrail.current + (diff.get(key) ?? 0)
    return [{ key, from: guardrail.current, after, target, gap: Math.max(target - after, 0), unit: key.endsWith('Resistance') ? '%' : '' }]
  })
}
