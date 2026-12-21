import assert from 'node:assert/strict'
import test from 'node:test'
import type { EconomySnapshot } from '../src/intelligence'
import { buildEconomyTable, type EconomyTableRow } from '../src/economy-model'
import { createEconomyPricePresenter, presentEconomyPrice } from '../src/economy-price-presentation'

const now = 1_800_001_000_000
const observed = now - 60_000
const league = 'Test League'
const options = (snapshots: EconomySnapshot[]) => ({ league, snapshots, now, quote: 'Exalted Orb' })
const overview = (partial: Partial<EconomySnapshot> = {}): EconomySnapshot => ({
  league, category: 'Currency', observed_at: observed, valid_until: now + 60_000,
  primary: 'exalted', primary_name: 'Exalted Orb', rates: { divine: .01, chaos: .2 },
  quotes: [
    { id: 'high', name: 'High Tier', price: 150, trend: [] },
    { id: 'medium', name: 'Middle Tier', price: 25, trend: [] },
    { id: 'low', name: 'Low Tier', price: 2, trend: [] },
    { id: 'fraction', name: 'Orb Shard', price: .3, trend: [] },
  ], ...partial,
})

test('adaptive denominations use same-overview direction and leave fixed-currency ordering untouched', () => {
  const settings = options([overview()])
  const { rows } = buildEconomyTable(settings)
  const present = createEconomyPricePresenter(settings)
  const actual = rows.map(row => [row.price, present(row)?.amount, present(row)?.quote])
  assert.deepEqual(actual, [[150, 1.5, 'Divine Orb'], [25, 5, 'Chaos Orb'], [2, 2, 'Exalted Orb'], [.3, .3, 'Exalted Orb']])
  // The second displayed number is larger, but the first item is worth more.
  assert.deepEqual(rows.map(row => row.name), ['High Tier', 'Middle Tier', 'Low Tier', 'Orb Shard'])
  assert.deepEqual(present(rows[0]), {
    amount: 1.5, quote: 'Divine Orb', basis: 'Converted using rates from the same poe.ninja overview',
    buy: { amount: 1, name: 'High Tier' }, for: { amount: 1.5, name: 'Divine Orb' },
  })
})

test('missing and duplicate rates do not borrow from another category, timestamp or league', () => {
  const latest = overview({ rates: { chaos: .2, 'duplicate-chaos': .3 }, rate_names: { 'duplicate-chaos': 'Chaos Orb' } })
  const settings = options([latest, overview({ league: 'Different League' }), overview({ category: 'Essences' }), overview({ observed_at: observed - 500 })])
  const present = createEconomyPricePresenter(settings)
  const row = buildEconomyTable(settings).rows.find(item => item.category === 'Currency' && item.name === 'High Tier')!
  assert.equal(present(row)?.quote, 'Exalted Orb')
  const alternateSettings = options([overview()])
  const prior = { ...row, observedAt: observed - 500 }
  assert.equal(createEconomyPricePresenter(alternateSettings)(prior)?.quote, 'Exalted Orb')
})

test('falls back to verified quote when fixed currency is absent without inventing its sort value', () => {
  const snap = overview({ primary: 'divine', primary_name: 'Divine Orb', rates: {} })
  const settings = options([snap])
  const row = buildEconomyTable(settings).rows.find(item => item.name === 'Orb Shard')!
  assert.equal(row.price, undefined)
  assert.deepEqual(createEconomyPricePresenter(settings)(row)?.for, { amount: .3, name: 'Divine Orb' })
})

test('completed pair is immutable and provider trend pair is not a rate to buy on', () => {
  const ninja = buildEconomyTable(options([overview()])).rows[0]
  const row: EconomyTableRow = { ...ninja, source: 'ggg-completed', priceMethod: 'completed-ratio' }
  assert.equal(createEconomyPricePresenter(options([overview()]))(row)?.quote, 'Exalted Orb')
  assert.equal(presentEconomyPrice(row)?.basis, 'Completed exchange ratio')
  assert.equal(presentEconomyPrice({ ...ninja, price: undefined, providerPairRate: { rate: 9, quote: 'Divine Orb', quoteId: 'divine' } }), undefined)
})

test('adaptive avoids a same-item pair; core rate and listings remain labeled', () => {
  const snap = overview({ quotes: [{ id: 'divine', name: 'Divine Orb', price: 100, trend: [], price_basis: 'core-rate' }] })
  const settings = options([snap])
  const row = buildEconomyTable(settings).rows[0]
  assert.equal(presentEconomyPrice(row)?.basis, 'poe.ninja reference currency rate')
  assert.equal(createEconomyPricePresenter(settings)(row)?.quote, 'Chaos Orb')
})

import { lookupCurrencyValuation, lookupNinjaValuation } from '../src/market-valuation'

test('HUD uses the same overview and conversion direction as the board, with its timestamp', () => {
  const item = overview({ category: 'Essences', quotes: [{ id: 'ess', name: 'Essence', price: 150, trend: [] }] })
  const currency = overview({ observed_at: observed - 1000, quotes: [{ id: 'divine', name: 'Divine Orb', price: 50, trend: [] }] })
  const value = lookupCurrencyValuation('Essence', null, [currency, item], league, now)
  assert.equal(value.rates['Divine Orb'], 1.5)
  assert.equal(value.rates['Chaos Orb'], 30)
  assert.equal(value.rateEvidence?.['Divine Orb']?.observedAt, observed)
  assert.equal(value.rates['Divine Orb'], buildEconomyTable({ ...options([item]), quote: 'Divine Orb' }).rows[0].price)
  assert.equal(lookupNinjaValuation('Essence', [item], ''), undefined)
})

test('expired and future observations cannot displace a fresh quote', () => {
  const good = overview()
  for (const bad of [{ valid_until: now }, { needs_refresh: true }, { observed_at: now + 600000 }]) {
    const other = overview({ observed_at: now - 500, ...bad, quotes: [{ ...good.quotes[0], price: 999 }] })
    assert.equal(buildEconomyTable(options([other])).rows[0].stale, true)
    assert.equal(lookupCurrencyValuation('High Tier', null, [other, good], league, now).rates['Exalted Orb'], 150)
  }
})

test('name-only prices reject ambiguous bases, variants and corrupted-only quotes', () => {
  const q = overview().quotes[0]
  for (const quotes of [[q, { ...q, id: 'b', price: 200 }], [{ ...q, variant: 'special' }], [{ ...q, corrupted: true }]]) {
    assert.equal(lookupCurrencyValuation(q.name, null, [overview({ quotes })], league, now).source, 'none')
  }
})
