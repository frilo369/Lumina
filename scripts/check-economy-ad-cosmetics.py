"""Exercise embedded Economy ad cosmetics and preserve market elements."""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

source = Path(__file__).resolve().parents[1] / "src-tauri/src/economy-ad-cosmetics.js"
markup = '''
<div class="leaderboard-top" style="height:150px"><div id="leaderboard-top" class="ads">
    <div id="ezoic-pub-ad-placeholder-900"></div><p>Advertisements</p>
</div></div>
<main><h1>Currency</h1><input aria-label="Search by item">
    <table><tr><td>Omen of Light</td><td>204 Chaos</td></tr></table>
    <svg width="100" height="100" aria-label="Price trend"><circle cx="30" cy="30" r="10"/></svg>
</main>
<div class="leaderboard-bottom" style="height:150px"><div id="leaderboard-bottom" class="ads">
    <div id="ezoic-pub-ad-placeholder-914"></div><p>Advertisements</p>
</div></div>
<div id="ez-video-outstream-wrap">Floating video</div>
<footer><a href="/support">Support the site</a></footer>
'''
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge",headless=True)
    tab=b.new_page()
    tab.route("**/*", lambda route: route.fulfill(content_type="text/html",body=markup)
              if route.request.is_navigation_request() else route.abort())
    tab.add_init_script(path=source)
    tab.goto("https://poe.ninja/poe2/economy/test/currency")
    for selector in (".leaderboard-top",".leaderboard-bottom","#ez-video-outstream-wrap"):
        expect(tab.locator(selector)).to_be_hidden()
    expect(tab.get_by_text("Omen of Light")).to_be_visible()
    expect(tab.get_by_role("textbox",name="Search by item")).to_be_visible()
    expect(tab.locator('svg[aria-label="Price trend"]')).to_be_visible()
    expect(tab.get_by_role("link",name="Support the site")).to_be_visible()
    tab.evaluate("""() => {
        const x = document.createElement('aside'); x.id='late-ad';
        x.innerHTML='<div data-ad-slot="late">Promoted</div>';
        document.body.append(x);
    }""")
    expect(tab.locator("#late-ad")).to_be_hidden()
    tab.evaluate("""() => {
        const box = document.querySelector('#late-ad')
        box.insertAdjacentHTML('beforeend', '<input aria-label="Filter prices">')
        document.querySelector('main').insertAdjacentHTML('beforeend', '<span id="reuse" style="display:inline-block">Advertisement</span>')
    }""")
    expect(tab.get_by_role("textbox",name="Filter prices")).to_be_visible()
    expect(tab.locator("#late-ad [data-ad-slot]")).to_be_hidden()
    expect(tab.locator("#reuse")).to_be_hidden()
    tab.evaluate("""() => {
        document.querySelector('#reuse').firstChild.data = 'Price history'
    }""")
    expect(tab.locator("#reuse")).to_have_css("display", "inline-block")
    scans = tab.evaluate("""async () => {
        const original = document.querySelectorAll
        let count = 0
        document.querySelectorAll = function(...args) { count++; return original.apply(this, args) }
        const price = document.querySelector('td:last-child').firstChild
        for (let i = 0; i < 10; i++) {
            price.data = i + ' Chaos'
            await new Promise(resolve => requestAnimationFrame(resolve))
        }
        await new Promise(resolve => requestAnimationFrame(resolve))
        document.querySelectorAll = original
        return count
    }""")
    assert scans == 0, scans
    tab.evaluate("history.pushState({}, '', '/account');document.body.append('Account')")
    expect(tab.locator(".leaderboard-top")).to_be_visible()
    tab.evaluate("history.pushState({}, '', '/poe2/builds');document.body.append('Builds')")
    expect(tab.locator(".leaderboard-top")).to_be_hidden()
    tab.goto("https://poe.ninja/poe2/builds")
    expect(tab.locator(".leaderboard-top")).to_be_hidden()
    tab.goto("https://poe.ninja/account")
    expect(tab.locator(".leaderboard-top")).to_be_visible()
    tab.goto("https://unrelated.example/poe2/economy")
    expect(tab.locator(".leaderboard-top")).to_be_visible()
    tab.add_init_script(path=source.with_name("poe-ninja-navigation.js"))
    tab.goto("https://poe.ninja/poe2/economy/test/currency")
    tab.evaluate("""() => {
        document.body.insertAdjacentHTML('afterbegin','<input type="search" aria-label="Site search">')
        document.querySelector('main').insertAdjacentHTML('afterbegin',
            '<input type="search" style="visibility:hidden"><input type="search" readonly>')
        window.dispatchEvent(new Event('lumina-poe-ninja-focus-search'))
    }""")
    expect(tab.get_by_role("textbox", name="Search by item")).to_be_focused()
    b.close()
    print("PASS: banners, reserved gaps, floating video and late ad hidden; market, charts, attribution and external pages preserved.")
