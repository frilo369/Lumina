import assert from 'node:assert/strict'
import test from 'node:test'
import {
  craftBranchTransferLimit, exportCraftBranchRoute, importCraftBranchRoute, makeCraftBranchSavedRoute,
  readCraftBranchLibrary, writeCraftBranchLibrary,
} from '../src/craft-branch-library'

const make = (name = 'Starter Route') => makeCraftBranchSavedRoute(name, 'Exalted Orb',
  [{ id: 'A', cost: 4, probability: 0.25, hit: 'B', miss: 'stop' },
   { id: 'B', cost: 10, probability: 0.5, hit: 'goal', miss: 'stop' }],
  { A: { x: 621, y: 166 }, B: { x: 305, y: 231 } })

test('portable routes round-trip assumptions and exact positions without storing simulated results', () => {
  const route = make()
  const exported = exportCraftBranchRoute(route)
  assert.deepEqual(importCraftBranchRoute(exported), route)
  assert.deepEqual(importCraftBranchRoute(exported, 'Copy'), { ...route, name: 'Copy' })
  assert.equal(Object.hasOwnProperty.call(JSON.parse(exported), 'results'), false)
})

test('portable routes reject malformed, oversized, unsafe or out-of-bounds data before save', () => {
  const route = make()
  assert.throws(() => importCraftBranchRoute('{'), /valid JSON/)
  assert.throws(() => importCraftBranchRoute(' '.repeat(craftBranchTransferLimit) + JSON.stringify(route)), /at most/)
  assert.throws(() => importCraftBranchRoute(JSON.stringify({ ...route, version: 2 })), /version 1/)
  assert.throws(() => importCraftBranchRoute(JSON.stringify({ ...route, name: 'spoof\u202e' })), /route name/)
  assert.throws(() => importCraftBranchRoute(JSON.stringify({ ...route, positions: { A: { x: 300, y: 535 } } })), /outside the editor/)
  assert.throws(() => importCraftBranchRoute(JSON.stringify({ ...route, nodes: [{ ...route.nodes[0], hit: 'A' }] })), /loops back/)
})

test('saved library protects duplicate names and capacity without rewriting existing stores', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value } }
  assert.deepEqual(readCraftBranchLibrary(storage), [])
  const routes = [make()]
  writeCraftBranchLibrary(storage, routes)
  const expectedRaw = raw
  assert.deepEqual(readCraftBranchLibrary(storage), routes)
  assert.throws(() => writeCraftBranchLibrary(storage, [...routes, make('starter route')]), /already saved/)
  assert.throws(() => writeCraftBranchLibrary(storage, Array.from({ length: 25 }, (_, i) => make('Route ' + i))), /24/)
  assert.equal(raw, expectedRaw)
  raw = '{"version":2,"routes":[]}'
  assert.throws(() => readCraftBranchLibrary(storage), /unsupported/)
  assert.equal(raw, '{"version":2,"routes":[]}')
})
