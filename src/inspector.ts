import { desktop, listenNative, native, type Inspection } from './native'
import { readState, type AppState } from './state'
import { overlayBody, overlayCatalog, overlayPrice, switchOverlayBaseline, type OverlayInsight, type OverlayTab } from './overlay'
import { readPreferences } from './intelligence'
import { notify } from './toast'
import type { BaselineSlot } from './gear'

const root = document.querySelector<HTMLDivElement>('#app')!
let inspection: Inspection | null = null
let saved: AppState | undefined
let tab: OverlayTab = 'item'
let insight: OverlayInsight | undefined
let pullSerial = 0
let comparisonSlot: BaselineSlot | undefined

document.body.classList.add('overlay-mode')

function render() {
  root.innerHTML = overlayBody(inspection?.text ?? null, tab, inspection?.zone ?? null, saved, insight, comparisonSlot)
}

async function pull() {
  const serial = ++pullSerial
  const capture = await native.readInspection()
  if (serial !== pullSerial) return
  inspection = capture
  insight = undefined
  comparisonSlot = undefined
  if (!capture) {
    saved = undefined
    root.replaceChildren()
    return
  }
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
    case 'overlay-tab:item': case 'overlay-tab:field': case 'overlay-tab:build':
      tab = target as OverlayTab
      render()
      root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')?.focus({ preventScroll: true })
      return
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
    listenNative<string | null>('overlay-zone', zone => {
      if (!inspection) return
      inspection.zone = zone
      if (tab === 'field') render()
    }),
  ]).then(safePull).catch(error => notify(String(error)))
} else render()
