"""Separate PET error sources and cross-validate partial pooling by person.

Run with the published supplement outside this tree. Follow-up blood is
observed only for the given_blood task and never receives a score there.
No predictions for individual participants are serialized.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_pet as pet

PLAN = "7c8736e6"
OUT = Path(__file__).with_suffix(".json")
TASKS = {
    "baseline": ("second_mean", "paired_change"),
    "given_blood": ("pool_partition", "change_partition"),
}
METHODS = ("mean", "paired", "half", "shared", "site")
TISSUES = pet.REGIONS[1:]


def sources(pairs):
    """Audit e=b+k *before* any absolute value, square or aggregation."""
    values = pet.crossfit(pairs)
    y = pairs[:, 1, :]
    pred = values[pet.BUDGET]
    update = values[pet.REPLACE]
    b = np.log(pred[:, 0] / y[:, 0])
    k = np.log((pred / pred[:, [0]]) / (y / y[:, [0]]))
    e = np.log(pred / y)
    observed = np.isfinite(pairs).all(axis=1)
    np.testing.assert_allclose(
        (b[:, None] + k)[observed], e[observed], atol=1e-12, rtol=0
    )
    np.testing.assert_allclose(
        (pred / pred[:, [0]] * y[:, [0]])[observed],
        update[observed],
        atol=1e-10,
        rtol=1e-12,
    )
    result = {}
    for j, r in enumerate(TISSUES, 1):
        mask = observed[:, j]
        blood, ratio, both = b[mask], k[mask, j], e[mask, j]
        change = np.abs(ratio) - np.abs(both)
        row = {
            "n": len(change),
            "blood_sq": float(np.mean(blood**2)),
            "partition_sq": float(np.mean(ratio**2)),
            "cross": float(2 * np.mean(blood * ratio)),
            "error_sq": float(np.mean(both**2)),
            "opposed": int(np.count_nonzero(blood * ratio < 0)),
            "better": int(np.count_nonzero(change < -1e-12)),
            "worse": int(np.count_nonzero(change > 1e-12)),
            "tie": int(np.count_nonzero(abs(change) <= 1e-12)),
        }
        if (
            abs(row["blood_sq"] + row["partition_sq"] + row["cross"] - row["error_sq"])
            > 1e-12
        ):
            raise ArithmeticError("Log budget")
        result[r] = row
    return result


def logs(pairs, given):
    """Use complete training pairs for *both* means within each region."""
    a = np.log(pairs)
    if given:
        a = a[:, :, 1:] - a[:, :, [0]]
    return np.where(np.isfinite(a).all(axis=1)[:, None, :], a, np.nan)


def deviations(train, *, shortcut=False):
    """Inner leave-one-out contrasts, or their independent centered form."""
    count = np.isfinite(train[:, 0]).sum(axis=0)
    if np.any(count < 2):
        raise ValueError("Too few complete inner pairs")
    if shortcut:
        return (train - np.nanmean(train, axis=0)) * (count / (count - 1))
    return np.stack(
        [
            p - np.nanmean(np.delete(train, i, axis=0), axis=0)
            for i, p in enumerate(train)
        ]
    )


def weights(train, given, *, shortcut=False):
    a = deviations(train, shortcut=shortcut)
    xx = np.nanmean(a[:, 0] ** 2, axis=0)
    xy = np.nanmean(a[:, 0] * a[:, 1], axis=0)

    # Drop roundoff-level variation in a constant predictor.
    def fit(x, y):
        return np.clip(np.divide(y, x, out=np.zeros_like(x), where=x > 1e-24), 0, 1)

    site = fit(xx, xy)
    shared = site.copy()
    start = 0 if given else 1
    shared[start:] = fit(xx[start:].mean(), xy[start:].mean())
    return {
        "mean": np.zeros_like(xx),
        "paired": np.ones_like(xx),
        "half": np.full_like(xx, 0.5),
        "shared": shared,
        "site": site,
    }


def fit(train, given, *, shortcut=False):
    z = logs(train, given)
    return np.nanmean(z, axis=0), weights(z, given, shortcut=shortcut)


def estimate(fitted, baseline, blood=None):
    center, w = fitted
    if blood is None:
        x = np.log(baseline)
        scale = 1.0
    else:
        if not (blood > 0 and np.isfinite(blood)):
            raise ValueError("Follow-up blood must be positive")
        x = np.log(baseline[1:] / baseline[0])
        scale = blood
    return {
        method: np.exp(center[1] + weight * (x - center[0])) * scale
        for method, weight in w.items()
    }


def crossfit(pairs, given, *, shortcut=False):
    pet.check(pairs)
    estimates = {m: [] for m in METHODS}
    weights = {m: [] for m in METHODS}
    for j, (base, post) in enumerate(pairs):
        fitted = fit(np.delete(pairs, j, axis=0), given, shortcut=shortcut)
        pred = estimate(fitted, base, post[0] if given else None)
        for m, row in pred.items():
            estimates[m].append(row)
            weights[m].append(fitted[1][m])
    return {k: np.stack(v) for k, v in estimates.items()}, {
        k: np.stack(v) for k, v in weights.items()
    }


def score(pairs, given):
    start = 1 if given else 0
    preds, w = crossfit(pairs, given)
    alt, check = crossfit(pairs, given, shortcut=True)
    data = {}
    for m in METHODS:
        np.testing.assert_allclose(preds[m], alt[m], rtol=1e-11)
        np.testing.assert_allclose(w[m], check[m], atol=1e-12)
        regions = {}
        for j, r in enumerate(pet.REGIONS[start:]):
            valid = np.isfinite(pairs[:, :, j + start]).all(axis=1)
            before, post = pairs[valid, :, j + start].T
            hat = preds[m][valid, j]
            full = pet.metrics(before, post, hat)
            item = {k: full[k] for k in ("n", "factor", "log_bias", "mae", "correct")}
            item["error_sq"] = float(np.mean(np.log(hat / post) ** 2))
            if m in ("shared", "site"):
                ww = w[m][valid, j]
                item["weight"] = {
                    "min": float(ww.min()),
                    "mean": float(ww.mean()),
                    "max": float(ww.max()),
                }
            regions[r] = item
        regions["tissues"] = {
            k: float(
                (pet.gmean if k == "factor" else np.mean)(
                    [regions[r][k] for r in TISSUES]
                )
            )
            for k in ("factor", "mae", "log_bias", "error_sq")
        }
        regions["tissues"]["correct"] = sum(regions[r]["correct"] for r in TISSUES)
        regions["tissues"]["n"] = sum(regions[r]["n"] for r in TISSUES)
        data[m] = regions
    return data


def contrast(results, key, reference):
    def get(score):
        return score[key]["tissues"]["factor"] - score[reference]["tissues"]["factor"]

    values = [float(get(q)) for q in results]
    full = results[0]
    return {
        "delta": values[0],
        "delete_min": min(values[1:]),
        "delete_max": max(values[1:]),
        "wins": sum(v < 0 for v in values[1:]),
        "worse": [
            r
            for r in TISSUES
            if full[key][r]["factor"] > full[reference][r]["factor"] + 1e-12
        ],
    }


def report(pairs, archive):
    pet.check(pairs)
    rv = {
        "plan": PLAN,
        "doi": pet.DOI,
        "sha256": archive["archive"],
        "error_sources": sources(pairs),
    }
    for task, controls in TASKS.items():
        given = task == "given_blood"
        full = score(pairs, given)
        for m, previous in zip(("mean", "paired"), controls, strict=True):
            for r, item in full[m].items():
                for k in ("n", "factor", "mae", "log_bias", "correct"):
                    if abs(item[k] - archive["scores"][previous][r][k]) > 1e-8:
                        raise ArithmeticError((task, r, m, k))
        repeats = [full] + [
            score(np.delete(pairs, i, axis=0), given) for i in range(len(pairs))
        ]
        comparisons = {
            b: contrast(repeats, "shared", b) for b in ("mean", "paired", "half")
        }
        rv[task] = {
            "scores": full,
            "vs": comparisons,
            "pass": all(
                c["delta"] < 0 and c["delete_max"] < 0 for c in comparisons.values()
            ),
        }
    return rv


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("supplement", type=Path)
    p.add_argument("--check", action="store_true")
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    pairs, extraction = pet.read_supplement(args.supplement)
    archive = json.loads(pet.OUT.read_text(encoding="utf-8"))
    if archive["archive"] != pet.SHA or archive["extraction"] != json.loads(
        pet.format_report(extraction)
    ):
        raise ValueError("Source has changed")
    data = report(pairs, archive)
    text = pet.format_report(data)
    if args.write:
        OUT.write_text(text, encoding="utf-8")
    if args.check and OUT.read_text(encoding="utf-8") != text:
        raise SystemExit("Aggregate checks changed")
    for r, v in data["error_sources"].items():
        print(
            r,
            "blood helped",
            v["better"],
            "of",
            v["n"],
            "cross term",
            round(v["cross"], 5),
        )
    for key in TASKS:
        d = data[key]
        print(key, "met criteria", d["pass"])
        for k, z in d["scores"].items():
            print(k, *(f"{row['factor']:.5f}" for row in z.values()))


if __name__ == "__main__":
    main()
