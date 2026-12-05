import test from 'node:test'
import assert from 'node:assert/strict'
import type { EconomySnapshot } from '../src/intelligence'
import { parseItem } from '../src/items'
import { decodeState } from '../src/state'
import { guides } from '../src/guide'
import {
  overlayCurrencyCard,
  overlayFieldGuides,
  overlayVerdict,
  overlayCurrencyPopular,
  overlayQuickBagInner,
  overlayQuickBagLogPayload,
  type OverlayMarketData,
} from '../src/overlay'

const observedAt = Date.now() - 60 * 60 * 1000

function bundle(): OverlayMarketData {
  const snapshot: EconomySnapshot = {
    league: 'Test League',
    category: 'Currency',
    primary: 'exalted',
    primary_name: 'Exalted Orb',
    observed_at: observedAt,
    valid_until: observedAt + 2 * 60 * 60 * 1000,
    quotes: [
      { id: 'divine', name: 'Divine Orb', price: 200, trend: [] },
      { id: 'chaos', name: 'Chaos Orb', price: 0.1, trend: [] },
    ],
  }
  return { market: null, snapshots: [snapshot], league: 'Test League' }
}

test('quick bag logs keep unpriced rows explicit and use the observation time', () => {
  const items = [{ name: 'Divine Orb', quantity: 2 }, { name: 'Unlisted Curio', quantity: 3 }]
  const payload = overlayQuickBagLogPayload(items, bundle(), 'Exalted Orb')
  assert.ok(payload)
  assert.equal(payload.currency, 'Exalted Orb')
  assert.equal(payload.amount, 400)
  assert.equal(payload.league, 'Test League')
  assert.equal(payload.observedAt, observedAt)
  assert.match(payload.text, /2 items \(1 unpriced excluded\)$/)

  const complete = overlayQuickBagLogPayload([{ name: 'Divine Orb', quantity: 1 }], bundle(), 'Exalted Orb')
  assert.equal(complete?.text, 'Quick bag · 1 item')
})

test('quick bag totals mark lower bounds when rows have no observed rate', () => {
  const html = overlayQuickBagInner('Divine Orb', 1, bundle(), 'Exalted Orb', false,
    [{ name: 'Divine Orb', quantity: 1 }, { name: 'Unlisted Curio', quantity: 1 }])
  assert.match(html, /is-partial/)
  assert.match(html, /≥ 200/)
  assert.match(html, /1 item has no cached rate/)

  const full = overlayQuickBagInner('Divine Orb', 1, bundle(), 'Exalted Orb', false, [{ name: 'Divine Orb', quantity: 1 }])
  assert.doesNotMatch(full, /is-partial|≥/)
})

test('popular currencies never hide pinned entries', () => {
  const pins = ['Vaal Orb', 'Regal Orb', 'Orb of Alchemy', 'Orb of Chance', 'Divine Orb', 'Chaos Orb', 'Exalted Orb', 'Orb of Annulment']
  const html = overlayCurrencyPopular(bundle(), 'Exalted Orb', 'Divine Orb', pins)
  assert.equal(html.match(/class="overlay-pop-row/g)?.length, pins.length)
  const fewPins = overlayCurrencyPopular(bundle(), 'Exalted Orb', 'Divine Orb', ['Vaal Orb'])
  assert.equal(fewPins.match(/class="overlay-pop-row/g)?.length, 6)
})

test('a swapped converter keeps its direction when the card re-renders', () => {
  const html = overlayCurrencyCard('Divine Orb', 1, bundle(), 'Exalted Orb', false, false, [], 'Divine Orb', 7, undefined, 'Exalted Orb')
  const from = html.match(/<select id="overlay-conv-from"[^>]*>(.*?)<\/select>/)?.[1] ?? ''
  const to = html.match(/<select id="overlay-conv-to"[^>]*>(.*?)<\/select>/)?.[1] ?? ''
  assert.match(from, /<option value="Exalted Orb" selected>/)
  assert.match(to, /<option value="Divine Orb" selected>/)
  assert.match(html, /<b>1<\/b> Exalted Orb<\/span><span class="conv-approx">≈<\/span><strong class="conv-total">0\.005 Divine Orb/)

  const fresh = overlayCurrencyCard('Divine Orb', 1, bundle(), 'Exalted Orb', false)
  assert.match(fresh.match(/<select id="overlay-conv-from"[^>]*>(.*?)<\/select>/)?.[1] ?? '', /<option value="Divine Orb" selected>/)
})

test('plain observations use a neutral verdict instead of an upgrade tone', () => {
  const ring = parseItem('Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\nItem Level: 80\n--------\n+30% to Fire Resistance')
  const verdict = overlayVerdict(ring, decodeState(null))
  assert.match(verdict, /verdict-banner is-info/)
  const currency = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 3/20')
  assert.match(overlayVerdict(currency, decodeState(null)), /verdict-banner is-info/)
  const corrupted = parseItem('Item Class: Rings\nRarity: Rare\nGale Loop\nRuby Ring\n--------\n+30% to Fire Resistance\n--------\nCorrupted')
  assert.match(overlayVerdict(corrupted, decodeState(null)), /verdict-banner is-warn/)
})

test('filtered Field Guide results say how many matches are hidden', () => {
  const state = decodeState(null)
  const unclaimed = guides.filter(guide => guide.reward).length
  const html = overlayFieldGuides(null, state, '', 'unclaimed')
  assert.equal(html.match(/<article/g)?.length, Math.min(4, unclaimed))
  if (unclaimed > 4) assert.ok(html.includes('+' + (unclaimed - 4) + ' more matches'))
})
