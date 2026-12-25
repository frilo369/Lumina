import phrases from './listing-phrases.json'
import type { PriceStatFilter } from './trade-search'
import type { TradeListing } from './native'

export type ListingFilter = { text: string; enabled: boolean; exact: boolean }

const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
const number = /[+-]?\d+(?:\.\d+)?/g
const canonical = (text: string) => text.replace(number, token =>
  token.replace(/^\+/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''))
// Older copied phrases whose official Trade2 stat gained an extra restriction
// in 1.0.1.2.2. Kept separate from the 45 reviewed 0.2.36 phrases and offered
// only as exact opt-in local filters — never mapped via shared ID alone.
const legacyPhrases = [
  'Freezes targets with Opening Blows',
  'Requires no charge to use',
]
// Only variable slots can change. Preserve literal numbers (e.g. four Pits),
// complete sentences, polarity, colours, affected actors and conditions.
const templates = [...phrases, ...legacyPhrases].map(text => new RegExp('^' + normalize(text)
  .split('#').map(part => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('([+-]?\\d+(?:\\.\\d+)?)') + '$'))
function template(text: string) {
  const clean = normalize(text)
  return templates.find(pattern => pattern.test(clean))
}

export function splitListingFilters(lines: string[]) {
  const filters: ListingFilter[] = []
  const unmatched: string[] = []
  // Advanced copies and normal copies can split a Wind Skills sentence
  // across up to four lines. Only join a complete reviewed phrase.
  const clean = lines.map(s => s.replace(/ \((?:implicit|fractured|enchant|desecrated|rune|socketed|crafted)\)$/i, ''))
  for (let i = 0; i < lines.length;) {
    let span = Math.min(4, lines.length - i)
    for (; span; span--) {
      const text = clean.slice(i, i + span).join(' ')
      if (!template(text)) continue
      if (!filters.some(f => f.text === text)) filters.push({ text, enabled: false, exact: true })
      break
    }
    if (!span) unmatched.push(lines[i])
    i += span || 1
  }
  return { filters, unmatched }
}

// These Trade IDs can represent multiple different phrases. The server
// still handles numeric bounds. Verify the wording and origin of the selected
// indexed stat as well, even when no optional local phrase is checked.
const shared = new Set([
  '2626360934', '1555892157', '853326030', // Ground boosts and jewel colours
  '2424163939', '4224965099', '3246948616', '3753748365', '2957287092', '935518591', // Luck
  '266106022', '939568070', '1955786041', '2055966527', // Immobilisation, curses, damage and bleeding
  '1309819744', '4256531808', '2890355696', '3962960008', // Projectiles, Abysses and Delirium
  '4029077262', '239702896', // Restricted Opening Blows and zero-charge flask wording (1.0.1.2.2)
  '2954116742|27417', '2954116742|9609', // Reassigned Explosives Expert / Prospero's Pact options (1.0.1.2.2)
].map(id => 'stat_' + id))

function needsWording(stat: PriceStatFilter) {
  return stat.enabled && stat.ids.some(id => shared.has(id.split('.')[1]))
}

export function usesListingText(draft: { listingFilters?: ListingFilter[]; stats: PriceStatFilter[] }) {
  return draft.listingFilters?.some(f => f.enabled) || draft.stats.some(needsWording)
}

const shape = (text: string) => normalize(text).replace(number, n => n.startsWith('-') ? '-#' : '#')
const origins = ['explicit', 'implicit', 'rune', 'fractured', 'desecrated', 'enchant', 'crafted', 'sanctum', 'mutated'] as const

// Trade may split the flask restriction across two entries of the same origin.
function listingLine(raw: string, i: number, mods: string[]) {
  const line = normalize(raw)
  return line === 'requires no charge to use' &&
    normalize(mods[i + 1] ?? '') === 'cannot be used more than once per second'
    ? line + ' cannot be used more than once per second' : line
}

export function listingTextRule(filters?: ListingFilter[], stats: PriceStatFilter[] = [], compacted?: Set<string>) {
  const active = filters?.filter(f => f.enabled) ?? []
  const indexed = stats.filter(needsWording)
  if (!active.length && !indexed.length) return
  const required = indexed.map(stat => {
    const wording = shape(stat.rawText)
    const ids = compacted?.has(stat.key) ? stat.exactIds : stat.ids
    const groups = origins.filter(pool => ids.some(id => id.startsWith(pool + '.')))
    return (row: TradeListing) => groups.some(pool =>
      row[`${pool}_mods`]?.some((line, i, mods) => shape(listingLine(line, i, mods)) === wording))
  })
  const checks = active.map(f => {
    const pattern = template(f.text)
    const compare = f.exact ? canonical : shape
    const source = compare(normalize(f.text))
    return (line: string) => Boolean(pattern?.test(line)) && compare(line) === source
  })
  return {
    description: [
      ...active.map(f => f.text + (f.exact ? '' : ' (any roll)')),
      ...indexed.map(stat => 'Verify wording · ' + stat.rawText),
    ].join(' + '),
    matchesLocalLine(line: string) {
      return checks.some(check => check(normalize(line)))
    },
    matches(row: TradeListing) {
      if (!required.every(check => check(row))) return false
      if (!checks.length) return true
      const lines = origins.flatMap(pool => (row[`${pool}_mods`] ?? []).map(listingLine))
      return checks.every(check => lines.some(check))
    },
  }
}
