export const exchange = new Set(['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium', 'Forgemarks'])
export const stash = new Set(['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets', 'PrecursorTablets'])
export function cachePolicy(headers, fallback, previous) {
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

export function retryDelay(header, now) {
  const text = header?.trim() || ''
  const delay = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now
  return Math.min(86400000, Math.max(60000, Number.isFinite(delay) ? delay : 300000))
}

