"""Fit distant bridge centrelines to the same OSM snapshot as the local parks.

No network traffic at runtime. See HAN_PARKS.md for source coverage, licences
and assumptions concerning the visual superstructures.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from itertools import pairwise
from pathlib import Path
from statistics import median

import shapely as sh
from shapely.geometry import LineString, MultiLineString, Point, Polygon

if __package__:
    from . import build_han_parks as parks
else:
    import build_han_parks as parks

ASSET = parks.ASSET.with_name("hwm_han_spans.js")
SPANS = f'''[out:json][timeout:90][date:"{parks.STAMP}"];
(
 way(37.487,126.823,37.592,127.042)["man_made"="bridge"]["name"~"^(가양|월드컵|성산|양화|당산|서강|마포|원효|한강|동작|반포|잠수|한남|동호)(대교|철교|교)$"];
 way(37.487,126.823,37.592,127.042)["bridge"]["name"~"^(가양|월드컵|성산|양화|당산|서강|마포|원효|한강|동작|반포|잠수|한남|동호)(대교|철교|교)$"];
);
out geom;'''
CUP = f'''[out:json][timeout:90][date:"{parks.STAMP}"];
(
 way(37.536,126.857,37.578,126.91)["man_made"="bridge"];
 way(37.536,126.857,37.578,126.91)["highway"]["bridge"]["name"~"월드컵"];
 relation(37.536,126.857,37.578,126.91)["name"~"월드컵대교"];
);
out geom;'''

# Existing local bridges with footways and traffic keep their own geometry.
# Include the full crossings for the other island's view of the river.
IDS = {
    "gayang": 972539089,
    "worldcup": 19843816,
    "seongsan": 972539091,
    "yanghwa": 872068120,
    "dangsan": 1025707744,
    "seogang": 875036744,
    "mapo": 872068121,
    "wonhyo": 875036745,
    "rail": 11970744,
    "hangang": 11970731,
    "banpo": 1085504592,
    "jamsu": 1091571021,
    "hannam": 870733633,
    "dongho": 972539092,
}
LAT, LON = parks.CENTRES["nodeul"]
EAST, SOUTH = parks.metres(LAT)


def line(w: dict) -> LineString:
    return LineString(
        ((p["lon"] - LON) * EAST, (LAT - p["lat"]) * SOUTH) for p in w["geometry"]
    )


def centre(poly: Polygon) -> tuple[LineString, float]:
    """Sample the deck across its local short axis, south to north.

    A single corner-to-corner axis cuts across the river on curved approaches.
    Trim the section at junctions and use the widest continuous surface on
    each slice. Median smoothing suppresses short flares at ramp entrances.
    """
    if not poly.is_valid or poly.area < 2000:
        raise ValueError("Invalid bridge surface")
    corners = list(poly.minimum_rotated_rectangle.exterior.coords)
    a, b = max(pairwise(corners), key=lambda ends: math.dist(*ends))
    if a[1] < b[1]:
        a, b = b, a
    length = math.dist(a, b)
    c, s = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    x, z = poly.minimum_rotated_rectangle.centroid.coords[0]

    def point(u, v):
        return x + c * u - s * v, z + s * u + c * v

    samples = []
    count = math.ceil(length / 21)
    for k in range(count + 1):
        u = (length - 14) * (k / count - 0.5)
        chord = LineString([point(u, -250), point(u, 250)])
        parts = [p for p in sh.get_parts(poly.intersection(chord)) if p.length > 2]
        if parts:
            section = max(parts, key=lambda part: part.length)
            samples.append((u, chord.project(section.centroid) - 250, section.length))
    if len(samples) < count * 0.9:
        raise ValueError("Discontinuous deck")
    width = median(t[2] for t in samples)
    points = []
    for i, (u, v, _) in enumerate(samples):
        if 0 < i < len(samples) - 1:
            v = median(row[1] for row in samples[i - 1 : i + 2])
        points.append(point(u, v))
    return LineString(points).simplify(0.63), width


def extend(path: LineString, n: float) -> LineString:
    """Continue across a clipped abutment on the same bearing."""
    p = list(path.coords)
    a, b = p[-2:]
    k = n / math.dist(a, b)
    return LineString([*p, (b[0] + k * (b[0] - a[0]), b[1] + k * (b[1] - a[1]))])


def build(cache: Path):
    decks = parks.cached_query(cache / "han-spans.json", SPANS)
    world = parks.cached_query(cache / "worldcup-seoul.json", CUP)
    local = parks.raw("nodeul", cache)
    surfaces = {
        w["id"]: Polygon(line(w))
        for w in decks["elements"]
        if w["type"] == "way" and w["id"] in IDS.values()
    }
    relations = {
        w["id"]: w["members"]
        for doc in [world, local]
        for w in doc["elements"]
        if w["type"] == "relation"
    }

    def outer(i):
        return [line(m) for m in relations[i] if m["role"] == "outer"]

    water = Polygon(sh.line_merge(MultiLineString(outer(152336)))).buffer(0)
    surfaces[IDS["worldcup"]] = Polygon(
        sh.line_merge(MultiLineString(outer(IDS["worldcup"])))
    )
    # Separated carriageways on either side of the island, and four
    # neighbouring railway decks. Fit the outer envelope in the far view.
    for key in ("rail", "hangang"):
        i = IDS[key]
        surfaces[i] = MultiLineString(outer(i)).convex_hull
    result = {}
    for name, i in IDS.items():
        path, width = centre(surfaces[i])
        if name == "worldcup":
            # The mapped multipolygon stops at the water. Follow the last
            # tangent until the prospective end pier sits beyond the bank.
            path = extend(path, 88)
        ends = [Point(path.coords[j]) for j in (0, -1)]
        if any(water.contains(p) for p in ends):
            raise ValueError(f"{name} ends in the river")
        crossings = [
            seg for seg in sh.get_parts(path.intersection(water)) if seg.length > 1
        ]
        if not crossings:
            raise ValueError(f"{name} misses the river")
        edges = sorted(
            path.project(Point(seg.coords[j])) for seg in crossings for j in (0, -1)
        )
        result[name] = {
            "id": i,
            "width": round(width, 1),
            "channel": [round(edges[0], 1), round(edges[-1], 1)],
            "axis": parks.flat(path),
        }
        print(
            name, round(path.length, 1), result[name]["width"], result[name]["channel"]
        )
    # Bamseom straddles the edge of the near scene. Both views should
    # use the same contours, including the narrow channel between islets.
    bamseom = {
        m["ref"]: parks.flat(line(m).simplify(1.14))
        for m in relations[152336]
        if m["role"] == "inner" and m["ref"] in (270302160, 270302161)
    }
    if len(bamseom) != 2:
        raise ValueError("Incomplete Bamseom outline")
    return {
        "bamseom": bamseom,
        "stamp": parks.STAMP,
        "origin": [LAT, LON],
        "units": [EAST, SOUTH],
        "bridges": result,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    data = build(args.cache)
    header = parks.NOTE.replace("build_han_parks", "build_han_spans").replace(
        "HanData", "HanSpans"
    )
    source = header + json.dumps(data, sort_keys=True, separators=(",", ":")) + ";\n"
    print("SHA-256", hashlib.sha256(source.encode()).hexdigest())
    if args.check:
        if source != ASSET.read_text():
            raise SystemExit("Stale bridge centrelines")
    else:
        ASSET.write_text(source)


if __name__ == "__main__":
    main()
