"""Reproduce a paired, exploratory check of free-breathing walking.

Derived aggregate results from Molina Arias et al., 2026, v1, CC BY 4.0
https://doi.org/10.58032/AGH/D5WLM0 . See README.md for design and limitations.
Uses the production solver via Node and prints no participant records.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from math import isfinite, nan
from pathlib import Path
from statistics import fmean
import subprocess

DYNAMICS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
METRICS = {"oxygen": "vo2_ml_min_kg", "breaths": "bf_per_min", "hr": "hr_per_min"}
PROTOCOLS = ("resting", "free_breathing")
SUBJECTS = [f"S{i:02d}" for i in range(1, 15)]
EXPECTED = "7f54f75edbab6a82d74daec2c532709b5f5ddf69aa4a0ef2326348c20de2dcca"


def verify(directory: Path) -> None:
    files = ["participants.csv"] + [
        f"{subject}_{protocol}_spirometry.csv" for subject in SUBJECTS for protocol in PROTOCOLS
    ]
    digest = hashlib.sha256()
    for file in sorted(files):
        digest.update(file.encode() + b"\0" + (directory / file).read_bytes() + b"\0")
    if digest.hexdigest() != EXPECTED:
        raise ValueError("Expected the original 29 CSV files from AGH v1")


def ending_mean(time: list[float], observations: list[float]) -> float:
    """Integrate finite adjacent pairs in the last two minutes, without filling gaps."""
    if len(time) < 2 or len(time) != len(observations) or not all(map(isfinite, time)):
        raise ValueError("Invalid time or observation series")
    area = covered = 0.0
    for i in range(1, len(time)):
        dt = time[i] - time[i - 1]
        if dt <= 0:
            raise ValueError("Time must be strictly increasing")
        width = min(dt, time[i] - (time[-1] - 120))
        left, right = observations[i - 1], observations[i]
        if dt > 20 or width <= 0 or not (isfinite(left) and isfinite(right)):
            continue
        clipped_left = right + (left - right) * width / dt
        area += width * (clipped_left + right) / 2
        covered += width
    return area / covered if covered >= 90 else nan


def observations(path: Path) -> dict[str, float]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        rows = list(csv.DictReader(source))
    time = [float(row["time_s"]) for row in rows]
    return {k: ending_mean(time, [float(row[v] or nan) for row in rows]) for k, v in METRICS.items()}


def predict(rows: list[list[float]]) -> list[dict[str, float]]:
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const rows=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const out=rows.map(([mass,amount,hr])=>{
      const event=D.makeEvent('walk',0,{duration:6,amount,grade:0});
      const run=D.plan({hr,mass,age:35,fitness:44},[event],6);
      return Object.fromEntries(['oxygen','breaths','hr'].map(key=>{
        const y=run.data[key];
        return [key,(y[4]+2*y[5]+y[6])/4-y[0]];
      }));
    });
    process.stdout.write(JSON.stringify(out));
    """
    result = subprocess.run(
        ["node", "-e", script, str(DYNAMICS)],
        input=json.dumps(rows, allow_nan=False),
        text=True,
        check=True,
        capture_output=True,
        timeout=15,
    )
    return json.loads(result.stdout)


def evaluate(directory: Path) -> dict:
    verify(directory)
    with (directory / "participants.csv").open(encoding="utf-8-sig", newline="") as source:
        meta = list(csv.DictReader(source))
    if sorted(row["subject_id"] for row in meta) != SUBJECTS:
        raise ValueError("Expected one metadata row per participant")
    inputs = []
    observed = []
    for person in meta:
        subject = person["subject_id"]
        rest, walking = (
            observations(directory / f"{subject}_{trial}_spirometry.csv") for trial in PROTOCOLS
        )
        # The placeholder permits evaluation of the other signals, which
        # are independent of pulse. Never use it in pulse scoring.
        if not 40 <= rest["hr"] <= 105:
            rest["hr"] = nan
        pulse = rest["hr"] if isfinite(rest["hr"]) else 60
        inputs.append([float(person["body_mass_kg"]), float(person["preferred_speed_km_h"]), pulse])
        observed.append({k: walking[k] - rest[k] for k in METRICS})
    simulated = predict(inputs)
    summary = {}
    for key in METRICS:
        pairs = [(r[key], s[key]) for r, s in zip(observed, simulated, strict=True) if isfinite(r[key])]
        if not pairs or not all(isfinite(s) for r, s in pairs):
            raise ValueError("No valid pairs or invalid simulation for " + key)
        summary[key] = {
            "n": len(pairs),
            "observed": round(fmean(r for r, s in pairs), 2),
            "simulated": round(fmean(s for r, s in pairs), 2),
            "mae": round(fmean(abs(s - r) for r, s in pairs), 2),
            "bias": round(fmean(s - r for r, s in pairs), 2),
            "flat_mae": round(fmean(abs(r) for r, s in pairs), 2),
        }
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    print(json.dumps(evaluate(parser.parse_args().directory), indent=2))
