import type { CatalogEntry } from './intelligence'
import type { CraftEmulatorSession } from './craft-emulator'
import { e } from './ui'

/*
 * Pinned ExileData 1.0.0.3.3: CurrencyAddEquipmentSocket says it adds one
 * Augment Socket to a Martial Weapon, wand, staff or Armour. Socket limit
 * comes from the exact ordinary base's catalog facts, never inferred from
 * handedness, name or an observed above-limit corrupted item.
 */
export const ARTIFICERS_ORB = "Artificer's Orb"
const ROOT = 'base:Metadata/Items/'
const PINNED_AUGMENT_PATCH = '1.0.0.3.3'
const allowed = new Map<string, RegExp>([
  ['Body Armours', /^Armours\/BodyArmours\/FourBody(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Boots', /^Armours\/Boots\/FourBoots(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Gloves', /^Armours\/Gloves\/FourGloves(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Helmets', /^Armours\/Helmets\/FourHelmet(?:Str|Dex|Int|StrDex|StrInt|DexInt)\d+$/],
  ['Foci', /^Armours\/Focii\/FourFocus\d+$/],
  ['Bucklers', /^Armours\/Shields\/FourShieldDex\d+$/],
  ['Crest Shields', /^Armours\/Shields\/FourShieldStrInt\d+$/],
  ['Targes', /^Armours\/Shields\/FourShieldStrDex\d+$/],
  ['Tower Shields', /^Armours\/Shields\/FourShieldStr\d+$/],
  ['One Hand Swords', /^Weapons\/OneHandWeapons\/OneHandSwords\/FourOneHandSword\d+$/],
  ['Two Hand Swords', /^Weapons\/TwoHandWeapons\/TwoHandSwords\/FourTwoHandSword\d+$/],
  ['One Hand Maces', /^Weapons\/OneHandWeapons\/OneHandMaces\/FourOneHandMace\d+$/],
  ['Two Hand Maces', /^Weapons\/TwoHandWeapons\/TwoHandMaces\/FourTwoHandMace\d+$/],
  ['Quarterstaves', /^Weapons\/TwoHandWeapons\/Staves\/FourQuarterstaff\d+$/],
  ['Spears', /^Weapons\/OneHandWeapons\/OneHandSpears\/FourSpear\d+$/],
  ['Talismans', /^Weapons\/TwoHandWeapons\/Talismans\/Talisman\d+$/],
  ['Daggers', /^Weapons\/OneHandWeapons\/Daggers\/FourDagger\d+$/],
  ['Claws', /^Weapons\/OneHandWeapons\/Claws\/FourClaw\d+$/],
  ['Bows', /^Weapons\/TwoHandWeapons\/Bows\/FourBow\d+$/],
  ['Crossbows', /^Weapons\/TwoHandWeapons\/Crossbows\/FourCrossbow\d+$/],
  ['Traps', /^Weapons\/TwoHandWeapons\/Traps\/FourTrap\d+$/],
  ['Wands', /^Weapons\/OneHandWeapons\/Wands\/FourWand\d+$/],
  ['Staves', /^Weapons\/TwoHandWeapons\/Staves\/FourStaff\d+$/],
])

export interface ArtificersOrbPreview {
  currency: typeof ARTIFICERS_ORB
  before: number
  after: number
  limit: number
}

export function craftAugmentSocketLimit(base: CatalogEntry): number | undefined {
  if (base.kind !== 'base' || !base.id.startsWith(ROOT) ||
      !allowed.get(base.category)?.test(base.id.slice(ROOT.length))) return undefined
  const evidence = base.facts.filter(fact => /^Socket limit\b/i.test(fact))
  if (evidence.length !== 1) return undefined
  const match = /^Socket limit \u00b7 ([12])$/.exec(evidence[0])
  return match ? Number(match[1]) : undefined
}

/** Only a one-step preview on an ordinary, modifiable base. No item or catalog object is mutated. */
export function previewArtificersOrb(base: CatalogEntry, current: number, locked = false): ArtificersOrbPreview | undefined {
  if (locked || !Number.isSafeInteger(current) || current < 0) return undefined
  const limit = craftAugmentSocketLimit(base)
  if (limit === undefined || current >= limit) return undefined
  return { currency: ARTIFICERS_ORB, before: current, after: current + 1, limit }
}


interface Worksheet { input: string; result?: ArtificersOrbPreview; problem?: string }
const socketWorksheet = new WeakMap<CraftEmulatorSession, Worksheet>()

function verifiedSessionBase(session: CraftEmulatorSession | undefined): CatalogEntry | undefined {
  if (session?.catalogPatch !== PINNED_AUGMENT_PATCH) return undefined
  const base: Partial<CatalogEntry> | undefined = session.base
  if (base?.kind !== 'base' || !base.id || !base.name || !base.category || !Array.isArray(base.facts)) return undefined
  return { id: base.id, kind: base.kind, name: base.name, category: base.category, facts: base.facts }
}

export function submitCraftSocketPreview(session: CraftEmulatorSession | undefined, form: FormData): void {
  const base = verifiedSessionBase(session)
  if (!session || !base) return
  const limit = craftAugmentSocketLimit(base)
  if (limit === undefined) return
  const value = form.get('currentSockets')
  const input = typeof value === 'string' ? value.trim().slice(0, 24) : ''
  if (!/^[0-9]$/.test(input)) {
    socketWorksheet.set(session, { input, problem: 'Enter the current whole number of augment sockets, including occupied sockets.' })
    return
  }
  const current = Number(input)
  const result = previewArtificersOrb(base, current)
  if (result) socketWorksheet.set(session, { input, result })
  else socketWorksheet.set(session, { input, problem: current === limit ?
    'This item is already at the ordinary socket limit. No socket can be added in this preview.' :
    'The entered count exceeds the ordinary base limit. This preview does not model nonordinary sockets.' })
}

export function renderCraftSocketPreview(session?: CraftEmulatorSession): string {
  const base = verifiedSessionBase(session)
  if (!base || !session) return ''
  const limit = craftAugmentSocketLimit(base)
  if (limit === undefined) return ''
  const sheet = socketWorksheet.get(session)
  return '<details class="secondary-disclosure" data-details-key="craft-socket-preview"' +
    (sheet ? ' open' : '') + '><summary>Artificer’s Orb socket preview</summary>' +
    '<section aria-labelledby="craft-socket-preview-title"><h3 id="craft-socket-preview-title">Add one augment socket</h3>' +
    '<p class="fine">' + e(base.name) + ' has an ordinary catalog limit of ' + limit + '. Enter the current number of sockets, including occupied ones. ' +
    'This only previews the next socket, not socketed augments, special caps, quality or game changes.</p>' +
    '<form id="craft-socket-preview-form" class="actions controls"><label for="craft-current-sockets">Current augment sockets</label>' +
    '<input id="craft-current-sockets" name="currentSockets" type="number" inputmode="numeric" min="0" max="9" step="1" required value="' +
    e(sheet?.input ?? '') + '"><button class="button" type="submit">Preview next socket</button></form>' +
    '<div aria-live="polite">' + (sheet?.result ? '<p class="callout">Last preview: <strong>' + sheet.result.before + ' to ' +
      sheet.result.after + '</strong> augment sockets (ordinary limit ' + sheet.result.limit + '). No item was changed.</p>' :
      sheet?.problem ? '<p class="callout">' + e(sheet.problem) + '</p>' : '') + '</div></section></details>'
}
