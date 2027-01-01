"""Aggregate checks only. Synthetic visits for numerical and orientation tests."""

import numpy as np
import pytest

from tools.evidence import cohort_order as study


def sample():
    n = study.study.VISITS
    r = np.random.default_rng(421)
    y = np.exp(r.normal(4, 0.3, size=(n, 4)))
    early = np.exp(r.normal(4.2, 0.2, size=(n, 2)))
    grid = np.exp(r.normal(4, 0.4, size=(540, 6)))
    return early, y, grid


def test_unequal_pairs_and_identity_do_not_require_row_order():
    x, y, grid = sample()
    mean, p = study.inputs(x, grid, 0.0281)
    y[:2, 2] = 50
    loss = study.losses(y, mean, p)
    _, _, valid, table = loss
    assert list(valid.sum(axis=0)) == [120, 120, 119, 120]
    assert np.all(table["prior"]["brier"] == 0.25)
    assert np.all(table["prior"]["concordance"] == 0.5)
    expected = study.pool(study.summary(loss))
    for k, row in expected.items():
        assert row["ratio_log_rmse"] ** 2 == pytest.approx(
            2 * np.var(mean[k] - np.log(y), axis=0, ddof=1).mean()
        )
    # Reversing rows complements predictions and changes the orientation
    # of the outcome. A common log bias cancels for each horizon.
    for data in [
        study.losses(y[::-1], *study.inputs(x[::-1], grid, 0.0281)),
        study.losses(y * np.array([0.7, 1.3, 1.7, 4.5]), mean, p),
    ]:
        actual = study.pool(study.summary(data))
        for k in study.METHODS:
            assert actual[k] == pytest.approx(expected[k])
    bands = study.calibration([loss])
    assert bands["prior"][0] == {"n": 479, "confidence": 0.5, "frequency": 0.5}
    assert bands["prior"][1:] == [None] * 4


def test_whole_visit_deletion_and_valid_features():
    x, y, grid = sample()
    first, prob = study.inputs(x, grid, 0.0281)
    items = study.losses(y, first, prob)
    lo, hi = study.deletion(items)["latest"]
    for j in range(len(y)):
        keep = np.arange(len(y)) != j
        cut = study.losses(
            y[keep],
            {k: v[keep] for k, v in first.items()},
            {k: v[keep][:, keep] for k, v in prob.items()},
        )
        result = study.pool(study.summary(cut))
        d = result["both"]["brier"] - result["latest"]["brier"]
        assert lo - 1e-12 <= d <= hi + 1e-12
    for bad in (y, x[:, :1], np.zeros_like(x), np.full_like(x, np.nan)):
        with pytest.raises(ValueError):
            study.inputs(bad, grid, 0.0281)


def test_reference_brier_aggregation_and_crossed_horizons():
    obj = study.read()
    for block in obj["analysis"].values():
        assert not block["passes"]
        assert all(sum(counts) == 0 for counts in block["ties"].values())
        assert block["pooled"]["prior"]["brier"] == 0.25
        for k in study.METHODS:
            for metric in ("brier", "concordance", "ratio_log_rmse"):
                vals = [
                    z[k][metric]
                    for v in block["period_hours"].values()
                    for z in v.values()
                ]
                target = (
                    np.sqrt(np.mean(np.square(vals)))
                    if metric == "ratio_log_rmse"
                    else np.mean(vals)
                )
                assert block["pooled"][k][metric] == pytest.approx(target, abs=1.1e-8)
            assert all(v is None or v["n"] >= 30 for v in block["calibration"][k])
        for k, cell in block["reversals"].items():
            assert cell["switch_right"] + cell["switch_wrong"] == cell["switch"]
            assert cell["switch"] + cell["agree"] == cell["usable"]
            if cell["usable"] == 480:
                assert block["periods"][k]["both"]["concordance"] == pytest.approx(
                    (cell["agree_right"] + cell["switch_right"]) / 480
                )
    p = obj["analysis"]["primary"]
    assert p["pooled"]["both"]["brier"] > p["pooled"]["scale6"]["brier"]
    assert p["by_hour"]["24"]["both"]["brier"] < p["by_hour"]["24"]["scale6"]["brier"]
    assert p["pooled"]["both"]["concordance"] == pytest.approx(750 / 960)
    assert p["pooled"]["scale6"]["concordance"] == pytest.approx(756 / 960)
