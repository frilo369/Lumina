"""Offline regression: editing Trade filters must not move the HUD controls."""
import argparse
from pathlib import Path
import runpy
import json
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


def check(dist):
    bridge = runpy.run_path(str(Path(__file__).with_name("check-price-desk.py")))["BRIDGE"]

    bridge = bridge.replace("      if(scenario==='offline')", """      if(scenario==='origins') {
        const ids = args.query.query.stats?.flatMap(g => g.filters.map(f => f.id)) ?? []
        const exact = ids.includes('fractured.stat_1202301673') && !ids.includes('explicit.stat_1202301673')
        return {...result, query_id: exact ? 'fracturedOnly' : 'anyOrigin',
          listings: exact ? [] : listings, total: exact ? 0 : listings.length, more_ids:[]}
      }
      if(scenario==='offline')""")
    bridge = bridge.replace("window.finishQuery = () => resolve(result)",
        'window.finishQuery = () => resolve({...result, query_id: "obsolete", trade_url: "https://www.pathofexile.com/trade2/search/poe2/Standard/obsolete"})')

    bridge = bridge.replace("    if(cmd==='trade_price_check')", '''    if(cmd==='open_panel') {
      window.openedPanel = args.panel
      return null
    }
    if(cmd==='trade_price_check')''')
    bridge = bridge.replace("    if(cmd==='read_inspection')", '''    if(cmd==='plugin:event|listen' && args.event==='overlay-zone') {
      window.guideZone = (name, revision) => window.callbacks[args.handler]({payload:{name, revision}})
    }
    if(cmd==='plugin:event|listen' && args.event==='overlay-open-tab') {
      window.nativeHudTab = tab => window.callbacks[args.handler]({payload:tab})
    }
    if(cmd==='read_inspection')''')
    bridge = bridge.replace("      if(scenario==='origins')", """      if(scenario==='long') {
        const fill = (base, i) => base.repeat(13) + i
        const dense = Array.from({length:40}, (_, i) => ({...row(3+i,i),
          item_name: fill('UnbrokenListingName', i), item_base: fill('UnbrokenListingBase', i),
          character: fill('UnbrokenSellerName', i),
          explicit_mods: ['+50 to maximum Life', fill('UnbrokenCopiedModifierText', i)]}))
        return {...result, listings: dense, total: dense.length, more_ids: []}
      }
      if(scenario==='origins')""")
    bridge = bridge.replace("if(cmd==='trade_fetch_more') return", """if(cmd==='trade_fetch_more' && window.emptyPagination) {
      return {listings:[],rate_limit:rates}
    }
    if(cmd==='trade_fetch_more' && window.badPagination) {
      return {listings:[row(1,999)],rate_limit:rates}
    }
    if(cmd==='trade_fetch_more') return""")

    bridge = bridge.replace("writeText:async text=>{window.copied=text}", "writeText:async text=>{window.copied=text},readText:async()=>{window.clipReads=(window.clipReads||0)+1;return window.fixtureCopy||''}")
    bridge = bridge.replace("    if(cmd==='overlay_economy_panel') return null", """    if(cmd==='overlay_economy_panel') {
      (window.overlayNinjaCommands ??= []).push(args)
      return null
    }""")
    bridge = bridge.replace("    if(cmd==='open_panel')", """    if(cmd==='planner_list') return []
    if(cmd==='economy_panel' && args.mode==='park' && window.delayPark)
      return new Promise(resolve => { window.finishPark = resolve })
    if(cmd==='queue_pob_price_preview') {
      window.queuedPreview = args.raw
      if (window.pausePreview) return new Promise(resolve => { window.finishPreview = () => resolve('42-123') })
      return window.previewTicket || '42-123'
    }
    if(cmd==='send_to_workbench') { window.overlayWorkbench = args; return null }
    if(cmd==='take_pob_equipped_base') { const result = window.fixtureBase; window.fixtureBase = null; return result }
    if(cmd==='plugin:event|listen' && args.event==='workbench-item')
      window.handoffFromOverlay = payload => window.callbacks[args.handler]({payload})

    if(cmd==='take_pob_swap_result') {
      if (args?.ticket) {
        window.swapPolls = (window.swapPolls || 0) + 1;
        if (window.holdSwapReturn) return new Promise(resolve => { window.finishSwapReturn = resolve })
        if (args.ticket !== window.stagedTicket) return null;
      }
      const result = window.stagedSwap; window.stagedSwap = null; return result
    }
    if(cmd==='open_pob_editor_host') { window.plannerBounds = args.bounds; return null }
    if(cmd==='open_panel')""")

    def serve(route):
        url = urlsplit(route.request.url)
        asset = (dist / (url.path.lstrip("/") or "index.html")).resolve()
        if url.hostname == "127.0.0.1" and asset.is_relative_to(dist) and asset.is_file():
            route.fulfill(path=asset)
        else:
            route.abort()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        try:
            for width, height in ((360, 640), (428, 840), (1000, 680), (1280, 840), (1664, 1092)):
                scale = {360: 2, 428: 1.5, 1000: 1.25}.get(width, 1)
                page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=scale)
                assert page.evaluate("window.devicePixelRatio") == scale
                page.set_default_timeout(4500)
                page.route("**/*", serve)
                page.add_init_script(bridge)
                page.goto("http://127.0.0.1:1420/?view=overlay")
                filters = page.locator(".pc-filters-drawer")
                filters.wait_for()
                page.keyboard.press("p")
                page.wait_for_selector(".pc-listing-row")
                initial_ids = page.evaluate("checks.at(-1).query.query.stats.flatMap(g => g.filters.map(f => f.id))")
                assert "pseudo.pseudo_total_life" in initial_ids
                assert not any(id.endswith(".stat_3299347043") for id in initial_ids)
                station = page.locator(".pc-search-options > summary")
                checkbox = filters.locator(".pc-filter-row input[type=checkbox]").first
                checkbox.scroll_into_view_if_needed()
                undo = filters.get_by_role("button", name="Undo edits")
                assert not undo.is_enabled()

                def geometry():
                    return page.evaluate("""() => {
                      const selectors = ['.pc-filters-drawer', '.pc-search-options > summary', '.desk-work', '.desk-board'];
                      return selectors.map(s => {
                        const r = document.querySelector(s).getBoundingClientRect();
                        return [r.x, r.y, r.width].map(x => Math.round(x * 2) / 2);
                      });
                    }""")

                original = geometry()
                checkbox.click()
                assert undo.is_enabled()
                assert geometry() == original, (width, original, geometry())
                assert page.get_by_text("Previous search", exact=False).count() == 0
                assert page.get_by_text("filters changed", exact=False).count() == 0
                assert page.evaluate("window.checks.length") == 1

                undo.evaluate("button => button.click()")
                assert not undo.is_enabled()
                assert geometry() == original, (width, original, geometry())
                assert page.evaluate("window.checks.length") == 1

                for scenario, alert in (("offline", ".pc-feedback .is-danger"), ("limit", ".pc-feedback .is-warn")):
                    page.evaluate("name => { window.scenario = name; document.activeElement.blur() }", scenario)
                    quick = page.locator('[data-action="overlay-quick-price"]')
                    quick.focus()
                    current = geometry()
                    quick.press("Enter")
                    page.wait_for_selector(alert)
                    assert quick.evaluate("el => el === document.activeElement"), (width, scenario)
                    status = page.locator('#overlay-price-check-status[role="status"]')
                    assert status.get_attribute("aria-atomic") == "true"
                    assert ("failed" if scenario == "offline" else "rate limit") in status.text_content().lower()
                    assert geometry() == current, (width, scenario, current, geometry())
                print(f"{width}x{height}: stable through edits, Undo, failure and cooldown", flush=True)
                if width == 1000:
                    page.wait_for_selector(".pc-feedback .is-warn", state="detached", timeout=3500)
                    bow = ("Item Class: Bows\nRarity: Rare\nTest Bow\nGemini Bow\n--------"
                           "\nPhysical Damage: 100-200\nAttacks per Second: 2.00\n--------"
                           "\nItem Level: 82\n--------\n+4 to Level of all Projectile Skills (fractured)")
                    page.evaluate("""raw => {
                        window.scenario = 'origins'
                        window.checks.length = 0
                        window.recapture(raw)
                    }""", bow)
                    origin = page.locator("[data-pc-scope-key]").first
                    row = origin.locator("xpath=ancestor::div[contains(@class,'pc-filter-row')][1]")
                    item_modifier = row.locator("input[type=checkbox]")
                    item_modifier.check()
                    assert "Any origin" in origin.inner_text()
                    for exact in (True, False, True, False):
                        origin.click()
                        assert ("Exact: Fractured" if exact else "Any origin") in origin.inner_text()
                        page.keyboard.press("p")
                        page.wait_for_selector(".pc-empty-matches" if exact else ".pc-listing-row")
                        ids = page.evaluate("""() => checks.at(-1).query.query.stats
                            .flatMap(g => g.filters.map(f => f.id))""")
                        assert "fractured.stat_1202301673" in ids, ids
                        assert ("explicit.stat_1202301673" not in ids) == exact, ids
                        assert page.evaluate("checks.at(-1).force") is True
                        message = page.locator("#overlay-price-check-status").text_content()
                        assert ("No matching listings" if exact else "matching listings") in message, message
                    item_modifier.uncheck()
                    page.keyboard.press("p")
                    page.wait_for_function("window.checks.length === 5")
                    assert "fractured.stat_1202301673" not in str(page.evaluate("checks.at(-1).query"))
                    item_modifier.check()
                    assert "Any origin" in origin.inner_text()
                    page.keyboard.press("p")
                    page.wait_for_function("window.checks.length === 6")
                    assert "explicit.stat_1202301673" in str(page.evaluate("checks.at(-1).query"))
                    print("Fractured / Any origin and rechecked modifier sent the right query", flush=True)
                    page.evaluate("window.scenario = 'delay'; delete window.finishQuery")
                    quick = page.locator('[data-action="overlay-quick-price"]')
                    quick.press("Enter")
                    page.wait_for_function("typeof window.finishQuery === 'function'")
                    assert quick.get_attribute("aria-disabled") == "true"
                    assert quick.evaluate("el => el === document.activeElement")
                    status = page.locator("#overlay-price-check-status")
                    assert status.text_content().startswith("Searching ")
                    checks_pending = page.evaluate("window.checks.length")
                    page.keyboard.press("Enter")
                    assert page.evaluate("window.checks.length") == checks_pending
                    page.keyboard.press("Escape")
                    assert quick.get_attribute("aria-disabled") == "false"
                    assert quick.evaluate("el => el === document.activeElement")
                    assert status.text_content() == "Price check cancelled."
                    page.evaluate("window.scenario = 'normal'; window.recapture()")
                    page.wait_for_function("document.querySelector('.hud-item-copy strong')?.textContent === 'New Boots'")
                    page.keyboard.press("p")
                    page.wait_for_selector(".pc-listing-row")
                    page.evaluate("window.finishQuery()")
                    page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
                    page.locator('[data-action="ov-pc-link"]').evaluate("button => button.click()")
                    assert str(page.evaluate("window.copied")).endswith("/test")
                    assert page.get_by_text("Test Bow", exact=True).count() == 0
                    print("Cancelled late response could not replace a new capture's result or link", flush=True)
                    ward_item = ("Item Class: Body Armours\nRarity: Rare\nWard Fixture\nArmoured Vest\n--------"
                                 "\nQuality: +10%\nArmour: 110\nRunic Ward: 55\n--------"
                                 "\nItem Level: 82\n--------\n+30 to maximum Life")
                    page.evaluate("raw => { window.checks.length=0; window.recapture(raw) }", ward_item)
                    ward = page.locator('input[type="checkbox"][data-pc-kind="prop"][data-pc-key="ward"]')
                    ward.wait_for()
                    assert not ward.is_checked()
                    page.keyboard.press("p")
                    page.wait_for_selector(".pc-listing-row")
                    assert page.evaluate("checks.at(-1).query.query.filters.equipment_filters.filters.ward ?? null") is None
                    ward.check()
                    page.keyboard.press("p")
                    page.wait_for_function("checks.at(-1).query.query.filters.equipment_filters.filters.ward?.min > 0")
                    print("Runic Ward is visible and only sent to Trade when selected", flush=True)
                    resist_item = ("Item Class: Rings\nRarity: Rare\nResist Fixture\nRuby Ring\n--------"
                                   "\nItem Level: 82\n--------\n+6% to Fire and Chaos Resistances")
                    page.evaluate("raw => { window.checks.length=0; window.recapture(raw) }", resist_item)
                    elemental = page.locator('input[type="checkbox"][data-pc-key="pseudo:ele-res"]')
                    chaos = page.locator('input[type="checkbox"][data-pc-key="pseudo:chaos-res"]')
                    elemental.wait_for()
                    assert elemental.is_checked() and chaos.is_checked()
                    page.keyboard.press("p")
                    page.wait_for_selector(".pc-listing-row")
                    ids = page.evaluate("checks.at(-1).query.query.stats.flatMap(g => g.filters.map(f => f.id))")
                    assert sorted(ids) == ["pseudo.pseudo_total_chaos_resistance", "pseudo.pseudo_total_elemental_resistance"], ids
                    print("Low dual resistance sends one requirement per total, not a duplicate modifier", flush=True)
                if width == 360:
                    listing = page.locator(".pc-listing-row").first
                    listing.press("Enter")
                    detail = page.locator(".pc-listing-detail")
                    assert listing.get_attribute("aria-controls") == detail.get_attribute("id")
                    assert listing.get_attribute("aria-expanded") == "true"
                    assert listing.evaluate("el => el === document.activeElement")
                    assert listing.evaluate('''el => {
                      const bounds = el.getBoundingClientRect()
                      const frame = el.closest('.overlay-scroll').getBoundingClientRect()
                      return bounds.top >= frame.top - 1 && bounds.bottom <= frame.bottom + 1
                    }''')
                    listing.press("Enter")
                    assert listing.get_attribute("aria-expanded") == "false"
                    assert listing.get_attribute("aria-controls") is None
                    assert detail.count() == 0
                    print("Small-screen Price Check keeps the expanded row and keyboard toggle reachable", flush=True)
                    page.wait_for_selector(".pc-feedback .is-warn", state="detached", timeout=3500)
                    long_name = "UnbrokenCapturedName" * 13
                    long_base = "UnbrokenCapturedBase" * 13
                    item = ("Item Class: Boots\nRarity: Rare\n" + long_name + "\n" + long_base +
                            "\n--------\nEvasion Rating: 47\n--------\nItem Level: 82\n--------\n+30 to maximum Life")
                    page.evaluate("raw => { window.scenario = 'long'; window.recapture(raw) }", item)
                    name_locator = page.locator(".hud-item-copy strong")
                    assert name_locator.text_content() == long_name
                    assert name_locator.get_attribute("title") == long_name
                    page.keyboard.press("p")
                    page.wait_for_function("document.querySelectorAll('.pc-listing-row').length === 40")
                    rows = page.locator(".pc-listing-row")
                    first, last = rows.first, rows.last
                    first.press("ArrowDown")
                    assert rows.nth(1).evaluate("el => el === document.activeElement")
                    page.keyboard.press("End")
                    assert last.evaluate("el => el === document.activeElement")
                    page.keyboard.press("Enter")
                    assert last.get_attribute("aria-expanded") == "true"
                    assert last.evaluate("el => el === document.activeElement")
                    assert last.locator(".pc-seller-line").get_attribute("title").startswith("UnbrokenSellerName")
                    assert last.evaluate("""el => {
                      const r = el.getBoundingClientRect(), parent = el.closest('.overlay-scroll').getBoundingClientRect()
                      return r.top >= parent.top - 1 && r.bottom <= parent.bottom + 1
                    }""")
                    failures = page.evaluate("""() => [
                      '.overlay-frame', '.hud-compact-item', '.pc-listing-row', '.pc-listing-detail',
                      '.pc-detail-title', '.pc-mod-groups'
                    ].flatMap(s => [...document.querySelectorAll(s)]
                      .filter(el => el.scrollWidth > el.clientWidth + 3)
                      .map(el => [s, el.clientWidth, el.scrollWidth]))""")
                    assert not failures, failures
                    assert detail.locator(".pc-detail-title strong").text_content().startswith("UnbrokenListingName")
                    assert "UnbrokenCopiedModifierText" in detail.text_content()
                    last.press("Enter")
                    assert last.get_attribute("aria-expanded") == "false"
                    page.keyboard.press("Home")
                    assert first.evaluate("el => el === document.activeElement")
                    print("40 listings with long item and modifier text fit and remain keyboard-accessible at 2x density", flush=True)
                if width == 428:
                    page.locator('[data-action="overlay-tab:currency"]').click()
                    page.locator('#overlay-economy-slot').wait_for()
                    page.locator('.overlay-currency-modes [data-action="overlay-currency-mode:offline"]').click()
                    category = page.locator('[data-action="overlay-cat:Rune"]')
                    category.press("Space")
                    results = page.locator('#overlay-currency-results [role="option"]')
                    assert results.count() > 100
                    assert page.locator('#overlay-currency-results [tabindex="0"]').count() == 1
                    results.first.evaluate("el => { window.originalRuneOption = el }")
                    results.first.press("End")
                    assert results.last.get_attribute("aria-selected") == "true"
                    assert results.last.evaluate("el => el === document.activeElement")
                    assert page.evaluate("window.originalRuneOption.isConnected")
                    results.last.press("Home")
                    assert results.first.evaluate("el => el === document.activeElement")
                    search = page.locator("#overlay-currency-query")
                    search.scroll_into_view_if_needed()
                    outer = page.locator(".overlay-scroll")
                    directory = page.locator(".overlay-currency-directory")
                    before = outer.evaluate("el => el.scrollTop")
                    search.press("ArrowUp")
                    assert results.last.get_attribute("aria-selected") == "true"
                    assert directory.evaluate("el => el.scrollTop") > 0
                    assert outer.evaluate("el => el.scrollTop") == before
                    directory_top = directory.evaluate("el => el.scrollTop")
                    page.locator('[data-action="overlay-tab:item"]').click()
                    page.evaluate("window.nativeHudTab('currency')")
                    search.wait_for()
                    assert category.get_attribute("aria-pressed") == "true"
                    assert results.last.get_attribute("aria-selected") == "true"
                    assert directory.evaluate("el => el.scrollTop") == directory_top
                    print("Native Currency tab reopen kept selection and scroll", flush=True)
                    search.fill("Runes")
                    assert category.get_attribute("aria-pressed") == "true"
                    assert results.count() > 100
                    search.fill("SoulCores")
                    assert page.locator('[data-action="overlay-cat:Soul%20Core"]').get_attribute("aria-pressed") == "true"
                    assert results.count() > 24
                    assert search.evaluate("el => el === document.activeElement")
                    assert page.locator(".overlay-frame").evaluate("el => el.scrollWidth <= el.clientWidth + 4")
                    print("Narrow Currency wrapping scrolls the result pane, not the whole overlay", flush=True)
                    source = page.locator("#overlay-conv-from-btn")
                    destination = page.locator("#overlay-conv-to-btn")
                    menu = page.get_by_role("menu")
                    original_directory = search.input_value()
                    original_from = source.get_attribute("data-currency")
                    source.press("Enter")
                    assert menu.get_by_role("menuitemradio", checked=True).evaluate("el => el === document.activeElement")
                    page.keyboard.press("Escape")
                    assert menu.count() == 0 and source.evaluate("el => el === document.activeElement")
                    assert source.get_attribute("data-currency") == original_from
                    assert source.get_attribute("aria-expanded") == "false"
                    assert source.get_attribute("aria-controls") is None
                    destination.press("ArrowDown")
                    items = menu.get_by_role("menuitemradio")
                    assert items.first.evaluate("el => el === document.activeElement")
                    page.keyboard.press("ArrowUp")
                    assert items.last.evaluate("el => el === document.activeElement")
                    page.keyboard.press("Home")
                    assert items.first.evaluate("el => el === document.activeElement")
                    page.keyboard.press("End")
                    last = items.last
                    assert last.evaluate("el => el === document.activeElement")
                    chosen = last.text_content()
                    page.keyboard.press("Enter")
                    assert menu.count() == 0 and destination.evaluate("el => el === document.activeElement")
                    assert destination.get_attribute("data-currency") == chosen
                    assert search.input_value() == original_directory
                    source.press("ArrowUp")
                    assert menu.get_by_role("menuitemradio").last.evaluate("el => el === document.activeElement")
                    page.keyboard.press("Tab")
                    assert menu.count() == 0
                    assert not source.evaluate("el => el === document.activeElement")
                    destination.press("Enter")
                    page.keyboard.press("Shift+Tab")
                    menu.wait_for(state="detached")
                    assert destination.evaluate("el => el === document.activeElement")
                    source.click()
                    assert source.get_attribute("aria-expanded") == "true"
                    destination.click()
                    assert menu.count() == 1
                    assert source.get_attribute("aria-expanded") == "false"
                    assert destination.get_attribute("aria-expanded") == "true"
                    search.click()
                    assert menu.count() == 0
                    assert search.evaluate("el => el === document.activeElement")
                    print("Converter arrows and Home/End stay in the picker; Enter/Escape restore the trigger and Tab exits", flush=True)
                if width == 360:
                    page.locator('[data-action="overlay-tab:field"]').click()
                    page.wait_for_function("typeof window.guideZone === 'function'")
                    page.evaluate("window.guideZone('An untracked area', 21)")
                    grid = page.locator("#overlay-field-list")
                    cards = grid.locator("article.peek")
                    card = cards.nth(2)
                    key = card.locator("details").get_attribute("data-hud-details")
                    detail = grid.locator(f'details[data-hud-details="{key}"]')
                    detail.evaluate("el => { el.open = true }")
                    offset = detail.evaluate("""el => {
                        const grid = el.closest('.overlay-scroll')
                        const card = el.closest('article')
                        grid.scrollTop += card.getBoundingClientRect().top - grid.getBoundingClientRect().top - 12
                        return card.getBoundingClientRect().top - grid.getBoundingClientRect().top
                    }""")
                    assert abs(offset - 12) <= 2, offset
                    page.evaluate("window.guideZone('The Dreadnought', 22)")
                    assert cards.first.get_by_text("Current area").count() == 1
                    assert detail.evaluate("el => el.open")
                    after = detail.evaluate("""el =>
                        el.closest('article').getBoundingClientRect().top -
                        el.closest('.overlay-scroll').getBoundingClientRect().top""")
                    assert abs(after - offset) <= 2, (offset, after)
                    workspace = page.locator(".overlay-scroll")
                    workspace.evaluate("el => { el.scrollTop = 0 }")
                    page.evaluate("window.guideZone('The Dreadnought Vanguard', 23)")
                    assert workspace.evaluate("el => el.scrollTop") == 0
                    page.evaluate("window.guideZone('LongZoneName'.repeat(9), 24)")
                    assert workspace.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                    search = page.locator("#overlay-field-query")
                    assert search.is_visible()
                    print("Narrow Field Guide preserves the open card and stays at the top when not scrolled", flush=True)
                if width == 1280:
                    page.locator('[data-action="overlay-tab:currency"]').click()
                    page.locator('#overlay-economy-slot').wait_for()
                    page.wait_for_function("window.overlayNinjaCommands?.some(call => call.mode === 'show')")
                    page.locator('.overlay-currency-modes [data-action="overlay-currency-mode:offline"]').click()
                    more = page.locator(".overlay-cat-more")
                    more.locator("summary").press("Enter")
                    abyss = more.locator('[data-action="overlay-cat:Abyss"]')
                    abyss.press("Space")
                    assert abyss.get_attribute("aria-pressed") == "true"
                    assert abyss.evaluate("el => el === document.activeElement")
                    browser_results = page.locator('#overlay-currency-results [role="option"]')
                    browser_results.nth(0).press("ArrowDown")
                    assert browser_results.nth(1).get_attribute("aria-selected") == "true"
                    assert browser_results.nth(1).evaluate("el => el === document.activeElement")
                    search = page.locator("#overlay-currency-query")
                    search.press("ArrowDown")
                    assert browser_results.nth(2).get_attribute("aria-selected") == "true"
                    assert search.evaluate("el => el === document.activeElement")
                    abyss.press("Space")
                    assert abyss.get_attribute("aria-pressed") == "false"
                    assert more.evaluate("el => el.open")
                    assert abyss.evaluate("el => el === document.activeElement")
                    print("Currency kept keyboard focus and More categories open", flush=True)
                    page.get_by_role("button", name="Open PoE Ninja").click()
                    assert page.evaluate("window.openedPanel") == "economy"
                    print("Currency opened the PoE Ninja panel, not the retired Exchange", flush=True)
                    page.locator('[data-action="overlay-tab:item"]').click()
                    league = page.locator("#ov-pc-league-btn")
                    menu = page.locator("#ov-pc-league-menu")
                    count = page.evaluate("window.checks.length")
                    league.press("ArrowDown")
                    standard = menu.get_by_role("menuitemradio", name="Standard")
                    hardcore = menu.get_by_role("menuitemradio", name="Hardcore")
                    assert standard.get_attribute("aria-checked") == "true"
                    assert standard.evaluate("el => el === document.activeElement")
                    page.keyboard.press("End")
                    assert hardcore.evaluate("el => el === document.activeElement")
                    page.keyboard.press("ArrowDown")
                    assert standard.evaluate("el => el === document.activeElement")
                    page.keyboard.press("ArrowUp")
                    assert hardcore.evaluate("el => el === document.activeElement")
                    page.keyboard.press("Escape")
                    assert menu.count() == 0
                    assert league.evaluate("el => el === document.activeElement")
                    assert "Standard" in league.inner_text()
                    league.press("Enter")
                    page.keyboard.press("End")
                    page.keyboard.press("Enter")
                    assert menu.count() == 0
                    assert "Hardcore" in league.inner_text()
                    assert league.evaluate("el => el === document.activeElement")
                    assert page.evaluate("window.checks.length") == count
                    league.press("ArrowDown")
                    page.keyboard.press("Shift+Tab")
                    assert menu.count() == 0
                    assert league.evaluate("el => el === document.activeElement")
                    league.press("Enter")
                    page.keyboard.press("Tab")
                    page.wait_for_selector("#ov-pc-league-menu", state="detached")
                    assert not league.evaluate("el => el === document.activeElement")
                    page.evaluate("window.scenario = 'normal'")
                    page.wait_for_selector(".pc-feedback .is-warn", state="detached", timeout=3500)
                    page.keyboard.press("p")
                    page.wait_for_function("checks.at(-1).league === 'Hardcore'")
                    print("Trade league picker uses arrow keys, Escape and Tab, and only sends the chosen league on search", flush=True)
                    page.wait_for_function("document.querySelector('#overlay-price-check-status')?.textContent.includes('listing details loaded')")
                    load_more = page.locator('[data-action="ov-pc-more"]')
                    listings = page.locator(".pc-listing-row")
                    original_listing_count = listings.count()
                    page.evaluate("window.badPagination = true")
                    load_more.press("Enter")
                    page.wait_for_function("document.querySelector('#overlay-price-check-status')?.textContent.includes('unexpected listing details')")
                    assert listings.count() == original_listing_count
                    assert "Load 2 more" in load_more.inner_text()
                    assert load_more.evaluate("el => el === document.activeElement")
                    page.evaluate("window.badPagination = false; window.emptyPagination = true")
                    load_more.press("Enter")
                    page.wait_for_function("document.querySelector('#overlay-price-check-status')?.textContent.includes('retry this batch')")
                    assert listings.count() == original_listing_count
                    assert "Load 2 more" in load_more.inner_text()
                    assert load_more.evaluate("el => el === document.activeElement")
                    page.evaluate("window.emptyPagination = false")
                    load_more.press("Enter")
                    page.wait_for_function("document.querySelector('#overlay-price-check-status')?.textContent === '2 additional listings loaded.'")
                    assert listings.count() == original_listing_count + 2
                    assert load_more.count() == 0
                    assert page.evaluate("document.activeElement?.dataset.action?.match(/^ov-pc-expand:s1[01]$/) !== null && document.activeElement?.matches(\x27.pc-listing-row\x27)")
                    print("Unexpected pagination payload kept the original listings and allowed a correct retry", flush=True)
                    page.locator('[data-action="overlay-tab:currency"]').click()
                    currency_search = page.locator("#overlay-currency-query")
                    currency_search.fill("chaos orb")
                    heading = page.locator("#overlay-currency-card h2")
                    assert heading.inner_text() == "CHAOS ORB"
                    currency_search.fill("not a real currency 84729")
                    assert page.get_by_text("No matching currency", exact=False).is_visible()
                    assert heading.count() == 0
                    currency_search.fill("")
                    assert heading.inner_text() == "CHAOS ORB"
                    assert currency_search.evaluate("el => el === document.activeElement")
                    print("Clearing a no-match currency query restores the last browsed item", flush=True)
                    page.locator('[data-action="overlay-tab:item"]').click()
                if width == 1664:
                    station.evaluate("el => { el.parentElement.open = true }")
                    details = page.locator('[data-hud-details="item-details"]')
                    details.evaluate("el => { el.open = true }")
                    checkbox.evaluate("el => el.click()")
                    calls_before = page.evaluate("window.checks.length")
                    page.locator('[data-action="overlay-tab:currency"]').click()
                    page.locator('[data-action="overlay-tab:item"]').click()
                    assert station.evaluate("el => el.parentElement.open")
                    assert details.evaluate("el => el.open")
                    assert undo.is_enabled()
                    assert page.evaluate("window.checks.length") == calls_before
                    station.evaluate("el => { el.parentElement.open = false }")
                    undo.evaluate("el => el.click()")
                    assert not station.evaluate("el => el.parentElement.open")
                    print("Price Check tab return kept draft and disclosures without another query", flush=True)
                    more_tools = page.locator('[data-hud-details="item-actions"]')
                    more_tools.locator("summary").press("Enter")
                    before_handoff = page.evaluate("window.checks.length")
                    page.evaluate("window.copied = 'preserve clipboard'")
                    more_tools.get_by_role("button", name="Preview in PoB2").click()
                    assert page.evaluate("window.overlayWorkbench.dest") == "pob-preview"
                    assert "Bramble Pace" in page.evaluate("window.overlayWorkbench.text")
                    assert page.evaluate("window.overlayWorkbench.league === 'Standard'")
                    assert page.evaluate("window.copied") == "preserve clipboard"
                    assert page.evaluate("window.checks.length") == before_handoff
                    print("Overlay sent the exact item and league for preview without touching clipboard or Trade", flush=True)
                    page.locator('[data-action="overlay-tab:field"]').click()
                    bosses = page.locator('[data-action="overlay-field-filter:bosses"]')
                    page.wait_for_function("typeof window.guideZone === 'function'")
                    bosses.press("Space")
                    assert bosses.get_attribute("aria-pressed") == "true"
                    assert bosses.evaluate("el => el === document.activeElement")
                    page.evaluate("window.guideZone('The Khari Crossing', 2)")
                    assert bosses.evaluate("el => el === document.activeElement")
                    search = page.locator("#overlay-field-query")
                    search.fill("No matching fake encounter")
                    page.evaluate("window.guideZone('The Dreadnought', 3)")
                    assert search.evaluate("el => el === document.activeElement")
                    assert search.input_value() == "No matching fake encounter"
                    reset = page.locator('[data-action="overlay-field-reset"]')
                    reset.press("Enter")
                    all_guides = page.locator('[data-action="overlay-field-filter:all"]')
                    assert all_guides.evaluate("el => el === document.activeElement")
                    assert search.input_value() == ""
                    summaries = page.locator('#overlay-field-list [data-hud-details^="guide:"] > summary')
                    previous_count = summaries.count()
                    page.locator('[data-action="overlay-field-more"]').press("Enter")
                    assert summaries.count() > previous_count
                    assert summaries.nth(previous_count).evaluate("el => el === document.activeElement")
                    field_grid = page.locator("#overlay-field-list")
                    field_scroll = field_grid.evaluate("el => { el.scrollTop = 500; return el.scrollTop }")
                    assert field_scroll > 0
                    details = field_grid.locator("details").nth(3)
                    details.evaluate("el => { el.open = true }")
                    field_scroll = field_grid.evaluate("el => el.scrollTop")
                    page.locator('[data-action="overlay-tab:item"]').click()
                    page.locator('[data-action="overlay-tab:field"]').click()
                    assert abs(field_grid.evaluate("el => el.scrollTop") - field_scroll) <= 2
                    assert details.evaluate("el => el.open")
                    page.locator('[data-action="overlay-field-less"]').press("Enter")
                    assert page.locator('[data-action="overlay-field-more"]').evaluate("el => el === document.activeElement")
                    pin = page.locator('#overlay-field-list [data-action^="overlay-pin-guide:"]').first
                    pin.press("Space")
                    assert pin.get_attribute("aria-pressed") == "true"
                    assert pin.evaluate("el => el === document.activeElement")
                    pinned = page.locator('[data-action="overlay-field-filter:pinned"]')
                    pinned.press("Space")
                    selected_pin = page.locator('#overlay-field-list [data-action^="overlay-pin-guide:"]').first
                    selected_pin.press("Space")
                    assert page.locator(".overlay-field-empty").count() == 1
                    assert pinned.evaluate("el => el === document.activeElement")
                    print("Field Guide kept keyboard position through filters, zone updates, reset and expansion", flush=True)
                page.close()
            page = browser.new_page(viewport={"width":1280,"height":840})
            page.set_default_timeout(5000)
            page.route("**/*", serve)
            copied_ring = "Item Class: Rings\nRarity: Rare\nAsh Grasp\nRuby Ring\n--------\n+75 to maximum Life"
            page.add_init_script(bridge + "\nwindow.fixtureCopy=" + json.dumps(copied_ring))
            page.goto("http://127.0.0.1:1420/?page=builds")
            button = page.get_by_role("button", name="Price copied item")
            button.wait_for()
            page.wait_for_function("Boolean(window.plannerBounds)")
            assert page.evaluate("window.plannerBounds.y >= document.querySelector('.pob-native-toolbar').getBoundingClientRect().bottom - 1")
            assert page.evaluate("window.clipReads || 0") == 0
            button.click()
            page.wait_for_selector(".wb-workspace")
            assert "Ash Grasp" in page.locator(".wb-workspace").inner_text()
            assert page.evaluate("window.clipReads") == 1
            assert page.evaluate("window.checks.length") == 0
            print("Build Planner toolbar sits outside the native editor bounds and opens the copied item without a Trade query", flush=True)
            page.locator('[data-action="wb-copy-to-pob"]').click()
            baseline = "700\t0\t75\t75\t12\t-20\t75\t0\t40\t75\t0\t10\t75\t0"
            ring1 = "725\t0\t75\t75\t27\t5\t75\t0\t40\t75\t0\t10\t75\t0"
            ring2 = "780\t15\t65\t75\t0\t-20\t75\t0\t40\t75\t0\t10\t75\t0"
            snapshot = "\n".join(["Lumina PoB2 swap v4", copied_ring.encode().hex(),
                                  "Fixture Ranger".encode().hex() + "\t" + "Bossing & Maps".encode().hex(),
                                  baseline + "\t1401", "Ring 1\t" + ring1 + "\t1602", "Ring 2\t" + ring2 + "\t-"])
            page.evaluate("text => window.stagedSwap = text", snapshot)
            page.get_by_role("button", name="Import swap results").click()
            panel = page.get_by_role("region", name="PoB2 swap snapshot")
            panel.wait_for()
            assert panel.locator(".pob-swap-context").inner_text() == "Build: Fixture Ranger | Item set: Bossing & Maps"
            table = panel.get_by_role("table")
            assert table.get_by_role("columnheader").all_inner_texts() == ["Metric", "Current build", "Ring 1", "Ring 2"]
            assert table.get_by_role("row").filter(has=page.get_by_role("rowheader", name="Life", exact=True)).get_by_role("cell").all_inner_texts() == ["700", "725\n+25", "780\n+80"]
            dps = table.get_by_role("row").filter(has=page.get_by_role("rowheader", name="PoB2 Full DPS"))
            assert dps.get_by_role("cell").all_inner_texts() == ["140.1", "160.2\n+20.1", "Unavailable"]
            assert "75% / 75% cap (27 pp over cap; +15 pp overcap)" in table.inner_text()
            assert "65% / 75% cap (10 pp below cap; -10 pp effective; -12 pp overcap)" in table.inner_text()
            page.set_viewport_size({"width": 390, "height": 840})
            toggle = panel.get_by_role("button", name="Hide unchanged stats")
            toggle.press("Enter")
            assert toggle.get_attribute("aria-pressed") == "true"
            assert toggle.evaluate("el => el === document.activeElement")
            assert not table.get_by_role("rowheader", name="Lightning Resistance").count()
            assert table.get_by_role("rowheader", name="PoB2 Full DPS").is_visible()
            assert table.get_by_role("rowheader", name="Fire Resistance").is_visible()
            panel.get_by_role("button", name="Copy comparison").press("Enter")
            page.wait_for_function("window.copied?.includes('PoB2 equipment swap snapshot: Ash Grasp')")
            summary = page.evaluate("window.copied")
            assert "Build: Fixture Ranger | Item set: Bossing & Maps" in summary
            assert "PoB2 Full DPS: 160.2 (+20.1)" in summary
            assert "PoB2 Full DPS: Unavailable" in summary
            assert "Submitted Trade search" not in summary
            assert "Lightning baseline:" in summary
            toggle.press("Enter")
            assert toggle.get_attribute("aria-pressed") == "false"
            assert table.get_by_role("rowheader", name="Lightning Resistance").is_visible()
            assert page.evaluate("window.checks.length") == 0
            picker = panel.get_by_role("combobox", name="Focus slot")
            picker.focus()
            picker.select_option("Ring 2")
            assert picker.evaluate("el => el === document.activeElement")
            assert table.get_by_role("columnheader").all_inner_texts() == ["Metric", "Current build", "Ring 2"]
            life = table.get_by_role("row").filter(has=page.get_by_role("rowheader", name="Life", exact=True))
            assert life.get_by_role("cell").all_inner_texts() == ["700", "780\n+80"]
            panel.get_by_role("button", name="Copy comparison").press("Enter")
            assert "Ring 1:" in page.evaluate("window.copied")
            picker.select_option("")
            assert table.get_by_role("columnheader").all_inner_texts() == ["Metric", "Current build", "Ring 1", "Ring 2"]
            assert page.evaluate("window.checks.length") == 0
            area = panel.get_by_role("region", name="Compare swap metrics by slot")
            area.focus()
            assert area.evaluate("el => el === document.activeElement && el.scrollWidth > el.clientWidth")
            label = table.get_by_role("rowheader", name="Fire Resistance")
            start = label.evaluate("el => el.getBoundingClientRect().left")
            area.press("ArrowRight")
            page.wait_for_function("document.querySelector('.pob-swap-scroll')?.scrollLeft > 10")
            assert abs(label.evaluate("el => el.getBoundingClientRect().left") - start) <= 1
            assert area.evaluate("el => el === document.activeElement")
            page.wait_for_function("""
              (() => {
                const scroller = document.querySelector('.pob-swap-scroll');
                scroller.scrollLeft = scroller.scrollWidth;
                const last = scroller.querySelector('thead th:last-child').getBoundingClientRect();
                const bounds = scroller.getBoundingClientRect();
                const label = scroller.querySelector('thead th:first-child').getBoundingClientRect();
                return last.right <= bounds.right + 1 && last.left >= label.right - 1;
              })()
            """)
            assert panel.locator(".pob-swap-context").evaluate("""
              el => {
                const previous = el.textContent;
                el.textContent = 'GearSet'.repeat(40);
                const fits = el.scrollWidth <= el.clientWidth + 1;
                el.textContent = previous;
                return fits;
              }
            """)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            page.set_viewport_size({"width": 1280, "height": 840})
            panel.get_by_role("button", name="Clear snapshot").press("Enter")
            assert not panel.count()
            assert page.locator('[data-action="wb-preview-in-pob"]').evaluate("el => el === document.activeElement")
            assert page.evaluate("window.clipReads === 1 && window.stagedSwap === null && window.checks.length === 0")
            print("Price Check shows slot-specific imported PoB2 snapshots without a Trade query", flush=True)
            page.evaluate("window.copied = 'leave my clipboard alone'")
            page.get_by_role("button", name="Preview in PoB2", exact=True).click()
            page.get_by_role("button", name="Price copied item").wait_for()
            assert page.evaluate("window.queuedPreview") == copied_ring
            assert page.evaluate("window.copied === 'leave my clipboard alone' && window.clipReads === 1 && window.checks.length === 0")
            print("Preview in PoB2 sent the exact item without touching clipboard or Trade", flush=True)
            page.evaluate("text => { window.stagedSwap = text; window.stagedTicket = '42-previous' }", snapshot)
            page.wait_for_function("window.swapPolls > 0")
            assert page.get_by_role("button", name="Import swap results", exact=True).count() == 1
            assert page.evaluate("window.stagedSwap !== null")
            page.evaluate("window.stagedTicket = '42-123'")
            page.get_by_role("region", name="PoB2 swap snapshot").wait_for()
            assert page.evaluate("window.stagedSwap === null && window.clipReads === 1 && window.checks.length === 0")
            print("Direct preview returns matching swap results automatically, leaving an older result alone", flush=True)
            page.evaluate("window.holdSwapReturn = true")
            page.get_by_role("button", name="Preview in PoB2", exact=True).click()
            page.wait_for_function("typeof window.finishSwapReturn === 'function'")
            page.evaluate("text => { window.originalClock = Date.now; Date.now = () => window.originalClock() + 121000; window.finishSwapReturn(text) }", snapshot)
            page.get_by_text("The preview return expired.", exact=False).wait_for()
            retry = page.get_by_role("button", name="Retry item preview", exact=True)
            assert retry.is_visible()
            assert not page.get_by_role("region", name="PoB2 swap snapshot").count()
            page.evaluate("text => { Date.now = window.originalClock; window.holdSwapReturn = false; window.previewTicket = '42-retry'; window.stagedTicket = '42-retry'; window.stagedSwap = text }", snapshot)
            retry.click()
            page.get_by_role("region", name="PoB2 swap snapshot").wait_for()
            assert page.evaluate("window.queuedPreview") == copied_ring
            assert page.evaluate("window.checks.length") == 0
            page.evaluate("window.previewTicket = null")
            print("An expired in-flight return stays in Build Planner and can be retried without Trade", flush=True)
            page.wait_for_function("typeof window.handoffFromOverlay === 'function'")
            page.evaluate("raw => window.handoffFromOverlay({text: raw, slot: null, league: 'Standard', dest: 'pob-preview'})", copied_ring)
            page.get_by_role("button", name="Import swap results", exact=True).wait_for()
            assert page.evaluate("window.queuedPreview") == copied_ring
            page.evaluate("text => { window.stagedSwap = text; window.stagedTicket = '42-123' }", snapshot)
            page.get_by_role("region", name="PoB2 swap snapshot").wait_for()
            assert page.evaluate("window.copied === 'leave my clipboard alone' && window.checks.length === 0")
            print("Overlay preview returns the same inspected item to the desktop comparison", flush=True)
            page.locator('.sidebar [data-nav="economy"]').click()
            page.wait_for_selector("#economy-web-slot")
            page.evaluate("window.delayPark = true")
            page.evaluate("raw => window.handoffFromOverlay({text:raw, league:'Standard', dest:'pob-preview'})", copied_ring)
            page.wait_for_function("typeof window.finishPark === 'function'")
            # Hold the native panel past the first 750 ms preview poll.
            polls = page.evaluate("window.swapPolls")
            page.wait_for_timeout(900)
            assert page.evaluate("window.swapPolls") == polls
            page.evaluate("text => { window.stagedSwap = text; window.stagedTicket = '42-123'; window.finishPark() }", snapshot)
            page.get_by_role("region", name="PoB2 swap snapshot").wait_for()
            assert page.evaluate("window.swapPolls") > polls
            print("Overlay preview survives a slow PoE Ninja exit", flush=True)
            page.evaluate("window.pausePreview = true")
            page.locator('[data-action="wb-preview-in-pob"]').click()
            page.wait_for_function("typeof window.finishPreview === 'function'")
            page.locator('[data-nav="home"]').first.click()
            assert not page.locator('[data-action="wb-preview-in-pob"]').count()
            page.evaluate("window.finishPreview()")
            page.wait_for_timeout(100)
            assert not page.get_by_role("button", name="Import swap results", exact=True).count()
            print("Late PoB2 handoffs respect newer desktop navigation", flush=True)
            page.close()
            page = browser.new_page(viewport={"width":1280,"height":840})
            page.set_default_timeout(5000)
            page.route("**/*", serve)
            exported = "Lumina PoB2 base: Ruby Ring"
            page.add_init_script(bridge + "\nwindow.fixtureBase=" + json.dumps(exported) + """
              const originalPobInvoke = window.__TAURI_INTERNALS__.invoke;
              window.__TAURI_INTERNALS__.invoke = (cmd, args) => cmd === 'catalog_search' && args?.query === 'Ruby Ring'
                ? Promise.resolve([{id:'ruby', kind:'base', name:'Ruby Ring', category:'Rings', facts:[]}])
                : originalPobInvoke(cmd, args);
            """)
            page.goto("http://127.0.0.1:1420/?page=builds")
            page.get_by_role("button", name="Compare equipped base").click()
            page.get_by_text("PoB2 base comparison only.", exact=True).wait_for()
            assert "Ruby Ring" in page.locator(".wb-workspace").inner_text()
            assert "+100 to maximum Life" not in page.locator(".wb-workspace").inner_text()
            assert page.evaluate("(window.clipReads || 0) === 0 && window.fixtureBase === null && window.checks.length === 0")
            print("Equipped PoB2 export opens a labeled comparison without clipboard or Trade", flush=True)
            page.close()
            for mode in ("overlay", "desktop"):
                page = browser.new_page(viewport={"width":1280,"height":840})
                page.set_default_timeout(6000)
                page.route("**/*", serve)
                setup = bridge.replace("    if(cmd==='trade_leagues') return", """    if(cmd==='trade_leagues' && window.delayLeagues)
                  return new Promise(resolve => { window.finishLeagueList = () => resolve([{id:'Hardcore',text:'Hardcore'}]) })
                if(cmd==='trade_leagues') return""")
                ring = "Item Class: Rings\nRarity: Rare\nAudit Ring\nRuby Ring\n--------\n+75 to maximum Life"
                page.add_init_script(setup + "\nwindow.delayLeagues=true;window.scenario='delay';window.fixtureCopy=" + json.dumps(ring))
                route = "?view=overlay" if mode == "overlay" else "?page=builds"
                page.goto("http://127.0.0.1:1420/" + route)
                if mode == "desktop":
                    page.get_by_role("button", name="Price copied item").click()
                    page.locator('.wb-card-actions [data-action="wb-pc-run"]').click()
                else:
                    page.locator(".pc-filters-drawer").wait_for()
                    page.keyboard.press("p")
                page.wait_for_function("window.checks.length === 1 && typeof window.finishQuery === 'function'")
                assert page.evaluate("window.checks[0].league") == "Standard"
                page.evaluate("window.finishLeagueList()")
                button = page.locator("#ov-pc-league-btn" if mode == "overlay" else "#wb-pc-league")
                chosen_league = button.inner_text if mode == "overlay" else button.input_value
                assert "Standard" in chosen_league()
                page.evaluate("window.finishQuery()")
                page.locator(".pc-listing-row").first.wait_for()
                assert "Standard" in chosen_league()
                assert page.evaluate("window.checks.length") == 1
                print(mode + " kept the submitted league when discovery returned late", flush=True)
                page.close()
            for mode in ("desktop", "overlay"):
                page = browser.new_page(viewport={"width":1280,"height":840})
                page.set_default_timeout(6000)
                page.route("**/*", serve)
                setup = bridge.replace("      if(scenario==='origins')", """      if(scenario==='unknown-age') {
                    const asks = Array.from({length:5}, (_, i) => ({
                      ...row(9+i,i), account:'Audit seller '+i, price_currency:'exalted',
                      indexed:i===0 ? new Date(Date.now()).toISOString() :
                        i===1 ? new Date(Date.now()+4*86400000).toISOString() : null
                    }));
                    if (window.failRefresh === 'offline') throw new Error('Test connection unavailable');
                    if (window.failRefresh === 'limit') return {...result, rate_limited_secs:3};
                    if (window.loseDetails) return {...result, query_id:'refresh', trade_url:result.trade_url.replace('/test','/refresh'),
                      listings:[], missing_details:2, total:2, more_ids:[]};
                    return {...result, listings:[...asks, asks[0]], missing_details:2, total:asks.length+2, more_ids:[]};
                  }
                  if(scenario==='origins')""")
                ring = "Item Class: Rings\nRarity: Rare\nAudit Ring\nRuby Ring\n--------\n+75 to maximum Life"
                page.add_init_script(setup + "\nwindow.scenario='unknown-age';window.fixtureCopy=" + json.dumps(ring))
                page.goto("http://127.0.0.1:1420/" + ("?view=overlay" if mode == "overlay" else "?page=builds"))
                if mode == "desktop":
                    page.get_by_role("button", name="Price copied item").click()
                    page.locator('.wb-card-actions [data-action="wb-pc-run"]').click()
                else:
                    page.locator(".pc-filters-drawer").wait_for()
                    page.keyboard.press("p")
                page.get_by_text("4 of 5 asks in the estimate have an unknown listing age.", exact=True).wait_for()
                assert page.locator(".pc-listing-row").count() == 5
                assert page.get_by_text("Trade did not return details for 2 requested listings. Those asks are not in the estimate.", exact=True).is_visible()
                assert page.get_by_text("Freshness unverified", exact=False).count() >= 1
                page.evaluate("window.copied = ''")
                page.get_by_role("button", name="Copy estimate").click()
                page.wait_for_function("window.copied.includes('Trade did not return details for 2 requested listings')")
                copied = page.evaluate("window.copied")
                assert "unknown listing age" in copied
                assert "Submitted Trade search: https://www.pathofexile.com/trade2/search/poe2/Standard/test" in copied
                page.evaluate("window.loseDetails = true; window.copied = ''")
                prefix = "ov-pc" if mode == "overlay" else "wb-pc"
                page.locator('[data-action="' + prefix + '-refresh"]').first.click()
                page.get_by_text("Trade returned no listing details for this refresh. Showing the previous results.", exact=True).wait_for()
                retained = page.locator(".pc-retained-sample")
                assert "Trade returned no listing details on refresh" in retained.inner_text()
                assert page.locator(".pc-listing-row").count() == 5
                page.get_by_role("button", name="Copy estimate").click()
                page.wait_for_function("window.copied.includes('/Standard/test')")
                assert "/Standard/refresh" not in page.evaluate("window.copied")
                assert "Previous results: Trade returned no listing details on refresh" in page.evaluate("window.copied")
                page.evaluate("window.loseDetails = false; window.copied = ''")
                page.locator('[data-action="' + prefix + '-refresh"]').first.click()
                page.wait_for_function("window.checks.length === 3")
                page.get_by_text("Trade returned no listing details for this refresh. Showing the previous results.", exact=True).wait_for(state="detached")
                page.get_by_role("button", name="Copy estimate").click()
                page.wait_for_function("window.copied.includes('/Standard/test')")
                assert "Previous results:" not in page.evaluate("window.copied")
                assert retained.count() == 0
                for failure, feedback, warning in [
                    ("offline", "Test connection unavailable", "the latest Trade search failed"),
                    ("limit", "PoE2 Trade rate limit cooling down", "Trade rate-limited the latest search"),
                ]:
                    page.evaluate("mode => { window.failRefresh = mode; window.copied = '' }", failure)
                    page.locator('[data-action="' + prefix + '-refresh"]').first.click()
                    page.get_by_text(feedback, exact=False).first.wait_for()
                    assert page.locator(".pc-listing-row").count() == 5
                    page.get_by_role("button", name="Copy estimate").click()
                    page.wait_for_function("warning => window.copied.includes('Previous results: ' + warning)", arg=warning)
                    assert warning in retained.inner_text()
                page.get_by_text("PoE2 Trade rate limit cooling down", exact=False).first.wait_for(state="detached", timeout=6000)
                assert "Trade rate-limited the latest search" in retained.inner_text()
                page.get_by_role("button", name="Pin estimate").click()
                pin = page.locator(".desk-pin")
                assert "Trade rate-limited" in pin.locator(".desk-pin-retained").inner_text()
                assert "0%" in pin.locator("b").first.inner_text()
                page.get_by_text("Result options", exact=True).first.click()
                page.locator('[data-action="' + prefix + '-sample:instant"]').click()
                assert "0%" not in pin.locator("b").first.inner_text()
                assert "No percentage comparison" in pin.locator(".desk-pin-context").inner_text()
                searches = page.evaluate("window.checks.length")
                page.get_by_role("button", name="Reuse filters").click()
                assert "0%" in pin.locator("b").first.inner_text()
                assert pin.locator(".desk-pin-context").count() == 0
                assert page.evaluate("window.checks.length") == searches
                print(mode + " restores the pinned sample without making a Trade request", flush=True)
                page.close()
            page = browser.new_page(viewport={"width":1280,"height":840})
            page.set_default_timeout(6000)
            page.route("**/*", serve)
            setup = bridge.replace("      if(scenario==='origins')", """      if(scenario==='incomplete-first')
                return {...result, listings:[], total:2, missing_details:2, more_ids:[]}
              if(scenario==='origins')""")
            boots = ("Item Class: Boots\nRarity: Rare\nAudit Boots\nWrapped Sandals\n--------\nEvasion Rating: 320"
                     "\n--------\n25% increased Movement Speed\n+95 to maximum Life\n+30% to Fire Resistance\n+31% to Cold Resistance")
            page.add_init_script(setup + "\nwindow.scenario='incomplete-first';window.fixtureCopy=" + json.dumps(boots))
            page.goto("http://127.0.0.1:1420/?page=builds")
            page.get_by_role("button", name="Price copied item").click()
            page.locator('.wb-card-actions [data-action="wb-pc-run"]').click()
            page.get_by_text("Trade found matches but returned no listing details. Refresh this search or open it in Trade.", exact=True).wait_for()
            assert page.evaluate("window.checks.length") == 1
            assert not page.get_by_text("No matching live listings found", exact=False).count()
            print("An incomplete first batch does not trigger wider filters or a false no-match result", flush=True)
            page.close()
            page = browser.new_page(viewport={"width":1280,"height":840})
            page.set_default_timeout(6000)
            page.route("**/*", serve)
            page.add_init_script(bridge + """
              if (location.search.includes('withProxy')) {
                const saved = JSON.parse(localStorage.getItem('lumina.intelligence.v1'))
                localStorage.setItem('lumina.intelligence.v1', JSON.stringify({...saved, proxy:'https://fixture.invalid'}))
              }
              const originalCurrencyInvoke = window.__TAURI_INTERNALS__.invoke;
              const snapshots = [{league:'Standard',category:'Currency',primary:'chaos',primary_name:'Chaos Orb',
                observed_at:Date.now(),valid_until:Date.now()+3600000,quotes:[
                  {id:'divine',name:'Divine Orb',details_id:'divine-orb',price:1,trend:[],trend_pair:null}
                ]}];
              window.ninjaCommands = [];
              window.overlayCurrencyCalls = [];
              window.__TAURI_INTERNALS__.invoke = async (name, args) => {
                if (name==='plugin:event|listen' && args.event==='game-currency-copied') {
                  window.gameCurrencyCopy = (raw, sequence = 5) => window.callbacks[args.handler]({payload:{raw, sequence}});
                }
                if (name==='plugin:event|listen' && args.event==='game-price-item-copied') {
                  window.gamePriceItemCopy = (raw, sequence = 6) => window.callbacks[args.handler]({payload:{raw, sequence}});
                }
                if (name==='set_currency_copy_watch') { window.watchGameCurrency = args.enabled; window.watchGameItems = args.priceCheck; }
                if (name==='open_copied_price_check') { window.priceCheckCopy = args.sequence; return null; }
                if (name==='open_copied_currency_overlay') {
                  window.overlayCurrencyCalls.push(args);
                  return args.sequence !== 4;
                }
                if (name==='economy_panel') {
                  window.ninjaCommands.push(args);
                  if (args.mode === 'activate-currency' && args.copySequence === 4) throw 'Currency copy is no longer current.';
                  return null;
                }
                if (name==='overlay_market_bundle' || name==='refresh_overlay_economy') {
                  window.currencySnapshotsRead = true;
                  return { league:'Standard', snapshots, market:null };
                }
                return originalCurrencyInvoke(name,args);
              };
            """)
            page.goto("http://127.0.0.1:1420/?page=settings")
            page.locator("#settings-tab-overlay").click()
            watch = page.locator("#ninja-on-currency-copy")
            page.wait_for_function("typeof window.gameCurrencyCopy === 'function'")
            raw_currency = "Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 2/10"
            assert watch.is_checked()
            item_watch = page.locator("#price-check-on-game-copy")
            assert item_watch.is_checked()
            page.wait_for_function("window.watchGameCurrency === true && window.watchGameItems === true && typeof window.gamePriceItemCopy === 'function'")
            page.evaluate("window.gamePriceItemCopy('ordinary clipboard text', 9)")
            assert page.evaluate("window.priceCheckCopy === undefined")
            item_watch.uncheck()
            page.wait_for_function("window.watchGameItems === false")
            page.evaluate("raw => window.gamePriceItemCopy(raw, 8)", boots)
            assert page.evaluate("window.priceCheckCopy === undefined")
            item_watch.check()
            page.wait_for_function("window.watchGameItems === true")
            page.evaluate("raw => window.gamePriceItemCopy(raw, 6)", boots)
            page.wait_for_function("window.priceCheckCopy === 6")
            assert page.evaluate("window.checks.length === 0 && window.ninjaCommands.length === 0")
            watch.uncheck()
            page.wait_for_function("window.watchGameCurrency === false")
            page.evaluate("raw => window.gameCurrencyCopy(raw)", raw_currency)
            assert page.evaluate("window.overlayCurrencyCalls.length") == 0
            watch.check()
            page.wait_for_function("window.watchGameCurrency === true")
            page.evaluate("window.gameCurrencyCopy('Divine Orb'); window.gameCurrencyCopy('Item Class: Stackable Currency\\nRarity: Currency\\nUnknown Orb')")
            assert page.evaluate("window.overlayCurrencyCalls.length") == 0
            page.evaluate("raw => window.gameCurrencyCopy(raw, 4)", raw_currency)
            page.wait_for_function("window.overlayCurrencyCalls.some(call => call.sequence === 4)")
            assert not page.evaluate("window.ninjaCommands.some(call => call.mode === 'show')")
            page.evaluate("raw => window.gameCurrencyCopy(raw, 5)", raw_currency)
            expected = "https://poe.ninja/poe2/economy/standard/currency/divine-orb"
            page.wait_for_function("url => window.overlayCurrencyCalls.some(call => call.sequence === 5 && call.currencyUrl === url)", arg=expected)
            assert page.evaluate("window.checks.length === 0 && !window.clipReads && window.copied === undefined")
            print("Default currency copy opens the exact currency page inside the overlay only for a current copy", flush=True)
            page.locator('.sidebar button[data-nav="home"]').click()
            page.wait_for_selector("#economy-web-slot", state="detached")
            page.evaluate("window.ninjaCommands = []")
            page.keyboard.press("Control+k")
            page.fill("#global-search", "Divine Orb")
            page.keyboard.press("Enter")
            page.wait_for_function("url => window.ninjaCommands.some(call => call.mode === 'show' && call.currencyUrl === url)", arg=expected)
            assert not page.evaluate("window.ninjaCommands.some(call => call.mode === 'activate-currency')")
            print("Currency search opens the selected league and currency without a game copy", flush=True)
            page.goto("http://127.0.0.1:1420/?page=settings&withProxy")
            page.wait_for_function("window.gameCurrencyCopy && window.currencySnapshotsRead && window.watchGameCurrency")
            page.evaluate("raw => window.gameCurrencyCopy(raw, 17)", raw_currency)
            page.wait_for_function("url => window.overlayCurrencyCalls.some(call => call.sequence === 17 && call.currencyUrl === url)", arg=expected)
            assert not page.evaluate("window.ninjaCommands.length || window.checks.length")
            print("Currency copy respects the switch with a saved converter proxy", flush=True)
            page.close()
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    check(parser.parse_args().dist.resolve())
