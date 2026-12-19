import { displayWeightedPercent, evaluateUserWeightedOdds, weightedPercentForSimulator, type CraftDrawMode, type CraftOddsResult } from './craft-weighted-odds'
import { e, icon } from './ui'

interface Draft {
  pool: string; blocked: string; mode: CraftDrawMode; audited: boolean
  expression: string; prefixSlots: string; suffixSlots: string; startingValues: string
}
type ValidOdds = Exclude<CraftOddsResult, { error: string }>
export interface WeightedOddsHandoff {
  percent: string
  mode: CraftDrawMode
  description: string
}
const blank = (): Draft => ({ pool: '', blocked: '', mode: 'one', audited: false, expression: '', prefixSlots: '', suffixSlots: '', startingValues: '' })
let draft = blank()
let saved: (ValidOdds & { fingerprint: string }) | undefined
const snapshot = (form: HTMLFormElement): Draft => {
  const data = new FormData(form)
  const mode = data.get('mode')
  return {
    pool: String(data.get('pool') ?? '').slice(0, 32001),
    blocked: String(data.get('blocked') ?? '').slice(0, 1001),
    mode: mode === 'two-any' || mode === 'two-both' ? mode : 'one',
    audited: data.has('audited'),
    expression: String(data.get('expression') ?? '').slice(0, 257),
    prefixSlots: String(data.get('prefixSlots') ?? '').trim(),
    suffixSlots: String(data.get('suffixSlots') ?? '').trim(),
    startingValues: String(data.get('startingValues') ?? '').slice(0, 1025),
  }
}
const scope = (value: Draft) => JSON.stringify(value)
const resultOutlet = (form: HTMLFormElement) =>
  form.closest('[data-details-key="craft-weighted-odds"]')?.querySelector<HTMLElement>('#craft-weighted-odds-result')

export function rememberCraftOddsDraft(form: HTMLFormElement) {
  const next = snapshot(form)
  if (scope(next) === scope(draft)) return
  draft = next
  if (saved) {
    saved = undefined
    const out = resultOutlet(form)
    if (out) out.textContent = 'Inputs changed. Recalculate before sending an assumption to Simulator.'
  }
}

export function resetCraftOddsCalculator() {
  draft = blank()
  saved = undefined
}

export function collectCraftOddsHandoff(form: HTMLFormElement): WeightedOddsHandoff | undefined {
  if (!saved) return
  const current = snapshot(form)
  if (!current.audited || scope(current) !== saved.fingerprint) return
  const percent = weightedPercentForSimulator(saved.probability)
  if (percent === undefined) return
  const mode = current.mode
  return {
    percent, mode,
    description: current.expression.trim() ?
      'Your audited pool: supplied target rule evaluated after ' + (mode === 'one' ? 'one draw' : 'both draws') + ' in one modeled run.' :
      mode === 'one' ? 'Your audited pool: one weighted draw per modeled run.' :
      mode === 'two-any' ? 'Your audited pool: at least one hit in two draws counts as one modeled run.' :
        'Your audited pool: both hits in two draws count as one modeled run.',
  }
}

function renderResult(result: ValidOdds) {
  const odds = result.probability
  const compound = result.attempts === 2
  return '<div class="stat-list mt"><div><span>Calculated hit chance from your pool</span><b>' +
    e(displayWeightedPercent(odds)) + '</b></div><div><span>Eligible outcomes</span><b>' + e(result.eligible) +
    (result.blocked ? ' (' + e(result.blocked) + ' blocked)' : '') +
    (result.closedSide ? ' (' + e(result.closedSide) + ' excluded by side)' : '') + '</b></div><div><span>' +
    (result.requirement ? 'Initial weight meeting rule / total' : 'Starting target weight / total weight') + '</span><b>' +
    e(result.targetWeight) + ' / ' + e(result.totalWeight) + '</b></div></div>' +
    (result.requirement ? '<p class="fine">Winning rule: <code>' + e(result.requirement) +
      '</code>. Evaluated after ' + (compound ? 'both draws' : 'one draw') + '.</p>' : '') +
    '<details><summary>Exact probability fraction</summary><p class="fine" style="overflow-wrap:anywhere">' +
    e(odds.numerator) + ' / ' + e(odds.denominator) + '</p></details>' +
    (weightedPercentForSimulator(odds) === undefined
      ? '<p class="fine">This chance is too close to zero or certainty to transfer without losing that distinction.</p>'
      : '<div class="actions controls" role="group" aria-label="Set the Simulator success assumption">' +
        '<button type="button" class="button" data-action="craft-weighted-sim:a">Set Simulator chance for A</button>' +
        '<button type="button" class="button" data-action="craft-weighted-sim:b">Set Simulator chance for B</button></div>' +
        '<p class="fine">' + (compound ? 'Both draws together count as one modeled run in Simulator. Enter the cost of the full run. ' :
          'One draw counts as one modeled run in Simulator. ') + 'Only the selected strategy’s success chance is replaced. Nothing runs until you choose Run simulation.</p>')
}

export function renderCraftOddsCalculator() {
  const selected = (mode: CraftDrawMode) => draft.mode === mode ? ' selected' : ''
  return '<details class="secondary-disclosure tool-divider" data-details-key="craft-weighted-odds"><summary>' +
    'Calculate odds from a verified pool</summary><section aria-labelledby="craft-weighted-odds-title">' +
    '<h3 id="craft-weighted-odds-title">Weighted pool odds</h3><p class="fine">Use this only if you checked the complete compatible pool and know the action rolls by these weights. Lumina does not verify the source, item level, affix eligibility, or in-game restrictions for you.</p>' +
    '<form id="craft-weighted-odds-form"><label for="craft-weighted-rows">Weighted outcomes</label>' +
    '<p class="fine" id="craft-weighted-fields">One outcome per line: <code>name | exclusive group | weight | yes/no</code>. Include each tier under its own name. Use the same group ID for mutually exclusive outcomes.</p>' +
    '<textarea id="craft-weighted-rows" name="pool" rows="4" maxlength="32000" aria-describedby="craft-weighted-fields" required placeholder="Outcome A | family-a | 100 | yes&#10;Outcome B | family-b | 300 | no">' +
    e(draft.pool) + '</textarea><div class="tool-controls"><label>Already blocked groups<input name="blocked" maxlength="1000" placeholder="Comma-separated group IDs" value="' + e(draft.blocked) + '"></label>' +
    '<label for="craft-weighted-mode">Draw model</label><select id="craft-weighted-mode" name="mode">' +
    '<option value="one"' + selected('one') + '>One draw: hit a marked outcome</option><option value="two-any"' + selected('two-any') + '>Two draws: at least one marked outcome</option>' +
    '<option value="two-both"' + selected('two-both') + '>Two draws: both outcomes marked</option></select></div>' +
    '<p class="fine">For two draws, the first draw removes every outcome in its exclusive group. Do not use that mode for actions that can change the remaining weights or add other restrictions.</p>' +
    '<details class="secondary-disclosure" data-details-key="craft-weighted-conditions"' +
    (draft.expression || draft.prefixSlots || draft.suffixSlots || draft.startingValues ? ' open' : '') +
    '><summary>Optional target rules and open slots</summary>' +
    '<p class="fine" id="craft-weighted-expression-hint">Add optional row columns after yes/no: <code>| tag-one,tag-two | prefix</code> (or suffix). ' +
    'Example rule: <code>life AND (fire OR cold) AND NOT attack</code>. Rule replaces the marked-outcome goal and checks all tags added by the one or two draws. ' +
    'The reserved tag <code>marked</code> means a yes outcome.</p>' +
    '<label for="craft-weighted-expression">Winning rule</label><input id="craft-weighted-expression" name="expression" maxlength="256" aria-describedby="craft-weighted-expression-hint" placeholder="Optional Boolean rule" value="' + e(draft.expression) + '">' +
    '<p class="fine" id="craft-weighted-numeric-hint">For numeric rules, add a final row column: <code>| life=35,fire_res=12</code>. ' +
    'Example: <code>life &gt;= 50 AND (fire_res &gt;= 30 OR cold_res &gt;= 35)</code>. Only explicitly provided whole-number contributions are added to your starting values; omitted values count as zero. Keep units consistent; no roll ranges are inferred.</p>' +
    '<label for="craft-weighted-starting">Starting stat values</label><input id="craft-weighted-starting" name="startingValues" maxlength="1024" aria-describedby="craft-weighted-numeric-hint" placeholder="Optional, e.g. life=20,fire_res=10" value="' + e(draft.startingValues) + '">' +
    '<p class="fine">Leave both capacities blank to ignore sides. To model slots, specify prefix or suffix on every row (use <code>| | prefix</code> when no tags). Each selected outcome consumes one slot of its side.</p>' +
    '<div class="tool-controls"><label>Open prefix slots<input name="prefixSlots" type="number" min="0" max="6" step="1" value="' + e(draft.prefixSlots) + '"></label>' +
    '<label>Open suffix slots<input name="suffixSlots" type="number" min="0" max="6" step="1" value="' + e(draft.suffixSlots) + '"></label></div></details>' +
    '<label><input name="audited" type="checkbox" required' + (draft.audited ? ' checked' : '') +
    '> I checked that this pool and draw model match the calculation I want.</label>' +
    '<div class="actions controls"><button type="submit" class="button">' + icon('calc', 14) + 'Calculate exact odds</button>' +
    '<button type="button" class="button" data-action="craft-weighted-reset">Reset calculator</button></div></form>' +
    '<div id="craft-weighted-odds-result" aria-live="polite">' + (saved && saved.fingerprint === scope(draft) ? renderResult(saved) : '') + '</div></section></details>'
}

export function runCraftOddsCalculator(form: HTMLFormElement) {
  const out = resultOutlet(form)
  if (!out) return
  draft = snapshot(form)
  saved = undefined
  if (!draft.audited) {
    out.textContent = 'Confirm that you checked the complete compatible pool and draw model.'
    return
  }
  const hasSlots = Boolean(draft.prefixSlots || draft.suffixSlots)
  const result = evaluateUserWeightedOdds(draft.pool, draft.blocked, draft.mode, {
    expression: draft.expression,
    startingValues: draft.startingValues,
    ...(hasSlots ? { openSlots: {
      prefix: /^[0-6]$/.test(draft.prefixSlots) ? Number(draft.prefixSlots) : NaN,
      suffix: /^[0-6]$/.test(draft.suffixSlots) ? Number(draft.suffixSlots) : NaN,
    } } : {}),
  })
  if ('error' in result) {
    out.innerHTML = '<p class="callout">' + e(result.error) + '</p>'
    return
  }
  saved = { ...result, fingerprint: scope(draft) }
  out.innerHTML = renderResult(result)
}
