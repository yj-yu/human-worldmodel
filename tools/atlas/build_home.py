"""Bake three independent irradiance fields for the procedural apartment.

Node and the browser evaluate identical surfaces, including lamp positions.
The exported linear channels are diffuse sky, direct sun and electric light.
No downloaded scenes or textures. See tools/atlas/HOME.md.
"""

import argparse
import base64
import hashlib
import io
import json
import subprocess
import time
from pathlib import Path

import numpy as np
from embreex import mesh_construction, rtcore_scene
from PIL import Image
from scipy.ndimage import gaussian_filter

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
DEST = ASSETS / "hwm_home_light.js"
NODE = """
for (const key of ['map','mesh','room']) require('./hwm_home_'+key);
const room=HWMStudio.HomeRoom.build({outside:false});
const spec=HWMStudio.HomeMesh.layout(room,2048,Number(process.argv[1]));
process.stdout.write(JSON.stringify({room,spec}));
"""


def read_geometry(rate):
    result = subprocess.check_output(["node", "-e", NODE, str(rate)], cwd=ASSETS)
    data = json.loads(result)
    if data["spec"]["used"] > data["spec"]["size"]:
        raise ValueError("Light atlas overflow. Reduce texel rate.")
    # The runtime compares UV placement. Development also checks the shape
    # within each chart so moving a wall or a lamp invalidates an old bake.
    digest = hashlib.sha256()
    for p in data["room"]:
        digest.update(
            np.array(
                [p["m"], p["layer"], p["color"], p["nx"], p["ny"]], dtype="<i4"
            ).tobytes()
        )
        digest.update(np.rint(np.asarray(p["points"]) * 1e6).astype("<i4").tobytes())
    digest.update(emitters().astype("<f4").tobytes())
    data["spec"]["geometry"] = digest.hexdigest()
    return data["room"], data["spec"]


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-10)


def geometry(room):
    faces = []
    pos = []
    off = 0
    for p in room:
        # Diffusers emit light. Do not let their geometry obscure the source.
        if p["m"] == 8:
            continue
        src = np.array(p["points"], np.float32).reshape(-1, 6)
        pos.append(src[:, :3])
        x, y = p["nx"], p["ny"]
        base = (np.arange(y)[:, None] * (x + 1) + np.arange(x)).reshape(-1, 1) + off
        for d in [[0, 1, x + 1], [x + 1, 1, x + 2]]:
            faces.append(base + d)
        off += len(src)
    scene = rtcore_scene.EmbreeScene()
    triangles = mesh_construction.TriangleMesh(
        scene, vertices=np.vstack(pos), indices=np.vstack(faces).astype("int32")
    )
    return scene, triangles


def texels(p):
    """Interpolate on the triangles actually rasterized by WebGL."""
    _, _, w, h, flip = p["uv"]
    u, v = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, 1, h))
    u, v = u.ravel(), v.ravel()
    if flip:
        u, v = v, u
    nx, ny = p["nx"], p["ny"]
    # Nudge the edge texels into the receiving face for shared corners.
    u = np.clip(u, 0.003 / max(0.1, p["w"]), 1 - 0.003 / max(0.1, p["w"])) * nx
    v = np.clip(v, 0.003 / max(0.1, p["h"]), 1 - 0.003 / max(0.1, p["h"])) * ny
    i, j = u.astype(int), v.astype(int)
    s, t = (u - i)[:, None], (v - j)[:, None]
    q = np.asarray(p["points"]).reshape(ny + 1, nx + 1, 6)
    a, b, c, d = q[j, i], q[j, i + 1], q[j + 1, i], q[j + 1, i + 1]
    r = np.where(
        s + t < 1,
        a * (1 - s - t) + b * s + c * t,
        d * (s + t - 1) + b * (1 - t) + c * (1 - s),
    )
    r[:, 3:] = unit(r[:, 3:])
    return r.astype("f")


def emitters():
    # Soft spot/area approximations just under the emitters, including
    # a broad kitchen counter strip, wall sconces and low bedside lamp.
    return np.array(
        [
            [-3.74, 2.67, 1.15, 0.55],
            [-2.48, 2.67, 2.52, 0.65],
            [-0.46, 2.67, 1.45, 0.75],
            [0.02, 2.67, -1.28, 0.45],
            [3, 2.67, 0.09, 0.66],
            [3.24, 2.67, 2.34, 0.56],
            [4.18, 2.67, 2.34, 0.46],
            [0.04, 2.67, -2.74, 0.42],
            [-2.51, 1.64, -1.36, 0.68],
            [3.58, 2.10, -1.02, 0.56],
            [1.425, 1.465, -3.425, 0.46],
            [2.351, 0.764, -3.401, 0.32],
            [-3.82, 1.51, 3.4, 0.16],
            [-2.96, 1.51, 3.42, 0.18],
            [-2.05, 1.51, 3.42, 0.16],
            [4.66, 2.18, 2.98, 0.13],
        ],
        "f",
    )


def radiance(scene, pixels, samples):
    """Stratified cosine-weighted sky, disk visibility and finite area lights."""
    rng = np.random.default_rng(5751)

    def cast(p, d):
        return scene.run(
            p.reshape(-1, 3).astype("f"), d.reshape(-1, 3).astype("f"), query="DISTANCE"
        ).reshape(p.shape[:2])

    def tangent(n):
        return unit(
            np.cross(
                n, np.where(abs(n[:, 1:2]) < 0.96, [0, 1.0, 0], [0, 0, 1.0]).astype("f")
            )
        )

    lights = emitters()
    sun = unit(np.array([-0.53, 0.66, -1], "f"))
    sample = np.arange(samples, dtype="f")
    rho = np.sqrt((sample + 0.5) / samples)[None, :, None]
    z = np.sqrt(1 - rho**2)
    out = []
    t0 = time.monotonic()
    for i in range(0, len(pixels), 4096):
        if (i // 4096) % 96 == 0:
            print(f"{i / len(pixels):.1%}   {time.monotonic() - t0:.1f} s", flush=True)
        v = pixels[i : i + 4096]
        p, n = v[:, None, :3], v[:, None, 3:]
        origin = p + 0.002 * n
        t = tangent(n[:, 0])[:, None]
        b = np.cross(n, t)
        a = np.float32(2 * np.pi) * (
            rng.random((len(v), 1, 1), dtype="f") + 0.61803399 * sample[None, :, None]
        )
        rays = z * n + rho * (t * np.cos(a) + b * np.sin(a))
        length = cast(origin + 0.0006 * rays, rays)
        # Distinct local contact and room-scale occlusion terms preserve
        # the soft indirect component even when a window is out of sight.
        contact = 1 - np.mean(np.exp(-length / 0.185), axis=1)
        room = 1 - np.mean(np.exp(-length / 1.84), axis=1)
        sky = np.mean((length > 40) * (0.83 + 0.17 * rays[:, :, 1]), axis=1)
        diffuse = (0.066 + 0.22 * room) * np.power(contact, 0.82) + 0.71 * sky
        # A slightly extended source smooths the edge of the window shadow.
        count = max(3, samples // 6)
        dirs = unit(sun + 0.012 * rng.standard_normal((len(v), count, 3), dtype="f"))
        sunlit = np.maximum(0, n[:, 0] @ sun) * np.mean(
            cast(origin + 0.001 * dirs, dirs) > 40, axis=1
        )
        # Four closest luminaires with jittered visibility.
        offsets = lights[None, :, :3] - origin
        radii = np.sum(offsets**2, axis=2)
        order = np.argsort(radii, axis=1)[:, :5]
        selected = lights[order]
        jitter = rng.standard_normal(
            (len(v), 5, max(1, samples // 24), 3), dtype="f"
        ) * [0.044, 0.013, 0.044]
        directions = (
            (selected[:, :, None, :3] + jitter - origin[:, None])
            .reshape(len(v), -1, 3)
            .astype("f")
        )
        d = np.linalg.norm(directions, axis=2)
        rays = unit(directions)
        weights = np.broadcast_to(selected[:, :, -1:], jitter.shape[:-1]).reshape(
            d.shape
        )
        visibility = cast(origin + 0.0006 * rays, rays) > d - 0.021
        lamp = (
            np.maximum(0, (n * rays).sum(axis=-1))
            * weights
            * visibility
            / (0.29 + d * d)
        ).sum(axis=1) / jitter.shape[2]
        artificial = 0.18 * contact * (0.38 + 0.62 * room) + 0.76 * lamp
        out.append(np.column_stack([diffuse, sunlit, artificial]))
    return np.vstack(out)


def atlas(room, spec, samples):
    scene, triangles = geometry(room)
    points = np.vstack([texels(p) for p in room])
    print(spec, len(points), "texels", flush=True)
    values = radiance(scene, points, samples)
    field = np.zeros((spec["size"], spec["size"], 3), dtype="f")
    start = 0
    for p in room:
        x, y, w, h, _ = p["uv"]
        block = values[start : start + w * h].reshape(h, w, 3)
        start += w * h
        for channel, r in enumerate([0.86, 0.43, 1.16]):
            block[:, :, channel] = gaussian_filter(
                block[:, :, channel], r, mode="nearest"
            )
        field[y - 1 : y + h + 1, x - 1 : x + w + 1] = np.pad(
            block, ((1, 1), (1, 1), (0, 0)), mode="edge"
        )
    assert triangles is not None and start == len(points) and np.isfinite(field).all()
    return np.minimum(1, field)


# Three-dimensional lattice for the travelling figure. Stack six directional
# lobes in z, then each slice in (y,x) order for tightly packed WebGL RGB8.
PROBE_GRID = {
    "size": [39, 13, 30],
    "origin": [-4.75, 0, -3.75],
    "spacing": [0.25, 0.2, 0.25],
}


def light_volume(room, samples):
    """Measure the room at each probe along +X,-X,+Y,-Y,+Z,-Z."""
    scene, triangles = geometry(room)
    nx, ny, nz = PROBE_GRID["size"]
    z, y, x = np.mgrid[:nz, :ny, :nx]
    pos = np.column_stack([v.ravel() for v in (x, y, z)])
    pos = (pos + 0.5) * PROBE_GRID["spacing"] + PROBE_GRID["origin"]
    axes = np.repeat(np.eye(3), 2, axis=0)
    axes[1::2] *= -1
    pixels = np.column_stack(
        [np.tile(pos, (6, 1)), np.repeat(axes, len(pos), axis=0)]
    ).astype("f")
    field = radiance(scene, pixels, samples).reshape(6, -1, 3)
    # Extract beam visibility from the projected direct-light terms. Apply
    # Lambert's cosine for the actual moving normal only once in the shader.
    sun = unit(np.array([-0.53, 0.66, -1], "f"))
    cos = np.maximum(0, axes @ sun)
    field[:, :, 1] = cos @ field[:, :, 1]
    # Keep two stops of headroom for nearby lamps.
    field[:, :, 2] *= 0.25
    if triangles is None or not np.isfinite(field).all():
        raise ValueError("Invalid apartment light volume")
    return np.rint(np.clip(field, 0, 1) * 255).astype("uint8").tobytes()


# One octahedral lookup per glossy zone. Positions in metres are also used
# at run time to correct the reflected direction against the room bounds.
GLOSS = {
    "size": 128,
    "gutter": 8,
    "positions": [
        [4.58, 1.21, 2.90],  # bathroom vanity
        [-4.43, 1.21, 0.37],  # kitchen sink
        [-2.48, 1.24, 2.89],  # hob
        [-2.51, 1.17, -0.98],  # table
        [3.38, 1.41, -1.12],  # bedroom
        [0.11, 1.23, 0.24],  # living room
    ],
}


def gloss_scene(room):
    """Preserve colour, chart coordinates and material at ray hits."""
    pos, tex, material, colour, faces = [], [], [], [], []
    offset = 0
    for p in room:
        # Omit the small polished fittings themselves. Include lamp diffusers.
        if p["m"] == 25:
            continue
        xyz = np.asarray(p["points"], dtype="f").reshape(-1, 6)[:, :3]
        pos.append(xyz)
        x, y, w, h, flip = p["uv"]
        nx, ny = p["nx"], p["ny"]
        u, v = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, ny + 1))
        if flip:
            u, v = v, u
        tex.append(np.stack([y + v * (h - 1), x + u * (w - 1)], axis=-1).reshape(-1, 2))
        base = (np.arange(ny)[:, None] * (nx + 1) + np.arange(nx)).reshape(
            -1, 1
        ) + offset
        for ds in [[0, 1, nx + 1], [nx + 1, 1, nx + 2]]:
            faces.append(base + ds)
        material.append(np.full(nx * ny * 2, p["m"], dtype=np.int32))
        colour.append(np.full(nx * ny * 2, p["color"], dtype=np.int32))
        offset += len(xyz)
    index = np.vstack(faces).astype("i")
    scene = rtcore_scene.EmbreeScene()
    mesh = mesh_construction.TriangleMesh(scene, vertices=np.vstack(pos), indices=index)
    rgb = ((np.concatenate(colour)[:, None] >> [16, 8, 0]) & 255).astype("f") / 255
    return (
        scene,
        mesh,
        np.concatenate(material),
        rgb**2,
        np.vstack(tex)[index].astype("f"),
    )


def gloss(room, field):
    """Capture incident radiance, separating sky, sunlight and practicals."""
    from scipy.ndimage import map_coordinates

    scene, mesh, mat, albedo, uv = gloss_scene(room)
    n, pad = GLOSS["size"], GLOSS["gutter"]
    stride = n + 2 * pad
    # Subpixel integration in linear light. Fold an eight-pixel apron over
    # octahedron edges so mipmap levels 0 through 3 never see the next tile.
    s = ((np.arange(2 * stride, dtype="f") + 0.5) - 2 * pad) / n - 1
    x, z = np.meshgrid(s, s)
    x, z = np.where(abs(z) > 1, -x, x), np.where(abs(x) > 1, -z, z)
    x, z = (np.sign(a) * np.minimum(abs(a), 2 - abs(a)) for a in (x, z))
    y = 1 - abs(x) - abs(z)
    x, z = (
        np.where(y < 0, (1 - abs(z)) * np.sign(x), x),
        np.where(y < 0, (1 - abs(x)) * np.sign(z), z),
    )
    rays = unit(np.stack([x, y, z], axis=-1).reshape(-1, 3)).astype("f")
    tiles = []
    for camera in GLOSS["positions"]:
        origin = np.broadcast_to(np.asarray(camera, "f"), rays.shape).copy()
        hit = scene.run(origin, rays, output=1)
        # The two mirrors face -X. Follow one bounce in the real room.
        mirror = (hit["primID"] >= 0) & (mat[hit["primID"]] == 10)
        if mirror.any():
            reflected = rays[mirror] * np.array([-1, 1, 1], "f")
            source = origin[mirror] + rays[mirror] * (hit["tfar"][mirror, None] - 0.002)
            extra = scene.run(source, reflected, output=1)
            for name in ("primID", "u", "v"):
                hit[name][mirror] = extra[name]
        idx = hit["primID"]
        # A missed ray has no valid barycentric coordinates.
        hit["u"][idx < 0] = hit["v"][idx < 0] = 0
        a, b, c = uv[idx].transpose(1, 0, 2)
        coord = (a + (b - a) * hit["u"][:, None] + (c - a) * hit["v"][:, None]).T
        light = np.column_stack(
            [
                map_coordinates(field[:, :, j], coord, order=1, mode="nearest")
                for j in range(3)
            ]
        )
        # RGB per source, tinted with the current weather in the shader.
        radiance = (
            light[:, :, None]
            * albedo[idx, None, :]
            * np.array([1.91, 2.09, 1.33], "f")[None, :, None]
        )
        radiance[mat[idx] == 8] = np.array([0.43, 0, 6.7])[:, None]
        radiance[mat[idx] == 12] = np.array([0.058, 0, 0.14])[:, None]
        radiance[idx < 0] = np.array([2.35, 0, 0.009])[:, None]
        radiance[mirror] *= 0.86
        tile = radiance.reshape(stride, 2, stride, 2, 3, 3).mean(axis=(1, 3))
        tiles.append(np.concatenate([tile[:, :, j] for j in range(3)], axis=0))
    result = np.concatenate(tiles, axis=1)
    if mesh is None or not np.isfinite(result).all():
        raise ValueError("Invalid reflection field")
    # Compress / expand HDR separately from the tone mapping of the frame.
    return np.sqrt(result / (1 + result))


def encode_webp(field):
    buffer = io.BytesIO()
    Image.fromarray(np.round(255 * field).astype("uint8")).save(
        buffer, format="WEBP", quality=94, method=6
    )
    return base64.b64encode(buffer.getvalue()).decode()


def pack_volume(rgb):
    """Only visibility of the sun is independent of cube face."""
    block = len(rgb) // 18
    sun = rgb[1 : 3 * block : 3]
    if block == 0 or len(rgb) % 18 or rgb[1::3] != sun * 6:
        raise ValueError("Directional sun visibility cannot be shared")
    # Contiguous planes also let gzip find neighbours with similar changes.
    return base64.b64encode(rgb[0::3] + rgb[2::3] + sun).decode("ascii")


def unpack_volume(encoded, block):
    planes = base64.b64decode(encoded, validate=True)
    if len(planes) != 13 * block:
        raise ValueError("Invalid light planes")
    result = bytearray(18 * block)
    result[0::3] = planes[: 6 * block]
    result[2::3] = planes[6 * block : 12 * block]
    result[1::3] = planes[12 * block :] * 6
    return bytes(result)


def write_asset(dest, payload):
    dest.write_text(
        "// Generated by tools/atlas/build_home.py\n(globalThis.HWMStudio ||= {}).HomeLight = "
        + json.dumps(payload, separators=(",", ":"))
        + ";\n"
    )
    print(dest, dest.stat().st_size, "bytes")


def save(field, spec, dest, volume, room):
    payload = {
        **spec,
        "webp": encode_webp(field),
        "gloss_webp": encode_webp(gloss(room, field)),
        "planes": pack_volume(volume),
        "volume_sha256": hashlib.sha256(volume).hexdigest(),
    }
    write_asset(dest, payload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", type=int, default=112)
    parser.add_argument("--rate", type=int, default=54)
    parser.add_argument("--dest", type=Path, default=DEST)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    room, spec = read_geometry(args.rate)
    spec["samples"] = args.samples
    spec["grid"] = PROBE_GRID
    spec["gloss"] = GLOSS
    if args.check:
        data = json.loads(args.dest.read_text().split("HomeLight = ")[-1].rstrip(";\n"))
        if any(data.get(k) != v for k, v in spec.items()):
            raise ValueError(
                "Stale apartment light map. Rerun tools/atlas/build_home.py."
            )
        with Image.open(
            io.BytesIO(base64.b64decode(data["webp"], validate=True))
        ) as image:
            if image.format != "WEBP" or image.size != (spec["size"], spec["size"]):
                raise ValueError("Invalid light texture")
            image.load()
        stride = GLOSS["size"] + 2 * GLOSS["gutter"]
        with Image.open(
            io.BytesIO(base64.b64decode(data["gloss_webp"], validate=True))
        ) as image:
            if image.format != "WEBP" or image.size != (
                len(GLOSS["positions"]) * stride,
                3 * stride,
            ):
                raise ValueError("Invalid reflection texture")
            image.load()
        size = int(np.prod(PROBE_GRID["size"]))
        volume = unpack_volume(data["planes"], size)
        if (
            len(volume) != size * 6 * 3
            or hashlib.sha256(volume).hexdigest() != data["volume_sha256"]
        ):
            raise ValueError("Invalid apartment light volume")
        print(
            "Apartment light map matches the room",
            spec["geometry"][:12],
            size,
            "probes",
        )
        return
    save(
        atlas(room, spec, args.samples),
        spec,
        args.dest,
        light_volume(room, args.samples),
        room,
    )


if __name__ == "__main__":
    main()
