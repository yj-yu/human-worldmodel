"""Bake vertex occlusion for the anatomical meshes and the separate skin study."""

import json
import subprocess
from collections import defaultdict

import numpy as np
from embreex import mesh_construction, rtcore_scene
from geometry import LUNG_TREES, ORIGIN, Mesh


def bake(meshes: list[Mesh]):
    groups = defaultdict(list)
    for mesh in meshes:
        group = mesh.part.surface
        if group in (
            "coronary",
            "heart",
            "cardiac vein",
            "valves",
            "aortic",
            "caval",
            "pulmonary",
            "pulmonary vein",
        ):
            group = "cardiac"
        # The surrounding lobes are transparent or absent when tracing the
        # bronchovascular tree. Bake those branches together, clear of the lobes.
        if group == "lung" and mesh.part.id in LUNG_TREES:
            group = "bronchovascular"
        if group in ("brain", "nerves"):
            group = "brain"
        if group in ("arteries", "veins"):
            group = "vessels"
        # These are alternate, overlapping records for the pancreas and
        # duct. Baking them against each other would blacken both surfaces.
        if mesh.part.id in ("FJ1895", "FJ1896"):
            group = "pancreas"
        positions = mesh.points.astype(np.float64) / mesh.units - ORIGIN
        groups[group].append((positions, mesh.faces, mesh))
    for group, items in groups.items():
        occlusion(group, items)


def normals(p, f):
    a, b, c = p[f].transpose(1, 0, 2)
    nf = np.cross(b - a, c - a)
    n = np.zeros_like(p)
    for d in range(3):
        for j in range(3):
            n[:, j] += np.bincount(f[:, d], weights=nf[:, j], minlength=len(p))
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


def occlusion(group, items):
    v = np.vstack([p for p, f, a in items])
    start = 0
    faces = []
    for p, f, a in items:
        faces.append(f + start)
        start += len(p)
    faces = np.vstack(faces)
    n = normals(v, faces)
    scene = rtcore_scene.EmbreeScene()
    _uploaded = mesh_construction.TriangleMesh(scene, vertices=v.astype(np.float32), indices=faces)
    reach = {
        "cardiac": 10,
        "brain": 12,
        "bone": 17,
        "muscle": 18,
        "liver": 18,
        "kidney": 10,
        "vessels": 5,
        "bronchovascular": 6,
        "digestive": 22,
    }.get(group, 8.0)
    samples = 80 if group in ("cardiac", "brain", "liver", "kidney", "digestive") else 36
    if group in ("bone", "lung", "bronchovascular"):
        samples = 64
    rng = np.random.default_rng(78150)
    i = np.arange(samples) + 0.5
    dist = np.sqrt(i / samples)
    ao = []
    for start in range(0, len(v), 4600):
        normal = n[start : start + 4600]
        pos = v[start : start + 4600]
        tangent = np.cross(normal, np.where(np.abs(normal[:, 1:2]) < 0.96, [0, 1.0, 0], [0, 0, 1.0]))
        tangent /= np.maximum(1.0e-9, np.linalg.norm(tangent, axis=1, keepdims=True))
        bi = np.cross(normal, tangent)
        a = 2 * np.pi * (rng.random((len(normal), 1)) + 0.61803398875 * i)
        dir3 = normal[:, None, :] * np.sqrt(1 - dist**2)[None, :, None] + dist[None, :, None] * (
            tangent[:, None, :] * np.cos(a)[:, :, None] + bi[:, None, :] * np.sin(a)[:, :, None]
        )
        org = pos[:, None, :] + normal[:, None, :] * 0.045 + 0.018 * dir3
        result = scene.run(
            org.reshape(-1, 3).astype(np.float32),
            dir3.reshape(-1, 3).astype(np.float32),
            query="DISTANCE",
        )
        contrib = np.exp(-result.reshape(-1, samples) / reach)
        ao.append(np.mean(contrib, axis=1))
    ao = np.concatenate(ao)
    # Short-range smoothing over triangle adjacency, preserving seams.
    acc = np.zeros_like(ao)
    for src, dst in [(0, 1), (1, 2), (2, 0)]:
        acc += np.bincount(faces[:, src], weights=ao[faces[:, dst]], minlength=len(v))
    count = np.maximum(1, np.bincount(faces.ravel(), minlength=len(v)))
    smooth = 0.67 * ao + 0.33 * acc / count
    a = np.clip(1.0 - 0.92 * smooth, 0.25, 1.0)
    start = 0
    for p, _, mesh in items:
        mesh.light = np.round(a[start : start + len(p)] * 255).astype("u1")
        start += len(p)


def bake_heart(assets, atlas):
    """Precompute the two wall shading weights in the final browser vertex order."""
    program = """
    require('./hwm_math.js');
    require('./hwm_skin_model.js');
    require('./hwm_atlas_renderer.js');
    const renderer = globalThis.HWMStudio.AtlasRenderer;
    const {groups} = renderer.decodeAtlas();
    const heart = groups.get('heart');
    const field = renderer.cardiacField(heart,groups);
    // Two bits per weight. Zero and one are common. Only intermediate
    // values need a payload, preserved at the renderer's Float32 precision.
    let cursor = Math.ceil(heart.count/2);
    const bytes = Buffer.alloc(cursor+heart.count*8);
    for(let i=0;i<heart.count;i++){
      for(let channel=0;channel<2;channel++){
        const v=field[4*i+channel];
        const tag=v===0?0:v===1?1:2;
        bytes[i>>1]|=tag<<(4*(i&1)+2*channel);
        if(tag===2)cursor=bytes.writeFloatLE(v,cursor);
      }
    }
    process.stdout.write(bytes.subarray(0,cursor));
    """
    return subprocess.check_output(["node"], cwd=assets, input=(atlas + program).encode("utf-8"))


def bake_cortex(assets, atlas):
    """Preserve the cortical artery weights in final vertex order."""
    program = """
    require('./hwm_math.js');
    require('./hwm_skin_model.js');
    require('./hwm_atlas_renderer.js');
    const renderer = globalThis.HWMStudio.AtlasRenderer;
    const {groups} = renderer.decodeAtlas();
    const surface = groups.get('brain');
    const field = renderer.vesselField(surface,groups,['cerebral arteries'],.00245);
    // Most vertices are outside the reach of an artery. Store a presence
    // bit followed by the exact values at the remaining vertices.
    let cursor = Math.ceil(surface.count/8);
    const bytes = Buffer.alloc(cursor+surface.count*4);
    for(let i=0;i<surface.count;i++){
      const value=field[i*4];
      if(!value)continue;
      bytes[i>>3]|=1<<(i&7);
      cursor=bytes.writeFloatLE(value,cursor);
    }
    process.stdout.write(bytes.subarray(0,cursor));
    """
    return subprocess.check_output(["node"], cwd=assets, input=(atlas + program).encode("utf-8"))


def bake_skin(assets):
    """Run the same procedural model as the UI, with the baked lighting disabled."""
    program = """
    require('./hwm_math.js');
    globalThis.HWMStudio.AtlasData={};
    require('./hwm_skin_model.js');
    const pieces=globalThis.HWMStudio.Skin.buildSkinModel(1);
    const manifest=[],arrays=[];
    for(const part of pieces.values()){
      manifest.push([part.key,part.n,part.m]);
      const g=part.geometry;
      for(const a of [g.positions,g.normals,g.indices])arrays.push(Buffer.from(a.buffer));
    }
    process.stdout.write(JSON.stringify(manifest)+'\\n');
    process.stdout.write(Buffer.concat(arrays));
    """
    header, a = subprocess.check_output(["node", "-e", program], cwd=assets).split(b"\n", 1)
    manifest = json.loads(header)
    ps = []
    fs = []
    normals = []
    offset = 0
    base = 0
    for group, n, m in manifest:
        v = np.frombuffer(a, offset=offset, dtype="<f4", count=n * 3).reshape(-1, 3) * 1000
        ns = np.frombuffer(a, offset=offset + n * 12, dtype="<f4", count=n * 3).reshape(-1, 3)
        f = np.frombuffer(a, offset=offset + n * 24, dtype="<u4", count=m * 3).reshape(-1, 3)
        offset += n * 24 + m * 12
        fs.append(f + base)
        ps.append(v)
        normals.append(ns)
        base += n
    vertices = np.vstack(ps)
    triangles = np.vstack(fs).astype(np.int32)
    ns = np.vstack(normals)
    scene = rtcore_scene.EmbreeScene()
    _uploaded = mesh_construction.TriangleMesh(scene, vertices=vertices, indices=triangles)
    rng = np.random.default_rng(93209)
    samples = 72
    i = np.arange(samples) + 0.5
    d = np.sqrt(i / samples)
    ao = []
    for start in range(0, len(vertices), 6000):
        normal = ns[start : start + 6000]
        pos = vertices[start : start + 6000]
        tangent = np.cross(normal, np.where(np.abs(normal[:, 1:2]) < 0.96, [0, 1.0, 0], [0, 0, 1.0]))
        tangent /= np.maximum(1e-9, np.linalg.norm(tangent, axis=1, keepdims=True))
        bi = np.cross(normal, tangent)
        a = 2 * np.pi * (rng.random((len(normal), 1)) + 0.61803398875 * i)
        dirs = normal[:, None, :] * np.sqrt(1 - d**2)[None, :, None] + d[None, :, None] * (
            tangent[:, None, :] * np.cos(a)[:, :, None] + bi[:, None, :] * np.sin(a)[:, :, None]
        )
        org = pos[:, None, :] + normal[:, None, :] * 0.001 + 0.00006 * dirs
        result = scene.run(
            org.reshape(-1, 3).astype(np.float32),
            dirs.reshape(-1, 3).astype(np.float32),
            query="DISTANCE",
        )
        ambient = np.mean(np.exp(-result.reshape(-1, samples) / 0.275), axis=1)
        dirs = rng.normal(size=(len(normal), 24, 3)) * 0.32 + [-0.41, 0.64, 0.71]
        org = pos[:, None, :] + normal[:, None, :] * 0.001 + 0.00006 * dirs
        result = scene.run(
            org.reshape(-1, 3).astype(np.float32),
            dirs.reshape(-1, 3).astype(np.float32),
            query="DISTANCE",
        )
        direct = np.mean(np.exp(-result.reshape(-1, 24) / 0.35), axis=1)
        ao.append(np.clip(1.05 - 1.0 * ambient - 0.4 * direct, 0.15, 1))
    out = np.concatenate(ao)
    return np.round(255 * out).astype("u1").tobytes()
