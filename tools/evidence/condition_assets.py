"""Pack the learned two-channel residual model and held-person benchmarks."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
FITS, REPORT = (HERE / f"condition_{name}.json" for name in ("fits", "results"))
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_condition_data.js"
GROUPS = ("all", "activity", "no_activity", "below_50", "50_to_100", "100_or_more")
MASKS = ("both", "last", "prior", "first15", "glucose", "pulse")


def pack(fit):
    if len(fit["mean"]) != 48 or len(fit["cov"]) != 48:
        raise ValueError("Expected a 24-step pair")
    triangle = []
    for i, row in enumerate(fit["cov"]):
        if len(row) != 48 or any(v != fit["cov"][j][i] for j, v in enumerate(row)):
            raise ValueError("Asymmetric fitted matrix")
        triangle.extend(row[: i + 1])
    return {"mean": fit["mean"], "cov": triangle}


def estimate(group):
    stats = {k: group[k] for k in ("bins", "people")}
    if group["people"] >= 10:
        stats["mae"] = {k: group["mae"][k] for k in (*MASKS, "rerun", "first")}
        stats["intervals"] = {
            k: {
                name: group["intervals"][k][name]
                for name in ("width", "coverage", "all_four")
            }
            for k in ("both", "last", "prior")
        }
    return stats


def stored():
    source = json.loads(REPORT.read_bytes())
    data = json.loads(FITS.read_bytes())
    if source["protocol"] != data["protocol"]:
        raise ValueError("Study mismatch")
    return {
        "sha256": hashlib.sha256(FITS.read_bytes()).hexdigest(),
        "report_sha256": hashlib.sha256(REPORT.read_bytes()).hexdigest(),
        **{
            k: data[k] for k in ("bins", "participants", "scale", "protocol", "weights")
        },
        "z": source["z"],
        "fits": {k: pack(row) for k, row in data["fits"].items()},
        "sites": {
            site: {
                policy: {
                    k: estimate(v) for k, v in study["groups"].items() if k in GROUPS
                }
                for policy, study in policies.items()
            }
            for site, policies in source["sites"].items()
        },
    }


def render():
    return (
        "// tools/evidence/condition_assets.py · see CONDITION.md for attribution and transforms.\n(globalThis.HWMStudio ||= {}).ConditionData = "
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
            raise ValueError("Conditional trajectory evidence changed")
    else:
        ASSET.write_text(render())
