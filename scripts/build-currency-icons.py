"""Build the local currency atlas from PoE2DB's player-facing item lists."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
import hashlib
import io
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://poe2db.tw/us/"
ASSET_ORIGIN = "cdn.poe2db.tw"
COLUMNS = 16
CELL = 44
EXPECTED_GROUPS = {"Currency", "Essences", "Delirium", "Breach", "Abyss", "Atziri's Temple",
                   "Fragments", "Runes", "Ritual", "Soul Cores", "Idols", "Uncut Gems", "Expedition", "Gems"}


class ItemList(HTMLParser):
    def __init__(self, hover_types=("Poe_Data_BaseItemTypes_hover/",)):
        super().__init__()
        self.hover_types = hover_types
        self.group = ""
        self.heading = None
        self.anchor = None
        self.items = {}
        self.icons = {}

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "h5":
            self.heading = []
        hover = attrs.get("data-hover") or ""
        if tag == "a" and (hover.startswith("?s=") or any(kind in hover for kind in self.hover_types)):
            self.anchor = (hover, [])
        if tag == "img" and self.anchor:
            src = attrs.get("src", "")
            url = urlsplit(src)
            if url.scheme == "https" and url.netloc == ASSET_ORIGIN and url.path.startswith("/image/Art/"):
                self.icons[self.anchor[0]] = src

    def handle_data(self, data):
        if self.heading is not None:
            self.heading.append(data)
        if self.anchor:
            self.anchor[1].append(data)

    def handle_endtag(self, tag):
        if tag == "h5" and self.heading is not None:
            self.group = "".join(self.heading).strip()
            self.heading = None
        if tag == "a" and self.anchor:
            key, content = self.anchor
            name = "".join(content).strip()
            if name and not name.startswith("["):
                self.items.setdefault((self.group, name), key)
            self.anchor = None

    def rows(self, *, require_art=True):
        for (group, name), key in self.items.items():
            if key not in self.icons:
                if require_art:
                    raise ValueError(f"No item art for {group}: {name}")
                continue
            yield group, name, self.icons[key]


def fetch(url, limit):
    with urlopen(Request(url, headers={"User-Agent": "Lumina asset builder (https://github.com/frilo369)"}), timeout=35) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"Asset exceeds size limit: {url}")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path, help="Folder for source HTML and images")
    parser.add_argument("--patch", required=True, help="Patch label to record with the source snapshot")
    args = parser.parse_args()
    if not re.fullmatch(r"\d+(?:\.\d+)+", args.patch):
        parser.error("--patch must be a numeric game patch")
    args.cache.mkdir(parents=True, exist_ok=True)

    def cached(url, path, limit):
        if not path.is_file():
            path.write_bytes(fetch(url, limit))
        return path.read_bytes()

    groups = {}
    seen = set()
    for page in ("Currency_Exchange", "Stackable_Currency", "Currency", "Lineage_Supports"):
        html = cached(SOURCE + page, args.cache / f"{page}.html", 4 * 1024 * 1024)
        if page == "Currency_Exchange":
            parsed = ItemList(("Poe_Data_BaseItemTypes_hover/", "Poe_Data_GemEffects_hover/"))
        elif page == "Lineage_Supports":
            parsed = ItemList(("Poe_Data_GemEffects_hover/",))
        else:
            parsed = ItemList()
        parsed.feed(html.decode("utf-8"))
        for group, name, src in parsed.rows(require_art=page != "Lineage_Supports"):
            if page == "Lineage_Supports":
                if "/Art/2DItems/Gems/" not in src or not re.search(r"[A-Za-z]", name):
                    continue
                group = "Gems"
            elif page != "Currency_Exchange":
                if not re.match(r"^(Stackable Currency Item|Currency Tab)\s*/", group):
                    continue
                group = "Other currencies"
            if name not in seen:
                groups.setdefault(group, []).append((name, src))
                seen.add(name)

    missing_groups = EXPECTED_GROUPS - groups.keys()
    if missing_groups or len(seen) < 350 or not {"Divine Orb", "Gold"} <= seen:
        raise ValueError(f"Unexpected currency list: {len(seen)} names; missing groups: {sorted(missing_groups)}")
    if not {"Ahn's Citadel", "Amanamu's Tithe", "Catha's Brilliance", "Einhar's Beastrite",
            "Romira's Requital", "Tangmazu's Thurible", "Vruun's Inevitability"} <= seen:
        raise ValueError("Lineage support art is incomplete")

    paths = sorted({src for items in groups.values() for _, src in items})
    indices = {src: index for index, src in enumerate(paths)}
    atlas = Image.new("RGBA", (COLUMNS * CELL, ((len(paths) + COLUMNS - 1) // COLUMNS) * CELL))
    art_cache = args.cache / "currency-art"
    art_cache.mkdir(exist_ok=True)

    def load(src):
        filename = hashlib.sha256(src.encode()).hexdigest()
        payload = cached(src, art_cache / filename, 1024 * 1024)
        with Image.open(io.BytesIO(payload)) as source:
            icon = source.convert("RGBA")
        bounds = icon.getbbox()
        if bounds is None:
            raise ValueError(f"Currency art is blank: {src}")
        icon = icon.crop(bounds)
        icon.thumbnail((CELL - 2, CELL - 2), Image.Resampling.LANCZOS)
        return icon

    with ThreadPoolExecutor(max_workers=6) as workers:
        for index, image in enumerate(workers.map(load, paths)):
            x, y = index % COLUMNS * CELL, index // COLUMNS * CELL
            atlas.paste(image, (x + (CELL - image.width) // 2, y + (CELL - image.height) // 2))

    catalog = {
        "patch": args.patch,
        "columns": COLUMNS,
        "rows": atlas.height // CELL,
        "groups": {group: [[name, indices[src]] for name, src in items] for group, items in groups.items()},
    }
    atlas.save(ROOT / "src/assets/currency-icons.webp", lossless=True, method=6)
    (ROOT / "src/currency-data.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(seen)} currency names across {len(groups)} groups, {len(paths)} distinct art files")


if __name__ == "__main__":
    main()
