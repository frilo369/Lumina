import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const exchange = new Set(['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium'])
export const stash = new Set(['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets', 'PrecursorTablets'])
const upstream = 'https://poe.ninja/poe2/api/economy'
const maxBody = 8 * 1024 * 1024
const maxCache = 24 * 1024 * 1024

function cachePolicy(headers, fallback, previous) {
  const raw = headers.get('cache-control')
  const directives = new Map(raw?.split(',').map(part => {
    const [key, value] = part.trim().split('=', 2)
    return [key.toLowerCase(), value?.replace(/^"|"$/g, '')]
  }))
  const seconds = directives.get('s-maxage') ?? directives.get('max-age')
  const maxAge = seconds && /^\d+$/.test(seconds) ? Math.min(3600, Number(seconds)) : fallback
  const policy = raw === null && previous ? previous : {
    maxAge: directives.has('no-cache') ? 0 : maxAge,
    retain: !directives.has('no-store') && !directives.has('private'),
    staleAllowed: !['no-cache', 'must-revalidate', 'proxy-revalidate', 's-maxage'].some(key => directives.has(key)),
  }
  const age = Math.max(0, Number(headers.get('age')) || 0)
  return { policy, lifetime: Math.max(0, policy.maxAge - age), age }
}

async function boundedBody(response) {
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > maxBody) throw new Error('Upstream response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, length)
}

function retryDelay(header, now) {
  const text = header?.trim() || ''
  const delay = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now
  return Math.min(86400000, Math.max(60000, Number.isFinite(delay) ? delay : 300000))
}

export function economyProxy({ contact, fetcher = fetch, clock = Date.now }) {
  if (!contact?.trim() || /[\r\n]/.test(contact)) throw new Error('Set LUMINA_PROXY_CONTACT to a support URL or email address')
  const cache = new Map()
  const pending = new Map()
  let cachedBytes = 0
  let blockedUntil = 0
  const agent = 'Lumina/0.1.5 (economy proxy; ' + contact.trim() + ')'

  function evict(url) {
    const entry = cache.get(url)
    if (entry) {
      cachedBytes -= entry.body.length
      cache.delete(url)
    }
  }

  function retain(url, entry) {
    evict(url)
    if (!entry.policy.retain) return
    while (cache.size >= 40 || cachedBytes + entry.body.length > maxCache) {
      evict(cache.keys().next().value)
    }
    cache.set(url, entry)
    cachedBytes += entry.body.length
  }

  async function get(url, fallback) {
    const old = cache.get(url)
    const now = clock()
    if (old?.expires > now) return old
    if (pending.has(url)) return pending.get(url)
    if (blockedUntil > now || pending.size >= 2) {
      if (old?.policy.staleAllowed) return { ...old, stale: true }
      throw Object.assign(new Error('Economy service is temporarily busy'), { retry: Math.ceil(Math.max(1000, blockedUntil - now) / 1000) })
    }
    const request = (async () => {
      try {
        const headers = { 'User-Agent': agent, Accept: 'application/json' }
        if (old?.etag) headers['If-None-Match'] = old.etag
        const response = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) })
        if (response.status === 429 || response.status === 503) {
          const received = clock()
          blockedUntil = Math.max(blockedUntil, received + retryDelay(response.headers.get('retry-after'), received))
          await response.body?.cancel()
          throw Object.assign(new Error('Upstream requested a pause'), { retry: Math.ceil((blockedUntil - received) / 1000) })
        }
        const { policy, lifetime, age } = cachePolicy(response.headers, fallback, response.status === 304 ? old?.policy : undefined)
        const observed = Math.max(1, now - age * 1000)
        if (response.status === 304 && old) {
          const next = { ...old, observed, policy, expires: now + lifetime * 1000, etag: response.headers.get('etag') || old.etag }
          retain(url, next)
          return next
        }
        if (!response.ok) {
          await response.body?.cancel()
          throw new Error('Economy provider returned HTTP ' + response.status)
        }
        const body = await boundedBody(response)
        const parsed = JSON.parse(body)
        const isLeagueList = url.endsWith('/leagues')
        if (isLeagueList ? !Array.isArray(parsed) : !parsed?.core || !Array.isArray(parsed.lines)) {
          throw new Error('Economy provider returned an unsupported response')
        }
        const next = { body, leagues: isLeagueList ? parsed : undefined, observed, policy, expires: now + lifetime * 1000, etag: response.headers.get('etag') }
        retain(url, next)
        return next
      } catch (error) {
        if (!error.retry) blockedUntil = Math.max(blockedUntil, clock() + 60000)
        if (old?.policy.staleAllowed) return { ...old, stale: true }
        throw error
      }
    })()
    pending.set(url, request)
    try { return await request } finally { pending.delete(url) }
  }

  const fail = (response, status, error, headers = {}) => {
    response.writeHead(status, { 'Content-Type': 'application/json', ...headers })
    response.end(JSON.stringify({ error }))
  }

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (request.method !== 'GET' || !['/v1/leagues', '/v1/prices'].includes(url.pathname)) {
        return fail(response, 404, 'Unknown route')
      }
      const league = url.searchParams.get('league')
      const category = url.searchParams.get('category')
      if (url.pathname === '/v1/prices' && (!league || league.length > 80 || !(exchange.has(category) || stash.has(category)))) {
        return fail(response, 400, 'Invalid league or category')
      }
      const leagues = await get(upstream + '/leagues', 300)
      let result = leagues
      if (url.pathname === '/v1/prices') {
        if (!leagues.leagues.some(entry => entry?.id === league)) return fail(response, 400, 'League unavailable')
        const route = exchange.has(category) ? '/exchange/current/overview' : '/stash/current/item/overview'
        result = await get(upstream + route + '?' + new URLSearchParams({ league, type: category }), 300)
      }
      const remaining = Math.max(0, Math.floor((result.expires - clock()) / 1000))
      const headers = {
        'Content-Type': 'application/json',
        'Cache-Control': !result.policy.retain ? 'no-store' : result.stale || !result.policy.staleAllowed ?
          'private, max-age=' + remaining + ', must-revalidate' : 'private, max-age=' + remaining,
        'X-Lumina-Observed': String(result.observed),
        'X-Lumina-Stale': result.stale ? '1' : '0',
        'X-Content-Type-Options': 'nosniff',
      }
      if (result.etag) headers.ETag = result.etag
      const unchanged = result.policy.retain && !result.stale && result.etag && request.headers['if-none-match'] === result.etag
      response.writeHead(unchanged ? 304 : 200, headers)
      response.end(unchanged ? undefined : result.body)
    } catch (error) {
      fail(response, error.retry ? 429 : 502, error.message, error.retry ? { 'Retry-After': String(error.retry) } : {})
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.LUMINA_PROXY_HOST || '127.0.0.1'
  const port = Number(process.env.LUMINA_PROXY_PORT || '4388')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid proxy port')
  economyProxy({ contact: process.env.LUMINA_PROXY_CONTACT }).listen(port, host, () => console.log('Lumina economy proxy listening on ' + host + ':' + port))
}
