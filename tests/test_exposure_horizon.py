"""Horizon and urinary symmetry. This tests calculations on public means."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_horizon as h
from tools.evidence import exposure_horizon_score as s


def assert_close(a, b):
    if isinstance(b, dict):
        assert set(a) == set(b)
        for key, value in b.items():
            assert_close(a[key], value)
    elif isinstance(b, list):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            assert_close(x, y)
    elif isinstance(b, float):
        assert a == pytest.approx(b, abs=2.0e-6, rel=2.0e-6)
    else:
        assert a == b


def test_early_window_scale_and_fit_integrity(tmp_path):
    records = h.cohort()
    assert set(records) == set(h.CONTROL + h.DEV)
    path = tmp_path / "fit.json"
    path.write_bytes(h.OUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="changed"):
        s.locked(path)
    fit = s.locked()
    archive = h.d.pinned()
    late = h.late.locked()["cases"]
    for k, r in records.items():
        group = fit["cases"][k]
        y = h.prefix(r)
        assert len(y) == 2
        bank = h.Target(r["mg"], y)
        if r["mg"] == 50:
            other = h.Target(25, {key: v / 2 for key, v in y.items()})
            np.testing.assert_allclose(bank(h.HORIZON), 2 * other(h.HORIZON))
        for name in ("A", "B", "C0", "C1"):
            candidate = group[name]
            span = h.HORIZON if name.startswith("C") else h.f.GRID
            func = h.Objective(archive, bank, span)
            cost = func.residual(np.log(candidate["factors"]))
            assert cost @ cost == pytest.approx(candidate["cost"], abs=2.0e-8)
            if k in h.PROFILE and name in ("A", "B"):
                op = h.d.rates(archive, h.f.NEUTRAL, candidate["factors"])
                case = late[k.split("_")[0]]
                z = h.spectral(op, np.array(case["hours"]), r["mg"], func.volume)
                start = "primary" if name == "A" else "alternative"
                np.testing.assert_allclose(
                    z, case["models"]["test"]["starts"][start]["plasma"], rtol=2.0e-5
                )
        assert group[group["C"]]["cost"] == min(group[t]["cost"] for t in ("C0", "C1"))
        if k in h.PROFILE:
            for ref in group["profiles"].values():
                np.testing.assert_allclose(np.asarray(ref)[:, 0], np.exp(h.STORAGE))
                assert np.all(np.array(ref) > 0)
    for bad in ({1: 3.0}, {1: 21.0, 2: 43.0, 6: 1.0}, {1: 1.0, 2: -2.0}):
        with pytest.raises(ValueError):
            h.Target(10, bad)


def test_urinary_ambiguity_is_exact_and_limits_are_physical():
    op = h.d.rates(h.d.pinned(), h.f.NEUTRAL, [1] * 4)
    p = h.partition(op)
    np.testing.assert_allclose(h.split(op, p), op)
    t = np.array([0, 0.1, 1, 2, 4, 8, 24, 48, 96])
    base = h.symmetry(op, 25, t, [0, 0.25, p, 0.75, 1])
    assert base[6, h.I["urine"]] == pytest.approx(4.05903, abs=0.00001)
    assert np.all(h.states(h.split(op, 0), 25, t)[:, h.I["urine"]] == 0)
    for bad in [1.001, -1, np.nan]:
        with pytest.raises(ValueError):
            h.split(op, bad)
    invalid = op.copy()
    invalid[h.I["urine"], h.I["kidney"]] = 0.01
    with pytest.raises(ArithmeticError, match="Return"):
        h.states(invalid, 25, t)


def test_study_weighting_and_holdout_exclude_all_related_arms():
    data = {
        "one": {"study": "a", "through": 24, "observed": 10, "total_renal": 20},
        "two": {"study": "a", "through": 24, "observed": 14, "total_renal": 20},
        "three": {"study": "b", "through": 96, "observed": 8, "total_renal": 20},
        "four": {"study": "c", "through": 24, "observed": 18, "total_renal": 20},
    }
    assert s.fold(data, "c")["p"] == 0.5
    assert s.fold(data, "c", 24)["p"] == 0.6
    assert s.fold(data, "b", 96) is None
    assert s.fold(data, "a")["constant"] == 13.0
    data["two"]["observed"] = np.nan
    assert s.fold(data, "a")["constant"] == 13.0
    with pytest.raises(ValueError):
        s.fold(data, "b")


def test_conclusions_and_reproduction():
    values = s.generate()
    assert_close(values, json.loads(s.OUT.read_bytes()))
    assert values["decision"] == {
        "better_late": False,
        "within_day": True,
        "recovery": True,
    }
    u = values["overall"]
    assert (u["n_day"], u["n_late"]) == (66, 22)
    assert u["late"]["C"]["factor"] < u["late"]["A"]["factor"]
    assert u["late"]["C"]["mae"] > u["late"]["A"]["mae"]
    assert u["urine"]["calibrated"]["mae"] == pytest.approx(2.0638875)
    assert values["cases"]["liver0"]["score"]["far"][0]["hour"] == 96
    for key in h.CONTROL:
        row = values["cases"][key]
        assert row["study"] not in values["folds"][key]["fold"]["training"]
    assert values["small_folds"]["jp_normal"]["matched"] is None
    assert "ckd_normal" not in values["small_folds"]


def test_refit_and_crosscheck_with_scipy():
    pytest.importorskip("scipy")
    fit = s.locked()
    data = h.cohort()["jiang_test"]
    archive = h.d.pinned()
    new = h.fit(archive, data["mg"], h.prefix(data))
    old = fit["cases"]["jiang_test"]
    np.testing.assert_allclose(
        new[new["C"]]["factors"], old[old["C"]]["factors"], rtol=5.0e-5
    )
    h.symmetry(
        h.d.rates(archive, h.f.NEUTRAL, new[new["C"]]["factors"]),
        25,
        [1, 2, 6, 24, 48, 96],
        [0.25, 0.75],
        True,
    )
