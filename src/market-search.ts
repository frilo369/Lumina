import { usesListingText } from './listing-text'
import type { TradeCurrency } from './market-valuation'
import { analyzePriceCheck, sellerKey, type MarketRateSource, type TradeEstimateResult } from './price-check'
import type { TradeFetchMoreResult, TradePriceCheckResult } from './native'
import { parseItem } from './items'
import { TRADE_COMPLEXITY_LIMIT, applyToleranceToDraft, buildPriceCheckDraft, compilePriceCheckQuery, type PriceCheckDraft } from './trade-search'

type Search = (league: string, query: Record<string, unknown>, count: number, force: boolean) => Promise<TradePriceCheckResult>

// Coalesce only concurrent requests. The native cache owns expiry and rate limits.
const pending = new Map<string, Promise<TradePriceCheckResult>>()
function request(draft: PriceCheckDraft, search: Search, force: boolean) {
  const { payload } = compilePriceCheckQuery(draft)
  // An explicit refresh cannot reuse an in-flight request that may return a cache hit.
  // A background check can safely share a forced refresh for the same payload.
  const freshKey = JSON.stringify([draft.league, payload, true])
  const key = force ? freshKey : JSON.stringify([draft.league, payload, false])
  const existing = pending.get(freshKey) ?? pending.get(key)
  if (existing) return existing
  const result = search(draft.league, payload, 10, force)
    .then(response => {
      if (response.league !== draft.league.trim()) {
        throw new Error('Trade returned results for a different league. Search again to refresh the selected league.')
      }
      const seen = new Set<string>()
      const listings = response.listings.filter(row => {
        if (!row.id || seen.has(row.id)) return false
        seen.add(row.id)
        return true
      })
      const more_ids = [...new Set(response.more_ids)].filter(id => id && !seen.has(id))
      return listings.length === response.listings.length && more_ids.length === response.more_ids.length
        ? response : { ...response, listings, more_ids }
    }).finally(() => pending.delete(key))
  pending.set(key, result)
  return result
}

export function broadenComparison(draft: PriceCheckDraft): PriceCheckDraft | undefined {
  if (usesListingText(draft)) return
  if (draft.mode !== 'equipment' || draft.rarity !== 'Rare' || !draft.category ||
      draft.exactModifiers || draft.broadened || draft.tolerance !== 'fair' ||
      draft.stats.some(s => s.edited || (s.enabled && s.comparableSupported && s.matchMode === 'exact')) ||
      draft.properties.some(p => p.edited)) return
  // Clear results keeps the filter editor. Never mistake a cleared manual
  // search for the original automatic comparison.
  const original = buildPriceCheckDraft(parseItem(draft.itemKey), draft.league)
  if (JSON.stringify(compilePriceCheckQuery(original).payload) !== JSON.stringify(compilePriceCheckQuery(draft).payload)) return
  const weapon = draft.properties.some(p => p.enabled && ['dps', 'pdps', 'edps'].includes(p.key))
  const active = draft.stats.filter(s => s.enabled)
  const secondary = active.find(s => s.conditional && (weapon || (active.length > 2 && s !== active[0])))
    ?? (active.length >= 3 && active.at(-1)!.priority < 85 ? active.at(-1) : undefined)
  if (secondary) {
    return { ...draft, stats: draft.stats.map(s => s === secondary ? { ...s, enabled: false } : s),
      broadened: 'Broadened · omitted ' + secondary.rawText }
  }
  if (active.length < 2 && !weapon) return
  const wide = applyToleranceToDraft(draft, 'wide')
  // Keep the best affix fixed, or the DPS band on a weapon (widen DPS when no stats are active).
  const widenDps = weapon && active.length === 0
  const next = {
    ...draft,
    properties: widenDps
      ? draft.properties.map((p, i) => p.enabled && ['dps', 'pdps', 'edps'].includes(p.key) && !p.fixedBounds ? wide.properties[i] : p)
      : draft.properties,
    stats: wide.stats.map((s,i) =>
      s.enabled && (weapon || s.key !== active[0]?.key) && s.statCategory !== 'skill_level' &&
        s.statCategory !== 'discrete' ? s : draft.stats[i]),
    broadened: widenDps ? 'Broadened · wider DPS range' : 'Broadened · wider secondary rolls',
  }
  if (JSON.stringify(compilePriceCheckQuery(next).payload) !== JSON.stringify(compilePriceCheckQuery(draft).payload)) return next
}


type Page = TradeEstimateResult & { draft: PriceCheckDraft; excluded?: string[]; emptyBatchRetry?: boolean }
export type PairedResult = TradeEstimateResult & { alternate?: Page }
export type CheckedPage = PairedResult & Page

export const retainedTradeDetailsMessage = 'Trade returned no listing details for this refresh. Showing the previous results.'

/** Keep usable evidence only when an identical query lost every requested detail. */
export function retainsTradeDetails(previous: CheckedPage | null | undefined, next: TradePriceCheckResult, submitted: PriceCheckDraft) {
  return Boolean(previous?.listings.length && next.total > 0 && !next.listings.length &&
    (next.missing_details ?? 0) > 0 && !next.rate_limited_secs &&
    previous.league === next.league && previous.draft.league === submitted.league &&
    previous.draft.itemKey === submitted.itemKey &&
    JSON.stringify(previous.draft.listingFilters) === JSON.stringify(submitted.listingFilters) &&
    JSON.stringify(compilePriceCheckQuery(previous.draft).payload) === JSON.stringify(compilePriceCheckQuery(submitted).payload))
}

export const emptyTradeBatchMessage = 'Trade returned no listing details. Select Load more to retry this batch.'

/** Merge details for this submitted query without altering its existing sample. */
export function appendTradeListings(page: CheckedPage, batch: readonly string[], more: TradeFetchMoreResult): CheckedPage {
  const pending = new Set(page.more_ids)
  const requested = new Set(batch)
  if (batch.some(id => !pending.has(id)) || more.listings.some(row => !requested.has(row.id))) {
    throw new Error('Trade returned unexpected listing details. Try loading more again.')
  }
  if (requested.size && !more.listings.length && !page.emptyBatchRetry) {
    return { ...page, emptyBatchRetry: true, rate_limit: more.rate_limit }
  }
  const seen = new Set(page.listings.map(row => row.id))
  const added = more.listings.filter(row => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
  return {
    ...page,
    listings: [...page.listings, ...added],
    emptyBatchRetry: undefined,
    more_ids: page.more_ids.filter(id => !requested.has(id)),
    missing_details: (page.missing_details ?? 0) + requested.size - new Set(more.listings.map(row => row.id)).size,
    rate_limit: more.rate_limit,
  }
}

export function swapComparison(page: CheckedPage, excluded: string[] = []): CheckedPage {
  const { alternate, ...current } = page
  return alternate ? { ...alternate, alternate: { ...current, excluded } } : page
}

interface MarketContext {
  rates?: MarketRateSource | null
  currency?: TradeCurrency
}

// Compare observations before local exclusions or display-only filters. Separate
// sellers matter more than the number of IDs returned by the Trade search.
function evidence(result: TradePriceCheckResult, draft: PriceCheckDraft, context: MarketContext) {
  const analysis = analyzePriceCheck(result, draft, context.rates, context.currency, result.fetched_at)
  const sellers = new Set<string>()
  const recent = new Set<string>()
  for (const row of analysis.listings) {
    if (row.displayValue === undefined || row.isOutlier || row.repeatSeller || row.staleConversionExcluded) continue
    const account = sellerKey(row.raw)
    if (!account) continue
    sellers.add(account)
    if (!row.isStale && row.ageLabel !== '—') recent.add(account)
  }
  return { asks: analysis.sampleCount, sellers: sellers.size, recent: recent.size,
    staleRates: Boolean(analysis.conversionStale), older: Boolean(analysis.staleWarning) }
}

interface MarketOutcome {
  result: PairedResult
  submitted: PriceCheckDraft
  warning: string
}

function isTradeComplexityError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /query is too complex/i.test(msg)
}

function exactOriginFallbackDraft(draft: PriceCheckDraft): PriceCheckDraft | undefined {
  let changed = false
  const stats = draft.stats.map(stat => {
    if (stat.enabled && !stat.keepAnyOrigin && stat.matchMode === 'effect' && stat.exactIds.length > 0 && stat.ids.length > stat.exactIds.length) {
      changed = true
      return { ...stat, matchMode: 'exact' as const, ids: stat.exactIds }
    }
    return stat
  })
  if (!changed) return undefined
  const next = { ...draft, stats }
  return JSON.stringify(compilePriceCheckQuery(next).payload) !== JSON.stringify(compilePriceCheckQuery(draft).payload)
    ? next
    : undefined
}

const COMPLEXITY_LIMIT_ERROR =
  'PoE2 Trade rejected this search as too complex for unauthenticated checks. Uncheck one or more filters, or open PoE2 Trade in your browser while signed in.'

export async function searchMarket(draft: PriceCheckDraft, search: Search, force: boolean,
  canAdapt: () => boolean, context: MarketContext = {}): Promise<MarketOutcome> {
  if (draft.stats.some(s => s.enabled && s.keepAnyOrigin) &&
      compilePriceCheckQuery(draft).estimatedComplexity > TRADE_COMPLEXITY_LIMIT) {
    throw new Error('These Any origin filters do not fit in an in-app Trade search. Uncheck a filter or open the search in PoE2 Trade.')
  }
  let submittedDraft = draft
  let result: TradePriceCheckResult
  try {
    result = await request(submittedDraft, search, force)
  } catch (err) {
    if (!isTradeComplexityError(err)) throw err
    // Only the untouched initial comparison may adapt. A rejected explicit
    // refresh or a cancelled/edited request must not send a narrower query.
    if (force || usesListingText(draft) || !canAdapt()) throw new Error(COMPLEXITY_LIMIT_ERROR)
    const simplified = exactOriginFallbackDraft(submittedDraft)
    if (!simplified) throw new Error(COMPLEXITY_LIMIT_ERROR)
    try {
      result = await request(simplified, search, force)
      submittedDraft = simplified
    } catch (retryErr) {
      if (isTradeComplexityError(retryErr)) throw new Error(COMPLEXITY_LIMIT_ERROR)
      throw retryErr
    }
  }
  const narrowed = submittedDraft !== draft
  const initial = { result, submitted: submittedDraft, warning: narrowed
    ? 'Trade rejected the original filters. These results use the exact copied modifier origins.'
    : '' }
  // Missing details say nothing about the comparable market. Keep the exact
  // query and let a deliberate refresh or Load more gather the evidence.
  if (narrowed || force || (result.missing_details ?? 0) > 0) return initial
  if (result.more_ids.length || result.rate_limited_secs || result.rate_limit.cooldown_secs ||
      result.rate_limit.remaining < 2 || !canAdapt()) return initial
  const first = evidence(result, submittedDraft, context)
  if (first.asks >= 4 && first.sellers >= 3) return initial
  const broader = broadenComparison(submittedDraft)
  if (!broader) return initial
  try {
    const retry = await request(broader, search, false)
    const cooldown_secs = Math.max(retry.rate_limited_secs ?? 0, retry.rate_limit.cooldown_secs)
    const original = { ...result, rate_limit: { ...retry.rate_limit, cooldown_secs } }
    if (retry.rate_limited_secs || !canAdapt() || retry.league !== result.league || !retry.listings.length) {
      return { ...initial, result: original }
    }
    if ((retry.missing_details ?? 0) > 0) {
      return { ...initial, result: original, warning: 'Trade returned incomplete details for the wider search. Showing the original matches.' }
    }
    const next = evidence(retry, broader, context)
    const improved = next.asks > first.asks && next.sellers > first.sellers &&
      next.recent >= first.recent && (!first.asks || ((first.staleRates || !next.staleRates) &&
        (first.older || !next.older)))
    const narrowPage = { ...original, draft: submittedDraft }
    const widePage = { ...retry, draft: broader }
    return improved
      ? { result: { ...retry, alternate: narrowPage }, submitted: broader, warning: '' }
      : { ...initial, result: { ...original, alternate: widePage } }
  } catch {
    return { ...initial, warning: 'Could not widen this search. Showing the original matches.' }
  }
}
