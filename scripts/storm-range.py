"""Draws src/components/storm/range.webp: the Teton Range as seen from the valley to the east of
it, for the Storm Center's mountains. The heights are the U.S. Geological Survey's, which are
public domain, by way of the Terrain Tiles set on AWS.

It holds no colors, which are the weather's to give (skyShader.js): red is how much light the
ground takes, green how high it is, blue how level, and alpha where there is any.

    python scripts/storm-range.py [folder to keep the downloads in]
"""
import concurrent.futures
import math
import os
import sys
import tempfile
import urllib.request

import numpy as np
from PIL import Image

KEEP = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), 'storm-range')
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'components', 'storm', 'range.webp')
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
ZOOM = 13
NORTH, WEST, SOUTH, EAST = 43.90, -110.98, 43.58, -110.60
PEAK = (43.7412, -110.8024)   # Grand Teton
EYE = (43.735, -110.655)
EYE_M = 2080

SPAN, RISE = 2.2, 0.2          # the picture's size in view heights: matched in skyShader.js
VIEW_PX = 1500                 # of the picture to a view height
FOCAL = 1.09                   # view heights to a unit of slope
LEAN = 0.485                   # how far across the peak stands
FINE = 2                       # drawn this much bigger, then brought down

COUNT = 2 ** ZOOM


def tile_at(lat, lon):
    r = math.radians(lat)
    return (lon + 180) / 360 * COUNT, (1 - math.asinh(math.tan(r)) / math.pi) / 2 * COUNT


def heights(x0, y0, x1, y1):
    os.makedirs(KEEP, exist_ok=True)

    def get(tile):
        path = os.path.join(KEEP, f'{tile[0]}_{tile[1]}.png')
        if not os.path.exists(path):
            with urllib.request.urlopen(f'{TILES}/{ZOOM}/{tile[0]}/{tile[1]}.png', timeout=20) as r, open(path, 'wb') as f:
                f.write(r.read())
        a = np.asarray(Image.open(path).convert('RGB')).astype(float)
        return tile, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    out = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for (x, y), a in pool.map(get, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            out[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a
    return out


def blurred(a, r):
    k = np.exp(-np.arange(-3 * r, 3 * r + 1) ** 2 / (2 * r * r))
    k /= k.sum()
    a = np.pad(a, 3 * r, 'edge')
    for axis in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), axis, a)
    return a


def sample(a, x, y):
    x0 = np.clip(x.astype(int), 0, a.shape[1] - 2)
    y0 = np.clip(y.astype(int), 0, a.shape[0] - 2)
    u, v = np.clip(x - x0, 0, 1), np.clip(y - y0, 0, 1)
    return (a[y0, x0] * (1 - u) + a[y0, x0 + 1] * u) * (1 - v) + (a[y0 + 1, x0] * (1 - u) + a[y0 + 1, x0 + 1] * u) * v


def main():
    x0, y0 = map(int, tile_at(NORTH, WEST))
    x1, y1 = map(int, tile_at(SOUTH, EAST))
    land = heights(x0, y0, x1, y1)
    metres = 40075016.7 * math.cos(math.radians(PEAK[0])) / COUNT / 256
    (gx, gy), (cx, cy) = [((x - x0) * 256, (y - y0) * 256) for x, y in (tile_at(*PEAK), tile_at(*EYE))]

    # Light from the left of the view, and less of it down in the hollows.
    dy, dx = np.gradient(land, metres)
    level = 1 / np.sqrt(1 + dx * dx + dy * dy)
    sun = np.array([.35, .75, .55]) / np.linalg.norm([.35, .75, .55])
    facing = np.clip(level * (-dx * sun[0] - dy * sun[1] + sun[2]), 0, 1)
    small = land[::4, ::4]
    open_ = np.clip(.5 + (small - blurred(small, 10)) / 420, 0, 1).repeat(4, 0).repeat(4, 1)
    light = np.clip(facing * .78 + open_ * .30 - .05, 0, 1)

    w, h = [round(v * VIEW_PX) * FINE for v in (SPAN, RISE)]
    f = FOCAL * VIEW_PX * FINE
    ahead = math.atan2(gy - cy, gx - cx)
    turn = np.arctan((np.arange(w) - w * LEAN) / f)
    steps = np.arange(4500, 24500, 9.) / metres
    rows = (np.arange(h)[::-1] + .5) / f
    out = np.zeros((h, w, 4), np.uint8)
    for c in range(w):
        x, y = cx + math.cos(ahead + turn[c]) * steps, cy + math.sin(ahead + turn[c]) * steps
        z = sample(land, x, y)
        # What shows in each row is the nearest ground to rise that far.
        k = np.searchsorted(np.maximum.accumulate((z - EYE_M) / (steps * metres * math.cos(turn[c]))), rows)
        seen = k < len(steps)
        # Above the crest, its own colors go on up, so the edge blends into nothing darker.
        k = np.minimum(k, k[seen].max() if seen.any() else 0)
        for n, v in enumerate((sample(light, x[k], y[k]), (z[k] - 1900) / 2300, sample(level, x[k], y[k]), seen)):
            out[:, c, n] = np.clip(v * 255., 0, 255)
    bands = [Image.fromarray(out[..., n]).resize((w // FINE, h // FINE), Image.LANCZOS) for n in range(4)]
    Image.merge('RGBA', bands).save(OUT, quality=80, method=6, exact=True)
    print(w // FINE, h // FINE, os.path.getsize(OUT), 'top row used:', Image.open(OUT).getchannel('A').getbbox())


main()
