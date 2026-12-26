"""Reproduce both offline park extracts from OpenStreetMap via Overpass.

The saved arrays form a separate derivative database under ODbL 1.0.
See HAN_PARKS.md for coordinate units, attribution, filters and limitations.
The raw responses stay in a caller-chosen cache outside the source tree.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import shapely as sh
from shapely.geometry import LineString, MultiLineString, Polygon, box

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_han_data.js"
)
STAMP = "2026-12-26T14:27:55Z"
CENTRES = {"nodeul": (37.5166, 126.9594), "seonyudo": (37.5433, 126.9006)}
ISLAND = {"nodeul": 270343281, "seonyudo": 270316591}
# Objects referenced individually in the walkable streets, gardens and bridges.
DETAIL = {
    "nodeul": [
        65370689,
        65370728,
        65370729,
        65370731,
        65370732,
        418241996,
        470195226,
        470195227,
        813097034,
        813097036,
        813097037,
        816969706,
        816969707,
        946008036,
        946008042,
        *range(989393020, 989393023),
        *range(989393024, 989393031),
        *range(989393033, 989393046),
        989393047,
        1185468007,
        1185468008,
        1185468009,
        *range(1279933073, 1279933080),
        1370236427,
        1370236428,
        64989671,
    ],
    "seonyudo": [
        38611959,
        73552127,
        270320109,
        270320112,
        270320113,
        270320115,
        270322121,
        *range(304310853, 304310857),
        *range(304321884, 304321895),
        *range(304321896, 304321899),
        338579979,
        338579984,
        338588818,
        468231891,
        539448098,
        657857576,
        657857607,
        872068120,
        *range(892361574, 892361590),
        892591669,
        931397913,
        931397914,
        909082910,
        592121351,
        270338443,
        801833215,
        983164900,
        984848058,
    ],
}
NOTE = """// © OpenStreetMap contributors. Derivative database under ODbL 1.0.
// https://www.openstreetmap.org/copyright · https://opendatacommons.org/licenses/odbl/1-0/
// Generated with tools/atlas/build_han_parks.py. See tools/atlas/HAN_PARKS.md.
globalThis.HWMStudio.HanData = """


def query(key: str) -> str:
    lat, lon = CENTRES[key]
    near = (
        f"{lat - 0.0055:.5f},{lon - 0.0088:.5f},{lat + 0.0055:.5f},{lon + 0.0088:.5f}"
    )
    far = f"{lat - 0.0158:.5f},{lon - 0.0248:.5f},{lat + 0.0158:.5f},{lon + 0.0248:.5f}"
    return f'''[out:json][timeout:100][date:"{STAMP}"];
 (
 nwr({near})[~"^(name|natural|landuse|amenity|place|tourism|leisure|man_made|highway|building|barrier|building:part|footway|waterway|railway|historic|power|sport)$"~"."];
 way({far})[~"^(waterway|water|bridge|railway|building:levels|height)$"~"."];
 way({far})["natural"~"water|wood|coastline|beach|wetland"];
 way({far})["highway"~"primary|trunk|motorway|secondary"];
 way({far})["building"]["name"];
 way({far})["place"~"island|islet"];
 );
 out geom;'''


def raw(key: str, cache: Path) -> dict:
    path = cache / f"{key}.json"
    if not path.exists():
        params = urlencode({"data": query(key)})
        req = Request(
            "https://overpass-api.de/api/interpreter?" + params,
            headers={
                "User-Agent": "human-worldmodel local parks (https://github.com/yj-yu/human-worldmodel)"
            },
        )
        with urlopen(req, timeout=165) as response:
            payload = response.read()
    else:
        payload = path.read_bytes()
    doc = json.loads(payload)
    if "remark" in doc or not doc.get("elements"):
        raise ValueError(doc.get("remark", "Missing OSM objects"))
    # Historical Overpass responses can report the server's latest
    # replication date. Check provenance from the companion query.
    companion = path.with_suffix(".ql")
    if (
        doc["osm3s"]["timestamp_osm_base"] != STAMP
        and path.exists()
        and (not companion.is_file() or companion.read_text() != query(key))
    ):
        raise ValueError("Use a clean cache for the pinned request")
    if not path.exists():
        path.with_suffix(".ql").write_text(query(key))
        path.write_bytes(payload)
    return doc


def metres(lat: float) -> list[float]:
    # WGS84 tangent plane, longitude east, latitude *south* in WebGL x,z.
    phi = math.radians(lat)
    e2 = 6.6943799901413165e-3
    den = 1 - e2 * math.sin(phi) ** 2
    base = math.pi / 180 * 6378137
    return [
        round(base * math.cos(phi) / math.sqrt(den), 8),
        round(base * (1 - e2) / den**1.5, 8),
    ]


def flat(geometry, *, scale=10) -> list[int]:
    coords = geometry.coords
    out = []
    for x, y in coords:
        p = [round(x * scale), round(y * scale)]
        if not out or out[-2:] != p:
            out.extend(p)
    return out


def height(tags):
    for key, factor in [("height", 1), ("building:levels", 3)]:
        try:
            n = float(tags.get(key, "").rstrip(" m")) * factor
        except ValueError:
            continue
        if 1 <= n < 500:
            return round(n) if key == "height" else -round(n)
    return 0


def extract(key: str, doc: dict) -> dict:
    lat, lon = CENTRES[key]
    east, south = metres(lat)

    def line(w):
        return LineString(
            [((p["lon"] - lon) * east, (lat - p["lat"]) * south) for p in w["geometry"]]
        )

    ways = {w["id"]: w for w in doc["elements"] if w["type"] == "way"}
    relations = {w["id"]: w for w in doc["elements"] if w["type"] == "relation"}
    island = ISLAND[key]
    shapes = {i: flat(line(ways[i])) for i in sorted({*DETAIL[key], island})}
    if key == "nodeul":
        for group in [11970731, 11970744]:
            for m in relations[group]["members"]:
                if m["role"] == "outer":
                    shapes[m["ref"]] = flat(line(m))
    focus = Polygon(line(ways[island]))
    if not focus.is_valid:
        raise ValueError("Invalid island boundary")
    river = relations[152336]["members"]
    outer = sh.line_merge(
        MultiLineString([line(m) for m in river if m["role"] == "outer"])
    )
    if not outer.is_ring and not outer.is_closed:
        raise ValueError("Open river shoreline")
    water = Polygon(outer).buffer(0)
    frame = box(-2200, -1730, 2200, 1730)
    land = frame.difference(water)
    banks = [flat(g.exterior) for g in sh.get_parts(land) if g.area > 100]
    islands = [
        flat(line(m))
        for m in river
        if m["role"] == "inner"
        and m["ref"] != island
        and line(m).is_closed
        and line(m).intersects(frame)
    ]
    # Coarse context includes only mapped footprints and motor routes.
    # Names, addresses, business details and OSM accounts are not embedded.
    city = []
    roads = []
    for i, w in sorted(ways.items()):
        if i in shapes:
            continue
        t = w.get("tags", {})
        kind = t.get("highway")
        if "building" in t and t["building"] not in {
            "no",
            "construction",
            "roof",
            "ruins",
        }:
            g = line(w)
            if not g.is_ring or not frame.covers(g):
                continue
            poly = Polygon(g)
            if poly.area < 95 or not land.covers(poly.centroid):
                continue
            # City blocks and towers retain their locations, footprint
            # angles, outlines and explicit height where mapped.
            poly = poly.simplify(1.5)
            ring = flat(poly.exterior, scale=1)
            if (
                len(ring) < 8
                or not Polygon(list(zip(ring[::2], ring[1::2], strict=True))).is_valid
            ):
                continue
            city.append([i, height(t), *ring[:-2]])
        elif (
            kind in {"primary", "trunk", "secondary", "motorway", "trunk_link"}
            and "tunnel" not in t
        ):
            g = line(w).intersection(frame)
            for part in sh.get_parts(g):
                if part.length < 8 or part.distance(focus) < 13:
                    continue
                points = flat(part.simplify(1.4), scale=1)
                if len(points) < 4:
                    continue
                width = {
                    "trunk": 14,
                    "trunk_link": 6,
                    "primary": 12,
                    "motorway": 14,
                    "secondary": 9,
                }[kind]
                roads.append(
                    [i, width if t.get("bridge") != "yes" else -width, *points]
                )
    return {
        "origin": [lat, lon],
        "units": [east, south],
        "island": island,
        "ways": shapes,
        "banks": banks,
        "islets": islands,
        "city": city,
        "roads": roads,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    payload = {"stamp": STAMP}
    for key in CENTRES:
        section = extract(key, raw(key, args.cache))
        payload[key] = section
        print(
            key,
            len(section["ways"]),
            "local ways,",
            len(section["city"]),
            "buildings,",
            len(section["roads"]),
            "road lines",
        )
    source = NOTE + json.dumps(payload, separators=(",", ":"), sort_keys=True) + ";\n"
    print("SHA-256", hashlib.sha256(source.encode()).hexdigest())
    if args.check:
        if source != ASSET.read_text():
            raise SystemExit("Stale park extract")
    else:
        ASSET.write_text(source)


if __name__ == "__main__":
    main()
