import { buildBulkTradeLink } from './bulk-trade'
import { currencyLabel } from './currency-view'
import { isStale, priceLookup, quoteFor, type ItemEstimate } from './intelligence'
import { snapshotTime } from './item-insight-lines'
import { sparklineSvg } from './market-valuation'
import { isComparableGear, type Item } from './items'
import type { TradeRateLimit } from './native'
import type { MarketRateSource } from './price-check'
import { safeItem } from './ui'
import type { PriceCheckDraft } from './trade-search'
import { e, icon } from './ui'

type ToggleOption = readonly [value: string, label: string]
const LISTED: readonly ToggleOption[] = [['', 'Any time'], ['1hour', '1 hour'], ['3hours', '3 hours'], ['12hours', '12 hours'], ['1day', 'Last day'], ['3days', '3 days'],
  ['1week', '1 week'], ['2weeks', '2 weeks'], ['1month', '1 month'], ['2months', '2 months']]
const STOCK_STATE: readonly ToggleOption[] = [['default', 'Copied item'], ['any', 'Any'], ['no', 'Exclude']]
const IDENTIFIED: readonly ToggleOption[] = [['default', 'Copied item'], ['any', 'Any'], ['yes', 'Identified'], ['no', 'Unidentified']]
const RARITIES: readonly ToggleOption[] = [['default', 'Default'], ['normal', 'Normal'], ['magic', 'Magic'], ['rare', 'Rare'], ['nonunique', 'Non-unique'], ['unique', 'Unique']]

export function renderAdvancedTradeOptions(draft: PriceCheckDraft, prefix: string) {
  const value = draft.tradeOptions ?? {}
  const group = (key: string, name: string, options: readonly ToggleOption[], selected: string) =>
    '<div class="pc-observed-row"><span>' + e(name) + '</span><div class="pc-chip-group" role="group" aria-label="' + e(name) + '">' +
    options.map(([id, label]) => '<button type="button" data-action="' + prefix + '-trade-option:' + key + ':' + id +
      '" class="' + (id === selected ? 'active' : '') + '" aria-pressed="' + (id === selected) + '">' + e(label) + '</button>').join('') +
    '</div></div>'
  const gear = draft.mode !== 'currency' && draft.mode !== 'gem' && draft.mode !== 'waystone'
  const showRarity = draft.mode !== 'currency' && draft.mode !== 'gem'
  return '<details class="pc-disclosure" data-details-key="' + prefix + '-other-trade-options"><summary><span>More Trade filters</span></summary>' +
    '<div class="pc-disclosure-body pc-observed">' +
    group('listed', 'Listing age on Trade', LISTED, value.listed ?? '') +
    (showRarity && draft.rarity !== 'Unique' ? group('rarity', 'Item rarity', RARITIES, value.rarity ?? 'default') : '') +
    (gear ? group('identified', 'Identification', IDENTIFIED, value.identified ?? 'default') +
      group('mirrored', 'Mirrored items', STOCK_STATE, value.mirrored ?? 'default') +
      group('sanctified', 'Sanctified items', STOCK_STATE, value.sanctified ?? 'default') +
      group('fractured', 'Fractured items', STOCK_STATE, value.fractured ?? 'default') : '') +
    (draft.foilObserved ? group('foilOnly', 'Foil unique', [['off','Any variant'], ['on','Foil only']], value.foilOnly ? 'on' : 'off') : '') +
    (draft.observedUnrevealed ? group('includeUnrevealed', 'Unrevealed modifiers',
      [['off', 'Any'], ['on', 'At least ' + draft.observedUnrevealed]], (value.includeUnrevealed ?? draft.mode === 'unique') ? 'on' : 'off') : '') +
    (draft.observedUltimatumHint ? group('includeUltimatumHint', 'Ultimatum reward hint',
      [['off','Any'], ['on',draft.observedUltimatumHint]], value.includeUltimatumHint ? 'on' : 'off') : '') +
    '</div></details>'
}

export function renderTradeRateStatus(rate: TradeRateLimit | undefined, cached: boolean, cooldown: number) {
  if (!rate || !Number.isFinite(rate.limit) || rate.limit <= 0 || !Number.isFinite(rate.remaining) ||
      !Number.isFinite(rate.window_secs) || rate.window_secs <= 0) return ''
  // This is the service's last observed response, not a live counter or a new request.
  const remaining = Math.min(rate.limit, Math.max(0, rate.remaining))
  const budget = remaining + ' of ' + rate.limit + ' requests available'
  return '<details class="pc-disclosure pc-rate-note" data-details-key="trade-rate">' +
    '<summary><span>Trade request limit</span><small>' + e(budget) + '</small></summary>' +
    '<p class="fine">Last observed from ' + (cached ? 'a cached response' : 'the Trade response') +
    ' for the ' + e(rate.window_secs) + '-second window. This is not a live countdown.' +
    (cooldown > 0 ? ' Trade is currently cooling down.' : '') + '</p></details>'
}

export function adjustPriceBound(input: HTMLInputElement, event: WheelEvent) {
  const { price, pcBound, pcStep, pcRolled } = input.dataset
  if (!event.deltaY || (!price && !pcBound) || input.disabled || input.readOnly) return
  event.preventDefault()
  const current = input.value ? input.valueAsNumber : Number(pcRolled || 0)
  if (!Number.isFinite(current)) return
  const step = (pcStep === 'decimal' ? 0.1 : 1) * (event.shiftKey ? 5 : 1)
  const next = Number((current + (event.deltaY < 0 ? step : -step)).toFixed(8))
  input.value = price && next <= 0 ? '' : String(next)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

export function clearPriceBound(event: MouseEvent, prefix: 'ov-pc' | 'wb-pc') {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || input.dataset.pcPrefix !== prefix || !(input.dataset.pcBound || input.dataset.price)) return
  event.preventDefault()
  if (!input.value) return
  input.value = ''
  input.dispatchEvent(new Event('input', { bubbles: true }))
}


export function renderBulkTrade(draft: PriceCheckDraft, prefix: string) {
  const link = buildBulkTradeLink(draft)
  if (!link) return ''
  const currencyNames = { exalted: 'Exalted Orb', chaos: 'Chaos Orb', divine: 'Divine Orb' }
  const haveOptions = [['default', 'Auto'], ...Object.entries(currencyNames).filter(([tag]) => tag !== link.wantTag)] as Array<[string, string]>
  const selected = link.invalidChoice ? 'default' : draft.tradeOptions?.bulkHave ?? 'default'
  const payWith = '<div class="pc-observed-row"><span>Pay with</span><div class="pc-chip-group" role="group" aria-label="Bulk payment currency">' +
    haveOptions.map(([tag, label]) => '<button type="button" class="pc-mini-pill" data-action="' +
      prefix + '-bulk-pay:' + tag + '" aria-pressed="' + (selected === tag) + '">' + e(label) + '</button>').join('') +
    '</div></div>'
  return '<details class="pc-disclosure pc-bulk-trade" data-details-key="' + prefix + '-bulk-trade"><summary>' +
    '<span>Bulk Trade</span><small>' + e(link.wantName) + '</small></summary>' +
    '<div class="pc-disclosure-body"><p class="fine">Open official seller offers for this exact item. Regular item filters and estimates do not carry over.</p>' +
    payWith + '<p class="fine">The Trade page will ask for ' + e(link.wantName) + ' and offer ' +
    e(currencyNames[link.haveTag as keyof typeof currencyNames]) + '.</p>' +
    '<div class="pc-bulk-fields"><label>Minimum stock <input type="number" min="1" max="999999" step="1" inputmode="numeric" placeholder="Any" ' +
    'data-focus-key="' + prefix + '-minimum-stock" data-bulk-minimum="' + prefix + '" value="' + e(link.minimumStock ?? '') + '"></label>' +
    '<button type="button" class="button pc-mini-btn" data-action="' + prefix + '-open-bulk">' +
    icon('external', 13) + 'Open Bulk Trade</button></div></div></details>'
}

export function readBulkStockEdit(input: Element, prefix: string) {
  if (!(input instanceof HTMLInputElement) || input.dataset.bulkMinimum !== prefix) return
  const valid = input.validity.valid && (!input.value || Number.isSafeInteger(input.valueAsNumber))
  const open = input.closest('.pc-bulk-trade')?.querySelector<HTMLButtonElement>('button[data-action$="-open-bulk"]')
  if (open) open.disabled = !valid
  return { valid, value: input.value }
}

export function renderSavedItemTrend(draft: PriceCheckDraft, prefix: string, bundle: MarketRateSource | null | undefined) {
  const item = safeItem(draft.itemKey)
  if (!item || !bundle) return ''
  const lookup = priceLookup(item)
  const target = lookup.name ? { ...item, name: lookup.name } : item
  const readings = bundle.snapshots.filter(s => s.league === draft.league && Number.isFinite(s.observed_at) && s.observed_at > 0)
    .map(s => quoteFor(target, s)).filter((q): q is ItemEstimate => q !== undefined)
    .sort((a, b) => b.snapshot.observed_at - a.snapshot.observed_at)
  const exact = readings[0]
  if (!exact) return ''
  const { quote, snapshot } = exact
  const hasTrend = quote.trend.filter(n => typeof n === 'number' && Number.isFinite(n)).length >= 2
  const liquidity = Number.isFinite(quote.volume) || Number.isFinite(quote.listings)
  if (!hasTrend && !liquidity) return ''
  return '<details class="pc-disclosure pc-saved-trend" data-details-key="' + prefix + '-saved-trend"><summary>' +
    '<span>Saved market trend</span><small>' + e(snapshot.league) + (isStale(snapshot) ? ' · Stale' : '') + '</small></summary>' +
    '<div class="pc-disclosure-body"><p class="fine">poe.ninja · ' + e(snapshotTime(snapshot.observed_at)) +
    '. Market snapshot, not sales from this search.</p>' +
    (hasTrend ? '<div class="pc-trend-chart" role="img" aria-label="Saved price trend for ' + e(quote.name) + '">' +
      sparklineSvg(quote.trend, 135, 28) + ' <small>vs ' + currencyLabel(quote.trend_pair ?? snapshot.primary_name, true) + '</small></div>' : '') +
    (Number.isFinite(quote.listings) ? '<p class="fine">Reported listings: ' + e(quote.listings) + '</p>' : '') +
    (Number.isFinite(quote.volume) ? '<p class="fine">Reported volume: ' + e(quote.volume) + ' ' +
      currencyLabel(snapshot.primary_name, true) + '</p>' : '') + '</div></details>'
}

/** Manual comparisons can use a known base without claiming any hidden rolls. */
export function canOpenItemPriceCheck(item: Item) {
  return item.rarity !== 'Quest' && (!item.flags.includes('Unidentified') ||
    (Boolean(item.base) && (item.rarity === 'Unique' || (isComparableGear(item) && /^(Rare|Magic)$/.test(item.rarity)))))
}
