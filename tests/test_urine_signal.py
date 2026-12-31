"""Forecast boundaries, model identity and aggregate-only release."""

import hashlib
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import urine_signal_score as s
from tools.evidence import urine_signal_verify as v

d, m = s.d, s.m


def panels(seed=437):
    rng = np.random.default_rng(seed)
    blood = rng.uniform(1, 100, size=(15, 56, 3))
    urine = rng.uniform(0.3, 2.0, size=(15, 16, 2))
    rows = [
        (f"{i + 1:02d}", f"{t:02d}", *x)
        for i, r in enumerate(urine)
        for t, x in zip(d.SAMPLES, r, strict=True)
    ]
    return blood, urine, rows


def test_join_uses_a_shared_noon_spot_and_observation_clock():
    blood, u, rows = panels()
    z = d.assemble(reversed(rows), blood)
    np.testing.assert_array_equal(z.spots, u)
    np.testing.assert_array_equal(z.plasma[:, 0, -1], z.plasma[:, 1, 0])
    for j, (a, b) in enumerate(((8, 9), (9, 10), (12, 13))):
        for k, y in [
            ("glucose", u[:, :, 0]),
            ("creatinine", u[:, :, 1]),
            ("ratio", u[:, :, 0] / u[:, :, 1]),
        ]:
            target = z.outcome(k)
            np.testing.assert_allclose(target.change[:, j], np.log2(y[:, b] / y[:, a]))
            np.testing.assert_allclose(
                target.end[:, j], np.log2(y[:, b] / y[:, :5].prod(1) ** 0.2)
            )
            np.testing.assert_allclose(
                target.past[:, j], np.log2(y[:, 5] / y[:, :5].prod(1) ** 0.2)
            )
    with pytest.raises(ValueError):
        z.outcome("concentration")
    np.testing.assert_array_equal(z.plasma, blood[:, np.array(d.BLOOD) - 1, :2])


def test_common_run_factors_cancel_but_osmolality_adjustment_matters():
    blood, u, rows = panels()
    z = d.assemble(rows, blood)
    same = d.Visits(z.plasma, u * np.arange(1, 31).reshape(15, 1, 2))
    for key in d.SIGNALS:
        for attr in ("before", "past", "change"):
            np.testing.assert_allclose(
                getattr(same.outcome(key), attr),
                getattr(z.outcome(key), attr),
                atol=1e-12,
            )
    u[:, 9, :] *= 2
    different = d.Visits(z.plasma, u)
    np.testing.assert_allclose(
        different.outcome("glucose").change - z.outcome("glucose").change,
        np.tile([1, -1, 0], (15, 1)),
        atol=1e-12,
    )
    np.testing.assert_allclose(
        different.outcome("ratio").change, z.outcome("ratio").change, atol=1e-12
    )


def test_rejects_partial_signals_and_unexpected_measurements():
    blood, _, rows = panels()
    for invalid in (
        rows[:-1],
        rows + rows[:1],
        rows + [("01", "11", 1, 1)],
        rows + [("16", "01", 2, 1)],
    ):
        with pytest.raises(ValueError):
            d.assemble(invalid, blood)
    for x in (np.nan, np.inf, -1, 0):
        with pytest.raises(ValueError):
            d.assemble([("01", "01", x, 1), *rows[1:]], blood)
    blood[1, 21, 0] = np.nan
    with pytest.raises(ValueError):
        d.assemble(rows, blood)
    with pytest.raises(ValueError):
        m.fit(np.ones((3, 2, 3)), np.ones((3, 2)))


def test_no_future_signal_from_any_held_person_day_enters_the_fit():
    blood, _, rows = panels()
    z = d.assemble(rows, blood)
    t = z.outcome("glucose")
    p = m.held(z.plasma, t)
    # Change the whole held person's outcomes at once. Before remains
    # an explicitly allowed feature of the calibration variants.
    y = t.change.copy()
    y[6] += 500
    adversarial = d.Targets(t.before, t.past, y)
    revised = m.held(z.plasma, adversarial)
    for key in p:
        np.testing.assert_array_equal(p[key][6], revised[key][6])
    assert not np.array_equal(p["mean"][0], revised["mean"][0])
    old = m.measurements(z.plasma, t)
    for k, vv in old.items():
        horizon = m.HOURS.get(k, 1)
        x = z.plasma.copy()
        x[:, :, horizon + 1 :] = np.nan
        np.testing.assert_array_equal(
            m.features(k, x[:, :, : horizon + 1], t.before, t.past), vv
        )
        with pytest.raises(ValueError):
            m.features(k, x[:, :, :horizon], t.before, t.past)
    x = z.plasma.copy()
    x[6, :, 2:] *= 80
    later = m.held(x, t)
    for key in p:
        if key in ("concurrent", "hour2"):
            assert not np.array_equal(p[key][6], later[key][6])
        else:
            np.testing.assert_array_equal(p[key][6], later[key][6])
    x = z.plasma.copy()
    x[:, :, :, 1] = np.nan
    np.testing.assert_array_equal(m.features("glucose", x[:, :, :2]), old["glucose"])
    with pytest.raises(ValueError):
        m.features("blood", x[:, :, :2])
    with pytest.raises(ValueError):
        m.features("both", z.plasma[:, :, :2])


def test_independent_solver_and_permutation_with_constant_feature():
    blood, _, rows = panels()
    z = d.assemble(rows, blood)
    z.plasma[:, :, :, 0] = 73.0
    target = z.outcome("glucose")
    a = m.held(z.plasma, target)
    order = np.roll(np.arange(15), 5)
    b = m.held(z.plasma[order], target.take(order))
    for key in a:
        np.testing.assert_allclose(b[key], a[key][order], atol=1e-12)
    np.testing.assert_allclose(a["glucose"], a["mean"])
    y = target.change
    x = {
        "before": target.before,
        "previous": target.past,
        "g0": np.full_like(y, 73.0),
        "g1": np.zeros_like(y),
        "i0": np.log2(z.plasma[:, :, 0, 1] + 1),
        "i1": np.log2((z.plasma[:, :, 1, 1] + 1) / (z.plasma[:, :, 0, 1] + 1)),
    }
    for key in ["kernel", "blood", "glucose", "both", "panel", "spot"]:
        independent = v.predictions((x, y, target.end), list(range(len(y))), key)
        np.testing.assert_allclose(a[key], independent, atol=1e-12)


def test_model_has_group_coefficients_only_and_primary_result_is_inconclusive():
    raw = d.FIT.read_bytes()
    r = json.loads(d.RESULT.read_bytes())
    assert hashlib.sha256(raw).hexdigest() == r["digest"]
    f = json.loads(raw)
    assert (
        f["people"] == 15
        and r["people"] == 15
        and r["pairs"] == 45
        and r["spots"] == 240
    )
    assert r["plan"] == d.PLAN and r["source"] == d.h.RELEASE
    assert set(f["models"]) == {
        "start",
        "glucose",
        "blood",
        "hour2",
        "spot",
        "both",
        "panel",
    }
    assert not {"peopleRows", "records", "participants", "samples", "kernel"} & f.keys()
    assert np.asarray(f["plasmaQuartiles"]).shape == (3, 3, 5, 2)
    for k, model in f["models"].items():
        dim = len(m.SETTINGS[k])
        assert model["inputs"] == list(m.SETTINGS[k])
        assert np.asarray(model["center"]).shape == (3, dim)
        assert np.asarray(model["mean"]).shape == (3,)
        assert (
            np.asarray(model["scale"]).shape
            == np.asarray(model["slope"]).shape
            == (dim,)
        )
    p = r["results"]["glucose"]
    primary = p["vsMean"]["glucose"]
    assert primary["low"] < 0 < primary["high"]
    assert primary["delta"] == pytest.approx(0.000043185, abs=1e-8)
    assert p["vsMean"]["both"]["low"] < 0 < p["vsMean"]["both"]["high"]
    assert p["change"]["glucose"]["predictedUp"] == 45
    assert p["change"]["glucose"]["correctDown"] == 0
    assert p["change"]["glucose"]["actualDown"] == 8
    assert p["change"]["glucose"]["signMatches"] == sum(p["observed"]["rise"]) == 37
    assert (
        r["assignment"]["both"]["high"] < 0 < r["assignment"]["bloodOnlySwap"]["high"]
    )
    assert p["endpoint"]["both"]["mae"] == p["change"]["both"]["mae"]
    assert r["results"]["ratio"]["vsMean"]["both"]["high"] < 0
    assert r["results"]["ratio"]["vsEndMean"]["both"]["delta"] > 0
