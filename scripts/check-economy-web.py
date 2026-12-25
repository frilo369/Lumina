"""Check Economy sidebar, chrome and isolated native lifecycle with a fixture bridge."""
import argparse
from playwright.sync_api import expect, sync_playwright

p = argparse.ArgumentParser()
p.add_argument("--port", type=int, default=5299)
args = p.parse_args()
base = f"http://127.0.0.1:{args.port}/"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width":1280,"height":840})
    remote = []
    def route(r):
        if r.request.url.startswith(base):
            r.continue_()
        else:
            remote.append(r.request.url)
            r.abort()
    page.route("**/*", route)
    page.add_init_script("""(() => {
        window.economyCalls = []; window.isTauri = true;
        window.__TAURI_INTERNALS__ = {
          transformCallback: () => 1,
          invoke: async (cmd, args) => {
            if (cmd === 'solved_panel' || cmd === 'craft_panel' || cmd === 'economy_panel' || cmd === 'open_reference' || cmd === 'toggle_lumina_fullscreen' || cmd.endsWith('_pob_editor_host')) economyCalls.push({cmd, ...args});
            if (cmd === 'solved_panel' && args.mode === 'show' && window.failSolved) throw Error('Fixture offline');
            if (cmd === 'craft_panel' && args.mode === 'show' && window.failCraft) throw Error('Fixture offline');
            if (cmd === 'economy_panel' && args.mode === 'section' && window.failSection) throw Error('Fixture section failure');
            if (cmd === 'economy_panel' && args.mode === 'park' && window.failPark) throw Error('Fixture park failure');
            if (cmd === 'economy_panel' && args.mode === 'park' && window.delayPark)
              await new Promise(resolve => { window.finishPark = resolve });
            if (cmd === 'planner_list') return [];
            if (cmd === 'read_inspection') return {id:0,text:null,zone:{name:null,revision:0}};
            if (cmd === 'overlay_market_bundle') return {market:null,snapshots:[],league:''};
            return null;
          }
        }
    })()""")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base)
    tab = page.locator('.sidebar [data-nav="economy"]')
    expect(tab).to_be_visible()
    assert page.evaluate("economyCalls.filter(c=>c.cmd.endsWith('_panel')).length") == 0
    expect(page.get_by_role("button", name="Toggle fullscreen")).to_have_count(0)
    page.keyboard.press("F11")
    assert not page.evaluate("economyCalls.some(c => c.cmd==='toggle_lumina_fullscreen')")
    tab.click()
    expect(page.get_by_role("region", name="PoE Ninja", exact=True)).to_be_visible()
    expect(page.locator('#economy-web-fallback')).to_be_hidden()
    expect(page.locator(".shell .topbar")).to_be_hidden()
    page.wait_for_function("economyCalls.at(-1)?.mode === 'show' && economyCalls.at(-1).bounds.width > 500")
    assert page.locator("#economy-web-slot").evaluate("""el=>{
      const a=el.getBoundingClientRect(), b=el.closest('.surface').getBoundingClientRect();
      return Math.abs(a.left-b.left)<2 && Math.abs(a.top-b.top)<2 &&
        Math.abs(a.right-b.right)<2 && Math.abs(a.bottom-b.bottom)<2
    }""")
    for label, section in [("Builds","builds"),("Passive Tree","tree"),("Account / Sign in","account"),("Site menu","menu")]:
        page.locator('.sidebar .poe-ninja-navigation').get_by_role("button",name=label,exact=True).click()
        page.wait_for_function("s => economyCalls.some(c => c.mode==='section' && c.section===s)", arg=section)
    page.set_viewport_size({"width":680,"height":600})
    expect(page.get_by_label("Workspace menu")).to_be_visible()
    page.get_by_label("Workspace menu").click()
    page.wait_for_function("economyCalls.at(-1)?.mode === 'hide'")
    page.locator('.shell-mobile-menu .poe-ninja-navigation').get_by_role("button",name="Economy",exact=True).click()
    page.wait_for_function("economyCalls.some(c => c.mode==='section' && c.section==='economy')")
    assert page.locator(".poe-ninja-workspace").evaluate("el => el.scrollWidth <= el.clientWidth + 2")
    page.set_viewport_size({"width":1280,"height":840})
    page.evaluate("window.failSection = true")
    tree = page.locator('.sidebar [data-poe-ninja="tree"]')
    tree.click()
    fallback = page.locator('#economy-web-fallback')
    expect(fallback).to_be_visible()
    page.wait_for_function("economyCalls.at(-1)?.mode === 'hide'")
    page.evaluate("window.failSection = false")
    page.locator('#economy-web-retry').click()
    page.wait_for_function("economyCalls.at(-1)?.section === 'tree'")
    expect(fallback).to_be_hidden()
    assert page.evaluate("economyCalls.at(-2).mode === 'show'")
    for section in ('back', 'reload', 'focus-search'):
        page.locator(f'.sidebar [data-poe-ninja="{section}"]').click()
        page.wait_for_function("s => economyCalls.at(-1)?.section===s", arg=section)
    page.locator('.sidebar .ninja-orbs').get_by_role("button", name="Open Chaos Orb on PoE Ninja").click()
    page.wait_for_function("economyCalls.some(c => c.mode==='show' && c.currencyUrl?.endsWith('/currency/chaos-orb'))")
    # A verified currency result leaves the previous section directly via its PoE Ninja URL.
    page.keyboard.press("Control+k")
    page.fill("#global-search", "Divine Orb")
    page.keyboard.press("Enter")
    page.wait_for_function("economyCalls.at(-1)?.mode === 'show' && /\\/currency\\/divine-orb$/.test(economyCalls.at(-1)?.currencyUrl ?? '')")

    # Two clicks during a slow native transition should keep the newer destination.
    page.evaluate("window.delayPark = true")
    page.locator('.sidebar button[data-nav="home"]').click()
    page.wait_for_function("typeof finishPark === 'function'")
    page.locator('.sidebar button[data-nav="guides"]').click()
    page.evaluate("window.delayPark = false; finishPark()")
    expect(page.locator('#guide-list')).to_be_visible()
    assert page.evaluate("economyCalls.filter(c=>c.mode==='park').length") == 1
    tab.click()
    page.wait_for_function("economyCalls.at(-1)?.mode === 'show'")
    # Returning to the current workspace during a pending exit must unpark it.
    page.evaluate("window.delayPark = true; window.finishPark = null")
    page.locator('.sidebar button[data-nav="home"]').click()
    page.wait_for_function("typeof finishPark === 'function'")
    tab.click()
    page.evaluate("window.delayPark = false; finishPark()")
    page.wait_for_function("economyCalls.at(-1)?.mode === 'show'")
    expect(page.locator('#economy-web-slot')).to_be_visible()
    # A rejected native park must restore the webview and leave navigation usable.
    page.evaluate("window.failPark = true")
    page.locator('.sidebar button[data-nav="home"]').click()
    page.wait_for_function("economyCalls.filter(c=>c.mode==='park').length === 3 && economyCalls.at(-1)?.mode === 'show'")
    expect(page.locator('#economy-web-slot')).to_be_visible()
    page.evaluate("window.failPark = false")
    page.locator('.sidebar [data-action="open-item-price-check"]').first.evaluate("el => el.click()")
    page.wait_for_function("economyCalls.at(-1)?.mode === 'park'")
    assert not page.evaluate("economyCalls.some(c => c.mode==='close')")
    expect(page.locator(".poe-ninja-workspace")).to_have_count(0)
    expect(page.get_by_role("tab",name="Graphics")).to_have_count(0)
    for retired in ("Exchange", "Atlas Desk", "Session Journal"):
        expect(page.locator(".sidebar").get_by_role("button", name=retired, exact=True)).to_have_count(0)
    page.locator('.sidebar [data-nav="builds"]').evaluate("el => el.click()")
    expect(page.get_by_role("region",name="Path of Building 2")).to_be_visible()
    expect(page.get_by_role("button",name="Open in a separate window")).to_have_count(0)
    page.wait_for_function("economyCalls.some(c => (c.cmd==='open_pob_editor_host' || c.cmd==='update_pob_editor_host') && c.bounds?.width>400)")
    expect(page.locator('#pob-native-retry')).to_be_hidden()
    page.locator('.sidebar button[data-nav="home"]').click()
    expect(page.locator("#pob-native-workspace")).to_have_count(0,timeout=2500)
    try:
        page.wait_for_function("economyCalls.some(c => c.cmd==='update_pob_editor_host' && c.bounds===null)",timeout=4500)
    except Exception:
        print(page.evaluate("economyCalls.slice(-10)"), flush=True)
        raise
    page.evaluate("window.failSolved = true")
    page.keyboard.press("Control+k")
    page.fill("#global-search", "solved exile")
    page.keyboard.press("Enter")
    expect(page.get_by_role("region", name="SolvedExile", exact=True)).to_be_visible()
    expect(page.locator('#solved-web-retry')).to_be_visible()
    page.locator('#solved-web-fallback').click()
    page.wait_for_function("economyCalls.some(c=>c.cmd==='open_reference' && c.url==='https://app.solvedexile.com/poe2')")
    page.evaluate("window.failSolved = false")
    page.locator('#solved-web-retry').click()
    def solved_visible():
        page.wait_for_function("economyCalls.at(-1)?.cmd==='solved_panel' && economyCalls.at(-1)?.mode==='show'")
        expect(page.locator('#solved-web-retry')).to_be_hidden()
        assert page.locator('#solved-web-slot').evaluate("""el => {
          const b=el.getBoundingClientRect(), s=el.closest('.surface').getBoundingClientRect()
          return Math.abs(b.left-s.left)<2 && Math.abs(b.right-s.right)<2 && Math.abs(b.bottom-s.bottom)<2
            && b.width>300 && b.height>400 && !economyCalls.at(-1).currencyUrl
        }""")
    solved_visible()
    account = page.locator('.sidebar [data-solved="account"]')
    before = page.evaluate("economyCalls.filter(c => c.cmd === 'open_reference').length")
    for action in ('signin', 'characters', 'cancel'):
        account.click()
        page.wait_for_function("economyCalls.at(-1)?.mode === 'hide'")
        expect(page.locator('#solved-account')).to_be_visible()
        if action == 'cancel':
            page.keyboard.press('Escape')
            solved_visible()
        else:
            page.locator(f'#solved-account [value="{action}"]').click()
            page.wait_for_function("s=>economyCalls.at(-1)?.cmd==='solved_panel' && economyCalls.at(-1)?.section===s", arg=action)
    assert before == page.evaluate("economyCalls.filter(c => c.cmd === 'open_reference').length")
    for section in ('manual', 'back', 'forward', 'reload', 'home'):
        page.locator(f'.sidebar [data-solved="{section}"]').click()
        page.wait_for_function("s=>economyCalls.at(-1)?.cmd==='solved_panel' && economyCalls.at(-1)?.section===s", arg=section)
    page.keyboard.press("Control+k")
    page.wait_for_function("economyCalls.at(-1)?.mode==='hide'")
    page.keyboard.press("Escape")
    solved_visible()
    page.set_viewport_size({"width":680,"height":600})
    page.get_by_label("Workspace menu").click()
    page.wait_for_function("economyCalls.at(-1)?.mode==='hide'")
    page.keyboard.press("Escape")
    solved_visible()
    page.get_by_label("Workspace menu").click()
    page.wait_for_function("economyCalls.at(-1)?.mode==='hide'")
    page.set_viewport_size({"width":1280,"height":840})
    solved_visible()
    expect(page.locator('.shell-mobile-menu[open]')).to_have_count(0)
    tab.click()
    page.wait_for_function("economyCalls.at(-1)?.cmd==='economy_panel' && economyCalls.at(-1)?.mode==='show'")
    assert page.evaluate("economyCalls.at(-2)?.cmd==='solved_panel' && economyCalls.at(-2)?.mode==='park'")
    page.locator('.sidebar [data-nav="solved"]').click()
    solved_visible()
    assert page.evaluate("economyCalls.at(-2)?.cmd==='economy_panel' && economyCalls.at(-2)?.mode==='park'")
    # Craft of Exile replaces the local Craft bench with an isolated native web panel.
    page.evaluate("window.failCraft = true; window.craftStart = economyCalls.length")
    page.keyboard.press("Control+k")
    page.fill("#global-search", "craft of exile")
    page.keyboard.press("Enter")
    expect(page.get_by_role("region", name="Craft of Exile", exact=True)).to_be_visible()
    expect(page.locator(".lumina-craft-studio")).to_have_count(0)
    expect(page.locator('#craft-web-retry')).to_be_visible()
    # A failed show also hides the child, so check ordering within this transition.
    assert page.evaluate("""() => {
        const calls = economyCalls.slice(craftStart)
        const parked = calls.findIndex(c => c.cmd === 'solved_panel' && c.mode === 'park')
        return parked >= 0 && calls.findIndex(c => c.cmd === 'craft_panel' && c.mode === 'show') > parked
    }""")
    page.locator('#craft-web-fallback').click()
    page.wait_for_function("economyCalls.some(c=>c.cmd==='open_reference' && c.url==='https://www.craftofexile.com/?game=poe2')")
    page.evaluate("window.failCraft = false")
    page.locator('#craft-web-retry').click()
    def craft_visible():
        page.wait_for_function("economyCalls.at(-1)?.cmd==='craft_panel' && economyCalls.at(-1)?.mode==='show'")
        expect(page.locator('#craft-web-retry')).to_be_hidden()
        assert page.locator('#craft-web-slot').evaluate("""el => {
          const b=el.getBoundingClientRect(), s=el.closest('.surface').getBoundingClientRect()
          return Math.abs(b.left-s.left)<2 && Math.abs(b.right-s.right)<2 && Math.abs(b.bottom-s.bottom)<2
            && b.width>300 && b.height>400 && !economyCalls.at(-1).currencyUrl
        }""")
    craft_visible()
    for section in ('back', 'forward', 'reload', 'home'):
        page.locator(f'.sidebar [data-craft-web="{section}"]').click()
        page.wait_for_function("s=>economyCalls.at(-1)?.cmd==='craft_panel' && economyCalls.at(-1)?.section===s", arg=section)
    page.keyboard.press("Control+k")
    page.wait_for_function("economyCalls.at(-1)?.cmd==='craft_panel' && economyCalls.at(-1)?.mode==='hide'")
    page.keyboard.press("Escape")
    craft_visible()
    page.set_viewport_size({"width":680,"height":600})
    page.get_by_label("Workspace menu").click()
    page.wait_for_function("economyCalls.at(-1)?.cmd==='craft_panel' && economyCalls.at(-1)?.mode==='hide'")
    page.keyboard.press("Escape")
    craft_visible()
    page.set_viewport_size({"width":1280,"height":840})
    craft_visible()
    tab.click()
    page.wait_for_function("economyCalls.at(-1)?.cmd==='economy_panel' && economyCalls.at(-1)?.mode==='show'")
    assert page.evaluate("economyCalls.at(-2)?.cmd==='craft_panel' && economyCalls.at(-2)?.mode==='park'")
    page.locator('.sidebar [data-nav="craft"]').click()
    craft_visible()
    assert page.evaluate("economyCalls.at(-2)?.cmd==='economy_panel' && economyCalls.at(-2)?.mode==='park'")
    assert not errors, errors
    assert not remote, remote
    browser.close()
    print("PASS: Craft of Exile, SolvedExile and PoE Ninja controls, recovery, rapid navigation, mobile menu and independent native panes.")
