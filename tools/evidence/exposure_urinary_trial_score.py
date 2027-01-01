"""Compare the locked urinary percentages, including failed transfers.

The supplemental amount cross-check does not change the primary targets.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_urinary_trial as u
from .exposure_train import simplify

LOCK = "63a84dd457d7ca1e3ae47296b777267c0625e225"
DIGEST = "6a16a91995760e2aaa6a9ce19dbec5ff41e44b3d4207a99dda653b659060569d"
URINE = {
    "NCT00558571": (
        (7, "fe0-24 of Empagliflozin", "fe0-24 (N=14,16,30)"),
        (7, "fe0-24 of Empagliflozin", "fe0-24,ss"),
    ),
    "NCT00885118": ((18, "fe0-24", ""), (28, "fe0-24,ss", "")),
    "NCT01924767": tuple(
        (11, "Fraction of Analyte Excreted Unchanged in Urine", c)
        for c in ("fe0-24 after first dose", "fe0-24 at steady-state (N=9,8,8,9)")
    ),
}
UNIT = {
    "NCT00558571": "percentage of Empagliflozin",
    "NCT00885118": "percentage of Ae0-24 (to dosage)",
    "NCT01924767": "percent of analyte",
}
AMOUNT = {
    "NCT00885118": ((17, "Ae0-24", ""), (27, "Ae0-24,ss", "")),
    "NCT01924767": tuple(
        (10, "Amount of Analyte Eliminated in Urine", c)
        for c in ("Ae0-24 after first dose", "Ae0-24 at steady-state (N=9,8,8,9)")
    ),
}
METHODS = (
    "constant",
    "nominal",
    "calibrated",
    "duration",
    "auc_nominal",
    "auc_calibrated",
    "auc_duration",
)
OUT = Path(__file__).with_suffix(".json")


def locked(path=u.OUT):
    blob = path.read_bytes()
    if hashlib.sha256(blob).hexdigest() != DIGEST:
        raise ValueError("Forecast archive changed")
    data = json.loads(blob)
    if (
        data["plan"] != u.PLAN
        or data["training"] != u.TRAIN
        or data["conversion"] != round(u.NM, 10)
    ):
        raise ValueError("Forecast protocol changed")
    return data


def collect(folder):
    locked()
    if folder is None:
        result = json.loads(OUT.read_bytes())
        if result["lock"] != LOCK or result["sha256"] != DIGEST:
            raise ValueError("Score record changed")
        return result["observed"], result["amount_nmol"]
    if u.read(folder) != u.included():
        raise ValueError("Exposures changed")
    observed = {
        k: u.extract(u.record(folder, k), k, URINE[k], UNIT[k]) for k in u.FILES
    }
    amounts = {
        k: u.extract(u.record(folder, k), k, v, "nmol") for k, v in AMOUNT.items()
    }
    return observed, amounts


def array(values, keys):
    if set(values) != set(keys):
        raise ValueError("Trial labels")
    for row in values.values():
        if set(row) != set(map(str, u.MG)) or any(
            set(z) != set(u.OCCASIONS) for z in row.values()
        ):
            raise ValueError("Occasion labels")
    v = np.array(
        [
            [[values[k][str(m)][phase] for phase in u.OCCASIONS] for m in u.MG]
            for k in keys
        ],
        dtype=float,
    )
    if not np.isfinite(v).all() or np.min(v) <= 0:
        raise ValueError("Only complete positive measurements")
    return v


def cube(studies, method):
    return array(
        {
            k: {
                mg: {t: x["predicted"][method] for t, x in occ.items()}
                for mg, occ in group.items()
            }
            for k, group in studies.items()
        },
        u.FILES,
    )


def metrics(y, models):
    if (
        len(y) == 0
        or y.ndim != 3
        or not np.isfinite(y).all()
        or min(y.ravel()) <= 0
        or max(y.ravel()) > 100
    ):
        raise ValueError("Recovery percentage")
    scores = {}
    # Each trial has two doses and the same occasions. Averaging all
    # entries here gives the same weight to each of the three studies.
    for k, x in models.items():
        if x.shape != y.shape or not 0 < np.min(x) <= np.max(x) <= 100:
            raise ValueError("Recovery prediction")
        e = x - y
        scores[k] = {
            "mae": np.mean(abs(e)),
            "bias": np.mean(e),
            "factor": np.exp(np.mean(abs(np.log(x / y)))),
        }
        if y.shape[-1] == 2:
            change = y[..., 1] - y[..., 0]
            delta = x[..., 1] - x[..., 0]
            scores[k].update(
                change_mae=np.mean(abs(delta - change)),
                change_bias=np.mean(delta - change),
                observed_change=change.mean(),
                predicted_change=delta.mean(),
            )
    return scores


def passes(scores, prefix):
    return bool(
        all(
            scores[prefix + "calibrated"][m] < scores[ref][m]
            for ref in ("constant", prefix + "nominal")
            for m in ("mae", "factor")
        )
    )


def inspect(y, models, selection):
    score = metrics(y[selection], {k: v[selection] for k, v in models.items()})
    return {
        "n": int(y[selection].size),
        "scores": score,
        "passes": {"auc": passes(score, "auc_"), "plain": passes(score, "")},
    }


def summarize(obs, amount):
    freeze = locked()
    y = array(obs, u.FILES)
    models = {name: cube(freeze["studies"], name) for name in METHODS}
    single = inspect(y, models, np.s_[:, :, :1])
    steady = inspect(y, models, np.s_[:, :, 1:])
    total = inspect(y, models, np.s_[:])
    omit = {}
    trials = {}
    for j, k in enumerate(u.FILES):
        omit[k] = inspect(y, models, np.arange(len(y)) != j)
        trials[k] = inspect(y, models, np.s_[j : j + 1])
    first_intervals = inspect(y, models, np.s_[1:, :, :1])
    # Additional consistency check. 1 nmol parent = 0.00045091 mg.
    volumes = array(amount, AMOUNT)
    pct = volumes * (100 * u.NM / 1000) / np.array(u.MG)[None, :, None]
    ix = [list(u.FILES).index(k) for k in AMOUNT]
    gap = pct - y[ix]
    alternative = y.copy()
    alternative[ix] = pct
    # Ratio of summary endpoints. Do not use first AUC extrapolated
    # to infinity as a 24 h denominator for apparent interval clearance.
    implied = {}
    for j, (k, groups) in enumerate(freeze["studies"].items()):
        implied[k] = {}
        for m, mg in enumerate(map(str, u.MG)):
            row = {}
            for n, phase in enumerate(u.OCCASIONS):
                v = groups[mg][phase]
                if phase == "first" and v["basis"] == "whole":
                    continue
                c = float(mg) / (0.006 * v["auc_nmol_h_l"] * u.NM)
                row[phase] = {
                    "observed": y[j, m, n] * c,
                    "nominal": models["auc_nominal"][j, m, n] * c,
                    "calibrated": models["auc_calibrated"][j, m, n] * c,
                }
            implied[k][mg] = row
    return simplify(
        {
            "lock": LOCK,
            "sha256": DIGEST,
            "source": freeze["source"],
            "observed": obs,
            "overall": total,
            "first": single,
            "steady": steady,
            "first_intervals": first_intervals,
            "trials": trials,
            "omit": omit,
            "residual": {key: v - y for key, v in models.items()},
            "amount_nmol": amount,
            "posthoc": {
                "amount_check": {
                    k: {"converted": pct[j], "difference": gap[j]}
                    for j, k in enumerate(AMOUNT)
                },
                "replace_available_amounts": inspect(alternative, models, np.s_[:]),
                "clearance_ml_min": implied,
            },
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.sources:
        cli.error("Writing requires --sources")
    obs, amounts = collect(args.sources)
    result = summarize(obs, amounts)
    if args.write:
        with OUT.open("x") as stream:
            json.dump(result, stream, ensure_ascii=False, allow_nan=False, indent=2)
            stream.write("\n")
    elif args.sources and (obs, amounts) != collect(None):
        raise ValueError("Recheck registry results")
    for k, v in result["overall"]["scores"].items():
        print(
            k,
            " ".join(
                f"{v[q]:.3f}"
                for q in [
                    "mae",
                    "bias",
                    "factor",
                    "change_mae",
                    "predicted_change",
                    "observed_change",
                ]
            ),
        )
    print(result["overall"]["passes"])


if __name__ == "__main__":
    main()
