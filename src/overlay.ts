import { guides, guidesForZone, type Guide } from './guide'
import { activeCampaign, readState } from './state'
import { icon, logo, eyebrow, action, amount, empty, e, safeItem, referenceAction } from './ui'
import { itemInspection, overlayComparison } from './item-card'
import { catalogLine, marketMessage, quoteLine, snapshotTime } from './item-insight-lines'
import { isBaselineSlot, type BaselineSlot } from './gear'
import { isStale, type EconomySnapshot, type ItemInsight } from './intelligence'
import { ninjaReference, poe2dbItemReference } from './references'
import { currencyGroups, currencySprite } from './currency-catalog'
import { currencyLabel } from './currency-view'

export type OverlayTab = 'item' | 'currency' | 'field' | 'build'
export type OverlayInsight = ItemInsight

export function overlayPrice(insight?: OverlayInsight) {
  const market = insight?.market
  if (market?.estimate) return '<div class="overlay-comparison">' + quoteLine(market.estimate) + '</div>'
  return market?.category && ['uncached', 'no-match', 'missing-level', 'unavailable'].includes(market.status)
    ? '<p class="fine overlay-price-note">' + e(marketMessage(market)) + '</p>' : ''
}

export function overlayCatalog(insight?: OverlayInsight) {
  const market = insight?.market
  const link = market?.category ? ninjaReference(market.league, market.category, market.estimate?.quote) : undefined
  return catalogLine(insight?.catalog) + (link ? '<div class="actions overlay-links">' + referenceAction(link.label, link.url) + '</div>' : '')
}

export function overlayCurrencyCopy(text: string | null, insight?: OverlayInsight) {
  const item = text ? safeItem(text) : undefined
  if (!item || (item.rarity !== 'Currency' && currencySprite(item.name) === undefined)) return ''
  return '<section class="panel peek"><h2>' + currencyLabel(item.name, true) + '</h2>' + overlayPrice(insight) + '</section>'
}

export function overlayCurrencyPrices(snapshot?: EconomySnapshot | null) {
  if (snapshot === undefined) return '<p class="fine" role="status">Checking saved prices…</p>'
  if (!snapshot?.quotes.length) return '<p class="fine">Load market estimates in Exchange to see saved prices here.</p>'
  return '<details class="currency-group"><summary>Saved prices · ' + e(snapshot.league) + '</summary><p class="fine">poe.ninja · ' +
    e(snapshotTime(snapshot.observed_at)) + (isStale(snapshot) ? ' · Stale' : '') + ' · In ' + currencyLabel(snapshot.primary_name, true) +
    '</p><ul class="currency-rows">' + snapshot.quotes.map(quote =>
      '<li>' + currencyLabel(quote.name, true) + '<span>≈ ' + e(amount(quote.price)) + '</span></li>').join('') + '</ul></details>'
}

export function switchOverlayBaseline(root: HTMLElement, text: string | null, saved: ReturnType<typeof readState>, target: string) {
  const slot = Number(target)
  const panel = root.querySelector('#overlay-baseline')
  const item = text && safeItem(text)
  if (!panel || !item || !isBaselineSlot(slot)) return undefined
  panel.innerHTML = overlayComparison(item, saved, slot)
  panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  return slot
}

const tabs = [
  { id: 'item', label: 'Item', glyph: 'sword' },
  { id: 'currency', label: 'Currency', glyph: 'coins' },
  { id: 'field', label: 'Field Guide', glyph: 'compass' },
  { id: 'build', label: 'Build', glyph: 'build' },
] as const

export function overlayBody(text: string | null, tab: OverlayTab, zone: string | null, saved = readState(),
  insight?: OverlayInsight, slot?: BaselineSlot, currency?: EconomySnapshot | null) {
  const campaign = activeCampaign(saved)
  const field = () => {
    const current = guidesForZone(zone ?? '')
    const pinned = guides.filter(guide => saved.pinned.includes(guide.id) && !current.includes(guide))
    const relevant = [...current, ...pinned].slice(0, 4)
    if (!relevant.length) return empty('compass', 'No area reference', zone ? 'There is no curated card for ' + zone + '. Pin a guide to keep it here.' : 'Pin a guide in the dashboard or select Client.txt for area hints.')
    return '<div class="guide-character">' + e(campaign.name) + '</div>' + relevant.map(guide => guideCard(guide, campaign.checked.includes(guide.id))).join('')
  }
  const active = tab === 'build' ? saved.build?.goals.filter(goal => !goal.done).slice(0, 4) ?? [] : []
  const build = () => active.length ?
    '<article class="panel peek"><h2>' + e(saved.build?.name) + '</h2>' + active.map(goal => '<div class="peek-row">' + icon('build', 15) +
      '<div><b>' + e(goal.label) + '</b><small>' + e(goal.category) + (goal.level ? ' · Level ' + e(goal.level) : '') + '</small></div></div>').join('') + '</article>' :
    empty('build', saved.build ? 'All checkpoints complete' : 'No build checkpoints', 'Open Build Planner to add a checkpoint or import a build.')
  const inspection = tab === 'item' ? itemInspection(text, saved, slot) : undefined
  const currencies = () => '<div id="overlay-currency-copy">' + overlayCurrencyCopy(text, insight) + '</div>' +
    '<div id="overlay-currency-prices">' + overlayCurrencyPrices(currency) + '</div>' +
    currencyGroups.map(([group, items]) => '<details class="currency-group"' + (group === 'Currency' ? ' open' : '') +
      '><summary>' + e(group) + '</summary><ul class="currency-rows">' + items.map(([name]) => '<li>' + currencyLabel(name) + '</li>').join('') +
      '</ul></details>').join('')
  const content = tab === 'currency' ? currencies() : tab === 'field' ? field() : tab === 'build' ? build() :
    '<div id="overlay-price">' + overlayPrice(insight) + '</div>' + (inspection?.body ?? '') +
    '<div id="overlay-catalog">' + overlayCatalog(insight) + '</div>'
  const footer = tab === 'currency' ? action('Open Exchange', 'overlay-page:exchange', 'arrow', true) :
    tab === 'field' ? action('Open Field Guide', 'overlay-page:guides', 'arrow', true) :
    tab === 'build' ? action('Open Build Planner', 'overlay-page:builds', 'arrow', true) :
    inspection?.item ? referenceAction('PoE2DB', poe2dbItemReference(inspection.item, insight?.catalog)) +
      action('Open Workbench', 'overlay-workbench', 'arrow', true) : action('Dismiss', 'close-overlay', 'close')
  return '<div class="overlay-panel"><header>' + logo + '<div class="overlay-brand"><strong>Lumina</strong><small>Inspector</small></div><button class="icon-button" aria-label="Close inspector" data-action="close-overlay">' +
    icon('close') + '</button></header><div class="overlay-tabs" role="group" aria-label="Overlay panels">' + tabs.map(link => '<button class="chip' + (tab === link.id ? ' active' : '') +
    '" data-action="overlay-tab:' + link.id + '" aria-pressed="' + (tab === link.id) + '">' + icon(link.glyph, 14) + e(link.label) + '</button>').join('') +
    '</div><div class="overlay-scroll">' + content + '</div><footer>' + footer + '</footer></div>'
}

function guideCard(guide: Guide, claimed: boolean) {
  return '<article class="panel peek">' + eyebrow(guide.group + ' · ' + guide.zone) + '<h2>' + e(guide.name) + '</h2><p>' + e(guide.summary) +
    '</p>' + (guide.reward ? '<p class="peek-reward">' + e(guide.reward) + ' · ' + (claimed ? 'Claimed' : 'Unclaimed') + '</p>' : '') + '</article>'
}
