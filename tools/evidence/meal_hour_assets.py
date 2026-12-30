"""Render a compact, private-input-free checkpoint module from locked summaries."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_hour_transfer as transfer
else:
    import meal_hour_transfer as transfer

m = transfer.m
EXT = "262aeda9134bc93688bb54cb1df360ddbfd0243025869a62e57ad29ff3143abb"
DEST = transfer.data.sim.ASSETS / "hwm_meal_hour_data.js"
SITES = ("brno", "duke", "hall", "bath")
SHOWN = ("residual", "decay", "signals")


def load():
    fit = transfer.frozen()
    reports = []
    for path, digest in [(m.DEV, transfer.DEV), (m.EXT, EXT)]:
        text = path.read_bytes()
        if sha256(text).hexdigest() != digest:
            raise ValueError("Different one-hour report")
        reports.append(json.loads(text))
    dev, ext = reports
    if (
        dev["plan"] != ext["plan"]
        or ext["plan"] != m.PLAN
        or ext["commit"] != transfer.LOCK
        or ext["fit"] != transfer.FIT
    ):
        raise ValueError("Different Brno model or plan")
    return fit, dev, ext


def render():
    fit, dev, ext = load()
    scores = {}
    names = {f"{k}_{c}" for k in SHOWN for c in ("30", "60")}
    for key in SITES:
        values = dev["all"] if key == "brno" else ext[key]["all"]
        methods = {
            k: {field: v[field] for field in ("mae", "coverage", "width")}
            for k, v in values["methods"].items()
            if k in names
        }
        scores[key] = {
            "people": values["people"],
            "meals": values["meals"],
            "methods": methods,
        }
    model = {
        k: fit[k]
        for k in ("plan", "observations", "target", "scale", "decay", "weights")
    }
    model["fit"] = transfer.FIT
    model["radius"] = {k: v for k, v in fit["radius"].items() if k in names}
    return (
        "// Derived from BUT CGM v1.0.0 (CC BY 4.0) and aggregate transfer tests.\n"
        "// Credit, changes, terms and methods in tools/evidence/MEAL_HOUR.md.\n"
        "globalThis.HWMStudio.MealHourData = "
        + json.dumps(
            {"model": model, "scores": scores},
            sort_keys=True,
            allow_nan=False,
            separators=(",", ":"),
        )
        + ";\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    result = render()
    if p.parse_args().check:
        if DEST.read_text(encoding="utf-8") != result:
            raise SystemExit("Rebuild the Brno checkpoint")
    else:
        DEST.write_text(result, encoding="utf-8")
