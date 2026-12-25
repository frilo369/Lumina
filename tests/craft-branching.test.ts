import assert from 'node:assert/strict'
import test from 'node:test'
import { modelCraftBranches, validateCraftBranches, type CraftBranchNode } from '../src/craft-branching'

const graph: CraftBranchNode[] = [
  { id: 'A', probability: 0.4, cost: 10, hit: 'B', miss: 'C' },
  { id: 'B', probability: 0.5, cost: 20, hit: 'goal', miss: 'D' },
  { id: 'C', probability: 0.2, cost: 15, hit: 'B', miss: 'stop' },
  { id: 'D', probability: 0.25, cost: 100, hit: 'goal', miss: 'stop' },
]
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-12, String(actual))

test('branching graph assigns exact costs and probabilities to merged and failed paths', () => {
  const result = modelCraftBranches(graph)
  near(result.success, 0.325)
  near(result.failure, 0.675)
  near(result.expectedSpend, 55.4)
  assert.equal(result.p50Spend, 30)
  assert.equal(result.p90Spend, 130)
  assert.equal(result.maxSpend, 145)
  assert.equal(result.routes.length, 7)
  near(result.routes.reduce((sum, route) => sum + route.probability, 0), 1)
  near(result.reach.find(row => row.step === 'B')!.probability, 0.52)
  assert.deepEqual(result.routes[0].steps, [{ node: 'A', outcome: 'miss' }, { node: 'C', outcome: 'miss' }])
  assert.equal(result.routes[0].terminal, 'stop')
  assert.equal(result.routes[0].cost, 25)
  near(result.routes[0].probability, 0.48)
})

test('branch graph rejects loops, missing edges and unreachable entries including structurally zero-chance cycles', () => {
  assert.match(validateCraftBranches([graph[0], graph[1]])!, /leads to step C.*blank/)
  assert.match(validateCraftBranches(graph.map(n => n.id === 'D' ? { ...n, miss: 'A', probability: 1 } : n))!, /loops back to step A/)
  assert.match(validateCraftBranches([...graph, { id: 'E', probability: 0.5, cost: 1, hit: 'goal', miss: 'stop' }])!, /No path from A to step E/)
  assert.match(validateCraftBranches([{ ...graph[0], cost: Number.NaN }])!, /enter a cost/)
  assert.match(validateCraftBranches([graph[0], graph[0]])!, /entered twice/)
})

test('fully deterministic graph runs from A and only reachable positive-probability routes contribute spend', () => {
  const result = modelCraftBranches([
    { id: 'A', probability: 0, cost: 0, hit: 'B', miss: 'stop' },
    { id: 'B', probability: 1, cost: 1e9, hit: 'goal', miss: 'stop' },
  ])
  assert.equal(result.success, 0)
  assert.equal(result.failure, 1)
  assert.equal(result.expectedSpend, 0)
  assert.equal(result.p90Spend, 0)
  assert.equal(result.routes.length, 1)
  assert.deepEqual(result.reach, [{ step: 'A', probability: 1 }, { step: 'B', probability: 0 }])
})

test('bounded branch model enumerates all 64 terminal paths without double-counting shared steps', () => {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'] as const
  const result = modelCraftBranches(ids.map((id, i) => ({
    id, probability: 0.5, cost: 1, hit: ids[i + 1] ?? 'goal', miss: ids[i + 1] ?? 'stop',
  })))
  assert.equal(result.routes.length, 64)
  assert.equal(result.success, 0.5)
  assert.equal(result.expectedSpend, 6)
  assert.equal(result.p90Spend, 6)
  assert.ok(result.reach.every(node => node.probability === 1))
})

test('percentile boundary tolerates IEEE-754 decimal sum roundoff (0.4 + 0.3 + 0.2 = 0.9)', () => {
  const result = modelCraftBranches([
    { id: 'A', probability: 0.5, cost: 10, hit: 'B', miss: 'C' },
    { id: 'B', probability: 0.8, cost: 10, hit: 'goal', miss: 'D' },
    { id: 'C', probability: 0.6, cost: 20, hit: 'goal', miss: 'stop' },
    { id: 'D', probability: 1, cost: 100, hit: 'stop', miss: 'stop' },
  ])
  assert.equal(result.p90Spend, 30)
})
