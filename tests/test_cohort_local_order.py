"""Leave-pair-out regression, synthetic tests and aggregate consistency."""

from math import atan, pi

import numpy as np
import pytest

from tools.evidence import cohort_local_order as fit


def test_predictive_t_distribution():
    x = np.linspace(-8, 8, 501)
    np.testing.assert_allclose(
        fit.student(x, 1), [0.5 + atan(v) / pi for v in x], atol=1e-14
    )
    np.testing.assert_allclose(
        fit.student(x, 2), 0.5 + 0.5 * x / np.sqrt(2 + x * x), atol=1e-14
    )
    for df, q in [
        (10, 1.3721836411102863),
        (11, 1.3634303180205214),
        (12, 1.3562173340231976),
        (13, 1.3501712887800512),
    ]:
        assert fit.upper(df) == pytest.approx(q, abs=3e-10)
        np.testing.assert_allclose(
            fit.student(-x, df), 1 - fit.student(x, df), atol=1e-14
        )


@pytest.mark.parametrize("model", fit.MODELS)
def test_no_held_target_changes_the_fit(model):
    rng = np.random.default_rng(108)
    x = np.exp(rng.normal(3, size=(16, 2)))
    y = rng.normal(2, size=(16, 4))
    center = rng.normal(size=(16, 4))
    z, o = fit.design(x, center)[model]
    i, j = 2, 13
    use = ~np.isin(np.arange(16), [i, j])
    f = fit.predict(z, o, y, use, i, j)
    assert f.df == 14 - z.shape[1] - 1
    raw = np.column_stack([np.ones(len(x)), z])
    beta = np.linalg.lstsq(raw[use], (y - o)[use], rcond=None)[0]
    expected = (raw[i] - raw[j]) @ beta + o[i] - o[j]
    leverage = np.sum(((raw[i] - raw[j]) @ np.linalg.pinv(raw[use])) ** 2)
    s2 = np.sum((raw[use] @ beta - (y - o)[use]) ** 2, axis=0) / f.df
    np.testing.assert_allclose(f.log_ratio, expected, atol=1e-12)
    np.testing.assert_allclose(f.scale, np.sqrt(s2 * (2 + leverage)), atol=1e-12)
    if model == "fixed":
        ref = np.log(x[i, 1] / x[j, 1])
        np.testing.assert_allclose(f.log_ratio, ref)
        np.testing.assert_allclose(
            f.scale, np.sqrt(2) * np.std((y - o)[use], axis=0, ddof=1)
        )
    y[~use] = np.nan
    same = fit.predict(z, o, y, use, i, j)
    np.testing.assert_array_equal(same.probability(), f.probability())
    other = fit.predict(z, o, y, use, j, i)
    np.testing.assert_allclose(other.probability(), 1 - f.probability(), atol=1e-14)
    with pytest.raises(ValueError):
        fit.predict(z, o, y, np.ones_like(use), i, j)
    with pytest.raises(ValueError):
        fit.predict(z, o, y, use, i, i)


def test_degenerate_training_data_rejected():
    x = np.ones((16, 2))
    y = np.zeros((16, 4))
    keep = np.arange(16) >= 2
    with pytest.raises(ValueError, match="Rank deficient"):
        fit.predict(x, y, y, keep, 0, 1)
    with pytest.raises(ValueError, match="Degenerate"):
        fit.predict(x[:, :0], y, y, keep, 0, 1)


def test_locally_calibrated_probabilities_preserve_the_six_hour_order():
    results = fit.read()
    assert results["passes"]
    for period, block in results["periods"].items():
        assert period in ("evening", "morning")
        a = block["all"]
        assert a["fixed"]["brier"] < a["scale6"]["brier"] < a["update"]["brier"]
        assert block["delete_one"]["overall"][1] < 0
        for table in [a, *block["hours"].values()]:
            for left, right in [("fixed", "scale6"), ("mechanistic", "update")]:
                for k in ("log_rmse", "concordance"):
                    assert table[left][k] == table[right][k]
    pooled = results["pooled"]["all"]
    for k, row in pooled.items():
        for m, score in row.items():
            vals = [
                v[m]
                for b in results["periods"].values()
                for key, v in b["all"].items()
                if key == k
            ]
            assert score == pytest.approx(
                np.sqrt(np.mean(np.square(vals))) if m == "log_rmse" else np.mean(vals),
                abs=2e-8,
            )
    assert pooled["fixed"]["brier"] == pytest.approx(0.13726, abs=1e-5)
    assert pooled["fixed"]["concordance"] == 0.7875
    assert pooled["fixed"]["coverage"] == 0.8
