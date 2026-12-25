"""Exercise the real inspector with isolated Trade fixtures, without global keys or live lookups."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / "test-results" / "layout"
BRIDGE = r"""
window.isTauri = true
localStorage.setItem('lumina.v1', JSON.stringify({session:{name:'Overlay test',startedAt:Date.now()-60000,entries:[]}}))
const boots = 'Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nEvasion Rating: 47\nEnergy Shield: 18\n--------\nRequirements:\nLevel: 25\nDex: 19\nInt: 19\n--------\nItem Level: 38\n--------\n20% increased Movement Speed\n+48 to maximum Life\n+21% to Lightning Resistance\n+12 to Strength\n+8% to all Elemental Resistances'
localStorage.setItem('lumina.intelligence.v1', JSON.stringify({autoPriceCheck:false,league:'Standard'}))
Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text=>{window.copied=text}}})
window.checks = []
window.scenario = 'normal'
const row = (amount,i) => ({
  price_amount:amount, price_currency:i===9?'divine':'exalted', price_type:'~price',
  id:'s'+i, account:'Trader'+i, character:'Seller '+i, online: i%2===0, afk: false, instant_buyout:i%2===1,
  fee:null, whisper:null, item_name:'Storm Stride',item_base:'Wrapped Sandals',ilvl:45+i, corrupted:false,
  rarity:'Rare',quality:10, sockets:1, armour:null, evasion:48+i, energy_shield:15,
  indexed:new Date(Date.now()-(i===2 ? 100 : i+1)*3600000).toISOString(),
  explicit_mods:['20% increased Movement Speed','+50 to maximum Life','+24% to Lightning Resistance'],
  implicit_mods:[], enchant_mods:[], rune_mods:[], desecrated_mods:[], fractured_mods:[],crafted_mods:[], matched_hashes:[],
  ...(scenario==='text' ? {explicit_mods:[i===10?'16% more Immobilisation buildup':i===11?'15% more Immobilisation buildup':'16% less Immobilisation buildup']} : {}),
  ...(scenario==='wind' ? {explicit_mods:['Wind Skills which can be boosted by Elemental Ground Surfaces count\nas being boosted by '+
    (i===3?'Chilled':i===4?'Ignited and Chilled':'Shocked')+' Ground'],matched_hashes:['explicit.stat_2626360934']} : {}),
  mod_tiers:{explicit_mods:['P2','S1',null]}, sanctified:i===1
})
const rates = {cooldown_secs:0,remaining:3,limit:5,window_secs:10}
window.focusRequests = 0
window.__TAURI_INTERNALS__ = {
  transformCallback: handler => (window.callbacks ??= []).push(handler) - 1,
  invoke: async (cmd,args) => {
    if (cmd === 'plugin:event|listen' && args.event === 'overlay-number-key') {
      window.numberKey = (key, token = window.editToken) => window.callbacks[args.handler]({payload:[token,key]})
    }
    if (cmd === 'edit_overlay_number') {
      if (args.enabled) window.editToken = args.token
      else if (args.token === window.editToken) window.editToken = null
      return null
    }
    if(cmd==='focus_overlay_input') {
      window.focusRequests++
      if (window.denyFocus) throw Error('Focus denied')
      return null
    }
    if(cmd==='plugin:event|listen' && args.event==='inspection-changed') window.recapture = (raw) => {
      window.nextItem = raw || boots.replace('Bramble Pace', 'New Boots')
      window.callbacks[args.handler]({payload:null})
    }
    if(cmd==='read_inspection') return {id:window.nextItem?2:1, text:window.nextItem || boots, zone:{revision:1,name:'The Dreadnought'}}
    if((cmd==='overlay_market_bundle' || cmd==='refresh_overlay_economy') && window.stressMarket) {
      const names = Object.fromEntries(Array.from({length:2000},(_,i)=>['test'+i, 'Test currency '+i]))
      const hour = Math.floor(Date.now()/3600000)*3600-7200
      const markets = Array.from({length:12000},(_,i)=>({
        hour:hour-3600*Math.floor(i/2000), from:'test'+(i%2000), to:'CurrencyAddModToRare',
        league:'Standard', from_volume:3, to_volume:7
      }))
      markets.push({hour,from:'CurrencyModValues',to:'CurrencyAddModToRare',league:'Standard',from_volume:100,to_volume:8000})
      return {league:'Standard',market:{names,markets,observed_at:Date.now(),missing_hours:0,saved:false,warning:null},snapshots:[]}
    }
    if(cmd==='overlay_economy_panel') return null
    if(cmd==='open_reference') { window.openedTrade = args.url; return null }
    if(cmd==='trade_leagues') return ['Standard','Hardcore'].map(id=>({id,text:id}))
    if(cmd==='trade_fetch_more') return {listings:[row(11,10),row(12,11)],rate_limit:rates}
    if(cmd==='trade_price_check') {
      checks.push(args)
      const listings = scenario==='stress' ? Array.from({length:40},(_,i)=>row(3+i,i)) : scenario==='empty' ? [] : [1,5,5,6,6,7,7,8,9,1].map(row)
      const result = {league:args.league, query_id:'test', trade_url:'https://www.pathofexile.com/trade2/search/poe2/Standard/test',cached:false,
        listings,total:listings.length?133:0, fetched_at:Date.now(),rate_limit:rates,more_ids:listings.length?['s10','s11']:[]}
      if(scenario==='repeats') {
        const rows = [9,10,10,11,16,18,20].map(row)
        for (let i=0;i<4;i++) rows[i].account = i%2 ? 'Seller A' : 'seller a'
        return {...result,listings:rows,total:rows.length,more_ids:[]}
      }
      if(scenario==='sparse') {
        const first = !window.broadened
        window.broadened = true
        const id = first ? 'narrow' : 'wide'
        const rows = (first ? [20,22] : [9,10,11,12,13]).map(row)
        return {...result, query_id:id, trade_url:result.trade_url.replace('/test','/'+id),
          listings:rows,total:rows.length,more_ids:[]}
      }
      if(scenario==='delay') return new Promise(resolve => { window.finishQuery = () => resolve(result) })
      if(scenario==='offline') throw new Error('Test connection unavailable')
      if(scenario==='limit') return {...result,rate_limited_secs:1}
      return result
    }
    return null
  }
}
"""

def run(page, port, axe, bench=False):
    page.add_init_script(script=BRIDGE + ("\nwindow.stressMarket = true" if bench else ""))
    if axe:
        page.add_init_script(path=axe)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(5000)
    page.goto(f"http://127.0.0.1:{port}/?view=overlay")
    page.wait_for_selector(".desk-intro")
    page.evaluate("document.fonts.ready")
    def click(name):
        selector = page.locator(f'[data-action="ov-pc-{name}"]').first
        closed = selector.locator("xpath=ancestor::details[not(@open)][last()]/summary")
        for _ in range(4):
            if not closed.count():
                break
            closed.click()
        selector.click()
    def ensure_filters(opened):
        drawer = page.locator(".pc-filters-drawer")
        if bool(drawer.count()) != opened:
            click("filters")
        assert bool(drawer.count()) == opened
    def capture(name):
        page.screenshot(path=OUT / f"desk-{name}.png", animations="disabled")
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document, {
              runOnly: {type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},
              resultTypes:['violations']
            })).violations.map(v=>[v.id, v.nodes[0].target, v.nodes[0].failureSummary])""")
            assert not issues, (name, issues)
        overflow = page.locator(".overlay-panel,.overlay-topbar,.desk-work,.desk-board,.desk-sellers,.desk-scroll,.pc-filter-list,.pc-filter-row,.pc-listing-row,.pc-controls-bar,.pc-controls-sub,.overlay-col,.pc-head,.pc-foot").evaluate_all(
            "els=>[...new Set(els.filter(x=>x.scrollWidth>x.clientWidth+3).map(x=>x.className))]")
        assert not overflow, (name,overflow)
    if bench:
        page.evaluate("scenario='stress'")
        page.keyboard.press("p")
        page.wait_for_selector(".pc-listing-row")
        assert page.locator(".pc-listing-row").count() == 40
        assert page.locator('[data-action="ov-pc-expand:s9"] [aria-label="Exalted Orb"]').count()
        data = page.evaluate("""async () => {
            const results = {}
            const pause = () => new Promise(resolve=>requestAnimationFrame(resolve))
            for (const [name, selector] of [
              ['checkbox', () => '.pc-stat-list input[type=checkbox]'],
              ['tolerance', i => '[data-action="ov-pc-tol:' + (i%2?'fair':'wide') + '"]'],
              ['listing', () => '[data-action="ov-pc-expand:s2"]'],
              ['sort', i => '[data-action="ov-pc-sort:' + (i%2?'trade':'newest') + '"]']
            ]) {
                let values = [], replaced = 0
                for(let i=0;i<36;i++) {
                    await pause()
                    const target=document.querySelector(selector(i))
                    const other=document.querySelector('[data-action="ov-pc-expand:s37"]')
                    const start=performance.now()
                    target.click()
                    await Promise.resolve()
                    document.body.getBoundingClientRect()
                    const took=performance.now()-start
                    if(i<6) continue
                    if(!other.isConnected) replaced++
                    values.push(took)
                }
                values.sort((a,b)=>a-b)
                results[name]={medianMs:+values[14].toFixed(2),p95Ms:+values[28].toFixed(2), replaced}
            }
            return results
        }""")
        assert not errors, errors
        assert page.evaluate("checks.length") == 1
        assert all(metric["replaced"] == 0 for metric in data.values()), data
        print("12,001 Exchange rows, 40 listings, 30 measured edits per control. Input through layout, excluding paint.",data)
        return
    capture("ready")
    assert page.locator(".desk-requirements .desk-recipe").count() == 5
    assert page.locator(".desk-requirements").is_visible()
    sections = page.locator(".pc-filter-section-label")
    assert sections.evaluate_all("els=>els.map(el=>el.firstChild.textContent)") == [
        "Suggested modifiers", "Item properties", "Other modifiers"]
    assert sections.evaluate_all("els=>new Set(els.map(el=>getComputedStyle(el).backgroundColor)).size") == 3
    assert page.locator(".pc-filter-row.is-checked").evaluate_all("""rows => rows.length === 5 &&
        rows.every(row => row.getBoundingClientRect().bottom <= document.querySelector('.pc-filter-list').getBoundingClientRect().bottom &&
          row.querySelector('input[type=number]').getBoundingClientRect().height >= 32 &&
          parseFloat(getComputedStyle(row.querySelector('.pc-filter-text')).fontSize) >= 14)""")
    presets = page.locator(".pc-presets > summary")
    presets.press("Enter")
    assert page.locator('[data-action="ov-pc-bulk:none"]').is_visible()
    presets.press("Enter")
    assert not page.locator('[data-action="ov-pc-bulk:none"]').is_visible()
    assert page.locator(".pc-filters-drawer").is_visible(), "A new capture shows the filters by default"
    ensure_filters(True)
    options = page.locator('[data-details-key="ov-pc-search-options"]')
    assert options.get_attribute("open") is None
    assert not page.locator("#desk-priceMin").is_visible()
    options.locator(":scope > summary").press("Enter")
    assert page.get_by_role("group", name="Seller status").is_visible()
    options.locator(":scope > summary").press("Enter")
    assert page.locator(".match-mode").inner_text().lower() == "smart"
    click("bulk:exact-modifiers")
    assert page.locator(".match-mode").inner_text().lower() == "exact"
    assert page.locator(".match-toggle").get_attribute("aria-pressed") == "true"
    click("bulk:exact-modifiers")
    assert page.locator(".match-mode").inner_text().lower() == "smart"
    assert not page.evaluate("checks.length")
    page.keyboard.press("p")
    page.wait_for_selector(".desk-summary")
    capture("listings")
    breakdown = page.locator(".pc-breakdown")
    breakdown.locator("summary").press("Enter")
    assert breakdown.locator(".pc-breakdown-facts").is_visible()
    assert "Last 24h" in breakdown.inner_text()
    assert "Low outliers" in breakdown.inner_text()
    assert page.evaluate("checks.length") == 1
    capture("breakdown")
    breakdown.locator("summary").press("Enter")
    result_options = page.locator('[data-details-key="ov-pc-result-options"]')
    assert result_options.get_attribute("open") is None
    assert page.locator(".pc-listing-row").first.is_visible()
    assert not page.locator('[data-action="ov-pc-unit:div"]').is_visible()
    assert page.locator(".pc-listing-row").count() == 10
    assert page.locator(".pc-visit").count() == 5
    click("visit:s1")
    visit = page.evaluate("() => JSON.parse(new URL(openedTrade).searchParams.get('q')).query")
    assert visit["status"]["option"] == "securable" and visit["type"] == "Wrapped Sandals"
    assert visit["filters"]["trade_filters"]["filters"]["account"]["input"] == "Trader1"
    assert visit["filters"]["type_filters"]["filters"]["ilvl"] == {"min":46,"max":46}
    assert not page.locator(".pc-listing-detail").count()
    page.evaluate("window.openedTrade = null")
    click("link")
    assert page.evaluate("copied.endsWith('/Standard/test')")
    move_row = page.locator(".pc-filter-row.is-checked").filter(has_text="increased Move Speed")
    criteria = page.locator('[data-details-key="ov-pc-search-criteria"]')
    submitted = criteria.text_content()
    assert "Standard" in submitted and "18" in submitted
    click("tol:wide")
    assert page.locator(".desk-pending").is_visible()
    assert page.locator("[data-pc-submit]").inner_text() == "Search changes"
    assert criteria.text_content() == submitted
    assert page.evaluate("checks.length") == 1
    assert move_row.locator("input[data-pc-bound=min]").input_value() == "15"
    click("tol:fair")
    first_bound = move_row.locator("input[data-pc-bound=min]")
    assert first_bound.input_value() == "18"
    def type_number(*keys):
        page.evaluate("keys => keys.forEach(k => numberKey(k))", keys)
    first_bound.click()
    assert first_bound.evaluate("el => document.activeElement !== el && el.classList.contains('is-number-edit')")
    assert not page.locator(".hud-number-pad").count()
    capture("keyboard-edit")
    stale = page.evaluate("editToken")
    type_number("1","7",".","5","end")
    assert first_bound.input_value() == "17.5"
    first_bound.dispatch_event("wheel", {"deltaY": -100})
    assert first_bound.input_value() == "18.5"
    first_bound.click()
    type_number("Delete","Escape")
    assert first_bound.input_value() == "18.5"
    upper = move_row.locator("input[data-pc-bound=max]")
    upper.click()
    page.evaluate("token => numberKey('9',token)", stale)
    type_number("2","5","Backspace","0")
    assert upper.input_value() == "20"
    first_bound.click(button="right")
    assert first_bound.input_value() == ""
    assert page.evaluate("!editToken && focusRequests === 0")
    first_bound.click()
    page.keyboard.type("18")
    assert first_bound.input_value() == "18"
    click("bulk:at-least")
    assert move_row.locator("input[data-pc-bound=max]").input_value() == ""
    page.keyboard.press("c")
    assert "≥20%" in page.evaluate("copied")
    click("bulk:base")
    assert not page.locator(".pc-filter-row.is-checked").count()
    click("revert")
    assert not page.locator(".desk-pending").is_visible()
    click("reset")
    assert page.locator('[data-action="ov-pc-revert"]').is_disabled()
    assert page.locator("[data-pc-submit]").inner_text() == "Refresh"
    assert page.evaluate("checks.length") == 1
    click("pin")
    click("sample:day")
    assert result_options.get_attribute("open") is not None
    assert page.locator(".pc-listing-row").count() == 9
    click("sample:instant")
    assert page.locator(".pc-listing-row").count() == 5
    click("sample:all")
    click("unit:div")
    assert page.locator('.desk-quote strong [aria-label="Divine Orb"] .currency-art').is_visible()
    click("copy")
    assert "1 Div (single ask" in page.evaluate("copied")
    assert "Sample median" not in page.evaluate("copied")
    assert not page.locator('[data-action="ov-pc-log"]').count(), "Retired Session Journal action should not appear"
    click("unit:auto")
    click("sort:price")
    assert page.locator(".pc-listing-row").last.get_attribute("data-action") == "ov-pc-expand:s9"
    click("sort:newest")
    assert page.locator(".pc-listing-row").last.get_attribute("data-action") == "ov-pc-expand:s2"
    click("sort:trade")
    assert page.locator(".pc-listing-row").last.get_attribute("data-action") == "ov-pc-expand:s9"
    click("expand:s1")
    page.locator(".pc-listing-detail").scroll_into_view_if_needed()
    assert "P2" in page.locator(".pc-listing-detail").inner_text()
    assert "Sanctified" in page.locator(".pc-listing-detail").inner_text()
    capture("detail")
    click("exclude:s1")
    assert page.locator(".pc-listing-row").count() == 9
    page.locator('[data-action="overlay-tab:field"]').click()
    assert page.locator("#overlay-return-quote").is_visible()
    page.locator('[data-action="overlay-tab:item"]').click()
    page.locator('[data-action="overlay-clear-item"]').click()
    page.locator('.capture-recent button').first.click()
    assert page.locator(".pc-listing-row").count() == 9
    assert page.locator(".desk-pin").is_visible()
    click("undo-hide")
    click("low")
    assert page.locator(".pc-listing-row").count() == 10
    assert page.evaluate("checks.length") == 1
    click("more")
    assert page.locator(".pc-listing-row").count() == 12
    click("currency:exalted")
    page.locator("#desk-priceMin").fill("20")
    page.locator("#desk-priceMax").fill("12")
    page.locator("#desk-priceMax").press("Enter")
    assert page.evaluate("checks.length") == 1
    page.locator("#desk-priceMin").click()
    type_number("3",".","5","Enter")
    assert page.evaluate("focusRequests") == 0
    assert page.evaluate("checks.at(-1).query.query.filters.trade_filters.filters.price") == {"min":3.5,"max":12,"option":"exalted"}
    click("restore")
    assert page.locator("#desk-priceMin").count() == 0
    click("revert")
    details_summary = page.locator('[data-details-key="ov-pc-search-options"]:not([open]) summary')
    if details_summary.count():
        details_summary.click()
    assert page.locator("#desk-priceMin").input_value() == "3.5"
    click("unpin")
    click("active")
    assert page.locator(".pc-filter-row:not(.is-checked):visible").count() == 0
    click("active")
    page.evaluate("scenario='delay'")
    page.keyboard.press("p")
    page.wait_for_function("!!window.finishQuery")
    ensure_filters(True)
    first_bound.click()
    assert first_bound.evaluate("el => el.classList.contains('is-number-edit')")
    page.keyboard.press("Escape")
    assert not page.locator(".is-number-edit").count()
    assert not page.locator('[data-action="ov-pc-cancel"]:visible').count()
    page.evaluate("finishQuery()")
    assert page.locator(".pc-listing-row").count() == 10
    page.locator("#toast").get_by_text("Price check cancelled.", exact=True).wait_for(state="hidden")
    for w,h in [(1180,680),(960,600),(900,580),(428,720)]:
        page.set_viewport_size({"width":w,"height":h})
        ensure_filters(True)
        if w >= 900:
            assert page.locator(".pc-filters-drawer").evaluate("""filters =>
              filters.getBoundingClientRect().right <= document.querySelector('.desk-board').getBoundingClientRect().left + 1""")
        capture(f"filters-{w}")
        prop = page.locator('input[data-pc-kind="prop"][data-pc-bound="min"]').first
        prop.click()
        type_number("Escape")
        ensure_filters(False)
        open_tuning = page.locator('[data-details-key="ov-pc-result-options"][open] summary')
        if open_tuning.is_visible():
            open_tuning.click()
        assert page.locator(".desk-quote").evaluate("""quote => !!(
            quote.compareDocumentPosition(document.querySelector('[data-details-key="ov-pc-search-criteria"]')) &
            Node.DOCUMENT_POSITION_FOLLOWING)""")
        search_criteria = page.locator('[data-details-key="ov-pc-search-criteria"]')
        assert search_criteria.get_attribute("open") is None
        capture(f"results-{w}")
        search_criteria.locator("summary").press("Enter")
        assert search_criteria.locator(".pc-active-summary-pills .pill").first.is_visible()
        search_criteria.locator("summary").press("Enter")
        ensure_filters(True)
    page.set_viewport_size({"width":1280,"height":840})
    for scenario, selector in [("offline",".pc-banner.is-danger"),("limit","[data-pc-cooldown-text]"),("empty",".pc-empty-matches")]:
        page.evaluate("s=>window.scenario=s", scenario)
        page.keyboard.press("p")
        page.wait_for_selector(selector)
        if scenario == "limit":
            page.wait_for_selector(selector, state="detached")
    capture("empty")
    click("clear")
    assert not page.locator(".desk-summary").count()
    # A late response to one capture must never replace a newer item.
    page.evaluate("scenario='delay'; window.finishQuery=null")
    page.keyboard.press("p")
    page.wait_for_function("!!window.finishQuery")
    page.evaluate("window.recapture()")
    page.wait_for_selector(".desk-intro")
    page.evaluate("finishQuery()")
    page.wait_for_function("document.body.textContent.includes('New Boots')")
    assert not page.locator(".pc-listing-row,.desk-summary").count()
    page.evaluate("scenario='sparse'; checks.length=0")
    page.keyboard.press("p")
    page.wait_for_selector(".desk-compare")
    assert page.evaluate("checks.length") == 2
    assert page.locator(".pc-listing-row").count() == 5
    assert "21" in page.locator(".desk-compare").inner_text()
    assert page.locator(".desk-gap").is_visible()
    assert not page.locator('.toast[data-scope="price-check"]:visible').count()
    capture("broadened")
    click("link")
    assert page.evaluate("copied.endsWith('/wide')")
    click("swap")
    assert page.locator(".pc-listing-row").count() == 2
    click("link")
    assert page.evaluate("copied.endsWith('/narrow')")
    click("copy")
    assert "Sample median 21 Ex" in page.evaluate("copied")
    assert "Broadened" not in page.evaluate("copied")
    click("swap")
    assert page.locator(".pc-listing-row").count() == 5
    assert page.evaluate("checks.length") == 2
    page.evaluate("scenario='repeats'")
    page.keyboard.press("p")
    page.wait_for_selector(".desk-sellers")
    assert page.locator(".pc-repeat").count() == 3
    assert page.locator(".desk-quote strong").inner_text().strip() == "17"
    assert "11" in page.locator(".desk-sellers").inner_text()
    capture("sellers")
    ensure_filters(False)
    for w,h in [(960,600),(428,720)]:
        page.set_viewport_size({"width":w,"height":h})
        page.locator(".desk-sellers").scroll_into_view_if_needed()
        capture(f"sellers-{w}")
    page.set_viewport_size({"width":1280,"height":840})
    click("sellers")
    assert page.locator(".desk-quote strong").inner_text().strip() == "11"
    assert page.locator(".pc-repeat").count() == 0
    click("copy")
    assert "Repeat seller asks included" in page.evaluate("copied")
    click("sellers")
    click("copy")
    assert "Sample median 17 Ex" in page.evaluate("copied")
    assert page.evaluate("checks.length") == 3
    assert not errors, errors
    page.evaluate("scenario='normal'; checks.length=0")
    rate = page.get_by_text("Trade request limit", exact=True)
    assert rate.count() == 1 and "3 of 5" in rate.locator("xpath=..").inner_text()
    ensure_filters(True)
    click("trade-option:listed:1day")
    assert page.evaluate("checks.length") == 0
    page.locator('[data-action="overlay-quick-price"]').click()
    page.wait_for_function("checks.length===1")
    assert page.evaluate("checks[0].query.query.filters.trade_filters.filters.indexed.option") == "1day"
    page.wait_for_selector(".desk-summary")

    armour = ("Item Class: Boots\nRarity: Rare\nBramble Pace\nRiveted Boots\n--------\nArmour: 117\n--------\nSockets: S S\n"
              "--------\nItem Level: 74\n--------\n{ Suffix Modifier \"of the Volcano\" (Tier: 4) }\n+24% to Fire Resistance")
    jewellery = ("Item Class: Rings\nRarity: Rare\nSpirit Loop\nRuby Ring\n--------\nItem Level: 75\n--------\n"
                 "{ Prefix Modifier \"Fecund\" (Tier: 1) - Life }\n+161(150-174) to maximum Life\n"
                 "{ Suffix Modifier \"of the Volcano\" (Tier: 3) - Elemental, Fire, Resistance }\n+32(31-35)% to Fire Resistance\n"
                 "{ Suffix Modifier \"of the Ice\" (Tier: 3) - Elemental, Cold, Resistance }\n+31(31-35)% to Cold Resistance")
    for raw, option, effect, minimum in [(armour, "Lesser Desert Rune", "+10% to Fire Resistance", 34),
                                          (jewellery, "Xoph's Catalyst", "+38", 38)]:
        page.evaluate("raw => { checks.length=0; window.recapture(raw) }", raw)
        editor = page.locator('[data-details-key="ov-pc-craft-preview"]')
        editor.wait_for()
        page.locator('[data-action="overlay-quick-price"]').click()
        page.wait_for_selector(".desk-summary")
        original = page.locator(".desk-quote strong").inner_text()
        editor.locator(":scope > summary").press("Enter")
        editor.get_by_role("button", name=option, exact=True).click()
        assert effect in editor.locator(".pc-craft-effects").inner_text()
        assert page.evaluate("checks.length") == 1
        if raw == armour:
            editor.locator('[data-details-key="ov-pc-rune-preset"] > summary').click()
            click("preview-save-preset")
            assert page.evaluate("JSON.parse(localStorage.getItem('lumina.price-preview-runes.v1'))['class:boots'][0]") == "Lesser Desert Rune"
            click("preview-clear-preset")
            assert page.evaluate("!('class:boots' in JSON.parse(localStorage.getItem('lumina.price-preview-runes.v1')))")
            assert effect in editor.locator(".pc-craft-effects").inner_text()
        click("preview-search")
        editor.locator(".pc-craft-result").wait_for()
        criteria = page.evaluate("checks[1].query.query.stats.flatMap(group => group.filters)")
        assert any(f["id"].startswith("pseudo.") and f.get("value", {}).get("min") == minimum for f in criteria), criteria
        assert page.locator(".desk-quote strong").inner_text() == original
        click("preview-return")
        assert not editor.locator(".pc-craft-result").count() and page.evaluate("checks.length") == 2
        assert page.locator(".desk-quote strong").inner_text() == original
        if raw == jewellery:
            click("preview-search")
            editor.locator(".pc-craft-result").wait_for()
            ensure_filters(True)
            click("trade-option:listed:3days")
            assert not editor.locator(".pc-craft-result").count()
            assert page.evaluate("checks.length") == 3
            assert page.locator(".desk-quote strong").inner_text() == original
            click("preview-search")
            editor.locator(".pc-craft-result").wait_for()
            assert page.evaluate("checks[3].query.query.filters.trade_filters.filters.indexed.option") == "3days"


    currency = "Item Class: Stackable Currency\nRarity: Currency\nExalted Orb\n--------\nStack Size: 4/20"
    page.evaluate("raw => { checks.length=0; window.recapture(raw) }", currency)
    bulk = page.locator('[data-details-key="ov-pc-bulk-trade"]')
    bulk.wait_for()
    bulk.locator(":scope > summary").press("Enter")
    stock = bulk.get_by_role("spinbutton", name="Minimum stock")
    stock.fill("0")
    assert bulk.locator('[data-action="ov-pc-open-bulk"]').is_disabled()
    assert bulk.locator('[data-action^="ov-pc-bulk-pay:"]').first.is_enabled()
    stock.blur()
    stock.click()
    type_number("8",".","0","Enter")
    assert stock.input_value() == "80"
    assert page.evaluate("checks.length") == 0 and page.evaluate("!window.openedTrade")
    click("open-bulk")
    payload = page.evaluate("JSON.parse(new URL(openedTrade).searchParams.get('q')).exchange")
    assert payload["want"] == ["exalted"] and payload["minimum"] == 80
    assert page.evaluate("checks.length") == 0
    requests = page.evaluate("focusRequests")
    page.locator('[data-action="overlay-tab:currency"]').click()
    page.locator('#overlay-economy-slot').wait_for()
    page.locator('.overlay-currency-modes [data-action="overlay-currency-mode:offline"]').click()
    qty = page.locator("#overlay-stack-qty")
    qty.click()
    type_number("2","4","Enter")
    assert qty.input_value() == "24"
    assert page.evaluate("focusRequests") == requests
    qty.click()
    type_number("7")
    unidentified = "Item Class: Helmets\nRarity: Unique\nFelt Cap\n--------\nItem Level: 65\n--------\nUnidentified"
    page.evaluate("raw => { checks.length=0; window.openedTrade=null; window.recapture(raw) }", unidentified)
    refs = page.locator('[data-details-key="ov-pc-item-references"]')
    refs.wait_for()
    assert page.evaluate("!editToken"), "Recapture left the previous edit active"
    if not refs.evaluate("el => el.open"):
        refs.locator(":scope > summary").press("Enter")
    refs.get_by_role("button", name="Check Goldrim on Trade").click()
    query = page.evaluate("JSON.parse(new URL(openedTrade).searchParams.get('q')).query")
    assert query["name"] == "Goldrim" and query["type"] == "Felt Cap"
    assert query["filters"]["misc_filters"]["filters"]["identified"]["option"] == "true"
    assert page.evaluate("checks.length") == 0
    page.locator('[data-action="overlay-quick-price"]').click()
    page.wait_for_function("checks.length===1")
    original = page.evaluate("checks[0].query.query")
    assert original.get("type") == "Felt Cap" and "name" not in original, original

    for raw, base, expected in [
        ("Rarity: Gem\nMirage Archer\n--------\nLevel: 19\nSockets: G G G G", "Mirage Archer",
         {"gem_level": {"min": 19}, "gem_sockets": {"min": 4}}),
        ("Item Class: Rings\nRarity: Magic\nSapphire Ring\n--------\nUnidentified (Tier 5)", "Sapphire Ring",
         {"identified": {"option": "false"}, "unidentified_tier": {"min": 5}}),
    ]:
        page.evaluate("raw => { checks.length=0; window.recapture(raw) }", raw)
        page.locator('.desk-intro').get_by_text(base, exact=True).first.wait_for()
        page.locator('[data-action="overlay-quick-price"]').click()
        page.wait_for_function("checks.length===1")
        submitted = page.evaluate("checks[0].query.query")
        assert submitted.get("type") == base and "stats" not in submitted, submitted
        for field, value in expected.items():
            assert submitted["filters"]["misc_filters"]["filters"][field] == value, submitted
        page.wait_for_selector(".desk-summary")

    fragment = "Item Class: Stackable Currency\nRarity: Currency\nPrimary Calamity Fragment\n--------\nStack Size: 1/10"
    page.evaluate("raw => { checks.length=0; window.openedTrade=null; window.recapture(raw) }", fragment)
    refs.wait_for()
    if not refs.evaluate("el => el.open"):
        refs.locator(":scope > summary").press("Enter")
    refs.get_by_role("button", name="Open Sacred Flame (Shrine Sceptre) on PoE2DB").click()
    assert page.evaluate("new URL(openedTrade).pathname") == "/us/Sacred_Flame"
    assert page.evaluate("checks.length") == 0
    page.evaluate("raw => { scenario='text'; checks.length=0; window.recapture(raw) }",
                  "Item Class: Coin\nRarity: Magic\nProspero's Coin\n--------\n16% more Immobilisation buildup")
    page.locator('[data-pc-key="local:0"]').check()
    page.locator('[data-action="overlay-quick-price"]').click()
    page.get_by_text("Listing text matched 0 of 10", exact=False).first.wait_for()
    assert not page.locator(".pc-listing-row").count()
    assert "stats" not in page.evaluate("checks.at(-1).query.query")
    click("more")
    page.get_by_text("Listing text matched 1 of 12", exact=False).first.wait_for()
    assert page.locator(".pc-listing-row").count() == 1
    ensure_filters(True)
    page.locator('[data-pc-key="local-roll:0"]').uncheck()
    assert page.locator(".pc-listing-row").count() == 1
    page.locator('[data-action="overlay-quick-price"]').click()
    page.get_by_text("Listing text matched 0 of 10", exact=False).first.wait_for()
    click("more")
    page.get_by_text("Listing text matched 2 of 12", exact=False).first.wait_for()
    assert page.locator(".pc-listing-row").count() == 2
    capture("listing-text")
    click("expand:s10")
    page.locator(".pc-mod-sec li.is-matched").filter(has_text="16% more Immobilisation buildup").first.wait_for()
    page.evaluate("raw => { scenario='wind'; checks.length=0; window.recapture(raw) }",
                  "Item Class: Body Armours\nRarity: Unique\nLoreweave\nOrnate Ringmail\n--------\n"
                  "Wind Skills which can be boosted by Elemental Ground Surfaces count\nas being boosted by Chilled Ground")
    page.locator('input[type="checkbox"][data-pc-key*="stat_2626360934"]').check()
    page.locator('[data-action="overlay-quick-price"]').click()
    page.get_by_text("Listing text matched 1 of 10", exact=False).first.wait_for()
    assert page.locator(".pc-listing-row").count() == 1
    assert page.locator('[data-action="ov-pc-expand:s3"]').count()
    assert "explicit.stat_2626360934" in page.evaluate("JSON.stringify(checks.at(-1).query.query.stats)")
    capture("wind-wording")
    assert not errors, errors
    print("PASS price desk filters, sample, comparison, load more, validation, cancellation, responsive views and recovery")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=1420)
    parser.add_argument("--axe", type=Path)
    parser.add_argument("--dist", action="store_true", help="Serve release assets inside Playwright without Vite")
    parser.add_argument("--bench", action="store_true", help="Measure interaction through layout using 40 local listings")
    opts = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        try:
            page = browser.new_page(viewport={"width":1280,"height":840})
            if opts.dist:
                dist = OUT.parents[1] / "dist"
                def respond(route):
                    url = urlsplit(route.request.url)
                    path = (dist / (url.path.lstrip("/") or "index.html")).resolve()
                    if url.hostname == "127.0.0.1" and path.is_relative_to(dist) and path.is_file():
                        route.fulfill(path=path)
                    else:
                        route.abort()
                page.route("**/*", respond)
            run(page, opts.port, opts.axe, opts.bench)
        finally:
            browser.close()
