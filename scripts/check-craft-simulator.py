"""Offline browser regression for opening and submitting the Craft Simulator from Crafting Bench."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def run(port, axe):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1100, "height": 850})
        page.set_default_timeout(7000)
        base = f"http://127.0.0.1:{port}/"
        denied = []
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def route_external(route):
            if route.request.url.startswith(base):
                route.continue_()
            else:
                denied.append(route.request.url)
                route.abort()

        page.route("**/*", route_external)
        page.add_init_script(script='''localStorage.setItem('lumina.craft-budget.v1', JSON.stringify({
          id:'fixture', name:'Simulator Budget Fixture', league:'Standard', currency:'Exalted Orb',
          attempts:5, hitChance:40, baseCost:{amount:200,currency:'Exalted Orb'},
          materials:[{name:'Orb of Transmutation',count:3,price:{amount:8,currency:'Exalted Orb'}}]
        }));''')
        if axe:
            page.add_init_script(path=axe)
        page.goto(base)
        page.locator('.sidebar [data-nav="craft"]').first.evaluate("el => el.click()")
        page.get_by_role("tab", name="Simulator", exact=True).press("Enter")
        section = page.locator(".craft-simulator")
        form = section.locator("#craft-simulator-form")
        expect(section.get_by_text("No game odds", exact=False)).to_be_visible()
        run_button = form.get_by_role("button", name="Run simulation")
        run_button.press("Enter")
        expect(section.get_by_role("alert")).to_contain_text("Strategy A")
        a = form.get_by_role("group", name="Strategy A")
        b = form.get_by_role("group", name="Strategy B (optional)")
        form.get_by_role("spinbutton", name="Seed").fill("0")
        for group, probability, attempt_cost, cap in ((a, "50", "10", "2"), (b, "100", "7", "2")):
            group.get_by_label("Success per attempt (%)").fill(probability)
            group.get_by_label("Cost per attempt").fill(attempt_cost)
            group.get_by_label("Attempt limit").fill(cap)
        a.get_by_label("Buy at limit (optional)").fill("100")
        run_button.press("Enter")
        output = section.locator(".craft-sim-results").first
        expect(output.get_by_role("heading", name="Scenario results")).to_be_visible()
        expected = {
            "Chance to craft before stopping": ["75%", "100%"],
            "Chance to hit the limit without crafting": ["25%", "0%"],
            "Average spend": ["40 Exalted Orbs", "7 Exalted Orbs"],
            "Median spend": ["10 Exalted Orbs", "7 Exalted Orbs"],
            "90th-percentile spend": ["120 Exalted Orbs", "7 Exalted Orbs"],
        }
        for header, values in expected.items():
            expect(output.get_by_role("row", name=header, exact=False).locator("td")).to_have_text(values)
        expect(output.get_by_text("Seed: 0.", exact=True)).to_be_visible()
        same_seed = output.get_by_role("row", name="Sample craft successes", exact=False).inner_text()
        run_button.press("Enter")
        assert output.get_by_role("row", name="Sample craft successes", exact=False).inner_text() == same_seed
        expect(output.get_by_text("not confidence in your odds", exact=False)).to_be_visible()
        section.get_by_text("What this model assumes", exact=True).press("Enter")
        expect(section.get_by_text("No current game odds", exact=False)).to_be_visible()
        staged = section.locator('[data-details-key="craft-staged-simulator"]')
        expect(staged.locator("summary")).to_have_text("Staged sequence with restarts")
        expect(staged).not_to_have_attribute("open", "")
        staged.locator("summary").press("Enter")
        staged_run = staged.get_by_role("button", name="Run staged simulation")
        staged_run.press("Enter")
        expect(staged.get_by_role("alert")).to_contain_text("two and four consecutive stages")
        for index, odds, price in ((1, "50", "10"), (2, "25", "20")):
            stage = staged.get_by_role("group", name=f"Stage {index}", exact=True)
            stage.get_by_label("Chance if reached (%)").fill(odds)
            stage.get_by_label("Cost if reached").fill(price)
        staged.get_by_label("Restarts after first cycle").fill("1")
        staged_run.press("Enter")
        staged_result = staged.locator(".craft-sim-results")
        expect(staged_result.get_by_role("heading", name="Sequence results")).to_be_visible()
        expect(staged_result.get_by_role("row", name="Chance to craft across all permitted cycles", exact=False)).to_contain_text("23.44%")
        expect(staged_result.get_by_role("row", name="Mean total spend (exact model)", exact=False)).to_contain_text("37.5 Exalted Orbs")
        expect(staged_result.get_by_role("row", name="90th-percentile total spend (seeded sample)", exact=False)).to_contain_text("60 Exalted Orbs")
        expect(output.get_by_role("heading", name="Scenario results")).to_be_visible()
        branch = section.locator(".craft-branch-simulator")
        expect(branch).not_to_have_attribute("open", "")
        branch.locator(":scope > summary").press("Enter")
        run_branches = branch.get_by_role("button", name="Compare paths")
        step_a = branch.get_by_role("group", name="Step A (start)", exact=True)
        step_b = branch.get_by_role("group", name="Step B", exact=True)
        editor = branch.get_by_role("region", name="Branching flow editor")
        node_b = editor.locator('button[data-craft-branch-node="B"]')
        old_position = node_b.evaluate("el => [el.style.left, el.style.top]")
        node_b.press("ArrowRight")
        assert node_b.evaluate("el => [el.style.left, el.style.top]") != old_position
        expect(node_b).to_be_focused()
        node_b.press("Enter")
        expect(step_b.get_by_label("Hit chance (%)")).to_be_focused()
        step_a.get_by_label("Hit chance (%)").fill("50")
        step_a.get_by_label("Cost on entry").fill("10")
        step_a.get_by_label("On hit, go to").select_option("B")
        edge = editor.locator('path[data-craft-edge="A-hit-B"]')
        expect(edge).to_have_count(1)
        expect(editor.get_by_role("list", name="Current flow connections")).to_contain_text("Step A on hit: Step B")
        before_drag = node_b.evaluate("el => [el.style.left, el.style.top]")
        before_line = edge.get_attribute("d")
        node_b.scroll_into_view_if_needed()
        bounds = node_b.bounding_box()
        assert bounds, "Branch layout must be visible"
        x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 36, y + 24, steps=5)
        page.mouse.up()
        after_drag = node_b.evaluate("el => [el.style.left, el.style.top]")
        assert after_drag != before_drag and edge.get_attribute("d") != before_line
        assert not step_b.get_by_label("Hit chance (%)").evaluate("el => el === document.activeElement")
        run_branches.press("Enter")
        assert node_b.evaluate("el => [el.style.left, el.style.top]") == after_drag
        expect(branch.get_by_role("alert")).to_contain_text("step B, but that step is blank")
        step_b.get_by_label("Hit chance (%)").fill("50")
        step_b.get_by_label("Cost on entry").fill("20")
        step_b.get_by_label("On miss, go to").select_option("A")
        run_branches.press("Enter")
        expect(branch.get_by_role("alert")).to_contain_text("loops back to step A")
        step_b.get_by_label("On miss, go to").select_option("stop")
        run_branches.press("Enter")
        expect(branch.get_by_role("heading", name="Branching results")).to_be_focused()
        expect(branch.get_by_text("Chance to reach goal", exact=True).locator("xpath=..")).to_contain_text("25%")
        expect(branch.get_by_text("Mean total spend", exact=True).locator("xpath=..")).to_contain_text("20 Exalted Orbs")
        route_summary = branch.get_by_text("Route breakdown (3)", exact=True)
        route_summary.press("Enter")
        expect(branch.get_by_role("row", name="A hit / B hit", exact=False)).to_contain_text("30 Exalted Orbs")
        expect(branch.get_by_role("row", name="A miss", exact=False)).to_contain_text("10 Exalted Orbs")
        page.set_viewport_size({"width": 428, "height": 820})
        assert section.evaluate("el => el.scrollWidth <= el.clientWidth + 2")
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document.querySelector('.craft-simulator'), {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}
            })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not issues, issues
        out = Path(__file__).resolve().parents[1] / "test-results/craft-simulator"
        out.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=out / "narrow.png")
        editor.screenshot(path=out / "branch-editor.png")
        step_a.get_by_label("Hit chance (%)").fill("25")
        expect(branch.get_by_role("heading", name="Branching results")).to_have_count(0)
        expect(editor.locator('button[data-craft-branch-node="A"]')).to_contain_text("25% hit")
        page.set_viewport_size({"width": 1100, "height": 850})
        second_stage = staged.get_by_role("group", name="Stage 2", exact=True)
        second_stage.get_by_label("Cost if reached").fill("22")
        b.get_by_label("Cost per attempt").fill("17")
        page.get_by_role("tab", name="Calculator", exact=True).press("Enter")
        page.get_by_text("Calculate odds from a verified pool", exact=True).press("Enter")
        weighted = page.locator("#craft-weighted-odds-form")
        weighted.get_by_label("Weighted outcomes").fill("Hit | first | 25 | yes\nMiss | second | 75 | no")
        weighted.get_by_role("checkbox").check()
        weighted.get_by_role("button", name="Calculate exact odds").press("Enter")
        page.get_by_role("button", name="Set Simulator chance for B").press("Enter")
        expect(b.get_by_label("Success per attempt (%)")).to_have_value("25")
        expect(b.get_by_label("Cost per attempt")).to_have_value("17")
        expect(b.get_by_label("Attempt limit")).to_have_value("2")
        expect(a.get_by_label("Success per attempt (%)")).to_have_value("50")
        expect(section.get_by_text("Strategy B probability from:", exact=False)).to_be_visible()
        expect(section.get_by_role("heading", name="Scenario results")).to_have_count(0)
        expect(staged.get_by_role("heading", name="Sequence results")).to_have_count(0)
        expect(second_stage.get_by_label("Cost if reached")).to_have_value("22")

        page.get_by_role("tab", name="Budget", exact=True).press("Enter")
        page.get_by_role("button", name="Prepare Simulator").press("Enter")
        page.get_by_role("button", name="Prefill Strategy A").press("Enter")
        expect(a.get_by_label("Success per attempt (%)")).to_have_value("40")
        expect(a.get_by_label("Cost per attempt")).to_have_value("24")
        expect(a.get_by_label("Attempt limit")).to_have_value("5")
        expect(form.get_by_label("Shared cost unit")).to_have_value("Exalted Orb")
        expect(section.get_by_text("Saved budget (materials only): Simulator Budget Fixture", exact=False)).to_be_visible()
        expect(section.get_by_role("heading", name="Scenario results")).to_have_count(0)
        # Saving is explicit, portable copies preserve coordinates, and loading never auto-runs.
        library = branch.get_by_role("region", name="Saved branching routes")
        step_a.get_by_label("Hit chance (%)").fill("50")
        expect(branch.get_by_role("heading", name="Branching results")).to_have_count(0)
        library.get_by_label("Save route as").fill("Baseline route")
        library.get_by_role("button", name="Save as new").press("Enter")
        expect(library.get_by_role("status")).to_contain_text("Saved Baseline route")
        saved_b = node_b.evaluate("el => [el.style.left, el.style.top]")
        library.get_by_label("Save route as").fill("baseline route")
        library.get_by_role("button", name="Save as new").press("Enter")
        expect(library.get_by_role("alert")).to_contain_text("already saved")
        expect(library.get_by_label("Saved route").locator("option")).to_have_count(2)
        step_a.get_by_label("Hit chance (%)").fill("80")
        node_b.press("ArrowDown")
        library.get_by_role("button", name="Load route").press("Enter")
        expect(library.get_by_role("group", name="Confirm route action")).to_contain_text("Replace your unsaved draft")
        library.get_by_role("button", name="Cancel").press("Enter")
        expect(step_a.get_by_label("Hit chance (%)")).to_have_value("80")
        library.get_by_role("button", name="Load route").press("Enter")
        library.get_by_role("button", name="Replace current draft").press("Enter")
        expect(step_a.get_by_label("Hit chance (%)")).to_have_value("50")
        assert node_b.evaluate("el => [el.style.left, el.style.top]") == saved_b
        expect(branch.get_by_role("heading", name="Branching results")).to_have_count(0)
        library.get_by_text("Import or export JSON", exact=True).press("Enter")
        library.get_by_role("button", name="Show saved route JSON").press("Enter")
        portable = library.get_by_label("Route JSON")
        encoded = json.loads(portable.input_value())
        assert encoded["name"] == "Baseline route" and encoded["version"] == 1
        assert encoded["positions"]["B"] == {"x": round(float(saved_b[0].strip("%")) * 10), "y": round(float(saved_b[1].strip("%")) * 5.4)}
        library.get_by_label("Import under a different name (optional)").fill("Portable copy")
        library.get_by_role("button", name="Import as new route").press("Enter")
        expect(library.get_by_role("status")).to_contain_text("Imported Portable copy")
        expect(library.get_by_label("Saved route").locator("option")).to_have_count(3)
        page.set_viewport_size({"width": 428, "height": 820})
        assert library.evaluate("el => el.scrollWidth <= el.clientWidth + 2")
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document.querySelector('.craft-branch-library'), {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}
            })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not issues, issues
        library.screenshot(path=out / "saved-routes.png")
        page.set_viewport_size({"width": 1100, "height": 850})
        library.get_by_role("button", name="Remove route").press("Enter")
        library.get_by_role("button", name="Confirm removal").press("Enter")
        expect(library.get_by_role("status")).to_contain_text("Removed Portable copy")
        expect(step_a.get_by_label("Hit chance (%)")).to_have_value("50")
        page.reload()
        page.locator('.sidebar [data-nav="craft"]').first.evaluate("el => el.click()")
        page.get_by_role("tab", name="Simulator", exact=True).press("Enter")
        branch.get_by_text("Branching decision paths", exact=True).press("Enter")
        library.get_by_label("Saved route").select_option("Baseline route")
        library.get_by_role("button", name="Load route").press("Enter")
        expect(step_a.get_by_label("Hit chance (%)")).to_have_value("50")
        assert node_b.evaluate("el => [el.style.left, el.style.top]") == saved_b
        assert not denied, denied
        assert not errors, errors
        browser.close()
        print("PASS Craft Simulator: independent, staged and branching modes, drag/keyboard graph editor, named portable routes, both explicit handoffs, draft preservation, 428px, axe, offline.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5292)
    parser.add_argument("--axe")
    args = parser.parse_args()
    run(args.port, args.axe)
