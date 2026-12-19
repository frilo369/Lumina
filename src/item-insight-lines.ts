import { categories, isStale, type CatalogResult, type ItemEstimate, type ItemMarket } from './intelligence'
import { amount, e } from './ui'
import { currencyLabel } from './currency-view'

let snapshotFormatter: Intl.DateTimeFormat | undefined
export function snapshotTime(value: number) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return date.toLocaleString()
  return (snapshotFormatter ??= new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })).format(date)
}

export function catalogLine(result: CatalogResult | undefined) {
  if (!result?.base) return ''
  return '<div class="overlay-comparison"><b>' + currencyLabel(result.base.name) + '</b><small>Local catalog · PoE2 ' + e(result.patch) + '</small></div>'
}

export function quoteLine(estimate: ItemEstimate & { quantity?: number }) {
  const { quote, snapshot } = estimate
  const count = estimate.quantity ?? 1
  const total = quote.price * count
  const showStack = count > 1 && Number.isFinite(total)
  const currency = currencyLabel(snapshot.primary_name, true)
  const label = quote.name + (quote.corrupted ? ' (Corrupted)' : '')
  return '<b>≈ ' + e(amount(showStack ? total : quote.price)) + ' ' + currency + '</b>' +
    (showStack ? '<small>' + e(count + ' × ' + label + ' · ' + amount(quote.price)) + ' ' + currency + ' each</small>' : '<small>' + e(label) + '</small>') + '<small>' +
    e(snapshot.league) + ' · poe.ninja estimate · Checked ' + e(snapshotTime(snapshot.observed_at)) +
    (isStale(snapshot) ? ' · Stale' : snapshot.needs_refresh ? ' · Saved observation' : '') + '</small>' +
    (quote.listings != null ? '<small>Reported listings · ' + e(amount(quote.listings)) + '</small>' : '') +
    (quote.volume != null ? '<small>Reported volume · ' + e(amount(quote.volume)) + ' ' + currency + '</small>' : '')
}

export function marketMessage(market: ItemMarket) {
  switch (market.status) {
    case 'unsupported': return 'This item is outside the supported pricing categories.'
    case 'missing-level': return 'Copy the uncut gem with its level to check the matching price.'
    case 'setup': return 'Set a poe.ninja proxy in Settings for prices inside Lumina.'
    case 'choose-league': return 'Check price to use the active economy league.'
    case 'uncached': return 'No saved ' + (market.category ? categories[market.category].toLowerCase() : 'market') + ' prices for ' + market.league + '.'
    case 'no-match': return 'No exact estimate for this item or variant in ' + market.league + '.'
    case 'unavailable': return 'The market estimate is unavailable.'
    case 'estimated': return ''
  }
}
