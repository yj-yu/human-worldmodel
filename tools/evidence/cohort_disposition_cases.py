"""Post-score diagnostics. These do not change the locked comparisons."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

import numpy as np

from . import cohort_disposition_lock as plan
from . import cohort_disposition_metrics as errors
from . import cohort_disposition_numeric as numeric
from . import cohort_disposition_score as score

FILE = score.FILE.with_name("cohort_disposition_cases.json")

# Arithmetic Cmax mean and SD, in ng/mL, not geometric treatment ratios.
# Only the arms with a published arithmetic summary and a sampled time
# grid reaching 24 h are included here. Cho was a descriptive comparison.
PEAKS = {
    "kim_single": (167.93, 54.24, "Table 1"),
    "kim_fifth": (170.56, 37.54, "Table 3"),
    "cho": (223.44, 54.75, "Table 5"),
}
# Published model-based geometric mean ratios and ninety percent intervals.
# Table 3 reports AUC tau. Table 2 in Imamura uses AUC to infinity.
RATIOS = {
    "kim_fifth": {"peak": [1.09, 0.95, 1.25], "auc_tau": [1.02, 0.99, 1.05]},
    "imamura": {"peak": [1.04, 0.899, 1.204], "auc_inf": [1.009, 0.954, 1.067]},
}


def individuals(key, row, z):
    # These three studies enrolled male participants. Do not average
    # one set of time points and compare against a different set silently.
    arm = plan.ARMS[key]
    if arm.female:
        raise ValueError("Check sex composition")
    mean, sd, ref = PEAKS[key]
    p = plan.pk.cohort(age=arm.age, kg=arm.kg, female=False, crcl_ibw=100)
    t = np.array(row["hours"] + row["later_hours"])
    values = []
    for part in np.array_split(z, 32):
        r = numeric.population(p, part)
        path = plan.pk.profile(r, t, history=arm.history, convolution=numeric.general)
        values.append(path.plasma_ng_ml)
    pred = np.vstack(values)
    # The observed arithmetic mean curve is digitized. It is possible
    # to compare maxima on this grid even without individual traces.
    avg = pred.mean(axis=0)
    top = pred.max(axis=1)
    if not np.isclose(np.max(avg), row["scores"]["virtual"]["peak"]):
        raise ValueError("Check late peak")
    return {
        "reference": ref,
        "article": row["article"],
        "n": row["n"],
        "reported_mean": mean,
        "reported_sd": sd,
        "observed_peak_of_mean": row["observed"]["peak"],
        "observed_gap": mean - row["observed"]["peak"],
        "virtual_mean": float(top.mean()),
        "virtual_sd": float(top.std(ddof=0)),
        "virtual_peak_of_mean": float(avg.max()),
        "virtual_gap": float(top.mean() - avg.max()),
    }


def summary(d, k):
    values = [d["profiles"][name] for name in plan.PRIMARY]
    obs = [r["observed"]["auc"] for r in values]

    def mean(items):
        return float(np.mean(list(items)))

    def shape(row):
        y = np.array(row["ng_ml"])
        p = np.array(row["prediction"][k])
        # Hindsight normalization isolates shape but is not available
        # at the time of forecasting.
        factor = row["observed"]["auc"] / row["scores"][k]["auc"]
        return (
            errors.absolute(np.array(row["hours"]), factor * p - y)
            / row["observed"]["auc"]
        )

    magnitude = mean(abs(r["scores"][k]["relative_auc"]) for r in values)
    score = d["primary"]["mean_normalized"][k]
    return {
        "mean_normalized": score,
        "mean_mae": mean(r["scores"][k]["mae"] for r in values),
        "mean_abs_net_area": magnitude,
        "excess_over_net_area": score - magnitude,
        "matched_area_shape": mean(map(shape, values)),
        "windows": {
            w: mean(
                r["windows"][k][w]["absolute_area"] / x
                for r, x in zip(values, obs, strict=True)
            )
            for w in ("rise", "middle", "late")
        },
    }


def sensitivity(row, key, z):
    arm = plan.ARMS[key]
    t, y = np.array(row["hours"]), np.array(row["ng_ml"])
    return {
        str(crcl): errors.evaluate(t, y, plan.mix(t, arm, crcl, z)[0])["normalized"]
        for crcl in (60, 80, 100, 120)
    }


def evaluate():
    raw = score.FILE.read_bytes()
    d = json.loads(raw)
    z = numeric.normals()
    rows = d["profiles"]
    return {
        "version": 1,
        "status": "posthoc",
        "score_sha256": sha256(raw).hexdigest(),
        "credit": plan.CREDIT,
        "reuse": d["reuse"],
        "diagnostics": {k: summary(d, k) for k in plan.PARENT},
        "peak": {k: individuals(k, rows[k], z) for k in PEAKS},
        "reported_geometric_ratios": RATIOS,
        "absolute_crcl_sensitivity": {
            k: sensitivity(rows[k], k, z) for k in (*plan.PRIMARY, "cho", "imamura")
        },
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    flag = cli.add_mutually_exclusive_group(required=True)
    flag.add_argument("--write", action="store_true")
    flag.add_argument("--check", action="store_true")
    args = cli.parse_args()
    payload = score.rounded(evaluate())
    if args.write:
        FILE.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != payload:
        raise ValueError("Check case report")
    print(payload["peak"])
