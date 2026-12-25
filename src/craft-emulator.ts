import essenceData from './craft-essence-data.json'
import { parseItem } from './items'
import type { CatalogEntry, CatalogPoolRow, CatalogResult } from './intelligence'

export type CraftEmulatorRarity = 'Normal' | 'Magic' | 'Rare'
type Side = 'prefix' | 'suffix'
export const craftAlchemyOmens = {
  prefix: 'Omen of Sinistral Alchemy',
  suffix: 'Omen of Dextral Alchemy',
} as const
export type CraftAlchemyOmen = keyof typeof craftAlchemyOmens
export const isCraftAlchemyOmen = (value: unknown): value is CraftAlchemyOmen => value === 'prefix' || value === 'suffix'
const ordinaryRules = {
  transmute: { name: 'Orb of Transmutation', from: 'Normal', to: 'Magic', perSide: 1 },
  augment: { name: 'Orb of Augmentation', from: 'Magic', to: 'Magic', perSide: 1 },
  regal: { name: 'Regal Orb', from: 'Magic', to: 'Rare', perSide: 3 },
  exalt: { name: 'Exalted Orb', from: 'Rare', to: 'Rare', perSide: 3 },
  annul: { name: 'Orb of Annulment' },
  essence: { name: 'Essence', from: 'Magic', to: 'Rare', perSide: 3 },
  essenceReplace: { name: 'Replacement Essence', from: 'Rare', to: 'Rare', perSide: 3 },
  fracture: { name: 'Fracturing Orb', from: 'Rare', to: 'Rare', perSide: 3 },
  chaos: { name: 'Chaos Orb', from: 'Rare', to: 'Rare', perSide: 3 },
  alchemy: { name: 'Orb of Alchemy', from: 'Normal', to: 'Rare', perSide: 3 },
} as const
function advanced<K extends 'transmute' | 'augment' | 'regal' | 'exalt' | 'chaos'>(key: K, tier: 'Greater' | 'Perfect', minimum: number) {
  return { ...ordinaryRules[key], name: tier + ' ' + ordinaryRules[key].name, minimum }
}
const advancedRules = {
  greaterTransmute: advanced('transmute', 'Greater', 44),
  perfectTransmute: advanced('transmute', 'Perfect', 70),
  greaterAugment: advanced('augment', 'Greater', 44),
  perfectAugment: advanced('augment', 'Perfect', 70),
  greaterRegal: advanced('regal', 'Greater', 35),
  perfectRegal: advanced('regal', 'Perfect', 50),
  greaterExalt: advanced('exalt', 'Greater', 35),
  perfectExalt: advanced('exalt', 'Perfect', 50),
  greaterChaos: advanced('chaos', 'Greater', 35),
  perfectChaos: advanced('chaos', 'Perfect', 50),
} as const
export const emulatorRules = { ...ordinaryRules, ...advancedRules }
export type CraftEmulatorOperation = keyof typeof emulatorRules
export type CraftChaosOperation = 'chaos' | 'greaterChaos' | 'perfectChaos'
export const isCraftChaosOperation = (op: unknown): op is CraftChaosOperation =>
  op === 'chaos' || op === 'greaterChaos' || op === 'perfectChaos'
export const emulatorOperations = Object.keys(emulatorRules) as CraftEmulatorOperation[]
export type CraftActionOmen = 'prefix' | 'suffix' | 'greater' | 'whittle'
export const craftActionOmens = {
  annul: { prefix: 'Omen of Sinistral Annulment', suffix: 'Omen of Dextral Annulment', greater: 'Omen of Greater Annulment' },
  regal: { prefix: 'Omen of Sinistral Coronation', suffix: 'Omen of Dextral Coronation' },
  exalt: { prefix: 'Omen of Sinistral Exaltation', suffix: 'Omen of Dextral Exaltation', greater: 'Omen of Greater Exaltation' },
  chaos: { prefix: 'Omen of Sinistral Erasure', suffix: 'Omen of Dextral Erasure', whittle: 'Omen of Whittling' },
  essenceReplace: { prefix: 'Omen of Sinistral Crystallisation', suffix: 'Omen of Dextral Crystallisation' },
} as const
export function craftActionOmenChoices(op: CraftEmulatorOperation) {
  if (!Object.hasOwn(craftActionOmens, op)) return []
  return Object.entries(craftActionOmens[op as keyof typeof craftActionOmens]) as Array<[CraftActionOmen, string]>
}
export function craftActionOmenName(op: CraftEmulatorOperation, omen: unknown) {
  return craftActionOmenChoices(op).find(([choice]) => choice === omen)?.[1]
}
export function craftOperationMinimum(op: CraftEmulatorOperation) {
  const rule = emulatorRules[op]
  return rule && 'minimum' in rule ? rule.minimum : undefined
}

// Ordinary PoE 2 item families observed in the installed catalog. The end
// anchor excludes alternate Runeforged, unique-only and league variants.
const naturalBases = new Map<string, RegExp>([
  ['Rings', /^Rings\/FourRing\d+$/],
  ['Amulets', /^Amulets\/FourAmulet\d+$/],
  ['Belts', /^Belts\/FourBelt\d+$/],
  ['Body Armours', /^Armours\/BodyArmours\/FourBody(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Boots', /^Armours\/Boots\/FourBoots(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Gloves', /^Armours\/Gloves\/FourGloves(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Helmets', /^Armours\/Helmets\/FourHelmet(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Bows', /^Weapons\/TwoHandWeapons\/Bows\/FourBow\d+$/],
  ['Crossbows', /^Weapons\/TwoHandWeapons\/Crossbows\/FourCrossbow\d+$/],
  ['Wands', /^Weapons\/OneHandWeapons\/Wands\/FourWand\d+$/],
  ['Sceptres', /^Weapons\/OneHandWeapons\/Sceptres\/FourSceptre\d+$/],
  ['Quivers', /^Quivers\/FourQuiver\d+$/],
  ['Staves', /^Weapons\/TwoHandWeapons\/Staves\/FourStaff\d+$/],
  ['One Hand Maces', /^Weapons\/OneHandWeapons\/OneHandMaces\/FourOneHandMace\d+$/],
  ['Two Hand Maces', /^Weapons\/TwoHandWeapons\/TwoHandMaces\/FourTwoHandMace\d+$/],
  ['Quarterstaves', /^Weapons\/TwoHandWeapons\/Staves\/FourQuarterstaff\d+$/],
  ['Spears', /^Weapons\/OneHandWeapons\/OneHandSpears\/FourSpear\d+$/],
  ['Talismans', /^Weapons\/TwoHandWeapons\/Talismans\/Talisman\d+$/],
  ['Foci', /^Armours\/Focii\/FourFocus\d+$/],
  ['Traps', /^Weapons\/TwoHandWeapons\/Traps\/FourTrap\d+$/],
  ['Daggers', /^Weapons\/OneHandWeapons\/Daggers\/FourDagger\d+$/],
  ['Bucklers', /^Armours\/Shields\/FourShieldDex\d+$/],
  ['Crest Shields', /^Armours\/Shields\/FourShieldStrInt\d+$/],
  ['Targes', /^Armours\/Shields\/FourShieldStrDex\d+$/],
  ['Tower Shields', /^Armours\/Shields\/FourShieldStr\d+$/],
  ['One Hand Swords', /^Weapons\/OneHandWeapons\/OneHandSwords\/FourOneHandSword\d+$/],
  ['Two Hand Swords', /^Weapons\/TwoHandWeapons\/TwoHandSwords\/FourTwoHandSword\d+$/],
])
export const emulatorBaseClasses = [...naturalBases.keys()]
export function isCraftEmulatorBase(base: CatalogEntry): boolean {
  const root = 'base:Metadata/Items/'
  return base.kind === 'base' && base.id.startsWith(root) &&
    Boolean(naturalBases.get(base.category)?.test(base.id.slice(root.length)))
}

export interface CraftEmulatorAffix {
  id: string; name: string; side: Side; groups: readonly string[]
  lines: readonly string[]; level: number
  /** Positive local catalog rate input; conflicting duplicate evidence is not sampled. */
  naturalWeight?: number
  observedLines?: readonly string[]
}
export interface CraftEmulatorStep {
  operation: CraftEmulatorOperation; affix: CraftEmulatorAffix
  /** Exactly one opposite delta for an atomic, manually chosen Chaos outcome. */
  removed?: CraftEmulatorAffix
  /** Three more explicitly chosen outcomes on one atomic Alchemy step. */
  additionalAffixes?: readonly CraftEmulatorAffix[]
  alchemyOmen?: CraftAlchemyOmen
  actionOmen?: CraftActionOmen
  secondRemoval?: CraftEmulatorAffix
  essenceId?: string
  essenceFractured?: boolean
}
export interface CraftEmulatorSession {
  base: CatalogEntry; level: number; catalogPatch: string | null
  pool: readonly CraftEmulatorAffix[]
  steps: readonly CraftEmulatorStep[]
  observed?: { rarity: 'Magic' | 'Rare'; raw: string; affixes: readonly CraftEmulatorAffix[] }
}

export function craftEmulatorBaseFromCopy(raw: string): { name: string; level: number } {
  if (!raw.trimStart().startsWith('Item Class:') || raw.length > 65536) throw new Error('Paste a complete copied item.')
  const item = parseItem(raw)
  if (!emulatorBaseClasses.some(kind => kind.toLowerCase() === item.itemClass.toLowerCase()) || item.rarity !== 'Normal' ||
    item.flags.length ||
    item.modifierGroups.some(row => row.kind !== 'implicit') || item.properties.Sockets || item.properties.Quality) {
    throw new Error('Start with an unmodified Normal item in a supported equipment class. Locked and modified items are not supported.')
  }
  const level = item.itemLevel
  if (!level || !Number.isSafeInteger(level) || level < 1 || level > 100) throw new Error('The copied item must include item level 1–100.')
  return { name: item.base || item.name, level }
}

export function craftObservedStartFromCopy(raw: string) {
  if (!raw.trimStart().startsWith('Item Class:') || raw.length > 65536) throw new Error('Paste a complete copied item.')
  const item = parseItem(raw)
  if ((item.rarity !== 'Magic' && item.rarity !== 'Rare') || !item.base ||
      !emulatorBaseClasses.some(kind=>kind.toLowerCase()===item.itemClass.toLowerCase()) ||
      item.flags.length || item.properties.Sockets || item.properties.Quality) {
    throw new Error('Use an ordinary Magic or Rare copy with a named base and no special flags, sockets or quality.')
  }
  const level = item.itemLevel
  if (!level || !Number.isSafeInteger(level) || level < 1 || level > 100) throw new Error('The copied item must include item level 1-100.')
  const groups=item.modifierGroups.filter(row=>row.kind!=='implicit')
  if (!groups.length || groups.length > 6 || groups.some(row=>row.kind!=='explicit' || !row.name ||
      !row.affix || !row.lines.length)) throw new Error('Use an advanced item copy with named ordinary prefix and suffix headers.')
  return { name:item.base, itemClass:item.itemClass, level, rarity:item.rarity as 'Magic'|'Rare', groups, raw }
}

export function useObservedCraftStart(session: CraftEmulatorSession, original: ReturnType<typeof craftObservedStartFromCopy>, inspected: CatalogResult): CraftEmulatorSession {
  if (session.steps.length || session.observed || !session.catalogPatch || inspected.patch!==session.catalogPatch ||
      inspected.base?.id!==session.base.id || session.base.name.toLowerCase()!==original.name.toLowerCase() ||
      session.base.category.toLowerCase()!==original.itemClass.toLowerCase() || session.level!==original.level ||
      inspected.modifiers.length!==original.groups.length) throw new Error('The item copy and the exact active catalog base do not match.')
  const affixes: CraftEmulatorAffix[]=[]
  for (const [index,group] of original.groups.entries()) {
    const hit=inspected.modifiers[index]
    const candidate=hit.candidates[0]
    if (hit.kind!=='explicit' || hit.state!=='matched' || hit.candidates.length!==1 ||
        candidate.essence_only || candidate.kind!==group.affix || candidate.name!==group.name ||
        (typeof group.tier === 'number' && hit.tier!==group.tier)) {
      throw new Error('At least one copied modifier did not match a single ordinary catalog affix.')
    }
    const id=JSON.stringify([candidate.kind,candidate.name,candidate.minimum_level,[...new Set(candidate.groups)].sort(),candidate.lines])
    const affix=availableSlots(session.pool,affixes,original.rarity==='Magic'?1:3).find(row=>row.id===id)
    if (!affix) throw new Error('A copied modifier is outside the supported catalog pool or conflicts with another modifier.')
    affixes.push({...affix,observedLines:[...group.lines]})
  }
  return {...session,observed:{rarity:original.rarity,raw:original.raw,affixes}}
}

export function createCraftEmulator(base: CatalogEntry, level: number, prefix: readonly CatalogPoolRow[], suffix: readonly CatalogPoolRow[], catalogPatch: string | null = null): CraftEmulatorSession {
  if (!isCraftEmulatorBase(base)) throw new Error('Choose an exact ordinary equipment base from the bundled catalog.')
  if (!Number.isSafeInteger(level) || level < 1 || level > 100) throw new Error('Choose item level 1–100.')
  const dropLevel = base.facts.map(line => /^Drop level\s+\D*(\d+)$/u.exec(line)?.[1]).find(Boolean)
  if (dropLevel && level < Number(dropLevel)) throw new Error('This item level is below the documented base drop level.')
  if (prefix.length >= 600 || suffix.length >= 600) throw new Error('This base has a truncated catalog pool and cannot be emulated safely.')
  const byId = new Map<string, CraftEmulatorAffix>()
  for (const [side, rows] of [['prefix', prefix], ['suffix', suffix]] as const) for (const row of rows) {
    if (!row.name.trim() || !(typeof row.weight === 'number' && Number.isFinite(row.weight) && row.weight > 0) ||
        !Number.isSafeInteger(row.level) || row.level < 1 || row.level > level ||
        !row.groups.length || row.groups.some(group => !group.trim()) ||
        !row.lines.length || row.lines.some(line => !line.trim())) continue
    const groups = [...new Set(row.groups)].sort()
    const id = JSON.stringify([side, row.name, row.level, groups, row.lines])
    const previous = byId.get(id)
    const naturalWeight = Number.isSafeInteger(row.weight) && (!previous || previous.naturalWeight === row.weight)
      ? row.weight : undefined
    byId.set(id, { id, name: row.name, side, groups, lines: [...row.lines], level: row.level, naturalWeight })
  }
  if (!byId.size) throw new Error('No standard, positively weighted catalog affix was confirmed for this base and level.')
  return { base: { id: base.id, name: base.name, category: base.category, kind: base.kind, facts: [...base.facts] }, level, catalogPatch, pool: [...byId.values()], steps: [] }
}

export function emulatorRarity(session: CraftEmulatorSession): CraftEmulatorRarity {
  for (let i = session.steps.length - 1; i >= 0; i--) {
    const { operation } = session.steps[i]
    if (operation !== 'annul') return emulatorRules[operation].to
  }
  return session.observed?.rarity ?? 'Normal'
}

export function currentCraftAffixes(session: CraftEmulatorSession): CraftEmulatorAffix[] {
  const active = new Map<string, CraftEmulatorAffix>(session.observed?.affixes.map(affix=>[affix.id,affix]))
  for (const step of session.steps) {
    if (step.operation === 'fracture') continue
    if (step.operation === 'annul') {
      active.delete(step.affix.id)
      if (step.secondRemoval) active.delete(step.secondRemoval.id)
    }
    else {
      if ((isCraftChaosOperation(step.operation) || step.operation === 'essenceReplace') && step.removed) active.delete(step.removed.id)
      // The pinned Alchemy tooltip explicitly discards the existing modifiers.
      if (step.operation === 'alchemy') active.clear()
      active.set(step.affix.id, step.affix)
      if (step.operation === 'alchemy' || (step.operation === 'exalt' && step.actionOmen === 'greater')) for (const affix of step.additionalAffixes ?? []) active.set(affix.id, affix)
    }
  }
  return [...active.values()]
}

export function fracturedCraftAffixId(session: CraftEmulatorSession): string | undefined {
  return session.steps.find(step => step.operation === 'fracture' || step.essenceFractured)?.affix.id
}

export function craftedCraftAffixId(session: CraftEmulatorSession) {
  let current: string | undefined
  for (const step of session.steps) {
    if (step.operation === 'alchemy' || (current && (step.removed?.id === current ||
      (step.operation === 'annul' && (step.affix.id === current || step.secondRemoval?.id === current))))) current = undefined
    if (step.operation === 'essenceReplace') current = step.affix.id
  }
  return current
}

export function eligibleCraftAffixes(session: CraftEmulatorSession, operation: CraftEmulatorOperation, omen?: CraftActionOmen): CraftEmulatorAffix[] {
  // Chaos requires a paired outcome rather than this single-selection path.
  if (session.steps.length >= 256 || isCraftChaosOperation(operation) || (operation === 'alchemy' || operation === 'essence' || operation === 'essenceReplace')) return []
  if (omen !== undefined && !craftActionOmenName(operation, omen)) return []
  const applied = currentCraftAffixes(session)
  const rarity = emulatorRarity(session)
  // Supported bases have only ordinary explicit affixes. The pinned
  // Fracturing Orb requires four fracturable mods and no existing fracture.
  const fractured = fracturedCraftAffixId(session)
  if (operation === 'fracture') {
    const natural = applied.filter(affix => affix.id !== craftedCraftAffixId(session))
    return rarity === 'Rare' && natural.length >= 4 && !fractured ? natural : []
  }
  // Never remove the final affix: changing zero-affix rarity is unverified.
  if (operation === 'annul') {
    const removals = applied.filter(affix => affix.id !== fractured)
    if (rarity === 'Normal' || applied.length <= (omen === 'greater' ? 2 : 1) ||
        (omen === 'greater' && removals.length < 2)) return []
    return removals.filter(affix => omen === undefined || omen === 'greater' || affix.side === omen)
  }
  const rule = emulatorRules[operation]
  if (!rule || rarity !== rule.from) return []
  const minimum = craftOperationMinimum(operation) ?? 1
  if (session.level < minimum) return []
  const choices = availableSlots(session.pool, applied, rule.perSide)
    .filter(affix => affix.level >= minimum && (omen === undefined || omen === 'greater' || affix.side === omen))
  return operation === 'exalt' && omen === 'greater'
    ? choices.filter(first => availableSlots(choices, [...applied, first], 3).some(second => second.id !== first.id)) : choices
}

export function eligibleGreaterExaltSeconds(session: CraftEmulatorSession, firstId: string) {
  const first = eligibleCraftAffixes(session,'exalt','greater').find(row => row.id === firstId)
  return first ? availableSlots(session.pool,[...currentCraftAffixes(session),first],3).filter(row=>row.id!==firstId) : []
}

function availableSlots(pool: readonly CraftEmulatorAffix[], applied: readonly CraftEmulatorAffix[], perSide: number) {
  const groups = new Set(applied.flatMap(affix => affix.groups))
  const count = (side: Side) => applied.filter(affix => affix.side === side).length
  const full = { prefix: count('prefix') >= perSide, suffix: count('suffix') >= perSide }
  return pool.filter(affix => !full[affix.side] && !affix.groups.some(group => groups.has(group)))
}

/** Show verified standard replacements only. Repeat-group odds/eligibility
 * are not established, so this preview intentionally does not offer them. */
export function eligibleChaosReplacements(session: CraftEmulatorSession, removeId: string, operation: CraftChaosOperation = 'chaos', omen?: CraftActionOmen): CraftEmulatorAffix[] {
  const minimum = craftOperationMinimum(operation) ?? 1
  if (!isCraftChaosOperation(operation) || session.steps.length >= 256 || emulatorRarity(session) !== 'Rare' || session.level < minimum) return []
  const active = currentCraftAffixes(session)
  const removed = active.find(affix => affix.id === removeId)
  const fractured = fracturedCraftAffixId(session)
  const removable = active.filter(affix => affix.id !== fractured)
  if (active.length < 2 || !removed || removeId === fractured ||
      (omen !== undefined && (!craftActionOmenName(operation, omen) ||
        (omen === 'whittle' ? removed.level !== Math.min(...removable.map(row => row.level)) : removed.side !== omen)))) return []
  const removedGroups = new Set(removed.groups)
  return availableSlots(session.pool, active.filter(affix => affix.id !== removeId), 3)
    .filter(affix => affix.level >= minimum && !affix.groups.some(group => removedGroups.has(group)))
}

export function eligibleChaosRemovals(session: CraftEmulatorSession, operation: CraftChaosOperation = 'chaos', omen?: CraftActionOmen): CraftEmulatorAffix[] {
  if (session.steps.length >= 256 || emulatorRarity(session) !== 'Rare') return []
  return currentCraftAffixes(session).filter(affix => eligibleChaosReplacements(session, affix.id, operation, omen).length > 0)
}

export function applyCraftChaos(session: CraftEmulatorSession, removeId: string, addId: string, operation: CraftChaosOperation = 'chaos', omen?: CraftActionOmen): CraftEmulatorSession {
  const removed = currentCraftAffixes(session).find(affix => affix.id === removeId)
  const affix = eligibleChaosReplacements(session, removeId, operation, omen).find(row => row.id === addId)
  if (!removed || !affix) throw new Error('Choose a current affix and a verified legal replacement.')
  return { ...session, steps: [...session.steps, { operation, affix, removed, ...(omen ? { actionOmen: omen } : {}) }] }
}

const ALCHEMY_COUNT = 4

function alchemyPool(session: CraftEmulatorSession, chosen: readonly CraftEmulatorAffix[], omen?: CraftAlchemyOmen) {
  const open = availableSlots(session.pool, chosen, 3)
  if (!omen) return open
  const opposite = omen === 'prefix' ? 'suffix' : 'prefix'
  return chosen.some(affix => affix.side === opposite) ? open.filter(affix => affix.side === omen) : open
}

function alchemyChoices(session: CraftEmulatorSession, ids: readonly string[], omen?: CraftAlchemyOmen): CraftEmulatorAffix[] | undefined {
  if (session.steps.length >= 256 || emulatorRarity(session) === 'Rare' || ids.length > ALCHEMY_COUNT ||
      (omen !== undefined && !isCraftAlchemyOmen(omen))) return undefined
  const chosen: CraftEmulatorAffix[] = []
  for (const id of ids) {
    const entry = alchemyPool(session, chosen, omen).find(row => row.id === id)
    if (!entry) return undefined
    chosen.push(entry)
  }
  return chosen
}

/** Four explicitly selected outcomes. The optional tooltip-backed Omen
 * fixes the side split for the supported ordinary three-slot Rare bases. */
export function eligibleAlchemyAffixes(session: CraftEmulatorSession, staged: readonly string[], omen?: CraftAlchemyOmen): CraftEmulatorAffix[] {
  if (staged.length >= ALCHEMY_COUNT) return []
  const chosen = alchemyChoices(session, staged, omen)
  return chosen ? alchemyPool(session, chosen, omen) : []
}

export function applyCraftAlchemy(session: CraftEmulatorSession, ids: readonly string[], omen?: CraftAlchemyOmen): CraftEmulatorSession {
  const chosen = ids.length === ALCHEMY_COUNT ? alchemyChoices(session, ids, omen) : undefined
  if (!chosen) throw new Error('Choose four legal, nonconflicting affixes for a Normal or Magic preview, respecting the selected Omen.')
  const [affix, ...additionalAffixes] = chosen
  return { ...session, steps: [...session.steps, { operation: 'alchemy', affix, additionalAffixes, ...(omen ? { alchemyOmen: omen } : {}) }] }
}

export function applyCraftEmulator(session: CraftEmulatorSession, operation: CraftEmulatorOperation, id: string, omen?: CraftActionOmen, secondId?: string): CraftEmulatorSession {
  const choices = eligibleCraftAffixes(session, operation, omen)
  const affix = choices.find(row => row.id === id)
  if (!affix) throw new Error('That currency or affix is not eligible for this preview.')
  const doubleAnnul = operation === 'annul' && omen === 'greater'
  const doubleExalt = operation === 'exalt' && omen === 'greater'
  const secondRemoval = doubleAnnul ? choices.find(row => row.id === secondId && row.id !== id) : undefined
  const secondAddition = doubleExalt ? eligibleGreaterExaltSeconds(session,id).find(row=>row.id===secondId) : undefined
  if (doubleAnnul && !secondRemoval) throw new Error('Choose two distinct, eligible modifiers to remove.')
  if (doubleExalt && !secondAddition) throw new Error('Choose two different, nonconflicting modifiers with available slots.')
  if (!doubleAnnul && !doubleExalt && secondId !== undefined) throw new Error('This action does not accept a second modifier.')
  return { ...session, steps: [...session.steps, { operation, affix, ...(omen ? { actionOmen: omen } : {}),
    ...(secondRemoval ? { secondRemoval } : {}), ...(secondAddition ? { additionalAffixes:[secondAddition] } : {}) }] }
}

const replacementCraftRows = [...essenceData.replacementRows, ...essenceData.alloyRows]

export function craftCurrencyEvidenceMatches(session: CraftEmulatorSession) { return essenceData.patch === session.catalogPatch }

export function craftEssenceName(id: unknown) {
  return (essenceData.rows.find(row => row.currencyId === id) ?? replacementCraftRows.find(row => row.currencyId === id))?.currencyName
}

/** Preview only when the pinned Essence row, class and exact ordinary base pool agree. */
export function eligibleCraftEssences(session: CraftEmulatorSession) {
  if (session.steps.length >= 256 || emulatorRarity(session) !== 'Magic' || essenceData.patch !== session.catalogPatch) return []
  const eligible = availableSlots(session.pool, currentCraftAffixes(session), 3)
  return essenceData.rows.filter(row => row.baseClass === session.base.category && row.affix.level <= session.level)
    .flatMap(row => {
      const groups = [...new Set(row.affix.groups)].sort()
      const id = JSON.stringify([row.affix.side,row.affix.name,row.affix.level,groups,row.affix.lines])
      const affix = eligible.find(candidate => candidate.id === id)
      return affix ? [{ currencyId: row.currencyId, currencyName: row.currencyName, affix }] : []
    })
}

export function applyCraftEssence(session: CraftEmulatorSession, currencyId: string): CraftEmulatorSession {
  const choice = eligibleCraftEssences(session).find(row => row.currencyId === currencyId)
  if (!choice) throw new Error('That Essence is not verified for this exact Magic base, item level and existing modifier groups.')
  return { ...session, steps: [...session.steps, { operation: 'essence', affix: choice.affix, essenceId: choice.currencyId }] }
}

export function isCraftEssenceReplacement(id: unknown) {
  return replacementCraftRows.some(row => row.currencyId === id)
}

/** Exact source-mapped guaranteed outcome, not sampled probabilities.
 * Do not infer conflicts/stacking where a previous crafted modifier remains. */
export function eligibleReplacementEssences(session: CraftEmulatorSession, removeId: string, omen?: CraftActionOmen) {
  if (session.steps.length >= 256 || emulatorRarity(session) !== 'Rare' || essenceData.patch !== session.catalogPatch) return []
  const active = currentCraftAffixes(session)
  const removed = active.find(row => row.id === removeId)
  const fracture = fracturedCraftAffixId(session)
  const hasCrafted = !!craftedCraftAffixId(session)
  if (active.length < 2 || !removed || removeId === fracture || hasCrafted ||
      (omen !== undefined && (!craftActionOmenName('essenceReplace', omen) || removed.side !== omen))) return []
  const retained = active.filter(row => row.id !== removeId)
  return replacementCraftRows.filter(row =>
    row.baseClass === session.base.category && row.affix.level <= session.level && !(row.fractured && fracture))
    .flatMap(row => {
      const groups = [...new Set(row.affix.groups)].sort()
      if (row.affix.side !== 'prefix' && row.affix.side !== 'suffix') return []
      const { name, side, lines, level } = row.affix
      const id = JSON.stringify([side,name,level,groups,lines])
      const affix: CraftEmulatorAffix = { id,name,side,groups,lines,level }
      return availableSlots([affix],retained,3).length
        ? [{currencyId:row.currencyId,currencyName:row.currencyName,affix,fractured:row.fractured}] : []
    })
}

export function eligibleEssenceRemovals(session: CraftEmulatorSession, omen?: CraftActionOmen) {
  return currentCraftAffixes(session).filter(row => eligibleReplacementEssences(session,row.id,omen).length)
}

export function applyReplacementEssence(session: CraftEmulatorSession, removeId: string, currencyId: string, omen?: CraftActionOmen): CraftEmulatorSession {
  const removed = currentCraftAffixes(session).find(row => row.id === removeId)
  const choice = eligibleReplacementEssences(session,removeId,omen).find(row => row.currencyId === currencyId)
  if (!choice || !removed) throw new Error('Choose an eligible removal and an exact replacement Essence or Alloy for this Rare item.')
  return { ...session, steps: [...session.steps, { operation:'essenceReplace', affix:choice.affix, removed,
    essenceId:choice.currencyId, ...(choice.fractured ? { essenceFractured:true } : {}), ...(omen ? { actionOmen:omen } : {}) }] }
}

export interface CraftCurrencyUse {
  operation: CraftEmulatorOperation; essenceId?: string; actionOmen?: CraftActionOmen; alchemyOmen?: CraftAlchemyOmen
}
export function craftCurrencyUseNames(step: CraftCurrencyUse): string[] {
  const currency=craftEssenceName(step.essenceId) ?? emulatorRules[step.operation].name
  const omen=step.alchemyOmen ? craftAlchemyOmens[step.alchemyOmen] : craftActionOmenName(step.operation,step.actionOmen)
  return omen ? [currency,omen] : [currency]
}
export function craftSessionMaterials(steps: readonly CraftCurrencyUse[]) {
  const counts=new Map<string,number>()
  for (const step of steps) for (const name of craftCurrencyUseNames(step)) counts.set(name,(counts.get(name) ?? 0)+1)
  return [...counts].map(([name,count])=>({name,count}))
}
export function lastCraftDelta(session: CraftEmulatorSession) {
  const step=session.steps.at(-1)
  if (!step) return
  const previous=undoCraftEmulator(session)
  const before=currentCraftAffixes(previous)
  const after=currentCraftAffixes(session)
  const beforeIds=new Set(before.map(row=>row.id))
  const afterIds=new Set(after.map(row=>row.id))
  return { currency:craftCurrencyUseNames(step), rarityBefore:emulatorRarity(previous), rarityAfter:emulatorRarity(session),
    removed:before.filter(row=>!afterIds.has(row.id)), added:after.filter(row=>!beforeIds.has(row.id)),
    locked:after.find(row=>row.id===fracturedCraftAffixId(session) && row.id!==fracturedCraftAffixId(previous)) }
}

export function undoCraftEmulator(session: CraftEmulatorSession): CraftEmulatorSession {
  return session.steps.length ? { ...session, steps: session.steps.slice(0, -1) } : session
}
export function resetCraftEmulator(session: CraftEmulatorSession): CraftEmulatorSession {
  return session.steps.length ? { ...session, steps: [] } : session
}
