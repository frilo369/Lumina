import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMap, formatRunTime, journalCsv, mapRuns, mapStart, mapStop } from '../src/map-runs'
import { appendSessionEntries, beginSession, decodeState, MAX_SESSION_ENTRIES, sessionPaceMetrics, type Session } from '../src/state'
import { mapChecks, readMapCopies } from '../src/waystones'
import { overlaySessionBar, overlayVerdict } from '../src/overlay'
import { parseItem } from '../src/items'
import { waystoneName } from '../src/item-card'
import { retiredJournalAction } from '../src/workspace-policy'

test('stale HUD actions cannot start or append to a retired Journal', () => {
  for (const action of ['overlay-start-session', 'overlay-track-stone', 'track-stone', 'overlay-log-map',
    'overlay-stop-map', 'overlay-log-item-drop', 'overlay-log-drop', 'overlay-bag-log', 'ov-pc-log', 'wb-pc-log']) {
    assert.ok(retiredJournalAction(action), action)
  }
  assert.equal(retiredJournalAction('copy-stone'), false)
})

const start = 1700000000000
function fresh(): Session { return { name: 'Boss rush', startedAt: start, entries: [] } }
const stone = ['Item Class: Waystones', 'Rarity: Rare', 'Ash Rise', 'Waystone (Tier 15)', '--------',
  'Waystone Tier: 15', 'Item Rarity: +25%', '--------', 'Players cannot regenerate Life'].join('\n')
const calm = stone.replace('Ash Rise', 'Glass Hill').replaceAll('15', '8').replace('25%', '65%').replace('Players cannot regenerate Life', 'Increased pack size')

test('timers count attempts once and close at an explicit stop, next map or session end', () => {
  const s = fresh()
  assert.equal(mapStop(s), undefined)
  s.entries.push({ at: start, kind: 'map', text: 'Old attempt' })
  assert.equal(activeMap(s), undefined)
  assert.equal(mapRuns(s).runs.length, 0)
  s.entries.push(mapStart('First', start + 5000), { at: start + 6000, kind: 'zone', text: 'Hideout' })
  assert.equal(activeMap(s)?.text, 'Map attempt · First')
  s.entries.push(mapStop(s, start + 95000)!)
  assert.equal(mapStop(s), undefined)
  s.entries.push({ at: start + 96000, kind: 'death', text: 'Outside' })
  s.entries.push(mapStart('Second', start + 100000), mapStart('Third', start + 220000))
  const result = mapRuns(s, start + 280000)
  assert.deepEqual(result.runs.map(r => [r.label, r.boundary, r.metrics.elapsedMs, r.metrics.deaths]),
    [['First', 'stopped', 90000, 0], ['Second', 'next', 120000, 0], ['Third', 'live', 60000, 0]])
  assert.equal(result.median, 105000)
  assert.equal(result.outside, 2)
  assert.equal(result.byEntry.get(3)?.attempt, 2)
  assert.equal(sessionPaceMetrics(s).maps, 4)
  s.finishedAt = start + 280000
  assert.equal(activeMap(s), undefined)
  assert.equal(mapRuns(s).median, 90000)
  assert.equal(mapRuns(s).runs.at(-1)?.boundary, 'session')
  assert.equal(formatRunTime(3661980), '1:01:01')
  assert.equal(formatRunTime(-350), '00:00')
})

test('run totals preserve the league, currency and quote basis, including loss and unpriced events', () => {
  const s = fresh()
  const quote = { league: 'Standard', currency: 'Chaos Orb', amount: 3, observedAt: start, source: 'trade-asking' as const }
  s.entries.push(mapStart('One', start),
    { kind: 'loot', text: 'A', at: start + 1, value: quote },
    { kind: 'expense', text: 'B', at: start + 2, value: { ...quote, amount: 7, source: 'manual' } },
    { kind: 'loot', text: 'C', at: start + 3, value: { ...quote, league: 'Other' } },
    { kind: 'loot', text: 'D', at: start + 4, value: { ...quote, currency: 'Divine Orb' } },
    { kind: 'death', text: 'Manual', at: start + 5 })
  const { metrics } = mapRuns(s, start + 6).runs[0]
  assert.deepEqual(metrics.valuations.map(v => v.net), [-4,3,3])
  assert.equal(metrics.valuations[0].bySource.manual?.net, -7)
  assert.equal(metrics.deaths, 1)
  assert.equal(metrics.valuations[0].netPerHour, undefined)
})

test('active timers survive save and reload, archive, undo and retention cutoffs', () => {
  const saved = decodeState(null)
  beginSession(saved, 'Morning', mapStart('One', start))
  assert.equal(beginSession(saved, 'Other'), undefined)
  const loaded = decodeState(JSON.stringify(saved))
  const s = loaded.session!
  assert.ok(activeMap(s))
  s.entries.push(mapStop(s, start + 67000)!)
  assert.equal(mapRuns(decodeState(JSON.stringify(loaded)).session!).median, 67000)
  s.entries.pop()
  assert.ok(activeMap(s))
  appendSessionEntries(s, Array.from({length: MAX_SESSION_ENTRIES}, (_, i) => ({kind: 'note', text: 'Log', at: start + i})))
  assert.equal(activeMap(s), undefined)
  assert.equal(mapRuns(s).outside, MAX_SESSION_ENTRIES)
  s.finishedAt = start + 70000
  beginSession(loaded, 'Evening')
  assert.equal(loaded.journalArchive[0].name, 'Morning')
  assert.equal(loaded.session?.name, 'Evening')
})

test('CSV joins rows to runs, quotes spreadsheet-sensitive names and emits elapsed time once', () => {
  const s = fresh()
  s.entries.push(mapStart('=a,"b"', start), { kind: 'note', text: 'inside', at: start + 100 })
  s.entries.push(mapStop(s, start + 73000)!, { kind: 'note', text: 'outside', at: start + 75000 })
  const rows = journalCsv(s).split('\r\n')
  assert.match(rows[1], /"'=a,""b""","stopped","73"$/)
  assert.match(rows[2], /"stopped",""$/)
  assert.doesNotMatch(rows[4], /stopped/)
})

test('mixed batches sort independently without losing identity or reporting unidentified items as checked', () => {
  const unknown = calm.replace('Increased pack size', 'Unidentified')
  const text = [stone, unknown, calm, stone.replace('Waystones', 'Boots')].join('\n').replaceAll('\n','\r\n')
  const batch = readMapCopies(text, []).rows!
  assert.deepEqual(batch.map(r => r.index), [2,0,1,3])
  assert.equal(batch[1].summary?.highCount, 1)
  assert.equal(batch[2].summary, undefined)
  assert.equal(batch[3].summary, undefined)
  assert.equal(readMapCopies(text, [], 'rarity').rows?.[0].index, 2)
  assert.equal(readMapCopies(text, [], 'tier').rows?.[0].index, 0)
  assert.equal(readMapCopies(text, ['recovery'], 'original').rows?.[0].summary?.ignoredRisks.length, 1)
  assert.equal(waystoneName(parseItem(stone)), 'T15 · Ash Rise')
  assert.equal(waystoneName(parseItem(stone.replace('Waystones', 'Tablets'))), '')
  assert.equal(waystoneName(parseItem(unknown)), '')
  assert.ok(readMapCopies(Array(25).fill(stone).join('\n'), []).error)
  assert.ok(readMapCopies('x'.repeat(65537), []).error)
})

test('batch and overlay escape copied content, flag incomplete input and hide retired timers', () => {
  const state = decodeState(null)
  assert.doesNotMatch(mapChecks(stone.replace('Ash Rise','<img>'), state), /<img>/)
  assert.match(mapChecks('Item Class: Waystones\nRarity: Rare', state), /Incomplete/)
  assert.doesNotMatch(mapChecks(stone.replace('Players cannot regenerate Life','Unidentified'), state), /track-stone|Safe/)
  assert.doesNotMatch(overlayVerdict(parseItem(stone), state), /overlay-track-stone/)
  beginSession(state,'One',mapStart('Test'))
  assert.doesNotMatch(mapChecks(stone, state), /track-stone/)
  assert.equal(overlaySessionBar(state), '')
  assert.doesNotMatch(overlayVerdict(parseItem(stone), state), /overlay-track-stone/)
})
