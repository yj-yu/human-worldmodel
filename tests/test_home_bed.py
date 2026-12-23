"""The same apartment light bake and quilt are used during real actions and replays."""

import shutil
import subprocess
from pathlib import Path

import pytest


def test_quilt_seams_follow_breath_and_the_rig_without_detaching():
    if not shutil.which("node"):
        pytest.skip("Node checks the bedroom meshes")
    path = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"
    subprocess.run(
        [
            "node",
            "-e",
            """
const assert=require('node:assert/strict');
require('./hwm_walkway_motion');
for (const k of ['map','mesh','room','cup','kitchen','avatar','reach','gait','sneaker','actor','player'])require('./hwm_home_'+k);
const {HomeMesh:M,HomeRoom:R, HomeActor:A,HomePlayer:P}=HWMStudio;
const T=M.Mat;
const room=R.build({outside:false});
const glass=room.filter(p=>p.m===T.display&&p.points[0]>2.1&&p.points[0]<2.6&&p.points[2]<-3.05);
assert.equal(glass.length,1);
for(let i=0;i<glass[0].points.length;i+=6){
 const [x,y,z]=glass[0].points.slice(i,i+3);
 assert.ok(Math.abs(Math.abs((x-2.359)*Math.cos(.26)-(z+3.215)*Math.sin(.26))-.117)<1e-6);
 assert.ok(Math.abs(Math.abs(y-.561)-.0415)<1e-6);
}
function quilt(volume,coarse,awake){
 const section={};
 const all=A.build({...P.initial(),detail:true,plan:true,section,coarse,motion:{volume,lid:0},
  action:{id:'bed',kind:'asleep',phase:.6,awake}});
 const fabric=all.filter(p=>p.region===13&&p.m===T.linen);
 assert.equal(fabric.length,6);
 assert.ok(section.matrix.every(Number.isFinite));
 for(const [i,p] of fabric.entries()){
   assert(p.section&&p.layer===4);
   for(let j=0;j<p.points.length;j+=6){
     const [x,y,z,nx,ny,nz]=p.points.slice(j,j+6);
     assert(x>2.52&&x<3.64&&y>.34&&y<1.13&&z>-2.9&&z< -1.34);
     assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6);
   }
   if(i){
     const prev=fabric[i-1];
     assert.equal(p.nx,prev.nx);
     const width=6*(p.nx+1);
     assert.deepEqual(p.points.slice(0,width),prev.points.slice(-width));
   }
 }
 const {vertices}=M.arrays(fabric);
 for(let i=0;i<vertices.length;i+=13)assert.ok(vertices[i+11]>=26&&vertices[i+11]<=27&&vertices[i+12]>=0&&vertices[i+12]<=1);
 return fabric;
}
for(const coarse of [true,false]){
 const still=quilt(0,coarse,false), deep=quilt(1200,coarse,false);
 let top=0,foot=0;
 for(const [i,p] of still.entries())for(let j=0;j<p.points.length;j+=6){
   const y=deep[i].points[j+1]-p.points[j+1];
   assert.ok(y>=-1e-7);
   top=Math.max(top,y);
   if(p.points[j+2]>-1.88)foot=Math.max(foot,y);
 }
 assert.ok(top>.002&&top<.03&&foot<.0001,[top,foot]);
 assert.deepEqual(quilt(0,coarse,true),still);
}
    """,
        ],
        cwd=path,
        check=True,
        timeout=25,
    )
