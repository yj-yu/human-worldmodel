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
    points: np.ndarray  # integer triplets in Studio axes, with an implicit world offset
    faces: np.ndarray
    light: np.ndarray | None = None  # one byte per vertex from the offline bake
    unrounded: np.ndarray | None = None  # for thin structures in the motion bake
    motion_faces: np.ndarray | None = None
    units: int = 32  # integer steps per millimetre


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


def split_edges(v, f, *, max_offset=0.0):
    """Share exactly one new vertex between the two faces of each edge."""
    edges = f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    a, b = edges.T
    key = np.minimum(a, b) * len(v) + np.maximum(a, b)
    pairs, inv = np.unique(key, return_inverse=True)
    p, q = divmod(pairs, len(v))
    e = (v[p] + v[q]) * 0.5
    if max_offset:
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
        limit = np.minimum(max_offset, 0.1 * np.linalg.norm(edge, axis=1, keepdims=True))
        # A very narrow source triangle can invert if an edge moves by a
        # sizeable fraction of its altitude. Apply the stricter neighbour's
        # limit to their shared vertex, including on a second subdivision.
        longest = np.linalg.norm(edge, axis=1)[inv].reshape(-1, 3).max(axis=1)
        altitude = np.linalg.norm(face_normal, axis=1) / np.maximum(longest, 1e-10)
        np.minimum.at(limit[:, 0], inv.ravel(), np.repeat(0.12 * altitude, 3))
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
    # Limit fairing to a fraction of a millimetre on the full-resolution
    # mesh, preserving each point and the native attachment topology.
    limit = min(0.68, 0.005 * np.ptp(points, axis=0).max())
    d = p - points
    length = np.linalg.norm(d, axis=1, keepdims=True)
    d *= np.minimum(1.0, limit / np.maximum(1.0e-9, length))

    # Narrow facets can turn over or collapse even after a small displacement.
    # The storage grid is checked separately against these source faces.
    def normals(v):
        a, b, c = v[faces].transpose(1, 0, 2)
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
# These right-sided OBJs include tiny, disconnected pieces on the
# opposite side. Check the exact face count and bound the excluded area
# in square millimetres. The Studio's positive X axis points left.
STRAY_LEFT_FACES = {
    "FJ1337": (10, .003), "FJ1340": (18, .003), "FJ1368": (4, .003), "FJ1371": (4, .003),
    "FJ1588": (8, .09), "FJ1595": (20, .11), "FJ1599": (20, .04),
    "FJ2549": (30, .28), "FJ2550": (50, .32), "FJ2551": (150, 1.65),
}
EYE_LAYERS = {"eyeball", "cornea", "aqueous", "ocular attachments"}


def eye_mesh(part: Part) -> bool:
    return part.region in EYE_LAYERS or part.id in ("FJ1313", "FJ1364") or (
        "FJ1282" <= part.id <= "FJ1382" and part.surface in ("muscle", "sensory")
    )


def dense_tissue(part: Part) -> bool:
    return (
        part.surface in ("muscle", "tendon", "nerves")
        and part.id not in LARYNX
        and not eye_mesh(part)
    )


# Maximum offset of the edge midpoint in mm. The curved patch is visual
# interpolation between source samples, not additional measured geometry.
CARDIAC_EDGES = {
    "heart": 0.179, "valves": 0.077, "chamber": 0.151,
    "coronary": 0.079, "cardiac vein": 0.066,
}


# Large cortical gyri and hemispheric white matter have edges over a
# centimetre long in the source. Keep each sample and refine the edges.
# The densely sampled brainstem, tentorium and thin commissures retain
# their original connectivity. Every neural surface gets a packing check.
CEREBRAL_EDGES = {"brain": 0.173, "deep brain": 0.109, "ventricles": 0.091, "cerebellum": 0.174}


def ventricular_seam(v, f):
    """Match the subdivisions on two sides of a 0.2033 mm seam in FJ2428."""
    # Five collinear points run from A to E. The two walls use A-C-D-E
    # and A-B-E. Three zero-area triangles join those chains. Split A-C
    # at B and B-E at C and D so all edges meet without moving a point.
    a, b, c, d, e, u, w = 13470, 13471, 13499, 13545, 13554, 13462, 13544
    vertices = v[[a, b, c, d, e]]
    patches = [26687, 26701, 26723, 26724, 26725]
    if (
        not np.all(np.diff(vertices[:, 0]) > 0)
        or np.any(np.ptp(vertices[:, 1:], axis=0))
        or not np.array_equal(f[patches], [[a, u, c], [c, d, a], [a, e, b], [a, d, e], [e, w, b]])
    ):
        raise ValueError("Unexpected ventricular wall topology")
    f[patches] = [(a, u, b), (b, u, c), (c, w, b), (d, w, c), (e, w, d)]
    return f


def raphe_faces(v, f):
    """Keep the surface closed after welding the three collapsed faces of FJ2749."""
    # One vertex lies exactly on its opposite edge. Split the adjacent
    # triangle at that point. The other two faces repeat a single vertex.
    a, b, c, d = 5844, 5843, 5842, 6030
    flat = (f == (a, b, c)).all(axis=1)
    opposite = (f == (a, c, d)).all(axis=1)
    repeated = (np.diff(np.sort(f, axis=1), axis=1) == 0).any(axis=1)
    if (
        flat.sum() != 1 or opposite.sum() != 1 or repeated.sum() != 2
        or np.any(np.cross(v[c] - v[a], v[b] - v[a]))
        or np.dot(v[b] - v[a], v[b] - v[c]) >= 0
    ):
        raise ValueError("Unexpected pharyngeal raphe topology")
    f[opposite] = (a, b, d)
    f[flat] = (b, c, d)
    return f[~repeated]


def trim_left_fragments(key, vertices, faces):
    """Keep every triangle on the named side. Verify the excluded islands."""
    expected, area_limit = STRAY_LEFT_FACES[key]
    left = (vertices[faces, 0] > 0).all(axis=1)
    kept = faces[~left]
    a, b, c = vertices[faces[left]].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() * 0.5
    if (
        left.sum() != expected
        or area > area_limit
        or vertices[kept, 0].max() >= 0
        or boundary_edges(kept)
    ):
        raise ValueError(f"Unexpected contralateral component of {key}")
    used, indices = np.unique(kept, return_inverse=True)
    return vertices[used], indices.reshape(-1, 3).astype(np.int32)


# Isolated specks in the two upper second molars, ethmoid and taenia
# mesocolica. Some collapse to points on the default coordinate grid.
KNOWN_SPECKS = {"FJ1263": (1, 4), "FJ1275": (1, 12), "FJ3199": (17, 342), "FJ2569": (1, 8)}


def trim_source_fragments(key, vertices, faces):
    a, b = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
    graph = csr_matrix((np.ones(len(a)), (a, b)), shape=(len(vertices),) * 2)
    _, labels = connected_components(graph, directed=False)
    x, y, z = vertices[faces].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(y - x, z - x), axis=1) * 0.5
    component = labels[faces[:, 0]]
    size = np.bincount(component, weights=area)
    small = size < 0.06  # square millimetres
    if key == "FJ2569":
        # Only remove the disconnected island containing repeated indices.
        small = (size < 0.000007) & np.isin(np.arange(len(size)), component[area == 0])
    drop = small[component]
    kept = faces[~drop]
    if (small.sum(), drop.sum()) != KNOWN_SPECKS[key] or boundary_edges(kept):
        raise ValueError(f"Unexpected detached surface in {key}")
    used, indices = np.unique(kept, return_inverse=True)
    if not np.array_equal(np.ptp(vertices[used], axis=0), np.ptp(vertices, axis=0)):
        raise ValueError(f"Changed outer dimensions of {key}")
    return vertices[used], indices.reshape(-1, 3).astype(np.int32)


# Keep the mesenteries, longitudinal bands, and fine pancreatic ducts at
# source resolution. Subdivide the coarser exposed organs for close views.
FINE_DIGESTIVE = frozenset(("FJ1896", "FJ2568", "FJ2569", "FJ2570", "FJ2630", "FJ3396", "FJ3397", "FJ3398"))
ORAL_PARTS = frozenset(("FJ1252", "FJ1253", "FJ2761", "FJ2765", "FJ2766", "FJ2767", "FJ2768", "FJ2814"))


SKELETAL = frozenset(("arm bones", "leg bones", "spine", "pelvis", "thorax", "discs"))


def skeletal_surface(part: Part, v, f):
    """Keep all source points. Round the silhouettes of the coarser meshes."""
    if part.region in ("thorax", "discs") or len(f) > 6500:
        return v, f
    size = np.ptp(v, axis=0).max()
    # The two patellae only contain about 300 triangles apiece. The long
    # bones and hip bones have many long edges near their joint surfaces.
    extra = size > 100 or part.name.endswith(" patella")
    v, f = split_edges(v, f, max_offset=min(0.54, size * 0.005))
    if extra:
        v, f = split_edges(v, f, max_offset=min(0.164, size * 0.0015))
    return v, f


# The 3.0 lung meshes have independent boundaries. Keep all source
# vertices fixed. Bound shared midpoint offsets in mm, with a second
# subdivision on the broader pleura where some edges exceed 50 mm.
LUNG_TREES = {
    "lung-trachea": 0.094,
    "lung-bronchi": 0.117,
    "lung-artery": 0.116,
    "lung-vein": 0.096,
}


def simplify(v, f, part: Part):
    g = part.surface
    if g == "lung":
        if part.id in LUNG_TREES:
            return split_edges(v, f, max_offset=LUNG_TREES[part.id])
        v, f = split_edges(v, f, max_offset=0.3)
        return split_edges(v, f, max_offset=0.1)
    if part.region in CARDIAC_EDGES:
        return split_edges(v, f, max_offset=CARDIAC_EDGES[part.region])
    if g == "brain":
        limit = 0.122 if part.id in ("FJ1758", "FJ1806") else CEREBRAL_EDGES.get(part.region)
        return split_edges(v, f, max_offset=limit) if limit is not None else (v, f)
    if part.region in SKELETAL:
        return skeletal_surface(part, v, f)
    if part.region == "digestive":
        if part.id in FINE_DIGESTIVE:
            return v, f
        v, f = split_edges(v, f, max_offset=0.48)
        if part.id in ORAL_PARTS or part.id in ("FJ2563", "FJ2564"):
            v, f = split_edges(v, f, max_offset=0.16)
        return v, f
    if part.region == "skull":
        if part.name.endswith(" tooth"):
            return split_edges(v, f, max_offset=0.1)
        return v, f
    # Retain the cortical folds, fine cerebral branches, bronchial trees
    # and shared boundaries of liver segments.
    if dense_tissue(part) or eye_mesh(part) or part.id in LARYNX or g in (
        "skin", "arteries", "veins",
        "bronchi", "airway", "liver", "bile",
    ) or part.region in ("spleen", "bile"):
        return v, f
    if g in ("aortic", "pulmonary", "caval", "pulmonary vein", "kidney", "urinary"):
        return refine(v, f)
    target = max(44, int(len(f) * (0.44 if g == "bone" else 0.13)))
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
    if part.id == "FJ2749":
        faces = raphe_faces(verts, faces)
    if part.id == "FJ2428":
        faces = ventricular_seam(verts, faces)
    if part.id in STRAY_LEFT_FACES:
        verts, faces = trim_left_fragments(part.id, verts, faces)
    if part.id in KNOWN_SPECKS:
        verts, faces = trim_source_fragments(part.id, verts, faces)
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
    # Preserve source digits on thin sheets. A global finer grid would
    # inflate every frame and every part for a small handful of surfaces.
    units = 32
    if part.id in FINE_DIGESTIVE or part.id in ("FJ3199", "FJ3269"):
        units = 10000
    if part.id in ORAL_PARTS:
        units = 40000  # two splits, retaining fractional edge midpoints
    adaptive = dense_tissue(part) or part.region in CARDIAC_EDGES or part.surface in ("brain", "lung")
    raw = adaptive or part.region in SKELETAL or part.region == "digestive"
    if raw:
        # Validate each subtriangle against its original face, including
        # integer packing and the WebGL Float32 conversion to metres.
        x, y, z = verts[faces].transpose(1, 0, 2)
        refs = np.cross(y - x, z - x)
        # If a very narrow source triangle needs finer coordinates, raise
        # precision for its mesh alone. The motion approximation is independent.
        grids = (32, 10000) if units == 32 else (units,)
        if adaptive:
            grids = (32, 64, 128, 256, 512, 1024, 2048, 4096, 10000)
        for precision in grids:
            quantized = np.round((vs + ORIGIN) * precision)
            shown = ((quantized - ORIGIN * precision) / (1000 * precision)).astype("f4").astype("f8")
            x, y, z = shown[fs].transpose(1, 0, 2)
            normals = np.cross(y - x, z - x).reshape(-1, len(faces), 3)
            if np.all(np.sum(refs * normals, axis=-1) > 0):
                units = precision
                break
        else:
            raise ValueError(f"Degenerate or folded triangle in {part.id}")
    else:
        quantized = np.round((vs + ORIGIN) * units)
    dtype = np.dtype("<u4" if units != 32 else "<u2")
    if not (np.isfinite(quantized).all() and 0 <= quantized.min() <= quantized.max() <= np.iinfo(dtype).max):
        raise ValueError(f"Coordinates out of range for {part.id}")
    # Quantizing tiny laryngeal folds before decimation creates coincident
    # positions that prevent edge collapses. Keep their source coordinates
    # until the drag mesh has also been simplified.
    keep = part.id in LARYNX or eye_mesh(part) or part.region == "skull"
    original = vs + ORIGIN if keep else None
    # Split edges append vertices without changing any source indices.
    # Decimate the source topology directly during whole-body motion.
    return Mesh(
        part, quantized.astype(dtype), fs.astype(np.int32),
        unrounded=verts + ORIGIN if raw else original,
        motion_faces=faces if raw else None, units=units,
    )


def tissue_motion_mesh(mesh, p, f):
    """Keep the ends of thin muscles in the whole-body drag model."""
    lo, hi = p.min(0), p.max(0)
    span = (hi - lo).max()
    if span < 37 and len(f) < 1400 and mesh.part.surface in ("muscle", "nerves"):
        return None

    # Face count alone can collapse a long, narrow muscle to just one end.
    # Fit the simplification to both length and surface complexity. Retry at
    # higher density if any extreme recedes by over 5 mm, or a new vertex
    # strays more than 8 mm from its closest source sample.
    count = max(12, int(5 + 0.082 * span + 0.0033 * len(f)))
    # These superficial groups form the moving silhouette of the torso
    # and limbs. Give them a larger share of the drag triangle budget.
    if mesh.part.region in ("deltoids", "pectorals", "upper arm", "gluteals", "quadriceps", "hamstrings", "calf"):
        count = max(count, int(len(f) * 0.032))
    center = (lo + hi) * 0.5
    local = p - center
    tree = cKDTree(p)
    while count < len(f):
        for quality in (6.7, 7.15, 6.58):
            v, i = qem.simplify(local, f, target_count=count, agg=quality)
            if len(i) < 4 or not np.isfinite(v).all():
                continue
            v = (v + center).clip(lo, hi)
            if max(np.max(v.min(0) - lo), np.max(hi - v.max(0))) > 5:
                continue
            distance, nearest = tree.query(v)
            if distance.max() <= 8:
                return Mesh(mesh.part, np.round(v * 32).astype("<u2"), i, mesh.light[nearest])
        count = int(count * 1.26) + 2
    return Mesh(mesh.part, np.round(p * 32).astype("<u2"), f, mesh.light)


def motion_mesh(mesh: Mesh) -> Mesh | None:
    """Keep the part ordering even when a tiny element is omitted in motion."""
    p = mesh.unrounded if mesh.unrounded is not None else mesh.points.astype(np.float64) / mesh.units
    f = mesh.faces if mesh.motion_faces is None else mesh.motion_faces
    m = len(f)
    g = mesh.part.surface
    if dense_tissue(mesh.part):
        return tissue_motion_mesh(mesh, p, f)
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
    if mesh.part.region in SKELETAL:
        ratio = 0.0215
    if mesh.part.region == "digestive":
        ratio = 0.02 if mesh.part.id in FINE_DIGESTIVE else 0.033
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
    ("lung-artery", "FMA66326", "Pulmonary artery tree", "폐동맥 가지"),
    ("lung-vein", "FMA66643", "Pulmonary vein tree", "폐정맥 가지"),
)


def lung_meshes(directory: Path) -> list[Mesh]:
    """Read the lobes, airways and pulmonary vessels in one 3.0 coordinate frame."""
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
