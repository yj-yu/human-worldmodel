"""Geographic invariants and shared physiology for the two offline Seoul walks."""

from __future__ import annotations

import base64
import hashlib
import json
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

from tools.atlas import han_codec, han_raster

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src/human_worldmodel/studio3d/assets/hwm_han_data.js"


@pytest.mark.parametrize(
    ("park", "way", "special", "bounds"),
    [
        ("nodeul", 270343281, 989393042, (37.515, 126.954, 37.52, 126.963)),
        ("seonyudo", 270316591, 270322121, (37.541, 126.895, 37.546, 126.904)),
    ],
)
def test_accessible_park_extract_uses_local_metric_coordinates(
    park, way, special, bounds
):
    raw = DATA.read_text(encoding="utf-8")
    assert "© OpenStreetMap contributors" in raw and "ODbL 1.0" in raw
    payload = han_codec.unpack(read_layer("Data"))
    assert payload["stamp"] == "2026-12-26T14:27:55Z"
    g = payload[park]
    assert g["island"] == way and str(special) in g["ways"]
    line = g["ways"][str(way)]
    assert line[:2] == line[-2:]
    lat, lon = g["origin"]
    east, south = g["units"]
    coords = list(zip(line[::2], line[1::2], strict=True))
    assert len(coords) > 40
    assert all(
        bounds[0] < lat - z / (10 * south) < bounds[2]
        and bounds[1] < lon + x / (10 * east) < bounds[3]
        for x, z in coords
    )
    assert len(g["banks"]) >= 2 and len(g["city"]) > 900 and len(g["roads"]) > 250
    assert all(
        isinstance(x, int)
        for field in ["city", "roads", "banks", "islets"]
        for line in g[field]
        for x in line
    )
    expected = {
        "nodeul": (2117, 743, 109, 244, 105, 12, 242),
        "seonyudo": (5669, 1154, 0, 309, 112, 5, 236),
    }
    district = g["district"]
    assert (
        tuple(len(g[f]) for f in ("city", "roads", "rails"))
        + tuple(len(district[f]) for f in ("paths", "grounds", "jetties", "skyline"))
        == expected[park]
    )
    assert all(
        len(row) >= 6 and len(row) % 2 == 0 and all(isinstance(x, int) for x in row)
        for field in ("paths", "grounds", "skyline")
        for row in district[field]
    )
    assert max(abs(x) for line in g["far"] for x in line) == 7850
    assert all(len(line) % 2 == 0 for line in district["crossings"].values())
    assert {1, 5, 6, 7}.issubset({kind for _, kind, *_ in district["grounds"]})
    assert {width < 0 for _, width, *_ in district["paths"]} == {True, False}
    towers = {i: h for i, h, *_ in district["skyline"]}
    assert not set(towers).intersection(i for i, *_ in g["city"])
    # IFC and both Parc1 towers must have common mapped heights in both views.
    assert [towers[i] for i in (621752528, 874639189, 874639190)] == [283, 322, 256]
    if park == "nodeul":
        assert "64989671" in g["ways"]  # 63 Building
        assert all(
            str(i) in g["ways"] for i in (880047957, 880047958)
        )  # Hangang Bridge
    else:
        assert "872068120" in g["ways"]  # Yanghwa Bridge


def read_layer(key):
    source = DATA.with_name(f"hwm_han_{key.lower()}.js").read_text(encoding="utf-8")
    return json.loads(
        source.split(f"globalThis.HWMStudio.Han{key} = ", 1)[1]
        .strip()
        .removesuffix(";")
    )


def test_han_wire_format_is_lossless_and_readable_in_the_browser():
    packed = read_layer("Data")
    assert packed["format"] == "xy1"
    plain = han_codec.unpack(packed)
    assert "format" not in plain
    # Digest of canonicalized pre-encoding lists. Object key order and
    # the way Python serializes numeric dictionary keys do not matter.
    canonical = json.dumps(plain, sort_keys=True, separators=(",", ":")).encode()
    assert hashlib.sha256(canonical).hexdigest() == (
        "8e0da956a2d5793240173c6a0892333f4dab49919489063999ea69bc4b40b0c1"
    )
    assert han_codec.pack(plain) == packed
    assert DATA.stat().st_size < 300_000 < len(canonical)
    if shutil.which("node"):
        export = subprocess.check_output(
            [
                "node",
                "-e",
                (
                    "globalThis.HWMStudio={};"
                    "require('./hwm_han_data.js');"
                    "require('./hwm_han_parks.js');"
                    "process.stdout.write(JSON.stringify(HWMStudio.HanData))"
                ),
            ],
            cwd=DATA.parent,
            timeout=30,
        )
        assert json.loads(export) == plain


def test_han_wire_format_checks_truncated_lines_and_signed_offsets():
    rows = [[4_500_000_000, -11, -32768, 127, 127, -35], [1, 599, 0, 0, 1, -1]]
    coded = han_codec.encode(rows, 2)
    assert han_codec.decode(coded, 2) == rows
    with pytest.raises(ValueError, match="Truncated|coordinate"):
        han_codec.decode(base64.b64encode(base64.b64decode(coded)[:-1]), 2)
    with pytest.raises(ValueError, match="Oversize"):
        han_codec.decode(base64.b64encode(b"\x80" * 6), 2)
    with pytest.raises(ValueError, match="coordinate"):
        han_codec.encode([[2, 3, 5]], 2)
    with pytest.raises(ValueError, match="format"):
        han_codec.unpack({"format": "unknown"})


def test_han_bridge_database_preserves_separate_crossings():
    db = read_layer("Spans")
    assert db["stamp"] == "2026-12-26T14:27:55Z"
    assert db["origin"] == [37.5166, 126.9594]
    bridges = db["bridges"]
    assert len(bridges) == len({row["id"] for row in bridges.values()}) == 14
    assert bridges["worldcup"]["id"] == 19843816
    assert bridges["seongsan"]["id"] == 972539091
    assert bridges["banpo"]["id"] == 1085504592
    assert bridges["jamsu"]["id"] == 1091571021
    assert set(db["bamseom"]) == {"270302160", "270302161"}
    for ring in db["bamseom"].values():
        assert len(ring) >= 80 and ring[:2] == ring[-2:]
    for entry in bridges.values():
        start, end = entry["channel"]
        assert start > 0 and 600 < end - start < 1300
        axis = entry["axis"]
        assert len(axis) % 2 == 0 and len(axis) >= 4
        assert all(isinstance(v, int) for v in axis)
    path = DATA.with_name("hwm_han_spans.js")
    assert hashlib.sha256(path.read_bytes()).hexdigest() == (
        "64f5f6de607da4f65b8ee653c523fbc91ce66b417164de9d2bdca8ed9944d5f7"
    )


def scene_bytes(layer, stride, digest):
    assert layer["encoding"] == "rans12"
    stream = layer["stream"]
    raw = han_raster.decode(stream, layer["count"], stride)
    # Hash the actual pre-compression raster and records, including all flags.
    assert hashlib.sha256(raw).hexdigest() == digest
    assert han_raster.encode(raw, stride) == stream
    assert len(stream) < len(raw)
    return raw


def test_han_scenery_coder_preserves_all_symbols_and_rejects_incomplete_data():
    for stride, data in [
        (1, b"\x00" * 2048),
        (1, bytes(range(256))),
        (1, bytes(range(255)) + b"\x0a" * 31_000),
        (8, bytes(range(256)) + bytes(reversed(range(256)))),
        (8, b"\x01\x80\xff\xff\x08\x06\x7f\x00" + bytes(8)),
    ]:
        count = len(data) // stride
        packed = han_raster.encode(data, stride)
        assert han_raster.decode(packed, count, stride) == data
        wire = base64.b64decode(packed)
        for bad in (b"", wire[:-1], wire + bytes(1), wire[:4] + b"\xff\xff" + wire[6:]):
            with pytest.raises(ValueError, match="scenery"):
                han_raster.decode(base64.b64encode(bad), count, stride)
    with pytest.raises(ValueError, match="scenery"):
        han_raster.encode(b"short", 8)
    with pytest.raises(ValueError, match="scenery"):
        han_raster.decode(packed, 100_000_000, 8)


def test_overture_envelopes_have_reversible_site_and_source_flags():
    db = read_layer("Blocks")
    assert db["release"] == "2026-12-16.0"
    assert "OpenStreetMap" in db["credit"] and "8174931" in db["credit"]
    assert db["format"] == "rect8" and db["licence"] == "ODbL 1.0"
    blob = scene_bytes(
        db, 8, "0e10ff832d154fa6ef38397d5a30e5781ae347b0d02e3cb0bde14392e74a5f8c"
    )
    assert len(blob) == 38156 * 8
    seen = [0, 0, 0]
    origins = [0, 0]
    reported, levels = [0, 0], [0, 0]
    for u, v, w, d, yaw, h in struct.iter_unpack("<HHBBBB", blob):
        visible = [u >> 15, v >> 15]
        assert any(visible) and 0 < (d & 127) <= w
        x, z = (u & 32767) - 16384, (v & 32767) - 16384
        assert 126.8 < db["origin"][1] + x / db["units"][0] < 127.056
        assert 37.432 < db["origin"][0] - z / db["units"][1] < 37.624
        if d & 128:
            assert h > 0 and h % 3 == 0
        for j, flag in enumerate(visible):
            seen[j] += flag
            origins[j] += flag * (yaw >> 7)
            reported[j] += flag * int(h > 0 and not (d & 128))
            levels[j] += flag * (d >> 7)
        seen[2] += int(all(visible))
    assert seen == [20254, 23085, 5183]
    assert origins == [2747, 2999]
    assert reported == [5779, 6687] and levels == [1675, 2667]


def test_worldcover_grid_matches_seoul_landmarks_and_has_bounded_fractions():
    field = read_layer("Cover")
    pixels = scene_bytes(
        field, 1, "9516446efd343b834e56b9cc6dd7016fa167cd9c51f1826a095440730c6da7ef"
    )
    assert len(pixels) == field["width"] * field["height"] == 384 * 288
    assert all((p >> 4) + (p & 15) <= 15 for p in pixels)

    def pixel(lat, lon):
        row = int((field["north"] - lat) / field["step"])
        col = int((lon - field["west"]) / field["step"])
        return pixels[row * field["width"] + col]

    assert pixel(37.5515, 126.9856) >> 4 >= 10  # Namsan
    assert pixel(37.564, 126.982) & 15 >= 10  # Central business district
    assert pixel(37.521, 126.958) == 0  # River


@pytest.mark.parametrize("spec", ["han_parks.cjs", "han_scene.cjs", "han_walk.cjs", "han_transit.cjs"])
def test_seoul_footways_landmarks_and_physiology(spec):
    if not shutil.which("node"):
        pytest.skip("Node runs the same offline walking engine as the Studio")
    subprocess.run(
        ["node", str(Path(__file__).with_name(spec))], check=True, timeout=45
    )
