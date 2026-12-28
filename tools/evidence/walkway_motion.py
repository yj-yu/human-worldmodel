"""Walking on a level walkway. Derive assigned limb signals and display poses.

Schreiber & Moissenet, Figshare 7734767 v8, CC BY 4.0. See OVERGROUND.md.
Raw rows stay in the user's temporary research workspace.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from ergometry import DYNAMICS
from gait_cycle import peak_shift, summary
from overground import (
    ARCHIVE,
    CHANNELS,
    FREQUENCY,
    NATURAL,
    RATE,
    quantities,
    trials,
    velocity,
    verify_file,
)

PHASES = 100
SITES = ("FJ1439", "FJ1437", "FJ1397", "FJ1443", "FJ1433", "FJ1436", "FJ1418", "FJ1419")


def standing(folder):
    import ezc3d

    path = folder / "sch-v8.zip"
    verify_file(path, ARCHIVE)
    poses = {}
    with ZipFile(path) as archive, TemporaryDirectory() as temp:
        src = Path(temp) / "standing.c3d"
        for name in archive.namelist():
            if not name.endswith("_ST.c3d"):
                continue
            src.write_bytes(archive.read(name))
            c = ezc3d.c3d(str(src))
            meta = c["parameters"]["POINT"]
            if meta["UNITS"]["value"] != ["mm"]:
                raise ValueError("Static marker unit")
            labels = meta["LABELS"]["value"]
            p = c["data"]["points"][:3].transpose(1, 2, 0)
            if p.shape != (len(labels), 1, 3):
                raise ValueError("Static reference")
            xyz = dict(zip(labels, p, strict=True))
            # Several static trials are perpendicular to the walkway.
            # Resolve the full heading, not just the walking direction.
            aligned = align_static(xyz)
            rest = angles(aligned, 1)
            # A heel above the malleolus is inconsistent with a flat
            # standing reference. Do not guess whether labels swapped.
            if all(
                abs(rest[side + "foot"][0]) <= 15
                and aligned[side + "_FCC"][0, 2] < aligned[side + "_TAM"][0, 2]
                for side in ("R", "L")
            ):
                poses[Path(name).stem.split("_")[0]] = rest
    return poses


def resample(series, times, hz):
    import numpy as np

    if not np.all(np.isfinite(series)) or len(series) < 2:
        raise ValueError("Incomplete series")
    source = np.arange(len(series)) / hz
    if np.min(times) < -1e-5 or np.max(times) > source[-1] + 1e-5:
        raise ValueError("Clock mismatch")
    if series.ndim == 1:
        return np.interp(times, source, series)
    return np.column_stack([np.interp(times, source, y) for y in series.T])


def align_static(xyz):
    import numpy as np

    side = (xyz["L_IAS"] + xyz["L_IPS"] - xyz["R_IAS"] - xyz["R_IPS"])[0]
    side[2] = 0
    side /= np.linalg.norm(side)
    frame = np.stack([[side[1], -side[0], 0], side, [0, 0, 1]], axis=1)
    out = {k: v @ frame for k, v in xyz.items()}
    if not all(out[k + "_FM1"][0, 0] > out[k + "_FCC"][0, 0] + 75 for k in ("L", "R")):
        raise ValueError("Static foot axis")
    return out


def angles(xyz, sign):
    """Global sagittal, coronal and horizontal projections in degrees."""
    import numpy as np

    def angle(n, d):
        return np.degrees(np.arctan2(n, d))

    def avg(*names):
        return np.mean([xyz[k] for k in names], axis=0)

    def pitch(v):
        return angle(v[:, 0] * sign, -v[:, 2])

    def lean(v):
        return angle(v[:, 2], v[:, 0] * sign)

    def spread(v):
        return angle(v[:, 1] * sign, -v[:, 2])

    def yaw(v):
        return angle(-v[:, 0] * sign, v[:, 1] * sign)

    def roll(v):
        return angle(-v[:, 2], v[:, 1] * sign)

    def upright(v):
        return angle(v[:, 0] * sign, v[:, 2])

    across = (xyz["L_IAS"] - xyz["R_IAS"] + xyz["L_IPS"] - xyz["R_IPS"]) * 0.5
    reach = avg("R_IAS", "L_IAS") - avg("L_IPS", "R_IPS")
    shoulders = xyz["L_SAE"] - xyz["R_SAE"]
    chest = avg("R_SAE", "L_SAE") - avg("L_FTC", "R_FTC")
    out = {
        "pelvis": yaw(across),
        "roll": roll(across),
        "chest": yaw(shoulders),
        "bend": roll(shoulders),
        "lean": upright(chest),
        "sway": angle(chest[:, 1] * sign, chest[:, 2]),
        "hipPitch": lean(reach),
    }
    for side in ["R", "L"]:

        def at(k, side=side):
            return xyz[side + "_" + k]

        knee = (at("FLE") + at("FME")) * 0.5
        ankle = (at("FAL") + at("TAM")) * 0.5
        metatarsals = (at("FM1") + at("FM5")) * 0.5
        elbow = (at("HLE") + at("HME")) * 0.5
        wrist = (at("RSP") + at("UHE")) * 0.5
        upper = knee - at("FTC")
        lower = ankle - knee
        out.update(
            {
                side + "thigh": pitch(upper),
                side + "shank": pitch(lower),
                side + "spread": spread(upper),
                side + "lower": spread(lower),
                side + "foot": lean(metatarsals - at("FCC")),
                side + "arm": pitch(elbow - at("SAE")),
                side + "elbow": pitch(wrist - elbow),
            }
        )
    return out


def sample_times(q):
    import numpy as np

    a, _, c = q["right"]
    return a + (c - a) * np.arange(PHASES) / PHASES


def movement(q, reference):
    import numpy as np

    xyz, sign = q["xyz"], q["direction"]
    a, b, c = q["right"]
    start, off, stop = q["left"]
    times = sample_times(q)
    pose = {}
    raw = angles(xyz, sign)
    for key, y in raw.items():
        # The standing arms may be out to the sides. Preserve the actual
        # arm inclinations in the walking trial, independent of that pose.
        z = resample(y, times, RATE)
        if not key.endswith(("arm", "elbow")):
            z -= reference[key][0]
        pose[key] = z
    center = resample(q["origin"], times, RATE)
    limits = resample(q["origin"], np.array([a, c]), RATE)
    center -= limits[0] + (limits[1] - limits[0]) * np.arange(PHASES)[:, None] / PHASES
    center -= center.mean(axis=0)
    pose["advance"], pose["lateral"], pose["vertical"] = (center * [sign, sign, 1]).T
    tilt = pose.pop("hipPitch")
    joint = []
    lengths = []
    for prefix in ("R", "L"):
        leg = pose[prefix + "thigh"]
        shin = pose[prefix + "shank"]
        foot = pose[prefix + "foot"]
        joint.extend([leg - tilt, leg - shin, foot - shin])
        ankle = (xyz[prefix + "_FAL"] + xyz[prefix + "_TAM"]) * 0.5
        knee = (xyz[prefix + "_FME"] + xyz[prefix + "_FLE"]) * 0.5
        segments = np.linalg.norm(knee - xyz[prefix + "_FTC"], axis=1) + np.linalg.norm(
            ankle - knee, axis=1
        )
        lengths.append(np.median(resample(segments, times, RATE)))
        if not 550 < lengths[-1] < 1220:
            raise ValueError("Marker leg length")
        height = resample(ankle[:, 2], times, RATE)
        # Offset relative to the low part of stance, as a fraction of
        # marker leg length. Avoid assuming marker and joint centres match.
        pose[prefix + "rise"] = (height - np.percentile(height, 10)) / lengths[-1]
        # No distal phalanx marker. Use a forefoot extension constraint
        # from heel rise until early swing, with a continuous release.
        strike, toeoff, _ = q["right" if prefix == "R" else "left"]
        phase = ((times - strike) / (c - a)) % 1
        release = np.clip((phase - (toeoff - strike) / (c - a)) / 0.12, 0, 1)
        pose[prefix + "toe"] = np.maximum(0, foot) + np.minimum(
            0, foot
        ) * release**2 * (3 - 2 * release)
    return {
        "pose": pose,
        "length": np.mean(lengths),
        "joint": np.column_stack(joint),
        "speed": velocity(q["origin"], q["right"]),
        "cadence": 120 / (c - a),
        "stance": 100 * (b - a) / (c - a),
        "leftOn": 100 * (((start - a) / (c - a)) % 1),
        "leftStance": 100 * (off - start) / (stop - start),
    }


def plate_axes(c):
    """Recover laboratory forces from each type 2 plate's own axes."""
    import numpy as np

    meta = c["parameters"]["FORCE_PLATFORM"]
    if not np.all(meta["TYPE"]["value"] == 2):
        raise ValueError("Unknown force plate type")
    matrices = []
    for i in range(2):
        corners = meta["CORNERS"]["value"][:, :, i]
        x = corners[:, 0] - corners[:, 1]
        y = corners[:, 0] - corners[:, 3]
        x /= np.linalg.norm(x)
        y /= np.linalg.norm(y)
        frame = np.stack([x, y, np.cross(x, y)])
        if (
            not np.allclose(frame @ frame.T, np.eye(3), atol=0.002)
            or frame[2, 2] > -0.99
        ):
            raise ValueError("Force plate frame")
        matrices.append(frame)
    return matrices


def choose_plate(force, clock):
    import numpy as np

    a, b, _ = clock
    pairs = []
    for i, f in enumerate(force):
        edges = np.diff((f >= 5).astype(np.int8))
        on = (np.flatnonzero(edges == 1) + 1) / FREQUENCY
        off = (np.flatnonzero(edges == -1) + 1) / FREQUENCY
        on = on[np.abs(on - a) <= 0.0300001]
        off = off[np.abs(off - b) <= 0.0300001]
        if len(on) == 1 and len(off) == 1:
            support = f[
                int((on[0] + 0.02) * FREQUENCY) : int((off[0] - 0.02) * FREQUENCY)
            ]
            if len(support) > 0 and np.min(support) >= 5:
                pairs.append((i, float(on[0]), float(off[0])))
    return pairs[0] if len(pairs) == 1 else None


def kinetics(q, matrices):
    import numpy as np

    right, left = [choose_plate(q["force"], q[k]) for k in ("right", "left")]
    if not right or not left or right[0] == left[0]:
        return "incomplete"
    times = sample_times(q)
    a, _, c = q["right"]
    weight = q["weight"] * 9.80665
    direction = q["direction"]
    profiles = []
    for i, begin, end in [right, left]:
        raw = np.column_stack(
            [q["signals"][k + str(i + 1)] for k in ("Fx", "Fy", "Fz")]
        )
        converted = raw @ matrices[i]
        if not np.allclose(converted[:, 2], q["force"][i], atol=0.01):
            raise ValueError("Vertical force orientation")
        converted *= np.array([direction, direction, 1]) * 100 / weight
        # The adjacent foot may have contacted just before this right
        # stride. Wrap that single measured contact about the stride.
        t = (times - begin) % (c - a) + begin
        trace = np.zeros((PHASES, 3))
        good = t < end
        trace[good] = resample(converted, t[good], FREQUENCY)
        profiles.append(trace)
    out = np.stack(profiles, axis=1)
    if not 80 <= out[:, :, 2].sum(axis=1).mean() <= 120 or np.max(np.abs(out)) > 200:
        return "impulse"
    return out


def voltage(q, milliseconds):
    """Centred moving mean absolute voltage on pre-filtered channels."""
    import numpy as np
    from scipy.ndimage import uniform_filter1d

    data = np.column_stack([q["signals"][name] for name in CHANNELS])
    times = sample_times(q)
    window = round(milliseconds * FREQUENCY / 1000) | 1
    mav = uniform_filter1d(np.abs(data) * 1e6, window, axis=0, mode="reflect")
    y = resample(mav, times, FREQUENCY)
    a, _, b = q["right"]
    time = np.arange(len(mav)) / FREQUENCY
    scale = np.percentile(mav[(time >= a) & (time < b)], 95, axis=0)
    if np.any(scale <= 0) or not np.isfinite(scale).all():
        raise ValueError("Missing voltage")
    return y, 100 * y / scale


def people(rows, fn, *, median=False):
    import numpy as np

    by_id = defaultdict(list)
    for person, r in rows:
        by_id[person].append(fn(r))
    if len(by_id) < 10:
        raise ValueError("Insufficient group coverage")
    centre = np.median if median else np.mean
    return np.stack([centre(items, axis=0) for items in by_id.values()])


def profile(condition, rows):
    import numpy as np

    mr = [(person, entry["movement"]) for person, entry in rows]
    fr = [(person, entry["force"]) for person, entry in rows if "force" in entry]

    def mean(key):
        return round(float(people(mr, lambda r: r[key]).mean()), 3)

    def count(pairs):
        return {"n": len({person for person, _ in pairs}), "strides": len(pairs)}

    axes = mr[0][1]["pose"].keys()
    pose = {
        k: np.median(people(mr, lambda r, k=k: r["pose"][k]), axis=0).round(3).tolist()
        for k in axes
    }
    angles = summary(people(mr, lambda r: r["joint"]), 2)

    def signal(key):
        return people(rows, lambda r: r[key], median=True)

    center = np.median(signal("normalized"), axis=0)
    shifts = [
        peak_shift(center, np.median(signal(k), axis=0)) for k in ["brief", "long"]
    ]
    force = people(fr, lambda r: r)
    # Release-specific sanity checks. These don't filter individual passes.
    cycle = force.mean(axis=0)
    if not 95 <= cycle[:, :, 2].sum(axis=1).mean() <= 105:
        raise ValueError("Check the vertical impulse")
    for side in range(2):
        local = np.roll(cycle[:, side], -50 * side, axis=0)
        if local[5:20, 0].mean() >= -2 or local[40:55, 0].mean() <= 2:
            raise ValueError("Check braking and propulsion axes")
        if local[:, 1].mean() * (1 if side == 0 else -1) <= 0:
            raise ValueError("Check mediolateral axis")
    return {
        "condition": condition,
        "speed": mean("speed"),
        "motion": {
            **count(mr),
            "markerLength": mean("length"),
            "cadence": mean("cadence"),
            "stance": mean("stance"),
            "leftOn": mean("leftOn"),
            "leftStance": mean("leftStance"),
            "pose": pose,
            "angles": angles,
        },
        "emg": {
            **count(rows),
            "sites": SITES,
            "amplitude": summary(signal("normalized"), 1, median=True),
            "mav": np.median(signal("mav"), axis=0).T.round(2).tolist(),
            "peak": np.argmax(center, axis=0).tolist(),
            "sensitivity": np.max(shifts, axis=0).tolist(),
        },
        "belt": {
            **count(fr),
            "force": summary(force[:, :, :, 2], 1),
            "anterior": summary(force[:, :, :, 0], 2),
            "lateral": summary(force[:, :, :, 1], 2),
        },
    }


def analyse(folder):
    cache = standing(folder)
    data = defaultdict(list)
    groups = (*NATURAL, "C3")
    natural, paced = Counter(), Counter()
    for person, condition, c in trials(folder, conditions=groups):
        counts = natural if condition in NATURAL else paced
        q = quantities(c)
        if (
            isinstance(q, str)
            or not q["left"]
            or not 1.6 <= velocity(q["origin"], q["right"]) <= 6.5
        ):
            counts["excluded"] += 1
            continue
        # Some recordings omit medial knee and ankle markers on both
        # sides. Do not switch joint-centre definitions between subjects.
        if not {"R_FME", "L_FME", "L_TAM", "R_TAM"} <= q["xyz"].keys():
            counts["markers"] += 1
            continue
        if person not in cache:
            counts["static"] += 1
            continue
        move = movement(q, cache[person])
        force = kinetics(q, plate_axes(c))
        mav, normalized = voltage(q, 50)
        row = {
            "movement": move,
            "mav": mav,
            "normalized": normalized,
            "brief": voltage(q, 25)[1],
            "long": voltage(q, 100)[1],
        }
        if isinstance(force, str):
            counts[force] += 1
        else:
            counts["accepted"] += 1
            row["force"] = force
        data[condition].append((person, row))
    return {
        "speeds": [profile(k, data[k]) for k in groups],
        "forceScreen": dict(natural),
        "pacedScreen": dict(paced),
    }


def publish(report, check=False):
    js = (
        "// Schreiber & Moissenet, Figshare v8, CC BY 4.0. See tools/evidence/OVERGROUND.md.\n"
        "(globalThis.HWMStudio ||= {}).WalkwayMotion = "
        + json.dumps(report, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_walkway_motion.js")
    if check:
        if path.read_text() != js:
            raise SystemExit("Overground traces changed")
    else:
        path.write_text(js)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("directory", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    data = analyse(args.directory)
    print(data["forceScreen"], data["pacedScreen"])
    for g in data["speeds"]:
        print(
            g["condition"],
            g["speed"],
            g["motion"]["n"],
            g["belt"]["n"],
            g["belt"]["strides"],
        )
    publish(data, args.check)
