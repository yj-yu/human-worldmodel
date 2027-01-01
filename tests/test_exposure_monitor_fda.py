"""Late fed empagliflozin trial summaries and graph uncertainty."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_monitor_fda as d


def test_registered_clock_and_quantities():
    assert set(d.POINTS) == set(d.PRIMARY) | set(d.TRANSFER)
    assert sum(map(len, d.POINTS.values())) == 13
    for k in d.POINTS:
        v = d.inputs(k)
        assert set(v["early"]) == {1, 2, 6, 12, 24}
        assert v["early"][24] == d.f.ARMS[k].read()[24]
        assert set(v["later"]) == ({34, 48, 72} if v["mg"] == 25 else {34, 48})
        assert v["later"][34] > v["later"][48] > 0
        assert d.inputs(k, 1)["later"][48] - v["later"][48] == pytest.approx(d.pixel(k))
    assert d.inputs("lina", -1)["later"][72] == 0.0
    with pytest.raises(ValueError):
        d.inputs("three10R")
    area = {"title": "AUC0-tz of Empagliflozin", "timeFrame": "6h,12h,24h,34h,48h,72h"}
    toy = {
        "protocolSection": {
            "identificationModule": {
                "nctId": "NCT03259490",
                "orgStudyIdInfo": {"id": "1361-0003"},
            }
        },
        "resultsSection": {"outcomeMeasuresModule": {"outcomeMeasures": [area]}},
    }
    d.check_registry("three25T", toy)
    with pytest.raises(ValueError):
        d.check_registry("three10T", toy)
    area["timeFrame"] = area["timeFrame"].replace("34", "36")
    with pytest.raises(ValueError):
        d.check_registry("three25T", toy)


def test_crossed_readings_require_both_improvements():
    l = np.array([[-1.0, -1.0, -1.0, -1.0], [0.2, -1.0, -1.0, -1.0]])
    r = np.array([[-1.0, -1.0, -1.0, -1.0], [-1.0, -1.0, 2.0, -1.0]])
    test = d.paired(l, r)
    assert test["n"] == 4 and test["all"] == 1
    assert test["wins"] == [4, 4, 2, 4]
    assert test["max"][0] < 0
    assert d.ranges(l)["all"] == 1
    with pytest.raises(ValueError):
        d.offsets(None, "xr25", 5)


def test_independent_rescoring_by_clock_and_all_displacements():
    results = json.loads(d.OUT.read_text())
    assert results["plan"] == d.PLAN
    for run in ("central", "refined"):
        info = results[run]
        row = info["groups"]
        data = {k: d.inputs(k) for k in d.PRIMARY}
        for v in row.values():
            for x in v["fit"].values():
                x["later"] = {int(h): a for h, a in x["later"].items()}
        scores = d.m.score(data, row, d.m.REPORT, include=lambda h, y, z: h in (34, 48))
        for k, q in scores.items():
            assert info["primary"][k] == pytest.approx(q, abs=1e-9)
        assert d.verdict(scores, info["trials"])["passed"]
        assert (
            scores[d.m.MAIN]["mae"] < scores[d.SCALE]["mae"] < scores[d.m.BASE]["mae"]
        )
        assert scores["wide_last"]["mae"] < scores[d.m.MAIN]["mae"]
    for k in ("three25T", "three10T"):
        a, b = (results[q]["trials"][k] for q in ("central", "refined"))
        assert a[d.m.MAIN]["mae"] > a[d.m.BASE]["mae"]
        assert b[d.m.MAIN]["mae"] < b[d.m.BASE]["mae"]
    small, big = (results["stress"][q]["primary"] for q in ("1", "2"))
    assert small["n"] == big["n"] == small["all"] == 3**14
    assert big["all"] < big["n"] == big["wins"][0]
    assert max(small["max"]) < 0 < max(big["max"])
    assert all(v["verdict"]["passed"] for v in results["axes"].values())
