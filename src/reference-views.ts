import { guides, guideMatches, guidesForZone, type Guide } from './guide'
import { mapRiskDetails } from './item-card'
import { activeCampaign, state, view } from './state'
import { icon, eyebrow, e, action, title, empty, panelTitle, referenceAction } from './ui'
import { buildIntelligence, currentPobReport } from './pob-view'
import { isPlannerReport } from './planner/store'
import { poe2dbIndexes } from './references'

export const guideFilter = { unclaimedOnly: false }

export function toggleGuideUnclaimed() {
  guideFilter.unclaimedOnly = !guideFilter.unclaimedOnly
}

function matchesCurrentZone(guide: Guide) {
  return Boolean(view.zone) && guidesForZone(view.zone).some(match => match.id === guide.id)
}

export function guideRow(guide: Guide) {
  const inZone = matchesCurrentZone(guide)
  return '<button class="result-row' + (view.guide?.id === guide.id ? ' selected' : '') + '" data-guide="' + guide.id + '"><span class="tile-icon">' +
    icon(guide.reward ? 'bolt' : 'compass', 16) + '</span><span><b>' + e(guide.name) +
    (inZone ? ' <span class="pill is-accent">Current zone</span>' : '') + '</b><small>' + e(guide.zone) + ' · ' + e(guide.group) + '</small></span>' +
    (activeCampaign(state).checked.includes(guide.id) ? '<span class="positive">' + icon('check', 15) + '</span>' : icon('chevron', 15)) + '</button>'
}

export function guideList() {
  const checked = activeCampaign(state).checked
  const entries = guides.filter(guide => {
    const groupMatches = view.guideGroup === 'All' || view.guideGroup === guide.group ||
      (view.guideGroup === 'Pinned' && state.pinned.includes(guide.id)) ||
      (view.guideGroup === 'Rewards' && guide.reward) || (view.guideGroup === 'Unclaimed' && guide.reward && !checked.includes(guide.id))
    const unclaimedMatches = !guideFilter.unclaimedOnly || (Boolean(guide.reward) && !checked.includes(guide.id))
    return groupMatches && unclaimedMatches && guideMatches(guide, view.guideQuery)
  })
  return entries.length ? entries.map(guideRow).join('') : guideFilter.unclaimedOnly && !view.guideQuery
    ? empty('check', 'All listed rewards claimed', 'No unclaimed permanent rewards match this filter for ' + activeCampaign(state).name + '.')
    : view.guideGroup === 'Pinned' && !view.guideQuery
      ? empty('pin', 'No pinned references', 'Open a guide and pin it for quick access here and in the inspector.')
      : empty('search', 'No matching references', 'Try a boss name, zone, or reward.')
}

function guideDetail(guide: Guide) {
  const inZone = matchesCurrentZone(guide)
  const claimed = activeCampaign(state).checked.includes(guide.id)
  const badges = [
    inZone ? '<span class="pill is-accent">Current zone · ' + e(view.zone) + '</span>' : '',
    guide.reward ? '<span class="pill ' + (claimed ? 'is-good' : 'is-warn') + '">' + (claimed ? 'Claimed' : 'Unclaimed reward') + '</span>' : '',
  ].filter(Boolean).join('')
  return '<article class="panel guide-detail">' + eyebrow(guide.group + ' · ' + guide.zone) + '<h2>' + e(guide.name) + '</h2>' +
    (badges ? '<div class="pill-row mt">' + badges + '</div>' : '') +
    '<p>' + e(guide.summary) + '</p>' +
    '<ul class="guide-tips">' + guide.tips.map(tip => '<li>' + e(tip) + '</li>').join('') + '</ul>' +
    (guide.reward ? '<div class="reward">' + icon('bolt') + '<span><b>' + e(guide.reward) + '</b><small>Campaign reward</small></span></div>' : '') +
    (guide.confirmInGame ? '<p class="callout">' + e('Needs in-game confirmation · ' + guide.confirmInGame) + '</p>' : '') +
    '<div class="actions controls">' + (guide.reward ? action(claimed ? 'Mark unclaimed' : 'Mark claimed', 'guide-check:' + guide.id, 'check', true) : '') +
    action(state.pinned.includes(guide.id) ? 'Unpin' : 'Pin', 'pin:' + guide.id, 'pin') + action('Open reference', 'wiki:' + guide.id, 'external') + '</div></article>'
}

export function riskResult() {
  if (!view.riskChecked) return ''
  const text = view.riskDraft.trim()
  if (!text) return '<p class="callout">Paste a modifier to check first.</p>'
  return mapRiskDetails(text.split(/\r?\n/), state.ignoredMapRisks)
}

function campaignPanel() {
  const current = activeCampaign(state)
  const offered = guides.filter(guide => guide.reward)
  const claimed = offered.filter(guide => current.checked.includes(guide.id)).length
  return '<section class="panel campaign-panel">' + panelTitle('journal', 'Campaign rewards') +
    '<div class="campaign-controls"><div><label class="field" for="campaign-select">Character checklist</label><select id="campaign-select">' +
    state.campaigns.map(entry => '<option value="' + e(entry.id) + '"' + (entry.id === current.id ? ' selected' : '') + '>' + e(entry.name) + '</option>').join('') +
    '</select></div><form id="campaign-form"><label class="field" for="campaign-character">New character</label><div class="campaign-add">' +
    '<input id="campaign-character" name="character" maxlength="40" required placeholder="Character name"><button type="submit" class="button">' + icon('plus', 16) +
    'Add checklist</button></div></form></div>' +
    '<details class="mt"><summary>Manage selected checklist</summary><form id="campaign-rename"><label class="field" for="campaign-rename-name">Character name</label><div class="actions">' +
    '<input id="campaign-rename-name" name="character" maxlength="40" required value="' + e(current.name) + '"><button type="submit" class="button">Rename</button>' +
    (state.campaigns.length > 1 ? action('Delete checklist', 'delete-campaign', 'close') : '') + '</div></form></details>' +
    '<p class="error" id="campaign-error" role="alert">' + e(view.campaignError) + '</p>' +
    '<div class="progress-track mt"><i style="width:' + (offered.length ? (claimed / offered.length) * 100 : 0) + '%"></i></div>' +
    '<div class="campaign-progress"><span>' + claimed + ' / ' + offered.length + ' listed rewards claimed</span>' +
    action('Show unclaimed', 'group:Unclaimed', 'bolt') + '</div></section>'
}

export function fieldGuide() {
  const current = guidesForZone(view.zone)
  const checked = activeCampaign(state).checked
  const actGroups = ['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Interludes'] as const
  const actPills = actGroups.map(group => {
    const offered = guides.filter(guide => guide.group === group && guide.reward)
    const claimed = offered.filter(guide => checked.includes(guide.id)).length
    const tone = claimed === offered.length ? ' is-good' : claimed > 0 ? ' is-accent' : ' is-muted'
    return '<span class="pill' + tone + '">' + e(group) + ' · ' + claimed + '/' + offered.length + '</span>'
  }).join('')
  return title('Field Guide', 'Selected campaign and endgame references for Early Access 0.5.',
    referenceAction('PoE2DB gems', poe2dbIndexes.gems) + referenceAction('PoE2DB Atlas', poe2dbIndexes.atlas)) + campaignPanel() +
    '<div class="guide-layout"><section class="panel guide-index"><div class="search-field">' + icon('search') +
    '<input id="guide-search" type="search" placeholder="Find a boss, zone, or reward" aria-label="Find a reference" value="' + e(view.guideQuery) + '"></div>' +
    '<div class="chips" role="group" aria-label="Reference filters">' + ['All', 'Pinned', 'Act 1', 'Act 2', 'Act 3', 'Act 4', 'Interludes', 'Endgame', 'Rewards', 'Unclaimed'].map(group => '<button class="chip' + (view.guideGroup === group ? ' active' : '') + '" data-action="group:' + e(group) + '" aria-pressed="' + (view.guideGroup === group) + '">' + e(group) + '</button>').join('') +
    '</div><div class="quick-chips mt" role="group" aria-label="Reward filter">' +
    '<button type="button" class="chip' + (guideFilter.unclaimedOnly ? ' active' : '') + '" data-action="guide-unclaimed" aria-pressed="' + guideFilter.unclaimedOnly + '">' +
    icon('bolt', 14) + 'Unclaimed rewards only</button></div>' +
    '<div class="pill-row mt" aria-label="Per-act reward progress">' + actPills + '</div>' +
    '<div id="guide-list">' + guideList() + '</div></section><div>' +
    (current.length ? '<div class="callout zone-callout">' + icon('crosshair') + '<span class="pill is-accent">Current zone</span><span>In ' + e(view.zone) + '</span>' + current.map(guide => '<button class="text-button" data-guide="' + e(guide.id) + '">' + e(guide.name) + '</button>').join('') + '</div>' : '') +
    (view.guide ? guideDetail(view.guide) : '<section class="panel">' + empty('compass', 'Choose a reference', 'Select a boss, zone, or reward to see the details.') + '</section>') + '</div></div>' +
    '<section class="panel mt">' + panelTitle('shield', 'Waystone risk check') + '<p class="muted">Paste Waystone or tablet text to flag common risks.</p>' +
    '<textarea id="risk-input" aria-label="Waystone and tablet text" rows="3" maxlength="65536" placeholder="Paste modifiers here.">' + e(view.riskDraft) + '</textarea><div class="actions controls">' +
    action('Check modifiers', 'risk', 'shield', true) + (view.riskDraft.trim() ? action('Clear', 'risk-clear', 'close') : '') + '</div><div id="risk-result" aria-live="polite">' + riskResult() + '</div></section>'
}

export function builds() {
  const build = state.build
  const total = build?.goals.length ?? 0
  const done = build?.goals.filter(goal => goal.done).length ?? 0
  const next = build?.goals.find(goal => !goal.done)
  const shown = build?.goals.filter(goal => !view.buildFilter || goal.category === view.buildFilter) ?? []
  // An open planner build gets the whole page; the heading stays for screen readers and focus.
  const heading = isPlannerReport(currentPobReport()) ? '<h1 class="sr-only">Build Planner</h1>' :
    title('Build Planner', 'Plan a character, compare changes and track your next upgrades.', action('Open build file', 'import-build', 'import'))
  return heading + buildIntelligence() + '<section class="pob-checkpoints" aria-label="Campaign checkpoints"><h2>Build checkpoints</h2>' +
    '<div class="two-cols"><section class="panel">' + panelTitle('build', build?.name ?? 'Your build') +
    (build ? '<p class="muted">' + e([build.author, build.ascendancy].filter(Boolean).join(' · ') || 'Local build checkpoints') + '</p><div class="progress-track"><i style="width:' +
      (total ? (done / total) * 100 : 0) + '%"></i></div><p class="fine">' + done + ' / ' + total + ' complete</p>' +
      (next ? '<div class="reward">' + icon('bolt') + '<span><b>' + e(next.label) + '</b><small>Next ' + e(next.category.toLowerCase()) + (next.level ? ' · Level ' + e(next.level) : '') + '</small></span></div>' : '') :
      empty('build', 'No build loaded', 'Import a Path of Exile 2 Build Planner file, paste its JSON, or add your first checkpoint.')) +
    '<details class="mt"><summary>Paste Build Planner JSON</summary><textarea id="build-json" aria-label="Build Planner JSON" rows="5" maxlength="2097152" placeholder="{ &quot;name&quot;: &quot;My build&quot;, &quot;skills&quot;: [...] }"></textarea><div class="actions controls">' + action('Import JSON', 'import-json', 'import') + '</div></details></section>' +
    '<section class="panel">' + panelTitle('plus', 'Manual checkpoint') + '<form id="goal-form"><label class="field" for="goal-label">Goal</label><input id="goal-label" name="label" maxlength="110" required placeholder="120 Strength for my next weapon">' +
    '<label class="field" for="goal-level">Target level (optional)</label><input id="goal-level" name="level" type="number" min="1" max="100" placeholder="32"><div class="actions controls"><button class="button primary" type="submit">' + icon('plus') + 'Add checkpoint</button></div></form></section></div>' +
    (build ? '<section class="panel mt">' + panelTitle('check', 'Checkpoints') + '<div class="chips" role="group" aria-label="Checkpoint filters">' + ['', 'Gem', 'Passive', 'Gear', 'Custom'].map(kind => '<button class="chip' + (view.buildFilter === kind ? ' active' : '') + '" data-action="goal-kind:' + kind + '" aria-pressed="' + (view.buildFilter === kind) + '">' + (kind || 'All') + '</button>').join('') + '</div><div class="goal-list">' +
      (shown.length ? shown.map(goal => '<div class="goal-row"><button class="check-row' + (goal.done ? ' done' : '') + '" data-action="goal:' + e(goal.id) + '" aria-pressed="' + goal.done + '"><span class="check-box">' + (goal.done ? icon('check', 13) : '') + '</span><span><b>' + e(goal.label) + '</b><small>' +
        e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + (goal.detail ? ' · ' + e(goal.detail) : '') + '</small></span></button>' +
        (goal.category === 'Custom' ? '<button class="icon-button" aria-label="Remove ' + e(goal.label) + '" data-action="delete-goal:' + e(goal.id) + '">' + icon('close', 15) + '</button>' : '') + '</div>').join('') :
      '<p class="muted">No checkpoints in this category.</p>') + '</div></section>' : '') + '</section>'
}
