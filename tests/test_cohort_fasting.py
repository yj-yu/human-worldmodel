"""Frozen scores for NHANES fasting scenarios, without the source files."""

import hashlib
import math

import pytest

from tools.evidence import cohort_fasting_score as score


def test_frozen_masked_analyses():
    assert (
        hashlib.sha256(score.OUT.read_bytes()).hexdigest()
        == "f46f5f15d0029c47622fa83520292e030884c8d51f91fc63e5182674fc249576"
    )
    record = score.read()
    assert record["selected"] == "a1c"
    assert set(record["evaluations"]) == set(score.PERIODS)
    for era, result in record["evaluations"].items():
        future = era == "later"
        base = result["weighted"]
        n, outside, df = (217, 16, 15) if future else (299, 30, 32)
        assert base["n"] == n and base["outside"] == outside
        assert result["supported"]["n"] == n - outside
        assert result["unweighted"]["effective"] == n
        assert ("unbridged" in result) != future
        assert ("asian" not in result["groups"]) and ("20-44" not in result["groups"])
        for cell in result["groups"].values():
            assert cell["n"] >= 30 and 0 < cell["effective"] <= cell["n"]
            assert set(cell) == {"n", "effective", "scores"}
        if not future:
            assert not set(score.g.GROUPS).intersection(result["groups"])
        s = base["scores"]
        assert list(s) == list(score.MODELS)
        for v in s.values():
            assert sum(
                v[k] for k in ("lower_miss", "upper_miss", "coverage")
            ) == pytest.approx(1)
            assert v["crossing"] == 0 and v["width"] > 0
            assert abs(v["bias"]) <= v["mae"] <= v["rmse"]
            assert math.isclose(
                3 * v["mql"], 0.5 * v["mae"] + 0.1 * v["interval_score"], abs_tol=3e-7
            )
        for pair, stats in result["comparisons"].items():
            x, y = pair.split("-")
            for metric, d in stats.items():
                assert d["delta"] == pytest.approx(
                    s[x][metric] - s[y][metric], abs=2e-7
                )
                assert d["df"] == df and d["se"] > 0 and d["lo"] < d["delta"] < d["hi"]
        assert (s["profile"]["mae"] < s["a1c"]["mae"]) == future
        assert 0.75 < s["a1c"]["coverage"] < 0.80 and s["a1c"]["mae"] > 30
        for metric in score.PRIMARY:
            assert result["comparisons"]["a1c-constant"][metric]["hi"] < 0
            d = result["comparisons"]["profile-a1c"][metric]
            assert d["lo"] < 0 < d["hi"]
