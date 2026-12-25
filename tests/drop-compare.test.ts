import test from 'node:test'
import assert from 'node:assert/strict'
import { comparableDrops, compareRows, compareTable, goalFit } from '../src/drop-compare'
import { parseItem, SAMPLE_CURRENT, SAMPLE_ITEM } from '../src/items'
import type { GearBaseline } from '../src/gear'

const boots = parseItem(SAMPLE_ITEM)
const current = parseItem(SAMPLE_CURRENT)
const ref: GearBaseline = {
  itemClass: current.itemClass, name: current.name, text: current.raw, slot: 2,
  thresholds: { 'Cold Resistance': {current: 75, minimum: 75}, Dexterity: {current: 24, minimum: 12} },
}

test('comparison matches class, deduplicates copies and keeps the newest recorded price', () => {
  const drops = comparableDrops(boots, [
    {raw:'broken', source:'Recent'},
    {raw:SAMPLE_ITEM.replace('Boots', 'Gloves'), source:'Recent'},
    {raw:SAMPLE_ITEM + '\n--------\nUnidentified', source:'Recent'},
    {raw:SAMPLE_CURRENT, source:'Recent'},
    {raw:SAMPLE_ITEM.replaceAll('\n', '\r\n'), source:'Shortlist', askingPrice:{amount:5, currency:'Divine Orb', recordedAt:40}},
    {raw:SAMPLE_ITEM, source:'Goal', askingPrice:{amount:7, currency:'Divine Orb', recordedAt:10}},
  ],ref)
  assert.equal(drops.length, 2)
  assert.equal(drops[0].baseline?.slot, 2)
  assert.equal(drops[1].askingPrice?.amount, 5)
  assert.equal(comparableDrops(parseItem(SAMPLE_ITEM + '\n--------\nUnidentified'), [], ref).length,0)
})

test('percentage points, lower requirements and unchanged stats use the reference column', () => {
  const lower = parseItem(SAMPLE_ITEM.replace('Level: 25','Level: 20'))
  const rows = compareRows([current, lower], true)
  assert.deepEqual(rows.find(r => r.label === 'Cold Resistance')?.cells[1], {value:'8%',change:'-10 pp',tone:'loss'})
  assert.deepEqual(rows.find(r => r.label === 'Level')?.cells[1], {value:'20',change:'-5',tone:'gain'})
  assert.equal(rows.some(r => r.group === 'Requirements' && r.label === 'Dexterity'),false)
  assert.equal(compareRows([lower, current], false).find(r => r.label === 'Movement Speed')?.cells[1].change,'-5 pp')
})

test('conditional modifiers and missing DPS never become zero or a guaranteed gain', () => {
  const mod = parseItem(SAMPLE_ITEM + '\n+35% to Cold Resistance while moving')
  const row = compareRows([current, mod], true).find(r => r.label === 'Cold Resistance')
  assert.deepEqual(row?.cells[1], {value:'Review',change:'',tone:''})
  const bow = parseItem('Item Class: Bows\nRarity: Normal\nBow\n--------\nPhysical Damage: 10-20\nAttacks per Second: 1.50')
  const other = parseItem('Item Class: Bows\nRarity: Normal\nBow')
  assert.equal(compareRows([bow, other], true).find(r => r.label === 'Weapon DPS')?.cells[1].value,'Review')
})

test('changing reference keeps saved limits anchored to equipped gear and escapes pasted markup', () => {
  const hostile = parseItem(SAMPLE_ITEM.replace('Bramble Pace','<img src=x>') + '\n<script>test</script>')
  const drops = comparableDrops(hostile, [], ref)
  const html = compareTable(drops,drops[1],'Modifiers',true)
  assert.match(html,/Cold Resistance short by 10 pp/)
  assert.match(html,/Need 4 more Dexterity to equip/)
  assert.doesNotMatch(html,/<img src=x>|<script>/)
  assert.match(html,/&lt;script&gt;/)
})

test('missing item targets use percentage points and uncertain rolls require review', () => {
  const goal = {requirements: [{key:'ColdResist' as const,min:18}]}
  assert.match(goalFit(current, goal), /All 1 item targets met/)
  assert.match(goalFit(boots, goal), /Cold Res short by 10 pp/)
  assert.match(goalFit(parseItem(SAMPLE_ITEM + '\n+15% to Cold Resistance while moving'), goal), /Review Cold Res/)
})

test('Runic Ward appears in core comparison rows', () => {
  const a = parseItem('Item Class: Helmets\nRarity: Rare\nAlpha\nRunic Crown\n--------\nRunic Ward: 120')
  const b = parseItem('Item Class: Helmets\nRarity: Rare\nBeta\nRunic Crown\n--------\nRunic Ward: 180')
  const rows = compareRows([a, b], true)
  const ward = rows.find(r => r.label === 'Runic Ward')
  assert.ok(ward)
  assert.equal(ward.cells[1].change, '+60')
})
