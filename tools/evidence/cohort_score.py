"""Score locked HbA1c predictions against arm means in public registry snapshots."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

import numpy as np

from . import cohort_baselines as b
from . import cohort_forecast as f
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "1d7167a7fa97cbcb8ec58433e0960b4a29dab763"
DIGEST = "a26a0989de8baa780a7bc2f829cb3ce2010cfe14736133f1d198c07a35fc86f9"
PLACEBO = "Placebo"
COMMON = {0: PLACEBO, 10: "Empagliflozin 10 mg", 25: "Empagliflozin 25 mg"}
GROUPS = {
    "NCT01193218": {
        0: "Placebo (12 Week)",
        10: "Empa 10mg (12 Week)",
        25: "Empa 25mg (12 Week)",
    },
    "NCT01306214": COMMON,
    "NCT01370005": {0: PLACEBO, 10: "Empa 10mg", 25: "Empa 25mg"},
    "NCT01649297": {0: PLACEBO, 10: "Empa 10mg QD", 25: "Empa 25mg QD"},
    "NCT01734785": COMMON,
    "NCT02453555": {
        0: "Linagliptin 5 mg + Placebo 10 mg",
        10: "Empagliflozin 10 mg/Linagliptin 5 mg",
    },
    "NCT02589639": COMMON,
    "NCT03351478": {0: PLACEBO, 25: COMMON[25]},
    "NCT04233801": COMMON,
    "NCT04531462": {0: PLACEBO, 10: COMMON[10]},
    b.STEP: {0: PLACEBO, 25: "Empagliflozin 10 Mg-25mg"},
}
UNITS = {
    "percentage of hba1c",
    "percentage of glycated haemoglobin",
    "percentage of glycated hemoglobin",
    "percentage (%)",
    "percentage of glycosylated hemoglobin",
}


def locked():
    raw = f.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Archived predictions changed")
    obj = json.loads(raw)
    if (
        obj["plan"] != b.PLAN
        or tuple(obj["fixed"]) != b.PRIMARY
        or obj["sources"] != b.src.HASHES["trials"]
    ):
        raise ValueError("Changed protocol")
    return obj


def extract(k, q):
    spec = b.STUDIES[k]
    if (
        q["type"] != "PRIMARY"
        or "a1c" not in q["title"].lower()
        or "change" not in q["title"].lower()
        or not re.search(rf"\b{spec.weeks}\b", q["timeFrame"])
        or q["unitOfMeasure"].lower() not in UNITS
        or q["paramType"] not in ("LEAST_SQUARES_MEAN", "MEAN")
        or q["dispersionType"] not in ("Standard Error", "Standard Deviation")
    ):
        raise ValueError("Unexpected trial field or week")
    group = {
        i: b.single(item["id"] for item in q["groups"] if item["title"] == name)
        for i, name in GROUPS[k].items()
    }
    if set(group) != {0, *spec.arms} or len(set(group.values())) != len(group):
        raise ValueError("Unexpected arm labels")
    cells = b.single(b.single(q["classes"])["categories"])["measurements"]
    counts = b.single(t for t in q["denoms"] if t["units"] == "Participants")["counts"]
    arms = {}
    for m, idx in group.items():
        cell = b.single(t for t in cells if t["groupId"] == idx)
        n = int(b.single(t["value"] for t in counts if t["groupId"] == idx))
        change = float(cell["value"])
        spread = float(cell["spread"])
        if not np.isfinite(change) or not 0 < spread < 100 or n < 1:
            raise ValueError("Invalid arm summary")
        arms[str(m)] = {
            "title": GROUPS[k][m],
            "change": change,
            "spread": spread,
            "n": n,
        }
    # Audit only. Keep the reported between-arm analysis separate from
    # subtracting the two arm means, even in the presence of rounding.
    direct = {}
    for m in spec.arms:
        pair = {group[m], group[0]}
        analysis = [v for v in q["analyses"] if set(v["groupIds"]) == pair]
        if not analysis:
            continue
        row = b.single(analysis)
        direct[str(m)] = {
            "method": row["paramType"],
            "estimate": float(row["paramValue"]),
            "level": float(row["ciPctValue"]),
            "interval": [float(row["ciLowerLimit"]), float(row["ciUpperLimit"])],
        }
    return {
        "type": q["paramType"],
        "spread": q["dispersionType"],
        "arms": arms,
        "direct": direct,
    }


def read(folder=None):
    obj = locked()
    if folder is None:
        archive = json.loads(OUT.read_bytes())
        if archive["lock"] != LOCK or archive["digest"] != DIGEST:
            raise ValueError("Wrong comparison archive")
        return archive["observed"]
    if b.extract(folder) != obj["baseline"]:
        raise ValueError("Baseline inputs changed")
    return {
        k: extract(
            k, b.record(folder, k)["outcomeMeasuresModule"]["outcomeMeasures"][0]
        )
        for k in b.STUDIES
    }


def metrics(error):
    x = np.asarray(error)
    if x.ndim != 2 or not len(x) or not np.all(np.isfinite(x)):
        raise ValueError("Unexpected residual matrix")
    return dict(
        zip(
            ("mae", "bias", "rmse"),
            (x[:, 0].mean(), x[:, 1].mean(), np.sqrt(x[:, 2].mean())),
            strict=True,
        )
    )


def residuals(cases, label, delta=0.0):
    arr = []
    for arms in cases.values():
        err = np.asarray([v["errors"][label] + delta for v in arms.values()])
        arr.append([np.mean(abs(err)), np.mean(err), np.mean(err**2)])
    return np.array(arr)


def summary(cases):
    return {key: metrics(residuals(cases, key)) for key in f.LABELS}


def calibration(primary):
    # Constant offset learned on the earlier registration IDs, never applied
    # to a simulated person. Positive bias means too little lowering.
    first = {k: primary[k] for k in b.PRIMARY[:5]}
    later = {k: primary[k] for k in b.PRIMARY[5:]}
    adjustment = -metrics(residuals(first, "matched"))["bias"]
    return {
        "adjustment": adjustment,
        "before": summary(later),
        "after": metrics(residuals(later, "matched", adjustment)),
    }


def compare(primary):
    scores = summary(primary)
    omission = {
        k: summary({a: r for a, r in primary.items() if a != k}) for k in primary
    }
    passes = all(
        scores["matched"][field] < scores[method][field]
        for field in ["mae", "rmse"]
        for method in f.CONTROLS
    )
    robust = all(
        d["matched"]["mae"] < d[method]["mae"]
        for d in omission.values()
        for method in f.CONTROLS
    )
    # Post hoc descriptive study bootstrap, shared resamples for all controls.
    rows = np.random.default_rng(1245).integers(
        0, len(primary), size=(20000, len(primary))
    )
    base = residuals(primary, "matched")[:, 0]
    differences = {}
    for key in f.CONTROLS:
        diff = base - residuals(primary, key)[:, 0]
        differences[key] = {
            "mean": diff.mean(),
            "p025_p975": np.quantile(diff[rows].mean(axis=1), [0.025, 0.975]),
            "wins": int(np.sum(diff < 0)),
        }
    return {
        "summary": scores,
        "omissions": omission,
        "passes": bool(passes),
        "stable": bool(robust),
        "advantage": bool(passes and robust),
        "bootstrap": differences,
    }


def score(observed):
    obj = locked()
    if set(observed) != set(b.STUDIES):
        raise ValueError("Study set")
    cases = {}
    differences = {}
    gaps = []
    for k, spec in b.STUDIES.items():
        arms = observed[k]["arms"]
        if set(arms) != {"0", *map(str, spec.arms)}:
            raise ValueError("Arm set")
        cases[k] = {}
        for mg, entry in obj["studies"][k]["arms"].items():
            truth = arms[mg]["change"] - arms["0"]["change"]
            for m in ("0", mg):
                if arms[m]["title"] != GROUPS[k][int(m)]:
                    raise ValueError("Target label changed")
            cases[k][mg] = {
                "truth": truth,
                "errors": {
                    name: value - truth for name, value in entry["predicted"].items()
                },
            }
            if mg in observed[k]["direct"]:
                gap = observed[k]["direct"][mg]["estimate"] - truth
                gaps.append(abs(gap))
                cases[k][mg]["direct_minus_truth"] = gap
        if len(spec.arms) == 2:
            pair = cases[k]
            differences[k] = {
                "25-10": {
                    "truth": pair["25"]["truth"] - pair["10"]["truth"],
                    "errors": {
                        label: pair["25"]["errors"][label] - pair["10"]["errors"][label]
                        for label in f.LABELS
                    },
                }
            }
    primary = {k: cases[k] for k in b.PRIMARY}
    step = cases[b.STEP]["25"]
    return simplify(
        {
            "lock": LOCK,
            "digest": DIGEST,
            "observed": observed,
            "primary": primary,
            **compare(primary),
            "two_amounts": differences,
            "difference_metrics": summary(differences),
            "calibration": calibration(primary),
            "step": {
                **step,
                "group_error": obj["studies"][b.STEP]["arms"]["25"]["group_sensitivity"]
                - step["truth"],
            },
            "direct_check": {"count": len(gaps), "largest_gap": max(gaps)},
        },
        8,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--sources", type=Path)
    args = cli.parse_args()
    if args.write and args.sources is None:
        cli.error("Supply original registry snapshots")
    result = score(read(args.sources))
    if args.write:
        OUT.write_text(
            json.dumps(result, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
        )
    if result != json.loads(OUT.read_bytes()):
        raise ValueError("Score mismatch")
    for key, q in result["summary"].items():
        print(key, *(round(c, 5) for c in q.values()))
    print("Advantage", result["advantage"])


if __name__ == "__main__":
    main()
