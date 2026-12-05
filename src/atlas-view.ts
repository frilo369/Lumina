import { atlasRoutes } from './atlas'
import { currencyLabel } from './currency-view'
import { mapRiskDetails } from './item-card'
import { buildStashRegex, isMapItem, mapRiskRules } from './map-risk'
import { activeCampaign, state } from './state'
import { action, e, icon, panelTitle, referenceAction, safeItem } from './ui'

export const atlasView = { route: 'fortress', copy: '', checkedCopy: false, regexMode: 'avoid' as 'avoid' | 'match', regexOpen: false }
export const atlasQuickRuns = ['T15 Waystone', 'Boss map', 'Breach map', 'Delirium map', 'Expedition map'] as const

export function atlasRisk() {
  const text = atlasView.copy.trim()
  if (!atlasView.checkedCopy || !text) return ''
  const item = safeItem(text)
  if (item && !isMapItem(item)) return '<p class="callout error">That item is in ' + e(item.itemClass) +
    '. Paste a Waystone, Tablet, or individual modifier lines.</p>'
  return (item ? '<p class="fine">' + currencyLabel(item.name) + '</p>' : '') + mapRiskDetails(item?.modifiers ?? text.split(/\r?\n/), state.ignoredMapRisks)
}

export function activeMapRiskIds() {
  const ignored = new Set(state.ignoredMapRisks)
  return mapRiskRules.filter(rule => !ignored.has(rule.id)).map(rule => rule.id)
}

export function atlasStashRegexPanel() {
  const activeIds = activeMapRiskIds()
  const built = buildStashRegex(activeIds, atlasView.regexMode)
  return '<details class="tool-divider" id="atlas-regex-panel"' + (atlasView.regexOpen ? ' open' : '') + '>' +
    '<summary>Build risk profile & PoE2 Stash Regex (' + activeIds.length + '/' + mapRiskRules.length + ' active)</summary>' +
    '<p class="fine mt">Click any danger group to ignore it for your build across Workbench, Overlay, and Atlas Desk. Copy the generated regex into PoE2’s stash search bar while rolling Waystones.</p>' +
    '<div class="quick-chips mt" role="group" aria-label="Active map risk rules">' +
    mapRiskRules.map(rule => {
      const active = activeIds.includes(rule.id)
      return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-action="map-risk-toggle:' + e(rule.id) +
        '" aria-pressed="' + active + '" title="' + e(rule.text) + '">' + e(rule.shortLabel) + '</button>'
    }).join('') +
    (state.ignoredMapRisks.length ? '<button type="button" class="chip" data-action="map-risk-reset">Reset all</button>' : '') +
    '</div><div class="quick-chips mt" role="group" aria-label="Stash regex mode"><span>Stash mode</span>' +
    '<button type="button" class="chip' + (atlasView.regexMode === 'avoid' ? ' active' : '') + '" data-action="atlas-regex-mode:avoid" aria-pressed="' + (atlasView.regexMode === 'avoid') + '">Hide risky (!"…")</button>' +
    '<button type="button" class="chip' + (atlasView.regexMode === 'match' ? ' active' : '') + '" data-action="atlas-regex-mode:match" aria-pressed="' + (atlasView.regexMode === 'match') + '">Highlight risky ("…")</button></div>' +
    '<label class="field" for="atlas-stash-regex">PoE2 Stash search regex <small>(' + built.length + ' / ' + built.limit + ' chars' +
    (built.overLimit ? ' · Over 250-char stash limit — ignore a few rules' : '') + ')</small></label>' +
    '<input id="atlas-stash-regex" type="text" readonly value="' + e(built.regex) + '" placeholder="Enable at least one risk rule above">' +
    (built.regex ? '<div class="actions controls">' + action('Copy stash regex', 'atlas-copy-regex', 'copy', !built.overLimit) + '</div>' : '') +
    '</details>'
}

export function atlasPage() {
  const character = activeCampaign(state)
  const selected = atlasRoutes.find(route => route.id === atlasView.route) ?? atlasRoutes[0]
  const count = (route: typeof selected) => route.steps.filter((_, index) => character.atlas?.includes(route.id + '-' + index)).length
  const total = atlasRoutes.reduce((sum, route) => sum + route.steps.length, 0)
  const completed = atlasRoutes.reduce((sum, route) => sum + count(route), 0)
  const overallPct = total ? Math.round((completed / total) * 100) : 0
  const selectedDone = count(selected)
  const selectedPct = selected.steps.length ? Math.round((selectedDone / selected.steps.length) * 100) : 0
  const nextMilestone = atlasRoutes.flatMap(route =>
    route.steps.map((step, index) => ({ route, step, id: route.id + '-' + index }))
  ).find(entry => !character.atlas?.includes(entry.id))
  const nextCard = nextMilestone
    ? '<div class="verdict-banner mt">' + icon('compass', 18) + '<div><div class="pill-row"><span class="pill is-accent">Next milestone</span>' +
      '<span class="pill is-muted">' + e(nextMilestone.route.name) + '</span></div><p>' + e(nextMilestone.step) + '</p></div>' +
      (nextMilestone.route.id !== selected.id ? action('Jump to route', 'atlas-route:' + nextMilestone.route.id, 'arrow') : '') + '</div>'
    : '<div class="verdict-banner is-good mt">' + icon('check', 18) + '<div><div class="pill-row"><span class="pill is-good">Atlas complete</span></div>' +
      '<p>All ' + total + ' listed milestones are checked off for ' + e(character.name) + '.</p></div></div>'
  const routeBadge = '<span class="pill' + (selectedDone === selected.steps.length ? ' is-good' : selectedDone > 0 ? ' is-accent' : ' is-muted') + '">' +
    selectedDone + ' / ' + selected.steps.length + '</span>'
  return '<section class="tool-banner atlas-banner"><div><h1>Atlas Desk</h1><p>Early Access 0.5.5 routes. Check your in-game quest for the next objective.</p></div>' +
    '<div class="atlas-progress"><strong>' + completed + ' / ' + total + '</strong><span>Milestones completed (' + overallPct + '%)</span>' +
    '<div class="progress-bar" role="progressbar" aria-label="Atlas milestones completed" aria-valuenow="' + completed +
    '" aria-valuemin="0" aria-valuemax="' + total + '"><div class="progress-fill" style="width:' + overallPct + '%"></div></div></div></section>' +
    nextCard +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('compass', 'Endgame routes') +
    '<label class="field" for="campaign-select">Character checklist</label><select id="campaign-select">' + state.campaigns.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === character.id ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
    '</select><div class="tool-records mt">' + atlasRoutes.map(route => {
      const done = count(route)
      const pillTone = done === route.steps.length ? ' is-good' : done > 0 ? ' is-accent' : ' is-muted'
      return '<button type="button" class="tool-record" data-action="atlas-route:' +
        route.id + '" aria-pressed="' + (route === selected) + '">' + icon(route.glyph, 19) + '<span><strong>' + e(route.name) +
        '</strong><small>' + done + ' / ' + route.steps.length + ' complete</small></span>' +
        '<span class="pill' + pillTone + '">' + done + ' / ' + route.steps.length + '</span>' + icon('chevron', 15) + '</button>'
    }).join('') +
    '</div><div class="actions controls"><button type="button" class="button" data-nav="guides">' + icon('journal', 16) +
    'Manage character checklists</button></div></section><section class="panel">' + panelTitle(selected.glyph, selected.name, routeBadge) +
    '<div class="progress-bar" role="progressbar" aria-label="' + e(selected.name + ' completion') + '" aria-valuenow="' + selectedDone +
    '" aria-valuemin="0" aria-valuemax="' + selected.steps.length + '"><div class="progress-fill" style="width:' + selectedPct + '%"></div></div>' +
    '<p class="muted mt">' + e(selected.start) + '</p>' +
    (selected.confirmInGame ? '<p class="callout">' + e('Needs in-game confirmation · ' + selected.confirmInGame) + '</p>' : '') +
    '<div class="atlas-checklist">' + selected.steps.map((step, index) => {
      const id = selected.id + '-' + index
      return '<label><input type="checkbox" data-atlas-step="' + id + '"' + (character.atlas?.includes(id) ? ' checked' : '') +
        '><span>' + e(step) + '</span></label>'
    }).join('') + '</div>' + (selected.items?.length ? '<div class="tool-divider"><h3>Entry items and drops</h3><div class="actions">' +
      selected.items.map(name => '<button type="button" class="button" data-action="database-find:' + e(encodeURIComponent(name)) + '">' +
        currencyLabel(name, true) + '</button>').join('') + '</div></div>' : '') +
    '<div class="actions controls">' + referenceAction('Return of the Ancients', 'https://pathofexile2.com/ancients') +
    referenceAction('0.5.5 patch notes', 'https://www.pathofexile.com/forum/view-thread/4000864') + '</div></section></div>' +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('shield', 'Map readiness') +
    '<form id="atlas-risk-form"><label class="field" for="atlas-copy">Waystone, Tablet, or modifier text</label><textarea id="atlas-copy" name="map" rows="4" maxlength="16000" placeholder="Paste the text copied from PoE2">' +
    e(atlasView.copy) + '</textarea><div class="actions controls"><button type="submit" class="button">' + icon('shield', 16) + 'Check modifiers</button>' +
    action('Use last inspected map', 'atlas-copy-last', 'copy') +
    (atlasView.copy.trim() ? action('Clear', 'atlas-clear-copy', 'close') : '') + '</div></form><div id="atlas-risk-result" aria-live="polite">' + atlasRisk() +
    '</div>' + atlasStashRegexPanel() + '</section><section class="panel">' + panelTitle('journal', 'Record a map attempt') + (state.session && !state.session.finishedAt ?
      '<p class="fine">Quick log</p><div class="quick-chips" role="group" aria-label="Quick map run presets">' +
      atlasQuickRuns.map(label => '<button type="button" class="chip" data-action="atlas-quick-run:' + e(label) + '">' + icon('plus', 13) + e(label) + '</button>').join('') +
      '</div><form id="atlas-run-form" class="mt"><label class="field" for="atlas-map-name">Map name and optional tier</label>' +
      '<input id="atlas-map-name" name="map" required maxlength="160" placeholder="Digsite · Tier 15"><div class="actions controls">' +
      '<button type="submit" class="button">' + icon('plus', 16) + 'Add to session</button></div></form><p class="fine">Recording in ' + e(state.session.name) + '.</p>' :
      '<p class="muted">Start a Session Journal entry to record maps here.</p>') +
    '<div class="actions controls"><button type="button" class="button" data-nav="journal">' + icon('journal', 16) +
    'Open Session Journal</button></div></section></div>'
}
