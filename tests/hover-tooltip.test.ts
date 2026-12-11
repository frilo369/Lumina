import assert from 'node:assert/strict'
import test from 'node:test'
import type { GemInfo, PlannerItem } from '../src/planner/api'
import { equippedItemTooltipText, gemTipAttr, parseGemTipAttr, plannerItemTooltipText, renderGemTooltipHtml, renderItemTooltipHtml } from '../src/planner/hover-tooltip'

test('gem tooltip queries round-trip socket positions, candidate IDs and names', () => {
  for (const query of [
    { group: 2, index: 3, id: 'GemFireball' },
    { id: 'Metadata/Items/Gems/SkillGemLightningArrow', level: 6, quality: 0 },
    { name: 'Gem with: "quotes" & symbols', quality: 20 },
  ]) assert.deepEqual(parseGemTipAttr(gemTipAttr(query)), query)

  assert.deepEqual(parseGemTipAttr('slot:2:3'), { group: 2, index: 3 })
  assert.deepEqual(parseGemTipAttr('id:GemFireball'), { id: 'GemFireball' })
  assert.deepEqual(parseGemTipAttr('name:Companion: Wolf'), { name: 'Companion: Wolf' })
  for (const bad of ['slot:0:2', 'slot:1:2:3', 'id:', '{', '{"group":1}', '{"name":"A","quality":-2}', '[]', 'null']) {
    assert.equal(parseGemTipAttr(bad), undefined)
  }
})

const active: GemInfo = {
  name: 'Lightning Arrow <test>', gem_type: 'Attack', support: false, color: 2, lineage: false,
  legacy: false, tier: 1, corrupted: false,
  tags: ['Projectile', 'Lightning', 'AoE'],
  props: [{ label: 'Tier', value: '1' }, { label: 'Cost', value: '6 Mana' }, { label: 'Weapon', value: 'Bow' }],
  description: 'Fire an arrow & strike enemies.',
  sections: [
    { label: 'Arrow', lines: [{ text: 'Converts 40% of Physical Damage to Lightning Damage' }] },
    { label: 'Beam <test>', lines: [{ text: 'Hits <4> nearby enemies', unsupported: true }] },
  ],
  quality_lines: ['Chains +1 time'],
}

test('gem tooltip renders colored titles, properties, labeled stats, quality and escaped text', () => {
  const html = renderGemTooltipHtml(active)
  assert.match(html, /tone-dex/)
  assert.match(html, /data-no-poe-terms>Lightning Arrow &lt;test&gt;/)
  assert.match(html, /Attack.*Tier 1/)
  assert.match(html, /Projectile · Lightning · AoE/)
  assert.match(html, /<dt>Cost<\/dt><dd>6 Mana<\/dd>/)
  assert.match(html, /Fire an arrow &amp; strike enemies/)
  assert.match(html, /<h4>Beam &lt;test&gt;<\/h4>/)
  assert.match(html, /Hits &lt;4&gt; nearby enemies/)
  assert.match(html, /poe-hover-unsupported/)
  assert.match(html, /At \+20% Quality.*Chains \+1 time/)
  assert.doesNotMatch(html, /<test>|<4>/)
})

test('lineage support tooltip shows its family, multiplier, flavour, and corruption', () => {
  const html = renderGemTooltipHtml({
    ...active,
    name: 'Support "Alpha"', gem_type: 'Lineage Support', support: true, lineage: true, color: 1,
    family: 'Elemental Focus', tags: ['Support'], description: 'Supports attacks.',
    props: [{ label: 'Cost & Reservation Multiplier', value: '120%' }, { label: 'Tier', value: '1' }],
    sections: [{ label: 'Support', lines: [{ text: 'Supported skills deal 25% more Elemental Damage' }] }],
    quality_lines: [], flavour: ['Light & shadow', 'Second line'], corrupted: true,
  })
  assert.match(html, /tone-spirit/)
  assert.match(html, /Support &quot;Alpha&quot;/)
  assert.match(html, /Cost &amp; Reservation Multiplier.*120%/)
  assert.match(html, /Category.*Elemental Focus/)
  assert.match(html, /more Elemental Damage/)
  assert.match(html, /Light &amp; shadow<br>Second line/)
  assert.match(html, /poe-hover-flags">Corrupted/)
  assert.doesNotMatch(html, /Tier 1|At \+20% Quality/)
})

test('rare item tooltip shows properties, requirements and grouped affixes', () => {
  const html = renderItemTooltipHtml(`Item Class: Body Armours
Rarity: Rare
Storm Vest <test>
Iron Vest
--------
Quality: +20% (augmented)
Armour: 124 (augmented)
Evasion Rating: 67
Energy Shield: 19
--------
Requires: Level 30, 15 Str, 25 Dex, 35 Int
--------
Sockets: S S
Item Level: 48
--------
Allocates Arcane Surge (enchant)
+5 to Fire Resistance (rune)
+10 to Spirit (implicit)
--------
+12 to maximum Life (fractured)
+18 to Mana (explicit)`, 'Body Armour')
  assert.match(html, /tone-rare/)
  assert.match(html, /data-no-poe-terms>Storm Vest &lt;test&gt;/)
  assert.match(html, /Iron Vest.*Body Armour/)
  assert.match(html, /<dt>Armour<\/dt><dd>124<\/dd>/)
  assert.match(html, /Evasion Rating.*67.*Energy Shield.*19/)
  assert.match(html, /Item Level.*48.*Sockets.*S S/)
  assert.match(html, /Requires Level 30, 15 Str, 25 Dex, 35 Int/)
  assert.match(html, /Enchant.*Allocates Arcane Surge.*Rune.*Fire Resistance.*Implicit.*Spirit.*Fractured.*maximum Life.*Explicit.*Mana/)
  assert.doesNotMatch(html, /\(augmented\)|\(rune\)|<test>/)
})

test('corrupted unique tooltip retains the weapon stats and separates the corruption modifier', () => {
  const html = renderItemTooltipHtml(`Item Class: Bows
Rarity: Unique
Storm & Thorn
Ash Bow
--------
Physical Damage: 10-20
Elemental Damage: 4-8
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Adds 2 to 4 Cold Damage (corrupted)
--------
Corrupted`)
  assert.match(html, /tone-unique/)
  assert.match(html, /Storm &amp; Thorn/)
  assert.match(html, /Physical Damage.*10-20.*Elemental Damage.*4-8.*Critical Hit Chance.*5.00%.*Attacks per Second.*1.20/)
  assert.match(html, /<h4>Corrupted<\/h4>.*Adds 2 to 4 Cold Damage.*poe-hover-flags">Corrupted/)
})

test('compact PoB2 item text keeps the active variant and original modifier groups', () => {
  const item: PlannerItem = {
    id: 1, name: 'Dusk Band', base: 'Sapphire Ring', rarity: 'RARE', type: 'Ring', slots: ['Ring 1'],
    other_sets: 0, corrupted: true, crafted: false, anointable: false,
    text: 'Rarity: RARE\nDusk Band\nSapphire Ring\nItem Level: 24\nVariant: A\nVariant: B\nSelected Variant: 2\n' +
      'LevelReq: 16\nImplicits: 2\n{enchant}Allocates Focus\n+22% to Cold Resistance\n' +
      '{variant:1}+1 to Dexterity\n{variant:2}{fractured}+10 to Dexterity\nCorrupted',
  }
  const html = renderItemTooltipHtml(plannerItemTooltipText(item), 'Ring 1')
  assert.match(html, /Requires Level 16/)
  assert.match(html, /Enchant.*Allocates Focus.*Implicit.*Cold Resistance.*Fractured.*\+10 to Dexterity/)
  assert.match(html, /poe-hover-flags">Corrupted/)
  assert.doesNotMatch(html, /\+1 to Dexterity|Implicits:|Selected Variant|\{fractured\}/)
})

test('equipped item tooltips adapt one-shot reports and handle missing raw text', () => {
  const gear = {
    name: 'Amber Band', base: 'Ruby Ring', rarity: 'RARE', slot: 'Ring 2', corrupted: true,
    text: 'Rarity: RARE\nAmber Band\nRuby Ring\nImplicits: 1\n+10% to Fire Resistance\n+25 to maximum Life\nCorrupted',
  }
  const html = renderItemTooltipHtml(equippedItemTooltipText(gear), gear.slot)
  assert.match(html, /Amber Band.*Ruby Ring.*Ring 2/)
  assert.match(html, /Implicit.*Fire Resistance.*Explicit.*maximum Life/)
  assert.match(renderItemTooltipHtml(equippedItemTooltipText({ ...gear, text: '' })), /Amber Band.*poe-hover-flags">Corrupted/)
})
