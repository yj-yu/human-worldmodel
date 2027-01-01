"""Registered urine comparisons retain the primary discordant readings."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_urinary_trial_score as s


def test_unblinding_preserves_the_archive_and_failures(tmp_path):
    bad = tmp_path / "trial.json"
    bad.write_bytes(s.u.OUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="archive"):
        s.locked(bad)
    values, amounts = s.collect(None)
    out = s.summarize(values, amounts)
    assert out == json.loads(s.OUT.read_bytes())
    assert out["overall"]["n"] == 12
    assert out["overall"]["passes"] == {"auc": False, "plain": False}
    assert out["first_intervals"]["passes"] == {"auc": True, "plain": True}
    assert all(not v["passes"]["auc"] for v in out["omit"].values())
    assert (
        out["posthoc"]["replace_available_amounts"]["passes"]
        == out["overall"]["passes"]
    )
    assert out["posthoc"]["amount_check"]["NCT01924767"]["difference"][
        1
    ] == pytest.approx([1.2233628, 2.1633728])
    assert values["NCT01924767"]["25"] == {"first": 7.38, "steady": 11.4}
    assert "first" not in out["posthoc"]["clearance_ml_min"]["NCT00558571"]["10"]


def test_equal_weights_and_contrasts():
    values, amounts = s.collect(None)
    out = s.summarize(values, amounts)
    for k, v in out["overall"]["scores"].items():
        by_study = [r["scores"][k] for r in out["trials"].values()]
        assert np.mean([r["mae"] for r in by_study]) == pytest.approx(v["mae"])
        assert np.exp(
            np.mean(np.log([r["factor"] for r in by_study]))
        ) == pytest.approx(v["factor"])
        error = np.array(out["residual"][k])
        assert np.mean(abs(error[:, :, 1] - error[:, :, 0])) == pytest.approx(
            v["change_mae"]
        )
    assert out["overall"]["scores"]["constant"]["change_mae"] == pytest.approx(
        5.63666667
    )
    assert (
        out["overall"]["scores"]["auc_nominal"]["mae"]
        < out["overall"]["scores"]["auc_calibrated"]["mae"]
    )


def test_missing_or_relabelled_values_raise():
    values, amounts = s.collect(None)
    for v in [np.nan, 0, 101]:
        values["NCT00558571"]["25"]["first"] = v
        with pytest.raises(ValueError):
            s.summarize(values, amounts)
    values["NCT00558571"]["25"] = {"AUC": 50}
    with pytest.raises(ValueError, match="Occasion"):
        s.summarize(values, amounts)
