import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderObservedPlot } from '../src/economy-observed-history'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 15, 17, 21)

test('local history uses actual chronological timestamps and never bridges gaps', () => {
  const first = NOW - DAY * 28
  const second = NOW - DAY * 3
  const html = renderObservedPlot([
    { at: second, price: 10 }, { at: first, price: 4 }, { at: NOW - DAY * 90, price: 77 },
    { at: NOW + 2, price: 33 }, { at: NOW, price: 0 },
  ], 30, 'Divine Orb', NOW)
  assert.equal(html.match(/<circle /g)?.length, 2)
  assert.match(html, /cx="30.00"/)
  assert.match(html, /cx="280.00"/)
  assert.doesNotMatch(html, /polyline|<path/)
  assert.ok(html.includes(new Date(first).toISOString()) && html.includes(new Date(second).toISOString()))
  assert.match(html, /2 observations · Divine Orb/)
})

test('missing history remains missing and a single observation gets a dated dot', () => {
  assert.match(renderObservedPlot([], 120, 'Exalted Orb', NOW), /No dated local observations/)
  const html = renderObservedPlot([{ at: NOW - 222, price: 12 }], 7, 'Chaos Orb', NOW)
  assert.match(html, /1 observation · Chaos Orb/)
  assert.equal(html.match(/<circle /g)?.length, 1)
  assert.doesNotMatch(html, /NaN/)
})
