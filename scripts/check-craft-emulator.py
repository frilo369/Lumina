"""Offline real Vite + Edge Craft Emulator flow using local catalog evidence."""
import argparse
import json
import sqlite3
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def run(port: int):
    root = Path(__file__).resolve().parents[1]
    uri = (root / "src-tauri" / "resources" / "catalog.sqlite3").as_uri() + "?mode=ro"
    db = sqlite3.connect(uri, uri=True)
    catalog = {}
    extra_bases = ("Broadhead Quiver", "Ashen Staff", "Wooden Club", "Felled Greatclub", "Wrapped Quarterstaff", "Hardwood Spear", "Changeling Talisman", "Twig Focus", "Basket Trap", "Glass Shank", "Leather Buckler", "Blazon Crest Shield", "Hardwood Targe", "Splintered Tower Shield", "Shortsword", "Corroded Longsword", "Ruby Ring")
    for fixture_name in ("Sapphire Ring", "Leather Vest", "Crude Bow", *extra_bases):
        base_id, kind, name, category, facts, pool_id, tags = db.execute(
            "SELECT e.id,e.kind,e.name,e.category,e.facts,b.pool,b.tags FROM entry e "
            "JOIN base b USING(id) WHERE e.kind='base' AND e.name=?", (fixture_name,),
        ).fetchone()
        base = dict(id=base_id, kind=kind, name=name, category=category, facts=json.loads(facts))
        tags = set(json.loads(tags))
        pool = {}
        for side in ("prefix", "suffix"):
            pool[side] = []
            for name, groups, lines, level, weights in db.execute(
                "SELECT a.name,a.groups_json,a.lines_json,a.required,a.weights_json "
                "FROM pool p JOIN affix a USING(id) WHERE p.pool=?1 AND a.required<=80 "
                "AND a.kind=?2 AND a.essence=0 ORDER BY a.name COLLATE NOCASE,a.required DESC,a.id LIMIT 600",
                (pool_id, side),
            ):
                applicable = next((entry["weight"] for entry in json.loads(weights) if entry["tag"] in tags), None)
                pool[side].append(dict(name=name, groups=json.loads(groups), lines=json.loads(lines), level=level, weight=applicable))
        catalog[fixture_name] = dict(base=base, pool=pool)
    cfg = json.dumps(catalog)
    origin = f"127.0.0.1:{port}"
    with sync_playwright() as runtime:
        edge = runtime.chromium.launch(channel="msedge", headless=True)
        page = edge.new_page(viewport={"width": 1280, "height": 900})
        page.route("**/*", lambda route: route.continue_()
                   if urlparse(route.request.url).netloc == origin else route.abort())
        page.add_init_script(script="window.__emulatorFixture = " + cfg + ";" + """
            window.isTauri = true;
            window.__emulatorCalls = [];
            window.__TAURI_INTERNALS__ = {
              transformCallback: f => (window.__callbacks ??= []).push(f) - 1,
              invoke: async (cmd,args) => {
                if (cmd.startsWith('plugin:event|')) return 1;
                if (cmd === 'cached_exchange' || cmd === 'set_capture_shortcut' || cmd === 'set_economy_shortcut') return null;
                // Existing app boot once tries the planner library and market hydration.
                // The fixture's bridge has no outward transport for either.
                if (cmd === 'planner_list') return {builds:[],issues:[]};
                if (cmd === 'planner_diagnose') return [];
                if (cmd === 'refresh_overlay_economy') return {market:null,snapshots:[],league:''};
                if (cmd === 'catalog_search' && args.query === 'Delayed') {
                  return new Promise(resolve => {
                    window.finishSuggestions = () => resolve([window.__emulatorFixture['Sapphire Ring'].base]);
                  });
                }
                window.__emulatorCalls.push({cmd,args});
                if (cmd === 'catalog_inspect') {
                  const fixture = window.__emulatorFixture[args.input.base];
                  if (args.input.base !== 'Sapphire Ring' || args.input.modifiers[0].name !== 'Frosted')
                    throw new Error('Unexpected observed fixture');
                  const mod = fixture.pool.prefix.find(row => row.name==='Frosted');
                  return {patch:'1.0.0.3.3',base:fixture.base,modifiers:[{kind:'explicit',tier:8,state:'matched',
                    candidates:[{id:'fixture',name:mod.name,kind:'prefix',groups:mod.groups,minimum_level:mod.level,lines:mod.lines,essence_only:false}]}]};
                }
                if (cmd === 'catalog_info') return {patch:'1.0.0.3.3',generated:'offline fixture',records:1};
                if (cmd === 'catalog_search' && Object.hasOwn(window.__emulatorFixture,args.query))
                  return [window.__emulatorFixture[args.query].base];
                const fixture = Object.values(window.__emulatorFixture).find(entry => entry.base.id === args?.id);
                if (cmd === 'catalog_pool' && fixture && [35,80].includes(args.level) && ['prefix','suffix'].includes(args.side))
                  return fixture.pool[args.side].filter(row => row.level <= args.level);
                throw new Error('Offline bridge: ' + cmd);
              }
            };
        """)
        page_errors = []
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.goto("http://" + origin)
        page.locator('.sidebar [data-nav="craft"]').click()
        page.get_by_role("tab", name="Emulator").click()
        craft = page.get_by_role("region", name="Craft Emulator")
        field = craft.get_by_label("Exact base name")
        field.fill("Delayed")
        page.wait_for_function("typeof window.finishSuggestions === 'function'")
        field.fill("")
        page.evaluate("window.finishSuggestions()")
        suggestions = page.locator("#craft-emulator-base-suggestions button")
        expect(suggestions).to_have_count(0)
        craft.get_by_label("Exact base name").fill("Sapphire Ring")
        expect(suggestions).to_have_count(1)
        craft.get_by_label("Item level").fill("35")
        craft.get_by_role("button", name="Load base").click()
        expect(craft.get_by_role("heading", name="Normal Sapphire Ring · Item level 35")).to_be_visible()
        expect(craft.get_by_role("button", name="Exalted Orb")).to_be_disabled()
        craft.get_by_role("button", name="Orb of Transmutation").press("Enter")
        picker = craft.get_by_label("Eligible affix")
        expect(picker).to_be_focused()
        craft.get_by_label("Filter affixes").fill("Frosted")
        craft.get_by_role("button", name="Prefixes", exact=True).click()
        value = picker.locator("option").filter(has_text="Frosted").first.get_attribute("value")
        picker.select_option(value=value)
        craft.get_by_role("button", name="Add to preview").click()
        expect(craft.get_by_role("heading", name="Magic Sapphire Ring · Item level 35")).to_be_visible()
        expect(craft.get_by_text("Adds 1 to (2-3) Cold damage to Attacks", exact=True)).to_be_visible()
        rolls = page.locator('[data-details-key="craft-value-preview"]')
        rolls.locator("summary").click()
        rolls.get_by_role("spinbutton", name="Range 1 (2 to 3)", exact=True).fill("3")
        rolls.get_by_role("button", name="Apply preview values").click()
        expect(rolls.get_by_text("Hypothetical: Adds 1 to 3 Cold damage to Attacks", exact=True)).to_be_visible()
        expect(craft.get_by_text("Adds 1 to (2-3) Cold damage to Attacks", exact=True)).to_be_visible()
        craft.get_by_role("button", name="Orb of Augmentation").click()
        assert picker.locator("option[data-side=suffix]:not([hidden])").count() > 0
        assert not any("prefix ·" in text for text in picker.locator("option").all_text_contents())
        craft.get_by_role("button", name="Undo last step").click()
        expect(craft.get_by_role("heading", name="Normal Sapphire Ring · Item level 35")).to_be_visible()
        page.get_by_role("tab", name="Inventory").click()
        copy = "Item Class: Rings\nRarity: Normal\nSapphire Ring\n--------\nItem Level: 35\n--------\n+25% to Cold Resistance (implicit)"
        page.get_by_label("Full item copy").fill(copy)
        page.get_by_role("button", name="Save item snapshot").click()
        page.get_by_role("button", name="Open in emulator").click()
        expect(craft.get_by_role("heading", name="Normal Sapphire Ring · Item level 35")).to_be_visible()
        expect(craft.get_by_role("status")).to_contain_text("Ready to preview")
        for gear in ("Leather Vest", "Crude Bow"):
            craft.get_by_label("Exact base name").fill(gear)
            craft.get_by_role("button", name="Load another base").click()
            expect(craft.get_by_role("heading", name=f"Normal {gear} · Item level 35")).to_be_visible()
            craft.get_by_role("button", name="Orb of Transmutation").click()
            picker.select_option(index=1)
            craft.get_by_role("button", name="Add to preview").click()
            expect(craft.get_by_role("button", name="Orb of Annulment")).to_be_disabled()
            craft.get_by_role("button", name="Orb of Augmentation").click()
            picker.select_option(index=1)
            craft.get_by_role("button", name="Add to preview").click()
            active = craft.get_by_role("list", name="Current preview modifiers")
            expect(active.get_by_role("listitem")).to_have_count(2)
            craft.get_by_role("button", name="Orb of Annulment").click()
            removal = craft.get_by_label("Affix to remove")
            expect(removal).to_be_focused()
            removal.select_option(index=1)
            craft.get_by_role("button", name="Remove from preview").click()
            expect(active.get_by_role("listitem")).to_have_count(1)
            expect(craft.get_by_role("heading", name=f"Magic {gear} · Item level 35")).to_be_visible()
            expect(craft.get_by_role("button", name="Orb of Annulment")).to_be_disabled()
            craft.get_by_role("button", name="Undo last step").click()
            expect(active.get_by_role("listitem")).to_have_count(2)
            craft.get_by_role("button", name="Reset preview").click()
            expect(craft.get_by_role("heading", name=f"Normal {gear} · Item level 35")).to_be_visible()
        craft.get_by_role("button", name="Orb of Alchemy", exact=True).click()
        for index in range(1, 5):
            choice = craft.get_by_label(f"Alchemy affix {index} of 4")
            expect(choice).to_be_focused()
            choice.select_option(index=1)
            if index < 4:
                craft.get_by_role("button", name="Stage affix").click()
                expect(craft.get_by_role("heading", name="Normal Crude Bow · Item level 35")).to_be_visible()
                expect(craft.get_by_role("list", name="Staged Alchemy choices").get_by_role("listitem")).to_have_count(index)
            else:
                craft.get_by_role("button", name="Apply Alchemy preview").click()
        expect(craft.get_by_role("heading", name="Rare Crude Bow · Item level 35")).to_be_visible()
        expect(craft.get_by_role("list", name="Current preview modifiers").get_by_role("listitem")).to_have_count(4)
        expect(craft.get_by_role("list", name="Preview history").get_by_role("listitem")).to_have_count(1)
        active_mods = craft.get_by_role("list", name="Current preview modifiers")
        affix_names = active_mods.locator("strong").all_text_contents()
        assert len(affix_names) == 4 and len(set(affix_names)) == 4
        craft.get_by_role("button", name="Save preview plan").click()
        alchemy_plan = page.locator('[data-details-key="craft-preview-plans"]')
        expect(alchemy_plan.get_by_role("button", name="Crude Bow / iLvl 35 / 1 steps")).to_be_visible()
        alchemy_step = alchemy_plan.get_by_role("listitem").filter(has_text="Orb of Alchemy")
        for affix_name in affix_names:
            expect(alchemy_step).to_contain_text(affix_name)
        alchemy_plan.get_by_role("button", name="Create materials budget").click()
        expect(page.get_by_role("tab", name="Budget")).to_have_attribute("aria-selected", "true")
        alchemy_rows = page.locator("article").filter(has=page.locator("form[data-craft-material]"))
        expect(alchemy_rows).to_have_count(1)
        expect(alchemy_rows.filter(has_text="Orb of Alchemy").get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        expect(craft.get_by_role("heading", name="Normal Crude Bow · Item level 35")).to_be_visible()
        craft.get_by_role("button", name="Orb of Transmutation", exact=True).click()
        picker.select_option(index=1)
        craft.get_by_role("button", name="Add to preview").click()
        old_magic = active_mods.locator("strong").all_text_contents()
        assert len(old_magic) == 1
        craft.get_by_role("button", name="Orb of Alchemy", exact=True).click()
        craft.get_by_role("button", name="Omen of Dextral Alchemy", exact=True).click()
        for index in range(1, 5):
            choice = craft.get_by_label(f"Alchemy affix {index} of 4")
            select = choice.locator('option:not([value=""])').filter(has_text="prefix" if index == 1 else "suffix")
            choice.select_option(value=select.first.get_attribute("value"))
            expect(craft.get_by_role("button",name="Omen of Dextral Alchemy",exact=True)).to_have_attribute("aria-pressed","true")
            if index < 4:
                craft.get_by_role("button", name="Stage affix").click()
                assert active_mods.locator("strong").all_text_contents() == old_magic
                expect(craft.get_by_role("list", name="Staged Alchemy choices").get_by_role("listitem")).to_have_count(index)
                expect(craft.locator("#craft-emulator-affix")).to_be_focused()
            else:
                craft.get_by_role("button", name="Apply Alchemy preview").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(4)
        expect(active_mods.locator("span").filter(has_text="suffix")).to_have_count(3)
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Omen of Dextral Alchemy")
        craft.get_by_role("button", name="Save preview plan").click()
        omen_plan = page.locator('[data-details-key="craft-preview-plans"]')
        expect(omen_plan.get_by_role("listitem").filter(has_text="Omen of Dextral Alchemy")).to_be_visible()
        omen_plan.get_by_role("button", name="Create materials budget").click()
        omen_rows = page.locator("article").filter(has=page.locator("form[data-craft-material]"))
        expect(omen_rows).to_have_count(3)
        expect(omen_rows.filter(has_text="Omen of Dextral Alchemy").get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        assert active_mods.locator("strong").all_text_contents() == old_magic
        craft.get_by_role("button", name="Undo last step").click()
        craft.get_by_role("button", name="Sequence builder").click()
        sequence = craft.get_by_role("region", name="Craft sequence")
        for width in (1280, 700):
            page.set_viewport_size({"width": width, "height": 900})
            assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), width
        page.set_viewport_size({"width": 1280, "height": 900})
        sequence.get_by_label("Sequence mode").select_option("manual")
        target = sequence.get_by_label("Exact target affix").locator("option").nth(1).get_attribute("value")
        sequence.get_by_label("Exact target affix").select_option(target)
        sequence.get_by_label("Step 1 exact outcome").select_option(target)
        sequence.get_by_label("Stop when target is present").check()
        sequence.get_by_role("button", name="Preview sequence", exact=True).click()
        expect(sequence.get_by_text("Target first reached at step 1. Present at end.", exact=True)).to_be_visible()
        expect(craft.get_by_role("heading", name="Normal Crude Bow · Item level 35")).to_be_visible()
        expect(craft.get_by_role("button", name="Save preview plan")).to_have_count(0)
        sequence.get_by_label("Sequence mode").select_option("catalog-weight")
        sequence.get_by_label("Modeled trials").fill("20")
        sequence.get_by_label("Min. open suffixes").fill("1")
        sequence.get_by_role("button", name="Run modeled trials", exact=True).click()
        expect(sequence.get_by_role("status")).to_contain_text("20 hit, 0 missed, 0 blocked out of 20 trials.")
        expect(sequence.get_by_role("status")).to_contain_text("not game odds")
        expect(sequence.get_by_role("list",name="Simulated currency usage")).to_contain_text("Orb of Transmutation: 20 simulated applications")
        expect(craft.get_by_role("heading", name="Normal Crude Bow · Item level 35")).to_be_visible()
        expect(sequence.get_by_role("button",name="Use sequence in preview")).to_have_count(0)
        sequence.get_by_label("Min. open suffixes").fill("0")
        # Run the default four-step path under the clearly marked local-weight model.
        sequence.get_by_label("Sequence mode").select_option("catalog-weight")
        sequence.get_by_label("Exact target affix").select_option("")
        sequence.get_by_label("Step 1 exact outcome").select_option("")
        sequence.get_by_label("Stop when target is present").uncheck()
        sequence.get_by_role("button", name="Preview sequence", exact=True).click()
        expected_run = sequence.get_by_role("status").locator("li").all_text_contents()
        assert len(expected_run) == 4, expected_run
        sequence.get_by_role("button", name="Preview sequence", exact=True).click()
        assert sequence.get_by_role("status").locator("li").all_text_contents() == expected_run
        expect(craft.get_by_role("heading", name="Normal Crude Bow · Item level 35")).to_be_visible()
        sequence.get_by_role("button", name="Use sequence in preview").click()
        expect(craft.get_by_role("heading", name="Rare Crude Bow · Item level 35")).to_be_visible()
        expect(craft.get_by_role("list", name="Current preview modifiers").get_by_role("listitem")).to_have_count(4)
        craft.get_by_role("button", name="Chaos Orb", exact=True).click()
        removal = craft.get_by_label("Chaos affix to remove")
        removal.select_option(index=1)
        craft.get_by_role("button", name="Choose replacement").click()
        expect(craft.get_by_role("list", name="Current preview modifiers").get_by_role("listitem")).to_have_count(4)
        expect(craft.get_by_text("Choose the replacement. Nothing has been removed yet.", exact=True)).to_be_visible()
        replacement = craft.get_by_label("Replacement affix")
        expect(replacement).to_be_focused()
        replacement.select_option(index=1)
        craft.get_by_role("button", name="Apply Chaos preview").click()
        expect(craft.get_by_role("heading", name="Rare Crude Bow · Item level 35")).to_be_visible()
        expect(craft.get_by_role("list", name="Current preview modifiers").get_by_role("listitem")).to_have_count(4)
        expect(craft.get_by_role("list", name="Preview history").get_by_role("listitem")).to_have_count(5)
        expect(craft.get_by_role("list", name="Preview history").get_by_text("Replaced ", exact=False)).to_be_visible()
        craft.get_by_role("button", name="Save preview plan").click()
        chaos_plan = page.locator('[data-details-key="craft-preview-plans"]')
        expect(chaos_plan.get_by_role("button", name="Crude Bow / iLvl 35 / 5 steps")).to_be_visible()
        expect(chaos_plan.get_by_text("Replace ", exact=False)).to_be_visible()
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        expect(craft.get_by_role("list", name="Preview history").get_by_role("listitem")).to_have_count(4)
        craft.get_by_role("button", name="Save preview plan").click()
        expect(page.get_by_role("tab", name="Inventory")).to_have_attribute("aria-selected", "true")
        plans = page.locator('[data-details-key="craft-preview-plans"]')
        expect(plans.get_by_role("button", name="Crude Bow / iLvl 35 / 4 steps")).to_be_visible()
        expect(plans.get_by_text("These are preview paths",exact=False)).to_be_visible()
        expect(page.get_by_role("button", name="Open in emulator")).to_be_visible()
        plans.get_by_role("button", name="Create materials budget").click()
        expect(page.get_by_role("tab", name="Budget")).to_have_attribute("aria-selected", "true")
        rows = page.locator("article").filter(has=page.locator("form[data-craft-material]"))
        expect(rows).to_have_count(4)
        for orb in ("Orb of Transmutation", "Orb of Augmentation", "Regal Orb", "Exalted Orb"):
            line = rows.filter(has_text=orb)
            expect(line).to_have_count(1)
            expect(line.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        advanced = craft.locator('[data-details-key="craft-advanced-orbs"]')
        advanced.locator("summary").click()
        expect(advanced.get_by_role("button", name="Perfect Chaos Orb", exact=True)).to_be_disabled()
        craft.get_by_label("Exact base name").fill("Sapphire Ring")
        craft.get_by_label("Item level").fill("80")
        craft.get_by_role("button", name="Load another base").click()
        expect(craft.get_by_role("heading", name="Normal Sapphire Ring · Item level 80")).to_be_visible()
        if not advanced.get_attribute("open") and advanced.get_attribute("open") is None:
            advanced.locator("summary").click()
        card = advanced.get_by_role("button", name="Perfect Orb of Transmutation", exact=True)
        expect(card).to_be_enabled()
        expect(card).to_have_attribute("title", "Minimum added modifier level: 70. Choose a catalog affix to preview")
        card.click()
        assert picker.evaluate("el => el.options.length > 1 && [...el.options].slice(1).every(o => JSON.parse(o.value)[2] >= 70)")
        picker.select_option(index=1)
        craft.get_by_role("button",name="Add to preview").click()
        expect(craft.get_by_role("heading", name="Magic Sapphire Ring · Item level 80")).to_be_visible()
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Perfect Orb of Transmutation")
        craft.get_by_role("button", name="Save preview plan").click()
        advanced_plan = page.locator('[data-details-key="craft-preview-plans"]')
        expect(advanced_plan.get_by_role("listitem").filter(has_text="Perfect Orb of Transmutation")).to_be_visible()
        advanced_plan.get_by_role("button", name="Create materials budget").click()
        advanced_row = page.locator("article").filter(has=page.locator("form[data-craft-material]")).filter(has_text="Perfect Orb of Transmutation")
        expect(advanced_row.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        fracture = craft.get_by_role("button", name="Fracturing Orb", exact=True)
        expect(fracture).to_be_disabled()
        craft.get_by_role("button", name="Orb of Alchemy", exact=True).click()
        for index in range(1, 5):
            choice = craft.get_by_label(f"Alchemy affix {index} of 4")
            side = "prefix" if index <= 2 else "suffix"
            choice.select_option(value=choice.locator('option:not([value=""])').filter(has_text=side).first.get_attribute("value"))
            craft.get_by_role("button", name="Stage affix" if index < 4 else "Apply Alchemy preview").click()
        expect(fracture).to_be_enabled()
        fracture.click()
        lock = craft.get_by_label("Affix to fracture")
        selected = lock.locator("option").nth(1).get_attribute("value")
        lock.select_option(value=selected)
        craft.get_by_role("button", name="Lock in preview").click()
        expect(active_mods.get_by_text("Fractured", exact=False)).to_be_visible()
        expect(fracture).to_be_disabled()
        craft.get_by_role("button", name="Orb of Annulment", exact=True).click()
        assert selected not in craft.get_by_label("Affix to remove").locator("option").evaluate_all("opts => opts.map(o => o.value)")
        craft.get_by_role("button", name="Chaos Orb", exact=True).click()
        assert selected not in craft.get_by_label("Chaos affix to remove").locator("option").evaluate_all("opts => opts.map(o => o.value)")
        craft.get_by_role("button", name="Undo last step").click()
        expect(active_mods.get_by_text("Fractured", exact=False)).to_have_count(0)
        expect(fracture).to_be_enabled()
        craft.get_by_role("button", name="Orb of Annulment", exact=True).click()
        craft.get_by_role("button", name="Omen of Greater Annulment", exact=True).click()
        craft.get_by_label("Affix to remove", exact=False).first.select_option(index=1)
        craft.get_by_label("Second affix to remove").select_option(index=2)
        craft.get_by_role("button", name="Remove from preview").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Omen of Greater Annulment")
        craft.get_by_role("button", name="Save preview plan").click()
        omen_plan = page.locator('[data-details-key="craft-preview-plans"]')
        omen_plan.get_by_role("button", name="Create materials budget").click()
        omen_row = page.locator("article").filter(has=page.locator("form[data-craft-material]")).filter(has_text="Omen of Greater Annulment")
        expect(omen_row.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(4)
        craft.get_by_role("button", name="Reset preview").click()
        craft.get_by_role("button", name="Orb of Transmutation", exact=True).click()
        p = picker.locator('option:not([value=""])').filter(has_text="prefix")
        picker.select_option(value=p.first.get_attribute("value"))
        craft.get_by_role("button", name="Add to preview").click()
        retained = active_mods.locator("strong").all_text_contents()
        craft.get_by_role("button", name="Essence", exact=True).click()
        essence = craft.get_by_label("Essence to apply")
        value = essence.locator("option").filter(has_text="Essence of Insulation").evaluate_all(
            "opts => opts.find(o => o.textContent.startsWith('Essence of Insulation')).value")
        essence.select_option(value=value)
        craft.get_by_role("button", name="Apply Essence preview").click()
        expect(craft.get_by_role("heading", name="Rare Sapphire Ring · Item level 80")).to_be_visible()
        assert active_mods.locator("strong").all_text_contents()[:1] == retained
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Essence of Insulation")
        craft.get_by_role("button", name="Save preview plan").click()
        essence_plan = page.locator('[data-details-key="craft-preview-plans"]')
        essence_plan.get_by_role("button", name="Create materials budget").click()
        essence_row = page.locator("article").filter(has=page.locator("form[data-craft-material]")).filter(has_text="Essence of Insulation")
        expect(essence_row.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        expect(craft.get_by_role("heading", name="Magic Sapphire Ring · Item level 80")).to_be_visible()
        craft.get_by_role("button", name="Regal Orb", exact=True).click()
        suffix = picker.locator('option:not([value=""])').filter(has_text="suffix")
        picker.select_option(value=suffix.first.get_attribute("value"))
        craft.get_by_role("button", name="Add to preview").click()
        craft.get_by_role("button", name="Essence", exact=True).click()
        craft.get_by_role("button", name="Omen of Sinistral Crystallisation", exact=True).click()
        removal = craft.get_by_label("Essence affix to remove")
        assert removal.evaluate("el => el.options.length === 2 && el.options[1].textContent.startsWith('prefix')")
        removal.select_option(index=1)
        craft.get_by_role("button", name="Choose replacement Essence").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        essence = craft.get_by_label("Essence to apply")
        essence.select_option(value=essence.locator("option").filter(has_text="Essence of the Breach").first.get_attribute("value"))
        craft.get_by_role("button", name="Apply Essence preview").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        expect(active_mods.get_by_text("Fractured",exact=False)).to_be_visible()
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Omen of Sinistral Crystallisation")
        expect(craft.get_by_role("button", name="Essence",exact=True)).to_be_disabled()
        craft.get_by_role("button", name="Save preview plan").click()
        plan = page.locator('[data-details-key="craft-preview-plans"]')
        plan.get_by_role("button", name="Create materials budget").click()
        for material in ("Essence of the Breach", "Omen of Sinistral Crystallisation"):
            row = page.locator("article").filter(has=page.locator("form[data-craft-material]")).filter(has_text=material)
            expect(row.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab", name="Emulator").click()
        craft.get_by_role("button", name="Undo last step").click()
        expect(active_mods.get_by_text("Fractured",exact=False)).to_have_count(0)
        craft.get_by_role("button", name="Exalted Orb", exact=True).click()
        craft.get_by_role("button", name="Omen of Greater Exaltation", exact=True).click()
        craft.get_by_label("First affix to add").select_option(index=1)
        craft.get_by_role("button", name="Choose second addition").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        craft.get_by_label("Second affix to add").select_option(index=1)
        craft.get_by_role("button", name="Apply Exaltation preview").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(4)
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Omen of Greater Exaltation")
        delta = craft.locator('[data-details-key="craft-latest-change"]')
        delta.locator("summary").click()
        expect(delta.get_by_role("list", name="Last change").get_by_role("listitem")).to_have_count(2)
        expect(delta.get_by_role("list", name="Materials used in this path")).to_contain_text("1 × Omen of Greater Exaltation")

        craft.get_by_role("button", name="Undo last step").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        craft.get_by_role("button", name="Essence", exact=True).click()
        craft.get_by_role("button", name="Omen of Sinistral Crystallisation", exact=True).click()
        craft.get_by_label("Essence affix to remove").select_option(index=1)
        craft.get_by_role("button", name="Choose replacement Essence").click()
        alloy = craft.get_by_label("Essence to apply")
        alloy.select_option(value=alloy.locator("option").filter(has_text="Swift Alloy").first.get_attribute("value"))
        craft.get_by_role("button", name="Apply Essence preview").click()
        expect(active_mods.get_by_role("listitem")).to_have_count(2)
        expect(craft.get_by_role("list", name="Preview history")).to_contain_text("Swift Alloy")
        craft.get_by_role("button",name="Save preview plan").click()
        page.locator('[data-details-key="craft-preview-plans"]').get_by_role("button",name="Create materials budget").click()
        r = page.locator("article").filter(has=page.locator("form[data-craft-material]")).filter(has_text="Swift Alloy")
        expect(r.get_by_label("Quantity")).to_have_value("1")
        page.get_by_role("tab",name="Emulator").click()
        for name in extra_bases:
            craft.get_by_label("Exact base name").fill(name)
            craft.get_by_label("Item level").fill("80")
            craft.get_by_role("button",name="Load another base").click()
            expect(craft.get_by_role("heading",name=f"Normal {name} · Item level 80")).to_be_visible()
            if name == "Ruby Ring":
                blessed = page.locator('[data-details-key="craft-blessed-preview"]')
                blessed.locator("summary").click()
                blessed.get_by_role("spinbutton").fill("27")
                blessed.get_by_role("button",name="Preview implicit values").click()
                expect(blessed).to_contain_text("+27% to Fire Resistance")
                expect(craft.get_by_role("heading",name="Normal Ruby Ring · Item level 80")).to_be_visible()
            craft.get_by_role("button",name="Orb of Transmutation",exact=True).click()
            picker.select_option(index=1)
            craft.get_by_role("button",name="Add to preview").click()
            expect(craft.get_by_role("heading",name=f"Magic {name} · Item level 80")).to_be_visible()
        craft.get_by_label("Exact base name").fill("Wooden Club")
        craft.get_by_role("button",name="Load another base").click()
        expect(craft.get_by_role("heading",name="Normal Wooden Club · Item level 80")).to_be_visible()
        sockets = page.locator('[data-details-key="craft-socket-preview"]')
        sockets.locator("summary").click()
        sockets.get_by_label("Current augment sockets").fill("0")
        sockets.get_by_role("button",name="Preview next socket").click()
        expect(sockets).to_contain_text("0 to 1")
        expect(craft.get_by_role("heading",name="Normal Wooden Club · Item level 80")).to_be_visible()
        chance = page.locator('[data-details-key="craft-chance-preview"]')
        chance.locator("summary").click()
        outcome = chance.get_by_role("combobox",name="Choose an outcome")
        outcome.select_option("protected:no-upgrade")
        chance.get_by_role("button",name="Explain outcome").click()
        expect(chance.get_by_role("status")).to_contain_text("Original Normal item retained")
        outcome.select_option("ancients:upgrade")
        chance.get_by_role("button",name="Explain outcome").click()
        expect(chance.get_by_role("status")).to_contain_text("same item class (One Hand Maces)")
        expect(craft.get_by_role("heading",name="Normal Wooden Club · Item level 80")).to_be_visible()
        craft.get_by_role("button",name="Orb of Alchemy",exact=True).click()
        for index in range(1,5):
            choice = craft.get_by_label(f"Alchemy affix {index} of 4")
            side = "prefix" if index <= 2 else "suffix"
            option = choice.locator('option:not([value=""])').filter(has_text=side).first
            choice.select_option(value=option.get_attribute("value"))
            craft.get_by_role("button",name="Stage affix" if index<4 else "Apply Alchemy preview").click()
        craft.get_by_role("button",name="Essence",exact=True).click()
        craft.get_by_label("Essence affix to remove").select_option(index=1)
        craft.get_by_role("button",name="Choose replacement Essence").click()
        craft.get_by_label("Essence to apply").select_option(value=craft.get_by_label("Essence to apply").locator("option").filter(has_text="Runefather").first.get_attribute("value"))
        craft.get_by_role("button",name="Apply Essence preview").click()
        expect(craft.get_by_role("list",name="Preview history")).to_contain_text("Runefather")
        page.get_by_role("tab",name="Inventory").click()
        observed = 'Item Class: Rings\nRarity: Rare\nObserved Test Ring\nSapphire Ring\n--------\nItem Level: 80\n--------\n{ Prefix Modifier "Frosted" (Tier: 8) }\nAdds 1 to 3 Cold damage to Attacks'
        page.get_by_label("Full item copy").fill(observed)
        page.get_by_role("button",name="Save item snapshot").click()
        page.get_by_role("button",name="Open in emulator").click()
        expect(craft.get_by_role("heading",name="Rare Sapphire Ring · Item level 80")).to_be_visible()
        expect(craft.get_by_role("list",name="Current preview modifiers")).to_contain_text("Adds 1 to 3 Cold damage to Attacks")
        craft.get_by_role("button",name="Exalted Orb",exact=True).click()
        picker.select_option(index=1)
        craft.get_by_role("button",name="Add to preview").click()
        expect(craft.get_by_role("list",name="Current preview modifiers").get_by_role("listitem")).to_have_count(2)
        craft.get_by_role("button",name="Save preview plan").click()
        copied_plan = page.locator('[data-details-key="craft-preview-plans"]')
        expect(copied_plan.get_by_role("heading",name="Copied starting state: Rare")).to_be_visible()
        expect(copied_plan).to_contain_text("Adds 1 to 3 Cold damage to Attacks")
        expect(copied_plan).not_to_contain_text("Observed Test Ring")
        page.get_by_role("tab",name="Emulator").click()
        craft.get_by_role("button",name="Reset preview").click()
        expect(craft.get_by_role("list",name="Current preview modifiers").get_by_role("listitem")).to_have_count(1)
        calls = page.evaluate("window.__emulatorCalls")
        assert sum(call["cmd"] == "catalog_search" for call in calls) == 7 + len(extra_bases), calls
        assert sum(call["cmd"] == "catalog_pool" for call in calls) == 14 + 2 * len(extra_bases), calls
        assert all(call["cmd"] in {"catalog_search", "catalog_pool", "catalog_info", "catalog_inspect", "set_currency_copy_watch"} for call in calls), calls
        assert not page_errors, page_errors
        edge.close()
    print("Integrated emulator: exact bundled catalog fixture, ring, armour, weapon, chosen Annulment, Chaos, Alchemy, advanced orbs, Fracturing, modifier-targeting Omens, and additive/replacement Essence, repeatable sequence, target stop, undo/reset, separate saved plan and material budget passed; read-only native commands only.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5237)
    run(parser.parse_args().port)
