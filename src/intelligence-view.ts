import { fmt, signedFmt } from './planner/settings'
import { isComparableGear, suggestedPobSlot, type Item } from './items'
import { categories, convert, intel, isStale, preferences, priceLookup, type CatalogEntry, type CatalogResult, type EconomySnapshot, type PobReport, type Quote } from './intelligence'
import { action, amount, e, empty, icon, panelTitle, referenceAction } from './ui'
import { desktop } from './native'
import { marketMessage, quoteLine, snapshotTime } from './item-insight-lines'
import { ninjaReference, poe2dbCatalogReference, poe2dbItemReference } from './references'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { directoryName } from './currency-directory'
import { view } from './state'
import { TRADE_CURRENCIES, formatTriRate, lookupCurrencyValuation, sparklineSvg, type TradeCurrency } from './market-valuation'
import { renderPriceCheckPanel, type PriceCheckViewModel } from './price-check-view'
import { planner } from './planner/store'
import {
  baseScopeKey,
  matchingCachedResult,
  percentagePointLabel,
  resolveWorkbenchSlot,
  summarizeBuildGearImpact,
  workbenchBuild,
  type HeadlineMetric,
  type OrderedStatChange,
} from './workbench-build'

const triShort: Record<TradeCurrency, string> = {
  'Exalted Orb': 'Exalted',
  'Chaos Orb': 'Chaos',
  'Divine Orb': 'Divine',
}

function triBreakdownMarkup(quote: Quote, snapshot: EconomySnapshot, quantity = 1) {
  const focusedSnapshot: EconomySnapshot = snapshot.category === 'Currency'
    ? {
        ...snapshot,
        quotes: [
          quote,
          ...snapshot.quotes.filter(q => q.id !== quote.id && TRADE_CURRENCIES.includes(q.name as TradeCurrency)),
        ],
      }
    : { ...snapshot, quotes: [quote] }
  const snapshots: EconomySnapshot[] = [
    focusedSnapshot,
    ...intel.overlaySnapshots.filter(s => !(s.league === snapshot.league && s.category === snapshot.category)),
    ...(intel.economy && !(intel.economy.league === snapshot.league && intel.economy.category === snapshot.category) ? [intel.economy] : []),
    snapshot,
  ]
  const valuation = lookupCurrencyValuation(quote.name, view.market, snapshots, snapshot.league)
  if (valuation.source === 'none') return ''
  const pills = TRADE_CURRENCIES.map(tc => {
    const rate = valuation.rates[tc]
    const primary = tc === preferences.defaultCurrency
    const cls = primary ? 'is-accent' : rate === undefined ? 'is-muted' : ''
    return '<span class="pill' + (cls ? ' ' + cls : '') + '">' + e(triShort[tc] + ': ' + formatTriRate(rate, quantity)) + '</span>'
  }).join('')
  const spark = sparklineSvg(quote.trend, 92, 24)
  return '<div class="pill-row tri-inline-strip" aria-label="Tri-currency breakdown">' + pills +
    (spark ? '<span class="tri-inline-spark">' + spark + '</span>' : '') + '</div>'
}

export function catalogEntryDetails(entry: CatalogEntry) {
  return '<section class="catalog-detail"><div class="panel-title">' + icon('journal') + '<h2>' + currencyLabel(entry.name, entry.kind === 'currency') + '</h2></div>' +
    '<p class="muted">' + e(entry.category) + '</p><ul class="mod-list">' + entry.facts.map(row => '<li>' + e(row) + '</li>').join('') + '</ul>' +
    '<div class="actions">' + referenceAction(entry.kind === 'affix' ? 'PoE2DB modifiers' : 'PoE2DB reference', poe2dbCatalogReference(entry)) +
    action('Back to results', 'catalog-back', 'arrow') + '</div></section>'
}

function affixRows(result: CatalogResult) {
  return result.modifiers.filter((row, index) => row.state !== 'unmatched' || row.kind !== 'unknown' || index < 10).slice(0, 25).map(row => {
    const candidate = row.candidates[0]
    const kind = row.kind === 'unknown' ? 'Unclassified' : row.kind
    const heading = candidate && row.state === 'matched' ? candidate.name : row.state === 'ambiguous' ? 'Ambiguous modifier' :
      row.state === 'possible' ? 'Possible match' : 'Unresolved modifier'
    return '<li><strong>' + e(heading) + '</strong><small>' + e(kind + (row.tier ? ' · copied tier ' + row.tier : '')) + '</small>' +
      (candidate ? '<small>' + e(row.state === 'ambiguous' ? row.candidates.map(match => match.name + ' (' + match.id + ')').join(', ') :
        candidate.lines.join(' / ') + ' · item level ' + candidate.minimum_level +
        (candidate.quality?.length ? ' · roll ' + candidate.quality.map(value => value + '%').join(' / ') + ' of range' : '') +
        (candidate.spawn_weight != null && row.state === 'matched' ? ' · base weight ' + candidate.spawn_weight : '')) + '</small>' : '') + '</li>'
  }).join('')
}

const statLabels: Record<string, string> = {
  TotalDPS: 'Hit DPS', CombinedDPS: 'Combined DPS', FullDPS: 'Full DPS', TotalDot: 'Damage over time',
  BleedDPS: 'Bleed DPS', IgniteDPS: 'Ignite DPS', PoisonDPS: 'Poison DPS', Life: 'Life',
  EnergyShield: 'Energy Shield', Mana: 'Mana', Spirit: 'Spirit', TotalEHP: 'Effective hit pool',
  PhysicalMaximumHitTaken: 'Physical maximum hit', FireMaximumHitTaken: 'Fire maximum hit',
  ColdMaximumHitTaken: 'Cold maximum hit', LightningMaximumHitTaken: 'Lightning maximum hit',
  ChaosMaximumHitTaken: 'Chaos maximum hit', FireResist: 'Fire resistance', ColdResist: 'Cold resistance',
  LightningResist: 'Lightning resistance', ChaosResist: 'Chaos resistance', FireResistOverCap: 'Fire over cap',
  ColdResistOverCap: 'Cold over cap', LightningResistOverCap: 'Lightning over cap', Str: 'Strength', Dex: 'Dexterity',
  Int: 'Intelligence', ReqStr: 'Required Strength', ReqDex: 'Required Dexterity', ReqInt: 'Required Intelligence',
}

export function statRows(report: PobReport, comparison = false) {
  const target = comparison ? report.replacement ?? {} : report.stats
  const original = report.comparison_base ?? report.stats
  const rows = Object.entries(statLabels).flatMap(([key, name]) => {
    const after = target[key]
    const before = original[key]
    if (!Number.isFinite(after) || comparison && (!Number.isFinite(before) || after === before)) return []
    const delta = after - before
    const lowerBetter = key.startsWith('Req')
    const isResist = /Resist/.test(key)
    const unit = isResist ? '%' : ''
    const deltaUnit = comparison && isResist ? percentagePointLabel(delta) : unit
    return ['<div><span>' + e(name) + '</span>' + (comparison ? '<small>' + e(fmt(before) + unit + ' → ' + fmt(after) + unit) + '</small>' : '') +
      '<b' + (comparison ? ' class="' + ((delta > 0) !== lowerBetter ? 'positive' : 'negative') + '"' : '') + '>' +
      e((comparison && delta > 0 ? '+' : '') + fmt(comparison ? delta : after) + deltaUnit) + '</b></div>']
  }).join('')
  return rows ? '<div class="stat-list">' + rows + '</div>' :
    '<p class="fine">' + (comparison ? 'No changes in comparable statistics.' : 'No supported statistics returned.') + '</p>'
}

function comparisonReason(report: PobReport, item: Item) {
  const after = report.replacement ?? {}
  const before = report.comparison_base ?? report.stats
  const requirements: [string, string][] = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]
  const shortfalls = report.pre_equip_shortfalls
  const beforeEquipping = shortfalls && (['Str', 'Dex', 'Int'] as const).flatMap((key, index) =>
    shortfalls[key] ? [shortfalls[key] + ' ' + requirements[index][1]] : [])
  if (beforeEquipping?.length) return 'Equipment requirement shortfall before equipping · ' + beforeEquipping.join(', ') + '.'
  const gaps = requirements.flatMap(([key, label]) =>
    Number.isFinite(after[key]) && Number.isFinite(after['Req' + key]) && after[key] < after['Req' + key] ? [label] : [])
  if (report.level && (item.requirements.Level ?? 0) > report.level) gaps.unshift('character level')
  if (gaps.length) return 'Review equipment requirements · ' + gaps.join(', ') + '.'
  if (report.unsupported?.length) return 'Partial comparison. PoB2 could not calculate every candidate modifier.'
  const losses = ['Fire', 'Cold', 'Lightning', 'Chaos'].filter(element => after[element + 'Resist'] < before[element + 'Resist'])
  const dps = ['FullDPS', 'CombinedDPS', 'TotalDPS'].find(key => Number.isFinite(after[key]) && Number.isFinite(before[key]) && Math.max(after[key], before[key]) > 0)
  const damage = dps ? after[dps] - before[dps] : 0
  const defence = Number.isFinite(after.TotalEHP) && Number.isFinite(before.TotalEHP) ? after.TotalEHP - before.TotalEHP : 0
  if (losses.length) return 'Review the trade-off · loses ' + losses.join(', ') + ' resistance.'
  if (damage * defence < 0) return 'Trade-off between damage and effective hit pool.'
  if (damage > 0 || defence > 0) return 'Potential upgrade for this configuration · ' + [damage > 0 ? 'more damage' : '', defence > 0 ? 'more effective hit pool' : ''].filter(Boolean).join(' and ') + '.'
  if (damage < 0 || defence < 0) return 'Lowers ' + [damage < 0 ? 'damage' : '', defence < 0 ? 'effective hit pool' : ''].filter(Boolean).join(' and ') + ' under the imported assumptions.'
  return 'No difference in reported damage or effective hit pool. Review the individual stats below.'
}

export function gearComparisonSummary(report: PobReport, item: Item) {
  return '<p class="callout">' + e(comparisonReason(report, item)) + '</p>' +
    (report.unsupported?.length ? '<details class="mt"><summary>Unsupported modifiers</summary><ul class="mod-list">' +
      report.unsupported.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></details>' : '')
}

function formatMetricTile(metric: HeadlineMetric) {
  const dot = metric.element ? '<i class="pob-dot dot-' + metric.element + '" aria-hidden="true"></i>' : ''
  if (!metric.available) {
    return '<div class="wb-kpi is-unavailable' + (metric.kind === 'resist' ? ' is-resist' : '') + '"><span class="wb-kpi-label">' + dot + e(metric.label) +
      '</span><strong class="wb-kpi-val">—</strong><small class="wb-kpi-sub">Uncalculated</small></div>'
  }
  const changed = metric.delta !== undefined && Math.abs(metric.delta) > 1e-6
  const tone = !changed ? 'is-even' : metric.better ? 'is-good' : 'is-danger'
  const deltaText = !changed
    ? 'No change'
    : metric.percentagePoints
      ? signedFmt(metric.delta!) + percentagePointLabel(metric.delta!)
      : (metric.percent !== undefined && metric.unit !== '%' && Math.abs(metric.percent) >= 0.05
        ? (metric.percent > 0 ? '+' : '') + metric.percent.toFixed(1) + '% (' + signedFmt(metric.delta!) + ')'
        : signedFmt(metric.delta!) + metric.unit)
  const symbol = !changed ? '=' : metric.better ? '▲' : '▼'
  return '<div class="wb-kpi ' + tone + (metric.kind === 'resist' ? ' is-resist' : '') + '">' +
    '<div class="wb-kpi-top"><span class="wb-kpi-label">' + dot + e(metric.label) + '</span>' +
    '<strong class="wb-kpi-val">' + e(fmt(metric.after!) + metric.unit) + '</strong></div>' +
    '<span class="wb-kpi-delta"><span aria-hidden="true">' + symbol + '</span> ' + e(deltaText) + '</span>' +
    '<small class="wb-kpi-sub">' + e(fmt(metric.before!) + metric.unit + ' → ' + fmt(metric.after!) + metric.unit) + '</small>' +
  '</div>'
}

function orderedChangeList(rows: OrderedStatChange[], heading: string, tone: 'positive' | 'negative') {
  if (!rows.length) return ''
  return '<div class="wb-change-group"><h4 class="wb-change-head ' + tone + '">' +
    (tone === 'positive' ? '▲ ' : '▼ ') + e(heading) + ' <small>(' + rows.length + ')</small></h4>' +
    '<div class="stat-list">' + rows.map(row =>
      '<div><span>' + e(row.label) + '</span><small>' + e(fmt(row.before) + row.unit + ' → ' + fmt(row.after) + row.unit) + '</small>' +
      '<b class="' + tone + '">' + e((row.delta > 0 ? '+' : '') + fmt(row.delta) + (row.percentagePoints ? percentagePointLabel(row.delta) : row.unit)) + '</b></div>').join('') +
    '</div></div>'
}

export function itemIntelligence(item: Item, mode: 'all' | 'market' | 'build' = 'all', priceCheck?: PriceCheckViewModel) {
  if (!desktop) return ''
  const current = intel.item?.raw === item.raw ? intel.item : undefined
  const result = current?.catalog
  const comparable = isComparableGear(item)
  const unidentified = item.flags.includes('Unidentified')
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const meta = planner.metas.find(row => row.id === preferences.character)
  const requestedSource = workbenchBuild.source
  const baseSnap = selected ? workbenchBuild.bases.get(baseScopeKey(selected.id, requestedSource)) : undefined
  const fallbackReport = selected && intel.report?.id === selected.id ? intel.report.data : undefined
  const baseReport = baseSnap?.report ?? fallbackReport
  const hasDraft = baseSnap ? baseSnap.hasDraft : Boolean(meta?.dirty)
  const activeSource = baseSnap ? baseSnap.sourceUsed : (requestedSource === 'draft' && hasDraft ? 'draft' : 'saved')
  const revision = baseSnap?.revision ?? ''
  const loadout = baseReport?.loadout
  const equipment = new Map(baseReport?.equipment.map(row => [row.slot, row]))
  const selectedSlot = selected && baseReport
    ? resolveWorkbenchSlot(item, baseReport.slots, selected.id, intel.comparisonSlot)
    : ''
  const equippedInSlot = selectedSlot ? equipment.get(selectedSlot) : undefined

  const cachedResult = selected && baseSnap && selectedSlot && !unidentified
    ? matchingCachedResult({
        itemRaw: item.raw,
        buildId: selected.id,
        source: activeSource,
        slot: selectedSlot,
        revision,
        loadout,
      })
    : undefined

  const targetIdentity = baseReport
    ? ['Lv ' + baseReport.level, baseReport.class, baseReport.ascendancy && baseReport.ascendancy !== 'None' ? baseReport.ascendancy : ''].filter(Boolean).join(' · ')
    : meta?.class
      ? ['Lv ' + meta.level, meta.class, meta.ascendancy && meta.ascendancy !== 'None' ? meta.ascendancy : ''].filter(Boolean).join(' · ')
      : ''

  const market = current?.market
  const estimate = market?.estimate
  const lookup = priceLookup(item)
  const link = ninjaReference(market?.league || preferences.league, lookup.category, estimate?.quote)
  const checkPrice = Boolean(lookup.name)

  const priceCheckSection = '<div id="wb-price-check-host">' +
    (priceCheck ? renderPriceCheckPanel(priceCheck) : '') +
    '</div>'

  const marketSection = priceCheckSection +
    '<section class="panel">' + panelTitle('market', 'Economy snapshot & Catalog') +
    (estimate ? '<div class="overlay-comparison">' + quoteLine(estimate) + triBreakdownMarkup(estimate.quote, estimate.snapshot, estimate.quantity) + '</div>' :
      '<p class="muted" role="status">' + e(market ? marketMessage(market) : 'Checking saved prices…') + '</p>') +
    (market?.warning || estimate?.snapshot.warning ? '<p class="fine">' + e(market?.warning || estimate?.snapshot.warning) + '</p>' : '') +
    '<div class="actions controls">' +
    (checkPrice ? '<button class="button primary" type="button" data-action="item-price"' + (intel.itemPriceBusy ? ' aria-disabled="true"' : '') + '>' + icon('refresh', 15) +
      (intel.itemPriceBusy ? 'Checking price…' : estimate ? 'Refresh price' : 'Check price') + '</button>' : '') +
    (lookup.category ? referenceAction(link.label, link.url) : '') +
    (lookup.name && directoryName(lookup.name) ? action('Value this stack', 'directory-copy', 'coins') : '') +
    (market?.status === 'setup' ? '<button class="button" data-nav="settings">Open Settings</button>' : '') +
    (estimate && !isStale(estimate.snapshot) ? action('Record loot estimate', 'record-quote', 'plus') : '') + '</div>' +
    '<div class="tool-divider">' + panelTitle('journal', 'Game catalog') +
    (result ? '<p class="muted">ExileData · PoE2 ' + e(result.patch) + '</p>' +
      (result.base ? '<h3 class="mt">' + currencyLabel(result.base.name) + '</h3><ul class="mod-list">' +
        result.base.facts.map(row => '<li>' + e(row) + '</li>').join('') + '</ul>' : '<p class="fine">No confirmed base match in this patch.</p>') +
      (result.modifiers.length ? '<details class="mt"><summary>Modifier identification · ' + e(result.modifiers.length) + '</summary><ul class="intelligence-list">' +
        affixRows(result) + '</ul><p class="fine">Advanced copy provides affix names and tier labels. Unknown, hybrid, and variant matches can remain unresolved.</p></details>' : '') :
      '<p class="muted">' + e(current?.error ?? 'Looking up local item data…') + '</p>') +
    (result?.crafting ? '<details class="mt"><summary>Crafting candidates · ' + e(result.crafting.open_prefixes + ' open prefixes, ' + result.crafting.open_suffixes + ' open suffixes') +
      '</summary><p class="fine">Examples from the base pool at this item level. Other crafting methods can change eligibility.</p><ul class="mod-list">' +
      result.crafting.examples.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></details>' : '') +
    '<div class="actions controls">' + referenceAction('PoE2DB reference', poe2dbItemReference(item, result)) + '</div></div></section>'

  let buildBody = ''
  if (!preferences.characters.length) {
    buildBody = empty('build', 'No PoB2 build imported yet',
      'Import or create a character in Build Planner to test copied gear against your real skills, passives, and attribute requirements.',
      '<button class="button primary" data-nav="builds">' + icon('build', 15) + 'Open Build Planner</button>')
  } else if (!comparable) {
    buildBody = empty('build', 'Not an equippable gear slot',
      'Character build simulation applies to weapons, armour, and jewellery. Switch to Market & Catalog for prices and game data.')
  } else if (unidentified) {
    buildBody = empty('shield', 'Identify item first',
      'Identify this item in Path of Exile 2 before simulating its stats and requirement checks against your build.')
  } else {
    const buildOptions = preferences.characters.map(row => {
      const m = planner.metas.find(entry => entry.id === row.id)
      return '<option value="' + e(row.id) + '"' + (row.id === selected?.id ? ' selected' : '') + '>' +
        e(row.name + (m?.dirty ? ' · draft' : '')) + '</option>'
    }).join('')

    const slotOptions = (baseReport?.slots ?? []).map(slot => {
      const gear = equipment.get(slot)
      const label = gear ? slot + ' · ' + (gear.name || gear.base) : slot + ' · Empty'
      return '<option value="' + e(slot) + '"' + (selectedSlot === slot ? ' selected' : '') + '>' + e(label) + '</option>'
    }).join('')

    const sourceControl = hasDraft
      ? '<div class="wb-source-group"><span class="field">Source</span>' +
          '<div class="planner-segmented" role="radiogroup" aria-label="Build comparison source">' +
            '<button type="button" role="radio" data-action="wb-build-source:draft" aria-checked="' + (requestedSource === 'draft') + '">Current draft</button>' +
            '<button type="button" role="radio" data-action="wb-build-source:saved" aria-checked="' + (requestedSource === 'saved') + '">Last save</button>' +
          '</div></div>'
      : '<div class="wb-source-group"><span class="field">Source</span>' +
          '<div class="wb-source-note"><span class="pill is-good">Last save</span><small>Matches draft</small></div></div>'

    const targetControls = '<div class="wb-target-bar">' +
      '<div class="wb-target-build"><label class="field" for="wb-build-select">Build</label><select id="wb-build-select">' + buildOptions + '</select></div>' +
      sourceControl +
      '<div class="wb-target-slot"><label class="field" for="pob-slot">Target slot</label>' +
        (baseReport
          ? '<select id="pob-slot"><option value="">Choose a slot</option>' + slotOptions + '</select>'
          : '<select id="pob-slot" disabled><option value="">Loading slots…</option></select>') +
      '</div></div>'

    let resultHtml = ''
    if (workbenchBuild.busy && !cachedResult) {
      resultHtml = '<div class="wb-calc-loading" role="status"><span class="wb-spinner" aria-hidden="true"></span>' +
        '<div><strong>Calculating against ' + e(selected?.name ?? 'build') + '…</strong>' +
        '<p class="muted">Testing ' + e(item.name) + (selectedSlot ? ' in ' + e(selectedSlot) : '') +
        ' (' + (activeSource === 'draft' ? 'Current draft' : 'Last save') + '). Your build is untouched.</p></div></div>'
    } else if (workbenchBuild.error && !cachedResult) {
      resultHtml = '<p class="error" role="alert">' + e(workbenchBuild.error) + '</p>' +
        '<div class="actions controls">' + action('Retry calculation', 'pob-compare', 'refresh') + '</div>'
    } else if (cachedResult) {
      const summary = summarizeBuildGearImpact(cachedResult.report, item)
      const glyph = summary.equipStatus === 'blocked' ? 'shield' : summary.tone === 'is-good' ? 'check' : summary.tone === 'is-warn' ? 'bolt' : 'pulse'
      const equipBadge = summary.equipStatus === 'blocked'
        ? '<span class="pill is-danger">Cannot equip</span>'
        : summary.equipStatus === 'partial'
          ? '<span class="pill is-warn">Partial PoB2 calc</span>'
          : '<span class="pill is-good">✓ Can equip</span>'

      const vitalMetrics = summary.metrics.filter(m => m.kind === 'vital')
      const resistMetrics = summary.metrics.filter(m => m.kind === 'resist')

      const applyAction = '<div class="wb-decision-actions">' +
        '<button type="button" class="button primary" data-action="wb-apply-draft"' + (intel.characterBusy ? ' disabled' : '') + '>' +
          icon('check', 15) + 'Try in Planner draft</button>' +
        (mode !== 'build' ? '<button type="button" class="button" data-action="wb-open-planner">' + icon('build', 15) + 'Open in Planner</button>' : '') +
        '<button type="button" class="button" data-action="pob-compare"' + (workbenchBuild.busy ? ' disabled' : '') + ' title="Recalculate with PoB2">' + icon('refresh', 14) + 'Recalculate</button>' +
        '<span class="wb-action-note">1 undoable edit in <b>' + e(selectedSlot) + '</b> · Save stays separate</span>' +
      '</div>'

      const breakdown = (summary.gains.length || summary.losses.length)
        ? '<div class="wb-breakdown">' +
            orderedChangeList(summary.gains, 'Gains', 'positive') +
            orderedChangeList(summary.losses, 'Losses', 'negative') +
          '</div>'
        : '<p class="fine">No differences in reported PoB2 statistics for this slot.</p>'

      const unsupportedHtml = summary.unsupported.length
        ? '<details class="mt"><summary>Unsupported modifiers · ' + summary.unsupported.length + '</summary><ul class="mod-list">' +
            summary.unsupported.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></details>'
        : ''

      resultHtml =
        (workbenchBuild.busy ? '<p class="fine wb-recalc-note" role="status">Updating calculation for the newly selected target…</p>' : '') +
        '<div class="verdict-banner ' + summary.tone + ' wb-verdict">' + icon(glyph, 17) +
          '<div><div class="wb-verdict-head"><strong>' + e(summary.headline) + '</strong>' + equipBadge + '</div>' +
          '<p>' + e(summary.detail) + '</p></div></div>' +
        '<div class="wb-kpi-grid" aria-label="Core PoB2 stat impacts">' + vitalMetrics.map(formatMetricTile).join('') + '</div>' +
        '<div class="wb-res-grid" aria-label="Elemental resistance changes">' + resistMetrics.map(formatMetricTile).join('') + '</div>' +
        applyAction +
        breakdown +
        unsupportedHtml +
        '<p class="fine">Read-only PoB2 ' + e(cachedResult.report.engine) + ' preview · ' +
          (cachedResult.sourceUsed === 'draft' ? 'Current draft' : 'Last save') +
          (cachedResult.loadout ? ' · Loadout: ' + e(cachedResult.loadout) : '') +
          ' · ' + e(selectedSlot + ' (' + (equippedInSlot ? (equippedInSlot.name || equippedInSlot.base) : 'Empty') + ')') + '.</p>'
    } else {
      resultHtml = '<div class="actions controls">' +
        action(workbenchBuild.busy ? 'Calculating…' : 'Compare with ' + (selected?.name ?? 'build'), 'pob-compare', 'pulse', true) +
        '</div>'
    }

    buildBody = targetControls + resultHtml
  }

  const headerContext = selected
    ? [
        targetIdentity,
        loadout ? 'Loadout: ' + loadout : '',
      ].filter(Boolean).join(' · ')
    : ''

  const buildSection = '<section class="panel wb-build-panel" id="wb-build-comparison">' +
    '<div class="wb-panel-head">' +
      '<div class="wb-panel-title">' + icon('build', 15) + '<h2>Build decision</h2></div>' +
      (headerContext ? '<span class="wb-panel-meta">' + e(headerContext) + '</span>' : '') +
    '</div>' +
    buildBody + '</section>'

  if (mode === 'market') return '<div id="item-intelligence">' + marketSection + '</div>'
  if (mode === 'build') return '<div id="item-intelligence">' + buildSection + '</div>'
  return '<div class="two-cols mt" id="item-intelligence">' + marketSection + buildSection + '</div>'
}

export function economyConversion(snapshot = intel.economy) {
  if (!snapshot || snapshot.category !== 'Currency') return ''
  const quantity = convert(snapshot, intel.selectedPrice, intel.conversionTo, intel.conversionQuantity)
  return quantity === undefined ? 'Choose two currencies and a valid amount.' :
    '<strong>≈ ' + e(amount(quantity.amount)) + '</strong> ' + currencyLabel(quantity.name, true)
}

function isCurrencyCategory(category: string) {
  return !category.startsWith('Unique') && category !== 'PrecursorTablets'
}

export function economyQuoteOptions(snapshot: EconomySnapshot) {
  const query = intel.priceQuery.trim().toLowerCase()
  const rows = snapshot.quotes.filter(row => row.name.toLowerCase().includes(query)).slice(0, 75)
  const selected = snapshot.quotes.find(row => row.id === intel.selectedPrice)
  if (selected && !rows.includes(selected)) rows.unshift(selected)
  return selectedCurrencyContent + '<option value="">Choose an item</option>' + rows.map(row =>
    currencyOption(row.id, row.name, intel.selectedPrice, '<span>' + e((row.variant ? ' · ' + row.variant : '') +
      (row.corrupted ? ' · Corrupted' : '') + ' · ' + amount(row.price)) + ' ' +
      currencyLabel(snapshot.primary_name, true) + '</span>', isCurrencyCategory(snapshot.category))).join('')
}

export function economyPanel() {
  if (!desktop) return ''
  const snapshot = intel.economy
  const loaded = snapshot?.category === preferences.category && snapshot.league === preferences.league ? snapshot : undefined
  const leagues = preferences.league && !intel.leagues.some(row => row.id === preferences.league)
    ? [{ id: preferences.league, name: preferences.league + ' · saved' }, ...intel.leagues] : intel.leagues
  const quote = loaded?.quotes.find(row => row.id === intel.selectedPrice)
  const watching = Boolean(quote && preferences.watch.some(row => row.id === quote.id && row.league === preferences.league && row.category === preferences.category))
  const options = loaded?.category === 'Currency' ? loaded.quotes.map(row => currencyOption(row.id, row.name, intel.conversionTo, '', true)).join('') : ''
  const link = ninjaReference(preferences.league, preferences.category, quote)
  return '<section class="panel mt">' + panelTitle('market', 'poe.ninja estimates') +
    '<div class="campaign-controls"><div><label class="field" for="ninja-league">Economy league</label><select id="ninja-league"><option value="">Detect active league</option>' +
      leagues
        .map(row => '<option value="' + e(row.id) + '"' + (row.id === preferences.league ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></div><div><label class="field" for="ninja-category">Category</label><select id="ninja-category">' +
      Object.entries(categories).map(([value, label]) => '<option value="' + e(value) + '"' + (value === preferences.category ? ' selected' : '') + '>' + e(label) + '</option>').join('') +
      '</select></div></div><div class="actions controls">' + action(intel.economyBusy ? 'Loading…' : 'Load market estimates', 'ninja-refresh', 'refresh', true) + referenceAction(link.label, link.url) + '</div>' +
    (loaded ? '<p class="callout">' + e(loaded.league + ' · Checked ' + snapshotTime(loaded.observed_at) + (isStale(loaded) ? ' · Stale data' : loaded.needs_refresh ? ' · Saved observation' : '') +
      (loaded.warning ? ' · ' + loaded.warning : '')) + '</p><p class="fine">Market estimates can differ from an actual sale.</p>' +
      '<div class="two-cols mt"><div><label class="field" for="ninja-filter">Filter prices</label><input id="ninja-filter" type="search" value="' + e(intel.priceQuery) + '">' +
      '<label class="field" for="ninja-quote">Price estimate</label><select id="ninja-quote" class="currency-select">' + economyQuoteOptions(loaded) + '</select>' +
      (quote ? '<div class="overlay-comparison">' + quoteLine({ quote, snapshot: loaded }) + triBreakdownMarkup(quote, loaded, 1) + '</div><div class="actions controls">' +
        action(watching ? 'Unwatch price' : 'Watch price', 'ninja-watch', 'pin') + '</div>' : '') + '</div>' +
      '<div>' + (quote?.trend.some(value => value !== null) ? '<h3>Recent trend</h3><p class="fine">Relative change' +
        (quote.trend_pair ? ' vs ' + currencyLabel(quote.trend_pair, true) : '') + '</p>' +
        (sparklineSvg(quote.trend, 160, 34) ? '<div class="mt tri-trend-box">' + sparklineSvg(quote.trend, 160, 34) + '</div>' : '') +
        '<ol class="price-trend">' + quote.trend.map(value =>
        '<li class="' + (value === null ? 'muted' : value >= 0 ? 'positive' : 'negative') + '">' + e(value === null ? '—' : (value > 0 ? '+' : '') + amount(value) + '%') + '</li>').join('') + '</ol>' : '') +
      (loaded.category === 'Currency' ? '<label class="field" for="ninja-to">Convert selected currency to</label><select id="ninja-to" class="currency-select">' + selectedCurrencyContent + '<option value="">Choose currency</option>' +
        options + '</select><label class="field" for="ninja-quantity">Amount to convert</label><input id="ninja-quantity" type="number" min="0" step="any" value="' + e(intel.conversionQuantity) +
        '"><div class="market-estimate" id="ninja-conversion">' + economyConversion(loaded) + '</div>' : '') + '</div></div>' : '') +
    (preferences.watch.length ? '<details class="mt" data-details-key="ninja-watchlist"><summary>Watchlist · ' + e(preferences.watch.length) + '</summary><ul class="intelligence-list">' +
      preferences.watch.map((row, index) => '<li><button type="button" class="text-button" data-action="ninja-watched:' + index + '">' +
        currencyLabel(row.name, isCurrencyCategory(row.category)) + '</button><small>' + e(row.league + ' · ' + categories[row.category]) + '</small></li>').join('') + '</ul></details>' : '') + '</section>'
}
