import assert from 'node:assert/strict'
import test from 'node:test'
import { simulateCraftAttempts, simulateCraftSequence, validateCraftSimulation, type CraftSimulationInput } from '../src/craft-simulator'

const example: CraftSimulationInput = {
  seed: 0, trials: 5000, scenario: { probability: 0.5, attemptCost: 10, attempts: 2, fallbackCost: 100 },
}
const near = (value: number, target: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(value - target) < tolerance, value + ' should be close to ' + target)

test('bounded craft simulation derives exact binary success, purchase fallback and unconditional spend', () => {
  const stats = simulateCraftAttempts(example)
  near(stats.success, 0.75)
  near(stats.miss, 0.25)
  near(stats.expectedAttempts, 1.5)
  // .5 * 10 first hit + .25 * 20 second hit + .25 * 120 capped miss.
  near(stats.expectedSpend, 40)
  assert.equal(stats.p50Spend, 10)
  assert.equal(stats.p90Spend, 120)
  assert.equal(stats.capSpend, 120)
  assert.equal(stats.hasFallback, true)
  const stop = simulateCraftAttempts({ ...example, scenario: { ...example.scenario, fallbackCost: undefined } })
  assert.equal(stop.hasFallback, false)
  near(stop.expectedSpend, 15)
  assert.equal(stop.p90Spend, 20)
  assert.equal(stop.trials.crafted, stats.trials.crafted, 'the same seed and odds produce the same craft outcomes')
})

test('craft RNG is stable including seed zero; seeded sampling interval is separate from exact model', () => {
  const result = simulateCraftAttempts(example)
  assert.deepEqual(result, simulateCraftAttempts(example))
  const changed = simulateCraftAttempts({ ...example, seed: 923 })
  assert.notEqual(changed.trials.crafted, result.trials.crafted)
  assert.equal(changed.success, result.success)
  assert.equal(result.trials.crafted + result.trials.missed, result.trials.count)
  assert.ok(result.trials.low < result.trials.crafted / result.trials.count)
  assert.ok(result.trials.high > result.trials.crafted / result.trials.count)
  near(result.trials.meanSpend, result.expectedSpend, 4)
})

test('craft simulation handles impossibility, guaranteed success and tiny chances without fabricated certainty', () => {
  const run = (probability: number, attempts = 2) =>
    simulateCraftAttempts({ ...example, scenario: { ...example.scenario, probability, attempts } })
  assert.equal(run(1).expectedSpend, 10)
  assert.equal(run(1).capSpend, 10)
  assert.equal(run(1).trials.missed, 0)
  assert.equal(run(1).trials.high, 1)
  assert.equal(run(0).expectedSpend, 120)
  assert.equal(run(0).p50Spend, 120)
  assert.equal(run(0).trials.low, 0)
  assert.equal(run(0).trials.crafted, 0)
  const tiny = run(1e-12, 10_000)
  near(tiny.expectedAttempts, 10_000, 0.001)
  assert.ok(tiny.success > 0)
  assert.ok(tiny.miss < 1)
})

test('craft simulator validates limits instead of guessing data for invalid input', () => {
  const invalid = [
    { ...example, seed: -1 },
    { ...example, seed: 2 ** 32 },
    { ...example, trials: 20_001 },
    { ...example, scenario: { ...example.scenario, probability: Number.NaN } },
    { ...example, scenario: { ...example.scenario, probability: 1.01 } },
    { ...example, scenario: { ...example.scenario, attempts: 2.5 } },
    { ...example, scenario: { ...example.scenario, attemptCost: 0 } },
    { ...example, scenario: { ...example.scenario, fallbackCost: -1 } },
  ]
  for (const input of invalid) {
    assert.notEqual(validateCraftSimulation(input), undefined)
    assert.throws(() => simulateCraftAttempts(input))
  }
})

test('staged model pays only reached stages, then restarts the whole sequence on failure', () => {
  const input = { stages: [{ probability: 0.5, cost: 10 }, { probability: 0.25, cost: 20 }],
    restarts: 1, seed: 0, trials: 12000 }
  const result = simulateCraftSequence(input)
  near(result.clearCycle, 0.125)
  near(result.success, 0.234375)
  near(result.miss, 0.765625)
  near(result.expectedCycleSpend, 20)
  near(result.expectedCycles, 1.875)
  near(result.expectedSpend, 37.5)
  assert.equal(result.cycleLimit, 2)
  assert.deepEqual(simulateCraftSequence(input), result)
  assert.equal(result.trials.crafted + result.trials.missed, input.trials)
  assert.ok([20, 30, 40, 60].includes(result.trials.p50Spend))
  assert.equal(result.trials.p90Spend, 60)
})

test('staged certainty consumes one cycle, while an impossible early stage never pays later costs', () => {
  const input = { stages: [{ probability: 1, cost: 4 }, { probability: 1, cost: 42 }],
    restarts: 3, seed: 42, trials: 20 }
  const certain = simulateCraftSequence(input)
  assert.equal(certain.expectedSpend, 46)
  assert.equal(certain.trials.p50Spend, 46)
  const failImmediately = simulateCraftSequence({ ...input, stages: [{ probability: 0, cost: 4 }, input.stages[1]] })
  assert.equal(failImmediately.miss, 1)
  assert.equal(failImmediately.expectedSpend, 16)
  assert.equal(failImmediately.trials.crafted, 0)
  assert.equal(failImmediately.trials.p50Spend, 16)
  assert.throws(() => simulateCraftSequence({ ...input, restarts: 100 }))
  assert.throws(() => simulateCraftSequence({ ...input, stages: [input.stages[0]] }))
  assert.throws(() => simulateCraftSequence({ ...input, stages: [...input.stages, { probability: 0.5, cost: Number.NaN }] }))
})
