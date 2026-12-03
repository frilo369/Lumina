import { comparisonProblem, itemClassKey, itemDifference, type Item } from './items'
import { readState, state, view, type AppState } from './state'
import { matchingBaseline, sameItemText } from './gear'
import { checkUpgrade, guardrailStats, type Guardrails } from './upgrade'
import { eyebrow, e, action, title, empty, panelTitle, safeItem } from './ui'
import { itemIntelligence } from './intelligence-view'

export function itemCard(item: Item, compact = false) {
  const props = Object.entries(item.properties).slice(0, compact ? 5 : 16)
  const requirements = Object.entries(item.requirements).map(([key, value]) => e(key) + ' ' + e(value)).join(' · ')
  return '<article class="item-card"><div class="item-title ' + e(item.rarity.toLowerCase()) + '">' + eyebrow(item.rarity + ' · ' + item.itemClass) + '<h2>' +
    e(item.name) + '</h2>' + (item.name !== item.base ? '<p>' + e(item.base) + '</p>' : '') + '</div>' +
    (item.itemLevel || item.flags.length ? '<div class="item-meta">' + (item.itemLevel ? '<span>Item level ' + e(item.itemLevel) + '</span>' : '') + item.flags.map(flag => '<span class="tag">' + e(flag) + '</span>').join('') + '</div>' : '') +
    (props.length || item.weaponDps ? '<div class="item-props">' + props.map(([key, value]) => '<div><span>' + e(key) + '</span><b>' + e(value) + '</b></div>').join('') + (item.weaponDps ? '<div><span>' + (item.properties['Reload Time'] ? 'Weapon DPS before reload' : 'Weapon DPS') + '</span><b>' + e(Number(item.weaponDps.toFixed(2))) + '</b></div>' : '') + '</div>' : '') +
    (item.modifiers.length ? '<ul class="mod-list">' + item.modifiers.slice(0, compact ? 10 : 40).map(modifier => '<li>' + e(modifier) + '</li>').join('') + '</ul>' : '') +
    (requirements && !compact ? '<div class="item-meta"><span>Requires ' + requirements + '</span></div>' : '') + '</article>'
}

export function workbench() {
  const item = safeItem(state.inspected)
  const matching = matchingBaseline(state.gear, item)
  const managed = state.gear.find(entry => itemClassKey(entry) === view.gearClass) ?? matching
  const current = matching && safeItem(matching.text)
  const problem = item && current ? comparisonProblem(item, current) : undefined
  const results = item && current ? itemDifference(item, current).filter(row => row.delta !== 0) : []
  return title('Item Workbench', 'Inspect copied gear and compare it against what you wear.', action('Load example', 'sample', 'flask')) +
    '<div class="two-cols"><section class="panel">' + panelTitle('crosshair', 'Inspect an item') +
    '<label class="field" for="item-input">Copied item text</label><textarea id="item-input" rows="6" maxlength="65536" placeholder="In PoE2, hover an item and press Ctrl+C. Paste the item here.">' + e(view.itemDraft) + '</textarea>' +
    '<div class="actions controls">' + action('Inspect item', 'inspect', 'search', true) + action('Use as baseline', 'baseline-item', 'pin') + '</div>' +
    (view.itemError ? '<p class="error" role="alert">' + e(view.itemError) + '</p>' : '') + '</section>' +
    '<section class="panel">' + panelTitle('shield', 'Equipped gear') +
    '<label class="field" for="gear-class">Saved baselines</label><select id="gear-class"><option value="">Match inspected item</option>' +
    state.gear.map(entry => '<option value="' + e(itemClassKey(entry)) + '"' + (itemClassKey(entry) === view.gearClass ? ' selected' : '') + '>' + e(entry.itemClass + ' · ' + entry.name) + '</option>').join('') + '</select>' +
    '<label class="field" for="baseline-input">Equipped item text</label><textarea id="baseline-input" rows="6" maxlength="65536" placeholder="Copy your currently equipped item and paste it here.">' + e(view.baselineDraft ?? managed?.text) + '</textarea>' +
    '<div class="actions controls">' + action('Set baseline', 'baseline', 'check', true) + (managed ? action('Remove baseline', 'clear-baseline', 'close') : '') + '</div>' +
    (view.baselineError ? '<p class="error" role="alert">' + e(view.baselineError) + '</p>' : '') + '<p class="fine">One baseline per item class. Save the specific ring or weapon you want to replace if you use two of the same class.</p></section></div>' +
    '<div class="two-cols mt"><section>' + (item ? itemCard(item) + '<div class="actions controls">' + action('Copy trade criteria', 'criteria', 'copy') + action('Open official trade', 'trade', 'external') + '</div>' :
      '<section class="panel">' + empty('sword', 'No item selected', 'Your parsed item and its visible modifiers appear here.') + '</section>') + '</section>' +
    '<section class="panel">' + panelTitle('pulse', 'Stat changes') +
    (item && current ? '<p class="muted">' + e(current.name) + ' → ' + e(item.name) + '</p>' +
      (problem ? '<p class="callout">' + e(problem) + '</p>' : '') +
      (results.length ? '<div class="stat-list">' + results.map(row => '<div><span>' + e(row.key) + '</span><small>' + e(Number(row.before.toFixed(2))) + row.unit + ' → ' + e(Number(row.after.toFixed(2))) + row.unit + '</small><b class="' + (row.delta > 0 ? 'positive' : 'negative') + '">' + (row.delta > 0 ? '+' : '') + e(Number(row.delta.toFixed(2))) + row.unit + '</b></div>').join('') + '</div>' : problem ? '' : '<p>No differences in comparable visible stats.</p>') +
      (problem ? '' : '<p class="fine">Shown deltas use supported unconditional modifiers. Conditional effects and full character calculations are excluded.</p>' + upgradeCheck(item, current, matching?.thresholds ?? {})) :
      empty('market', 'Ready to compare', item ? 'Save a baseline for ' + item.itemClass.toLowerCase() + ' to compare this item.' : 'Inspect an item to see its matching baseline.')) + '</section></div>' +
    (item ? itemIntelligence(item) : '')
}

function upgradeCheck(item: Item, baseline: Item, thresholds: Guardrails) {
  const rows = checkUpgrade(item, baseline, thresholds)
  return '<section class="guardrails">' + (rows.length ? '<h3>Upgrade checks</h3><div class="stat-list">' + rows.map(row =>
    '<div><span>' + e(row.key) + '</span><small>' + e(row.from) + row.unit + ' → ' + (row.after === undefined ? 'Unknown' : e(row.after) + row.unit) + '</small><b class="' +
    (row.equipGap ? 'negative">Equip short ' + e(row.equipGap) : row.gap === undefined ? 'muted">Uncertain' : row.gap ? 'negative">Short ' + e(row.gap) + row.unit : 'positive">Meets ' + e(row.target) + row.unit) + '</b></div>').join('') + '</div>' : '') +
    '<details class="mt"><summary>Set build thresholds</summary><p class="fine">Enter uncapped or total stats with your baseline item equipped. Lumina applies the visible gear changes and checks equip requirements before counting attributes granted by the new item.</p>' +
    '<form id="guardrail-form"><div class="guardrail-fields"><span>Stat</span><span>Current</span><span>Minimum</span>' + guardrailStats.map(key => {
      const saved = thresholds[key]
      return '<label for="current-' + e(key.replaceAll(' ', '-')) + '">' + e(key) + '</label><input id="current-' + e(key.replaceAll(' ', '-')) + '" name="' + e(key) + '-current" aria-label="Current ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.current) + '"><input name="' + e(key) + '-minimum" aria-label="Minimum ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.minimum) + '" placeholder="' + (key.endsWith('Resistance') ? '75' : '0') + '">'
    }).join('') + '</div><button class="button primary" type="submit">Save thresholds</button></form></details></section>'
}

export function itemInspection(text: string | null, saved = readState()) {
  const item = text ? safeItem(text) : undefined
  return {
    valid: Boolean(item),
    body: item ? itemCard(item, true) + overlayComparison(item, saved) : empty('crosshair', 'Copy an item first', 'Hover an item and press Ctrl+C in PoE2. Use the Lumina shortcut again.'),
  }
}

function overlayComparison(item: Item, saved: AppState) {
  const match = matchingBaseline(saved.gear, item)
  const baseline = match && safeItem(match.text)
  if (!baseline || comparisonProblem(item, baseline) || sameItemText(baseline.raw, item.raw)) return ''
  const gaps = checkUpgrade(item, baseline, match?.thresholds ?? {}).filter(row => row.gap === undefined || row.gap > 0 || (row.equipGap ?? 0) > 0)
  const differences = itemDifference(item, baseline).filter(row => row.delta !== 0).slice(0, 3)
  const lines = gaps.length ? gaps.slice(0, 3).map(row => row.key + (row.equipGap ? ' · equip short ' + row.equipGap : row.gap === undefined ? ' · uncertain' : ' · short ' + row.gap + row.unit)) : differences.map(row => row.key + ' · ' + (row.delta > 0 ? '+' : '') + Number(row.delta.toFixed(2)) + row.unit)
  return lines.length ? '<div class="overlay-comparison"><b>' + (gaps.length ? 'Review build thresholds' : 'Compared with ' + e(baseline.name)) + '</b>' + lines.map(line => '<small>' + e(line) + '</small>').join('') + '</div>' : ''
}
