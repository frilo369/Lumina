# Local-only desktop bridge smoke test.
import argparse
from pathlib import Path
from runpy import run_path
from playwright.sync_api import sync_playwright

mount_board = run_path(Path(__file__).with_name('check-economy-board.py'))['mount_board']
bridge = """
window.isTauri = true; window.historyReads = [];
window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(name,args)=>{
 if(name==='local_market_observations'){
   historyReads.push(args); const day=86400000,now=Date.now();
   return args.days===7?[]:[{at:now-22*day,price:10},{at:now-5*day,price:30}];
 }
 if(name.startsWith('plugin:event')) return 1;
 return null;
}};
"""

def run(port, axe):
    base = f'http://127.0.0.1:{port}/'
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        context=browser.new_context(viewport={'width':1280,'height':780})
        context.add_init_script(bridge)
        if axe: context.add_init_script(path=axe)
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page=context.new_page()
        page.goto(base)
        mount_board(page)
        page.get_by_role('combobox',name='Market data source').select_option('ninja-stash')
        page.get_by_role('searchbox',name='Search market items').fill('Northern')
        page.locator('[data-board-row]').filter(has_text='Northern').first.click()
        history=page.get_by_role('region',name='Local price history')
        assert page.evaluate('historyReads.length')==0
        btn=history.get_by_role('button',name='Show 30 days of local price history')
        btn.focus()
        page.keyboard.press('Enter')
        history.locator('svg circle').first.wait_for()
        assert history.locator('svg circle').count()==2
        call=page.evaluate('historyReads[0]')
        assert call['league']=='Standard' and call['denomination']=='Exalted Orb' and call['category']=='UniqueArmours',call
        assert call['item']['id'].startswith('star-') and call['item']['variant'] in ('Dusk','Dawn'),call
        history.get_by_text('View exact observations').click()
        assert history.locator('time[datetime]').count()==2
        if axe:
            issues=history.evaluate("async el=>(await axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id)")
            assert not issues,issues
        page.set_viewport_size({'width':428,'height':740})
        assert history.evaluate('el=>el.scrollWidth<=el.clientWidth+2')
        history.get_by_role('button',name='Show 7 days of local price history').click()
        history.get_by_text('No dated local observations',exact=False).wait_for()
        assert not history.locator('svg circle').count()
        history.get_by_role('button',name='Show 120 days of local price history').click()
        history.locator('svg circle').first.wait_for()
        assert page.evaluate('historyReads.map(x=>x.days)')==[30,7,120]
        assert not page.locator('.sidebar [data-nav="exchange"]').count()
        print('Local history: click/keyboard, scoped request keys, 7/30/120 days, dates/gaps, accessibility and narrow layout passed.')
        browser.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=5295)
    parser.add_argument('--axe')
    args=parser.parse_args()
    run(args.port,args.axe)

