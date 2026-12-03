import { comparisonProblem, isComparableGear, itemDifference, type Item } from './items'
import { preferredBaseline, type AppState } from './state'
import { baselineLabel, matchingBaselines, sameItemText, type BaselineSlot } from './gear'
import { checkUpgrade } from './upgrade'
import { e, empty, eyebrow, safeItem } from './ui'
import { findMapRisks, isMapItem } from './map-risk'
import { currencyLabel } from './currency-view'

export function itemCard(item: Item, compact = false) {
  const props = Object.entries(item.properties).slice(0, compact ? 5 : 16)
  const requirements = Object.entries(item.requirements).map(([key, value]) => e(key) + ' ' + e(value)).join(' · ')
  return '<article class="item-card"><div class="item-title ' + e(item.rarity.toLowerCase()) + '">' + eyebrow(item.rarity + ' · ' + item.itemClass) + '<h2>' +
    currencyLabel(item.name, item.rarity === 'Currency') + '</h2>' + (item.base && item.name !== item.base ? '<p>' + currencyLabel(item.base) + '</p>' : '') + '</div>' +
    (item.itemLevel || item.flags.length ? '<div class="item-meta">' + (item.itemLevel ? '<span>Item level ' + e(item.itemLevel) + '</span>' : '') + item.flags.map(flag => '<span class="tag">' + e(flag) + '</span>').join('') + '</div>' : '') +
    (props.length || item.weaponDps ? '<div class="item-props">' + props.map(([key, value]) => '<div><span>' + e(key) + '</span><b>' + e(value) + '</b></div>').join('') + (item.weaponDps ? '<div><span>' + (item.properties['Reload Time'] ? 'Weapon DPS before reload' : 'Weapon DPS') + '</span><b>' + e(Number(item.weaponDps.toFixed(2))) + '</b></div>' : '') + '</div>' : '') +
    (item.modifiers.length ? '<ul class="mod-list">' + item.modifiers.slice(0, compact ? 10 : 40).map(modifier => '<li>' + e(modifier) + '</li>').join('') + '</ul>' : '') +
    (requirements && !compact ? '<div class="item-meta"><span>Requires ' + requirements + '</span></div>' : '') + '</article>'
}

export function mapRiskDetails(lines: string[]) {
  const risks = findMapRisks(lines)
  return risks.length ? '<div class="risk-list">' + risks.map(rule => '<article><strong>' + e(rule.text) + '</strong><small>' +
    e(rule.line) + '</small><p>' + e(rule.explanation) + '</p></article>').join('') + '</div>' :
    '<p class="callout">No supported risk patterns matched. Review the full modifiers before opening the map.</p>'
}

export function itemInspection(text: string | null, saved: AppState, slot?: BaselineSlot) {
  const item = text ? safeItem(text) : undefined
  if (!item) return { body: empty('crosshair', 'Copy an item first', 'Hover an item and press Ctrl+C in PoE2. Use the Lumina shortcut again.') }
  const risks = isMapItem(item) ? findMapRisks(item.modifiers) : undefined
  const warning = risks?.length ? '<div class="overlay-comparison map-risk-warning"><b>Map risks</b>' +
    risks.map(risk => '<small>' + e(risk.text) + '</small>').join('') + '</div>' : ''
  return { item, body: warning + itemCard(item, true) + '<div id="overlay-baseline">' + overlayComparison(item, saved, slot) + '</div>' }
}

export function overlayComparison(item: Item, saved: AppState, slot?: BaselineSlot) {
  if (!isComparableGear(item)) return ''
  const choices = matchingBaselines(saved.gear, item)
  const match = choices.find(entry => entry.slot === slot) ?? preferredBaseline(saved, item)
  const baseline = match && safeItem(match.text)
  if (!match || !baseline) return ''
  const controls = choices.length > 1 ? '<div class="chips overlay-slots" role="group" aria-label="Compare with saved gear">' + choices.map(entry =>
    '<button type="button" class="chip' + (entry === match ? ' active' : '') + '" data-action="overlay-baseline:' + entry.slot +
    '" aria-pressed="' + (entry === match) + '" aria-label="Compare with ' + e(baselineLabel(entry)) + '">Slot ' + entry.slot + '</button>').join('') + '</div>' : ''
  const heading = '<div class="overlay-comparison"><b>' + e(baselineLabel(match)) + '</b>'
  const problem = comparisonProblem(item, baseline)
  if (problem || sameItemText(baseline.raw, item.raw)) {
    return controls ? controls + heading + '<small>' + e(problem ?? 'Same copied item') + '</small></div>' : ''
  }
  const gaps = checkUpgrade(item, baseline, match.thresholds).filter(row => row.gap === undefined || row.gap > 0 || (row.equipGap ?? 0) > 0)
  const differences = itemDifference(item, baseline).filter(row => row.delta !== 0).slice(0, 3)
  const lines = gaps.length ? gaps.slice(0, 3).map(row => row.key + (row.equipGap ? ' · equip short ' + row.equipGap : row.gap === undefined ? ' · uncertain' : ' · short ' + row.gap + row.unit)) : differences.map(row => row.key + ' · ' + (row.delta > 0 ? '+' : '') + Number(row.delta.toFixed(2)) + row.unit)
  if (!lines.length) return controls ? controls + heading + '<small>No differences in comparable stats</small></div>' : ''
  return controls + heading + (gaps.length ? '<small>Review build thresholds</small>' : '') +
    lines.map(line => '<small>' + e(line) + '</small>').join('') + '</div>'
}
