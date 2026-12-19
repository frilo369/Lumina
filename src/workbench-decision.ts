import { priceHtml } from './currency-view'
import { budgetCurrencies, evaluateCraftBudget, type CraftBudget } from './craft-budget'
import { craftLibrary } from './craft-view'
import { currencyPatch } from './currency-catalog'
import { intel, preferences, type PobReport } from './intelligence'
import { activeEconomyLeague } from './exchange-view'
import { view } from './state'
import { planner } from './planner/store'
import { gearVisual } from './planner/gear-art'
import { signedFmt } from './planner/settings'
import { action, amount, e, empty, icon, panelTitle, safeItem } from './ui'
import {
  convertBudgetCurrency,
  evaluateBudgetFit,
  evaluateBuildTargets,
  evaluateGoalRequirements,
  findOrphanedGoals,
  findSavedCandidate,
  findUpgradeGoal,
  formatBuildTargets,
  formatGoalRequirements,
  formatRecordedPriceMeta,
  shortCurrencyName,
  UPGRADE_REQUIREMENT_META,
  upgradeGoalsStore,
  type AskingPrice,
  type SavedGoalCandidate,
  type UpgradeGoal,
} from './upgrade-goal'
import {
  baseScopeKey,
  matchingCachedResult,
  normalizeItemRaw,
  percentagePointLabel,
  resolveWorkbenchSlot,
  summarizeBuildGearImpact,
  workbenchBuild,
  type ShortlistCandidate,
} from './workbench-build'

export interface WorkbenchDecisionContext {
  buildId: string
  buildName: string
  loadout: string
  slot: string
  goalSlot: string
  league: string
  sourceRequested: 'saved' | 'draft'
  sourceUsed: 'saved' | 'draft'
  hasDraft: boolean
  revision: string
  baseReport?: PobReport
  goal?: UpgradeGoal
  linkedCraft?: CraftBudget
}

export interface DecisionCandidateRow {
  id: string
  raw: string
  name: string
  base?: string
  rarity: string
  itemClass: string
  askingPrice?: AskingPrice
  savedToGoal: boolean
  inShortlist: boolean
  savedAt?: number
}

export function resolveWorkbenchDecisionContext(item?: ReturnType<typeof safeItem>, slotOverride?: string): WorkbenchDecisionContext {
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const meta = planner.metas.find(row => row.id === preferences.character)
  const sourceRequested = workbenchBuild.source
  const baseSnap = selected ? workbenchBuild.bases.get(baseScopeKey(selected.id, sourceRequested)) : undefined
  const fallbackReport = selected && intel.report?.id === selected.id ? intel.report.data : undefined
  const baseReport = baseSnap?.report ?? fallbackReport
  const hasDraft = baseSnap ? baseSnap.hasDraft : Boolean(meta?.dirty)
  const sourceUsed = baseSnap ? baseSnap.sourceUsed : (sourceRequested === 'draft' && hasDraft ? 'draft' : 'saved')
  const loadout = baseReport?.loadout ?? ''

  // If no item is inspected yet and no slot was picked, prefer the first saved goal's slot for this build/loadout.
  const firstSavedGoalForBuild = selected
    ? upgradeGoalsStore.list.find(g => g.buildId === selected.id && (!loadout || !g.loadout || g.loadout === loadout))
      ?? upgradeGoalsStore.list.find(g => g.buildId === selected.id)
    : undefined

  const actualOverride = slotOverride
    ? (baseReport?.slots.includes(slotOverride)
        ? slotOverride
        : baseReport?.slots.find(s => s.replace(/ (?:Swap|Set 3)$/, '') === slotOverride.replace(/ (?:Swap|Set 3)$/, '')) ?? slotOverride)
    : ''
  const slot = actualOverride
    || (selected && baseReport && item
      ? resolveWorkbenchSlot(item, baseReport.slots, selected.id, intel.comparisonSlot)
      : (intel.comparisonSlot
        || firstSavedGoalForBuild?.slot
        || (baseReport?.slots.includes('Boots') ? 'Boots' : baseReport?.slots[0] ?? '')))
  const goalSlot = slot.replace(/ (?:Swap|Set 3)$/, '')

  const goal = selected && goalSlot ? findUpgradeGoal(upgradeGoalsStore.list, selected.id, loadout, goalSlot) : undefined
  const linkedCraft = goal?.craftBudgetId
    ? craftLibrary.budgets.find(b => b.id === goal.craftBudgetId)
    : (selected && goalSlot
        ? craftLibrary.budgets.find(b => b.link?.buildId === selected.id && b.link?.slot === goalSlot && (!loadout || !b.link.loadout || b.link.loadout === loadout))
        : undefined)

  return {
    buildId: selected?.id ?? '',
    buildName: selected?.name ?? '',
    loadout,
    slot,
    goalSlot,
    league: activeEconomyLeague() || preferences.league || view.league || 'Standard',
    sourceRequested,
    sourceUsed,
    hasDraft,
    revision: baseSnap?.revision ?? '',
    baseReport,
    goal,
    linkedCraft,
  }
}

/**
 * Merges persistent saved goal candidates with the temporary session shortlist (deduplicated by item text).
 * Saved goal candidates survive restarts; temporary shortlist entries remain session-only.
 */
export function mergedDecisionCandidates(goal: UpgradeGoal | undefined): DecisionCandidateRow[] {
  const out: DecisionCandidateRow[] = []
  const byNorm = new Map<string, DecisionCandidateRow>()

  for (const saved of goal?.savedCandidates ?? []) {
    const norm = normalizeItemRaw(saved.raw)
    if (byNorm.has(norm)) continue
    const row: DecisionCandidateRow = {
      id: saved.id,
      raw: saved.raw,
      name: saved.name,
      base: saved.base,
      rarity: saved.rarity,
      itemClass: saved.itemClass,
      askingPrice: saved.askingPrice,
      savedToGoal: true,
      inShortlist: false,
      savedAt: saved.savedAt,
    }
    byNorm.set(norm, row)
    out.push(row)
  }

  for (const cand of workbenchBuild.shortlist) {
    const norm = normalizeItemRaw(cand.raw)
    const existing = byNorm.get(norm)
    if (existing) {
      existing.inShortlist = true
      if (cand.askingPrice && (!existing.askingPrice || (cand.askingPrice.recordedAt ?? 0) >= (existing.askingPrice.recordedAt ?? 0))) {
        existing.askingPrice = cand.askingPrice
      }
    } else {
      const row: DecisionCandidateRow = {
        id: cand.id,
        raw: cand.raw,
        name: cand.name,
        base: cand.base,
        rarity: cand.rarity,
        itemClass: cand.itemClass,
        askingPrice: cand.askingPrice,
        savedToGoal: false,
        inShortlist: true,
      }
      byNorm.set(norm, row)
      out.push(row)
    }
  }

  return out
}

function currencyAbbr(currency: AskingPrice['currency']) {
  return currency === 'Exalted Orb' ? 'Ex' : currency === 'Divine Orb' ? 'Div' : 'Ch'
}

export function formatBudgetBadge(candidate: Pick<ShortlistCandidate, 'askingPrice'>, goal: UpgradeGoal | undefined) {
  if (!candidate.askingPrice) {
    return goal ? '<span class="pill is-muted" title="Recorded asking price not entered">Unpriced</span>' : ''
  }
  const shortPrice = amount(candidate.askingPrice.amount) + ' ' + currencyAbbr(candidate.askingPrice.currency)
  const fullPrice = 'Recorded ' + amount(candidate.askingPrice.amount) + ' ' + shortCurrencyName(candidate.askingPrice.currency)
  const metaNote = formatRecordedPriceMeta(candidate.askingPrice)
  const fit = evaluateBudgetFit(candidate.askingPrice, goal, view.market)
  if (!goal) return '<span class="pill is-accent" title="' + e(metaNote) + '">' + priceHtml(shortPrice) + '</span>'
  if (fit.status === 'within') return '<span class="pill is-good" title="' + e(fullPrice + ' · Within budget · ' + metaNote) + '">✓ ' + priceHtml(shortPrice) + '</span>'
  if (fit.status === 'over') return '<span class="pill is-danger" title="' + e(fullPrice + ' · Over budget · ' + metaNote) + '">▲ ' + priceHtml(shortPrice) + '</span>'
  return '<span class="pill is-warn" title="' + e(fullPrice + ' · Conversion unavailable · ' + metaNote) + '">? ' + priceHtml(shortPrice) + '</span>'
}

export function askingPriceBar(
  candidate: Pick<ShortlistCandidate | SavedGoalCandidate, 'id' | 'raw' | 'askingPrice'> | undefined,
  ctx: WorkbenchDecisionContext,
) {
  if (!candidate) return ''
  const savedMatch = findSavedCandidate(ctx.goal, candidate.raw)
  const price = candidate.askingPrice ?? savedMatch?.askingPrice
  const cur = price?.currency ?? ctx.goal?.budgetCurrency ?? 'Exalted Orb'
  const fit = evaluateBudgetFit(price, ctx.goal, view.market)
  let fitBadge = '<span class="pill is-muted">No recorded ask</span>'
  if (price) {
    if (!ctx.goal) {
      fitBadge = '<span class="pill is-accent">Recorded ' + e(amount(price.amount) + ' ' + shortCurrencyName(price.currency)) + '</span>'
    } else if (fit.status === 'within') {
      fitBadge = '<span class="pill is-good">✓ Within ' + e(amount(ctx.goal.budgetAmount) + ' ' + shortCurrencyName(ctx.goal.budgetCurrency)) + ' budget</span>'
    } else if (fit.status === 'over') {
      fitBadge = '<span class="pill is-danger">▲ Over budget by ' + e(amount(fit.overBy ?? 0) + ' ' + shortCurrencyName(ctx.goal.budgetCurrency)) + '</span>'
    } else {
      fitBadge = '<span class="pill is-warn">Conversion unavailable (' + e(shortCurrencyName(price.currency) + ' → ' + shortCurrencyName(ctx.goal.budgetCurrency)) + ')</span>'
    }
  }

  const metaLine = price
    ? '<p class="wb-price-meta">' + e(formatRecordedPriceMeta(price)) + ' · manual entry, not a live listing</p>'
    : ''

  const saveGoalBtn = ctx.goal
    ? (savedMatch
        ? '<div class="wb-price-goal-row"><span class="pill is-good">✓ Saved to goal</span>' +
            '<button type="button" class="text-button" data-action="wb-goal-unsave-candidate:' + e(savedMatch.id) + '">Remove from goal</button></div>'
        : '<div class="wb-price-goal-row"><button type="button" class="button" data-action="wb-goal-save-candidate:' + e(candidate.id) + '">' + icon('pin', 13) + 'Save candidate to goal</button>' +
            '<span class="fine">Persists across restarts with recorded price</span></div>')
    : ''

  return '<form id="wb-price-form" class="wb-price-bar" data-candidate-id="' + e(candidate.id) + '">' +
    '<div class="wb-price-head"><label class="eyebrow" for="wb-asking-amount">Recorded asking price</label>' + fitBadge + '</div>' +
    '<div class="wb-price-controls">' +
      '<input id="wb-asking-amount" name="amount" type="number" min="0" max="1000000000" step="any" placeholder="e.g. 24" value="' + e(price ? price.amount : '') + '">' +
      '<select id="wb-asking-currency" name="currency" aria-label="Asking price currency">' +
        budgetCurrencies.map(c => '<option value="' + e(c) + '"' + (c === cur ? ' selected' : '') + '>' + e(shortCurrencyName(c)) + '</option>').join('') +
      '</select>' +
      '<button type="submit" class="button">' + icon('check', 13) + 'Record</button>' +
      (price ? '<button type="button" class="icon-button" data-action="wb-price-clear:' + e(candidate.id) + '" aria-label="Clear recorded asking price" title="Clear recorded asking price">' + icon('close', 13) + '</button>' : '') +
    '</div>' +
    metaLine +
    saveGoalBtn +
  '</form>'
}

export function orphanedGoalsBanner() {
  const availableBuilds = planner.listed
    ? planner.metas.map(m => ({ id: m.id, name: m.name }))
    : preferences.characters.map(c => ({ id: c.id, name: c.name }))
  const knownIds = new Set(availableBuilds.map(b => b.id))
  const orphaned = findOrphanedGoals(upgradeGoalsStore.list, knownIds)
  if (!orphaned.length) return ''

  const rows = orphaned.map(goal => {
    const savedCount = goal.savedCandidates?.length ?? 0
    const linkedCraft = goal.craftBudgetId
      ? craftLibrary.budgets.find(b => b.id === goal.craftBudgetId)
      : craftLibrary.budgets.find(b => b.link?.goalId === goal.id)
    const nameMatch = availableBuilds.find(b => b.name.toLowerCase() === goal.buildName.toLowerCase())
    const defaultBuildId = nameMatch?.id ?? availableBuilds[0]?.id ?? ''

    const metaPills = [
      '<span class="pill is-warn">Original build missing</span>',
      savedCount ? '<span class="pill is-accent">' + savedCount + ' saved ' + (savedCount === 1 ? 'candidate' : 'candidates') + '</span>' : '',
      linkedCraft ? '<span class="pill is-muted">Linked craft: ' + e(linkedCraft.name) + '</span>' : '',
    ].filter(Boolean).join('')

    const reconnectHtml = availableBuilds.length
      ? '<form class="wb-goal-reconnect-form" data-goal-id="' + e(goal.id) + '">' +
          '<label>Reconnect to build<select name="buildId">' +
            availableBuilds.map(b => '<option value="' + e(b.id) + '"' + (b.id === defaultBuildId ? ' selected' : '') + '>' + e(b.name) + '</option>').join('') +
          '</select></label>' +
          '<label>Loadout<input name="loadout" type="text" maxlength="100" placeholder="Default" value="' + e(goal.loadout || 'Default') + '"></label>' +
          '<div class="wb-reconnect-btns">' +
            '<button type="submit" class="button primary">' + icon('check', 13) + 'Reconnect goal</button>' +
            '<button type="button" class="button" data-action="wb-goal-delete:' + e(goal.id) + '">' + icon('close', 13) + 'Remove</button>' +
          '</div>' +
        '</form>'
      : '<div class="wb-reconnect-empty">' +
          '<p class="muted">Import your build XML or share code in Build Planner, then return here to reconnect this goal, its saved candidates, and its linked craft plan.</p>' +
          '<div class="actions controls">' +
            '<button type="button" class="button primary" data-nav="builds">' + icon('build', 14) + 'Open Build Planner</button>' +
            '<button type="button" class="button" data-action="wb-goal-delete:' + e(goal.id) + '">' + icon('close', 13) + 'Remove goal</button>' +
          '</div>' +
        '</div>'

    return '<div class="wb-orphan-row">' +
      '<div class="wb-orphan-head">' +
        '<div><strong>' + e(goal.slot + ' · ' + amount(goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) + '</strong>' +
          '<small>Saved for ' + e(goal.buildName + (goal.loadout ? ' · Loadout: ' + goal.loadout : '')) + '</small></div>' +
        '<div class="pill-row">' + metaPills + '</div>' +
      '</div>' +
      reconnectHtml +
    '</div>'
  }).join('')

  return '<section class="panel wb-orphaned-goals mt" id="wb-orphaned-goals" aria-label="Goals needing build reconnection">' +
    '<div class="wb-panel-head"><div class="wb-panel-title">' + icon('target', 15) + '<h2>Upgrade goals awaiting build reconnection</h2></div>' +
      '<span class="pill is-warn">' + orphaned.length + ' unlinked</span></div>' +
    '<p class="muted">Planner builds are stored separately from JSON backups. Reconnect restored goals to a local build and loadout to resume Buy vs Craft with your saved candidates and linked craft plans.</p>' +
    '<div class="wb-orphan-list">' + rows + '</div>' +
  '</section>'
}

export function upgradeGoalStrip(ctx: WorkbenchDecisionContext, activeTab?: 'compare' | 'market' | 'build' | 'decision') {
  if (!ctx.buildId || !ctx.slot) return ''
  const goal = ctx.goal
  const itemFilterChips = goal ? formatGoalRequirements(goal.requirements) : []
  const buildTargetChips = goal ? formatBuildTargets(goal.buildTargets) : []
  const reqMap = new Map(goal?.requirements.map(r => [r.key, r.min]) ?? [])
  const targetMap = new Map((goal?.buildTargets ?? []).map(r => [r.key, r.min]))
  const curCurrency = goal?.budgetCurrency ?? 'Exalted Orb'
  const savedCount = goal?.savedCandidates?.length ?? 0

  const summaryRow = goal
    ? '<div class="wb-goal-summary">' +
        '<div class="wb-goal-copy">' +
          '<span class="eyebrow">Upgrade goal</span>' +
          '<strong>' + e(ctx.goalSlot + ' · ' + amount(goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) + '</strong>' +
          '<span class="wb-goal-scope">' + e(ctx.buildName + (ctx.loadout ? ' · ' + ctx.loadout : '')) + '</span>' +
          (savedCount ? '<span class="pill is-accent">' + savedCount + ' saved ' + (savedCount === 1 ? 'candidate' : 'candidates') + '</span>' : '') +
          (itemFilterChips.length
            ? '<span class="wb-goal-reqs">' + itemFilterChips.map(c => '<span class="pill is-muted" title="Trade search filter on item stats">' + e(c) + '</span>').join('') + '</span>'
            : '') +
          (buildTargetChips.length
            ? '<span class="wb-goal-reqs">' + buildTargetChips.map(c => '<span class="pill is-info" title="Post-equip PoB2 character target">' + e(c) + '</span>').join('') + '</span>'
            : '') +
        '</div>' +
        '<div class="wb-goal-actions">' +
          '<button type="button" class="button" data-action="wb-goal-trade">' + icon('external', 13) + 'Trade search</button>' +
          '<button type="button" class="button" data-action="wb-goal-toggle">' + icon('edit', 13) + (upgradeGoalsStore.editorOpen ? 'Close' : 'Edit') + '</button>' +
        '</div>' +
      '</div>'
    : '<div class="wb-goal-summary is-empty">' +
        '<div class="wb-goal-copy">' +
          '<span class="eyebrow">Upgrade goal</span>' +
          '<span class="muted">No budget, trade filters, or build targets saved for <b>' + e(ctx.goalSlot) + '</b> (' + e(ctx.buildName + (ctx.loadout ? ' · ' + ctx.loadout : '')) + ').</span>' +
        '</div>' +
        '<div class="wb-goal-actions">' +
          '<button type="button" class="button' + (upgradeGoalsStore.editorOpen ? '' : ' accent') + '" data-action="wb-goal-toggle">' + icon('target', 13) + (upgradeGoalsStore.editorOpen ? 'Close' : 'Set upgrade goal') + '</button>' +
        '</div>' +
      '</div>'

  const editor = upgradeGoalsStore.editorOpen
    ? '<form id="wb-goal-form" class="wb-goal-editor">' +
        '<div class="wb-goal-top-fields">' +
          '<label>Budget amount<input id="wb-goal-budget" name="budgetAmount" type="number" min="0" max="1000000000" step="any" required placeholder="30" value="' + e(goal ? goal.budgetAmount : 30) + '"></label>' +
          '<label>Budget currency<select id="wb-goal-currency" name="budgetCurrency">' +
            budgetCurrencies.map(c => '<option value="' + e(c) + '"' + (c === curCurrency ? ' selected' : '') + '>' + e(c) + '</option>').join('') +
          '</select></label>' +
          '<label>Target slot<input type="text" value="' + e(ctx.goalSlot + (ctx.loadout ? ' · ' + ctx.loadout : '')) + '" disabled></label>' +
        '</div>' +
        '<div class="wb-goal-section">' +
          '<div class="wb-goal-section-head"><span class="eyebrow">Item filters (trade search)</span><span class="fine">Minimum stats on the item itself. Sent to PoE2 Trade.</span></div>' +
          '<div class="wb-goal-req-grid">' +
            UPGRADE_REQUIREMENT_META.map(meta =>
              '<label>' + e(meta.shortLabel + (meta.unit ? ' (' + meta.unit + ')' : '')) +
              '<input name="req_' + e(meta.key) + '" type="number" min="0" max="5000" step="1" placeholder="Any" value="' + e(reqMap.get(meta.key) ?? '') + '"></label>').join('') +
          '</div>' +
        '</div>' +
        '<div class="wb-goal-section">' +
          '<div class="wb-goal-section-head"><span class="eyebrow">Build targets (after equip in PoB2)</span><span class="fine">Final character stats after equipping. Unavailable stats show as unknown.</span></div>' +
          '<div class="wb-goal-req-grid">' +
            UPGRADE_REQUIREMENT_META.map(meta =>
              '<label>' + e(meta.shortLabel + (meta.unit ? ' (' + meta.unit + ')' : '')) +
              '<input name="target_' + e(meta.key) + '" type="number" min="-100" max="5000" step="1" placeholder="Any" value="' + e(targetMap.get(meta.key) ?? '') + '"></label>').join('') +
          '</div>' +
        '</div>' +
        '<div class="actions controls">' +
          '<button type="submit" class="button primary">' + icon('check', 14) + 'Save upgrade goal</button>' +
          '<button type="button" class="button" data-action="wb-goal-trade">' + icon('external', 14) + 'Search official trade</button>' +
          (goal ? '<button type="button" class="button" data-action="wb-goal-delete:' + e(goal.id) + '">' + icon('close', 14) + 'Remove goal</button>' : '') +
        '</div>' +
      '</form>'
    : ''

  return '<section class="wb-goal-strip' + (upgradeGoalsStore.editorOpen ? ' is-open' : '') + '" aria-label="Upgrade goal">' + summaryRow + editor + '</section>'
}

export function buyVsCraftPanel(ctx: WorkbenchDecisionContext, activeItemRaw: string) {
  if (!ctx.buildId) {
    return '<section class="panel wb-decision-panel">' + panelTitle('coins', 'Buy vs Craft') +
      empty('build', 'No PoB2 build imported yet', 'Import or select a build in Build Planner to compare purchase candidates and craft budgets against your character.',
        '<button type="button" class="button primary" data-nav="builds">' + icon('build', 15) + 'Open Build Planner</button>') +
      '</section>'
  }

  const goal = ctx.goal
  const sourceControl = ctx.hasDraft
    ? '<div class="planner-segmented" role="radiogroup" aria-label="Decision build source">' +
        '<button type="button" role="radio" data-action="wb-build-source:draft" aria-checked="' + (ctx.sourceRequested === 'draft') + '">Current draft</button>' +
        '<button type="button" role="radio" data-action="wb-build-source:saved" aria-checked="' + (ctx.sourceRequested === 'saved') + '">Last save</button>' +
      '</div>'
    : '<span class="pill is-good">Last save · matches draft</span>'

  const header = '<div class="wb-panel-head">' +
      '<div class="wb-panel-title">' + icon('coins', 15) + '<h2>Buy vs Craft decision</h2></div>' +
      '<div class="wb-decision-scope">' +
        '<span class="wb-panel-meta">' + e([ctx.buildName, ctx.loadout ? 'Loadout: ' + ctx.loadout : '', ctx.slot].filter(Boolean).join(' · ')) + '</span>' +
        sourceControl +
      '</div>' +
    '</div>'

  const candidates = mergedDecisionCandidates(goal)

  // Evaluate craft estimate upfront so we can show it in the compact summary before the detailed cards.
  const craft = ctx.linkedCraft
  const craftTotals = craft ? evaluateCraftBudget(craft, view.market) : undefined
  const craftCostText = !craft || !craftTotals
    ? 'No craft plan'
    : craftTotals.allUnavailable
      ? 'Price unavailable'
      : (craftTotals.incomplete ? '≥ ' : '') + amount(craftTotals.total) + ' ' + shortCurrencyName(craft.currency)

  let craftBudgetPill = '<span class="pill is-muted">No goal budget</span>'
  let craftShortStatus = 'No plan'
  let craftStatusTone = 'is-muted'
  if (craft && craftTotals) {
    if (craftTotals.allUnavailable) {
      craftBudgetPill = '<span class="pill is-warn">Unpriced</span>'
      craftShortStatus = 'Unpriced'
      craftStatusTone = 'is-warn'
    } else if (goal) {
      const conv = convertBudgetCurrency(craftTotals.total, craft.currency, goal.budgetCurrency, goal.league || craft.league, view.market)
      if (!conv) {
        craftBudgetPill = '<span class="pill is-warn">Conversion unavailable</span>'
        craftShortStatus = 'Rate unknown'
        craftStatusTone = 'is-warn'
      } else if (craftTotals.incomplete) {
        if (conv.amount > goal.budgetAmount) {
          craftBudgetPill = '<span class="pill is-danger">Already over budget (partial)</span>'
          craftShortStatus = 'Over · ' + craftTotals.incomplete + ' unpriced'
          craftStatusTone = 'is-danger'
        } else {
          craftBudgetPill = '<span class="pill is-warn">Partial estimate · ' + craftTotals.incomplete + ' unpriced</span>'
          craftShortStatus = 'Partial · ' + craftTotals.incomplete + ' unpriced'
          craftStatusTone = 'is-warn'
        }
      } else if (conv.amount <= goal.budgetAmount + 1e-6) {
        craftBudgetPill = '<span class="pill is-good">✓ Within ' + e(amount(goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) + ' budget</span>'
        craftShortStatus = 'Within budget'
        craftStatusTone = 'is-good'
      } else {
        craftBudgetPill = '<span class="pill is-danger">▲ Over budget by ' + e(amount(conv.amount - goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) + '</span>'
        craftShortStatus = 'Over budget'
        craftStatusTone = 'is-danger'
      }
    } else if (craftTotals.incomplete) {
      craftBudgetPill = '<span class="pill is-warn">Partial · ' + craftTotals.incomplete + ' unpriced</span>'
      craftShortStatus = 'Partial · ' + craftTotals.incomplete + ' unpriced'
      craftStatusTone = 'is-warn'
    } else {
      craftShortStatus = 'Estimated'
      craftStatusTone = 'is-accent'
    }
  }

  // Pre-evaluate candidate rows for both the compact summary and detailed cards.
  const evaluated = candidates.map(cand => {
    const parsed = safeItem(cand.raw)
    const hit = parsed && ctx.slot && ctx.revision
      ? matchingCachedResult({
          itemRaw: cand.raw,
          buildId: ctx.buildId,
          source: ctx.sourceUsed,
          slot: ctx.slot,
          revision: ctx.revision,
          loadout: ctx.loadout || undefined,
        })
      : undefined
    const summary = hit && parsed ? summarizeBuildGearImpact(hit.report, parsed) : undefined
    const fit = evaluateBudgetFit(cand.askingPrice, goal, view.market)
    const itemChecks = parsed && goal?.requirements.length ? evaluateGoalRequirements(parsed, goal) : []
    const buildChecks = goal?.buildTargets?.length ? evaluateBuildTargets(hit?.report, goal) : []
    return { cand, parsed, hit, summary, fit, itemChecks, buildChecks }
  })

  // Compact at-a-glance summary of priced purchase options and linked craft estimate (shown BEFORE detailed cards).
  const pricedRows = evaluated.filter(row => Boolean(row.cand.askingPrice))
  const unpricedCount = evaluated.length - pricedRows.length
  const summaryLines: string[] = []

  for (const row of pricedRows) {
    const p = row.cand.askingPrice!
    const shortPrice = 'Recorded ' + amount(p.amount) + ' ' + currencyAbbr(p.currency)
    const fitTone = row.fit.status === 'within' ? 'is-good' : row.fit.status === 'over' ? 'is-danger' : row.fit.status === 'unknown' ? 'is-warn' : 'is-muted'
    const fitShort = !goal
      ? 'Recorded ask'
      : row.fit.status === 'within'
        ? 'Within budget'
        : row.fit.status === 'over'
          ? 'Over by ' + amount(row.fit.overBy ?? 0) + ' ' + currencyAbbr(goal.budgetCurrency)
          : 'Rate unknown'

    const missedBuild = row.buildChecks.filter(b => b.status === 'missed')
    const unknownBuild = row.buildChecks.filter(b => b.status === 'unknown')
    let verdictShort = !row.summary
      ? 'Calculating…'
      : row.summary.equipStatus === 'blocked'
        ? 'Cannot equip'
        : missedBuild.length
          ? 'Misses ' + missedBuild.map(b => b.shortLabel).join(', ')
          : unknownBuild.length
            ? unknownBuild.length + ' target unknown'
            : 'Can equip'
    if (row.summary && row.summary.equipStatus !== 'blocked' && !missedBuild.length && !unknownBuild.length) {
      const ehp = row.summary.metrics.find(m => m.key === 'TotalEHP')
      if (ehp?.available && ehp.percent && Math.abs(ehp.percent) >= 0.1) {
        verdictShort = (ehp.percent > 0 ? '+' : '') + ehp.percent.toFixed(1) + '% EHP'
      }
    }

    summaryLines.push(
      '<div class="wb-dec-summary-row">' +
        '<span class="wb-dec-sum-kind">Buy</span>' +
        '<strong class="wb-dec-sum-name">' + e(row.cand.name) + '</strong>' +
        '<span class="pill ' + fitTone + '">' + priceHtml(shortPrice) + '</span>' +
        '<span class="wb-dec-sum-note">' + priceHtml(fitShort) + ' · ' + e(verdictShort) + '</span>' +
      '</div>',
    )
  }

  if (craft && craftTotals) {
    summaryLines.push(
      '<div class="wb-dec-summary-row is-craft">' +
        '<span class="wb-dec-sum-kind">Craft</span>' +
        '<strong class="wb-dec-sum-name">' + e(craft.name) + '</strong>' +
        '<span class="pill ' + craftStatusTone + '">' + e(craftCostText) + '</span>' +
        '<span class="wb-dec-sum-note">' + e(craftShortStatus) + '</span>' +
      '</div>',
    )
  }

  const compactSummaryHtml = summaryLines.length
    ? '<div class="wb-dec-overview" aria-label="Cost and option summary">' +
        '<div class="wb-dec-overview-head">' +
          '<span class="eyebrow">At a glance</span>' +
          '<span class="fine">' +
            (goal ? 'Goal budget: ' + e(amount(goal.budgetAmount) + ' ' + shortCurrencyName(goal.budgetCurrency)) : 'No goal budget set') +
            (unpricedCount > 0 ? ' · ' + unpricedCount + ' unpriced ' + (unpricedCount === 1 ? 'candidate' : 'candidates') : '') +
          '</span>' +
        '</div>' +
        '<div class="wb-dec-summary-list">' + summaryLines.join('') + '</div>' +
      '</div>'
    : ''

  const candidateCards = evaluated.length
    ? evaluated.map(({ cand, summary, fit, itemChecks, buildChecks }) => {
        const isCurrent = activeItemRaw.trim() !== '' && normalizeItemRaw(cand.raw) === normalizeItemRaw(activeItemRaw)

        let priceLabel = 'Unpriced'
        let priceTone = 'is-muted'
        if (cand.askingPrice) {
          priceLabel = 'Recorded · ' + amount(cand.askingPrice.amount) + ' ' + shortCurrencyName(cand.askingPrice.currency)
          if (goal) {
            if (fit.status === 'within') {
              priceLabel += ' · Within budget'
              priceTone = 'is-good'
            } else if (fit.status === 'over') {
              priceLabel += ' · Over by ' + amount(fit.overBy ?? 0) + ' ' + shortCurrencyName(goal.budgetCurrency)
              priceTone = 'is-danger'
            } else {
              priceLabel += ' · Rate unknown'
              priceTone = 'is-warn'
            }
          } else {
            priceTone = 'is-accent'
          }
        }

        const equipPill = !summary
          ? '<span class="pill is-muted">' + (workbenchBuild.busy ? 'Calculating PoB2…' : 'Not yet calculated') + '</span>'
          : summary.equipStatus === 'blocked'
            ? '<span class="pill is-danger">Cannot equip</span>'
            : '<span class="pill is-good">✓ Can equip</span>'

        const originPill = cand.savedToGoal
          ? '<span class="pill is-info" title="Saved to this upgrade goal (persists across restarts)">Saved to goal</span>'
          : '<span class="pill is-muted" title="Temporary session shortlist only">Session only</span>'

        const statBits = summary
          ? summary.metrics
              .filter(m => m.available && (m.kind === 'vital' || Math.abs(m.delta ?? 0) > 1e-6))
              .slice(0, 6)
              .map(m => {
                const changed = m.delta !== undefined && Math.abs(m.delta) > 1e-6
                const tone = !changed ? '' : m.better ? 'positive' : 'negative'
                const deltaStr = !changed
                  ? '='
                  : m.percentagePoints
                    ? signedFmt(m.delta!) + percentagePointLabel(m.delta!)
                    : (m.percent !== undefined && m.unit !== '%' && Math.abs(m.percent) >= 0.05
                        ? (m.percent > 0 ? '+' : '') + m.percent.toFixed(1) + '%'
                        : signedFmt(m.delta!) + m.unit)
                return '<div class="wb-dec-stat"><span>' + e(m.label) + '</span><b class="' + tone + '">' + e(deltaStr) + '</b></div>'
              }).join('')
          : ''

        const itemFilterBits = itemChecks.length
          ? '<div class="wb-dec-check-group"><span class="wb-dec-check-label">Item filters (trade)</span><div class="pill-row wb-dec-reqs">' +
              itemChecks.map(r => {
                const cls = r.met ? 'is-good' : r.uncertain ? 'is-warn' : 'is-danger'
                const sym = r.met ? '✓ ' : r.uncertain ? '? ' : '✕ '
                return '<span class="pill ' + cls + '" title="Item stat vs trade search filter">' + sym +
                  e(r.shortLabel + ' +' + r.actual + r.unit + ' / +' + r.target + r.unit) + '</span>'
              }).join('') +
            '</div></div>'
          : ''

        const buildTargetBits = buildChecks.length
          ? '<div class="wb-dec-check-group"><span class="wb-dec-check-label">Build targets (after equip)</span><div class="pill-row wb-dec-reqs">' +
              buildChecks.map(r => {
                if (r.status === 'unknown') {
                  return '<span class="pill is-muted" title="' + e(r.reason ?? 'Stat unavailable') + '">? ' +
                    e(r.shortLabel + ' unknown / ' + r.target + r.unit) + '</span>'
                }
                const cls = r.status === 'met' ? 'is-good' : 'is-danger'
                const sym = r.status === 'met' ? '✓ ' : '✕ '
                return '<span class="pill ' + cls + '" title="Final PoB2 character stat after equipping">' + sym +
                  e(r.shortLabel + ' ' + r.actual + r.unit + ' / ' + r.target + r.unit) + '</span>'
              }).join('') +
            '</div></div>'
          : ''

        const recordedMeta = cand.askingPrice
          ? '<p class="wb-dec-price-meta">' + e(formatRecordedPriceMeta(cand.askingPrice)) + ' · manual entry, not a live offer</p>'
          : ''

        const saveBtn = goal
          ? (cand.savedToGoal
              ? '<button type="button" class="button" data-action="wb-goal-unsave-candidate:' + e(cand.id) + '">' + icon('close', 13) + 'Remove from goal</button>'
              : '<button type="button" class="button" data-action="wb-goal-save-candidate:' + e(cand.id) + '">' + icon('pin', 13) + 'Save to goal</button>')
          : ''

        return '<article class="wb-dec-card' + (isCurrent ? ' is-current' : '') + '">' +
          '<div class="wb-dec-head">' +
            '<div class="wb-dec-ident">' +
              gearVisual({ type: cand.itemClass, base: cand.base ?? cand.name, name: cand.name, rarity: cand.rarity, corrupted: false }, ctx.slot, 'sm') +
              '<div><strong class="pob-rarity-' + e(cand.rarity.toLowerCase()) + '">' + e(cand.name) + '</strong>' +
                '<small>' + e(cand.base && cand.base !== cand.name ? cand.base : cand.itemClass) + '</small></div>' +
            '</div>' +
            '<div class="wb-dec-badges"><span class="pill ' + priceTone + '">' + e(priceLabel) + '</span>' + equipPill + originPill + '</div>' +
          '</div>' +
          recordedMeta +
          (summary?.equipStatus === 'blocked' ? '<p class="wb-dec-warn">' + e(summary.detail) + '</p>' : '') +
          itemFilterBits +
          buildTargetBits +
          (statBits ? '<div class="wb-dec-stats">' + statBits + '</div>' : '') +
          '<div class="wb-dec-actions">' +
            '<button type="button" class="button primary" data-action="wb-apply-candidate:' + e(cand.id) + '">' + icon('check', 13) + 'Try in Planner draft</button>' +
            '<button type="button" class="button" data-action="wb-candidate-inspect:' + e(cand.id) + '">' + icon('search', 13) + 'Inspect</button>' +
            '<button type="button" class="button" data-action="wb-plan-craft:' + e(cand.id) + '">' + icon('flask', 13) + 'Plan craft</button>' +
            saveBtn +
          '</div>' +
        '</article>'
      }).join('')
    : '<p class="muted">Paste candidates in Build Planner → Gear → Paste / Compare to compare asking prices and PoB2 impact side by side, or save favorites directly to this goal.</p>'

  // Linked Craft option card
  let craftHtml = ''
  if (craft && craftTotals) {
    const baseLine = craft.baseCost
      ? (craftTotals.baseMissingConversion
          ? amount(craft.baseCost.amount) + ' ' + shortCurrencyName(craft.baseCost.currency) + ' (conversion unavailable)'
          : amount(craftTotals.baseKnown) + ' ' + shortCurrencyName(craft.currency))
      : 'Not set'

    craftHtml = '<article class="wb-dec-card is-craft">' +
      '<div class="wb-dec-head">' +
        '<div><span class="eyebrow">Linked craft plan</span><strong>' + e(craft.name) + '</strong>' +
          '<small>' + e([craft.link?.itemBase ? 'Base: ' + craft.link.itemBase : '', craft.link?.itemLevel ? 'iLvl ' + craft.link.itemLevel : '', craft.league || 'Manual pricing'].filter(Boolean).join(' · ')) + '</small></div>' +
        '<div class="wb-dec-badges"><span class="pill is-accent">' + e(craftCostText) + '</span>' + craftBudgetPill + '</div>' +
      '</div>' +
      (craft.link?.targetMods?.length
        ? '<div class="pill-row wb-dec-reqs">' + craft.link.targetMods.map(m => '<span class="pill is-muted">' + e(m) + '</span>').join('') + '</div>'
        : '') +
      '<div class="wb-dec-stats">' +
        '<div class="wb-dec-stat"><span>Starting base</span><b>' + e(baseLine) + '</b></div>' +
        '<div class="wb-dec-stat"><span>Materials / try</span><b>' + e(craftTotals.perAttempt > 0 ? (craftTotals.unpricedMaterials.length ? '≥ ' : '') + amount(craftTotals.perAttempt) + ' ' + shortCurrencyName(craft.currency) : '—') + '</b></div>' +
        '<div class="wb-dec-stat"><span>Attempts</span><b>' + e(craft.attempts + (craft.hitChance ? ' · ' + craft.hitChance + '% hit' : '')) + '</b></div>' +
        '<div class="wb-dec-stat"><span>Estimated total</span><b>' + e(craftCostText) + '</b></div>' +
      '</div>' +
      (craftTotals.unpricedMaterials.length || craftTotals.baseMissingConversion
        ? '<p class="wb-dec-warn">Still unpriced: ' + e([
            ...(craftTotals.baseMissingConversion ? ['Starting base conversion'] : []),
            ...craftTotals.unpricedMaterials,
          ].join(', ')) + ' — true craft cost will be higher.</p>'
        : '') +
      '<p class="fine">Assumes 1× starting base + ' + e(craft.attempts) + (craft.attempts === 1 ? ' attempt' : ' attempts') + ' of your listed materials. Outcome is probabilistic, not guaranteed.</p>' +
      '<div class="wb-dec-actions">' +
        '<button type="button" class="button primary" data-action="wb-open-linked-craft:' + e(craft.id) + '">' + icon('flask', 13) + 'Edit craft budget</button>' +
      '</div>' +
    '</article>'
  } else {
    craftHtml = '<article class="wb-dec-card is-craft is-empty">' +
      '<div class="wb-dec-head"><div><span class="eyebrow">Craft option</span><strong>No linked craft budget yet</strong>' +
        '<small>Carry over the item base, iLvl, target modifiers, and upgrade goal into Lumina Craft to compare crafting vs buying.</small></div></div>' +
      '<div class="wb-dec-actions">' +
        '<button type="button" class="button accent" data-action="wb-plan-craft">' + icon('flask', 15) + 'Plan linked craft budget</button>' +
      '</div></article>'
  }

  const savedCount = evaluated.filter(r => r.cand.savedToGoal).length
  const tempCount = evaluated.filter(r => !r.cand.savedToGoal).length
  const candCountLabel = [
    savedCount ? savedCount + ' saved' : '',
    tempCount ? tempCount + ' session' : '',
  ].filter(Boolean).join(' · ') || '0 candidates'

  const engineLabel = ctx.baseReport?.engine ? 'PoB2 ' + ctx.baseReport.engine : 'PoB2'
  const catalogPatch = intel.catalogInfo?.patch ?? currencyPatch
  return '<section class="panel wb-build-panel wb-decision-panel" id="wb-buy-craft-panel">' +
    header +
    compactSummaryHtml +
    '<div class="wb-dec-section-head"><h3>Purchase candidates <small>(' + e(candCountLabel) + ')</small></h3>' +
      (goal ? '<button type="button" class="text-button" data-action="wb-goal-trade">Open trade search</button>' : '') +
    '</div>' +
    '<div class="wb-dec-list">' + candidateCards + '</div>' +
    '<div class="wb-dec-section-head mt"><h3>Craft option</h3></div>' +
    craftHtml +
    '<p class="fine mt">Read-only ' + e(engineLabel) + ' comparison against ' + e(ctx.buildName + ' (' + (ctx.sourceUsed === 'draft' ? 'Current draft' : 'Last save') + ')') +
      ' · Catalog PoE2 ' + e(catalogPatch) + '. Comparing costs and previewing candidates leaves your build untouched.</p>' +
  '</section>'
}
