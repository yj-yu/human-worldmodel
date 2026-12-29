"""Check the independent GLUT3 coordinate frames without source downloads."""

import base64
import math
import struct

import numpy as np
import pytest

from tools.atlas import build_glut3 as glut
from tools.atlas import build_glucan


def decode(case, templates):
    raw = base64.b64decode(case["atoms"], validate=True)
    assert len(raw) % 8 == 0
    records = iter(struct.iter_unpack("<hhhH", raw))
    position = np.asarray(case["origin"])
    result = {}
    for i, t in enumerate(case["residues"], case["first"]):
        residue, names, bonds = templates[t]
        assert {"CA", "C", "N", "O"} <= set(names)
        assert len(names) == len(set(names))
        coords = {}
        for name in names:
            x, y, z, b = next(records)
            assert 0 < b <= 10000
            position = position + [x, y, z]
            coords[name] = position / 1000
        for a, b in bonds:
            assert 1 < math.dist(coords[names[a]], coords[names[b]]) < 2.1
        if i > case["first"]:
            assert 1.17 < math.dist(coords["N"], result[i - 1][1]["C"]) < 1.48
        result[i] = residue, coords
    assert next(records, None) is None
    return result


def test_human_construct_and_independent_glucose_alternates():
    data = glut.read()
    poses = data["cases"]
    assert [(v["pdb"].lower(), v["protein"], v["sugar"]) for v in poses] == list(glut.CASES)
    assert [v["resolution"] for v in poses] == [1.502, 2.4, 2.6, 2.6]
    assert [len(v["helices"]) for v in poses] == [24, 25, 26, 27]
    templates = data["templates"]
    proteins = [decode(v, templates) for v in poses]
    assert [len(rows) for rows in proteins] == [470, 468, 468, 468]
    assert [sum(len(atoms) for _, atoms in rows.values()) for rows in proteins] == [3607, 3593, 3593, 3593]
    for rows in proteins:
        assert rows[43][0] == "THR"
        assert all(rows[n][0] == proteins[0][n][0] for n in range(3, 471))
    major = {i: alt for i, name, alt, occ in poses[0]["alt"] if name == "CA" and alt}
    assert major == {61: "B", 64: "A", 69: "B", 192: "A", 408: "A"}
    assert not any(p["alt"] for p in poses[1:])
    assert [[w[0] for w in v["waters"]] for v in poses] == [
        [603, 647, 654, 666],
        [602, 613, 621, 622],
        [617],
        [619],
    ]
    for v in poses:
        for water in v["waters"]:
            assert min(math.dist(water[1:4], a[1:4]) for ring in v["ligand"] for a in ring["atoms"]) <= 6.5
    a, b = poses[0]["ligand"]
    for alt, ring, code, nu, occ, rscc in (
        ("A", a, "GLC", 504, 0.69, 0.973),
        ("B", b, "BGC", 505, 0.31, 0.951),
    ):
        assert templates[ring["topology"]][0] == code
        assert ring["number"] == nu and ring["rscc"] == rscc
        assert len(ring["atoms"]) == 12
        assert all(atom[-1] == alt and atom[-2] == occ for atom in ring["atoms"])
    assert poses[0]["link"] == []
    # Only the maltose structures connect their sugar components.
    for case, expected in zip(poses[1:], [1.45, 1.405, 1.414], strict=True):
        assert case["link"] == [[1, "O4", 2, "C1", expected]]
        r1, r2 = case["ligand"]
        assert len(r1["atoms"]) + len(r2["atoms"]) == 23
        p, q = [next(v[1:4] for v in r["atoms"] if v[0] == k) for r, k in ((r1, "O4"), (r2, "C1"))]
        assert math.dist(p, q) == pytest.approx(expected, abs=0.00051)


def test_glut3_compares_rigid_copies_with_explicit_alignment_sensitivity():
    d = glut.read()
    spans = d["spans"]
    assert len(spans) == 12 and spans[6] == [270, 290]
    poses = []
    for frame in d["cases"]:
        protein = decode(frame, d["templates"])
        raw = np.array([protein[n][1]["CA"] for n in range(3, 471)])
        axes = np.array(frame["axes"])
        assert axes @ axes.T == pytest.approx(np.eye(3), abs=3e-12)
        assert np.linalg.det(axes) == pytest.approx(1)
        aligned = raw @ axes.T + frame["shift"]
        poses.append(aligned)
        assert np.linalg.norm(aligned[26] - aligned[287]) == pytest.approx(
            np.linalg.norm(raw[26] - raw[287])
        )
        for i, (first, last) in enumerate(spans):
            assert (aligned[last - 3, 1] - aligned[first - 3, 1]) * (-1) ** i > 14

    def rms(v):
        return np.sqrt(np.mean(np.sum(v * v, axis=1)))

    glucose, closed, first, second = poses
    assert [rms(x - closed) for x in poses] == pytest.approx([0.434, 0, 0.893, 0.821], abs=0.0005)
    assert rms(first - second) == pytest.approx(0.460, abs=0.0005)
    assert [math.dist(p[26], p[287]) for p in poses] == pytest.approx(
        [8.668, 8.846, 12.635, 12.494], abs=0.0005
    )
    tm = [n - 3 for a, b in spans for n in range(a, b + 1)]
    assert len(tm) == 261
    for q, main, check in ((first, 1.60, 1.43), (second, 1.21, 1.09)):
        for fit, expect in ((list(range(len(closed))), main), (tm, check)):
            r, b = glut.fit(q[fit], closed[fit])
            delta = q @ r + b - closed
            if len(fit) == 468:
                assert delta == pytest.approx(q - closed, abs=2e-9)
            displacements = [rms(delta[a - 3 : b - 2]) for a, b in spans]
            assert np.argmax(displacements) == 6
            assert max(displacements) == pytest.approx(expect, abs=0.005)


def test_glut3_density_is_local_to_the_two_glucose_models():
    d = glut.read()
    grid = d["map"]
    stream = iter(base64.b64decode(grid["rle"], validate=True))
    samples = bytearray()
    for v in stream:
        if v:
            samples.append(v)
        else:
            samples.extend(bytes(next(stream)))
    assert len(samples) == math.prod(grid["shape"])
    assert grid["count"] == len(samples) - samples.count(0) == 11709
    assert build_glucan.pack(samples) == grid["rle"]
    # C-order decode of an x-fastest archive, in unrotated deposited coordinates.
    zz, yy, xx = np.indices(grid["shape"][::-1]).reshape(3, -1)
    coords = np.c_[xx, yy, zz] * grid["spacing"] + grid["origin"]
    close = np.zeros(len(coords), dtype=bool)
    for ring in d["cases"][0]["ligand"]:
        for a in ring["atoms"]:
            ds = np.linalg.norm(coords - a[1:4], axis=1)
            close |= ds <= grid["radius"]
            assert samples[int(ds.argmin())] > 1
    assert np.array_equal(np.array(samples) > 0, close)
