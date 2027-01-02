"""Three aggregate-only downloads for the Chicago second-year audit.

All counts are participants. Entries overlap across periods and subgroup
definitions. Error is predicted minus observed. One percentage point is
one unit on the HbA1c percent scale. Unavailable cells remain blank.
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
PLAN = "4edb0d0c1a2ade0d8d6df695838209cea772b2e6"
FORECAST = "d0edc783d315986ad5c9ee344dce44bffbab70f8"
RESULT = "b445e5b9344f7284759d60057fd24781f0d9e555"
EXAMPLE = "bf8cb28529f6934d0b98c7136fa127d7c6cbd623"
SWAP = "6ff88ec73e36e838b478747ceb75b2e0efd8f7c5"
DIGEST = {
    "plan": "71e57669ec0726ef23d60d3971749eff657a455b7c24730239617f79c01a4da8",
    "lock": "498bc190005bed2c9f6f3647a85877b3425903bb7fd1bdf3836024819d3ec942",
    "score": "c172dd0cea8f9307d5c81660374f142599412de0c93dbbca2332e3751a138652",
    "cases": "3c15ee98755a140795471217d3dfdd44f0b4d6cdc6cdb9f284b778d79632bb57",
    "synthetic": "f8d12e71d50eb5b1ecb176d54c474684cb6185478cb09445acf8347988337f34",
    "linkage": "d079f0274628582259ddeed2e9d0170cf9e2a6bffe65e29cc7588f48532f4ef8",
}


def read():
    d = {}
    for key, h in DIGEST.items():
        raw = (HERE / f"cohort_chicago_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != h:
            raise ValueError(f"Review change in {key}")
        d[key] = json.loads(raw)
    if (
        d["lock"]["plan_sha256"] != DIGEST["plan"]
        or d["score"]["lock_sha256"] != DIGEST["lock"]
        or d["cases"]["score_sha256"] != DIGEST["score"]
        or d["score"]["plan_commit"] != PLAN
    ):
        raise ValueError("Check scoring sequence")
    return d


def source(d):
    return {
        "source_doi": d["plan"]["data"],
        "article_doi": d["plan"]["article"],
        "credit": d["plan"]["credit"],
    }


def visits(d):
    for j in (1, 2):
        q = d["score"][f"year{j}"]["complete"]
        generated = d["synthetic"][f"year{j}"]["error"]
        for k, m in {**q["models"], "example": generated["example"]}.items():
            methods = generated.get(k, {})
            yield {
                "year": j,
                "target_month": j * 12,
                "complete_n": q["n"],
                "method": k,
                "midpoint": "generated"
                if k == "example"
                else "observed"
                if k in ("latest", "two_labs", "update", "context")
                else "unused",
                "status": "posthoc" if k == "example" else "prespecified",
                "observed_hba1c_pct": q["observed_mean"],
                "forecast_hba1c_pct": m.get("mean", ""),
                "mae_pp": m["mae"],
                "rmse_pp": m.get("rmse", ""),
                "bias_pp": m.get("bias", ""),
                "median_absolute_error_pp": methods.get("median", ""),
                "p90_absolute_error_pp": methods.get("p90", ""),
                "within_0_5_pp_n": m["within"]
                if k == "example"
                else round(q["n"] * m["within_05"]),
                **source(d),
            }


def groups(d):
    for j in (1, 2):
        for k, r in d["score"][f"year{j}"]["strata"].items():
            delta = r["update_minus_entry"]
            yield {
                "year": j,
                "subgroup": k,
                "enrolled_n": r["baseline_n"],
                "complete_n": r["complete"],
                "entry_mae_pp": r["entry_mae"],
                "update_mae_pp": r["update_mae"],
                "latest_mae_pp": r["latest_mae"],
                "update_bias_pp": r["update_bias"],
                "coverage_fraction": r["coverage"],
                "update_minus_entry_mae_pp": delta["difference"],
                "paired_bootstrap_low_pp": delta["low"],
                "paired_bootstrap_high_pp": delta["high"],
                **source(d),
            }


def linkage(d):
    for key in ["complete", "available"]:
        for method, t in d["linkage"][key].items():
            for rule, r in t.items():
                yield {
                    "method": method,
                    "pool": key,
                    "pool_n": r["pool"],
                    "scored_n": r["scored"],
                    "block_rule": rule,
                    "nonempty_blocks": r["blocks"],
                    "moved_fraction": r["moved_fraction"],
                    "changed_value_fraction": r["different_reading_fraction"],
                    **{
                        f"scored_{k}_pp": r[k]
                        for k in (
                            "linked_mae",
                            "centroid_mae",
                            "shuffled_mae",
                            "shuffled_minus_linked",
                            "centroid_minus_linked",
                            "jensen",
                            "shuffle_sd",
                        )
                    },
                    "pool_excess_lower_bound_pp": r["low"],
                    "pool_excess_upper_bound_pp": r["high"],
                    "status": "posthoc",
                    **source(d),
                }


OUTPUT = {"visits": visits, "groups": groups, "linkage": linkage}


def render(key):
    rows = list(OUTPUT[key](read()))
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return out.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", choices=OUTPUT)
    args = parser.parse_args()
    if args.csv:
        sys.stdout.write(render(args.csv))
    else:
        for k in OUTPUT:
            print(k, len(render(k).splitlines()) - 1)
