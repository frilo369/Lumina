import type { PobNode } from '../intelligence'
import type { NodePowerRow, PlannerReport, TreeGeometry, TreeNode } from './api'
import { headlineDps } from './store'

/** Passive tree tab state kept across renders. */
export const treeState = {
  query: '',
  /** Index of the search match the camera last moved to. */
  matchCursor: -1,
  /** Node currently selected for keyboard inspection (persists across recalculation and undo). */
  selectedNode: undefined as number | undefined,
  /** Restores focus to the selected node's action button after async tree remount (allocate/refund/undo). */
  restoreInspectorFocus: false,
  /** Attribute chosen for PoE2 attribute nodes: 1 Strength, 2 Dexterity, 3 Intelligence. */
  attribute: 1 as 1 | 2 | 3,
  allocMode: 0 as 0 | 1 | 2 | 3,
  sigma: false,
  fullscreen: false,
  heat: false,
  heatMode: 'per' as 'per' | 'total',
  heatTaken: true,
  quickFilter: '',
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
  measuring: false,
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
export const editableNode = (node: Pick<TreeNode, 'kind'>) =>
  node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart' && node.kind !== 'Mastery'

export function weaponSetEligible(node: TreeNode) {
  return editableNode(node) && !node.ascendancy && !node.contains_socket && node.kind !== 'Keystone' && node.kind !== 'Socket'
}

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

const pathIndexes = new WeakMap<TreeGeometry, Map<number, TreeNode>>()

/** Immediate geometry-only path. The engine still decides the actual allocation and its cost. */
export function shortestPathToNode(geometry: TreeGeometry, allocated: Set<number>, targetId: number, shown: (node: TreeNode) => boolean): number[] {
  if (allocated.has(targetId)) return []
  let byId = pathIndexes.get(geometry)
  if (!byId) {
    byId = new Map(geometry.nodes.map(node => [node.id, node]))
    pathIndexes.set(geometry, byId)
  }
  const target = byId.get(targetId)
  if (!target || !shown(target)) return []
  const queue: TreeNode[] = []
  const previous = new Map<number, number | undefined>()
  for (const id of allocated) {
    const node = byId.get(id)
    if (!node || !shown(node)) continue
    queue.push(node)
    previous.set(id, undefined)
  }
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index]
    for (const id of node.edges) {
      if (previous.has(id)) continue
      const next = byId.get(id)
      if (!next || !shown(next)) continue
      previous.set(id, node.id)
      if (id === targetId) {
        const path: number[] = []
        for (let step: number | undefined = id; step !== undefined && !allocated.has(step); step = previous.get(step)) path.push(step)
        return path.reverse()
      }
      queue.push(next)
    }
  }
  return []
}

export const TREE_QUICK_FILTERS = [
  { label: 'Keystones', short: 'Keystones', query: 'kind:keystone' },
  { label: 'Notables', short: 'Notables', query: 'kind:notable' },
  { label: 'Life', short: 'Life', query: 'life' },
  { label: 'Energy Shield', short: 'ES', query: 'energy shield' },
  { label: 'Resistance', short: 'Resists', query: 'resist' },
  { label: 'Crit', short: 'Crit', query: 'crit' },
  { label: 'Speed', short: 'Speed', query: 'speed' },
  { label: 'Spirit', short: 'Spirit', query: 'spirit' },
  { label: 'Jewel', short: 'Jewels', query: 'kind:socket' },
] as const

/** Search tokens match a node's name, kind and modifier lines. */
export function searchTree(geometry: TreeGeometry, states: Map<number, PobNode>, query: string, shown: (node: TreeNode) => boolean) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return geometry.nodes.filter(node => {
    if (!shown(node) || node.kind === 'ClassStart' || node.kind === 'AscendClassStart') return false
    const state = states.get(node.id)
    const text = [state?.name ?? node.name, node.kind ?? '', ...(state?.lines ?? node.lines ?? [])].join(' ').toLowerCase()
    return tokens.every(token => token.startsWith('kind:') ? node.kind?.toLowerCase() === token.slice(5) : text.includes(token))
  }).sort((a, b) => Number(Boolean(states.get(b.id)?.allocated)) - Number(Boolean(states.get(a.id)?.allocated)) ||
    Number(b.kind === 'Keystone') - Number(a.kind === 'Keystone') || Number(b.kind === 'Notable') - Number(a.kind === 'Notable') ||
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
  ['dps', 'DPS'], ['TotalDot', 'DoT DPS'], ['Speed', 'Speed', 2], ['CritChance', 'Crit %', 1],
  ['CritMultiplier', 'Crit multi', 2], ['HitChance', 'Hit %', 0],
  ['Life', 'Life', 0], ['EnergyShield', 'Energy Shield', 0], ['Mana', 'Mana', 0], ['Spirit', 'Spirit', 0],
  ['TotalEHP', 'EHP', 0], ['SecondMinimalMaximumHitTaken', 'Max hit', 0], ['Armour', 'Armour', 0], ['Evasion', 'Evasion', 0],
  ['EvadeChance', 'Evade %', 0], ['BlockChance', 'Block %', 0], ['Str', 'Strength', 0], ['Dex', 'Dexterity', 0], ['Int', 'Intelligence', 0],
  ['FireResist', 'Fire res.', 0], ['ColdResist', 'Cold res.', 0], ['LightningResist', 'Lightning res.', 0], ['ChaosResist', 'Chaos res.', 0],
  ['EffectiveMovementSpeedMod', 'Move speed', 0],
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
export function powerValue(row: NodePowerRow, metric: string, side = treeState.heatSide, mode: typeof treeState.heatMode = 'total') {
  const offence = row.offence ?? 0
  const defence = row.defence ?? 0
  const value = metric ? row.path ?? row.single ?? 0 : side === 'offence' ? offence : side === 'defence' ? defence : offence + defence
  return mode === 'per' ? value / Math.max(1, row.distance) : value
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
  const per = (row: NodePowerRow) => powerValue(row, metric, treeState.heatSide, 'per')
  const sorted = [...filtered]
  if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name))
  else if (sort === 'points') sorted.sort((a, b) => a.distance - b.distance || value(b) - value(a))
  else if (sort === 'value') sorted.sort((a, b) => filter === 'taken' ? value(a) - value(b) : value(b) - value(a))
  else sorted.sort((a, b) => filter === 'taken' ? per(a) - per(b) : per(b) - per(a))
  return sorted
}

export interface PassiveActionInput {
  name: string
  ascendancy?: string
  attribute?: boolean
  allocated: boolean
  reachable: boolean
  otherAsc: boolean
  editable: boolean
  attributeName?: string
  pathPoints?: number
  usedPoints: number
  availablePoints: number
  ascUsed?: number
  ascMax?: number
}

export interface PassiveActionCopy {
  badge: string
  tone: 'is-accent' | 'is-good' | 'is-warn' | 'is-muted' | 'is-info'
  eligible: boolean
  actionLabel: string
  ariaLabel: string
  previewHeading: string
  budgetNote: string
  overBudget: boolean
}

const ptWord = (n: number) => n === 1 ? '1 point' : n + ' points'

/** Exact player-facing wording for passive inspection, path/refund cost, and point budget. */
export function describePassiveAction(input: PassiveActionInput): PassiveActionCopy {
  const { name, ascendancy, attribute, allocated, reachable, otherAsc, editable, attributeName, pathPoints } = input
  if (otherAsc) {
    const ascName = ascendancy || 'another'
    return {
      badge: '○ Requires ' + ascName,
      tone: 'is-warn',
      eligible: false,
      actionLabel: 'Cannot allocate · requires ' + ascName,
      ariaLabel: 'Cannot allocate ' + name + ', requires ' + ascName + ' ascendancy',
      previewHeading: '',
      budgetNote: 'Requires ' + ascName + ' ascendancy. Change ascendancy in the Character panel to allocate.',
      overBudget: false,
    }
  }
  if (!editable) {
    return {
      badge: '○ Starting node',
      tone: 'is-muted',
      eligible: false,
      actionLabel: 'Cannot allocate · starting node',
      ariaLabel: 'Cannot allocate ' + name + ', starting node',
      previewHeading: '',
      budgetNote: 'Class starting nodes are fixed.',
      overBudget: false,
    }
  }
  const isAsc = Boolean(ascendancy)
  const used = isAsc ? (input.ascUsed ?? 0) : input.usedPoints
  const avail = isAsc ? (input.ascMax ?? 0) : input.availablePoints
  const unitLabel = isAsc ? 'ascendancy points' : 'points'

  if (allocated) {
    const pts = pathPoints && pathPoints > 0 ? pathPoints : undefined
    const isBranch = pts !== undefined && pts > 1
    const actionLabel = pts === undefined ? 'Refund passive' : isBranch ? 'Refund branch · ' + ptWord(pts) : 'Refund passive · 1 point'
    const ariaLabel = pts === undefined
      ? 'Refund ' + name
      : isBranch
        ? 'Refund ' + name + ' and ' + (pts - 1) + (pts - 1 === 1 ? ' dependent' : ' dependents') + ' · ' + ptWord(pts)
        : 'Refund ' + name + ' · 1 point'
    const previewHeading = pts === undefined
      ? 'Projected build change (refund)'
      : isBranch
        ? 'Projected build change (refunding ' + pts + '-point branch)'
        : 'Projected build change (refunding this passive)'
    let budgetNote = ''
    if (pts !== undefined && avail > 0) {
      const nextUsed = Math.max(0, used - pts)
      const rem = avail - nextUsed
      budgetNote = rem >= 0
        ? 'After refund: ' + nextUsed + ' of ' + avail + ' ' + unitLabel + ' used (' + rem + ' remaining).'
        : 'After refund: ' + nextUsed + ' of ' + avail + ' ' + unitLabel + ' used (' + (-rem) + ' over budget).'
    }
    return { badge: '● Already allocated', tone: 'is-good', eligible: true, actionLabel, ariaLabel, previewHeading, budgetNote, overBudget: false }
  }

  if (reachable) {
    const pts = pathPoints && pathPoints > 0 ? pathPoints : undefined
    const isPath = pts !== undefined && pts > 1
    const attrSuffix = attribute && attributeName ? ' as ' + attributeName : ''
    const actionLabel = pts === undefined
      ? 'Allocate passive' + attrSuffix
      : isPath
        ? 'Allocate path · ' + ptWord(pts)
        : 'Allocate passive · 1 point' + attrSuffix
    const ariaLabel = pts === undefined
      ? 'Allocate ' + name + attrSuffix
      : isPath
        ? 'Allocate path to ' + name + ' · ' + ptWord(pts)
        : 'Allocate ' + name + attrSuffix + ' · 1 point'
    const previewHeading = pts === undefined
      ? 'Projected build change'
      : isPath
        ? 'Projected build change (full ' + pts + '-point path)'
        : 'Projected build change (this passive)'
    let budgetNote = ''
    let overBudget = false
    if (pts !== undefined && avail > 0) {
      const nextUsed = used + pts
      const rem = avail - nextUsed
      if (rem < 0) {
        overBudget = true
        const over = -rem
        budgetNote = 'Exceeds budget by ' + ptWord(over) + ' (' + nextUsed + ' of ' + avail + ' ' + unitLabel + ' used — allowed for theorycrafting).'
      } else {
        budgetNote = 'After allocating: ' + nextUsed + ' of ' + avail + ' ' + unitLabel + ' used (' + rem + ' remaining).'
      }
    }
    return { badge: '▲ Can allocate', tone: 'is-accent', eligible: true, actionLabel, ariaLabel, previewHeading, budgetNote, overBudget }
  }

  return {
    badge: '○ Not connected',
    tone: 'is-warn',
    eligible: false,
    actionLabel: 'Cannot allocate · not connected',
    ariaLabel: 'Cannot allocate ' + name + ', not connected',
    previewHeading: '',
    budgetNote: 'Not connected to your allocated passive tree.',
    overBudget: false,
  }
}
