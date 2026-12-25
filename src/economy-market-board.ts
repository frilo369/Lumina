import { currencyKey } from './currency-catalog'
import catalogMarkets from './currency-markets.json'
import { currencyIconHtml, currencyLabel, priceHtml } from './currency-view'
import { buildEconomyTable } from './economy-model'
import { categories as providerCategories, type EconomySnapshot } from './intelligence'
import { snapshotTime } from './item-insight-lines'
import type { MarketHistory } from './market'
import { TRADE_CURRENCIES, formatTriRate, sparklineSvg, type TradeCurrency } from './market-valuation'
import { amount, e, formatRelativeAge, icon } from './ui'
import { tradeSiteReference } from './references'
import { renderObservedHistory } from './economy-observed-history'
import { createEconomyPricePresenter, economyPriceBasisLabels, presentEconomyPrice } from './economy-price-presentation'

type Data = ReturnType<typeof buildEconomyTable>
type Row = Data['rows'][number]
type Sort = NonNullable<Parameters<typeof buildEconomyTable>[0]['sort']>
type SourceFilter = NonNullable<Parameters<typeof buildEconomyTable>[0]['source']>
type Category = { name: string; label: string; items: string[] }
type CatalogRow = { id: string; name: string; categoryLabel: string; source: 'catalog' }
type BoardRow = Row | CatalogRow
export interface EconomyBoardContext {
  league: string
  market?: MarketHistory
  snapshots: EconomySnapshot[]
  categories: Category[]
  pins: string[]
  base: TradeCurrency
  proxyConfigured?: boolean
}

export const defaultEconomyBoardSource = 'ninja-exchange' as const
export const economyBoard = {
  source: defaultEconomyBoardSource as SourceFilter, quote: undefined as TradeCurrency | 'auto' | undefined,
  sort: 'price' as Sort, direction: 'desc' as 'asc' | 'desc',
  selected: '', category: 'Currency', shown: 45, equipmentLevel: '', equipmentMinLevel: '', equipmentBase: '',
}
const ROW_STEP = 45
const documentedCategories = Object.entries(providerCategories)
const isEquipmentCategory = (id: string) => id.startsWith('Unique') || id === 'PrecursorTablets'
const documentedCategoryId = (label: string) =>
  documentedCategories.find(([id, name]) => categoryKey(id) === categoryKey(label) || categoryKey(name) === categoryKey(label))?.[0]
const providerCatalogGroup = new Map<string, string | null>()
for (const [id,names] of Object.entries(catalogMarkets.groups)) {
  if (!Object.hasOwn(providerCategories,id)) continue
  for (const name of names) {
    const key=currencyKey(name)
    if (!providerCatalogGroup.has(key)) providerCatalogGroup.set(key,id)
    else if (providerCatalogGroup.get(key)!==id) providerCatalogGroup.set(key,null)
  }
}
const sourceLabel: Record<BoardRow['source'], string> = {
  'ggg-completed': 'GGG Exchange',
  'ninja-exchange': 'poe.ninja Exchange',
  'ninja-stash': 'poe.ninja Listings',
  catalog: 'Local catalog',
}
const sources: readonly SourceFilter[] = ['all', 'ggg-completed', 'ninja-exchange', 'ninja-stash']
const quoteLabel: Record<TradeCurrency, string> = { 'Exalted Orb': 'Exalted', 'Chaos Orb': 'Chaos', 'Divine Orb': 'Divine' }
const standardSorts: ReadonlyArray<[Sort, string]> = [['name', 'Item'], ['price', 'Value'], ['change', '1h change'],
  ['volume', 'Volume'], ['observed', 'Source']]

export function setEconomyBoardSort(input: string) {
  const sorts: readonly Sort[] = ['name', 'price', 'change', 'volume', 'observed', 'requiredLevel', 'listings']
  if (!sorts.includes(input as Sort)) return false
  const sort = input as Sort
  economyBoard.direction = economyBoard.sort === sort ? (economyBoard.direction === 'desc' ? 'asc' : 'desc') : sort === 'name' ? 'asc' : 'desc'
  economyBoard.sort = sort
  economyBoard.shown = ROW_STEP
  return true
}
export function setEconomyBoardSource(input: string) {
  if (!sources.includes(input as SourceFilter)) return false
  economyBoard.source = input as SourceFilter
  if (input !== 'ninja-stash' && input !== 'all') resetEquipmentFilters()
  if (input === 'ninja-stash') {
    if (economyBoard.sort === 'volume') economyBoard.sort = 'listings'
  } else {
    if (economyBoard.sort === 'listings') economyBoard.sort = 'volume'
    else if (economyBoard.sort === 'requiredLevel') economyBoard.sort = 'price'
  }
  economyBoard.shown = ROW_STEP
  return true
}
export function resetEquipmentFilters() { economyBoard.equipmentLevel = ''; economyBoard.equipmentMinLevel = ''; economyBoard.equipmentBase = '' }

export function setEquipmentFilter(kind: string, input: string) {
  if ((kind === 'level' || kind === 'min-level') && (input === '' || /^\d{1,3}$/.test(input))) {
    if (kind === 'level') economyBoard.equipmentLevel = input
    else economyBoard.equipmentMinLevel = input
  } else if (kind === 'base' && input.length <= 128 && !/[\u0000-\u001f\u007f]/.test(input)) {
    economyBoard.equipmentBase = input
  } else return false
  economyBoard.shown = ROW_STEP
  return true
}
export function expandEconomyBoard() { economyBoard.shown += ROW_STEP }
export function resetEconomyBoardPage() { economyBoard.shown = ROW_STEP }

const quoteFor = (ctx: EconomyBoardContext) => economyBoard.quote === 'auto' ? ctx.base : economyBoard.quote ?? ctx.base
let previousPresenter: { result: Data; present: ReturnType<typeof createEconomyPricePresenter> } | undefined
function priceFor(ctx: EconomyBoardContext, row: Row) {
  if (economyBoard.quote !== 'auto') return presentEconomyPrice(row)
  const data = fullData(ctx)
  if (previousPresenter?.result !== data) previousPresenter = { result: data, present: createEconomyPricePresenter({
    league: ctx.league, market: ctx.market, snapshots: ctx.snapshots, quote: quoteFor(ctx),
  }) }
  return previousPresenter.present(row)
}
let previous: { ctx: EconomyBoardContext; quote: TradeCurrency; time: number; result: Data } | undefined
function fullData(ctx: EconomyBoardContext): Data {
  const quote = quoteFor(ctx)
  const time = Math.floor(Date.now() / 30000)
  if (previous?.ctx.market === ctx.market && previous?.ctx.league === ctx.league && previous.quote === quote &&
      previous.time === time && previous.ctx.snapshots.length === ctx.snapshots.length &&
      previous.ctx.snapshots.every((snap, i) => snap === ctx.snapshots[i])) return previous.result
  const result = buildEconomyTable({ league: ctx.league, quote, market: ctx.market, snapshots: ctx.snapshots })
  previous = { ctx, quote, time, result }
  return result
}

function categoryKey(value: string) { return value.toLowerCase().replace(/[^a-z\d]/g, '') }
function categoryEquals(row: Row, category: string) {
  const wanted = categoryKey(category)
  return [row.category, row.categoryLabel].some(s => categoryKey(s) === wanted)
}
function sourceMatches(row: Row) { return economyBoard.source === 'all' || row.source === economyBoard.source }
function catalogRows(ctx: EconomyBoardContext): CatalogRow[] {
  return ctx.categories.flatMap(group => group.items.map(name =>
    {
      const key=currencyKey(name)
      const category=providerCatalogGroup.get(key)
      return { id:'catalog:' + key, name, categoryLabel:category ? providerCategories[category as keyof typeof providerCategories] : group.name, source:'catalog' }
    }))
}

export function chooseEconomyBoardRow(ctx: EconomyBoardContext, id: string): BoardRow | undefined {
  return fullData(ctx).rows.find(row => row.id === id) ?? catalogRows(ctx).find(row => row.id === id)
}
export function selectedEconomyBoardRow(ctx: EconomyBoardContext, name: string): BoardRow | undefined {
  const exact = economyBoard.selected ? chooseEconomyBoardRow(ctx, economyBoard.selected) : undefined
  if (exact && (exact.source === 'catalog' || sourceMatches(exact)) && currencyKey(exact.name) === currencyKey(name)) {
    if (exact.source !== 'catalog') return exact
    // An explicit offline pick may gain an exact quote after a background refresh.
    return fullData(ctx).rows.find(row => currencyKey(row.name) === currencyKey(name) && sourceMatches(row)) ?? exact
  }
  return fullData(ctx).rows.find(row => currencyKey(row.name) === currencyKey(name) && sourceMatches(row)) ??
    catalogRows(ctx).find(row => currencyKey(row.name) === currencyKey(name))
}
function rowRank(row: Row, sort: Sort, languageVolume: string): number | undefined {
  switch (sort) {
    case 'price': return row.price
    case 'change': return row.changePct
    case 'observed': return row.observedAt
    case 'requiredLevel': return row.requiredLevel
    case 'listings': return row.listings
    case 'volume': return languageVolume === 'all' ? row.volume?.amount : row.volume?.basis === languageVolume ? row.volume.amount : undefined
    default: return undefined
  }
}
function currentVolumeBasis() {
  return economyBoard.source === 'ninja-exchange' ? 'ninja-primary' :
    economyBoard.source === 'ninja-stash' ? 'listings' :
    economyBoard.source === 'all' ? 'all' : 'completed-hour'
}
function order(rows: BoardRow[]) {
  const sign = economyBoard.direction === 'desc' ? -1 : 1
  const basis = currentVolumeBasis()
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  return rows.sort((a, b) => {
    if (economyBoard.sort === 'name') return sign * collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
    const av = a.source === 'catalog' ? undefined : rowRank(a, economyBoard.sort, basis)
    const bv = b.source === 'catalog' ? undefined : rowRank(b, economyBoard.sort, basis)
    const ap = typeof av === 'number' && Number.isFinite(av)
    const bp = typeof bv === 'number' && Number.isFinite(bv)
    if (ap !== bp) return ap ? -1 : 1
    if (economyBoard.sort === 'volume' && ap && bp && a.source !== 'catalog' && b.source !== 'catalog') {
      const basisOrder = collator.compare(a.volume?.basis ?? '', b.volume?.basis ?? '')
      if (basisOrder) return basisOrder
      const unitOrder = collator.compare(a.volume?.unit ?? '', b.volume?.unit ?? '')
      if (unitOrder) return unitOrder
    }
    const delta = ap && bp ? sign * (av! - bv!) : 0
    return delta || collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
  })
}

function shownRows(ctx: EconomyBoardContext, query: string): BoardRow[] {
  const queryWords = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const { category } = economyBoard
  const pins = new Set(ctx.pins.map(currencyKey))
  const pinned = (name: string) => pins.has(currencyKey(name))
  const all = !category || category === 'All'
  const allSearch = queryWords.length > 0 && category !== 'Pinned'
  const useEquipmentFilters = Boolean(economyBoard.equipmentLevel || economyBoard.equipmentMinLevel || economyBoard.equipmentBase)
  const maxLevel = economyBoard.equipmentLevel ? Number(economyBoard.equipmentLevel) : undefined
  const minLevel = economyBoard.equipmentMinLevel ? Number(economyBoard.equipmentMinLevel) : undefined
  const model = fullData(ctx).rows.filter(row => sourceMatches(row) && (!useEquipmentFilters ||
    row.source === 'ninja-stash' &&
    (maxLevel === undefined || row.requiredLevel !== undefined && row.requiredLevel <= maxLevel) &&
    (minLevel === undefined || row.requiredLevel !== undefined && row.requiredLevel >= minLevel) &&
    (!economyBoard.equipmentBase || row.base === economyBoard.equipmentBase)))
  const checks = (row: BoardRow) => queryWords.every(w => (row.name + ' ' + row.categoryLabel +
    (row.source === 'catalog' ? '' : ' ' + (row.base ?? '') + ' ' + (row.variant ?? ''))).toLowerCase().includes(w))
  const chosenGroup = ctx.categories.find(item => item.name === category)
  const groupItems = new Set(chosenGroup?.items.map(currencyKey) ?? [])
  const allowModel = (row: Row) => category === 'Pinned' ? pinned(row.name) :
    all || allSearch || categoryEquals(row, category) || groupItems.has(currencyKey(row.name))
  const named = new Set(model.map(row => currencyKey(row.name)))
  const isExchangeCatalog = (row: CatalogRow) => {
    const id = documentedCategoryId(row.categoryLabel)
    return !!id && !isEquipmentCategory(id)
  }
  const includeCatalog = economyBoard.source === 'all' || (economyBoard.source === 'ninja-exchange' && (allSearch || category === 'Pinned'))
  const local = includeCatalog && !useEquipmentFilters ? catalogRows(ctx).filter(row => !named.has(currencyKey(row.name)) &&
    (economyBoard.source === 'all' || isExchangeCatalog(row)) &&
    (category === 'Pinned' ? pinned(row.name) : all || allSearch || row.categoryLabel === category)) : []
  return order([...model.filter(allowModel).filter(checks), ...local.filter(checks)])
}

function categoryChoices(ctx: EconomyBoardContext) {
  const catalog = new Map(ctx.categories.map(g => [categoryKey(g.name), [g.name, g.label] as const]))
  const group = (label: string) => catalog.get(categoryKey(label)) ?? [label, label] as const
  const exchange: Array<readonly [string, string]> = []
  const equipment: Array<readonly [string, string]> = []
  for (const [id, label] of documentedCategories) {
    if (economyBoard.source === 'ninja-stash' && !isEquipmentCategory(id) ||
        (economyBoard.source === 'ninja-exchange' || economyBoard.source === 'ggg-completed') && isEquipmentCategory(id)) continue
    const choices = isEquipmentCategory(id) ? equipment : exchange
    choices.push(group(label))
    catalog.delete(categoryKey(label))
  }
  const additional = new Map(economyBoard.source === 'all' ? catalog : [])
  for (const row of fullData(ctx).rows) {
    const key = categoryKey(row.categoryLabel)
    if (sourceMatches(row) && key && !documentedCategoryId(row.categoryLabel) && !additional.has(key)) {
      additional.set(key, [row.categoryLabel, row.categoryLabel])
    }
  }
  return [
    { label: '', choices: [['All', 'All items'], ['Pinned', 'Pinned to HUD']] as ReadonlyArray<readonly [string, string]> },
    { label: 'Exchange', choices: exchange },
    { label: 'Equipment', choices: equipment },
    { label: 'Other catalog groups', choices: [...additional.values()] },
  ].filter(section => section.choices.length)
}

// Reuse Lumina's bundled atlas art where an item represents the group;
// equipment and structural groups use the same glyphs as the desktop shell.
const marketGroupArt: Record<string, string> = {
  Currency: 'Exalted Orb', Fragments: 'Victorious Fate', Abyss: 'Gnawed Jawbone',
  UncutGems: 'Uncut Skill Gem (Level 1)', LineageSupportGems: 'Uncut Support Gem (Level 1)',
  Essences: 'Greater Essence of the Body', SoulCores: 'Soul Core of Topotante',
  Idols: 'Bear Idol', Runes: 'Desert Rune', Ritual: 'Omen of Chance',
  Expedition: 'Thaumaturgic Flux (Level 5)', Delirium: 'Diluted Liquid Ire', Breach: "Xoph's Catalyst",
  Verisium: 'Verisium',
}
const marketGroupGlyph: Record<string, string> = {
  All: 'market', Pinned: 'pin', Currency: 'coins', Fragments: 'map', Abyss: 'pulse', UncutGems: 'sparkle',
  LineageSupportGems: 'star', Essences: 'flask', SoulCores: 'target', Idols: 'star', Runes: 'bolt',
  Ritual: 'clock', Expedition: 'compass', Delirium: 'flask', Breach: 'bolt', Verisium: 'shield',
  Forgemarks: 'sparkle', UniqueWeapons: 'sword', UniqueArmours: 'shield', UniqueAccessories: 'star',
  UniqueFlasks: 'flask', UniqueCharms: 'sparkle', UniqueJewels: 'bolt', UniqueSanctumRelics: 'compass',
  UniqueTablets: 'notes', PrecursorTablets: 'map',
}
function marketGroupIcon(id: string, caption: string) {
  const key = documentedCategoryId(caption) ?? documentedCategoryId(id) ?? id
  const art = marketGroupArt[key] ? currencyIconHtml(marketGroupArt[key]) : ''
  return '<span class="eco-group-icon" aria-hidden="true">' + (art || icon(marketGroupGlyph[key] ?? 'journal', 26)) + '</span>'
}

export function renderEconomyCategories(ctx: EconomyBoardContext) {
  const groups = categoryChoices(ctx)
  const name = economyBoard.category || 'All'
  const option = ([id, label]: readonly [string, string]) =>
    '<option value="' + e(id) + '"' + (name === id ? ' selected' : '') + '>' + e(label) + '</option>'
  return '<nav class="eco-board-rail" aria-label="Market categories"><h3>Market groups</h3><div class="eco-board-category-list">' +
    groups.map(({ label, choices }) => (label ? '<div class="eco-board-category-heading">' + e(label) + '</div>' : '') +
      choices.map(([id, caption]) => {
        const current = name === id
        return '<button type="button" data-focus-key="board-category-' + e(encodeURIComponent(id)) +
          '" data-action="economy-board-category:' + e(encodeURIComponent(id)) + '" aria-pressed="' + current +
          '" class="' + (current ? 'is-active' : '') + '">' + marketGroupIcon(id, caption) + '<span class="eco-group-caption">' + e(caption) + '</span></button>'
      }).join('')).join('') + '</div><label class="eco-board-category-compact"><span>Category</span><select id="economy-board-category" aria-label="Market category">' +
    groups.map(({ label, choices }) => label ? '<optgroup label="' + e(label) + '">' +
      choices.map(option).join('') + '</optgroup>' : choices.map(option).join('')).join('') + '</select></label></nav>'
}

export function renderEquipmentControls(ctx: EconomyBoardContext) {
  const stash = fullData(ctx).rows.filter(row => row.source === 'ninja-stash')
  const { category, equipmentBase, equipmentLevel, equipmentMinLevel, source } = economyBoard
  const allEquipment = ['All', 'Pinned'].includes(category)
  const chosen = stash.filter(row => allEquipment || categoryEquals(row, category))
  const available = source === 'ninja-stash' || source === 'all' && chosen.length > 0
  if (!available) return ''
  const bases = new Set((source === 'ninja-stash' ? stash : chosen).flatMap(row => row.base ? [row.base] : []))
  if (equipmentBase) bases.add(equipmentBase)
  const selected = (value: string, active: string) => value === active ? ' selected' : ''
  const options = [...bases].sort((a, b) => a.localeCompare(b)).map(base =>
    '<option value="' + e(base) + '"' + selected(base, equipmentBase) + '>' + e(base) + '</option>').join('')
  const validKnown = (source === 'ninja-stash' ? stash : chosen).some(row => row.requiredLevel !== undefined)
  return '<div class="eco-equipment-filters" role="group" aria-label="Equipment filters">' +
    '<span>' + icon('filter', 14) + 'Equipment</span>' +
    '<label>Base type<select id="economy-board-equipment-base"><option value="">Any base</option>' + options + '</select></label>' +
    '<label>Minimum required level<input type="number" min="0" max="999" step="1" inputmode="numeric" id="economy-board-equipment-min-level" ' +
    'placeholder="Any level" value="' + e(equipmentMinLevel) + '"' + (validKnown || equipmentMinLevel ? '' : ' disabled') + '></label>' +
    '<label>Maximum required level<input type="number" min="0" max="999" step="1" inputmode="numeric" id="economy-board-equipment-level" ' +
    'placeholder="Any level" value="' + e(equipmentLevel) + '"' + (validKnown || equipmentLevel ? '' : ' disabled') + '></label>' +
    (equipmentLevel || equipmentMinLevel || equipmentBase ? '<button type="button" class="button" data-action="economy-board-equipment-reset">Clear equipment filters</button>' : '') +
    '</div>'
}

export function renderEconomyBoardControls(ctx: EconomyBoardContext, query: string) {
  const quote = economyBoard.quote ?? quoteFor(ctx)
  return '<div class="eco-board-controls"><div class="search-field">' + icon('search', 16) +
    '<input type="search" id="economy-lookup-query" value="' + e(query) +
    '" aria-label="Search market items" aria-describedby="economy-lookup-hint" placeholder="Find an item"></div>' +
    '<div class="eco-board-unit" role="group" aria-label="Board denomination">' +
    '<button type="button" data-action="economy-board-quote:auto" aria-pressed="' + (quote === 'auto') +
    '" title="Show a readable, verified denomination. Sorting stays in ' + e(quoteFor(ctx)) + '.">Auto</button>' + TRADE_CURRENCIES.map(currency =>
      '<button type="button" data-action="economy-board-quote:' + e(currency) + '" aria-pressed="' + (quote === currency) +
      '" title="Show values in ' + e(currency) + '">' + e(quoteLabel[currency]) + '</button>').join('') + '</div>' +
    '<select aria-label="Market data source" id="economy-board-source">' + sources.map(source =>
      '<option value="' + e(source) + '"' + (economyBoard.source === source ? ' selected' : '') + '>' +
      e(source === 'all' ? 'All sources' : sourceLabel[source]) + '</option>').join('') +
    '</select></div>' + '<div id="economy-equipment-controls">' + renderEquipmentControls(ctx) + '</div><p id="economy-lookup-hint" class="sr-only">Search all market groups, or the selected pinned group. Use Arrow Down to visit a result. Select an item to open its details.</p>'
}

export function renderEconomyBoardHealth(ctx: EconomyBoardContext) {
  const coverage = fullData(ctx).coverage
  const available = [coverage.hasGgg ? 'GGG Exchange' : '', coverage.hasNinjaExchange ? 'poe.ninja Exchange' : '',
    coverage.hasNinjaStash ? 'poe.ninja Listings' : ''].filter(Boolean)
  const savedCategories = new Set(coverage.cachedCategories)
  const exchangeCount = documentedCategories.filter(([id]) => !isEquipmentCategory(id) && savedCategories.has(id)).length
  const equipmentCount = documentedCategories.filter(([id]) => isEquipmentCategory(id) && savedCategories.has(id)).length
  const exchangeTotal = documentedCategories.filter(([id]) => !isEquipmentCategory(id)).length
  const equipmentTotal = documentedCategories.length - exchangeTotal
  const notice = available.length ? available.join(' + ') : 'Local catalog only · no saved observations for this league'
  const needsProxy = (economyBoard.source === 'ninja-exchange' || economyBoard.source === 'ninja-stash') &&
    ctx.proxyConfigured === false && !(economyBoard.source === 'ninja-exchange' ? coverage.hasNinjaExchange : coverage.hasNinjaStash)
  return '<div class="eco-board-health"><span>' + e(ctx.league || 'No league selected') + '</span><small>' + e(notice) + '</small>' +
    (needsProxy ? '<small class="eco-board-warn">Live poe.ninja prices need an Economy proxy.</small>' +
      '<button type="button" class="button" data-action="economy-proxy-settings">Open proxy settings</button>' : '') +
    '<small title="Saved poe.ninja snapshots for the selected league, not a count of priced items">' +
    'Saved groups: ' + exchangeCount + '/' + exchangeTotal + ' exchange, ' + equipmentCount + '/' + equipmentTotal + ' equipment</small>' +
    (coverage.staleCategories.length ? '<small class="eco-board-warn">Some observations are stale</small>' : '') +
    (coverage.missingCompletedHours ? '<small class="eco-board-warn">Completed-hour gaps retained</small>' : '') +
    '</div>'
}
function marketDelta(value?: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '<span class="eco-board-blank" aria-label="Change unavailable">—</span>'
  return '<span class="' + (value > 0 ? 'is-positive' : value < 0 ? 'is-negative' : '') + '">' +
    e((value > 0 ? '+' : '') + value.toFixed(1) + '%') + '</span>'
}
function volumeLabel(row: Row) {
  if (!row.volume || !Number.isFinite(row.volume.amount)) return '<span class="eco-board-blank" aria-label="Volume unavailable">—</span>'
  const { amount: value, basis, unit } = row.volume
  const context = basis === 'completed-hour' ? 'completed hour' : 'provider volume'
  return '<span title="' + e(unit + ' · ' + context) + '">' + e(amount(value)) + '</span><small>' + e(context) + '</small>'
}
function observation(row: Row) {
  return row.observedAt && Number.isFinite(row.observedAt) ? formatRelativeAge(row.observedAt) + ' · ' + snapshotTime(row.observedAt) : 'No usable observation'
}

export function renderEconomyMarketTable(ctx: EconomyBoardContext, query: string, selectedName: string) {
  const rows = shownRows(ctx, query)
  const selected = selectedEconomyBoardRow(ctx, selectedName)
  const equipment = economyBoard.source === 'ninja-stash' || rows.length > 0 && rows.every(r => r.source === 'ninja-stash')
  const columns: ReadonlyArray<[Sort, string]> = equipment
    ? [['name', 'Equipment'], ['price', 'Value'], ['change', 'Change'], ['listings', 'Listings'],
       ['requiredLevel', 'Req. level'], ['observed', 'Source']]
    : standardSorts
  if (!rows.length) {
    const reversed = economyBoard.equipmentLevel && economyBoard.equipmentMinLevel &&
      Number(economyBoard.equipmentMinLevel) > Number(economyBoard.equipmentLevel)
    const providerCategory = !query.trim() && economyBoard.source !== 'ggg-completed' && documentedCategoryId(economyBoard.category)
    const missingSnapshot = providerCategory && !fullData(ctx).coverage.cachedCategories.includes(providerCategory)
    const message = reversed ? 'Minimum required level exceeds the maximum. Correct or clear the level range.' :
      economyBoard.equipmentLevel || economyBoard.equipmentMinLevel || economyBoard.equipmentBase
      ? 'No equipment matches these filters. Level limits exclude items whose requirement was not reported.'
      : missingSnapshot ? 'No saved poe.ninja snapshot for this category in the selected league. Use Refresh live rates with a configured Economy proxy.'
      : economyBoard.source === 'ninja-stash' && !fullData(ctx).coverage.hasNinjaStash
        ? 'No saved equipment listings for this league. Refresh with a configured Economy proxy, or choose another source.'
        : 'No matching items in this source, league and search. Choose a different source or clear the search.'
    return '<p class="eco-board-empty" role="status">' + e(message) + '</p>'
  }
  const result = rows.slice(0, economyBoard.shown)
  return '<p class="eco-board-count" role="status">' + e(rows.length.toLocaleString()) + (rows.length === 1 ? ' result' : ' results') +
    (query.trim() ? ' across matching market groups' : ' · ' + e(economyBoard.category || 'All items')) +
    (economyBoard.quote === 'auto' && economyBoard.sort === 'price' ? ' · Value order: ' + e(quoteFor(ctx)) : '') +
    (economyBoard.sort === 'volume' && currentVolumeBasis() !== 'listings' ? ' · Sorted by ' + e(currentVolumeBasis() === 'completed-hour' ? 'GGG completed-hour volume, grouped by item unit' :
      currentVolumeBasis() === 'all' ? 'volume, grouped by basis and unit' : 'provider volume') : '') + '</p>' +
    '<div class="eco-board-table-scroll" data-scroll-key="market-board-table"><table class="eco-board-table' + (equipment ? ' is-equipment' : '') + '"><caption class="sr-only">Economy observations by source</caption>' +
    '<thead><tr>' + columns.map(([sort, label]) => '<th scope="col" class="eco-col-' + sort + '"' +
      (economyBoard.sort === sort ? ' aria-sort="' + (economyBoard.direction === 'desc' ? 'descending' : 'ascending') + '"' : '') +
      '><button type="button" data-focus-key="board-sort-' + sort + '" data-action="economy-board-sort:' + sort + '"' +
      (sort === 'observed' ? ' aria-label="Source: sort by observation time"' : '') + '>' + e(label) +
      (economyBoard.sort === sort ? '<span aria-hidden="true">' + (economyBoard.direction === 'desc' ? '↓' : '↑') + '</span>' : '') +
      '</button></th>').join('') + '</tr></thead><tbody>' +
    result.map((row, idx) => {
      const active = row.id === selected?.id
      const quoted = row.source !== 'catalog' ? row : undefined
      const presented = quoted && priceFor(ctx, quoted)
      const trend = quoted?.trend && sparklineSvg(quoted.trend.points.map(point => point.value), 56, 16)
      return '<tr' + (active ? ' class="is-selected"' : '') + '><th scope="row">' +
        '<button type="button" data-board-row id="economy-row-' + idx + '" data-focus-key="board-row-' + e(encodeURIComponent(row.id)) +
        '" data-action="economy-board-pick:' + e(encodeURIComponent(row.id)) + '"' + (quoted?.variant ? ' aria-label="' + e(row.name + ', ' + quoted.variant) + '"' : '') + ' aria-current="' + String(active) + '">' +
        currencyLabel(row.name, true) + '</button><small>' + e(row.categoryLabel + (quoted?.variant ? ' · ' + quoted.variant : '')) + '</small></th>' +
        '<td class="eco-col-price">' + (presented
          ? '<span title="' + e(presented.basis) + '">' + priceHtml(formatTriRate(presented.amount) + ' ' + presented.quote, presented.quote, presented.quote) + '</span>'
          : quoted?.originalQuote ? '<span class="eco-board-blank">No ' + e(quoteFor(ctx)) + ' rate</span><small>Original: ' +
            e(formatTriRate(quoted.originalQuote.amount) + ' ' + quoted.originalQuote.currency) + '</small>'
          : '<span class="eco-board-blank">No quote</span>') + '</td>' +
        '<td class="eco-col-change"><div>' + marketDelta(quoted?.changePct) + (trend ? '<span class="eco-mini-trend" aria-hidden="true">' + trend + '</span>' : '') + '</div></td>' +
        (equipment ? '<td class="eco-col-listings">' + e(quoted?.listings ?? '—') + '</td><td class="eco-col-requiredLevel">' +
          e(quoted?.requiredLevel ?? '—') + '</td>' : '<td class="eco-col-volume">' + (quoted && quoted.source !== 'ninja-stash' ? volumeLabel(quoted) : '—') + '</td>') +
        '<td class="eco-col-observed" title="' + e(quoted ? observation(quoted) : 'Local item catalog; no price') + '">' + e(sourceLabel[row.source]) +
        (quoted?.stale ? '<small class="eco-board-warn">Stale</small>' : '') + '</td></tr>'
    }).join('') + '</tbody></table></div>' +
    (rows.length > result.length ? '<button type="button" class="button eco-board-more" data-action="economy-board-more">' +
      'Show more (' + e((rows.length - result.length).toLocaleString()) + ' remaining)</button>' : '')
}

function renderTrend(row: Row) {
  const trend = row.trend
  if (!trend) return '<p class="fine">There are not enough matching observations for a chart.</p>'
  const spark = sparklineSvg(trend.points.map(p => p.value), 320, 82)
  if (!spark) return '<p class="fine">There are not enough matching observations for a chart.</p>'
  const dated = trend.kind === 'completed-hours'
  const timestamps = trend.points.map(point => point.at).filter((at): at is number => typeof at === 'number' && Number.isFinite(at))
  return '<figure class="eco-board-trend"><div role="img" aria-label="' + e((dated ? 'Completed observations for ' : 'Provider sample movement for ') + trend.pair.item + ' versus ' + trend.pair.quote + '; missing values are gaps') +
    '">' + spark + '</div><figcaption>' + e(trend.pair.item + ' / ' + trend.pair.quote) +
    '<small>' + (dated && timestamps.length > 1 ? e(snapshotTime(timestamps[0]) + ' to ' + snapshotTime(timestamps[timestamps.length - 1])) :
      'Saved provider movement · relative, undated samples') + '</small></figcaption></figure>'
}

function officialEquipmentBuyout(ctx: EconomyBoardContext, row: Row) {
  if (row.source !== 'ninja-stash' || !/^Unique/.test(row.category) ||
      !row.name || !row.base || row.variant || !row.league || row.league !== ctx.league ||
      typeof row.corrupted !== 'boolean') return ''
  const candidates = fullData(ctx).rows.filter(other => other.source === 'ninja-stash' &&
    currencyKey(other.name) === currencyKey(row.name))
  if (candidates.some(other => other.variant || other.base !== row.base)) return ''
  const query = { query: { status: { option: 'securable' }, name: row.name, type: row.base, filters: {
    type_filters: { filters: { rarity: { option: 'unique' } } },
    misc_filters: { filters: { corrupted: { option: row.corrupted ? 'true' : 'false' } } },
  } }, sort: { price: 'asc' } }
  return tradeSiteReference(row.league) + '?q=' + encodeURIComponent(JSON.stringify(query))
}

function renderEquipmentDetail(row: Row) {
  if (row.source !== 'ninja-stash') return ''
  const metadata = row.equipment
  const evidence: ReadonlyArray<[string, readonly string[] | undefined]> = [
    ['Properties', metadata?.properties], ['Requirements', metadata?.requirements],
    ['Implicit modifiers', metadata?.implicits], ['Explicit modifiers', metadata?.explicits],
    ['Granted effects', metadata?.grants], ['Additional modifiers', metadata?.utility], ['Flavour text', metadata?.flavour],
  ]
  const lines = evidence.filter(([, entries]) => entries?.length).map(([title, entries]) =>
    '<div><h4>' + e(title) + '</h4><ul>' + entries!.map(value => '<li>' + e(value) + '</li>').join('') + '</ul></div>').join('')
  const fields: ReadonlyArray<[string, string | undefined]> = [
    ['Type', row.providerCategory], ['Base', row.base], ['Variant', row.variant],
    ['Required level', row.requiredLevel === undefined ? undefined : String(row.requiredLevel)],
    ['Cached listings', row.listings === undefined ? undefined : row.listings.toLocaleString()],
    ['Corruption', row.corrupted === undefined ? undefined : row.corrupted ? 'Corrupted' : 'Not corrupted'],
    ['Limited to', metadata?.limitedTo], ['Radius', metadata?.radius],
  ]
  return '<div class="eco-equipment-detail"><h4>Item details</h4><dl>' +
    fields.filter(([, value]) => value !== undefined).map(([label, value]) =>
      '<div><dt>' + e(label) + '</dt><dd>' + e(value) + '</dd></div>').join('') + '</dl>' +
    (lines ? '<details class="eco-equipment-facts" data-details-key="equipment-provider-facts"><summary>Properties and modifiers</summary>' +
      '<div>' + lines + '</div></details>' : '<p class="fine">This saved snapshot does not include item properties or modifiers.</p>') + '</div>'
}

export function renderEconomyBoardDetail(ctx: EconomyBoardContext, row: BoardRow | undefined, name: string) {
  if (!row) return '<section class="eco-board-item"><h3 id="economy-market-detail" tabindex="-1">Market details</h3><p class="fine">Choose an item from the market board.</p></section>'
  const quoted = row.source !== 'catalog' ? row : undefined
  const buyout = quoted && officialEquipmentBuyout(ctx, quoted)
  const presented = quoted && priceFor(ctx, quoted)
  const price = presented?.amount
  const quotedValue = presented?.quote
  const canCopy = typeof price === 'number' && quotedValue
  const isPinned = ctx.pins.some(p => currencyKey(p) === currencyKey(name))
  return '<section class="eco-board-item" data-no-poe-terms><div class="eco-board-item-head"><div><span class="eco-board-kicker">' +
    e(row.categoryLabel) + '</span><h3 id="economy-market-detail" tabindex="-1">' + currencyLabel(row.name, true) + '</h3>' +
    (quoted?.variant || quoted?.base ? '<small>' + e([quoted.base, quoted.variant].filter(Boolean).join(' · ')) + '</small>' : '') + '</div>' +
    '<button type="button" class="button" data-action="economy-pin-currency:' + e(encodeURIComponent(row.name)) + '" aria-pressed="' + isPinned +
    '" title="Pin this item to the review HUD">' + icon('pin', 14) + (isPinned ? 'Pinned' : 'Pin') + '</button></div>' +
    '<div class="eco-board-hero"><strong>' + (canCopy ? priceHtml(formatTriRate(price) + ' ' + quotedValue, quotedValue, quotedValue) : '—') + '</strong>' +
    (quoted ? marketDelta(quoted.changePct) : '') + '</div>' + (presented ? '<p class="eco-board-price-basis">Buy ' + e(presented.buy.amount + ' ' + presented.buy.name + ' for ' + formatTriRate(presented.for.amount) + ' ' + presented.for.name) + ' · ' + e(presented.basis) + '</p>' : '') + '<div class="eco-board-observation"><span>' + e(sourceLabel[row.source]) + '</span><small>' +
    e(quoted ? quoted.league + ' · ' + observation(quoted) +
      (presented?.basis === economyPriceBasisLabels['same-overview-cross'] ? ' · Converted using the same snapshot' : '') + (quoted.stale ? ' · Stale' : '') : 'No market observation in the selected league/source') + '</small></div>' +
    (!presented && quoted?.originalQuote ? '<p class="eco-board-price-basis">No verified ' + e(quoteFor(ctx)) + ' rate for this snapshot. Original: ' +
      e(formatTriRate(quoted.originalQuote.amount) + ' ' + quoted.originalQuote.currency) + '.</p>' : '') +
    (quoted?.providerPairRate ? '<p class="fine eco-board-pair">Most traded against: ' + e(quoted.providerPairRate.quote) +
      ' <span>(poe.ninja Exchange snapshot)</span></p>' : '') +
    (quoted ? renderEquipmentDetail(quoted) + renderTrend(quoted) + renderObservedHistory(quoted) : '<p class="fine">The item is available offline. Data will appear after its source offers a verified observation in this league.</p>') +
    '<div class="eco-board-detail-actions">' +
    (buyout ? '<button type="button" class="button" data-action="reference:' + e(encodeURIComponent(buyout)) + '">' +
      icon('external', 13) + 'Check instant buyouts</button>' : '') +
    (quoted?.stale ? '<button type="button" class="button" data-action="exchange-refresh-all">' +
      icon('refresh', 13) + 'Refresh observations</button>' : '') +
    (canCopy ? '<button type="button" class="button" data-action="economy-board-copy:' + e(encodeURIComponent(row.id)) + '">' +
      icon('copy', 13) + 'Copy observation</button>' : '') +
    (quoted?.source !== 'ninja-stash' ? '<button type="button" class="button" data-action="exchange-open-chart:' + e(encodeURIComponent(row.name)) + '">' +
    icon('pulse', 13) + 'Compare charts</button>' : '') + '</div></section>'
}

export function economyBoardCopy(ctx: EconomyBoardContext, id: string) {
  const row = chooseEconomyBoardRow(ctx, id)
  if (!row || row.source === 'catalog') return ''
  const presented = priceFor(ctx, row)
  if (!presented) return ''
  return row.name + (row.variant ? ' (' + row.variant + ')' : '') + ': ' + formatTriRate(presented.amount) + ' ' + presented.quote + '\n' +
    sourceLabel[row.source] + ' · ' + row.league + ' · ' + observation(row) + (row.stale ? ' · Stale observation' : '')
}
