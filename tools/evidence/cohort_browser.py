"""Build the compact offline simulator weights and trial evidence panel."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import cohort_cases as cases
from . import cohort_cells as cross
from . import cohort_dispersion as spread
from . import cohort_fasting_score as masked
from . import cohort_glucose as glucose
from . import cohort_korea_diagnostics as explore
from . import cohort_korea_score as korea
from . import cohort_local_order as local_scores
from . import cohort_order as ordering_scores
from . import cohort_pairing as pairing
from . import cohort_paths as challenge
from . import cohort_recalibration as cal
from . import cohort_renal_impact as kidney_impact
from . import cohort_renal_score as kidney
from . import cohort_score as score
from . import cohort_screening as selection
from . import cohort_subgroup_score as subgroup
from . import cohort_threshold_score as rate_scores
from . import cohort_urine_audit as urine
from . import cohort_validation as validation

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_trial_data.js"
)


def dispersion():
    """Post hoc simulations, kept separate from trial confidence limits."""
    study = spread.read()
    groups = {}
    for k, m in study["studies"].items():
        for key, contrast in m["contrasts"].items():
            a, b = key.split("-")
            groups.setdefault(key, []).append(
                {
                    "study": k,
                    "n": [m["n"][a], m["n"][b]],
                    "actual": contrast["observed"],
                    "paired": contrast["paired"],
                    "repeat": [
                        {
                            "low": v["q"][0],
                            "high": v["q"][2],
                            "outside": v["outside"],
                            "positive": v["above_zero"],
                            "tail": v["at_least_observed"],
                        }
                        for v in contrast["scenarios"].values()
                    ],
                }
            )
    return {
        "contrasts": groups,
        "draws": study["draws"],
        "sigma": study["sigma"],
        "stats": [
            {
                "outside": r["control"]["outside"],
                **{
                    k: [r["pairs"][k]["observed"], r["pairs"][k]["root_mean_variance"]]
                    for k in ["common", "between"]
                },
            }
            for r in study["summaries"].values()
        ],
    }


def fasting():
    """Package only the selected baseline scenarios and their transfer checks."""
    study = masked.read()
    q = masked.fit.model()
    method = study["selected"]
    if method != "a1c" or q["terms"][method] != ["a1c"]:
        raise ValueError("Review baseline inputs before changing the scenario")

    def stats(era):
        block = study["evaluations"][era]["weighted"]
        return {
            "n": block["n"],
            "coverage": block["scores"][method]["coverage"],
            "mae": {
                k: block["scores"][k]["mae"]
                for k in ("constant", "demographic", method, "profile")
            },
        }

    return {
        "model": method,
        "training": q["training"]["n"],
        "scale": q["scale"][method],
        "response": q["response"],
        "weights": q["weights"][method],
        "quantiles": q["quantiles"],
        "checks": {era: stats(era) for era in masked.PERIODS},
    }


def renal():
    """Publish full quantile weights and supported aggregate error summaries."""
    results = kidney.read()
    impact = kidney_impact.read()
    model = kidney.model.model()
    if not results["qualifies"] or model["terms"]["full"] != [
        "age",
        "age2",
        "female",
        "height",
        "bmi",
        "a1c",
        "duration",
        "log_bun",
        "positive_log_bun",
    ]:
        raise ValueError("Review masked renal scenarios before deployment")

    def period(era):
        meta = results["evaluations"][era]
        whole = meta["weighted"]
        check = whole["scores"]

        def values(block):
            data = block["scores"]["full"]
            return {
                "n": block["n"],
                **{k: data[k] for k in ("mae", "bias", "coverage", "width")},
            }

        return {
            "profile": check["profile"]["mae"],
            "bands": [
                {k: v[k] for k in ("n", "mae", "coverage")} if v else None
                for v in impact[era]["bands"]
            ],
            "propagation": {
                label: {
                    "n": a["n"],
                    "profile": a["profile"]["mae"],
                    "full": a["full"]["mae"],
                    "bias": a["full"]["bias"],
                }
                for label, a in (
                    ("overall", impact[era]["propagation"]["auc_relative_percent"]),
                    ("low", impact[era]["propagation"]["by_reference"]["below_60"]),
                )
            },
            "demographic": check["demographic"]["mae"],
            "groups": {
                k: values(v) for k, v in {"all": whole, **meta["groups"]}.items()
            },
        }

    return {
        "lower": impact["lower"],
        "response": model["response"],
        "scale": model["scale"],
        "reference": model["bun_reference"],
        "quantiles": model["quantiles"],
        "weights": model["weights"]["full"],
        "training": model["training"]["n"],
        "later": period("later"),
        "earlier": period("earlier"),
    }


def paths():
    """Only aggregate late errors, independent of interactive patient settings."""
    audit = challenge.read()
    what_if = pairing.read()
    if audit["passes"] or audit["area_check"]:
        raise ValueError("Review before changing the negative finding")
    panels = []
    for day, k in zip((5, 10, 15), challenge.PERIODS, strict=True):
        area = audit["checks"][k]["net"]
        both = audit["periods"][k]["methods"]["offset"]
        panels.append(
            {
                "day": day,
                "n": area["n"],
                "within": area["within"],
                "worst": area["worst"],
                "error": [both[str(t)]["mae"] for t in (180, 240)],
            }
        )
    main = audit["pooled"]["offset"]
    return {
        "areaCheck": audit["area_check"],
        "passes": audit["passes"],
        "panels": panels,
        "medians": main["median_curve_mae"],
        "group": audit["pooled"]["group"]["mae"],
        "conditional": main["mae"],
        "outside": main["outside"],
        "count": challenge.N * len(panels),
        "sensitivity": {k: what_if["pooled"][k] for k in challenge.CONTROLS},
    }


def levels():
    """Only aggregate errors and diagnostics. No forecasts, offsets or records."""
    primary = cal.archive()
    follow = cal.read()
    wet = urine.read()
    book = [i for q in wet["periods"].values() for i in q["intervals"].values()]
    c = follow["pooled"]

    def series(split):
        keys = ("constant", "anchor", "both")
        return {
            "curves": {k: split["rms_curve"][k] for k in keys},
            "mae": {k: split["all"][k]["mae"] for k in keys},
            "swap": split["another_input"],
        }

    return {
        "passes": primary["passes"],
        "hours": [
            {
                "hour": int(h),
                **{k: a["readings"]["both"][k] for k in ("n", "covered", "below")},
                "ratio": a["point"]["both"]["ratio"],
                "before": a["point"]["prior"]["mae"],
                "after": a["point"]["both"]["mae"],
            }
            for h, a in primary["by_hour"].items()
        ],
        "models": {
            k: [primary["point"][k][q] for q in ("rms_log", "mae")]
            for k in ("prior", "early", "latest", "both", "scale6", "healthy6")
        },
        "share": c["last_share"],
        "local": {
            k: series(split) for k, split in {"all": c, **follow["periods"]}.items()
        },
        "urine": {
            "usable": wet["eligible_for_mass_validation"],
            "pairs": sum(q["n"] - 1 for q in book),
            "row": sum(q["row_matches"] for q in book),
            "formulas": sum(q["formula_count"] for q in book),
        },
    }


def ordering():
    """Only aggregate ordering and calibration checks from the public study."""
    primary = ordering_scores.read()["analysis"]["primary"]
    local = local_scores.read()

    def columns(source, local_result, key):
        return [source[k][key] for k in ("early", "scale6", "latest", "both")] + [
            local_result["fixed"][key]
        ]

    def row(source, local_result):
        return {k: columns(source, local_result, k) for k in ("brier", "concordance")}

    return {
        "all": row(primary["pooled"], local["pooled"]["all"]),
        "hours": {
            k: row(z, local["pooled"]["hours"][k])
            for k, z in primary["by_hour"].items()
        },
        "periods": {
            k: row(z, local["periods"][k]["all"]) for k, z in primary["periods"].items()
        },
        "high": primary["calibration"]["both"][-1],
    }


def cells():
    """Only supported cell flags and aggregate gaps, never observed cell means."""
    record = cross.read()
    seed = str(cross.SEEDS[0])

    def detail(scope):
        data = record[scope]
        return {
            "n": data["n"],
            "retained": [
                name for t in data["support"].values() for name in t["retained"]
            ],
            "three": len(data["support"]["age_sex_group"]["retained"]),
            "weight": data["support"]["age_sex_group"]["weight"],
            "errors": {m: row["main"]["mae"] for m, row in data["seeds"][seed].items()},
            "terms": data["seeds"][seed]["joint"]["main"]["terms"],
        }

    main = record["pooled_errors"][seed]
    return {
        "exam": detail("exam"),
        "fasting": detail("fasting"),
        "errors": {m: row["main"]["mae"] for m, row in main.items()},
        "terms": main["joint"]["main"]["terms"],
    }


def screening():
    """Protocol clauses and aggregate survey contrasts, with no person rows."""
    result = selection.read()

    def checks(branch):
        table = result[branch]
        first = table[str(selection.SEEDS[0])]
        return {
            "n": table["n"],
            "rates": {
                k: [
                    v["observed_pct"],
                    v["models"]["joint"]["pass_pct"],
                    v["models"]["rounded"]["pass_pct"],
                    v["models"]["joint"]["lo"],
                    v["models"]["joint"]["hi"],
                ]
                for k, v in first["studies"].items()
            },
            "mae": {
                k: [table[str(seed)]["scores"][k]["mae"] for seed in selection.SEEDS]
                for k in ("joint", "rounded", "empirical")
            },
        }

    return {
        "presets": {
            k: {"bounds": v, "open_bmi": k in selection.s.OPEN}
            for k, v in selection.s.PRESETS.items()
        },
        "checks": {k: checks(k) for k in ("fasting", "exam")},
    }


def responders():
    """Historical rate checks and two Korean trials stay separate.

    Percentages at the strict thresholds are study summaries. All comparisons
    here come from fixed recruitment and cannot be changed by editing a person.
    """
    earlier = rate_scores.score(rate_scores.read())
    historical = rate_scores.locked()
    new = korea.archive()
    korea_pred = korea.locked()
    diagnostics = explore.archive()
    if new != korea.score(new["observed"]) or earlier != json.loads(
        rate_scores.OUT.read_bytes()
    ):
        raise ValueError("Stale responder summaries")
    if (
        not diagnostics["exploratory"]
        or diagnostics["score_sha256"] != explore.SCORE_SHA
    ):
        raise ValueError("Review the exploratory supplement")

    def trial(y, x):
        rows = {}
        controls = {r["control"] for r in x.values()}
        if len(controls) != 1:
            raise ValueError("Inconsistent control rates")
        common = 100 * controls.pop()
        for d, method in x.items():
            rows[d] = [100 * method[k] for k in korea.METHODS]
        return {"observed": y, "predicted": {"control": [common] * 3, **rows}}

    designs = {}
    for k, r in earlier["observed"].items():
        n = {("control" if d == "0" else d): v["n"] for d, v in r["arms"].items()}
        y = {
            ("control" if d == "0" else d): 100 * v["fraction"]
            for d, v in r["arms"].items()
        }
        arms = historical["studies"][k]
        x = {
            d: {"control": v["primary"]["control"], **v["primary"]["active"]}
            for d, v in arms.items()
        }
        designs[k] = {"n": n, "week": r["week"], "original": {"7.0": trial(y, x)}}

    p = new["primary"]
    for k, study in new["observed"].items():
        active = korea_pred["studies"][k]["primary"]["active"]
        t = {"n": study["n"], "week": 24, "pmid": study["pmid"]}
        for branch in korea.BRANCHES[:2]:
            t[branch] = {}
            for level in korea.LEVELS:
                y = {
                    d: float(v)
                    for d, v in study["rates"][level]["printed_percent"].items()
                }
                x = {d: r["rates"][level][branch] for d, r in active.items()}
                t[branch][level] = trial(y, x)
        t["continuous"] = {
            d: {
                u: [
                    p["continuous"][k][d][u]["linked"]["predicted"],
                    v["differences"][d]["estimate"],
                    *v["differences"][d]["ci95"],
                ]
                for u, v in study.items()
                if u in ("a1c", "fpg")
            }
            for d in active
        }
        designs[k] = t

    groups = {}
    for name, row in diagnostics["subgroup_pp"].items():
        groups[name] = {
            "rows": [
                [
                    c["pooled"]["predicted"],
                    v["estimate"],
                    *v["ci95"],
                    v["active"],
                    v["control"],
                ]
                for c, v in zip(row["cells"], diagnostics["s3"][name], strict=True)
            ],
            "range": row["allocation_range"],
        }
    for d, r in new["a1c_strata"][korea.src.LIM].items():
        groups["a1c" + d] = {
            "rows": [[r[k]["predicted"], r[k]["observed"]] for k in ("lower", "upper")]
        }

    four = earlier["scenarios"]["primary"]

    order = [korea.src.LEE, korea.src.LIM]
    if (
        set(new["observed"]) != set(order)
        or korea.METHODS != ("linked", "mean", "independent")
        or korea.BRANCHES[:2] != ("original", "trained")
        or p["decision"]["training_improved"]
        or four["decision"]["consistent"]
    ):
        raise ValueError(
            "Review responder legends and conclusions before updating the studio"
        )

    def summary(study):
        return [study["arms"]["mae"], *[study["gaps"][m]["mae"] for m in korea.METHODS]]

    return {
        "designs": designs,
        "korea": order,
        "earlier": [
            four["summary"]["linked"]["arms"]["mae"],
            *[four["summary"][m]["contrast"]["mae"] for m in korea.METHODS],
        ],
        "omitCheck": four["decision"]["consistent"],
        "later": {
            level: {
                b: summary(p[level]["summary"][b]["overall"])
                for b in korea.BRANCHES[:2]
            }
            for level in korea.LEVELS
        },
        "passed": p["decision"]["training_improved"],
        "groups": groups,
        "center": {
            d: {k: x["predicted"] for k, x in r["arm_change"].items()}
            for d, r in diagnostics["lim_location_percent"].items()
        },
        "max": diagnostics["max_expected_band_percent"],
    }


def followup():
    """Include only cross-validated errors, fixed study aggregates and refits."""
    import hashlib

    from human_worldmodel.trials import followup as visit

    from . import cohort_safepak_score as audit

    raw = audit.FILE.read_bytes()
    if (
        hashlib.sha256(raw).hexdigest()
        != "7abd9b3fbb0a3a56b4f6791213d229d0baa243ac718c118e49191c9f87514e4d"
    ):
        raise ValueError("SAFE-PAK comparison has changed")
    study = json.loads(raw)
    model = json.loads(visit.FILE.read_bytes())
    brief = study["post_hoc"]["sensitivity"]["all_18"]

    def summary(paired, learned):
        if model["sha256"] != study["sha256"]:
            raise ValueError("Different SAFE-PAK source")
        rows = {}
        for arm in ("usual", "active"):
            v = paired["a1c"][arm]
            errors = {k: q["mae"] for k, q in v["models"].items()}
            fit = learned["cells"][arm]
            if fit["n"] != v["n"]:
                raise ValueError("Mismatched SAFE-PAK subsets")
            rows[arm] = {
                "n": v["n"],
                **errors,
                **{k: q["mae"] for k, q in fit["models"].items()},
            }
        return rows

    checks = {
        "all": summary(study["paired"], study["both_visits"]),
        "sensitivity": summary(brief["followup"], brief["learned"]),
    }
    for name, v in checks.items():
        if (
            v["active"]["n"] != model[name]["active"]
            or sum(arm["n"] for arm in v.values()) != model[name]["n"]
        ):
            raise ValueError("Training count mismatch")
    return {
        "model": model,
        "bounds": visit.BOUNDS,
        "week12": visit.VISIT_RANGE,
        "validation": checks,
        "main": study["primary"],
        "groups": study["gradients"],
        "contrast": study["visits"]["24"]["a1c"]["contrast"],
        "rechecked": brief["contrast"]["contrast"],
    }


def build():
    generator = validation.verify()
    survey = validation.load()
    predictions = score.locked()
    results = score.score(score.read())
    if results != json.loads(score.OUT.read_bytes()):
        raise ValueError("Stale HbA1c comparison")
    paired = glucose.score(glucose.read(None))
    if paired != json.loads(glucose.OUT.read_bytes()):
        raise ValueError("Stale glucose data")
    examples = json.loads(cases.OUT.read_bytes())
    within = subgroup.score()
    if within != json.loads(subgroup.OUT.read_bytes()):
        raise ValueError("Stale subgroup analysis")
    studies = []
    for k, spec in score.b.STUDIES.items():
        row = results["observed"][k]
        for mg in spec.arms:
            m = str(mg)
            actual = results["step"] if spec.stepped else results["primary"][k][m]
            fc = predictions["studies"][k]["arms"][m]
            sugar = paired["rows"].get(k, {}).get(m)
            pair = [row["arms"][i] for i in ["0", m]]
            studies.append(
                {
                    "study": k,
                    "weeks": spec.weeks,
                    "mg": mg,
                    "step": spec.stepped,
                    "observed": actual["truth"],
                    "predicted": fc["predicted"]["matched"],
                    "mean": row["type"] == "MEAN",
                    "n": [o["n"] for o in pair],
                    "changes": [o["change"] for o in pair],
                    "fpg": [sugar["observed_mg_dl"], sugar["predicted_mg_dl"]]
                    if sugar
                    else None,
                }
            )
    cal = results["calibration"]
    q = survey["blocks"]["fast"]["correlations"]["a1c/fpg"]
    return {
        "generator": generator,
        "trials": studies,
        "responders": responders(),
        "dispersion": dispersion(),
        "fasting": fasting(),
        "renal": renal(),
        "followup": followup(),
        "paths": paths(),
        "levels": levels(),
        "screening": screening(),
        "cells": cells(),
        "ordering": ordering(),
        "within": {
            "rows": [{k: v for k, v in r.items() if k != "y"} for r in within["rows"]],
            "scores": within["all"],
            "sensitivity": {k: v["gradient"] for k, v in within["at_least_20"].items()},
        },
        "lock": score.LOCK,
        "checks": {
            "survey": {
                "count": survey["n"],
                "fasting": survey["fasting"],
                "errors": survey["scores"],
                "association": [q["observed"], q["joint"]],
                "included": {
                    key: list(data["groups"]) for key, data in survey["blocks"].items()
                },
            },
            "scores": results["summary"],
            "calibration": [cal["before"]["matched"]["mae"], cal["after"]["mae"]],
            "range": results["bootstrap"]["figure"]["p025_p975"],
            "glucose": paired["summary"]["model"]["mae"],
            "largest": examples["replay"]["expanded"]["error"],
            "postMeal": examples["contrasts"]["10"]["ppg"],
        },
    }


def render():
    return (
        "// Generated by tools/evidence/cohort_browser.py. Aggregate parameters and published arm summaries only.\n"
        "(globalThis.HWMStudio ||= {}).TrialData = "
        + json.dumps(
            build(), ensure_ascii=False, allow_nan=False, separators=(",", ":")
        )
        + ";\n"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    body = render()
    if args.write:
        ASSET.write_text(body)
    if ASSET.read_text() != body:
        raise ValueError("Out of date virtual cohort data")
    print(ASSET.name, len(body.encode()))


if __name__ == "__main__":
    main()
