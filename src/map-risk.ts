import { waystoneRisks } from './guide'
import { itemClassKey, type Item } from './items'

export function isMapItem(item: Pick<Item, 'itemClass'>) {
  return /^(?:waystones?|(?:precursor )?tablets?)$/.test(itemClassKey(item))
}

export function findMapRisks(lines: string[]) {
  const text = lines.map(line => ({ line: line.trim(), lower: line.toLowerCase() }))
  return waystoneRisks.flatMap(rule => {
    const match = text.find(({ lower }) => rule.patterns.some(pattern => pattern.test(lower)))
    return match ? [{ id: rule.id, text: rule.text, explanation: rule.explanation, line: match.line }] : []
  })
}
