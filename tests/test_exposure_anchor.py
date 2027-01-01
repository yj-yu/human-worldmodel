"""Test the direct three-point physical fit and support of all decisions."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_anchor as a
from tools.evidence import exposure_anchor_score as s


def test_measurements_are_a_hard_information_boundary():
    h = a.h
    row = h.cohort()["seman25"]
    selected = a.draws(row, a.SCHEDULES["D"])
    obs = row["plasma"].copy()
    obs[~np.isin(row["hours"], a.SCHEDULES["D"])] = np.nan
    assert a.draws({**row, "plasma": obs}, a.SCHEDULES["D"]) == selected
    for bad in ({**selected, 12: 3.0}, {1: 2, 2: 3, 4: 5, 6: 7}, {1: np.inf, 2: 4.0}):
        with pytest.raises(ValueError):
            a.check(25, bad)
    with pytest.raises(ValueError):
        a.draws(row, (1, 2, 3))
    with pytest.raises(ValueError):
        a.check(100, selected)


def test_both_starts_preserve_objective_and_prefix():
    f = s.locked()
    rows = a.h.cohort()
    archive = a.h.d.pinned()
    for k, case in f.items():
        row = rows[k]
        for key, clock in a.SCHEDULES.items():
            draws = a.draws(row, clock)
            cost = a.objective(archive, case["mg"], draws)
            c = case[key]
            # An unrounded tie breaker can disappear at ten decimal places.
            assert c["solutions"][c["index"]]["cost"] == min(
                z["cost"] for z in c["solutions"]
            )
            for z in c["solutions"]:
                v = cost(np.log(z["factors"]))
                assert v @ v == pytest.approx(z["cost"], abs=1.0e-7)
        t = np.array([8, 10, 12, 24, 48, 72])
        y = a.draws(row, a.SCHEDULES["two"])
        np.testing.assert_allclose(
            a.empirical(row["mg"], y, t), a.h.Target(row["mg"], y)(t)
        )


def test_transfers_and_no_reuse_of_hour_six_for_scoring():
    out = s.generate()
    stored = json.loads(s.OUT.read_bytes())
    assert out["control"]["decision"] == {"day": True, "late": False, "urine": False}
    assert not any(out["small"]["decision"].values())
    main = out["control"]["summary"]
    assert (main["n_day"], main["n_late"]) == (38, 22)
    assert main["day"]["D"]["mae"] == pytest.approx(6.2154, abs=0.0001)
    assert main["late"]["empirical"]["mae"] < main["late"]["D"]["mae"]
    assert main["urine"]["C_fit"]["mae"] == pytest.approx(2.0638875)
    assert out["small"]["folds"]["jp_normal"]["same"] is None
    for k, v in out["cases"].items():
        assert 0 < v["scale_entry"] < 1
        t = np.array(v["times"])
        y = np.array(v["measured_plasma"])
        for name in s.MODELS:
            z = np.asarray(v["plasma"][name])
            np.testing.assert_allclose(
                z, stored["cases"][k]["plasma"][name], rtol=1.0e-7
            )
            m = (t[: len(z)] > 6) & (t[: len(z)] <= 24)
            assert v["score"]["day"][name]["mae"] == pytest.approx(
                np.mean(abs(z[m] - y[: len(z)][m]))
            )
        if v["through"]:
            for branch in ("C", "D", "same"):
                assert v["study"] not in out["control"]["folds"][k][branch]["training"]


def test_refit_two_opposite_cases():
    pytest.importorskip("scipy")
    archive = a.h.d.pinned()
    cases = a.h.cohort()
    frozen = s.locked()
    for k in ("seman25", "zhao25"):
        row = cases[k]
        updated = a.fit(archive, 25, a.draws(row, a.SCHEDULES["D"]))
        np.testing.assert_allclose(
            a.chosen({"D": updated}), a.chosen(frozen[k]), rtol=3.0e-5
        )
