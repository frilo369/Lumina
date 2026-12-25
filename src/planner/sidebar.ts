import { e, icon } from '../ui'
import type { PlannerReport } from './api'
import { resistCap } from '../pob-diagnostics'
import { reportStat } from './overview-model'
import { fmt, signedFmt } from './settings'

type Row = { key: string; label: string; value?: number; cap?: number; overcap?: number; suffix?: string; digits?: number; required?: number; title?: string; previewKey?: string; previewScale?: number }

const finite = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value)
/** Optional stats that mean nothing at zero (for example Armour on an evasion build). */
const hideZero = new Set(['CombinedDPS', 'AverageHit', 'Speed', 'HitChance', 'CritChance', 'CritMultiplier', 'TotalDot',
  'LifeRegenRecovery', 'ManaRegenRecovery', 'Armour', 'PhysicalDamageReduction', 'Evasion', 'EvadeChance', 'EffectiveBlockChance',
  'EffectiveMovementSpeedMod', 'SpiritUnreserved', 'ManaCost', 'LifeCost', 'EnergyShieldRegenRecovery',
  'EnergyShieldRecharge', 'LifeLeechGainRate', 'ManaLeechGainRate'])

/** Stat sections shown in the sidebar, from PoB2's main output. Missing stats are left out. */
export function sidebarSections(report: PlannerReport) {
  const v = (key: string) => reportStat(report, key)
  const nonNegative = (key: string) => {
    const stat = v(key)
    return stat !== undefined && stat >= 0 ? stat : undefined
  }
  const speed = v('EffectiveMovementSpeedMod')
  // PoB2's sidebar: "Crit Chance" is the pre-accuracy value, "Effective Crit Chance" only when it differs,
  // and the crit multiplier only while there is a chance to crit.
  const effectiveCrit = v('CritChance')
  const shownCrit = v('PreEffectiveCritChance') ?? effectiveCrit
  const critDiffers = finite(effectiveCrit) && finite(shownCrit) && Math.abs(effectiveCrit! - shownCrit!) > 1e-9
  const sections: { id: string; title: string; rows: Row[] }[] = [
    { id: 'offence', title: 'Offence', rows: [
      { key: 'FullDPS', label: 'Full DPS', value: v('FullDPS') },
      { key: 'CombinedDPS', label: 'Skill DPS', value: v('CombinedDPS') },
      { key: 'AverageHit', label: 'Average hit', value: v('AverageHit') },
      { key: 'Speed', label: 'Uses per second', value: v('Speed'), digits: 2 },
      { key: 'HitChance', label: 'Hit chance', value: v('HitChance'), suffix: '%', digits: 0 },
      // Both rows open PoB2's Crit Chance breakdown; the pre-accuracy value has no Calcs row of its own.
      { key: 'CritChance', label: 'Crit chance', value: shownCrit, suffix: '%', previewKey: finite(v('PreEffectiveCritChance')) ? 'PreEffectiveCritChance' : 'CritChance' },
      ...(critDiffers ? [{ key: 'CritChance', label: 'Effective crit chance', value: effectiveCrit, suffix: '%' }] : []),
      { key: 'CritMultiplier', label: 'Crit multiplier', value: finite(v('CritMultiplier')) && (effectiveCrit ?? 0) > 0 ? v('CritMultiplier')! * 100 : undefined, suffix: '%', digits: 0, previewScale: 100 },
      { key: 'TotalDot', label: 'Damage over time', value: v('TotalDot') },
      { key: 'ManaCost', label: 'Mana cost', value: nonNegative('ManaCost'), digits: 1 },
      { key: 'LifeCost', label: 'Life cost', value: nonNegative('LifeCost'), digits: 1 },
    ] },
    { id: 'attributes', title: 'Attributes', rows: (['Str', 'Dex', 'Int'] as const).map(key => ({
      key, label: { Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' }[key], value: v(key), required: v('Req' + key), digits: 0,
    })) },
    { id: 'resources', title: 'Resources', rows: [
      { key: 'Life', label: 'Life', value: v('Life'), digits: 0 },
      { key: 'LifeRegenRecovery', label: 'Life recovery', value: v('LifeRegenRecovery'), suffix: '/s', digits: 1 },
      { key: 'LifeLeechGainRate', label: 'Life leech', value: nonNegative('LifeLeechGainRate'), suffix: '/s', digits: 1 },
      { key: 'EnergyShield', label: 'Energy Shield', value: v('EnergyShield'), digits: 0 },
      { key: 'EnergyShieldRegenRecovery', label: 'ES recovery', value: nonNegative('EnergyShieldRegenRecovery'), suffix: '/s', digits: 1 },
      { key: 'EnergyShieldRecharge', label: 'ES recharge', value: nonNegative('EnergyShieldRecharge'), suffix: '/s', digits: 1 },
      { key: 'Mana', label: 'Mana', value: v('Mana'), digits: 0 },
      { key: 'ManaRegenRecovery', label: 'Mana recovery', value: v('ManaRegenRecovery'), suffix: '/s', digits: 1 },
      { key: 'ManaLeechGainRate', label: 'Mana leech', value: nonNegative('ManaLeechGainRate'), suffix: '/s', digits: 1 },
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
    { id: 'resistances', title: 'Resistances', rows: ['Fire', 'Cold', 'Lightning', 'Chaos'].map(name => {
      const key = name + 'Resist'
      const value = v(key)
      const cap = resistCap(v, name)
      const total = v(key + 'Total')
      const overcap = value !== undefined && value >= cap
        ? Math.round(v(key + 'OverCap') ?? ((total ?? cap) - cap)) : 0
      return { key, label: name, value, cap, overcap, suffix: '%', digits: 0 }
    }) },
    { id: 'maxhit', title: 'Max hit taken', rows: (['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const).map(name => ({
      key: name + 'MaximumHitTaken', label: name, value: v(name + 'MaximumHitTaken'), digits: 0,
    })) },
    { id: 'movement', title: 'Movement', rows: [
      { key: 'EffectiveMovementSpeedMod', label: 'Movement speed', value: finite(speed) ? (speed! - 1) * 100 : undefined, suffix: '%', digits: 0, previewScale: 100 },
    ] },
  ]
  return sections.map(section => ({
    ...section,
    rows: section.rows.filter(row => finite(row.value) && (row.value !== 0 || !hideZero.has(row.key) || (row.key === 'SpiritUnreserved' && finite(v('Spirit')) && v('Spirit')! > 0))),
  })).filter(section => section.rows.length)
}

function tone(row: Row) {
  if (finite(row.required) && row.required! > row.value!) return ' is-short'
  if (finite(row.cap) && row.value! < row.cap!) return row.value! < 0 ? ' is-short' : ' is-under'
  return ''
}

function rowHtml(report: PlannerReport, row: Row, preview?: Record<string, number>) {
  const previewKey = row.previewKey ?? row.key
  const before = reportStat(report, previewKey)
  const after = preview?.[previewKey]
  const rawDelta = finite(before) && finite(after) ? (after! - before!) * (row.previewScale ?? 1) : undefined
  // Previews carry PoB2's headline stats; rows outside them show no change.
  const delta = rawDelta !== undefined && Math.abs(rawDelta) >= 0.005 ? rawDelta : undefined
  const shown = fmt(row.value, row.digits) + (row.suffix ?? '')
  const extra = finite(row.required) && row.required! > 0 ? '<small>/ ' + e(fmt(row.required, 0)) + '</small>' :
    finite(row.cap) ? '<small>/ ' + e(fmt(row.cap, 0)) + '%</small>' : ''
  const overcap = row.overcap && row.overcap > 0
    ? '<small class="planner-stat-overcap" title="Resistance over cap">(+' + e(fmt(row.overcap, 0)) + '%)</small>' : ''
  return '<button type="button" class="planner-stat' + tone(row) + '" data-action="planner-stat:' + e(row.key) + '"' +
    ' data-preview-stat="' + e(row.previewKey ?? row.key) + '"' +
    (row.previewScale ? ' data-preview-scale="' + row.previewScale + '"' : '') +
    (row.suffix ? ' data-preview-suffix="' + e(row.suffix) + '"' : '') + ' title="' +
    e((row.title ? row.title + ' · ' : '') + 'Show the PoB2 breakdown') + '"><span>' + e(row.label) + '</span>' +
    '<b>' + e(shown) + extra + overcap + '</b>' +
    (delta !== undefined ? '<i class="planner-delta ' + (delta > 0 ? 'is-up' : 'is-down') + '">' + e(signedFmt(delta, row.digits)) + '</i>' : '') + '</button>'
}

/** Patch passive hover deltas without moving focus or rebuilding the sidebar. */
export function updateSidebarPreview(report: PlannerReport, previewStats: Record<string, number> | null) {
  const sidebar = document.getElementById('planner-stats')
  if (!sidebar) return
  if (!previewStats) {
    sidebar.querySelectorAll('.planner-stat-delta').forEach(delta => delta.remove())
    return
  }
  sidebar.querySelectorAll<HTMLButtonElement>('[data-preview-stat]').forEach(row => {
    const key = row.dataset.previewStat!
    const before = reportStat(report, key)
    const after = previewStats[key]
    const delta = (after - (before ?? NaN)) * Number(row.dataset.previewScale ?? 1)
    let chip = row.querySelector<HTMLElement>('.planner-stat-delta')
    if (!Number.isFinite(delta) || Math.abs(delta) < 0.005) {
      chip?.remove()
      return
    }
    if (!chip) {
      chip = document.createElement('span')
      chip.setAttribute('data-no-poe-terms', '')
      row.append(chip)
    }
    const suffix = row.dataset.previewSuffix ?? ''
    const compact = !suffix && Math.abs(delta) >= 1000
    chip.className = 'planner-stat-delta ' + (delta > 0 ? 'is-up' : 'is-down')
    chip.textContent = compact ? signedFmt(delta / 1000, 1) + 'k' : signedFmt(delta, 2) + suffix
    chip.title = chip.textContent
  })
}

export function weaponSetToggle(report: PlannerReport, busy: boolean) {
  const current = report.weapon_set ?? 1
  const sets = report.weapon_set_count === 3 || current === 3 ? [1, 2, 3] : [1, 2]
  return '<div class="planner-segmented planner-weapon-set" role="group" aria-label="Active weapon set">' + sets.map(set =>
    '<button type="button" data-action="planner-weapon-set:' + set + '" aria-pressed="' + (current === set) + '"' +
    (sets.length === 3 ? ' aria-label="Weapon Set ' + ['I', 'II', 'III'][set - 1] + '"' : '') +
    (busy ? ' disabled' : '') + '>' + (sets.length === 3 ? 'Set ' : 'Weapon Set ') + ['I', 'II', 'III'][set - 1] + '</button>'
  ).join('') + '</div>'
}

/** Left stats column: main skill, then grouped PoB2 stats, with the previewed change when there is one. */
export function statsSidebar(report: PlannerReport, preview: Record<string, number> | undefined, busy: boolean) {
  const groups = report.skill_groups.filter(group => group.enabled)
  const main = report.skill_groups.find(group => group.active)
  return '<aside class="planner-sidebar" id="planner-stats" data-scroll-key="planner-sidebar" tabindex="-1" aria-label="Build statistics"><div class="planner-sidebar-head"><h3>' + icon('pulse', 16) + 'Statistics</h3>' +
    '<button type="button" class="button overlay-mini-btn" data-action="planner-sidebar" title="Hide statistics" aria-label="Hide statistics">' + icon('chevron', 14) + '</button></div>' +
    (groups.length ? '<label class="field" for="planner-main-skill">Main skill</label><select id="planner-main-skill"' + (busy ? ' disabled' : '') + '>' +
      groups.map(group => '<option value="' + group.id + '"' + (group.id === main?.id ? ' selected' : '') + '>' + e(group.name) + '</option>').join('') + '</select>' : '') +
    weaponSetToggle(report, busy) +
    (preview ? '<p class="planner-preview-note">' + icon('bolt', 13) + 'Showing the previewed change</p>' : '') +
    sidebarSections(report).map(section => '<section class="planner-stat-group" data-section="' + section.id + '"><h4>' + e(section.title) + '</h4>' +
      section.rows.map(row => rowHtml(report, row, preview)).join('') + '</section>').join('') + '</aside>'
}
