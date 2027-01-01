"""Regression and separation tests for a small mixture of fed trajectories."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_stack as a
from tools.evidence import exposure_stack_fit as training

FIT = json.loads(training.OUT.read_text())


def test_simplex_optimality_including_faces():
    # Direct first-order optimality test, independent of the face solver.
    rng = np.random.default_rng(9132)
    for _ in range(12):
        v = rng.normal(size=(8, 5))
        y = rng.normal(size=8)
        h = v.T @ v + 0.02 * np.eye(5)
        b = v.T @ y
        x = a.simple(h, b)
        assert x.min() >= 0 and x.sum() == pytest.approx(1.0)
        derivative = h @ x - b
        assert np.all(derivative >= derivative @ x - 1e-8)
        assert np.max(abs(derivative[x > 0] - derivative @ x)) < 1.0e-8
    with pytest.raises(ValueError):
        a.simple(np.full((5, 5), np.nan), np.ones(5))


def test_each_variant_routes_nonnegative_mass_and_limits():
    for _, p, _ in a.model.w.prior("fed", 1):
        for k in a.NAMES:
            q = a.modify(p, k)
            s = q.disposition()
            assert q.absorbed == p.absorbed and q.ka == p.ka and q.transit == p.transit
            assert s["other_loss"] + s["excluded"] + s["first_loss"] + s[
                "urine"
            ] == pytest.approx(1)
            if k == "release":
                assert q == p
            if k == "capacity":
                assert q.disposition() == p.disposition()
            if k in ("faster", "rapid"):
                assert s["auc"] < p.disposition()["auc"]
            if k == "slower":
                assert s["auc"] > p.disposition()["auc"]


def test_group_balance_and_no_contribution_from_an_omitted_publication():
    names = set(FIT["features"]["4"])
    assert names == set(a.d.PRIMARY) | set(training.EXTRA) and "chen" not in names
    assert len(FIT["grid"]) == len(a.GRID)
    assert (
        min(FIT["grid"], key=lambda z: z["blend"])["window"]
        == FIT["settings"]["blend"][0]
    )
    assert (
        FIT["pooled"]["4"]["scale"]["normalized"]
        < FIT["pooled"]["4"]["blend"]["normalized"]
    )
    for key, row in FIT["validation"].items():
        for c, ec in row["errors"].items():
            bank = FIT["features"][c]
            settings = row["settings"]["blend"]
            weights, _, _ = a.fit(
                [v for n, v in bank.items() if n != key],
                np.array(bank[key]["early"]),
                *settings,
            )
            np.testing.assert_allclose(weights, ec["weights"], atol=1.0e-7)
            assert abs(np.sum(weights) - 1) < 1e-9
            assert len(bank[key]["early"]) == a.CUTS.index(int(c)) + 1
            assert set(bank[key]) == {"early", "gram", "rhs"}
    x = FIT["validation"]["fixed"]["errors"]["4"]
    assert x["blend"]["normalized"] > x["original"]["normalized"]


def test_prediction_respects_units_outside_support_and_the_clock():
    obs = [57.0, 98.0, 72.0]
    clock = (0.0, 1.0, 2.0, 4.0, 6.0, 10.0, 24.0)
    x = a.estimate(FIT, 10, obs, clock, 1, order=1)
    z = a.estimate(FIT, 25, [v * 2.5 for v in obs], clock, 1, order=1)
    np.testing.assert_allclose(x["weights"], z["weights"], atol=1e-9)
    np.testing.assert_allclose(x["cp"]["blend"] * 2.5, z["cp"]["blend"], atol=1e-9)
    assert x["residual"] < 1e-6 and z["residual"] < 1e-6
    assert np.all((x["low"] >= 0) & (x["high"] >= x["low"]))
    assert x["parent"][0] == 0 and x["parent"][-1] < 10
    assert np.all(np.diff(x["parent"]) >= 0)
    assert np.all(
        x["cp"]["blend"] <= np.maximum.reduce([x["cp"][k] for k in a.NAMES]) + 1.0e-9
    )
    y = a.estimate(FIT, 10, obs, (6.0, 24.0), 1, order=1)
    np.testing.assert_allclose(x["cp"]["blend"][[4, -1]], y["cp"]["blend"])
    unknown = a.estimate(FIT, 10, [0.01], clock, 1, order=1)
    np.testing.assert_allclose(unknown["weights"], a.CENTRE)
    for h in ([], [np.nan], [False], [5.0, -1.0], [1.0, 2.0, 3.0, 4.0]):
        with pytest.raises(ValueError):
            a.estimate(FIT, 10, h, clock, 1, order=1)
    for e in (0, 2, 6):
        with pytest.raises(ValueError):
            a.estimate(FIT, 10, [10.0], clock, e, order=1)
