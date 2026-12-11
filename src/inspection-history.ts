import { itemIdentity, type Item } from './items'

const key = 'lumina.recent-items.v1'
const maxItems = 15
const maxText = 256_000

export interface RecentItem {
  text: string
  name: string
  itemClass: string
  base?: string
}

function normalized(text: string) {
  return text.trim().replaceAll('\r\n', '\n')
}

export function decodeRecentItems(raw: string | null): RecentItem[] {
  if (!raw || raw.length > maxText * 6 + 100) return []
  try {
    const saved: unknown = JSON.parse(raw)
    if (!Array.isArray(saved)) return []
    const result: RecentItem[] = []
    const seen = new Set<string>()
    let used = 0
    for (const entry of saved.slice(0, maxItems)) {
      if (typeof entry !== 'string' || entry.length > 65_536) continue
      const text = normalized(entry)
      if (seen.has(text) || used + text.length > maxText) continue
      try {
        result.push({ ...itemIdentity(text), text })
        used += text.length
        seen.add(text)
      } catch { /* Leave malformed saved entries out of the list. */ }
    }
    return result
  } catch { return [] }
}

export function rememberItem(previous: RecentItem[], item: Item): RecentItem[] {
  const text = normalized(item.raw)
  if (previous[0]?.text === text) return previous
  let used = text.length
  return [{ itemClass: item.itemClass, name: item.name, base: item.base, text }, ...previous.filter(entry => {
    if (entry.text === text || used + entry.text.length > maxText) return false
    used += entry.text.length
    return true
  }).slice(0, maxItems - 1)]
}

let recent: RecentItem[] | undefined

export function recentItems() {
  if (recent) return recent
  try { return recent = decodeRecentItems(localStorage.getItem(key)) } catch { return recent = [] }
}

export function saveRecentItems(next: RecentItem[], persistStorage = true) {
  if (next === recent) return
  if (persistStorage) {
    if (next.length) localStorage.setItem(key, JSON.stringify(next.map(entry => entry.text)))
    else localStorage.removeItem(key)
  }
  recent = next
}
