import type { PobNode } from '../intelligence'
import type { NodePowerRow, PlannerReport, TreeGeometry, TreeNode } from './api'
import { headlineDps } from './store'

/** Passive tree tab state kept across renders. */
export const treeState = {
  query: '',
  /** Index of the search match the camera last moved to. */
  matchCursor: -1,
  /** Attribute chosen for PoE2 attribute nodes: 1 Strength, 2 Dexterity, 3 Intelligence. */
  attribute: 1 as 1 | 2 | 3,
  sigma: false,
  fullscreen: false,
  heat: false,
  /** Jewel radius rings around socketed jewels. */
  rings: true,
  /** Combined offence/defence view when no single metric is chosen. */
  heatSide: 'offence' as 'offence' | 'defence' | 'both',
  powerOpen: false,
  powerFilter: 'untaken' as PowerFilter,
  powerSort: 'per' as PowerSort,
  /** Another build's allocated passives, drawn as rings to show where the two trees differ. */
  compare: undefined as { name: string; nodes: Set<number>; source: object } | undefined,
}

export type PowerFilter = 'untaken' | 'notable' | 'keystone' | 'small' | 'taken'
export type PowerSort = 'value' | 'per' | 'name' | 'points'

/** Node power for one report; a new report (any edit) makes it stale. */
export const power = {
  report: undefined as PlannerReport | undefined,
  metric: '',
  rows: [] as NodePowerRow[],
}

export const attributeNames = ['Strength', 'Dexterity', 'Intelligence'] as const

/** PoB2 node power metrics that apply to passives (upstream `data.powerStatList`). */
export const powerMetrics: [string, string][] = [
  ['', 'Offence and defence'], ['FullDPS', 'Full DPS'], ['CombinedDPS', 'Combined DPS'], ['TotalDPS', 'Hit DPS'],
  ['AverageDamage', 'Average hit'], ['Speed', 'Attack/cast speed'], ['TotalDot', 'DoT DPS'], ['BleedDPS', 'Bleed DPS'],
  ['IgniteDPS', 'Ignite DPS'], ['PoisonDPS', 'Poison DPS'], ['CritChance', 'Crit chance'], ['Life', 'Life'],
  ['EnergyShield', 'Energy Shield'], ['Mana', 'Mana'], ['Spirit', 'Spirit'], ['Armour', 'Armour'], ['Evasion', 'Evasion'],
  ['TotalEHP', 'Effective hit pool'], ['SecondMinimalMaximumHitTaken', 'Max hit taken'], ['BlockChance', 'Block chance'],
  ['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence'], ['EffectiveMovementSpeedMod', 'Movement speed'],
]

export const nodeKindLabel = (kind?: string, attribute?: boolean) =>
  attribute ? 'Attribute' : kind === 'Keystone' ? 'Keystone' : kind === 'Notable' ? 'Notable' : kind === 'Socket' ? 'Jewel socket' :
    kind === 'ClassStart' ? 'Class start' : kind === 'AscendClassStart' ? 'Ascendancy start' : 'Passive'

/** Nodes a click can allocate or refund. */
export const editableNode = (node: Pick<TreeNode, 'kind'>) => node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart'

/** Per-report node state from the session report, keyed by numeric id. */
export function nodeStates(report: PlannerReport) {
  const states = new Map<number, PobNode>()
  for (const node of report.tree_nodes) states.set(Number(node.id), node)
  return states
}

/** Ascendancies drawn for this class, with the active one first. */
export function visibleAscendancies(report: PlannerReport) {
  const names = report.ascendancies.choices.map(row => row.name).filter(name => name && name !== 'None')
  return { active: report.ascendancy && report.ascendancy !== 'None' ? report.ascendancy : '', names: new Set(names) }
}

/** Unallocated nodes one step from an allocated node. */
export function frontier(geometry: TreeGeometry, allocated: Set<number>) {
  const result = new Set<number>()
  for (const node of geometry.nodes) {
    if (!allocated.has(node.id)) continue
    for (const id of node.edges) if (!allocated.has(id)) result.add(id)
  }
  return result
}

/** Search tokens match a node's name, kind and modifier lines. */
export function searchTree(geometry: TreeGeometry, states: Map<number, PobNode>, query: string, shown: (node: TreeNode) => boolean) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return geometry.nodes.filter(node => {
    if (!shown(node) || node.kind === 'ClassStart' || node.kind === 'AscendClassStart') return false
    const state = states.get(node.id)
    const text = [state?.name ?? node.name, node.kind ?? '', ...(state?.lines ?? node.lines ?? [])].join(' ').toLowerCase()
    return tokens.every(token => text.includes(token))
  }).sort((a, b) => Number(b.kind === 'Keystone') - Number(a.kind === 'Keystone') || Number(b.kind === 'Notable') - Number(a.kind === 'Notable') ||
    a.name.localeCompare(b.name))
}

const numberPattern = /[+-]?\d+(?:\.\d+)?/g

/**
 * Totals for the allocated modifier lines: lines that differ only in their numbers are summed,
 * so three "10% increased Projectile Damage" read "30% increased Projectile Damage".
 */
export function sumLines(lines: string[]) {
  const groups = new Map<string, { values: number[]; count: number; signed: boolean[]; decimals: number[] }>()
  const order: string[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const numbers = line.match(numberPattern) ?? []
    const template = line.replace(numberPattern, '#')
    const group = groups.get(template)
    if (!group) {
      order.push(template)
      groups.set(template, { values: numbers.map(Number), count: 1, signed: numbers.map(text => /^[+-]/.test(text)),
        decimals: numbers.map(text => text.split('.')[1]?.length ?? 0) })
    } else {
      group.count++
      numbers.forEach((text, index) => {
        group.values[index] += Number(text)
        group.decimals[index] = Math.max(group.decimals[index], text.split('.')[1]?.length ?? 0)
      })
    }
  }
  return order.map(template => {
    const group = groups.get(template)!
    let index = 0
    const text = template.replace(/#/g, () => {
      const value = group.values[index]
      const shown = Number(value.toFixed(group.decimals[index]))
      const signed = group.signed[index++] && shown >= 0 ? '+' + shown : String(shown)
      return signed
    })
    return { text, count: group.count }
  }).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
}

/** Allocated modifier lines from the report, ascendancy and keystones included. */
export function allocatedLines(report: PlannerReport) {
  return report.tree_nodes.filter(node => node.allocated && node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart')
    .flatMap(node => node.lines ?? [])
}

/** Headline stats a hover preview reports, in display order. */
export const previewKeys: [string, string, number?][] = [
  ['dps', 'DPS'], ['Life', 'Life', 0], ['EnergyShield', 'Energy Shield', 0], ['Mana', 'Mana', 0], ['TotalEHP', 'EHP', 0],
  ['Str', 'Strength', 0], ['Dex', 'Dexterity', 0], ['Int', 'Intelligence', 0], ['Armour', 'Armour', 0], ['Evasion', 'Evasion', 0],
  ['FireResist', 'Fire res.', 0], ['ColdResist', 'Cold res.', 0], ['LightningResist', 'Lightning res.', 0], ['ChaosResist', 'Chaos res.', 0],
  ['Spirit', 'Spirit', 0], ['EffectiveMovementSpeedMod', 'Move speed'],
]

/** Stats that change between the build and a preview. */
export function previewDeltas(before: Record<string, number>, after: Record<string, number>) {
  return previewKeys.flatMap(([key, label, digits]) => {
    const was = key === 'dps' ? headlineDps(before) : before[key]
    const now = key === 'dps' ? headlineDps(after) : after[key]
    if (!Number.isFinite(was) || !Number.isFinite(now) || Math.abs(now! - was!) < 0.005) return []
    const percent = key === 'dps' && Math.abs(was!) > 0.0001 ? (now! - was!) / Math.abs(was!) * 100 : undefined
    return [{ key, label, delta: now! - was!, percent, digits }]
  })
}

/** Value used by the heatmap and the power report for one row. */
export function powerValue(row: NodePowerRow, metric: string, side = treeState.heatSide) {
  if (metric) return row.path ?? row.single ?? 0
  const offence = row.offence ?? 0
  const defence = row.defence ?? 0
  return side === 'offence' ? offence : side === 'defence' ? defence : offence + defence
}

/** Rows for the power report table after its filter and sort. */
export function powerTable(rows: NodePowerRow[], metric: string, filter: PowerFilter, sort: PowerSort) {
  const filtered = rows.filter(row => {
    if (filter === 'taken') return row.alloc
    if (row.alloc) return false
    if (filter === 'notable') return row.kind === 'Notable'
    if (filter === 'keystone') return row.kind === 'Keystone'
    if (filter === 'small') return row.kind !== 'Notable' && row.kind !== 'Keystone'
    return true
  })
  const value = (row: NodePowerRow) => powerValue(row, metric)
  const per = (row: NodePowerRow) => value(row) / Math.max(1, row.distance)
  const sorted = [...filtered]
  if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name))
  else if (sort === 'points') sorted.sort((a, b) => a.distance - b.distance || value(b) - value(a))
  else if (sort === 'value') sorted.sort((a, b) => filter === 'taken' ? value(a) - value(b) : value(b) - value(a))
  else sorted.sort((a, b) => filter === 'taken' ? per(a) - per(b) : per(b) - per(a))
  return sorted
}
