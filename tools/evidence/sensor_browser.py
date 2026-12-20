"""Pack the sensor model and Brno aggregate comparisons. No participant data."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSET = ROOT.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_sensor_weights.js"


def payload():
    raw = (ROOT / "sensor_fit.json").read_bytes()
    fit = json.loads(raw)
    report = json.loads((ROOT / "sensor_external.json").read_text(encoding="utf-8"))
    if (
        sha256(raw).hexdigest() != report["fit_sha256"]
        or fit["protocol"] != report["protocol"]
    ):
        raise ValueError("Sensor filter and trial mismatch")

    def subset(r):
        return {
            "people": r["people"],
            "meals": r["episodes"],
            "methods": {
                k: r["scores"][k]
                for k in (
                    "fixed_update",
                    "timing",
                    "action",
                    "last",
                    "damped",
                    "fixed",
                    "kinetic_update",
                    "timing_open",
                    "action_open",
                )
            },
            "difference": r["pairs"]["action-timing"],
        }

    site = report["results"]["brno"]
    return {
        "protocol": fit["protocol"],
        "sha256": report["fit_sha256"],
        "credit": [*fit["credits"], report["credits"][0]],
        "model": fit["weights"],
        "peaks": fit["peaks"],
        "limits": fit["input_limits"],
        "q": fit["scale90"],
        "development": subset(fit["leave_one_person_out"]),
        "external": subset(site["sensor"]),
        "strata": site["carbohydrate_g"],
    }


def render():
    literal = json.dumps(
        payload(), separators=(",", ":"), allow_nan=False, ensure_ascii=False
    )
    return f"""// Optional isolated-meal readout. Rebuild with tools/evidence/sensor_browser.py.
// Hall et al., Cho et al. and Šaclová et al. See SENSOR_LEARNING.md for terms.
(function (S) {{
  'use strict';
  S.SensorWeights = Object.freeze({literal});
}})(globalThis.HWMStudio);
"""


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    text = render()
    if args.check:
        if ASSET.read_text(encoding="utf-8") != text:
            raise ValueError("Rebuild isolated-meal sensor readout")
    else:
        ASSET.write_text(text, encoding="utf-8")
