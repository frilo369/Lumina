import { native, desktop } from './native'

const startUrl = 'https://poe.ninja/poe2/economy'
const slotId = 'overlay-economy-slot'
type Mode = 'show' | 'hide' | 'close'
type Bounds = { x: number; y: number; width: number; height: number }

let observer: ResizeObserver | undefined
let raf = 0
let requested = ''
let serial = Promise.resolve()
let failed = false
let currencyUrl: string | undefined
let pendingSection: 'economy' | 'menu' | undefined
let pendingAction: 'back' | 'reload' | 'focus-search' | undefined
let active = false
let attachedRoot: HTMLElement | null = null
let lastUrl = startUrl

function setStatus(message: string) {
  const node = document.getElementById('overlay-economy-status')
  if (node) node.textContent = message
  const actions = document.getElementById('overlay-economy-fallback')
  if (actions) actions.hidden = !failed
}

export function currentOverlayNinjaUrl() {
  return currencyUrl ?? lastUrl
}

export function queueOverlayNinjaCurrency(url: string | undefined) {
  if (!desktop) return
  currencyUrl = url
  lastUrl = url ?? startUrl
  pendingSection = url ? undefined : 'economy'
  failed = false
  setStatus('Loading poe.ninja…')
  requested = ''
  queue()
}

export function sendOverlayNinjaSection(section: 'economy' | 'menu') {
  if (!desktop) return
  pendingSection = section
  if (section === 'economy') {
    currencyUrl = undefined
    lastUrl = startUrl
  }
  failed = false
  requested = ''
  setStatus('Loading poe.ninja…')
  queue()
}

export function sendOverlayNinjaAction(action: 'back' | 'reload' | 'focus-search') {
  if (!desktop || !active) return Promise.resolve(false)
  if (failed) {
    if (action === 'reload') {
      failed = false
      requested = ''
      setStatus('Loading poe.ninja…')
      queue()
    }
    return Promise.resolve(false)
  }
  if (raf !== 0 || !requested || requested.startsWith('["hide"')) {
    pendingAction = action
    queue()
    return Promise.resolve(true)
  }
  return new Promise<boolean>(resolve => {
    serial = serial.then(async () => {
      if (!active || failed) {
        resolve(false)
        return
      }
      try {
        await native.overlayEconomyPanel({ mode: 'section', section: action })
        resolve(true)
      } catch {
        resolve(false)
      }
    })
  })
}

function send(mode: Mode, bounds?: Bounds) {
  const direct = mode === 'show' ? currencyUrl : undefined
  const key = JSON.stringify([mode, bounds, direct])
  if (key === requested) return
  requested = key
  serial = serial.then(async () => {
    if (requested !== key) return
    try {
      await native.overlayEconomyPanel({ mode, bounds, currencyUrl: direct })
      if (direct && currencyUrl === direct) {
        lastUrl = direct
        currencyUrl = undefined
      }
    } catch {
      if (mode !== 'show' || key !== requested) return
      failed = true
      setStatus('PoE Ninja could not open inside the overlay. Open it in your browser or use Converter & Offline.')
      await native.overlayEconomyPanel({ mode: 'hide' }).catch(() => undefined)
    }
  })
}

function hasBlockingPopup(root: HTMLElement) {
  if (root.querySelector('dialog[open], .overlay-history-menu')) return true
  try {
    return Boolean(root.querySelector('#hud-keys:popover-open'))
  } catch {
    return false
  }
}

function sync() {
  raf = 0
  if (!desktop) return
  const root = attachedRoot
  const slot = root?.querySelector<HTMLElement>('#' + slotId)
  if (!active || !root || !slot || failed || document.hidden || hasBlockingPopup(root)) {
    send('hide')
    return
  }
  const rect = slot.getBoundingClientRect()
  const x = Math.ceil(Math.max(0, rect.left))
  const y = Math.ceil(Math.max(0, rect.top))
  const width = Math.floor(Math.min(innerWidth, rect.right)) - x
  const height = Math.floor(Math.min(innerHeight, rect.bottom)) - y
  if (width < 48 || height < 48) {
    send('hide')
    return
  }
  send('show', { x, y, width, height })
  const section = pendingSection
  const action = pendingAction
  pendingAction = undefined
  if (!section && !action) return
  const key = requested
  serial = serial.then(async () => {
    if (key !== requested || failed || !active) return
    if (section && section === pendingSection) {
      try {
        await native.overlayEconomyPanel({ mode: 'section', section })
        if (pendingSection === section) pendingSection = undefined
      } catch {
        if (pendingSection !== section || key !== requested || !active) return
        failed = true
        setStatus('PoE Ninja could not open inside the overlay. Open it in your browser or use Converter & Offline.')
        send('hide')
        return
      }
    }
    if (action && !failed && active && key === requested) {
      await native.overlayEconomyPanel({ mode: 'section', section: action }).catch(() => undefined)
    }
  })
}

function queue() {
  if (!raf && desktop) raf = requestAnimationFrame(sync)
}

export function hideOverlayEconomyWeb() {
  active = false
  currencyUrl = undefined
  pendingSection = undefined
  pendingAction = undefined
  if (raf) {
    cancelAnimationFrame(raf)
    raf = 0
  }
  window.removeEventListener('resize', queue)
  document.removeEventListener('visibilitychange', queue)
  document.removeEventListener('toggle', queue, true)
  observer?.disconnect()
  observer = undefined
  if (desktop) send('hide')
}

export function mountOverlayEconomyWeb(
  root: HTMLElement,
  options: { active: boolean; currencyUrl?: string },
) {
  attachedRoot = root
  if (!desktop) return
  window.removeEventListener('resize', queue)
  document.removeEventListener('visibilitychange', queue)
  document.removeEventListener('toggle', queue, true)
  observer?.disconnect()
  observer = undefined
  const wasActive = active
  active = options.active
  if (active && !wasActive) {
    failed = false
    requested = ''
  }
  if (options.currencyUrl) {
    if (options.currencyUrl !== currencyUrl) requested = ''
    currencyUrl = options.currencyUrl
    lastUrl = options.currencyUrl
    pendingSection = undefined
    failed = false
  }
  const slot = root.querySelector<HTMLElement>('#' + slotId)
  if (!active || !slot) {
    send('hide')
    return
  }
  if (failed) {
    setStatus('PoE Ninja could not open inside the overlay. Open it in your browser or use Converter & Offline.')
    send('hide')
    return
  }
  observer = new ResizeObserver(queue)
  observer.observe(slot)
  window.addEventListener('resize', queue)
  document.addEventListener('visibilitychange', queue)
  document.addEventListener('toggle', queue, true)
  queue()
}

export function refreshOverlayEconomyBounds() {
  queue()
}
