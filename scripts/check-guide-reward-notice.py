import argparse
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

BRIDGE = '''
window.isTauri = true
localStorage.setItem('lumina.v1', JSON.stringify({
  logPath:'fixture/Client.txt', campaignId:'one',
  campaigns:[{id:'one',name:'Deadeye',checked:[]},{id:'two',name:'Warrior',checked:[]}]
}))
const callbacks = []
window.eventHooks = {}
window.__TAURI_INTERNALS__ = {
  transformCallback: handler => callbacks.push(handler) - 1,
  invoke: async (cmd,args) => {
    if (cmd==='plugin:event|listen') window.eventHooks[args.event]=event => callbacks[args.handler]({payload:event})
    if (cmd==='watch_log') { window.watching = true; return 17 }
    if (cmd==='catalog_info') return {patch:'Fixture',records:0}
    if (cmd==='overlay_market_bundle') return {league:'Standard',snapshots:[]}
    return null
  }
}
'''

def check(port):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        try:
            page=browser.new_page(viewport={'width':428,'height':790})
            page.route('**/*', lambda route: route.continue_() if urlsplit(route.request.url).hostname == '127.0.0.1' and urlsplit(route.request.url).port == port else route.abort())
            page.add_init_script(BRIDGE)
            page.goto(f'http://127.0.0.1:{port}/')
            page.wait_for_function("Boolean(window.watching && window.eventHooks['game-events'])")
            page.locator('.sidebar [data-nav="guides"]').first.evaluate('el => el.click()')
            signals = page.locator('[data-details-key="guide-reward-notice"]')
            grant = "(id) => window.eventHooks['game-events']({id, reset:false, events:[{kind:'rewardSignal', signal:'weaponSetPoints', points:2, at:Date.now()}]})"
            page.evaluate(grant,11)
            assert signals.count()==0
            page.evaluate(grant,17)
            signals.locator('summary').press('Enter')
            assert 'Nothing was checked off automatically' in signals.inner_text()
            assert signals.get_by_role('button').count()>1
            assert page.evaluate("JSON.parse(localStorage.getItem('lumina.v1')).campaigns.every(c=>c.checked.length===0)")
            page.evaluate("() => window.eventHooks['game-events']({id:17, reset:true, events:[]})")
            assert signals.count()==0
            print('PASS campaign notice: exact watcher, no checklist mutation, one-click review and reset')
        finally:
            browser.close()

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',required=True,type=int)
    check(parser.parse_args().port)
