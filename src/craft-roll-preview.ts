import { currentCraftAffixes, type CraftEmulatorSession } from './craft-emulator'
import { e } from './ui'

type Roll = { min: number; max: number; raw: string }
export function catalogRollBounds(line: string): Roll[] {
  if (line.length > 500) return []
  const tokens = [...line.matchAll(/\(([+-]?\d{1,7})\s*[-–]\s*([+-]?\d{1,7})\)/g)]
  if (tokens.length > 4) return []
  const bounds = tokens.map(match => ({ min: Number(match[1]), max: Number(match[2]), raw: match[0] }))
  return bounds.every(({ min, max }) => Number.isSafeInteger(min) && Number.isSafeInteger(max) &&
    min <= max && Math.max(Math.abs(min), Math.abs(max)) <= 1_000_000) ? bounds : []
}
export function applyCatalogRolls(line: string, picks: readonly (number | undefined)[]) {
  const bounds = catalogRollBounds(line)
  if (picks.length !== bounds.length || picks.some((pick, index) => pick !== undefined &&
      (!Number.isSafeInteger(pick) || pick < bounds[index].min || pick > bounds[index].max))) return undefined
  let position = 0
  return line.replace(/\(([+-]?\d{1,7})\s*[-–]\s*([+-]?\d{1,7})\)/g, raw => {
    const value = picks[position++]
    return value === undefined ? raw : String(value)
  })
}
type Line = { key: string; affix: string; line: string; bounds: Roll[] }
let saved: { session: CraftEmulatorSession; picks: Map<string, Array<number | undefined>> } | undefined
function editableLines(session: CraftEmulatorSession): Line[] {
  return currentCraftAffixes(session).flatMap((row, i) => row.lines.flatMap((line, j) => {
    const bounds = catalogRollBounds(line)
    return bounds.length ? [{ key: 'roll-' + i + '-' + j, affix: row.name, line, bounds }] : []
  }))
}
function localPicks(session: CraftEmulatorSession) {
  // Inputs are tied to the current immutable preview. Even undoing/removing
  // an affix never causes a prior hypothetical number to return by accident.
  if (saved?.session !== session) saved = undefined
  return saved?.picks
}

export function submitCraftRollPreview(form: FormData, session: CraftEmulatorSession) {
  const next = new Map<string, Array<number | undefined>>()
  const lines = editableLines(session)
  if (!lines.length) return false
  for (const record of lines) {
    const picks = record.bounds.map((bound, i) => {
      const raw = String(form.get(record.key + '-' + i) ?? '').trim()
      if (!raw) return undefined
      if (!/^[+-]?\d{1,7}$/.test(raw) || !Number.isSafeInteger(Number(raw)) ||
          Number(raw) < bound.min || Number(raw) > bound.max) throw new Error('Choose integer values inside the printed catalog bounds.')
      return Number(raw)
    })
    if (picks.some(value => value !== undefined)) next.set(record.key, picks)
  }
  saved = { session, picks: next }
  return next.size > 0
}

export const clearCraftRollPreview = () => { saved = undefined }

export function craftRollValueNotes(session: CraftEmulatorSession): string[] {
  const picks = localPicks(session)
  if (!picks?.size) return []
  return editableLines(session).flatMap(row => {
    const values = picks.get(row.key)
    const line = values && applyCatalogRolls(row.line, values)
    return line ? [row.affix + ': ' + line] : []
  })
}

export function copyCraftRollPreview(session: CraftEmulatorSession) {
  const result = craftRollValueNotes(session)
  return result.length ? ['Lumina Craft hypothetical modifier values (not an observed item)', session.base.name + ' / Item level ' + session.level,
    ...result, 'Other affixes and ranges were not evaluated.'].join('\n') : ''
}

export function craftRerollRanges(session: CraftEmulatorSession, key: string) {
  const row = editableLines(session).find(entry => entry.key === key)
  return row?.bounds.map(({ min, max }) => ({ min, max }))
}

export function renderCraftRollPreview(session: CraftEmulatorSession | undefined) {
  if (!session || !currentCraftAffixes(session).length) return ''
  const picks = localPicks(session)
  const lines = editableLines(session)
  return '<details class="panel mt craft-value-preview" data-details-key="craft-value-preview"><summary>Preview modifier values</summary>' +
    '<p class="fine">Choose values within an explicit printed range. This is a what-if preview, not a Divine Orb simulation or a change to a copied or in-game item. Choices reset if the item preview changes.</p>' +
    (lines.length ? '<form id="craft-value-form">' + lines.map(row =>
      '<fieldset><legend>' + e(row.affix) + '</legend><p class="fine">' + e(row.line) + '</p><div class="tool-controls">' +
      row.bounds.map(({ min, max }, i) => '<label>Range ' + (i + 1) + ' (' + min + ' to ' + max +
        ')<input type="number" step="1" min="' + min + '" max="' + max + '" name="' + row.key + '-' + i + '" value="' +
        e(picks?.get(row.key)?.[i] ?? '') + '" placeholder="Keep range"></label>').join('') + '</div>' +
      (picks?.has(row.key) ? '<p class="callout">Hypothetical: ' + e(applyCatalogRolls(row.line, picks.get(row.key)!) ?? row.line) + '</p>' : '') +
      '<button type="button" class="button" data-action="craft-reroll-prefill:' + e(row.key) + '">Use ranges in Calculator</button></fieldset>').join('') +
      '<div class="actions controls"><button class="button primary" type="submit">Apply preview values</button>' +
      (picks?.size ? '<button type="button" class="button" data-action="craft-value-copy">Copy what-if values</button><button type="button" class="button" data-action="craft-value-clear">Clear preview values</button>' : '') + '</div></form>'
      : '<p class="fine">The selected modifiers do not have an editable integer range in the catalog.</p>') + '</details>'
}
