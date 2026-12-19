"""Exercise the real Exchange Graphics tab with blocked outbound traffic."""
import argparse
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright

mount_board = run_path(Path(__file__).with_name('check-economy-board.py'))['mount_board']

SET_GRAPHICS = """async () => {
  const mounted = path => performance.getEntriesByType('resource').reverse()
    .map(entry => entry.name).find(name => new URL(name).pathname === path) ?? path
  const {view} = await import(mounted('/src/state.ts'))
  const {intel, preferences} = await import(mounted('/src/intelligence.ts'))
  const {exchangeGraphics} = await import(mounted('/src/exchange-graphics.ts'))
  preferences.league = 'Standard'
  preferences.defaultCurrency = 'Exalted Orb'
  view.league = 'Standard'
  intel.leagues = [{id:'Standard',name:'Standard'}]
  view.exchangeTab = 'graphics'
  const hour = Math.floor(Date.now()/3600000)*3600 - 7200
  view.market = {names:{regal:'Regal Orb',exalted:'Exalted Orb'}, latest:hour, missing_hours:1, saved:true,
    observed_at:Date.now(), markets:[{league:'Standard',hour,from:'regal',to:'exalted',from_volume:10,to_volume:20},
      {league:'Standard',hour:hour-7200,from:'regal',to:'exalted',from_volume:10,to_volume:12}]}
  intel.overlaySnapshots = [{league:'Standard',category:'Currency',primary:'exalted',primary_name:'Exalted Orb',
    observed_at:Date.now()-1000,valid_until:Date.now()+90000, quotes:[
    {id:'chaos', name:'Chaos Orb',price:2,trend:[-5,null,0],trend_pair:'Exalted Orb'}]}]
  Object.assign(exchangeGraphics,{series:['Regal Orb','Chaos Orb'],quoteCurrency:'Exalted Orb',source:'auto'})
}"""


def check(port, axe):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 920})
        base = f"http://127.0.0.1:{port}/"
        blocked, errors = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def route(request):
            if request.request.url.startswith(base):
                request.continue_()
            else:
                blocked.append(request.request.url)
                request.abort()

        page.route("**/*", route)
        if axe:
            page.add_init_script(path=axe)
        page.goto(base)
        mount_board(page)
        page.evaluate(SET_GRAPHICS)
        page.get_by_role("tab", name="Graphics").click()
        graphics = page.locator(".gfx-workspace")
        chart = graphics.locator("#gfx-chart")
        expect(chart).to_be_visible()
        expect(chart.locator('path.gfx-curve.is-estimate')).to_have_count(1)
        assert chart.locator('path.gfx-curve.is-estimate').evaluate("el => getComputedStyle(el).strokeDasharray !== 'none'")
        expect(chart.locator('path.gfx-curve:not(.is-estimate)')).to_have_count(1)
        expect(graphics.get_by_text("Dashed lines are provider estimates", exact=False)).to_be_visible()
        expect(graphics.locator('.gfx-compared')).to_contain_text("Saved snapshot")
        chart.press("Home")
        expect(graphics.get_by_role("tooltip")).to_contain_text("No matching sample")
        assert graphics.get_by_role("tooltip").locator("b").count() == 1
        chart.press("Escape")
        expect(graphics.get_by_role("tooltip")).not_to_be_visible()
        style = graphics.get_by_text("Chart style", exact=True)
        style.press("Enter")
        expect(graphics.get_by_role("button", name="Smooth")).to_be_visible()
        style.press("Enter")
        expect(graphics.get_by_role("button", name="Smooth")).not_to_be_visible()
        graphics.get_by_role("button", name="GGG Hourly").press("Enter")
        expect(chart.locator('path.gfx-curve.is-estimate')).to_have_count(0)
        expect(graphics.get_by_text("Dashed lines are provider estimates", exact=False)).not_to_be_visible()
        page.set_viewport_size({"width": 428, "height": 820})
        assert graphics.evaluate("el => el.scrollWidth <= el.clientWidth + 3")
        if axe:
            failures = page.evaluate("""async () => (await axe.run(document.querySelector('.gfx-workspace'), {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not failures, failures
        output = Path(__file__).resolve().parents[1] / "test-results" / "exchange-graphics"
        output.mkdir(parents=True, exist_ok=True)
        graphics.screenshot(path=output / "graphics-narrow.png")
        assert not errors, errors
        assert not blocked, blocked
        browser.close()
        print("PASS Graphics: distinct sources, exact-position keyboard hover, compact controls, 428px, axe and offline.")


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=5292)
    parser.add_argument('--axe')
    args = parser.parse_args()
    check(args.port, args.axe)
