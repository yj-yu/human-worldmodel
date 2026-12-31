"""Audit native articular bone meshes at the packed stair animation knots.

Optional local check. Use python-fcl 0.7.0.10 and Node 24.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

HERE = Path(__file__).resolve().parent
REPORT = HERE / "stairs_bones.json"
PAIRS = ((0, 1), (0, 2), (1, 2), (0, 3))
NAMES = ("femur", "tibia", "patella", "fibula")
IDS = {"right": (1059, 1068, 1066, 1060), "left": (1022, 1031, 1029, 1023)}


def shape(folder, key, count):
    import fcl

    xyz = (
        np.fromfile(folder / f"{key}.bin", dtype="<f4").reshape(-1, 3).astype(float)
        * 1000
    )
    ix = np.fromfile(folder / f"{key}.tri", dtype="<u4").reshape(-1, 3).astype(np.int32)
    if (
        len(ix) != count
        or ix.min() < 0
        or ix.max() >= len(xyz)
        or not np.isfinite(xyz).all()
    ):
        raise ValueError("Corrupt surface")
    bvh = fcl.BVHModel()
    bvh.beginModel(len(ix), len(xyz))
    bvh.addSubModel(xyz, ix)
    bvh.endModel()
    return fcl.CollisionObject(bvh)


def motions(rows):
    # The JS emitter stores the image of each basis vector in a row.
    # Convert all moving bones to coordinates of the fixed femur.
    angle = np.array([q[0] for q in rows])
    r = np.asarray([q[1:] for q in rows])
    v = r[:, :, :3]
    d = r[:, :, 3, :] * 1000
    inv = v[:, 0].transpose(0, 2, 1)
    a = v @ inv[:, None]
    b = np.einsum("jki,jil->jkl", d - d[:, 0, None, :], inv)
    if (
        r.shape != (len(angle), 3, 4, 3)
        or not np.isfinite(r).all()
        or not np.allclose(a[:, 0], np.eye(3), atol=1e-6)
        or not np.allclose(np.linalg.det(a), 1, atol=1e-6)
    ):
        raise ValueError("Invalid packed rigid transform")
    return angle, a, b


def sample(folder, segments, side, rows):
    import fcl

    keys = IDS[side]
    objects = [shape(folder, key, segments[key]["triangles"]) for key in keys]
    q, a, b = motions(rows)
    selected = {
        int(np.argmin(abs(q - u))) for u in (q.min(), 15, 30, 45, 60, 75, q.max())
    }
    out = []
    gaps = []
    for j, flex in enumerate(q):
        for k, idx in [(1, 1), (2, 2), (3, 1)]:
            objects[k].setTransform(fcl.Transform(a[j, idx].T.copy(), b[j, idx]))
        out.append(
            [
                fcl.collide(
                    objects[i],
                    objects[l],
                    fcl.CollisionRequest(),
                    fcl.CollisionResult(),
                )
                > 0
                for i, l in PAIRS
            ]
        )
        if j in selected:
            gap = [
                fcl.distance(
                    objects[i], objects[l], fcl.DistanceRequest(), fcl.DistanceResult()
                )
                for i, l in PAIRS
            ]
            gaps.append([round(float(flex), 2), *[round(float(v), 2) for v in gap]])
    return {
        "triangles": {
            name: segments[key]["triangles"]
            for name, key in zip(NAMES, keys, strict=True)
        },
        "poses": len(q),
        "intersections": np.sum(out, axis=0).tolist(),
        "sampleFlexDegAndGapsMm": sorted(gaps),
    }


def audit():
    with TemporaryDirectory() as d:
        subprocess.run(["node", HERE / "stairs_bones.cjs", d], check=True, timeout=90)
        data = json.loads((Path(d) / "axes.json").read_text())
        segments = {s["id"]: s for s in data["segments"]}
        return {
            "pairs": [[NAMES[i], NAMES[j]] for i, j in PAIRS],
            **{
                side: sample(Path(d), segments, side, data["motion"][s])
                for s, side in [("-1", "right"), ("1", "left")]
            },
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true")
    action.add_argument("--write", action="store_true")
    action.add_argument("--print", dest="show", action="store_true")
    args = parser.parse_args()
    result = audit()
    encoded = json.dumps(result, sort_keys=True, indent=2, allow_nan=False) + "\n"
    if args.show:
        print(encoded, end="")
    elif args.write:
        REPORT.write_text(encoded, encoding="utf-8")
    elif REPORT.read_text(encoding="utf-8") != encoded:
        raise SystemExit("Stale stairs_bones.json")
    totals = {k: result[k]["intersections"] for k in IDS}
    print("Intersecting poses per pair", totals)
    if not args.show and any(any(v) for v in totals.values()):
        raise SystemExit("A knee mesh still intersects")


if __name__ == "__main__":
    main()
