"""Read only the specified aggregate trajectory CSVs from verified archives."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import joint_power_model as original
else:
    import joint_power_model as original

d = original.d
FILES = d.HERE / "ramp_transfer_files.json"
FROZEN = d.HERE / "ramp_transfer_fit.json"
RESULT = d.HERE / "ramp_transfer_results.json"
N = 100
TASKS = ("Normal level walking", "Ramp descent (10deg)", "Ramp ascent (10deg)")
POWER = tuple(k + "PowerZ" for k in d.LABELS)
FORCE = "GroundReactionForceZ"
COLUMNS = POWER + tuple(k + "_filt" for k in POWER) + (FORCE,)


@dataclass(frozen=True)
class Target:
    power: np.ndarray  # people × (level, down, up) × joints × phase
    force: np.ndarray  # people × (level, down, up) × phase
    quality: dict


@dataclass(frozen=True)
class Source:
    slopes: np.ndarray  # direction × joint
    profile: np.ndarray  # speed × (level, down, up) × joints × phase


def summary(z, name):
    with (
        z.open(name) as f,
        io.TextIOWrapper(f, encoding="utf-8-sig", newline="") as text,
    ):
        reader = csv.DictReader(text)
        names = reader.fieldnames or ()
        if len(names) != len(set(names)) or set(COLUMNS) - set(names):
            raise ValueError("Missing or duplicate fields")
        data = [
            [float(row[k]) if row[k] else np.nan for k in COLUMNS] for row in reader
        ]
    if len(data) != N:
        raise ValueError("Expected exactly 100 samples")
    return np.array(data).T


def person(root, r):
    archive = root / r["name"]
    if (
        archive.stat().st_size != r["size"]
        or hashlib.sha256(archive.read_bytes()).hexdigest() != r["sha256"]
    ):
        raise ValueError("Unexpected ramp file size or digest")
    with ZipFile(archive) as z:
        if len(z.namelist()) != len(set(z.namelist())):
            raise ValueError("Duplicate ZIP member")
        items = [f"{archive.stem}/{k} - " for k in TASKS]
        return np.stack(
            [
                [summary(z, i + kind + ".csv") for i in items]
                for kind in ("means", "cnt")
            ]
        )


def eligible(means, counts, filtered):
    if means.ndim != 4 or means.shape[1:] != (3, 7, N) or counts.shape != means.shape:
        raise ValueError("Unexpected summary dimensions")
    i = [3, 4, 5, 6] if filtered else [0, 1, 2, 6]
    v = means[:, :, i, :]
    c = counts[:, :, i, :]
    if (np.isfinite(c) & (c != np.rint(c))).any():
        raise ValueError("Counts must be integers")
    axes = (1, 2, 3)
    fail = {
        "nonfinite": ~np.isfinite(v).all(axis=axes),
        "count": ~(np.isfinite(c) & (c > 0)).all(axis=axes),
        "flatPower": (v[:, :, :3] == 0).all(axis=3).any(axis=(1, 2)),
        "flatForce": (v[:, :, 3] == 0).all(axis=2).any(axis=1),
    }
    keep = ~np.logical_or.reduce(list(fail.values()))
    quality = {
        "total": len(means),
        "complete": int(keep.sum()),
        "rejected": {k: int(b.sum()) for k, b in fail.items()},
    }
    if keep.any():
        quality["countsByTask"] = [
            [int(x.min()), int(x.max())] for x in c[keep].swapaxes(0, 1)
        ]
    return Target(v[keep, :, :3], v[keep, :, 3], quality)


def load(root):
    spec = json.loads(FILES.read_bytes())
    expected = [f"Subject{j}.zip" for j in range(1, 21)]
    if [row["name"] for row in spec["files"]] != expected:
        raise ValueError("Unexpected manifest order")
    mean, count = np.stack([person(Path(root), r) for r in spec["files"]], axis=1)
    return eligible(mean, count, False), eligible(mean, count, True)


def train(data):
    params = json.loads(FROZEN.read_bytes())
    part = original.endpoints(data)
    learned = original.fit(part).slope
    b = np.array(params["b"])
    info = (
        params["source"],
        params["people"],
        params["joints"],
        params["degrees"],
        params["speeds"],
    )
    if info != (
        d.DIGEST,
        len(part.power),
        list(d.LABELS),
        [-10, 10],
        list(d.SPEED.values()),
    ) or not np.array_equal(learned.round(12), b):
        raise ValueError("Coefficient or training metadata mismatch")
    group = part.power.mean(axis=0)[:, [1, 0, 2]]
    # Training order is −10°, 0°, +10°. Target order begins with level.
    u, v = np.linspace(0, 1, d.PHASES), np.linspace(0, 1, N)
    profile = np.apply_along_axis(lambda t: np.interp(v, u, t), -1, group)
    return Source(b, profile)
