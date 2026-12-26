"""Check orthogonal probe values at 512 sites against the original SPARC field."""

from __future__ import annotations

import argparse
import json
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import tifffile

if __package__:
    from . import build_islet as source
else:
    import build_islet as source

SCRIPT = """
for (const k of ['islet_data','islet','islet_sections']) require('./hwm_'+k);
const cases=JSON.parse(require('node:fs').readFileSync(0));
console.log(JSON.stringify(cases.map(cell=>HWMStudio.IsletSections.read(cell))));
"""


def segments(xml):
    """Measure along unit vectors from the unrounded XML endpoints."""
    root = ET.parse(xml)
    origin = np.array([float(root.find("images/image/coord").get(c)) for c in "xyz"])
    start, end = [], []
    for edge in root.findall("vessel/edges/edge"):
        xyz = np.array(
            [[float(m.get(k)) for k in "xyz"] for m in edge.findall("point")]
        )
        xyz = (xyz - origin) * [1, -1, -1] + [0.415133 / 2, 0.415133 / 2, 0.5]
        start.extend(xyz[:-1])
        end.extend(xyz[1:])
    a, b = np.array(start), np.array(end)
    mag = np.linalg.norm(b - a, axis=1)
    ok = mag > 0
    if ok.sum() != 3450:
        raise ValueError("Trace count changed")
    return a[ok], (b - a)[ok] / mag[ok, None], mag[ok]


def verify(folder: Path):
    xml, path, _ = source.sources(folder)
    start, unit, span = segments(xml)
    field = tifffile.imread(path, maxworkers=1)
    first = [[183, 174, 23], [0, 0, 0], [391, 391, 67]]
    more = np.random.default_rng(261226).integers(
        [0, 0, 0], [392, 392, 68], size=(509, 3)
    )
    cases = first + more.tolist()
    result = subprocess.run(
        ["node", "-e", SCRIPT],
        input=json.dumps(cases),
        text=True,
        capture_output=True,
        check=True,
        cwd=source.DEST.parent,
    )
    probes = json.loads(result.stdout)
    # Independent construction from the native bin widths.
    pixels = [4] * 56 + [2] * 272 + [4] * 64
    edges = np.cumsum([0, *pixels])
    errors = []
    for (x, y, z), obs in zip(cases, probes, strict=True):
        pos = np.array(
            [(edges[i] + pixels[i] / 2) * 0.415133 for i in (x, y)] + [z + 0.5]
        )
        np.testing.assert_allclose(obs["site"], pos, rtol=0, atol=1e-10)
        block = field[z, :, edges[y] : edges[y + 1], edges[x] : edges[x + 1]]
        floors = np.array(source.FLOOR)
        signal = np.rint(
            255
            * np.sqrt(
                np.maximum(0, block.mean(axis=(1, 2)) - floors) / (65535 - floors)
            )
        )
        np.testing.assert_array_equal(signal, obs["samples"][:3])
        projection = np.sum(unit * (pos - start), axis=1)
        points = start + unit * np.clip(projection, 0, span)[:, None]
        d = np.linalg.norm(pos - points, axis=1).min()
        errors.append(abs(obs["trace"]["distance"] - d))
    # At most 0.005 µm of encoding error on each component. This bound
    # only compares two representations of the very same annotations.
    if not max(errors) < 0.005 * np.sqrt(3):
        raise ValueError("Centerline disagreement beyond rounding tolerance")
    print(f"{len(errors)} probes, maximum trace distance error {max(errors):.6f} µm")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    verify(cli.parse_args().folder)
