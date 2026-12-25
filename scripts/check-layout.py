"""Check desktop interactions and the sample inspector in headless Edge against a local Vite server."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / "test-results" / "layout"
SAMPLE = """async tab => {
    const {overlayBody} = await import('/src/overlay.ts')
    const {SAMPLE_ITEM, parseItem} = await import('/src/items.ts')
    const {buildPriceCheckDraft} = await import('/src/trade-search.ts')
    const {decodeState} = await import('/src/state.ts')
    const priceCheck = {
        prefix: 'ov-pc', mode: 'compact',
        draft: buildPriceCheckDraft(parseItem(SAMPLE_ITEM), 'Conquerors of Wraeclast'),
        leagues: [], loading: false, dirty: false, filtersOpen: true, cooldownRemainingSecs: 0,
        desktop: true, hasActiveSession: false, bundle: null, defaultCurrency: 'Exalted Orb'
    }
    document.getElementById('app').innerHTML = overlayBody(
        SAMPLE_ITEM, tab, 'Square of the Saviour', decodeState(null), undefined, undefined,
        null, '', '', {priceCheck, historyCount: 4}
    )
    await document.fonts.ready
}"""


def check(page, url, axe=None):
    violations = {}
    if axe:
        page.add_init_script(path=axe)

    def audit(name):
        if not axe:
            return
        failures = page.evaluate("""async () => {
            const result = await axe.run(document, {
                runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']},
                resultTypes: ['violations']
            })
            return result.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])
        }""")
        if failures:
            violations[name] = failures

    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(7000)
    page.goto(url)
    page.wait_for_selector(".shell")
    page.evaluate("document.fonts.ready")

    def capture(name):
        audit(name)
        page.screenshot(path=OUT / (name + ".png"), animations="disabled")

    def click(action):
        page.locator(f'[data-action="{action}"]').first.click()

    def search(term):
        page.keyboard.press("Control+k")
        page.locator("#global-search").fill(term)

    def enter():
        page.keyboard.press("Enter")
        page.wait_for_selector("#search-dialog", state="hidden")

    capture("overview")
    for w,h in [(1260,840), (820,560), (680,520)]:
        page.set_viewport_size({"width":w, "height":h})
        for retired in ["atlas", "exchange", "journal"]:
            assert not page.locator(f'.sidebar [data-nav="{retired}"]').count()
        for section in ["database","craft","guides","builds","solved","economy","account","settings","home"]:
            page.locator(f'.sidebar [data-nav="{section}"]').first.evaluate("el => el.click()")
            page.wait_for_selector({"craft": "#craft-web-slot", "solved": "#solved-web-slot", "economy": "#economy-web-slot", "builds": "#pob-native-workspace"}.get(section, "main h1"))
            page.evaluate("document.fonts.ready")
            audit(f"{section}-{w}")
            assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), (w, section)
    page.set_viewport_size({"width":1440, "height":900})
    before = page.evaluate("localStorage.getItem('lumina.v1')")
    click("quickstart-sample")
    page.wait_for_selector("#drop-compare[open]")
    assert page.locator(".dc-card").count() == 3
    capture("compare")
    page.click('[data-mode="Changes"]')
    assert page.locator(".dc-scroll").get_by_text("Level", exact=True).count() == 0
    page.click('[data-ref="1"]')
    assert page.locator(".dc-name").first.inner_text() == "Bramble Pace"
    page.click('[data-mode="Modifiers"]')
    assert page.locator(".dc-mod").count() > 3
    page.keyboard.press("Escape")
    assert page.evaluate("localStorage.getItem('lumina.v1')") == before
    assert not page.locator("#drop-compare[open]").count()
    search("Item Price Check")
    enter()
    assert page.locator("main h1").inner_text().lower() == "item price check"
    search("divine orb")
    assert page.locator(".qs-preview h2").inner_text() == "Divine Orb"
    page.keyboard.press("ArrowDown")
    assert page.locator("#global-search").evaluate("el => el === document.activeElement")
    page.keyboard.press("ArrowUp")
    enter()
    assert page.locator('.sidebar [data-nav="economy"]').first.evaluate("el => el.classList.contains('active')")
    search("Waystone risk")
    enter()
    page.wait_for_selector("#risk-result", state="attached")
    search("clearfell")
    page.focus(".qs-scopes button:last-child")
    page.keyboard.press("Tab")
    assert page.locator(".qs-preview:focus").count() == 1
    page.keyboard.press("Escape")
    page.wait_for_selector("#search-dialog", state="hidden")
    search("clearfell")
    page.get_by_role("button", name="Guide", exact=True).click()
    assert page.locator(".qs-scopes [aria-pressed=true]").inner_text() == "Guide"
    capture("guide-search")
    enter()
    page.wait_for_selector("#guide-list")
    search("preview overlay")
    enter()
    click("overlay-try-sample")
    page.locator('[data-hud-details="item-actions"] > summary').click()
    click("overlay-compare-drops")
    assert page.locator(".dc-card").count() == 3
    page.keyboard.press("Escape")
    assert page.locator("#preview-dialog").is_visible()
    page.keyboard.press("?")
    page.wait_for_selector("#hud-keys:popover-open")
    capture("shortcuts")
    page.keyboard.press("Escape")
    assert page.locator("#preview-dialog").is_visible() and not page.locator("#hud-keys").is_visible()
    click("overlay-tab:currency")
    page.locator("#overlay-currency-query").press("?")
    assert not page.locator("#hud-keys").is_visible()
    page.click(".hud-key-trigger")
    page.click("#hud-keys button")
    click("overlay-cat:Conquerors")
    conquerors = json.loads((OUT.parents[1] / "src/currency-data.json").read_bytes())["groups"]["Conquerors"]
    options = page.locator("#overlay-currency-results [role=option]")
    assert options.count() == len(conquerors) and options.count() > 0
    assert all(name in options.first.locator("..").inner_text() for name, _ in conquerors)
    click("close-overlay")
    page.click(".price-shortcut")
    current, other = page.evaluate("""async () => {
        const {SAMPLE_CURRENT, SAMPLE_ITEM} = await import('/src/items.ts')
        return [SAMPLE_CURRENT, SAMPLE_ITEM]
    }""")
    page.fill("#item-input", current)
    click("inspect")
    click("compare-drops")
    page.click("[data-add]")
    page.fill(".dc-form textarea", other.replace("Boots", "Rings"))
    page.click("[data-submit]")
    assert "same item class" in page.inner_text(".dc-message")
    page.fill(".dc-form textarea", other)
    page.locator(".dc-form textarea").press("Control+Enter")
    assert page.locator(".dc-card").count() == 2
    assert "-10 pp" in page.inner_text(".dc-scroll")
    page.click('[data-inspect="1"]')
    assert page.locator(".item-card h2").first.inner_text().lower() == "bramble pace"
    click("compare-drops")
    assert page.locator(".dc-card").count() == 2
    for name in ["Hollow Trail", "Quiet Walk"]:
        page.click("[data-add]")
        page.fill(".dc-form textarea", other.replace("Bramble Pace", name))
        page.click("[data-submit]")
    assert page.locator(".dc-card").count() == 4
    page.click("[data-add]")
    page.fill(".dc-form textarea", other.replace("Bramble Pace", "Fifth Pair"))
    page.click("[data-submit]")
    assert "free a column" in page.inner_text(".dc-message")
    page.click("[data-add]")
    page.click('[data-pick="3"]')
    page.click('[data-pick="2"]')
    page.set_viewport_size({"width": 428, "height": 720})
    capture("compare-small")
    page.keyboard.press("Escape")
    for w, h in [(960, 600), (660, 480), (428, 720)]:
        page.set_viewport_size({"width": w, "height": h})
        search("divine orb")
        assert page.locator("#search-dialog").evaluate(
            "el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth"
        ), w
        page.keyboard.press("Escape")

    page.set_viewport_size({"width": 1260, "height": 840})
    page.locator('.sidebar [data-nav="settings"]').first.click()
    click("settings-tab:backup")
    with page.expect_download() as exported:
        click("backup-export")
    backup = exported.value.path().read_bytes()
    saved = json.loads(backup)
    assert saved["version"] == 2
    click("settings-tab:log")
    page.locator("#inspect-on-paste").click()
    changed = page.evaluate("localStorage.getItem('lumina.v1')")
    assert json.loads(changed)["inspectOnPaste"] != saved["state"]["inspectOnPaste"]
    click("settings-tab:backup")

    def restore(data):
        page.locator("#backup-import").set_input_files({
            "name": "workspace.json", "mimeType": "application/json", "buffer": data
        })

    restore(b'{"version":2,"state":{}}')
    page.get_by_text("incomplete or damaged", exact=False).wait_for()
    assert not page.locator("#confirm-dialog[open]").count()
    restore(backup)
    page.click('#confirm-dialog button[value="cancel"]')
    assert page.evaluate("localStorage.getItem('lumina.v1')") == changed
    # Neither imported copy setting may change this profile on restart.
    saved["state"]["ninjaOnCurrencyCopy"] = False
    saved["state"]["priceCheckOnGameCopy"] = False
    legacy_budget = {
        "id": "legacy-boots-budget", "name": "Boots Craft", "league": "Standard",
        "currency": "Exalted Orb", "attempts": 4, "hitChance": 25,
        "materials": [{"name": "Divine Orb", "count": 2, "price": {"amount": 2, "currency": "Divine Orb"}}],
    }
    saved["craftLibrary"] = {"activeId": legacy_budget["id"], "budgets": [legacy_budget]}
    legacy_inventory = [{
        "id": "11111111-1111-4111-8111-111111111111", "savedAt": 1000, "note": "From backup",
        "raw": "Item Class: Rings\nRarity: Normal\nRuby Ring\n--------\nItem Level: 75",
    }]
    saved["craftInventory"] = legacy_inventory
    restore(json.dumps(saved).encode())
    page.click('#confirm-dialog button[value="confirm"]')
    page.get_by_text("Lumina backup restored.", exact=True).wait_for()
    assert page.evaluate("JSON.parse(localStorage.getItem('lumina.craft-inventory.v1'))") == legacy_inventory
    assert page.evaluate("JSON.parse(localStorage.getItem('lumina.craft-library.v1')).budgets[0].name") == "Boots Craft"
    page.reload()
    page.wait_for_selector(".shell")
    restored = page.evaluate("JSON.parse(localStorage.getItem('lumina.v1'))")
    for key in ("ninjaOnCurrencyCopy", "priceCheckOnGameCopy"):
        assert restored[key] == json.loads(changed)[key]
    page.locator('.sidebar [data-nav="craft"]').first.evaluate("el => el.click()")
    page.wait_for_selector("#craft-web-slot")
    assert not page.locator("#craft-material-form, .lumina-craft-studio").count()
    page.locator('.sidebar [data-nav="settings"]').first.click()
    click("settings-tab:backup")
    with page.expect_download() as reexported:
        click("backup-export")
    roundtripped = json.loads(reexported.value.path().read_bytes())
    assert roundtripped["craftInventory"] == legacy_inventory
    assert roundtripped["craftLibrary"]["budgets"][0]["name"] == "Boots Craft"
    assert roundtripped["craftLibrary"]["budgets"][0]["materials"][0]["name"] == "Divine Orb"
    click("settings-tab:log")
    assert page.locator("#inspect-on-paste").is_checked() == saved["state"]["inspectOnPaste"]

    # Hold a catalog request until focus leaves the query. Enter must not
    # navigate away while someone is tabbing through filters or the preview.
    page.evaluate("""async () => {
        const {openQuickSearch} = await import('/src/quick-search.ts')
        openQuickSearch(document.querySelector('#search-dialog'), {
            pages: [], recent: [], commands: [], art: () => '',
            lookup: () => new Promise(resolve => { window.finishLookup = resolve }),
            openRecord: () => { window.unexpectedNavigation = true },
        })
    }""")
    page.fill("#global-search", "qa lookup")
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    page.wait_for_function("typeof window.finishLookup === 'function'")
    page.evaluate("""window.finishLookup([{name: 'QA lookup', kind: 'gem', category: 'Gem', facts: []}])""")
    page.wait_for_selector("#qs-0")
    assert page.locator("#search-dialog[open]").count() and not page.evaluate("window.unexpectedNavigation")
    page.keyboard.press("Escape")


    page.goto(url + "?view=overlay")
    page.wait_for_selector("#app", state="attached")
    for w, h in [(1280, 840), (960, 600), (428, 720)]:
        page.set_viewport_size({"width": w, "height": h})
        for tab in ["item", "currency", "field", "build"]:
            page.evaluate(SAMPLE, tab)
            page.wait_for_selector(f'.overlay-panel[data-panel="{tab}"]')
            capture(f"hud-{w}-{tab}")
            overflow = page.locator(
                ".overlay-panel,.overlay-frame,.overlay-scroll,.overlay-topbar,.overlay-footer,"
                ".overlay-col,.pc-card,.overlay-grid,.overlay-tabs"
            ).evaluate_all("els => els.filter(x => x.scrollWidth > x.clientWidth + 3).map(x => x.className)")
            assert not overflow, (tab, w, overflow)
    banners = page.evaluate(r"""performance.getEntriesByType('resource')
        .filter(x => /eclipse|citadel|shrine|workbench|planner\.webp|stone\.webp/.test(x.name)).map(x => x.name)""")
    assert not banners, banners
    assert not errors, errors
    if axe:
        report = OUT / "accessibility.json"
        report.write_text(json.dumps(violations, indent=2), encoding="utf8")
        assert not violations, f"Accessibility failures in {list(violations)}. See {report}"
    print(f"Passed 27 desktop layouts, comparison, search, backup restore and 12 HUD layouts. Screenshots in {OUT}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=1420)
    parser.add_argument("--axe", type=Path, help="Optional local axe.min.js for automated accessibility checks")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        try:
            check(browser.new_page(viewport={"width": 1440, "height": 900}), f"http://127.0.0.1:{args.port}/", args.axe)
        finally:
            browser.close()
