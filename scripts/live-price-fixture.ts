// Only a built-in sample. No saved data, clipboard, seller names or account credentials.
import { parseItem, SAMPLE_ITEM } from '../src/items'
import { buildPriceCheckDraft, compilePriceCheckQuery } from '../src/trade-search'
import { analyzeDesk, newDesk } from '../src/price-desk'
import { TRADE_CURRENCIES } from '../src/market-valuation'
import type { MarketHistory } from '../src/market'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import type { TradePriceCheckResult } from '../src/native'

const draft = buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Conquerors of Wraeclast')
// Use one high-volume requirement to exercise Trade even on a quiet league.
draft.stats = draft.stats.map(s => ({ ...s, enabled: s.ids.includes('pseudo.pseudo_increased_movement_speed') }))
assert.equal(draft.stats.filter(s => s.enabled).length, 1)
const args = process.argv.slice(2)
if (args[0] === '--bounded') {
  args.shift()
  draft.currency = 'exalted'
  draft.priceMin = 2
  draft.priceMax = 5
}
if (!args[0]) {
  console.log(JSON.stringify(compilePriceCheckQuery(draft).payload))
} else {
  const response = JSON.parse(readFileSync(args[0], 'utf8')) as TradePriceCheckResult
  // The native fixture strips listing and seller identifiers. Restore only a
  // deterministic local tie-breaker for identical prices and unknown ages.
  response.listings = response.listings.map((row, i) => ({ ...row, id: 'sample-' + i }))
  assert.equal(response.league, draft.league)
  if (draft.currency) {
    assert.ok(response.listings.every(row => row.price_currency === draft.currency &&
      row.price_amount !== null && row.price_amount >= draft.priceMin! && row.price_amount <= draft.priceMax!))
    console.log('PASS', response.listings.length, response.listings.length === 1 ? 'listing' : 'listings', 'within 2–5 Exalted Orbs')
  }
  const analysis = analyzeDesk(response, draft, null, 'Exalted Orb', newDesk())
  assert.ok(analysis.median && analysis.median > 0)
  assert.ok(analysis.sampleCount)
  // A raw Alchemy ask can be copied. Only denominated estimates can be logged.
  if (TRADE_CURRENCIES.some(tc => tc === analysis.displayCurrency)) assert.equal(analysis.logPayload?.league, draft.league)
  else assert.equal(analysis.logPayload, undefined)
  const amounts = analysis.listings.filter(r => !r.isOutlier && r.currencyName === analysis.displayCurrency)
    .map(r => r.raw.price_amount!).sort((a,b) => a-b)
  const mid = Math.floor(amounts.length / 2)
  assert.equal(analysis.median, (amounts[mid] + amounts[Math.floor((amounts.length-1)/2)]) / 2)
  console.log('PASS', analysis.copyText)
  if (args[1]) {
    const market: MarketHistory = JSON.parse(readFileSync(args[1], 'utf8'))
    const league = draft.league
    const converted = analyzeDesk(response, draft, { market, snapshots: [], league }, 'Exalted Orb', {...newDesk(),unit:'Exalted Orb'})
    const pair = market.markets.find(row => [row.from,row.to].includes('CurrencyUpgradeToRare') && [row.from,row.to].includes('CurrencyAddModToRare'))
    if (pair && analysis.displayCurrency === 'Orb of Alchemy' && amounts.length === response.listings.length) {
      const ratio = pair.from === 'CurrencyUpgradeToRare' ? pair.to_volume / pair.from_volume : pair.from_volume / pair.to_volume
      assert.ok(Math.abs(converted.median! - analysis.median * ratio) < 1e-8)
    }
    assert.ok(converted.median && converted.median > 0)
    const units: Record<string, string> = { alch: 'CurrencyUpgradeToRare', chaos: 'CurrencyRerollRare',
      divine: 'CurrencyModValues', exalted: 'CurrencyAddModToRare' }
    const direct = response.listings.map(row => {
      const source = units[row.price_currency ?? '']
      if (!source || !row.price_amount) return undefined
      if (source === units.exalted) return row.price_amount
      const leg = market.markets.find(p => [p.from, p.to].includes(source) && [p.from, p.to].includes(units.exalted))
      if (leg) return row.price_amount * (leg.from === source ? leg.to_volume / leg.from_volume : leg.from_volume / leg.to_volume)
    })
    if (direct.every((v): v is number => v !== undefined)) {
      direct.sort((a, b) => a - b)
      const expected = (direct[Math.floor((direct.length - 1) / 2)] + direct[Math.floor(direct.length / 2)]) / 2
      assert.ok(Math.abs(converted.median - expected) < 1e-8)
      console.log('PASS independent mixed-currency median', expected, 'Exalted')
    }
    assert.equal(converted.logPayload?.league, league)
    assert.equal(converted.logPayload?.currency, 'Exalted Orb')
    console.log('PASS direct Exchange conversion', converted.copyText)
  }
}
