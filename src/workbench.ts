import { itemDifference, type Item } from './items'
import { readState, state, view } from './state'
import { checkUpgrade, guardrailStats } from './upgrade'
import { eyebrow, e, action, title, empty, panelTitle, safeItem } from './ui'

export function itemCard(item: Item, compact = false) {
  const props = Object.entries(item.properties).slice(0, compact ? 5 : 16)
  const requirements = Object.entries(item.requirements).map(([key, value]) => e(key) + ' ' + e(value)).join(' · ')
  return '<article class="item-card"><div class="item-title ' + e(item.rarity.toLowerCase()) + '">' + eyebrow(item.rarity + ' · ' + item.itemClass) + '<h2>' +
    e(item.name) + '</h2>' + (item.name !== item.base ? '<p>' + e(item.base) + '</p>' : '') + '</div>' +
    (item.itemLevel || item.flags.length ? '<div class="item-meta">' + (item.itemLevel ? '<span>Item level ' + e(item.itemLevel) + '</span>' : '') + item.flags.map(flag => '<span class="tag">' + e(flag) + '</span>').join('') + '</div>' : '') +
    (props.length || item.weaponDps ? '<div class="item-props">' + props.map(([key, value]) => '<div><span>' + e(key) + '</span><b>' + e(value) + '</b></div>').join('') + (item.weaponDps ? '<div><span>Weapon DPS</span><b>' + e(item.weaponDps) + '</b></div>' : '') + '</div>' : '') +
    (item.modifiers.length ? '<ul class="mod-list">' + item.modifiers.slice(0, compact ? 10 : 40).map(modifier => '<li>' + e(modifier) + '</li>').join('') + '</ul>' : '') +
    (requirements && !compact ? '<div class="item-meta"><span>Requires ' + requirements + '</span></div>' : '') + '</article>'
}

export function workbench() {
  const item = safeItem(state.inspected)
  const current = safeItem(state.baseline)
  const results = item && current ? itemDifference(item, current).filter(row => row.delta !== 0) : []
  return title('Item Workbench', 'Inspect copied gear and compare it against what you wear.', action('Load example', 'sample', 'flask')) +
    '<div class="two-cols"><section class="panel">' + panelTitle('crosshair', 'Inspect an item') +
    '<label class="field" for="item-input">Copied item text</label><textarea id="item-input" rows="6" maxlength="65536" placeholder="In PoE2, hover an item and press Ctrl+C. Paste the item here.">' + e(view.itemDraft) + '</textarea>' +
    '<div class="actions controls">' + action('Inspect item', 'inspect', 'search', true) + action('Use as baseline', 'baseline-item', 'pin') + '</div>' +
    (view.itemError ? '<p class="error" role="alert">' + e(view.itemError) + '</p>' : '') + '</section>' +
    '<section class="panel">' + panelTitle('shield', 'Compare against gear') +
    '<label class="field" for="baseline-input">Equipped item text</label><textarea id="baseline-input" rows="6" maxlength="65536" placeholder="Copy your currently equipped item and paste it here.">' + e(view.baselineDraft) + '</textarea>' +
    '<div class="actions controls">' + action('Set baseline', 'baseline', 'check', true) + (current ? action('Clear', 'clear-baseline', 'close') : '') + '</div></section></div>' +
    '<div class="two-cols mt"><section>' + (item ? itemCard(item) + '<div class="actions controls">' + action('Copy trade criteria', 'criteria', 'copy') + action('Open official trade', 'trade', 'external') + '</div>' :
      '<section class="panel">' + empty('sword', 'No item selected', 'Your parsed item and its visible modifiers appear here.') + '</section>') + '</section>' +
    '<section class="panel">' + panelTitle('pulse', 'Stat changes') +
    (item && current ? '<p class="muted">' + e(current.name) + ' → ' + e(item.name) + '</p>' +
      (item.itemClass !== current.itemClass ? '<p class="callout">These items are in different item classes. Check whether they share an equipment slot.</p>' : '') +
      (results.length ? '<div class="stat-list">' + results.map(row => '<div><span>' + e(row.key) + '</span><small>' + e(row.before) + row.unit + ' → ' + e(row.after) + row.unit + '</small><b class="' + (row.delta > 0 ? 'positive' : 'negative') + '">' + (row.delta > 0 ? '+' : '') + e(row.delta) + row.unit + '</b></div>').join('') + '</div>' : '<p>No differences in comparable visible stats.</p>') +
      '<p class="fine">Item values only. Conditional effects and character-wide calculations are outside this comparison.</p>' + upgradeCheck(item, current) :
      empty('market', 'Ready to compare', 'Inspect an item and set an equipped item as your baseline.')) + '</section></div>'
}

function upgradeCheck(item: Item, baseline: Item) {
  const rows = checkUpgrade(item, baseline, state.guardrails)
  return '<section class="guardrails">' + (rows.length ? '<h3>Upgrade checks</h3><div class="stat-list">' + rows.map(row =>
    '<div><span>' + e(row.key) + '</span><small>' + e(row.from) + row.unit + ' → ' + e(row.after) + row.unit + '</small><b class="' +
    (row.gap ? 'negative">Short ' + e(row.gap) + row.unit : 'positive">Meets ' + e(row.target) + row.unit) + '</b></div>').join('') + '</div>' : '') +
    '<details class="mt"><summary>Set build thresholds</summary><p class="fine">Enter uncapped or total stats with your baseline item equipped. Lumina applies the visible gear changes and checks the target item’s attribute requirements.</p>' +
    '<form id="guardrail-form"><div class="guardrail-fields"><span>Stat</span><span>Current</span><span>Minimum</span>' + guardrailStats.map(key => {
      const saved = state.guardrails[key]
      return '<label for="current-' + e(key) + '">' + e(key) + '</label><input id="current-' + e(key) + '" name="' + e(key) + '-current" aria-label="Current ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.current) + '"><input name="' + e(key) + '-minimum" aria-label="Minimum ' + e(key) +
        '" type="number" min="-1000" max="5000" step="1" value="' + e(saved?.minimum) + '" placeholder="' + (key.endsWith('Resistance') ? '75' : '0') + '">'
    }).join('') + '</div><button class="button primary" type="submit">Save thresholds</button></form></details></section>'
}

export function itemInspection(text: string | null) {
  const item = text ? safeItem(text) : undefined
  return {
    valid: Boolean(item),
    body: item ? itemCard(item, true) + overlayComparison(item) : empty('crosshair', 'Copy an item first', 'Hover an item and press Ctrl+C in PoE2. Use the Lumina shortcut again.'),
  }
}

function overlayComparison(item: Item) {
  const saved = readState()
  const baseline = safeItem(saved.baseline)
  if (!baseline || baseline.itemClass !== item.itemClass || baseline.raw === item.raw) return ''
  const gaps = checkUpgrade(item, baseline, saved.guardrails).filter(row => row.gap > 0)
  const differences = itemDifference(item, baseline).filter(row => row.delta !== 0).slice(0, 3)
  const lines = gaps.length ? gaps.slice(0, 3).map(row => row.key + ' · short ' + row.gap + row.unit) : differences.map(row => row.key + ' · ' + (row.delta > 0 ? '+' : '') + row.delta + row.unit)
  return lines.length ? '<div class="overlay-comparison"><b>' + (gaps.length ? 'Below build threshold' : 'Compared with ' + e(baseline.name)) + '</b>' + lines.map(line => '<small>' + e(line) + '</small>').join('') + '</div>' : ''
}
