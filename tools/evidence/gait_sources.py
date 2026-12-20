"""Stream checked, selected inertial and EMG members. Never extract the tar.

Source: Katmah et al., PhysioNet 1.0.0. Only aggregate output may be
included in the Gait lab. See GAIT.md for source details and processing.
"""

from __future__ import annotations

import io
import re
import tarfile

from ergometry import verify
from gait_timing import verify_file

HZ = 60
PERIOD = 0.06230769230769231
SIDES = ("Right", "Left")
MUSCLES = (
    "TIBIALIS ANTERIOR",
    "VASTUS LATERALIS",
    "RECTUS FEMORIS",
    "GASTROCNEMIUS MEDIAL HEAD",
    "SEMITENDINOSUS",
    "GASTROCNEMIUS LATERAL HEAD",
)
SELECT = {
    "Segment_Position": "pos",
    "Segment_Orientation_-_Quat": "quat",
    "Joint_Angles_ZXY": "angles",
}
SEGMENTS = ["Pelvis", "L5", "L3", "T12", "T8", "Neck", "Head"]
for group in [
    ("Shoulder", "Upper Arm", "Forearm", "Hand"),
    ("Upper Leg", "Lower Leg", "Foot", "Toe"),
]:
    SEGMENTS.extend(side + " " + limb for side in SIDES for limb in group)


def inertial_member(stream, key):
    import numpy as np
    import pandas as pd

    df = pd.read_csv(stream, dtype="float64")
    cols = list(df.columns)[1:]
    if not np.array_equal(df.iloc[:, 0], np.arange(len(df))):
        raise ValueError("Incomplete motion sequence")
    if key == "angles":
        last = [
            s
            + " "
            + joint
            + " "
            + (
                "Dorsiflexion/Plantarflexion"
                if joint == "Ankle"
                else "Flexion/Extension"
            )
            for s in SIDES
            for joint in ("Hip", "Knee", "Ankle", "Ball Foot")
        ]
        if len(cols) != 66 or cols[-22::3] != last:
            raise ValueError("Check lower-limb angle fields")
        components = 3
    else:
        axes = ("x", "y", "z") if key == "pos" else ("q0", "q1", "q2", "q3")
        if cols != [f"{name} {axis}" for name in SEGMENTS for axis in axes]:
            raise ValueError(f"Unexpected segment order in {key}")
        components = len(axes)
    return df.to_numpy(copy=False)[:, 1:].reshape(len(df), -1, components)


def recordings(directory, manifest):
    file = "Dataset/IMU_Data/IMU.tar.gz"
    verify_file(directory / file, manifest[file])
    pending = {}
    completed = set()
    with tarfile.open(directory / file, mode="r|gz", bufsize=1024 * 1024) as ar:
        for entry in ar:
            if not entry.isfile():
                continue
            match = re.fullmatch(r"IMU_(S\d+)_(0\.5|0\.75|1)/([^/]+)\.csv", entry.name)
            if not match:
                raise ValueError("Unexpected IMU file")
            subject, speed, name = match.groups()
            if name not in SELECT:
                continue
            k = SELECT[name]
            pair = subject, speed
            batch = pending.setdefault(pair, {})
            if pair in completed or k in batch or not 2000 < entry.size < 32 * 1024**2:
                raise ValueError("Unexpected member size or duplicate")
            # The archive is streamed, so buffer only this member for pandas.
            f = ar.extractfile(entry)
            if f is None:
                raise ValueError("Missing motion file")
            batch[k] = inertial_member(io.BytesIO(f.read()), k)
            if len(batch) == len(SELECT):
                if len({len(a) for a in batch.values()}) != 1:
                    raise ValueError("Unaligned IMU sources")
                yield subject, speed, pending.pop(pair)
                completed.add(pair)
    if pending or len(completed) != 170:
        raise ValueError("Check IMU inventory")


def read_emg(directory, manifest, subject, speed):
    import numpy as np
    import pandas as pd

    name = f"Dataset/EMG_Data/EMG_{subject}_{speed}.csv"
    if name not in manifest:
        return None
    data = pd.read_csv(io.BytesIO(verify(directory / name, manifest[name])))
    names = [f"{side} {muscle}" for muscle in MUSCLES for side in ("R", "L")]
    if list(data.columns) != ["X [s]"] + [
        f"{m}: EMG {j + 1}->MAV [Volts]" for j, m in enumerate(names)
    ]:
        raise ValueError("Check EMG fields or units")
    values = data.to_numpy(dtype=float)
    if not np.isfinite(values).all() or not np.allclose(
        values[:, 0], np.arange(1, len(data) + 1) * PERIOD, rtol=0, atol=1e-7
    ):
        raise ValueError("Check EMG time and missing samples")
    return values
