/** Exact rational calculation from user-audited inputs. This module has no game-data or network dependency. */
export type CraftDrawMode = 'one' | 'two-any' | 'two-both'
type Side = 'prefix' | 'suffix'
export interface CraftPoolRequirements {
  expression?: string
  startingValues?: string
  openSlots?: Record<Side, number>
}

interface PoolRow {
  name: string
  group: string
  weight: bigint
  wanted: boolean
  tags: Set<string>
  side?: Side
  values: ReadonlyMap<string, number>
}

interface Ratio { numerator: bigint; denominator: bigint }
function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b]
  return a
}
const fraction = (numerator: bigint, denominator: bigint): Ratio => {
  const divisor = gcd(numerator, denominator)
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}
const plus = (a: Ratio, b: Ratio) => {
  const divisor = gcd(a.denominator, b.denominator)
  return fraction(a.numerator * (b.denominator / divisor) + b.numerator * (a.denominator / divisor),
    a.denominator * (b.denominator / divisor))
}
const normalized = (text: string) => text.trim().toLowerCase()

function parseStatValues(text: string): Map<string, number> | string {
  const parts = text.trim() ? text.trim().split(',') : []
  if (text.length > 1024 || parts.length > 16) return 'Use up to 16 numeric stat values.'
  const values = new Map<string, number>()
  for (const part of parts) {
    const match = /^([a-z][a-z0-9_-]{0,29})\s*=\s*([+-]?\d{1,10})$/.exec(normalized(part))
    if (!match || /^(and|or|not|marked)$/.test(match[1]) || Math.abs(Number(match[2])) > 1e9)
      return 'Use stat=integer pairs from -1,000,000,000 through 1,000,000,000; Boolean operators and marked are reserved.'
    const [, stat, value] = match
    if (values.has(stat)) return 'Numeric stat ' + stat + ' appears more than once.'
    values.set(stat, Number(value))
  }
  return values
}


type Parsed = { rows: PoolRow[] } | { error: string }
function readPool(raw: string): Parsed {
  if (raw.length > 32000) return { error: 'Use no more than 32,000 characters.' }
  const lines = raw.split(/\r?\n/).map((line, index) => ({ line: line.trim(), at: index + 1 })).filter(row => row.line)
  if (!lines.length || lines.length > 256) return { error: 'Enter 1 to 256 weighted pool rows.' }
  const rows: PoolRow[] = []
  const names = new Set<string>()
  for (const { line, at } of lines) {
    const parts = line.split('|').map(part => part.trim())
    const [name, group, weight, wanted, tags, side, values] = parts
    if (parts.length < 4 || parts.length > 7 || !name || name.length > 120 || !group || group.length > 60)
      return { error: 'Line ' + at + ': enter name | exclusive group | weight | yes/no, optionally followed by tags, side, and numeric stat values.' }
    if (!/^[1-9]\d{0,8}$/.test(weight) || Number(weight) > 100000000)
      return { error: 'Line ' + at + ': use an integer weight from 1 to 100,000,000.' }
    if (wanted.toLowerCase() !== 'yes' && wanted.toLowerCase() !== 'no')
      return { error: 'Line ' + at + ': mark the target as yes or no.' }
    const key = normalized(name)
    if (names.has(key)) return { error: 'Line ' + at + ': duplicate outcome name. Include the tier or other unique identifier.' }
    names.add(key)
    const labels = tags ? tags.split(',').map(normalized) : []
    if (labels.length > 16 || labels.some(label => !/^[a-z][a-z0-9_-]{0,29}$/.test(label) || /^(and|or|not|marked)$/.test(label)))
      return { error: 'Line ' + at + ': enter up to 16 comma-separated tags with letters, numbers, hyphens or underscores; AND, OR, NOT and marked are reserved.' }
    const rowSide = side?.toLowerCase()
    if (rowSide && rowSide !== 'prefix' && rowSide !== 'suffix')
      return { error: 'Line ' + at + ': side must be prefix or suffix.' }
    const stats = parseStatValues(values ?? '')
    if (typeof stats === 'string') return { error: 'Line ' + at + ': ' + stats }
    if (wanted.toLowerCase() === 'yes') labels.push('marked')
    rows.push({ name, group: normalized(group), weight: BigInt(weight), wanted: wanted.toLowerCase() === 'yes',
      tags: new Set(labels), values: stats, side: rowSide === 'prefix' || rowSide === 'suffix' ? rowSide : undefined })
  }
  return { rows }
}

type Predicate = (first: PoolRow, second?: PoolRow) => boolean

/** Strict Boolean grammar: NOT before AND before OR; no eval or inferred labels. */
function booleanRequirement(text: string, knownTags: ReadonlySet<string>, knownStats: ReadonlySet<string>,
  startingValues: ReadonlyMap<string, number>): Predicate | string {
  if (text.length > 256) return 'Keep the requirement to 256 characters or fewer.'
  const tokens = text.toLowerCase().match(/[a-z][a-z0-9_-]*|>=|<=|==|!=|[+-]?\d+|[()]|[^\s]/g) ?? []
  if (!tokens.length || tokens.length > 64) return 'Use 1 to 64 requirement tokens.'
  let index = 0
  function atom(): Predicate {
    const token = tokens[index++]
    if (token === 'not') {
      const next = atom()
      return (a, b) => !next(a, b)
    }
    if (token === '(') {
      const node = or()
      if (tokens[index++] !== ')') throw new Error('Close every opening parenthesis in the requirement.')
      return node
    }
    if (!token || ['and', 'or', ')', '|', '&', '!'].includes(token))
      throw new Error('Expected a row tag or a parenthesized requirement.')
    const operator = tokens[index]
    if (['>=', '<=', '>', '<', '==', '=', '!='].includes(operator)) {
      index++
      if (!knownStats.has(token)) throw new Error('Unknown numeric stat in requirement: ' + token + '.')
      const threshold = tokens[index++]
      if (!threshold || !/^[+-]?\d{1,10}$/.test(threshold) || Math.abs(Number(threshold)) > 1e9)
        throw new Error('Numeric thresholds must be whole numbers from -1,000,000,000 through 1,000,000,000.')
      const target = Number(threshold)
      const start = startingValues.get(token) ?? 0
      const total = (a: PoolRow, b?: PoolRow) => start + (a.values.get(token) ?? 0) + (b?.values.get(token) ?? 0)
      if (operator === '>=') return (a, b) => total(a, b) >= target
      if (operator === '<=') return (a, b) => total(a, b) <= target
      if (operator === '>') return (a, b) => total(a, b) > target
      if (operator === '<') return (a, b) => total(a, b) < target
      if (operator === '!=') return (a, b) => total(a, b) !== target
      return (a, b) => total(a, b) === target
    }
    if (!knownTags.has(token)) throw new Error('Unknown requirement tag: ' + token + '.')
    return (a, b) => a.tags.has(token) || Boolean(b?.tags.has(token))
  }
  function and(): Predicate {
    let node = atom()
    while (tokens[index] === 'and') {
      index++
      const left = node, right = atom()
      node = (a, b) => left(a, b) && right(a, b)
    }
    return node
  }
  function or(): Predicate {
    let node = and()
    while (tokens[index] === 'or') {
      index++
      const left = node, right = and()
      node = (a, b) => left(a, b) || right(a, b)
    }
    return node
  }
  try {
    const root = or()
    return index === tokens.length ? root : 'Join tags or groups with AND or OR.'
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid Boolean requirement.'
  }
}

export type CraftOddsResult = { error: string } | {
  probability: Ratio
  attempts: 1 | 2
  totalWeight: bigint
  targetWeight: bigint
  eligible: number
  blocked: number
  closedSide: number
  requirement?: string
}

/**
 * Given an already-audited eligible pool, either draw once by weight,
 * or draw twice and remove the first draw's whole exclusive group.
 * It does not check that this model applies to an in-game action.
 */
export function evaluateUserWeightedOdds(raw: string, blocked: string, mode: CraftDrawMode,
  requirements: CraftPoolRequirements = {}): CraftOddsResult {
  if (mode !== 'one' && mode !== 'two-any' && mode !== 'two-both') return { error: 'Choose a supported draw mode.' }
  const pool = readPool(raw)
  if ('error' in pool) return pool
  if (blocked.length > 1000) return { error: 'Blocked groups must be 1,000 characters or less.' }
  const blockedGroups = new Set(blocked.split(',').map(normalized).filter(Boolean))
  const suppliedGroups = new Set(pool.rows.map(row => row.group))
  if ([...blockedGroups].some(group => !suppliedGroups.has(group))) return { error: 'A blocked group does not match any pool row. Check the group IDs.' }
  const slots = requirements.openSlots
  if (slots && (!Number.isInteger(slots.prefix) || !Number.isInteger(slots.suffix) ||
      slots.prefix < 0 || slots.suffix < 0 || slots.prefix > 6 || slots.suffix > 6)) {
    return { error: 'Enter both starting side capacities as whole numbers from 0 to 6.' }
  }
  if (slots && pool.rows.some(row => !row.side))
    return { error: 'Every pool row needs an explicit prefix or suffix when side capacities are entered.' }
  const expression = requirements.expression?.trim()
  const knownTags = new Set(pool.rows.flatMap(row => [...row.tags]))
  const starting = parseStatValues(requirements.startingValues ?? '')
  if (typeof starting === 'string') return { error: 'Starting values: ' + starting }
  const knownStats = new Set([...starting.keys(), ...pool.rows.flatMap(row => [...row.values.keys()])])
  const predicate = expression ? booleanRequirement(expression, knownTags, knownStats, starting) : undefined
  if (typeof predicate === 'string') return { error: predicate }
  const compatible = pool.rows.filter(row => !blockedGroups.has(row.group))
  const available = slots ? compatible.filter(row => slots[row.side!] > 0) : compatible
  const closedSide = compatible.length - available.length
  if (!available.length) return { error: closedSide ?
    'No outcome fits the declared open slots.' : 'All outcomes are blocked. Leave at least one eligible group.' }
  const groups = new Map<string, { weight: bigint; target: bigint }>()
  let totalWeight = 0n
  let targetWeight = 0n
  let eligible = 0
  for (const row of available) {
    const wanted = predicate ? predicate(row) : row.wanted
    const group = groups.get(row.group) ?? { weight: 0n, target: 0n }
    group.weight += row.weight
    group.target += wanted ? row.weight : 0n
    groups.set(row.group, group)
    totalWeight += row.weight
    targetWeight += wanted ? row.weight : 0n
    eligible++
  }
  if (!eligible) return { error: 'All outcomes are blocked. Leave at least one eligible group.' }
  const attempts = mode === 'one' ? 1 : 2
  if (attempts === 2 && groups.size < 2) return { error: 'Two draws require at least two eligible exclusive groups.' }
  const meta = { attempts, totalWeight, targetWeight, eligible, blocked: pool.rows.length - compatible.length,
    closedSide, requirement: expression } as const
  let probability = fraction(targetWeight, totalWeight)
  if (attempts === 2 && (predicate || slots)) {
    probability = { numerator: 0n, denominator: 1n }
    for (const first of available) {
      let secondWeight = 0n
      let secondSuccess = 0n
      for (const second of available) {
        if (first.group === second.group) continue
        if (slots && first.side === second.side && slots[first.side!] === 1) continue
        secondWeight += second.weight
        const hits = predicate ? predicate(first, second) :
          mode === 'two-both' ? first.wanted && second.wanted : first.wanted || second.wanted
        if (hits) secondSuccess += second.weight
      }
      if (!secondWeight) return { error: 'A legal first draw could leave no eligible second outcome. This model requires two legal draws on every branch.' }
      if (secondSuccess) probability = plus(probability,
        fraction(first.weight * secondSuccess, totalWeight * secondWeight))
    }
  } else if (attempts === 2) {
    if (mode === 'two-both') probability = { numerator: 0n, denominator: 1n }
    for (const group of groups.values()) {
      const firstWeight = mode === 'two-both' ? group.target : group.weight - group.target
      const continuedTarget = targetWeight - group.target
      if (firstWeight && continuedTarget) {
        probability = plus(probability,
          fraction(firstWeight * continuedTarget, totalWeight * (totalWeight - group.weight)))
      }
    }
  }
  return { ...meta, probability }
}

/** Finite UI decimal even when exact denominators exceed IEEE-754 range. */
export function displayWeightedPercent(probability: Ratio): string {
  const { numerator, denominator } = probability
  if (numerator === 0n) return '0%'
  if (numerator === denominator) return '100%'
  const scale = 100_000_000n
  const scaled = (numerator * 100n * scale + denominator / 2n) / denominator
  if (scaled === 0n) return '<0.00000001%'
  if (scaled >= 100n * scale) return '>99.99999999%'
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(Number(scaled) / Number(scale)) + '%'
}
/** Convert an exact result to the Simulator's decimal percentage input. Do not turn a near certainty into 100%. */
export function weightedPercentForSimulator({ numerator, denominator }: Ratio): string | undefined {
  if (denominator <= 0n || numerator < 0n || numerator > denominator) return undefined
  if (numerator === 0n) return '0'
  if (numerator === denominator) return '100'
  const scale = 10n ** 40n
  const scaled = (numerator * 100n * scale + denominator / 2n) / denominator
  const integral = String(scaled / scale)
  const fractional = String(scaled % scale).padStart(40, '0').replace(/0+$/, '')
  const value = Number(integral + (fractional ? '.' + fractional : ''))
  if (!Number.isFinite(value) || value / 100 <= 0 || value / 100 >= 1) return undefined
  return String(value)
}
