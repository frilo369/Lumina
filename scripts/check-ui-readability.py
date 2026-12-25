"""Measure active Lumina surfaces in offline Edge using a synthetic PoE2 item.

Font sizes are CSS pixels, not a certification. Contrast is sampled only where
the element and ancestor backgrounds resolve to an opaque solid color; the
screenshots cover visual review for gradients, images and layered surfaces.
The embedded Craft of Exile, PoE Ninja and SolvedExile pages and native PoB2 child are measured as host shells.
"""

from pathlib import Path
import argparse, json, runpy
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

BASE=Path(__file__).resolve().parents[1]
BRIDGE=runpy.run_path(str(BASE/'scripts/check-price-desk.py'))['BRIDGE'].replace(
  "writeText:async text=>{window.copied=text}",
  "writeText:async text=>{window.copied=text},readText:async()=>boots")
BRIDGE=BRIDGE.replace("    if(cmd==='read_inspection')", """
    if(cmd==='overlay_economy_panel') return null
    if(cmd==='planner_list') return []
    if(cmd==='account_status') return {configured:false,scopes:[],pending:false}
    if(cmd==='plugin:event|listen' && args.event==='workbench-item')
      window.auditOpenItem = () => window.callbacks[args.handler]({payload:{text:boots,slot:null,league:'Standard',dest:'price-check'}});
    if(cmd==='read_inspection')""")
SCAN="""root => {
  const visible = el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0 &&
    !el.closest('.sr-only, .visually-hidden, [aria-hidden=true]') && getComputedStyle(el).visibility === 'visible';
  const name = el => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim().replace(/\\s+/g,' ').slice(0,60);
  const kind = el => el.id || (typeof el.className === 'string' && el.className.trim()) || el.localName;
  const color = s => (s.match(/[\\d.]+/g)||[]).map(Number);
  const lum = c => c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
  function solid(el) {
    let p = el;
    while(p instanceof HTMLElement) {
      const s = getComputedStyle(p), bg = color(s.backgroundColor);
      if(s.backgroundImage !== 'none' || +s.opacity < 1) return null;
      if(bg.length===3 || bg[3]===1) return bg;
      if(bg[3] > 0) return null;
      p=p.parentElement;
    }
    return null;
  }
  const seen = new Set();
  const all = [...root.querySelectorAll('*')].filter(visible);
  const rows=all.filter(el => el instanceof HTMLElement && [...el.childNodes].some(t=>t.nodeType===3&&t.textContent.trim()) &&
      !el.matches('option, script, style') && name(el)).map(el=>{
    const s=getComputedStyle(el), size=parseFloat(s.fontSize), fg=color(s.color), bg=solid(el);
    const ratio=bg&&fg.length===3 ? (Math.max(lum(bg),lum(fg))+.05)/(Math.min(lum(bg),lum(fg))+.05) : null;
    return [size,ratio === null ? null : +ratio.toFixed(2),kind(el),name(el),s.color];
  }).filter(x=>{const k=x.slice(0,3).join('|');if(seen.has(k))return false;seen.add(k);return true;});
  const controls=all.filter(el=>el.matches('button:not(:disabled), input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not(:disabled),select:not(:disabled), [role=tab]'))
    .map(el=>{const r=el.getBoundingClientRect();const svg=el.querySelector('svg');return [Math.round(r.width),Math.round(r.height),
      svg?Math.round(svg.getBoundingClientRect().width):null,kind(el),name(el)]});
  return {fontFamily:getComputedStyle(root).fontFamily, fonts:[...new Set(rows.map(r=>r[0]))].sort((a,b)=>a-b),small:rows.filter(x=>x[0]<12).slice(0,38),
    low:rows.filter(x=>x[1]!==null&&x[1]<4.5).slice(0,30),smallControls:controls.filter(x=>x[0]<24||x[1]<28).slice(0,30),
    icons:controls.filter(x=>x[2]!==null&&x[2]<14).slice(0,14),overflow:Math.max(root.scrollWidth-root.clientWidth,0)};
}"""

def check_breakpoints(page, name):
    """Look for inner controls that spill out even when the page itself fits."""
    previous = page.viewport_size
    page.evaluate("""() => document.querySelectorAll(
        '.guide-char-menu,[data-hud-details="item-build-fit"],[data-details-key$="-search-options"],.catalog-categories'
    ).forEach(el => el.open = true)""")
    for width, height in [(1536,864),(1180,650),(1101,700),(1020,780),(925,610),(900,580),
                          (801,640),(701,600),(550,720),(428,720),(360,640)]:
        page.set_viewport_size({"width":width,"height":height})
        issues = page.evaluate("""() => [...document.querySelectorAll('body *')].filter(el => {
            if (!el.checkVisibility() || !el.clientWidth || el.scrollWidth <= el.clientWidth + 4) return false
            const s = getComputedStyle(el)
            return ['visible','hidden','clip'].includes(s.overflowX) && s.textOverflow !== 'ellipsis'
              && !el.closest('.sr-only,.visually-hidden,[hidden]') && !el.matches('input,textarea,select,svg *')
        }).map(el => [el.id || el.className || el.localName, el.scrollWidth - el.clientWidth])""")
        assert not issues, (name, width, height, issues)
    page.set_viewport_size(previous)
    print(name, "11 breakpoint checks passed", flush=True)


def check(dist,out,verify=False,breakpoints=False):
    out.mkdir(parents=True,exist_ok=True)
    if verify:
        oversized = [p.name for p in (dist / "assets").glob("*.js") if p.stat().st_size > 500_000]
        assert not oversized, f"JavaScript bundles exceed 500 kB: {oversized}"
    def serve(route):
        url=urlsplit(route.request.url)
        path=(dist/(url.path.lstrip("/") or "index.html")).resolve()
        if url.hostname=="127.0.0.1" and path.is_relative_to(dist) and path.is_file(): route.fulfill(path=path)
        else: route.abort()
    records={}
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        for mode,width,scale in [("desktop",1440,1),("desktop",980,1.25),("desktop",720,1),("overlay",1280,1),("overlay",428,1),("overlay",360,2)]:
            page=browser.new_page(viewport={"width":width,"height":900 if width>1000 else 780},device_scale_factor=scale)
            page.set_default_timeout(4000)
            assets = set()
            page.on("request", lambda request: assets.add(urlsplit(request.url).path.rsplit("/", 1)[-1]))
            page.route("**/*",serve)
            page.add_init_script(BRIDGE)
            names=("home","database","craft","guides","builds","solved","economy","account","settings","price-check") if mode=="desktop" else ("item","currency","field")
            for name in names:
                suffix=("?view=overlay" if mode=="overlay" else "?page="+("builds" if name=="price-check" else name))
                page.goto("http://127.0.0.1:1420/"+suffix)
                if mode=="desktop":
                    page.locator("main#main").wait_for()
                    if name=="price-check":
                        page.wait_for_function("typeof window.auditOpenItem === 'function'")
                        page.evaluate("window.auditOpenItem()")
                        page.locator("#wb-price-check-host").wait_for()
                        if not page.locator(".pc-listing-row").count():
                            trigger = page.locator('[data-action="wb-pc-run"], [data-action="wb-pc-refresh"]').first
                            trigger.click()
                        page.locator(".pc-listing-row").first.wait_for()
                    root=page.locator("main#main")
                else:
                    page.locator(".pc-filters-drawer").wait_for()
                    if name=="item":
                        page.keyboard.press("p")
                        page.locator(".pc-listing-row").first.wait_for()
                    elif name=="currency":
                        page.locator('[data-action="overlay-tab:currency"]').click()
                        page.locator('#overlay-economy-slot').wait_for()
                        page.locator('.overlay-currency-modes [data-action="overlay-currency-mode:offline"]').click()
                    else:
                        page.locator('[data-action="overlay-tab:field"]').click()
                    root=page.locator(".overlay-panel")
                page.evaluate("document.fonts.ready")
                key=f"{mode}-{width}-{name}"
                data=root.evaluate(SCAN)
                records[key]=data
                print(key, "fonts", data["fonts"], "small",len(data["small"]),"contrast",len(data["low"]),
                      "targets",len(data["smallControls"]),"overflow",data["overflow"],flush=True)
                page.screenshot(path=out/(key+".png"),animations="disabled")
                if breakpoints and scale == 1 and width > 1000:
                    check_breakpoints(page, name)
            if verify and mode == "overlay":
                desktop = [name for name in assets if name.startswith(("dashboard-", "main-", "planner-", "craft-"))
                           and name.endswith((".js", ".css"))]
                assert not desktop, f"HUD requested dashboard assets: {desktop}"
            page.close()
        browser.close()
    (out/"measurements.json").write_text(json.dumps(records,indent=2),encoding="utf-8")
    if verify:
        assert all(row["overflow"] <= 4 for row in records.values()), "Unexpected workspace overflow"
        assert all("Figtree" in row["fontFamily"] for row in records.values()), "Unexpected body font"
        assert all(not row["low"] for row in records.values()), "Low contrast on a sampled solid background"
        for key in ("desktop-1440-price-check","desktop-720-price-check","overlay-360-item","overlay-428-item"):
            assert not any("pc-scope-control" in row[2] for row in records[key]["small"]), key
            assert not any("pc-scope-control" in row[3] for row in records[key]["smallControls"]), key
            assert not any("pc-mini-btn" in row[3] for row in records[key]["smallControls"]), key


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("dist",type=Path)
    parser.add_argument("out",type=Path)
    parser.add_argument("--verify",action="store_true")
    parser.add_argument("--breakpoints",action="store_true",help="Check nested overflow at 11 more sizes per workspace")
    args=parser.parse_args()
    check(args.dist.resolve(),args.out.resolve(),args.verify,args.breakpoints)
