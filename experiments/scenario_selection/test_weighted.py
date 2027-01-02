# SPDX-License-Identifier: MIT
"""Independent checks on synthetic risk arrays, including every tail cutoff."""

from itertools import combinations_with_replacement

import numpy as np
from scipy.optimize import linprog

from weighted import selected_plan


def test_marginals():
    samples = [
        [0.3],
        [0.1] * 7,
        [0.1, 0.1, 0.7],
        [0, 0.25, 0.5, 0.75, 1],
        [0.5, np.nextafter(0.5, 1.0), np.nextafter(0.5, 0.0)],
        [0.5] * 700 + [0.0, 1.0],
        [0, 0, 0.3, 0.3, 0.3, 0.7, 1],
    ]
    gen = np.random.default_rng(52368)
    samples.extend(gen.random(n) for n in range(2, 61))
    for a in samples:
        x = np.array(a)
        plan = selected_plan(x)
        assert len(plan.left) <= len(x)
        assert np.min(plan.probability) > 0
        np.testing.assert_allclose(plan.probability.sum(), 1, rtol=0, atol=4e-15)
        np.testing.assert_allclose(plan.exposures(), 1 / len(x), rtol=0, atol=4e-15)
        w = plan.weight
        low, high = x[plan.left], x[plan.right]
        np.testing.assert_allclose(
            low * w + (1 - w) * high, plan.mean, rtol=0, atol=4e-16
        )
        cost = plan.probability @ (((low + high) / 2 - plan.mean) ** 2)
        d = abs(x - plan.mean)
        extra = plan.exposures(count_slots=True) - 1 / len(x)
        np.testing.assert_allclose(extra @ (d**2), 2 * cost, rtol=0, atol=4e-16)
        i, j, wt = plan.sample(gen)
        assert abs(wt * x[i] + (1 - wt) * x[j] - x.mean()) < 2e-15
    visible = selected_plan([0.1, 0.1, 0.7]).exposures(count_slots=True)
    np.testing.assert_allclose(visible, [0.25, 0.25, 0.5])
    symmetry = selected_plan([0, 0.25, 0.5, 0.5, 0.75, 1])
    np.testing.assert_allclose(symmetry.exposures(count_slots=True), 1 / 6)
    for p in ([], [np.nan], [np.inf], [0.1, -0.1], [[0.5]], [1.1]):
        with np.testing.assert_raises(ValueError):
            selected_plan(p)


def direct_lp(p):
    """Enumerate legal displays from their scores, without using distance matching.

    The variables are probabilities of actual unordered pairs. Columns give
    their weighted case counts, constrained to match the original bank.
    Singleton cases at the mean and zero-weight partners are allowed. Two
    neutral cases can be replaced by singletons without changing any tail.
    """
    n = len(p)
    m = p.mean()
    weighted = []
    positions = []
    for i, j in combinations_with_replacement(range(n), 2):
        if p[i] == p[j]:
            if i != j or p[i] != m:
                continue
            w = 0.5
        else:
            w = (p[j] - m) / (p[j] - p[i])
            if not 0 <= w <= 1:
                continue
        weighted.append(np.bincount([i, j], [w, 1 - w], minlength=n))
        positions.append(np.bincount([i, j], [0.5, 0.5], minlength=n))
    return np.array(weighted).T, np.array(positions)


def lower_envelope():
    rng = np.random.default_rng(6543)
    count = 0
    for n in (4, 8, 16):
        for _ in range(20):
            # Dyadic risk values make the boundary comparisons exact.
            p = rng.integers(0, 33, size=n) / 32
            plan = selected_plan(p)
            u = plan.exposures(count_slots=True)
            bank = np.full(n, 1 / n)
            a, b = direct_lp(p)
            distance = np.abs(p - p.mean())
            # Check every distinct indicator, plus the integrated objective.
            criteria = [(distance >= t).astype(float) for t in np.unique(distance)]
            for h in [*criteria, distance, distance**2]:
                opt = linprog(
                    b @ h, A_eq=a, b_eq=bank, bounds=(0, None), method="highs"
                )
                assert opt.success
                assert abs(h @ u - opt.fun) < 1e-9
                assert h @ (u - bank) >= -1e-13
                count += 1
    return count


def test_lower_envelope():
    assert lower_envelope() >= 180


if __name__ == "__main__":
    test_marginals()
    print(f"Matched {lower_envelope()} independent LPs")
