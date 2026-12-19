import { getPobSwapRows } from './pob-swap-results'
import { renderPobSwapSnapshot } from './pob-swap-view'
import { canHandOffPobItem } from './pob-price-handoff'
import { POB_BASE_COMPARISON, comparisonProblem, isComparableGear, itemDifference, type Item } from './items'
import { editedBaseline, preferredBaseline, state, view } from './state'
import { baselineKey, baselineLabel, baselineSlots, matchingBaselines } from './gear'
import { checkUpgrade, guardrailStats, type Guardrails } from './upgrade'
import { e, action, icon, empty, panelTitle, safeItem } from './ui'
import { itemIntelligence } from './intelligence-view'
import { itemCard, mapRiskDetails } from './item-card'
import { recentItems, type RecentItem } from './inspection-history'
import { isMapItem } from './map-risk'
import { currencyLabel } from './currency-view'
import { desktop } from './native'
import { intel, preferences } from './intelligence'
import {
  baseScopeKey,
  matchingCachedResult,
  normalizeItemRaw,
  percentagePointLabel,
  resolveWorkbenchSlot,
  SHORTLIST_LIMIT,
  shortlistBadge,
  workbenchBuild,
} from './workbench-build'
import {
  formatBudgetBadge,
  resolveWorkbenchDecisionContext,
  type WorkbenchDecisionContext,
} from './workbench-decision'
import { findSavedCandidate } from './upgrade-goal'
import { gearVisual, gemVisual } from './planner/gear-art'
import type { PriceCheckViewModel } from './price-check-view'

export function recentItemRow(item: RecentItem, index: number) {
  const isCurrency = /currency|stackable|omen|catalyst|essence|fragment|rune|soul core/i.test(item.itemClass)
  const isGem = /\bgem\b/i.test(item.itemClass)
  const visual = isCurrency
    ? ''
    : isGem
      ? gemVisual(item.name, /support/i.test(item.itemClass) || /support/i.test(item.name), 'sm')
      : gearVisual({ type: item.itemClass, base: item.base ?? item.name, name: item.name, rarity: 'Rare' }, '', 'sm')
  return '<button type="button" class="result-row" data-action="recent-item:' + index + '">' + (visual || icon('clock', 15)) +
    '<span><b>' + currencyLabel(item.name, isCurrency) + '</b><small>' + e(item.itemClass) + (item.base && item.base !== item.name ? ' · ' + currencyLabel(item.base) : '') + '</small></span>' + icon('chevron', 14) + '</button>'
}

export function shortlistStrip(activeItem: Item | undefined, ctx: WorkbenchDecisionContext) {
  const list = workbenchBuild.shortlist
  if (!list.length) return ''
  const activeNorm = activeItem ? normalizeItemRaw(activeItem.raw) : ''
  const selectedBuild = preferences.characters.find(row => row.id === preferences.character)
  const baseSnap = selectedBuild ? workbenchBuild.bases.get(baseScopeKey(selectedBuild.id, workbenchBuild.source)) : undefined

  const cards = list.map((cand, idx) => {
    const isActive = normalizeItemRaw(cand.raw) === activeNorm
    const parsed = safeItem(cand.raw)
    let badgeHtml = '<span class="pill is-muted">' + e(cand.itemClass) + '</span>'
    if (selectedBuild && baseSnap && parsed) {
      const slot = resolveWorkbenchSlot(parsed, baseSnap.report.slots, selectedBuild.id, intel.comparisonSlot)
      const hit = slot
        ? matchingCachedResult({
            itemRaw: cand.raw,
            buildId: selectedBuild.id,
            source: baseSnap.sourceUsed,
            slot,
            revision: baseSnap.revision,
            loadout: baseSnap.report.loadout,
          })
        : undefined
      const badge = shortlistBadge(hit, parsed)
      badgeHtml = '<span class="pill ' + badge.tone + '">' + e(badge.text) + '</span>'
    }
    const savedMatch = findSavedCandidate(ctx.goal, cand.raw)
    const priceBadge = formatBudgetBadge({ askingPrice: cand.askingPrice ?? savedMatch?.askingPrice }, ctx.goal)
    const rarityCls = cand.rarity.toLowerCase()
    return '<div class="wb-shortlist-item rarity-' + e(rarityCls) + (isActive ? ' is-active' : '') + '">' +
      '<button type="button" class="wb-shortlist-pick" data-action="wb-shortlist-pick:' + e(cand.id) + '" aria-pressed="' + isActive + '">' +
        '<span class="wb-shortlist-num">' + (idx + 1) + '</span>' +
        gearVisual({ type: cand.itemClass, base: cand.base ?? cand.name, name: cand.name, rarity: cand.rarity, corrupted: false }, '', 'sm') +
        '<span class="wb-shortlist-copy"><strong>' + e(cand.name) + '</strong>' +
          '<small>' + e(cand.base && cand.base !== cand.name ? cand.base : cand.itemClass) + '</small></span>' +
        '<span class="wb-shortlist-pills">' + priceBadge + badgeHtml + '</span>' +
      '</button>' +
      '<button type="button" class="wb-shortlist-del" data-action="wb-shortlist-remove:' + e(cand.id) + '" aria-label="Remove ' + e(cand.name) + ' from shortlist" title="Remove from shortlist">' + icon('close', 12) + '</button>' +
    '</div>'
  }).join('')

  return '<section class="wb-shortlist" aria-label="Session candidate shortlist">' +
    '<div class="wb-shortlist-head"><span class="eyebrow">Shortlist · ' + list.length + '/' + SHORTLIST_LIMIT + '</span>' +
      (list.length > 1 ? '<button type="button" class="text-button wb-shortlist-clear" data-action="wb-shortlist-clear">Clear</button>' : '') +
    '</div>' +
    '<div class="wb-shortlist-grid">' + cards + '</div></section>'
}

function recentList() {
  const recent = recentItems()
  if (!recent.length) return ''
  return '<details class="recent-items" id="recent-items"' + (view.recentOpen ? ' open' : '') + '><summary>Recent inspections · ' + recent.length +
    '</summary><div class="recent-list">' + recent.map(recentItemRow).join('') + '</div></details>'
}

function manualBaselineDrawerHtml(item: Item | undefined) {
  const comparable = Boolean(item && isComparableGear(item))
  const matching = preferredBaseline(state, item)
  const managed = editedBaseline(item)
  const destinationSlot = view.baselineSlot ?? managed?.slot ?? 1
  const current = matching && safeItem(matching.text)
  const choices = comparable && item ? matchingBaselines(state.gear, item) : []
  const problem = item && current ? comparisonProblem(item, current) : undefined
  const results = item && current ? itemDifference(item, current).filter(row => row.delta !== 0) : []
  const baselineEditorOpen = Boolean(
    view.baselineError ||
    view.baselineDraft !== undefined ||
    view.gearEditor === '' ||
    view.thresholdsOpen ||
    (!preferences.characters.length && Boolean(current)),
  )

  const editorBody =
    '<div class="gear-fields mt">' +
      '<div><label class="field" for="gear-editor">Equipped baseline</label><select id="gear-editor"><option value="match">Match inspected item</option>' +
      '<option value=""' + (view.gearEditor === '' ? ' selected' : '') + '>New baseline</option>' +
      state.gear.map(entry => '<option value="' + e(baselineKey(entry)) + '"' + (baselineKey(entry) === view.gearEditor ? ' selected' : '') + '>' + e(entry.itemClass + ' · ' + baselineLabel(entry)) + '</option>').join('') + '</select></div>' +
      '<div><label class="field" for="baseline-slot">Slot</label><select id="baseline-slot" aria-describedby="baseline-hint">' + baselineSlots.map(slot =>
        '<option value="' + slot + '"' + (slot === destinationSlot ? ' selected' : '') + '>Slot ' + slot + '</option>').join('') + '</select></div>' +
    '</div>' +
    '<label class="field" for="baseline-input">Equipped item text</label>' +
    '<textarea id="baseline-input" rows="4" maxlength="65536" placeholder="Copy your currently equipped item and paste it here.">' + e(view.baselineDraft ?? managed?.text) + '</textarea>' +
    '<div class="actions controls">' + action('Save baseline', 'baseline', 'check', true) +
    (managed ? action('Copy baseline', 'copy-baseline', 'copy') + action('Remove', 'clear-baseline', 'close') : '') + '</div>' +
    (view.baselineError ? '<p class="error" role="alert">' + e(view.baselineError) + '</p>' : '') +
    '<p class="fine" id="baseline-hint">Saved baselines work without a PoB2 build and power the in-game overlay.</p>'

  const diffBody = item && comparable && current && matching
    ? '<p class="muted comparison-caption">' + e(baselineLabel(matching)) + '<span aria-hidden="true"> → </span><span class="sr-only"> compared to </span>' + e(item.name) + '</p>' +
      (choices.length > 1 ? '<label class="field" for="comparison-baseline">Compare against</label><select id="comparison-baseline">' + choices.map(entry =>
        '<option value="' + entry.slot + '"' + (entry === matching ? ' selected' : '') + '>' + e(baselineLabel(entry)) + '</option>').join('') + '</select>' : '') +
      (problem ? '<p class="callout">' + e(problem) + '</p>' : comparisonVerdict(item, current, results, matching.thresholds)) +
      (results.length ? '<div class="planner-swap-scroll"><table class="planner-swap-table"><thead><tr>' +
        '<th scope="col">Stat</th><th scope="col" class="num">Equipped</th><th scope="col" class="num">Candidate</th><th scope="col" class="num">Change</th>' +
        '</tr></thead><tbody>' + results.map(row => {
        const isResist = row.key.endsWith('Resistance')
        const deltaVal = Number(row.delta.toFixed(2))
        const absDelta = Number(Math.abs(deltaVal).toFixed(2)).toLocaleString()
        const beforeStr = Number(row.before.toFixed(2)).toLocaleString() + row.unit
        const afterStr = Number(row.after.toFixed(2)).toLocaleString() + row.unit
        const fullUnit = isResist ? percentagePointLabel(deltaVal) : row.unit
        const positive = row.delta > 0
        const sign = positive ? '+' : '−'
        const unitHtml = isResist
          ? '<span aria-hidden="true"> pp</span><span class="sr-only">' + e(fullUnit) + '</span>'
          : e(row.unit)
        return '<tr class="' + (positive ? 'is-up' : 'is-down') + '"><th scope="row">' + e(row.key) + '</th>' +
          '<td class="num">' + e(beforeStr) + '</td>' +
          '<td class="num">' + e(afterStr) + '</td>' +
          '<td class="num"><b class="' + (positive ? 'positive' : 'negative') + '" title="' + e(sign + absDelta + fullUnit) + '">' +
          '<span aria-hidden="true">' + (positive ? '▲ ' : '▼ ') + '</span>' + e(sign + absDelta) + unitHtml +
          '<span class="sr-only">, ' + (positive ? 'gain' : 'loss') + '</span></b></td></tr>'
      }).join('') + '</tbody></table></div>' : problem ? '' : '<p>No differences in comparable visible stats.</p>') +
      (problem ? '' : requirementIncreaseNotice(item, current) + upgradeCheck(item, current, matching.thresholds))
    : ''

  return '<details class="panel mt wb-baseline-drawer" data-details-key="exchange-baselines"' + (baselineEditorOpen ? ' open' : '') + '>' +
    '<summary>Manual overlay baselines &amp; guardrails' + (matching ? ' · ' + e(baselineLabel(matching)) : '') + '</summary>' +
    diffBody + editorBody + '</details>'
}

export function itemPriceCheckTab(priceCheck?: PriceCheckViewModel) {
  const item = safeItem(state.inspected)
  const pobBase = Boolean(item?.flags.includes(POB_BASE_COMPARISON))
  const comparable = Boolean(item && isComparableGear(item) && !pobBase)
  const mapItem = Boolean(item && isMapItem(item))
  const compactMode = Boolean(item && !view.itemError && !view.workbenchPasteOpen)

  const inputBar = compactMode
    ? '<section class="panel wb-input-panel is-compressed" aria-label="Quick paste item">' +
        '<div class="wb-compressed-row">' +
          '<label class="sr-only" for="item-input">Paste copied item</label>' +
          '<textarea id="item-input" rows="1" maxlength="65536" aria-describedby="inspect-hint" placeholder="Paste copied PoE2 item (Ctrl+V) to price check or inspect…">' + e(view.itemDraft) + '</textarea>' +
          '<span class="sr-only" id="inspect-hint">' + (state.inspectOnPaste ? 'Auto-inspects on paste · ' : '') + 'Ctrl+Enter to inspect</span>' +
          '<div class="wb-paste-actions">' +
            action('Inspect', 'inspect', 'search', true) +
            (comparable ? action('Baseline', 'baseline-item', 'pin') : '') +
            '<button type="button" class="button" data-action="wb-paste-expand" title="Expand paste editor and recent inspections">' + icon('edit', 14) + 'Edit</button>' +
            action('Clear', 'clear-item', 'close') +
          '</div>' +
        '</div>' +
      '</section>'
    : '<section class="panel wb-input-panel">' +
        '<div class="wb-input-top">' +
          '<div class="wb-paste-col">' +
            '<div class="wb-bar-head"><label class="field" for="item-input">Paste copied item</label>' +
            '<span class="fine" id="inspect-hint">' + (state.inspectOnPaste ? 'Auto-inspects on paste · ' : '') + '<kbd>Ctrl Enter</kbd>' +
              (item ? ' <button type="button" class="text-button" data-action="wb-paste-collapse">Collapse</button>' : '') + '</span></div>' +
            '<div class="wb-paste-row">' +
              '<textarea id="item-input" rows="' + (item ? '3' : '4') + '" maxlength="65536" aria-describedby="inspect-hint" placeholder="Hover an item in PoE2, press Ctrl+C, and paste here…">' + e(view.itemDraft) + '</textarea>' +
              '<div class="wb-paste-actions">' +
                action('Inspect', 'inspect', 'search', !item) +
                (comparable ? action('Use as baseline', 'baseline-item', 'pin') : '') +
                (view.itemDraft.trim() || state.inspected ? action('Clear', 'clear-item', 'close') : '') +
              '</div>' +
            '</div>' +
            (view.itemError ? '<p class="error" role="alert">' + e(view.itemError) + '</p>' : '') +
            recentList() +
          '</div>' +
        '</div></section>'

  if (!item) {
    return inputBar +
      (workbenchBuild.shortlist.length ? '<div class="mt">' + shortlistStrip(undefined, resolveWorkbenchDecisionContext(undefined)) + '</div>' : '') +
      '<section class="panel mt wb-empty-hero">' +
        '<div class="wb-empty-inner">' +
          '<span class="tile-icon crest">' + icon('search', 20) + '</span>' +
          '<div>' +
            '<span class="eyebrow">Standalone Item Price Check</span>' +
            '<h2>Paste any Path of Exile 2 item</h2>' +
            '<p class="muted">Hover gear, currency, tablets, or gems in PoE2, press <kbd>Ctrl+C</kbd>, and paste above for live Trade price checking and local catalog info — no build setup needed.</p>' +
            '<div class="actions controls">' +
              action('Try sample boots (sample data)', 'sample', 'flask', true) +
              (desktop ? '<button type="button" class="button" data-nav="builds">' + icon('build', 15) + 'Open Build Planner</button>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      (state.gear.length || view.baselineDraft !== undefined ? manualBaselineDrawerHtml(undefined) : '')
  }

  const swap = getPobSwapRows(item.raw)
  const rightBody =
    (swap ? renderPobSwapSnapshot(swap) : '') +
    (mapItem ? '<section class="panel mb">' + panelTitle('shield', 'Map risk check') + mapRiskDetails(item.modifiers, state.ignoredMapRisks) + '</section>' : '') +
    (desktop
      ? itemIntelligence(item, 'market', priceCheck)
      : '<section class="panel">' + empty('market', 'Live Trade & Catalog', 'Run live Trade price checks and ExileData lookups inside the Windows desktop app.') + '</section>') +
    (comparable ? manualBaselineDrawerHtml(item) : '')

  const buildCta = desktop && canHandOffPobItem(item)
    ? '<button type="button" class="button" data-action="wb-preview-in-pob" title="Open a read-only item preview in the current build">' +
      icon('compare', 15) + 'Preview in PoB2</button>' +
      '<button type="button" class="button" data-action="wb-copy-to-pob" title="Copy this item, then paste it into Items in the embedded editor">' +
      icon('build', 15) + 'Copy to PoB2</button>'
    : desktop ? '<button type="button" class="button" data-nav="builds">' + icon('build', 15) + 'Build Planner</button>' : ''


  return inputBar +
    (workbenchBuild.shortlist.length ? '<div class="mt">' + shortlistStrip(item, resolveWorkbenchDecisionContext(item)) + '</div>' : '') +
    '<div class="two-cols mt wb-workspace">' +
      '<section class="wb-card-col">' +
        (pobBase ? '<p class="fine" role="status"><strong>PoB2 base comparison only.</strong> No item rolls or equipment stats were imported. Copy the real item from the game for an exact price check.</p>' : '') +
        itemCard(item, false, true) +
        '<div class="wb-card-actions">' +
          (priceCheck?.desktop ? '<button type="button" class="button primary" data-action="' + (priceCheck.result ? 'wb-pc-refresh' : 'wb-pc-run') + '"' + (priceCheck.loading || priceCheck.loadingMore ? ' disabled' : '') + '>' + icon('search', 15) + (priceCheck.loading ? 'Checking…' : 'Price Check') + '</button>' : '') +
          '<button type="button" class="button accent" data-action="trade">' + icon('external', 15) + 'Search on Trade</button>' +
          (comparable && !item.flags.includes('Unidentified') ? action('Compare drops', 'compare-drops', 'compare') : '') +
          action('Copy criteria', 'criteria', 'copy') +
          action('Database', 'database-find:' + encodeURIComponent(item.rarity === 'Unique' ? item.name : item.base || item.name), 'search') +
          buildCta +
        '</div>' +
      '</section>' +
      '<section class="wb-detail-col">' + rightBody + '</section>' +
    '</div>'
}

function requirementRaises(item: Item, baseline: Item) {
  const keys = ['Level', 'Strength', 'Dexterity', 'Intelligence'] as const
  return keys.flatMap(key => {
    const next = item.requirements[key] ?? 0
    const prev = baseline.requirements[key] ?? 0
    return next > prev ? [key + ' ' + (prev ? prev + ' → ' : '') + next] : []
  })
}

function summarizeDeltas(rows: ReturnType<typeof itemDifference>) {
  const shown = rows.slice(0, 3).map(row => {
    const val = Number(row.delta.toFixed(2))
    const unit = row.key.endsWith('Resistance') ? percentagePointLabel(val) : row.unit
    return (row.delta > 0 ? '+' : '') + val + unit + ' ' + row.key
  })
  return rows.length > 3 ? shown.join(', ') + ', and ' + (rows.length - 3) + ' more' : shown.join(', ')
}

function comparisonVerdict(item: Item, baseline: Item, results: ReturnType<typeof itemDifference>, thresholds: Guardrails) {
  const checks = checkUpgrade(item, baseline, thresholds)
  const equipGaps = checks.filter(row => (row.equipGap ?? 0) > 0)
  const thresholdGaps = checks.filter(row => (row.gap ?? 0) > 0)
  const uncertainChecks = checks.filter(row => row.gap === undefined)
  const raises = requirementRaises(item, baseline)
  const gains = results.filter(row => row.delta > 0)
  const losses = results.filter(row => row.delta < 0)

  let tone = ''
  let badge = '● Even'
  let headline = ''
  let detail = ''

  if (equipGaps.length) {
    tone = 'is-danger'
    badge = '■ Blocked'
    headline = 'Cannot equip with current saved attributes'
    detail = 'Short before equipping: ' + equipGaps.map(row => row.key + ' by ' + row.equipGap).join(', ') + '. Checked against visible stats and saved thresholds.'
  } else if (thresholdGaps.length) {
    tone = 'is-danger'
    badge = '▼ Shortfall'
    headline = 'Drops below saved build thresholds'
    detail = 'Falls short on ' + thresholdGaps.map(row => row.key + ' (' + row.gap + (row.key.endsWith('Resistance') ? percentagePointLabel(row.gap ?? 0) : row.unit) + ' short)').join(', ') + '. Checked against visible unconditional stats.'
  } else if (uncertainChecks.length) {
    tone = 'is-warn'
    badge = '◆ Review'
    headline = 'Review uncertain threshold stats'
    detail = 'Conditional or unsupported modifiers affect ' + uncertainChecks.map(row => row.key).join(', ') + '. Verify totals in-game or PoB2.'
  } else if (gains.length && losses.length) {
    tone = 'is-warn'
    badge = '◆ Trade-off'
    headline = 'Mixed trade-off on visible stats'
    detail = 'Gains ' + summarizeDeltas(gains) + '; loses ' + summarizeDeltas(losses) + '.' +
      (raises.length ? ' Higher equip requirements: ' + raises.join(', ') + '.' : '') +
      ' Observed unconditional modifiers only.'
  } else if (losses.length) {
    tone = 'is-danger'
    badge = '▼ Downgrade'
    headline = 'Lower visible stats than baseline'
    detail = 'Loses ' + summarizeDeltas(losses) + '. Review conditional modifiers or run a PoB2 swap before discarding.'
  } else if (raises.length) {
    tone = 'is-warn'
    badge = '◆ Requirements'
    headline = gains.length ? 'Visible upgrade with higher requirements' : 'Higher equip requirements'
    detail = (gains.length ? 'Improves ' + summarizeDeltas(gains) + ', but raises ' : 'Raises ') +
      raises.join(', ') + '. Observed unconditional modifiers only.'
  } else if (gains.length) {
    tone = 'is-good'
    badge = '▲ Upgrade'
    headline = 'Clear upgrade on visible stats'
    detail = 'Improves ' + summarizeDeltas(gains) + ' with no visible losses' +
      (checks.length ? ' and meets saved thresholds' : '') + '. Observed unconditional modifiers only.'
  } else {
    tone = 'is-info'
    badge = '● Even'
    headline = 'Even on comparable visible stats'
    detail = 'No differences in supported unconditional modifiers. Compare conditional lines or test in PoB2.'
  }

  const badgeMatch = /^([▲▼◆●■○]\s*)(.*)$/.exec(badge)
  const badgeHtml = badgeMatch
    ? '<span aria-hidden="true">' + e(badgeMatch[1]) + '</span>' + e(badgeMatch[2])
    : e(badge)
  return '<div class="verdict-banner' + (tone ? ' ' + tone : '') + '" role="status"><div><div class="verdict-head"><span class="verdict-tag ' + tone + '">' + badgeHtml + '</span><strong>' + e(headline) + '</strong></div><p>' + e(detail) + '</p></div></div>'
}

function requirementIncreaseNotice(item: Item, baseline: Item) {
  const raises = requirementRaises(item, baseline)
  return raises.length ? '<p class="callout">Higher equip requirements than baseline: ' + e(raises.join(' · ')) + '.</p>' : ''
}

function upgradeCheck(item: Item, baseline: Item, thresholds: Guardrails) {
  const rows = checkUpgrade(item, baseline, thresholds)
  return '<section class="guardrails">' + (rows.length ? '<h3>Upgrade checks</h3><div class="stat-list">' + rows.map(row =>
    '<div><span>' + e(row.key) + '</span><small>' + e(row.from) + row.unit + ' → ' + (row.after === undefined ? 'Unknown' : e(row.after) + row.unit) + '</small><b class="' +
    (row.equipGap ? 'negative">Equip short ' + e(row.equipGap) : row.gap === undefined ? 'muted">Uncertain' : row.gap ? 'negative">Short ' + e(row.gap) + (row.key.endsWith('Resistance') ? percentagePointLabel(row.gap) : row.unit) : 'positive">Meets ' + e(row.target) + row.unit) + '</b></div>').join('') + '</div>' : '') +
    '<details class="mt" id="comparison-thresholds"' + (view.thresholdsOpen ? ' open' : '') + '><summary>Set build thresholds</summary><p class="fine">Enter uncapped or total stats with your baseline item equipped. Lumina applies the visible gear changes and checks equip requirements before counting attributes granted by the new item.</p>' +
    '<form id="guardrail-form"><div class="guardrail-fields"><span>Stat</span><span>Current</span><span>Minimum</span>' + guardrailStats.map(key => {
      const saved = thresholds[key]
      return '<label for="current-' + e(key.replaceAll(' ', '-')) + '">' + e(key) + '</label><input id="current-' + e(key.replaceAll(' ', '-')) + '" name="' + e(key) + '-current" aria-label="Current ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.current) + '"><input name="' + e(key) + '-minimum" aria-label="Minimum ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.minimum) + '" placeholder="' + (key.endsWith('Resistance') ? '75' : '0') + '">'
    }).join('') + '</div><button class="button primary" type="submit">Save thresholds</button></form></details></section>'
}
