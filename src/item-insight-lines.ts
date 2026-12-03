import { isStale, type CatalogResult, type ItemEstimate } from './intelligence'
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
    e(snapshot.league) + ' · poe.ninja estimate · ' + e(snapshotTime(snapshot.observed_at)) +
    (isStale(snapshot) ? ' · Stale' : snapshot.needs_refresh ? ' · Saved observation' : '') + '</small>'
}
