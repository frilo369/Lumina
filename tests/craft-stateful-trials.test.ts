import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCraftEmulator, createCraftEmulator } from '../src/craft-emulator'
import { CRAFT_SEQUENCE_LIMIT, runCraftSequence, type CraftSequenceStep } from '../src/craft-sequence'
import { CRAFT_STATEFUL_TRIAL_LIMIT, runCraftStatefulTrials, statefulCraftTrialSeed } from '../src/craft-stateful-trials'

const base = { id:'base:Metadata/Items/Rings/FourRing4', kind:'base', name:'Sapphire Ring', category:'Rings', facts:[] }
const row = (name: string, weight: number) => ({ name, groups: [name], lines: [name], level: 1, weight })
const fresh = () => createCraftEmulator(base, 35, [row('Target', 100), row('Other', 100)], [row('Suffix', 100)])
const target = (initial: ReturnType<typeof fresh>) => initial.pool.find(item => item.name === 'Target')!.id
const step: CraftSequenceStep = { operation: 'transmute' }

test('replays the canonical seed and reports reproducible observed hits without mutating the item', () => {
  const initial = fresh()
  const options = { seed: 0, targetId: target(initial), trials: 90 }
  const before = structuredClone(initial)
  for (const affix of initial.pool) Object.freeze(affix)
  Object.freeze(initial.pool)
  Object.freeze(initial.steps)
  Object.freeze(initial)
  const report = runCraftStatefulTrials(initial, [step], options)
  assert.deepEqual(initial, before)
  assert.deepEqual(report, runCraftStatefulTrials({ ...initial, pool: [...initial.pool].reverse() }, [step], options))
  assert.equal(report.resolved, 90)
  assert.equal(report.blocked, 0)
  assert.ok(report.hits > 0 && report.noHits > 0)
  assert.equal(report.observedHitFraction, report.hits / 90)
  assert.deepEqual(report.usage, [{ operation: 'transmute', applications: 90 }])
  assert.equal(statefulCraftTrialSeed(options.seed, 0), 0)
  const native = runCraftSequence(initial, [step], { ...options, mode: 'catalog-weight', stopAtTarget: true })
  assert.equal(runCraftStatefulTrials(initial, [step], { ...options, trials: 1 }).hits, Number(native.targetAtEnd))
  assert.equal(new Set(Array.from({ length: 500 }, (_, i) => statefulCraftTrialSeed(0xffffffff, i))).size, 500)
})

test('blocked trials stay separate and count only operations actually applied before blocking', () => {
  const initial = fresh()
  const options = { seed: 42, targetId: target(initial), trials: 120 }
  const report = runCraftStatefulTrials(initial, [step, step], options)
  assert.ok(report.hits > 0 && report.blocked > 0)
  assert.equal(report.noHits, 0)
  assert.equal(report.hits + report.blocked, 120)
  assert.equal(report.observedHitFraction, 1)
  assert.deepEqual(report.usage, [{ operation: 'transmute', applications: 120 }])
  assert.equal(report.blockedReasons[0].count, report.blocked)
  assert.match(report.blockedReasons[0].reason, /not legal/)
  const unavailable = runCraftStatefulTrials(initial, [{ operation: 'regal' }], options)
  assert.equal(unavailable.blocked, 120)
  assert.equal(unavailable.observedHitFraction, undefined)
  assert.deepEqual(unavailable.usage, [])
  const unknownWeight = createCraftEmulator(base, 35, [row('Target', 100), row('Target', 500)], [])
  const unresolved = runCraftStatefulTrials(unknownWeight, [step], { ...options, targetId: target(unknownWeight) })
  assert.equal(unresolved.blocked, 120)
  assert.match(unresolved.blockedReasons[0].reason, /weights are incomplete/)
})

test('target present before a run costs nothing when stopping, or can be removed by a continued sequence', () => {
  const blank = fresh()
  const initial = applyCraftEmulator(applyCraftEmulator(blank, 'transmute', target(blank)),
    'augment', blank.pool.find(item => item.name === 'Suffix')!.id)
  const options = { seed: 42, targetId: target(initial), trials: 20 }
  const steps = [{ operation: 'annul', affixId: target(initial) }] as const
  const stop = runCraftStatefulTrials(initial, steps, options)
  assert.equal(stop.hits, 20)
  assert.equal(stop.everHits, 20)
  assert.deepEqual(stop.usage, [])
  const run = runCraftStatefulTrials(initial, steps, { ...options, stopAtTarget: false })
  assert.equal(run.noHits, 20)
  assert.equal(run.observedHitFraction, 0)
  assert.equal(run.observedEverHitFraction, 1)
  assert.deepEqual(run.usage, [{ operation: 'annul', applications: 20 }])
  assert.equal(initial.steps.length, 2)
})

test('rejects invalid trial, seed, target and sequence bounds', () => {
  const initial = fresh()
  const options = { seed: 0, targetId: target(initial), trials: 1 }
  assert.throws(() => runCraftStatefulTrials(initial, [step], { ...options, trials: CRAFT_STATEFUL_TRIAL_LIMIT + 1 }), /local trials/)
  assert.throws(() => runCraftStatefulTrials(initial, [step], { ...options, seed: NaN }), /integer seed/)
  assert.throws(() => runCraftStatefulTrials(initial, [step], { ...options, targetId: '' }), /target/)
  assert.throws(() => runCraftStatefulTrials(initial, Array.from({ length: CRAFT_SEQUENCE_LIMIT + 1 }, () => step), options), /currency steps/)
  assert.throws(() => runCraftStatefulTrials(initial, [{ operation: 'chaos' }], options), /unsupported currency/)
})

test('modeled open-slot targets respect rarity and can combine with an exact modifier', () => {
  const normal=fresh()
  const id=target(normal)
  const fromNormal=[{operation:'transmute',affixId:id},{operation:'regal',affixId:normal.pool.find(row=>row.name==='Other')!.id}] as const
  const rare=runCraftStatefulTrials(normal,fromNormal,{seed:5,trials:20,minOpenSuffixes:2})
  assert.equal(rare.hits,20)
  assert.deepEqual(rare.usage,[{operation:'transmute',applications:20},{operation:'regal',applications:20}])
  const magic=runCraftStatefulTrials(normal,fromNormal,{seed:5,trials:20,targetId:id,minOpenSuffixes:1})
  assert.equal(magic.hits,20)
  assert.deepEqual(magic.usage,[{operation:'transmute',applications:20}])
  const impossible=runCraftStatefulTrials(normal,[fromNormal[0]],{seed:5,trials:20,targetId:id,minOpenPrefixes:2})
  assert.equal(impossible.noHits,20)
  assert.throws(()=>runCraftStatefulTrials(normal,fromNormal,{seed:5,trials:1,minOpenPrefixes:4}),/open slots/)
})
