# SPDX-License-Identifier: MIT
"""Verify the survey design, paired intervals and absence of look-ahead."""

import json

import numpy as np
from scipy.stats import t

import aggregate
import body_dimensions as bd
import survey_design as design


def test_empty_design_unit_in_domain():
    # Two strata with two PSUs each. The third and fourth units have no observations.
    frame = np.array([[1, 1], [1, 2], [2, 1], [2, 2]])
    y = np.array([[1.0, 3.0], [4.0, 12.0], [7.0, 21.0]])
    clusters = frame[[0, 0, 1]]
    est, ci, df = design.weighted(y, np.ones(3), clusters, frame)
    np.testing.assert_allclose(est, [4, 12])
    assert df == 2
    # Linearized totals are (-1,1) and (-3,3) in the first stratum.
    np.testing.assert_allclose(ci[1] - est, t.ppf(0.975, 2) * np.array([2.0, 6.0]))
    with np.testing.assert_raises(ValueError):
        design.weighted(y, np.ones(3), clusters, frame[:-1])


def test_gap_accounts_for_shared_people():
    frame = np.array([[1, 1], [1, 2], [2, 1], [2, 2]])
    rng = np.random.default_rng(625)
    n = 151
    y = rng.normal(size=(n, 3))
    w = rng.uniform(0.1, 10, size=n)
    clusters = frame[rng.integers(4, size=n)]
    all_rows = np.ones(n, bool)
    gap, ci, df = design.gap(y, w, clusters, frame, all_rows)
    assert df == 2
    np.testing.assert_array_equal(gap, np.zeros(3))
    np.testing.assert_array_equal(ci, np.zeros((2, 3)))
    selected = y[:, 0] > 0
    d, limits, _ = design.gap(y, w, clusters, frame, selected)
    # Perturb each PSU-weight total and evaluate both ratios, without linearization code.
    delta = 1.0e-6

    def estimate(q):
        return np.average(y[selected], weights=q[selected], axis=0) - np.average(
            y, weights=q, axis=0
        )

    influence = []
    for unit in frame:
        step = w * delta * np.all(clusters == unit, axis=1)
        influence.append((estimate(w + step) - estimate(w - step)) / (2 * delta))
    v = np.asarray(influence).reshape(2, 2, 3)
    se = np.sqrt(np.sum((v[:, 1] - v[:, 0]) ** 2, axis=0))
    np.testing.assert_allclose(d, estimate(w))
    np.testing.assert_allclose(limits[1] - d, t.ppf(0.975, 2) * se, atol=1.0e-8, rtol=0)


def test_cycle_design():
    rng = np.random.default_rng(181)
    data = {k: rng.uniform(size=(40, 12)) for k in "EFGHI"}
    for j, (k, x) in enumerate(data.items()):
        x[:, 4] = 100.0 + 10 * j
        x[:, 8] = 1 + (x[:, 8] > 0.5)
        x[:, 10:12] = [170, 88]
    for cycle in "GHI":
        fixed = bd.training(data, cycle, False)
        rolling = bd.training(data, cycle, True)
        assert fixed[0] == "EF" and rolling[0][-1] < cycle
        for p in (fixed, rolling):
            means = p[2] @ p[3]
            np.testing.assert_allclose(p[3].sum(), 1.0)
            np.testing.assert_allclose(means, 100.0 + 5 * (len(p[0]) - 1))
            pred = bd.predict(p, data[cycle])
            # Both the outcome and the group label of the test stay can be permuted.
            new = data[cycle].copy()
            new[:, [4, 9]] = -333
            np.testing.assert_equal(pred, bd.predict(p, new))
    a = data["H"].copy()
    a[:, 10] += 10
    np.testing.assert_equal(bd.transform(a)[:, :10], bd.transform(data["H"])[:, :10])


def test_survey_scores():
    doc = json.loads(aggregate.reference("survey").read_text())
    assert doc["methods"] == list(design.METHODS)
    rows = doc["domains"]
    total = rows["all"]["n"]
    assert total == 1585
    for prefix in ("bmi_", "glucose_", "ridreth3_"):
        assert sum(q["n"] for k, q in rows.items() if k.startswith(prefix)) == total
    assert rows["female"]["n"] + rows["male"]["n"] == total
    for row in rows.values():
        assert row["n"] >= 50 and 30 <= row["kish"] <= row["n"] and row["df"] == 15
        a, b, c = row["paired_mae"]
        np.testing.assert_allclose(a + b, c, atol=2.0e-9)
        m = np.array(row["metrics"])
        np.testing.assert_allclose(m[2, 0] - m[0, 0], c, atol=2.0e-9)
        assert np.all(abs(m[:, 1]) <= m[:, 0])
        assert np.all(m[:, 4] >= m[:, 3])


def test_dimensions_scores():
    doc = json.loads(aggregate.reference("dimensions").read_text())
    assert doc["paired"] == list(bd.PAIRS) and doc["method"] == list(bd.MODELS)
    for k, count in doc["counts"].items():
        assert count["kept"] + count["omitted"] == count["original"]
    for name, tests in doc["study"].items():
        for keys, panel in tests.items():
            assert max(keys) < name
            assert panel["training_n"] == sum(doc["counts"][k]["kept"] for k in keys)
            results = panel["results"]
            total = results["all"]
            assert total["n"] == doc["counts"][name]["kept"]
            for k, v in results.items():
                if v.get("omitted"):
                    continue
                assert v["n"] >= 50 and v["kish"] >= 30
                assert np.all(np.array(v["mae"]) <= v["rmse"])
                assert np.all(np.abs(v["bias"]) <= v["mae"])
                for field in ("bias", "mae"):
                    values = np.asarray(v[field])
                    diffs = [values[i] - values[j] for i, j in bd.COMPARISONS]
                    np.testing.assert_allclose(v[field + "_change"], diffs, atol=2e-8)
                    if keys != "EF":
                        start = tests["EF"]["results"][k]
                        np.testing.assert_allclose(
                            v["extra_" + field], values - start[field], atol=2e-8
                        )
                gap = np.asarray(v["bias"]) - total["bias"]
                np.testing.assert_allclose(
                    v["gap"], [gap[-1], gap[-1] - gap[0]], atol=2e-8
                )
