import { native } from './native'
import { e, icon } from './ui'
import { acceptCraftSequence, renderCraftSequence, submitCraftSequence } from './craft-sequence-view'
import {
  applyCraftEssence, craftCurrencyEvidenceMatches, eligibleCraftEssences, craftEssenceName, applyReplacementEssence, eligibleReplacementEssences, eligibleEssenceRemovals, craftActionOmenChoices, craftActionOmenName, type CraftActionOmen, craftAlchemyOmens, craftOperationMinimum, isCraftAlchemyOmen, isCraftChaosOperation, type CraftAlchemyOmen,
  applyCraftAlchemy, applyCraftChaos, applyCraftEmulator, createCraftEmulator, craftEmulatorBaseFromCopy, craftObservedStartFromCopy, useObservedCraftStart, currentCraftAffixes, eligibleAlchemyAffixes, eligibleChaosRemovals, eligibleChaosReplacements, eligibleCraftAffixes, eligibleGreaterExaltSeconds, fracturedCraftAffixId,
  craftSessionMaterials, lastCraftDelta, emulatorBaseClasses, emulatorOperations, emulatorRarity, emulatorRules, isCraftEmulatorBase, resetCraftEmulator, undoCraftEmulator,
  type CraftEmulatorOperation, type CraftEmulatorSession,
} from './craft-emulator'

let session: CraftEmulatorSession | undefined
let selection: CraftEmulatorOperation | undefined
let chaosRemoval: string | undefined
let essenceRemoval: string | undefined
let greaterExaltFirst: string | undefined
let alchemyPicks: string[] = []
let alchemyOmen: CraftAlchemyOmen | undefined
let actionOmen: CraftActionOmen | undefined
let sequenceOpen = false

export function currentCraftEmulatorPreview(): CraftEmulatorSession | undefined { return session }
let busy = false
let status = ''
let error = ''
let inputName = ''
let inputLevel = '35'
let loadEpoch = 0
let affixFilter = ''
let affixSideFilter: 'all' | 'prefix' | 'suffix' = 'all'
let baseSuggestions: string[] = []
let baseSearchTimer: number | undefined
let baseSearchEpoch = 0
let baseLookup: { query: string; rows: ReturnType<typeof native.catalogSearch> } | undefined

function clearBaseSuggestions() {
  ++baseSearchEpoch
  if (baseSearchTimer !== undefined) window.clearTimeout(baseSearchTimer)
  baseSearchTimer = undefined
  baseSuggestions = []
  document.getElementById('craft-emulator-base-suggestions')?.replaceChildren()
}

export function openCraftEmulatorBase(name: string, level: number, redraw: () => void) {
  inputName = name
  inputLevel = String(level)
  baseSuggestions = []
  return start(name, level, redraw)
}

export function setCraftEmulatorAffixFilter(query: string, host: ParentNode) {
  affixFilter = query
  const select = host.querySelector<HTMLSelectElement>('#craft-emulator-affix')
  if (!select) return
  const prev = select.value
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  select.querySelectorAll('option').forEach(opt => {
    if (!opt.value) return
    const side = opt.dataset.side ?? ''
    const sideOk = affixSideFilter === 'all' || side === affixSideFilter
    const text = opt.textContent?.toLowerCase() ?? ''
    const queryOk = tokens.every(token => text.includes(token))
    opt.hidden = !(sideOk && queryOk)
  })
  select.querySelectorAll('optgroup').forEach(group => {
    const visible = [...group.querySelectorAll('option')].some(opt => !opt.hidden)
    group.hidden = !visible
  })
  if (prev && select.querySelector<HTMLOptionElement>(`option[value="${CSS.escape(prev)}"]`)?.hidden) {
    select.value = ''
  }
}

export function syncCraftEmulatorSecondRemoval(firstSelect: HTMLSelectElement) {
  const form = firstSelect.form
  const second = form?.querySelector<HTMLSelectElement>('select[name="second"]')
  if (!second) return
  const chosen = firstSelect.value
  second.querySelectorAll('option').forEach(opt => {
    if (!opt.value) return
    opt.hidden = Boolean(chosen && opt.value === chosen)
  })
  if (chosen && second.value === chosen) second.value = ''
}

export function updateCraftEmulatorBaseQuery(query: string) {
  inputName = query
  clearBaseSuggestions()
  baseLookup = undefined
  const trimmed = query.trim()
  if (trimmed.length < 2) return
  const epoch = baseSearchEpoch
  baseSearchTimer = window.setTimeout(() => {
    baseSearchTimer = undefined
    baseLookup = { query: trimmed, rows: native.catalogSearch(trimmed) }
    void baseLookup.rows.then(rows => {
      if (epoch !== baseSearchEpoch) return
      const next = rows
        .filter(row => row.kind === 'base' && isCraftEmulatorBase(row))
        .map(row => row.name)
        .slice(0, 6)
      const list = document.getElementById('craft-emulator-base-suggestions')
      baseSuggestions = next
      if (list) {
        list.innerHTML = next.map(name =>
          '<button type="button" class="chip" data-action="craft-emulator-pick-base:' + e(encodeURIComponent(name)) + '">' + e(name) + '</button>'
        ).join('')
      }
    }).catch(() => {
      if (epoch === baseSearchEpoch) baseLookup = undefined
    })
  }, 160)
}

async function loadBase(name: string, level: number): Promise<CraftEmulatorSession> {
  if (!name.trim() || name.length > 160) throw new Error('Enter the exact catalog base name.')
  if (!Number.isSafeInteger(level) || level < 1 || level > 100) throw new Error('Choose item level 1–100.')
  const lookup = baseLookup
  baseLookup = undefined
  const rows = await (lookup?.query === name ? lookup.rows : native.catalogSearch(name))
  const matches = rows.filter(row => row.kind === 'base' &&
    row.name.toLowerCase() === name.toLowerCase())
  if (matches.length !== 1 || !isCraftEmulatorBase(matches[0])) {
    throw new Error('No unambiguous ordinary equipment base with that name was found in the local catalog.')
  }
  const base = matches[0]
  const [prefix,suffix,info] = await Promise.all([
    native.catalogPool(base.id, level, 'prefix'),
    native.catalogPool(base.id, level, 'suffix'),
    native.catalogInfo().catch(() => null),
  ])
  return createCraftEmulator(base, level, prefix, suffix, info?.patch ?? null)
}

async function start(name: string, level: number, redraw = () => {}, observed?: ReturnType<typeof craftObservedStartFromCopy>) {
  const epoch = ++loadEpoch
  clearBaseSuggestions()
  busy = true
  status = ''
  error = ''
  redraw()
  try {
    const base = await loadBase(name.trim(), level)
    const next = observed ? useObservedCraftStart(base, observed, await native.catalogInspect({
      base: observed.name, level: observed.level, rarity: observed.rarity, standard_equipment: true, modifiers: observed.groups,
    })) : base
    if (epoch !== loadEpoch) return false
    session = next
    inputName = next.base.name
    affixFilter = ''
    affixSideFilter = 'all'
    inputLevel = String(next.level)
    selection = undefined
    actionOmen = undefined
    essenceRemoval = undefined
    chaosRemoval = undefined
    greaterExaltFirst = undefined
    alchemyPicks = []
    alchemyOmen = undefined
    error = ''
    status = observed ? 'Loaded the verified copied item. Its original text is unchanged.' : 'Ready to preview ' + next.base.name + '.'
    return true
  } catch (err) {
    if (epoch === loadEpoch) error = err instanceof Error ? err.message : String(err)
    return false
  } finally {
    if (epoch === loadEpoch) {
      busy = false
      redraw()
    }
  }
}

/** Inventory hand-off is explicit and never imports an unverified affix. */
export async function loadCraftEmulatorItem(raw: string, redraw?: () => void) {
  try {
    if (/^Rarity:\s*(?:Magic|Rare)\s*$/m.test(raw)) {
      const observed = craftObservedStartFromCopy(raw)
      return await start(observed.name,observed.level,redraw,observed)
    }
    const { name, level } = craftEmulatorBaseFromCopy(raw)
    return await start(name, level, redraw)
  } catch (err) {
    status = ''
    error = err instanceof Error ? err.message : String(err)
    redraw?.()
    return false
  }
}

export async function submitCraftEmulator(form: HTMLFormElement, redraw: () => void, runTrials = false) {
  const fields = new FormData(form)
  if (form.id === 'craft-emulator-base-form') {
    inputName = String(fields.get('name') ?? '')
    inputLevel = String(fields.get('level') ?? '')
    if (!busy) await start(inputName, Number(inputLevel), redraw)
    return true
  }
  if (form.id === 'craft-emulator-sequence-form') {
    if (session && !busy) {
      submitCraftSequence(form, session, runTrials)
      redraw()
    }
    return true
  }
  if (form.id !== 'craft-emulator-affix-form') return false
  if (!session || !selection || busy) return true
  try {
    const selected = String(fields.get('chosen') ?? '')
    if (selection === 'essence') {
      const replace = emulatorRarity(session) === 'Rare'
      if (replace && !essenceRemoval) {
        if (!eligibleEssenceRemovals(session, actionOmen).some(row => row.id === selected)) throw new Error('Choose a valid removal.')
        essenceRemoval = selected
        status = 'Choose a replacement Essence or Alloy. Nothing has been removed yet.'
        error = ''
        redraw()
        document.getElementById('craft-emulator-affix')?.focus()
        return true
      }
      session = replace ? applyReplacementEssence(session, essenceRemoval!, selected, actionOmen) : applyCraftEssence(session, selected)
      status = replace ? 'Essence replacement applied as one preview step.' : 'Essence preview applied. The existing modifiers were retained.'
      essenceRemoval = undefined
      selection = undefined
      error = ''
      redraw()
      document.getElementById('craft-emulator-current')?.focus({ preventScroll: true })
      return true
    }
    if (selection === 'alchemy') {
      if (!eligibleAlchemyAffixes(session, alchemyPicks, alchemyOmen).some(row => row.id === selected)) {
        throw new Error('Choose a legal affix with no conflicting group.')
      }
      const picks = [...alchemyPicks, selected]
      if (picks.length < 4) {
        alchemyPicks = picks
        status = picks.length + ' of 4 chosen. Your preview is unchanged.'
        error = ''
        redraw()
        document.getElementById('craft-emulator-affix')?.focus()
        return true
      }
      session = applyCraftAlchemy(session, picks, alchemyOmen)
      status = 'Alchemy preview applied. Four modifiers replaced the previous explicit modifiers in one step.'
      error = ''
      selection = undefined
      alchemyPicks = []
      redraw()
      document.getElementById('craft-emulator-current')?.focus({ preventScroll: true })
      return true
    }
    if (isCraftChaosOperation(selection) && !chaosRemoval) {
      if (!eligibleChaosRemovals(session, selection, actionOmen).some(row => row.id === selected)) {
        throw new Error('Choose a current affix with a verified legal replacement.')
      }
      chaosRemoval = selected
      status = 'Choose the replacement. Nothing has been removed yet.'
      error = ''
      redraw()
      document.getElementById('craft-emulator-affix')?.focus()
      return true
    }
    const greaterExalt = selection === 'exalt' && actionOmen === 'greater'
    if (greaterExalt && !greaterExaltFirst) {
      if (!eligibleGreaterExaltSeconds(session,selected).length) throw new Error('Choose a first modifier with a compatible second one.')
      greaterExaltFirst = selected
      error = ''
      status = 'Choose the second modifier. Nothing has been added yet.'
      redraw()
      document.getElementById('craft-emulator-affix')?.focus()
      return true
    }
    session = isCraftChaosOperation(selection) ? applyCraftChaos(session, chaosRemoval!, selected, selection, actionOmen)
      : applyCraftEmulator(session, selection, greaterExalt ? greaterExaltFirst! : selected, actionOmen,
        greaterExalt ? selected : actionOmen === 'greater' ? String(fields.get('second') ?? '') : undefined)
    greaterExaltFirst = undefined
    const committed = session.steps.at(-1)!
    status = isCraftChaosOperation(selection) ? 'Preview replaced ' + committed.removed?.name + ' with ' + committed.affix.name + '.'
      : (selection === 'annul' ? 'Preview removed: ' : selection === 'fracture' ? 'Preview locked: ' : 'Preview added: ') + committed.affix.name + (committed.secondRemoval ? ' and ' + committed.secondRemoval.name : committed.additionalAffixes?.length ? ' and ' + committed.additionalAffixes[0].name : '') + '.'
    error = ''
    selection = undefined
    chaosRemoval = undefined
    alchemyPicks = []
  } catch (err) {
    error = err instanceof Error ? err.message : String(err)
  }
  redraw()
  return true
}

export function dispatchCraftEmulator(action: string, redraw: () => void) {
  if (!action.startsWith('craft-emulator-')) return false
  if (action.startsWith('craft-emulator-pick-base:')) {
    const picked = decodeURIComponent(action.slice('craft-emulator-pick-base:'.length))
    clearBaseSuggestions()
    inputName = picked
    const input = document.getElementById('craft-emulator-base') as HTMLInputElement | null
    if (input) input.value = picked
    return true
  }
  if (!session || busy) return true
  if (action.startsWith('craft-emulator-affix-side:')) {
    const side = action.slice('craft-emulator-affix-side:'.length)
    if (side === 'all' || side === 'prefix' || side === 'suffix') {
      affixSideFilter = side
      redraw()
    }
    return true
  }
  if (action === 'craft-emulator-sequence-open') {
    sequenceOpen = !sequenceOpen
    redraw()
    return true
  }
  if (action === 'craft-emulator-use-sequence') {
    const next = acceptCraftSequence(session)
    if (next) {
      session = next
      selection = undefined
      actionOmen = undefined
      essenceRemoval = undefined
      chaosRemoval = undefined
      greaterExaltFirst = undefined
      alchemyPicks = []
      alchemyOmen = undefined
      sequenceOpen = false
      status = 'Sequence applied to the local preview. Undo removes one step at a time.'
      error = ''
      redraw()
      document.getElementById('craft-emulator-current')?.focus({ preventScroll: true })
    }
    return true
  }
  if (action === 'craft-emulator-undo' || action === 'craft-emulator-reset') {
    session = action.endsWith('undo') ? undoCraftEmulator(session) : resetCraftEmulator(session)
    actionOmen = undefined
    essenceRemoval = undefined
    chaosRemoval = undefined
    greaterExaltFirst = undefined
    alchemyPicks = []
    alchemyOmen = undefined
    status = action.endsWith('undo') ? 'Undid the last preview step.' : session.observed ? 'Restored the original copied item preview.' : 'Restored the starting base.'
    error = ''
    selection = undefined
    redraw()
    return true
  }
  if (action === 'craft-emulator-chaos-back') {
    chaosRemoval = undefined
    alchemyPicks = []
    status = ''
    error = ''
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  if (action === 'craft-emulator-exalt-back' && selection === 'exalt') {
    greaterExaltFirst = undefined
    status = 'Choose the first modifier. Your preview is unchanged.'
    error = ''
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  if (action === 'craft-emulator-essence-back' && selection === 'essence') {
    essenceRemoval = undefined
    error = ''
    status = 'Choose a removal. Your preview is unchanged.'
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  if (action.startsWith('craft-emulator-action-omen:') && selection) {
    const requested = action.slice('craft-emulator-action-omen:'.length)
    const operation = selection === 'essence' && emulatorRarity(session) === 'Rare' ? 'essenceReplace' : selection
    if (requested !== 'none' && !craftActionOmenName(operation, requested)) return true
    actionOmen = requested === 'none' ? undefined : requested as CraftActionOmen
    chaosRemoval = undefined
    essenceRemoval = undefined
    greaterExaltFirst = undefined
    status = 'Omen selection updated. Your preview is unchanged.'
    error = ''
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  if (action.startsWith('craft-emulator-alchemy-omen:') && selection === 'alchemy') {
    const side = action.slice('craft-emulator-alchemy-omen:'.length)
    if (side !== 'none' && !isCraftAlchemyOmen(side)) return true
    alchemyOmen = isCraftAlchemyOmen(side) ? side : undefined
    alchemyPicks = []
    status = 'Alchemy choices reset. The current item preview is unchanged.'
    error = ''
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  if (action === 'craft-emulator-alchemy-back') {
    alchemyPicks = alchemyPicks.slice(0, -1)
    status = alchemyPicks.length + ' of 4 chosen. Your preview is unchanged.'
    error = ''
    redraw()
    document.getElementById('craft-emulator-affix')?.focus()
    return true
  }
  const operation = action.slice('craft-emulator-select:'.length) as CraftEmulatorOperation
  if (action.startsWith('craft-emulator-select:') && emulatorOperations.includes(operation) &&
      (operation === 'essence' ? (eligibleCraftEssences(session).length + eligibleEssenceRemovals(session).length) > 0
        : operation === 'alchemy' ? eligibleAlchemyAffixes(session, []).length >= 4
        : (isCraftChaosOperation(operation) ? eligibleChaosRemovals(session, operation) : eligibleCraftAffixes(session, operation)).length > 0)) {
    selection = selection === operation ? undefined : operation
    affixFilter = ''
    affixSideFilter = 'all'
    chaosRemoval = undefined
    alchemyPicks = []
    essenceRemoval = undefined
    greaterExaltFirst = undefined
    alchemyOmen = undefined
    actionOmen = undefined
    status = ''
    error = ''
    redraw()
    if (selection) document.getElementById('craft-emulator-affix')?.focus()
  }
  return true
}

export function renderCraftEmulator() {
  const locked = busy ? ' disabled' : ''
  const rarity = session ? emulatorRarity(session) : undefined
  const doubleExalt = selection === 'exalt' && actionOmen === 'greater'
  const choices = selection && session ? doubleExalt && greaterExaltFirst ? eligibleGreaterExaltSeconds(session,greaterExaltFirst) : isCraftChaosOperation(selection)
    ? (chaosRemoval ? eligibleChaosReplacements(session, chaosRemoval, selection, actionOmen) : eligibleChaosRemovals(session, selection, actionOmen))
    : selection === 'alchemy' ? eligibleAlchemyAffixes(session, alchemyPicks, alchemyOmen) : eligibleCraftAffixes(session, selection, actionOmen) : []
  const activeAffixes = session ? currentCraftAffixes(session) : []
  const delta = session ? lastCraftDelta(session) : undefined
  const fracturedId = session ? fracturedCraftAffixId(session) : undefined
  const isRemoval = selection === 'annul'
  const isFracture = selection === 'fracture'
  const rare = rarity === 'Rare'
  const supportedOmens = selection ? craftActionOmenChoices(selection === 'essence' && rare ? 'essenceReplace' : selection) : []
  const isChaos = isCraftChaosOperation(selection)
  const isAlchemy = selection === 'alchemy'
  const essenceChoices = session ? (rare && essenceRemoval ? eligibleReplacementEssences(session, essenceRemoval, actionOmen) : eligibleCraftEssences(session)) : []
  const essenceBaseRemovals = session && rare ? eligibleEssenceRemovals(session) : []
  const essenceRemovals = session && rare ? eligibleEssenceRemovals(session, selection === 'essence' ? actionOmen : undefined) : []
  const isEssence = selection === 'essence'
  const operationButtons = (advanced: boolean) => session ? emulatorOperations.filter(op => op !== 'essenceReplace' && (craftOperationMinimum(op) !== undefined) === advanced).map(op => {
    const canUse = op === 'essence' ? (eligibleCraftEssences(session!).length + essenceBaseRemovals.length) > 0 : op === 'alchemy' ? eligibleAlchemyAffixes(session!, []).length >= 4
      : (isCraftChaosOperation(op) ? eligibleChaosRemovals(session!, op) : eligibleCraftAffixes(session!, op)).length > 0
    const rule = emulatorRules[op]
    const note = op === 'essence' ? (craftCurrencyEvidenceMatches(session!) ? 'Verified Essences and Alloys for this exact base' : 'Essence and Alloy rules are unavailable for this catalog patch') : op === 'alchemy' ? (canUse ? 'Choose four possible catalog affixes' : 'Requires a Normal or Magic preview with eligible affixes')
      : isCraftChaosOperation(op) ? (canUse ? 'Choose an atomic removal and replacement'
      : 'Requires a Rare preview with at least two affixes and a verified replacement')
      : op === 'fracture' ? (canUse ? 'Choose one existing explicit modifier to lock in the preview' :
      'Requires at least four ordinary affixes on an unfractured Rare preview')
      : op === 'annul' ? (canUse ? 'Choose a possible removal, not a random roll' :
      'Requires a Magic or Rare item with at least two preview affixes') :
      canUse ? 'Choose a catalog affix to preview' : 'Requires a ' + emulatorRules[op].from.toLowerCase() + ' item with an available slot'
    const minimum = craftOperationMinimum(op)
    const tierNote = minimum === undefined ? '' : 'Minimum added modifier level: ' + minimum + '. '
    return '<button type="button" class="button" data-action="craft-emulator-select:' + op +
      '" data-focus-key="craft-emulator-select-' + op + '" aria-pressed="' + (selection === op) +
      '" title="' + e(tierNote + note) + '"' + (canUse && !busy ? '' : ' disabled') + '>' + e(rule.name) + '</button>'
  }).join('') : ''
  return '<section class="panel craft-emulator" aria-labelledby="craft-emulator-heading">' +
    '<h2 id="craft-emulator-heading">Craft Emulator</h2><p>Try standard currency on an unmodified Normal equipment base. Choose a possible preview outcome; this does not roll an item, predict odds, or change anything in game.</p>' +
    '<details><summary>Supported equipment classes</summary><p>' + e(emulatorBaseClasses.join(', ')) + '. Only ordinary, unambiguous local catalog bases are supported.</p></details>' +
    '<form id="craft-emulator-base-form" class="actions controls"><label>Exact base name <input name="name" id="craft-emulator-base" required maxlength="160" placeholder="Sapphire Ring" value="' + e(inputName) + '"' + locked + '></label>' +
    '<label>Item level <input name="level" type="number" required min="1" max="100" value="' + e(inputLevel) + '"' + locked + '></label>' +
    '<button type="submit" class="button' + (session ? '' : ' primary') + '"' + locked + '>' + e(busy ? 'Checking local catalog…' : session ? 'Load another base' : 'Load base') + '</button></form>' +
    '<div id="craft-emulator-base-suggestions" class="quick-chips" role="group" aria-label="Base suggestions">' +
    baseSuggestions.map(name => '<button type="button" class="chip" data-action="craft-emulator-pick-base:' + e(encodeURIComponent(name)) + '">' + e(name) + '</button>').join('') + '</div>' +
    '<p class="fine" role="status">' + e(status) + '</p>' + (error ? '<p class="callout error" role="alert">' + e(error) + '</p>' : '') +
    (session ? '<h3 id="craft-emulator-current" tabindex="-1">' + e(rarity) + ' ' + e(session.base.name) + ' <small>· Item level ' + session.level + '</small></h3>' +
      '<div class="actions controls" role="group" aria-label="Preview currency">' + operationButtons(false) + '</div>' +
      '<details data-details-key="craft-advanced-orbs"' + (selection && craftOperationMinimum(selection) !== undefined ? ' open' : '') +
      '><summary>Greater and Perfect Orbs</summary><p class="fine">Each tier has a minimum level for the modifier it adds. The list shows eligible outcomes only, not their roll odds.</p>' +
      '<div class="actions controls" role="group" aria-label="Greater and Perfect currency">' + operationButtons(true) + '</div></details>' +
      (isAlchemy ? '<p class="fine">Choose four nonconflicting modifiers. Applying Alchemy replaces existing explicit modifiers; nothing changes until all four are applied as one step. Adding an Omen fixes the split to 3 of one side and 1 of the other.</p>' +
        '<div class="actions controls" role="group" aria-label="Alchemy Omen">' +
        (['none', 'prefix', 'suffix'] as const).map(side => '<button type="button" class="button" data-action="craft-emulator-alchemy-omen:' + side +
          '" aria-pressed="' + ((alchemyOmen ?? 'none') === side) + '"' + locked + '>' +
          e(side === 'none' ? 'No Omen' : craftAlchemyOmens[side]) + '</button>').join('') + '</div>' +
        (alchemyPicks.length ? '<ol aria-label="Staged Alchemy choices">' + alchemyPicks.map(id =>
          '<li>' + e(session!.pool.find(row => row.id === id)?.name ?? '') + '</li>').join('') + '</ol>' : '') +
        (!choices.length ? '<p class="callout" role="status">No further verified choice. Go back one choice to try another path.</p>' : '') +
        (alchemyPicks.length ? '<button type="button" class="button" data-action="craft-emulator-alchemy-back"' + locked + '>Back one Alchemy choice</button>' : '') : '') +
      (supportedOmens.length ? '<div class="actions controls" role="group" aria-label="Action Omen">' +
        ([['none','No Omen'], ...supportedOmens] as const).map(([side,name]) =>
        '<button type="button" class="button" data-action="craft-emulator-action-omen:' + side +
        '" aria-pressed="' + ((actionOmen ?? 'none') === side) + '"' + locked + '>' + e(name) + '</button>').join('') +
        '</div>' + (!(isEssence ? essenceChoices.length || essenceRemovals.length : choices.length) ? '<p class="callout">No eligible modifier for this Omen on the current preview.</p>' : '') : '') +
      (isEssence && rare && !essenceRemoval && essenceRemovals.length ? '<form id="craft-emulator-affix-form" class="actions controls">' +
        '<p class="fine">Choose the modifier to remove, then an Essence or Alloy. This is a what-if preview, not removal odds.</p>' +
        '<label>Essence affix to remove <select id="craft-emulator-affix" name="chosen" required' + locked + '><option value="">Choose a removal</option>' +
        essenceRemovals.map(row => '<option value="' + e(row.id) + '">' + e(row.side + ' · ' + row.name) + '</option>').join('') +
        '</select></label><button type="submit" class="button primary"' + locked + '>Choose replacement Essence</button></form>' : '') +
      (isEssence && essenceChoices.length ? '<form id="craft-emulator-affix-form" class="actions controls">' +
        '<p class="fine">' + (rare ? 'Apply one chosen removal and the guaranteed modifier. The other modifiers stay in place.'
          : 'Choose a verified Essence that adds one fixed modifier and retains the existing modifiers.') + '</p>' +
        '<label>Essence to apply <select id="craft-emulator-affix" name="chosen" required' + locked + '><option value="">Choose an Essence</option>' +
        essenceChoices.map(row => '<option value="' + e(row.currencyId) + '">' +
          e(row.currencyName + ' · ' + row.affix.lines.join(' / ')) + '</option>').join('') +
        '</select></label><button type="submit" class="button primary"' + locked + '>Apply Essence preview</button>' +
        (rare ? '<button type="button" class="button" data-action="craft-emulator-essence-back">Change removal</button>' : '') + '</form>' : '') +
      (selection && choices.length ? (() => {
        const tokens = affixFilter.trim().toLowerCase().split(/\s+/).filter(Boolean)
        const matches = (row: typeof choices[number]) => {
          if (choices.length <= 6) return true
          if (affixSideFilter !== 'all' && row.side.toLowerCase() !== affixSideFilter) return false
          const text = `${row.side} ${row.name} ${row.lines.join(' / ')}`.toLowerCase()
          return tokens.every(token => text.includes(token))
        }
        const prefixes = choices.filter(row => row.side.toLowerCase() === 'prefix')
        const suffixes = choices.filter(row => row.side.toLowerCase() === 'suffix')
        const others = choices.filter(row => !['prefix', 'suffix'].includes(row.side.toLowerCase()))
        const optionTag = (affix: typeof choices[number]) =>
          '<option value="' + e(affix.id) + '" data-side="' + e(affix.side.toLowerCase()) + '"' + (matches(affix) ? '' : ' hidden') + '>' +
          e(affix.side + ' · ' + affix.name + ' · ' + affix.lines.join(' / ')) + '</option>'
        const groupedOptions = [
          prefixes.length ? '<optgroup label="Prefixes"' + (prefixes.some(matches) ? '' : ' hidden') + '>' + prefixes.map(optionTag).join('') + '</optgroup>' : '',
          suffixes.length ? '<optgroup label="Suffixes"' + (suffixes.some(matches) ? '' : ' hidden') + '>' + suffixes.map(optionTag).join('') + '</optgroup>' : '',
          others.map(optionTag).join(''),
        ].join('')
        return '<form id="craft-emulator-affix-form" class="actions controls">' +
        (isChaos ? '<p class="fine">Choose one active affix and then a legal replacement. The current preview changes only when you apply both. Repeats of the removed group and seeded Chaos are not modeled.</p>' : '') +
        (isFracture ? '<p class="fine">Choose which modifier to lock in this preview. Lumina does not roll a random outcome.</p>' : '') +
        (choices.length > 6 ? '<div class="quick-chips" role="group" aria-label="Filter affix side">' +
          (['all', 'prefix', 'suffix'] as const).map(side =>
            '<button type="button" class="chip' + (affixSideFilter === side ? ' active' : '') +
            '" data-action="craft-emulator-affix-side:' + side + '" aria-pressed="' + (affixSideFilter === side) + '">' +
            e(side === 'all' ? 'All' : side === 'prefix' ? 'Prefixes' : 'Suffixes') + '</button>'
          ).join('') + '</div><label>Filter affixes <input id="craft-emulator-affix-filter" type="search" maxlength="80" placeholder="Life, resistance, speed…" value="' + e(affixFilter) + '"' + locked + '></label>' : '') +
        '<label>' + (isAlchemy ? 'Alchemy affix ' + (alchemyPicks.length + 1) + ' of 4' :
          isChaos ? (chaosRemoval ? 'Replacement affix' : 'Chaos affix to remove') : isRemoval ? 'Affix to remove' : isFracture ? 'Affix to fracture' : doubleExalt ? (greaterExaltFirst ? 'Second affix to add' : 'First affix to add') : 'Eligible affix') +
        ' <select id="craft-emulator-affix" name="chosen" required' + locked + '><option value="">Choose a prefix or suffix</option>' +
        groupedOptions +
        '</select></label>' +
        (isRemoval && actionOmen === 'greater' ? '<label>Second affix to remove <select name="second" required' + locked +
          '><option value="">Choose a different modifier</option>' +
          choices.map(affix => '<option value="' + e(affix.id) + '">' + e(affix.side + ' · ' + affix.name + ' · ' + affix.lines.join(' / ')) + '</option>').join('') + '</select></label>' : '') +
        '<button type="submit" class="button primary"' + locked + '>' +
        (isAlchemy ? (alchemyPicks.length === 3 ? 'Apply Alchemy preview' : 'Stage affix') :
          isChaos ? (chaosRemoval ? 'Apply Chaos preview' : 'Choose replacement') : isRemoval ? 'Remove from preview' : isFracture ? 'Lock in preview' : doubleExalt ? (greaterExaltFirst ? 'Apply Exaltation preview' : 'Choose second addition') : icon('plus', 15) + 'Add to preview') + '</button>' +
        (doubleExalt && greaterExaltFirst ? '<button type="button" class="button" data-action="craft-emulator-exalt-back">Change first addition</button>' : '') +
        (isChaos && chaosRemoval ? '<button type="button" class="button" data-action="craft-emulator-chaos-back"' + locked + '>Change removal</button>' : '') + '</form>'
      })() : '') +
      (activeAffixes.length ? '<ul aria-label="Current preview modifiers">' + activeAffixes.map(affix =>
        '<li><strong>' + e(affix.name) + '</strong> <span class="fine">' + e(affix.side) + (affix.id === fracturedId ? ' · Fractured' : '') + '</span><div>' + e((affix.observedLines ?? affix.lines).join(' / ')) + '</div></li>'
      ).join('') + '</ul>' : '') +
      (delta ? '<details data-details-key="craft-latest-change"><summary>Last change and materials used</summary><p class="fine">' +
        e(delta.currency.join(' + ') + ' · ' + delta.rarityBefore + ' → ' + delta.rarityAfter) + '</p><ul aria-label="Last change">' +
        delta.removed.map(row=>'<li>' + e('Removed ' + row.name) + '</li>').join('') +
        delta.added.map(row=>'<li>' + e('Added ' + row.name) + '</li>').join('') +
        (delta.locked ? '<li>' + e('Locked ' + delta.locked.name) + '</li>' : '') +
        (!delta.removed.length && !delta.added.length && !delta.locked ? '<li>No net modifier difference in the preview.</li>' : '') +
        '</ul><ul aria-label="Materials used in this path">' + craftSessionMaterials(session.steps).map(row=>
          '<li>' + e(row.count + ' × ' + row.name) + '</li>').join('') + '</ul></details>' : '') +
      (session.steps.length ? '<ol aria-label="Preview history">' + session.steps.map(({operation,affix,removed,additionalAffixes,alchemyOmen,actionOmen,secondRemoval,essenceId}) =>
        '<li><strong>' + e(operation === 'alchemy' ? 'Set explicit modifiers to ' + [affix, ...(additionalAffixes ?? [])].map(row => row.name).join(', ')
          : (isCraftChaosOperation(operation) || operation === 'essenceReplace') ? 'Replaced ' + removed?.name + ' with ' + affix.name :
          (operation === 'annul' ? 'Removed ' : operation === 'fracture' ? 'Locked ' : 'Added ') + affix.name + (secondRemoval ? ' and ' + secondRemoval.name : additionalAffixes?.length ? ' and ' + additionalAffixes[0].name : '')) + '</strong> <span class="fine">' +
        e(operation === 'essence' || operation === 'essenceReplace' ? (craftEssenceName(essenceId) ?? 'Essence') + (actionOmen ? ' + ' + craftActionOmenName(operation,actionOmen) : '') : operation === 'alchemy' ? emulatorRules[operation].name + (alchemyOmen ? ' + ' + craftAlchemyOmens[alchemyOmen] : '') : affix.side + ' · ' + emulatorRules[operation].name + (actionOmen ? ' + ' + craftActionOmenName(operation, actionOmen) : '')) + '</span></li>').join('') + '</ol>' : '<p class="fine">' + (activeAffixes.length ? 'No preview steps yet.' : 'No preview modifiers yet.') + '</p>') +
      '<div class="actions controls"><button type="button" class="button" data-action="craft-emulator-undo"' + (session.steps.length && !busy ? '' : ' disabled') + '>Undo last step</button>' +
      '<button type="button" class="button" data-action="craft-emulator-reset"' + (session.steps.length && !busy ? '' : ' disabled') + '>Reset preview</button>' +
      (session.steps.length && !busy ? '<button type="button" class="button" data-action="craft-preview-save-plan">Save preview plan</button>' +
        '<button type="button" class="button" data-action="craft-emulator-create-budget">' + icon('coins', 15) + 'Create materials budget</button>' : '') +
      '<button type="button" class="button" data-action="craft-emulator-sequence-open" data-focus-key="craft-emulator-sequence-open" aria-expanded="' +
      sequenceOpen + '"' + (sequenceOpen ? ' aria-controls="craft-emulator-sequence"' : '') + locked + '>Sequence builder</button></div>' +
      (session.observed ? '<p class="fine">This preview started from a copied item. Your saved copy is unchanged. If you save a hypothetical path, it includes the starting modifiers, not the original item text.</p>' : '') +
      (sequenceOpen ? renderCraftSequence(session, busy) : '') : '') +
    '</section>'
}
