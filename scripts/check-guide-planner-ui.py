"""Exercise guide actions and a loaded Planner fixture through the Vite UI in headless Edge."""
import argparse
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

OUT = Path(__file__).resolve().parents[1] / "test-results" / "guide-planner"
PLANNER_FIXTURE = """async () => {
  // Use the same modules Vite loaded into the app, including an HMR query.
  const mounted = (path) => performance.getEntriesByType('resource').reverse()
    .map(entry => entry.name).find(name => new URL(name).pathname === path) ?? path;
  const {preferences,intel} = await import(mounted('/src/intelligence.ts'));
  const {planner} = await import(mounted('/src/planner/store.ts'));
  const {pobView} = await import(mounted('/src/pob-view.ts'));
  window.plannerFixtureBusy = (busy) => { intel.characterBusy = busy };
  const id = 'd'.repeat(32);
  preferences.characters = [{id,name:'Ice Shot Deadeye'}];
  preferences.character = id;
  intel.report = {id,data:{
    engine:'0.25.0',tree:'1_0',level:35,class:'Ranger',ascendancy:'Deadeye',config:{},
    stats:{FullDPS:90,Life:452,EnergyShield:0,TotalEHP:360},equipment:[],nodes:[],tree_nodes:[],skill_groups:[],
    settings:[],gems:[],gem_library:[],ascendancies:{active:1,choices:[]},
    sets:{skills:{active:1,choices:[]},gear:{active:1,choices:[]},tree:{active:1,choices:[]},config:{active:1,choices:[]}},
    calculations:{},minion:{},slots:[],allocated:[],main_group:1,items:[],jewels:[],toggles:[],weapon_set:1,item_slots:[],
    history:{undo:['Allocate a passive'],redo:[],original:{}},
    points:{used:12,available:44,quest:3,extra:0,ascendancy:0,ascendancy_max:8,secondary:0,sockets:0,weapon_set_1:0,weapon_set_2:0,weapon_set_max:0}
  }};
  const meta = {id,name:'Ice Shot Deadeye',class:'Ranger',ascendancy:'Deadeye',level:35,skill:'Ice Shot',
    dps:90,life:452,es:0,ehp:360,created:0,updated:0,dirty:true,
    versions:[{id:'e'.repeat(32),label:'Before respec',created:0,dps:80,life:441}]};
  planner.meta = meta;
  planner.metas = [meta];
  planner.listed = true;
  pobView.tab = 'overview';
  pobView.home = false;
}"""


def check(url, axe, out=OUT, guide_only=False):
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url + "/") else route.abort())
        page.add_init_script(script="""window.isTauri = true;
          window.__TAURI_INTERNALS__ = {
            transformCallback: f => (window.__callbacks ??= []).push(f) - 1,
            invoke: async cmd => {
              if (cmd.startsWith('plugin:event|')) return 1;
              if (cmd === 'cached_exchange') return null;
              if (cmd === 'set_capture_shortcut' || cmd === 'set_economy_shortcut') return null;
              throw new Error('Offline test bridge: ' + cmd);
            }
          };
        """)
        page.set_default_timeout(7000)
        page_errors = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        if axe:
            page.add_init_script(path=axe)

        def audit(selector):
            if not axe:
                return
            failures = page.evaluate(
                """async selector => (await axe.run(document.querySelector(selector), {
                  runOnly: {type:'tag', values:['wcag2a','wcag2aa','wcag21aa']},
                  resultTypes:['violations']
                })).violations.map(v => [v.id,v.nodes.map(n => n.target)])""", selector
            )
            assert not failures, (selector, failures)

        def fits():
            assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4")

        def navigate(section):
            page.locator(f'.sidebar [data-nav="{section}"]').first.evaluate("el => el.click()")

        page.goto(url)
        page.wait_for_selector(".shell")
        page.evaluate("document.fonts.ready")
        navigate("guides")
        page.wait_for_selector("#guide-search")
        acts = page.locator(".guide-act-filter")
        assert not acts.evaluate("el => el.open")
        acts.locator("summary").press("Enter")
        acts.get_by_role("button", name=re.compile(r"^Act 1")).click()
        expect(acts.locator("summary")).to_contain_text("Act 1")
        expect(acts.get_by_role("button", name=re.compile(r"^Act 1"))).to_have_attribute("aria-pressed", "true")
        acts.get_by_role("button", name="All acts").click()
        if acts.evaluate("el => el.open"):
            acts.locator("summary").press("Enter")
        assert page.locator("#guide-search").evaluate(
            "el => el.compareDocumentPosition(document.getElementById('campaign-select')) & Node.DOCUMENT_POSITION_FOLLOWING")
        page.keyboard.press("/")
        assert page.locator("#guide-search:focus").count() == 1
        page.locator("#guide-search").fill("sapphire charm")
        expect(page.locator("#guide-detail-heading")).to_contain_text("Beira")
        page.locator("#guide-search").fill("clearfell")
        expect(page.locator("#guide-result-count")).to_have_text(re.compile(r'for .clearfell.$', re.I))
        page.locator("#guide-search").press("Enter")
        assert page.locator("#guide-detail-heading:focus").count() == 1
        tracker = page.get_by_role("group", name="Track this guide")
        toggles = [(tracker.get_by_role("button", name=re.compile(r"^Reward claimed:")), "Space"),
                   (tracker.get_by_role("button", name=re.compile(r"^Pin for later:")), "Enter")]
        for toggle, key in toggles:
            stable_name = toggle.get_attribute("aria-label")
            expect(toggle).to_have_attribute("aria-pressed", "false")
            toggle.press(key)
            expect(toggle).to_have_attribute("aria-pressed", "true")
            expect(toggle).to_have_attribute("aria-label", stable_name)
            expect(toggle).to_be_focused()
            toggle.press(key)
            expect(toggle).to_have_attribute("aria-pressed", "false")
            expect(toggle).to_be_focused()
        dismiss = page.get_by_role("button", name="Dismiss notice")
        for _ in range(2):
            if dismiss.first.is_visible():
                dismiss.first.click()
        tracker.screenshot(path=out / "guide-tracking-controls.png", animations="disabled")
        assert not page.locator(".guide-verification").evaluate("el => el.open")
        page.locator(".guide-verification summary").press("Enter")
        assert page.locator(".guide-verification").evaluate("el => el.open")
        assert page.locator(".guide-verification .guide-sources button").count() > 0
        page.locator(".guide-verification summary").press("Enter")
        for width in (1440, 960, 700):
            page.set_viewport_size({"width": width, "height": 900})
            fits()
            audit("#guide-workspace")
            page.screenshot(path=out / f"guide-{width}.png", animations="disabled")
        page.get_by_role("tab", name="Waystone Checker").click()
        assert page.locator("#risk-input").is_visible()
        rules = page.locator('[data-details-key="guide-risk-rules"]')
        assert not rules.evaluate("el => el.open")
        rules.locator("summary").press("Enter")
        assert rules.get_by_role("group", name="Active map risk rules").is_visible()

        if guide_only:
            assert not page_errors, page_errors
            browser.close()
            print("PASS Field Guide tip search, keyboard toggles, Waystone Checker and three layouts")
            return
        page.evaluate(PLANNER_FIXTURE)
        navigate("builds")
        page.wait_for_selector(".planner-bar")
        assert page.locator('.planner-bar-actions button').first.get_attribute("data-action") == "pob-save"
        menu = page.locator(".planner-bar-actions .planner-menu")
        assert not menu.evaluate("el => el.open")
        menu.locator("summary").press("Enter")
        assert menu.get_by_role("group", name="Library").get_by_role("button", name="Sync or import build").is_visible()
        assert menu.get_by_role("group", name="Share and edit").get_by_role("button", name="Export XML").is_visible()
        destructive = menu.get_by_role("group", name="Discard or delete")
        assert destructive.get_by_role("button", name="Discard draft changes").is_visible()
        assert destructive.get_by_role("button", name="Delete build").is_visible()
        build_actions = page.get_by_role("group", name="Build actions")
        expect(build_actions.get_by_role("button", name="Undo", exact=True)).to_have_attribute("aria-keyshortcuts", "Control+Z")
        expect(build_actions.get_by_role("button", name="Redo", exact=True)).to_be_disabled()
        for width in (1440, 960, 700):
            page.set_viewport_size({"width": width, "height": 900})
            fits()
            # The popup fades in; measure the settled colors, not its transient opacity.
            menu.locator(".planner-menu-list").evaluate(
                "el => Promise.allSettled(el.getAnimations().map(animation => animation.finished))")
            audit(".planner-bar")
            popup = menu.locator(".planner-menu-list").bounding_box()
            assert 0 <= popup["x"] and popup["x"] + popup["width"] <= width + 2
            page.screenshot(path=out / f"planner-options-{width}.png", animations="disabled")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.keyboard.press("Escape")
        assert not menu.evaluate("el => el.open")
        expect(menu.locator("summary")).to_be_focused()
        for label, title in [("Discard draft changes", "Discard unsaved changes?"),
                             ("Delete build", "Delete saved build?")]:
            menu.locator("summary").press("Enter")
            destructive.get_by_role("button", name=label).press("Enter")
            dialog = page.get_by_role("dialog", name=title)
            expect(dialog).to_be_visible()
            expect(dialog.get_by_role("button", name="Cancel")).to_be_focused()
            dialog.get_by_role("button", name="Cancel").press("Enter")
            expect(dialog).not_to_be_visible()
            expect(menu.locator("summary")).to_be_focused()
            assert not menu.evaluate("el => el.open")
        page.get_by_role("button", name="Display settings").click()
        expect(page.get_by_role("button", name="Display settings")).to_have_attribute("aria-controls", "planner-display-panel")
        assert page.locator("#planner-number-format:focus").count() == 1
        page.get_by_role("button", name="Display settings").click()
        assert page.get_by_role("button", name="Display settings").evaluate("el => el === document.activeElement")
        assert page.get_by_role("tablist", name="Build workspace").get_by_role("tab").count() == 9
        active = page.get_by_role("tablist", name="Build workspace").get_by_role("tab", selected=True)
        active.press("ArrowRight")
        tree = page.get_by_role("tab", name="Tree", selected=True)
        expect(tree).to_have_count(1)
        tree.press("ArrowRight")
        expect(page.get_by_role("tab", name="Skills", selected=True)).to_have_count(1)
        for width in (1440, 960, 700):
            page.set_viewport_size({"width": width, "height": 900})
            fits()
            audit(".planner-bar")
            assert page.locator("#planner-active-search").bounding_box()["width"] >= 130
            assert page.locator("#planner-active-gem").bounding_box()["width"] >= 130
            page.screenshot(path=out / f"planner-{width}.png", animations="disabled")
        page.get_by_role("tab", name="History").click()
        version = page.get_by_role("group", name="Actions for Before respec")
        delete_version = version.get_by_role("button", name="Delete version")
        expect(delete_version).to_have_class(re.compile(r"\bis-danger\b"))
        delete_version.press("Enter")
        confirmation = page.get_by_role("dialog", name="Delete version?")
        expect(confirmation).to_be_visible()
        confirmation.get_by_role("button", name="Cancel").press("Enter")
        expect(delete_version).to_be_focused()
        page.evaluate("window.plannerFixtureBusy(true)")
        navigate("guides")
        navigate("builds")
        expect(build_actions.get_by_role("button", name="Save")).to_be_disabled()
        menu.locator("summary").press("Enter")
        expect(menu.get_by_role("button", name="Keyboard shortcuts")).to_be_enabled()
        for command in ["Copy share code", "Export XML", "Duplicate build", "Delete build", "Discard draft changes"]:
            expect(menu.get_by_role("button", name=command)).to_be_disabled()
        assert not page_errors, page_errors
        browser.close()
        print("Guide and Planner: keyboard toggles, confirmation, busy controls, disclosures, three widths and overflow passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5216)
    parser.add_argument("--axe")
    parser.add_argument("--guide-only", action="store_true")
    parser.add_argument("--output", type=Path, default=OUT)
    args = parser.parse_args()
    check(f"http://127.0.0.1:{args.port}", args.axe, args.output, args.guide_only)
