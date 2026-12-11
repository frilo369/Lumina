import { currencyGroups, currencyKey, currencyPatch } from './currency-catalog'
import { currencyLabel } from './currency-view'
import { budgetCurrencies } from './craft-budget'
import { marketIdByName, pairHistory } from './market'
import { desktop, native } from './native'
import { view } from './state'
import { action, amount, dateHour, e, referenceAction } from './ui'

const newCores = 'New Soul Cores · 0.5.5'
const added = new Set([
  ...'Abundance Automation Malediction Munitions Quaking Radiance Rallying Rippling Severing Snares Squalls Targeting Thundering'
    .split(' ').map(effect => "Jiquani's Soul Core of " + effect),
  ...['Devotion', 'Alacrity', 'Inoculation', 'Vitality'].map(effect => "Atziri's Soul Core of " + effect),
])
const items = currencyGroups.flatMap(([group, rows]) => rows.map(([name]) => ({ group, name, key: currencyKey(name) })))
  .sort((a, b) => a.name.localeCompare(b.name))
const directoryNames = new Map(items.map(row => [row.key, row.name]))
const patchNotes = 'https://www.pathofexile.com/forum/view-thread/'

export const directory = { open: false, query: '', group: '', selected: 'Divine Orb', quantity: '1' }
export function directoryName(name: string) { return directoryNames.get(currencyKey(name)) }

export function directoryPair(currency: string) {
  const from = marketIdByName(view.market, view.league, directory.selected)
  const to = marketIdByName(view.market, view.league, currency)
  if (!view.market || !from || !to) return
  const latest = pairHistory(view.market.markets, view.league, from, to).at(-1)
  if (latest) return { from, to, latest }
}

function matches() {
  const words = currencyKey(directory.query).split(' ')
  return items.filter(row => (!directory.group || (directory.group === newCores ? added.has(row.name) : row.group === directory.group)) &&
    words.every(word => row.key.includes(word)))
}

function options() {
  const results = matches()
  if (!results.some(row => row.name === directory.selected)) directory.selected = results[0]?.name ?? ''
  return results.map(row => '<option' + (row.name === directory.selected ? ' selected' : '') + '>' + e(row.name) + '</option>').join('')
}

function leaguePicker() {
  const leagues = [...new Set(view.market?.markets.map(row => row.league))].sort()
  return leagues.length ? '<label>League<select id="directory-league">' + leagues.map(name =>
    '<option' + (name === view.league ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>' : ''
}

export function stackValue() {
  const quantity = Number(directory.quantity)
  if (!Number.isSafeInteger(quantity) || quantity < 1) return '<p class="fine">Enter a positive whole number of items.</p>'
  const face = budgetCurrencies.find(currency => currency === directory.selected)
  const faceValue = face ? '<li><span class="directory-stack-amount">' + amount(quantity) + ' ' + currencyLabel(face) + '</span><span class="directory-stack-meta">Face value</span></li>' : ''
  const prices = budgetCurrencies.flatMap(currency => {
    const pair = directoryPair(currency)
    if (!pair) return []
    const { hour, rate } = pair.latest
    return ['<li><span class="directory-stack-amount">≈ ' + amount(rate * quantity) + ' ' + currencyLabel(currency) + '</span>' +
      '<span class="directory-stack-meta"><small>' + e(dateHour(hour)) + '</small>' +
      action('View ' + currency + ' pair', 'directory-pair:' + encodeURIComponent(currency), 'arrow') + '</span></li>']
  })
  return (faceValue || prices.length ? '<ul class="directory-stack-list">' + faceValue + prices.join('') + '</ul>' : '') +
    (!view.market || !view.league ? '<p class="fine">Load Exchange rates to value this stack.</p>' : prices.length ?
      '<p class="fine">GGG Currency Exchange · Direct completed-hour trades in ' + e(view.league) + '.</p>' :
      '<p class="fine">No direct conversion to Exalted, Divine or Chaos Orbs in the saved hours for ' + e(view.league) + '.</p>')
}

function details() {
  const name = directory.selected
  if (!name) return '<p class="muted">No matching items. Try another group or name.</p>'
  return '<h2 class="directory-item-title">' + currencyLabel(name, true) + '</h2><div id="directory-facts"></div>' +
    '<h3 class="mt">Stack value</h3><div class="tool-controls">' + leaguePicker() +
    '<label>Item count<input id="directory-quantity" type="number" min="1" step="1" value="' + e(directory.quantity) + '"></label></div>' +
    '<div id="directory-value" aria-live="polite">' + stackValue() + '</div><div class="actions controls">' +
    action('Tri-currency lookup', 'economy-lookup-open:' + encodeURIComponent(name), 'market') +
    action('Use in Crafting Bench', 'directory-craft', 'flask') + action('Find in Game Database', 'database-find:' + encodeURIComponent(name), 'search') + '</div>'
}

const facts = new Map<string, string[]>()
let revision = 0
export async function loadDirectoryFacts() {
  const serial = ++revision
  const panel = document.getElementById('directory-facts')
  const name = directory.selected
  if (!panel || !desktop || !name) return
  try {
    if (!facts.has(name)) {
      const result = await native.catalogInspect({ base: name, rarity: 'Currency', modifiers: [], standard_equipment: false })
      facts.set(name, result.base?.facts ?? [])
    }
    if (serial !== revision || !panel.isConnected) return
    const rows = facts.get(name)!
    panel.innerHTML = rows.length ? '<ul class="mod-list">' + rows.map(row => '<li>' + e(row) + '</li>').join('') + '</ul>' :
      '<p class="fine">No exact item description in the bundled catalog.</p>'
  } catch {
    if (serial === revision && panel.isConnected) panel.textContent = 'Local item details are unavailable.'
  }
}

export function updateDirectory(filter: boolean) {
  const list = document.getElementById('directory-item')
  const panel = document.getElementById('directory-details')
  if (!list || !panel) return
  if (filter) list.innerHTML = options()
  panel.innerHTML = details()
  void loadDirectoryFacts()
}

export function currencyDirectory() {
  const list = options()
  return '<div class="tool-columns directory-grid"><section class="panel"><h2>Currency directory</h2><p class="fine">PoE2 ' + e(currencyPatch) +
    ' · ' + items.length + ' currencies and exchange items</p><div class="tool-controls mt"><label>Group<select id="directory-group">' +
    ['', newCores, ...currencyGroups.map(([group]) => group)].map(group => '<option value="' + e(group) + '"' +
      (group === directory.group ? ' selected' : '') + '>' + e(group || 'All groups') + '</option>').join('') +
    '</select></label><label>Search by name<input id="directory-query" type="search" maxlength="100" value="' + e(directory.query) +
    '"></label></div><label class="field" for="directory-item">Matching items</label><select id="directory-item" data-scroll-key="directory-item" size="10">' + list +
    '</select></section><section id="directory-details" class="panel" data-scroll-key="directory-details">' + details() + '</section></div>' +
    '<section class="panel mt directory-patch-notes"><h2>Currency changes in 0.5.5</h2><div><h3>Trial of Chaos</h3>' +
    '<p>Compare the socket effects of the 17 new Soul Cores before committing one to gear. Completed trials now reward currency and Soul Cores.</p><div class="actions controls">' +
    action('Browse new Soul Cores', 'directory-feature:cores', 'search') + referenceAction('0.5.5 notes', patchNotes + '4000864') +
    '</div></div><div><h3>Expedition</h3><p>Farrow can use Verisium from Expedition stash tabs after the 0.5.5c fix. ' +
    'Patch 0.5.5h fixed lost Runeforging unlocks on certain Hardcore and solo self-found migrations outside Runes of Aldur.</p><div class="actions controls">' +
    action('Browse Expedition materials', 'directory-feature:expedition', 'search') + referenceAction('0.5.5c notes', patchNotes + '4006357') +
    referenceAction('0.5.5h notes', patchNotes + '4016665') + '</div></div><div><h3>Ritual</h3>' +
    '<p>Forbidden Rites can award Sacred Blooms, which add the Viridian Wildwood to a cluster of Atlas maps. Patch 0.5.5c corrected repeated cost changes to deferred rewards when rerolling Favours within one area.</p><div class="actions controls">' +
    action('View Sacred Bloom', 'exchange-find:Sacred%20Bloom', 'search') +
    action('Browse Ritual items', 'directory-feature:ritual', 'search') + referenceAction('0.5.5c Ritual fix', patchNotes + '4006357') + '</div></div></section>'
}

export function selectCurrencyGroup(feature: string) {
  directory.group = feature === 'cores' ? newCores : feature === 'expedition' ? 'Expedition' : 'Ritual'
  directory.query = ''
  directory.selected = ''
}
