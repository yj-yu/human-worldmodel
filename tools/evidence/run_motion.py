"""Retarget the development cohort in RUNNING.md to a lower limb rig.

This is a post hoc rendering aid. Do not use the retargeted positions
as laboratory observations, clinical joint centers or evaluation targets.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import run_data as D
    from . import run_model as M
    from .run_audit import vertical
else:
    import run_data as D
    import run_model as M
    from run_audit import vertical

OUTPUT = D.HERE / "run_motion.json"
MANIFEST = D.HERE / "run_markers.txt"
ORDER = (
    "advance",
    "vertical",
    "lateral",
    "pelvis",
    "roll",
    "lean",
    "thigh",
    "spread",
    "shank",
    "lower",
    "foot",
    "heel",
    "forefoot",
)
PELVIS = [s + "." + k for s in "RL" for k in ("ASIS", "PSIS", "Iliac.Crest")]
SEGMENT = [
    "Shank." + h + "." + k for h in ("Top", "Bottom") for k in ("Medial", "Lateral")
]
SHOE = ["Heel.Bottom", "Heel.Lateral", "Heel.Top", "MT5"]


def rigid(standing, samples, targets):
    """Transform static landmarks into each frame with a proper rotation.

    Missing markers are masked out, not replaced by the origin. Require
    three visible non-collinear points in a cluster.
    """
    valid = np.isfinite(samples).all(axis=-1, keepdims=True)
    n = np.maximum(1, valid.sum(axis=1, keepdims=True))
    a = (standing * valid).sum(axis=1, keepdims=True) / n
    b = np.where(valid, samples, 0).sum(axis=1, keepdims=True) / n
    cov = (standing - a).transpose(0, 2, 1) @ np.where(valid, samples - b, 0)
    u, s, vh = np.linalg.svd(cov)
    u[:, :, -1] *= np.where(np.linalg.det(u @ vh) < 0, -1.0, 1.0)[:, None]
    result = (np.asarray(targets) - a) @ (u @ vh) + b
    result[(n[:, 0, 0] < 3) | (s[:, 1] < 1.0)] = np.nan
    return result.transpose(1, 0, 2)


def markers(c):
    params = c["parameters"]["POINT"]
    if (
        params["UNITS"]["value"][0].strip().lower() != "mm"
        or c["header"]["points"]["frame_rate"] != D.FREQUENCY / 2
    ):
        raise ValueError("Expected 150 Hz coordinates in mm")
    xyz = c["data"]["points"][:3].transpose(1, 2, 0).copy()
    xyz[(xyz == 0).all(axis=-1)] = np.nan
    return dict(zip(params["LABELS"]["value"], xyz, strict=True))


def angle(dy, dx):
    return np.degrees(np.arctan2(dy, dx))


def components(vector):
    forward, up, across = vector.T
    return angle(forward, -up), angle(-across, np.hypot(forward, up))


def locate(static, moving):
    def track(labels, targets):
        return rigid(
            np.array([static[k] for k in labels]),
            np.stack([moving[k] for k in labels], axis=1),
            targets,
        )

    hips = []
    feet = []
    lengths = []
    for side in ("R.", "L."):

        def midpoint(joint, side=side):
            return 0.5 * (static[side + joint] + static[side + joint + ".Medial"])

        knee = midpoint("Knee")
        ankle = midpoint("Ankle")
        hip = static[side + "GTR"].copy()
        # Medial correction for the lateral skin marker is approximate.
        hip[2] = knee[2]
        lengths.append(np.linalg.norm(hip - knee) + np.linalg.norm(knee - ankle))
        hips.append(hip)
        k, a = track([side + k for k in SEGMENT], [knee, ankle])
        bottom, tip = static[side + "Heel.Bottom"], static[side + "MT5"]
        heel, toe = track([side + k for k in SHOE], [bottom, tip])
        e = tip - bottom
        dx, dy, _ = (toe - heel).T
        pitch = angle(dy, dx) - angle(e[1], e[0])
        feet.append((k, a, pitch, heel[:, 1], toe[:, 1]))
    center = np.mean(hips, axis=0)
    h0, h1, r, l, front, back = track(
        PELVIS,
        [
            *hips,
            center + [0, 0, 100],
            center - [0, 0, 100],
            center + [100, 0, 0],
            center - [100, 0, 0],
        ],
    )
    x, y, z = ((h0 + h1) / 2).T
    fx, fy, fz = (r - l).T
    motion = [
        x,
        y,
        -z,
        angle(fx, fz),
        angle(fy, fz),
        angle(back[:, 1] - front[:, 1], front[:, 0] - back[:, 0]),
    ]
    sides = []
    for hip, (k, a, pitch, heel, toe) in zip((h0, h1), feet, strict=True):
        sides.append(
            np.stack(
                [*motion, *components(k - hip), *components(a - k), pitch, heel, toe],
                axis=-1,
            )
        )
    return np.array(sides), np.mean(lengths)


def strikes(force, rate=D.FREQUENCY):
    transitions = np.diff((force > 20).astype(np.int8))
    on = np.flatnonzero(transitions == 1) + 1
    off = np.flatnonzero(transitions == -1) + 1
    if not len(on):
        return on
    off = off[off > on[0]]
    on = on[: len(off)]
    return on[(off - on) >= 0.1 * rate]


def sync(values, force):
    """Synchronize 150 Hz markers with 300 Hz contact onsets."""
    from scipy.signal import butter, sosfiltfilt

    ok = np.isfinite(values).all(axis=-1)
    # Temporarily interpolate gaps to filter. Reject cycles spanning a
    # missing cluster. No missing sample contributes an imputed stride.
    time = np.arange(values.shape[1])
    for side in values:
        for column in side.T:
            valid = np.isfinite(column)
            if not np.any(valid):
                raise ValueError("Missing a whole cluster")
            column[~valid] = np.interp(time[~valid], time[valid], column[valid])
    filtered = sosfiltfilt(butter(4, 10, fs=150, output="sos"), values, axis=1)
    on = strikes(force)
    # The foot near the belt 50 ms after onset is the stance foot.
    sample = np.minimum(
        np.rint((on + 0.05 * D.FREQUENCY) / 2).astype(int), len(time) - 1
    )
    height = filtered[:, sample, -2:].mean(-1)
    legs = np.argmin(height, axis=0)
    cycles = [[], []]
    candidates = max(0, len(on) - 2)
    for i in range(candidates):
        strike = legs[i]
        start, middle, end = on[i : i + 3]
        dt = np.array([middle - start, end - middle]) / D.FREQUENCY
        if not (
            np.all((dt >= 0.22) & (dt <= 0.55))
            and strike == legs[i + 2]
            and legs[i + 1] != strike
        ):
            continue
        lo, hi = start // 2, (end + 1) // 2
        if hi >= len(time) or not ok[:, lo : hi + 1].all():
            continue
        grid = np.linspace(start / 2, end / 2, D.COLUMNS + 1)
        interval = np.stack(
            [
                np.interp(grid, time[lo : hi + 1], row[lo : hi + 1])
                for row in filtered[strike].T
            ]
        )
        # Suppress treadmill drift. Mirror left strides into right coordinates.
        interval[:3] -= np.linspace(interval[:3, 0], interval[:3, -1], D.COLUMNS + 1).T
        interval[:3] -= interval[:3, :-1].mean(axis=1, keepdims=True)
        if strike:
            interval[[2, 3, 4, 7, 9]] *= -1
        cycles[strike].append(interval[:, :-1])
    n = [len(row) for row in cycles]
    if min(n) < 5:
        raise ValueError(f"Insufficient valid cycles {n}")
    return np.mean([np.median(row, axis=0) for row in cycles], axis=0), n, candidates


def contact_shapes(force, forward):
    """Phase-normalize each support interval, suppress the 20 N edge
    offset and residual horizontal bias, then scale both axes together.
    The renderer restores the mean over a step using its contact duration.
    """
    beginnings = strikes(force)
    ends = np.flatnonzero(np.diff((force > 20).astype(np.int8)) == -1) + 1
    result = []
    for a in beginnings:
        b = ends[np.searchsorted(ends, a)]
        samples = np.arange(a, b + 1)
        at = np.linspace(a, b, 101)
        pair = np.stack([np.interp(at, samples, y[samples]) for y in (force, forward)])
        pair -= np.linspace(pair[:, 0], pair[:, -1], 101).T
        pair[0] = np.maximum(0, pair[0])
        scale = pair[0].mean()
        if not np.isfinite(pair).all() or scale <= 0:
            raise ValueError("Invalid support force")
        pair[1] -= pair[0] * (pair[1].sum() / pair[0].sum())
        result.append(pair / (pair[0].sum() / 100))
    if len(result) < 20:
        raise ValueError("Insufficient complete contacts")
    return np.mean(result, axis=0), len(result)


def fit(directory, download=False, exports=None):
    import ezc3d
    from scipy.signal import butter, sosfiltfilt

    files = D.sources(MANIFEST)
    txt = D.sources(D.HERE / "run_dev.txt")
    exports = exports or directory
    agreement = []

    def read(name, live=False):
        D.fetch(directory, name, files, download)
        return ezc3d.c3d(str(directory / name), extract_forceplat_data=live)

    records = []
    forces = []
    contacts = 0
    counts = []
    lengths = []
    speeds = []
    total = 0
    for person in D.DEVELOPMENT:
        code = f"RBDS{person:02}" if 3 <= person <= 9 else f"RBDS{person:03}"
        static = {
            k: np.nanmedian(a, axis=0)
            for k, a in markers(read(code + "static.c3d")).items()
        }
        for speed in D.SPEEDS:
            name = f"{code}runT{int(speed * 10)}.c3d"
            trial = read(name, True)
            try:
                platforms = trial["data"]["platform"]
                channels = [p["force"][1] for p in platforms]
                raw = vertical(channels)
                forward = next(
                    p["force"][0]
                    for p, y in zip(platforms, channels, strict=True)
                    if y is raw
                )
                belt, fx = sosfiltfilt(
                    butter(4, 10, fs=300, output="sos"), np.stack([raw, forward])
                )
                shape, num = contact_shapes(belt, fx)
                forces.append(shape)
                contacts += num
                export = f"RBDS{person:03}runT{int(speed * 10)}forces.txt"
                signal = D.force(D.fetch(exports, export, txt, download))
                agreement.append(np.corrcoef(belt, signal)[0, 1])
                positions, leg = locate(static, markers(trial))
                if (
                    trial["header"]["analogs"]["frame_rate"] != D.FREQUENCY
                    or len(belt) != 2 * positions.shape[1]
                ):
                    raise ValueError("Mismatched sample rates")
                one, n, candidates = sync(positions, belt)
            except (KeyError, ValueError) as exc:
                raise ValueError(f"{name}: {exc}") from exc
            records.append(one)
            speeds.append(speed)
            counts.extend(n)
            lengths.append(leg)
            total += candidates
    # Give trials equal weight. Enforce exact half-cycle symmetry on the
    # base only. The second leg reuses the limb curves with a phase shift.
    params = M.linear(speeds, np.array(records))
    for i, sign in enumerate((1, 1, -1, -1, -1, 1)):
        params[:, i] = 0.5 * (params[:, i] + sign * np.roll(params[:, i], 50, axis=-1))
    return {
        "source": D.DOI,
        "license": "CC BY 4.0",
        "credit": "Fukuchi, Fukuchi & Duarte. Group estimates from native markers and treadmill force.",
        "people": len(D.DEVELOPMENT),
        "trials": len(records),
        "candidates": total,
        "usable_cycles": sum(counts),
        "cycles_per_side_trial_range": [min(counts), max(counts)],
        "filtered_force_correlation_range": [min(agreement), max(agreement)],
        "length_mm": np.mean(lengths),
        "center_m_s": M.CENTER,
        "order": ORDER,
        "motion": M.project(params),
        "contacts": contacts,
        "support_axes": ("vertical", "forward"),
        "support": M.linear(speeds, np.asarray(forces)),
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("data", type=Path)
    cli.add_argument(
        "--exports", type=Path, help="Separate directory for text exports, if needed."
    )
    cli.add_argument("--download", action="store_true")
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cli.parse_args()
    M.emit(OUTPUT, fit(args.data, args.download, args.exports), args.write)
