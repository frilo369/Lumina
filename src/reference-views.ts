import { guides, guideMatches, waystoneRisks, type Guide } from './guide'
import { state, view } from './state'
import { icon, eyebrow, e, action, title, empty, panelTitle } from './ui'

export function guideRow(guide: Guide) {
  return '<button class="result-row' + (view.guide?.id === guide.id ? ' selected' : '') + '" data-guide="' + guide.id + '"><span class="tile-icon">' +
    icon(guide.reward ? 'bolt' : 'compass', 16) + '</span><span><b>' + e(guide.name) + '</b><small>' + e(guide.zone) + ' · ' + e(guide.group) + '</small></span>' +
    (state.checked.includes(guide.id) ? '<span class="positive">' + icon('check', 15) + '</span>' : icon('chevron', 15)) + '</button>'
}

export function guideList() {
  const entries = guides.filter(guide => (view.guideGroup === 'All' || view.guideGroup === guide.group || (view.guideGroup === 'Rewards' && guide.reward)) && guideMatches(guide, view.guideQuery))
  return entries.length ? entries.map(guideRow).join('') : empty('search', 'No matching references', 'Try a boss name, zone, or reward.')
}

function guideDetail(guide: Guide) {
  return '<article class="panel guide-detail">' + eyebrow(guide.group + ' · ' + guide.zone) + '<h2>' + e(guide.name) + '</h2><p>' + e(guide.summary) + '</p>' +
    '<ul class="guide-tips">' + guide.tips.map(tip => '<li>' + e(tip) + '</li>').join('') + '</ul>' +
    (guide.reward ? '<div class="reward">' + icon('bolt') + '<span><b>' + e(guide.reward) + '</b><small>Campaign reward</small></span></div>' : '') +
    '<div class="actions controls">' + (guide.reward ? action(state.checked.includes(guide.id) ? 'Mark unclaimed' : 'Mark claimed', 'guide-check:' + guide.id, 'check', true) : '') +
    action(state.pinned.includes(guide.id) ? 'Unpin' : 'Pin', 'pin:' + guide.id, 'pin') + action('Wiki reference', 'wiki:' + guide.id, 'external') + '</div></article>'
}

function riskResult() {
  if (!view.riskChecked) return ''
  const text = view.riskDraft.trim().toLowerCase()
  const lines = text.split('\n')
  const matches = waystoneRisks.flatMap(rule => {
    const line = lines.find(value => rule.patterns.some(pattern => pattern.test(value)))
    return line ? [{ ...rule, line }] : []
  })
  if (!text) return '<p class="callout">Paste a modifier to check first.</p>'
  if (!matches.length) return '<p class="callout">No supported risk patterns matched. Review the full modifiers before opening the map.</p>'
  return '<div class="risk-list">' + matches.map(rule => '<article><strong>' + e(rule.text) + '</strong><small>' + e(rule.line) + '</small><p>' + e(rule.explanation) + '</p></article>').join('') + '</div>'
}

export function fieldGuide() {
  const current = view.zone ? guides.find(guide => guide.zone.toLowerCase() === view.zone.toLowerCase()) : undefined
  return title('Field Guide', 'Selected campaign and endgame references for Early Access 0.5.') +
    '<div class="guide-layout"><section class="panel guide-index"><div class="search-field">' + icon('search') +
    '<input id="guide-search" type="search" placeholder="Find a boss, zone, or reward" aria-label="Find a reference" value="' + e(view.guideQuery) + '"></div>' +
    '<div class="chips">' + ['All', 'Act 1', 'Act 2', 'Act 3', 'Act 4', 'Endgame', 'Rewards'].map(group => '<button class="chip' + (view.guideGroup === group ? ' active' : '') + '" data-action="group:' + e(group) + '">' + e(group) + '</button>').join('') +
    '</div><div id="guide-list">' + guideList() + '</div></section><div>' +
    (current ? '<div class="callout zone-callout">' + icon('crosshair') + '<span>In ' + e(view.zone) + '</span><button class="text-button" data-guide="' + current.id + '">Open area guide</button></div>' : '') +
    (view.guide ? guideDetail(view.guide) : '<section class="panel">' + empty('compass', 'Choose a reference', 'Select a boss, zone, or reward to see the details.') + '</section>') + '</div></div>' +
    '<section class="panel mt">' + panelTitle('shield', 'Waystone risk check') + '<p class="muted">Paste Waystone or tablet text to flag common risks.</p>' +
    '<textarea id="risk-input" aria-label="Waystone and tablet text" rows="3" maxlength="65536" placeholder="Paste modifiers here.">' + e(view.riskDraft) + '</textarea><div class="actions controls">' +
    action('Check modifiers', 'risk', 'shield', true) + '</div>' + riskResult() + '</section>'
}

export function builds() {
  const build = state.build
  const total = build?.goals.length ?? 0
  const done = build?.goals.filter(goal => goal.done).length ?? 0
  const next = build?.goals.find(goal => !goal.done)
  const shown = build?.goals.filter(goal => !view.buildFilter || goal.category === view.buildFilter) ?? []
  return title('Build Planner', 'Bring your build into Lumina and work through its checkpoints.', action('Import .build', 'import-build', 'import', true)) +
    '<div class="two-cols"><section class="panel">' + panelTitle('build', build?.name ?? 'Your build') +
    (build ? '<p class="muted">' + e([build.author, build.ascendancy].filter(Boolean).join(' · ') || 'Local build checkpoints') + '</p><div class="progress-track"><i style="width:' +
      (total ? (done / total) * 100 : 0) + '%"></i></div><p class="fine">' + done + ' / ' + total + ' complete</p>' +
      (next ? '<div class="reward">' + icon('bolt') + '<span><b>' + e(next.label) + '</b><small>Next ' + e(next.category.toLowerCase()) + (next.level ? ' · Level ' + e(next.level) : '') + '</small></span></div>' : '') :
      empty('build', 'No build loaded', 'Import a Path of Exile 2 Build Planner file, paste its JSON, or add your first checkpoint.')) +
    '<details class="mt"><summary>Paste Build Planner JSON</summary><textarea id="build-json" aria-label="Build Planner JSON" rows="5" maxlength="2097152" placeholder="{ &quot;name&quot;: &quot;My build&quot;, &quot;skills&quot;: [...] }"></textarea><div class="actions controls">' + action('Import JSON', 'import-json', 'import') + '</div></details></section>' +
    '<section class="panel">' + panelTitle('plus', 'Manual checkpoint') + '<form id="goal-form"><label class="field" for="goal-label">Goal</label><input id="goal-label" name="label" maxlength="110" required placeholder="120 Strength for my next weapon">' +
    '<label class="field" for="goal-level">Target level (optional)</label><input id="goal-level" name="level" type="number" min="1" max="100" placeholder="32"><div class="actions controls"><button class="button primary" type="submit">' + icon('plus') + 'Add checkpoint</button></div></form></section></div>' +
    (build ? '<section class="panel mt">' + panelTitle('check', 'Checkpoints') + '<div class="chips">' + ['', 'Gem', 'Passive', 'Gear', 'Custom'].map(kind => '<button class="chip' + (view.buildFilter === kind ? ' active' : '') + '" data-action="goal-kind:' + kind + '">' + (kind || 'All') + '</button>').join('') + '</div><div class="goal-list">' +
      (shown.length ? shown.map(goal => '<div class="goal-row"><button class="check-row' + (goal.done ? ' done' : '') + '" data-action="goal:' + e(goal.id) + '" aria-pressed="' + goal.done + '"><span class="check-box">' + (goal.done ? icon('check', 13) : '') + '</span><span><b>' + e(goal.label) + '</b><small>' +
        e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + (goal.detail ? ' · ' + e(goal.detail) : '') + '</small></span></button>' +
        (goal.category === 'Custom' ? '<button class="icon-button" aria-label="Remove ' + e(goal.label) + '" data-action="delete-goal:' + e(goal.id) + '">' + icon('close', 15) + '</button>' : '') + '</div>').join('') :
        '<p class="muted">No checkpoints in this category.</p>') + '</div></section>' : '')
}
