"""Publish de-identified condition means and pointwise IQRs on the stance clock.

Schreiber & Moissenet, Figshare 7734767 v8 (CC BY 4.0). See SOLE_PATH.md.
These profiles and the separately registered prediction model use different
cohorts. This module publishes only the descriptive profiles.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_sole_data.js"


def render():
    source = json.loads((HERE / "sole_path_results.json").read_text(encoding="utf8"))
    curves = source["curves"]
    if set(curves) != {"RC4", "RC5", "LC4", "LC5"}:
        raise ValueError("Unexpected condition set")
    for key, row in curves.items():
        if row["people"] < 5 or set(row) != {
            "people",
            "passes",
            "speed",
            "span",
            "seconds",
            "forward",
            "medial",
            "propulsion",
            "inward",
            "vertical",
        }:
            raise ValueError("Expected aggregate profiles " + key)
        for field in ("forward", "medial", "propulsion", "inward", "vertical"):
            if list(map(len, row[field])) != [81] * 3:
                raise ValueError("Expected mean and quartiles on 10–90% of stance")
    packed = json.dumps(curves, allow_nan=False, sort_keys=True, separators=(",", ":"))
    return (
        "// Schreiber & Moissenet, Figshare 7734767 v8, CC BY 4.0. See tools/evidence/SOLE_PATH.md.\n"
        "(globalThis.HWMStudio ||= {}).SoleData = " + packed + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    body = render()
    if args.check:
        if OUTPUT.read_text(encoding="utf8") != body:
            raise SystemExit("Embedded profiles differ")
    else:
        OUTPUT.write_text(body, encoding="utf8")
