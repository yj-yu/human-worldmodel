"""Fit clearance on one study and assess the other, in both directions.

The prior endpoint comparison has already used both trials. These are
study omissions, never prospective or individual-level validation.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import exposure_route_diagnosis as audit
from .exposure_train import simplify

t = audit.t
s = audit.s
OUT = Path(__file__).with_suffix(".json")
PROTOCOL = "b1bb205a4696d2d5bdb67bdd64d55726be0907b4"
COEFFICIENTS = ("power", "linear", "control", "binding")
COMPARATORS = ("linked", "renal", "fixed", "varied")
# CV of renal clearance, in percentage points. PMDA table 15 and FDA p 100.
CV = {s.JP: (25.3, 23.8, 33.3, 47.4), s.KIDNEY: (20.5, 46.9, 69.6, 30.6)}
N = {s.JP: s.JP_URINE, s.KIDNEY: s.COUNTS}
SEED = 124553


@dataclass(frozen=True)
class Rate:
    center: float
    exponent: float
    binding: bool = False

    def __call__(self, egfr, *, unbound=None):
        g = t.p.kidney.fraction(egfr)
        if self.binding:
            if unbound is None or not 0 < unbound <= 1:
                raise ValueError("Additional assay required")
            return float(self.center * g * unbound)
        if unbound is not None:
            raise ValueError("Unexpected binding")
        return float(self.center * g**self.exponent)


def train(study, omit=None):
    groups = [k for k in s.STRATA if k != omit]
    if study not in s.PRIMARY or (omit is not None and len(groups) != 3):
        raise ValueError("Training split")
    idx = [s.STRATA.index(k) for k in groups]
    g = np.array(t.p.kidney.EGFR[study])[idx] / 100
    refs = np.asarray(audit.REFERENCES[study])[idx]
    r = refs[:, 1]
    fu = 1 - refs[:, 3] / 100
    a, b = np.linalg.lstsq(
        np.column_stack([np.ones(len(idx)), np.log(g)]), np.log(r), rcond=None
    )[0]
    model = Rate(float(np.exp(a)), float(b))
    if omit is not None:
        return {"power": model}
    return {
        "power": model,
        "linear": Rate(float(np.exp(np.mean(np.log(r / g)))), 1.0),
        "control": Rate(float(r[0] / g[0]), 1.0),
        "binding": Rate(float(np.exp(np.mean(np.log(r / g / fu)))), 1.0, True),
    }


def predict(row, k, fit, *, unbound=None, scale=1.0, order=3):
    # No urinary outcome is passed to the circulation estimator.
    g = float(row["egfr"] * scale)
    rate = fit(g, unbound=unbound)
    subset = {key: row[key] for key in ("mg", "through", "plasma")}
    v = t.fit({**subset, "egfr": g}, "fixed", order=order, center=rate / (g / 100.0))
    if k != "binding" and fit.binding:
        raise ValueError("Assay leakage")
    return {**v, "target": rate}


def score(rows, rule):
    y = np.array([[r["reference"][k] for k in ("rate", "percent")] for r in rows])
    pred = np.array([[r["fit"][rule][k] for k in ("rate", "percent")] for r in rows])
    if not np.all(pred > 0) or not np.all(y > 0):
        raise ArithmeticError("Positive endpoint")
    out = {}
    for j, k in enumerate(("rate", "percent")):
        v = pred[:, j] - y[:, j]
        out[k] = {
            "mae": np.mean(abs(v)),
            "bias": np.mean(v),
            "factor": np.exp(np.mean(abs(np.log(pred[:, j] / y[:, j])))),
        }
    models = [r["fit"][rule] for r in rows]
    out.update(
        peak_error=np.mean([m["peak_error"] for m in models]),
        plasma_mae=np.mean([m["plasma_mae"] for m in models]),
        clipping=max(m["capped"] for m in models),
        count=len(rows),
    )
    return out


def reached(scores):
    power = scores["power"]
    return bool(
        all(
            power[k]["mae"] < scores[other][k]["mae"]
            for other in ("linked", "renal")
            for k in ("rate", "percent")
        )
        and power["peak_error"] <= scores["linked"]["peak_error"] + 0.001
    )


def sample(training, rng):
    ref = np.array(audit.REFERENCES[training])
    sigma2 = np.log1p((np.array(CV[training]) / 100) ** 2 / np.array(N[training]))
    ln = np.log(ref[:, 1]) - 0.5 * sigma2
    y = rng.normal(ln, np.sqrt(sigma2), size=(4096, 4))
    x = np.log(np.array(t.p.kidney.EGFR[training]) / 100)
    X = np.column_stack([np.ones(4), x])
    return y @ np.linalg.pinv(X).T


def replay(training, held, profiles, prior, order=3):
    if training == held or {training, held} != set(s.PRIMARY):
        raise ValueError("Hold out a whole study")
    fit = train(training)
    tests = {}
    sensitivity = {key: train(training, key)["power"] for key in s.STRATA}
    for index, k in enumerate(s.STRATA[1:], 1):
        row = profiles[k]
        if row["study"] != held or row["group"] != k:
            raise ValueError("Wrong held group")
        ref = audit.REFERENCES[held][index]
        estimates = {key: prior[k]["models"][key] for key in COMPARATORS}
        for label, rate in fit.items():
            fu = (1 - ref[3] / 100) if label == "binding" else None
            estimates[label] = predict(row, label, rate, unbound=fu, order=order)
        tests[k] = {
            "reference": {
                "egfr": row["egfr"],
                "rate": ref[1],
                "percent": row["urine"][96],
            },
            "filtration": 0.138 * row["egfr"],
            "fit": estimates,
        }
        for name, model in sensitivity.items():
            estimates["omit_" + name] = predict(row, "power", model, order=order)
        for name, factor in (("minus", 0.9), ("plus", 1.1)):
            estimates[name] = predict(
                row, "power", fit["power"], scale=factor, order=order
            )
    return {
        "training": training,
        "parameters": {k: vars(v) for k, v in fit.items()},
        "held": held,
        "groups": tests,
    }


def outcomes(rows):
    scores = {k: score(rows, k) for k in rows[0]["fit"]}
    filt = np.array([row["filtration"] - row["reference"]["rate"] for row in rows])
    return {
        "passed": reached(scores),
        "scores": scores,
        "filtration_mae": abs(filt).mean(),
        "filtration_bias": filt.mean(),
    }


def uncertainty(folds, overall):
    rng = np.random.default_rng(SEED)
    errs = []
    by_study = {}
    for held, fold in folds.items():
        a, b = sample(fold["training"], rng).T
        rows = fold["groups"].values()
        g = np.array([r["reference"]["egfr"] for r in rows]) / 100
        actual = np.array([r["reference"]["rate"] for r in rows])
        est = np.exp(a[:, None] + b[:, None] * np.log(g))
        dev = np.mean(abs(est - actual), axis=1)
        errs.append(dev)
        by_study[held] = {
            k: np.quantile(v, (0.05, 0.5, 0.95))
            for k, v in (("center", np.exp(a)), ("exponent", b), ("mae", dev))
        }
    pooled = np.mean(errs, axis=0)
    return {
        "seed": SEED,
        "by_held": by_study,
        "rate_mae": np.quantile(pooled, (0.05, 0.5, 0.95)),
        "lower_fraction": {
            k: (pooled < overall["scores"][k]["rate"]["mae"]).mean()
            for k in COMPARATORS
        },
    }


def run(folder):
    data = {u: {k: s.read(folder, u, k) for k in s.STRATA[1:]} for u in s.PRIMARY}
    old = json.loads(t.OUT.read_text())
    if old["order"] != 3 or old["nodes"] != 5 or old["protocol"] != s.LOCK:
        raise ValueError("Reference estimators")
    folds = {}
    summaries = {}
    for held, training in zip(s.PRIMARY, reversed(s.PRIMARY), strict=True):
        prior = old["profiles"][held]
        block = replay(training, held, data[held], prior)
        folds[held] = block
        summaries[held] = outcomes(list(block["groups"].values()))
    overall = outcomes([r for v in folds.values() for r in v["groups"].values()])
    return {
        "protocol": PROTOCOL,
        "overall": overall,
        "by_held": summaries,
        "uncertainty": uncertainty(folds, overall),
        "folds": folds,
    }


def refined(folder, previous):
    """Order-five circulation sensitivity. Use only the two fitted rules."""
    old = json.loads(previous.read_text())
    if old["protocol"] != s.LOCK or old["order"] != 5 or old["nodes"] != 5:
        raise ValueError("Expected order-five replay")
    groups = {}
    for held, training in zip(s.PRIMARY, reversed(s.PRIMARY), strict=True):
        w = train(training)
        group = []
        for i, k in enumerate(s.STRATA[1:], 1):
            row = s.read(folder, held, k)
            ref = old["profiles"][held][k]
            estimates = {m: ref["models"][m] for m in COMPARATORS}
            for mode in ("power", "linear"):
                estimates[mode] = predict(row, mode, w[mode], order=5)
            group.append(
                {
                    "fit": estimates,
                    "reference": {
                        "rate": audit.REFERENCES[held][i][1],
                        "percent": ref["observed"],
                    },
                    "filtration": 0.138 * row["egfr"],
                }
            )
        groups[held] = group
    whole = outcomes([row for block in groups.values() for row in block])
    return {
        "overall": whole,
        "studies": {key: outcomes(rows) for key, rows in groups.items()},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--refined", type=Path, help="Order-five route trial result")
    args = parser.parse_args()
    d = simplify(
        refined(args.folder, args.refined) if args.refined else run(args.folder)
    )
    args.out.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    print(d["overall"]["passed"], d["overall"]["scores"]["power"])
