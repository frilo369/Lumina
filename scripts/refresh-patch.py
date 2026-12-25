"""Stage Lumina's PoE2 catalog, currency atlas, market identities and Trade2 data as a single refresh."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import re
import runpy
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from urllib.error import HTTPError
from zipfile import ZipFile
from exiledata import archive_bytes

ROOT = Path(__file__).resolve().parents[1]
FETCH = runpy.run_path(str(ROOT / 'scripts/audit-data.py'))['fetch']
PIN = Path('scripts/catalog-source.json')
CATALOG = Path('src-tauri/resources/catalog.sqlite3')
DOCUMENTS = ['THIRD-PARTY-NOTICES.txt', 'README.md', 'docs/intelligence.md']


def get_archive(pin, cache):
    path = cache / (pin['patch'] + '.zip')
    if not path.exists():
        path.write_bytes(archive_bytes(None, pin))
    else:
        archive_bytes(path, pin)
    return path


def art_inputs(path):
    with ZipFile(path) as source:
        return {Path(i.filename).name: (i.file_size, i.CRC) for i in source.infolist()
                if Path(i.filename).name in {'base_items.min.json', 'uniques.min.json', 'skill_gems.min.json'}}


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Replace the local files after staging and verify the result')
    parser.add_argument('--leagues', nargs='+', default=['Conquerors of Wraeclast', 'Standard'])
    args = parser.parse_args()
    previous = json.loads((ROOT / PIN).read_bytes())
    patch = FETCH('current.json')['games']['poe2']
    if not re.fullmatch(r'\d+(?:\.\d+)+', patch):
        raise ValueError('Unexpected game version')
    published = FETCH('index.json')['games']['poe2']['latest']
    if patch != published:
        raise SystemExit(f'Live PoE2 {patch} differs from the latest published archive {published}. No files changed.')
    manifest = FETCH(f'poe2/{patch}/manifest.json')
    if manifest['game'] != 'poe2' or manifest['gameVersion'] != patch:
        raise ValueError('Wrong game manifest')
    pin = {'patch': patch, 'generatedAt': manifest['generatedAt'],
           **{k: manifest['archive'][k] for k in ['bytes', 'sha256']}}
    print(f"PoE2 {previous['patch']} -> {patch}", flush=True)
    cache = ROOT / 'test-results'
    cache.mkdir(exist_ok=True)
    archive = get_archive(pin, cache)
    try:
        old_inputs = art_inputs(get_archive(previous, cache))
    except HTTPError as error:
        # Old releases can expire upstream. Require a full artwork review in
        # that case, without relaxing verification of the incoming archive.
        if error.code not in (404, 410):
            raise
        print('Previous archive unavailable. Cannot compare artwork inputs.')
        old_inputs = {}
    if len(old_inputs) != 3 or old_inputs != art_inputs(archive):
        print('Item art source tables changed. Review the atlas with build-item-art.py before packaging.')
    with tempfile.TemporaryDirectory(dir=cache, prefix='patch-') as temp:
        stage = Path(temp)
        (stage / 'src/assets').mkdir(parents=True)
        for rel in ['scripts/build-catalog.py', 'scripts/exiledata.py', 'scripts/build-trade-stats.py', 'scripts/build-price-bases.py',
                    'scripts/build-currency-icons.py', 'scripts/build-currency-markets.mjs',
                    'services/economy-proxy.mjs', 'services/economy-proxy-policy.mjs', 'package.json']:
            (stage / rel).parent.mkdir(exist_ok=True)
            shutil.copyfile(ROOT / rel, stage / rel)
        (stage / PIN).write_text(json.dumps(pin, indent=2) + '\n', encoding='utf8', newline='\n')
        for rel in DOCUMENTS:
            (stage / rel).parent.mkdir(parents=True, exist_ok=True)
            text = (ROOT / rel).read_text(encoding='utf8')
            (stage / rel).write_text(text.replace(previous['patch'], patch), encoding='utf8', newline='\n')
        def build(*cmd):
            subprocess.run(cmd, cwd=stage, check=True)
        build(sys.executable, 'scripts/build-catalog.py', '--archive', archive)
        build(sys.executable, 'scripts/build-price-bases.py')
        build(sys.executable, 'scripts/build-trade-stats.py')
        build(sys.executable, 'scripts/build-currency-icons.py', '--patch', patch, '--cache', cache / ('currency-' + patch))
        build('node', 'scripts/build-currency-markets.mjs', *args.leagues)
        with closing(sqlite3.connect((stage / CATALOG).as_uri() + '?mode=ro', uri=True)) as db:
            print('Records', dict(db.execute('SELECT kind, count(*) FROM entry GROUP BY kind')))
        if not args.apply:
            print('Dry run complete. No project data changed.')
            return
        files = [PIN, CATALOG, 'src/price-bases.json', 'src/price-flavour.json', 'src/trade-stats-data.json', 'src/currency-data.json', 'src/currency-markets.json',
                 'src/assets/currency-icons.webp', *DOCUMENTS]
        backup = stage / 'before'
        for rel in files:
            if (ROOT / rel).exists():
                (backup / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / rel, backup / rel)
        replaced = []
        try:
            for rel in files:
                (ROOT / rel).parent.mkdir(parents=True, exist_ok=True)
                (stage / rel).replace(ROOT / rel)
                replaced.append(rel)
            subprocess.run([sys.executable, 'scripts/audit-data.py', '--live'], cwd=ROOT, check=True)
        except BaseException:
            for rel in reversed(replaced):
                if (backup / rel).exists():
                    (backup / rel).replace(ROOT / rel)
                else:
                    (ROOT / rel).unlink(missing_ok=True)
            raise


if __name__ == '__main__':
    run()
