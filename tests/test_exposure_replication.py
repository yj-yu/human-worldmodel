"""Prospectively specified replay of new *aggregate* plasma series."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_replication as r

D = json.loads(r.OUT.read_text())
A = D["arms"]


def test_version_and_clock_lock():
    assert D["plan"] == r.src.PLAN
    assert D["source"] == r.src.COMMIT
    requests = list(r.src.requests())
    assert len(requests) == 25
    assert all(u.startswith("https://") and len(h) == 64 for _, u, h in requests)
    assert all(r.src.COMMIT in u for _, u, _ in requests[:-1])
    assert [r.src.clock(t) for t in [1.02, 1.06, 2.08, 4.121, 23.0, 23.88, 24.03]] == [
        1.0,
        1.0,
        2.08,
        4.12,
        23.0,
        24.0,
        24.0,
    ]
    with pytest.raises(ValueError):
        r.src.check(b"corrupted", requests[0][-1])
    assert "2" not in A["heise10"]["rows"]
    assert "2" not in A["heise25"]["rows"]
    assert list(A["triple"]["rows"]) == ["0", "1"]
    assert A["gem0"]["rows"]["2"]["last"]["hour"] == 23.0


def test_no_double_counting_or_selection_by_error():
    groups = r.PRIMARY
    assert groups["Macha2014"] == ["shared", "gem0"]
    assert sum(map(len, groups.values())) == 7
    assert not {"prob0", "rif0", "war0", "hailat_fast", "triple"}.intersection(
        {v for g in groups.values() for v in g}
    )
    assert D["results"]["passed"]
    for name, g in (("primary", groups), ("clinical", r.CLINICAL)):
        for t in ("1", "2", "4"):
            entry = r.aggregate(A, g, t)
            saved = D["results"][name][t]
            assert entry["publications"] == saved["publications"]
            for model, s in entry["score"].items():
                assert s == pytest.approx(saved["score"][model])
    q = D["results"]["primary"]["2"]
    assert (len(q["publications"]), q["n"], q["inside"]) == (4, 55, 50)
    assert r.criterion(q)
    assert q["score"]["bank"]["normalized"] == pytest.approx(0.06414947)
    assert q["score"]["bank"]["mae"] < q["score"]["empirical"]["mae"]
    assert not r.criterion(D["results"]["primary"]["4"])
    c = D["results"]["clinical"]["2"]
    assert (len(c["publications"]), c["n"], c["inside"]) == (2, 52, 28)
    assert not r.criterion(c)
    assert c["score"]["bank"]["mae"] > c["score"]["prior"]["mae"]
    for v in A.values():
        for t, row in v["rows"].items():
            assert min(row["time"]) > int(t)
            assert row["n"] == len(row["time"]) == len(row["prediction"])
            assert min(row["prediction"]) > 0.0
            assert sum(row["weights"].values()) == pytest.approx(1.0)
            assert v["mg"] in (10, 25)


def test_blind_future_and_repeated_posteriors():
    y = {
        1.0: 100.0,
        2.0: 140.0,
        3.0: 120.0,
        4.0: 95.0,
        6.0: 70.0,
        12.0: 35.0,
        24.0: 10.0,
    }
    a = r.arm(y, "chen_fast", order=1)["rows"]
    b = r.arm(
        {z: v if z <= 2.0 else 2 * v for z, v in y.items()}, "chen_fast", order=1
    )["rows"]
    assert a["2"]["weights"] == b["2"]["weights"]
    assert a["2"]["metrics"]["bank"]["mae"] != b["2"]["metrics"]["bank"]["mae"]
    np.testing.assert_array_equal(a["2"]["prediction"], b["2"]["prediction"])
    assert a["4"]["weights"] != b["4"]["weights"]


def test_timing_of_interactions_is_not_fixed_by_paired_area():
    p = r.w.r.Circulation(**json.loads(r.w.r.OUT.read_text())["fast"])
    for key, v in D["ddi"].items():
        assert min(v["observed_ratio"]) > 0.0
        if key == "war":
            continue
        q = r.alter(p, p.disposition(), v["auc"], 1.0)
        assert q.disposition()["auc"] / p.disposition()["auc"] == pytest.approx(
            v["auc"]
        )
        assert q.disposition()["availability"] == pytest.approx(
            p.disposition()["availability"]
        )
        h = np.asarray(v["time"])
        pred = r.dynamic(v["auc"], v["meal"], h, 1, 1)
        np.testing.assert_allclose(pred, v["regional"], rtol=2.0e-8)
    assert D["ddi"]["rif"]["early"][0] > 1.8
    assert D["ddi"]["rif"]["early"][1] < 1.05
    assert D["ddi"]["prob"]["early"][0] < 1.2
    assert D["ddi"]["prob"]["late"][0] > 1.6


def test_interval_area_against_telescoping_occupancy():
    p = r.w.r.Circulation(**json.loads(r.w.r.OUT.read_text())["fast"])
    daily = r.w.r.matrix(p, 24.0)
    # One day following dose five equals five days after dose one.
    unit = np.eye(daily.shape[0])[0]
    y = unit.copy()
    for _ in range(4):
        y = y @ daily + unit
    total = r.w.r.integrals(p)["auc"]
    tail = unit @ np.linalg.matrix_power(daily, 5)
    n = len(y) - 4
    future = np.linalg.solve(-r.w.r.generator(p)[:n, :n].T, tail[:n])
    auc = 1000.0 * future[r.w.INDEX["vein"]] / p.capacity()["vein"]
    assert r.interval(p, y) == pytest.approx(total - auc, abs=1.0e-7)
