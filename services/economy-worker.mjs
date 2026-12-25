import { exchange, stash, cachePolicy, retryDelay } from './economy-proxy-policy.mjs'

const upstream = 'https://poe.ninja/poe2/api/economy'
const categories = ['Currency', 'Ritual', ...[...exchange, ...stash].filter(c => c !== 'Currency' && c !== 'Ritual')]
const hour = 3600000
const maxBody = 8 * 1024 * 1024
const keyFor = (league, category) => 'price:v1:' + JSON.stringify([league, category])
const leagueKey = 'leagues:v1'
const pauseKey = 'pause:v1'
const noCache = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

function error(status, message, retry) {
  return Response.json({ error: message }, { status, headers: { ...noCache, ...(retry && { 'Retry-After': String(retry) }) } })
}

function getMeta(store, key, type = 'stream') {
  return store.getWithMetadata(key, { type, cacheTtl: 30 })
}

function ageStatus(meta, now) {
  if (!meta?.policy?.retain || now - meta.checked > 4 * hour) return 'missing'
  if (now < meta.expires) return 'fresh'
  return meta.policy.staleAllowed ? 'stale' : 'expired'
}

async function boundedText(response) {
  const size = Number(response.headers.get('Content-Length'))
  if (size > maxBody || !response.body) throw new Error('Invalid economy body')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = '', total = 0
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBody) throw new Error('Economy body exceeds limit')
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } catch (e) {
    await reader.cancel().catch(() => {})
    throw e
  } finally { reader.releaseLock() }
}

function hourlyJob(time) {
  const date = new Date(time)
  const minute = date.getUTCMinutes()
  if (minute === 0) return { kind: 'leagues' }
  if (minute <= categories.length) return { kind: 'market', index: 0, category: categories[minute - 1] }
  // Give the current league an hourly refresh. The second supported league gets one every other hour.
  if (date.getUTCHours() % 2 === 0 && minute > 30 && minute <= 30 + categories.length) {
    return { kind: 'market', index: 1, category: categories[minute - 31] }
  }
}

export async function refreshJob(env, scheduledTime, fetcher = fetch, clock = Date.now) {
  const job = hourlyJob(scheduledTime)
  if (!job) return 'idle'
  const store = env.ECONOMY_SNAPSHOTS
  const contact = env.LUMINA_PROXY_CONTACT?.trim()
  if (!contact || /[\r\n]/.test(contact)) throw new Error('Configure the public proxy contact')
  if (Number(await store.get(pauseKey, { cacheTtl: 30 })) > clock()) return 'paused'
  let key = leagueKey, source = upstream + '/leagues'
  if (job.kind === 'market') {
    const listing = await getMeta(store, leagueKey, 'json')
    if (!['fresh', 'stale'].includes(ageStatus(listing.metadata, clock()))) return 'missing leagues'
    const league = listing.value?.[job.index]?.id
    if (!league) return 'missing league'
    key = keyFor(league, job.category)
    source = upstream + (exchange.has(job.category) ? '/exchange/current/overview' : '/stash/current/item/overview')
      + '?' + new URLSearchParams({ league, type: job.category })
  }
  const previous = await getMeta(store, key, 'text')
  const now = clock()
  if (previous.metadata?.expires > now) return 'cached'
  const headers = { Accept: 'application/json', 'User-Agent': 'Lumina (economy proxy; ' + contact + ')' }
  if (previous.metadata?.etag) headers['If-None-Match'] = previous.metadata.etag
  const response = await fetcher(source, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) })
  const checked = clock()
  if (response.status === 429 || response.status === 503) {
    const pause = retryDelay(response.headers.get('Retry-After'), checked)
    await store.put(pauseKey, String(checked + pause), { expirationTtl: Math.ceil(pause / 1000) + 60 })
    await response.body?.cancel()
    return 'paused'
  }
  if (!response.ok && response.status !== 304) {
    await response.body?.cancel()
    throw new Error('Economy upstream HTTP ' + response.status)
  }
  const unchanged = response.status === 304
  const { policy, lifetime, age } = cachePolicy(response.headers, 300, unchanged ? previous.metadata?.policy : undefined)
  if (!policy.retain) {
    if (previous.metadata) await store.delete(key)
    await response.body?.cancel()
    return 'not cacheable'
  }
  if (unchanged && (!previous.metadata || typeof previous.value !== 'string')) throw new Error('Unexpected upstream 304')
  const body = unchanged ? previous.value : await boundedText(response)
  if (!unchanged) {
    const parsed = JSON.parse(body)
    if (job.kind === 'leagues' ? !Array.isArray(parsed) || !parsed.length || !parsed.every(l =>
      typeof l?.id === 'string' && l.id.length > 0 && l.id.length <= 80 && typeof l.name === 'string') :
      !parsed?.core || !Array.isArray(parsed.lines)) throw new Error('Invalid economy response')
  }
  await store.put(key, body, { expirationTtl: 5 * 3600, metadata: {
    etag: response.headers.get('ETag') || (unchanged ? previous.metadata.etag : ''),
    observed: unchanged ? previous.metadata.observed : Math.max(1, checked - age * 1000),
    checked, expires: checked + lifetime * 1000, policy,
  } })
  return unchanged ? 'revalidated' : 'updated'
}

export async function serveSnapshot(request, env, now = Date.now()) {
  const url = new URL(request.url)
  if (request.method !== 'GET' || !['/v1/leagues', '/v1/prices'].includes(url.pathname)) return error(404, 'Unknown route')
  let key = leagueKey
  if (url.pathname === '/v1/prices') {
    const league = url.searchParams.get('league')
    const category = url.searchParams.get('category')
    if (!league || league.length > 80 || !(exchange.has(category) || stash.has(category))) {
      return error(400, 'Invalid league or category')
    }
    key = keyFor(league, category)
  }
  const { value, metadata } = await getMeta(env.ECONOMY_SNAPSHOTS, key)
  const status = ageStatus(metadata, now)
  if (!value || status === 'missing' || status === 'expired') {
    await value?.cancel()
    return error(503, 'No usable saved estimate. Try again after the next provider check.', 300)
  }
  const stale = status === 'stale'
  const headers = {
    ...noCache,
    'Content-Type': 'application/json',
    'Cache-Control': 'private, max-age=' + Math.max(0, Math.floor((metadata.expires - now) / 1000))
      + (stale || !metadata.policy.staleAllowed ? ', must-revalidate' : ''),
    'X-Lumina-Observed': String(metadata.observed),
    'X-Lumina-Checked': String(metadata.checked),
    'X-Lumina-Stale': stale ? '1' : '0',
  }
  if (metadata.etag) headers.ETag = metadata.etag
  if (!stale && metadata.etag && request.headers.get('If-None-Match') === metadata.etag) {
    await value.cancel()
    return new Response(null, { status: 304, headers })
  }
  return new Response(value, { headers })
}

export default {
  async fetch(request, env) {
    try { return await serveSnapshot(request, env) }
    catch { return error(503, 'Saved economy estimates are temporarily unavailable', 300) }
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(refreshJob(env, event.scheduledTime))
  },
}
