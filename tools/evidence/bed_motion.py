"""Fit direction-specific clocks for the illustrative bed transfer.

Pass the unmodified UCI 341 archive. Only aggregate curves and durations
are written. For the validation protocol and limits see BED_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

import numpy as np

SOURCE = "https://archive.ics.uci.edu/static/public/341/smartphone+based+recognition+of+human+activities+and+postural+transitions.zip"
SHA256 = "4ac4ae064227c07045a99551876b54d204837e995e298b6488559e209b3deb09"
HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_bed_motion.js"
HZ = 50
TIMES = np.linspace(0, 1, 101)
ACTIONS = {9: "lie", 10: "sit"}


@dataclass(frozen=True)
class Clip:
    person: int
    direction: str
    # Include one sample of padding on each side ONLY for boundary sensitivity.
    omega: np.ndarray

    def measure(self, start=0, end=0):
        if not (-1 <= start <= 1 and -1 <= end <= 1):
            raise ValueError("Boundary shift exceeds the available padding")
        return progress(self.omega[1 + start : len(self.omega) - 1 + end])


def progress(omega):
    """Rectangular integral of angular speed on the annotated interval."""
    if omega.ndim != 2 or omega.shape[1] != 3 or not len(omega):
        raise ValueError("Expected samples by 3 axes")
    cumulative = np.r_[0.0, np.cumsum(np.linalg.norm(omega, axis=1) / HZ)]
    total = cumulative[-1]
    if not np.isfinite(total) or total <= 0:
        raise ValueError("A finite, positive rotation is required")
    phase = np.interp(
        TIMES * len(omega), np.arange(len(cumulative)), cumulative / total
    )
    return phase, len(omega) / HZ


def participants(archive):
    parts = {
        name: set(
            np.loadtxt(archive.open(f"{name}/subject_id_{name.lower()}.txt"), dtype=int)
        )
        for name in ("Train", "Test")
    }
    train, test = parts.values()
    if train & test or train | test != set(range(1, 31)) or len(train) != 21:
        raise ValueError("Official participant lists changed")
    return parts


def load(path: Path, part: str) -> list[Clip]:
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SHA256:
            raise ValueError(f"Expected the original archive from {SOURCE}")
    with ZipFile(path) as archive:
        ids = participants(archive)[part]
        rows = np.loadtxt(archive.open("RawData/labels.txt"), dtype=int)
        bounds = defaultdict(list)
        for log, person, activity, first, last in rows.tolist():
            if person in ids and activity in ACTIONS:
                bounds[log, person].append((ACTIONS[activity], first, last))
        clips = []
        for (log, person), labels in sorted(bounds.items()):
            name = f"RawData/gyro_exp{log:02}_user{person:02}.txt"
            samples = np.loadtxt(archive.open(name))
            for action, first, last in labels:
                # Consecutive labels meet at last + 1. The base is unspecified.
                if not 1 <= first <= last < len(samples) - 1:
                    raise ValueError(f"Boundary outside {name}")
                clips.append(Clip(person, action, samples[first - 1 : last + 2].copy()))
    if set(ids) != {c.person for c in clips}:
        raise ValueError("Expected at least one transfer per person")
    return clips


def observations(clips, start=0, end=0):
    values = defaultdict(list)
    for clip in clips:
        values[clip.person, clip.direction].append(clip.measure(start, end))
    return values


def fit(values):
    """Average repeats first. Retain all available people in each direction."""
    summary = {}
    for action in ACTIONS.values():
        curves, durations = [], []
        counts = Counter()
        for (person, direction), repeats in sorted(values.items()):
            if action != direction:
                continue
            counts[person] = len(repeats)
            shape, seconds = zip(*repeats, strict=True)
            curves.append(np.mean(shape, axis=0))
            durations.append(np.mean(seconds))
        summary[action] = {
            "people": len(curves),
            "bouts": counts.total(),
            "seconds": round(float(np.median(durations)), 8),
            "phase": np.mean(curves, axis=0).round(9).tolist(),
        }
    return summary


def asset(summary):
    return (
        "// Mean waist rotation timing adapted from Reyes-Ortiz et al., UCI HAPT, "
        "doi:10.24432/C54G7M, CC BY 4.0. See tools/evidence/BED.md.\n"
        "(globalThis.HWMStudio ||= {}).BedMotion = "
        + json.dumps(summary, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    summary = fit(observations(load(args.archive, "Train")))
    if args.check:
        if ASSET.read_text() != asset(summary):
            raise SystemExit("Training-only export differs from the browser asset")
    else:
        ASSET.write_text(asset(summary))
    for direction, s in summary.items():
        print(direction, s["people"], s["bouts"], s["seconds"], s["phase"][::10])


if __name__ == "__main__":
    main()
