"""Synthetic tests and aggregate checks for the imaging study."""

import json

import numpy as np
import pytest

from tools.evidence import gallbladder as g
from tools.evidence import gallbladder_pairs as pairs
from tools.evidence import gallbladder_study as report


def reference(model, f, t, scale):
    # Independent continuous solution: integrate the saturating term exactly
    # first and then the scalar recovery source by Gaussian quadrature.
    v, w = np.polynomial.legendre.leggauss(72)
    u = max(0.0, t - model.delay)

    def area(x):
        return model.recovery * x + scale * model.contraction * model.tau * np.log(
            (model.half + f) / (model.half + f * np.exp(-x / model.tau))
        )

    end = area(u)
    return 100 * (
        1.0
        - np.exp(-end)
        - model.recovery * (u / 2) * np.dot(w, np.exp(area((1 + v) * u / 2) - end))
    )


@pytest.mark.parametrize(
    "f,scale",
    [
        (0.0, 1.0),
        (0.01, 0.25),
        (2.5, 1.0),
        (9.0, 6.0),
        (10.48, 1.0),
        (12.0, 2.0),
        (88.0, 0.0),
    ],
)
def test_independent_integrating_factor(f, scale):
    model = g.load()
    t = [0.0, 1.0, 2.5, 3.0, 5.0, 30.0, 45.0, 67.5, 120.0, 180.0]
    expected = [reference(model, f, s, scale) for s in t]
    np.testing.assert_allclose(
        model.drop(f, t, scale)[0], expected, atol=0.0005, rtol=0
    )


def test_signs_saturation_recovery_fit_and_controls():
    m = g.load()
    f = [0.0, 1.5, 3.5, 6.5, 10.0, 90.0]
    a = m.drop(f, np.arange(181))
    assert np.isfinite(a).all() and np.min(a) >= 0 and np.max(a) < 100
    np.testing.assert_allclose(a[0], 0.0, atol=1e-10)
    assert np.all(a[:, :3] == 0)
    assert (np.diff(a[:, 3:], axis=0) > 0).all()
    assert np.all(a[1:, -1] < a[1:, 90])
    target = m.drop([4.0, 9.0, 12.0], 45, [0.1, 1.2, 3.5]).ravel()
    scales, errors = m.calibrate([4.0, 9.0, 12.0], 18.0, 18 * (1 - target * 0.01))
    np.testing.assert_allclose(scales, [0.1, 1.2, 3.5], atol=1e-10)
    np.testing.assert_allclose(errors, 0, atol=1e-10)
    scales, errors = m.calibrate([0, 10, 10], 20, [14, 21, 1])
    np.testing.assert_allclose(scales, [1.0, 0.0, 6.0], atol=1e-10)
    assert errors[0] < 0 and errors[1] > 0 and errors[2] < 0


@pytest.mark.parametrize(
    "args",
    [
        (-1.0, 45.0),
        (4.0, 0.75),
        (4.0, -3),
        (1.0, 190),
        (np.nan, 60),
        (2.0, 4.0, 6.1),
        (4.0, [], 0.0),
        (1.0, 0.0, np.inf),
        ([1, 2], [2, 3], [1, 2, 3]),
    ],
)
def test_no_invalid_measurements(args):
    with pytest.raises(ValueError):
        g.load().drop(*args)


def test_later_readings_score_only():
    m = g.load()
    v = 21.0 * (1 - m.drop([12] * 3, g.BARI_CLOCK, [0.7, 1.0, 2.0]) / 100)
    ref = report.bari(m, v)
    v[:, g.BARI_CLOCK > 45] *= 0.62
    out = report.bari(m, v)
    for key in g.NAMES:
        assert ref["arms"][key]["scale"] == out["arms"][key]["scale"]
    assert ref["heldPp"]["update"] < 1e-9 and out["heldPp"]["update"] > 1.0


def test_control_ridge_and_loo_cannot_see_held_out_target():
    rng = np.random.default_rng(985)
    train = rng.uniform(8.0, 28.0, (22, 6))
    train[:, 3] = 1.0
    train[:, 5] = train[:, 0] * 0.6 + rng.normal(size=len(train))
    pred = pairs.loo(train, 0.55)
    # A constant column and a bootstrap sample with repeated observations.
    np.testing.assert_allclose(pred[:, 3], pred[:, 4], rtol=1e-13)
    sample = train[4, :5].copy()
    train[4, 5] += 400.0
    np.testing.assert_allclose(pred[4], pairs.loo(train, 0.55)[4], rtol=1.0e-13)
    for i in (0, 3, 4):
        assert (
            abs(pairs.predict(train[[0] * 11], [sample], 0.55)[0, i] - train[0, 5])
            < 1.0e-11
        )
    with pytest.raises(ValueError):
        pairs.predict(train, train, 0.55)


def test_frozen_summaries_and_negative_transfer_are_reproduced():
    x = json.loads(g.FIT.read_text())
    assert x["plan"] == g.PLAN
    scores = x["fold"]["maePp"]
    for k, v in scores.items():
        assert np.mean([r[k] for r in x["fold"]["byDose"]]) == pytest.approx(v)
    assert scores["mean"] - scores["dose"] > 2
    errors = x["bari"]["heldPp"]
    assert errors["carry"] > errors["update"] > errors["blind"]
    groups = x["pairs"]
    assert (
        groups["control"]["n"] + groups["transfer"]["n"]
        == groups["audit"]["completePairs"]
        == 106
    )
    assert groups["mriDropPct"] == pytest.approx(
        g.load().drop(pairs.FAT, 45)[0, 0], abs=2e-5
    )
    effects = groups["vsFraction"]["ridge"]
    assert effects["ciMl"][0] < 0 < effects["ciMl"][1] and effects["meanMl"] > 0
    assert groups["audit"]["fractionMismatch"] == 0
    assert all(
        set(v) == {"delay", "tau", "half", "recovery", "contraction"}
        for v in x["nearModels"]
    )
    # Only summary coefficients and checks may ship.
    assert all(
        s not in g.FIT.read_text().lower()
        for s in [
            "participants",
            "workbook",
            "patient",
            "ids",
            "rows",
            "names",
            "record_id",
        ]
    )
