"""Secondary analysis of one-example displays constrained to match case frequencies.

Results concern the policies, conditional on the existing models and candidate
banks. The tolerances are per bank. No outcome is used to choose a case.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_fit as fit

import cohort_stroke_completion as cc
import frontier
import ist_pairs as ist
import pairs
import score
import stroke_completion as comp
import support

FILE = Path(__file__).parent / "report" / "fidelity.json"
TOLERANCES = np.linspace(0, 1, 41)


def measures(bank, y, labels):
    out = {}
    mean = bank.mean(axis=1, keepdims=True)
    loss = np.square(bank - mean)
    target = np.square(bank - y[:, None])
    stats = pairs.exact(bank)
    u = stats["uniform"]
    w1 = stats["nearest_weight"]
    for label, g in labels.items():
        g = g.reshape(bank.shape)
        bounds = frontier.minimum(bank, g, TOLERANCES)
        w0 = frontier.weights(bank, g)
        cu = np.sum(u * loss, axis=1)
        c0 = np.sum(w0 * loss, axis=1)
        c1 = np.sum(w1 * loss, axis=1)
        if not (
            np.max(abs(c0 - bounds[:, 0])) < 1e-13
            and np.max(abs(c1 - bounds[:, -1])) < 1e-13
            and np.min(cu - c0) > -1e-13
            and np.max(np.diff(bounds, axis=1)) < 1e-13
        ):
            raise ArithmeticError("Invalid constrained solution")
        # Sum within each (bank, category) before taking absolute values.
        _, ix = np.unique(g.ravel(), return_inverse=True)
        cell = ix + np.repeat(np.arange(len(bank)) * (ix.max() + 1), bank.shape[1])
        code, row, inverse = np.unique(cell, return_index=True, return_inverse=True)

        def tv(w, inverse=inverse, row=row):
            change = np.bincount(inverse, weights=(w - u).ravel())
            return np.bincount(row // bank.shape[1], weights=abs(change)) / 2

        if np.max(tv(w0)) > 1e-12 or not len(code):
            raise ArithmeticError("Category frequencies changed")
        out[label] = {
            "discrepancy": bounds,
            "nearest_tv": tv(w1),
            "brier_at_zero": (w0 * target).sum(axis=1),
            "closest": c1,
            "uniform": cu,
            "mirror": stats["mirror_var"],
            "vs_mirror_at_zero": c0 - stats["mirror_var"],
        }
    return out


def summarize(batches, site=None):
    result = {}

    def bootstrap(x):
        return score.boot(x) if site is None else cc.intervals(x, site)

    for label in batches[0]:
        rows = {
            name: np.concatenate([q[label][name] for q in batches])
            for name in batches[0][label]
        }
        values = rows.pop("discrepancy")
        rows["constrained"] = values[:, 0]
        result[label] = {
            "estimates": bootstrap(rows),
            "mean_minimum_mse": values.mean(axis=0),
        }
    return result


def stroke_bounds(study, seed=cc.SEED):
    x, a, site, y, _, par = ist.prepared(study)
    rng = np.random.default_rng(seed)
    b = cc.DRAWS
    parts = []
    for i in range(0, len(x), cc.BATCH):
        sl = slice(i, i + cc.BATCH)
        n = len(x[sl])
        u = rng.random((n * b, len(comp.ORDER)))
        observed = comp.prefix(x[sl], "age_sex")
        profiles = comp.complete(par["enrollment"], np.repeat(observed, b, axis=0), u)
        state = stroke.forward(
            par["outcomes"], profiles, *np.repeat(a[sl], b, axis=0).T
        )
        p = state[:, :3].sum(axis=1).reshape(n, b)
        f = ist.flags(profiles)

        def pack(flags):
            return sum(v.astype(np.int64) << k for k, v in enumerate(flags))

        tags = {
            "impaired": f["impaired"],
            "arm_leg": f["arm+leg"],
            "both": pack([f["impaired"], f["arm+leg"]]),
            "joints": pack(v for k, v in f.items() if "+" in k),
            "findings": pack(v for k, v in f.items() if "+" not in k),
        }
        parts.append(measures(p, y[sl], tags))
    return summarize(parts, site)


def support_bounds(path):
    _, x, _, rows, y = support.recover(path)
    forecasts, mask, index = rows["age_sex"]
    assert mask.all() and np.isfinite(y).all()
    _, g = np.unique(x["dzgroup"][index].ravel(), return_inverse=True)
    assert g.max() == 7
    result = {}
    for key, p in forecasts.items():
        result[key] = summarize([measures(p, y, {"diagnosis": g})])["diagnosis"]
    return result


def compute(study, path):
    return fit.simplify(
        {
            "tolerance": TOLERANCES,
            "stroke": stroke_bounds(study),
            "stroke_secondary": stroke_bounds(study, 4753802),
            "support": support_bounds(path),
        },
        12,
    )


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    support.freeze(FILE, compute(args.study, args.csv))
