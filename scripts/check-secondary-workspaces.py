"""Offline live-render smoke for Lumina Craft and Game Database."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / 'test-results' / 'secondary-workspaces'
BRIDGE = r"""
window.isTauri = true
const found = [
    {id:'bows:dualstring', name:'Dualstring Bow', kind:'base', category:'Bows',
     facts:['Drop level: 28','Requires level 28'], source:'Fixture'},
    {id:'gems:ice-shot', name:'Ice Shot', kind:'gem', category:'Skill gem',
     facts:['Bow attack'], source:'Fixture'}
]
window.__TAURI_INTERNALS__ = {
  transformCallback: handler => 0,
  invoke: async (cmd,args) => {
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
        page.locator('main h1').wait_for()

    def capture(name):
        assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 4"), name
        if axe:
            issues = page.evaluate("""async () => (await axe.run(document, {
              runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}
            })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
            assert not issues, (name, issues)
        page.screenshot(path=OUT / (name + '.png'), animations='disabled')

    assert not page.locator('[data-nav="atlas"]').count()

    nav('craft')
    assert not page.get_by_text('Quick add currency', exact=True).is_visible()
    assert page.locator('#craft-material-form').evaluate("""el => !!(
      el.compareDocumentPosition(document.querySelector('[data-details-key="craft-shortcuts"]')) &
      Node.DOCUMENT_POSITION_FOLLOWING)""")
    page.get_by_text('Starter templates & quick currency', exact=True).press('Enter')
    assert page.get_by_text('Quick add currency', exact=True).is_visible()
    page.get_by_label('Add a material').fill('Exalted Orb')
    page.locator('#craft-material-count').fill('2')
    page.get_by_label('Manual unit price').fill('1')
    page.get_by_role('button', name='Add material').click()
    page.locator('.craft-materials article strong').get_by_text('Exalted Orb', exact=True).wait_for()
    assert page.get_by_text('Quick add currency', exact=True).is_visible()
    capture('craft-desktop')
    # Fail only the second write. A later successful save must not resurrect the failed edit.
    page.evaluate("""async () => {
      const { activeCraft, addCraftMaterial, openQuickCraftBudget, craftLibrary } = await import('/src/craft-view.ts')
      const keys = ['lumina.craft-library.v1', 'lumina.craft-budget.v1']
      const snapshot = () => JSON.stringify([craftLibrary, ...keys.map(key => localStorage.getItem(key))])
      const before = snapshot()
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) {
        if (key === keys[1]) throw new DOMException('Fixture quota', 'QuotaExceededError')
        original.call(this, key, value)
      }
      let failed = false
      try { addCraftMaterial('Chaos Orb', 4) } catch { failed = true }
      finally { Storage.prototype.setItem = original }
      if (!failed || snapshot() !== before) throw Error('Partial craft budget save')
      let invalid = false
      try { openQuickCraftBudget('Invalid craft', '101') } catch { invalid = true }
      if (!invalid || snapshot() !== before) throw Error('Invalid quick craft changed the library')
      addCraftMaterial('Divine Orb', 1)
      if (activeCraft().materials.length !== 2 || activeCraft().materials[1].name !== 'Divine Orb')
        throw Error('A failed edit was saved on retry')
    }""")

    nav('database')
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
    print('PASS secondary workspaces: Atlas hidden, Craft materials/disclosures, Database search/filter, desktop and 428px widths')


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
