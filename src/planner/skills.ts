import type { PobGem, PobSkillGroup } from '../intelligence'
import { e, icon } from '../ui'
import { plannerApi, type PlannerReport } from './api'
import { fmt, signedFmt } from './settings'
import {
  activeGems, gemFilters, gemMetrics, gemRank, percentChange, rankFresh, skillsState, supportTable, weaponSet,
} from './skills-model'

const off = (busy: boolean) => busy ? ' disabled' : ''

function skillSetBar(report: PlannerReport, busy: boolean) {
  const sets = report.sets.skills
  const select = sets.choices.length > 1
    ? '<label class="planner-skills-set"><span>Skill set</span><select id="planner-skillset"' + off(busy) + '>' +
      sets.choices.map(row => '<option value="' + row.id + '"' + (row.id === sets.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></label>'
    : ''
  const total = report.stats.Spirit ?? 0
  const reserved = report.stats.SpiritReserved ?? 0
  const free = report.stats.SpiritUnreserved ?? total - reserved
  const share = total > 0 ? Math.min(100, Math.max(0, reserved / total * 100)) : reserved > 0 ? 100 : 0
  const spirit = '<div class="planner-spirit' + (free < 0 ? ' is-over' : '') + '" title="Spirit reserved by persistent skills, from PoB2">' +
    '<span>Spirit <b>' + fmt(reserved, 0) + ' / ' + fmt(total, 0) + '</b>' + (free < 0 ? ' · ' + fmt(-free, 0) + ' over' : ' · ' + fmt(free, 0) + ' free') + '</span>' +
    '<span class="planner-spirit-bar"><span style="width:' + share.toFixed(1) + '%"></span></span></div>'
  return '<div class="planner-skills-bar">' + select + spirit + '</div>'
}

function setSelect(group: PobSkillGroup, busy: boolean) {
  const set = weaponSet(group)
  const options: [string, string][] = [['', 'Both weapon sets'], ['Weapon 1', 'Weapon set I'], ['Weapon 1 Swap', 'Weapon set II']]
  // Keep an imported non-weapon slot selectable so the choice is not silently lost.
  if (group.slot && !set) options.push([group.slot, group.slot])
  const value = set === 1 ? (group.slot === 'Weapon 2' ? 'Weapon 2' : 'Weapon 1') : set === 2 ? (group.slot === 'Weapon 2 Swap' ? 'Weapon 2 Swap' : 'Weapon 1 Swap') : group.slot ?? ''
  if (value === 'Weapon 2') options.splice(2, 0, ['Weapon 2', 'Weapon set I · off-hand'])
  if (value === 'Weapon 2 Swap') options.push(['Weapon 2 Swap', 'Weapon set II · off-hand'])
  return '<select class="planner-group-slot" data-group="' + group.id + '" aria-label="Weapon set for ' + e(group.name) + '"' + off(busy || !group.editable) + '>' +
    options.map(([slot, label]) => '<option value="' + e(slot) + '"' + (slot === value ? ' selected' : '') + '>' + e(label) + '</option>').join('') + '</select>'
}

function gemRow(gem: PobGem, count: number, editable: boolean, busy: boolean) {
  const key = gem.group + ':' + gem.index
  const locked = busy || !editable
  return '<li class="planner-gem' + (gem.support ? ' is-support' : ' is-active') + (!gem.enabled ? ' is-off' : '') + '">' +
    '<span class="planner-gem-order">' +
    '<button type="button" class="planner-icon-btn" data-action="planner-gem-up:' + key + '" aria-label="Move ' + e(gem.name) + ' up"' + off(locked || gem.index === 1) + '>▲</button>' +
    '<button type="button" class="planner-icon-btn" data-action="planner-gem-down:' + key + '" aria-label="Move ' + e(gem.name) + ' down"' + off(locked || gem.index === count) + '>▼</button></span>' +
    '<label class="planner-gem-toggle"><input type="checkbox" class="planner-gem-enabled" data-gem="' + key + '"' + (gem.enabled ? ' checked' : '') + off(locked) +
    ' aria-label="Enable ' + e(gem.name) + '"></label>' +
    '<span class="planner-gem-name"><b>' + e(gem.name) + '</b><small>' + (gem.support ? 'Support' : 'Skill') + (gem.tier ? ' · Tier ' + gem.tier : '') + '</small>' +
    (gem.error ? '<small class="planner-gem-error">' + e(gem.error) + '</small>' : '') + '</span>' +
    '<label class="planner-gem-num"><span>Lv</span><input type="number" class="planner-gem-level" data-gem="' + key + '" min="1" max="40" value="' + gem.level + '"' + off(locked) +
    ' aria-label="' + e(gem.name) + ' level"></label>' +
    '<label class="planner-gem-num"><span>Q%</span><input type="number" class="planner-gem-quality" data-gem="' + key + '" min="0" max="100" value="' + gem.quality + '"' + off(locked) +
    ' aria-label="' + e(gem.name) + ' quality"></label>' +
    '<button type="button" class="planner-icon-btn" data-action="planner-gem-remove:' + key + '" aria-label="Remove ' + e(gem.name) + '"' + off(locked) + '>' + icon('close', 13) + '</button>' +
    '</li>'
}

/** Ranked support rows for the open picker; also redrawn alone while the player types. */
export function supportRows(report: PlannerReport, group: number) {
  if (!rankFresh(report, group)) {
    return '<p class="fine">' + (gemRank.failed === report ? 'PoB2 could not rank supports for this group.' : 'Ranking supports with PoB2…') + '</p>'
  }
  const rows = supportTable(gemRank.rows, skillsState.filter, skillsState.sort, skillsState.query)
  if (!rows.length) return '<p class="fine">No supports match. PoB2 lists only supports that can support this group\'s skills.</p>'
  const shown = rows.slice(0, 120)
  return '<table class="planner-support-table"><thead><tr><th scope="col">Support</th><th scope="col">Change</th><th scope="col" aria-label="Add"></th></tr></thead><tbody>' +
    shown.map(row => {
      const percent = percentChange(row.delta, gemRank.base)
      const tone = row.delta > 1e-9 ? 'is-up' : row.delta < -1e-9 ? 'is-down' : 'is-flat'
      const tags = [row.tier ? 'Tier ' + row.tier : '', row.lineage ? 'Lineage' : '', row.legacy ? 'Legacy' : '', row.grants_skill ? 'Adds a skill' : '']
        .filter(Boolean).map(tag => '<span class="pill is-muted">' + tag + '</span>').join('')
      return '<tr><td><b>' + e(row.name) + '</b><span class="planner-support-tags">' + tags + '</span></td>' +
        '<td class="planner-support-delta ' + tone + '">' + signedFmt(row.delta) + (percent !== undefined ? '<small>' + signedFmt(percent, 1) + '%</small>' : '') + '</td>' +
        '<td><button type="button" class="button pob-btn-compact" data-action="planner-support-add:' + group + ':' + encodeURIComponent(row.id) + '"' +
        ' aria-label="Add ' + e(row.name) + '">' + icon('plus', 13) + 'Add</button></td></tr>'
    }).join('') + '</tbody></table>' +
    (rows.length > shown.length ? '<p class="fine">' + (rows.length - shown.length) + ' more match. Narrow the search to see them.</p>' : '')
}

function supportPicker(report: PlannerReport, group: PobSkillGroup, busy: boolean) {
  const metric = gemMetrics.find(row => row[0] === skillsState.metric)?.[1] ?? skillsState.metric
  return '<div class="planner-support-picker" id="planner-support-picker">' +
    '<div class="planner-support-tools">' +
    '<input type="search" id="planner-support-search" placeholder="Filter supports" aria-label="Filter supports" value="' + e(skillsState.query) + '">' +
    '<select id="planner-support-metric" aria-label="Rank supports by"' + off(busy) + '>' +
    gemMetrics.map(([id, label]) => '<option value="' + id + '"' + (id === skillsState.metric ? ' selected' : '') + '>' + e(label) + '</option>').join('') + '</select>' +
    '<div class="quick-chips" role="group" aria-label="Support type">' + gemFilters.map(([id, label]) =>
      '<button type="button" data-action="planner-support-filter:' + id + '" aria-pressed="' + (skillsState.filter === id) + '">' + label + '</button>').join('') + '</div>' +
    '<div class="quick-chips" role="group" aria-label="Sort supports">' +
    '<button type="button" data-action="planner-support-sort:gain" aria-pressed="' + (skillsState.sort === 'gain') + '">By gain</button>' +
    '<button type="button" data-action="planner-support-sort:name" aria-pressed="' + (skillsState.sort === 'name') + '">A–Z</button></div>' +
    '<button type="button" class="planner-icon-btn" data-action="planner-support-open:0" aria-label="Close support picker">' + icon('close', 14) + '</button></div>' +
    '<div id="planner-support-rows">' + supportRows(report, group.id) + '</div>' +
    '<p class="fine">Each support is tested in “' + e(group.name) + '” at its default level with PoB2, ranked by ' + e(metric) +
    '. Supports that add their own skill count that skill’s damage in Full DPS.</p></div>'
}

function groupCard(report: PlannerReport, group: PobSkillGroup, busy: boolean) {
  const gems = report.gems.filter(gem => gem.group === group.id)
  const set = weaponSet(group)
  const title = group.editable
    ? '<input class="planner-group-label" data-group="' + group.id + '" value="' + e(group.label ?? '') + '" placeholder="' + e(group.name) + '" aria-label="Group name"' + off(busy) + '>'
    : '<h3>' + e(group.name) + '</h3>'
  const badges = [
    group.active ? '<span class="pill is-accent">' + icon('bolt', 12) + 'Main skill</span>' : '',
    group.source ? '<span class="pill is-muted">Granted by ' + e(group.source) + '</span>' : '',
    group.slot_enabled === false && group.enabled ? '<span class="pill is-danger">Inactive weapon set</span>' : '',
  ].filter(Boolean).join('')
  const granted = !gems.length && group.skills?.length
    ? '<p class="fine">Skills: ' + group.skills.map(e).join(', ') + '</p>' : ''
  return '<section class="planner-group' + (group.active ? ' is-main' : '') + (!group.enabled ? ' is-off' : '') + '" data-group="' + group.id + '">' +
    '<header class="planner-group-head"><div class="planner-group-title">' + title + (badges ? '<div class="pill-row">' + badges + '</div>' : '') + '</div>' +
    '<div class="planner-group-actions">' +
    (!group.active ? '<button type="button" class="button pob-btn-compact" data-action="planner-skill-main:' + group.id + '"' + off(busy) + '>' + icon('bolt', 13) + 'Main skill</button>' : '') +
    (set || group.editable ? setSelect(group, busy) : '') +
    '<button type="button" class="planner-icon-btn planner-star" data-action="planner-group-dps:' + group.id + '" aria-pressed="' + group.full_dps + '"' + off(busy) +
    ' title="' + (group.full_dps ? 'Included in Full DPS' : 'Not included in Full DPS') + '" aria-label="Include in Full DPS">' + (group.full_dps ? '★' : '☆') + '</button>' +
    '<button type="button" class="planner-icon-btn" data-action="planner-group-enable:' + group.id + '" aria-pressed="' + group.enabled + '"' + off(busy) +
    ' aria-label="' + (group.enabled ? 'Disable' : 'Enable') + ' group" title="' + (group.enabled ? 'Enabled' : 'Disabled') + '">' + icon(group.enabled ? 'check' : 'close', 14) + '</button>' +
    (group.editable ? '<button type="button" class="planner-icon-btn" data-action="planner-group-remove:' + group.id + '" aria-label="Remove group"' + off(busy) + ' title="Remove group">' + icon('close', 14) + '</button>' : '') +
    '</div></header>' +
    (gems.length ? '<ol class="planner-gems">' + gems.map(gem => gemRow(gem, gems.length, group.editable, busy)).join('') + '</ol>' : granted || '<p class="fine">No gems in this group.</p>') +
    (group.editable
      ? '<button type="button" class="button planner-support-toggle" data-action="planner-support-open:' + (skillsState.picker === group.id ? 0 : group.id) + '" aria-expanded="' +
        (skillsState.picker === group.id) + '"' + off(busy && skillsState.picker !== group.id) + '>' + icon('plus', 14) + 'Add support' + '</button>' : '') +
    (skillsState.picker === group.id ? supportPicker(report, group, busy) : '') +
    '</section>'
}

/** Options for the new skill group gem list; also redrawn alone while the player types. */
export function activeOptions(report: PlannerReport) {
  const gems = activeGems(report.gem_library, skillsState.activeQuery)
  if (!gems.some(gem => gem.id === skillsState.activeGem)) skillsState.activeGem = gems[0]?.id ?? ''
  return gems.length
    ? gems.map(gem => '<option value="' + e(gem.id) + '"' + (gem.id === skillsState.activeGem ? ' selected' : '') + '>' + e(gem.name) + (gem.tier ? ' · Tier ' + gem.tier : '') + '</option>').join('')
    : '<option value="">No matching skills</option>'
}

function newGroupForm(report: PlannerReport, busy: boolean) {
  return '<form class="planner-new-group" id="planner-active-form">' +
    '<div><label class="field" for="planner-active-search">New skill group</label>' +
    '<input type="search" id="planner-active-search" placeholder="Find a skill gem" value="' + e(skillsState.activeQuery) + '"></div>' +
    '<div><label class="field" for="planner-active-gem">Skill</label><select id="planner-active-gem" name="gem"' + off(busy) + '>' + activeOptions(report) + '</select></div>' +
    '<div><label class="field" for="planner-active-level">Level</label><input id="planner-active-level" name="level" type="number" min="1" max="40" value="' +
    skillsState.activeLevel + '"' + off(busy) + '></div>' +
    '<button type="submit" class="button primary"' + off(busy) + '>' + icon('plus', 14) + 'Add skill</button></form>'
}

/** Planner Skills tab: live socket groups with inline gem edits and a ranked support picker. */
export function plannerSkillsTab(report: PlannerReport, busy: boolean) {
  const groups = report.skill_groups
  return '<div class="planner-skills">' + skillSetBar(report, busy) +
    (groups.length ? groups.map(group => groupCard(report, group, busy)).join('')
      : '<p class="muted">No skill groups yet. Add a skill gem to start calculating damage.</p>') +
    newGroupForm(report, busy) + '</div>'
}

/** Ranks supports for the open picker when its ranking is stale. Returns false when nothing ran. */
export async function rankSupports(id: string, report: PlannerReport) {
  const group = skillsState.picker
  if (!group || rankFresh(report, group) || gemRank.failed === report) return false
  const metric = skillsState.metric
  try {
    const result = await plannerApi.gemPower(id, group, metric)
    Object.assign(gemRank, { report, group, metric, base: result.base, rows: result.rows, failed: undefined })
  } catch (error) {
    gemRank.failed = report
    throw error
  }
  return true
}
