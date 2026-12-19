import {
  applyCraftChaos, applyCraftEmulator, currentCraftAffixes, eligibleChaosReplacements, eligibleCraftAffixes, emulatorOperations, emulatorRarity, emulatorRules, isCraftChaosOperation,
  type CraftEmulatorAffix, type CraftEmulatorOperation, type CraftEmulatorSession,
} from './craft-emulator'

export const CRAFT_SEQUENCE_LIMIT = 12
export const craftSequenceOperations = emulatorOperations.filter(operation => !isCraftChaosOperation(operation) && operation !== 'alchemy' && operation !== 'fracture' && operation !== 'essence' && operation !== 'essenceReplace')
export const craftExactSequenceOperations = emulatorOperations.filter(operation => isCraftChaosOperation(operation) || operation === 'fracture')
export const CRAFT_SEED_MAX = 0xffffffff
export interface CraftSequenceStep {
  operation: CraftEmulatorOperation
  /** Required in deterministic mode; overrides one step in catalog-weight mode. */
  affixId?: string
  /** Exact existing affix selected for an atomic Chaos replacement. */
  removalId?: string
}
export interface CraftSequenceOptions {
  mode: 'manual' | 'catalog-weight'
  seed?: number
  targetId?: string
  minOpenPrefixes?: number
  minOpenSuffixes?: number
  stopAtTarget?: boolean
}
export interface CraftSequenceResult {
  final: CraftEmulatorSession
  /** Number in this sequence, not the count of pre-existing session steps. */
  applied: number
  firstHitStep?: number
  targetAtEnd: boolean
  status: 'complete' | 'target' | 'blocked'
  reason?: string
}

/** Stable local illustration only, not GGG's sampling algorithm. */
function seededSample(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let n = Math.imul(state ^ (state >>> 15), state | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    return ((n ^ (n >>> 14)) >>> 0) / 0x100000000
  }
}

function chooseIllustrative(eligible: CraftEmulatorAffix[], operation: CraftEmulatorOperation, sample: () => number) {
  // Canonical order keeps the seeded sequence stable for equivalent input.
  const observed = [...eligible].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  if (operation === 'annul') return observed[Math.floor(sample() * observed.length)]
  const weights = observed.map(affix => affix.naturalWeight)
  if (weights.some(weight => !Number.isSafeInteger(weight) || weight! <= 0)) return undefined
  const total = weights.reduce<number>((sum, weight) => sum + weight!, 0)
  if (!Number.isSafeInteger(total) || total <= 0) return undefined
  let point = sample() * total
  for (let i = 0; i < observed.length; i++) {
    if (point < weights[i]!) return observed[i]
    point -= weights[i]!
  }
  return observed.at(-1)
}

export function validateCraftTarget(initial: CraftEmulatorSession, targetId?: string, minOpenPrefixes = 0, minOpenSuffixes = 0) {
  if (![minOpenPrefixes,minOpenSuffixes].every(n=>Number.isSafeInteger(n) && n>=0 && n<=3)) {
    throw new Error('Choose zero to three open slots on each side.')
  }
  if (targetId && ![...initial.pool,...currentCraftAffixes(initial)].some(row => row.id === targetId)) {
    throw new Error('Select a target from this exact base and item level.')
  }
}

export function runCraftSequence(initial: CraftEmulatorSession, steps: readonly CraftSequenceStep[], options: CraftSequenceOptions): CraftSequenceResult {
  if (!steps.length || steps.length > CRAFT_SEQUENCE_LIMIT) throw new Error('Choose 1 to ' + CRAFT_SEQUENCE_LIMIT + ' currency steps.')
  if (options.mode !== 'manual' && options.mode !== 'catalog-weight') throw new Error('Choose a supported sequence mode.')
  validateCraftTarget(initial,options.targetId,options.minOpenPrefixes,options.minOpenSuffixes)
  if (options.mode === 'catalog-weight' && (typeof options.seed !== 'number' || !Number.isSafeInteger(options.seed) ||
      options.seed < 0 || options.seed > CRAFT_SEED_MAX)) throw new Error('Use an integer seed from 0 to 4294967295.')
  if (steps.some(step => !craftSequenceOperations.some(operation => operation === step.operation) &&
      !(step.affixId && (step.operation === 'fracture' || (isCraftChaosOperation(step.operation) && step.removalId))))) {
    throw new Error('This sequence contains an unsupported currency or needs an exact special outcome.')
  }
  let final = initial
  let applied = 0
  const { targetId, minOpenPrefixes = 0, minOpenSuffixes = 0 } = options
  const wantsTarget = !!targetId || minOpenPrefixes > 0 || minOpenSuffixes > 0
  const hasTarget = () => {
    if (!wantsTarget) return false
    const active = currentCraftAffixes(final)
    const rarity = emulatorRarity(final)
    const limit = rarity === 'Rare' ? 3 : rarity === 'Magic' ? 1 : 0
    const prefixes = active.filter(row=>row.side==='prefix').length
    return (!targetId || active.some(row=>row.id===targetId)) &&
      limit-prefixes >= minOpenPrefixes && limit-(active.length-prefixes) >= minOpenSuffixes
  }
  let firstHitStep = hasTarget() ? 0 : undefined
  const finish = (status: CraftSequenceResult['status'], reason?: string): CraftSequenceResult =>
    ({ final, applied, firstHitStep, targetAtEnd: hasTarget(), status, reason })
  if (options.stopAtTarget && firstHitStep === 0) return finish('target')
  const sample = options.mode === 'catalog-weight' ? seededSample(options.seed!) : undefined
  for (const step of steps) {
    if (step.removalId && !isCraftChaosOperation(step.operation)) return finish('blocked','Only Chaos steps accept a selected removal.')
    const candidates = isCraftChaosOperation(step.operation)
      ? eligibleChaosReplacements(final,step.removalId!,step.operation)
      : eligibleCraftAffixes(final, step.operation)
    if (!candidates.length) return finish('blocked', emulatorRules[step.operation].name + ' is not legal for the current preview.')
    if (options.mode === 'manual' && !step.affixId) return finish('blocked', 'Choose the exact outcome for this manual step.')
    const chosen = step.affixId ? candidates.find(affix => affix.id === step.affixId)
      : sample ? chooseIllustrative(candidates, step.operation, sample) : undefined
    if (!chosen) return finish('blocked', step.affixId
      ? 'That exact affix is not legal for this step.'
      : 'Local weights are incomplete or conflicting; choose this outcome manually.')
    final = isCraftChaosOperation(step.operation) ? applyCraftChaos(final,step.removalId!,chosen.id,step.operation)
      : applyCraftEmulator(final, step.operation, chosen.id)
    applied++
    if (hasTarget()) {
      firstHitStep ??= applied
      if (options.stopAtTarget) return finish('target')
    }
  }
  return finish('complete')
}
