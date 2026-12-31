"""Integrity tests for the aggregate masked 75 g study, without data files."""

import json

import numpy as np
import pytest

from tools.evidence import sparse_collection_study as study


def test_primary_and_normalized_subgroups():
    result = json.loads(study.OUTPUT.read_bytes())
    a = result["cohorts"]
    assert result["primary"] == a["sugar"]["paired"]["t60_vs_ends"]
    assert result["digest"] == study.DIGEST
    assert result["freeze"] == study.FREEZE
    assert result["plan"] == study.fit.PLAN
    assert result["primary"]["better"] == 93
    assert result["primary"]["interval"][1] < 0
    assert {k: r["all"]["n"] for k, r in a.items()} == {
        "training": 57,
        "sugar": 95,
        "below60": 56,
        "from60": 39,
        "humet": 15,
        "restV": 10,
        "restA": 10,
        "exerciseV": 9,
        "exerciseA": 9,
    }
    for mask in study.s.VISIBLE:
        for method in study.METHODS:

            def read(k, mask=mask, method=method):
                return a[k]["masks"][mask]["mg"][method]

            for key in ("mae", "bias", "log_mae"):
                assert read("sugar")[key] == pytest.approx(
                    (56 * read("below60")[key] + 39 * read("from60")[key]) / 95,
                    abs=1.3e-7,
                )
    for z in a.values():
        for part in ("all", "restricted"):
            r = z[part]
            assert r["bounds"]["flex"]["n"] == r["n"]
            for b in r["bounds"].values():
                assert b["n"] + b["incompatible"] == r["n"]
                if not b["n"]:
                    continue
                assert b["fixed"] <= b["possible"] <= b["n"]
                assert b["medians"][0] <= b["central"] <= b["medians"][1]
                if "finer_compatible" in b:
                    assert b["finer_compatible"] <= b["finer_mass_inside"] <= b["n"]
        for m in z["masks"].values():
            for band in (m["band"], m["band15"]):
                assert band["inside"] + band["below"] + band["above"] == z["all"]["n"]
                assert band["score"] >= band["width"]
        for q in z.get("paired", {}).values():
            assert q["better"] + q["tie"] + q["worse"] == q["n"]
            assert q["mae"] - q["base"] == pytest.approx(q["change"], abs=1.6e-7)


def test_switching_median_and_boundary_cases():
    base = np.array([3.0, 8.0, 6.0, 12.0, 90.0])
    zero = np.array([0.0, 7.0, 1.0, 8.0, 30.0])
    r = study.needed(base, zero)
    assert np.median(zero + (base - zero) * r["trace"] / 0.03) == pytest.approx(20.0)
    assert r["trace"] != pytest.approx(0.03 * 20 / np.median(base))
    assert not r["inFlow"]
    assert study.needed(base + 25, zero + 25)["trace"] is None
    assert study.needed(base, 0.0 * base)["inTrace"]


def test_zero_width_and_ties():
    ref = np.array([1.0, 2.0, 3.0, 4.0])
    z = study.interval(ref, ref, ref)
    assert z["score"] == 0 and z["coverage"] == 1
    p = study.paired(ref, ref, ref)
    assert p["tie"] == len(ref) and p["change"] == 0
    assert np.all(p["interval"] == 0)
    wrong = study.interval(ref - 1, ref - 0.5, ref)
    assert wrong["score"] == 10.5 and wrong["above"] == len(ref)
