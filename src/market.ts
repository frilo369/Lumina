export interface MarketRow {
  hour: number
  league: string
  from: string
  to: string
  from_volume: number
  to_volume: number
}
export interface MarketHistory {
  markets: MarketRow[]
  missing_hours: number
  observed_at: number
  saved: boolean
  warning: string | null
}
export const currencyNames: Record<string, string> = {
  CurrencyModValues: 'Divine Orb',
  CurrencyAddModToRare: 'Exalted Orb',
  CurrencyRerollRare: 'Chaos Orb',
  CurrencyUpgradeToRare: 'Regal Orb',
  CurrencyCorrupt: 'Vaal Orb',
  CurrencyUpgradeToMagic: 'Orb of Transmutation',
  CurrencyAddModToMagic: 'Orb of Augmentation',
}

export function pairHistory(markets: MarketRow[], league: string, from: string, to: string) {
  if (from === to) return []
  return markets.filter(row => row.league === league).flatMap(row => {
    const forward = row.from === from && row.to === to
    const reverse = row.to === from && row.from === to
    if (!forward && !reverse) return []
    const spent = forward ? row.from_volume : row.to_volume
    const received = forward ? row.to_volume : row.from_volume
    return Number.isSafeInteger(spent) && Number.isSafeInteger(received) && spent > 0 && received > 0 ? [{ hour: row.hour, spent, received, rate: received / spent }] : []
  }).sort((a, b) => a.hour - b.hour)
}
