"""Ship locked Brno coefficients and aggregate performance only."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256

if __package__:
    from . import meal_day_transfer as transfer
else:
    import meal_day_transfer as transfer

m = transfer.model
EXT = "b930780806e335ac3ea9cfa10176ce27ba033bf76d14ba07bf2c028f9b0ff60a"
DEST = transfer.hour.data.sim.ASSETS / "hwm_meal_day_data.js"


def load():
    fit = transfer.frozen()
    dev = json.loads(m.DEV.read_bytes())
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != EXT:
        raise ValueError("Changed Duke history results")
    ext = json.loads(raw)
    if (
        dev["plan"] != m.PLAN
        or ext["plan"] != m.PLAN
        or ext["commit"] != transfer.LOCK
        or ext["fit"] != transfer.FIT
        or ext["internal"] != transfer.DEV
        or ext["prior"] != transfer.hour.FIT
    ):
        raise ValueError("Unmatched one-hour baseline or context model")
    return fit, dev, ext


def render():
    fit, dev, ext = load()
    fields = (
        "plan",
        "issue",
        "minimum",
        "minutes_per_bin",
        "window",
        "weights",
        "radius",
        "clip",
        "normal",
        "floor",
        "fixed",
    )
    model = {k: fit[k] for k in fields}
    model["fit"] = transfer.FIT
    samples = {}
    for key, report in (("brno", dev), ("duke", ext)):
        r = report["all"]
        samples[key] = {
            "people": r["people"],
            "meals": r["meals"],
            "methods": {
                k: v for k, v in r["methods"].items() if k not in ("zero", "return")
            },
        }
    return (
        "// Changed and analyzed BUT CGM (CC BY 4.0) and BIG IDEAs Lab (ODC-By 1.0).\n"
        "// Sources, licenses and transformations in tools/evidence/MEAL_DAY.md.\n"
        "globalThis.HWMStudio.MealDayData = "
        + json.dumps(
            {"model": model, "scores": samples},
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        + ";\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    result = render()
    if p.parse_args().check:
        if DEST.read_text(encoding="utf-8") != result:
            raise SystemExit("Regenerate the preceding-day module")
    else:
        DEST.write_text(result, encoding="utf-8")
