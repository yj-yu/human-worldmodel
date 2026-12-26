"""Publish aggregate moments, control errors and observed dispersion only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_blood_data.js"


def stored():
    r = json.loads((HERE / "blood_response_results.json").read_bytes())
    missing = json.loads((HERE / "blood_missing_results.json").read_bytes())
    subsets = missing["primary"]["subsets"]
    if (
        any(missing[k] != r[k] for k in ("markers", "times", "penalty"))
        or missing["sources"]["sugar"] != r["source"]["sugar"]
        or r["primary"]["n"] != missing["primary"]["n"]
        or [entry["mask"] for entry in subsets] != list(range(16))
    ):
        raise ValueError("Inconsistent partial response reference")
    moments = r["training"]
    source = moments["model"]
    if source["n"] != r["primary"]["n"] or source["anchor"] != 0:
        raise ValueError("Inconsistent response reference")

    def score(row):
        return {
            "n": row["n"],
            "mae": [
                row["joint"]["mae"],
                *(
                    row["markers"][k]["mae"]
                    for k in r["markers"]
                    if k in row["markers"]
                ),
            ],
            "vs": row["joint"]["vs"],
        }

    return {
        "source": {
            k: v.removeprefix("https://doi.org/") for k, v in r["source"].items()
        },
        "plan": r["plan"],
        "markers": r["markers"],
        "penalty": r["penalty"],
        "credit": "A. Ahmadi, SUGAR v1, 10.6084/m9.figshare.24978102.v1 (CC BY 4.0), transformed to aggregate moments and scores. Isaksen et al., 10.18710/KRYLXN (CC0 1.0), transfer scores.",
        "stats": {
            "n": source["n"],
            "center": source["center"],
            "common": source["common"],
            "covX": moments["cov_x"],
            "covXY": moments["cov_xy"],
        },
        "cuts": moments["early_log_percentiles"],
        "errors": [r["primary"]["markers"][k]["error_band"] for k in r["markers"]],
        "subsets": [{"mae": row["mae"], "errors": row["errors"]} for row in subsets],
        "scores": {
            key: score(row)
            for key, row in {
                "primary": r["primary"],
                "transfer": r["transfer"],
                **r["filtration"],
            }.items()
        },
    }


def render() -> str:
    data = json.dumps(stored(), separators=(",", ":"), allow_nan=False)
    return (
        "/* Aggregate 75 g OGTT reanalysis. Build with tools/evidence/blood_assets.py. */\n"
        "(globalThis.HWMStudio ||= {}).BloodData = " + data + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if DEST.read_text(encoding="utf-8") != render():
            raise SystemExit("Stale OGTT response asset")
    else:
        DEST.write_text(render(), encoding="utf-8")
