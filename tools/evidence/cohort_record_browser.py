"""Publish compact, offline trial summaries for the records and exposure panels.

No participant measurements, prediction records or linking keys are included.
Do not release the program in place of the cited data and their reuse terms.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import cohort_addenda as addenda
from . import cohort_addenda_cases as diagnostics
from . import cohort_addenda_score as external
from . import cohort_chicago as chicago
from . import cohort_chicago_cases as cases
from . import cohort_chicago_example as example
from . import cohort_chicago_linkage as linkage
from . import cohort_chicago_score as score
from . import cohort_chicago_synthetic as generated
from .cohort_chicago_metrics import SCORED
from .exposure_train import simplify

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_trial_record_data.js"
)


def _comparison(a):
    return [a[k] for k in ("difference", "low", "high")]


def _care(d, scenario):
    all_data = d["complete"]
    scores = all_data["models"]
    ci = all_data["mae_differences"]
    n = all_data["n"]
    # 0 eligible, 1 complete, 2 entry, 3 update, 4 latest, 5 bias,
    # 6 coverage, 7-9 update minus entry and its paired interval.
    rows = {
        "all": [
            d["n"],
            n,
            scores["entry"]["mae"],
            scores["update"]["mae"],
            scores["latest"]["mae"],
            scores["update"]["bias"],
            all_data["coverage"],
            *_comparison(ci["update-entry"]),
        ]
    }
    rows.update(
        {
            name: [
                v["baseline_n"],
                v["complete"],
                v["entry_mae"],
                v["update_mae"],
                v["latest_mae"],
                v["update_bias"],
                v["coverage"],
                *_comparison(v["update_minus_entry"]),
            ]
            for name, v in d["strata"].items()
        }
    )
    return simplify(
        {
            "n": n,
            "illustration": scenario["error"],
            "simulated": {k: _comparison(v) for k, v in scenario["contrasts"].items()},
            "rows": rows,
            "mae": {k: scores[k]["mae"] for k in SCORED},
            "relative": {k: _comparison(q) for k, q in ci.items()},
            "gaps": {k: _comparison(q) for k, q in d["incremental_error_gaps"].items()},
            "radius": all_data["mean_radius"],
            "mean": all_data["observed_mean"],
            "within": {
                k: round(scores[k]["within_05"] * n)
                for k in ("entry", "latest", "update")
            },
        },
        5,
    )


def _drug(locked, post):
    result = {}
    for key, d in locked["results"].items():
        by = {}
        for arm in addenda.fit.ARMS:
            group = d[arm]
            more = post["diagnostics"][key][arm]
            by[arm] = {
                "n": group["n"],
                "observed": group["mean_change"],
                "methods": {
                    name: [
                        est["mean_change"],
                        est["mae"],
                        est["rmse"],
                        more["pilot"][name]["variance"],
                        more["pilot"][name]["loo_mae"],
                    ]
                    for name, est in group["models"].items()
                },
                "added": {k: _comparison(v) for k, v in more["added_loss"].items()},
                "paired": {
                    k: _comparison(v) for k, v in group["mae_differences"].items()
                },
            }
        result[key] = by
    return simplify(result, 6)


def _links():
    data = json.loads(linkage.FILE.read_bytes())
    # Linkage is conditional on the fixed second-year cohort, independent
    # of the selected audit slice. Never include any within-block records.
    checks = {}
    for name, rows in data["complete"].items():
        model = {}
        for label, row in rows.items():
            limits = data["available"][name][label]
            model[label] = [
                row[k]
                for k in (
                    "blocks",
                    "linked_mae",
                    "shuffled_mae",
                    "centroid_mae",
                    "different_reading_fraction",
                    "shuffle_sd",
                )
            ] + [limits["low"], limits["high"]]
        checks[name] = model
    return checks


def build():
    trial = json.loads(chicago.LOCK.read_bytes())
    doc = json.loads(score.FILE.read_bytes())
    extra = json.loads(cases.FILE.read_bytes())
    illustrative = json.loads(example.FILE.read_bytes())
    check = json.loads(generated.FILE.read_bytes())
    test = json.loads(external.SCORE.read_bytes())
    diagnostics_data = json.loads(diagnostics.FILE.read_bytes())
    return {
        "care": {
            "source": doc["source"],
            "credit": doc["credit"],
            "study": "10.1001/jamanetworkopen.2023.33629",
            "fit": trial["illustration_only"],
            "midpoint": illustrative["coef"],
            "example": illustrative["n"],
            "training": trial["training_periods"],
            "linkage": _links(),
            "months18": trial["forecast_periods"],
            "bounds": extra["missing_bounds"]["entry"],
            "contrasts": [
                extra["publication"][k]["program_minus_usual"]
                for k in ("year1", "year2", "pooled")
            ],
            "year1": _care(doc["year1"], check["year1"]),
            "year2": _care(doc["year2"], check["year2"]),
        },
        "drug": {
            "source": test["release"],
            "credit": test["credit"],
            "license": test["license"],
            "study": addenda.REFERENCES["substudy"],
            "pk": addenda.REFERENCES["PKPD"],
            "reference": _drug(test, diagnostics_data),
            "offset": diagnostics_data["diagnostics"]["a1c"]["dapagliflozin"][
                "integrated_attribution"
            ],
            "target": test["results"]["a1c"]["dapagliflozin"]["threshold"][
                "integrated"
            ],
        },
    }


def render():
    s = json.dumps(build(), ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return (
        "// Generated by tools/evidence/cohort_record_browser.py. Attribution in care and drug.\n"
        f"(globalThis.HWMStudio ||= {{}}).TrialRecordData = {s};\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    data = render()
    if cli.parse_args().write:
        ASSET.write_text(data)
    if ASSET.read_text() != data:
        raise ValueError("Rebuild the trial record data")
    print(len(data.encode()), "bytes of aggregate data and first-year coefficients")
