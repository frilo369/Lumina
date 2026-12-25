import { legacyWorkspaces } from './workspace-policy'
import {
  CAMPAIGN_GROUPS,
  GUIDE_GROUPS,
  formatRewardProgress,
  guideSources,
  guides,
  guidesForZone,
  isTrackedReward,
  rewardProgress,
  searchGuides,
  type Guide,
  type GuideGroup,
} from './guide'
import { mapChecks } from './waystones'
import { campaignRewardCompass, latestGuideReward } from './guide-progress'
import { activeMapRiskIds, atlasView, stashRegexControls } from './atlas-view'
import { atlasStashBuilder } from './atlas-stash-builder'
import { buildStashRegex, isMapItem, mapRiskRules } from './map-risk'
import { activeCampaign, state, view } from './state'
import { icon, eyebrow, e, action, title, empty, panelTitle, referenceAction, safeItem } from './ui'
import { poe2dbIndexes } from './references'

export const guideFilter = { unclaimedOnly: false }

export function toggleGuideUnclaimed() {
  view.guideScope = view.guideScope === 'unclaimed' ? 'all' : 'unclaimed'
  guideFilter.unclaimedOnly = view.guideScope === 'unclaimed'
}

function isGuideGroup(value: string): value is GuideGroup {
  return (GUIDE_GROUPS as readonly string[]).includes(value)
}

function matchesCurrentZone(guide: Guide) {
  return Boolean(view.zone) && guidesForZone(view.zone).some(match => match.id === guide.id)
}

export function filteredGuides(): Guide[] {
  const checked = activeCampaign(state).checked
  const zoneIds = new Set(view.zone ? guidesForZone(view.zone).map(match => match.id) : [])
  const scope = view.guideScope === 'zone' && !zoneIds.size ? 'all' : view.guideScope
  const group = isGuideGroup(view.guideGroup) ? view.guideGroup : 'All'

  const pool = guides.filter(guide => {
    if (group !== 'All' && guide.group !== group) return false
    if (scope === 'unclaimed') return isTrackedReward(guide) && !checked.includes(guide.id)
    if (scope === 'pinned') return state.pinned.includes(guide.id)
    if (scope === 'zone') return zoneIds.has(guide.id)
    return true
  })

  return searchGuides(view.guideQuery, pool, {
    currentZone: view.zone,
    pinned: state.pinned,
  })
}

function rowStatusBadge(guide: Guide, claimed: boolean) {
  if (isTrackedReward(guide)) {
    return claimed
      ? '<span class="pill is-good is-compact">Claimed</span>'
      : '<span class="pill is-warn is-compact">Unclaimed</span>'
  }
  if (guide.rewardKind === 'encounter') {
    return '<span class="pill is-muted is-compact">Drop</span>'
  }
  return '<span class="pill is-muted is-compact">Guide</span>'
}

function renderGuideRow(guide: Guide, selectedId = view.guide?.id, focusableId?: string) {
  const inZone = matchesCurrentZone(guide)
  const claimed = activeCampaign(state).checked.includes(guide.id)
  const pinned = state.pinned.includes(guide.id)
  const selected = selectedId === guide.id
  const tabIndex = focusableId === undefined ? '0' : focusableId === guide.id ? '0' : '-1'
  const glyph = isTrackedReward(guide) ? (claimed ? 'check' : 'bolt') : 'compass'
  const rewardLine = guide.reward
    ? '<span class="guide-row-reward">' + e(guide.reward) + '</span>'
    : '<span class="guide-row-kind">' + e(guide.kindLabel) + '</span>'
  return '<button type="button" class="guide-row' + (selected ? ' selected' : '') + (claimed ? ' is-claimed' : '') +
    '" data-guide="' + e(guide.id) + '" tabindex="' + tabIndex + '" aria-pressed="' + selected + '">' +
    '<span class="tile-icon' + (claimed ? ' is-claimed' : '') + '">' + icon(glyph, 15) + '</span>' +
    '<span class="guide-row-body">' +
      '<span class="guide-row-title"><b>' + e(guide.name) + '</b>' +
        (inZone ? '<span class="pill is-accent is-compact">Area</span>' : '') +
      '</span>' +
      '<small class="guide-row-meta">' + e(guide.zone) + ' · ' + e(guide.group) + '</small>' +
      rewardLine +
    '</span>' +
    '<span class="guide-row-trailing">' +
      (pinned ? '<span class="guide-pin-mark" title="Pinned" aria-label="Pinned">' + icon('pin', 13) + '</span>' : '') +
      rowStatusBadge(guide, claimed) +
    '</span>' +
  '</button>'
}

export function guideRow(guide: Guide) {
  return renderGuideRow(guide)
}

export function guideCountText(entries = filteredGuides()): string {
  const q = view.guideQuery.trim()
  if (q) {
    return entries.length + (entries.length === 1 ? ' match' : ' matches') + ' for “' + q + '”'
  }
  if (view.guideScope === 'unclaimed') {
    return entries.length + ' unclaimed ' + (entries.length === 1 ? 'reward' : 'rewards')
  }
  if (view.guideScope === 'pinned') {
    return entries.length + ' pinned ' + (entries.length === 1 ? 'entry' : 'entries')
  }
  if (view.guideScope === 'zone' && view.zone) {
    return entries.length + (entries.length === 1 ? ' entry' : ' entries') + ' in ' + view.zone
  }
  return entries.length + ' of ' + guides.length + ' entries'
}

export function guideList(entries = filteredGuides()) {
  const activeId = (view.guide && entries.some(entry => entry.id === view.guide?.id) ? view.guide.id : entries[0]?.id)
  if (entries.length) {
    return entries.map(guide => renderGuideRow(guide, activeId, activeId)).join('')
  }
  const hasUndo = view.guideUndo && view.guideUndo.campaignId === activeCampaign(state).id
  const undoBtn = hasUndo ? '<button type="button" class="button" data-action="guide-undo">' + icon('undo', 14) + 'Undo</button>' : ''
  const resetBtn = '<button type="button" class="button" data-action="guide-reset-filters">' + icon('refresh', 14) + 'Reset search and filters</button>'
  if (view.guideScope === 'unclaimed' && !view.guideQuery.trim()) {
    const showAllBtn = '<button type="button" class="button primary" data-action="guide-scope:all">Show all entries</button>'
    const allActsBtn = view.guideGroup !== 'All' ? '<button type="button" class="button" data-action="group:All">All acts</button>' : ''
    return empty('check', 'All tracked rewards claimed',
      'No unclaimed tracked rewards match this view for ' + activeCampaign(state).name + '.',
      showAllBtn + allActsBtn + undoBtn)
  }
  if (view.guideScope === 'pinned' && !view.guideQuery.trim()) {
    return empty('pin', 'No pinned entries yet',
      'Pin an encounter or boss to keep it one click away here and in the overlay.',
      '<button type="button" class="button primary" data-action="guide-scope:all">Browse all entries</button>' + undoBtn)
  }
  return empty('search', 'No matching Field Guide entries',
    'Try a boss name, area, reward like Spirit, or clear your current filters.', resetBtn + undoBtn)
}

function guideChoicesHtml(guide: Guide): string {
  if (!guide.choices) return ''
  const modePill = guide.choices.mode === 'swappable'
    ? '<span class="pill is-accent is-compact">Swappable anytime</span>'
    : '<span class="pill is-warn is-compact">Permanent choice</span>'
  return '<div class="guide-choices">' +
    '<div class="guide-choices-head">' + modePill + '<span>' + e(guide.choices.note) + '</span></div>' +
    '<ul>' + guide.choices.options.map(option =>
      '<li><strong>' + e(option.label) + '</strong>' + (option.detail ? '<small>' + e(option.detail) + '</small>' : '') + '</li>'
    ).join('') + '</ul></div>'
}

function guideDetail(guide: Guide) {
  const campaign = activeCampaign(state)
  const inZone = matchesCurrentZone(guide)
  const tracked = isTrackedReward(guide)
  const claimed = campaign.checked.includes(guide.id)
  const pinned = state.pinned.includes(guide.id)
  const sources = guideSources(guide)
  const related = guide.relatedId ? guides.find(entry => entry.id === guide.relatedId) : undefined

  const statusPills = [
    inZone ? '<span class="pill is-accent">Last observed area · ' + e(view.zone) + '</span>' : '',
    tracked
      ? '<span class="pill ' + (claimed ? 'is-good' : 'is-warn') + '">' + (claimed ? 'Claimed for ' : 'Unclaimed for ') + e(campaign.name) + '</span>'
      : guide.rewardKind === 'encounter'
        ? '<span class="pill is-muted">Encounter drop · not counted in checklist</span>'
        : '',
    pinned ? '<span class="pill is-accent">Pinned</span>' : '',
  ].filter(Boolean).join('')

  const claimLabel = guide.reward ?? guide.name
  const claimAction = 'Reward claimed'
  const pinAction = 'Pin for later'
  const claimBtn = tracked
    ? '<button type="button" class="button ' + (claimed ? 'guide-claimed-btn' : 'primary') + '" data-action="guide-check:' + e(guide.id) +
      '" data-focus-key="guide-claim-' + e(guide.id) + '" aria-describedby="guide-claim-hint" aria-pressed="' + claimed +
      '" aria-label="' + e(claimAction + ': ' + claimLabel + ' for ' + campaign.name) + '">' +
      icon('check', 16) + claimAction + '</button>'
    : ''
  const pinBtn = '<button type="button" class="button' + (pinned ? ' active' : '') + '" data-action="pin:' + e(guide.id) +
    '" data-focus-key="guide-pin-' + e(guide.id) + '" aria-pressed="' + pinned + '" aria-label="' + e(pinAction + ': ' + guide.name) + '">' +
    icon('pin', 15) + pinAction + '</button>'
  const backBtn = '<button type="button" class="button guide-back-btn" data-action="guide-back-to-list">' +
    icon('arrow', 14) + 'Back to list</button>'

  const rewardSection = guide.reward
    ? '<section class="guide-reward-card" aria-label="Reward and claim step">' +
        '<div class="guide-reward-head">' +
          '<span class="tile-icon">' + icon(tracked ? 'bolt' : 'compass', 16) + '</span>' +
          '<div><small class="guide-reward-kicker">' +
            (guide.rewardKind === 'choice' ? 'Permanent choice reward' : guide.rewardKind === 'permanent' ? 'Permanent character bonus' : 'Encounter drop') +
          '</small><strong class="guide-reward-value">' + e(guide.reward) + '</strong></div>' +
        '</div>' +
        (guide.rewardDetail ? '<p class="guide-reward-note">' + e(guide.rewardDetail) + '</p>' : '') +
        guideChoicesHtml(guide) +
        (guide.claimStep ? '<div class="guide-claim-step"><strong>How to claim:</strong> ' + e(guide.claimStep) + '</div>' : '') +
      '</section>'
    : ''

  const tipsSection = guide.tips.length
    ? '<section class="guide-section"><h3>Encounter cues</h3><ul class="guide-tips">' +
        guide.tips.map(tip => '<li>' + e(tip) + '</li>').join('') +
      '</ul></section>'
    : ''

  const endgameLink = guide.id === 'waystones'
    ? '<button type="button" class="button primary" data-action="guide-tab:risk">' + icon('shield', 15) + 'Open Waystone Checker</button>'
    : ''
  const relatedLink = related
    ? '<button type="button" class="button" data-guide="' + e(related.id) + '">' + icon('arrow', 14) + 'See ' + e(related.name) + '</button>'
    : ''

  const verificationParts = [
    guide.confirmedPatch ? 'Confirmed for PoE2 ' + guide.confirmedPatch : '',
    'Checked ' + guide.checkedDate,
  ].filter(Boolean).join(' · ')

  return '<article class="panel guide-detail" aria-labelledby="guide-detail-heading">' +
    eyebrow(guide.group + ' · ' + guide.zone + ' · ' + guide.kindLabel) +
    '<h2 id="guide-detail-heading" tabindex="-1">' + e(guide.name) + '</h2>' +
    (statusPills ? '<div class="pill-row guide-detail-pills">' + statusPills + '</div>' : '') +
    '<p class="guide-summary">' + e(guide.summary) + '</p>' +
    rewardSection +
    '<div class="guide-actions-bar"><div class="guide-action-group" role="group" aria-label="Track this guide">' + claimBtn + pinBtn + '</div>' +
    (tracked ? '<p class="guide-action-hint" id="guide-claim-hint">' +
      (claimed ? 'Claimed for this character. Select again to undo.' : 'Select after collecting this reward in game.') + '</p>' : '') +
    '<div class="guide-action-group guide-action-links" role="group" aria-label="Guide navigation">' + endgameLink + relatedLink + backBtn + '</div></div>' +
    '<dl class="guide-steps">' +
      '<dt>Where to go</dt><dd>' + e(guide.whereToGo) + '</dd>' +
      '<dt>What to do</dt><dd>' + e(guide.whatToDo) + '</dd>' +
    '</dl>' +
    tipsSection +
    (guide.caveat ? '<p class="callout guide-caveat"><strong>Watch out:</strong> ' + e(guide.caveat) + '</p>' : '') +
    (guide.confirmInGame ? '<p class="callout guide-confirm-note">' + e('In-game check note · ' + guide.confirmInGame) + '</p>' : '') +
    '<footer class="guide-meta-footer"><details class="guide-verification" data-details-key="guide-sources-' + e(guide.id) + '"><summary>Sources &amp; patch notes</summary>' +
      '<p class="fine">' + e(verificationParts) + '</p>' +
      '<div class="actions guide-sources">' +
        sources.map(src => referenceAction(src.label, src.url)).join('') +
      '</div>' +
    '</details></footer>' +
  '</article>'
}

export function guideDetailHtml(entries = filteredGuides()) {
  const activeGuide = (view.guide && entries.some(entry => entry.id === view.guide?.id) ? view.guide : entries[0])
  const endgameBanner = (view.guideGroup === 'Endgame' || activeGuide?.group === 'Endgame')
    ? '<div class="callout guide-endgame-scope"><div><strong>Endgame coverage</strong><p class="fine">Field Guide covers Waystone modifier safety and Precursor pinnacle boss cues. Open Waystone Checker to review map risks and build a stash regex.</p></div>' +
      (legacyWorkspaces.atlas ? '<button type="button" class="button" data-nav="atlas">' + icon('compass', 14) + 'Open Atlas Desk</button>' : '') + '</div>'
    : ''
  if (activeGuide) {
    return endgameBanner + guideDetail(activeGuide)
  }
  const hasUndo = view.guideUndo && view.guideUndo.campaignId === activeCampaign(state).id
  const undoBtn = hasUndo ? '<button type="button" class="button" data-action="guide-undo">' + icon('undo', 14) + 'Undo last claim</button>' : ''
  const showAllBtn = view.guideScope !== 'all'
    ? '<button type="button" class="button primary" data-action="guide-scope:all">Show all entries</button>'
    : '<button type="button" class="button primary" data-action="guide-reset-filters">Reset filters</button>'
  const detailEmpty = view.guideScope === 'unclaimed' && !view.guideQuery.trim()
    ? empty('check', 'All matching rewards claimed',
        'No unclaimed tracked rewards remain in this filter for ' + activeCampaign(state).name + '.', showAllBtn + undoBtn)
    : empty('search', 'No matching entries',
        'No Field Guide entries match your current search and filter.', showAllBtn + undoBtn)
  return endgameBanner + '<section class="panel">' + detailEmpty + '</section>'
}

export function riskResult() {
  if (!view.riskChecked) return ''
  const text = view.riskDraft.trim()
  if (!text) return '<p class="callout">Paste a Waystone, Tablet, or modifier line first.</p>'
  return mapChecks(text, state)
}

export function guideHeaderBar() {
  const current = activeCampaign(state)
  const activeAct = isGuideGroup(view.guideGroup) && view.guideGroup !== 'Endgame' ? view.guideGroup : undefined
  const prog = rewardProgress(current.checked, activeAct)
  const pct = prog.total ? Math.round((prog.claimed / prog.total) * 100) : 0
  const zoneMatches = view.zone ? guidesForZone(view.zone) : []
  const unclaimedCount = guides.filter(guide => isTrackedReward(guide) && !current.checked.includes(guide.id)).length
  const pinnedCount = guides.filter(guide => state.pinned.includes(guide.id)).length

  const scopeButtons: { id: 'all' | 'unclaimed' | 'pinned' | 'zone'; label: string; count?: number; show: boolean }[] = [
    { id: 'all', label: 'All', count: guides.length, show: true },
    { id: 'unclaimed', label: 'Unclaimed', count: unclaimedCount, show: true },
    { id: 'pinned', label: 'Pinned', count: pinnedCount, show: true },
    { id: 'zone', label: 'Current area', count: zoneMatches.length, show: zoneMatches.length > 0 },
  ]

  const actChips = [
    '<button type="button" class="chip guide-act-chip' + (view.guideGroup === 'All' ? ' active' : '') +
      '" data-action="group:All" aria-pressed="' + (view.guideGroup === 'All') + '">All acts</button>',
    ...CAMPAIGN_GROUPS.map(group => {
      const stats = rewardProgress(current.checked, group)
      const active = view.guideGroup === group
      const tone = active ? ' active' : stats.total && stats.claimed === stats.total ? ' is-good' : stats.claimed > 0 ? ' is-accent' : ''
      return '<button type="button" class="chip guide-act-chip' + tone + '" data-action="group:' + e(group) + '" aria-pressed="' + active + '">' +
        e(group) + (stats.total ? ' <span class="tabular">' + stats.claimed + '/' + stats.total + '</span>' : '') + '</button>'
    }),
    '<button type="button" class="chip guide-act-chip' + (view.guideGroup === 'Endgame' ? ' active' : '') +
      '" data-action="group:Endgame" aria-pressed="' + (view.guideGroup === 'Endgame') + '">Endgame</button>',
  ].join('')

  const activeScope = view.guideScope === 'zone' && !zoneMatches.length ? 'all' : view.guideScope

  return '<section class="panel guide-header-bar" aria-label="Character progress and filters">' +
    '<div class="guide-header-top">' +
      '<div class="guide-char-block">' +
        '<div class="guide-char-select-wrap">' +
          '<label class="field" for="campaign-select">Character checklist</label>' +
          '<select id="campaign-select">' +
            state.campaigns.map(entry => '<option value="' + e(entry.id) + '"' + (entry.id === current.id ? ' selected' : '') + '>' + e(entry.name) + '</option>').join('') +
          '</select>' +
        '</div>' +
        '<details class="guide-char-menu" data-details-key="guide-char-menu">' +
          '<summary>Manage characters</summary>' +
          '<div class="guide-char-forms">' +
            '<form id="campaign-form"><label class="field" for="campaign-character">New character</label><div class="campaign-add">' +
              '<input id="campaign-character" name="character" maxlength="40" required placeholder="Character name"><button type="submit" class="button">' + icon('plus', 15) + 'Add checklist</button>' +
            '</div></form>' +
            '<form id="campaign-rename"><label class="field" for="campaign-rename-name">Rename selected</label><div class="actions">' +
              '<input id="campaign-rename-name" name="character" maxlength="40" required value="' + e(current.name) + '"><button type="submit" class="button">Rename</button>' +
              (state.campaigns.length > 1 ? action('Delete checklist', 'delete-campaign', 'close') : '') +
            '</div></form>' +
            '<p class="error" id="campaign-error" role="alert">' + e(view.campaignError) + '</p>' +
          '</div>' +
        '</details>' +
      '</div>' +
      '<div class="guide-progress-block">' +
        '<div class="guide-progress-head">' +
          '<span>' + e(formatRewardProgress(current.checked, activeAct)) + '</span>' +
          (prog.total ? '<strong class="tabular">' + prog.claimed + ' / ' + prog.total + '</strong>' : '') +
        '</div>' +
        (prog.total ? '<div class="progress-track" role="progressbar" aria-label="' + e(formatRewardProgress(current.checked, activeAct)) +
          '" aria-valuenow="' + prog.claimed + '" aria-valuemin="0" aria-valuemax="' + prog.total + '">' +
          '<i style="width:' + pct + '%"></i>' +
        '</div>' : '<small>Check /passives in game for quest rewards.</small>') +
      '</div>' +
    '</div>' +
    '<div class="guide-filter-row">' +
      '<div class="guide-scope-group" role="group" aria-label="Guide view">' +
        scopeButtons.filter(btn => btn.show).map(btn => {
          const active = activeScope === btn.id
          return '<button type="button" class="chip guide-scope-btn' + (active ? ' active' : '') +
            '" data-action="guide-scope:' + btn.id + '" aria-pressed="' + active + '">' +
            e(btn.label) + (btn.count !== undefined ? ' <span class="tabular">' + btn.count + '</span>' : '') + '</button>'
        }).join('') +
      '</div>' +
      '<details class="guide-act-filter" data-details-key="guide-act-filter"><summary><span>Act or stage</span><b>' +
        e(view.guideGroup === 'All' ? 'All acts' : view.guideGroup) + '</b></summary>' +
        '<div class="guide-act-group" role="group" aria-label="Filter by act or stage">' + actChips + '</div></details>' +
    '</div>' +
    '<div id="guide-area-chip" class="guide-area-inline">' + guideAreaStrip() + '</div>' +
  '</section>'
}

function rewardNoticeHtml(checked: readonly string[]) {
  const notice = latestGuideReward()
  if (!notice) return ''
  const label = notice.signal === 'weaponSetPoints' ? '2 Weapon Set Passive Skill Points' : '2 Passive Skill Points'
  const matches = notice.signal === 'weaponSetPoints' ? guides.filter(guide =>
    isTrackedReward(guide) && !checked.includes(guide.id) && guide.reward === '+2 Weapon Set Passive Skill Points') : []
  return '<details data-details-key="guide-reward-notice"><summary>Game log: ' + e(label) + '</summary>' +
    '<p>The notice does not name the quest or character. Nothing was checked off automatically.</p>' +
    (matches.length ? '<p>Review unchecked rewards of this type for the selected character:</p><div class="quick-chips">' +
      matches.map(guide => '<button type="button" class="button" data-guide="' + e(guide.id) + '">' +
        e(guide.name) + '</button>').join('') + '</div>' : '') + '</details>'
}

function rewardCompass() {
  const current = activeCampaign(state)
  const selected = isGuideGroup(view.guideGroup) ? view.guideGroup : undefined
  const progress = campaignRewardCompass(current.checked, view.zone, selected)
  const next = progress.suggested
  const explanation = next?.context === 'observed-area' ? 'In last observed area' :
    next?.context === 'selected-act' ? 'From the selected act' : 'From your unchecked list'
  return '<section class="guide-reward-compass" aria-label="Campaign reward progress">' +
    '<div class="guide-reward-lead"><div><h3>Campaign compass</h3><p>' +
    e(current.name) + ' · ' + e(progress.manual) + '/' + e(progress.total) + ' marked manually</p></div>' +
    (next ? '<div class="guide-reward-next"><span>Suggested reward check</span>' +
      '<button type="button" class="button" data-guide="' + e(next.guide.id) + '">' + e(next.guide.name) + '</button>' +
      '<small>' + e(explanation) + ' · ' + e(next.guide.reward ?? next.guide.zone) + '</small></div>' :
      '<p>' + (progress.missing ? 'No reward left to verify in the selected act.' : 'All tracked rewards are marked in your checklist.') + '</p>') +
    '</div>' + rewardNoticeHtml(current.checked) + '<details data-details-key="guide-reward-compass"><summary>Rewards to verify (' + e(progress.missing) + ')</summary>' +
    '<p>Area visits are not reward claims. Some game notices report points without saying which quest or character they belong to. Unchecked rewards are not confirmed missing. The checklist covers tracked Acts 1–4 rewards.</p>' +
    progress.byGroup.map(group => '<div class="guide-reward-act"><h4>' + e(group.group) + ' <small>' +
      e(group.manual) + '/' + e(group.total) + ' marked manually</small></h4>' +
      (group.pending.length ? '<ul>' + group.pending.map(guide =>
        '<li><button type="button" class="button" data-guide="' + e(guide.id) + '">' + e(guide.name) + '</button><span>' +
        e(guide.reward ?? guide.zone) + '</span></li>').join('') + '</ul>' : '<p>All tracked rewards marked.</p>') +
      '</div>').join('') + '</details></section>'
}

export function guideAreaStrip() {
  const current = activeCampaign(state)
  const compass = rewardCompass()
  if (view.zone) {
    const matches = guidesForZone(view.zone)
    if (matches.length) {
      return compass + '<div class="guide-area-label">' + icon('crosshair', 14) + '<span class="pill is-accent is-compact">Last observed area</span><strong>' + e(view.zone) + '</strong></div>' +
        '<div class="guide-area-matches">' + matches.map(guide => {
          const claimed = current.checked.includes(guide.id)
          const badge = isTrackedReward(guide) ? (claimed ? 'Marked manually' : 'To verify') : guide.kindLabel.split('·')[0].trim()
          const selected = view.guide?.id === guide.id
          return '<button type="button" class="button guide-area-pick' + (selected ? ' active' : '') + '" data-guide="' + e(guide.id) + '">' +
            '<span>' + e(guide.name) + '</span><span class="pill ' + (isTrackedReward(guide) ? (claimed ? 'is-good' : 'is-warn') : 'is-muted') + ' is-compact">' + e(badge) + '</span></button>'
        }).join('') + '</div>'
    }
    return compass + '<div class="guide-area-label">' + icon('crosshair', 14) + '<span class="pill is-muted is-compact">Last observed area</span><strong>' + e(view.zone) + '</strong>' +
      '<span class="fine">No curated Field Guide entry for this area.</span></div>' +
      '<div class="guide-area-matches"><button type="button" class="button pob-btn-compact" data-action="guide-scope:unclaimed">View unclaimed rewards</button></div>'
  }
  const msg = view.logWatching
    ? 'Waiting for next area in Client.txt — search or choose an Act above.'
    : 'Area tracking is off. Browse or search the guide.'
  return compass + '<div class="guide-area-label">' + icon('compass', 14) + '<span class="fine">' + e(msg) + '</span></div>' +
    '<div class="guide-area-matches"><button type="button" class="button pob-btn-compact" data-action="settings-open-log">Log settings</button></div>'
}

export function fieldGuide() {
  const guideTabs = '<div class="sub-tabs" role="tablist" aria-label="Field Guide views">' +
    '<button type="button" role="tab" id="guide-tab-guides" class="sub-tab' + (view.guideTab === 'guides' ? ' active' : '') + '" data-action="guide-tab:guides" aria-controls="guide-workspace" aria-selected="' + (view.guideTab === 'guides') + '" tabindex="' + (view.guideTab === 'guides' ? 0 : -1) + '">' +
      icon('compass', 14) + '<span>Guides &amp; Rewards</span></button>' +
    '<button type="button" role="tab" id="guide-tab-risk" class="sub-tab' + (view.guideTab === 'risk' ? ' active' : '') + '" data-action="guide-tab:risk" aria-controls="guide-workspace" aria-selected="' + (view.guideTab === 'risk') + '" tabindex="' + (view.guideTab === 'risk' ? 0 : -1) + '">' +
      icon('shield', 14) + '<span>Waystone Checker</span></button></div>'

  const entries = filteredGuides()
  const guidesBody = '<div id="guide-workspace" class="guide-workspace" role="tabpanel" aria-labelledby="guide-tab-guides">' +
    '<div class="guide-find-bar" role="search" aria-label="Field Guide search">' +
      '<div class="guide-search-row">' +
        '<div class="search-field">' + icon('search') +
          '<input id="guide-search" type="search" maxlength="100" placeholder="Search bosses, areas, or rewards" aria-label="Search Field Guide" aria-keyshortcuts="/" aria-controls="guide-list" value="' + e(view.guideQuery) + '">' +
        '</div>' +
        '<kbd class="guide-search-key" aria-hidden="true">/</kbd>' +
        (view.guideQuery.trim() ? '<button type="button" class="icon-button" data-action="guide-clear-search" aria-label="Clear search" title="Clear search">' + icon('close', 15) + '</button>' : '') +
      '</div>' +
    '</div>' +
    '<div id="guide-header-host">' + guideHeaderBar() + '</div>' +
    '<div id="guide-live-status" class="sr-only" aria-live="polite" aria-atomic="true"></div>' +
    '<div class="guide-layout">' +
      '<section class="panel guide-index" aria-labelledby="guide-index-heading">' +
        '<div class="guide-index-head"><h2 id="guide-index-heading">Entries</h2>' +
          '<p id="guide-result-count" class="guide-result-count tabular">' + e(guideCountText(entries)) + '</p></div>' +
        '<div id="guide-list" class="guide-results" data-scroll-key="guide-list" tabindex="-1" aria-label="Matching entries">' + guideList(entries) + '</div>' +
      '</section>' +
      '<div id="guide-detail-host" class="sticky-panel" data-scroll-key="guide-detail" tabindex="-1">' + guideDetailHtml(entries) + '</div>' +
    '</div></div>'

  const activeRiskIds = activeMapRiskIds()
  const hasRiskText = Boolean(view.riskDraft.trim())
  const lastInspectedMap = (() => {
    const parsed = state.inspected ? safeItem(state.inspected) : undefined
    return parsed && isMapItem(parsed) ? parsed : undefined
  })()

  const riskBody = '<div id="guide-workspace" class="waystone-workspace" role="tabpanel" aria-labelledby="guide-tab-risk">' +
    '<section class="panel waystone-checker" data-scroll-key="waystone-checker" tabindex="0" aria-label="Waystone and Tablet risk check">' +
    panelTitle('shield', 'Waystone & Tablet risk check') +
    '<p class="muted">Paste up to 24 Waystones or Tablets together, one Item Class header per copy. Sort by risk, tier or item rarity. Single modifier lines work too.</p>' +
    '<textarea id="risk-input" aria-label="Waystone and tablet text" rows="5" maxlength="65536" placeholder="Paste Waystone, Tablet, or modifier lines here.">' + e(view.riskDraft) + '</textarea>' +
    '<div class="actions controls">' +
      action('Check modifiers', 'risk', 'shield', hasRiskText) +
      action('Paste & check', 'guide-risk-paste', 'copy', !hasRiskText) +
      action('Add copy', 'batch-append', 'plus') +
      action('Recent maps', 'batch-recent', 'clock') +
      (lastInspectedMap ? action('Use last inspected (' + lastInspectedMap.name + ')', 'guide-risk-last', 'copy') : '') +
      '<span id="risk-clear-wrap">' + (hasRiskText ? action('Clear', 'risk-clear', 'close') : '') + '</span>' +
    '</div><div id="risk-result" aria-live="polite">' + riskResult() + '</div></section>' +
    '<section class="panel waystone-profile" data-scroll-key="waystone-profile" tabindex="0" aria-label="Build risk profile and stash regex">' +
    panelTitle('build', 'Build Risk Profile & PoE2 Stash Regex') +
    '<details data-details-key="guide-risk-rules">' +
      '<summary>Customize ignored modifiers (' + activeRiskIds.length + ' / ' + mapRiskRules.length + ' active)</summary>' +
      '<p class="fine">Disabled rules stay ignored in Field Guide and the Inspector.</p>' +
      '<div class="quick-chips mt" role="group" aria-label="Active map risk rules">' +
        mapRiskRules.map(rule => {
          const active = activeRiskIds.includes(rule.id)
          return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="map-risk-toggle:' + e(rule.id) +
            '" aria-pressed="' + active + '" title="' + e(rule.text) + '">' + e(rule.shortLabel) + '</button>'
        }).join('') +
        (state.ignoredMapRisks.length ? '<button type="button" class="chip" data-action="map-risk-reset">Reset all</button>' : '') +
      '</div>' +
      stashRegexControls('guide-stash-regex', buildStashRegex(activeRiskIds, atlasView.regexMode), atlasView.regexMode) +
    '</details>' + atlasStashBuilder(view.riskChecked ? view.riskDraft : '') + '</section></div>'

  return '<div class="field-guide-header">' +
    title('Field Guide', 'Acts 1–6 and Waystones · Permanent reward tracking covers Acts 1–4.',
    '<details class="guide-quick-references" data-details-key="guide-reference-links"><summary>Reference links</summary><div class="actions">' +
      referenceAction('PoE2DB gems', poe2dbIndexes.gems) + referenceAction('PoE2DB Atlas', poe2dbIndexes.atlas) + '</div></details>') +
    guideTabs + '</div>' + (view.guideTab === 'risk' ? riskBody : guidesBody)
}
