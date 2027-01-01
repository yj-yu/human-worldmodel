"""A failed renal transfer test is a result to preserve."""

import json

import pytest

from tools.evidence import exposure_strata as s


def test_reserved_inputs_and_timing():
    results = json.loads(s.OUT.read_text())
    assert results["plan"] == s.rev.PLAN and results["lock"] == s.LOCK
    assert results["source"] == s.src.COMMIT
    assert len(list(s.requests())) == 4
    assert all(
        len(digest) == 64 and "esrd" not in url and "urine" not in url
        for _, url, digest in s.requests()
    )
    for role, key in (("test", "Macha2014f"), ("development", "Sarashina2014")):
        d = results[role][key]
        assert d["passed"] == (role == "development")
        assert s.rev.judge(d["summary"]["2"]) == d["passed"]
        for cut in ("1", "2", "4"):
            q = d["summary"][cut]
            assert q["strata"] == list(s.rev.STRATA[1:])
            x = s.rev.aggregate(d["groups"], cut)
            assert q["score"]["power"] == pytest.approx(x["score"]["power"])
        for v in d["groups"].values():
            u = v["models"]["power"]["2"]
            assert min(u["time"]) > 2.0
            assert u["time"][-1] == 24.0
            assert 0.0 < u["urine_final"] < 25.0
            assert 1.0 < u["effective"] <= 243.0
            assert all(0.0 < a <= b for a, b in zip(u["low"], u["high"], strict=True))


def test_stratum_specific_misses_are_distinct_from_trial_average():
    q = json.loads(s.OUT.read_text())
    test = q["test"]["Macha2014f"]
    score = test["summary"]["2"]["score"]
    assert score["power"]["normalized"] > score["unchanged"]["normalized"]
    assert score["power"]["multiplicative"] > score["renal"]["multiplicative"]
    assert score["typical"]["normalized"] < score["power"]["normalized"]
    assert score["power"]["inside"] == 26
    severe = test["groups"]["severe"]["models"]

    def err(name):
        return abs(severe[name]["2"]["last"]["residual"])

    assert err("power") < err("renal") < err("unchanged")
    assert (
        min(
            v["models"]["power"]["2"]["last"]["residual"]
            for k, v in test["groups"].items()
            if k != "normal"
        )
        > 0.0
    )
    other = q["development"]["Sarashina2014"]
    assert (
        max(
            v["models"]["power"]["2"]["last"]["residual"]
            for v in other["groups"].values()
        )
        < 0.0
    )
    dev = other["summary"]["2"]["score"]
    assert dev["prior"]["normalized"] < dev["power"]["normalized"]
    assert test["summary"]["4"]["score"]["power"]["after_4"] < score["power"]["after_4"]
