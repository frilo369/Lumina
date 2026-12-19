import test from 'node:test'
import assert from 'node:assert/strict'
import { economyProxy } from './economy-proxy.mjs'

test('proxy scopes PoE2 traffic, deduplicates requests, revalidates ETags and serves stale on backoff', async t => {
  let now = 1700000000000
  let upstreamRequests = 0
  let stage = 'first'
  const server = economyProxy({ contact: 'https://example.org/lumina', clock: () => now, fetcher: async (url, options) => {
    assert.match(options.headers['User-Agent'], /Lumina.*example\.org/)
    assert.match(url, /^https:\/\/poe\.ninja\/poe2\/api\/economy\//)
    if (url.endsWith('/leagues')) return Response.json([{ id: 'Test', name: 'Test' }], { headers: { 'Cache-Control': 'max-age=1800' } })
    upstreamRequests++
    assert.match(url, /league=Test&type=Currency/)
    if (stage === 'validate') {
      assert.equal(options.headers['If-None-Match'], '"abc"')
      return new Response(null, { status: 304, headers: { 'Cache-Control': 'max-age=300' } })
    }
    if (stage === 'pause') return new Response(null, { status: 429, headers: { 'Retry-After': '600' } })
    return Response.json({ core: { primary: 'divine' }, lines: [{ id: 'chaos', primaryValue: .1 }] }, {
      headers: { 'Cache-Control': 'max-age=300', ETag: '"abc"' },
    })
  } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const prices = base + '/v1/prices?league=Test&category=Currency'
  assert.equal((await fetch(base + '/v1/prices?league=Test&category=Builds')).status, 400)
  assert.equal((await fetch(base + '/v1/prices?league=Other&category=Currency')).status, 400)
  for (const response of await Promise.all([fetch(prices), fetch(prices)])) assert.ok((await response.json()).lines.length)
  assert.equal(upstreamRequests, 1)

  now += 301000
  stage = 'validate'
  const unchanged = await fetch(prices, { headers: { 'If-None-Match': '"abc"' } })
  assert.equal(unchanged.status, 304)
  assert.equal(upstreamRequests, 2)

  now += 301000
  stage = 'pause'
  for (let index = 0; index < 2; index++) {
    const stale = await fetch(prices)
    assert.equal(stale.headers.get('x-lumina-stale'), '1')
    assert.equal((await stale.json()).lines[0].id, 'chaos')
  }
  assert.equal(upstreamRequests, 3)
})

test('shared cache prioritizes s-maxage and inherits directives across a headerless 304', async t => {
  let now = 1700000000000
  let requests = 0
  const server = economyProxy({ contact: 'https://example.org/lumina', clock: () => now, fetcher: async (url, options) => {
    if (url.endsWith('/leagues')) return Response.json([{ id: 'Test', name: 'Test' }], { headers: { 'Cache-Control': 'max-age=1800' } })
    requests++
    if (requests === 2) {
      assert.equal(options.headers['If-None-Match'], '"original"')
      return new Response(null, { status: 304 })
    }
    if (requests > 2) return new Response(null, { status: 503, headers: { 'Retry-After': '120' } })
    return Response.json({ core: { primary: 'divine' }, lines: [] }, {
      headers: { 'Cache-Control': 'max-age=5, s-maxage=60', 'Age': '10', ETag: '"original"' },
    })
  } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const route = 'http://127.0.0.1:' + server.address().port + '/v1/prices?league=Test&category=Currency'
  const first = await fetch(route)
  assert.match(first.headers.get('cache-control'), /max-age=50.*must-revalidate/)
  await first.json()
  now += 15000
  await (await fetch(route)).json()
  assert.equal(requests, 1)
  now += 36000
  const next = await fetch(route, { headers: { 'If-None-Match': '"original"' } })
  assert.equal(next.status, 304)
  assert.equal(next.headers.get('x-lumina-observed'), first.headers.get('x-lumina-observed'))
  assert.equal(next.headers.get('x-lumina-checked'), String(now))
  assert.match(next.headers.get('cache-control'), /max-age=60.*must-revalidate/)
  now += 61000
  const expired = await fetch(route)
  assert.equal(expired.status, 429)
  await expired.json()
  assert.equal(requests, 3)
})

test('a no-store price response is forwarded without becoming a conditional cache entry', async t => {
  let requests = 0
  const server = economyProxy({ contact: 'https://example.org/lumina', fetcher: async (url, options) => {
    if (url.endsWith('/leagues')) return Response.json([{ id: 'Test', name: 'Test' }])
    requests++
    assert.equal(options.headers['If-None-Match'], undefined)
    return Response.json({ core: { primary: 'divine' }, lines: [] }, {
      headers: { 'Cache-Control': 'max-age=300, no-store', ETag: '"not-retained"' },
    })
  } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const route = 'http://127.0.0.1:' + server.address().port + '/v1/prices?league=Test&category=Currency'
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(route, { headers: { 'If-None-Match': '"not-retained"' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    await response.json()
  }
  assert.equal(requests, 2)
})

test('holds the full Retry-After interval from the moment the provider responds', async t => {
  let now = 1700000000000
  let requests = 0
  const server = economyProxy({ contact: 'https://example.org/lumina', clock: () => now, fetcher: async url => {
    if (url.endsWith('/leagues')) return Response.json([{ id: 'Test', name: 'Test' }])
    requests++
    now += 10000
    return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const route = 'http://127.0.0.1:' + server.address().port + '/v1/prices?league=Test&category=Currency'
  const first = await fetch(route)
  assert.equal(first.status, 429)
  await first.json()
  now += 59000
  const blocked = await fetch(route)
  assert.equal(blocked.headers.get('retry-after'), '1')
  await blocked.json()
  assert.equal(requests, 1)
})


test('documented Forgemarks and unique stash routes work through a loopback proxy without leaving fixtures', async t => {
  const routed = []
  const server = economyProxy({ contact: 'https://example.org/lumina', fetcher: async url => {
    routed.push(url)
    const path = new URL(url)
    if (path.pathname.endsWith('/leagues')) return Response.json([{id:'Fixture',name:'Fixture'}])
    assert.equal(path.searchParams.get('league'),'Fixture')
    const type=path.searchParams.get('type')
    if (type==='Forgemarks') {
      assert.equal(path.pathname,'/poe2/api/economy/exchange/current/overview')
      return Response.json({core:{primary:'divine',secondary:'exalted',items:[{id:'verified-mark',name:'Fixture mark'}],rates:{exalted:200}},
        lines:[{id:'verified-mark',primaryValue:0.25,volumePrimaryValue:30,maxVolumeCurrency:'exalted',maxVolumeRate:50,sparkline:{data:[1,null,2]}}]})
    }
    assert.equal(type,'UniqueWeapons')
    assert.equal(path.pathname,'/poe2/api/economy/stash/current/item/overview')
    return Response.json({core:{primary:'divine'},lines:[{id:17,itemId:'fixture-unique',name:'Fixture unique',
      category:'Crossbows',baseType:'Siege Crossbow',variant:'Fixture Variant',levelRequired:72,listingCount:9,primaryValue:4}]})
  } })
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const host='http://127.0.0.1:'+server.address().port
  for (const [category, value, column] of [['Forgemarks',30,'volumePrimaryValue'],['UniqueWeapons',9,'listingCount']]) {
    const res=await fetch(host+'/v1/prices?league=Fixture&category='+category)
    assert.equal(res.status,200)
    assert.equal((await res.json()).lines[0][column],value)
  }
  assert.equal((await fetch(host+'/v1/prices?league=Other&category=Forgemarks')).status,400)
  assert.equal((await fetch(host+'/poe2/api/builds')).status,404)
  assert.ok(routed.every(raw=>['/poe2/api/economy/leagues','/poe2/api/economy/exchange/current/overview',
    '/poe2/api/economy/stash/current/item/overview'].includes(new URL(raw).pathname)))
})
