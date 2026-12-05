import { comparisonProblem, isComparableGear, itemDifference, type Item } from './items'
import { editedBaseline, preferredBaseline, state, view } from './state'
import { baselineKey, baselineLabel, baselineSlots, matchingBaselines } from './gear'
import { checkUpgrade, guardrailStats, type Guardrails } from './upgrade'
import { e, action, icon, title, empty, panelTitle, safeItem } from './ui'
import { itemIntelligence } from './intelligence-view'
import { itemCard, mapRiskDetails } from './item-card'
import { recentItems, type RecentItem } from './inspection-history'
import { isMapItem } from './map-risk'
import { currencyLabel } from './currency-view'

export function recentItemRow(item: RecentItem, index: number) {
  return '<button type="button" class="result-row" data-action="recent-item:' + index + '">' + icon('clock', 16) +
    '<span><b>' + currencyLabel(item.name) + '</b><small>' + e(item.itemClass) + (item.base && item.base !== item.name ? ' · ' + currencyLabel(item.base) : '') + '</small></span>' + icon('chevron', 15) + '</button>'
}

function recentList() {
  const recent = recentItems()
  if (!recent.length) return ''
  return '<details class="recent-items" id="recent-items"' + (view.recentOpen ? ' open' : '') + '><summary>Recent inspections · ' + recent.length +
    '</summary><div class="recent-list">' + recent.map(recentItemRow).join('') + '</div></details>'
}

export function workbench() {
  const item = safeItem(state.inspected)
  const comparable = item && isComparableGear(item)
  const matching = preferredBaseline(state, item)
  const managed = editedBaseline(item)
  const destinationSlot = view.baselineSlot ?? managed?.slot ?? 1
  const current = matching && safeItem(matching.text)
  const choices = comparable ? matchingBaselines(state.gear, item) : []
  const problem = item && current ? comparisonProblem(item, current) : undefined
  const results = item && current ? itemDifference(item, current).filter(row => row.delta !== 0) : []
  const mapItem = item && isMapItem(item)
  const filterLevel = item?.itemLevel !== undefined && item.itemLevel >= 1 && item.itemLevel <= 100
    ? Math.round(item.itemLevel)
    : 80
  return title('Item Workbench', 'Inspect copied gear and compare it against what you wear.', action('Load example', 'sample', 'flask')) +
    '<div class="two-cols"><section class="panel">' + panelTitle('crosshair', 'Inspect an item') +
    '<label class="field" for="item-input">Copied item text</label><textarea id="item-input" rows="6" maxlength="65536" aria-describedby="inspect-hint" placeholder="In PoE2, hover an item and press Ctrl+C. Paste the item here.">' + e(view.itemDraft) + '</textarea>' +
    '<p class="fine" id="inspect-hint">' + (state.inspectOnPaste ? 'Paste into an empty field or select all to replace and inspect. ' : '') +
    '<kbd>Ctrl Enter</kbd> inspects the current text.</p>' +
    '<div class="actions controls">' + action('Inspect item', 'inspect', 'search', true) + (comparable ? action('Use as baseline', 'baseline-item', 'pin') : '') +
    (view.itemDraft.trim() || state.inspected ? action('Clear', 'clear-item', 'close') : '') + '</div>' +
    (view.itemError ? '<p class="error" role="alert">' + e(view.itemError) + '</p>' : '') + recentList() + '</section>' +
    '<section class="panel">' + panelTitle('shield', 'Equipped gear') +
    '<div class="gear-fields"><div><label class="field" for="gear-editor">Load a baseline</label><select id="gear-editor"><option value="match">Match inspected item</option>' +
    '<option value=""' + (view.gearEditor === '' ? ' selected' : '') + '>New baseline</option>' +
    state.gear.map(entry => '<option value="' + e(baselineKey(entry)) + '"' + (baselineKey(entry) === view.gearEditor ? ' selected' : '') + '>' + e(entry.itemClass + ' · ' + baselineLabel(entry)) + '</option>').join('') + '</select></div>' +
    '<div><label class="field" for="baseline-slot">Save to slot</label><select id="baseline-slot" aria-describedby="baseline-hint">' + baselineSlots.map(slot =>
      '<option value="' + slot + '"' + (slot === destinationSlot ? ' selected' : '') + '>Slot ' + slot + '</option>').join('') + '</select></div></div>' +
    '<label class="field" for="baseline-input">Equipped item text</label><textarea id="baseline-input" rows="6" maxlength="65536" placeholder="Copy your currently equipped item and paste it here.">' + e(view.baselineDraft ?? managed?.text) + '</textarea>' +
    '<div class="actions controls">' + action('Save baseline', 'baseline', 'check', true) +
    (managed ? action('Copy baseline', 'copy-baseline', 'copy') + action('Remove baseline', 'clear-baseline', 'close') : '') + '</div>' +
    (view.baselineError ? '<p class="error" role="alert">' + e(view.baselineError) + '</p>' : '') + '<p class="fine" id="baseline-hint">Save up to four baselines per item class. Choose a different slot for each ring or weapon you want to compare.</p></section></div>' +
    '<div class="' + (!item || comparable || mapItem ? 'two-cols mt' : 'mt') + '"><section>' + (item ? itemCard(item) + '<div class="actions controls">' +
      action('Copy trade criteria', 'criteria', 'copy') + action('Open official trade', 'trade', 'external') +
      action('Look up in Game Database', 'database-find:' + encodeURIComponent(item.rarity === 'Unique' ? item.name : item.base || item.name), 'search') +
      (comparable && item.base ? action('Plan craft', 'craft-for:' + encodeURIComponent(item.base), 'flask') +
        action('Track base in Loot Filter', 'filter-add-base:' + encodeURIComponent(item.base) + ':' + filterLevel, 'crosshair') : '') + '</div>' :
      '<section class="panel">' + empty('sword', 'No item selected', 'Your parsed item and its visible modifiers appear here.') + '</section>') + '</section>' +
    (mapItem && item ? '<section class="panel">' + panelTitle('shield', 'Map risk check') + mapRiskDetails(item.modifiers, state.ignoredMapRisks) + '</section>' :
    (item && !comparable ? '' : '<section class="panel" id="stat-comparison">' + panelTitle('pulse', 'Stat changes') +
    (choices.length > 1 ? '<label class="field" for="comparison-baseline">Compare against</label><select id="comparison-baseline">' + choices.map(entry =>
      '<option value="' + entry.slot + '"' + (entry === matching ? ' selected' : '') + '>' + e(baselineLabel(entry)) + '</option>').join('') + '</select>' : '') +
    (item && current && matching ? '<p class="muted comparison-caption">' + e(baselineLabel(matching) + ' → ' + item.name) + '</p>' +
      (problem ? '<p class="callout">' + e(problem) + '</p>' : comparisonVerdict(item, current, results, matching.thresholds)) +
      (results.length ? '<div class="stat-list">' + results.map(row => '<div><span>' + e(row.key) + '</span><small>' + e(Number(row.before.toFixed(2))) + row.unit + ' → ' + e(Number(row.after.toFixed(2))) + row.unit + '</small><b class="' + (row.delta > 0 ? 'positive' : 'negative') + '">' + (row.delta > 0 ? '+' : '') + e(Number(row.delta.toFixed(2))) + row.unit + '</b></div>').join('') + '</div>' : problem ? '' : '<p>No differences in comparable visible stats.</p>') +
      (problem ? '' : requirementIncreaseNotice(item, current) + '<p class="fine">Shown deltas use supported unconditional modifiers. Conditional effects and full character calculations are excluded.</p>' + upgradeCheck(item, current, matching.thresholds)) :
      empty('market', 'Ready to compare', item ? 'Save a baseline for ' + item.itemClass.toLowerCase() + ' to compare this item.' : 'Inspect an item to see its matching baseline.')) + '</section>')) + '</div>' +
    (item ? itemIntelligence(item) : '')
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
  const shown = rows.slice(0, 3).map(row => (row.delta > 0 ? '+' : '') + Number(row.delta.toFixed(2)) + row.unit + ' ' + row.key)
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
  let headline = ''
  let detail = ''

  if (equipGaps.length) {
    tone = 'is-danger'
    headline = 'Cannot equip with current saved attributes'
    detail = 'Short before equipping: ' + equipGaps.map(row => row.key + ' by ' + row.equipGap).join(', ') + '. Checked against visible stats and saved thresholds.'
  } else if (thresholdGaps.length) {
    tone = 'is-danger'
    headline = 'Drops below saved build thresholds'
    detail = 'Falls short on ' + thresholdGaps.map(row => row.key + ' (' + row.gap + row.unit + ' short)').join(', ') + '. Checked against visible unconditional stats.'
  } else if (uncertainChecks.length) {
    tone = 'is-warn'
    headline = 'Review uncertain threshold stats'
    detail = 'Conditional or unsupported modifiers affect ' + uncertainChecks.map(row => row.key).join(', ') + '. Verify totals in-game or PoB2.'
  } else if (gains.length && losses.length) {
    tone = 'is-warn'
    headline = 'Mixed trade-off on visible stats'
    detail = 'Gains ' + summarizeDeltas(gains) + '; loses ' + summarizeDeltas(losses) + '.' +
      (raises.length ? ' Higher equip requirements: ' + raises.join(', ') + '.' : '') +
      ' Observed unconditional modifiers only.'
  } else if (losses.length) {
    tone = 'is-warn'
    headline = 'Lower visible stats than baseline'
    detail = 'Loses ' + summarizeDeltas(losses) + '. Review conditional modifiers or run a PoB2 swap before discarding.'
  } else if (raises.length) {
    tone = 'is-warn'
    headline = gains.length ? 'Visible upgrade with higher requirements' : 'Higher equip requirements'
    detail = (gains.length ? 'Improves ' + summarizeDeltas(gains) + ', but raises ' : 'Raises ') +
      raises.join(', ') + '. Observed unconditional modifiers only.'
  } else if (gains.length) {
    tone = 'is-good'
    headline = 'Clear upgrade on visible stats'
    detail = 'Improves ' + summarizeDeltas(gains) + ' with no visible losses' +
      (checks.length ? ' and meets saved thresholds' : '') + '. Observed unconditional modifiers only.'
  } else {
    headline = 'Even on comparable visible stats'
    detail = 'No differences in supported unconditional modifiers. Compare conditional lines or test in PoB2.'
  }

  return '<div class="verdict-banner' + (tone ? ' ' + tone : '') + '"><div><strong>' + e(headline) + '</strong><p>' + e(detail) + '</p></div></div>'
}

function requirementIncreaseNotice(item: Item, baseline: Item) {
  const raises = requirementRaises(item, baseline)
  return raises.length ? '<p class="callout">Higher equip requirements than baseline: ' + e(raises.join(' · ')) + '.</p>' : ''
}

function upgradeCheck(item: Item, baseline: Item, thresholds: Guardrails) {
  const rows = checkUpgrade(item, baseline, thresholds)
  return '<section class="guardrails">' + (rows.length ? '<h3>Upgrade checks</h3><div class="stat-list">' + rows.map(row =>
    '<div><span>' + e(row.key) + '</span><small>' + e(row.from) + row.unit + ' → ' + (row.after === undefined ? 'Unknown' : e(row.after) + row.unit) + '</small><b class="' +
    (row.equipGap ? 'negative">Equip short ' + e(row.equipGap) : row.gap === undefined ? 'muted">Uncertain' : row.gap ? 'negative">Short ' + e(row.gap) + row.unit : 'positive">Meets ' + e(row.target) + row.unit) + '</b></div>').join('') + '</div>' : '') +
    '<details class="mt" id="comparison-thresholds"' + (view.thresholdsOpen ? ' open' : '') + '><summary>Set build thresholds</summary><p class="fine">Enter uncapped or total stats with your baseline item equipped. Lumina applies the visible gear changes and checks equip requirements before counting attributes granted by the new item.</p>' +
    '<form id="guardrail-form"><div class="guardrail-fields"><span>Stat</span><span>Current</span><span>Minimum</span>' + guardrailStats.map(key => {
      const saved = thresholds[key]
      return '<label for="current-' + e(key.replaceAll(' ', '-')) + '">' + e(key) + '</label><input id="current-' + e(key.replaceAll(' ', '-')) + '" name="' + e(key) + '-current" aria-label="Current ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.current) + '"><input name="' + e(key) + '-minimum" aria-label="Minimum ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.minimum) + '" placeholder="' + (key.endsWith('Resistance') ? '75' : '0') + '">'
    }).join('') + '</div><button class="button primary" type="submit">Save thresholds</button></form></details></section>'
}
