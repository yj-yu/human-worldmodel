"""Offline checks of ligand connectivity, coordinates and local map registration."""

import base64
import math
from collections import Counter

import pytest

from tools.atlas import build_glucan as source


def test_ligand_graph_uses_the_deposited_branch_and_only_the_carbohydrate():
    data = source.read()
    assert (data["pdb"], data["chain"], data["resolution"]) == ("4J3W", "B", 1.67)
    atoms, pairs, links = (data[k] for k in ("atoms", "bonds", "links"))
    assert len(atoms) == len({(a[0], a[1]) for a in atoms}) == 67
    assert Counter(a[1][0] for a in atoms) == {"C": 36, "O": 31}
    assert len(pairs) == len({tuple(sorted(pair)) for pair in pairs}) == 72
    assert len(links) == 5
    seen = set()
    for i, j in pairs:
        a, b = atoms[i], atoms[j]
        assert 1.33 < math.dist(a[2:5], b[2:5]) < 1.61
        if a[0] != b[0]:
            assert a[1] == "C1" and b[1] in ("O4", "O6")
            seen.add((a[0], b[0], b[1]))
    assert seen == {(2, 1, "O4"), (3, 2, "O6"), (4, 3, "O4"), (5, 4, "O4"), (6, 2, "O4")}
    for r in range(1, 7):
        ring = [
            next(i for i, a in enumerate(atoms) if a[:2] == [r, n])
            for n in ("C1", "C2", "C3", "C4", "C5", "O5")
        ]
        for a, b in zip(ring, ring[1:] + ring[:1], strict=True):
            assert [a, b] in pairs or [b, a] in pairs


def test_reported_distances_and_angles_are_coordinate_derived():
    data = source.read()
    answers = {}
    for i, j, k in data["links"]:
        c, o, b = (data["atoms"][a] for a in (i, j, k))
        assert [i, j] in data["bonds"]
        assert b[:2] == [o[0], "C" + o[1][1]]
        assert [j, k] in data["bonds"] or [k, j] in data["bonds"]
        x, y, z = (math.dist(a[2:5], b[2:5]) for a, b in [(c, o), (o, b), (c, b)])
        angle = math.degrees(math.acos((x * x + y * y - z * z) / (2 * x * y)))
        answers[c[0]] = (round(x, 3), round(y, 3), round(angle, 1))
    assert answers == {
        2: (1.453, 1.447, 116.3),
        3: (1.439, 1.435, 118.5),
        4: (1.431, 1.435, 114.9),
        5: (1.445, 1.450, 117.7),
        6: (1.426, 1.446, 113.4),
    }
    assert data["fit"] == [
        [0.957, 0.060],
        [0.952, 0.060],
        [0.969, 0.053],
        [0.983, 0.037],
        [0.900, 0.109],
        [0.948, 0.065],
    ]


def test_signed_axis_registration_and_grid_mask():
    data = source.read()
    grid = data["map"]
    raw = base64.b64decode(grid["rle"], validate=True)
    assert len(raw) < 28000
    seq = iter(raw)
    values = bytearray()
    for v in seq:
        if v:
            values.append(v)
        else:
            count = next(seq)
            assert count
            values.extend(bytes(count))
    assert source.pack(values) == grid["rle"]
    assert len(values) == math.prod(grid["shape"]) == 103776
    assert len(values) - values.count(0) == grid["count"] == 20464
    assert grid["sigma"] == pytest.approx(0.35408577)
    assert sum(v > grid["perSigma"] for v in values) == 3183
    nx, ny, _ = grid["shape"]
    # 4J3W is monoclinic. The resampled points have orthogonal axes in the
    # deposited Cartesian frame. The fifth ring has visibly weaker support.
    peaks = []
    for n in range(1, 7):
        samples = []
        for a in data["atoms"]:
            if a[0] != n:
                continue
            x, y, z = [
                round((v - o) / grid["spacing"]) for v, o in zip(a[2:5], grid["origin"], strict=True)
            ]
            samples.append(values[x + nx * (y + ny * z)])
        peaks.append((min(samples), max(samples)))
    assert peaks == [(93, 174), (85, 181), (124, 227), (127, 248), (14, 91), (91, 179)]


def test_density_packing_keeps_interior_zero_runs_and_the_last_voxel():
    assert base64.b64decode(source.pack([1] + [0] * 261 + [132, 0])) == bytes([1, 0, 255, 0, 6, 132, 0, 1])
