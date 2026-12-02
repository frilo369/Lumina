"""Prepare the hero WebP and a multi-resolution application icon using Pillow."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Usage: python scripts/prepare-art.py <source image>")
with Image.open(sys.argv[1]) as source:
    source.thumbnail((1600, 650), Image.Resampling.LANCZOS)
    target = root / "src" / "assets" / "citadel.webp"
    target.parent.mkdir(parents=True, exist_ok=True)
    source.convert("RGB").save(target, quality=87, method=6)

icon = Image.new("RGBA", (512, 512))
draw = ImageDraw.Draw(icon)
draw.rounded_rectangle((30, 30, 482, 482), radius=85, fill="#151413", outline="#4b4030", width=11)
draw.polygon([(256, 76), (302, 208), (430, 256), (302, 304), (256, 436), (209, 304), (82, 256), (209, 208)], fill="#d0aa68")
draw.polygon([(256, 149), (284, 228), (361, 256), (284, 284), (256, 363), (228, 284), (151, 256), (228, 228)], fill="#292117")
draw.ellipse((236, 236, 276, 276), fill="#f1d7a1")
icons = root / "src-tauri" / "icons"
icons.mkdir(parents=True, exist_ok=True)
icon.save(icons / "icon.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
icon.resize((128, 128), Image.Resampling.LANCZOS).save(root / "src" / "assets" / "lumina.png")
