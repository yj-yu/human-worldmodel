# SPDX-License-Identifier: MIT
"""Independently reconcile the released tables for the information experiment."""

import json

import numpy as np

import aggregate
import personal_time as pt


def equal(x, y):
    np.testing.assert_allclose(x, y, rtol=1e-7, atol=2e-8)


def test_personal_report():
    lock = json.loads(aggregate.reference("personal_forecast").read_text())
    table = json.loads(aggregate.reference("personal").read_text())
    assert table["labs"] == list(pt.TESTS) == lock["labs"]
    assert table["units"] == list(pt.UNITS) == lock["units"]
    assert table["weights"] == lock["weights"]
    assert table["scales"] == lock["scales"]
    assert aggregate.digest(lock) == table["forecast"]
    assert table["bootstrap"] == {"seed": 81934, "replicates": 4000}
    s = np.asarray(table["scales"])
    for key, r in table["cohorts"].items():
        assert r["n"] >= r["any"] >= max(r["by_test"]) >= min(r["by_test"]) >= 50
        received = np.asarray(r["with_a_new_reading"])
        assert np.all(np.diff(received, axis=0) >= 0)
        assert np.all(received[-1] <= r["by_test"])
        for item in r["scores"].values():
            equal(item["loss"], np.mean(item["mae"] / s))
            assert np.all(np.abs(item["bias"]) <= item["mae"])
        for name, item in r["paired"].items():
            equal(item["difference"], np.mean(item["by_lab"] / s))
            if name.startswith("interval_"):
                bands = r["intervals"][name[9:]]
                expected = (
                    np.array(bands["adaptive"]["score"]) - bands["constant"]["score"]
                )
            else:
                a, b = name.split("-")
                expected = np.array(r["scores"][a]["mae"]) - r["scores"][b]["mae"]
            equal(item["by_lab"], expected)
        for h, pair in r["intervals"].items():
            equal(
                pair["constant"]["width"], np.asarray(lock["clocks"][h]["constant"]) * 2
            )
            for val in pair.values():
                equal(val["mean_coverage"], np.mean(val["coverage"]))
                equal(val["mean_score"], np.mean(val["score"] / s))
                equal(val["mean_width"], np.mean(val["width"] / s))
                assert np.all(np.array(val["score"]) >= val["width"])
        learning = r["learning"]
        assert learning["sizes"] == lock["training_sizes"]
        assert len(learning["loss"]) == lock["permutations"] == 12
        equal(learning["mean"], np.mean(learning["loss"], axis=0))
        equal(learning["sd"], np.std(learning["loss"], axis=0, ddof=1))
        equal(learning["mean_scaled_sd"], np.mean(learning["forecast_sd"] / s, axis=1))
        for condition in r["perturbation"].values():
            assert len(condition["loss"]) == lock["perturbations"] == 8
        pairs = r["control"]
        for j, name in enumerate(pt.TESTS):
            test = pairs["tests"][name]
            before, after = pairs["before_after_matching_limit"][j]
            assert r["by_test"][j] >= 2 * before >= 2 * after
            assert after == test["pairs"]
            assert test["max_scaled_gap"] <= 0.25
            assert 2 * after == sum(test["own_lower_equal_higher"])
            equal(test["difference"], test["mae"][1] - test["mae"][2])
        matrix = np.array([pairs["tests"][name]["mae"] for name in pt.TESTS])
        equal(pairs["loss"], (matrix / s[:, None]).mean(axis=0))
        for entry in r["groups"].values():
            if "omitted" in entry:
                continue
            cells = entry["by_test"]
            assert min(z["n"] for z in cells.values()) >= 50
            if len(cells) < pt.D:
                assert "summary" not in entry
                continue
            loss = np.array([cells[name]["mae"] for name in pt.TESTS]) / s[:, None]
            equal(entry["summary"]["loss"], loss.mean(0))
            equal(entry["summary"]["change"], np.diff(loss.mean(0))[0])
        assert any(k.startswith("source_") for k in r["groups"]) == (key == "eicu")
