import { snapshotTime } from './item-insight-lines'
import { itemArtwork } from './item-card'
import type { TradeCurrency } from './market-valuation'
import type { TradeLeague, TradePriceCheckResult } from './native'
import {
  analyzePriceCheck,
  formatCompactPrice,
  type AnalyzedListing,
  type MarketRateSource,
  type PriceCheckAnalysis,
} from './price-check'
import {
  compilePriceCheckQuery,
  type PriceBoundMode,
  type PriceCheckDraft,
  type PriceTolerance,
  type TradePriceCurrencyOption,
  type TradeStatusOption,
} from './trade-search'
import { tradeStatScope, type TradeStatPool } from './trade-stats'
import { e, icon } from './ui'

export interface PriceCheckViewModel {
  prefix: 'ov-pc' | 'wb-pc'
  mode: 'compact' | 'full'
  draft: PriceCheckDraft
  result?: TradePriceCheckResult | null
  resultDraft?: PriceCheckDraft
  leagues: readonly TradeLeague[]
  loading: boolean
  loadingMore?: boolean
  error?: string
  dirty: boolean
  filtersOpen: boolean
  expandedListingId?: string
  cooldownRemainingSecs: number
  autoCheck?: boolean
  leagueMenuOpen?: boolean
  desktop: boolean
  hasActiveSession: boolean
  bundle: MarketRateSource | null | undefined
  defaultCurrency: TradeCurrency
}

const TOLERANCE_OPTIONS: readonly [Exclude<PriceTolerance, 'tier'>, string][] = [
  ['tight', '±8%'],
  ['fair', '±12%'],
  ['wide', '±22%'],
  ['exact', 'Exact'],
]

const BOUND_MODE_OPTIONS: readonly [PriceBoundMode, string, string][] = [
  ['range', 'Min–Max', 'Keep both minimum and maximum roll bounds'],
  ['min-only', 'Min+', 'Filter by minimum roll only (open upper bound)'],
]

const STATUS_OPTIONS: readonly [TradeStatusOption, string, string][] = [
  ['available', 'Buyout + Online', 'Instant buyout and online in-person sellers'],
  ['securable', 'Instant Buyout', 'Only async merchant instant buyout listings'],
  ['online', 'Online', 'Online in-person sellers'],
  ['any', 'All', 'Include offline sellers'],
]

const CURRENCY_FILTER_OPTIONS: readonly [TradePriceCurrencyOption, string, string][] = [
  ['', 'Any Currency', 'Any'],
  ['exalted', 'Exalted Orb', 'Ex'],
  ['chaos', 'Chaos Orb', 'Ch'],
  ['divine', 'Divine Orb', 'Div'],
]

const POOL_BADGE: Partial<Record<TradeStatPool, [string, string]>> = {
  pseudo: ['Pseudo', 'is-pseudo'],
  explicit: ['Explicit', 'is-explicit'],
  fractured: ['Fractured', 'is-fractured'],
  desecrated: ['Desecrated', 'is-desecrated'],
  implicit: ['Implicit', 'is-implicit'],
  enchant: ['Enchant', 'is-enchant'],
  crafted: ['Crafted', 'is-crafted'],
  rune: ['Rune', 'is-rune'],
}

function compactFilterLabel(filter: { label: string; unit: string; min?: number; max?: number }): string {
  const short = filter.label
    .replace(/^[+-]?\d+(?:\.\d+)?%? (?:increased |to )/i, '')
    .replace('Movement Speed', 'Move Speed')
    .replace(/^Total Elemental Res(?:istance)?$/, 'Ele Res')
    .replace('Lightning Resistance', 'Light Res')
    .replace(/\bResistance\b/g, 'Res')
    .replace(/^(?:Max|Maximum) Life$/, 'Life')
  const { unit } = filter
  const min = Number.isFinite(filter.min) ? filter.min : undefined
  const max = Number.isFinite(filter.max) ? filter.max : undefined
  if (min === undefined) return max === undefined ? short : `${short} ≤${max}${unit}`
  if (max === undefined) return `${short} ${min}${unit}+`
  if (min === max) return `${short} ${min}${unit}`
  return `${short} ${Math.min(min, max)}–${Math.max(min, max)}${unit}`
}

function renderActiveSummary(vm: PriceCheckViewModel): string {
  const { draft, prefix } = vm
  const active = draft.stats.filter(stat => stat.enabled && stat.ids.length)
  const statFilters = [...active.filter(stat => stat.matchMode === 'exact'), ...active.filter(stat => stat.matchMode === 'effect')]
    .map(stat => compactFilterLabel(stat) + ' · ' + (stat.pool !== 'pseudo' && stat.matchMode === 'effect' ? 'Effect' : tradeStatScope(stat)))
  const propertyFilters = draft.properties.filter(prop => prop.enabled && (Number.isFinite(prop.min) || Number.isFinite(prop.max)))
    .map(compactFilterLabel)
  const filters = [...statFilters, ...propertyFilters]
  const baseIsOptional = draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask'
  if (baseIsOptional && draft.matchBase && draft.itemBase) filters.push('Base ' + draft.itemBase)
  if (draft.corrupted !== 'any') filters.push(draft.corrupted === 'yes' ? 'Corrupted' : 'Clean')

  const status = STATUS_OPTIONS.find(([id]) => id === draft.status)?.[1]
  const tolerance = draft.tolerance === 'tier' ? 'Tier' : TOLERANCE_OPTIONS.find(([id]) => id === draft.tolerance)?.[1]
  const priceCurrency = draft.currency ? CURRENCY_FILTER_OPTIONS.find(([id]) => id === draft.currency)?.[1] : ''
  const badge = [status, tolerance, priceCurrency].filter(Boolean).join(' · ')
  return '<div class="pc-active-summary" role="group" aria-label="' + (vm.dirty ? 'Updated draft filters' : 'Active filters') + '">' +
    '<div class="pc-active-summary-head"><strong>' + (vm.dirty ? 'Updated Filters' : 'Active Search') + '</strong><span class="pc-active-status">' + e(badge) + '</span>' +
    '<button type="button" class="button pc-mini-btn" data-action="' + prefix + '-filters" aria-expanded="false">Edit filters (F)</button></div>' +
    '<div class="pc-active-summary-pills">' +
    filters.map(label => '<span class="pill is-compact is-muted">' + e(label) + '</span>').join('') +
    (draft.unmatchedModifiers.length ? '<span class="pc-unmatched-count">' + draft.unmatchedModifiers.length + ' unmatched on Trade</span>' : '') +
    '</div></div>'
}

function listingSummaryLine(row: AnalyzedListing): string {
  const it = row.raw
  const parts: string[] = []
  if (it.ilvl && it.ilvl > 0) parts.push(`iLvl ${it.ilvl}`)
  if (it.dps && it.dps >= 20) parts.push(`${Math.round(it.dps)} DPS`)
  else {
    if (it.armour && it.armour >= 20) parts.push(`${Math.round(it.armour)} AR`)
    if (it.evasion && it.evasion >= 20) parts.push(`${Math.round(it.evasion)} EV`)
    if (it.energy_shield && it.energy_shield >= 15) parts.push(`${Math.round(it.energy_shield)} ES`)
  }
  if (it.spirit && it.spirit > 0) parts.push(`${Math.round(it.spirit)} Spirit`)
  if (it.quality && it.quality > 0) parts.push(`Q${it.quality}%`)
  if (it.sockets > 0) parts.push(`${it.sockets}S`)
  if (it.corrupted) parts.push('Corrupted')
  if (!parts.length || (parts.length <= 2 && it.explicit_mods.length)) {
    const snippet = it.explicit_mods[0] ?? it.implicit_mods[0] ?? it.enchant_mods[0]
    if (snippet) parts.push(snippet.slice(0, 44) + (snippet.length > 44 ? '…' : ''))
  }
  return parts.join(' · ') || it.item_base
}

function normalizeModSkeleton(line: string): string {
  return line
    .replace(/(\d+(?:\.\d+)?)\s*\([+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\)/g, '$1')
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .toLowerCase()
}

function renderListingModsDrawer(row: AnalyzedListing, p: string, draft?: PriceCheckDraft): string {
  const it = row.raw
  const modSection = (title: string, lines: string[], pool: TradeStatPool, kindCls = '') => {
    const activeSkeletons = new Set((draft?.stats ?? [])
      .filter(s => s.enabled && !s.isPseudo && (s.ids.some(id => id.startsWith(pool + '.')) ||
        (s.matchMode === 'effect' && s.ids.some(id => id.startsWith('pseudo.')))))
      .flatMap(s => s.rawText.split(/\s+\+\s+/).map(normalizeModSkeleton)))
    return lines.length
      ? '<div class="pc-mod-sec"><small>' + e(title) + '</small><ul>' +
        lines.map(line => {
          const isMatched = activeSkeletons.has(normalizeModSkeleton(line))
          const cls = [kindCls, isMatched ? 'is-matched' : ''].filter(Boolean).join(' ')
          return '<li' + (cls ? ' class="' + e(cls) + '"' : '') + '>' + e(line) + '</li>'
        }).join('') +
        '</ul></div>'
      : ''
  }

  const hasAnyMod =
    it.enchant_mods.length ||
    it.implicit_mods.length ||
    it.fractured_mods.length ||
    it.desecrated_mods.length ||
    it.crafted_mods.length ||
    it.explicit_mods.length ||
    it.rune_mods.length

  const sellerMeta = [
    it.character ? `${it.character} (${it.account})` : it.account,
    row.raw.fee ? `Fee ${row.raw.fee.toLocaleString()} gold` : '',
  ].filter(Boolean).join(' · ')

  return '<div class="pc-listing-detail">' +
    '<div class="pc-detail-title">' + itemArtwork({ name: it.item_name, base: it.item_base, rarity: it.rarity, itemClass: draft?.itemClass ?? '' }, 'sm', it.corrupted) +
    '<strong>' + e(it.item_name) + '</strong>' +
    (it.item_base && it.item_base !== it.item_name ? '<span>' + e(it.item_base) + '</span>' : '') + '</div>' +
    (hasAnyMod
      ? '<div class="pc-mod-groups">' +
          modSection('Enchant', it.enchant_mods, 'enchant', 'is-enchant') +
          modSection('Implicit', it.implicit_mods, 'implicit', 'is-implicit') +
          modSection('Fractured', it.fractured_mods, 'fractured', 'is-fractured') +
          modSection('Desecrated', it.desecrated_mods, 'desecrated', 'is-desecrated') +
          modSection('Crafted', it.crafted_mods, 'crafted', 'is-crafted') +
          modSection('Explicit', it.explicit_mods, 'explicit') +
          modSection('Runes', it.rune_mods, 'rune', 'is-rune') +
        '</div>'
      : '') +
    '<div class="pc-detail-foot"><span class="fine">' + e(sellerMeta) + '</span>' +
    (it.whisper
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-whisper:' + e(encodeURIComponent(it.id)) + '">' +
        icon('copy', 12) + 'Whisper</button>'
      : '') +
    '</div></div>'
}

function renderFilterBuilder(vm: PriceCheckViewModel, activeCount: number): string {
  const { draft, prefix: p, mode } = vm
  const showBaseToggle = draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask'
  const showCorruptToggle = draft.mode !== 'currency'

  const statusChips = '<div class="pc-chip-group" role="group" aria-label="Seller status">' +
    STATUS_OPTIONS.map(([id, label, tip]) => {
      const active = draft.status === id
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="' + p + '-status:' + id +
        '" aria-pressed="' + active + '" title="' + e(tip) + '">' + e(label) + '</button>'
    }).join('') + '</div>'

  const tolEntries: readonly [PriceTolerance, string][] = draft.hasTierRanges
    ? [...TOLERANCE_OPTIONS, ['tier', 'Tier']]
    : TOLERANCE_OPTIONS

  const tolChips = '<div class="pc-chip-group" role="group" aria-label="Roll tolerance">' +
    tolEntries.map(([id, label]) => {
      const active = draft.tolerance === id
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="' + p + '-tol:' + id +
        '" aria-pressed="' + active + '"' + (id === 'tier' ? ' title="Snap to exact in-game modifier tier bracket"' : '') + '>' + e(label) + '</button>'
    }).join('') + '</div>'

  const boundChips = '<div class="pc-chip-group" role="group" aria-label="Range bounds">' +
    BOUND_MODE_OPTIONS.map(([id, label, tip]) => {
      const active = draft.boundMode === id
      return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="' + p + '-boundMode:' + id +
        '" aria-pressed="' + active + '" title="' + e(tip) + '">' + e(label) + '</button>'
    }).join('') + '</div>'

  const corruptChips = showCorruptToggle
    ? '<div class="pc-chip-group" role="group" aria-label="Corrupted filter">' +
      ([['any', 'Any'], ['no', 'Clean'], ['yes', 'Corrupted']] as const).map(([id, label]) => {
        const active = draft.corrupted === id
        return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="' + p + '-corrupted:' + id +
          '" aria-pressed="' + active + '">' + e(label) + '</button>'
      }).join('') + '</div>'
    : ''

  const currencyControl = mode === 'compact'
    ? '<div class="pc-chip-group pc-currency-chips" role="group" aria-label="Buyout currency filter">' +
      CURRENCY_FILTER_OPTIONS.map(([id, fullLabel, shortLabel]) => {
        const active = draft.currency === id
        return '<button type="button" class="' + (active ? 'active' : '') + '" data-action="' + p + '-currency:' + e(id) +
          '" aria-pressed="' + active + '" title="Buyout currency: ' + e(fullLabel) + '">' + e(shortLabel) + '</button>'
      }).join('') + '</div>'
    : '<select id="' + p + '-currency" class="pc-select" aria-label="Buyout currency filter">' +
      CURRENCY_FILTER_OPTIONS.map(([id, label]) =>
        '<option value="' + e(id) + '"' + (draft.currency === id ? ' selected' : '') + '>' + e(label) + '</option>',
      ).join('') + '</select>'

  const optionToggles =
    (showBaseToggle && draft.itemBase
      ? '<button type="button" class="pc-opt-pill' + (draft.matchBase ? ' active' : '') + '" data-action="' + p + '-opt:matchBase" aria-pressed="' + draft.matchBase +
        '" title="Restrict to exact base: ' + e(draft.itemBase) + '">' + (draft.matchBase ? '✓ ' : '') + 'Exact Base</button>'
      : '') +
    '<button type="button" class="pc-opt-pill' + (draft.collapseByAccount ? ' active' : '') + '" data-action="' + p + '-opt:collapse" aria-pressed="' + draft.collapseByAccount +
      '" title="Collapse multiple listings from the same account">' + (draft.collapseByAccount ? '✓ ' : '') + '1 per Seller</button>'

  const propRows = draft.properties.map(prop => {
    const minVal = prop.min !== undefined ? String(prop.min) : ''
    const maxVal = prop.max !== undefined ? String(prop.max) : ''
    const isDec = Boolean(prop.step && prop.step < 1)
    const stepAttr = isDec ? '0.1' : 'any'
    const stepKind = isDec ? 'decimal' : 'int'
    const wheelTip = 'Scroll to adjust (Shift ×5) · Click to type'
    const rollSnap = '<button type="button" class="pc-roll-snap" data-action="' + p + '-row-snap:prop:' +
      e(encodeURIComponent(prop.key)) + '" title="Click to cycle Min–Max / Min+ / Exact">' + e(prop.rolled + prop.unit) + '</button>'
    return '<div class="pc-filter-row is-prop' + (prop.enabled ? ' is-checked' : '') + '">' +
      '<div class="pc-check-wrap">' +
        '<label class="pc-check-label">' +
          '<input type="checkbox" data-focus-key="' + e(p + '-chk-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '"' + (prop.enabled ? ' checked' : '') + '>' +
          '<span class="pc-filter-text pc-property-text"><b>' + e(prop.label) + '</b>' +
          (prop.conditionNote ? '<small class="pc-condition-note">' + e(prop.conditionNote) + '</small>' : '') + '</span>' +
        '</label>' +
        (mode === 'full' ? rollSnap : '') +
      '</div>' +
      (mode === 'compact' ? rollSnap : '') +
      '<div class="pc-range-inputs">' +
        '<input type="number" step="' + stepAttr + '" inputmode="decimal" placeholder="min" aria-label="' + e(prop.label) + ' minimum" title="' + wheelTip + '" value="' + e(minVal) +
        '" data-focus-key="' + e(p + '-min-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '" data-pc-bound="min" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(prop.rolled)) + '">' +
        '<input type="number" step="' + stepAttr + '" inputmode="decimal" placeholder="max" aria-label="' + e(prop.label) + ' maximum" title="' + wheelTip + '" value="' + e(maxVal) +
        '" data-focus-key="' + e(p + '-max-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '" data-pc-bound="max" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(prop.rolled)) + '">' +
      '</div></div>'
  }).join('')

  const statRows = draft.stats.map(stat => {
    const minVal = stat.min !== undefined ? String(stat.min) : ''
    const maxVal = stat.max !== undefined ? String(stat.max) : ''
    const badge = POOL_BADGE[stat.pool]
    const affixTag = stat.affix
      ? '<span class="pc-affix-tag ' + (stat.affix === 'prefix' ? 'is-prefix' : 'is-suffix') + '" title="' + (stat.affix === 'prefix' ? 'Prefix' : 'Suffix') + '">' + (stat.affix === 'prefix' ? 'P' : 'S') + '</span>'
      : ''
    const tierTag = stat.tier ? '<span class="pc-tier-tag" title="Observed Tier ' + stat.tier + '">T' + stat.tier + '</span>' : ''
    const localTag = stat.isLocal ? '<span class="pc-pool-tag is-local">Local</span>' : ''
    const inferred = !stat.isPseudo && !stat.originObserved
    const poolTag = badge && !(stat.pool === 'explicit' && inferred)
      ? '<span class="pc-pool-tag ' + badge[1] + '"' +
        (inferred ? ' title="Trade index inferred from the copied modifier">Trade: ' : '>') + badge[0] + '</span>'
      : ''
    const exact = stat.matchMode === 'exact'
    const scopeLabel = tradeStatScope(stat)
    const toggleTitle = exact
      ? 'Requires the ' + stat.pool + ' Trade origin. Click to compare the stat effect across origins.'
      : stat.ids.some(id => id.startsWith('pseudo.'))
        ? 'Matches the total effect on the listed item. Click to require the inspected origin.'
        : 'Matches the same effect in any supported origin. Click to require the inspected origin.'
    const scopeControl = stat.comparableSupported
      ? '<button type="button" class="pc-scope-control' + (exact ? ' is-exact' : '') +
        '" data-action="' + p + '-origin:' + e(encodeURIComponent(stat.key)) + '" aria-pressed="' + exact +
        '" title="' + e(toggleTitle) + '">' + e(scopeLabel) + '</button>'
      : stat.limitationNote
        ? '<span class="pc-scope-control pc-scope-limited" tabindex="0" aria-label="' + e(stat.limitationNote) + '" title="' + e(stat.limitationNote) + '">Exact only</span>'
        : ''
    const stepKind = stat.statCategory === 'decimal' || (stat.rolled !== undefined && !Number.isInteger(stat.rolled)) ? 'decimal' : 'int'
    const wheelTip = 'Scroll to adjust (Shift ×5) · Click to type'
    const rollChip = stat.rolled !== undefined
      ? '<button type="button" class="pc-roll-snap" data-action="' + p + '-row-snap:stat:' + e(encodeURIComponent(stat.key)) + '" title="Rolled ' + e(stat.rolled + stat.unit) +
        (stat.tierRange ? ' (tier ' + stat.tierRange[0] + '–' + stat.tierRange[1] + ')' : '') + ' · Click to cycle Min–Max / Min+ / Exact">' +
        e(stat.rolled + stat.unit) + (stat.tierRange ? ' [' + e(stat.tierRange[0] + '–' + stat.tierRange[1]) + ']' : '') + '</button>'
      : '<span class="pc-roll-spacer" aria-hidden="true"></span>'
    return '<div class="pc-filter-row' + (stat.enabled ? ' is-checked' : '') + '">' +
      '<div class="pc-stat-criterion"><label class="pc-check-label" title="' + e(stat.rawText) + '">' +
        '<input type="checkbox" data-focus-key="' + e(p + '-chk-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '"' + (stat.enabled ? ' checked' : '') + '>' +
        '<span class="pc-filter-text">' + affixTag + tierTag + '<span class="pc-mod-name">' + e(stat.label) + '</span>' + poolTag + localTag + '</span>' +
      '</label>' + scopeControl + '</div>' +
      rollChip +
      (stat.rolled !== undefined
        ? '<div class="pc-range-inputs">' +
            '<input type="number" step="' + (stepKind === 'decimal' ? '0.1' : 'any') + '" inputmode="decimal" placeholder="min" aria-label="' + e(stat.label) + ' minimum" title="' + wheelTip + '" value="' + e(minVal) +
            '" data-focus-key="' + e(p + '-min-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '" data-pc-bound="min" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(stat.rolled)) + '">' +
            '<input type="number" step="' + (stepKind === 'decimal' ? '0.1' : 'any') + '" inputmode="decimal" placeholder="max" aria-label="' + e(stat.label) + ' maximum" title="' + wheelTip + '" value="' + e(maxVal) +
            '" data-focus-key="' + e(p + '-max-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '" data-pc-bound="max" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(stat.rolled)) + '">' +
          '</div>'
        : '<span class="pc-exact-tag">Exact</span>') +
      '</div>'
  }).join('')

  const unmatchedTitle = draft.unmatchedModifiers.length + ' unmatched modifier' +
    (draft.unmatchedModifiers.length === 1 ? '' : 's') + ' · not filtered on Trade'
  const unmatchedLines = '<ul>' + draft.unmatchedModifiers.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>'
  const unmatchedHtml = !draft.unmatchedModifiers.length ? '' : mode === 'compact'
    ? '<div class="pc-unmatched"><strong>' + unmatchedTitle + '</strong>' + unmatchedLines + '</div>'
    : '<details class="pc-unmatched" data-details-key="' + p + '-unmatched"><summary>' + unmatchedTitle + '</summary>' + unmatchedLines + '</details>'

  const rowsHtml = (propRows ? '<div class="pc-prop-grid">' + propRows + '</div>' : '') +
    (statRows ? '<div class="pc-stat-list">' + statRows + '</div>' : '') +
    unmatchedHtml

  const affixSummary = draft.prefixCount !== undefined || draft.suffixCount !== undefined
    ? (() => {
        const maxPerSide = /\bjewels?\b/i.test(draft.itemClass) ? 2 : 3
        const pCnt = draft.prefixCount ?? 0
        const sCnt = draft.suffixCount ?? 0
        const openParts = draft.rarity === 'Rare'
          ? [pCnt < maxPerSide ? `${maxPerSide - pCnt} open P` : '', sCnt < maxPerSide ? `${maxPerSide - sCnt} open S` : ''].filter(Boolean).join(', ')
          : ''
        return '<span class="pc-affix-summary" title="Prefix / Suffix count">' + pCnt + 'P / ' + sCnt + 'S' + (openParts ? ' · ' + e(openParts) : '') + '</span>'
      })()
    : ''

  const columnHeaders = '<div class="pc-col-headers" aria-hidden="true"><span class="pc-col-roll">Roll</span><span>Min</span><span>Max</span></div>'
  const toolbarHtml = rowsHtml
    ? '<div class="pc-filter-toolbar">' +
        '<div class="pc-bulk-chips">' +
          affixSummary +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:smart" title="Auto-select the highest-impact modifiers">Smart</button>' +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:all" title="Enable all mapped modifiers">All</button>' +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:none" title="Uncheck all modifiers and properties">None</button>' +
        '</div>' +
        (mode === 'full' ? columnHeaders : '') +
      '</div>'
    : ''

  return '<div class="pc-filters-drawer">' +
    '<div class="pc-controls-bar" data-no-poe-terms>' + statusChips + tolChips + boundChips + '</div>' +
    '<div class="pc-controls-sub" data-no-poe-terms>' + corruptChips + currencyControl + '<div class="pc-opt-row">' + optionToggles + '</div></div>' +
    toolbarHtml +
    (rowsHtml
      ? '<div class="pc-filter-list" data-scroll-key="' + p + '-filters">' + (mode === 'compact' ? columnHeaders : '') + rowsHtml + '</div>'
      : '<p class="fine pc-empty-note">Base/item name search — no modifier filters needed.</p>') +
    '<div class="pc-filters-foot">' +
      '<span class="fine" data-pc-active-count>' + activeCount + (activeCount === 1 ? ' filter' : ' filters') + ' active' + (vm.dirty ? ' · Changed' : '') + '</span>' +
      '<div class="pc-filters-actions">' +
        '<button type="button" class="button pc-mini-btn" data-action="' + p + '-reset">Reset</button>' +
        '<button type="button" class="button pc-mini-btn' + (mode === 'compact' || vm.dirty ? ' primary' : '') + '" data-action="' + p + '-refresh"' + (vm.loading || vm.loadingMore ? ' disabled' : '') + '>' +
          icon('search', 12) + (vm.loading ? 'Searching…' : 'Search Now') + '</button>' +
      '</div>' +
    '</div></div>'
}

function renderHistogram(analysis: PriceCheckAnalysis): string {
  if (!analysis.buckets.length) return ''
  const maxPct = Math.max(...analysis.buckets.map(b => b.pct), 1)
  return '<div class="pc-histogram" aria-label="Listed price distribution">' +
    analysis.buckets.map(b => {
      const h = Math.max(18, Math.round((b.pct / maxPct) * 100))
      const cls = b.isOutlier ? ' is-outlier' : b.isMedian ? ' is-median' : ''
      return '<div class="pc-hist-col' + cls + '" title="' + e(`${b.count} listings · ${b.label}`) + '">' +
        '<span class="pc-hist-count">' + b.count + '</span>' +
        '<div class="pc-hist-bar-wrap"><div class="pc-hist-bar" style="height:' + h + '%"></div></div>' +
        '<small class="pc-hist-label">' + e(b.label) + '</small></div>'
    }).join('') + '</div>'
}

function renderListingsTable(vm: PriceCheckViewModel, analysis: PriceCheckAnalysis, result: TradePriceCheckResult): string {
  const { prefix: p, expandedListingId } = vm
  if (!analysis.listings.length) {
    return '<div class="pc-empty-matches">' +
      '<p><strong>No matching live listings found</strong> on PoE2 Trade (' + e(result.league) + ').</p>' +
      (!vm.dirty && analysis.relaxations.length
        ? '<div class="pc-relax-row"><span>Try broadening:</span>' +
          analysis.relaxations.map(rel =>
            '<button type="button" class="button pc-mini-btn" data-action="' + p + '-relax:' + e(rel.kind + (rel.param ? ':' + encodeURIComponent(rel.param) : '')) + '">' +
              e(rel.label) + '</button>',
          ).join('') + '</div>'
        : '') +
      '</div>'
  }

  const rowsHtml = analysis.listings.map(row => {
    const it = row.raw
    const expanded = expandedListingId === it.id
    const statusCls = it.instant_buyout ? 'is-buyout' : it.online ? (it.afk ? 'is-afk' : 'is-online') : 'is-offline'
    const statusText = it.instant_buyout ? 'Buyout' : it.online ? (it.afk ? 'AFK' : 'Online') : 'Offline'
    const statusTitle = it.instant_buyout
      ? `Instant merchant buyout${it.fee ? ` · ${it.fee.toLocaleString()} gold fee` : ''}`
      : it.online ? (it.afk ? 'Seller is AFK' : 'Seller is online') : 'Seller is offline'

    return '<div class="pc-listing-item' + (row.isOutlier ? ' is-outlier' : '') + (expanded ? ' is-expanded' : '') + '">' +
      '<button type="button" class="pc-listing-row" data-action="' + p + '-expand:' + e(encodeURIComponent(it.id)) + '" aria-expanded="' + expanded + '">' +
        '<span class="pc-col-price">' +
          '<strong>' + e(row.priceLabel) + '</strong>' +
          (row.secondaryLabel ? '<small>' + e(row.secondaryLabel) + '</small>' : '') +
          (row.isOutlier ? '<small class="pc-outlier-tag" title="' + e(row.outlierReason ?? 'Below remaining sample median') + '">Low outlier</small>' : '') +
          (row.displayValue === undefined && row.priceLabel !== 'Unpriced' ? '<small class="pc-unconverted-tag">Not converted</small>' : '') +
        '</span>' +
        '<span class="pc-col-status" title="' + e(statusTitle) + '">' +
          '<span class="pc-status-pill ' + statusCls + '">' + (it.instant_buyout ? '⚡ ' : '') + e(statusText) + '</span>' +
          '<small class="' + (row.isStale ? 'is-stale' : '') + '">' + e(row.ageLabel) + '</small>' +
        '</span>' +
        '<span class="pc-col-spec">' +
          '<span class="pc-spec-line">' + e(listingSummaryLine(row)) + '</span>' +
          '<small class="pc-seller-line">' + e(it.character || it.account) + '</small>' +
        '</span>' +
        '<span class="pc-col-chev">' + icon('chevron', 13) + '</span>' +
      '</button>' +
      (expanded ? renderListingModsDrawer(row, p, vm.resultDraft ?? vm.draft) : '') +
      '</div>'
  }).join('')

  const lowMatchRelax = !vm.dirty && result.total <= 2 && analysis.relaxations.length
    ? '<div class="pc-relax-row pc-relax-thin"><span>Few matches (' + result.total + '):</span>' +
      analysis.relaxations.map(rel =>
        '<button type="button" class="button pc-mini-btn" data-action="' + p + '-relax:' + e(rel.kind + (rel.param ? ':' + encodeURIComponent(rel.param) : '')) + '">' +
          e(rel.label) + '</button>',
      ).join('') + '</div>'
    : ''

  const head = '<div class="pc-listings-head" aria-hidden="true">' +
    '<span>Price</span><span>Status</span><span>Specs &amp; Seller</span><span></span></div>'
  return (vm.mode === 'full' ? head : '') +
    '<div class="pc-listings-wrap" data-scroll-key="' + p + '-listings">' + (vm.mode === 'compact' ? head : '') + rowsHtml + '</div>' + lowMatchRelax
}

export function renderPriceCheckPanel(vm: PriceCheckViewModel): string {
  const { draft, result, prefix: p, mode } = vm
  const controlIconSize = mode === 'full' ? 16 : 12
  const compiled = compilePriceCheckQuery(draft)
  const leagueList = vm.leagues.some(l => l.id === draft.league)
    ? vm.leagues
    : [{ id: draft.league, text: draft.league }, ...vm.leagues]
  const activeLeagueEntry = leagueList.find(l => l.id === draft.league)
  const activeLeagueText = activeLeagueEntry?.text || activeLeagueEntry?.id || draft.league

  const leagueControl = mode === 'compact'
    ? '<div class="pc-league-wrap">' +
        '<button type="button" id="' + p + '-league-btn" class="pc-league-btn' + (vm.leagueMenuOpen ? ' active' : '') + '" data-action="' + p + '-league-toggle" aria-expanded="' + Boolean(vm.leagueMenuOpen) + '" aria-haspopup="menu" title="Select Trade league">' +
          '<span>' + e(activeLeagueText) + '</span>' + icon('chevron', 11) +
        '</button>' +
        (vm.leagueMenuOpen
          ? '<div class="pc-league-menu" role="menu" aria-label="Trade league">' +
            leagueList.map(l => {
              const active = l.id === draft.league
              return '<button type="button" role="menuitem" class="pc-league-option' + (active ? ' active' : '') + '" data-action="' + p + '-league-pick:' + e(encodeURIComponent(l.id)) + '">' +
                e(l.text || l.id) + '</button>'
            }).join('') + '</div>'
          : '') +
      '</div>'
    : '<select id="' + p + '-league" class="pc-select pc-league-select" aria-label="Trade league">' +
      leagueList.map(l => '<option value="' + e(l.id) + '"' + (l.id === draft.league ? ' selected' : '') + '>' + e(l.text || l.id) + '</option>').join('') +
      '</select>'

  const autoBtn = mode === 'compact'
    ? '<button type="button" class="pc-opt-pill' + (vm.autoCheck ? ' active' : '') + '" data-action="' + p + '-auto" aria-pressed="' + Boolean(vm.autoCheck) +
      '" title="Automatically check live listings when capturing an item">Auto</button>'
    : ''

  const filterToggleBtn = '<button type="button" class="button pc-mini-btn' + (vm.filtersOpen ? ' active' : '') + '" data-action="' + p + '-filters" aria-expanded="' + vm.filtersOpen + '">' +
    icon('settings', controlIconSize) + (mode === 'compact'
      ? (result ? 'View results' : 'Done editing') : 'Filters (' + compiled.activeFilterCount + ')') + '</button>'

  const primarySearchLabel = vm.loading ? 'Checking…' : result ? (vm.dirty ? 'Search Updated' : 'Refresh') : 'Price Check'
  const primaryAction = result ? `${p}-refresh` : `${p}-run`
  const cancelBtn = '<button type="button" class="button danger pc-cancel-btn" data-action="' + p + '-cancel">' +
    icon('close', 13) + 'Cancel</button>'
  const searchBtn = vm.desktop
    ? '<button type="button" class="button primary pc-mini-btn' + (vm.dirty || !result ? ' is-accent-glow' : '') + '" data-action="' + primaryAction + '"' +
      (vm.loading || vm.loadingMore ? ' disabled' : '') + '>' + icon(vm.loading ? 'refresh' : 'search', controlIconSize) + e(primarySearchLabel) + '</button>'
    : ''

  const headerHtml = '<div class="pc-head">' +
    '<div class="pc-head-title">' + icon('market', mode === 'full' ? 18 : 14) + '<strong>Live Price Check</strong>' + leagueControl + '</div>' +
    '<div class="pc-head-actions">' + autoBtn + (mode === 'full'
      ? filterToggleBtn + searchBtn + (vm.loading ? cancelBtn : '') : vm.filtersOpen ? filterToggleBtn : '') + '</div>' +
    '</div>'

  let bodyHtml = ''

  if (vm.cooldownRemainingSecs > 0) {
    bodyHtml += '<div class="pc-banner is-warn" role="status">' + icon('clock', 14) +
      '<span>PoE2 Trade rate limit cooling down — ready in <b data-pc-cooldown-text>' + vm.cooldownRemainingSecs + 's</b>.</span></div>'
  }

  if (vm.error) {
    bodyHtml += '<div class="pc-banner is-danger" role="alert">' + icon('bolt', 14) +
      '<span>' + e(vm.error) + '</span></div>'
  }

  const filtersHtml = vm.filtersOpen ? renderFilterBuilder(vm, compiled.activeFilterCount) : ''
  let resultHtml = ''
  let analysis: PriceCheckAnalysis | undefined
  let countText = ''
  if (!vm.desktop) {
    resultHtml = '<p class="fine pc-empty-note">Live GGG Trade API price checks run inside the Lumina desktop app. Open PoE2 Trade via the button below to search in your browser.</p>'
  } else if (vm.loading && !result) {
    resultHtml = '<div class="pc-loading"><span class="wb-spinner" aria-hidden="true"></span>' +
      '<div role="status"><strong>Searching ' + e(draft.league) + ' Trade…</strong>' +
      '<small>Matching ' + e(draft.itemName) + ' against live seller listings</small></div>' + (mode === 'full' ? cancelBtn : '') + '</div>'
  } else if (result && !result.rate_limited_secs) {
    analysis = analyzePriceCheck(result, vm.resultDraft ?? draft, vm.bundle, vm.defaultCurrency)
    countText = result.total >= 10000 ? '10,000+ matching' : `${result.total.toLocaleString()} matching`
    const sampleMeta = `${analysis.fetchedCount} lowest fetched · ${analysis.comparableCount} comparable` +
      (analysis.outlierCount > 0 ? ` (${analysis.sampleCount} in median)` : '')
    const freshText = (result.cached ? 'Cached · ' : '') + snapshotTime(result.fetched_at) +
      (vm.dirty ? ' · Previous search' : '')
    const floorPrice = analysis.floor === undefined ? '' : formatCompactPrice(analysis.floor) + ' ' + analysis.displayUnit
    const estimateDetails = mode === 'compact'
      ? (floorPrice ? '<span><b>Floor</b> ' + e(floorPrice) + '</span>' : '') +
        (analysis.secondaryNote ? '<span>' + e(analysis.secondaryNote) + '</span>' : '')
      : (floorPrice ? ' · Floor ' + e(floorPrice) : '') +
        (analysis.secondaryNote ? ' · ' + e(analysis.secondaryNote) : '')
    const statsGrid = analysis.median !== undefined
      ? '<div class="pc-summary-hero">' +
          '<div class="pc-hero-main">' +
            '<span class="pc-hero-range">' + e(analysis.rangeLabel) + '</span>' +
            '<div class="pc-hero-sub">' +
              '<b>' + e(analysis.medianLabel) + '</b>' + estimateDetails +
            '</div>' +
          '</div>' +
          '<div class="pc-hero-meta">' +
            '<span class="pill is-accent is-compact">' + e(countText) + '</span>' +
            '<small>' + e(result.league + ' · ' + sampleMeta) + '</small>' +
            '<small>' + e(freshText) + (vm.loading ? ' · Updating…' : '') + '</small>' +
          '</div>' +
        '</div>'
      : '<div class="pc-summary-hero">' +
          '<div class="pc-hero-main">' +
            '<span class="pc-hero-range">No comparable prices in sample</span>' +
          '</div>' +
          '<div class="pc-hero-meta">' +
            '<span class="pill is-muted is-compact">' + e(countText) + '</span>' +
            '<small>' + e(result.league + ' · ' + sampleMeta) + '</small>' +
            '<small>' + e(freshText) + (vm.loading ? ' · Updating…' : '') + '</small>' +
          '</div>' +
        '</div>'

    const notesHtml =
      (analysis.scopeNote ? '<p class="fine pc-scope-note">' + e(analysis.scopeNote) + '</p>' : '') +
      (analysis.sparseWarning ? '<div class="pc-banner is-warn">' + icon('info', 13) + '<span>' + e(analysis.sparseWarning) + '</span></div>' : '') +
      (analysis.rawFallback ? '<p class="fine pc-raw-note">Showing raw listing currency (' + e(analysis.displayCurrency) + ') — refresh Currency economy to convert mixed currencies.</p>' : '') +
      (analysis.exclusionNote ? '<p class="fine pc-raw-note">' + e(analysis.exclusionNote) + '</p>' : '') +
      (analysis.conversionStale && analysis.conversionObservedAt ? '<p class="fine pc-raw-note">Currency conversion rates observed ' + e(snapshotTime(analysis.conversionObservedAt)) + ' (' + e(analysis.conversionSource === 'exchange' ? 'GGG Exchange' : 'poe.ninja') + ' · stale).</p>' : '') +
      (analysis.outlierWarning ? '<div class="pc-banner is-warn">' + icon('bolt', 13) + '<span>' + e(analysis.outlierWarning) + '</span></div>' : '') +
      (analysis.staleWarning ? '<div class="pc-banner is-muted">' + icon('clock', 13) + '<span>' + e(analysis.staleWarning) + '</span></div>' : '')

    resultHtml = statsGrid +
      notesHtml +
      renderHistogram(analysis) +
      renderListingsTable(vm, analysis, result) +
      '<p class="fine pc-disclaimer">Cheapest-first Trade asking prices (' + e(result.league) + ', ' + e(sampleMeta) + '), not completed sales.</p>'
  } else if (!result && !vm.error && vm.cooldownRemainingSecs === 0) {
    resultHtml = '<div class="pc-idle-note">' +
      '<p class="fine">Inspect live asking prices, review sample spreads, and refine modifier bounds.' + (mode === 'compact' ? ' Press <kbd>P</kbd> to search.' : '') + '</p>' +
      '</div>'
  }
  if (mode === 'compact' && vm.filtersOpen) {
    if (analysis && analysis.listings.length > 0) {
      const prevBar = '<div class="pc-prev-bar">' +
        '<span>' + (analysis.median !== undefined
          ? '<strong>' + e(analysis.rangeLabel) + '</strong> · ' + e(analysis.medianLabel) + ' · '
          : '') + '<span class="pc-prev-count">' + e(countText) + '</span></span>' +
        '</div>'
      bodyHtml += prevBar + filtersHtml
    } else if (analysis && analysis.listings.length === 0) {
      bodyHtml += resultHtml + filtersHtml
    } else if (vm.loading && !result) {
      bodyHtml += resultHtml + filtersHtml
    } else {
      bodyHtml += filtersHtml
    }
  } else {
    bodyHtml += filtersHtml + resultHtml
  }

  const tradeUrl = (!vm.dirty && result?.trade_url) || compiled.fallbackUrl
  const footerHtml = '<div class="pc-foot">' +
    (result?.more_ids.length
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-more"' + (vm.loadingMore ? ' disabled' : '') + '>' +
        icon('plus', mode === 'full' ? controlIconSize : 11) + (vm.loadingMore ? 'Loading…' : `Load ${Math.min(10, result.more_ids.length)} more`) + '</button>' +
        (vm.loadingMore && mode === 'full' ? cancelBtn : '')
      : '') +
    (!vm.loading && !vm.loadingMore && (result || vm.error)
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-clear">' + icon('close', controlIconSize) + (mode === 'compact' ? 'Clear results' : 'Clear') + '</button>'
      : '') +
    (mode === 'full' ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-open-trade" data-url="' + e(tradeUrl) + '">' +
      icon('external', controlIconSize) + 'PoE2 Trade</button>' : '') +
    (analysis?.copyText
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-copy">' + icon('copy', controlIconSize) + 'Copy Est.</button>'
      : '') +
    (vm.hasActiveSession && analysis?.logPayload
      ? '<button type="button" class="button primary pc-mini-btn" data-action="' + p + '-log">' + icon('plus', controlIconSize) + 'Log</button>'
      : '') +
    '</div>'

  return '<section class="overlay-card pc-card pc-mode-' + mode + '" aria-label="Live PoE2 Trade Price Checker">' +
    headerHtml + (mode === 'compact' && !vm.filtersOpen ? renderActiveSummary(vm) : '') + bodyHtml +
    (mode === 'full' || (!vm.filtersOpen && (result || vm.error || analysis?.copyText)) ? footerHtml : '') + '</section>'
}
