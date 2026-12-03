import data from './currency-data.json'

export const currencyAtlas = { columns: data.columns, rows: data.rows }
export const currencyGroups = Object.entries(data.groups) as [string, [string, number][]][]

export const currencyPatch = data.patch

export function currencyKey(name: string) {
  return name.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ')
}

const sprites = new Map(currencyGroups.flatMap(([, rows]) => rows.map(([name, sprite]) => [currencyKey(name), sprite] as const)))
const uncut = new Map<string, number>()
for (const [name, sprite] of sprites) {
  const family = /^(uncut (?:skill|spirit|support) gem) \(level \d+\)$/.exec(name)?.[1]
  if (family && !uncut.has(family)) uncut.set(family, sprite)
}

export function currencySprite(name: string) {
  const key = currencyKey(name)
  const match = sprites.get(key)
  if (match !== undefined) return match
  return uncut.get(key.replace(/ \(level \d+\)$/, ''))
}
