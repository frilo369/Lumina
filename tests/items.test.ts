import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemDifference, parseItem, SAMPLE_ITEM, SAMPLE_CURRENT } from '../src/items'
import { parseBuild } from '../src/builds'
import { pairHistory } from '../src/market'
import { checkUpgrade } from '../src/upgrade'

test('item copy preserves requirements and sums all elemental modifiers', () => {
  const item = parseItem(SAMPLE_ITEM.replaceAll('\n', '\r\n'))
  assert.equal(item.name, 'Bramble Pace')
  assert.equal(item.requirements.Strength, undefined)
  assert.equal(item.requirements.Dexterity, 19)
  assert.equal(item.stats['Lightning Resistance'], 29)
  assert.equal(item.stats['Cold Resistance'], 8)
  assert.equal(item.itemLevel, 38)
  assert.throws(() => parseItem('unrelated clipboard content'))
})

test('compares visible stats and combines local damage ranges', () => {
  const delta = itemDifference(parseItem(SAMPLE_ITEM), parseItem(SAMPLE_CURRENT))
  assert.deepEqual(delta.find(row => row.key === 'Cold Resistance'), { key: 'Cold Resistance', before: 18, after: 8, delta: -10, unit: '%' })
  const text = 'Item Class: Bows\nRarity: Rare\nDusk Fletch\nShortbow\n--------\nPhysical Damage: 10-20\nElemental Damage: 1-9, 5-15\nAttacks per Second: 1.5'
  assert.equal(parseItem(text).weaponDps, 45)
})

test('build checkpoints accept BOM and order known levels', () => {
  const build = parseBuild('\uFEFF' + JSON.stringify({ name: 'Starter', passives: ['strength89', { id: 'energyShield', level_interval: [16, 100] }], skills: [{ id: 'Metadata/Items/Gems/SkillGemArc', level_interval: 5, support_skills: [{ id: 'ControlledDestruction' }] }] }))
  assert.equal(build.goals[0].label, 'Arc')
  assert.match(build.goals[0].detail ?? '', /Controlled Destruction/)
  assert.throws(() => parseBuild('{"name":"empty"}'))
})

test('exchange calculates direction and scopes league', () => {
  const rows = [
    { hour: 1, league: 'Standard', from: 'Div', to: 'Ex', from_volume: 1, to_volume: 100 },
    { hour: 2, league: 'Hardcore', from: 'Div', to: 'Ex', from_volume: 1, to_volume: 200 },
  ]
  assert.equal(pairHistory(rows, 'Standard', 'Ex', 'Div')[0].rate, 0.01)
  assert.equal(pairHistory(rows, 'Standard', 'Div', 'Ex').length, 1)
})

test('checks uncapped totals after a swap and reports a shortfall', () => {
  const rows = checkUpgrade(parseItem(SAMPLE_ITEM), parseItem(SAMPLE_CURRENT), { 'Cold Resistance': { current: 78, minimum: 75 }, Strength: { current: 14, minimum: 20 } })
  assert.equal(rows[0].after, 68)
  assert.equal(rows[0].gap, 7)
  assert.equal(rows[1].after, 26)
  assert.equal(rows[1].gap, 0)
})
