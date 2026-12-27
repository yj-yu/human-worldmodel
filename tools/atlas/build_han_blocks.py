"""Compile distant oriented building envelopes for the two Han River scenes.

Python 3.12, NumPy, Shapely 2.2, pmtiles 3.7 and mapbox-vector-tile 2.2.
See HAN_PARKS.md for attribution and precision. The viewer stays offline.
"""

from __future__ import annotations

import argparse
import functools
import gzip
import hashlib
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

import mapbox_vector_tile as mvt
import numpy as np
import shapely as sh
from pmtiles.reader import Reader
from pmtiles.tile import zxy_to_tileid

if __package__:
    from . import han_codec, han_raster
else:
    import han_codec
    import han_raster

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
OUT = ASSETS / "hwm_han_blocks.js"
RELEASE = "2026-12-16.0"
SOURCE = f"https://tiles.overturemaps.org/{RELEASE}/buildings.pmtiles"
SHA = "50d701874440e4f615d5fc19ab64d877ea8026e197ef4ded9d68e72350df6bbf"
PARKS = ("nodeul", "seonyudo")
EAST_ASIA = "doi:10.5281/zenodo.8174931"
CREDIT = (
    "© Overture Maps Foundation · © OpenStreetMap contributors · "
    "Qian Shi et al. (2023), doi:10.5281/zenodo.8174931 (CC BY 4.0), modified"
)
# Store metre offsets from a common origin. The viewer converts back to
# geographic coordinates and then to the tangent plane of the active island.
ORIGIN = (37.53, 126.93)
UNITS = (88400, 111000)
ZOOM = 14
EXTENT = 4096


def tile_coords(lat, lon):
    n = 2**ZOOM
    return (lon / 360 + 0.5) * n, (
        1 - math.asinh(math.tan(math.radians(lat))) / math.pi
    ) * 0.5 * n


def tiles(data):
    centres = [tile_coords(*data[key]["origin"]) for key in PARKS]

    def distance(x, y):
        return min(
            math.hypot(max(0, abs(x + 0.5 - u) - 0.5), max(0, abs(y + 0.5 - v) - 0.5))
            for u, v in centres
        )

    # A margin around 7.5 km includes the buffered representations from
    # neighbouring tiles when a long footprint straddles an edge.
    return sorted(
        (
            (x, y)
            for y in range(6341, 6353)
            for x in range(13962, 13976)
            if distance(x, y) * 1932 < 8030
        ),
        key=lambda p: zxy_to_tileid(ZOOM, *p),
    )


def download(cache, data):
    @functools.cache
    def fetch(at, n):
        headers = {
            "User-Agent": "human-worldmodel map builder (github.com/yj-yu/human-worldmodel)",
            "Range": f"bytes={at}-{at + n - 1}",
        }
        with urlopen(Request(SOURCE, headers=headers), timeout=120) as response:
            if response.status != 206 or not response.headers.get(
                "Content-Range", ""
            ).startswith(f"bytes {at}-{at + n - 1}/"):
                raise ValueError("Expected a range of the pinned PMTiles archive")
            raw = response.read(n + 1)
        if len(raw) != n:
            raise ValueError("Short PMTiles range")
        return raw

    reader = Reader(fetch)
    digest = hashlib.sha256()
    names = []
    for x, y in tiles(data):
        path = cache / f"{x}-{y}.mvt.gz"
        if not path.exists():
            raw = reader.get(ZOOM, x, y)
            if not raw:
                raise ValueError(f"Missing Overture tile {x},{y}")
            path.write_bytes(raw)
        digest.update(path.read_bytes())
        names.append((x, y, path))
    if digest.hexdigest() != SHA:
        raise ValueError("Unexpected Overture source bytes")
    return names


def footprints(files):
    # Use only above-ground polygon outlines and only the sources credited
    # here. Never export names, addresses, IDs or other tile properties.
    sources = {"OpenStreetMap", EAST_ASIA}
    raw = []
    records = []
    for x, y, path in files:
        doc = mvt.decode(
            gzip.decompress(path.read_bytes()), default_options={"y_coord_down": True}
        )
        layer = doc.get("building")
        if not layer:
            continue
        if layer["extent"] != EXTENT:
            raise ValueError("Unexpected vector extent")
        for v in layer["features"]:
            prop, geom = v["properties"], v["geometry"]
            src = prop.get("@geometry_source")
            if (
                src not in sources
                or prop.get("is_underground")
                or prop.get("min_height", 0) > 0
            ):
                continue
            if geom["type"] != "Polygon" or len(geom["coordinates"]) != 1:
                continue
            ring = geom["coordinates"][0]
            # The tile includes a narrow clipping buffer. Keep a single
            # copy per feature, preferring the larger representation.
            height = prop.get("height") or -prop.get("num_floors", 0) * 3
            raw.append([(x * EXTENT + i, y * EXTENT + j) for i, j in ring])
            records.append((v["id"], height, src == EAST_ASIA))
    feature = np.array([r[0] for r in records], np.uint64)
    height = np.rint([r[1] for r in records])
    east_asia = np.array([r[2] for r in records])
    # Invert the slippy map projection BEFORE measuring areas and angles.
    points = np.array([p for row in raw for p in row], np.float64)
    q = points / (EXTENT * 2**ZOOM)
    points[:, 0] = (q[:, 0] * 360 - 180 - ORIGIN[1]) * UNITS[0]
    points[:, 1] = (
        ORIGIN[0] - np.rad2deg(np.arctan(np.sinh(math.pi * (1 - 2 * q[:, 1]))))
    ) * UNITS[1]
    indices = np.repeat(np.arange(len(raw)), [len(r) for r in raw])
    polygons = sh.polygons(sh.linearrings(points, indices=indices))
    area = sh.area(polygons)
    order = np.lexsort((-area, feature))
    first = np.r_[True, feature[order][1:] != feature[order][:-1]]
    ii = order[first]
    ii = ii[(area[ii] > 38) & sh.is_valid(polygons[ii])]
    rects = sh.minimum_rotated_rectangle(polygons[ii])
    corners = sh.get_coordinates(rects).reshape(-1, 5, 2)
    xy = np.rint((corners[:, 0] + corners[:, 2]) / 2)
    ab = corners[:, 1] - corners[:, 0]
    bc = corners[:, 2] - corners[:, 1]
    w = np.linalg.norm(ab, axis=1)
    d = np.linalg.norm(bc, axis=1)
    angle = np.arctan2(ab[:, 1], ab[:, 0]) + np.where(w < d, np.pi * 0.5, 0)
    width = np.maximum(w, d)
    depth = np.minimum(w, d)
    # Reduce complex outlines towards their true area. Avoid representing
    # thin/pier-like traces, giant complexes or courtyards as solid slabs.
    fit = area[ii] / (w * d)
    shrink = np.sqrt(np.clip(fit, 0.5, 1)) * 0.974
    result = np.column_stack(
        (
            xy,
            np.rint(width * shrink),
            np.rint(depth * shrink),
            np.rint(angle * 128 / np.pi) % 128,
            height[ii],
            east_asia[ii],
            area[ii],
        )
    )
    return result[
        (fit > 0.52)
        & (depth >= 3.8)
        & (width <= 255)
        & (depth <= 127)
        & (np.abs(height[ii]) <= 255)
    ]


def obstacles(g):
    district = g["district"]

    def polygon(coords):
        return sh.Polygon(np.array(coords).reshape(-1, 2))

    avoid = [
        polygon(coords)
        for _, _, *coords in g["city"] + district["skyline"] + district["grounds"]
    ]
    # Moving a park or a building from the simplified backdrop to
    # the walkable scene must not open a gap in the exclusion mask.
    for way in (64989671, 278144934, 285364014, 285364015, 285364016,
                1037319493, 299177417):
        if str(way) in g["ways"]:
            avoid.append(polygon(np.array(g["ways"][str(way)]) * 0.1))
    for _, width, *coords in g["roads"] + district["paths"]:
        avoid.append(
            sh.buffer(
                sh.LineString(np.array(coords).reshape(-1, 2)),
                abs(width) * 0.46,
                quad_segs=2,
            )
        )
    for _, *coords in g["rails"]:
        avoid.append(
            sh.buffer(sh.LineString(np.array(coords).reshape(-1, 2)), 2.6, quad_segs=2)
        )
    return sh.STRtree(avoid)


def active(g, rows):
    # Evaluate the post-quantization rectangles against the parent database
    # in the SAME local coordinate system as the renderer and the route.
    lat, lon = g["origin"]
    east, south = g["units"]
    x = (rows[:, 0] / UNITS[0] + ORIGIN[1] - lon) * east
    z = (rows[:, 1] / UNITS[1] + lat - ORIGIN[0]) * south
    r = np.hypot(x, z)
    # Prefer larger or taller outlines with growing distance from the park.
    # Sampling independently for the two frames also avoids rendering one
    # neighbourhood more densely just because it is close to the other park.
    far = np.maximum(0, r - 1950)
    threshold = 38 + far * 0.036 + far**2 * 0.000016
    used = (r < 7550) & ((rows[:, 7] > threshold) | (np.abs(rows[:, 5]) > r * 0.007))
    k = np.where(used)[0]
    origin = np.column_stack((x[k], z[k]))
    a = rows[k, 4] * np.pi / 128
    axis = np.column_stack((np.cos(a), np.sin(a)))
    u = axis * rows[k, 2, None] * 0.5
    v = axis[:, ::-1] * [-1, 1] * rows[k, 3, None] * 0.5
    buildings = sh.polygons(
        np.stack(
            (origin - u - v, origin + u - v, origin + u + v, origin - u + v), axis=1
        )
    )
    land = sh.union_all(
        [sh.Polygon(np.array(ring).reshape(-1, 2) * 0.1) for ring in g["banks"]]
        + [sh.Polygon(np.array(ring).reshape(-1, 2)) for ring in g["far"]]
    )
    sh.prepare(land)
    # Keep water, mapped park polygons and existing buildings clear.
    rejected = obstacles(g).query(buildings, predicate="intersects")[0]
    used[k] = sh.covers(land, buildings)
    used[k[rejected]] = False
    return used


def pack(data, rows):
    n, s = [active(data[k], rows) for k in PARKS]
    mask = n | s
    x, z, w, d, a, h, src = rows[mask, :7].astype(np.int32).T
    assert np.all(np.abs(x) < 16384) and np.all(np.abs(z) < 16384)
    assert np.all((w >= d) & (w <= 255) & (d > 0) & (d < 128))
    # Order by location, independent of source IDs and tile order.
    packed = np.empty((len(x), 8), np.uint8)
    tx = x + 16384 + n[mask] * 32768
    tz = z + 16384 + s[mask] * 32768
    packed[:, 0] = tx & 255
    packed[:, 1] = tx >> 8
    packed[:, 2] = tz & 255
    packed[:, 3] = tz >> 8
    packed[:, 4] = w
    packed[:, 5] = d + (h < 0) * 128
    packed[:, 6] = a + src * 128
    packed[:, 7] = np.abs(h)
    order = np.lexsort((a, d, w, x, z))
    for key, keep in zip(PARKS, (n, s), strict=True):
        print(
            key,
            int(keep.sum()),
            "buildings",
            int(rows[keep, 6].sum()),
            "East Asia",
            int((rows[keep, 5] > 0).sum()),
            "heights",
            int((rows[keep, 5] < 0).sum()),
            "floor counts",
        )
    print("unique", len(packed), "shared", int((n & s).sum()))
    return packed[order].tobytes()


def build(cache):
    source = (ASSETS / "hwm_han_data.js").read_text(encoding="utf-8")
    data = json.loads(source.split("HanData = ", 1)[1].strip().removesuffix(";"))
    data = han_codec.unpack(data)
    files = download(cache, data)
    blob = pack(data, footprints(files))
    payload = {
        "origin": ORIGIN,
        "units": UNITS,
        "credit": CREDIT,
        "licence": "ODbL 1.0",
        "release": RELEASE,
        "format": "rect8",
        "encoding": "rans12",
        "count": len(blob) // 8,
        "stream": han_raster.encode(blob, 8),
    }
    return (
        f"// {CREDIT}. Derivative database under ODbL 1.0.\n"
        "// docs.overturemaps.org/attribution · www.openstreetmap.org/copyright\n"
        "// See tools/atlas/HAN_PARKS.md and build_han_blocks.py for format and licence.\n"
        "globalThis.HWMStudio.HanBlocks = "
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    result = build(args.cache)
    if args.check:
        if OUT.read_text(encoding="utf-8") != result:
            raise SystemExit("Rebuild Han River blocks")
    else:
        OUT.write_text(result, encoding="utf-8")
    print("SHA-256", hashlib.sha256(result.encode()).hexdigest())
