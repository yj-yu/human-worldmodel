"""Cross-check search without Sleep-EDF or machine learning dependencies."""

import itertools
import json

import numpy as np
import pytest

from tools.evidence import night_gaps as g


def test_every_count_vector_has_the_expected_multiplicity_free_representation():
    rows = g.choices([2, 3])
    assert rows.shape == (15 * 35, 10)
    check = set()
    for path in itertools.product(range(5), repeat=5):
        check.add(
            tuple(
                np.r_[
                    np.bincount(path[:2], minlength=5),
                    np.bincount(path[2:], minlength=5),
                ]
            )
        )
    assert set(map(tuple, rows)) == check
    assert g.choices([]).shape == (1, 0)
    for bad in (-1, 0, 0.25, 61):
        with pytest.raises(ValueError):
            g.choices([bad])


def minutes(labels):
    # Independent of the generator, masking and completion search.
    return np.eye(5)[labels].reshape(-1, 60, 5).sum(axis=1) * 0.5


def direct(bank, weights, y):
    delta = np.linalg.norm((bank - y).reshape(len(bank), bank.shape[1], -1), axis=-1)
    d = bank[:, ::2] - bank[:, 1::2]
    spread = np.linalg.norm(d.reshape(len(bank), bank.shape[1] // 2, -1), axis=-1)
    return weights @ (delta.mean(axis=1) - 0.5 * spread.mean(axis=1))


@pytest.mark.parametrize(
    "missing", [(), (1,), (55, 56, 61, 121, 165), (11, 12, 15, 16, 22)]
)
def test_pruned_extrema_match_full_relabeling(missing, monkeypatch):
    rng = np.random.default_rng(191)
    truth = rng.integers(0, 5, 180)
    bank = np.array(
        [[minutes(rng.integers(0, 5, 180)) for _ in range(12)] for _ in range(5)]
    )
    # Coincidence at an anchor exercises exact zero-distance terms, including
    # the case where every block varies and the fixed part is empty.
    y = truth.copy()
    for block in range(3):
        ids = [i for i in missing if i // 60 == block]
        y[ids] = np.arange(len(ids)) % 5
    bank[0, 0] = bank[2, 4] = minutes(y)
    weights = np.array(
        [[1, -1, 0, 0, 0], [0, 0, 2 / 3, -1 / 3, -1 / 3], [0, 1, 0, -1, 0]]
    )
    penalty = 0.5 * np.linalg.norm(
        (bank[:, ::2] - bank[:, 1::2]).reshape(5, 6, -1), axis=2
    ).mean(axis=1)
    truth[list(missing)] = -1
    task = g.Task(bank, penalty, truth, weights)
    monkeypatch.setattr(g, "CHUNK", 17)
    values = []
    for labels in itertools.product(range(5), repeat=len(missing)):
        y = truth.copy()
        y[list(missing)] = labels
        values.append(direct(bank, weights, minutes(y)))
    l, h = task.extrema()
    np.testing.assert_allclose(l, np.min(values, axis=0), rtol=0, atol=2e-12)
    np.testing.assert_allclose(h, np.max(values, axis=0), rtol=0, atol=2e-12)
    if missing:
        grid = g.choices(task.gaps)
        exact = np.array([task.score(v) for v in grid])
        for anchor in [
            grid[0],
            grid[-1],
            np.concatenate([(np.arange(5) < n).astype(int) for n in task.gaps]),
        ]:
            at, low, high = task.surround(grid, anchor)
            np.testing.assert_allclose(at, task.score(anchor), atol=1e-12)
            assert np.all(low <= exact + 1e-11)
            assert np.all(high >= exact - 1e-11)


def test_clipped_ages_keep_one_donor_vote_per_person():
    night = g.study.data.Night
    n = np.zeros(720)
    nights = [night(1, n, 17), night(1, n, 17), night(2, n, 22), night(3, n, 53)]
    w = np.array(list(g.coefficients(nights, [25, 55, 85])))
    np.testing.assert_allclose(w.sum(axis=-1), 0, atol=1e-15)
    np.testing.assert_array_equal(w[0], w[1])
    np.testing.assert_array_equal(w[1], w[2])
    np.testing.assert_allclose(w[0, 1], [0, 0, 1 / 3, -1 / 3, 0])
    np.testing.assert_allclose(w[3, 1], [0, 0, -2 / 3, 2 / 3, 0])
    np.testing.assert_allclose(w[3, 2], [-1, 0, 0, 1, 0])


def test_soft_label_enclosure_is_independent_of_the_integer_search():
    rng = np.random.default_rng(182719)
    for sizes in ((0, 0, 0), (60, 1, 2), (0, 2, 0), (5, 10, 15)):
        y = rng.integers(0, 5, (3, 60))
        for j, size in enumerate(sizes):
            y[j, :size] = -1
        points = np.stack([(y == k).sum(axis=1) for k in range(5)], axis=1) * 0.5
        gaps = np.array(sizes)[:, None] * 0.5
        bank = rng.dirichlet([1] * 5, (4, 12, 3)) * 30
        # Force exact hits at the center. A zero distance should not give
        # nan or a spurious zero upper bound.
        bank[0, 2] = points + gaps / 5
        bank[1, 0] = points + gaps / 5
        bank[3, 1] = points + gaps / 5
        weights = np.array([[1, -1, 0, 0], [0, 1, -1, 0], [1 / 3, 1 / 3, 1 / 3, -1]])
        penalty = 0.5 * np.linalg.norm(
            (bank[:, ::2] - bank[:, 1::2]).reshape(4, 6, -1), axis=2
        ).mean(axis=1)
        a, b = g.soft_enclosure(bank, penalty, y.ravel(), weights)
        for columns in itertools.product(np.eye(5), repeat=3):
            z = direct(bank, weights, points + gaps * columns)
            assert np.all(a <= z + 2e-12) and np.all(z <= b + 2e-12)
        for _ in range(80):
            z = direct(bank, weights, points + gaps * rng.dirichlet([0.75] * 5, size=3))
            assert np.all(a <= z + 2e-12) and np.all(z <= b + 2e-12)


def test_frozen_completions_reconcile_to_both_masked_analyses():
    report = json.loads(g.OUT.read_text())
    old = json.loads(g.base.OUT.read_text())
    earlier = json.loads(g.study.OUT.read_text())
    assert report["draws"] == old["draws"] == earlier["paths"] == 32768
    assert report["base"] == old["frozen"] == earlier["base"]
    assert report["age_fit"] == earlier["fit"]
    for cohort in ["home", "hospital"]:
        r = report[cohort]
        assert r["people"] == old[cohort]["all"]["people"]
        assert r["nights"] == earlier[cohort]["all"]["nights"]
        assert r["missing"] == old[cohort]["sample"]["missing_epochs"]
        assert r["vectors"] >= r["largest_search"] > 0
        slow = r["slow_minutes"]
        assert (
            slow["observed"][0] == earlier[cohort]["all"]["minutes"]["3+4"]["observed"]
        )
        assert (
            slow["observed"][0]
            < slow["observed"][1]
            <= slow["observed"][0] + 0.5 * r["missing"] / r["people"] + 1e-8
        )
        ref = old[cohort]["all"]["contrasts"][g.NAMES[0]]["energy_minutes"]
        ag = earlier[cohort]["all"]["scores"]["energy_minutes"]
        masked = [
            ref["difference"],
            ag["assignment"],
            ag["matched_minus_free"]["difference"],
        ]
        for key, v in zip(g.NAMES, masked, strict=True):
            x = r["contrasts"][key]
            assert x["masked"] == v
            lo, hi = x["completed"]
            lower, upper = x["soft_outer"]
            assert lower <= lo <= hi <= upper
            win_min, win_max = x["improved"]
            assert lo <= hi and 0 <= win_min <= win_max <= r["people"]
