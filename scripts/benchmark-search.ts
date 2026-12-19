// Run with node --import tsx --import ./tests/support/assets.mjs scripts/benchmark-search.ts
import { searchGuides } from '../src/guide'
import { searchMatches } from '../src/quick-search'

const context = { pages: [], commands: [], recent: [] }
const queries = ['a', 'w', 'way', 'waystone', 'iron', 'life', 'spirit', 'mana', 'act 2', 'resist']

function benchmark(label: string, lookup: (query: string) => readonly unknown[]) {
  const samples: number[] = []
  let count: number | undefined
  for (let run = 0; run < 11; run++) {
    let results = 0
    const start = performance.now()
    for (let i = 0; i < 10; i++) {
      for (const query of queries) results += lookup(query).length
    }
    samples.push(performance.now() - start)
    if (count !== undefined && count !== results) throw Error('Search counts changed during the benchmark')
    count = results
  }
  const median = samples.sort((a, b) => a - b)[5]
  console.log(label, median.toFixed(2), 'ms per 100 searches (median of 11 batches),', count, 'matches')
}

benchmark('Field Guide', query => searchGuides(query))
benchmark('Quick Search', query => searchMatches(query, 'All', context))
