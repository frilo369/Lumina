import { craftCurrencyUseNames, craftSessionMaterials, isCraftEssenceReplacement, craftEssenceName, craftActionOmenName, type CraftActionOmen, craftAlchemyOmens, craftOperationMinimum, emulatorRules, isCraftAlchemyOmen, isCraftChaosOperation, type CraftAlchemyOmen, type CraftEmulatorOperation, type CraftEmulatorSession } from './craft-emulator'
import { e, icon, panelTitle } from './ui'
import { localCollection } from './storage'

const storage = 'lumina.craft-preview-plans.v1'
const limit = 20
export const CRAFT_PLAN_FILE_LIMIT = 1_500_000
export interface SavedCraftPlan {
  id: string
  base: string
  itemLevel: number
  whyValues?: string[]
  starting?: { rarity: 'Magic' | 'Rare'; modifiers: Array<{ affix:string; side:'prefix'|'suffix'; lines:string[] }> }
  steps: Array<{ operation: CraftEmulatorOperation; affix: string; side: 'prefix' | 'suffix'; lines: string[]; removed?: string;
    essenceId?: string; actionOmen?: CraftActionOmen; secondRemoval?: string; alchemyOmen?: CraftAlchemyOmen; additionalAffixes?: Array<{ affix: string; side: 'prefix' | 'suffix'; lines: string[] }> }>
}
const text = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/u.test(v)

function readPlan(input: unknown): SavedCraftPlan {
  if (!input || typeof input !== 'object') throw new Error('Invalid crafting plan.')
  const row = input as Partial<SavedCraftPlan>
  if (!text(row.id, 46) || !/^[a-f\d-]{36}$/i.test(row.id) || !text(row.base, 160) ||
      !Number.isSafeInteger(row.itemLevel) || row.itemLevel! < 1 || row.itemLevel! > 100 ||
      !Array.isArray(row.steps) || !row.steps.length || row.steps.length > 256) throw new Error('Invalid crafting plan header or step count.')
  if (row.whyValues !== undefined && (!Array.isArray(row.whyValues) || row.whyValues.length > 48 ||
      !row.whyValues.every(line => text(line, 750)))) throw new Error('Invalid hypothetical value notes.')
  let starting: SavedCraftPlan['starting']
  if (row.starting !== undefined) {
    const start=row.starting
    if (!start || !['Magic','Rare'].includes(start.rarity) || !Array.isArray(start.modifiers) ||
        !start.modifiers.length || start.modifiers.length>6 || start.modifiers.some(mod=>!mod ||
          !text(mod.affix,160) || !['prefix','suffix'].includes(mod.side) || !Array.isArray(mod.lines) ||
          !mod.lines.length || mod.lines.length>12 || !mod.lines.every(line=>text(line,500)))) {
      throw new Error('Invalid copied starting state.')
    }
    const prefixes=start.modifiers.filter(mod=>mod.side==='prefix').length
    const max=start.rarity==='Magic'?1:3
    if (prefixes>max || start.modifiers.length-prefixes>max) throw new Error('Starting state exceeds its prefix or suffix limit.')
    starting={rarity:start.rarity,modifiers:start.modifiers.map(mod=>({affix:mod.affix,side:mod.side,lines:[...mod.lines]}))}
  }
  const steps = row.steps.map(step => {
    if (!step || typeof step !== 'object' || !text(step.operation, 24) || !Object.hasOwn(emulatorRules, step.operation) ||
        !text(step.affix, 160) || (step.side !== 'prefix' && step.side !== 'suffix') ||
        ((isCraftChaosOperation(step.operation) || step.operation === 'essenceReplace') ? !text(step.removed, 160) : step.removed !== undefined) ||
        !Array.isArray(step.lines) || !step.lines.length || step.lines.length > 12 || !step.lines.every(line => text(line, 500))) {
      throw new Error('An unsupported or malformed step was found. No plans were imported.')
    }
    if (row.itemLevel! < (craftOperationMinimum(step.operation) ?? 1)) throw new Error('This currency tier requires a higher item level.')
    const additional = step.additionalAffixes
    if (step.operation === 'essence' || step.operation === 'essenceReplace') {
      if (!craftEssenceName(step.essenceId) || isCraftEssenceReplacement(step.essenceId) !== (step.operation === 'essenceReplace')) {
        throw new Error('Invalid Essence currency.')
      }
    } else if (step.essenceId !== undefined) throw new Error('Invalid Essence currency.')
    const actionOmen = step.actionOmen
    if ((actionOmen !== undefined && !craftActionOmenName(step.operation, actionOmen)) ||
        (actionOmen === 'greater' && step.operation === 'annul' ? !text(step.secondRemoval, 160) : step.secondRemoval !== undefined)) {
      throw new Error('Invalid action Omen or second removal.')
    }
    const omen = step.alchemyOmen
    if (omen !== undefined && (step.operation !== 'alchemy' || !isCraftAlchemyOmen(omen))) throw new Error('Invalid Alchemy Omen.')
    if (String(step.operation) === 'alchemy') {
      if (!Array.isArray(additional) || additional.length !== 3 || additional.some(row => !row ||
          !text(row.affix, 160) || !['prefix','suffix'].includes(row.side) || !Array.isArray(row.lines) || !row.lines.length ||
          row.lines.length > 12 || !row.lines.every(line => text(line, 500)))) throw new Error('An Alchemy plan requires all four selected affixes.')
      const prefixCount = [step, ...additional].filter(row => row.side === 'prefix').length
      if ((omen === 'prefix' && prefixCount !== 3) || (omen === 'suffix' && prefixCount !== 1)) throw new Error('The Alchemy Omen does not match the selected affix split.')
      if (prefixCount < 1 || prefixCount > 3) throw new Error('An Alchemy plan exceeds the supported affix-side capacity.')
    } else if (step.operation === 'exalt' && actionOmen === 'greater') {
      if (!Array.isArray(additional) || additional.length !== 1 || additional.some(row => !row ||
          !text(row.affix,160) || !['prefix','suffix'].includes(row.side) || !Array.isArray(row.lines) || !row.lines.length ||
          row.lines.length > 12 || !row.lines.every(line => text(line,500)))) throw new Error('Greater Exaltation needs two selected affixes.')
    } else if (additional !== undefined) throw new Error('Unexpected extra affixes on a single-affix action.')
    return { operation: step.operation, affix: step.affix, side: step.side, lines: [...step.lines], ...(step.removed ? { removed: step.removed } : {}),
      ...(omen ? { alchemyOmen: omen } : {}),
      ...(step.essenceId ? { essenceId: step.essenceId } : {}), ...(actionOmen ? { actionOmen } : {}), ...(step.secondRemoval ? { secondRemoval: step.secondRemoval } : {}),
      ...(additional ? { additionalAffixes: additional.map(row => ({ affix: row.affix, side: row.side, lines: [...row.lines] })) } : {}) }
  })
  return { id: row.id, base: row.base, itemLevel: row.itemLevel!, steps, ...(starting ? { starting } : {}), ...(row.whyValues?.length ? { whyValues: [...row.whyValues] } : {}) }
}

export function decodePlanRows(rows: unknown) {
  if (!Array.isArray(rows) || rows.length > limit) throw new Error()
  const parsed = rows.map(readPlan)
  if (new Set(parsed.map(row => row.id)).size !== parsed.length) throw new Error()
  return parsed
}
let planStore = localCollection(storage, 'craft plans', decodePlanRows)
let plans = planStore.rows
let picked = plans[0]?.id
export function reloadCraftPlans() {
  planStore = localCollection(storage, 'craft plans', decodePlanRows)
  plans = planStore.rows
  picked = plans[0]?.id
}

function update(next: SavedCraftPlan[]) {
  if (next.length > limit) throw new Error('Save up to 20 plans. Export or remove an existing plan first.')
  const raw = JSON.stringify(next)
  if (raw.length > CRAFT_PLAN_FILE_LIMIT / 2) throw new Error('The saved plans are too large. Export or remove an existing plan first.')
  planStore.write(raw)
  plans = next
}
export function saveCraftEmulatorPlan(session: CraftEmulatorSession, whyValues?: readonly string[]) {
  const observed=session.observed
  const row = readPlan({ id: crypto.randomUUID(), base: session.base.name, itemLevel: session.level,
    ...(observed ? { starting:{rarity:observed.rarity,modifiers:observed.affixes.map(row=>({
      affix:row.name,side:row.side,lines:[...(row.observedLines ?? row.lines)],
    }))} } : {}),
    steps: session.steps.map(step => {
      const { operation, affix, removed, alchemyOmen, actionOmen, secondRemoval, essenceId, additionalAffixes: additional } = step
      return { operation, affix: affix.name, side: affix.side, lines: [...affix.lines], ...(removed ? { removed: removed.name } : {}),
        ...(essenceId ? { essenceId } : {}), ...(alchemyOmen ? { alchemyOmen } : {}), ...(actionOmen ? { actionOmen } : {}),
        ...(secondRemoval ? { secondRemoval: secondRemoval.name } : {}),
        ...(additional?.length ? { additionalAffixes: additional.map(row => ({ affix: row.name, side: row.side, lines: [...row.lines] })) } : {}) }
    }), whyValues })
  const duplicate = plans.find(plan => plan.base === row.base && plan.itemLevel === row.itemLevel &&
    JSON.stringify(plan.starting) === JSON.stringify(row.starting) && JSON.stringify(plan.steps) === JSON.stringify(row.steps) && JSON.stringify(plan.whyValues) === JSON.stringify(row.whyValues))
  if (duplicate) { picked = duplicate.id; return false }
  update([row, ...plans])
  picked = row.id
  return true
}
export function savedCraftPlan(id: string) { return plans.find(row => row.id === id) }
export function showSavedCraftPlan(id: string) { if (savedCraftPlan(id)) picked = id }
export function removeSavedCraftPlan(id: string) {
  if (!savedCraftPlan(id)) return false
  update(plans.filter(row => row.id !== id))
  if (picked === id) picked = plans[0]?.id
  return true
}
export function exportSavedCraftPlans() {
  return JSON.stringify({ kind: 'lumina-craft-preview-plans', version: 1, plans })
}
export function decodeSavedCraftPlanImport(raw: string): SavedCraftPlan[] {
  if (raw.length > CRAFT_PLAN_FILE_LIMIT) throw new Error('The plan file is too large.')
  let doc: { kind: string; version: number; plans: unknown }
  try { doc = JSON.parse(raw) } catch { throw new Error('Choose a valid Lumina Craft plans JSON file.') }
  if (doc?.kind !== 'lumina-craft-preview-plans' || doc.version !== 1 || !Array.isArray(doc.plans) || doc.plans.length > limit)
    throw new Error('Unrecognized Lumina Craft plan data.')
  const result = doc.plans.map(readPlan)
  if (new Set(result.map(row => row.id)).size !== result.length) throw new Error('A plan ID appears more than once.')
  return result
}
export function importSavedCraftPlans(raw: string) {
  const imported = decodeSavedCraftPlanImport(raw)
  const known = new Map(plans.map(row => [row.id, row]))
  const extra = imported.filter(row => {
    const old = known.get(row.id)
    if (old && JSON.stringify(old) !== JSON.stringify(row)) throw new Error('A plan ID clashes with a different saved plan. Nothing was imported.')
    return !old
  })
  if (extra.length) { update([...extra, ...plans]); picked = extra[0].id }
  return extra.length
}

export function savedCraftPlanMaterials(plan: SavedCraftPlan) {
  return craftSessionMaterials(plan.steps)
}
function stepCurrency(step: SavedCraftPlan['steps'][number]) {
  return craftCurrencyUseNames(step).join(' + ')
}
function stepDescription(step: SavedCraftPlan['steps'][number]) {
  if (step.additionalAffixes?.length) return (step.operation === 'alchemy' ? 'Set explicit modifiers to ' : 'Add ') + [step.affix, ...step.additionalAffixes.map(row => row.affix)].join(' / ')
  return (isCraftChaosOperation(step.operation) || step.operation === 'essenceReplace') ? 'Replace ' + step.removed + ' with ' + step.affix :
    (step.operation === 'annul' ? 'Remove ' : step.operation === 'fracture' ? 'Lock ' : 'Add ') + step.affix + (step.secondRemoval ? ' and ' + step.secondRemoval : '')
}
export function savedCraftPlanText(plan: SavedCraftPlan) {
  return ['Lumina Craft: hypothetical preview, not an observed item', plan.base + ' / Item level ' + plan.itemLevel,
    ...(plan.starting ? ['Copied starting state: ' + plan.starting.rarity, ...plan.starting.modifiers.map(row=>row.affix + ': ' + row.lines.join(' / '))] : []),
    ...plan.steps.map((step, i) => (i + 1) + '. ' + stepCurrency(step) + ': ' +
      stepDescription(step) + (step.additionalAffixes?.length ? '' : ' (' + step.side + ')')),
    ...(plan.whyValues?.length ? ['Manually selected hypothetical values:', ...plan.whyValues] : []),
    'Materials for this one path: ' + savedCraftPlanMaterials(plan).map(row => row.count + 'x ' + row.name).join(', '),
    'No roll probability or repeat cost is implied.'].join('\n')
}
export function renderSavedCraftPlans() {
  if (planStore.error) return '<p role="alert" class="error">' + e(planStore.error) + '</p>'
  const plan = picked ? savedCraftPlan(picked) : undefined
  const button = (label: string, action: string, glyph: string) =>
    '<button type="button" class="button" data-action="' + action + ':' + e(plan!.id) + '">' + icon(glyph, 14) + e(label) + '</button>'
  return '<details class="panel mt" data-details-key="craft-preview-plans"><summary>Hypothetical plans (' + plans.length + '/' + limit + ')</summary>' +
    '<p class="fine">These are preview paths, not copied game items or guaranteed outcomes. Import appends plans without replacing existing ones.</p>' +
    '<label class="field" for="craft-plan-import">Append a Lumina Craft plans file</label><input type="file" accept=".json,application/json" id="craft-plan-import">' +
    (plans.length ? '<div class="actions controls"><button class="button" type="button" data-action="craft-preview-export-plans">Export plans</button></div>' +
      '<div class="quick-chips" role="group" aria-label="Saved hypothetical plans">' +
      plans.map(row => '<button class="chip" type="button" data-action="craft-preview-pick-plan:' + e(row.id) +
        '" aria-pressed="' + (row.id === picked) + '" data-focus-key="craft-preview-plan-' + e(row.id) + '">' +
        e(row.base + ' / iLvl ' + row.itemLevel + ' / ' + row.steps.length + ' steps') + '</button>').join('') + '</div>' : '') +
    (plan ? '<h3>' + e(plan.base) + '</h3>' + (plan.starting ? '<h4>Copied starting state: ' + e(plan.starting.rarity) + '</h4><ul class="fine">' +
      plan.starting.modifiers.map(row=>'<li>' + e(row.affix + ': ' + row.lines.join(' / ')) + '</li>').join('') + '</ul>' : '') + '<ol class="fine">' + plan.steps.map(step =>
      '<li>' + e(stepCurrency(step) + ': ' + stepDescription(step)) + '</li>').join('') + '</ol>' +
      (plan.whyValues?.length ? '<h4>Manually selected hypothetical values</h4><ul class="fine">' +
        plan.whyValues.map(line => '<li>' + e(line) + '</li>').join('') + '</ul>' : '') +
      '<div class="actions controls">' + button('Copy plan summary', 'craft-preview-copy-plan', 'copy') +
      button('Create materials budget', 'craft-preview-budget-plan', 'flask') + button('Remove saved plan', 'craft-preview-remove-plan', 'close') + '</div>' +
      '<p class="fine">The materials budget assumes this single path. It does not include a base cost or assume success.</p>' : '') + '</details>'
}
