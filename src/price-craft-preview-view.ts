import { currencyLabel, priceHtml } from './currency-view'
import { isStale, quoteFor } from './intelligence'
import { snapshotTime } from './item-insight-lines'
import { CATALYST_PREVIEW_TARGETS, type CatalystPreviewTarget, getResistanceCatalystPreviewOptions, getResistanceRunePreviewOptions, previewResistanceCatalyst, previewResistanceRunes } from './price-craft-preview'
import { analyzePriceCheck, formatCompactPrice, type MarketRateSource } from './price-check'
import { compilePriceCheckQuery, type PriceCheckDraft } from './trade-search'
import type { TradePriceCheckResult } from './native'
import type { TradeCurrency } from './market-valuation'
import { clearRunePreviewPreset, readRunePreviewPreset, runePreviewPresetScopes, saveRunePreviewPreset } from './rune-preview-presets'
import { buildAnointmentComparisonDraft, buildCraftComparisonDraft } from './craft-comparison-query'
import { anointmentMaterialEstimate, anointmentRecipe, canPreviewAnointment, observedAnointment, supportedPreviewAnointments } from './price-anointment'
import { e, safeItem } from './ui'

type SocketSelection = { selected: number; slots: Array<string | undefined> }
const selections = new Map<string, SocketSelection>()
const catalystSelections = new Map<string, string>()
const catalystQualities = new Map<string, CatalystPreviewTarget>()
const anointmentSelections = new Map<string, string>()
const presetChoice = new Map<string, string>()
const presetNotice = new Map<string, string>()
const pending = new Map<string, symbol>()

type PreviewRun = { token: symbol; fingerprint: string; draft: PriceCheckDraft; result?: TradePriceCheckResult; error?: string }
const previewRuns = new Map<string, PreviewRun>()

export function resetCraftPreviewsAfterRestore() {
  selections.clear()
  catalystSelections.clear()
  catalystQualities.clear()
  anointmentSelections.clear()
  presetChoice.clear()
  presetNotice.clear()
  pending.clear()
  previewRuns.clear()
}

const keyFor = (draft: PriceCheckDraft, prefix: string) => prefix + ':' + draft.itemKey
const requestFingerprint = (draft: PriceCheckDraft, payload = compilePriceCheckQuery(draft).payload) =>
  JSON.stringify([draft.league, payload, draft.listingFilters])

const initialSelection = (item: NonNullable<ReturnType<typeof safeItem>>, socketCount: number): SocketSelection => ({
  selected: 0, slots: readRunePreviewPreset(item)?.slots ?? new Array<undefined>(socketCount).fill(undefined),
})

function clearPreviewRun(key: string) {
  previewRuns.delete(key)
  pending.delete(key)
}

function setSelection(key: string, state: SocketSelection) {
  clearPreviewRun(key)
  selections.delete(key)
  selections.set(key, state)
  if (selections.size > 8) {
    const first = selections.keys().next().value
    if (first !== undefined) selections.delete(first)
  }
}

function materialEstimate(materials: Array<{ name: string; quantity: number }>, league: string, bundle: MarketRateSource | null | undefined, now = Date.now()) {
  if (!bundle) return
  for (const snapshot of [...bundle.snapshots].sort((a, b) => b.observed_at - a.observed_at)) {
    if (snapshot.league !== league || !snapshot.primary_name || !Number.isFinite(snapshot.observed_at) ||
        snapshot.observed_at <= 0 || snapshot.observed_at > now || isStale(snapshot, now)) continue
    const prices = materials.map(({ name, quantity }) =>
      (quoteFor({ name, rarity: 'Currency', flags: [] }, snapshot)?.quote.price ?? NaN) * quantity)
    if (prices.length && prices.every(n => Number.isFinite(n) && n > 0)) {
      const total = prices.reduce((a, b) => a + b, 0)
      if (Number.isFinite(total)) return { total, snapshot }
    }
  }
}

export function applyPriceCraftPreviewControl(draft: PriceCheckDraft, prefix: string, action: string, target: string) {
  const item = safeItem(draft.itemKey)
  if (!item) return false
  const key = keyFor(draft, prefix)
  if (action === 'preview-return') { const had = previewRuns.has(key); clearPreviewRun(key); return had }
  if (action === 'preview-anointment' || action === 'preview-clear-anointment') {
    if (!canPreviewAnointment(item)) return false
    if (action === 'preview-clear-anointment') {
      anointmentSelections.delete(key)
      clearPreviewRun(key)
      return true
    }
    let name = ''
    if (target) {
      try { name = decodeURIComponent(target) } catch { return false }
    } else if (typeof document !== 'undefined') {
      const input = document.getElementById(prefix + '-anointment-name')
      if (input instanceof HTMLInputElement) name = input.value
    }
    const exact = supportedPreviewAnointments.find(option => option.toLowerCase() === name.trim().toLowerCase())
    if (!exact || !buildAnointmentComparisonDraft(draft, exact)) {
      const input = typeof document !== 'undefined' && document.getElementById(prefix + '-anointment-name')
      if (typeof HTMLInputElement !== 'undefined' && input instanceof HTMLInputElement) {
        input.setCustomValidity('Choose an exact notable name from the list.')
        input.reportValidity()
        input.addEventListener('input', () => input.setCustomValidity(''), { once: true })
      }
      return false
    }
    clearPreviewRun(key)
    catalystSelections.delete(key)
    catalystQualities.delete(key)
    anointmentSelections.delete(key)
    anointmentSelections.set(key, exact)
    if (anointmentSelections.size > 8) anointmentSelections.delete(anointmentSelections.keys().next().value!)
    return true
  }
  if (action === 'preview-catalyst-quality') {
    const quality = Number(target) as CatalystPreviewTarget
    if (String(quality) !== target || !CATALYST_PREVIEW_TARGETS.includes(quality) || !catalystSelections.has(key)) return false
    catalystQualities.set(key, quality)
    clearPreviewRun(key)
    return true
  }
  if (action === 'preview-catalyst' || action === 'preview-clear-catalyst') {
    const choices = getResistanceCatalystPreviewOptions(item)
    if (!choices.length) return false
    if (action === 'preview-clear-catalyst') { catalystSelections.delete(key); catalystQualities.delete(key); clearPreviewRun(key); return true }
    let name: string
    try { name = decodeURIComponent(target) } catch { return false }
    if (!choices.some(choice => choice.name === name)) return false
    clearPreviewRun(key)
    catalystSelections.delete(key)
    anointmentSelections.delete(key)
    catalystSelections.set(key, name)
    if (catalystSelections.size > 8) {
      const first = catalystSelections.keys().next().value
      if (first !== undefined) { catalystSelections.delete(first); catalystQualities.delete(first) }
    }
    return true
  }
  const options = getResistanceRunePreviewOptions(item)
  if (!options) return false
  const current = selections.get(key) ?? initialSelection(item, options.sockets)
  const scopes = runePreviewPresetScopes(item)
  const scope = scopes.find(x => x.key === presetChoice.get(key)) ?? scopes[0]
  if (action === 'preview-preset-scope') {
    let choice: string
    try { choice = decodeURIComponent(target) } catch { return false }
    if (!scopes.some(option => option.key === choice)) return false
    if (presetChoice.size > 8) presetChoice.clear()
    presetChoice.set(key, choice)
    return true
  }
  if ((action === 'preview-save-preset' || action === 'preview-clear-preset') && scope) {
    const ok = action === 'preview-save-preset' ? saveRunePreviewPreset(item, scope.key, current.slots) : clearRunePreviewPreset(item, scope.key)
    // Clearing the saved rule must not remove the temporary preview already on screen.
    if (!selections.has(key)) setSelection(key, current)
    if (presetNotice.size > 8) presetNotice.clear()
    presetNotice.set(key, ok ? (action === 'preview-save-preset' ? 'Saved for ' : 'Cleared for ') + scope.label + '.' :
      'This preset could not be saved or cleared.')
    return true
  }
  if (action === 'preview-slot') {
    if (!/^[0-3]$/.test(target) || Number(target) >= options.sockets) return false
    const index = Number(target)
    const slots = options.occupiedRunes && index !== current.selected ? new Array<undefined>(options.sockets).fill(undefined) : current.slots
    setSelection(key, { slots, selected: index })
  } else if (action === 'preview-rune') {
    let name: string
    try { name = decodeURIComponent(target) } catch { return false }
    if (!options.choices.some(choice => choice.name === name)) return false
    if (options.occupiedRunes?.[current.selected]?.name === name) return false
    const slots = [...current.slots]
    slots[current.selected] = name
    setSelection(key, { ...current, slots })
  } else if (action === 'preview-clear') {
    setSelection(key, { selected: 0, slots: new Array<undefined>(options.sockets).fill(undefined) })
  } else if (action === 'preview-remove') {
    const slots = [...current.slots]
    slots[current.selected] = undefined
    setSelection(key, { ...current, slots })
  } else return false
  return true
}

function craftCandidate(draft: PriceCheckDraft, prefix: string) {
  const copy = safeItem(draft.itemKey)
  if (!copy) return undefined
  const key = keyFor(draft, prefix)
  const anointment = anointmentSelections.get(key)
  if (anointment) return buildAnointmentComparisonDraft(draft, anointment)
  const runeChoices = getResistanceRunePreviewOptions(copy)
  const currentRune = runeChoices ? selections.get(key) ?? initialSelection(copy, runeChoices.sockets) : undefined
  const selected = currentRune?.slots.filter((x): x is string => Boolean(x)) ?? []
  const rune = runeChoices && previewResistanceRunes(copy, selected, currentRune?.selected)
  if (rune && runeChoices) {
    const elements = [...new Set([
      ...runeChoices.choices.filter(choice => selected.includes(choice.name)).map(choice => choice.element),
      ...(rune.replaced ? [rune.replaced.element] : []),
    ])].filter(element => (rune.item.stats[element + ' Resistance'] ?? 0) !== (copy.stats[element + ' Resistance'] ?? 0))
    return buildCraftComparisonDraft(draft, rune.item, elements)
  }
  const catalystName = catalystSelections.get(key)
  const catalystChoice = getResistanceCatalystPreviewOptions(copy).find(choice => choice.name === catalystName)
  const catalyst = catalystChoice && previewResistanceCatalyst(copy, catalystChoice.name, catalystQualities.get(key))
  return catalyst && catalystChoice ? buildCraftComparisonDraft(draft, catalyst.item, [catalystChoice.element]) : undefined
}

export async function runPriceCraftPreviewSearch(
  draft: PriceCheckDraft, prefix: string,
  search: (league: string, query: Record<string, unknown>, maxListings: number, force: boolean) => Promise<TradePriceCheckResult>,
  refresh: () => void, cooldown: (seconds: number) => void,
) {
  const key = keyFor(draft, prefix)
  if (pending.has(key)) return
  const candidate = craftCandidate(draft, prefix)
  if (!candidate) return
  const token = Symbol()
  const payload = compilePriceCheckQuery(candidate).payload
  const fingerprint = requestFingerprint(candidate, payload)
  pending.set(key, token)
  previewRuns.set(key, { token, fingerprint, draft: candidate })
  if (previewRuns.size > 8) {
    const first = previewRuns.keys().next().value
    if (first !== undefined && first !== key) previewRuns.delete(first)
  }
  refresh()
  try {
    const result = await search(candidate.league, payload, 10, false)
    const seconds = Math.max(result.rate_limited_secs ?? 0, result.rate_limit?.cooldown_secs ?? 0)
    if (seconds > 0) cooldown(seconds)
    if (previewRuns.get(key)?.token !== token) return
    if (result.league !== candidate.league) throw new Error('The preview response did not match the selected Trade league.')
    previewRuns.set(key, { token, fingerprint, draft: candidate, result })
  } catch (err) {
    if (previewRuns.get(key)?.token !== token) return
    previewRuns.set(key, { token, fingerprint, draft: candidate, error: err instanceof Error ? err.message : String(err) })
  } finally {
    const stillCurrent = previewRuns.get(key)?.token === token
    const owned = pending.get(key) === token
    if (owned) pending.delete(key)
    if (stillCurrent || owned) refresh()
  }
}

function renderPreviewSearchContent(draft: PriceCheckDraft, prefix: string, bundle: MarketRateSource | null | undefined,
  currency: TradeCurrency, canSearch: boolean) {
  const candidate = craftCandidate(draft, prefix)
  const previous = previewRuns.get(keyFor(draft, prefix))
  const result = previous && candidate && requestFingerprint(candidate) === previous.fingerprint ? previous : undefined
  if (!candidate) return '<p class="fine">A Trade comparison is unavailable for this exact configuration.</p>'
  if (!result) return '<p class="fine">' + (candidate.projectedAnointment
    ? 'Search for this exact anointment on the same amulet base. The original price check stays unchanged.'
    : 'Search the same item base with the projected stat bounds. This does not require matching runes or catalysts.') + '</p>' +
    '<button type="button" class="button pc-mini-btn" data-action="' + prefix + '-preview-search"' +
    (canSearch && !pending.has(keyFor(draft, prefix)) ? '' : ' disabled') + '>Search comparable items</button>'
  const actions = '<button type="button" class="button pc-mini-btn" data-action="' + prefix + '-preview-return">Return to original results</button>'
  if (result.error) return '<p class="fine" role="alert">' + e(result.error) + '</p>' + actions
  if (!result.result) return '<p class="fine" role="status">Searching for comparable items…</p>' + actions
  if (result.result.rate_limited_secs) return '<p class="fine" role="status">Trade is cooling down. No preview estimate was produced.</p>' + actions
  const analysis = analyzePriceCheck(result.result, result.draft, bundle, currency)
  return '<div class="pc-craft-result" role="status"><b>Comparable asking prices</b><p class="fine">' +
    (analysis.median === undefined ? 'No comparable priced asks.' :
      priceHtml(analysis.medianLabel, analysis.displayCurrency, analysis.displayUnit) +
        ' · ' + e(analysis.sampleCount) + ' asks') +
    (analysis.localNote ? ' · ' + e(analysis.localNote) : '') +
    ' · ' + e(result.result.league) + '. Does not price the exact modification or predict a sale.</p>' + actions + '</div>'
}

function renderPreviewSearch(draft: PriceCheckDraft, prefix: string, bundle: MarketRateSource | null | undefined,
  currency: TradeCurrency, canSearch: boolean) {
  return '<div class="pc-preview-search">' + renderPreviewSearchContent(draft, prefix, bundle, currency, canSearch) + '</div>'
}

// Filter edits can update the normal draft while keeping results mounted.
// Invalidate only the isolated preview section, not the ongoing regular result.
export function syncCraftPreviewRequest(host: ParentNode, draft: PriceCheckDraft, prefix: string,
  bundle: MarketRateSource | null | undefined, currency: TradeCurrency, canSearch: boolean) {
  const key = keyFor(draft, prefix)
  const previous = previewRuns.get(key)
  if (!previous) return
  const candidate = craftCandidate(draft, prefix)
  if (candidate && requestFingerprint(candidate) === previous.fingerprint) return
  clearPreviewRun(key)
  const el = host.querySelector('.pc-preview-search')
  if (el) el.outerHTML = renderPreviewSearch(draft, prefix, bundle, currency, canSearch)
}

function renderCraftAction(prefix: string, id: string, label: string, pressed?: boolean, tip = '') {
  return '<button type="button" class="pc-mini-pill" data-action="' + prefix + '-' + e(id) + '"' +
    (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') +
    (tip ? ' title="' + e(tip) + '"' : '') + '>' + e(label) + '</button>'
}
function renderResistanceCraftPreview(draft: PriceCheckDraft, prefix: string, bundle: MarketRateSource | null | undefined,
  currency: TradeCurrency, canSearch: boolean) {
  const item = safeItem(draft.itemKey)
  if (!item) return ''
  const options = getResistanceRunePreviewOptions(item)
  if (!options) {
    const choices = getResistanceCatalystPreviewOptions(item)
    if (!choices.length) return ''
    const selected = catalystSelections.get(keyFor(draft, prefix))
    const quality = catalystQualities.get(keyFor(draft, prefix)) ?? 20
    const preview = selected ? previewResistanceCatalyst(item, selected, quality) : undefined
    const budget = preview && materialEstimate([{ name: preview.material.name, quantity: preview.material.maxUnits }], draft.league, bundle)
    return '<details class="pc-disclosure pc-craft-preview" data-details-key="' + prefix + '-craft-preview"><summary>' +
      '<span>Craft preview</span><small>Catalyst quality</small></summary><div class="pc-disclosure-body">' +
      '<p class="fine">Preview a quality target on supported flat Life, Mana, or resistance modifiers. Does not change the item or Trade search.</p>' +
      '<div class="pc-rune-grid" role="group" aria-label="Supported catalysts">' + choices.map(choice =>
        renderCraftAction(prefix, 'preview-catalyst:' + encodeURIComponent(choice.name), choice.name, selected === choice.name)).join('') + '</div>' +
      (preview ? '<div class="pc-chip-group" role="group" aria-label="Catalyst quality target">' +
        CATALYST_PREVIEW_TARGETS.map(target => renderCraftAction(prefix, 'preview-catalyst-quality:' + target, target + '%', quality === target)).join('') +
        '</div>' + renderCraftAction(prefix, 'preview-clear-catalyst', 'Reset preview') +
        '<div class="pc-craft-effects" aria-live="polite"><b>Hypothetical changes</b><ul>' +
        preview.effects.map(effect => '<li>' + e(effect) + '</li>').join('') + '</ul><p class="fine">Up to ' +
        e(preview.material.maxUnits + ' × ' + preview.material.name) + ' to reach ' + e(preview.quality) +
        '% quality, assuming one quality per catalyst.</p>' +
        (budget ? '<p class="fine">Saved material budget ceiling: ' + e(formatCompactPrice(budget.total)) + ' ' +
          currencyLabel(budget.snapshot.primary_name, true) + ' · ' + e(budget.snapshot.league) + ' · ' +
          e(snapshotTime(budget.snapshot.observed_at)) + '</p>' : '<p class="fine">No matching fresh price snapshot.</p>') +
        renderPreviewSearch(draft, prefix, bundle, currency, canSearch) + '</div>' : '') + '</div></details>'
  }
  const key = keyFor(draft, prefix)
  const current = selections.get(key) ?? initialSelection(item, options.sockets)
  const scopes = runePreviewPresetScopes(item)
  const scope = scopes.find(x => x.key === presetChoice.get(key)) ?? scopes[0]
  const matchedPreset = scopes.find(x => x.key === readRunePreviewPreset(item)?.scope)
  const applied = current.slots.filter((x): x is string => Boolean(x))
  const preview = previewResistanceRunes(item, applied, current.selected)
  const cost = preview && materialEstimate(preview.materials, draft.league, bundle)
  const action = (id: string, label: string, pressed?: boolean, tip = '') => renderCraftAction(prefix, id, label, pressed, tip)
  const runeLabels = options.choices.map(choice => {
    const alreadyEquipped = options.occupiedRunes?.[current.selected]?.name === choice.name
    return action('preview-rune:' + encodeURIComponent(choice.name), choice.name,
      current.slots[current.selected] === choice.name,
      alreadyEquipped ? 'Already socketed in this slot' : '+' + choice.value + '% ' + choice.element + ' Resistance')
  })
  return '<details class="pc-disclosure pc-craft-preview" data-details-key="' + prefix + '-craft-preview"><summary>' +
    '<span>Craft preview</span><small>' + (options.occupied ? 'Replace ' + e(options.occupiedRunes?.[current.selected]?.name ?? options.occupied.name) : applied.length ? applied.length + ' of ' + options.sockets + ' used' : options.sockets + ' empty') + '</small></summary>' +
    '<div class="pc-disclosure-body"><p class="fine">' + (options.occupied
      ? 'Preview replacing the verified rune. Its effect is removed from the hypothetical copy only.'
      : 'Preview resistance runes in the copied item’s empty sockets.') + ' Does not change the original Trade search.</p>' +
    '<div role="group" aria-label="Preview sockets" class="pc-observed-row">' +
    current.slots.map((rune, index) => action('preview-slot:' + index, (options.occupiedRunes ? 'Copied rune ' : 'Socket ') + (index + 1) +
      (rune ? ': ' + rune : options.occupiedRunes?.[index] ? ': ' + options.occupiedRunes[index].name : ': empty'),
      index === current.selected)).join('') + '</div>' +
    '<div role="group" aria-label="Resistance runes" class="pc-rune-grid">' + runeLabels.join('') + '</div>' +
    (options.occupied ? '' : '<details class="pc-disclosure" data-details-key="' + prefix + '-rune-preset"><summary><span>Remember rune preview</span></summary>' +
    '<div class="pc-disclosure-body"><p class="fine">Saved presets are used for compatible copies as a local preview only. Class overrides armour, then all supported items.</p>' +
    (matchedPreset ? '<p class="fine">Matching saved scope: ' + e(matchedPreset.label) + '.</p>' : '') +
    '<div class="pc-observed-row" role="group" aria-label="Rune preset scope">' +
    scopes.map(choice => action('preview-preset-scope:' + encodeURIComponent(choice.key), choice.label, scope?.key === choice.key)).join('') + '</div>' +
    '<div class="pc-observed-row">' + (applied.length ? action('preview-save-preset', 'Save for selected scope') : '') +
    action('preview-clear-preset', 'Clear selected scope') + '</div>' +
    (presetNotice.has(key) ? '<p class="fine" role="status">' + e(presetNotice.get(key)) + '</p>' : '') + '</div></details>') +
    (applied.length ? '<div class="pc-observed-row">' + (current.slots[current.selected] ? action('preview-remove', 'Clear selected socket') : '') +
      action('preview-clear', 'Reset preview') + '</div>' : '') +
    (preview ? '<div class="pc-craft-effects" aria-live="polite"><b>Hypothetical changes</b><ul>' +
      preview.effects.map(effect => '<li>' + e(effect) + '</li>').join('') + '</ul><p class="fine">Materials: ' +
      e(preview.materials.map(material => material.quantity + ' × ' + material.name).join(', ')) + '</p>' +
      (cost ? '<p class="fine">Saved material estimate: ' + e(formatCompactPrice(cost.total)) + ' ' +
        currencyLabel(cost.snapshot.primary_name, true) + ' · ' + e(cost.snapshot.league) + ' · ' +
        e(snapshotTime(cost.snapshot.observed_at)) + '</p>' : '<p class="fine">Material prices not available in one matching saved market snapshot.</p>') +
      renderPreviewSearch(draft, prefix, bundle, currency, canSearch) + '</div>' : '') + '</div></details>'
}


export function renderRuneCraftPreview(draft: PriceCheckDraft, prefix: string, bundle: MarketRateSource | null | undefined,
  currency: TradeCurrency, canSearch: boolean) {
  const resistance = renderResistanceCraftPreview(draft, prefix, bundle, currency, canSearch)
  const item = safeItem(draft.itemKey)
  if (!item || !canPreviewAnointment(item) || !draft.itemBase || !supportedPreviewAnointments.length) return resistance
  const selected = anointmentSelections.get(keyFor(draft, prefix))
  const recipe = selected ? anointmentRecipe(selected) : undefined
  const estimate = recipe && anointmentMaterialEstimate(recipe, draft.league, bundle)
  const original = observedAnointment(item)?.name
  const field = e(prefix + '-anointment-name')
  const options = supportedPreviewAnointments.map(name => '<option value="' + e(name) + '"></option>').join('')
  return resistance + '<details class="pc-disclosure pc-craft-preview" data-details-key="' + e(prefix) +
    '-anointment-preview"><summary><span>Preview anointment</span>' +
    (selected ? '<small>' + e(selected) + '</small>' : '') + '</summary><div class="pc-disclosure-body">' +
    '<p class="fine">' + (original ? 'Copied anointment: ' + e(original) + '. ' : '') +
    'Preview a different notable without changing the copied item.</p>' +
    '<div class="pc-bulk-fields"><label for="' + field + '">Notable <input id="' + field +
    '" type="text" list="' + field + '-choices" autocomplete="off" placeholder="Search by name" value="' + e(selected ?? '') + '">' +
    '</label><datalist id="' + field + '-choices">' + options + '</datalist>' +
    renderCraftAction(prefix, 'preview-anointment', 'Preview') + '</div>' +
    (recipe?.sequence ? renderCraftAction(prefix, 'preview-clear-anointment', 'Reset preview') +
      '<p class="fine">Recipe order: ' + e(recipe.sequence.join(' → ')) + '</p><p class="fine">' +
      (estimate ? 'Saved material estimate: ' + e(formatCompactPrice(estimate.total)) + ' ' +
        currencyLabel(estimate.snapshot.primary_name, true) + ' · ' + e(estimate.snapshot.league) + ' · ' +
        e(snapshotTime(estimate.snapshot.observed_at)) : 'No complete, fresh saved material estimate for this league.') +
      '</p>' + renderPreviewSearch(draft, prefix, bundle, currency, canSearch) : '') +
    '</div></details>'
}
