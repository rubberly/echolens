"""Draws the Sightline PNG app icons (same design as icons/icon.svg): caption brackets on caption yellow."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
YELLOW, INK = "#f5c518", "#141311"


def icon(size, pad, name, rounded=True):
    S = size * 4  # draw big, then shrink for smooth edges
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 14 / 64, fill=YELLOW)
    else:
        d.rectangle([0, 0, S, S], fill=YELLOW)
    k = S / 64 * (1 - 2 * pad)
    o = S * pad
    w = int(5 * k)

    def P(x, y):
        return (o + x * k, o + y * k)

    # brackets  [  ]
    d.line([P(21, 17), P(15, 17), P(15, 47), P(21, 47)], fill=INK, width=w, joint="curve")
    d.line([P(43, 17), P(49, 17), P(49, 47), P(43, 47)], fill=INK, width=w, joint="curve")
    # two caption lines with round ends
    for (x1, y), x2 in (((24, 28), 40), ((24, 37), 34)):
        d.line([P(x1, y), P(x2, y)], fill=INK, width=w)
        for x in (x1, x2):
            cx, cy = P(x, y)
            r = w / 2
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=INK)
    im.resize((size, size), Image.LANCZOS).save(OUT / name)


icon(192, 0.0, "icon-192.png")
icon(512, 0.0, "icon-512.png")
icon(512, 0.14, "icon-maskable-512.png", rounded=False)
print("icons written to", OUT)
