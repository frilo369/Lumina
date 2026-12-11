"""Build local PoE2 item, unique, and gem sprite atlases from pinned ExileData and PoE2DB."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
from pathlib import Path
import re
import tempfile
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
import zipfile

from PIL import Image

from exiledata import archive_bytes

ROOT = Path(__file__).resolve().parents[1]
CDN_PREFIX = "https://cdn.poe2db.tw/image/"

ATLAS_SPEC = {
    "sq": (96, 96, 24),
    "tall": (88, 160, 24),
    "wide": (128, 64, 16),
    "gem": (64, 64, 24),
}

# Classes whose items represent equippable gear, endgame keys/tablets, or collectibles needing art.
SKIP_ITEM_CLASSES = {
    "HiddenItem",
    "Microtransaction",
    "ConventionTreasure",
    "QuestItem",
    "InstanceLocalItem",
    "ArchnemesisMod",
    "HeistBlueprint",
    "HeistContract",
    "HeistEquipmentReward",
    "HeistEquipmentTool",
    "HeistEquipmentUtility",
    "HeistEquipmentWeapon",
    "HeistObjective",
    "Incubator",
    "IncubatorStackable",
    "SentinelDrone",
    "PantheonSoul",
    "GiftBox",
}


def norm_key(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower().replace("\u2019", "'"))


def dds_to_url(dds_file: str) -> str:
    clean = dds_file.replace("\\", "/").replace("/4k/", "/").lstrip("/")
    if not clean:
        return ""
    stem = re.sub(r"\.(dds|png|webp)$", "", clean, flags=re.IGNORECASE)
    if not stem.lower().startswith("art/"):
        return ""
    return f"{CDN_PREFIX}{quote(stem, safe='/')}.webp"


def download_cached(url: str, cache_dir: Path, limit: int = 2 * 1024 * 1024) -> bytes | None:
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    path = cache_dir / digest
    miss = cache_dir / f"{digest}.missing"
    if path.is_file():
        return path.read_bytes()
    if miss.is_file():
        return None
    request = Request(url, headers={"User-Agent": "Lumina asset builder (https://github.com/frilo369)"})
    try:
        with urlopen(request, timeout=30) as response:
            payload = response.read(limit + 1)
    except HTTPError as error:
        if error.code not in (404, 410):
            raise
        miss.touch()
        return None
    if len(payload) > limit:
        raise ValueError(f"Art response exceeds {limit} bytes: {url}")
    with tempfile.TemporaryDirectory(dir=cache_dir) as scratch:
        staged = Path(scratch) / digest
        staged.write_bytes(payload)
        staged.replace(path)
    return payload


def fit_cell(payload: bytes, cell_w: int, cell_h: int) -> Image.Image | None:
    try:
        with Image.open(io.BytesIO(payload)) as src:
            img = src.convert("RGBA")
    except Exception:
        return None
    bounds = img.getbbox()
    if bounds is None:
        return None
    img = img.crop(bounds)
    pad = 4 if cell_w >= 80 else 2
    img.thumbnail((cell_w - pad, cell_h - pad), Image.Resampling.LANCZOS)
    return img


def pick_atlas(width: int, height: int) -> str:
    if height > width:
        return "tall"
    if width > height:
        return "wide"
    return "sq"


def read_zip_json(zf: zipfile.ZipFile, suffix: str):
    match = next(
        n for n in zf.namelist()
        if n.count("/") <= 1 and (n == suffix or n.endswith("/" + suffix))
    )
    return json.loads(zf.read(match))


def load_currency_names() -> set[str]:
    path = ROOT / "src/currency-data.json"
    if not path.is_file():
        return set()
    data = json.loads(path.read_text(encoding="utf-8"))
    return {norm_key(name) for rows in data.get("groups", {}).values() for name, _ in rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path, help="Cache directory for downloaded source images")
    parser.add_argument("--archive", type=Path, help="Optional local ExileData zip archive")
    parser.add_argument("--output", type=Path, default=ROOT / "src", help="Directory for the sprite index and assets/")
    parser.add_argument("--jobs", type=int, default=12, help="Parallel download workers")
    args = parser.parse_args()

    args.cache.mkdir(parents=True, exist_ok=True)
    img_cache = args.cache / "images"
    img_cache.mkdir(exist_ok=True)

    source_cfg = json.loads((ROOT / "scripts/catalog-source.json").read_text(encoding="utf-8"))
    zip_path = args.archive
    if zip_path is None:
        zip_path = args.cache / f"poe2-{source_cfg['patch']}.zip"
        if not zip_path.is_file():
            with tempfile.TemporaryDirectory(dir=args.cache) as scratch:
                staged = Path(scratch) / zip_path.name
                staged.write_bytes(archive_bytes(None, source_cfg))
                staged.replace(zip_path)

    with zipfile.ZipFile(io.BytesIO(archive_bytes(zip_path, source_cfg))) as zf:
        raw_base = read_zip_json(zf, "base_items.min.json")
        raw_uniques = read_zip_json(zf, "uniques.min.json")
        raw_gems = read_zip_json(zf, "skill_gems.min.json")

    base_items = list(raw_base.values()) if isinstance(raw_base, dict) else raw_base
    if isinstance(raw_base, dict):
        base_by_id = dict(raw_base)
    else:
        base_by_id = {v.get("id", ""): v for v in raw_base}

    uniques = list(raw_uniques.values()) if isinstance(raw_uniques, dict) else raw_uniques
    gems = list(raw_gems.values()) if isinstance(raw_gems, dict) else raw_gems

    currency_names = load_currency_names()

    # Candidate URL pairs per entry: [primary_url, fallback_url...]
    item_candidates: dict[str, tuple[str, str, list[str]]] = {}  # key -> (name, atlas, [urls])
    unique_candidates: dict[str, tuple[str, str, list[str]]] = {}
    gem_candidates: dict[str, tuple[str, list[str]]] = {}

    for row in base_items:
        name = (row.get("name") or "").strip()
        ic = row.get("item_class") or ""
        if not name or ic in SKIP_ITEM_CLASSES:
            continue
        if ic in {"Active Skill Gem", "Support Skill Gem", "Meta Skill Gem"}:
            continue
        k = norm_key(name)
        if ic == "StackableCurrency" and k in currency_names:
            continue
        dds = ((row.get("visual_identity") or {}).get("dds_file") or "").strip()
        url = dds_to_url(dds)
        if not url:
            continue
        w = int(row.get("inventory_width") or 1)
        h = int(row.get("inventory_height") or 1)
        atlas = pick_atlas(w, h)
        is_released = row.get("release_state") == "released"
        # Prefer released entries over unreleased placeholders sharing a display name.
        if k not in item_candidates or is_released:
            item_candidates[k] = (k, atlas, [url])

    for row in uniques:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        dds = ((row.get("visual_identity") or {}).get("dds_file") or "").strip()
        url = dds_to_url(dds)
        if not url:
            continue
        w = int(row.get("inventory_width") or 1)
        h = int(row.get("inventory_height") or 1)
        atlas = pick_atlas(w, h)
        k = norm_key(name)
        unique_candidates[k] = (k, atlas, [url])

    for g in gems:
        bi_ref = g.get("base_item") or {}
        name = (bi_ref.get("display_name") or "").strip()
        if not name:
            continue
        bi_id = bi_ref.get("id") or ""
        bi = base_by_id.get(bi_id) or {}
        gem_dds = ((bi.get("visual_identity") or {}).get("dds_file") or "").strip()
        skill_dds = (g.get("icon_dds_file") or "").strip()
        urls = [u for u in (dds_to_url(gem_dds), dds_to_url(skill_dds)) if u]
        if not urls:
            continue
        k = norm_key(name)
        is_rel = bi_ref.get("release_state") == "released"
        if k not in gem_candidates or is_rel:
            gem_candidates[k] = (k, urls)

    all_urls = sorted({
        url
        for group in (item_candidates.values(), unique_candidates.values())
        for _, _, urls in group
        for url in urls
    } | {
        url
        for _, urls in gem_candidates.values()
        for url in urls
    })
    print(f"Checking/downloading {len(all_urls)} distinct PoE2 art images...")

    url_payloads: dict[str, bytes | None] = {}
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        for url, data in zip(all_urls, pool.map(lambda u: download_cached(u, img_cache), all_urls)):
            url_payloads[url] = data

    # Also build skill-icon-only fallbacks for gems whose Art/2DItems/Gems/ icon was not found
    atlas_urls: dict[str, list[str]] = {"sq": [], "tall": [], "wide": [], "gem": []}
    atlas_url_set: dict[str, dict[str, int]] = {k: {} for k in atlas_urls}
    decoded_cache: dict[tuple[str, str], Image.Image | None] = {}

    def ensure_sprite(atlas: str, urls: list[str]) -> int | None:
        cw, ch, _ = ATLAS_SPEC[atlas]
        for url in urls:
            payload = url_payloads.get(url)
            if not payload:
                continue
            cache_key = (atlas, url)
            if cache_key not in decoded_cache:
                decoded_cache[cache_key] = fit_cell(payload, cw, ch)
            if decoded_cache[cache_key] is None:
                continue
            idx = atlas_url_set[atlas].get(url)
            if idx is None:
                idx = len(atlas_urls[atlas])
                atlas_urls[atlas].append(url)
                atlas_url_set[atlas][url] = idx
            return idx
        return None

    items_map: dict[str, list] = {}
    for k, (_, atlas, urls) in sorted(item_candidates.items()):
        idx = ensure_sprite(atlas, urls)
        if idx is not None:
            items_map[k] = [atlas, idx]

    uniques_map: dict[str, list] = {}
    for k, (_, atlas, urls) in sorted(unique_candidates.items()):
        idx = ensure_sprite(atlas, urls)
        if idx is not None:
            uniques_map[k] = [atlas, idx]

    gems_map: dict[str, int] = {}
    for k, (_, urls) in sorted(gem_candidates.items()):
        idx = ensure_sprite("gem", urls)
        if idx is not None:
            gems_map[k] = idx

    if len(items_map) < 1500 or len(uniques_map) < 400 or len(gems_map) < 1000:
        raise RuntimeError(
            f"Incomplete PoE2 art catalog: items={len(items_map)}, uniques={len(uniques_map)}, gems={len(gems_map)}"
        )

    output = args.output
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="art-build-", dir=output) as scratch:
        staged = Path(scratch)
        write_atlases(staged, atlas_urls, decoded_cache, items_map, uniques_map, gems_map)
        for path in sorted(staged.rglob("*")):
            if path.is_file():
                target = output / path.relative_to(staged)
                target.parent.mkdir(parents=True, exist_ok=True)
                path.replace(target)


def write_atlases(output, atlas_urls, decoded_cache, items_map, uniques_map, gems_map):
    atlas_meta = {}
    out_names = {
        "sq": "assets/item-art-square.webp",
        "tall": "assets/item-art-tall.webp",
        "wide": "assets/item-art-wide.webp",
        "gem": "assets/gem-art.webp",
    }

    for atlas_key, urls in atlas_urls.items():
        cw, ch, cols = ATLAS_SPEC[atlas_key]
        count = max(1, len(urls))
        rows = (count + cols - 1) // cols
        canvas = Image.new("RGBA", (cols * cw, rows * ch), (0, 0, 0, 0))
        for idx, url in enumerate(urls):
            sprite = decoded_cache[(atlas_key, url)]
            if sprite is None:
                continue
            x = (idx % cols) * cw + (cw - sprite.width) // 2
            y = (idx // cols) * ch + (ch - sprite.height) // 2
            canvas.alpha_composite(sprite, (x, y))
        out_path = output / out_names[atlas_key]
        out_path.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(out_path, quality=88, method=6)
        size_kb = out_path.stat().st_size / 1024
        atlas_meta[atlas_key] = [cols, rows]
        print(f"Wrote {out_names[atlas_key]}: {len(urls)} sprites ({cols}x{rows} @ {cw}x{ch}), {size_kb:.1f} KB")

    index_path = output / "item-art-data.json"
    payload = {
        "atlases": atlas_meta,
        "i": items_map,
        "u": uniques_map,
        "g": gems_map,
    }
    index_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(
        f"Index {index_path.name}: {len(items_map)} base items, {len(uniques_map)} uniques, "
        f"{len(gems_map)} gems ({index_path.stat().st_size / 1024:.1f} KB)"
    )


if __name__ == "__main__":
    main()
