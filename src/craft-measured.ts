/** Local summary of a user-entered controlled batch, not a source of item weights. */
export const MAX_MEASURED_TRIALS = 1_000_000_000
const WILSON_Z_95 = 1.959963984540054

export type MeasuredCraftOutcome = {
  trials: number
  hits: number
  fraction: { numerator: bigint; denominator: bigint }
  observed: number
  lower: number
  upper: number
}

export function measureCraftOutcome(hits: number, trials: number): MeasuredCraftOutcome | undefined {
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > MAX_MEASURED_TRIALS ||
      !Number.isSafeInteger(hits) || hits < 0 || hits > trials) return undefined
  const observed = hits / trials
  const z2 = WILSON_Z_95 ** 2
  const factor = 1 + z2 / trials
  // Wilson score interval using the standard two-sided normal critical value.
  // Includes nonzero uncertainty at zero observed successes and at all successes.
  const center = (observed + z2 / (2 * trials)) / factor
  const radius = WILSON_Z_95 * Math.sqrt((observed * (1 - observed)) / trials + z2 / (4 * trials ** 2)) / factor
  let a = hits, b = trials
  while (b) [a, b] = [b, a % b]
  return {
    trials, hits, observed,
    fraction: { numerator: BigInt(hits / a), denominator: BigInt(trials / a) },
    lower: hits === 0 ? 0 : Math.max(0, center - radius),
    upper: hits === trials ? 1 : Math.min(1, center + radius),
  }
}

export function parseMeasuredCraftCounts(hits: string, trials: string) {
  // No decimals, exponent syntax, partial input, automatic pooling, or coercing blanks to zero.
  const parse = (value: string) => /^\d{1,10}$/.test(value.trim()) ? Number(value) : NaN
  return measureCraftOutcome(parse(hits), parse(trials))
}
