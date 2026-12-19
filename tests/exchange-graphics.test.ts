import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildGraphicsSeries, createExchangeGraphics, exchangeGraphicsTab, graphicsCategories, graphicsPickerRows, graphicsTopMovers,
  moveGraphicsHover, renderGraphicsChartSvg, selectGraphicsSeries,
} from '../src/exchange-graphics'
import { bulkBag, bulkBagPanel, economyLookupCard, exchange } from '../src/exchange-view'
import { directory } from '../src/currency-directory'
import { preferences, type EconomySnapshot } from '../src/intelligence'
import type { MarketHistory, MarketRow } from '../src/market'
import { formatTriRate, TRADE_CURRENCIES } from '../src/market-valuation'
import { buildEconomyTable } from '../src/economy-model'
import { snapshotTime } from '../src/item-insight-lines'
import { view } from '../src/state'
import { amount, dateHour, e, timeText } from '../src/ui'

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
    assert.match(html, /poe\.ninja estimates<\/span><small>Test league \/ 16 plotted observations/)
    assert.match(html, /class="gfx-curve is-estimate"[^>]*d="M[^"]+C/)
    for (const feature of ['gridline', 'area', 'average', 'point']) assert.match(html, new RegExp('class="gfx-' + feature + '"'))
    assert.equal(html.includes('class="gfx-zero"'), scale === 'percent')
    assert.match(html, /Start → Now/)
    assert.match(html, /80 → 120/)
  }
  Object.assign(settings, { smooth: false, showArea: false, showAverage: false, showGrid: false, showPoints: false })
  const svg = renderGraphicsChartSvg(series, settings)
  assert.match(svg, /class="gfx-curve is-estimate"[^>]*d="M[^"]+L/)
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
  assert.match(exchangeGraphicsTab(settings, data, snapshots, league), /GGG completed hours<\/span><small>Test league \/ 2 plotted observations/)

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
  assert.match(exchangeGraphicsTab(settings, data, sparse, league), /GGG completed hours<\/span><span class=\"is-estimate\">poe\.ninja estimates<\/span><small>Test league \/ 6 plotted observations/)
  settings.source = 'ninja'
  settings.windowDays = 3
  const [withGap] = buildGraphicsSeries(settings, data, sparse, league)
  assert.deepEqual(withGap.points.map(point => point.t), [now - 2 * day, now])
  assert.match(renderGraphicsChartSvg([withGap], settings), /class="gfx-curve is-estimate"[^>]*d="M[^"LC]* M[^"]+"/)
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

test('unpriced, out-of-league, unanchored, or hidden histories provide the relevant recovery', () => {
  const settings = createExchangeGraphics('Exalted Orb')
  const noAnchor = [{ ...snapshots[0], quotes: [{ ...snapshots[0].quotes[0], trend: [0, 30, null] }] }]
  for (const [data, activeLeague] of [[[], league], [snapshots, 'Other league'], [noAnchor, league]] as const) {
    const html = exchangeGraphicsTab(settings, undefined, [...data], activeLeague)
    assert.match(html, /No comparable history in this range/)
    assert.match(html, /data-action="gfx-refresh"[^>]*>.*Refresh observations/)
    assert.doesNotMatch(html, /data-chart-points|gfx-curve/)
  }
  settings.hidden.add('divine orb')
  const hidden = exchangeGraphicsTab(settings, undefined, snapshots, league)
  assert.match(hidden, /All chart series are hidden/)
  assert.doesNotMatch(hidden, /data-chart-points/)
})

test('Round 11: Graphics exposes PoE2 1.0 Expedition/Idols/Gems/Verisium categories and ranks liquid movers first', () => {
  for (const cat of ['Expedition', 'Idols', 'Gems', 'Verisium'] as const) {
    assert.ok(graphicsCategories.includes(cat))
  }
  const mixedSnapshots: EconomySnapshot[] = [
    {
      league,
      category: 'Currency',
      primary: 'exalted',
      primary_name: 'Exalted Orb',
      observed_at: now,
      valid_until: now + 300_000,
      quotes: [
        { id: 'thin', name: 'Fracturing Orb', price: 90, volume: 2, listings: 1, trend: [0, 300] },
        { id: 'liquid', name: 'Divine Orb', price: 150, volume: 900, listings: 80, trend: [0, 20] },
      ],
    },
    {
      league,
      category: 'UncutGems',
      primary: 'exalted',
      primary_name: 'Exalted Orb',
      observed_at: now,
      valid_until: now + 300_000,
      quotes: [{ id: 'gem', name: 'Uncut Skill Gem (Level 20)', price: 25, volume: 40, listings: 20, trend: [0, 5] }],
    },
    {
      league,
      category: 'Verisium',
      primary: 'exalted',
      primary_name: 'Exalted Orb',
      observed_at: now,
      valid_until: now + 300_000,
      quotes: [{ id: 'ver', name: 'Crimson Copper', price: 5, volume: 60, listings: 15, trend: [0, -10] }],
    },
  ]
  const settings = createExchangeGraphics('Exalted Orb')
  settings.category = 'Gems'
  assert.match(graphicsPickerRows(settings, undefined, mixedSnapshots, league), /Uncut Skill Gem \(Level 20\)/)
  settings.category = 'Verisium'
  assert.match(graphicsPickerRows(settings, undefined, mixedSnapshots, league), /Crimson Copper/)
  assert.deepEqual(graphicsTopMovers(settings, undefined, mixedSnapshots, league).slice(0, 2), ['Divine Orb', 'Crimson Copper'])
})

test('Full audit Graphics regressions: Divine Orb default series avoids self-quote and bridged rate finds shared hour', () => {
  assert.deepEqual(createExchangeGraphics('Divine Orb').series, ['Exalted Orb'])

  const bridgedSettings = createExchangeGraphics('Chaos Orb')
  bridgedSettings.source = 'ggg'
  const marketWithEarlierShared: MarketHistory = {
    names: { 'Divine Orb': 'Divine Orb', 'Exalted Orb': 'Exalted Orb', 'Chaos Orb': 'Chaos Orb' },
    markets: [
      row(2, 'Divine Orb', 'Exalted Orb', 1, 100),
      row(2, 'Exalted Orb', 'Chaos Orb', 10, 5),
      row(1, 'Divine Orb', 'Exalted Orb', 1, 120),
    ],
    observed_at: now,
    missing_hours: 0,
    saved: false,
    warning: null,
  }
  const picker = graphicsPickerRows(bridgedSettings, marketWithEarlierShared, [], league)
  assert.match(picker, /Divine Orb[\s\S]*?<small class="gfx-picker-rate">50 Chaos<\/small>/)
})

test('economy market rows keep completed pair orientation, missing hours and snapshot evidence independent', () => {
  const ggg = market(row(4, 'divine','exalted',2,300),row(2,'exalted','divine',350,2),
    row(1,'divine','exalted',2,360),row(0,'divine','exalted',1,999),row(1,'divine','exalted',1,999,'Other league'))
  ggg.missing_hours = 2
  const stash: EconomySnapshot = {
    league, category:'UniqueWeapons', primary:'divine',primary_name:'Divine Orb',
    observed_at:now-hour, valid_until:now+hour, rates:{exalted:200}, rate_names:{exalted:'Exalted Orb'},
    quotes:[{id:'weapon:1',name:'Demo crossbow',base:'Siege Crossbow',variant:'Demo Variant',level_required:75,
      details_id:'demo-crossbow',price:3,listings:10,volume:999,trend:[0,null,5]}],
  }
  const ninja: EconomySnapshot = {
    league, category:'Forgemarks', primary:'divine',primary_name:'Divine Orb',
    observed_at:now-hour, valid_until:now+hour, rates:{exalted:200}, rate_names:{exalted:'Exalted Orb'},
    quotes:[{id:'mark',name:'Demo Bloodmark',price:0.5,volume:28,trend:[0,null,-5],trend_pair:'Chaos Orb',
      high_volume_pair_id:'chaos',high_volume_rate:10}],
  }
  const table = buildEconomyTable({league, market:ggg, snapshots:[stash,ninja,{...stash,league:'Other league'}],quote:'Exalted Orb',now})
  assert.equal(table.rows.length,3)
  assert.equal(new Set(table.rows.map(r=>r.id)).size,3)
  const actual = table.rows.find(r=>r.source==='ggg-completed')!
  assert.equal(actual.quote,'Exalted Orb')
  assert.equal(actual.price,180)
  assert.equal(actual.observedAt,now)
  assert.deepEqual(actual.volume,{amount:2,unit:'Divine Orb',basis:'completed-hour'})
  assert.deepEqual(actual.trend?.points.map(p=>p.value),[150,null,175,180])
  assert.ok(Math.abs(actual.changePct!-(180/175-1)*100)<1e-8)
  assert.equal(actual.changeWindow,'1h-completed')
  const listed = table.rows.find(r=>r.source==='ninja-stash')!
  assert.equal(listed.volume,undefined)
  assert.equal(listed.listings,10)
  assert.equal(listed.requiredLevel,75)
  assert.equal(listed.variant,'Demo Variant')
  assert.equal(listed.price,600)
  const mark = table.rows.find(r=>r.source==='ninja-exchange')!
  assert.equal(mark.price,100)
  assert.equal(mark.priceMethod,'same-overview-cross')
  assert.deepEqual(mark.providerPairRate,{rate:10,quote:'Chaos Orb',quoteId:'chaos'})
  assert.deepEqual(mark.volume,{amount:28,unit:'Divine Orb',basis:'ninja-primary'})
  assert.deepEqual(mark.trend?.pair,{item:'Demo Bloodmark',quote:'Chaos Orb'})
  assert.ok(mark.trend?.points.every(p=>p.at===undefined))
  assert.equal(mark.changePct,undefined)
  assert.equal(table.coverage.missingCompletedHours,2)
  assert.deepEqual(buildEconomyTable({league, snapshots:[stash,ninja], source:'ninja-stash', query:'variant', quote:'Chaos Orb', now})
    .rows.map(r=>[r.name,r.price]),[['Demo crossbow',undefined]])
})

test('ready/stale provider duplicates do not borrow cross-rates or move unknowns to the top', () => {
  const newer = { ...snapshots[0], observed_at: now, rates: { divine: 0.008 } }
  const older = { ...snapshots[0], observed_at: now-3*hour, warning:'Saved stale snapshot' }
  const table = buildEconomyTable({league, snapshots:[older,newer], quote:'Divine Orb', now})
  assert.deepEqual(table.coverage.cachedCategories,['Currency'])
  assert.deepEqual(table.coverage.staleCategories,[])
  assert.equal(table.rows.find(r=>r.name==='Chaos Orb')?.price,0.016)
  const unsupported = buildEconomyTable({league, snapshots:[older], quote:'Unverified denomination', now})
  assert.deepEqual(unsupported.coverage.staleCategories,['Currency'])
  assert.ok(unsupported.rows.every(r=>r.price===undefined && r.stale))
  assert.deepEqual(unsupported.coverage.sourceWarnings,['Saved stale snapshot'])
})

test('dashboard locale formatter reuse preserves rounding, dates, and empty states', () => {
  const epoch = Date.UTC(2026, 10, 10, 23, 2)
  const date = new Date(epoch)
  const significant = { maximumSignificantDigits: 6 }
  for (const v of [0, -0.00051234567, 12.543214, 12345678, Number.NaN, Infinity]) {
    assert.equal(amount(v), v.toLocaleString(undefined, significant))
  }
  for (const [v, decimals] of [[123.456, 1], [10.236, 2], [0.02931, 3], [0.000123456, 6]]) {
    assert.equal(formatTriRate(v), v.toLocaleString(undefined, { maximumFractionDigits: decimals }))
  }
  assert.equal(snapshotTime(epoch), date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))
  assert.equal(timeText(epoch), date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  assert.equal(dateHour(epoch / 1000), new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23',
  }).format(epoch) + ' UTC')
  assert.equal(snapshotTime(NaN), new Date(NaN).toLocaleString())
  assert.equal(timeText(NaN), new Date(NaN).toLocaleTimeString())
})

test('Equipment market detail uses only the selected stash variant and safely ignores legacy or malformed tooltip fields', () => {
  const input = {
    properties: [' Armour: 140 ', '', '\u202Eignored'],
    requirements: ['Requires Level 49', '48 Strength'],
    implicits: ['+10% to Fire Resistance'], explicits: ['+44 to Life'],
    grants: ['Grants Level 8 skill'], utility: ['Effect persists for 4 seconds'],
    flavour: ['A distant voice'], limitedTo: '1', radius: 'Large',
  }
  const stash: EconomySnapshot = {
    league, category: 'UniqueJewels', primary: 'exalted', primary_name: 'Exalted Orb',
    observed_at: now, valid_until: now + hour, quotes: [{
      id: 'fixture:1', name: 'Twin jewel', variant: 'First', details_id: 'fixture',
      item_id: 'same-base', provider_category: 'Jewel', price: 9, listings: 0, level_required: 49,
      corrupted: false, equipment: input, trend: [],
    }, {
      id: 'fixture:2', name: 'Twin jewel', variant: 'Second', details_id: 'fixture',
      item_id: 'same-base', provider_category: 'Jewel', price: 15, listings: 11,
      corrupted: true, equipment: { properties: ['Do not merge variants'], utility: ['x'.repeat(401)] }, trend: [],
    }, {
      id: 'legacy:3', name: 'Legacy gem', price: 3, listings: 5, trend: [],
    }],
  }
  const bogusExchange: EconomySnapshot = { ...stash, category: 'Currency', quotes: [{ ...stash.quotes[0] }] }
  const rows = buildEconomyTable({ league, snapshots: [stash, bogusExchange], now }).rows
  const first = rows.find(r => r.source === 'ninja-stash' && r.variant === 'First')!
  const second = rows.find(r => r.source === 'ninja-stash' && r.variant === 'Second')!
  assert.notEqual(first.id, second.id)
  assert.equal(first.stableItemId, second.stableItemId)
  assert.equal(first.providerCategory, 'Jewel')
  assert.equal(first.requiredLevel, 49)
  assert.equal(first.corrupted, false)
  assert.equal(first.listings, 0)
  assert.equal(first.volume, undefined)
  assert.deepEqual(first.equipment, { ...input, properties: ['Armour: 140'] })
  assert.deepEqual(second.equipment, { properties: ['Do not merge variants'] })
  assert.equal(rows.find(r => r.name === 'Legacy gem')?.equipment, undefined)
  assert.equal(rows.find(r => r.source === 'ninja-exchange')?.equipment, undefined)
  assert.equal(rows.find(r => r.source === 'ninja-exchange')?.providerCategory, undefined)
})

test('Graphics marks mixed provider lines as estimates and discloses optional styling', () => {
  const options = createExchangeGraphics('Exalted Orb')
  options.series = ['Divine Orb', 'Orb of Annulment']
  const complete = market(row(2, 'annul', 'exalted', 10, 20), row(1, 'annul', 'exalted', 10, 21))
  const html = exchangeGraphicsTab(options, complete, snapshots, league)
  assert.match(html, /class="gfx-curve is-estimate"/)
  assert.match(html, /class="gfx-curve" stroke=/)
  assert.match(html, /Dashed lines are provider estimates/)
  assert.match(html, /<details class="gfx-styles" data-details-key="gfx-chart-style"><summary>Chart style/)
  options.series = ['Exalted Orb']
  const same = exchangeGraphicsTab(options, complete, snapshots, league)
  assert.match(same, /cannot be quoted in itself/)
  assert.doesNotMatch(same, /id="gfx-refresh-empty"/)
})
