"""Matched synthetic recruitment and decomposition checks."""

from __future__ import annotations

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import matching as m
from human_worldmodel.trials import response as r
from human_worldmodel.trials import threshold

A = m.Stratum(68, False, "asian")
B = m.Stratum(48, True, "asian")
C = m.Stratum(68, False, "hispanic")
FULL = {
    "height": 161.25,
    "bmi": 25.5,
    "duration": 2.4,
    "egfr": 55,
    "a1c": 8.7,
    "fpg": 165,
}


def test_pairs_share_innovations_and_match_identical_recruitment_settings():
    left, right = m.pairs(A, B, n=256, seed=301)
    np.testing.assert_array_equal(left["effects"], right["effects"])
    assert not np.shares_memory(left["effects"], right["effects"])
    for setting, q in ((A, left), (B, right)):
        check = g.generate(
            n=256,
            offset=m.OFFSET,
            seed=301,
            low=setting.age,
            high=setting.age,
            female_share=int(setting.female),
            mix=setting.group,
        )
        for key, v in check.items():
            np.testing.assert_array_equal(v, q[key])
    subset = m.pairs(A, B, n=12, seed=301)[0]
    for key, v in subset.items():
        np.testing.assert_allclose(v, left[key][:12], rtol=1e-12, atol=1e-12)
    changed = m.pairs(A, B, n=12, seed=301, fixed={"height": 175, "egfr": 30})[0]
    np.testing.assert_allclose(changed["weight"], subset["bmi"] * 1.75**2)
    assert np.all(changed["egfr"] == 30)
    for k in ("effects", "fpg", "duration", "bmi", "a1c"):
        np.testing.assert_array_equal(changed[k], subset[k])


@pytest.mark.parametrize(
    "b", [A, B, C, m.Stratum(20, False, "other"), m.Stratum(79, True, "black")]
)
@pytest.mark.parametrize(
    "switches",
    [
        {},
        {
            "mg": 25,
            "weeks": 12,
            "fixed": {"egfr": 35, "a1c": 8.5},
            "sd": 0,
            "mode": "pooled",
            "measured": True,
            "variable": False,
        },
    ],
)
def test_swap_changes_sign_without_losing_long_durations(b, switches):
    case = m.compare(A, b, **switches)
    rev = m.compare(b, A, **switches)
    assert case["one_order"] == rev["one_order"]
    for table in ("endpoints", "inputs"):
        for k, v in case[table].items():
            r = rev[table][k]
            assert v["a"] == r["b"]
            assert v["b"] == r["a"]
            assert v["difference"] == pytest.approx(v["b"] - v["a"], abs=1e-9)
            assert v["difference"] == pytest.approx(-r["difference"], abs=1e-9)
            assert v["higher"] == r["lower"] and v["lower"] == r["higher"]
            np.testing.assert_allclose(
                v["quantiles"], -np.asarray(r["quantiles"])[::-1], atol=1e-10
            )
            if table == "endpoints":
                assert v["direct"] + v["measurements"] == pytest.approx(
                    v["difference"], abs=1e-10
                )
                assert v["direct"] == pytest.approx(-r["direct"], abs=1e-10)
                if b.age == A.age and b.female == A.female:
                    assert v["direct"] == 0
            if b == A:
                assert v["difference"] == 0 and v["lower"] == v["higher"] == 0


def test_categories_only_affect_recruitment_when_traits_can_change():
    report = m.compare(A, C)
    assert report["endpoints"]["auc"]["measurements"] != 0
    for kwargs in ({"mode": "pooled"}, {"mode": "independent"}, {"fixed": FULL}):
        out = m.compare(A, C, **kwargs)
        assert all(
            t["difference"] == 0
            for row in ("inputs", "endpoints")
            for t in out[row].values()
        )
    out = m.compare(A, B, fixed=FULL)
    assert all(t["measurements"] == 0 for t in out["endpoints"].values())
    assert all(t["difference"] == 0 for t in out["inputs"].values())
    assert out["endpoints"]["auc"]["direct"] > 0


def test_only_valid_orders_are_used_with_young_age_and_duration():
    b = m.Stratum(20, False, "white")
    left, right = m.pairs(A, b)
    expected = left["duration"] > 0
    assert expected.any() and not expected.all()
    report = m.compare(A, b)
    assert report["one_order"] == int(expected.sum())
    assert np.all(right["duration"] == 0)

    def drug(x):
        return r.response(r.parameters(x))["delta_a1c"]

    # One order always works here. Only individuals at zero duration
    # in the older stratum also permit the second substitution order.
    y = drug(right) - drug({**right, "age": left["age"]})
    alt = {k: v[~expected] for k, v in left.items()}
    z = drug({**alt, "age": right["age"][~expected]}) - drug(alt)
    y[~expected] = (y[~expected] + z) / 2
    assert report["endpoints"]["delta_a1c"]["direct"] == pytest.approx(y.mean())


def test_target_rates_match_trial_summary_on_each_side_and_are_fractions():
    out = m.compare(A, B, n=56, drift=-0.17, sd=0.49, mg=25, limit=6.5)
    for side, q in zip(("a", "b"), m.pairs(A, B, n=56), strict=True):
        y = r.response(r.parameters(q), 25)
        rates = threshold.compare(
            q["a1c"], y["delta_a1c"], limit=6.5, drift=-0.17, sd=0.49
        )
        values = out["endpoints"]
        assert values["rate"][side] == pytest.approx(rates["linked"])
        assert values["gap"][side] == pytest.approx(rates["linked"] - rates["control"])
    for kw in ({"mg": 0}, {"weeks": 0}, {"mg": 0, "sd": 0}):
        v = m.compare(A, B, n=112, **kw)["endpoints"]
        for k in ("delta_a1c", "delta_fpg", "gap"):
            assert v[k]["a"] == v[k]["b"] == v[k]["direct"] == v[k]["measurements"] == 0
    zero = m.compare(A, B, fixed={"a1c": 7.0}, drift=-1, weeks=0)
    assert zero["endpoints"]["rate"]["a"] == zero["endpoints"]["rate"]["b"] == 0


def test_fixed_seed_example_exposure_can_change_sign():
    first = g.generate(n=1, seed=1245)
    fixed = {k: first[k][0] for k in g.TRAITS}
    overall = m.compare(A, B)
    assert overall["one_order"] == 80
    assert overall["endpoints"]["auc"]["difference"] == pytest.approx(
        -104.3534, abs=0.0001
    )
    standardized = m.compare(A, B, fixed=fixed)
    assert standardized["below_four"] == [2, 5]
    auc = standardized["endpoints"]["auc"]
    assert auc["difference"] == pytest.approx(39.8059, abs=0.0001)
    assert auc["b"] / auc["a"] == pytest.approx((48 / 68) ** 0.241 / 0.886)
    for keys, expected in [
        (["bmi"], -56.7545),
        (["egfr"], -7.7633),
        (["bmi", "egfr"], 39.8059),
    ]:
        result = m.compare(A, B, fixed={k: fixed[k] for k in keys})
        assert result["endpoints"]["auc"]["difference"] == pytest.approx(
            expected, abs=0.0001
        )
    # Fasting glucose, duration, HbA1c and height have no path into clearance.
    assert result["endpoints"]["auc"] == auc
    assert result["endpoints"]["delta_a1c"] != standardized["endpoints"]["delta_a1c"]


@pytest.mark.parametrize(
    "kw",
    [
        {"n": 0},
        {"n": 8193},
        {"n": True},
        {"seed": -1},
        {"mode": "same"},
        {"fixed": {"race": "white"}},
        {"fixed": {"duration": 29}},
        {"fixed": {"egfr": 29}},
        {"fixed": {"height": np.nan}},
        {"fixed": {"weight": 77}},
        {"fixed": {"bmi": False}},
        {"limit": 0},
        {"mg": 5},
        {"sd": 0.01},
        {"weeks": 53},
    ],
)
def test_invalid_settings_fail_closed(kw):
    with pytest.raises((TypeError, ValueError)):
        m.compare(A, B, **kw)


@pytest.mark.parametrize(
    "settings",
    [
        (True, False, "black"),
        (80, False, "other"),
        (70, 0, "white"),
        (48, True, "KR"),
        (45.2, True, "asian"),
    ],
)
def test_stratum_validation(settings):
    with pytest.raises((ValueError, TypeError)):
        m.Stratum(*settings)
