import type { PobReport } from './intelligence'

export interface PobDiagnostic {
  tone: 'is-danger' | 'is-warn' | 'is-good'
  title: string
  detail: string
}

const CORE_SLOTS = new Set(['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt', 'Weapon 1'])

export function pobDiagnostics(report: PobReport): PobDiagnostic[] {
  const issues: PobDiagnostic[] = []
  const stats = report.stats
  const calcs = report.calculations ?? {}

  // 1. Attribute shortfalls (blocking gear/gems)
  const attrs: [string, string][] = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]
  const attrShorts = attrs.flatMap(([key, label]) => {
    const have = stats[key]
    const req = stats['Req' + key]
    if (Number.isFinite(have) && Number.isFinite(req) && req > 0 && have < req) {
      return [label + ' short ' + Math.ceil(req - have) + ' (' + Math.round(have) + '/' + Math.round(req) + ')']
    }
    return []
  })
  if (attrShorts.length) {
    issues.push({
      tone: 'is-danger',
      title: 'Attribute requirement shortfall',
      detail: attrShorts.join(' · ') + '.',
    })
  }

  // 2. Elemental resistances below cap
  const eleGaps: { name: string; gap: number; cur: number; cap: number }[] = []
  for (const name of ['Fire', 'Cold', 'Lightning'] as const) {
    const cur = stats[name + 'Resist']
    if (!Number.isFinite(cur)) continue
    const rawCap = calcs[name + 'ResistMax']
    const cap = Number.isFinite(rawCap) && rawCap > 0 ? Math.round(rawCap) : 75
    if (cur < cap) eleGaps.push({ name, gap: Math.round(cap - cur), cur: Math.round(cur), cap })
  }
  if (eleGaps.length) {
    const severe = eleGaps.some(row => row.gap > 15)
    issues.push({
      tone: severe ? 'is-danger' : 'is-warn',
      title: eleGaps.length === 1 ? eleGaps[0].name + ' resistance below cap' : eleGaps.length + ' elemental resistances below cap',
      detail: eleGaps.map(row => row.name + ' ' + row.cur + '%/' + row.cap + '% (-' + row.gap + '%)').join(' · ') + '.',
    })
  }

  // 3. Negative Chaos resistance
  const chaos = stats.ChaosResist
  if (Number.isFinite(chaos) && chaos < 0) {
    issues.push({
      tone: 'is-warn',
      title: 'Negative Chaos resistance (' + Math.round(chaos) + '%)',
      detail: 'Chaos hits deal extra damage until you add Chaos resistance on rings, amulet, or armour.',
    })
  }

  // 4. Empty core gear slots
  const equippedSlots = new Set(report.equipment.map(item => item.slot))
  const missingCore = report.slots.filter(slot => CORE_SLOTS.has(slot) && !equippedSlots.has(slot))
  if (missingCore.length) {
    issues.push({
      tone: 'is-warn',
      title: missingCore.length + ' empty core equipment ' + (missingCore.length === 1 ? 'slot' : 'slots'),
      detail: missingCore.slice(0, 4).join(', ') + (missingCore.length > 4 ? ' +' + (missingCore.length - 4) + ' more' : '') + ' — test an item in the Gear tab.',
    })
  }

  // 5. Disproportionately low single max-hit layer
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
      })
    }
  }

  return issues
}
