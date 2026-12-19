import type { PobGear, PobGem, PobReport } from '../intelligence'

export type CompareSource = 'last-save' | 'version' | 'saved' | 'code'

/** Compare tab state kept across renders. */
export const compareState = {
  /** Where the compared build comes from: this build's last save, a named version, another saved build, or a pasted code/XML/pobb.in link. */
  source: 'last-save' as CompareSource,
  /** Selected named version id when comparing against a saved version of this build. */
  versionId: '',
  code: '',
  diffsOnly: false,
  /** Sections the player collapsed. */
  closed: new Set<string>(),
}

/** Stats shown side by side, in reading order. `lower` marks stats where less is better. */
export const compareStats: { key: string; label: string; unit?: string; percentagePoints?: boolean; lower?: boolean; digits?: number }[] = [
  { key: 'FullDPS', label: 'Full DPS', digits: 1 }, { key: 'CombinedDPS', label: 'Combined DPS', digits: 1 },
  { key: 'TotalDPS', label: 'Hit DPS', digits: 1 }, { key: 'AverageHit', label: 'Average hit', digits: 1 },
  { key: 'AverageDamage', label: 'Average damage', digits: 1 },
  { key: 'Speed', label: 'Attack/cast rate', digits: 2 }, { key: 'CritChance', label: 'Crit chance', unit: '%', digits: 2 },
  { key: 'TotalDot', label: 'Damage over time', digits: 1 },
  { key: 'ManaCost', label: 'Mana cost', lower: true },
  { key: 'Life', label: 'Life' }, { key: 'EnergyShield', label: 'Energy Shield' }, { key: 'Mana', label: 'Mana' },
  { key: 'Spirit', label: 'Spirit' }, { key: 'TotalEHP', label: 'Effective hit pool' },
  { key: 'Armour', label: 'Armour' }, { key: 'Evasion', label: 'Evasion' },
  { key: 'PhysicalMaximumHitTaken', label: 'Physical max hit' }, { key: 'FireMaximumHitTaken', label: 'Fire max hit' },
  { key: 'ColdMaximumHitTaken', label: 'Cold max hit' }, { key: 'LightningMaximumHitTaken', label: 'Lightning max hit' },
  { key: 'ChaosMaximumHitTaken', label: 'Chaos max hit' },
  { key: 'FireResist', label: 'Fire resistance', unit: '%', percentagePoints: true },
  { key: 'ColdResist', label: 'Cold resistance', unit: '%', percentagePoints: true },
  { key: 'LightningResist', label: 'Lightning resistance', unit: '%', percentagePoints: true },
  { key: 'ChaosResist', label: 'Chaos resistance', unit: '%', percentagePoints: true },
  { key: 'Str', label: 'Strength' }, { key: 'Dex', label: 'Dexterity' }, { key: 'Int', label: 'Intelligence' },
  { key: 'EffectiveMovementSpeedMod', label: 'Movement speed', unit: '%' },
]

export interface StatComparison {
  key: string
  label: string
  unit: string
  percentagePoints?: boolean
  digits: number
  here?: number
  there?: number
  delta?: number
  percent?: number
  better?: boolean
}

/** Rows where at least one build reports the stat; `better` says whether the right-hand (`there`) build is ahead. */
export function compareStatRows(here: Record<string, number>, there: Record<string, number>): StatComparison[] {
  return compareStats.flatMap(stat => {
    let a = here[stat.key], b = there[stat.key]
    if (!Number.isFinite(a) && !Number.isFinite(b)) return []
    if (stat.key === 'EffectiveMovementSpeedMod') {
      a = Number.isFinite(a) ? (a - 1) * 100 : a
      b = Number.isFinite(b) ? (b - 1) * 100 : b
    }
    if (a === 0 && b === 0 && stat.key !== 'FullDPS') return []
    const delta = Number.isFinite(a) && Number.isFinite(b) ? b - a : undefined
    const changed = delta !== undefined && Math.abs(delta) > 1e-9
    const percent = changed && Number.isFinite(a) && Math.abs(a!) > 1e-6 && stat.unit !== '%'
      ? (delta! / Math.abs(a!)) * 100
      : undefined
    return [{
      key: stat.key,
      label: stat.label,
      unit: stat.unit ?? '',
      percentagePoints: stat.percentagePoints,
      digits: stat.digits ?? 0,
      here: Number.isFinite(a) ? a : undefined,
      there: Number.isFinite(b) ? b : undefined,
      delta: changed ? delta : undefined,
      percent,
      better: changed ? (delta! > 0) !== Boolean(stat.lower) : undefined,
    }]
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

const gearKey = (gear?: PobGear) => {
  if (!gear) return ''
  const raw = gear.text?.trim()
  if (!raw) return (gear.name + '\n' + gear.base).toLowerCase()
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(line =>
      line.length > 0 &&
      !/^Unique ID:/i.test(line) &&
      !/^Quality:\s*0$/i.test(line) &&
      !/^Implicits:\s*0$/i.test(line) &&
      !/^LevelReq:\s*\d+$/i.test(line) &&
      !/^Crafted:\s*true$/i.test(line) &&
      !/^Sockets:\s*$/i.test(line),
    )
    .map(line => (/^Rarity:/i.test(line) ? line.toLowerCase() : line))
    .join('\n')
}

/** Equipment by slot, in left build's slot order, then slots only the right build fills. */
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

export interface ComparedGem {
  name: string
  label: string
  gem?: PobGem
}

export interface SkillComparison { name: string; here?: ComparedGem[]; there?: ComparedGem[]; same: boolean }

/** Skill groups matched by name, with their gems (name and level) on each side. */
export function compareSkills(here: PobReport, there: PobReport): SkillComparison[] {
  const side = (report: PobReport) => {
    const groups = new Map<string, ComparedGem[]>()
    for (const group of report.skill_groups) {
      const gems = report.gems.filter(gem => gem.group === group.id).map(gem => {
        const levelPart = !gem.support && typeof gem.level === 'number' && gem.level > 0 && gem.can_level !== false ? ' ' + gem.level : ''
        const qualPart = !gem.support && typeof gem.quality === 'number' && gem.quality > 0 && gem.can_quality !== false ? '/' + gem.quality + '%' : ''
        return { name: gem.name, label: gem.name + levelPart + qualPart + (gem.enabled ? '' : ' (off)'), gem }
      })
      if (!gems.length && !group.skills?.length) continue
      let name = group.name || 'Skill group'
      while (groups.has(name)) name += ' ·'
      groups.set(name, gems.length ? gems : (group.skills ?? []).map(name => ({ name, label: name })))
    }
    return groups
  }
  const a = side(here), b = side(there)
  const names = [...new Set([...a.keys(), ...b.keys()])]
  return names.map(name => {
    const x = a.get(name), y = b.get(name)
    return { name, here: x, there: y, same: Boolean(x && y && x.length === y.length && x.every((gem, i) => gem.label === y[i].label)) }
  })
}

/** Passive ids the compared build allocates, for the tree overlay. */
export const comparedNodeIds = (there: PobReport) => new Set(there.nodes.map(node => Number(node.id)))

export interface ComparisonOrientation {
  /** Left (baseline) report and explicit display label. */
  left: PobReport
  leftLabel: string
  /** Right (evaluated) report and explicit display label; all deltas are `right - left`. */
  right: PobReport
  rightLabel: string
  /** True when comparing this build's draft/current state against its own last save or named version. */
  isHistoryCompare: boolean
  /** Plain-English explanation of delta sign direction. */
  directionNote: string
}

/**
 * Resolves explicit left/right orientation so every delta on the page follows `right - left`:
 * - Self-history (`last-save` / `version`): Left = Last save or Version, Right = Current draft,
 *   so `+` means gained in your current draft (matching the workstation top bar).
 * - External build (`saved-build` / `code`): Left = Current build, Right = Compared build,
 *   preserving the existing comparison direction.
 */
export function resolveComparisonOrientation(params: {
  current: PobReport
  currentName: string
  currentDirty: boolean
  other: PobReport
  otherName: string
  kind: 'saved-build' | 'code' | 'last-save' | 'version'
}): ComparisonOrientation {
  const currentLabel = params.currentName + (params.currentDirty ? ' (Current draft)' : ' (Saved)')
  if (params.kind === 'last-save' || params.kind === 'version') {
    const baselineLabel = params.kind === 'last-save'
      ? params.currentName + ' (Last save)'
      : 'Version · ' + params.otherName
    return {
      left: params.other,
      leftLabel: baselineLabel,
      right: params.current,
      rightLabel: currentLabel,
      isHistoryCompare: true,
      directionNote: 'Positive (+) = higher in ' + currentLabel + ' than ' + baselineLabel,
    }
  }
  return {
    left: params.current,
    leftLabel: currentLabel,
    right: params.other,
    rightLabel: params.otherName,
    isHistoryCompare: false,
    directionNote: 'Positive (+) = higher in ' + params.otherName + ' than ' + currentLabel,
  }
}

const headlineOrder = [
  'FullDPS', 'CombinedDPS', 'TotalDPS', 'TotalEHP', 'Life', 'EnergyShield',
  'EffectiveMovementSpeedMod', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist',
  'Spirit', 'Mana', 'Str', 'Dex', 'Int',
]

export interface ComparisonSummary {
  headlineStats: StatComparison[]
  changedStatCount: number
  changedGearSlots: string[]
  changedSkillGroups: string[]
  passivesAdded: number
  passivesRemoved: number
  passivesShared: number
  hasAnyDifference: boolean
}

/**
 * Computes a concise top-of-page summary from the exact same stat/gear/passive/skill diffs
 * rendered in the expandable detail sections underneath, guaranteeing consistent direction.
 */
export function summarizeComparison(
  stats: StatComparison[],
  passives: PassiveComparison,
  gear: GearComparison[],
  skills: SkillComparison[],
): ComparisonSummary {
  const changed = stats.filter(row => row.delta !== undefined)
  // Avoid showing duplicate DPS rows in the headline strip when FullDPS already changed.
  const hasFullDps = changed.some(row => row.key === 'FullDPS')
  const hasCombinedDps = changed.some(row => row.key === 'CombinedDPS')
  const deduped = changed.filter(row => {
    if (hasFullDps && (row.key === 'CombinedDPS' || row.key === 'TotalDPS')) return false
    if (!hasFullDps && hasCombinedDps && row.key === 'TotalDPS') return false
    return true
  })
  const rank = (key: string) => {
    const idx = headlineOrder.indexOf(key)
    return idx >= 0 ? idx : 99
  }
  const headlineStats = [...deduped]
    .sort((a, b) => rank(a.key) - rank(b.key) || Math.abs(b.percent ?? b.delta ?? 0) - Math.abs(a.percent ?? a.delta ?? 0))
    .slice(0, 6)

  const changedGearSlots = gear.filter(row => !row.same).map(row => row.slot)
  const changedSkillGroups = skills.filter(row => !row.same).map(row => row.name)
  const passivesRemoved = passives.onlyHere.length
  const passivesAdded = passives.onlyThere.length

  return {
    headlineStats,
    changedStatCount: changed.length,
    changedGearSlots,
    changedSkillGroups,
    passivesAdded,
    passivesRemoved,
    passivesShared: passives.shared,
    hasAnyDifference: Boolean(
      changed.length || changedGearSlots.length || changedSkillGroups.length || passivesAdded || passivesRemoved,
    ),
  }
}

export interface ConfigDifference {
  key: string
  label: string
  left: string
  right: string
}

const CONFIG_FALLBACK_LABELS: Record<string, string> = {
  enemy: 'Enemy',
  enemyIsBoss: 'Enemy',
  power: 'Power charges',
  usePowerCharges: 'Power charges',
  frenzy: 'Frenzy charges',
  useFrenzyCharges: 'Frenzy charges',
  endurance: 'Endurance charges',
  useEnduranceCharges: 'Endurance charges',
}

/** Finds configuration differences between two PoB2 builds (full settings or fallback assumptions). */
export function compareConfig(left: PobReport, right: PobReport): ConfigDifference[] {
  const diffs: ConfigDifference[] = []
  const settingKeys = new Set<string>()
  if (left.settings.length && right.settings.length) {
    const leftMap = new Map(left.settings.map(s => [s.key, s]))
    const rightMap = new Map(right.settings.map(s => [s.key, s]))
    for (const key of leftMap.keys()) settingKeys.add(key)
    for (const key of rightMap.keys()) settingKeys.add(key)
    const fmtVal = (s?: PobReport['settings'][number]) => {
      if (!s) return '—'
      const v = s.value ?? s.default ?? s.placeholder
      if (v === undefined || v === '') return 'default'
      if (typeof v === 'boolean') return v ? 'on' : 'off'
      const choice = s.choices?.find(c => c.value === v)
      return choice ? choice.label : String(v)
    }
    for (const key of settingKeys) {
      if (key === 'customMods' || key.startsWith('customMods:')) continue
      const a = leftMap.get(key)
      const b = rightMap.get(key)
      const va = fmtVal(a)
      const vb = fmtVal(b)
      if (va !== vb) diffs.push({ key, label: a?.label || b?.label || key, left: va, right: vb })
    }
    if (diffs.length) return diffs
  }
  const lc = left.config ?? {}
  const rc = right.config ?? {}
  const keys = new Set([...Object.keys(lc), ...Object.keys(rc)])
  const fmtRaw = (v: unknown) => {
    if (v === undefined || v === null || v === '') return 'default'
    if (typeof v === 'boolean') return v ? 'on' : 'off'
    return String(v)
  }
  for (const key of keys) {
    if (settingKeys.has(key) || key === 'customMods' || key.startsWith('customMods:')) continue
    const va = fmtRaw(lc[key])
    const vb = fmtRaw(rc[key])
    if (va !== vb) diffs.push({ key, label: CONFIG_FALLBACK_LABELS[key] ?? key, left: va, right: vb })
  }
  return diffs
}
