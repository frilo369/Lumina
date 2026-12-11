import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildGraphicsSeries, createExchangeGraphics, exchangeGraphicsTab, graphicsPickerRows, graphicsTopMovers,
  moveGraphicsHover, renderGraphicsChartSvg, selectGraphicsSeries,
} from '../src/exchange-graphics'
import { bulkBag, bulkBagPanel, economyLookupCard, exchange } from '../src/exchange-view'
import { directory } from '../src/currency-directory'
import { preferences, type EconomySnapshot } from '../src/intelligence'
import type { MarketHistory, MarketRow } from '../src/market'
import { TRADE_CURRENCIES } from '../src/market-valuation'
import { view } from '../src/state'
import { amount, dateHour, e } from '../src/ui'

const second = 1000
const hour = 3600 * second
const day = 24 * hour
const now = Date.UTC(2026, 11, 8, 12)
const league = 'Test league'

const snapshots: EconomySnapshot[] = [{
  league, category: 'Currency', primary: 'exalted', primary_name: 'Exalted Orb', observed_at: now, valid_until: now + hour,
  quotes: [
    { id: 'divine', name: 'Divine Orb', price: 120, trend: [0, 10, 30, 15, 0, 25, 40, 50] },
    { id: 'chaos', name: 'Chaos Orb', price: 2, trend: [0, -10, -30, -20, -30, -40, -50, -50] },
  ],
}]

function row(hoursAgo: number, from: string, to: string, spent: number, received: number, rowLeague = league): MarketRow {
  return { hour: (now - hoursAgo * hour) / second, from, to, from_volume: spent, to_volume: received, league: rowLeague }
}

function market(...markets: MarketRow[]): MarketHistory {
  return {
    markets, names: { divine: 'Divine Orb', exalted: 'Exalted Orb', chaos: 'Chaos Orb', annul: 'Orb of Annulment' },
    missing_hours: 0, observed_at: now / second, saved: true, warning: null,
  }
}

test('Completed Hours bars show compact rates and keep the full hour and rate in their titles', () => {
  const { market: originalMarket, league: originalLeague, spend, receive, exchangeTab } = view
  const originalDirectory = directory.open
  const rates = [137_709, 144_239, 7_514]
  const compactRates = [137.7, 144.2, 7.51]
  const rows = Array.from({ length: 24 }, (_, index) => row(23 - index, 'divine', 'exalted', 1000, rates[index % rates.length]))
  try {
    directory.open = false
    Object.assign(view, { market: market(...rows), league, spend: 'divine', receive: 'exalted', exchangeTab: 'official' })
    const bars = [...exchange().matchAll(/<div title="([^"]+)"><span class="chart-bar"><i [^>]+><\/i><\/span><small>(\d{2}:00)<\/small><b>([^<]+)<\/b><\/div>/g)]
    assert.equal(bars.length, rows.length)
    for (const [index, [, title, label, rate]] of bars.entries()) {
      const { hour, to_volume, from_volume } = rows[index]
      assert.equal(title, e(dateHour(hour) + ' · ' + amount(to_volume / from_volume)))
      assert.equal(label, new Date(hour * second).toISOString().slice(11, 16))
      assert.equal(rate, compactRates[index % compactRates.length].toLocaleString())
    }
  } finally {
    Object.assign(view, { market: originalMarket, league: originalLeague, spend, receive, exchangeTab })
    directory.open = originalDirectory
  }
})

test('Graphics toolbar and presets opt out of semantic term coloring', () => {
  const html = exchangeGraphicsTab(createExchangeGraphics('Exalted Orb'), undefined, snapshots, league)
  assert.match(html, /<div class="panel gfx-toolbar" data-no-poe-terms>/)
  assert.match(html, /<div class="gfx-presets" data-no-poe-terms>/)
})

test('the right-panel and bulk currency tiles are real default-currency buttons, and Live Prices can open Graphics', () => {
  const originalCurrency = preferences.defaultCurrency
  const originalBag = [...bulkBag]
  const originalTab = view.exchangeTab
  const originalDirectory = directory.open
  try {
    preferences.defaultCurrency = 'Chaos Orb'
    bulkBag.push({ name: 'Divine Orb', quantity: 1 })
    for (const html of [economyLookupCard(), bulkBagPanel()]) {
      const buttons = html.match(/<button type="button" class="callout tri-rate-tile[^>]*>/g) ?? []
      assert.equal(buttons.length, 3)
      TRADE_CURRENCIES.forEach((currency, index) => {
        assert.ok(buttons[index].includes('data-action="default-currency:' + currency + '"'))
        assert.ok(buttons[index].includes('aria-pressed="' + (currency === 'Chaos Orb') + '"'))
        assert.ok(buttons[index].includes('title="Set ' + currency + ' as default currency"'))
      })
      assert.match(html, /class="tri-set-hint"[^>]*>Set default</)
      assert.match(html, /class="pill is-accent">Default</)
    }
    assert.match(economyLookupCard(), /data-action="exchange-open-chart:[^"]+"[^>]*>.*View chart/)
    directory.open = false
    view.exchangeTab = 'graphics'
    const html = exchange()
    assert.match(html, /<button[^>]*role="tab" id="exchange-tab-graphics"[^>]*data-action="exchange-tab:graphics" aria-selected="true"/)
    assert.ok(html.indexOf('id="exchange-tab-rates"') < html.indexOf('id="exchange-tab-graphics"'))
    assert.match(html, /role="tabpanel" aria-labelledby="exchange-tab-graphics"/)
  } finally {
    view.exchangeTab = originalTab
    directory.open = originalDirectory
    preferences.defaultCurrency = originalCurrency
    bulkBag.splice(0, bulkBag.length, ...originalBag)
  }
})

test('poe.ninja history retains saved timestamps, converts to the quote currency, and indexes each selected period', () => {
  const settings = createExchangeGraphics('Chaos Orb')
  settings.series = ['Divine Orb', 'Exalted Orb']
  settings.source = 'ninja'
  for (const [windowDays, count] of [[1, 2], [3, 4], [7, 8]] as const) {
    settings.windowDays = windowDays
    const [divine, exalted] = buildGraphicsSeries(settings, undefined, snapshots, league)
    assert.equal(divine.sourceKind, 'poe.ninja')
    assert.equal(divine.points.length, count)
    assert.equal(divine.points[0].t, now - windowDays * day)
    assert.equal(divine.points[0].pctChange, 0)
    assert.equal(divine.points.at(-1)?.t, now)
    assert.equal(divine.stats?.current, 60)
    assert.match(divine.provenance, /trend estimate.*Matched Exalted Orb trends/)
    assert.equal(exalted.sourceKind, 'poe.ninja')
    assert.equal(exalted.stats?.current, 0.5)
    assert.match(divine.points[0].label, /^≈ .* UTC$/)
  }
  const [divine] = buildGraphicsSeries(settings, undefined, snapshots, league)
  assert.equal(divine.stats?.start, 20)
  assert.equal(divine.stats?.changePct, 200)
  const noQuoteTrend = [{ ...snapshots[0], quotes: [snapshots[0].quotes[0], { ...snapshots[0].quotes[1], trend: [] }] }]
  assert.equal(buildGraphicsSeries(settings, undefined, noQuoteTrend, league)[0].sourceKind, 'none')
})

test('each scale draws real multi-currency SVG paths and toggles grid, area, average and markers', () => {
  const settings = createExchangeGraphics('Exalted Orb')
  settings.series = ['Divine Orb', 'Chaos Orb']
  settings.showAverage = true
  const series = buildGraphicsSeries(settings, undefined, snapshots, league)
  assert.deepEqual(series.map(row => row.stats?.current), [120, 2])
  assert.equal(series[0].stats?.start, 80)
  assert.equal(series[0].stats?.low, 80)
  assert.equal(series[0].stats?.high, 120)
  assert.equal(series[0].stats?.changePct, 50)
  assert.equal(series[0].stats?.spreadPct, 50)
  for (const scale of ['value', 'percent', 'log'] as const) {
    settings.scale = scale
    const html = exchangeGraphicsTab(settings, undefined, snapshots, league)
    assert.match(html, /viewBox="0 0 920 380"/)
    assert.match(html, /data-chart-points="[^"]*Divine Orb[^"]*Chaos Orb/)
    assert.match(html, /poe\.ninja estimates · 16 samples/)
    assert.match(html, /class="gfx-curve"[^>]*d="M[^"]+C/)
    for (const feature of ['gridline', 'area', 'average', 'point']) assert.match(html, new RegExp('class="gfx-' + feature + '"'))
    assert.equal(html.includes('class="gfx-zero"'), scale === 'percent')
    assert.match(html, /Start → Now/)
    assert.match(html, /80 → 120/)
  }
  Object.assign(settings, { smooth: false, showArea: false, showAverage: false, showGrid: false, showPoints: false })
  const svg = renderGraphicsChartSvg(series, settings)
  assert.match(svg, /class="gfx-curve"[^>]*d="M[^"]+L/)
  for (const feature of ['gridline', 'area', 'average', 'point']) assert.doesNotMatch(svg, new RegExp('class="gfx-' + feature + '"'))
})

test('the chart hover rounds fractional rates in the tooltip', t => {
  const domPoint = Object.getOwnPropertyDescriptor(globalThis, 'DOMPoint')
  Object.defineProperty(globalThis, 'DOMPoint', {
    configurable: true,
    value: class {
      constructor(readonly x: number, readonly y: number) {}
      matrixTransform() { return this }
    },
  })
  t.after(() => {
    if (domPoint) Object.defineProperty(globalThis, 'DOMPoint', domPoint)
    else Reflect.deleteProperty(globalThis, 'DOMPoint')
  })

  const tooltip = { hidden: true, innerHTML: '', offsetWidth: 100, offsetHeight: 40, style: {} }
  const stage = {
    querySelector: () => tooltip,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    clientWidth: 920,
    clientHeight: 380,
  }
  const chart = {
    closest: () => stage,
    querySelector: () => ({ innerHTML: '' }),
    getScreenCTM: () => ({ inverse: () => ({}) }),
    dataset: { chartPoints: JSON.stringify({
      quote: 'Exalted Orb',
      lines: [{
        name: 'Divine Orb', color: '#f0cd7e', provenance: 'GGG completed hour',
        points: [{ t: now, x: 150, y: 100, label: '12:00 UTC', rawValue: 140.2844569288839, pctChange: 0 }],
      }],
    }) },
  } as unknown as SVGSVGElement

  moveGraphicsHover(chart, { clientX: 150, clientY: 100 } as PointerEvent)

  assert.equal(tooltip.hidden, false)
  assert.equal(tooltip.innerHTML.match(/<b>(.*?)<\/b>/)?.[1], (140.3).toLocaleString() + ' Exalted')
})

test('GGG uses real reverse and same-hour bridged observations, without filling missing hours or crossing leagues', () => {
  const data = market(
    row(0, 'exalted', 'divine', 80, 1),
    row(1, 'divine', 'exalted', 1, 100),
    row(0, 'annul', 'exalted', 1, 15),
    row(1, 'annul', 'exalted', 1, 20),
    row(2, 'annul', 'exalted', 1, 16),
    row(0, 'chaos', 'exalted', 1, 3),
    row(2, 'chaos', 'exalted', 1, 2),
    row(1, 'chaos', 'exalted', 1, 4, 'Other league'),
    row(0, 'exalted', 'chaos', 1, 100, 'Other league'),
  )
  const settings = createExchangeGraphics('Divine Orb')
  settings.source = 'ggg'
  settings.series = ['Orb of Annulment', 'Chaos Orb', 'Divine Orb']
  const [annul, chaos, divine] = buildGraphicsSeries(settings, data, snapshots, league)
  assert.equal(annul.sourceKind, 'ggg')
  assert.match(annul.provenance, /Same-hour Exalted conversion.*Saved snapshot/)
  assert.deepEqual(annul.points.map(point => point.t), [now - hour, now])
  assert.equal(annul.stats?.current, 15 / 80)
  assert.equal(chaos.sourceKind, 'none')
  assert.equal(divine.sourceKind, 'none')
  assert.match(divine.provenance, /Same currency/)
  assert.match(exchangeGraphicsTab(settings, data, snapshots, league), /GGG completed hours · 2 samples/)

  const direct = market(...data.markets, row(0, 'annul', 'divine', 5, 1))
  const [combined] = buildGraphicsSeries(settings, direct, [], league)
  assert.deepEqual(combined.points.map(point => point.t), [now - hour, now])
  assert.equal(combined.stats?.current, 1 / 5)
})

test('GGG hourly windows reflect available hours and Auto falls back individually when the filtered ninja trend is too sparse', () => {
  const data = market(...[0, 4, 7, 23, 28].map((age, i) => row(age, 'divine', 'exalted', 1, 100 - i)))
  const settings = createExchangeGraphics('Exalted Orb')
  settings.source = 'ggg'
  for (const [hourlyWindow, count] of [['6', 2], ['12', 3], ['24', 4], ['all', 5]] as const) {
    settings.hourlyWindow = hourlyWindow
    const [series] = buildGraphicsSeries(settings, data, [], league)
    assert.equal(series.points.length, count)
    assert.equal(series.stats?.current, 100)
    assert.match(series.points.at(-1)?.label ?? '', / UTC$/)
  }
  settings.source = 'auto'
  settings.windowDays = 1
  settings.series = ['Divine Orb', 'Chaos Orb']
  const sparse = [{ ...snapshots[0], quotes: [{ ...snapshots[0].quotes[0], trend: [0, null, 50] }, snapshots[0].quotes[1]] }]
  const result = buildGraphicsSeries(settings, data, sparse, league)
  assert.deepEqual(result.map(row => row.sourceKind), ['ggg', 'poe.ninja'])
  assert.equal(result[0].points.length, 4)
  assert.match(exchangeGraphicsTab(settings, data, sparse, league), /GGG completed hours \+ poe\.ninja estimates · 6 samples/)
  settings.source = 'ninja'
  settings.windowDays = 3
  const [withGap] = buildGraphicsSeries(settings, data, sparse, league)
  assert.deepEqual(withGap.points.map(point => point.t), [now - 2 * day, now])
  assert.match(renderGraphicsChartSvg([withGap], settings), /class="gfx-curve"[^>]*d="M[^"LC]* M[^"]+"/)
})

test('the Graphics picker filters categories and presets only rank available series', () => {
  const settings = createExchangeGraphics('Exalted Orb')
  settings.category = 'Essences'
  settings.query = 'flames'
  const html = graphicsPickerRows(settings, undefined, [], league)
  assert.match(html, /data-action="gfx-toggle:[^"]*Essence[^"]*Flames/)
  assert.doesNotMatch(html, /Divine Orb/)
  assert.deepEqual(graphicsTopMovers(settings, undefined, snapshots, league), ['Chaos Orb', 'Divine Orb'])
  selectGraphicsSeries(settings, [' Divine Orb ', 'divine orb', 'A', 'B', 'C', 'D', 'E', 'F'])
  assert.equal(settings.series.length, 6)
  assert.equal(settings.series.filter(name => name.toLowerCase() === 'divine orb').length, 1)
  assert.ok(!settings.series.includes('F'))
})

test('unpriced, out-of-league, unanchored, or hidden histories render honest empty states with refresh', () => {
  const settings = createExchangeGraphics('Exalted Orb')
  const noAnchor = [{ ...snapshots[0], quotes: [{ ...snapshots[0].quotes[0], trend: [0, 30, null] }] }]
  for (const [data, activeLeague] of [[[], league], [snapshots, 'Other league'], [noAnchor, league]] as const) {
    const html = exchangeGraphicsTab(settings, undefined, [...data], activeLeague)
    assert.match(html, /No chart history in this range/)
    assert.match(html, /data-action="gfx-refresh"[^>]*>.*Refresh live rates/)
    assert.doesNotMatch(html, /data-chart-points|gfx-curve/)
  }
  settings.hidden.add('divine orb')
  const hidden = exchangeGraphicsTab(settings, undefined, snapshots, league)
  assert.match(hidden, /All currencies are hidden/)
  assert.doesNotMatch(hidden, /data-chart-points/)
})
