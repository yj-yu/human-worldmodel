"""Verify rates against exhaustive sums and check the frozen design."""

from __future__ import annotations

import hashlib
from statistics import NormalDist

import numpy as np
import pytest

from human_worldmodel.trials import threshold as h
from tools.evidence import cohort_threshold as f


@pytest.mark.parametrize("sigma", [0, 0.05, 0.30, 0.60, 1, 2])
@pytest.mark.parametrize("drift", [-0.2, 0, 0.2])
def test_fraction_is_weighted_across_people_and_uses_all_independent_pairs(
    sigma, drift
):
    rng = np.random.default_rng(1481)
    b = np.r_[6.5, 7, 7.5, 8.2, 10.5, rng.uniform(6.55, 10.45, 31)]
    d = np.r_[0, 0, -0.5, -1.2, -3.3, rng.uniform(-3.7, 0.2, 31)]
    w = rng.uniform(0, 1, len(b))
    w[0] = 0
    w /= w.sum()

    def phi(end):
        if not sigma:
            return float(end + drift < 7)
        return NormalDist().cdf((7 - (end + drift)) / sigma)

    mean = w @ d
    linked = [phi(z) for z in b + d]
    control = [phi(z) for z in b]
    independent = sum(
        w[i] * w[j] * phi(x + y) for i, x in enumerate(b) for j, y in enumerate(d)
    )
    v = h.compare(b, d, weights=w, sd=sigma, drift=drift)
    assert v["independent"] == pytest.approx(
        independent, abs=1.1e-6 if sigma else 1e-12
    )
    for k, y in [
        ("control", control),
        ("linked", linked),
        ("mean", [phi(x + mean) for x in b]),
    ]:
        assert v[k] == pytest.approx(w @ y, abs=8e-8)
    for name in ("only_active", "only_control"):
        u = v[name]
        assert 0 <= u["min"] <= u["independent_errors"] + 1e-13
        assert u["independent_errors"] <= u["max"] + 1e-13
    for k in ("min", "max", "independent_errors"):
        assert v["only_active"][k] - v["only_control"][k] == pytest.approx(
            v["linked"] - v["control"]
        )
    rev = h.compare(b[::-1], d[::-1], weights=w[::-1], sd=sigma, drift=drift)
    for k in ("independent", "linked", "mean", "control"):
        assert rev[k] == pytest.approx(v[k], abs=2e-12)


def test_mean_and_linkage_are_separate_questions_and_ties_do_not_qualify():
    b = np.array([7.25, 7.75])
    d = np.array([-0.75, -0.25])
    x = h.compare(b, d, sd=0)
    y = h.compare(b, d[::-1], sd=0)
    assert x["linked"] == x["mean"] == y["mean"] == 0.5
    assert y["linked"] == 0  # both reach exactly 7
    assert x["independent"] == y["independent"] == 0.25
    z = h.compare([7.0, 7.0], [0.0, 0.0])
    assert z["linked"] == z["control"] == z["mean"] == z["independent"] == 0.5
    assert (
        z["only_active"]
        == z["only_control"]
        == {"min": 0, "max": 0.5, "independent_errors": 0.25}
    )
    for s in (0, 0.60):
        k = h.compare(
            [7.1, 7.1, 7.1], [-0.1, -0.1, -0.1], sd=s, weights=[0.11, 0.31, 0.58]
        )
        assert k["linked"] == k["mean"] == k["independent"] == (0.5 if s else 0)


@pytest.mark.parametrize(
    "b,d,settings",
    [
        ([], [], {}),
        ([8], [-0.7, 0.2], {}),
        ([7], [np.inf], {}),
        ([np.nan], [-0.5], {}),
        ([6.4], [0], {}),
        ([7], [-0.4], {"weights": [0]}),
        ([7], [0], {"weights": [0.9]}),
        ([7, 8], [-0.2, -0.3], {"weights": [1.1, -0.1]}),
        ([7], [True], {}),
        (["7.5"], [0], {}),
        ([7], [0], {"limit": np.nan}),
        ([7], [0], {"sd": True}),
        ([7], [0], {"drift": 4}),
        ([7], [0], {"sd": 0.03}),
        ([7], [0], {"sd": -0.1}),
        ([7], [0], {"weights": [True]}),
        ([7], [0], {"weights": [np.nan]}),
        ([[7]], [0], {}),
    ],
)
def test_only_normalized_in_domain_scenarios(b, d, settings):
    with pytest.raises(ValueError):
        h.compare(b, d, **settings)


def test_frozen_rates_reproduce_without_reading_threshold_outcomes(monkeypatch):
    def stop(*_, **__):
        pytest.fail("Do not read the registry outcomes to build these forecasts")

    monkeypatch.setattr(f.f.b, "record", stop)
    monkeypatch.setattr(f.prior, "read", stop)
    x = f.read()
    assert (
        hashlib.sha256(f.OUT.read_bytes()).hexdigest()
        == "9067899a7bc58bf3d474437cfa6162823ef079b98e97b1c834a3b9a93ebd719f"
    )
    assert x["original"] == f.prior.LOCK and x["cutoff"] == 7 and x["comparison"] == "<"
    assert x["plan"] == "139274d8d16d7d9eaf46fb95cb59c5ae4b5f6dad"
    assert len(x["studies"]) == 4
    assert sum(map(len, x["studies"].values())) == 7
    assert f.same(f.freeze(), x)
    for study, arms in x["studies"].items():
        assert list(map(int, arms)) == list(f.f.b.STUDIES[study].arms)
        for name in (*f.SCENARIOS, *f.ALTERNATIVES):
            assert len({row[name]["control"] for row in arms.values()}) == 1
            for row in arms.values():
                outcome = row[name]
                assert set(outcome["active"]) == set(f.METHODS)
                assert outcome["control"] == outcome["active"]["null"]
                assert outcome["only_control"]["min"] == 0
                assert outcome["only_active"]["min"] == pytest.approx(
                    outcome["active"]["linked"] - outcome["control"], abs=1.1e-8
                )
    assert not f.same({"a": 1.0}, {"a": 1.0001})
    assert not f.same({"one": 1}, {"two": 1})
