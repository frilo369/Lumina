import { currencyNames, pairHistory } from './market'
import { view } from './state'
import { action, amount, dateHour, e, empty, icon, panelTitle, title } from './ui'
import { economyPanel } from './intelligence-view'

function optionsFor(league: string) {
  const rows = view.market?.markets.filter(row => row.league === league) ?? []
  return [...new Set(rows.flatMap(row => [row.from, row.to]))].filter(id => currencyNames[id]).sort((a, b) => currencyNames[a].localeCompare(currencyNames[b]))
}

export function choosePair() {
  const possible = optionsFor(view.league)
  if (!possible.includes(view.spend)) view.spend = possible[0] ?? ''
  if (!possible.includes(view.receive) || view.receive === view.spend) view.receive = possible.find(id => id !== view.spend) ?? view.spend
}

export function conversionResult() {
  const rate = pairHistory(view.market?.markets ?? [], view.league, view.spend, view.receive).at(-1)?.rate
  const quantity = view.quantity ? Number(view.quantity) : NaN
  if (rate === undefined) return '<span>Rate unavailable for this pair.</span>'
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(rate * quantity)) return '<span>Enter a valid amount.</span>'
  return '<strong>≈ ' + e(amount(rate * quantity)) + '</strong> <span>' + e(currencyNames[view.receive]) + '</span><small>Historical volume ratio</small>'
}

export function exchange() {
  const { market, league, spend, receive, marketBusy, marketError } = view
  const leagues = market ? [...new Set(market.markets.map(row => row.league))].sort() : []
  const rows = pairHistory(market?.markets ?? [], league, spend, receive)
  const latest = rows.at(-1)
  const maximum = Math.max(...rows.map(point => point.rate))
  const chart = rows.length ? '<div class="chart" aria-label="Hourly rate history">' + rows.map(row =>
    '<div><span class="chart-bar"><i style="height:' + Math.max(6, row.rate / maximum * 100) + '%"></i></span><small>' +
    e(new Date(row.hour * 1000).getUTCHours().toString().padStart(2, '0') + ':00') + '</small><b>' + e(amount(row.rate)) + '</b></div>').join('') + '</div>' : ''
  const options = (selected: string) => optionsFor(league).map(id => '<option value="' + e(id) + '"' + (id === selected ? ' selected' : '') + '>' + e(currencyNames[id]) + '</option>').join('')
  return title('Currency Exchange', 'Historical exchange activity from Grinding Gear Games.', action(marketBusy ? 'Loading snapshots…' : 'Refresh rates', 'market', 'refresh', true)) +
    (marketError || market?.warning ? '<p class="callout error" role="alert">' + e(marketError || market?.warning) + '</p>' : '') +
    (market?.saved ? '<p class="callout">Saved snapshots · Last fetched ' + e(dateHour(market.observed_at)) + '</p>' : '') +
    (market ? '<div class="two-cols equal"><section class="panel">' + panelTitle('market', 'Converter') +
      '<label class="field" for="league">League</label><select id="league">' +
      leagues.map(name => '<option' + (name === league ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select>' +
      '<div class="conversion-pair"><div><label class="field" for="spend">From</label><select id="spend">' + options(spend) + '</select></div>' +
      '<button class="icon-button" data-action="swap" aria-label="Swap currencies">' + icon('market') + '</button><div><label class="field" for="receive">To</label>' +
      '<select id="receive">' + options(receive) + '</select></div></div>' +
      '<label class="field" for="quantity">Amount</label><input id="quantity" type="number" min="0" step="any" value="' + e(view.quantity) + '">' +
      '<div class="market-estimate" id="market-estimate">' + conversionResult() + '</div></section>' +
      '<section class="panel">' + panelTitle('pulse', 'Completed hours') +
      (latest ? '<p class="muted">' + e(dateHour(latest.hour)) + ' · Exchange volume ' + e(amount(latest.spent)) + ' / ' + e(amount(latest.received)) + '</p>' + chart :
        empty('clock', 'No observations for this pair', 'Choose another pair or league. Only direct pairs with positive volume appear.')) +
      '<p class="fine">Rates use received volume divided by spent volume for each hour. ' + (market.missing_hours ? e(market.missing_hours) + ' of 6 requested hours were unavailable.' : 'Times shown in UTC.') + '</p></section></div>' :
      '<section class="panel">' + empty('market', 'Exchange snapshots', 'Load completed hours to compare a currency pair.', action(marketBusy ? 'Loading…' : 'Load exchange data', 'market', 'refresh', true)) + '</section>') +
    '<div class="actions controls">' + action('GGG data source', 'exchange-source', 'external') + '</div>' + economyPanel()
}
