#!/usr/bin/env python3
"""Extract unambiguous named allocation recipes from a local EE2 English export."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path


def make_fixture(path: Path):
    raw = path.read_bytes()
    stats = [json.loads(line) for line in raw.splitlines() if line.strip()]
    [allocates] = [row for row in stats if row.get("ref") == "Allocates #" and row.get("trade", {}).get("option")]
    assert "enchant.stat_2954116742" in allocates["trade"]["ids"]["enchant"]
    matches = allocates["matchers"]
    counts = Counter(row.get("string") for row in matches)
    recipes = {}
    ambiguous = sorted(name for name, count in counts.items() if name and count > 1)
    for row in matches:
        label = row.get("string", "")
        if not label.startswith("Allocates ") or counts[label] != 1:
            continue
        oils = [int(index) for index in row.get("oils", "").split(",") if index.isdecimal()]
        if len(oils) == 3 and all(0 <= oil <= 12 for oil in oils):
            recipes[label.removeprefix("Allocates ")] = oils
    return {
        "upstreamSha256": hashlib.sha256(raw).hexdigest(),
        "omittedAmbiguous": ambiguous,
        "recipes": {name: recipes[name] for name in sorted(recipes)},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stats", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "src" / "price-anointment-recipes.json")
    args = parser.parse_args()
    fixture = make_fixture(args.stats)
    args.out.write_text(json.dumps(fixture, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(fixture['recipes'])} exact recipes and omitted {len(fixture['omittedAmbiguous'])} ambiguous names.")
