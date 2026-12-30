"""Rebuild the range reference and the Studio's aggregate comparison table."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import personal_feedback as f
else:
    import personal_feedback as f

HERE = Path(__file__).resolve().parent
DEST = (
    HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_calibration_evidence.js"
)
SITES = ("brno", "duke", "glucdict", "utc")
ARMS = ("gru_frozen", "gru_adapt", "personal_frozen", "personal_adapt")


def reports():
    results = {}
    for region in ("develop", "external"):
        path = HERE / f"personal_feedback_{region}.json"
        record = json.loads(path.read_text())
        if (
            record.pop("model_sha256") != f.c.PUBLIC_SHA256
            or record.pop("plan") != f.PLAN
        ):
            raise ValueError("Different model or feedback plan")
        results.update(record)
    if set(results) != set(SITES):
        raise ValueError("Unexpected evaluation sources")
    return results


def table():
    rows = {}
    for site, result in reports().items():
        cell = result["immediate"]["later"]["60"]
        rows[site] = {
            "units": cell["units"],
            "pairs": cell["pairs"],
            "arms": {
                key: {
                    "mae": cell["mae"][key],
                    "wis": cell["wis"][key],
                    **{
                        ch: {
                            stat: cell[ch][key][stat]
                            for stat in ("mae", "coverage", "width")
                        }
                        for ch in f.metrics.SENSORS
                    },
                }
                for key in ARMS
            },
        }
    return rows


def render():
    content = {"prior": list(f.PRIOR), "sixty": table()}
    return (
        "// Rebuild with tools/evidence/calibration_assets.py. See PERSONAL_FEEDBACK.md.\n"
        "// BUT CGM and Glucdict v1 (CC BY 4.0). Contains information from BIG IDEAs Lab "
        "v1.1.3 made available under the ODC Attribution License 1.0.\n"
        "globalThis.HWMStudio.CalibrationEvidence = "
        + json.dumps(content, allow_nan=False, sort_keys=True, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if DEST.read_text() != render():
            raise SystemExit("Stale sensor evidence")
    else:
        DEST.write_text(render(), encoding="utf-8")
