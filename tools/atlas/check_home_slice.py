"""Compare trunk sections with Trimesh and GEOS on the same posed geometry.

Independent of the WebGL rasterizer and the browser's triangle/strip code.
The check uses the basic meshes bundled in Studio and no external records.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import trimesh
from shapely import multilinestrings
from shapely.ops import polygonize, unary_union

ASSETS = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "human_worldmodel"
    / "studio3d"
    / "assets"
)
DUMP = r"""
for(const k of `math atlas_data atlas_details skin_model world_data atlas_renderer body pancreas
 food_data foods dynamics session meal_model pathway urinary_data urinary gastric pathway_mesh
 lv_data lv breath_data lung_model home_breath home_cycle home_inside home_map home_mesh
 home_section home_lumen home_slice home_slice_view`.split(/\s+/))require('./hwm_'+k);
const {Body,HomeSection:H,HomeSlice:R,HomeSliceView:T,PathwayMesh:V}=HWMStudio;
const {layers,groups}=H.anatomy();
const atlas=Body.anatomy();
for(const surface of ['FJ2428','FJ2564','FJ2629','FJ3149','FJ3145','FJ3147','FJ2820',
  'lung-right-upper','lung-right-middle','lung-right-lower','lung-left-upper','lung-left-lower']){
 const part=atlas.ranges.get(surface),id=part.id;
 const i=groups.findIndex(list=>list.includes(part));
 const mode=[3,1,4].find(m=>H.sets[m][1].includes(i));
 for(const [pump,air,volume] of [[0,0,40],[.7,.92,550]]){
    if(pump&&![6,7,8].includes(i))continue;
    const layer=i===6?V.rig.deform(layers[i],V.pose(volume)):layers[i];
    const {vertices:v,indices:f}=layer;
    const vertices=[],index=new Map(),faces=[],cases=[];
    const posed=[];
    for(let k=0;k<v.length;k+=12){
      if(v[k+10]%4096!==id)continue;
      Body.pose(v[k],v[k+1],v[k+2],Math.floor(v[k+10]/4096),pump,air,posed);
      index.set(k/12,vertices.length);
      vertices.push([posed[0]*1000,posed[1]*1000-921,posed[2]*1000]);
    }
    for(let k=0;k<f.length;k+=3)if(index.has(f[k])){
       faces.push([index.get(f[k]),index.get(f[k+1]),index.get(f[k+2])]);
    }
    for(let axis=0;axis<3;axis++)for(const tilt of [-60,-29,0,21,53]){
       const s={mode,selected:id,slice:T.start(mode,id,axis),volume,pump,air};
       s.slice.tilt=tilt;T.center(s);
       for(const shift of [-7,0,11]){
          const parts=new Map(),offset=s.slice.offset+shift;
          R.cross(layer,i,mode,R.pose({slice:{axis,tilt,offset}}),parts,id,pump,air);
          const p=parts.has(id)?R.fill(parts.get(id)):null;
          cases.push({axis,tilt,offset,area:p?.area??null,length:p?.length||0,issue:p?.issue});
       }
    }
    process.stdout.write(JSON.stringify({surface,vertices,faces,cases,volume})+'\n');
 }
}
"""
# The rows are normals and vertical directions for sagittal, axial and coronal.
NORMAL = np.eye(3)
VERTICAL = np.array([[0, 1, 0], [0, 0, 1], [0, 1, 0]])


def reference(mesh, axis, tilt, offset):
    """Intersect in 3D. Node the line network and sum bounded odd-parity faces."""
    a = np.radians(tilt)
    n = np.cos(a) * NORMAL[axis] + np.sin(a) * VERTICAL[axis]
    lines = trimesh.intersections.mesh_plane(mesh, n, n * offset)
    if len(lines) == 0:
        return 0.0, 0.0, 0
    # Use an independent orthonormal frame. Turn down to a planar graph
    # only after intersecting all the triangles.
    t = np.cross(NORMAL[axis], VERTICAL[axis])
    xy = lines @ np.stack((t, np.cross(n, t))).T
    length = np.linalg.norm(np.diff(lines, axis=1), axis=2).sum()
    graph = unary_union(multilinestrings(xy.round(8)))
    (x0, y0), (x1, y1) = xy.T.swapaxes(0, 1)
    area = 0.0
    count = 0
    for face in polygonize(graph):
        x, y = face.representative_point().coords[0]
        mask = (y0 > y) != (y1 > y)
        xhit = x0[mask] + ((x1 - x0)[mask] * (y - y0[mask])) / (y1 - y0)[mask]
        if np.count_nonzero(xhit > x) % 2:
            area += face.area
            count += 1
    return float(length), area, count


def main():
    raw = subprocess.check_output(["node", "-e", DUMP], cwd=ASSETS, timeout=180)
    areas, outlines = [], []
    meshes = set()
    skipped = empty = cells = 0
    for line in raw.splitlines():
        data = json.loads(line)
        name = data["surface"]
        meshes.add(name)
        mesh = trimesh.Trimesh(data["vertices"], data["faces"], process=False)
        # These 12 structures lie entirely inside the viewer's trunk crop.
        assert mesh.bounds[0, 1] > -129 and mesh.bounds[1, 1] < 557, name
        for s in data["cases"]:
            length, area, polygons = reference(mesh, s["axis"], s["tilt"], s["offset"])
            error = abs(s["length"] - length)
            assert error < 1e-6, (name, s, length)
            outlines.append(error)
            if s["area"] is None:
                if s["length"]:
                    assert s["issue"] in {"open", "branch"}
                    skipped += 1
                else:
                    empty += 1
                continue
            error = abs(s["area"] - area)
            assert error < 1e-4, (name, s, area)
            areas.append(error)
            cells += polygons
    assert len(meshes) == 12 and len(areas) > 750
    print(
        f"{len(meshes)} surfaces, {len(outlines)} cuts, {len(areas)} areas, {cells} faces"
    )
    print(f"{skipped} ambiguous, {empty} absent")
    print(f"Max absolute errors {max(outlines):.3g} mm, {max(areas):.3g} mm²")


if __name__ == "__main__":
    main()
