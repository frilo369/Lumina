import { currencyMark, priceHtml } from './currency-view'
import { snapshotTime } from './item-insight-lines'
import { canVisitSeller, formatCompactPrice, type PriceCheckAnalysis } from './price-check'
import type { PriceCheckViewModel } from './price-check-view'
import { analyzeDesk, draftProblem, modifierTotalDeltas, newDesk, pinnedEstimateDelta, propertyDeltas, sampleLabels, sellerCount, separatedRanges } from './price-desk'
import type { TradeListing } from './native'
import { compilePriceCheckQuery, type PriceCheckDraft } from './trade-search'
import { e, icon } from './ui'

function tool(id: string, label: string, tip: string, on?: boolean, prefix: 'ov-pc' | 'wb-pc' = 'ov-pc') {
  return '<button type="button" class="desk-tool" data-action="' + prefix + '-' + e(id) + '" title="' + e(tip) + '"' +
    (on === undefined ? '' : ' aria-pressed="' + on + '"') + (id.startsWith('unit:') ? ' aria-label="' +
      e(id === 'unit:auto' ? 'Auto currency' : tip) + '"' : '') + '>' + (id.startsWith('unit:') && id !== 'unit:auto' ? currencyMark(tip) : e(label)) + '</button>'
}

export function priceInputs(draft: PriceCheckDraft, prefix: 'ov-pc' | 'wb-pc' = 'ov-pc') {
  if (!draft.currency) return ''
  const field = (key: 'priceMin' | 'priceMax', label: string) => {
    const id = prefix === 'ov-pc' ? `desk-${key}` : `${prefix}-${key}`
    return '<input type="number" inputmode="decimal" step="any" min="0" id="' + id + '" data-pc-prefix="' + prefix + '" data-price="' + key +
      '" placeholder="' + label + '" value="' + e(String(draft[key] ?? '')) + '" aria-label="' + label + ' price in ' + draft.currency + ' orbs">'
  }
  return '<div class="desk-prices"><b>Buyout in ' + draft.currency + ' orbs</b>' + field('priceMin', 'Min') + ' – ' + field('priceMax', 'Max') + '</div>'
}

export function listingComparison(draft: PriceCheckDraft, row: TradeListing, includeExclude = true, prefix: 'ov-pc' | 'wb-pc' = 'ov-pc') {
  const delta = [...modifierTotalDeltas(draft, row), ...propertyDeltas(draft, row)]
  return (delta.length ? '<div class="desk-delta"><small>Compared with your item</small>' + delta.map(d => {
    const cls = d.delta > 0 ? 'is-up' : d.delta < 0 ? 'is-down' : 'is-even'
    const signText = d.delta > 0 ? `+${d.delta}${d.unit}` : d.delta < 0 ? `−${Math.abs(d.delta)}${d.unit}` : '='
    return '<span>' + e(d.label) + ' ' + d.value + d.unit + ' <b class="' + cls + '">' + signText + '</b></span>'
  }).join('') + '</div>' : '') +
    (includeExclude ? tool('exclude:' + encodeURIComponent(row.id), 'Exclude from estimate', 'Hide just this ask from the local estimate; no changes are made on Trade', undefined, prefix) : '')
}

export function deskIntro(vm: PriceCheckViewModel, showPreview = true) {
  const { draft } = vm
  const rows = [
    ...draft.stats.filter(s => s.enabled && s.ids.length),
    ...draft.properties.filter(p => p.enabled && (Number.isFinite(p.min) || Number.isFinite(p.max))),
  ]
  const fmtBound = (min: number | undefined, max: number | undefined, unit: string) => {
    const validMin = min !== undefined && Number.isFinite(min) ? min : undefined
    const validMax = max !== undefined && Number.isFinite(max) ? max : undefined
    if (validMin !== undefined && validMax !== undefined) {
      const lo = Math.min(validMin, validMax)
      const hi = Math.max(validMin, validMax)
      if (lo === hi) return lo + unit
      return lo < 0 || hi < 0 ? `${lo}${unit} to ${hi}${unit}` : `${lo}–${hi}${unit}`
    }
    if (validMin !== undefined) return '≥ ' + validMin + unit
    if (validMax !== undefined) return '≤ ' + validMax + unit
    return 'Required'
  }
  const shortPriceUnit = ({ exalted: 'Ex', chaos: 'Ch', divine: 'Div' } as Record<string, string>)[draft.currency] ?? draft.currency
  const validPriceMin = draft.priceMin !== undefined && Number.isFinite(draft.priceMin) && draft.priceMin > 0 ? draft.priceMin : undefined
  const validPriceMax = draft.priceMax !== undefined && Number.isFinite(draft.priceMax) && draft.priceMax > 0 ? draft.priceMax : undefined
  const buyoutRow = draft.currency
    ? `<div class="desk-recipe"><span>Buyout</span><b>${priceHtml(
      validPriceMin !== undefined || validPriceMax !== undefined
        ? fmtBound(validPriceMin, validPriceMax, ' ' + shortPriceUnit)
        : 'Any ' + shortPriceUnit,
    )}</b></div>`
    : ''
  const rowsHtml = buyoutRow + rows.map(row => '<div class="desk-recipe"><span>' + e(row.label) + '</span><b>' +
    e(fmtBound(row.min, row.max, row.unit)) + '</b></div>').join('')
  const { payload, activeFilterCount, conditions } = compilePriceCheckQuery(draft)
  const query = payload.query as { type?: string; name?: string }
  const identity = query.name || query.type || draft.itemClass
  const seller = { securable: 'Instant buyout', available: 'Buyout or online', online: 'Online', any: 'Any seller' }[draft.status]
  const scope = [draft.league, seller, draft.corrupted === 'yes' ? 'Corrupted' : draft.corrupted === 'no' ? 'Uncorrupted' : '']
  const count = activeFilterCount + (activeFilterCount === 1 ? ' filter' : ' filters')
  const missing = draft.unmatchedModifiers.length
  const issue = draftProblem(draft)
  return '<div class="desk-intro">' +
    '<div class="desk-preview-head">' + icon('search', 20) + '<h3>Search preview</h3><b>' + count + '</b></div>' +
    '<div class="desk-target"><strong>' + e(identity) + '</strong><span>' + e(scope.filter(Boolean).join(' · ')) + '</span></div>' +
    (conditions.length ? '<div class="desk-conditions">' + e(conditions.join(' · ')) + '</div>' : '') +
    (showPreview && rowsHtml ? '<div class="desk-requirements">' + rowsHtml + '</div>' : '') +
    (issue ? '<p class="desk-alert">' + e(issue) + '</p>' : '') +
    (missing ? '<p class="desk-alert">' + missing + (missing === 1 ? ' copied modifier has' : ' copied modifiers have') + ' no matching Trade filter.</p>' : '') +
    (!rows.length && !draft.listingFilters?.some(f => f.enabled) && !query.name && !query.type ? '<p class="desk-alert">Class comparison only. Select a roll or base to narrow the search.</p>' : '') +
    '<p>Search Trade to see seller asking prices and compare individual listings.</p>' +
    (!vm.filtersOpen && vm.desktop && vm.prefix !== 'ov-pc' ? '<button type="button" class="button primary pc-mini-btn" data-action="' + vm.prefix +
      '-run">' + icon('search', 16) + 'Search Trade</button>' : '') + '</div>'

}

function sampleSortControls(desk: ReturnType<typeof newDesk>, p: 'ov-pc' | 'wb-pc') {
  return '<div class="desk-option-group" role="group" aria-label="Sample"><span aria-hidden="true">Sample</span>' +
    Object.entries(sampleLabels).map(([key, label]) => tool('sample:' + key, label,
      key === 'day' ? 'Indexed within 24 hours of the check' : key === 'present' ? 'Online sellers who are not AFK' : 'Filter fetched asks locally',
      desk.sample === key, p)).join('') +
    '</div><div class="desk-option-group" role="group" aria-label="Sort"><span aria-hidden="true">Sort</span>' +
    [['trade', 'Trade'], ['price', 'Cheapest'], ['newest', 'Newest']].map(([key, label]) =>
      tool('sort:' + key, label, key === 'price' ? 'Lowest converted price first' : 'Order results by ' + label, desk.order === key, p)).join('') +
    '</div>'
}

function unitLowControls(desk: ReturnType<typeof newDesk>, p: 'ov-pc' | 'wb-pc') {
  return '<div class="desk-option-group" role="group" aria-label="Display currency"><span aria-hidden="true">Currency</span>' +
    [['auto', 'Auto'], ['ex', 'Ex'], ['chaos', 'Ch'], ['div', 'Div']].map(([id, label], i) =>
      tool('unit:' + id, label, ['Best coverage', 'Exalted Orb', 'Chaos Orb', 'Divine Orb'][i],
        desk.unit === [undefined, 'Exalted Orb', 'Chaos Orb', 'Divine Orb'][i], p)).join('') + '</div>' +
    tool('low', 'Include low asks', 'Include prices flagged as unusually low', desk.includeLow, p)
}

function pinStrip(draft: PriceCheckViewModel['draft'], desk: ReturnType<typeof newDesk>, a: PriceCheckAnalysis, p: 'ov-pc' | 'wb-pc') {
  const pin = desk.pin
  if (!pin) return ''
  const diff = pinnedEstimateDelta(draft, desk, a)
  return '<div class="desk-pin"><b>Pinned ' + priceHtml(formatCompactPrice(pin.median) + ' ' + pin.unit, pin.currency, pin.unit) +
    (diff !== undefined ? ' · ' + (diff > 0 ? '+' : '') + diff + '%' : '') + '</b><small>' + e(pin.draft.league) + ' · ' + pin.count + ' asks · ' + e(snapshotTime(pin.at)) + '</small>' +
    (pin.retainedNote ? '<small class="desk-pin-retained">' + e(pin.retainedNote) + '.</small>' : '') +
    (diff === undefined ? '<small class="desk-pin-context">No percentage comparison: search, sample, or currency differs.</small>' : '') +
    tool('restore', 'Reuse filters', 'Restore the pinned search and sample settings without sending a request', undefined, p) +
    tool('unpin', 'Unpin', 'Remove comparison', undefined, p) + '</div>'
}

function excludedStrip(desk: ReturnType<typeof newDesk>, p: 'ov-pc' | 'wb-pc') {
  return desk.excluded.length
    ? '<div class="desk-hidden">' + desk.excluded.length + ' manually excluded ' + tool('undo-hide', 'Restore all', 'Clear manual exclusions', undefined, p) + '</div>'
    : ''
}

function compareSamples(vm: PriceCheckViewModel, current: PriceCheckAnalysis) {
  const alternate = vm.result?.alternate
  if (!alternate || vm.loading || vm.loadingMore) return ''
  const wider = Boolean(alternate.draft.broadened)
  const label = wider ? 'View broader' : 'View original'
  const desk = vm.desk ?? newDesk()
  const other = analyzeDesk(alternate, alternate.draft, vm.bundle, vm.defaultCurrency,
    { ...desk, excluded: alternate.excluded ?? [] })
  const sample = other.median === undefined ? 'No priced asks' :
    priceHtml(formatCompactPrice(other.median) + ' ' + other.displayUnit, other.displayCurrency, other.displayUnit) +
    ' · ' + other.sampleCount + (other.sampleCount === 1 ? ' ask' : ' asks')
  const apart = separatedRanges(current, other)
  const note = (wider ? 'Broader' : 'Original') + ' · ' + sample +
    (apart ? '<small class="desk-gap">Different price bands</small>' : '')
  const tip = wider ? alternate.draft.broadened! : 'Restore original filters and listings without another request'
  return '<div class="desk-compare" data-no-poe-terms><span title="' +
    e([other.reliability || 'Sample median from the other search',
      apart ? 'The middle halves of these asking prices do not overlap. Check individual rolls and sample sizes.' : ''].filter(Boolean).join(' · ')) + '">' + note + '</span>' +
    tool('swap', label + ' (' + alternate.total.toLocaleString() + ')', tip, undefined, vm.prefix) + '</div>'
}

function sellerComparison(a: PriceCheckAnalysis, p: PriceCheckViewModel['prefix']) {
  const policy = a.sellerPolicy
  if (!policy) return ''
  const { onePerSeller, repeats, alternateMedian } = policy
  const alternate = priceHtml(formatCompactPrice(alternateMedian) + ' ' + a.displayUnit, a.displayCurrency, a.displayUnit)
  const reason = 'Count the lowest included ask from each known account. Listings with no account stay separate. This only changes the fetched sample.'
  return '<div class="desk-sellers" data-no-poe-terms>' +
    '<span>' + (a.sellerWarning ? 'Seller concentration · ' : '') +
    repeats + (repeats === 1 ? ' repeat ask' : ' repeat asks') + (onePerSeller ? ' excluded' : ' included') +
    '<small>' + (onePerSeller ? 'All asks' : 'One per seller') + ' · median ' + alternate + '</small></span>' +
    tool('sellers', onePerSeller ? 'Include repeats' : 'One per seller', reason, undefined, p) +
    '</div>'
}

export function deskToolbar(vm: PriceCheckViewModel, a: PriceCheckAnalysis) {
  const result = vm.result!
  const desk = vm.desk ?? newDesk()
  const p = vm.prefix
  return '<div class="wb-desk-bar" data-no-poe-terms>' +
    compareSamples(vm, a) + sellerComparison(a, p) +
    (!desk.pin && a.median !== undefined ? '<div class="pc-pin-action">' +
      tool('pin', 'Pin estimate', 'Compare against the next check for this item', undefined, p) + '</div>' : '') +
    '<details class="pc-disclosure" data-details-key="' + p + '-result-options"><summary><span>Result options</span><small>Sample, sort &amp; currency</small></summary>' +
    '<div class="pc-disclosure-body desk-result-options">' + sampleSortControls(desk, p) + unitLowControls(desk, p) + '</div></details>' +
    pinStrip(vm.resultDraft ?? vm.draft, desk, a, p) +
    excludedStrip(desk, p) +
  '</div>'
}

export function retainedSampleLabel(a: PriceCheckAnalysis) {
  return a.retainedSample
    ? '<p class="fine pc-raw-note pc-retained-sample">' + e(a.retainedSample) + '.</p>'
    : ''
}

export function deskSummary(vm: PriceCheckViewModel, a: PriceCheckAnalysis) {
  const result = vm.result!
  const desk = vm.desk ?? newDesk()
  const p = vm.prefix
  const sellers = sellerCount(a)
  const value = (n?: number) => n === undefined ? '—' : formatCompactPrice(n) + ' ' + a.displayUnit
  const median = value(a.median)
  const count = result.total >= 10000 ? '10,000+' : result.total.toLocaleString()
  const warning = a.reliability
  const money = (text: string) => priceHtml(text, a.displayCurrency, a.displayUnit)
  const notes = [
    a.sellerPolicy?.onePerSeller ? 'Only the cheapest remaining ask from each known account counts. Unnamed accounts stay separate.' : '',
    a.highWarning, a.sparseWarning, a.outlierWarning, a.exclusionNote, a.staleWarning, a.sellerWarning, a.scopeNote,
    a.rawFallback ? 'Using the currency with the most comparable asks. Mixed units need matching exchange rates.' : '',
    a.conversionObservedAt ? 'Rates from ' + (a.conversionSource === 'exchange' ? 'GGG Exchange' : a.conversionSource === 'mixed' ? 'GGG Exchange and poe.ninja' : 'poe.ninja') +
      ' · ' + snapshotTime(a.conversionObservedAt) + (a.conversionStale ? ' · stale' : '') : '',
    'Lowest ask is the cheapest listing included in the median. The middle half spans the 25th to 75th percentiles. Only the cheapest fetched listings are sampled. Asking prices can differ from completed sales.',
  ].filter(Boolean)
  const buyoutCount = desk.sample === 'all' && !a.localNote ? result.listings.filter(r => r.instant_buyout).length : 0
  const buyoutMeta = desk.sample === 'all' && buyoutCount > 0 && buyoutCount < result.listings.length
    ? ' · ' + buyoutCount + ' buyout'
    : ''
  const resultDraft = vm.resultDraft ?? vm.draft
  const stackNote = resultDraft.stackSize && resultDraft.stackSize > 1 && a.median !== undefined
    ? resultDraft.stackSize + '× stack ≈ ' + formatCompactPrice(a.median * resultDraft.stackSize) + ' ' + a.displayUnit
    : ''
  const quoteNotes = [priceHtml(a.secondaryNote ?? ''), money(stackNote)].filter(Boolean).join(' · ')
  return '<div class="desk-summary" data-no-poe-terms>' +
    '<div class="desk-pending"' + (vm.dirty ? '' : ' hidden') + '>Results use the last submitted filters. Search again to apply edits.</div>' +
    (a.localNote ? '<div class="desk-alert">' + e(a.localNote) + '</div>' : '') +
    (resultDraft.broadened ? '<div class="match-note">' + e(resultDraft.broadened) + '</div>' : '') +
    '<div class="desk-title"><span>Median asking price</span><small class="' + (warning ? 'desk-alert' : '') + '">' +
    e(warning || (sellers ? sellers + ' sellers' : 'Asking prices')) + '</small></div>' +
    '<div class="desk-quote"><strong>' + money(median) + '</strong>' +
    (quoteNotes ? '<small>' + quoteNotes + '</small>' : '') +
    (!desk.pin && a.median !== undefined ? tool('pin', 'Pin estimate', 'Compare against the next check for this item', undefined, p) : '') + '</div>' +
    retainedSampleLabel(a) +
    '<div class="desk-metrics"><span>Lowest ask<b>' + money(value(a.floor)) + '</b></span><span>Middle 50%<b>' +
    money(a.low !== undefined && a.high !== undefined && a.low !== a.high ? formatCompactPrice(a.low) + '–' + value(a.high) : value(a.low)) +
    '</b></span><span>Asks used<b>' + a.sampleCount + ' / ' + (a.localNote ? a.fetchedCount : result.listings.length) + '</b></span></div>' +
    '<div class="desk-meta">' + e(result.league) + ' · ' + count + (a.localNote ? ' Trade candidates · ' : ' matches · ') + (result.cached ? 'Cached ' : '') + e(snapshotTime(result.fetched_at)) + e(buyoutMeta) + '</div>' +
    compareSamples(vm, a) + sellerComparison(a, p) + pinStrip(vm.resultDraft ?? vm.draft, desk, a, p) +
    '<div class="desk-disclosures"><details class="pc-disclosure" data-details-key="' + p + '-result-options">' +
    '<summary><span>Result options</span></summary>' +
    '<div class="pc-disclosure-body desk-result-options">' + sampleSortControls(desk, p) + unitLowControls(desk, p) + '</div></details>' +
    '<details class="pc-disclosure desk-notes" data-details-key="desk-notes"><summary><span>Calculation</span>' +
    (a.sampleCount < a.fetchedCount ? '<small>' + (a.fetchedCount - a.sampleCount) + ' excluded</small>' : '') +
    '</summary>' + notes.map(n => '<p>' + e(n!) + '</p>').join('') + '</details></div></div>' +
    excludedStrip(desk, p)
}

export function tradeFeedback(problem: string, alerts: string, result: PriceCheckViewModel['result']) {
  const hint = result?.listings.some(canVisitSeller)
    ? 'Open a listing to compare rolls. The house opens Trade for travel.'
    : result?.listings.length ? 'Select a listing to compare its modifiers. Only instant buyouts support travel.'
      : 'Check a row to include it. Edit Min or Max to adjust the range.'
  // The editor and results start at the same coordinates whether feedback is present or not.
  return '<div class="pc-feedback" role="region" aria-label="Trade status" tabindex="0">' +
    '<div class="desk-validation" role="alert">' + e(problem) + '</div>' + alerts +
    '<small class="pc-feedback-idle">' + hint + '</small></div>'
}

export function deskLayout(vm: PriceCheckViewModel, header: string, alerts: string, filters: string, results: string, footer: string) {
  const problem = draftProblem(vm.draft)
  return '<section class="overlay-card pc-card pc-mode-compact price-desk" aria-label="Live PoE2 Trade Price Checker">' +
    header + tradeFeedback(problem, alerts, vm.result) +
    '<div class="desk-work' + (vm.filtersOpen ? ' editing' : '') + '">' + filters +
    '<div class="desk-board"><div class="desk-scroll" tabindex="0" role="region" aria-label="Trade results" data-scroll-key="desk-board">' +
    results + '</div>' + footer + '</div></div></section>'
}
