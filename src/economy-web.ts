import { invoke } from '@tauri-apps/api/core'
import { desktop, native } from './native'
import './economy-web.css'

const solvedAccount = `
  <dialog id="solved-account" aria-labelledby="solved-account-title">
    <form method="dialog">
      <h2 id="solved-account-title">SolvedExile account</h2>
      <p>Use your Path of Exile email and password on <strong>www.pathofexile.com</strong> inside this tab. Review the permissions to return to SolvedExile.</p>
      <button class="button primary" value="signin">Continue with Path of Exile</button>
      <p>Choose <strong>Import my character</strong> in the planner, select your PoE 2 character, then use <strong>Save</strong> to name your cloud build.</p>
      <button class="button" value="characters">Link character access</button>
      <p>Use this if you’re signed in but still need to connect your PoE account for imports.</p>
      <p class="callout">Both actions reload the planner. Save first or use Share → Download .build to keep a local copy.</p>
      <button class="button" value="cancel" autofocus>Back to planner</button>
    </form>
  </dialog>`

type Bounds = { x: number; y: number; width: number; height: number }
type Site = {
  id: 'solved' | 'economy' | 'craft'
  name: string
  website: string
  attribute: string
}

export const solvedWeb = webPanel({
  id: 'solved', name: 'SolvedExile', website: 'https://app.solvedexile.com/poe2', attribute: 'data-solved',
})
export const craftWeb = webPanel({
  id: 'craft', name: 'Craft of Exile', website: 'https://www.craftofexile.com/?game=poe2', attribute: 'data-craft-web',
})
export const ninjaWeb = webPanel({
  id: 'economy', name: 'PoE Ninja', website: 'https://poe.ninja/poe2/economy', attribute: 'data-poe-ninja',
})

// Each child owns its pending actions and visibility queue, even while parked.
// Only the dashboard renders the host. No scripts or frames from the site run here.
function webPanel({ id, name, website, attribute }: Site) {
  const prefix = id + '-web-'
  const command = id + '_panel'
  const siteClass = id === 'economy' ? 'poe-ninja-workspace' : id === 'solved' ? 'solved-workspace' : 'craft-web-workspace'
  const loading = 'Loading ' + name + '…'
  const unavailable = name + ' could not open here. You can retry or open it in your browser.'
  let observer: ResizeObserver | undefined
  let dialogs: MutationObserver | undefined
  let raf = 0
  let requested = ''
  let serial = Promise.resolve()
  let slot: HTMLElement | null = null
  let host = ''
  function displayHost(value: string) {
    host = value
    if (id === 'economy') return
    const hostClass = id === 'solved' ? '.solved-host' : '.craft-web-host'
    document.querySelectorAll<HTMLElement>(hostClass).forEach(label => { label.textContent = value })
    document.querySelectorAll<HTMLElement>('[data-nav="' + id + '"]').forEach(button => {
      button.title = value ? name + ' · ' + value : name
    })
  }
  let failed = false
  let parking = false
  let currencyUrl: string | undefined
  let pendingSection: { name: string } | undefined

  function page() {
    return '<section class="web-workspace ' + siteClass + '" aria-label="' + name + '" data-no-poe-terms>' +
      '<div id="' + prefix + 'slot" class="economy-web-slot">' +
      '<p id="' + prefix + 'status" class="web-panel-status" role="status">' +
      (desktop ? loading : 'Open ' + name + ' in the Lumina Windows app.') +
      '</p><button class="button" type="button" id="' + prefix + 'retry" hidden>Retry</button>' +
      '<button class="button web-panel-fallback" type="button" id="' + prefix + 'fallback" hidden>Open ' + name + ' in browser</button>' +
      '</div>' + (id === 'solved' ? solvedAccount : '') + '</section>'
  }

  function currency(url: string | undefined) {
    if (!desktop || id !== 'economy') return
    // A parked view can still be showing a different item or the passive tree.
    pendingSection = url ? undefined : { name: 'economy' }
    currencyUrl = url
    retry()
  }

  function status(message: string) {
    const label = slot?.querySelector('.web-panel-status')
    if (label && label.textContent !== message) label.textContent = message
    slot?.querySelectorAll('button').forEach(button => { button.hidden = !failed })
  }

  function retry() {
    failed = false
    status(loading)
    requested = ''
    queue()
  }

  function send(mode: 'show' | 'hide', bounds?: Bounds) {
    const direct = mode === 'show' ? currencyUrl : undefined
    const key = JSON.stringify([mode, bounds, direct])
    if (key === requested) return
    requested = key
    serial = serial.then(async () => {
      if (requested !== key) return
      try {
        await invoke(command, direct ? { mode, bounds, currencyUrl: direct } : { mode, bounds })
        if (direct && currencyUrl === direct) currencyUrl = undefined
      } catch {
        if (mode !== 'show' || key !== requested) return
        failed = true
        status(unavailable)
        // Preserve a live build on a transient resize or reparent error.
        await invoke(command, { mode: 'hide' }).catch(() => undefined)
      }
    })
  }

  function sync() {
    raf = 0
    if (!slot || parking) return
    if (failed || document.querySelector('dialog[open], .shell-mobile-menu[open]') || document.hidden) {
      return send('hide')
    }
    const rect = slot.getBoundingClientRect()
    const main = slot.closest('main')?.getBoundingClientRect()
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
        await invoke<void>(command, { mode: 'section', section: section.name })
        if (pendingSection === section) pendingSection = undefined
      } catch {
        if (pendingSection !== section || key !== requested) return
        failed = true
        status(unavailable)
        send('hide')
      }
    })
  }

  function queue() {
    if (!raf && !parking) raf = requestAnimationFrame(sync)
  }

  async function park() {
    pendingSection = undefined
    parking = true
    currencyUrl = undefined
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    requested = ''
    const operation = serial.then(() => invoke<void>(command, { mode: 'park' }))
    serial = operation.catch(() => undefined)
    try {
      await operation
    } catch (error) {
      parking = false
      queue()
      throw error
    }
    parking = false
  }

  function openBrowser() {
    void Promise.resolve(native.reference(currencyUrl ?? website)).catch(() => {
      failed = true
      status('Could not open ' + name + ' in your browser.')
      queue()
    })
  }

  function mount(root: HTMLElement) {
    const next = root.querySelector<HTMLElement>('#' + prefix + 'slot')
    if (slot === next) return
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    observer?.disconnect()
    dialogs?.disconnect()
    window.removeEventListener('resize', queue)
    window.removeEventListener('scroll', queue, true)
    document.removeEventListener('visibilitychange', queue)
    slot = next
    if (!slot) {
      pendingSection = undefined
      currencyUrl = undefined
      failed = false
      if (desktop && requested && !parking) send('hide')
      return
    }
    if (!desktop) {
      root.querySelectorAll<HTMLButtonElement>('[' + attribute + ']').forEach(button => {
        button.disabled = true
      })
      return
    }
    if (id === 'solved' || id === 'craft') displayHost(host)
    slot.querySelector('#' + prefix + 'fallback')?.addEventListener('click', openBrowser)
    slot.querySelector('#' + prefix + 'retry')?.addEventListener('click', () => {
      if (!parking && failed) retry()
    })
    function navigate(section: string) {
      pendingSection = { name: section }
      currencyUrl = undefined
      if (failed) retry()
      else queue()
    }
    const account = id === 'solved' ? root.querySelector<HTMLDialogElement>('#solved-account') : null
    account?.addEventListener('close', () => {
      if (!account.isConnected || parking) return
      if (account.returnValue === 'signin' || account.returnValue === 'characters') navigate(account.returnValue)
    })
    root.querySelectorAll<HTMLElement>('[' + attribute + ']').forEach(button => {
      button.addEventListener('click', () => {
        const section = button.getAttribute(attribute)
        if (parking || !section) return
        if (section === 'account' && account) {
          account.returnValue = ''
          account.showModal()
          return
        }
        navigate(section)
      })
    })
    if (failed) status(unavailable)
    observer = new ResizeObserver(queue)
    observer.observe(slot)
    dialogs = new MutationObserver(queue)
    dialogs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    window.addEventListener('resize', queue)
    window.addEventListener('scroll', queue, true)
    document.addEventListener('visibilitychange', queue)
    queue()
  }

  return { name, page, mount, park, currency, displayHost }
}
