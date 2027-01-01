"""AUC imposes testable limits on a restricted interaction hypothesis."""

import json
import math
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_balance as b
from tools.evidence import exposure_model as m


def test_linear_clearance_and_input_bound_at_all_three_reference_shapes():
    models = m.load()[1]
    for model in models.values():
        pk = model.fast
        for area in (0.75, 1.0, 1.352, 1.58):
            grid = np.linspace(0.2, 1.0 / 0.75, 14)
            ratios = [b.relative_peak(pk, area, float(r)) for r in grid]
            assert min(np.diff(ratios)) > 0.0
            assert ratios[-1] == pytest.approx(b.limit(pk, area, 0.75))
            # Independent time-grid check, including much later times.
            for ratio in (0.77, 1.0, 1.0 / 0.75):
                alt = replace(pk, clearance=pk.clearance * ratio / area)
                assert (ratio / alt.clearance) / (1.0 / pk.clearance) == pytest.approx(
                    area
                )
                c = m.concentration(alt, np.linspace(0.0, 90.0, 90001), ratio)
                assert max(c) / pk.peak()[1] <= ratios[-1] + 1e-8
                assert max(c) / pk.peak()[1] == pytest.approx(
                    b.relative_peak(pk, area, ratio), rel=1e-5
                )
        assert b.compatible(pk, 1.0, 0.85) == 1.0
        assert b.compatible(pk, 1.0, 99.0) is None
        with pytest.raises(ValueError):
            b.limit(pk, 1.0, 1.2)
        with pytest.raises(ValueError):
            b.relative_peak(pk, 0.0, 1.0)
        with pytest.raises(ValueError):
            b.envelope(pk, {"doses": 5})


def test_optimistic_corner_and_inverse():
    data = json.loads(b.OUT.read_text())
    rows = data["limits"]["rifampicin"]
    models = m.load()[1]
    for k, p in rows.items():
        assert p["by_F"]["0.75"]["optimistic"] < 1.6014
        assert p["optimistic_max_F"] > p["max_F"]
        assert b.limit(models[k].fast, 1.352, p["max_F"]) == pytest.approx(1.7514)
        assert b.limit(models[k].fast, 1.4106, p["optimistic_max_F"]) == pytest.approx(
            1.6014
        )
    assert rows["exchange"]["by_F"]["0.55"]["optimistic"] > 1.6014
    assert rows["alternate"]["by_F"]["0.55"]["optimistic"] < 1.6014


def test_probenecid_and_renal_closure():
    case = json.loads(b.OUT.read_text())["probenecid"]
    assert case["parent_ratio"] == pytest.approx(13.8 / 19.7)
    assert case["closure_ratio"] == pytest.approx(15.2 / 32.7 * 1.5347)
    assert case["closure_dose_pp"] == pytest.approx(19.7 * case["closure_ratio"] - 13.8)
    for k, x in case["scenarios"].items():
        f = float(k)
        s = x["renal_share"]
        assert f == pytest.approx(0.197 / s)
        assert x["renal_only"] < 1.5347
        assert x["required_F_other_fixed"] * x["renal_only"] / f == pytest.approx(
            1.5347
        )
        assert s * 15.2 / 32.7 + (1 - s) * x[
            "required_other_ratio_F_fixed"
        ] == pytest.approx(1.0 / 1.5347)
    assert case["scenarios"]["1.0"]["required_F_other_fixed"] > 1.0
    assert b.drive([32.7, 15.2], 100.0, 0.138, 1.0) == pytest.approx(15.2 / 32.7)
    assert b.drive([32.7, 15.2], 100.0, 0.168, 0.2) is None
    assert b.drive([32.7, 15.2], 100.0, 0.168, 0.0) == 1.0
    with pytest.raises(ValueError):
        b.split(1.0, 0.5, 2.0, 0.5)
    with pytest.raises(ValueError):
        b.net_transport(3.0, math.nan, 0.1)
    for branch in case["site"].values():
        records = branch["100/0.138"]["scenarios"]
        assert records["0.0"]["delta"] > 7.0
        assert records["1.0"]["delta"] < -3.0
        assert records["0.75"]["delta"] < 0.0 < records["0.5"]["delta"]
        assert len(branch["120/0.168"]["scenarios"]) == 1


def test_sample_conventions_at_common_hematocrit():
    x = b.blood()
    assert x["whole_ratio"]["0.45"]["whole"] == pytest.approx(66.0)
    assert x["concentration"]["0.45"]["cells"] == pytest.approx(37.0)
    assert x["mass"]["0.45"]["whole"] == pytest.approx(55.0 / 0.632)
    for branch in x.values():
        for g in branch.values():
            assert g["free"] + g["bound"] == pytest.approx(100.0)
            assert g["whole"] == pytest.approx(
                g["plasma_contribution"] + g["cell_contribution"]
            )
