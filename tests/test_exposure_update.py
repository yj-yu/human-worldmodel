"""Refit the development gains and replay the frozen update without using late readings."""

import itertools
import json
from statistics import mean

import numpy as np
import pytest

from tools.evidence import exposure_update as f
from tools.evidence import exposure_update_score as s


def test_one_more_observation_has_a_strict_cutoff(monkeypatch):
    saved = s.archive()
    monkeypatch.setattr(s, "LATER", None)
    assert f.simplify(f.evaluate(), 12) == saved
    assert saved["development"]["mae"]["offset"] == pytest.approx(9.3284, abs=0.0001)
    assert len(saved["groups"]) == 9
    for g in saved["groups"].values():
        start, end, obs = g["early"]
        assert g["pred"]["offset"] == pytest.approx(
            [obs - (end - start) * 0.25, obs - (end - start) * 0.75]
        )
        assert g["pred"]["restart"][1] == pytest.approx(start)
        for t in ([start, end, obs, 110], [start, end], [start, end, np.nan]):
            with pytest.raises(ValueError):
                f.forecast(t, saved["gain"])
    assert f.forecast([90, 120, 80], [1, 1])["slope"] == [40.0, -40.0]


def test_equal_trial_weights_in_training_and_test():
    data = f.development()
    bank = s.archive()
    for k, study in data.items():
        train = {x: j for x, j in data.items() if x != k}
        gains = f.learn(train)
        assert gains == pytest.approx(bank["development"]["folds"][k]["gain"])
        duplicated = {**study, **{"again_" + name: y for name, y in study.items()}}
        assert f.learn(data | {k: duplicated}) == pytest.approx(bank["gain"])
    r = s.cases(bank)
    comp = s.comparison(r)
    assert comp["passes"] and sum(comp["wins"].values()) == 4
    assert not comp["wins"]["symptoms"]
    for m, stat in comp["methods"].items():
        v = mean(mean(r[k]["mae"][m] for k in names) for names in f.EARLY.values())
        assert stat["pooled"]["mae"] == pytest.approx(v)
    assert comp["methods"]["offset"]["pooled"]["mae"] == pytest.approx(7.837, abs=0.001)
    assert comp["methods"]["straight"]["pooled"]["mae"] == pytest.approx(
        19.241, abs=0.001
    )
    saved = json.loads(s.OUT.read_text())
    assert s.simplify(comp["methods"]) == saved["methods"]
    assert saved["without_tcf"]["passes"] and saved["without_villareal"]["passes"]


def test_documented_miss_and_opposite_contrast():
    bank = s.archive()
    rows = s.cases(bank)
    screen = s.screens(bank, rows)
    assert len(screen["observed"]["below_fasting"]) == 9
    assert len(screen[f.KEY]["below_fasting"]) == 8
    assert screen[f.KEY]["outside_70_400"] == []
    assert screen["observed"]["outside_70_400"][0][:2] == ["carrier", 240]
    assert (
        min(screen["observed"]["active_minus_placebo"])
        > 0
        > max(screen["offset"]["active_minus_placebo"])
    )
    assert (
        max(screen["observed"]["active_minus_placebo"])
        < 2 * bank["groups"]["active"]["margin"]
    )
    z = s.historical(bank, rows)
    assert z["cases"]["carrier"]["contains"] == [False, True]
    assert sum(v["low"][1] < 70 for v in z["cases"].values()) == 9
    saved = json.loads(s.OUT.read_text())
    assert s.simplify(z) == saved["historical"]
    assert s.simplify(screen) == saved["screen"]


def test_joint_readings_are_counted_once():
    saved = json.loads(s.OUT.read_text())
    j = s.maps()
    for m in f.REF:
        result = saved["joint_bounds"][m]
        assert result["pooled"][1] < 0 and result["without_tcf"][1] < 0
        for k, row in result["cases"].items():
            v = saved["cases"][k]
            y = np.array(v["early"] + v["target"])
            r = f.axis(v["study"], k)[3]
            for g, d in zip(row["gap"], row["witness"], strict=True):
                assert max(map(abs, d)) <= r + 1e-8
                assert np.mean(
                    abs(j[f.KEY] @ (y + d)) - abs(j[m] @ (y + d))
                ) == pytest.approx(g, abs=1e-7)
            corners = y + r * np.array(list(itertools.product((-1, 1), repeat=5)))
            delta = np.mean(abs(corners @ j[f.KEY].T) - abs(corners @ j[m].T), axis=1)
            assert min(delta) >= row["gap"][0] - 1e-7
            assert max(delta) <= row["gap"][1] + 1e-7


def test_upper_and_lower_certificates():
    pytest.importorskip("scipy")
    saved = json.loads(s.OUT.read_text())
    result = s.evaluate()
    for m in f.REF:
        assert saved["joint_bounds"][m]["pooled"] == pytest.approx(
            result["joint_bounds"][m]["pooled"]
        )
