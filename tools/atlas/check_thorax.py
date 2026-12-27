"""Check whole-body lung clearance against the surrounding reference meshes.

Requires Node, NumPy and embreex. Run from any directory. All inputs come
from the shipped studio. The two directed edge tests look for surface
crossings on sampled poses. This is not a continuous contact solver.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from base64 import b64decode
from pathlib import Path

import numpy as np
from embreex import mesh_construction, rtcore_scene


def unpack(value, dtype):
    return np.frombuffer(b64decode(value, validate=True), dtype=dtype).reshape(-1, 3)


def surface(points, faces):
    scene = rtcore_scene.EmbreeScene()
    mesh = mesh_construction.TriangleMesh(scene, vertices=points, indices=faces)
    tri = points[faces]
    tri = tri[(tri[:, :, 1].max(axis=1) > 0.98) & (tri[:, :, 1].min(axis=1) < 1.55)]
    starts = tri.reshape(-1, 3)
    diff = (np.roll(tri, 1, 1) - tri).reshape(-1, 3)
    keep = np.sum(diff * diff, axis=1) > 0
    return scene, mesh, starts[keep], diff[keep]


def crossings(a, b):
    count = 0
    for source, target in ((a, b), (b, a)):
        dist = target[0].run(source[2], source[3], query="DISTANCE")
        count += int(np.sum(dist <= 1))
    return count


def verify(steps: int, pumps: int) -> None:
    command = ["node", str(Path(__file__).with_suffix(".cjs")), str(steps), str(pumps)]
    failures = []
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        if not proc.stdout:
            raise RuntimeError("Missing geometry stream")
        faces = {
            k: unpack(v, "<i4") for k, v in json.loads(proc.stdout.readline()).items()
        }
        expected = {
            "lung",
            "diaphragm",
            "skin",
            "heart",
            "thorax",
            "spine",
            "spleen",
            "liver",
            "kidney",
        }
        if faces.keys() != expected or any(len(v) == 0 for v in faces.values()):
            raise ValueError("Unexpected surface set")
        count = 0
        for line in proc.stdout:
            row = json.loads(line)
            v = row["surfaces"]
            if v.keys() != expected or len(v["heart"]) != pumps + 1:
                raise ValueError("Incomplete pose")
            fixed = {
                k: surface(unpack(v[k], "<f4"), faces[k]) for k in v if k != "heart"
            }
            for k in v:
                if k == "lung":
                    continue
                models = (
                    (surface(unpack(x, "<f4"), faces[k]) for x in v[k])
                    if k == "heart"
                    else [fixed[k]]
                )
                for phase, other in enumerate(models):
                    hits = crossings(fixed["lung"], other)
                    if hits:
                        failures.append((row["volume"], k, phase, hits))
            for k in ("liver", "spleen", "skin"):
                hits = crossings(fixed[k], fixed["thorax"])
                if hits:
                    failures.append((row["volume"], "thorax/" + k, 0, hits))
            for k in ("kidney", "diaphragm"):
                hits = crossings(fixed[k], fixed["liver"])
                if hits:
                    failures.append((row["volume"], "liver/" + k, 0, hits))
            count += 1
        if proc.wait() or count != steps + 1:
            raise RuntimeError("Incomplete scan")
    print(
        f"{steps + 1} inflation levels, {pumps + 1} cardiac contraction levels, {len(failures)} crossing cases"
    )
    if failures:
        raise ValueError(failures[:16])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=40)
    parser.add_argument("--pumps", type=int, default=8)
    args = parser.parse_args()
    verify(args.steps, args.pumps)
