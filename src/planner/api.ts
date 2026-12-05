import { invoke } from '@tauri-apps/api/core'
import type { PobReport, PobScenario } from '../intelligence'

/** A named snapshot of a library build. */
export interface PlannerVersion { id: string; label: string; created: number; dps: number; life: number }

/** One build in the local planner library (`pob-library-v2`). */
export interface PlannerMeta {
  id: string; name: string; class: string; ascendancy: string; level: number; skill: string
  dps: number; life: number; es: number; ehp: number; created: number; updated: number
  versions: PlannerVersion[]; legacy?: string; dirty: boolean
}

export interface PlannerPoints {
  used: number; available: number; quest: number; extra: number; ascendancy: number; ascendancy_max: number
  secondary: number; sockets: number; weapon_set_1: number; weapon_set_2: number; weapon_set_max: number
}

export interface PlannerHistory { undo: string[]; redo: string[]; original?: Record<string, number> }

export interface JewelRadius { inner: number; outer: number; label?: string }

/** One item in the build, with where the active gear set equips it. */
export interface PlannerItem {
  id: number; name: string; base: string; rarity: string; type: string; sub?: string
  slots: string[]; other_sets: number; corrupted: boolean; crafted: boolean; anointable: boolean; radius?: JewelRadius; text: string
}
export interface PlannerJewel { node: number; slot: string; item?: number; name?: string; radius?: JewelRadius; art?: string }
export interface PlannerToggle { slot: string; active: boolean; item?: number }
export interface PlannerItemSlot { name: string; label: string; item?: number }

/** The live session report: PoB2's build report plus planner state. */
export interface PlannerReport extends PobReport {
  points: PlannerPoints; allocated: number[]; history: PlannerHistory; main_group: number
  items: PlannerItem[]; jewels: PlannerJewel[]; toggles: PlannerToggle[]; weapon_set: 1 | 2; item_slots: PlannerItemSlot[]
  before?: Record<string, number>; label?: string; clean?: boolean; restarted?: boolean
}

export interface PlannerOpened { meta: PlannerMeta; report: PlannerReport; restarted: boolean }

export interface PlannerPreview {
  stats: Record<string, number>; path?: number; nodes?: number[]; attribute?: number; replacement?: Record<string, number>
  comparison_base?: Record<string, number>; pre_equip_shortfalls?: PobReport['pre_equip_shortfalls']; unsupported?: string[]
}

/** Session operations beyond the what-if scenarios. */
export type PlannerOp = PobScenario
  | { kind: 'passive_reset' }
  | { kind: 'remove_gem'; group: number; index: number }
  | { kind: 'group'; group: number; enabled?: boolean; full_dps?: boolean; label?: string; slot?: string }
  | { kind: 'move_gem'; group: number; index: number; to: number }
  | { kind: 'remove_group'; group: number }
  | { kind: 'unequip'; slot: string }
  | { kind: 'class'; class: string }
  | { kind: 'spec'; action: 'new' | 'copy' | 'rename' | 'delete'; id?: number; name?: string }
  | { kind: 'equip'; id: number; slot: string }
  | { kind: 'add_item'; text: string; slot?: string }
  | { kind: 'edit_item'; id: number; text: string }
  | { kind: 'delete_item'; id: number }
  | { kind: 'weapon_set'; set: 1 | 2 }
  | { kind: 'flask'; slot: string; active: boolean }
  | { kind: 'anoint'; id: number; node: number }
  | { kind: 'notes'; text: string }

/** An inferred affix tier: P/S, tier (1 is best) of the series' tier count. */
export interface ItemTier { type: 'P' | 'S'; tier: number; of: number; affix?: string; level?: number; approximate?: boolean }
export interface ItemInfoLine {
  kind: 'enchant' | 'rune' | 'implicit' | 'explicit'; text: string; tier?: ItemTier
  unsupported?: boolean; crafted?: boolean; fractured?: boolean; desecrated?: boolean
}
export interface ItemRequirement { level: number; str: number; dex: number; int: number }
export interface ItemInfo {
  id?: number; name: string; base: string; rarity: string; type: string; level?: number; quality?: number
  corrupted: boolean; crafted: boolean; anointable: boolean; anointed: string[]; radius?: JewelRadius
  lines: ItemInfoLine[]; requirement: ItemRequirement; sockets: number
}

export interface CraftTier { id: string; tier: number; level: number; affix: string; text: string; weight: number; group?: string }
export interface CraftSeries { label: string; group?: string; tiers: CraftTier[] }
export interface CraftAffix { id: string; range: number }
export interface CraftSpec {
  base: string; rarity: 'NORMAL' | 'MAGIC' | 'RARE'; name: string; ilvl: number; quality: number
  corrupted: boolean; catalyst: number; catalyst_quality: number; prefixes: CraftAffix[]; suffixes: CraftAffix[]
}
export interface CraftResult {
  text: string; name: string; rarity: string; crafted: boolean; limits: { prefix: number; suffix: number }
  chosen: (CraftAffix & { type: 'Prefix' | 'Suffix' })[]; lines: { kind: string; text: string; unsupported: boolean }[]
  requirement: ItemRequirement; quality: boolean; corruptible: boolean; prefixes: CraftSeries[]; suffixes: CraftSeries[]
}
export interface ItemBases {
  types: { type: string; bases: { name: string; label: string; level: number; implicit?: string }[] }[]
  catalysts: { id: number; name: string; affects: string }[]
}
export interface UniqueEntry { id: string; name: string; base: string; type: string; level?: number; league?: string }
export interface AnointEntry { id: number; name: string; recipe: string[]; lines: string[] }

export interface TreeNode {
  id: number; name: string; x: number; y: number; kind?: string; group?: number; orbit?: number; ascendancy?: string
  edges: number[]; lines?: string[]; attribute: boolean; choice: boolean; start?: unknown
  /** PoB2 art names: icon, notable glow and frames for unallocated, path and allocated. */
  icon?: string; effect?: string; frames?: [string, string, string]
  /** Half-widths in tree units of the icon and its frame (PoB2's targetSize). */
  size?: number; frame?: number
}
export interface TreeArc { a: number; b: number; r: number; cx: number; cy: number }
/** Class or ascendancy artwork placed on the tree; sizes are half-widths in tree units. */
export interface TreeBackground { image: string; x: number; y: number; size: number; ring?: number; active?: number }
export interface TreeClass {
  name: string; id: number; start?: number; background?: TreeBackground; ascendancies?: (TreeBackground & { name: string })[]
}
export interface TreeGeometry { version: string; nodes: TreeNode[]; arcs: TreeArc[]; classes: TreeClass[] }

export interface NodePowerRow {
  id: number; name: string; kind?: string; alloc: boolean; ascendancy?: string; distance: number
  offence?: number; defence?: number; single?: number; path?: number
}
export interface GemPowerRow {
  id: string; name: string; lineage: boolean; legacy: boolean; level: number; tier?: number; value: number; delta: number; grants_skill: boolean
}

export interface CalcCell { text: string; path?: string; breakdown?: boolean; colour?: string }
export interface CalcRow { label?: string; colour?: string; header?: boolean; cells: CalcCell[] }
export interface CalcGroup { label: string; extra?: string; collapsed?: boolean; rows: CalcRow[] }
export interface CalcSection { id: string; group: number; width: number; colour?: string; groups: CalcGroup[] }
export interface CalcSkillGroup { index: number; label: string; enabled: boolean; skills: { index: number; name: string }[] }
export type CalcMode = 'UNBUFFED' | 'BUFFED' | 'COMBAT' | 'EFFECTIVE'
export interface CalcView { skill?: number; active?: number; mode?: CalcMode; minion?: boolean }
export interface CalcsData {
  sections: CalcSection[]; skills: CalcSkillGroup[]; skill: number; active: number; mode: CalcMode
  modes: { value: CalcMode; label: string }[]; minion: boolean; has_minion: boolean
}
export type BreakdownSection =
  | { type: 'text'; lines: string[] }
  | { type: 'table'; label?: string; footer?: string; columns: { label: string; right?: boolean }[]; rows: { cells: (string | number)[]; node?: number }[]; total: number }
export interface Breakdown { path?: string; stat?: string; missing?: boolean; label?: string; group?: string; value?: string; sections: BreakdownSection[] }

export const plannerApi = {
  list: (legacy: { id: string; name: string }[]) => invoke<PlannerMeta[]>('planner_list', { legacy }),
  open: (id: string) => invoke<PlannerOpened>('planner_open', { id }),
  create: (characterClass: string, level: number, name: string) => invoke<PlannerOpened>('planner_new', { class: characterClass, level, name }),
  import: (text: string, name: string) => invoke<PlannerMeta>('planner_import', { text, name }),
  apply: (id: string, ops: PlannerOp[], label: string) => invoke<PlannerReport>('planner_apply', { id, ops, label, full: true }),
  history: (id: string, redo: boolean) => invoke<PlannerReport>('planner_history', { id, redo }),
  preview: (id: string, op: PlannerOp) => invoke<PlannerPreview>('planner_query', { id, query: { cmd: 'preview', op } }),
  geometry: (id: string) => invoke<TreeGeometry>('planner_query', { id, query: { cmd: 'geometry' } }),
  nodePower: (id: string, metric: string) => invoke<{ rows: NodePowerRow[] }>('planner_query', { id, query: { cmd: 'node_power', metric } }),
  gemPower: (id: string, group: number, metric: string) => invoke<{ rows: GemPowerRow[]; base: number }>('planner_query', { id, query: { cmd: 'gem_power', group, metric } }),
  itemInfo: (id: string, item: { id: number } | { text: string }) => invoke<ItemInfo>('planner_query', { id, query: { cmd: 'item_info', ...item } }),
  itemBases: (id: string) => invoke<ItemBases>('planner_query', { id, query: { cmd: 'item_bases' } }),
  craft: (id: string, spec: CraftSpec) => invoke<CraftResult>('planner_query', { id, query: { cmd: 'craft', spec } }),
  uniques: (id: string) => invoke<{ uniques: UniqueEntry[] }>('planner_query', { id, query: { cmd: 'uniques' } }),
  unique: (id: string, unique: string) => invoke<{ text: string; name: string; type: string }>('planner_query', { id, query: { cmd: 'unique', id: unique } }),
  anoints: (id: string) => invoke<{ anoints: AnointEntry[] }>('planner_query', { id, query: { cmd: 'anoints' } }),
  notes: (id: string) => invoke<{ text: string }>('planner_query', { id, query: { cmd: 'notes' } }),
  calcs: (id: string, view: CalcView) => invoke<CalcsData>('planner_query', { id, query: { cmd: 'calcs', ...view } }),
  breakdown: (id: string, target: { path: string } | { stat: string }, view: CalcView) =>
    invoke<Breakdown>('planner_query', { id, query: { cmd: 'breakdown', ...view, ...target } }),
  save: (id: string) => invoke<PlannerMeta>('planner_save', { id }),
  discard: (id: string) => invoke<PlannerOpened>('planner_discard', { id }),
  saveVersion: (id: string, label: string) => invoke<{ meta: PlannerMeta }>('planner_version', { id, action: 'save', label }),
  restoreVersion: (id: string, version: string) => invoke<PlannerOpened>('planner_version', { id, action: 'restore', version }),
  deleteVersion: (id: string, version: string) => invoke<{ meta: PlannerMeta }>('planner_version', { id, action: 'delete', version }),
  rename: (id: string, name: string) => invoke<PlannerMeta | null>('planner_manage', { id, action: 'rename', name }),
  duplicate: (id: string, name?: string) => invoke<PlannerMeta | null>('planner_manage', { id, action: 'duplicate', name }),
  remove: (id: string) => invoke<null>('planner_manage', { id, action: 'delete' }),
  export: (id: string, shareCode: boolean) => invoke<string>('planner_export', { id, shareCode }),
}
