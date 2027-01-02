"""Test the new mass balance, independent of the held-out curves."""

import json
from dataclasses import fields, replace
from hashlib import sha256
from pathlib import Path

import numpy as np
import pytest

from human_worldmodel.trials import dapa_disposition as pk
from human_worldmodel.trials import dapagliflozin as baseline
from tools.evidence import cohort_disposition_lock as forecast
from tools.evidence import cohort_disposition_numeric as numeric

P = {"age": 53.5, "kg": 70, "female": False, "crcl_ibw": 80.14}


@pytest.mark.parametrize(
    "changes",
    [
        {"age": False},
        {"age": None},
        {"age": [1.0]},
        {"kg": np.inf},
        {"kg": 161},
        {"kg": [70, 72]},
        {"crcl_ibw": -1},
        {"crcl_ibw": [[53]]},
        {"crcl_ibw": float("nan")},
        {"female": 1},
        {"female": "M"},
        {"female": [False, True]},
    ],
)
def test_bad_covariate(changes):
    with pytest.raises(ValueError):
        pk.cohort(**(P | changes))


@pytest.mark.parametrize(
    ("hours", "history"),
    [
        ([], [0]),
        ([[2]], [0]),
        ([0, True], [12]),
        ([-5], [0]),
        ([np.nan], [0]),
        ([np.inf], [0]),
        ([2], []),
        ([0], [-24, -24, 0]),
        ([0], [-24, 0, -48]),
        ([2], [-1, 0]),
        ([0.5], [-24, 2]),
        ([0], [1]),
        ([0], [-24]),
        ([0], [-9000, 0]),
    ],
)
def test_bad_schedule(hours, history):
    with pytest.raises(ValueError):
        pk.profile(pk.cohort(**P), hours, history=history)


def test_reference_covariates_and_metadata():
    q = pk.cohort(**P)
    f = pk.cohort(**(P | {"female": True}))
    assert q.clearance.item() == pytest.approx(7.54 + 5.35 + 0.00310 * 80.14)
    assert f.clearance.item() == pytest.approx(0.833 * q.clearance.item())
    assert f.metabolite_clearance.item() == pytest.approx(
        0.804 * q.metabolite_clearance.item()
    )
    k = pk.cohort(**(P | {"kg": 140}))
    for field in ("central_l", "tissue_l", "metabolite_l"):
        np.testing.assert_allclose(getattr(k, field), getattr(q, field) * 2)
    for field in ("flow", "formation", "other"):
        np.testing.assert_allclose(getattr(k, field), getattr(q, field) * 2**0.75)
    assert k.renal.item() == q.renal.item()
    with pytest.raises(TypeError):
        pk.cohort(**P, origin="agroup")
    with pytest.raises(TypeError):
        pk.cohort(age=56, kg=75, female=True, egfr=82)


def test_reference_oral_events_are_conserved_even_after_final_tablet():
    q = pk.cohort(
        age=[18, 43, 85],
        kg=[40, 85, 160],
        female=[False, False, True],
        crcl_ibw=[140, 81, 15],
    )
    t = np.r_[0.0, np.geomspace(1e-8, 8760, 308)]
    visits = forecast.ARMS["yang_tenth"].history
    assert visits == (-216, -120, -96, -72, -48, -24, 0)
    y = pk.profile(q, t, history=visits)
    np.testing.assert_allclose(y.balance_mg, 70, rtol=0, atol=1e-10)
    for field in fields(y):
        x = getattr(y, field.name)
        assert np.all(np.isfinite(x) & (x >= 0))
    area = 70 * 0.858 / q.clearance
    for name, limit in (
        ("auc_ng_h_ml", area * 1000),
        ("urine_mg", q.renal * area),
        ("urine_d3og_mg", q.formation * area),
        ("other_mg", q.other * area),
        ("unavailable_mg", np.full_like(area, 70 * (1 - 0.858))),
    ):
        v = getattr(y, name)
        assert np.min(np.diff(v, axis=1)) > -5e-10
        np.testing.assert_allclose(v[:, [-1]], limit, rtol=1e-11)
    # The metabolite plasma concentration uses a different molecular mass.
    np.testing.assert_allclose(
        y.d3og_ng_ml, 1e3 * (585 / 409) * y.d3og_mg / q.metabolite_l
    )
    x = pk.profile(q, [0.01, 1.0, 4.0, 8.0])
    assert np.all(x.plasma_ng_ml[:, 0] < 0.001)
    assert np.all(x.tissue_mg[:, 2] > x.tissue_mg[:, 1])
    np.testing.assert_allclose(x.urine_mg, q.renal * x.auc_ng_h_ml / 1000)


def test_repeated_doses_and_missing_intervals_are_exactly_superposed():
    p = pk.cohort(**P)
    t = np.array([0, 0, 0.33, 2, 24, 6, 48, 24])
    history = (-120, -48, 0)
    y = pk.profile(p, t, history=history)
    parts = [pk.profile(p, t - h) for h in history]
    for f in fields(y):
        if f.name != "hours":
            np.testing.assert_allclose(
                getattr(y, f.name), sum(getattr(m, f.name) for m in parts), atol=2e-12
            )
    np.testing.assert_equal(y.hours, t)
    assert y.gut_mg[0, 0] == pytest.approx(10.0)
    assert y.plasma_ng_ml[0, 0] > 0
    assert y.plasma_ng_ml[0, -2] < y.plasma_ng_ml[0, -1]


def test_trajectory_is_continuous_at_repeated_eigenvalues():
    # Check the removable singularity in the metabolite response.
    p = pk.cohort(**P)
    for k in p.terminal_rates:

        def trace(x, pole=k):
            q = replace(p, metabolite_clearance=pole * p.metabolite_l * (1 + x))
            return pk.profile(q, [0.1, 0.5, 1, 2, 5, 10, 24, 84]).d3og_ng_ml

        assert np.isfinite(trace(0)).all()
        np.testing.assert_allclose(
            trace(0), (trace(1e-5) + trace(-1e-5)) / 2, rtol=8e-9, atol=1e-7
        )


def test_virtual_adults_keep_the_fixed_effect_center_and_sampling_plan():
    p = pk.cohort(**P)
    nominal = numeric.population(p, np.zeros((1, 11)))
    for f in fields(p):
        np.testing.assert_allclose(getattr(nominal, f.name), getattr(p, f.name))
    z = numeric.normals()
    np.testing.assert_equal(z[::2], -z[1::2])
    v = numeric.population(p, z)
    np.testing.assert_allclose(np.exp(np.log(v.formation).mean()), p.formation.item())
    assert (
        0.50
        < np.corrcoef(np.log(v.formation.ravel()), np.log(v.metabolite_l.ravel()))[0, 1]
        < 0.625
    )
    with pytest.raises(ValueError, match="Variable transit"):
        pk.profile(v, [2])
    with pytest.raises(ValueError):
        numeric.population(p, z[:, :10])
    with pytest.raises(ValueError):
        numeric.normals(33)


def test_locked_anchors_match_previous_study_and_committed_coefficients():
    data = json.loads(forecast.LOCK.read_bytes())
    for lib in (numeric, forecast, pk, baseline):
        file = Path(lib.__file__)
        assert sha256(file.read_bytes()).hexdigest() == data["sha256"][file.name]
    assert data["primary"] == list(forecast.PRIMARY) and len(data["primary"]) == 4
    assert set(data["primary"]).isdisjoint(data["secondary"])
    assert set(data["git_blobs"]) == (
        {a.source for a in forecast.ARMS.values()}
        | set(forecast.PAIRS.values())
        | set(forecast.METABOLITE.values())
    )
    assert len(data["git_blobs"]) == 13 and data["origin"] == forecast.SOURCE
    t = np.array(data["hours_after_last"])
    for key, arm in forecast.ARMS.items():
        assert arm.describe() == data["schedule"][key]
        row = data["mean_ng_ml"][key]
        np.testing.assert_allclose(forecast.lag(t, arm), row["lag"], atol=5.1e-8)
        np.testing.assert_allclose(forecast.mono(t, arm), row["one"], atol=5.1e-8)
        profile = forecast.mix(t, arm, 100)
        np.testing.assert_allclose(
            profile, [row["transit"], row["transit_d3og"]], atol=5.1e-8
        )
        if key != "yang_tenth":
            old = baseline.simulate([arm.kg], [8], t[:-1] - arm.history[0])
            np.testing.assert_allclose(
                old.plasma_ng_ml[0], row["one"][:-1], atol=5.1e-8
            )
        assert max(row["virtual"]) < max(row["transit"])
        if arm.history == (0,):
            assert row["lag"][2] == 0 and row["one"][2] > 0


def test_separate_ode_and_variable_shape_solver():
    pytest.importorskip("scipy")
    assert max(numeric.check().values()) < 1e-7
    p = pk.cohort(**P)
    for q in [p, replace(p, metabolite_clearance=p.rate * p.metabolite_l)]:
        a = pk.profile(q, forecast.HOURS, convolution=numeric.general)
        np.testing.assert_allclose(a.balance_mg, 10.0, rtol=0, atol=1e-11)
        np.testing.assert_allclose(
            a.plasma_ng_ml, pk.profile(p, forecast.HOURS).plasma_ng_ml
        )
    x = numeric.normals(128)
    t = np.array(forecast.HOURS)
    a = numeric.average(p, t, forecast.FIFTH, x, batch=11)
    np.testing.assert_allclose(a, numeric.average(p, t, forecast.FIFTH, x, batch=64))
    assert np.all(np.isfinite(a)) and np.all(a >= 0)
    actual = forecast.predict(forecast.ARMS["kim_single"], t, numeric.normals())
    check = json.loads(forecast.LOCK.read_bytes())["mean_ng_ml"]["kim_single"]
    for k, v in actual.items():
        np.testing.assert_allclose(v, check[k], rtol=0, atol=1e-7)
