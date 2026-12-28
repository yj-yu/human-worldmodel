"""Cross-check the browser's affine predictions against both frozen artifacts."""

import json
import subprocess
from pathlib import Path

import pytest

from tools.evidence import sole_predict_assets as assets


def test_only_paired_means_and_cohort_scores_are_exported():
    data = assets.load()
    assert assets.OUTPUT.read_text(encoding="utf-8") == assets.render()
    for side in assets.SIDES:
        payload = assets.parameters(data, side)
        assert set(payload) == {"fast", "slow"}
        for target, p in payload.items():
            assert p["n"] >= 30 and p["external"] >= 34
            assert set(p) - {"adaptive"} == {"n", "external", "errors", "fixed", "comfortable", "target"}
            if target == "slow":
                slow = data["repeat_results"]["scores"]["screened"][side]
                assert set(p["errors"]) == set(p["adaptive"]) == set(assets.SIZES)
                for k, scores in p["errors"].items():
                    for method in assets.METHODS:
                        assert scores[method] == slow["budgets"][k]["models"][method]["expected"]
            else:
                assert "adaptive" not in p
                fast = data["transfer_results"]["scores"][side]["main"]["errors"]
                assert p["errors"]["fixed"] == fast["fit"]["loss"]
                assert p["errors"]["copy"] == fast["copy"]["loss"]


def test_two_sites_six_rules_and_all_stance_points_match_the_frozen_estimators():
    data = assets.load()
    raw = subprocess.check_output(
        ["node", str(Path(__file__).with_name("world_sole_predict.cjs"))], text=True
    )
    rows = json.loads(raw)
    assert len(rows) == 2 * (5 + 5 * 6)
    for side, target, rule, k, alpha, points in rows:
        source = data["path_results"]["curves"][side + "C4"]
        if target == "fast":
            fit = data["path_model"]["sides"][side]
            centre = fit["fast"]
            weight = fit["alpha"]
        else:
            fit = data["repeat_model"]["parameters"]["screened"][side]
            centre = fit["slower"]
            weight = fit["adaptive"][str(k)] if rule == "adaptive" else fit["fixed"]
        weight = {"mean": 0, "half": 0.5, "full": 1, "copy": 1}.get(rule, weight)
        assert alpha == pytest.approx(weight, abs=1e-11)
        assert len(points) == 81
        for j, pair in enumerate(points):
            for axis, name in enumerate(["forward", "medial"]):
                x = source[name][0][j] + [7.2, -1.6][axis]
                y = x if rule == "copy" else centre[j][axis] + weight * (x - fit["comfortable"][j][axis])
                assert abs(y - pair[axis]) < 1.1e-6
