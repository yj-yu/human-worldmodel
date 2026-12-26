"""Offline checks of graph topology, physical distances and visible tube picking."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def js(source):
    if not (node := shutil.which("node")):
        pytest.skip("Node is optional")
    prefix = r"""
const assert = require("node:assert/strict");
for(const key of ['islet_data','islet','islet_sections','islet_trace','islet_graph_data','islet_graph'])require('./hwm_'+key)
const {IsletGraph:G, IsletTrace:T,Islet:I}=HWMStudio,g=G.graph();
require("./hwm_islet_graph_render");
const R=HWMStudio.IsletGraphRender;
const close=(x,y,t=1e-8)=>assert.ok(Math.abs(x-y)<t,x+" vs "+y);
"""
    subprocess.run([node, "-e", prefix + source], cwd=ASSETS, check=True)


def test_explicit_annotation_links_do_not_weld_coincident_ends():
    js(r"""
assert.equal(g.nodes.size,276);
assert.equal(g.groups.length,19);
assert.equal(g.edges.length,284);
assert.equal(g.lookup.size,284);
assert.equal(g.lookup.has(145),false);
const histogram={};
for(const [key,degree] of g.degrees) {
  if(key.startsWith("end:")) assert.equal(degree,1);
  histogram[degree]=(histogram[degree]??0)+1;
  for (const {to,edge,begin,finish} of g.nodes.get(key)) {
    assert.equal(Math.abs(begin-finish),edge.length);
    assert.equal(g.lookup.get(edge.path),edge);
    assert(g.nodes.get(to).some(l=>l.to===key&&l.edge===edge&&l.begin===finish));
  }
}
assert.deepEqual(histogram,{1:133,2:4,3:130,4:8,5:1});
assert.equal([...g.nodes.keys()].filter(k=>k.startsWith("end:")).length,133);
for(const [id,d] of [[145,0],[0,20],[286,99],[1,-1],[1,101],[3,NaN],[4,Infinity]])
  assert.throws(()=>G.pin(id,d),RangeError);
const same=G.route(G.pin(235,0),G.pin(278,100));
assert.equal(same.chord,0);
close(same.length,203.631726256455);
const mismatch=G.route(G.pin(109,0),G.pin(110,0));
assert.equal(mismatch.length,0);
assert.equal(mismatch.legs.length,0);
close(mismatch.gap,0.55181518645);
close(mismatch.chord,mismatch.gap);
assert.equal(G.locate(mismatch,10).edge.path,109);
const single=G.route(G.pin(232,75),G.pin(232,25));
assert.equal(single.legs.length,1);
close(single.length,single.a.edge.length/2);
close(G.locate(single,single.length/2).point.d,single.a.edge.length/2);
assert.equal(G.route(G.pin(1,50),G.pin(248,50)),null);
""")


def test_route_inverse_and_physical_units_include_separate_jump_ledger():
    js(r"""
const a=G.pin(50,100),b=G.pin(248,0),t=G.route(a,b),u=G.route(b,a);
close(t.length,1356.45161550851);
close(t.chord,94.68773785448);
close(t.gap,0.9015879792);
assert.equal(t.gaps.length,3);
assert.equal(t.legs.length,34);
assert.equal(t.steps.length,483);
const traces=route=>route.legs.map(x=>x.edge.path);
assert.deepEqual(traces(t),traces(u).reverse());
close(u.length,t.length);
close(u.gap,t.gap);
let measured=0, gap=0, prev=a.point.center;
for(const leg of t.legs) {
  close(leg.at,measured);
  gap+=G.dist(prev,leg.points[0].xyz);
  for(let i=1;i<leg.points.length;i++)
    measured+=G.dist(leg.points[i-1].xyz,leg.points[i].xyz);
  prev=leg.points.at(-1).xyz;
}
close(measured,t.length);
close(gap+G.dist(prev,b.point.center),t.gap);
for(let i=0;i<=100;i++) {
  const p=G.locate(t,i*t.length/100),q=G.locate(u,(100-i)*u.length/100);
  assert.equal(p.edge.path,q.edge.path);
  close(G.dist(p.point.center,q.point.center),0);
  close(p.point.diameter,q.point.diameter);
}
assert.equal(G.locate(t,-1).point,a.point);
assert.equal(G.locate(t,t.length+1).point,b.point);
assert.throws(()=>G.locate(t,NaN),RangeError);
assert.throws(()=>G.locate(null,0),RangeError);
const csv=(a,b,r)=>G.csv(a,b,r,r?.length/2).trim().split("\r\n").map(s=>s.split(","));
const [header,...rows]=csv(a,b,t);
assert.equal(rows.length,486);
assert.equal(rows[1][2],"cursor");
assert.equal(rows[1][4],"199");
assert.equal(rows[1][7],"10.919785");
assert.equal(rows[2][17],"end:50:1");
assert.equal(rows[2][18],"node:18:8");
assert(rows.every(row=>row.length===header.length&&row[14]==="1356.451616"));
close(rows.reduce((n,row)=>n+Number(row[9]),0),t.gap,2e-6);
const [,left,right,...rest]=csv(G.pin(1,0),b,null);
assert.equal(rest.length,0);
for(const row of [left,right]) {
  assert.equal(row[1],"0");
  for(const j of [8,9,14,15]) assert.equal(row[j],"");
  assert(Number(row[16])>0);
}
""")


def test_tube_upper_envelope_matches_dense_swept_spheres_and_visibility():
    js(r"""
let x=77
function next(){x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296}
let err=0,n=0,fallback=0
for(let a=0;a<80;a++){
 const p=[next()*10,next()*10,next()*10],b=[next()*10,next()*10,next()*10]
 if(a%8==0)b[0]=p[0]
 if(a%12==0)b[1]=p[1]
 const r=next()*4+.1,s=next()*4+.2
 const map=R.buffers(11,11)
 map.depth.fill(-Infinity)
 R.capsule(map,p,b,r,s,1,0,1,null,false,1)
 for(let y=0;y<11;y++)for(let i=0;i<11;i++){
    let hi=-Infinity
    for(let k=0;k<=4096;k++){
      const t=k/4096
      const q=(r+(s-r)*t)**2-(i+.5-p[0]-(b[0]-p[0])*t)**2-(y+.5-p[1]-(b[1]-p[1])*t)**2
      if(q>=0)hi=Math.max(hi,p[2]+(b[2]-p[2])*t+Math.sqrt(q))
    }
    if(hi===-Infinity&&map.depth[11*y+i]===-Infinity)continue;
    const e=Math.abs(hi-map.depth[11*y+i]);
    if(e>.001)fallback++;
    err=Math.max(err,e)
    n++
 }
}

assert.equal(n,2888);
assert.equal(fallback,0);
assert(err<1e-5);
const map=R.buffers(25,25), center=12*25+12;
map.depth.fill(-Infinity);
const draw=(id,z)=>R.capsule(map,[2.5,12.5,z],[22.5,12.5,z],2,2,id,0,12,null,false,1);
draw(232,6);
draw(50,5);
assert.equal(map.hit[center],232);
close(map.depth[center],8);
close(R.pick(map,12.5,12.5,0).d,6);
draw(50,9);
assert.equal(R.pick(map,12.5,12.5,0).edge.path,50);
assert.equal(R.pick(map,0.5,0.5,2),null);
const t=G.route(G.pin(232,23),G.pin(232,61));
const view=R.frame(370,300,R.camera(t)),out=R.buffers(370,300);
R.raster(out,view,t,1.5,true);
const {depth,arc,hit,pixels}=out;
let visible=0;
for (let i=0;i<hit.length;i++) if(hit[i]) {
  assert.equal(hit[i],232);
  assert(arc[i]>=t.a.d-1e-5&&arc[i]<=t.b.d+1e-5);
  assert(Number.isFinite(depth[i]));
  visible++;
}
assert(visible>120);
const copy=[depth,arc,hit].map(a=>a.slice());
R.shade(out,1);
assert.deepEqual([depth,arc,hit],copy);
R.raster(out,view,null,1);
assert(hit.some(id=>id&&id!==232));
""")


def test_trace_prompts_distinguish_numbering_from_percent():
    js(r"""
require("./hwm_challenge_prompt");
const parse=str=>HWMStudio.ChallengePrompt.request(str)?.sections?.network;
assert.equal(parse("이자섬 연결"),true);
assert.deepEqual(parse("islet network #50 to #248"),{a:50,b:248,from:50,to:50});
for(const s of ["이자섬 연결 50 100% 248 0%", "이자섬 혈관망 50번 100%에서 248번 0%까지",
                "islet network 50 100% to 248 0%"])
  assert.deepEqual(parse(s),{a:50,b:248,from:100,to:0});
for (const s of ["0 1","4 286","145 1","12 145","3 101% 2","50 248 extra","232"])
  assert.deepEqual(parse("이자섬 연결 "+s),{invalid:true});
assert.equal(parse("이자섬 경로 232 25%"),undefined);
assert.equal(parse("혈당 곡선 50 248"),undefined);
""")
