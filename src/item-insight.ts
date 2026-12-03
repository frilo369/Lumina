import { native } from './native'
import { catalogInput, itemQuantity, priceLookup, quoteFor, type ItemInsight, type ItemMarket } from './intelligence'
import type { Item } from './items'
import { safeItem } from './ui'

type MarketScope = { proxy: string; league: string }

export async function readItemMarket(item: Item, saved: MarketScope, online = false): Promise<ItemMarket> {
  const { category, name } = priceLookup(item)
  if (!category) return { status: 'unsupported' }
  if (!name) return { status: 'missing-level', category }
  if (!saved.proxy) return { status: 'setup', category, league: saved.league }
  const scope = { category, league: saved.league }
  if (!scope.league) return { status: 'choose-league', ...scope }
  try {
    const snapshot = await native.marketSnapshot(saved.proxy, scope.league, category, online, name)
    if (!snapshot) return { status: 'uncached', ...scope }
    if (snapshot.league !== scope.league || snapshot.category !== category) return { status: 'unavailable', ...scope }
    const estimate = quoteFor({ ...item, name }, snapshot)
    return estimate ? { status: 'estimated', ...scope, estimate: { ...estimate, quantity: itemQuantity(item) } }
      : { status: 'no-match', ...scope, warning: snapshot.warning }
  } catch (error) {
    return { status: 'unavailable', ...scope, warning: String(error) }
  }
}

export async function loadItem(text: string, saved: MarketScope): Promise<ItemInsight | undefined> {
  const item = safeItem(text)
  if (!item) return undefined
  const [catalog, market] = await Promise.allSettled([native.catalogInspect(catalogInput(item)), readItemMarket(item, saved)])
  return { raw: text, catalog: catalog.status === 'fulfilled' ? catalog.value : undefined,
    market: market.status === 'fulfilled' ? market.value : { status: 'unavailable' },
    error: catalog.status === 'rejected' ? String(catalog.reason) : undefined }
}
