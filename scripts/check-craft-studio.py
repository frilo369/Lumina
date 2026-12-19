import argparse
import json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

RING = 'Item Class: Rings\nRarity: Normal\nRuby Ring\n--------\nItem Level: 75'
AMULET = 'Item Class: Amulets\nRarity: Normal\nAmber Amulet\n--------\nItem Level: 70'

def check(port):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            page = browser.new_page(viewport={'width':428,'height':795})
            page.route('**/*', lambda route: route.continue_() if urlsplit(route.request.url).hostname == '127.0.0.1' and urlsplit(route.request.url).port == port else route.abort())
            page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedCraft=text}}})")
            page.add_init_script("localStorage.setItem('lumina.craft-library.v1',JSON.stringify({activeId:'craft-fixture',budgets:[{id:'craft-fixture',name:'Ring fixture',league:'Standard',currency:'Chaos Orb',attempts:4,hitChance:25,baseCost:{amount:100,currency:'Chaos Orb'},materials:[{name:'Regal Orb',count:2,price:{amount:4,currency:'Chaos Orb'}}]}]}))")
            page.goto(f'http://127.0.0.1:{port}/')
            page.locator('.sidebar [data-nav="craft"]').first.evaluate('el => el.click()')
            assert page.get_by_role('heading',name='Lumina Craft', exact=True).count() == 1
            tabs = page.get_by_role('tablist',name='Lumina Craft tools')
            assert tabs.get_by_role('tab').count() == 6
            page.get_by_role('button',name='Prepare Simulator').click()
            page.get_by_role('button',name='Prefill Strategy A').click()
            sim = page.locator('#craft-simulator-form')
            sim.wait_for()
            assert sim.locator('input[name="a-probability"]').input_value()=='25'
            assert sim.locator('input[name="a-attemptCost"]').input_value()=='8'
            assert sim.locator('input[name="a-attempts"]').input_value()=='4'
            assert page.locator('#craft-sim-results-title').count()==0
            tabs.get_by_role('tab',name='Simulator').press('End')
            inv = tabs.get_by_role('tab',name='Inventory')
            assert inv.get_attribute('aria-selected') == 'true'
            page.get_by_label('Full item copy').fill(RING)
            page.get_by_label('Note (optional)').fill('Craft base')
            page.get_by_role('button',name='Save item snapshot').click()
            page.get_by_role('button',name='Copy item text').click()
            assert page.evaluate("window.copiedCraft") == RING
            page.evaluate("() => {window.open = url => {window.openedCraftImport=url; return null}}")
            page.get_by_role('button',name='Compare on Craft of Exile').click()
            assert page.evaluate('!window.openedCraftImport')
            page.get_by_role('button',name='Send item text').click()
            page.wait_for_function("typeof window.openedCraftImport === 'string'")
            assert page.evaluate("new URL(openedCraftImport).origin") == 'https://beta.craftofexile.com'
            assert page.evaluate("new URL(openedCraftImport).searchParams.get('eimport')") == RING
            assert page.evaluate("!openedCraftImport.includes('Craft%20base')")

            assert page.get_by_role('heading',name='Saved snapshots (1/30)').count() == 1
            page.get_by_label('Snapshot note').fill('Ring for resists')
            page.get_by_role('button',name='Save note').click()
            search = page.get_by_label('Find a saved item')
            search.fill('unknown')
            assert page.get_by_text('No saved items match this search.').count()==1
            search.fill('resists')
            assert page.get_by_role('button',name='Ruby Ring').count()==1
            search.fill('')

            page.get_by_text('Import or export snapshots', exact=True).click()
            data = {'kind':'lumina-craft-inventory','version':1,'items':[{'raw':RING},{'raw':AMULET,'note':'Second base'}]}
            page.get_by_label('Append snapshots from Lumina Craft JSON').set_input_files(
                {'name':'items.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
            page.get_by_role('heading',name='Saved snapshots (2/30)').wait_for()
            with page.expect_download() as awaited:
                page.get_by_role('button',name='Export snapshots').click()
            exported = json.loads(awaited.value.path().read_text(encoding='utf8'))
            assert {x['raw'] for x in exported['items']} == {RING, AMULET}
            assert next(x['note'] for x in exported['items'] if x['raw']==RING)=='Ring for resists'
            page.reload()
            page.locator('.sidebar [data-nav="craft"]').first.evaluate('el => el.click()')
            page.get_by_role('tab',name='Inventory').click()
            page.get_by_role('button',name='Amber Amulet').wait_for()
            assert page.locator('.lumina-craft-studio').evaluate('e=>e.scrollWidth<=e.clientWidth+3')
            print('PASS Lumina Craft: mobile keyboard tabs, item snapshot, explicit clipboard, append/import/export and reload')
        finally:
            browser.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',required=True,type=int)
    check(parser.parse_args().port)
