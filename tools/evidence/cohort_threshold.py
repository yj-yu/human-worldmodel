"""Recreate response-rate predictions from the frozen study inputs only.

No endpoint observations, registry fetches or participant rows needed.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator, parallel, threshold

from . import cohort_forecast as f
from . import cohort_score as prior

OUT = Path(__file__).with_suffix(".json")
PLAN = "139274d8d16d7d9eaf46fb95cb59c5ae4b5f6dad"
SELECT = {"NCT01193218": 1, "NCT01370005": 3, "NCT03351478": 7, "NCT04233801": 1}
LIMIT = 7.0
SCENARIOS = {
    "primary": (0.0, parallel.REFERENCE_SD),
    "exact": (0.0, 0.0),
    "narrow": (0.0, 0.3),
    "wide": (0.0, 1.0),
    "fall": (-0.2, parallel.REFERENCE_SD),
    "rise": (0.2, parallel.REFERENCE_SD),
}
ALTERNATIVES = ("replication", "pooled", "measured")
METHODS = ("linked", "mean", "independent", "figure", "null")


def predict(b, d, w, case):
    drift, sd = SCENARIOS.get(case, SCENARIOS["primary"])
    if case not in SCENARIOS and case not in ALTERNATIVES:
        raise ValueError("Unplanned sensitivity")
    settings = {"limit": LIMIT, "drift": drift, "sd": sd, "weights": w}
    rates = threshold.compare(b, d, **settings)
    constant = threshold.compare(b, np.full(len(b), -0.71), **settings)
    return {
        "control": rates["control"],
        "active": {
            **{k: rates[k] for k in ("linked", "mean", "independent")},
            "figure": constant["linked"],
            "null": rates["control"],
        },
        "only_active": rates["only_active"],
        "only_control": rates["only_control"],
    }


def freeze():
    source = prior.locked()
    if (
        source["candidates"] != f.N
        or source["seed"] != f.SEED
        or not set(SELECT) <= set(source["fixed"])
    ):
        raise ValueError("Study set or generator changed")
    f.survey.verify()
    forecasts = {k: {} for k in SELECT}
    for run in ("matched", *ALTERNATIVES):
        seed = f.SEED + (run == "replication")
        q = generator.generate(
            f.N, seed=seed, mode="pooled" if run == "pooled" else "joint"
        )
        states = f.models(q, extra=run == "measured")
        for k in SELECT:
            spec = f.b.STUDIES[k]
            if spec.stepped:
                raise ValueError("Only fixed regimens")
            w = f.match(q, f.eligible(q, k), source["baseline"][k]["targets"])
            p = states["metformin" if spec.metformin else "none"][
                "measured" if run == "measured" else "base"
            ]
            for dose in spec.arms:
                arm = source["studies"][k]["arms"][str(dose)]
                expected = (
                    arm["replication"]
                    if run == "replication"
                    else arm["predicted"][run]
                )
                d = f.simulate(p, spec, dose)["delta_a1c"]
                if abs(float(w @ d) - expected) > 5.1e-9:
                    raise ValueError(
                        f"Changed continuous forecast for {k}, {dose} mg, {run}"
                    )
                entry = forecasts[k].setdefault(str(dose), {})
                for case in SCENARIOS if run == "matched" else (run,):
                    entry[case] = predict(q["a1c"], d, w, case)
    return {
        "plan": PLAN,
        "original": prior.LOCK,
        "original_sha256": prior.DIGEST,
        "candidate_seed": f.SEED,
        "candidates": f.N,
        "cutoff": LIMIT,
        "comparison": "<",
        "rate_unit": "fraction",
        "scenarios": {k: {"drift": d, "sd": s} for k, (d, s) in SCENARIOS.items()},
        "sensitivities": list(ALTERNATIVES),
        "studies": forecasts,
    }


def read():
    return json.loads(OUT.read_bytes())


def same(entry, archive):
    if isinstance(entry, dict):
        return (
            isinstance(archive, dict)
            and entry.keys() == archive.keys()
            and all(same(x, archive[k]) for k, x in entry.items())
        )
    if isinstance(entry, float):
        return isinstance(archive, float) and abs(entry - archive) <= 2e-10
    return type(entry) is type(archive) and entry == archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    forecasts = freeze()
    if args.write:
        with OUT.open("x", encoding="utf-8") as stream:
            json.dump(forecasts, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    if not same(forecasts, read()):
        raise SystemExit("Forecast changed")
    print("Verified all four synthetic trials and seven active contrasts.")


if __name__ == "__main__":
    main()
