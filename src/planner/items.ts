import { e, icon } from '../ui'
import type { CraftResult, ItemInfo, PlannerItem, PlannerReport } from './api'
import {
  anointMatches, craftState, dollSlots, findTier, fitsSlot, itemsCache, itemsState, rarityTone, seriesChoices,
  stashRows, tierLabel, uniqueMatches, type StashFilter, type StashSort,
} from './items-model'
import { fmt, signedFmt } from './settings'

const off = (busy: boolean) => busy ? ' disabled' : ''
const slotArea = (slot: string) => slot.toLowerCase().replace(/ swap$/, '').replace(/[^a-z0-9]+/g, '')

function itemById(report: PlannerReport, id: number | undefined) {
  return id ? report.items.find(item => item.id === id) : undefined
}

function toolbar(report: PlannerReport, busy: boolean) {
  const sets = report.sets.gear
  const gearSet = sets.choices.length > 1
    ? '<label class="planner-items-set"><span>Gear set</span><select id="planner-gearset"' + off(busy) + '>' +
      sets.choices.map(row => '<option value="' + row.id + '"' + (row.id === sets.active ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></label>' : ''
  const weapon = '<div class="quick-chips" role="group" aria-label="Weapon set">' + ([1, 2] as const).map(set =>
    '<button type="button" data-action="planner-weapon-set:' + set + '" aria-pressed="' + (report.weapon_set === set) + '"' + off(busy) + '>Weapon set ' +
    (set === 1 ? 'I' : 'II') + '</button>').join('') + '</div>'
  const view = '<div class="quick-chips" role="group" aria-label="Equipment view">' +
    '<button type="button" data-action="planner-items-view:doll" aria-pressed="' + (itemsState.view === 'doll') + '">Paper doll</button>' +
    '<button type="button" data-action="planner-items-view:list" aria-pressed="' + (itemsState.view === 'list') + '">List</button></div>'
  const add = '<div class="planner-items-add">' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:paste"' + off(busy) + '>' + icon('copy', 13) + 'Paste item</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-items-panel:craft"' + off(busy) + '>' + icon('plus', 13) + 'Craft item</button>' +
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

function slotCard(report: PlannerReport, slot: string, label: string, busy: boolean) {
  const entry = report.item_slots.find(row => row.name === slot)
  const item = itemById(report, entry?.item)
  const picked = item && item.id === itemsState.selected
  const action = item ? 'planner-item-select:' + item.id : 'planner-item-slot:' + encodeURIComponent(slot)
  return '<div class="planner-slot rarity-' + (item ? rarityTone(item.rarity) : 'empty') + (picked ? ' is-picked' : '') + '" style="grid-area:' + slotArea(slot) + '">' +
    '<button type="button" class="planner-slot-main" data-action="' + action + '" aria-label="' + e(label + ': ' + (item ? item.name : 'empty')) + '">' +
    '<small>' + e(label) + '</small><b>' + e(item ? item.name : 'Empty') + '</b>' + (item && item.base !== item.name ? '<span>' + e(item.base) + '</span>' : '') +
    '</button>' + toggleBox(report, slot, busy) + '</div>'
}

function equipped(report: PlannerReport, busy: boolean) {
  const slots = report.item_slots.filter(row => !/^Jewel /.test(row.name))
  const doll = slots.filter(row => dollSlots.includes(row.name.replace(/ Swap$/, '')))
  const rest = slots.filter(row => !doll.includes(row))
  const swap = report.weapon_set === 2 ? ' (II)' : ''
  const label = (name: string) => name.replace(/ Swap$/, '') + (/^Weapon/.test(name) ? swap : '')
  const dollHtml = itemsState.view === 'doll'
    ? '<div class="planner-doll">' + doll.map(row => slotCard(report, row.name, label(row.name), busy)).join('') + '</div>'
    : '<div class="planner-slot-list">' + doll.map(row => slotCard(report, row.name, label(row.name), busy)).join('') + '</div>'
  const extras = rest.length ? '<div class="planner-slot-list is-compact">' + rest.map(row => slotCard(report, row.name, label(row.name), busy)).join('') + '</div>' : ''
  const sockets = report.jewels.length
    ? '<h3 class="planner-items-head">Jewel sockets <small>' + report.jewels.filter(row => row.item).length + '/' + report.jewels.length + '</small></h3>' +
      '<div class="planner-slot-list is-compact">' + report.jewels.map(row => slotCard(report, row.slot, 'Socket ' + row.node, busy)).join('') + '</div>'
    : '<p class="fine">Allocate jewel sockets on the passive tree to equip jewels.</p>'
  return dollHtml + extras + sockets
}

function stash(report: PlannerReport) {
  const rows = stashRows(report.items, itemsState.stash, itemsState.sort, itemsState.query)
  const filters: [StashFilter, string][] = [['all', 'All'], ['equipped', 'This gear set'], ['unused', 'Unused']]
  const sorts: [StashSort, string][] = [['slot', 'Slot'], ['name', 'Name'], ['rarity', 'Rarity'], ['type', 'Type']]
  return '<section class="planner-stash"><h3 class="planner-items-head">Items in this build <small>' + report.items.length + '</small></h3>' +
    '<div class="planner-stash-tools"><input type="search" id="planner-stash-search" placeholder="Filter items" aria-label="Filter items" value="' + e(itemsState.query) + '">' +
    '<div class="quick-chips" role="group" aria-label="Show items">' + filters.map(([id, label]) =>
      '<button type="button" data-action="planner-stash-filter:' + id + '" aria-pressed="' + (itemsState.stash === id) + '">' + label + '</button>').join('') + '</div>' +
    '<select id="planner-stash-sort" aria-label="Sort items">' + sorts.map(([id, label]) =>
      '<option value="' + id + '"' + (itemsState.sort === id ? ' selected' : '') + '>Sort: ' + label + '</option>').join('') + '</select></div>' +
    '<div id="planner-stash-rows">' + stashList(report, rows) + '</div></section>'
}

export function stashList(report: PlannerReport, rows = stashRows(report.items, itemsState.stash, itemsState.sort, itemsState.query)) {
  if (!rows.length) return '<p class="fine">' + (report.items.length ? 'No items match.' : 'No items yet. Paste, craft or pick a unique to add one.') + '</p>'
  return '<ul class="planner-stash-list">' + rows.map(item =>
    '<li><button type="button" class="planner-stash-item rarity-' + rarityTone(item.rarity) + (item.id === itemsState.selected ? ' is-picked' : '') +
    '" data-action="planner-item-select:' + item.id + '"><b>' + e(item.name) + '</b><span>' + e(item.base) + '</span>' +
    '<small>' + (item.slots.length ? e(item.slots.join(', ')) : item.other_sets ? 'Other gear set' + (item.other_sets > 1 ? 's' : '') : 'Unused') + '</small></button></li>').join('') + '</ul>'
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
  if (!info) return '<pre class="planner-item-raw">' + e(item.text) + '</pre>'
  if (!info.lines.length) return '<p class="fine">No modifiers.</p>'
  let last = ''
  return '<ul class="planner-item-lines">' + info.lines.map(line => {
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

const swapKeys: [string, string, number][] = [
  ['FullDPS', 'Full DPS', 1], ['CombinedDPS', 'Combined DPS', 1], ['Life', 'Life', 0], ['EnergyShield', 'Energy Shield', 0], ['Mana', 'Mana', 0],
  ['Spirit', 'Spirit', 0], ['TotalEHP', 'EHP', 0], ['Armour', 'Armour', 0], ['Evasion', 'Evasion', 0], ['FireResist', 'Fire res', 0],
  ['ColdResist', 'Cold res', 0], ['LightningResist', 'Lightning res', 0], ['ChaosResist', 'Chaos res', 0], ['Str', 'Strength', 0],
  ['Dex', 'Dexterity', 0], ['Int', 'Intelligence', 0], ['EffectiveMovementSpeedMod', 'Movement speed', 2],
]

export function swapSummary(report: PlannerReport) {
  const swap = itemsCache.swap
  if (!swap || swap.report !== report || swap.id !== itemsState.selected) return ''
  if (swap.failed) return '<p class="planner-swap-note is-down" role="status">' + e(swap.failed) + '</p>'
  const preview = swap.preview
  if (!preview) return '<p class="fine" role="status">Comparing with PoB2…</p>'
  const after = preview.stats ?? {}
  const before = preview.comparison_base ?? report.stats
  const rows = swapKeys.flatMap(([key, label, digits]) => {
    const a = before[key]
    const b = after[key]
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b - a) < (digits ? 0.005 : 0.5)) return []
    const delta = b - a
    return ['<li class="' + (delta > 0 ? 'is-up' : 'is-down') + '"><span>' + label + '</span><b>' + signedFmt(delta, digits) + '</b><small>' + fmt(b, digits) + '</small></li>']
  })
  const short = Object.entries(preview.pre_equip_shortfalls ?? {}).map(([attribute, value]) =>
    '<span class="pill is-danger">Needs +' + fmt(Number(value), 0) + ' ' + e(attribute) + ' before equipping</span>').join('')
  return '<div class="planner-swap" role="status"><h4>If equipped in ' + e(swap.slot) + '</h4>' + (short ? '<div class="pill-row">' + short + '</div>' : '') +
    (rows.length ? '<ul class="planner-swap-rows">' + rows.join('') + '</ul>' : '<p class="fine">No change to the headline stats.</p>') +
    (preview.unsupported?.length ? '<p class="fine">PoB2 does not calculate: ' + preview.unsupported.map(e).join('; ') + '</p>' : '') + '</div>'
}

function anointBox(report: PlannerReport, item: PlannerItem, info: ItemInfo | undefined, busy: boolean) {
  if (!item.anointable) return ''
  const list = itemsCache.anoints
  const matches = list ? anointMatches(list, itemsState.anointQuery) : []
  const current = info?.anointed.length ? '<p>Anointed: <b>' + info.anointed.map(e).join(', ') + '</b> ' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-anoint:0"' + off(busy) + '>Remove anoint</button></p>' : ''
  return '<details class="planner-anoint"' + (itemsState.anointQuery ? ' open' : '') + '><summary>' + icon('sparkle', 13) + 'Anoint a notable</summary>' + current +
    '<input type="search" id="planner-anoint-search" placeholder="Search notables or stats" aria-label="Search anointable notables" value="' + e(itemsState.anointQuery) + '">' +
    '<div id="planner-anoint-rows">' + anointRows(matches, list !== undefined, busy) + '</div></details>'
}

export function anointRows(matches: ReturnType<typeof anointMatches>, loaded: boolean, busy: boolean) {
  if (!loaded) return '<p class="fine">Loading notables…</p>'
  if (!itemsState.anointQuery.trim()) return '<p class="fine">Type to find a notable. Anoints use PoB2’s passive tree for this build.</p>'
  if (!matches.length) return '<p class="fine">No anointable notable matches.</p>'
  return '<ul class="planner-anoint-list">' + matches.map(row => '<li><button type="button" data-action="planner-anoint:' + row.id + '"' + off(busy) + '><b>' +
    e(row.name) + '</b><small>' + e(row.lines.join(' · ')) + '</small><span class="fine">' + e(row.recipe.join(' + ')) + '</span></button></li>').join('') + '</ul>'
}

function inspector(report: PlannerReport, busy: boolean) {
  const item = itemById(report, itemsState.selected)
  if (!item) {
    return '<div class="planner-items-empty"><p class="muted">Choose an equipped slot or an item to inspect it.</p>' +
      '<p class="fine">Empty slots open the paste box for that slot. Tier tags (P1 is a prefix of the best tier) are inferred from PoB2’s mod data.</p></div>'
  }
  const cached = itemsCache.info
  const info = cached && cached.report === report && cached.id === item.id ? cached.info : undefined
  const pills = [
    '<span class="pill is-muted">' + e(item.rarity.toLowerCase()) + '</span>',
    item.corrupted ? '<span class="pill is-danger">Corrupted</span>' : '',
    item.crafted ? '<span class="pill is-muted">Crafted in PoB2</span>' : '',
    ...item.slots.map(slot => '<span class="pill is-accent">' + e(slot) + '</span>'),
    item.other_sets ? '<span class="pill is-muted">In ' + item.other_sets + ' other gear set' + (item.other_sets > 1 ? 's' : '') + '</span>' : '',
    info?.level ? '<span class="pill is-muted">Item level ' + info.level + '</span>' : '',
    item.radius ? '<span class="pill is-muted">Radius ' + e(item.radius.label ?? fmt(item.radius.outer, 0)) + '</span>' : '',
  ].filter(Boolean).join('')
  const requirement = info && (info.requirement.level || info.requirement.str || info.requirement.dex || info.requirement.int)
    ? '<p class="fine">Requires ' + [info.requirement.level ? 'level ' + info.requirement.level : '', info.requirement.str ? fmt(info.requirement.str, 0) + ' Str' : '',
      info.requirement.dex ? fmt(info.requirement.dex, 0) + ' Dex' : '', info.requirement.int ? fmt(info.requirement.int, 0) + ' Int' : ''].filter(Boolean).join(', ') + '</p>' : ''
  const unequip = item.slots.map(slot => '<button type="button" class="button pob-btn-compact" data-action="planner-item-unequip:' + encodeURIComponent(slot) + '"' + off(busy) + '>' +
    icon('close', 13) + 'Unequip ' + e(slot) + '</button>').join('')
  return '<article class="planner-inspector rarity-' + rarityTone(item.rarity) + '">' +
    '<header><h3>' + e(item.name) + '</h3>' + (item.base !== item.name ? '<p class="planner-item-base">' + e(item.base) + '</p>' : '') +
    '<div class="pill-row">' + pills + '</div></header>' +
    (cached?.failed && cached.id === item.id && cached.report === report ? '<p class="fine">PoB2 could not read tier details for this item.</p>' : '') +
    itemLines(info, item) + requirement +
    '<div class="planner-equip-row"><select id="planner-item-slot" aria-label="Slot for ' + e(item.name) + '"' + off(busy) + '>' + slotOptions(report, item, itemsState.slot) + '</select>' +
    '<button type="button" class="button primary pob-btn-compact" data-action="planner-item-equip"' + off(busy) + '>' + icon('check', 13) + 'Equip</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-compare"' + off(busy) + '>' + icon('pulse', 13) + 'Compare</button></div>' +
    swapSummary(report) +
    '<div class="planner-item-actions">' + unequip +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-edit"' + off(busy) + '>' + icon('edit', 13) + 'Edit text</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-copy">' + icon('copy', 13) + 'Copy</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-trade">' + icon('market', 13) + 'Price check</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-wiki">' + icon('book', 13) + 'PoE2DB</button>' +
    '<button type="button" class="button pob-btn-compact" data-action="planner-item-delete"' + off(busy) + '>' + icon('trash', 13) + 'Delete</button></div>' +
    anointBox(report, item, info, busy) + '</article>'
}

function pastePanel(report: PlannerReport, busy: boolean) {
  const editing = itemById(report, itemsState.editing)
  return '<form class="planner-paste" id="planner-paste-form"><h3>' + (editing ? 'Edit ' + e(editing.name) : 'Paste an item') + '</h3>' +
    '<label class="field" for="planner-paste-text">' + (editing ? 'PoB2 item text' : 'Item copied in PoE2 (Ctrl+C) or PoB2 item text') + '</label>' +
    '<textarea id="planner-paste-text" name="text" rows="12" maxlength="20000" spellcheck="false" required>' + e(itemsState.paste) + '</textarea>' +
    (editing ? '' : '<label class="field" for="planner-paste-slot">Put it in</label><select id="planner-paste-slot" name="slot"' + off(busy) + '>' +
      slotOptions(report, undefined, itemsState.pasteSlot, 'Stash only') + '</select>') +
    '<div class="actions controls"><button type="submit" class="button primary"' + off(busy) + '>' + icon('check', 14) + (editing ? 'Save item' : 'Add item') + '</button>' +
    '<button type="button" class="button" data-action="planner-items-panel:inspect">Cancel</button></div>' +
    '<p class="fine">PoB2 reads the text exactly as pasted. Lines it cannot calculate are marked in the inspector.</p></form>'
}

export function uniqueRows(busy: boolean) {
  const list = itemsCache.uniques
  if (!list) return '<p class="fine">Loading PoB2’s unique list…</p>'
  const rows = uniqueMatches(list, itemsState.uniqueQuery)
  if (!rows.length) return '<p class="fine">No unique matches.</p>'
  return '<ul class="planner-unique-list">' + rows.map(row => '<li><button type="button" class="rarity-unique' +
    (itemsCache.unique?.id === row.id ? ' is-picked' : '') + '" data-action="planner-unique-pick:' + encodeURIComponent(row.id) + '"' + off(busy) + '><b>' + e(row.name) + '</b>' +
    '<span>' + e(row.base) + '</span><small>' + e(row.type) + (row.level ? ' · level ' + row.level : '') + (row.league ? ' · ' + e(row.league) : '') + '</small></button></li>').join('') + '</ul>'
}

function uniquePanel(report: PlannerReport, busy: boolean) {
  const chosen = itemsCache.unique
  return '<div class="planner-uniques"><h3>Uniques</h3>' +
    '<input type="search" id="planner-unique-search" placeholder="Search by name, base or type" aria-label="Search uniques" value="' + e(itemsState.uniqueQuery) + '">' +
    '<div id="planner-unique-rows">' + uniqueRows(busy) + '</div>' +
    (chosen ? '<div class="planner-unique-chosen"><pre class="planner-item-raw">' + e(chosen.text) + '</pre>' +
      '<div class="planner-equip-row"><select id="planner-unique-slot" aria-label="Slot for ' + e(chosen.name) + '"' + off(busy) + '>' +
      slotOptions(report, undefined, itemsState.pasteSlot, 'Stash only') + '</select>' +
      '<button type="button" class="button primary pob-btn-compact" data-action="planner-unique-add"' + off(busy) + '>' + icon('plus', 13) + 'Add to build</button></div>' +
      '<p class="fine">Rolls start at PoB2’s default. Edit the text afterwards to set exact values or a variant.</p></div>' : '') + '</div>'
}

function affixRow(result: CraftResult, kind: 'prefixes' | 'suffixes', index: number, busy: boolean) {
  const spec = craftState.spec
  const affix = spec[kind][index] ?? { id: '', range: 0.5 }
  const found = findTier(result, affix.id)
  const choices = seriesChoices(result, kind, index, spec)
  const seriesIndex = found ? choices.indexOf(found.series) : -1
  const label = (kind === 'prefixes' ? 'Prefix ' : 'Suffix ') + (index + 1)
  const series = '<select class="planner-craft-series" data-kind="' + kind + '" data-index="' + index + '" aria-label="' + label + '"' + off(busy) + '>' +
    '<option value="">' + label + ': none</option>' + choices.map((row, at) =>
      '<option value="' + at + '"' + (at === seriesIndex ? ' selected' : '') + '>' + e(row.label) + '</option>').join('') + '</select>'
  const tiers = found ? '<select class="planner-craft-tier" data-kind="' + kind + '" data-index="' + index + '" aria-label="' + label + ' tier"' + off(busy) + '>' +
    found.series.tiers.map(tier => '<option value="' + e(tier.id) + '"' + (tier.id === affix.id ? ' selected' : '') + '>T' + tier.tier + ' · ' + e(tier.affix) +
      ' · ilvl ' + tier.level + (tier.level > spec.ilvl ? ' (above item level)' : '') + ' · ' + e(tier.text) + '</option>').join('') + '</select>' : ''
  const range = found && /\(-?[\d.]+--?[\d.]+\)/.test(found.text)
    ? '<label class="planner-craft-roll"><span>Roll</span><input type="range" class="planner-craft-range" data-kind="' + kind + '" data-index="' + index +
      '" min="0" max="1" step="0.01" value="' + affix.range + '" aria-label="' + label + ' roll"' + off(busy) + '><small>' + Math.round(affix.range * 100) + '%</small></label>' : ''
  return '<div class="planner-craft-affix">' + series + tiers + range + '</div>'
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
    (spec.rarity === 'RARE' ? field('planner-craft-name', 'Name', '<input id="planner-craft-name" maxlength="60" value="' + e(spec.name) + '"' + off(busy) + '>') : '') +
    field('planner-craft-ilvl', 'Item level', '<input id="planner-craft-ilvl" type="number" min="1" max="100" value="' + spec.ilvl + '"' + off(busy) + '>') +
    (result?.quality !== false ? field('planner-craft-quality', 'Quality', '<input id="planner-craft-quality" type="number" min="0" max="30" value="' + spec.quality + '"' + off(busy) + '>') : '') +
    field('planner-craft-catalyst', 'Catalyst', '<select id="planner-craft-catalyst"' + off(busy) + '><option value="0">None</option>' + bases.catalysts.map(row =>
      '<option value="' + row.id + '"' + (row.id === spec.catalyst ? ' selected' : '') + '>' + e(row.name) + ' · ' + e(row.affects) + '</option>').join('') + '</select>') +
    (spec.catalyst ? field('planner-craft-catq', 'Catalyst quality', '<input id="planner-craft-catq" type="number" min="0" max="20" value="' + spec.catalyst_quality + '"' + off(busy) + '>') : '') +
    (result?.corruptible !== false ? '<label class="planner-craft-check"><input type="checkbox" id="planner-craft-corrupted"' + (spec.corrupted ? ' checked' : '') + off(busy) + '> Corrupted</label>' : '') +
    '</div>'
  const affixes = result && result.crafted
    ? '<div class="planner-craft-affixes"><h4>Prefixes <small>' + result.limits.prefix + '</small></h4>' +
      Array.from({ length: result.limits.prefix }, (_, index) => affixRow(result, 'prefixes', index, busy)).join('') +
      '<h4>Suffixes <small>' + result.limits.suffix + '</small></h4>' +
      Array.from({ length: result.limits.suffix }, (_, index) => affixRow(result, 'suffixes', index, busy)).join('') + '</div>'
    : result ? '<p class="fine">Normal items have no prefixes or suffixes. Choose Magic or Rare to add affixes.</p>' : ''
  const preview = result
    ? '<div class="planner-craft-preview"><h4 class="rarity-' + rarityTone(result.rarity) + '">' + e(result.name) + '</h4>' +
      '<ul class="planner-item-lines">' + result.lines.map(line => '<li class="is-' + line.kind + (line.unsupported ? ' is-unsupported' : '') + '"><span>' + e(line.text) + '</span></li>').join('') + '</ul>' +
      (result.requirement.level ? '<p class="fine">Requires level ' + result.requirement.level + '</p>' : '') + '</div>'
    : craftState.error ? '<p class="planner-swap-note is-down">' + e(craftState.error) + '</p>' : '<p class="fine">Crafting with PoB2…</p>'
  return '<div class="planner-craft"><h3>Craft an item</h3>' + head + affixes + preview +
    '<div class="planner-equip-row"><select id="planner-craft-slot" aria-label="Slot for the crafted item"' + off(busy) + '>' +
    slotOptions(report, undefined, itemsState.pasteSlot, 'Stash only') + '</select>' +
    '<button type="button" class="button primary pob-btn-compact" data-action="planner-craft-add"' + off(busy || !result) + '>' + icon('plus', 13) + 'Add to build</button></div>' +
    '<p class="fine">Affix tiers and spawn rules come from PoB2’s mod data. Tiers above the item level are offered but marked.</p></div>'
}

/** Right-hand Items pane; redrawn alone when session answers arrive. */
export function itemsSide(report: PlannerReport, busy: boolean) {
  switch (itemsState.panel) {
    case 'paste': return pastePanel(report, busy)
    case 'craft': return craftPanel(report, busy)
    case 'unique': return uniquePanel(report, busy)
    default: return inspector(report, busy)
  }
}

/** Planner Items tab: equipped slots, stash and an inspector, all edited through PoB2. */
export function plannerItemsTab(report: PlannerReport, busy: boolean) {
  return '<div class="planner-items">' + toolbar(report, busy) +
    '<div class="planner-items-body"><div class="planner-items-main">' + equipped(report, busy) + stash(report) + '</div>' +
    '<aside class="planner-items-side" id="planner-items-side" aria-live="polite">' + itemsSide(report, busy) + '</aside></div></div>'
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
