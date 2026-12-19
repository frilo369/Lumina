/** A declared independent, uniform integer toy model. No PoE reroll assumptions. */
export type RerollGoal = 'all' | 'any'
type Fraction = { numerator: bigint; denominator: bigint }
type Range = { name: string; lower: number; upper: number; targetLower?: number; targetUpper?: number }
interface RangeResult extends Range {
  matching: bigint
  possible: bigint
  chance: Fraction
}
export type RerollOddsResult = { error: string } | {
  rows: RangeResult[]
  roundChance: Fraction
  repeatChance: Fraction
  rounds: number
  goal: RerollGoal
}

function reduce(numerator: bigint, denominator: bigint): Fraction {
  let a = numerator, b = denominator
  while (b !== 0n) [a, b] = [b, a % b]
  return { numerator: numerator / a, denominator: denominator / a }
}

const boundedInteger = (text: string): number | undefined =>
  /^[+-]?\d{1,10}$/.test(text) && Math.abs(Number(text)) <= 1e9 ? Number(text) : undefined

/** Exactly integer values in inclusive bands. Blank target sides are unbounded. */
export function evaluateDeclaredRerolls(raw: string, goal: RerollGoal, rounds: number): RerollOddsResult {
  if (goal !== 'all' && goal !== 'any') return { error: 'Choose whether all targets or any target must hit.' }
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 30) return { error: 'Enter 1 to 30 independent repeats.' }
  if (raw.length > 12000) return { error: 'Use up to 12,000 characters.' }
  const lines = raw.split(/\r?\n/).map((line, i) => ({ line: line.trim(), at: i + 1 })).filter(row => row.line)
  if (!lines.length || lines.length > 8) return { error: 'Enter 1 to 8 integer roll ranges.' }
  const names = new Set<string>()
  const rows: RangeResult[] = []
  for (const { line, at } of lines) {
    const [name, lo, hi, targetLo, targetHi, ...extra] = line.split('|').map(value => value.trim())
    if (!name || name.length > 120 || targetHi === undefined || extra.length)
      return { error: 'Line ' + at + ': enter stat | roll min | roll max | target min | target max.' }
    const key = name.toLowerCase()
    if (names.has(key)) return { error: 'Line ' + at + ': duplicate stat name. Use one row per independent roll.' }
    names.add(key)
    const lower = boundedInteger(lo), upper = boundedInteger(hi)
    if (lower === undefined || upper === undefined || upper < lower)
      return { error: 'Line ' + at + ': roll min/max must be ordered whole numbers from -1,000,000,000 to 1,000,000,000.' }
    const targetLower = targetLo ? boundedInteger(targetLo) : undefined
    const targetUpper = targetHi ? boundedInteger(targetHi) : undefined
    if ((targetLo && targetLower === undefined) || (targetHi && targetUpper === undefined) ||
        (!targetLo && !targetHi) || (targetLower !== undefined && targetUpper !== undefined && targetUpper < targetLower))
      return { error: 'Line ' + at + ': add at least one target bound as an ordered whole number within the same limits.' }
    const possible = BigInt(upper - lower + 1)
    const matching = BigInt(Math.max(0, Math.min(upper, targetUpper ?? upper) - Math.max(lower, targetLower ?? lower) + 1))
    rows.push({ name, lower, upper, targetLower, targetUpper, matching, possible, chance: reduce(matching, possible) })
  }
  const combinations = rows.reduce((total, row) => total * row.possible, 1n)
  const favorable = goal === 'all'
    ? rows.reduce((total, row) => total * row.matching, 1n)
    : combinations - rows.reduce((total, row) => total * (row.possible - row.matching), 1n)
  const roundChance = reduce(favorable, combinations)
  const trialsDenom = roundChance.denominator ** BigInt(rounds)
  const misses = (roundChance.denominator - roundChance.numerator) ** BigInt(rounds)
  return { rows, roundChance, repeatChance: reduce(trialsDenom - misses, trialsDenom), rounds, goal }
}
