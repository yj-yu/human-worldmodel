"""Score IV memory during a later oral visit. Export aggregate moments only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import prior as p
else:
    import prior as p

HERE = Path(__file__).resolve().parent
SEED = 122123
BOOT = 5000
RIDGES = (0.05, 0.2, 1.0)
CUTS = (0, 1, 2, 3)


def comparison(observed, a, b):
    """a minus b in absolute error. Average times before people."""
    if a.shape != observed.shape or b.shape != a.shape or a.ndim != 3:
        raise ValueError("Visit shapes")
    errors = np.abs(a - observed) - np.abs(b - observed)
    change = errors.mean(axis=1)
    return {
        "n": len(change),
        "change": change.mean(axis=0).tolist(),
        "improving": (change < 0).sum(axis=0).tolist(),
        "tied": (change == 0).sum(axis=0).tolist(),
        "displacement": np.abs(a - b).mean((0, 1)).tolist(),
        "by_time": errors.mean(axis=0).tolist(),
    }


def error_report(target, values, half):
    err = values - target
    out = {
        "mae": np.abs(err).mean((0, 1)).tolist(),
        "bias": err.mean((0, 1)).tolist(),
        "per_draw": np.abs(err).mean(0).tolist(),
        "negative": (values < 0).sum((0, 1)).tolist(),
    }
    if half is not None:
        out.update(
            width80=(2 * half).mean(axis=0).tolist(),
            covered80=(np.abs(err[..., 0]) <= half).sum(0).tolist(),
        )
    return out


def weighted_primary(x, y, counts):
    """One primary paired change per bootstrap sample, with full refitting."""
    if counts.ndim != 2 or np.any(counts < 0) or not np.all(counts.sum(1) == len(x)):
        raise ValueError("Check bootstrap weights")

    def error(view):
        preds, _ = p.forward(x, view, 0, counts=counts)
        return np.abs(preds[..., 0] - y[..., 0]).mean(-1)

    return ((error("prior") - error("fasting")) * counts).sum(1) / len(x)


def bootstrap(x, y, *, draws=BOOT):
    n = len(x)
    rng = np.random.default_rng(SEED)
    indices = rng.integers(0, n, size=(draws, n))
    counts = np.zeros((draws, n), dtype=int)
    np.add.at(counts, (np.arange(draws)[:, None], indices), 1)
    changes = np.concatenate(
        [weighted_primary(x, y, counts[i : i + 32]) for i in range(0, draws, 32)]
    )
    if len(changes) != draws or not np.isfinite(changes).all():
        raise ValueError("Invalid resampled comparison")
    return {
        "seed": SEED,
        "replicates": draws,
        "refit95": np.quantile(changes, [0.025, 0.975]).tolist(),
    }


def report(visits, draws=BOOT):
    x = visits.features()
    n = len(x)
    if n < 30:
        raise ValueError("Feasibility only")
    results = {}
    for cut in CUTS:
        target = visits.oral[:, cut + 1 :]
        output = {key: p.forward(x, key, cut) for key in p.LEVELS}
        output["last"] = (
            np.broadcast_to(visits.oral[:, cut : cut + 1], target.shape),
            None,
        )
        table = {key: error_report(target, *value) for key, value in output.items()}
        contrast = {
            key: comparison(target, output["prior"][0], output[key][0])
            for key in output
            if key != "prior"
        }
        results[str(p.ORAL[cut])] = {"errors": table, "prior_minus": contrast}
    first = results["0"]
    target = visits.oral[:, 1:]
    primary = {
        "prior_mae": first["errors"]["prior"]["mae"][0],
        "pair_mae": first["errors"]["fasting"]["mae"][0],
        **{
            k: v[0]
            for k, v in first["prior_minus"]["fasting"].items()
            if k not in ("n", "by_time")
        },
        **bootstrap(x, target, draws=draws),
    }

    def sensitivity(estimate, filtration=None):
        levels = {
            k: p.forward(x, k, 0, ridge=estimate, filtration=filtration)[0]
            for k in ["prior", "fasting"]
        }
        return comparison(target, levels["prior"], levels["fasting"])

    v = visits.filtration
    if not np.isfinite(v).all():
        raise ValueError("Missing filtration for sensitivity analysis")
    full = p.forward(x, "prior", 0)[0]
    fasting = p.forward(x, "fasting", 0)[0]
    sub = {
        k: comparison(target[mask], full[mask], fasting[mask])
        for k, mask in [("below60", v < 60), ("atleast60", v >= 60)]
    }
    return {
        "protocol": p.PROTOCOL,
        "dataset": p.source.TEST,
        "workbook_sha256": p.source.HASH,
        "n": n,
        "primary": primary,
        "by_cut": results,
        "secondary": {
            "penalties": {str(r): sensitivity(r) for r in RIDGES},
            "include_filtration": sensitivity(p.LAMBDA, v),
            "pooled_strata": sub,
        },
    }


def training(visits):
    x = visits.features()
    mean, cov = p.moments(x, np.ones(len(visits)))
    # Medians at each clock time form an illustration, not a real visit.
    example = {
        k: np.median(v, axis=0).tolist()
        for k, v in [("iv", visits.iv), ("oral", visits.oral)]
    }
    return {
        "protocol": p.PROTOCOL,
        "dataset": p.source.TEST,
        "n": len(x),
        "fields": list(p.NAMES),
        "mean": mean.tolist(),
        "cov": cov.tolist(),
        "ridge": p.LAMBDA,
        "iv_min": list(p.IV),
        "oral_min": list(p.ORAL),
        "marginal_medians": example,
    }


def rounded(o):
    if isinstance(o, float):
        return round(o, 8)
    if isinstance(o, list):
        return [rounded(v) for v in o]
    if isinstance(o, dict):
        return {k: rounded(v) for k, v in o.items()}
    return o


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    visits = p.load(args.root)
    scores = rounded(report(visits))
    fitted = training(visits)
    for tag, value in [("results", scores), ("fit", fitted)]:
        path = HERE / f"prior_{tag}.json"
        if args.check:
            if rounded(value) != rounded(json.loads(path.read_text())):
                raise ValueError("Results changed for " + tag)
        else:
            path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n")
    print(scores["n"], scores["primary"])


if __name__ == "__main__":
    main()
