"""Export only readout weights, study means and held-out summary scores."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_breaks_data.js"
DATA = HERE / "breaks_results.json"
HEAD = """// Rebuild with tools/evidence/breaks_assets.py. See BREAKS.md.
// Adapted from Antônio Ribeiro Neto, Figshare v1, CC BY 4.0.
// Group means, fitted weights and grouped errors only.
globalThis.HWMStudio.BreaksData = Object.freeze("""
MODELS = ("light", "both", "duration", "moderate")
CREDIT = "Adapted from Antônio Ribeiro Neto (2026), Figshare 10.6084/m9.figshare.32736966.v1, CC BY 4.0. Group means, models and held-out summaries. See tools/evidence/BREAKS.md."


def content():
    raw = DATA.read_bytes()
    study = json.loads(raw)
    channels = {}
    for key, windows in study["channels"].items():
        group = windows["closing" if key == "hr" else "point"]
        entry = {"levels": study["means"][key]}
        for mode, info in group.items():
            values = info["estimates"]["M-L"]
            estimates = values["estimates"]
            errors = estimates["light"]["first_two"]
            entry[mode] = {
                "weights": info["coefficients"],
                "observed": values["observed"],
                "average": {k: estimates[k]["mean"] for k in MODELS},
                "score": {k: v["first_two"]["mae"] for k, v in estimates.items()},
                "refit": errors["refitted_interval"],
                "wins": errors["improved_tied_worse"][0],
            }
        channels[key] = entry
    return {
        "study": hashlib.sha256(raw).hexdigest(),
        "source": study["source"],
        "credit": CREDIT,
        "n": study["n"],
        "times": study["minutes"],
        "time_constants": [10, 90],
        "speed_scale": 3.2,
        "duration_scale": 5,
        "channels": channels,
    }


def render():
    return (
        HEAD
        + json.dumps(
            content(), ensure_ascii=False, separators=(",", ":"), allow_nan=False
        )
        + ");\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    expected = render()
    if p.parse_args().check:
        if ASSET.read_text() != expected:
            raise ValueError("Outdated browser model")
    else:
        ASSET.write_text(expected)
    print(ASSET.name, len(expected.encode()), "bytes")
