import { describeCraftChanceOutcome } from '../src/craft-chance-preview'
import { renderCraftBlessedPreview, submitCraftBlessedPreview } from '../src/craft-blessed-preview'
import essenceData from '../src/craft-essence-data.json'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runCraftSequence } from '../src/craft-sequence'
import {
  craftObservedStartFromCopy, useObservedCraftStart, applyReplacementEssence, craftedCraftAffixId, eligibleEssenceRemovals, eligibleGreaterExaltSeconds, eligibleReplacementEssences, applyCraftEssence, eligibleCraftEssences, applyCraftAlchemy, applyCraftChaos, applyCraftEmulator, createCraftEmulator, craftEmulatorBaseFromCopy, currentCraftAffixes, eligibleAlchemyAffixes, eligibleChaosRemovals, eligibleChaosReplacements, eligibleCraftAffixes,
  craftOperationMinimum, craftSessionMaterials, lastCraftDelta, fracturedCraftAffixId, emulatorRarity, resetCraftEmulator, undoCraftEmulator, type CraftEmulatorOperation, type CraftEmulatorSession,
} from '../src/craft-emulator'

const base = { id:'base:Metadata/Items/Rings/FourRing4', kind:'base', name:'Sapphire Ring', category:'Rings', facts:[] }
const row = (name: string, groups: string[], level = 1, weight: number | undefined = 100) =>
  ({ name, groups, lines: [name === 'Frosted' ? 'Adds 1 to (2-3) Cold damage to Attacks' : name], level, weight })
const prefix = [row('Frosted',['ColdDamage']), row('Chilled',['ColdDamage'],8), row('Heated',['FireDamage']),
  row('Thickened',['Life']), row('Too high',['Other'],72), row('Zero weight',['Other'],1,0), row('Unknown group',[])]
const suffix = [row('of the Bear',['Strength']), row('of the Fox',['Dexterity']),
  row('of the Novice',['Intelligence']), row('of the Unproven',['ColdDamage','Broken'])]

const names = (s: CraftEmulatorSession, op: CraftEmulatorOperation) => eligibleCraftAffixes(s,op).map(affix=>affix.name)
function add(s: CraftEmulatorSession, op: CraftEmulatorOperation, name: string) {
  const match = eligibleCraftAffixes(s,op).find(row=>row.name===name)
  assert.ok(match, name)
  return applyCraftEmulator(s,op,match.id)
}

test('local craft uses a hand-picked catalog range with verified rarity, level, group and slots', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  assert.equal(emulatorRarity(blank),'Normal')
  assert.deepEqual(names(blank,'augment'),[])
  assert.deepEqual(names(blank,'transmute'),['Frosted','Chilled','Heated','Thickened','of the Bear','of the Fox','of the Novice','of the Unproven'])
  const magic = add(blank,'transmute','Frosted')
  assert.equal(emulatorRarity(magic),'Magic')
  assert.equal(magic.steps[0].affix.lines[0],'Adds 1 to (2-3) Cold damage to Attacks')
  assert.deepEqual(names(magic,'augment'),['of the Bear','of the Fox','of the Novice'])
  assert.ok(!names(magic,'regal').includes('Chilled'))
  assert.ok(!names(magic,'regal').includes('of the Unproven'))
  const augmented = add(magic,'augment','of the Bear')
  assert.deepEqual(names(augmented,'augment'),[])
  const rare = add(augmented,'regal','Heated')
  assert.equal(emulatorRarity(rare),'Rare')
  assert.equal(rare.steps.length,3)
  const full = add(add(add(rare,'exalt','Thickened'),'exalt','of the Fox'),'exalt','of the Novice')
  assert.equal(full.steps.length,6)
  assert.deepEqual(names(full,'exalt'),[])
  assert.throws(()=>applyCraftEmulator(full,'exalt',blank.pool[0].id),/not eligible/)
  assert.throws(()=>applyCraftEmulator(magic,'augment',blank.pool[0].id),/not eligible/)
  assert.deepEqual(undoCraftEmulator(rare),augmented)
  assert.deepEqual(resetCraftEmulator(full),blank)
  assert.deepEqual(blank.steps,[])
})

test('inventory emulator accepts only complete normal supported copies and rejects unverified catalog input', () => {
  const normal = 'Item Class: Rings\nRarity: Normal\nSapphire Ring\n--------\nItem Level: 35\n--------\n+25% to Cold Resistance (implicit)'
  assert.deepEqual(craftEmulatorBaseFromCopy(normal),{name:'Sapphire Ring',level:35})
  assert.throws(()=>craftEmulatorBaseFromCopy(normal+'\n--------\nCorrupted'),/unmodified Normal/)
  assert.throws(()=>craftEmulatorBaseFromCopy(normal+'\n--------\n+20 to maximum Life (explicit)'),/unmodified Normal/)
  assert.throws(()=>craftEmulatorBaseFromCopy(normal.replace('Rarity: Normal','Rarity: Rare')),/unmodified Normal/)
  assert.throws(()=>craftEmulatorBaseFromCopy(normal.replace('Item Level: 35','Item Level: 0')),/item level/)
  assert.throws(()=>craftEmulatorBaseFromCopy(normal.replace('Item Class: Rings','Item Class: Jewels')),/unmodified Normal/)
  assert.throws(()=>createCraftEmulator({...base,category:'Bows'},35,prefix,suffix),/exact ordinary equipment base/)
  assert.throws(()=>createCraftEmulator(base,35,[{...prefix[0],weight:undefined}],[]),/No standard/)
  assert.throws(()=>createCraftEmulator(base,35,Array(600).fill(prefix[0]),suffix),/truncated/)
})

test('ordinary PoE 2 armour and weapon families retain exact catalog gates', () => {
  const variants = [
    ['Leather Vest','Body Armours','Armours/BodyArmours/FourBodyDex1'],
    ['Rawhide Boots','Boots','Armours/Boots/FourBootsDex1'],
    ['Crude Bow','Bows','Weapons/TwoHandWeapons/Bows/FourBow1'],
    ['Withered Wand','Wands','Weapons/OneHandWeapons/Wands/FourWand1'],
  ]
  for (const [name,category,path] of variants) {
    const session = createCraftEmulator({...base,name,category,id:'base:Metadata/Items/'+path},35,prefix,suffix)
    assert.equal(emulatorRarity(add(session,'transmute','Frosted')),'Magic')
    assert.deepEqual(craftEmulatorBaseFromCopy('Item Class: '+category+'\nRarity: Normal\n'+name+'\n--------\nItem Level: 35'),{name,level:35})
    assert.throws(()=>createCraftEmulator({...base,name,category,id:'base:Metadata/Items/'+path+'Verisium'},35,prefix,suffix),/ordinary equipment/)
  }
  assert.throws(()=>createCraftEmulator({...base,facts:['Drop level · 40']},35,prefix,suffix),/below/)
  assert.throws(()=>createCraftEmulator({...base,id:'base:Metadata/Items/Rings/FourRing13a'},35,prefix,suffix),/ordinary equipment/)
  assert.throws(()=>craftEmulatorBaseFromCopy('Item Class: Body Armours\nRarity: Normal\nLeather Vest\n--------\nItem Level: 35\n--------\nSockets: S'),/unmodified Normal/)
})

test('chosen annulment removes one active modifier, frees its group, and cannot remove the final modifier', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  assert.deepEqual(names(blank,'annul'),[])
  const one = add(blank,'transmute','Frosted')
  assert.deepEqual(names(one,'annul'),[])
  const two = add(one,'augment','of the Bear')
  assert.deepEqual(names(two,'annul'),['Frosted','of the Bear'])
  const after = add(two,'annul','Frosted')
  assert.equal(emulatorRarity(after),'Magic')
  assert.deepEqual(currentCraftAffixes(after).map(row=>row.name),['of the Bear'])
  assert.ok(names(after,'augment').includes('Chilled'))
  assert.ok(!names(after,'augment').includes('of the Fox'))
  assert.deepEqual(names(after,'annul'),[])
  assert.throws(()=>applyCraftEmulator(after,'annul',two.steps[0].affix.id),/not eligible/)
  assert.deepEqual(undoCraftEmulator(after),two)
  const rare = add(two,'regal','Heated')
  const rareAfter = add(rare,'annul','Frosted')
  assert.equal(emulatorRarity(rareAfter),'Rare')
  assert.equal(currentCraftAffixes(rareAfter).length,2)
  assert.ok(names(rareAfter,'exalt').includes('Chilled'))
  assert.deepEqual(resetCraftEmulator(rareAfter),blank)
})

test('manual sequence revalidates each step and distinguishes target reached from retained', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  const byName = (name: string) => blank.pool.find(row=>row.name===name)!.id
  const target = byName('Frosted')
  const steps = [
    {operation:'transmute',affixId:target},
    {operation:'augment',affixId:byName('of the Bear')},
    {operation:'annul',affixId:target},
  ] as const
  const result=runCraftSequence(blank,steps,{mode:'manual',targetId:target})
  assert.equal(result.applied,3)
  assert.equal(result.firstHitStep,1)
  assert.equal(result.targetAtEnd,false)
  assert.equal(result.status,'complete')
  assert.deepEqual(currentCraftAffixes(result.final).map(row=>row.name),['of the Bear'])
  assert.deepEqual(blank.steps,[])
  assert.equal(undoCraftEmulator(result.final).steps.length,2)
  const stop = runCraftSequence(blank,steps,{mode:'manual',targetId:target,stopAtTarget:true})
  assert.equal(stop.applied,1)
  assert.equal(stop.status,'target')
  assert.equal(stop.targetAtEnd,true)
  const already = runCraftSequence(stop.final,steps,{mode:'manual',targetId:target,stopAtTarget:true})
  assert.equal(already.firstHitStep,0)
  assert.equal(already.applied,0)
  const illegal = runCraftSequence(blank,[steps[0], {operation:'augment',affixId:byName('Chilled')}],{mode:'manual'})
  assert.equal(illegal.status,'blocked')
  assert.equal(illegal.applied,1)
  assert.match(illegal.reason!,/not legal/)
  const unchosen = runCraftSequence(blank,[{operation:'transmute'}],{mode:'manual'})
  assert.equal(unchosen.status,'blocked')
  assert.equal(unchosen.applied,0)
})

test('seeded local sequence is repeatable, filters on each step, and refuses conflicting weights', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  const steps = ['transmute','augment','regal','exalt','annul'].map(operation=>({operation: operation as CraftEmulatorOperation}))
  const options={mode:'catalog-weight',seed:42} as const
  const one=runCraftSequence(blank,steps,options)
  const two=runCraftSequence({...blank, pool:[...blank.pool].reverse()},steps,options)
  assert.deepEqual(one.final.steps,two.final.steps)
  assert.equal(one.status,'complete')
  assert.equal(currentCraftAffixes(one.final).length,3)
  assert.throws(()=>runCraftSequence(blank,steps,{...options,seed:-1}),/integer seed/)
  assert.throws(()=>runCraftSequence(blank,steps,{...options,targetId:'not in this pool'}),/target/)
  const ambiguous = createCraftEmulator(base,35,[...prefix,{...prefix[0],weight:987}],suffix)
  const refused = runCraftSequence(ambiguous,[{operation:'transmute'}],options)
  assert.equal(refused.status,'blocked')
  assert.match(refused.reason!, /weights are incomplete or conflicting/)
  const exact = runCraftSequence(ambiguous,[{operation:'transmute',affixId:ambiguous.pool[0].id}],{mode:'manual'})
  assert.equal(exact.status,'complete')
})

test('Chaos previews one atomic legal replacement, does not change rarity or count, and strictly filters unknown candidates', () => {
  const blank = createCraftEmulator(base,35,[...prefix,row('Lucky',['Luck']),row('Hidden',['Mystery'],1,0)],suffix)
  const magic = add(blank,'transmute','Frosted')
  assert.deepEqual(eligibleChaosRemovals(blank),[])
  assert.deepEqual(eligibleChaosRemovals(magic),[])
  const rare = add(add(magic,'augment','of the Bear'),'regal','Heated')
  const full = add(add(add(rare,'exalt','Thickened'),'exalt','of the Fox'),'exalt','of the Novice')
  const frost = full.steps[0].affix
  const heated = full.steps[2].affix
  const lucky = blank.pool.find(row=>row.name==='Lucky')!
  assert.deepEqual(eligibleChaosReplacements(full,frost.id).map(row=>row.name),['Lucky'])
  assert.throws(()=>applyCraftChaos(full,frost.id,heated.id),/legal replacement/)
  assert.throws(()=>applyCraftChaos(full,'no-current-affix',lucky.id),/legal replacement/)
  assert.throws(()=>applyCraftChaos(full,frost.id,frost.id),/legal replacement/)
  assert.throws(()=>applyCraftEmulator(full,'chaos',lucky.id),/not eligible/)
  assert.throws(()=>runCraftSequence(full,[{operation:'chaos'}],{mode:'catalog-weight',seed:1}),/unsupported currency/)
  const next = applyCraftChaos(full,frost.id,lucky.id)
  assert.equal(emulatorRarity(next),'Rare')
  assert.equal(currentCraftAffixes(next).length,6)
  assert.equal(next.steps.length,7)
  assert.equal(next.steps.at(-1)?.removed?.id,frost.id)
  assert.equal(next.steps.at(-1)?.affix.id,lucky.id)
  assert.ok(!currentCraftAffixes(next).some(row=>row.id===frost.id))
  assert.deepEqual(undoCraftEmulator(next),full)
  assert.equal(currentCraftAffixes(full).length,6)
  const rareOne = add(add(rare,'annul','Heated'),'annul','of the Bear')
  assert.deepEqual(eligibleChaosRemovals(rareOne),[])
})

test('Alchemy is one Normal preview with four verified affixes and exactly one undo', () => {
  const blank = createCraftEmulator(base,35,[...prefix,row('Lucky',['Luck']),row('No eligibility',['Mystery'],1,0)],suffix)
  const id = (name: string) => blank.pool.find(affix=>affix.name===name)!.id
  const chosen = ['Frosted','Heated','of the Bear','of the Fox'].map(id)
  assert.ok(!eligibleAlchemyAffixes(blank,[id('Frosted')]).some(affix=>affix.name==='Chilled'))
  assert.ok(!eligibleAlchemyAffixes(blank,[id('Frosted')]).some(affix=>affix.name==='of the Unproven'))
  assert.ok(!eligibleAlchemyAffixes(blank,[]).some(affix=>affix.name==='No eligibility'))
  for (const invalid of [chosen.slice(0,3), [...chosen, id('Lucky')], [chosen[0], chosen[0], ...chosen.slice(2)],
    [id('Frosted'),id('Heated'),id('Thickened'),id('Lucky')], [id('Frosted'),id('Chilled'),...chosen.slice(2)]]) {
    assert.throws(()=>applyCraftAlchemy(blank,invalid),/four legal/)
  }
  const result = applyCraftAlchemy(blank,chosen)
  assert.equal(result.steps.length,1)
  assert.equal(result.steps[0].operation,'alchemy')
  assert.equal(result.steps[0].additionalAffixes?.length,3)
  assert.equal(emulatorRarity(result),'Rare')
  assert.deepEqual(currentCraftAffixes(result).map(row=>row.id),chosen)
  assert.equal(emulatorRarity(blank),'Normal')
  assert.deepEqual(undoCraftEmulator(result),blank)
  assert.deepEqual(resetCraftEmulator(result),blank)
  assert.deepEqual(eligibleAlchemyAffixes(result,[]),[])
  assert.throws(()=>applyCraftAlchemy(result,chosen),/Normal or Magic/)
  assert.throws(()=>applyCraftEmulator(blank,'alchemy',chosen[0]),/not eligible/)
  assert.throws(()=>runCraftSequence(blank,[{operation:'alchemy'}],{mode:'catalog-weight',seed:1}),/unsupported currency/)
})

test('Alchemy replaces Magic modifiers atomically and Omens constrain the split', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  const id = (name: string) => blank.pool.find(affix=>affix.name===name)!.id
  const magic = add(add(blank,'transmute','Chilled'),'augment','of the Novice')
  const threePrefixes = ['Frosted','Heated','Thickened','of the Bear'].map(id)
  const threeSuffixes = ['Frosted','of the Bear','of the Fox','of the Novice'].map(id)
  const oneSuffix = eligibleAlchemyAffixes(magic,[id('of the Bear')],'prefix')
  assert.ok(oneSuffix.length > 0 && oneSuffix.every(row=>row.side==='prefix'))
  const onePrefix = eligibleAlchemyAffixes(magic,[id('Frosted')],'suffix')
  assert.ok(onePrefix.length > 0 && onePrefix.every(row=>row.side==='suffix'))
  assert.throws(()=>applyCraftAlchemy(magic,threePrefixes,'suffix'),/four legal/)
  assert.throws(()=>applyCraftAlchemy(magic,threeSuffixes,'prefix'),/four legal/)
  assert.deepEqual(eligibleAlchemyAffixes(magic,[],'invalid' as never),[])
  const thenPrefix = applyCraftAlchemy(magic,threePrefixes,'prefix')
  assert.equal(emulatorRarity(thenPrefix),'Rare')
  assert.equal(thenPrefix.steps.at(-1)?.alchemyOmen,'prefix')
  assert.deepEqual(currentCraftAffixes(thenPrefix).map(row=>row.id),threePrefixes)
  assert.deepEqual(currentCraftAffixes(magic).map(row=>row.name),['Chilled','of the Novice'])
  assert.deepEqual(undoCraftEmulator(thenPrefix),magic)
  const thenSuffix = applyCraftAlchemy(magic,threeSuffixes,'suffix')
  assert.deepEqual(currentCraftAffixes(thenSuffix).map(row=>row.id),threeSuffixes)
  assert.equal(currentCraftAffixes(thenSuffix).filter(row=>row.side==='suffix').length,3)
})

test('all ten advanced orbs enforce their tier floor without changing prior retained affixes', () => {
  const p = [row('Base prefix',['P0'],1),row('P34',['P34'],34),row('P35',['P35'],35),row('P43',['P43'],43),
    row('P44',['P44'],44),row('P49',['P49'],49),row('P50',['P50'],50),row('P69',['P69'],69),row('P70',['P70'],70)]
  const q = [row('Base suffix',['S0'],1),row('S44',['S44'],44),row('S70',['S70'],70)]
  const mk = (level: number) => createCraftEmulator(base,level,p,q)
  const normal = mk(70)
  const magic = add(normal,'transmute','Base prefix')
  const rare = add(add(magic,'augment','Base suffix'),'regal','P34')
  const variants = [
    ['greaterTransmute',44,normal,'P44'],['perfectTransmute',70,normal,'P70'],
    ['greaterAugment',44,magic,'S44'],['perfectAugment',70,magic,'S70'],
    ['greaterRegal',35,magic,'P35'],['perfectRegal',50,magic,'P50'],
    ['greaterExalt',35,rare,'P35'],['perfectExalt',50,rare,'P50'],
  ] as const
  for (const [op,floor,current,expected] of variants) {
    assert.equal(craftOperationMinimum(op),floor)
    const candidates = eligibleCraftAffixes(current,op)
    assert.ok(candidates.length && candidates.every(affix=>affix.level>=floor),op)
    assert.ok(candidates.some(affix=>affix.name===expected && affix.level===floor),op)
    assert.deepEqual(eligibleCraftAffixes({...current,level:floor-1},op),[],op)
    assert.deepEqual(eligibleCraftAffixes(op.endsWith('Transmute') ? magic : normal,op),[],op)
    const chosen = add(current,op,expected)
    assert.equal(chosen.steps.at(-1)!.operation,op)
    assert.deepEqual(currentCraftAffixes(chosen).slice(0,-1),currentCraftAffixes(current))
    assert.deepEqual(undoCraftEmulator(chosen),current)
  }
  for (const [op,floor,wanted] of [['greaterChaos',35,'P35'],['perfectChaos',50,'P50']] as const) {
    const old = currentCraftAffixes(rare).find(row=>row.name==='Base prefix')!
    assert.equal(craftOperationMinimum(op),floor)
    assert.deepEqual(eligibleChaosRemovals({...rare,level:floor-1},op),[])
    assert.ok(eligibleChaosRemovals(rare,op).includes(old))
    const replacements = eligibleChaosReplacements(rare,old.id,op)
    assert.ok(replacements.every(affix=>affix.level>=floor))
    assert.throws(()=>applyCraftChaos(rare,old.id,normal.pool.find(row=>row.name==='P43' && floor===50 || row.name==='P34')!.id,op),/legal replacement/)
    const next = applyCraftChaos(rare,old.id,replacements.find(row=>row.name===wanted)!.id,op)
    assert.equal(next.steps.at(-1)!.operation,op)
    assert.deepEqual(currentCraftAffixes(next).map(row=>row.name),['Base suffix','P34',wanted])
    assert.deepEqual(undoCraftEmulator(next),rare)
    assert.throws(()=>runCraftSequence(rare,[{operation:op}],{mode:'catalog-weight',seed:1}),/unsupported currency/)
  }
  const sequence = runCraftSequence(normal,[{operation:'greaterTransmute',affixId:normal.pool.find(row=>row.name==='P44')!.id},
    {operation:'perfectAugment',affixId:normal.pool.find(row=>row.name==='S70')!.id}],{mode:'manual'})
  assert.equal(sequence.applied,2)
  assert.deepEqual(currentCraftAffixes(sequence.final).map(row=>row.level),[44,70])
})

test('Fracturing Orb requires four ordinary Rare affixes and protects only the chosen one', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  const magic = add(add(blank,'transmute','Frosted'),'augment','of the Bear')
  const rareThree = add(magic,'regal','Heated')
  assert.deepEqual(eligibleCraftAffixes(magic,'fracture'),[])
  assert.deepEqual(eligibleCraftAffixes(rareThree,'fracture'),[])
  const rare = add(rareThree,'exalt','Thickened')
  const before = currentCraftAffixes(rare)
  const locked = before.find(affix=>affix.name==='Frosted')!
  const fractured = applyCraftEmulator(rare,'fracture',locked.id)
  assert.equal(emulatorRarity(fractured),'Rare')
  assert.equal(fracturedCraftAffixId(fractured),locked.id)
  assert.deepEqual(currentCraftAffixes(fractured),before)
  assert.deepEqual(eligibleCraftAffixes(fractured,'fracture'),[])
  assert.ok(!eligibleCraftAffixes(fractured,'annul').includes(locked))
  for (const op of ['chaos','greaterChaos','perfectChaos'] as const) {
    assert.deepEqual(eligibleChaosReplacements(fractured,locked.id,op),[])
    assert.ok(!eligibleChaosRemovals(fractured,op).includes(locked))
    assert.throws(()=>applyCraftChaos(fractured,locked.id,before[1].id,op),/legal replacement/)
  }
  assert.ok(!eligibleCraftAffixes(fractured,'exalt').some(affix=>affix.name==='Chilled'))
  const edited = add(fractured,'annul','Heated')
  assert.equal(fracturedCraftAffixId(edited),locked.id)
  assert.deepEqual(undoCraftEmulator(fractured),rare)
  assert.ok(eligibleCraftAffixes(undoCraftEmulator(fractured),'annul').includes(locked))
  assert.throws(()=>runCraftSequence(rare,[{operation:'fracture'}],{mode:'catalog-weight',seed:1}),/unsupported currency/)
})

test('seven scoped Omens target the correct side or remove two unfractured modifiers atomically', () => {
  const blank = createCraftEmulator(base,35,prefix,suffix)
  const magic = add(add(blank,'transmute','Frosted'),'augment','of the Bear')
  for (const side of ['prefix','suffix'] as const) {
    const r = eligibleCraftAffixes(magic,'regal',side)
    assert.ok(r.length && r.every(affix=>affix.side===side))
    const rare = applyCraftEmulator(magic,'regal',r[0].id,side)
    assert.equal(rare.steps.at(-1)?.actionOmen,side)
    assert.ok(eligibleCraftAffixes(rare,'exalt',side).every(affix=>affix.side===side))
    const removals = eligibleCraftAffixes(rare,'annul',side)
    assert.ok(removals.length && removals.every(affix=>affix.side===side))
    assert.equal(currentCraftAffixes(applyCraftEmulator(rare,'annul',removals[0].id,side)).length,2)
  }
  assert.deepEqual(eligibleCraftAffixes(magic,'transmute','prefix'),[])
  assert.deepEqual(eligibleCraftAffixes(magic,'exalt','greater'),[])
  assert.deepEqual(eligibleCraftAffixes(magic,'annul','greater'),[])
  const rare = add(add(magic,'regal','Heated'),'exalt','Thickened')
  const [locked,...others] = currentCraftAffixes(rare)
  const fractured = applyCraftEmulator(rare,'fracture',locked.id)
  assert.deepEqual(eligibleCraftAffixes(fractured,'annul','greater'),others)
  assert.throws(()=>applyCraftEmulator(fractured,'annul',others[0].id,'greater',locked.id),/distinct/)
  assert.throws(()=>applyCraftEmulator(fractured,'annul',others[0].id,'greater',others[0].id),/distinct/)
  const two = applyCraftEmulator(fractured,'annul',others[0].id,'greater',others[1].id)
  assert.deepEqual(currentCraftAffixes(two),[locked,others[2]])
  assert.deepEqual(undoCraftEmulator(two),fractured)
})
test('Essence needs exact Magic class and catalog row and preserves existing modifiers', () => {
  const fixture = essenceData.rows.find(row=>row.baseClass==='Rings' &&
    row.currencyName==='Lesser Essence of the Body')
  assert.ok(fixture)
  const known = { name:fixture.affix.name, groups:fixture.affix.groups, lines:fixture.affix.lines, level:fixture.affix.level, weight:1 }
  const fallback = row('Prior suffix',['FixtureRetained'])
  const blank = createCraftEmulator(base,100,fixture.affix.side==='prefix' ? [known] : [],[fallback,...(fixture.affix.side==='suffix' ? [known] : [])],essenceData.patch)
  const magic = add(blank,'transmute','Prior suffix')
  assert.deepEqual(eligibleCraftEssences(blank),[])
  assert.deepEqual(eligibleCraftEssences({...magic,catalogPatch:'mismatched-patch'}),[])
  assert.ok(eligibleCraftEssences(magic).some(row=>row.currencyId===fixture.currencyId))
  const result = applyCraftEssence(magic,fixture.currencyId)
  assert.equal(emulatorRarity(result),'Rare')
  assert.equal(result.steps.at(-1)?.essenceId,fixture.currencyId)
  assert.deepEqual(currentCraftAffixes(result).map(row=>row.name),['Prior suffix',known.name])
  assert.deepEqual(undoCraftEmulator(result),magic)
  assert.deepEqual(eligibleCraftEssences(result),[])
  assert.deepEqual(eligibleCraftEssences({...magic,base:{...magic.base,category:'Wands'},pool:[]}),[])
  const sameGroup = {...magic,steps:[{ ...magic.steps[0],affix:{...magic.steps[0].affix,groups:known.groups}}]}
  assert.throws(()=>applyCraftEssence(sameGroup,fixture.currencyId),/not verified/)
  assert.throws(()=>applyCraftEmulator(magic,'essence',eligibleCraftEssences(magic)[0].affix.id),/not eligible/)
})

test('Chaos Omens constrain removal alone and Whittling never selects a protected lowest modifier', () => {
  const local = createCraftEmulator(base,80,[...prefix,row('Candidate High',['High'],71)],suffix)
  const rare = add(add(add(add(local,'transmute','Chilled'),'augment','of the Bear'),'regal','Heated'),'exalt','Thickened')
  const active = currentCraftAffixes(rare)
  const bear = active.find(row => row.name === 'of the Bear')!
  const high = rare.pool.find(row => row.name === 'Candidate High')!
  assert.deepEqual(eligibleChaosRemovals(rare,'chaos','suffix'),[bear])
  assert.ok(eligibleChaosRemovals(rare,'chaos','prefix').every(row=>row.side==='prefix'))
  assert.ok(eligibleChaosRemovals(rare,'chaos','whittle').every(row=>row.level===1))
  assert.ok(!eligibleChaosRemovals(rare,'greaterChaos','suffix').length)
  const heated = active.find(row => row.name === 'Heated')!
  const swap = applyCraftChaos(rare,heated.id,high.id,'chaos','prefix')
  assert.equal(swap.steps.at(-1)?.actionOmen,'prefix')
  const protectedPreview = applyCraftEmulator(rare,'fracture',bear.id)
  assert.deepEqual(eligibleChaosRemovals(protectedPreview,'chaos','suffix'),[])
  assert.ok(!eligibleChaosRemovals(protectedPreview,'chaos','whittle').includes(bear))
  assert.throws(()=>applyCraftChaos(rare,heated.id,high.id,'chaos','suffix'),/legal replacement/)
})
test('Rare Essences replace atomically with exact class evidence, crafted limits, and Crystallisation', () => {
  const normal = createCraftEmulator(base,80,prefix,suffix,essenceData.patch)
  const rare = add(add(add(normal,'transmute','Frosted'),'augment','of the Bear'),'regal','Heated')
  const mods = currentCraftAffixes(rare)
  const target = mods.find(row=>row.side==='suffix')!
  const other = mods.find(row=>row.side==='prefix')!
  const pool = eligibleReplacementEssences(rare,target.id,'suffix')
  assert.ok(eligibleEssenceRemovals(rare,'suffix').every(row=>row.side==='suffix'))
  assert.deepEqual(eligibleReplacementEssences(rare,other.id,'suffix'),[])
  assert.deepEqual(eligibleReplacementEssences(rare,target.id,'whittle'),[])
  const perfect = pool.find(row=>row.currencyName==='Perfect Essence of the Mind')!
  const breach = pool.find(row=>row.currencyName==='Essence of the Breach')!
  assert.ok(perfect && breach && breach.fractured && !perfect.fractured)
  const filled = applyReplacementEssence(rare,target.id,perfect.currencyId,'suffix')
  assert.equal(filled.steps.at(-1)?.removed?.id,target.id)
  assert.equal(filled.steps.at(-1)?.actionOmen,'suffix')
  assert.equal(craftedCraftAffixId(filled),perfect.affix.id)
  assert.deepEqual(currentCraftAffixes(filled).map(row=>row.id),[...mods.filter(row=>row.id!==target.id).map(row=>row.id),perfect.affix.id])
  assert.deepEqual(eligibleEssenceRemovals(filled),[])
  assert.deepEqual(undoCraftEmulator(filled),rare)
  assert.ok(!eligibleReplacementEssences({...rare,level:71},target.id,'suffix').some(row=>row.currencyId===breach.currencyId))
  const fracture = applyReplacementEssence(rare,target.id,breach.currencyId,'suffix')
  assert.equal(fracturedCraftAffixId(fracture),breach.affix.id)
  assert.ok(!eligibleCraftAffixes(fracture,'annul').some(row=>row.id===breach.affix.id))
  assert.deepEqual(eligibleChaosReplacements(fracture,breach.affix.id),[])
})

test('Greater Exaltation adds an atomic compatible pair, not two independent orbs', () => {
  const blank=createCraftEmulator(base,80,prefix,suffix)
  const rare=add(add(blank,'transmute','Frosted'),'regal','Heated')
  const first=eligibleCraftAffixes(rare,'exalt','greater').find(row=>row.name==='Thickened')!
  assert.ok(first)
  const legal=eligibleGreaterExaltSeconds(rare,first.id)
  assert.ok(legal.length && legal.every(row=>row.side==='suffix'))
  const bearer=legal.find(row=>row.name==='of the Bear')!
  assert.throws(()=>applyCraftEmulator(rare,'exalt',first.id,'greater',first.id),/nonconflicting/)
  assert.throws(()=>applyCraftEmulator(rare,'exalt',first.id,'greater',blank.pool.find(row=>row.name==='of the Unproven')!.id),/nonconflicting/)
  const output=applyCraftEmulator(rare,'exalt',first.id,'greater',bearer.id)
  assert.deepEqual(currentCraftAffixes(output).map(row=>row.name),['Frosted','Heated','Thickened','of the Bear'])
  assert.equal(output.steps.length,rare.steps.length+1)
  assert.deepEqual(undoCraftEmulator(output),rare)
  const filled=add(add(output,'exalt','of the Fox'),'exalt','of the Novice')
  assert.deepEqual(eligibleCraftAffixes(filled,'exalt','greater'),[])
})

test('Verisium Alloy uses the guaranteed class row with Crystallisation and no ordinary-pool fallback', () => {
  const initial=createCraftEmulator(base,80,prefix,suffix,essenceData.patch)
  const rare=add(add(initial,'transmute','Frosted'),'regal','Heated')
  const first=currentCraftAffixes(rare)[0]
  const swift=eligibleReplacementEssences(rare,first.id,'prefix').find(row=>row.currencyName==='Swift Alloy')
  assert.ok(swift && swift.affix.side==='suffix')
  assert.deepEqual(eligibleReplacementEssences({...rare,catalogPatch:null},first.id,'prefix'),[])
  assert.deepEqual(swift.affix.groups,['IncreasedAttackSpeed','IncreasedCastSpeed'])
  assert.ok(!rare.pool.some(row=>row.id===swift.affix.id))
  const result=applyReplacementEssence(rare,first.id,swift.currencyId,'prefix')
  assert.equal(craftedCraftAffixId(result),swift.affix.id)
  assert.deepEqual(currentCraftAffixes(result).map(row=>row.id),[currentCraftAffixes(rare)[1].id,swift.affix.id])
  assert.deepEqual(eligibleReplacementEssences(result,currentCraftAffixes(result)[0].id),[])
  assert.deepEqual(undoCraftEmulator(result),rare)
})

test('expanded ordinary equipment rejects unique and alternate variants rather than guessing a pool', () => {
  const variants = [
    ['Quivers','Quivers/FourQuiver1'],['Staves','Weapons/TwoHandWeapons/Staves/FourStaff1'],
    ['One Hand Maces','Weapons/OneHandWeapons/OneHandMaces/FourOneHandMace1'],
    ['Two Hand Maces','Weapons/TwoHandWeapons/TwoHandMaces/FourTwoHandMace1'],
    ['Quarterstaves','Weapons/TwoHandWeapons/Staves/FourQuarterstaff1'],
    ['Spears','Weapons/OneHandWeapons/OneHandSpears/FourSpear1'],
    ['Talismans','Weapons/TwoHandWeapons/Talismans/Talisman1'],['Foci','Armours/Focii/FourFocus1'],
    ['Traps','Weapons/TwoHandWeapons/Traps/FourTrap1'],
    ['Daggers','Weapons/OneHandWeapons/Daggers/FourDagger1'],
    ['Bucklers','Armours/Shields/FourShieldDex1'],['Crest Shields','Armours/Shields/FourShieldStrInt1'],
    ['Targes','Armours/Shields/FourShieldStrDex1'],['Tower Shields','Armours/Shields/FourShieldStr1'],
    ['One Hand Swords','Weapons/OneHandWeapons/OneHandSwords/FourOneHandSword1'],
    ['Two Hand Swords','Weapons/TwoHandWeapons/TwoHandSwords/FourTwoHandSword1'],
  ]
  for (const [category,path] of variants) {
    const entry={...base,category,id:'base:Metadata/Items/'+path}
    const session=createCraftEmulator(entry,35,prefix,suffix)
    assert.equal(session.base.category,category)
    assert.equal(eligibleCraftAffixes(session,'transmute').length,8)
    for (const tail of ['Endgame','Verisium','Unique','a']) {
      assert.throws(()=>createCraftEmulator({...entry,id:entry.id+tail},35,prefix,suffix),/exact ordinary/)
    }
    assert.throws(()=>createCraftEmulator({...entry,category:'Rings'},35,prefix,suffix),/exact ordinary/)
  }
})

test('stateful sequences accept exact advanced Chaos and Fracturing, and still block locked removals', () => {
  const start=createCraftEmulator(base,80,[...prefix,row('New High',['Fresh'],72)],suffix)
  const rare=add(add(add(add(start,'transmute','Frosted'),'augment','of the Bear'),'regal','Heated'),'exalt','Thickened')
  const lock=currentCraftAffixes(rare).find(row=>row.name==='Frosted')!
  const remove=currentCraftAffixes(rare).find(row=>row.name==='Heated')!
  const gain=rare.pool.find(row=>row.name==='New High')!
  const route=runCraftSequence(rare,[{operation:'fracture',affixId:lock.id},
    {operation:'perfectChaos',removalId:remove.id,affixId:gain.id}],{mode:'catalog-weight',seed:10})
  assert.equal(route.applied,2)
  assert.equal(fracturedCraftAffixId(route.final),lock.id)
  assert.ok(currentCraftAffixes(route.final).some(row=>row.id===gain.id))
  assert.ok(!currentCraftAffixes(route.final).some(row=>row.id===remove.id))
  assert.equal(fracturedCraftAffixId(rare),undefined)
  const fail=runCraftSequence(rare,[{operation:'fracture',affixId:lock.id},
    {operation:'perfectChaos',removalId:lock.id,affixId:gain.id}],{mode:'manual'})
  assert.equal(fail.applied,1)
  assert.equal(fail.status,'blocked')
  assert.ok(currentCraftAffixes(fail.final).some(row=>row.id===lock.id))
  assert.throws(()=>runCraftSequence(rare,[{operation:'fracture'}],{mode:'catalog-weight',seed:3}),/exact special outcome/)
})

test('Chance worksheet makes only conditional statements about survival and unnamed outcomes', () => {
  const blank=createCraftEmulator(base,35,prefix,suffix)
  const before=structuredClone(blank)
  assert.equal(describeCraftChanceOutcome(blank,'plain','no-upgrade')?.kind,'destroyed')
  assert.equal(describeCraftChanceOutcome(blank,'protected','no-upgrade')?.kind,'original-retained')
  assert.equal(describeCraftChanceOutcome(blank,'plain','upgrade')?.kind,'unnamed-unique')
  assert.match(describeCraftChanceOutcome(blank,'ancients','upgrade')!.detail,/same item class \(Rings\)/)
  assert.equal(describeCraftChanceOutcome(blank,'ancients','no-upgrade'),undefined)
  assert.equal(describeCraftChanceOutcome(add(blank,'transmute','Frosted'),'plain','upgrade'),undefined)
  assert.deepEqual(blank,before)
})

test('verified observed rarity and affixes survive reset without modifying original rolled text', () => {
  const raw=['Item Class: Rings','Rarity: Rare','Observed Test Ring','Sapphire Ring','--------','Item Level: 35','--------',
    '{ Prefix Modifier "Frosted" (Tier: 8) }','Adds 1 to 3 Cold damage to Attacks'].join('\n')
  const original=craftObservedStartFromCopy(raw)
  const blank=createCraftEmulator(base,35,prefix,suffix,essenceData.patch)
  const exact=blank.pool.find(row=>row.name==='Frosted')!
  const inspected={patch:essenceData.patch,base,modifiers:[{kind:'explicit',tier:8,state:'matched' as const,
    candidates:[{id:'fixture-verified',name:exact.name,kind:exact.side,minimum_level:exact.level,groups:[...exact.groups],lines:[...exact.lines],essence_only:false}]}]}
  const loaded=useObservedCraftStart(blank,original,inspected)
  assert.equal(emulatorRarity(loaded),'Rare')
  assert.equal(loaded.observed?.raw,raw)
  assert.deepEqual(currentCraftAffixes(loaded)[0].observedLines, ['Adds 1 to 3 Cold damage to Attacks'])
  const edited=add(loaded,'exalt','Heated')
  assert.equal(currentCraftAffixes(edited).length,2)
  assert.deepEqual(resetCraftEmulator(edited),loaded)
  assert.equal(loaded.observed?.raw,raw)
  assert.throws(()=>useObservedCraftStart(blank,original,{...inspected,patch:'different'}),/do not match/)
  assert.throws(()=>useObservedCraftStart(blank,original,{...inspected,modifiers:[{...inspected.modifiers[0],state:'ambiguous'}]}),/single ordinary/)
  assert.throws(()=>craftObservedStartFromCopy(raw+'\n--------\nCorrupted'),/special flags/)
  assert.throws(()=>craftObservedStartFromCopy(raw.replace('{ Prefix Modifier "Frosted" (Tier: 8) }\n','')),/advanced item copy/)
})

test('Blessed implicit worksheet is patch-bound, retains exact bounds, and cannot mutate the item', () => {
  const ruby={...base,id:'base:Metadata/Items/Rings/FourRing3',name:'Ruby Ring',
    facts:['Implicit · +(20-30)% to Fire Resistance']}
  const session=createCraftEmulator(ruby,80,prefix,suffix,essenceData.patch)
  const before=structuredClone(session)
  const valid=new FormData();valid.set('implicit-0','27');submitCraftBlessedPreview(session,valid)
  assert.match(renderCraftBlessedPreview(session),/\+27% to Fire Resistance/)
  assert.deepEqual(session,before)
  assert.equal(renderCraftBlessedPreview({...session,catalogPatch:'unknown'}),'')
  const bad=new FormData();bad.set('implicit-0','41');submitCraftBlessedPreview(session,bad)
  assert.match(renderCraftBlessedPreview(session),/inside the listed catalog ranges/)
  assert.doesNotMatch(renderCraftBlessedPreview(session),/\+27% to Fire Resistance/)
})

test('latest delta and cumulative spend follow immutable steps and atomic undo', () => {
  const blank=createCraftEmulator(base,80,prefix,suffix)
  const magic=add(blank,'transmute','Frosted')
  const next=eligibleCraftAffixes(magic,'regal','suffix').find(row=>row.name==='of the Bear')!
  const rare=applyCraftEmulator(magic,'regal',next.id,'suffix')
  const action=lastCraftDelta(rare)!
  assert.deepEqual(action.currency,['Regal Orb','Omen of Dextral Coronation'])
  assert.deepEqual([action.rarityBefore,action.rarityAfter],['Magic','Rare'])
  assert.deepEqual(action.removed,[])
  assert.deepEqual(action.added.map(row=>row.name),['of the Bear'])
  assert.deepEqual(craftSessionMaterials(rare.steps),[
    {name:'Orb of Transmutation',count:1},{name:'Regal Orb',count:1},{name:'Omen of Dextral Coronation',count:1},
  ])
  assert.deepEqual(craftSessionMaterials(undoCraftEmulator(rare).steps),[{name:'Orb of Transmutation',count:1}])
})

test('Magic-to-Rare Essence mods are ordinary (fracturable & replaceable) and Whittling skips lower fractured mods', () => {
  const fixture = essenceData.rows.find(row => row.baseClass === 'Rings' && row.currencyName === 'Lesser Essence of the Body')!
  const known = { name: fixture.affix.name, groups: fixture.affix.groups, lines: fixture.affix.lines, level: fixture.affix.level, weight: 1 }
  const normal = createCraftEmulator(base, 80, fixture.affix.side === 'prefix' ? [...prefix, known] : prefix, fixture.affix.side === 'suffix' ? [...suffix, known] : suffix, essenceData.patch)
  const magic = add(add(normal, 'transmute', 'Frosted'), 'augment', 'of the Bear')
  const afterEss = applyCraftEssence(magic, fixture.currencyId)
  assert.equal(craftedCraftAffixId(afterEss), undefined)
  const fourth = eligibleCraftAffixes(afterEss, 'exalt')[0]
  const fourMod = applyCraftEmulator(afterEss, 'exalt', fourth.id)
  assert.equal(eligibleCraftAffixes(fourMod, 'fracture').length, 4)
  assert.ok(eligibleEssenceRemovals(fourMod).length >= 1)

  const local = createCraftEmulator(base, 80, [
    row('Low Fractured', ['LF'], 5),
    row('Mid A', ['MA'], 30),
    row('Mid B', ['MB'], 50),
    row('High C', ['HC'], 70),
  ], [row('of Testing', ['OT'], 60)])
  let rare = applyCraftEmulator(local, 'transmute', local.pool.find(r => r.name === 'Low Fractured')!.id)
  rare = applyCraftEmulator(rare, 'augment', rare.pool.find(r => r.name === 'of Testing')!.id)
  rare = applyCraftEmulator(rare, 'regal', rare.pool.find(r => r.name === 'Mid A')!.id)
  rare = applyCraftEmulator(rare, 'exalt', rare.pool.find(r => r.name === 'Mid B')!.id)
  const lowId = currentCraftAffixes(rare).find(r => r.name === 'Low Fractured')!.id
  const fractured = applyCraftEmulator(rare, 'fracture', lowId)
  const whittle = eligibleChaosRemovals(fractured, 'chaos', 'whittle')
  assert.deepEqual(whittle.map(r => r.name), ['Mid A'])
})
