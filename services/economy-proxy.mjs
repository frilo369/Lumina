import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export const exchange = new Set(['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium'])
export const stash = new Set(['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets', 'PrecursorTablets'])
const upstream = 'https://poe.ninja/poe2/api/economy'
const maxBody = 8 * 1024 * 1024

function lifetime(headers, fallback) {
  const directives = headers.get('cache-control') || ''
  if (/(?:^|,)\s*no-(?:store|cache)\b/i.test(directives)) return 0
  const match = /(?:^|,)\s*(?:s-maxage|max-age)=(\d+)/i.exec(directives)
  return match ? Math.max(0, Math.min(3600, Number(match[1])) - (Number(headers.get('age')) || 0)) : fallback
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
  let blockedUntil = 0
  const agent = 'Lumina/0.1.4 (economy proxy; ' + contact.trim() + ')'

  async function get(url, fallback) {
    const old = cache.get(url)
    const now = clock()
    if (old?.expires > now) return old
    if (pending.has(url)) return pending.get(url)
    if (blockedUntil > now || pending.size >= 2) {
      if (old) return { ...old, stale: true }
      throw Object.assign(new Error('Economy service is temporarily busy'), { retry: Math.ceil(Math.max(1000, blockedUntil - now) / 1000) })
    }
    const request = (async () => {
      try {
        const headers = { 'User-Agent': agent, Accept: 'application/json' }
        if (old?.etag) headers['If-None-Match'] = old.etag
        const response = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) })
        const ttl = lifetime(response.headers, fallback)
        if (response.status === 429 || response.status === 503) {
          blockedUntil = Math.max(blockedUntil, now + retryDelay(response.headers.get('retry-after'), now))
          await response.body?.cancel()
          throw Object.assign(new Error('Upstream requested a pause'), { retry: Math.ceil((blockedUntil - now) / 1000) })
        }
        if (response.status === 304 && old) {
          const next = { ...old, expires: now + ttl * 1000 }
          if (ttl > 0) cache.set(url, next)
          else cache.delete(url)
          return next
        }
        if (!response.ok) {
          await response.body?.cancel()
          throw new Error('Economy provider returned HTTP ' + response.status)
        }
        const body = await boundedBody(response)
        const parsed = JSON.parse(body)
        if (url.endsWith('/leagues') ? !Array.isArray(parsed) : !parsed?.core || !Array.isArray(parsed.lines)) {
          throw new Error('Economy provider returned an unsupported response')
        }
        const next = { body, parsed, observed: now, expires: now + ttl * 1000, etag: response.headers.get('etag') }
        if (ttl > 0) {
          if (cache.size >= 40 && !cache.has(url)) cache.delete(cache.keys().next().value)
          cache.set(url, next)
        } else cache.delete(url)
        return next
      } catch (error) {
        if (!error.retry) blockedUntil = Math.max(blockedUntil, now + 60000)
        if (old) return { ...old, stale: true }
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
        if (!leagues.parsed.some(entry => entry?.id === league)) return fail(response, 400, 'League unavailable')
        const route = exchange.has(category) ? '/exchange/current/overview' : '/stash/current/item/overview'
        result = await get(upstream + route + '?' + new URLSearchParams({ league, type: category }), 300)
      }
      const remaining = Math.max(0, Math.floor((result.expires - clock()) / 1000))
      const headers = {
        'Content-Type': 'application/json',
        'Cache-Control': remaining > 0 ? 'private, max-age=' + remaining : 'no-store',
        'X-Lumina-Observed': String(result.observed),
        'X-Lumina-Stale': result.stale ? '1' : '0',
        'X-Content-Type-Options': 'nosniff',
      }
      if (result.etag) headers.ETag = result.etag
      const unchanged = !result.stale && result.etag && request.headers['if-none-match'] === result.etag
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
