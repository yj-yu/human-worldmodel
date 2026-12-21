"""Score future meal pairs using personal, mismatched and frozen readouts."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_memory as m
    from . import meal_memory_plot as plot
    from . import meal_repeats_study as s
else:
    import meal_memory as m
    import meal_memory_plot as plot
    import meal_repeats_study as s

OUTPUT = Path(__file__).with_name("meal_memory_results.json")
LEVELS = ("mae", "at60", "at120")
PAIRS = (*LEVELS, "levelMAE", "level60", "level120", "meanGapMAE", "directionAgreement")


def collect(rows, pair):
    """Averaging by recipient makes a person with two logs count once."""
    by_id = defaultdict(list)
    for who, row in rows:
        by_id[who].append(row)
    fields = PAIRS if pair else LEVELS
    if len(by_id) < 2:
        raise ValueError("Too few recipients")
    losses = {}
    for key in rows[0][1]:
        losses[key] = np.array(
            [
                np.mean([trial[key] for trial in trials], axis=0)
                for trials in by_id.values()
            ]
        )
    scores = {
        k: dict(zip(fields, v.mean(axis=0), strict=True)) for k, v in losses.items()
    }
    comparisons = {}
    for name in ("adaptive", "scale"):
        changes = {}
        for ref in (
            "population",
            "other_" + name,
            "postHocEnsemble_" + name,
            "zero",
            "mean",
            "scale",
        ):
            if ref == name or ref not in scores:
                continue
            changes[ref] = {
                fields[j]: s.contrast(losses[name][:, j], losses[ref][:, j])
                for j in ((0, 3) if pair else (0,))
            }
        comparisons[name] = changes
    return {
        "people": len(by_id),
        "trials": len(rows),
        "metrics": scores,
        "minus": comparisons,
    }


def cross_person(logs, w, k):
    selected = [log for log in logs if len(log) >= k + 2]
    if len({rec.person for rec in selected}) < 5:
        raise ValueError("At least five distinct donors required")
    contributors = defaultdict(list)
    for log in selected:
        contributors[log.person].append(m.learn(log, k, w))
    for log in selected:
        obs = log.y[k : k + 2]
        self_pred = m.predict(log, k, w)
        answer = {name: m.score(v, obs) for name, v in self_pred.items()}
        for key in m.PARAMS:
            # Score each donor's own fit. Average over that donor's
            # sessions, then people. Exclude ALL sessions of recipient.
            others = []
            predictions = []
            for person, group in contributors.items():
                if log.person == person:
                    continue
                values = [log.x[k : k + 2] @ fit[key] for fit in group]
                results = [m.score(value, obs) for value in values]
                predictions.append(np.mean(values, axis=0))
                others.append(np.mean(results, axis=0))
            answer["other_" + key] = np.mean(others, axis=0)
            # Post hoc. Compare to averaging forecasts before taking the
            # loss. This competing reference has many more support meals.
            answer["postHocEnsemble_" + key] = m.score(
                np.mean(predictions, axis=0), obs
            )
        yield log.person, answer


def rolling(logs, w, pair):
    width = 2 if pair else 1
    for log in logs:
        for k in range(1, len(log) - width + 1):
            forecast = m.predict(log, k, w, pair=pair)
            obs = log.y[k : k + width]
            yield log.person, {name: m.score(v, obs) for name, v in forecast.items()}


def cohort(logs, w):
    result = {
        "records": len(logs),
        "people": len({log.person for log in logs}),
        "meals": sum(map(len, logs)),
    }
    for k in (3, 6):
        if len({log.person for log in logs if len(log) >= k + 2}) >= 5:
            result["after" + str(k)] = collect(list(cross_person(logs, w, k)), True)
    result["pairs"] = collect(list(rolling(logs, w, True)), True)
    result["levels"] = collect(list(rolling(logs, w, False)), False)
    return result


ASSET = m.f.ASSETS / "hwm_meal_memory_data.js"


def browser(doc):
    def summary(d):
        methods = ["population", "adaptive", "scale", "zero"]
        if "other_adaptive" in d["metrics"]:
            methods.append("other_adaptive")
        return {
            "people": d["people"],
            "trials": d["trials"],
            "mae": {k: d["metrics"][k]["mae"] for k in methods},
        }

    data = {
        "protocol": m.PROTOCOL,
        "primary": doc["brno"]["after3"]["minus"]["adaptive"]["other_adaptive"]["mae"],
    }
    for site in ("brno", "duke"):
        data[site] = {
            k: summary(doc[site][k]) for k in ("after3", "after6", "levels", "pairs")
        }
    return (
        "// Interstitial glucose error summaries. No personal histories. Rebuild with meal_memory_study.py.\n"
        "// Šaclová et al., BUT CGM 1.0.0, PhysioNet, CC BY 4.0. Cho et al., BIG IDEAs Lab 1.1.3, PhysioNet, ODC-By 1.0.\n"
        "// See tools/evidence/MEAL_MEMORY.md for attribution, limitations, and reproduction.\n"
        "(function(S){'use strict';S.MealMemoryData=Object.freeze("
        + json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ");})(globalThis.HWMStudio ||= {});\n"
    )


def args(check=True):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("duke", type=Path)
    if check:
        p.add_argument("--check", action="store_true")
        p.add_argument("--download", action="store_true")
    return p.parse_args()


def main():
    arg = args()
    w = m.frozen()
    data = {
        "protocol": m.PROTOCOL,
        "weightsFileDigest": m.BASE,
        "times": m.TIMES,
        "brno": cohort(m.brno(arg.brno, arg.download), w),
        "duke": cohort(m.big_ideas(arg.duke, arg.download), w),
    }
    results = s.rounded(data)
    s.write(
        OUTPUT,
        json.dumps(results, indent=2, sort_keys=True, allow_nan=False) + "\n",
        arg.check,
    )
    s.write(ASSET, browser(results), arg.check)
    s.write(plot.PLOT, plot.render(results), arg.check)
    for name in ("brno", "duke"):
        for test in ("after3", "after6", "pairs", "levels"):
            if test not in results[name]:
                continue
            doc = results[name][test]
            print(
                name,
                test,
                doc["people"],
                doc["trials"],
                {k: round(v["mae"], 3) for k, v in doc["metrics"].items()},
            )
    print(
        "Primary",
        results["brno"]["after3"]["minus"]["adaptive"]["other_adaptive"]["mae"],
    )


if __name__ == "__main__":
    main()
