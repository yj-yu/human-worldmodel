"""Compare locked Korean designs to week-24 aggregate clinical endpoints."""

from __future__ import annotations

import argparse
import json
import re
from hashlib import sha256
from pathlib import Path

from . import cohort_korea as model
from . import cohort_korea_outcomes as data
from . import cohort_korea_sources as src
from .cohort_threshold_score import stats
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "031c2b1a0d93f39be702677d06145f6a4b7087cf"
DIGEST = "1b9cafd3f0e029f5640cfe15fbb1f18707161cd60411cdc1affecd295f9a7150"
BRANCHES = ("original", "trained", "shifts", "scale")
METHODS = ("linked", "mean", "independent")
ARMS = ("control", *data.DOSES)
LEVELS = ("7.0", "6.5")


def locked():
    raw = model.OUT.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("The two-study forecast changed")
    x = json.loads(raw)
    if (
        x["plan"] != model.c.PLAN
        or x["week"] != 24
        or x["comparison"] != "<"
        or x["rate_unit"] != "fraction"
        or x["baseline_sources"] != src.HASHES
        or tuple(x["studies"]) != tuple(src.PAPERS)
    ):
        raise ValueError("Unexpected forecasts or study design")
    return x


def validate(obs, pred):
    if set(obs) != set(src.PAPERS):
        raise ValueError("Missing or unplanned Korean trial")
    for k, (pmc, pmid, doi, _) in src.PAPERS.items():
        study = obs[k]
        if (
            study["week"] != 24
            or (study["pmc"], study["pmid"], study["doi"]) != (pmc, pmid, doi)
            or set(study["rates"]) != set(LEVELS)
            or set(study["n"]) != set(ARMS)
            or any(type(n) is not int or n <= 0 for n in study["n"].values())
            or sum(study["n"].values()) != pred["inputs"][k]["n"]
        ):
            raise ValueError("Unexpected comparison, source or analysis set")
        for level in LEVELS:
            numbers = study["rates"][level]["printed_percent"]
            precision = 1 if k == src.LEE else 2
            if set(numbers) != set(ARMS) or any(
                not re.fullmatch(r"[0-9]+\.[0-9]{" + str(precision) + "}", v)
                or not 0 <= float(v) <= 100
                for v in numbers.values()
            ):
                raise ValueError("Unexpected printed percentage")
        if study["rates"] != data.rates(k):
            raise ValueError("Unverified transcription")
        for unit in ("a1c", "fpg"):
            effects = study[unit]["differences"]
            if set(effects) != set(data.DOSES):
                raise ValueError("Missing adjusted comparison")
            for effect in effects.values():
                data.difference(effect["estimate"], *effect["ci95"])
    if obs[src.LIM]["a1c_strata"] != data.STRATA or "a1c_strata" in obs[src.LEE]:
        raise ValueError("Unexpected A1c strata")


def pair(forecast, observed):
    return {"predicted": forecast, "observed": observed, "error": forecast - observed}


def rate_errors(active, study, level, branch, method):
    numeric = study["rates"][level]["printed_percent"]
    p = {d: active[d]["rates"][level][branch] for d in data.DOSES}
    controls = {r["control"] for r in p.values()}
    if len(controls) != 1:
        raise ValueError("Expected a single common control")
    c = controls.pop()
    ref = float(numeric["control"])
    arms = {"control": pair(100 * c, ref)}
    gaps = {}
    for d in data.DOSES:
        treated = float(numeric[d])
        forecast = 100 * p[d][method]
        arms[d] = pair(forecast, treated)
        gaps[d] = pair(forecast - 100 * c, treated - ref)
    return {"arms": arms, "gaps": gaps}


def rates(studies, obs, level, branch, case):
    rows = {}
    for k, trial in studies.items():
        active = trial[case]["active"]
        rows[k] = {m: rate_errors(active, obs[k], level, branch, m) for m in METHODS}

    def metrics(keys):
        # One vote per study. The control contributes once to its arm score.
        def summarize(m, field, arms):
            return stats([[rows[k][m][field][d]["error"] for d in arms] for k in keys])

        return {
            "arms": summarize("linked", "arms", ARMS),
            "active": summarize("linked", "arms", data.DOSES),
            "control": summarize("linked", "arms", ["control"]),
            "gaps": {m: summarize(m, "gaps", data.DOSES) for m in METHODS},
        }

    return {**{k: metrics([k]) for k in studies}, "overall": metrics(studies)}, rows


def decide(scores):
    original, trained = (scores[m] for m in BRANCHES[:2])
    deltas = {
        k: trained[k]["arms"]["mae"] - original[k]["arms"]["mae"] for k in original
    }
    gap = (
        trained["overall"]["gaps"]["linked"]["mae"]
        - original["overall"]["gaps"]["linked"]["mae"]
    )
    linkage = {
        branch: all(
            scores[branch][k]["gaps"]["linked"]["mae"]
            < scores[branch][k]["gaps"][m]["mae"]
            for k in src.PAPERS
            for m in METHODS[1:]
        )
        for branch in BRANCHES[:2]
    }
    return {
        "arm_mae_change": deltas,
        "gap_mae_change": gap,
        "training_improved": bool(gap <= 0 and all(deltas[k] < 0 for k in src.PAPERS)),
        "linkage_consistent": linkage,
    }


def effects(studies, obs, case):
    comparisons = {"a1c": ("linked", "constant", "null"), "fpg": ("linked",)}
    rows = {}
    for k, trial in studies.items():
        rows[k] = {}
        for d in data.DOSES:
            active = trial[case]["active"][d]
            rows[k][d] = {}
            for unit, methods in comparisons.items():
                value = obs[k][unit]["differences"][d]["estimate"]
                options = {
                    "linked": active["delta_" + unit],
                    "constant": -0.71,
                    "null": 0.0,
                }
                rows[k][d][unit] = {m: pair(options[m], value) for m in methods}
    summary = {
        u: {
            m: stats(
                [[v[u][m]["error"] for v in group.values()] for group in rows.values()]
            )
            for m in methods
        }
        for u, methods in comparisons.items()
    }
    return summary, rows


def a1c_strata(pred, obs):
    rows = {}
    for d in data.DOSES:
        trial = pred[src.LIM]["primary"]["active"][d]["a1c_strata"]
        result = obs[src.LIM]["a1c_strata"]
        row = {
            s: pair(trial[s]["change"], result[s]["differences"][d])
            for s in ("lower", "upper")
        }
        row["upper_minus_lower"] = pair(
            row["upper"]["predicted"] - row["lower"]["predicted"],
            row["upper"]["observed"] - row["lower"]["observed"],
        )
        rows[d] = row
    return {src.LIM: rows}


def score(obs):
    x = locked()
    validate(obs, x)
    studies = x["studies"]
    main = {}
    variants = {}
    for case in model.VARIANTS:
        continuous, details = effects(studies, obs, case)
        variants[case] = {"continuous": continuous}
        if case == "primary":
            main["continuous"] = details
        for level in LEVELS:
            summaries = {}
            results = {}
            for branch in BRANCHES:
                summaries[branch], results[branch] = rates(
                    studies, obs, level, branch, case
                )
            if case == "primary":
                main[level] = {
                    "summary": summaries,
                    "study_errors": {
                        b: {k: r["linked"] for k, r in results[b].items()}
                        for b in BRANCHES[:2]
                    },
                }
                if level == "7.0":
                    main["decision"] = decide(summaries)
            else:
                variants[case][level] = {
                    b: summaries[b]["overall"] for b in BRANCHES[:2]
                }
    return simplify(
        {
            "lock": LOCK,
            "forecast_sha256": DIGEST,
            "figure_sha256": {k: v for k, (_, v) in data.IMAGES.items()},
            "units": {
                "rates": "percentage points of participants",
                "a1c": "percentage points of HbA1c",
                "fpg": "mg/dL",
            },
            "error": "prediction minus observed",
            "observed": obs,
            "primary": main,
            "a1c_strata": a1c_strata(studies, obs),
            "summary": variants,
        },
        9,
    )


def archive():
    return json.loads(OUT.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if (args.download or args.write) and args.folder is None:
        parser.error("Provide a source folder outside the checkout")
    obs = (
        data.extract(args.folder, download=args.download)
        if args.folder
        else archive()["observed"]
    )
    result = score(obs)
    if args.write:
        with OUT.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, indent=2, ensure_ascii=False, allow_nan=False)
            stream.write("\n")
    if archive() != result:
        raise SystemExit("Korean endpoint comparison changed")
    print("Reproduced both 24-week trial comparisons.")
    print(result["primary"]["decision"])


if __name__ == "__main__":
    main()
