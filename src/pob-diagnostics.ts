import type { PobReport } from './intelligence'
import type { PlannerReport } from './planner/api'
import { gemRequirementIssues } from './planner/skills-model'

/**
 * Maximum resistance for one element. PoB2 has no `<Elem>ResistMax` output; reports carry it from
 * the session (capped value plus `Missing<Elem>Resist`). Older reports derive it the same way.
 */
export function resistCap(get: (key: string) => number | undefined, name: string): number {
  const ok = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value)
  const max = get(name + 'ResistMax')
  if (ok(max)) return max
  const final = get(name + 'Resist'), missing = get('Missing' + name + 'Resist')
  return ok(final) && ok(missing) ? final + missing : 75
}

export interface PobDiagnosticAction {
  label: string
  tab: 'gear' | 'tree' | 'skills' | 'config' | 'calculations'
  slot?: string
  group?: number
  gem?: { group: number; index: number }
  treeQuery?: string
  configSection?: string
  stat?: string
}

export interface PobDiagnostic {
  tone: 'is-danger' | 'is-warn' | 'is-good'
  title: string
  detail: string
  action?: PobDiagnosticAction
}

const CORE_SLOTS = new Set(['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt', 'Weapon 1'])

export function coreEquipment(report: PobReport) {
  const equipped = new Set(report.equipment.map(item => item.slot))
  const slots = [...new Set(report.slots.filter(slot => CORE_SLOTS.has(slot.replace(/ (?:Swap|Set 3)$/, ''))))]
  const emptyCoreSlots = slots.filter(slot => !equipped.has(slot))
  return { totalCoreSlots: slots.length, equippedCount: slots.length - emptyCoreSlots.length, emptyCoreSlots }
}

export function isEmptyBuildReport(report: PobReport): boolean {
  if (report.equipment.length > 0 || report.skill_groups.length > 0) return false
  if (report.tree_nodes && report.tree_nodes.length > 0) {
    const nonStartNodes = report.tree_nodes.filter(
      node => node.allocated && node.kind !== 'ClassStart' && node.kind !== 'AscendClassStart',
    )
    return nonStartNodes.length === 0
  }
  const plannerReport = report as Partial<PlannerReport>
  if (typeof plannerReport.points?.used === 'number') {
    return plannerReport.points.used <= 0
  }
  return (report.nodes?.length ?? 0) === 0
}

export function activeSkillAssumesRequirementsMet(report: PobReport): boolean {
  const active = report.skill_groups.find(group => group.active)
  if (!active || !active.enabled) return false
  const gems = report.gems.filter(gem => gem.group === active.id && gem.enabled)
  const compatReport = report as PlannerReport
  return gems.some(gem =>
    gemRequirementIssues(gem, active, compatReport).some(issue => issue.tone === 'shortfall' && issue.assumesReqsMet),
  )
}

export function pobDiagnostics(report: PobReport): PobDiagnostic[] {
  if (isEmptyBuildReport(report)) return []

  const issues: PobDiagnostic[] = []
  const stats = report.stats
  const calcs = report.calculations ?? {}

  // 1. Active skill disabled or missing when groups exist
  const activeGroup = report.skill_groups.find(group => group.active)
  if (report.skill_groups.length > 0 && !activeGroup) {
    issues.push({
      tone: 'is-warn',
      title: 'No main skill selected',
      detail: 'Pick an active skill group as your main skill so Overview and rankings know what drives DPS.',
      action: { label: 'Choose main skill', tab: 'skills', group: report.skill_groups[0]?.id },
    })
  } else if (activeGroup?.disable_reason) {
    issues.push({
      tone: 'is-danger',
      title: 'Active skill inactive (' + activeGroup.name + ')',
      detail: activeGroup.disable_reason,
      action: { label: 'Inspect skill', tab: 'skills', group: activeGroup.id },
    })
  }

  // 2. Attribute shortfalls (blocking gear/gems)
  const attrs: [string, string][] = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]
  const shortAttrLabels: string[] = []
  const attrShorts = attrs.flatMap(([key, label]) => {
    const have = stats[key]
    const req = stats['Req' + key]
    if (Number.isFinite(have) && Number.isFinite(req) && req > 0 && Math.floor(have) < Math.round(req)) {
      shortAttrLabels.push(label)
      const haveInt = Math.floor(have)
      const reqInt = Math.round(req)
      return [label + ' short ' + (reqInt - haveInt) + ' (' + haveInt + '/' + reqInt + ')']
    }
    return []
  })
  if (attrShorts.length) {
    issues.push({
      tone: 'is-danger',
      title: 'Attribute requirement shortfall',
      detail: attrShorts.join(' · ') + '.',
      action: { label: 'Check Tree', tab: 'tree', treeQuery: shortAttrLabels[0] },
    })
  }

  // 3. Spirit over-reservation
  const freeSpirit = Number.isFinite(stats.SpiritUnreserved) ? stats.SpiritUnreserved : calcs.SpiritUnreserved
  const enabledGroupIds = new Set(report.skill_groups.filter(g => g.enabled).map(g => g.id))
  const firstSpiritGem = report.gems.find(gem => gem.enabled && enabledGroupIds.has(gem.group) && (gem.spirit_cost ?? 0) > 0)
  if (Number.isFinite(freeSpirit) && freeSpirit < 0) {
    issues.push({
      tone: 'is-danger',
      title: 'Spirit over-reserved (' + Math.round(freeSpirit) + ' free)',
      detail: 'Active Spirit reservations exceed your total Spirit. Toggle off a skill reservation or add Spirit on gear or campaign rewards.',
      action: {
        label: 'Adjust Spirit skills',
        tab: 'skills',
        ...(firstSpiritGem ? { gem: { group: firstSpiritGem.group, index: firstSpiritGem.index } } : {}),
      },
    })
  }

  // 4. PoE2 gem & socket rules (incompatible gems, lineage/socket limits, per-gem requirement shortfalls)
  const compatReport = report as PlannerReport
  let firstGemIssue: { tone: 'is-danger' | 'is-warn'; title: string; detail: string; gem: { group: number; index: number }; label: string } | undefined
  for (const group of report.skill_groups) {
    if (!group.enabled) continue
    for (const gem of report.gems) {
      if (gem.group !== group.id || !gem.enabled) continue
      const gemIssues = gemRequirementIssues(gem, group, compatReport)
      const hit = gemIssues.find(row => row.tone === 'incompatible' || (row.tone === 'shortfall' && !row.text.includes('Spirit needed')))
      if (!hit) continue
      const tone = hit.tone === 'incompatible' ? 'is-danger' : 'is-warn'
      if (!firstGemIssue || (tone === 'is-danger' && firstGemIssue.tone !== 'is-danger')) {
        firstGemIssue = {
          tone,
          title: gem.name + ' (' + group.name + ')',
          detail: hit.text,
          gem: { group: gem.group, index: gem.index },
          label: 'Fix ' + gem.name,
        }
      }
    }
  }
  if (firstGemIssue) {
    issues.push({
      tone: firstGemIssue.tone,
      title: firstGemIssue.title,
      detail: firstGemIssue.detail,
      action: { label: firstGemIssue.label, tab: 'skills', gem: firstGemIssue.gem },
    })
  }

  const { emptyCoreSlots: missingCore } = coreEquipment(report)
  const gearFocusSlot = missingCore[0] ?? report.equipment[0]?.slot

  // 5. Elemental resistances below cap
  const eleGaps: { name: string; gap: number; cur: number; cap: number }[] = []
  for (const name of ['Fire', 'Cold', 'Lightning'] as const) {
    const cur = stats[name + 'Resist']
    if (!Number.isFinite(cur)) continue
    const cap = Math.round(resistCap(key => stats[key] ?? calcs[key], name))
    if (cur < cap) eleGaps.push({ name, gap: Math.round(cap - cur), cur: Math.round(cur), cap })
  }
  if (eleGaps.length) {
    const severe = eleGaps.some(row => row.gap > 15)
    issues.push({
      tone: severe ? 'is-danger' : 'is-warn',
      title: eleGaps.length === 1 ? eleGaps[0].name + ' resistance below cap' : eleGaps.length + ' elemental resistances below cap',
      detail: eleGaps.map(row => row.name + ' ' + row.cur + '%/' + row.cap + '% (-' + row.gap + '%)').join(' · ') + '.',
      action: { label: 'Open Gear', tab: 'gear', ...(gearFocusSlot ? { slot: gearFocusSlot } : {}) },
    })
  }

  // 6. Low attack hit chance
  const hitChance = Number.isFinite(calcs.HitChance) ? calcs.HitChance : stats.HitChance
  if (Number.isFinite(hitChance) && hitChance > 0 && hitChance < 90) {
    issues.push({
      tone: hitChance < 80 ? 'is-danger' : 'is-warn',
      title: 'Low hit chance (' + Math.round(hitChance) + '%)',
      detail: 'Attacks are missing ' + Math.round(100 - hitChance) + '% of hits. Add Accuracy on weapon, gloves, rings, or passive nodes.',
      action: { label: 'Check Accuracy', tab: 'tree', treeQuery: 'Accuracy' },
    })
  }

  // 7. Negative Chaos resistance
  const chaos = stats.ChaosResist
  if (Number.isFinite(chaos) && chaos < 0) {
    issues.push({
      tone: 'is-warn',
      title: 'Negative Chaos resistance (' + Math.round(chaos) + '%)',
      detail: 'Chaos hits deal extra damage until you add Chaos resistance on rings, amulet, or armour.',
      action: { label: 'Open Gear', tab: 'gear', ...(gearFocusSlot ? { slot: gearFocusSlot } : {}) },
    })
  }

  // 8. Unspent passive or ascendancy points (planner session reports)
  const points = (report as { points?: { used?: number; available?: number; ascendancy?: number; ascendancy_max?: number } }).points
  if (points) {
    const unspent = Math.max(0, (points.available ?? 0) - (points.used ?? 0))
    const hasAsc = Boolean(report.ascendancy && report.ascendancy !== 'None')
    const ascUnspent = hasAsc && (points.ascendancy_max ?? 0) > 0
      ? Math.max(0, (points.ascendancy_max ?? 0) - (points.ascendancy ?? 0))
      : 0
    if (unspent >= 2 || ascUnspent > 0) {
      const bits: string[] = []
      if (unspent >= 2) bits.push(unspent + ' passive ' + (unspent === 1 ? 'point' : 'points'))
      if (ascUnspent > 0) bits.push(ascUnspent + ' ascendancy ' + (ascUnspent === 1 ? 'point' : 'points'))
      issues.push({
        tone: 'is-warn',
        title: 'Unspent points: ' + bits.join(' · '),
        detail: 'You have ' + bits.join(' and ') + ' ready to allocate on the passive tree.',
        action: { label: 'Spend on Tree', tab: 'tree' },
      })
    }
  }

  // 9. Empty core gear slots
  if (missingCore.length) {
    issues.push({
      tone: 'is-warn',
      title: missingCore.length + ' empty core equipment ' + (missingCore.length === 1 ? 'slot' : 'slots'),
      detail: missingCore.slice(0, 4).join(', ') + (missingCore.length > 4 ? ' +' + (missingCore.length - 4) + ' more' : '') + ' — add or craft an item in the Gear tab.',
      action: { label: 'Fill ' + missingCore[0], tab: 'gear', slot: missingCore[0] },
    })
  }

  // 10. Disproportionately low single max-hit layer
  const hitPairs: [string, number | undefined][] = [
    ['Physical', stats.PhysicalMaximumHitTaken],
    ['Fire', stats.FireMaximumHitTaken],
    ['Cold', stats.ColdMaximumHitTaken],
    ['Lightning', stats.LightningMaximumHitTaken],
    ['Chaos', stats.ChaosMaximumHitTaken],
  ]
  const hits = hitPairs.filter((row): row is [string, number] => typeof row[1] === 'number' && Number.isFinite(row[1]) && row[1] > 0)
  if (hits.length >= 3) {
    const sorted = [...hits].sort((a, b) => a[1] - b[1])
    const lowest = sorted[0]
    const median = sorted[Math.floor(sorted.length / 2)]
    if (lowest[1] < median[1] * 0.55) {
      issues.push({
        tone: 'is-warn',
        title: lowest[0] + ' max hit is your weakest defence',
        detail: lowest[0] + ' max hit (' + Math.round(lowest[1]).toLocaleString() + ') is well below your ' +
          median[0] + ' threshold (' + Math.round(median[1]).toLocaleString() + ').',
        action: { label: 'Inspect Calcs', tab: 'calculations', stat: 'Maximum Hit Taken' },
      })
    }
  }

  return issues.sort((a, b) => {
    const rank = (tone: PobDiagnostic['tone']) => tone === 'is-danger' ? 0 : tone === 'is-warn' ? 1 : 2
    return rank(a.tone) - rank(b.tone)
  })
}
