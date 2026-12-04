import { atlasRoutes } from './atlas'
import { currencyLabel } from './currency-view'
import { mapRiskDetails } from './item-card'
import { isMapItem } from './map-risk'
import { activeCampaign, state } from './state'
import { action, e, icon, panelTitle, referenceAction, safeItem } from './ui'

export const atlasView = { route: 'fortress', copy: '', checkedCopy: false }

export function atlasRisk() {
  const text = atlasView.copy.trim()
  if (!atlasView.checkedCopy || !text) return ''
  const item = safeItem(text)
  if (item && !isMapItem(item)) return '<p class="callout error">That item is in ' + e(item.itemClass) +
    '. Paste a Waystone, Tablet, or individual modifier lines.</p>'
  return (item ? '<p class="fine">' + currencyLabel(item.name) + '</p>' : '') + mapRiskDetails(item?.modifiers ?? text.split(/\r?\n/))
}

export function atlasPage() {
  const character = activeCampaign(state)
  const selected = atlasRoutes.find(route => route.id === atlasView.route) ?? atlasRoutes[0]
  const count = (route: typeof selected) => route.steps.filter((_, index) => character.atlas?.includes(route.id + '-' + index)).length
  const total = atlasRoutes.reduce((sum, route) => sum + route.steps.length, 0)
  const completed = atlasRoutes.reduce((sum, route) => sum + count(route), 0)
  return '<section class="tool-banner atlas-banner"><div><h1>Atlas Desk</h1><p>Early Access 0.5.5 routes. Check your in-game quest for the next objective.</p></div>' +
    '<div class="atlas-progress"><strong>' + completed + ' / ' + total + '</strong><span>Milestones completed</span>' +
    '<progress value="' + completed + '" max="' + total + '" aria-label="Atlas milestones completed"></progress></div></section>' +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('compass', 'Endgame routes') +
    '<label class="field" for="campaign-select">Character checklist</label><select id="campaign-select">' + state.campaigns.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === character.id ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
    '</select><div class="tool-records mt">' + atlasRoutes.map(route => '<button type="button" class="tool-record" data-action="atlas-route:' +
      route.id + '" aria-pressed="' + (route === selected) + '">' + icon(route.glyph, 19) + '<span><strong>' + e(route.name) +
      '</strong><small>' + count(route) + ' / ' + route.steps.length + ' complete</small></span>' + icon('chevron', 15) + '</button>').join('') +
    '</div><div class="actions controls"><button type="button" class="button" data-nav="guides">' + icon('journal', 16) +
    'Manage character checklists</button></div></section><section class="panel">' + panelTitle(selected.glyph, selected.name) +
    '<p class="muted">' + e(selected.start) + '</p><div class="atlas-checklist">' + selected.steps.map((step, index) => {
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
    action('Use last inspected map', 'atlas-copy-last', 'copy') + '</div></form><div id="atlas-risk-result" aria-live="polite">' + atlasRisk() +
    '</div></section><section class="panel">' + panelTitle('journal', 'Record a map attempt') + (state.session && !state.session.finishedAt ?
      '<form id="atlas-run-form"><label class="field" for="atlas-map-name">Map name and optional tier</label>' +
      '<input id="atlas-map-name" name="map" required maxlength="160" placeholder="Digsite · Tier 15"><div class="actions controls">' +
      '<button type="submit" class="button">' + icon('plus', 16) + 'Add to session</button></div></form><p class="fine">Recording in ' + e(state.session.name) + '.</p>' :
      '<p class="muted">Start a Session Journal entry to record maps here.</p>') +
    '<div class="actions controls"><button type="button" class="button" data-nav="journal">' + icon('journal', 16) +
    'Open Session Journal</button></div></section></div>'
}
