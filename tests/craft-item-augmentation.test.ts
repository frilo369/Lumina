import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CatalogEntry } from '../src/intelligence'
import type { CraftEmulatorSession } from '../src/craft-emulator'
import { craftAugmentSocketLimit, previewArtificersOrb, renderCraftSocketPreview, submitCraftSocketPreview } from '../src/craft-item-augmentation'

const make = (id: string, name: string, category: string, facts: string[]): CatalogEntry =>
  ({ id: 'base:Metadata/Items/' + id, kind: 'base', name, category, facts })
const one = ['Socket limit \u00b7 1']
const two = ['Socket limit \u00b7 2']
const wand = make('Weapons/OneHandWeapons/Wands/FourWand7', 'Acrid Wand', 'Wands', one)
const staff = make('Weapons/TwoHandWeapons/Staves/FourStaff1', 'Ashen Staff', 'Staves', two)
const bow = make('Weapons/TwoHandWeapons/Bows/FourBow6', 'Dualstring Bow', 'Bows', two)
const cuirass = make('Armours/BodyArmours/FourBodyStr15', 'Abyssal Cuirass', 'Body Armours', two)
const buckler = make('Armours/Shields/FourShieldDex1', 'Leather Buckler', 'Bucklers', one)

test('Artificer preview adds exactly one socket using the exact catalog limit and does not mutate state', () => {
  const input = { ...bow, facts: [...bow.facts, 'Some other fact'] }
  const before = structuredClone(input)
  assert.deepEqual(previewArtificersOrb(input, 1), { currency: "Artificer's Orb", before: 1, after: 2, limit: 2 })
  assert.deepEqual(input, before)
  for (const base of [staff, bow, cuirass]) assert.equal(craftAugmentSocketLimit(base), 2)
  for (const base of [wand, buckler]) assert.equal(previewArtificersOrb(base, 0)?.after, 1)
  assert.equal(previewArtificersOrb(wand, 1), undefined)
  assert.equal(previewArtificersOrb(bow, 2), undefined)
  assert.equal(previewArtificersOrb(bow, 3), undefined)
  assert.equal(previewArtificersOrb(bow, 0, true), undefined)
  assert.equal(previewArtificersOrb(bow, 0.5), undefined)
  assert.equal(previewArtificersOrb(bow, -1), undefined)
})

test('Artificer preview refuses unsupported or exotic bases and uncertain caps', () => {
  const sceptre = make('Weapons/OneHandWeapons/Sceptres/FourSceptre11', 'Aromatic Sceptre', 'Sceptres', one)
  assert.equal(craftAugmentSocketLimit(sceptre), undefined)
  const ring = make('Rings/FourRing4', 'Sapphire Ring', 'Rings', one)
  assert.equal(craftAugmentSocketLimit(ring), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, category: 'Wands' }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, id: staff.id + 'Verisium' }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, id: staff.id + 'Endgame' }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, facts: ['Socket limit \u00b7 3'] }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, facts: [...one, ...two] }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, facts: [] }), undefined)
  assert.equal(craftAugmentSocketLimit({ ...staff, kind: 'unique' }), undefined)
})


test('socket worksheet starts blank, verifies session catalog facts and never touches another preview', () => {
  const snapshot = Object.freeze({ base: Object.freeze({ ...bow, facts: [...bow.facts] }), level: 50, catalogPatch: "1.0.0.3.3", pool: [], steps: [] })
  const session: CraftEmulatorSession = snapshot
  const separate: CraftEmulatorSession = { ...session }
  const form = new FormData()
  const submit = (count: string) => {
    form.set('currentSockets', count)
    submitCraftSocketPreview(session, form)
    return renderCraftSocketPreview(session)
  }
  assert.match(renderCraftSocketPreview(session), /name="currentSockets"[^>]*value=""/)
  assert.match(submit('1'), /1 to 2.*ordinary limit 2/)
  assert.match(renderCraftSocketPreview(separate), /name="currentSockets"[^>]*value=""/)
  assert.match(submit('2'), /already at the ordinary socket limit/)
  assert.match(submit('3'), /exceeds the ordinary base limit/)
  assert.match(submit(''), /Enter the current whole number/)
  assert.equal(renderCraftSocketPreview({ ...session, base: { ...session.base, facts: [] } }), '')
  assert.equal(renderCraftSocketPreview({ ...session, catalogPatch: null }), '')
  assert.deepEqual(session.steps, [])
})
