import assert from 'node:assert/strict'
import test from 'node:test'
import { refreshJob, serveSnapshot } from './economy-worker.mjs'

function fakeKV() {
  const data = new Map()
  return {
    data,
    get: async k => data.get(k)?.value ?? null,
    getWithMetadata: async (k, {type}) => {
      const row = data.get(k)
      if (!row) return { value: null, metadata: null }
      return { metadata: row.metadata, value: type === 'json' ? JSON.parse(row.value) : type === 'text' ? row.value :
        new Response(row.value).body }
    },
    put: async (key, value, opts) => data.set(key, { value, metadata: opts.metadata }),
    delete: async key => data.delete(key),
  }
}

const envFixture = () => ({ ECONOMY_SNAPSHOTS: fakeKV(), LUMINA_PROXY_CONTACT: 'https://example.org/support' })
const start = Date.UTC(2026, 11, 18, 0)
const minute = 60000
const market = { core: { primary: 'divine', rates: { chaos: 22 } }, lines: [{ id: 'omen-of-light', primaryValue: 9 }] }
const request = (league, category, etag) => new Request('https://test.example/v1/prices?'
  + new URLSearchParams({league, category}), { headers: etag ? { 'If-None-Match': etag } : {} })

test('scheduled refresh works without clients, feeds Omens and honors ETag and timestamps', async () => {
  let now = start, count = 0
  const env = envFixture()
  const fetcher = async (url, { headers }) => {
    count++
    assert.match(headers['User-Agent'], /Lumina.*example\.org/)
    if (url.endsWith('/leagues')) {
      return Response.json([{id:'Current', name:'Current'}, {id:'Standard', name:'Standard'}], { headers: { 'Cache-Control': 'max-age=300' } })
    }
    assert.match(url, /league=Current&type=Ritual$/)
    if (headers['If-None-Match']) {
      assert.equal(headers['If-None-Match'], '"r1"')
      return new Response(null, {status:304})
    }
    return Response.json(market, { headers: { 'Cache-Control': 'max-age=300', ETag: '"r1"' } })
  }
  assert.equal((await serveSnapshot(request('Current', 'Ritual'), env, now)).status, 503)
  assert.equal(await refreshJob(env, now, fetcher, () => now), 'updated')
  now += 2 * minute
  assert.equal(await refreshJob(env, now, fetcher, () => now), 'updated')
  const first = await serveSnapshot(request('Current', 'Ritual'), env, now)
  await first.json()
  assert.equal(first.headers.get('X-Lumina-Stale'), '0')
  const observed = first.headers.get('X-Lumina-Observed')
  now += 6 * minute
  const previous = await serveSnapshot(request('Current', 'Ritual', '"r1"'), env, now)
  assert.equal(previous.headers.get('X-Lumina-Stale'), '1')
  assert.equal((await previous.json()).lines[0].id, 'omen-of-light')
  assert.equal(count, 2, 'desktop requests never trigger an upstream fetch')
  now = start + 60 * minute
  await refreshJob(env, now, fetcher, () => now)
  now += 2 * minute
  assert.equal(await refreshJob(env, now, fetcher, () => now), 'revalidated')
  const checked = await serveSnapshot(request('Current', 'Ritual', '"r1"'), env, now)
  assert.equal(checked.status, 304)
  assert.equal(checked.headers.get('X-Lumina-Observed'), observed)
  assert.equal(checked.headers.get('X-Lumina-Checked'), String(now))
  assert.equal((await serveSnapshot(request('Other', 'Ritual'), env, now)).status, 503)
  assert.equal((await serveSnapshot(request('Current', 'Builds'), env, now)).status, 400)
  assert.equal((await serveSnapshot(new Request('https://test.example/anything'), env, now)).status, 404)
})

test('provider backoff stops scheduled calls; private, must-revalidate and very old data are not served', async () => {
  let now = start, calls = 0, mode = 'normal'
  const env = envFixture()
  const fetcher = async url => {
    calls++
    if (url.endsWith('/leagues')) return Response.json([{id:'Current', name:'Current'}])
    if (mode === 'pause') return new Response(null, {status:429, headers:{'Retry-After':'420'}})
    if (mode === 'private') return Response.json(market, {headers:{'Cache-Control':'private'}})
    return Response.json(market, {headers:{'Cache-Control':'max-age=300, must-revalidate'}})
  }
  const run = async m => { now = start + m * minute; return refreshJob(env, now, fetcher, () => now) }
  await run(0); await run(1)
  assert.equal((await serveSnapshot(request('Current', 'Currency'), env, now + 6 * minute)).status, 503)
  mode = 'pause'
  assert.equal(await run(2), 'paused')
  assert.equal(await run(3), 'paused')
  assert.equal(calls, 3)
  mode = 'private'
  assert.equal(await run(9), 'not cacheable')
  assert.equal((await serveSnapshot(request('Current', 'Runes'), env, now)).status, 503)
  assert.equal((await serveSnapshot(request('Current', 'Currency'), env, now + 5 * 60 * minute)).status, 503)
})

test('fresh stale-allowed response omits must-revalidate while stale responses include it', async () => {
  let now = start
  const env = envFixture()
  const fetcher = async url => {
    if (url.endsWith('/leagues')) return Response.json([{ id: 'Current', name: 'Current' }])
    return Response.json(market, { headers: { 'Cache-Control': 'public, max-age=300', ETag: '"s1"' } })
  }
  assert.equal(await refreshJob(env, now, fetcher, () => now), 'updated')
  assert.equal(await refreshJob(env, now + minute, fetcher, () => now + minute), 'updated')
  const fresh = await serveSnapshot(request('Current', 'Currency'), env, now + 2 * minute)
  assert.equal(fresh.status, 200)
  assert.doesNotMatch(fresh.headers.get('Cache-Control') ?? '', /must-revalidate/)
  const stale = await serveSnapshot(request('Current', 'Currency'), env, now + 10 * minute)
  assert.equal(stale.status, 200)
  assert.equal(stale.headers.get('X-Lumina-Stale'), '1')
  assert.match(stale.headers.get('Cache-Control') ?? '', /must-revalidate/)
})
