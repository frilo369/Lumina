import { itemClassKey, parseItem } from './items'
import { STASH_REGEX_LIMIT } from './map-risk'

export interface StashSearchRules {
  kind: 'waystone' | 'tablet'
  include: string
  exclude: string
  minTier: string
}
type Clause = { pattern: string; label: string; negative?: boolean; tier?: boolean }

const literalPattern = (text: string) => text.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
const phrases = (text: string) => [...new Set(text.split(/\r?\n/).map(line => line.trim().toLowerCase()).filter(Boolean))]
const tierFieldPattern = (minimum: number) =>
  '\\bwaystone tier: *(' + Array.from({ length: 17 - minimum }, (_, index) => minimum + index).join('|') + ')\\b'

export function compileStashSearch(rules: StashSearchRules) {
  const want = phrases(rules.include), avoid = phrases(rules.exclude)
  const clauses: Clause[] = []
  let error = ''
  const tierText = rules.minTier.trim()
  if ([...want, ...avoid].some(text => /["\u0000-\u001f]/.test(text))) {
    error = 'Use plain text without double quotes or control characters.'
  } else if (want.some(text => avoid.includes(text))) {
    error = 'Remove each phrase that is both required and excluded.'
  } else if (tierText && rules.kind !== 'waystone') {
    error = 'Clear the Waystone tier before making a Tablet search.'
  } else if (tierText && !/^(?:[1-9]|1[0-6])$/.test(tierText)) {
    error = 'Choose a minimum Waystone tier from 1 to 16.'
  } else {
    for (const text of want) clauses.push({ pattern: literalPattern(text), label: text })
    if (avoid.length) clauses.push({ pattern: avoid.map(literalPattern).join('|'), label: avoid.join(' or '), negative: true })
    if (tierText) clauses.push({ pattern: tierFieldPattern(Number(tierText)), label: 'Tier ' + tierText + ' or higher', tier: true })
  }
  const regex = clauses.map(c => (c.negative ? '!' : '') + '"' + c.pattern + '"').join(' ')
  return { regex, length: regex.length, limit: STASH_REGEX_LIMIT, overLimit: regex.length > STASH_REGEX_LIMIT, error, clauses }
}

export type StashPreview = { name: string; verdict: 'Matches' | 'Does not match' | 'Not checked'; reason: string }

/** Match clauses independently on copied modifier lines, not on invented rolls or the concatenated batch. */
export function previewStashSearch(text: string, rules: StashSearchRules, built = compileStashSearch(rules)) {
  const results: StashPreview[] = []
  if (!text.trim() || !built.regex || built.overLimit || built.error) return { results, error: '' }
  if (text.length > 65_536) return { results, error: 'Use at most 65,536 characters of copied items.' }
  const copies = text.trim().split(/\r?\n(?=[ \t]*Item Class:)/i)
  if (copies.length > 24) return { results, error: 'Check up to 24 copied items at a time.' }
  for (const [index, raw] of copies.entries()) {
    let item: ReturnType<typeof parseItem> | undefined
    try { if (/^Item Class:\s*.+$/im.test(raw) && /^Rarity:\s*.+$/im.test(raw)) item = parseItem(raw.trim()) } catch { /* Show why the item could not be checked. */ }
    const kind = item ? itemClassKey(item) : ''
    const validClass = rules.kind === 'waystone' ? /^waystones?$/.test(kind) : /^(?:precursor )?tablets?$/.test(kind)
    const name = item?.name || 'Copy ' + (index + 1)
    const unchecked = !item ? 'Paste the full in-game item copy, including Item Class and Rarity.'
      : !validClass ? 'Different item class: ' + item.itemClass
      : item.flags.includes('Unidentified') ? 'Identify the item to check its modifiers.'
      : !item.modifiers.length && item.rarity !== 'Normal' && built.clauses.some(c => !c.tier) ? 'No readable modifier text.' : ''
    if (unchecked || !item) {
      results.push({ name, verdict: 'Not checked', reason: unchecked })
      continue
    }
    const tiers = raw.split(/\r?\n/).filter(line => /^Waystone Tier:\s*\d+(?:\s*\(augmented\))?\s*$/i.test(line))
    if (built.clauses.some(c => c.tier) && !tiers.length) {
      results.push({ name, verdict: 'Not checked', reason: 'No readable Waystone Tier field.' })
      continue
    }
    const normalizedMods = item.modifiers.map(line =>
      line
        .replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '')
        .replace(/\s*\((?:explicit|implicit|fractured|desecrated|crafted|enchant|mutated)\)\s*$/i, '')
        .trim(),
    )
    const failed = built.clauses.find(clause => {
      const pattern = new RegExp(clause.pattern, 'i')
      const found = (clause.tier ? tiers : normalizedMods).some(line => pattern.test(line))
      return clause.negative ? found : !found
    })
    results.push({ name, verdict: failed ? 'Does not match' : 'Matches',
      reason: failed ? (failed.negative ? 'Found excluded text: ' : 'Did not find: ') + failed.label : 'All rules passed on the copied item.' })
  }
  return { results, error: '' }
}
