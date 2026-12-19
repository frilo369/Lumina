'Check the Database highlight preview with no network or writes to game settings.'
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

def check(page, port, axe):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', lambda route: route.continue_() if urlsplit(route.request.url).hostname == '127.0.0.1' and urlsplit(route.request.url).port == port else route.abort())
    page.add_init_script("Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text=>{window.copiedLoot=text}}})")
    if axe:
        page.add_init_script(path=axe)
    page.goto(f'http://127.0.0.1:{port}/')
    page.locator('.sidebar [data-nav="database"]').first.evaluate('el => el.click()')
    section = page.locator('.loot-preview')
    section.locator('summary').press('Enter')
    form = section.locator('form')
    form.get_by_label('Item class').select_option('Boots')
    form.get_by_label('Rarity').select_option('Rare')
    level = form.get_by_label('Minimum item level')
    level.fill('70')
    form.get_by_label('Highlight style').select_option('jade')
    sample = form.get_by_label('Copied item (optional)')
    sample.fill('Item Class: Boots\nRarity: Rare\nBramble Pace\nWrapped Sandals\n--------\nItem Level: 74')
    pre = form.get_by_role('button', name='Preview highlight')
    pre.press('Enter')
    assert 'Highlighted: Bramble Pace' in section.locator('.loot-preview-verdict').inner_text()
    copy = section.get_by_role('button', name='Copy highlight block')
    copy.click()
    text = page.evaluate('window.copiedLoot')
    assert 'Class == "Boots"' in text and 'ItemLevel >= 70' in text and '\nHide' not in text
    level.fill('75')
    assert copy.count() == 0
    pre.press('Enter')
    assert 'Unchanged: Bramble Pace' in section.locator('.loot-preview-verdict').inner_text()
    for width in (1260, 428):
        page.set_viewport_size({'width': width, 'height': 790})
        assert section.evaluate('el => el.scrollWidth <= el.clientWidth + 3')
        if axe:
            failures = page.evaluate("async () => (await axe.run('.loot-preview', {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations")
            assert not failures, failures
    assert not errors, errors
    print('PASS loot highlight: exact conditions, copied item, no Hide, stale-copy protection, keyboard and narrow layout')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, required=True)
    parser.add_argument('--axe', type=Path)
    opts = parser.parse_args()
    with sync_playwright() as play:
        browser = play.chromium.launch(channel='msedge', headless=True)
        try:
            check(browser.new_page(viewport={'width': 1260, 'height': 790}), opts.port, opts.axe)
        finally:
            browser.close()
