import { state, view } from './state'
import { icon, e, action, title, empty, panelTitle } from './ui'
import { buildIntelligence } from './pob-view'
import { desktop } from './native'

export {
  fieldGuide,
  filteredGuides,
  guideAreaStrip,
  guideCountText,
  guideDetailHtml,
  guideFilter,
  guideHeaderBar,
  guideList,
  guideRow,
  riskResult,
  toggleGuideUnclaimed,
} from './guide-view'

export function builds() {
  const build = state.build
  const total = build?.goals.length ?? 0
  const done = build?.goals.filter(goal => goal.done).length ?? 0
  const next = build?.goals.find(goal => !goal.done)
  const shown = build?.goals.filter(goal => !view.buildFilter || goal.category === view.buildFilter) ?? []
  // The desktop library and planner have their own headers; keep the page heading available for focus.
  const heading = desktop ? '<h1 class="sr-only">Build Planner</h1>' :
    title('Build Planner', 'Import a Path of Exile 2 build or start a fresh character to plan gear, skills, and passives.')
  const summaryMeta = build
    ? done + '/' + total + ' complete' + (next ? ' · Next: ' + next.label : '')
    : 'Optional manual checklist'
  return heading + (desktop ? buildIntelligence() : '') +
    '<details id="pob-checkpoints-drawer" class="panel mt pob-checkpoints-drawer" data-details-key="pob-checkpoints" aria-label="Campaign checkpoints">' +
    '<summary><span>Build checkpoints</span><span class="pill ' + (total && done === total ? 'is-good' : 'is-muted') + '">' + e(summaryMeta) + '</span></summary>' +
    '<div class="two-cols"><section class="panel">' + panelTitle('build', build?.name ?? 'Your build') +
    (build ? '<p class="muted">' + e([build.author, build.ascendancy].filter(Boolean).join(' · ') || 'Local build checkpoints') + '</p><div class="progress-track"><i style="width:' +
      (total ? (done / total) * 100 : 0) + '%"></i></div><p class="fine">' + done + ' / ' + total + ' complete</p>' +
      (next ? '<div class="reward">' + icon('bolt') + '<span><b>' + e(next.label) + '</b><small>Next ' + e(next.category.toLowerCase()) + (next.level ? ' · Level ' + e(next.level) : '') + '</small></span></div>' : '') :
      empty('build', 'No build loaded', 'Import a Path of Exile 2 Build Planner file, paste its JSON, or add your first checkpoint.')) +
    '<details class="build-json-drawer" data-details-key="pob-build-json"><summary>Paste Build Planner JSON</summary><textarea id="build-json" aria-label="Build Planner JSON" rows="5" maxlength="2097152" placeholder="{ &quot;name&quot;: &quot;My build&quot;, &quot;skills&quot;: [...] }"></textarea><div class="actions controls">' + action('Import JSON', 'import-json', 'import') + '</div></details></section>' +
    '<section class="panel">' + panelTitle('plus', 'Manual checkpoint') + '<form id="goal-form"><label class="field" for="goal-label">Goal</label><input id="goal-label" name="label" maxlength="110" required placeholder="120 Strength for my next weapon">' +
    '<label class="field" for="goal-level">Target level (optional)</label><input id="goal-level" name="level" type="number" min="1" max="100" placeholder="32"><div class="actions controls"><button class="button primary" type="submit">' + icon('plus') + 'Add checkpoint</button></div></form></section></div>' +
    (build ? '<section class="panel mt">' + panelTitle('check', 'Checkpoints') + '<div class="chips" role="group" aria-label="Checkpoint filters">' + ['', 'Gem', 'Passive', 'Gear', 'Custom'].map(kind => '<button class="chip' + (view.buildFilter === kind ? ' active' : '') + '" data-action="goal-kind:' + kind + '" aria-pressed="' + (view.buildFilter === kind) + '">' + (kind || 'All') + '</button>').join('') + '</div><div class="goal-list">' +
      (shown.length ? shown.map(goal => '<div class="goal-row"><button class="check-row' + (goal.done ? ' done' : '') + '" data-action="goal:' + e(goal.id) + '" aria-pressed="' + goal.done + '"><span class="check-box">' + (goal.done ? icon('check', 13) : '') + '</span><span><b>' + e(goal.label) + '</b><small>' +
        e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + (goal.detail ? ' · ' + e(goal.detail) : '') + '</small></span></button>' +
        (goal.category === 'Custom' ? '<button class="icon-button" aria-label="Remove ' + e(goal.label) + '" data-action="delete-goal:' + e(goal.id) + '">' + icon('close', 15) + '</button>' : '') + '</div>').join('') :
      '<p class="muted">No checkpoints in this category.</p>') + '</div></section>' : '') + '</details>'
}
