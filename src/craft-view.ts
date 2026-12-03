import { budgetCurrencies, budgetPrices, decodeCraftBudget, isBudgetCurrency, updateMaterial } from './craft-budget'
import { currencyLabel, currencyOption, selectedCurrencyContent } from './currency-view'
import { filterCurrencyNames } from './loot-filter'
import { desktop } from './native'
import { view } from './state'
import { action, amount, dateHour, e, icon, panelTitle, referenceAction } from './ui'

const budgetKey = 'lumina.craft-budget.v1'
export const craft = decodeCraftBudget(localStorage.getItem(budgetKey))
export const craftView = { material: '', count: '1' }

function saveCraft() {
  localStorage.setItem(budgetKey, JSON.stringify(craft))
}

export function saveCraftSettings(name: string, league: string, currency: string, attempts: number) {
  if (!name.trim() || name.length > 100 || league.length > 80 || !isBudgetCurrency(currency) ||
    !Number.isInteger(attempts) || attempts < 1 || attempts > 100000) throw new Error('Check the craft name, currency, and number of attempts.')
  Object.assign(craft, { name: name.trim(), league, currency, attempts })
  saveCraft()
}

export function addCraftMaterial(name: string, count: number, price?: number) {
  const label = name.trim()
  if (!label || label.length > 100 || !Number.isInteger(count) || count < 1 || count > 100000 ||
    (price !== undefined && (!Number.isFinite(price) || price < 0 || price > 1e9))) throw new Error('Enter a material, its quantity, and an optional unit price.')
  if (craft.materials.length >= 32) throw new Error('A budget can contain up to 32 material lines.')
  craft.materials.push({ name: label, count, ...(price === undefined ? {} : { price: { amount: price, currency: craft.currency } }) })
  saveCraft()
  craftView.material = ''
  craftView.count = '1'
}

export function setCraftMaterial(index: number, count: number, price: string) {
  const material = craft.materials[index]
  if (!material) throw new Error('Check the material quantity and optional price.')
  craft.materials[index] = updateMaterial(material, count, price, craft.currency)
  saveCraft()
}

export function removeCraftMaterial(index: number) {
  if (!craft.materials[index]) return
  craft.materials.splice(index, 1)
  saveCraft()
}

export function craftSummary() {
  const prices = budgetPrices(craft, view.market)
  const subtotal = prices.reduce((sum, row, i) => sum + (row ? row.unit * craft.materials[i].count : 0), 0)
  const incomplete = prices.filter(row => !row).length
  const total = (value: number) => incomplete > 0 && incomplete === prices.length ? '<strong>Price unavailable</strong>' :
    '<strong>' + amount(value) + '</strong> ' + currencyLabel(craft.currency, true)
  return '<div class="craft-summary"><article><span>' + (incomplete ? 'Known cost per attempt' : 'Cost per attempt') + '</span><div>' +
    total(subtotal) + '</div></article><article><span>' + (incomplete ? 'Known cost for ' : 'Cost for ') + craft.attempts.toLocaleString() +
    (craft.attempts === 1 ? ' attempt' : ' attempts') + '</span><div>' + total(subtotal * craft.attempts) + '</div></article></div>' +
    (incomplete ? '<p class="callout">Price missing for ' + incomplete + ' material ' + (incomplete === 1 ? 'line' : 'lines') +
      '. Pick a league with a direct Exchange pair or enter a unit price.</p>' : '') +
    (!view.market && view.marketError ? '<p class="callout error" role="alert">' + e(view.marketError) + '</p>' : '') +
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
  const leagues = [...new Set(view.market?.markets.map(row => row.league) ?? [])].sort()
  if (craft.league && !leagues.includes(craft.league)) leagues.unshift(craft.league)
  const prices = budgetPrices(craft, view.market)
  return '<section class="tool-banner craft-banner"><div><h1>Crafting Bench</h1><p>Price the materials for an attempt and set a budget before spending.</p></div>' +
    (desktop ? action(view.marketBusy ? 'Loading snapshots…' : 'Load Exchange rates', 'market', 'refresh') : '') + '</section>' +
    '<div class="tool-columns mt"><section class="panel">' + panelTitle('flask', 'Craft budget') +
    '<form id="craft-plan-form"><label class="field" for="craft-name">Item or goal</label><input id="craft-name" name="name" maxlength="100" required value="' +
    e(craft.name) + '"><div class="tool-controls mt"><label>Exchange league<select name="league"><option value="">Manual pricing only</option>' +
    leagues.map(league => '<option' + (craft.league === league ? ' selected' : '') + '>' + e(league) + '</option>').join('') +
    '</select></label><label>Budget currency<select name="currency" class="currency-select">' + selectedCurrencyContent +
    budgetCurrencies.map(name => currencyOption(name, name, craft.currency, '', true)).join('') +
    '</select></label><label>Attempts<input type="number" name="attempts" required min="1" max="100000" value="' + craft.attempts +
    '"></label><button type="submit" class="button">' + icon('check', 16) + 'Apply budget</button></div></form><div id="craft-summary" class="tool-divider">' +
    craftSummary() + '</div><div class="actions controls">' + action('Find bases and affixes', 'database-find:' +
      encodeURIComponent(craft.name === 'New craft' ? '' : craft.name), 'search') +
    referenceAction('PoE2DB crafting reference', 'https://poe2db.tw/us/Crafting') + '</div></section><section class="panel">' +
    panelTitle('market', 'Materials per attempt') + (craft.materials.length ? '<div class="craft-materials">' + craft.materials.map((material, index) => {
      const price = prices[index]
      const detail = price?.source === 'exchange' ? 'Historical · ' + dateHour(price.hour) :
        price?.source === 'manual-exchange' ? 'Manual price converted · ' + dateHour(price.hour) :
        price?.source === 'manual' ? 'Manual price' : price ? 'Budget currency' : material.price ? 'Conversion unavailable' : 'Price unavailable'
      return '<article><div class="craft-row-heading"><strong>' + currencyLabel(material.name) + '</strong><small>' + e(detail) +
        (price ? ' · ' + amount(material.count * price.unit) + ' ' + currencyLabel(craft.currency, true) : '') +
        (material.price && material.price.currency !== craft.currency ? ' · Saved manual price ' + amount(material.price.amount) + ' ' +
          currencyLabel(material.price.currency, true) : '') + '</small></div>' +
        '<form class="tool-controls" data-craft-material="' + index + '"><label>Quantity<input name="count" type="number" min="1" max="100000" required value="' +
        material.count + '"></label><label>Unit price <input name="price" type="number" min="0" max="1000000000" step="any" value="' +
        e(material.price?.currency === craft.currency ? material.price.amount : '') + '" placeholder="' +
        (material.price && material.price.currency !== craft.currency ? 'Replace saved price' : 'Use market') + '"></label><button type="submit" class="button">Update</button>' +
        '<button type="button" class="icon-button" aria-label="' + e('Remove ' + material.name) + '" data-action="craft-remove:' + index + '">' +
        icon('close', 16) + '</button></form></article>'
    }).join('') + '</div>' : '<p class="muted">Add any item or currency you expect to consume in each attempt.</p>') +
    '<form id="craft-material-form" class="tool-divider"><label class="field" for="craft-material-name">Add a material</label><input id="craft-material-name" ' +
    'name="name" maxlength="100" required placeholder="Base, orb, essence…" value="' + e(craftView.material) +
    '"><div id="craft-material-matches">' + craftMaterialMatches() + '</div>' +
    '<div class="tool-controls mt"><label>Quantity<input id="craft-material-count" name="count" type="number" min="1" max="100000" required value="' + e(craftView.count) + '"></label>' +
    '<label>Manual unit price<input name="price" type="number" min="0" max="1000000000" step="any" placeholder="Use market"></label>' +
    '<button type="submit" class="button primary">' + icon('plus', 16) + 'Add material</button></div><p class="fine">Manual prices are in ' +
    currencyLabel(craft.currency, true) + ' per unit.</p></form></section></div>'
}
