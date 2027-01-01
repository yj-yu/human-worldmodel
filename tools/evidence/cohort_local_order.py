"""Post hoc local calibration of paired log-concentration predictions.

Each target pair is entirely absent from the regression, error variance
and centering. See EXPOSURE_COHORT_LOCAL_ORDER_PLAN.md. Synthetic tests
exercise the code. Only aggregate diagnostics are saved for public data.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
from math import gamma, pi, sqrt
from pathlib import Path

import numpy as np

from . import cohort_levels as study
from . import cohort_order as original
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_LOCAL_ORDER_PLAN.md")
HASH = "b47e72c951df09582e23b219842f9fc25471b2e428a4e1af8aa690a9991dfff2"
MODELS = ("fixed", "latest", "shape", "both", "mechanistic")
REFERENCES = ("scale6", "update")


def verify():
    if sha256(PLAN.read_bytes()).hexdigest() != HASH:
        raise ValueError("Calibration plan changed")
    return {**original.verify(), "local": HASH}


def student(x, df):
    """Student t CDF for positive integer degrees via the cosine integral."""
    if not isinstance(df, int) or not 1 <= df <= 128:
        raise ValueError("Invalid degrees of freedom")
    a = np.arctan(np.asarray(x) / sqrt(df))
    s, c = np.sin(a), np.cos(a)
    power = df - 1
    integral = s if power % 2 else a
    for k in range(2 + power % 2, power + 1, 2):
        integral = ((k - 1) * integral + s * c ** (k - 1)) / k
    return np.clip(
        0.5 + gamma((df + 1) / 2) / (sqrt(pi) * gamma(df / 2)) * integral, 0, 1
    )


@lru_cache(maxsize=24)
def upper(df):
    lo, hi = 0.0, 5.0
    for _ in range(45):
        mid = (lo + hi) / 2
        if student(mid, df) < 0.9:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


@dataclass(frozen=True, repr=False)
class Pair:
    log_ratio: np.ndarray
    scale: np.ndarray
    df: int

    def probability(self):
        return student(self.log_ratio / self.scale, self.df)


def predict(x, offset, y, train, a, b):
    """Fit using training rows. The held difference is one new observation pair.

    Columns of y are horizons, fitted separately. x excludes the intercept.
    Neither the matrix nor the scale uses the two held outcomes.
    """
    train = np.asarray(train)
    n = len(y)
    if (
        a == b
        or min(a, b) < 0
        or max(a, b) >= n
        or train.shape != (n,)
        or train.dtype.kind != "b"
        or train[a]
        or train[b]
        or x.ndim != 2
        or len(x) != n
        or y.ndim != 2
        or offset.shape != y.shape
    ):
        raise ValueError("Hold out two distinct visits")
    features = x[train]
    mu = features.mean(axis=0)
    z = np.column_stack((np.ones(len(features)), features - mu))
    d = np.r_[0.0, x[a] - x[b]]
    target = y[train] - offset[train]
    df = len(features) - z.shape[1]
    if df <= 0 or np.linalg.matrix_rank(z) < z.shape[1]:
        raise ValueError("Rank deficient training sample")
    w = np.linalg.lstsq(z, target, rcond=None)[0]
    error = target - z @ w
    # Training-only residual standard error. Intercept uncertainty cancels
    # from the contrast. Two independent future errors remain.
    s2 = np.sum(error**2, axis=0) / df
    if not np.all(np.isfinite(s2) & (s2 > np.finfo(float).eps ** 2)):
        raise ValueError("Degenerate residuals")
    factor = 2 + d @ np.linalg.solve(z.T @ z, d)
    scale = np.sqrt(s2 * factor)
    return Pair(offset[a] - offset[b] + d @ w, scale, df)


def design(early, center):
    x = np.log(early)
    latest = x[:, 1, None]
    slope = x[:, 1, None] - x[:, 0, None]
    fixed = np.broadcast_to(latest, center.shape)
    flat = np.empty((len(early), 0))
    zero = np.zeros_like(center)
    return {
        "fixed": (flat, fixed),
        "latest": (latest, zero),
        "shape": (slope, fixed),
        "both": (np.hstack((latest, slope)), zero),
        "mechanistic": (flat, center),
    }


def block(early, obs, grid):
    point, prob = original.inputs(early, grid, study.model.VARIANCE)
    base = design(early, point["both"])
    y = np.log(obs)
    n = len(obs)

    def compare(available):
        rows = {k: [] for k in (*MODELS, *REFERENCES)}
        truth = []
        for a, b in zip(*np.triu_indices(n, 1), strict=True):
            if not available[a] or not available[b]:
                continue
            train = available.copy()
            train[[a, b]] = False
            delta = y[a] - y[b]
            if not np.all(delta != 0):
                raise ValueError("Unexpected tie in the frozen data")
            truth.append(delta)
            for k, (x, offset) in base.items():
                fit = predict(x, offset, y, train, a, b)
                rows[k].append(
                    (fit.probability(), fit.log_ratio, fit.scale * upper(fit.df))
                )
            for k, model in zip(REFERENCES, ("scale6", "both"), strict=True):
                rows[k].append(
                    (prob[model][a, b], point[model][a] - point[model][b], None)
                )
        return score(rows, np.stack(truth))

    full = compare(np.ones(n, dtype=bool))
    diffs = []
    for drop in range(n):
        smaller = compare(np.arange(n) != drop)
        diffs.append(smaller["fixed"]["brier"] - smaller["scale6"]["brier"])
    ranges = np.stack(diffs)
    b = ranges.mean(axis=1)
    return full, {
        "overall": [b.min(), b.max()],
        "by_hour": np.stack([ranges.min(axis=0), ranges.max(axis=0)]).T,
    }


def score(rows, actual):
    out = {}
    for k, values in rows.items():
        p, y, h = zip(*values, strict=True)
        prob = np.stack(p)
        e = np.abs(actual - np.stack(y))
        out[k] = {
            "brier": np.mean((prob - (actual > 0)) ** 2, axis=0),
            "concordance": np.mean(
                0.5 + 0.5 * np.sign(prob - 0.5) * np.sign(actual), axis=0
            ),
            "square": np.mean(e**2, axis=0),
        }
        if k in MODELS:
            width = np.stack(h)
            out[k].update(
                coverage=np.mean(e <= width, axis=0), log_width=2 * width.mean(axis=0)
            )
    return out


def report(aggregate):
    def summarize(ix):
        return {
            k: {
                ("log_rmse" if m == "square" else m): (
                    np.sqrt(np.mean(a[ix])) if m == "square" else np.mean(a[ix])
                )
                for m, a in row.items()
            }
            for k, row in aggregate.items()
        }

    return {
        "all": summarize(slice(None)),
        "hours": {str(t): summarize(i) for i, t in enumerate(study.TARGETS)},
    }


def gate(periods):
    return all(
        p["all"]["fixed"]["brier"] < p["all"][m]["brier"]
        for p in periods.values()
        for m in REFERENCES
    )


def evaluate(folder):
    hashes = verify()
    periods = {}
    grid = study.bank()
    all_raw = []
    for when in study.WORKBOOKS:
        x, y, _ = study.data(folder, when)
        raw, ranges = block(x, y, grid)
        periods[when] = {**report(raw), "delete_one": ranges}
        all_raw.append(raw)
    avg = {
        k: {m: np.mean([row[k][m] for row in all_raw], axis=0) for m in all_raw[0][k]}
        for k in all_raw[0]
    }
    return simplify(
        {
            "hashes": hashes,
            "periods": periods,
            "pooled": report(avg),
            "passes": gate(periods),
        },
        8,
    )


def read():
    d = json.loads(OUT.read_text())
    if d["hashes"] != verify() or d["passes"] != gate(d["periods"]):
        raise ValueError("Stale order fit")
    prior = original.read()["analysis"]["primary"]
    for block, ref in [
        (d["pooled"], prior["pooled"]),
        *((d["periods"][k], prior["periods"][k]) for k in d["periods"]),
    ]:
        for k, old in zip(REFERENCES, ("scale6", "both"), strict=True):
            for key in ("brier", "concordance", "log_rmse"):
                if (
                    abs(
                        block["all"][k][key]
                        - ref[old]["ratio_log_rmse" if key == "log_rmse" else key]
                    )
                    > 2e-8
                ):
                    raise ValueError("Mismatched reference results")
    return d


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and not args.folder:
        parser.error("--write requires --folder")
    record = evaluate(args.folder) if args.folder else read()
    if args.write:
        OUT.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
    if read() != record:
        raise ValueError("Results differ")
    print("passes", record["passes"])
    for name, row in record["pooled"]["all"].items():
        print(name, *(round(x, 5) for x in row.values()))


if __name__ == "__main__":
    main()
