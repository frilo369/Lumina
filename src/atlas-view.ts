import { atlasRoutes } from './atlas'
import { atlasStashBuilder } from './atlas-stash-builder'
import { currencyLabel } from './currency-view'
import { mapChecks } from './waystones'
import { runControls } from './run-view'
import { buildStashRegex, mapRiskRules } from './map-risk'
import { activeCampaign, state } from './state'
import { action, e, icon, panelTitle, referenceAction } from './ui'

export const atlasView = { route: 'fortress', copy: '', checkedCopy: false, regexMode: 'avoid' as 'avoid' | 'match', regexOpen: false }
export const atlasQuickRuns = ['T15 Waystone', 'Boss map', 'Breach map', 'Delirium map', 'Expedition map'] as const

export function atlasRisk() {
  const text = atlasView.copy.trim()
  if (!atlasView.checkedCopy || !text) return ''
  return mapChecks(text, state)
}

export function activeMapRiskIds() {
  const ignored = new Set(state.ignoredMapRisks)
  return mapRiskRules.filter(rule => !ignored.has(rule.id)).map(rule => rule.id)
}

export function atlasStashRegexPanel() {
  const activeIds = activeMapRiskIds()
  return '<details class="tool-divider" id="atlas-regex-panel"' + (atlasView.regexOpen ? ' open' : '') + '>' +
    '<summary>Build risk profile & PoE2 Stash Regex (' + activeIds.length + '/' + mapRiskRules.length + ' active)</summary>' +
    '<p class="fine mt">Click any danger group to ignore it for your build across Atlas Desk, Field Guide, Exchange, and Overlay. Copy the generated regex into PoE2’s stash search bar while rolling Waystones.</p>' +
    '<div class="quick-chips mt" role="group" aria-label="Active map risk rules">' +
    mapRiskRules.map(rule => {
      const active = activeIds.includes(rule.id)
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="map-risk-toggle:' + e(rule.id) +
        '" aria-pressed="' + active + '" title="' + e(rule.text) + '">' + e(rule.shortLabel) + '</button>'
    }).join('') +
    (state.ignoredMapRisks.length ? '<button type="button" class="chip" data-action="map-risk-reset">Reset all</button>' : '') +
    '</div>' + stashRegexControls('atlas-stash-regex', buildStashRegex(activeIds, atlasView.regexMode), atlasView.regexMode) + '</details>'
}

export function stashRegexControls(id: string, built: ReturnType<typeof buildStashRegex>, mode: typeof atlasView.regexMode) {
  const chip = (value: typeof mode, label: string) =>
    '<button type="button" class="chip' + (mode === value ? ' active' : '') + '" data-action="atlas-regex-mode:' + value +
    '" aria-pressed="' + (mode === value) + '">' + e(label) + '</button>'
  return '<div class="quick-chips mt" role="group" aria-label="Stash regex mode"><span>Stash mode</span>' +
    chip('avoid', 'Hide risky (!"…")') + chip('match', 'Highlight risky ("…")') + '</div>' +
    '<label class="field" for="' + e(id) + '">PoE2 Stash search regex <small>(' + built.length + ' / ' + built.limit + ' chars' +
    (built.overLimit ? ' · Over 250-char stash limit — ignore a few rules' : '') + ')</small></label>' +
    '<input id="' + e(id) + '" type="text" readonly value="' + e(built.regex) + '" placeholder="Enable at least one risk rule above">' +
    (built.regex ? '<div class="actions controls"><button type="button" class="button accent"' + (built.overLimit ? ' disabled' : '') + ' data-action="atlas-copy-regex">' + icon('copy', 16) + 'Copy stash regex</button></div>' : '')
}

export function atlasPage() {
  const character = activeCampaign(state)
  const selected = atlasRoutes.find(route => route.id === atlasView.route) ?? atlasRoutes[0]
  const count = (route: typeof selected) => route.steps.filter((_, index) => character.atlas?.includes(route.id + '-' + index)).length
  // Optional league routes have their own counters, so Standard characters can reach 100%.
  const permanent = atlasRoutes.filter(route => !route.leagueOnly)
  const total = permanent.reduce((sum, route) => sum + route.steps.length, 0)
  const completed = permanent.reduce((sum, route) => sum + count(route), 0)
  const overallPct = total ? Math.round((completed / total) * 100) : 0
  const selectedDone = count(selected)
  const selectedPct = selected.steps.length ? Math.round((selectedDone / selected.steps.length) * 100) : 0
  const nextMilestone = permanent.flatMap(route =>
    route.steps.map((step, index) => ({ route, step, id: route.id + '-' + index }))
  ).find(entry => !character.atlas?.includes(entry.id))
  const nextCard = nextMilestone
    ? '<div class="verdict-banner atlas-next">' + icon('compass', 18) + '<div><div class="pill-row"><span class="pill is-accent">Next milestone</span>' +
      '<span class="pill is-muted">' + e(nextMilestone.route.name) + '</span></div><p>' + e(nextMilestone.step) + '</p></div>' +
      (nextMilestone.route.id !== selected.id ? action('Jump to route', 'atlas-route:' + nextMilestone.route.id, 'arrow') : '') + '</div>'
    : '<div class="verdict-banner is-good atlas-next">' + icon('check', 18) + '<div><div class="pill-row"><span class="pill is-good">Atlas complete</span></div>' +
      '<p>All ' + total + ' permanent milestones are checked off for ' + e(character.name) + '.</p></div></div>'
  const routeBadge = '<span class="pill' + (selectedDone === selected.steps.length ? ' is-good' : selectedDone > 0 ? ' is-accent' : ' is-muted') + '">' +
    selectedDone + ' / ' + selected.steps.length + '</span>'
  return '<div class="atlas-workspace"><header class="tool-banner atlas-banner atlas-top">' +
    '<div><h1>Atlas Desk</h1><p>Follow your next milestone or check a map before running it.</p>' +
    '<a class="secondary-page-jump" href="#atlas-map-check">Check a map <span aria-hidden="true">↓</span></a></div>' +
    '<div class="atlas-progress" title="75 points complete the Core Atlas. League routes are tracked separately."><strong>' + completed + ' / ' + total + '</strong><span>Permanent milestones (' + overallPct + '%)</span>' +
    '<div class="progress-bar" role="progressbar" aria-label="Atlas milestones completed" aria-valuenow="' + completed +
    '" aria-valuemin="0" aria-valuemax="' + total + '"><div class="progress-fill" style="width:' + overallPct + '%"></div></div></div>' +
    nextCard + '</header>' +
    '<div class="atlas-grid"><section class="panel atlas-routes" data-scroll-key="atlas-routes" tabindex="0" aria-label="Endgame routes">' +
    panelTitle('compass', 'Endgame routes') +
    '<label class="field" for="campaign-select">Character checklist</label><select id="campaign-select">' + state.campaigns.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === character.id ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
    '</select><div class="tool-records mt">' + atlasRoutes.map(route => {
      const done = count(route)
      const pillTone = done === route.steps.length ? ' is-good' : done > 0 ? ' is-accent' : ' is-muted'
      return '<button type="button" class="tool-record" data-action="atlas-route:' +
        route.id + '" aria-pressed="' + (route === selected) + '">' + icon(route.glyph, 19) + '<span><strong>' + e(route.name) +
        '</strong></span>' +
        '<span class="pill' + pillTone + '" aria-label="' + done + ' of ' + route.steps.length + ' complete">' +
        done + ' / ' + route.steps.length + '</span>' + icon('chevron', 15) + '</button>'
    }).join('') +
    '</div><div class="actions controls"><button type="button" class="button" data-nav="guides">' + icon('journal', 16) +
    'Manage character checklists</button></div></section>' +
    '<section class="panel atlas-route" data-scroll-key="atlas-checklist" tabindex="0" aria-label="Active route checklist">' +
    panelTitle(selected.glyph, selected.name, routeBadge) +
    '<div class="progress-bar" role="progressbar" aria-label="' + e(selected.name + ' completion') + '" aria-valuenow="' + selectedDone +
    '" aria-valuemin="0" aria-valuemax="' + selected.steps.length + '"><div class="progress-fill" style="width:' + selectedPct + '%"></div></div>' +
    '<p class="muted mt">' + e(selected.start) + '</p>' +
    (selected.id === 'fortress' ? '<p class="fine mt">League pinnacle bosses award 3 points for their own tree. Expedition has separate rules.</p>' : '') +
    (selected.confirmInGame ? '<p class="callout">' + e('Needs in-game confirmation · ' + selected.confirmInGame) + '</p>' : '') +
    '<div class="atlas-checklist">' + selected.steps.map((step, index) => {
      const id = selected.id + '-' + index
      return '<label><input type="checkbox" data-atlas-step="' + id + '"' + (character.atlas?.includes(id) ? ' checked' : '') +
        '><span>' + e(step) + '</span></label>'
    }).join('') + '</div>' + (selected.items?.length ? '<div class="tool-divider"><h3>Entry items and drops</h3><div class="actions">' +
      selected.items.map(name => '<button type="button" class="button" data-action="database-find:' + e(encodeURIComponent(name)) + '">' +
        currencyLabel(name, true) + '</button>').join('') + '</div></div>' : '') +
    '<div class="actions controls">' + (selected.leagueOnly ? action('Browse league materials', 'directory-feature:conquerors', 'coins') : '') +
    referenceAction('1.0.0 patch notes', 'https://www.pathofexile.com/forum/view-thread/4023062') + '</div></section>' +
    '<div class="atlas-map-col" role="region" aria-label="Map tools" data-scroll-key="atlas-map-tools" tabindex="0">' +
    '<section class="panel" id="atlas-map-check" tabindex="-1" aria-label="Check map modifiers">' + panelTitle('shield', 'Map readiness') +
    '<form id="atlas-risk-form"><label class="field" for="atlas-copy">Copied map modifiers</label><textarea id="atlas-copy" aria-describedby="atlas-map-help" name="map" rows="4" maxlength="65536" placeholder="Paste copied Waystones or Tablets">' +
    e(atlasView.copy) + '</textarea><p id="atlas-map-help" class="fine secondary-helper">Paste a single item or a batch. Start each copied item with Item Class.</p><div class="actions controls atlas-map-actions"><button type="submit" class="button primary">' + icon('shield', 16) + 'Check modifiers</button>' +
    action('Paste & check', 'atlas-paste-check', 'copy') +
    '<span id="atlas-clear-wrap">' + (atlasView.copy.trim() ? action('Clear', 'atlas-clear-copy', 'close') : '') + '</span></div></form>' +
    '<details class="secondary-disclosure" data-details-key="atlas-map-inputs"><summary data-focus-key="atlas-map-inputs-title">More ways to add maps</summary>' +
    '<div class="actions">' + action('Append from clipboard', 'batch-append', 'plus') +
    action('Recent maps', 'batch-recent', 'clock') + action('Use last inspected map', 'atlas-copy-last', 'copy') + '</div></details>' +
    '<div id="atlas-risk-result" aria-live="polite">' + atlasRisk() +
    '</div>' + atlasStashBuilder(atlasView.checkedCopy ? atlasView.copy : '') + atlasStashRegexPanel() + '</section><section class="panel">' + panelTitle('journal', 'Record a map attempt') + (state.session && !state.session.finishedAt ?
      '<div id="atlas-run-controls">' + runControls(state.session) + '</div><p class="fine">Start a named map</p><div class="quick-chips" role="group" aria-label="Quick map run presets">' +
      atlasQuickRuns.map(label => '<button type="button" class="chip" data-action="atlas-quick-run:' + e(label) + '">' + icon('plus', 13) + e(label) + '</button>').join('') +
      '</div><form id="atlas-run-form" class="mt"><label class="field" for="atlas-map-name">Map name and optional tier</label>' +
      '<input id="atlas-map-name" name="map" required maxlength="160" placeholder="Digsite · Tier 15"><div class="actions controls">' +
      '<button type="submit" class="button">' + icon('plus', 16) + 'Start map</button></div></form><p class="fine">Recording in ' + e(state.session.name) + '.</p>' :
      action('Start mapping session', 'journal-quick-start:Mapping', 'pulse', true)) +
    '<div class="actions controls"><button type="button" class="button" data-nav="journal">' + icon('journal', 16) +
    'Open Session Journal</button></div></section></div></div></div>'
}
