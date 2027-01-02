# SPDX-License-Identifier: MIT
"""Synthetic time series, analytic controls and reproducible uncertainty checks."""

import numpy as np

import personal_fit as fit
import personal_score as metrics
import personal_swap as control
import personal_time as pt


def test_revision_clock():
    def row(minute, revision, value):
        return {
            "patientunitstayid": "1",
            "labname": "glucose",
            "labresultoffset": str(minute),
            "labresultrevisedoffset": str(revision),
            "labmeasurenamesystem": "mg/dL",
            "labmeasurenameinterface": "mg/dL",
            "labresult": value,
        }

    events = [
        row(23, 24, "95"),
        row(23, 360, "108"),
        row(23, 360, "102"),
        row(360, 360, "107"),
        row(1000, 1000, "undecoded"),
        row(15, 800, "undecoded"),
    ]
    assert pt.revisions(events, 360)[1]["Glucose"] == [(23, 95.0)]
    assert pt.revisions(events, 720)[1]["Glucose"] == [(23, 105.0), (360, 107.0)]


def test_exact_history_features():
    data = [
        [
            (0, 0, 4.0),
            (0, 29, 1.0),
            (0, 358, 3.0),
            (0, 360, 2.0),
            (3, 355, 8.0),
            (3, 1200, 8.0),
        ],
        [],
        [(6, 6, 77.0)],
    ]
    traces = pt.Draws.collect(data)
    static = np.array([[20, 1], [60, 0], [55, np.nan]])
    x = np.stack([traces.encode(static, stop) for stop in pt.MINUTES], axis=1)
    assert x.shape == (3, 4, 72)
    np.testing.assert_equal(x[0, 0, 2:12], [4, 3, 3, 1, 4, 3, -1, 358, 1, 2])
    np.testing.assert_equal(x[0, 1, 2:12], [4, 2, 2.5, 1, 4, 4, -2, 360, 359, -1])
    np.testing.assert_equal(pt.level(x)[:, 0, 0], [3, np.nan, np.nan])
    np.testing.assert_equal(x[2, 0, -10:], [77, 77, 77, 77, 77, 1, 0, 0, 353, np.nan])
    assert np.all(x[1, :, 7::10] == 0)
    assert pt.changed(x, 1).sum() == 1 and pt.changed(x, 1)[0, 0]
    assert not pt.changed(x, 2).any()
    assert pt.changed(x, 3).sum() == 1 and pt.changed(x, 3)[0, 3]
    for name in ("noise", "drop"):
        altered = traces.perturb(np.random.default_rng(631), np.ones(7), name)
        np.testing.assert_equal(altered.encode(static, 360), x[:, 0])


def test_discount_optimum():
    assert fit.trust(np.zeros(1), np.ones(1)) == 0
    assert fit.trust(np.array([1.0, -1.0]), np.array([0.2, -0.8])) == 0.2
    rng = np.random.default_rng(867)
    for n in (2, 7, 67):
        for _ in range(20):
            d = rng.normal(size=n)
            r = 0.6 * d + rng.normal(size=n)
            best = fit.trust(d, r)
            grid = np.r_[0.0, 1.0, (r / d).clip(0, 1)]
            assert 0 <= best <= 1
            objective = np.sum(abs(r[None, :] - grid[:, None] * d[None, :]), axis=1)
            np.testing.assert_allclose(
                abs(r - best * d).sum(), objective.min(), rtol=1e-12, atol=1e-12
            )


def test_update_uses_new_measurement_only():
    traces = pt.Draws.collect([[(0, 1, 4.0), (0, 500, 2.0), (0, 1398, 2.0)]])
    static = np.array([[25, 0]])
    x = np.stack([traces.encode(static, stop) for stop in pt.MINUTES], axis=1)
    adjusted = fit.online(x, np.full((3, 7), 0.5))
    np.testing.assert_allclose(
        [adjusted[f"step_{k}"][0, 0] for k in (12, 18, 24)], [3, 3, 2.5]
    )
    x[0, 2, 2:12] = x[0, 1, 2:12]
    x[0, 2, 10] += 360
    x[0, 2, 3] = 0.5
    assert pt.changed(x, 2)[0, 0]


def test_matching_and_swap_identity():
    x = np.zeros((10, 4, 72))
    x[:, 0, 0] = [38, 39, 22, 18, 66, 42, 43, 19, 22, 40]
    x[5:7, 0, 1] = 1
    x[9, 0, 1] = np.nan
    b = np.array([0.4, 1.3, 0.55, 0.4, 0.4, 0.5, 9, 0.9, 1.4, 1.4])
    ix, count = control.neighbors(x, np.ones(10, bool), b, 1.0)
    np.testing.assert_array_equal(ix, [[0, 3], [1, 8]])
    assert count == 4
    rng = np.random.default_rng(631)
    z = rng.normal(size=(32, 2))
    initial = rng.random((32, 2))
    d = z - initial
    own, _, _, gain = control.scores(initial, z, d)
    np.testing.assert_allclose(own, z, atol=1e-12)
    np.testing.assert_allclose(gain, (d[:, 0] - d[:, 1]) ** 2)


def test_calibration_and_pair_intervals():
    assert fit.rank90(np.arange(1, 20)) == 18
    with np.testing.assert_raises(ValueError):
        fit.rank90(np.arange(8))
    example = metrics.uncertainty(np.array([-4.0, -2, 0, 2, 4]), np.full(5, 2.0))
    np.testing.assert_equal(example["coverage"], [0, 1, 1, 1, 0])
    np.testing.assert_equal(example["score"], [44, 4, 4, 4, 44])
    rng = np.random.default_rng(66)
    n = 80
    mask = rng.random((n, 7)) > 0.45
    errors = rng.normal(size=mask.shape)
    scales = np.arange(1, 8)
    active = mask.any(1)
    sample = metrics.changes({"diff": errors}, mask, scales, repeats=200)["diff"]
    ix = np.random.default_rng(control.SEED).integers(
        0, active.sum(), (200, active.sum())
    )
    avg = np.nanmean(np.where(mask, errors / scales, np.nan)[active][ix], axis=1).mean(
        1
    )
    np.testing.assert_allclose(sample["ci95"], np.quantile(avg, [0.025, 0.975]))


def test_training_subsets():
    last = np.zeros(3994, bool)
    for _, n, mask in fit.nested(3994):
        if n > fit.SIZES[0]:
            assert not np.any(last & ~mask)
        assert mask.sum() == n
        last = mask
