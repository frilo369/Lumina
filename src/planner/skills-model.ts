import type { PobGem, PobGemChoice, PobSkillGroup } from '../intelligence'
import type { ActiveReplacePreview, GemPowerResult, GemPowerRow, IncompatibleSupportRow, PlannerReport } from './api'

export type GemFilter = 'all' | 'lineage' | 'normal' | 'legacy' | 'utility'
export type GemColorFilter = 'all' | '1' | '2' | '3'
export type GemSort = 'gain' | 'name'
export type SkillGroupFilter = 'all' | 'enabled' | 'dps' | 'set1' | 'set2' | 'set3'
export type ActiveGemFilter = 'all' | 'str' | 'dex' | 'int' | 'spirit'

export const supportColorFilters: [GemColorFilter, string][] = [
  ['all', 'All'], ['1', 'Str'], ['2', 'Dex'], ['3', 'Int'],
]

export const activeGemFilters: [ActiveGemFilter, string][] = [
  ['all', 'All'], ['str', 'Str'], ['dex', 'Dex'], ['int', 'Int'], ['spirit', 'Spirit'],
]

export interface ActivePickerState {
  group: number
  index: number
  query: string
  filter: ActiveGemFilter
  selectedId: string
  cursor: number
  preview?: ActiveReplacePreview
  loading: boolean
  error?: string
  serial: number
  returnFocusKey: string
}

/** Skills tab state kept across renders. */
export const skillsState = {
  /** Socket group whose support picker is open; 0 when closed. */
  picker: 0,
  /** 1-based gem index inside the group when replacing an existing support; 0 when adding a new support. */
  replaceIndex: 0,
  metric: 'CombinedDPS',
  assumeBuffs: false,
  buffManual: false,
  lastSyncedBuffReport: undefined as PlannerReport | undefined,
  filter: 'all' as GemFilter,
  colorFilter: 'all' as GemColorFilter,
  sort: 'gain' as GemSort,
  query: '',
  pickerCursor: 0,
  pickerReturnFocusKey: '',
  rankSerial: 0,
  spiritBreakdownOpen: false,
  /** Active skill replacement picker state. */
  activePicker: undefined as ActivePickerState | undefined,
  /** New skill group drawer, search and choice. */
  addOpen: false,
  activeQuery: '',
  activeGem: '',
  activeLevel: 20,
  /** Group list filter, search, and collapsed group ids. */
  groupFilter: 'all' as SkillGroupFilter,
  groupQuery: '',
  jumpIndex: 0,
  collapsed: new Set<number>(),
}

/** Support ranking for one report, group, metric, socket and buff mode. */
export const gemRank = {
  report: undefined as PlannerReport | undefined,
  group: 0,
  metric: '',
  replaceIndex: 0,
  assumeBuffs: false,
  replacedName: '' as string | undefined,
  base: 0,
  spiritTotal: undefined as number | undefined,
  spiritAvailable: undefined as number | undefined,
  socketLimitReached: false,
  rows: [] as GemPowerRow[],
  incompatible: [] as IncompatibleSupportRow[],
  /** Request key whose ranking failed, so a failure is not retried in a loop without poisoning other groups. */
  failedKey: '' as string,
  /** Legacy compatibility alias for tests. */
  failed: undefined as PlannerReport | undefined,
}

export function rankRequestKey(report: PlannerReport, group: number, metric: string, replaceIndex: number) {
  const grp = report.skill_groups.find(g => g.id === group)
  const gemsSig = report.gems
    .filter(g => g.group === group)
    .map(g => `${g.index}:${g.id ?? g.name}:${g.enabled ? 1 : 0}:${g.level ?? ''}:${g.quality ?? ''}`)
    .join('|')
  return `${group}:${replaceIndex}:${metric}:${skillsState.assumeBuffs}:${report.weapon_set ?? 1}:${grp?.enabled ? 1 : 0}:${grp?.slot ?? ''}:${report.stats.CombinedDPS ?? 0}:${report.stats.FullDPS ?? 0}:${gemsSig}`
}

export function collectEquippedBuffKeys(report: PlannerReport) {
  const enabledGroups = new Set(
    report.skill_groups.filter(group => group.enabled && group.slot_enabled !== false).map(group => group.id),
  )
  const keys = new Set<string>()
  let total = 0
  let active = 0
  for (const gem of report.gems) {
    if (!gem.enabled || !enabledGroups.has(gem.group) || !gem.buff_keys?.length || gem.buff_blocked) continue
    total++
    if (gem.buff_active) active++
    for (const key of gem.buff_keys) keys.add(key)
  }
  return { keys: [...keys], active, total }
}

/** PoB2 gem selector sort metrics (upstream `GemSelectControl` sort options). */
export const gemMetrics: [string, string][] = [
  ['FullDPS', 'Full DPS'], ['CombinedDPS', 'Combined DPS'], ['TotalDPS', 'Hit DPS'], ['AverageHit', 'Average hit'],
  ['TotalDot', 'DoT DPS'], ['BleedDPS', 'Bleed DPS'], ['IgniteDPS', 'Ignite DPS'], ['PoisonDPS', 'Poison DPS'],
  ['TotalEHP', 'Effective hit pool'],
]

export const gemFilters: [GemFilter, string][] = [
  ['all', 'All'], ['lineage', 'Lineage'], ['normal', 'Non-lineage'], ['utility', 'Utility'], ['legacy', 'Legacy'],
]

/** Resolves the skill group whose Support panel stays shown on the right side of the Skills tab. */
export function resolveSupportPickerGroup(report: PlannerReport, current: number): number {
  const editable = report.skill_groups.filter(g => g.editable)
  if (!editable.length) return 0
  if (current > 0 && editable.some(g => g.id === current)) return current
  return (editable.find(g => g.active) ?? editable.find(g => g.enabled) ?? editable[0]).id
}

export function rankFresh(
  report: PlannerReport,
  group: number,
  metric = skillsState.metric,
  replaceIndex = skillsState.picker === group ? skillsState.replaceIndex : 0,
) {
  return gemRank.report === report && gemRank.group === group && gemRank.metric === metric &&
    gemRank.replaceIndex === replaceIndex && gemRank.assumeBuffs === skillsState.assumeBuffs
}

export function invalidateSupportRank() {
  skillsState.rankSerial++
  gemRank.report = undefined
  gemRank.failedKey = ''
  gemRank.failed = undefined
}

export function clearSkillsTransientState() {
  skillsState.picker = 0
  skillsState.replaceIndex = 0
  skillsState.assumeBuffs = false
  skillsState.buffManual = false
  skillsState.lastSyncedBuffReport = undefined
  skillsState.colorFilter = 'all'
  skillsState.spiritBreakdownOpen = false
  skillsState.query = ''
  skillsState.pickerCursor = 0
  skillsState.pickerReturnFocusKey = ''
  skillsState.rankSerial++
  skillsState.activePicker = undefined
  skillsState.addOpen = false
  skillsState.activeQuery = ''
  skillsState.activeGem = ''
  skillsState.groupFilter = 'all'
  skillsState.groupQuery = ''
  skillsState.jumpIndex = 0
  skillsState.collapsed.clear()
  Object.assign(gemRank, {
    report: undefined,
    group: 0,
    metric: '',
    replaceIndex: 0,
    assumeBuffs: false,
    replacedName: undefined,
    base: 0,
    spiritTotal: undefined,
    spiritAvailable: undefined,
    socketLimitReached: false,
    rows: [],
    incompatible: [],
    failedKey: '',
    failed: undefined,
  })
}

export function gemSupportsLevel(gem: Pick<PobGem, 'support' | 'can_level' | 'max_level' | 'from_item' | 'from_tree'>): boolean {
  if (gem.support || gem.from_item || gem.from_tree) return false
  if (gem.can_level !== undefined) return gem.can_level
  return (gem.max_level ?? 20) > 1
}

export function gemSupportsQuality(gem: Pick<PobGem, 'support' | 'can_quality' | 'has_quality' | 'from_item' | 'from_tree'>): boolean {
  if (gem.support || gem.from_item || gem.from_tree) return false
  if (gem.can_quality !== undefined) return gem.can_quality
  if (gem.has_quality !== undefined) return gem.has_quality
  return true
}

export function gemMaxTargetLevel(gem: Pick<PobGem, 'max_level'>): number {
  const max = gem.max_level ?? 20
  return Math.max(1, Math.min(20, max))
}

export function isGemMaxable(gem: Pick<PobGem, 'support' | 'can_level' | 'max_level' | 'can_quality' | 'has_quality' | 'from_item' | 'from_tree'>): boolean {
  return gemSupportsLevel(gem) || gemSupportsQuality(gem)
}

export function isGemMaxed(gem: Pick<PobGem, 'support' | 'level' | 'quality' | 'can_level' | 'max_level' | 'can_quality' | 'has_quality' | 'from_item' | 'from_tree'>): boolean {
  if (!isGemMaxable(gem)) return true
  const lvOk = !gemSupportsLevel(gem) || (gem.level ?? 1) >= gemMaxTargetLevel(gem)
  const qOk = !gemSupportsQuality(gem) || (gem.quality ?? 0) >= 20
  return lvOk && qOk
}

function gemHasDisplayLevel(gem: Pick<PobGem, 'support' | 'level' | 'can_level' | 'max_level' | 'from_item' | 'from_tree'>): boolean {
  if (gem.support || typeof gem.level !== 'number' || gem.level <= 0) return false
  if (gem.from_item || gem.from_tree) return true
  return gemSupportsLevel(gem) || gem.level > 1
}

export function formatGemMetaBadge(gem: PobGem): string {
  if (gem.resolved === false) return 'Unresolved gem'
  if (gem.support) {
    return [
      'Support',
      gem.tier ? 'Tier ' + gem.tier : '',
      gem.lineage ? 'Lineage' : '',
      gem.spirit_cost ? gem.spirit_cost + ' Spirit' : '',
      !gem.enabled ? 'Disabled' : '',
    ].filter(Boolean).join(' · ')
  }
  const lv = gemHasDisplayLevel(gem) ? 'Lv ' + gem.level : ''
  const qual = gemSupportsQuality(gem) && typeof gem.quality === 'number' && gem.quality > 0 ? gem.quality + '% Q' : ''
  return [
    gem.from_item ? 'Item skill' : gem.from_tree ? 'Passive skill' : 'Active skill',
    lv,
    qual,
    gem.spirit_cost ? gem.spirit_cost + ' Spirit' : '',
    !gem.enabled ? 'Disabled' : '',
  ].filter(Boolean).join(' · ')
}

export function formatGemTooltip(gem: PobGem, suffix = ''): string {
  const parts: string[] = [gem.name]
  if (gem.support) {
    if (gem.tier) parts.push('Tier ' + gem.tier)
    if (gem.lineage) parts.push('Lineage support')
  } else {
    if (gemHasDisplayLevel(gem)) parts.push('Lv ' + gem.level)
    if (gemSupportsQuality(gem) && typeof gem.quality === 'number' && gem.quality > 0) parts.push(gem.quality + '% Quality')
  }
  if (gem.spirit_cost) parts.push(gem.spirit_cost + ' Spirit')
  const head = parts.join(' · ')
  return suffix ? head + ' · ' + suffix : head
}

export function formatGemCollapsedSummary(gem: PobGem): string {
  if (gem.support) {
    return gem.name + (gem.tier ? ' (T' + gem.tier + ')' : '') + (!gem.enabled ? ' [off]' : '')
  }
  const lv = gemHasDisplayLevel(gem) ? ' Lv ' + gem.level : ''
  const q = gemSupportsQuality(gem) && typeof gem.quality === 'number' && gem.quality > 0 ? ' ' + gem.quality + '%' : ''
  return gem.name + lv + q + (!gem.enabled ? ' [off]' : '')
}

export interface GemRequirementIssue {
  tone: 'incompatible' | 'shortfall' | 'unknown'
  text: string
  assumesReqsMet?: boolean
}

const COLOR_ATTR_LABEL: Record<number, { stat: 'Str' | 'Dex' | 'Int'; name: string; countKey: 'str' | 'dex' | 'int' }> = {
  1: { stat: 'Str', name: 'Strength', countKey: 'str' },
  2: { stat: 'Dex', name: 'Dexterity', countKey: 'dex' },
  3: { stat: 'Int', name: 'Intelligence', countKey: 'int' },
}

export function gemRequirementIssues(gem: PobGem, group: PobSkillGroup, report: PlannerReport): GemRequirementIssue[] {
  const issues: GemRequirementIssue[] = []
  const warnings = report.skill_warnings

  // 1. Incompatible / disabled in PoB2 rules
  if (gem.error) {
    issues.push({ tone: 'incompatible', text: gem.error })
  }
  if (gem.disable_reason) {
    issues.push({ tone: 'incompatible', text: gem.disable_reason })
  }
  if (gem.superseded) {
    issues.push({ tone: 'incompatible', text: 'Superseded by another copy in this group' })
  }
  if (gem.support && gem.active_supporting === false && gem.enabled && group.enabled) {
    issues.push({ tone: 'incompatible', text: 'Cannot support any active skill in this group' })
  }
  if (gem.support && warnings?.lineage_limit?.some(name => name.toLowerCase() === gem.name.toLowerCase())) {
    issues.push({ tone: 'incompatible', text: 'Lineage support limit exceeded (already used in another group)' })
  }
  if (gem.support && warnings?.socket_limit?.includes(group.name)) {
    const supportPos = report.gems.filter(g => g.group === group.id && g.support && g.index <= gem.index).length
    if (supportPos > 5) {
      issues.push({ tone: 'incompatible', text: 'Exceeds 5 support sockets for this skill' })
    }
  }

  // 2. Insufficient data checks
  if (gem.resolved === false) {
    issues.push({ tone: 'unknown', text: 'Gem data unresolved — PoB2 stats and requirements unknown' })
    return issues
  }
  if (gem.unmodeled) {
    issues.push({ tone: 'unknown', text: 'Effect not modeled by PoB2 — DPS impact unknown' })
  }

  // 3. Compatible, character falls short (only evaluate enabled gems in enabled groups; PoB2 keeps computing DPS!)
  if (gem.enabled && group.enabled) {
    const flags = warnings?.attr_flags
    if (!flags?.ignore_attr_req) {
      if (gem.support && gem.color && COLOR_ATTR_LABEL[gem.color] && warnings?.support_counts) {
        const meta = COLOR_ATTR_LABEL[gem.color]
        const count = warnings.support_counts[meta.countKey]
        const required = count * 5
        const avail = report.stats[meta.stat]
        if (required > 0) {
          if (typeof avail !== 'number' || !Number.isFinite(avail)) {
            issues.push({ tone: 'unknown', text: `${meta.name} unavailable — cannot verify ${required} ${meta.name} for ${count} supports` })
          } else if (avail < required) {
            const missing = Math.ceil(required - avail)
            issues.push({
              tone: 'shortfall',
              text: `${missing} more ${meta.name} needed · ${required} required (${count} supports), ${Math.floor(avail)} available`,
              assumesReqsMet: true,
            })
          }
        }
      } else if (!gem.support) {
        const highestAttr = flags?.highest_attr_for_gems
          ? Math.max(report.stats.Str ?? 0, report.stats.Dex ?? 0, report.stats.Int ?? 0)
          : undefined
        const isMelee = !gem.support && Boolean(gem.id && report.gem_library?.find(g => g.id === gem.id)?.tags?.includes('melee'))
        const checks: [string, 'Str' | 'Dex' | 'Int', number | undefined][] = [
          ['Strength', 'Str', gem.req_str],
          ['Dexterity', 'Dex', gem.req_dex],
          ['Intelligence', 'Int', gem.req_int],
        ]
        for (const [label, key, req] of checks) {
          if (!req || req <= 0) continue
          const rawAvail = report.stats[key]
          if (typeof rawAvail !== 'number' || !Number.isFinite(rawAvail)) {
            issues.push({ tone: 'unknown', text: `${label} unavailable — cannot verify ${req} ${label} requirement` })
          } else {
            let effectiveAvail = highestAttr !== undefined ? Math.max(rawAvail, highestAttr) : rawAvail
            if (flags?.str_for_melee && isMelee && typeof report.stats.Str === 'number' && Number.isFinite(report.stats.Str)) {
              effectiveAvail = Math.max(effectiveAvail, report.stats.Str)
            }
            if (effectiveAvail < req) {
              const missing = Math.ceil(req - effectiveAvail)
              issues.push({
                tone: 'shortfall',
                text: `${missing} more ${label} needed · ${req} required, ${Math.floor(effectiveAvail)} available`,
                assumesReqsMet: true,
              })
            }
          }
        }
      }
    }

    if (!gem.support && gem.req_level && gem.req_level > 0) {
      if (!report.level || report.level <= 0) {
        issues.push({ tone: 'unknown', text: `Character level unavailable — cannot verify Lv ${gem.req_level} requirement` })
      } else if (report.level < gem.req_level) {
        const missing = gem.req_level - report.level
        issues.push({
          tone: 'shortfall',
          text: `${missing} more Level${missing === 1 ? '' : 's'} needed · Lv ${gem.req_level} required, Lv ${report.level} character`,
          assumesReqsMet: true,
        })
      }
    }

    const spiritTotal = warnings?.spirit?.total ?? report.stats.Spirit
    const rawUnreserved = warnings?.spirit?.unreserved ?? report.stats.SpiritUnreserved
    const spiritReserved = (typeof spiritTotal === 'number' && typeof rawUnreserved === 'number')
      ? spiritTotal - rawUnreserved
      : (warnings?.spirit?.reserved ?? report.stats.SpiritReserved)
    const spiritFree = rawUnreserved ?? (typeof spiritTotal === 'number' && typeof spiritReserved === 'number' ? spiritTotal - spiritReserved : undefined)
    if ((gem.spirit_cost ?? 0) > 0) {
      if (typeof spiritTotal !== 'number' || typeof spiritReserved !== 'number' || typeof spiritFree !== 'number') {
        issues.push({ tone: 'unknown', text: `Spirit pool unavailable — cannot verify ${gem.spirit_cost} Spirit reservation` })
      } else if (spiritFree < 0) {
        const missing = Math.ceil(-spiritFree)
        issues.push({
          tone: 'shortfall',
          text: `${missing} more Spirit needed · ${Math.round(spiritReserved)} reserved, ${Math.round(spiritTotal)} total`,
          assumesReqsMet: true,
        })
      }
    }

    if (group.slot_enabled === false) {
      issues.push({ tone: 'shortfall', text: `Inactive on Weapon Set ${report.weapon_set ?? 1}` })
    }
  }

  return issues
}

/** Picks the clearest non-zero DPS ranking metric for a skill group. */
export function bestDpsMetricForGroup(report: PlannerReport, groupId: number): string {
  const group = report.skill_groups.find(g => g.id === groupId)
  if (group?.full_dps && group.enabled && group.slot_enabled !== false && Number.isFinite(report.stats.FullDPS) && report.stats.FullDPS > 0) return 'FullDPS'
  if (Number.isFinite(report.stats.CombinedDPS) && report.stats.CombinedDPS > 0) return 'CombinedDPS'
  if (Number.isFinite(report.stats.TotalDPS) && report.stats.TotalDPS > 0) return 'TotalDPS'
  if (Number.isFinite(report.stats.TotalDot) && report.stats.TotalDot > 0) return 'TotalDot'
  return 'CombinedDPS'
}

export function bulkGemOps(report: PlannerReport, targetLevel: number, targetQuality: number) {
  const editableGroups = new Set(report.skill_groups.filter(g => g.editable).map(g => g.id))
  return report.gems.flatMap(gem => {
    if (!editableGroups.has(gem.group) || !isGemMaxable(gem)) return []
    const level = gemSupportsLevel(gem) ? Math.min(targetLevel, targetLevel > 20 ? 40 : gemMaxTargetLevel(gem)) : (gem.level ?? 1)
    const quality = gemSupportsQuality(gem) ? targetQuality : 0
    if (level === (gem.level ?? 1) && quality === (gem.quality ?? 0)) return []
    return [{ kind: 'gem' as const, group: gem.group, index: gem.index, level, quality, enabled: gem.enabled }]
  })
}

/** Ranked supports after the picker's filter, search and sort. */
export function supportTable(
  rows: GemPowerRow[],
  filter: GemFilter,
  sort: GemSort,
  query: string,
  colorFilter: GemColorFilter = 'all',
) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const wantColor = colorFilter === 'all' ? 0 : Number(colorFilter)
  const shown = rows.filter(row => {
    if (wantColor && row.color !== wantColor) return false
    if (filter === 'lineage' && !row.lineage) return false
    if (filter === 'legacy' && !row.legacy) return false
    if (filter === 'normal' && (row.lineage || row.legacy)) return false
    if (filter === 'utility' && row.utility !== true && (row.unmodeled || Math.abs(row.standalone_delta ?? row.delta) > 1e-6)) return false
    const name = row.name.toLowerCase()
    return tokens.every(token => name.includes(token))
  })
  return sort === 'name'
    ? shown.sort((a, b) => a.name.localeCompare(b.name))
    : shown.sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name))
}

/** Incompatible supports matching the current search query (shown disabled with exact PoE2 rule). */
export function incompatibleSupportsForQuery(rows: IncompatibleSupportRow[], query: string): IncompatibleSupportRow[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return rows.filter(row => tokens.every(t => row.name.toLowerCase().includes(t) || row.reason.toLowerCase().includes(t))).slice(0, 20)
}

/** Percent change against the group's current value; undefined when the base is zero. */
export function percentChange(delta: number, base: number) {
  return Math.abs(base) > 1e-9 ? delta / Math.abs(base) * 100 : undefined
}

/**
 * Current PoB2 reports explicit skill weapon sets. Older reports derive them from the item slot.
 */
export function weaponSet(group: Pick<PobSkillGroup, 'slot' | 'weapon_set'>) {
  if (group.weapon_set !== undefined) return group.weapon_set
  if (!group.slot) return 0
  if (/^Weapon \d Set 3$/.test(group.slot)) return 3
  if (/^Weapon \d Swap$/.test(group.slot)) return 2
  if (/^Weapon \d$/.test(group.slot)) return 1
  return 0
}

/** Active skill gems for a new group or replacement, filtered by the search text. */
export function activeGems(library: PobGemChoice[], query: string, limit = 80, filter: ActiveGemFilter = 'all', excludeId?: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const color = { str: 1, dex: 2, int: 3 }
  return library.filter(gem => !gem.support && gem.id !== excludeId && (
    filter === 'all' || (filter === 'spirit'
      ? (gem.spirit_flat ?? 0) > 0 || gem.tags?.includes('persistent')
      : gem.color === color[filter])
  ) && tokens.every(token =>
    gem.name.toLowerCase().includes(token) || (gem.tags?.some(tag => tag.toLowerCase().includes(token)) ?? false),
  )).slice(0, limit)
}

/** Filters skill groups by quick filter pill and search text (matches group name, label, source, or any gem inside). */
export function filterSkillGroups(
  groups: readonly PobSkillGroup[],
  gems: readonly PobGem[],
  filter: SkillGroupFilter,
  query: string,
): PobSkillGroup[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return groups.filter(group => {
    if (filter === 'enabled' && !group.enabled) return false
    if (filter === 'dps' && !group.full_dps) return false
    if (filter === 'set1') { const s = weaponSet(group); if (s !== 0 && s !== 1) return false }
    if (filter === 'set2') { const s = weaponSet(group); if (s !== 0 && s !== 2) return false }
    if (filter === 'set3') { const s = weaponSet(group); if (s !== 0 && s !== 3) return false }
    if (!tokens.length) return true
    const groupGems = gems.filter(g => g.group === group.id)
    const hay = [
      group.name,
      group.label ?? '',
      group.source ?? '',
      ...(group.skills ?? []),
      ...groupGems.map(g => g.name),
    ].join(' ').toLowerCase()
    return tokens.every(t => hay.includes(t))
  })
}

/** Gem level and quality inputs accept what PoB2's gem editor accepts. */
export function validGemNumbers(level: number, quality: number) {
  return Number.isInteger(level) && level >= 1 && level <= 40 && Number.isInteger(quality) && quality >= 0 && quality <= 100
}

/** Matching gems across all skill groups for the Skills "Jump to gem" combobox. */
export function matchingGems(report: PlannerReport, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  const groupById = new Map(report.skill_groups.map(g => [g.id, g]))
  return report.gems.flatMap(gem => {
    const group = groupById.get(gem.group)
    if (!group) return []
    const groupLabel = group.label || group.name
    const hay = [gem.name, groupLabel, group.name, gem.support ? 'support' : 'active'].join(' ').toLowerCase()
    if (!tokens.every(t => hay.includes(t))) return []
    return [{ gem, group, groupLabel, key: gem.group + ':' + gem.index }]
  })
}

export function applyGemPowerResult(
  serial: number,
  buildId: string,
  expectedBuildId: string,
  report: PlannerReport,
  group: number,
  metric: string,
  replaceIndex: number,
  assumeBuffs: boolean,
  result: GemPowerResult,
): boolean {
  if (
    serial !== skillsState.rankSerial ||
    expectedBuildId !== buildId ||
    skillsState.picker !== group ||
    skillsState.replaceIndex !== replaceIndex ||
    skillsState.metric !== metric ||
    skillsState.assumeBuffs !== assumeBuffs
  ) {
    return false
  }
  Object.assign(gemRank, {
    report,
    group,
    metric,
    replaceIndex,
    assumeBuffs,
    replacedName: result.replaced_name,
    base: result.base,
    spiritTotal: result.spirit_total,
    spiritAvailable: result.spirit_available,
    socketLimitReached: Boolean(result.socket_limit_reached),
    rows: result.rows,
    incompatible: result.incompatible ?? [],
    failedKey: '',
    failed: undefined,
  })
  return true
}
