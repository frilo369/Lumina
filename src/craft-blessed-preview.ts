import { isCraftEmulatorBase, type CraftEmulatorSession } from './craft-emulator'
import { applyCatalogRolls, catalogRollBounds } from './craft-roll-preview'
import { e } from './ui'

// Pinned catalog: CurrencyModValues randomises numeric modifier values.
// OmenOnDivineRerollImplicits restricts the next Divine Orb to implicits.
const PATCH = '1.0.0.3.3'
const IMPLICIT = 'Implicit · '
type Row = { key: string; line: string; min: number; max: number }
type Worksheet = { inputs: Map<string, string>; preview: Map<string, string>; problem?: string }
const worksheets = new WeakMap<CraftEmulatorSession, Worksheet>()

function rowsFor(session?: CraftEmulatorSession): Row[] {
  if (session?.catalogPatch !== PATCH || !isCraftEmulatorBase(session.base)) return []
  const facts = session.base.facts.filter(fact => fact.startsWith(IMPLICIT))
  if (facts.length > 12 || new Set(facts).size !== facts.length) return []
  return facts.flatMap((fact, index) => {
    const line = fact.slice(IMPLICIT.length)
    // Do not interpret linked stats, multiline blocks or a partly recognised
    // range. Fixed-text lines are not reroll candidates here.
    if (/[\r\n]/.test(line)) return []
    const bounds = catalogRollBounds(line)
    if (bounds.length !== 1 || bounds[0].min === bounds[0].max) return []
    const { raw, min, max } = bounds[0]
    if (/[()]/.test(line.replace(raw, ''))) return []
    return [{ key: 'implicit-' + index, line, min, max }]
  })
}

export function submitCraftBlessedPreview(session: CraftEmulatorSession | undefined, form: FormData): void {
  if (!session) return
  const rows = rowsFor(session)
  if (!rows.length) return
  const inputs = new Map<string, string>()
  const preview = new Map<string, string>()
  let problem: string | undefined
  for (const row of rows) {
    const value = form.get(row.key)
    const input = typeof value === 'string' ? value.trim() : ''
    if (!input) continue
    inputs.set(row.key, input.slice(0, 16))
    const picked = /^[+-]?\d{1,7}$/.test(input) ? Number(input) : NaN
    const output = applyCatalogRolls(row.line, [picked])
    if (output === undefined) problem = 'Choose whole numbers inside the listed catalog ranges.'
    else preview.set(row.key, output)
  }
  worksheets.set(session, { inputs, preview: problem ? new Map() : preview,
    problem: problem ?? (preview.size ? undefined : 'Enter at least one value to preview.') })
}

export function renderCraftBlessedPreview(session?: CraftEmulatorSession): string {
  if (!session) return ''
  const rows = rowsFor(session)
  if (!rows.length) return ''
  const state = worksheets.get(session)
  return '<details class="secondary-disclosure" data-details-key="craft-blessed-preview"' +
    (state ? ' open' : '') + '><summary>Divine Orb + Omen of the Blessed preview</summary>' +
    '<section aria-labelledby="craft-blessed-preview-title"><h3 id="craft-blessed-preview-title">Preview implicit values</h3>' +
    '<p class="fine">The active Omen restricts the next Divine Orb to implicit modifiers. Choose hypothetical values for the listed ordinary base lines. ' +
    'These are individual examples, not a predicted joint roll or odds. Unlisted or linked values aren’t evaluated. No item or affix is changed.</p>' +
    '<form id="craft-blessed-preview-form">' + rows.map(row =>
      '<label>' + e(row.line) + ' (' + row.min + ' to ' + row.max + ')' +
      '<input type="number" step="1" min="' + row.min + '" max="' + row.max + '" name="' + row.key + '" value="' +
      e(state?.inputs.get(row.key) ?? '') + '" placeholder="Leave blank to skip"></label>').join('') +
    '<div class="actions controls"><button class="button" type="submit">Preview implicit values</button></div></form>' +
    '<div aria-live="polite">' + (state?.problem ? '<p class="callout">' + e(state.problem) + '</p>' :
      state?.preview.size ? '<p class="fine">Last preview (hypothetical):</p><ul>' +
        [...state.preview.values()].map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') + '</div></section></details>'
}
