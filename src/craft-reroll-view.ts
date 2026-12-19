import { evaluateDeclaredRerolls, type RerollGoal } from './craft-reroll-odds'
import { displayWeightedPercent } from './craft-weighted-odds'
import { e } from './ui'

const resultId = 'craft-reroll-result'
let seeded = false
let draft = { ranges: '', goal: 'all', rounds: '1', confirmed: false }
let rendered = ''

/** Transfer only candidate integer bounds, never targets, confirmation, or distribution. */
export function seedCraftRerollRanges(ranges: readonly { min: number; max: number }[]): boolean {
  if (!ranges.length || ranges.length > 8 || ranges.some(range =>
    !Number.isInteger(range.min) || !Number.isInteger(range.max) || range.min > range.max ||
    Math.abs(range.min) > 1e9 || Math.abs(range.max) > 1e9)) return false
  draft = { ranges: ranges.map((range, i) => 'Roll ' + (i + 1) + ' | ' + range.min + ' | ' + range.max + ' | |').join('\n'),
    goal: 'all', rounds: '1', confirmed: false }
  seeded = true
  rendered = ''
  return true
}

function readDraft(form: HTMLFormElement) {
  const data = new FormData(form)
  return { ranges: String(data.get('ranges') ?? '').slice(0, 12001), goal: String(data.get('goal') ?? ''),
    rounds: String(data.get('rounds') ?? ''), confirmed: data.has('confirmed') }
}

export function rememberCraftRerollWorksheet(form: HTMLFormElement) {
  const next = readDraft(form)
  if (JSON.stringify(next) === JSON.stringify(draft)) return
  draft = next
  if (rendered) {
    rendered = ''
    const out = form.closest('[data-details-key="craft-reroll-worksheet"]')?.querySelector<HTMLElement>('#' + resultId)
    if (out) out.textContent = 'Inputs changed. Recalculate before using the odds.'
  }
}


export function renderCraftRerollWorksheet() {
  return '<details class="secondary-disclosure tool-divider" data-details-key="craft-reroll-worksheet"' + (seeded || draft.ranges ? ' open' : '') + '><summary>' +
    'Model a uniform integer reroll</summary><section aria-labelledby="craft-reroll-title"><h3 id="craft-reroll-title">Declared reroll odds</h3>' +
    '<p class="fine">Each integer in a supplied range is assumed equally likely. Stat rolls and repeats are assumed independent. ' +
    'Use this only for a distribution you have verified or a what-if. Lumina does not establish the distribution of a Divine Orb or other game action.</p>' +
    (seeded ? '<p class="callout">Candidate integer bounds came from the Emulator preview. Check any edits, add your own target bounds and verify the distribution before calculating.</p>' : '') +
    '<form id="craft-reroll-form"><label for="craft-reroll-rows">Roll and target ranges</label>' +
    '<p class="fine" id="craft-reroll-row-hint">One row each: <code>stat | roll min | roll max | target min | target max</code>. ' +
    'Bounds are inclusive; you can leave one target bound blank. Use the same units in each row.</p>' +
    '<textarea id="craft-reroll-rows" name="ranges" rows="4" required maxlength="12000" aria-describedby="craft-reroll-row-hint" ' +
    'placeholder="Life | 20 | 50 | 45 |&#10;Resistance | -10 | 30 | 20 | 25">' + e(draft.ranges) + '</textarea>' +
    '<div class="tool-controls"><label for="craft-reroll-goal">Targets per round</label><select id="craft-reroll-goal" name="goal">' +
    '<option value="all"' + (draft.goal === 'all' ? ' selected' : '') + '>All target ranges</option><option value="any"' +
    (draft.goal === 'any' ? ' selected' : '') + '>At least one target range</option></select>' +
    '<label>Independent rounds<input name="rounds" type="number" min="1" max="30" step="1" required value="' + e(draft.rounds) + '"></label></div>' +
    '<label><input name="confirmed" type="checkbox" required' + (draft.confirmed ? ' checked' : '') + '> I am using the declared uniform and independent model.</label>' +
    '<div class="actions controls"><button type="submit" class="button">Calculate declared reroll odds</button></div></form>' +
    '<div id="' + resultId + '" aria-live="polite">' + rendered + '</div></section></details>'
}

export function runCraftRerollWorksheet(form: HTMLFormElement) {
  const out = form.closest('[data-details-key="craft-reroll-worksheet"]')?.querySelector<HTMLElement>('#' + resultId)
  if (!out) return
  draft = readDraft(form)
  rendered = ''
  if (!draft.confirmed) {
    out.textContent = 'Confirm the declared uniform and independent assumptions before calculating.'
    return
  }
  const result = evaluateDeclaredRerolls(draft.ranges, draft.goal as RerollGoal, Number(draft.rounds))
  if ('error' in result) {
    out.innerHTML = '<p class="callout">' + e(result.error) + '</p>'
    return
  }
  const exact = (p: typeof result.roundChance) => e(p.numerator) + ' / ' + e(p.denominator)
  const each = result.rows.map(row => '<div><span>' + e(row.name) + '</span><b>' +
    e(displayWeightedPercent(row.chance)) + ' (' + e(row.matching) + ' of ' + e(row.possible) + ' integers)</b></div>').join('')
  rendered = '<div class="stat-list mt"><div><span>' +
    (result.goal === 'all' ? 'All targets in one round' : 'Any target in one round') + '</span><b>' + e(displayWeightedPercent(result.roundChance)) +
    '</b></div>' + (result.rounds > 1 ? '<div><span>Goal reached within ' + e(result.rounds) + ' rounds</span><b>' +
      e(displayWeightedPercent(result.repeatChance)) + '</b></div>' : '') + each +
    '</div><details><summary>Exact reroll fractions</summary><p class="fine" style="overflow-wrap:anywhere">One round: ' + exact(result.roundChance) +
    '</p>' + (result.rounds > 1 ? '<p class="fine" style="overflow-wrap:anywhere">Within ' + e(result.rounds) + ' rounds: ' +
      exact(result.repeatChance) + '</p>' : '') + '</details><p class="fine">Only for the ranges and assumptions supplied above. Nothing is changed in-game.</p>'
  out.innerHTML = rendered
}
