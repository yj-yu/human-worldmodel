"""Fifth-interval counterexamples and retrospective control transfer."""

import json
import math

import numpy as np
import pytest

from tools.evidence import exposure_occasion as o


def assert_nested_close(a, b):
    if isinstance(b, dict):
        assert set(a) == set(b)
        for k, v in b.items():
            assert_nested_close(a[k], v)
    elif isinstance(b, list):
        np.testing.assert_allclose(a, b, atol=1e-6, rtol=1e-6)
    elif isinstance(b, float):
        assert a == pytest.approx(b, rel=1e-6, abs=1.0e-6)
    else:
        assert a == b


def test_bounds_are_exact_for_exponential_tails_and_safe_for_mixtures():
    for half in (1.0, 5.0, 8.0, 20.0, 149.0, 1800.0):
        q = 2.0 ** (-24 / half)
        tau = 170.0 * q ** np.arange(5)
        fit = o.retention(tau[:4].sum(), tau[4])
        assert fit["q"] == pytest.approx(q)
        assert fit["hours"] == pytest.approx(half)
    f = np.array([0.9, 0.6, 0.1, 0.33])
    path = np.r_[57.0, 57.0 * np.cumprod(f)]
    assert o.retention(path[:4].sum(), path[-1])["q"] < max(f)
    assert o.retention(40.0, 10.0)["status"] == "no_decay"
    assert o.retention(40.0, 11.0)["status"] == "impossible"
    assert o.retention(40.0, -1.0)["status"] == "negative"
    for pair in [(0, 1), (1, np.nan), (-1, 1), (np.inf, 0)]:
        with pytest.raises(ValueError):
            o.retention(*pair)
    with pytest.raises(ValueError):
        o.contribution(1.01)
    with pytest.raises(ValueError):
        o.diagnostic([1.0, 3.0], 2.0, [1.0, 1.0])


def test_terminal_extension_is_a_conditional_bound():
    n, mu, sd = o.HALF[0]["combined"]
    # All but one subject at the lower value attain the extremum.
    scale = (sd + 0.005) / math.sqrt(n)
    z = np.full(n, mu + 0.005 - scale)
    z[0] += n * scale
    assert z.std(ddof=1) == pytest.approx(sd + 0.005)
    assert z.mean() == pytest.approx(mu + 0.005)
    assert max(z) == pytest.approx(o.half_cap(n, mu, sd))
    assert o.half_cap(n, mu, sd) == pytest.approx(12.571)
    with pytest.raises(ValueError):
        o.half_cap(1, 4.0, 2.0)
    first = json.loads(o.OUT.read_text())["cases"]["8089085"]
    assert first["endpoints"]["control"]["nominal"]["status"] == "impossible"
    b = first["endpoints"]["combined"]
    assert b["favorable"]["hours"] == pytest.approx(22.7142, abs=0.001)
    assert b["extension"]["max_gap"] < 0.16
    assert b["extension"]["shortfall"] > 1
    assert abs(b["gap"] - first["duplicate"]["gap"]) < 0.23


def test_conservative_gate_and_control_limits():
    a = o.d.pinned()
    op = o.Interval(a, o.CONTROLS[0])
    for value in (0.5, 0.7, 1.0, 1.4, 2.0):
        new = o.removal(op.m, value)
        np.testing.assert_allclose(new.sum(axis=1), 0.0, atol=1e-10)
        if value != 1:
            changes = set(zip(*np.nonzero(abs(new - op.m) > 1.0e-8), strict=True))
            assert changes == {
                (o.I[donor], o.I[target])
                for donor, product in o.LOSS
                for target in (donor, product)
            }
        est, limit = op.calibrate(op.last(value))
        assert est == pytest.approx(value)
        assert limit == (value in (0.5, 2.0))
    assert op.calibrate(op.last(2.0) * 0.9) == (2.0, True)
    assert op.calibrate(2000.0) == (0.5, True)
    for z in (-1.0, 0.0, np.nan, np.inf):
        with pytest.raises(ValueError):
            op.calibrate(z)
        with pytest.raises(ValueError):
            o.removal(op.m, z)
    for bad in ([1, 24], [0, 24, 24], [0, 1, 3], [0, np.nan, 24]):
        with pytest.raises(ValueError):
            op.run(bad, 1.0)


def test_no_combination_outcome_changes_predictions(monkeypatch):
    saved = json.loads(o.OUT.read_text())
    original = o.s.measured

    def changed(i):
        y = original(i).copy()
        y[np.array(o.d.p.CLOCK[i]) > 2] *= 7
        return y

    monkeypatch.setattr(o.s, "measured", changed)
    shifted = o.analyze()
    for k, c in shifted["cases"].items():
        assert_nested_close(c["central"], saved["cases"][k]["central"])
        assert c["scores"]["fixed"]["mae"] > 300


def test_better_last_draw_does_not_rescue_the_transfer():
    report = o.analyze()
    assert_nested_close(report, json.loads(o.OUT.read_text()))
    for r in report["cases"].values():
        scores = r["scores"]
        assert abs(scores["shift"]["last"]) < abs(scores["fixed"]["last"])
        assert scores["shift"]["mae"] > scores["fixed"]["mae"]
        np.testing.assert_allclose(
            r["central"]["calibrated"], r["observed"]["control"][-1]
        )
        for path in r["central"]["models"].values():
            assert path["balance"] < 1.0e-7
            assert 0 < path["urine_mg"] < path["cumulative_mg"] < 125
            assert 0 < path["earlier_last"] < path["plasma"][-1]
        assert r["sensitivity"]["1"]["factor"] < r["sensitivity"]["-1"]["factor"]
    for side in report["analysis"].values():
        assert len(side["scores"]) == 4
        assert side["passed"] == {"shift": False, "limited": False}
    group = report["analysis"]["0"]["scores"]["all"]
    assert group["shift"]["mae24"] == pytest.approx(0.966315, abs=1e-5)
    assert group["shift"]["mae"] == pytest.approx(11.78415, abs=1e-5)
    assert group["limited"]["factor"] < group["fixed"]["factor"]


def test_crosscheck_refits_and_independent_exponential():
    pytest.importorskip("scipy")
    o.refit_controls()
    out = o.analyze(verify=True)
    assert_nested_close(out, json.loads(o.OUT.read_text()))
