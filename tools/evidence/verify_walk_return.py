"""Independent finite-mixture check using numerical integration and linear programming.

Run with the optional biomechanics dependencies. No per-bout output.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

if __package__:
    from . import walk_return_data as data, walk_return_bound as analytic
else:
    import walk_return_data as data
    import walk_return_bound as analytic


def grid(size):
    # Integrate the underlying decay by independent 32-point quadrature.
    z = np.linspace(0, 1, size + 1) ** 2
    x, w = np.polynomial.legendre.leggauss(32)
    windows = [z[:, None] ** (center + x[None, :] / 2) @ (w / 2) for center in (2, 3)]
    return np.array([np.zeros_like(z), np.ones_like(z), *windows])


def linear(values, components, *, mobile=False):
    """Intercept plus nonnegative component amplitudes. No hull formulas."""
    z = np.asarray(values, dtype=float)
    a = np.column_stack([np.ones(4), components])
    n = a.shape[1]
    # When reference and end are fixed, use the first two rows as
    # equalities. With movable anchors use all four as observation boxes.
    k = 0 if mobile else 2
    g = np.vstack([a[k:], -a[k:]])
    inequality = np.column_stack([g, -np.ones(len(g))])
    equality = None if mobile else np.column_stack([a[:2], np.zeros(2)])
    scores = []
    for sign in (1, -1):
        if not mobile and sign * (z[1] - z[0]) < 0:
            continue
        rhs = sign * np.r_[z[k:], -z[k:]]
        result = linprog(
            np.r_[np.zeros(n), 1],
            A_ub=inequality,
            b_ub=rhs,
            A_eq=equality,
            b_eq=None if mobile else sign * z[:2],
            bounds=[(None, None)] + [(0, None)] * n,
            method="highs",
        )
        if not result.success:
            raise RuntimeError("Mixture optimization failed")
        scores.append(result.fun)
    return min(scores)


def verify(x, size=512):
    poly = grid(size)
    solved = analytic.bounds(*x.T)
    single = x[:, 0, None, None] + (x[:, 1, None, None] - x[:, 0, None, None]) * poly[2:] - x[:, 2:, None]
    discrete = {
        "single": np.abs(single).max(axis=1).min(axis=1),
        "mixture": np.array([linear(row, poly) for row in x]),
        "movable": np.array([linear(row, poly, mobile=True) for row in x]),
    }
    # Both window derivatives are <= 3 over z in [0,1]. The maximum
    # grid gap is < 2/size. LP interpolation should be more accurate.
    for key, trial in discrete.items():
        gap = trial - solved[key]
        tolerance = 3 * np.abs(x[:, 1] - x[:, 0]) / size + 1e-6 if key == "single" else 0.001
        if np.any(gap < -1e-6) or np.any(gap > tolerance):
            raise AssertionError(f"Continuum and discrete {key} corrections disagree")
    return {k: float(np.max(np.abs(y - solved[k]))) for k, y in discrete.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    for name in ("lateral", "walk"):
        segments, _ = data.read(args.directory / (name + ".json"), name)
        x = np.stack([b.means[:4] for b in segments if len(b.means) >= 4])
        for j, signal in enumerate(data.SIGNALS):
            print(name, signal, len(x), verify(x[:, :, j]))


if __name__ == "__main__":
    main()
