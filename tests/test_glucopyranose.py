"""Check identity, geometry and stereochemistry without downloading the CCD."""

from collections import Counter
import json

import numpy as np
import pytest

from tools.atlas import build_glucopyranose as g


def payload():
    s = g.TARGET.read_text(encoding="utf-8")
    assert s.startswith(g.PREFIX) and s.endswith(";\n")
    return json.loads(s[len(g.PREFIX) : -2])


def test_ideal_coordinates_have_a_complete_sugar_ring_and_valences():
    d = payload()
    assert d["unit"] == "Å"
    assert d["names"] == g.NAMES
    ids = d["names"]
    assert Counter(k[0] for k in ids) == dict(C=6, H=12, O=6)
    edges = {tuple(sorted(pair)) for pair in d["bonds"]}
    assert len(edges) == len(d["bonds"]) == 24
    degree = Counter(i for pair in edges for i in pair)
    for i, name in enumerate(ids):
        assert degree[i] == dict(C=4, O=2, H=1)[name[0]]
    assert set(map(tuple, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 10], [0, 10], [0, 6], [6, 19]])) <= edges
    for k in ("GLC", "BGC"):
        coords = np.array(d[k])
        assert coords.shape == (24, 3)
        assert np.isfinite(coords).all()
        assert np.allclose(coords[g.RING].mean(axis=0), 0, atol=1e-6)
        for i, j in edges:
            length = np.linalg.norm(coords[i] - coords[j])
            assert 0.89 < length < 1.65
        assert np.linalg.norm(coords[0] - coords[6]) == pytest.approx(1.428, abs=0.00043)


def test_only_the_anomeric_carbon_changes_hand():
    d = payload()
    a, b = np.array(d["GLC"]), np.array(d["BGC"])
    assert a[6, 1] < -1.6 < 0 < b[6, 1] < 0.3
    assert min(a[5, 1], b[5, 1]) > 0.3
    assert np.linalg.norm(a[g.RING] - b[g.RING]) / np.sqrt(6) == pytest.approx(0.0005054, abs=1e-6)
    for i in range(5):
        neighbors = sorted(y if x == i else x for x, y in d["bonds"] if i in (x, y))

        def hand(p):
            return np.sign(np.linalg.det(p[neighbors[:3]] - p[neighbors[3]]))

        assert hand(a) * hand(b) == (-1 if i == 0 else 1)


def test_alignment_preserves_distances_and_orientation():
    d = payload()
    a, b = np.array(d["GLC"]), np.array(d["BGC"])
    beta = b[:, [1, 2, 0]] + [1, 3, 2]
    p, q = g.align(a, beta)
    assert np.allclose(p, a, atol=2e-6)
    assert np.allclose(q, b, atol=2e-6)

    def volume(x):
        return np.linalg.det(x[[1, 6, 10]] - x[0])

    for s in (-1, 1):
        orig = beta * [s, 1, 1]
        _, new = g.align(a, orig)
        assert volume(orig) == pytest.approx(volume(new))
        assert np.allclose(
            np.linalg.norm(orig - orig[:, None], axis=2), np.linalg.norm(new - new[:, None], axis=2)
        )
