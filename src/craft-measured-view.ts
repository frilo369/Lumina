import { MAX_MEASURED_TRIALS, parseMeasuredCraftCounts } from './craft-measured'
import { displayWeightedPercent } from './craft-weighted-odds'
import { e } from './ui'

const resultSelector = '#craft-measured-result'
const resultOutlet = (form: HTMLFormElement) =>
  form.closest('[data-details-key="craft-measured-worksheet"]')?.querySelector<HTMLElement>(resultSelector)
let draft = { hits: '', trials: '', label: '', acknowledged: false }
let html = ''

function readDraft(form: HTMLFormElement) {
  const data = new FormData(form)
  return {
    hits: String(data.get('hits') ?? '').slice(0, 32),
    trials: String(data.get('trials') ?? '').slice(0, 32),
    label: String(data.get('trialLabel') ?? '').trim().slice(0, 120),
    acknowledged: data.has('acknowledged'),
  }
}

function intervalPercent(value: number) {
  if (value > 0 && value < 1e-8) return '<0.000001%'
  if (value < 1 && value > 1 - 1e-8) return '>99.999999%'
  return new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 6 }).format(value)
}

export function rememberCraftMeasuredWorksheet(form: HTMLFormElement) {
  const next = readDraft(form)
  if (JSON.stringify(next) === JSON.stringify(draft)) return
  draft = next
  if (!html) return
  html = ''
  const outlet = resultOutlet(form)
  if (outlet) outlet.textContent = 'Counts or conditions changed. Recalculate the measured outcome.'
}

export function renderCraftMeasuredWorksheet() {
  return '<details class="secondary-disclosure tool-divider" data-details-key="craft-measured-worksheet"' +
    (draft.hits || draft.trials || draft.label ? ' open' : '') + '><summary>Summarize measured outcomes</summary>' +
    '<section aria-labelledby="craft-measured-heading"><h3 id="craft-measured-heading">Controlled trial results</h3>' +
    '<p class="fine">Manually report one batch of independent trials. Start each trial under the same conditions, ' +
    'record the same patch, base, item level, action, starting state and target. Include every attempt, not just successes. Do not use Trade listings, cherry-picked reports or mixed batches.</p>' +
    '<form id="craft-measured-form"><div class="tool-controls">' +
    '<label>Target hits<input name="hits" type="number" min="0" max="' + MAX_MEASURED_TRIALS + '" step="1" value="' + e(draft.hits) + '" required></label>' +
    '<label>Total trials<input name="trials" type="number" min="1" max="' + MAX_MEASURED_TRIALS + '" step="1" value="' + e(draft.trials) + '" required></label></div>' +
    '<label>Conditions note (optional)<input name="trialLabel" maxlength="120" placeholder="Patch, base, item level, action, starting state and target" value="' + e(draft.label) + '"></label>' +
    '<p class="fine"><label><input name="acknowledged" type="checkbox"' + (draft.acknowledged ? ' checked' : '') +
    ' required> I counted independent trials under fixed conditions and included all outcomes.</label></p>' +
    '<div class="actions controls"><button type="submit" class="button">Summarize controlled trials</button></div></form>' +
    '<div id="craft-measured-result" aria-live="polite">' + html + '</div></section></details>'
}

export function runCraftMeasuredWorksheet(form: HTMLFormElement) {
  const outlet = resultOutlet(form)
  if (!outlet) return
  draft = readDraft(form)
  html = ''
  if (!draft.acknowledged) {
    outlet.textContent = 'Confirm these are independent trials under fixed conditions first.'
    return
  }
  const result = parseMeasuredCraftCounts(draft.hits, draft.trials)
  if (!result) {
    outlet.textContent = 'Enter whole counts with 1 to 1 billion total trials and target hits from zero to the total.'
    return
  }
  const number = new Intl.NumberFormat()
  html = (draft.label ? '<p class="fine">Conditions: ' + e(draft.label) + '</p>' : '') +
    '<div class="stat-list mt"><div><span>Observed target rate</span><b>' + e(displayWeightedPercent(result.fraction)) +
    ' (' + e(number.format(result.hits)) + ' of ' + e(number.format(result.trials)) + ')</b></div>' +
    '<div><span>95% Wilson sampling interval</span><b>' + e(intervalPercent(result.lower)) + ' to ' +
    e(intervalPercent(result.upper)) + '</b></div></div>' +
    '<p class="fine">The interval describes sampling uncertainty under the conditions you entered. It does not measure hidden affix weights, ' +
    'correct selection bias or establish odds for a different craft. These counts stay in this app session and are not submitted anywhere.</p>'
  outlet.innerHTML = html
}
