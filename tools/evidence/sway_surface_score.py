"""Describe how well the shipped animations reproduce PDS movement statistics.

These measurements reuse the transfer participants. They are descriptive.
Run sway_surface_fit.py --check separately to reproduce the training summaries.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_data as source
    from . import sway_fit as fit
    from . import sway_surface_data as tasks
    from . import sway_surface_fit as surface
else:
    import sway_data as source
    import sway_fit as fit
    import sway_surface_data as tasks
    import sway_surface_fit as surface


HERE = Path(__file__).resolve().parent
REPORT = HERE / "sway_surface_score.json"


def summarize(runs):
    if len(runs) != 128:
        raise ValueError("Expected 128 independent phase seeds")
    sd = np.array([x["sd_mm"] for x in runs])
    speeds = np.array([x["speed_mm_s"] for x in runs])
    return {
        "seeds": len(runs),
        "frames": fit.LENGTH * len(runs),
        "limited": sum(x["limited"] for x in runs),
        "sd_mm": sd.mean(axis=0).round(6).tolist(),
        "speed_mm_s": speeds.mean(axis=0).round(6).tolist(),
        "head_speed_p05_p95_mm_s": np.percentile(speeds[:, 2], [5, 95])
        .round(6)
        .tolist(),
        "default_head_speed_mm_s": round(float(speeds[0, 2]), 6),
    }


def score(folder):
    training = json.loads(surface.REPORT.read_bytes())
    if (
        hashlib.sha256(surface.BROWSER.read_bytes()).hexdigest()
        != training["asset_sha256"]
    ):
        raise ValueError("Unexpected browser model")
    results = json.loads(
        subprocess.check_output(["node", str(HERE / "sway_minutes.cjs")])
    )
    rows = {}
    for c in ("OR", *tasks.CONDITIONS):
        test, excluded = source.trials(folder, source.TEST, c)
        if excluded:
            raise ValueError("Test records changed")
        v = surface.speeds(test)
        sim = summarize(results[c])
        rows[c] = {
            "simulation": sim,
            "test_people": len(test),
            "test_trials": sum(map(len, test)),
            "test_mean_speed_mm_s": v.mean(axis=0).round(6).tolist(),
            "test_head_speed_p05_p95_mm_s": np.percentile(v[:, 2], [5, 95])
            .round(6)
            .tolist(),
            "test_summary": fit.summarise(test),
        }
    return {"first_seed": fit.SEED, "conditions": rows}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = score(args.folder)
    text = json.dumps(report, allow_nan=False, indent=2) + "\n"
    if args.check:
        if REPORT.read_text() != text:
            raise ValueError("Stale condition scores")
    else:
        REPORT.write_text(text)
    for c, r in report["conditions"].items():
        sim = r["simulation"]
        print(
            c,
            "limited",
            sim["limited"],
            "speed",
            sim["speed_mm_s"],
            r["test_mean_speed_mm_s"],
        )
        print("head", sim["head_speed_p05_p95_mm_s"], r["test_head_speed_p05_p95_mm_s"])
        print("sd", sim["sd_mm"][4:], r["test_summary"]["sd_mm"][4:])
