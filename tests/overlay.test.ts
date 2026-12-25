import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { saveBuildCompassSnapshot, type BuildCompassSnapshot } from '../src/build-compass'
import type { EconomySnapshot } from '../src/intelligence'
import { parseItem, SAMPLE_ITEM } from '../src/items'
import { formatTriRate } from '../src/market-valuation'
import { addFirstBaseline, decodeState } from '../src/state'
import { buildPriceCheckDraft } from '../src/trade-search'
import { renderPriceCheckPanel, type PriceCheckViewModel } from '../src/price-check-view'
import { guides, isTrackedReward } from '../src/guide'
import { home, journalEntries, journalValuation, settings } from '../src/dashboard'
import { rememberItem, saveRecentItems } from '../src/inspection-history'
import { decodePreferences, preferences } from '../src/intelligence'
import { view } from '../src/state'
import { upsertShortlist, workbenchBuild } from '../src/workbench-build'
import {
  matchingUpgradeGoals,
  overlayBody,
  overlayConversionCopyText,
  overlayConversionReadout,
  overlayCurrencyCard,
  overlayCurrencyRatesHtml,
  overlayCurrencyResults,
  resolveOverlaySelection,
  overlayFieldGuides,
  overlayMapRisks,
  journalSessionBar,
  overlayUpgradeGoalCard,
  overlayVerdict,
  overlayCurrencyPopular,
  overlayQuickBagInner,
  overlayQuickBagLogPayload,
  type OverlayMarketData,
} from '../src/overlay'
import { saveUpgradeGoals, type UpgradeGoal } from '../src/upgrade-goal'

const observedAt = Date.now() - 60 * 60 * 1000

function installCompass(t: TestContext) {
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
  const snapshot: BuildCompassSnapshot = {
    id: 'test-build', name: 'Frost Step', className: 'Ranger', ascendancy: 'Deadeye', level: 21,
    mainSkill: 'Lightning Arrow', dirty: true, updatedAt: observedAt, calculatedAt: observedAt,
    dps: 0.907548, life: 2649.62, es: 55, ehp: 427.62, spiritFree: -5, str: 20, dex: 16, int: 15,
    resistances: { fire: 75, fireCap: 75, cold: 40, coldCap: 75, lightning: 25, lightningCap: 75, chaos: 5, chaosCap: 75 },
    uncappedResistances: { fire: 90, cold: 40, lightning: 25, chaos: 5 },
    equippedCount: 5, totalCoreSlots: 9, emptyCoreSlots: ['Boots'], unspentPassives: 2, unspentAscendancy: 1,
    noteExcerpt: 'Look for <Cold Resistance> boots.',
    alerts: [{ tone: 'is-warn', title: 'Spend your passive points', detail: '2 passive points are available.' }],
  }
  saveBuildCompassSnapshot(snapshot)
  return snapshot
}

test('Currency warns about the actual stale rate on screen and in copied conversions', () => {
  const now = Date.now()
  const league = 'Converter Test'
  const quote = (name: string, price: number) => ({ id: name.toLowerCase(), name, price, trend: [] })
  const currency = {
    league, category: 'Currency' as const, primary: 'exalted', primary_name: 'Exalted Orb',
    observed_at: now - 3 * 3600000, valid_until: now - 1000,
    quotes: [quote('Chaos Orb', 2)],
  }
  const fragments = {
    league, category: 'Fragments' as const, primary: 'exalted', primary_name: 'Exalted Orb',
    observed_at: now - 60000, valid_until: now + 3600000,
    quotes: [quote('Breachstone', 100)],
  }
  const data: OverlayMarketData = { league, market: null, loading: false, snapshots: [currency, fragments] }
  const direct = overlayConversionReadout('Breachstone', 'Exalted Orb', 1, data)
  assert.doesNotMatch(direct, /Stale cached rate/)
  assert.match(overlayConversionReadout('Breachstone', 'Chaos Orb', 1, data), /Stale cached rate/)
  assert.match(overlayConversionCopyText('Chaos Orb', 'Breachstone', 1, data) ?? '', /Stale cached rate in Converter Test/)
  assert.doesNotMatch(overlayConversionReadout('Chaos Orb', 'Chaos Orb', 1, data), /Stale cached rate/)
  const fromDirectory = overlayCurrencyResults('Breachstone', data, 'Chaos Orb', '')
  assert.match(fromDirectory, /overlay-row-source is-stale/)
  const card = overlayCurrencyCard('Breachstone', 1, data, 'Chaos Orb')
  assert.match(card, /Chaos<\/span><small class="tri-rate-stale"/)
  assert.doesNotMatch(card, /Exalted<\/span><small class="tri-rate-stale"/)
})

function bundle(): OverlayMarketData {
  const snapshot: EconomySnapshot = {
    league: 'Test League',
    category: 'Currency',
    primary: 'exalted',
    primary_name: 'Exalted Orb',
    observed_at: observedAt,
    valid_until: observedAt + 2 * 60 * 60 * 1000,
    quotes: [
      { id: 'divine', name: 'Divine Orb', price: 200, trend: [] },
      { id: 'chaos', name: 'Chaos Orb', price: 0.1, trend: [] },
    ],
  }
  return { market: null, snapshots: [snapshot], league: 'Test League' }
}

test('Build shows the Run Compass without upgrade goals or manual checkpoints', t => {
  installCompass(t)
  const html = overlayBody(null, 'build', null, decodeState(null))
  assert.match(html, /overlay-grid is-build.*Run Compass.*Draft.*Frost Step.*Level 21 · Ranger · Deadeye · Lightning Arrow/)
  assert.match(html, /overlay-compass-title.*gem-art[^"]*has-poe2-art.*poe2-art-gem.*Frost Step/)
  assert.match(html, /PoB2 calculated 1h ago/)
  assert.match(html, /<svg class="compass-rings".*Cold Resistance: 40% \/ 75%/)
  assert.match(html, /75% cap · \+15%/)
  assert.match(html, /DPS<\/span><strong>0\.91<\/strong>.*Life<\/span><strong>2,650<\/strong>.*ES<\/span><strong>55<\/strong>.*EHP<\/span><strong>427\.6<\/strong>.*Spirit<\/span><strong>-5<\/strong>.*Unspent pts<\/span><strong>3/)
  assert.match(html, /Pinned Build Note.*Look for &lt;Cold Resistance&gt; boots/)
  assert.match(html, /Core gear.*5 \/ 9 equipped.*Boots empty/)
  assert.match(html, /Next Priorities.*data-action="overlay-page:builds".*is-warn.*Spend your passive points.*2 passive points are available/)
  assert.doesNotMatch(html, /No active upgrade goals or checkpoints|Build Checkpoints/)
})

test('Build retains upgrade goal actions and manual checkpoint filters alongside the Run Compass', t => {
  const compass = installCompass(t)
  assert.equal(saveUpgradeGoals([{
    id: 'cold-boots', buildId: compass.id, buildName: compass.name, loadout: 'Default', slot: 'Boots', league: 'Standard',
    budgetAmount: 5, budgetCurrency: 'Exalted Orb', requirements: [], updatedAt: observedAt,
  }]), true)
  const state = decodeState(null)
  state.build = { name: 'Manual route', goals: [
    { id: 'gear-step', category: 'Gear', label: 'Equip new boots', done: false },
    { id: 'gem-step', category: 'Gem', label: 'Level the main skill', done: false },
  ] }
  const html = overlayBody(null, 'build', null, state, undefined, undefined, null, '', '', { buildFilter: 'Gear' })
  assert.match(html, /overlay-build-left.*Run Compass.*overlay-build-right.*Pinned Build Note.*Next Priorities.*Active Upgrade Goals.*overlay-goal-trade:cold-boots.*overlay-goal-planner/)
  assert.doesNotMatch(html.split('overlay-build-right')[0], /Active Upgrade Goals/)
  assert.match(html, /overlay-goal-card"><span class="gear-art[^"]*has-poe2-art.*poe2-sprite/)
  assert.match(html, /Build Checkpoints.*overlay-build-filter:Gear" aria-pressed="true".*overlay-check-goal:gear-step.*Equip new boots/)
  assert.doesNotMatch(html, /overlay-check-goal:gem-step/)
})

test('Item leads with a first baseline action, estimated build fit and compact active price filters', t => {
  installCompass(t)
  const state = decodeState(null)
  const item = parseItem(SAMPLE_ITEM)
  const draft = buildPriceCheckDraft(item, 'Test League')
  draft.corrupted = 'no'
  const priceCheck: PriceCheckViewModel = {
    prefix: 'ov-pc', mode: 'compact', draft, leagues: [], loading: false, dirty: false, filtersOpen: false,
    cooldownRemainingSecs: 0, desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  }
  const html = overlayBody(SAMPLE_ITEM, 'item', null, state, undefined, undefined, null, '', '', { priceCheck })
  assert.match(html, /id="overlay-verdict".*No equipped Boots baseline saved.*data-action="overlay-save-baseline".*Save as baseline/)
  assert.match(html, /Build Fit Estimate.*data-action="overlay-compare-planner".*Quick estimate vs Frost Step · before gear swap/)
  assert.match(html, /Level shortfall 4.*Dexterity shortfall 3.*Intelligence shortfall 4/)
  assert.match(html, /Cold: covers 8% of 35% gap.*Lightning: covers 29% of 50% gap/)
  assert.match(html, /overlay-item-quickbar.*overlay-quick-price.*Price Check <kbd>P<\/kbd>.*Trade<\/span><kbd aria-hidden="true">T<\/kbd>.*Open in Lumina \[W\].*Copy Criteria \[C\]/)
  assert.match(html, /Filters [(][0-9]+[)].*pc-active-summary.*Instant Buyout · Fair.*Move Speed 18–22%.*Ele Res 40–50%/)
  assert.match(html, /pc-active-summary.*Life.*63–81/)
  assert.match(html, /overlay-info-card.*Item Info.*PoE2DB/)
  assert.doesNotMatch(html, /Market &amp; Tools|Stat Summary|Compare Item|class="overlay-compare-cta"/)
  for (const action of ['overlay-trade-search', 'overlay-workbench', 'overlay-criteria']) {
    assert.equal(html.split('data-action="' + action + '"').length, 2, action)
  }
  assert.doesNotMatch(html, /pc-filter-builder/)
  assert.doesNotMatch(renderPriceCheckPanel({ ...priceCheck, mode: 'full', prefix: 'wb-pc' }), /pc-active-summary/)
  const loading = overlayBody(SAMPLE_ITEM, 'item', null, state, undefined, undefined, null, '', '', { priceCheck: { ...priceCheck, loading: true } })
  assert.match(loading, /data-action="overlay-quick-price" aria-disabled="true">.*overlay-quick-price-loading">Searching…<\/span><\/button>/)
  assert.match(loading, /data-action="ov-pc-cancel" data-overlay-quick-cancel>.*?Cancel \[Esc\]/)
  assert.match(html, /data-action="ov-pc-cancel" data-overlay-quick-cancel hidden/)
  assert.match(html, /id="overlay-price-check-status" class="sr-only" role="status" aria-atomic="true"><\/div><div id="overlay-price-check">/)
  assert.match(html, /data-action="overlay-clear-item" aria-label="Clear captured item"/)
  assert.match(html, /data-action="overlay-trade-search" title="Open PoE2 Trade [(]T[)]"/)
  assert.equal(addFirstBaseline(state, item), true)
  assert.equal(addFirstBaseline(state, parseItem(SAMPLE_ITEM.replace('Bramble Pace', 'Another Pair'))), false)
  const savedVerdict = overlayVerdict(item, state)
  assert.match(savedVerdict, /Matches saved baseline \(Slot 1\)/)
  assert.doesNotMatch(savedVerdict, /Save as baseline|Build Fit Estimate/)
})

test('empty Item shows the configured shortcut and sample without repeating navigation', () => {
  const state = { ...decodeState(null), shortcut: 'Ctrl+Alt+I' }
  const html = overlayBody(null, 'item', null, state)
  assert.match(html, /Copy an item first.*<kbd>Ctrl\+C<\/kbd>.*<kbd>Ctrl\+Alt\+I<\/kbd>/)
  assert.match(html, /data-action="overlay-try-sample".*Try sample item/)
  assert.match(html, /overlay-capture-steps/)
  assert.doesNotMatch(html, /overlay-start-tabs|class="overlay-footer"/)
  assert.equal(html.match(/data-action="close-overlay"/g)?.length, 1)
  assert.equal(html.match(/data-action="overlay-tab:currency"/g)?.length, 1)
  const disabled = overlayBody(null, 'item', null, { ...state, shortcut: '' })
  assert.match(disabled, /Enable the item shortcut in Settings/)
  assert.doesNotMatch(disabled, /Ctrl\+Q/)
  const history = overlayBody(null, 'item', 'Oriath Harbour', state, undefined, undefined, null, '', '', {
    historyItems: [{ id: 'abc:1', active: false, name: '<Boots>', itemClass: 'Boots', rarity: 'Rare' }],
  })
  assert.match(history, /overlay-history-pick:abc%3A1.*&lt;Boots&gt;/)
  assert.match(history, /hud-zone.*Oriath Harbour/)
})

test('Currency ticker shows headline rates next to trends and card provenance keeps fallback display-only', () => {
  const cached = bundle()
  cached.snapshots[0].quotes[0].trend = [-2, 0, 2]
  const ticker = overlayCurrencyPopular(cached, 'Exalted Orb', 'Divine Orb')
  assert.match(ticker, /overlay-pop-name"[^>]*>Divine Orb<.*overlay-pop-rate" title="200 Ex">200 <span class="money-unit" role="img" title="Exalted Orb".*<svg.*trend-delta/)
  const fresh = overlayCurrencyCard('Divine Orb', 1, cached, 'Exalted Orb')
  assert.match(fresh, /Market price provenance.*poe\.ninja.*Observed 1h ago/)
  assert.doesNotMatch(fresh, />Stale<|Showing Test League/)

  const fallback = { ...cached, league: 'Forbidden Rites' }
  cached.snapshots[0].league = 'Standard'
  cached.snapshots[0].observed_at = Date.now() - 3 * 60 * 60 * 1000
  const html = overlayCurrencyCard('Divine Orb', 1, fallback, 'Exalted Orb')
  assert.match(html, /poe\.ninja.*Observed 3h ago.*is-warn is-compact">Stale.*Showing Standard — no rate in Forbidden Rites/)
  assert.match(html, /id="overlay-currency-rates".*>200</)
  assert.match(overlayCurrencyRatesHtml('Divine Orb', 2, fallback, 'Exalted Orb'), />400</)
  assert.match(html, /aria-label="Missing conversion">—<\/strong>/)
  assert.doesNotMatch(html, /data-action="overlay-copy-value"/)
  assert.match(overlayCurrencyCard('Divine Orb', 1, null, 'Exalted Orb'), />Offline catalog</)

  const hour = Math.floor(Date.now() / 3_600_000) * 3600
  const official: OverlayMarketData = { league: 'Standard', snapshots: [], market: {
    observed_at: hour, missing_hours: 0, saved: true, warning: 'Cached feed', markets: [
      { hour, league: 'Standard', from: 'CurrencyModValues', to: 'CurrencyAddModToRare', from_volume: 10, to_volume: 2000 },
    ],
  } }
  assert.match(overlayCurrencyCard('Divine Orb', 1, official, 'Exalted Orb'), /Market price provenance.*GGG Exchange.*Observed .*is-warn is-compact">Stale/)
})

test('Currency trend and history use the observed Exchange pair when the default currency differs', () => {
  const hour = Math.floor(observedAt / 3_600_000) * 3600
  const official: OverlayMarketData = {
    league: 'Standard', snapshots: [], market: {
      observed_at: hour, missing_hours: 0, saved: true, warning: null,
      names: { omen: 'Omen of Dextral Erasure', ex: 'Exalted Orb', ch: 'Chaos Orb' },
      markets: [
        { hour: hour - 3600, league: 'Standard', from: 'omen', to: 'ex', from_volume: 10, to_volume: 1000 },
        { hour, league: 'Standard', from: 'omen', to: 'ex', from_volume: 10, to_volume: 2627 },
        { hour, league: 'Standard', from: 'ex', to: 'ch', from_volume: 1000, to_volume: 200 },
      ],
    },
  }
  const html = overlayCurrencyCard('Omen of Dextral Erasure', 1, official, 'Chaos Orb')
  const cells = html.split(/<div class="tri-cell(?: is-default)?">/).slice(1, 4)
  assert.match(cells[0], />Exalted<.*class="tri-cell-trend".*\+162\.7%.*<svg/)
  assert.match(cells[1], />Chaos<.*>52\.54</)
  assert.doesNotMatch(cells[1], /tri-cell-trend/)
  assert.doesNotMatch(cells[2], /tri-cell-trend/)
  const history = html.split('class="overlay-history-box"')[1] ?? ''
  assert.match(history, /class="overlay-history-meta".*>Exalted<.*Low 100 · High 262\.7/)
  assert.match(history, /class="history-callout"><strong>262\.7<\/strong>/)
})

test('Enter releases keyboard focus from the overlay Field Guide search and Currency amount', async t => {
  class Input {
    blurred = false
    dataset = {}
    constructor(readonly id: string, readonly type: string) {}
    matches() { return true }
    closest() { return null }
    blur() { this.blurred = true }
  }
  const overlayWindow = new EventTarget()
  const root = Object.assign(new EventTarget(), { querySelectorAll: () => [] })
  const globals = {
    window: overlayWindow,
    document: { querySelector: () => root, body: { classList: { add() {} } } },
    HTMLElement: Input,
    HTMLInputElement: Input,
  }
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  await import('../src/inspector')

  for (const [input, isComposing, released] of [
    [new Input('overlay-field-query', 'search'), false, true],
    [new Input('overlay-stack-qty', 'number'), false, true],
    [new Input('overlay-field-query', 'search'), true, false],
    [new Input('unrelated-input', 'text'), false, false],
  ] as const) {
    const event = new Event('keydown', { cancelable: true })
    Object.defineProperties(event, { target: { value: input }, key: { value: 'Enter' }, isComposing: { value: isComposing } })
    overlayWindow.dispatchEvent(event)
    assert.equal(input.blurred, released, input.id)
    assert.equal(event.defaultPrevented, released, input.id)
  }
})

test('Currency ticker abbreviates large rates and keeps the exact values available', () => {
  const cached = bundle()
  const mirror = { id: 'mirror', name: 'Mirror of Kalandra', price: 3_068_635.25, trend: [-3, 0, 4] }
  const fracture = { id: 'fracture', name: 'Fracturing Orb', price: 125_000, trend: [] }
  cached.snapshots[0].quotes.push(mirror, fracture)
  const ticker = overlayCurrencyPopular(cached, 'Exalted Orb', mirror.name, [mirror.name])
  const mirrorRow = ticker.match(/<div class="overlay-pop-row active">(.*?)<\/div>/)?.[1] ?? ''
  const fullMirror = mirror.price.toLocaleString()
  assert.ok(mirrorRow.includes(`title="${fullMirror} Ex">3.07M <span class="money-unit" role="img" title="Exalted Orb"`))
  assert.match(mirrorRow, /<svg[^>]*width="44".*trend-delta.*overlay-star-btn is-pinned[^>]*>★<\/button>/)
  assert.ok(ticker.includes(`title="${fracture.price.toLocaleString()} Ex">125k <span class="money-unit" role="img" title="Exalted Orb"`))

  const card = overlayCurrencyCard(mirror.name, 1, cached, 'Exalted Orb')
  assert.ok(card.includes(`class="tri-val">${fullMirror}</strong>`))
})

test('Field Guide offers log setup when no area is available', () => {
  const state = decodeState(null)
  const html = overlayBody(null, 'field', null, state)
  assert.match(html, /Area tracking off.*data-action="overlay-page:settings".*auto-highlight campaign rewards in your current zone.*Connect Client\.txt/)
  assert.doesNotMatch(overlayBody(null, 'field', 'The Khari Crossing', state), /Area tracking off|Connect Client\.txt/)
})

test('overlay sources keep dashboard WebP artwork out of the HUD', () => {
  const atlases = ['currency-icons.webp', 'gem-art.webp', 'item-art-square.webp', 'item-art-tall.webp', 'item-art-wide.webp']
  for (const path of ['overlay.ts', 'styles.css', 'theme.css', 'build-compass.ts']) {
    const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
    const urls = source.match(/[\w-]+\.webp\b/gi) ?? []
    assert.deepEqual(urls.sort(), path === 'styles.css' ? atlases : [], path)
  }
})

test('overlay item cards and capture history render official art from the shared atlases', () => {
  const currency = 'Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20'
  const gear = 'Item Class: Bows\nRarity: Rare\nGale String\nDualstring Bow\n--------\nItem Level: 80'
  const unique = 'Item Class: Helmets\nRarity: Unique\nGoldrim\nFelt Cap\n--------\nItem Level: 10'
  const gem = 'Item Class: Skill Gems\nRarity: Gem\nLightning Arrow\n--------\nLevel: 10'
  const saved = decodeState(null)
  const render = (raw: string) => overlayBody(raw, 'item', null, saved)
  assert.match(render(currency), /item-title currency has-visual.*rarity-currency.*currency-art/)
  assert.match(render(gear), /item-title rare has-visual.*has-poe2-art art-tall.*poe2-sprite poe2-art-tall/)
  assert.match(render(unique), /item-title unique has-visual.*has-poe2-art art-sq.*poe2-sprite poe2-art-sq/)
  assert.match(render(gem), /item-title gem has-visual.*gem-art.*has-poe2-art.*poe2-sprite poe2-art-gem/)

  const history = overlayBody(null, 'item', null, saved, undefined, undefined, null, '', '', {
    historyCount: 1, historyOpen: true,
    historyItems: [{ id: 'bow', name: 'Gale String', base: 'Dualstring Bow', rarity: 'Rare', itemClass: 'Bows', active: false }],
  })
  assert.match(history, /overlay-history-pick:bow.*gear-art is-sm.*has-poe2-art.*Gale String/)
  assert.match(history, /Copy an item first/)
})

test('Currency renders official art across its directory, converter, and bag', () => {
  const saved = decodeState(null)
  const html = overlayBody(null, 'currency', null, saved, undefined, undefined, null, '', '', {
    selected: 'Divine Orb',
    bundle: bundle(),
    recentCurrencies: ['Chaos Orb'],
    quickBag: { open: true, items: [{ name: 'Divine Orb', quantity: 2 }] },
  })
  for (const term of ['Omen', 'Essence', 'Fragment', 'Soul Core', 'Rune', 'Catalyst', 'Breach']) {
    assert.match(html, new RegExp('data-action="overlay-cat:' + encodeURIComponent(term) + '"[^>]*><span class="currency-icon"[^>]*><span class="currency-art"'))
  }
  assert.match(html, /Popular Currencies.*orb-emblem[^"]*has-official-art.*currency-art/)
  assert.match(html, /Recently Viewed.*orb-emblem[^"]*has-official-art.*currency-art/)
  assert.match(html, /Recently Viewed.*Quick Reference.*Vaal Orb.*Omen of Whittling.*Greater Essence of Haste.*Ancient Crisis Fragment/)
  assert.match(html, /overlay-default-currency:Exalted Orb"[^>]*><span class="currency-icon"[^>]*><span class="currency-art"/)
  assert.match(html, /overlay-hero-currency"><span class="orb-emblem orb-divine is-lg has-official-art".*currency-art/)
  const rateHeaders = [...html.matchAll(/<span class="tri-cell-head" data-no-poe-terms><span class="currency-icon"[^>]*><span class="currency-art"[^>]*><\/span><\/span>([^<]+)<\/span>/g)]
  assert.deepEqual(rateHeaders.map(([, label]) => label), ['Exalted', 'Chaos', 'Divine'])
  assert.match(html, /Pair Converter.*conv-main.*has-official-art.*overlay-quick-bag.*overlay-bag-chip.*has-official-art/)
  assert.match(overlayCurrencyResults('Divine', bundle(), 'Exalted Orb', 'Divine Orb'), /has-official-art.*currency-art/)
  assert.match(overlayCurrencyCard('Goldrim', 1, null, 'Exalted Orb'), /has-official-art.*poe2-sprite poe2-art-sq/)
  assert.match(overlayCurrencyCard('Lightning Arrow', 1, null, 'Exalted Orb'), /has-official-art.*poe2-sprite poe2-art-gem/)
})

test('HUD only exposes the three current tabs and gives Breach its own catalog shortcut', () => {
  const html = overlayBody(null, 'currency', null, decodeState(null), undefined, undefined, null, 'Breach')
  assert.deepEqual([...html.matchAll(/data-action="overlay-tab:([^"]+)"/g)].map(([, name]) => name), ['item', 'currency', 'field'])
  assert.match(html, /data-action="overlay-cat:Breach"/)
  assert.match(html, /data-action="overlay-page:economy"[^>]*>.*Open PoE Ninja/)
  assert.doesNotMatch(html, /overlay-page:exchange/)
  assert.match(html, /More categories.*overlay-cat:Delirium.*overlay-cat:Abyss.*overlay-cat:Expedition/)
  assert.match(html, /Breach \(29\).*Breach Splinter.*Breachstone/)
  assert.deepEqual(resolveOverlaySelection('Breach', '', null, null).results.map(r => r.category), Array(29).fill('Breach'))
  assert.equal(resolveOverlaySelection('Rune', '', null, null).results.length, 150)
  assert.ok(resolveOverlaySelection('Catalyst', '', null, null).results.some(r => r.name === 'Reaver Catalyst'))

})

test('Currency category aliases browse full groups and safely merge current-league cached entries', () => {
  const names = (query: string, data: OverlayMarketData | null = null) =>
    resolveOverlaySelection(query, '', null, data).results.map(row => row.name)
  for (const [a, b] of [
    ['Omen', ' Omens '], ['Catalyst', 'CATALYSTS'], ['Rune', 'Runes'],
    ['Soul Core', 'SoulCores'], ["Atziri's Temple", "Atziri\u2019s Temple"], ['Currency', 'Basic currency'],
  ]) assert.deepEqual(names(a), names(b), a)
  assert.ok(!names('Omens').includes("Uhtred's Omen"))
  assert.ok(names('Catalysts').includes('Reaver Catalyst'))
  assert.ok(names('Currency').includes('Exalted Orb'))
  assert.ok(names('Runes').length > 100)
  assert.ok(names('Delirium').includes('Simulacrum Splinter'))

  const data = bundle()
  const [base] = data.snapshots
  const quote = (name: string, variant?: string) => ({ id: name, name, price: 1, trend: [], variant })
  data.snapshots = [...data.snapshots,
    { ...base, category: 'Breach', quotes: [
      quote('Fresh Fixture Catalyst'), quote('Reaver Catalyst'), quote('Variant-Only Fixture Catalyst', 'variant'),
    ] },
    { ...base, category: 'Breach', league: 'Another League', quotes: [quote('Off-League Fixture Catalyst')] },
  ]
  for (const query of ['Catalysts', 'Breach']) {
    const available = names(query, data)
    assert.ok(available.includes('Fresh Fixture Catalyst'))
    assert.equal(available.filter(name => name === 'Reaver Catalyst').length, 1)
    assert.ok(!available.includes('Off-League Fixture Catalyst'))
    assert.ok(!available.includes('Variant-Only Fixture Catalyst'))
  }
  assert.match(overlayCurrencyResults('Orb', null, 'Exalted Orb', ''), /Top matches \(up to 24\)/)
})

test('the test script includes all TypeScript suites and the economy proxy suite', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const tsTests = readdirSync(new URL('./', import.meta.url)).filter(name => name.endsWith('.test.ts'))
  assert.ok(scripts.test.includes('services/economy-proxy.test.mjs'))
  for (const name of tsTests) assert.ok(scripts.test.split(/\s+/).includes('tests/' + name), name)
})

test('quick bag logs keep unpriced rows explicit and use the observation time', () => {
  const items = [{ name: 'Divine Orb', quantity: 2 }, { name: 'Unlisted Curio', quantity: 3 }]
  const payload = overlayQuickBagLogPayload(items, bundle(), 'Exalted Orb')
  assert.ok(payload)
  assert.equal(payload.currency, 'Exalted Orb')
  assert.equal(payload.amount, 400)
  assert.equal(payload.league, 'Test League')
  assert.equal(payload.observedAt, observedAt)
  assert.match(payload.text, /2 items \(1 unpriced excluded\)$/)

  const complete = overlayQuickBagLogPayload([{ name: 'Divine Orb', quantity: 1 }], bundle(), 'Exalted Orb')
  assert.equal(complete?.text, 'Quick bag · 1 item')
})

test('quick bag totals mark lower bounds when rows have no observed rate', () => {
  const html = overlayQuickBagInner('Divine Orb', 1, bundle(), 'Exalted Orb', false,
    [{ name: 'Divine Orb', quantity: 1 }, { name: 'Unlisted Curio', quantity: 1 }])
  assert.match(html, /is-partial/)
  assert.match(html, /≥ 200/)
  assert.match(html, /1 item has no cached rate/)

  const full = overlayQuickBagInner('Divine Orb', 1, bundle(), 'Exalted Orb', false, [{ name: 'Divine Orb', quantity: 1 }])
  assert.doesNotMatch(full, /is-partial|≥/)
})

test('popular currencies never hide pinned entries', () => {
  const pins = ['Vaal Orb', 'Regal Orb', 'Orb of Alchemy', 'Orb of Chance', 'Divine Orb', 'Chaos Orb', 'Exalted Orb', 'Orb of Annulment']
  const html = overlayCurrencyPopular(bundle(), 'Exalted Orb', 'Divine Orb', pins)
  assert.equal(html.match(/class="overlay-pop-row/g)?.length, pins.length)
  const fewPins = overlayCurrencyPopular(bundle(), 'Exalted Orb', 'Divine Orb', ['Vaal Orb'])
  assert.equal(fewPins.match(/class="overlay-pop-row/g)?.length, 6)
})

test('a swapped converter keeps its direction when the card re-renders', () => {
  const html = overlayCurrencyCard('Divine Orb', 1, bundle(), 'Exalted Orb', false, false, [], 'Divine Orb', 7, undefined, 'Exalted Orb')
  assert.doesNotMatch(html, /<select\b|role="menu"/)
  assert.match(html, /id="overlay-conv-from-btn"[^>]*data-action="overlay-conv-menu:from"[^>]*aria-label="Source currency: Exalted Orb" aria-haspopup="menu" aria-expanded="false"><span>Exalted Orb<\/span>/)
  assert.match(html, /id="overlay-conv-to-btn"[^>]*data-action="overlay-conv-menu:to"[^>]*aria-label="Target currency: Divine Orb" aria-haspopup="menu" aria-expanded="false"><span>Divine Orb<\/span>/)
  assert.match(html, /<div class="conv-main"><span class="conv-source"><span class="orb-emblem orb-exalted[^>]*>.*?<\/span><b>1<\/b> Exalted Orb buys<\/span>/)
  assert.match(html, /<b>1<\/b> Exalted Orb buys<\/span> <span class="conv-target"><strong class="conv-total">0\.005 Divine Orb<\/strong><span class="orb-emblem orb-divine[^"]*"[^>]*>.*?data-action="overlay-copy-conv"[^>]*>.*?<\/button><\/span><\/div>/)
  assert.match(html, /1 Exalted Orb buys 0\.005 Divine Orb/)
  assert.match(overlayConversionCopyText('Exalted Orb', 'Divine Orb', 1, bundle()) ?? '', /^1 Exalted Orb ≈ 0\.005 Divine Orb/)
  assert.match(html, /aria-label="Swap conversion direction: currently Exalted Orb to Divine Orb"/)
  assert.match(html, /class="conv-meta">poe\.ninja estimate \u00b7 Test League<\/small>/)
  assert.doesNotMatch(html, /class="conv-meta">[^<]*Observed/)

  const missing = overlayCurrencyCard('Unpriced Relic', 1, bundle(), 'Exalted Orb', false)
  assert.match(missing, /<div class="conv-main conv-missing"><span class="conv-source"><span class="orb-emblem orb-generic[^>]*>.*?<\/span><b>1<\/b> Unpriced Relic →<\/span>/)
  assert.match(missing, /class="conv-target"><span>Exalted Orb<\/span><span class="orb-emblem orb-exalted[^"]*"[^>]*>.*?aria-label="Missing conversion">—<\/strong><\/span><\/div>/)

  const fresh = overlayCurrencyCard('Divine Orb', 1, bundle(), 'Exalted Orb', false)
  assert.match(fresh, /id="overlay-conv-from-btn"[^>]*data-currency="Divine Orb"/)
})

test('Currency opens one in-DOM converter menu and retains the swapped pair', () => {
  for (const side of ['from', 'to'] as const) {
    const other = side === 'from' ? 'to' : 'from'
    const current = side === 'from' ? 'Exalted Orb' : 'Divine Orb'
    const label = side === 'from' ? 'Source currency' : 'Target currency'
    const html = overlayBody(null, 'currency', null, decodeState(null), undefined, undefined, null, '', '', {
      selected: 'Divine Orb', defaultCurrency: 'Exalted Orb', quantity: 2, bundle: bundle(),
      convertFrom: 'Exalted Orb', convertTo: 'Divine Orb', convMenuOpen: side,
    })
    assert.doesNotMatch(html, /<select\b/)
    assert.match(html, new RegExp(`id="overlay-conv-${side}-btn"[^>]*aria-expanded="true" aria-controls="overlay-conv-${side}-menu"`))
    assert.match(html, new RegExp(`id="overlay-conv-${side}-menu" class="overlay-conv-menu" role="menu" aria-label="${label}"`))
    assert.match(html, new RegExp(`role="menuitemradio" tabindex="-1" aria-checked="true" data-action="overlay-conv-pick:${side}:${encodeURIComponent(current)}">${current}<`))
    assert.match(html, new RegExp(`role="menuitemradio" tabindex="-1" aria-checked="false" data-action="overlay-conv-pick:${side}:Chaos%20Orb">Chaos Orb<`))
    assert.doesNotMatch(html, new RegExp(`id="overlay-conv-${other}-menu"|data-action="overlay-conv-pick:${other}:`))
    assert.match(html, /aria-label="Swap conversion direction: currently Exalted Orb to Divine Orb"/)
    assert.match(html, /<b>2<\/b> Exalted Orb buys.*0\.01 Divine Orb/)
  }
})

test('plain observations use a neutral verdict instead of an upgrade tone', () => {
  const ring = parseItem('Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\nItem Level: 80\n--------\n+30% to Fire Resistance')
  const verdict = overlayVerdict(ring, decodeState(null))
  assert.match(verdict, /verdict-banner is-info/)
  const currency = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20')
  assert.match(overlayVerdict(currency, decodeState(null)), /verdict-banner is-info/)
  const corrupted = parseItem('Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\n+30% to Fire Resistance\n--------\nCorrupted')
  assert.match(overlayVerdict(corrupted, decodeState(null)), /verdict-banner is-warn/)
})

test('Field Guide previews nine cards and preserves the option to show every match', () => {
  const state = decodeState(null)
  const unclaimed = guides.filter(isTrackedReward).length
  assert.equal((overlayFieldGuides(null, state).match(/<article\b/g) ?? []).length, 9)
  const html = overlayFieldGuides(null, state, '', 'unclaimed')
  assert.equal((html.match(/<article\b/g) ?? []).length, 9)
  assert.ok(html.includes('+' + (unclaimed - 9) + ' more matches'))
  assert.match(html, /data-action="overlay-field-more"/)
  const expanded = overlayFieldGuides(null, state, '', 'unclaimed', true)
  assert.equal((expanded.match(/<article\b/g) ?? []).length, unclaimed)
  assert.match(expanded, /data-action="overlay-field-less"/)
})

test('legacy overlay sizes open the same Large tabs with saved preferences and no size controls', () => {
  const stored = {
    shortcut: 'Ctrl+Alt+I',
    pinned: [guides[0].id],
    campaigns: [{ id: 'ranger', name: 'Ranger', checked: [guides[0].id] }],
    campaignId: 'ranger',
    keepRecentItems: false,
  }
  const large = decodeState(JSON.stringify({ ...stored, overlaySize: 'large' }))
  for (const overlaySize of ['small', 'medium']) {
    const state = decodeState(JSON.stringify({ ...stored, overlaySize }))
    assert.deepEqual(state, large)
    assert.equal(state.campaignId, 'ranger')
    assert.deepEqual(state.pinned, stored.pinned)
    assert.equal(state.keepRecentItems, false)
    for (const tab of ['item', 'currency', 'field', 'build'] as const) {
      const html = overlayBody(null, tab, null, state)
      assert.equal(html, overlayBody(null, tab, null, large))
      assert.doesNotMatch(html, /overlay-size-pills|data-overlay-size|aria-label="Overlay size"/)
    }
  }
  const previousTab = view.settingsTab
  try {
    view.settingsTab = 'overlay'
    const html = settings()
    assert.match(html, /Default trade currency/)
    assert.doesNotMatch(html, /Overlay size|overlay-size:/)
  } finally {
    view.settingsTab = previousTab
  }
})

test('formatTriRate preserves useful significant digits for small inverse rates without losing zero or missing states', () => {
  assert.equal(formatTriRate(7285), '7,285')
  assert.equal(formatTriRate(1 / 7285), '0.000137')
  assert.equal(formatTriRate(1 / 200), '0.005')
  assert.equal(formatTriRate(1 / 1000), '0.001')
  assert.equal(formatTriRate(0), '0')
  assert.equal(formatTriRate(undefined), '—')
  assert.equal(formatTriRate(-5), '—')
  assert.equal(formatTriRate(0.00001), '1.0e-5')
})

test('overlay never emits dead overlay-page:items links across any tab', () => {
  const saved = decodeState(null)
  for (const tab of ['item', 'currency', 'field', 'build'] as const) {
    const html = overlayBody(null, tab, 'The Khari Crossing', saved, undefined, undefined, null)
    assert.doesNotMatch(html, /overlay-page:items/)
  }
})

test('matchingUpgradeGoals and overlayUpgradeGoalCard check slot fit, pass/fail pills, and saved state', () => {
  const ring = parseItem([
    'Item Class: Rings',
    'Rarity: Rare',
    'Storm Band',
    'Ruby Ring',
    '--------',
    'Item Level: 80',
    '--------',
    '+36% to Fire Resistance',
    '+18% to Cold Resistance',
  ].join('\n'))
  const bootsGoal: UpgradeGoal = {
    id: 'goal-boots',
    buildId: 'b1',
    buildName: 'Lightning Deadeye',
    loadout: 'Mapping',
    slot: 'Boots',
    league: 'Standard',
    budgetAmount: 20,
    budgetCurrency: 'Exalted Orb',
    requirements: [{ key: 'MovementSpeed', min: 25 }],
    updatedAt: 1000,
  }
  const ringGoal: UpgradeGoal = {
    id: 'goal-ring2',
    buildId: 'b1',
    buildName: 'Lightning Deadeye',
    loadout: 'Mapping',
    slot: 'Ring 2',
    league: 'Standard',
    budgetAmount: 5,
    budgetCurrency: 'Divine Orb',
    requirements: [
      { key: 'FireResist', min: 30 },
      { key: 'ColdResist', min: 25 },
    ],
    updatedAt: 2000,
  }
  const matched = matchingUpgradeGoals(ring, [bootsGoal, ringGoal])
  assert.deepEqual(matched.map(g => g.id), ['goal-ring2'])

  const html = overlayUpgradeGoalCard(ring, [bootsGoal, ringGoal])
  assert.match(html, /Upgrade Goal Fit/)
  assert.match(html, /Ring 2/)
  assert.match(html, /is-good">✓ Fire Res ≥ \+30% \(\+36%\)/)
  assert.match(html, /is-danger">✗ Cold Res ≥ \+25% \(18\/25%\)/)
  assert.match(html, /data-action="overlay-save-goal:goal-ring2"/)
  assert.match(html, />.*Save to Goal/)

  const savedGoal: UpgradeGoal = {
    ...ringGoal,
    savedCandidates: [{
      id: 'c1',
      raw: ring.raw,
      name: ring.name,
      base: ring.base,
      rarity: ring.rarity,
      itemClass: ring.itemClass,
      savedAt: 3000,
    }],
  }
  const savedHtml = overlayUpgradeGoalCard(ring, [savedGoal])
  assert.match(savedHtml, /aria-pressed="true"/)
  assert.match(savedHtml, /Saved ✓/)
})

test('overlayMapRisks renders Ignore buttons for active risks and Restore chips for ignored risks', () => {
  const waystone = parseItem([
    'Item Class: Waystones',
    'Rarity: Rare',
    'Blood Gorge',
    'Waystone (Tier 15)',
    '--------',
    'Waystone Tier: 15',
    '--------',
    'Players cannot regenerate Life',
    'Monsters gain 35% of Physical Damage as Extra Fire Damage',
  ].join('\n'))
  const baseSaved = decodeState(null)
  const html = overlayMapRisks(waystone, baseSaved)
  assert.match(html, /High risk/)
  assert.match(html, /overlay-ignore-risk:recovery/)
  assert.match(html, /overlay-ignore-risk:damage/)

  const withIgnored = { ...baseSaved, ignoredMapRisks: ['recovery'] }
  const ignoredHtml = overlayMapRisks(waystone, withIgnored)
  assert.doesNotMatch(ignoredHtml, /overlay-ignore-risk:recovery/)
  assert.match(ignoredHtml, /overlay-unignore-risk:recovery/)
  assert.match(ignoredHtml, /Ignored for build:/)
})

test('overlaySessionBar surfaces maps per hour and currency net per hour pace badges', () => {
  const now = Date.now()
  const startedAt = now - 60 * 60_000
  const drop = { league: 'Standard', currency: 'Exalted Orb', amount: 299.855, observedAt: startedAt }
  const saved = {
    ...decodeState(null),
    session: {
      name: 'Breach Farm',
      startedAt,
      entries: [
        ...Array.from({ length: 12 }, (_, idx) => ({
          at: startedAt + (idx + 1) * 60_000,
          kind: 'map' as const,
          text: 'Map ' + (idx + 1),
        })),
        {
          at: startedAt + 15 * 60_000,
          kind: 'loot' as const,
          text: 'Drop',
          value: drop,
        },
      ],
    },
  }
  const bar = journalSessionBar(saved, 'Exalted Orb')
  assert.match(bar, /session-pace">12\.0 maps\/hr</)
  assert.match(bar, /\(\+300\/hr\)/)
  drop.amount = 4.266
  assert.match(journalSessionBar(saved), /\(\+4\.3\/hr\)/)
})

test('overlay topbar Pin, Center, and History popover isolate prior item names when closed', () => {
  const saved = decodeState(null)
  const item1 = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nItem Level: 32\n--------\n+43 to maximum Life'
  const item2 = 'Item Class: Uncut Skill Gems\nRarity: Gem\nUncut Skill Gem\n--------\nLevel: 20'

  const closed = overlayBody(item2, 'item', null, saved, undefined, undefined, null, '', '', {
    pinned: true,
    moved: true,
    historyCount: 2,
    historyOpen: false,
    historyItems: [
      { id: 'i2', name: 'Uncut Skill Gem', rarity: 'Gem', itemClass: 'Uncut Skill Gems', active: true },
      { id: 'i1', name: 'Bramble Pace', rarity: 'Rare', itemClass: 'Boots', active: false },
    ],
  })
  assert.match(closed, /overlay-pin-btn active/)
  assert.match(closed, /aria-pressed="true"/)
  assert.doesNotMatch(closed, /overlay-center-btn hidden/)
  assert.match(closed, /History \(2\)/)
  assert.doesNotMatch(closed, /Bramble Pace/)

  const opened = overlayBody(item2, 'item', null, saved, undefined, undefined, null, '', '', {
    pinned: false,
    moved: false,
    historyCount: 2,
    historyOpen: true,
    historyItems: [
      { id: 'i2', name: 'Uncut Skill Gem', rarity: 'Gem', itemClass: 'Uncut Skill Gems', active: true },
      { id: 'i1', name: 'Bramble Pace', rarity: 'Rare', itemClass: 'Boots', active: false },
    ],
  })
  assert.match(opened, /overlay-center-btn hidden/)
  assert.match(opened, /data-action="overlay-history-pick:i1"/)
  assert.match(opened, /Bramble Pace/)
})

test('settings backup panel has balanced sections without NaN and updated shortcut rows', () => {
  const prevTab = view.settingsTab
  const prevPrefs = { ...preferences }
  try {
    Object.assign(preferences, decodePreferences(null))
    view.settingsTab = 'backup'
    const html = settings()
    assert.equal(html.includes('NaN'), false)
    assert.match(html, /Export backup/)
    assert.match(html, /backup-import/)
    assert.doesNotMatch(html, /<kbd>Ctrl<\/kbd><kbd>Y<\/kbd>/)
    assert.match(html, /<kbd>Ctrl<\/kbd><kbd>K<\/kbd>/)
    assert.match(html, /Pin \/ unpin overlay/)
    assert.match(html, /<kbd>L<\/kbd>/)
    assert.match(html, /Previous \/ next captured item/)
    assert.match(html, /<kbd>\[<\/kbd><kbd>\]<\/kbd>/)
    const openSections = (html.match(/<section\b/g) ?? []).length
    const closeSections = (html.match(/<\/section>/g) ?? []).length
    assert.equal(openSections, closeSections)
  } finally {
    view.settingsTab = prevTab
    Object.assign(preferences, prevPrefs)
  }
})

test('home shortlist badge distinguishes two copies of the same unique with different rolls', () => {
  const prevShortlist = workbenchBuild.shortlist
  try {
    const rollA = 'Item Class: Rings\nRarity: Unique\nDream Fragments\nSapphire Ring\n--------\n+20% to Cold Resistance\n--------\n18% increased maximum Mana'
    const rollB = 'Item Class: Rings\nRarity: Unique\nDream Fragments\nSapphire Ring\n--------\n+20% to Cold Resistance\n--------\n25% increased maximum Mana'
    const recent = rememberItem(rememberItem([], parseItem(rollB)), parseItem(rollA))
    saveRecentItems(recent, false)
    workbenchBuild.shortlist = upsertShortlist([], parseItem(rollA))
    const html = home()
    const badges = html.match(/>Shortlisted</g) ?? []
    assert.equal(badges.length, 1)
    assert.match(html, /1\/3 shortlisted/)
  } finally {
    workbenchBuild.shortlist = prevShortlist
    saveRecentItems([], false)
  }
})

test('journal valuation separates completed exchange, trade asking, and manual sources and excludes cost rows from drop count', () => {
  const startedAt = Date.now() - 30 * 60_000
  const session = {
    name: 'Source Split',
    startedAt,
    entries: [
      {
        at: startedAt + 1000,
        kind: 'loot' as const,
        text: 'Divine Orb drop',
        value: { league: 'Standard', currency: 'Exalted Orb', amount: 150, observedAt: startedAt, source: 'exchange' as const },
      },
      {
        at: startedAt + 2000,
        kind: 'loot' as const,
        text: 'Recorded trade asking: Ring',
        value: { league: 'Standard', currency: 'Exalted Orb', amount: 40, observedAt: startedAt, source: 'trade-asking' as const },
      },
      {
        at: startedAt + 3000,
        kind: 'expense' as const,
        text: 'Craft spend',
        value: { league: 'Standard', currency: 'Exalted Orb', amount: 10, observedAt: startedAt, source: 'manual' as const },
      },
    ],
  }
  const html = journalValuation(session)
  assert.match(html, /Exchange: \+150 \(1\)/)
  assert.match(html, /Trade asking: \+40 \(1\)/)
  assert.match(html, /Manual: -10 \(1\)/)

  const entriesHtml = journalEntries(session)
  assert.match(entriesHtml, /Trade asking/)
  assert.match(entriesHtml, /Manual/)
})

test('0.1.34 regressions: overlay rate rounding, offline Quick Bag manual source, and preview showPin hiding', () => {
  const bundle: OverlayMarketData = {
    market: null,
    league: 'Standard',
    loading: false,
    snapshots: [{
      league: 'Standard',
      category: 'Currency',
      primary: 'exalted',
      primary_name: 'Exalted Orb',
      observed_at: observedAt,
      valid_until: observedAt + 3_600_000,
      quotes: [
        { id: 'divine', name: 'Divine Orb', price: 149.99999999999997, trend: [] },
        { id: 'chaos', name: 'Chaos Orb', price: 3, trend: [] },
      ],
    }],
  }
  const ratesHtml = overlayCurrencyRatesHtml('Divine Orb', 1, bundle, 'Exalted Orb')
  assert.doesNotMatch(ratesHtml, /149\.99999/)

  const offlineBag = overlayQuickBagLogPayload([{ name: 'Exalted Orb', quantity: 5 }], null, 'Exalted Orb')
  assert.ok(offlineBag)
  assert.equal(offlineBag.source, 'manual')
  assert.equal(offlineBag.amount, 5)

  const state = decodeState(null)
  const previewHtml = overlayBody(SAMPLE_ITEM, 'item', '', state, undefined, undefined, null, '', '', { showPin: false })
  assert.doesNotMatch(previewHtml, /id="overlay-pin-btn"/)
  assert.doesNotMatch(previewHtml, /<kbd>L<\/kbd> Pin/)
  const realHtml = overlayBody(SAMPLE_ITEM, 'item', '', state, undefined, undefined, null, '', '', { showPin: true })
  assert.match(realHtml, /id="overlay-pin-btn"/)
  assert.match(realHtml, /<kbd>L<\/kbd> Pin/)
})

test('Item keeps the equipment verdict in the item rail alongside the price desk', () => {
  const state = decodeState(null)
  const item = parseItem(SAMPLE_ITEM)
  const draft = buildPriceCheckDraft(item, 'Test League')
  const baseVm: PriceCheckViewModel = {
    prefix: 'ov-pc', mode: 'compact', draft, leagues: [], loading: false, dirty: false, filtersOpen: false,
    cooldownRemainingSecs: 0, desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb',
  }

  const closedHtml = overlayBody(SAMPLE_ITEM, 'item', null, state, undefined, undefined, null, '', '', { priceCheck: baseVm })
  assert.doesNotMatch(closedHtml, /overlay-grid is-item is-pc-editing/)
  assert.match(closedHtml, /overlay-col-item.*id="overlay-verdict".*overlay-col-decision.*id="overlay-price-check"/)

  const openHtml = overlayBody(SAMPLE_ITEM, 'item', null, state, undefined, undefined, null, '', '', {
    priceCheck: { ...baseVm, filtersOpen: true },
  })
  assert.match(openHtml, /overlay-grid is-item is-pc-editing/)
})

test('overlay key sheet reflects the panel and skips unavailable desktop actions', () => {
  const state = decodeState(null)
  const currency = overlayBody(SAMPLE_ITEM, 'currency', null, state, undefined, undefined, null, '', '', {showPin:false})
  assert.match(currency, /id="hud-keys" popover="auto"/)
  assert.match(currency, /Select currency/)
  assert.doesNotMatch(currency, /Toggle filters|Browse captures|Pin \/ Unpin/)
  assert.match(currency, /Ctrl\+E/)
})

test('item resistances distinguish stacked, conditional, negative and unidentified rolls', () => {
  const render = (text: string) => overlayBody(text, 'item', null, decodeState(null)).split('class="item-resists"')[1]?.split('class="item-props')[0]
  assert.match(render(SAMPLE_ITEM)!, /Lightning.*?<strong>\+29%/)
  const mixed = render(SAMPLE_ITEM + '\n-12% to Chaos Resistance\n+15% to Fire Resistance while moving')
  assert.match(mixed!, /Fire.*?<strong>Check/)
  assert.match(mixed!, /Chaos.*?<strong>-12%/)
  assert.equal(render(SAMPLE_ITEM + '\n--------\nUnidentified'), undefined)
})

test('Overlay Currency HUD includes pinned currencies in converter and links Exchange-only omens to /omens', () => {
  const hour = Math.floor(Date.now() / 3_600_000) * 3600
  const data: OverlayMarketData = {
    league: 'Conquerors of Wraeclast',
    snapshots: [],
    market: {
      names: { 'omen-whittling': 'Omen of Whittling' },
      markets: [
        { hour, league: 'Conquerors of Wraeclast', from: 'omen-whittling', to: 'CurrencyAddModToRare', from_volume: 1, to_volume: 420 },
      ],
      observed_at: hour * 1000,
      missing_hours: 0,
      saved: false,
      warning: null,
    },
  }
  const html = overlayCurrencyCard(
    'Omen of Whittling',
    1,
    data,
    'Exalted Orb',
    true,
    false,
    ['Vaal Orb', 'Fracturing Orb'],
    '',
    7,
    undefined,
    '',
    'from',
  )
  assert.match(html, /data-action="overlay-conv-pick:from:Vaal%20Orb">Vaal Orb</)
  assert.match(html, /data-action="overlay-conv-pick:from:Fracturing%20Orb">Fracturing Orb</)
  assert.match(html, /https%3A%2F%2Fpoe\.ninja%2Fpoe2%2Feconomy%2Fconquerorsofwraeclast%2Fomens/)
})

test('matchingUpgradeGoals matches Jewels, Ring 3, and Weapon Set III slots', () => {
  const jewel = parseItem([
    'Item Class: Jewels',
    'Rarity: Rare',
    'Shimmering Eye',
    'Sapphire',
    '--------',
    '10% increased Maximum Energy Shield',
  ].join('\n'))
  const ring = parseItem([
    'Item Class: Rings',
    'Rarity: Rare',
    'Iron Loop',
    'Ruby Ring',
    '--------',
    '+40 to maximum Life',
  ].join('\n'))
  const shield = parseItem([
    'Item Class: Shields',
    'Rarity: Rare',
    'Oak Wall',
    'Tower Shield',
    '--------',
    '+40 to maximum Life',
  ].join('\n'))
  const goals = [
    { id: 'g-jewel', buildId: 'b', buildName: 'B', loadout: '', slot: 'Jewel 123', league: 'Standard', budgetAmount: 10, budgetCurrency: 'Exalted Orb' as const, requirements: [], updatedAt: 1 },
    { id: 'g-ring3', buildId: 'b', buildName: 'B', loadout: '', slot: 'Ring 3', league: 'Standard', budgetAmount: 10, budgetCurrency: 'Exalted Orb' as const, requirements: [], updatedAt: 1 },
    { id: 'g-set3', buildId: 'b', buildName: 'B', loadout: '', slot: 'Weapon 2 Set 3', league: 'Standard', budgetAmount: 10, budgetCurrency: 'Exalted Orb' as const, requirements: [], updatedAt: 1 },
  ]
  assert.deepEqual(matchingUpgradeGoals(jewel, goals).map(g => g.id), ['g-jewel'])
  assert.deepEqual(matchingUpgradeGoals(ring, goals).map(g => g.id), ['g-ring3'])
  assert.deepEqual(matchingUpgradeGoals(shield, goals).map(g => g.id), ['g-set3'])
})

test('currency HUD rows label the active-league provider and hide an unrelated pair trend', () => {
  const standard = bundle()
  const league = 'Test League'
  const observed = Date.now() - 5 * 3600000
  const row = { name: 'Divine Orb', category: 'Currency', valuation: {
    name: 'Divine Orb', category: 'Currency', league, source: 'exchange' as const, observedAt: observed,
    rates: { 'Exalted Orb': 200, 'Chaos Orb': 40 }, trend: [-5, 0, 5],
    trendPair: 'Exalted Orb', changePct: 5,
  } }
  const otherPair = overlayCurrencyResults('Divine', standard, 'Chaos Orb', 'Divine Orb', [row])
  assert.match(otherPair, /overlay-row-source is-stale" title="GGG Exchange.*Test League.*Observed.*">GGG Exchange.*5h ago.*Stale/)
  const fresh3h = overlayCurrencyResults('Divine', standard, 'Chaos Orb', 'Divine Orb',
    [{ ...row, valuation: { ...row.valuation, observedAt: Date.now() - 3 * 3600000 } }])
  assert.doesNotMatch(fresh3h, /overlay-row-source is-stale/)
  assert.match(fresh3h, /GGG Exchange.*3h ago/)
  assert.match(otherPair, />40 <span class="money-unit"[^>]*title="Chaos Orb"/)
  assert.doesNotMatch(otherPair, /trend-delta|class="sparkline"/)
  const samePair = overlayCurrencyResults('Divine', standard, 'Exalted Orb', 'Divine Orb', [row])
  assert.match(samePair, /class="sparkline".*trend-delta/)
  const offLeague = overlayCurrencyResults('Divine', standard, 'Exalted Orb', 'Divine Orb',
    [{ ...row, valuation: { ...row.valuation, league: 'Standard' } }])
  assert.match(offLeague, /No quote in Test League/)
  assert.doesNotMatch(offLeague, />200 <|trend-delta/)
  const unpriced = overlayCurrencyResults('Divine', standard, 'Exalted Orb', 'Divine Orb',
    [{ ...row, valuation: { ...row.valuation, rates: { 'Exalted Orb': 0 } } }])
  assert.match(unpriced, /No priced pair/)
  assert.doesNotMatch(unpriced, />0 <|trend-delta/)
})

test('deep audit overlay regressions: Preview in PoB2 hidden when showExternal is false or item is non-hand-off', t => {
  installCompass(t)
  const boots = parseItem('Item Class: Boots\nRarity: Rare\nGale Tread\nWrapped Sandals\n--------\nItem Level: 80\n--------\n+20% to Cold Resistance')
  const hiddenExternal = overlayVerdict(boots, decodeState(null), undefined, false)
  assert.doesNotMatch(hiddenExternal, /Preview in PoB2/)
  const shownExternal = overlayVerdict(boots, decodeState(null), undefined, true)
  assert.match(shownExternal, /Preview in PoB2/)
  const currency = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb')
  assert.doesNotMatch(overlayVerdict(currency, decodeState(null), undefined, true), /Preview in PoB2/)
})

test('Twice Corrupted items show corrupted verdict and 1.0 shield subclasses match Weapon 2 goals', t => {
  installCompass(t)
  const twice = parseItem('Item Class: Gloves\nRarity: Rare\nDoom Grip\nVelvet Gloves\n--------\nItem Level: 80\n--------\n+20% to Fire Resistance\n--------\nTwice Corrupted')
  const verdict = overlayVerdict(twice, decodeState(null), undefined, false)
  assert.match(verdict, /is-warn/)
  assert.match(verdict, /Corrupted/)

  const tower = parseItem('Item Class: Tower Shields\nRarity: Rare\nIron Wall\nStone Tower Shield\n--------\nItem Level: 80\n--------\n+30% to Fire Resistance')
  const mainGoal: UpgradeGoal = {
    id: 'w1', buildId: 'b1', buildName: 'War', loadout: 'Map', slot: 'Weapon 1', league: 'Standard',
    budgetAmount: 10, budgetCurrency: 'Exalted Orb', requirements: [], updatedAt: 1,
  }
  const offGoal: UpgradeGoal = { ...mainGoal, id: 'w2', slot: 'Weapon 2' }
  assert.deepEqual(matchingUpgradeGoals(tower, [mainGoal, offGoal]).map(g => g.id), ['w2'])
})
