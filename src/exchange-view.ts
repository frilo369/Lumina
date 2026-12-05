import { marketItemName, marketPairKey, pairHistory, parseMarketWatch, type MarketPair } from './market'
import { view, state } from './state'
import { action, amount, dateHour, e, empty, icon, panelTitle, referenceAction, title } from './ui'
import { economyPanel } from './intelligence-view'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { currencyDirectory, directory } from './currency-directory'
import { intel, isCategory, preferences, type EconomySnapshot } from './intelligence'
import { snapshotTime } from './item-insight-lines'
import {
  TRADE_CURRENCIES,
  evaluateBulkBag,
  formatTriRate,
  lookupCurrencyValuation,
  marketMovers,
  searchAllMarketItems,
  sparklineSvg,
  type BulkBagItem,
  type TradeCurrency,
} from './market-valuation'
import { ninjaReference, poe2dbCatalogReference } from './references'

const watchKey = 'lumina.exchange-watch.v1'
export const exchangeQuantityPresets = ['1', '10', '50', '100'] as const
export const economyLookupQtyPresets = ['1', '5', '10', '20'] as const
export const economyLookup = { query: '', selected: 'Divine Orb', quantity: '1' }
export const bulkBag: BulkBagItem[] = []

export function addBulkBagItem(name: string, quantity = 1) {
  const clean = name.trim()
  if (!clean) return
  const qty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1
  const existing = bulkBag.find(item => item.name.toLowerCase() === clean.toLowerCase())
  if (existing) existing.quantity = Math.min(999999, Number((existing.quantity + qty).toFixed(4)))
  else {
    if (bulkBag.length >= 30) throw new Error('The bulk bag holds up to 30 item lines.')
    bulkBag.push({ name: clean, quantity: qty })
  }
}

export function removeBulkBagItem(index: number) {
  if (bulkBag[index]) bulkBag.splice(index, 1)
}

export function clearBulkBag() {
  bulkBag.length = 0
}

export function bulkBagSummaryText() {
  const summary = evaluateBulkBag(bulkBag, view.market, activeEconomySnapshots(), activeEconomyLeague())
  const primary = preferences.defaultCurrency
  return [
    'Lumina Bulk Loot Valuation' + (summary.league ? ' (' + summary.league + ')' : ''),
    ...summary.rows.map(row => '- ' + row.quantity + ' × ' + row.name + ' = ' +
      formatTriRate(row.valuation.rates[primary], row.quantity) + ' ' + primary),
    'Total: ' + TRADE_CURRENCIES.map(tc => formatTriRate(summary.totals[tc], 1) + ' ' + currencyShortLabel[tc]).join(' · '),
  ].join('\n')
}

const currencyShortLabel: Record<TradeCurrency, string> = {
  'Exalted Orb': 'Exalted',
  'Chaos Orb': 'Chaos',
  'Divine Orb': 'Divine',
}

export function activeEconomySnapshots(): EconomySnapshot[] {
  const byKey = new Map<string, EconomySnapshot>()
  for (const snap of [...intel.overlaySnapshots, ...(intel.economy ? [intel.economy] : [])]) {
    const key = snap.league + '\0' + snap.category
    const existing = byKey.get(key)
    if (!existing || snap.observed_at >= existing.observed_at) byKey.set(key, snap)
  }
  return [...byKey.values()]
}

export function activeEconomyLeague(): string {
  return view.league || preferences.league || intel.economy?.league || intel.overlaySnapshots[0]?.league || ''
}

function lookupMultiplier(): number {
  const numeric = Number(economyLookup.quantity)
  return economyLookup.quantity.trim() && Number.isFinite(numeric) && numeric > 0 ? numeric : 1
}

function changeBadge(changePct: number | undefined): string {
  if (changePct === undefined || !Number.isFinite(changePct)) return ''
  const cls = changePct > 0.05 ? 'is-good' : changePct < -0.05 ? 'is-danger' : 'is-muted'
  const sign = changePct > 0 ? '+' : ''
  return '<span class="pill ' + cls + '">' + e(sign + changePct.toFixed(1) + '%') + '</span>'
}

export function economyLookupResults(): string {
  const snapshots = activeEconomySnapshots()
  const league = activeEconomyLeague()
  const results = searchAllMarketItems(economyLookup.query, view.market, snapshots, league, 12)
  if (!results.length) {
    return '<p class="fine">No matching items found. Try another currency, fragment, omen, essence, soul core, or unique.</p>'
  }
  const activeCurrency = preferences.defaultCurrency
  const short = currencyShortLabel[activeCurrency]
  return '<div class="quick-chips economy-lookup-list" role="listbox" aria-label="Matching economy items">' +
    results.map(item => {
      const selected = item.name.toLowerCase() === economyLookup.selected.toLowerCase()
      const rate = item.valuation.rates[activeCurrency]
      const priceHint = rate !== undefined ? ' · ' + formatTriRate(rate) + ' ' + short : ''
      return '<button type="button" class="chip' + (selected ? ' active' : '') + '" role="option" aria-selected="' + selected +
        '" data-action="economy-lookup-pick:' + encodeURIComponent(item.name) + '">' +
        currencyLabel(item.name, true) +
        (priceHint ? '<small class="muted">' + e(priceHint) + '</small>' : '') +
        '</button>'
    }).join('') + '</div>'
}

export function economyLookupCard(): string {
  const snapshots = activeEconomySnapshots()
  const league = activeEconomyLeague()
  const targetName = economyLookup.selected.trim() ||
    searchAllMarketItems(economyLookup.query, view.market, snapshots, league, 1)[0]?.name || 'Divine Orb'
  const valuation = lookupCurrencyValuation(targetName, view.market, snapshots, league)
  const qty = lookupMultiplier()
  const showStack = qty !== 1
  const spark = sparklineSvg(valuation.trend, 120, 30)
  const sourceLabel = valuation.source === 'exchange' ? 'GGG Exchange'
    : valuation.source === 'poe.ninja' ? 'poe.ninja' : 'Offline catalog'
  const timeLabel = valuation.observedAt ? snapshotTime(valuation.observedAt) : ''
  const ninjaCat = valuation.ninjaCategory && isCategory(valuation.ninjaCategory) ? valuation.ninjaCategory : undefined
  const ninjaLink = ninjaReference(
    valuation.league || league,
    ninjaCat,
    valuation.detailsId ? { details_id: valuation.detailsId } : undefined,
  )
  const poe2dbUrl = poe2dbCatalogReference({
    id: '',
    kind: valuation.category.startsWith('Unique') ? 'unique' : 'currency',
    name: valuation.name,
    category: valuation.category,
    facts: [],
  })

  const rateCards = TRADE_CURRENCIES.map(tc => {
    const rate = valuation.rates[tc]
    const isPrimary = tc === preferences.defaultCurrency
    const totalText = formatTriRate(rate, qty)
    const unitText = showStack && rate !== undefined ? '1× = ' + formatTriRate(rate, 1) : (rate === undefined ? 'No observed pair' : '1× unit value')
    return '<div class="callout tri-rate-tile' + (isPrimary ? ' is-primary' : '') + '" data-currency="' + e(tc) + '">' +
      '<div class="pill-row"><span>' + currencyLabel(tc, true) + '</span>' +
      (isPrimary ? '<span class="pill is-accent">Default</span>' : '') + '</div>' +
      '<strong class="tri-rate-value">' + e(totalText) + '</strong>' +
      '<small class="muted">' + e(unitText) + '</small></div>'
  }).join('')

  const metaPills = [
    '<span class="pill is-muted">' + e(valuation.category) + '</span>',
    '<span class="pill ' + (valuation.source === 'none' ? 'is-muted' : 'is-accent') + '">' + e(sourceLabel) + '</span>',
    valuation.league ? '<span class="pill is-muted">' + e(valuation.league) + '</span>' : '',
    valuation.stale ? '<span class="pill is-warn">Stale</span>' : '',
    changeBadge(valuation.changePct),
  ].filter(Boolean).join('')

  const metaDetails = [
    timeLabel ? 'Observed ' + timeLabel : '',
    valuation.volume != null ? 'Volume ' + amount(valuation.volume) : '',
    valuation.listings != null ? 'Listings ' + amount(valuation.listings) : '',
  ].filter(Boolean).join(' · ')

  const noDataNote = valuation.source === 'none'
    ? '<p class="fine">No cached market observation for ' + e(valuation.name) +
      (league ? ' in ' + e(league) : '') + '. Refresh Exchange rates or load poe.ninja estimates below.</p>'
    : ''

  const isPinned = preferences.pinnedCurrencies.some(entry => entry.toLowerCase() === valuation.name.toLowerCase())
  return '<article class="tri-currency-card">' +
    '<div class="tri-card-head"><div><h3>' + currencyLabel(valuation.name, true) + '</h3>' +
    '<div class="pill-row">' + metaPills + '</div></div>' +
    (spark ? '<div class="tri-trend-box" aria-label="Recent price trend">' + spark + '</div>' : '') + '</div>' +
    '<div class="metric-grid tri-rates-grid">' + rateCards + '</div>' +
    '<div class="actions controls tri-stack-bar">' +
    '<label class="toggle-field" for="economy-lookup-qty"><span class="muted">Stack</span>' +
    '<input id="economy-lookup-qty" type="number" min="1" step="any" value="' + e(economyLookup.quantity) + '"></label>' +
    '<div class="quick-chips" role="group" aria-label="Quick stack multipliers">' +
    economyLookupQtyPresets.map(n => {
      const active = economyLookup.quantity.trim() === n
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="economy-lookup-qty:' + n + '" aria-pressed="' + active + '">' + n + '×</button>'
    }).join('') + '</div></div>' +
    (metaDetails ? '<p class="fine">' + e(metaDetails) + '</p>' : '') +
    noDataNote +
    '<div class="actions controls">' +
    action('Add to bulk bag', 'bulk-bag-add', 'plus', true) +
    '<button type="button" class="button" data-action="economy-pin-currency:' + e(encodeURIComponent(valuation.name)) + '" aria-pressed="' + isPinned + '">' +
    icon('pin', 15) + (isPinned ? 'Pinned to overlay' : 'Pin to overlay') + '</button>' +
    action('Plan craft', 'craft-for:' + encodeURIComponent(valuation.name), 'flask') +
    (valuation.exchangeId ? action('Open in converter', 'exchange-find:' + encodeURIComponent(valuation.name), 'market') : '') +
    referenceAction('Open on poe.ninja', ninjaLink.url) +
    referenceAction('Open PoE2DB', poe2dbUrl) +
    '</div></article>'
}

export function economyMovers(): string {
  const snapshots = activeEconomySnapshots()
  const league = activeEconomyLeague()
  const { gainers, decliners } = marketMovers(view.market, snapshots, league, 3)
  if (!gainers.length && !decliners.length) return ''
  const activeCurrency = preferences.defaultCurrency
  const short = currencyShortLabel[activeCurrency]
  const chip = (row: (typeof gainers)[number]) => {
    const rate = row.valuation.rates[activeCurrency]
    const pct = row.valuation.changePct ?? 0
    const tone = pct > 0 ? 'is-good' : 'is-danger'
    return '<button type="button" class="chip" data-action="economy-lookup-pick:' + encodeURIComponent(row.name) + '">' +
      currencyLabel(row.name, true) +
      (rate !== undefined ? '<small class="muted"> · ' + e(formatTriRate(rate)) + ' ' + e(short) + '</small>' : '') +
      ' <span class="pill ' + tone + ' is-compact">' + e((pct > 0 ? '+' : '') + pct.toFixed(1) + '%') + '</span></button>'
  }
  return '<div class="tool-divider" id="economy-movers">' +
    (gainers.length ? '<div class="quick-chips" role="group" aria-label="Top rising items"><span>Rising · ' + e(league) + '</span>' + gainers.map(chip).join('') + '</div>' : '') +
    (decliners.length ? '<div class="quick-chips mt" role="group" aria-label="Top declining items"><span>Dipping · ' + e(league) + '</span>' + decliners.map(chip).join('') + '</div>' : '') +
    '</div>'
}

export function economyPinnedBar(): string {
  if (!preferences.pinnedCurrencies.length) return ''
  const snapshots = activeEconomySnapshots()
  const league = activeEconomyLeague()
  const activeCurrency = preferences.defaultCurrency
  const short = currencyShortLabel[activeCurrency]
  return '<div class="quick-chips mt" id="economy-pinned-bar" role="group" aria-label="Pinned currencies"><span>Pinned</span>' +
    preferences.pinnedCurrencies.map(name => {
      const val = lookupCurrencyValuation(name, view.market, snapshots, league)
      const rate = val.rates[activeCurrency]
      const selected = name.toLowerCase() === economyLookup.selected.toLowerCase()
      return '<button type="button" class="chip' + (selected ? ' active' : '') + '" data-action="economy-lookup-pick:' + encodeURIComponent(name) + '">' +
        currencyLabel(name, true) +
        (rate !== undefined ? '<small class="muted"> · ' + e(formatTriRate(rate)) + ' ' + e(short) + '</small>' : '') + '</button>'
    }).join('') + '</div>'
}

export function bulkBagPanel(): string {
  if (!bulkBag.length) return ''
  const summary = evaluateBulkBag(bulkBag, view.market, activeEconomySnapshots(), activeEconomyLeague())
  const hasSession = Boolean(state.session && !state.session.finishedAt)
  const primary = preferences.defaultCurrency
  const primaryTotal = summary.totals[primary]
  const canLog = hasSession && primaryTotal !== undefined && Number.isFinite(primaryTotal) && primaryTotal > 0
  const totalTiles = TRADE_CURRENCIES.map(tc => {
    const isPrimary = tc === primary
    const missing = summary.missingByCurrency[tc]
    return '<div class="callout tri-rate-tile' + (isPrimary ? ' is-primary' : '') + '">' +
      '<div class="pill-row"><span>' + currencyLabel(tc, true) + '</span>' + (isPrimary ? '<span class="pill is-accent">Default</span>' : '') + '</div>' +
      '<strong class="tri-rate-value">' + e(formatTriRate(summary.totals[tc], 1)) + '</strong>' +
      '<small class="muted">' + e(missing ? missing + ' line' + (missing === 1 ? '' : 's') + ' unpriced' : 'All ' + summary.rows.length + ' lines priced') + '</small></div>'
  }).join('')
  return '<section class="panel mb" id="bulk-bag-panel">' +
    panelTitle('coins', 'Bulk loot & stash bag · ' + summary.rows.length + (summary.rows.length === 1 ? ' line' : ' lines'),
      '<div class="actions">' + action('Copy breakdown', 'bulk-bag-copy', 'copy') +
      (canLog ? action('Log total to session', 'bulk-bag-log', 'plus', true) : '') +
      action('Clear bag', 'bulk-bag-clear', 'close') + '</div>') +
    '<div class="metric-grid tri-rates-grid">' + totalTiles + '</div>' +
    '<div class="stat-list timeline mt">' + summary.rows.map((row, index) => {
      const rate = row.valuation.rates[primary]
      return '<div class="timeline-row"><span>' + e(row.quantity + ' × ') + currencyLabel(row.name, true) + '</span>' +
        '<small>' + e(rate !== undefined ? '≈ ' + formatTriRate(rate, row.quantity) + ' ' + currencyShortLabel[primary] : 'Unpriced') + '</small>' +
        '<button type="button" class="icon-button" aria-label="' + e('Remove ' + row.name) + '" data-action="bulk-bag-remove:' + index + '">' + icon('close', 13) + '</button></div>'
    }).join('') + '</div></section>'
}

export function economyUnifiedPanel(): string {
  return '<section class="panel mb" id="economy-unified-panel">' +
    panelTitle('search', 'Unified Economy Lookup') +
    '<div class="economy-lookup-bar">' +
    '<div class="search-field">' + icon('search', 16) +
    '<input id="economy-lookup-query" type="search" value="' + e(economyLookup.query) +
    '" placeholder="Search any currency, fragment, omen, essence, soul core, or unique…" aria-label="Search economy items"></div>' +
    '<div class="quick-chips" role="group" aria-label="Default trade currency"><span>Default currency</span>' +
    TRADE_CURRENCIES.map(tc => {
      const active = preferences.defaultCurrency === tc
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="default-currency:' + e(tc) + '" aria-pressed="' + active + '">' +
        e(currencyShortLabel[tc]) + '</button>'
    }).join('') + '</div></div>' +
    economyPinnedBar() +
    '<div id="economy-lookup-results">' + economyLookupResults() + '</div>' +
    '<div id="economy-lookup-card" class="mt" aria-live="polite">' + economyLookupCard() + '</div>' +
    economyMovers() +
    '</section>'
}
function readWatch() {
  try { return parseMarketWatch(localStorage.getItem(watchKey)) } catch { return [] }
}
export const exchangeWatch = readWatch()

function activePair(): MarketPair | undefined {
  const { league, spend: from, receive: to, market } = view
  const fromName = marketItemName(market, from)
  const toName = marketItemName(market, to)
  if (league && fromName && toName && from !== to) return { league, from, to, fromName, toName }
}

export function replaceExchangeWatch(next: MarketPair[]) {
  exchangeWatch.splice(0, exchangeWatch.length, ...next)
  try {
    localStorage.setItem(watchKey, JSON.stringify(exchangeWatch))
  } catch {
    throw new Error('Windows could not save the Exchange watchlist.')
  }
}

export function updateExchangeWatch(index?: number) {
  if (index !== undefined) {
    if (!exchangeWatch[index]) return
    exchangeWatch.splice(index, 1)
  } else {
    const pair = activePair()
    if (!pair || exchangeWatch.some(row => marketPairKey(row) === marketPairKey(pair))) return
    if (exchangeWatch.length >= 20) throw new Error('The Exchange watchlist can hold up to 20 pairs.')
    exchangeWatch.push(pair)
  }
  try {
    localStorage.setItem(watchKey, JSON.stringify(exchangeWatch))
  } catch {
    throw new Error('Windows could not save the Exchange watchlist.')
  }
}

function watchlist() {
  const current = activePair()
  if (!current && !exchangeWatch.length) return ''
  return '<section class="panel mt">' + panelTitle('pin', 'Exchange watchlist') +
    (exchangeWatch.length ? '<div class="watch-list">' + exchangeWatch.map((pair, index) => {
      const rows = pairHistory(view.market?.markets ?? [], pair.league, pair.from, pair.to)
      const latest = rows.at(-1)
      return '<article><div><strong>' + currencyLabel(pair.fromName, true) + ' → ' + currencyLabel(pair.toName, true) +
        '</strong><small>' + e(pair.league) + ' · ' + (latest ? amount(latest.rate) + ' per unit · ' + e(dateHour(latest.hour)) : 'No cached observation') +
        '</small></div><div class="actions">' + (latest ? action('View pair', 'exchange-watch-open:' + index, 'arrow') : '') +
        '<button type="button" class="icon-button" aria-label="' + e('Remove ' + pair.fromName + ' to ' + pair.toName) +
        '" data-action="exchange-watch-remove:' + index + '">' + icon('close', 16) + '</button></div></article>'
    }).join('') + '</div>' : '<p class="muted">Save pairs you check regularly. Each pair keeps the league it was saved in.</p>') +
    (current && !exchangeWatch.some(row => marketPairKey(row) === marketPairKey(current)) ?
      '<div class="actions controls">' + action('Watch current pair', 'exchange-watch-add', 'pin') + '</div>' : '') + '</section>'
}

function optionsFor(league: string, pairedWith?: string) {
  const rows = view.market?.markets.filter(row => row.league === league) ?? []
  const ids = pairedWith ? rows.flatMap(row => row.from === pairedWith ? [row.to] : row.to === pairedWith ? [row.from] : []) :
    rows.flatMap(row => [row.from, row.to])
  return [...new Set(ids)].flatMap(id => {
    const name = marketItemName(view.market, id)
    return name ? [{ id, name }] : []
  }).sort((a, b) => a.name.localeCompare(b.name))
}

export function choosePair() {
  const possible = optionsFor(view.league)
  if (!possible.some(row => row.id === view.spend)) view.spend = possible[0]?.id ?? ''
  const targets = optionsFor(view.league, view.spend)
  if (!targets.some(row => row.id === view.receive)) view.receive = targets.find(row => row.id === 'CurrencyModValues')?.id ?? targets[0]?.id ?? ''
}

export function officialSpendOptions() {
  const tokens = view.exchangeQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const items = optionsFor(view.league)
  const shown = items.filter(row => row.id === view.spend || tokens.every(token => row.name.toLowerCase().includes(token)))
  return selectedCurrencyContent + (!view.spend ? '<option value="" selected disabled>Choose an observed item</option>' : '') +
    shown.map(row => currencyOption(row.id, row.name, view.spend, '', true)).join('')
}

export function conversionResult() {
  if (!view.spend) return '<span>' + (view.exchangeTarget ? 'No Exchange observation for ' + e(view.exchangeTarget) +
    ' in ' + e(view.league) + '.' : 'Choose an item observed in this league.') + '</span>'
  const rate = pairHistory(view.market?.markets ?? [], view.league, view.spend, view.receive).at(-1)?.rate
  const quantity = view.quantity ? Number(view.quantity) : NaN
  if (rate === undefined) return '<span>Rate unavailable for this pair.</span>'
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(rate * quantity)) return '<span>Enter a valid amount.</span>'
  const fromName = marketItemName(view.market, view.spend)
  const toName = marketItemName(view.market, view.receive)
  const inverse = rate > 0 ? 1 / rate : undefined
  return '<strong>≈ ' + e(amount(rate * quantity)) + '</strong> ' + currencyLabel(toName, true) +
    '<small>Historical volume ratio' +
    (inverse && Number.isFinite(inverse) ? ' · 1 ' + e(toName) + ' ≈ ' + e(amount(inverse)) + ' ' + e(fromName) : '') +
    '</small>'
}

export function exchange() {
  const { market, league, spend, receive, marketBusy, marketError } = view
  const header = title('Currency Exchange', 'Historical exchange activity from Grinding Gear Games.', action(marketBusy ? 'Loading snapshots…' : 'Refresh rates', 'market', 'refresh', true)) +
    '<div class="actions controls exchange-tabs">' + ['rates', 'directory'].map((tab, index) =>
      '<button type="button" class="button" data-action="exchange-tab:' + tab + '" aria-pressed="' + (directory.open === Boolean(index)) + '">' +
      (index ? 'Currency directory' : 'Exchange rates') + '</button>').join('') + '</div>' +
    (marketError || market?.warning ? '<p class="callout error" role="alert">' + e(marketError || market?.warning) + '</p>' : '') +
    (market?.saved ? '<p class="callout">Saved snapshots · Last fetched ' + e(dateHour(market.observed_at)) + '</p>' : '')
  if (directory.open) return header + currencyDirectory()
  const leagues = market ? [...new Set(market.markets.map(row => row.league))].sort() : []
  const rows = pairHistory(market?.markets ?? [], league, spend, receive)
  const latest = rows.at(-1)
  const first = rows[0]
  const pctChange = rows.length >= 2 && first && latest && first.rate > 0
    ? ((latest.rate - first.rate) / first.rate) * 100
    : undefined
  const trendNote = pctChange !== undefined && Number.isFinite(pctChange)
    ? ' · ' + (pctChange > 0 ? '+' : '') + pctChange.toFixed(1) + '% over ' + rows.length + 'h'
    : ''
  const maximum = Math.max(...rows.map(point => point.rate))
  const chart = rows.length ? '<div class="chart" aria-label="Hourly rate history">' + rows.map(row =>
    '<div><span class="chart-bar"><i style="height:' + Math.max(6, row.rate / maximum * 100) + '%"></i></span><small>' +
    e(new Date(row.hour * 1000).getUTCHours().toString().padStart(2, '0') + ':00') + '</small><b>' + e(amount(row.rate)) + '</b></div>').join('') + '</div>' : ''
  const targets = selectedCurrencyContent + optionsFor(league, spend).map(row => currencyOption(row.id, row.name, receive, '', true)).join('')
  return header + economyUnifiedPanel() + bulkBagPanel() +
    (market ? '<div class="two-cols equal mt"><section class="panel">' + panelTitle('market', 'Converter') +
      '<label class="field" for="league">League</label><select id="league">' +
      leagues.map(name => '<option' + (name === league ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select>' +
      '<label class="field" for="official-currency-search">Find a currency or traded item</label><input id="official-currency-search" type="search" value="' + e(view.exchangeQuery) +
      '" placeholder="Orb, essence, key, rune…"><p class="fine">' + optionsFor(league).length + ' items observed in this league</p>' +
      '<div class="conversion-pair"><div><label class="field" for="spend">From</label><select id="spend" class="currency-select">' + officialSpendOptions() + '</select></div>' +
      '<button class="icon-button" data-action="swap" aria-label="Swap currencies"' + (!view.spend || !view.receive ? ' disabled' : '') + '>' +
      icon('market') + '</button><div><label class="field" for="receive">To</label>' +
      '<select id="receive" class="currency-select"' + (!view.spend ? ' disabled' : '') + '>' + targets + '</select></div></div>' +
      '<label class="field" for="quantity">Amount</label><input id="quantity" type="number" min="0" step="any" value="' + e(view.quantity) + '">' +
      '<div class="quick-chips mt" role="group" aria-label="Quick stack amounts">' +
      exchangeQuantityPresets.map(n => {
        const active = view.quantity.trim() === n
        return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="exchange-qty:' + n + '" aria-pressed="' + active + '">' + n + '</button>'
      }).join('') + '</div>' +
      '<div class="market-estimate" id="market-estimate">' + conversionResult() + '</div></section>' +
      '<section class="panel">' + panelTitle('pulse', 'Completed hours') +
      (latest ? '<p class="muted">' + e(dateHour(latest.hour)) + ' · Exchange volume ' + e(amount(latest.spent)) + ' / ' + e(amount(latest.received)) + e(trendNote) + '</p>' + chart :
        empty('clock', 'No observations for this pair', 'Choose another pair or league. Only direct pairs with positive volume appear.')) +
      '<p class="fine">Rates use received volume divided by spent volume for each hour. ' + (market.missing_hours ? e(market.missing_hours) + ' of 6 requested hours were unavailable.' : 'Times shown in UTC.') + '</p></section></div>' :
      '<section class="panel">' + empty('market', 'Exchange snapshots', 'Load completed hours to compare a currency pair.', action(marketBusy ? 'Loading…' : 'Load exchange data', 'market', 'refresh', true)) + '</section>') +
    watchlist() + '<div class="actions controls">' + action('GGG data source', 'exchange-source', 'external') + '</div>' + economyPanel()
}
