import { emulatorRarity, type CraftEmulatorSession } from './craft-emulator'
import { e, icon } from './ui'

type ChanceMethod = 'plain' | 'protected' | 'ancients'
type ChanceBranch = 'upgrade' | 'no-upgrade'
type Outcome = {
  kind: 'unnamed-unique' | 'destroyed' | 'original-retained'
  heading: string
  detail: string
}
const preview: ReadonlyArray<readonly [ChanceMethod, ChanceBranch, string]> = [
  ['plain', 'upgrade', 'Orb of Chance: upgrade'],
  ['plain', 'no-upgrade', 'Orb of Chance: no upgrade'],
  ['protected', 'upgrade', 'With Omen of Chance: upgrade'],
  ['protected', 'no-upgrade', 'With Omen of Chance: no upgrade'],
  ['ancients', 'upgrade', 'With Omen of the Ancients: accepted upgrade'],
]
const draft = new WeakMap<CraftEmulatorSession, { key: string; result: Outcome }>()
const normal = (session: CraftEmulatorSession | undefined): session is CraftEmulatorSession =>
  Boolean(session && session.steps.length === 0 && emulatorRarity(session) === 'Normal')

/** Describe one chosen branch, conditional on in-game acceptance. Never simulate or modify the item. */
export function describeCraftChanceOutcome(session: CraftEmulatorSession | undefined, method: unknown, branch: unknown): Outcome | undefined {
  if (!normal(session) || !preview.some(row => row[0] === method && row[1] === branch)) return
  if (branch === 'upgrade') {
    return { kind: 'unnamed-unique', heading: 'Upgrade to an unnamed Unique',
      detail: method === 'ancients'
        ? 'If the game accepts this use with Omen of the Ancients, it upgrades to a random Unique of the same item class (' +
          session.base.category + '). This does not identify a particular base or Unique.'
        : 'In this chosen success branch, the Orb upgrades the item to Unique rarity. The resulting Unique is not verified.' }
  }
  if (method === 'protected') return { kind: 'original-retained', heading: 'Original Normal item retained',
    detail: 'In this chosen failure branch, Omen of Chance prevents destruction. Protection does not guarantee an upgrade.' }
  return { kind: 'destroyed', heading: 'Original item destroyed',
    detail: 'In this chosen failure branch, an unprotected Orb of Chance destroys the item.' }
}

export function submitCraftChancePreview(session: CraftEmulatorSession | undefined, form: FormData): void {
  if (!normal(session)) return
  const key = form.get('branch')
  if (typeof key !== 'string') return
  const parts = preview.find(([method, branch]) => method + ':' + branch === key)
  if (!parts) return
  const result = describeCraftChanceOutcome(session, parts[0], parts[1])
  if (result) draft.set(session, { key, result })
}

export function renderCraftChancePreview(session?: CraftEmulatorSession): string {
  if (!normal(session)) return ''
  const prior = draft.get(session)
  return '<details class="tool-divider" data-details-key="craft-chance-preview"><summary data-focus-key="craft-chance-summary">Orb of Chance outcome worksheet</summary>' +
    '<p class="fine mt">' + e(session.base.name) + ' · Normal · item level ' + session.level + '.</p>' +
    '<p class="fine">Compare one possible outcome. A Normal base does not prove the game accepts the use. The bundled catalog does not establish eligible Uniques or outcome odds. This worksheet does not apply currency or change your preview item.</p>' +
    '<form id="craft-chance-preview-form" class="actions controls"><label>Choose an outcome' +
    '<select name="branch" aria-label="Choose an outcome" required><option value="">Select a branch</option>' +
    preview.map(([method, branch, label]) => {
      const key = method + ':' + branch
      return '<option value="' + key + '"' + (key === prior?.key ? ' selected' : '') + '>' + e(label) + '</option>'
    }).join('') + '</select></label><button type="submit" class="button" data-focus-key="craft-chance-submit">' +
    icon('search', 16) + 'Explain outcome</button></form>' +
    (prior ? '<div class="callout" role="status"><strong>' + e(prior.result.heading) + '</strong><p>' +
      e(prior.result.detail) + '</p></div>' : '') + '</details>'
}
