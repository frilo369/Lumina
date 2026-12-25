export type ModifierKind = 'unknown' | 'explicit' | 'implicit' | 'fractured' | 'corrupted' | 'rune' | 'socketed' | 'enchant' | 'crafted' | 'desecrated' | 'sanctified' | 'special'

export interface ModGroup {
  kind: ModifierKind
  affix?: 'prefix' | 'suffix'
  name?: string
  tier?: number
  lines: string[]
}

const special = new Set<ModifierKind>(['implicit', 'fractured', 'corrupted', 'rune', 'socketed', 'enchant', 'crafted', 'desecrated', 'sanctified'])
const suffix = /\s+\((explicit|implicit|fractured|corrupted|rune|socketed|enchant|crafted|desecrated|sanctified|augmented)\)$/i
const NON_AFFIX_KINDS = new Set<ModifierKind>(['implicit', 'enchant', 'rune', 'socketed', 'corrupted'])

export function countAffixes(groups: readonly ModGroup[]): { prefixes: number; suffixes: number } {
  let prefixes = 0
  let suffixes = 0
  for (const group of groups) {
    if (NON_AFFIX_KINDS.has(group.kind)) continue
    if (group.affix === 'prefix') prefixes += 1
    else if (group.affix === 'suffix') suffixes += 1
  }
  return { prefixes, suffixes }
}

export function groupModifiers(lines: string[]): ModGroup[] {
  const groups: ModGroup[] = []
  let active: ModGroup | undefined
  for (const text of lines) {
    if (text.startsWith('{') && text.endsWith('}')) {
      const metadata = text.slice(1, -1)
      const header = metadata.split(/["“(]/, 1)[0]
      const affix = /\b(prefix|suffix)\b/i.exec(header)?.[1].toLowerCase() as ModGroup['affix']
      const name = /["“]([^"”]{1,160})["”]/.exec(metadata)?.[1]
      const tier = /\bTier:\s*(\d{1,2})/i.exec(metadata)?.[1]
      const tags = metadata.split(/Modifier/i, 1)[0].toLowerCase().split(/\W+/)
      const explicitKind = (tags.includes('implicit') ? 'implicit'
        : tags.find(tag => special.has(tag as ModifierKind))) as ModifierKind | undefined
      active = { kind: explicitKind ?? (affix || tags.includes('explicit') ? 'explicit' : 'special'), affix, name, tier: tier ? Number(tier) : undefined, lines: [] }
      groups.push(active)
      continue
    }
    let line = text.replace(/\s+— Unscalable Value(?=(?:\s+\([a-z]+\))*$)/i, '')
    let kind: ModifierKind | undefined
    for (let match = suffix.exec(line); match; match = suffix.exec(line)) {
      const tag = match[1].toLowerCase() as ModifierKind
      if (special.has(tag)) kind = tag
      else if (tag === 'explicit') kind ??= tag
      line = line.slice(0, match.index)
    }
    if (active && active.lines.length === 0 && active.kind === 'explicit' &&
      (kind === 'crafted' || kind === 'fractured' || kind === 'desecrated' || kind === 'sanctified')) active.kind = kind
    if (active && (!kind || kind === active.kind || (kind === 'explicit' && active.affix))) active.lines.push(line)
    else {
      groups.push({ kind: kind ?? 'unknown', lines: [line] })
      active = undefined
    }
  }
  return groups.filter(group => group.lines.length > 0)
}
