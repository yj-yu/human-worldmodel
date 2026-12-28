"""Independent overground checks in the Schreiber & Moissenet C3D release.

See OVERGROUND.md for the event windows, conditioning, units and license.
Do not commit the archive or any single-subject data.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from cadence import predict, score
from ergometry import DYNAMICS
from gait_timing import OFFSET, verify_file

ARCHIVE = "e11f0f85424e7630d32dbeb8b37bf78d470dcb34c0f461417671ce7d146eaec5"
CONDITIONS = ["C1", "C2", "C3", "C4", "C5"]
NATURAL = ("C4", "C5")
CHANNELS = (
    "R_tibialis_anterior",
    "R_soleus",
    "R_gastrocnemius_medialis",
    "R_vastus_medialis",
    "R_rectus_femoris",
    "R_semitendinosus",
    "R_gluteus_maximus",
    "R_gluteus_medius",
)
RATE = 100
FREQUENCY = 1500


def trials(folder, *, platforms=False, conditions=CONDITIONS):
    """Re-use one temporary filename. Treat archive names only as metadata."""
    import ezc3d

    path = folder / "sch-v8.zip"
    verify_file(path, ARCHIVE)
    with ZipFile(path) as archive, TemporaryDirectory() as temp:
        source = Path(temp) / "walk.c3d"
        for name in sorted(archive.namelist()):
            if "_C" not in name or not name.endswith(".c3d"):
                continue
            person, condition, _ = Path(name).stem.split("_")
            if condition not in CONDITIONS:
                raise ValueError("Unexpected condition")
            if condition not in conditions:
                continue
            source.write_bytes(archive.read(name))
            yield person, condition, ezc3d.c3d(str(source), extract_forceplat_data=platforms)


def events(params, side):
    """One complete stride. Ignore a toe-off outside the two contacts."""
    by_label = params["LABELS"]["value"]
    by_context = params["CONTEXTS"]["value"]
    clocks = params["TIMES"]["value"]
    times = clocks[0] * 60 + clocks[1]
    triples = list(zip(by_label, by_context, times, strict=True))
    marks = sorted(
        float(t)
        for label, key, t in triples
        if key == side and label.startswith("Foot Strike")
    )
    if len(marks) != 2:
        return None
    a, b = marks
    off = [
        float(t)
        for label, key, t in triples
        if key == side and label == "Foot Off" and a < t < b
    ]
    if (
        len(off) != 1
        or not 0.6 <= b - a <= 4.5
        or not 0.45 <= (off[0] - a) / (b - a) <= 0.9
    ):
        return None
    return a, off[0], b


def quantities(c):
    import numpy as np

    p = c["parameters"]
    if not (
        p["POINT"]["UNITS"]["value"] == ["mm"]
        and p["POINT"]["RATE"]["value"][0] == RATE
        and p["ANALOG"]["RATE"]["value"][0] == FREQUENCY
        and c["header"]["points"]["first_frame"] == 0
    ):
        raise ValueError("Check units and time origin")
    labels = p["SUBJECT"]["LABELS"]["value"]
    meta = dict(zip(labels, p["SUBJECT"]["VALUES"]["value"], strict=True))
    units = dict(zip(labels, p["SUBJECT"]["UNITS"]["value"], strict=True))
    if units["height"] != "m" or units["weight"] != "kg":
        raise ValueError("Subject units")
    analog = c["data"]["analogs"][0]
    point = c["data"]["points"][:3].transpose(1, 2, 0)
    names = p["ANALOG"]["LABELS"]["value"]
    signals = dict(zip(names, analog, strict=True))
    scale = dict(zip(names, p["ANALOG"]["UNITS"]["value"], strict=True))
    if not all(scale[k] == "V" for k in CHANNELS) or not all(
        scale[k] == "N" for k in ("Fx1", "Fy1", "Fz1", "Fx2", "Fy2", "Fz2")
    ):
        raise ValueError("Analog units")
    plate = -np.stack([signals["Fz1"], signals["Fz2"]])
    xyz = dict(zip(p["POINT"]["LABELS"]["value"], point, strict=True))
    right = events(p["EVENT"], "Right")
    if not right:
        return "cycle"
    mid = (xyz["L_FTC"] + xyz["R_FTC"]) * 0.5
    if not np.isfinite(mid).all() or (mid[:, 2] < 250).any():
        return "pelvis"
    direction = np.sign(mid[-1, 0] - mid[0, 0])
    if direction * np.median(xyz["L_FTC"][:, 1] - xyz["R_FTC"][:, 1]) <= 0:
        return "direction"
    return {
        "xyz": xyz,
        "force": plate,
        "signals": signals,
        "direction": direction,
        "origin": mid,
        "right": right,
        "left": events(p["EVENT"], "Left"),
        "weight": float(meta["weight"]),
        "height": round(float(meta["height"]) * 100, 3),
    }


def velocity(mid, clock):
    import numpy as np

    if not clock:
        return float("nan")
    a, _, b = clock
    if a < 0 or b > (len(mid) - 1) / RATE + 0.0001:
        return float("nan")
    x0, x1 = np.interp([a, b], np.arange(len(mid)) / RATE, mid[:, 0])
    return abs(x1 - x0) * 0.0036 / (b - a)


def extremum(series, mark, period, *, minimum=False):
    """Local phase check only, with no search beyond either cropped edge."""
    import numpy as np

    lo = math.ceil((mark - 0.18 * period) * RATE - 1e-4)
    hi = math.floor((mark + 0.18 * period) * RATE + 1e-4)
    if lo < 0 or hi >= len(series):
        return None
    values = series[lo : hi + 1]
    if not np.isfinite(values).all():
        return None
    k = int(np.argmin(values) if minimum else np.argmax(values))
    if k in (0, len(values) - 1):
        return None
    return (lo + k) / RATE


def force_edge(force, mark, *, off):
    """Rising crossing or first sample below 5 N. Both plates share a clock."""
    import numpy as np

    crossing = np.diff((force >= 5).astype(np.int8), axis=1)
    times = (np.where(crossing == (-1 if off else 1))[1] + 1) / FREQUENCY
    near = times[np.abs(times - mark) <= 0.0300001]
    return float(near[0]) if len(near) == 1 else None


def measure(q):
    import numpy as np

    a, b, c = q["right"]
    mid = q["origin"]
    dt = c - a
    row = {
        "height": q["height"],
        "cadence": 120 / dt,
        "rightSpeed": velocity(mid, q["right"]),
        "leftSpeed": velocity(mid, q["left"]),
        "stancePct": 100 * (b - a) / dt,
    }
    edge = (len(mid) - 1) / RATE
    onset = max((a, c), key=lambda x: min(x, edge - x))
    xyz = q["xyz"]
    positions = [xyz["R_FAL"], (xyz["R_FM1"] + xyz["R_FM5"]) * 0.5]
    for i, (key, mark) in enumerate([("on", onset), ("off", b)]):
        plate = force_edge(q["force"], mark, off=bool(i))
        point = positions[i]
        u = q["direction"] * (point[:, 0] - mid[:, 0])
        peak = extremum(u, mark, dt, minimum=bool(i))
        for tag, t in (("Label", mark), ("Plate", plate)):
            ref = np.nan if t is None or peak is None else t
            value = np.nan if peak is None else 1000 * (peak - ref)
            row[key + tag] = value
            row[key + tag + "Adj"] = value - 1000 * dt * OFFSET[i]
    return row


def timing(df):
    out = {}
    for name in ["onLabel", "offLabel", "onPlate", "offPlate"]:
        frame = df.dropna(subset=[name]).copy()
        if frame.ID.nunique() < 5:
            continue
        frame["zero"] = 0
        out[name] = {
            "n": int(frame.ID.nunique()),
            "count": len(frame),
            "rawBias": round(float(frame[name].groupby(frame.ID).mean().mean()), 2),
            **score(frame, "zero", name + "Adj", name),
        }
    return out


def cadence(df, key):
    eligible = df.loc[df[key].between(1.6, 6.5) & df.height.between(130, 220)].copy()
    if eligible.ID.nunique() < 5:
        return None
    eligible["v"] = eligible[key]
    scored = predict(eligible)
    return {
        "n": int(eligible.ID.nunique()),
        "count": len(eligible),
        "speed": round(float(eligible.v.groupby(eligible.ID).mean().mean()), 2),
        **score(scored, "cadence", "spm", "noHeight", "fixed"),
    }


def compare(df):
    cells = {
        "natural": df.condition.isin(NATURAL),
        "paced": ~df.condition.isin(NATURAL),
        **{k: df.condition == k for k in CONDITIONS},
    }
    return {
        k: {
            "n": int(g.ID.nunique()),
            "trials": len(g),
            "right": cadence(g, "rightSpeed"),
            "left": cadence(g, "leftSpeed"),
            "timing": timing(g),
        }
        for k, sel in cells.items()
        if len(g := df.loc[sel])
    }


def analyse(directory):
    import pandas as pd

    checks = Counter()
    rows = []
    for participant, condition, trace in trials(directory):
        checks["available"] += 1
        q = quantities(trace)
        if isinstance(q, str):
            checks[q] += 1
            continue
        checks["accepted"] += 1
        rows.append({"ID": participant, "condition": condition, **measure(q)})
    df = pd.DataFrame.from_records(rows)
    return {"screen": dict(checks), "checks": compare(df)}


def publish(report, check=False):
    js = (
        "// Schreiber & Moissenet, Figshare v8, CC BY 4.0. Analysis in tools/evidence/OVERGROUND.md.\n"
        "(globalThis.HWMStudio ||= {}).Walkway = "
        + json.dumps(report, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_walkway.js")
    if check:
        if path.read_text() != js:
            raise SystemExit("Walkway summary changed")
    else:
        path.write_text(js)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = analyse(args.directory)
    print(json.dumps(report, ensure_ascii=False))
    publish(report, args.check)
