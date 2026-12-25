import { itemClassKey, type Item } from './items'

export type MapRiskSeverity = 'high' | 'caution'
export type MapRiskLevel = 'safe' | 'caution' | 'high'

export interface MapRiskRule {
  id: string
  severity: MapRiskSeverity
  shortLabel: string
  stashToken: string
  text: string
  patterns: RegExp[]
  explanation: string
}

export interface MapRiskMatch {
  id: string
  severity: MapRiskSeverity
  text: string
  explanation: string
  line: string
  lines: string[]
}

export interface MapRiskSummary {
  level: MapRiskLevel
  verdict: 'Safe' | 'Watch out' | 'High risk'
  detail: string
  risks: MapRiskMatch[]
  ignoredRisks: MapRiskMatch[]
  highCount: number
  cautionCount: number
  matchedLines: number
}

export const STASH_REGEX_LIMIT = 250

export const mapRiskRules: readonly MapRiskRule[] = [
  {
    id: 'max-resist',
    severity: 'high',
    shortLabel: 'Minus max res',
    stashToken: 'max.*res',
    text: 'Lower maximum or player resistances',
    patterns: [
      /maximum\s+(?:player\s+)?(?:all\s+|elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
      /-\d+%\s+(?:to\s+)?(?:all\s+)?maximum\s+(?:player\s+)?(?:elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
      /players?\s+have\s+-\d+%\s+to\s+(?:all\s+)?(?:maximum\s+)?(?:elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
    ],
    explanation: 'Reduces your resistance cap or total resistances, sharply increasing incoming hits.',
  },
  {
    id: 'penetration',
    severity: 'high',
    shortLabel: 'Penetration',
    stashToken: 'penetr',
    text: 'Elemental or chaos penetration',
    patterns: [
      /penetrates?\s+\d+%?\s+(?:elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
      /damage\s+penetrates?\s+(?:\d+%?\s+)?(?:elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
      /ignore[sd]?\s+(?:player\s+)?(?:elemental\s+|fire\s+|cold\s+|lightning\s+|chaos\s+)?resistances?/,
    ],
    explanation: 'Monster hits bypass part of your capped resistances, creating large damage spikes.',
  },
  {
    id: 'recovery',
    severity: 'high',
    shortLabel: 'Recovery / Leech',
    stashToken: 'life.*recov|regen|leech|flask char',
    text: 'Reduced recovery, leech, or no regeneration',
    patterns: [
      /(?:less|reduced)\s+(?:life\s+|mana\s+|energy\s+shield\s+)?recovery/,
      /cannot\s+regenerate/,
      /less\s+regeneration/,
      /(?:less|reduced)\s+(?:life\s+|mana\s+)?leech/,
      /cannot\s+(?:be\s+)?leech(?:ed)?/,
      /(?:less|reduced)\s+energy\s+shield\s+recharge/,
      /(?:less|reduced)\s+flask\s+(?:charges|recovery|effect)/,
    ],
    explanation: 'Sustain can fall below what your build needs during long fights or degens.',
  },
  {
    id: 'damage',
    severity: 'high',
    shortLabel: 'Extra damage',
    stashToken: 'as extra|more monster',
    text: 'Extra elemental, chaos, or monster damage',
    patterns: [
      /extra\s+(?:fire|cold|lightning|elemental|chaos|physical)(?:\s+damage)?/,
      /as\s+extra\s+(?:fire|cold|lightning|elemental|chaos|physical)(?:\s+damage)?/,
      /more\s+(?:monster\s+)?damage/,
      /increased\s+monster\s+damage/,
      /monsters?\s+deal\s+\d+%\s+(?:increased|more|extra)/,
    ],
    explanation: 'Scales raw monster hits—especially dangerous alongside crits, penetration, or lowered resistances.',
  },
  {
    id: 'crit',
    severity: 'high',
    shortLabel: 'Monster crits',
    stashToken: 'critical hit c|critical dam',
    text: 'Monster critical strikes',
    patterns: [
      /critical\s+hit\s+chance/,
      /critical\s+strike\s+chance/,
      /critical\s+damage\s+bonus/,
      /critical\s+strike\s+multiplier/,
    ],
    explanation: 'Monster critical hits can spike through normal mitigation and cause sudden one-shots.',
  },
  {
    id: 'curses',
    severity: 'caution',
    shortLabel: 'Curses',
    stashToken: 'cursed',
    text: 'Player curses',
    patterns: [
      /cursed\s+with/,
      /\belemental\s+weakness\b/,
      /\btemporal\s+chains\b/,
      /\bvulnerability\b/,
      /\benfeeble\b/,
      /\bdespair\b/,
      /\bflammability\b/,
      /\bfrostbite\b/,
      /\bconductivity\b/,
    ],
    explanation: 'Check your curse mitigation, overcapped resistances, or action speed before opening.',
  },
  {
    id: 'speed',
    severity: 'caution',
    shortLabel: 'Speed / Proj',
    stashToken: 'projectil|attack, cast',
    text: 'Faster monsters, wider AoE, or extra projectiles',
    patterns: [
      /monster\s+(?:attack|cast|movement)\s+(?:and\s+(?:attack|cast|movement)\s+)?speed/,
      /increased\s+monster\s+(?:attack|cast|movement)/,
      /attack,\s*cast\s+and\s+movement\s+speed/,
      /monsters?\s+have\s+\d+%\s+increased\s+(?:attack|cast|movement)/,
      /additional\s+projectiles?/,
      /chain\s+an?\s+additional/,
      /monsters?\s+have\s+\d+%\s+increased\s+area\s+of\s+effect/,
    ],
    explanation: 'Faster packs, wider AoE, and extra projectiles shorten dodge windows and overlap hits.',
  },
  {
    id: 'ground',
    severity: 'caution',
    shortLabel: 'Ground effects',
    stashToken: 'ground',
    text: 'Hazardous ground effects',
    patterns: [
      /burning\s+ground/,
      /ignited\s+ground/,
      /chilled\s+ground/,
      /shocked\s+ground/,
      /desecrated\s+ground/,
      /caustic\s+ground/,
    ],
    explanation: 'Ground degens and chill or shock zones restrict positioning and punish standing still.',
  },
  {
    id: 'ailments',
    severity: 'caution',
    shortLabel: 'Ailments / Stun',
    stashToken: 'ailment|poison on|bleeding on|break arm',
    text: 'Monster ailments, stun, or exposure',
    patterns: [
      /chance\s+to\s+(?:inflict\s+)?(?:ignite|freeze|shock|bleed(?:ing)?|poison|electrocute)/,
      /always\s+(?:ignite|freeze|shock|bleed(?:ing)?|poison|electrocute)/,
      /(?:ignite|freeze|shock|bleed(?:ing)?|poison|electrocute|ailment|stun)\s+(?:buildup|chance|magnitude|application)/,
      /players?\s+have\s+(?:\d+%\s+)?(?:less|reduced)\s+(?:stun|ailment)\s+threshold/,
      /monsters?\s+(?:inflict|apply)\s+(?:elemental\s+)?(?:exposure|bleed(?:ing)?|poison|ignite|shock|chill|freeze|armour\s+break)/,
      /break\s+armour|armour\s+break/,
    ],
    explanation: 'Watch for heavy ailment, stun, or exposure buildup; bring matching charms or immunity.',
  },
  {
    id: 'buff',
    severity: 'caution',
    shortLabel: 'Less defences',
    stashToken: 'less def|less arm|less eva',
    text: 'Reduced player defences or utility',
    patterns: [
      /(?:less|reduced)\s+defences/,
      /reduced\s+effect\s+of\s+(?:non-curse\s+)?auras?/,
      /(?:less|reduced)\s+(?:chance\s+to\s+)?block/,
      /(?:less|reduced)\s+armour/,
      /(?:less|reduced)\s+evasion/,
      /(?:less|reduced)\s+(?:maximum\s+|global\s+)?energy\s+shield(?!\s+(?:recharge|recovery))/,
      /(?:less|reduced)\s+cooldown\s+recovery/,
      /(?:less|reduced)\s+accuracy/,
    ],
    explanation: 'Weakens defensive layers or cooldown timing your build normally relies on.',
  },
  {
    id: 'tanky',
    severity: 'caution',
    shortLabel: 'Tanky mobs',
    stashToken: 'more monster life|cannot be stun',
    text: 'High monster durability or control resistance',
    patterns: [
      /cannot\s+be\s+stunned/,
      /monsters?\s+have\s+(?:\d+%\s+)?(?:increased\s+)?(?:ailment|stun)\s+threshold/,
      /increased\s+(?:monster\s+)?(?:ailment|stun)\s+threshold/,
      /maximum\s+life\s+as\s+extra\s+(?:maximum\s+)?energy\s+shield/,
      /more\s+monster\s+life/,
      /monster\s+(?:elemental|chaos)\s+resistances?/,
      /monsters?\s+have\s+\+?\d+%?\s+(?:to\s+)?(?:elemental|fire|cold|lightning|chaos)\s+resistances?/,
      /monsters?\s+are\s+(?:armoured|evasive)/,
    ],
    explanation: 'Longer fights increase flask pressure and exposure during boss or mechanic phases.',
  },
]

export function isMapItem(item: Pick<Item, 'itemClass'>) {
  return /^(?:waystones?|(?:precursor )?tablets?)$/.test(itemClassKey(item))
}

export function buildStashRegex(activeRiskIds: readonly string[], mode: 'avoid' | 'match' = 'avoid') {
  const chosen = new Set(activeRiskIds)
  const tokens = mapRiskRules.filter(rule => chosen.has(rule.id)).map(rule => rule.stashToken)
  if (!tokens.length) return { regex: '', length: 0, limit: STASH_REGEX_LIMIT, overLimit: false }
  const body = tokens.join('|')
  const regex = (mode === 'avoid' ? '!' : '') + '"' + body + '"'
  return { regex, length: regex.length, limit: STASH_REGEX_LIMIT, overLimit: regex.length > STASH_REGEX_LIMIT }
}

export function findMapRisks(lines: readonly string[], ignored: readonly string[] = []): MapRiskMatch[] {
  const skip = ignored.length ? new Set(ignored) : undefined
  const text = lines
    .map(raw => {
      const line = raw.trim()
      const lower = line
        .replace(/(\d+(?:\.\d+)?)\s*\([+-]?\d+(?:\.\d+)?\s*[-–]\s*[+-]?\d+(?:\.\d+)?\)/g, '$1')
        .replace(/(?:\s+\((?:explicit|implicit|fractured|corrupted|desecrated|crafted|augmented)\))+$/gi, '')
        .toLowerCase()
      return { line, lower }
    })
    .filter(row => row.line && !(row.line.startsWith('{') && row.line.endsWith('}')))
  return mapRiskRules.flatMap(rule => {
    if (skip?.has(rule.id)) return []
    const matched = text.filter(({ lower }) => rule.patterns.some(pattern => pattern.test(lower))).map(row => row.line)
    return matched.length
      ? [{ id: rule.id, severity: rule.severity, text: rule.text, explanation: rule.explanation, line: matched[0], lines: matched }]
      : []
  })
}

export function summarizeMapRisks(
  input: readonly string[] | readonly MapRiskMatch[],
  ignored: readonly string[] = [],
): MapRiskSummary {
  const all: MapRiskMatch[] = input.length === 0 || typeof input[0] === 'string'
    ? findMapRisks(input as readonly string[])
    : [...(input as readonly MapRiskMatch[])]
  const skip = ignored.length ? new Set(ignored) : undefined
  const risks = skip ? all.filter(risk => !skip.has(risk.id)) : all
  const ignoredRisks = skip ? all.filter(risk => skip.has(risk.id)) : []
  const highCount = risks.filter(risk => risk.severity === 'high').length
  const cautionCount = risks.filter(risk => risk.severity === 'caution').length
  const matchedLines = new Set(risks.flatMap(risk => risk.lines)).size
  if (highCount > 0) {
    const parts = [
      highCount + ' high-risk ' + (highCount === 1 ? 'group' : 'groups'),
      ...(cautionCount ? [cautionCount + ' caution ' + (cautionCount === 1 ? 'group' : 'groups')] : []),
    ]
    return {
      level: 'high',
      verdict: 'High risk',
      detail: parts.join(' and ') + ' matched across ' + matchedLines + ' modifier ' + (matchedLines === 1 ? 'line' : 'lines') + '.',
      risks,
      ignoredRisks,
      highCount,
      cautionCount,
      matchedLines,
    }
  }
  if (cautionCount > 0) {
    return {
      level: 'caution',
      verdict: 'Watch out',
      detail: cautionCount + ' caution ' + (cautionCount === 1 ? 'group' : 'groups') + ' matched across ' + matchedLines + ' modifier ' + (matchedLines === 1 ? 'line' : 'lines') + '.',
      risks,
      ignoredRisks,
      highCount,
      cautionCount,
      matchedLines,
    }
  }
  return {
    level: 'safe',
    verdict: 'Safe',
    detail: ignoredRisks.length
      ? 'No active danger patterns matched (' + ignoredRisks.length + ' ignored for your build).'
      : 'No listed danger patterns matched. Still review the full modifiers before opening.',
    risks,
    ignoredRisks,
    highCount,
    cautionCount,
    matchedLines,
  }
}
