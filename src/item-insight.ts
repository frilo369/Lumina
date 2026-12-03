import { native } from './native'
import { catalogInput, itemQuantity, priceCategory, quoteFor } from './intelligence'
import { safeItem } from './ui'

export async function loadItem(text: string, saved: { proxy: string; league: string }) {
  const item = safeItem(text)
  if (!item) return undefined
  const category = priceCategory(item)
  const price = category && saved.proxy && saved.league
    ? native.marketSnapshot(saved.proxy, saved.league, category, false, item.name).then(snapshot => snapshot ? quoteFor(item, snapshot) : undefined)
    : Promise.resolve(undefined)
  const [catalog, estimate] = await Promise.allSettled([native.catalogInspect(catalogInput(item)), price])
  return { raw: text, catalog: catalog.status === 'fulfilled' ? catalog.value : undefined,
    estimate: estimate.status === 'fulfilled' && estimate.value ? { ...estimate.value, quantity: itemQuantity(item) } : undefined,
    error: catalog.status === 'rejected' ? String(catalog.reason) : undefined }
}
