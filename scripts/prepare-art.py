"""Prepare bundled WebP artwork and a multi-resolution application icon."""
import argparse
from pathlib import Path
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
assets = root / "src" / "assets"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("hero", nargs="?", type=Path, help="Citadel illustration")
parser.add_argument("--sidebar", type=Path, help="Tall shrine illustration")
parser.add_argument("--cards", type=Path, help="2×2 atlas, in order: workbench, guide, builds, exchange")
parser.add_argument("--icon", type=Path, help="Transparent PNG render of src/assets/emblem.svg")
args = parser.parse_args()
if not (args.hero or args.sidebar or args.cards or args.icon):
    parser.error("provide at least one source image")


def save_webp(source, name, bounds, quality):
    image = source.convert("RGB")
    image.thumbnail(bounds, Image.Resampling.LANCZOS)
    image.save(assets / f"{name}.webp", quality=quality, method=6)


if args.hero:
    with Image.open(args.hero) as source:
        save_webp(source, "citadel", (1600, 650), 87)

if args.icon:
    with Image.open(args.icon) as icon:
        sizes = [(n, n) for n in (16, 24, 32, 48, 64, 128, 256)]
        icon.convert("RGBA").save(root / "src-tauri" / "icons" / "icon.ico", sizes=sizes)

if args.sidebar:
    with Image.open(args.sidebar) as source:
        save_webp(source, "shrine", (480, 1440), 82)

if args.cards:
    with Image.open(args.cards) as source:
        x, y = source.width // 2, source.height // 2
        quadrants = {
            "workbench": (0, 0, x, y),
            "guide": (x, 0, source.width, y),
            "planner": (0, y, x, source.height),
            "exchange": (x, y, source.width, source.height),
        }
        for name, (left, top, right, bottom) in quadrants.items():
            crop = source.crop((left + 3, top + 3, right - 3, bottom - 3))
            save_webp(crop, name, (600, 340), 80)

        # Mirror an unillustrated patch of stone so the repeat has matching edges.
        patch = source.crop((int(x * 1.20), int(y * 1.65), int(x * 1.39), int(y * 1.99)))
        patch = patch.convert("L").resize((128, 128), Image.Resampling.LANCZOS)
        patch = ImageOps.colorize(ImageOps.autocontrast(patch, cutoff=2), "#10100f", "#231f19")
        tile = Image.new("RGB", (256, 256))
        tile.paste(patch, (0, 0))
        tile.paste(ImageOps.mirror(patch), (128, 0))
        tile.paste(ImageOps.flip(patch), (0, 128))
        tile.paste(ImageOps.flip(ImageOps.mirror(patch)), (128, 128))
        save_webp(tile, "stone", (256, 256), 72)
