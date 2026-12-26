"""Evaluate the prespecified missing-input comparisons. Publish aggregates only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_partial import PartialResponse
from human_worldmodel.learning.blood_response import (
    MARKERS,
    PENALTY,
    Response,
    changes,
)

if __package__:
    from . import blood_response as prior
    from . import challenge_sites as bath
else:
    import blood_response as prior
    import challenge_sites as bath

PLAN = "a8499de4527e2dbcba36cb9746442c57de0d7ee6"
OUTPUT = Path(__file__).with_name("blood_missing_results.json")
SEED = 261227
REPEATS = 5_000


def predict(train, early):
    """Only training people provide outcomes. early is a matrix of log ratios."""
    x, y = changes(train)
    p = x.shape[1]
    full = Response.fit(train)
    typical = np.median(x, axis=0)
    refit, filled = [], []
    for mask in range(1 << p):
        fit = PartialResponse.fit(train, mask)
        observed = early[:, fit.inputs]
        refit.append(fit.predict_log(observed))
        previous = np.broadcast_to(typical, early.shape).copy()
        previous[:, fit.inputs] = observed
        filled.append(full.predict_log(previous)["context"])
    median = np.broadcast_to(np.median(y, axis=0), early.shape)
    return np.stack(refit, axis=1), np.stack(filled, axis=1), median


def held_out(panel):
    early, _ = changes(panel)
    folds = [
        predict(np.delete(panel, i, axis=0), early[i : i + 1])
        for i in range(len(early))
    ]
    return tuple(np.concatenate(x, axis=0) for x in zip(*folds, strict=True))


def losses(residuals):
    by_marker = np.abs(residuals).mean(axis=0)
    return np.concatenate(([by_marker.mean()], by_marker))


def contrast(error, control):
    difference = (np.abs(error) - np.abs(control)).mean(axis=1)
    return {
        "change": difference.mean(),
        "better": int(np.sum(difference < -1e-12)),
        "ties": int(np.sum(np.abs(difference) <= 1e-12)),
        "worse": int(np.sum(difference > 1e-12)),
    }


def report(target, predictions, *, include_masks=False):
    refit, filled, med = predictions
    n, p = target.shape
    # Four different fits per person. Score just the missing target
    # from each one. The four retained panels are never pooled as rows.
    keep = (1 << p) - 1 - (1 << np.arange(p))
    j = np.arange(p)
    residuals = {
        "others": target - refit[:, keep, j],
        "median": target - med,
        "mean": target - refit[:, 0],
        "filled": target - filled[:, keep, j],
        "complete": target - refit[:, -1],
    }
    result = {
        "n": n,
        "mae": {k: losses(e) for k, e in residuals.items()},
        "vs": {
            k: contrast(residuals["others"], e)
            for k, e in residuals.items()
            if k != "others"
        },
    }
    if include_masks:
        result["subsets"] = [
            {
                "mask": mask,
                "mae": losses(target - refit[:, mask]),
                "filled_mae": losses(target - filled[:, mask]),
                "errors": np.percentile(target - refit[:, mask], [10, 90], axis=0).T,
            }
            for mask in range(1 << p)
        ]
    return result


def weighted_medians(y, weights):
    """One exact median per draw and marker, including even sizes."""
    n = weights.sum(axis=1, keepdims=True)
    values = []
    for column in y.T:
        order = column.argsort()
        counts = weights[:, order].cumsum(axis=1)
        lo = np.sum(counts <= (n - 1) // 2, axis=1)
        hi = np.sum(counts <= n // 2, axis=1)
        values.append((column[order[lo]] + column[order[hi]]) * 0.5)
    return np.stack(values, axis=1)


def grouped_differences(panel, counts):
    """Refit each fold with integer weights. Never place copies across a split."""
    x, y = changes(panel)
    n, p = x.shape
    counts = np.asarray(counts)
    if (
        counts.ndim != 2
        or counts.shape[1] != n
        or not np.issubdtype(counts.dtype, np.integer)
        or np.any(counts < 0)
        or np.any(counts.sum(axis=1) != n)
        or np.any(np.count_nonzero(counts, axis=1) < 3)
    ):
        raise ValueError(
            "Need integer multiplicities for at least three distinct people"
        )
    difference = np.zeros(len(counts))
    for i in range(n):
        used = counts[:, i] > 0
        if not np.any(used):
            continue
        # Slice the scored person out before *any* calculation on the
        # resampled training panel, including the comparator and scaling.
        train = np.arange(n) != i
        count = counts[used][:, train]
        w = count / count.sum(axis=1, keepdims=True)
        center = w @ x[train]
        common = w @ y[train]
        centered = x[train] - center[:, None, :]
        scale = np.sqrt(np.sum(w[:, :, None] * centered**2, axis=1))
        inv = np.divide(1, scale, out=np.zeros_like(scale), where=scale > 1e-12)
        z = centered * inv[:, None, :]
        weighted = (w[:, :, None] * z).transpose(0, 2, 1)
        gram = weighted @ z + PENALTY * np.eye(p)
        rhs = weighted @ (y[train] - common[:, None, :])
        query = (x[i] - center) * inv
        predicted = common.copy()
        for j in range(p):
            keep = np.arange(p) != j
            beta = np.linalg.solve(gram[:, keep][:, :, keep], rhs[:, keep, j, None])[
                :, :, 0
            ]
            predicted[:, j] += (query[:, keep] * beta).sum(axis=1)
        med = weighted_medians(y[train], count)
        change = np.abs(y[i] - predicted) - np.abs(y[i] - med)
        difference[used] += change.mean(axis=1) * counts[used, i] / n
    return difference


def check_duplicates(panel, counts):
    """Cross-check integer weights with a literal materialized sample."""
    x, y = changes(panel)
    result = 0.0
    for i in np.flatnonzero(counts):
        duplicates = counts.copy()
        duplicates[i] = 0
        train = panel.repeat(duplicates, axis=0)
        scores = report(y[i : i + 1], predict(train, x[i : i + 1]))
        result += scores["vs"]["median"]["change"] * counts[i] / len(panel)
    return result


def sensitivity(panel, observed):
    rng = np.random.default_rng(SEED)
    n = len(panel)
    weights = rng.multinomial(n, np.full(n, 1 / n), size=REPEATS)
    invalid = np.count_nonzero(weights, axis=1) < 3
    while invalid.any():
        weights[invalid] = rng.multinomial(n, np.full(n, 1 / n), size=invalid.sum())
        invalid = np.count_nonzero(weights, axis=1) < 3
    base = grouped_differences(panel, np.ones((1, n), dtype=int))
    np.testing.assert_allclose(base, observed, rtol=0, atol=1e-12)
    refits = np.concatenate(
        [grouped_differences(panel, block) for block in np.array_split(weights, 10)]
    )
    np.testing.assert_allclose(
        refits[0], check_duplicates(panel, weights[0]), atol=1e-12, rtol=0
    )
    return {
        "seed": SEED,
        "refits": REPEATS,
        "percentiles": np.percentile(refits, [2.5, 50, 97.5]),
    }


def transfer(train, test):
    early, target = changes(test)
    return report(target, predict(train, early))


def run(folder, site):
    panel = prior.cohort(folder)[0]
    src = panel[:, :, :2]
    norway = prior.source.development(folder)[0][
        :, [prior.source.TIMES.index(k) for k in prior.TIMES]
    ]
    rest = bath.read(site)[:, bath.VISITS.index("Rest")]
    if (len(src), len(norway), len(rest)) != (93, 57, 10):
        raise ValueError("Expected the previous complete panels")
    scores = report(changes(panel)[1], held_out(panel), include_masks=True)
    old = json.loads(prior.OUTPUT.read_bytes())["primary"]
    original = [old["joint"], *[old["markers"][k] for k in MARKERS]]
    for key, method in (("mean", "common"), ("complete", "context")):
        np.testing.assert_allclose(
            scores["mae"][key],
            [row["mae"][method] for row in original],
            rtol=0,
            atol=1e-10,
        )
    scores["sensitivity"] = sensitivity(panel, scores["vs"]["median"]["change"])
    routes = {
        "sugar_to_isaksen": transfer(src, norway),
        "isaksen_to_sugar": transfer(norway, src),
    }
    for name, train in [("sugar", src), ("isaksen", norway)]:
        for i, label in enumerate(bath.SITES):
            target = rest[:, i][:, [bath.TIMES.index(t) for t in prior.TIMES]]
            routes[f"{name}_to_bath_{label.lower()}"] = transfer(train, target)
    return prior.rounded(
        {
            "plan": PLAN,
            "sources": {**prior.PANELS, "bath": bath.SOURCE},
            "markers": MARKERS,
            "times": prior.TIMES,
            "penalty": PENALTY,
            "order": ["joint", *MARKERS],
            "transfer_order": ["joint", *MARKERS[:2]],
            "primary": scores,
            "routes": routes,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("site", type=Path)
    choice = cli.add_mutually_exclusive_group()
    choice.add_argument("--write", action="store_true")
    choice.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = run(args.folder, args.site)
    if args.write:
        OUTPUT.write_text(
            json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
    if args.check and result != json.loads(OUTPUT.read_bytes()):
        raise SystemExit("Partial-panel scores differ")
    for name, row in [("primary", result["primary"]), *result["routes"].items()]:
        print(name, row["n"], row["vs"]["median"], row["mae"]["others"])
    print(result["primary"]["sensitivity"])


if __name__ == "__main__":
    main()
