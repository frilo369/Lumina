import '@fontsource-variable/figtree'
import '@fontsource/cinzel/500.css'
import '@fontsource/cinzel/600.css'
import './styles.css'
import './controls.css'
import './price-desk.css'
import './price-breakdown.css'
import './drop-compare.css'
import './ui-readability.css'
import './hud.css'
import { observePoeTermColors } from './poe-terms'
import { formatRunTime } from './map-runs'

if (!customElements.get('lumina-timer')) customElements.define('lumina-timer', class extends HTMLElement {
  private interval?: number
  connectedCallback() {
    const start = Number(this.dataset.start)
    const tick = () => {
      if (!document.hidden) this.textContent = formatRunTime(Date.now() - start)
    }
    tick()
    this.interval = window.setInterval(tick, 1000)
  }
  disconnectedCallback() { window.clearInterval(this.interval) }
})

function showError(error: unknown) {
  const message = document.createElement('p')
  message.className = 'callout'
  message.setAttribute('role', 'alert')
  message.textContent = 'Lumina could not load this window. Quit Lumina and open it again.'
  document.getElementById('app')?.replaceChildren(message)
  console.error(error)
}

const app = document.getElementById('app')
if (app) observePoeTermColors(app)

// Keep both imports in separate branches so Vite only preloads the selected window's modules.
if (new URLSearchParams(location.search).get('view') === 'overlay') void import('./inspector').catch(showError)
else void import('./main').catch(showError)
