"""Offline, aggregate liquid-order experiment for the Studio."""

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_liquid_data.js"


def render():
    report = json.loads((HERE / "liquid_order_results.json").read_text(encoding="utf8"))
    out = {"minutes": report["minutes"], "control": report["first"]["control"]}
    for key in ("first", "second"):
        row = report[key]
        d = row["fixed"]
        out[key] = {
            "profile": row["profile"],
            "glucose": row["glucose"],
            "insulin": row["insulin"],
            "scale": row["fullFit"]["scale"],
            "choices": d["choices"],
            "score": d["glucose"],
            "otherScores": {k: d[k]["mae"] for k in ["insulin", "glucoseDifference"]},
            "diagonal": row["free"]["diagonal"],
        }
    return (
        "// Group means and held-load scores. See tools/evidence/LIQUID_ORDER.md.\n"
        "(globalThis.HWMStudio ||= {}).LiquidData = "
        + json.dumps(out, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--check", action="store_true")
    if a.parse_args().check:
        if DEST.read_text(encoding="utf8") != render():
            raise SystemExit("Outdated liquid-order asset")
    else:
        DEST.write_text(render(), encoding="utf8")
