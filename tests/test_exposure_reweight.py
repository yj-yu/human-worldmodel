"""Regression and decoupling tests for the regional flow distribution."""

import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_reweight as w

TRIALS = json.loads(w.REFERENCE.read_text())
SCORES = json.loads(w.OUT.read_text())


def test_support_and_reference_balance():
    assert sum(v["n"] for v in w.LOCK["profiles"].values()) == 200
    for meal, n in (("fast", 3), ("fed", 2)):
        group = list(w.prior(meal))
        assert len(group) == n * 81
        assert min(weight for _, _, weight in group) > 0.0
        assert sum(weight for _, _, weight in group) == pytest.approx(1.0)
        for key, p, _ in group:
            row = w.LOCK["profiles"][key]
            d = p.disposition()
            assert row["meal"] == meal
            assert 0.0 < p.absorbed <= 1.0
            assert d["availability"] == pytest.approx(
                0.75 if meal == "fast" else 0.75 * 0.8401486989
            )
            assert d["urine"] / d["availability"] == pytest.approx(0.2268094473 / 0.75)
            assert rclose(d["auc"], row["auc"])
        for key, p, _ in w.prior(meal, 1):
            d = w.LOCK["profiles"][key]
            assert p.disposition()["auc"] == pytest.approx(d["auc"])
            assert p.ps == pytest.approx(d["pk"]["ps"])


def rclose(a, b):
    return abs(np.log(a / b)) <= np.sqrt(3) * 0.21 + 1.0e-8


def test_reweighting_moves_probability_and_no_mass():
    item = TRIALS["trials"]["13171293"]
    bank = w.design("fed", 10.0, 1, tuple(item["time"]))
    observed = [item["observed"][item["time"].index(t)] for t in (1.0, 2.0)]
    out = bank.condition(observed)
    for a, b, c in zip(out["mass"], out["other"], out["plasma"], strict=True):
        assert sum(a.values()) == pytest.approx(10.0, abs=1.0e-8)
        assert sum(b.values()) == pytest.approx(10.0, abs=1.0e-8)
        assert a["urine"] == pytest.approx(b["urine"])
        assert a["fat"] - b["fat"] == pytest.approx(b["muscle"] - a["muscle"])
        assert min(a.values()) >= 0.0
        assert c == pytest.approx(
            1000.0 * a["vein"] / bank.variants[0].capacity()["vein"]
        )
    assert out["weights"]["CN_fed"] > 0.84
    assert out["other"][-1]["fat"] > out["mass"][-1]["fat"]
    assert not np.allclose(bank.condition([])["plasma"], out["plasma"])
    for y in ([-1.0], [True], [1.0, 2.0, 3.0, 4.0], [np.nan], [np.inf]):
        with pytest.raises(ValueError):
            bank.condition(y)
    for ts in ([-1.0, 1.0], [1.0, 1.0], [0.004], [0.0, 73.0], [False, np.nan], []):
        with pytest.raises(ValueError):
            w.validate_clock(np.asarray(ts))


def test_no_future_observations_enter_update():
    item = TRIALS["trials"]["13171293"]
    changed = [
        y * 20.0 if t > 2.0 else y
        for y, t in zip(item["observed"], item["time"], strict=True)
    ]
    a = w.replay(item)["rows"]["2"]
    b = w.replay({**item, "observed": changed})["rows"]["2"]
    for k in ("predicted", "low", "high"):
        np.testing.assert_array_equal(a[k], b[k])
        np.testing.assert_allclose(a[k], SCORES["trials"]["13171293"]["rows"]["2"][k])
    assert a["metrics"]["bank"]["mae"] != b["metrics"]["bank"]["mae"]
    assert a["end"] == b["end"]
    assert a["weights"] == b["weights"]


def test_previous_events_sum_and_exchange_identical_for_all_clocks():
    bank = w.RegionalBank("fast", 25, 5, [0.0, 1.0, 2.0, 12.0, 24.0], 1)
    x = bank.condition([380.0, 412.0])
    assert x["residual"] < 1.0e-8
    assert x["mass"][0]["urine"] > 0.0
    assert sum(x["mass"][0].values()) == pytest.approx(125.0)
    assert x["mass"][0]["oral"] >= 25.0
    for j, p in enumerate(bank.variants):
        y = w.paths(replace(p, site="fat"), 25.0, 5, bank.t)
        np.testing.assert_allclose(w.r.plasma(p, y), bank.design[j], rtol=2e-10)
        cp = sum(p.at(1.0 + 24.0 * i, 25.0)["plasma"] for i in range(5))
        assert cp == pytest.approx(bank.design[j, 1], rel=1.0e-9)


def test_all_replay_comparisons_saved_including_failures():
    for key in ("summary", "order_five"):
        rows = SCORES[key]
        assert (
            rows["1"]["score"]["prior"]["normalized"]
            < rows["1"]["score"]["bank"]["normalized"]
        )
        s = rows["2"]["score"]
        assert rows["2"]["n"] == 22
        assert 0.024 < s["bank"]["normalized"] < 0.027
        for z in ("prior", "gain", "simple", "support"):
            assert s["bank"]["normalized"] < s[z]["normalized"]
    for k, trial in SCORES["trials"].items():
        for v in trial["rows"].values():
            for site in ("muscle_store", "fat_store"):
                a = v["end"][site]
                q = TRIALS["trials"][k]
                assert sum(a.values()) == pytest.approx(q["events"] * q["mg"])
                assert min(a.values()) >= 0.0
    assert (
        SCORES["trials"]["10377562"]["rows"]["2"]["metrics"]["support"]["normalized"]
        < SCORES["trials"]["10377562"]["rows"]["2"]["metrics"]["bank"]["normalized"]
    )
