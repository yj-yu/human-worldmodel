"""Rebuild the forward comparisons and check right-hand samples only."""

import json
import math

import numpy as np
import pytest

from tools.evidence import exposure_filter as f
from tools.evidence import exposure_forward as evaluation
from tools.evidence import exposure_profiles as p


def stored():
    return json.loads(evaluation.OUTPUT.read_text())


def test_external_comparison_and_coverage_recomputed():
    data = stored()
    assert data["lock"] == evaluation.LOCK
    assert len(p.SHA) == 11
    assert len({url for _, url, _ in p.requests()}) == 11
    methods = ["prior", "carry", "shrink", "first", "filter", "rescale", "latest"]
    for hour, n in zip(["1", "2", "4"], [28, 22, 14], strict=True):
        pool = data["primary"][hour]
        assert pool["n"] == n
        hits = 0
        for key in p.PRIMARY:
            row = data["trials"][key]
            after = row["rows"][hour]
            full = np.array(row["observed"])
            c = np.array(row["time"])
            assert min(after["time"]) > int(hour)
            assert max(after["time"]) == 24.0
            assert after["history"] == [
                v
                for t, v in zip(c, full, strict=True)
                if t in [1, 2, 4] and t <= int(hour)
            ]
            assert after["observed"] == list(full[(c > int(hour)) & (c <= 24)])
            obs = np.array(after["observed"])
            error = np.mean(abs(np.array(after["predicted"]) - obs))
            hits += sum((obs >= after["low"]) & (obs <= after["high"]))
            assert after["errors"]["filter"]["normalized"] == pytest.approx(
                error / max(full)
            )
        assert pool["hit"] == hits
        for k in methods:
            x = [data["trials"][key]["rows"][hour]["errors"][k] for key in p.PRIMARY]
            assert pool["metrics"][k]["aafe"] == pytest.approx(
                math.exp(np.mean([v["log"] for v in x]))
            )
            assert pool["metrics"][k]["normalized"] == pytest.approx(
                np.mean([v["normalized"] for v in x])
            )
    assert (
        data["primary"]["1"]["metrics"]["filter"]["normalized"]
        > data["primary"]["1"]["metrics"]["prior"]["normalized"]
    )
    assert data["primary"]["2"]["metrics"]["filter"]["normalized"] == pytest.approx(
        0.029235446
    )
    assert (
        data["stress"]["filter"]["normalized"][1]
        < data["stress"]["prior"]["normalized"][0]
    )
    assert "8167502" not in data["trials"] and len(data["excluded_prefix"]) == 4
    assert len(data["reported"]) == 4
    assert (
        data["interaction"]["all"]["input"]["mape_pct"]
        < data["interaction"]["all"]["alternate"]["mape_pct"]
    )


def test_identical_predictions_even_if_future_plasma_is_replaced():
    t, y = p.series(1)
    b = f.Bank("fed", 10.0)
    matrix = b.design(t)
    old = evaluation.score(b, t, y, 2, matrix)
    for name in ("history", "time", "predicted", "low", "high"):
        np.testing.assert_allclose(
            old[name], stored()["trials"]["13171293"]["rows"]["2"][name], atol=2e-6
        )
    y[t > 2] *= 100.0
    new = evaluation.score(b, t, y, 2, matrix)
    for name in (
        "history",
        "time",
        "predicted",
        "low",
        "high",
        "auc",
        "effective_components",
    ):
        np.testing.assert_allclose(old[name], new[name], rtol=0.0, atol=0.0)
    assert new["errors"]["filter"]["mae"] > 100.0 * old["errors"]["filter"]["mae"]


def test_endpoints_clock_units_and_exclusions():
    q = stored()
    assert p.series(6)[1][2] == pytest.approx(259.85, abs=0.02)
    assert np.isnan(p.series(5)[1][2])
    for i in [0, 2, 3]:
        t, c = p.series(i)
        k = p.IDS[i]
        assert c[0] > 0
        assert c.max() < q["reported"][k]["peak"]
        integrated = np.sum(np.diff(t) * (c[:-1] + c[1:]) * 0.5)
        assert integrated == pytest.approx(q["reported"][k]["auc"], rel=0.03)
        assert len(q["reported"][k]["auc_ratio"]) == 3
    assert q["reported"]["13171293"]["peak_ratio"][0] == pytest.approx(1.1312)
    assert q["reported"]["10079507"]["peak_ratio"][0] == pytest.approx(0.87)
