import { type CraftBudget, evaluateCraftBudget } from './craft-budget'
import { evaluateCraftDecision, type CraftDecisionInputs } from './craft-decision'
import type { MarketHistory } from './market'
import { e, icon } from './ui'

interface Fields { askingPrice: string; craftSpendCap: string; baseTreatment: CraftDecisionInputs['baseTreatment'] }
const sessions = new Map<string, Fields>()
const key = (plan: CraftBudget) => JSON.stringify([plan.id, plan.currency, plan.league])
const value = (form: FormData, name: string) => String(form.get(name) ?? '').trim()
const money = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 })
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 })
const initial: Fields = { askingPrice: '', craftSpendCap: '', baseTreatment: 'one-time' }
const row = (label: string, value: string) => '<div><span>' + e(label) + '</span><b>' + e(value) + '</b></div>'

function formatAmount(value: number, currency: string) {
  return (value > 0 && value < 0.0001 ? '<0.0001' : money.format(value)) + ' ' + currency
}

function renderDecision(plan: CraftBudget, fields: Fields, history?: MarketHistory) {
  const parse = (text: string) => text ? Number(text) : undefined
  const totals = evaluateCraftBudget(plan, history)
  const result = evaluateCraftDecision(plan, totals, {
    askingPrice: parse(fields.askingPrice), craftSpendCap: parse(fields.craftSpendCap), baseTreatment: fields.baseTreatment,
  })
  if (result.kind === 'invalid') return '<p class="callout" role="status">Enter a positive asking price and a nonnegative crafting limit, or leave either blank.</p>'
  if (result.kind === 'incomplete') return '<p class="callout" role="status">Comparison incomplete. Price these inputs first: ' + e(result.missing.join(', ')) + '.</p>'
  const pricedHistoryHours = [...totals.prices, totals.baseResolved].flatMap(entry => entry && 'hour' in entry && typeof entry.hour === 'number' ? [entry.hour] : [])
  const oldest = pricedHistoryHours.length ? Math.min(...pricedHistoryHours) : undefined
  const stale = oldest !== undefined && Date.now() / 1000 - oldest > 24 * 3600
  const fmt = (value: number) => formatAmount(value, plan.currency)
  const odds = result.odds
  const resultRows = (result.askingPrice !== undefined ? row('Buy now (your matched ask)', fmt(result.askingPrice)) : '') +
    row('Craft: first try', fmt(result.nextTryCost)) +
    row('Craft: attempt limit', result.maxTries.toLocaleString() + ' of ' + plan.attempts.toLocaleString()) +
    row('Craft: maximum planned spend', fmt(result.maxCraftSpend)) +
    (odds ? row('Chance of at least one hit', percent.format(odds.success)) +
      row('Uncapped average cost to hit', fmt(odds.averageUncappedCost)) +
      row('Uncapped cost for 90% hit chance', fmt(odds.cost90)) +
      row('Average craft spend at this limit', fmt(odds.expectedCraftSpend)) +
      (odds.expectedWithFallback !== undefined ? row('Craft, then buy if all miss (average)', fmt(odds.expectedWithFallback)) : '') : '') +
    (result.fallbackCeiling !== undefined
      ? row('Craft limit + asking price if no hit', fmt(result.fallbackCeiling)) : '')
  const compare = odds?.expectedWithFallback !== undefined && result.askingPrice !== undefined && result.maxTries > 0
  const cheaper = compare && odds!.expectedWithFallback! < result.askingPrice!
  const threshold = odds?.breakEvenChance
  const thresholdText = threshold !== undefined
    ? threshold <= 1 ? ' The uncapped average break-even chance is ' + percent.format(threshold) + ' per attempt.' :
      ' The uncapped average cannot beat the entered ask at any hit chance.' : ''
  const conclusion = result.maxTries === 0 ? 'The crafting limit does not cover one attempt.' :
    !odds ? 'Enter your own per-attempt hit chance in Craft budget to compare expected outcomes. No odds are inferred.' :
    !result.askingPrice ? 'Enter a matched asking price to compare with buying.' :
    compare ? (cheaper ? 'Crafting first costs less on average under these assumptions, but it can cost more on a bad run.' :
      'Buying now is no more expensive on average than crafting first under these assumptions.') : ''
  return '<div class="stat-list mt">' + resultRows + '</div><p class="callout">' + e(conclusion + thresholdText) + '</p>' +
    (stale ? '<p class="fine">Some material conversions are over 24 hours old. Treat this result as a rough scenario, not a current quote.</p>' : '') +
    '<p class="fine">' + (odds ? 'Uses your ' + e(plan.hitChance) + '% hit chance with independent identical attempts. ' : '') +
    (plan.baseCost ? 'The starting base is charged ' + (fields.baseTreatment === 'each-attempt' ? 'on each try. ' : 'once if you craft. ') :
      'No starting base cost entered. ') +
    'Stops at the first hit. No salvage, resale, fees or price changes are modeled. The spend cap applies to crafting only, not a fallback purchase.</p>'
}

export function renderCraftDecisionPanel(plan: CraftBudget, history?: MarketHistory) {
  const fields = sessions.get(key(plan)) ?? initial
  return '<section class="tool-divider craft-decision" aria-labelledby="craft-decision-heading">' +
    '<h3 id="craft-decision-heading">Buy vs. craft</h3><p class="fine">Compare this budget with an asking price for the same base and target modifiers. This is a dry run for ' + e(plan.league || 'manual pricing') + '.</p>' +
    '<form id="craft-decision-form"><div class="tool-controls"><label>Matched asking price <small>' + e(plan.currency) +
    '</small><input name="askingPrice" type="number" min="0.0001" max="1000000000" step="any" placeholder="Optional" value="' + e(fields.askingPrice) + '"></label>' +
    '<label>Crafting spend limit <small>' + e(plan.currency) +
    '</small><input name="craftSpendCap" type="number" min="0" max="1000000000" step="any" placeholder="Use planned attempts" value="' + e(fields.craftSpendCap) + '"></label>' +
    '<label>Starting base<select name="baseTreatment" aria-label="Starting base"><option value="one-time"' + (fields.baseTreatment === 'one-time' ? ' selected' : '') +
    '>Reuse the same base</option><option value="each-attempt"' + (fields.baseTreatment === 'each-attempt' ? ' selected' : '') +
    '>Replace the base each try</option></select></label><button type="submit" class="button">' + icon('compare', 15) + 'Compare options</button></div></form>' +
    '<div id="craft-decision-result" aria-live="polite">' +
    (sessions.has(key(plan)) ? renderDecision(plan, fields, history) : '<p class="fine">Use Compare options to see the costs and risk for this budget.</p>') + '</div></section>'
}

export function markCraftDecisionStale(form: HTMLFormElement) {
  const output = form.closest('.craft-decision')?.querySelector<HTMLElement>('#craft-decision-result')
  if (!output) return
  if (output.querySelector('table, .verdict-banner, dl, ul, strong')) {
    output.innerHTML = '<p class="fine" role="status">Inputs changed — click Compare options to update the comparison.</p>'
  }
}

export function updateCraftDecisionForm(form: HTMLFormElement, plan: CraftBudget, history?: MarketHistory) {
  const output = form.closest('.craft-decision')?.querySelector<HTMLElement>('#craft-decision-result')
  if (!output) return
  const data = new FormData(form)
  const fields: Fields = {
    askingPrice: value(data, 'askingPrice').slice(0, 32), craftSpendCap: value(data, 'craftSpendCap').slice(0, 32),
    baseTreatment: value(data, 'baseTreatment') === 'each-attempt' ? 'each-attempt' : 'one-time',
  }
  const id = key(plan)
  sessions.delete(id)
  sessions.set(id, fields)
  if (sessions.size > 20) {
    const oldest = sessions.keys().next().value
    if (oldest) sessions.delete(oldest)
  }
  output.innerHTML = renderDecision(plan, fields, history)
}
