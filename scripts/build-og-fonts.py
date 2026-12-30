# /// script
# dependencies = ["fonttools", "brotli"]
# ///
"""Unpacks the site's WOFF2 fonts for the share cards, whose renderer cannot read WOFF2.

Run after updating a @fontsource package: uv run scripts/build-og-fonts.py
The files end in .bin because the Workers bundler imports that as an ArrayBuffer.
"""

from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = [
    ("barlow-condensed", "latin", 700),
    ("barlow-condensed", "latin-ext", 700),
    ("dm-sans", "latin", 500),
    ("dm-sans", "latin-ext", 500),
    ("jetbrains-mono", "latin", 500),
]

for family, subset, weight in FONTS:
    name = f"{family}-{subset}-{weight}"
    font = TTFont(ROOT / f"node_modules/@fontsource/{family}/files/{name}-normal.woff2")
    font.flavor = None
    font.save(ROOT / f"src/assets/fonts/{name}.bin")
    print(name)
