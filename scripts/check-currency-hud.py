"""Offline Currency HUD geometry and provenance at normal and narrow sizes."""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright


FIXTURE = """<!doctype html><html lang="en"><head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1"><title>Lumina Currency HUD</title>\n<link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/controls.css">\n</head><body class="overlay-mode"><div id="app"></div></body></html>"""
RENDER = """async defaultCurrency => {
    const {overlayBody} = await import('/src/overlay.ts')
    const {decodeState} = await import('/src/state.ts')
    const now = Date.now() - 60 * 60 * 1000
    const bundle = {league:'Standard', market:null, snapshots:[{
      league:'Standard', category:'Currency', primary:'exalted', primary_name:'Exalted Orb',
      observed_at:now, valid_until:now+60*60*1000,
      quotes:[{id:'x',name:'Divine Orb',price:200,trend:[-2,0,3]},
              {id:'y',name:'Chaos Orb',price:1,trend:[-2,0,1]}]
    }]}
    document.getElementById('app').innerHTML = overlayBody(
      null, 'currency', null, decodeState(null), undefined, undefined, null, '', '',
      { selected:'Divine Orb', quantity:2, bundle, defaultCurrency, showExternal:false }
    )
    await document.fonts.ready
}"""


def check(port, axe):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        try:
            context = browser.new_context()
            url = f"http://127.0.0.1:{port}/"
            context.route("**/*", lambda route:
                          route.continue_() if route.request.url.startswith(url) else route.abort())
            fixture_url = url + "__currency_hud_fixture"
            context.route(fixture_url, lambda route: route.fulfill(content_type="text/html", body=FIXTURE))
            page = context.new_page()
            page.set_default_timeout(6000)
            if axe:
                page.add_init_script(path=axe)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(fixture_url)
            for w, h in [(1180, 760), (960, 600), (428, 720)]:
                page.set_viewport_size({"width": w, "height": h})
                page.evaluate(RENDER, "Exalted Orb")
                readout = page.locator("#overlay-conv-readout")
                directory = page.locator(".overlay-currency-directory")
                row = page.locator('[data-action="overlay-pick:Divine%20Orb"]').first
                assert "poe.ninja estimate" in row.inner_text(), w
                assert "Observed" in row.locator(".overlay-row-source").get_attribute("title"), w
                assert "poe.ninja estimate" in readout.locator(".conv-meta").inner_text(), w
                assert "Observed" not in readout.locator(".conv-meta").inner_text(), w
                assert page.locator('[data-action="overlay-page:economy"]').count() == 1, w
                assert page.locator(".overlay-frame").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), w
                if w <= 560:
                    assert directory.evaluate("el => el.clientHeight < el.scrollHeight"), w
                    assert directory.evaluate("el => el.clientHeight <= 235"), w
                    assert page.locator(".overlay-pair-tools").bounding_box()["y"] < \
                        page.locator(".overlay-history-box").bounding_box()["y"], w
                page.evaluate(RENDER, "Chaos Orb")
                row = page.locator('[data-action="overlay-pick:Divine%20Orb"]').first
                assert row.locator(".trend-delta").count() == 0, w
                if axe:
                    violations = page.evaluate("""async () => {
                       const result = await axe.run(document, {
                         runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},
                         resultTypes:['violations']
                       })
                       return result.violations.map(v => ({id:v.id, targets:v.nodes.map(n=>n.target)}))
                    }""")
                    assert not violations, (w, violations)
                print(f"HUD {w}x{h}: provenance, pair, converter, navigation and layout passed.")
            assert not errors, errors
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5227)
    parser.add_argument("--axe", type=Path)
    args = parser.parse_args()
    check(args.port, str(args.axe.resolve()) if args.axe else None)
