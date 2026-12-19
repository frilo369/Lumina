"""Read the bundled catalog in read-only mode, then test the real Crafting Data UI offline."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import json
import sqlite3
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results' / 'craft-catalog'


def local_fixture():
    path = ROOT / 'src-tauri' / 'resources' / 'catalog.sqlite3'
    with sqlite3.connect(path.as_uri() + '?mode=ro', uri=True) as db:
        patch, generated = db.execute('SELECT patch,generated FROM info').fetchone()
        records = db.execute('SELECT count(*) FROM entry').fetchone()[0]
        ident, kind, name, category, facts = db.execute(
            'SELECT id,kind,name,category,facts FROM entry WHERE kind=? AND name=?',
            ('base', 'Dualstring Bow'),
        ).fetchone()
        pool, tags = db.execute('SELECT pool,tags FROM base WHERE id=?', (ident,)).fetchone()
        tags = set(json.loads(tags))
        mod_rows = {}
        for side in ('prefix', 'suffix'):
            rows = db.execute(
                """SELECT a.name,a.groups_json,a.lines_json,a.required,a.weights_json
                FROM pool p JOIN affix a USING(id) WHERE p.pool=? AND a.required<=? AND a.kind=?
                AND a.essence=0 ORDER BY a.name COLLATE NOCASE, a.required DESC, a.id LIMIT 600""",
                (pool, 82, side),
            )
            mod_rows[side] = [
                dict(name=name, groups=json.loads(groups), lines=json.loads(lines), level=level,
                     weight=next((w['weight'] for w in json.loads(weights) if w['tag'] in tags), None))
                for name, groups, lines, level, weights in rows
            ]
    assert mod_rows['prefix'] and mod_rows['suffix']
    fixture = dict(info=dict(patch=patch, generated=generated, records=records),
                   base=dict(id=ident, kind=kind, name=name, category=category, facts=json.loads(facts)),
                   mods=mod_rows)
    return fixture


def run(browser, port, axe):
    data = local_fixture()
    injected = """
    const craftData = """ + json.dumps(data) + """;
    window.isTauri = true;
    window.catalogCommands = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback: handler => 0,
      invoke: async (cmd,args) => {
        if(cmd === 'catalog_info') {
          window.catalogCommands.push(cmd); return craftData.info
        }
        if(cmd === 'catalog_browse') {
          window.catalogCommands.push([cmd,args]); return {rows:[craftData.base],total:1}
        }
        if(cmd === 'catalog_pool') {
          window.catalogCommands.push([cmd,args]); return craftData.mods[args.side]
        }
        return null
      }
    };"""
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.set_default_timeout(8000)
    page.add_init_script(script=injected)
    page.add_init_script(path=axe)
    HTTP = []
    errors = []
    page.on('pageerror', lambda ex: errors.append(str(ex)))

    def local_only(route):
        url = urlsplit(route.request.url)
        if (url.hostname, url.port) == ('127.0.0.1', port):
            route.continue_()
        else:
            HTTP.append(route.request.url)
            route.abort()

    page.route('**/*', local_only)
    page.goto(f'http://127.0.0.1:{port}/?page=craft', wait_until='domcontentloaded')
    page.locator('[data-action="craft-studio-tab:catalog"]').first.click()
    area = page.locator('.craft-catalog-workspace')
    area.get_by_text(data['info']['patch'], exact=True).wait_for()
    area.get_by_label('Base name', exact=True).fill(data['base']['name'])
    area.get_by_role('button', name='Find bases').click()
    area.get_by_label('Equipment base', exact=True).wait_for()
    area.get_by_label('Item level', exact=True).fill('82')
    area.get_by_label('Affix type', exact=True).select_option('suffix')
    area.get_by_role('button', name='Load modifiers', exact=True).click()
    affixes = area.locator('.craft-catalog-affixes')
    affixes.wait_for()
    first = data['mods']['suffix'][0]
    assert first['name'] in affixes.locator('summary').first.inner_text()
    affixes.locator('summary').first.press('Enter')
    assert affixes.locator('details[open]').count() == 1
    if first['lines']:
        affixes.locator('details[open]').get_by_text(first['lines'][0], exact=True).first.wait_for()
    area.get_by_label('Filter modifiers', exact=True).fill(first['name'])
    area.get_by_role('button', name='Filter', exact=True).click()
    assert first['name'] in affixes.locator('summary').first.inner_text()
    panel = area.locator('.craft-catalog-snapshots')
    panel.get_by_text('Compare snapshots', exact=True).press('Enter')
    page.context.grant_permissions(['clipboard-read', 'clipboard-write'])
    panel.get_by_role('button', name='Copy bundled snapshot JSON').click()
    panel.get_by_text('Copied bundled patch', exact=False).wait_for()
    exported = json.loads(page.evaluate('navigator.clipboard.readText()'))
    assert exported['format'] == 'lumina.affix-pool' and exported['version'] == 1
    assert exported['patch'] == data['info']['patch'] and exported['rows'] == data['mods']['suffix']
    field = panel.get_by_label('Paste a saved Lumina snapshot', exact=True)
    fixture = json.loads(json.dumps(exported))
    fixture['patch'] = 'fixture-baseline'
    focus = next(row for row in fixture['rows'] if row['weight'] is not None and row['lines'])
    focus['weight'] += 1
    focus['lines'][0] += ' (fixture only)'
    field.fill(json.dumps(fixture))
    compare = panel.get_by_role('button', name='Compare with bundled pool')
    compare.click()
    panel.get_by_text('2 reported differences.', exact=False).wait_for()
    changes = panel.get_by_role('list', name='Snapshot differences')
    changes.get_by_text('Reported weight changed', exact=True).wait_for()
    changes.get_by_text('Modifier text changed', exact=True).wait_for()
    changes.get_by_text('(fixture only)', exact=False).wait_for()
    fixture['itemLevel'] = 83
    field.fill(json.dumps(fixture))
    compare.click()
    panel.get_by_text('must match the current base ID', exact=False).wait_for()
    field.fill('{"format":"unsupported"}')
    compare.click()
    panel.get_by_text('not a supported version 1', exact=False).wait_for()
    panel.get_by_role('button', name='Clear imported snapshot').click()
    assert field.input_value() == ''
    archive_key = 'lumina.craft-affix-archive.v1'
    assert page.evaluate('key => localStorage.getItem(key)', archive_key) is None
    archive = panel.locator('.craft-catalog-archive')
    archive.get_by_text('Saved baselines on this device', exact=True).press('Enter')
    archive.get_by_label('Bundled baseline name', exact=True).fill('Before next patch')
    archive.get_by_role('button', name='Save bundled pool', exact=True).click()
    archive.get_by_text('Saved “Before next patch”', exact=False).wait_for()
    assert len(json.loads(page.evaluate('key => localStorage.getItem(key)', archive_key))['entries']) == 1
    saved_import = json.loads(json.dumps(exported))
    saved_import['patch'] = 'user-fixture'
    saved_import['rows'][0]['weight'] = 0 if saved_import['rows'][0]['weight'] != 0 else 1
    field.fill(json.dumps(saved_import))
    compare.click()
    archive.get_by_label('Imported baseline name', exact=True).fill('Imported reference')
    archive.get_by_role('button', name='Save imported pool', exact=True).click()
    choice = archive.get_by_label('Saved baseline', exact=True)
    choice.select_option(label='Imported reference · user-fixture · Saved user import')
    archive.get_by_role('button', name='Compare saved baseline').click()
    panel.get_by_text('Saved Imported reference (user-fixture) vs bundled', exact=False).wait_for()
    saved_rows = json.loads(page.evaluate('key => localStorage.getItem(key)', archive_key))['entries']
    assert {row['source'] for row in saved_rows} == {'bundled', 'imported'}
    archive.get_by_text('Manage 2 saved baselines', exact=True).press('Enter')
    remove_row = archive.get_by_role('listitem').filter(has_text='Before next patch')
    remove_row.get_by_role('button', name='Remove baseline').click()
    assert len(json.loads(page.evaluate('key => localStorage.getItem(key)', archive_key))['entries']) == 2
    archive.get_by_role('button', name='Confirm removal').click()
    archive.get_by_text('Removed “Before next patch”', exact=False).wait_for()
    assert len(json.loads(page.evaluate('key => localStorage.getItem(key)', archive_key))['entries']) == 1


    assert not any(e for e in errors), errors
    assert not HTTP, HTTP
    expected_calls = page.evaluate('window.catalogCommands')
    assert ['catalog_browse', {'query': data['base']['name'], 'kind': 'base', 'offset': 0}] in expected_calls
    assert ['catalog_pool', {'id': data['base']['id'], 'level': 82, 'side': 'suffix'}] in expected_calls
    for width, height in ((1440, 900), (428, 740)):
        page.set_viewport_size({'width': width, 'height': height})
        assert page.locator('main').evaluate('element => element.scrollWidth <= element.clientWidth + 4')
        violations = page.evaluate("async () => (await axe.run(document, {runOnly: {type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v => [v.id,v.nodes.map(n=>n.target)])")
        assert not violations, (width, violations)
        page.screenshot(path=OUT / f'craft-catalog-{width}.png', animations='disabled')
    print('PASS real offline Crafting Data UI: actual bundled 82 Dualstring Bow suffix data, patch, filter, keyboard details, exact-context snapshot export/import and named portable archive, desktop/narrow axe and zero external calls')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', default=5248, type=int)
    parser.add_argument('--axe', required=True, type=Path)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as engine:
        browser = engine.chromium.launch(headless=True, channel='msedge')
        try:
            run(browser, args.port, args.axe)
        finally:
            browser.close()
