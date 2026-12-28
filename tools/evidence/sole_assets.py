"""Publish de-identified condition means and pointwise IQRs on the stance clock.

Schreiber & Moissenet, Figshare 7734767 v8 (CC BY 4.0). See SOLE_PATH.md.
The descriptive profiles include everyone eligible per foot and condition.
Prediction uses matched people only. Keep the two samples separate.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_sole_data.js"


PACED = HERE / "sole_paced_results.json"


def paced_profiles(folder):
    # Same screens and aggregation as the natural-speed profiles. No new
    # training or change to the locked C4/C5 prediction analysis.
    import sole_path_data as source
    from sole_path import plain, profile

    groups, counts, checks = source.extract(folder, conditions=("C3",))
    return plain(
        {
            "reference": dict(checks),
            "curves": {s + "C3": profile(groups["main", s, "C3"]) for s in source.SIDES},
            "screen": {s + "C3": dict(counts["main", s, "C3"]) for s in source.SIDES},
        }
    )


def render():
    source = json.loads((HERE / "sole_path_results.json").read_text(encoding="utf8"))
    paced = json.loads(PACED.read_text(encoding="utf8"))
    if set(paced["curves"]) != {"RC3", "LC3"} or len(source["curves"]) != 4:
        raise ValueError("Unexpected profile source")
    curves = {**source["curves"], **paced["curves"]}
    if set(curves) != {s + c for s in ("R", "L") for c in ("C3", "C4", "C5")}:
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
    cli.add_argument("--paced", type=Path, help="Rebuild C3 means from the public C3D archive")
    args = cli.parse_args()
    if args.paced:
        payload = (
            json.dumps(paced_profiles(args.paced), allow_nan=False, sort_keys=True, separators=(",", ":"))
            + "\n"
        )
        if args.check:
            if PACED.read_text(encoding="utf8") != payload:
                raise SystemExit("Paced means differ")
        else:
            PACED.write_text(payload, encoding="utf8")
    body = render()
    if args.check:
        if OUTPUT.read_text(encoding="utf8") != body:
            raise SystemExit("Embedded profiles differ")
    else:
        OUTPUT.write_text(body, encoding="utf8")
