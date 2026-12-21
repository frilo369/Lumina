"""Make exact English Magic bases and Unique flavour sections available before SQLite opens."""
from contextlib import closing
import argparse
import json
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
catalog = root / "src-tauri/resources/catalog.sqlite3"
output = root / "src/price-bases.json"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()

bases = {}
flavour = {}
with closing(sqlite3.connect(catalog.as_uri() + "?mode=ro", uri=True)) as db:
    for name, facts in db.execute("SELECT name, facts FROM entry WHERE kind='unique' ORDER BY name, id"):
        for fact in json.loads(facts):
            if fact.startswith("Flavour text · "):
                section = " ".join(fact.removeprefix("Flavour text · ").split())
                if section and section not in flavour.setdefault(name, []):
                    flavour[name].append(section)
    for category, name in db.execute("""
        SELECT DISTINCT lower(category), name FROM entry JOIN base USING(id)
        WHERE pool IS NOT NULL AND name NOT LIKE '[DNT%' AND name != ''
        ORDER BY lower(category), length(name) DESC, name
    """):
        bases.setdefault(category, []).append(name)
if not all(bases.get(key) for key in ("rings", "boots", "bows", "two hand maces")):
    raise SystemExit("Missing equipment classes in catalog")
if not flavour.get("Mageblood"):
    raise SystemExit("Check Unique flavour text in catalog")
for path, data in [(output, bases), (root / "src/price-flavour.json", flavour)]:
    if args.check:
        if json.loads(path.read_text(encoding="utf8")) != data:
            raise SystemExit(f"Run python scripts/build-price-bases.py to refresh {path.name}")
    else:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8", newline="\n")
print(sum(map(len, bases.values())), "class-specific bases and", len(flavour), "unique flavour entries")
