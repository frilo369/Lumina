import type { Item } from './items'
import type { PobGear } from './intelligence'
import type { PlannerMeta, PlannerReport } from './planner/api'
import { headlineDps, sourceLabel } from './planner/store'
import { coreEquipment, isEmptyBuildReport, pobDiagnostics, resistCap } from './pob-diagnostics'

const storeKey = 'lumina.build-compass.v1'
const maxBuilds = 12
const elements = [
  ['fire', 'Fire', 'Fire'],
  ['cold', 'Cold', 'Cold'],
  ['lightning', 'Lightning', 'Light'],
  ['chaos', 'Chaos', 'Chaos'],
] as const
type Element = typeof elements[number][0]
type Resistances = Record<Element | `${Element}Cap`, number>

export interface BuildCompassSnapshot {
  id: string
  name: string
  className: string
  ascendancy: string
  level: number
  mainSkill: string
  loadout?: string
  equipment?: Array<Omit<PobGear, 'text'>>
  dirty: boolean
  updatedAt: number
  calculatedAt?: number
  sourceLabel?: string
  syncedAt?: number
  dps: number
  life: number
  es: number
  ehp: number
  spiritFree?: number
  spiritReserved?: number
  str: number
  dex: number
  int: number
  resistances: Resistances
  uncappedResistances?: Partial<Record<Element, number>>
  equippedCount: number
  totalCoreSlots: number
  emptyCoreSlots: string[]
  unspentPassives: number
  unspentAscendancy: number
  noteExcerpt: string
  alerts: Array<{
    tone: 'is-danger' | 'is-warn' | 'is-good'
    title: string
    detail: string
    actionLabel?: string
    tab?: 'gear' | 'tree' | 'skills' | 'config' | 'calculations' | 'notes'
    slot?: string
    treeQuery?: string
  }>
}

export function extractNoteExcerpt(notes: string | undefined): string {
  const lines = notes?.replace(/\^x[\da-f]{6}|\^\d/gi, '').split(/\r\n?|\n/) ?? []
  const line = lines.map(text => text.trim()).find(text => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text)) ?? ''
  const clipped = line.slice(0, 140).replace(/[\uD800-\uDBFF]$/, '')
  return clipped.trimEnd()
}

const finite = (value: number | undefined) => Number.isFinite(value) ? value : undefined

export function buildCompassFromReport(meta: PlannerMeta, report: PlannerReport, noteText?: string): BuildCompassSnapshot {
  const { stats, calculations: calcs, points } = report
  const stat = (key: string) => finite(stats[key]) ?? finite(calcs[key])
  const resistances = {} as Resistances
  const uncappedResistances: Partial<Record<Element, number>> = {}
  for (const [key, name] of elements) {
    const cap = Math.round(resistCap(stat, name))
    const effective = Math.round(stat(name + 'Resist') ?? 0)
    const total = stat(name + 'ResistTotal')
    const overCap = stat(name + 'ResistOverCap')
    resistances[`${key}Cap`] = cap
    resistances[key] = Math.min(effective, cap)
    uncappedResistances[key] = Math.round(total ?? (overCap === undefined ? effective : effective + Math.max(0, overCap)))
  }

  const core = coreEquipment(report)
  const unspentPassives = Math.max(0, points.available - points.used)
  const unspentAscendancy = report.ascendancy && report.ascendancy !== 'None'
    ? Math.max(0, points.ascendancy_max - points.ascendancy) : 0
  const alerts: BuildCompassSnapshot['alerts'] = isEmptyBuildReport(report) ? [
    {
      tone: 'is-warn', title: 'Equip your first gear',
      detail: 'Start with a weapon and armour in Gear.', actionLabel: 'Open Gear', tab: 'gear',
      slot: core.emptyCoreSlots.find(slot => slot === 'Weapon 1') ?? core.emptyCoreSlots[0],
    },
    {
      tone: 'is-warn', title: unspentPassives ? 'Spend your passive points' : 'Plan your first passives',
      detail: unspentPassives
        ? `${unspentPassives} passive ${unspentPassives === 1 ? 'point is' : 'points are'} available.`
        : 'Open the tree to plan a route from your class start.',
      actionLabel: 'Open Tree', tab: 'tree',
    },
    {
      tone: 'is-warn', title: 'Choose a main skill', detail: 'Add a skill to calculate its damage.',
      actionLabel: 'Open Skills', tab: 'skills',
    },
  ] : pobDiagnostics(report).slice(0, 4).map(({ action, ...alert }) => ({
    ...alert, actionLabel: action?.label, tab: action?.tab, slot: action?.slot, treeQuery: action?.treeQuery,
  }))

  return {
    id: meta.id, name: meta.name, className: report.class, ascendancy: report.ascendancy, level: report.level,
    mainSkill: report.skill_groups.find(group => group.active)?.name ?? '',
    loadout: report.character?.loadout,
    equipment: report.equipment.map(({ slot, name, base, rarity, corrupted }) => ({ slot, name, base, rarity, corrupted })),
    dirty: meta.dirty, updatedAt: meta.updated, sourceLabel: meta.source ? sourceLabel(meta.source) : undefined,
    syncedAt: meta.synced_at, dps: finite(headlineDps(stats)) ?? 0, life: stat('Life') ?? 0,
    es: stat('EnergyShield') ?? 0, ehp: stat('TotalEHP') ?? 0,
    spiritFree: finite(report.skill_warnings?.spirit?.unreserved) ?? stat('SpiritUnreserved'),
    spiritReserved: finite(report.skill_warnings?.spirit?.reserved) ?? stat('SpiritReserved'),
    str: Math.floor(stat('Str') ?? 0), dex: Math.floor(stat('Dex') ?? 0), int: Math.floor(stat('Int') ?? 0),
    resistances, uncappedResistances, ...core, unspentPassives, unspentAscendancy,
    noteExcerpt: extractNoteExcerpt(noteText), alerts,
  }
}

type CompassStore = { activeId: string; byId: Record<string, BuildCompassSnapshot> }

export function readBuildCompassStore(): CompassStore {
  const byId = Object.create(null) as CompassStore['byId']
  try {
    const saved: Partial<CompassStore> | null = JSON.parse(localStorage.getItem(storeKey) ?? 'null')
    const entries = Object.entries(saved?.byId ?? {}).filter(([id, entry]) =>
      entry?.id === id && typeof entry.noteExcerpt === 'string' && Number.isFinite(entry.updatedAt) &&
      entry.resistances && Array.isArray(entry.alerts) && entry.alerts.every(alert => alert && typeof alert.title === 'string'))
    for (const [id, entry] of entries.slice(0, maxBuilds)) byId[id] = entry
    const activeId = saved?.activeId ?? ''
    return { activeId: byId[activeId] ? activeId : '', byId }
  } catch {
    return { activeId: '', byId }
  }
}

function writeBuildCompassStore(store: CompassStore): void {
  try { localStorage.setItem(storeKey, JSON.stringify(store)) } catch { /* Optional readiness cache. */ }
}

export function saveBuildCompassSnapshot(snapshot: BuildCompassSnapshot): void {
  const { byId } = readBuildCompassStore()
  // Reinsert at the front so the oldest use is evicted, even when a saved build has an old revision.
  delete byId[snapshot.id]
  const recent = Object.fromEntries([[snapshot.id, { ...snapshot, calculatedAt: snapshot.calculatedAt ?? Date.now() }],
    ...Object.entries(byId).slice(0, maxBuilds - 1)])
  writeBuildCompassStore({ activeId: snapshot.id, byId: recent })
}

export function updateBuildCompassNotes(buildId: string, notesText: string): void {
  const store = readBuildCompassStore()
  const snapshot = store.byId[buildId]
  const noteExcerpt = extractNoteExcerpt(notesText)
  if (!snapshot || snapshot.noteExcerpt === noteExcerpt) return
  store.byId[buildId] = { ...snapshot, noteExcerpt }
  writeBuildCompassStore(store)
}

export function removeBuildCompassSnapshot(buildId: string): void {
  const store = readBuildCompassStore()
  if (!store.byId[buildId]) return
  delete store.byId[buildId]
  if (store.activeId === buildId) store.activeId = Object.keys(store.byId)[0] ?? ''
  writeBuildCompassStore(store)
}

export function renameBuildCompassSnapshot(buildId: string, name: string): void {
  const store = readBuildCompassStore()
  const snapshot = store.byId[buildId]
  if (!snapshot || snapshot.name === name) return
  store.byId[buildId] = { ...snapshot, name }
  writeBuildCompassStore(store)
}

export function setActiveBuildCompass(buildId: string): void {
  const store = readBuildCompassStore()
  const nextActive = buildId && store.byId[buildId] ? buildId : ''
  if (store.activeId === nextActive) return
  writeBuildCompassStore({ ...store, activeId: nextActive })
}

export function pruneBuildCompassStore(validIds: readonly string[], activeId = ''): void {
  const store = readBuildCompassStore()
  const allowed = new Set(validIds)
  const nextById = Object.create(null) as CompassStore['byId']
  let changed = false
  for (const [id, entry] of Object.entries(store.byId)) {
    if (allowed.has(id)) nextById[id] = entry
    else changed = true
  }
  const nextActive = activeId && nextById[activeId]
    ? activeId
    : store.activeId && nextById[store.activeId]
      ? store.activeId
      : Object.keys(nextById)[0] ?? ''
  if (changed || nextActive !== store.activeId) {
    writeBuildCompassStore({ activeId: nextActive, byId: nextById })
  }
}

export function getBuildCompass(buildId?: string): BuildCompassSnapshot | undefined {
  const store = readBuildCompassStore()
  return store.byId[buildId ?? store.activeId]
}

export function renderResistanceRingsSvg(
  res: Resistances,
  compact = false,
  uncapped?: BuildCompassSnapshot['uncappedResistances'],
): string {
  const arc = 'M 17 51 A 29 29 0 1 1 67 51'
  const stride = compact ? 78 : 88
  const height = uncapped ? 84 : 72
  const gauges = elements.map(([key, name, label], index) => {
    const rawCap = finite(res[`${key}Cap`])
    const cap = rawCap === undefined ? 75 : Math.round(rawCap)
    const rawValue = finite(res[key])
    const value = rawValue === undefined ? undefined : Math.round(rawValue)
    const gap = value === undefined ? undefined : Math.max(0, cap - value)
    const overcap = Math.max(0, Math.round(finite(uncapped?.[key]) ?? value ?? cap) - cap)
    const title = `${name} Resistance: ${value === undefined ? 'Unknown' : gap
      ? `${value}% / ${cap}% (needs +${gap}% to cap)` : `${value}% · Capped (${cap}%)`}` +
      (overcap ? ` · +${overcap}% over cap` : '')
    const progress = cap > 0 && value !== undefined ? Math.min(100, Math.max(0, value / cap * 100)) : 0
    return '<g role="img" aria-label="' + title + '" style="color:var(--poe-' + key + ')" transform="translate(' + (index * stride + (stride - 84) / 2) + ' 0)">' +
      '<title>' + title + '</title>' +
      '<path d="' + arc + '" fill="none" stroke="' + (value !== undefined && value < 0 ? '#703640' : '#43382e') + '" stroke-width="5" stroke-linecap="round"/>' +
      (progress > 0 ? '<path d="' + arc + '" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="' + progress + ' 100"/>' : '') +
      '<text x="42" y="39" text-anchor="middle" fill="' + (value !== undefined && value < 0 ? '#f19b9e' : 'currentColor') + '" font-size="17" font-weight="700">' +
      (value === undefined ? '—' : value + '%') + '</text>' +
      '<text x="42" y="65" text-anchor="middle" fill="currentColor" font-size="12">' + label + '</text>' +
      (uncapped && value !== undefined ? '<text x="42" y="79" text-anchor="middle" fill="#ded0b9" font-size="9.5">' +
        cap + '% cap' + (overcap ? ' · +' + overcap + '%' : '') + '</text>' : '') + '</g>'
  }).join('')
  return '<svg class="compass-rings" role="group" aria-label="Build resistances" width="' + (stride * elements.length) +
    '" height="' + height + '" viewBox="0 0 ' + (stride * elements.length) + ' ' + height + '" xmlns="http://www.w3.org/2000/svg">' + gauges + '</svg>'
}

interface ItemBuildFit {
  summary: string
  tone: 'is-good' | 'is-warn' | 'is-danger' | 'is-info'
  chips: Array<{ text: string; tone: 'is-good' | 'is-warn' | 'is-danger' | 'is-muted' }>
}

export function evaluateItemBuildFit(item: Item, compass: BuildCompassSnapshot): ItemBuildFit | undefined {
  if (item.flags.includes('Unidentified')) return undefined
  const chips: ItemBuildFit['chips'] = []
  const requirements = [
    ['Level', Math.floor(compass.level)], ['Strength', Math.floor(compass.str)], ['Dexterity', Math.floor(compass.dex)], ['Intelligence', Math.floor(compass.int)],
  ] as const
  for (const [label, have] of requirements) {
    const required = Math.round(item.requirements[label])
    if (required > have) chips.push({ text: `${label} shortfall ${required - have} (${have}/${required})`, tone: 'is-danger' })
  }
  const hasShortfall = chips.length > 0
  for (const [key, name] of elements) {
    const stat = name + ' Resistance'
    const gain = Math.round(item.stats[stat] ?? 0)
    const cap = Math.round(compass.resistances[`${key}Cap`])
    const current = Math.round(compass.uncappedResistances?.[key] ?? compass.resistances[key])
    const gap = cap - current
    if (gain > 0 && gap > 0 && !item.uncertainStats.has(stat)) {
      chips.push({ text: `${name}: covers ${Math.min(gain, gap)}% of ${gap}% gap`, tone: 'is-good' })
    }
  }
  const coversGap = chips.some(chip => chip.tone === 'is-good')
  const life = item.stats['Maximum Life']
  const es = item.stats['Energy Shield']
  if (life > 0 && !item.uncertainStats.has('Maximum Life')) chips.push({ text: `+${life} Life on item`, tone: 'is-muted' })
  if (es > 0) chips.push({ text: `${es} ES on item`, tone: 'is-muted' })
  if (!chips.length) return undefined
  return {
    summary: hasShortfall
      ? 'Requirements exceed this build snapshot. Item stats are before any gear swap.'
      : 'Quick estimate from item stats and this build snapshot, before any gear swap.',
    tone: hasShortfall ? 'is-danger' : coversGap ? 'is-good' : 'is-info',
    chips,
  }
}
