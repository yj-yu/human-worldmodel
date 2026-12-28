"""Publish only fixed aggregate summaries for the two study endpoints."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_meal_breaks_data.js"


def render():
    data = json.loads((HERE / "meal_breaks_results.json").read_text())
    summary = {"n": data["people"]}
    for key in ("insulin", "glucose"):
        endpoint = data["endpoints"][key]
        if endpoint["excluded"] or endpoint["n"] != data["people"]:
            raise ValueError("Revisit the compact study labels")
        m = endpoint["metrics"]
        summary[key] = {k: m[k] for k in ("observed_percent", "model_percent", "calibrated_minus_mean")}
    return (
        "// Derived from Peddie et al. 2021, S1 Data, CC BY 4.0. See tools/evidence/MEAL_BREAKS.md.\n"
        + "(globalThis.HWMStudio ||= {}).MealBreakEvidence = "
        + json.dumps(summary, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = render()
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Regenerate breaks data")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
