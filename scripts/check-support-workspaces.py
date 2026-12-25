"""Offline fixtures for Lumina Account, retired Journal navigation and Settings."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


def check(page, port, axe, screenshots=None):
    host = f"http://127.0.0.1:{port}"
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(7000)
    def local_only(route):
        url = urlsplit(route.request.url)
        if url.hostname == "127.0.0.1" and url.port == port:
            route.continue_()
        else:
            route.abort()
    page.route("**/*", local_only)
    if axe:
        page.add_init_script(path=axe)
    page.goto(host, wait_until="domcontentloaded")
    page.locator(".shell").wait_for()

    def nav(name):
        page.locator(f'.sidebar [data-nav="{name}"]').first.evaluate("el => el.click()")

    def audit(label):
        assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), label
        if screenshots:
            page.screenshot(path=screenshots / f"{page.viewport_size['width']}-{label.replace(' ', '-')}.png", full_page=True)
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document, {
                runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}
              })).violations.map(v => [v.id, v.nodes.map(n => n.target)])""")
            assert not issues, (label, issues)

    nav("account")
    panel = page.locator("#account-panel")
    assert panel.get_by_text("Not connected", exact=True).is_visible()
    assert not panel.get_by_text("GGG authorization docs", exact=True).is_visible()
    panel.get_by_text("Privacy and access", exact=True).press("Enter")
    assert panel.get_by_text("GGG authorization docs", exact=True).is_visible()
    audit("account disconnected")
    page.evaluate("""async () => {
        const {account} = await import('/src/account.ts');
        const now = Date.now(), character = {id: 'fixture',name:'Example Ranger',class:'Ranger',level:34,league:'Standard'};
        account.status = {configured:true,pending:false,scopes:['account:profile','account:characters']};
        account.data = {profile:{checked_at:now,data:{name:'Example'}},characters:{checked_at:now,data:{characters:[character]}},
            character:{checked_at:now,data:{character:{...character,equipment:[{name:'Example Bow',inventoryId:'Weapon'}],skills:[]}}}};
        account.character = character.name;
    }""")
    nav("home")
    nav("account")
    assert panel.get_by_text("Connected", exact=True).is_visible()
    assert panel.get_by_role("button", name="Refresh account").is_visible()
    assert panel.get_by_text("Example Bow", exact=True).is_visible()
    assert panel.get_by_role("button", name="Disconnect").is_visible()
    audit("account connected")
    page.evaluate("""async () => {
        const {account, readAccountStatus, accountAction} = await import('/src/account.ts')
        const original = window.__TAURI_INTERNALS__
        const replies = []
        window.__TAURI_INTERNALS__ = {invoke: cmd => new Promise(resolve => replies.push({cmd,resolve}))}
        try {
            const signedOut = {configured:true,pending:false,scopes:[]}
            const older = readAccountStatus(), newer = readAccountStatus()
            replies[1].resolve(account.status)
            await newer
            replies[0].resolve(signedOut)
            await older
            if (!account.data.character) throw Error('Older status erased the character')
            const disconnect = accountAction('disconnect', () => {})
            await readAccountStatus()
            if (replies.length !== 3) throw Error('Unexpected status request during disconnect')
            replies[2].resolve()
            await disconnect
            const connect = accountAction('connect', () => {})
            const cancel = accountAction('disconnect', () => {})
            replies[4].resolve()
            await cancel
            replies[3].resolve({...signedOut,scopes:['account:profile']})
            await connect
            if (account.status.scopes.length || account.busy || account.data.character)
                throw Error('Cancelled sign-in restored account data')
        } finally { window.__TAURI_INTERNALS__ = original }
    }""")

    assert not page.locator('[data-nav="journal"]').count()

    nav("settings")
    tab = page.get_by_role("tab", name="Overlay & Shortcuts")
    assert tab.get_attribute("aria-controls") == "settings-section-overlay"
    assert page.get_by_role("tabpanel", name="Overlay & Shortcuts").is_visible()
    audit("settings shortcuts")
    tab.press("ArrowRight")
    assert page.get_by_role("tab", name="Log & Inspector").get_attribute("aria-selected") == "true"
    assert page.get_by_role("tabpanel", name="Log & Inspector").is_visible()
    audit("settings")
    page.evaluate("""async () => {
        const inventory = 'lumina.craft-inventory.v1', plans = 'lumina.craft-preview-plans.v1'
        const raw = ['Item Class: Bows','Rarity: Normal','Dualstring Bow'].join(String.fromCharCode(10))
        localStorage.setItem(inventory, '[null]')
        localStorage.setItem(plans, '[null]')
        const inv = await import('/src/craft-inventory.ts?damaged')
        const lib = await import('/src/craft-preview-plans.ts?damaged')
        const plan = {id:crypto.randomUUID(),base:'Bow',itemLevel:82,
            steps:[{operation:'transmute',affix:'Life',side:'prefix',lines:['Life']}]}
        const attempt = fn => {
            try {fn()} catch (e) {if (String(e).includes('Saving is disabled')) return; throw e}
            throw Error('Saving over unreadable data succeeded')
        }
        attempt(() => inv.addCraftInventory(raw,''))
        attempt(() => lib.importSavedCraftPlans(JSON.stringify({kind:'lumina-craft-preview-plans',version:1,plans:[plan]})))
        const original = await import('/src/craft-inventory.ts')
        try {original.addCraftInventory(raw,'')} catch (e) {
            if (!String(e).includes('changed elsewhere')) throw e
        }
        if (!lib.renderSavedCraftPlans().includes('Saving is disabled')) throw Error('Missing plans warning')
        if ([inventory,plans].some(k=>localStorage.getItem(k)!=='[null]')) throw Error('Data overwritten')
    }""")
    assert not errors, errors


def check_native_settings(page, port):
    base = f"http://127.0.0.1:{port}/"
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""(() => {
        window.isTauri = true
        window.bindings = []
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function(key, value) {
            if (key === window.failKey) throw new DOMException('Fixture quota', 'QuotaExceededError')
            write.call(this, key, value)
        }
        const callbacks = []
        window.__TAURI_INTERNALS__ = {
            transformCallback: fn => callbacks.push(fn) - 1,
            invoke: async (cmd, args) => {
                if (cmd === 'plugin:event|listen' && args.event === 'log-status')
                    window.logEvent = (id, status) => callbacks[args.handler]({payload:{id,status,message:''}})
                if (cmd === 'set_currency_copy_watch' && window.failCopyWatch) throw Error('Copy watcher unavailable')
                if (cmd === 'set_capture_shortcut') bindings.push(args.value)
                if (cmd === 'set_economy_shortcut') bindings.push(args.shortcut)
                if (cmd === 'detect_client_log') return [{path:'fixture/Client.txt', label:'fixture'}]
                if (cmd === 'watch_log' && args.path) {
                    logEvent(7, 'waiting')
                    logEvent(6, 'watching')
                    return 7
                }
                if (cmd === 'planner_list') {
                    window.libraryReads = (window.libraryReads || 0) + 1
                    return new Promise(resolve => window.completeLibrary = resolve)
                }
                if (cmd === 'planner_diagnose') return []
                if (cmd === 'read_inspection') return {id:0,text:null,zone:{name:null,revision:0}}
                if (cmd === 'overlay_market_bundle') return {market:null,snapshots:[],league:''}
                return null
            }
        }
    })()""")
    page.goto(base + "?page=settings")
    page.wait_for_function("bindings.length >= 2 && typeof logEvent === 'function'")
    page.wait_for_function("typeof completeLibrary === 'function'")
    page.evaluate("""async () => {
        const {ensureLibrary} = await import('/src/intelligence-actions.ts')
        const first = completeLibrary
        const pending = ensureLibrary()
        if (libraryReads !== 1) throw Error('Duplicate startup library request')
        const restored = ensureLibrary(true)
        if (libraryReads !== 2) throw Error('Restore skipped the library reload')
        completeLibrary([])
        await restored
        first([{id:'outdated', name:'Outdated'}])
        await pending
        const {planner} = await import('/src/planner/store.ts')
        if (planner.metas.length) throw Error('Stale startup library replaced the restore')
    }""")
    page.evaluate("window.failCopyWatch = true")
    for selector, key in (("#ninja-on-currency-copy", "ninjaOnCurrencyCopy"), ("#price-check-on-game-copy", "priceCheckOnGameCopy")):
        page.locator(selector).click()
        page.wait_for_function("id => document.querySelector(id).checked", arg=selector)
        assert page.evaluate("key => JSON.parse(localStorage.getItem('lumina.v1'))[key] === true", key)
    page.evaluate("window.failCopyWatch = false")
    page.locator("#shortcut").press("Control+F11")
    page.wait_for_function("bindings.at(-1) === 'Ctrl+F11'")
    page.evaluate("window.failKey = 'lumina.v1'")
    page.locator('[data-action="preset-shortcut:capture:Alt+D"]').click()
    page.wait_for_function("bindings.slice(-2).join() === 'Alt+D,Ctrl+F11'")
    assert page.locator("#shortcut").input_value() == "Ctrl+F11"
    page.locator('[data-action="clear-shortcut:economy"]').click()
    page.wait_for_function("bindings.slice(-2).join() === ',Ctrl+E'")
    assert page.locator("#economy-shortcut").input_value() == "Ctrl+E"
    page.evaluate("window.failKey = 'lumina.intelligence.v1'")
    page.locator("#auto-price-check").click()
    assert page.locator("#auto-price-check").is_checked()
    page.locator('[data-action="default-currency:Divine Orb"]').click()
    assert page.locator('[data-action="default-currency:Exalted Orb"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-action="settings-tab:market"]').click()
    page.locator("#ninja-proxy").fill("https://fixture.invalid")
    page.locator('#proxy-form button[type="submit"]').click()
    page.locator('[data-action="settings-tab:overlay"]').click()
    assert page.locator('[data-action="default-currency:Exalted Orb"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-action="settings-tab:market"]').click()
    assert page.locator("#ninja-proxy").input_value() == ""
    page.locator('[data-action="settings-tab:log"]').click()
    page.evaluate("window.failKey = 'lumina.v1'")
    for key in ("inspect-on-paste", "keep-recent-items"):
        page.locator("#" + key).click()
        assert page.locator("#" + key).is_checked()
    page.evaluate("window.failKey = null")
    page.locator('[data-action="detect-log"]').click()
    page.get_by_text("Waiting for Client.txt · fixture/Client.txt").wait_for()
    page.evaluate("logEvent(7, 'watching'); logEvent(0, 'stopped')")
    page.get_by_text("Watching · fixture/Client.txt").wait_for()
    page.locator('[data-action="disconnect-log"]').click()
    page.get_by_text("No client log selected", exact=True).wait_for()
    page.evaluate("logEvent(7, 'watching')")
    assert page.evaluate("async () => (await import('/src/state.ts')).view.logStatus") == "idle"
    assert not errors, errors
    print("PASS settings rollback and out-of-order log events with simulated Windows commands")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--port", type=int, default=5239)
    args.add_argument("--axe", type=Path)
    args.add_argument("--screenshots", type=Path)
    options = args.parse_args()
    if options.screenshots:
        options.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        try:
            for w, h in [(1180, 760), (428, 720)]:
                page = browser.new_page(viewport={"width": w, "height": h})
                check(page, options.port, options.axe, options.screenshots)
                page.close()
                print(f"PASS support workspaces {w}x{h}")
            check_native_settings(browser.new_page(), options.port)
        finally:
            browser.close()
