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

if __package__:
    from . import han_codec
else:
    import han_codec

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
        # The two southern approaches and mapped crossings to Noryangjin.
        531884543,
        537813369,
        537813370,
        538351845,
        630100248,
        946008034,
        946008045,
        1370166334,
        1370166335,
        1370186391,
        1370196397,
        # Nodeulnaru Park, the pitch, Noryangjin buildings and pavilion.
        278144934,
        285364014,
        285364015,
        285364016,
        1037319493,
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
        # Yanghwa's park boundary, boatyard and connected pedestrian paths.
        299177417,
        828792406,
        64973839,
        338588820,
        657857580,
        592121335,
        592121336,
        *range(592121341, 592121349),
        *range(592121352, 592121356),
    ],
}
NOTE = """// © OpenStreetMap contributors. Derivative database under ODbL 1.0.
// www.openstreetmap.org/copyright · opendatacommons.org/licenses/odbl/1-0/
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


def district_query(key: str) -> str:
    """Footways and sports grounds on either bank, plus tall silhouettes."""
    lat, lon = CENTRES[key]
    frame = (
        f"{lat - 0.0158:.5f},{lon - 0.0248:.5f},{lat + 0.0158:.5f},{lon + 0.0248:.5f}"
    )
    # Reuse the Yeouido skyline in both views. Discard feature names,
    # addresses and all other nongeometric tags before publication.
    skyline = "37.48500,126.85900,37.58000,127.01300"
    horizon = (
        f'way({skyline})["building"]["height"~"^[1-9][0-9][0-9]"];'
        f'way({skyline})["building"]["building:levels"~"^[3-9][0-9]"];'
        f'way({skyline})["building:part"]["height"~"^[1-9][0-9][0-9]"];'
        if key == "nodeul"
        else ""
    )
    return f'''[out:json][timeout:95][date:"{STAMP}"];
 (
 way({frame})["leisure"~"^(park|garden|pitch|playground|sports_centre|stadium|track|marina|swimming_pool)$"];
 way({frame})["landuse"~"^(grass|forest|meadow|recreation_ground|railway)$"];
 way({frame})["natural"~"^(scrub|grassland|sand|tree_row)$"];
 way({frame})["highway"~"^(footway|pedestrian|cycleway|steps|path|track)$"];
 way({frame})["man_made"~"^(pier|breakwater|quay|bridge|groyne)$"];
 way({frame})["railway"~"^(station|platform)$"];
 way({frame})["building"]["railway"];
 {horizon}
 );
 out geom;'''


def block_query(key: str) -> str:
    """Local street grid and smaller buildings traditionally omitted in panoramas."""
    lat, lon = CENTRES[key]
    frame = (
        f"{lat - 0.0158:.5f},{lon - 0.0248:.5f},{lat + 0.0158:.5f},{lon + 0.0248:.5f}"
    )
    return f'''[out:json][timeout:90][date:"{STAMP}"];
 (
 way({frame})["highway"~"^(primary_link|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|motorway_link)$"];
 way({frame})["building"];
 way({frame})["railway"~"^(rail|subway)$"]["tunnel"!~"."];
 );
 out geom;'''


def raw(key: str, cache: Path, layer: str = "") -> dict:
    path = cache / f"{key}{layer}.json"
    request = {"": query, "-banks": district_query, "-blocks": block_query}[layer](key)
    return cached_query(path, request)


def cached_query(path: Path, request: str) -> dict:
    """Share the pinned Overpass request and companion-file checks across layers."""
    if not path.exists():
        params = urlencode({"data": request})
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
        and (not companion.is_file() or companion.read_text() != request)
    ):
        raise ValueError("Use a clean cache for the pinned request")
    if not path.exists():
        path.with_suffix(".ql").write_text(request)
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


def extract(key: str, doc: dict, blocks: dict) -> dict:
    lat, lon = CENTRES[key]
    east, south = metres(lat)

    def line(w):
        return LineString(
            [((p["lon"] - lon) * east, (lat - p["lat"]) * south) for p in w["geometry"]]
        )

    ways = {
        w["id"]: w
        for source in [doc, blocks]
        for w in source["elements"]
        if w["type"] == "way"
    }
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
    # Carry coastlines through and beyond the area tiled with individual
    # buildings. Overlap the lower surface by a metre to close the seam.
    edge = box(-7850, -7850, 7850, 7850).difference(water).difference(frame.buffer(-1))
    far = list(quantized(edge, 6.1))
    for m in river:
        if m["role"] != "inner" or not line(m).is_ring or line(m).intersects(frame):
            continue
        if line(m).distance(focus) < 7300:
            far.extend(quantized(Polygon(line(m)), 4))
    banks = [flat(g.exterior) for g in sh.get_parts(land) if g.area > 100]
    islands = [
        flat(line(m))
        for m in river
        if m["role"] == "inner"
        and m["ref"] != island
        and line(m).is_closed
        and line(m).intersects(frame)
    ]
    # Coarse context includes mapped footprints, railways and motor routes.
    # Names, addresses, business details and OSM accounts are not embedded.
    city = []
    roads = []
    railway = []
    local = {
        "residential": 5,
        "tertiary": 8,
        "unclassified": 5,
        "living_street": 4,
        "motorway_link": 7,
        "primary_link": 6,
        "tertiary_link": 5,
        "secondary_link": 6,
    }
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
            if poly.area < 85 or not land.covers(poly.centroid):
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
        elif t.get("railway") == "rail" and "tunnel" not in t and "bridge" not in t:
            for part in sh.get_parts(line(w).intersection(land)):
                if part.length < 33:
                    continue
                points = flat(part.simplify(1.45), scale=1)
                if len(points) >= 4:
                    railway.append([i, *points])
        elif (
            kind in {"primary", "trunk", "secondary", "motorway", "trunk_link", *local}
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
                    **local,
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
        "far": far,
        "rails": railway,
        "city": city,
        "roads": roads,
    }


def quantized(area: Polygon, tolerance: float):
    """Keep integer metre rings simple, with no repeated or terminal vertex."""
    area = sh.set_precision(area.simplify(tolerance), 1)
    for poly in sh.get_parts(area):
        if not isinstance(poly, Polygon) or not poly.is_valid or poly.area < 12:
            continue
        points = flat(poly.exterior, scale=1)[:-2]
        if len(points) >= 6:
            yield points


def surrounding(key, section, doc, waterfront, horizon):
    lat, lon = section["origin"]
    east, south = section["units"]

    def line(w):
        return LineString(
            [((p["lon"] - lon) * east, (lat - p["lat"]) * south) for p in w["geometry"]]
        )

    def shape(points):
        return Polygon(
            [(x * 0.1, z * 0.1) for x, z in zip(points[::2], points[1::2], strict=True)]
        ).buffer(0)

    ways = {w["id"]: w for w in doc["elements"] if w["type"] == "way"}
    land = sh.union_all([shape(p) for p in section["banks"]])
    island = shape(section["ways"][section["island"]])
    frame = box(-2200, -1730, 2200, 1730)
    shore = land.intersection(frame.difference(land).buffer(395))
    sections = {}
    paths, grounds, jetties = [], [], []
    for w in sorted(waterfront["elements"], key=lambda o: o["id"]):
        i = w["id"]
        t = w.get("tags", {})
        if w["type"] != "way" or "geometry" not in w or i in section["ways"]:
            continue
        g = line(w)
        if "highway" in t:
            if "tunnel" in t or "bridge" in t or t.get("access") in {"private", "no"}:
                continue
            tpe = t["highway"]
            if tpe == "steps":
                continue
            cycle = tpe == "cycleway" or t.get("bicycle") == "designated"
            width = 4 if cycle else 5 if tpe == "pedestrian" else 3
            # Cropped context lines never add a branch to the routing graph.
            for part in sh.get_parts(g.intersection(shore)):
                if part.length < 9 or part.distance(island) < 3:
                    continue
                pts = flat(part.simplify(0.88), scale=1)
                if len(pts) >= 4:
                    paths.append([i, -width if cycle else width, *pts])
            continue
        if not g.is_ring:
            continue
        poly = Polygon(g)
        if poly.area < 15 or not poly.is_valid or not poly.intersects(frame):
            continue
        if t.get("man_made") == "pier":
            if frame.covers(poly) and not island.intersects(poly):
                jetties.extend([i, *pts] for pts in quantized(poly, 0.55))
            continue
        kind = t.get("leisure")
        name = {
            "soccer": 5,
            "futsal": 5,
            "tennis": 6,
            "basketball": 7,
            "baseball": 8,
        }.get(t.get("sport"), 4)
        if kind in {"pitch", "track", "stadium"}:
            code = name
        elif kind == "swimming_pool":
            code = 9
        elif t.get("landuse") == "forest" or t.get("natural") == "scrub":
            code = 3
        elif t.get("landuse") in {"grass", "meadow"} or t.get("natural") == "grassland":
            code = 2
        elif kind in {"park", "garden", "playground", "sports_centre"}:
            code = 1
        else:
            continue
        if not poly.intersects(shore):
            continue
        for pts in quantized(poly.intersection(land), 1.55 if code < 4 else 0.48):
            grounds.append([i, code, *pts])
    sections.update(paths=paths, grounds=grounds, jetties=jetties)
    # Secondary crossings can be seen obliquely from the island approaches.
    ids = (
        [65370644, 204683967]
        if key == "nodeul"
        else [261477607, 183520272, 153042830, 867638577]
    )
    sections["crossings"] = {i: flat(line(ways[i]).simplify(1.3), scale=1) for i in ids}
    # The same Yeouido and Mokdong silhouettes are seen at two different
    # bearings. Use a common source and suppress overlapping building parts.
    city = {i for i, _h, *_ in section["city"]}
    towers = []
    for w in sorted(horizon["elements"], key=lambda obj: obj["id"]):
        t = w["tags"]
        if "building" not in t or t["building"] in {"no", "construction", "roof"}:
            continue
        high = height(t)
        if abs(high) < 95 or w["id"] in city or key == "nodeul" and w["id"] == 64989671:
            continue
        ring = line(w)
        if not ring.is_ring or not ring.is_simple:
            continue
        poly = Polygon(ring)
        if (
            poly.area < 120
            or frame.covers(poly)
            or math.hypot(poly.centroid.x, poly.centroid.y) > 7600
        ):
            continue
        for pts in quantized(poly, 2.1):
            towers.append([w["id"], high, *pts])
    sections["skyline"] = towers
    return sections


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    payload = {"stamp": STAMP}
    horizon = raw("nodeul", args.cache, "-banks")
    for key in CENTRES:
        doc = raw(key, args.cache)
        section = extract(key, doc, raw(key, args.cache, "-blocks"))
        waterfront = horizon if key == "nodeul" else raw(key, args.cache, "-banks")
        section["district"] = surrounding(key, section, doc, waterfront, horizon)
        print({k: len(v) for k, v in section["district"].items()})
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
    packed = han_codec.pack(payload)
    if han_codec.unpack(packed) != payload:
        raise ValueError("Park encoding failed its round trip")
    source = NOTE + json.dumps(packed, separators=(",", ":"), sort_keys=True) + ";\n"
    print("SHA-256", hashlib.sha256(source.encode()).hexdigest())
    if args.check:
        if source != ASSET.read_text():
            raise SystemExit("Stale park extract")
    else:
        ASSET.write_text(source)


if __name__ == "__main__":
    main()
