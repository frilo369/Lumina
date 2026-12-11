import { e, icon } from '../ui'

/** Notes tab state: the text being edited and the build notes it started from. */
export const notesState = {
  /** Report the notes were read for; a new report (edit, undo, another build) reloads them unless edited. */
  report: undefined as object | undefined,
  build: '',
  saved: '',
  text: '',
  loading: false,
  failed: '',
  preview: true,
}

export const notesDirty = () => notesState.text !== notesState.saved

/** PoB2's note colour buttons (upstream NotesTab, Data/Global.lua colorCodes). */
export const noteColours: [string, string][] = [
  ['Normal', '^xC8C8C8'], ['Magic', '^x8888FF'], ['Rare', '^xFFFF77'], ['Unique', '^xAF6025'],
  ['Fire', '^xB97123'], ['Cold', '^x3F6DB3'], ['Lightning', '^xADAA47'], ['Chaos', '^xD02090'],
  ['Strength', '^xE05030'], ['Dexterity', '^x70FF70'], ['Intelligence', '^x7070FF'], ['Default', '^7'],
]

/** SimpleGraphic's numbered colour codes. */
const numbered = ['#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ffffff', '#b3b3b3', '#666666']

/** Splits PoB2 note text on ^xRRGGBB and ^N colour codes. Default text has no colour. */
export function noteSegments(text: string) {
  const out: { text: string; colour?: string }[] = []
  let colour: string | undefined
  let last = 0
  const pattern = /\^x([0-9a-fA-F]{6})|\^([0-9])/g
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), colour })
    colour = match[1] ? '#' + match[1].toLowerCase() : match[2] === '7' ? undefined : numbered[Number(match[2])]
    last = pattern.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), colour })
  return out
}

export function notesPreviewHtml(text = notesState.text) {
  const segments = noteSegments(text)
  if (!segments.some(row => row.text.trim())) return '<p class="muted">Nothing written yet.</p>'
  return segments.map(row => row.colour ? '<span style="color:' + row.colour + '">' + e(row.text) + '</span>' : e(row.text)).join('')
}

export function notesStatusHtml() {
  if (notesState.failed) return '<span class="negative">' + e(notesState.failed) + '</span>'
  if (notesState.loading) return 'Reading notes…'
  return notesDirty() ? '<span class="pill is-warn">Not applied</span> Ctrl+Enter applies the notes to the build' : notesState.saved ? 'Notes match the build' : ''
}

/** PoB2 build notes: plain text with PoB2 colour codes, saved with the build. */
export function plannerNotesTab(busy: boolean) {
  const off = busy || notesState.loading ? ' disabled' : ''
  return '<div class="planner-notes">' +
    '<div class="planner-notes-bar" role="toolbar" aria-label="Note colours"><div class="planner-notes-colours">' + noteColours.map(([label, code]) =>
      '<button type="button" class="note-colour" data-action="planner-note-colour:' + e(code) + '" style="--note:' + (code === '^7' ? 'var(--text)' : '#' + code.slice(2)) + '"' +
      ' title="Insert ' + e(label) + ' colour (' + e(code) + ')"' + off + '><i aria-hidden="true"></i>' + e(label) + '</button>').join('') +
    '</div><button type="button" class="button" data-action="planner-notes-preview" aria-pressed="' + notesState.preview + '">' + icon('book', 14) + 'Preview</button></div>' +
    '<div class="planner-notes-body' + (notesState.preview ? ' has-preview' : '') + '">' +
    '<label class="sr-only" for="planner-notes-text">Build notes</label>' +
    '<textarea id="planner-notes-text" spellcheck="true" maxlength="60000" placeholder="Leveling plan, gear priorities, swaps and anything else this build needs. PoB2 colour codes such as ^xB97123 colour the text after them."' + off + '>' +
    e(notesState.text) + '</textarea>' +
    (notesState.preview ? '<div class="planner-notes-preview" id="planner-notes-preview" data-scroll-key="planner-notes-preview" aria-label="Notes preview">' + notesPreviewHtml() + '</div>' : '') + '</div>' +
    '<div class="planner-notes-foot"><p class="fine" id="planner-notes-status" role="status">' + notesStatusHtml() + '</p>' +
    '<button type="button" class="button" data-action="planner-notes-reset"' + (notesDirty() && !busy ? '' : ' disabled') + '>Revert</button>' +
    '<button type="button" class="button primary" data-action="planner-notes-apply"' + (notesDirty() && !busy ? '' : ' disabled') + '>' + icon('check', 14) + 'Apply notes</button></div></div>'
}
