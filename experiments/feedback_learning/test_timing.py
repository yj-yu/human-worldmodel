# SPDX-License-Identifier: MIT
"""Verify data masks, additivity and independent recovery of the initial estimators."""

import json

import numpy as np

import aggregate
import personal_time as pt
import timing


def test_hidden_revisions():
    rng = np.random.default_rng(833)
    x = rng.normal(size=(5, 4, pt.FEATURES))
    a = x.copy()
    a[:, 1:] += 200
    np.testing.assert_equal(timing.design(a, 2, "early"), timing.design(x, 2, "early"))
    new = x.copy()
    for j in range(pt.D):
        new[:, 3, 2 + 10 * j + np.array(timing.VALUE)] += 10
    np.testing.assert_equal(
        timing.design(new, 2, "timing"), timing.design(x, 2, "timing")
    )
    alt = x.copy()
    alt[:, 3, 2 + 2 * 10 + np.array(timing.VALUE)] -= 100
    np.testing.assert_equal(
        timing.design(alt, 2, "others"), timing.design(x, 2, "others")
    )
    np.testing.assert_equal(timing.design(alt, 3, "own"), timing.design(x, 3, "own"))
    for arm in ("both", "own"):
        assert not np.array_equal(timing.design(alt, 2, arm), timing.design(x, 2, arm))
    assert timing.design(x, 2, "both").shape[1] == pt.FEATURES + 10 * pt.D


def test_timing_gains():
    v = dict(zip(timing.ARMS, [13.0, 10.0, 6.0, 8.0, 2.0], strict=True))
    gains = timing.gains(v)
    assert gains["target"] == 5.0 and gains["others"] == 3.0
    assert gains["total"] == gains["schedule"] + gains["target"] + gains["others"]


def test_timing_outputs():
    def read(name):
        return json.loads(aggregate.reference(name).read_text())

    previous, source, lock, report = map(
        read, ("personal_forecast", "personal", "timing_forecast", "timing")
    )
    assert aggregate.digest(previous) == lock["parent"]
    assert report["labs"] == list(pt.TESTS) == source["labs"]
    assert source["scales"] == report["scales"]
    s = np.asarray(report["scales"])
    for site, v in report["cohorts"].items():
        assert (
            lock["models"][site]["early"]
            == previous["predictions"][site]["forecasts"]["point"]["learned_6"]
        )
        original = source["cohorts"][site]
        assert v["by_test"] == original["by_test"]
        assert v["loss"]["early"] == original["scores"]["learned_6"]["loss"]
        gains = timing.gains(v["loss"])
        for name, q in v["gains"].items():
            np.testing.assert_allclose(q["difference"], gains[name], atol=1e-8)
            np.testing.assert_allclose(
                np.mean(q["by_lab"] / s), q["difference"], atol=1e-8
            )
        for name, prev in original["control"]["tests"].items():
            assert v["original_pairs"]["tests"][name]["pairs"] == prev["pairs"]
        for condition in ("original_pairs", "count_matched"):
            rows = v[condition]["tests"]
            for result in rows.values():
                assert result["pairs"] * 2 == sum(result["own_lower_equal_higher"])
                assert result["max_match_gap"] <= 0.25
                np.testing.assert_allclose(
                    result["mae"][1] - result["mae"][2], result["difference"], atol=1e-8
                )
            a = np.array([rows[k]["mae"] for k in pt.TESTS])
            np.testing.assert_allclose(
                np.mean(a / s[:, None], axis=0), v[condition]["loss"], atol=2e-8
            )
