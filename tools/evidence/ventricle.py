"""Registered LV surfaces, plus a separate published CMR volume example.

The build has no network access. See README.md for inputs and conventions.
No participant identifiers or per-participant meshes go into the browser.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
from base64 import b64encode
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

FILES = {
    "28852464.zip": "da9c7f84deb8f91fc264ed0bd85c57ef85bd3245e6ed81b95f9dd9b137bf60b6",
    "28852527.zip": "c91ae44b1912b3f547987b39f3fdc04d720df9793b0fa6ae623be4e99e399872",
    "PMC7993470.1.xml": "ded24cdf5e948c25d539776a9de043e6717f848282d28eac651c279ad9ac9c39",
    "PMC7993470.1.pdf": "93fc4fe3ac76f6a83d8d6cbe8272ce646af77b0bbeb39dee49ad6998558f4a83",
    "PMC8302535.1.xml": "f58e3d4dbef9a397948ffcfdee66eb68f54fed7c57950b62ad86b5db2da551f5",
}
ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_lv_data.js"
)
RING = 48


def grid(rows):
    """Unroll the VTK patches to the pole and rings from apex to base.

    Each of the twelve sectors alternates 5×5 endo and epi node patches.
    Adjacent patches duplicate one row and one column. The last 25 nodes
    belong to the basal rim. Keep the first copy at each internal seam.
    """
    col = np.arange(RING)
    row = np.arange(rows)[:, None]
    offset = (col // 4) * (25 + rows // 4 * 50)
    points = (row // 4) * 50 + 5 * (row % 4 + 1) + offset + col % 4
    nodes = np.r_[0, points.ravel()]
    return np.stack((nodes, nodes + 25))


def triangles(rows):
    col = np.arange(RING)
    nxt = (col + 1) % RING
    pole = np.zeros(RING, dtype=int)
    first = np.arange(rows - 1)[:, None] * RING + 1
    a, b = first + col, first + nxt
    return np.vstack(
        (
            np.stack((pole, nxt + 1, col + 1), axis=1),
            np.stack((a, b + RING, a + RING), axis=2).reshape(-1, 3),
            np.stack((a, b, b + RING), axis=2).reshape(-1, 3),
        )
    )


def verify_topology(cohort, labels, vertices, polys, nodes, faces):
    """Verify both surfaces against the original cells and all four rim labels."""

    def ids(name):
        text = labels.read(f"meta_data/{cohort}_{name}.csv").decode()
        if cohort == "UKBB":
            return np.fromstring(text.partition("\n")[2], dtype=int, sep=" ")
        data = np.loadtxt(
            io.StringIO(text), skiprows=1, delimiter=",", usecols=(-2, -1), dtype=int
        )
        return data[data[:, -1] == 1, 0]

    cells = np.fromstring(polys, dtype=int, sep=" ")[2:].reshape(-1, 4)
    assert np.all(cells[:, 0] == 3)
    cells = cells[:, 1:]
    # The young-cohort epicardial selection omits one original cell. Retain
    # that *existing* VTK face after verifying its paired patch, not a new fit.
    endo = ids("endo_labels")
    epi = ids("epi_labels")
    missing = [454] if cohort == "YHC" else []
    assert (
        sorted(np.setdiff1d(endo + 32, epi)) == missing
        and not np.setdiff1d(epi, endo + 32).size
    )
    assert np.array_equal(cells[endo + 32], cells[endo] + 25)
    _, weld = np.unique(vertices, axis=0, return_inverse=True)
    weld = weld.ravel()
    for indices, cell_ids, layer in zip(
        nodes, (endo, endo + 32), ("inner", "outer"), strict=True
    ):
        assert set(weld[indices[-RING:]]) == set(weld[ids(layer + "_rim_points")])
        assert len(np.unique(weld[indices])) == len(indices)
        assert set(map(tuple, weld[indices[faces]])) == set(
            map(tuple, weld[cells[cell_ids]])
        )


def volume(points, faces):
    """Signed mL from tetrahedra. The rim-centre fan has zero contribution."""
    w = points - points[-RING:].mean(0)
    a, b, c = (w[k] for k in faces.T)
    return np.einsum("ij,ij->", np.cross(a, b), c) / 6000


def register(x):
    """Rigidly align on inner rim centre, shared endocardial pole and first sector."""
    base = x[0, -RING:].mean(axis=0)
    y = base - x[0, 0]
    y /= np.linalg.norm(y)
    z = np.cross(x[0, -RING] - base, y)
    z /= np.linalg.norm(z)
    return (x - base) @ np.stack((np.cross(y, z), y, z), axis=1)


def group(meshes, labels, cohort, rows):
    folder = "meshes/" + cohort + "_meshes/"
    cases = sorted(
        k for k in meshes.namelist() if k.startswith(folder) and k.endswith(".vtk")
    )
    marks = set()
    for name in ("anomaly", "apex_manual"):
        marks.update(meshes.read(folder + name + ".txt").decode().split())
    nodes, faces = grid(rows), triangles(rows)
    sums = np.zeros((*nodes.shape, 3))
    distribution = []
    template = None
    sign = -1 if cohort == "UKBB" else 1
    for path in cases:
        if Path(path).name in marks:
            continue
        raw = meshes.read(path)
        text, _, polygons = raw.partition(b"POLYGONS")
        vertices = np.fromstring(
            text.split(b"float", 1)[1], dtype=float, sep=" "
        ).reshape(-1, 3)
        if template is None:
            verify_topology(cohort, labels, vertices, polygons, nodes, faces)
            template = polygons
        assert polygons == template and np.isfinite(vertices).all()
        both = vertices[nodes]
        cavity = sign * volume(both[0], faces)
        assert 0 < cavity < sign * volume(both[1], faces)
        distribution.append(cavity)
        sums += register(both)
    n = len(distribution)
    mean = sums / n
    v = sign * volume(mean[0], faces)
    # Quantize only the two average surfaces. Check the actual decoded volume.
    packed = np.rint(mean * 100)
    assert np.max(np.abs(packed)) < 32767
    decoded = sign * volume(packed[0] / 100, faces)
    assert abs(decoded - v) < 0.01
    return {
        "group": cohort,
        "total": len(cases),
        "n": n,
        "rows": rows,
        "sign": sign,
        "mean": round(float(np.mean(distribution)), 3),
        "sd": round(float(np.std(distribution, ddof=1)), 3),
        "quantiles": np.percentile(distribution, [10, 25, 50, 75, 90])
        .round(3)
        .tolist(),
        "volume": round(float(decoded), 4),
        "points": b64encode(packed.astype("<i2").tobytes()).decode("ascii"),
    }


def control_table(path):
    """Extract control entries from Table 2, preserving their published signs."""
    tree = ET.parse(path)
    assert "creativecommons.org/licenses/by/4.0/" in "".join(
        tree.find(".//license").itertext()
    )
    rows = tree.findall(".//table-wrap")[1].findall(".//tr")
    return [["".join(cell.itertext()).strip() for cell in row] for row in rows]


def mean_sd(cell):
    nums = re.sub(r"\s", "", cell).replace("−", "-").split("±")
    assert len(nums) == 2
    return list(map(float, nums))


def motion(path):
    cmr = control_table(path / "PMC7993470.1.xml")
    assert re.sub(r"\s", "", cmr[1][0]) == "n=52"
    assert cmr[4][0].startswith("LVEF") and cmr[22][0] == "Longitudinal"
    echo = control_table(path / "PMC8302535.1.xml")
    assert (
        "20" in echo[0][1]
        and echo[8][:2] == ["Rotation", "Basal"]
        and echo[10][0] == "Apical"
    )
    return {
        "cmr": {
            "n": 52,
            "hr": mean_sd(cmr[3][1]),
            "ef": mean_sd(cmr[4][1]),
            "edvi": mean_sd(cmr[5][1]),
            "esvi": mean_sd(cmr[6][1]),
            "svi": mean_sd(cmr[7][1]),
            "longitudinal": mean_sd(cmr[22][1]),
        },
        "echo": {"n": 20, "base": mean_sd(echo[8][2]), "apex": mean_sd(echo[10][1])},
    }


def positions(mask):
    ids = np.flatnonzero(mask)
    return [r for r in np.split(ids, np.where(np.diff(ids) > 1)[0] + 1) if len(r)]


def digitize(path):
    """Read only the upper, black 'Normal' trace of Yan et al. Figure 3.

    Treat the drawing as one illustration. The means ± SD in Table 2 are
    a separate comparison. No rescaling of the drawing to those means.
    """
    from pypdf import PdfReader

    raw = np.asarray(PdfReader(path).pages[6].images[0].image, dtype=int)
    assert raw.shape == (1704, 1654, 3)
    ink = (raw.max(axis=2) < 148) & (np.ptp(raw, axis=2) < 60)
    # Verify the end ticks 0..1040 ms and 140..40 mL in the PDF raster.
    columns = positions(ink[769:795, :1350].sum(axis=0) > 17)
    rows = positions(ink[:810, 155:184].sum(axis=1) > 17)
    x0, x1 = columns[0].mean(), columns[-1].mean()
    y0, y1 = rows[0].mean(), rows[-1].mean()
    assert np.allclose([x0, x1, y0, y1], [163, 1332, 16.5, 801], atol=1)
    samples = []
    for ms in range(20, 781, 20):
        x = round(x0 + (x1 - x0) * ms / 1040)
        # Exclude the axes and tick marks below 781 px. Use the centre of the
        # longest connected run of dark near-neutral ink in each column.
        run = max(positions(ink[105:781, x]), key=len)
        assert 2 <= len(run) < 50
        ml = 140 - (105 + run.mean() - y0) * 100 / (y1 - y0)
        samples.append(round(float(ml), 1))
    assert 42 < min(samples) < 45 and 126 < max(samples) < 129
    return samples


def build(folder):
    for name, expected in FILES.items():
        with (folder / name).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Check source version for {name}")
    with (
        ZipFile(folder / "28852464.zip") as meshes,
        ZipFile(folder / "28852527.zip") as labels,
    ):
        cohorts = [group(meshes, labels, "UKBB", 32), group(meshes, labels, "YHC", 24)]
    data = {
        "groups": cohorts,
        "volume": digitize(folder / "PMC7993470.1.pdf"),
        **motion(folder),
    }
    for g in cohorts:
        print({k: v for k, v in g.items() if k != "points"})
    print(data["volume"])
    return (
        "/* Registered LV means from Cho Kim et al. (2021), 10.6084/m9.figshare.14933463.v3.\n"
        " * CMR example and summary, Yan et al. (2021), 10.1186/s12933-021-01262-1.\n"
        " * Rotation magnitudes, Hofrichter et al. (2021), 10.1007/s10554-021-02213-3.\n"
        " * Derived under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.\n"
        " * Generated by tools/evidence/ventricle.py. See tools/evidence/README.md. */\n"
        "globalThis.HWMStudio.LVData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    result = build(options.source)
    if options.check:
        if ASSET.read_text() != result:
            raise SystemExit("LV references differ from the verified source data")
    else:
        ASSET.write_text(result, encoding="utf-8")
