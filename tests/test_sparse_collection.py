"""Synthetic profiles only. No source workbooks required."""

import hashlib

import numpy as np
import pytest

from tools.evidence import sparse_collection as s
from tools.evidence import sparse_collection_fit as fit


def test_study_chords_and_transit():
    # Replay the exact endpoints used in collection_study.cjs (factor 18.0182).
    assert s.mass([90.091, 99.1001], [0, 120]) == pytest.approx(4.070649, abs=5.1e-7)
    assert s.mass([90.091, 210, 99.1001], [0, 60, 120]) == pytest.approx(
        22.435363, abs=5.1e-7
    )
    # Here we use 18.0156 per mmol/L, as in the imported workbooks.
    assert s.mass([90.078, 99.0858], [0, 120]) == pytest.approx(
        0.00036 * (90.078 * 120 + 0.5 * 115**2 * 9.0078 / 120)
    )
    assert s.mass([110, 110, 800], [0, 115, 120]) == pytest.approx(
        120 * 0.0003 * 1.2 * 110
    )
    assert s.mass([213, 213], [0, 120]) == pytest.approx(120 * s.loss(213.0, 213.0))
    assert s.mass([110, 190], [0, 120], trace=0) == 0
    a = [93, 204, 356, 238, 110]
    assert s.mass(a, delay=0, filtration=180) == pytest.approx(1.5 * s.mass(a, delay=0))
    assert s.mass(a) == pytest.approx(
        0.75 * s.mass(a, trace=0) + 0.25 * s.mass(a, trace=0.12)
    )


def test_fractional_cones_and_truncation_against_midpoints():
    for row, v in (
        ([3.0, 3, 3, 3, 3], 0),
        ([0, 13, 27, 20, 4], 2.2),
        ([156, 228, 308, 263, 209], 3.11),
        ([143, 233, 157, 172, 259], 3.0),
        ([88, 99, 170, 252, 165], 3),
    ):
        # The envelope at continuous t is also the intersection of bounds from ALL observations.
        t = (np.arange(230000) + 0.5) / 2000
        radius = v * np.abs(t[:, None] - s.CLOCK)
        a = np.maximum(0, np.max(row - radius, axis=1))
        b = np.min(row + radius, axis=1)
        expected = []
        for path in (a, b):
            mean = 33700 / 139
            width = 2 * (mean - 190)
            g = np.r_[np.full(10000, row[0]), path]
            overflow = np.where(
                g > 190 + width, g - mean, np.maximum(g - 190, 0) ** 2 / (2 * width)
            )
            expected.append(144 * np.mean(overflow + 0.0003 * (g - overflow)))
        assert s.envelope(row, v) == pytest.approx(expected, abs=1.5e-6)


def test_envelope_sharpness_monotone_and_infeasible():
    rng = np.random.default_rng(34124)
    g = rng.uniform(1, 350, (80, 5))
    v = np.max(abs(np.diff(g)), axis=1) / 30
    lo, hi = s.envelope(g, v).T
    l2, h2 = s.envelope(g, 2 * v).T
    assert np.all(
        (l2 <= lo + 1e-9)
        & (lo <= s.mass(g) + 1e-9)
        & (hi >= s.mass(g) - 1e-9)
        & (h2 >= hi - 1e-9)
    )
    with pytest.raises(ValueError):
        s.envelope(g, v - 0.01)
    for vals, t in (
        ([1, 2, 3], [0, 0, 120]),
        ([1, 2], [10, 120]),
        ([0, -1], [0, 120]),
        ([np.nan, 99], [0, 120]),
    ):
        with pytest.raises(ValueError):
            s.mass(vals, t)


def test_normal_rule_and_hidden_covariance():
    z, w = s.product_rule(3, 9)
    assert w.sum() == pytest.approx(1)
    assert (z.T * w) @ z == pytest.approx(np.eye(3), abs=1e-12)
    assert w @ (z**4) == pytest.approx([3, 3, 3])
    rng = np.random.default_rng(19067)
    g = rng.normal([94, 165, 157, 131, 109], [6, 30, 26, 21, 24], (36, 5))
    for key, idx in s.VISIBLE.items():
        model = s.train(key, g)
        paths, mg = model.predict(g[:, idx])
        for v in paths.values():
            np.testing.assert_array_equal(v[:, idx], g[:, idx])
        assert np.all(mg["average"] >= mg["ridge"] - 2e-10)  # convex response
        assert np.all((mg["low"] <= mg["median"]) & (mg["median"] <= mg["high"]))
        lines = paths["line"]
        np.testing.assert_allclose(
            s.mass(lines), s.mass(g[:, idx], np.array(s.CLOCK)[list(idx)])
        )
        for row, values in zip(g, lines, strict=True):
            np.testing.assert_allclose(values, np.interp(range(5), idx, row[list(idx)]))
        with pytest.raises(ValueError):
            model.predict(g)
        with pytest.raises(ValueError):
            model.predict(np.full((1, len(idx)), np.nan))
        # Independently refit the conditional errors with augmented least squares.
        errors = []
        for i in range(len(g)):
            use = np.arange(len(g)) != i
            x = g[:, idx]
            z = (x - x[use].mean(0)) / x[use].std(0)
            a = np.column_stack((np.ones(len(g)), z))
            reg = np.diag([0] + [np.sqrt(0.10 * use.sum())] * len(idx))
            r = (g - lines)[:, model.hidden]
            beta = np.linalg.lstsq(
                np.vstack((a[use], reg)),
                np.vstack((r[use], np.zeros((len(reg), len(model.hidden))))),
                rcond=None,
            )[0]
            errors.append(r[i] - a[i] @ beta)
        e = np.asarray(errors)
        np.testing.assert_allclose(
            model.chol @ model.chol.T, e.T @ e / len(e), rtol=1e-9
        )


def test_fixed_models_accept_visible_draws_only():
    assert (
        hashlib.sha256(fit.OUTPUT.read_bytes()).hexdigest()
        == "36772ec404a9c285ec5ecbc19a743da956703a9d52263b134a1a95313bc0f62a"
    )
    for m in fit.read().values():
        g = np.array([[89, 142, 210, 164, 105]], float)
        paths, mg = m.predict(g[:, m.shown])
        g[:, m.hidden] = np.nan
        again, mg2 = m.predict(g[:, m.shown])
        np.testing.assert_equal(paths, again)
        np.testing.assert_equal(mg, mg2)
        assert mg["high"] >= mg["low"] > 0
