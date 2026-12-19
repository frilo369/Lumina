import { readFile, rename, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { economyProxy, exchange } from '../services/economy-proxy.mjs'

// Snapshot item identities only. Prices always come from the player's selected league.
const leagues = [...new Set(process.argv.slice(2))]
if (!leagues.length) throw new Error('Pass one or more economy league names, for example "Conquerors of Wraeclast" Standard.')
const source = new URL('../src/currency-data.json', import.meta.url)
const { patch, groups: atlas } = JSON.parse(await readFile(source, 'utf8'))
const target = new URL('../src/currency-markets.json', import.meta.url)
let previous = null
try {
  const existing = JSON.parse(await readFile(target, 'utf8'))
  if (existing?.patch === patch && existing.groups && typeof existing.groups === 'object') previous = existing.groups
} catch { /* Build a fresh index when no matching patch file exists. */ }
const server = economyProxy({ contact: 'https://github.com/frilo369' })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const groups = {}
  const emptyCategories = []
  for (const category of [...exchange].sort()) {
    const names = new Set(Array.isArray(previous?.[category]) ? previous[category] : [])
    let observed = 0
    for (const league of leagues) {
      const query = new URLSearchParams({ league, category })
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/v1/prices?' + query)
      if (!response.ok) throw new Error(league + ' / ' + category + ': HTTP ' + response.status)
      const data = await response.json()
      const items = new Map([...(data.core.items ?? []), ...(data.items ?? [])].map(item => [item.id, item.name]))
      for (const row of data.lines) {
        const name = row.name ?? items.get(row.id)
        if (name && Number.isFinite(row.primaryValue) && row.primaryValue > 0) {
          names.add(name)
          observed++
        }
      }
    }
    if (!observed) {
      emptyCategories.push(category)
      console.warn('No quotes for ' + category + '. Only offline identities will be available.')
    }
    groups[category] = [...names].sort()
  }
  if (emptyCategories.length >= exchange.size / 2 || emptyCategories.includes('Currency')) {
    throw new Error('Provider coverage is insufficient to rebuild the market index.')
  }
  // Keep offline item categories separate from provider observations, including at league launch.
  const aliases = { 'Soul Cores': 'SoulCores', 'Uncut Gems': 'UncutGems', Gems: 'LineageSupportGems' }
  const offline = {}
  const observedNames = new Set(Object.values(groups).flat())
  for (const [key, rows] of Object.entries(atlas)) {
    const category = aliases[key] ?? key
    if (!exchange.has(category)) continue
    for (const [name] of rows) {
      if (observedNames.has(name)) continue
      // PoE2DB groups anvil materials with Expedition. The provider splits these out.
      const target = category === 'Expedition' && /(?:Verisium|Alloy|Starlit Ore)$|Crest of the /.test(name)
        ? 'Verisium' : category
      if (!offline[target]) offline[target] = []
      offline[target].push(name)
    }
  }
  for (const names of Object.values(offline)) names.sort()
  const temporary = new URL(target.href + '.' + process.pid + '.tmp')
  await writeFile(temporary, JSON.stringify({ patch, leagues, groups, offline, emptyCategories }, null, 2) + '\n')
  await rename(temporary, target)
  console.log('Saved ' + Object.keys(groups).length + ' market categories for PoE2 ' + patch)
} finally {
  server.close()
}
