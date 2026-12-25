import { describePobResistance, clearPobSwapRows, formatPobSwapSummary, getPobSwapRows, importPobSwapRows } from '../src/pob-swap-results'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseItem } from '../src/items'
import { canHandOffPobItem, copyItemToPob, readPobPriceItem } from '../src/pob-price-handoff'

const raw = 'Item Class: Rings\nRarity: Rare\nAsh Grasp\nRuby Ring\n--------\n+75 to maximum Life'

test('copy to PoB2 preserves the exact item and only opens the editor after copying', async () => {
  const calls: string[] = []
  await copyItemToPob(parseItem(raw), async value => { calls.push(value) }, () => { calls.push('open') })
  assert.deepEqual(calls, [raw, 'open'])
})

test('copy to PoB2 leaves the workspace alone on a clipboard failure or an unidentified capture', async () => {
  let opened = 0
  await assert.rejects(copyItemToPob(parseItem(raw), async () => { throw new Error('denied') }, () => { opened++ }), /Could not copy/)
  const unknown = parseItem(raw + '\n--------\nUnidentified')
  assert.equal(canHandOffPobItem(unknown), false)
  await assert.rejects(copyItemToPob(unknown, async () => { assert.fail('must not copy') }, () => { opened++ }), /identified equipment/)
  assert.equal(opened, 0)
})

test('return handoff only accepts a complete identified item and preserves copied modifiers', async () => {
  let reads = 0
  const item = await readPobPriceItem(async () => { reads++; return raw })
  assert.equal(reads, 1)
  assert.equal(item.raw, raw)
  await assert.rejects(readPobPriceItem(async () => raw.replace('Item Class: Rings\n', '')), /no verified Item Class/)
  await assert.rejects(readPobPriceItem(async () => raw + '\n--------\nUnidentified'), /identified equipment/)
  await assert.rejects(readPobPriceItem(async () => { throw new Error('denied') }), /Could not read the clipboard/)
})

test('PoB2 rare export compares the exact verified base and never imports simulated rolls', async () => {
  const simulated = 'Rarity: RARE\r\nAsh Grasp\r\nRuby Ring\r\nItem Level: 80\r\n{range:0.6}+100 to maximum Life'
  const record = { id: 'ruby', kind: 'base', name: 'Ruby Ring', category: 'Rings', facts: [] }
  const item = await readPobPriceItem(async () => simulated, async base => {
    assert.equal(base, 'Ruby Ring')
    return [record, { ...record, name: 'Golden Ring' }]
  })
  assert.equal(item.base, 'Ruby Ring')
  assert.equal(item.itemClass, 'Rings')
  assert.equal(item.itemLevel, undefined)
  assert.deepEqual(item.modifiers, [])
  assert.deepEqual(item.flags, ['PoB2 base comparison'])
  assert.equal(canHandOffPobItem(item), false)
  await assert.rejects(readPobPriceItem(async () => simulated, async () => [record, { ...record, id: 'other' }]), /one exact PoB2 base/)
  await assert.rejects(readPobPriceItem(async () => simulated + '\nBase Type Id: Other', async () => assert.fail('must not resolve')), /no verified Item Class/)
  await assert.rejects(readPobPriceItem(async () => simulated.replace('RARE', 'UNIQUE'), async () => assert.fail('must not resolve')), /no verified Item Class/)
})

test('equipped slot handoff verifies only the selected base and rejects extra text', async () => {
  const copied = 'Lumina PoB2 base: Ruby Ring'
  const lookup = async (name: string) => {
    assert.equal(name, 'Ruby Ring')
    return [{ id: 'ruby', kind: 'base', name, category: 'Rings', facts: [] }]
  }
  const item = await readPobPriceItem(async () => copied, lookup)
  assert.equal(item.base, 'Ruby Ring')
  assert.deepEqual(item.modifiers, [])
  await assert.rejects(readPobPriceItem(async () => copied + '\n+75 Life', lookup), /complete/)
})

test('PoB2 swap snapshots are item-bound and keep slot-specific results separate', () => {
  const text = ['Lumina PoB2 swap v1', Buffer.from(raw).toString('hex'), '700\t0', 'Ring 1\t725\t0', 'Ring 2\t780\t15'].join('\n')
  const rows = importPobSwapRows(text, raw.replaceAll('\n', '\r\n'))
  assert.deepEqual(rows.slots.map(slot => [slot.slot, slot.life - rows.life]), [['Ring 1', 25], ['Ring 2', 80]])
  const changedRoll = raw.replace('+75', '+76')
  assert.throws(() => importPobSwapRows(text, changedRoll), /different item/)
  assert.equal(getPobSwapRows(changedRoll), undefined)
  assert.throws(() => importPobSwapRows(text + '\nRing 1\t1\t1', raw), /Copy swap results/)
  assert.throws(() => importPobSwapRows(text.replace('780', 'NaN'), raw), /Copy swap results/)
  clearPobSwapRows()
  assert.equal(getPobSwapRows(raw), undefined)
})

test('new snapshots distinguish effective resistance, cap, overcap and negative resistance', () => {
  const old = '700\t0\t75\t75\t12\t-20\t75\t0\t40\t75\t0\t10\t75\t0'
  const next = '780\t15\t75\t75\t27\t5\t75\t0\t40\t75\t0\t10\t75\t0'
  const text = ['Lumina PoB2 swap v2', Buffer.from(raw).toString('hex'), old, 'Ring 2\t' + next].join('\n')
  const snap = importPobSwapRows(text, raw)
  const r = snap.resistances!
  const other = snap.slots[0].resistances!
  assert.equal(describePobResistance(r.Fire, other.Fire), '75% / 75% cap (27 pp over cap; +15 pp overcap)')
  assert.equal(describePobResistance(r.Cold, other.Cold), '5% / 75% cap (70 pp below cap; +25 pp effective)')
  assert.throws(() => importPobSwapRows(text.replace('75\t75\t27','76\t75\t27'), raw), /Copy swap results/)
  clearPobSwapRows()
})

test('swap DPS accepts verified zero without treating unavailable as zero', () => {
  const defenses = '700\t0' + '\t0\t75\t0'.repeat(4)
  const parts = ['Lumina PoB2 swap v3', Buffer.from(raw).toString('hex'), defenses + '\t1401',
    'Ring 1\t' + defenses + '\t0', 'Ring 2\t' + defenses + '\t-']
  const report = importPobSwapRows(parts.join('\n'), raw)
  assert.equal(report.fullDps, 140.1)
  assert.deepEqual(report.slots.map(slot => slot.fullDps), [0, null])
  assert.throws(() => importPobSwapRows(parts.join('\n').replace('\t1401','\t1e9'), raw), /Copy swap results/)
  clearPobSwapRows()
})

test('PoB2 swap v4 keeps validated source build and item-set labels', () => {
  const raw = 'Item Class: Rings\nRarity: Rare\nExact Ring\nRuby Ring'
  const stats = '700\t0\t75\t75\t12\t-20\t75\t0\t40\t75\t0\t10\t75\t0\t1401'
  const context = Buffer.from('Ranger & Bosses').toString('hex') + '\t' + Buffer.from('Map Gear').toString('hex')
  const text = ['Lumina PoB2 swap v4', Buffer.from(raw).toString('hex'), context, stats, 'Ring 1\t' + stats].join('\n')
  assert.deepEqual(importPobSwapRows(text, raw).context, { build: 'Ranger & Bosses', itemSet: 'Map Gear' })
  assert.throws(() => importPobSwapRows(text.replace(context, '0a\t' + Buffer.from('Map Gear').toString('hex')), raw))
  assert.throws(() => importPobSwapRows(text.replace(context, 'ff\t' + Buffer.from('Map Gear').toString('hex')), raw))
})

test('PoB2 summary preserves signed deltas and distinguishes zero from unavailable', () => {
  const summary = formatPobSwapSummary('Ash Grasp (Ruby Ring)', {
    context: { build: 'Fixture Ranger', itemSet: 'Map Gear' }, life: 700, energyShield: 15, fullDps: 140.1,
    slots: [{ slot: 'Ring 1', life: 725, energyShield: 0, fullDps: 0 }, { slot: 'Ring 2', life: 680, energyShield: 0, fullDps: null }],
  })
  assert.match(summary, /Build: Fixture Ranger \| Item set: Map Gear/)
  assert.match(summary, /Ring 1:\nPoB2 Full DPS: 0 \(-140\.1\)\nLife: 725 \(\+25\)\nEnergy Shield: 0 \(-15\)/)
  assert.match(summary, /Ring 2:\nPoB2 Full DPS: Unavailable\nLife: 680 \(-20\)/)
  assert.doesNotMatch(summary, /Trade search|asking price/)
})

test('PoB2 unchanged view marks only stats known to be equal in every slot', async () => {
  const { renderPobSwapSnapshot } = await import('../src/pob-swap-view')
  const html = renderPobSwapSnapshot({ life: 700, energyShield: 0, fullDps: null,
    slots: [{ slot: 'Ring 1', life: 700, energyShield: 1, fullDps: null }, { slot: 'Ring 2', life: 700, energyShield: 0, fullDps: null }],
  })
  assert.match(html, /<tr data-pob-unchanged><th scope="row">Life/)
  assert.doesNotMatch(html, /<tr data-pob-unchanged><th scope="row">(PoB2 Full DPS|Energy Shield)/)
  assert.match(html, /1 unchanged stat hidden/)
})

test('Chaos Inoculation snapshot resistance displays Immune (CI)', () => {
  const ci = { effective: 100, cap: 100, overcap: 0 }
  assert.equal(describePobResistance(ci, ci, 'Chaos'), 'Immune (CI)')
  assert.equal(describePobResistance(ci, ci, 'Fire'), '100% / 100% cap (at cap)')
})

test('PoB2 resistance swap cells style gain, loss, and below-cap spans without altering text', async () => {
  const { renderPobSwapSnapshot } = await import('../src/pob-swap-view')
  const base = { effective: 75, cap: 75, overcap: 12 }
  const ring1 = { effective: 75, cap: 75, overcap: 27 }
  const ring2 = { effective: 65, cap: 75, overcap: 0 }
  const html = renderPobSwapSnapshot({
    life: 700,
    energyShield: 0,
    resistances: { Fire: base, Cold: base, Lightning: base, Chaos: base },
    slots: [
      { slot: 'Ring 1', life: 700, energyShield: 0, resistances: { Fire: ring1, Cold: base, Lightning: base, Chaos: base } },
      { slot: 'Ring 2', life: 700, energyShield: 0, resistances: { Fire: ring2, Cold: base, Lightning: base, Chaos: base } },
    ],
  })
  assert.match(html, /class="pob-swap-gain">\+15 pp overcap<\/span>/)
  assert.match(html, /class="pob-swap-warn">10 pp below cap<\/span>/)
  assert.match(html, /class="pob-swap-loss">-10 pp effective<\/span>/)
  const plain = html.replace(/<[^>]+>/g, '')
  assert.ok(plain.includes('75% / 75% cap (27 pp over cap; +15 pp overcap)'))
  assert.ok(plain.includes('65% / 75% cap (10 pp below cap; -10 pp effective; -12 pp overcap)'))
})
