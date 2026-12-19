import { invoke } from '@tauri-apps/api/core'
import { desktop } from './native'
import { e, icon } from './ui'
import './pob-workspace.css'

type Bounds = { x: number; y: number; width: number; height: number }
let selected: HTMLElement | null = null
let observer: ResizeObserver | undefined
let dialogs: MutationObserver | undefined
let dpiQuery: MediaQueryList | undefined
let dpiListener: (() => void) | undefined
let frame = 0
let desired = ''
let serial = Promise.resolve()
let attached = false
let failed = false
let explanation = 'Starting Path of Building 2…'

export function pobWorkspace(canRetryPreview = false) {
  return (desktop ? '<div class="pob-native-toolbar" role="group" aria-label="Lumina Build Planner tools">' +
    '<button type="button" class="button primary pob-native-import-btn" data-action="pob-import-character" title="Start a new build and import your in-game PoE2 character (passives, jewels, gear, skills, and quests)">' +
    icon('shield', 15) + 'Import in-game character</button>' +
    '<button type="button" class="button" data-action="pob-price-equipped">Compare equipped base</button>' +
    '<button type="button" class="button" data-action="pob-price-copied" title="Open a copied game item or compare a verified PoB2 base. This does not edit the build or start a Trade query.">' +
    icon('market', 15) + 'Price copied item</button>' +
    (canRetryPreview ? '<button type="button" class="button" data-action="pob-retry-price-preview" title="Send the currently inspected game item again without writing the build or searching Trade">Retry item preview</button>' : '') +
    '<button type="button" class="button" data-action="pob-import-swap">' + icon('compare', 15) + 'Import swap results</button>' +
    '<button type="button" class="button" data-action="pob-import-swap-clipboard">Import from clipboard</button></div>' : '') +
    '<section class="pob-native-workspace" id="pob-native-workspace" aria-label="Path of Building 2">' +
    '<div class="pob-native-message">' +
      '<h1>Path of Building 2</h1>' +
      '<p role="status" id="pob-native-status">' + e(desktop ? explanation : 'Open this workspace in Lumina for Windows.') + '</p>' +
      '<button type="button" class="button primary" id="pob-native-retry"' + (failed ? '' : ' hidden') + '>Retry</button>' +
    '</div>' +
  '</section>'
}
export function setPobWorkspaceProgress(message: string) {
  if (!attached && !failed) paint(message)
}
function paint(message: string, error = false) {
  explanation = message
  failed = error
  const label = document.getElementById('pob-native-status')
  if (label) label.textContent = message
  const retry = document.getElementById('pob-native-retry')
  if (retry) retry.hidden = !failed
}
function queue() { if (!frame) frame = requestAnimationFrame(sync) }
function sync() {
  frame = 0
  let bounds: Bounds | null = null
  if (selected && !document.hidden && !document.querySelector('dialog[open], .shell-mobile-menu[open]') && !failed) {
    const r = selected.getBoundingClientRect()
    const scale = devicePixelRatio || 1
    const x = Math.max(0, Math.ceil(r.left * scale))
    const y = Math.max(0, Math.ceil(r.top * scale))
    const width = Math.floor(Math.min(innerWidth, r.right) * scale) - x
    const height = Math.floor(Math.min(innerHeight, r.bottom) * scale) - y
    if (width >= 240 && height >= 180) bounds = { x, y, width, height }
    else if (!failed) paint('Resize Lumina larger to display Path of Building 2.')
  }
  const key = JSON.stringify(bounds)
  if (key === desired) return
  desired = key
  serial = serial.then(async () => {
    if (key !== desired) return
    if (!bounds) {
      if (attached) await invoke('update_pob_editor_host', { bounds: null }).catch(() => undefined)
      return
    }
    try {
      if (!attached) {
        paint('Loading the editor and passive tree…')
        await invoke('open_pob_editor_host', { bounds })
        attached = true
      }
      // The player can leave, resize, or open a dialog during a cold start.
      if (key !== desired || !selected) return
      await invoke('update_pob_editor_host', { bounds })
      if (key === desired && selected) paint('')
    } catch (error) {
      await invoke('update_pob_editor_host', { bounds: null }).catch(() => undefined)
      attached = false
      if (selected && key === desired) paint(String(error), true)
    }
  })
}
function watchDpi() {
  if (dpiQuery && dpiListener) dpiQuery.removeEventListener('change', dpiListener)
  dpiQuery = undefined
  dpiListener = undefined
  if (!selected || typeof matchMedia !== 'function') return
  const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
  const onChange = () => {
    watchDpi()
    queue()
  }
  dpiQuery = mq
  dpiListener = onChange
  mq.addEventListener('change', onChange)
}

export function mountPobWorkspace(root: HTMLElement) {
  const next = root.querySelector<HTMLElement>('#pob-native-workspace')
  if (!desktop || next === selected) return
  selected = next
  observer?.disconnect()
  dialogs?.disconnect()
  if (dpiQuery && dpiListener) dpiQuery.removeEventListener('change', dpiListener)
  dpiQuery = undefined
  dpiListener = undefined
  window.removeEventListener('resize', queue)
  window.removeEventListener('scroll', queue, true)
  document.removeEventListener('visibilitychange', queue)
  if (!selected) { sync(); return }
  root.querySelector('#pob-native-retry')?.addEventListener('click', () => {
    desired = ''
    paint('Starting Path of Building 2…')
    queue()
  })
  observer = new ResizeObserver(queue)
  observer.observe(selected)
  dialogs = new MutationObserver(queue)
  dialogs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
  watchDpi()
  window.addEventListener('resize', queue)
  window.addEventListener('scroll', queue, true)
  document.addEventListener('visibilitychange', queue)
  queue()
}
