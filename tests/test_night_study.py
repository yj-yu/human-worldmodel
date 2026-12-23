"""The short-horizon target and the autonomous scores measure different errors."""

import json

import numpy as np
import pytest

from tools.evidence import night_data as data
from tools.evidence import night_kernel as k
from tools.evidence import night_study as study


def test_scored_pair_targets_skip_gaps_and_restart_inputs():
    y = np.array([1, -1, 3, 4, 4, 4])
    obs = k.design([data.Night(0, y)], 6)
    p = np.tile([0.1, 0.2, 0.1, 0.1, 0.5], (6, 1, 1))
    score = study.observed_scores(obs, p)
    assert score["log_loss"].item() == pytest.approx(
        -np.log([0.2, 0.5, 0.5, 0.5]).mean()
    )
    assert score["observed_change"].item() == 0.5
    assert score["predicted_change"].item() == pytest.approx(
        1 - np.mean([0.1, 0.1, 0.5, 0.5])
    )
    errors = (p[[0, 3, 4, 5], 0] - np.eye(5)[[1, 4, 4, 4]]) ** 2
    assert score["brier"].item() == pytest.approx(errors.sum() / 4)
    with pytest.raises(ValueError, match="probability"):
        study.observed_scores(obs, p * 0)


def test_matching_missingness_and_changes_bruteforce():
    rng = np.random.default_rng(784)
    paths = rng.integers(0, 5, size=(120, 8))
    y = rng.integers(0, 5, size=120)
    # Gaps on block boundaries, at the ends, in consecutive positions.
    y[[0, 6, 22, 23, 59, 60, 118, 119]] = -1
    z = study.masked(paths, study.allocation(paths), y)

    def manual(a):
        bins = np.zeros((2, 5))
        switches = 0
        for i, v in enumerate(a):
            if y[i] < 0:
                continue
            bins[i // 60, v] += 0.5
            if i and y[i - 1] >= 0 and a[i - 1] != v:
                switches += 1
        return bins, switches

    expected, switches = manual(y)
    assert z.count == switches
    np.testing.assert_equal(z.actual, expected)
    for j, path in enumerate(paths.T):
        bins, n = manual(path)
        np.testing.assert_equal(z.times[j], bins)
        assert z.flips[j] == n
    score = study.autonomous(paths, y[:, None], blocks=2)
    for name, values, truth in [
        ("energy_minutes", z.times, expected),
        ("switch_crps", z.flips, z.count),
    ]:
        for block in range(2):
            a, b, c, d = values[4 * block : 4 * (block + 1)]
            norm = np.linalg.norm
            direct = (
                sum(norm(s - truth) for s in (a, b, c, d)) / 4
                - (norm(a - b) + norm(c - d)) / 4
            )
            assert score[name][0, block] == pytest.approx(direct)
    with pytest.raises(ValueError, match="pairs"):
        study.energy(paths.T, y, 3)


def test_occupancy_score_alone_cannot_see_fragmentation():
    slow = np.repeat([1, 2], 30)
    rapid = np.tile([1, 2], 30)
    scores = study.autonomous(np.tile(rapid[:, None], (1, 4)), slow[:, None], 2)
    np.testing.assert_equal(scores["energy_minutes"], np.zeros((1, 2)))
    np.testing.assert_equal(scores["switch_crps"], np.full((1, 2), 58.0))


def test_weighting_is_over_people_and_blocks_are_paired():
    nights = [data.Night(i, np.zeros(1)) for i in (1, 1, 2, 3)]
    matrix = study.participants(nights, [True, True, True, False])
    delta = matrix @ np.array([[-5, -4], [-3, -2], [5, 6], [33, 43]])
    assert delta.tolist() == [[-4, -3], [5, 6]]
    reps = study.paired(delta, np.array([[0, 0], [0, 1], [1, 1]]))
    assert reps["difference"] == 1 and reps["mc_se"] == pytest.approx(0.5)
    assert reps["wins"] == 1
    assert reps["interval"] == pytest.approx([-3.275, 5.275])


def test_aggregate_report_keeps_splits_and_units():
    result = json.loads(study.OUT.read_text())
    study.trained()
    assert result["draws"] == 32768 and result["blocks"] == 16
    for group, n in (("hospital", 22), ("home", 38)):
        assert result[group]["all"]["people"] == n
        for scope in ("all", "complete"):
            z = result[group][scope]
            assert z["pairs"] <= z["nights"] * 720
            assert set(z["methods"]) == set(k.METHODS)
            for row in z["methods"].values():
                minutes = [
                    sum(row[prefix + s] for s in data.STAGES)
                    for prefix in ("minutes_", "actual_minutes_")
                ]
                assert minutes[0] == pytest.approx(minutes[1], abs=1e-6)
                if scope == "complete":
                    assert minutes[0] == pytest.approx(360)
            for a, b in study.CONTRASTS:
                for key, r in z["contrasts"][a + "_minus_" + b].items():
                    assert r["difference"] == pytest.approx(
                        z["methods"][a][key] - z["methods"][b][key], abs=2e-8
                    )
                    assert 0 <= r["wins"] <= z["people"]
                    assert r["interval"][0] <= r["interval"][1]
