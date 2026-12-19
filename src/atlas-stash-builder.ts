import { compileStashSearch, previewStashSearch, type StashSearchRules } from './stash-search'
import { e, icon } from './ui'

const draft: StashSearchRules & { copies: string; submitted: boolean } = {
  kind: 'waystone', include: '', exclude: '', minTier: '', copies: '', submitted: false,
}

export function applyAtlasStashBuilder(form: FormData) {
  Object.assign(draft, {
    kind: form.get('kind') === 'tablet' ? 'tablet' : 'waystone',
    include: String(form.get('include') ?? ''),
    exclude: String(form.get('exclude') ?? ''),
    minTier: String(form.get('minTier') ?? ''),
    copies: String(form.get('copies') ?? ''),
    submitted: true,
  })
}

export function atlasStashBuilderResult() { return compileStashSearch(draft) }

export function atlasStashBuilder(checkedCopies = '') {
  const built = atlasStashBuilderResult()
  const output = draft.submitted ? previewStashSearch(draft.copies, draft, built) : undefined
  const budget = built.length + ' / ' + built.limit + ' characters'
  const budgetLabel = built.overLimit ? budget + '. Shorten or remove rules before copying.' : budget
  const result = !draft.submitted ? '<p class="fine">Build the search to see its character count and example results.</p>'
    : built.error ? '<p class="callout error" role="alert">' + e(built.error) + '</p>'
    : !built.regex ? '<p class="fine" role="status">Add a phrase or a Waystone tier to build a search.</p>'
    : '<label class="field" for="atlas-builder-regex">Stash search</label>' +
      '<input id="atlas-builder-regex" type="text" readonly value="' + e(built.regex) + '" aria-describedby="atlas-builder-budget">' +
      '<p id="atlas-builder-budget" class="' + (built.overLimit ? 'callout error' : 'fine') + '" role="status">' + e(budgetLabel) + '</p>' +
      '<div class="actions controls"><button type="button" data-action="atlas-copy-builder" class="button"' +
      (built.overLimit ? ' disabled' : '') + '>' + icon('copy', 16) + 'Copy search</button></div>'
  const examples = output?.error ? '<p class="callout error" role="alert">' + e(output.error) + '</p>'
    : output?.results.length ? '<ul class="atlas-stash-preview" aria-label="Copied example results">' + output.results.map(row =>
      '<li><strong>' + e(row.name) + '</strong><span class="pill ' +
      (row.verdict === 'Matches' ? 'is-good' : row.verdict === 'Does not match' ? 'is-warn' : 'is-muted') + '">' +
      e(row.verdict) + '</span><small>' + e(row.reason) + '</small></li>').join('') + '</ul>' : ''
  return '<details id="atlas-stash-builder-panel" class="secondary-disclosure atlas-stash-builder" data-details-key="atlas-stash-builder">' +
    '<summary data-focus-key="atlas-stash-builder-title">Build a Waystone or Tablet stash search</summary>' +
    '<p class="fine">Type English modifier phrases in either list. The search requires every included phrase and excludes items with any excluded phrase. Use the result in the matching stash tab.</p>' +
    '<form id="atlas-stash-builder-form">' +
    '<div class="atlas-stash-fields"><label for="atlas-builder-kind">Search for<select id="atlas-builder-kind" name="kind" aria-label="Search for">' +
    '<option value="waystone">Waystones</option><option value="tablet"' + (draft.kind === 'tablet' ? ' selected' : '') + '>Tablets</option>' +
    '</select></label><label for="atlas-builder-tier">Minimum Waystone tier<input id="atlas-builder-tier" name="minTier" type="number" min="1" max="16" step="1" value="' +
    e(draft.minTier) + '" placeholder="Optional"></label></div>' +
    '<div class="atlas-stash-fields"><label for="atlas-builder-include">Must include all<textarea id="atlas-builder-include" name="include" rows="2" maxlength="1000" placeholder="One phrase per line">' +
    e(draft.include) + '</textarea></label><label for="atlas-builder-exclude">Exclude if any match<textarea id="atlas-builder-exclude" name="exclude" rows="2" maxlength="1000" placeholder="One phrase per line">' +
    e(draft.exclude) + '</textarea></label></div>' +
    '<label for="atlas-builder-copies">Copied examples <small>(optional)</small>' +
    '<textarea id="atlas-builder-copies" name="copies" rows="3" maxlength="65536" aria-describedby="atlas-example-note" placeholder="Paste up to 24 full item copies">' + e(draft.submitted ? draft.copies : checkedCopies) + '</textarea></label>' +
    '<p id="atlas-example-note" class="fine">The preview checks copied modifier text and the Waystone Tier field. It does not run an in-game search.</p>' +
    '<div class="actions controls"><button type="submit" class="button primary" data-focus-key="atlas-builder-submit">' + icon('search', 16) + 'Build and check</button></div></form>' +
    '<div class="atlas-stash-output">' + result + examples + '</div></details>'
}
