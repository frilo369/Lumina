import assert from 'node:assert/strict'
import test from 'node:test'
import { compileStashSearch, previewStashSearch, type StashSearchRules } from '../src/stash-search'

const rules = (partial: Partial<StashSearchRules> = {}): StashSearchRules =>
  ({ kind: 'waystone', include: '', exclude: '', minTier: '', ...partial })
const stone = (tier: string, mod: string) => [
  'Item Class: Waystones', 'Rarity: Rare', 'Test Stone', 'Waystone (Tier ' + tier + ')', '--------',
  'Waystone Tier: ' + tier, '--------', 'Item Level: 82', '--------', mod,
].join('\n')
const tablet = (mod: string) => [
  'Item Class: Precursor Tablets', 'Rarity: Magic', 'Breach Precursor Tablet', '--------',
  'Item Level: 82', '--------', mod,
].join('\n')

test('stash clauses require all included text, exclude any, and escape literal punctuation', () => {
  const input = rules({ include: 'Rare Monsters\n+25%\nRare monsters', exclude: 'cannot regenerate\nreduced recovery' })
  const built = compileStashSearch(input)
  assert.equal(built.regex, '"rare monsters" "\\+25%" !"cannot regenerate|reduced recovery"')
  assert.deepEqual(previewStashSearch([
    stone('15', '+25% increased number of Rare Monsters'),
    stone('15', '+25% increased number of Rare Monsters\nPlayers cannot regenerate Life'),
    stone('15', '+25% increased number of Magic Monsters'),
  ].join('\n'), input).results.map(row => row.verdict), ['Matches', 'Does not match', 'Does not match'])
})

test('Waystone minimum tier uses the copied tier field, not area/item level or partial digits', () => {
  const input = rules({ minTier: '15' })
  assert.deepEqual(previewStashSearch([
    stone('14', 'Rare Monsters have +25% damage'), stone('15', 'Rare Monsters have +25% damage'),
    stone('16', 'Rare Monsters have +25% damage'), stone('155', 'Rare Monsters have +25% damage'),
    stone('15', 'Rare Monsters have +25% damage').replace('Waystone Tier: 15\n', ''),
  ].join('\n'), input).results.map(row => row.verdict), ['Does not match', 'Matches', 'Matches', 'Does not match', 'Not checked'])
})

test('Tablet searches do not accept Waystone thresholds or treat a different class as a match', () => {
  const input = rules({ kind: 'tablet', include: 'breach splinters' })
  assert.match(compileStashSearch({ ...input, minTier: '15' }).error, /Clear the Waystone tier/)
  const mock = tablet('25% increased quantity of Breach Splinters')
  assert.deepEqual(previewStashSearch(mock + '\n' + stone('15', '25% increased quantity of Breach Splinters'), input)
    .results.map(row => row.verdict), ['Matches', 'Not checked'])
})

test('budget is exact, output is never truncated, and >250-character queries are not tested or copied', () => {
  const edge = compileStashSearch(rules({ include: 'a'.repeat(248) }))
  assert.equal(edge.length, 250)
  assert.equal(edge.overLimit, false)
  const input = rules({ include: 'a'.repeat(249) })
  const over = compileStashSearch(input)
  assert.equal(over.length, 251)
  assert.equal(over.regex.length, 251)
  assert.equal(over.overLimit, true)
  assert.deepEqual(previewStashSearch(stone('15', 'Rare Monsters have +25% damage'), input).results, [])
  assert.match(compileStashSearch(rules({ include: 'literal "quotes"' })).error, /double quotes/)
  assert.match(compileStashSearch(rules({ include: 'same', exclude: ' SAME ' })).error, /both required and excluded/)
})

test('unidentified copies do not pass a negative-only rule', () => {
  const copy = stone('15', 'Unidentified')
  assert.equal(previewStashSearch(copy, rules({ exclude: 'recovery' })).results[0].verdict, 'Not checked')
})

test('preview accepts augmented Waystone Tier and strips Ctrl+Alt+C roll ranges and mod tags', () => {
  const copy = stone('15 (augmented)', '+25(20-30)% increased Rare Monsters (explicit)')
  const result = previewStashSearch(copy, rules({ include: '+25% increased rare monsters', minTier: '15' }))
  assert.equal(result.results[0].verdict, 'Matches')
})
