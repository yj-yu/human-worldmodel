"""Exchange expectations, missing targets and participant-level recalibration."""

from __future__ import annotations

from fractions import Fraction

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import arrival_shift as sh


def test_every_other_start_and_exact_self_exclusion():
    x = np.array([0.0, 8.0, 16.0])
    y = np.array([2.0, 7.0, 17.0])
    d = y - x
    expected = np.mean([abs(d[i] - d[j]) for i in range(3) for j in range(3) if i != j])
    assert sh.replacement(x, y, d) == pytest.approx(expected)
    with pytest.raises(ValueError):
        sh.replacement(x[:1], y[:1], d[:1])


def test_resampled_medians_omit_all_copies_of_the_recipient():
    rng = np.random.default_rng(879)
    for _ in range(10):
        people = rng.permutation(np.repeat(np.arange(8), rng.integers(1, 12, size=8)))
        counts = np.bincount(people)
        w = rng.multinomial(8, np.ones(8) / 8, size=100)
        w = w[w.max(1) < 8]
        locations = sh.exclude_medians(people, w)
        assert locations.shape == w.shape
        for masses, ix in zip(w, locations, strict=True):
            for who, i in enumerate(ix):
                prior = np.bincount(people[:i], minlength=8)
                left = sum(
                    Fraction(int(n * t), int(c))
                    for j, (n, t, c) in enumerate(
                        zip(masses, prior, counts, strict=True)
                    )
                    if j != who
                )
                stop = Fraction(int(8 - masses[who]), 2)
                recipient = people[i]
                assert recipient != who
                assert (
                    left
                    < stop
                    <= left + Fraction(int(masses[recipient]), int(counts[recipient]))
                )
    with pytest.raises(ValueError):
        sh.exclude_medians(np.array([0, 1]), np.array([[2, 0]]))


def test_offsets_and_decomposition_do_not_swap_future_bins():
    y = np.array(
        [
            [97.0, 92.0, 111.0, 116.0],
            [120.0, 116.0, 126.0, 112.0],
            [99.0, 100.0, 0.0, 100.0],
        ]
    )
    o = y - 4.0
    r = y - 1.0
    n = r + np.array([2.0, 3.0, 2.0, -1.0])
    y[2, 2] = np.nan
    z = sh.Series(y, r, o, n)
    report = sh.per_person(z, "now", "replay", 4)
    assert report["fraction_between"] == 1
    assert report["fraction_positive"] == 1
    assert report["contribution_between"] == 1
    t = sh.trajectory([z] * 10, False)
    assert t["starts"] == 20
    entry = t["leads"]["30"]["mae"]
    assert entry["now"] == entry["replay_plus"]
    assert entry["replay"] == entry["now_minus"]
    one = sh.Series(*[v[:1] for v in (y, r, o, n)])
    group, changes = sh.comparison([z] * 9 + [one], False, "now", "replay", 4)
    assert changes is None and group["swaps"]["people"] == 9
    assert group["swaps"]["ordered_pairs"] == 54
