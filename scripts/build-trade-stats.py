"""Build offline PoE2 Trade API stat & currency lookup dictionary from official GGG trade2 endpoints."""
from __future__ import annotations

import json
import re
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "src" / "trade-stats-data.json"
STATS_URL = "https://www.pathofexile.com/api/trade2/data/stats"
STATIC_URL = "https://www.pathofexile.com/api/trade2/data/static"
HEADERS = {
    "User-Agent": "OAuth poe2lumina/" + json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
                  + " (contact: https://github.com/frilo369/Lumina)",
    "Accept": "application/json",
}

POOL_CODE = {
    "explicit": "e",
    "implicit": "i",
    "fractured": "f",
    "crafted": "c",
    "enchant": "n",
    "rune": "r",
    "desecrated": "d",
    "sanctum": "s",
    "skill": "k",
}
POOL_ORDER = "eifcdnrsk"


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=HEADERS, method="GET")
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize_template(raw: str) -> tuple[str, int]:
    local_flag = 0
    text = raw.replace("\r\n", "\n").strip()
    if text.endswith(" (Local)"):
        text = text[: -len(" (Local)")].rstrip()
        local_flag = 1
    lines = []
    for line in text.split("\n"):
        cleaned = re.sub(r"[ \t]+", " ", line.strip())
        cleaned = cleaned.replace("+#", "#")
        if cleaned:
            lines.append(cleaned)
    return "\n".join(lines), local_flag


def main() -> None:
    stats_payload = fetch_json(STATS_URL)
    static_payload = fetch_json(STATIC_URL)

    currencies: dict[str, str] = {}
    for group in static_payload.get("result", []):
        if group.get("id") == "Currency":
            for entry in group.get("entries", []):
                cid = str(entry.get("id", "")).strip()
                name = str(entry.get("text", "")).strip()
                if cid and name:
                    currencies[cid] = name

    pseudo: list[list[str]] = []
    grouped: dict[tuple[str, str, int], set[str]] = {}

    for group in stats_payload.get("result", []):
        gid = str(group.get("id", "")).strip()
        if gid == "pseudo":
            for entry in group.get("entries", []):
                eid = str(entry.get("id", "")).strip()
                text = str(entry.get("text", "")).strip()
                if eid and text:
                    pseudo.append([eid, text])
            continue
        code = POOL_CODE.get(gid)
        if not code:
            continue
        prefix = gid + "."
        for entry in group.get("entries", []):
            eid = str(entry.get("id", "")).strip()
            raw_text = str(entry.get("text", "")).strip()
            if not eid or not raw_text:
                continue
            suffix = eid[len(prefix) :] if eid.startswith(prefix) else eid
            template, local_flag = normalize_template(raw_text)
            if not template:
                continue
            key = (template, suffix, local_flag)
            grouped.setdefault(key, set()).add(code)

    stats: list[list[object]] = []
    for (template, suffix, local_flag), codes in grouped.items():
        mask = "".join(ch for ch in POOL_ORDER if ch in codes)
        stats.append([template, suffix, mask, local_flag])

    stats.sort(key=lambda row: (str(row[0]), str(row[1]), int(row[3])))

    out = {
        "generated": date.today().isoformat(),
        "currencies": currencies,
        "pseudo": pseudo,
        "stats": stats,
    }
    OUT_PATH.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"Wrote {OUT_PATH} ({size_kb:.1f} KiB): {len(currencies)} currencies, {len(pseudo)} pseudo, {len(stats)} unique stat templates")


if __name__ == "__main__":
    main()
