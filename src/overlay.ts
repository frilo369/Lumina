import { guides, type Guide } from './guide'
import { readState } from './state'
import { icon, logo, eyebrow, action, empty, e } from './ui'
import { itemInspection } from './workbench'

export type OverlayTab = 'item' | 'field' | 'build'

const tabs = [
  { id: 'item', label: 'Item', glyph: 'sword' },
  { id: 'field', label: 'Field Guide', glyph: 'compass' },
  { id: 'build', label: 'Build', glyph: 'build' },
] as const

export function overlayBody(text: string | null, tab: OverlayTab, zone: string | null) {
  const saved = readState()
  const current = zone ? guides.find(guide => guide.zone.toLowerCase() === zone.toLowerCase()) : undefined
  const pinned = guides.filter(guide => saved.pinned.includes(guide.id) && guide !== current)
  const active = saved.build?.goals.filter(goal => !goal.done).slice(0, 4) ?? []
  const field = () => current || pinned.length ?
    (current ? guideCard(current) : '') + pinned.slice(0, 3).map(guideCard).join('') :
    empty('compass', 'No area reference', zone ? 'There is no curated card for ' + zone + '. Pin a guide to keep it here.' : 'Pin a guide in the dashboard or select Client.txt for area hints.')
  const build = () => active.length ?
    '<article class="panel peek"><h2>' + e(saved.build?.name) + '</h2>' + active.map(goal => '<div class="peek-row">' + icon('build', 15) +
      '<div><b>' + e(goal.label) + '</b><small>' + e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + '</small></div></div>').join('') + '</article>' :
    empty('build', saved.build ? 'All checkpoints complete' : 'No build checkpoints', 'Open Build Planner to add a checkpoint or import a build.')
  const inspection = tab === 'item' ? itemInspection(text) : undefined
  const content = tab === 'field' ? field() : tab === 'build' ? build() : inspection?.body ?? ''
  const footer = tab === 'field' ? action('Open Field Guide', 'overlay-page:guides', 'arrow', true) :
    tab === 'build' ? action('Open Build Planner', 'overlay-page:builds', 'arrow', true) :
    inspection?.valid ? action('Open Workbench', 'overlay-workbench', 'arrow', true) : action('Dismiss', 'close-overlay', 'close')
  return '<div class="overlay-panel"><header>' + logo + '<span>Lumina</span><button class="icon-button" aria-label="Close inspector" data-action="close-overlay">' +
    icon('close') + '</button></header><div class="overlay-tabs" aria-label="Overlay panels">' + tabs.map(link => '<button class="chip' + (tab === link.id ? ' active' : '') +
    '" data-action="overlay-tab:' + link.id + '" aria-pressed="' + (tab === link.id) + '">' + icon(link.glyph, 14) + e(link.label) + '</button>').join('') +
    '</div><div class="overlay-scroll">' + content + '</div><footer>' + footer + '</footer></div>'
}

function guideCard(guide: Guide) {
  return '<article class="panel peek">' + eyebrow(guide.group + ' · ' + guide.zone) + '<h2>' + e(guide.name) + '</h2><p>' + e(guide.summary) +
    '</p>' + (guide.reward ? '<p class="peek-reward">' + e(guide.reward) + '</p>' : '') + '</article>'
}
