"""Onset optimization and an independent convexity check on synthetic data."""

import json

import numpy as np
import pytest

from tools.evidence import bed_alignment as a
from tools.evidence import bed_alignment_check as audit


def law(lo, hi, weight):
    return a.Mixture(*[np.array(x, dtype=float) for x in (lo, hi, weight)])


def test_quantile_jumps_zero_slopes_and_translations():
    knots = np.array([0, 0.25, 0.5, 1])
    x = np.arange(7)
    f = [0, 0, 0.5, 0.5, 0.5, 1, 1]
    assert np.array_equal(a.inverse(x, f, knots), [[1, 1.5, 4], [1.5, 2, 5]])
    with pytest.raises(ValueError, match="knot"):
        a.inverse(x, f, [0, 1])
    with pytest.raises(ValueError, match="linear CDF"):
        a.inverse(x, [0, 0, 0.6, 0.5, 0.5, 1, 1], knots)
    # A pure lag creates one point mass. Equal shifts of the two
    # input curves cannot change the result.
    for offset in (-20, 0, 5):
        m = a.Mixture.residual(x + offset, f, x + offset + 2, f)
        assert m.mean() == 2
        p = m.polynomial()
        assert len(p.x) == 1
        assert p.low[-1] == 0
        assert np.array_equal(p([-10, 1, 2, 3]), [12, 1, 0, 1])
        with pytest.raises(ValueError, match="Unbounded"):
            p.extrema()
        with pytest.raises(ValueError, match="radius"):
            p.extrema(-1)


def test_chords_contain_interior_turns_and_tails():
    # A uniform [-1,1] versus an atom at .2. Moving the atom into the
    # middle generates a strict internal maximum of the opposite sign.
    m = law([-1, 0.2], [1, 0.2], [1, -1])
    p = m.polynomial()
    assert p.extrema() == pytest.approx([-0.2, 0.52])
    assert p.extrema(0.1) == pytest.approx([0.205, 0.405])
    assert p.extrema(0) == pytest.approx([0.3, 0.3])
    # Difference between a uniform on [-.7,.9] and two atoms.
    # The minimum occurs where the CDF equals .45, not at a knot.
    q = law([-0.7, -1, 1], [0.9, -1, 1], [1, -0.45, -0.55]).polynomial()
    assert any(abs(v - 0.02) < 1e-13 for v in q.candidates)
    assert q.low[-1] == pytest.approx(q(0.02))
    assert abs(q(-100)) < 1e-12 and abs(q(100)) < 1e-12


def test_narrow_components_and_coincident_knots():
    m = law([0, -1, 0, 0], [1e-14, 1, 1e-14, 0], [0.2, 0.3, 0.1, 0.4])
    curve = m.polynomial()
    q = np.array([-5, -1, -1e-13, 0, 0.1, 0.99, 1.5])
    expected = 0.7 * abs(q) + 0.3 * np.where(abs(q) < 1, (q * q + 1) * 0.5, abs(q))
    np.testing.assert_allclose(curve(q), expected, atol=2e-14, rtol=0)
    same = a.Mixture.combine([(m, 1), (m, -1)]).polynomial()
    assert same.extrema() == pytest.approx([0, 0])
    assert a.envelope([same])["radius_s"] == 0


def test_independent_offsets_can_change_the_conclusion():
    # Revised is perfectly centered. Old shifts are opposite. At a shared
    # shift the average reaches zero only at radius 1. Per item, at .5.
    m = law([0, -1], [0, -1], [1, -1])
    n = law([0, 1], [0, 1], [1, -1])
    curves = [v.polynomial() for v in (m, n)]
    shared = a.Mixture.combine([(m, 0.5), (n, 0.5)]).polynomial()
    assert a.envelope(curves)["radius_s"] == pytest.approx(0.5)
    assert a.envelope([shared])["radius_s"] == pytest.approx(1)
    assert a.envelope(curves)["unrestricted"] == pytest.approx([-1, 1])
    assert a.envelope([shared])["unrestricted"] == pytest.approx([-1, 0])


def test_dense_checks_against_time_integration_and_neighbouring_secants():
    rng = np.random.default_rng(735)

    def random_curve():
        t = np.r_[0, np.cumsum(rng.uniform(0.05, 0.6, 12))]
        c = np.r_[0, np.cumsum(rng.integers(0, 5, size=12))]
        return t, c / c[-1]

    h = 0.01
    offsets = np.arange(-121, 122) * h
    for _ in range(7):
        y, g = random_curve()
        losses = []
        laws = []
        for _ in range(2):
            x, f = random_curve()
            m = a.Mixture.residual(x, f, y, g)
            actual = np.array([a.render.distances(x + t, f, y, g)[0] for t in offsets])
            np.testing.assert_allclose(
                m.polynomial()(offsets), actual, rtol=0, atol=2e-12
            )
            losses.append(actual)
            laws.append(m)
        q = a.Mixture.combine([(laws[1], 1), (laws[0], -1)]).polynomial()
        for r in (0.02, 0.2, 0.8, 1.2):
            i = np.abs(offsets) <= r + h + 1e-10
            lo, hi = audit.bounds(losses[0][i], losses[1][i], h)
            lower, upper = q.extrema(r)
            grid = losses[1][i][1:-1] - losses[0][i][1:-1]
            assert lo - 1e-11 <= upper <= hi + 1e-11
            assert grid.min() - h - 1e-11 <= lower <= grid.min() + 1e-11
            assert grid.max() <= upper + 1e-11
        assert q.extrema()[1] >= -1e-11
    with pytest.raises(ArithmeticError, match="convex"):
        audit.bounds(np.array([0, 2, 0, 1]), np.zeros(4), 1.0)


def test_aggregate_snapshots_share_the_confirmed_millisecond_brackets():
    report = json.loads(a.OUTPUT.read_text())
    original = json.loads(a.render.OUTPUT.read_text())
    check = json.loads(audit.CHECK.read_text())
    for mode, group in report.items():
        assert group["aligned"]["direct"] == original[mode]["revised_minus_direct"]
        assert group["by_bout"]["radius_s"] <= group["one_shift"]["radius_s"]
        for key in ("by_bout", "one_shift"):
            cert = check[mode][key]
            assert cert["below_upper_ms"] < 0 < cert["above_lower_ms"]
            assert cert["below_ms"] < group[key]["radius_s"] * 1000 < cert["above_ms"]
            assert cert["above_ms"] == cert["below_ms"] + 1
            assert group["triangle_radius_s"] <= group[key]["radius_s"]
            data = np.array(group[key]["bounds"])
            assert np.all(np.diff(data[:, 1]) <= 0)
            assert np.all(np.diff(data[:, 2]) >= 0)
        assert (
            group["optimal"]["revised"]["both"] <= group["centroid"]["revised"]["both"]
        )
        assert group["optimal"]["direct"]["both"] <= group["centroid"]["direct"]["both"]
