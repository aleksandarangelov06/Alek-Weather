"""Builds src/components/storm/placeData.js: where the Storm Center shows a coast, mountains
or a city (read by src/utils/stormPlace.js). Everything it uses is public domain.

    python scripts/storm-places.py <folder>     needs numpy, scipy and Pillow

The folder holds, from github.com/nvkelso/natural-earth-vector (geojson/):
    ne_10m_land.json  ne_10m_lakes.json  ne_10m_populated_places_simple.json
and NOAA's ETOPO1 every 3 minutes of arc, as any number of topo_*.nc:
    https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.nc?altitude[(-60):3:(78)][(-180):3:(179.95)]
"""
import base64
import glob
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.io import netcdf_file

HERE = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'components', 'storm', 'placeData.js')
TOP, BOTTOM, STEP = 78.0, -60.0, 0.05       # worked out at 0.05 degrees, kept at 0.1
ROWS, COLS = round((TOP - BOTTOM) / STEP), round(360 / STEP)
KM = 111.2 * STEP
OPEN_KM, BAY_KM = 9, 3.5                    # how near the open sea, or a bay, is the coast
RELIEF_M = 780                              # from the valley to the tops within 25 km
GREAT_LAKES = {'Superior', 'Michigan', 'Huron', 'Erie', 'Ontario', 'Victoria', 'Tanganyika', 'Baikal', 'Malawi', 'Winnipeg', 'Ladoga', 'Onega'}
# Metro population, and how far from the middle still looks like the city.
CITY_KM = [(5e6, 16), (2e6, 10), (1e6, 9), (7.5e5, 7)]
SEASIDE_CITY = 1.5e6                        # by the water, smaller ones are known for the beach


def burn(image, name, value, keep=lambda p: True):
    draw = ImageDraw.Draw(image)
    points = lambda ring: [((x + 180) / STEP - 0.5, (TOP - y) / STEP - 0.5) for x, y, *_ in ring]
    for feature in json.load(open(os.path.join(HERE, name), encoding='utf8'))['features']:
        if not keep(feature['properties']):
            continue
        shape = feature['geometry']
        for poly in [shape['coordinates']] if shape['type'] == 'Polygon' else shape['coordinates']:
            draw.polygon(points(poly[0]), fill=value)
            for hole in poly[1:]:
                draw.polygon(points(hole), fill=1 - value)


image = Image.new('L', (COLS, ROWS), 0)
burn(image, 'ne_10m_land.json', 1)
burn(image, 'ne_10m_lakes.json', 0, lambda p: (p.get('name') or '').removeprefix('Lake ') in GREAT_LAKES)
water = ~np.array(image, bool)
label, _ = nd.label(water)
water &= np.bincount(label.ravel())[label] > 150
open_sea = nd.binary_opening(water)

topo = np.zeros((ROWS, COLS), np.float32)
for path in glob.glob(os.path.join(HERE, 'topo_*.nc')):
    data = netcdf_file(path, mmap=False).variables
    rows = np.round((TOP - data['latitude'][:]) / STEP).astype(int)
    ok = (rows >= 0) & (rows < ROWS)
    topo[rows[ok]] = np.maximum(0, data['altitude'][:][ok][:, :COLS])

# In bands, since a degree of longitude narrows toward the poles.
coast = np.zeros((ROWS, COLS), bool)
relief = np.zeros((ROWS, COLS), np.float32)
for a in range(0, ROWS, 40):
    b = min(ROWS, a + 40)
    squeeze = max(0.15, np.cos(np.radians(TOP - (a + b) / 2 * STEP)))
    a0, b0 = max(0, a - 12), min(ROWS, b + 12)
    wrap = int(60 / KM / squeeze) + 2
    pad = lambda g: np.concatenate([g[a0:b0, -wrap:], g[a0:b0], g[a0:b0, :wrap]], 1)
    cut = lambda g: g[a - a0:b - a0, wrap:-wrap]

    def disc(km):
        y, x = int(km / KM), int(km / KM / squeeze)
        v, u = np.ogrid[-y:y + 1, -x:x + 1]
        return (v * KM) ** 2 + (u * KM * squeeze) ** 2 <= km * km

    away = lambda g: cut(nd.distance_transform_edt(~pad(g), sampling=(KM, KM * squeeze)))
    coast[a:b] = (away(open_sea) <= OPEN_KM) | (away(water) <= BAY_KM)
    high = pad(topo)
    relief[a:b] = cut(nd.maximum_filter(high, footprint=disc(25)) - nd.minimum_filter(high, footprint=disc(11)))

pairs = lambda g: g.reshape(ROWS // 2, 2, COLS // 2, 2)
dry = pairs(~water).any((1, 3))
coast = pairs(coast).any((1, 3))
peaks = nd.median_filter(pairs(relief).mean((1, 3)), 3) >= RELIEF_M
cells = coast + 2 * peaks
# Nobody asks about the open water, so it carries on whatever came before and costs nothing.
wet = ~dry & ~nd.binary_dilation(dry)


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return out


packed = bytearray()
for row, skip in zip(cells, wet):
    runs = []
    for value, over in zip(row.tolist(), skip.tolist()):
        if runs and (over or runs[-1][0] == value):
            runs[-1][1] += 1
        else:
            runs.append([value, 1])
    packed += varint(len(runs))
    for value, length in runs:
        packed += varint(length << 2 | value)

cities = []
for feature in json.load(open(os.path.join(HERE, 'ne_10m_populated_places_simple.json'), encoding='utf8'))['features']:
    p = feature['properties']
    km = next((km for size, km in CITY_KM if p['pop_max'] >= size), 0)
    lon, lat = feature['geometry']['coordinates'][:2]
    row, col = int((TOP - lat) / STEP / 2), int((lon + 180) / STEP / 2) % (COLS // 2)
    seaside = 0 <= row < ROWS // 2 and coast[row, col]
    if km and (not seaside or p['pop_max'] >= SEASIDE_CITY):
        cities.append((round((lat + 90) * 100), round((lon + 180) * 100), km))
cities.sort()
city_bytes = np.array([(a >> 8, a & 255, b >> 8, b & 255, km) for a, b, km in cities], np.uint8).tobytes()

with open(OUT, 'w', encoding='utf8', newline='\n') as f:
    f.write('// Built by scripts/storm-places.py from Natural Earth and NOAA ETOPO1, both public domain.\n')
    f.write(f"export const CELLS = '{base64.b64encode(packed).decode()}'\n")
    f.write(f"export const CITIES = '{base64.b64encode(city_bytes).decode()}'\n")
print(f'{len(packed)} bytes of cells, {len(cities)} cities')
