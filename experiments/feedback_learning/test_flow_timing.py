# SPDX-License-Identifier: MIT
"""Closure of feasible kinetics, projection and equal-information controls."""

import json

import numpy as np
from scipy.optimize import minimize

import aggregate
import flow_bounds as fb
import flow_controls as fc
import flow_fit as ff
import flow_timing as ft
import flow_timing_model as tm


def fixture():
    theta = np.random.default_rng(6342).normal(size=14, scale=0.18)
    theta[-2] = 0
    box = fb.limits(theta)
    rows = ff.verify(theta, box)
    rate = rows["original"]["rate"][:, ff.TIMES]
    plasma = rows["original"]["glucose"][:, ff.TIMES]
    return ff.Fold(
        theta,
        box,
        1.0,
        rate,
        plasma,
        rows,
        {"glucose": np.stack((rate, plasma), axis=1)},
    )


def test_native_responses():
    f = fixture()
    for j, (n, m) in enumerate(tm.NATIVE):
        a, b = tm.transit(n, m)
        np.testing.assert_allclose(a, ff.model.BASIS[j], atol=1e-13)
        np.testing.assert_allclose(b, ff.model.MASS[j], atol=1e-12)
    for i in range(3):
        hulls = tm.models(f, i)
        source = np.stack((f.rate[i], f.plasma[i]))
        for h in hulls.values():
            weights = np.random.default_rng(393).dirichlet(np.ones(len(h.rate)))
            value, check = h.materialize(weights)
            assert check.max() < 1e-8
            ref = h.fit(value[:, ff.TIMES], True)[0]
            np.testing.assert_allclose(
                ref[:, ff.TIMES], value[:, ff.TIMES], rtol=0, atol=1e-7
            )
            ref = h.fit(source, True)[0]
            np.testing.assert_allclose(ref[:, tm.TIMES], source, rtol=0, atol=1e-7)


def test_direct_fit_no_late_information():
    rng = np.random.default_rng(5302)
    train = rng.uniform(0.1, 0.9, (11, 3, 2, 12))
    readout = np.array([0.55, 0.2, 0.4])
    y = tm.direct(train, readout)
    ref = fc.empirical(train[:, :, 0], readout)
    np.testing.assert_allclose(y[:, 0, 6:], ref["direct"], atol=1e-13)
    np.testing.assert_array_equal(y[:, 0, 5], readout)
    folds = [(fixture(), None)] * 12
    obs = np.concatenate([train, train[:1]], axis=0)
    a, checks = ft.solutions(folds, obs)
    assert max(checks) < 1e-8
    # Only the last evaluation block is perturbed. Its own predictions must be invariant.
    obs[-1, :, 1, :] += 4.0
    obs[-1, :, 0, 6:] += 0.2
    b, _ = ft.solutions(folds, obs)
    for k, v in a.items():
        np.testing.assert_array_equal(v[-1], b[k][-1])


def test_independent_continuous_optimization():
    hull = tm.routes(fixture(), 2, tm.EXTENDED)
    rng = np.random.default_rng(518)
    target = rng.uniform(size=(2, 12)) * tm.UNITS[:, None]
    for joint in (False, True):
        p = tm.features(target, joint)
        vertices = tm.features(hull.sampled(), joint)
        fit, check = hull.fit(target, joint)
        assert max(check) < 1e-8
        dist = ((tm.features(fit[:, tm.TIMES], joint) - p) ** 2).sum()
        x = np.full(len(hull.rate), 1 / len(hull.rate))
        result = minimize(
            lambda z, v=vertices, t=p: np.sum((z @ v - t) ** 2),
            x,
            method="SLSQP",
            jac=lambda z, v=vertices, t=p: 2 * v @ (z @ v - t),
            bounds=[(0, 1)] * len(x),
            constraints={"type": "eq", "fun": lambda z: z.sum() - 1},
            options={"ftol": 1e-10, "maxiter": 500},
        )
        assert result.success
        assert abs(dist - result.fun) < 1e-7


def test_flow_consistency():
    def read(name):
        return json.loads(aggregate.reference(name).read_text())

    lock = read("flow_fit")
    timing = read("flow_timing")
    ctrl = read("flow_controls")
    study = read("flow")
    assert timing["digest"] == aggregate.digest(lock)
    assert max(timing["maxima_in_trillionths"].values()) < 10000
    assert set(timing["forecast_digests"]) == set(timing["forecast_means"])
    for j, key in enumerate(("rate", "glucose")):
        for part in ("late", "all"):
            summary = timing["errors"][part][key]
            means = summary["mae"]
            field = "mae" if part == "all" else "late_mae"
            assert means["arm_mean"] == study["reference"][key]["arm_mean"][field]
            assert means["original"] == study["reference"][key]["glucose"][field]
            assert means["fixed_rate"] == means["fixed_joint"]
            if key == "glucose":
                assert means["fixed_joint"] == means["original"]
            for name, row in summary["expanded_joint_minus"].items():
                np.testing.assert_allclose(
                    row["mean"], means["expanded_joint"] - means[name], atol=2e-10
                )
                assert row["tied"] + row["worse"] + row["better"] == 12
        np.testing.assert_allclose(
            timing["reference_means"][j],
            timing["forecast_means"]["arm_mean"][j],
            atol=1e-12,
        )
    assert (
        timing["errors"]["late"]["rate"]["mae"]["direct"]
        == ctrl["comparison"]["70-120"]["mae"]["direct"]
    )
    hulls = timing["observation_to_hull"]
    assert (
        hulls["expanded"]["mean_squared_distance"]
        < hulls["native"]["mean_squared_distance"]
    )
    assert all(record["above_1e-8"] == 36 for record in hulls.values())
    assert timing["routes"] == [list(path) for path in tm.EXTENDED]
