"""Score the locked external forecast. No record or case prediction is exported.

Research use under the REDU noncommercial terms. See the plan in
commit 51749793, published before the first access to the endpoint values.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import cohort_addenda as study
from . import cohort_addenda_metrics as metrics
from . import cohort_addenda_source as src
from . import cohort_safepak_visits as visits

LOCK_COMMIT = "51749793d675cfa5e4c0aa6f1d3fe0f34be55b99"
SCORE = Path(__file__).with_name("cohort_addenda_score.json")
OUTCOME = {
    410: "HbA1c_pos",
    394: "Glicose_pos",
    414: "HbA1cdelta",
    242: "Dif_HbA1c",
    302: "FastingbloodglucosemgdLdelta",
    241: "Dif_Glicose",
}


def read_pairs(x, c):
    endpoints = {}
    checks = {}
    for k, j, refs, bounds in (
        ("a1c", 410, (414, 242), visits.BOUNDS[0]),
        ("fpg", 394, (302, 241), visits.BOUNDS[1]),
    ):
        y = c[j].copy()
        lo, hi = bounds
        out = (y < lo) | (y > hi)
        diff = y - x[k]
        record = {
            "missing": int(np.isnan(y).sum()),
            "invalid": int(out.sum()),
            "checks": {},
        }
        for p in refs:
            selected = np.isfinite(diff) & np.isfinite(c[p])
            change = diff[selected]
            flag = c[p][selected]
            record["checks"][OUTCOME[p]] = {
                "available": int(selected.sum()),
                "post_minus_pre": int((np.abs(change - flag) <= 0.01 + 1.0e-10).sum()),
                "pre_minus_post": int((np.abs(change + flag) <= 0.01 + 1.0e-10).sum()),
            }
        y[out] = np.nan
        endpoints[k] = y
        checks[k] = record
    return endpoints, checks


def evaluate(trial, training):
    x, f, doc = study.run(trial, training)
    study.check(doc)
    end, checks = read_pairs(x, src._columns(trial, OUTCOME))
    result = metrics.score(x, f, end)
    return {
        "release": src.DOI,
        "license": doc["license"],
        "credit": doc["credit"].replace(
            "pretreatment measurements", "paired measurements"
        ),
        "plan_commit": LOCK_COMMIT,
        "prediction_file_sha256": hashlib.sha256(study.LOCK.read_bytes()).hexdigest(),
        "checks": checks,
        "bootstrap": {"draws": metrics.DRAWS, "seed": metrics.SEED},
        "primary": "a1c.dapagliflozin.mae_differences.kinetics-common",
        "results": result,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("trial", type=Path)
    cli.add_argument("training", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    score = evaluate(args.trial, args.training)
    if args.write:
        with SCORE.open("x") as f:
            f.write(
                json.dumps(score, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
            )
    elif score != json.loads(SCORE.read_bytes()):
        raise ValueError("Aggregate scores changed")
    print(score["checks"])
    for endpoint, summary in score["results"].items():
        for a in study.fit.ARMS:
            d = summary[a]
            print(
                endpoint,
                a,
                d["n"],
                d["mean_change"],
                {k: v["mae"] for k, v in d["models"].items()},
            )
    print(
        score["results"]["a1c"]["dapagliflozin"]["mae_differences"]["kinetics-common"]
    )


if __name__ == "__main__":
    main()
