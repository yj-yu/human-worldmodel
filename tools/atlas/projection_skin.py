"""Recover the two orientated skin margins in the shipped synthetic atlas.

Offline reproducibility check only. Requires Node.js, NumPy and SciPy.
The browser uses the checked cycles and requires no graph library.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import breadth_first_order, maximum_flow

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
PACK = """
const prefix = process.argv[1] + '/hwm_';
for(const k of 'math atlas_data atlas_details skin_model atlas_renderer world_data body'.split(' ')){
  require(prefix+k+'.js');
}
const {layers,byId}=HWMStudio.Body.anatomy();
const {vertices:v,indices:f}=layers[0];
const id=byId.findIndex(x=>x?.key==='FJ2810');
if(id<0)throw Error('Skin not found');
const head = new Uint32Array([id,v.length,f.length]);
for(const array of [head,v,Uint32Array.from(f)]) {
  process.stdout.write(Buffer.from(array.buffer,array.byteOffset,array.byteLength));
}
"""


def skin():
    """Read the reference layer in memory from the actual studio decoder."""
    payload = subprocess.check_output(["node", "-e", PACK, str(ASSETS)])
    part, length, count = map(int, np.frombuffer(payload, np.uint32, count=3))
    if len(payload) != 12 + 4 * (length + count):
        raise ValueError("Unexpected atlas dimensions")
    vertices = np.frombuffer(payload, np.float32, count=length, offset=12).reshape(-1, 12)
    faces = np.frombuffer(payload, np.uint32, count=count, offset=12 + length * 4).reshape(-1, 3)
    selected = (vertices[faces[:, 0], 10].astype(int) & 4095) == part
    return vertices[:, :3].astype(float) * 1000, faces[selected]


def margins(vertices, faces):
    """Minimum edge length cut between opposed thoracic sheets."""
    points, original, inverse = np.unique(vertices, axis=0, return_index=True, return_inverse=True)
    tri = inverse.ravel()[faces]
    a, b, c = points[tri].transpose(1, 0, 2)
    normal = np.cross(b - a, c - a)
    normal /= np.maximum(np.linalg.norm(normal, axis=1)[:, None], 1e-12)
    x, y, z = ((a + b + c) / 3).T
    test = (y > 980) & (y < 1390) & (abs(x) < 98) & (abs(z) > 68) & (abs(normal[:, 2]) > 0.7)
    out = np.flatnonzero(test & (normal[:, 2] * z > 0))
    inner = np.flatnonzero(test & (normal[:, 2] * z < 0))
    # Two opposite half-edges per undirected edge. Preserve face order.
    edges = np.stack((tri, np.roll(tri, -1, axis=1)), 2).reshape(-1, 2)
    pairs = np.argsort(edges.min(1) * len(points) + edges.max(1), kind="stable").reshape(-1, 2)
    ordered = edges[pairs]
    if not np.array_equal(ordered[:, 0], ordered[:, 1, ::-1]):
        raise ValueError("Unmatched skin edges")
    i, j = pairs.T // 3
    u, v = ordered[:, 0].T
    weight = np.rint(np.linalg.norm(points[u] - points[v], axis=1) * 100).astype(np.int32)
    source = len(faces)
    sink = source + 1
    graph = coo_matrix(
        (
            np.r_[weight, weight, np.full(len(out) + len(inner), 1_000_000, np.int32)],
            (np.r_[i, j, np.full(len(out), source), inner], np.r_[j, i, out, np.full(len(inner), sink)]),
        ),
        shape=(sink + 1, sink + 1),
        dtype=np.int32,
    ).tocsr()
    flow = maximum_flow(graph, source, sink)
    residual = (graph - flow.flow).tocsr()
    residual.eliminate_zeros()
    select = np.zeros(sink + 1, dtype=bool)
    select[breadth_first_order(residual, source, return_predecessors=False)] = True
    mask = select[:source]
    if not mask[0] or not np.all(mask[out]) or np.any(mask[inner]):
        raise ValueError("Exterior seed mismatch")
    # Retain the exterior face direction. The runtime cap reverses it.
    cut = mask[i] != mask[j]
    border = ordered[cut, (~mask[i[cut]]).astype(int)]
    links = dict(border.tolist())
    if len(links) != len(border) or set(links) != set(links.values()):
        raise ValueError("Branching or open margin")
    rings = []
    while links:
        cursor = next(iter(links))
        loop = []
        while cursor in links:
            loop.append(cursor)
            cursor = links.pop(cursor)
        if cursor != loop[0]:
            raise ValueError("Open loop")
        rings.append(original[loop].tolist())
    return rings, int(mask.sum()), int(flow.flow_value)


def verify():
    script = (ASSETS / "hwm_projection_geometry.js").read_text(encoding="utf-8")
    array = script.split("const lids = ", 1)[1].split(";", 1)[0]
    pinned = json.loads(re.sub(r",\s*\]", "]", array))
    rings, count, cost = margins(*skin())
    if rings != pinned or count != 62171 or cost != 12832:
        raise ValueError(f"Changed topology or cut cost {count} {cost} {rings}")
    print(json.dumps(dict(outer_faces=count, rounded_cut_mm=cost / 100, lids=rings), indent=2))


if __name__ == "__main__":
    verify()
