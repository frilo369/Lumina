import { budgetCurrencies, budgetPrices, craftOddsEstimate, decodeCraftLibrary, isBudgetCurrency, updateMaterial, type CraftBudget, type CraftLibrary } from './craft-budget'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { filterCurrencyNames } from './loot-filter'
import { desktop } from './native'
import { state, view } from './state'
import { action, amount, dateHour, e, icon, panelTitle, referenceAction } from './ui'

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
export function activeCraft(): CraftBudget {
  return craftLibrary.budgets.find(b => b.id === craftLibrary.activeId) ?? craftLibrary.budgets[0]
}
export const craftView = { material: '', count: '1' }

function saveCraft() {
  try {
    localStorage.setItem(libraryKey, JSON.stringify(craftLibrary))
    localStorage.setItem(budgetKey, JSON.stringify(activeCraft()))
  } catch {
    throw new Error('Windows could not save the craft budget.')
  }
}

export function replaceCraftLibrary(next: CraftLibrary) {
  craftLibrary.activeId = next.activeId
  craftLibrary.budgets = next.budgets
  saveCraft()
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
      }
    : { id, name: name.trim().slice(0, 100) || 'New craft', league: current.league, currency: current.currency, attempts: 1, materials: [] }
  craftLibrary.budgets.push(next)
  craftLibrary.activeId = id
  saveCraft()
}

export function deleteCraftBudget() {
  if (craftLibrary.budgets.length <= 1) throw new Error('Keep at least one craft budget.')
  const index = craftLibrary.budgets.indexOf(activeCraft())
  craftLibrary.budgets.splice(index, 1)
  craftLibrary.activeId = craftLibrary.budgets[Math.min(index, craftLibrary.budgets.length - 1)].id!
  saveCraft()
}

export function saveCraftSettings(name: string, league: string, currency: string, attempts: number, hitChanceRaw?: string) {
  const hitText = (hitChanceRaw ?? '').trim()
  const hitChance = hitText ? Number(hitText) : undefined
  if (!name.trim() || name.length > 100 || league.length > 80 || !isBudgetCurrency(currency) ||
    !Number.isInteger(attempts) || attempts < 1 || attempts > 100000 ||
    (hitChance !== undefined && (!Number.isFinite(hitChance) || hitChance <= 0 || hitChance > 100))) {
    throw new Error('Check the craft name, currency, attempts, and optional hit chance (0.01–100%).')
  }
  const current = activeCraft()
  Object.assign(current, { name: name.trim(), league, currency, attempts })
  if (hitChance !== undefined) current.hitChance = hitChance
  else delete current.hitChance
  saveCraft()
}

export function addCraftMaterial(name: string, count: number, price?: number) {
  const label = name.trim()
  const current = activeCraft()
  if (!label || label.length > 100 || !Number.isInteger(count) || count < 1 || count > 100000 ||
    (price !== undefined && (!Number.isFinite(price) || price < 0 || price > 1e9))) throw new Error('Enter a material, its quantity, and an optional unit price.')
  if (current.materials.length >= 32) throw new Error('A budget can contain up to 32 material lines.')
  current.materials.push({ name: label, count, ...(price === undefined ? {} : { price: { amount: price, currency: current.currency } }) })
  saveCraft()
  craftView.material = ''
  craftView.count = '1'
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
      { name: 'Omen of Whittling', count: 1 },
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
  const current = activeCraft()
  const prices = budgetPrices(current, view.market)
  const perAttempt = prices.reduce((sum, row, i) => sum + (row ? row.unit * current.materials[i].count : 0), 0)
  const incomplete = prices.filter(row => !row).length
  const total = perAttempt * current.attempts
  return { prices, perAttempt, total, incomplete, allUnavailable: incomplete > 0 && incomplete === prices.length }
}

export function craftSummaryText() {
  const current = activeCraft()
  const { prices, perAttempt, total, incomplete, allUnavailable } = craftTotals()
  const odds = current.hitChance ? craftOddsEstimate(current.hitChance) : undefined
  const lines = [
    current.name + (current.league ? ' (' + current.league + ')' : ''),
    'Budget currency: ' + current.currency + ' · Attempts: ' + current.attempts + (current.hitChance ? ' · Hit chance: ' + current.hitChance + '%' : ''),
    ...current.materials.map((m, i) => {
      const p = prices[i]
      return '- ' + m.count + ' × ' + m.name + (p ? ' = ' + amount(m.count * p.unit) + ' ' + current.currency : ' (price unavailable)')
    }),
    allUnavailable
      ? 'Total: Price unavailable'
      : (incomplete ? 'Known cost per attempt: ' : 'Cost per attempt: ') + amount(perAttempt) + ' ' + current.currency +
        ' · ' + current.attempts + (current.attempts === 1 ? ' attempt: ' : ' attempts: ') + amount(total) + ' ' + current.currency,
    ...(odds && !allUnavailable && perAttempt > 0 ? [
      'Estimated odds (binomial): avg ' + amount(odds.average) + ' tries (~' + amount(odds.average * perAttempt) + ' ' + current.currency +
      '), 50% by ' + odds.median + ' tries (~' + amount(odds.median * perAttempt) + ' ' + current.currency +
      '), 90% by ' + odds.p90 + ' tries (~' + amount(odds.p90 * perAttempt) + ' ' + current.currency + ')',
    ] : []),
  ]
  return lines.join('\n')
}

export function craftSummary() {
  const current = activeCraft()
  const { perAttempt: subtotal, total: grandTotal, incomplete, allUnavailable } = craftTotals()
  const total = (value: number) => allUnavailable ? '<strong>Price unavailable</strong>' :
    '<strong>' + amount(value) + '</strong> ' + currencyLabel(current.currency, true)
  const canLog = Boolean(state.session && !state.session.finishedAt && !allUnavailable && grandTotal > 0)
  const odds = current.hitChance ? craftOddsEstimate(current.hitChance) : undefined
  const oddsPanel = odds && !allUnavailable && subtotal > 0
    ? '<div class="stat-list mt"><div><span>Average expected (' + e(amount(odds.average)) + ' tries)</span><b>≈ ' + e(amount(odds.average * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div>' +
      '<div><span>50% chance (' + e(odds.median.toLocaleString()) + ' tries)</span><b>≈ ' + e(amount(odds.median * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div>' +
      '<div><span>90% chance (' + e(odds.p90.toLocaleString()) + ' tries)</span><b>≈ ' + e(amount(odds.p90 * subtotal)) + ' ' + currencyLabel(current.currency, true) + '</b></div></div>' +
      '<p class="fine">Binomial estimate assuming independent attempts at ' + e(current.hitChance) + '% hit chance.</p>'
    : ''
  return '<div class="craft-summary"><article><span>' + (incomplete ? 'Known cost per attempt' : 'Cost per attempt') + '</span><div>' +
    total(subtotal) + '</div></article><article><span>' + (incomplete ? 'Known cost for ' : 'Cost for ') + current.attempts.toLocaleString() +
    (current.attempts === 1 ? ' attempt' : ' attempts') + '</span><div>' + total(grandTotal) + '</div></article></div>' +
    oddsPanel +
    (incomplete ? '<p class="callout">Price missing for ' + incomplete + ' material ' + (incomplete === 1 ? 'line' : 'lines') +
      '. Pick a league with a direct Exchange pair or enter a unit price.</p>' : '') +
    (!view.market && view.marketError ? '<p class="callout error" role="alert">' + e(view.marketError) + '</p>' : '') +
    (current.materials.length ? '<div class="actions controls">' + action('Copy budget summary', 'craft-copy', 'copy') +
      (canLog ? action('Record cost in journal', 'craft-log', 'plus') : '') +
      action('Clear materials', 'craft-clear', 'close') + '</div>' : '') +
    '<p class="fine">A saved manual price keeps its currency. Converting it to the budget currency uses a direct, completed-hour rate in the selected league.</p>'
}

export function craftMaterialMatches() {
  const query = craftView.material.trim().toLowerCase()
  if (query.length < 2 || filterCurrencyNames.some(name => name.toLowerCase() === query)) return ''
  return '<div class="actions controls">' + filterCurrencyNames.filter(name => name.toLowerCase().includes(query)).slice(0, 8).map(name =>
    '<button type="button" class="button" data-action="craft-material:' + e(encodeURIComponent(name)) + '">' +
    currencyLabel(name, true) + '</button>').join('') + '</div>'
}

export function craftPage() {
  const current = activeCraft()
  const leagues = [...new Set(view.market?.markets.map(row => row.league) ?? [])].sort()
  if (current.league && !leagues.includes(current.league)) leagues.unshift(current.league)
  const { prices, perAttempt } = craftTotals()
  return '<section class="tool-banner craft-banner"><div><h1>Crafting Bench</h1><p>Price the materials for an attempt and set a budget before spending.</p></div>' +
    (desktop ? action(view.marketBusy ? 'Loading snapshots…' : 'Load Exchange rates', 'market', 'refresh') : '') + '</section>' +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('flask', 'Craft budget') +
    '<div class="tool-controls"><label>Saved budget<select id="craft-budget-select">' + craftLibrary.budgets.map(row =>
      '<option value="' + e(row.id) + '"' + (row.id === current.id ? ' selected' : '') + '>' + e(row.name) + '</option>').join('') +
    '</select></label><div class="actions">' + action('New', 'craft-budget-new', 'plus') + action('Duplicate', 'craft-budget-clone', 'copy') +
    (craftLibrary.budgets.length > 1 ? action('Delete', 'craft-budget-delete', 'close') : '') + '</div></div>' +
    '<form id="craft-plan-form" class="mt"><label class="field" for="craft-name">Item or goal</label><input id="craft-name" name="name" maxlength="100" required value="' +
    e(current.name) + '"><div class="tool-controls mt"><label>Exchange league<select name="league"><option value="">Manual pricing only</option>' +
    leagues.map(league => '<option' + (current.league === league ? ' selected' : '') + '>' + e(league) + '</option>').join('') +
    '</select></label><label>Budget currency<select name="currency" class="currency-select">' + selectedCurrencyContent +
    budgetCurrencies.map(name => currencyOption(name, name, current.currency, '', true)).join('') +
    '</select></label><label>Attempts<input type="number" name="attempts" required min="1" max="100000" value="' + current.attempts +
    '"></label><label>Hit chance % (optional)<input type="number" name="hitChance" min="0.01" max="100" step="any" placeholder="e.g. 5" value="' +
    e(current.hitChance ?? '') + '"></label><button type="submit" class="button">' + icon('check', 16) + 'Apply budget</button></div></form><div id="craft-summary" class="tool-divider">' +
    craftSummary() + '</div><div class="actions controls">' + action('Find bases and affixes', 'database-find:' +
      encodeURIComponent(current.name === 'New craft' ? '' : current.name), 'search') +
    referenceAction('PoE2DB crafting reference', 'https://poe2db.tw/us/Crafting') + '</div></section><section class="panel">' +
    panelTitle('market', 'Materials per attempt') +
    '<p class="fine">Starter templates</p><div class="quick-chips" role="group" aria-label="PoE2 craft starter templates">' +
    craftTemplates.map(template => '<button type="button" class="chip" data-action="craft-template:' + e(template.id) + '">' + e(template.label) + '</button>').join('') + '</div>' +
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
        '<form class="tool-controls" data-craft-material="' + index + '"><label>Quantity<input name="count" type="number" min="1" max="100000" required value="' +
        material.count + '"></label><label>Unit price <input name="price" type="number" min="0" max="1000000000" step="any" value="' +
        e(material.price?.currency === current.currency ? material.price.amount : '') + '" placeholder="' +
        (material.price && material.price.currency !== current.currency ? 'Replace saved price' : 'Use market') + '"></label><button type="submit" class="button">Update</button>' +
        '<button type="button" class="icon-button" aria-label="' + e('Remove ' + material.name) + '" data-action="craft-remove:' + index + '">' +
        icon('close', 16) + '</button></form></article>'
    }).join('') + '</div>' : '<p class="muted mt">Add any item or currency you expect to consume in each attempt.</p>') +
    '<form id="craft-material-form" class="tool-divider"><label class="field" for="craft-material-name">Add a material</label><input id="craft-material-name" ' +
    'name="name" maxlength="100" required placeholder="Base, orb, essence…" value="' + e(craftView.material) +
    '"><div id="craft-material-matches">' + craftMaterialMatches() + '</div>' +
    '<div class="tool-controls mt"><label>Quantity<input id="craft-material-count" name="count" type="number" min="1" max="100000" required value="' + e(craftView.count) + '"></label>' +
    '<label>Manual unit price<input name="price" type="number" min="0" max="1000000000" step="any" placeholder="Use market"></label>' +
    '<button type="submit" class="button primary">' + icon('plus', 16) + 'Add material</button></div><p class="fine">Manual prices are in ' +
    currencyLabel(current.currency, true) + ' per unit.</p></form></section></div>'
}
