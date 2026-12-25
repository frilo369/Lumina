"""Offline live-render smoke for Craft of Exile shell and Game Database."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / 'test-results' / 'secondary-workspaces'
BRIDGE = r"""
window.isTauri = true
window.craftCalls = []
const found = [
    {id:'bows:dualstring', name:'Dualstring Bow', kind:'base', category:'Bows',
     facts:['Drop level: 28','Requires level 28'], source:'Fixture'},
    {id:'gems:ice-shot', name:'Ice Shot', kind:'gem', category:'Skill gem',
     facts:['Bow attack'], source:'Fixture'}
]
window.__TAURI_INTERNALS__ = {
  transformCallback: handler => 0,
  invoke: async (cmd,args) => {
    if(cmd==='craft_panel' || cmd==='open_reference') window.craftCalls.push({cmd, ...args})
    if(cmd==='catalog_info') return {patch:'fixture',generated:'offline',records:2}
    if(cmd==='catalog_browse') {
      const rows = found.filter(r=>(!args.kind || r.kind===args.kind) &&
         (!args.query || r.name.toLowerCase().includes(args.query.toLowerCase())))
      return {rows,total:args.query || args.kind ? rows.length : 25,offset:args.offset ?? 0}
    }
    if(cmd==='catalog_pool') {
      await new Promise(r => setTimeout(r, 600))
      return []
    }
    return null
  }
}
"""
WAYSTONE = (
    "Item Class: Waystones\nRarity: Rare\nAsh Rise\nWaystone (Tier 15)"
    "\n--------\nWaystone Tier: 15\n--------\nPlayers cannot regenerate Life"
)


def run(page, port, axe):
    errors = []
    external = []
    page.on('pageerror', lambda ex: errors.append(str(ex)))

    def local_only(route):
        url = urlsplit(route.request.url)
        if url.hostname in ('127.0.0.1', 'localhost') and url.port == port:
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()

    page.set_default_timeout(8000)
    page.route('**/*', local_only)
    page.add_init_script(script=BRIDGE)
    if axe:
        page.add_init_script(path=axe)
    page.goto(f'http://127.0.0.1:{port}/', wait_until='domcontentloaded')
    page.wait_for_selector('.shell')
    page.evaluate("document.fonts.ready")

    def nav(name):
        # Uses the actual app navigation (also when its narrow rail is closed).
        page.locator(f'.sidebar [data-nav="{name}"]').first.evaluate('el => el.click()')
        page.locator('#craft-web-slot' if name == 'craft' else 'main h1').wait_for()

    def capture(name):
        assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), name
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document, {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}
            })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not issues, (name, issues)
        page.screenshot(path=OUT / (name + '.png'), animations='disabled')

    assert not page.locator('[data-nav="atlas"]').count()
    assert page.locator('.sidebar [data-nav="craft"]').first.inner_text().strip() == 'Craft of Exile'

    nav('craft')
    assert page.get_by_role('region', name='Craft of Exile', exact=True).is_visible()
    assert not page.locator('#craft-material-form, .lumina-craft-studio, .craft-materials, [data-details-key="craft-shortcuts"]').count()
    page.wait_for_function("window.craftCalls.some(c => c.cmd === 'craft_panel' && c.mode === 'show' && c.bounds?.width > 300)")
    assert page.locator('#craft-web-slot').evaluate("""el => {
      const a = el.getBoundingClientRect(), b = el.closest('.surface').getBoundingClientRect()
      return Math.abs(a.left - b.left) < 2 && Math.abs(a.right - b.right) < 2 &&
        Math.abs(a.bottom - b.bottom) < 2 && a.height > 300
    }""")
    for section in ('back', 'forward', 'reload', 'home'):
        page.locator(f'.sidebar [data-craft-web="{section}"]').click()
        page.wait_for_function("s => window.craftCalls.some(c => c.cmd === 'craft_panel' && c.mode === 'section' && c.section === s)", arg=section)
    capture('craft-desktop')

    nav('database')
    page.wait_for_function("window.craftCalls.some(c => c.cmd === 'craft_panel' && c.mode === 'park')")
    page.get_by_role('button', name='Dualstring Bow', exact=False).wait_for()
    page.locator('.catalog-categories summary').press('Enter')
    page.locator('.catalog-start [data-action="database-kind:gem"]').press('Enter')
    page.locator('#database-details').get_by_role('heading', name='Ice Shot', exact=True).wait_for()
    assert page.locator('#database-kind').input_value() == 'gem'
    page.locator('[data-action="database-reset"]').click()
    page.get_by_role('button', name='Dualstring Bow', exact=False).wait_for()
    level = page.locator('button[data-action^="database-level:"][aria-pressed="false"]').first
    level_action = level.get_attribute('data-action')
    level.press('Enter')
    assert page.locator(f'button[data-action="{level_action}"]').get_attribute('aria-pressed') == 'true'
    assert page.locator('#database-pool-submit').is_disabled()
    page.get_by_text('No eligible natural modifiers', exact=False).wait_for()
    assert page.locator('#database-pool-submit').is_enabled()
    page.get_by_role('button', name='Dualstring Bow', exact=False).wait_for()
    page.locator('#database-query').evaluate("""el => {
        el.value = 'Ice'
        el.dispatchEvent(new Event('input', {bubbles:true}))
        const next = document.querySelector('[data-action="database-page:next"]')
        if (!next?.disabled) throw Error('Old pagination is still active during search')
        next.click()
    }""")
    page.locator('[data-action="database-page:next"]').wait_for(state='detached')
    page.get_by_role('button', name='Ice Shot', exact=False).wait_for()
    page.get_by_role('button', name='Ice Shot', exact=False).click()
    page.locator('#database-details').get_by_role('heading', name='Ice Shot', exact=True).wait_for()
    assert 'Bundled PoE2 fixture' in page.locator('#database-source').inner_text()
    page.get_by_role('searchbox', name='Search the catalog').fill('No seeded match')
    page.get_by_text('No matching records', exact=True).wait_for()
    page.get_by_role('button', name='Reset', exact=True).click()
    page.get_by_role('button', name='Dualstring Bow', exact=False).wait_for()
    page.get_by_label('Category', exact=True).select_option('gem')
    page.get_by_role('button', name='Ice Shot', exact=False).wait_for()
    assert page.get_by_label('Category', exact=True).input_value() == 'gem'
    capture('database-desktop')

    page.set_viewport_size({'width': 428, 'height': 740})
    for name in ('craft', 'database'):
        nav(name)
        capture(name + '-narrow')
    assert not errors, errors
    assert not external, external
    print('PASS secondary workspaces: Atlas hidden, Craft of Exile shell/controls/park, Database search/filter, desktop and 428px widths')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=5237)
    parser.add_argument('--axe', type=Path)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            run(browser.new_page(viewport={'width': 1440, 'height': 900}), args.port, args.axe)
        finally:
            browser.close()
