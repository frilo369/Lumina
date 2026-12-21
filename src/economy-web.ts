import { invoke } from '@tauri-apps/api/core'
import { desktop, native } from './native'
import './economy-web.css'

const website = 'https://poe.ninja/poe2/economy'
const slotId = 'economy-web-slot'
type Mode = 'show' | 'hide' | 'close'
type Bounds = { x: number; y: number; width: number; height: number }

export function economyWebPage() {
  return '<section class="poe-ninja-workspace" aria-label="PoE Ninja" data-no-poe-terms>' +
    '<div id="' + slotId + '" class="economy-web-slot" aria-label="poe.ninja website">' +
    '<p id="economy-web-status" role="status">' +
    (desktop ? 'Loading poe.ninja…' : 'Open PoE Ninja in the Lumina Windows app.') +
    '</p><button class="button" type="button" id="economy-web-retry" hidden>Retry</button>' +
    '<button class="button" type="button" id="economy-web-fallback" hidden>Open poe.ninja in browser</button>' +
    '</div></section>'
}
let observer: ResizeObserver | undefined
let dialogs: MutationObserver | undefined
let raf = 0
let requested = ''
let serial = Promise.resolve()
let previousSlot: HTMLElement | null = null
let failed = false
let parking = false
let currencyUrl: string | undefined
let pendingSection: { name: string } | undefined

export async function activateNinjaCurrency(url: string, copySequence: number) {
  try {
    await invoke('economy_panel', { mode: 'activate-currency', currencyUrl: url, copySequence })
    return true
  } catch (error) {
    if (String(error) === 'Currency copy is no longer current.') return false
    throw error
  }
}
export function queueNinjaCurrency(url: string | undefined) {
  if (!desktop) return
  // A parked webview can still be showing a different item or the passive tree.
  // Without an exact match, explicitly return to the economy landing page.
  pendingSection = url ? undefined : { name: 'economy' }
  currencyUrl = url
  failed = false
  status('Loading poe.ninja…')
  requested = ''
  queue()
}
function status(message: string) {
  const node = document.getElementById('economy-web-status')
  if (node) node.textContent = message
  const retry = document.getElementById('economy-web-retry')
  if (retry) retry.hidden = !failed
  const fallback = document.getElementById('economy-web-fallback')
  if (fallback) fallback.hidden = !failed
}

function send(mode: Mode, bounds?: Bounds) {
  const direct = mode === 'show' ? currencyUrl : undefined
  const key = JSON.stringify([mode, bounds, direct])
  if (key === requested) return
  requested = key
  serial = serial.then(async () => {
    if (requested !== key) return
    try {
      await invoke('economy_panel', { mode, bounds, currencyUrl: direct })
      if (direct && currencyUrl === direct) currencyUrl = undefined
    } catch {
      if (mode !== 'show' || key !== requested) return
      failed = true
      status('PoE Ninja could not open here. You can open it in your browser.')
      await invoke('economy_panel', { mode: 'close' }).catch(() => undefined)
    }
  })
}

function sync() {
  raf = 0
  const slot = document.getElementById(slotId)
  if (!slot || parking) return
  if (failed || document.querySelector('dialog[open], .shell-mobile-menu[open]') || document.hidden) {
    send('hide')
    return
  }
  const rect = slot.getBoundingClientRect()
  const main = document.querySelector('main#main')?.getBoundingClientRect()
  if (!main) return
  const x = Math.ceil(Math.max(0, main.left, rect.left))
  const y = Math.ceil(Math.max(0, main.top, rect.top))
  const width = Math.floor(Math.min(innerWidth, main.right, rect.right)) - x
  const height = Math.floor(Math.min(innerHeight, main.bottom, rect.bottom)) - y
  if (width < 48 || height < 48) return send('hide')
  send('show', { x, y, width, height })
  const section = pendingSection
  if (!section) return
  const key = requested
  serial = serial.then(async () => {
    if (section !== pendingSection || key !== requested || failed) return
    try {
      await invoke<void>('economy_panel', { mode: 'section', section: section.name })
      if (pendingSection === section) pendingSection = undefined
    } catch {
      if (pendingSection !== section || key !== requested) return
      // The native child sits above the WebView containing the recovery button.
      failed = true
      status('PoE Ninja could not open here. You can open it in your browser.')
      send('hide')
    }
  })
}

function queue() {
  if (!raf) raf = requestAnimationFrame(sync)
}

export async function parkEconomyWeb() {
  if (!desktop) return
  pendingSection = undefined
  parking = true
  currencyUrl = undefined
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  requested = ''
  const operation = serial.then(() => invoke<void>('economy_panel', { mode: 'park' }))
  serial = operation.catch(() => undefined)
  try { await operation } catch (error) { parking = false; queue(); throw error }
}

export function mountEconomyWeb(root: HTMLElement) {
  const slot = root.querySelector<HTMLElement>('#' + slotId)
  if (previousSlot === slot) return
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  observer?.disconnect()
  dialogs?.disconnect()
  window.removeEventListener('resize', queue)
  window.removeEventListener('scroll', queue, true)
  document.removeEventListener('visibilitychange', queue)
  const wasOpen = previousSlot !== null
  const wasParking = parking
  parking = false
  previousSlot = slot
  if (!slot) {
    pendingSection = undefined
    currencyUrl = undefined
    failed = false
    if (wasOpen && desktop && !wasParking) send('hide')
    return
  }
  root.querySelector('#economy-web-fallback')?.addEventListener('click', () => {
    void Promise.resolve(native.reference(currencyUrl ?? website)).catch(() => status('Could not open poe.ninja in your browser.'))
  })
  if (!desktop) return
  root.querySelector('#economy-web-retry')?.addEventListener('click', () => {
    if (parking || !failed) return
    failed = false
    requested = ''
    status('Loading poe.ninja…')
    queue()
  })
  root.querySelectorAll<HTMLElement>('[data-poe-ninja]').forEach(button => {
    button.addEventListener('click', () => {
      const section = button.dataset.poeNinja
      if (parking || !section) return
      pendingSection = { name: section }
      currencyUrl = undefined
      const mobileMenu = button.closest<HTMLDetailsElement>('.shell-mobile-menu')
      if (mobileMenu) mobileMenu.open = false
      if (failed) {
        failed = false
        requested = ''
        status('Loading poe.ninja…')
      }
      queue()
    })
  })
  if (failed) status('PoE Ninja could not open here. You can open it in your browser.')
  observer = new ResizeObserver(queue)
  observer.observe(slot)
  dialogs = new MutationObserver(queue)
  dialogs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
  window.addEventListener('resize', queue)
  window.addEventListener('scroll', queue, true)
  document.addEventListener('visibilitychange', queue)
  queue()
}
