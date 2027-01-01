"""Clinical stress models remain positive, conservative and forward-only."""

import numpy as np
import pytest

from tools.evidence import exposure_revision as rev


def test_reference_exponent_and_published_variation():
    for g, a in ((60, 1.185), (30, 1.492), (15, 1.881)):
        ((p, w),) = rev.population(g, 1)
        assert w == pytest.approx(1.0)
        assert rev.BASE.clearance / p.clearance == pytest.approx(a, rel=0.002)
    pts, w = zip(*rev.population(100.0, 5), strict=True)
    logs = np.array(
        [
            [
                np.log(p.clearance / rev.BASE.clearance),
                np.log(p.peripheral / rev.BASE.peripheral),
                np.log(p.ka / rev.BASE.ka),
            ]
            for p in pts
        ]
    )
    w = np.array(w)
    assert abs(w.sum() - 1.0) < 1.0e-12
    np.testing.assert_allclose(w @ logs, 0.0, atol=1.0e-12)
    np.testing.assert_allclose((logs * w[:, None]).T @ logs, rev.COV, atol=1.0e-12)
    y = rev.typical(46.0, 50.0, np.array([1.0, 2.0, 4.0, 24.0]), nodes=5)
    assert min(y) > 0.0
    assert rev.typical(
        46.0, 25.0, np.array([1.0, 2.0, 4.0, 24.0]), nodes=5
    ) == pytest.approx(y * 0.5)
    assert list(rev.typical(46.0, 25.0, np.array([0.1, 0.5]), 5)) == [0.0, 0.0]


def test_egfr_is_a_covariate_for_two_elimination_rates():
    for g in rev.EGFR["Macha2014f"]:
        factor = g / 100.0
        for _, p, _ in rev.w.prior("fast"):
            old = p.disposition()
            for mech in ("unchanged", "renal", "low", "power", "high"):
                v = rev.variant(p, g, mech)
                x = v.disposition()
                assert x["availability"] == pytest.approx(old["availability"])
                assert v.capacity() == p.capacity()
                assert v.ps == p.ps and v.ka == p.ka and v.transit == p.transit
                assert x["renal_clearance"] / old["renal_clearance"] == pytest.approx(
                    1.0 if mech == "unchanged" else factor
                )
                if mech == "renal":
                    assert x["other_clearance"] == pytest.approx(old["other_clearance"])
                if mech == "power":
                    assert x["auc"] / old["auc"] == pytest.approx(
                        factor ** (-1.0 / 3.0)
                    )
                assert sum(x[k] for k in rev.w.r.SINK) == pytest.approx(1.0)
                assert min(x[k] for k in rev.w.r.SINK) > 0.0
    for g in (False, -2.0, np.nan, 0.0, 140.0, float("inf")):
        with pytest.raises(ValueError):
            rev.fraction(g)


def test_scaling_and_no_late_value_in_early_conditioning(monkeypatch):
    p = rev.w.prior
    monkeypatch.setattr(rev.w, "prior", lambda meal: p(meal, 1))
    t = np.array([0.5, 1.0, 2.0, 4.0, 12.0, 24.0])
    inputs = [185.0, 260.0]
    a = rev.forecast(24.0, "power", 25.0, t, inputs)
    b = rev.forecast(24.0, "power", 50.0, t, [y * 2 for y in inputs])
    c = rev.forecast(24.0, "power", 25.0, t[:-1], inputs)
    np.testing.assert_allclose(b["conditional"], 2 * a["conditional"])
    np.testing.assert_allclose(c["conditional"], a["conditional"][:-1])
    assert a["urine_final"] < b["urine_final"] < 50.0
    assert a["effective"] == pytest.approx(b["effective"])
    with pytest.raises(ValueError):
        rev.forecast(24.0, "power", 1.0, t, inputs)
    rev.design.cache_clear()


def test_rule_requires_two_and_both_metrics():
    def row(m):
        return {"normalized": 0.1, "multiplicative": m}

    x = {
        "strata": ["mild", "severe"],
        "score": {"power": row(1.1), "renal": row(1.2), "unchanged": row(1.24)},
    }
    assert not rev.judge(x)
    x["score"]["power"]["normalized"] = 0.09
    assert rev.judge(x)
    assert rev.judge({**x, "strata": ["moderate"]}) is None
