"""Run a native-mock gear swap through the Planner's actual Preview swap button."""
import argparse
import runpy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PLANNER_FIXTURE = runpy.run_path(str(Path(__file__).with_name("check-guide-planner-ui.py")))["PLANNER_FIXTURE"]
GEAR = """
async () => {
  const mounted = path => performance.getEntriesByType('resource').reverse()
    .map(entry => entry.name).find(name => new URL(name).pathname === path) ?? path
  const {intel} = await import(mounted('/src/intelligence.ts'))
  const {itemsState} = await import(mounted('/src/planner/items-model.ts'))
  const {pobView} = await import(mounted('/src/pob-view.ts'))
  const report = intel.report.data
  const boot = 'Rarity: Rare\\n%NAME%\\nWrapped Sandals\\n--------\\n+40 to maximum Life'
  const item = (id, name, slots) => ({id, name, slots, base:'Wrapped Sandals', type:'Boots',
    rarity:'Rare', text:boot.replace('%NAME%',name), other_sets:0, corrupted:false, crafted:false, anointable:false})
  report.items = [item(1,'Current Salt Boots',['Boots']),item(2,'Candidate Storm Boots',[])]
  report.item_slots = [{name:'Boots',label:'Boots',item:1}]
  report.settings = [
    {key:'enemyIsBoss',kind:'list',label:'Enemy',section:'Enemy',value:'Pinnacle',choices:[{value:'Pinnacle',label:'Pinnacle'}]},
    {key:'useFrenzyCharges',kind:'check',label:'Frenzy charges',section:'Player',value:true},
  ]
  report.skill_groups = [{id:1,name:'Ice Shot',enabled:true,active:true,full_dps:true,editable:true}]
  itemsState.panel = 'inspect'
  itemsState.selected = 2
  itemsState.slot = 'Boots'
  pobView.tab = 'gear'
}
"""
BRIDGE = """
window.isTauri = true
window.swapCalls = []
window.__TAURI_INTERNALS__ = {
  transformCallback: f => (window.__callbacks ??= []).push(f) - 1,
  invoke: async (cmd,args) => {
    if (cmd.startsWith('plugin:event|')) return 1
    if (cmd==='cached_exchange'||cmd==='set_capture_shortcut'||cmd==='set_economy_shortcut') return null
    if (cmd==='planner_query'&&args.query.cmd==='preview') {
      window.swapCalls.push(args.query.op)
      if (window.noComparisonBase) return {stats:{FullDPS:129,Life:430}}
      return {comparison_base:{FullDPS:100,Life:500,ColdResist:70},
        stats:{FullDPS:129,Life:430,ColdResist:72,Spirit:30},pre_equip_shortfalls:{Dex:3},
        unsupported:['Sample conditional modifier']}
    }
    throw new Error('Offline test bridge: '+cmd)
  }
}
"""


def run(port, axe):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 850})
        page.set_default_timeout(7000)
        base = f"http://127.0.0.1:{port}/"
        page.route("**/*", lambda request:
                   request.continue_() if request.request.url.startswith(base) else request.abort())
        page.add_init_script(script=BRIDGE)
        if axe:
            page.add_init_script(path=axe)
        page.goto(base)
        page.wait_for_selector(".shell")
        page.evaluate(PLANNER_FIXTURE)
        page.evaluate(GEAR)
        page.locator('.sidebar [data-nav="builds"]').first.evaluate("el => el.click()")
        trigger = page.get_by_role("button", name="Preview swap")
        trigger.press("Enter")
        card = page.locator(".planner-swap")
        expect(card).to_contain_text("Current Salt Boots")
        expect(card).to_contain_text("Candidate Storm Boots")
        expect(card).to_contain_text("Full DPS +29")
        expect(card).to_contain_text("Life \u221270")
        expect(card).to_contain_text("Needs +3 Dex before equipping")
        expect(card).to_contain_text("Sample conditional modifier")
        expect(card.get_by_role("row", name="Full DPS", exact=False)).to_contain_text("100")
        expect(card.get_by_role("row", name="Spirit", exact=False)).to_contain_text("Unavailable")
        expect(card.get_by_role("row", name="Cold res", exact=False)).to_contain_text("percentage points")
        setup = card.locator(".planner-swap-context")
        expect(setup).not_to_have_attribute("open", "")
        setup.locator("summary").press("Enter")
        expect(setup).to_contain_text("Ice Shot")
        expect(setup).to_contain_text("Pinnacle")
        expect(setup).to_contain_text("Frenzy charges")
        expect(setup).to_contain_text("do not isolate an individual modifier")
        assert page.evaluate("swapCalls[0].slot === 'Boots' && swapCalls[0].item.includes('Candidate Storm Boots')")
        page.set_viewport_size({"width": 700, "height": 850})
        assert card.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document.querySelector('.planner-swap'), {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}
            })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not issues, issues
        output = Path(__file__).resolve().parents[1] / "test-results/guide-planner/gear-swap.png"
        output.parent.mkdir(parents=True, exist_ok=True)
        card.screenshot(path=output)
        page.evaluate("window.noComparisonBase=true")
        trigger.press("Enter")
        expect(card).to_contain_text("No verified stat comparison")
        expect(card).to_contain_text("Missing values are not zero")
        expect(card.get_by_text("Highlights:", exact=True)).to_have_count(0)
        assert page.evaluate("swapCalls.length") == 2
        browser.close()
        print("PASS: Planner swap proof, conditions, unavailable output, 700px and offline axe.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=5292)
    cli.add_argument("--axe")
    args = cli.parse_args()
    run(args.port, args.axe)
