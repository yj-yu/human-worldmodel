"""No exposure of future outcomes in the sequential surface."""

import json

import numpy as np
import pytest

from tools.evidence import gallbladder as g
from tools.evidence import gallbladder_bank as b
from tools.evidence import gallbladder_transfer as study


def test_scenario_preserves_state_and_analytic_memory():
    m = g.load()
    t = np.arange(0, 121, 5)
    trial = b.Trial(m, 13.0, t, 60)
    assert trial.path.shape == (495, 14)
    np.testing.assert_allclose(
        trial.path[trial.nominal], m.drop(13, trial.times)[0], atol=1e-11
    )
    prior = trial.base[:2].copy()
    ref = trial.forecast(prior)
    assert ref.scale == pytest.approx(1.0)
    np.testing.assert_allclose(ref.estimates["reset"], ref.estimates["frozen"])
    np.testing.assert_allclose(ref.estimates["scale"], ref.estimates["frozen"])
    # Independent integral of r+c*z/(K+z) over the new interval.
    times = t[trial.held]
    z60 = 13 * np.exp(-(60 - m.delay) / m.tau)
    z = 13 * np.exp(-(times - m.delay) / m.tau)
    factor = np.exp(
        -m.recovery * (times - 60)
        - m.contraction * m.tau * np.log((m.half + z60) / (m.half + z))
    )
    corr = trial.forecast(prior + [0.0, 5.0])
    np.testing.assert_allclose(
        corr.estimates["reset"] - ref.estimates["reset"], 5 * factor, atol=4e-6
    )


def test_screen_out_hidden_observations():
    m = g.load()
    t = np.arange(10, 91, 10)
    study1 = b.Trial(m, 2.6, t, 30)
    assert study1.times.tolist() == [10, 30, 40, 50, 60]
    y = m.drop(2.6, t)[0]
    x = study1.forecast(y[study1.given])
    y[study1.held] += 20
    s = study1.forecast(y[study1.given] + [15.0, 0.0])
    for k in b.ESTIMATORS[:-1]:
        np.testing.assert_array_equal(s.estimates[k], x.estimates[k])
    assert np.max(abs(s.estimates["both"] - x.estimates["both"])) > 0.01
    with pytest.raises(ValueError):
        study1.forecast(y)
    with pytest.raises(ValueError):
        study1.forecast([10.0, np.nan])
    with pytest.raises(ValueError):
        study1.forecast([10.0, 25.0], sd=0.0)


@pytest.mark.parametrize("f,cut,shift", [(2.6, 30, -5), (13.0, 60, 5), (23.7, 60, 0)])
def test_weights_stay_finite_and_model_can_report_infeasible(f, cut, shift):
    m = g.load()
    study1 = b.Trial(m, f, np.arange(0, 121, 5), cut, shift)
    x = study1.forecast([81.0, -4.0], 2.0)
    assert x.residual_pp > 3.9 and x.scale < 1e-10
    assert 1.0 <= x.effective <= 495
    assert np.isfinite(list(x.estimates.values())).all()
    assert (study1.remain <= 1).all() and (study1.remain > 0).all()
    assert x.estimates["both"].max() <= 100 and x.estimates["both"].min() >= -4.00001


def test_both_did_not_pass_aggregate_criterion():
    result = json.loads(study.OUTPUT.read_text())
    assert result["plan"] == b.FOLLOW and result["members"] == 495
    r = result["primary"]
    for k in b.ESTIMATORS:
        assert np.mean([s["mae"][k] for s in r["studies"].values()]) == pytest.approx(
            r["mae"][k]
        )
    assert 0 < r["mae"]["scale"] - r["mae"]["both"] < 2
    wins = [
        s["mae"]["both"] < min(s["mae"]["carry"], s["mae"]["reset"])
        for s in r["studies"].values()
    ]
    assert sum(wins) == 2
    assert r["studies"]["solid"]["mae"]["carry"] < r["studies"]["solid"]["mae"]["both"]


@pytest.mark.parametrize(
    "clock",
    [
        [1, 3, 5],
        [30, 60, 70],
        [0, 30, 30, 60, 90, 120],
        [60, 30, 120, 130],
        [-1, 30, 60, 75, 90],
    ],
)
def test_missing_and_misordered_scans_rejected(clock):
    with pytest.raises(ValueError):
        b.Trial(g.load(), 4, clock, 60)
