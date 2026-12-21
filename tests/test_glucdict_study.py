"""Check the Glucdict folder analysis against pooling the actual rows."""

from __future__ import annotations

from itertools import combinations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import glucdict_study as gd


def test_folder_merge_is_cell_weighted_and_not_window_weighted():
    rng = np.random.default_rng(805)
    ids = np.repeat(np.arange(13), np.arange(4, 17))
    y = rng.normal(100, 15, (len(ids), 2, 2))
    a = y + rng.standard_normal(y.shape) * (20 - ids[:, None, None])
    b = y + rng.standard_normal(y.shape) * (7 + ids[:, None, None])
    y[rng.random(y.shape) < 0.12] = np.nan
    y[ids == 4, 0, 1] = np.nan
    estimators = {k: a if k == "archive" else b for k in gd.r.METHODS}

    def compare(labels):
        return gd.rec.score.report(labels, y, np.ones(len(y), bool), estimators)

    score = compare(ids)
    assert score["people_issued"] == 13 and score["people"] == 12
    ref = score["changes"][gd.PRIMARY]
    report = gd.sensitivity(ids, y, a, b, ref)
    assert report["merges"] == 78 and report["omissions"] == 12
    pooled = []
    for i, j in combinations(range(13), 2):
        recoded = np.where(ids == j, i, ids)
        losses = []
        for k in np.unique(recoded):
            sel = recoded == k
            if not np.isfinite(y[sel]).any(0).all():
                continue
            diff = np.abs(a[sel] - y[sel]) - np.abs(b[sel] - y[sel])
            losses.append(np.nanmean(diff, axis=0))
        avg = np.mean(losses, axis=0)
        pooled.append([(avg / [20, 15]).mean(), *avg.mean(0)])
    for i, name in enumerate(("scaled", "glucose", "pulse")):
        v = np.asarray(pooled)[:, i]
        result = report[name]["merge"]
        np.testing.assert_allclose(result["range"], [v.min(), v.max()])
        assert result["negative"] == (v < 0).sum()
        assert result["positive"] == (v > 0).sum()
    with pytest.raises(AssertionError):
        gd.sensitivity(ids, y, b, a, ref)
    assert gd.folder_labels({"rows": score})["rows"]["folders"] == 12
    assert "people_issued" not in gd.folder_labels(score)
    assert gd.folder_labels(score)["folders_issued"] == 13


def test_small_counts_do_not_expose_scores_and_broken_values_fail():
    y = np.zeros((5, 2, 2))
    ids = np.arange(5)
    assert "omitted" in gd.sensitivity(ids, y, y, y, {})
    bad = y.copy()
    bad[0, 0, 0] = np.inf
    for incorrect in ((bad, y, y), (y, bad, y), (y, y, bad), (y[:4], y, y)):
        with pytest.raises(ValueError):
            gd.sensitivity(ids, *incorrect, {})
