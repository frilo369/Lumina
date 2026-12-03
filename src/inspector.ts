import { desktop, listenNative, native, type Inspection, type ZoneUpdate } from './native'
import { readState, type AppState } from './state'
import { overlayBody, overlayCatalog, overlayCurrencyCopy, overlayCurrencyPrices, overlayPrice, switchOverlayBaseline, type OverlayInsight, type OverlayTab } from './overlay'
import { readPreferences, type EconomySnapshot } from './intelligence'
import { notify } from './toast'
import type { BaselineSlot } from './gear'

const root = document.querySelector<HTMLDivElement>('#app')!
let inspection: Inspection | null = null
let saved: AppState | undefined
let tab: OverlayTab = 'item'
let insight: OverlayInsight | undefined
let pullSerial = 0
let comparisonSlot: BaselineSlot | undefined
let zone: ZoneUpdate = { revision: 0, name: null }
let currency: EconomySnapshot | null | undefined
let currencyRequested = false

document.body.classList.add('overlay-mode')

function render() {
  root.innerHTML = overlayBody(inspection?.text ?? null, tab, zone.name, saved, insight, comparisonSlot, desktop ? currency : null)
}

async function loadCurrency() {
  if (currencyRequested) return
  currencyRequested = true
  const serial = pullSerial
  const { proxy, league } = readPreferences()
  const result = proxy && league ? await native.marketSnapshot(proxy, league, 'Currency', false).catch(() => null) : null
  if (serial !== pullSerial) return
  currency = result?.league === league && result.category === 'Currency' ? result : null
  const panel = document.getElementById('overlay-currency-prices')
  if (panel) panel.innerHTML = overlayCurrencyPrices(currency)
}

async function pull() {
  const serial = ++pullSerial
  const capture = await native.readInspection()
  if (serial !== pullSerial) return
  inspection = capture
  insight = undefined
  comparisonSlot = undefined
  currency = undefined
  currencyRequested = false
  if (!capture) {
    saved = undefined
    root.replaceChildren()
    return
  }
  if (capture.zone.revision > zone.revision) zone = capture.zone
  tab = 'item'
  saved = readState()
  render()
  await native.showInspection(capture.id)
  if (!capture.text || serial !== pullSerial) return
  const { loadItem } = await import('./item-insight')
  if (serial !== pullSerial) return
  const result = await loadItem(capture.text, readPreferences())
  if (serial !== pullSerial || !result) return
  insight = result
  if (tab === 'item') {
    document.getElementById('overlay-price')!.innerHTML = overlayPrice(insight)
    document.getElementById('overlay-catalog')!.innerHTML = overlayCatalog(insight)
  }
  const currencyCopy = document.getElementById('overlay-currency-copy')
  if (currencyCopy) currencyCopy.innerHTML = overlayCurrencyCopy(capture.text, insight)
}

function act(name: string) {
  const [action, target] = name.split(':')
  if (action === 'overlay-baseline' && saved) {
    comparisonSlot = switchOverlayBaseline(root, inspection?.text ?? null, saved, target) ?? comparisonSlot
    return
  }
  if (action === 'reference') {
    const url = decodeURIComponent(target)
    return desktop ? Promise.resolve(native.reference(url)).then(() => native.dismiss()) : native.reference(url)
  }
  switch (name) {
    case 'overlay-tab:item': case 'overlay-tab:currency': case 'overlay-tab:field': case 'overlay-tab:build':
      tab = target as OverlayTab
      render()
      root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')?.focus({ preventScroll: true })
      if (tab === 'currency' && desktop) return loadCurrency()
      return
    case 'overlay-page:exchange': return desktop ? native.openPanel('exchange') : location.assign('/?page=exchange')
    case 'overlay-page:guides': return desktop ? native.openPanel('guides') : location.assign('/?page=guides')
    case 'overlay-page:builds': return desktop ? native.openPanel('builds') : location.assign('/?page=builds')
    case 'overlay-workbench': if (desktop && inspection?.text) return native.workbench(inspection.text, comparisonSlot); return
    case 'close-overlay': return desktop ? native.dismiss() : root.replaceChildren()
  }
}

root.addEventListener('click', event => {
  const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action
  if (!action) return
  void Promise.resolve(act(action)).catch(error => notify(String(error)))
})

if (desktop) {
  const safePull = () => { void pull().catch(error => notify(String(error))) }
  void Promise.all([
    listenNative<void>('inspection-changed', safePull),
    listenNative<ZoneUpdate>('overlay-zone', update => {
      if (update.revision <= zone.revision) return
      zone = update
      if (inspection && tab === 'field') render()
    }),
  ]).then(safePull).catch(error => notify(String(error)))
} else render()
