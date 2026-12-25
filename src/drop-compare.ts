import { matchingBaseline, sameItemText, type BaselineSlot, type GearBaseline } from './gear'
import { itemArtwork } from './item-card'
import { comparisonProblem, isComparableGear, isCorruptedItem, SAMPLE_CURRENT, SAMPLE_ITEM, type Item } from './items'
import { preferredBaseline, type AppState } from './state'
import { checkUpgrade } from './upgrade'
import { evaluateGoalRequirements, formatRecordedPriceMeta, type AskingPrice, type UpgradeGoal } from './upgrade-goal'
import { e, icon, safeItem } from './ui'

export interface DropSource {
  raw: string
  source: string
  askingPrice?: AskingPrice
}

interface Drop {
  item: Item
  source: string
  askingPrice?: AskingPrice
  baseline?: GearBaseline
}

type Mode = 'Stats' | 'Changes' | 'Modifiers'
const limit = 4

export function comparableDrops(active: Item, candidates: DropSource[], baseline?: GearBaseline): Drop[] {
  if (!isComparableGear(active) || active.flags.includes('Unidentified')) return []
  const drops: Drop[] = []
  if (baseline) {
    const item = safeItem(baseline.text)
    if (item && !comparisonProblem(active, item)) drops.push({ item, source: 'Saved slot ' + baseline.slot, baseline })
  }
  if (!drops.some(d => sameItemText(active.raw, d.item.raw))) drops.push({item: active, source: 'Inspected'})
  for (const candidate of candidates) {
    const match = drops.find(d => sameItemText(d.item.raw, candidate.raw))
    if (match) {
      if (candidate.askingPrice && (!match.askingPrice || (candidate.askingPrice.recordedAt ?? 0) > (match.askingPrice.recordedAt ?? 0))) {
        match.askingPrice = candidate.askingPrice
      }
      continue
    }
    const item = safeItem(candidate.raw)
    if (item && !comparisonProblem(active, item)) drops.push({ item, source: candidate.source, askingPrice: candidate.askingPrice })
  }
  return drops
}

const groups: [string, string[]][] = [
  ['Core stats', ['Movement Speed', 'Maximum Life', 'Maximum Mana', 'Spirit', 'Weapon DPS', 'Armour', 'Evasion Rating', 'Energy Shield', 'Runic Ward', 'Block Chance']],
  ['Resistances', ['Fire Resistance', 'Cold Resistance', 'Lightning Resistance', 'Chaos Resistance']],
  ['Attributes', ['Strength', 'Dexterity', 'Intelligence']],
  ['Requirements', ['Level', 'Strength', 'Dexterity', 'Intelligence']],
]

function num(value: number) {
  return String(Number(value.toFixed(2)))
}

export function compareRows(items: Item[], changesOnly: boolean) {
  return groups.flatMap(([group, keys]) => {
    const requirement = group === 'Requirements'
    return keys.flatMap(key => {
      const read = (item: Item) => requirement ? item.requirements : item.stats
      const uncertain = (item: Item) => !requirement && item.uncertainStats.has(key)
      if (!items.some(item => key in read(item) || uncertain(item))) return []
      const values = items.map(item => {
        if (uncertain(item) || (key === 'Weapon DPS' && item.weaponDps === undefined)) return undefined
        return read(item)[key] ?? 0
      })
      const first = values[0]
      if (changesOnly && first !== undefined && values.every(v => v === first)) return []
      const percent = group === 'Resistances' || key === 'Movement Speed' || key === 'Block Chance'
      const cells = values.map((value, i) => {
        const delta = i && value !== undefined && first !== undefined ? Number((value - first).toFixed(2)) : 0
        const tone = delta ? (requirement ? delta < 0 : delta > 0) ? 'gain' : 'loss' : ''
        return {
          value: value === undefined ? 'Review' : num(value) + (percent ? '%' : ''),
          change: delta ? (delta > 0 ? '+' : '') + num(delta) + (percent ? ' pp' : '') : '',
          tone,
        }
      })
      const label = key === 'Weapon DPS' && items.some(i => i.properties['Reload Time']) ? 'DPS before reload' : key
      return [{group, label, cells}]
    })
  })
}

function limits(drop: Drop, equipped?: Drop) {
  if (!equipped?.baseline || drop === equipped) return ''
  const checks = checkUpgrade(drop.item, equipped.item, equipped.baseline.thresholds)
  if (!checks.length) return ''
  const issues = checks.flatMap(c => [
    ...(c.gap === undefined ? ['Review ' + c.key] : c.gap > 0 ? [c.key + ' short by ' + num(c.gap) + (c.unit ? ' pp' : '')] : []),
    ...(c.equipGap ? ['Need ' + num(c.equipGap) + ' more ' + c.key + ' to equip'] : []),
  ])
  return '<div class="dc-limits ' + (issues.length ? 'warning' : '') + '">' +
    (issues.length ? issues.map(e).join('<br>') : 'Meets saved limits') + '</div>'
}

export function goalFit(item: Item, goal: Pick<UpgradeGoal, 'requirements'>) {
  const checks = evaluateGoalRequirements(item, goal)
  const missing = checks.filter(c => !c.met).map(c => c.uncertain ? 'Review ' + c.shortLabel :
    c.shortLabel + ' short by ' + num(c.target - c.actual) + (c.unit === '%' ? ' pp' : ''))
  return '<div class="dc-limits ' + (missing.length ? 'warning' : '') + '">' +
    (missing.length ? missing.map(e).join('<br>') : 'All ' + checks.length + ' item targets met') + '</div>'
}

export function compareTable(drops: Drop[], reference: Drop, mode: Mode, inspectable: boolean, goal?: UpgradeGoal,
  equipped = drops.find(d => d.baseline)) {
  const ordered = [reference, ...drops.filter(d => d !== reference)]
  const items = ordered.map(d => d.item)
  const rows = compareRows(items, mode === 'Changes')
  const cards = ordered.map((drop, index) => {
    const {item} = drop
    const id = drops.indexOf(drop)
    return '<th scope="col"><div class="dc-card">' +
      '<div class="dc-source">' + e(drop.source) + (item.itemLevel ? ' · ilvl ' + item.itemLevel : '') + '</div>' +
      itemArtwork(item, 'lg', isCorruptedItem(item)) +
      '<strong class="dc-name">' + e(item.name) + '</strong><small>' + e([item.rarity, item.base !== item.name ? item.base : '', ...item.flags].filter(Boolean).join(' · ')) + '</small>' +
      (index === 0 ? '<span class="dc-ref">' + icon('pin', 13) + 'Reference</span>' :
        '<button data-ref="' + id + '">Set reference</button>') +
      (inspectable && index > 0 ? '<button data-inspect="' + id + '">Inspect ' + icon('arrow', 13) + '</button>' : '') +
      '</div></th>'
  }).join('')
  const cells = (label: string, contents: string[]) => '<tr><th scope="row">' + e(label) + '</th>' +
    contents.map(value => '<td>' + value + '</td>').join('') + '</tr>'
  const guard = equipped?.baseline && Object.keys(equipped.baseline.thresholds).length
    ? cells('Saved limits · Slot ' + equipped.baseline.slot, ordered.map(d => d === equipped ? 'Saved gear' : limits(d, equipped))) : ''
  const targets = goal?.requirements.length ? cells('Item targets · ' + [goal.buildName,goal.loadout,goal.slot].filter(Boolean).join(' · '),
    ordered.map(d => goalFit(d.item,goal))) : ''
  const prices = ordered.some(d => d.askingPrice) ? cells('Recorded ask', ordered.map(({askingPrice: price}) =>
    price ? e(price.amount + ' ' + price.currency) + '<small>' + e(formatRecordedPriceMeta(price)) + '</small>' : '—')) : ''
  const body = mode === 'Modifiers'
    ? cells('Copied modifiers', items.map(item => item.modifierGroups.flatMap(g => g.lines).map(line =>
      '<div class="dc-mod">' + e(line) + '</div>').join('') || 'No modifiers'))
    : rows.map((row,i) =>
      (row.group !== rows[i-1]?.group ? '<tr class="dc-group"><th colspan="' + (items.length + 1) + '">' + e(row.group) + '</th></tr>' : '') +
      cells(row.label, row.cells.map(c => '<b>' + e(c.value) + '</b>' +
        (c.change ? '<span class="dc-delta ' + c.tone + '">' + e(c.change) + '</span>' : '')))).join('')
  return '<table aria-label="Gear comparison"><thead><tr><th scope="col"><span class="dc-caption">' +
    e(items[0].itemClass) + '</span><strong>' + drops.length + ' items</strong><small>Changes measure against the reference.</small></th>' +
    cards + '</tr></thead><tbody>' + guard + targets + prices + (body || '<tr><td colspan="' + (items.length + 1) +
    '">No comparable stat differences. Check Modifiers for other effects.</td></tr>') + '</tbody></table>'
}

interface Options {
  active: Item
  saved: AppState
  slot?: BaselineSlot
  sources: DropSource[]
  inspect?: (item: Item) => void
  allowPaste?: boolean
  demo?: boolean
  goal?: UpgradeGoal
}

export function openDropCompare(host: HTMLElement, options: Options) {
  if (host.querySelector('#drop-compare[open]')) return
  const {active, saved, slot, sources, inspect, demo} = options
  const equipped = (slot && matchingBaseline(saved.gear, active, slot)) || preferredBaseline(saved, active)
  const extraBaselines = demo ? [] : saved.gear
    .filter(entry => entry !== equipped)
    .map(entry => ({ raw: entry.text, source: 'Saved slot ' + entry.slot }))
  const drops = comparableDrops(active, [...extraBaselines, ...sources], demo ? undefined : equipped)
  if (!drops.length) return
  if (demo) drops[0].source = 'Sample baseline'
  let shown = drops.slice(0, limit)
  let reference = shown[0]
  let mode: Mode = 'Stats'
  const dialog = document.createElement('dialog')
  dialog.id = 'drop-compare'
  dialog.setAttribute('aria-labelledby','dc-title')
  dialog.setAttribute('data-no-poe-terms','')
  dialog.innerHTML = '<header><div class="dc-symbol">' + icon('compare', 21) + '</div><div><h2 id="dc-title">Compare drops</h2>' +
    '<small>' + (demo ? 'Sample gear · Changes stay in this preview' : e(active.itemClass) + ' · Up to four items') + '</small></div>' +
    '<div class="dc-modes" role="group" aria-label="Comparison view">' +
    ['Stats','Changes','Modifiers'].map(x => '<button data-mode="' + x + '">' + x + '</button>').join('') + '</div>' +
    '<button class="icon-button" aria-label="Close comparison" data-dismiss autofocus>' + icon('close') + '</button></header>' +
    '<div class="dc-tools"><div class="dc-picks" role="group" aria-label="Choose drops"></div>' +
    (options.allowPaste ? '<button class="button" data-add aria-expanded="false">' + icon('plus', 15) + 'Add item</button>' : '') +
    '</div><div class="dc-form" hidden><textarea rows="2" aria-label="Paste gear" placeholder="Paste another item of the same class"></textarea>' +
    '<button class="button primary" data-submit>Add to comparison</button></div>' +
    '<div class="dc-message" role="status"></div><div class="dc-scroll" tabindex="0"></div>' +
    '<footer>Visible stats only · pp means percentage points · Review means the value is uncertain or unavailable.</footer>'
  const pane = dialog.querySelector<HTMLElement>('.dc-scroll')!
  const picks = dialog.querySelector<HTMLElement>('.dc-picks')!
  const form = dialog.querySelector<HTMLElement>('.dc-form')!
  const input = dialog.querySelector('textarea')!
  const message = dialog.querySelector<HTMLElement>('.dc-message')!
  function render() {
    dialog.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.mode === mode)))
    picks.innerHTML = drops.map((d,i) => '<button data-pick="' + i + '" aria-pressed="' + shown.includes(d) +
      '" title="' + e(d.source + ' · ' + d.item.name) + '">' + icon(d === reference ? 'pin' : shown.includes(d) ? 'check' : 'plus', 13) +
      '<span>' + e(d.item.name) + '</span></button>').join('')
    pane.innerHTML = shown.length > 1 ? compareTable(shown, reference, mode, Boolean(inspect), options.goal, drops.find(d => d.baseline)) :
      '<section class="dc-alone">' + itemArtwork(reference.item, 'lg', isCorruptedItem(reference.item)) + '<h3>' + e(reference.item.name) + '</h3><p>' +
      (drops.length > 1 ? 'Select another item above.' : options.allowPaste ? 'Choose Add item and paste another piece of the same class.' :
        'Inspect another identified item of this class, then reopen Compare drops. Your recent captures appear here.') + '</p></section>'
    pane.scrollTop = pane.scrollLeft = 0
  }
  function showPaste(open: boolean) {
    form.hidden = !open
    dialog.querySelector('[data-add]')?.setAttribute('aria-expanded', String(open))
    if (open) input.focus()
  }
  function add() {
    const item = safeItem(input.value)
    if (!item) { message.textContent = 'Paste one complete English PoE2 item.'; return }
    const reason = comparisonProblem(active, item)
    if (reason) { message.textContent = reason; return }
    const duplicate = drops.find(d => sameItemText(d.item.raw, item.raw))
    if (duplicate && shown.includes(duplicate)) { message.textContent = 'This item is already visible.'; return }
    if (shown.length === limit) { message.textContent = 'Deselect a drop above to free a column.'; return }
    if (!duplicate && drops.length >= 40) { message.textContent = 'Close and reopen to start a new comparison.'; return }
    const drop = duplicate ?? {item, source: 'Pasted'}
    if (!duplicate) drops.push(drop)
    shown.push(drop)
    showPaste(false)
    input.value = ''
    render()
    message.textContent = item.name + ' added for this comparison.'
    dialog.querySelector<HTMLElement>('[data-add]')?.focus()
  }
  dialog.onclick = event => {
    const button = (event.target as Element).closest('button')
    if (!button) return
    event.stopPropagation()
    message.textContent = ''
    const data = button.dataset
    if ('dismiss' in data) return dialog.close()
    if ('add' in data) return showPaste(form.hidden)
    if ('submit' in data) return add()
    if (data.inspect !== undefined) {
      const drop = shown[Number(data.inspect)]
      dialog.close()
      if (!sameItemText(drop.item.raw, active.raw)) inspect?.(drop.item)
      return
    }
    if (data.mode) mode = data.mode as Mode
    if (data.ref !== undefined) reference = shown[Number(data.ref)]
    if (data.pick !== undefined) {
      const drop = drops[Number(data.pick)]
      if (drop === reference) { message.textContent = 'Choose a different reference before removing this item.'; return }
      if (shown.includes(drop)) shown = shown.filter(d => d !== drop)
      else if (shown.length < limit) shown.push(drop)
      else { message.textContent = 'Deselect a drop first. Four items are visible.'; return }
    }
    render()
    if (data.pick !== undefined || data.ref !== undefined) {
      const index = data.pick ?? drops.indexOf(reference)
      picks.querySelector<HTMLElement>('[data-pick="' + index + '"]')?.focus({preventScroll: true})
    }
  }
  dialog.onkeydown = event => {
    if (event.key === 'Escape') return
    event.stopPropagation()
    if (event.target === input && event.key === 'Enter' && event.ctrlKey) {
      event.preventDefault()
      add()
    }
  }
  dialog.onclose = () => dialog.remove()
  host.append(dialog)
  render()
  dialog.showModal()
}

export function sampleComparison(host: HTMLElement, saved: AppState) {
  openDropCompare(host, { active: safeItem(SAMPLE_CURRENT)!, saved, demo: true, sources: [
    {raw: SAMPLE_ITEM, source:'Sample A'},
    {raw: SAMPLE_ITEM.replace('Bramble Pace','Tempest Trail').replace('20% increased','25% increased')
      .replace('+48 to maximum Life','+32 to maximum Life').replace('+21% to Lightning Resistance','+24% to Fire Resistance'),
      source:'Sample B'},
  ] })
}
