"""Build assets/img/relief.webp, the terrain under the risk colours of the map.

Only needed again to change how the terrain looks:
    python utilities/build_relief.py FOLDER_WITH_TILES
Input: elevation tiles of zoom 8 named x_y.png, in Terrarium format, from the
open Terrain Tiles dataset (https://registry.opendata.aws/terrain-tiles/).
Needs numpy and Pillow. Prints the bounds that firadar-map.js has to use.
"""
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ZOOM = 8
OUTPUT = "assets/img/relief.webp"
SEA = [(0, (226, 236, 241)), (-200, (211, 226, 234)), (-1000, (196, 215, 226)),
       (-2500, (181, 204, 218)), (-5000, (168, 194, 210))]
LAND_GREECE = (255, 253, 248)
LAND_AROUND = (238, 235, 228)


def blur(a, radius):
    """Gaussian blur of a float array (Pillow blurs mode F only through numpy)."""
    r = int(radius * 3)
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * radius ** 2))
    k /= k.sum()
    p = np.pad(a, r, mode="edge")
    p = np.apply_along_axis(lambda m: np.convolve(m, k, "valid"), 0, p)
    return np.apply_along_axis(lambda m: np.convolve(m, k, "valid"), 1, p)


def shade(elevation, metres, exaggeration):
    """Light from the north-west mostly, softened with two more directions; 0..1."""
    dy, dx = np.gradient(elevation * exaggeration)
    dx, dy = dx / metres, dy / metres
    length = np.sqrt(dx ** 2 + dy ** 2 + 1)
    total = 0
    for azimuth, weight in ((315, .6), (270, .2), (360, .2)):
        a, h = math.radians(azimuth), math.radians(45)
        light = (math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h))
        total = total + weight * np.clip((-dx * light[0] + dy * light[1] + light[2]) / length, 0, 1)
    return total


def main(folder):
    tiles = {tuple(map(int, re.findall(r"\d+", p.stem))): p for p in Path(folder).glob("*.png")}
    xs, ys = sorted({x for x, _ in tiles}), sorted({y for _, y in tiles})
    assert len(tiles) == len(xs) * len(ys)
    w, h = len(xs) * 256, len(ys) * 256
    e = np.zeros((h, w))
    for (x, y), path in tiles.items():
        t = np.asarray(Image.open(path).convert("RGB"), dtype=float)
        e[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = \
            t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768

    n = 2 ** ZOOM
    lat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    lon = lambda x: x / n * 360 - 180

    def pixel(p):
        x = (p[0] + 180) / 360 * n
        y = (1 - math.asinh(math.tan(math.radians(p[1]))) / math.pi) / 2 * n
        return (x - xs[0]) * 256, (y - ys[0]) * 256

    mask = Image.new("L", (w, h))
    draw = ImageDraw.Draw(mask)
    for f in json.load(open("assets/data/areas.json", encoding="utf-8"))["features"]:
        for polygon in f["geometry"]["coordinates"]:
            draw.polygon([pixel(p) for p in polygon[0]], fill=255)
    greece = np.asarray(mask) > 0
    land = greece | (e > 0)

    rows = np.arange(h) / 256 + ys[0]
    metres = np.array([40075016 * math.cos(math.radians(lat(r))) / (n * 256) for r in rows])[:, None]
    relief = shade(blur(np.where(land, np.maximum(e, 0), 0), .8), metres, 2.6)
    floor = shade(blur(np.minimum(e, 0), 2.5), metres, 1.2)
    flat = math.sin(math.radians(45))

    stops = np.array([s[0] for s in SEA][::-1], dtype=float)
    out = np.stack([np.interp(blur(np.minimum(e, 0), 2), stops, [s[1][c] for s in SEA][::-1]) for c in range(3)], -1)
    out *= (1 + (floor - flat) * .22)[..., None]
    for where, colour, strength in ((land & ~greece, LAND_AROUND, .42), (greece, LAND_GREECE, .78)):
        tone = 1 + (relief - flat) * strength
        out[where] = (np.array(colour) * np.clip(tone, .45, 1.06)[..., None])[where]

    # Fade out at the edges, so that wide screens do not show a hard border
    fade = 440
    ramp = lambda size: np.clip(np.minimum(np.arange(size), np.arange(size)[::-1]) / fade, 0, 1)
    alpha = np.minimum(np.clip(ramp(h) * 1.6, 0, 1)[:, None], ramp(w)[None, :])
    alpha = alpha * alpha * (3 - 2 * alpha)
    rgba = np.dstack([np.clip(out, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(rgba).save(OUTPUT, quality=78, method=6)
    print(f"{w}x{h}, {Path(OUTPUT).stat().st_size // 1024} KB, bounds",
          [[round(lat(ys[-1] + 1), 5), round(lon(xs[0]), 5)], [round(lat(ys[0]), 5), round(lon(xs[-1] + 1), 5)]])


if __name__ == "__main__":
    main(sys.argv[1])
