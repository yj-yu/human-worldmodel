"""Locked tail forecasts, contrasts, transfer and extraction sensitivity."""

import itertools
import json
from statistics import mean

import numpy as np
import pytest

from tools.evidence import exposure_return as f
from tools.evidence import exposure_return_bounds as b
from tools.evidence import exposure_return_score as s


def test_lock_and_summary_checks():
    bank = s.archive()
    result = s.evaluate()
    assert f.simplify(result) == json.loads(s.OUT.read_text())
    assert len(bank["fits"]) == 12
    for k, v in bank["fits"].items():
        measured = f.values(v["study"], v["centers"])
        assert v["early"] == pytest.approx(measured)
        assert result["observed"][k][:5] == v["early"]
        assert len(v["late"]) == 12 and all(len(p) == 3 for p in v["late"].values())
        assert len(v["shifted"]) == 10
        assert v["late"]["straight"][-1] == pytest.approx(measured[0])
        for mech, d in v["mechanisms"].items():
            assert v["late"][mech] == d["samples"][5:]
            assert d["mass_error"] < 1e-8
    checks = result["checks"]
    assert max(abs(x["difference"]) for x in checks["japan_auc_change"].values()) < 1.6
    assert max(abs(x["difference"]) for x in checks["fasting_mmol_l"].values()) < 0.09
    assert checks["dundee_dense_mmol_l"]["control"]["difference"] > 0.25
    assert all(not p["outside_70_400"] for p in result["forecast_range"].values())


def test_contrasts_and_paper_weighting():
    z = s.evaluate()
    assert not z["level"]["passes"] and not z["change"]["passes"]
    assert z["parallel"]["passes"] is None
    for key, size, mae in [
        ("level", 12, 12.613),
        ("change", 5, 10.009),
        ("parallel", 2, 4.667),
    ]:
        rows = z[key]["cases"]
        assert len(rows) == size
        for row in rows.values():
            for method, values in row["errors"].items():
                errors = [z["level"]["cases"][k]["errors"][method] for k in row["arms"]]
                assert values == pytest.approx(
                    np.array(errors).T @ np.array([1, -1, 1, -1][: len(errors)])
                )
        d = s.partition(rows)
        expected = mean(
            mean(rows[k]["mae"][f.KEY] for k in names) for names in d.values()
        )
        actual = z[key]["methods"][f.KEY]["pooled"]["mae"]
        assert actual == pytest.approx(expected)
        assert actual == pytest.approx(mae, abs=0.001)
        assert len(z[key]["early"]["variants"]) == 120
    assert z["level"]["paired"]["straight"]["bounds"][0] > 0
    assert z["level"]["paired"]["equal"]["bounds"][1] < 0
    assert z["change"]["early"]["flips"]["equal"] == 2
    assert z["change"]["signs"][f.KEY]["clear_total"] == 15
    assert len(z["parallel"]["signs"][f.KEY]["opposite_or_zero"]) == 3
    assert z["parallel"]["signs"][f.KEY]["clear_total"] == 2


def test_simultaneous_bounds_witness_all_readings():
    value = json.loads(b.OUT.read_text())
    assert value["sha256"] == s.SHA
    source = s.evaluate()
    a, d = (np.asarray(value[k]) for k in ("primary", "straight"))
    for mat in (a, d):
        assert np.sum(mat, axis=1) == pytest.approx(np.zeros(3), abs=1e-8)
        assert mat[:, 1] == pytest.approx(np.zeros(3))
    for kind in s.GROUPS:
        cases = value[kind]["cases"]
        for k, data in cases.items():
            row = source[kind]["cases"][k]
            y = np.array(s.combine([source["observed"][key] for key in row["arms"]]))
            assert data["radius"] == pytest.approx(row["margin"])
            for w, score in zip(data["witness"], data["gap"], strict=True):
                assert max(map(abs, w)) <= data["radius"] + 1e-8
                x = y + w
                assert np.mean(abs(a @ x) - abs(d @ x)) == pytest.approx(
                    score, abs=1e-6
                )
            corners = y + data["radius"] * np.array(
                list(itertools.product((-1, 1), repeat=8))
            )
            delta = np.mean(abs(corners @ a.T) - abs(corners @ d.T), axis=1)
            assert min(delta) >= data["gap"][0] - 1e-6
            assert max(delta) <= data["gap"][1] + 1e-6
        assert b.aggregate(cases)["pooled"] == pytest.approx(value[kind]["pooled"])
    lo, hi = value["level"]["pooled"]
    assert lo < 0 < hi
    assert value["level"]["studies"]["diet"][0] > 4.5


def test_return_has_a_time_mask_and_agrees_with_an_independent_integrator(monkeypatch):
    pytest.importorskip("scipy")
    from scipy.integrate import solve_ivp

    bank = s.archive()
    monkeypatch.setattr(s, "LATER", None)
    params = f.development()
    fit = params["joint"][f.KEY]["params"]
    assert fit == pytest.approx(bank["development"]["joint"][f.KEY]["params"], abs=1e-6)
    for study in ("liu", "chen"):
        assert params["transfer"][study][f.KEY]["mae"] == pytest.approx(
            bank["development"]["transfer"][study][f.KEY]["mae"], abs=0.001
        )
    for k in ("cd0", "glic", "met24"):
        arm = bank["fits"][k]
        x = arm["early"]
        with pytest.raises(ValueError):
            f.solve([x + [123.0]], **fit)
        with pytest.raises(ValueError):
            f.forecast(x + [143.0], {}, 0.5)
        velocity = 2.5 * x[4] - 3 * x[3] + 0.5 * x[2]

        def derivative(_, p):
            return [
                p[1],
                -(fit["omega"] ** 2) * p[0] - 2 * fit["zeta"] * fit["omega"] * p[1],
            ]

        z = solve_ivp(
            derivative,
            [0, 2],
            [x[4] - x[0], velocity],
            t_eval=f.HOURS,
            rtol=1e-10,
            atol=1e-10,
        )
        assert z.success
        assert z.y[0] + x[0] == pytest.approx(arm["late"][f.KEY], abs=0.001)
    assert f.solve([[100] * 5], **fit)[0] == pytest.approx([100] * 3)


def test_refit_uses_no_new_targets_and_signed_bounds_are_attainable(monkeypatch):
    pytest.importorskip("scipy")
    saved = json.loads(b.OUT.read_text())
    actual = b.evaluate()
    for name in s.GROUPS:
        assert actual[name]["pooled"] == pytest.approx(saved[name]["pooled"])
        assert actual[name]["half"] == pytest.approx(saved[name]["half"])
    bank = s.archive()
    trial = bank["fits"]["cd6"]
    monkeypatch.setattr(s, "LATER", None)
    params = {k: z["params"] for k, z in bank["development"]["joint"].items()}
    pred, _ = f.forecast(trial["early"], params, bank["weight"])
    for k, data in pred.items():
        assert data == pytest.approx(trial["late"][k], abs=0.01)
