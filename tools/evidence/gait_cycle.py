"""Stride-resolved aggregate kinematics, surface EMG and force.

Usage and measurement limits in GAIT.md. Source: Katmah et al. (CC BY
4.0), with timing offsets from Fukuchi et al. v6 (CC BY 4.0).
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from cadence import belt_data, belt_strides, gait_manifest, score
from ergometry import DYNAMICS
from gait_sources import HZ, PERIOD, read_emg, recordings
from gait_timing import OFFSET, landmarks

SPEEDS = (1.8, 2.7, 3.6)
PHASES = 100
TRIM = 3
MIN_CYCLES = 12


def phase(values, cycles, times=None):
    """Interpolate onto a periodic grid. Never extrapolate past the data."""
    import numpy as np

    if times is None:
        times = np.arange(len(values))
    if len(times) != len(values) or len(times) < 2 or np.any(np.diff(times) <= 0):
        raise ValueError("Sample times")
    ticks = cycles[:, 0, None] + np.arange(PHASES) / PHASES * (
        cycles[:, 2, None] - cycles[:, 0, None]
    )
    if ticks.min() < times[0] or ticks.max() > times[-1]:
        raise ValueError("Phase outside support")
    return np.stack([np.interp(ticks, times, v) for v in values.T], axis=-1)


def axes(p):
    """Mean heading from right to left hip. World vertical is +Z."""
    import numpy as np

    hips = p[:, 19] - p[:, 15]
    lateral = hips.mean(axis=0)
    lateral[2] = 0.0
    if np.linalg.norm(lateral) < 0.05:
        return None
    lateral /= np.linalg.norm(lateral)
    front = np.array([lateral[1], -lateral[0], 0.0])
    yaw = np.degrees(np.arctan2(hips @ front, hips @ lateral))
    toe = (p[:, 18] - p[:, 17]) @ front
    if np.max(abs(yaw)) > 30 or toe.mean() <= 0.05:
        return None
    return front, lateral


def geometry(p, q, front, lateral):
    """Global segment inclinations and waveforms for retargeting only."""
    import numpy as np
    from scipy.signal import butter, sosfiltfilt
    from scipy.spatial.transform import Rotation

    x = (p - p[:, 0:1]) @ front
    y = (p - p[:, 0:1]) @ lateral
    z = p[:, :, 2]

    def angle(n, d):
        return np.degrees(np.arctan2(n, d))

    def pitch(a, b):
        return angle(x[:, b] - x[:, a], z[:, a] - z[:, b])

    def yaw(a, b):
        return angle(x[:, a] - x[:, b], y[:, b] - y[:, a])

    def tilt(a, b):
        return angle(z[:, a] - z[:, b], y[:, b] - y[:, a])

    def spread(a, b):
        return angle(y[:, b] - y[:, a], z[:, a] - z[:, b])

    def sole(b):
        foot = Rotation.from_quat(q[:, b], scalar_first=True).as_matrix()[:, :, 0]
        return angle(foot[:, 2], foot @ front)

    # Remove drift and treadmill progress. Absolute position is not
    # propagated, only the average periodic motion about the centre.
    hip = (p[:, 19] + p[:, 15]) / 2
    motion = sosfiltfilt(
        butter(3, 0.3, btype="highpass", fs=HZ, output="sos"), hip, axis=0
    )
    out = {
        "lateral": motion @ lateral * 1000,
        "vertical": motion[:, 2] * 1000,
        "advance": motion @ front * 1000,
        "pelvis": yaw(15, 19),
        "roll": tilt(15, 19),
        "chest": yaw(8, 12),
        "bend": tilt(8, 12),
        "lean": angle(x[:, 5], z[:, 5] - z[:, 0]),
        "sway": angle(y[:, 5], z[:, 5] - z[:, 0]),
    }
    for side, i, j in [("R", 15, 8), ("L", 19, 12)]:
        out.update(
            {
                side + "thigh": pitch(i, i + 1),
                side + "shank": pitch(i + 1, i + 2),
                side + "spread": spread(i, i + 1),
                side + "lower": spread(i + 1, i + 2),
                side + "foot": sole(i + 2),
                side + "toe": sole(i + 3),
                side + "arm": pitch(j, j + 1),
                side + "elbow": pitch(j + 1, j + 2),
            }
        )
    return out


def prepare(m):
    import numpy as np

    if any(not np.isfinite(a).all() for a in m.values()):
        return "missing"
    p = m["pos"]
    frame = axes(p)
    if frame is None:
        return "orientation"
    f, l = frame
    trace = (p[:, 17:19] - p[:, 0:1]) @ f
    raw = landmarks(trace, HZ, TRIM)
    if len(raw) < MIN_CYCLES:
        return "cycles"
    stride = raw[:, 2] - raw[:, 0]
    adjusted = raw - stride[:, None] * np.array([OFFSET[0], OFFSET[1], OFFSET[0]])
    if np.any(np.diff(adjusted, axis=1) <= 0):
        raise ValueError("Reversed phases")
    poses = geometry(p, m["quat"], f, l)
    kin = phase(np.column_stack(list(poses.values())), adjusted).mean(axis=0)
    joint = phase(m["angles"][:, [14, 15, 16, 18, 19, 20], 2], adjusted).mean(axis=0)
    return {
        "spm": 120 * HZ / stride.mean(),
        "duty": 100 * np.mean((raw[:, 1] - raw[:, 0]) / stride),
        "cycles": adjusted,
        "pose": dict(zip(poses, kin.T, strict=True)),
        "joint": joint,
    }


def activity(values, frames, cycles):
    """MAV in V at the timestamps supplied with the source. No MVC inference."""
    import numpy as np

    if values is None:
        return "missing"
    good = values[(values[:, 1:] > 0).all(axis=1)]
    if (
        not len(good)
        or abs(good[-1, 0] - frames / HZ) > 0.6
        or good[0, 0] > 0.15
        or np.diff(good[:, 0]).max() > 0.07
    ):
        return "clock"
    tick = good[:, 0]
    raw = good[:, 1:] * 1e6
    scale = np.percentile(
        raw[(tick >= TRIM) & (tick <= frames / HZ - TRIM)], 95, axis=0
    )
    if np.any(scale <= 0):
        return "inactive"

    def aggregate(offset):
        volt = phase(raw, cycles, (tick + offset) * HZ)
        return np.median(volt, axis=0)

    mv = aggregate(0)
    return {
        "unit": mv,
        "score": mv / scale,
        "earlier": aggregate(-PERIOD / 2) / scale,
        "later": aggregate(PERIOD / 2) / scale,
    }


def force_wave(signal):
    """Index the force stream only by its own right-belt crossings."""
    import numpy as np

    if isinstance(signal, str):
        return signal
    cycles = belt_strides(signal[:, 1])
    if len(cycles) < MIN_CYCLES:
        return "cycles"
    stride = cycles[:, 2] - cycles[:, 0]
    return {
        "spm": 120000 / stride.mean(),
        "duty": 100 * np.mean((cycles[:, 1] - cycles[:, 0]) / stride),
        "count": len(cycles),
        "curve": phase(signal[:, ::-1], cycles).mean(axis=0),
    }


def summary(values, precision=2, median=False):
    """Quantiles across participants at each phase, in channel-major order."""
    import numpy as np

    v = np.asarray(values)
    center = np.median(v, axis=0) if median else v.mean(axis=0)
    low, high = np.percentile(v, [25, 75], axis=0)
    return {
        k: x.T.round(precision).tolist()
        for k, x in [("center", center), ("q1", low), ("q3", high)]
    }


def peak_shift(signal, shifted):
    import numpy as np

    delta = np.abs(np.argmax(shifted, axis=0) - np.argmax(signal, axis=0))
    return np.minimum(delta, PHASES - delta)


def compile_speed(speed, case, poses, emg, force):
    import numpy as np

    raw = [k for k in poses if k[1] == speed]
    e = [k for k in emg if k[1] == speed]
    f = [k for k in force if k[1] == speed]
    if not (min(len(raw), len(e), len(f)) >= 30 and set(e) <= set(raw)):
        raise ValueError("Coverage")

    def round1(array):
        return float(round(float(np.mean(array)), 2))

    def profile(name):
        return np.median([emg[k][name] for k in e], axis=0)

    signal = profile("score")
    shift = [peak_shift(signal, profile(name)) for name in ("earlier", "later")]
    swing = {
        key: np.median([poses[k]["pose"][key] for k in raw], axis=0).round(3).tolist()
        for key in poses[raw[0]]["pose"]
    }
    return {
        "speed": speed,
        "screen": dict(case),
        "motion": {
            "n": len(raw),
            "strides": sum(len(poses[k]["cycles"]) for k in raw),
            "cadence": round1([poses[k]["spm"] for k in raw]),
            "stance": round1(
                [poses[k]["duty"] - 100 * (OFFSET[1] - OFFSET[0]) for k in raw]
            ),
            "pose": swing,
            "angles": summary([poses[k]["joint"] for k in raw]),
        },
        "emg": {
            "n": len(e),
            "strides": sum(len(poses[k]["cycles"]) for k in e),
            "mav": profile("unit").T.round(2).tolist(),
            "amplitude": summary([emg[k]["score"] * 100 for k in e], 1, median=True),
            "peak": np.argmax(signal, axis=0).tolist(),
            "sensitivity": np.max(shift, axis=0).tolist(),
        },
        "belt": {
            "n": len(f),
            "strides": sum(force[k]["count"] for k in f),
            "cadence": round1([force[k]["spm"] for k in f]),
            "stance": round1([force[k]["duty"] for k in f]),
            "force": summary([force[k]["curve"] * 100 for k in f], 1),
        },
    }


def paired(poses, force):
    import pandas as pd

    both = sorted(poses.keys() & force.keys())
    frame = pd.DataFrame(
        [
            {
                "ID": key[0],
                "baseline": poses[key]["duty"],
                "actual": force[key]["duty"],
                "cadence": poses[key]["spm"],
                "rate": force[key]["spm"],
            }
            for key in both
        ]
    )
    frame["candidate"] = frame.baseline - 100 * (OFFSET[1] - OFFSET[0])
    cadence = (frame.cadence - frame.rate).abs().groupby(frame.ID).mean()
    return {
        "n": int(frame.ID.nunique()),
        "trials": len(frame),
        "cadenceMAE": round(float(cadence.mean()), 3),
        "rawBias": round(
            float((frame.baseline - frame.actual).groupby(frame.ID).mean().mean()), 2
        ),
        **score(frame, "actual", "candidate", "baseline"),
    }


def analyze(directory, stream=recordings, plates=belt_data):
    manifest = gait_manifest(directory)
    motion = {}
    emg = {}
    forces = {}
    audit = defaultdict(Counter)
    for uid, speed, batch in stream(directory, manifest):
        v = round(3.6 * float(speed), 2)
        key = uid, v
        audit[v]["imu"] += 1
        out = prepare(batch)
        if isinstance(out, str):
            audit[v]["imu_" + out] += 1
            continue
        motion[key] = out
        activity_data = activity(
            read_emg(directory, manifest, uid, speed), len(batch["pos"]), out["cycles"]
        )
        if isinstance(activity_data, str):
            audit[v]["emg_" + activity_data] += 1
        else:
            emg[key] = activity_data
    for uid, v, signal in plates(directory):
        audit[v]["force"] += 1
        wave = force_wave(signal)
        if isinstance(wave, str):
            audit[v]["force_" + wave] += 1
        else:
            forces[uid, v] = wave
    checks = paired(motion, forces)
    out = [compile_speed(v, audit[v], motion, emg, forces) for v in SPEEDS]
    return {"comparison": checks, "speeds": out}


def export(data):
    return (
        "// Katmah et al. and Fukuchi et al. CC BY 4.0, reanalysis in tools/evidence/GAIT.md.\n(globalThis.HWMStudio ||= {}).GaitData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = analyze(args.directory)
    print(data["comparison"])
    for group in data["speeds"]:
        print(
            group["speed"],
            group["screen"],
            [(group[m]["n"], group[m]["strides"]) for m in ("motion", "emg", "belt")],
        )
        print("peak", group["emg"]["peak"], "shift", group["emg"]["sensitivity"])
    dest = DYNAMICS.with_name("hwm_gait_data.js")
    text = export(data)
    if args.check:
        if dest.read_text() != text:
            raise SystemExit("Stride estimates changed")
    else:
        dest.write_text(text)
