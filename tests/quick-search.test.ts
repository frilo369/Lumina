import test from 'node:test'
import assert from 'node:assert/strict'
import { savedShortcuts } from '../src/saved-search'
import { decodeState } from '../src/state'
import { quotePreview, searchMatches } from '../src/quick-search'

const ctx = {
  pages: [{ id: 'exchange', label: 'Exchange', icon: 'market' }],
  recent: [{ name: 'Flame', text: '', itemClass: 'Boots' }, { name: 'Ice', text: '', itemClass: 'Rings' }],
  commands: [{ action: 'pob-tab:gear', label: 'Open gear', icon: 'sword' }],
}
const orb = {name:'Divine Orb', category:'Currency', kind:'currency', facts:['Randomises values'], id:'divine'}

test('saved search finds named resources and materials without indexing private note text', () => {
  const state = decodeState(null)
  state.session = { name: 'Maps tonight', startedAt: 5000, entries: [{ at: 5100, kind: 'note', text: 'private memo' }] }
  state.journalArchive.push({ name: 'Yesterday', startedAt: 1000, finishedAt: 3000, entries: [] })
  state.gear.push({ itemClass: 'Boots', name: 'Ash Walk', text: 'item text', slot: 1, thresholds: {} })
  const saved = savedShortcuts(state, [{ id: 'one', name: 'Frost Witch' }], {
    activeId: 'x:y', budgets: [{ name: 'Slam', id: 'x:y', league: 'Standard', currency: 'Exalted Orb', attempts: 3,
      materials: [{ name: 'Divine Orb', count: 5 }] }],
  })
  const matches = (term: string) => searchMatches(term, 'Saved', { ...ctx, saved })
  assert.equal(matches('witch')[0].value, 'saved-build:one')
  assert.equal(matches('divine')[0].value, 'saved-craft:x%3Ay')
  assert.equal(matches('ash boots')[0].value, 'saved-gear:boots%3A1')
  assert.equal(matches('yesterday')[0].value, 'saved-session:1000')
  assert.equal(matches('private').length, 0)
  assert.equal(searchMatches('Ash Walk', 'All', { ...ctx, saved })[0].value, 'saved-gear:boots%3A1')
})

test('search keeps exact page and item hits first and preserves action targets after sorting', () => {
  assert.equal(searchMatches(' exchange ', 'All', ctx)[0].value, 'exchange')
  assert.equal(searchMatches('ice rings', 'Recent', ctx)[0].value, 'recent-item:1')
  assert.equal(searchMatches('gear', 'Tools', ctx)[0].value, 'planner-command:pob-tab%3Agear')
  assert.equal(searchMatches('inspect', 'Tools', ctx)[0].value, 'open-item-price-check')
  assert.equal(searchMatches('waystone', 'Tools', ctx)[0].value, 'search-risk')
  const current = { ...ctx, includeRetiredTools: false }
  assert.equal(searchMatches('waystone risk', 'Tools', current)[0].value, 'search-risk')
  assert.equal(searchMatches('map runs', 'Tools', current).length, 0)
})
test('search finds 1.0 currencies and supplies facts without losing the database entry', () => {
  const all = searchMatches('divine orb', 'All', ctx, [orb])
  assert.equal(all[0].value, 'search-currency:Divine%20Orb')
  assert.ok(all[0].facts.includes(orb.facts[0]))
  assert.equal(all.find(r => r.record)?.record, orb)
  assert.equal(searchMatches('resin sanguar', 'Currency', ctx)[0].name, 'Sanguar Resin')
  assert.deepEqual(searchMatches('Divine Orb', 'Database', ctx, [orb]).map(r => r.record), [orb])
})
test('guide filter uses real references and other scopes never leak into it', () => {
  const results = searchMatches('clearfell', 'Guide', ctx, [orb])
  assert.ok(results.length && results.every(r => r.target === 'guide' && r.facts.length >= 2))
  assert.equal(searchMatches('qzz9999', 'All', ctx).length, 0)
})

test('quote previews show the source, age and league and omit self-prices or missing observations', () => {
  const value = {
    name: 'Divine Orb', category: 'Currency', league: 'Standard', source: 'exchange' as const,
    observedAt: Date.now() - 120000, stale: true, rates: { 'Divine Orb': 1, 'Exalted Orb': 80 }, trend: [],
  }
  const html = quotePreview(value)
  assert.match(html, /Exalted Orb.*≈ 80.*Standard · Exchange · Stale · 2m ago/)
  assert.doesNotMatch(html, /Divine Orb/)
  assert.equal(quotePreview({...value, observedAt: undefined}), '')
  assert.equal(quotePreview({...value, source: 'none'}), '')
})

test('workspace aliases find active workspaces and Settings quick actions while keeping exact labels first', () => {
  const pagesCtx = {
    ...ctx,
    pages: [
      { id: 'builds', label: 'Build Planner', icon: 'build' },
      { id: 'settings', label: 'Settings', icon: 'settings' },
    ],
  }
  assert.ok(searchMatches('pob', 'Tools', pagesCtx).some(r => r.target === 'nav' && r.value === 'builds'))
  assert.ok(searchMatches('hotkey', 'Tools', pagesCtx).some(r => r.value === 'settings-open-overlay'))
  assert.ok(searchMatches('backup', 'Tools', pagesCtx).some(r => r.value === 'settings-open-backup'))
  assert.equal(searchMatches('Settings', 'Tools', pagesCtx)[0]?.name, 'Settings')
})
