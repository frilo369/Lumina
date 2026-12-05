import type { PobReport } from '../intelligence'
import type { PlannerMeta, PlannerOp, PlannerReport } from './api'

/** Planner state shared by the Build Planner page and its actions. */
export const planner = {
  /** The library has been listed (and v1 builds migrated) this run. */
  listed: false,
  metas: [] as PlannerMeta[],
  /** Unsaved-edit marker and versions of the open build. */
  meta: undefined as PlannerMeta | undefined,
  versionLabel: '',
  notice: '',
  /** Display settings card is open. */
  display: false,
}

export function isPlannerReport(report: PobReport | undefined): report is PlannerReport {
  return Boolean(report && 'history' in report && 'points' in report)
}

/** v1 builds are content hashes; library builds have stable 32-character ids. */
export const legacyBuildId = (id: string) => /^[a-f0-9]{64}$/.test(id)
export const libraryBuildId = (id: string) => /^[a-f0-9]{32}$/.test(id)

/** Short name for an undo step. */
export function opLabel(op: PlannerOp, report?: PobReport) {
  const group = (id: number) => report?.skill_groups.find(row => row.id === id)?.name ?? 'skill group'
  const itemName = (id: number) => (report && 'items' in report ? (report as PlannerReport).items.find(row => row.id === id)?.name : undefined) ?? 'item'
  switch (op.kind) {
    case 'gem': {
      const gem = report?.gems.find(row => row.group === op.group && row.index === op.index)
      return (gem?.name ?? 'Gem') + ' level ' + op.level + (op.quality ? ' · ' + op.quality + '% quality' : '') + (op.enabled === false ? ' · off' : '')
    }
    case 'passive': {
      const node = report?.tree_nodes.find(row => row.id === String(op.node)) ?? report?.nodes.find(row => row.id === String(op.node))
      return (op.allocate ? 'Allocate ' : 'Refund ') + (node?.name ?? 'passive')
    }
    case 'config': return 'Enemy and charges'
    case 'settings': {
      const setting = report?.settings.find(row => row.key === op.changes[0]?.key)
      return 'Config · ' + (setting?.label ?? op.changes[0]?.key ?? 'option')
    }
    case 'set': return 'Switch ' + op.section + ' set'
    case 'skill': return 'Main skill · ' + group(op.group)
    case 'add_gem': {
      const gem = report?.gem_library.find(row => row.id === op.id)
      return 'Add ' + (gem?.name ?? 'gem') + (op.group ? ' to ' + group(op.group) : '')
    }
    case 'ascendancy': return 'Ascendancy · ' + (report?.ascendancies.choices.find(row => row.id === op.id)?.name ?? op.id)
    case 'level': return 'Level ' + op.level
    case 'gear': return 'Equip ' + op.slot
    case 'passive_reset': return 'Reset passives'
    case 'remove_gem': return 'Remove ' + (report?.gems.find(row => row.group === op.group && row.index === op.index)?.name ?? 'gem')
    case 'group':
      if (op.slot !== undefined) return 'Weapon set · ' + group(op.group)
      if (op.label !== undefined) return 'Rename group · ' + (op.label || 'default name')
      if (op.full_dps !== undefined) return op.full_dps ? 'Include ' + group(op.group) + ' in Full DPS' : 'Exclude ' + group(op.group) + ' from Full DPS'
      return (op.enabled === false ? 'Disable ' : op.enabled ? 'Enable ' : 'Edit ') + group(op.group)
    case 'move_gem': return 'Move ' + (report?.gems.find(row => row.group === op.group && row.index === op.index)?.name ?? 'gem')
    case 'remove_group': return 'Remove ' + group(op.group)
    case 'unequip': return 'Unequip ' + op.slot
    case 'class': return 'Class · ' + op.class
    case 'equip': return 'Equip ' + itemName(op.id) + ' · ' + op.slot
    case 'add_item': return (op.slot ? 'Equip new item · ' + op.slot : 'Add item to stash')
    case 'edit_item': return 'Edit ' + itemName(op.id)
    case 'delete_item': return 'Delete ' + itemName(op.id)
    case 'weapon_set': return 'Weapon set ' + (op.set === 2 ? 'II' : 'I')
    case 'flask': return (op.active ? 'Use ' : 'Stop using ') + op.slot
    case 'anoint': return 'Anoint ' + itemName(op.id)
    case 'notes': return 'Edit notes'
    case 'spec': {
      const name = report?.sets.tree.choices.find(row => row.id === op.id)?.name
      return op.action === 'new' ? 'New passive tree' : op.action === 'copy' ? 'Copy passive tree' :
        op.action === 'rename' ? 'Rename tree · ' + (op.name ?? '') : 'Delete tree · ' + (name ?? 'tree')
    }
  }
}

/** The build's headline damage: Full DPS when PoB2 computes it, else the main skill. */
export function headlineDps(stats: Record<string, number> | undefined) {
  if (!stats) return undefined
  if (Number.isFinite(stats.FullDPS) && stats.FullDPS > 0) return stats.FullDPS
  return Number.isFinite(stats.CombinedDPS) ? stats.CombinedDPS : stats.TotalDPS
}

export interface StatChange { key: string; label: string; before: number; after: number; percent?: number }

/** Change from the saved build for the headline stats; unchanged stats are left out. */
export function changeFromOriginal(report: PlannerReport): StatChange[] {
  const original = report.history.original
  if (!original) return []
  const rows: [string, string, number | undefined, number | undefined][] = [
    ['dps', 'DPS', headlineDps(original), headlineDps(report.stats)],
    ['life', 'Life', original.Life, report.stats.Life],
    ['es', 'Energy Shield', original.EnergyShield, report.stats.EnergyShield],
    ['ehp', 'EHP', original.TotalEHP, report.stats.TotalEHP],
  ]
  return rows.flatMap(([key, label, before, after]) => {
    if (!Number.isFinite(before) || !Number.isFinite(after) || Math.abs(after! - before!) < 0.005) return []
    const percent = Math.abs(before!) > 0.0001 ? (after! - before!) / Math.abs(before!) * 100 : undefined
    return [{ key, label, before: before!, after: after!, percent }]
  })
}

/** "Deadeye · Lv. 30 · Lightning Arrow" for library lists. */
export function metaDetail(meta: PlannerMeta) {
  return [meta.ascendancy && meta.ascendancy !== 'None' ? meta.ascendancy : meta.class,
    meta.level ? 'Lv. ' + meta.level : '', meta.skill].filter(Boolean).join(' · ')
}

/** A default build name from its summary, used when an import has no name. */
export function defaultBuildName(meta: Pick<PlannerMeta, 'class' | 'ascendancy' | 'level'>) {
  return [meta.ascendancy && meta.ascendancy !== 'None' ? meta.ascendancy : meta.class || 'PoB2 build',
    meta.level ? 'Lv. ' + meta.level : ''].filter(Boolean).join(' · ')
}
