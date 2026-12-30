"""Estimate two CGM updates using Bath only. No external path accepted."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_sensor_model as m
    from . import meal_sensor_score as score
else:
    import meal_sensor_model as m
    import meal_sensor_score as score


def without(changes, ref, person, conditions):
    """Exclude the person and every instance of each target condition."""
    n, c, t = changes.shape
    if (
        ref.shape != (c, t)
        or not 0 <= person < n
        or not conditions
        or not set(conditions) <= set(range(c))
    ):
        raise ValueError("Invalid holdout")
    keep = np.arange(n) != person
    foods = ~np.isin(np.arange(c), conditions)
    train = changes[keep][:, foods, :]
    return m.fit(
        train.reshape(-1, t), np.broadcast_to(ref[foods], train.shape).reshape(-1, t)
    )


def crossfit(changes, ref, cases):
    """Use one set of training examples for all arms in each comparison."""
    n = changes.shape[0]
    width = len(cases[0])
    if width not in (1, 2) or any(
        len(q) != width or len(set(q)) != width for q in cases
    ):
        raise ValueError("Unexpected comparison")
    points = {k: [] for k in m.METHODS}
    bands = {}
    observed = []
    identities = []

    def combine(x):
        return x[0] if width == 1 else x[0] - x[1]

    for p in range(n):
        for case in cases:
            fit = without(changes, ref, p, case)
            columns = list(case)
            estimates, half = m.apply(fit, changes[p, columns, :2], ref[columns])
            for key, x in score.targets(estimates).items():
                points[key].append(combine(x))
            if width == 1:
                for key, x in score.targets(half).items():
                    bands.setdefault(key, []).append(x[0])
            # Paired uncertainty needs a cross-arm covariance. No independent-arm band.
            observed.append(combine(changes[p, columns][:, m.COLS]))
            identities.append(p)
    return score.report(
        identities,
        np.array(observed),
        {k: np.array(v) for k, v in points.items()},
        {k: np.array(v) for k, v in bands.items()},
    )


def run(directory, download=False):
    _, sensor = m.source.read(directory, download)
    changes = sensor[:, :, 1:] - sensor[:, :, :1]
    ref = m.bath()
    np.testing.assert_allclose(
        ref[:, np.array(m.source.METER[1:]) // 15 - 1],
        m.reference.reference()[:, :, 1],
        atol=1e-10,
        rtol=0,
    )
    n, c, t = changes.shape
    metadata = {
        "plan": m.PLAN,
        "solver": m.SOLVER,
        "files": m.FILES,
        "source": m.source.WORKBOOK,
        "clock": m.CLOCK,
        "ridge": m.RIDGE,
        "z90": m.Z,
        "visits": n * c,
        "people": n,
    }
    for_release = m.fit(changes.reshape(-1, t), np.tile(ref, (n, 1)))
    summary = {
        **metadata,
        "target": m.TARGET,
        "seed": m.SEED,
        "meals": crossfit(changes, ref, [(i,) for i in range(c)]),
        "pairs": crossfit(changes, ref, m.reference.pair_indices()),
    }
    return {**metadata, "moments": for_release}, summary


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("bath", type=Path)
    p.add_argument("--check", action="store_true")
    p.add_argument("--download", action="store_true")
    args = p.parse_args()
    frozen, internal = run(args.bath, args.download)
    score.dump(m.FIT, frozen, args.check)
    score.dump(m.DEV, internal, args.check)
    for name in ("meals", "pairs"):
        print(name, score.rounded(internal[name]["contrasts"][m.MAIN + "_vs_decay"]))


if __name__ == "__main__":
    main()
