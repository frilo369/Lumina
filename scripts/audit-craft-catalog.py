"""Read-only audit of odds evidence in Lumina's pinned, extracted PoE2 catalog."""
import argparse
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def audit(db: Path, pin: Path):
    source = json.loads(pin.read_text(encoding='utf-8'))
    with sqlite3.connect(db.resolve().as_uri() + '?mode=ro', uri=True) as connection:
        game, patch, _, sha = connection.execute('SELECT game,patch,generated,archive_sha FROM info').fetchone()
        if game != 'poe2' or patch != source['patch'] or sha != source['sha256']:
            raise ValueError('The catalog source metadata differs from the checked-in PoE2 pin.')
        definitions, numeric = connection.execute("""
            SELECT count(*), sum(CASE WHEN json_array_length(bounds_json)>0 THEN 1 ELSE 0 END)
            FROM affix WHERE domain='item' AND kind IN ('prefix','suffix') AND essence=0
        """).fetchone()
        rows = connection.execute("""
            SELECT json_extract(j.value,'$.weight'), count(*)
            FROM affix a JOIN json_each(a.weights_json) j
            WHERE a.domain='item' AND a.kind IN ('prefix','suffix') AND a.essence=0
            GROUP BY 1 ORDER BY 1
        """).fetchall()
    count_by_raw_value = {str(key) if key is not None else 'unreported': count for key, count in rows}
    return {
        'patch': patch, 'equipmentDefinitions': definitions, 'withNumericMetadata': numeric,
        'rawWeightFieldCounts': count_by_raw_value,
        'onlyBinaryWeights': bool(count_by_raw_value) and set(count_by_raw_value).issubset({'0', '1'}),
    }


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--db', type=Path, default=ROOT / 'src-tauri/resources/catalog.sqlite3')
    cli.add_argument('--pin', type=Path, default=ROOT / 'scripts/catalog-source.json')
    cli.add_argument('--check', type=Path, help='Compare a saved audit against the pinned catalog; never rewrite it.')
    args = cli.parse_args()
    payload = audit(args.db, args.pin)
    if args.check and json.loads(args.check.read_text(encoding='utf-8')) != payload:
        raise SystemExit('Saved catalog audit differs. Review the updated data before refreshing the evidence card.')
    print(json.dumps(payload, indent=2))
