"""Geographic invariants and shared physiology for the two offline Seoul walks."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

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
    payload = json.loads(
        raw.split("globalThis.HWMStudio.HanData = ", 1)[1].strip().removesuffix(";")
    )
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
    if park == "nodeul":
        assert "64989671" in g["ways"]  # 63 Building
        assert all(
            str(i) in g["ways"] for i in (880047957, 880047958)
        )  # Hangang Bridge
    else:
        assert "872068120" in g["ways"]  # Yanghwa Bridge


@pytest.mark.parametrize("spec", ["han_parks.cjs", "han_scene.cjs", "han_walk.cjs"])
def test_seoul_footways_landmarks_and_physiology(spec):
    if not shutil.which("node"):
        pytest.skip("Node runs the same offline walking engine as the Studio")
    subprocess.run(
        ["node", str(Path(__file__).with_name(spec))], check=True, timeout=45
    )
