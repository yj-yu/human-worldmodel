"""Compare learning one scalar from absolute losses on meals and differences."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import dual_cgm as sensor
    from . import dual_cgm_data as data
    from . import meal_objective as m
    from . import meal_objective_verify as verify
    from . import meal_repeats as repeat
    from . import meal_repeats_data as train
    from .dual_cgm_study import native, text
else:
    import dual_cgm as sensor
    import dual_cgm_data as data
    import meal_objective as m
    import meal_objective_verify as verify
    import meal_repeats as repeat
    import meal_repeats_data as train
    from dual_cgm_study import native, text

PLAN = "58567a13a3f8b277f71d2aa6e97455112f329b14"
OUTPUT = Path(__file__).with_name("meal_objective_results.json")


def reconcile(results):
    """The earlier reports use the very same means, pairs and fixed models."""
    old = json.loads(OUTPUT.with_name("meal_repeats_results.json").read_text())[
        "results"
    ]
    dual = json.loads(OUTPUT.with_name("dual_cgm_results.json").read_text())["scores"]
    for task, t in (("meal", "levelMAE"), ("contrast", "mae")):
        for k in ("mean", "copy", "shrink", "zero"):
            for name, x in results.items():
                if name in ("same", "switched"):
                    expected = dual[task][k][name]
                elif task == "meal" and k == "zero":
                    continue
                else:
                    entry = old["hallTransferred" if name == "hall" else name]
                    expected = entry["metrics"][k][t]
                if abs(x["mae"][k][task] - expected) > 1e-7:
                    raise ArithmeticError(
                        f"Prior analysis differs in {name} {k} {task}"
                    )


def run(wu, hall, archive):
    x, rice, _, _ = train.wu(wu)
    p = m.plain(x)
    panels = {
        "wu": p,
        "rice": m.plain(rice, rice=True),
        "hall": m.plain(train.hall(hall)[0]),
    }
    paired = m.devices(data.load(archive)[0])
    panels["switched"] = paired.crossed()
    panels["same"] = paired
    full = verify.refit(p)
    nested = np.stack([verify.refit(p.exclude(i)) for i in range(len(x))])
    regularized = np.array([fit["shrink"][0] for fit in repeat.train(x)])
    if abs(sensor.ALPHA - repeat.fit(x)["shrink"][0]) > 1e-12:
        raise ValueError("Different training release")
    out = {}
    for k, panel in panels.items():
        verify.verify_draws(panel)
        n = len(panel.pool)
        if k in ("wu", "rice"):
            slopes, shrink = nested, regularized
        else:
            slopes, shrink = np.tile(full, (n, 1)), np.full(n, sensor.ALPHA)
        out[k] = m.evaluate(panel, slopes, shrink)
    reconcile(out)
    return native(
        {
            "plan": PLAN,
            "releases": [train.CGM_SHA256, train.transfer.S6, data.SHA],
            "weights": dict(zip(m.SLOPES, full, strict=True)),
            "nestedRange": dict(
                zip(
                    m.SLOPES,
                    np.stack([nested.min(axis=0), nested.max(axis=0)], axis=1),
                    strict=True,
                )
            ),
            "draws": m.N,
            "seed": m.SEED,
            "weightSeed": m.REWEIGHT,
            "forecastChecks": verify.browser(paired, full),
            "panels": out,
            "switchedSensitivity": m.influence(panels["switched"], full, nested),
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("wu", "hall", "cgmacros"):
        parser.add_argument(name, type=Path)
    g = parser.add_mutually_exclusive_group()
    g.add_argument("--write", action="store_true")
    g.add_argument("--check", action="store_true")
    args = parser.parse_args()
    r = run(args.wu, args.hall, args.cgmacros)
    raw = text(r)
    if args.write:
        OUTPUT.write_text(raw, encoding="utf-8")
    elif args.check:
        if raw != OUTPUT.read_text(encoding="utf-8"):
            raise ValueError("Stale aggregate")
    else:
        print(raw)
    print(r["weights"], r["panels"]["switched"]["objective"])


if __name__ == "__main__":
    main()
