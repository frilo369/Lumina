import type { EconomyTableRow } from './economy-model'
import { desktop, native } from './native'
import { e } from './ui'

const day = 86_400_000
const ranges = [7, 30, 120] as const
type Range = typeof ranges[number]
type Point = { at: number; price: number }

function historyScope(row: EconomyTableRow) {
  if (row.source === 'ggg-completed' || !row.quote) return undefined
  try {
    const [source, league, category, id] = JSON.parse(row.id)
    if (source !== row.source || league !== row.league || category !== row.category || typeof id !== 'string' || !id) return
    return { league, category, denomination: row.quote, item: {
      id, name: row.name, base: row.base, variant: row.variant, corrupted: row.corrupted,
    } }
  } catch { return undefined }
}

export function renderObservedHistory(row: EconomyTableRow) {
  const scope = historyScope(row)
  if (!scope || !desktop) return ''
  return '<section class="eco-observed" aria-label="Local price history" data-observed-scope="' + e(JSON.stringify(scope)) + '">' +
    '<div class="eco-observed-head"><strong>Local price history</strong><div role="group" aria-label="Local history range">' +
    ranges.map(days => '<button type="button" class="button" data-observed-days="' + days +
      '" aria-pressed="false" aria-label="Show ' + days + ' days of local price history">' + days + ' days</button>').join('') +
    '</div></div><div data-observed-result aria-live="polite"><p class="fine">Choose a range to see observations saved by this installation. No backfill.</p></div></section>'
}

const date = (at: number) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(at))
const time = (at: number) => new Date(at).toLocaleString()
const money = (price: number) => new Intl.NumberFormat(undefined, { maximumSignificantDigits: 5 }).format(price)

export function renderObservedPlot(points: Point[], days: Range, denomination: string, now = Date.now()) {
  const since = now - days * day
  const values = points.filter(p => Number.isFinite(p.at) && p.at > since && p.at <= now &&
    Number.isFinite(p.price) && p.price > 0).sort((a, b) => a.at - b.at).slice(-120)
  if (!values.length) return '<p class="fine">No dated local observations in this range. Compatible proxy refreshes build this history over time.</p>'
  const low = Math.min(...values.map(p => p.price)), high = Math.max(...values.map(p => p.price))
  const pointsHtml = values.map(p => {
    const x = (10 + (p.at - since) / (now - since) * 300).toFixed(2)
    const y = (high === low ? 38 : 66 - (p.price - low) / (high - low) * 56).toFixed(2)
    return '<circle cx="' + x + '" cy="' + y + '" r="3"><title>' + e(time(p.at) + ': ' + money(p.price) + ' ' + denomination) + '</title></circle>'
  }).join('')
  const count = values.length + (values.length === 1 ? ' observation' : ' observations')
  return '<figure class="eco-observed-plot"><svg role="img" viewBox="0 0 320 76" aria-label="' +
    e(count + ' in ' + denomination + ', plotted on their observation dates; missing dates have no point') + '">' +
    '<line x1="10" y1="71" x2="310" y2="71"/>' + pointsHtml + '</svg>' +
    '<div class="eco-observed-axis"><span>' + e(date(since)) + '</span><span>' + e(date(now)) + '</span></div>' +
    '<figcaption>' + e(count + ' · ' + denomination + ' · Most recent saved observation per UTC day') + '</figcaption></figure>' +
    '<details class="eco-observed-table"><summary>View exact observations</summary><table><thead><tr><th scope="col">Observed</th>' +
    '<th scope="col">' + e(denomination) + '</th></tr></thead><tbody>' + values.slice().reverse().map(p =>
      '<tr><td><time datetime="' + new Date(p.at).toISOString() + '">' + e(time(p.at)) + '</time></td><td>' + e(money(p.price)) + '</td></tr>').join('') +
    '</tbody></table></details>'
}

type Scope = NonNullable<ReturnType<typeof historyScope>>

export async function chooseObservedRange(button: HTMLElement, currentProxy: () => string) {
  const section = button.closest<HTMLElement>('[data-observed-scope]')
  const out = section?.querySelector<HTMLElement>('[data-observed-result]')
  const days = Number(button.dataset.observedDays) as Range
  if (!section || !out || !ranges.includes(days) || !desktop) return
  let scope: Scope
  try { scope = JSON.parse(section.dataset.observedScope ?? '') } catch { return }
  const proxy = currentProxy()
  const run = String(Number(section.dataset.observedRequest ?? '0') + 1)
  section.dataset.observedRequest = run
  for (const option of section.querySelectorAll('[data-observed-days]')) option.setAttribute('aria-pressed', String(option === button))
  out.textContent = 'Reading local history…'
  const isCurrent = () => out.isConnected && section.dataset.observedRequest === run && currentProxy() === proxy
  try {
    const points = await native.localMarketObservations({ ...scope, proxy, days })
    if (isCurrent()) out.innerHTML = renderObservedPlot(points, days, scope.denomination)
  } catch {
    if (isCurrent()) out.textContent = 'Local history could not be read. The price board has not changed.'
  }
}
