import { invoke } from '@tauri-apps/api/core'
import type { PobReport, PobScenario } from '../intelligence'

/** A named snapshot of a library build. */
export interface PlannerVersion { id: string; label: string; created: number; dps: number; life: number; es?: number; ehp?: number }

/** Where a synced build originated. */
export type BuildSource =
  | { kind: 'ggg_account'; character: string; league?: string }
  | { kind: 'pob_file'; path: string; origin?: string }
  | { kind: 'pobb_in'; url: string }

/** One build in the local planner library (`pob-library-v2`). */
export interface PlannerMeta {
  id: string; name: string; class: string; ascendancy: string; level: number; skill: string
  dps: number; life: number; es: number; ehp: number; created: number; updated: number
  versions: PlannerVersion[]; legacy?: string; dirty: boolean
  source?: BuildSource; synced_at?: number
}

export interface CharacterImportSummary {
  name: string; class: string; ascendancy: string; level: number; league: string
  equipped: number; jewels: number; skill_groups: number; passives: number
}

export interface SyncedBuild {
  opened: PlannerOpened
  previous_version?: string
  summary?: CharacterImportSummary
}

export interface PobLocalBuild {
  path: string; name: string; origin: string; modified: number
  class: string; ascendancy: string; level: number
}

export interface PlannerPoints {
  used: number; available: number; quest: number; extra: number; ascendancy: number; ascendancy_max: number
  secondary: number; sockets: number; weapon_set_1: number; weapon_set_2: number; weapon_set_3?: number
  weapon_set_count?: 2 | 3; weapon_set_max: number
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

export interface GemInfoProp { label: string; value: string }
export interface GemInfoLine { text: string; unsupported?: boolean }
export interface GemInfoSection { label?: string; lines: GemInfoLine[] }
export interface GemInfo {
  id?: string
  name: string
  gem_type: string
  support: boolean
  color: number
  lineage: boolean
  legacy: boolean
  tier?: number
  tags: string[]
  family?: string
  props: GemInfoProp[]
  description?: string
  sections: GemInfoSection[]
  quality_lines: string[]
  flavour?: string[]
  corrupted: boolean
}
export type GemInfoQuery = { group?: number; index?: number; id?: string; name?: string; level?: number; quality?: number }

/** The live session report: PoB2's build report plus planner state. */
export interface PlannerReport extends PobReport {
  points: PlannerPoints; allocated: number[]; history: PlannerHistory; main_group: number
  items: PlannerItem[]; jewels: PlannerJewel[]; toggles: PlannerToggle[]
  weapon_set: 1 | 2 | 3; weapon_set_count?: 2 | 3; item_slots: PlannerItemSlot[]
  /** PoB2's top bar: level mode, classes and loadouts. Missing from reports of older workers. */
  character?: PlannerCharacter
  before?: Record<string, number>; label?: string; clean?: boolean; restarted?: boolean
}

/**
 * A loadout is the tree, gear, skill and config sets that share one name; PoB2 lists only the
 * names every section matches. `loadout` is the active one, if the active sets form one.
 */
export interface PlannerCharacter { auto: boolean; classes: { id: number; name: string }[]; loadouts: string[]; loadout?: string }

export interface GearPreviewResponse {
  report: PobReport
  source_used: 'saved' | 'draft'
  has_draft: boolean
  same_as_saved: boolean
  revision: string
}

export interface PlannerOpened { meta: PlannerMeta; report: PlannerReport; restarted: boolean }

export interface PlannerIssue {
  id: string
  kind: 'damaged_meta' | 'corrupt_draft'
  message: string
  has_current_xml: boolean
  has_draft_xml: boolean
  name_hint: string
  class_hint: string
  ascendancy_hint: string
  level_hint: number
  version_count: number
}

export interface PlannerPreview {
  stats: Record<string, number>; path?: number; nodes?: number[]; attribute?: number; replacement?: Record<string, number>
  calculations?: Record<string, number>
  comparison_base?: Record<string, number>; pre_equip_shortfalls?: PobReport['pre_equip_shortfalls']; unsupported?: string[]
}

/** Session operations beyond the what-if scenarios. */
export type PlannerOp = PobScenario
  | { kind: 'passive_reset' }
  | { kind: 'remove_gem'; group: number; index: number }
  | { kind: 'replace_gem'; group: number; index: number; id: string; level?: number; quality?: number; enabled?: boolean; role?: 'support' | 'active'; remove_incompatible?: boolean }
  | { kind: 'group'; group: number; enabled?: boolean; full_dps?: boolean; label?: string; slot?: string }
  | { kind: 'move_gem'; group: number; index: number; to: number }
  | { kind: 'move_group'; from: number; to: number }
  | { kind: 'duplicate_group'; group: number }
  | { kind: 'smart_buffs'; active: boolean; group?: number; index?: number }
  | { kind: 'remove_group'; group: number }
  | { kind: 'unequip'; slot: string }
  | { kind: 'class'; class: string; connect?: boolean }
  | { kind: 'level_mode'; auto: boolean }
  | { kind: 'loadout'; action: 'select'; name: string }
  | { kind: 'loadout'; action: 'copy' | 'rename'; from: string; name: string }
  | { kind: 'loadout'; action: 'delete'; name: string; next: string }
  | { kind: 'spec'; action: 'new' | 'copy' | 'rename' | 'delete'; id?: number; name?: string }
  | { kind: 'equip'; id: number; slot: string }
  | { kind: 'add_item'; text: string; slot?: string }
  | { kind: 'edit_item'; id: number; text: string }
  | { kind: 'delete_item'; id: number }
  | { kind: 'weapon_set'; set: 1 | 2 | 3 }
  | { kind: 'flask'; slot: string; active: boolean }
  | { kind: 'anoint'; id: number; node: number }
  | { kind: 'socket_runes'; id: number; sockets?: number; runes: string[] }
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
  lines: ItemInfoLine[]; requirement: ItemRequirement; sockets: number; socket_limit?: number; runes?: string[]
}
export interface RuneOption { name: string; kind: 'Rune' | 'SoulCore'; lines: string[] }
export interface ItemRunesResult { id?: number; socket_limit: number; sockets: number; runes: string[]; options: RuneOption[] }
export interface RankedAnointRow { id: number; name: string; delta: number; pct: number; allocated?: boolean; recipe: string[]; lines: string[] }
export interface RankedAnointsResult { metric: string; base: number; rows: RankedAnointRow[] }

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
export interface CraftFromItemResult {
  type: string; spec: CraftSpec; result: CraftResult; unmatched?: string[]
}
export interface ItemBases {
  types: { type: string; bases: { name: string; label: string; level: number; implicit?: string }[] }[]
  catalysts: { id: number; name: string; affects: string }[]
}
export interface UniqueEntry { id: string; name: string; base: string; type: string; level?: number; league?: string }
export interface AnointEntry { id: number; name: string; recipe: string[]; lines: string[] }

export interface TreeNode {
  id: number; name: string; x: number; y: number; kind?: string; group?: number; orbit?: number; ascendancy?: string
  edges: number[]; lines?: string[]; attribute: boolean; choice: boolean; start?: unknown; contains_socket?: boolean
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
export interface GemAttrShortfall {
  stat: string; required: number; available: number; missing: number; count: number
}
export interface GemPowerRow {
  id: string; name: string; lineage: boolean; legacy: boolean; color?: number; level: number; tier?: number
  cost_multiplier?: number
  value: number; delta: number; standalone_delta?: number; utility?: boolean; grants_skill?: boolean; unmodeled?: boolean
  spirit_required?: number; spirit_available?: number; spirit_shortfall?: number
  attr_shortfall?: GemAttrShortfall; assumes_requirements_met?: boolean
  has_buff?: boolean; buff_applied?: boolean; buff_keys?: string[]; buff_label?: string
  buff_blocked?: string; buff_conflict_note?: string
}
export interface IncompatibleSupportRow {
  id: string; name: string; color?: number; tier?: number; lineage?: boolean; reason: string
}
export interface GemPowerResult {
  group: number; metric: string; replace?: number; replaced_name?: string; base: number
  spirit_total?: number; spirit_available?: number; socket_limit_reached?: boolean
  buffs_active?: boolean
  rows: GemPowerRow[]; incompatible?: IncompatibleSupportRow[]
}
export interface ActiveReplaceShortfall {
  kind: 'spirit' | 'attr' | 'level'; stat?: string; required: number; available: number; missing: number
}
export interface ActiveReplacePreview {
  group: number; index: number
  candidate: {
    id: string; name: string; color: number; level: number; quality: number; max_level: number; has_quality: boolean
    req_level?: number; req_str?: number; req_dex?: number; req_int?: number
    disable_reason?: string; spirit_required?: number; spirit_available?: number; spirit_shortfall?: number
  }
  compatible_supports: { index: number; name: string }[]
  incompatible_supports: { index: number; name: string; reason: string }[]
  metric: string; base_dps: number; new_dps: number; delta_dps: number
  shortfalls: ActiveReplaceShortfall[]; assumes_requirements_met: boolean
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
  | {
    type: 'table'; label?: string; footer?: string; columns: { label: string; right?: boolean }[]
    rows: { cells: (string | number)[]; node?: number; slot?: string; skill?: boolean }[]; total: number
  }
export interface Breakdown { path?: string; stat?: string; missing?: boolean; label?: string; group?: string; value?: string; sections: BreakdownSection[] }

export const plannerApi = {
  list: (legacy: { id: string; name: string }[]) => invoke<PlannerMeta[]>('planner_list', { legacy }),
  open: (id: string) => invoke<PlannerOpened>('planner_open', { id }),
  create: (characterClass: string, level: number, name: string) => invoke<PlannerOpened>('planner_new', { class: characterClass, level, name }),
  import: (text: string, name: string) => invoke<PlannerMeta>('planner_import', { text, name }),
  importSync: (text: string, name: string, targetId?: string) =>
    invoke<SyncedBuild>('planner_import_sync', { text, name, targetId }),
  syncAccount: (character: string, targetId?: string, refresh = true) =>
    invoke<SyncedBuild>('planner_sync_account', { character, targetId, refresh }),
  scanPobBuilds: () => invoke<PobLocalBuild[]>('planner_scan_pob_builds'),
  importPobFile: (path: string, targetId?: string, name?: string) =>
    invoke<SyncedBuild>('planner_import_pob_file', { path, targetId, name }),
  syncSource: (id: string) => invoke<SyncedBuild>('planner_sync_source', { id }),
  apply: (id: string, ops: PlannerOp[], label: string) => invoke<PlannerReport>('planner_apply', { id, ops, label, full: true }),
  history: (id: string, redo: boolean, steps?: number) => invoke<PlannerReport>('planner_history', { id, redo, steps }),
  preview: (id: string, op: PlannerOp) => invoke<PlannerPreview>('planner_query', { id, query: { cmd: 'preview', op } }),
  geometry: (id: string) => invoke<TreeGeometry>('planner_query', { id, query: { cmd: 'geometry' } }),
  nodePower: (id: string, metric: string) => invoke<{ rows: NodePowerRow[] }>('planner_query', { id, query: { cmd: 'node_power', metric } }),
  gemPower: (id: string, group: number, metric: string, replace?: number, buffsActive?: boolean) =>
    invoke<GemPowerResult>('planner_query', {
      id,
      query: { cmd: 'gem_power', group, metric, replace, buffs_active: buffsActive },
    }),
  activeReplacePreview: (id: string, group: number, index: number, gemId: string) =>
    invoke<ActiveReplacePreview>('planner_query', {
      id,
      query: { cmd: 'active_replace_preview', group, index, id: gemId },
    }),
  itemInfo: (id: string, item: { id: number } | { text: string }) => invoke<ItemInfo>('planner_query', { id, query: { cmd: 'item_info', ...item } }),
  itemRunes: (id: string, item: { id: number } | { text: string }) => invoke<ItemRunesResult>('planner_query', { id, query: { cmd: 'item_runes', ...item } }),
  gemInfo: (id: string, query: GemInfoQuery): Promise<GemInfo> => invoke<GemInfo>('planner_query', { id, query: { ...query, cmd: 'gem_info' } }),
  itemBases: (id: string) => invoke<ItemBases>('planner_query', { id, query: { cmd: 'item_bases' } }),
  craft: (id: string, spec: CraftSpec) => invoke<CraftResult>('planner_query', { id, query: { cmd: 'craft', spec } }),
  craftFromItem: (id: string, itemId: number) => invoke<CraftFromItemResult>('planner_query', { id, query: { cmd: 'craft_from_item', id: itemId } }),
  uniques: (id: string) => invoke<{ uniques: UniqueEntry[] }>('planner_query', { id, query: { cmd: 'uniques' } }),
  unique: (id: string, unique: string) => invoke<{ text: string; name: string; type: string }>('planner_query', { id, query: { cmd: 'unique', id: unique } }),
  anoints: (id: string) => invoke<{ anoints: AnointEntry[] }>('planner_query', { id, query: { cmd: 'anoints' } }),
  rankAnoints: (id: string, metric: string) => invoke<RankedAnointsResult>('planner_query', { id, query: { cmd: 'rank_anoints', metric } }),
  notes: (id: string) => invoke<{ text: string }>('planner_query', { id, query: { cmd: 'notes' } }),
  classCheck: (id: string, className: string) => invoke<{ connected: boolean; passives: number }>('planner_query', { id, query: { cmd: 'class_check', class: className } }),
  calcs: (id: string, view: CalcView) => invoke<CalcsData>('planner_query', { id, query: { cmd: 'calcs', ...view } }),
  breakdown: (id: string, target: { path: string } | { stat: string }, view: CalcView) =>
    invoke<Breakdown>('planner_query', { id, query: { cmd: 'breakdown', ...view, ...target } }),
  gearPreview: (id: string, source: 'saved' | 'draft', item?: string, slot?: string) =>
    invoke<GearPreviewResponse>('planner_gear_preview', { id, source, item, slot }),
  compareSnapshot: (id: string, target: 'saved' | 'draft' | 'version', version?: string) =>
    invoke<PobReport>('planner_compare_snapshot', { id, target, version }),
  save: (id: string) => invoke<PlannerMeta>('planner_save', { id }),
  discard: (id: string) => invoke<PlannerOpened>('planner_discard', { id }),
  saveVersion: (id: string, label: string) => invoke<{ meta: PlannerMeta }>('planner_version', { id, action: 'save', label }),
  restoreVersion: (id: string, version: string) => invoke<PlannerOpened>('planner_version', { id, action: 'restore', version }),
  deleteVersion: (id: string, version: string) => invoke<{ meta: PlannerMeta }>('planner_version', { id, action: 'delete', version }),
  rename: (id: string, name: string) => invoke<PlannerMeta | null>('planner_manage', { id, action: 'rename', name }),
  duplicate: (id: string, name?: string) => invoke<PlannerMeta | null>('planner_manage', { id, action: 'duplicate', name }),
  remove: (id: string) => invoke<null>('planner_manage', { id, action: 'delete' }),
  export: (id: string, shareCode: boolean) => invoke<string>('planner_export', { id, shareCode }),
  diagnose: () => invoke<PlannerIssue[]>('planner_diagnose'),
  exportSaved: (id: string, shareCode: boolean) => invoke<string>('planner_export_saved', { id, shareCode }),
  recoverMeta: (id: string, name?: string) => invoke<PlannerMeta>('planner_recover_meta', { id, name }),
  quarantineDraft: (id: string) => invoke<PlannerMeta | null>('planner_quarantine_draft', { id }),
}
