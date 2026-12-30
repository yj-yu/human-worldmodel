"""Package the Brno prior and aggregate, same-clock evaluations for the browser."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_next_clock as clock
else:
    import meal_next_clock as clock

m = clock.m
CLOCK = "048c0a735af07a7a2ed2c20f12ae5d99ae001a3350721c282188f7f826c4abe5"
DEST = m.ROOT.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_meal_next_data.js"


def load():
    fit, dev, ext = clock.frozen()
    raw = clock.DEST.read_bytes()
    if sha256(raw).hexdigest() != CLOCK:
        raise ValueError("Cross-device audit changed")
    more = json.loads(raw)
    if more["plan"] != clock.PLAN or more["transfer"] != clock.EXT:
        raise ValueError("Unmatched supplementary study")
    return fit, dev, ext, more


def initial(dev, ext):
    def accepted(key, strict=False):
        first = dev["all"]["paired"][key]["mae"]["difference"]
        second = ext["duke"]["all"]["paired"][key]["mae"]["interval"][1]
        return (first < 0 if strict else first <= 0) and second < 0

    if accepted("local_vs_hold") and accepted("local_vs_pooled"):
        return "local"
    return "pooled" if accepted("pooled_vs_hold", True) else "hold"


def render():
    fit, dev, ext, _ = load()
    studies = {}
    for name, result in (("brno", dev["all"]), ("duke", ext["duke"]["all"])):
        studies[name] = {
            "people": result["people"],
            "meals": result["series"],
            "methods": {
                k: {
                    metric: result["methods"][k][metric]
                    for metric in ("mae", "coverage", "width", "point_mae")
                }
                for k in m.METHODS
            },
        }
    check = ext["shanghai"]["T1DM"]["meter"]
    data = {
        "model": {**fit, "fit": clock.transfer.FIT},
        "initial": initial(dev, ext),
        "scores": studies,
        "device": {
            "people": check["people"],
            "checks": check["checks"],
            "sensor": check["vs_hold"]["local"]["sensor"]["difference"],
            "meter": check["vs_hold"]["local"]["meter"]["difference"],
        },
    }
    return (
        "// Derived from BUT CGM and Shanghai (CC BY 4.0) and BIG IDEAs Lab (ODC-By 1.0).\n"
        "// See tools/evidence/MEAL_NEXT.md for credit and measurement limitations.\n"
        "globalThis.HWMStudio.MealNextData = "
        + json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    output = render()
    if cli.parse_args().check:
        if DEST.read_text(encoding="utf-8") != output:
            raise SystemExit("Regenerate one-step comparisons")
    else:
        DEST.write_text(output, encoding="utf-8")
