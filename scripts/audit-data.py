"""Verify Lumina's staged offline data. --live also checks the published patch manifest."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
from urllib.request import Request, urlopen

from pob_pin import PORTABLE_SHA, PORTABLE_SIZE, VERSION

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "src-tauri" / "resources"


def require(condition, reason):
    if not condition:
        raise SystemExit("Data audit failed: " + reason)


def read(relative):
    return json.loads((ROOT / relative).read_bytes())


def fetch(path):
    request = Request("https://data.exiledata.dev/" + path,
                      headers={"User-Agent": "Lumina build (https://github.com/frilo369)"})
    with urlopen(request, timeout=20) as response:
        return json.loads(response.read(2 * 1024 * 1024))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Require the bundled patch to match the live game")
    parser.add_argument("--published", action="store_true", help="Verify the newest published archive, even if the game is ahead")
    args = parser.parse_args()
    pin = read("scripts/catalog-source.json")
    patch = pin["patch"]
    if args.live or args.published:
        latest = fetch("current.json")["games"]["poe2"]
        published = fetch("index.json")["games"]["poe2"]["latest"]
        print(f"Live game {latest} | published archive {published} | bundled {patch}")
        if args.live:
            require(latest == patch, f"live patch {latest}, published archive {published}, checked in {patch}")
        if args.published:
            require(published == patch, f"published archive {published}, checked in {patch}")
        manifest = fetch(f"poe2/{patch}/manifest.json")
        require(manifest["game"] == "poe2" and manifest["gameVersion"] == patch
                and manifest["generatedAt"] == pin["generatedAt"]
                and all(pin[k] == manifest["archive"][k] for k in ("sha256", "bytes")),
                "pin differs from the published ExileData manifest")
    with closing(sqlite3.connect((RES / "catalog.sqlite3").as_uri() + "?mode=ro", uri=True)) as db:
        require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "SQLite integrity")
        require(db.execute("SELECT patch, generated, archive_sha FROM info WHERE game='poe2'").fetchall()
                == [(patch, pin["generatedAt"], pin["sha256"])], "catalog metadata")
        counts = dict(db.execute("SELECT kind, count(*) FROM entry GROUP BY kind"))
        require(sum(counts.values()) == db.execute("SELECT count(*) FROM search").fetchone()[0],
                "search and record counts differ")
        require(counts.get("atlas", 0) > 200 and counts.get("gem", 0) > 1000, "incomplete release data")
        print(f"PoE2 {patch} | {sum(counts.values()):,} records | {counts}")
    currency = read("src/currency-data.json")
    markets = read("src/currency-markets.json")
    require(currency["patch"] == markets["patch"] == patch, "currency or market pin is stale")
    cells = currency["columns"] * currency["rows"]
    sprites = [item for group in currency["groups"].values() for item in group]
    require(all(0 <= index < cells for _, index in sprites), "currency sprite outside the atlas")
    require(currency["groups"].get("Conquerors"), "missing Conquerors materials")
    observed = {n for names in markets["groups"].values() for n in names}
    offline = {n for names in markets["offline"].values() for n in names}
    require(not (observed & offline), "offline names shadow observed market identities")
    trade = read("src/trade-stats-data.json")
    require(len(trade["stats"]) > 3000 and len(trade["currencies"]) >= 30, "incomplete Trade2 dictionary")
    print(f"{len(sprites)} currencies | {len(trade['stats'])} Trade2 templates ({trade['generated']})")
    print("No observed quotes at rebuild:", ", ".join(markets["emptyCategories"]) or "none")
    tree = read("src/assets/tree/tree-art.json")
    require("v" + VERSION + " " in tree["source"] and "_".join(patch.split(".")[:2]) in tree["versions"],
            "tree artwork does not match PoB2 or game release")
    portable = RES / "pob-editor" / "portable.zip"
    with portable.open("rb") as archive:
        require(portable.stat().st_size == PORTABLE_SIZE and
                hashlib.file_digest(archive, "sha256").hexdigest() == PORTABLE_SHA, "portable editor archive")
    print(f"PoB2 {VERSION} | portable archive and tree verified")


if __name__ == "__main__":
    main()
