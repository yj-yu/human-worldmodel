"""Build the 4.0 atlas and a separate lung study from 3.0 OBJ files."""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile

import fast_simplification as qem
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

SOURCE = "isa_BP3D_4.0_obj_99.zip"
CHECKSUMS = {
    SOURCE: "ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793",
    "partof_element_parts.txt": "3f5f6df1028eb122b30de77c711597b6bb8e5541658e5985859fd228adbf88ea",
    "isa_element_parts.txt": "a3de74423f943b0d724ae8f59b3a817f87c423a544f8db98113b1980817cbeaf",
}


@dataclass(frozen=True)
class Part:
    id: str
    fma: str
    name: str
    surface: str
    region: str
    ko: str


@dataclass
class Mesh:
    part: Part
    points: np.ndarray  # uint16 triplets at 32 units/mm, in Studio axes
    faces: np.ndarray
    light: np.ndarray | None = None  # one byte per vertex from the offline bake
    unrounded: np.ndarray | None = None  # for thin structures in the motion bake


def read_parts(directory: Path):
    """Use the checked-in ID map, verifying both OBJ headers and ISA membership."""
    for name, checksum in CHECKSUMS.items():
        with (directory / name).open("rb") as f:
            if file_digest(f, "sha256").hexdigest() != checksum:
                raise ValueError(f"Unexpected BodyParts3D source bytes in {name}")
    parts_file = Path(__file__).with_name("parts.tsv")
    with parts_file.open(encoding="utf-8", newline="") as f:
        entries = [Part(**row) for row in csv.DictReader(f, delimiter="\t")]
    with (directory / "isa_element_parts.txt").open(encoding="utf-8") as f:
        next(f)
        membership = {(key, name) for code, name, key in csv.reader(f, delimiter="\t")}
    with (directory / "partof_element_parts.txt").open(encoding="utf-8") as f:
        next(f)
        circle = {key for concept, _, key in csv.reader(f, delimiter="\t") if concept == "FMA50454"}
    cerebral = {p.id for p in entries if p.region == "cerebral arteries"}
    if (
        len(cerebral) != 149
        or circle != {"FJ1655", "FJ1713", "FJ1713M", "FJ1723", "FJ1723M"}
        or not circle <= cerebral
    ):
        raise ValueError("Unexpected cerebral arterial circle membership")
    if len(entries) != 2234 or len({part.id for part in entries}) != 2234:
        raise ValueError("Expected 2,234 unique anatomical elements")
    with ZipFile(directory / SOURCE) as archive:
        names = {Path(path).stem: path for path in archive.namelist() if path.endswith(".obj")}
        if names.keys() != {part.id for part in entries}:
            raise ValueError("Atlas index and OBJ archive disagree")
        for part in entries:
            if not re.search("[가-힣]", part.ko):
                raise ValueError(f"Missing display name for {part.id}")
            blob = archive.read(names[part.id])
            header = blob[:700].decode()
            name = re.search("English name : (.*)", header)[1].strip()
            fma = re.search("Concept ID : (.*)", header)[1].strip()
            # Seventeen OBJ headers lack a name. Their opposite-side entries
            # use the same non-lateralized term, checked here against ISA.
            if not name:
                mirror = archive.read(names[part.id + "M"])[:700].decode()
                name = re.search("English name : (.*)", mirror)[1].strip()
                fma = re.search("Concept ID : (.*)", mirror)[1].strip()
            if (part.id, part.name.lower()) not in membership or (part.name, part.fma) != (name, fma):
                raise ValueError(f"Unrecognized anatomical concept {part.id}")
            yield part, blob


def parse_obj(blob):
    pos = blob.index(b"\nv ") + 1
    end = blob.index(b"\nvn ")
    v = np.fromstring(blob[pos + 2 : end].replace(b"\nv ", b" "), sep=" ", dtype=np.float64).reshape(
        -1, 3
    )
    f = blob[blob.index(b"\nf ") + 3 :]
    f = (
        np.fromstring(f.replace(b"\nf ", b" ").replace(b"//", b" "), dtype=np.int32, sep=" ").reshape(
            -1, 6
        )[:, ::2]
        - 1
    )
    assert f.min() >= 0 and f.max() < len(v)
    v = v[:, [0, 2, 1]].copy()
    v[:, 1] += 78.1112
    v[:, 2] = -v[:, 2] - 90
    # OBJ splits positions at hard normal seams. Weld identical vertices before
    # decimating so neighboring triangles cannot pull the two sides apart.
    pts, rev = np.unique(v, axis=0, return_inverse=True)
    return pts, rev.ravel()[f].astype(np.int32)


def boundary_edges(f):
    edge = f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    a, b = edge.astype(np.int64).T
    key = (np.minimum(a, b) << 32) + np.maximum(a, b)
    _, count = np.unique(key, return_counts=True)
    return int((count % 2 == 1).sum())


def split_edges(v, f, *, curved=False):
    """Share exactly one new vertex between the two faces of each edge."""
    edges = f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    a, b = edges.T
    key = np.minimum(a, b) * len(v) + np.maximum(a, b)
    pairs, inv = np.unique(key, return_inverse=True)
    p, q = divmod(pairs, len(v))
    e = (v[p] + v[q]) * 0.5
    if curved:
        # Cubic PN-triangle edge midpoints, using area-weighted normals.
        # Bound the offset near sharp cusps and keep every source vertex.
        x, y, z = v[f].transpose(1, 0, 2)
        face_normal = np.cross(y - x, z - x)
        normals = np.zeros_like(v)
        for corner in f.T:
            np.add.at(normals, corner, face_normal)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        edge = v[q] - v[p]
        a, b = normals[p], normals[q]
        delta = ((edge * b).sum(1)[:, None] * b - (edge * a).sum(1)[:, None] * a) / 8
        limit = np.minimum(0.1, 0.1 * np.linalg.norm(edge, axis=1, keepdims=True))
        e += delta * np.minimum(1.0, limit / np.maximum(np.linalg.norm(delta, axis=1, keepdims=True), 1e-9))
        e = e.clip(v.min(0), v.max(0))
    u, w, z = inv.ravel().reshape(-1, 3).T + len(v)
    x, y, t = f.T
    f = np.vstack([np.stack(xs, axis=1) for xs in [(x, u, z), (u, y, w), (z, w, t), (u, w, z)]])
    return np.vstack([v, e]), f


def refine(v, f):
    # Equal edge splitting and one mild relaxation pass on the short great vessels.
    v, f = split_edges(v, f)
    a, b = f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
    for r in [0.35, -0.23, 0.35, -0.23]:
        acc = np.stack([np.bincount(a, weights=v[b, j], minlength=len(v)) for j in range(3)], axis=1)
        avg = acc / np.maximum(1, np.bincount(a, minlength=len(v))[:, None])
        v += r * (avg - v)
    return v, f


def muscle_surface(points, faces):
    """Soften sharp corners with a bounded filter that limits shrinkage."""
    a, b = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
    count = np.maximum(1, np.bincount(a, minlength=len(points)))[:, None]
    p = points.astype(np.float64, copy=True)
    for r in (0.47, -0.36, 0.47, -0.36, 0.42, -0.28):
        total = np.stack([np.bincount(a, p[b, j], minlength=len(p)) for j in range(3)], axis=1)
        p += r * (total / count - p)
    # Keep the displayed surface within 1.5 mm of the decimated mesh. Small
    # muscles get a tighter proportional limit. No new attachment sites.
    limit = min(1.5, 0.008 * np.ptp(points, axis=0).max())
    d = p - points
    length = np.linalg.norm(d, axis=1, keepdims=True)
    d *= np.minimum(1.0, limit / np.maximum(1.0e-9, length))

    # Narrow facets can turn over or collapse even after a small displacement.
    # Check the coordinates as they will be stored, including quantization.
    def normals(v):
        a, b, c = np.round(v * 32)[faces].transpose(1, 0, 2)
        return np.cross(b - a, c - a)

    original = normals(points)
    minimum = 0.1 * np.sum(original * original, axis=1)
    for step in range(16):
        candidate = points + d
        invalid = np.sum(original * normals(candidate), axis=1) < minimum
        if not np.any(invalid):
            return candidate
        # Adjacent facets share the adjusted points. Recheck their orientation.
        d[np.unique(faces[invalid])] *= 0.5 if step < 6 else 0.0
    return points


ABDOMINAL_VESSELS = frozenset(
    ("hepatic arteries", "hepatic veins", "portal", "renal arteries", "renal veins")
)


# FJ2769–2809 in the verified 4.0 map cover the larynx and its
# supporting hyoid. Retain the vocal ligaments and small paired muscles.
LARYNX = frozenset(f"FJ{i}" for i in range(2769, 2810))
PULMONARY_BRANCHES = frozenset(("pulmonary arteries", "pulmonary veins"))
# These four right-eye OBJs also contain minute, disconnected components
# on the opposite side of the head. Vertex positions are in mm, +X left.
STRAY_EYE_FACES = {"FJ1337": 10, "FJ1340": 18, "FJ1368": 4, "FJ1371": 4}
EYE_LAYERS = {"eyeball", "cornea", "aqueous", "ocular attachments"}


def eye_mesh(part: Part) -> bool:
    return part.region in EYE_LAYERS or part.id in ("FJ1313", "FJ1364") or (
        "FJ1282" <= part.id <= "FJ1382" and part.surface in ("muscle", "sensory")
    )


def trim_eye_fragments(key, vertices, faces):
    """Keep every triangle on the named side. Verify the excluded islands."""
    left = (vertices[faces, 0] > 0).all(axis=1)
    kept = faces[~left]
    a, b, c = vertices[faces[left]].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() * 0.5
    if (
        left.sum() != STRAY_EYE_FACES[key]
        or area > 0.003
        or vertices[kept, 0].max() >= 0
        or boundary_edges(kept)
    ):
        raise ValueError(f"Unexpected contralateral component of {key}")
    used, indices = np.unique(kept, return_inverse=True)
    return vertices[used], indices.reshape(-1, 3).astype(np.int32)


# Isolated specks in the two upper second molars and ethmoid. Several of
# these components collapse to points in the packed coordinate grid.
SKULL_SPECKS = {"FJ1263": (1, 4), "FJ1275": (1, 12), "FJ3199": (17, 342)}


def trim_skull_fragments(key, vertices, faces):
    a, b = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
    graph = csr_matrix((np.ones(len(a)), (a, b)), shape=(len(vertices),) * 2)
    _, labels = connected_components(graph, directed=False)
    x, y, z = vertices[faces].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(y - x, z - x), axis=1) * 0.5
    component = labels[faces[:, 0]]
    small = np.bincount(component, weights=area) < 0.06  # square millimetres
    drop = small[component]
    kept = faces[~drop]
    if (small.sum(), drop.sum()) != SKULL_SPECKS[key] or boundary_edges(kept):
        raise ValueError(f"Unexpected detached surface in {key}")
    used, indices = np.unique(kept, return_inverse=True)
    if not np.array_equal(np.ptp(vertices[used], axis=0), np.ptp(vertices, axis=0)):
        raise ValueError(f"Changed outer dimensions of {key}")
    return vertices[used], indices.reshape(-1, 3).astype(np.int32)


def simplify(v, f, part: Part):
    g = part.surface
    if part.region == "skull":
        if part.name.endswith(" tooth"):
            return split_edges(v, f, curved=True)
        return v, f
    # Retain the cortical folds, valve leaflets, fine coronary and cerebral
    # branches, bronchial trees and shared boundaries of liver segments.
    if eye_mesh(part) or part.id in LARYNX or g in (
        "skin", "arteries", "veins",
        "lung", "bronchi", "airway", "brain", "heart", "liver", "valves", "chamber",
        "coronary", "cardiac vein", "bile",
    ) or part.region in ("spleen", "bile"):
        return v, f
    if g in ("aortic", "pulmonary", "caval", "pulmonary vein", "kidney", "urinary"):
        return refine(v, f)
    ratios = {
        "bone": 0.44,
        "muscle": 0.12,
        "digestive": 0.42,
    }
    target = max(44, int(len(f) * ratios.get(g, 0.13)))
    if g == "muscle":
        if part.region in (
            "pectorals", "deltoids", "upper arm", "gluteals", "quadriceps", "hamstrings", "calf"
        ):
            target = len(f)
        elif np.ptp(v, axis=0).max() >= 90:
            target = max(target, min(len(f), 1600))
    if len(f) <= target:
        return v, f
    q, i = qem.simplify(v, f, target_count=target, agg=6)
    if (
        len(i) < 12
        or np.amax(np.abs(np.max(q, axis=0) - np.max(v, axis=0))) > 12
        or np.amax(np.abs(np.min(q, axis=0) - np.min(v, axis=0))) > 12
    ):
        return v, f
    return q, i


ORIGIN = np.array([512, 100, 512])


def display_mesh(part: Part, blob: bytes) -> Mesh:
    verts, faces = parse_obj(blob)
    if part.id in STRAY_EYE_FACES:
        verts, faces = trim_eye_fragments(part.id, verts, faces)
    if part.id in SKULL_SPECKS:
        verts, faces = trim_skull_fragments(part.id, verts, faces)
    vs, fs = simplify(verts, faces, part)
    if part.id in ("FJ3411", "FJ3413"):
        # Reduce the gap where the two simplified great vessel rims meet.
        side = 1 if part.id == "FJ3411" else -1
        t = np.clip(1 - np.abs(vs[:, 1] - 1360.0112) / 4, 0, 1)
        vs[:, 1] -= side * 0.92 * t
    if boundary_edges(fs):
        vs, fs = verts, faces
    if boundary_edges(fs) != (12 if part.id == "FJ3553" else 0):
        raise ValueError(f"Unexpected boundary in {part.id}")
    if part.surface == "muscle" and np.ptp(vs, axis=0).max() >= 70:
        vs = muscle_surface(vs, fs)
    quantized = np.round((vs + ORIGIN) * 32)
    if not (np.isfinite(quantized).all() and 0 <= quantized.min() <= quantized.max() <= 65535):
        raise ValueError(f"Coordinates out of range for {part.id}")
    # Quantizing tiny laryngeal folds before decimation creates coincident
    # positions that prevent edge collapses. Keep their source coordinates
    # until the drag mesh has also been simplified.
    original = vs + ORIGIN if part.id in LARYNX or eye_mesh(part) or part.region == "skull" else None
    return Mesh(part, quantized.astype("<u2"), fs.astype(np.int32), unrounded=original)


def motion_mesh(mesh: Mesh) -> Mesh | None:
    """Keep the part ordering even when a tiny element is omitted in motion."""
    p = mesh.unrounded if mesh.unrounded is not None else mesh.points.astype(np.float64) / 32
    f = mesh.faces
    m = len(f)
    g = mesh.part.surface

    maxsize = np.ptp(p, axis=0).max()
    ratio = {
        "skin": 0.052,
        "bone": 0.054,
        "muscle": 0.032,
        "heart": 0.119,
        "bronchi": 0.034,
        "airway": 0.025,
        "bile": 0.03,
        "valves": 0.05,
        "chamber": 0.14,
        "liver": 0.048,
        "brain": 0.022,
        "sensory": 0.022,
        "kidney": 0.16,
        "arteries": 0.011,
        "veins": 0.009,
        "coronary": 0.086,
        "cardiac vein": 0.066,
        "aortic": 0.12,
        "pulmonary": 0.055,
        "pulmonary vein": 0.085,
        "caval": 0.16,
    }.get(g, 0.08)
    if g == "urinary":
        ratio = 0.05
    if mesh.part.region in ABDOMINAL_VESSELS or mesh.part.region == "cerebral arteries":
        ratio = 0.032
    if mesh.part.region in PULMONARY_BRANCHES:
        ratio = 0.026
    if mesh.part.id in LARYNX:
        ratio = 0.009
    if mesh.part.region == "skull":
        ratio = 0.0053 if mesh.part.name.endswith(" tooth") else 0.023
    if eye_mesh(mesh.part):
        # Eye studies always use the full surface, including during a drag.
        # This approximant is only for motion at larger scales.
        ratio = 0.006
    count = max(14, int(ratio * m))
    if (
        g in ("arteries", "veins", "muscle", "nerves")
        and maxsize < 37
        and m <= (400 if mesh.part.region in PULMONARY_BRANCHES else 180)
        or g == "sensory"
        and maxsize < 16
    ):
        return None
    if m < count + 2:
        v, i = p, f
    else:
        v, i = qem.simplify(p, f, target_count=count, agg=6)
    if len(i) < 4 or not np.isfinite(v).all():
        return None
    v = v.clip(p.min(0), p.max(0))
    a = cKDTree(p).query(v)[1]
    return Mesh(mesh.part, np.round(v * 32).astype("<u2"), i, mesh.light[a])


# Keep this seven-part organ study in its own coordinate frame. The ISA
# release 4 mesh set supplies bronchial branches but not lobar surfaces.
LUNG_ARCHIVE = "BodyParts3D_3.0_obj_99.zip"
LUNG_SHA256 = "5ca7f9c4e1663174dfedc8d5a4e8f7efdc7779fd3df307c2c85a4f768ccc5edc"
LUNG_PARTS = (
    ("lung-right-upper", "FMA7333", "Right upper lobe", "오른쪽 폐 상엽"),
    ("lung-right-middle", "FMA7383", "Right middle lobe", "오른쪽 폐 중엽"),
    ("lung-right-lower", "FMA7337", "Right lower lobe", "오른쪽 폐 하엽"),
    ("lung-left-upper", "FMA7370", "Left upper lobe", "왼쪽 폐 상엽"),
    ("lung-left-lower", "FMA7371", "Left lower lobe", "왼쪽 폐 하엽"),
    ("lung-trachea", "FMA7394", "Trachea", "기관"),
    ("lung-bronchi", "FMA7409", "Bronchial tree", "기관지 나무"),
)


def lung_meshes(directory: Path) -> list[Mesh]:
    """Read the five lobes, trachea and bronchi from the same release."""
    path = directory / LUNG_ARCHIVE
    with path.open("rb") as f:
        if file_digest(f, "sha256").hexdigest() != LUNG_SHA256:
            raise ValueError(f"Unexpected BodyParts3D source bytes in {path.name}")
    meshes = []
    with ZipFile(path) as archive:
        for key, fma, name, ko in LUNG_PARTS:
            lines = archive.read(f"{path.stem}/{fma}.obj").splitlines()
            # Version 3 alternates v and vn. Group the records without
            # changing the order of vertices, normals, or indexed faces.
            blob = b"\n" + b"\n".join(
                line for tag in (b"v ", b"vn ", b"f ") for line in lines if line.startswith(tag)
            )
            meshes.append(display_mesh(Part(key, fma, name, "lung", key, ko), blob))
    return meshes
