import { budgetCurrencies, craftBudgetSimulatorSeed, craftOddsEstimate, decodeCraftLibrary, evaluateCraftBudget, isBudgetCurrency, updateMaterial, type BudgetCurrency, type CraftBudget, type CraftLibrary, type CraftLink } from './craft-budget'
import { renderCraftDecisionPanel, updateCraftDecisionForm } from './craft-decision-view'
import { currencyGroups } from './currency-catalog'
import { currencyIconHtml, currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { gearVisual } from './planner/gear-art'
import { desktop } from './native'
import { orderedMarketLeagues } from './market'
import { state, view } from './state'
import { writeLocalStores } from './storage'
import { action, amount, dateHour, e, icon, panelTitle, referenceAction } from './ui'
import { shortCurrencyName, upgradeGoalsStore } from './upgrade-goal'
import { legacyWorkspaces } from './workspace-policy'

const budgetKey = 'lumina.craft-budget.v1'
const libraryKey = 'lumina.craft-library.v1'

function readLibrary(): CraftLibrary {
  try {
    return decodeCraftLibrary(localStorage.getItem(libraryKey), localStorage.getItem(budgetKey))
  } catch {
    return decodeCraftLibrary(null, null)
  }
}

export const craftLibrary = readLibrary()
let committedLibrary = JSON.stringify(craftLibrary)
export function activeCraft(): CraftBudget {
  return craftLibrary.budgets.find(b => b.id === craftLibrary.activeId) ?? craftLibrary.budgets[0]
}
export const craftView = { material: '', count: '1' }

export function runCraftDecisionForm(form: HTMLFormElement) {
  updateCraftDecisionForm(form, activeCraft(), view.market)
}

export function openQuickCraftBudget(name: string, hitChanceRaw?: string, defaultLeague?: string) {
  const cleanName = name.trim().slice(0, 100) || 'New craft'
  const match = craftLibrary.budgets.find(b => !b.link && b.name.toLowerCase() === cleanName.toLowerCase())
  const current = activeCraft()
  const empty = !current.link && !current.materials.length && current.name === 'New craft' &&
    !current.baseCost && current.hitChance === undefined && current.attempts === 1
  const cur = match ?? (empty ? current : undefined)
  if (!cur && craftLibrary.budgets.length >= 20) throw new Error('Lumina can keep up to 20 saved craft budgets.')
  const next: CraftBudget = cur ?? { id: crypto.randomUUID(), name: cleanName, currency: current.currency,
    attempts: 1, materials: [], league: current.league }
  // Validate before changing selection or saving a new budget.
  const chance = hitChanceRaw === undefined ? next.hitChance : hitChanceRaw.trim() ? Number(hitChanceRaw) : undefined
  const league = next.league || defaultLeague || ''
  if (league.length > 80 || (chance !== undefined && (!Number.isFinite(chance) || chance < 0.01 || chance > 100))) {
    throw new Error('Check the craft league and optional hit chance (0.01–100%).')
  }
  Object.assign(next, { name: cleanName, league, hitChance: chance })
  if (!cur) craftLibrary.budgets.push(next)
  craftLibrary.activeId = next.id!
  saveCraft()
}

function saveCraft() {
  try {
    const snapshot = JSON.stringify(craftLibrary)
    writeLocalStores(localStorage, [
      { key: libraryKey, value: snapshot },
      { key: budgetKey, value: JSON.stringify(activeCraft()) },
    ], 'save the craft budget')
    committedLibrary = snapshot
  } catch (error) {
    Object.assign(craftLibrary, JSON.parse(committedLibrary))
    throw error
  }
}

export function replaceCraftLibrary(next: CraftLibrary, persistStorage = true) {
  craftLibrary.activeId = next.activeId
  craftLibrary.budgets = next.budgets
  if (persistStorage) saveCraft()
  else committedLibrary = JSON.stringify(craftLibrary)
}

export function createMaterialsOnlyBudget(name: string, materials: CraftBudget['materials'], league: string) {
  if (!materials.length || craftLibrary.budgets.length >= 20) throw new Error('A new materials budget is unavailable or the saved-budget limit was reached.')
  const id = crypto.randomUUID()
  const next: CraftBudget = { id, name: name.slice(0, 100), league,
    currency: activeCraft().currency, attempts: 1, materials: materials.map(({ name, count }) => ({ name, count })) }
  replaceCraftLibrary({ activeId: id, budgets: [...craftLibrary.budgets, next] })
  return id
}

export function selectCraftBudget(id: string) {
  if (!craftLibrary.budgets.some(b => b.id === id)) return
  craftLibrary.activeId = id
  saveCraft()
}

export function addCraftBudget(name = 'New craft', clone = false) {
  if (craftLibrary.budgets.length >= 20) throw new Error('Lumina can keep up to 20 saved craft budgets.')
  const current = activeCraft()
  const id = crypto.randomUUID()
  const next: CraftBudget = clone
    ? {
        id,
        name: (current.name + ' (copy)').slice(0, 100),
        league: current.league,
        currency: current.currency,
        attempts: current.attempts,
        materials: current.materials.map(m => ({ ...m, ...(m.price ? { price: { ...m.price } } : {}) })),
        ...(current.hitChance !== undefined ? { hitChance: current.hitChance } : {}),
        ...(current.baseCost ? { baseCost: { ...current.baseCost } } : {}),
      }
    : { id, name: name.trim().slice(0, 100) || 'New craft', league: current.league, currency: current.currency, attempts: 1, materials: [] }
  craftLibrary.budgets.push(next)
  craftLibrary.activeId = id
  saveCraft()
}

export interface LinkedCraftSeed {
  name: string
  league: string
  currency: BudgetCurrency
  link: CraftLink
}

/**
 * Opens an existing craft budget linked to the same upgrade goal (or creates a new linked budget
 * without overwriting unrelated saved budgets), carrying over base, iLvl, target mods, league, and goal.
 */
export function openLinkedCraftBudget(seed: LinkedCraftSeed): CraftBudget {
  const hasIdentity = Boolean(seed.link.buildId || seed.link.slot || seed.link.itemBase)
  const existing = seed.link.goalId
    ? craftLibrary.budgets.find(b => b.link?.goalId === seed.link.goalId)
    : hasIdentity
      ? craftLibrary.budgets.find(b =>
          Boolean(b.link) &&
          b.link?.buildId === seed.link.buildId &&
          b.link?.slot === seed.link.slot &&
          b.link?.itemBase === seed.link.itemBase)
      : undefined

  if (existing) {
    existing.link = {
      ...existing.link,
      ...seed.link,
      ...(seed.link.targetMods?.length ? { targetMods: seed.link.targetMods } : {}),
    }
    if (seed.league && !existing.league) existing.league = seed.league
    craftLibrary.activeId = existing.id!
    saveCraft()
    return existing
  }

  if (craftLibrary.budgets.length >= 20) throw new Error('Lumina can keep up to 20 saved craft budgets.')
  const id = crypto.randomUUID()
  const created: CraftBudget = {
    id,
    name: seed.name.trim().slice(0, 100) || 'Linked craft',
    league: seed.league.slice(0, 80),
    currency: seed.currency,
    attempts: 1,
    materials: [],
    link: { ...seed.link },
  }
  craftLibrary.budgets.push(created)
  craftLibrary.activeId = id
  saveCraft()
  return created
}

export function deleteCraftBudget() {
  if (craftLibrary.budgets.length <= 1) throw new Error('Keep at least one craft budget.')
  const index = craftLibrary.budgets.indexOf(activeCraft())
  craftLibrary.budgets.splice(index, 1)
  craftLibrary.activeId = craftLibrary.budgets[Math.min(index, craftLibrary.budgets.length - 1)].id!
  saveCraft()
}

export function saveCraftSettings(
  name: string,
  league: string,
  currency: string,
  attempts: number,
  hitChanceRaw?: string,
  baseCostAmountRaw?: string,
  baseCostCurrencyRaw?: string,
) {
  const hitText = (hitChanceRaw ?? '').trim()
  const hitChance = hitText ? Number(hitText) : undefined
  const baseText = (baseCostAmountRaw ?? '').trim()
  const baseAmount = baseText ? Number(baseText) : undefined
  const baseCurrency = isBudgetCurrency(baseCostCurrencyRaw) ? baseCostCurrencyRaw : (isBudgetCurrency(currency) ? currency : 'Exalted Orb')
  if (!name.trim() || name.length > 100 || league.length > 80 || !isBudgetCurrency(currency) ||
    !Number.isInteger(attempts) || attempts < 1 || attempts > 100000 ||
    (hitChance !== undefined && (!Number.isFinite(hitChance) || hitChance < 0.01 || hitChance > 100)) ||
    (baseAmount !== undefined && (!Number.isFinite(baseAmount) || baseAmount < 0 || baseAmount > 1e9))) {
    throw new Error('Check the craft name, currency, base cost, attempts, and optional hit chance (0.01–100%).')
  }
  const current = activeCraft()
  Object.assign(current, { name: name.trim(), league, currency, attempts })
  if (hitChance !== undefined) current.hitChance = hitChance
  else delete current.hitChance
  if (baseAmount !== undefined) current.baseCost = { amount: baseAmount, currency: baseCurrency }
  else if (baseCostAmountRaw !== undefined) delete current.baseCost
  saveCraft()
}

export function addCraftMaterial(name: string, count: number, price?: number) {
  const label = name.trim()
  const current = activeCraft()
  if (!label || label.length > 100 || !Number.isInteger(count) || count < 1 || count > 100000 ||
    (price !== undefined && (!Number.isFinite(price) || price < 0 || price > 1e9))) throw new Error('Enter a material, its quantity, and an optional unit price.')
  const existing = current.materials.find(material => material.name.trim().toLowerCase() === label.toLowerCase())
  if (existing) {
    if (existing.count + count > 100000) throw new Error('Material quantity cannot exceed 100,000.')
    existing.count += count
    if (price !== undefined) existing.price = { amount: price, currency: current.currency }
  } else {
    if (current.materials.length >= 32) throw new Error('A budget can contain up to 32 material lines.')
    current.materials.push({ name: label, count, ...(price === undefined ? {} : { price: { amount: price, currency: current.currency } }) })
  }
  saveCraft()
  craftView.material = ''
  craftView.count = '1'
}

export const craftQuickMaterials: readonly { name: string; label: string }[] = [
  { name: 'Exalted Orb', label: 'Exalted' },
  { name: 'Chaos Orb', label: 'Chaos' },
  { name: 'Orb of Annulment', label: 'Annulment' },
  { name: 'Vaal Orb', label: 'Vaal' },
  { name: "Artificer's Orb", label: "Artificer's" },
  { name: 'Divine Orb', label: 'Divine' },
]

export function quickAddCraftMaterial(name: string) {
  const label = name.trim()
  const current = activeCraft()
  if (!label || label.length > 100) throw new Error('Choose a valid material.')
  const existing = current.materials.find(material => material.name.trim().toLowerCase() === label.toLowerCase())
  if (existing) {
    if (existing.count >= 100000) throw new Error('Material quantity cannot exceed 100,000.')
    existing.count += 1
    saveCraft()
    return { name: existing.name, count: existing.count }
  }
  if (current.materials.length >= 32) throw new Error('A budget can contain up to 32 material lines.')
  current.materials.push({ name: label, count: 1 })
  saveCraft()
  return { name: label, count: 1 }
}

export function setCraftMaterial(index: number, count: number, price: string) {
  const current = activeCraft()
  const material = current.materials[index]
  if (!material) throw new Error('Check the material quantity and optional price.')
  current.materials[index] = updateMaterial(material, count, price, current.currency)
  saveCraft()
}

export function removeCraftMaterial(index: number) {
  const current = activeCraft()
  if (!current.materials[index]) return
  current.materials.splice(index, 1)
  saveCraft()
}

export interface CraftTemplate {
  id: string
  label: string
  name: string
  attempts: number
  materials: { name: string; count: number }[]
}

export const craftTemplates: readonly CraftTemplate[] = [
  {
    id: 'essence-exalt',
    label: 'Essence + Exalt',
    name: 'Essence + Exalt slam',
    attempts: 5,
    materials: [
      { name: 'Greater Essence of Haste', count: 1 },
      { name: 'Exalted Orb', count: 3 },
    ],
  },
  {
    id: 'chaos-spam',
    label: 'Chaos spam',
    name: 'Chaos reroll',
    attempts: 20,
    materials: [
      { name: 'Chaos Orb', count: 1 },
    ],
  },
  {
    id: 'omen-annul',
    label: 'Omen + Annul',
    name: 'Omen + Annul finish',
    attempts: 3,
    materials: [
      { name: 'Omen of Dextral Annulment', count: 1 },
      { name: 'Orb of Annulment', count: 1 },
      { name: 'Exalted Orb', count: 1 },
    ],
  },
  {
    id: 'socket-quality',
    label: 'Socket & Quality',
    name: 'Socket & Quality prep',
    attempts: 1,
    materials: [
      { name: "Artificer's Orb", count: 2 },
      { name: "Blacksmith's Whetstone", count: 20 },
      { name: 'Vaal Orb', count: 1 },
    ],
  },
]

export function clearCraftMaterials() {
  activeCraft().materials = []
  saveCraft()
}

export function applyCraftTemplate(id: string) {
  const template = craftTemplates.find(entry => entry.id === id)
  if (!template) throw new Error('Choose a valid craft starter template.')
  const current = activeCraft()
  const priorPrices = new Map(
    current.materials
      .filter(material => material.price)
      .map(material => [material.name.trim().toLowerCase(), { ...material.price! }] as const),
  )
  const isDefaultName = current.name === 'New craft' || craftTemplates.some(entry => entry.name === current.name)
  if (isDefaultName) current.name = template.name
  if (!current.materials.length || isDefaultName) current.attempts = template.attempts
  current.materials = template.materials.map(item => {
    const kept = priorPrices.get(item.name.toLowerCase())
    return kept ? { name: item.name, count: item.count, price: kept } : { name: item.name, count: item.count }
  })
  saveCraft()
  return template
}

export function craftTotals() {
  return evaluateCraftBudget(activeCraft(), view.market)
}

const emptyBudgetSummary = 'Add a material or pick a starter template to estimate cost'

export function craftSummaryText() {
  const current = activeCraft()
  if (!current.materials.length && !current.baseCost) return current.name + '\n' + emptyBudgetSummary
  const { prices, baseKnown, baseMissingConversion, perAttempt, total, unpricedMaterials, incomplete, allUnavailable } = craftTotals()
  const odds = current.hitChance ? craftOddsEstimate(current.hitChance) : undefined
  const oddsCost = (tries: number) => (incomplete ? '≥ ' : '≈ ') + amount(baseKnown + tries * perAttempt) + ' ' + current.currency
  const lines = [
    current.name + (current.league ? ' (' + current.league + ')' : ''),
    ...(current.link?.itemBase ? ['Base: ' + current.link.itemBase + (current.link.itemLevel ? ' (iLvl ' + current.link.itemLevel + ')' : '')] : []),
    ...(current.link?.targetMods?.length ? ['Targets: ' + current.link.targetMods.join(', ')] : []),
    'Budget currency: ' + current.currency + ' · Attempts: ' + current.attempts + (current.hitChance ? ' · Hit chance: ' + current.hitChance + '%' : ''),
    ...(current.baseCost ? ['Starting base cost: ' + (baseMissingConversion ? amount(current.baseCost.amount) + ' ' + current.baseCost.currency + ' (conversion unavailable)' : amount(baseKnown) + ' ' + current.currency)] : []),
    ...current.materials.map((m, i) => {
      const p = prices[i]
      return '- ' + m.count + ' × ' + m.name + (p ? ' = ' + amount(m.count * p.unit) + ' ' + current.currency : ' (price unavailable)')
    }),
    allUnavailable
      ? 'Total: Price unavailable'
      : (incomplete ? 'Known cost per attempt: ' : 'Cost per attempt: ') + amount(perAttempt) + ' ' + current.currency +
        ' · Total (' + (current.baseCost ? 'base + ' : '') + current.attempts + (current.attempts === 1 ? ' attempt' : ' attempts') + '): ' +
        (incomplete ? '≥ ' : '') + amount(total) + ' ' + current.currency,
    ...(unpricedMaterials.length ? ['Still unpriced: ' + unpricedMaterials.join(', ')] : []),
    ...(odds && !allUnavailable && perAttempt > 0 ? [
      'Independent attempts: avg ' + amount(odds.average) + ' tries (' + oddsCost(odds.average) +
      '), 50% by ' + odds.median + ' tries (' + oddsCost(odds.median) +
      '), 90% by ' + odds.p90 + ' tries (' + oddsCost(odds.p90) + ')',
    ] : []),
  ]
  return lines.join('\n')
}

export function craftSummary() {
  const current = activeCraft()
  if (!current.materials.length && !current.baseCost) {
    return '<p class="craft-summary-empty">' + emptyBudgetSummary + '</p>'
  }
  const { baseKnown, baseMissingConversion, perAttempt: subtotal, total: grandTotal, unpricedMaterials, incomplete, allUnavailable } = craftTotals()
  const total = (value: number, partial = false) => allUnavailable ? '<strong class="craft-cost-status">Price unavailable</strong>' :
    '<strong>' + (partial ? '≥ ' : '') + amount(value) + '</strong> ' + currencyLabel(current.currency, true)
  const canLog = legacyWorkspaces.journal && Boolean(state.session && !state.session.finishedAt && !incomplete && grandTotal > 0 && grandTotal <= 1e9)
  const odds = current.hitChance ? craftOddsEstimate(current.hitChance) : undefined
  const oddsPrefix = incomplete > 0 ? '≥ ' : '≈ '
  const oddsPanel = odds && !allUnavailable && subtotal > 0
    ? '<div class="stat-list mt"><div><span>Average expected (' + e(amount(odds.average)) + ' tries' + (baseKnown > 0 ? ' + base' : '') + ')</span><b>' + oddsPrefix + e(amount(baseKnown + odds.average * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div>' +
      '<div><span>50% chance (' + e(odds.median.toLocaleString()) + ' tries' + (baseKnown > 0 ? ' + base' : '') + ')</span><b>' + oddsPrefix + e(amount(baseKnown + odds.median * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div>' +
      '<div><span>90% chance (' + e(odds.p90.toLocaleString()) + ' tries' + (baseKnown > 0 ? ' + base' : '') + ')</span><b>' + oddsPrefix + e(amount(baseKnown + odds.p90 * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div></div>' +
      '<p class="fine">Estimate assumes independent attempts at ' + e(current.hitChance) + '% hit chance' + (baseKnown > 0 ? ' plus one-time starting base' : '') +
      (incomplete > 0 ? '. Cost is a lower bound based on priced inputs.' : '.') + '</p>'
    : ''
  const unpricedReasons = [
    ...(baseMissingConversion ? ['Starting base (' + amount(current.baseCost!.amount) + ' ' + shortCurrencyName(current.baseCost!.currency) + ' conversion unavailable)'] : []),
    ...unpricedMaterials,
  ]
  return '<div class="craft-summary">' +
    (current.baseCost
      ? '<article><span>Starting base (1×)</span><div>' +
          (baseMissingConversion ? '<strong class="craft-cost-status">Conversion unavailable</strong>' : '<strong>' + amount(baseKnown) + '</strong> ' + currencyLabel(current.currency, true)) +
        '</div></article>'
      : '') +
    '<article><span>' + (unpricedMaterials.length ? 'Known materials / attempt' : 'Materials / attempt') + '</span><div>' +
    total(subtotal, unpricedMaterials.length > 0 && subtotal > 0) + '</div></article>' +
    '<article><span>' + (incomplete ? 'Known total (' : 'Estimated total (') + (current.baseCost ? 'base + ' : '') + current.attempts.toLocaleString() +
    (current.attempts === 1 ? ' try)' : ' tries)') + '</span><div>' + total(grandTotal, incomplete > 0) + '</div></article></div>' +
    oddsPanel +
    (unpricedReasons.length ? '<p class="callout">Still unpriced (' + unpricedReasons.length + '): <b>' + e(unpricedReasons.join(', ')) +
      '</b>. Enter a manual unit price or load a league with a direct Exchange pair.</p>' : '') +
    (!view.market && view.marketError ? '<p class="callout error" role="alert">' + e(view.marketError) + '</p>' : '') +
    (current.materials.length || current.baseCost ? (() => {
      const simSeed = craftBudgetSimulatorSeed(current, craftTotals())
      const simReason = !simSeed
        ? (current.attempts > 10_000
          ? 'Limit planned attempts to 10,000 or fewer to prepare the Simulator.'
          : unpricedReasons.length
            ? 'Price all materials first to prepare the Simulator.'
            : 'Enter valid attempt costs and materials to prepare the Simulator.')
        : ''
      return '<div class="actions controls">' + action('Copy budget summary', 'craft-copy', 'copy') +
        (simSeed ? action('Prepare Simulator', 'craft-budget-sim', 'pulse')
          : '<button type="button" class="button" disabled title="' + e(simReason) + '">' + icon('pulse', 15) + 'Prepare Simulator</button>') +
        (canLog ? action('Record cost in journal', 'craft-log', 'plus') : '') +
        (current.materials.length ? action('Clear materials', 'craft-clear', 'close') : '') + '</div>'
    })() : '') +
    '<p class="fine">Assumes ' + (current.baseCost ? '1× starting base cost + ' : '') + current.attempts.toLocaleString() +
    (current.attempts === 1 ? ' attempt' : ' attempts') + ' of the listed materials. Saved manual prices keep their denomination and convert via direct completed-hour league rates.</p>'
}

const craftCurrencyNames = currencyGroups.flatMap(([, rows]) => rows.map(([name]) => name))

export function craftMaterialMatches() {
  const query = craftView.material.trim().toLowerCase()
  if (query.length < 2 || craftCurrencyNames.some(name => name.toLowerCase() === query)) return ''
  return '<div class="actions controls">' + craftCurrencyNames.filter(name => name.toLowerCase().includes(query)).slice(0, 8).map(name =>
    '<button type="button" class="button" data-action="craft-material:' + e(encodeURIComponent(name)) + '">' +
    currencyLabel(name, true) + '</button>').join('') + '</div>'
}

export function craftPage(embedded = false) {
  const current = activeCraft()
  const leagues = orderedMarketLeagues(view.market?.markets ?? [])
  if (current.league && !leagues.includes(current.league)) leagues.unshift(current.league)
  const { prices, perAttempt } = craftTotals()
  const linkedGoal = current.link?.goalId
    ? upgradeGoalsStore.list.find(g => g.id === current.link?.goalId)
    : undefined
  const linkBanner = current.link
    ? '<div class="craft-link-banner">' +
        '<div class="craft-link-head"><div class="craft-link-title">' +
          (current.link.itemBase || current.link.slot
            ? gearVisual({ base: current.link.itemBase, name: current.link.itemBase ?? current.link.slot, rarity: 'Rare' }, current.link.slot ?? '', 'sm')
            : '') +
          '<div><span class="eyebrow">Linked upgrade goal</span>' +
          '<strong>' + e([current.link.slot, current.link.buildName, current.link.loadout ? 'Loadout: ' + current.link.loadout : ''].filter(Boolean).join(' · ') || current.name) + '</strong></div></div>' +
          '<button type="button" class="button primary" data-action="craft-return-workbench">' + icon('sword', 14) + 'Back to Gear goal</button></div>' +
        '<div class="pill-row">' +
          (current.link.itemBase ? '<span class="pill is-accent">Base: ' + e(current.link.itemBase) + (current.link.itemLevel ? ' · iLvl ' + current.link.itemLevel : '') + '</span>' : '') +
          (linkedGoal ? '<span class="pill is-muted">Goal budget: ' + e(amount(linkedGoal.budgetAmount) + ' ' + shortCurrencyName(linkedGoal.budgetCurrency)) + '</span>' : '') +
          (current.link.targetMods ?? []).map(mod => '<span class="pill is-muted">' + e(mod) + '</span>').join('') +
        '</div>' +
      '</div>'
    : ''
  const baseCur = current.baseCost?.currency ?? current.currency
  return '<div class="craft-workspace"><section class="tool-banner craft-banner"><div>' + (embedded ? '<h2>Budget</h2>' : '<h1>Lumina Craft</h1>') + '<p>Estimate materials and cost per attempt.</p></div>' +
    (desktop ? '<button type="button" class="button" data-action="market"' + (view.marketBusy ? ' disabled aria-busy="true"' : '') + '>' + icon('refresh', 16) + (view.marketBusy ? 'Loading exchange rates…' : view.market ? 'Refresh exchange rates' : 'Load exchange rates') + '</button>' : '') + '</section>' +
    '<div class="tool-columns craft-workspace-grid"><section class="panel tool-pane-left" data-scroll-key="craft-left">' + panelTitle('flask', 'Craft budget') +
    linkBanner +
    '<div class="tool-controls"><label>Saved budget<select id="craft-budget-select">' + craftLibrary.budgets.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === current.id ? ' selected' : '') + '>' +
      e(row.name + (row.link?.slot && !row.name.toLowerCase().includes(row.link.slot.toLowerCase()) ? ' · ' + row.link.slot : '')) + '</option>').join('') +
    '</select></label><div class="actions">' + action('New budget', 'craft-budget-new', 'plus') + action('Duplicate', 'craft-budget-clone', 'copy') +
    (craftLibrary.budgets.length > 1 ? action('Delete budget', 'craft-budget-delete', 'close') : '') + '</div></div>' +
    '<form id="craft-plan-form" class="mt"><label class="field" for="craft-name">Item or goal</label><input id="craft-name" name="name" maxlength="100" required value="' +
    e(current.name) + '"><div class="tool-controls mt"><label>Exchange league<select name="league"><option value="">Manual pricing only</option>' +
    leagues.map(league => '<option' + (current.league === league ? ' selected' : '') + '>' + e(league) + '</option>').join('') +
    '</select></label><label>Budget currency<select name="currency" class="currency-select">' + selectedCurrencyContent +
    budgetCurrencies.map(name => currencyOption(name, name, current.currency, '', true)).join('') +
    '</select></label><label>Starting base cost<input id="craft-base-cost" name="baseCost" type="number" min="0" max="1000000000" step="any" placeholder="Optional" value="' +
    e(current.baseCost ? current.baseCost.amount : '') + '"></label><label>Base currency<select name="baseCurrency" class="currency-select">' + selectedCurrencyContent +
    budgetCurrencies.map(name => currencyOption(name, name, baseCur, '', true)).join('') +
    '</select></label><label>Attempts<input type="number" name="attempts" required min="1" max="100000" value="' + current.attempts +
    '"></label><label>Hit chance % (optional)<input type="number" name="hitChance" min="0.01" max="100" step="any" placeholder="e.g. 5" value="' +
    e(current.hitChance ?? '') + '"></label></div>' +
    (!current.league ? '<p class="craft-pricing-hint">Manual pricing · Select a league or load Exchange rates for auto-prices</p>' : '') +
    '<div class="actions controls"><button type="submit" class="button primary">' + icon('check', 16) + 'Apply budget</button></div></form><div id="craft-summary" class="tool-divider"><h3>Cost summary</h3>' +
    craftSummary() + '</div>' + renderCraftDecisionPanel(current, view.market) + '<details class="secondary-disclosure" data-details-key="craft-references"><summary data-focus-key="craft-references-title">Crafting references</summary><div class="actions">' +
    action('Find bases and affixes', 'database-find:' + encodeURIComponent(current.name === 'New craft' ? '' : current.name), 'search') +
    referenceAction('PoE2DB Crafting', 'https://poe2db.tw/us/Crafting') + '</div></details></section><section class="panel tool-pane-right" data-scroll-key="craft-right">' +
    panelTitle('market', 'Materials per attempt') +
    '<form id="craft-material-form" class="secondary-start-form"><div class="tool-controls craft-add-row">' +
    '<label class="craft-material-field" for="craft-material-name">Add a material<input id="craft-material-name" ' +
    'name="name" maxlength="100" required placeholder="Base, orb, essence…" value="' + e(craftView.material) + '"></label>' +
    '<label>Quantity<input id="craft-material-count" name="count" type="number" min="1" max="100000" required value="' + e(craftView.count) + '"></label>' +
    '<label>Manual unit price<input name="price" type="number" min="0" max="1000000000" step="any" placeholder="Use market"></label>' +
    '<button type="submit" class="button primary">' + icon('plus', 16) + 'Add material</button></div>' +
    '<div id="craft-material-matches">' + craftMaterialMatches() + '</div><p class="fine">Manual prices are in ' +
    currencyLabel(current.currency, true) + ' per unit.</p></form>' +
    '<details class="secondary-disclosure" data-details-key="craft-shortcuts"><summary data-focus-key="craft-shortcuts-title">Starter templates &amp; quick currency</summary>' +
    '<p class="field">Starter templates</p><div class="quick-chips craft-preset-chips" role="group" aria-label="PoE2 craft starter templates">' +
    craftTemplates.map(template => {
      const lead = template.materials[0]?.name
      const badge = lead ? currencyIconHtml(lead, true) : ''
      return '<button type="button" class="chip" data-action="craft-template:' + e(template.id) + '">' +
        badge + '<span>' + e(template.label) + '</span></button>'
    }).join('') + '</div>' +
    '<p class="field">Quick add currency</p><div class="quick-chips craft-preset-chips" role="group" aria-label="Quick add common currency">' +
    craftQuickMaterials.map(item =>
      '<button type="button" class="chip" data-action="craft-quick-material:' + e(encodeURIComponent(item.name)) + '">' +
      currencyIconHtml(item.name, true) + '<span>+1 ' + e(item.label) + '</span></button>').join('') +
    '</div>' +
    '</details>' +
    (current.materials.length ? '<div class="craft-materials mt">' + current.materials.map((material, index) => {
      const price = prices[index]
      const lineCost = price ? material.count * price.unit : undefined
      const share = lineCost !== undefined && perAttempt > 0 ? (lineCost / perAttempt) * 100 : undefined
      const shareLabel = share === undefined ? ''
        : share > 0 && share < 1 ? '<1% of attempt'
        : Math.round(share) + '% of attempt'
      const shareTone = share === undefined ? '' : share >= 50 ? ' is-warn' : share >= 20 ? ' is-accent' : ' is-muted'
      const detail = price?.source === 'exchange' ? 'Historical · ' + dateHour(price.hour) :
        price?.source === 'manual-exchange' ? 'Manual price converted · ' + dateHour(price.hour) :
        price?.source === 'manual' ? 'Manual price' : price ? 'Budget currency' : material.price ? 'Conversion unavailable' : 'Price unavailable'
      return '<article><div class="craft-row-heading"><div class="pill-row"><strong>' + currencyLabel(material.name) + '</strong>' +
        (shareLabel ? '<span class="pill' + shareTone + '">' + e(shareLabel) + '</span>' : '') + '</div><small>' + e(detail) +
        (price ? ' · ' + amount(material.count * price.unit) + ' ' + currencyLabel(current.currency, true) : '') +
        (material.price && material.price.currency !== current.currency ? ' · Saved manual price ' + amount(material.price.amount) + ' ' +
          currencyLabel(material.price.currency, true) : '') + '</small></div>' +
        '<form class="tool-controls" data-craft-material="' + index + '"><label>Quantity<input data-focus-key="craft-mat-count-' + index + '" name="count" type="number" min="1" max="100000" required value="' +
        material.count + '"></label><label>Unit price <input data-focus-key="craft-mat-price-' + index + '" name="price" type="number" min="0" max="1000000000" step="any" value="' +
        e(material.price?.currency === current.currency ? material.price.amount : '') + '" placeholder="' +
        (material.price && material.price.currency !== current.currency ? 'Replace saved price' : 'Use market') + '"></label><button type="submit" class="button">Update</button>' +
        '<button type="button" class="icon-button" aria-label="' + e('Remove ' + material.name) + '" title="' + e('Remove ' + material.name) + '" data-action="craft-remove:' + index + '">' +
        icon('close', 16) + '</button></form></article>'
    }).join('') + '</div>' : '<p class="muted mt">No materials yet. Add the first material or choose a starter template.</p>') +
    '</section></div></div>'
}
