import { captureCraftBranchingDraft, renderCraftBranching, submitCraftBranching } from './craft-branching-view'
import { e } from './ui'
import {
  sequenceLimits, simulateCraftAttempts, simulateCraftSequence, simulationLimits,
  validateCraftSequence, validateCraftSimulation, type CraftSequenceInput, type CraftSimulationInput,
} from './craft-simulator'

const defaults = () => ({
  unit: 'Exalted Orbs', seed: '42', trials: '5000',
  a: { probability: '', attemptCost: '', attempts: '10', fallbackCost: '' },
  b: { probability: '', attemptCost: '', attempts: '10', fallbackCost: '' },
})
const state = defaults()
export interface CraftSimulatorStrategySeed {
  probabilityPercent?: number
  attemptCost?: number
  attempts?: number
  costUnit?: string
  source?: string
}
type StrategyKey = 'a' | 'b'
type SimulatorProvenance = { source: string; signature: string; scope: 'probability' | 'full' }
const seededFrom: Partial<Record<StrategyKey, SimulatorProvenance>> = {}
const invalidText = (v: string) => /[\u0000-\u001F\u007F]/u.test(v)

function strategySignature(key: StrategyKey, scope: SimulatorProvenance['scope']) {
  return scope === 'probability' ? state[key].probability : JSON.stringify([state.unit, state[key]])
}

function setProvenance(key: StrategyKey, source: string, scope: SimulatorProvenance['scope']) {
  seededFrom[key] = { source: source || 'another Craft tool', signature: strategySignature(key, scope), scope }
  result = undefined
  error = ''
}

/** A probability handoff does not touch the amount, cap, fallback, unit or other strategy. */
export function setCraftSimulatorProbability(strategy: StrategyKey, probabilityPercent: number, source: string): boolean {
  if ((strategy !== 'a' && strategy !== 'b') ||
      !Number.isFinite(probabilityPercent) || probabilityPercent < 0 || probabilityPercent > 100 ||
      source.length > 160 || invalidText(source)) return false
  state[strategy].probability = String(probabilityPercent)
  setProvenance(strategy, source.trim(), 'probability')
  return true
}

/** A deliberate handoff only prefills A. No saved or active experiment is run. */
export function seedCraftSimulatorStrategyA(seed: CraftSimulatorStrategySeed): boolean {
  const { probabilityPercent, attemptCost, attempts } = seed
  if (probabilityPercent !== undefined &&
      (!Number.isFinite(probabilityPercent) || probabilityPercent < 0 || probabilityPercent > 100)) return false
  if (attemptCost !== undefined &&
      (!Number.isFinite(attemptCost) || attemptCost <= 0 || attemptCost > simulationLimits.cost)) return false
  if (attempts !== undefined &&
      (!Number.isInteger(attempts) || attempts < 1 || attempts > simulationLimits.attempts)) return false
  const unit = seed.costUnit?.trim()
  if (unit !== undefined && (!unit || unit.length > 32 || invalidText(unit))) return false
  const source = seed.source?.trim()
  if (source && invalidText(source)) return false
  if (unit !== undefined && unit !== state.unit) {
    state.unit = unit
    state.b = defaults().b
    delete seededFrom.b
  }
  state.a = { probability: String(probabilityPercent ?? ''), attemptCost: String(attemptCost ?? ''),
    attempts: String(attempts ?? defaults().a.attempts), fallbackCost: '' }
  setProvenance('a', source?.slice(0, 160) ?? '', 'full')
  return true
}
let result: { a: ReturnType<typeof simulateCraftAttempts>; b?: ReturnType<typeof simulateCraftAttempts> } | undefined
let error = ''
const staged = {
  odds: Array.from({ length: sequenceLimits.stages }, () => ({ probability: '', cost: '' })),
  unit: 'Exalted Orbs', seed: '42', trials: '5000', restarts: '9', error: '', open: false,
  result: undefined as ReturnType<typeof simulateCraftSequence> | undefined,
}
const readNumber = (text: string) => text ? Number(text) : NaN

const digits = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 })
function percent(v: number) {
  const p = v * 100
  if (p > 0 && p < 0.01) return '<0.01%'
  if (p < 100 && p > 99.99) return '>99.99%'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(p) + '%'
}

function formNumber(form: FormData, key: string) {
  const value = form.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

function readDraft(form: FormData) {
  state.unit = formNumber(form, 'unit').slice(0, 32)
  state.seed = formNumber(form, 'seed')
  state.trials = formNumber(form, 'trials')
  for (const key of ['a', 'b'] as const) {
    const row = state[key]
    for (const field of ['probability', 'attemptCost', 'attempts', 'fallbackCost'] as const) row[field] = formNumber(form, key + '-' + field)
  }
}

/** Called without rerender before switching tool tabs, preserving unsubmitted inputs. */
export function captureCraftSimulatorDraft(form: HTMLFormElement) {
  if (form.id === 'craft-branching-simulator-form') return captureCraftBranchingDraft(form)
  if (form.id === 'craft-staged-simulator-form') {
    const signature = () => JSON.stringify([staged.unit, staged.seed, staged.trials, staged.restarts, staged.odds])
    const before = signature()
    readStagedDraft(new FormData(form))
    staged.open = form.closest('details')?.open ?? false
    if (signature() !== before) {
      staged.result = undefined
      staged.error = ''
      const output = form.closest('.craft-staged-content')?.querySelector<HTMLElement>('[data-craft-staged-output]')
      if (output && output.querySelector('.craft-sim-results, .craft-sim-error')) {
        output.innerHTML = '<p class="fine" role="status">Inputs changed — run the staged simulation again to update results.</p>'
      }
    }
    return
  }
  if (form.id !== 'craft-simulator-form') return
  const before = JSON.stringify(state)
  readDraft(new FormData(form))
  if (JSON.stringify(state) !== before) {
    result = undefined
    error = ''
    const output = form.closest('.craft-simulator')?.querySelector<HTMLElement>('[data-craft-sim-output]')
    if (output && output.querySelector('.craft-sim-results, .craft-sim-error')) {
      output.innerHTML = '<p class="fine" role="status">Inputs changed — run the simulation again to update results.</p>'
    }
  }
}

export function submitCraftSimulator(form: HTMLFormElement) {
  if (form.id === 'craft-branching-simulator-form') return submitCraftBranching(form)
  const formData = new FormData(form)
  if (form.id === 'craft-staged-simulator-form') return submitStages(formData)
  result = undefined
  error = ''
  readDraft(formData)
  function input(key: 'a' | 'b'): CraftSimulationInput {
    const row = state[key]
    const number = (text: string) => text ? Number(text) : NaN
    return {
      seed: number(state.seed), trials: number(state.trials), scenario: {
        probability: number(row.probability) / 100,
        attemptCost: number(row.attemptCost),
        attempts: number(row.attempts),
        ...(row.fallbackCost ? { fallbackCost: number(row.fallbackCost) } : {}),
      },
    }
  }
  const a = input('a')
  const b = state.b.probability || state.b.attemptCost || state.b.fallbackCost || (state.b.attempts && state.b.attempts !== defaults().b.attempts)
    ? input('b') : undefined
  const issueA = validateCraftSimulation(a)
  const issueB = b && validateCraftSimulation(b)
  if (!state.unit) error = 'Name the common cost unit used by both strategies.'
  else if (issueA) error = 'Strategy A: ' + issueA
  else if (issueB) error = 'Strategy B: ' + issueB
  if (!error) result = { a: simulateCraftAttempts(a), ...(b ? { b: simulateCraftAttempts(b) } : {}) }
}

function field(name: string, label: string, value: string, attributes: string) {
  return '<label><span>' + e(label) + '</span><input name="' + e(name) + '" value="' + e(value) + '" ' + attributes + '></label>'
}

function strategy(key: 'a' | 'b') {
  const row = state[key]
  return '<fieldset class="craft-sim-strategy"><legend>Strategy ' + key.toUpperCase() + (key === 'b' ? ' (optional)' : '') + '</legend>' +
    field(key + '-probability', 'Success per attempt (%)', row.probability, 'type="number" inputmode="decimal" min="0" max="100" step="any"') +
    field(key + '-attemptCost', 'Cost per attempt', row.attemptCost, 'type="number" inputmode="decimal" min="0" max="' + simulationLimits.cost + '" step="any"') +
    field(key + '-attempts', 'Attempt limit', row.attempts, 'type="number" inputmode="numeric" min="1" max="' + simulationLimits.attempts + '" step="1"') +
    field(key + '-fallbackCost', 'Buy at limit (optional)', row.fallbackCost, 'type="number" inputmode="decimal" min="0" max="' + simulationLimits.cost + '" step="any"') +
    '</fieldset>'
}

function outcome() {
  if (error) return '<p class="craft-sim-error" id="craft-sim-error" role="alert" tabindex="-1">' + e(error) + '</p>'
  if (!result) return '<p class="fine">Enter assumptions for A and optionally B. No game odds or prices are filled in for you.</p>'
  const { a, b } = result
  const spend = (n: number) => digits.format(n) + ' ' + state.unit
  const rows = [
    ['Chance to craft before stopping', percent(a.success), b && percent(b.success)],
    ['Chance to hit the limit without crafting', percent(a.miss), b && percent(b.miss)],
    ['If you hit the limit', a.hasFallback ? 'Buy at entered cost' : 'Stop with no item', b && (b.hasFallback ? 'Buy at entered cost' : 'Stop with no item')],
    ['Average spend', spend(a.expectedSpend), b && spend(b.expectedSpend)],
    ['Median spend', spend(a.p50Spend), b && spend(b.p50Spend)],
    ['90th-percentile spend', spend(a.p90Spend), b && spend(b.p90Spend)],
    ['Maximum modeled spend', spend(a.capSpend), b && spend(b.capSpend)],
    ['Sample craft successes', digits.format(a.trials.crafted) + ' / ' + digits.format(a.trials.count),
      b && digits.format(b.trials.crafted) + ' / ' + digits.format(b.trials.count)],
    ['Sample craft misses', digits.format(a.trials.missed), b && digits.format(b.trials.missed)],
    ['Sample probability interval (95%)', percent(a.trials.low) + ' to ' + percent(a.trials.high),
      b && percent(b.trials.low) + ' to ' + percent(b.trials.high)],
  ]
  return '<section class="craft-sim-results" aria-labelledby="craft-sim-results-title">' +
    '<h3 id="craft-sim-results-title" tabindex="-1">Scenario results</h3><p class="fine">Spend includes unsuccessful runs. ' +
    'The mean and percentiles are exact for the entered model; the interval describes trial sampling noise, not confidence in your odds.</p>' +
    '<div class="craft-sim-table-wrap"><table><caption class="sr-only">Comparison of independent attempt strategies</caption>' +
    '<thead><tr><th scope="col">Measure</th><th scope="col">A</th>' + (b ? '<th scope="col">B</th>' : '') +
    '</tr></thead><tbody>' + rows.map(([label, left, right]) => '<tr><th scope="row">' + e(label) +
      '</th><td>' + e(left) + '</td>' + (b ? '<td>' + e(right) + '</td>' : '') + '</tr>').join('') +
    '</tbody></table></div><p class="fine">Seed: ' + e(state.seed) + '.</p></section>'
}

export function renderCraftSimulator() {
  return '<section class="craft-simulator"><h2>Craft Simulator</h2><p>Compare independent, repeatable attempts using your own odds and costs.</p>' +
    Object.entries(seededFrom).map(([key, provenance]) => '<p class="fine craft-sim-provenance"><strong>Strategy ' +
      e(key.toUpperCase()) + (provenance.scope === 'probability' ? ' probability from:</strong> ' : ' prefilled from:</strong> ') + e(provenance.source) +
      (strategySignature(key as StrategyKey, provenance.scope) !== provenance.signature ? '. This prefill was edited after the handoff.' :
        '. Review the assumptions before running.') + '</p>').join('') +
    '<form id="craft-simulator-form" class="craft-sim-form"><div class="craft-sim-shared">' +
    field('unit', 'Shared cost unit', state.unit, 'type="text" maxlength="32" required') +
    field('seed', 'Seed', state.seed, 'type="number" min="0" max="4294967295" step="1" required') +
    field('trials', 'Trials per strategy', state.trials, 'type="number" min="1" max="20000" step="1" required') +
    '</div><div class="craft-sim-strategies">' + strategy('a') + strategy('b') + '</div>' +
    '<div class="actions"><button class="button primary" type="submit">Run simulation</button></div></form>' +
    '<details class="craft-sim-assumptions" data-details-key="craft-simulator-model"><summary>What this model assumes</summary>' +
    '<p class="fine">Every attempt costs the same and has the same independent chance to succeed. Include any reset or replacement base cost in the per-attempt cost. ' +
    'No current game odds, affix sequencing, partial-state progress, resale, fees, or price changes are inferred. Buying after a miss assumes you can buy at the amount entered.</p></details>' +
    '<div data-craft-sim-output>' + outcome() + '</div>' + renderStagedCraftSimulator() + renderCraftBranching() + '</section>'
}

function readStagedDraft(form: FormData) {
  for (const key of ['unit', 'seed', 'trials', 'restarts'] as const) staged[key] = formNumber(form, key)
  staged.unit = staged.unit.slice(0, 32)
  staged.odds.forEach((stage, i) => {
    stage.probability = formNumber(form, 'stage-' + (i + 1) + '-probability')
    stage.cost = formNumber(form, 'stage-' + (i + 1) + '-cost')
  })
}

function submitStages(form: FormData) {
  staged.result = undefined
  staged.error = ''
  staged.open = true
  readStagedDraft(form)
  let lastUsed = -1
  staged.odds.forEach((stage, i) => { if (stage.probability || stage.cost) lastUsed = i })
  const input: CraftSequenceInput = {
    seed: readNumber(staged.seed), trials: readNumber(staged.trials), restarts: readNumber(staged.restarts),
    stages: staged.odds.slice(0, lastUsed + 1).map(stage =>
      ({ probability: readNumber(stage.probability) / 100, cost: readNumber(stage.cost) })),
  }
  staged.error = (!staged.unit ? 'Name the cost unit used for every stage.' : validateCraftSequence(input)) ?? ''
  if (!staged.error) staged.result = simulateCraftSequence(input)
}

function stageResult() {
  if (staged.error) return '<p id="craft-staged-sim-error" tabindex="-1" class="craft-sim-error" role="alert">' + e(staged.error) + '</p>'
  const result = staged.result
  if (!result) return '<p class="fine">Enter two to four consecutive stages. Leave unused trailing stages blank.</p>'
  const spend = (n: number) => digits.format(n) + ' ' + staged.unit
  const rows = [
    ['Chance to clear one cycle', percent(result.clearCycle)],
    ['Chance to craft across all permitted cycles', percent(result.success)],
    ['Chance to stop with no item', percent(result.miss)],
    ['Mean spend per cycle (exact model)', spend(result.expectedCycleSpend)],
    ['Mean total spend (exact model)', spend(result.expectedSpend)],
    ['Median total spend (seeded sample)', spend(result.trials.p50Spend)],
    ['90th-percentile total spend (seeded sample)', spend(result.trials.p90Spend)],
    ['Sample craft successes', digits.format(result.trials.crafted) + ' / ' + digits.format(result.trials.count)],
  ]
  return '<section class="craft-sim-results" aria-labelledby="craft-staged-sim-results-title">' +
    '<h3 id="craft-staged-sim-results-title" tabindex="-1">Sequence results</h3>' +
    '<p class="fine">Up to ' + result.cycleLimit + ' cycle' + (result.cycleLimit === 1 ? '' : 's') + '. Spending includes failed stages and unsuccessful runs. ' +
    'Seeded percentiles can vary with seed and sample size. Seed: ' + e(staged.seed) + '.</p>' +
    '<div class="craft-sim-table-wrap"><table><caption class="sr-only">Staged crafting outcome</caption>' +
    '<thead><tr><th scope="col">Measure</th><th scope="col">Sequence</th></tr></thead><tbody>' +
    rows.map(([label, value]) => '<tr><th scope="row">' + e(label) + '</th><td>' + e(value) + '</td></tr>').join('') +
    '</tbody></table></div></section>'
}

function renderStagedCraftSimulator() {
  return '<details class="craft-staged-simulator" data-details-key="craft-staged-simulator"' +
    (staged.open ? ' open' : '') + '><summary>Staged sequence with restarts</summary>' +
    '<div class="craft-staged-content"><p class="fine">Pay for each reached stage, then roll its entered chance. ' +
    'A failure loses that partial item and restarts at stage 1 if a restart remains. Include any new base cost in stage 1. ' +
    'No actual item states, affix odds, or salvage are inferred.</p>' +
    '<form id="craft-staged-simulator-form" class="craft-sim-form"><div class="craft-sim-shared">' +
    field('unit', 'Shared cost unit', staged.unit, 'type="text" maxlength="32" required') +
    field('restarts', 'Restarts after first cycle', staged.restarts,
      'type="number" min="0" max="' + sequenceLimits.restarts + '" step="1" required') +
    field('seed', 'Seed', staged.seed, 'type="number" min="0" max="4294967295" step="1" required') +
    field('trials', 'Trials', staged.trials, 'type="number" min="1" max="20000" step="1" required') +
    '</div><div class="craft-sim-strategies">' + staged.odds.map((stage, i) =>
      '<fieldset class="craft-sim-strategy"><legend>Stage ' + (i + 1) + (i >= 2 ? ' (optional)' : '') + '</legend>' +
      field('stage-' + (i + 1) + '-probability', 'Chance if reached (%)', stage.probability,
        'type="number" min="0" max="100" step="any" inputmode="decimal"') +
      field('stage-' + (i + 1) + '-cost', 'Cost if reached', stage.cost,
        'type="number" min="0" max="' + simulationLimits.cost + '" step="any" inputmode="decimal"') +
      '</fieldset>').join('') + '</div>' +
    '<div class="actions"><button class="button primary" type="submit">Run staged simulation</button></div></form>' +
    '<div data-craft-staged-output>' + stageResult() + '</div></div></details>'
}
