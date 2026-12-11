import rawData from './item-art-data.json'

export type ItemAtlasKey = 'sq' | 'tall' | 'wide'
export type GemAtlasKey = 'gem'

interface ItemArtData {
  atlases: Record<ItemAtlasKey | GemAtlasKey, [number, number]>
  i: Record<string, [ItemAtlasKey, number]>
  u: Record<string, [ItemAtlasKey, number]>
  g: Record<string, number>
}

const data = rawData as unknown as ItemArtData

export interface SpriteHit {
  atlas: ItemAtlasKey | GemAtlasKey
  index: number
  cols: number
  rows: number
}

export function itemArtNorm(text: string): string {
  return text.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ')
}

const PREFIX_STRIP_RE = /^(?:superior|exceptional|synthesised|corrupted|fractured|mirrored)\s+/i
const BASE_ALIASES: Record<string, string> = {
  waystone: 'waystone (tier 1)',
  'precursor tablet': 'irradiated tablet',
  tablet: 'irradiated tablet',
}

function candidateKeys(text: string | undefined): string[] {
  if (!text) return []
  const first = itemArtNorm(text)
  if (!first) return []
  const out = [first]
  const stripped = itemArtNorm(first.replace(PREFIX_STRIP_RE, ''))
  if (stripped && stripped !== first) out.push(stripped)
  const aliased = BASE_ALIASES[stripped || first]
  if (aliased) out.push(aliased)
  return out
}

function makeHit(atlas: ItemAtlasKey | GemAtlasKey, index: number): SpriteHit | undefined {
  const dims = data.atlases[atlas]
  if (!dims || index < 0) return undefined
  return { atlas, index, cols: dims[0], rows: dims[1] }
}

/** Looks up real PoE2 artwork for an item base, unique, flask, charm, jewel, or endgame item. */
export function lookupItemSprite(
  item: { name?: string; base?: string; rarity?: string; type?: string } | undefined,
): SpriteHit | undefined {
  if (!item) return undefined
  const rarity = (item.rarity ?? '').toLowerCase()
  const isUnique = rarity === 'unique' || rarity === 'relic'

  if (isUnique) {
    for (const key of candidateKeys(item.name)) {
      const hit = data.u[key]
      if (hit) return makeHit(hit[0], hit[1])
    }
  }

  for (const key of candidateKeys(item.base)) {
    const baseHit = data.i[key]
    if (baseHit) return makeHit(baseHit[0], baseHit[1])
    const uniqueHit = data.u[key]
    if (uniqueHit) return makeHit(uniqueHit[0], uniqueHit[1])
  }

  for (const key of candidateKeys(item.name)) {
    const itemHit = data.i[key]
    if (itemHit) return makeHit(itemHit[0], itemHit[1])
    const uniqueHit = data.u[key]
    if (uniqueHit) return makeHit(uniqueHit[0], uniqueHit[1])
  }

  return undefined
}

/** Looks up real PoE2 artwork for an active skill gem, spirit/meta gem, or support gem. */
export function lookupGemSprite(name: string | undefined): SpriteHit | undefined {
  if (!name) return undefined
  const base = itemArtNorm(name)
  if (!base) return undefined

  const stripped = itemArtNorm(base.replace(/\s+(?:support|gem)$/i, '').replace(/\s*\(support\)$/i, ''))
  const untiered = itemArtNorm(stripped.replace(/\s+(?:i|ii|iii|iv)$/i, ''))
  const candidates = [
    base,
    stripped,
    stripped + ' i',
    stripped + ' ii',
    stripped + ' iii',
    untiered,
    untiered + ' i',
  ]

  for (const key of candidates) {
    if (!key) continue
    const idx = data.g[key]
    if (idx !== undefined) return makeHit('gem', idx)
  }
  return undefined
}

/** Inline CSS positioning for an indexed sprite cell inside its WebP atlas. */
export function spriteStyle(hit: Pick<SpriteHit, 'cols' | 'rows' | 'index'>): string {
  const { cols, rows, index } = hit
  const col = index % cols
  const row = Math.floor(index / cols)
  const x = cols > 1 ? (col / (cols - 1)) * 100 : 0
  const y = rows > 1 ? (row / (rows - 1)) * 100 : 0
  return (
    'background-size:' + (cols * 100) + '% ' + (rows * 100) + '%;' +
    'background-position:' + x.toFixed(4) + '% ' + y.toFixed(4) + '%'
  )
}
