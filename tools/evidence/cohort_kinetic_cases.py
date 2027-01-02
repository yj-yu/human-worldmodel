"""Post hoc probes of overconfident plasma forecasts.

Evaluate all sets of measured times, an independent simulation under
the working assumptions and an illustrative carryover perturbation.
Only aggregates are returned or written.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from math import comb
from pathlib import Path

import numpy as np

from . import cohort_kinetic_lock as lock
from . import cohort_kinetic_methods as methods
from . import cohort_kinetic_plan as p
from . import cohort_kinetic_score as original
from . import cohort_kinetic_source as source

FILE = p.FILE.with_name("cohort_kinetic_cases.json")
MASKS = range(32)
SEED = 104029
N = 2048


def weights(bank, early, idx):
    """Use a quadratic log likelihood for batches, independent of the app."""
    c = bank[:, idx]
    scale = 0.465**2 + (0.207 * c) ** 2
    a = early[:, idx]
    ll = (
        a @ (c / scale).T
        - 0.5 * (a * a) @ (1 / scale).T
        - 0.5 * np.sum(c * c / scale + np.log(scale), axis=1)[None, :]
    )
    u = np.exp(ll - ll.max(axis=1, keepdims=True))
    return u / u.sum(axis=1, keepdims=True)


def lookup(bank):
    return [np.argsort(col, kind="stable") for col in bank[:, 5:].T]


def batch(bank, early, indices, order):
    if not indices:
        return np.tile(
            np.quantile(bank[:, 5:], 0.5, axis=0, method="inverted_cdf"),
            (len(early), 1),
        )
    result = []
    for j in range(0, len(early), 32):
        part = weights(bank, early[j : j + 32], indices)
        values = []
        for i, idx in enumerate(order):
            totals = np.cumsum(part[:, idx], axis=1)
            seen = (totals < totals[:, [-1]] * 0.5).sum(axis=1)
            values.append(bank[idx[seen], 5 + i])
        result.append(np.stack(values, axis=1))
    return np.concatenate(result)


def explain(errors):
    """Average marginal change in MAE over every order of five observations."""
    return [
        sum(
            (errors[m | (1 << j)] - errors[m]) / (5 * comb(4, m.bit_count()))
            for m in MASKS
            if not m & (1 << j)
        )
        for j in range(5)
    ]


def subsets(bank, early, late, forecasts):
    order = lookup(bank)
    out = {}
    preds = {}
    for mask in MASKS:
        indices = [j for j in range(5) if mask & (1 << j)]
        y = batch(bank, early, indices, order)
        err = y - late
        preds[mask] = y
        out[mask] = {
            "hours": p.OBSERVED[indices].tolist(),
            "mae": float(abs(err).mean()),
            "bias": float(err.mean()),
        }
    for name, key in {**p.RULES, "prior": []}.items():
        mask = sum(1 << i for i in key)
        np.testing.assert_allclose(
            preds[mask], forecasts[name].median, rtol=0, atol=1e-8
        )
    shap = explain([out[k]["mae"] for k in MASKS])
    if abs(sum(shap) - (out[31]["mae"] - out[0]["mae"])) > 1e-10:
        raise ArithmeticError("Check additive decomposition")
    change = preds[31] - preds[30]
    ratio = early[:, 0] / early[:, 4]
    r = bank[:, 0] / bank[:, 4]
    return {
        "by_mask": {str(k): v for k, v in out.items()},
        "mean_marginal_mae": shap,
        "predose_ratio": {
            "latent_prior": np.quantile(r, [0.1, 0.5, 0.9]).tolist(),
            "observed_median": float(np.median(ratio)),
            "above_p50": int((ratio > np.median(r)).sum()),
            "above_p90": int((ratio > np.quantile(r, 0.9)).sum()),
        },
        "include_predose": {
            "mean_shift": float(change.mean()),
            "higher_n": int((change > 0).sum()),
            "higher_than_observed_n": int((preds[31] > late).sum()),
            "helped_people": int(
                (
                    abs(preds[31] - late).mean(axis=1)
                    < abs(preds[30] - late).mean(axis=1)
                ).sum()
            ),
        },
    }


def simulated(n=N, seed=SEED):
    """Common random numbers for both test cases. No real values."""
    z = p.numeric.normals(n, seed)
    persons = p.characteristics(n, seed + 1)
    data = []
    for i in range(0, n, 192):
        take = slice(i, i + 192)
        part = p.pk.cohort(**{k: v[take] for k, v in persons.items()})
        adults = p.apply(part, z[take])
        # Keep the current tablet and 41 previous tablets fixed. The
        # sensitivity shortens only the last gap by eight hours.
        current = p.pk.profile(
            adults, p.TIMES, convolution=p.numeric.general
        ).plasma_ng_ml
        previous = p.pk.profile(
            adults,
            np.r_[p.TIMES + 24, p.TIMES + 16],
            history=p.REGIMEN[1:],
            convolution=p.numeric.general,
        )
        data.append(
            current[:, None, :] + previous.plasma_ng_ml.reshape(len(current), 2, 9)
        )
    latent = np.vstack(data)
    noise = np.random.Generator(np.random.PCG64(seed + 2)).standard_normal((n, 1, 9))
    return latent + np.hypot(0.207 * latent, 0.465) * noise


def stress(bank, test):
    """Score noisy simulated draws, identical per-visit errors in both conditions."""
    order = lookup(bank)
    results = {}
    for j, k in enumerate(("matched", "short_gap")):
        early = test[:, j, :5]
        late = test[:, j, 5:]
        trough = early[:, 0] / early[:, 4]
        med = np.quantile(bank, 0.5, axis=0, method="inverted_cdf")
        pred = {
            "prior": np.broadcast_to(med[5:], late.shape),
            "all_five": batch(bank, early, [0, 1, 2, 3, 4], order),
            "omit_first": batch(bank, early, [1, 2, 3, 4], order),
            "scale": early[:, [4]] * med[5:] / med[4],
        }
        losses = {
            name: np.abs(value - late).mean(axis=1) for name, value in pred.items()
        }
        results[k] = {
            "mae": {name: float(np.mean(v)) for name, v in losses.items()},
            "predose_minus_omit": float(
                np.mean(losses["all_five"] - losses["omit_first"])
            ),
            "predose_helped": int((losses["all_five"] < losses["omit_first"]).sum()),
            "median_ratio": float(np.median(trough)),
        }
    return results


def diagnostics(directory, cache):
    forecasts, late = original.read(directory, cache)
    inputs = source.read(directory)
    bank = lock.prior(cache)
    if methods.score(forecasts, late)["n"] != 6:
        raise ValueError("Check held set")
    score = json.loads(original.FILE.read_bytes())
    if lock.rounded(methods.score(forecasts, late)) != score["primary"]:
        raise ValueError("Review scoring stage")
    return lock.rounded(
        {
            "status": "posthoc",
            "credit": p.CREDIT,
            "score_sha256": sha256(original.FILE.read_bytes()).hexdigest(),
            "observations": subsets(bank, inputs, late, forecasts),
            "n_synthetic": N,
            "seed": SEED,
            "synthetic": stress(bank, simulated()),
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--cache", type=Path)
    opts = cli.add_mutually_exclusive_group(required=True)
    opts.add_argument("--write", action="store_true")
    opts.add_argument("--check", action="store_true")
    args = cli.parse_args()
    out = diagnostics(args.directory, args.cache)
    if args.write:
        FILE.write_text(
            json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != out:
        raise ValueError("Check error analysis")
    print(out["observations"]["mean_marginal_mae"])
    print(out["synthetic"])
