import { activeMap } from './map-runs'
import { legacyWorkspaces } from './workspace-policy'
import { isMapItem, summarizeMapRisks } from './map-risk'
import { itemStatHighlights, mapRiskDetails, waystoneName } from './item-card'
import { action, e, icon, safeItem } from './ui'
import type { AppState } from './state'

export type BatchOrder = 'risk' | 'tier' | 'rarity' | 'original'
export type BatchFilter = 'all' | 'high' | 'caution' | 'clear' | 'unknown'
const maxCopies = 24
export const batchSettings: { order: BatchOrder; filter: BatchFilter } = { order: 'risk', filter: 'all' }

export function readMapCopies(text: string, ignored: string[], order: BatchOrder = 'risk') {
  if (text.length > 65_536) return { error: 'Use up to 65,536 characters per batch.' }
  const copies = text.trim().split(/\r?\n(?=[ \t]*Item Class:)/i)
  if (copies.length > maxCopies) return { error: 'Check up to ' + maxCopies + ' copied items at a time.' }
  const rows = copies.map((raw, index) => {
    const item = safeItem(raw.trim())
    const reason = !item ? 'Incomplete item copy' : !isMapItem(item) ? 'Different item class · ' + item.itemClass
      : item.flags.includes('Unidentified') ? 'Unidentified · identify in game first'
      : !item.modifiers.length && item.rarity !== 'Normal' ? 'No readable modifiers' : ''
    const summary = !reason && item ? summarizeMapRisks(item.modifiers, ignored) : undefined
    const stats = item && summary ? itemStatHighlights(item) : []
    const stat = (key: string) => {
      const raw = stats.find(s => s.label === key)?.value
      return raw ? Number.parseFloat(raw.replace(/^T/, '')) : -1
    }
    return { raw, index, item, reason, summary, stats, tier: stat('Waystone Tier'), rarity: stat('Item Rarity') }
  })
  rows.sort((a, b) => {
    if (order === 'original') return a.index - b.index
    if (!a.summary || !b.summary) return Number(!!b.summary) - Number(!!a.summary)
    if (order === 'tier' || order === 'rarity') return b[order] - a[order]
    return a.summary.highCount - b.summary.highCount || a.summary.cautionCount - b.summary.cautionCount ||
      a.summary.ignoredRisks.length - b.summary.ignoredRisks.length || b.tier - a.tier || a.index - b.index
  })
  return { rows }
}

export function mapChecks(text: string, saved: AppState) {
  if (!/^(?:Item Class|Rarity):/im.test(text)) {
    if (/(?:^|\n)\s*Unidentified\s*(?:\n|$)/i.test(text)) return '<p class="callout">Identify this item in game to check its modifiers.</p>'
    return mapRiskDetails(text.split(/\r?\n/), saved.ignoredMapRisks)
  }
  const { rows, error } = readMapCopies(text, saved.ignoredMapRisks, batchSettings.order)
  if (!rows) return '<p class="callout error">' + e(error) + '</p>'
  const batch = rows.length > 1
  const high = rows.filter(row => row.summary?.level === 'high').length
  const caution = rows.filter(row => row.summary?.level === 'caution').length
  const unknown = rows.filter(row => !row.summary).length
  const clear = rows.length - high - caution - unknown
  const running = legacyWorkspaces.journal && activeMap(saved.session)
  const filter = batch ? batchSettings.filter : 'all'
  const filterChip = (id: BatchFilter, label: string, tone: string) =>
    '<button type="button" class="pill chip' + (tone ? ' ' + tone : '') + (filter === id ? ' active' : '') +
    '" data-action="batch-filter:' + id + '" aria-pressed="' + (filter === id) + '">' + e(label) + '</button>'
  const visibleRows = filter === 'all' ? rows : rows.filter(row =>
    filter === 'unknown' ? !row.summary
      : filter === 'clear' ? Boolean(row.summary && row.summary.level !== 'high' && row.summary.level !== 'caution')
      : row.summary?.level === filter)
  const heading = batch ? '<div class="batch-head"><strong>' + rows.length + ' copies</strong>' +
    '<select id="batch-order" aria-label="Sort copied maps">' +
    [['risk', 'Fewest flags'], ['tier', 'Highest tier'], ['rarity', 'Highest item rarity'], ['original', 'Paste order']].map(([id, label]) =>
      '<option value="' + id + '"' + (batchSettings.order === id ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></div><div class="pill-row" role="group" aria-label="Filter copied maps">' +
    filterChip('all', 'All (' + rows.length + ')', '') +
    filterChip('high', high + ' high risk', 'is-danger') +
    filterChip('caution', caution + ' caution', 'is-warn') +
    filterChip('clear', clear + ' no active flags', 'is-muted') +
    filterChip('unknown', unknown + ' unchecked', 'is-muted') +
    '</div><p class="fine">No flags means none of your enabled rules matched. It is not a safety guarantee.</p>' : ''
  return '<div class="stone-batch">' + heading + (visibleRows.length ? visibleRows.map(({ item, index, summary, stats, reason }) => {
    const prefix = batch ? '<small>#' + (index + 1) + '</small>' : ''
    const name = e(item?.name ?? 'Copy ' + (index + 1))
    if (!item || !summary) return '<div class="stone-unknown">' + prefix + '<b>' + name + '</b><small>' + e(reason) + '</small></div>'
    const colour = summary.level === 'high' ? 'is-danger' : summary.level === 'caution' ? 'is-warn' : 'is-muted'
    const title = '<div class="stone-heading">' + prefix + '<b>' + name + '</b>' +
      (batch ? '<span class="pill ' + colour + '">' + (summary.risks.length ? summary.verdict : 'No flags') + '</span>' : '') +
      '<small>' + stats.map(stat => e(stat.value) + (stat.label === 'Waystone Tier' ? '' : ' ' + e(stat.label))).join(' · ') +
      (summary.ignoredRisks.length ? ' · ' + summary.ignoredRisks.length + ' ignored' : '') + '</small></div>'
    const leadRisk = batch && [...summary.risks].sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'))[0]
    const keyRisk = leadRisk ? '<small class="stone-lead-risk">Matched: ' + e(leadRisk.line) + '</small>' : ''
    const track = legacyWorkspaces.journal && waystoneName(item) ? action(running ? 'Start next map' : saved.session && !saved.session.finishedAt ? 'Start this map' : 'Start session & map', 'track-stone:' + index, 'clock') : ''
    const details = '<div class="stone-body">' + mapRiskDetails(item.modifiers, saved.ignoredMapRisks) +
      (item.modifiers.length ? '<details><summary>All modifier lines</summary><p>' + item.modifiers.map(e).join('<br>') + '</p></details>' : '') +
      '<div class="actions controls">' + track + (batch ? action('Copy item', 'copy-stone:' + index, 'copy') : '') + '</div></div>'
    return batch ? '<div class="stone-row-wrap"><details class="stone-row"><summary><div>' + title + keyRisk + '</div>' + icon('chevron', 15) + '</summary>' + details + '</details>' +
      '<button type="button" class="button stone-quick-copy" data-action="copy-stone:' + index + '" title="Copy ' + name + '" aria-label="Copy ' + name + '">' + icon('copy', 14) + '<span>Copy</span></button></div>' : title + details
  }).join('') : '<p class="fine">No copies match the selected risk filter.</p>') + '</div>'
}
