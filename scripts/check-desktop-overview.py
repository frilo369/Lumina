# Local development-only test for the desktop shell and Overview.
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / 'test-results' / 'desktop-overhaul' / 'after'


def run(browser, port, axe):
    for width, height in ((1440, 900), (1024, 720), (680, 650), (428, 740)):
        page = browser.new_page(viewport={'width':width, 'height':height})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', lambda r: r.continue_() if urlsplit(r.request.url).hostname == '127.0.0.1' else r.abort())
        if axe:
            page.add_init_script(path=axe)
        page.goto(f'http://127.0.0.1:{port}/', wait_until='domcontentloaded')
        page.locator('main .overview-workspace').wait_for()
        page.evaluate('document.fonts.ready')
        cards = page.locator('main .overview-tool')
        assert cards.count() == 6
        assert [card.locator("strong").inner_text() for card in cards.all()] == ["Item Price Check", "Build Planner", "PoE Ninja", "Craft of Exile", "Field Guide", "Game Database"]
        assert page.get_by_role('button', name='Preview overlay').count() == 1
        assert page.get_by_role('button', name='Search Lumina').is_visible()
        assert page.locator('main').evaluate('e=>e.scrollWidth <= e.clientWidth + 3')
        assert page.locator('[data-details-key="overview-help"]').get_attribute('open') is None
        assert page.locator('[data-details-key="overview-setup"]').get_attribute('open') is None
        page.screenshot(path=OUT / f'overview-{width}.png', animations='disabled')
        if axe:
            failures = page.evaluate("async () => (await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])")
            assert not failures, (width, failures)
        if width <= 700:
            menu = page.locator('.shell-mobile-menu')
            assert menu.is_visible() and not page.locator('.sidebar').is_visible()
            menu.locator('summary').press('Enter')
            assert menu.get_attribute('open') is not None
            assert menu.get_by_role('button', name='Item Price Check').is_visible()
            assert menu.get_by_role('button', name='Settings').is_visible()
            if axe:
                failures = page.evaluate("async () => (await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])")
                assert not failures, ('open menu', width, failures)
            page.screenshot(path=OUT / f'menu-{width}.png', animations='disabled')
            menu.get_by_role('button', name='Item Price Check').press('Enter')
            assert page.locator('main h1').inner_text().lower() == 'item price check'
            assert menu.get_attribute('open') is None
            menu.locator('summary').press('Enter')
            menu.get_by_role('button', name='PoE Ninja', exact=True).click()
            assert page.locator('.poe-ninja-navigation').count() > 0
        if width == 1440:
            page.locator('[data-details-key="overview-help"] > summary').press('Enter')
            assert page.get_by_text('Copy an item',exact=True).is_visible()
            page.locator('[data-details-key="overview-setup"] > summary').press('Enter')
            assert page.get_by_role('button', name='Game log', exact=False).is_visible()
            page.get_by_role('button', name='Collapse sidebar').press('Enter')
            assert page.get_by_role('button', name='Expand sidebar').get_attribute('aria-expanded') == 'false'
            page.get_by_role('button', name='Expand sidebar').press('Enter')
            assert page.get_by_role('button', name='Collapse sidebar').get_attribute('aria-expanded') == 'true'
            page.keyboard.press('Control+k')
            assert page.locator('#global-search').is_visible()
            page.keyboard.press('Escape')
            baseline = page.evaluate("localStorage.getItem('lumina.v1')")
            page.get_by_role('button', name='Try sample gear').click()
            assert page.locator('#drop-compare[open]').is_visible()
            page.keyboard.press('Escape')
            assert page.evaluate("localStorage.getItem('lumina.v1')") == baseline
            reward = page.locator('.overview-next')
            selected = reward.get_attribute('data-guide')
            reward.press('Enter')
            page.locator('#guide-list .guide-row.selected').wait_for()
            assert page.locator('#guide-list .guide-row.selected').get_attribute('data-guide') == selected
        assert not errors, (width, errors)
        page.close()
    print('PASS desktop Overview and shell: 1440/1024/680/428, keyboard menus/settings, PoE Ninja and Price Check routes, and sample comparison without saves')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=5232)
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        try:
            run(browser,args.port,args.axe)
        finally:
            browser.close()
