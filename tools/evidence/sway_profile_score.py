"""Compare the spread of matched phases with and without a latent speed profile."""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_profiles as profiles
    from . import sway_surface_score as base
else:
    import sway_profiles as profiles
    import sway_surface_score as base


REPORT = Path(__file__).with_name("sway_profile_score.json")


def describe():
    if (
        hashlib.sha256(profiles.BROWSER.read_bytes()).hexdigest()
        != json.loads(profiles.REPORT.read_text())["asset_sha256"]
    ):
        raise ValueError("Profile factors changed")
    original = json.loads(base.REPORT.read_text())
    result = json.loads(
        subprocess.check_output(
            ["node", str(base.HERE / "sway_minutes.cjs"), "--profiles"]
        )
    )
    estimates = {}
    for c, rows in result.items():
        summary = base.summarize(rows)
        target = np.array([r["target"] for r in rows])
        observed = np.array([r["speed_mm_s"][-1] for r in rows])
        actual = original["conditions"][c]
        estimates[c] = {
            **summary,
            "mean_render_minus_target": round(float(np.mean(observed - target)), 6),
            "mean_absolute_render_difference": round(
                float(np.mean(abs(observed - target))), 6
            ),
            "target_speed_p05_p95": np.percentile(target, [5, 95]).round(6).tolist(),
            "phases_only_p05_p95": actual["simulation"]["head_speed_p05_p95_mm_s"],
            "test_person_means_p05_p95": actual["test_head_speed_p05_p95_mm_s"],
        }
    return {"first_seed": original["first_seed"], "conditions": estimates}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = describe()
    profiles.study.save(REPORT, report, args.check)
    for c, r in report["conditions"].items():
        print(
            c,
            r["speed_mm_s"][2],
            r["head_speed_p05_p95_mm_s"],
            r["limited"],
            r["mean_absolute_render_difference"],
        )
