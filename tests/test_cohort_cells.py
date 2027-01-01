"""Later survey cross-table check, synthetic unit fixtures only."""

from itertools import combinations

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import intersections as x
from tools.evidence import cohort_cells as cc


def test_thresholds_filter_cells_using_raw_and_effective_support():
    assert cc.eligible(np.ones(30), np.ones(30, bool))
    assert not cc.eligible(np.ones(29), np.ones(29, bool))
    assert not cc.eligible(np.array([31] + [1] * 29), np.ones(30, bool))
    q = g.generate(430)
    w = np.full(430, 1 / 430)
    support = cc.support(q, w)
    for k, ix in cc.TABLES.items():
        d = support[k]
        mask = dict(x.cells(q, ix))
        assert d["possible"] == len(mask)
        assert d["weight"] == pytest.approx(
            sum(v.sum() / 430 for v in mask.values() if v.sum() >= 30)
        )
        assert set(d["retained"]) == {k for k, v in mask.items() if v.sum() >= 30}


def test_independent_contrast_check_with_exact_shifts():
    q = g.generate(3000, seed=4)
    y = np.stack([q["age"], q["bmi"]], axis=1)
    z = y.copy()
    z[:, 1] += q["group"] * 5 + q["female"]
    w = np.linspace(1, 2, len(y))
    w /= w.sum()
    support = cc.support(q, w)
    support["age_sex_group"]["retained"] = []
    scores = cc.scores(q, w, y, z, support)
    assert scores["tables"]["age_sex_group"]["contrasts"] == {"terms": 0, "mae": None}
    err = []
    for name, axes in cc.TABLES.items():
        if len(axes) != 2 or 2 not in axes:
            continue
        masks = dict(x.cells(q, axes))
        keys = support[name]["retained"]
        for a, b in combinations(keys, 2):
            if a.split("/")[:2] != b.split("/")[:2]:
                continue

            def diff(data, a=a, b=b, m=masks):
                return np.average(data[m[a]], weights=w[m[a]], axis=0) - np.average(
                    data[m[b]], weights=w[m[b]], axis=0
                )

            err.extend(abs(diff(y) - diff(z)))
    assert scores["category_only"]["terms"] == len(err) > 0
    assert scores["category_only"]["mae"] == pytest.approx(np.mean(err))
    zero = cc.scores(q, w, y, y + 2, support)
    assert zero["main"]["mae"] == pytest.approx(0, abs=1e-13)
    assert zero["cross_means"]["mae"] == pytest.approx(2)


def test_retained_support_and_pooling_do_not_count_replicates():
    record = cc.read()
    assert record["decision"] == "lower"
    assert record["exam"]["n"] == 383 and record["fasting"]["n"] == 201
    for k in ("exam", "fasting"):
        for rec in record[k]["support"].values():
            assert set(rec) == {"possible", "retained", "weight"}
            assert len(rec["retained"]) <= rec["possible"]
            assert 0 <= rec["weight"] <= 1
    for k, number in zip(("exam", "fasting"), (4, 1), strict=True):
        assert len(record[k]["support"]["age_sex_group"]["retained"]) == number
    full = cc.combined(record["exam"], record["fasting"])
    for seed, models in record["pooled_errors"].items():
        for mode, results in models.items():
            for k, z in results.items():
                assert z["terms"] == full[seed][mode][k]["terms"]
                assert z["mae"] == pytest.approx(full[seed][mode][k]["mae"], abs=2e-9)
        assert models["joint"]["main"]["terms"] == 145
        assert models["joint"]["category_only"]["terms"] == 30
        f = record["fasting"]["seeds"][seed]["joint"]
        assert f["main"]["terms"] == 5 and f["category_only"]["terms"] == 0
        assert f["tables"]["age_sex_group"]["contrasts"] == {"terms": 0, "mae": None}
    assert cc.gate(cc.combined(record["fasting"], record["fasting"])) == "unavailable"
    full["240401"]["independent"]["main"]["mae"] = 0
    assert cc.gate(full) == "mixed"
