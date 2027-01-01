"""Freeze 24-week predictions in two external Korean trial designs.

Uses the published total baseline columns and eligibility only. Intervention
outcomes are evaluated in a separate pass after this forecast is locked.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator, parallel, response, threshold

from . import cohort_control_fit as c
from . import cohort_forecast as f
from . import cohort_korea_sources as src
from . import cohort_subgroups as groups
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
VARIANTS = ("primary", "means", "screen", "replication", "pooled", "measured")
LEVELS = (7.0, 6.5)
DOSES = (10, 25)
WEEKS = 24


def balance(q, source, mode="primary"):
    """Match prespecified marginal means and central moments after screening."""
    if mode not in VARIANTS:
        raise ValueError("Unknown trial variant")
    n = source["n"]
    keep = np.ones(len(q["age"]), dtype=bool)
    for name, (lo, hi) in source["screen"].items():
        keep &= (lo <= q[name]) & (q[name] <= hi)
    if not keep.any():
        raise ValueError("Empty screen")
    features = {**q, "low_egfr": q["egfr"] < 90, "low_a1c": q["a1c"] < 8.5}
    targets = dict(source["means"])
    if mode == "means":
        targets.pop("low_a1c", None)
    elif mode == "screen":
        targets = {}
    else:
        for k, sd in source["sd"].items():
            features["var_" + k] = (q[k] - targets[k]) ** 2
            targets["var_" + k] = sd**2 * (n - 1) / n
    w = (
        groups.expand(features, keep, targets)
        if targets
        else keep.astype(float) / keep.sum()
    )
    means = {k: float(w @ features[k]) for k in source["means"]}
    spread = {
        k: float(np.sqrt(w @ ((q[k] - means[k]) ** 2) * n / (n - 1)))
        for k in source["sd"]
    }
    errors = {k: float(abs(w @ features[k] - target)) for k, target in targets.items()}
    gap = max(errors.values()) if errors else None
    if (
        (gap is not None and gap > 1e-6)
        or np.any(w < 0)
        or abs(w.sum() - 1) > 1e-9
        or np.any(w[~keep] != 0)
    ):
        raise ValueError("Marginal balance check failed")
    effective = float(1 / (w @ w))
    return w, {
        "eligible": int(keep.sum()),
        "effective": effective,
        "max_weight": float(w.max()),
        "low_support": bool(effective < 500 or w.max() > 0.01),
        "targets": len(targets),
        "max_gap": gap,
        "means": means,
        "sd": spread,
    }


def scenarios(params):
    s = parallel.REFERENCE_SD
    return {
        "original": ([0.0], s),
        "trained": (params["drifts"], params["sd"]),
        "shifts": (params["drifts"], s),
        "scale": ([0.0], params["sd"]),
    }


def average_rate(b, d, w, level, shifts, sd):
    """Average arm probabilities over the empirical study distribution.

    In particular, do not add only the mean of the shifts to every baseline.
    """
    rows = [
        threshold.compare(b, d, weights=w, limit=level, drift=z, sd=sd) for z in shifts
    ]
    return {
        k: float(np.mean([x[k] for x in rows]))
        for k in ("control", "linked", "mean", "independent")
    }


def predict(q, w, settings, measured):
    p = response.parameters(q, background="metformin", measured=measured)
    b = q["a1c"]
    active = {}
    # Remove screened candidates before evaluating the rate mixture.
    keep = w > 0
    for dose in DOSES:
        out = response.response(p, dose, WEEKS)
        d = out["delta_a1c"]
        h = {k: float(w @ out[k]) for k in ("delta_a1c", "delta_fpg", "auc")}
        groups_a1c = {}
        for name, mask in {"lower": b < 8, "upper": b >= 8}.items():
            share = float(w @ mask)
            if share <= 0:
                raise ValueError("Empty HbA1c stratum")
            groups_a1c[name] = {
                "weight": share,
                "change": float(w @ (d * mask) / share),
            }
        h["a1c_strata"] = groups_a1c
        h["rates"] = {
            str(level): {
                name: average_rate(b[keep], d[keep], w[keep], level, shifts, sd)
                for name, (shifts, sd) in settings.items()
            }
            for level in LEVELS
        }
        active[str(dose)] = h
    return active


def forecast(inputs):
    if tuple(inputs) != tuple(src.PAPERS) or any(
        set(t) != {"means", "sd", "screen", "n"} for t in inputs.values()
    ):
        raise ValueError("Expected only the two baseline tables")
    f.survey.verify()
    training = c.train()
    settings = scenarios(training["full"])
    studies = {k: {} for k in inputs}
    for case in VARIANTS:
        seed = f.SEED + (case == "replication")
        mode = "pooled" if case == "pooled" else "joint"
        q = generator.generate(f.N, seed=seed, mode=mode)
        for k, table in inputs.items():
            w, summary = balance(q, table, case)
            studies[k][case] = {
                "balance": summary,
                "active": predict(q, w, settings, case == "measured"),
            }
    result = simplify(
        {
            "plan": c.PLAN,
            "baseline_sources": src.HASHES,
            "seed": f.SEED,
            "candidates": f.N,
            "week": WEEKS,
            "control_fit": training,
            "rate_unit": "fraction",
            "comparison": "<",
            "studies": studies,
        },
        10,
    )
    # Keep full precision in fractions and months converted to years.
    result["inputs"] = inputs
    return result


def read():
    return json.loads(OUT.read_bytes())


def same(a, b, path=()):
    """Rounding at the final reported digit can vary with the BLAS library."""
    if isinstance(a, dict):
        return (
            isinstance(b, dict)
            and a.keys() == b.keys()
            and all(same(x, b[k], (*path, k)) for k, x in a.items())
        )
    if isinstance(a, list):
        return (
            isinstance(b, list)
            and len(a) == len(b)
            and all(same(x, y, path) for x, y in zip(a, b, strict=True))
        )
    if isinstance(a, float):
        tol = 1e-7 if "effective" in path else 2.01e-9
        return isinstance(b, float) and abs(a - b) <= tol
    return type(a) is type(b) and a == b


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and args.folder is None:
        parser.error("Provide pinned baseline tables")
    data = src.inputs(args.folder) if args.folder else read()["inputs"]
    result = forecast(data)
    if args.write:
        with OUT.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    if not same(result, read()):
        raise SystemExit("Korean trial expectations changed")
    print(
        "Reproduced two baseline matches, control-only calibration, and all variants."
    )


if __name__ == "__main__":
    main()
