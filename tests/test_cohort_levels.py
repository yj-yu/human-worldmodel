"""Analytic and artificial examples only. No archived observations."""

import math
from statistics import NormalDist

import numpy as np
import pytest

from human_worldmodel.trials import levels as m
from tools.evidence import cohort_levels as study


def test_residual_cdf_and_one_path_predictive_interval():
    z = np.linspace(-12, 12, 10001)
    np.testing.assert_allclose(
        m.normal(z), [NormalDist().cdf(v) for v in z], atol=8e-8, rtol=0
    )
    path = np.array([[170.0, 85.0, 66.0, 46.0, 27.0, 12.0]])
    a = m.condition(path, [110, 56], source="both")
    assert a.effective == 1
    np.testing.assert_allclose(a.point, path[0, 2:])
    k = NormalDist().inv_cdf(0.9) * math.sqrt(m.VARIANCE)
    np.testing.assert_allclose(
        a.reading_interval(), path[:, 2:] * np.exp([[-k], [k]]), rtol=2e-7
    )


def test_conditional_path_mixture_uses_only_allowed_samples():
    grid = np.array(
        [
            [150, 75, 54, 45, 35, 28],
            [200, 60, 47, 34, 29, 21],
            [115, 57, 42, 35, 31, 11],
        ],
        float,
    )
    profile = m.condition(grid, [72.1], source="latest")
    w = np.exp(-(np.log(72.1 / grid[:, 1]) ** 2) / (2 * m.VARIANCE))
    w /= w.sum()
    np.testing.assert_allclose(profile.weights, w)
    assert profile.effective == pytest.approx(1 / (w @ w))
    expected = np.prod(grid[:, 2:] ** w[:, None], axis=0)
    np.testing.assert_allclose(profile.point, expected)
    a = m.condition(grid * 0.6, [72.1 * 0.6], source="latest")
    np.testing.assert_allclose(a.weights, w)
    np.testing.assert_allclose(a.reading_interval(), profile.reading_interval() * 0.6)
    for i, level in enumerate(profile.reading_interval()):
        for l, draws in zip(level, grid[:, 2:].T, strict=True):
            c = sum(
                v * NormalDist(math.log(x), profile.sigma).cdf(math.log(l))
                for v, x in zip(w, draws, strict=True)
            )
            assert c == pytest.approx((0.1, 0.9)[i], abs=3e-7)
    for source, values in [
        ("prior", [60]),
        ("both", [130]),
        ("both", [110, 70, 30]),
        ("bad", []),
        ("early", [0]),
        ("early", [float("nan")]),
        ("early", [-3]),
        ("latest", [True]),
    ]:
        with pytest.raises(ValueError):
            m.condition(grid, values, source=source)
    for bad in (grid[:, :4], grid * 0, np.tile(np.nan, grid.shape)):
        with pytest.raises(ValueError):
            m.condition(bad)
    for v in (0, -1, True, 0.00001):
        with pytest.raises(ValueError):
            m.condition(grid, variance=v)


def test_profile_invariance_to_labels_and_response_only_inputs():
    profile = {"age": 20, "female": True, "bmi": 22, "egfr": 97}

    def curve(**kw):
        return m.paths(m.profile_bank({**profile, **kw}, n=48))

    assert curve().shape == (48, 6)
    np.testing.assert_array_equal(
        curve(), curve(group="demo", duration=9, fpg=123, a1c=9)
    )
    assert not np.allclose(curve(), curve(female=False))
    assert not np.allclose(curve(), curve(egfr=41))
    assert np.all(curve() > 0)
    np.testing.assert_array_equal(m.innovations(n=64)[:48], m.innovations(n=48))
    assert not np.any(m.innovations(n=64)[:, 3:])


def test_transfer_stress_and_healthy_numerical_refinement():
    study.frozen()
    assert study.bank(n=16).shape == (16, 6)
    for bad in (2, 7, 0):
        with pytest.raises(ValueError):
            study.bank(n=bad)
    grid = study.bank(n=128)
    grid2 = study.bank(n=128, sex=True)
    np.testing.assert_allclose(grid[2::4], grid2[2::4])
    assert not np.allclose(grid[::4], grid2[::4])
    np.testing.assert_allclose(
        study.healthy_shape(), study.healthy_shape(points=256), rtol=2e-10
    )
    # Integral of a first-order model convolved with gamma input is dose/CL.
    t = np.linspace(0.001, 260, 4001)
    v = study.healthy_shape(times=t)
    assert v.min() > 0
    area = np.sum((v[1:] + v[:-1]) * 0.5 * np.diff(t))
    assert area == pytest.approx(10000 / 8.21, rel=3e-6)


def test_separate_inputs_scaling_and_period_group():
    x = study.bank(n=16)[:, :2].copy()
    prior = study.bank(n=64, seed=7)
    gold = study.predict(x, prior)[0]
    x[0, 0] += 35.0
    changed = study.predict(x, prior)[0]
    for k in ("prior", "healthy", "healthy6", "scale6", "hold", "latest"):
        np.testing.assert_array_equal(gold[k], changed[k])
    for k in ("early", "both", "scale26"):
        assert not np.allclose(gold[k][0], changed[k][0])
        np.testing.assert_array_equal(gold[k][1:], changed[k][1:])
    np.testing.assert_allclose(
        np.log(changed["common"][0]), np.log(changed["both"]).mean(axis=0)
    )
    with pytest.raises(ValueError):
        study.predict(np.tile(10.0, (16, 6)), prior)


def test_aggregate_denominators_and_reassignment():
    toy = study.bank(n=16, seed=4)
    x, y = toy[:, :2], toy[:, 2:]
    pred, limits, sizes = study.predict(x, study.bank(n=64), intervals=True)
    q = study.period_summary(x, y, pred, limits, sizes)
    for k in ("both", "prior", "latest"):
        v = q["all"]["readings"][k]
        assert v["covered"] + v["below"] + v["above"] == v["n"] == 64
        assert sum(b["readings"][k]["n"] for b in q["by_hour"].values()) == 64
    for block in (q["unpaired"], *q["all"]["point"].values()):
        assert block["rms_log"] ** 2 == pytest.approx(
            block["log_bias_sq"] + block["log_variance"]
        )
    truth = np.mean(
        [
            study.score(pred["both"], np.roll(y, i, axis=0))["rms_log"] ** 2
            for i in range(16)
        ]
    )
    assert q["unpaired"]["rms_log"] ** 2 == pytest.approx(truth)
    merged = study.pool([q["all"]["readings"]] * 2)
    assert (
        merged["both"]["n"] == 128
        and merged["both"]["coverage"] == q["all"]["readings"]["both"]["coverage"]
    )


def test_requires_every_planned_control_and_both_periods():
    def fixture(v):
        return {"both": {"rms_log": v}, **{k: {"rms_log": 0.5} for k in study.CONTROLS}}

    a, b = fixture(0.1), fixture(0.2)
    assert study.gate(study.pool([a, b]), [a, b])
    b["prior"]["rms_log"] = 0.2
    assert not study.gate(study.pool([a, b]), [a, b])
    b = fixture(0.2)
    for k in study.CONTROLS:
        c = study.pool([a, b])
        c[k]["rms_log"] = c["both"]["rms_log"]
        assert not study.gate(c, [a, b])


def test_first_result_and_time_specific_calibration_failure_stay_visible():
    locked = study.read()
    assert locked["visits"] == 16
    q = locked["primary"]
    assert set(q["periods"]) == {"evening", "morning"}
    assert q["passes"] is False
    assert q["point"]["both"]["rms_log"] > q["point"]["prior"]["rms_log"]
    assert (
        q["point"]["scale6"]["mae"]
        < q["point"]["both"]["mae"]
        < q["point"]["prior"]["mae"]
    )
    assert (
        q["point"]["both"]["rms_log"]
        < q["point"]["common"]["rms_log"]
        < q["unpaired"]["rms_log"]
    )
    assert q["readings"]["both"]["covered"] == 95
    assert q["by_hour"]["24"]["readings"]["both"]["below"] == 24
    for v in q["point"].values():
        assert v["rms_log"] ** 2 == pytest.approx(
            v["log_variance"] + v["log_bias_sq"], abs=3e-7
        )
    for stat in q["periods"].values():
        for key, band in stat["all"]["readings"].items():
            assert (
                sum(h["readings"][key]["covered"] for h in stat["by_hour"].values())
                == band["covered"]
            )
        assert stat["effective"]["both"]["median"] > 9000
    assert {k for k, v in locked["sensitivity"].items() if v["passes"]} == {"wide"}
