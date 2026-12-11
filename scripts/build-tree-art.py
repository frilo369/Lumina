"""Build the passive tree artwork from the pinned PoB2 portable archive.

PoB2 ships PoE2's tree art as zstd-compressed DDS texture arrays (BC1/BC7). This script decodes the
slices the planner draws, packs them into WebP atlases under src/assets/tree and writes tree-art.json,
which maps PoB2's asset names (the same names tree.lua uses) to atlas cells.

Requires Pillow and zstandard. Run `python scripts/stage-pob-editor.py` first, or pass --archive.
"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import re
import struct
from zipfile import ZipFile

from PIL import Image, ImageDraw
import zstandard

from pob_pin import PORTABLE_SHA, VERSION

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "src-tauri/resources/pob-editor/portable.zip"
OUT = ROOT / "src/assets/tree"
# Bytes per 4x4 block for the DXGI formats PoB2 uses; None is uncompressed RGBA.
BLOCK = {71: 8, 72: 8, 98: 16, 99: 16, 28: None, 87: None}
ICON = 80
EFFECT = 192
CLASS = 768
RING = 1400


def dds_slices(raw):
    """Yields the top mip of every array slice in a DX10 DDS file."""
    if raw[:4] != b"DDS " or raw[84:88] != b"DX10":
        raise ValueError("Unexpected texture format")
    height, width, _, _, mips = struct.unpack_from("<5I", raw, 12)
    dxgi, _, _, count, _ = struct.unpack_from("<5I", raw, 128)
    block = BLOCK[dxgi]
    mips = max(1, mips)

    def size(level):
        w, h = max(1, width >> level), max(1, height >> level)
        return w * h * 4 if block is None else ((w + 3) // 4) * ((h + 3) // 4) * block

    stride = sum(size(level) for level in range(mips))
    head = bytearray(raw[:148])
    struct.pack_into("<I", head, 28, 1)
    struct.pack_into("<I", head, 140, 1)
    for index in range(count):
        start = 148 + index * stride
        yield Image.open(io.BytesIO(bytes(head) + raw[start:start + size(0)])).convert("RGBA")


def lua_coords(source):
    """Extract the slice and optional crop for each named sprite in tree.lua."""
    body = source[source.index("\tddsCoords={"):]
    body = body[:body.index("\n\t},")]
    coords = {}
    for match in re.finditer(r'\n\t\t\["([^"]+)"\]=\{(.*?)\n\t\t\}', body, re.S):
        sprites = {}
        fields = r'\n\t\t\t(?:\["([^"]+)"\]|(\w+))=(?:(\d+)|\{(.*?)\n\t\t\t\})'
        for quoted, bare, slot, rectangle in re.findall(fields, match.group(2), re.S):
            if slot:
                sprites[quoted or bare] = (int(slot), None)
            else:
                values = {int(key): int(value) for key, value in re.findall(r'\[(\d+)\]=(\d+)', rectangle)}
                left, top, width, height, layer = (values[i] for i in range(1, 6))
                sprites[quoted or bare] = (layer, (left, top, left + width, top + height))
        coords[match.group(1)] = sprites
    return coords


def fit(image, size):
    copy = image.copy()
    copy.thumbnail((size, size), Image.Resampling.LANCZOS)
    return copy


def circle(image):
    """PoE2 draws passive icons inside round frames; a soft circular mask keeps square corners out."""
    size = image.width * 4
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((2, 2, size - 3, size - 3), fill=255)
    mask = mask.resize(image.size, Image.Resampling.LANCZOS)
    alpha = image.getchannel("A")
    image.putalpha(Image.composite(alpha, Image.new("L", image.size, 0), mask))
    return image


def grid(images, cell, round_tiles=False):
    columns = max(1, math.ceil(math.sqrt(len(images))))
    sheet = Image.new("RGBA", (columns * cell, math.ceil(len(images) / columns) * cell))
    for index, image in enumerate(images):
        tile = image.resize((cell, cell), Image.Resampling.LANCZOS)
        if round_tiles:
            tile = circle(tile)
        sheet.alpha_composite(tile, ((index % columns) * cell, (index // columns) * cell))
    return sheet, columns


def shelves(images, width=2048):
    """Packs named images into rows; returns the sheet and {name: [x, y, w, h]}."""
    order = sorted(images.items(), key=lambda item: (-item[1].height, item[0]))
    x = y = row = 0
    places = {}
    for name, image in order:
        if x + image.width > width:
            x, y, row = 0, y + row + 2, 0
        places[name] = [x, y, image.width, image.height]
        x += image.width + 2
        row = max(row, image.height)
    sheet = Image.new("RGBA", (width, y + row))
    for name, image in order:
        sheet.alpha_composite(image, tuple(places[name][:2]))
    return sheet, places


def save(image, path, quality=86, lossless=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "WEBP", quality=quality, method=6, lossless=lossless)
    return path.stat().st_size


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--archive", type=Path, default=ARCHIVE, help="PoB2 portable archive (pinned checksum)")
    parser.add_argument("--output", type=Path, default=OUT, help="Directory for the tree manifest and artwork")
    args = parser.parse_args()
    with args.archive.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != PORTABLE_SHA:
            raise ValueError("Portable archive checksum mismatch")
    decompress = zstandard.ZstdDecompressor()
    with ZipFile(args.archive) as archive:
        versions = sorted({m.group(1) for name in archive.namelist() if (m := re.match(r"TreeData/(\d+_\d+)/tree\.lua$", name))},
                          key=lambda v: tuple(map(int, v.split("_"))))
        cache = {}

        def sheet(version, file):
            key = version + "/" + file
            if key not in cache:
                raw = decompress.stream_reader(archive.open("TreeData/" + key)).read()
                cache[key] = list(dds_slices(raw))
            return cache[key]

        icons, frames, effects, classes, rings = {}, {}, {}, {}, {}
        # The newest tree wins; older trees only add art the newer one dropped.
        for version in reversed(versions):
            coords = lua_coords(archive.read("TreeData/" + version + "/tree.lua").decode("utf-8"))
            for file, names in coords.items():
                kind = file.split("_")[0]
                for name, slot in names.items():
                    if kind == "skills" and name not in icons:
                        icons[name] = (version, file, slot)
                    elif kind in ("group-background", "jewel-sockets") and name not in frames and not name.startswith("PSGroupBackground"):
                        frames[name] = (version, file, slot)
                    elif kind == "mastery-active-effect" and name not in effects:
                        effects[name] = (version, file, slot)
                    elif kind == "ascendancy-background" and name.startswith("Classes") and name not in classes:
                        classes[name] = (version, file, slot)
                    elif kind in ("ascendancy-background", "background") and not name.startswith("Classes") and name not in rings:
                        rings[name] = (version, file, slot)

        def image(ref):
            version, file, (slot, box) = ref
            source = sheet(version, file)[slot - 1]
            return source.crop(box) if box else source

        manifest = {"source": f"Path of Building PoE2 v{VERSION} portable", "versions": versions}
        names = sorted(icons)
        atlas, columns = grid([image(icons[name]) for name in names], ICON, True)
        total = save(atlas, args.output / "icons.webp", 84)
        manifest["icons"] = {"cell": ICON, "columns": columns, "names": {name: index for index, name in enumerate(names)}}

        # Ascendancy frames are drawn small, so they are kept at half size.
        sized = {}
        for name, ref in frames.items():
            art = image(ref)
            small = "FrameSmall" in name or "FrameLarge" in name
            sized[name] = art.resize((art.width // 2, art.height // 2), Image.Resampling.LANCZOS) if small else art
        atlas, places = shelves(sized)
        total += save(atlas, args.output / "frames.webp", 88)
        manifest["frames"] = places

        names = sorted(effects)
        atlas, columns = grid([image(effects[name]) for name in names], EFFECT)
        total += save(atlas, args.output / "effects.webp", 80)
        manifest["effects"] = {"cell": EFFECT, "columns": columns, "names": {name: index for index, name in enumerate(names)}}

        manifest["classes"] = {}
        for name, ref in sorted(classes.items()):
            slug = re.sub(r"[^a-z0-9]+", "-", name[len("Classes"):].lower()).strip("-")
            total += save(fit(image(ref), CLASS), args.output / "classes" / (slug + ".webp"), 80)
            manifest["classes"][name] = slug
        for name, file, size in (("BGTree", "ring.webp", RING), ("BGTreeActive", "ring-active.webp", RING)):
            total += save(fit(image(rings[name]), size), args.output / file, 84)
        if "Background2" in rings:
            background = image(rings["Background2"])
        else:
            version, file = next((name.split("/")[1:] for name in archive.namelist()
                                  if re.fullmatch(r"TreeData/\d+_\d+/background_348_348_BC7\.dds\.zst", name)))
            background = sheet(version, file)[0]
        total += save(fit(background, 512), args.output / "background.webp", 84)
    (args.output / "tree-art.json").write_text(json.dumps(manifest, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print("Wrote", len(manifest["icons"]["names"]), "icons,", len(manifest["frames"]), "frames,", len(manifest["effects"]["names"]), "effects and",
          len(manifest["classes"]), "class backgrounds (" + str(round(total / 1048576, 2)) + " MiB)")


if __name__ == "__main__":
    main()
