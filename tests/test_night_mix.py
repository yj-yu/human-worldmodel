"""Verify anonymous mixture spreads, masks and the participant bootstrap."""

import json

import numpy as np
import pytest

from tools.evidence import night_mix as mix


def test_two_cues_known_random_or_mixed():
    x = np.stack((np.zeros((12, 1)), np.full((12, 1), 4.0)))
    a, b = zip(*(mix.components(x, np.array([v]), 3) for v in (0, 4)), strict=True)
    boot = np.array([[0, 1], [1, 0], [0, 0], [1, 1]])
    result = mix.estimate(np.array(a), np.array(b), np.eye(2), boot)
    assert result == {
        "matched": 0.0,
        "random": 2.0,
        "mixture": 1.0,
        "random_minus_mixture": 1.0,
        "matched_minus_mixture": -1.0,
        "interval": [-1.0, 0.0],
        "wins": 2,
        "mc_se": 0.0,
    }
    with pytest.raises(ValueError):
        mix.components(x[:, :9], np.array([1]), 3)
    with pytest.raises(ValueError):
        mix.estimate(np.array(a), np.array(b), np.ones((2, 2)), boot)


def independent(paths, y, take):
    """Exhaustively sum all donor pairs with recipients repeated as drawn."""
    n = len(take)
    first = []
    denom = []
    for i in take:
        left = []
        second = []
        for j in take:
            x = paths[j]
            left.append(np.linalg.norm(x - y[i], axis=1).mean())
            for k in take:
                diff = x[::2] - paths[k, 1::2]
                second.append(0.5 * np.linalg.norm(diff, axis=1).mean())
        first.append(sum(left) / n - sum(second) / n**2)
        own = paths[i]
        denom.append(
            np.linalg.norm(own - y[i], axis=1).mean()
            - 0.5 * np.linalg.norm(own[::2] - own[1::2], axis=1).mean()
        )
    return np.mean(denom), np.mean(first)


def test_bootstrap_resamples_both_axes_with_unequal_frequencies():
    rng = np.random.default_rng(312451)
    x = rng.integers(0, 40, size=(3, 48, 12)) * 0.5
    y = rng.integers(0, 40, size=(4, 12)) * 0.5
    parts = [mix.components(x, v, 6) for v in y]
    first = np.stack([p[0] for p in parts])
    spread = np.stack([p[1] for p in parts])
    idx = [0, 1, 0, 2]
    own = np.eye(3)[idx]
    boot = rng.integers(4, size=(87, 4))
    result = mix.estimate(first, spread, own, boot)
    path = x[idx]
    assigned, anon = independent(path, y, range(4))
    np.testing.assert_allclose(
        [result["matched"], result["mixture"]], [assigned, anon], rtol=0, atol=1e-12
    )
    reps = np.array([independent(path, y, s) for s in boot])
    expected = np.percentile(reps[:, 0] - reps[:, 1], [2.5, 97.5])
    np.testing.assert_allclose(result["interval"], expected, rtol=0, atol=1e-12)


def test_switch_and_occupancy_terms_mask_the_same_gaps_on_both_sides():
    rng = np.random.default_rng(101)
    actual = rng.integers(0, 5, size=120)
    actual[[0, 6, 7, 61, 62, 79, 119]] = -1
    paths = [rng.integers(0, 5, size=(120, 16)) for _ in range(3)]
    out = mix.night_parts([(p, mix.base.allocation(p)) for p in paths], actual, 2)

    def score(x):
        v = actual >= 0
        shifts = np.count_nonzero((x[1:] != x[:-1]) & v[1:] & v[:-1])
        times = np.array(
            [
                np.bincount(a[ok], minlength=5)
                for a, ok in zip(x.reshape(2, 60), v.reshape(2, 60), strict=True)
            ]
        )
        return times.ravel() * 0.5, np.array([shifts], float)

    for ix, k in enumerate(mix.MEASURES):
        target = score(actual)[ix]
        bank = np.array([[score(x)[ix] for x in path.T] for path in paths])
        results = mix.estimate(
            *[np.stack([a] * 3) for a in out[k]],
            np.eye(3),
            np.array([[1, 2, 0], [1, 1, 1]]),
        )
        expected = independent(bank, [target] * 3, range(3))
        np.testing.assert_allclose(
            [results["matched"], results["mixture"]], expected, rtol=0, atol=1e-12
        )


def test_published_mixture_decomposes_previously_scored_assignments():
    original = json.loads(mix.study.OUT.read_text())
    text = json.loads(mix.OUT.read_text())
    assert text["fit"] == original["fit"]
    assert text["paths"] == original["paths"] == 32768
    for setting in ("home", "hospital"):
        for group in ("all", "complete", "in_range"):
            before = original[setting][group]
            r = text[setting][group]
            assert (before["people"], before["nights"]) == (r["people"], r["nights"])
            for k in mix.MEASURES:
                ref = before["scores"][k]
                check = r["scores"][k]
                assert ref["matched"] == check["matched"]
                assert ref["permuted"] == check["random"]
                assert (
                    abs(
                        check["matched_minus_mixture"]
                        - check["matched"]
                        + check["mixture"]
                    )
                    < 2e-8
                )
                assert (
                    abs(
                        check["matched_minus_mixture"]
                        - ref["assignment"]
                        - check["random_minus_mixture"]
                    )
                    < 2e-8
                )
                assert 0 <= check["wins"] <= r["people"]
