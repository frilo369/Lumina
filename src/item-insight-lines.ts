import { categories, isStale, type CatalogResult, type ItemEstimate, type ItemMarket } from './intelligence'
import { amount, e } from './ui'

export function snapshotTime(value: number) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function catalogLine(result: CatalogResult | undefined) {
  if (!result?.base) return ''
  return '<div class="overlay-comparison"><b>' + e(result.base.name) + '</b><small>Local catalog · PoE2 ' + e(result.patch) + '</small></div>'
}

export function quoteLine(estimate: ItemEstimate & { quantity?: number }) {
  const { quote, snapshot } = estimate
  const count = estimate.quantity ?? 1
  const total = quote.price * count
  const showStack = count > 1 && Number.isFinite(total)
  return '<b>≈ ' + e(amount(showStack ? total : quote.price)) + ' ' + e(snapshot.primary_name) + '</b>' +
    (showStack ? '<small>' + e(count + ' items · ' + amount(quote.price) + ' ' + snapshot.primary_name + ' each') + '</small>' : '') + '<small>' +
    e(snapshot.league) + ' · poe.ninja estimate · Checked ' + e(snapshotTime(snapshot.observed_at)) +
    (isStale(snapshot) ? ' · Stale' : snapshot.needs_refresh ? ' · Saved observation' : '') + '</small>' +
    (quote.listings != null ? '<small>Reported listings · ' + e(amount(quote.listings)) + '</small>' : '') +
    (quote.volume != null ? '<small>Reported volume · ' + e(amount(quote.volume)) + ' ' + e(snapshot.primary_name) + '</small>' : '')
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
