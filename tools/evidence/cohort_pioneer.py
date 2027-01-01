"""Freeze predictions for one external active arm using only baseline margins.

No new regressions are fitted to this trial. The offsets and coefficients
come from SAFE-PAK. All subgroup labels are evaluation cells. No study
race or ethnicity label is supplied to either patient model.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import followup, generator, levels, pioneer, response

from . import cohort_pioneer_sources as src
from . import cohort_safepak_learn as prior
from . import cohort_subgroups as groups
from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_name("cohort_pioneer_lock.json")
BUILD = "c5b33aa35b5ca59b4352f72f2e6e2f78e720c52e"
N = 250_000
SEED = 124526
DATES = (26, 52)
CUTS = {
    "age": (45.0, 65.0),
    "duration": (5.0, 10.0),
    "a1c": (8.0, 9.0),
    "bmi": (25.0, 30.0, 35.0),
}
FIELDS = ("age", "female", "duration", "a1c", "weight", "bmi", "egfr", "fpg")
FIT = (
    "simulated",
    "adjusted",
    "ridge",
    "simple",
    "common",
    "retained",
    "adjusted_116",
    "ridge_116",
)
LEVELS = (7.0, 6.5)
SD = 0.60
INPUTS = {"generator": generator.FILE, "learned": followup.FILE, "baseline": src.FILE}


def screen(q):
    """Shared support to compare models. Generated duration is in whole years."""
    mask = (q["duration"] >= 1) & (q["egfr"] >= 60)
    for key, (lo, hi) in followup.BOUNDS.items():
        mask &= (q[key] >= lo) & (q[key] <= hi)
    return mask


def pooled(b, key):
    # The age groups cover all 821 participants. Other partitions may
    # have missing labels and the underlying means have been rounded.
    rows = b["pooled"]["age"]
    return sum(row["means"][key] * row["n"] for row in rows) / b["pooled_n"]


def arm_balance(q, b, *, means_only=False, registry_only=False):
    data = b["active"]
    n = data["n"]
    features = dict(q)
    targets = {"female": data["female"] / n}
    for k in ("age", "a1c"):
        t = data[k]["mean"]
        targets[k] = t
        if not means_only:
            features[k + "_var"] = (q[k] - t) ** 2
            targets[k + "_var"] = data[k]["sd"] ** 2 * (n - 1) / n
    if not registry_only:
        for k in ("duration", "weight"):
            targets[k] = pooled(b, k)
    return balance(features, screen(q), targets)


def cell(q, family, i):
    if family not in src.COUNTS or not 0 <= i < src.COUNTS[family]:
        raise ValueError("Unknown Table 1 row")
    keep = screen(q)
    if family in CUTS:
        keep &= (
            np.searchsorted(
                CUTS[family], q[family], side="left" if family == "a1c" else "right"
            )
            == i
        )
    return keep


def balance(q, keep, targets):
    if keep.sum() < 100:
        raise ValueError("Check target support")
    w = groups.expand(q, keep, targets)
    gap = max(abs(w @ q[k] - v) for k, v in targets.items())
    if (
        not np.isfinite(w).all()
        or not np.isfinite(gap)
        or gap > 1e-6
        or np.any(w[~keep] != 0)
        or np.any(w < 0)
        or abs(w.sum() - 1) > 1e-9
    ):
        raise ValueError("Cannot represent the reported margins")
    ess = 1 / (w @ w)
    return w, {
        "eligible": int(keep.sum()),
        "effective": ess,
        "max_weight": w.max(),
        "flag": bool(ess < 500 or w.max() > 0.01),
        "max_gap": gap,
        "means": {k: w @ q[k] for k in FIELDS},
    }


def regress(q):
    """Transfer only the baseline models and check leverage in each sample."""
    if not np.all(screen(q)):
        raise ValueError("PIONEER transfer requires shared support")
    m = followup._model()
    if tuple(m["features"]) != prior.FEATURES or tuple(m["units"]) != prior.UNITS:
        raise ValueError("Check regression specification")
    y = q["a1c"]
    on = np.ones(len(y))
    off = np.zeros(len(y))
    design = prior.predictors(
        {**q, "biguanide": on, "su": off, "dpp4": off, "insulin": off}
    )
    z = np.column_stack((design, on))
    v = prior.design(z)
    result = {"common": np.full_like(y, m["common"], dtype=float)}
    for sample, tag in (("all", ""), ("sensitivity", "_116")):
        info = m[sample]
        for key, kind in (("full", "ridge"), ("offset", "correction")):
            result[kind + tag] = v @ info[key] - y
        if sample == "all":
            result["simple"] = np.column_stack((on, y, on)) @ info["simple"] - y
        support = info["baseline_support"]
        u = z - support["center"]
        n = u.shape[1]
        matrix = np.zeros((n, n))
        matrix[np.triu_indices(n)] = support["matrix"]
        matrix += np.triu(matrix, 1).T
        result["unusual" + tag] = np.sum((u @ matrix) * u, axis=1) > support["p95"]
    return result


def predictions(q, *, variable=False, measured=False):
    p = response.parameters(
        q, background="metformin", variable=variable, measured=measured
    )
    r = regress(q)
    out = {}
    for week in DATES:
        m = pioneer.change(p, week)
        d = m["delta_a1c"]
        out[week] = {
            "simulated": d,
            "adjusted": d + r["correction"],
            "ridge": r["ridge"],
            "simple": r["simple"],
            "common": r["common"],
            "retained": pioneer.change(p, week, switch=False)["delta_a1c"],
            "adjusted_116": d + r["correction_116"],
            "ridge_116": r["ridge_116"],
            "fpg": m["delta_fpg"],
            "auc": response.area(p, 25),
            "unusual": r["unusual"],
            "unusual_116": r["unusual_116"],
        }
    return out


def draws(seed=SEED, *, mode="joint"):
    data = generator.generate(N, seed=seed, mode=mode)
    keep = screen(data)
    return {k: x[keep] for k, x in data.items() if k != "group"}


def summarize(q, w, out, *, detail):
    y = q["a1c"]
    result = {k: float(w @ v) for k, v in out.items()}
    if detail:
        result["target"] = {
            str(limit): {k: w @ levels.normal((limit - y - out[k]) / SD) for k in FIT}
            for limit in LEVELS
        }
    return result


def describe_cells(q, b, out, *, fix_sex=False):
    """Reconstruct each published stratum separately from its own margins.

    A secondary common-HbA1c standardization uses one within-cell linear
    slope per family and model. This cannot reproduce the publication's
    longitudinal adjustment or rescue and missing-visit rules.
    """
    result = {}
    y = q["a1c"]
    for family, subgroups in b["pooled"].items():
        rows = []
        numerator = dict.fromkeys(FIT, 0.0)
        denominator = 0.0
        total = sum(u["n"] for u in subgroups)
        group_mean = sum(u["means"]["a1c"] * u["n"] for u in subgroups) / total
        for i, u in enumerate(subgroups):
            goals = u["means"].copy()
            if fix_sex:
                goals["female"] = b["active"]["female"] / b["active"]["n"]
            w, diag = balance(q, cell(q, family, i), goals)
            row = summarize(q, w, out[52], detail=False)
            centered = y - goals["a1c"]
            denominator += u["n"] * (w @ centered**2)
            for k in FIT:
                numerator[k] += u["n"] * ((w * centered) @ (out[52][k] - row[k]))
            summary = {"balance": diag, "predicted": row}
            if not fix_sex:
                summary["below7"] = {
                    k: w @ levels.normal((7 - y - out[52][k]) / SD) for k in FIT
                }
            rows.append(summary)
        if family != "a1c" and not fix_sex:
            if denominator <= 0:
                raise ValueError("Cannot standardize without within-cell variation")
            for row, u in zip(rows, subgroups, strict=True):
                distance = group_mean - u["means"]["a1c"]
                row["standardized"] = {
                    k: row["predicted"][k] + distance * numerator[k] / denominator
                    for k in FIT
                }
        result[family] = rows
    return result


def by_sex(q, b, out):
    # Model-only values. These are not observed sex effects.
    w, _ = arm_balance(q, b)
    result = {}
    for k, yes in (("female", True), ("male", False)):
        own = w * (q["female"] == yes)
        share = own.sum()
        if not 0 < share < 1:
            raise ValueError("Empty stratum")
        own = own / share
        result[k] = {
            "share": share,
            "effective": 1 / (own @ own),
            "means": {name: own @ q[name] for name in FIELDS},
            "visits": {
                str(week): summarize(q, own, values, detail=False)
                for week, values in out.items()
            },
        }
    return result


def pooled_arm(q, b, out, **kwargs):
    w, diag = arm_balance(q, b, **kwargs)
    return {
        "balance": diag,
        "visits": {str(k): summarize(q, w, v, detail=True) for k, v in out.items()},
    }


def forecast(b):
    if b != src.read():
        raise ValueError("Inconsistent baseline extraction")
    q = draws()
    out = predictions(q)
    primary = pooled_arm(q, b, out)
    tests = {
        "means": pooled_arm(q, b, out, means_only=True),
        "registry": pooled_arm(q, b, out, registry_only=True),
        "measured": pooled_arm(q, b, predictions(q, measured=True)),
        "variable": pooled_arm(q, b, predictions(q, variable=True)),
    }
    for label, pool in (
        ("replicate", draws(SEED + 1)),
        ("pooled", draws(mode="pooled")),
    ):
        tests[label] = pooled_arm(pool, b, predictions(pool))
    return simplify(
        {
            "registry": src.STUDY,
            "model_commit": BUILD,
            "inputs": {
                k: sha256(path.read_bytes()).hexdigest() for k, path in INPUTS.items()
            },
            "seed": SEED,
            "candidates": N,
            "residual_sd": SD,
            "week_of_switch": pioneer.WEEK,
            "main": primary,
            "sensitivity": tests,
            "model_only_sex": by_sex(q, b, out),
            "groups": describe_cells(q, b, out),
            "same_female_share": describe_cells(q, b, out, fix_sex=True),
        },
        9,
    )


def read():
    return json.loads(FILE.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and args.folder is None:
        parser.error("Check all pinned public sources before freezing")
    b = src.extract(args.folder) if args.folder else src.read()
    d = forecast(b)
    if args.write:
        FILE.write_text(
            json.dumps(d, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
        )
    if not same(d, read()):
        raise ValueError("PIONEER forecasts changed")
    row = d["main"]["visits"]["26"]
    print(
        src.STUDY, d["main"]["balance"]["eligible"], row["simulated"], row["adjusted"]
    )


if __name__ == "__main__":
    main()
