# SPDX-License-Identifier: MIT
"""Consistency checks on public aggregates. No patient data or models needed."""

import json

import numpy as np

import aggregate
import records
import scoring


def read(name):
    report = json.loads(aggregate.reference(name).read_text())
    assert tuple(report["labs"]) == tuple(records.LABS)
    assert tuple(report["units"]) == tuple(records.UNITS)
    return report


def agree(a, b):
    # JSON numbers are rounded to ten decimal places.
    np.testing.assert_allclose(a, b, rtol=1e-9, atol=5e-10)


def test_points_linkage():
    dev, cal, lock, pts = map(
        read, ("development", "calibration", "forecast", "points")
    )
    assert pts["scales"] == dev["scales"]
    assert lock["forecasts"]["last"] == lock["last"]
    assert pts["panel"]["total"] == lock["observed"]["n"]
    assert pts["panel"]["any"] <= lock["observed"]["any"]
    assert set(lock["forecasts"]) == set(pts["scores"]) == set(dev["scores"])
    assert pts["scores"][dev["retained"]] == pts["scores"]["rule"]
    for x in dev["weights"].values():
        w = np.asarray(x["by_lab"])
        assert w.shape == (len(records.LABS), len(x["order"]))
        assert np.min(w) >= 0
        agree(w.sum(1), np.ones(w.shape[0]))
    for score in pts["scores"].values():
        agree(np.array(score["mae"]) / pts["scales"], score["scaled"])
        agree(np.mean(score["scaled"]), score["loss"])
    for group in pts["groups"].values():
        assert min(group["lab"]) >= 100
        assert max(group["lab"]) <= group["any"] <= pts["panel"]["any"]
    q = pts["intervals"]
    assert all(q[k] == v for k, v in cal["intervals"].items())
    assert q["n"] == pts["panel"]["lab"]
    agree(q["rank"], (9 * (np.array(q["calibration_n"]) + 1) + 9) // 10)
    agree(q["fraction"], np.array(q["hits"]) / q["n"])
    agree(q["width"], 2 * np.array(q["radius"]))
    assert q["all_covered"] <= q["complete_n"] == pts["panel"]["all"]


def test_points_contrasts():
    pts = read("points")
    assert pts["resampling"] == {"seed": scoring.SEED, "repetitions": scoring.REPEATS}
    for key, pair in pts["paired"].items():
        a, b = (pts["scores"][k] for k in key.split("-"))
        delta = np.array(a["mae"]) - b["mae"]
        agree(delta, pair["raw_lab_difference"])
        agree(np.mean(delta / pts["scales"]), pair["difference"])
        agree(a["loss"] - b["loss"], pair["difference"])
        assert (
            sum(pair["lower_equal_higher"]) == pair["eligible"] == pts["panel"]["any"]
        )
        agree(
            np.array(pair["lower_equal_higher"]) / pair["eligible"], pair["fractions"]
        )
    first = pts["paired"]["hybrid-last"]["ci95"][1] < 0
    second = pts["paired"]["hybrid-learned"]["ci95"][1] < 0
    assert (
        first
        == pts["test_primary_favors_hybrid"]
        == pts["additional_rule_test_reached"]
    )
    assert pts["additional_rule_test_favors_hybrid"] == (first and second)


def test_display_contrasts():
    pts, lock, d = map(read, ("points", "forecast", "displays"))
    assert d["complete"] == pts["panel"]["all"] <= d["displayable"]
    assert d["displayable"] == lock["observed"]["complete"]
    for g in ("last", "hybrid"):
        for pair in d[g]["agreement"].values():
            agree(pair["gap"], pair["same"] - pair["different"])
        for k, row in d[g]["displays"].items():
            for value, array in zip(
                d["columns"], ("lab_brier", "lab_mismatch", "lab_shift"), strict=True
            ):
                agree(row[value], np.mean(row[array]))
            agree(row["brier"] + row["mean_variance"], row["mismatch"])
            assert np.min(row["lab_brier"]) >= 0
            assert np.all(np.array(row["lab_brier"]) <= row["lab_mismatch"])
            if k == "uniform":
                assert row["mean_absolute_shift"] == 0

    def vector(g, k):
        return np.array([d[g]["displays"][k][v] for v in d["columns"]])

    for key, pair in d["paired"].items():
        g, k = key.split("/")
        if "-" in g:
            a, b = g.split("-")
            expected = vector(a, k) - vector(b, k)
        else:
            a, b = k.split("-")
            expected = vector(g, a) - vector(g, b)
        agree(pair["difference"], expected)
