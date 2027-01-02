# SPDX-License-Identifier: MIT
"""Orthographic view of a domestic event setting in the host project."""

import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from render import camera, camera_axes, settings, surface


def geometry(root):
    info = json.loads((root / "room.json").read_text())
    buf = (root / "room.bin").read_bytes()
    if hashlib.sha256(buf).hexdigest() != info["sha256"]:
        raise ValueError("Geometry does not match the room manifest")
    order = {"LE": "<", "BE": ">"}[info["byteOrder"]]
    count = info["vertices"] * 13
    v = np.frombuffer(buf, order + "f4", count).reshape(-1, 13)
    faces = np.frombuffer(buf, order + "u4", offset=count * 4).reshape(-1, 3)
    if len(faces) != info["triangles"]:
        raise ValueError("Wrong triangle count")
    rgb = np.rint(255 * v[faces[:, 0], 6:9]).astype("u4")
    ids = rgb @ np.array([65536, 256, 1], dtype="u4")
    for code in np.unique(ids):
        color = f"{int(code):06x}"
        used, idx = np.unique(faces[ids == code], return_inverse=True)
        xyz = np.ascontiguousarray(v[used, :3], dtype="f4")
        ijk = np.ascontiguousarray(idx.reshape(-1, 3), dtype="i4")
        surface("room-" + color, xyz, ijk, color)
    return info, v[:, :3]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--pixels", type=int, default=1500)
    p.add_argument("--samples", type=int, default=80)
    p.add_argument("--yaw", type=float, default=-32)
    p.add_argument("--tilt", type=float, default=48)
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    args.output = args.output.resolve()
    args.output.mkdir(exist_ok=True, parents=True)
    scene = settings(args.samples)
    info, xyz = geometry(args.directory)
    axes = camera_axes(args.yaw, args.tilt)
    flat = xyz @ axes.T
    info.update(
        camera(scene, (flat.min(0), flat.max(0)), axes, args.pixels, info["anchors"])
    )
    info.update(
        view="room",
        credit="Original apartment from Human World Model",
        yaw=args.yaw,
        elevation=args.tilt,
        samples=args.samples,
        blender=bpy.app.version_string,
    )
    scene.render.filepath = str(args.output / "room.png")
    bpy.ops.render.render(write_still=True)
    (args.output / "room.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    main()
