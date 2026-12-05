import type { PobGemChoice, PobSkillGroup } from '../intelligence'
import type { GemPowerRow, PlannerReport } from './api'

export type GemFilter = 'all' | 'lineage' | 'normal' | 'legacy'
export type GemSort = 'gain' | 'name'

/** Skills tab state kept across renders. */
export const skillsState = {
  /** Socket group whose support picker is open; 0 when closed. */
  picker: 0,
  metric: 'FullDPS',
  filter: 'all' as GemFilter,
  sort: 'gain' as GemSort,
  query: '',
  /** New skill group search and choice. */
  activeQuery: '',
  activeGem: '',
  activeLevel: 1,
}

/** Support ranking for one group, metric and report; any edit makes it stale. */
export const gemRank = {
  report: undefined as PlannerReport | undefined,
  group: 0,
  metric: '',
  base: 0,
  rows: [] as GemPowerRow[],
  /** Report whose ranking failed, so a failure is not retried on every render. */
  failed: undefined as PlannerReport | undefined,
}

/** PoB2 gem selector sort metrics (upstream `GemSelectControl` sort options). */
export const gemMetrics: [string, string][] = [
  ['FullDPS', 'Full DPS'], ['CombinedDPS', 'Combined DPS'], ['TotalDPS', 'Hit DPS'], ['AverageHit', 'Average hit'],
  ['TotalDot', 'DoT DPS'], ['BleedDPS', 'Bleed DPS'], ['IgniteDPS', 'Ignite DPS'], ['PoisonDPS', 'Poison DPS'],
  ['TotalEHP', 'Effective hit pool'],
]

export const gemFilters: [GemFilter, string][] = [['all', 'All'], ['lineage', 'Lineage'], ['normal', 'Non-lineage'], ['legacy', 'Legacy']]

export function rankFresh(report: PlannerReport, group: number, metric = skillsState.metric) {
  return gemRank.report === report && gemRank.group === group && gemRank.metric === metric
}

/** Ranked supports after the picker's filter, search and sort. */
export function supportTable(rows: GemPowerRow[], filter: GemFilter, sort: GemSort, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = rows.filter(row => {
    if (filter === 'lineage' && !row.lineage) return false
    if (filter === 'legacy' && !row.legacy) return false
    if (filter === 'normal' && (row.lineage || row.legacy)) return false
    const name = row.name.toLowerCase()
    return tokens.every(token => name.includes(token))
  })
  return sort === 'name'
    ? shown.sort((a, b) => a.name.localeCompare(b.name))
    : shown.sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name))
}

/** Percent change against the group's current value; undefined when the base is zero. */
export function percentChange(delta: number, base: number) {
  return Math.abs(base) > 1e-9 ? delta / Math.abs(base) * 100 : undefined
}

/**
 * PoB2 ties a skill group to a weapon set through its item slot: Weapon 1/2 are Set I,
 * the Swap slots Set II. Any other slot (or none) uses both sets.
 */
export function weaponSet(group: Pick<PobSkillGroup, 'slot'>) {
  if (!group.slot) return 0
  if (/^Weapon \d Swap$/.test(group.slot)) return 2
  if (/^Weapon \d$/.test(group.slot)) return 1
  return 0
}

/** Active skill gems for a new group, filtered by the search text. */
export function activeGems(library: PobGemChoice[], query: string, limit = 80) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return library.filter(gem => !gem.support && tokens.every(token => gem.name.toLowerCase().includes(token))).slice(0, limit)
}

/** Gem level and quality inputs accept what PoB2's gem editor accepts. */
export function validGemNumbers(level: number, quality: number) {
  return Number.isInteger(level) && level >= 1 && level <= 40 && Number.isInteger(quality) && quality >= 0 && quality <= 100
}
