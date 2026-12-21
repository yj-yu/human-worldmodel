"""Learn the weight on past responses using nested participant exclusion.

Indices [i, j] mean person j is forecast after excluding i and j. The
diagonal holds the outer predictions. Off-diagonal entries alone may
be used for learning i's interpolation. Released results are group-level.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import prior as p
    from . import prior_score as scores
else:
    import prior as p
    import prior_score as scores

HERE = Path(__file__).resolve().parent
PROTOCOL = "3ad7de89eb2c367082e98eea400b95b291b38988"
SEED = 122125
REFITS = 2000


@dataclass(frozen=True)
class Grid:
    truth: np.ndarray
    base: np.ndarray
    full: np.ndarray
    donor: np.ndarray | None
    distance: np.ndarray | None


def leave_two(features, counts, *, donors=False):
    """One moment fit per unordered pair, with both forecast directions."""
    n = len(features)
    if (
        features.shape != (n, 16)
        or counts.shape != (n,)
        or np.any(counts <= 0)
        or n < 5
    ):
        raise ValueError("Need distinct active subjects")
    z = features[:, [*range(10), 10, 12, 14]]
    left, right = np.triu_indices(n)
    weights = np.broadcast_to(counts, (len(left), n)).copy()
    index = np.arange(len(left))
    weights[index, left] = 0
    weights[index, right] = 0
    mu, cov = p.moments(z, weights)
    regular = p.regularize(cov)
    base = np.empty((n, n, 2, 3))
    full = np.empty_like(base)
    swaps = np.empty_like(base) if donors else None
    distance = None
    if donors:
        distance = np.empty((n, n))
        variances = cov.diagonal(axis1=1, axis2=2)[:, :4]
        squared = (z[left, :4] - z[right, :4]) ** 2
        distance[left, right] = distance[right, left] = (squared / variances).sum(1)
        np.fill_diagonal(distance, np.inf)
    for issue, extra in enumerate([[], [8, 9]]):
        for output, width in ((base, 4), (full, 8)):
            ix = np.array([*range(width), *extra])
            beta = np.linalg.solve(regular[:, ix[:, None], ix], cov[:, ix, 10:])
            for other, who in ((left, right), (right, left)):
                inputs = z[who[:, None], ix] - mu[:, ix]
                mu_y = mu[:, 10:] + z[who, :1]
                pred = mu_y + (inputs[..., None] * beta).sum(1)
                output[other, who, issue] = pred
                if swaps is not None and width == 8:
                    delta = z[other, 4:8] - z[who, 4:8]
                    swaps[other, who, issue] = pred + (
                        delta[..., None] * beta[:, 4:8]
                    ).sum(1)
    return Grid(z[:, 10:] + z[:, :1], base, full, swaps, distance)


def mix_weight(residual, change, weight, *, squared=False):
    """Bounded least absolute deviations (or squared error) on last axis."""
    if residual.shape != change.shape or not np.isfinite(residual + change).all():
        raise ValueError("Invalid forecasts")
    if (weight < 0).any() or not np.isfinite(weight).all():
        raise ValueError("Negative or missing weight")
    if squared:
        numerator = (residual * change * weight).sum(-1)
        denom = (change**2 * weight).sum(-1)
        value = np.divide(
            numerator, denom, out=np.zeros_like(numerator, dtype=float), where=denom > 0
        )
    else:
        slopes = np.abs(change) * weight
        ratio = np.divide(
            residual, change, out=np.zeros_like(change, dtype=float), where=slopes > 0
        )
        order = np.argsort(ratio, axis=-1, stable=True)
        total = np.cumsum(np.take_along_axis(slopes, order, axis=-1), axis=-1)
        k = np.argmax(2 * total >= total[..., -1:], axis=-1, keepdims=True)
        indices = np.take_along_axis(order, k, axis=-1)
        value = np.take_along_axis(ratio, indices, axis=-1)[..., 0]
    return np.clip(value, 0, 1)


def learn(truth, base, full, weights):
    """Optimize within each outer fold. The last three axes are j, issue and draw."""
    if base.shape != full.shape or base.shape[-2:] != (2, 3):
        raise ValueError("Two issue times and three targets")
    inputs = (
        truth[..., None, :] - base,
        full - base,
        np.broadcast_to(weights[..., None, None], base.shape),
    )

    def common(x):
        return x.reshape(*x.shape[:-3], -1)

    def separate(x):
        return x.swapaxes(-2, -3).reshape(*x.shape[:-3], 2, -1)

    pooled = mix_weight(*(common(v) for v in inputs))
    return {
        "separate": mix_weight(*(separate(v) for v in inputs)),
        "common": np.stack((pooled, pooled), axis=-1),
        "squared": mix_weight(*(separate(v) for v in inputs), squared=True),
    }


def outer(table, counts):
    """An independent blend for each i. Never optimize on diagonal errors."""
    idx = np.arange(len(counts))
    inner = counts[None, :] * (1 - np.eye(len(counts)))
    weights = learn(table.truth, table.base, table.full, inner)
    base = table.base[idx, idx]
    full = table.full[idx, idx]
    return base, full, weights


def error(table, values):
    return np.abs(values - table.truth[:, None, :]).mean(-1)


def resample(z, counts):
    if counts.shape != (len(z),) or (counts < 0).any() or counts.sum() != len(z):
        raise ValueError("Resample size")
    active = counts > 0
    w = counts[active]
    table = leave_two(z[active], w)
    b, a, weights = outer(table, w)

    def loss(rule):
        pred = b + weights[rule][..., None] * (a - b)
        return error(table, pred).mean(-1)

    return float(np.average(loss("separate") - loss("common"), weights=w))


def bootstrap(z, draws=REFITS):
    n = len(z)
    rng = np.random.default_rng(SEED)
    differences = [
        resample(z, np.bincount(row, minlength=n))
        for row in rng.integers(0, n, (draws, n))
    ]
    if not np.isfinite(differences).all():
        raise ValueError("Nonfinite nested contrast")
    return np.percentile(differences, [2.5, 97.5]).tolist()


def substitutions(table):
    """Columns are recipients, rows are donors."""
    if table.distance is None or table.donor is None:
        raise ValueError("No donor predictions")
    n = len(table.truth)

    def summarize(use):
        def means(values):
            return (values * use[:, :, None]).sum(0) / use.sum(axis=0)[:, None]

        own = means(error(table, table.full))
        donor = means(error(table, table.donor))
        baseline = means(error(table, table.base))
        shift = means(np.abs(table.full - table.donor).mean(-1))
        return {
            "ordered_pairs": int(use.sum()),
            "own_mae": own.mean(0).tolist(),
            "donor_mae": donor.mean(0).tolist(),
            "base_mae": baseline.mean(0).tolist(),
            "own_minus_donor": (own - donor).mean(0).tolist(),
            "better_own": (own < donor).sum(0).tolist(),
            "tied": (own == donor).sum(0).tolist(),
            "displacement": shift.mean(0).tolist(),
        }

    order = np.argsort(table.distance, axis=0, stable=True)
    nearest = np.zeros((n, n), dtype=bool)
    nearest[order[:5], np.arange(n)] = True
    if nearest.diagonal().any() or not (nearest.sum(0) == 5).all():
        raise ValueError("Check donor selection")
    return {"all": summarize(~np.eye(n, dtype=bool)), "nearest5": summarize(nearest)}


def report(z, *, draws=REFITS):
    n = len(z)
    if n < 30:
        raise ValueError("Feasibility only")
    table = leave_two(z, np.ones(n), donors=True)
    b, a, fitted = outer(table, np.ones(n))
    strategies = {}
    errors = {}
    fixed = {"never": [0, 0], "always": [1, 1], "half": [0.5, 0.5], "drop": [1, 0]}
    for tag, w in (fitted | fixed).items():
        w = np.broadcast_to(w, (n, 2))
        pred = b + w[..., None] * (a - b)
        absolute = error(table, pred)
        errors[tag] = absolute
        strategies[tag] = {
            "mae": float(absolute.mean()),
            "per_origin": absolute.mean(0).tolist(),
            "per_target": np.abs(pred - table.truth[:, None, :]).mean(0).tolist(),
            "displacement": np.abs(pred - b).mean((0, 2)).tolist(),
            "quantiles": np.quantile(w, [0, 0.1, 0.5, 0.9, 1], axis=0).tolist(),
            "zero": (w == 0).sum(0).tolist(),
            "one": (w == 1).sum(0).tolist(),
        }
    diff = errors["separate"] - errors["common"]
    person = diff.mean(1)
    return {
        "protocol": PROTOCOL,
        "model": p.PROTOCOL,
        "dataset": p.source.TEST,
        "n": n,
        "origins": [0, 30],
        "targets": [60, 90, 120],
        "comparison": {
            "change": float(person.mean()),
            "per_origin": diff.mean(0).tolist(),
            "improved": int((person < 0).sum()),
            "tied": int((person == 0).sum()),
            "seed": SEED,
            "replicates": draws,
            "refit95": bootstrap(z, draws),
        },
        "strategies": strategies,
        "reference_weights": {
            k: v.tolist() for k, v in learn(table.truth, b, a, np.ones(n)).items()
        },
        "donor": substitutions(table),
    }


def validate(scores, second):
    if scores["n"] != second["n"] or scores["model"] != second["base"]:
        raise ValueError("Study mismatch")
    for view, key in [("never", "fasting"), ("always", "prior")]:
        for k, when in enumerate(["none", "both"]):
            np.testing.assert_allclose(
                scores["strategies"][view]["per_origin"][k],
                second["views"][when][key]["mean"],
                atol=1e-7,
                rtol=0,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    z = p.load(args.folder).features()
    obj = scores.rounded(report(z))
    validate(obj, json.loads((HERE / "prior_update_results.json").read_bytes()))
    path = HERE / "prior_blend_results.json"
    if args.check:
        if obj != json.loads(path.read_bytes()):
            raise ValueError("Nested experiment changed")
    else:
        path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")
    print(obj["comparison"], obj["reference_weights"])


if __name__ == "__main__":
    main()
