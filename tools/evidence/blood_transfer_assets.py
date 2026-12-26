"""Embed aggregate OGTT error moments for disjoint reference comparisons."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEST = (
    HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_blood_transfer_data.js"
)


def render():
    raw = json.loads((HERE / "blood_transfer_results.json").read_bytes())
    data = {
        "plan": raw["plan"],
        "credit": (
            "Derived summary scores. A. Ahmadi, SUGAR v1 (CC BY 4.0), "
            "Isaksen et al. (CC0 1.0) and Edinburgh et al. (Bath rest)."
        ),
        "sources": {
            k: v.removeprefix("https://doi.org/") for k, v in raw["sources"].items()
        },
        "k": raw["k"],
        "routes": {
            route: {
                "train": row["source_n"],
                "n": row["target_n"],
                "errors": row["errors"],
            }
            for route, row in raw["routes"].items()
        },
    }
    payload = json.dumps(data, allow_nan=False, separators=(",", ":"))
    return (
        "/* Rebuild with tools/evidence/blood_transfer_assets.py. */\n"
        "(globalThis.HWMStudio ||= {}).TransferData = " + payload + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if DEST.read_text(encoding="utf-8") != render():
            raise SystemExit("Stale reference study data")
    else:
        DEST.write_text(render(), encoding="utf-8")
