import { legacyWorkspaces } from '../src/workspace-policy'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCompassFromReport, evaluateItemBuildFit, extractNoteExcerpt, getBuildCompass, pruneBuildCompassStore,
  readBuildCompassStore, removeBuildCompassSnapshot, renameBuildCompassSnapshot, renderResistanceRingsSvg,
  saveBuildCompassSnapshot, setActiveBuildCompass, updateBuildCompassNotes,
} from '../src/build-compass'
import { craftOddsEstimate } from '../src/craft-budget'
import { priceHistoryChartSvg } from '../src/market-valuation'
import { craftPage, craftSummary, craftSummaryText } from '../src/craft-view'
import { frame, home } from '../src/dashboard'
import { economyLookup, economyLookupCard, economyLookupQuote } from '../src/exchange-view'
import { intel, preferences } from '../src/intelligence'
import { ensureLibrary } from '../src/intelligence-actions'
import { parseItem } from '../src/items'
import type { MarketHistory } from '../src/market'
import { plannerApi, type PlannerMeta, type PlannerReport } from '../src/planner/api'
import { planner } from '../src/planner/store'
import { state, view } from '../src/state'
import { formatRelativeAge } from '../src/ui'

const now = Date.UTC(2026, 11, 7, 15)
const meta: PlannerMeta = {
  id: 'a'.repeat(32), name: 'Frost Step', class: 'Ranger', ascendancy: 'Deadeye', level: 30, skill: 'Lightning Arrow',
  dps: 2000, life: 1200, es: 200, ehp: 3200, created: now - 60_000, updated: now, versions: [], dirty: false,
}
const report: PlannerReport = {
  engine: '0.23.1', tree: '0_4', level: 30, class: 'Ranger', ascendancy: 'Deadeye',
  stats: {
    FullDPS: 2650, Life: 1320, EnergyShield: 250, TotalEHP: 3400, Str: 22, Dex: 63, Int: 34,
    FireResist: 80, ColdResist: -50, LightningResist: 30, ChaosResist: 75, FireResistOverCap: 18,
    SpiritUnreserved: -5, SpiritReserved: 105,
  },
  calculations: { FireResistMax: 80, ColdResistMax: 75, LightningResistMax: 75, ChaosResistMax: 75 },
  config: {}, equipment: [{ slot: 'Weapon 1 Swap', name: 'Dusk String', base: 'Shortbow', rarity: 'Rare', corrupted: false }],
  slots: ['Weapon 1 Swap', 'Weapon 2 Swap', 'Boots'], gems: [], nodes: [], tree_nodes: [],
  skill_groups: [{ id: 1, name: 'Lightning Arrow', enabled: true, active: true, full_dps: true, editable: true }],
  settings: [], gem_library: [], ascendancies: { active: 1, choices: [{ id: 1, name: 'Deadeye' }] },
  sets: { skills: { active: 1, choices: [] }, gear: { active: 1, choices: [] }, tree: { active: 1, choices: [] }, config: { active: 1, choices: [] } },
  minion: {}, points: { used: 36, available: 39, quest: 8, extra: 0, ascendancy: 2, ascendancy_max: 4, secondary: 0, sockets: 0, weapon_set_1: 0, weapon_set_2: 0, weapon_set_max: 0 },
  allocated: [], history: { undo: [], redo: [] }, main_group: 1, items: [], jewels: [], toggles: [], weapon_set: 2, item_slots: [],
}

function memoryStorage(t: TestContext) {
  const data = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  return data
}

test('loading an empty build library preserves preferences written during startup', async (t) => {
  const storage = memoryStorage(t)
  const { listed, listError, metas, issues } = planner
  const { character, characters } = preferences
  t.after(() => {
    Object.assign(planner, { listed, listError, metas, issues })
    Object.assign(preferences, { character, characters })
  })
  Object.assign(planner, { listed: false, metas: [] })
  Object.assign(preferences, { character: '', characters: [] })
  t.mock.method(plannerApi, 'list', async () => [])
  t.mock.method(plannerApi, 'diagnose', async () => [])

  const loading = ensureLibrary()
  const key = 'lumina.intelligence.v1'
  const updated = JSON.stringify({ ...preferences, league: 'Standard' })
  storage.set(key, updated)
  await loading

  assert.equal(planner.listed, true)
  assert.equal(storage.get(key), updated)
})

test('the build compass uses the PoB2 calculation, active gear set, caps, and unspent points', () => {
  const snapshot = buildCompassFromReport({ ...meta, dirty: true }, report, '\r\n ^7   \r\n ^xFFFF77Next: cap Cold Res on Boots. \r\nSecond line')
  assert.equal(snapshot.name, 'Frost Step')
  assert.equal(snapshot.mainSkill, 'Lightning Arrow')
  assert.equal(snapshot.dps, 2650)
  assert.equal(snapshot.life, 1320)
  assert.equal(snapshot.es, 250)
  assert.equal(snapshot.ehp, 3400)
  assert.equal(snapshot.spiritFree, -5)
  assert.equal(snapshot.spiritReserved, 105)
  assert.equal(snapshot.dirty, true)
  assert.equal(snapshot.unspentPassives, 3)
  assert.equal(snapshot.unspentAscendancy, 2)
  assert.equal(snapshot.totalCoreSlots, 2)
  assert.equal(snapshot.equippedCount, 1)
  assert.deepEqual(snapshot.emptyCoreSlots, ['Boots'])
  assert.deepEqual(snapshot.resistances, { fire: 80, fireCap: 80, cold: -50, coldCap: 75, lightning: 30, lightningCap: 75, chaos: 75, chaosCap: 75 })
  assert.equal(snapshot.uncappedResistances?.fire, 98)
  assert.equal(snapshot.noteExcerpt, 'Next: cap Cold Res on Boots.')
  assert.equal(snapshot.alerts[0].tab, 'skills')
  assert.ok(snapshot.alerts.length <= 4)
  assert.ok(snapshot.alerts.some(alert => alert.tab === 'gear' && alert.slot === 'Boots'))
})

test('a starter build gets actionable gear, passive and skill cues', () => {
  const starter: PlannerReport = { ...report, ascendancy: 'None', equipment: [], skill_groups: [], gems: [],
    tree_nodes: [{ id: '1', name: 'Ranger', kind: 'ClassStart', allocated: true }],
  }
  const snapshot = buildCompassFromReport(meta, starter)
  assert.equal(snapshot.equippedCount, 0)
  assert.equal(snapshot.unspentAscendancy, 0)
  assert.match(snapshot.alerts[0].title, /first gear/)
  assert.match(snapshot.alerts.find(alert => alert.tab === 'tree')?.detail ?? '', /3 passive points/)
  assert.ok(snapshot.alerts.some(alert => alert.tab === 'skills'))
  assert.equal(extractNoteExcerpt(undefined), '')
  assert.equal(extractNoteExcerpt('  =====\r\n  Use chill  \r\nNext'), 'Use chill')
  assert.equal(extractNoteExcerpt('x'.repeat(200)).length, 140)
  assert.equal(extractNoteExcerpt('x'.repeat(139) + '🧊'), 'x'.repeat(139))
})

test('inline resistance arcs distinguish negative, partial, and capped values', () => {
  const svg = renderResistanceRingsSvg(buildCompassFromReport(meta, report).resistances, true)
  assert.match(svg, /<title>Cold Resistance: -50% \/ 75% \(needs \+125% to cap\)<\/title>/)
  assert.match(svg, /<title>Fire Resistance: 80% · Capped \(80%\)<\/title>/)
  assert.match(svg, /<title>Lightning Resistance: 30% \/ 75% \(needs \+45% to cap\)<\/title>/)
  assert.match(svg, /stroke="#703640"/)
  const gauge = (kind: string) => svg.split('</g>').find(part => part.includes('--poe-' + kind + ')')) ?? ''
  assert.match(gauge('lightning'), /stroke="currentColor"[^>]+stroke-dasharray="40 100"/)
  assert.match(gauge('fire'), /stroke="currentColor"[^>]+stroke-dasharray="100 100"/)
  assert.match(gauge('chaos'), /stroke="currentColor"[^>]+stroke-dasharray="100 100"/)
  const coldGauge = gauge('cold')
  assert.match(coldGauge, /fill="currentColor" font-size="12">Cold<\/text>/)
  assert.doesNotMatch(coldGauge, /stroke-dasharray/)
  assert.doesNotMatch(svg, /NaN/)
})

test('item fit shows gross gap coverage and attribute and level shortfalls before a swap', () => {
  const item = parseItem(`Item Class: Boots
Rarity: Rare
Cold Step
Silk Slippers
--------
Energy Shield: 42
--------
Requires: Level 40, 30 Str, 20 Dex, 50 Int
--------
+30% to Cold Resistance
+20% to Fire Resistance
+45 to maximum Life`)
  const snapshot = buildCompassFromReport(meta, report)
  const fit = evaluateItemBuildFit(item, snapshot)
  assert.ok(fit)
  assert.equal(fit.tone, 'is-danger')
  assert.match(fit.summary, /before any gear swap/)
  assert.deepEqual(fit.chips.filter(chip => chip.tone === 'is-danger').map(chip => chip.text), [
    'Level shortfall 10 (30/40)', 'Strength shortfall 8 (22/30)', 'Intelligence shortfall 16 (34/50)',
  ])
  assert.deepEqual(fit.chips.filter(chip => chip.tone === 'is-good'), [
    { text: 'Cold: covers 30% of 125% gap', tone: 'is-good' },
  ])
  assert.ok(fit.chips.some(chip => chip.text === '+45 Life on item'))
  assert.ok(fit.chips.some(chip => chip.text === '42 ES on item'))
  assert.equal(evaluateItemBuildFit({ ...item, requirements: {}, uncertainStats: new Set(['Cold Resistance']) }, snapshot)?.tone, 'is-info')
  assert.equal(evaluateItemBuildFit({ ...item, flags: ['Unidentified'] }, snapshot), undefined)
})

test('the snapshot cache keeps 12 recently used builds and late notes preserve the active selection', t => {
  const storage = memoryStorage(t)
  storage.set('lumina.build-compass.v1', '{broken')
  assert.equal(getBuildCompass(), undefined)
  const snapshot = buildCompassFromReport(meta, report)
  for (let index = 0; index < 13; index++) saveBuildCompassSnapshot({ ...snapshot, id: 'build-' + index })
  assert.equal(Object.keys(readBuildCompassStore().byId).length, 12)
  assert.equal(getBuildCompass('build-0'), undefined)
  assert.equal(getBuildCompass()?.id, 'build-12')
  updateBuildCompassNotes('build-1', '^7Plan boots\nIgnore second line')
  assert.equal(getBuildCompass('build-1')?.noteExcerpt, 'Plan boots')
  assert.equal(getBuildCompass()?.id, 'build-12')
  removeBuildCompassSnapshot('build-12')
  assert.equal(getBuildCompass()?.id, 'build-11')
  removeBuildCompassSnapshot('build-1')
  updateBuildCompassNotes('build-1', 'late result')
  assert.equal(getBuildCompass('build-1'), undefined)
})

test('fresh Overview pairs the actual shortcut loop with four actionable readiness tiles', t => {
  t.mock.method(Date, 'now', () => now)
  const html = frame('home', home())
  assert.match(html, /<h1>Lumina<\/h1>/)
  assert.match(html, /Standard · Exalted/)
  assert.match(html, /Path of Exile 2 Companion · Standard/)
  assert.match(html, /class="overview-game-loop"[^>]*>.*Copy an item.*Ctrl\+C.*Open the overlay.*<kbd>Ctrl\+Q<\/kbd>.*Check price and gear fit.*<kbd>Esc<\/kbd>/)
  assert.match(html, /data-action="quickstart-sample"/)
  assert.match(html, /<details class="overview-disclosure overview-readiness"[^>]*data-details-key="overview-setup"/)
  assert.match(html, /Ctrl\+Q \/ Ctrl\+E/)
  for (const text of ['Path of Building 2', 'Off (optional)', 'Not loaded yet']) assert.ok(html.includes(text))
  assert.doesNotMatch(html, /overview-quick-strip|run-compass-panel/)
})

test('preserved legacy Overview renders saved readiness and pinned notes', t => {
  const prior = { ...legacyWorkspaces }
  t.after(() => Object.assign(legacyWorkspaces, prior))
  Object.assign(legacyWorkspaces, { planner: true, journal: true })
  memoryStorage(t)
  t.mock.method(Date, 'now', () => now)
  const previous = { metas: planner.metas, character: preferences.character, report: intel.report, session: state.session }
  t.after(() => {
    planner.metas = previous.metas
    preferences.character = previous.character
    intel.report = previous.report
    state.session = previous.session
  })
  planner.metas = [meta]
  preferences.character = meta.id
  state.session = { name: 'Run', startedAt: now, entries: [] }
  const snapshot = buildCompassFromReport(meta, report, 'Next: cap <Cold> on Boots')
  assert.match(home(), /Summary only — open build to calculate full readiness/)
  saveBuildCompassSnapshot({ ...snapshot, alerts: snapshot.alerts.filter(alert => alert.tab === 'gear') })
  const html = home()
  assert.match(html, /class="run-compass-panel"/)
  assert.match(html, /Last saved snapshot ·/)
  assert.match(html, /class="compass-rings"/)
  assert.match(html, /Next: cap &lt;Cold&gt; on Boots/)
  assert.ok(html.includes('data-action="home-build-tab:' + meta.id + ':notes"'))
  assert.ok(html.includes('data-action="home-build-tab:' + meta.id + ':gear" data-compass-focus="Boots"'))
  assert.ok(html.includes('data-action="home-resume-build:' + meta.id + '"'))
  assert.match(html, /data-action="home-open-reward:clearfell"/)
  assert.match(html, /id="home-live-session"/)
  assert.match(html, /<details class="overview-disclosure overview-readiness"[^>]*data-details-key="overview-setup"/)
  const draft = { ...meta, dirty: true }
  planner.metas = [draft]
  intel.report = { id: draft.id, data: report }
  saveBuildCompassSnapshot({ ...snapshot, dirty: true })
  assert.match(home(), /Live draft · calculated just now/)
})

test('Exchange displays the exact league, historical source, observation age and stale refresh', t => {
  t.mock.method(Date, 'now', () => now)
  const previous = { market: view.market, league: view.league, preferred: preferences.league, selected: economyLookup.selected,
    economy: intel.economy, overlaySnapshots: intel.overlaySnapshots, quantity: economyLookup.quantity, currency: preferences.defaultCurrency }
  t.after(() => {
    view.market = previous.market
    view.league = previous.league
    preferences.league = previous.preferred
    economyLookup.selected = previous.selected
    economyLookup.quantity = previous.quantity
    preferences.defaultCurrency = previous.currency
    intel.economy = previous.economy
    intel.overlaySnapshots = previous.overlaySnapshots
  })
  const hour = now / 1000 - 5 * 3600
  const market: MarketHistory = {
    markets: [{ hour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 2, to_volume: 60 }],
    missing_hours: 0, observed_at: hour, saved: true, warning: null,
  }
  view.market = market
  view.league = 'Standard'
  preferences.league = 'Forbidden Rites'
  preferences.defaultCurrency = 'Exalted Orb'
  economyLookup.selected = 'Divine Orb'
  economyLookup.quantity = '5'
  let html = economyLookupCard()
  assert.match(html, /class="economy-provenance"/)
  assert.match(html, /GGG Exchange · Completed trades/)
  assert.match(html, /class="pill is-warn">Observed 5h ago ·/)
  assert.match(html, /class="pill is-warn">Showing Standard — no rate in Forbidden Rites/)
  assert.match(html, /data-action="market"[^>]*>.*Stale — Refresh rates/)
  assert.match(html, /No observed pair rate in Forbidden Rites/)
  assert.equal(economyLookupQuote(), undefined)
  preferences.league = 'standard'
  html = economyLookupCard()
  assert.doesNotMatch(html, /Showing Standard/)
  assert.deepEqual(economyLookupQuote(), {
    name: 'Divine Orb', league: 'Standard', currency: 'Exalted Orb', source: 'exchange',
    observedAt: hour * 1000, rate: 30, quantity: 5, total: 150,
  })
  const overview = home()
  assert.match(overview, /Standard · 5h ago \(Stale\)/i)
  assert.match(overview, /data-action="home-open-market-rates".*<span class="pill is-warn is-compact">Stale<\/span>/)
  const freshHour = now / 1000 - 3 * 3600
  view.market = {
    markets: [{ hour: freshHour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 2, to_volume: 60 }],
    missing_hours: 0, observed_at: freshHour, saved: true, warning: null,
  }
  assert.match(economyLookupCard(), /class="pill is-muted">Observed 3h ago ·/)
  assert.doesNotMatch(home(), /Standard · 3h ago \(Stale\)/i)
  view.market = undefined
  assert.match(economyLookupCard(), /Offline catalog · No live price/)
  intel.economy = { league: 'Standard', category: 'Currency', primary: 'exalted', primary_name: 'Exalted Orb',
    observed_at: now - 4 * 60_000, valid_until: now + 3600_000, quotes: [{ id: 'divine', name: 'Divine Orb', price: 30, trend: [] }],
  }
  html = economyLookupCard()
  assert.match(html, /poe.ninja · Historical estimate/)
  assert.match(html, /Observed 4m ago ·/)
  assert.doesNotMatch(html, /Stale — Refresh rates/)
  assert.equal(formatRelativeAge(now - 2 * 86_400_000), '2d ago')
})

test('an empty Crafting Bench explains how to get an estimate and enable auto-prices', () => {
  assert.match(craftSummary(), /Add a material or pick a starter template to estimate cost/)
  assert.doesNotMatch(craftSummary(), /Estimated total|Exalted Orb/)
  assert.match(craftPage(), /Manual pricing · Select a league or load Exchange rates for auto-prices/)
  assert.doesNotMatch(craftSummaryText(), /Total \(/)
})

test('0.1.34 regressions: Compass rounding & lifecycle sync, craft odds floor, and chart non-negative Y axis', t => {
  memoryStorage(t)
  const fracReport: PlannerReport = {
    ...report,
    stats: {
      ...report.stats,
      Str: 22.9, Dex: 63.4, Int: 34.8,
      FireResist: 74.6, ColdResist: -12.4, LightningResist: 30.2, ChaosResist: 0.4,
    },
  }
  const snap = buildCompassFromReport(meta, fracReport)
  assert.equal(snap.str, 22)
  assert.equal(snap.resistances.fire, 75)
  assert.equal(snap.resistances.cold, -12)
  const svg = renderResistanceRingsSvg({ fire: 74.6, fireCap: 75, cold: -12.4, coldCap: 75, lightning: 30.2, lightningCap: 75, chaos: 0.4, chaosCap: 75 })
  assert.doesNotMatch(svg, /74\.6|-12\.4/)

  const fitItem = parseItem([
    'Item Class: Boots',
    'Rarity: Rare',
    'Storm Greaves',
    'Iron Greaves',
    '--------',
    'Requirements:',
    'Level: 20',
    'Str: 25',
    '--------',
    '+20% to Cold Resistance',
  ].join('\n'))
  const fit = evaluateItemBuildFit(fitItem, snap)
  assert.ok(fit)
  assert.ok(fit.chips.some(chip => chip.text.includes('Strength shortfall 3') && !chip.text.includes('.')))

  const otherMeta: PlannerMeta = { ...meta, id: 'b'.repeat(32), name: 'Second Build' }
  saveBuildCompassSnapshot(snap)
  saveBuildCompassSnapshot(buildCompassFromReport(otherMeta, report))
  renameBuildCompassSnapshot(meta.id, 'Renamed Frost')
  assert.equal(getBuildCompass(meta.id)?.name, 'Renamed Frost')
  setActiveBuildCompass(meta.id)
  assert.equal(readBuildCompassStore().activeId, meta.id)
  pruneBuildCompassStore([meta.id], meta.id)
  assert.equal(getBuildCompass(otherMeta.id), undefined)
  assert.equal(getBuildCompass(meta.id)?.name, 'Renamed Frost')

  assert.equal(craftOddsEstimate(0.001), undefined)
  assert.ok(craftOddsEstimate(0.01))

  const chartSvg = priceHistoryChartSvg([0, 2, 1, 3, 2, 4, 3], 0.5, 220, 84, 7)
  assert.ok(chartSvg.includes('<svg'))
  assert.doesNotMatch(chartSvg, />—<\/text>/)
})

test('evaluateItemBuildFit omits uncertain Maximum Life from guaranteed fit chips', () => {
  const snap = buildCompassFromReport(meta, report)
  const uncertainLifeBoots = parseItem([
    'Item Class: Boots',
    'Rarity: Rare',
    'Tempest Stride',
    'Iron Greaves',
    '--------',
    '+45 to maximum Life',
    '10% reduced maximum Life while stationary',
  ].join('\n'))
  assert.equal(evaluateItemBuildFit(uncertainLifeBoots, snap), undefined)
})
