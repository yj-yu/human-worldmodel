"""Independently reconstruct the frozen primary comparison and units."""

import json
import math
from copy import deepcopy

import pytest

from tools.evidence import exposure_interval_score as s


def test_primary_means_and_influence_of_high_group():
    a = s.archive()
    d = s.score(s.collect(None))
    assert d == json.loads(s.FILE.read_bytes())
    assert d["advance"] == {"S": True, "H": False}
    predictions = a["forecasts"]
    assert [m for k in s.x.STUDIES for m in predictions[k] if m not in s.x.OLD] == [
        "100",
        "1",
        "5",
        "2.5",
        "100",
    ]
    for label, stats in d["scores"]["test"].items():
        acc = 0
        rm = 0
        for k, arms in predictions.items():
            for m, values in arms.items():
                if m in s.x.OLD:
                    continue
                den = (len(arms) - 2) * 3
                truth = d["fields"][k][m]["steady"]
                pred = values["predicted"][label]
                acc += abs(pred - truth) / den
                rm += abs(math.log(pred / truth)) / den
        assert stats["mae"] == pytest.approx(acc)
        assert stats["factor"] == pytest.approx(math.exp(rm))
    assert d["scores"]["test"]["S"]["mae"] == pytest.approx(1.5897, abs=0.0001)
    for key in ["to25", "known", "without_NCT01924767"]:
        group = d["scores"][key]
        assert group["S"]["mae"] > group["original"]["mae"]


def test_amount_conversion_and_clearance_checks():
    assert s.pct(1_000, 1) == pytest.approx(45.091)
    d = s.score(s.collect(None))
    assert (
        sum(len(fields) for arms in d["checks"].values() for fields in arms.values())
        == 36
    )
    flagged = {
        (k, m, field)
        for k, arms in d["checks"].items()
        for m, fields in arms.items()
        for field, v in fields.items()
        if v["flag"]
    }
    assert flagged == {
        (s.x.TWO, "25", i) for i in ("first", "steady", "steady_clr")
    } | {(s.x.TWO, "100", "steady_clr")}
    for check in d["checks"][s.x.TWO].values():
        assert "first_clr" not in check
    assert d["amount_sensitivity"]["test"]["S"]["mae"] == pytest.approx(
        1.5875, abs=0.0001
    )


def test_invalid_fields_and_time_windows():
    fields = s.collect(None)
    a = deepcopy(fields)
    a[s.x.FOUR]["10"]["steady"] += 1
    with pytest.raises(ValueError, match="Historical"):
        s.score(a)
    a = deepcopy(fields)
    a[s.x.TWO]["25"]["steady12"] = a[s.x.TWO]["25"]["steady"] + 1
    with pytest.raises(ValueError, match="Disjoint"):
        s.score(a)
    d = s.score(fields)
    for p in ("first", "steady"):
        assert len(d["recovery12"][p]) == 4
        assert d["share_scores"][p]["S"]["mae"] < 0.04
        assert d["half_scores"][p]["S"]["mae"] < d["half_scores"][p]["half"]["mae"]
    for a in d["share12"]["steady"]:
        assert a["predicted"]["nominal"] == pytest.approx(a["predicted"]["S"])


def test_archive_guard(tmp_path, monkeypatch):
    path = tmp_path / "changes.json"
    path.write_bytes(s.x.OUT.read_bytes() + b" ")
    monkeypatch.setattr(s.x, "OUT", path)
    with pytest.raises(ValueError, match="predictions"):
        s.collect(None)
