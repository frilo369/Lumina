import { currencyKey } from './currency-catalog'
import type { EconomySnapshot } from './intelligence'

const referenceNames = new Map([['divine', 'Divine Orb'], ['chaos', 'Chaos Orb'], ['exalted', 'Exalted Orb']])

export function snapshotExpired(snap: EconomySnapshot, now: number) {
  return Boolean(snap.needs_refresh) || !Number.isFinite(snap.valid_until) || snap.valid_until <= now ||
    !Number.isFinite(snap.observed_at) || snap.observed_at <= 0 || snap.observed_at > now + 300_000 ||
    now - snap.observed_at > 2 * 60 * 60 * 1000
}

/** Units of the requested denomination per one primary currency. */
export function overviewUnits(snapshot: EconomySnapshot, denomination: string) {
  const target = currencyKey(denomination)
  if (!target) return
  const rates = Object.entries(snapshot.rates ?? {}).filter(([id, rate]) =>
    Number.isFinite(rate) && rate > 0 &&
    currencyKey(snapshot.rate_names?.[id] ?? referenceNames.get(id) ?? '') === target)
  return rates.length === 1 ? rates[0][1] : undefined
}
