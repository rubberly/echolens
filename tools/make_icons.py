"""Draws the EchoLens PNG app icons (same design as icons/icon.svg)."""
import math
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"


def icon(size, pad, name, rounded=True):
    S = size * 4  # draw big, then shrink for smooth edges
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([S * 0.03, S * 0.03, S * 0.97, S * 0.97], radius=S * 0.25, fill="#123a37")
    else:
        d.rectangle([0, 0, S, S], fill="#123a37")
    k = S / 64 * (1 - 2 * pad)
    o = S * pad

    def P(x, y):
        return (o + x * k, o + y * k)

    eye = [P(32 - 18 * math.cos(math.radians(t)), 34 - 12 * math.sin(math.radians(t))) for t in range(0, 181, 3)]
    eye += [P(32 + 18 * math.cos(math.radians(t)), 34 + 12 * math.sin(math.radians(t))) for t in range(0, 181, 3)]
    d.line(eye + [eye[0], eye[1]], fill="#3ecfb2", width=int(4 * k), joint="curve")
    bars = [((24, 34), (27, 34)), ((30, 30), (30, 38)), ((35, 27), (35, 41)), ((40, 31), (40, 37))]
    for a, b in bars:
        d.line([P(*a), P(*b)], fill="#eef2f5", width=int(3 * k))
        for x, y in (a, b):
            cx, cy = P(x, y)
            r = 1.5 * k
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill="#eef2f5")
    im.resize((size, size), Image.LANCZOS).save(OUT / name)


icon(192, 0.0, "icon-192.png")
icon(512, 0.0, "icon-512.png")
icon(512, 0.12, "icon-maskable-512.png", rounded=False)
print("icons written to", OUT)
