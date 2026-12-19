import { e } from './ui'
import { CRAFT_STATEFUL_TRIAL_LIMIT, runCraftStatefulTrials } from './craft-stateful-trials'
import {
  emulatorRarity, emulatorRules, isCraftChaosOperation, currentCraftAffixes, type CraftEmulatorAffix,
  type CraftEmulatorOperation, type CraftEmulatorSession,
} from './craft-emulator'
import { craftExactSequenceOperations, craftSequenceOperations, runCraftSequence, type CraftSequenceOptions, type CraftSequenceResult, type CraftSequenceStep } from './craft-sequence'

const slots = 4
const choiceLabel = (affix: CraftEmulatorAffix) => affix.side + ': ' + affix.name + ' (item level ' + affix.level + ')'
function presets(session: CraftEmulatorSession): CraftSequenceStep[] {
  return (emulatorRarity(session) === 'Normal' ? ['transmute', 'augment', 'regal', 'exalt'] :
    emulatorRarity(session) === 'Magic' ? ['regal', 'exalt'] : ['exalt']).map(operation => ({ operation: operation as CraftEmulatorOperation }))
}

interface LocalSequence {
  origin: CraftEmulatorSession
  steps: Array<{operation: string; affixId: string; removalId: string}>
  mode: CraftSequenceOptions['mode']
  seed: string
  targetId: string
  minOpenPrefixes: number
  minOpenSuffixes: number
  stopAtTarget: boolean
  sampleCount: string
  trials?: ReturnType<typeof runCraftStatefulTrials>
  result?: CraftSequenceResult
  error?: string
}
let state: LocalSequence | undefined
function forSession(session: CraftEmulatorSession): LocalSequence {
  if (state?.origin === session) return state
  state = { origin: session, steps: presets(session).map(step => ({ ...step, affixId: '', removalId: '' })),
    mode: 'catalog-weight', seed: '42', targetId: '', minOpenPrefixes: 0, minOpenSuffixes: 0, stopAtTarget: false, sampleCount: '100' }
  return state
}

export function submitCraftSequence(form: HTMLFormElement, session: CraftEmulatorSession, runTrials = false) {
  const data = new FormData(form)
  const current = forSession(session)
  current.result = undefined
  current.trials = undefined
  current.sampleCount = String(data.get('sampleCount') ?? '')
  current.error = ''
  current.mode = data.get('mode') === 'manual' ? 'manual' : 'catalog-weight'
  current.seed = String(data.get('seed') ?? '')
  current.targetId = String(data.get('target') ?? '')
  current.minOpenPrefixes = Number(data.get('openPrefixes'))
  current.minOpenSuffixes = Number(data.get('openSuffixes'))
  current.stopAtTarget = data.get('stop') === 'on'
  current.steps = Array.from({length:slots}, (_,i) => ({
    operation: String(data.get('op-' + i) ?? ''), affixId: String(data.get('affix-' + i) ?? ''),
    removalId: String(data.get('removal-' + i) ?? ''),
  }))
  try {
    const steps = current.steps.filter(row=>row.operation).map(row => ({
      operation: row.operation as CraftEmulatorOperation, affixId: row.affixId || undefined, removalId: row.removalId || undefined,
    }))
    if (runTrials) {
      if (current.mode !== 'catalog-weight') throw new Error('Switch to seeded mode to run modeled trials.')
      current.trials = runCraftStatefulTrials(session, steps, {
        seed: current.seed.trim() ? Number(current.seed) : NaN,
        trials: Number(current.sampleCount), targetId: current.targetId || undefined, minOpenPrefixes:current.minOpenPrefixes,
        minOpenSuffixes:current.minOpenSuffixes, stopAtTarget: current.stopAtTarget,
      })
      return
    }
    current.result = runCraftSequence(session, steps, { mode: current.mode, seed: current.seed.trim() ? Number(current.seed) : undefined,
      targetId: current.targetId || undefined, minOpenPrefixes:current.minOpenPrefixes,
      minOpenSuffixes:current.minOpenSuffixes, stopAtTarget: current.stopAtTarget })
  } catch (error) {
    current.error = error instanceof Error ? error.message : String(error)
  }
}

export function acceptCraftSequence(session: CraftEmulatorSession): CraftEmulatorSession | undefined {
  const result = state?.origin === session ? state.result : undefined
  // A blocked sequence never replaces the starting state, even if some steps
  // were locally simulated and are shown for diagnosis.
  return result?.applied && result.status !== 'blocked' ? result.final : undefined
}

export function renderCraftSequence(session: CraftEmulatorSession, busy: boolean) {
  const draft = forSession(session)
  const blocked = busy ? ' disabled' : ''
  const result = draft.result
  const trials = draft.trials
  const format = (affix: CraftEmulatorAffix, selected: string) => '<option value="' + e(affix.id) + '"' +
    (affix.id === selected ? ' selected' : '') + '>' + e(choiceLabel(affix)) + '</option>'
  const relevant = [...new Map([...session.pool,...currentCraftAffixes(session)].map(row=>[row.id,row])).values()]
  return '<section class="craft-sequence" id="craft-emulator-sequence" aria-label="Craft sequence"><h4>Preview a crafting sequence</h4><p class="fine">Start from the current preview. Each step rechecks rarity, available slots and modifier groups. In manual mode, choose exact outcomes. In seeded mode, the model samples using positive raw catalog values across both sides. The bundled 0/1 equipment values make eligible affixes equally weighted here. Annulment removal is modeled uniformly, too. These are preview assumptions, not game probabilities.</p>' +
    '<form id="craft-emulator-sequence-form"><div class="actions controls">' +
    '<label>Sequence mode <select name="mode"' + blocked + '><option value="catalog-weight"' +
    (draft.mode === 'catalog-weight' ? ' selected' : '') + '>Seeded catalog-weight illustration</option><option value="manual"' +
    (draft.mode === 'manual' ? ' selected' : '') + '>Manual exact choices</option></select></label>' +
    '<label>Seed (seeded mode only) <input name="seed" type="number" min="0" max="4294967295" step="1" value="' +
    e(draft.seed) + '"' + blocked + '></label></div>' +
    '<div class="actions controls"><label>Exact target affix <select name="target"' + blocked + '><option value="">No target</option>' +
    relevant.map(affix=>format(affix,draft.targetId)).join('') + '</select></label>' +
    '<label>Min. open prefixes <input name="openPrefixes" type="number" min="0" max="3" step="1" required value="' +
    e(draft.minOpenPrefixes) + '"' + blocked + '></label><label>Min. open suffixes <input name="openSuffixes" type="number" min="0" max="3" step="1" required value="' +
    e(draft.minOpenSuffixes) + '"' + blocked + '></label>' +
    '<label class="check-setting"><input type="checkbox" name="stop"' + (draft.stopAtTarget ? ' checked' : '') + blocked + '> Stop when target is present</label></div>' +
    '<ol aria-label="Planned currency steps">' + Array.from({length:slots}, (_,i) =>
      '<li class="actions controls"><label>Step ' + (i+1) + ' currency <select name="op-' + i + '"' + blocked +
      '><option value="">Skip this step</option>' + [...craftSequenceOperations,...craftExactSequenceOperations].map(operation => '<option value="' + operation + '"' +
        (draft.steps[i]?.operation === operation ? ' selected' : '') + '>' + e(emulatorRules[operation].name + (craftExactSequenceOperations.some(op=>op===operation) ? ' (exact choices)' : '')) + '</option>').join('') +
      '</select></label><label>Step ' + (i+1) + ' exact outcome <select name="affix-' + i + '"' + blocked +
      '><option value="">Use seed (or choose an exact outcome)</option>' + relevant.map(affix=>format(affix,(draft.steps[i]?.affixId ?? ''))).join('') +
      '</select></label><details' +
      (isCraftChaosOperation(draft.steps[i]?.operation) ? ' open' : '') +
      '><summary>Chaos removal</summary><label>Step ' + (i+1) + ' exact removal <select name="removal-' + i + '"' + blocked +
      '><option value="">No paired removal</option>' +
      relevant.map(affix=>format(affix,(draft.steps[i]?.removalId ?? ''))).join('') +
      '</select></label></details></li>').join('') + '</ol><div class="actions controls"><button type="submit" class="button"' + blocked + '>Preview sequence</button>' +
    '<label>Modeled trials <input name="sampleCount" type="number" min="1" max="' + CRAFT_STATEFUL_TRIAL_LIMIT +
    '" step="1" value="' + e(draft.sampleCount) + '"' + blocked + '></label>' +
    '<button type="submit" class="button" value="modeled-trials"' + blocked + '>Run modeled trials</button></div></form>' +
    (trials ? '<div class="callout" role="status"><strong>Modeled trials, not game odds</strong><p>' +
      e(trials.hits + ' hit, ' + trials.noHits + ' missed, ' + trials.blocked + ' blocked out of ' + trials.trials + ' trials.') + '</p>' +
      (trials.observedHitFraction === undefined ? '<p>No resolved trial; no rate shown.</p>' :
        '<p>' + e((100 * trials.observedHitFraction).toFixed(1) + '% ended with the target among the ' + trials.resolved +
        ' non-blocked trials.') + '</p>') +
      (trials.blockedReasons.length ? '<ul aria-label="Blocked trial reasons">' + trials.blockedReasons.map(row =>
        '<li>' + e(row.count + ': ' + row.reason) + '</li>').join('') + '</ul>' : '') +
      (trials.usage.length ? '<ul aria-label="Simulated currency usage">' + trials.usage.map(row =>
        '<li>' + e(emulatorRules[row.operation].name + ': ' + row.applications + ' simulated applications') + '</li>').join('') + '</ul>' : '') +
      '<p>The current item preview is unchanged.</p></div>' : '') +
    (draft.error ? '<p role="alert" class="callout error">' + e(draft.error) + '</p>' : '') +
    (result ? '<div class="callout" role="status"><strong>' + e(result.status === 'blocked' ? 'Stopped before step ' + (result.applied + 1) :
      result.status === 'target' ? 'Stopped at target' : 'Sequence preview ready') + '</strong>' +
      '<p>' + e(result.reason ?? (result.applied + ' step' + (result.applied === 1 ? '' : 's') + ' previewed.')) + '</p>' +
      (draft.targetId || draft.minOpenPrefixes || draft.minOpenSuffixes ? '<p>' + e(result.firstHitStep === undefined ? 'Target not reached.' :
        (result.firstHitStep === 0 ? 'Target was already present.' : 'Target first reached at step ' + result.firstHitStep + '.') +
        (result.targetAtEnd ? ' Present at end.' : ' No longer met at the end.')) + '</p>' : '') +
      (result.applied ? '<ol>' + result.final.steps.slice(session.steps.length).map(step =>
        '<li>' + e(emulatorRules[step.operation].name + ': ' + (step.operation === 'annul' ? 'removed ' : step.operation === 'fracture' ? 'locked ' : step.removed ? 'replaced ' + choiceLabel(step.removed) + ' with ' : 'added ') + choiceLabel(step.affix)) + '</li>').join('') + '</ol>' : '') + '</div>' +
      (result.applied && result.status !== 'blocked' ? '<button type="button" class="button primary" data-action="craft-emulator-use-sequence"' + blocked +
        '>Use sequence in preview</button>' : '') : '') + '</section>'
}
