# Exercise the archived market component in an isolated Edge page.
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[1] / 'test-results' / 'economy-board'
FIXTURE = r'''
async () => {
  const { view } = await import('/src/state.ts')
  const { intel, preferences } = await import('/src/intelligence.ts')
  const latest = Math.floor(Date.now() / 3600000) * 3600 - 3600
  const exalted = 'CurrencyAddModToRare'
  const divine = 'CurrencyModValues'
  const artificer = 'RuneAddSocket'
  const regal = 'CurrencyUpgradeToRare'
  view.market = {
    names: { [exalted]:'Exalted Orb', [divine]:'Divine Orb', [artificer]:"Artificer's Orb", [regal]:'Regal Orb' },
    markets:[
      {hour: latest-3600,league:'Standard',from:artificer,to:exalted,from_volume:10,to_volume:20},
      {hour: latest,league:'Standard',from:artificer,to:exalted,from_volume:20,to_volume:80},
      {hour: latest,league:'Standard',from:regal,to:exalted,from_volume:20,to_volume:40},
      {hour: latest,league:'Standard',from:artificer,to:divine,from_volume:10,to_volume:5},
    ], observed_at:Date.now(),missing_hours:1,saved:true,warning:null
  }
  preferences.league = 'Standard'
  preferences.defaultCurrency = 'Exalted Orb'
  view.league = 'Standard'
  view.exchangeTab = 'live'
  const common = {league:'Standard',primary:'exalted',primary_name:'Exalted Orb',observed_at:Date.now()-1000,valid_until:Date.now()+100000}
  intel.overlaySnapshots = [
    {...common,category:'Currency',quotes:[
      {id:'art',name:"Artificer's Orb",price:6,volume:120,trend:[-2,0,null,6],trend_pair:'Exalted Orb',high_volume_pair_id:'exalted',high_volume_rate:6,details_id:'artificers-orb'},
    ]},
    {...common,category:'Ritual',primary:'divine',primary_name:'Divine Orb',rates:{chaos:21.82},rate_names:{chaos:'Chaos Orb'},quotes:[
      {id:'omen-of-light',name:'Omen of Light',price:9.33,details_id:'omen-of-light'}
    ]},
    {...common,category:'UniqueArmours',quotes:[
      {id:'star-dusk',name:'Northern Test Star',base:'Vaal Regalia',variant:'Dusk',price:42,level_required:66,listings:12,trend:[10,null,11],trend_pair:'Exalted Orb'},
      {id:'star-dawn',name:'Northern Test Star',base:'Vaal Regalia',variant:'Dawn',price:36,listings:5,trend:[0,null,9],trend_pair:'Exalted Orb'},
    ]},
  ]
  intel.economy = undefined
  intel.leagues = [{id:'Standard',name:'Standard'},{id:'Hardcore',name:'Hardcore'}]
}
'''

def mount_board(page):
    # Reuse the active price workspace's event handlers without changing app navigation.
    page.set_default_timeout(6000)
    page.locator('.sidebar [data-action="open-item-price-check"]').click()
    assert not page.locator('.sidebar [data-nav="exchange"]').count()
    page.evaluate(FIXTURE)
    page.evaluate("""async () => {
        const { exchange } = await import('/src/exchange-view.ts')
        // updateExchange redraws this component on source and currency changes.
        // Scope the rendering switch to this disposable page after the shell has mounted.
        const { legacyWorkspaces } = await import('/src/workspace-policy.ts')
        legacyWorkspaces.exchange = true
        document.querySelector('main').innerHTML = exchange()
    }""")
    page.locator('#economy-unified-panel').wait_for(timeout=5000)


def run(page, port, axe):
    errors = []
    denied = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def local_only(route):
        url = urlsplit(route.request.url)
        if url.hostname in ('127.0.0.1', 'localhost') and url.port == port:
            route.continue_()
        else:
            denied.append(route.request.url)
            route.abort()
    page.route('**/*', local_only)
    page.add_init_script('Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.lastCopy=text}}})')
    if axe:
        page.add_init_script(path=axe)
    page.goto(f'http://127.0.0.1:{port}/', wait_until='domcontentloaded')
    mount_board(page)
    board = page.locator('#economy-unified-panel')
    search = page.get_by_role('searchbox', name='Search market items')
    table = board.locator('table').first
    assert 'Standard' in board.locator('#economy-board-health').inner_text()
    assert '2/15 exchange, 1/9 equipment' in board.locator('#economy-board-health').inner_text()
    src = page.get_by_role('combobox', name='Market data source')
    assert src.input_value() == 'ninja-exchange'
    assert not page.get_by_role('tab', name='Item Price Check').count()
    board.get_by_role('button', name='Chaos', exact=True).click()
    search.fill('Omen of Light')
    omen = table.get_by_role('button', name='Omen of Light', exact=True)
    assert omen.count() == 1
    assert '203.6' in table.locator('tbody .eco-col-price').inner_text()
    assert table.locator('tbody .eco-col-price').get_by_role('img', name='Chaos Orb').count() == 1
    omen.press('Enter')
    page.locator('.eco-board-item').get_by_role('button', name='Copy observation').click()
    quote = page.evaluate('window.lastCopy')
    assert 'Omen of Light: 203.' in quote and 'Chaos Orb' in quote and 'poe.ninja Exchange' in quote, quote
    page.evaluate('''async () => {
      const { intel } = await import('/src/intelligence.ts')
      intel.overlaySnapshots = intel.overlaySnapshots.map(s=>s.category==='Ritual'?{...s,rates:{}}:s)
    }''')
    search.fill('Omen of Ligh')
    assert 'No Chaos Orb rate' in table.locator('tbody .eco-col-price').inner_text()
    assert 'Original: 9.33 Divine Orb' in table.locator('tbody .eco-col-price').inner_text()
    page.evaluate(FIXTURE)
    board.get_by_role('button', name='Exalted', exact=True).click()
    category_nav = board.get_by_role('navigation', name='Market categories')
    category_nav.get_by_role('button', name='Forgemarks & bloodmarks').click()
    assert 'No saved poe.ninja snapshot for this category' in board.get_by_role('status').first.inner_text()
    # All sources includes local entries for this category in PoE2 1.0.1.
    src.select_option('all')
    category_nav.get_by_role('button', name='Forgemarks & bloodmarks').click()
    assert 'Local catalog' in table.locator('tbody').inner_text()
    category_nav.get_by_role('button', name='Unique tablets').click()
    assert 'No saved poe.ninja snapshot for this category' in board.get_by_role('status').first.inner_text()
    category_nav.get_by_role('button', name='Currency', exact=True).click()
    assert table.locator('th[aria-sort="descending"]').inner_text().startswith('Value')
    search.fill("Artificer's Orb")
    assert table.locator('[data-board-row]').count() == 2, board.locator('#economy-lookup-results').inner_text()
    src = page.get_by_role('combobox', name='Market data source')
    src.select_option('ggg-completed')
    assert table.locator('[data-board-row]').count() == 1
    assert 'GGG Exchange' in table.locator('tbody').inner_text()
    assert 'completed hour' in table.locator('tbody').inner_text()
    search.press('ArrowDown')
    assert table.locator('[data-board-row]').evaluate('el => el===document.activeElement')
    table.locator('[data-board-row]').press('Enter')
    detail = board.locator('.eco-board-item')
    assert "Artificer's Orb" in detail.locator('h3').inner_text()
    assert detail.locator('.eco-board-trend svg').count() == 1
    detail.get_by_role('button', name='Copy observation').click()
    copied = page.evaluate('window.lastCopy')
    assert "Artificer's Orb: 4 Exalted Orb" in copied and 'GGG Exchange · Standard' in copied
    board.get_by_role('button', name='Divine', exact=True).click()
    assert board.get_by_role('button', name='Divine', exact=True).get_attribute('aria-pressed') == 'true'
    detail.get_by_role('button', name='Copy observation').click()
    assert '0.5 Divine Orb' in page.evaluate('window.lastCopy')
    board.get_by_role('button', name='Exalted', exact=True).click()
    board.locator('[data-details-key="board-converter"] > summary').click()
    assert board.get_by_role('region', name='Pair converter').is_visible()
    assert page.locator('#economy-conv-from').input_value() == "Artificer's Orb"
    board.get_by_role('button', name='Swap conversion direction', exact=False).click()
    assert page.locator('#economy-conv-to').input_value() == "Artificer's Orb"
    src.select_option('ninja-exchange')
    table.get_by_role('button', name="Artificer's Orb").press('Enter')
    assert 'Most traded against: Exalted Orb' in detail.inner_text()
    src.select_option('all')
    search.fill('')
    table.get_by_role('button', name='Item', exact=True).click()
    assert table.locator('th[aria-sort="ascending"]').inner_text().startswith('Item')
    src.select_option('ninja-stash')
    search.fill('Northern')
    assert 'Northern Test Star' in table.locator('tbody').inner_text()
    variants = table.locator('tbody tr')
    assert variants.count() == 2
    dusk = variants.filter(has_text='Dusk')
    dawn = variants.filter(has_text='Dawn')
    assert dusk.locator('.eco-col-listings').inner_text().strip() == '12'
    assert dawn.locator('.eco-col-listings').inner_text().strip() == '5'
    assert dusk.locator('.eco-col-requiredLevel').inner_text().strip() == '66'
    assert dawn.locator('.eco-col-requiredLevel').inner_text().strip() in ('-', '—', '')
    assert dusk.locator('[data-board-row]').get_attribute('data-action') != dawn.locator('[data-board-row]').get_attribute('data-action')
    dawn.locator('[data-board-row]').press('Enter')
    assert 'Dawn' in detail.locator('.eco-board-item-head').inner_text()
    dusk.locator('[data-board-row]').press('Enter')
    assert 'Dusk' in detail.locator('.eco-board-item-head').inner_text()
    level = board.get_by_role('spinbutton', name='Maximum required level')
    level.fill('66')
    level.press('Tab')
    assert variants.count() == 1 and dusk.count() == 1
    level.fill('65')
    level.press('Tab')
    assert not variants.count()
    board.get_by_role('button', name='Clear equipment filters').click()
    assert variants.count() == 2
    board.locator('#economy-board-equipment-base').select_option('Vaal Regalia')
    assert variants.count() == 2
    board.get_by_role('button', name='Clear equipment filters').click()
    assert table.get_by_role('button', name='Listings', exact=True).count() == 1
    assert table.get_by_role('button', name='Listings', exact=True).evaluate(
        'e => e.getBoundingClientRect().height <= 28 && e.scrollWidth <= e.closest("th").clientWidth')
    assert '66' in table.locator('tbody').inner_text()
    assert table.get_by_role('button', name='Volume', exact=True).count() == 0
    search.press('Enter')
    assert 'undated samples' in detail.locator('figcaption').inner_text()
    if axe:
        issues = page.evaluate("async () => (await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])")
        assert not issues, issues
    page.screenshot(path=OUT/'wide.png', animations='disabled')
    page.set_viewport_size({'width': 428, 'height': 740})
    page.get_by_role('combobox', name='Market category').wait_for()
    src.select_option('all')
    search.fill("Artificer's Orb")
    assert table.locator('[data-board-row]').count() == 2, board.locator('#economy-lookup-results').inner_text()
    assert board.evaluate('e=>e.scrollWidth<=e.clientWidth+3')
    page.screenshot(path=OUT/'narrow.png', animations='disabled')
    # No configured proxy and no cached observations: catalog remains usable, with no synthetic quote.
    page.evaluate('''async () => {
      const {view} = await import('/src/state.ts')
      const {intel} = await import('/src/intelligence.ts')
      view.market = undefined
      intel.overlaySnapshots = []
      intel.economy = undefined
    }''')
    src.select_option('ninja-exchange')
    search.fill('Omen of Light')
    assert 'Local catalog' in table.locator('tbody').text_content()
    assert 'No quote' in table.locator('tbody').inner_text()
    assert board.get_by_role('button', name='Open proxy settings').is_visible()
    src.select_option('all')
    search.fill('')
    search.fill('Divine Orb')
    assert 'Local catalog' in table.locator('tbody').text_content(), table.locator('tbody').text_content()
    table.get_by_role('button', name='Divine Orb', exact=True).first.press('Enter')
    assert 'No market observation' in detail.inner_text()
    assert not detail.get_by_role('button', name='Copy observation').count()
    assert not detail.locator('.eco-board-trend').count()
    assert not errors, errors
    assert not page.locator('.sidebar [data-nav="exchange"]').count()
    assert not denied, denied
    print('PASS market board: official and provider rows, sort, denomination, source-tagged copies, item charts, converter, keyboard, and 428px layout')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=5226)
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        try:
            run(browser.new_page(viewport={'width':1440,'height':900}),args.port,args.axe)
        finally:
            browser.close()
