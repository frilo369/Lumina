"""Offline browser checks for Lumina's three HUD panels and disclosures."""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(port, axe, screenshots):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        try:
            context = browser.new_context()
            base = f"http://127.0.0.1:{port}/"
            context.route("**/*", lambda route:
                          route.continue_() if route.request.url.startswith(base) else route.abort())
            page = context.new_page()
            page.set_default_timeout(7000)
            if axe:
                page.add_init_script(path=axe)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(base + "?view=overlay")
            empty = page.locator('.overlay-start-card')
            empty.wait_for()
            assert empty.locator('.overlay-capture-steps li').count() == 2
            assert page.locator('[data-action="close-overlay"]').count() == 1
            assert page.locator('.overlay-footer').count() == 0
            assert empty.locator('[data-action^="overlay-tab"]').count() == 0
            page.locator('[data-action="overlay-try-sample"]').click()
            page.locator("[data-hud-details='item-actions']").wait_for()
            page.evaluate("""async () => {
                const {saveBuildCompassSnapshot} = await import('/src/build-compass.ts')
                const now = Date.now()
                saveBuildCompassSnapshot({
                   id:'fixture',name:'Fixture Deadeye',className:'Ranger',ascendancy:'Deadeye',level:45,
                   mainSkill:'Ice Shot',dirty:false,updatedAt:now,calculatedAt:now,dps:1500,
                   life:1234,es:190,ehp:2550,spiritFree:25,str:40,dex:80,int:35,
                   resistances:{fire:50,fireCap:75,cold:25,coldCap:75,lightning:60,lightningCap:75,chaos:4,chaosCap:75},
                   equippedCount:7,totalCoreSlots:9,emptyCoreSlots:['Boots','Ring'],
                   unspentPassives:1,unspentAscendancy:0,noteExcerpt:'Test a cold resistance ring.',
                   alerts:[{tone:'is-warn',title:'Spend a passive point',detail:'One point available.'}]
                })
            }""")
            for width, height in ((1180, 760), (960, 600), (428, 720), (360, 640)):
                page.set_viewport_size({"width": width, "height": height})

                def audit(tab):
                    page.locator(f'.overlay-panel[data-panel="{tab}"]').wait_for()
                    assert page.locator(".overlay-frame").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), (width, tab)
                    assert page.locator(".overlay-topbar").evaluate("el => el.scrollWidth <= el.clientWidth + 1"), (width, tab)
                    assert page.locator(".overlay-topbar .hud-key-trigger").count() == 1
                    assert page.locator(".overlay-topbar [aria-pressed=true][data-action^='overlay-tab:']").count() == 1
                    if screenshots:
                        screenshots.mkdir(parents=True, exist_ok=True)
                        page.screenshot(path=screenshots / f"{width}-{tab}.png")
                    if axe:
                        violations = page.evaluate("""async () => {
                          const report = await axe.run(document, {
                            runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},
                            resultTypes:['violations']
                          });
                          return report.violations.map(v => ({id:v.id,targets:v.nodes.map(n=>n.target)}))
                        }""")
                        assert not violations, (width, tab, violations)

                page.locator('[data-action="overlay-tab:item"]').click()
                more = page.locator('details[data-hud-details="item-actions"]')
                assert not more.locator('[data-action="overlay-compare-drops"]').is_visible()
                assert page.locator('[data-action="overlay-trade-search"]').is_visible()
                more.locator("summary").focus()
                page.keyboard.press("Enter")
                assert more.locator('[data-action="overlay-compare-drops"]').is_visible()
                audit("item")
                more.locator("summary").press("Enter")

                page.locator('.hud-key-trigger').click()
                page.locator('#hud-keys:popover-open').wait_for()
                page.keyboard.press('Escape')
                assert not page.locator('#hud-keys').is_visible()

                # Typing slash from a non-editable control jumps to and focuses the quote search.
                page.keyboard.press("/")
                search = page.locator("#overlay-currency-query")
                assert search.evaluate("el => el === document.activeElement")
                assert page.locator("#overlay-conv-readout").is_visible()
                assert page.locator('[data-action="overlay-page:economy"]').count() == 1
                audit("currency")
                if width == 428:
                    start = page.locator(".overlay-conv-title").bounding_box()
                    footer = page.locator(".overlay-footer").bounding_box()
                    assert start and footer and start["y"] < footer["y"], (start, footer)

                page.locator('[data-action="overlay-tab:field"]').click()
                step = page.locator("[data-hud-details^='guide:']").first
                key = step.get_attribute("data-hud-details")
                steps = page.locator('[data-hud-details="' + key + '"]')
                summary = steps.locator("summary")
                assert not steps.locator(".hud-disclosure-body").is_visible()
                summary.focus()
                page.keyboard.press("Enter")
                assert steps.locator(".hud-disclosure-body").is_visible()
                page.evaluate("""async () => {
                    const {readState,saveStateSnapshot} = await import('/src/state.ts')
                    const key = 'lumina.v1'
                    saveStateSnapshot(readState())
                    window.dispatchEvent(new StorageEvent('storage', {key,newValue:localStorage.getItem(key)}))
                }""")
                assert steps.locator(".hud-disclosure-body").is_visible()
                assert summary.evaluate("el => el === document.activeElement")
                audit("field")
                assert not page.locator('[data-action="overlay-start-session"]').count()
                summary.press("Enter")

                assert page.locator('[data-action="overlay-tab:build"]').count() == 0
                assert page.locator(".overlay-tabs button").count() == 3
                page.keyboard.press("4")
                assert page.locator('.overlay-panel[data-panel="field"]').count() == 1
                print(f"HUD {width}x{height}: three panels, keyboard and preserved guide state passed.")
            page.evaluate("""async () => {
                const {readState,saveStateSnapshot} = await import('/src/state.ts')
                const key = 'lumina.v1'
                saveStateSnapshot({...readState(), session: {
                    name:'A very long fixture session for the narrow HUD',
                    startedAt:Date.now()-1000,entries:[]
                }})
                window.dispatchEvent(new StorageEvent('storage',{key,newValue:localStorage.getItem(key)}))
            }""")
            session = page.get_by_role("group", name="Map session")
            assert session.count() == 0
            assert not page.locator('[data-action="overlay-log-map"]').count()
            assert page.evaluate("JSON.parse(localStorage.getItem('lumina.v1')).session.entries.length") == 0
            assert not errors, errors
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5228)
    parser.add_argument("--axe", type=Path)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    check(args.port, str(args.axe.resolve()) if args.axe else None, args.screenshots)
