/** Bounded, same-input craft experiments; no item data or estimated game odds. */
export interface CraftAttemptScenario {
  probability: number
  attemptCost: number
  attempts: number
  fallbackCost?: number
}

export interface CraftSimulationInput {
  scenario: CraftAttemptScenario
  seed: number
  trials: number
}

export const simulationLimits = { attempts: 10_000, cost: 1_000_000_000, trials: 20_000 } as const

export function validateCraftSimulation({ scenario, seed, trials }: CraftSimulationInput): string | undefined {
  if (!Number.isFinite(scenario.probability) || scenario.probability < 0 || scenario.probability > 1) {
    return 'Enter a probability from 0% through 100%.'
  }
  if (!Number.isFinite(scenario.attemptCost) || scenario.attemptCost <= 0 || scenario.attemptCost > simulationLimits.cost) {
    return 'Enter an attempt cost greater than zero and at most 1 billion.'
  }
  if (!Number.isInteger(scenario.attempts) || scenario.attempts < 1 || scenario.attempts > simulationLimits.attempts) {
    return 'Enter an attempt limit from 1 through 10,000.'
  }
  if (scenario.fallbackCost !== undefined &&
    (!Number.isFinite(scenario.fallbackCost) || scenario.fallbackCost < 0 || scenario.fallbackCost > simulationLimits.cost)) {
    return 'Enter a purchase cost from zero through 1 billion, or leave it blank.'
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return 'Enter a whole-number seed from 0 through 4,294,967,295.'
  if (!Number.isInteger(trials) || trials < 1 || trials > simulationLimits.trials) return 'Enter between 1 and 20,000 trials.'
}

function seededUniform(seed: number) {
  // Mulberry32. Stable across platforms and seeds including zero; not cryptographic.
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let z = Math.imul(state ^ (state >>> 15), state | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}

function trialWilson95(successes: number, trials: number) {
  const z = 1.959963984540054
  const fraction = successes / trials
  const denominator = 1 + z ** 2 / trials
  const centre = (fraction + z ** 2 / (2 * trials)) / denominator
  const radius = z * Math.sqrt(fraction * (1 - fraction) / trials + z ** 2 / (4 * trials ** 2)) / denominator
  return { low: successes ? Math.max(0, centre - radius) : 0, high: successes === trials ? 1 : Math.min(1, centre + radius) }
}

/** Exact bounded geometric model plus a seeded sample from the same assumed distribution. */
export function simulateCraftAttempts(input: CraftSimulationInput) {
  const validation = validateCraftSimulation(input)
  if (validation) throw new Error(validation)
  const { scenario: { probability, attemptCost, attempts, fallbackCost }, seed, trials } = input
  const logFailure = Math.log1p(-probability)
  const success = probability === 1 ? 1 : -Math.expm1(attempts * logFailure) || 0
  const miss = Math.exp(attempts * logFailure)
  const missSpend = attempts * attemptCost + (fallbackCost ?? 0)
  const expectedAttempts = probability ? success / probability : attempts
  const exactSpendAt = (q: number) => {
    if (q > success || probability === 0) return missSpend
    if (probability === 1) return attemptCost
    // First attempt at which the cumulative mass is at least q.
    let n = Math.min(attempts, Math.max(1, Math.ceil(Math.log1p(-q) / logFailure)))
    const cdf = (count: number) => -Math.expm1(count * logFailure)
    // Correct floating-point inversion at an integer boundary against the CDF.
    while (n > 1 && cdf(n - 1) >= q) n--
    while (n < attempts && cdf(n) < q) n++
    return n * attemptCost
  }
  const rng = seededUniform(seed)
  let crafted = 0
  let spend = 0
  for (let i = 0; i < trials; i++) {
    const u = rng()
    if (u >= success) {
      spend += missSpend
    } else {
      crafted++
      // Inverse geometric sampler: no spend-time loop even with 10,000 attempts.
      const n = probability === 1 ? 1 :
        Math.min(attempts, Math.max(1, Math.floor(Math.log1p(-u) / logFailure) + 1))
      spend += n * attemptCost
    }
  }
  return {
    success, miss, expectedAttempts,
    expectedSpend: expectedAttempts * attemptCost + miss * (fallbackCost ?? 0),
    p50Spend: exactSpendAt(0.5),
    p90Spend: exactSpendAt(0.9),
    capSpend: probability === 1 ? attemptCost : missSpend,
    hasFallback: fallbackCost !== undefined,
    trials: { count: trials, crafted, missed: trials - crafted, meanSpend: spend / trials, ...trialWilson95(crafted, trials) },
  }
}

export interface CraftSequenceStage {
  probability: number
  cost: number
}
export interface CraftSequenceInput {
  stages: readonly CraftSequenceStage[]
  restarts: number
  seed: number
  trials: number
}

export const sequenceLimits = { stages: 4, restarts: 99 } as const

export function validateCraftSequence(input: CraftSequenceInput): string | undefined {
  if (!Array.isArray(input.stages) || input.stages.length < 2 || input.stages.length > sequenceLimits.stages) {
    return 'Enter between two and four consecutive stages.'
  }
  for (const [index, step] of input.stages.entries()) {
    if (!Number.isFinite(step.probability) || step.probability < 0 || step.probability > 1) {
      return 'Stage ' + (index + 1) + ': enter a conditional chance from 0% through 100%.'
    }
    if (!Number.isFinite(step.cost) || step.cost <= 0 || step.cost > simulationLimits.cost) {
      return 'Stage ' + (index + 1) + ': enter a cost greater than zero and at most 1 billion.'
    }
  }
  if (!Number.isInteger(input.restarts) || input.restarts < 0 || input.restarts > sequenceLimits.restarts) {
    return 'Enter between zero and 99 restarts after the first cycle.'
  }
  return validateCraftSimulation({ seed: input.seed, trials: input.trials,
    scenario: { probability: 1, attemptCost: 1, attempts: 1 } })
}

/**
 * Each reached stage is paid exactly once per cycle. A failed stage discards
 * that partial item and starts over; successes accumulate only within a cycle.
 * The scope is stationary Bernoulli inputs, not an in-game state machine.
 */
export function simulateCraftSequence(input: CraftSequenceInput) {
  const validation = validateCraftSequence(input)
  if (validation) throw new Error(validation)
  const { stages, restarts, seed, trials } = input
  const cycleLimit = 1 + restarts
  let clearCycle = 1
  let expectedCycleSpend = 0
  for (const step of stages) {
    expectedCycleSpend += clearCycle * step.cost
    clearCycle *= step.probability
  }
  const logMiss = Math.log1p(-clearCycle)
  const success = clearCycle === 1 ? 1 : -Math.expm1(cycleLimit * logMiss) || 0
  const miss = Math.exp(cycleLimit * logMiss)
  const expectedCycles = clearCycle ? success / clearCycle : cycleLimit

  // Within one cycle, the outcome buckets are failure at a particular step
  // or clearing every step. The same draw determines outcome and paid prefix.
  const terminal: { ceiling: number; cost: number; success: boolean }[] = []
  let reach = 1
  let cycleSpend = 0
  for (const step of stages) {
    cycleSpend += step.cost
    reach *= step.probability
    terminal.push({ ceiling: 1 - reach, cost: cycleSpend, success: false })
  }
  terminal.push({ ceiling: 1, cost: cycleSpend, success: true })
  const uniform = seededUniform(seed)
  let crafted = 0
  const spends: number[] = []
  for (let trial = 0; trial < trials; trial++) {
    let total = 0
    for (let cycle = 0; cycle < cycleLimit; cycle++) {
      const draw = uniform()
      const outcome = terminal.find(bucket => draw < bucket.ceiling)!
      total += outcome.cost
      if (outcome.success) {
        crafted++
        break
      }
    }
    spends.push(total)
  }
  spends.sort((a, b) => a - b)
  const percentile = (q: number) => spends[Math.ceil(q * trials) - 1]
  return {
    cycleLimit, clearCycle, success, miss, expectedCycles, expectedCycleSpend,
    expectedSpend: expectedCycles * expectedCycleSpend,
    trials: { count: trials, crafted, missed: trials - crafted, p50Spend: percentile(0.5), p90Spend: percentile(0.9) },
  }
}
