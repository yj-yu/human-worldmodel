"""Aggregate downloads for the two dapagliflozin checks.

All observed time traces here are study means. The only numbers exported
for the six-person forecast are summaries over all participants.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).parent
DIGEST = {
    "disposition_lock": "c8e9de746fcfdb8f91b28e7012b454c9ce69fddc68556ab640e64a1e11acb50f",
    "disposition_score": "fb2deeb8fc457b80427992627617e9dc1567828a3c91b7fe639ac238748fe33e",
    "disposition_cases": "5241653f76328531dacbba28f0e4649ec215e200f7c7605869077d69a08f34e1",
    "kinetic_plan": "f1d733a89b96fb9e898f758e1000cd8179c14905a2387b9d3c80182b1a19346d",
    "kinetic_lock": "e14343b37fb47ee658ea012918764c83d6501a1beb19f6c5ed22b3d7b186cbc9",
    "kinetic_score": "3e1651867f949babde2ebe728874ab9e546ec0a1bcf3b13c7340209cbdfb633e",
    "kinetic_cases": "3b685b7c8079c4209a756e5af5dd8ccef48d682b2c9207d68f88566dd29d991f",
    "kinetic_assay": "0c1d8f7745449c224298dd566938c0f911a925253ccdb549215e7db9c4cc1108",
}
CHECKS = {
    "mean_lock": "d23712115165754e7df1d8c9186d1262ff89a218",
    "mean_test": "39e7c9d5f738e6517fb319eabcb31bf1c8b97ad4",
    "plan": "c9d4143f04cef4dfb961b9aadd905523c6ae643c",
    "lock": "33d3a3f5f524218b275b5eb7b2f91f698061aa38",
    "test": "57d749a89d7db35d02c4a2b91686a5ae98a1ca3f",
    "assay": "32c503f8251a667aed096d2e8b5b0c8e35c494ae",
}


def read():
    z = {}
    for key, digest in DIGEST.items():
        b = (HERE / f"cohort_{key}.json").read_bytes()
        if sha256(b).hexdigest() != digest:
            raise ValueError(f"Check updated {key} before rendering")
        z[key] = json.loads(b)
    p = z["disposition_score"]
    k = z["kinetic_score"]
    if (
        p["forecast_commit"] != CHECKS["mean_lock"]
        or k["forecast_commit"] != CHECKS["lock"]
        or k["plan_commit"] != CHECKS["plan"]
        or p["forecast_sha256"] != DIGEST["disposition_lock"]
        or k["forecast_sha256"] != DIGEST["kinetic_lock"]
        or z["kinetic_lock"]["plan_sha256"] != DIGEST["kinetic_plan"]
        or z["disposition_cases"]["score_sha256"] != DIGEST["disposition_score"]
        or any(
            z["kinetic_" + s]["score_sha256"] != DIGEST["kinetic_score"]
            for s in ["cases", "assay"]
        )
    ):
        raise ValueError("Check model and score versions")
    return z


def credit(score):
    return {
        "attribution": score["credit"],
        "license": score["reuse"],
        "adaptation": score["changes"],
    }


def curves(z):
    p = z["disposition_score"]
    for key, row in p["profiles"].items():
        for j, (time, value) in enumerate(zip(row["hours"], row["ng_ml"], strict=True)):
            yield {
                "profile": key,
                "primary": int(row["primary"]),
                "substance": row["substance"],
                "hours": time,
                "mean_ng_ml": value,
                "structural_zero": int(j == 0 and row["structural_zero"]),
                **{
                    method + "_ng_ml": row["prediction"][method][j]
                    if method in row["prediction"]
                    else None
                    for method in p["primary"]["mean_normalized"]
                },
                "source": row["source"],
                "doi": row["article"],
                **credit(p),
            }


def scores(z):
    p = z["disposition_score"]
    for key, row in p["profiles"].items():
        schedule = z["disposition_lock"]["schedule"][
            key.removesuffix("_d3og").removesuffix("_paired")
        ]
        for method, fit in row["scores"].items():
            yield {
                "profile": key,
                "primary": int(row["primary"]),
                "substance": row["substance"],
                "method": method,
                "n": row["n"],
                "age_years": schedule["age"],
                "kg": schedule["kg"],
                "female_fraction": schedule["female_fraction"],
                "coadministered": int(row["coadministered"]),
                "end_h": row["hours"][-1],
                "auc_obs_ng_h_ml": row["observed"]["auc"],
                "auc_sim_ng_h_ml": fit["auc"],
                "peak_obs_ng_ml": row["observed"]["peak"],
                "peak_sim_ng_ml": fit["peak"],
                "mae_ng_ml": fit["mae"],
                "integrated_abs_ng_h_ml": fit["absolute_area"],
                "normalized_error_fraction": fit["normalized"],
                "source": row["source"],
                "doi": row["article"],
                **credit(p),
            }


def later(z):
    score = z["kinetic_score"]
    root = score["primary"]
    return {
        "people": root["n"],
        "draws": root["targets"],
        "doi": z["kinetic_lock"]["source"],
        **credit(score),
    }


def held(z):
    result = z["kinetic_score"]["primary"]
    for name, row in result["summary"].items():
        link = result["linkage"].get(name, {})
        yield {
            "rule": name,
            "mae_ng_ml": row["mae"],
            "bias_ng_ml": row["bias"],
            "rmse_ng_ml": row["rmse"],
            **{
                f"mae_{int(h * 60)}min_ng_ml": v
                for h, v in zip(
                    z["kinetic_score"]["target_hours"], row["mae_by_time"], strict=True
                )
            },
            "assignments": link.get("permutations"),
            "mean_assignment_mae_ng_ml": link.get("mean"),
            "at_most_observed": link.get("no_higher"),
            **later(z),
        }


def subsets(z):
    for key, row in z["kinetic_cases"]["observations"]["by_mask"].items():
        yield {
            "mask": key,
            **{f"use_{j * 30}min": (int(key) >> j) & 1 for j in range(5)},
            "mae_ng_ml": row["mae"],
            "bias_ng_ml": row["bias"],
            "analysis": "post hoc",
            **later(z),
        }


def intervals(z):
    q = z["kinetic_assay"]
    for rule, study in q["summary"].items():
        for band in ("latent", "measurement"):
            v = study[band]
            yield {
                "rule": rule,
                "band": band,
                "mass": 0.8,
                "below": v["below"],
                "inside": v["inside"],
                "above": v["above"],
                **{
                    metric + "_ng_ml": v[metric]
                    for metric in ("width", "interval_score", "mae", "bias")
                },
                "analysis": "post hoc",
                **later(z),
                "adaptation": q["changes"],
            }


TABLES = {
    "curves": curves,
    "scores": scores,
    "held": held,
    "subsets": subsets,
    "intervals": intervals,
}


def render(key):
    records = list(TABLES[key](read()))
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=list(records[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(records)
    return out.getvalue()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--csv", choices=list(TABLES), required=True)
    sys.stdout.write(render(cli.parse_args().csv))
