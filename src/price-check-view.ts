import { listingTextRule } from './listing-text'
import { legacyWorkspaces } from './workspace-policy'
import type { PairedResult } from './market-search'
import { currencyMark, priceHtml } from './currency-view'
import { additiveModifierStats } from './items'
import { analyzeDesk, draftProblem, newDesk, sampleLabels, type DeskState } from './price-desk'
import { deskIntro, deskLayout, deskSummary, retainedSampleLabel, tradeFeedback, deskToolbar, listingComparison, priceInputs, renderPriceBreakdown } from './price-desk-view'
import { snapshotTime } from './item-insight-lines'
import { itemArtwork } from './item-card'
import type { TradeCurrency } from './market-valuation'
import type { TradeLeague, TradeListing, TradePriceCheckResult } from './native'
import {
  canVisitSeller,
  formatCompactPrice,
  type AnalyzedListing,
  type MarketRateSource,
  type PriceCheckAnalysis,
} from './price-check'
import {
  TRADE_COMPLEXITY_LIMIT,
  compilePriceCheckQuery,
  isKeyUniqueStat,
  type CompiledPriceCheckQuery,
  type PriceBoundMode,
  type PriceCheckDraft,
  type PriceStatFilter,
  type PriceTolerance,
  type TradePriceCurrencyOption,
  type TradeStatusOption,
} from './trade-search'
import { renderRuneCraftPreview } from './price-craft-preview-view'
import { renderAdvancedTradeOptions, renderBulkTrade, renderSavedItemTrend, renderTradeRateStatus } from './price-check-options'
import { listingStatIdentity, normalizeModSkeleton, tradeStatScope, type TradeStatPool } from './trade-stats'
import { e, icon } from './ui'
import { renderObservedAnointment } from './price-anointment-view'
import { renderPriceCheckReferences } from './price-check-references'

export interface PriceCheckViewModel {
  prefix: 'ov-pc' | 'wb-pc'
  mode: 'compact' | 'full'
  draft: PriceCheckDraft
  result?: PairedResult | null
  onlyActive?: boolean
  desk?: DeskState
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
  ['tight', 'Tight'],
  ['fair', 'Fair'],
  ['wide', 'Wide'],
  ['exact', 'Exact roll'],
]

const BOUND_MODE_OPTIONS: readonly [PriceBoundMode, string, string][] = [
  ['range', 'Min–Max', 'Keep both minimum and maximum roll bounds'],
  ['min-only', 'Min+', 'Filter by minimum roll only (open upper bound)'],
]

const STATUS_OPTIONS: readonly [TradeStatusOption, string, string][] = [
  ['securable', 'Instant Buyout', 'Only async merchant instant buyout listings'],
  ['available', 'Buyout + Online', 'Instant buyout and online in-person sellers'],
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
  pseudo: ['Derived', 'is-pseudo'],
  explicit: ['Explicit', 'is-explicit'],
  fractured: ['Fractured', 'is-fractured'],
  desecrated: ['Desecrated', 'is-desecrated'],
  implicit: ['Implicit', 'is-implicit'],
  enchant: ['Enchant', 'is-enchant'],
  crafted: ['Crafted', 'is-crafted'],
  rune: ['Rune', 'is-rune'],
  sanctum: ['Sanctum', 'is-sanctum'],
  skill: ['Skill', 'is-skill'],
}

function compactFilterLabel(filter: { label: string; unit: string; min?: number; max?: number }): string {
  const short = filter.label
    .replace(/^[+-]?\d+(?:\.\d+)?%? (?:increased |to )/i, '')
    .replace('Movement Speed', 'Move Speed')
    .replace(/^Total Elemental Res(?:istance)?$/, 'Ele Res')
    .replace('Lightning Resistance', 'Light Res')
    .replace(/\bResistances?\b/g, 'Res')
    .replace(/^(?:Max|Maximum) Life$/, 'Life')
  const { unit } = filter
  const min = Number.isFinite(filter.min) ? filter.min : undefined
  const max = Number.isFinite(filter.max) ? filter.max : undefined
  if (min === undefined) return max === undefined ? short : `${short} ≤${max}${unit}`
  if (max === undefined) return `${short} ${min}${unit}+`
  if (min === max) return `${short} ${min}${unit}`
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  return lo < 0 || hi < 0 ? `${short} ${lo}${unit} to ${hi}${unit}` : `${short} ${lo}–${hi}${unit}`
}

export function formatFilterCountLabel(
  compiled: Pick<CompiledPriceCheckQuery, 'activeFilterCount' | 'compactedStatKeys' | 'estimatedComplexity'>,
  dirty: boolean,
): string {
  const { activeFilterCount: n, compactedStatKeys, estimatedComplexity } = compiled
  const parts = [`${n} ${n === 1 ? 'filter' : 'filters'} active`]
  if (estimatedComplexity > TRADE_COMPLEXITY_LIMIT) {
    parts.push('May exceed guest Trade limit')
  } else if (compactedStatKeys.length > 0) {
    parts.push(`${compactedStatKeys.length} exact for Trade limit`)
  }
  if (dirty) parts.push('Changed')
  return parts.join(' · ')
}

function renderActiveSummary(vm: PriceCheckViewModel): string {
  // This disclosure lives with the displayed results, not inside the draft editor.
  const draft = vm.resultDraft ?? vm.draft
  const compiled = compilePriceCheckQuery(draft)
  const compacted = new Set(compiled.compactedStatKeys)
  const active = draft.stats.filter(stat => stat.enabled && stat.ids.length)
  const effectiveMode = (stat: PriceStatFilter) => compacted.has(stat.key) ? 'exact' as const : stat.matchMode
  const statFilters = [
    ...active.filter(stat => effectiveMode(stat) === 'exact'),
    ...active.filter(stat => effectiveMode(stat) === 'effect'),
  ].map(stat => {
    const mode = effectiveMode(stat)
    const effectiveStat = mode === 'exact' && stat.matchMode !== 'exact'
      ? { ...stat, matchMode: 'exact' as const, ids: stat.exactIds }
      : stat
    return compactFilterLabel(stat) + ' · ' + (stat.pool !== 'pseudo' && mode === 'effect' ? 'Effect' : tradeStatScope(effectiveStat))
  })
  const propertyFilters = draft.properties.filter(prop => prop.enabled && (Number.isFinite(prop.min) || Number.isFinite(prop.max)))
    .map(compactFilterLabel)
  const filters = [...statFilters, ...propertyFilters, ...compiled.conditions]
  const baseIsOptional = draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask'
  if (baseIsOptional && draft.matchBase && draft.itemBase) filters.push('Base ' + draft.itemBase)
  if (draft.corrupted !== 'any') filters.push(draft.corrupted === 'yes' ? 'Corrupted' : 'Clean')

  const status = STATUS_OPTIONS.find(([id]) => id === draft.status)?.[1]
  const tolerance = draft.tolerance === 'tier' ? 'Tier' : TOLERANCE_OPTIONS.find(([id]) => id === draft.tolerance)?.[1]
  const priceCurrency = draft.currency ? CURRENCY_FILTER_OPTIONS.find(([id]) => id === draft.currency)?.[1] : ''
  const badge = [status, tolerance, priceCurrency].filter(Boolean).join(' · ')
  const validPriceMin = draft.priceMin !== undefined && Number.isFinite(draft.priceMin) && draft.priceMin > 0 ? draft.priceMin : undefined
  const validPriceMax = draft.priceMax !== undefined && Number.isFinite(draft.priceMax) && draft.priceMax > 0 ? draft.priceMax : undefined
  const shortPriceUnit = ({ exalted: 'Ex', chaos: 'Ch', divine: 'Div' } as Record<string, string>)[draft.currency] ?? draft.currency
  let buyoutPill = ''
  if (draft.currency && (validPriceMin !== undefined || validPriceMax !== undefined)) {
    if (validPriceMin !== undefined && validPriceMax !== undefined) {
      const lo = Math.min(validPriceMin, validPriceMax)
      const hi = Math.max(validPriceMin, validPriceMax)
      buyoutPill = lo === hi ? `${lo} ${shortPriceUnit}` : `${lo}–${hi} ${shortPriceUnit}`
    } else if (validPriceMin !== undefined) {
      buyoutPill = `${validPriceMin}+ ${shortPriceUnit}`
    } else {
      buyoutPill = `≤${validPriceMax} ${shortPriceUnit}`
    }
  }
  const label = vm.result ? 'Submitted search criteria' : 'Search criteria'
  const filterCount = compiled.activeFilterCount
  return '<details class="pc-disclosure pc-active-summary" data-details-key="' + vm.prefix + '-search-criteria">' +
    '<summary><span>' + label + '</span><small>' + filterCount + (filterCount === 1 ? ' filter' : ' filters') + '</small></summary>' +
    '<div class="pc-active-summary-pills pc-disclosure-body" role="group" aria-label="' + label + '">' +
    '<span class="pill is-compact is-muted">' + e(draft.league) + ' · ' + e(draft.mode === 'unique' ? draft.itemName :
      draft.matchBase || !draft.category ? draft.itemBase || draft.itemName : draft.itemClass) + '</span>' +
    (badge ? '<span class="pill is-compact is-muted">' + e(badge) + '</span>' : '') +
    (buyoutPill ? '<span class="pill is-compact is-muted">' + priceHtml(buyoutPill) + '</span>' : '') +
    filters.map(label => '<span class="pill is-compact is-muted">' + e(label) + '</span>').join('') +
    (draft.unmatchedModifiers.length ? '<span class="pc-unmatched-count">' + draft.unmatchedModifiers.length + ' unmatched on Trade</span>' : '') +
    '</div></details>'

}

function listingSummaryLine(row: AnalyzedListing): string {
  const it = row.raw
  const parts: string[] = []
  if (it.stack_size && it.stack_size > 1) parts.push(`×${it.stack_size}`)
  if (it.gem_level && it.gem_level > 0) parts.push(`Lv ${it.gem_level}`)
  if (it.map_tier && it.map_tier > 0) parts.push(`T${it.map_tier}`)
  if (it.map_tier && it.map_iir && it.map_iir > 0) parts.push(`+${it.map_iir}% IIR`)
  if (it.map_tier && it.map_revives && it.map_revives > 0) parts.push(`${it.map_revives} rev`)
  if (it.ilvl && it.ilvl > 0) parts.push(`iLvl ${it.ilvl}`)
  if (it.area_level) parts.push(`Area ${it.area_level}`)
  if (it.dps && it.dps >= 20) {
    parts.push(it.pdps && it.edps && it.pdps >= 20 && it.edps >= 20
      ? `${Math.round(it.dps)} DPS (${Math.round(it.pdps)}p/${Math.round(it.edps)}e)`
      : `${Math.round(it.dps)} DPS`)
  } else {
    if (it.armour && it.armour >= 20) parts.push(`${Math.round(it.armour)} AR`)
    if (it.evasion && it.evasion >= 20) parts.push(`${Math.round(it.evasion)} EV`)
    if (it.runic_ward && it.runic_ward > 0) parts.push(Math.round(it.runic_ward) + ' Runic Ward')
    if (it.energy_shield && it.energy_shield >= 15) parts.push(`${Math.round(it.energy_shield)} ES`)
    if (it.block && it.block > 0) parts.push(`${Math.round(it.block)}% Blk`)
  }
  if (it.spirit && it.spirit > 0) parts.push(`${Math.round(it.spirit)} Spirit`)
  if (it.quality && it.quality > 0) parts.push(`Q${it.quality}%`)
  if (typeof it.gem_sockets === 'number') parts.push(it.gem_sockets + ' support sockets')
  if (it.sockets > 0) parts.push(`${it.sockets}S`)
  if (it.fractured_mods.length) parts.push('Fractured')
  if (it.desecrated_mods.length) parts.push('Desecrated')
  const anoint = it.enchant_mods.map(line => /^Allocates\s+(.+)$/i.exec(line)?.[1]?.trim()).find(Boolean)
  if (anoint) parts.push(`Allocates ${anoint}`)
  if (it.corrupted) parts.push('Corrupted')
  if (it.unidentified) parts.push('Unidentified')
  if (it.mirrored) parts.push('Mirrored')
  if (it.split) parts.push('Split')
  if (!parts.length || (parts.length <= 2 && it.explicit_mods.length)) {
    const snippet = it.explicit_mods[0] ?? it.implicit_mods[0] ?? it.enchant_mods[0] ??
      it.sanctum_mods?.[0] ?? it.mutated_mods?.[0] ?? it.granted_skills?.[0]
    if (snippet) parts.push(snippet.slice(0, 44) + (snippet.length > 44 ? '…' : ''))
  }
  return parts.join(' · ') || it.item_base
}

const PSEUDO_STAT_MATCHERS: Record<string, (stat: string) => boolean> = {
  'pseudo:all-ele-floor': s => s === 'Fire Resistance' || s === 'Cold Resistance' || s === 'Lightning Resistance',
  'pseudo:ele-res': s => s === 'Fire Resistance' || s === 'Cold Resistance' || s === 'Lightning Resistance',
  'pseudo:total-res': s => s === 'Fire Resistance' || s === 'Cold Resistance' || s === 'Lightning Resistance' || s === 'Chaos Resistance',
  'pseudo:fire-res': s => s === 'Fire Resistance',
  'pseudo:cold-res': s => s === 'Cold Resistance',
  'pseudo:lightning-res': s => s === 'Lightning Resistance',
  'pseudo:chaos-res': s => s === 'Chaos Resistance',
  'pseudo:attributes': s => s === 'Strength' || s === 'Dexterity' || s === 'Intelligence',
  'pseudo:strength': s => s === 'Strength',
  'pseudo:dexterity': s => s === 'Dexterity',
  'pseudo:intelligence': s => s === 'Intelligence',
  'pseudo:movement-speed': s => s === 'Movement Speed',
}

function flipPolaritySkeleton(skel: string): string {
  return skel
    .replace(/\breduced\b/g, 'increased')
    .replace(/\bless\b/g, 'more')
    .replace(/\bslower\b/g, 'faster')
    .replace(/^lose # mana when you block$/, '# mana gained when you block')
}

function listingModDeltaBadge(line: string, stat: PriceStatFilter, resolvedRoll?: number): string {
  if (stat.isPseudo || stat.rolled === undefined || stat.rawText.includes(' + ')) return ''
  const nums = line.match(/[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)
    ?.map(raw => Number(raw.replaceAll(',', '')))
    .filter(Number.isFinite) ?? []
  const isRange = /# to #/i.test(normalizeModSkeleton(stat.rawText)) ||
    /\b(?:Adds|Deals)\s+\d+(?:\.\d+)?\s+to\s+\d+(?:\.\d+)?\b/i.test(line)
  // Keep multi-number and conditional lines conservative. The Abyss tablet
  // cap is fixed and was independently checked against a bounded search.
  if (nums.length !== (isRange ? 2 : 1) &&
    !(resolvedRoll !== undefined && stat.exactIds.includes('explicit.stat_664606484'))) return ''
  let listingRoll = isRange ? Math.round(((nums[0] + nums[1]) / 2) * 10) / 10 : nums[0]
  const statHasNegWord = /\b(?:reduced|less|slower)\b|^Lose [\d,]+ Mana when you Block$/i.test(stat.rawText)
  const lineHasNegWord = /\b(?:reduced|less|slower)\b|^Lose [\d,]+ Mana when you Block$/i.test(line)
  const templateIsNeg = stat.negated ? !statHasNegWord : statHasNegWord
  if (lineHasNegWord !== templateIsNeg) listingRoll = -listingRoll
  const delta = Number(((resolvedRoll ?? listingRoll) - stat.rolled).toFixed(1))
  if (!Number.isFinite(delta) || delta === 0) return ''
  const cls = delta > 0 ? 'is-up' : 'is-down'
  const text = delta > 0 ? `+${delta}${stat.unit}` : `−${Math.abs(delta)}${stat.unit}`
  return ' <b class="pc-mod-delta ' + cls + '" title="Compared with your roll (' + e(stat.rolled + stat.unit) + ')">' + e(text) + '</b>'
}

function listingDetailsId(prefix: string, id: string) {
  return prefix + '-listing-details-' + encodeURIComponent(id)
}

export function renderListingModsDrawer(it: TradeListing, p: string, draft?: PriceCheckDraft): string {
  const textRule = listingTextRule(draft?.listingFilters)
  const enabledStats = (draft?.stats ?? []).filter(s => s.enabled)
  const compacted = draft ? new Set(compilePriceCheckQuery(draft).compactedStatKeys) : undefined
  const enabledPseudos = enabledStats.filter(s => s.isPseudo).map(s => s.key)
  const matchesEnabledPseudo = (line: string): boolean => {
    if (!enabledPseudos.length) return false
    const stats = additiveModifierStats(line)
    if (stats.some(st => enabledPseudos.some(key => PSEUDO_STAT_MATCHERS[key]?.(st)))) return true
    if (enabledPseudos.includes('pseudo:total-life') && (/^[+-]?\d+\s+to\s+maximum\s+Life$/i.test(line) || stats.includes('Strength'))) {
      return true
    }
    if (enabledPseudos.includes('pseudo:total-mana') && (/^[+-]?\d+\s+to\s+maximum\s+Mana$/i.test(line) || stats.includes('Intelligence'))) {
      return true
    }
    return false
  }

  const modSection = (title: string, lines: string[], pool: TradeStatPool, kindCls = '', tiers?: (string | null)[]) => {
    if (!lines.length) return ''
    const poolEnabled = enabledStats
      .filter(s => {
        if (s.isPseudo) return false
        const isCompacted = compacted?.has(s.key) ?? false
        const effectiveIds = isCompacted ? s.exactIds : s.ids
        return effectiveIds.some(id => id.startsWith(pool + '.')) ||
          (!isCompacted && s.matchMode === 'effect' && effectiveIds.some(id => id.startsWith('pseudo.')))
      })
    const activeSkeletons = new Set<string>()
    const skeletonToStat = new Map<string, PriceStatFilter | null>()
    for (const stat of poolEnabled) {
      for (const raw of stat.rawText.split(/\s+\+\s+/)) {
        const flipped = flipPolaritySkeleton(normalizeModSkeleton(raw))
        activeSkeletons.add(flipped)
        skeletonToStat.set(flipped, skeletonToStat.has(flipped) ? null : stat)
      }
    }
    return '<div class="pc-mod-sec"><small>' + e(title) + '</small><ul>' +
      lines.map((line, i) => {
        const skel = normalizeModSkeleton(line)
        const flippedSkel = flipPolaritySkeleton(skel)
        const identity = draft && poolEnabled.length ? listingStatIdentity(line, draft.itemClass, pool) : undefined
        const byId = identity ? poolEnabled.filter(s =>
          (compacted?.has(s.key) ? s.exactIds : s.ids).includes(identity.id)) : []
        const isMatched = textRule?.matchesLocalLine(line) || byId.length > 0 || activeSkeletons.has(skel) || activeSkeletons.has(flippedSkel) || matchesEnabledPseudo(line)
        const uniqueStat = byId.length ? (byId.length === 1 ? byId[0] : undefined) : skeletonToStat.get(flippedSkel)
        const deltaBadge = uniqueStat ? listingModDeltaBadge(line, uniqueStat, byId.length ? identity?.rolled : undefined) : ''
        const cls = [kindCls, isMatched ? 'is-matched' : ''].filter(Boolean).join(' ')
        const observedTier = tiers?.[i]
        const tier = observedTier ? ' <span class="pc-tier-tag" title="Tier from the Trade listing">' + e(observedTier) + '</span>' : ''
        return '<li' + (cls ? ' class="' + e(cls) + '"' : '') + '>' + e(line) + deltaBadge + tier + '</li>'
      }).join('') +
      '</ul></div>'
  }

  const hasAnyMod =
    (it.granted_skills?.length ?? 0) ||
    it.enchant_mods.length ||
    it.implicit_mods.length ||
    it.fractured_mods.length ||
    it.desecrated_mods.length ||
    (it.mutated_mods?.length ?? 0) ||
    it.crafted_mods.length ||
    it.explicit_mods.length ||
    it.rune_mods.length ||
    (it.sanctum_mods?.length ?? 0)

  const sellerMeta = [
    it.character && it.account ? `${it.character} (${it.account})` : it.character || it.account || 'Unknown seller',
    it.stack_size && it.stack_size > 1 ? `×${it.stack_size} stack` : '',
    it.double_corrupted ? 'Double corrupted' : it.corrupted ? 'Corrupted' : '',
    it.sanctified ? 'Sanctified' : '',
    typeof it.unidentified_tier === 'number' && it.unidentified_tier > 0 ? 'Unidentified tier ' + it.unidentified_tier : '',
    it.unidentified ? 'Unidentified' : '',
    it.mirrored ? 'Mirrored' : '',
    it.split ? 'Split' : '',
    !it.instant_buyout && it.price_type === '~price' ? 'Fixed price' : '',
    it.gone === true ? 'Trade reported this listing unavailable' : '',
    it.in_demand === true && it.gone !== true ? 'High demand reported by Trade' : '',
    it.fee ? `Fee ${it.fee.toLocaleString()} gold` : '',
  ].filter(Boolean).join(' · ')

  const listingFacts = [
    ['Item level', it.ilvl], ['Area level', it.area_level], ['Gem level', it.gem_level], ['Map tier', it.map_tier],
    ['Quality', typeof it.quality === 'number' && it.quality > 0 ? it.quality + '%' : undefined],
    ['Sockets', it.sockets],
    ['Physical DPS', typeof it.pdps === 'number' && it.pdps > 0 ? Math.round(it.pdps) : undefined],
    ['Elemental DPS', typeof it.edps === 'number' && it.edps > 0 ? Math.round(it.edps) : undefined],
    ['Block chance', typeof it.block === 'number' && it.block > 0 ? it.block + '%' : undefined],
  ].filter(([, value]) => value != null && value !== 0)
  if (typeof it.gem_sockets === 'number') listingFacts.push(['Support sockets', it.gem_sockets])
  return '<div class="pc-listing-detail" id="' + e(listingDetailsId(p, it.id)) + '">' +
    '<div class="pc-detail-title">' + itemArtwork({ name: it.item_name, base: it.item_base, rarity: it.rarity, itemClass: draft?.itemClass ?? '' }, 'sm', Boolean(it.corrupted || it.double_corrupted)) +
    '<strong>' + e(it.item_name) + '</strong>' +
    (it.item_base && it.item_base !== it.item_name ? '<span>' + e(it.item_base) + '</span>' : '') + '</div>' +
    (listingFacts.length ? '<dl class="pc-listing-facts">' + listingFacts.map(([label, value]) =>
      '<div><dt>' + e(label) + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>' : '') +
    (draft ? listingComparison(draft, it, true, p === 'ov-pc' ? 'ov-pc' : 'wb-pc') : '') +
    (hasAnyMod
      ? '<div class="pc-mod-groups">' +
          modSection('Granted Skill', it.granted_skills ?? [], 'skill', 'is-skill') +
          modSection('Enchant', it.enchant_mods, 'enchant', 'is-enchant', it.mod_tiers?.enchant_mods) +
          modSection('Implicit', it.implicit_mods, 'implicit', 'is-implicit', it.mod_tiers?.implicit_mods) +
          modSection('Fractured', it.fractured_mods, 'fractured', 'is-fractured', it.mod_tiers?.fractured_mods) +
          modSection('Desecrated', it.desecrated_mods, 'desecrated', 'is-desecrated', it.mod_tiers?.desecrated_mods) +
          modSection('Mutated', it.mutated_mods ?? [], 'explicit', 'is-mutated', it.mod_tiers?.mutated_mods) +
          modSection('Crafted', it.crafted_mods, 'crafted', 'is-crafted', it.mod_tiers?.crafted_mods) +
          modSection('Explicit', it.explicit_mods, 'explicit', '', it.mod_tiers?.explicit_mods) +
          modSection('Sanctum', it.sanctum_mods ?? [], 'sanctum', 'is-sanctum', it.mod_tiers?.sanctum_mods) +
          modSection('Runes', it.rune_mods, 'rune', 'is-rune', it.mod_tiers?.rune_mods) +
        '</div>'
      : '') +
    '<div class="pc-detail-foot"><span class="fine">' + e(sellerMeta) + '</span>' +
    (canVisitSeller(it) || (it.whisper && it.gone !== true)
      ? '<div class="pc-detail-actions">' +
        (canVisitSeller(it)
          ? '<button type="button" class="button primary pc-mini-btn pc-detail-visit" data-action="' + p + '-visit:' + e(encodeURIComponent(it.id)) + '" title="Open ' + e(it.account) + ' on Trade · Check the item, then choose Secure Item to travel">' +
            icon('external', 12) + 'Secure on Trade</button>'
          : '') +
        (it.whisper && it.gone !== true
          ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-whisper:' + e(encodeURIComponent(it.id)) + '" title="Copy seller whisper to clipboard">' +
            icon('copy', 12) + 'Whisper</button>'
          : '') +
        '</div>'
      : '') +
    '</div></div>'
}

export function matchingMode(draft: PriceCheckDraft) {
  const mixed = draft.stats.some(s => s.enabled && s.comparableSupported && (s.matchMode === 'exact') !== Boolean(draft.exactModifiers))
  return mixed ? 'Mixed' : draft.exactModifiers ? 'Exact' : 'Smart'
}

function scopeButtonMeta(stat: PriceStatFilter, autoCompacted: boolean): {
  label: string
  title: string
  exact: boolean
  autoExact: boolean
} {
  if (stat.matchMode === 'exact') {
    return {
      label: tradeStatScope(stat),
      title: 'Requires the ' + stat.pool + ' Trade origin. Click to compare the stat effect across origins.',
      exact: true,
      autoExact: false,
    }
  }
  if (autoCompacted) {
    return {
      label: 'Exact (limit)',
      title: 'Automatically narrowed to ' + stat.pool + ' origin to fit PoE2 Trade’s unauthenticated filter limit. Click to lock Any origin (may shift compaction to another modifier or require unchecking one).',
      exact: false,
      autoExact: true,
    }
  }
  return {
    label: tradeStatScope(stat),
    title: stat.ids.some(id => id.startsWith('pseudo.'))
      ? 'Matches the total effect on the listed item. Click to require the inspected origin.'
      : 'Matches the same effect in any supported origin. Click to require the inspected origin.',
    exact: false,
    autoExact: false,
  }
}

export function syncFilterScopeButtons(
  container: ParentNode,
  draft: PriceCheckDraft,
  compiled: Pick<CompiledPriceCheckQuery, 'compactedStatKeys'>,
): void {
  const compactedSet = new Set(compiled.compactedStatKeys)
  const byKey = new Map(draft.stats.map(s => [s.key, s]))
  container.querySelectorAll<HTMLButtonElement>('button[data-pc-scope-key]').forEach(btn => {
    const key = btn.dataset.pcScopeKey
    const stat = key ? byKey.get(key) : undefined
    if (!stat || !stat.comparableSupported) return
    const meta = scopeButtonMeta(stat, stat.enabled && compactedSet.has(stat.key))
    btn.textContent = meta.label
    btn.title = meta.title
    btn.classList.toggle('is-exact', meta.exact)
    btn.classList.toggle('is-limit-exact', meta.autoExact)
    btn.setAttribute('aria-pressed', String(meta.exact))
  })
}

export function renderFilterBuilder(vm: PriceCheckViewModel, compiled: Pick<CompiledPriceCheckQuery, 'activeFilterCount' | 'compactedStatKeys' | 'estimatedComplexity'>): string {
  const { draft, prefix: p, mode } = vm
  const compactedSet = new Set(compiled.compactedStatKeys)
  const showBaseToggle = draft.rarity !== 'Unique' && Boolean(draft.category) &&
    (draft.mode === 'equipment' || draft.mode === 'jewel' || draft.mode === 'waystone' || draft.mode === 'flask')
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
          '" aria-pressed="' + active + '" title="Buyout currency: ' + e(fullLabel) + '">' + (id ? currencyMark(fullLabel) : e(shortLabel)) + '</button>'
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
      '" title="Use one ask per seller. With listing text, group sellers after checking each fetched item.">' + (draft.collapseByAccount ? '✓ ' : '') + '1 per Seller</button>'

  const wheelTip = 'Scroll to adjust (Shift ×5) · Click to edit · Right-click to clear'
  // Sort a copy on render. Checkbox and number edits update the row in place.
  const selectedFirst = (a: { enabled: boolean }, b: { enabled: boolean }) => Number(b.enabled) - Number(a.enabled)
  const propRows = [...draft.properties].sort(selectedFirst).map(prop => {
    const minVal = prop.min !== undefined ? String(prop.min) : ''
    const maxVal = prop.max !== undefined ? String(prop.max) : ''
    const isDec = Boolean(prop.step && prop.step < 1)
    const stepAttr = isDec ? '0.1' : 'any'
    const stepKind = isDec ? 'decimal' : 'int'
    const rollSnap = '<button type="button" class="pc-roll-snap" data-action="' + p + '-row-snap:prop:' +
      e(encodeURIComponent(prop.key)) + '" title="Click to cycle Min–Max / Min+ / Exact">' + e(prop.rolled + prop.unit) + '</button>'
    return '<div class="pc-filter-row is-prop' + (prop.enabled ? ' is-checked' : '') + '">' +
      '<div class="pc-check-wrap">' +
        '<label class="pc-check-label">' +
          '<input type="checkbox" data-focus-key="' + e(p + '-chk-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '"' + (prop.enabled ? ' checked' : '') + '>' +
          '<span class="pc-filter-text pc-property-text"><b>' + e(prop.label) + '</b>' +
          (prop.conditionNote ? '<small class="pc-condition-note">' + e(prop.conditionNote) + '</small>' : '') + '</span>' +
        '</label>' +
      '</div>' +
      rollSnap +
      '<div class="pc-range-inputs">' +
        '<input type="number" step="' + stepAttr + '" inputmode="decimal" placeholder="min" aria-label="' + e(prop.label) + ' minimum" title="' + wheelTip + '" value="' + e(minVal) +
        '" data-focus-key="' + e(p + '-min-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '" data-pc-bound="min" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(prop.rolled)) + '">' +
        '<input type="number" step="' + stepAttr + '" inputmode="decimal" placeholder="max" aria-label="' + e(prop.label) + ' maximum" title="' + wheelTip + '" value="' + e(maxVal) +
        '" data-focus-key="' + e(p + '-max-prop-' + prop.key) + '" data-pc-prefix="' + p + '" data-pc-kind="prop" data-pc-key="' + e(prop.key) + '" data-pc-bound="max" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(prop.rolled)) + '">' +
      '</div></div>'
  }).join('')

  const renderStat = (stat: PriceStatFilter) => {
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
    const scopeMeta = scopeButtonMeta(stat, stat.enabled && compactedSet.has(stat.key))
    const scopeControl = stat.comparableSupported
      ? '<button type="button" class="pc-scope-control' + (scopeMeta.exact ? ' is-exact' : '') + (scopeMeta.autoExact ? ' is-limit-exact' : '') +
        '" data-action="' + p + '-origin:' + e(encodeURIComponent(stat.key)) + '" data-pc-scope-key="' + e(stat.key) +
        '" aria-pressed="' + scopeMeta.exact + '" title="' + e(scopeMeta.title) + '">' + e(scopeMeta.label) + '</button>'
      : stat.limitationNote
        ? '<span class="pc-scope-control pc-scope-limited" role="note" tabindex="0" aria-label="' + e(stat.limitationNote) + '" title="' + e(stat.limitationNote) + '">' + (stat.presenceOnly ? 'Presence only' : 'Exact only') + '</span>'
        : ''
    const stepKind = stat.statCategory === 'decimal' || (stat.rolled !== undefined && !Number.isInteger(stat.rolled)) ? 'decimal' : 'int'
    const rollPct = stat.rolled !== undefined && stat.tierRange && stat.tierRange[1] > stat.tierRange[0]
      ? Math.max(0, Math.min(100, Math.round(((stat.rolled - stat.tierRange[0]) / (stat.tierRange[1] - stat.tierRange[0])) * 100)))
      : undefined
    const rollQualityCls = rollPct === 100 ? ' is-roll-max' : rollPct !== undefined && rollPct >= 85 ? ' is-roll-high' : ''
    const position = draft.mode === 'unique' && stat.tierRange && rollPct !== undefined
      ? '<div class="pc-tier-meter" title="' + e('Copied roll: ' + stat.rolled + stat.unit + ' in the known tier range') +
        '"><meter min="0" max="100" value="' + rollPct + '" aria-label="' + e(stat.label + ' position in known tier range') +
        '"></meter><small>' + rollPct + '% of tier</small></div>' : ''
    const rollChip = stat.rolled !== undefined
      ? '<button type="button" class="pc-roll-snap' + rollQualityCls + '" data-action="' + p + '-row-snap:stat:' + e(encodeURIComponent(stat.key)) + '" title="Rolled ' + e(stat.rolled + stat.unit) +
        (stat.tierRange ? ' (tier ' + stat.tierRange[0] + '–' + stat.tierRange[1] + (rollPct !== undefined ? ' · ' + rollPct + '% roll' : '') + ')' : '') + ' · Click to cycle Min–Max / Min+ / Exact">' +
        e(stat.rolled + stat.unit) + (stat.tierRange ? ' [' + e(stat.tierRange[0] + '–' + stat.tierRange[1]) + ']' : '') + '</button>'
      : '<span class="pc-roll-spacer" aria-hidden="true"></span>'
    const rowTooltip = stat.negated
      ? `${stat.rawText} · Trade uses the opposite wording. The bounds use Trade’s sign.`
      : stat.rawText
    return '<div class="pc-filter-row' + (stat.enabled ? ' is-checked' : '') + '">' +
      '<div class="pc-stat-criterion"><label class="pc-check-label" title="' + e(rowTooltip) + '">' +
        '<input type="checkbox" data-focus-key="' + e(p + '-chk-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '"' + (stat.enabled ? ' checked' : '') + '>' +
        '<span class="pc-filter-text">' + affixTag + tierTag + '<span class="pc-mod-name">' + e(stat.label) + '</span>' + poolTag + localTag + '</span>' +
      '</label>' + scopeControl + position + '</div>' +
      rollChip +
      (stat.rolled !== undefined
        ? '<div class="pc-range-inputs">' +
            '<input type="number" step="' + (stepKind === 'decimal' ? '0.1' : 'any') + '" inputmode="decimal" placeholder="min" aria-label="' + e(stat.label) + ' minimum" title="' + wheelTip + '" value="' + e(minVal) +
            '" data-focus-key="' + e(p + '-min-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '" data-pc-bound="min" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(stat.rolled)) + '">' +
            '<input type="number" step="' + (stepKind === 'decimal' ? '0.1' : 'any') + '" inputmode="decimal" placeholder="max" aria-label="' + e(stat.label) + ' maximum" title="' + wheelTip + '" value="' + e(maxVal) +
            '" data-focus-key="' + e(p + '-max-stat-' + stat.key) + '" data-pc-prefix="' + p + '" data-pc-kind="stat" data-pc-key="' + e(stat.key) + '" data-pc-bound="max" data-pc-step="' + stepKind + '" data-pc-rolled="' + e(String(stat.rolled)) + '">' +
          '</div>'
        : '<span class="pc-exact-tag">' + (stat.presenceOnly ? 'Any roll' : 'Exact') + '</span>') +
      '</div>'
  }

  const unmatchedTitle = draft.unmatchedModifiers.length + ' unmatched modifier' +
    (draft.unmatchedModifiers.length === 1 ? '' : 's') + ' · not filtered on Trade'
  const unmatchedLines = '<ul>' + draft.unmatchedModifiers.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>'
  const unmatchedHtml = !draft.unmatchedModifiers.length ? '' : '<details class="pc-unmatched" data-details-key="' + p + '-unmatched"><summary>' + unmatchedTitle + '</summary>' + unmatchedLines + '</details>'
  const skillNotes = (draft.unindexedSkills ?? []).map(skill =>
    '<div class="pc-unmatched">' + e(skill) + ' · No level shown. Check the skill on the listing. Trade search omits it.</div>').join('')

  const props = propRows ? '<div class="pc-prop-grid">' + propRows + '</div>' : ''
  const suggested = new Set(draft.suggestedStats)
  const main = draft.stats.filter(stat => suggested.has(stat.key))
  const other = draft.stats.filter(stat => !suggested.has(stat.key))
  const statList = (rows: PriceStatFilter[]) => rows.length
    ? '<div class="pc-stat-list">' + rows.map(renderStat).join('') + '</div>' : ''
  const section = (name: string, content: string, count: number, kind: string) => content
    ? '<div class="pc-filter-section-label is-' + kind + '">' + name + '<span>' + count + '</span></div>' + content : ''
  const localCheck = (key: string, checked: boolean, label: string) =>
    '<label><input type="checkbox" data-focus-key="' + p + '-chk-stat-' + key + '" data-pc-prefix="' +
    p + '" data-pc-kind="stat" data-pc-key="' + key + '"' + (checked ? ' checked' : '') + '>' + e(label) + '</label>'
  const localRows = draft.listingFilters?.map((f, i) =>
    '<div class="pc-text-filter">' + localCheck('local:' + i, f.enabled, f.text) +
    (/\d/.test(f.text) ? localCheck('local-roll:' + i, f.exact, 'Exact numbers') : '') + '</div>').join('')
  const localSection = localRows ? section('Listing text',
    '<p class="fine">All selected phrases must appear on the fetched item, in any modifier group. Trade opens a broader search.</p>' +
    localRows, draft.listingFilters!.length, 'local') : ''
  const rowsHtml = localSection + section('Suggested modifiers', statList(main), main.length, 'mods') +
    section('Item properties', props, draft.properties.length, 'props') +
    section(main.length ? 'Other modifiers' : 'Modifiers', statList(other), other.length, 'other') + skillNotes + unmatchedHtml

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
          (draft.stats.some(s => s.comparableSupported) ?
            '<button type="button" class="pc-mini-pill match-toggle" data-action="' + p + '-bulk:exact-modifiers" aria-pressed="' +
            Boolean(draft.exactModifiers) + '" title="Require original Trade origins. Shared totals expand where available. Roll bounds are separate.">Exact Modifiers</button>' : '') +
          affixSummary +
          (draft.itemBase && draft.mode !== 'currency'
            ? '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:base" title="Same base without stat requirements. Retains gem level or map tier.">Base only</button>' : '') +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:at-least" title="Use your rolls as minimums for selected filters">At least mine</button>' +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-active" aria-pressed="' + Boolean(vm.onlyActive) + '">Active only</button>' +
          '</div></div>' +
          '<details class="pc-disclosure pc-presets" data-details-key="' + p + '-presets">' +
          '<summary><span>Filter presets</span><small>Choose rolls or clear selection</small></summary>' +
          '<div class="pc-bulk-chips pc-disclosure-body">' +
          (draft.mode === 'unique' && draft.stats.some(isKeyUniqueStat)
            ? '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:key-rolls" title="Enable the top variable Unique rolls">Key rolls</button>' : '') +
          ((!draft.unidentified && (draft.mode === 'equipment' || draft.mode === 'jewel') && /^(Rare|Magic)$/.test(draft.rarity))
            ? '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:reference-comparison" title="Use the reference resistance, life and movement defaults when supported">Life, resists &amp; speed</button>' : '') +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:smart" title="Auto-select the highest-impact modifiers">Ranked rolls</button>' +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:all" title="Select non-local modifiers except runes and totals">All non-local rolls</button>' +
          '<button type="button" class="pc-mini-pill" data-action="' + p + '-bulk:none" title="Uncheck all modifiers and properties">Clear filters</button>' +
        '</div></details>'
    : ''

  const currencyOpt = CURRENCY_FILTER_OPTIONS.find(([id]) => id === draft.currency)
  const currencyLabel = currencyOpt ? currencyOpt[1] : (draft.currency || 'Any Currency')
  const priceBounds = draft.currency && (draft.priceMin !== undefined || draft.priceMax !== undefined)
    ? ` (${draft.priceMin ?? '…'}–${draft.priceMax ?? '…'})`
    : ''
  const listedLabels: Record<string, string> = {
    '1hour': '1h', '3hours': '3h', '12hours': '12h', '1day': '24h', '3days': '3d',
    '1week': '1w', '2weeks': '2w', '1month': '1mo', '2months': '2mo',
  }
  const searchOptionParts = [
    STATUS_OPTIONS.find(([id]) => id === draft.status)?.[1] ?? '',
    currencyLabel + priceBounds,
    draft.matchBase && draft.mode !== 'currency' && draft.mode !== 'gem' && draft.rarity !== 'Unique' ? 'Exact Base' : '',
    draft.corrupted === 'yes' ? 'Corrupted' : draft.corrupted === 'no' ? 'Clean' : '',
    draft.tolerance !== 'fair' && draft.tolerance !== 'tier' ? (TOLERANCE_OPTIONS.find(([id]) => id === draft.tolerance)?.[1] ?? '') : '',
    draft.tradeOptions?.listed ? listedLabels[draft.tradeOptions.listed] ?? draft.tradeOptions.listed : '',
  ].filter(Boolean)

  return '<div class="pc-filters-drawer' + (vm.onlyActive ? ' only-active' : '') + '">' +
    '<details class="pc-disclosure pc-search-options" data-details-key="' + p + '-search-options" data-no-poe-terms>' +
      '<summary><span>Search options</span><small>' +
      e(searchOptionParts.join(' · ')) + '</small></summary><div class="pc-disclosure-body">' +
      '<div class="pc-controls-bar" data-no-poe-terms>' + statusChips + currencyControl + '</div>' +
      '<div class="pc-controls-sub" data-no-poe-terms>' + tolChips + boundChips + '</div>' +
      '<div class="pc-controls-sub" data-no-poe-terms>' + corruptChips + '<div class="pc-opt-row">' + optionToggles + '</div></div>' +
        priceInputs(draft, p) + renderAdvancedTradeOptions(draft, p) + '</div></details>' +
    toolbarHtml +
    (rowsHtml
      ? '<div class="pc-filter-list" tabindex="0" role="region" aria-label="Editable filters" data-scroll-key="' + p + '-filters">' + columnHeaders +
        rowsHtml + '</div>'
      : '<p class="fine pc-empty-note">Base/item name search — no modifier filters needed.</p>') +
    '<div class="pc-filters-foot">' +
      '<span class="fine" data-pc-active-count>' + e(formatFilterCountLabel(compiled, vm.dirty)) + '</span>' +
      '<div class="pc-filters-actions">' +
        '<button type="button" class="button pc-mini-btn" data-action="' + p + '-revert" title="Restore the filters used for the displayed results"' +
          (vm.result && vm.dirty && !vm.loading && !vm.loadingMore ? '' : ' disabled') + '>Undo edits</button>' +
        '<button type="button" class="button pc-mini-btn" data-action="' + p + '-reset">Reset</button>' +
        '<button type="button" class="button pc-mini-btn' + (mode === 'compact' || vm.dirty ? ' primary' : '') + '" data-action="' + p + '-' + (vm.result ? 'refresh' : 'run') + '"' + (vm.loading || vm.loadingMore ? ' disabled' : '') + '>' +
          icon('search', 16) + '<span data-pc-submit>' + (vm.loading ? 'Searching…' : vm.result ? (vm.dirty ? 'Search changes' : 'Refresh') : 'Search Trade') + '</span></button>' +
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
        '<small class="pc-hist-label">' + priceHtml(b.label, analysis.displayCurrency, analysis.displayUnit) + '</small></div>'
    }).join('') + '</div>'
}

function listingDistribution(analysis: PriceCheckAnalysis, prefix: string): string {
  const histogram = renderHistogram(analysis)
  return histogram ? '<details class="pc-disclosure pc-distribution" data-details-key="' + prefix +
    '-distribution"><summary><span>Price distribution</span></summary><div class="pc-disclosure-body">' +
    histogram + '</div></details>' : ''
}

function renderListingsTable(vm: PriceCheckViewModel, analysis: PriceCheckAnalysis, result: TradePriceCheckResult): string {
  const { prefix: p, expandedListingId } = vm
  if (!analysis.listings.length) {
    if (analysis.localNote && result.listings.length) return '<p class="pc-empty-note">No visible text matches in this selection. ' +
      (result.more_ids.length ? 'Load more to check the next listings.' : 'Adjust the filters to check a different sample.') + '</p>'
    if (result.listings.length) return '<p class="pc-empty-note">No asks in this selection. Try All asks or restore excluded listings.</p>'
    if (result.total > 0) return '<p class="pc-empty-note">Trade found matches but returned no listing details. ' +
      (result.more_ids.length ? 'Load more or refresh.' : 'Refresh this search or open it in Trade.') + '</p>'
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

  const tradeOrder = vm.mode === 'compact'
    ? new Map(result.listings.map((row, idx) => [row.id, idx]))
    : undefined
  const rowsHtml = analysis.listings.map(row => {
    const it = row.raw
    const expanded = expandedListingId === it.id
    const statusCls = it.gone === true ? 'is-offline' : it.instant_buyout ? 'is-buyout' : it.online ? (it.afk ? 'is-afk' : 'is-online') : 'is-offline'
    const statusText = it.gone === true ? 'Unavailable' : it.instant_buyout ? 'Buyout' : it.online ? (it.afk ? 'AFK' : 'Online') : 'Offline'
    const statusTitle = it.gone === true ? 'Trade reported this listing unavailable' : it.instant_buyout
      ? `Instant merchant buyout${it.fee ? ` · ${it.fee.toLocaleString()} gold fee` : ''}`
      : it.online ? (it.afk ? 'Seller is AFK' : 'Seller is online') : 'Seller is offline'

    const specs = listingSummaryLine(row)
    const seller = it.character || it.account || 'Unknown seller'
    const visit = canVisitSeller(it) ? '<button type="button" class="pc-visit" data-action="' + p +
      '-visit:' + e(encodeURIComponent(it.id)) + '" aria-label="Open Trade to visit ' + e(seller) +
      '’s hideout" title="Open ' + e(it.account) + ' on Trade · Check the item, then choose Secure Item to travel">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M2 11 12 3l10 8M5 10v11h14V10M9 21v-6a3 3 0 0 1 6 0v6"/></svg></button>'
      : (it.whisper && it.gone !== true ? '<button type="button" class="pc-visit pc-whisper-btn" data-action="' + p +
        '-whisper:' + e(encodeURIComponent(it.id)) + '" aria-label="Copy whisper message" title="Copy whisper message">' +
        icon('copy', 15) + '</button>' : '')
    const orderKeys = vm.mode === 'compact'
      ? ' data-price="' + (row.displayValue ?? Infinity) + '" data-age="' + (row.ageLabel === '—' ? Infinity : row.ageMs) +
        '" data-trade="' + (tradeOrder?.get(it.id) ?? 0) + '"' : ''
    return '<div class="pc-listing-item' + (row.isOutlier ? ' is-outlier' : '') + (expanded ? ' is-expanded' : '') + '"' + orderKeys + '>' +
      '<button type="button" class="pc-listing-row" data-action="' + p + '-expand:' + e(encodeURIComponent(it.id)) + '" aria-expanded="' + expanded + '"' +
        (expanded ? ' aria-controls="' + e(listingDetailsId(p, it.id)) + '"' : '') + '>' +
        '<span class="pc-col-price">' +
          '<strong>' + priceHtml(row.priceLabel, row.currencyName, row.currencyShort) + '</strong>' +
          (row.secondaryLabel ? '<small>' + priceHtml(row.secondaryLabel) + '</small>' : '') +
          (row.staleConversion ? '<small class="pc-unconverted-tag">' +
            (row.staleConversionExcluded ? 'Stale rate · excluded' : 'Stale rate') + '</small>' : '') +
          (row.repeatSeller ? '<small class="pc-repeat" title="A cheaper or equally priced listing from this seller already counts toward the median">Same seller</small>' : '') +
          (row.isOutlier ? '<small class="pc-outlier-tag" title="' + e(row.outlierReason ?? 'Below remaining sample median') + '">Low outlier</small>' : '') +
          (!it.gone && row.displayValue === undefined && row.priceLabel !== 'Unpriced' ? '<small class="pc-unconverted-tag">Not converted</small>' : '') +
        '</span>' +
        '<span class="pc-col-status" title="' + e(statusTitle) + '">' +
          '<span class="pc-status-pill ' + statusCls + '">' + (it.instant_buyout && it.gone !== true ? '⚡ ' : '') + e(statusText) + '</span>' +
          (it.in_demand === true && it.gone !== true ? '<small title="Reported by Trade; not a sale count">High demand</small>' : '') +
          '<small class="' + (row.isStale ? 'is-stale' : '') + '">' + e(row.ageLabel) + '</small>' +
        '</span>' +
        '<span class="pc-col-spec">' +
          '<span class="pc-spec-line" title="' + e(specs) + '">' + e(specs) + '</span>' +
          '<small class="pc-seller-line" title="' + e(seller) + '">' + e(seller) + '</small>' +
        '</span>' +
        '<span class="pc-col-chev">' + icon('chevron', 13) + '</span>' +
      '</button>' +
      (expanded ? renderListingModsDrawer(it, p, vm.resultDraft ?? vm.draft) : '') + visit +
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
    '<span>Price</span><span>Status</span><span>Item &amp; seller</span><span></span></div>'
  return (vm.mode === 'full' ? head : '') +
    '<div class="pc-listings-wrap" data-scroll-key="' + p + '-listings">' + (vm.mode === 'compact' ? head : '') + rowsHtml + '</div>' + lowMatchRelax
}

function renderPriceCheckFooter(
  vm: PriceCheckViewModel,
  analysis: PriceCheckAnalysis | undefined,
  tradeUrl: string,
  cancelBtn: string,
): string {
  const { result, prefix: p, mode } = vm
  const controlIconSize = mode === 'full' ? 16 : 12
  return '<div class="pc-foot">' +
    (result?.more_ids.length
      ? '<button type="button" class="button pc-mini-btn pc-load-more" data-action="' + p + '-more"' + (p === 'ov-pc' ? ' aria-disabled="' + Boolean(vm.loadingMore) + '"' : vm.loadingMore ? ' disabled' : '') + '>' +
        icon('plus', mode === 'full' ? controlIconSize : 11) + (vm.loadingMore ? 'Loading…' : `Load ${Math.min(10, result.more_ids.length)} more`) + '</button>' +
        (vm.loadingMore && mode === 'full' ? cancelBtn : '')
      : '') +
    (mode === 'full' ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-open-trade" data-url="' + e(tradeUrl) + '">' +
      icon('external', controlIconSize) + 'PoE2 Trade</button>' : '') +
    (result?.trade_url ? '<button type="button" class="button pc-mini-btn pc-copy-link" aria-label="Copy link" title="Copy the submitted search URL" data-action="' + p + '-link">' +
      icon('copy', controlIconSize) + '<span>Copy link</span></button>' : '') +
    (analysis?.copyText
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-copy">' + icon('copy', controlIconSize) + 'Copy estimate</button>'
      : '') +
    (legacyWorkspaces.journal && vm.hasActiveSession && analysis?.logPayload
      ? '<button type="button" class="button pc-mini-btn" data-action="' + p + '-log">' + icon('plus', controlIconSize) + 'Log estimate</button>'
      : '') +
    (!vm.loading && !vm.loadingMore && (result || vm.error)
      ? '<button type="button" class="button pc-mini-btn pc-clear-results" aria-label="Clear results" title="Clear these local results without changing filters" data-action="' + p + '-clear">' + icon('close', controlIconSize) + '<span>Clear results</span></button>'
      : '') +
    '</div>'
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
        '<button type="button" id="' + p + '-league-btn" class="pc-league-btn' + (vm.leagueMenuOpen ? ' active' : '') + '" data-action="' + p + '-league-toggle" aria-expanded="' + Boolean(vm.leagueMenuOpen) + '" aria-haspopup="menu" aria-controls="' + p + '-league-menu" title="Select Trade league">' +
          '<span>' + e(activeLeagueText) + '</span>' + icon('chevron', 11) +
        '</button>' +
        (vm.leagueMenuOpen
          ? '<div id="' + p + '-league-menu" class="pc-league-menu" role="menu" aria-label="Trade league">' +
            leagueList.map(l => {
              const active = l.id === draft.league
              return '<button type="button" role="menuitemradio" tabindex="-1" aria-checked="' + active + '" class="pc-league-option' + (active ? ' active' : '') + '" data-action="' + p + '-league-pick:' + e(encodeURIComponent(l.id)) + '">' +
                e(l.text || l.id) + '</button>'
            }).join('') + '</div>'
          : '') +
      '</div>'
    : '<select id="' + p + '-league" class="pc-select pc-league-select" aria-label="Trade league">' +
      leagueList.map(l => '<option value="' + e(l.id) + '"' + (l.id === draft.league ? ' selected' : '') + '>' + e(l.text || l.id) + '</option>').join('') +
      '</select>'

  const autoBtn = mode === 'compact'
    ? '<button type="button" class="pc-opt-pill' + (vm.autoCheck ? ' active' : '') + '" data-action="' + p + '-auto" aria-pressed="' + Boolean(vm.autoCheck) +
      '" title="Automatically check live listings when capturing an item">Auto check</button>'
    : ''

  const filterButtonText = mode === 'compact'
    ? vm.filtersOpen ? 'Hide filters' : 'Filters (' + compiled.activeFilterCount + ')'
    : 'Filters (' + compiled.activeFilterCount + ')'
  const filterToggleBtn = '<button type="button" class="button pc-mini-btn' + (vm.filtersOpen ? ' active' : '') + '" data-action="' + p + '-filters" aria-expanded="' + vm.filtersOpen + '">' +
    icon('settings', controlIconSize) + filterButtonText + '</button>'

  const primarySearchLabel = vm.loading ? 'Checking…' : result ? (vm.dirty ? 'Search Updated' : 'Refresh') : 'Price Check'
  const primaryAction = result ? `${p}-refresh` : `${p}-run`
  const cancelBtn = '<button type="button" class="button danger pc-cancel-btn" data-action="' + p + '-cancel">' +
    icon('close', 13) + 'Cancel</button>'
  const searchBtn = vm.desktop
    ? '<button type="button" class="button primary pc-mini-btn' + (vm.dirty || !result ? ' is-accent-glow' : '') + '" data-action="' + primaryAction + '"' +
      (vm.loading || vm.loadingMore ? ' disabled' : '') + '>' + icon(vm.loading ? 'refresh' : 'search', controlIconSize) + e(primarySearchLabel) + '</button>'
    : ''

  const matching = matchingMode(draft)
  const headerHtml = '<div class="pc-head">' +
    '<div class="pc-head-title">' + icon('market', mode === 'full' ? 18 : 14) + (mode === 'compact' ? '<strong>Trade search</strong>' : '<strong>Price Check</strong>') + '<span class="match-mode">' + matching + '</span>' + leagueControl + '</div>' +
    '<div class="pc-head-actions">' + autoBtn + (mode === 'full'
      ? filterToggleBtn + searchBtn + (vm.loading ? cancelBtn : '') : filterToggleBtn) + '</div>' +
    '</div>'

  let bodyHtml = draft.unidentified
    ? '<p class="fine pc-empty-note">Unidentified item. Hidden modifiers are unknown and excluded from the comparison.</p>' : ''

  if (vm.cooldownRemainingSecs > 0) {
    bodyHtml += '<div class="pc-banner is-warn"' + (p === 'ov-pc' ? '' : ' role="status"') + '>' + icon('clock', 14) +
      '<span>PoE2 Trade rate limit cooling down — ready in <b data-pc-cooldown-text>' + vm.cooldownRemainingSecs + 's</b>.</span></div>'
  }

  if (vm.error) {
    bodyHtml += '<div class="pc-banner is-danger"' + (p === 'ov-pc' ? '' : ' role="alert"') + '>' + icon('bolt', 14) +
      '<span>' + e(vm.error) + '</span></div>'
  }

  const filtersHtml = vm.filtersOpen ? renderFilterBuilder(vm, compiled) : ''
  let resultHtml = ''
  let analysis: PriceCheckAnalysis | undefined
  if (!vm.desktop) {
    resultHtml = '<p class="fine pc-empty-note">Live price estimates are available in the Lumina desktop app. Use Trade to review listings in your browser.</p>'
  } else if (vm.loading && !result) {
    resultHtml = '<div class="pc-loading"><span class="wb-spinner" aria-hidden="true"></span>' +
      '<div' + (p === 'ov-pc' ? '' : ' role="status"') + '><strong>Searching ' + e(draft.league) + ' Trade…</strong>' +
      '<small>Matching ' + e(draft.itemName) + ' against live seller listings</small></div>' + (mode === 'full' ? cancelBtn : '') + '</div>'
  } else if (result && !result.rate_limited_secs) {
    analysis = analyzeDesk(result, vm.resultDraft ?? draft, vm.bundle, vm.defaultCurrency, vm.desk ?? newDesk())
    const rateSource = analysis.conversionSource === 'exchange' ? 'GGG Exchange'
      : analysis.conversionSource === 'mixed' ? 'GGG Exchange and poe.ninja' : 'poe.ninja'
    const usedStaleWarning = analysis.conversionStale && analysis.conversionObservedAt
      ? '<p class="fine pc-raw-note">Estimate uses stale currency rates. Oldest rate: ' +
        e(snapshotTime(analysis.conversionObservedAt)) + ' (' + e(rateSource) + ').</p>' : ''
    const freshRateNote = !analysis.conversionStale && analysis.conversionSource && analysis.conversionObservedAt
      ? '<p class="fine pc-raw-note">Converted via ' + e(rateSource) + ' · ' + e(snapshotTime(analysis.conversionObservedAt)) + '.</p>' : ''
    const rateWarning = usedStaleWarning + (analysis.staleRateExclusion
      ? '<p class="fine pc-raw-note">' + e(analysis.staleRateExclusion) + '</p>' : '')
    const missing = result.missing_details ?? 0
    const missingNote = missing > 0
      ? '<p class="fine pc-raw-note">Trade did not return details for ' + e(missing.toLocaleString()) +
        (missing === 1 ? ' requested listing.' : ' requested listings.') + ' Those asks are not in the estimate.</p>'
      : ''
    if (mode === 'compact') {
      resultHtml = renderCompactResultBody(vm, analysis, result, missingNote, rateWarning)
    } else {
      const countText = (result.total >= 10000 ? '10,000+' : result.total.toLocaleString()) +
        (analysis.localNote ? ' Trade candidates' : ' matching')
      const fetchedTotal = result.listings.length
      const fetchedLabel = analysis.fetchedCount < fetchedTotal
        ? `${analysis.fetchedCount} of ${fetchedTotal} fetched`
        : `${fetchedTotal} lowest fetched`
      const sampleMeta = `${fetchedLabel} · ${analysis.comparableCount} comparable` +
        (analysis.sampleCount < analysis.comparableCount ? ` (${analysis.sampleCount} counted)` : '')
      const freshText = (result.cached ? 'Cached · ' : '') + snapshotTime(result.fetched_at)
      const { displayCurrency, displayUnit } = analysis
      const money = (label: string) => priceHtml(label, displayCurrency, displayUnit)
      const floorPrice = analysis.floor === undefined ? '' : formatCompactPrice(analysis.floor) + ' ' + analysis.displayUnit
      const resultDraft = vm.resultDraft ?? draft
      const stackNote = resultDraft.stackSize && resultDraft.stackSize > 1 && analysis.median !== undefined
        ? resultDraft.stackSize + '× stack ≈ ' + formatCompactPrice(analysis.median * resultDraft.stackSize) + ' ' + analysis.displayUnit
        : ''
      const estimateDetails = (floorPrice ? ' · Floor ' + money(floorPrice) : '') +
          (analysis.secondaryNote ? ' · ' + priceHtml(analysis.secondaryNote) : '') +
          (stackNote ? ' · ' + money(stackNote) : '')
      const context = [resultDraft.broadened, analysis.reliability, analysis.highWarning].filter(Boolean).join(' · ')
      const statsGrid = analysis.median !== undefined
        ? '<div class="pc-summary-hero">' +
            '<div class="pc-hero-main">' +
              (context ? '<small class="match-note">' + e(context) + '</small>' : '') +
              '<span class="pc-hero-range">' + money(analysis.sampleCount === 1 ? formatCompactPrice(analysis.median) + ' ' + displayUnit : analysis.rangeLabel) + '</span>' +
              '<div class="pc-hero-sub">' +
                '<b>' + (analysis.sampleCount === 1 ? 'Single ask' : money(analysis.medianLabel)) + '</b>' +
                (analysis.sampleCount === 1 ? (analysis.secondaryNote ? ' · ' + priceHtml(analysis.secondaryNote) : '') + (stackNote ? ' · ' + money(stackNote) : '') : estimateDetails) +
              '</div>' +
              (analysis.sampleCount > 0 && analysis.sampleCount < 4 && analysis.tinySampleNote
                ? '<small class="pc-breakdown-tiny">' + e(analysis.tinySampleNote) + '</small>' : '') +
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
              (analysis.tinySampleNote ? '<small class="pc-breakdown-tiny">' + e(analysis.tinySampleNote) + '</small>' : '') +
            '</div>' +
            '<div class="pc-hero-meta">' +
              '<span class="pill is-muted is-compact">' + e(countText) + '</span>' +
              '<small>' + e(result.league + ' · ' + sampleMeta) + '</small>' +
              '<small>' + e(freshText) + (vm.loading ? ' · Updating…' : '') + '</small>' +
            '</div>' +
          '</div>'

      const desktopDesk = vm.desk ?? newDesk()
      const breakdownHtml = renderPriceBreakdown(analysis, result, {
        detailsKey: vm.prefix + '-breakdown',
        sampleLabel: desktopDesk.sample !== 'all' ? sampleLabels[desktopDesk.sample] : undefined,
        onePerSeller: desktopDesk.onePerSeller ?? (vm.resultDraft ?? draft).collapseByAccount,
        showWarnings: false,
      })

      const notesHtml =
        (analysis.localNote ? '<p class="fine pc-scope-note">' + e(analysis.localNote) + '</p>' : '') +
        (analysis.scopeNote ? '<p class="fine pc-scope-note">' + e(analysis.scopeNote) + '</p>' : '') +
        (analysis.sparseWarning ? '<div class="pc-banner is-warn">' + icon('info', 13) + '<span>' + e(analysis.sparseWarning) + '</span></div>' : '') +
        (analysis.rawFallback ? '<p class="fine pc-raw-note">Showing raw listing currency (' + e(analysis.displayCurrency) + ') — refresh Currency economy to convert mixed currencies.</p>' : '') +
        missingNote +
        (analysis.exclusionNote ? '<p class="fine pc-raw-note">' + e(analysis.exclusionNote) + '</p>' : '') +
        rateWarning + freshRateNote +
        (analysis.outlierWarning ? '<div class="pc-banner is-warn">' + icon('bolt', 13) + '<span>' + e(analysis.outlierWarning) + '</span></div>' : '') +
        (analysis.sellerWarning ? '<div class="pc-banner is-warn">' + icon('info', 13) + '<span>' + e(analysis.sellerWarning) + '</span></div>' : '') +
        (analysis.unknownAgeWarning ? '<p class="fine pc-raw-note">' + e(analysis.unknownAgeWarning) + '</p>' : '') +
        (analysis.staleWarning ? '<div class="pc-banner is-muted">' + icon('clock', 13) + '<span>' + e(analysis.staleWarning) + '</span></div>' : '')

      resultHtml = statsGrid + retainedSampleLabel(analysis) +
        deskToolbar(vm, analysis) +
        notesHtml +
        breakdownHtml +
        renderActiveSummary(vm) +
        listingDistribution(analysis, vm.prefix) +
        renderListingsTable(vm, analysis, result) +
        '<p class="fine pc-disclaimer">Cheapest-first Trade asking prices (' + e(result.league) + ', ' + e(sampleMeta) + '), not completed sales.</p>'
    }
  } else if (!result && !vm.error && vm.cooldownRemainingSecs === 0) {
    const pinnedIdle = renderPinnedIdleBanner(vm)
    resultHtml = mode === 'compact' ? pinnedIdle + deskIntro(vm, vm.filtersOpen) + (vm.filtersOpen ? '' : renderActiveSummary(vm)) : pinnedIdle + '<div class="pc-idle-note">' +
      '<p class="fine">Inspect live asking prices, review sample spreads, and refine modifier bounds.' + '</p>' +
      '</div>'
  }

  const extraResults = renderRuneCraftPreview(draft, p, vm.bundle, vm.defaultCurrency, vm.desktop && !vm.loading && !vm.loadingMore && vm.cooldownRemainingSecs === 0) + renderBulkTrade(draft, p) + renderSavedItemTrend(draft, p, vm.bundle) +
    renderObservedAnointment(draft, p, vm.bundle) + renderPriceCheckReferences(draft, p) + renderTradeRateStatus(result?.rate_limit, Boolean(result?.cached), vm.cooldownRemainingSecs)
  const tradeUrl = (!vm.dirty && result?.trade_url) || compiled.fallbackUrl
  const footerHtml = renderPriceCheckFooter(vm, analysis, tradeUrl, cancelBtn)

  if (mode === 'compact') {
    return deskLayout(vm, headerHtml, bodyHtml, filtersHtml,
      resultHtml + extraResults,
      result || vm.error ? footerHtml : '')
  }
  const problem = draftProblem(draft)
  return '<section class="overlay-card pc-card pc-mode-' + mode + '" aria-label="Live PoE2 Trade Price Checker">' +
    headerHtml + tradeFeedback(problem, bodyHtml, vm.result) + filtersHtml + resultHtml +
    extraResults + footerHtml + '</section>'
}

function renderPinnedIdleBanner(vm: PriceCheckViewModel): string {
  const pin = vm.desk?.pin
  if (!pin) return ''
  const p = vm.prefix
  return '<div class="wb-desk-bar" data-no-poe-terms>' +
    '<div class="desk-pin"><span>Pinned ' + e(formatCompactPrice(pin.median) + ' ' + pin.unit) +
    ' (' + e(pin.count) + ' asks · ' + e(snapshotTime(pin.at)) + ')</span>' +
    '<button type="button" class="desk-tool" data-action="' + p + '-restore">Reuse filters</button>' +
    '<button type="button" class="desk-tool" data-action="' + p + '-unpin">Unpin</button></div></div>'
}

function renderCompactResultBody(
  vm: PriceCheckViewModel,
  analysis: PriceCheckAnalysis,
  result: TradePriceCheckResult,
  missingNote?: string,
  rateWarning?: string,
): string {
  const rateSource = analysis.conversionSource === 'exchange' ? 'GGG Exchange'
    : analysis.conversionSource === 'mixed' ? 'GGG Exchange and poe.ninja' : 'poe.ninja'
  const computedRateWarning = rateWarning ?? (
    (analysis.conversionStale && analysis.conversionObservedAt
      ? '<p class="fine pc-raw-note">Estimate uses stale currency rates. Oldest rate: ' +
        e(snapshotTime(analysis.conversionObservedAt)) + ' (' + e(rateSource) + ').</p>' : '') +
    (analysis.staleRateExclusion
      ? '<p class="fine pc-raw-note">' + e(analysis.staleRateExclusion) + '</p>' : '')
  )
  const missing = result.missing_details ?? 0
  const computedMissing = missingNote ?? (missing > 0
    ? '<p class="fine pc-raw-note">Trade did not return details for ' + e(missing.toLocaleString()) +
      (missing === 1 ? ' requested listing.' : ' requested listings.') + ' Those asks are not in the estimate.</p>'
    : '')
  return deskSummary(vm, analysis) + computedMissing + computedRateWarning +
    (analysis.unknownAgeWarning ? '<p class="fine pc-raw-note"><strong>Freshness unverified.</strong> <span>' +
      e(analysis.unknownAgeWarning) + '</span></p>' : '') +
    '<div class="desk-disclosures">' + renderActiveSummary(vm) +
    listingDistribution(analysis, vm.prefix) + '</div>' + renderListingsTable(vm, analysis, result)
}

export function renderDeskBoardContent(vm: PriceCheckViewModel): string {
  const { draft, result } = vm
  let resultHtml = ''
  let analysis: PriceCheckAnalysis | undefined
  if (!vm.desktop) {
    resultHtml = '<p class="fine pc-empty-note">Live GGG Trade API price checks run inside the Lumina desktop app. Open PoE2 Trade via the button below to search in your browser.</p>'
  } else if (vm.loading && !result) {
    resultHtml = '<div class="pc-loading"><span class="wb-spinner" aria-hidden="true"></span>' +
      '<div role="status"><strong>Searching ' + e(draft.league) + ' Trade…</strong>' +
      '<small>Matching ' + e(draft.itemName) + ' against live seller listings</small></div></div>'
  } else if (result && !result.rate_limited_secs) {
    analysis = analyzeDesk(result, vm.resultDraft ?? draft, vm.bundle, vm.defaultCurrency, vm.desk ?? newDesk())
    resultHtml = renderCompactResultBody(vm, analysis, result)
  } else if (!result && !vm.error && vm.cooldownRemainingSecs === 0) {
    resultHtml = renderPinnedIdleBanner(vm) + deskIntro(vm, vm.filtersOpen) + (vm.filtersOpen ? '' : renderActiveSummary(vm))
  }
  const footer = result || vm.error
    ? renderPriceCheckFooter(vm, analysis, result?.trade_url ?? '', '')
    : ''
  return '<div class="desk-scroll" tabindex="0" role="region" aria-label="Trade results" data-scroll-key="desk-board">' +
    resultHtml + renderRuneCraftPreview(draft, vm.prefix, vm.bundle, vm.defaultCurrency, vm.desktop && !vm.loading && !vm.loadingMore && vm.cooldownRemainingSecs === 0) + renderBulkTrade(draft, vm.prefix) + renderSavedItemTrend(draft, vm.prefix, vm.bundle) +
    renderObservedAnointment(draft, vm.prefix, vm.bundle) + renderPriceCheckReferences(draft, vm.prefix) + renderTradeRateStatus(result?.rate_limit, Boolean(result?.cached), vm.cooldownRemainingSecs) + '</div>' + footer
}
