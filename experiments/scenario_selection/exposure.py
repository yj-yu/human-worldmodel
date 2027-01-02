# SPDX-License-Identifier: MIT
"""Compare appearance with weighted influence on the same frozen banks.

This is a secondary analysis. It uses no observed outcome in the pairing or
the distance summaries. IST eligibility is the original evaluable subset.
The SUPPORT2 reconstruction leaves the test outcomes masked throughout.
"""

import argparse
from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_fit as fit

import cohort_stroke_completion as cc
import ist_pairs as ist
import pairs
import score
import stroke_completion as comp
import support
import weighted

GRID = np.arange(101) / 100.0
FILE = Path(__file__).parent / "report" / "exposure.json"


def distances(p):
    """Average over all possible displayed pairs analytically."""
    stats = pairs.exact(p)
    uniform = stats["uniform"]
    independent = stats["appearance_weight"]
    visible = []
    ignored = []
    checks = []
    for bank in p:
        plan = weighted.selected_plan(bank)
        left = bank[plan.left]
        right = bank[plan.right]
        error = plan.weight * left + (1 - plan.weight) * right - plan.mean
        checks.append(
            max(
                abs(plan.probability.sum() - 1),
                np.abs(error).max(),
                np.abs(plan.exposures() - 1 / len(bank)).max(),
            )
        )
        visible.append(plan.exposures(count_slots=True))
        ignored.append(plan.probability @ (((left + right) / 2 - plan.mean) ** 2))
    d = np.abs(p - stats["mean"][:, None])
    coupled = np.stack(visible)
    errors = {
        "sorted": np.array(ignored),
        "anchor": stats["ignored_var"] + (stats["ignored"] - stats["mean"]) ** 2,
    }
    rules = {"pool": uniform, "sorted": coupled, "anchor": independent}
    rows = {"reverse_mse": stats["mirror_var"]}
    tail = {}
    for rule, w in rules.items():
        rows[rule + "_distance"] = (d * w).sum(axis=1)
        rows[rule + "_at20"] = ((d >= 0.2) * w).sum(axis=1)
        if rule in errors:
            delta = w - uniform
            rows[rule + "_excess"] = rows[rule + "_distance"] - rows["pool_distance"]
            rows[rule + "_change20"] = rows[rule + "_at20"] - rows["pool_at20"]
            rows[rule + "_mse"] = errors[rule]
            residual = np.abs((delta * d**2).sum(axis=1) - 2 * errors[rule]).max()
            checks.append(residual)
        # The bin for each distance is the largest grid threshold it reaches.
        indices = np.searchsorted(GRID, d, side="right") - 1
        hist = np.zeros((len(d), len(GRID)))
        np.add.at(hist, (np.arange(len(d))[:, None], indices), w)
        tail[rule] = np.cumsum(hist[:, ::-1], axis=1)[:, ::-1]
    for high, low in (("anchor", "sorted"), ("sorted", "pool")):
        for values in (tail, {k: rows[k + "_distance"] for k in rules}):
            if np.min(values[high] - values[low]) < -2e-12:
                raise ArithmeticError("Tail ordering failed")
    if max(checks) > 2e-12:
        raise ArithmeticError("Broken numerical or distributional identity")
    rows["excess_saved"] = rows["anchor_excess"] - rows["sorted_excess"]
    return rows, tail, rules


def summarize(p, site=None, *, flags=None, diagnoses=None):
    rows, tail, rules = distances(p)
    # The envelope concerns risk distance. Clinical fields are separate
    # diagnostics. Matching distances need not minimize a particular bias.
    audit = {}
    if flags is not None:
        for key, flag in flags.items():
            prevalence = {s: (flag * w).sum(axis=1) for s, w in rules.items()}
            audit[key] = {s: rate.mean() for s, rate in prevalence.items()}
            if key in ("impaired", "arm+leg"):
                for name in ("sorted", "anchor"):
                    rows[name + "_shift_" + key] = prevalence[name] - prevalence["pool"]
                rows["difference_" + key] = prevalence["sorted"] - prevalence["anchor"]
    if diagnoses is not None:
        unique = np.unique(diagnoses)
        if len(unique) != 8:
            raise ValueError("Expected eight groups")
        rates = {
            label: np.array([((diagnoses == g) * w).sum(axis=1).mean() for g in unique])
            for label, w in rules.items()
        }
        audit["diagnosis_tv"] = {
            s: np.abs(values - rates["pool"]).sum() * 0.5 for s, values in rates.items()
        }

    intervals = score.boot(rows) if site is None else cc.intervals(rows, site)
    return {
        "banks": len(p),
        "size": p.shape[1],
        "estimates": intervals,
        "case_counts": audit,
        "tail": {k: v.mean(axis=0) for k, v in tail.items()},
    }


def stroke_inputs(directory, seed):
    """Rebuild sealed banks. Keep the recorded indicators separate for scoring."""
    x, arms, sites, _, _, params = ist.prepared(directory)
    gen = np.random.default_rng(seed)
    b = cc.DRAWS
    blocks = []
    flags = {k: [] for k in ist.flags(x)}
    for start in range(0, len(x), cc.BATCH):
        sl = slice(start, start + cc.BATCH)
        n = len(x[sl])
        u = gen.random((n * b, len(comp.ORDER)))
        seen = np.repeat(comp.prefix(x[sl], "age_sex"), b, axis=0)
        profiles = comp.complete(params["enrollment"], seen, u)
        states = stroke.forward(
            params["outcomes"], profiles, *np.repeat(arms[sl], b, axis=0).T
        )
        blocks.append(states[:, :3].sum(axis=1).reshape(n, b))
        for key, v in ist.flags(profiles).items():
            flags[key].append(v.reshape(n, b))
    values = {key: np.concatenate(block) for key, block in flags.items()}
    return np.concatenate(blocks), sites, values, ist.flags(x)


def strokes(directory, seed):
    predictions, sites, values, _ = stroke_inputs(directory, seed)
    return summarize(predictions, sites, flags=values)


def compute(directory, path):
    lock, x, _, banks = support.prepare(path)
    if support.pretty(lock) != support.FILE.read_text():
        raise ValueError("Mismatch with sealed forecasts")
    predicted, mask, idx = banks["age_sex"]
    if not mask.all():
        raise ValueError("Unexpected short donor bank")
    result = {
        "thresholds": GRID,
        "stroke": strokes(directory, cc.SEED),
        "stroke_secondary": strokes(directory, 4753802),
        "support": {
            key: summarize(p, diagnoses=x["dzgroup"][idx])
            for key, p in predicted.items()
        },
    }
    return fit.simplify(result, 12)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    support.freeze(FILE, compute(args.study, args.csv))
