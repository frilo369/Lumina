import { describePobResistance, pobResistances, type PobSwapRows } from './pob-swap-results'
import { e, panelTitle } from './ui'

type Row = { name: string; baseline: string; cells: string[]; unchanged: boolean }
const changesOnly = new WeakSet<PobSwapRows>()
const focusedSlots = new WeakMap<PobSwapRows, string>()

export function focusPobSwapSlot(swap: PobSwapRows, select: HTMLSelectElement) {
  const panel = select.closest<HTMLElement>('.pob-swap-panel')
  if (!panel || (select.value && !swap.slots.some(row => row.slot === select.value))) return
  if (select.value) focusedSlots.set(swap, select.value)
  else focusedSlots.delete(swap)
  const template = document.createElement('template')
  template.innerHTML = renderPobSwapSnapshot(swap)
  const replacement = template.content.firstElementChild
  if (!replacement) return
  const restoreFocus = document.activeElement === select
  panel.replaceWith(replacement)
  if (restoreFocus) replacement.querySelector<HTMLSelectElement>('#pob-swap-focus-slot')?.focus({ preventScroll: true })
}

export function togglePobSwapUnchanged(swap: PobSwapRows, panel: HTMLElement) {
  const hide = !changesOnly.has(swap)
  if (hide) changesOnly.add(swap)
  else changesOnly.delete(swap)
  panel.toggleAttribute('data-pob-hide-unchanged', hide)
  panel.querySelector('[data-action="wb-toggle-pob-unchanged"]')?.setAttribute('aria-pressed', String(hide))
}
const format = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 })

function scalarRow(name: string, before: number | null | undefined, after: (number | null | undefined)[]): Row {
  return {
    name,
    unchanged: before != null && after.every(value => value === before),
    baseline: before == null ? 'Unavailable' : format(before),
    cells: after.map(value => {
      if (value == null || before == null) return value == null ? 'Unavailable' : e(format(value)) + ' (no baseline)'
      const delta = Math.round((value - before) * 10) / 10
      return '<span class="pob-swap-value">' + e(format(value)) + '</span>' +
        (delta ? '<small class="' + (delta > 0 ? 'pob-swap-gain' : 'pob-swap-loss') + '">' +
          e((delta > 0 ? '+' : '') + format(delta)) + '</small>' : '<small>Unchanged</small>')
    }),
  }
}

function formatResistanceCell(text: string): string {
  const escaped = e(text)
  return escaped.replace(/\(([^)]*)\)/, (_, inner: string) => {
    const styled = inner.split('; ').map(part => {
      if (part.includes('below cap')) return '<span class="pob-swap-warn">' + part + '</span>'
      if (/^\+\d/.test(part)) return '<span class="pob-swap-gain">' + part + '</span>'
      if (/^-\d/.test(part)) return '<span class="pob-swap-loss">' + part + '</span>'
      return part
    }).join('; ')
    return '(' + styled + ')'
  })
}

export function renderPobSwapSnapshot(swap: PobSwapRows): string {
  const focused = focusedSlots.get(swap)
  const slots = focused ? swap.slots.filter(row => row.slot === focused) : swap.slots
  const rows: Row[] = [
    ...(swap.fullDps !== undefined ? [scalarRow('PoB2 Full DPS', swap.fullDps, slots.map(row => row.fullDps))] : []),
    scalarRow('Life', swap.life, slots.map(row => row.life)),
    scalarRow('Energy Shield', swap.energyShield, slots.map(row => row.energyShield)),
  ]
  if (swap.resistances) {
    for (const element of pobResistances) {
      const before = swap.resistances[element]
      rows.push({
        name: element + ' Resistance',
        unchanged: slots.every(row => {
          const after = row.resistances?.[element]
          return after?.effective === before.effective && after.cap === before.cap && after.overcap === before.overcap
        }),
        baseline: formatResistanceCell(describePobResistance(before, before, element)),
        cells: slots.map(row => row.resistances ? formatResistanceCell(describePobResistance(before, row.resistances[element], element)) : 'Unavailable'),
      })
    }
  }
  const hiddenCount = rows.filter(row => row.unchanged).length
  const hide = changesOnly.has(swap)
  return '<section class="panel mb pob-swap-panel" aria-label="PoB2 swap snapshot"' +
    (hide ? ' data-pob-hide-unchanged' : '') + (hiddenCount === rows.length ? ' data-pob-all-unchanged' : '') + '>' +
    '<div class="pob-swap-heading">' + panelTitle('compare', 'PoB2 swap snapshot') +
    '<div class="pob-swap-actions">' +
    (swap.slots.length > 1 ? '<label class="pob-swap-slot-picker">Focus slot <select id="pob-swap-focus-slot">' +
      '<option value="">All slots</option>' + swap.slots.map(({ slot }) =>
        '<option value="' + e(slot) + '"' + (slot === focused ? ' selected' : '') + '>' + e(slot) + '</option>').join('') +
      '</select></label>' : '') +
    (hiddenCount || hide ? '<button class="button" type="button" aria-pressed="' + hide +
      '" data-action="wb-toggle-pob-unchanged">Hide unchanged stats</button>' : '') +
    '<button class="button" type="button" data-action="wb-copy-pob-swap">Copy comparison</button>' +
    '<button class="button" type="button" data-action="wb-clear-pob-swap">Clear snapshot</button></div></div>' +
    (swap.context ? '<p class="fine pob-swap-context">Build: ' + e(swap.context.build) +
      ' | Item set: ' + e(swap.context.itemSet) + '</p>' : '') +
    '<p class="fine">Based on the build and item set used when you sent the results. Each column is a separate swap.' +
    (swap.fullDps !== undefined ? ' Full DPS is from PoB2, not Trade weapon DPS.' : '') + '</p>' +
    (hiddenCount ? '<p class="fine pob-swap-hidden-note">' +
      (hiddenCount === rows.length ? 'None of the measured stats changed.' : hiddenCount + (hiddenCount === 1 ? ' unchanged stat hidden.' : ' unchanged stats hidden.')) +
      '</p>' : '') +
    '<div class="pob-swap-scroll" role="region" aria-label="Compare swap metrics by slot" tabindex="0">' +
    '<table class="pob-swap-table" aria-label="PoB2 equipment swap comparison">' +
    '<thead><tr><th scope="col">Metric</th><th scope="col">Current build</th>' +
    slots.map(row => '<th scope="col">' + e(row.slot) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map(row => '<tr' + (row.unchanged ? ' data-pob-unchanged' : '') + '><th scope="row">' + e(row.name) + '</th><td>' + row.baseline + '</td>' +
      row.cells.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></section>'
}
