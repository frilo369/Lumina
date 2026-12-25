from pathlib import Path
import argparse
import runpy

from playwright.sync_api import sync_playwright

BASE_BRIDGE = runpy.run_path(str(Path(__file__).with_name("check-price-desk.py")))["BRIDGE"]
READ_BRIDGE = """
const bridgeInvoke = window.__TAURI_INTERNALS__.invoke
window.pendingReads = []
window.captureReading = false
window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
  if (cmd === 'read_inspection' && window.captureReading) {
    return new Promise((resolve, reject) => window.pendingReads.push({
      success: () => resolve(bridgeInvoke(cmd, args)),
      // Snapshot the clipboard text at the time of the request.
      snapshot: window.nextItem,
      reject
    }))
  }
  return bridgeInvoke(cmd, args)
}
window.completeRead = index => {
  const read = window.pendingReads[index]
  const latest = window.nextItem
  window.nextItem = read.snapshot
  read.success()
  window.nextItem = latest
}
"""


def check_market(context, base):
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(script=BASE_BRIDGE + """
    const key = 'lumina.intelligence.v1'
    localStorage.setItem(key, JSON.stringify({league:'', autoPriceCheck:false, proxy:'https://economy.example'}))
    const invokeBase = window.__TAURI_INTERNALS__.invoke
    window.online = []
    window.cacheReads = 0
    window.__TAURI_INTERNALS__.invoke = async (cmd,args) => {
      if (cmd === 'overlay_market_bundle') {
        cacheReads++
        return {market:null,snapshots:[],league:args.league || ''}
      }
      if (cmd === 'refresh_overlay_economy') return new Promise(resolve => {
        online.push(league => resolve({market:null,snapshots:[],league}))
      })
      return invokeBase(cmd,args)
    }
    window.updatePrefs = patch => {
      const oldValue = localStorage.getItem(key)
      const newValue = JSON.stringify({...JSON.parse(oldValue), ...patch})
      localStorage.setItem(key,newValue)
      dispatchEvent(new StorageEvent('storage',{key,oldValue,newValue}))
    }
    """)
    page.goto(base + "?view=overlay")
    page.wait_for_function("online.length === 1")
    page.evaluate("updatePrefs({defaultCurrency:'Divine Orb'});recapture()")
    page.get_by_text("New Boots", exact=True).first.wait_for()
    page.evaluate("updatePrefs({autoPriceCheck:true})")
    assert page.evaluate("cacheReads === 1 && online.length === 1")
    page.evaluate("online[0]('Hardcore')")
    page.wait_for_function("JSON.parse(localStorage.getItem('lumina.intelligence.v1')).league === 'Hardcore'")
    prefs = page.evaluate("JSON.parse(localStorage.getItem('lumina.intelligence.v1'))")
    assert prefs['autoPriceCheck'] and prefs['defaultCurrency'] == 'Divine Orb', prefs
    page.keyboard.press("p")
    page.wait_for_function("checks.length === 1")
    assert page.evaluate("checks[0].league") == 'Hardcore'
    page.evaluate("updatePrefs({league:'Standard'})")
    page.wait_for_function("online.length === 2")
    page.evaluate("updatePrefs({league:''})")
    page.wait_for_function("online.length === 3")
    page.evaluate("online[1]('Hardcore');online[2]('Standard')")
    page.wait_for_function("JSON.parse(localStorage.getItem('lumina.intelligence.v1')).league === 'Standard'")
    assert not errors, errors
    page.close()
    print("Inspector market refresh preserves preferences, shares reads and handles league changes.")


def check(port):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        base = f"http://127.0.0.1:{port}/"
        context = browser.new_context(viewport={"width": 750, "height": 720})
        context.route("**/*", lambda route:
                      route.continue_() if route.request.url.startswith(base) else route.abort())
        page = context.new_page()
        page.set_default_timeout(7000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script(script=BASE_BRIDGE + READ_BRIDGE)
        page.goto(base + "?view=overlay")
        page.locator('[data-action="overlay-quick-price"]').wait_for()
        page.evaluate("scenario='delay'")
        page.keyboard.press("p")
        page.wait_for_function("typeof finishQuery === 'function'")
        page.evaluate("window.captureReading=true; recapture()")
        page.wait_for_function("pendingReads.length === 1")
        page.evaluate("pendingReads[0].reject(new Error('Capture fixture rejected'))")
        page.get_by_text("Error: Capture fixture rejected", exact=True).wait_for()
        page.evaluate("finishQuery()")
        page.locator(".desk-summary").wait_for()
        assert page.locator(".pc-listing-row").count() == 10
        assert page.get_by_text("Bramble Pace", exact=True).first.is_visible()
        page.set_viewport_size({"width": 428, "height": 720})
        options = page.locator('[data-details-key="ov-pc-result-options"]')
        summary = options.locator(":scope > summary")
        assert not options.get_attribute("open")
        summary.focus()
        page.keyboard.press("Enter")
        assert options.get_by_role("group", name="Sample").is_visible()
        assert options.get_by_role("group", name="Sort").is_visible()
        money = options.get_by_role("group", name="Display currency")
        assert money.get_by_role("button", name="Auto currency").get_attribute("aria-pressed") == "true"
        assert money.get_by_role("button", name="Exalted Orb").is_visible()
        low = options.get_by_role("button", name="Include low asks")
        low.focus()
        page.keyboard.press("Space")
        assert low.get_attribute("aria-pressed") == "true"
        assert low.evaluate("el => el === document.activeElement")
        assert options.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        footer = page.locator(".price-desk .pc-foot")
        assert footer.get_by_role("button", name="Copy link").is_visible()
        assert footer.get_by_role("button", name="Copy estimate").is_visible()
        assert footer.locator("button").last.get_attribute("data-action") == "ov-pc-clear"
        shot = Path(__file__).resolve().parents[1] / "test-results/overlay-independent-qa/price-desk-controls.png"
        shot.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=shot)
        page.set_viewport_size({"width": 750, "height": 720})

        page.evaluate("""() => {
          const original = window.nextItem
          recapture(original.replace('New Boots', 'Stale Boots'))
          recapture(original.replace('New Boots', 'Latest Boots'))
        }""")
        page.wait_for_function("pendingReads.length === 3")
        page.evaluate("completeRead(2)")
        page.get_by_text("Latest Boots", exact=True).first.wait_for()
        page.evaluate("completeRead(1)")
        page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert not page.get_by_text("Stale Boots", exact=True).count()
        assert page.get_by_text("Latest Boots", exact=True).first.is_visible()
        assert not page.locator(".pc-listing-row").count()
        page.keyboard.press("2")
        currency = page.locator('[data-action="overlay-tab:currency"]')
        assert currency.evaluate("el => el === document.activeElement")
        page.keyboard.press("1")
        item = page.locator('[data-action="overlay-tab:item"]')
        assert item.evaluate("el => el === document.activeElement")
        page.keyboard.press("p")
        cancel = page.locator('[data-action="ov-pc-cancel"]:visible').first
        cancel.wait_for()
        cancel.focus()
        page.keyboard.press("Escape")
        assert page.evaluate("""() => ['ov-pc-run', 'ov-pc-refresh', 'overlay-quick-price']
                              .includes(document.activeElement.dataset.action)""")
        assert not errors, errors
        page.close()
        check_market(context, base)
        browser.close()
        print("Inspector: failed read preserves active Trade completion; late capture cannot replace newest.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5198)
    check(parser.parse_args().port)
