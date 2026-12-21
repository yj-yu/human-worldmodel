"""Only aggregate histogram cells, paired errors and source attribution."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
TABLE = HERE / "dose_results.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_dose_data.js"
STAGES = ("first", "clock", "new", "hold_new")
CONTRASTS = (
    "new_minus_clock",
    "new_minus_first",
    "new_minus_hold_new",
    "first_minus_first_without",
    "new_minus_new_without",
)
GROUPS = ("all", "below_50", "50_to_100", "100_or_more", "without_later_meals")
CREDITS = (
    "Saclova et al. BUT CGM v1.0.0, PhysioNet, CC BY 4.0. Grouped meal bins and held-person forecasts.",
    "Cho et al. BIG IDEAs Lab v1.1.3, PhysioNet, ODC-By 1.0. Aggregated external evaluation.",
)


def estimate(group):
    stats = {k: group[k] for k in ("bins", "people")}
    if group["people"] >= 10:
        stats["mae"] = {k: group["mae"][k] for k in STAGES}
        stats["change"] = {}
        for key in CONTRASTS:
            c = group["contrasts"][key]
            stats["change"][key] = {**c["error"], "absolute_shift": c["absolute_shift"]}
    return stats


def stored():
    source = json.loads(TABLE.read_bytes())
    support = source["sites"]["brno"]["support"]["in_window"]
    manifest = json.loads((HERE / "composition_fits.json").read_bytes())
    return {
        "credit": CREDITS,
        "report_sha256": hashlib.sha256(TABLE.read_bytes()).hexdigest(),
        "fit_sha256": manifest["base"],
        "order": source["order"],
        "protocol": source["plan"],
        "groups": {
            k: {g: estimate(site["evaluation"][g]) for g in GROUPS}
            for k, site in source["sites"].items()
        },
        "training": {
            "rows": support["known"],
            "bands": list(support["bands"].values()),
            "limits": support["limits"],
            "both": support["box_or_more"],
        },
    }


def render():
    return (
        "// tools/evidence/dose_assets.py · see DOSE.md for attribution and transformations.\n(globalThis.HWMStudio ||= {}).DoseData = "
        + json.dumps(
            stored(), ensure_ascii=False, separators=(",", ":"), allow_nan=False
        )
        + ";\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if ASSET.read_text() != render():
            raise ValueError("Aggregate meal evidence changed")
    else:
        ASSET.write_text(render())
