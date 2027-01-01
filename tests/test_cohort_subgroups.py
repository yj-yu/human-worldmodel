"""Reproduce the late within-trial audit. Estimates cannot alter the predictions."""

import json

import numpy as np
import pytest

from tools.evidence import cohort_subgroup_score as s
from tools.evidence import cohort_subgroups as sg


def test_rebuild_from_baselines_and_frozen_parameters():
    locked = s.frozen()
    assert sg.same_forecast(sg.forecast(locked["table1"]), locked)
    for name in ("registry", "expanded"):
        v = locked[name]
        assert v["balance"]["max_gap"] < 1e-8
        for key, block in v["groups"].items():
            total = sum(r["mass"] for r in block.values())
            if key == "bmi":
                assert total < 1  # S2 omitted BMI >= 35
                continue
            assert total == pytest.approx(1)
            for m in ("10", "25"):
                assert sum(
                    a["mass"] * a["a1c"][m] for a in block.values()
                ) == pytest.approx(v["overall"][m])
    with pytest.raises(ValueError):
        sg.forecast({**locked["table1"], "difference": -1.2})
    with pytest.raises(ValueError):
        sg.forecast({**locked["table1"], "age": 38.7})


def test_platform_tolerance_is_limited_to_large_weighted_sums():
    ref = {"group": {"effective": 6633.2437328815, "a1c": -0.412}}

    def check(**kw):
        return sg.same_forecast({"group": {**ref["group"], **kw}}, ref)

    assert check(effective=6633.2437328814)
    assert not check(effective=6633.2437328805)
    assert not check(effective=float("nan"))
    assert not check(a1c=-0.4120000001)
    ref["group"]["auc"] = {"10": 1190.0924889237}
    assert check(auc={"10": 1190.0924889236})
    assert not check(auc={"10": 1190.0924889235})
    assert not check(auc={"25": 1190.0924889237})
    assert not check(extra=1)
    assert not sg.same_forecast({"group": {}}, ref)


def test_reject_transposed_or_corrupted_cells():
    c = s.SOURCE.read_bytes()
    for before, after in [
        (b"-1.06", b"1.06"),
        (b"20-49", b"65-74"),
        (b"20,19", b"20,17"),
        (b"0.3233", b"0.9323"),
        (b"0.03,0.0324", b"0.31,0.0324"),
    ]:
        assert before in c
        with pytest.raises(ValueError):
            s.parse(c.replace(before, after, 1))
    with pytest.raises(ValueError):
        s.parse(c.rsplit(b"\n", 2)[0])
    assert s.read()[15]["observed"] == -1.3
    assert s.read()[-2]["ci"][1] == 0.03


def test_marker_digitization_detects_wrong_sign():
    gray = np.full((1532, 1298), 255, dtype=np.uint8)
    r = s.read()[0]
    for x, w in [(549, 1), (608, 4), (668, 1)]:
        gray[100:111, x - w : x + w + 1] = 0
    assert s.marker(gray, r) < 1
    with pytest.raises(ValueError):
        s.marker(gray, {**r, "observed": 1.06})
    with pytest.raises(ValueError):
        s.marker(gray, {**r, "y": 161})


def test_gradient_loss_invariant_to_common_shifts_not_a_vote_per_pair():
    assert s.score() == json.loads(s.OUT.read_bytes())
    d = s.score()
    for key in ("all", "at_least_20"):
        a, b, c = (d[key][k] for k in s.METHODS)
        assert a["split_doses"] == 10
        assert a["comparisons"] == (22 if key == "all" else 10)
        assert a["cells"] == (26 if key == "all" else 20)
        assert a["gradient"] == pytest.approx(
            np.mean([v["gradient"] for v in a["by_split"].values()])
        )
        assert a["by_split"]["female"]["gradient"] > c["by_split"]["female"]["gradient"]
        assert a["by_split"]["bmi"]["gradient"] > c["by_split"]["bmi"]["gradient"]
        assert a["by_split"]["egfr"]["gradient"] < c["by_split"]["egfr"]["gradient"]
        assert b["cell"] > a["cell"]
    assert d["all"]["registry"]["gradient"] == pytest.approx(0.3535111673)
    assert d["all"]["constant"]["gradient"] == pytest.approx(0.3893333333)
    assert d["all"]["registry"]["inside"] == 16
    shifted = [{**r, "observed": r["observed"] + 1.7} for r in d["rows"]]
    score = s.evaluate(shifted, "registry", 0)
    assert score["gradient"] == pytest.approx(d["all"]["registry"]["gradient"])
    assert score["cell"] > 1
    with pytest.raises(ValueError):
        s.evaluate(shifted, "registry", 100)
