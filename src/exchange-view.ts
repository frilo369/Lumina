import { marketItemName, marketPairKey, pairHistory, parseMarketWatch, type MarketPair } from './market'
import { view, state } from './state'
import { action, amount, dateHour, e, empty, formatRelativeAge, icon, panelTitle, referenceAction } from './ui'
import { economyPanel } from './intelligence-view'
import { currencyGroups } from './currency-catalog'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { currencyDirectory, directory } from './currency-directory'
import { exchangeGraphics, exchangeGraphicsTab } from './exchange-graphics'
import { intel, isCategory, isStale, preferences, type EconomySnapshot } from './intelligence'
import { snapshotTime } from './item-insight-lines'
import {
  TRADE_CURRENCIES,
  convertBetweenCurrencies,
  evaluateBulkBag,
  formatTriRate,
  lookupCurrencyCardValuation,
  lookupCurrencyValuation,
  marketMovers,
  rateObservationIsStale,
  searchAllMarketItems,
  sparklineSvg,
  type BulkBagItem,
  type TradeCurrency,
} from './market-valuation'
import { itemPriceCheckTab } from './item-price-check'
import type { PriceCheckViewModel } from './price-check-view'
import { ninjaReference, poe2dbCatalogReference } from './references'

const watchKey = 'lumina.exchange-watch.v1'
export const exchangeQuantityPresets = ['1', '10', '50', '100'] as const
export const economyLookupQtyPresets = ['1', '5', '10', '20'] as const
export const economyLookup = { query: '', selected: 'Divine Orb', quantity: '1', category: 'Currency', convertFrom: '', convertTo: '', activeIndex: -1 }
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
  const unpriced = summary.rows.filter(row => TRADE_CURRENCIES.every(tc => row.valuation.rates[tc] === undefined)).length
  const totalParts = TRADE_CURRENCIES.map(tc => {
    const val = summary.totals[tc]
    const missing = summary.missingByCurrency[tc]
    const prefix = val !== undefined && missing > 0 ? '≥ ' : ''
    return prefix + formatTriRate(val, 1) + ' ' + currencyShortLabel[tc]
  }).join(' · ')
  return [
    'Lumina Bulk Loot Valuation' + (summary.league ? ' (' + summary.league + ')' : ''),
    ...summary.rows.map(row => '- ' + row.quantity + ' × ' + row.name + ' = ' +
      formatTriRate(row.valuation.rates[primary], row.quantity) + ' ' + primary),
    'Total: ' + totalParts + (unpriced ? ' (' + unpriced + (unpriced === 1 ? ' unpriced item excluded)' : ' unpriced items excluded)') : ''),
  ].join('\n')
}

const currencyShortLabel: Record<TradeCurrency, string> = {
  'Exalted Orb': 'Exalted',
  'Chaos Orb': 'Chaos',
  'Divine Orb': 'Divine',
}

function defaultCurrencyTile(tc: TradeCurrency, content: string, place: 'lookup' | 'bulk', partial = false) {
  const primary = tc === preferences.defaultCurrency
  return '<button type="button" class="callout tri-rate-tile is-selectable' + (primary ? ' is-primary' : '') +
    (partial ? ' is-partial' : '') + '" data-currency="' + e(tc) + '" data-action="default-currency:' + e(tc) +
    '" data-focus-key="' + place + '-currency-' + e(tc) + '" aria-pressed="' + primary + '" title="Set ' + e(tc) + ' as default currency">' +
    '<span class="pill-row">' + currencyLabel(tc, true) +
    (primary ? '<span class="pill is-accent">Default</span>' : '<span class="tri-set-hint" aria-hidden="true">Set default</span>') +
    '</span>' + content + '</button>'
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
  return preferences.league || view.league || intel.economy?.league || intel.overlaySnapshots[0]?.league || ''
}

function lookupMultiplier(): number {
  const numeric = Number(economyLookup.quantity)
  return economyLookup.quantity.trim() && Number.isFinite(numeric) && numeric > 0 ? numeric : 1
}

export function economyLookupQuote() {
  const currency = preferences.defaultCurrency
  const snapshots = activeEconomySnapshots()
  const selectedLeague = activeEconomyLeague()
  const matchesLeague = (row: { league: string }) => row.league.toLowerCase() === selectedLeague.toLowerCase()
  const observedLeague = snapshots.find(matchesLeague)?.league ?? view.market?.markets.find(matchesLeague)?.league ?? selectedLeague
  const valuation = lookupCurrencyValuation(economyLookup.selected.trim() || 'Divine Orb', view.market,
    snapshots, observedLeague)
  const { name, league, source, observedAt } = valuation
  const rate = valuation.rates[currency]
  if (source === 'none' || !observedAt || !Number.isFinite(observedAt) || observedAt <= 0 ||
    rate === undefined || !Number.isFinite(rate) || rate <= 0) return
  const quantity = lookupMultiplier()
  return { name, league, currency, source, observedAt, rate, quantity, total: rate * quantity }
}

function changeBadge(changePct: number | undefined): string {
  if (changePct === undefined || !Number.isFinite(changePct)) return ''
  const cls = changePct > 0.05 ? 'is-good' : changePct < -0.05 ? 'is-danger' : 'is-muted'
  const sign = changePct > 0 ? '+' : ''
  return '<span class="pill ' + cls + '">' + e(sign + changePct.toFixed(1) + '%') + '</span>'
}

const CATEGORY_ORDER = [
  'Currency',
  'Ritual',
  'Breach',
  'Abyss',
  'Delirium',
  'Essences',
  'Expedition',
  'Fragments',
  'Runes',
  'Soul Cores',
  'Idols',
  "Atziri's Temple",
  'Uncut Gems',
  'Gems',
  'Other currencies',
] as const

const CATEGORY_ICON_ITEM: Record<string, string> = {
  Currency: 'Divine Orb',
  Ritual: 'Omen of Whittling',
  Breach: 'Breachstone',
  Abyss: 'Ancient Collarbone',
  Delirium: 'Simulacrum',
  Essences: 'Greater Essence of Torment',
  Expedition: 'Exotic Coinage',
  Fragments: 'Ancient Crisis Fragment',
  Runes: 'Iron Rune',
  'Soul Cores': 'Soul Core of Azcapa',
  Idols: 'Fox Idol',
  "Atziri's Temple": 'Vaal Orb',
  'Uncut Gems': 'Uncut Skill Gem (Level 20)',
  Gems: 'Uncut Support Gem (Level 5)',
  'Other currencies': 'Scroll of Wisdom',
}

const CORE_CURRENCY_PRIORITY = [
  'Divine Orb',
  'Exalted Orb',
  'Chaos Orb',
  'Mirror of Kalandra',
  'Orb of Annulment',
  'Fracturing Orb',
  'Vaal Orb',
  'Orb of Alchemy',
  'Regal Orb',
  'Orb of Chance',
  'Perfect Jeweller\'s Orb',
  'Greater Jeweller\'s Orb',
  'Lesser Jeweller\'s Orb',
]

const CORE_CURRENCY_RANK = new Map(CORE_CURRENCY_PRIORITY.map((n, i) => [n.toLowerCase(), i]))

export interface EconomyCategorySummary {
  name: string
  label: string
  iconItem: string
  items: string[]
}

export function economyCategoryGroups(): EconomyCategorySummary[] {
  const byName = new Map(currencyGroups.map(([name, rows]) => [name, rows.map(([item]) => item)]))
  const ordered = [
    ...CATEGORY_ORDER.filter(name => byName.has(name)),
    ...[...byName.keys()].filter(name => !(CATEGORY_ORDER as readonly string[]).includes(name)),
  ]
  return ordered.map(name => {
    const items = byName.get(name) ?? []
    const iconCandidate = CATEGORY_ICON_ITEM[name]
    const iconItem = iconCandidate && items.includes(iconCandidate) ? iconCandidate : (items[0] ?? 'Divine Orb')
    return {
      name,
      label: name === 'Other currencies' ? 'Other' : name,
      iconItem,
      items,
    }
  })
}

export function economyCategoryItems(
  categoryName: string,
  market = view.market,
  snapshots = activeEconomySnapshots(),
  league = activeEconomyLeague(),
  activeCurrency: TradeCurrency = preferences.defaultCurrency,
) {
  const group = economyCategoryGroups().find(g => g.name === categoryName)
  if (!group) return []
  const rows = group.items.map(name => ({
    name,
    valuation: lookupCurrencyValuation(name, market, snapshots, league),
  }))
  const isCore = categoryName === 'Currency'
  rows.sort((a, b) => {
    if (isCore) {
      const ra = CORE_CURRENCY_RANK.get(a.name.toLowerCase())
      const rb = CORE_CURRENCY_RANK.get(b.name.toLowerCase())
      if (ra !== undefined || rb !== undefined) {
        if (ra === undefined) return 1
        if (rb === undefined) return -1
        return ra - rb
      }
    }
    const va = a.valuation.rates[activeCurrency]
    const vb = b.valuation.rates[activeCurrency]
    const hasA = va !== undefined && Number.isFinite(va)
    const hasB = vb !== undefined && Number.isFinite(vb)
    if (hasA !== hasB) return hasA ? -1 : 1
    if (hasA && hasB && Math.abs(vb! - va!) > 1e-6) return vb! - va!
    return a.name.localeCompare(b.name)
  })
  return rows
}

export function economyLookupMatches() {
  if (!economyLookup.query.trim()) return []
  return searchAllMarketItems(economyLookup.query, view.market, activeEconomySnapshots(), activeEconomyLeague(), 18)
}

export function economyLookupResults(): string {
  const snapshots = activeEconomySnapshots()
  const league = activeEconomyLeague()
  const activeCurrency = preferences.defaultCurrency
  const short = currencyShortLabel[activeCurrency]

  if (economyLookup.query.trim()) {
    const results = economyLookupMatches()
    if (!results.length) {
      economyLookup.activeIndex = -1
      return '<p class="fine" role="status" aria-live="polite">No matching items found. Try another currency, fragment, omen, essence, soul core, or unique.</p>'
    }
    if (economyLookup.activeIndex >= results.length) economyLookup.activeIndex = results.length - 1
    return '<div id="economy-lookup-listbox" class="quick-chips economy-lookup-list" data-scroll-key="exchange-search-results" role="listbox" aria-label="Matching economy items">' +
      results.map((item, idx) => {
        const selected = item.name.toLowerCase() === economyLookup.selected.toLowerCase()
        const isActive = idx === economyLookup.activeIndex
        const rate = item.valuation.rates[activeCurrency]
        const priceHint = rate !== undefined ? formatTriRate(rate) + ' ' + short : '—'
        return '<button type="button" id="economy-lookup-opt-' + idx + '" tabindex="-1" class="chip eco-cat-item' +
          (selected ? ' active' : '') + (isActive ? ' is-active-opt' : '') +
          '" role="option" aria-selected="' + selected +
          '" data-action="economy-lookup-pick:' + encodeURIComponent(item.name) + '">' +
          '<span class="eco-cat-item-name">' + currencyLabel(item.name, true) + '</span>' +
          '<b class="eco-cat-item-price' + (rate === undefined ? ' is-muted' : '') + '">' + e(priceHint) + '</b>' +
          '</button>'
      }).join('') + '</div>'
  }

  const groups = economyCategoryGroups()
  const openCat = economyLookup.category
  const categoryBar = '<div class="eco-cat-strip" role="group" aria-label="Currency and league categories">' +
    groups.map(g => {
      const isOpen = openCat === g.name
      return '<button type="button" class="chip eco-cat-chip' + (isOpen ? ' active' : '') + '" aria-expanded="' + isOpen +
        '" data-action="economy-lookup-category:' + encodeURIComponent(g.name) + '">' +
        currencyLabel(g.iconItem, true).replace(e(g.iconItem), e(g.label)) +
        '<small class="eco-cat-count">' + g.items.length + '</small>' +
      '</button>'
    }).join('') + '</div>'

  if (!openCat) return categoryBar

  const items = economyCategoryItems(openCat, view.market, snapshots, league, activeCurrency)
  const pricedCount = items.filter(row => row.valuation.rates[activeCurrency] !== undefined).length
  const compactUnit = activeCurrency === 'Exalted Orb' ? 'Ex' : activeCurrency === 'Divine Orb' ? 'Div' : 'Ch'
  const drawer = '<div class="eco-cat-drawer" role="region" aria-label="' + e(openCat + ' items') + '">' +
    '<div class="eco-cat-head">' +
      '<div><strong>' + e(openCat) + '</strong>' +
        '<small>' + items.length + ' items' + (pricedCount ? ' · ' + pricedCount + ' priced in ' + e(short) : ' · offline list') + '</small></div>' +
      '<button type="button" class="icon-button" data-action="economy-lookup-category:" aria-label="Close category list" title="Close category list">' + icon('close', 14) + '</button>' +
    '</div>' +
    '<div class="eco-cat-grid" data-scroll-key="eco-cat-grid" role="listbox" aria-label="' + e(openCat + ' currencies') + '">' +
      items.map(row => {
        const selected = row.name.toLowerCase() === economyLookup.selected.toLowerCase()
        const rate = row.valuation.rates[activeCurrency]
        const priceText = rate !== undefined ? formatTriRate(rate) + ' ' + compactUnit : '—'
        const fullTitle = rate !== undefined ? row.name + ' · ' + formatTriRate(rate) + ' ' + short : row.name
        return '<button type="button" class="eco-cat-item' + (selected ? ' is-selected' : '') + '" role="option" aria-selected="' + selected +
          '" title="' + e(fullTitle) + '" data-action="economy-lookup-pick:' + encodeURIComponent(row.name) + '">' +
          '<span class="eco-cat-item-name">' + currencyLabel(row.name, true) + '</span>' +
          '<b class="eco-cat-item-price' + (rate === undefined ? ' is-muted' : '') + '">' + e(priceText) + '</b>' +
        '</button>'
      }).join('') +
    '</div>' +
  '</div>'

  return categoryBar + drawer
}

export function economyLookupCard(): string {
  const snapshots = activeEconomySnapshots()
  const league = preferences.league || activeEconomyLeague()
  const targetName = economyLookup.selected.trim() ||
    searchAllMarketItems(economyLookup.query, view.market, snapshots, league, 1)[0]?.name || 'Divine Orb'
  const valuation = lookupCurrencyCardValuation(targetName, view.market, snapshots, league, view.league)
  const qty = lookupMultiplier()
  const spark = sparklineSvg(valuation.trend, 120, 30)
  const sourceLabel = valuation.source === 'exchange' ? 'GGG Exchange · Completed trades'
    : valuation.source === 'poe.ninja' ? 'poe.ninja · Historical estimate' : 'Offline catalog · No live price'
  const timeLabel = valuation.observedAt ? snapshotTime(valuation.observedAt) : ''
  const stale = rateObservationIsStale(valuation.observedAt, valuation.stale)
  const leagueMismatch = valuation.league && league && valuation.league.toLowerCase() !== league.toLowerCase()
  const provenance = '<div class="economy-provenance" aria-label="Market price provenance">' +
    '<span class="pill ' + (valuation.source === 'none' ? 'is-muted' : 'is-accent') + '">' + e(sourceLabel) + '</span>' +
    (timeLabel && valuation.observedAt ? '<span class="pill ' + (stale ? 'is-warn' : 'is-muted') + '">' +
      e('Observed ' + formatRelativeAge(valuation.observedAt) + ' · ' + timeLabel) + '</span>' : '') +
    (leagueMismatch ? '<span class="pill is-warn">' + e('Showing ' + valuation.league + ' — no rate in ' + league) + '</span>' : '') +
    (stale ? action('Stale — Refresh rates', valuation.source === 'poe.ninja' ? 'ninja-refresh' : 'market', 'refresh') : '') +
    '</div>'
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
    const totalText = formatTriRate(rate, qty)
    const shortTarget = currencyShortLabel[tc]
    const unitText = rate === undefined
      ? 'Missing rate in ' + (valuation.league || league || 'league')
      : '1 ' + valuation.name + ' buys ' + formatTriRate(rate, 1) + ' ' + shortTarget
    return defaultCurrencyTile(tc,
      '<strong class="tri-rate-value">' + e(totalText) + (rate !== undefined ? ' <span class="tri-rate-unit">' + e(shortTarget) + '</span>' : '') + '</strong>' +
      '<small class="muted" title="' + e(unitText) + '">' + e(unitText) + '</small>', 'lookup')
  }).join('')

  const convFrom = economyLookup.convertFrom.trim() || valuation.name
  const convTo = economyLookup.convertTo.trim() || (convFrom.toLowerCase() === preferences.defaultCurrency.toLowerCase()
    ? (preferences.defaultCurrency === 'Exalted Orb' ? 'Divine Orb' : 'Exalted Orb')
    : preferences.defaultCurrency)
  const convChoices = [...new Map([valuation.name, convFrom, convTo, ...TRADE_CURRENCIES, 'Orb of Annulment', 'Fracturing Orb', 'Mirror of Kalandra']
    .map(choice => [choice.toLowerCase(), choice] as const)).values()]
  const convOptionHtml = (current: string) => convChoices.map(choice =>
    '<option value="' + e(choice) + '"' + (choice.toLowerCase() === current.toLowerCase() ? ' selected' : '') + '>' + e(choice) + '</option>').join('')
  const conv = convertBetweenCurrencies(convFrom, convTo, qty, view.market, snapshots, league)
  const swapLabel = 'Swap conversion direction: currently ' + convFrom + ' to ' + convTo
  const convReadout = conv
    ? '<div class="eco-conv-result"><span class="eco-conv-lead"><b>' + e(qty.toLocaleString()) + '</b> ' + e(conv.fromName) + ' buys</span> ' +
      '<strong class="eco-conv-total">' + e(formatTriRate(conv.total, 1)) + ' ' + e(conv.toName) + '</strong></div>' +
      (conv.fromName.toLowerCase() !== conv.toName.toLowerCase()
        ? '<small class="muted">1 ' + e(conv.fromName) + ' buys ' + e(formatTriRate(conv.unitRate, 1)) + ' ' + e(conv.toName) +
          ' · 1 ' + e(conv.toName) + ' buys ' + e(formatTriRate(conv.inverseRate, 1)) + ' ' + e(conv.fromName) + '</small>'
        : '')
    : '<div class="eco-conv-result"><span>' + e(qty.toLocaleString() + ' ' + convFrom + ' → ' + convTo) + '</span>' +
      '<strong class="eco-conv-total is-muted" aria-label="Missing conversion">—</strong></div>' +
      '<small class="muted">No observed pair rate' + (league ? ' in ' + e(league) : '') + '.</small>'
  const converterBox = '<div class="eco-conv-box" role="region" aria-label="Pair converter">' +
    '<h4>Pair converter</h4>' +
    '<div class="eco-conv-controls">' +
      '<label class="eco-conv-field"><span>From</span><select id="economy-conv-from">' + convOptionHtml(convFrom) + '</select></label>' +
      '<button type="button" class="button eco-conv-swap" data-action="economy-conv-swap" title="' + e(swapLabel) + '" aria-label="' + e(swapLabel) + '">' + icon('market', 14) + '<span>Swap</span></button>' +
      '<label class="eco-conv-field"><span>To</span><select id="economy-conv-to">' + convOptionHtml(convTo) + '</select></label>' +
    '</div>' +
    '<div class="eco-conv-readout">' + convReadout + '</div>' +
    (league ? '<small class="fine">' + e(league) + '</small>' : '') +
  '</div>'

  const metaPills = [
    '<span class="pill is-muted">' + e(valuation.category) + '</span>',
    valuation.league ? '<span class="pill is-muted">' + e(valuation.league) + '</span>' : '',
    changeBadge(valuation.changePct),
  ].filter(Boolean).join('')

  const metaDetails = [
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
    provenance +
    '<div class="metric-grid tri-rates-grid">' + rateCards + '</div>' +
    '<div class="actions controls tri-stack-bar">' +
    '<label class="toggle-field" for="economy-lookup-qty"><span class="muted">Stack amount</span>' +
    '<input id="economy-lookup-qty" type="number" min="1" step="any" value="' + e(economyLookup.quantity) + '" aria-label="Amount to convert"></label>' +
    '<div class="quick-chips" role="group" aria-label="Quick amount presets">' +
    economyLookupQtyPresets.map(n => {
      const active = economyLookup.quantity.trim() === n
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="economy-lookup-qty:' + n + '" aria-pressed="' + active + '">' + n + '×</button>'
    }).join('') + '</div></div>' +
    converterBox +
    (metaDetails ? '<p class="fine">' + e(metaDetails) + '</p>' : '') +
    noDataNote +
    '<div class="actions controls exchange-quick-actions">' +
    action('Add to bulk bag', 'bulk-bag-add', 'plus', true) +
    action('View chart', 'exchange-open-chart:' + encodeURIComponent(valuation.name), 'pulse') +
    '<button type="button" class="button" data-action="economy-pin-currency:' + e(encodeURIComponent(valuation.name)) + '" aria-pressed="' + isPinned + '">' +
    icon('pin', 15) + (isPinned ? 'Pinned to overlay' : 'Pin to overlay') + '</button>' +
    action('Copy rate', 'economy-lookup-copy', 'copy') +
    action('Plan craft', 'craft-for:' + encodeURIComponent(valuation.name), 'flask') +
    '<button type="button" class="button" data-action="economy-lookup-log"' +
    (!state.session || state.session.finishedAt ? ' disabled title="Start a Session Journal session to log this stack"' : '') +
    '>' + icon('plus', 16) + 'Log in journal</button>' +
    '</div><div class="actions controls exchange-reference-actions">' +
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
    const missing = summary.missingByCurrency[tc]
    const partial = summary.totals[tc] !== undefined && missing > 0
    return defaultCurrencyTile(tc,
      '<strong class="tri-rate-value">' + (partial ? '≥ ' : '') + e(formatTriRate(summary.totals[tc], 1)) + '</strong>' +
      '<small class="muted">' + e(missing ? missing + ' line' + (missing === 1 ? '' : 's') + ' unpriced (excluded)' : 'All ' + summary.rows.length + ' lines priced') + '</small>',
      'bulk', partial)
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

export function economyLookupIsBrowsing(): boolean {
  return Boolean(economyLookup.query.trim() || economyLookup.category)
}

export function economySpotlights(): string {
  return economyPinnedBar() + economyMovers()
}

export function economyUnifiedPanel(detailExtras = ''): string {
  const matches = economyLookupMatches()
  const expanded = Boolean(economyLookup.query.trim() && matches.length)
  const activeDesc = expanded && economyLookup.activeIndex >= 0 && economyLookup.activeIndex < matches.length
    ? ' aria-activedescendant="economy-lookup-opt-' + economyLookup.activeIndex + '"'
    : ''
  const defaultCurrencyBar = '<div class="quick-chips exchange-default-currency" role="group" aria-label="Default trade currency"><span>Default currency</span>' +
    TRADE_CURRENCIES.map(tc => {
      const active = preferences.defaultCurrency === tc
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="default-currency:' + e(tc) + '" aria-pressed="' + active + '">' +
        e(currencyShortLabel[tc]) + '</button>'
    }).join('') + '</div>'
  const browsing = economyLookupIsBrowsing()
  const spotlights = '<div class="exchange-spotlights">' + economySpotlights() + '</div>'
  return '<div class="exchange-live-grid" id="economy-unified-panel">' +
    '<section class="panel exchange-browse-col" aria-label="Economy browser">' +
    '<div class="economy-lookup-bar">' +
    '<div class="search-field">' + icon('search', 18) +
    '<input id="economy-lookup-query" type="search" role="combobox" aria-autocomplete="list" aria-expanded="' + expanded +
    '" aria-controls="economy-lookup-listbox"' + activeDesc + ' aria-describedby="economy-lookup-hint" value="' + e(economyLookup.query) +
    '" placeholder="Search currencies, league items, or uniques…" aria-label="Search economy items"></div>' + defaultCurrencyBar + '</div>' +
    '<p id="economy-lookup-hint" class="sr-only">Use the Up and Down arrow keys to browse search results and Enter to select.</p>' +
    '<div class="exchange-browse-content" data-scroll-key="exchange-browse">' +
    '<div id="economy-lookup-results">' + economyLookupResults() + '</div>' +
    (browsing ? '' : spotlights) + '</div>' +
    '<div id="economy-lookup-live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>' +
    '</section><section class="exchange-detail-col" aria-label="Currency valuation" data-scroll-key="exchange-detail">' +
    '<div id="economy-lookup-card">' + economyLookupCard() + '</div>' +
    detailExtras + (browsing ? spotlights : '') + '</section></div>'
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

export function replaceExchangeWatch(next: MarketPair[], persistStorage = true) {
  exchangeWatch.splice(0, exchangeWatch.length, ...next)
  if (!persistStorage) return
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

export function exchange(priceCheck?: PriceCheckViewModel) {
  const { market, league, spend, receive, marketBusy, marketError } = view
  const activeTab = directory.open ? 'directory' : view.exchangeTab
  const bagCount = bulkBag.length

  const tabBar = '<div class="exchange-tab-row">' +
    '<div class="sub-tabs" role="tablist" aria-label="Exchange sections">' +
      '<button type="button" role="tab" id="exchange-tab-rates" class="sub-tab' + (activeTab === 'live' ? ' active' : '') + '" data-action="exchange-tab:rates" aria-selected="' + (activeTab === 'live') + '" tabindex="' + (activeTab === 'live' ? 0 : -1) + '">' +
        icon('search', 18) + '<span>Live Prices</span></button>' +
      '<button type="button" role="tab" id="exchange-tab-graphics" class="sub-tab' + (activeTab === 'graphics' ? ' active' : '') + '" data-action="exchange-tab:graphics" aria-selected="' + (activeTab === 'graphics') + '" tabindex="' + (activeTab === 'graphics' ? 0 : -1) + '">' +
        icon('pulse', 18) + '<span>Graphics</span></button>' +
      '<button type="button" role="tab" id="exchange-tab-price-check" class="sub-tab' + (activeTab === 'price-check' ? ' active' : '') + '" data-action="exchange-tab:price-check" aria-selected="' + (activeTab === 'price-check') + '" tabindex="' + (activeTab === 'price-check' ? 0 : -1) + '">' +
        icon('sword', 18) + '<span>Item Price Check</span></button>' +
      '<button type="button" role="tab" id="exchange-tab-official" class="sub-tab' + (activeTab === 'official' ? ' active' : '') + '" data-action="exchange-tab:official" aria-selected="' + (activeTab === 'official') + '" tabindex="' + (activeTab === 'official' ? 0 : -1) + '">' +
        icon('market', 18) + '<span>Official Exchange</span>' + (exchangeWatch.length ? '<span class="sub-tab-badge">' + exchangeWatch.length + '</span>' : '') + '</button>' +
      '<button type="button" role="tab" id="exchange-tab-directory" class="sub-tab' + (activeTab === 'directory' ? ' active' : '') + '" data-action="exchange-tab:directory" aria-selected="' + (activeTab === 'directory') + '" tabindex="' + (activeTab === 'directory' ? 0 : -1) + '">' +
        icon('coins', 18) + '<span>Currency Directory</span></button>' +
    '</div></div>'

  const commands = '<div class="actions exchange-commands">' +
    (activeTab === 'live'
      ? '<button type="button" class="button' + (view.bulkBagOpen ? ' active' : '') + '" data-action="exchange-bag-toggle" aria-pressed="' + view.bulkBagOpen + '">' +
          icon('coins', 16) + (bagCount ? 'Bulk Bag (' + bagCount + ')' : 'Bulk Bag') + '</button>'
      : '') +
    (activeTab === 'graphics'
      ? '<button type="button" id="gfx-refresh-toolbar" class="button" data-action="gfx-refresh"' +
        (view.graphicsBusy || marketBusy ? ' aria-disabled="true"' : '') + '>' +
        icon('refresh', 16) + (view.graphicsBusy || marketBusy ? 'Refreshing…' : 'Refresh live rates') + '</button>'
      : action(marketBusy ? 'Loading…' : 'Refresh GGG rates', 'market', 'refresh')) + '</div>'

  const header = '<div class="exchange-workspace"><header class="exchange-header page-heading"><h1>Currency Exchange</h1>' +
    tabBar + commands + '</header>' +
    (marketError || market?.warning ? '<p class="callout error exchange-warning" role="alert">' + e(marketError || market?.warning) + '</p>' : '')
  const tabContent = (content: string) =>
    header + '<div class="exchange-tab-content exchange-' + activeTab + '" data-scroll-key="exchange-' + activeTab + '">' + content + '</div></div>'

  if (activeTab === 'price-check') return tabContent(itemPriceCheckTab(priceCheck))
  if (activeTab === 'directory') return tabContent(currencyDirectory())
  if (activeTab === 'graphics') return tabContent(exchangeGraphicsTab(
    exchangeGraphics, market, activeEconomySnapshots(), activeEconomyLeague(),
    { busy: view.graphicsBusy || marketBusy, notice: view.graphicsNotice },
  ))

  if (activeTab === 'live') {
    const bagSection = view.bulkBagOpen
      ? (bagCount
          ? bulkBagPanel()
          : '<section class="panel mb" id="bulk-bag-panel">' + panelTitle('coins', 'Bulk loot & stash bag') +
              '<p class="muted">Use <strong>Add to bulk bag</strong> on a valuation to tally multiple drops across Exalted, Chaos, and Divine.</p></section>')
      : ''
    const rawNinja = economyPanel()
    const rawOpen = Boolean(intel.economyBusy || intel.economyError || intel.economy?.warning || (intel.economy && isStale(intel.economy)))
    const rawDrawer = rawNinja
      ? '<details class="panel mt wb-baseline-drawer" id="exchange-ninja-drawer" data-details-key="exchange-ninja-drawer"' + (rawOpen ? ' open' : '') + '>' +
          '<summary>Raw poe.ninja category snapshots &amp; watchlist' +
            (preferences.watch.length ? ' · ' + preferences.watch.length + ' watched' : '') +
          '</summary>' + rawNinja + '</details>'
      : ''
    const error = intel.economyError ? '<p class="callout error" role="alert">' + e(intel.economyError) + '</p>' : ''
    return header + error + economyUnifiedPanel(bagSection + rawDrawer) + '</div>'
  }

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
    '<div title="' + e(dateHour(row.hour) + ' · ' + amount(row.rate)) + '">' +
    '<span class="chart-bar"><i style="height:' + Math.max(6, row.rate / maximum * 100) + '%"></i></span><small>' +
    e(new Date(row.hour * 1000).getUTCHours().toString().padStart(2, '0') + ':00') + '</small><b>' + e(formatTriRate(row.rate, 1)) + '</b></div>').join('') + '</div>' : ''
  const targets = selectedCurrencyContent + optionsFor(league, spend).map(row => currencyOption(row.id, row.name, receive, '', true)).join('')
  return tabContent(
    (market?.saved ? '<p class="callout">Saved GGG snapshots · Last fetched ' + e(dateHour(market.observed_at)) + '</p>' : '') +
    (market ? '<div class="two-cols equal exchange-official-grid"><section class="panel">' + panelTitle('market', 'Converter') +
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
      '<section class="panel mt">' + empty('market', 'Exchange snapshots', 'Load completed hours to compare a currency pair.', action(marketBusy ? 'Loading…' : 'Load exchange data', 'market', 'refresh', true)) + '</section>') +
    watchlist() + '<div class="actions controls">' + action('GGG data source', 'exchange-source', 'external') + '</div>')
}
