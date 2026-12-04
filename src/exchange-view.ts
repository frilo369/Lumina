import { marketItemName, marketPairKey, pairHistory, parseMarketWatch, type MarketPair } from './market'
import { view } from './state'
import { action, amount, dateHour, e, empty, icon, panelTitle, title } from './ui'
import { economyPanel } from './intelligence-view'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { currencyDirectory, directory } from './currency-directory'

const watchKey = 'lumina.exchange-watch.v1'
export const exchangeWatch = parseMarketWatch(localStorage.getItem(watchKey))

function activePair(): MarketPair | undefined {
  const { league, spend: from, receive: to, market } = view
  const fromName = marketItemName(market, from)
  const toName = marketItemName(market, to)
  if (league && fromName && toName && from !== to) return { league, from, to, fromName, toName }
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
  localStorage.setItem(watchKey, JSON.stringify(exchangeWatch))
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
  return '<strong>≈ ' + e(amount(rate * quantity)) + '</strong> ' + currencyLabel(marketItemName(view.market, view.receive), true) + '<small>Historical volume ratio</small>'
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
  const maximum = Math.max(...rows.map(point => point.rate))
  const chart = rows.length ? '<div class="chart" aria-label="Hourly rate history">' + rows.map(row =>
    '<div><span class="chart-bar"><i style="height:' + Math.max(6, row.rate / maximum * 100) + '%"></i></span><small>' +
    e(new Date(row.hour * 1000).getUTCHours().toString().padStart(2, '0') + ':00') + '</small><b>' + e(amount(row.rate)) + '</b></div>').join('') + '</div>' : ''
  const targets = selectedCurrencyContent + optionsFor(league, spend).map(row => currencyOption(row.id, row.name, receive, '', true)).join('')
  return header +
    (market ? '<div class="two-cols equal"><section class="panel">' + panelTitle('market', 'Converter') +
      '<label class="field" for="league">League</label><select id="league">' +
      leagues.map(name => '<option' + (name === league ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select>' +
      '<label class="field" for="official-currency-search">Find a currency or traded item</label><input id="official-currency-search" type="search" value="' + e(view.exchangeQuery) +
      '" placeholder="Orb, essence, key, rune…"><p class="fine">' + optionsFor(league).length + ' items observed in this league</p>' +
      '<div class="conversion-pair"><div><label class="field" for="spend">From</label><select id="spend" class="currency-select">' + officialSpendOptions() + '</select></div>' +
      '<button class="icon-button" data-action="swap" aria-label="Swap currencies"' + (!view.spend || !view.receive ? ' disabled' : '') + '>' +
      icon('market') + '</button><div><label class="field" for="receive">To</label>' +
      '<select id="receive" class="currency-select"' + (!view.spend ? ' disabled' : '') + '>' + targets + '</select></div></div>' +
      '<label class="field" for="quantity">Amount</label><input id="quantity" type="number" min="0" step="any" value="' + e(view.quantity) + '">' +
      '<div class="market-estimate" id="market-estimate">' + conversionResult() + '</div></section>' +
      '<section class="panel">' + panelTitle('pulse', 'Completed hours') +
      (latest ? '<p class="muted">' + e(dateHour(latest.hour)) + ' · Exchange volume ' + e(amount(latest.spent)) + ' / ' + e(amount(latest.received)) + '</p>' + chart :
        empty('clock', 'No observations for this pair', 'Choose another pair or league. Only direct pairs with positive volume appear.')) +
      '<p class="fine">Rates use received volume divided by spent volume for each hour. ' + (market.missing_hours ? e(market.missing_hours) + ' of 6 requested hours were unavailable.' : 'Times shown in UTC.') + '</p></section></div>' :
      '<section class="panel">' + empty('market', 'Exchange snapshots', 'Load completed hours to compare a currency pair.', action(marketBusy ? 'Loading…' : 'Load exchange data', 'market', 'refresh', true)) + '</section>') +
    watchlist() + '<div class="actions controls">' + action('GGG data source', 'exchange-source', 'external') + '</div>' + economyPanel()
}
