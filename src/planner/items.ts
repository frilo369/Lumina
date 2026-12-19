import { currencyIconHtml } from '../currency-view'
import { intel, preferences } from '../intelligence'
import { itemIntelligence } from '../intelligence-view'
import { shortlistStrip } from '../item-price-check'
import { isComparableGear } from '../items'
import { formatPoeTermsHtml } from '../poe-terms'
import { state, view } from '../state'
import { e, icon, safeItem } from '../ui'
import { findUpgradeGoal, upgradeGoalsStore } from '../upgrade-goal'
import { askingPriceBar, buyVsCraftPanel, orphanedGoalsBanner, resolveWorkbenchDecisionContext, upgradeGoalStrip } from '../workbench-decision'
import { normalizeItemRaw, workbenchBuild } from '../workbench-build'
import type { CraftResult, ItemInfo, PlannerItem, PlannerPreview, PlannerReport } from './api'
import { gearVisual } from './gear-art'
import { configQuickControls } from './config-model'
import {
  CRAFT_MOD_TAGS, affixCounts, anointMatches, anointRecipeCost, craftState, defaultSelectedItemId, dollStageSlots,
  filterSeriesChoices, findTier, firstFittingSlot, fitsSlot, formatCraftRoll, itemsCache, itemsState,
  poolAlternativesForSlot, rankedAnointMatches, rarityTone, seriesChoices, stashRows, stripWeaponSetSlotSuffix, summarizeGearReadiness,
  tierLabel, uniqueMatches, withItemClass, type StashFilter, type StashSort, type UniqueCategoryFilter,
} from './items-model'
import { fmt } from './settings'

const off = (busy: boolean) => busy ? ' disabled' : ''
const slotArea = (slot: string) => stripWeaponSetSlotSuffix(slot).toLowerCase().replace(/[^a-z0-9]+/g, '')
const dollShortLabels: Record<string, string> = { 'Charm 1': 'C1', 'Charm 2': 'C2', 'Charm 3': 'C3' }

function itemById(report: PlannerReport, id: number | undefined) {
  return id ? report.items.find(item => item.id === id) : undefined
}

function activeTargetSlot() {
  return itemsState.pasteSlot || itemsState.slot || ''
}

function readinessStrip(report: PlannerReport, buildId: string) {
  const ready = summarizeGearReadiness(report)
  const firstEmpty = ready.emptyCoreSlots[0] ?? ''
  const slotBadge = ready.emptyCoreSlots.length === 0
    ? '<span class="pill is-good">' + icon('check', 12) + ready.equippedCore + '/' + ready.totalCore + ' equipped</span>'
    : '<button type="button" class="pill is-warn planner-ready-btn" data-action="planner-empty-slot:' +
      encodeURIComponent(firstEmpty) + '" title="Jump to empty slot: ' + e(firstEmpty) + '">' +
      ready.equippedCore + '/' + ready.totalCore + ' equipped · Empty: ' + e(firstEmpty) + '</button>'

  const resPills = ready.resists.map(r => {
    if (!r.known || r.value === undefined) {
      return '<span class="pill is-muted" title="' + e(r.label) + ' resistance unknown (missing from PoB2 output)">' + formatPoeTermsHtml(r.label) + ' Unknown</span>'
    }
    const tone = r.status === 'capped' ? 'is-good' : r.status === 'close' ? 'is-warn' : 'is-danger'
    const tip = r.over > 0 ? r.label + ' capped (' + r.value + '% / ' + r.cap + '%, +' + r.over + '% overcap)' : r.label + ' resistance (' + r.value + '% / ' + r.cap + '%)'
    return '<span class="pill ' + tone + '" title="' + e(tip) + '">' + e(r.label) + ' ' + r.value + '%</span>'
  }).join('')

  const attrPill = ready.attrShortfalls.length
    ? '<span class="pill is-danger" title="Missing attributes for equipped gear or gems">Need ' +
      ready.attrShortfalls.map(a => '+' + a.missing + ' ' + a.label).join(', ') + '</span>'
    : ready.unknownAttrs.length
      ? '<span class="pill is-muted" title="Character attributes missing from PoB2 output">Attrs Unknown</span>'
      : '<span class="pill is-good">Attrs OK</span>'

  const goalCount = buildId ? upgradeGoalsStore.list.filter(g => g.buildId === buildId).length : 0
  const goalPill = goalCount ? '<span class="pill is-accent">' + goalCount + ' upgrade ' + (goalCount === 1 ? 'goal' : 'goals') + '</span>' : ''

  return '<div class="planner-gear-vitals" role="region" aria-label="Gear readiness summary">' +
    slotBadge + '<div class="planner-vitals-res">' + resPills + '</div>' + attrPill + goalPill + '</div>'
}

function toolbar(report: PlannerReport, busy: boolean) {
  const sets = report.sets.gear
  const gearSet = sets.choices.length > 1
    ? '<label class="planner-items-set"><span>Gear set</span><select id="planner-gearset"' + off(busy) + '>' +
      sets.choices.map(row => '<option value="' + row.id + '"' + (row.id === sets.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></label>' : ''
  const count = (report.weapon_set_count ?? 2) >= 3 || report.weapon_set === 3 ? 3 : 2
  const wSets = count === 3 ? ([1, 2, 3] as const) : ([1, 2] as const)
  const romans = { 1: 'I', 2: 'II', 3: 'III' } as const
  const weapon = '<div class="quick-chips" role="group" aria-label="Weapon set">' + wSets.map(set =>
    '<button type="button" data-action="planner-weapon-set:' + set + '" aria-pressed="' + (report.weapon_set === set) + '"' + off(busy) + '>Weapon set ' +
    romans[set] + '</button>').join('') + '</div>'
  const view = '<div class="quick-chips" role="group" aria-label="Equipment view">' +
    '<button type="button" data-action="planner-items-view:doll" aria-pressed="' + (itemsState.view === 'doll') + '">Paper doll</button>' +
    '<button type="button" data-action="planner-items-view:list" aria-pressed="' + (itemsState.view === 'list') + '">List</button></div>'
  const add = '<div class="planner-items-add">' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:paste"' + off(busy) + '>' + icon('copy', 13) + 'Paste</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:craft"' + off(busy) + '>' + icon('plus', 13) + 'Craft</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:unique"' + off(busy) + '>' + icon('star', 13) + 'Uniques</button></div>'
  return '<div class="planner-items-bar">' + gearSet + weapon + view + add + '</div>'
}

function toggleBox(report: PlannerReport, slot: string, busy: boolean) {
  const toggle = report.toggles.find(row => row.slot === slot)
  if (!toggle) return ''
  return '<label class="planner-flask-toggle" title="Use this ' + (/^Charm/.test(slot) ? 'charm' : 'flask') + ' in calculations">' +
    '<input type="checkbox" class="planner-flask-active" data-slot="' + e(slot) + '"' + (toggle.active ? ' checked' : '') + off(busy) +
    ' aria-label="Use ' + e(slot) + '"></label>'
}

function dollCell(report: PlannerReport, slot: string, label: string, busy: boolean, hasGoal: boolean) {
  const entry = report.item_slots.find(row => row.name === slot)
  const item = itemById(report, entry?.item)
  const picked = item ? item.id === itemsState.selected : itemsState.pasteSlot === slot && itemsState.panel !== 'inspect'
  const action = item ? 'planner-item-select:' + item.id : 'planner-item-slot:' + encodeURIComponent(slot)
  const tone = item ? rarityTone(item.rarity) : 'empty'
  const area = slotArea(slot)
  const toggle = report.toggles.find(row => row.slot === slot)
  const inactive = Boolean(item && toggle && !toggle.active)
  const tip = (item ? label + ': ' + item.name + (item.base && item.base !== item.name ? ' (' + item.base + ')' : '') : label + ': Empty — click to add or paste') +
    (inactive ? ' [Inactive in calcs]' : '') + (hasGoal ? ' · Upgrade goal active' : '')
  return '<div class="planner-doll-slot rarity-' + tone + (item?.corrupted ? ' is-corrupted' : '') +
    (inactive ? ' is-inactive' : '') + (hasGoal ? ' has-goal' : '') + (picked ? ' is-picked' : '') + ' area-' + area + '" data-slot="' + e(slot) + '" style="grid-area:' + area + '">' +
    '<button type="button" class="planner-doll-btn" data-slot="' + e(slot) + '" data-action="' + action +
    '" aria-pressed="' + Boolean(picked) + '" aria-label="' + e(tip) + '"' +
    (item ? ' data-item-tip="slot:' + e(slot) + '"' : ' title="' + e(tip) + '"') + '>' +
    gearVisual(item, slot, 'doll') +
    (!item ? '<span class="planner-doll-empty-label">' + e(dollShortLabels[label] ?? label) + '</span>' : '') +
    '</button>' + (hasGoal ? '<span class="planner-doll-goal-dot" aria-hidden="true" title="Upgrade goal saved for ' + e(label) + '"></span>' : '') +
    toggleBox(report, slot, busy) + '</div>'
}

function weaponSetHeader(report: PlannerReport, side: 'left' | 'right', busy: boolean) {
  const area = side === 'left' ? 'wset1' : 'wset2'
  const count = (report.weapon_set_count ?? 2) >= 3 || report.weapon_set === 3 ? 3 : 2
  const wSets = count === 3 ? ([1, 2, 3] as const) : ([1, 2] as const)
  const romans = { 1: 'I', 2: 'II', 3: 'III' } as const
  return '<div class="planner-doll-wset area-' + area + '" style="grid-area:' + area + '" role="group" aria-label="Weapon set">' +
    wSets.map(set =>
      '<button type="button" class="planner-wset-btn" data-action="planner-weapon-set:' + set +
      '" aria-pressed="' + (report.weapon_set === set) + '" title="Switch to Weapon Set ' + romans[set] + '"' + off(busy) + '>' +
      romans[set] + '</button>',
    ).join('') + '</div>'
}

export function dollCaption(report: PlannerReport, buildId: string) {
  const item = itemById(report, itemsState.selected)
  const slot = stripWeaponSetSlotSuffix(itemsState.pasteSlot || itemsState.slot || item?.slots[0] || '')
  const goal = buildId && slot ? findUpgradeGoal(upgradeGoalsStore.list, buildId, report.character?.loadout, slot) : undefined
  if (item) {
    const tone = rarityTone(item.rarity)
    return '<div class="planner-doll-caption">' +
      '<span class="planner-doll-caption-slot">' + e(item.slots[0] ?? 'Stash') + '</span>' +
      '<strong class="rarity-' + tone + '">' + e(item.name) + '</strong>' +
      (item.base && item.base !== item.name ? '<span class="planner-doll-caption-base">' + e(item.base) + '</span>' : '') +
      (goal ? '<span class="pill is-accent">Goal ≤ ' + fmt(goal.budgetAmount, 0) + ' ' + e(goal.budgetCurrency.replace(' Orb', '')) + '</span>' : '') +
      '</div>'
  }
  if (itemsState.pasteSlot) {
    return '<div class="planner-doll-caption">' +
      '<span class="planner-doll-caption-slot">' + e(itemsState.pasteSlot) + '</span>' +
      '<span class="muted">Empty slot selected — Paste, Craft, or choose a Unique</span></div>'
  }
  return '<div class="planner-doll-caption"><span class="muted">Click any slot on the paper doll to inspect, compare, or craft an upgrade.</span></div>'
}

function slotCard(report: PlannerReport, slot: string, label: string, busy: boolean, nodeId?: number) {
  const entry = report.item_slots.find(row => row.name === slot)
  const item = itemById(report, entry?.item)
  const picked = item && item.id === itemsState.selected
  const action = item ? 'planner-item-select:' + item.id : 'planner-item-slot:' + encodeURIComponent(slot)
  return '<div class="planner-slot rarity-' + (item ? rarityTone(item.rarity) : 'empty') + (picked ? ' is-picked' : '') + '" data-slot="' + e(slot) + '" style="grid-area:' + slotArea(slot) + '">' +
    '<button type="button" class="planner-slot-main" data-slot="' + e(slot) + '" data-action="' + action + '" aria-pressed="' + Boolean(picked) +
    '" aria-label="' + e(label + ': ' + (item ? item.name : 'empty')) + '"' +
    (item ? ' data-item-tip="slot:' + e(slot) + '"' : '') + '>' +
    gearVisual(item, slot, 'md') +
    '<span class="planner-slot-copy"><small>' + e(label) + '</small><b>' + e(item ? item.name : 'Empty') + '</b>' + (item && item.base !== item.name ? '<span>' + e(item.base) + '</span>' : '') + '</span>' +
    '</button>' +
    (nodeId ? '<button type="button" class="button pob-btn-compact planner-jewel-tree" data-action="planner-tree-focus:' + nodeId + '" title="Focus this jewel socket on the passive tree">' + icon('compass', 12) + 'Tree</button>' : '') +
    toggleBox(report, slot, busy) + '</div>'
}

function equipped(report: PlannerReport, busy: boolean, buildId: string) {
  const slots = report.item_slots.filter(row => !/^Jewel /.test(row.name))
  const doll = slots.filter(row => dollStageSlots.includes(stripWeaponSetSlotSuffix(row.name)))
  const rest = slots.filter(row => !doll.includes(row))
  const swap = report.weapon_set === 3 ? ' (III)' : report.weapon_set === 2 ? ' (II)' : ''
  const label = (name: string) => stripWeaponSetSlotSuffix(name) + (/^Weapon/.test(name) ? swap : '')
  const loadout = report.character?.loadout
  const hasGoalFor = (slot: string) => Boolean(buildId && findUpgradeGoal(upgradeGoalsStore.list, buildId, loadout, stripWeaponSetSlotSuffix(slot)))

  const dollHtml = itemsState.view === 'doll'
    ? '<div class="planner-doll-stage"><div class="planner-doll">' +
      weaponSetHeader(report, 'left', busy) +
      weaponSetHeader(report, 'right', busy) +
      doll.map(row => dollCell(report, row.name, label(row.name), busy, hasGoalFor(row.name))).join('') +
      '</div>' + dollCaption(report, buildId) + '</div>'
    : '<div class="planner-slot-list">' + doll.map(row => slotCard(report, row.name, label(row.name), busy)).join('') + '</div>'
  const extras = rest.length ? '<div class="planner-slot-list is-compact">' + rest.map(row => slotCard(report, row.name, label(row.name), busy)).join('') + '</div>' : ''
  const sockets = report.jewels.length
    ? '<h3 class="planner-items-head">Jewel sockets <small>' + report.jewels.filter(row => row.item).length + '/' + report.jewels.length + '</small></h3>' +
      '<div class="planner-slot-list is-compact">' + report.jewels.map(row => slotCard(report, row.slot, 'Socket ' + row.node, busy, row.node)).join('') + '</div>'
    : '<p class="fine">Allocate jewel sockets on the passive tree to equip jewels.</p>'
  return dollHtml + extras + sockets
}

function stash(report: PlannerReport) {
  const targetSlot = activeTargetSlot()
  const activeFilter: StashFilter = itemsState.stash === 'fits' && !targetSlot ? 'all' : itemsState.stash
  const rows = stashRows(report.items, activeFilter, itemsState.sort, itemsState.query, targetSlot)
  const filters: [StashFilter, string][] = [
    ['all', 'All'],
    ['equipped', 'Equipped'],
    ['unused', 'Unused'],
    ...(targetSlot ? [['fits', 'Fits ' + stripWeaponSetSlotSuffix(targetSlot)] as [StashFilter, string]] : []),
  ]
  const sorts: [StashSort, string][] = [['slot', 'Slot'], ['name', 'Name'], ['rarity', 'Rarity'], ['type', 'Type']]
  return '<section class="planner-stash"><h3 class="planner-items-head">Build item pool <small>' + report.items.length + '</small></h3>' +
    '<div class="planner-stash-tools"><input type="search" id="planner-stash-search" placeholder="Filter items by name, base, type" aria-label="Filter items" value="' + e(itemsState.query) + '">' +
    '<div class="quick-chips" role="group" aria-label="Show items">' + filters.map(([id, label]) =>
      '<button type="button" data-action="planner-stash-filter:' + id + '" aria-pressed="' + (activeFilter === id) + '">' + e(label) + '</button>').join('') + '</div>' +
    '<select id="planner-stash-sort" aria-label="Sort items">' + sorts.map(([id, label]) =>
      '<option value="' + id + '"' + (itemsState.sort === id ? ' selected' : '') + '>Sort: ' + label + '</option>').join('') + '</select></div>' +
    '<div id="planner-stash-rows">' + stashList(report, rows) + '</div></section>'
}

export function stashList(
  report: PlannerReport,
  rows = stashRows(
    report.items,
    itemsState.stash === 'fits' && !activeTargetSlot() ? 'all' : itemsState.stash,
    itemsState.sort,
    itemsState.query,
    activeTargetSlot(),
  ),
) {
  if (!rows.length) {
    return report.items.length
      ? '<div class="empty"><p class="fine">No items match.</p><button type="button" class="button pob-btn-compact mt" data-action="planner-stash-reset">Reset filters</button></div>'
      : '<p class="fine">No items yet. Craft, paste or pick a unique to add one.</p>'
  }
  const targetSlot = activeTargetSlot()
  return '<ul class="planner-stash-list" data-scroll-key="planner-stash-list">' + rows.map(item => {
    const canQuickEquip = Boolean(targetSlot && !item.slots.includes(targetSlot) && fitsSlot(item, targetSlot))
    return '<li class="planner-stash-row">' +
      '<button type="button" class="planner-stash-item rarity-' + rarityTone(item.rarity) + (item.id === itemsState.selected ? ' is-picked' : '') +
      '" data-action="planner-item-select:' + item.id + '" data-item-tip="item:' + item.id + '"' +
      ' aria-label="' + e(item.name + (item.base && item.base !== item.name ? ' · ' + item.base : '') +
        (canQuickEquip ? ' · Double-click to equip in ' + targetSlot : '')) + '"' +
      (canQuickEquip ? ' data-quick-equip="' + item.id + '"' : '') + '>' +
      gearVisual(item, item.slots[0] ?? '', 'sm') +
      '<span class="planner-stash-copy"><b>' + e(item.name) + '</b><span>' + e(item.base) + '</span></span>' +
      '<small>' + (item.slots.length ? e(item.slots.join(', ')) : item.other_sets ? 'Other set' + (item.other_sets > 1 ? 's' : '') : 'Pool') + '</small></button>' +
      (canQuickEquip
        ? '<button type="button" class="button pob-btn-compact planner-stash-equip-btn" data-action="planner-stash-quick-equip:' + item.id +
          '" title="Equip directly in ' + e(targetSlot) + '">Equip</button>'
        : '') +
      '</li>'
  }).join('') + '</ul>'
}

function tierChip(line: ItemInfo['lines'][number]) {
  if (!line.tier) return ''
  const tier = line.tier
  const title = (tier.type === 'P' ? 'Prefix' : 'Suffix') + ' tier ' + tier.tier + ' of ' + tier.of + (tier.affix ? ' · ' + tier.affix : '') +
    (tier.level ? ' · item level ' + tier.level : '') + (tier.approximate ? ' · roll is outside the tier range (catalyst or corruption)' : '') +
    ' · inferred from PoB2 mod data'
  const tone = tier.tier === 1 ? ' is-top' : tier.tier <= 3 ? ' is-high' : ''
  return '<span class="planner-tier' + tone + '" title="' + e(title) + '">' + tierLabel(tier) + '</span>'
}

function itemLines(info: ItemInfo | undefined, item: PlannerItem) {
  if (!info) return '<pre class="planner-item-raw" data-scroll-key="planner-item-raw">' + e(item.text) + '</pre>'
  if (!info.lines.length) return '<p class="fine">No modifiers.</p>'
  const counts = affixCounts(info)
  const header = counts
    ? '<div class="planner-affix-counts"><span>Affixes: <b>' + counts.prefixes + '/' + counts.maxPrefix + 'P</b> · <b>' +
      counts.suffixes + '/' + counts.maxSuffix + 'S</b></span>' +
      (counts.openPrefix || counts.openSuffix
        ? '<span class="pill is-accent">' + [counts.openPrefix ? counts.openPrefix + ' open P' : '', counts.openSuffix ? counts.openSuffix + ' open S' : ''].filter(Boolean).join(' · ') + '</span>'
        : '<span class="pill is-muted">Full affixes</span>') +
      '</div>'
    : ''
  let last = ''
  return header + '<ul class="planner-item-lines">' + info.lines.map(line => {
    const divider = last && last !== line.kind ? ' is-split' : ''
    last = line.kind
    const flags = [line.crafted ? 'Crafted' : '', line.fractured ? 'Fractured' : '', line.desecrated ? 'Desecrated' : '', line.unsupported ? 'Not calculated by PoB2' : '']
      .filter(Boolean).map(flag => '<small class="planner-line-flag">' + flag + '</small>').join('')
    return '<li class="is-' + line.kind + divider + (line.unsupported ? ' is-unsupported' : '') + '">' + tierChip(line) + '<span>' + e(line.text) + '</span>' + flags + '</li>'
  }).join('') + '</ul>'
}

function slotOptions(report: PlannerReport, item: Pick<PlannerItem, 'type' | 'sub'> | undefined, chosen: string, stashLabel?: string) {
  const fits = report.item_slots.filter(row => !item || fitsSlot(item, row.name))
  const value = fits.some(row => row.name === chosen) ? chosen : stashLabel ? '' : fits[0]?.name ?? ''
  return (stashLabel ? '<option value=""' + (value === '' ? ' selected' : '') + '>' + e(stashLabel) + '</option>' : '') +
    fits.map(row => '<option value="' + e(row.name) + '"' + (row.name === value ? ' selected' : '') + '>' + e(row.name) +
      (row.item ? ' · replaces ' + e(itemById(report, row.item)?.name ?? 'item') : '') + '</option>').join('')
}

interface SwapStatDef {
  key: string
  label: string
  digits: number
  unit?: string
  percentagePoints?: boolean
  lower?: boolean
  percentMod?: boolean
}

const swapKeys: SwapStatDef[] = [
  { key: 'FullDPS', label: 'Full DPS', digits: 1 },
  { key: 'CombinedDPS', label: 'Combined DPS', digits: 1 },
  { key: 'ManaCost', label: 'Mana cost', digits: 0, lower: true },
  { key: 'Life', label: 'Life', digits: 0 },
  { key: 'EnergyShield', label: 'Energy Shield', digits: 0 },
  { key: 'Mana', label: 'Mana', digits: 0 },
  { key: 'Spirit', label: 'Spirit', digits: 0 },
  { key: 'TotalEHP', label: 'EHP', digits: 0 },
  { key: 'Armour', label: 'Armour', digits: 0 },
  { key: 'Evasion', label: 'Evasion', digits: 0 },
  { key: 'FireResist', label: 'Fire res', digits: 0, unit: '%', percentagePoints: true },
  { key: 'ColdResist', label: 'Cold res', digits: 0, unit: '%', percentagePoints: true },
  { key: 'LightningResist', label: 'Lightning res', digits: 0, unit: '%', percentagePoints: true },
  { key: 'ChaosResist', label: 'Chaos res', digits: 0, unit: '%', percentagePoints: true },
  { key: 'Str', label: 'Strength', digits: 0 },
  { key: 'Dex', label: 'Dexterity', digits: 0 },
  { key: 'Int', label: 'Intelligence', digits: 0 },
  { key: 'EffectiveMovementSpeedMod', label: 'Move speed', digits: 0, unit: '%', percentMod: true },
]

function formatSwapVal(value: number | undefined, stat: SwapStatDef) {
  if (value === undefined || !Number.isFinite(value)) return '<span class="is-unavail" title="Unavailable from PoB2">Unavailable</span>'
  const num = stat.percentMod ? (value - 1) * 100 : value
  return e(fmt(num, stat.digits) + (stat.unit ?? ''))
}

function swapConditions(report: PlannerReport) {
  const config = configQuickControls(report.settings)
  const boss = config.boss?.choices.find(choice => choice.value === config.boss?.active)?.label
  const activeSkill = report.skill_groups.find(group => group.id === report.main_group)
  const conditionNames = config.toggles.filter(row => row.active).map(row =>
    row.key.endsWith('Charges') ? row.label + ' charges' : row.label)
  const choices = [
    activeSkill ? ['Main skill', activeSkill.label || activeSkill.name] : undefined,
    ['Weapon set', String(report.weapon_set)],
    boss ? ['Enemy', boss] : undefined,
    conditionNames.length ? ['Enabled conditions', conditionNames.join(', ')] : undefined,
  ]
  return '<details class="planner-swap-context" data-details-key="planner-swap-context"><summary>PoB2 calculation setup</summary>' +
    '<dl class="planner-swap-pair">' + choices.flatMap(pair => pair ? ['<div><dt>' +
      e(pair[0]) + '</dt><dd>' + e(pair[1]) + '</dd></div>'] : []).join('') + '</dl>' +
    '<p class="fine">Both sides use the active build setup. Results describe the whole swap; they do not isolate an individual modifier.</p></details>'
}

function renderPreviewDiff(
  report: PlannerReport,
  slot: string,
  preview: PlannerPreview | undefined,
  failed: string | undefined,
  kind: 'swap' | 'impact' = 'swap',
  readonlyNote = 'Read-only preview — your build is unchanged until you click Apply (Equip).',
  candidate?: string,
) {
  if (failed) return '<p class="planner-swap-note is-down" role="status">' + e(failed) + '</p>'
  if (!preview) return '<p class="fine" role="status">Previewing with PoB2 (read-only)…</p>'
  const after = preview.stats ?? {}
  // Only the calculator's same-pass baseline is comparable to its replacement.
  const before = preview.comparison_base ?? {}
  const equippedSlot = report.item_slots.find(row => row.name === slot)
  const equipped = equippedSlot
    ? equippedSlot.item ? itemById(report, equippedSlot.item)?.name ?? 'Equipped item' : 'Empty slot'
    : 'Current slot contents unavailable'
  const replacement = kind === 'impact' ? 'Empty slot' : candidate ?? 'Candidate item'
  const pair = '<dl class="planner-swap-pair" aria-label="Compared items"><div><dt>Current</dt><dd>' + e(equipped) +
    '</dd></div><div><dt>' + (kind === 'impact' ? 'If removed' : 'Candidate') + '</dt><dd>' + e(replacement) + '</dd></div></dl>'
  let upCount = 0
  let downCount = 0
  let compared = 0
  let unknown = 0
  let gain = ""
  let loss = ""
  const rows = swapKeys.flatMap(stat => {
    const rawA = before[stat.key]
    const rawB = after[stat.key]
    const hasA = Number.isFinite(rawA)
    const hasB = Number.isFinite(rawB)
    if (!hasA && !hasB) return []
    if (hasA !== hasB) {
      unknown++
      return ['<tr class="is-unavail-row"><th scope="row">' + e(stat.label) + '</th>' +
        '<td class="num">' + formatSwapVal(rawA, stat) + '</td>' +
        '<td class="num">' + formatSwapVal(rawB, stat) + '</td>' +
        '<td class="num"><span class="is-unavail">Unavailable</span></td></tr>']
    }
    compared++
    const a = stat.percentMod ? (rawA - 1) * 100 : rawA
    const b = stat.percentMod ? (rawB - 1) * 100 : rawB
    const threshold = stat.digits ? 0.05 : 0.5
    if (Math.abs(b - a) < threshold) return []
    const delta = b - a
    const better = (delta > 0) !== Boolean(stat.lower)
    if (better) upCount++
    else downCount++
    const absStr = fmt(Math.abs(delta), stat.digits)
    const sign = delta > 0 ? '+' : '−'
    const fullUnit = stat.percentagePoints ? ' percentage points' : (stat.unit ?? '')
    const highlight = stat.label + ' ' + sign + absStr + (stat.percentagePoints ? ' pp' : fullUnit)
    if (better && !gain) gain = highlight
    if (!better && !loss) loss = highlight
    const glyph = better ? '▲ ' : '▼ '
    const unitHtml = stat.percentagePoints
      ? '<span aria-hidden="true"> pp</span><span class="sr-only">' + e(fullUnit) + '</span>'
      : e(stat.unit ?? '')
    return ['<tr class="' + (better ? 'is-up' : 'is-down') + '"><th scope="row">' + e(stat.label) + '</th>' +
      '<td class="num">' + e(fmt(a, stat.digits) + (stat.unit ?? '')) + '</td>' +
      '<td class="num">' + e(fmt(b, stat.digits) + (stat.unit ?? '')) + '</td>' +
      '<td class="num"><b class="' + (better ? 'positive' : 'negative') + '" title="' + e(sign + absStr + fullUnit) + '">' +
      '<span aria-hidden="true">' + glyph + '</span>' + e(sign + absStr) + unitHtml +
      '<span class="sr-only">, ' + (better ? 'better' : 'worse') + '</span></b></td></tr>']
  })
  const shortfalls = Object.entries(preview.pre_equip_shortfalls ?? {})
  const short = shortfalls.map(([attribute, value]) =>
    '<span class="pill is-danger"><span aria-hidden="true">■ </span>Needs +' + fmt(Number(value), 0) + ' ' + e(attribute) + ' before equipping</span>').join('')
  const tone = shortfalls.length ? 'is-danger' : upCount && downCount ? 'is-warn' : downCount ? 'is-danger' : upCount ? 'is-good' : 'is-info'
  const badgeGlyph = shortfalls.length ? '■ ' : upCount && downCount ? '◆ ' : downCount ? '▼ ' : upCount ? '▲ ' : '● '
  const badgeWord = kind === 'impact'
    ? (!compared ? 'Unverified' : downCount ? 'Loss shown' : 'No loss shown')
    : (shortfalls.length ? 'Blocked' : !compared ? 'Unverified' : upCount && downCount ? 'Trade-off' : downCount ? 'Loss shown' : upCount ? 'Gain shown' : 'No change shown')
  const heading = kind === 'impact' ? 'Impact if removed from ' + slot : 'Preview if equipped in ' + slot
  const summaryText = shortfalls.length
    ? 'Attribute shortfall before equipping'
    : upCount && downCount
      ? '+' + upCount + ' better / −' + downCount + ' worse'
      : upCount
        ? upCount + ' stat' + (upCount === 1 ? '' : 's') + ' improved'
        : downCount
          ? downCount + ' stat' + (downCount === 1 ? '' : 's') + ' worsened'
          : !compared ? 'No verified stat comparison' : 'No measured headline change'
  const highlights = [gain ? 'Gain: ' + gain : '', loss ? 'Loss: ' + loss : ''].filter(Boolean)
  const coverage = !compared
    ? 'PoB2 did not return comparable before and after values. Missing values are not zero.'
    : unknown ? unknown + ' stat' + (unknown === 1 ? ' is' : 's are') + ' missing one side and left out of the summary.' : ''

  return '<div class="planner-swap" role="status" aria-label="Read-only preview for ' + e(slot) + '">' +
    '<div class="planner-swap-head"><div><span class="verdict-tag ' + tone + '"><span aria-hidden="true">' + badgeGlyph + '</span>' + badgeWord + '</span>' +
    '<h4>' + e(heading) + '</h4></div>' +
    '<small class="planner-swap-summary">' + e(summaryText) + '</small></div>' +
    pair + (highlights.length ? '<p class="fine"><strong>Highlights:</strong> ' + highlights.map(e).join(' / ') + '</p>' : '') +
    '<p class="fine planner-swap-readonly">' + e(readonlyNote) + '</p>' +
    (coverage ? '<p class="fine planner-swap-note">' + e(coverage) + '</p>' : '') +
    swapConditions(report) +
    (short ? '<div class="pill-row mt-xs">' + short + '</div>' : '') +
    (rows.length
      ? '<div class="planner-swap-scroll" data-scroll-key="planner-swap-scroll"><table class="planner-swap-table"><thead><tr>' +
        '<th scope="col">Stat</th><th scope="col" class="num">Current</th><th scope="col" class="num">' +
        (kind === 'impact' ? 'If removed' : 'Candidate') + '</th><th scope="col" class="num">Change</th>' +
        '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
      : (compared ? '<p class="fine">No change to the headline stats at the displayed precision.</p>' : '')) +
    (preview.unsupported?.length ? '<p class="fine">PoB2 does not calculate: ' + preview.unsupported.map(e).join('; ') + '</p>' : '') + '</div>'
}

export function swapSummary(report: PlannerReport) {
  const swap = itemsCache.swap
  if (!swap || swap.report !== report || swap.id !== itemsState.selected) return ''
  const note = swap.kind === 'impact'
    ? 'Read-only check — shows what removing this item from ' + swap.slot + ' changes.'
    : 'Read-only preview — your build is unchanged until you click Apply (Equip).'
  return renderPreviewDiff(report, swap.slot, swap.preview, swap.failed, swap.kind ?? 'swap', note,
    itemById(report, swap.id)?.name)
}

function draftSwapSummary(report: PlannerReport, key: string) {
  const draft = itemsCache.draftSwap
  if (!draft || draft.report !== report || draft.key !== key) return ''
  return renderPreviewDiff(
    report,
    draft.slot,
    draft.preview,
    draft.failed,
    'swap',
    'Read-only preview — build stays unchanged until you click Add to build.',
    draft.title,
  )
}

function runesBox(report: PlannerReport, item: PlannerItem, info: ItemInfo | undefined, busy: boolean) {
  const limit = info?.socket_limit ?? 0
  if (limit <= 0) return ''
  const cached = itemsCache.runes?.report === report && itemsCache.runes.id === item.id ? itemsCache.runes : undefined
  const data = cached?.data
  const sockets = data?.sockets ?? info?.sockets ?? 0
  const runes = data?.runes ?? info?.runes ?? []
  const filled = runes.filter(Boolean).length
  const pips = Array.from({ length: limit + 1 }, (_, n) =>
    '<button type="button" data-action="planner-rune-sockets:' + n + '" aria-pressed="' + (sockets === n) + '"' + off(busy || (sockets > 0 && !data)) + '>' + n + 'S</button>',
  ).join('')

  let slotsHtml = ''
  if (sockets === 0) {
    slotsHtml = '<p class="fine">0 active sockets — choose socket count above to socket Runes or Soul Cores.</p>'
  } else if (cached?.failed) {
    slotsHtml = '<p class="fine">PoB2 could not load compatible Runes &amp; Soul Cores for this item.</p>'
  } else if (!data) {
    slotsHtml = '<p class="fine" role="status">Loading Runes &amp; Soul Cores…</p>'
  } else {
    const runeOpts = data.options.filter(o => o.kind === 'Rune')
    const coreOpts = data.options.filter(o => o.kind === 'SoulCore')
    const optionHtml = (selected: string) =>
      '<option value="">Empty socket</option>' +
      (runeOpts.length
        ? '<optgroup label="Runes">' + runeOpts.map(opt =>
            '<option value="' + e(opt.name) + '"' + (opt.name === selected ? ' selected' : '') + '>' +
            e(opt.name + ' · ' + opt.lines.join(', ')) + '</option>').join('') + '</optgroup>'
        : '') +
      (coreOpts.length
        ? '<optgroup label="Soul Cores">' + coreOpts.map(opt =>
            '<option value="' + e(opt.name) + '"' + (opt.name === selected ? ' selected' : '') + '>' +
            e(opt.name + ' · ' + opt.lines.join(', ')) + '</option>').join('') + '</optgroup>'
        : '')
    slotsHtml = '<div class="planner-rune-slots">' + Array.from({ length: sockets }, (_, i) => {
      const current = runes[i] ?? ''
      const iconBadge = current ? currencyIconHtml(current, false) : ''
      return '<div class="planner-rune-row">' +
        '<span class="planner-rune-badge" title="Socket ' + (i + 1) + '">' + (iconBadge || '<span class="planner-socket-pip"></span>') + '<span>S' + (i + 1) + '</span></span>' +
        '<select class="planner-rune-select" data-rune-slot="' + i + '" data-item-id="' + item.id + '" aria-label="Socket ' + (i + 1) + ' Rune or Soul Core"' + off(busy) + '>' +
          optionHtml(current) +
        '</select></div>'
    }).join('') + '</div>'
  }

  return '<details class="planner-runes" id="planner-runes-box" data-details-key="planner-runes">' +
    '<summary>' + icon('sparkle', 13) + 'Runes &amp; Soul Cores <small>' + filled + '/' + sockets + ' socketed (max ' + limit + ')</small></summary>' +
    '<div class="planner-rune-tools"><span class="fine">Sockets</span><div class="quick-chips" role="group" aria-label="Item rune sockets">' + pips + '</div></div>' +
    slotsHtml +
    '</details>'
}

function anointValuationContext() {
  const snapshots = [...intel.overlaySnapshots, ...(intel.economy ? [intel.economy] : [])]
  const league = preferences.league || view.league || intel.economy?.league || intel.overlaySnapshots[0]?.league || ''
  return { market: view.market, snapshots, league }
}

function anointBox(report: PlannerReport, item: PlannerItem, info: ItemInfo | undefined, busy: boolean) {
  if (!item.anointable) return ''
  const current = info?.anointed.length ? '<p>Anointed: <b>' + info.anointed.map(e).join(', ') + '</b> ' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-anoint:0"' + off(busy) + '>Remove anoint</button></p>' : ''
  const open = itemsState.anointOpen || Boolean(itemsState.anointQuery)
  return '<details class="planner-anoint" id="planner-anoint-box" data-details-key="planner-anoint"' + (open ? ' open' : '') + '><summary>' + icon('sparkle', 13) + 'Anoint a notable (PoB2 ranked)</summary>' + current +
    '<div class="planner-anoint-tools">' +
      '<input type="search" id="planner-anoint-search" placeholder="Search notables or stats" aria-label="Search anointable notables" value="' + e(itemsState.anointQuery) + '">' +
      '<div class="quick-chips" role="group" aria-label="Rank anoints by">' +
        '<button type="button" data-action="planner-anoint-metric:FullDPS" aria-pressed="' + (itemsState.anointMetric === 'FullDPS') + '"' + off(busy) + '>DPS</button>' +
        '<button type="button" data-action="planner-anoint-metric:TotalEHP" aria-pressed="' + (itemsState.anointMetric === 'TotalEHP') + '"' + off(busy) + '>EHP</button>' +
      '</div>' +
    '</div>' +
    '<div id="planner-anoint-rows">' + anointRows(report, busy) + '</div></details>'
}

export function anointRows(report: PlannerReport | undefined, busy: boolean) {
  const rankedCache = report && itemsCache.anointRank?.report === report && itemsCache.anointRank.metric === itemsState.anointMetric
    ? itemsCache.anointRank
    : undefined
  const ranked = rankedCache?.result
  const valCtx = anointValuationContext()

  if (ranked) {
    const matches = rankedAnointMatches(ranked.rows, itemsState.anointQuery, 50)
    if (!matches.length) return '<p class="fine">No anointable notable matches.</p>'
    const metric = ranked.metric === 'FullDPS' ? 'full DPS' : ranked.metric === 'TotalEHP' ? 'effective hit pool' : 'main skill DPS'
    return '<p class="fine">Change to ' + metric + ' from adding each notable to the current build.</p>' +
      '<ul class="planner-anoint-list" data-scroll-key="planner-anoint-list">' + matches.map(row => {
      const impact = row.allocated
        ? '<span class="pill is-muted">Active</span>'
        : Math.abs(row.pct) >= 0.05
          ? '<span class="pill ' + (row.delta > 0 ? 'is-good' : 'is-warn') + '">' + (row.pct > 0 ? '+' : '') + row.pct.toFixed(1) + '%</span>'
          : '<span class="pill is-muted">0%</span>'
      const cost = anointRecipeCost(row.recipe, valCtx.market, valCtx.snapshots, valCtx.league)
      const costHtml = cost ? ' · <span class="planner-anoint-cost" title="Historical market snapshot estimate">~' + fmt(cost.exalted, cost.exalted < 10 ? 1 : 0) + ' ex est.</span>' : ''
      return '<li><button type="button" data-action="planner-anoint:' + row.id + '"' + off(busy) + '>' +
        '<span class="planner-anoint-head"><b>' + e(row.name) + '</b>' + impact + '</span>' +
        '<small>' + e(row.lines.join(' · ')) + '</small>' +
        '<span class="fine">' + e(row.recipe.join(' + ')) + costHtml + '</span></button></li>'
    }).join('') + '</ul>'
  }

  const list = itemsCache.anoints
  if (list && itemsState.anointQuery.trim()) {
    const matches = anointMatches(list, itemsState.anointQuery)
    if (!matches.length) return '<p class="fine">No anointable notable matches.</p>'
    return '<ul class="planner-anoint-list" data-scroll-key="planner-anoint-list">' + matches.map(row => '<li><button type="button" data-action="planner-anoint:' + row.id + '"' + off(busy) + '><b>' +
      e(row.name) + '</b><small>' + e(row.lines.join(' · ')) + '</small><span class="fine">' + e(row.recipe.join(' + ')) + '</span></button></li>').join('') + '</ul>'
  }
  if (rankedCache?.failed) return '<p class="fine">PoB2 could not rank anoints for this build.</p>'
  return '<p class="fine" role="status">Ranking notables with PoB2…</p>'
}

function goalInlineCard(report: PlannerReport, buildId: string, slot: string, itemRaw = '') {
  if (!buildId || !slot) return ''
  const cleanSlot = stripWeaponSetSlotSuffix(slot)
  const goal = findUpgradeGoal(upgradeGoalsStore.list, buildId, report.character?.loadout, cleanSlot)
  const parsed = safeItem(itemRaw || state.inspected)
  const ctx = resolveWorkbenchDecisionContext(parsed, cleanSlot)
  const summaryLabel = goal
    ? 'Upgrade goal · ' + e(goal.slot) + ' <span class="pill is-accent">≤ ' + fmt(goal.budgetAmount, 0) + ' ' + e(goal.budgetCurrency) + '</span>'
    : 'Plan Upgrade Goal &amp; Buy vs Craft · ' + e(cleanSlot)
  const open = Boolean(goal && upgradeGoalsStore.editorOpen)
  return '<details class="planner-goal-inline" data-details-key="gear-upgrade-goal"' + (open ? ' open' : '') + '>' +
    '<summary class="planner-goal-summary"><span>' + summaryLabel + '</span>' + icon('chevron', 13) + '</summary>' +
    '<div class="planner-goal-body">' +
    upgradeGoalStrip(ctx, 'decision') +
    (ctx.goal || ctx.linkedCraft || workbenchBuild.shortlist.length
      ? '<div class="mt">' + buyVsCraftPanel(ctx, itemRaw) + '</div>'
      : '') +
    '</div></details>'
}

function poolSwapStrip(report: PlannerReport, slot: string, excludeId: number | undefined, busy: boolean) {
  if (!slot) return ''
  const alts = poolAlternativesForSlot(report, slot, excludeId)
  if (!alts.length) return ''
  const encodedSlot = encodeURIComponent(slot)
  return '<div class="planner-pool-swap" aria-label="Items in build pool fitting ' + e(slot) + '">' +
    '<div class="planner-pool-swap-head"><strong>Swap from build pool</strong><small>' + alts.length + ' fitting ' + e(stripWeaponSetSlotSuffix(slot)) + '</small></div>' +
    '<ul class="planner-pool-swap-list">' + alts.slice(0, 6).map(alt =>
      '<li class="planner-pool-swap-row rarity-' + rarityTone(alt.rarity) + '">' +
        '<button type="button" class="planner-pool-swap-item" data-action="planner-item-select:' + alt.id + '" title="Inspect ' + e(alt.name) + '">' +
          gearVisual(alt, slot, 'sm') +
          '<span class="planner-pool-swap-copy"><b>' + e(alt.name) + '</b><small>' + e(alt.base) + (alt.crafted ? ' · Crafted' : '') + '</small></span>' +
        '</button>' +
        '<div class="planner-pool-swap-btns">' +
          '<button type="button" class="button pob-btn-compact" data-action="planner-pool-preview:' + alt.id + ':' + encodedSlot + '"' + off(busy) + ' title="Preview equipping in ' + e(slot) + '">Preview</button>' +
          '<button type="button" class="button primary pob-btn-compact" data-action="planner-pool-equip:' + alt.id + ':' + encodedSlot + '"' + off(busy) + ' title="Equip in ' + e(slot) + '">Equip</button>' +
        '</div>' +
      '</li>',
    ).join('') + '</ul></div>'
}

function inspector(report: PlannerReport, busy: boolean, buildId: string) {
  const item = itemById(report, itemsState.selected)
  if (!item) {
    const emptySlot = itemsState.pasteSlot || itemsState.slot || ''
    const poolHtml = emptySlot ? poolSwapStrip(report, emptySlot, undefined, busy) : ''
    return '<div class="planner-items-empty">' +
      (emptySlot
        ? '<h3>' + e(stripWeaponSetSlotSuffix(emptySlot)) + ' · Empty slot</h3>' +
          '<p class="muted">' + (poolHtml ? 'Equip an item from your build pool below, or craft/paste a new one.' : 'This slot is empty. Craft a new item, pick a Unique, or paste copied gear.') + '</p>'
        : '<p class="muted">Choose an equipped slot or item to inspect modifiers, affix tiers, and PoB2 swap impact.</p>') +
      poolHtml +
      '<div class="actions controls">' +
      '<button type="button" class="button primary pob-btn-compact" data-action="planner-items-panel:craft">' + icon('plus', 13) + (emptySlot ? 'Craft for ' + e(stripWeaponSetSlotSuffix(emptySlot)) : 'Craft item') + '</button>' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:unique">' + icon('star', 13) + 'Uniques</button>' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:paste">' + icon('copy', 13) + 'Paste item</button></div>' +
      '<p class="fine">Tier tags (P1 is a prefix of the best tier) are inferred from PoB2’s mod data.</p></div>'
  }
  const cached = itemsCache.info
  const info = cached && cached.report === report && cached.id === item.id ? cached.info : undefined
  const socketPips = info?.sockets
    ? '<span class="pill is-muted planner-socket-pips" title="' + info.sockets + ' rune sockets">' +
      Array.from({ length: info.sockets }, () => '<span class="planner-socket-pip"></span>').join('') +
      info.sockets + 'S</span>'
    : ''
  const pills = [
    '<span class="pill is-muted">' + e(item.rarity.toLowerCase()) + '</span>',
    item.corrupted ? '<span class="pill is-danger">Corrupted</span>' : '',
    item.crafted ? '<span class="pill is-muted">Crafted</span>' : '',
    ...item.slots.map(slot => '<span class="pill is-accent">' + e(slot) + '</span>'),
    item.other_sets ? '<span class="pill is-muted">In ' + item.other_sets + ' other set' + (item.other_sets > 1 ? 's' : '') + '</span>' : '',
    info?.level ? '<span class="pill is-muted">iLvl ' + info.level + '</span>' : '',
    info?.quality ? '<span class="pill is-muted">Q' + info.quality + '%</span>' : '',
    socketPips,
    item.radius ? '<span class="pill is-muted">Radius ' + e(item.radius.label ?? fmt(item.radius.outer, 0)) + '</span>' : '',
  ].filter(Boolean).join('')

  const reqParts: string[] = []
  if (info) {
    if (info.requirement.level) reqParts.push('<span>Lv ' + info.requirement.level + '</span>')
    for (const [key, statKey, val] of [['Str', 'Str', info.requirement.str], ['Dex', 'Dex', info.requirement.dex], ['Int', 'Int', info.requirement.int]] as const) {
      if (!val) continue
      const rawHave = report.stats[statKey]
      if (!Number.isFinite(rawHave)) {
        reqParts.push('<span>' + fmt(val, 0) + ' ' + key + ' (Unknown)</span>')
        continue
      }
      const have = Math.floor(rawHave)
      const short = have < val
      reqParts.push('<span class="' + (short ? 'planner-req-shortfall' : '') + '">' + fmt(val, 0) + ' ' + key + (short ? ' (need +' + fmt(val - have, 0) + ')' : '') + '</span>')
    }
  }
  const requirement = reqParts.length ? '<p class="fine planner-req-row">Requires ' + reqParts.join(' · ') + '</p>' : ''

  const fits = report.item_slots.filter(row => fitsSlot(item, row.name))
  const targetSlot = fits.some(row => row.name === itemsState.slot) ? itemsState.slot : fits[0]?.name ?? ''
  const alreadyEquipped = Boolean(targetSlot && item.slots.includes(targetSlot))
  const unequip = item.slots.map(slot => '<button type="button" class="button pob-btn-compact" data-action="planner-item-unequip:' + encodeURIComponent(slot) + '"' + off(busy) + '>' +
    icon('close', 13) + 'Unequip ' + e(slot) + '</button>').join('')
  const activeGoalSlot = item.slots[0] || targetSlot
  const impactButton = item.slots.length
    ? '<button type="button" class="button pob-btn-compact" data-action="planner-item-impact:' + encodeURIComponent(item.slots[0]) + '"' + off(busy) +
      ' title="Read-only check: see what removing this item changes in PoB2">' + icon('pulse', 13) + 'Slot impact</button>'
    : ''

  return '<article class="planner-inspector rarity-' + rarityTone(item.rarity) + '">' +
    '<header class="planner-inspector-head">' + gearVisual(item, item.slots[0] ?? '', 'lg') +
    '<div class="planner-inspector-copy"><h3>' + e(item.name) + '</h3>' + (item.base !== item.name ? '<p class="planner-item-base">' + e(item.base) + '</p>' : '') +
    '<div class="pill-row">' + pills + '</div></div></header>' +
    (cached?.failed && cached.id === item.id && cached.report === report ? '<p class="fine">PoB2 could not read tier details for this item.</p>' : '') +
    itemLines(info, item) + requirement +
    '<div class="planner-equip-row"><select id="planner-item-slot" aria-label="Target slot for ' + e(item.name) + '"' + off(busy) + '>' + slotOptions(report, item, itemsState.slot) + '</select>' +
    (alreadyEquipped ? impactButton : '<button type="button" class="button pob-btn-compact" data-action="planner-item-compare"' + off(busy) + ' title="Read-only preview — does not change your build">' + icon('pulse', 13) + 'Preview swap</button>') +
    '<button type="button" class="button ' + (alreadyEquipped ? '' : 'primary ') + 'pob-btn-compact" data-action="planner-item-equip"' + off(busy || alreadyEquipped) +
    ' title="' + (alreadyEquipped ? 'Already equipped in this slot' : 'Equip into the selected slot (1 undo step)') + '">' + icon('check', 13) + (alreadyEquipped ? 'Equipped' : 'Apply (Equip)') + '</button></div>' +
    swapSummary(report) +
    poolSwapStrip(report, targetSlot || activeGoalSlot, item.id, busy) +
    goalInlineCard(report, buildId, activeGoalSlot, withItemClass(item)) +
    '<div class="planner-item-actions">' +
    '<button type="button" class="button primary pob-btn-compact" data-action="planner-item-price-check"' + off(busy) + ' title="Live market price check in Exchange">' + icon('market', 13) + 'Price Check</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-trade">' + icon('external', 13) + 'Search Trade</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-craft-slot:' + encodeURIComponent(activeGoalSlot) + '"' + off(busy) + ' title="Craft a replacement base for this slot">' + icon('flask', 13) + 'Craft replacement</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-plan-craft"' + off(busy) + ' title="Open a linked budget in Crafting Bench">' + icon('coins', 13) + 'Plan craft</button>' +
    '</div>' +
    '<div class="planner-item-actions is-secondary">' +
    unequip +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-duplicate"' + off(busy) + '>' + icon('plus', 13) + 'Duplicate</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-edit"' + off(busy) + '>' + icon('edit', 13) + 'Edit</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-copy">' + icon('copy', 13) + 'Copy</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-wiki">' + icon('book', 13) + 'PoE2DB</button>' +
    '<button type="button" class="button danger pob-btn-compact planner-item-del" data-action="planner-item-delete"' + off(busy) + '>' + icon('trash', 13) + 'Delete</button></div>' +
    runesBox(report, item, info, busy) +
    anointBox(report, item, info, busy) + '</article>'
}

function targetSlotBanner() {
  if (!itemsState.pasteSlot) return ''
  return '<div class="planner-target-banner"><span>Target slot: <b>' + e(itemsState.pasteSlot) + '</b></span>' +
    '<button type="button" class="planner-icon-btn" data-action="planner-clear-target-slot" aria-label="Clear target slot" title="Clear target slot">' + icon('close', 13) + '</button></div>'
}

export function pasteCompareBody() {
  const raw = itemsState.paste.trim() || state.inspected
  const candidate = safeItem(raw)
  const comparable = Boolean(candidate && isComparableGear(candidate))
  const ctx = resolveWorkbenchDecisionContext(candidate, activeTargetSlot() || undefined)
  const shortlistHtml = shortlistStrip(candidate, ctx)
  if (!candidate) return shortlistHtml
  const activeNorm = normalizeItemRaw(candidate.raw)
  const activeCand = workbenchBuild.shortlist.find(c => normalizeItemRaw(c.raw) === activeNorm)
    ?? ctx.goal?.savedCandidates?.find(c => normalizeItemRaw(c.raw) === activeNorm)
  return shortlistHtml +
    (comparable ? askingPriceBar(activeCand, ctx) : '') +
    '<div class="planner-item-actions mt">' +
    '<button type="button" class="button primary pob-btn-compact" data-action="planner-paste-price-check">' + icon('market', 13) + 'Price Check</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="trade">' + icon('external', 13) + 'Search Trade</button>' +
    (comparable && candidate.base ? '<button type="button" class="button pob-btn-compact" data-action="wb-plan-craft">' + icon('coins', 13) + 'Plan craft</button>' : '') +
    '</div>' +
    '<div class="mt">' + itemIntelligence(candidate, 'build') + '</div>'
}

function pastePanel(report: PlannerReport, busy: boolean) {
  const editing = itemById(report, itemsState.editing)
  if (editing) {
    return '<form class="planner-paste" id="planner-paste-form"><h3>Edit ' + e(editing.name) + '</h3>' +
      '<label class="field" for="planner-paste-text">PoB2 item text</label>' +
      '<textarea id="planner-paste-text" name="text" rows="12" maxlength="20000" spellcheck="false" required>' + e(itemsState.paste) + '</textarea>' +
      '<div class="actions controls"><button type="submit" class="button primary"' + off(busy) + '>' + icon('check', 14) + 'Save item</button>' +
      '<button type="button" class="button" data-action="planner-items-panel:inspect">Cancel</button></div>' +
      '<p class="fine">PoB2 reads the text exactly as pasted. Lines it cannot calculate are marked in the inspector.</p></form>'
  }
  return '<form class="planner-paste" id="planner-paste-form"><h3>Paste &amp; compare an item</h3>' +
    targetSlotBanner() +
    '<label class="field" for="planner-paste-text">Item copied in PoE2 (Ctrl+C) or PoB2 item text</label>' +
    '<textarea id="planner-paste-text" name="text" rows="6" maxlength="20000" spellcheck="false" placeholder="Copy an item in PoE2 or Trade and paste here to preview DPS/EHP &amp; equip…" required>' + e(itemsState.paste) + '</textarea>' +
    '<label class="field" for="planner-paste-slot">Put it in</label><select id="planner-paste-slot" name="slot"' + off(busy) + '>' +
      slotOptions(report, undefined, itemsState.pasteSlot, 'Stash only') + '</select>' +
    '<div class="actions controls"><button type="submit" class="button primary"' + off(busy) + '>' + icon('check', 14) + 'Add to build</button>' +
    '<button type="button" class="button" data-action="planner-paste-compare"' + off(busy) + '>' + icon('pulse', 14) + 'Compare</button>' +
    '<button type="button" class="button" data-action="planner-items-paste-clip"' + off(busy) + '>' + icon('copy', 14) + 'Paste clip</button>' +
    '<button type="button" class="button" data-action="planner-items-panel:inspect">Close</button></div>' +
    '<p class="fine">Compare candidates safely before equipping or price checking them in Exchange.</p></form>' +
    '<div id="planner-paste-compare-host">' + pasteCompareBody() + '</div>'
}

export function uniqueRows(busy: boolean) {
  const list = itemsCache.uniques
  if (!list) return '<p class="fine">Loading PoB2’s unique list…</p>'
  const targetSlot = activeTargetSlot()
  const rows = uniqueMatches(list, itemsState.uniqueQuery, itemsState.uniqueCategory, targetSlot)
  if (!rows.length) {
    return '<div class="empty"><p class="fine">No unique matches this filter.</p><button type="button" class="button pob-btn-compact mt" data-action="planner-unique-reset">Reset filters</button></div>'
  }
  return '<ul class="planner-unique-list" data-scroll-key="planner-unique-list">' + rows.map(row => '<li><button type="button" class="planner-unique-btn rarity-unique' +
    (itemsCache.unique?.id === row.id ? ' is-picked' : '') + '" data-action="planner-unique-pick:' + encodeURIComponent(row.id) + '"' + off(busy) + '>' +
    gearVisual({ type: row.type, base: row.base, name: row.name, rarity: 'Unique' }, '', 'sm') +
    '<span class="planner-unique-copy"><b>' + e(row.name) + '</b>' +
    '<span>' + e(row.base) + '</span><small>' + e(row.type) + (row.level ? ' · level ' + row.level : '') + (row.league ? ' · ' + e(row.league) : '') + '</small></span></button></li>').join('') + '</ul>'
}

function uniquePanel(report: PlannerReport, busy: boolean) {
  const chosen = itemsCache.unique
  const chosenEntry = chosen && itemsCache.uniques?.find(row => row.id === chosen.id)
  const targetSlot = activeTargetSlot()
  const categories: [UniqueCategoryFilter, string][] = [
    ...(targetSlot ? [['slot', 'Fits ' + stripWeaponSetSlotSuffix(targetSlot)] as [UniqueCategoryFilter, string]] : []),
    ['all', 'All'],
    ['weapon', 'Weapons'],
    ['offhand', 'Offhand'],
    ['armour', 'Armour'],
    ['jewellery', 'Jewellery'],
    ['flask', 'Flasks & Charms'],
    ['jewel', 'Jewels'],
  ]
  const previewSlot = itemsState.pasteSlot || targetSlot || ''
  return '<div class="planner-uniques"><h3>Uniques</h3>' +
    targetSlotBanner() +
    '<input type="search" id="planner-unique-search" placeholder="Search by name, base or type" aria-label="Search uniques" value="' + e(itemsState.uniqueQuery) + '">' +
    '<div class="quick-chips planner-unique-chips" role="group" aria-label="Filter uniques by type">' + categories.map(([id, label]) =>
      '<button type="button" data-action="planner-unique-cat:' + id + '" aria-pressed="' + (itemsState.uniqueCategory === id) + '">' + e(label) + '</button>').join('') + '</div>' +
    '<div id="planner-unique-rows">' + uniqueRows(busy) + '</div>' +
    (chosen ? '<div class="planner-unique-chosen">' +
      '<div class="planner-inspector-head">' +
      gearVisual({ type: chosenEntry?.type ?? chosen.name, base: chosenEntry?.base ?? chosen.name, name: chosen.name, rarity: 'Unique' }, '', 'lg') +
      '<div class="planner-inspector-copy"><h4 class="rarity-unique">' + e(chosen.name) + '</h4>' +
      (chosenEntry?.base ? '<p class="planner-item-base">' + e(chosenEntry.base) + '</p>' : '') + '</div></div>' +
      '<pre class="planner-item-raw" data-scroll-key="planner-unique-raw">' + e(chosen.text) + '</pre>' +
      '<div class="planner-equip-row"><select id="planner-unique-slot" aria-label="Slot for ' + e(chosen.name) + '"' + off(busy) + '>' +
      slotOptions(report, undefined, itemsState.pasteSlot, 'Build item pool') + '</select>' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-unique-preview"' + off(busy || !previewSlot) +
      ' title="' + (previewSlot ? 'Preview equipping in ' + previewSlot : 'Choose a target slot first') + '">' + icon('pulse', 13) + 'Preview</button>' +
      '<button type="button" class="button primary pob-btn-compact" data-action="planner-unique-add"' + off(busy) + '>' + icon('plus', 13) +
      (itemsState.pasteSlot ? 'Add &amp; Equip' : 'Add to pool') + '</button></div>' +
      draftSwapSummary(report, 'unique:' + chosen.id) +
      '<p class="fine">Rolls start at PoB2’s default. Edit the text afterwards to set exact values or a variant.</p></div>' : '') + '</div>'
}

export function craftRollValueHtml(template: string, range: number) {
  return formatCraftRoll(template, range).parts.map(part => part.rolled
    ? '<b class="planner-craft-roll-num">' + e(part.text) + '</b>'
    : e(part.text)).join('')
}

function affixRow(result: CraftResult, kind: 'prefixes' | 'suffixes', index: number, busy: boolean) {
  const spec = craftState.spec
  const affix = spec[kind][index] ?? { id: '', range: 0.5 }
  const found = findTier(result, affix.id)
  const choices = seriesChoices(result, kind, index, spec)
  const filtered = filterSeriesChoices(choices, craftState.modQuery, craftState.modTag, found?.series)
  const label = (kind === 'prefixes' ? 'Prefix ' : 'Suffix ') + (index + 1)
  const series = '<select class="planner-craft-series" data-kind="' + kind + '" data-index="' + index + '" aria-label="' + label + '"' + off(busy) + '>' +
    '<option value="">' + label + ': none</option>' + filtered.map(({ series: row, index: at }) =>
      '<option value="' + at + '"' + (row === found?.series ? ' selected' : '') + '>' + e(row.label) + '</option>').join('') + '</select>'
  const tiers = found ? '<select class="planner-craft-tier" data-kind="' + kind + '" data-index="' + index + '" aria-label="' + label + ' tier"' + off(busy) + '>' +
    found.series.tiers.map(tier => '<option value="' + e(tier.id) + '"' + (tier.id === affix.id ? ' selected' : '') + '>T' + tier.tier + ' · ' + e(tier.affix) +
      ' · ilvl ' + tier.level + (tier.level > spec.ilvl ? ' (above item level)' : '') + ' · ' + e(tier.text) + '</option>').join('') + '</select>' : ''
  const roll = found && formatCraftRoll(found.text, affix.range)
  const range = found && roll && roll.parts.some(part => part.rolled)
    ? '<div class="planner-craft-roll"><div class="planner-craft-roll-head"><span>Roll</span>' +
      '<output class="planner-craft-roll-pct">' + roll.percent + '%</output>' +
      '<output class="planner-craft-roll-value">' + craftRollValueHtml(found.text, affix.range) + '</output></div>' +
      '<input type="range" class="planner-craft-range" data-kind="' + kind + '" data-index="' + index + '" data-template="' + e(found.text) +
      '" min="0" max="1" step="0.01" value="' + affix.range + '" aria-label="' + label + ' roll" aria-valuetext="' +
      e(roll.percent + '% · ' + roll.text) + '"' + off(busy) + '></div>' : ''
  return '<div class="planner-craft-affix">' + series + tiers + range + '</div>'
}

export function craftPreviewHtml() {
  const { result, error, spec, pending } = craftState
  if (error) return '<p class="planner-swap-note is-down">' + e(error) + '</p>'
  if (!result) return '<p class="fine">' + (pending ? 'Loading item stats &amp; modifiers with PoB2…' : 'Crafting with PoB2…') + '</p>'
  const types = itemsCache.bases?.types ?? []
  const type = types.find(row => row.type === craftState.type) ?? types[0]
  return '<div class="planner-inspector-head">' +
    gearVisual({ type: type?.type ?? craftState.type, base: spec.base, name: result.name, rarity: result.rarity, corrupted: spec.corrupted }, '', 'lg') +
    '<div class="planner-inspector-copy"><h4 class="rarity-' + rarityTone(result.rarity) + '">' + e(result.name) + '</h4>' +
    (spec.base !== result.name ? '<p class="planner-item-base">' + e(spec.base) + '</p>' : '') + '</div></div>' +
    '<ul class="planner-item-lines">' + result.lines.map(line => '<li class="is-' + line.kind + (line.unsupported ? ' is-unsupported' : '') + '"><span>' + e(line.text) + '</span></li>').join('') + '</ul>' +
    (result.requirement.level ? '<p class="fine">Requires level ' + result.requirement.level + '</p>' : '')
}

export function craftSwapHtml(report: PlannerReport) {
  return draftSwapSummary(report, 'craft:' + craftState.serial)
}

export function craftAffixRowsHtml(result: CraftResult, busy: boolean) {
  const chosenPrefixCount = craftState.spec.prefixes.filter(a => a.id).length
  const chosenSuffixCount = craftState.spec.suffixes.filter(a => a.id).length
  return '<h4>Prefixes <small>' + chosenPrefixCount + '/' + result.limits.prefix + '</small></h4>' +
    Array.from({ length: result.limits.prefix }, (_, index) => affixRow(result, 'prefixes', index, busy)).join('') +
    '<h4>Suffixes <small>' + chosenSuffixCount + '/' + result.limits.suffix + '</small></h4>' +
    Array.from({ length: result.limits.suffix }, (_, index) => affixRow(result, 'suffixes', index, busy)).join('')
}

function craftPanel(report: PlannerReport, busy: boolean) {
  const bases = itemsCache.bases
  if (!bases) return '<p class="fine">Loading PoB2’s item bases…</p>'
  const spec = craftState.spec
  const type = bases.types.find(row => row.type === craftState.type) ?? bases.types[0]
  const result = craftState.result
  const field = (id: string, label: string, control: string) => '<div><label class="field" for="' + id + '">' + label + '</label>' + control + '</div>'
  const head = '<div class="planner-craft-grid">' +
    field('planner-craft-type', 'Item type', '<select id="planner-craft-type"' + off(busy) + '>' + bases.types.map(row =>
      '<option value="' + e(row.type) + '"' + (row.type === type.type ? ' selected' : '') + '>' + e(row.type) + '</option>').join('') + '</select>') +
    field('planner-craft-base', 'Base', '<select id="planner-craft-base"' + off(busy) + '>' + type.bases.map(row =>
      '<option value="' + e(row.name) + '"' + (row.name === spec.base ? ' selected' : '') + '>' + e(row.label) + ' · level ' + row.level + '</option>').join('') + '</select>') +
    field('planner-craft-rarity', 'Rarity', '<select id="planner-craft-rarity"' + off(busy) + '>' + (['NORMAL', 'MAGIC', 'RARE'] as const).map(rarity =>
      '<option value="' + rarity + '"' + (rarity === spec.rarity ? ' selected' : '') + '>' + rarity[0] + rarity.slice(1).toLowerCase() + '</option>').join('') + '</select>') +
    field('planner-craft-ilvl', 'Item level', '<input id="planner-craft-ilvl" type="number" min="1" max="100" value="' + spec.ilvl + '"' + off(busy) + '>') +
    '</div>'
  const moreBadges = [
    result?.quality !== false && spec.quality !== 20 ? 'Q' + spec.quality + '%' : '',
    spec.catalyst ? bases.catalysts.find(c => c.id === spec.catalyst)?.name ?? 'Catalyst' : '',
    spec.corrupted ? 'Corrupted' : '',
    spec.rarity === 'RARE' && spec.name && spec.name !== 'New Item' ? spec.name : '',
  ].filter(Boolean)
  const more = '<details class="planner-craft-more" id="planner-craft-more"' + (craftState.moreOpen ? ' open' : '') + '>' +
    '<summary>More options' + (moreBadges.length ? ' <small>' + e(moreBadges.join(' · ')) + '</small>' : ' <small>Name, quality, catalyst, corrupted</small>') + '</summary>' +
    '<div class="planner-craft-grid">' +
    (spec.rarity === 'RARE' ? field('planner-craft-name', 'Name', '<input id="planner-craft-name" maxlength="60" value="' + e(spec.name) + '"' + off(busy) + '>') : '') +
    (result?.quality !== false ? field('planner-craft-quality', 'Quality', '<input id="planner-craft-quality" type="number" min="0" max="30" value="' + spec.quality + '"' + off(busy) + '>') : '') +
    field('planner-craft-catalyst', 'Catalyst', '<select id="planner-craft-catalyst"' + off(busy) + '><option value="0">None</option>' + bases.catalysts.map(row =>
      '<option value="' + row.id + '"' + (row.id === spec.catalyst ? ' selected' : '') + '>' + e(row.name) + ' · ' + e(row.affects) + '</option>').join('') + '</select>') +
    (spec.catalyst ? field('planner-craft-catq', 'Catalyst quality', '<input id="planner-craft-catq" type="number" min="0" max="20" value="' + spec.catalyst_quality + '"' + off(busy) + '>') : '') +
    (result?.corruptible !== false ? '<label class="planner-craft-check"><input type="checkbox" id="planner-craft-corrupted"' + (spec.corrupted ? ' checked' : '') + off(busy) + '> Corrupted</label>' : '') +
    '</div></details>'
  const craftTools = result && result.crafted
    ? '<div class="planner-craft-tools">' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-craft-best-tiers"' + off(busy) + ' title="Upgrade chosen affixes to best tier allowed by item level">Best tiers (iLvl ' + spec.ilvl + ')</button>' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-craft-max-rolls"' + off(busy) + '>Max rolls</button>' +
      '<button type="button" class="button pob-btn-compact" data-action="planner-craft-clear"' + off(busy) + '>Clear affixes</button></div>'
    : ''
  const craftFilter = result && result.crafted
    ? '<div class="planner-craft-filter">' +
      '<input type="search" id="planner-craft-mod-search" placeholder="Search modifiers…" aria-label="Search craft modifiers" value="' + e(craftState.modQuery) + '">' +
      '<div class="quick-chips" role="group" aria-label="Filter modifiers by stat">' +
      CRAFT_MOD_TAGS.map(([id, label]) =>
        '<button type="button" data-action="planner-craft-mod-tag:' + id + '" aria-pressed="' + (craftState.modTag === id) + '"' + off(busy) + '>' + label + '</button>',
      ).join('') + '</div></div>'
    : ''
  const affixes = result && result.crafted
    ? '<div class="planner-craft-affixes">' + craftTools + craftFilter + '<div id="planner-craft-affix-rows">' +
      craftAffixRowsHtml(result, busy) + '</div></div>'
    : result ? '<p class="fine">Normal items have no prefixes or suffixes. Choose Magic or Rare to add affixes.</p>' : ''
  const preview = '<div class="planner-craft-preview" id="planner-craft-preview">' + craftPreviewHtml() + '</div>'
  const fitSlot = firstFittingSlot(report, type.type, [itemsState.pasteSlot, itemsState.slot])
  const actionsDisabled = busy || craftState.pending || !result || !!craftState.error
  const sourceNote = craftState.sourceName
    ? '<p class="planner-craft-source fine">Starting from <b>' + e(craftState.sourceName) + '</b> — edit base, rarity, tiers, or rolls below.</p>'
    : ''
  const unmatchedNote = craftState.unmatched.length
    ? '<div class="planner-craft-unmatched"><strong>Not in standard craft pool (' + craftState.unmatched.length + '):</strong>' +
      '<ul>' + craftState.unmatched.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></div>'
    : ''
  return '<div class="planner-craft"><h3>Craft an item</h3>' + targetSlotBanner() + sourceNote + unmatchedNote + head + more + affixes + preview +
    '<div class="planner-equip-row planner-craft-actions">' +
    '<button type="button" class="button primary" data-action="planner-craft-add-pool"' + off(actionsDisabled) +
    ' title="Craft and add to your build item pool so you can swap it into any fitting slot">' + icon('plus', 14) + 'Craft</button>' +
    (fitSlot
      ? '<button type="button" class="button pob-btn-compact" data-action="planner-craft-equip:' + encodeURIComponent(fitSlot) + '"' + off(actionsDisabled) +
        ' title="Craft and equip directly into ' + e(fitSlot) + '">' + icon('check', 13) + 'Craft &amp; Equip (' + e(stripWeaponSetSlotSuffix(fitSlot)) + ')</button>' +
        '<button type="button" class="button pob-btn-compact" data-action="planner-craft-preview:' + encodeURIComponent(fitSlot) + '"' + off(actionsDisabled) +
        ' title="Preview PoB2 stats if equipped in ' + e(fitSlot) + '">' + icon('pulse', 13) + 'Preview</button>'
      : '') +
    '</div>' +
    '<div id="planner-craft-dps">' + craftSwapHtml(report) + '</div>' +
    '<p class="fine">Clicking <b>Craft</b> adds this item directly to your build item pool for easy 1-click comparing and swapping.</p></div>'
}

function sideTabs() {
  const tabs: [typeof itemsState.panel, string][] = [
    ['inspect', 'Inspect'],
    ['paste', 'Paste / Compare'],
    ['craft', 'Craft'],
    ['unique', 'Uniques'],
  ]
  return '<div class="planner-side-tabs" role="tablist" aria-label="Gear workspace mode">' + tabs.map(([id, label]) =>
    '<button type="button" role="tab" aria-selected="' + (itemsState.panel === id) + '" data-action="planner-items-panel:' + id + '">' + label + '</button>',
  ).join('') + '</div>'
}

/** Right-hand Items pane; redrawn alone when session answers arrive. */
export function itemsSide(report: PlannerReport, busy: boolean, buildId = preferences.character) {
  let body: string
  switch (itemsState.panel) {
    case 'paste': body = pastePanel(report, busy); break
    case 'craft': body = craftPanel(report, busy); break
    case 'unique': body = uniquePanel(report, busy); break
    default: body = inspector(report, busy, buildId); break
  }
  return sideTabs() + body
}

/** Planner Items tab: readiness vitals, authentic paper doll, stash, and rich inspector/craft/unique pane. */
export function plannerItemsTab(report: PlannerReport, busy: boolean, buildId = preferences.character) {
  if (itemsState.panel === 'inspect' && !itemsState.pasteSlot) {
    const valid = itemsState.selected && report.items.some(item => item.id === itemsState.selected)
    if (!valid) {
      const next = defaultSelectedItemId(report)
      if (next) itemsState.selected = next
    }
  }
  const paneSwitch = '<div class="planner-items-pane-switch" role="group" aria-label="Gear workspace view">' +
    ([['all', 'Stacked'], ['gear', 'Gear & Pool'], ['side', 'Inspector']] as const).map(([id, label]) =>
      '<button type="button" class="button pob-btn-compact" data-action="planner-items-narrow-pane:' + id + '" aria-pressed="' + (itemsState.narrowPane === id) + '">' + label + '</button>',
    ).join('') + '</div>'
  return '<div class="planner-items" data-narrow-pane="' + e(itemsState.narrowPane) + '">' +
    readinessStrip(report, buildId) +
    orphanedGoalsBanner() +
    toolbar(report, busy) +
    paneSwitch +
    '<div class="planner-items-body"><div class="planner-items-main" data-scroll-key="planner-items-main" tabindex="-1">' + equipped(report, busy, buildId) + stash(report) + '</div>' +
    '<aside class="planner-items-side" id="planner-items-side" data-scroll-key="planner-items-side" tabindex="-1">' + itemsSide(report, busy, buildId) + '</aside></div></div>'
}

/** Keeps the craft spec in step with PoB2's limits and the affixes it accepted. */
export function craftSpecFor(result: CraftResult) {
  const spec = craftState.spec
  const kept = (type: 'Prefix' | 'Suffix', limit: number) => {
    const chosen = result.chosen.filter(row => row.type === type)
    return Array.from({ length: limit }, (_, index) => chosen[index] ? { id: chosen[index].id, range: chosen[index].range } : { id: '', range: 0.5 })
  }
  spec.prefixes = kept('Prefix', result.limits.prefix)
  spec.suffixes = kept('Suffix', result.limits.suffix)
  return spec
}
