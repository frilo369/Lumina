import type { PobGem, PobSkillGroup } from '../intelligence'
import { e, icon } from '../ui'
import { plannerApi, type GemInfoQuery, type PlannerReport } from './api'
import { gemVisual } from './gear-art'
import { gemTipAttr } from './hover-tooltip'
import { fmt, signedFmt } from './settings'
import {
  activeGemFilters, activeGems, applyGemPowerResult, collectEquippedBuffKeys, filterSkillGroups, formatGemCollapsedSummary, formatGemMetaBadge,
  formatGemTooltip, gemFilters, gemMaxTargetLevel, gemMetrics, gemRank, gemRequirementIssues,
  gemSupportsLevel, gemSupportsQuality, incompatibleSupportsForQuery, isGemMaxable, isGemMaxed,
  matchingGems, percentChange, rankFresh, rankRequestKey, resolveSupportPickerGroup, skillsState, supportColorFilters, supportTable, weaponSet,
  type SkillGroupFilter,
} from './skills-model'

const off = (busy: boolean) => busy ? ' disabled' : ''
const gemTip = (query: GemInfoQuery) => ' data-gem-tip="' + e(gemTipAttr(query)) + '"'
function socketTip(gem: PobGem, fallback: string) {
  if (gem.resolved !== false) return gemTip({ group: gem.group, index: gem.index })
  const label = e(formatGemTooltip(gem, fallback))
  return ' aria-label="' + label + '" title="' + label + '"'
}

function topCommandBar(report: PlannerReport, busy: boolean) {
  const sets = report.sets.skills
  const mainGroup = report.skill_groups.find(g => g.active)
  const enabledCount = report.skill_groups.filter(g => g.enabled).length
  const dpsCount = report.skill_groups.filter(g => g.full_dps).length

  const summary = '<div class="planner-skills-summary">' +
    (mainGroup
      ? '<span class="pill is-accent">' + icon('bolt', 12) + 'Main: ' + e(mainGroup.label || mainGroup.name) + '</span>'
      : '<span class="pill is-muted">No main skill</span>') +
    '<span class="pill is-muted">' + enabledCount + ' active · ' + dpsCount + ' in Full DPS</span>' +
  '</div>'

  const setSelectEl = sets.choices.length > 1
    ? '<label class="planner-skills-control"><span>Skill set</span><select id="planner-skillset"' + off(busy) + '>' +
        sets.choices.map(row => '<option value="' + row.id + '"' + (row.id === sets.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></label>'
    : ''

  const spiritInfo = report.skill_warnings?.spirit
  const total = spiritInfo?.total ?? report.stats.Spirit
  const free = spiritInfo?.unreserved ?? report.stats.SpiritUnreserved
  const reserved = (typeof total === 'number' && typeof free === 'number')
    ? total - free
    : (spiritInfo?.reserved ?? report.stats.SpiritReserved)
  const resolvedFree = free ?? (typeof total === 'number' && typeof reserved === 'number' ? total - reserved : undefined)
  const spiritKnown = typeof total === 'number' && typeof reserved === 'number' && typeof resolvedFree === 'number'
  const spiritItems = spiritInfo?.items?.length
    ? spiritInfo.items
    : report.gems.filter(g => g.enabled && !g.support && (g.spirit_cost ?? 0) > 0 && report.skill_groups.some(gr => gr.id === g.group && gr.enabled && gr.slot_enabled !== false))
        .map(g => ({ group: g.group, index: g.index, name: g.name, spirit: g.spirit_cost! }))
  const share = spiritKnown && total > 0 ? Math.min(100, Math.max(0, reserved / total * 100)) : spiritKnown && reserved > 0 ? 100 : 0
  const spirit = spiritKnown
    ? '<button type="button" class="planner-spirit' + (resolvedFree < 0 ? ' is-over' : '') + (skillsState.spiritBreakdownOpen ? ' is-open' : '') +
        '" data-action="planner-spirit-toggle" aria-expanded="' + skillsState.spiritBreakdownOpen + '" title="Spirit reserved by persistent skills, from PoB2 · click for breakdown">' +
        '<span>Spirit <b>' + fmt(reserved, 0) + ' / ' + fmt(total, 0) + '</b>' + (resolvedFree < 0 ? ' · ' + fmt(-resolvedFree, 0) + ' over' : ' · ' + fmt(resolvedFree, 0) + ' free') + '</span>' +
        '<span class="planner-spirit-bar"><span style="width:' + share.toFixed(1) + '%"></span></span></button>'
    : '<div class="planner-spirit is-unknown" title="Spirit totals unavailable in this report"><span>Spirit <b>Unavailable</b></span></div>'

  const spiritDrawer = spiritKnown && skillsState.spiritBreakdownOpen
    ? '<div class="planner-spirit-breakdown" role="region" aria-label="Spirit reservation breakdown">' +
        '<strong>Spirit breakdown</strong>' +
        (spiritItems.length
          ? '<div class="planner-spirit-chips">' + spiritItems.map(item =>
              '<button type="button" class="chip" data-action="planner-gem-jump:' + item.group + ':' + item.index + '">' +
              e(item.name) + ' <b>' + fmt(item.spirit, 0) + '</b></button>').join('') + '</div>'
          : '<span class="muted">No active gems currently reserve Spirit.</span>') +
      '</div>'
    : ''

  const hasEditableMaxable = report.skill_groups.some(g => g.editable)
  const bulkMenu = hasEditableMaxable
    ? '<details class="planner-menu planner-skills-bulk"><summary class="button" title="Bulk active gem presets"' + off(busy) + '>Bulk gems ' + icon('chevron', 13) + '</summary>' +
        '<div class="planner-menu-list">' +
          '<button type="button" data-action="planner-skills-bulk:20:20"' + off(busy) + '>Set all active → 20 / 20%</button>' +
          '<button type="button" data-action="planner-skills-bulk:21:20"' + off(busy) + '>Set all active → 21 / 20% (Corrupted)</button>' +
          '<button type="button" data-action="planner-skills-bulk:19:0"' + off(busy) + '>Set all active → Lv 19 / 0%</button>' +
        '</div></details>'
    : ''

  const addBtn = '<button type="button" class="button primary planner-skills-add-btn" data-action="planner-skills-add-toggle" aria-expanded="' +
    skillsState.addOpen + '"' + off(busy) + '>' + icon(skillsState.addOpen ? 'close' : 'plus', 14) +
    (skillsState.addOpen ? 'Close' : 'Add skill group') + '</button>'

  const sw = report.skill_warnings
  const poolIssues: string[] = []
  if (sw && !sw.attr_flags.ignore_attr_req) {
    const counts = sw.support_counts
    for (const [label, key, statKey] of [
      ['Strength', 'str', 'Str'],
      ['Dexterity', 'dex', 'Dex'],
      ['Intelligence', 'int', 'Int'],
    ] as const) {
      const count = counts[key]
      const req = count * 5
      const avail = report.stats[statKey]
      if (req > 0 && typeof avail === 'number' && avail < req) {
        poolIssues.push((req - Math.floor(avail)) + ' more ' + label + ' needed for ' + count + ' ' + label + ' supports (' + req + ' req, ' + Math.floor(avail) + ' avail)')
      }
    }
  }
  if (sw?.group_count) poolIssues.push('Skill groups exceed available character skill slots')
  if (sw?.lineage_limit?.length) poolIssues.push('Duplicate Lineage support: ' + sw.lineage_limit.join(', '))
  if (sw?.socket_limit?.length) poolIssues.push('Over 5 support sockets in: ' + sw.socket_limit.join(', '))

  const warnBanner = poolIssues.length
    ? '<div class="planner-skills-warnings" role="status">' +
        poolIssues.map(text => '<span class="pill is-warn">' + icon('bolt', 12) + e(text) + '</span>').join('') +
      '</div>'
    : ''

  return '<div class="planner-skills-bar planner-skills-top">' +
    '<div class="planner-skills-controls">' + summary + setSelectEl + '</div>' +
    spirit +
    '<div class="planner-skills-bar-btns">' + bulkMenu + addBtn + '</div>' +
    buffBar(busy) +
  '</div>' + spiritDrawer + warnBanner
}

function buffBar(busy: boolean) {
  const on = skillsState.assumeBuffs
  return '<button type="button" class="planner-buff-bar' + (on ? ' is-active' : '') + '" role="switch" aria-checked="' + on +
    '" aria-labelledby="planner-buff-label" aria-describedby="planner-buff-description" data-action="planner-skills-buffs-toggle" data-focus-key="skills-buffs"' + off(busy) + '>' +
    '<span class="planner-buff-switch" aria-hidden="true"></span>' +
    '<span class="planner-buff-copy"><strong id="planner-buff-label">Count skill &amp; support buffs active</strong>' +
    '<small id="planner-buff-description">Counts conditional buffs (on kill, on freeze, on crit) in DPS &amp; support rankings.</small></span>' +
    '<span class="planner-buff-status" aria-hidden="true">' + (on ? 'ON' : 'OFF') + '</span></button>'
}

export function jumpResultsHtml(report: PlannerReport) {
  const matches = matchingGems(report, skillsState.groupQuery)
  const hasQuery = Boolean(skillsState.groupQuery.trim())
  const activeIdx = matches.length ? Math.min(Math.max(0, skillsState.jumpIndex), matches.length - 1) : -1
  if (activeIdx >= 0) skillsState.jumpIndex = activeIdx
  if (!hasQuery) return ''
  return matches.length
    ? '<div id="planner-gem-jump-list" class="planner-gem-jump-list" role="listbox" aria-label="Matching gems">' +
        matches.slice(0, 24).map((m, idx) => {
          const isAct = idx === activeIdx
          return '<button type="button" id="planner-gem-jump-opt-' + idx + '" tabindex="-1" role="option" aria-selected="' + isAct +
            '" class="planner-gem-jump-opt' + (isAct ? ' is-active-opt' : '') +
            '" data-action="planner-gem-jump:' + m.key + '"' + socketTip(m.gem, 'Jump to gem') + '>' +
            gemVisual(m.gem.name, Boolean(m.gem.support), 'sm', { disabled: !m.gem.enabled, lineage: m.gem.lineage, color: m.gem.color }) +
            '<span class="planner-gem-jump-name"><b>' + e(m.gem.name) + '</b>' +
              '<span class="planner-gem-jump-group">in ' + e(m.groupLabel) + '</span></span>' +
            '<small class="planner-gem-jump-meta">' + e(formatGemMetaBadge(m.gem)) + '</small>' +
          '</button>'
        }).join('') + '</div>'
    : '<p class="fine planner-gem-jump-empty" role="status" aria-live="polite">No matching gems in this build.</p>'
}

function groupFilterBar(report: PlannerReport) {
  if (!report.skill_groups.length) return ''
  const total = report.skill_groups.length
  const enabledCount = report.skill_groups.filter(g => g.enabled).length
  const dpsCount = report.skill_groups.filter(g => g.full_dps).length
  const hasSet3 = (report.weapon_set_count ?? 2) >= 3 || report.weapon_set === 3 || report.skill_groups.some(g => weaponSet(g) === 3)
  const filters: [SkillGroupFilter, string][] = [
    ['all', 'All (' + total + ')'],
    ['enabled', 'Active (' + enabledCount + ')'],
    ['dps', 'Full DPS (' + dpsCount + ')'],
    ['set1', 'Set I'],
    ['set2', 'Set II'],
    ...(hasSet3 ? [['set3', 'Set III'] as [SkillGroupFilter, string]] : []),
  ]
  const anyCollapsed = report.skill_groups.some(g => skillsState.collapsed.has(g.id))
  const matches = matchingGems(report, skillsState.groupQuery)
  const hasQuery = Boolean(skillsState.groupQuery.trim())
  const activeIdx = matches.length ? Math.min(Math.max(0, skillsState.jumpIndex), matches.length - 1) : -1
  if (activeIdx >= 0) skillsState.jumpIndex = activeIdx
  const activeDesc = activeIdx >= 0 ? ' aria-activedescendant="planner-gem-jump-opt-' + activeIdx + '"' : ''
  const jumpResults = jumpResultsHtml(report)
  return '<div class="planner-skills-filterbar">' +
    '<div class="planner-gem-jump-wrap">' +
      '<div class="planner-gem-jump-field">' +
        '<label class="sr-only" for="planner-skills-search">Jump to gem</label>' +
        '<input type="search" id="planner-skills-search" role="combobox" aria-autocomplete="list" aria-expanded="' + Boolean(hasQuery && matches.length) +
        '" aria-controls="planner-gem-jump-list"' + activeDesc + ' aria-describedby="planner-gem-jump-hint"' +
        ' placeholder="Jump to gem or group…" value="' + e(skillsState.groupQuery) + '">' +
      '</div>' +
      '<span id="planner-gem-jump-hint" class="sr-only">Use the arrow keys to pick, Enter to jump, and Escape to cancel.</span>' +
      '<div id="planner-gem-jump-results">' + jumpResults + '</div>' +
    '</div>' +
    '<div class="quick-chips" role="group" aria-label="Filter skill groups">' +
      filters.map(([id, label]) =>
        '<button type="button" data-action="planner-skills-filter:' + id + '" aria-pressed="' + (skillsState.groupFilter === id) + '"' +
        (skillsState.groupFilter === id ? ' class="active"' : '') + '>' + label + '</button>',
      ).join('') +
    '</div>' +
    (total > 1
      ? '<button type="button" class="button pob-btn-compact" data-action="' + (anyCollapsed ? 'planner-skills-expand-all' : 'planner-skills-collapse-all') + '">' +
          (anyCollapsed ? 'Expand all' : 'Collapse all') + '</button>'
      : '') +
  '</div>'
}

function setSelect(group: PobSkillGroup, busy: boolean, hasSet3: boolean) {
  const set = weaponSet(group)
  const options: [string, string][] = [
    ['', hasSet3 ? 'All sets' : 'Both sets'],
    ['Weapon 1', 'Set I'],
    ['Weapon 1 Swap', 'Set II'],
    ...(hasSet3 || set === 3 ? [['Weapon 1 Set 3', 'Set III'] as [string, string]] : []),
  ]
  const legacySlot = group.weapon_set === undefined && !set ? group.slot : undefined
  if (legacySlot) options.push([legacySlot, legacySlot])
  const value = set === 1
    ? (group.slot === 'Weapon 2' ? 'Weapon 2' : 'Weapon 1')
    : set === 2
      ? (group.slot === 'Weapon 2 Swap' ? 'Weapon 2 Swap' : 'Weapon 1 Swap')
      : set === 3
        ? (group.slot === 'Weapon 2 Set 3' ? 'Weapon 2 Set 3' : 'Weapon 1 Set 3')
        : legacySlot ?? ''
  if (value === 'Weapon 2') options.splice(2, 0, ['Weapon 2', 'Set I · off-hand'])
  if (value === 'Weapon 2 Swap') options.splice(hasSet3 ? 3 : options.length, 0, ['Weapon 2 Swap', 'Set II · off-hand'])
  if (value === 'Weapon 2 Set 3') options.push(['Weapon 2 Set 3', 'Set III · off-hand'])
  const unavailable = (slot: string) => {
    const optionSet = weaponSet({ slot })
    if (optionSet === 1) return group.weapon_set_1_valid === false
    if (optionSet === 2) return group.weapon_set_2_valid === false
    if (optionSet === 3) return group.weapon_set_3_valid === false
    const valids = [group.weapon_set_1_valid, group.weapon_set_2_valid, ...(hasSet3 ? [group.weapon_set_3_valid] : [])]
    return valids.some(v => v === false) && valids.some(v => v === true)
  }
  return '<select class="planner-group-slot" data-group="' + group.id + '" aria-label="Weapon set for ' + e(group.name) + '"' + off(busy || !group.editable || group.weapon_set_locked === true) + '>' +
    options.map(([slot, label]) => '<option value="' + e(slot) + '"' + (slot === value ? ' selected' : '') + off(unavailable(slot)) + '>' + e(label) + '</option>').join('') + '</select>'
}

function gemRow(gem: PobGem, group: PobSkillGroup, count: number, groupLabel: string, report: PlannerReport, busy: boolean) {
  const key = gem.group + ':' + gem.index
  const editable = group.editable
  const locked = busy || !editable
  const replacingSupport = Boolean(editable && gem.support && skillsState.picker === gem.group && skillsState.replaceIndex === gem.index)
  const replacingActive = Boolean(editable && !gem.support && skillsState.activePicker?.group === gem.group && skillsState.activePicker?.index === gem.index)
  const replacing = replacingSupport || replacingActive
  const ctx = ' in ' + groupLabel
  const issues = gemRequirementIssues(gem, group, report)
  const issueBadges = issues.length
    ? '<div class="planner-gem-issues">' + issues.map(issue =>
        '<span class="planner-gem-issue is-' + issue.tone + '">' + e(issue.text) + '</span>',
      ).join('') + '</div>'
    : ''

  const metaLine = formatGemMetaBadge(gem) + (editable ? ' · Click to ' + (gem.support ? 'swap' : 'replace') : '')
  const triggerAction = gem.support ? 'planner-support-replace:' + key : 'planner-active-replace:' + key
  const triggerCls = gem.support ? 'planner-gem-swap-trigger' : 'planner-gem-swap-trigger planner-gem-active-trigger'
  const nameBlock = editable
    ? '<button type="button" class="' + triggerCls + '" data-action="' + triggerAction + '" data-focus-key="gem-row:' + key + '" data-gem="' + key + '"' + off(busy) +
        socketTip(gem, gem.support ? 'Replace support' : 'Replace active skill') + '>' +
        gemVisual(gem.name, Boolean(gem.support), 'sm', { disabled: !gem.enabled, lineage: gem.lineage, color: gem.color }) +
        '<span class="planner-gem-name"><b>' + e(gem.name) + '</b><small>' + e(metaLine) + '</small>' +
        issueBadges +
        '</span></button>'
    : '<span class="planner-gem-readonly" tabindex="0" data-focus-key="gem-row:' + key + '"' + socketTip(gem, 'Read-only') + '>' +
      gemVisual(gem.name, Boolean(gem.support), 'sm', { disabled: !gem.enabled, lineage: gem.lineage, color: gem.color }) +
      '<span class="planner-gem-name" data-gem="' + key + '"><b>' + e(gem.name) + '</b><small>' + e(metaLine) + '</small>' +
        issueBadges +
      '</span></span>'

  const showLevel = editable && gemSupportsLevel(gem)
  const showQuality = editable && gemSupportsQuality(gem)
  const showCount = editable && !gem.support
  const showParts = editable && !gem.support && (gem.skill_parts?.length ?? 0) > 1
  const showMax = editable && isGemMaxable(gem) && !isGemMaxed(gem)
  const maxLabel = showLevel && showQuality ? '20/20' : showLevel ? 'Lv ' + gemMaxTargetLevel(gem) : '20% Q'
  const buffOn = Boolean(gem.buff_active)
  const buffTitle = gem.name + ': ' + (gem.buff_label || 'Conditional buff') +
    (gem.buff_blocked ? ' — unavailable on this build (' + gem.buff_blocked + ')' :
      buffOn ? ' — click to exclude from DPS' : ' — click to include in DPS')
  const buffToggle = gem.buff_keys?.length
    ? '<button type="button" class="planner-gem-buff' + (buffOn ? ' is-active' : '') + (gem.buff_blocked ? ' is-blocked' : '') + '" role="switch" aria-checked="' + buffOn +
      '" data-action="planner-gem-buff:' + key + '" data-focus-key="gem-buff:' + key +
      '" aria-label="' + e(gem.name + ' buff') + '" title="' + e(buffTitle) + '"' + off(busy) + '>' +
      (buffOn ? '✦ Buff active' : gem.buff_blocked ? '⊘ Buff N/A' : '◇ Buff off') + '</button>'
    : ''

  return '<li class="planner-gem' + (gem.support ? ' is-support' : ' is-active') + (!gem.enabled ? ' is-off' : '') + (replacing ? ' is-replacing' : '') + (issues.length ? ' has-issue' : '') + '" data-gem="' + key + '" tabindex="-1">' +
    (editable
      ? '<span class="planner-gem-order">' +
          '<button type="button" class="planner-icon-btn" data-action="planner-gem-up:' + key + '" aria-label="Move ' + e(gem.name) + ' up' + e(ctx) + '" title="Move up"' + off(locked || gem.index === 1) + '><span aria-hidden="true">▲</span></button>' +
          '<button type="button" class="planner-icon-btn" data-action="planner-gem-down:' + key + '" aria-label="Move ' + e(gem.name) + ' down' + e(ctx) + '" title="Move down"' + off(locked || gem.index === count) + '><span aria-hidden="true">▼</span></button></span>' +
        '<label class="planner-gem-toggle" title="' + (gem.enabled ? 'Enabled in calculations' : 'Disabled in calculations') + '"><input type="checkbox" class="planner-gem-enabled" data-gem="' + key + '"' + (gem.enabled ? ' checked' : '') + off(locked) +
        ' aria-label="Enable ' + e(gem.name + ctx) + '"></label>'
      : '<span class="planner-gem-readonly-mark" title="' + e(group.source ? 'Granted by ' + group.source : 'Read-only') + '">' + icon('shield', 13) + '</span>') +
    nameBlock +
    (editable
      ? '<div class="planner-gem-nums">' +
          '<button type="button" class="button pob-btn-compact' + (replacing ? ' primary' : '') + '" data-action="' + triggerAction + '" data-focus-key="gem-btn:' + key + '"' +
            ' aria-pressed="' + replacing + '" title="' + (gem.support ? 'Replace support gem' : 'Replace active skill gem') + '"' + off(busy) + '>' +
            icon('refresh', 12) + (gem.support ? 'Swap' : 'Replace') + '</button>' +
          buffToggle +
          (showParts
            ? '<select class="planner-gem-part" data-gem="' + key + '" aria-label="' + e(gem.name + ' skill part' + ctx) + '" title="Active skill mode / part"' + off(locked) + '>' +
                gem.skill_parts!.map(part => '<option value="' + part.index + '"' + (part.index === (gem.skill_part ?? 1) ? ' selected' : '') + '>' + e(part.name) + '</option>').join('') +
              '</select>'
            : '') +
          (showLevel
            ? '<label class="planner-gem-num"><span>Lv</span><input type="number" class="planner-gem-level" data-gem="' + key + '" min="1" max="40" value="' + (gem.level ?? 1) + '"' + off(locked) +
              ' aria-label="' + e(gem.name + ' level' + ctx) + '"></label>'
            : '') +
          (showQuality
            ? '<label class="planner-gem-num"><span>Q</span><input type="number" class="planner-gem-quality" data-gem="' + key + '" min="0" max="100" value="' + (gem.quality ?? 0) + '"' + off(locked) +
              ' aria-label="' + e(gem.name + ' quality percent' + ctx) + '"><span class="planner-gem-unit" aria-hidden="true">%</span></label>'
            : '') +
          (showCount
            ? '<label class="planner-gem-num planner-gem-count-wrap" title="Active count for Full DPS (e.g. totems, minions, overlaps)"><span>×</span><input type="number" class="planner-gem-count" data-gem="' + key + '" min="1" max="50" value="' + (gem.count ?? 1) + '"' + off(locked) +
              ' aria-label="' + e(gem.name + ' count' + ctx) + '"></label>'
            : '') +
          (showMax
            ? '<button type="button" class="button pob-btn-compact planner-gem-qol" data-action="planner-gem-max:' + key + '" aria-label="Set ' + e(gem.name) + ' to ' + maxLabel + e(ctx) + '" title="Set to ' + maxLabel + '"' + off(locked) + '>' + maxLabel + '</button>'
            : '') +
        '</div>' +
        '<button type="button" class="planner-icon-btn planner-gem-remove" data-action="planner-gem-remove:' + key + '" aria-label="Remove ' + e(gem.name) + ' from ' + e(groupLabel) + '" title="Remove gem"' + off(locked) + '>' + icon('close', 13) + '</button>'
      : buffToggle) +
    '</li>'
}

/** Ranked support rows for the open picker; also redrawn alone while the player types. */
export function supportRows(report: PlannerReport, group: number) {
  const replaceIdx = skillsState.picker === group ? skillsState.replaceIndex : 0
  const reqKey = rankRequestKey(report, group, skillsState.metric, replaceIdx)
  if (!rankFresh(report, group, skillsState.metric, replaceIdx)) {
    const failed = gemRank.failedKey === reqKey || gemRank.failed === report
    return '<p class="fine" role="status">' + (failed ? 'PoB2 could not rank supports for this group.' : 'Ranking supports with PoB2…') + '</p>'
  }
  const rows = supportTable(gemRank.rows, skillsState.filter, skillsState.sort, skillsState.query, skillsState.colorFilter)
  const incompat = incompatibleSupportsForQuery(gemRank.incompatible, skillsState.query)
  const shown = rows.slice(0, 120)
  if (shown.length && skillsState.pickerCursor >= shown.length) skillsState.pickerCursor = 0
  const replacing = replaceIdx > 0
  const limitNote = !replacing && gemRank.socketLimitReached
    ? '<p class="callout warn planner-support-limit">This skill already has 5 support sockets. Replacing an existing socket is recommended.</p>'
    : ''

  const compatibleTable = shown.length
    ? '<table class="planner-support-table is-compact"><thead><tr><th scope="col">Support</th><th scope="col" class="planner-support-cost">Cost ×</th><th scope="col" class="planner-support-delta">Impact</th><th scope="col" aria-label="Action"></th></tr></thead><tbody>' +
      shown.map((row, idx) => {
        const percent = percentChange(row.delta, gemRank.base)
        const flat = Math.abs(row.delta) <= 1e-6
        const tone = row.unmodeled ? 'is-unknown' : row.delta > 1e-6 ? 'is-up' : row.delta < -1e-6 ? 'is-down' : 'is-flat'
        const isCursor = idx === skillsState.pickerCursor
        const tags = [
          row.tier ? 'T' + row.tier : '',
          row.lineage ? 'Lineage' : '',
          row.legacy ? 'Legacy' : '',
          row.grants_skill ? 'Adds skill' : '',
          row.spirit_required ? row.spirit_required + ' Spirit' : '',
        ].filter(Boolean).map(tag => '<span class="pill is-muted">' + tag + '</span>').join('')
        const buffTitle = [row.buff_label || 'Conditional buff', row.buff_blocked ? 'Blocked: ' + row.buff_blocked : '', row.buff_conflict_note || ''].filter(Boolean).join(' · ')
        const buffBadge = row.has_buff
          ? '<span class="planner-support-buff' + (row.buff_applied ? ' is-active' : '') + (row.buff_blocked ? ' is-blocked' : '') + '" title="' + e(buffTitle) +
            '">' + (row.buff_applied ? '✦ Buff active' : row.buff_blocked ? '⊘ Unavailable' : '◇ Conditional buff') + '</span>'
          : ''

        const reqNotes: string[] = []
        if (row.spirit_shortfall) reqNotes.push('Needs ' + row.spirit_shortfall + ' more Spirit')
        if (row.attr_shortfall) {
          reqNotes.push('Needs ' + row.attr_shortfall.missing + ' more ' + row.attr_shortfall.stat)
        }
        const reqHtml = reqNotes.map(note => '<span class="planner-gem-issue is-shortfall">' + e(note) + '</span>').join('')

        let deltaHtml: string
        if (row.unmodeled) {
          deltaHtml = (!flat && percent !== undefined
            ? '<b>' + signedFmt(percent, 1) + '%</b><small>' + signedFmt(row.delta) + '</small>'
            : '') +
            '<small>Effect not modeled</small>'
        } else if (flat) {
          deltaHtml = '<small>No change</small>'
        } else {
          deltaHtml = (percent !== undefined ? '<b>' + signedFmt(percent, 1) + '%</b>' : '') +
            '<small>' + signedFmt(row.delta) + '</small>'
        }
        const assumesBadge = row.assumes_requirements_met
          ? '<small class="planner-assumes-tag">Assumes reqs met</small>'
          : ''
        const costText = row.cost_multiplier ? (row.cost_multiplier + 100) + '%' : '100%'

        const pickAction = replacing
          ? 'planner-support-pick-replace:' + group + ':' + replaceIdx + ':' + encodeURIComponent(row.id)
          : 'planner-support-add:' + group + ':' + encodeURIComponent(row.id)
        return '<tr class="' + (isCursor ? 'is-cursor' : '') + '" data-support-row="' + idx + '"' + gemTip({ id: row.id }) + '>' +
          '<td><div class="planner-support-cell">' + gemVisual(row.name, true, 'sm', { lineage: row.lineage, color: row.color }) +
            '<div><b>' + e(row.name) + '</b><span class="planner-support-tags">' + tags + buffBadge + reqHtml + '</span></div></div></td>' +
          '<td class="planner-support-cost"><small>' + e(costText) + '</small></td>' +
          '<td class="planner-support-delta ' + tone + '">' + deltaHtml + assumesBadge + '</td>' +
          '<td><button type="button" class="button ' + (replacing || row.delta > 0 ? 'primary ' : '') + 'pob-btn-compact planner-support-pick-btn" data-action="' + pickAction + '"' +
          ' aria-label="' + (replacing ? 'Replace with ' : 'Add ') + e(row.name) + '">' + (replacing ? 'Swap' : 'Add') + '</button></td></tr>'
      }).join('') + '</tbody></table>' +
      (rows.length > shown.length ? '<p class="fine">' + (rows.length - shown.length) + ' more match. Narrow the search to see them.</p>' : '')
    : (!incompat.length ? '<p class="fine">No compatible supports match. Try clearing filters or searching another support.</p>' : '')

  const incompatSection = incompat.length
    ? '<table class="planner-support-table is-compact planner-support-incompat"><caption>Incompatible with this skill</caption><tbody>' +
        incompat.map(row =>
          '<tr tabindex="0"' + gemTip({ id: row.id }) + '><td><div class="planner-support-cell">' +
            gemVisual(row.name, true, 'sm', { lineage: row.lineage, color: row.color, disabled: true }) +
            '<div><b>' + e(row.name) + '</b><small>' + e(row.reason) + '</small></div></div></td>' +
            '<td><span class="pill is-danger is-compact">Incompatible</span></td></tr>',
        ).join('') + '</tbody></table>'
    : ''

  return limitNote + compatibleTable + incompatSection
}

function supportPicker(report: PlannerReport, group: PobSkillGroup, busy: boolean) {
  const metric = gemMetrics.find(row => row[0] === skillsState.metric)?.[1] ?? skillsState.metric
  const gems = report.gems.filter(g => g.group === group.id)
  const activeNames = gems.filter(g => !g.support).map(g => g.name).join(' / ') || group.label || group.name
  const supports = gems.filter(g => g.support)
  const editableGroups = report.skill_groups.filter(g => g.editable)
  const targetGem = skillsState.replaceIndex > 0
    ? report.gems.find(g => g.group === group.id && g.index === skillsState.replaceIndex)
    : undefined
  const socketNum = targetGem ? supports.findIndex(s => s.index === targetGem.index) + 1 : 0
  const title = targetGem
    ? 'Swap socket ' + (socketNum || targetGem.index) + ' · ' + targetGem.name
    : 'Support gems'
  const context = [
    editableGroups.length <= 1 || targetGem ? activeNames : '',
    rankFresh(report, group.id, skillsState.metric, skillsState.replaceIndex)
      ? fmt(gemRank.base) + ' ' + metric + (typeof gemRank.spiritAvailable === 'number' ? ' · ' + fmt(gemRank.spiritAvailable, 0) + ' Spirit free' : '')
      : '',
  ].filter(Boolean).join(' · ')
  const groupSelect = !targetGem && editableGroups.length > 1
    ? '<select id="planner-support-group" class="planner-support-group-select" aria-label="Target skill group"' + off(busy) + '>' +
        editableGroups.map(g => {
          const gLabel = g.label || g.name
          return '<option value="' + g.id + '"' + (g.id === group.id ? ' selected' : '') + '>' + e(gLabel) + (g.active ? ' ★' : '') + '</option>'
        }).join('') +
      '</select>'
    : ''
  return '<div class="planner-support-picker" id="planner-support-picker" role="region" aria-label="Support gem picker">' +
    '<header class="planner-picker-head"><div class="planner-picker-title-row"><strong data-no-poe-terms>' + e(title) + '</strong>' +
    groupSelect +
    (context ? '<small>' + e(context) + '</small>' : '') + '</div>' +
    (targetGem ? '<button type="button" class="button pob-btn-compact" data-action="planner-support-cancel-replace"' + off(busy) + '>Cancel swap</button>' : '') +
    '</header>' +
    '<div class="planner-support-tools">' +
    '<input type="search" id="planner-support-search" placeholder="Search supports…" aria-label="Filter supports" value="' + e(skillsState.query) + '">' +
    '<select id="planner-support-metric" aria-label="Rank supports by"' + off(busy) + '>' +
    gemMetrics.map(([id, label]) => '<option value="' + id + '"' + (id === skillsState.metric ? ' selected' : '') + '>' + e(label) + '</option>').join('') + '</select>' +
    '<button type="button" class="planner-picker-buffs' + (skillsState.assumeBuffs ? ' is-active' : '') + '" role="switch" aria-checked="' +
      skillsState.assumeBuffs + '" aria-label="Count skill &amp; support buffs active" data-action="planner-skills-buffs-toggle" data-focus-key="picker-buffs"' + off(busy) + '>' +
      (skillsState.assumeBuffs ? '✦ Buffs active' : '◇ Buffs off') + '</button>' +
    '<div class="planner-picker-filters"><div class="quick-chips" role="group" aria-label="Support type">' + gemFilters.map(([id, label]) =>
      '<button type="button" data-action="planner-support-filter:' + id + '" aria-pressed="' + (skillsState.filter === id) + '">' + label + '</button>').join('') + '</div>' +
    '<div class="quick-chips" role="group" aria-label="Support attribute color">' + supportColorFilters.map(([id, label]) =>
      '<button type="button" data-action="planner-support-color:' + id + '" aria-pressed="' + (skillsState.colorFilter === id) + '">' + label + '</button>').join('') + '</div>' +
    '<div class="quick-chips" role="group" aria-label="Sort supports">' +
    '<button type="button" data-action="planner-support-sort:gain" aria-pressed="' + (skillsState.sort === 'gain') + '">Gain</button>' +
    '<button type="button" data-action="planner-support-sort:name" aria-pressed="' + (skillsState.sort === 'name') + '">A–Z</button></div></div></div>' +
    '<div id="planner-support-rows" data-scroll-key="planner-support-rows">' + supportRows(report, group.id) + '</div>' +
    '</div>'
}

function emptySupportPicker(hasReadOnlyGroups: boolean) {
  return '<div class="planner-support-picker is-empty" id="planner-support-picker" role="region" aria-label="Support gem picker">' +
    '<header class="planner-picker-head"><div><strong data-no-poe-terms>Support gems</strong><small>PoB2 ranked compatible supports</small></div></header>' +
    '<div class="planner-support-empty">' +
      '<p class="muted">' + (hasReadOnlyGroups
        ? 'No editable skill groups yet. Item- and tree-granted skills cannot be socketed directly; add a skill group on the left to rank supports.'
        : 'Add a skill group on the left to browse and socket PoB2-ranked support gems here.') + '</p>' +
    '</div></div>'
}

export function activePickerRows(report: PlannerReport) {
  const ap = skillsState.activePicker
  if (!ap) return ''
  const oldGem = report.gems.find(g => g.group === ap.group && g.index === ap.index)
  const list = activeGems(report.gem_library, ap.query, 80, ap.filter, oldGem?.id)
  if (!list.length) return '<p class="fine">No active skills match this search.</p>'
  if (ap.cursor >= list.length) ap.cursor = 0
  return '<table class="planner-active-table"><thead><tr><th scope="col">Skill</th><th scope="col">Level &amp; Spirit</th>' +
    '<th scope="col" aria-label="Action"></th></tr></thead><tbody>' +
    list.map((gem, idx) => {
      const selected = ap.selectedId === gem.id
      const isCursor = idx === ap.cursor
      const tags = gem.tags
        ?.filter(tag => !/^(?:grants_active_skill|active_skill|support|strength|dexterity|intelligence)$/i.test(tag))
        .slice(0, 3)
        .map(tag => tag.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase()))
        .join(' · ')
      return '<tr class="' + (selected ? 'is-selected ' : '') + (isCursor ? 'is-cursor' : '') + '" data-active-row="' + idx + '"' +
        gemTip({ id: gem.id, level: oldGem?.level, quality: oldGem?.quality }) + '>' +
        '<td><div class="planner-support-cell">' +
        gemVisual(gem.name, false, 'sm', { color: gem.color }) +
        '<div><b>' + e(gem.name) + '</b>' + (tags ? '<small>' + e(tags) + '</small>' : '') + '</div></div></td>' +
        '<td class="planner-active-level"><small>' + (gem.max_level === 1 ? 'Fixed Lv 1' : 'Max Lv ' + (gem.max_level ?? 20)) + '</small>' +
        (gem.spirit_flat ? '<small>' + gem.spirit_flat + ' Spirit</small>' : '') + '</td>' +
        '<td><button type="button" class="button pob-btn-compact planner-active-opt" aria-pressed="' + selected +
        '" aria-label="Preview ' + e(gem.name) + '" data-action="planner-active-candidate:' + e(encodeURIComponent(gem.id)) + '">' +
        (selected ? 'Selected' : 'Preview') + '</button></td></tr>'
    }).join('') + '</tbody></table>'
}

function activePicker(report: PlannerReport, group: PobSkillGroup, busy: boolean) {
  const ap = skillsState.activePicker
  if (!ap || ap.group !== group.id) return ''
  const oldGem = report.gems.find(g => g.group === ap.group && g.index === ap.index)
  if (!oldGem) return ''

  let previewHtml = ''
  if (ap.loading) {
    previewHtml = '<p class="fine" role="status">Checking compatibility and PoB2 stats…</p>'
  } else if (ap.error) {
    previewHtml = '<p class="callout error" role="alert">' + e(ap.error) + '</p>'
  } else if (ap.preview && ap.preview.candidate.id === ap.selectedId) {
    const p = ap.preview
    const metricLabel = gemMetrics.find(row => row[0] === p.metric)?.[1] ?? p.metric
    const pct = percentChange(p.delta_dps, p.base_dps)
    const deltaStr = (pct !== undefined ? signedFmt(pct, 1) + '% (' + signedFmt(p.delta_dps) + ')' : signedFmt(p.delta_dps)) + ' → ' + fmt(p.new_dps)
    const shortHtml = p.shortfalls.length
      ? '<div class="planner-gem-issues mt">' + p.shortfalls.map(s => {
          const text = s.kind === 'spirit'
            ? s.missing + ' more Spirit needed · ' + s.required + ' required, ' + s.available + ' available'
            : s.kind === 'level'
              ? s.missing + ' more Levels needed · Lv ' + s.required + ' required, Lv ' + s.available + ' character'
              : s.missing + ' more ' + s.stat + ' needed · ' + s.required + ' required, ' + s.available + ' available'
          return '<span class="planner-gem-issue is-shortfall">' + e(text) + '</span>'
        }).join('') + '</div>'
      : ''
    const disableHtml = p.candidate.disable_reason
      ? '<p class="planner-gem-issue is-incompatible mt">' + e(p.candidate.disable_reason) + '</p>'
      : ''
    const compatHtml = p.incompatible_supports.length
      ? '<div class="planner-active-compat-warn">' +
          '<strong>Incompatible supports</strong>' +
          '<ul>' + p.incompatible_supports.map(s => '<li><b>' + e(s.name) + '</b> — ' + e(s.reason) + '</li>').join('') + '</ul>' +
        '</div>'
      : p.compatible_supports.length
        ? '<p class="fine">All ' + p.compatible_supports.length + ' linked supports remain compatible.</p>'
        : ''
    const applyActions = p.incompatible_supports.length
      ? '<button type="button" class="button primary pob-btn-compact" data-action="planner-active-commit:remove"' + off(busy) + '>Replace &amp; remove incompatible</button>' +
        '<button type="button" class="button pob-btn-compact" data-action="planner-active-commit:keep"' + off(busy) + '>Replace &amp; keep all</button>'
      : '<button type="button" class="button primary pob-btn-compact" data-action="planner-active-commit:keep"' + off(busy) + '>Replace</button>'

    previewHtml = '<div class="planner-active-preview">' +
      '<div class="planner-active-preview-head">' +
        gemVisual(p.candidate.name, false, 'md', { color: p.candidate.color }) +
        '<div><strong>' + e(p.candidate.name) + '</strong>' +
        '<small>' + e(metricLabel) + ': <b>' + e(deltaStr) + '</b>' +
        (p.assumes_requirements_met ? ' <span class="planner-assumes-tag">Assumes reqs met</span>' : '') + '</small></div>' +
      '</div>' +
      '<div class="planner-active-preview-details">' + disableHtml + shortHtml + compatHtml + '</div>' +
      '<div class="actions controls">' + applyActions + '</div></div>'
  }

  return '<div class="planner-support-picker planner-active-picker" id="planner-active-picker" role="region" aria-label="Replace active skill">' +
    '<header class="planner-picker-head"><div><strong data-no-poe-terms>Replacing ' + e(oldGem.name) + '</strong><small data-no-poe-terms>in ' + e(group.label || group.name) + '</small></div>' +
      '<button type="button" class="planner-icon-btn" data-action="planner-active-replace:0" aria-label="Close active skill picker">' + icon('close', 14) + '</button></header>' +
    '<div class="planner-support-tools">' +
      '<input type="search" id="planner-active-replace-search" placeholder="Search active skills…" aria-label="Search replacement active skills" value="' + e(ap.query) + '">' +
      '<div class="quick-chips" role="group" aria-label="Filter active skills">' + activeGemFilters.map(([id, label]) =>
        '<button type="button" data-action="planner-active-filter:' + id + '" aria-pressed="' + (ap.filter === id) + '">' + label + '</button>').join('') + '</div></div>' +
    '<div id="planner-active-replace-rows" data-scroll-key="planner-active-replace-rows">' + activePickerRows(report) + '</div>' +
    '<div class="planner-active-picker-preview" aria-live="polite">' + previewHtml + '</div></div>'
}

function groupCard(report: PlannerReport, group: PobSkillGroup, busy: boolean, activeSupportGroupId = resolveSupportPickerGroup(report, skillsState.picker)) {
  const gems = report.gems.filter(gem => gem.group === group.id)
  const supportCount = gems.filter(g => g.support && g.enabled).length
  const totalSupports = gems.filter(g => g.support).length
  const pickerOpen = activeSupportGroupId === group.id
  const activePickerOpen = skillsState.activePicker?.group === group.id
  const collapsed = skillsState.collapsed.has(group.id)
  const set = weaponSet(group)
  const groupLabel = group.label || group.name
  const title = group.editable
    ? '<input class="planner-group-label" data-group="' + group.id + '" value="' + e(group.label ?? '') + '" placeholder="' + e(group.name) + '" aria-label="Group name for ' + e(groupLabel) + '"' + off(busy) + '>'
    : '<h3>' + e(group.name) + '</h3>'

  const groupAssumesReqs = group.enabled && gems.some(g => gemRequirementIssues(g, group, report).some(i => i.assumesReqsMet))
  const fullDpsTotal = report.stats.FullDPS
  const dpsShare = group.full_dps && group.dps && Number.isFinite(fullDpsTotal) && fullDpsTotal > 0
    ? Math.round((group.dps / fullDpsTotal) * 100)
    : undefined
  const dpsBadge = group.dps && group.dps > 0
    ? '<span class="pill is-accent" title="Calculated PoB2 skill DPS">' + e(fmt(group.dps)) + ' DPS' +
      (dpsShare !== undefined ? ' (' + dpsShare + '%)' : '') + '</span>'
    : ''
  const badges = [
    group.active ? '<span class="pill is-accent">' + icon('bolt', 12) + 'Main skill</span>' : '',
    dpsBadge,
    totalSupports ? '<span class="pill is-muted">' + supportCount + '/' + totalSupports + ' supports</span>' : '',
    group.source ? '<span class="pill is-muted">From ' + e(group.source) + '</span>' : '',
    group.slot_enabled === false && group.enabled ? '<span class="pill is-danger">Inactive weapon set</span>' : '',
    groupAssumesReqs ? '<span class="pill is-warn" title="PoB2 calculates DPS as if unmet attribute, level, or Spirit requirements were satisfied">Assumes requirements met</span>' : '',
  ].filter(Boolean).join('')

  const granted = !gems.length && group.skills?.length
    ? '<p class="fine">Granted skills: ' + group.skills.map(e).join(', ') + '</p>' : ''

  const readonlyBanner = !group.editable
    ? '<div class="planner-readonly-source">' +
        '<span>Granted by <b>' + e(group.source || 'equipped item or passive') + '</b> — you can toggle Active, Full DPS, or Weapon Set here; change the source ' +
        (group.source_slot ? 'gear slot' : 'item or passive') + ' to alter the skill.</span>' +
        (group.source_slot
          ? '<button type="button" class="button pob-btn-compact" data-action="planner-jump-source-slot:' + encodeURIComponent(group.source_slot) + '">' + icon('sword', 13) + 'Inspect ' + e(group.source_slot.replace(/ (?:Swap|Set 3)$/, '')) + '</button>'
          : '') +
      '</div>'
    : ''

  const addingOpen = pickerOpen && !skillsState.replaceIndex
  const unmaxedGems = group.editable ? gems.filter(g => isGemMaxable(g) && !isGemMaxed(g)) : []
  const anyUnmaxed = unmaxedGems.length > 0
  const anyUnmaxedLevel = unmaxedGems.some(g => gemSupportsLevel(g) && (g.level ?? 1) < gemMaxTargetLevel(g))
  const anyUnmaxedQual = unmaxedGems.some(g => gemSupportsQuality(g) && (g.quality ?? 0) < 20)
  const groupMaxLabel = anyUnmaxedLevel && anyUnmaxedQual
    ? 'Set active gems 20/20'
    : anyUnmaxedLevel
      ? 'Set active gems to max level'
      : 'Set active gems 20% Q'
  const body = collapsed
    ? '<p class="fine planner-group-collapsed-summary">' +
        (gems.length
          ? e(gems.map(formatGemCollapsedSummary).join(' · '))
          : e(group.skills?.join(', ') || 'No gems')) +
      '</p>'
    : readonlyBanner +
      (gems.length ? '<ol class="planner-gems">' + gems.map(gem => gemRow(gem, group, gems.length, groupLabel, report, busy)).join('') + '</ol>' : granted || '<p class="fine">No gems in this group.</p>') +
      (group.editable
        ? '<div class="planner-group-foot">' +
            '<button type="button" class="button pob-btn-compact planner-support-toggle' + (addingOpen ? ' is-selected-target' : '') + '" data-action="planner-support-open:' + group.id + '" data-focus-key="add-support:' + group.id + '" aria-pressed="' +
              addingOpen + '"' + off(busy && !pickerOpen) + '>' + icon('plus', 13) +
              (addingOpen ? 'Viewing supports' : 'Select for supports') + '</button>' +
            (anyUnmaxed
              ? '<button type="button" class="button pob-btn-compact" data-action="planner-group-max:' + group.id + '" title="Maximize eligible active skill levels and/or quality in this group"' + off(busy) + '>' + groupMaxLabel + '</button>'
              : '') +
          '</div>'
        : '')

  return '<section class="planner-group' + (group.active ? ' is-main' : '') + (!group.enabled ? ' is-off' : '') +
    (collapsed ? ' is-collapsed' : '') + (pickerOpen || activePickerOpen ? ' is-picker-target' : '') + '" data-group="' + group.id + '">' +
    '<header class="planner-group-head">' +
      '<div class="planner-group-title">' +
        '<button type="button" class="planner-icon-btn planner-group-chevron" data-action="planner-group-collapse:' + group.id + '" aria-expanded="' + (!collapsed) + '" aria-label="' + (collapsed ? 'Expand ' : 'Collapse ') + e(groupLabel) + '" title="' + (collapsed ? 'Expand group' : 'Collapse group') + '">' +
          '<span aria-hidden="true">' + (collapsed ? '▸' : '▾') + '</span></button>' +
        title +
        (badges ? '<div class="pill-row">' + badges + '</div>' : '') +
      '</div>' +
      '<div class="planner-group-actions">' +
        (!group.active ? '<button type="button" class="button pob-btn-compact" data-action="planner-skill-main:' + group.id + '" aria-label="Set ' + e(groupLabel) + ' as main skill"' + off(busy) + '>' + icon('bolt', 13) + 'Set main</button>' : '') +
        (set || group.editable ? setSelect(group, busy, (report.weapon_set_count ?? 2) >= 3 || report.weapon_set === 3 || set === 3) : '') +
        '<button type="button" class="button pob-btn-compact planner-toggle-pill' + (group.full_dps ? ' is-on' : '') + '" data-action="planner-group-dps:' + group.id + '" aria-pressed="' + group.full_dps + '" aria-label="Include ' + e(groupLabel) + ' in Full DPS"' + off(busy) +
        ' title="Include this skill group in Full DPS"><span aria-hidden="true">' + (group.full_dps ? '★ ' : '☆ ') + '</span>Full DPS</button>' +
        '<button type="button" class="button pob-btn-compact planner-toggle-pill' + (group.enabled ? ' is-active-pill' : '') + '" data-action="planner-group-enable:' + group.id + '" aria-pressed="' + group.enabled + '" aria-label="' + (group.enabled ? 'Disable ' : 'Enable ') + e(groupLabel) + '"' + off(busy) +
        ' title="Enable or disable this entire skill group">' + (group.enabled ? 'Active' : 'Disabled') + '</button>' +
        (report.skill_groups.length > 1
          ? '<span class="planner-group-order">' +
              '<button type="button" class="planner-icon-btn" data-action="planner-group-move:' + group.id + ':-1" aria-label="Move group ' + e(groupLabel) + ' up" title="Move group up"' + off(busy || group.id === 1) + '><span aria-hidden="true">▲</span></button>' +
              '<button type="button" class="planner-icon-btn" data-action="planner-group-move:' + group.id + ':1" aria-label="Move group ' + e(groupLabel) + ' down" title="Move group down"' + off(busy || group.id === report.skill_groups.length) + '><span aria-hidden="true">▼</span></button>' +
            '</span>'
          : '') +
        (group.editable ? '<button type="button" class="planner-icon-btn" data-action="planner-group-duplicate:' + group.id + '" aria-label="Duplicate group ' + e(groupLabel) + '" title="Duplicate skill group"' + off(busy) + '>' + icon('copy', 13) + '</button>' : '') +
        (group.editable ? '<button type="button" class="planner-icon-btn" data-action="planner-group-remove:' + group.id + '" aria-label="Remove group ' + e(groupLabel) + '"' + off(busy) + ' title="Remove skill group">' + icon('close', 14) + '</button>' : '') +
      '</div>' +
    '</header>' +
    body +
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
  const optionsHtml = activeOptions(report)
  const chosen = report.gem_library.find(g => g.id === skillsState.activeGem && !g.support)
  const canLevel = (chosen?.max_level ?? 20) > 1
  return '<form class="planner-new-group is-drawer" id="planner-active-form">' +
    '<div id="planner-new-group-head" class="planner-new-group-head"><strong>Add a new skill group</strong>' +
      (canLevel
        ? '<div class="quick-chips" role="group" aria-label="Starting gem level presets">' +
            ([1, 10, 20] as const).map(lvl =>
              '<button type="button" class="' + (skillsState.activeLevel === lvl ? 'active' : '') + '" data-action="planner-skills-active-level:' + lvl + '">Lv ' + lvl + '</button>',
            ).join('') +
          '</div>'
        : '<span class="fine">Fixed level (Lv 1)</span>') +
    '</div>' +
    '<div class="planner-new-group-fields">' +
      '<div><label class="field" for="planner-active-search">Search active skills</label>' +
      '<input type="search" id="planner-active-search" placeholder="e.g. Lightning Arrow, Arc, Herald…" value="' + e(skillsState.activeQuery) + '"></div>' +
      '<div><label class="field" for="planner-active-gem">Skill gem</label><select id="planner-active-gem" name="gem"' + off(busy) + '>' + optionsHtml + '</select></div>' +
      '<div id="planner-active-level-wrap">' + (canLevel
        ? '<label class="field" for="planner-active-level">Level</label><input id="planner-active-level" name="level" type="number" min="1" max="40" value="' +
          skillsState.activeLevel + '"' + off(busy) + '>'
        : '<input type="hidden" id="planner-active-level" name="level" value="1">') + '</div>' +
      '<button type="submit" class="button primary"' + off(busy) + '>' + icon('plus', 14) + 'Add skill</button>' +
    '</div>' +
  '</form>'
}

/** Helper to render only the dynamic group list + jump/filter results on Skills. */
export function skillsResultsHtml(report: PlannerReport, busy: boolean) {
  const allGroups = report.skill_groups
  const activeSupportGroupId = resolveSupportPickerGroup(report, skillsState.picker)
  const shown = filterSkillGroups(allGroups, report.gems, skillsState.groupFilter, skillsState.groupQuery)
  if (!shown.length) {
    return allGroups.length
      ? '<div class="empty"><p class="muted">No skill groups match this filter. Clear the search or switch back to All.</p>' +
          '<button type="button" class="button pob-btn-compact mt" data-action="planner-skills-clear-filter">Clear filters</button></div>'
      : '<p class="muted">No skill groups yet. Pick a skill gem above to start calculating damage.</p>'
  }
  return shown.map(group => groupCard(report, group, busy, activeSupportGroupId)).join('')
}

/** Exports head/level controls when chosen active gem changes in New Skill Group drawer. */
export function newGroupHeadHtml(report: PlannerReport, busy: boolean) {
  const chosen = report.gem_library.find(g => g.id === skillsState.activeGem && !g.support)
  const canLevel = (chosen?.max_level ?? 20) > 1
  return {
    head: '<strong>Add a new skill group</strong>' +
      (canLevel
        ? '<div class="quick-chips" role="group" aria-label="Starting gem level presets">' +
            ([1, 10, 20] as const).map(lvl =>
              '<button type="button" class="' + (skillsState.activeLevel === lvl ? 'active' : '') + '" data-action="planner-skills-active-level:' + lvl + '">Lv ' + lvl + '</button>',
            ).join('') +
          '</div>'
        : '<span class="fine">Fixed level (Lv 1)</span>'),
    levelWrap: canLevel
      ? '<label class="field" for="planner-active-level">Level</label><input id="planner-active-level" name="level" type="number" min="1" max="40" value="' +
        skillsState.activeLevel + '"' + off(busy) + '>'
      : '<input type="hidden" id="planner-active-level" name="level" value="1">',
  }
}

/** Planner Skills tab: main skill & Spirit bar, group filters, live socket groups, and always-open ranked support panel. */
export function plannerSkillsTab(report: PlannerReport, busy: boolean) {
  const buffs = collectEquippedBuffKeys(report)
  if (buffs.total && !skillsState.buffManual && skillsState.lastSyncedBuffReport !== report) {
    skillsState.lastSyncedBuffReport = report
    skillsState.assumeBuffs = buffs.active === buffs.total
  }
  const allGroups = report.skill_groups
  const showAddDrawer = skillsState.addOpen || !allGroups.length
  const activeSupportGroupId = resolveSupportPickerGroup(report, skillsState.picker)
  const targetId = skillsState.activePicker?.group ?? activeSupportGroupId
  const pickerGroup = allGroups.find(group => group.id === targetId)
  const picker = pickerGroup
    ? (skillsState.activePicker ? activePicker(report, pickerGroup, busy) : supportPicker(report, pickerGroup, busy))
    : emptySupportPicker(allGroups.length > 0)
  return '<div class="planner-skills">' +
    topCommandBar(report, busy) +
    (showAddDrawer ? newGroupForm(report, busy) : '') +
    groupFilterBar(report) +
    '<div class="planner-skills-body has-side">' +
      '<div class="planner-skills-main" data-scroll-key="planner-skills-main"><div id="planner-skills-groups">' + skillsResultsHtml(report, busy) + '</div></div>' +
      '<aside class="planner-skills-side" id="planner-skills-side" data-scroll-key="planner-skills-side" aria-label="Support gem panel">' + picker + '</aside>' +
    '</div>' +
  '</div>'
}

/** Ranks supports for the open picker when its ranking is stale. Uses a monotonic serial so stale answers are dropped. */
export async function rankSupports(id: string, report: PlannerReport, getLiveBuildId: () => string = () => id) {
  const group = skillsState.picker
  const replaceIndex = skillsState.picker === group ? skillsState.replaceIndex || 0 : 0
  const metric = skillsState.metric
  const assumeBuffs = skillsState.assumeBuffs
  const reqKey = rankRequestKey(report, group, metric, replaceIndex)
  if (!group || rankFresh(report, group, metric, replaceIndex) || gemRank.failedKey === reqKey) return false
  const serial = ++skillsState.rankSerial
  try {
    const result = await plannerApi.gemPower(id, group, metric, replaceIndex || undefined, assumeBuffs)
    return applyGemPowerResult(serial, id, getLiveBuildId(), report, group, metric, replaceIndex, assumeBuffs, result)
  } catch (error) {
    if (serial === skillsState.rankSerial && getLiveBuildId() === id && skillsState.picker === group && skillsState.replaceIndex === replaceIndex &&
      skillsState.metric === metric && skillsState.assumeBuffs === assumeBuffs) {
      gemRank.failedKey = reqKey
      gemRank.failed = report
      throw error
    }
    return false
  }
}
