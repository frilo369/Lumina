import type { CraftEmulatorOperation, CraftEmulatorSession } from './craft-emulator'
import { CRAFT_SEED_MAX, CRAFT_SEQUENCE_LIMIT, runCraftSequence, validateCraftTarget, type CraftSequenceStep } from './craft-sequence'

export const CRAFT_STATEFUL_TRIAL_LIMIT = 500

export interface CraftStatefulTrialOptions {
  seed: number
  targetId?: string
  minOpenPrefixes?: number
  minOpenSuffixes?: number
  trials: number
  stopAtTarget?: boolean
}

export interface CraftStatefulTrialReport {
  trials: number
  seed: number
  targetId?: string
  minOpenPrefixes: number
  minOpenSuffixes: number
  /** Resolved trials with the target present at the end. */
  hits: number
  noHits: number
  blocked: number
  resolved: number
  /** These fractions describe the seeded local sample, never actual game odds. */
  observedHitFraction?: number
  observedEverHitFraction?: number
  everHits: number
  usage: { operation: CraftEmulatorOperation; applications: number }[]
  blockedReasons: { reason: string; count: number }[]
}

/** Trial zero uses the selected seed; later trials use distinct 32-bit seeds. */
export function statefulCraftTrialSeed(seed: number, index: number): number {
  // Multiplication by this odd value permutes 32-bit integers.
  return (seed + Math.imul(index, 0x9e3779b9)) >>> 0
}

/** Replay the existing local rule engine from the same immutable item each time. */
export function runCraftStatefulTrials(
  initial: CraftEmulatorSession,
  steps: readonly CraftSequenceStep[],
  options: CraftStatefulTrialOptions,
): CraftStatefulTrialReport {
  const { trials, seed, targetId, minOpenPrefixes = 0, minOpenSuffixes = 0 } = options
  const stopAtTarget = options.stopAtTarget ?? true
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > CRAFT_STATEFUL_TRIAL_LIMIT) {
    throw new Error('Choose 1 to ' + CRAFT_STATEFUL_TRIAL_LIMIT + ' local trials.')
  }
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > CRAFT_SEED_MAX) {
    throw new Error('Use an integer seed from 0 to 4294967295.')
  }
  if (!steps.length || steps.length > CRAFT_SEQUENCE_LIMIT) {
    throw new Error('Choose 1 to ' + CRAFT_SEQUENCE_LIMIT + ' currency steps.')
  }
  validateCraftTarget(initial,targetId,minOpenPrefixes,minOpenSuffixes)
  if (!targetId && minOpenPrefixes === 0 && minOpenSuffixes === 0) {
    throw new Error('Select a target from this exact base and item level, or require an open slot.')
  }

  let hits = 0
  let noHits = 0
  let blocked = 0
  let everHits = 0
  const byOperation = new Map<CraftEmulatorOperation, number>()
  const byReason = new Map<string, number>()
  for (let index = 0; index < trials; index++) {
    const trial = runCraftSequence(initial, steps, {
      mode: 'catalog-weight', seed: statefulCraftTrialSeed(seed, index), targetId, minOpenPrefixes, minOpenSuffixes, stopAtTarget,
    })
    // Count applied actions only, including work consumed before a later block.
    for (let applied = 0; applied < trial.applied; applied++) {
      const { operation } = steps[applied]
      byOperation.set(operation, (byOperation.get(operation) ?? 0) + 1)
    }
    if (trial.status === 'blocked') {
      blocked++
      const reason = trial.reason ?? 'Local sequence was blocked.'
      byReason.set(reason, (byReason.get(reason) ?? 0) + 1)
      continue
    }
    if (trial.targetAtEnd) hits++
    else noHits++
    if (trial.firstHitStep !== undefined) everHits++
  }
  const resolved = hits + noHits
  return {
    trials, seed, targetId, minOpenPrefixes, minOpenSuffixes, hits, noHits, blocked, resolved, everHits,
    ...(resolved ? { observedHitFraction: hits / resolved, observedEverHitFraction: everHits / resolved } : {}),
    usage: [...new Set(steps.map(step => step.operation))].flatMap(operation => {
      const applications = byOperation.get(operation)
      return applications ? [{ operation, applications }] : []
    }),
    blockedReasons: [...byReason.entries()].map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  }
}
