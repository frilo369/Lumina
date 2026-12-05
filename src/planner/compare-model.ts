import type { PobGear, PobReport } from '../intelligence'

/** Compare tab state kept across renders. */
export const compareState = {
  /** Where the compared build comes from: another saved build, or a pasted code, XML or pobb.in link. */
  source: 'saved' as 'saved' | 'code',
  code: '',
  /** Sections the player collapsed. */
  closed: new Set<string>(),
}

/** Stats shown side by side, in reading order. `lower` marks stats where less is better. */
export const compareStats: { key: string; label: string; unit?: string; lower?: boolean; digits?: number }[] = [
  { key: 'FullDPS', label: 'Full DPS', digits: 1 }, { key: 'CombinedDPS', label: 'Combined DPS', digits: 1 },
  { key: 'TotalDPS', label: 'Hit DPS', digits: 1 }, { key: 'AverageDamage', label: 'Average hit', digits: 1 },
  { key: 'Speed', label: 'Attack/cast rate', digits: 2 }, { key: 'CritChance', label: 'Crit chance', unit: '%', digits: 2 },
  { key: 'TotalDot', label: 'Damage over time', digits: 1 },
  { key: 'Life', label: 'Life' }, { key: 'EnergyShield', label: 'Energy Shield' }, { key: 'Mana', label: 'Mana' },
  { key: 'Spirit', label: 'Spirit' }, { key: 'TotalEHP', label: 'Effective hit pool' },
  { key: 'Armour', label: 'Armour' }, { key: 'Evasion', label: 'Evasion' },
  { key: 'PhysicalMaximumHitTaken', label: 'Physical max hit' }, { key: 'FireMaximumHitTaken', label: 'Fire max hit' },
  { key: 'ColdMaximumHitTaken', label: 'Cold max hit' }, { key: 'LightningMaximumHitTaken', label: 'Lightning max hit' },
  { key: 'ChaosMaximumHitTaken', label: 'Chaos max hit' },
  { key: 'FireResist', label: 'Fire resistance', unit: '%' }, { key: 'ColdResist', label: 'Cold resistance', unit: '%' },
  { key: 'LightningResist', label: 'Lightning resistance', unit: '%' }, { key: 'ChaosResist', label: 'Chaos resistance', unit: '%' },
  { key: 'Str', label: 'Strength' }, { key: 'Dex', label: 'Dexterity' }, { key: 'Int', label: 'Intelligence' },
  { key: 'EffectiveMovementSpeedMod', label: 'Movement speed', unit: '%' },
]

export interface StatComparison { key: string; label: string; unit: string; digits: number; here?: number; there?: number; delta?: number; better?: boolean }

/** Rows where at least one build reports the stat; `better` says whether the compared build is ahead. */
export function compareStatRows(here: Record<string, number>, there: Record<string, number>): StatComparison[] {
  return compareStats.flatMap(stat => {
    let a = here[stat.key], b = there[stat.key]
    if (!Number.isFinite(a) && !Number.isFinite(b)) return []
    if (stat.key === 'EffectiveMovementSpeedMod') {
      a = Number.isFinite(a) ? (a - 1) * 100 : a
      b = Number.isFinite(b) ? (b - 1) * 100 : b
    }
    if (!a && !b && stat.key !== 'FullDPS') return []
    const delta = Number.isFinite(a) && Number.isFinite(b) ? b - a : undefined
    const changed = delta !== undefined && Math.abs(delta) > 1e-9
    return [{ key: stat.key, label: stat.label, unit: stat.unit ?? '', digits: stat.digits ?? 0,
      here: Number.isFinite(a) ? a : undefined, there: Number.isFinite(b) ? b : undefined,
      delta: changed ? delta : undefined, better: changed ? (delta! > 0) !== Boolean(stat.lower) : undefined }]
  })
}

export interface PassiveSide { id: number; name: string; kind: string }
export interface PassiveComparison { shared: number; onlyHere: PassiveSide[]; onlyThere: PassiveSide[] }

const kindOrder = (kind: string) => kind === 'Keystone' ? 0 : kind === 'Notable' ? 1 : kind === 'Socket' ? 2 : 3

/** Allocated passives in only one of the builds, keystones and notables first. */
export function comparePassives(here: PobReport, there: PobReport): PassiveComparison {
  const side = (report: PobReport) => new Map(report.nodes.filter(node => node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart')
    .map(node => [Number(node.id), { id: Number(node.id), name: node.name, kind: node.kind ?? 'Normal' }] as const))
  const a = side(here), b = side(there)
  const sort = (rows: PassiveSide[]) => rows.sort((x, y) => kindOrder(x.kind) - kindOrder(y.kind) || x.name.localeCompare(y.name))
  return {
    shared: [...a.keys()].filter(id => b.has(id)).length,
    onlyHere: sort([...a.values()].filter(node => !b.has(node.id))),
    onlyThere: sort([...b.values()].filter(node => !a.has(node.id))),
  }
}

export interface GearComparison { slot: string; here?: PobGear; there?: PobGear; same: boolean }

const gearKey = (gear?: PobGear) => gear ? (gear.text?.trim() || gear.name + '\n' + gear.base) : ''

/** Equipment by slot, in this build's slot order, then slots only the compared build fills. */
export function compareGear(here: PobReport, there: PobReport): GearComparison[] {
  const order = [...here.slots, ...there.slots, ...here.equipment.map(row => row.slot), ...there.equipment.map(row => row.slot)]
  const slots = [...new Set(order)]
  return slots.flatMap(slot => {
    const a = here.equipment.find(row => row.slot === slot)
    const b = there.equipment.find(row => row.slot === slot)
    if (!a && !b) return []
    return [{ slot, here: a, there: b, same: gearKey(a) === gearKey(b) }]
  })
}

export interface SkillComparison { name: string; here?: string[]; there?: string[]; same: boolean }

/** Skill groups matched by name, with their gems (name and level) on each side. */
export function compareSkills(here: PobReport, there: PobReport): SkillComparison[] {
  const side = (report: PobReport) => {
    const groups = new Map<string, string[]>()
    for (const group of report.skill_groups) {
      const gems = report.gems.filter(gem => gem.group === group.id).map(gem => gem.name + ' ' + gem.level + (gem.quality ? '/' + gem.quality : '') + (gem.enabled ? '' : ' (off)'))
      if (!gems.length && !group.skills?.length) continue
      let name = group.name || 'Skill group'
      while (groups.has(name)) name += ' ·'
      groups.set(name, gems.length ? gems : group.skills ?? [])
    }
    return groups
  }
  const a = side(here), b = side(there)
  const names = [...new Set([...a.keys(), ...b.keys()])]
  return names.map(name => {
    const x = a.get(name), y = b.get(name)
    return { name, here: x, there: y, same: Boolean(x && y && x.join('|') === y.join('|')) }
  })
}

/** Passive ids the compared build allocates, for the tree overlay. */
export const comparedNodeIds = (there: PobReport) => new Set(there.nodes.map(node => Number(node.id)))

