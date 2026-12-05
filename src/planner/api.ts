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

/** The live session report: PoB2's build report plus planner state. */
export interface PlannerReport extends PobReport {
  points: PlannerPoints; allocated: number[]; history: PlannerHistory; main_group: number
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

export interface TreeNode {
  id: number; name: string; x: number; y: number; kind?: string; group?: number; orbit?: number; ascendancy?: string
  edges: number[]; lines?: string[]; attribute: boolean; choice: boolean; start?: unknown
}
export interface TreeArc { a: number; b: number; r: number; cx: number; cy: number }
export interface TreeGeometry { version: string; nodes: TreeNode[]; arcs: TreeArc[]; classes: { name: string; id: number }[] }

export interface NodePowerRow {
  id: number; name: string; kind?: string; alloc: boolean; ascendancy?: string; distance: number
  offence?: number; defence?: number; single?: number; path?: number
}
export interface GemPowerRow {
  id: string; name: string; lineage: boolean; legacy: boolean; level: number; tier?: number; value: number; delta: number; grants_skill: boolean
}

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
