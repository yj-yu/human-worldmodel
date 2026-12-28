"""Ship only frozen pressure-path means, weights and external cohort errors.

Use the paired LU training profiles, separate from the all-eligible references
in sole_assets. The browser does not refit on BR or on day-state variables.
"""

from __future__ import annotations

import argparse
import json

if __package__:
    from .pressure_paper import HERE, METHODS, SIDES, SIZES, load
else:
    from pressure_paper import HERE, METHODS, SIDES, SIZES, load

OUTPUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_sole_predict_data.js"


def path(points):
    if len(points) != 81 or not all(len(p) == 2 for p in points):
        raise ValueError("Expect 10–90% stance with two coordinates")
    return [[round(v, 6) for v in p] for p in points]


def parameters(data, side):
    slow = data["repeat_model"]["parameters"]["screened"][side]
    fast = data["path_model"]["sides"][side]
    br_slow = data["repeat_results"]["scores"]["screened"][side]
    br_fast = data["transfer_results"]["scores"][side]["main"]
    expected = {k: {m: br_slow["budgets"][k]["models"][m]["expected"] for m in METHODS} for k in SIZES}
    loss = {m: br_fast["errors"]["fit" if m == "fixed" else m]["loss"] for m in METHODS if m != "adaptive"}
    return {
        "slow": {
            "n": slow["people"],
            "external": br_slow["people"],
            "comfortable": path(slow["comfortable"]),
            "target": path(slow["slower"]),
            "fixed": slow["fixed"],
            "adaptive": slow["adaptive"],
            "errors": expected,
        },
        "fast": {
            "n": fast["people"],
            "external": br_fast["people"],
            "comfortable": path(fast["comfortable"]),
            "target": path(fast["fast"]),
            "fixed": fast["alpha"],
            "errors": loss,
        },
    }


def render():
    report = load()
    payload = {s: parameters(report, s) for s in SIDES}
    return (
        "// Mean paths and transfer scores. Schreiber & Moissenet 2019, Fukuchi et al. 2018. CC BY 4.0. See tools/evidence/SOLE_REPEAT.md.\n"
        "(globalThis.HWMStudio ||= {}).SolePredictData = "
        + json.dumps(payload, allow_nan=False, separators=(",", ":"), sort_keys=True)
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if render() != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("Update " + OUTPUT.name)
    else:
        OUTPUT.write_text(render(), encoding="utf-8")
