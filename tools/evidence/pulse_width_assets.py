"""Package pooled pulse scale coefficients and aggregate reference scores only."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORT = HERE / "pulse_width_results.json"
FITS = HERE / "pulse_width_fits.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_pulse_width_data.js"
GROUPS = ("all", "active", "neither", "past_only", "later_only", "both")
METRICS = ("mae", "coverage", "width", "score")


def pack(row):
    if row["people"] < 10:
        raise ValueError("Small group")
    methods = row["methods"]
    extra = {
        k: {v: methods[k][v] for v in METRICS} for k in ("extra_pair", "extra_pulse")
    }
    scale = {
        k: [methods[k][v][0][1] for v in METRICS]
        for k in ("original", "constant", "pulse")
    }
    return {
        "bins": row["bins"],
        "people": row["people"],
        "scale": scale,
        "extra": extra,
    }


def stored():
    data = json.loads(REPORT.read_bytes())
    fit = json.loads(FITS.read_bytes())
    if (
        data["protocol"] != fit["protocol"]
        or fit["prior_fit"]
        != sha256((HERE / "condition_fits.json").read_bytes()).hexdigest()
    ):
        raise ValueError("Unmatched laws")
    return {
        "sha256": sha256(FITS.read_bytes()).hexdigest(),
        "report_sha256": sha256(REPORT.read_bytes()).hexdigest(),
        "condition": fit["prior_fit"],
        "plan": data["protocol"],
        "metrics": METRICS,
        "bound": fit["limit"],
        "weights": {
            policy: {
                k: v[0][1]
                for k, v in entry["weights"].items()
                if k in ("pulse", "constant")
            }
            for policy, entry in fit["fits"].items()
        },
        "sites": {
            site: {
                policy: {k: pack(g) for k, g in result["groups"].items() if k in GROUPS}
                for policy, result in studies.items()
                if policy in ("index", "recorded")
            }
            for site, studies in data["sites"].items()
        },
    }


def render():
    return (
        "// PULSE_WIDTH.md · pooled error scales and summary scores. See pulse_width_assets.py.\n"
        "(globalThis.HWMStudio ||= {}).PulseWidthData = "
        + json.dumps(stored(), separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if ASSET.read_text() != render():
            raise ValueError("Pulse width assets changed")
    else:
        ASSET.write_text(render())
