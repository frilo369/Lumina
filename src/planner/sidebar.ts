import { e, icon } from '../ui'
import type { PlannerReport } from './api'
import { fmt, signedFmt } from './settings'

type Row = { key: string; label: string; value?: number; cap?: number; suffix?: string; digits?: number; required?: number; title?: string }

const finite = (value: number | undefined) => value !== undefined && Number.isFinite(value)
/** Optional stats that mean nothing at zero (for example Armour on an evasion build). */
const hideZero = new Set(['CombinedDPS', 'AverageHit', 'Speed', 'HitChance', 'CritChance', 'CritMultiplier', 'TotalDot',
  'LifeRegenRecovery', 'ManaRegenRecovery', 'Armour', 'PhysicalDamageReduction', 'Evasion', 'EvadeChance', 'EffectiveBlockChance',
  'EffectiveMovementSpeedMod', 'SpiritUnreserved'])

function value(report: PlannerReport, key: string) {
  const stat = report.stats[key]
  if (finite(stat)) return stat
  const calc = report.calculations?.[key]
  return finite(calc) ? calc : undefined
}

/** Stat sections shown in the sidebar, from PoB2's main output. Missing stats are left out. */
export function sidebarSections(report: PlannerReport) {
  const v = (key: string) => value(report, key)
  const speed = v('EffectiveMovementSpeedMod')
  const sections: { id: string; title: string; rows: Row[] }[] = [
    { id: 'offence', title: 'Offence', rows: [
      { key: 'FullDPS', label: 'Full DPS', value: v('FullDPS') },
      { key: 'CombinedDPS', label: 'Skill DPS', value: v('CombinedDPS') },
      { key: 'AverageHit', label: 'Average hit', value: v('AverageHit') },
      { key: 'Speed', label: 'Uses per second', value: v('Speed'), digits: 2 },
      { key: 'HitChance', label: 'Hit chance', value: v('HitChance'), suffix: '%', digits: 0 },
      { key: 'CritChance', label: 'Crit chance', value: v('CritChance'), suffix: '%' },
      { key: 'CritMultiplier', label: 'Crit multiplier', value: finite(v('CritMultiplier')) ? v('CritMultiplier')! * 100 : undefined, suffix: '%', digits: 0 },
      { key: 'TotalDot', label: 'Damage over time', value: v('TotalDot') },
    ] },
    { id: 'attributes', title: 'Attributes', rows: (['Str', 'Dex', 'Int'] as const).map(key => ({
      key, label: { Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' }[key], value: v(key), required: v('Req' + key), digits: 0,
    })) },
    { id: 'resources', title: 'Resources', rows: [
      { key: 'Life', label: 'Life', value: v('Life'), digits: 0 },
      { key: 'LifeRegenRecovery', label: 'Life recovery', value: v('LifeRegenRecovery'), suffix: '/s', digits: 1 },
      { key: 'EnergyShield', label: 'Energy Shield', value: v('EnergyShield'), digits: 0 },
      { key: 'Mana', label: 'Mana', value: v('Mana'), digits: 0 },
      { key: 'ManaRegenRecovery', label: 'Mana recovery', value: v('ManaRegenRecovery'), suffix: '/s', digits: 1 },
      { key: 'SpiritUnreserved', label: 'Spirit free', value: v('SpiritUnreserved'), digits: 0, title: finite(v('Spirit')) ? 'of ' + fmt(v('Spirit'), 0) + ' Spirit' : undefined },
    ] },
    { id: 'defence', title: 'Mitigation', rows: [
      { key: 'TotalEHP', label: 'Effective hit pool', value: v('TotalEHP'), digits: 0 },
      { key: 'Armour', label: 'Armour', value: v('Armour'), digits: 0 },
      { key: 'PhysicalDamageReduction', label: 'Physical reduction', value: v('PhysicalDamageReduction'), suffix: '%', digits: 0 },
      { key: 'Evasion', label: 'Evasion', value: v('Evasion'), digits: 0 },
      { key: 'EvadeChance', label: 'Evade chance', value: v('EvadeChance'), suffix: '%', digits: 0 },
      { key: 'EffectiveBlockChance', label: 'Block chance', value: v('EffectiveBlockChance'), suffix: '%', digits: 0 },
    ] },
    { id: 'resistances', title: 'Resistances', rows: (['Fire', 'Cold', 'Lightning', 'Chaos'] as const).map(name => ({
      key: name + 'Resist', label: name, value: v(name + 'Resist'), cap: v(name + 'ResistMax') ?? 75, suffix: '%', digits: 0,
    })) },
    { id: 'maxhit', title: 'Max hit taken', rows: (['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const).map(name => ({
      key: name + 'MaximumHitTaken', label: name, value: v(name + 'MaximumHitTaken'), digits: 0,
    })) },
    { id: 'movement', title: 'Movement', rows: [
      { key: 'EffectiveMovementSpeedMod', label: 'Movement speed', value: finite(speed) ? (speed! - 1) * 100 : undefined, suffix: '%', digits: 0 },
    ] },
  ]
  return sections.map(section => ({ ...section, rows: section.rows.filter(row => finite(row.value) && (row.value !== 0 || !hideZero.has(row.key))) }))
    .filter(section => section.rows.length)
}

function tone(row: Row) {
  if (finite(row.required) && row.required! > row.value!) return ' is-short'
  if (finite(row.cap) && row.value! < row.cap!) return row.value! < 0 ? ' is-short' : ' is-under'
  return ''
}

function rowHtml(row: Row, preview?: Record<string, number>) {
  const after = preview?.[row.key]
  // Previews carry PoB2's headline stats; rows outside them show no change.
  const delta = finite(after) && Math.abs(after! - row.value!) > 0.0001 ? after! - row.value! : undefined
  const shown = fmt(row.value, row.digits) + (row.suffix ?? '')
  const extra = finite(row.required) && row.required! > 0 ? '<small>/ ' + e(fmt(row.required, 0)) + '</small>' :
    finite(row.cap) ? '<small>/ ' + e(fmt(row.cap, 0)) + '%</small>' : ''
  return '<button type="button" class="planner-stat' + tone(row) + '" data-action="planner-stat:' + e(row.key) + '" title="' +
    e((row.title ? row.title + ' · ' : '') + 'Show the PoB2 breakdown') + '"><span>' + e(row.label) + '</span>' +
    '<b>' + e(shown) + extra + '</b>' +
    (delta !== undefined ? '<i class="planner-delta ' + (delta > 0 ? 'is-up' : 'is-down') + '">' + e(signedFmt(delta, row.digits)) + '</i>' : '') + '</button>'
}

/** Left stats column: main skill, then grouped PoB2 stats, with the previewed change when there is one. */
export function statsSidebar(report: PlannerReport, preview: Record<string, number> | undefined, busy: boolean) {
  const groups = report.skill_groups.filter(group => group.enabled)
  const main = report.skill_groups.find(group => group.active)
  return '<aside class="planner-sidebar" aria-label="Build statistics"><div class="planner-sidebar-head"><h3>' + icon('pulse', 16) + 'Statistics</h3>' +
    '<button type="button" class="button overlay-mini-btn" data-action="planner-sidebar" title="Hide statistics" aria-label="Hide statistics">' + icon('chevron', 14) + '</button></div>' +
    (groups.length ? '<label class="field" for="planner-main-skill">Main skill</label><select id="planner-main-skill"' + (busy ? ' disabled' : '') + '>' +
      groups.map(group => '<option value="' + group.id + '"' + (group.id === main?.id ? ' selected' : '') + '>' + e(group.name) + '</option>').join('') + '</select>' : '') +
    (preview ? '<p class="planner-preview-note">' + icon('bolt', 13) + 'Showing the previewed change</p>' : '') +
    sidebarSections(report).map(section => '<section class="planner-stat-group" data-section="' + section.id + '"><h4>' + e(section.title) + '</h4>' +
      section.rows.map(row => rowHtml(row, preview)).join('') + '</section>').join('') + '</aside>'
}
