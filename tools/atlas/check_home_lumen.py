"""Check the portion on either side of an oblique cut without slice integration."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import trimesh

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
 home_section home_lumen home_slice`.split(/\s+/)) require('./hwm_'+k);
const {Urinary:U, PathwayMesh:V,HomeLumen:G,HomeSlice:R}=HWMStudio;
const bl=V.build().bladder;
const cases=[];
for(const volume of [40,99.8,242.5,550]){
 const state=V.pose(volume);
 const sets=[];
 for(const axis of [0,1,2])for(const tilt of [-59,-33,0,16,60]){
    const q={axis,tilt,offset:0,reverse:false};
    const {outer,fluid}=G.curves(volume,R.pose({slice:q}));
    const probes=[];
    for(const d of [.07,.31,.5,.743,.954]){
      q.offset=Math.round(fluid.first+(fluid.last-fluid.first)*d);
      probes.push([q.offset,G.point(fluid,q.offset).below,G.point(outer,q.offset).below])
    }
    sets.push({axis,tilt,probes});
 }
 cases.push({volume,sets,fluid:Array.from(U.shell(bl,state,true)),outer:Array.from(U.shell(bl,state))});
}
process.stdout.write(JSON.stringify({faces:Array.from(bl.faces),cases}));
"""


def main():
    data = json.loads(
        subprocess.check_output(["node", "-e", DUMP], cwd=ASSETS, timeout=90)
    )
    max_abs = 0
    count = 0
    for row in data["cases"]:
        for key, idx in [("fluid", 1), ("outer", 2)]:
            points = np.array(row[key]).reshape(-1, 3) - np.array([0, 921.0, 0])
            mesh = trimesh.Trimesh(
                points, np.array(data["faces"]).reshape(-1, 3), process=False
            )
            assert mesh.is_volume
            for pose in row["sets"]:
                th = np.deg2rad(pose["tilt"])
                axis = pose["axis"]
                normal = np.eye(3)[axis] * np.cos(th) + np.eye(3)[
                    [1, 2, 1][axis]
                ] * np.sin(th)
                for case in pose["probes"]:
                    origin = case[0] * normal
                    clipped = trimesh.intersections.slice_mesh_plane(
                        mesh, -normal, origin, cap=False
                    )
                    # A tetrahedron from a point in the cut plane to any
                    # triangle in the missing cap has zero volume.
                    volume = np.linalg.det(clipped.triangles - origin).sum() / 6000
                    delta = abs(volume - case[idx])
                    max_abs = max(delta, max_abs)
                    assert delta < 1e-6, (key, row["volume"], pose, case, volume)
                    count += 1
    assert count == 600
    print(f"{count} signed volume checks, max discrepancy {max_abs:.3g} mL")


if __name__ == "__main__":
    main()
