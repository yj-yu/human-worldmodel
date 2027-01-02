# SPDX-License-Identifier: MIT
"""Orthographic, transparent anatomical plates from the reference triangles.

Run inside Blender. The atlas is an illustration with fixed anatomy. No study
participant, condition or predicted outcome determines its shape or colors.
"""

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

BONES = (
    "skull",
    "bone",
    "discs",
    "arm bones",
    "leg bones",
    "pelvis",
    "thorax",
    "spine",
)
MUSCLES = (
    "calf",
    "deltoids",
    "erector spinae",
    "gluteals",
    "hamstrings",
    "muscle",
    "pectorals",
    "quadriceps",
    "upper arm",
    "tendon",
)
BRAIN = {
    "cortex": ("brain", "brainstem", "deep brain", "white matter"),
    "hindbrain": ("cerebellum",),
    "artery": ("cerebral arteries",),
}
HEART = {
    "myocardium": ("heart", "valves"),
    "artery": ("coronary", "aortic", "pulmonary vein"),
    "vein": ("cardiac vein", "pulmonary", "caval"),
}
KIDNEYS = {
    "renal": ("kidney",),
    "artery": ("renal arteries",),
    "vein": ("renal veins",),
}
VESSELS = {
    "artery": ("arteries", "hepatic arteries"),
    "vein": ("veins", "hepatic veins", "portal"),
}
RESPIRATION = {
    "airway": ("bronchi", "airway"),
    "artery": ("pulmonary veins",),
    "vein": ("pulmonary arteries",),
}
SYSTEMS = (HEART, BRAIN, VESSELS, KIDNEYS, RESPIRATION)
# Angle to anterior, elevation and material assignments. Later assignments
# override earlier ones. A camera preset never changes a vertex.
VIEWS = {
    "brain": (66, 14, [BRAIN]),
    "heart": (18, 9, [HEART]),
    "renal": (-10, 8, [KIDNEYS]),
    "airways": (
        -16,
        6,
        [RESPIRATION, {"artery": ("pulmonary vein",), "vein": ("pulmonary",)}],
    ),
    "skeleton": (18, 2, [{"bone": BONES}]),
    "vessels": (
        -14,
        0,
        [HEART, VESSELS, KIDNEYS, RESPIRATION, {"artery": ("cerebral arteries",)}],
    ),
    "muscles": (21, 1, [{"bone": BONES, "fiber": MUSCLES}]),
    "body": (
        9,
        1,
        [*SYSTEMS, {"bone": BONES, "veil": ("thorax", "skull"), "outline": ("skin",)}],
    ),
    "motor": (
        9,
        1,
        [*SYSTEMS, {"bone": BONES, "veil": ("thorax", "skull"), "fiber": MUSCLES}],
    ),
}
# Display sRGB. Arteries and veins are visual classes, not oxygen or flow
# measurements. The pulmonary circuit uses the corresponding transit color.
COLORS = {
    "artery": "cc4231",
    "vein": "316788",
    "myocardium": "ab443b",
    "bone": "dfdbcf",
    "cortex": "ebb784",
    "hindbrain": "c78863",
    "airway": "639b99",
    "renal": "ae5544",
    "fiber": "85a7b5",
    "veil": "7d9cac",
    "outline": "648a9b",
}
# Coordinates in atlas metres, for reproducible pointers in vector panels.
LANDMARKS = {
    "head": (0, 1.644, 0.017),
    "chest": (0.025, 1.305, 0.065),
    "arm": (-0.208, 1.180, -0.014),
    "leg": (0.107, 0.694, 0.028),
    "kidney": (0.061, 1.118, 0.007),
}


def arguments():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, help="directory from geometry.cjs")
    p.add_argument("output", type=Path)
    p.add_argument("views", nargs="+", choices=VIEWS)
    p.add_argument("--pixels", type=int, default=1800, help="long side of each render")
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--yaw", type=float, help="override horizontal angle, in degrees")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if not 64 <= args.pixels <= 12000 or not 1 <= args.samples <= 4096:
        p.error("Expected pixels in [64,12000] and samples in [1,4096]")
    if args.yaw is not None and not math.isfinite(args.yaw):
        p.error("Yaw must be finite")
    return args


def include_part(part):
    # Use the continuous descending aorta instead of superimposing its
    # sectional records. For kidneys use the FJ34/35 trunks and divisions
    # alone. Omit ureteric branches and the detached laryngeal elements.
    key = part["key"]
    if key in {
        "FJ1931",
        "FJ1932",
        "FJ3481",
        "FJ3581",
        "FJ3582",
        "FJ2770",
        "FJ2777",
        "FJ2794",
    }:
        return False
    return part["group"] != "renal arteries" or not key.startswith("FJ20")


def triangles(directory, manifest, assign):
    """Load each requested part once and combine by shader, in atlas order."""
    data = np.memmap(directory / "atlas.bin", mode="r", dtype="u1")
    if (
        manifest["byteOrder"] != {"little": "LE", "big": "BE"}[sys.byteorder]
        or data.size != manifest["bytes"]
    ):
        raise ValueError("Incompatible geometry cache. Rebuild with geometry.cjs.")
    groups = defaultdict(list)
    for p in manifest["parts"]:
        if p["group"] in assign and include_part(p):
            groups[assign[p["group"]]].append(p)
    missing = set(assign) - {p["group"] for p in manifest["parts"]}
    if missing:
        raise ValueError(f"Atlas has no groups {missing}")
    for label, parts in groups.items():
        xyz = np.empty((sum(p["n"] for p in parts), 3), np.float32)
        ijk = np.empty((sum(p["m"] for p in parts), 3), np.int32)
        n = m = 0
        for p in parts:
            count, faces = p["n"], p["m"]
            coords = np.frombuffer(data, "f4", 3 * count, p["xyz"]).reshape(-1, 3)
            indices = np.frombuffer(data, "i4", 3 * faces, p["ijk"]).reshape(-1, 3)
            xyz[n : n + count] = coords
            ijk[m : m + faces] = indices + n
            n += count
            m += faces
        yield label, xyz, ijk


def linear(s):
    return tuple(
        ((v / 255 + 0.055) / 1.055) ** 2.4 if v > 10 else v / 3294.6
        for v in bytes.fromhex(s)
    ) + (1.0,)


def shader(label, color=None):
    mat = bpy.data.materials.new(label)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    connect = mat.node_tree.links.new
    matbase = nodes.get("Principled BSDF")
    matbase.inputs["Base Color"].default_value = linear(color or COLORS[label])
    matbase.inputs["Roughness"].default_value = (
        0.42 if label in {"artery", "vein"} else 0.64
    )
    matbase.inputs["Specular IOR Level"].default_value = 0.28
    if label in ("veil", "outline"):
        # One thin front layer. The grazing angle defines the outline.
        front = nodes.new("ShaderNodeLayerWeight")
        weight = nodes.new("ShaderNodeMapRange")
        weight.inputs["From Min"].default_value = 0.28
        weight.inputs["To Min"].default_value = 0.058 if label == "veil" else 0.016
        weight.inputs["To Max"].default_value = 0.57 if label == "veil" else 0.64
        connect(front.outputs["Facing"], weight.inputs["Value"])
        back = nodes.new("ShaderNodeNewGeometry")
        strength = nodes.new("ShaderNodeMath")
        strength.operation = "SUBTRACT"
        strength.use_clamp = True
        connect(weight.outputs["Result"], strength.inputs[0])
        connect(back.outputs["Backfacing"], strength.inputs[1])
        mix = nodes.new("ShaderNodeMixShader")
        connect(strength.outputs[0], mix.inputs[0])
        connect(nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
        connect(matbase.outputs[0], mix.inputs[2])
        connect(mix.outputs[0], nodes.get("Material Output").inputs["Surface"])
    return mat


def place(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def surface(label, xyz, ijk, color=None):
    mesh = bpy.data.meshes.new(label)
    mesh.vertices.add(len(xyz))
    mesh.vertices.foreach_set("co", xyz.ravel())
    mesh.loops.add(ijk.size)
    mesh.loops.foreach_set("vertex_index", ijk.ravel())
    mesh.polygons.add(len(ijk))
    mesh.polygons.foreach_set("loop_start", np.arange(0, ijk.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(ijk), bool))
    mesh.update(calc_edges=True)
    mesh.materials.append(shader(label, color))
    obj = place(bpy.data.objects.new(label, mesh))
    if label in ("veil", "outline"):
        obj.visible_shadow = False
        obj.visible_diffuse = False
        obj.visible_glossy = False


def camera_axes(yaw, elevation):
    # The atlas is y up, with the front at positive z. Keep its handedness.
    y, e = map(math.radians, (yaw, elevation))
    back = np.array([math.sin(y) * math.cos(e), math.sin(e), math.cos(y) * math.cos(e)])
    right = np.array([math.cos(y), 0.0, -math.sin(y)])
    return np.stack([right, np.cross(back, right), back])


def lighting(center, side, axes):
    for name, power, size, color, at in (
        ("Key", 52, 0.91, (1, 0.93, 0.84), (-0.74, 0.93, 1.06)),
        ("Fill", 23, 1.1, (0.70, 0.83, 1), (0.98, 0.24, 0.82)),
        ("Contour", 64, 0.63, (0.74, 0.89, 1), (0.54, 0.77, -0.72)),
    ):
        data = bpy.data.lights.new(name, "AREA")
        data.shape = "DISK"
        data.size = size * side
        data.energy = power * side**2
        data.color = color
        lamp = place(bpy.data.objects.new(name, data))
        pos = side * (np.array(at) @ axes)
        lamp.location = center + pos
        lamp.rotation_euler = Vector(-pos).to_track_quat("-Z", "Y").to_euler()


def camera(scene, limits, axes, pixels, anchors=LANDMARKS):
    low, high = limits
    span = high - low
    side = max(span[:2]) * 1.055
    midpoint = (low + high) * 0.5
    center = midpoint @ axes
    data = bpy.data.cameras.new("Orthographic")
    data.type = "ORTHO"
    data.ortho_scale = side
    data.clip_start = side * 0.01
    data.clip_end = side * 10.0
    cam = place(bpy.data.objects.new("Camera", data))
    cam.location = center + axes[2] * side * 4
    cam.rotation_euler = Matrix(axes.T).to_euler()
    scene.camera = cam
    dims = np.ceil((span[:2] / max(span[:2])) * pixels).astype(int)
    scene.render.resolution_x = int(dims[0])
    scene.render.resolution_y = int(dims[1])
    lighting(center, side, axes)
    return {
        "size": dims.tolist(),
        "meters_per_pixel": side / pixels,
        "anchors": {
            k: (
                0.5 + ((axes[:2] @ xyz) - midpoint[:2]) * pixels / (side * dims)
            ).tolist()
            for k, xyz in anchors.items()
        },
    }


def settings(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.seed = 37
    s.cycles.transparent_max_bounces = 18
    s.cycles.use_denoising = False
    s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces = 3
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 1
    s.render.film_transparent = True
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.color_depth = "8"
    s.render.image_settings.compression = 65
    s.view_settings.view_transform = "AgX"
    s.view_settings.exposure = -1.12
    s.view_settings.look = "AgX - Medium High Contrast"
    s.world = bpy.data.worlds.new("Studio")
    s.world.color = (0.43, 0.48, 0.55)
    return s


def draw(args, view, manifest):
    scene = settings(args.samples)
    yaw, tilt, rules = VIEWS[view]
    if args.yaw is not None:
        yaw = args.yaw
    axes = camera_axes(yaw, tilt)
    assign = {
        group: label
        for row in rules
        for label, groups in row.items()
        for group in groups
    }
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    vertex_count = tri_count = 0
    for label, xyz, ijk in triangles(args.directory, manifest, assign):
        projected = xyz @ axes.T
        lo = np.minimum(lo, projected.min(0))
        hi = np.maximum(hi, projected.max(0))
        surface(label, xyz, ijk)
        vertex_count += len(xyz)
        tri_count += len(ijk)
    record = camera(scene, (lo, hi), axes, args.pixels)
    record.update({k: manifest[k] for k in ("credit", "source", "license", "sha256")})
    record["parts"] = [
        p["key"] for p in manifest["parts"] if p["group"] in assign and include_part(p)
    ]
    record["anchors"] = {
        k: xy for k, xy in record["anchors"].items() if all(0 <= t <= 1 for t in xy)
    }
    record.update(
        changes="Selected structures, new materials, lighting and orthographic projection.",
        view=view,
        yaw=yaw,
        elevation=tilt,
        materials=assign,
        vertices=vertex_count,
        triangles=tri_count,
        samples=args.samples,
        blender=bpy.app.version_string,
    )
    scene.render.filepath = str(args.output / (view + ".png"))
    bpy.ops.render.render(write_still=True)
    (args.output / (view + ".json")).write_text(
        json.dumps(record, indent=2, ensure_ascii=False) + "\n"
    )


def main():
    args = arguments()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((args.directory / "atlas.json").read_text())
    for view in args.views:
        draw(args, view, manifest)


if __name__ == "__main__":
    main()
