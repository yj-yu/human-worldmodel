"""Tests of predeclared scores and secondary diagnostics on aggregate or synthetic data."""

import hashlib
import itertools
import json

import numpy as np
import pytest

from tools.evidence import cohort_addenda as trial
from tools.evidence import cohort_addenda_cases as cases
from tools.evidence import cohort_addenda_score as s
from tools.evidence import cohort_addenda_source as src


def test_never_fill_a_missing_pair_with_a_recorded_difference():
    x = {
        "a1c": np.array([7.0, 8.0, 9.0, 10.0]),
        "fpg": np.array([140.0, 160.0, 150.0, np.nan]),
    }
    columns = {j: np.array([-0.8, -0.2, -0.5, -0.8]) for j in s.OUTCOME}
    columns[410] = np.array([np.nan, 7.8, 8.5, 40.0])
    columns[394] = np.array([100.0, 120.0, 130.0, 100.0])
    y, checks = s.read_pairs(x, columns)
    assert np.array_equal(np.isnan(y["a1c"]), [1, 0, 0, 1])
    assert checks["a1c"]["checks"]["Dif_HbA1c"]["post_minus_pre"] == 2
    assert checks["a1c"]["missing"] == checks["a1c"]["invalid"] == 1
    assert checks["fpg"]["checks"]["Dif_Glicose"]["available"] == 3
    assert columns[410][-1] == 40.0


def test_public_summaries_reproduce_the_documented_time_order_and_denominators():
    data = json.loads(s.SCORE.read_bytes())
    assert data["release"] == src.DOI
    assert (
        data["prediction_file_sha256"]
        == hashlib.sha256(trial.LOCK.read_bytes()).hexdigest()
    )
    assert data["plan_commit"].startswith("51749793")
    for k, endpoint in data["results"].items():
        assert all(
            q["available"] == q["post_minus_pre"] == 95
            for q in data["checks"][k]["checks"].values()
        )
        for arm, n in zip(trial.fit.ARMS, (46, 49), strict=True):
            d = endpoint[arm]
            assert d["n"] == n
            for group in d["strata"].values():
                assert min(group["yes"]["n"], group["no"]["n"]) >= trial.MIN_CELL
                assert group["yes"]["n"] + group["no"]["n"] == n
            for q in d["models"].values():
                assert q["bias"] == pytest.approx(
                    q["mean_change"] - d["mean_change"], abs=2e-7
                )
                assert q["rmse"] ** 2 == pytest.approx(
                    sum(q["mse_parts"].values()), abs=1e-5
                )
    h = data["results"]["a1c"]["dapagliflozin"]
    assert h["mae_differences"]["kinetics-common"] == {
        "difference": -0.0116432,
        "low": -0.0449048,
        "high": 0.019332,
    }
    assert h["threshold"]["integrated"]["observed"] == 0.5
    assert h["threshold"]["integrated"]["central90_coverage"] == pytest.approx(35 / 46)
    f = data["results"]["fpg"]["dapagliflozin"]
    assert f["mae_differences"]["baseline-common"]["high"] < 0
    assert f["mae_differences"]["profile-labs"]["low"] > 0


def test_mean_correction_excludes_each_own_measurement_and_pilot_identity_is_exact():
    e = np.array([-0.4, 0.7, 1.3, -0.2, -1.5, 3.0])
    for j, v in enumerate(cases.loo(e)):
        assert v == pytest.approx(e[j] - np.delete(e, j).mean())
    for m in range(1, len(e)):
        losses = []
        for subset in itertools.combinations(range(len(e)), m):
            losses.extend((np.delete(e, list(subset)) - e[list(subset)].mean()) ** 2)
        assert cases.expected_mse(e, m) == pytest.approx(np.mean(losses))
    with pytest.raises(ValueError):
        cases.expected_mse(e, len(e))


def test_subset_decomposition_shares_interaction_and_keeps_sign():
    base = np.array([2.0, 0.0, 1.0])
    y = {m: base * (4.0 + (m & 1) - 2 * ((m & 3) == 3)) for m in range(16)}
    phi = cases.shapley(y)
    np.testing.assert_allclose(phi["age"], 0.0, atol=1e-10)
    np.testing.assert_allclose(phi["bmi"], -base)
    np.testing.assert_allclose(phi["duration"], 0.0)
    with pytest.raises(ValueError):
        cases.shapley({k: v for k, v in y.items() if k != 4})


def test_baseline_adjustment_matches_centered_design():
    a = np.array([1, 0] * 20, bool)
    h = np.linspace(7, 9, len(a))
    y = (h - 8) * 0.3 + np.where(a, -0.7, -1.0)
    assert cases.ancova(a, h, y)["means_se"] == [[-0.7, 0.0], [-1.0, 0.0]]
    with pytest.raises(ValueError):
        cases.ancova(a, np.ones(40), y)


def test_case_analysis_uses_frozen_predictions_and_never_overwrites_primary_loss():
    file = json.loads(cases.FILE.read_bytes())
    assert file["scoring_sha256"] == hashlib.sha256(s.SCORE.read_bytes()).hexdigest()
    data = json.loads(s.SCORE.read_bytes())
    assert file["status"].startswith("exploratory")
    assert file["replication"]["a1c"]["difference_field"]["n"] == 96
    assert file["replication"]["a1c"]["paired"]["n"] == 95
    for k, report in file["replication"].items():
        np.testing.assert_array_equal(
            np.round(report["difference_field"]["means_se"], 3), cases.SUPPLEMENT[k]
        )
        for arm, z in file["diagnostics"][k].items():
            d = data["results"][k][arm]
            for key, q in z["pilot"].items():
                assert d["models"][key]["mae"] == q["raw_mae"]
                assert q["n"] == d["n"]
                assert q["loo_rmse"] ** 2 == pytest.approx(
                    q["variance"] * q["n"] / (q["n"] - 1), abs=1.0e-5
                )
            delta = sum(row["difference"] for row in z["added_loss"].values())
            assert delta == pytest.approx(
                d["mae_differences"]["profile-labs"]["difference"], abs=3.0e-7
            )
