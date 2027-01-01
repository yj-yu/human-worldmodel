"""Score frozen response rates against four posted secondary outcomes."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

import numpy as np

from . import cohort_baselines as b
from . import cohort_score as prior
from . import cohort_threshold as t
from .exposure_train import simplify

LOCK = "ab63423e09072797cd15e353042b74306545e66d"
DIGEST = "9067899a7bc58bf3d474437cfa6162823ef079b98e97b1c834a3b9a93ebd719f"
OUT = Path(__file__).with_suffix(".json")
COUNTS = "NCT01370005"
POPULATION = {
    "NCT01193218": "Full analysis set",
    COUNTS: "Full analysis set, baseline HbA1c at least 7%, non-completers counted as failures",
    "NCT03351478": "All randomized participants, missing at week 26 counted as non-response",
    "NCT04233801": "Modified ITT with treatment, baseline and at least one on-treatment HbA1c",
}


def locked():
    raw = t.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Threshold predictions changed")
    result = json.loads(raw)
    if (
        result["plan"] != t.PLAN
        or result["original_sha256"] != prior.DIGEST
        or tuple(result["studies"]) != tuple(t.SELECT)
    ):
        raise ValueError("Changed threshold protocol")
    return result


def extract(k, x):
    if k not in t.SELECT:
        raise ValueError("Trial outside the plan")
    spec = b.STUDIES[k]
    expected = "participants" if k == COUNTS else "percentage of participants"
    content = (x["title"] + " " + x.get("description", "")).replace("\\", "").lower()
    if (
        x["type"] != "SECONDARY"
        or x["reportingStatus"] != "POSTED"
        or x["paramType"] != "NUMBER"
        or x["unitOfMeasure"].lower() != expected
        or not re.search(rf"\b{spec.weeks}\b", x["timeFrame"])
        or not re.search(r"hba1c[^%]{0,30}<\s*7(?:\.0)?%", content)
        or not x["populationDescription"]
    ):
        raise ValueError("Unexpected threshold outcome metadata")
    groups = {
        m: b.single(r["id"] for r in x["groups"] if r["title"] == title)
        for m, title in prior.GROUPS[k].items()
    }
    if set(groups) != {0, *spec.arms} or len(set(groups.values())) != len(groups):
        raise ValueError("Unexpected group")
    cat = b.single(b.single(x["classes"])["categories"])
    den = b.single(x["denoms"])
    if cat.get("title") or den["units"] != "Participants":
        raise ValueError("Unexpected denominator or category")
    arms = {}
    for m, g in groups.items():
        n = int(b.single(row["value"] for row in den["counts"] if row["groupId"] == g))
        result = b.single(r for r in cat["measurements"] if r["groupId"] == g)
        value = result["value"]
        if n <= 0 or not re.fullmatch(
            r"\d+" if k == COUNTS else r"\d+(?:\.\d+)?", value
        ):
            raise ValueError("Unexpected count or rate")
        rate = int(value) / n if k == COUNTS else float(value) / 100
        if not 0 <= rate <= 1:
            raise ValueError("Rate out of range")
        arm = {"title": prior.GROUPS[k][m], "n": n, "printed": value, "fraction": rate}
        if "lowerLimit" in result or "upperLimit" in result:
            lo, hi = float(result["lowerLimit"]), float(result["upperLimit"])
            if not (
                k != COUNTS
                and x["dispersionType"] == "95% Confidence Interval"
                and 0 <= lo <= 100 * rate <= hi <= 100
            ):
                raise ValueError("Unexpected confidence limits")
            arm["printed_95_percent"] = [lo, hi]
        arms[str(m)] = arm
    return {
        "index": t.SELECT[k],
        "week": spec.weeks,
        "unit": expected,
        "population": POPULATION[k],
        "arms": arms,
    }


def read(folder=None):
    locked()
    if folder is None:
        archive = json.loads(OUT.read_bytes())
        if archive["lock"] != LOCK or archive["forecast_sha256"] != DIGEST:
            raise ValueError("Unexpected score archive")
        return archive["observed"]
    return {
        k: extract(
            k, b.record(folder, k)["outcomeMeasuresModule"]["outcomeMeasures"][i]
        )
        for k, i in t.SELECT.items()
    }


def errors(studies, obs, method, scenario):
    """Use percentage points throughout. Count each control once."""
    rows = {}
    for k, doses in studies.items():
        arms = obs[k]["arms"]
        if set(arms) != {"0", *doses}:
            raise ValueError("Missing trial arm")
        o = arms["0"]["fraction"]
        controls = {v[scenario]["control"] for v in doses.values()}
        c = b.single(controls)
        rows[k] = {"control": 100 * (c - o), "contrasts": {}}
        for dose, forecasts in doses.items():
            actual = arms[dose]["fraction"]
            active = forecasts[scenario]["active"][method]
            predicted_gap = 100 * (active - c)
            observed_gap = 100 * (actual - o)
            rows[k]["contrasts"][dose] = {
                "observed": observed_gap,
                "predicted": predicted_gap,
                "error": predicted_gap - observed_gap,
                "active": 100 * (active - actual),
            }
    return rows


def stats(vectors):
    groups = [np.asarray(x, dtype=float) for x in vectors]
    return {
        "mae": np.mean([np.abs(x).mean() for x in groups]),
        "bias": np.mean([x.mean() for x in groups]),
        "rmse": np.sqrt(np.mean([(x * x).mean() for x in groups])),
    }


def metrics(rows):
    active = {
        k: [z["active"] for z in row["contrasts"].values()] for k, row in rows.items()
    }
    contrasts = {
        k: [z["error"] for z in row["contrasts"].values()] for k, row in rows.items()
    }
    return {
        "contrast": stats(contrasts.values()),
        "arms": stats([[row["control"], *active[k]] for k, row in rows.items()]),
        "active": stats(active.values()),
        "control": stats([[row["control"]] for row in rows.values()]),
        "drop_mae": {
            k: stats(v for j, v in contrasts.items() if j != k)["mae"] for k in rows
        },
    }


def decision(scores):
    a = scores["linked"]
    controls = ("mean", "independent")
    differences = {
        v: {
            "all": a["contrast"]["mae"] - scores[v]["contrast"]["mae"],
            **{k: x - scores[v]["drop_mae"][k] for k, x in a["drop_mae"].items()},
        }
        for v in controls
    }
    return {
        "mae_change": differences,
        "consistent": all(x < 0 for d in differences.values() for x in d.values()),
    }


def score(obs):
    studies = locked()["studies"]
    if set(obs) != set(studies):
        raise ValueError("Missing or unplanned study")
    summaries = {}
    for key in (*t.SCENARIOS, *t.ALTERNATIVES):
        summary = {m: metrics(errors(studies, obs, m, key)) for m in t.METHODS}
        summaries[key] = {"summary": summary, "decision": decision(summary)}
    cases = {m: errors(studies, obs, m, "primary") for m in t.METHODS}
    reps = errors(studies, obs, "linked", "replication")
    largest = max(
        abs(r["predicted"] - reps[k]["contrasts"][d]["predicted"])
        for k, z in cases["linked"].items()
        for d, r in z["contrasts"].items()
    )
    return {
        "lock": LOCK,
        "forecast_sha256": DIGEST,
        "sources": {k: b.src.HASHES["trials"][k + ".json"] for k in t.SELECT},
        "observed": obs,
        "comparison_unit": "percentage points",
        "primary": simplify(cases, 9),
        "scenarios": simplify(summaries, 9),
        "max_gap_seed_change": round(largest, 9),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--folder", type=Path)
    args = parser.parse_args()
    if args.write and not args.folder:
        parser.error("Supply the pinned trial records to score")
    result = score(read(args.folder))
    if args.write:
        with OUT.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, allow_nan=False, indent=2, ensure_ascii=False)
            stream.write("\n")
    if json.loads(OUT.read_bytes()) != result:
        raise SystemExit("Threshold comparison changed")
    print(
        "Verified threshold score. Consistent MAE improvement:",
        result["scenarios"]["primary"]["decision"]["consistent"],
    )


if __name__ == "__main__":
    main()
