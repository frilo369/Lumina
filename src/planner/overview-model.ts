import type { PobReport } from '../intelligence'

const damageTypes = ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const
type DamageBreakdown = {
  segments: { type: typeof damageTypes[number]; value: number; pct: number }[]
  total: number
  hitDps?: number
  dotDps?: number
}

export function reportStat(report: PobReport, key: string): number | undefined {
  const stat = report.stats[key]
  if (Number.isFinite(stat)) return stat
  const calc = report.calculations?.[key]
  return Number.isFinite(calc) ? calc : undefined
}

export function damageBreakdown(report: PobReport): DamageBreakdown {
  const positive = (key: string) => [report.calculations?.[key], report.stats[key]]
    .find(value => Number.isFinite(value) && value > 0)
  const damage = damageTypes.flatMap(type => {
    const min = positive(type + 'Min')
    const max = positive(type + 'Max')
    const midpoint = min !== undefined && max !== undefined ? min + (max - min) / 2 : undefined
    // PoB2's main output includes this pre-mitigation average even for weapon attacks,
    // whose hit ranges are grouped by hand in Calcs.
    const value = positive(type + 'Average') ?? midpoint ?? positive(type + 'StoredCombinedAvg')
    return value === undefined ? [] : [{ type, value }]
  })
  const total = damage.reduce((sum, segment) => sum + segment.value, 0)
  let cumulative = 0
  let previousPct = 0
  const segments = damage.map((segment, index) => {
    cumulative += segment.value
    const endPct = index === damage.length - 1 ? 100 : cumulative / total * 100
    const pct = endPct - previousPct
    previousPct = endPct
    return { ...segment, pct }
  })

  const dotDps = reportStat(report, 'TotalDot')
  if (dotDps === undefined || dotDps <= 0) return { segments, total }
  const hitDps = reportStat(report, 'TotalDPS') ?? reportStat(report, 'CombinedDPS')
  return { segments, total, dotDps, ...(hitDps !== undefined && hitDps >= 0 ? { hitDps } : {}) }
}

export function buildSignature(report: PobReport) {
  const keystones: { id: number; name: string }[] = []
  const granted: typeof keystones = []
  const ascendancy: typeof keystones = []
  const ascendancyName = report.ascendancy && report.ascendancy !== 'None'
    ? report.ascendancy : report.ascendancies.choices.find(choice => choice.id > 0 && choice.id === report.ascendancies.active)?.name
  for (const node of report.tree_nodes) {
    const id = Number(node.id)
    if (!Number.isSafeInteger(id) || id <= 0) continue
    const entry = { id, name: node.name }
    if (node.allocated && node.kind === 'Keystone') keystones.push(entry)
    else if (node.allocated && node.kind === 'Notable' && ascendancyName && node.ascendancy === ascendancyName) ascendancy.push(entry)
    if (node.granted === true) granted.push(entry)
  }
  const uniques = report.equipment.filter(item => item.rarity.toUpperCase() === 'UNIQUE')
    .map(({ slot, name, base }) => ({ slot, name, base }))
  return { keystones, granted, ascendancy, uniques }
}

export function skillLinksSummary(report: PobReport) {
  return report.skill_groups.filter(group => group.enabled).map(group => {
    const gems = report.gems.filter(gem => gem.group === group.id && gem.enabled)
    const activeGems = gems.filter(gem => !gem.support)
    const mainGem = activeGems.find(gem => gem.name === group.name) ?? activeGems[0]
    const spirit = activeGems.reduce((sum, gem) => {
      const cost = gem.spirit_cost
      return cost !== undefined && Number.isFinite(cost) && cost > 0 ? sum + cost : sum
    }, 0)
    return { id: group.id, name: group.name, label: group.label, active: group.active, fullDps: group.full_dps,
      slot: group.slot, spirit, mainGem, supports: gems.filter(gem => gem.support) }
  })
}

export function defensiveLayers(report: PobReport) {
  const nonZero = (value: number | undefined) => value === 0 ? undefined : value
  const stat = (key: string) => nonZero(reportStat(report, key))
  const movement = reportStat(report, 'EffectiveMovementSpeedMod')
  return {
    armour: stat('Armour'), physicalReduction: stat('PhysicalDamageReduction'),
    evasion: stat('Evasion'), evadeChance: stat('EvadeChance'), blockChance: stat('EffectiveBlockChance'),
    lifeRecovery: stat('LifeRegenRecovery'), esRecovery: stat('EnergyShieldRegenRecovery'),
    esRecharge: stat('EnergyShieldRecharge'), manaRecovery: stat('ManaRegenRecovery'),
    movementSpeed: movement === undefined ? undefined : nonZero((movement - 1) * 100),
  }
}
