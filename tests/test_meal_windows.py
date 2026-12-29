"""Exhaust small diagonal boxes independently of the browser window recursion."""

from itertools import combinations_with_replacement, product
import shutil

import numpy as np
import pytest

from tools.evidence import meal_windows as windows
from tools.evidence.meal_dwell import distribution
from tools.evidence.meal_dwell_reconstruction import rebuild


def margins():
    seen = set()
    cells = list(combinations_with_replacement(range(4), 2))
    for total in range(1, 4):
        for atoms in combinations_with_replacement(cells, total):
            a, b = [np.bincount(x, minlength=4) for x in zip(*atoms, strict=True)]
            key = (*a, *b)
            if key not in seen:
                seen.add(key)
                yield a, b
    # Unequal and fractional weights, a zero-stock reset, unused bins
    # and a long horizon in which most of the diagonal is pinned.
    for a, b in (
        ([0.2, 0.8, 0, 0, 0.4, 0.4, 0.5], [0.1, 0.3, 0.6, 0, 0.2, 0.3, 0.8]),
        ([1.3, 0.2, 0.9, 0.7, 0.135, 0.52, 0], [0.17, 0.26, 0.2, 0.68, 0.21, 0.53, 1.705]),
        ([1, 1, 2, 0, 0] + [0] * 10 + [1, 1, 1, 0], [0, 1, 2, 0, 0] + [0] * 10 + [1, 1, 1, 1]),
        ([1], [1]),
    ):
        yield np.asarray(a, float), np.asarray(b, float)


def exhaustive(a, b, capped):
    opening = np.maximum(0, np.r_[0, np.cumsum(a - b)[:-1]])
    floor = np.maximum(0, b - opening)
    upper = rebuild(a, b).diagonal() if capped else np.minimum(a, b)
    options = [(lo,) if abs(hi - lo) < 1e-13 else (lo, hi) for lo, hi in zip(floor, upper, strict=True)]

    def tails(choices):
        for diagonal in product(*choices):
            p = rebuild(a, b, diagonal)
            h = distribution(p)
            yield np.r_[np.cumsum(h[::-1])[::-1] / a.sum(), 0.0]

    vertices = np.array(list(tails(options)))
    lo, hi = vertices.min(axis=0), vertices.max(axis=0)
    interior = [(v[0], v[-1], 0.73 * v[0] + 0.27 * v[-1]) if len(v) == 2 else v for v in options]
    for row in tails(interior):
        assert np.all(lo - 1e-12 <= row) and np.all(row <= hi + 1e-12)
    return lo, hi


@pytest.mark.skipif(not shutil.which("node"), reason="needs the browser kernel under Node")
def test_every_small_vertex_and_intermediate_choice_against_both_optima():
    jobs = [(a, b, sorted(set(range(min(len(a), 15) + 1)) | {len(a), len(a) + 1})) for a, b in margins()]
    assert len(jobs) > 150
    for (a, b, steps), runs in zip(jobs, windows.solve(jobs), strict=True):
        for mode in ("older", "capped"):
            cap = mode == "capped"
            minimum, maximum = exhaustive(a, b, cap)
            for d, run in zip(steps, runs, strict=True):
                assert run["d"] == d
                for side, key, curve in (("low", "minimizer", minimum), ("high", "maximizer", maximum)):
                    bound = run[mode][side]
                    assert abs(bound - curve[min(len(a), d)]) < 1e-12
                    witness = run[mode][key]
                    p = rebuild(a, b, witness)
                    assert abs(np.triu(p, d).sum() / p.sum() - bound) < 1e-12
                    if len(a) > 4:
                        windows.check(a, b, d, witness, bound, capped=cap)


def test_each_threshold_needs_its_own_witness_and_bad_witness_is_rejected():
    a = np.array([1.0, 1.0, 0.0])
    b = np.array([0.0, 1.0, 1.0])
    # In this family T(1) + T(2) = 1. The respective maxima have
    # incompatible diagonals, even under the additional restriction.
    windows.check(a, b, 1, [0.0, 0.0, 0.0], 1.0, capped=True)
    windows.check(a, b, 2, [0.0, 0.5, 0.0], 0.25, capped=True)
    with pytest.raises(ArithmeticError):
        windows.check(a, b, 1, [0.0, 0.5, 0.0], 1.0, capped=True)
    with pytest.raises(ArithmeticError):
        windows.check(a, b, 2, [0.0, 1.0, 0.0], 0.5, capped=True)
    with pytest.raises(ArithmeticError):
        windows.check(a, b, 2, [0.0, 0.3, 0.0], 0.15, capped=True)
