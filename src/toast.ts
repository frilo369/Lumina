export interface ToastOptions {
  scope?: 'price-check'
  success?: boolean
  actionLabel?: string
  onAction?: () => void
  durationMs?: number
}

const timers = new Map<string, number>()

function showTopLayer(el: HTMLElement) {
  try {
    el.setAttribute('popover', 'manual')
    const pop = el as HTMLElement & { showPopover?: () => void; hidePopover?: () => void; matches?: (s: string) => boolean }
    if (typeof pop.showPopover === 'function') {
      try {
        if (el.matches(':popover-open')) pop.hidePopover?.()
        pop.showPopover()
      } catch { pop.showPopover() }
    }
  } catch { /* fallback to z-index */ }
}

function hideToast(el: HTMLElement) {
  const tid = timers.get(el.id)
  if (tid !== undefined) {
    window.clearTimeout(tid)
    timers.delete(el.id)
  }
  el.className = 'toast hidden' + (el.id === 'toast-secondary' ? ' is-secondary' : '')
  try {
    const pop = el as HTMLElement & { hidePopover?: () => void }
    if (typeof pop.hidePopover === 'function') pop.hidePopover()
  } catch { /* ignore */ }
}

export function dismissNotices(scope: NonNullable<ToastOptions['scope']>) {
  for (const id of timers.keys()) {
    const el = document.getElementById(id)
    if (el?.dataset.scope === scope) hideToast(el)
  }
}

function ensureToast(id: string) {
  let toast = document.getElementById(id)
  if (!toast) {
    toast = document.createElement('div')
    toast.id = id
    toast.setAttribute('role', 'status')
    toast.setAttribute('aria-live', 'polite')
    document.body.append(toast)
  }
  return toast
}

export function notify(message: string, successOrOptions: boolean | ToastOptions = false) {
  const options: ToastOptions = typeof successOrOptions === 'boolean' ? { success: successOrOptions } : successOrOptions
  const hasAction = Boolean(options.actionLabel && options.onAction)
  const primary = document.getElementById('toast')
  const actionActive = Boolean(primary && primary.classList.contains('has-action') && !primary.classList.contains('hidden'))
  const targetId = !hasAction && actionActive ? 'toast-secondary' : 'toast'
  const toast = ensureToast(targetId)

  toast.dataset.scope = options.scope ?? ''
  toast.innerHTML = ''
  const text = document.createElement('span')
  text.className = 'toast-text'
  text.textContent = message
  toast.append(text)

  if (hasAction && options.actionLabel && options.onAction) {
    const actionBtn = document.createElement('button')
    actionBtn.type = 'button'
    actionBtn.className = 'button toast-action'
    actionBtn.textContent = options.actionLabel
    actionBtn.addEventListener('click', () => {
      hideToast(toast)
      options.onAction?.()
    })
    toast.append(actionBtn)
  }

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'icon-button toast-dismiss'
  closeBtn.setAttribute('aria-label', 'Dismiss notice')
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => hideToast(toast))
  toast.append(closeBtn)

  toast.className = 'toast' +
    (targetId === 'toast-secondary' ? ' is-secondary' : '') +
    (options.success ? ' successful' : '') +
    (hasAction ? ' has-action' : '')
  showTopLayer(toast)

  const prevTimer = timers.get(targetId)
  if (prevTimer !== undefined) window.clearTimeout(prevTimer)
  const duration = options.durationMs ?? (hasAction ? 8000 : 4500)
  timers.set(targetId, window.setTimeout(() => hideToast(toast), duration))
}
