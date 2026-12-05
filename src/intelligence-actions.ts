import { native } from './native'
import { effectiveEconomySource, intel, isStale, itemQuantity, preferences, priceCategory, priceLookup, quoteFor, savePreferences, type EconomySnapshot, type ItemMarket, type PobImport, type PobScenario, type PobSet, type PobValue } from './intelligence'
import { safeItem } from './ui'
import { loadItem, readItemMarket } from './item-insight'

let itemRequest = 0
let priceRevision = 0

let inspectedKey = ''
function itemKey(raw: string) { return [raw, preferences.proxy, preferences.league].join('\0') }

export async function enrichItem(raw: string, refresh: () => void) {
  const key = itemKey(raw)
  if (!raw || key === inspectedKey) return
  inspectedKey = key
  const token = ++itemRequest
  const previousPrice = priceRevision
  const result = await loadItem(raw, { proxy: preferences.proxy, league: preferences.league })
  if (token === itemRequest) {
    if (result && previousPrice !== priceRevision && intel.item?.raw === raw) result.market = intel.item.market
    intel.item = result
    refresh()
  }
}

export function invalidateItem() { inspectedKey = ''; itemRequest++; intel.item = undefined }

export async function refreshItemPrice(raw: string, refresh: () => void) {
  const item = safeItem(raw)
  const lookup = item && priceLookup(item)
  const proxy = effectiveEconomySource(preferences.proxy)
  if (!item || !lookup || !lookup.name || intel.itemPriceBusy) return
  const token = itemRequest
  let league = preferences.league
  const currentScope = () => token === itemRequest && proxy === effectiveEconomySource(preferences.proxy)
  const current = () => currentScope() && league === preferences.league
  const apply = (market: ItemMarket) => {
    if (!current()) return
    const previous = intel.item?.raw === raw ? intel.item : undefined
    priceRevision++
    inspectedKey = itemKey(raw)
    intel.item = { ...previous, raw, market }
  }
  intel.itemPriceBusy = true
  refresh()
  try {
    if (!league) {
      const leagues = await native.marketLeagues(proxy, true)
      if (!currentScope()) return
      league = preferences.league || leagues[0]?.id || ''
      if (league && !preferences.league) {
        preferences.league = league
        savePreferences()
      }
      intel.leagues = leagues
      inspectedKey = itemKey(raw)
    }
    apply(await readItemMarket(item, { proxy, league }, true))
  } catch (error) {
    apply({ status: 'unavailable', category: lookup.category, league, warning: String(error) })
  } finally {
    intel.itemPriceBusy = false
    refresh()
  }
}

let economyRequest = 0
export async function loadEconomy(online: boolean, refresh: () => void, select?: string) {
  if (intel.economyBusy && online) return
  const request = ++economyRequest
  const config = effectiveEconomySource(preferences.proxy)
  const category = preferences.category
  let changed = online
  if (online) {
    intel.economyBusy = true
    intel.economyError = ''
    refresh()
  }
  try {
    const leagues = await native.marketLeagues(config, online).catch(error => {
      if (online) throw error
      return []
    })
    if (request !== economyRequest || effectiveEconomySource(preferences.proxy) !== config || preferences.category !== category) return
    if (leagues.length || intel.leagues.length) {
      intel.leagues = leagues
      changed = true
    }
    let fetchPrices = online
    if (online) {
      if (!preferences.league) {
        preferences.league = leagues[0]?.id ?? ''
        savePreferences()
        invalidateItem()
      } else if (!leagues.some(row => row.id === preferences.league)) {
        fetchPrices = false
        intel.economyError = 'This league is absent from the current feed. Saved estimates remain available.'
      }
    }
    const league = preferences.league
    if (!league) return
    const data = await native.marketSnapshot(config, league, category, fetchPrices)
    if (request === economyRequest && effectiveEconomySource(preferences.proxy) === config && preferences.league === league && preferences.category === category) {
      intel.economy = data ?? undefined
      intel.selectedPrice = data?.quotes.some(row => row.id === (select ?? intel.selectedPrice)) ? select ?? intel.selectedPrice : ''
      if (online) invalidateItem()
      changed = true
    }
  } catch (error) {
    if (online && request === economyRequest && effectiveEconomySource(preferences.proxy) === config && preferences.category === category) intel.economyError = String(error)
  } finally {
    if (online) intel.economyBusy = false
    if (online || (changed && request === economyRequest)) refresh()
  }
}

export async function runPob(work: () => Promise<void>, refresh: () => void) {
  if (intel.characterBusy) return
  intel.characterBusy = true
  intel.characterError = ''
  refresh()
  try { await work() }
  catch (error) { intel.characterError = String(error instanceof Error ? error.message : error) }
  finally { intel.characterBusy = false; refresh() }
}

function saveCharacter(result: PobImport, name: string) {
  const previous = preferences.characters.find(row => row.id === result.id)
  const label = name.trim().slice(0, 80) || previous?.name || [result.report.ascendancy || result.report.class || 'PoB2 build',
    result.report.level ? 'Lv. ' + result.report.level : ''].filter(Boolean).join(' · ')
  if (!previous && preferences.characters.length >= 30) throw new Error('The library holds up to 30 character builds.')
  if (previous) previous.name = label
  else preferences.characters.push({ id: result.id, name: label })
  preferences.character = result.id
  intel.report = { id: result.id, data: result.report }
  intel.compare = undefined
  intel.compareBuild = undefined
  intel.comparisonSlot = ''
  intel.scenario = undefined
  intel.scenarioDrafts = {}
  savePreferences()
}

export async function importCharacter(text: string, name = '') {
  saveCharacter(await native.importPob(text), name)
}

export async function createCharacter(data: FormData) {
  if (preferences.characters.length >= 30) throw new Error('The library holds up to 30 character builds.')
  const result = await native.newPob(String(data.get('class') ?? ''), Number(data.get('level')))
  saveCharacter(result, String(data.get('name') ?? ''))
}

export async function saveVariant(name: string) {
  const preview = intel.scenario
  if (!preview || preview.id !== preferences.character) throw new Error('Preview a change first.')
  if (!name.trim()) throw new Error('Enter a name for this variant.')
  if (preferences.characters.length >= 30) throw new Error('The library holds up to 30 character builds.')
  const result = await native.savePobVariant(preview.id, preview.change)
  if (result.id === preview.id) throw new Error('This variant is identical to the original build.')
  saveCharacter(result, name)
}

export async function readCharacter() {
  const id = preferences.character
  if (!id || intel.report?.id === id) return
  const data = await native.calculatePob(id)
  if (preferences.character === id) intel.report = { id, data }
}

export async function compareCharacter(raw: string, slot: string) {
  const id = preferences.character
  if (!id || !slot || !raw) throw new Error('Choose a character and equipment slot first.')
  const item = safeItem(raw)
  if (!item || item.flags.includes('Unidentified')) throw new Error('Identify the candidate before comparing it in PoB2.')
  const data = await native.calculatePob(id, raw, slot)
  if (preferences.character === id) intel.compare = { id, raw, slot, data }
}

export async function compareSavedBuild(otherId: string) {
  const id = preferences.character
  if (!id || !otherId || id === otherId) throw new Error('Choose a different saved build to compare.')
  const data = await native.calculatePob(otherId)
  if (preferences.character === id) intel.compareBuild = { id, otherId, data }
}

export async function simulateCharacter(data: FormData) {
  const id = preferences.character
  if (!id) throw new Error('Choose a character build.')
  const kind = data.get('kind')
  let scenario: PobScenario
  if (kind === 'gem') {
    const [group, index] = String(data.get('gem')).split(':').map(Number)
    scenario = { kind, group, index, level: Number(data.get('level')), quality: Number(data.get('quality')), enabled: data.has('enabled') }
  } else if (kind === 'passive') {
    scenario = { kind, node: Number(data.get('node')), allocate: data.get('operation') === 'allocate' }
  } else if (kind === 'config') {
    scenario = { kind: 'config', enemy: String(data.get('enemy')), power: data.has('power'), frenzy: data.has('frenzy'), endurance: data.has('endurance') }
  } else if (kind === 'settings') {
    const report = intel.report?.id === id ? intel.report.data : undefined
    const setting = report?.settings.find(option => option.key === data.get('setting'))
    if (!setting) throw new Error('Choose a configuration option.')
    const raw = String(data.get('value') ?? '')
    let value: PobValue | undefined
    if (raw !== '') {
      if (setting.kind === 'list') value = setting.choices?.[Number(raw)]?.value
      else if (setting.kind === 'check') value = raw === 'on'
      else value = setting.kind === 'text' ? raw : Number(raw)
    }
    scenario = { kind, changes: [{ key: setting.key, value }] }
  } else if (kind === 'set') {
    scenario = { kind, section: String(data.get('section')) as PobSet, id: Number(data.get('set')) }
  } else if (kind === 'skill') {
    scenario = { kind, group: Number(data.get('group')) }
  } else if (kind === 'add_gem') {
    scenario = { kind, id: String(data.get('gem-id') ?? ''), group: Number(data.get('group')) || undefined,
      level: Number(data.get('level')), quality: Number(data.get('quality')) }
  } else if (kind === 'ascendancy') {
    scenario = { kind, id: Number(data.get('ascendancy')) }
  } else if (kind === 'gear') {
    const item = safeItem(String(data.get('item') ?? ''))
    if (!item || item.flags.includes('Unidentified')) throw new Error('Paste an identified item copied from PoE2.')
    scenario = { kind, slot: String(data.get('slot') ?? ''), item: item.raw }
  } else if (kind === 'level') {
    scenario = { kind, level: Number(data.get('level')) }
  } else {
    throw new Error('Choose a what-if change.')
  }
  intel.scenarioDrafts = { ...intel.scenarioDrafts, [scenario.kind]: scenario }
  intel.scenario = undefined
  const report = await native.simulatePob(id, scenario)
  if (preferences.character === id) intel.scenario = { id, data: report, change: scenario }
}

export async function priceBuild() {
  const { character, league } = preferences
  const proxy = effectiveEconomySource(preferences.proxy)
  const report = intel.report?.id === character ? intel.report?.data : undefined
  if (!report || !league) return 'Select a character and load prices for its league in Exchange.'
  const pricedSlots = report.equipment.filter(row => row.rarity.toLowerCase() === 'unique')
  const byCategory = new Map<string, Promise<EconomySnapshot | null>>()
  const totals = new Map<string, number>()
  let counted = 0
  const now = Date.now()
  for (const gear of pricedSlots) {
    const match = ['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets']
    for (const category of match) {
      let load = byCategory.get(category)
      if (!load) {
        load = native.marketSnapshot(proxy, league, category, false).catch(() => null)
        byCategory.set(category, load)
      }
      const snapshot = await load
      if (!snapshot || isStale(snapshot, now)) continue
      const estimate = quoteFor({ name: gear.name, base: gear.base, rarity: 'Unique', flags: gear.corrupted ? ['Corrupted'] : [] }, snapshot)
      if (!estimate) continue
      totals.set(snapshot.primary_name, (totals.get(snapshot.primary_name) ?? 0) + estimate.quote.price)
      counted++
      break
    }
  }
  if (character !== preferences.character || proxy !== effectiveEconomySource(preferences.proxy) || league !== preferences.league) {
    return 'The character or market changed. Estimate the build again.'
  }
  if (!counted) return 'No fresh, exact prices for this build’s equipped items in the saved league snapshots.'
  return { totals, detail: ' across ' + counted + ' of ' + report.equipment.length + ' equipped items in ' + league + '. Partial market estimate.' }
}
