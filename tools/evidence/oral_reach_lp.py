"""Verify the post-hoc bounds independently, with one LP state per minute.

Optional dependency: scipy.optimize. No trajectories are written.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import oral_reach as r
else:
    import oral_reach as r


def solve(maps, times, y=None, late=False, *, first_tolerance=None):
    if first_tolerance is not None and (y is None or not np.isfinite(first_tolerance) or first_tolerance < 0):
        raise ValueError("First measurement tolerance")
    # Leave internal clock points unconstrained by measurements. In the
    # center problem a common positive scale makes the sampled sum one.
    from scipy.optimize import linprog

    n = maps.shape[1]
    # Unknowns are marked signal at each minute, gain and max error.
    size = n + 2
    rows = []
    upper = []
    for t in range(n):
        for k, sign in enumerate((1, -1)):
            a, b = maps[k, t]
            row = np.zeros(size)
            row[t] = sign
            if t:
                row[t - 1] = -sign * a
            row[n] = -sign * b
            rows.append(row)
            upper.append(0.0)
    cost = np.zeros(size)
    eq = rhs = None
    if y is None:
        ix = np.array(times) - 1
        cost[ix] = np.asarray(times) * (-1 if late else 1)
        eq = np.zeros((1, size))
        eq[0, ix] = 1.0
        rhs = [1.0]
    else:
        cost[-1] = 1.0
        for t, obs in zip(times, y, strict=True):
            for sign in (-1, 1):
                row = np.zeros(size)
                row[t - 1] = sign
                # In a frontier check the first tolerance is a fixed
                # constraint, outside the later Chebyshev objective.
                fixed = first_tolerance is not None and t == times[0]
                if not fixed:
                    row[-1] = -1
                rows.append(row)
                upper.append(sign * obs + (first_tolerance if fixed else 0.0))
    result = linprog(
        cost,
        A_ub=rows,
        b_ub=upper,
        A_eq=eq,
        b_eq=rhs,
        bounds=(0, None),
        method="highs",
        options={"primal_feasibility_tolerance": 1e-10, "dual_feasibility_tolerance": 1e-10},
    )
    if not result.success:
        raise RuntimeError("Reachability LP failed")
    return abs(result.fun)


def check(directory):
    model = r.endpoints()
    times = r.m.TIMES
    y = r.m.observations(directory)
    differences = []
    for j, maps in enumerate(model):
        for late, (center, *_) in enumerate(r.switches(maps, times)):
            differences.append(abs(center - solve(maps, times, late=late)))
        transfer = r.blocks(maps, times)
        for z in [*y[:, j], y[:, j].mean(axis=0)]:
            error = r.best(z, transfer)["error"]
            differences.append(abs(error - solve(maps, times, z)))
    if len(differences) != 45 or not max(differences) < 1e-7:
        raise ValueError("Independent optimization disagrees")
    return max(differences)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    diff = check(parser.parse_args().directory)
    print(f"45 linear programs verified, maximum discrepancy {diff:.3g}")
