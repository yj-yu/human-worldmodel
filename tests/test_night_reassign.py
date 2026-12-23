"""Age is reassigned at the donor level, not one epoch or night at a time."""

import itertools
import json

import numpy as np
import pytest

from tools.evidence import night_reassign as study

age = study.age
base = study.base
k = base.k


def test_frozen_column_is_equivalent_to_direct_logit_calculation():
    assert [age.bucket(x) for x in (19, 25, 27, 28, 42, 43, 70, 95, 101)] == [
        25,
        25,
        25,
        30,
        40,
        45,
        70,
        95,
        95,
    ]
    with pytest.raises(ValueError, match="integer"):
        age.bucket(45.2)
    raw = study.frozen()
    coeff = np.asarray(raw["age"])
    model = age.generator(raw, 38)
    state = k.State(5)
    state.ingest(np.arange(5))
    state.ingest(np.array([2, 1, 4, 0, 3]))
    observed = model.conditional("memory", 181, state)
    x = np.column_stack((state.features(181), -np.ones(5)))
    z = np.einsum("ij,ijk->ik", x, coeff[state.stage])
    np.testing.assert_allclose(
        observed, k.softmax(model.offset[state.stage] + z), atol=1e-13
    )
    # Building a second generator cannot mutate the first or published weights.
    other = age.generator(raw, 95)
    assert not np.allclose(other.conditional("memory", 181, state), observed)
    assert raw == study.frozen()


def test_every_permutation_and_a_direct_bootstrap_agree():
    s = np.random.default_rng(29).normal(size=(5, 5, 4))
    s[:, 3, :] = s[:, 2, :]
    baseline = np.zeros((5, 4))
    report = study.estimate(s, baseline)
    ix = np.arange(5)
    all_scores = np.array([s[ix, list(p)].mean() for p in itertools.permutations(ix)])
    assert report["matched"] == pytest.approx(all_scores[0])
    assert report["permuted"] == pytest.approx(all_scores.mean())
    assert report["assignment"] == pytest.approx(all_scores[0] - all_scores.mean())
    indices = np.random.default_rng(4943).integers(5, size=(5000, 5))
    intervals = [s[i, i].mean() - s[i[:, None], i].mean() for i in indices]
    np.testing.assert_allclose(
        report["interval"], np.percentile(intervals, [2.5, 97.5]), atol=1e-13
    )
    changed = study.estimate(
        s + np.arange(5)[:, None, None] + np.arange(5)[None, :, None], baseline
    )
    assert changed["assignment"] == pytest.approx(report["assignment"])
    assert changed["permutation_p"] == report["permutation_p"]
    np.testing.assert_allclose(changed["interval"], report["interval"])


def test_no_discrimination_when_every_donor_column_is_the_same():
    matrix = np.broadcast_to(np.array([1, 6, 2])[:, None, None], (3, 3, 4)).astype(
        float
    )
    result = study.estimate(matrix, np.ones((3, 4)))
    assert result["permutation_p"] == 1 and result["assignment"] == 0
    assert result["mc_se"] == 0
    with pytest.raises(ValueError):
        study.reassignment(matrix[:2])
    # The average loss after reassignment differs from scoring an average path.
    point = study.point(
        np.array([[[1], [3]], [[1], [3]]]), np.zeros((2, 1)), np.array([[2], [2]])
    )
    assert point["permuted_mae"] == 1 and point["permuted"] == 2


def test_tied_night_ids_need_one_age_each():
    row = study.data.Night
    with pytest.raises(ValueError, match="Inconsistent"):
        study.cues([row(5, np.zeros(2), 45), row(5, np.zeros(2), 50)])


def test_age_free_scores_reproduce_and_assignment_signs_are_consistent():
    result = json.loads(study.OUT.read_text())
    original = json.loads(base.OUT.read_text())
    for g, n in (("home", 38), ("hospital", 22)):
        assert result[g]["all"]["people"] == n
        for scope in ("all", "complete", "in_range"):
            z = result[g][scope]
            assert z["people"] <= n
            for metric, stats in z["scores"].items():
                if scope != "in_range":
                    assert (
                        stats["age_free"]
                        == original[g][scope]["methods"]["memory"][metric]
                    )
                assert stats["assignment"] == pytest.approx(
                    stats["matched"] - stats["permuted"], abs=2e-8
                )
                assert 0 < stats["permutation_p"] <= 1
                assert stats["matched_minus_free"]["difference"] == pytest.approx(
                    stats["matched"] - stats["age_free"], abs=2e-8
                )
