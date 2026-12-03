import type { Item } from './items'
import { categories, convert, intel, isStale, preferences, priceCategory, type CatalogEntry, type CatalogResult, type ItemEstimate, type PobReport } from './intelligence'
import { action, amount, e, empty, icon, panelTitle } from './ui'
import { desktop } from './native'

export function snapshotTime(value: number) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
export function poe2dbUrl(name: string) { return 'https://poe2db.tw/us/' + encodeURIComponent(name.replaceAll(' ', '_')) }

export function catalogEntryDetails(entry: CatalogEntry) {
  return '<section class="catalog-detail">' + panelTitle('journal', entry.name) +
    '<p class="muted">' + e(entry.category) + '</p><ul class="mod-list">' + entry.facts.map(row => '<li>' + e(row) + '</li>').join('') + '</ul>' +
    '<div class="actions">' + (entry.kind === 'affix' ? '' : action('PoE2DB reference', 'poe2db:' + encodeURIComponent(entry.name), 'external')) + action('Back to results', 'catalog-back', 'arrow') + '</div></section>'
}

export function catalogLine(result: CatalogResult | undefined) {
  if (!result?.base) return ''
  return '<div class="overlay-comparison"><b>' + e(result.base.name) + '</b><small>Local catalog · PoE2 ' + e(result.patch) + '</small></div>'
}

export function quoteLine(estimate: ItemEstimate & { quantity?: number }) {
  const { quote, snapshot } = estimate
  const count = estimate.quantity ?? 1
  const total = quote.price * count
  const showStack = count > 1 && Number.isFinite(total)
  return '<b>≈ ' + e(amount(showStack ? total : quote.price)) + ' ' + e(snapshot.primary_name) + '</b>' +
    (showStack ? '<small>' + e(count + ' items · ' + amount(quote.price) + ' ' + snapshot.primary_name + ' each') + '</small>' : '') + '<small>' +
    e(snapshot.league) + ' · poe.ninja estimate · ' + e(snapshotTime(snapshot.observed_at)) +
    (isStale(snapshot) ? ' · Stale' : snapshot.needs_refresh ? ' · Saved observation' : '') + '</small>'
}

function affixRows(result: CatalogResult) {
  return result.modifiers.filter((row, index) => row.state !== 'unmatched' || row.kind !== 'unknown' || index < 10).slice(0, 25).map(row => {
    const candidate = row.candidates[0]
    const kind = row.kind === 'unknown' ? 'Unclassified' : row.kind
    const heading = candidate && row.state === 'matched' ? candidate.name : row.state === 'ambiguous' ? 'Ambiguous modifier' :
      row.state === 'possible' ? 'Possible match' : 'Unresolved modifier'
    return '<li><strong>' + e(heading) + '</strong><small>' + e(kind + (row.tier ? ' · copied tier ' + row.tier : '')) + '</small>' +
      (candidate ? '<small>' + e(row.state === 'ambiguous' ? row.candidates.map(match => match.name + ' (' + match.id + ')').join(', ') :
        candidate.lines.join(' / ') + ' · item level ' + candidate.minimum_level +
        (candidate.quality?.length ? ' · roll ' + candidate.quality.map(value => value + '%').join(' / ') + ' of range' : '') +
        (candidate.spawn_weight != null && row.state === 'matched' ? ' · base weight ' + candidate.spawn_weight : '')) + '</small>' : '') + '</li>'
  }).join('')
}

const statLabels: Record<string, string> = {
  TotalDPS: 'Hit DPS', CombinedDPS: 'Combined DPS', FullDPS: 'Full DPS', TotalDot: 'Damage over time',
  BleedDPS: 'Bleed DPS', IgniteDPS: 'Ignite DPS', PoisonDPS: 'Poison DPS', Life: 'Life',
  EnergyShield: 'Energy Shield', Mana: 'Mana', Spirit: 'Spirit', TotalEHP: 'Effective hit pool',
  PhysicalMaximumHitTaken: 'Physical maximum hit', FireMaximumHitTaken: 'Fire maximum hit',
  ColdMaximumHitTaken: 'Cold maximum hit', LightningMaximumHitTaken: 'Lightning maximum hit',
  ChaosMaximumHitTaken: 'Chaos maximum hit', FireResist: 'Fire resistance', ColdResist: 'Cold resistance',
  LightningResist: 'Lightning resistance', ChaosResist: 'Chaos resistance', FireResistOverCap: 'Fire over cap',
  ColdResistOverCap: 'Cold over cap', LightningResistOverCap: 'Lightning over cap', Str: 'Strength', Dex: 'Dexterity',
  Int: 'Intelligence', ReqStr: 'Required Strength', ReqDex: 'Required Dexterity', ReqInt: 'Required Intelligence',
}

function statRows(report: PobReport, comparison = false) {
  const target = comparison ? report.replacement ?? {} : report.stats
  const original = report.comparison_base ?? report.stats
  const rows = Object.entries(statLabels).flatMap(([key, name]) => {
    const after = target[key]
    const before = original[key]
    if (!Number.isFinite(after) || comparison && (!Number.isFinite(before) || after === before)) return []
    const delta = after - before
    const lowerBetter = key.startsWith('Req')
    const unit = /Resist/.test(key) ? '%' : ''
    return ['<div><span>' + e(name) + '</span>' + (comparison ? '<small>' + e(amount(before) + unit + ' → ' + amount(after) + unit) + '</small>' : '') +
      '<b' + (comparison ? ' class="' + ((delta > 0) !== lowerBetter ? 'positive' : 'negative') + '"' : '') + '>' +
      e((comparison && delta > 0 ? '+' : '') + amount(comparison ? delta : after) + unit) + '</b></div>']
  }).join('')
  return rows ? '<div class="stat-list">' + rows + '</div>' :
    '<p class="fine">' + (comparison ? 'No changes in comparable statistics.' : 'No supported statistics returned.') + '</p>'
}

function comparisonReason(report: PobReport, item: Item) {
  if (report.unsupported?.length) return 'Partial comparison. PoB2 could not calculate every candidate modifier.'
  const after = report.replacement ?? {}
  const before = report.comparison_base ?? report.stats
  const requirements: [string, string][] = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]
  const shortfalls = report.pre_equip_shortfalls
  const beforeEquipping = shortfalls && (['Str', 'Dex', 'Int'] as const).flatMap((key, index) =>
    shortfalls[key] ? [shortfalls[key] + ' ' + requirements[index][1]] : [])
  if (beforeEquipping?.length) return 'Equipment requirement shortfall before equipping · ' + beforeEquipping.join(', ') + '.'
  const gaps = requirements.flatMap(([key, label]) =>
    Number.isFinite(after[key]) && Number.isFinite(after['Req' + key]) && after[key] < after['Req' + key] ? [label] : [])
  if (report.level && (item.requirements.Level ?? 0) > report.level) gaps.unshift('character level')
  if (gaps.length) return 'Review equipment requirements · ' + gaps.join(', ') + '.'
  const losses = ['Fire', 'Cold', 'Lightning', 'Chaos'].filter(element => after[element + 'Resist'] < before[element + 'Resist'])
  const dps = ['FullDPS', 'CombinedDPS', 'TotalDPS'].find(key => Number.isFinite(after[key]) && Number.isFinite(before[key]) && Math.max(after[key], before[key]) > 0)
  const damage = dps ? after[dps] - before[dps] : 0
  const defence = Number.isFinite(after.TotalEHP) && Number.isFinite(before.TotalEHP) ? after.TotalEHP - before.TotalEHP : 0
  if (losses.length) return 'Review the trade-off · loses ' + losses.join(', ') + ' resistance.'
  if (damage * defence < 0) return 'Trade-off between damage and effective hit pool.'
  if (damage > 0 || defence > 0) return 'Potential upgrade for this configuration · ' + [damage > 0 ? 'more damage' : '', defence > 0 ? 'more effective hit pool' : ''].filter(Boolean).join(' and ') + '.'
  if (damage < 0 || defence < 0) return 'Lowers ' + [damage < 0 ? 'damage' : '', defence < 0 ? 'effective hit pool' : ''].filter(Boolean).join(' and ') + ' under the imported assumptions.'
  return 'No difference in reported damage or effective hit pool. Review the individual stats below.'
}

export function itemIntelligence(item: Item) {
  if (!desktop) return ''
  const current = intel.item?.raw === item.raw ? intel.item : undefined
  const result = current?.catalog
  const selected = preferences.characters.find(row => row.id === preferences.character)
  const compared = intel.compare?.raw === item.raw && intel.compare.id === preferences.character &&
    intel.compare.slot === intel.comparisonSlot ? intel.compare : undefined
  const report = intel.report?.id === preferences.character ? intel.report?.data : undefined
  const equipment = new Map(report?.equipment.map(row => [row.slot, row.name]))
  const slots = report?.slots.map(slot => '<option value="' + e(slot) + '"' + (intel.comparisonSlot === slot ? ' selected' : '') + '>' +
    e(slot + ' · ' + (equipment.get(slot) || 'Empty')) + '</option>').join('')
  const estimate = current?.estimate
  return '<div class="two-cols mt" id="item-intelligence"><section class="panel">' + panelTitle('journal', 'Game catalog') +
    (result ? '<p class="muted">ExileData · PoE2 ' + e(result.patch) + '</p>' +
      (result.base ? '<h3 class="mt">' + e(result.base.name) + '</h3><ul class="mod-list">' +
        result.base.facts.map(row => '<li>' + e(row) + '</li>').join('') + '</ul>' : '<p class="fine">No confirmed base match in this patch.</p>') +
      (item.base ? '<div class="actions">' + action('PoE2DB reference', 'poe2db:' + encodeURIComponent(item.base), 'external') + '</div>' : '') +
      (result.modifiers.length ? '<details class="mt"><summary>Modifier identification · ' + e(result.modifiers.length) + '</summary><ul class="intelligence-list">' +
        affixRows(result) + '</ul><p class="fine">Advanced copy provides affix names and tier labels. Unknown, hybrid, and variant matches can remain unresolved.</p></details>' : '') :
      '<p class="muted">' + e(current?.error ?? 'Looking up local item data…') + '</p>') +
    (result?.crafting ? '<details class="mt"><summary>Crafting candidates · ' + e(result.crafting.open_prefixes + ' open prefixes, ' + result.crafting.open_suffixes + ' open suffixes') +
      '</summary><p class="fine">Examples from the base pool at this item level. Other crafting methods can change eligibility.</p><ul class="mod-list">' +
      result.crafting.examples.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></details>' : '') +
    '<div class="mt">' + panelTitle('market', 'Market estimate') +
    (estimate ? '<div class="overlay-comparison">' + quoteLine(estimate) + '</div>' +
      (!isStale(estimate.snapshot) ? '<div class="actions controls">' + action('Record loot estimate', 'record-quote', 'plus') + '</div>' : '') :
      '<p class="muted">' + (priceCategory(item) ? 'No exact quote in the saved snapshots for the selected league. Load its category in Exchange.' :
        'This item is outside the supported pricing categories.') + '</p>') + '</div></section>' +
    '<section class="panel">' + panelTitle('pulse', 'Character comparison') +
    (selected ? '<p class="muted">' + e(selected.name) + ' · uses the imported PoB2 configuration</p>' +
      (report ? '<label class="field" for="pob-slot">Equipment slot</label><select id="pob-slot"' + (intel.characterBusy ? ' disabled' : '') +
        '><option value="">Choose a slot</option>' + slots + '</select>' +
        '<div class="actions controls">' + action(intel.characterBusy ? 'Calculating…' : 'Compare with selected build', 'pob-compare', 'pulse', true) + '</div>' :
        action(intel.characterBusy ? 'Calculating…' : 'Load selected build', 'pob-load', 'build')) +
      (intel.characterError ? '<p class="error" role="alert">' + e(intel.characterError) + '</p>' : '') +
      (compared ? '<p class="callout">' + e(comparisonReason(compared.data, item)) + '</p>' +
        (compared.data.unsupported?.length ? '<details class="mt"><summary>Unsupported modifiers</summary><ul class="mod-list">' +
          compared.data.unsupported.map(line => '<li>' + e(line) + '</li>').join('') + '</ul></details>' : '') +
        statRows(compared.data, true) : '') :
      empty('build', 'Select a character build', 'Import a PoB2 build to calculate a replacement in its selected equipment slot.', '<button class="button" data-nav="builds">Open Build Planner</button>')) +
    '</section></div>'
}

function passiveTree(report: PobReport) {
  const nodes = report.nodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y))
  if (!nodes.length) return ''
  const minX = Math.min(...nodes.map(node => node.x!))
  const minY = Math.min(...nodes.map(node => node.y!))
  const width = Math.max(...nodes.map(node => node.x!)) - minX
  const height = Math.max(...nodes.map(node => node.y!)) - minY
  const radius = Math.max(5, Math.max(width, height) / 135)
  const keyed = new Map(nodes.map(node => [node.id, node]))
  const links = nodes.flatMap(node => (node.edges ?? []).flatMap(id => {
    const other = keyed.get(id)
    return other && id > node.id ? ['<line x1="' + node.x + '" y1="' + node.y + '" x2="' + other.x + '" y2="' + other.y + '"/>'] : []
  }))
  return '<svg class="pob-tree" role="img" aria-label="Allocated passive tree nodes" viewBox="' +
    [minX - radius * 2, minY - radius * 2, width + radius * 4, height + radius * 4].join(' ') +
    '"><g stroke="currentColor" stroke-width="' + radius / 3 + '">' + links.join('') + '</g><g fill="currentColor">' +
    nodes.map(node => '<circle cx="' + node.x + '" cy="' + node.y + '" r="' + radius + '"><title>' + e(node.name) + '</title></circle>').join('') + '</g></svg>'
}

function scenarios(report: PobReport) {
  const result = intel.scenario?.id === preferences.character ? intel.scenario?.data : undefined
  const disabled = intel.characterBusy ? ' disabled' : ''
  const button = (label: string) => '<button class="button" type="submit"' + disabled + '>' + icon('pulse', 16) + e(label) + '</button>'
  const charges = [['power', 'Power', 'usePowerCharges'], ['frenzy', 'Frenzy', 'useFrenzyCharges'], ['endurance', 'Endurance', 'useEnduranceCharges']]
  const drafts = intel.scenarioDrafts
  const config = drafts.config?.kind === 'config' ? drafts.config : undefined
  const gemDraft = drafts.gem?.kind === 'gem' ? drafts.gem : undefined
  const passive = drafts.passive?.kind === 'passive' ? drafts.passive : undefined
  return '<details class="mt"' + (result || config || gemDraft || passive ? ' open' : '') + '><summary>What-if comparison</summary>' +
    '<form class="pob-scenario mt"><input type="hidden" name="kind" value="config"><label class="field" for="scenario-enemy">Enemy</label><select id="scenario-enemy" name="enemy">' +
    ['None', 'Boss', 'Pinnacle', 'Uber'].map(enemy => '<option' + ((config?.enemy ?? report.config.enemyIsBoss) === enemy ? ' selected' : '') + '>' + enemy + '</option>').join('') + '</select>' +
    '<div class="actions controls">' + charges.map(([id, label, key]) => '<label class="toggle-field"><input type="checkbox" name="' + id + '"' +
      ((config ? config[id as 'power' | 'frenzy' | 'endurance'] : report.config[key] === true) ? ' checked' : '') + '>' + label + ' charges</label>').join('') + button('Compare assumptions') + '</div></form>' +
    (report.gems.length ? '<form class="pob-scenario mt"><input type="hidden" name="kind" value="gem"><label class="field" for="scenario-gem">Gem</label><select id="scenario-gem" name="gem">' +
      report.gems.map(gem => '<option value="' + e(gem.group + ':' + gem.index) + '"' +
        (gemDraft?.group === gem.group && gemDraft.index === gem.index ? ' selected' : '') + '>' + e(gem.name + ' · group ' + gem.group + ' · level ' + gem.level) + '</option>').join('') + '</select>' +
      '<div class="campaign-controls"><div><label class="field" for="scenario-level">New level</label><input id="scenario-level" name="level" type="number" min="1" max="40" value="' + e(gemDraft?.level ?? report.gems[0].level) + '" required></div>' +
      '<div><label class="field" for="scenario-quality">New quality</label><input id="scenario-quality" name="quality" type="number" min="0" max="100" value="' + e(gemDraft?.quality ?? report.gems[0].quality) + '" required></div></div>' +
      '<div class="actions controls">' + button('Compare gem') + '</div></form>' : '') +
    '<form class="pob-scenario mt"><input type="hidden" name="kind" value="passive"><div class="campaign-controls"><div><label class="field" for="scenario-node">PoB2 passive node ID</label><input id="scenario-node" name="node" type="number" min="1" max="4294967295" value="' + e(passive?.node) + '" required></div>' +
    '<div><label class="field" for="scenario-operation">Tree change</label><select id="scenario-operation" name="operation"><option value="allocate">Allocate connected path</option><option value="remove"' + (passive?.allocate === false ? ' selected' : '') + '>Remove path and dependent nodes</option></select></div></div>' +
    '<div class="actions controls">' + button('Compare passive change') + '</div></form>' +
    (result ? '<div class="mt"><h3>Change from original configuration</h3>' + statRows(result, true) + '</div>' : '') + '</details>'
}

export function buildIntelligence() {
  if (!desktop) return ''
  const report = intel.report?.id === preferences.character ? intel.report?.data : undefined
  return '<section class="panel mt">' + panelTitle('build', 'Path of Building 2') +
    '<form id="pob-form"><label class="field" for="pob-name">Build name</label><input id="pob-name" name="name" maxlength="80" placeholder="Optional" value="' + e(intel.importName) + '">' +
    '<label class="field" for="pob-text">PoB2 share code or XML</label><textarea id="pob-text" name="code" maxlength="2097152" rows="2" required>' + e(intel.importText) + '</textarea>' +
    '<div class="actions controls"><button class="button primary" type="submit"' + (intel.characterBusy ? ' disabled' : '') + '>' + icon('import', 16) + 'Import PoB2 build</button></div></form>' +
    (preferences.characters.length ? '<label class="field" for="pob-character">Active character</label><select id="pob-character"' + (intel.characterBusy ? ' disabled' : '') + '><option value="">Choose build</option>' +
      preferences.characters.map(row => '<option value="' + e(row.id) + '"' + (row.id === preferences.character ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') + '</select>' : '') +
    (intel.characterBusy ? '<p class="fine" role="status">Calculating with the local PoB2 engine…</p>' : '') +
    (intel.characterError ? '<p class="error" role="alert">' + e(intel.characterError) + '</p>' : '') +
    (preferences.character && !report && !intel.characterBusy ? '<div class="actions controls">' + action('Load selected build', 'pob-load', 'build') + '</div>' : '') +
    (report ? '<p class="callout">' + e([report.class, report.ascendancy, report.level ? 'Level ' + report.level : '', 'PoB2 ' + report.engine, 'Tree ' + report.tree].filter(Boolean).join(' · ')) + '</p>' +
      '<details class="mt" open><summary>Character statistics</summary>' + statRows(report) + '</details>' +
      '<details class="mt"><summary>Equipped gear · ' + e(report.equipment.length) + '</summary><ul class="intelligence-list">' +
      report.equipment.map(row => '<li><strong>' + e(row.slot) + '</strong><small>' + e(row.name || row.base) + '</small></li>').join('') + '</ul>' +
      '<div class="actions controls">' + action('Estimate priced gear', 'pob-cost', 'market') + '</div><p id="pob-cost-result" role="status"></p></details>' +
      '<details class="mt"><summary>Skill groups and gems · ' + e(report.gems.length) + '</summary><ul class="intelligence-list">' + report.gems.map(gem =>
        '<li><strong>' + e(gem.name) + '</strong><small>' + e('Group ' + gem.group + ' · Level ' + gem.level + ' · Quality ' + gem.quality + '%' + (gem.enabled ? '' : ' · Disabled')) + '</small></li>').join('') +
      '</ul></details><details class="mt"><summary>Allocated passive nodes · ' + e(report.nodes.length) + '</summary>' + passiveTree(report) +
      '<ul class="intelligence-list">' + report.nodes.map(node => '<li>' + e(node.name) + '</li>').join('') + '</ul></details>' +
      '<details class="mt"><summary>Imported configuration</summary><p class="fine">Calculations use these PoB2 inputs and the engine defaults. Change assumptions in PoB2 and import the new export.</p><ul class="intelligence-list">' +
      Object.entries(report.config).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => '<li><strong>' + e(key) + '</strong><small>' + e(value) + '</small></li>').join('') + '</ul></details>' + scenarios(report) : '') +
    '</section>'
}

export function economyConversion(snapshot = intel.economy) {
  if (!snapshot || snapshot.category !== 'Currency') return ''
  const quantity = convert(snapshot, intel.selectedPrice, intel.conversionTo, intel.conversionQuantity)
  return quantity === undefined ? 'Choose two currencies and a valid amount.' :
    '<strong>≈ ' + e(amount(quantity.amount)) + '</strong> ' + e(quantity.name)
}

export function economyPanel() {
  if (!desktop) return ''
  const snapshot = intel.economy
  const loaded = snapshot?.category === preferences.category && snapshot.league === preferences.league ? snapshot : undefined
  const leagues = preferences.league && !intel.leagues.some(row => row.id === preferences.league)
    ? [{ id: preferences.league, name: preferences.league + ' · saved' }, ...intel.leagues] : intel.leagues
  const rows = loaded?.quotes.filter(row => row.name.toLowerCase().includes(intel.priceQuery.toLowerCase())).slice(0, 75) ?? []
  const quote = loaded?.quotes.find(row => row.id === intel.selectedPrice)
  const watching = Boolean(quote && preferences.watch.some(row => row.id === quote.id && row.league === preferences.league && row.category === preferences.category))
  const options = loaded?.quotes.map(row => '<option value="' + e(row.id) + '"' + (row.id === intel.conversionTo ? ' selected' : '') + '>' + e(row.name) + '</option>').join('')
  return '<section class="panel mt">' + panelTitle('market', 'poe.ninja estimates') +
    (preferences.proxy ? '<div class="campaign-controls"><div><label class="field" for="ninja-league">Economy league</label><select id="ninja-league"><option value="">Detect active league</option>' +
      leagues
        .map(row => '<option value="' + e(row.id) + '"' + (row.id === preferences.league ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
      '</select></div><div><label class="field" for="ninja-category">Category</label><select id="ninja-category">' +
      Object.entries(categories).map(([value, label]) => '<option value="' + e(value) + '"' + (value === preferences.category ? ' selected' : '') + '>' + e(label) + '</option>').join('') +
      '</select></div></div><div class="actions controls">' + action(intel.economyBusy ? 'Loading…' : 'Load market estimates', 'ninja-refresh', 'refresh', true) +
      (intel.economyError ? '<p class="error" role="alert">' + e(intel.economyError) + '</p>' : '') + '</div>' :
      '<p class="muted">Set the URL of your poe.ninja proxy in Settings to load estimates.</p><div class="actions controls"><button class="button" data-nav="settings">Open Settings</button></div>') +
    (loaded ? '<p class="callout">' + e(loaded.league + ' · ' + snapshotTime(loaded.observed_at) + (isStale(loaded) ? ' · Stale data' : loaded.needs_refresh ? ' · Saved observation' : '') +
      (loaded.warning ? ' · ' + loaded.warning : '')) + '</p><p class="fine">Market estimates can differ from an actual sale.</p>' +
      '<div class="two-cols mt"><div><label class="field" for="ninja-filter">Filter prices</label><input id="ninja-filter" type="search" value="' + e(intel.priceQuery) + '">' +
      '<label class="field" for="ninja-quote">Price estimate</label><select id="ninja-quote"><option value="">Choose an item</option>' + rows.map(row =>
        '<option value="' + e(row.id) + '"' + (intel.selectedPrice === row.id ? ' selected' : '') + '>' + e(row.name + (row.variant ? ' · ' + row.variant : '') +
        (row.corrupted ? ' · Corrupted' : '') + ' · ' + amount(row.price) + ' ' + loaded.primary_name) + '</option>').join('') + '</select>' +
      (quote ? '<div class="overlay-comparison">' + quoteLine({ quote, snapshot: loaded }) +
        (quote.volume != null ? '<small>Reported volume · ' + e(amount(quote.volume)) + ' ' + e(loaded.primary_name) + '</small>' : '') +
        (quote.listings != null ? '<small>Reported listings · ' + e(quote.listings) + '</small>' : '') + '</div><div class="actions controls">' +
        action(watching ? 'Unwatch price' : 'Watch price', 'ninja-watch', 'pin') + '</div>' : '') + '</div>' +
      '<div>' + (quote?.trend.some(value => value !== null) ? '<h3>Recent trend</h3><p class="fine">Relative change' +
        (quote.trend_pair ? ' vs ' + e(quote.trend_pair) : '') + '</p><ol class="price-trend">' + quote.trend.map(value =>
        '<li class="' + (value === null ? 'muted' : value >= 0 ? 'positive' : 'negative') + '">' + e(value === null ? '—' : (value > 0 ? '+' : '') + amount(value) + '%') + '</li>').join('') + '</ol>' : '') +
      (loaded.category === 'Currency' ? '<label class="field" for="ninja-to">Convert selected currency to</label><select id="ninja-to"><option value="">Choose currency</option>' +
        options + '</select><label class="field" for="ninja-quantity">Amount to convert</label><input id="ninja-quantity" type="number" min="0" step="any" value="' + e(intel.conversionQuantity) +
        '"><div class="market-estimate" id="ninja-conversion">' + economyConversion(loaded) + '</div>' : '') + '</div></div>' : '') +
    (preferences.watch.length ? '<details class="mt"><summary>Watchlist · ' + e(preferences.watch.length) + '</summary><ul class="intelligence-list">' +
      preferences.watch.map((row, index) => '<li><button type="button" class="text-button" data-action="ninja-watched:' + index + '">' +
        e(row.name) + '</button><small>' + e(row.league + ' · ' + categories[row.category]) + '</small></li>').join('') + '</ul></details>' : '') + '</section>'
}
