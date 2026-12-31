"""Pool the ten out-of-fold stair descents for the interactive research note.

Reznick et al. 2021, normalized stair kinematics, CC0. Store only
means over participants. Keep mean individual error separate from
the distance between mean curves.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import stairs_motion as m
else:
    import stairs_motion as m

TRACES = m.HERE / "stairs_traces.json"


def aggregate(x):
    if x.shape != (10, 2, 4, 3, 150):
        raise ValueError("Expected ten participants and all four risers")
    held = [m.fold(x, i) for i in range(len(x))]
    result = np.stack([target for target, _, _ in held])
    out = {"observed": result.mean(axis=0)}
    for key in ("aligned", "separate", "nearest"):
        pred = np.stack([p[key] for _, p, _ in held])
        out[key] = pred.mean(axis=0)
        out[key + "MAE"] = np.abs(pred - result).mean(axis=0)
    return [
        {
            "rise": int(mm),
            "joint": joint,
            **{k: arr[i, j].tolist() for k, arr in out.items()},
        }
        for i, mm in enumerate(m.RISER[1:3])
        for j, joint in enumerate(m.JOINTS)
    ]


def export(path, write):
    angles, counts, _ = m.load(path)
    m.confirm(m.RESULT, m.encode(m.report(angles, counts)), False)
    rows = aggregate(angles[:, :, :, m.MODES.index("s3")])
    serial = (
        json.dumps(
            m.neat(rows, 5), sort_keys=True, separators=(",", ":"), allow_nan=False
        )
        + "\n"
    )
    m.confirm(TRACES, serial, write)
    print("Verified six aggregate kinematic comparisons at 150 phases each.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = parser.parse_args()
    export(args.source, args.write)
