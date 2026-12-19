"""Real Price Check replay for a copied anointed amulet; no live Trade or market requests."""
import argparse
from pathlib import Path
from runpy import run_path

from playwright.sync_api import sync_playwright

BRIDGE = run_path(Path(__file__).with_name("check-price-desk.py"))["BRIDGE"]
AMULET = r"""
window.nextItem='Item Class: Amulets\nRarity: Rare\nHollow Loop\nAmber Amulet\n--------\nItem Level: 69\n--------\nAllocates Adaptable Assault (enchant)\n--------\n+10 to Strength';
const invokeFixture = window.__TAURI_INTERNALS__.invoke;
window.__TAURI_INTERNALS__.invoke = async (cmd,args) => {
  if (cmd==='overlay_market_bundle') return {league:'Standard',market:null,snapshots:[{
    league:'Standard',category:'Delirium',primary:'chaos',primary_name:'Chaos Orb',
    observed_at:Date.now()-1000,valid_until:Date.now()+100000,quotes:[
      {name:'Liquid Envy',id:'envy',price:2,trend:[]},
      {name:'Diluted Liquid Guilt',id:'guilt',price:1.5,trend:[]},
    ]
  }]};
  return invokeFixture(cmd,args);
};
"""

def run(port, axe):
    base = f"http://127.0.0.1:{port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={"width": 428, "height": 720})
        context.route("**/*",lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page = context.new_page()
        page.add_init_script(BRIDGE + AMULET)
        if axe: page.add_init_script(path=axe)
        page.goto(base + "?view=overlay")
        card = page.locator('.craft-anoint')
        summary = card.locator("summary")
        summary.wait_for()
        assert "Adaptable Assault" in summary.inner_text()
        assert not card.locator("ol").is_visible()
        summary.focus()
        page.keyboard.press("Enter")
        assert card.locator("ol > li").count() == 3
        assert card.locator("ol > li").all_inner_texts() == ["Liquid Envy", "Diluted Liquid Guilt", "Liquid Envy"]
        card.get_by_text("Estimated material cost", exact=False).wait_for()
        assert "5.5" in card.inner_text() and "Standard" in card.inner_text()
        assert page.evaluate("checks.length") == 0
        assert card.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        if axe:
            problems = card.evaluate("async el=>(await axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id)")
            assert not problems, problems
        print("Anointment UI: exact order, duplicates, same-league cost, keyboard access, zero Trade searches, and narrow Axe passed.")
        browser.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5296)
    parser.add_argument("--axe")
    args = parser.parse_args()
    run(args.port, args.axe)
