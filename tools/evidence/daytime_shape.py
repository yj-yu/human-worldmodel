"""Check glucose/insulin shape compatibility at the reported Gibbs window.

This is an exploratory response to the results, separate from the locked
meal comparison. No response from this family is used in its own fit.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess

if __package__:
    from . import daytime_study as ds
else:
    import daytime_study as ds


OUT = ds.HERE / "daytime_shape_results.json"


def observed():
    data = {r["analyte"]: r for r in ds.table() if r["arm"] == "gibbs_lo"}

    def ratio(row):
        return float(row["night_mean"]) / float(row["day_mean"])

    return {key: ratio(row) for key, row in data.items()}


def weight(j, retention):
    """The insulin increment after step m retains j further complete steps."""
    if j < 0 or int(j) != j or not 0 < retention < 1:
        raise ValueError("Step or retention outside range")
    return (1 - retention**j) / (1 - retention) + 0.5 * retention**j


def envelope(v, length, retention, share, gain):
    if not 0 < v < length or not 0 <= share <= 1 or not gain > 0:
        raise ValueError("Invalid bound")
    return gain * (1 - share) * weight(v, retention) / weight(length - 1, retention)


def continuous(rho, b, tail, decay=0.12):
    """Necessary late area under nonnegative glucose excursions."""
    if rho <= 0 or tail <= 0 or not 0 <= b < 1 or decay <= 0:
        raise ValueError("Invalid kernel parameter")
    return max(0, 1 - rho * (1 + b) / ((1 - b) * (-math.expm1(-decay * tail))))


def infer(design, variant):
    arms = design["arms"]
    rows = ds.observations(arms)
    by_arm = {a[0]: i for i, a in enumerate(arms)}
    grid = {}
    for run in design["scores"]:
        sim = run["simulations"].copy()
        if variant != "plan":
            for code, prediction in zip(design["keys"], run["replays"], strict=True):
                sim[by_arm[code]] = prediction[variant]
        grid[run["action"], run["release"]] = {
            k: ds.contrast(*v) for k, v in ds.pairs(arms, sim)
        }
    curves, folds = ds.predict(rows, grid)
    out = {}
    for method in ("shipped", "both"):
        scores = ds.score(rows, curves[method])
        out[method] = {
            "held_out_pair": {
                key: {a: curves[method][key, a] for a in ds.ANALYTES}
                for key in design["keys"]
            },
            "family": {k: scores[k]["families"]["Gibbs 2015"] for k in ds.GROUPS},
            "all": {k: scores[k]["mae"] for k in ds.GROUPS},
        }
    return {**out, "folds": {name: r["both"] for name, r in folds.items()}}


def bounds(design):
    targets = observed()
    # First match both means, then try the hypothetical null for insulin.
    glucose = targets["glucose"]
    insulin = targets["insulin"]
    rho = insulin / glucose
    pairs = [run["details"] for run in design["scores"]]

    def q(d, n):
        return (n["insulin"] / n["total"]) / (d["insulin"] / d["total"])

    def gain(d, n):
        return n["discrete"]["ratio"] / d["discrete"]["ratio"]

    minimum = min(gain(*row) for row in pairs)
    ratios = [q(*row) for row in pairs]
    ds_areas = []
    for j, dt in enumerate(design["durations"]):
        largest = max(n["discrete"]["tail"][j] for _, n in pairs)
        floor = envelope(dt, 120, design["R"], largest, minimum)
        ds_areas.append(
            {
                "minutes": dt,
                "max_input_tail": largest,
                "grid_lower_bound": floor,
                "insulin_ratio_if_glucose_matched": glucose * floor,
                "need_input_tail": max(
                    0, 1 - rho / envelope(dt, 120, design["R"], 0, minimum)
                ),
                "max_glucose_tail": max(n["tail"][j] for _, n in pairs),
                "min_continuous_tail": [
                    continuous(rho, b, dt) for b in (0, 0.165, 0.22)
                ],
                "min_continuous_tail_flat_insulin": continuous(1 / glucose, 0.22, dt),
            }
        )
    reference = next(
        r for r in design["scores"] if (r["action"], r["release"]) == ds.ORIGINAL
    )
    return {
        "n": len(pairs),
        "observed": targets,
        "target": rho,
        "equal_insulin_target": 1 / glucose,
        "simulation_range": [min(ratios), max(ratios)],
        "retention": design["R"],
        "minimum_gain": minimum,
        "late": ds_areas,
        "max_kernel_relative": max(r["relative"] for pair in pairs for r in pair),
        "max_abs_insulin_balance": max(r["stages"] for pair in pairs for r in pair),
        "max_abs_grid_identity": max(
            r["discrete"]["identity"] for pair in pairs for r in pair
        ),
        "shipped": reference["details"],
        "grid": [
            {
                "a": run["action"],
                "b": run["release"],
                "q": q(*run["details"]),
                "gain": gain(*run["details"]),
                "night_input_tail": run["details"][1]["discrete"]["tail"],
                "night_glucose_tail": run["details"][1]["tail"],
            }
            for run in design["scores"]
        ],
    }


def analyze(design):
    return {
        "replays": {k: infer(design, k) for k in ("plan", "two", "gi", "both")},
        "shape": bounds(design),
    }


def run():
    data = json.loads(
        subprocess.check_output(
            ["node", str(ds.HERE / "daytime_shape.cjs")], timeout=130
        )
    )
    return analyze(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    res = run()
    for k in ("max_abs_insulin_balance", "max_abs_grid_identity"):
        if res["shape"][k] >= 1.0e-8:
            raise ValueError(k)
        res["shape"][k] = "<1e-8"
    out = json.dumps(ds.clean(res), indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUT.read_text() != out:
            raise SystemExit("The shape check changed")
    else:
        OUT.write_text(out)
    print(
        "insulin-to-glucose area ratio",
        res["shape"]["target"],
        res["shape"]["simulation_range"],
    )


if __name__ == "__main__":
    main()
