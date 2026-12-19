const legacyHeading = 'Lumina PoB2 swap v1'
const resistanceHeading = 'Lumina PoB2 swap v2'
const heading = 'Lumina PoB2 swap v3'
const contextHeading = 'Lumina PoB2 swap v4'
export const pobResistances = ['Fire', 'Cold', 'Lightning', 'Chaos'] as const
type Resistance = { effective: number; cap: number; overcap: number }
type Resistances = Record<typeof pobResistances[number], Resistance>
type SwapStats = { life: number; energyShield: number; resistances?: Resistances; fullDps?: number | null }
const normalize = (raw: string) => raw.replace(/\r\n/g, '\n').trim()

export type PobSwapRows = SwapStats & {
  context?: { build: string; itemSet: string }
  slots: Array<{ slot: string } & SwapStats>
}

export function describePobResistance(before: Resistance, after: Resistance, element?: string): string {
  if (element === 'Chaos' && after.cap === 100 && after.effective === 100 && after.overcap === 0) {
    return 'Immune (CI)'
  }
  const signed = (n: number) => (n > 0 ? '+' : '') + n
  const change = after.effective - before.effective
  const spare = after.overcap - before.overcap
  const capChange = after.cap - before.cap
  const status = after.cap > after.effective ? (after.cap - after.effective) + ' pp below cap'
    : after.overcap > 0 ? after.overcap + ' pp over cap' : 'at cap'
  return after.effective + '% / ' + after.cap + '% cap (' + status +
    (change ? '; ' + signed(change) + ' pp effective' : '') +
    (capChange ? '; ' + signed(capChange) + ' pp cap' : '') +
    (spare ? '; ' + signed(spare) + ' pp overcap' : '') + ')'
}

export function formatPobSwapSummary(itemName: string, swap: PobSwapRows): string {
  const fields: [string, keyof Pick<SwapStats, 'life' | 'energyShield' | 'fullDps'>][] = [
    ['Life', 'life'], ['Energy Shield', 'energyShield'],
  ]
  if (swap.fullDps !== undefined) fields.unshift(['PoB2 Full DPS', 'fullDps'])
  const valueText = (value: number | null | undefined) => value == null ? 'Unavailable' : String(value)
  const lines = ['PoB2 equipment swap snapshot: ' + itemName]
  if (swap.context) lines.push('Build: ' + swap.context.build + ' | Item set: ' + swap.context.itemSet)
  lines.push('Baseline: ' + fields.map(([label, key]) => label + ' ' + valueText(swap[key])).join('; '))
  if (swap.resistances) lines.push(...pobResistances.map(element =>
    element + ' baseline: ' + describePobResistance(swap.resistances![element], swap.resistances![element], element)))
  for (const slot of swap.slots) {
    lines.push('', slot.slot + ':')
    for (const [label, key] of fields) {
      const before = swap[key], after = slot[key]
      const delta = before != null && after != null ? Math.round((after - before) * 10) / 10 : undefined
      lines.push(label + ': ' + valueText(after) +
        (delta === undefined ? '' : delta === 0 ? ' (unchanged)' : ' (' + (delta > 0 ? '+' : '') + delta + ')'))
    }
    if (swap.resistances && slot.resistances) lines.push(...pobResistances.map(element =>
      element + ': ' + describePobResistance(swap.resistances![element], slot.resistances![element], element)))
  }
  if (swap.fullDps !== undefined) lines.push('', 'Full DPS is from PoB2, not Trade weapon DPS.')
  return lines.join('\n')
}

let current: { item: string; rows: PobSwapRows } | undefined

export function getPobSwapRows(raw: string): PobSwapRows | undefined {
  return current?.item === normalize(raw) ? current.rows : undefined
}

export function clearPobSwapRows() { current = undefined }

export function importPobSwapRows(text: string, raw: string): PobSwapRows {
  const invalid = () => new Error('Copy swap results from PoB2’s Items tab first.')
  if (text.length > 40000) throw invalid()
  const [tag, hex, ...lines] = normalize(text).split('\n')
  const hasContext = tag === contextHeading
  const hasDps = hasContext || tag === heading
  const [baseline, ...slots] = hasContext ? lines.slice(1) : lines
  const extended = hasDps || tag === resistanceHeading
  if ((!extended && tag !== legacyHeading) || !/^(?:[a-f0-9]{2}){1,16384}$/.test(hex ?? '') || slots.length < 1 || slots.length > 32) throw invalid()
  let source: string
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(hex.match(/../g)!, c => parseInt(c, 16))) }
  catch { throw invalid() }
  const item = normalize(raw)
  if (!/^Item Class: .+\nRarity: /.test(item) || normalize(source) !== item) {
    throw new Error('These swap results are for a different item. Open that exact game item in Price Check first.')
  }
  const pair = (left?: string, right?: string) => {
    if (![left, right].every(value => /^\d{1,10}$/.test(value ?? '') && Number(value) <= 1e9)) throw invalid()
    return { life: Number(left), energyShield: Number(right) }
  }
  function readStats(values: string[]): SwapStats {
    if (values.length !== (hasDps ? 15 : extended ? 14 : 2)) throw invalid()
    const stats: SwapStats = pair(values[0], values[1])
    if (extended) {
      const read = (value: string) => {
        if (!/^-?\d{1,9}$/.test(value)) throw invalid()
        return Number(value)
      }
      stats.resistances = Object.fromEntries(pobResistances.map((name, i) => {
        const [effective, cap, overcap] = values.slice(2 + i * 3, 5 + i * 3).map(read)
        if (effective > cap || overcap < 0 || (effective < cap && overcap !== 0)) throw invalid()
        return [name, { effective, cap, overcap }]
      })) as Resistances
    }
    if (hasDps) {
      const value = values[14]
      if (value !== '-' && !/^\d{1,13}$/.test(value)) throw invalid()
      stats.fullDps = value === '-' ? null : Number(value) / 10
    }
    return stats
  }
  let context: PobSwapRows['context']
  if (hasContext) {
    const parts = lines[0]?.split('\t') ?? []
    if (parts.length !== 2) throw invalid()
    const names = parts.map(part => {
      if (!/^(?:[a-f0-9]{2}){1,320}$/.test(part)) throw invalid()
      let value: string
      try { value = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(part.match(/../g)!, c => parseInt(c, 16))) }
      catch { throw invalid() }
      if (!value.trim() || /[\x00-\x1f\x7f]/.test(value)) throw invalid()
      return value
    })
    context = { build: names[0], itemSet: names[1] }
  }
  const seen = new Set<string>()
  const rows = { ...(context ? { context } : {}), ...readStats(baseline?.split('\t') ?? []), slots: slots.map(line => {
    const [slot, ...values] = line.split('\t')
    if (!/^[a-zA-Z0-9 ()-]{1,36}$/.test(slot) || seen.has(slot)) throw invalid()
    seen.add(slot)
    return { slot, ...readStats(values) }
  }) }
  current = { item, rows }
  return rows
}
