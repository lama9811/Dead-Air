"""Render the Dead Air PWA icons (a phosphor-green signal trace on black) with Pillow.
Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw

BG = (3, 10, 5)
FG = (51, 255, 102)
# Same trace as public/favicon.svg, in a 32x32 box.
TRACE = [(4, 16), (8, 16), (11, 8), (15, 24), (19, 12), (22, 16), (28, 16)]


def icon(size, pad=0.0, path=None):
    s = size * 4  # supersample for smooth lines
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    inner = s * (1 - 2 * pad)
    off = s * pad
    pts = [(off + x / 32 * inner, off + y / 32 * inner) for x, y in TRACE]
    w = max(2, round(inner / 32 * 2.5))
    d.line(pts, fill=FG, width=w, joint="curve")
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=FG)
    img.resize((size, size), Image.LANCZOS).save(path)


icon(192, path="public/icon-192.png")
icon(512, path="public/icon-512.png")
icon(512, pad=0.12, path="public/icon-512-maskable.png")
icon(180, pad=0.06, path="public/apple-touch-icon.png")
