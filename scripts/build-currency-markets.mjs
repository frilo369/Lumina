import { readFile, rename, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { economyProxy, exchange } from '../services/economy-proxy.mjs'

// Snapshot item identities only. Prices always come from the player's selected league.
const leagues = [...new Set(process.argv.slice(2))]
if (!leagues.length) throw new Error('Pass one or more economy league names, for example "Forbidden Rites" Standard.')
const source = new URL('../src/currency-data.json', import.meta.url)
const { patch } = JSON.parse(await readFile(source, 'utf8'))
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
    if (!observed) throw new Error('No named quotes for ' + category + '. Check the provider response before rebuilding.')
    groups[category] = [...names].sort()
  }
  const temporary = new URL(target.href + '.' + process.pid + '.tmp')
  await writeFile(temporary, JSON.stringify({ patch, leagues, groups }, null, 2) + '\n')
  await rename(temporary, target)
  console.log('Saved ' + Object.keys(groups).length + ' market categories for PoE2 ' + patch)
} finally {
  server.close()
}
