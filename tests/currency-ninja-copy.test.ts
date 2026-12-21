import test from 'node:test'
import assert from 'node:assert/strict'
import { copiedNinjaCurrencyUrl, ninjaCurrencyUrl, resolveCopiedNinjaCurrencyUrl, resolveNinjaCurrencyUrl } from '../src/references'
import { overlayBody, overlayVerdict } from '../src/overlay'
import { decodeState } from '../src/state'
import { parseItem } from '../src/items'
import type { EconomySnapshot } from '../src/intelligence'

const copy = 'Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 2/10'
const snapshot: EconomySnapshot = {
  league: 'Standard', category: 'Currency', primary: 'chaos', primary_name: 'Chaos Orb',
  observed_at: 1, valid_until: 99, quotes: [{ id: 'orb-divine', name: 'Divine Orb',
    details_id: 'divine-orb', price: 1, trend: [], trend_pair: null }],
}

test('currency copy opens only an exact PoE Ninja league, name and detail route', () => {
  const exact = 'https://poe.ninja/poe2/economy/standard/currency/divine-orb'
  assert.equal(ninjaCurrencyUrl('Divine Orb', 'Standard', [snapshot]), exact)
  assert.equal(ninjaCurrencyUrl('Divine Orb', 'Hardcore', [snapshot]), undefined)
  assert.equal(ninjaCurrencyUrl('Divine', 'Standard', [snapshot]), undefined)
  assert.equal(copiedNinjaCurrencyUrl(copy, 'Standard', [snapshot]), exact)
  assert.equal(copiedNinjaCurrencyUrl(copy.replaceAll('\n', '\r\n'), 'Standard', [snapshot]), exact)
  assert.equal(copiedNinjaCurrencyUrl(copy, 'Standard', [snapshot, snapshot]), exact)
  assert.equal(copiedNinjaCurrencyUrl(copy, 'Hardcore', [snapshot]), undefined)
  assert.equal(copiedNinjaCurrencyUrl('Divine Orb', 'Standard', [snapshot]), undefined)
  assert.equal(copiedNinjaCurrencyUrl(copy.replace('Divine Orb', 'Divine'), 'Standard', [snapshot]), undefined)
  assert.equal(copiedNinjaCurrencyUrl(copy.replace('Stackable Currency', 'Rings'), 'Standard', [snapshot]), undefined)
  const variant = { ...snapshot, quotes: [{ ...snapshot.quotes[0], details_id: 'other-orb' }] }
  assert.equal(copiedNinjaCurrencyUrl(copy, 'Standard', [snapshot, variant]), undefined)
  assert.equal(copiedNinjaCurrencyUrl(copy, 'Standard', [{ ...snapshot,
    quotes: [{ ...snapshot.quotes[0], details_id: 'bad/slug' }] }]), undefined)
})

test('catalysts open their confirmed category and not the generic currency path', () => {
  const catalyst = { ...snapshot, category: 'Breach',
    quotes: [{ ...snapshot.quotes[0], name: 'Neural Catalyst', details_id: 'neural-catalyst' }] }
  assert.equal(copiedNinjaCurrencyUrl(copy.replace('Divine Orb', 'Neural Catalyst'), 'Standard', [catalyst]),
    'https://poe.ninja/poe2/economy/standard/breach-catalyst/neural-catalyst')
})

test('resolve helpers fall back to bundled currency-markets.json when snapshots are empty', () => {
  assert.equal(
    resolveNinjaCurrencyUrl('Divine Orb', 'Standard', []),
    'https://poe.ninja/poe2/economy/standard/currency/divine-orb',
  )
  assert.equal(
    resolveNinjaCurrencyUrl("Arcanist's Etcher", 'Standard', []),
    'https://poe.ninja/poe2/economy/standard/currency/arcanists-etcher',
  )
  assert.equal(
    resolveNinjaCurrencyUrl('Neural Catalyst', 'Standard', []),
    'https://poe.ninja/poe2/economy/standard/breach-catalyst/neural-catalyst',
  )
  assert.equal(
    resolveNinjaCurrencyUrl('Omen of Whittling', 'Standard', []),
    'https://poe.ninja/poe2/economy/standard/omens/omen-of-whittling',
  )
  assert.equal(resolveNinjaCurrencyUrl('Not A Real Currency', 'Standard', []), undefined)
  assert.equal(resolveCopiedNinjaCurrencyUrl(copy, 'Standard', []),
    'https://poe.ninja/poe2/economy/standard/currency/divine-orb')
  assert.equal(resolveCopiedNinjaCurrencyUrl(copy.replace('Stackable Currency', 'Rings'), 'Standard', []), undefined)
  assert.equal(resolveCopiedNinjaCurrencyUrl('Divine Orb', 'Standard', []), undefined)
})

test('overlay ninja mode renders quick-jump orbs, copied stack badge, and navigation controls', () => {
  const saved = decodeState(null)
  const divineCopy = 'Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 5/10'
  const html = overlayBody(divineCopy, 'currency', null, saved, undefined, undefined, null, '', '', {
    query: '',
    selected: 'Divine Orb',
    quantity: 5,
    defaultCurrency: 'Exalted Orb',
    bundle: { league: 'Standard', market: null, snapshots: [snapshot] },
    showExternal: true,
    currencyMode: 'ninja',
  })
  assert.match(html, /class="overlay-ninja-quick"/)
  for (const orb of ['Divine%20Orb', 'Exalted%20Orb', 'Chaos%20Orb', 'Orb%20of%20Annulment']) {
    assert.match(html, new RegExp(`data-action="overlay-ninja-pick:${orb}"`))
  }
  assert.match(html, /overlay-ninja-orb is-copied"[^>]*data-action="overlay-ninja-pick:Divine%20Orb"/)
  assert.match(html, /Divine ×5/)
  assert.match(html, /data-action="overlay-ninja-back"/)
  assert.match(html, /data-action="overlay-ninja-reload"/)
  assert.match(html, /data-action="overlay-ninja-focus"/)
  assert.match(html, /id="overlay-economy-slot"/)

  const customCopy = 'Item Class: Stackable Currency\nRarity: Currency\nFracturing Orb\n--------\nStack Size: 3/20'
  const customHtml = overlayBody(customCopy, 'currency', null, saved, undefined, undefined, null, '', '', {
    query: '',
    selected: 'Fracturing Orb',
    quantity: 3,
    defaultCurrency: 'Exalted Orb',
    bundle: { league: 'Standard', market: null, snapshots: [snapshot] },
    showExternal: true,
    currencyMode: 'ninja',
  })
  assert.match(customHtml, /overlay-ninja-orb is-copied"[^>]*data-action="overlay-ninja-pick:Fracturing%20Orb"/)
  assert.match(customHtml, /Fracturing ×3/)
})

test('overlay currency verdict promotes PoE Ninja instead of retired Exchange', () => {
  const saved = decodeState(null)
  const item = parseItem('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 2/10')
  const desktopHtml = overlayVerdict(item, saved, undefined, true)
  assert.match(desktopHtml, /PoE Ninja/)
  assert.doesNotMatch(desktopHtml, /Exchange/)
  assert.match(desktopHtml, /data-action="overlay-open-copied-ninja"/)
  assert.match(desktopHtml, /View on PoE Ninja/)

  const previewHtml = overlayVerdict(item, saved, undefined, false)
  assert.doesNotMatch(previewHtml, /data-action="overlay-open-copied-ninja"/)
  assert.doesNotMatch(previewHtml, /Exchange/)
})

test('catalog routes do not override conflicting, invalid or variant-specific observations', () => {
  const other = (partial: Partial<EconomySnapshot['quotes'][number]>) =>
    ({ ...snapshot, quotes: [{ ...snapshot.quotes[0], ...partial }] })
  for (const quotes of [[snapshot, other({ details_id: 'other-item' })], [other({ details_id: '../bad' })],
    [other({ variant: 'special' })], [other({ corrupted: true })]]) {
    assert.equal(resolveCopiedNinjaCurrencyUrl(copy, 'Standard', quotes), undefined)
  }
  assert.equal(resolveNinjaCurrencyUrl('Divine Orb', 'Standard', [snapshot, snapshot]),
    'https://poe.ninja/poe2/economy/standard/currency/divine-orb')
})
